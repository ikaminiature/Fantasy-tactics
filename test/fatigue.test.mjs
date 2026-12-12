import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { executeAttack, predictCombat, validateCombatRules } from '../src/combat.js';
import { fatigueBand, fieldRecovery, stepFatigue, validateFatigueRules } from '../src/fatigue.js';
import { validateMap } from '../src/map.js';
import { endTurn, move, movePlans, planAt, predictRest, rest, rotate, startTurns, undo } from '../src/turns.js';
import { loadDeployment } from '../src/units.js';

const read = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const fixture = validateMap(read('test-map'));
const combatRules = validateCombatRules(read('combat-rules'), fixture);
const fatigueRules = validateFatigueRules(read('fatigue-rules'), fixture);
const roster = loadDeployment(read('unit-types'), read('unit-check-deployment'), fixture);
const [sword, shield, spear] = roster.units;
const point = (x, y) => ({ x, y });
const at = (unit, x, y, facing, patch) => ({ ...unit, position: point(x, y), facing, ...patch });
const start = (...units) => startTurns({ ...roster, units }, combatRules, fatigueRules);
function flatMap() {
  return { ...fixture, rows: fixture.rows.map(row => row.map(() => fixture.legend.indexOf('plain'))),
    elevation: fixture.rows.map(row => row.map(() => 0)) };
}

test('地形倍率と登下降を1歩ごとに四捨五入し、味方通過・ZOC・回頭は疲労を加算しない', () => {
  const map = flatMap();
  map.rows[6][5] = map.legend.indexOf('forest');
  map.elevation[6][5] = 1;
  const mover = at(shield, 4, 6, 'E', { ap: 10, fatigue: 1, type: { ...shield.type, apMax: 10 } });
  const ally = at(sword, 5, 6, 'N');
  const enemy = at(spear, 4, 7, 'N');
  const state = start(mover, ally, enemy);
  // Isolate a sword's ZOC and allow enough AP for the full straight path.
  const withSwordZone = { ...state, units: [mover, ally, { ...enemy, type: sword.type }] };
  const plan = planAt(movePlans(withSwordZone, shield.id, map, { straight: true }), point(6, 6));
  assert.equal(plan.breakdown.transit, 1.5);
  assert.equal(plan.breakdown.zoc, 2);
  assert.equal(plan.fatigueAfter, 9.5); // 1 + (2 × 2 + 1.5) + (2 × 1 + 1)
  const moved = move(withSwordZone, shield.id, plan.position, map, { straight: true });
  assert.equal(moved.units[0].fatigue, plan.fatigueAfter);
  assert.equal(undo(moved).units[0].fatigue, 1);
  assert.equal(rotate(withSwordZone, shield.id, 1).units[0].fatigue, 1);
  map.rows[6][6] = map.legend.indexOf('road');
  const half = { ...sword, type: { ...sword.type,
    fatigueRates: { ...sword.type.fatigueRates, move: 0.5 } } };
  assert.equal(stepFatigue(half, map, point(7, 6), point(6, 6), fatigueRules), 0.5);
  assert.equal(stepFatigue(mover, map, point(4, 6), point(5, 6), fatigueRules), 5.5);
});

test('自然疲労回復後の疲労率でAP回復を計算し、敵ZOC内でも自然回復する', () => {
  for (const [fatigue, apPercent, attack] of [
    [4.5, 100, 0], [5, 90, 0], [10, 80, -1], [15, 60, -2], [20, 40, -3],
  ]) {
    assert.deepEqual(fatigueBand({ ...sword, fatigue }, fatigueRules),
      { minimumPercent: fatigue < 5 ? 0 : fatigue * 5, apPercent, attack });
  }
  const red = at(spear, 5, 5, 'S', { fatigue: 20, ap: 1,
    type: { ...spear.type, apRecovery: 5.5 } });
  const blue = at(sword, 5, 6, 'N', { restRemainders: { hp: 1, fatigue: 0 } });
  const state = endTurn(start(blue, red));
  assert.equal(state.units[1].fatigue, 14);
  assert.equal(state.units[1].ap, 5.5); // 1 + roundHalfUp(5.5 × 0.8, 0.5)
  assert.equal(state.units[0].restRemainders, undefined);
  assert.equal(predictRest(state, red.id, flatMap(), 'balanced', 0.5), null);
});

test('最大疲労でも移動・攻撃・反撃でき、疲労の加算はダメージ計算の後', () => {
  const map = flatMap();
  const attacker = at(sword, 3, 3, 'E', { fatigue: 9.5 });
  const defender = at(spear, 4, 3, 'W', { fatigue: 20, ap: 0 });
  const state = start(attacker, defender);
  const forecast = predictCombat(state, attacker.id, defender.id, map);
  assert.equal(forecast.attack.damage, 2);
  assert.equal(forecast.attack.fatigueAttack, 0);
  assert.equal(forecast.counter.fatigueAttack, -3);
  assert.equal(forecast.counter.damage, 0);
  assert.equal(forecast.attackerFatigueAfter, 11.5);
  assert.equal(forecast.defenderFatigueAfter, 20);
  const result = executeAttack(state, attacker.id, defender.id, map);
  assert.equal(result.state.units[0].fatigue, forecast.attackerFatigueAfter);
  const exhausted = start({ ...attacker, fatigue: 20 }, defender);
  assert.ok(predictCombat(exhausted, attacker.id, defender.id, map));
  assert.equal(move(exhausted, attacker.id, point(3, 2), map).units[0].fatigue, 20);
  const countering = executeAttack(start(attacker, { ...defender, fatigue: 4.5 }), attacker.id, defender.id, map);
  assert.equal(countering.state.units[1].fatigue, 6.5);
  assert.equal(countering.state.units[1].ap, 0);
});

test('休息は0.5 AP刻みで端数を蓄積し、移動・攻撃で保持し、上限とターン終了で消す', () => {
  const map = flatMap();
  const blue = at(sword, 3, 3, 'N', { hp: 12, fatigue: 5 });
  const red = at(spear, 3, 0, 'N', { fatigue: 20 });
  let state = start(blue, red);
  for (let i = 0; i < 4; i++) state = rest(state, blue.id, map, 'balanced', 0.5);
  assert.equal(state.units[0].hp, 13);
  assert.equal(state.units[0].fatigue, 1);
  assert.equal(state.units[0].ap, 8);
  state = rest(state, blue.id, map, 'balanced', 0.5);
  state = move(state, blue.id, point(3, 1), map);
  assert.equal(state.units[0].restRemainders.hp, 1);
  state = executeAttack(state, blue.id, red.id, map).state;
  assert.equal(state.units[0].restRemainders.hp, 1);
  state = rest(state, blue.id, map, 'fatigue', 0.5);
  assert.equal(state.units[0].restRemainders.hp, 1);
  state = rest(state, blue.id, map, 'hp', 0.5);
  assert.equal(state.units[0].restRemainders.hp, 3);
  assert.equal(state.history.length, 0);
  assert.equal(endTurn(state).units[0].restRemainders, undefined);
  const closeToCap = { ...blue, hp: 19, fatigue: 0.5, restRemainders: { hp: 3, fatigue: 0 } };
  const capped = fieldRecovery(closeToCap, fatigueRules.fieldRest.balanced, 1);
  assert.equal(capped.hp, 20);
  assert.equal(capped.fatigue, 0);
  assert.deepEqual(capped.restRemainders, { hp: 0, fatigue: 0 });
  const quarter = fieldRecovery(blue, { hp: 0, fatigue: 0.5 }, 0.5);
  assert.equal(quarter.fatigue, 5);
  assert.equal(quarter.restRemainders.fatigue, 1);
  assert.equal(fieldRecovery({ ...blue, ...quarter }, { hp: 0, fatigue: 0.5 }, 0.5).fatigue, 4.5);
  assert.equal(predictRest(start(blue, red), blue.id, map, 'balanced', 0.25), null);
});
