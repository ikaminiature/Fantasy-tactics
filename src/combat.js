import { addFatigue, fatigueBand } from './fatigue.js?v=0.07';
import { elevationAt, terrainIdAt } from './map.js?v=0.07';
import { hasLineOfSight } from './line-of-sight.js?v=0.07';
import { FACINGS } from './units.js?v=0.07';
import { blockCharge, chargeAttack } from './charge.js?v=0.07';
import { cancelStance, defenseSupport, status } from './status.js?v=0.07';
import { isActive } from './turns.js?v=0.07';

export function components(unit, position) {
  const x = position.x - unit.position.x;
  const y = position.y - unit.position.y;
  const { dx, dy } = FACINGS[unit.facing];
  return { distance: Math.abs(x) + Math.abs(y), forward: dx * x + dy * y,
    side: Math.abs(dx * y - dy * x) };
}

export function directionOf(target, sourcePosition) {
  const { forward, side } = components(target, sourcePosition);
  if (forward > side) return 'front';
  if (-forward > side) return 'rear';
  return 'side';
}

function heightAdvantage(unit, position, map) {
  return elevationAt(map, unit.position.x, unit.position.y) - elevationAt(map, position.x, position.y);
}

export function reaches(unit, position, map, rules, counter, weapon = unit.type.weapon) {
  const { distance, forward } = components(unit, position);
  const range = weapon.range + heightAdvantage(unit, position, map) * weapon.elevationRange;
  if (distance < 1 || distance > range) return false;
  if (!counter && (weapon.kind === 'melee' ? forward !== distance : forward <= 0)) return false;
  return !weapon.requiresLos || hasLineOfSight(map, unit.position, position, rules.obstructionHeights);
}

function canAttack(state, unit) {
  return isActive(state, unit) && unit.ap >= unit.type.weapon.attackAp;
}

export function attackRange(state, unitId, map) {
  const unit = state.units.find(entry => entry.id === unitId);
  if (!canAttack(state, unit)) return [];
  const cells = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = { x, y };
      if (reaches(unit, tile, map, state.combatRules, false)) cells.push(tile);
    }
  }
  return cells;
}

export function validateCombatRules(rules, map) {
  if (rules?.schemaVersion !== 1 || rules.rangedTargeting !== 'forward-half-manhattan' ||
      !Number.isInteger(rules.postAttackTurnMultiplier) || rules.postAttackTurnMultiplier < 1 ||
      !['front', 'side', 'rear'].every(direction => Number.isFinite(rules.directionMultipliers?.[direction]) &&
        rules.directionMultipliers[direction] >= 0) ||
      !rules.obstructionHeights ||
      Object.values(rules.obstructionHeights).some(height => !Number.isFinite(height) || height < 0) ||
      map.obstacles?.some(row => row.some(id => id !== null && !Object.hasOwn(rules.obstructionHeights, id))) ||
      !map.legend.every(id => {
        if (!Object.hasOwn(rules.terrainDefense ?? {}, id)) return false;
        const defense = rules.terrainDefense[id];
        return defense === null || (Number.isInteger(defense.melee) && Number.isInteger(defense.ranged));
      })) {
    throw new Error('戦闘ルールデータが正しくありません。');
  }
  return rules;
}

export function damageFor(attack, defense, multiplier = 1) {
  return Math.max(0, Math.floor((attack - defense) * multiplier + 0.5));
}

export function strike(source, target, map, rules, fatigueRules, counterMultiplier,
  weapon = source.type.weapon, { units = [], counter = false, incomingDirection,
    damageMultiplier = 1 } = {}) {
  const sourceTerrain = terrainIdAt(map, source.position.x, source.position.y);
  const targetTerrain = terrainIdAt(map, target.position.x, target.position.y);
  const direction = directionOf(target, source.position);
  const terrainAttack = weapon.terrainAttack[sourceTerrain] ?? 0;
  const elevation = heightAdvantage(source, target.position, map);
  const elevationAttack = elevation * weapon.elevationAttack;
  const terrainDefense = target.type.terrainDefense?.[targetTerrain]?.[weapon.kind] ??
    rules.terrainDefense[targetTerrain]?.[weapon.kind] ?? 0;
  const fatigueAttack = fatigueBand(source, fatigueRules).attack;
  const rearAttack = !counter && !weapon.ignoreFacingDefense && direction === 'rear'
    ? (source.type.rearAttack ?? 0) : 0;
  const charge = counter || weapon.ignoreFacingDefense ? 0 : chargeAttack(source, target, direction, elevation);
  const brace = counter && incomingDirection === 'front' ? (status(source, 'brace')?.value ?? 0) : 0;
  const guard = !weapon.ignoreFacingDefense && direction === 'front' ? (status(target, 'guard')?.value ?? 0) : 0;
  const support = defenseSupport(units, target);
  const weakened = status(target, 'weaken')?.value ?? 0;
  const facingDefense = weapon.ignoreFacingDefense ? 1 : rules.directionMultipliers[direction];
  const attack = Math.max(0, (weapon.attack + fatigueAttack + terrainAttack + elevationAttack +
    rearAttack + charge + brace) * counterMultiplier);
  const defense = Math.max(0, (target.type.defense + guard + support - weakened) * facingDefense + terrainDefense);
  const damage = damageFor(attack, defense, damageMultiplier);
  return { direction, attack, defense, terrainAttack, elevationAttack, terrainDefense,
    counterMultiplier, fatigueAttack, charge, damage, hpAfter: Math.max(0, target.hp - damage) };
}

export function weaponCombat(state, attacker, defender, map, weapon, { fatigue, ap, counterAllowed = true, counterDamageMultiplier = 1 }) {
  const rules = state.combatRules;
  const attackingUnit = cancelStance(attacker);
  const attack = strike(attackingUnit, defender, map, rules, state.fatigueRules, 1, weapon, { units: state.units });
  const counter = counterAllowed && reaches(defender, attacker.position, map, rules, true)
    ? strike(defender, attackingUnit, map, rules, state.fatigueRules, rules.directionMultipliers[attack.direction],
      defender.type.weapon, { units: state.units, counter: true, incomingDirection: attack.direction,
        damageMultiplier: counterDamageMultiplier })
    : null;
  return { attacker, defender, attack, counter, apCost: ap, apAfter: attacker.ap - ap,
    attackerFatigueAfter: addFatigue(attacker, fatigue),
    defenderFatigueAfter: counter ? addFatigue(defender, defender.type.fatigueRates.counter) : defender.fatigue };
}

export function predictCombat(state, attackerId, defenderId, map) {
  const attacker = state.units.find(unit => unit.id === attackerId);
  const defender = state.units.find(unit => unit.id === defenderId);
  const rules = state.combatRules;
  if (!canAttack(state, attacker) || !defender || attacker.factionId === defender.factionId ||
      !reaches(attacker, defender.position, map, rules, false)) return null;

  return weaponCombat(state, attacker, defender, map, attacker.type.weapon, {
    ap: attacker.type.weapon.attackAp, fatigue: attacker.type.fatigueRates.attack,
  });
}

export function applyCombat(state, result) {
  const { attack, counter, apAfter, attackerFatigueAfter, defenderFatigueAfter } = result;
  const units = state.units.map(unit => {
    if (unit.id === result.attacker.id) {
      return { ...blockCharge(cancelStance(unit)), hp: counter?.hpAfter ?? unit.hp,
        ap: apAfter, fatigue: attackerFatigueAfter, attacked: true };
    }
    if (unit.id === result.defender.id) return { ...unit, hp: attack.hpAfter, fatigue: defenderFatigueAfter };
    return unit;
  }).filter(unit => unit.hp > 0);
  return { ...state, units, history: [] };
}

export function executeAttack(state, attackerId, defenderId, map) {
  const result = predictCombat(state, attackerId, defenderId, map);
  return { state: result ? applyCombat(state, result) : state, result };
}
