import { fitCamera, moveCamera, stepScale, tileAt } from './camera.js?v=0.06';
import { createGesture } from './gesture.js?v=0.06';
import { drawTerrain, elevationAt, terrainAt, validateMap } from './map.js?v=0.06';
import { drawMovement, drawOverlays, drawUnits, unitStatus } from './unit-view.js?v=0.06';
import { FACINGS, loadDeployment } from './units.js?v=0.06';

import { canRest, endTurn, isActive, isComplete, move, movePlans, planAt, predictRest, rest, rotate,
  rotationCost, startTurns, toggleComplete, undo } from './turns.js?v=0.06';
import { enemyZones } from './movement-cost.js?v=0.06';
import { attackRange, executeAttack, validateCombatRules } from './combat.js?v=0.06';
import { initialAttackTarget, normalAttackTargets } from './combat-targeting.js?v=0.06';
import { combatLogLines, createDamageNotice, drawAttackRange, drawCombatEffect, renderCombatLog } from './combat-view.js?v=0.06';
import { validateFatigueRules } from './fatigue.js?v=0.06';
import { VERSION, watchVersion } from './version.js?v=0.06';

const canvas = document.querySelector('#map');
const context = canvas.getContext('2d');
const selectionLabel = document.querySelector('#selection');
const zoomLabel = document.querySelector('#zoom');
const plus = document.querySelector('#zoom-in');
const minus = document.querySelector('#zoom-out');
const fit = document.querySelector('#fit');
const message = document.querySelector('#message');
const altitudeOverlay = document.querySelector('#altitude-overlay');
const zocOverlay = document.querySelector('#zoc-overlay');
const end = document.querySelector('#end-turn');
const turn = document.querySelector('#turn');
const straight = document.querySelector('#straight');
const movement = document.querySelector('#movement');
const finalFacing = document.querySelector('#final-facing');
const attackButton = document.querySelector('#attack');
const restButton = document.querySelector('#rest');
const restMode = document.querySelector('#rest-mode');
const restAp = document.querySelector('#rest-ap');
const apply = document.querySelector('#apply-move');
const damageNotice = createDamageNotice(document.querySelector('#damage-log'));
const previewLabel = document.querySelector('#preview');
const complete = document.querySelector('#complete');
const undoButton = document.querySelector('#undo');
const rotations = [...document.querySelectorAll('[data-rotation]')];
watchVersion({ button: document.querySelector('#update'), notice: document.querySelector('#update-status') });

const modeParam = new URLSearchParams(location.search).get('mode');
const combatTest = modeParam === 'combat';
const testMode = combatTest || modeParam === 'test';
document.querySelector('#test-label').hidden = !testMode;
for (const button of [plus, minus, fit]) button.disabled = true;

async function readData(file) {
  const response = await fetch(new URL(`../data/${file}.json?v=${VERSION}`, import.meta.url));
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response.json();
}

async function start() {
  const [mapData, catalog, deployment, rules, fatigueRules] = await Promise.all([
    readData(testMode ? 'test-map' : 'fixed-map'),
    readData('unit-types'),
    readData(combatTest ? 'combat-check-deployment' : testMode ? 'unit-check-deployment' : 'opening-deployment'),
    readData('combat-rules'),
    readData('fatigue-rules'),
  ]);
  const map = validateMap(mapData);
  let battle = startTurns(loadDeployment(catalog, deployment, map), validateCombatRules(rules, map),
    validateFatigueRules(fatigueRules, map));
  const world = { width: map.width * map.tileSize, height: map.height * map.tileSize };
  const worldCanvas = document.createElement('canvas');
  worldCanvas.width = world.width;
  worldCanvas.height = world.height;
  const worldContext = worldCanvas.getContext('2d');
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = world.width;
  terrainCanvas.height = world.height;
  drawTerrain(terrainCanvas.getContext('2d'), map);

  let view;
  let camera;
  let selected;
  let mode;
  let plans = new Map();
  let preview;
  let range = [];
  let targetId;
  let attackTargets = new Map();
  let effect;
  let effectTimer;
  let showAltitude = false;
  let showZones = false;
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
      if (effect) drawCombatEffect(context, effect, camera, map.tileSize);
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
    damageNotice.dismiss();
    camera = next;
    fitting = false;
    scheduleRender();
  }

  function zoom(direction) {
    const scale = stepScale(camera.scale, direction);
    const anchor = center(view);
    setCamera(moveCamera(camera, anchor, anchor, scale));
  }

  function unitAt(tile) {
    if (!tile) return undefined;
    return battle.units.find(unit => unit.position.x === tile.x && unit.position.y === tile.y);
  }

  function options() {
    return mode === 'straight' ? { straight: true } : { facing: finalFacing.value };
  }

  function refresh() {
    const unit = unitAt(selected);
    const active = isActive(battle, unit);
    const faction = battle.factions[battle.active];
    const forecast = attackTargets.get(targetId);
    const resting = mode === 'rest';
    const restAllowed = canRest(battle, unit, map);
    const recovery = resting ? predictRest(battle, unit.id, map, restMode.value, Number(restAp.value)) : null;
    const terrain = selected
      ? `(${selected.x}, ${selected.y})  ${terrainAt(map, selected.x, selected.y).name} · 高度 ${elevationAt(map, selected.x, selected.y)}`
      : 'マスをタップして地形・ユニットを確認';
    const restBlocked = active && unit.ap >= 0.5 && !restAllowed;
    selectionLabel.textContent = unit
      ? `${terrain} · ${unitStatus(unit)}${restBlocked ? ' · 敵ZOC内（休息不可）' : ''}`
      : terrain;
    turn.textContent = `第${battle.round}ターン · ${battle.factions[battle.active].name}`;
    end.disabled = false;

    straight.disabled = movement.disabled = !active || unit.ap === 0;
    straight.setAttribute('aria-pressed', mode === 'straight');
    movement.setAttribute('aria-pressed', mode === 'path');
    finalFacing.disabled = mode !== 'path';
    attackButton.disabled = mode !== 'attack' && attackTargets.size === 0;
    attackButton.setAttribute('aria-pressed', mode === 'attack');
    attackButton.textContent = mode === 'attack' ? '攻撃キャンセル'
      : active ? `通常攻撃 · ${unit.type.weapon.attackAp} AP` : '通常攻撃';
    restButton.disabled = !restAllowed;
    restButton.setAttribute('aria-pressed', resting);
    restButton.textContent = resting ? '休息キャンセル' : '休息';
    restMode.hidden = restAp.hidden = !resting;
    apply.textContent = mode === 'attack' ? '攻撃確定' : resting ? '休息確定' : '移動確定';
    apply.disabled = !(preview || forecast || recovery);
    complete.disabled = !active || unit.ap === 0;
    complete.textContent = active && unit.complete ? '完了解除' : '行動完了';
    complete.setAttribute('aria-pressed', Boolean(active && isComplete(unit)));
    undoButton.disabled = battle.history.length === 0;
    for (const button of rotations) {
      const steps = Number(button.dataset.rotation);
      const label = { '-1': '左90°', 1: '右90°', 2: '180°' }[steps];
      const cost = unit ? rotationCost(battle, unit, steps) : 0;
      button.textContent = active ? `${label} · ${cost} AP` : label;
      button.disabled = !active || unit.ap < cost;
    }

    if (forecast) {
      renderCombatLog(previewLabel, combatLogLines(forecast, faction.id, true));
    } else if (recovery) {
      previewLabel.textContent = `HP ${unit.hp} → ${recovery.hp} · 疲労 ${unit.fatigue} → ${recovery.fatigue} · 消費 ${restAp.value} AP · 残り ${recovery.ap} AP` +
        ` · 回復端数 HP ${recovery.restRemainders.hp / 4}／疲労 ${recovery.restRemainders.fatigue / 4}`;
    } else {
      previewLabel.textContent = mode === 'attack' ? '攻撃範囲内の敵をタップ'
        : preview
          ? `(${preview.position.x}, ${preview.position.y}) まで ${preview.cost} AP · 残り ${unit.ap - preview.cost} AP · ${FACINGS[preview.facing].label}向き · 疲労 ${unit.fatigue} → ${preview.fatigueAfter}` +
            ` · 地形 ${preview.breakdown.terrain} / 高度 ${preview.breakdown.elevation} / 味方通過 ${preview.breakdown.transit} / ZOC ${preview.breakdown.zoc} / 回頭 ${preview.breakdown.rotation}`
          : mode ? (plans.size ? '移動先をタップ' : '移動できるマスがありません') : '';
    }
    worldContext.drawImage(terrainCanvas, 0, 0);
    drawMovement(worldContext, plans, preview, map.tileSize);
    drawAttackRange(worldContext, range, forecast?.defender.position, map.tileSize);
    const zones = showZones ? enemyZones(battle.units, battle.factions[battle.active].id, map) : null;
    drawOverlays(worldContext, map, false, zones);
    drawUnits(worldContext, battle.units, map.tileSize);
    drawOverlays(worldContext, map, showAltitude, null);
    scheduleRender();
  }

  function setMode(next) {
    damageNotice.dismiss();
    mode = next;
    preview = undefined;
    if (!mode || mode === 'straight') finalFacing.value = '';
    const unit = unitAt(selected);
    if (mode === 'rest') {
      restAp.replaceChildren(...Array.from({ length: unit.ap * 2 }, (_, index) => {
        const ap = (index + 1) / 2;
        return new Option(`${ap} AP`, ap);
      }));
    }
    plans = (mode === 'straight' || mode === 'path') && unit ? movePlans(battle, unit.id, map, options()) : new Map();
    attackTargets = normalAttackTargets(battle, unit, map);
    targetId = mode === 'attack' ? initialAttackTarget(unit, attackTargets) : undefined;
    range = mode === 'attack' && unit ? attackRange(battle, unit.id, map) : [];
    if (mode === 'straight') preview = plans.values().next().value;
    refresh();
  }

  function applyAction(next, position = selected) {
    if (next === battle) return;
    battle = next;
    selected = position;
    setMode(undefined);
  }

  const gesture = createGesture({
    getCamera: () => camera,
    setCamera,
    select(point) {
      const tile = tileAt(camera, map, point);
      const tapped = unitAt(tile);
      if (mode === 'attack' && tile && !isActive(battle, tapped)) {
        if (attackTargets.has(tapped?.id) || unitAt(selected).type.weapon.kind === 'ranged') {
          targetId = attackTargets.has(tapped?.id) ? tapped.id : undefined;
        }
        refresh();
        return;
      }
      if ((mode === 'path' || mode === 'straight') && tile && !tapped) {
        preview = planAt(plans, tile);
        refresh();
        return;
      }
      selected = tile;
      setMode(undefined);
    },
  });

  altitudeOverlay.addEventListener('click', () => {
    damageNotice.dismiss();
    showAltitude = !showAltitude;
    altitudeOverlay.setAttribute('aria-pressed', showAltitude);
    refresh();
  });
  zocOverlay.addEventListener('click', () => {
    damageNotice.dismiss();
    showZones = !showZones;
    zocOverlay.setAttribute('aria-pressed', showZones);
    refresh();
  });
  straight.addEventListener('click', () => setMode(mode === 'straight' ? undefined : 'straight'));
  movement.addEventListener('click', () => setMode(mode === 'path' ? undefined : 'path'));
  finalFacing.addEventListener('change', () => {
    const target = preview?.position;
    plans = movePlans(battle, unitAt(selected).id, map, options());
    preview = planAt(plans, target);
    refresh();
  });
  attackButton.addEventListener('click', () => setMode(mode === 'attack' ? undefined : 'attack'));
  restButton.addEventListener('click', () => setMode(mode === 'rest' ? undefined : 'rest'));
  restMode.addEventListener('change', refresh);
  restAp.addEventListener('change', refresh);
  apply.addEventListener('click', () => {
    if (mode === 'rest') {
      applyAction(rest(battle, unitAt(selected).id, map, restMode.value, Number(restAp.value)));
      return;
    }
    const forecast = attackTargets.get(targetId);
    if (forecast) {
      const { state, result } = executeAttack(battle, forecast.attacker.id, forecast.defender.id, map);
      if (!result) return;
      applyAction(state, result.counter?.hpAfter === 0 ? null : result.attacker.position);
      damageNotice.show(combatLogLines(result, battle.factions[battle.active].id, false));
      effect = result;
      clearTimeout(effectTimer);
      effectTimer = setTimeout(() => {
        effect = undefined;
        scheduleRender();
      }, 850);
      refresh();
      return;
    }
    if (preview) applyAction(move(battle, unitAt(selected).id, preview.position, map, options()), preview.position);
  });
  complete.addEventListener('click', () => {
    damageNotice.dismiss();
    battle = toggleComplete(battle, unitAt(selected).id);
    refresh();
  });
  for (const button of rotations) {
    button.addEventListener('click', () =>
      applyAction(rotate(battle, unitAt(selected).id, Number(button.dataset.rotation))));
  }
  undoButton.addEventListener('click', () => {
    const last = battle.history.at(-1);
    if (last) applyAction(undo(battle), last.position);
  });
  end.addEventListener('click', () => {
    damageNotice.dismiss();
    const unfinished = battle.units.filter(unit => isActive(battle, unit) && !isComplete(unit)).length;
    if (unfinished && !window.confirm(`行動未完了のユニットが ${unfinished} 体います。ターンを終了しますか？`)) return;
    applyAction(endTurn(battle));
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
  fit.addEventListener('click', () => {
    damageNotice.dismiss();
    showAll();
  });

  resize();
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);
  refresh();
  fit.disabled = false;
  message.hidden = true;
}

start().catch(error => {
  console.error(error);
  message.textContent = 'マップまたは配置の読み込みに失敗しました。再読み込みしてください。';
});
