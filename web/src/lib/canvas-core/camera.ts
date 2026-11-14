/**
 * ABITUS canvas-core — camera math.
 *
 * Independent implementation informed by REA findings on tldraw 5.5.2
 * (research/rea/tldraw/canvas-camera-store-persistence.md):
 *   page = (screen - origin) / z - camera.xy
 * Camera is plain data; it lives in the document state and is excluded from history.
 */

export interface Camera {
  x: number;
  y: number;
  z: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CameraLimits {
  minZoom: number;
  maxZoom: number;
  zoomSteps: number[];
}

export const DEFAULT_CAMERA: Camera = { x: 0, y: 0, z: 1 };

export const DEFAULT_LIMITS: CameraLimits = {
  minZoom: 0.05,
  maxZoom: 8,
  zoomSteps: [0.1, 0.25, 0.5, 1, 2, 4, 8],
};

export function clampZoom(z: number, limits: CameraLimits = DEFAULT_LIMITS): number {
  if (!Number.isFinite(z)) return 1;
  return Math.min(limits.maxZoom, Math.max(limits.minZoom, z));
}

/** Screen (viewport-relative px) → page coordinates. */
export function screenToPage(p: Point, camera: Camera): Point {
  return { x: p.x / camera.z - camera.x, y: p.y / camera.z - camera.y };
}

/** Page coordinates → screen (viewport-relative px). */
export function pageToScreen(p: Point, camera: Camera): Point {
  return { x: (p.x + camera.x) * camera.z, y: (p.y + camera.y) * camera.z };
}

/** Pan by a screen-space delta. */
export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return { ...camera, x: camera.x + dx / camera.z, y: camera.y + dy / camera.z };
}

/**
 * Zoom so that the page point under `screenAnchor` stays fixed.
 * Solves pageToScreen(anchorPage, next) === screenAnchor.
 */
export function zoomAround(
  camera: Camera,
  nextZoom: number,
  screenAnchor: Point,
  limits: CameraLimits = DEFAULT_LIMITS,
): Camera {
  const z = clampZoom(nextZoom, limits);
  if (z === camera.z) return camera;
  const anchorPage = screenToPage(screenAnchor, camera);
  return {
    x: screenAnchor.x / z - anchorPage.x,
    y: screenAnchor.y / z - anchorPage.y,
    z,
  };
}

/** Multiplicative wheel zoom (positive delta = zoom out, like trackpads/mice). */
export function zoomByWheel(
  camera: Camera,
  deltaY: number,
  screenAnchor: Point,
  limits: CameraLimits = DEFAULT_LIMITS,
  speed = 0.0015,
): Camera {
  const factor = Math.exp(-deltaY * speed);
  return zoomAround(camera, camera.z * factor, screenAnchor, limits);
}

export function nextZoomStep(current: number, direction: 1 | -1, limits: CameraLimits = DEFAULT_LIMITS): number {
  const steps = limits.zoomSteps;
  if (direction === 1) {
    const s = steps.find((v) => v > current + 1e-9);
    return clampZoom(s ?? current * 2, limits);
  }
  const s = [...steps].reverse().find((v) => v < current - 1e-9);
  return clampZoom(s ?? current / 2, limits);
}

/** Camera that fits `bounds` (page space) inside a viewport of `vw`×`vh` with padding. */
export function cameraToFit(
  bounds: Box,
  vw: number,
  vh: number,
  padding = 64,
  limits: CameraLimits = DEFAULT_LIMITS,
): Camera {
  if (bounds.w <= 0 || bounds.h <= 0 || vw <= 0 || vh <= 0) return DEFAULT_CAMERA;
  const px = Math.min(padding, vw / 2);
  const py = Math.min(padding, vh / 2);
  const z = clampZoom(Math.min((vw - 2 * px) / bounds.w, (vh - 2 * py) / bounds.h), limits);
  const cx = bounds.x + bounds.w / 2;
  const cy = bounds.y + bounds.h / 2;
  return { x: vw / 2 / z - cx, y: vh / 2 / z - cy, z };
}

/** Visible page-space rectangle for a viewport. */
export function viewportPageBounds(camera: Camera, vw: number, vh: number): Box {
  const tl = screenToPage({ x: 0, y: 0 }, camera);
  const br = screenToPage({ x: vw, y: vh }, camera);
  return { x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y };
}

export function unionBoxes(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function boxContains(outer: Box, inner: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}
