import { applyCombat, components, directionOf, reaches, strike, weaponCombat } from './combat.js?v=0.07';
import { blockCharge } from './charge.js?v=0.07';
import { addFatigue } from './fatigue.js?v=0.07';
import { cellKey } from './movement-cost.js?v=0.07';
import { putStatus } from './status.js?v=0.07';
import { isActive } from './turns.js?v=0.07';

export function knownAbilities(catalog, unit) {
  return unit ? catalog.abilities.filter(ability => ability.unitType === unit.typeId) : [];
}

function inBounds(map, tile) {
  return tile && Number.isInteger(tile.x) && Number.isInteger(tile.y) &&
    tile.x >= 0 && tile.x < map.width && tile.y >= 0 && tile.y < map.height;
}

function weaponFor(unit, ability) {
  return { ...unit.type.weapon, ...ability.weapon };
}

function longSpearPathClear(unit, tile, units) {
  const { distance } = components(unit, tile);
  if (distance !== 2) return true;
  const x = (unit.position.x + tile.x) / 2;
  const y = (unit.position.y + tile.y) / 2;
  return !units.some(other => other.factionId !== unit.factionId &&
    other.position.x === x && other.position.y === y);
}

export function predictAbility(state, unitId, ability, tile, map, effectId) {
  const unit = state.units.find(entry => entry.id === unitId);
  if (!isActive(state, unit) || unit.typeId !== ability.unitType || unit.ap < ability.ap || !inBounds(map, tile)) return null;

  const target = state.units.find(entry => cellKey(entry.position) === cellKey(tile));
  const { distance, forward } = components(unit, tile);
  const friendly = target?.factionId === unit.factionId;
  const apAfter = unit.ap - ability.ap;
  const fatigueAfter = addFatigue(unit, ability.fatigue);
  const plan = { ability, unit, tile, apAfter, fatigueAfter, changes: [] };
  const change = (targetUnit, patch) => ({ unit: targetUnit, patch });

  if (ability.kind === 'stance') {
    if (target?.id !== unitId) return null;
    plan.changes.push(change(unit, { statuses: putStatus(unit, ability.effect) }));
  } else if (ability.kind === 'strike') {
    const weapon = weaponFor(unit, ability);
    if (!target || friendly || !reaches(unit, tile, map, state.combatRules, false, weapon) ||
        (weapon.frontLine && !longSpearPathClear(unit, tile, state.units)) ||
        (ability.directions && !ability.directions.includes(directionOf(target, unit.position)))) return null;
    plan.combat = weaponCombat(state, unit, target, map, weapon, {
      ap: ability.ap, fatigue: ability.fatigue, counterAllowed: ability.counter !== false,
      counterDamageMultiplier: ability.counterDamageMultiplier,
    });
  } else if (ability.kind === 'area') {
    if (distance < 1 || distance > ability.range || forward <= 0 ||
        (!ability.allowEmpty && !target)) return null;
    plan.affectedTiles = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]]
      .map(([dx, dy]) => ({ x: tile.x + dx, y: tile.y + dy })).filter(cell => inBounds(map, cell));
    for (const areaTarget of state.units) {
      const distanceFromCenter = Math.abs(areaTarget.position.x - tile.x) + Math.abs(areaTarget.position.y - tile.y);
      if (distanceFromCenter > 1 || (!ability.friendlyFire && areaTarget.factionId === unit.factionId) ||
          (!ability.selfDamage && areaTarget.id === unitId)) continue;
      const weapon = { ...weaponFor(unit, ability), attack: distanceFromCenter === 0 ? ability.centerAttack : ability.splashAttack };
      const hit = strike(unit, areaTarget, map, state.combatRules, state.fatigueRules, 1, weapon, { units: state.units });
      plan.changes.push({ ...change(areaTarget, { hp: hit.hpAfter }), hit });
    }
  } else if (ability.kind === 'debuff') {
    if (!target || friendly || distance > ability.range || forward <= 0) return null;
    plan.changes.push(change(target, { statuses: putStatus(target, ability.effect) }));
  } else {
    if (!friendly || distance > ability.range || (ability.excludeSelf && target.id === unitId)) return null;
    if (ability.kind === 'heal') {
      plan.changes.push(change(target, { hp: Math.min(target.type.hpMax, target.hp + ability.amount) }));
    } else if (ability.kind === 'vigor') {
      plan.changes.push(change(target, { fatigue: Math.max(0, target.fatigue - ability.amount) }));
    } else if (ability.kind === 'cleanse') {
      const choices = target.statuses?.filter(entry => entry.cleansable) ?? [];
      if (choices.length === 0) return null;
      const chosen = effectId ? choices.find(entry => entry.id === effectId) : choices.length === 1 ? choices[0] : null;
      if (effectId && !chosen) return null;
      plan.choices = choices;
      plan.effectId = chosen?.id;
      if (chosen) plan.changes.push(change(target, { statuses: target.statuses.filter(entry => entry.id !== chosen.id) }));
    } else return null;
  }
  return plan;
}

export function abilityTargets(state, unitId, ability, map) {
  const targets = new Map();
  const cells = ability.kind === 'area' && ability.allowEmpty
    ? Array.from({ length: map.height * map.width }, (_, index) => ({
      x: index % map.width, y: Math.floor(index / map.width),
    }))
    : state.units.map(unit => unit.position);
  for (const tile of cells) {
    const plan = predictAbility(state, unitId, ability, tile, map);
    if (plan) targets.set(cellKey(tile), plan);
  }
  return targets;
}

export function useAbility(state, unitId, ability, tile, map, effectId) {
  const result = predictAbility(state, unitId, ability, tile, map, effectId);
  if (!result || (result.choices && !result.effectId)) return { state, result: null };
  if (result.combat) return { state: applyCombat(state, result.combat), result };

  const changes = new Map(result.changes.map(({ unit, patch }) => {
    if (!unit.restRemainders) return [unit.id, patch];
    return [unit.id, { ...patch, restRemainders: {
      hp: patch.hp === unit.type.hpMax ? 0 : unit.restRemainders.hp,
      fatigue: patch.fatigue === 0 ? 0 : unit.restRemainders.fatigue,
    } }];
  }));
  const units = state.units.map(unit => {
    const patch = changes.get(unit.id);
    if (unit.id === unitId) {
      return { ...blockCharge(unit), ap: result.apAfter, fatigue: result.fatigueAfter,
        ...(ability.kind === 'area' ? { attacked: true } : {}), ...patch };
    }
    return patch ? { ...unit, ...patch } : unit;
  }).filter(unit => unit.hp > 0);
  return { state: { ...state, units, history: [] }, result };
}
