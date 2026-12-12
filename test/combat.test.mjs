import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { attackRange, damageFor, directionOf, executeAttack, predictCombat, validateCombatRules } from '../src/combat.js';
import { initialAttackTarget, normalAttackTargets } from '../src/combat-targeting.js';
import { combatLogLines, createDamageNotice, renderCombatLog } from '../src/combat-view.js';
import { hasLineOfSight } from '../src/line-of-sight.js';
import { validateMap } from '../src/map.js';
import { endTurn, move, movePlans, planAt, rotate, rotationCost, startTurns, undo } from '../src/turns.js';
import { loadDeployment } from '../src/units.js';

const data = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const baseMap = validateMap(data('test-map'));
const rules = validateCombatRules(data('combat-rules'), baseMap);
const roster = loadDeployment(data('unit-types'), data('unit-check-deployment'), baseMap);
const [sword, shield, testSpear, bow] = roster.units;
// The pre-fatigue combat scenarios use an unfatigued spearman.
const spear = { ...testSpear, fatigue: 0 };
const point = (x, y) => ({ x, y });
const flat = () => ({
  ...baseMap,
  rows: baseMap.rows.map(row => row.map(() => baseMap.legend.indexOf('plain'))),
  elevation: baseMap.rows.map(row => row.map(() => 0)),
});
const at = (unit, x, y, facing, patch) => ({ ...unit, position: point(x, y), facing, ...patch });
const start = (...units) => startTurns({ ...roster, units }, rules, data('fatigue-rules'));
const terrain = (map, x, y, id) => { map.rows[y][x] = map.legend.indexOf(id); };

test('全方向の正面・側面・背面を判定し、45度は側面とする', () => {
  for (const [facing, x, y] of [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]]) {
    const target = at(spear, 5, 5, facing);
    assert.equal(directionOf(target, point(5 + x, 5 + y)), 'front');
    assert.equal(directionOf(target, point(5 - x, 5 - y)), 'rear');
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
      assert.equal(directionOf(target, point(5 + dx, 5 + dy)), 'side');
    }
  }
  assert.equal(damageFor(8, 4 * 0.5 + 2), 4);
  assert.equal(damageFor(6, 3.5), 3);
  assert.equal(damageFor(2, 5), 0);
});

test('武器のAPと射程を適用し、通常攻撃の方向・対象・陣営を検証する', () => {
  const map = flat();
  const attacker = at(sword, 3, 3, 'N');
  const front = at(spear, 3, 2, 'S');
  const rear = at(bow, 3, 4, 'N');
  const initial = start(attacker, shield, front, rear);
  assert.deepEqual(attackRange(initial, attacker.id, map), [front.position]);
  assert.equal(predictCombat(initial, attacker.id, rear.id, map), null);
  assert.equal(predictCombat(initial, attacker.id, shield.id, map), null);
  assert.equal(predictCombat(initial, front.id, attacker.id, map), null);
  const low = start({ ...attacker, ap: 1.5 }, front);
  assert.strictEqual(executeAttack(low, attacker.id, front.id, map).state, low);
  assert.equal(predictCombat(initial, attacker.id, front.id, map).apAfter, 8);

  const archer = at(bow, 3, 3, 'N', { factionId: 'blue' });
  const ranged = attackRange(start(archer), archer.id, map);
  assert.ok(ranged.some(({ x, y }) => x === 5 && y === 1));
  assert.ok(!ranged.some(({ y }) => y >= 3));
  assert.ok(!ranged.some(({ x, y }) => x === 6 && y === 1));
});

test('弓のLOSは端点・角だけの接触・通常の森林を除外し、高さの等号で遮る', () => {
  const map = flat();
  const from = point(1, 1);
  const to = point(3, 3);
  const visible = () => hasLineOfSight(map, from, to, rules.obstructionHeights);
  for (const [x, y] of [[1, 1], [2, 1], [1, 2], [3, 3]]) terrain(map, x, y, 'deep-forest');
  terrain(map, 2, 2, 'forest');
  assert.equal(visible(), true);
  terrain(map, 2, 2, 'deep-forest');
  assert.equal(visible(), false);
  map.elevation[1][1] = map.elevation[3][3] = 1;
  assert.equal(visible(), true);
  map.elevation[2][2] = 1;
  assert.equal(visible(), false);
  terrain(map, 2, 2, 'plain');
  map.obstacles = map.rows.map(row => row.map(() => null));
  for (const id of ['building', 'wall']) {
    map.obstacles[2][2] = id;
    assert.equal(visible(), false);
  }
  map.obstacles[2][2] = null;
  assert.equal(visible(), true);
  map.elevation[1][1] = 0;
  terrain(map, 2, 2, 'deep-forest');
  assert.equal(visible(), false);
  assert.equal(hasLineOfSight(map, to, from, rules.obstructionHeights), false);
});

test('弓の高度・地形補正と射線を範囲・攻撃に適用し、途中のユニットは無視する', () => {
  const map = flat();
  const archer = at(bow, 2, 2, 'E', { factionId: 'blue' });
  const target = at(spear, 7, 2, 'W');
  const blocker = at(shield, 3, 2, 'N');
  const initial = start(archer, target, blocker);
  assert.equal(predictCombat(initial, archer.id, target.id, map), null);
  map.elevation[2][2] = 1;
  terrain(map, 2, 2, 'forest');
  terrain(map, 7, 2, 'deep-forest');
  const forecast = predictCombat(initial, archer.id, target.id, map);
  assert.equal(forecast.attack.elevationAttack, 1);
  assert.equal(forecast.attack.terrainAttack, -1);
  assert.equal(forecast.attack.terrainDefense, 3);
  assert.equal(forecast.attack.damage, 0);
  assert.equal(forecast.counter, null);
  assert.equal(forecast.apAfter, 7);
  terrain(map, 4, 2, 'deep-forest');
  map.elevation[2][4] = 1;
  assert.ok(!attackRange(initial, archer.id, map).some(({ x, y }) => x === 7 && y === 2));
  assert.equal(predictCombat(initial, archer.id, target.id, map), null);
});

test('全方向の無償反撃を戦闘前から計算し、相打ちとUndoの確定を同時に適用する', () => {
  const map = flat();
  const attacker = at(sword, 3, 3, 'E', { hp: 2 });
  const target = at(spear, 4, 3, 'E', { hp: 2, ap: 0 });
  const initial = { ...start(attacker, target), history: [{ unitId: attacker.id }] };
  const result = predictCombat(initial, attacker.id, target.id, map);
  assert.equal(result.attack.direction, 'rear');
  assert.equal(result.attack.damage, 4);
  assert.equal(result.counter.counterMultiplier, 0.5);
  // With 3 effective counter ATK against 4 DEF the attacker survives.
  assert.equal(result.counter.damage, 0);
  assert.equal(executeAttack(initial, attacker.id, target.id, map).state.units[0].hp, 2);
  const duel = start(attacker, { ...target, facing: 'W' });
  const executed = executeAttack({ ...duel, history: initial.history }, attacker.id, target.id, map);
  assert.deepEqual(executed.result, predictCombat(duel, attacker.id, target.id, map));
  assert.equal(executed.result.attack.damage, 2);
  assert.equal(executed.result.counter.damage, 2);
  assert.deepEqual(executed.state.units, []);
  assert.deepEqual(executed.state.history, []);
  assert.strictEqual(undo(executed.state), executed.state);
});

test('弓の反撃にもLOSと通常射程を適用し、方向とAPは反撃を禁止しない', () => {
  const map = flat();
  const attacker = at(bow, 2, 2, 'E', { factionId: 'blue' });
  const defender = at(bow, 5, 2, 'E', { id: 'red-bow', ap: 0, hp: 12 });
  const initial = start(attacker, defender);
  const counter = predictCombat(initial, attacker.id, defender.id, map).counter;
  assert.ok(counter);
  assert.equal(counter.counterMultiplier, 0.5);
  const result = executeAttack(initial, attacker.id, defender.id, map);
  assert.equal(result.state.units[1].ap, 0);
  assert.equal(result.state.units[1].attacked, undefined);
  terrain(map, 3, 2, 'deep-forest');
  const withoutLos = { ...attacker, type: { ...attacker.type,
    weapon: { ...attacker.type.weapon, requiresLos: false } } };
  assert.equal(predictCombat(start(withoutLos, defender), attacker.id, defender.id, map).counter, null);
  terrain(map, 3, 2, 'plain');
  const distant = { ...defender, position: point(7, 2) };
  map.elevation[2][2] = 1;
  assert.equal(predictCombat(start(attacker, distant), attacker.id, defender.id, map).counter, null);
  // A nearby melee attacker can strike across a height edge; an archer can
  // counter only if its reduced range still reaches the target.
  const melee = at(sword, 4, 2, 'E');
  map.elevation[2][4] = 3;
  map.elevation[2][5] = 0;
  assert.ok(predictCombat(start(melee, defender), melee.id, defender.id, map).counter);
});

test('最初の攻撃後の回頭コストを経路と単独回頭で2倍にし、次自ターンに戻す', () => {
  const map = flat();
  const attacker = at(sword, 3, 3, 'E');
  const target = at(spear, 4, 3, 'E', { hp: 20 });
  const initial = start(attacker, target);
  const once = executeAttack(initial, attacker.id, target.id, map).state;
  const twice = executeAttack(once, attacker.id, target.id, map).state;
  assert.equal(rotationCost(twice, twice.units[0], 1), 1);
  assert.equal(rotationCost(twice, twice.units[0], 2), 2);
  assert.equal(rotate(twice, attacker.id, 1).units[0].ap, 5);
  const dest = point(3, 2);
  const plan = planAt(movePlans(twice, attacker.id, map), dest);
  assert.equal(plan.breakdown.rotation, 1);
  const moved = move(twice, attacker.id, dest, map);
  assert.equal(moved.units[0].ap, twice.units[0].ap - plan.cost);
  assert.equal(undo(moved).units[0].attacked, true);
  const other = endTurn(twice);
  assert.equal(rotationCost(other, other.units[1], 1), 0.5);
  const next = endTurn(other);
  assert.equal(rotationCost(next, next.units[0], 1), 0.5);
});


test('近接は唯一の合法対象を自動選択し、射撃は1体でも手動選択のまま', () => {
  const map = flat();
  const attacker = at(sword, 3, 3, 'E');
  const enemy = at(spear, 4, 3, 'W');
  const side = at(bow, 3, 4, 'N');
  const battle = start(attacker, enemy, side);
  const targets = normalAttackTargets(battle, attacker, map);
  assert.deepEqual([...targets.keys()], [enemy.id]);
  assert.equal(initialAttackTarget(attacker, targets), enemy.id);
  assert.equal(initialAttackTarget(attacker, new Map([[enemy.id, {}], [side.id, {}]])), undefined);
  assert.equal(normalAttackTargets(start(attacker, side), attacker, map).size, 0);
  const exhausted = { ...attacker, ap: 1.5 };
  assert.equal(normalAttackTargets(start(exhausted, enemy), exhausted, map).size, 0);

  const archer = at(bow, 2, 3, 'E', { factionId: 'blue' });
  const ranged = normalAttackTargets(start(archer, enemy), archer, map);
  assert.deepEqual([...ranged.keys()], [enemy.id]);
  assert.equal(initialAttackTarget(archer, ranged), undefined);
  terrain(map, 3, 3, 'deep-forest');
  assert.equal(normalAttackTargets(start(archer, enemy), archer, map).size, 0);
});

test('ログは攻撃と反撃を別行にし、操作陣営に応じて色と文言を反転する', () => {
  const map = flat();
  const attacker = at(sword, 3, 3, 'E');
  const enemy = at(spear, 4, 3, 'W');
  const result = predictCombat(start(attacker, enemy), attacker.id, enemy.id, map);
  const blue = combatLogLines(result, attacker.factionId, true);
  assert.deepEqual(blue.map(line => line.tone), ['friendly', 'enemy', 'neutral']);
  assert.match(blue[0].text, /攻撃［自軍 → 敵軍］ 剣兵 .* → 槍兵 .*2 ダメージ/);
  assert.match(blue[1].text, /反撃［敵軍 → 自軍］ 槍兵 .* → 剣兵 .*2 ダメージ/);
  assert.match(blue[2].text, /消費 2 AP/);
  const red = combatLogLines(result, enemy.factionId, false);
  assert.deepEqual(red.map(line => line.tone), ['enemy', 'friendly']);
  assert.match(red[0].text, /攻撃［敵軍 → 自軍］/);
  assert.match(red[1].text, /反撃［自軍 → 敵軍］/);
  assert.equal(combatLogLines({ ...result, counter: null }, attacker.factionId, false)[1].text, '反撃なし');

  const output = {
    ownerDocument: { createElement: tag => ({ tag }) },
    replaceChildren(...children) { this.children = children; },
  };
  renderCombatLog(output, red);
  assert.deepEqual(output.children.map(row => [row.tag, row.className]),
    [['span', 'combat-line combat-line--enemy'], ['span', 'combat-line combat-line--friendly']]);
});

test('戦闘ログは3秒後にフェードし、上書きでタイマーがリセットされ、操作で即時消去できる', () => {
  const output = {
    dataset: {},
    hidden: true,
    ownerDocument: { createElement: tag => ({ tag }) },
    replaceChildren(...children) { this.children = children; },
  };
  let now = 0;
  let nextId = 0;
  const scheduled = new Map();
  const notice = createDamageNotice(output, {
    setTimer(fn, delay) {
      scheduled.set(++nextId, { time: now + delay, fn });
      return nextId;
    },
    clearTimer(id) { scheduled.delete(id); },
  });
  function elapse(ms) {
    const end = now + ms;
    for (const [id, task] of scheduled) {
      if (task.time <= end) {
        now = task.time;
        scheduled.delete(id);
        task.fn();
      }
    }
    now = end;
  }
  const highlight = text => [{ tone: 'friendly', text }];
  notice.show(highlight('第1戦闘'));
  elapse(2999);
  assert.equal(output.hidden, false);
  assert.equal(output.dataset.fading, undefined);
  elapse(1);
  assert.equal(output.dataset.fading, '');

  notice.show(highlight('第2戦闘'));
  assert.deepEqual(output.children.map(row => row.textContent), ['第2戦闘']);
  assert.equal(output.dataset.fading, undefined);
  elapse(3000);
  assert.equal(output.hidden, false);
  assert.equal(output.dataset.fading, '');
  elapse(250);
  assert.equal(output.hidden, true);
  assert.deepEqual(output.children, []);

  notice.show(highlight('第3戦闘'));
  notice.dismiss();
  assert.equal(output.hidden, true);
  assert.equal(scheduled.size, 0);
  assert.deepEqual(output.children, []);
});
