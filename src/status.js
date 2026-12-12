import { FACINGS } from './units.js?v=0.07';

export const STATUS_LABELS = Object.freeze({ guard: '防御態勢', brace: '槍態勢', bind: '束縛', weaken: '弱体化' });

export function status(unit, id) {
  return unit.statuses?.find(effect => effect.id === id);
}

export function putStatus(unit, effect) {
  return [...(unit.statuses ?? []).filter(entry => entry.id !== effect.id), effect];
}

export function expireStatuses(unit, trigger) {
  if (!unit.statuses?.some(effect => effect.expires === trigger)) return unit;
  return { ...unit, statuses: unit.statuses.filter(effect => effect.expires !== trigger) };
}

export function cancelStance(unit) {
  return expireStatuses(unit, 'own-start');
}

export function defenseSupport(units, target) {
  const { dx, dy } = FACINGS[target.facing];
  const allies = units.filter(unit => {
    if (unit.factionId !== target.factionId || unit.facing !== target.facing || !unit.type.defenseSupport) return false;
    const x = target.position.x - unit.position.x;
    const y = target.position.y - unit.position.y;
    return (x === -dy && y === dx) || (x === dy && y === -dx);
  });
  return allies.reduce((sum, unit) => sum + unit.type.defenseSupport, 0);
}
