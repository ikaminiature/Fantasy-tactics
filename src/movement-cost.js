import { elevationAt, terrainIdAt } from './map.js?v=0.07';
import { status } from './status.js?v=0.07';
import { FACINGS } from './units.js?v=0.07';

export const cellKey = ({ x, y }) => `${x},${y}`;

export function enemyZones(units, factionId, map) {
  const zones = new Map();
  for (const unit of units) {
    if (unit.factionId === factionId) continue;
    const { dx, dy } = FACINGS[unit.facing];
    for (const [ox, oy] of [[dx, dy], [-dy, dx], [dy, -dx]]) {
      const x = unit.position.x + ox;
      const y = unit.position.y + oy;
      if (x < 0 || x >= map.width || y < 0 || y >= map.height) continue;
      const key = cellKey({ x, y });
      if (!zones.has(key)) zones.set(key, []);
      zones.get(key).push(unit);
    }
  }
  return zones;
}

export function leaveZoneCosts(zones, from, to, multiplier = 1) {
  const remaining = new Set((zones.get(cellKey(to)) ?? []).map(unit => unit.id));
  return (zones.get(cellKey(from)) ?? []).filter(unit => !remaining.has(unit.id))
    .map(unit => ({ unitId: unit.id, name: unit.type.name, cost: Math.ceil(unit.type.zocExitAp * multiplier * 2) / 2 }));
}

export function forwardCost(unit, map, from, to, ally, zones) {
  const terrainId = terrainIdAt(map, to.x, to.y);
  const terrain = unit.type.terrainAp[terrainId];
  if (terrain == null) return null;
  const difference = elevationAt(map, to.x, to.y) - elevationAt(map, from.x, from.y);
  const elevation = difference === 0 ? 0 : unit.type.elevationAp[difference];
  if (elevation == null) return null;
  const transit = ally ? unit.type.transitAp : 0;
  const exits = leaveZoneCosts(zones, from, to, unit.type.zocExitMultiplier);
  const zoc = exits.reduce((sum, exit) => sum + exit.cost, 0);
  return { terrain, elevation, transit, zoc, rotation: 0, statusAp: status(unit, 'bind')?.value ?? 0, exits };
}
