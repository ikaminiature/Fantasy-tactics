import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { endTurn, isComplete, move, movePlans, planAt, rotate, startTurns,
  toggleComplete, undo } from '../src/turns.js';
import { loadDeployment } from '../src/units.js';

const read = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const mapData = read('test-map');
// These Ver.0.03 regression cases use a flat, all-plain map.
const map = { ...mapData, elevation: undefined,
  rows: mapData.rows.map(row => row.map(() => mapData.legend.indexOf('plain'))) };
const roster = loadDeployment(read('unit-types'), read('unit-check-deployment'), map);
const [sword, shield, spear] = roster.units;

function unit(state, id = sword.id) {
  return state.units.find(entry => entry.id === id);
}

function scenario(units) {
  return startTurns({ ...roster, units }, undefined, read('fatigue-rules'));
}

test('陣営ターンが交互に進み、持ち越しAPに回復量を加算して上限を適用する', () => {
  const custom = { ...sword, type: { ...sword.type, apRecovery: 3 }, ap: 2, complete: true };
  const initial = scenario([custom, shield, spear]);
  assert.equal(initial.round, 1);
  assert.equal(initial.factions[initial.active].id, 'blue');
  assert.strictEqual(rotate(initial, spear.id, 1), initial);
  const red = endTurn(initial);
  assert.equal(red.round, 1);
  assert.equal(red.factions[red.active].id, 'red');
  assert.equal(unit(red, spear.id).ap, 8);
  assert.equal(unit(red, spear.id).fatigue, 14);
  assert.equal(unit(red).ap, 2);
  assert.equal(isComplete(unit(red)), true);
  const blue = endTurn(red);
  assert.equal(blue.round, 2);
  assert.equal(unit(blue).ap, 5);
  assert.equal(isComplete(unit(blue)), false);
  assert.equal(unit(blue, shield.id).ap, 8);
});

test('前進先は正面のみで、横・後ろの経路には有料回頭が含まれる', () => {
  const initial = scenario([{ ...sword, position: { x: 4, y: 4 }, facing: 'N', ap: 2 }]);
  const forward = { x: 4, y: 3 };
  const side = { x: 5, y: 4 };
  const back = { x: 4, y: 5 };
  assert.equal(planAt(movePlans(initial, sword.id, map, { straight: true }), forward).cost, 1);
  assert.strictEqual(move(initial, sword.id, side, map, { straight: true }), initial);
  const plans = movePlans(initial, sword.id, map);
  assert.equal(planAt(plans, side).cost, 1.5);
  assert.equal(planAt(plans, back).cost, 2);
  assert.equal(planAt(movePlans(initial, sword.id, map, { facing: 'N' }), side).cost, 2);
  assert.strictEqual(move(initial, sword.id, { x: 4, y: 7 }, map), initial);
  const moved = move(initial, sword.id, side, map);
  assert.deepEqual(unit(moved).position, side);
  assert.equal(unit(moved).ap, 0.5);
  assert.equal(unit(moved).facing, 'E');
  assert.strictEqual(rotate(moved, sword.id, 2), moved);
  assert.equal(unit(rotate(moved, sword.id, 1)).ap, 0);
});

test('味方通過を加算し、味方マスで停止・回頭できず、敵マスに入れない', () => {
  const initial = scenario([
    { ...sword, position: { x: 1, y: 4 }, facing: 'E', ap: 7 },
    { ...shield, position: { x: 2, y: 4 } },
    { ...shield, id: 'ally-2', position: { x: 3, y: 4 } },
    { ...spear, position: { x: 7, y: 4 } },
  ]);
  const options = { straight: true };
  const plans = movePlans(initial, sword.id, map, options);
  const target = { x: 6, y: 4 };
  assert.deepEqual(planAt(plans, target).steps.map(step => step.cost), [0, 2, 4, 5, 6, 7]);
  assert.equal(planAt(plans, { x: 2, y: 4 }), undefined);
  assert.equal(planAt(plans, { x: 7, y: 4 }), undefined);
  assert.strictEqual(move(initial, sword.id, { x: 3, y: 4 }, map, options), initial);
  assert.equal(unit(move(initial, sword.id, target, map, options)).ap, 0);

  const low = scenario([{ ...initial.units[0], ap: 2 }, initial.units[1]]);
  const lowPlans = movePlans(low, sword.id, map);
  assert.equal(planAt(lowPlans, { x: 2, y: 3 }), undefined);
  assert.equal(planAt(lowPlans, { x: 3, y: 4 }), undefined);

  const heavy = scenario([
    { ...shield, position: { x: 1, y: 4 }, facing: 'E' },
    { ...sword, position: { x: 2, y: 4 } },
  ]);
  assert.equal(planAt(movePlans(heavy, shield.id, map, options), { x: 3, y: 4 }).cost, 4.5);
});

test('自由な切替と完了マークにかかわらず行動でき、陣営全体を逆順にUndoする', () => {
  const initial = scenario([sword, shield, { ...spear, position: { x: 20, y: 20 } }]);
  const moved = move(initial, sword.id, { x: 12, y: 10 }, map);
  const rotated = rotate(moved, shield.id, 2);
  const marked = toggleComplete(rotated, sword.id);
  assert.equal(unit(marked).ap, 9);
  assert.equal(isComplete(unit(marked)), true);
  assert.equal(unit(marked, shield.id).ap, 3.5);
  assert.equal(unit(rotate(marked, sword.id, -1)).ap, 8.5);
  const restoreRotation = undo(marked);
  assert.deepEqual(unit(restoreRotation, shield.id), { ...shield, complete: false });
  assert.equal(isComplete(unit(restoreRotation)), true);
  assert.equal(isComplete(unit(restoreRotation, shield.id)), false);
  assert.equal(isComplete(unit(restoreRotation, spear.id)), true);
  const restoreMove = undo(restoreRotation);
  assert.deepEqual(unit(restoreMove).position, sword.position);
  assert.equal(unit(restoreMove).facing, sword.facing);
  assert.equal(unit(restoreMove).ap, sword.ap);
  assert.equal(isComplete(unit(restoreMove)), false);
  assert.equal(isComplete(unit(toggleComplete(marked, sword.id))), false);
  assert.equal(isComplete(spear), true);
  assert.equal(endTurn(marked).history.length, 0);
});


test('Undoは対象の完了マークだけを解除し、AP 0 は復元後も自動完了になる', () => {
  const initial = scenario([
    { ...sword, ap: 1 },
    { ...shield, complete: true },
    { ...spear, position: { x: 20, y: 20 } },
  ]);
  const moved = move(initial, sword.id, { x: 12, y: 10 }, map);
  assert.equal(unit(moved).ap, 0);
  assert.equal(isComplete(unit(moved)), true);
  const restored = undo(moved);
  assert.equal(unit(restored).ap, 1);
  assert.equal(isComplete(unit(restored)), false);
  assert.strictEqual(unit(restored, shield.id), unit(moved, shield.id));
  assert.equal(isComplete(unit(restored, shield.id)), true);
  assert.strictEqual(unit(restored, spear.id), unit(moved, spear.id));

  const rotated = rotate(initial, sword.id, 1);
  assert.equal(isComplete(unit(undo(toggleComplete(rotated, sword.id)))), false);

  // A synthetic history entry covers a restored AP of zero. In this phase
  // an AP-consuming move or rotation cannot normally start from zero.
  const [entry] = moved.history;
  const zero = undo({
    ...moved,
    units: moved.units.map(item => item.id === sword.id ? { ...item, complete: true } : item),
    history: [{ ...entry, ap: 0 }],
  });
  assert.equal(unit(zero).ap, 0);
  assert.equal(unit(zero).complete, false);
  assert.equal(isComplete(unit(zero)), true);
});
