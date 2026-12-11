import { fitCamera, moveCamera, stepScale, tileAt } from './camera.js';
import { createGesture } from './gesture.js';
import { drawTerrain, terrainAt, validateMap } from './map.js';
import { drawUnits, unitStatus } from './unit-view.js';
import { loadDeployment } from './units.js';

const canvas = document.querySelector('#map');
const context = canvas.getContext('2d');
const selectionLabel = document.querySelector('#selection');
const zoomLabel = document.querySelector('#zoom');
const plus = document.querySelector('#zoom-in');
const minus = document.querySelector('#zoom-out');
const fit = document.querySelector('#fit');
const message = document.querySelector('#message');
const testMode = new URLSearchParams(location.search).get('mode') === 'test';
document.querySelector('#test-label').hidden = !testMode;
for (const button of [plus, minus, fit]) button.disabled = true;

async function readData(file) {
  const response = await fetch(new URL(`../data/${file}.json`, import.meta.url));
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response.json();
}

async function start() {
  const [mapData, catalog, deployment] = await Promise.all([
    readData(testMode ? 'test-map' : 'fixed-map'),
    readData('unit-types'),
    readData(testMode ? 'unit-check-deployment' : 'opening-deployment'),
  ]);
  const map = validateMap(mapData);
  const roster = loadDeployment(catalog, deployment, map);
  const world = { width: map.width * map.tileSize, height: map.height * map.tileSize };
  const worldCanvas = document.createElement('canvas');
  worldCanvas.width = world.width;
  worldCanvas.height = world.height;
  const worldContext = worldCanvas.getContext('2d');
  drawTerrain(worldContext, map);
  drawUnits(worldContext, roster.units, map.tileSize);

  let view;
  let camera;
  let selected;
  let fitting = true;
  let frame;

  function scheduleRender() {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      context.setTransform(canvas.width / view.width, 0, 0, canvas.height / view.height, 0, 0);
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, view.width, view.height);
      context.save();
      context.translate(camera.x, camera.y);
      context.scale(camera.scale, camera.scale);
      context.drawImage(worldCanvas, 0, 0);
      if (selected) {
        context.lineWidth = 2 / camera.scale;
        context.strokeStyle = '#fff2ba';
        const size = map.tileSize;
        const inset = context.lineWidth / 2;
        context.strokeRect(selected.x * size + inset, selected.y * size + inset,
          size - 2 * inset, size - 2 * inset);
      }
      context.restore();
      zoomLabel.textContent = `${Number(camera.scale.toFixed(2))}×`;
      minus.disabled = stepScale(camera.scale, -1) >= camera.scale - 1e-9;
      plus.disabled = stepScale(camera.scale, 1) <= camera.scale + 1e-9;
    });
  }

  function showAll() {
    const header = document.querySelector('header').getBoundingClientRect();
    const footer = document.querySelector('footer').getBoundingClientRect();
    camera = fitCamera(view, world, {
      left: 16, right: 16, top: header.bottom + 12, bottom: view.height - footer.top + 12,
    });
    fitting = true;
    scheduleRender();
  }

  const center = size => ({ x: size.width / 2, y: size.height / 2 });

  function resize() {
    const previous = view;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    view = { width: rect.width, height: rect.height };
    canvas.width = Math.round(view.width * devicePixelRatio);
    canvas.height = Math.round(view.height * devicePixelRatio);
    if (fitting) {
      showAll();
    } else {
      camera = moveCamera(camera, center(previous), center(view));
      scheduleRender();
    }
  }

  function setCamera(next) {
    camera = next;
    fitting = false;
    scheduleRender();
  }

  function zoom(direction) {
    const scale = stepScale(camera.scale, direction);
    const anchor = center(view);
    setCamera(moveCamera(camera, anchor, anchor, scale));
  }

  const gesture = createGesture({
    getCamera: () => camera,
    setCamera,
    select(point) {
      selected = tileAt(camera, map, point);
      const unit = roster.at(selected);
      const terrain = selected
        ? `(${selected.x}, ${selected.y})  ${terrainAt(map, selected.x, selected.y).name}`
        : 'マスをタップして地形・ユニットを確認';
      selectionLabel.textContent = unit ? `${terrain} · ${unitStatus(unit)}` : terrain;
      scheduleRender();
    },
  });

  function position(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    gesture.start(event.pointerId, position(event));
  });
  canvas.addEventListener('pointermove', event => gesture.move(event.pointerId, position(event)));
  canvas.addEventListener('pointerup', event => gesture.end(event.pointerId, position(event)));
  canvas.addEventListener('pointercancel', event => gesture.cancel(event.pointerId));
  canvas.addEventListener('lostpointercapture', event => gesture.cancel(event.pointerId));
  plus.addEventListener('click', () => zoom(1));
  minus.addEventListener('click', () => zoom(-1));
  fit.addEventListener('click', showAll);

  resize();
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);
  fit.disabled = false;
  message.hidden = true;
}

start().catch(error => {
  console.error(error);
  message.textContent = 'マップまたは配置の読み込みに失敗しました。再読み込みしてください。';
});
