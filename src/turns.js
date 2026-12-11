import { FACINGS } from './units.js?v=0.05.1';
import { cellKey, enemyZones, forwardCost } from './movement-cost.js?v=0.05.1';

const directions = Object.keys(FACINGS);
const stateKey = ({ position, facing }) => `${cellKey(position)},${facing}`;

export function startTurns(roster, combatRules) {
  // The deployment provides the initial AP, including test fixtures.
  return { units: roster.units, factions: roster.factions, combatRules, active: 0, round: 1, history: [] };
}

export function isActive(state, unit) {
  return unit?.factionId === state.factions[state.active].id;
}

export function isComplete(unit) {
  return unit.ap === 0 || Boolean(unit.complete);
}

export function endTurn(state) {
  const active = (state.active + 1) % state.factions.length;
  const faction = state.factions[active];
  return {
    ...state,
    active,
    round: state.round + Number(active === 0),
    history: [],
    units: state.units.map(unit => unit.factionId === faction.id ? {
      ...unit,
      ap: Math.min(unit.type.apMax, unit.ap + (unit.type.apRecovery ?? unit.type.apMax)),
      complete: false,
      attacked: false,
    } : unit),
  };
}

function replaceUnit(state, updated) {
  return { ...state, units: state.units.map(unit => unit.id === updated.id ? updated : unit) };
}

export function toggleComplete(state, unitId) {
  const unit = state.units.find(entry => entry.id === unitId);
  if (!isActive(state, unit) || unit.ap === 0) return state;
  return replaceUnit(state, { ...unit, complete: !unit.complete });
}

function finishAction(state, unit, position, facing, cost) {
  const previous = { unitId: unit.id, position: unit.position, facing: unit.facing, ap: unit.ap };
  return {
    ...replaceUnit(state, { ...unit, position, facing, ap: unit.ap - cost }),
    history: [...state.history, previous],
  };
}

export function undo(state) {
  const last = state.history.at(-1);
  if (!last) return state;
  const unit = state.units.find(entry => entry.id === last.unitId);
  const { position, facing, ap } = last;
  return {
    ...replaceUnit(state, { ...unit, position, facing, ap, complete: false }),
    history: state.history.slice(0, -1),
  };
}

function turnFacing(facing, quarterTurns) {
  return directions[(directions.indexOf(facing) + quarterTurns + 4) % 4];
}

export function rotationCost(state, unit, quarterTurns) {
  const multiplier = unit.attacked ? state.combatRules.postAttackTurnMultiplier : 1;
  return unit.type.turnAp * Math.abs(quarterTurns) * multiplier;
}

export function rotate(state, unitId, quarterTurns) {
  const unit = state.units.find(entry => entry.id === unitId);
  if (!isActive(state, unit) || ![-1, 1, 2].includes(quarterTurns)) return state;
  const cost = rotationCost(state, unit, quarterTurns);
  if (cost > unit.ap) return state;
  return finishAction(state, unit, unit.position, turnFacing(unit.facing, quarterTurns), cost);
}

export function movePlans(state, unitId, map, { facing, straight = false } = {}) {
  const unit = state.units.find(entry => entry.id === unitId);
  const plans = new Map();
  if (!isActive(state, unit) || (facing && !Object.hasOwn(FACINGS, facing))) return plans;

  const others = new Map(state.units.filter(entry => entry.id !== unitId)
    .map(entry => [cellKey(entry.position), entry]));
  const zones = enemyZones(state.units, unit.factionId, map);
  const budget = unit.ap * 2;
  // Bucketed shortest-path search in half-AP integers. Only empty cells are destinations.
  const pending = Array.from({ length: budget + 1 }, () => []);
  const origin = { position: unit.position, facing: unit.facing, cost: 0, previous: null };
  const best = new Map([[stateKey(origin), 0]]);
  pending[0].push(origin);

  function enqueue(current, position, direction, breakdown) {
    const { terrain, elevation, transit, zoc, rotation } = breakdown;
    const cost = current.cost + (terrain + elevation + transit + zoc + rotation) * 2;
    const next = { position, facing: direction, cost, breakdown, previous: current };
    const key = stateKey(next);
    if (cost > budget || cost >= (best.get(key) ?? Infinity)) return;
    best.set(key, cost);
    pending[cost].push(next);
  }

  for (const bucket of pending) {
    for (const current of bucket) {
      if (current.cost !== best.get(stateKey(current))) continue;
      const key = cellKey(current.position);
      const occupied = others.has(key);
      if (!occupied && key !== cellKey(unit.position) &&
          (!facing || current.facing === facing) && !plans.has(key)) {
        plans.set(key, current);
      }
      if (!occupied && !straight) {
        for (const quarterTurns of [-1, 1, 2]) {
          enqueue(current, current.position, turnFacing(current.facing, quarterTurns),
            { terrain: 0, elevation: 0, transit: 0, zoc: 0,
              rotation: rotationCost(state, unit, quarterTurns), exits: [] });
        }
      }

      const { dx, dy } = FACINGS[current.facing];
      const next = { x: current.position.x + dx, y: current.position.y + dy };
      if (next.x < 0 || next.x >= map.width || next.y < 0 || next.y >= map.height) continue;
      const other = others.get(cellKey(next));
      if (other && other.factionId !== unit.factionId) continue;
      const breakdown = forwardCost(unit, map, current.position, next, other, zones);
      if (breakdown) enqueue(current, next, current.facing, breakdown);
    }
  }

  return new Map([...plans].map(([key, destination]) => {
    const steps = [];
    const breakdown = { terrain: 0, elevation: 0, transit: 0, zoc: 0, rotation: 0 };
    for (let step = destination; step; step = step.previous) {
      steps.push({ position: step.position, facing: step.facing, cost: step.cost / 2,
        breakdown: step.breakdown });
      if (step.breakdown) {
        for (const part of Object.keys(breakdown)) breakdown[part] += step.breakdown[part];
      }
    }
    return [key, { position: destination.position, facing: destination.facing,
      cost: destination.cost / 2, breakdown, steps: steps.reverse() }];
  }));
}

export function planAt(plans, tile) {
  return tile ? plans.get(cellKey(tile)) : undefined;
}

export function move(state, unitId, target, map, options) {
  const plan = planAt(movePlans(state, unitId, map, options), target);
  if (!plan) return state;
  const unit = state.units.find(entry => entry.id === unitId);
  return finishAction(state, unit, plan.position, plan.facing, plan.cost);
}
