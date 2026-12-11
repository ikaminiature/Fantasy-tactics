export const MIN_SCALE = 0.5;
export const MAX_SCALE = 6;

export function fitCamera(view, world, margins) {
  const width = Math.max(1, view.width - margins.left - margins.right);
  const height = Math.max(1, view.height - margins.top - margins.bottom);
  const scale = Math.min(width / world.width, height / world.height, MAX_SCALE);
  return {
    scale,
    x: margins.left + (width - world.width * scale) / 2,
    y: margins.top + (height - world.height * scale) / 2,
  };
}

export function moveCamera(camera, from, to, scale = camera.scale) {
  const ratio = scale / camera.scale;
  return {
    scale,
    x: to.x - (from.x - camera.x) * ratio,
    y: to.y - (from.y - camera.y) * ratio,
  };
}

export function clampScale(scale) {
  return Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale));
}

export function stepScale(scale, direction) {
  // Ignore arithmetic noise around an exact integer.
  const rounded = Math.round(scale);
  const current = Math.abs(rounded - scale) < 1e-9 ? rounded : scale;
  return clampScale(direction > 0 ? Math.floor(current) + 1 : Math.ceil(current) - 1);
}

export function tileAt(camera, map, point) {
  const x = Math.floor((point.x - camera.x) / (camera.scale * map.tileSize));
  const y = Math.floor((point.y - camera.y) / (camera.scale * map.tileSize));
  return x >= 0 && x < map.width && y >= 0 && y < map.height ? { x, y } : null;
}
