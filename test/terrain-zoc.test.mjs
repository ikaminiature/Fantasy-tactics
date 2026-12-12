import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { elevationAt, validateMap } from '../src/map.js';
import { cellKey, enemyZones, forwardCost, leaveZoneCosts } from '../src/movement-cost.js';
import { move, movePlans, planAt, rotate, startTurns, undo } from '../src/turns.js';
import { loadDeployment } from '../src/units.js';

const read = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const map = validateMap(read('test-map'));
const roster = loadDeployment(read('unit-types'), read('unit-check-deployment'), map);
const [sword, shield] = roster.units;
const point = (x, y) => ({ x, y });
const flat = { ...map, elevation: undefined, rows: map.rows.map(row => row.map(() => map.legend.indexOf('plain'))) };

function at(unit, x, y, facing, rest) {
  return { ...unit, position: point(x, y), facing, ...rest };
}

test('ZOCは正面と左右のみ。端の範囲外、背面、斜めを含まない', () => {
  for (const [facing, expected] of [
    ['N', ['3,2', '2,3', '4,3']], ['E', ['4,3', '3,2', '3,4']],
    ['S', ['3,4', '2,3', '4,3']], ['W', ['2,3', '3,2', '3,4']],
  ]) {
    const enemy = at(sword, 3, 3, facing, { factionId: 'red' });
    assert.deepEqual(new Set(enemyZones([enemy], 'blue', flat).keys()), new Set(expected));
    assert.equal(enemyZones([enemy], 'red', flat).size, 0);
  }
  const edge = at(sword, 0, 0, 'N', { factionId: 'red' });
  assert.deepEqual([...enemyZones([edge], 'blue', flat).keys()], ['1,0']);
});

test('ZOCは離脱した敵だけ加算し、新規進入・回頭・同一集合では徴収しない', () => {
  const a = at(sword, 2, 3, 'E', { id: 'a', factionId: 'red' });
  const b = at(sword, 4, 3, 'W', { id: 'b', factionId: 'red' });
  const zones = enemyZones([a, b], 'blue', flat);
  assert.deepEqual(leaveZoneCosts(zones, point(3, 3), point(3, 2)).map(exit => exit.cost), [2, 2]);
  assert.deepEqual(leaveZoneCosts(zones, point(3, 2), point(3, 3)), []);
  assert.deepEqual(leaveZoneCosts(zones, point(3, 3), point(3, 3)), []);

  // Distinct source sets on consecutive cells, including a newly entered enemy ZOC.
  const overlap = new Map([[cellKey(point(3, 3)), [a, b]],
    [cellKey(point(3, 2)), [b, { ...shield, id: 'c' }]]]);
  assert.deepEqual(leaveZoneCosts(overlap, point(3, 3), point(3, 2)).map(exit => exit.unitId), ['a']);
  const current = at(sword, 3, 3, 'N');
  const battle = startTurns({ ...roster, units: [current, a, b] }, undefined, read('fatigue-rules'));
  const turned = rotate(battle, current.id, 1);
  assert.equal(turned.units[0].ap, current.ap - 0.5);
  const planned = planAt(movePlans(battle, current.id, flat, { straight: true }), point(3, 2));
  assert.equal(planned.cost, 5);
  assert.equal(planned.breakdown.zoc, 4);
  assert.equal(planned.steps[1].breakdown.exits.length, 2);
  const moved = move(battle, current.id, planned.position, flat, { straight: true });
  assert.equal(moved.units[0].ap, current.ap - planned.cost);
  assert.deepEqual(undo(moved).units[0].position, current.position);
  const zoneSources = state => Array.from(enemyZones(state.units, 'red', flat),
    ([key, units]) => [key, units.map(unit => unit.id)]);
  assert.deepEqual(zoneSources(undo(moved)), zoneSources(battle));
  assert.deepEqual(zoneSources(undo(turned)), zoneSources(battle));
});

test('地形・高度の値を検証し、未定義と進入不可はAPを仮定しない', () => {
  const elevation = flat.rows.map(row => row.map(() => 0));
  elevation[3][4] = 4;
  assert.throws(() => validateMap({ ...flat, elevation }), /高度/);
  elevation[3][4] = 1;
  elevation[3][5] = 3;
  const terrain = { ...flat, elevation, rows: flat.rows.map(row => [...row]),
    legend: [...flat.legend, 'deep-water'],
    terrains: { ...flat.terrains, 'deep-water': { name: '深水', color: '#17324b' } } };
  terrain.rows[3][4] = terrain.legend.indexOf('forest');
  terrain.rows[3][6] = terrain.legend.indexOf('deep-water');
  assert.equal(elevationAt(validateMap(terrain), 5, 3), 3);

  // Synthetic costs exercise the mechanism without specifying production balance.
  const synthetic = at(sword, 3, 3, 'E',
    { type: { ...sword.type, terrainAp: { plain: 1, forest: 2, 'deep-water': null }, elevationAp: { 1: 0.5, '-1': 1 } } });
  const expected = { terrain: 2, elevation: 0.5, transit: 1, zoc: 0, rotation: 0, statusAp: 0, exits: [] };
  assert.deepEqual(forwardCost(synthetic, terrain, point(3, 3), point(4, 3), true, new Map()), expected);
  assert.equal(forwardCost(synthetic, terrain, point(4, 3), point(3, 3), false, new Map()).elevation, 1);
  assert.equal(forwardCost(synthetic, terrain, point(4, 3), point(5, 3), false, new Map()), null);
  assert.equal(forwardCost(synthetic, terrain, point(5, 3), point(6, 3), false, new Map()), null);
  assert.equal(forwardCost({ ...sword, type: { ...sword.type, terrainAp: {} } }, terrain,
    point(3, 3), point(4, 3), false, new Map()), null);
});

test('地形・高度・味方通過・敵ごとのZOCを同じ経路で合算する', () => {
  const terrain = { ...flat, rows: flat.rows.map(row => [...row]),
    elevation: flat.rows.map(row => row.map(() => 0)) };
  terrain.rows[3][3] = terrain.legend.indexOf('forest');
  terrain.elevation[3][3] = terrain.elevation[3][4] = 1;
  const mover = at(sword, 2, 3, 'E', { type: {
    ...sword.type, terrainAp: { plain: 1, forest: 2 }, elevationAp: { 1: 0.5 },
  } });
  const ally = at(shield, 3, 3, 'N');
  const enemy = at(shield, 2, 4, 'N', { id: 'enemy', factionId: 'red' });
  const initial = startTurns({ ...roster, units: [mover, ally, enemy] }, undefined, read('fatigue-rules'));
  const options = { straight: true };
  const plan = planAt(movePlans(initial, mover.id, terrain, options), point(4, 3));
  assert.equal(plan.cost, 7.5);
  assert.deepEqual(plan.breakdown, { terrain: 3, elevation: 0.5, transit: 1, zoc: 3, rotation: 0, statusAp: 0 });
  assert.equal(move(initial, mover.id, plan.position, terrain, options).units[0].ap, 2.5);
});

test('承認済みの基本8兵種×14地形のAPと登下降を適用する', () => {
  const terrainIds = ['plain', 'road', 'grass', 'wasteland', 'forest', 'deep-forest',
    'sand', 'swamp', 'rock', 'shallow-water', 'river', 'deep-water', 'bridge', 'snow'];
  const swordCosts = [1, 0.5, 1, 1.5, 2, 3, 2, 3, 2, 2, 3, null, 1, 2];
  const expected = {
    sword: swordCosts,
    shield: [1.5, 1, 1.5, 2, 2.5, 4, 3, 4, 3, 3, 4, null, 1.5, 3],
    spear: swordCosts,
    bow: [1, 0.5, 1, 1.5, 1.5, 2.5, 2, 3, 2, 2, 3, null, 1, 2],
    light: [0.5, 0.5, 0.5, 1, 1, 1.5, 1.5, 2, 1.5, 1.5, 2, null, 0.5, 1.5],
    cavalry: [0.5, 0.5, 0.5, 2, 2, null, 2, 4, 3, 2, 4, null, 0.5, 2],
    mage: swordCosts,
    healer: swordCosts,
  };
  const profiles = read('unit-types').unitTypes;
  const terrain = { ...flat, legend: terrainIds, rows: flat.rows.map(row => row.map(() => 0)),
    elevation: flat.rows.map(row => row.map(() => 0)) };
  const from = point(0, 0);
  const to = point(1, 0);
  const zones = new Map();
  for (const type of profiles) {
    const unit = { type };
    terrain.elevation[0][1] = 0;
    const actual = terrainIds.map((_, index) => {
      terrain.rows[0][1] = index;
      return forwardCost(unit, terrain, from, to, false, zones)?.terrain ?? null;
    });
    assert.deepEqual(actual, expected[type.id]);
    terrain.rows[0][1] = terrainIds.indexOf('forest');
    terrain.elevation[0][1] = 1;
    const additional = { shield: [1.5, 1], light: [0.5, 0], cavalry: [2, 1] }[type.id] ?? [1, 0.5];
    assert.equal(forwardCost(unit, terrain, from, to, false, zones).elevation, additional[0]);
    assert.equal(forwardCost(unit, terrain, to, from, false, zones).elevation, additional[1]);
    for (const level of [2, 3]) {
      terrain.elevation[0][1] = level;
      assert.equal(forwardCost(unit, terrain, from, to, false, zones)?.elevation ?? null,
        type.id === 'light' && level === 2 ? 2 : null);
      assert.equal(forwardCost(unit, terrain, to, from, false, zones)?.elevation ?? null,
        type.id === 'light' && level === 2 ? 1 : null);
    }
  }
});
