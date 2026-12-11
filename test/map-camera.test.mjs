import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fitCamera, moveCamera, stepScale, tileAt } from '../src/camera.js';
import { createGesture } from '../src/gesture.js';
import { drawTerrain, terrainAt, validateMap } from '../src/map.js';

function loadMap(name) {
  return validateMap(JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url))));
}

const map = loadMap('fixed-map');

test('固定マップと独立したテストマップは各625マス、24px基準', () => {
  const fixture = loadMap('test-map');
  assert.notDeepEqual(map.rows, fixture.rows);
  for (const data of [map, fixture]) {
    assert.equal(data.rows.flat().length, 625);
    assert.equal(data.tileSize, 24);
    let tiles = 0;
    drawTerrain({
      fillRect(x, y, width, height) {
        if (width !== 24 || height !== 24) return;
        if (!Object.values(data.terrains).some(terrain => terrain.color === this.fillStyle)) return;
        assert.equal(x, (tiles % 25) * 24);
        assert.equal(y, Math.floor(tiles / 25) * 24);
        assert.equal(this.fillStyle, terrainAt(data, x / 24, y / 24).color);
        tiles++;
      },
    }, data);
    assert.equal(tiles, 625);
  }
  assert.throws(() => validateMap({ ...map, legend: ['unknown'] }));
});

test('全体表示は余白の内側に収まり、600px四方がすべて選択可能', () => {
  const camera = fitCamera({ width: 1024, height: 744 }, { width: 600, height: 600 },
    { top: 80, bottom: 64, left: 16, right: 16 });
  assert.deepEqual(camera, { x: 212, y: 80, scale: 1 });
  assert.deepEqual(tileAt(camera, map, { x: 212, y: 80 }), { x: 0, y: 0 });
  assert.deepEqual(tileAt(camera, map, { x: 811.99, y: 679.99 }), { x: 24, y: 24 });
  assert.equal(tileAt(camera, map, { x: 812, y: 680 }), null);
  const small = fitCamera({ width: 568, height: 320 }, { width: 600, height: 600 },
    { top: 80, bottom: 64, left: 16, right: 16 });
  assert.ok(small.scale < 0.5);
  assert.ok(small.y + 600 * small.scale <= 320 - 64);
});

test('ズームボタンは整数の段階を選び、0.5〜6倍に制限する', () => {
  assert.equal(stepScale(1.5, 1), 2);
  assert.equal(stepScale(1.5, -1), 1);
  assert.equal(stepScale(2, -1), 1);
  assert.equal(stepScale(1, -1), 0.5);
  assert.equal(stepScale(0.5, 1), 1);
  assert.equal(stepScale(6, 1), 6);
  assert.deepEqual(moveCamera({ x: 12, y: 24, scale: 1 },
    { x: 100, y: 100 }, { x: 100, y: 100 }, 2), { x: -76, y: -52, scale: 2 });
});

test('タップのみ選択し、ドラッグ、ピンチ、取消では選択しない', () => {
  let camera = { x: 0, y: 0, scale: 1 };
  const selections = [];
  const gestures = createGesture({
    getCamera: () => camera,
    setCamera: next => { camera = next; },
    select: point => selections.push(point),
  });
  gestures.start(1, { x: 10, y: 10 });
  gestures.end(1, { x: 12, y: 10 });
  gestures.start(1, { x: 0, y: 0 });
  gestures.move(1, { x: 4, y: 0 });
  gestures.end(1, { x: 16, y: 0 });
  assert.deepEqual(camera, { x: 16, y: 0, scale: 1 });

  gestures.start(1, { x: 20, y: 20 });
  gestures.start(2, { x: 40, y: 20 });
  gestures.move(1, { x: 10, y: 20 });
  gestures.move(2, { x: 50, y: 20 });
  assert.deepEqual(camera, { x: 2, y: -20, scale: 2 });
  gestures.end(2, { x: 50, y: 20 });
  gestures.move(1, { x: 20, y: 30 });
  gestures.end(1, { x: 20, y: 30 });
  assert.deepEqual(camera, { x: 12, y: -10, scale: 2 });

  gestures.start(3, { x: 10, y: 10 });
  gestures.cancel(3);
  gestures.end(3, { x: 10, y: 10 });
  assert.deepEqual(selections, [{ x: 12, y: 10 }]);
});
