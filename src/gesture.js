import { clampScale, moveCamera } from './camera.js?v=0.04.1';

const DRAG_THRESHOLD = 8;

function measure(points) {
  const [first, second] = points.values();
  if (!second) return { center: first, span: 0 };
  return {
    center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
    span: Math.hypot(second.x - first.x, second.y - first.y),
  };
}

export function createGesture({ getCamera, setCamera, select }) {
  const points = new Map();
  let tapStart;
  let canTap = false;

  return {
    start(id, point) {
      if (points.size === 0) {
        tapStart = point;
        canTap = true;
      } else {
        canTap = false;
      }
      points.set(id, point);
    },
    move(id, point) {
      if (!points.has(id)) return;
      const before = measure(points);
      points.set(id, point);
      const after = measure(points);
      if (canTap && Math.hypot(point.x - tapStart.x, point.y - tapStart.y) < DRAG_THRESHOLD) return;

      const camera = getCamera();
      const scale = before.span && after.span && before.span !== after.span
        ? clampScale(camera.scale * after.span / before.span)
        : camera.scale;
      setCamera(moveCamera(camera, canTap ? tapStart : before.center, after.center, scale));
      canTap = false;
    },
    end(id, point) {
      if (!points.has(id)) return;
      this.move(id, point);
      points.delete(id);
      if (canTap) select(point);
      canTap = false;
    },
    cancel(id) {
      if (points.delete(id)) canTap = false;
    },
  };
}
