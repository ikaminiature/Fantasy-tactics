import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { abilityTargets, predictAbility, useAbility } from '../src/abilities.js';
import { abilityLines } from '../src/combat-view.js';
import { predictCombat, executeAttack } from '../src/combat.js';
import { stepFatigue } from '../src/fatigue.js';
import { forwardCost, enemyZones } from '../src/movement-cost.js';
import { endTurn, move, movePlans, planAt, rest, rotate, startTurns, undo } from '../src/turns.js';
import { loadDeployment } from '../src/units.js';

const read = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const original = read('test-map');
const roster = loadDeployment(read('unit-types'), read('ability-check-deployment'), original);
const abilities = read('abilities').abilities;
const combat = read('combat-rules');
const fatigue = read('fatigue-rules');
const at = (x, y) => ({ x, y });
const flat = () => ({ ...original, elevation: original.rows.map(row => row.map(() => 0)),
  rows: original.rows.map(row => row.map(() => original.legend.indexOf('plain'))) });
const skill = id => abilities.find(ability => ability.id === id);
const actor = (id, x, y, patch = {}) => ({
  ...roster.units.find(unit => unit.id === id), position: at(x, y), ...patch,
});
const start = (...units) => startTurns({ ...roster, units }, combat, fatigue);
const clear = (state, id) => state.units.find(unit => unit.id === id);

test('8兵種のテスト配置と軽装兵の高度差・離脱軽減', () => {
  assert.equal(new Set(roster.units.filter(unit => unit.factionId === 'blue').map(unit => unit.typeId)).size, 8);
  const map = flat();
  const light = actor('blue-light', 4, 4);
  const a = actor('red-spear', 4, 5, { facing: 'N' });
  const b = actor('red-shield', 3, 4, { facing: 'E' });
  map.elevation[4][5] = 2;
  const forward = forwardCost(light, map, light.position, at(5, 4), false, enemyZones([a, b], 'blue', map));
  assert.equal(forward.elevation, 2);
  assert.deepEqual(forward.exits.map(exit => exit.cost), [1.5, 1.5]);
  assert.equal(stepFatigue(light, map, light.position, at(5, 4), fatigue), 2.5);
});

test('強打・長槍の予測と反撃は通常戦闘式を共有する', () => {
  const map = flat();
  const sword = actor('blue-sword', 2, 1, { fatigue: 0 });
  const enemy = actor('red-spear', 3, 1);
  const initial = { ...start(sword, enemy), history: [{}] };
  const power = skill('power-strike');
  const plan = abilityTargets(initial, sword.id, power, map).values().next().value;
  assert.equal(plan.combat.attack.damage, 6);
  assert.equal(plan.combat.counter.damage, 2);
  const used = useAbility(initial, sword.id, power, enemy.position, map);
  assert.equal(used.state.units[0].ap, 5);
  assert.equal(used.state.units[0].fatigue, 4);
  assert.equal(used.state.history.length, 0);

  const spear = actor('blue-spear', 1, 1);
  const ally = actor('blue-shield', 2, 1);
  const long = skill('long-spear');
  assert.equal(predictAbility(start(spear, ally, enemy), spear.id, long, enemy.position, map).combat.counter, null);
  assert.equal(predictAbility(start(spear, { ...ally, factionId: 'red' }, enemy),
    spear.id, long, enemy.position, map), null);
});

test('態勢の正面効果、反撃での維持と回頭による解除、左右の盾支援', () => {
  const map = flat();
  const blue = actor('blue-shield', 4, 4, { fatigue: 0 });
  const red = actor('red-spear', 5, 4, { fatigue: 0 });
  const guarded = useAbility(start(blue, red), blue.id, skill('guard'), blue.position, map).state;
  assert.equal(clear(guarded, blue.id).statuses[0].id, 'guard');
  const attacked = executeAttack(endTurn(guarded), red.id, blue.id, map);
  assert.equal(attacked.result.attack.defense, 8);
  assert.equal(clear(attacked.state, blue.id).statuses[0].id, 'guard');
  assert.equal(predictCombat(guarded, blue.id, red.id, map).counter.defense, 6);
  assert.deepEqual(clear(rotate(guarded, blue.id, 1), blue.id).statuses, []);
  assert.equal(clear(undo(rotate(guarded, blue.id, 1)), blue.id).statuses[0].id, 'guard');
  const ally = actor('blue-spear', 4, 5);
  assert.equal(predictCombat(endTurn(start(blue, ally, { ...red, position: at(5, 5) })),
    red.id, ally.id, map).attack.defense, 5);
  const braced = useAbility(start(ally, { ...red, position: at(5, 5) }), ally.id, skill('brace'), ally.position, map).state;
  const result = predictCombat(endTurn(braced), red.id, ally.id, map);
  assert.equal(result.counter.attack, 9);
});

test('奇襲は側背面のみ、背面ATK加算と丸め前の反撃半減を適用する', () => {
  const map = flat();
  const light = actor('blue-light', 3, 2, { facing: 'E', fatigue: 0 });
  const target = actor('red-spear', 4, 2, { facing: 'E', fatigue: 0 });
  const ambush = skill('ambush');
  const plan = predictAbility(start(light, target), light.id, ambush, target.position, map);
  assert.equal(plan.combat.attack.attack, 9);
  assert.equal(plan.combat.counter.damage, 0);
  const side = { ...target, facing: 'N', type: { ...target.type, weapon: { ...target.type.weapon, attack: 6 } } };
  const flank = predictAbility(start(light, side), light.id, ambush, side.position, map);
  assert.equal(flank.combat.counter.attack, 4.5);
  assert.equal(flank.combat.counter.damage, 1);
  assert.equal(predictAbility(start(light, { ...target, facing: 'W' }),
    light.id, ambush, target.position, map), null);
});

test('火球は空きマスを中心にし、術者・味方・敵に同時適用して反撃を誘発しない', () => {
  const map = flat();
  const mage = actor('blue-mage', 3, 3, { hp: 2, fatigue: 0 });
  const ally = actor('blue-healer', 4, 2, { hp: 2 });
  const enemy = actor('red-spear', 5, 3, { hp: 1 });
  const diagonal = actor('red-bow', 5, 2);
  const fireball = skill('fireball');
  const initial = start(mage, ally, enemy, diagonal);
  const target = at(4, 3);
  const plan = predictAbility(initial, mage.id, fireball, target, map);
  assert.deepEqual(plan.changes.map(entry => entry.unit.id), [mage.id, ally.id, enemy.id]);
  assert.equal(plan.affectedTiles.length, 5);
  assert.ok(abilityLines(plan, 'blue').some(line => line.text.includes('誤射警告')));
  assert.ok(abilityLines(plan, 'blue').some(line => line.text.includes('自傷')));
  const result = useAbility(initial, mage.id, fireball, target, map);
  assert.deepEqual(result.state.units.map(unit => unit.id), [diagonal.id]);
  assert.equal(result.result.combat, undefined);
  assert.equal(initial.units[0].hp, 2);
});

test('弱体・束縛は非重複で次自ターン終了まで。浄化は悪性状態を1つだけ選ぶ', () => {
  const map = flat();
  const mage = actor('blue-mage', 2, 2);
  const enemy = actor('red-spear', 4, 2);
  let state = start(mage, enemy);
  state = useAbility(state, mage.id, skill('bind'), enemy.position, map).state;
  state = useAbility(state, mage.id, skill('bind'), enemy.position, map).state;
  assert.equal(clear(state, enemy.id).statuses.length, 1);
  const red = endTurn(state);
  assert.equal(planAt(movePlans(red, enemy.id, map, { straight: true }), at(3, 2)).cost, 2);
  assert.deepEqual(clear(endTurn(red), enemy.id).statuses, []);

  const healer = actor('blue-healer', 3, 2);
  const ally = actor('blue-shield', 4, 2, { statuses: [skill('bind').effect, skill('weaken').effect, skill('guard').effect] });
  const support = start(healer, ally);
  const cleanse = skill('cleanse');
  assert.equal(predictAbility(support, healer.id, cleanse, ally.position, map).choices.length, 2);
  assert.strictEqual(useAbility(support, healer.id, cleanse, ally.position, map).state, support);
  const cleaned = useAbility(support, healer.id, cleanse, ally.position, map, 'bind').state;
  assert.deepEqual(clear(cleaned, ally.id).statuses.map(effect => effect.id), ['weaken', 'guard']);
  assert.equal(predictAbility(cleaned, healer.id, cleanse, ally.position, map).effectId, 'weaken');
  assert.equal(predictAbility(support, healer.id, skill('vigor'), healer.position, map), null);
  const healed = useAbility(support, healer.id, skill('heal'), ally.position, map).state;
  assert.equal(clear(healed, ally.id).hp, ally.type.hpMax);
});

test('騎兵の直進距離・目標の高低・解除とUndoを反映する', () => {
  const map = flat();
  const cavalry = actor('blue-cavalry', 2, 2, { fatigue: 0 });
  const enemy = actor('red-shield', 5, 2);
  const initial = start(cavalry, enemy);
  const straight = move(initial, cavalry.id, at(4, 2), map, { straight: true });
  assert.equal(predictCombat(straight, cavalry.id, enemy.id, map).attack.charge, 2);
  map.elevation[2][4] = 1;
  assert.equal(predictCombat(straight, cavalry.id, enemy.id, map).attack.charge, 4);
  map.elevation[2][5] = 2;
  assert.equal(predictCombat(straight, cavalry.id, enemy.id, map).attack.charge, 0);
  assert.equal(move(initial, cavalry.id, at(4, 2), map, { straight: true }).units[0].charge.blocked, true);
  map.elevation[2][4] = map.elevation[2][5] = 0;
  const rotation = rotate(straight, cavalry.id, 1);
  assert.equal(rotation.units[0].charge.blocked, true);
  assert.equal(undo(rotation).units[0].charge.distance, 2);
  assert.equal(rest(straight, cavalry.id, map, 'balanced', 0.5), straight);
  const clearGround = start(cavalry);
  assert.equal(rest(move(clearGround, cavalry.id, at(4, 2), map), cavalry.id, map, 'balanced', 0.5)
    .units[0].charge.blocked, true);
});
