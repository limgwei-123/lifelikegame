export interface Rect { x: number; y: number; width: number; height: number }
export function cutoutRect(target: Rect, host: Rect): Rect | null {
  if (target.width <= 0 || target.height <= 0) return null;
  const x = Math.max(0, target.x - host.x - 6), y = Math.max(0, target.y - host.y - 6);
  const right = Math.min(host.width, target.x - host.x + target.width + 6), bottom = Math.min(host.height, target.y - host.y + target.height + 6);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}
export function tooltipTop(hole: Rect, height: number, panel: number) {
  const below = hole.y + hole.height + 12;
  if (below + panel <= height - 16) return below;
  return Math.max(16, Math.min(hole.y - panel - 12, height - panel - 16));
}
export function tooltipSpace(hole: Rect, height: number) { return Math.max(0, hole.y - 28, height - hole.y - hole.height - 28); }
export function intersectRect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), right = Math.min(a.x + a.width, b.x + b.width), bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}
