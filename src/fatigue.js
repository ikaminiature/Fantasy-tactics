import { elevationAt, terrainIdAt } from './map.js?v=0.06';

export function validateFatigueRules(rules, map) {
  const halfPoint = value => Number.isFinite(value) && value >= 0 && Number.isInteger(2 * value);
  if (rules?.schemaVersion !== 1 || !Array.isArray(rules.bands) ||
      rules.bands.at(-1)?.minimumPercent !== 0 ||
      !rules.bands.every((band, i) => Number.isInteger(band.minimumPercent) &&
        band.minimumPercent >= 0 && band.minimumPercent <= 100 &&
        (i === 0 || rules.bands[i - 1].minimumPercent > band.minimumPercent) &&
        Number.isInteger(band.apPercent) && band.apPercent >= 0 && band.apPercent <= 100 &&
        Number.isInteger(band.attack) && band.attack <= 0) ||
      !map.legend.every(id => {
        const rate = rules.terrainMultipliers?.[id];
        return rate === null || halfPoint(rate);
      }) ||
      !['balanced', 'hp', 'fatigue'].every(mode => {
        const rate = rules.fieldRest?.[mode];
        return halfPoint(rate?.hp) && halfPoint(rate?.fatigue);
      })) {
    throw new Error('疲労ルールデータが正しくありません。');
  }
  return rules;
}

export function fatigueBand(unit, rules) {
  if (unit.type.fatigueMax === 0) return rules.bands.at(-1);
  return rules.bands.find(band =>
    unit.fatigue * 100 >= unit.type.fatigueMax * band.minimumPercent);
}

export function addFatigue(unit, amount) {
  return Math.min(unit.type.fatigueMax, unit.fatigue + amount);
}

export function stepFatigue(unit, map, from, to, rules) {
  const terrain = terrainIdAt(map, to.x, to.y);
  const difference = elevationAt(map, to.x, to.y) - elevationAt(map, from.x, from.y);
  const rates = unit.type.fatigueRates;
  const amount = rates.move * rules.terrainMultipliers[terrain] + (rates.elevation[difference] ?? 0);
  return Math.floor(amount * 2 + 0.5) / 2;
}

export function recoverAtTurnStart(unit, rules) {
  const fatigue = Math.max(0, unit.fatigue - unit.type.fatigueRates.natural);
  const { apPercent } = fatigueBand({ ...unit, fatigue }, rules);
  const base = unit.type.apRecovery ?? unit.type.apMax;
  const recoveredAP = Math.floor((base * 2 * apPercent + 50) / 100) / 2;
  return { ...unit, fatigue, ap: Math.min(unit.type.apMax, unit.ap + recoveredAP),
    complete: false, attacked: false };
}

export function fieldRecovery(unit, rate, ap) {
  // Store recovery fractions in quarter points, applying whole HP and half fatigue.
  const hpQuarters = (unit.restRemainders?.hp ?? 0) + 4 * rate.hp * ap;
  const fatigueQuarters = (unit.restRemainders?.fatigue ?? 0) + 4 * rate.fatigue * ap;
  const hp = Math.min(unit.type.hpMax, unit.hp + Math.floor(hpQuarters / 4));
  const fatigue = Math.max(0, unit.fatigue - Math.floor(fatigueQuarters / 2) / 2);
  return {
    hp, fatigue, ap: unit.ap - ap,
    restRemainders: { hp: hp === unit.type.hpMax ? 0 : hpQuarters % 4,
      fatigue: fatigue === 0 ? 0 : fatigueQuarters % 2 },
  };
}
