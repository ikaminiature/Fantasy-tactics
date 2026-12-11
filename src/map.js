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
  if (map.elevation !== undefined &&
      (!Array.isArray(map.elevation) || map.elevation.length !== map.height ||
        map.elevation.some(row => !Array.isArray(row) || row.length !== map.width ||
          row.some(value => !Number.isInteger(value) || value < 0 || value > 3)))) {
    throw new Error('高度データはマップと同じサイズの0〜3で指定してください。');
  }
  if (map.obstacles !== undefined &&
      (!Array.isArray(map.obstacles) || map.obstacles.length !== map.height ||
        map.obstacles.some(row => !Array.isArray(row) || row.length !== map.width ||
          row.some(value => value !== null && (typeof value !== 'string' || !/^[a-z][a-z-]*$/.test(value)))))) {
    throw new Error('遮蔽物データはマップと同じサイズのIDまたは null で指定してください。');
  }
  return map;
}

export function terrainIdAt(map, x, y) {
  return map.legend[map.rows[y]?.[x]];
}

export function terrainAt(map, x, y) {
  return map.terrains[terrainIdAt(map, x, y)];
}

export function elevationAt(map, x, y) {
  return map.elevation?.[y]?.[x] ?? 0;
}

export function drawTerrain(context, map) {
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const left = x * map.tileSize;
      const top = y * map.tileSize;
      context.fillStyle = terrainAt(map, x, y).color;
      context.fillRect(left, top, map.tileSize, map.tileSize);
      const level = elevationAt(map, x, y);
      if (level > 0) {
        context.fillStyle = ['transparent', '#fff7bf17', '#fff7bf31', '#fff7bf4b'][level];
        context.fillRect(left, top, map.tileSize, map.tileSize);
      }
      context.fillStyle = '#10191324';
      context.fillRect(left, top, map.tileSize, 1);
      context.fillRect(left, top, 1, map.tileSize);
      context.fillStyle = '#1d211783';
      if (y + 1 < map.height && level > elevationAt(map, x, y + 1)) {
        context.fillRect(left, top + map.tileSize - 3, map.tileSize, 3);
      }
      if (x + 1 < map.width && level > elevationAt(map, x + 1, y)) {
        context.fillRect(left + map.tileSize - 3, top, 3, map.tileSize);
      }
    }
  }
}
