import { describe, expect, it } from 'vitest';
import {
  BOARD_VIEW_H,
  BOARD_VIEW_W,
  FULL_CAMERA,
  MIN_CAMERA_W,
  clampCameraRect,
  validateCameraMessage,
} from '../src/shared/camera';
import { centerCamera, lerpCamera, panCamera, pixelDeltaToBoard, zoomCamera, cameraNear } from '../src/client/board/cameraMath';

describe('clampCameraRect', () => {
  it('leaves an in-bounds rect untouched', () => {
    const r = { x: 100, y: 50, w: 400, h: 225 };
    expect(clampCameraRect(r)).toEqual(r);
  });

  it('clamps width to the board and recomputes height to keep the aspect ratio', () => {
    const r = clampCameraRect({ x: 0, y: 0, w: BOARD_VIEW_W * 2, h: 10 });
    expect(r.w).toBe(BOARD_VIEW_W);
    expect(r.h).toBeCloseTo(BOARD_VIEW_H);
  });

  it('never zooms in past MIN_CAMERA_W', () => {
    const r = clampCameraRect({ x: 0, y: 0, w: 10, h: 10 });
    expect(r.w).toBe(MIN_CAMERA_W);
  });

  it('clamps x/y so the rect never runs off the board', () => {
    expect(clampCameraRect({ x: -500, y: -500, w: 400, h: 225 })).toMatchObject({ x: 0, y: 0 });
    const r = clampCameraRect({ x: 100000, y: 100000, w: 400, h: 225 });
    expect(r.x).toBeCloseTo(BOARD_VIEW_W - 400);
    expect(r.y).toBeCloseTo(BOARD_VIEW_H - 225);
  });

  it('treats non-finite numbers as the full board instead of propagating NaN', () => {
    const r = clampCameraRect({ x: NaN, y: Infinity, w: NaN, h: 1 });
    expect(r.w).toBe(BOARD_VIEW_W);
    expect(Number.isFinite(r.x)).toBe(true);
    expect(Number.isFinite(r.y)).toBe(true);
  });
});

describe('phone viewport -> board-space camera', () => {
  it('pixelDeltaToBoard scales a pixel delta by the camera zoom', () => {
    const camera = { x: 0, y: 0, w: 800, h: 450 }; // 2x zoomed in (half the full board's width)
    const { dx, dy } = pixelDeltaToBoard(100, 50, 400, camera); // 400px-wide viewport showing 800 board units
    expect(dx).toBeCloseTo(200); // 100px * (800/400)
    expect(dy).toBeCloseTo(100);
  });

  it('panCamera moves the camera opposite the drag direction (content follows the finger) and clamps', () => {
    const camera = { x: 200, y: 200, w: 400, h: 225 };
    const moved = panCamera(camera, 100, 0, 400); // drag right by 100px at 1:1 zoom
    expect(moved.x).toBeCloseTo(100); // camera shifts left, revealing what was off the left edge
    const atEdge = panCamera({ x: 0, y: 0, w: 400, h: 225 }, 1000, 0, 400);
    expect(atEdge.x).toBe(0); // can't pan past the board's left edge
  });

  it('zoomCamera zooms in about the anchor point and clamps to the zoom limits', () => {
    const camera = FULL_CAMERA;
    const viewport = { w: 400, h: 225 };
    const zoomedIn = zoomCamera(camera, 2, { x: 200, y: 112.5 }, viewport); // anchor at center
    expect(zoomedIn.w).toBeCloseTo(BOARD_VIEW_W / 2);
    expect(zoomedIn.h).toBeCloseTo(BOARD_VIEW_H / 2);
    // Center anchor: the new rect should still be centered on the board.
    expect(zoomedIn.x).toBeCloseTo(BOARD_VIEW_W / 4);
    const zoomedOutPastLimit = zoomCamera(zoomedIn, 0.01, { x: 200, y: 112.5 }, viewport);
    expect(zoomedOutPastLimit.w).toBe(BOARD_VIEW_W); // clamped back to the whole board, not beyond
    const zoomedInPastLimit = zoomCamera(camera, 1000, { x: 200, y: 112.5 }, viewport);
    expect(zoomedInPastLimit.w).toBe(MIN_CAMERA_W);
  });

  it('centerCamera keeps the current zoom and centers on the given board point, clamped', () => {
    const camera = { x: 0, y: 0, w: 400, h: 225 };
    const centered = centerCamera(camera, 800, 450); // board center
    expect(centered.x).toBeCloseTo(600);
    expect(centered.y).toBeCloseTo(337.5);
    const clamped = centerCamera(camera, 0, 0); // corner: can't fully center without running off the board
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBe(0);
  });
});

describe('easing helpers', () => {
  it('lerpCamera interpolates and clamps t to [0, 1]', () => {
    const a = { x: 0, y: 0, w: 100, h: 100 };
    const b = { x: 100, y: 200, w: 300, h: 300 };
    expect(lerpCamera(a, b, 0.5)).toEqual({ x: 50, y: 100, w: 200, h: 200 });
    expect(lerpCamera(a, b, -1)).toEqual(a);
    expect(lerpCamera(a, b, 5)).toEqual(b);
  });

  it('cameraNear only reports true within the epsilon on every field', () => {
    const a = { x: 0, y: 0, w: 100, h: 100 };
    expect(cameraNear(a, { x: 0.1, y: 0, w: 100, h: 100 })).toBe(true);
    expect(cameraNear(a, { x: 5, y: 0, w: 100, h: 100 })).toBe(false);
  });
});

describe('validateCameraMessage (server-side relay guard)', () => {
  it('accepts a well-formed active message and clamps its view', () => {
    const msg = validateCameraMessage({ active: true, view: { x: -10, y: 0, w: 100000, h: 1 } });
    expect(msg).not.toBeNull();
    expect(msg!.active).toBe(true);
    expect(msg!.view!.w).toBe(BOARD_VIEW_W);
    expect(msg!.view!.x).toBe(0);
  });

  it('accepts an inactive ("stop") message without requiring a view', () => {
    expect(validateCameraMessage({ active: false })).toEqual({ active: false });
    expect(validateCameraMessage({ active: false, view: { x: 1, y: 1, w: 1, h: 1 } })).toEqual({ active: false });
  });

  it('rejects malformed payloads', () => {
    expect(validateCameraMessage(null)).toBeNull();
    expect(validateCameraMessage(undefined)).toBeNull();
    expect(validateCameraMessage('nope')).toBeNull();
    expect(validateCameraMessage({})).toBeNull();
    expect(validateCameraMessage({ active: 'yes' })).toBeNull();
    expect(validateCameraMessage({ active: true })).toBeNull(); // active without a view
    expect(validateCameraMessage({ active: true, view: {} })).toBeNull();
    expect(validateCameraMessage({ active: true, view: { x: 1, y: 1, w: 1 } })).toBeNull(); // missing h
    expect(validateCameraMessage({ active: true, view: { x: 'a', y: 1, w: 1, h: 1 } })).toBeNull();
    expect(validateCameraMessage({ active: true, view: { x: NaN, y: 1, w: 1, h: 1 } })).toBeNull();
    expect(validateCameraMessage({ active: true, view: { x: Infinity, y: 1, w: 1, h: 1 } })).toBeNull();
  });
});
