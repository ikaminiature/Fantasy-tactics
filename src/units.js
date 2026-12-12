export const FACINGS = Object.freeze({
  N: Object.freeze({ dx: 0, dy: -1, label: '北' }),
  E: Object.freeze({ dx: 1, dy: 0, label: '東' }),
  S: Object.freeze({ dx: 0, dy: 1, label: '南' }),
  W: Object.freeze({ dx: -1, dy: 0, label: '西' }),
});

function indexById(entries) {
  const indexed = new Map();
  for (const entry of entries) {
    if (typeof entry?.id !== 'string' || !entry.id || indexed.has(entry.id)) {
      throw new Error('配置データのIDが不正か重複しています。');
    }
    indexed.set(entry.id, entry);
  }
  return indexed;
}

function validAmount(value, max, stepsPerPoint) {
  return Number.isFinite(value) && Number.isInteger(value * stepsPerPoint) &&
    value >= 0 && value <= max;
}

function validCosts(costs, allowZero, validKey) {
  return costs && typeof costs === 'object' && !Array.isArray(costs) &&
    Object.entries(costs).every(([key, cost]) => validKey(key) &&
      (cost === null || (validAmount(cost, Infinity, 2) && (allowZero || cost > 0))));
}

export function loadDeployment(catalog, deployment, map) {
  if (catalog?.schemaVersion !== 1 || deployment?.schemaVersion !== 1 ||
      deployment.mapId !== map.id || !Array.isArray(catalog.unitTypes) ||
      !Array.isArray(deployment.factions) || deployment.factions.length !== 2 ||
      !Array.isArray(deployment.initialRoster)) {
    throw new Error('配置データの形式が正しくありません。');
  }

  const types = indexById(catalog.unitTypes);
  const factions = indexById(deployment.factions);
  for (const type of types.values()) {
    const weapon = type.weapon;
    const fatigue = type.fatigueRates;
    if (typeof type.name !== 'string' || !Number.isInteger(type.hpMax) || type.hpMax <= 0 ||
        !validAmount(type.apMax, Infinity, 2) || !validAmount(type.fatigueMax, Infinity, 2) ||
        !validAmount(type.apRecovery ?? type.apMax, Infinity, 2) ||
        !validAmount(type.turnAp, Infinity, 2) || type.turnAp === 0 ||
        !validAmount(type.transitAp, Infinity, 2) ||
        !validAmount(type.zocExitAp, Infinity, 2) ||
        !validCosts(type.terrainAp, false, key => /^[a-z][a-z-]*$/.test(key)) ||
        !map.legend.every(id => Object.hasOwn(type.terrainAp, id)) ||
        !validCosts(type.elevationAp, true, key => /^-?[1-3]$/.test(key)) ||
        !['move', 'attack', 'counter', 'natural'].every(key => validAmount(fatigue?.[key], Infinity, 2)) ||
        !['-1', '1'].every(key => validAmount(fatigue.elevation?.[key], Infinity, 2)) ||
        !validAmount(type.defense, Infinity, 1) || !weapon ||
        !['melee', 'ranged'].includes(weapon.kind) || typeof weapon.requiresLos !== 'boolean' ||
        !validAmount(weapon.attack, Infinity, 1) ||
        !validAmount(weapon.attackAp, type.apMax, 2) || weapon.attackAp === 0 ||
        !Number.isInteger(weapon.range) || weapon.range < 1 ||
        !Number.isInteger(weapon.elevationAttack) || !Number.isInteger(weapon.elevationRange) ||
        !weapon.terrainAttack || Object.values(weapon.terrainAttack).some(value => !Number.isInteger(value))) {
      throw new Error('兵種の状態上限またはAP設定が正しくありません。');
    }
  }
  for (const faction of factions.values()) {
    if (typeof faction.name !== 'string' || !/^#[0-9a-f]{6}$/i.test(faction.color)) {
      throw new Error('陣営の表示設定が正しくありません。');
    }
  }

  function inBounds(x, y) {
    return Number.isInteger(x) && x >= 0 && x < map.width &&
      Number.isInteger(y) && y >= 0 && y < map.height;
  }

  const occupied = new Map();
  const units = Array.from(indexById(deployment.initialRoster).values(), unit => {
    const { x, y } = unit.position ?? {};
    const type = types.get(unit.typeId);
    const faction = factions.get(unit.factionId);
    if (!inBounds(x, y) || !type || !faction || !Object.hasOwn(FACINGS, unit.facing) ||
        !validAmount(unit.hp, type.hpMax, 1) || unit.hp === 0 ||
        !validAmount(unit.ap, type.apMax, 2) ||
        !validAmount(unit.fatigue, type.fatigueMax, 2)) {
      throw new Error(`ユニットの配置または状態が正しくありません。(${unit.id})`);
    }
    const cell = y * map.width + x;
    if (occupied.has(cell)) throw new Error(`同じマスにユニットが重複しています。(${x}, ${y})`);

    const placed = {
      ...unit,
      position: { x, y },
      type: { ...type },
      faction: { ...faction },
    };
    occupied.set(cell, placed);
    return placed;
  });

  return {
    units,
    factions: [...factions.values()],
    at(tile) {
      if (!tile || !inBounds(tile.x, tile.y)) return undefined;
      return occupied.get(tile.y * map.width + tile.x);
    },
  };
}
