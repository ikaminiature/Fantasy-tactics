import { FACINGS } from './units.js';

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
  }
}

export function unitStatus(unit) {
  return `${unit.faction.name} ${unit.type.name} · ${FACINGS[unit.facing].label}向き` +
    ` · HP ${unit.hp}/${unit.type.hpMax} · AP ${unit.ap}/${unit.type.apMax}` +
    ` · 疲労 ${unit.fatigue}/${unit.type.fatigueMax}`;
}
