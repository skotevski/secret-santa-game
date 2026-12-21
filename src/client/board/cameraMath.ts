/**
 * Pure math for the phone Board tab's pan/zoom, and for converting between a phone's own viewport
 * (pixels, whatever size the browser gives it) and the board-space camera rectangle that gets sent
 * to the TV. No DOM here so it's cheap to unit test; `BoardTab.tsx` is the only caller.
 */
import { clampCameraRect, FULL_CAMERA, MIN_CAMERA_W, BOARD_VIEW_W, BOARD_VIEW_H, type CameraRect } from '../../shared/camera';

export { FULL_CAMERA, MIN_CAMERA_W, BOARD_VIEW_W, BOARD_VIEW_H, type CameraRect };

/**
 * Converts a drag delta measured in on-screen pixels into board-space units at the camera's current
 * zoom, assuming the viewport preserves the board's aspect ratio (it does: `preserveAspectRatio`
 * "xMidYMid meet" on the SVG). `viewportWidthPx` is the on-screen width the camera's `w` maps to.
 */
export function pixelDeltaToBoard(dxPx: number, dyPx: number, viewportWidthPx: number, camera: CameraRect): { dx: number; dy: number } {
  const scale = viewportWidthPx > 0 ? camera.w / viewportWidthPx : 1;
  return { dx: dxPx * scale, dy: dyPx * scale };
}

/** Pans the camera by a drag measured in on-screen pixels, clamped to the board's bounds. */
export function panCamera(camera: CameraRect, dxPx: number, dyPx: number, viewportWidthPx: number): CameraRect {
  const { dx, dy } = pixelDeltaToBoard(dxPx, dyPx, viewportWidthPx, camera);
  return clampCameraRect({ ...camera, x: camera.x - dx, y: camera.y - dy });
}

/**
 * Zooms the camera by `factor` (>1 zooms in, <1 zooms out) about an anchor point given in viewport
 * pixels (e.g. the pinch midpoint, or the element's center for the +/- buttons), clamped to the
 * board's bounds and zoom limits.
 */
export function zoomCamera(
  camera: CameraRect,
  factor: number,
  anchorPx: { x: number; y: number },
  viewportSizePx: { w: number; h: number },
): CameraRect {
  if (!(factor > 0) || viewportSizePx.w <= 0 || viewportSizePx.h <= 0) return camera;
  const fx = anchorPx.x / viewportSizePx.w;
  const fy = anchorPx.y / viewportSizePx.h;
  const boardAnchorX = camera.x + fx * camera.w;
  const boardAnchorY = camera.y + fy * camera.h;
  const newW = camera.w / factor;
  const newH = camera.h / factor;
  return clampCameraRect({
    x: boardAnchorX - fx * newW,
    y: boardAnchorY - fy * newH,
    w: newW,
    h: newH,
  });
}

/** Recenters the camera (keeping its current zoom) on a board-space point. */
export function centerCamera(camera: CameraRect, boardX: number, boardY: number): CameraRect {
  return clampCameraRect({ ...camera, x: boardX - camera.w / 2, y: boardY - camera.h / 2 });
}

/** Linear interpolation between two camera rectangles, `t` in [0, 1]. Used by the TV's easing. */
export function lerpCamera(a: CameraRect, b: CameraRect, t: number): CameraRect {
  const k = Math.min(1, Math.max(0, t));
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    w: a.w + (b.w - a.w) * k,
    h: a.h + (b.h - a.h) * k,
  };
}

/** True once `a` is close enough to `b` that snapping the rest of the way is imperceptible. */
export function cameraNear(a: CameraRect, b: CameraRect, epsilon = 0.5): boolean {
  return Math.abs(a.x - b.x) < epsilon && Math.abs(a.y - b.y) < epsilon && Math.abs(a.w - b.w) < epsilon && Math.abs(a.h - b.h) < epsilon;
}
