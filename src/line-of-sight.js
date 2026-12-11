import { elevationAt, terrainIdAt } from './map.js?v=0.05.1';

function axisInterval(origin, delta, cell) {
  if (delta === 0) return cell === origin ? [-Infinity, Infinity] : [Infinity, -Infinity];
  const start = (cell - 0.5 - origin) / delta;
  const end = (cell + 0.5 - origin) / delta;
  return [Math.min(start, end), Math.max(start, end)];
}

export function hasLineOfSight(map, from, to, obstructionHeights) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const startHeight = elevationAt(map, from.x, from.y) + 1;
  const endHeight = elevationAt(map, to.x, to.y) + 1;
  const rise = endHeight - startHeight;
  for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
    for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) {
      if ((x === from.x && y === from.y) || (x === to.x && y === to.y)) continue;
      const [enterX, exitX] = axisInterval(from.x, dx, x);
      const [enterY, exitY] = axisInterval(from.y, dy, y);
      const enter = Math.max(enterX, enterY, 0);
      const exit = Math.min(exitX, exitY, 1);
      if (enter >= exit) continue;

      const terrain = terrainIdAt(map, x, y);
      const obstacle = map.obstacles?.[y]?.[x];
      const extra = Math.max(obstructionHeights[terrain] ?? 0, obstructionHeights[obstacle] ?? 0);
      const obstacleTop = elevationAt(map, x, y) + extra;
      // Height changes linearly, so the lower end is enough for a constant-height cell.
      const lowestRayHeight = startHeight + rise * (rise < 0 ? exit : enter);
      if (obstacleTop >= lowestRayHeight) return false;
    }
  }
  return true;
}
