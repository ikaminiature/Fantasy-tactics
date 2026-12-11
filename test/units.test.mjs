import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateMap } from '../src/map.js';
import { drawUnits, unitStatus } from '../src/unit-view.js';
import { loadDeployment } from '../src/units.js';

const read = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const catalog = read('unit-types');
const opening = read('opening-deployment');
const map = validateMap(read('fixed-map'));
const fixture = read('unit-check-deployment');
const testMap = validateMap(read('test-map'));

test('通常配置は2陣営に各10体、各マスに1体', () => {
  const roster = loadDeployment(catalog, opening, map);
  assert.equal(roster.units.length, 20);
  for (const faction of opening.factions) {
    assert.equal(roster.units.filter(unit => unit.factionId === faction.id).length, 10);
  }
  for (const unit of roster.units) {
    assert.equal(roster.at(unit.position).id, unit.id);
    assert.equal(unit.hp, unit.type.hpMax);
    assert.equal(unit.ap, unit.type.apMax);
    assert.equal(unit.fatigue, 0);
  }
  assert.equal(roster.at({ x: 0, y: 0 }), undefined);
  assert.equal(roster.at({ x: 33, y: 7 }), undefined);
  assert.equal(roster.at(null), undefined);
});

test('テスト配置は4方向とHP・半刻みAP・疲労を独立データから表示する', () => {
  const roster = loadDeployment(catalog, fixture, testMap);
  assert.deepEqual(new Set(roster.units.map(unit => unit.facing)), new Set(['N', 'E', 'S', 'W']));
  assert.equal(unitStatus(roster.at({ x: 11, y: 13 })),
    '青陣営 盾兵 · 東向き · HP 12/24 · AP 4.5/8 · 疲労 7.5/25');
  assert.equal(unitStatus(roster.at({ x: 13, y: 11 })),
    '赤陣営 槍兵 · 南向き · HP 5/20 · AP 0/10 · 疲労 20/20 · 行動完了');
  assert.throws(() => loadDeployment(catalog, fixture, map), /形式/);
});

test('重複したマス・ID、範囲外、未知の参照や向き、不正な状態を拒否する', () => {
  const [first, second, ...rest] = fixture.initialRoster;
  for (const invalid of [
    { ...first, position: second.position },
    { ...first, id: second.id },
    { ...first, position: { x: -1, y: 0 } },
    { ...first, typeId: 'missing' },
    { ...first, factionId: 'missing' },
    { ...first, facing: 'NE' },
    { ...first, hp: 20.5 },
    { ...first, ap: 4.2 },
    { ...first, fatigue: 21 },
  ]) {
    assert.throws(() => loadDeployment(catalog,
      { ...fixture, initialRoster: [invalid, second, ...rest] }, testMap));
  }
});

test('仮描画は4方向の矢印とHPに応じた長さのバーを各マス内に描く', () => {
  const roster = loadDeployment(catalog, fixture, testMap);
  const pixels = [];
  drawUnits({
    fillRect(x, y, width, height) {
      pixels.push({ x, y, width, height, color: this.fillStyle });
    },
  }, roster.units, 24);
  const tips = [[12, 6], [16, 10], [12, 14], [8, 10]];
  for (const [index, unit] of roster.units.entries()) {
    const left = unit.position.x * 24;
    const top = unit.position.y * 24;
    const [dx, dy] = tips[index];
    assert.ok(pixels.some(pixel =>
      pixel.color === '#fff2d4' && pixel.x === left + dx && pixel.y === top + dy));
    assert.ok(pixels.some(pixel =>
      pixel.color === '#a9df85' && pixel.x === left + 4 && pixel.y === top + 20 &&
      pixel.width === Math.ceil(16 * unit.hp / unit.type.hpMax)));
  }
});
