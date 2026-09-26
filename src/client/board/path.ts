/**
 * Board geometry for the island scene. Pure math (no DOM) so it can be unit tested.
 * Everything is in the SVG viewBox coordinates below.
 */

export const VIEW_W = 1600;
export const VIEW_H = 900;
/** Radius of a board space disc. */
export const SPACE_R = 46;

export interface Point {
  x: number;
  y: number;
}

/**
 * Hand-placed loop the trail follows, clockwise on screen, starting at the bottom-front of the island (space 0).
 * Kept clear of the top HUD (team cards, y < ~150) and the bottom control bar (y > ~790).
 */
export const TRAIL_POINTS: readonly Point[] = [
  { x: 800, y: 700 },
  { x: 560, y: 685 },
  { x: 360, y: 620 },
  { x: 270, y: 470 },
  { x: 380, y: 322 },
  { x: 620, y: 262 },
  { x: 860, y: 312 },
  { x: 1110, y: 250 },
  { x: 1320, y: 348 },
  { x: 1350, y: 515 },
  { x: 1240, y: 655 },
  { x: 1030, y: 707 },
];

const at = (pts: readonly Point[], i: number) => pts[((i % pts.length) + pts.length) % pts.length];

/** Point on the closed Catmull-Rom segment from pts[i] to pts[i+1], t in [0, 1]. */
function catmullRom(pts: readonly Point[], i: number, t: number): Point {
  const p0 = at(pts, i - 1);
  const p1 = at(pts, i);
  const p2 = at(pts, i + 1);
  const p3 = at(pts, i + 2);
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}

/** SVG path data for the closed trail (Catmull-Rom converted to cubic Béziers). */
export function trailPathD(pts: readonly Point[] = TRAIL_POINTS): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M ${r(pts[0].x)} ${r(pts[0].y)}`;
  for (let i = 0; i < pts.length; i++) {
    const p0 = at(pts, i - 1);
    const p1 = at(pts, i);
    const p2 = at(pts, i + 1);
    const p3 = at(pts, i + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(p2.x)} ${r(p2.y)}`;
  }
  return `${d} Z`;
}

/** `n` points spaced evenly by arc length along the trail, starting at the first trail point. */
export function spacePoints(n: number, pts: readonly Point[] = TRAIL_POINTS): Point[] {
  const STEPS = 60;
  const samples: Point[] = [];
  for (let i = 0; i < pts.length; i++) for (let s = 0; s < STEPS; s++) samples.push(catmullRom(pts, i, s / STEPS));
  samples.push(samples[0]);
  const cum = [0];
  for (let i = 1; i < samples.length; i++)
    cum.push(cum[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y));
  const total = cum[cum.length - 1];
  const out: Point[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    while (cum[j + 1] < target) j++;
    const f = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push({ x: samples[j].x + (samples[j + 1].x - samples[j].x) * f, y: samples[j].y + (samples[j + 1].y - samples[j].y) * f });
  }
  return out;
}

/**
 * Spaces a piece visits when moving forward from `from` to `to` on a loop of `size`, ending at `to`.
 * Returns null when the move should snap instead of animate (no move, backwards, or longer than `maxSteps`).
 */
export function hopPath(from: number, to: number, size: number, maxSteps: number): number[] | null {
  const steps = (((to - from) % size) + size) % size;
  if (steps === 0 || steps > maxSteps) return null;
  return Array.from({ length: steps }, (_, i) => (from + i + 1) % size);
}
