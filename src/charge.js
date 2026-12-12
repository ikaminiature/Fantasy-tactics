import { elevationAt, terrainIdAt } from './map.js?v=0.07';

export function advanceCharge(unit, steps, map) {
  const profile = unit.type.charge;
  if (!profile || unit.charge?.blocked) return unit.charge;
  let distance = unit.charge?.distance ?? 0;
  for (let i = 1; i < steps.length; i++) {
    const from = steps[i - 1];
    const to = steps[i];
    if (from.facing !== to.facing) return { blocked: true };
    const fromLevel = elevationAt(map, from.position.x, from.position.y);
    const toLevel = elevationAt(map, to.position.x, to.position.y);
    if (profile.terrains && [from.position, to.position].some(tile =>
      !profile.terrains.includes(terrainIdAt(map, tile.x, tile.y)))) {
      return { blocked: true };
    }
    if (profile.noUphill && toLevel > fromLevel) return { blocked: true };
    distance++;
  }
  return { distance };
}

export function blockCharge(unit) {
  return unit.type.charge ? { ...unit, charge: { blocked: true } } : unit;
}


export function chargeAttack(unit, target, direction, elevationDifference) {
  const profile = unit.type.charge;
  if (!profile || unit.charge?.blocked || unit.attacked ||
      (profile.noUphill && elevationDifference < 0) ||
      (target.type.cancelsFrontCharge && direction === 'front')) return 0;
  const distance = unit.charge?.distance ?? 0;
  const base = profile.bonuses.reduce((bonus, [minimum, value]) => distance >= minimum ? value : bonus, 0);
  return base > 0 && elevationDifference > 0 ? base + (profile.downhillAttack ?? 0) : base;
}
