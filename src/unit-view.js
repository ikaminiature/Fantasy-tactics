import { elevationAt } from './map.js?v=0.07';
import { cellKey } from './movement-cost.js?v=0.07';
import { STATUS_LABELS } from './status.js?v=0.07';
import { FACINGS } from './units.js?v=0.07';
import { isComplete } from './turns.js?v=0.07';

const TYPE_ICONS = {
  sword: [
    '......###',
    '.....####',
    '....####.',
    '...####..',
    '#.####...',
    '.###.....',
    '..##.....',
    '.#.##....',
    '#...#....',
  ],
  shield: [
    '..#####..',
    '.#######.',
    '####.####',
    '###...###',
    '####.####',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
  ],
  spear: [
    '....#....',
    '...###...',
    '..#####..',
    '...###...',
    '....#....',
    '....#....',
    '....#....',
    '....#....',
    '....#....',
  ],
  bow: [
    '..##.....',
    '..#.##...',
    '..#...#..',
    '..#....#.',
    '#######.#',
    '..#....#.',
    '..#...#..',
    '..#.##...',
    '..##.....',
  ],
  light: [
    '........#', '.......##', '......##.', '.....##.', '....##...',
    '.#.##....', '..##.....', '.#.##....', '#........',
  ],
  cavalry: [
    '....#....', '....###..', '...#####.', '..####.##', '..#######',
    '.####.##.', '.####....', '.#####...', '.#######.',
  ],
  mage: [
    '.......#.', '......###', '.......#.', '......#..', '.....#...',
    '....#....', '...#.....', '..#......', '.#.......',
  ],
  healer: [
    '...###...', '...###...', '...###...', '#########', '#########',
    '#########', '...###...', '...###...', '...###...',
  ],
};

function drawTypeIcon(context, icon, x, y) {
  if (!icon) return;
  context.fillStyle = '#fff2d4';
  for (const [row, pixels] of icon.entries()) {
    for (let column = 0; column < pixels.length; column++) {
      if (pixels[column] === '#') context.fillRect(x + column, y + row, 1, 1);
    }
  }
}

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
    drawTypeIcon(context, TYPE_ICONS[unit.typeId], left + center - 4, top + 5);

    // Keep the facing marker outside the silhouette and clear of the HP bar.
    const edge = dy === 1 ? 7 : 9;
    const arrowX = left + center + dx * edge;
    const arrowY = top + 10 + dy * edge;
    const arrowPixels = [];
    for (let depth = 0; depth < 3; depth++) {
      for (let side = -depth; side <= depth; side++) {
        arrowPixels.push([arrowX - dx * depth - dy * side, arrowY - dy * depth + dx * side]);
      }
    }
    context.fillStyle = '#182220';
    for (const [x, y] of arrowPixels) context.fillRect(x - 1, y - 1, 3, 3);
    context.fillStyle = '#fff2d4';
    for (const [x, y] of arrowPixels) context.fillRect(x, y, 1, 1);

    if (unit.type.fatigueMax > 0) {
      context.fillStyle = '#182220';
      context.fillRect(left + center - 8, top + 18, 16, 1);
      if (unit.fatigue > 0) {
        context.fillStyle = '#ffb15c';
        context.fillRect(left + center - 8, top + 18,
          Math.ceil(16 * unit.fatigue / unit.type.fatigueMax), 1);
      }
    }
    context.fillStyle = '#a9df85';
    context.fillRect(left + center - 8, top + 20, Math.ceil(16 * unit.hp / unit.type.hpMax), 2);
    for (const [index, effect] of (unit.statuses ?? []).entries()) {
      context.fillStyle = effect.cleansable ? '#ef95ed' : '#a9d6ff';
      context.fillRect(left + 1, top + 11 + index * 3, 3, 2);
    }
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
    ` · 疲労 ${unit.fatigue}/${unit.type.fatigueMax}` + (isComplete(unit) ? ' · 行動完了' : '') +
    (unit.charge?.distance > 0 ? ` · 直進 ${unit.charge.distance}マス` : '') +
    (unit.statuses?.length ? ` · ${unit.statuses.map(effect => STATUS_LABELS[effect.id]).join('、')}` : '');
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
  context.strokeRect(preview.position.x * tileSize + 5, preview.position.y * tileSize + 5,
    tileSize - 10, tileSize - 10);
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
        context.lineWidth = sources.length > 1 ? 3 : 2;
        context.strokeStyle = '#641015';
        context.strokeRect(left + 2, top + 2, size - 4, size - 4);
        context.strokeStyle = '#ff2638';
        context.strokeRect(left + 3.5, top + 3.5, size - 7, size - 7);
      }
      const level = altitude ? elevationAt(map, x, y) : 0;
      if (level > 0) {
        context.fillStyle = '#182220';
        context.fillRect(left + 1, top + 1, 6, 8);
        context.fillStyle = '#fff2d4';
        context.fillText(level, left + 1, top + 1);
      }
    }
  }
}
