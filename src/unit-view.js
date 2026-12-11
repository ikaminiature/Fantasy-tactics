import { elevationAt } from './map.js?v=0.04';
import { cellKey } from './movement-cost.js?v=0.04';
import { FACINGS } from './units.js?v=0.04';
import { isComplete } from './turns.js?v=0.04';

export function drawUnits(context, units, tileSize) {
  for (const unit of units) {
    const left = unit.position.x * tileSize;
    const top = unit.position.y * tileSize;
    const center = tileSize / 2;
    const { dx, dy } = FACINGS[unit.facing];

    context.fillStyle = '#182220';
    context.fillRect(left + center - 8, top + 3, 16, 15);
    context.fillRect(left + center - 9, top + 19, 18, 4);
    context.fillStyle = unit.faction.color;
    context.fillRect(left + center - 7, top + 4, 14, 13);
    context.fillStyle = '#fff2d4';

    // Use whole pixels for the three widths of the directional marker.
    for (let forward = -3; forward <= 4; forward++) {
      const halfWidth = forward >= 0 ? 4 - forward : 1;
      for (let side = -halfWidth; side <= halfWidth; side++) {
        context.fillRect(left + center + dx * forward - dy * side,
          top + 10 + dy * forward + dx * side, 1, 1);
      }
    }

    context.fillStyle = '#a9df85';
    context.fillRect(left + center - 8, top + 20, Math.ceil(16 * unit.hp / unit.type.hpMax), 2);
    if (isComplete(unit)) {
      context.fillStyle = '#182220';
      context.fillRect(left + tileSize - 7, top + 1, 6, 6);
      context.fillStyle = '#f1cf82';
      context.fillRect(left + tileSize - 6, top + 3, 2, 2);
      context.fillRect(left + tileSize - 4, top + 2, 2, 3);
    }
  }
}

export function unitStatus(unit) {
  return `${unit.faction.name} ${unit.type.name} · ${FACINGS[unit.facing].label}向き` +
    ` · HP ${unit.hp}/${unit.type.hpMax} · AP ${unit.ap}/${unit.type.apMax}` +
    ` · 疲労 ${unit.fatigue}/${unit.type.fatigueMax}` + (isComplete(unit) ? ' · 行動完了' : '');
}

export function drawMovement(context, plans, preview, tileSize) {
  context.fillStyle = '#75c5e274';
  for (const { position } of plans.values()) {
    context.fillRect(position.x * tileSize + 1, position.y * tileSize + 1,
      tileSize - 2, tileSize - 2);
  }
  if (!preview) return;

  context.strokeStyle = '#fff2ba';
  context.lineWidth = 3;
  context.beginPath();
  for (const [index, step] of preview.steps.entries()) {
    const x = (step.position.x + 0.5) * tileSize;
    const y = (step.position.y + 0.5) * tileSize;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.stroke();
  context.strokeRect(preview.position.x * tileSize + 2, preview.position.y * tileSize + 2,
    tileSize - 4, tileSize - 4);
}

export function drawOverlays(context, map, altitude, zones) {
  if (!altitude && !zones) return;
  const size = map.tileSize;
  context.font = 'bold 8px sans-serif';
  context.textBaseline = 'top';
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const left = x * size;
      const top = y * size;
      const sources = zones?.get(cellKey({ x, y }));
      if (sources?.length) {
        context.lineWidth = sources.length > 1 ? 2 : 1;
        context.strokeStyle = '#f08075';
        context.strokeRect(left + 2, top + 2, size - 4, size - 4);
      }
      if (altitude) {
        context.fillStyle = '#182220';
        context.fillRect(left + 2, top + 2, 6, 8);
        context.fillStyle = '#fff2d4';
        context.fillText(elevationAt(map, x, y), left + 2, top + 2);
      }
    }
  }
}
