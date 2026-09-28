/**
 * The TV "look around" camera: a pan/zoom rectangle in board-space, driven by the active player's
 * phone and relayed through the server to the shared screen. Presentational only — never part of
 * the engine, never journaled (see `src/server/room.ts`'s camera relay and README's crash-recovery
 * section for why: replaying a room must never depend on a phone's touch gestures).
 *
 * These bounds must match the board's SVG viewBox (`VIEW_W`/`VIEW_H` in `src/client/board/path.ts`).
 * Kept as separate constants (rather than importing the client module here) so this file stays
 * import-safe from the server.
 */
export const BOARD_VIEW_W = 1600;
export const BOARD_VIEW_H = 900;
const ASPECT = BOARD_VIEW_H / BOARD_VIEW_W;

/** The most you can zoom in: how narrow (board units) the camera rectangle may get. */
export const MIN_CAMERA_W = 320;

export interface CameraRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The default view: the whole board, exactly what the TV shows with nobody looking around. */
export const FULL_CAMERA: CameraRect = { x: 0, y: 0, w: BOARD_VIEW_W, h: BOARD_VIEW_H };

/** Clamps a camera rectangle to the board's bounds and its zoom limits, preserving the board's aspect ratio. */
export function clampCameraRect(rect: CameraRect): CameraRect {
  const w = Math.min(BOARD_VIEW_W, Math.max(MIN_CAMERA_W, Number.isFinite(rect.w) ? rect.w : BOARD_VIEW_W));
  const h = w * ASPECT;
  const x = Math.min(Math.max(Number.isFinite(rect.x) ? rect.x : 0, 0), BOARD_VIEW_W - w);
  const y = Math.min(Math.max(Number.isFinite(rect.y) ? rect.y : 0, 0), BOARD_VIEW_H - h);
  return { x, y, w, h };
}

/** Wire message a phone's socket emits (see `EV.camera` in `src/shared/types.ts`). Not a command: unjournaled. */
export interface CameraMessage {
  active: boolean;
  view?: CameraRect;
}

/**
 * Validates and clamps a raw socket payload into a `CameraMessage`, or returns null if it's not
 * shaped like one at all (wrong types, missing `view` while `active`, non-finite numbers). Used by
 * the server relay so a malformed or hostile payload can never reach the shared screen.
 */
export function validateCameraMessage(payload: unknown): CameraMessage | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.active !== 'boolean') return null;
  if (!p.active) return { active: false };
  const v = p.view;
  if (typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  const nums = [r.x, r.y, r.w, r.h];
  if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const view = clampCameraRect({ x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number });
  return { active: true, view };
}
