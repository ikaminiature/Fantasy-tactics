export function validateMap(map) {
  if (map?.schemaVersion !== 1 || map.width !== 25 || map.height !== 25 ||
      map.tileSize !== 24 || !Array.isArray(map.rows) || map.rows.length !== map.height ||
      !Array.isArray(map.legend) || !map.terrains) {
    throw new Error('マップ形式が正しくありません。');
  }

  for (const id of map.legend) {
    const terrain = map.terrains[id];
    if (typeof id !== 'string' || !Object.hasOwn(map.terrains, id) ||
        typeof terrain?.name !== 'string' || !/^#[0-9a-f]{6}$/i.test(terrain.color)) {
      throw new Error('地形定義が正しくありません。');
    }
  }

  for (const row of map.rows) {
    if (!Array.isArray(row) || row.length !== map.width ||
        row.some(id => !Number.isInteger(id) || id < 0 || id >= map.legend.length)) {
      throw new Error('マップの地形参照が正しくありません。');
    }
  }
  return map;
}

export function terrainAt(map, x, y) {
  return map.terrains[map.legend[map.rows[y]?.[x]]];
}

export function drawTerrain(context, map) {
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const left = x * map.tileSize;
      const top = y * map.tileSize;
      context.fillStyle = terrainAt(map, x, y).color;
      context.fillRect(left, top, map.tileSize, map.tileSize);
      context.fillStyle = '#10191324';
      context.fillRect(left, top, map.tileSize, 1);
      context.fillRect(left, top, 1, map.tileSize);
    }
  }
}
