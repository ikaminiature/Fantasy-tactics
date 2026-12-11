import { predictCombat } from './combat.js?v=0.05.1';

export function normalAttackTargets(battle, attacker, map) {
  const forecasts = new Map();
  if (attacker) {
    for (const unit of battle.units) {
      if (unit.factionId === attacker.factionId) continue;
      const forecast = predictCombat(battle, attacker.id, unit.id, map);
      if (forecast) forecasts.set(unit.id, forecast);
    }
  }
  return forecasts;
}

export function initialAttackTarget(attacker, targets) {
  if (attacker?.type.weapon.kind === 'melee' && targets.size === 1) {
    return targets.keys().next().value;
  }
  return undefined;
}
