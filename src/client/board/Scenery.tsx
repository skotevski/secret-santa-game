import type { JSX } from 'react';
import { trailPathD, spacePoints, type Point } from './path';
import './scenery.css';

/**
 * Painted background for the shared-screen board: a tropical island sitting inside the
 * trail loop, drawn entirely from the `spaces` the game hands us so it keeps working if
 * the board layout ever changes shape or size. Renders as a single <g>; the caller draws
 * the trail-top spaces and pawns over this.
 */

// ---------------------------------------------------------------------------
// vector helpers
// ---------------------------------------------------------------------------

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s });
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const norm = (a: Point): Point => {
  const l = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / l, y: a.y / l };
};

function centroid(pts: Point[]): Point {
  return scale(
    pts.reduce((acc, p) => add(acc, p), { x: 0, y: 0 }),
    1 / pts.length,
  );
}

/**
 * Outward-facing unit normal of a dense loop sampling at index `i`: perpendicular to the local
 * trail direction there, pointing away from `center`. Local (rather than centroid-radial) because
 * the loop can pinch or bulge, and a radial direction can point almost along the trail at a pinch.
 */
function outwardNormal(loop: Point[], center: Point, i: number): Point {
  const n = loop.length;
  const tangent = sub(loop[(i + 1) % n], loop[(i - 1 + n) % n]);
  let normal = norm({ x: -tangent.y, y: tangent.x });
  if (normal.x * (loop[i].x - center.x) + normal.y * (loop[i].y - center.y) < 0) normal = scale(normal, -1);
  return normal;
}

function nearestLoopIndex(loop: Point[], target: Point): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const d = dist(loop[i], target);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// clearance rules
// ---------------------------------------------------------------------------
//
// A prop's on-screen art rarely sits centred on its ground anchor: a palm's crown is drawn
// well above the trunk's base, a hut's roof rises above its footprint, etc. Checking only the
// anchor point against the trail/space centres (as a first pass at this scenery did) lets a
// tall prop's crown swing out over the trail or a space even though its "feet" are clear. So
// every prop carries a `Footprint`: the offset from its ground anchor to the centre of its
// visual bulk, and an enclosing radius around that centre. Clearance is checked against that
// circle, not the anchor.

interface FootprintCircle {
  /** Vertical offset (screen space, so negative = up) from the ground anchor to this circle's centre. */
  offsetY: number;
  /** Radius of a circle around that centre that encloses the art nearby. */
  radius: number;
}

/**
 * One or more circles (screen-space, relative to the ground anchor) that between them enclose a
 * prop's drawn art. A palm's crown sits ~130px above its trunk's base and is much wider than the
 * trunk — bounding the whole thing in a single circle would have to reach from the ground up past
 * the crown, big enough that it also (wrongly) claims a huge disc of empty air on every side. A
 * few smaller circles stacked along the prop's height track the actual silhouette far more
 * tightly, which is what keeps clearance checks from rejecting spots that are genuinely clear.
 */
interface Footprint {
  circles: readonly FootprintCircle[];
}

/** Trail band half-width props must stay clear of, beyond their own footprint radius. */
const TRAIL_CLEARANCE = 45;
/** Minimum gap from a space's centre to a prop's footprint circle. */
const SPACE_CLEARANCE = 70;
/** A standing pawn (~70px) plus its name tag (~90px above that) reserve this column above every space. */
const PAWN_ZONE_UP = 160;
const PAWN_ZONE_HALF_W = 55;

/** HUD safe-zone bounds, in the 1600x900 viewBox (matches the on-screen layout 1:1 by aspect ratio). */
const HUD_TOP_Y = 112;
const HUD_BOTTOM_Y = 818;
const HUD_BOTTOM_X0 = 452;
const HUD_BOTTOM_X1 = 1148;

function circleCenter(anchor: Point, c: FootprintCircle): Point {
  return { x: anchor.x, y: anchor.y + c.offsetY };
}

/** Distance from a point to the nearest point of an axis-aligned rectangle (0 if inside). */
function distToRect(p: Point, left: number, right: number, top: number, bottom: number): number {
  const nx = Math.min(Math.max(p.x, left), right);
  const ny = Math.min(Math.max(p.y, top), bottom);
  return dist(p, { x: nx, y: ny });
}

// Both zones below are checked as an exact circle-vs-rectangle distance rather than inflating the
// rectangle by the circle's radius on every side and testing containment: for a small prop the two
// are nearly the same, but a big one (the volcano's ~115px radius, say) makes the inflated-box
// version balloon out past the rectangle's corners by a lot more than the true clearance it's
// meant to enforce, rejecting spots that are, in fact, clear.

function overlapsPawnZone(fc: Point, r: number, space: Point): boolean {
  const left = space.x - PAWN_ZONE_HALF_W;
  const right = space.x + PAWN_ZONE_HALF_W;
  const top = space.y - PAWN_ZONE_UP;
  const bottom = space.y;
  return distToRect(fc, left, right, top, bottom) < r;
}

function overlapsHud(fc: Point, r: number): boolean {
  if (fc.y - r < HUD_TOP_Y) return true;
  return distToRect(fc, HUD_BOTTOM_X0, HUD_BOTTOM_X1, HUD_BOTTOM_Y, Infinity) < r;
}

/** A previously-placed prop's footprint circle, so a later prop can steer clear of it too. */
interface Obstacle {
  p: Point;
  r: number;
}

/** Extra gap kept between two distinct props' footprint circles, on top of their radii. */
const PROP_GAP = 16;

function isClear(fc: Point, r: number, spaces: Point[], loop: Point[], obstacles: readonly Obstacle[]): boolean {
  for (const s of spaces) {
    if (dist(fc, s) < SPACE_CLEARANCE + r) return false;
    if (overlapsPawnZone(fc, r, s)) return false;
  }
  for (const t of loop) if (dist(fc, t) < TRAIL_CLEARANCE + r) return false;
  for (const o of obstacles) if (dist(fc, o.p) < o.r + r + PROP_GAP) return false;
  return !overlapsHud(fc, r);
}

function isClearAnchor(anchor: Point, fp: Footprint, spaces: Point[], loop: Point[], obstacles: readonly Obstacle[]): boolean {
  return fp.circles.every((c) => isClear(circleCenter(anchor, c), c.radius, spaces, loop, obstacles));
}

interface Prop {
  p: Point;
  /** Bearing (radians) pointing away from the island, for orienting the prop. */
  angle: number;
}

/** Builds this batch's placed props into obstacles (one per footprint circle) for whatever gets placed after it. */
function asObstacles(props: readonly Prop[], fp: Footprint): Obstacle[] {
  return props.flatMap((pr) => fp.circles.map((c) => ({ p: circleCenter(pr.p, c), r: c.radius })));
}

/**
 * Walks a dense loop sampling looking for up to `count` clear spots `distPx` out from the trail
 * (or in from it, if `inward`), spaced apart so props don't clump. `startIdx` staggers where each
 * prop type starts looking, so different props don't all cluster at the first clear spot.
 */
function pickSpots(
  count: number,
  fp: Footprint,
  distPx: number,
  inward: boolean,
  center: Point,
  spaces: Point[],
  loop: Point[],
  startIdx: number,
  minSep = 90,
  obstacles: readonly Obstacle[] = [],
): Prop[] {
  const out: Prop[] = [];
  // Every index is tried (not just a stride of them): spaces sit at regular intervals along the
  // loop, so a coarser stride can land on the same "phase" relative to them for every step and
  // systematically miss the gaps between spaces where a prop actually fits.
  const STEP = 1;
  const tries = Math.ceil(loop.length / STEP);
  for (let k = 0; k < tries && out.length < count; k++) {
    const i = (startIdx + k * STEP) % loop.length;
    const n = outwardNormal(loop, center, i);
    const dir = inward ? scale(n, -1) : n;
    const p = add(loop[i], scale(dir, distPx));
    if (!isClearAnchor(p, fp, spaces, loop, obstacles)) continue;
    if (out.some((o) => dist(o.p, p) < minSep)) continue;
    out.push({ p, angle: Math.atan2(n.y, n.x) });
  }
  return out;
}

/**
 * Finds the single clearest spot nearest to a target loop index, `distPx` out from the trail
 * (or in, if `inward`) — for a landmark that has to read as "beside this specific spot" (the
 * lighthouse by the star space, the start flag by space 0, the dock at the island's east edge)
 * rather than scattered decoration. Searches outward from the target index in both directions
 * so it slides sideways along the beach when the point directly out from the target is blocked.
 */
function pickNear(
  targetIdx: number,
  fp: Footprint,
  distPx: number,
  inward: boolean,
  center: Point,
  spaces: Point[],
  loop: Point[],
  obstacles: readonly Obstacle[] = [],
  maxOffset = 50,
): Prop | undefined {
  const n = loop.length;
  for (let d = 0; d <= maxOffset; d++) {
    const offsets = d === 0 ? [0] : [d, -d];
    for (const o of offsets) {
      const i = ((targetIdx + o) % n + n) % n;
      const normal = outwardNormal(loop, center, i);
      const dir = inward ? scale(normal, -1) : normal;
      const p = add(loop[i], scale(dir, distPx));
      if (isClearAnchor(p, fp, spaces, loop, obstacles)) return { p, angle: Math.atan2(normal.y, normal.x) };
    }
  }
  return undefined;
}

/**
 * Places interior landmarks by spiralling out from the island's centroid (rings of increasing
 * radius, several angles per ring) rather than walking the trail loop inward — the loop-inward
 * search this scenery first used could overshoot clean across a pinched interior and land back
 * near the far side of the trail, so a central landmark could silently fail to place at all.
 * `phaseDeg` staggers the angle each landmark starts at so a volcano and a pond don't reach for
 * the same first-clear spot.
 */
function pickInterior(
  count: number,
  fp: Footprint,
  center: Point,
  spaces: Point[],
  loop: Point[],
  phaseDeg: number,
  minSep = 130,
  obstacles: readonly Obstacle[] = [],
  rings: number[] = [0, 45, 90, 135, 180, 210, 230, 260, 290],
): Prop[] {
  const out: Prop[] = [];
  for (const r of rings) {
    if (out.length >= count) break;
    const steps = r === 0 ? 1 : 14;
    for (let k = 0; k < steps && out.length < count; k++) {
      const a = ((phaseDeg + (k * 360) / steps) * Math.PI) / 180;
      const p = r === 0 ? center : { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
      if (!isClearAnchor(p, fp, spaces, loop, obstacles)) continue;
      if (out.some((o) => dist(o.p, p) < minSep)) continue;
      out.push({ p, angle: a });
    }
  }
  return out;
}

interface SceneryProps {
  spaces: Point[];
  starSpace: number;
  /** Optional precomputed trail path (callers that already build one via `trailPathD(spaces)` can pass it to skip recomputing it here). */
  trailD?: string;
}

export function Scenery({ spaces, starSpace, trailD: trailDProp }: SceneryProps): JSX.Element {
  const center = centroid(spaces);
  const trailD = trailDProp ?? trailPathD(spaces);
  // Dense sampling of a loop through the given space centres, standing in for "the trail" for
  // clearance checks and for prop placement (indices land close to the original `spaces`, since
  // both are evenly spaced by arc length along the same curve).
  const loop = spacePoints(spaces.length * 20, spaces);

  // Footprints, read off each symbol's viewBox below (see the `sc-*` defs) so clearance checks
  // see the drawn art, not just where a prop's feet touch the ground.
  const FP = {
    // A palm's crown is much wider than its trunk and sits far above the ground — three circles
    // (base, mid-trunk, crown) track that tall, top-heavy silhouette; one circle big enough to
    // reach the crown would also claim a huge disc of empty air around the trunk that nothing is
    // actually standing in.
    palm: {
      circles: [
        { offsetY: -8, radius: 30 },
        { offsetY: -60, radius: 27 },
        { offsetY: -134, radius: 83 },
      ],
    } satisfies Footprint,
    hut: { circles: [{ offsetY: -32, radius: 67 }] } satisfies Footprint,
    rock: { circles: [{ offsetY: -5, radius: 31 }] } satisfies Footprint,
    bush: { circles: [{ offsetY: -7, radius: 29 }] } satisfies Footprint,
    bushBig: { circles: [{ offsetY: -11, radius: 45 }] } satisfies Footprint,
    flower: { circles: [{ offsetY: -7, radius: 17 }] } satisfies Footprint,
    lighthouse: { circles: [{ offsetY: -61, radius: 77 }] } satisfies Footprint,
    // Drawn at 0.7 scale (see the render below) and split into the wide-but-short mound and the
    // narrow smoke wisp above it, rather than one circle big enough to reach the smoke — that
    // would also have to be wide enough to cover the mound, claiming a lot of empty air to the
    // sides of the crater that the art doesn't actually use.
    volcano: {
      circles: [
        { offsetY: -21, radius: 63 },
        { offsetY: -84, radius: 18 },
      ],
    } satisfies Footprint,
    pond: { circles: [{ offsetY: 3, radius: 60 }] } satisfies Footprint,
    // Centred on the anchor (its rotation pivot): the dock's art actually reaches out from there
    // in whatever direction it's rotated to face, so a circle centred anywhere else would need to
    // rotate with it.
    dock: { circles: [{ offsetY: 0, radius: 55 }] } satisfies Footprint,
    // Small and low: space 0 sits close to the bottom control bar, so there's only a narrow gap
    // between "far enough from the space" and "into the HUD" — a tall pennant-on-a-mast doesn't
    // fit there, a low beach marker does.
    flag: { circles: [{ offsetY: -16, radius: 28 }] } satisfies Footprint,
  };

  // The named landmarks (volcano, pond, lighthouse, start flag, dock) are placed one at a time,
  // each checking the ones already placed, so — unlike a first pass at this scenery — the start
  // flag can't land on top of the volcano just because neither knew the other existed. Ambient
  // scatter (palms, huts, rocks, bushes, flowers, bush clumps) only needs to steer clear of these
  // named landmarks, not of every other blade of scenery: a palm nudging up against a hut reads
  // as a little village, not a bug, so those categories don't chase each other around the loop.
  const landmarks: Obstacle[] = [];
  const placeLandmark = <T extends Prop | undefined>(props: T, fp: Footprint): T => {
    if (props) landmarks.push(...asObstacles([props], fp));
    return props;
  };

  // Interior landmarks first: the volcano claims the best central spot, the pond finds the next
  // best one nearby.
  const volcano = placeLandmark(pickInterior(1, FP.volcano, center, spaces, loop, 200, 130, landmarks)[0], FP.volcano);
  const pond = placeLandmark(pickInterior(1, FP.pond, center, spaces, loop, 20, 160, landmarks)[0], FP.pond);

  // Landmarks anchored to a specific place on the loop, found by sliding along the beach from
  // that place rather than scattered like the beach-ring props below.
  const star = spaces[((starSpace % spaces.length) + spaces.length) % spaces.length];
  const lighthouse = placeLandmark(
    pickNear(nearestLoopIndex(loop, star), FP.lighthouse, 150, false, center, spaces, loop, landmarks),
    FP.lighthouse,
  );
  const start = spaces[0];
  const flag = placeLandmark(
    pickNear(nearestLoopIndex(loop, start), FP.flag, 100, false, center, spaces, loop, landmarks),
    FP.flag,
  );
  // Dock reaches into open water off the island's east edge — nearest space to that edge anchors the search.
  let eastSpace = spaces[0];
  for (const s of spaces) if (s.x - center.x > eastSpace.x - center.x) eastSpace = s;
  const dock = placeLandmark(
    pickNear(nearestLoopIndex(loop, eastSpace), FP.dock, 150, false, center, spaces, loop, landmarks),
    FP.dock,
  );

  // Beach ring props: palms, huts, rocks, bushes, flowers, sitting on the sand just outside the trail.
  // Distances stay under ~165 (half the sand stroke width) so props don't stray into open water.
  const palms = pickSpots(9, FP.palm, 140, false, center, spaces, loop, 7, 95, landmarks);
  // Huts steer clear of the palms too (not just the landmarks) — a palm leaning into a hut's roof
  // reads as a messy overlap, not the little village the two are meant to suggest together.
  const huts = pickSpots(3, FP.hut, 145, false, center, spaces, loop, 40, 220, [...landmarks, ...asObstacles(palms, FP.palm)]);
  const rocks = pickSpots(5, FP.rock, 150, false, center, spaces, loop, 73, 110, landmarks);
  const bushes = pickSpots(4, FP.bush, 125, false, center, spaces, loop, 106, 100, landmarks);
  const flowers = pickSpots(5, FP.flower, 115, false, center, spaces, loop, 20, 80, landmarks);

  // Interior clumps fill in the clearing, steering clear of the volcano/pond and each other.
  const clumps = pickInterior(7, FP.bushBig, center, spaces, loop, 95, 115, landmarks);
  const flowerClumps = pickInterior(4, FP.flower, center, spaces, loop, 260, 90, landmarks);

  // A <symbol> referenced by <use> maps its own (0,0) to the *use* element's (x,y) minus the
  // viewBox's own (min-x, min-y) — so a symbol whose viewBox starts at a negative origin (every
  // one below does, since their art is drawn around a ground anchor at (0,0)) renders shifted
  // away from that anchor unless the <use> is given x/y equal to the viewBox's min corner, which
  // cancels the shift and makes (0,0) land exactly on the anchor regardless of any outer
  // translate/scale/rotate. Every placement below passes its symbol's VB_MIN as that offset.
  const VB_MIN = {
    palm: { x: -40, y: -150 },
    hut: { x: -55, y: -95 },
    rock: { x: -30, y: -26 },
    bush: { x: -26, y: -24 },
    bushBig: { x: -40, y: -46 },
    flower: { x: -14, y: -18 },
    dock: { x: -20, y: -70 },
    lighthouse: { x: -30, y: -140 },
    volcano: { x: -95, y: -135 },
    pond: { x: -55, y: -34 },
    flag: { x: -10, y: -42 },
  };

  return (
    <g className="sc-scenery">
      <defs>
        <linearGradient id="sc-sea-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3cc6f0" />
          <stop offset="1" stopColor="#1a86c9" />
        </linearGradient>

        {/* --- props, drawn once and stamped out with <use> --- */}
        <symbol id="sc-palm" viewBox="-40 -150 80 156" width="80" height="156">
          <ellipse className="sc-shadow" cx="2" cy="4" rx="28" ry="9" />
          <path d="M4 4 C -6 -30 10 -70 -4 -114" stroke="#8a5a2b" strokeWidth="11" fill="none" strokeLinecap="round" />
          <g transform="translate(-4,-114)">
            <path d="M0 0 C 30 -8 58 8 62 28 C 34 16 14 10 0 0 Z" fill="#3f9e3a" />
            <path d="M0 0 C -34 -6 -56 12 -60 32 C -30 16 -12 8 0 0 Z" fill="#4fb946" />
            <path d="M0 0 C 12 -34 2 -58 -12 -72 C -4 -46 -2 -20 0 0 Z" fill="#4fb946" />
            <path d="M0 0 C -6 -32 8 -56 24 -70 C 14 -44 8 -18 0 0 Z" fill="#3f9e3a" />
            <circle cx="-3" cy="3" r="6" fill="#7a4a22" />
            <circle cx="7" cy="7" r="6" fill="#6c4220" />
          </g>
        </symbol>

        <symbol id="sc-hut" viewBox="-55 -95 110 100" width="110" height="100">
          <ellipse className="sc-shadow" cx="0" cy="4" rx="48" ry="10" />
          <rect x="-32" y="-32" width="64" height="36" rx="3" fill="#d8a865" />
          <path d="M-42 -30 L0 -78 L42 -30 Z" fill="#a97a3f" />
          <path d="M-42 -30 L0 -78 L42 -30 L36 -22 L0 -66 L-36 -22 Z" fill="#8a5e2c" />
          <rect x="-8" y="-14" width="16" height="18" fill="#5b3a1e" />
        </symbol>

        <symbol id="sc-rock" viewBox="-30 -26 60 32" width="60" height="32">
          <ellipse className="sc-shadow" cx="0" cy="4" rx="26" ry="7" />
          <ellipse cx="-6" cy="-6" rx="20" ry="14" fill="#9a978f" />
          <ellipse cx="10" cy="-2" rx="14" ry="11" fill="#847f76" />
          <path d="M-20 -8 C -14 -18 4 -20 14 -12" stroke="#c7c3b8" strokeWidth="3" fill="none" strokeLinecap="round" />
        </symbol>

        <symbol id="sc-bush" viewBox="-26 -24 52 28" width="52" height="28">
          <ellipse className="sc-shadow" cx="0" cy="4" rx="22" ry="6" />
          <circle cx="-10" cy="-4" r="13" fill="#3f9e3a" />
          <circle cx="8" cy="-6" r="15" fill="#4fb946" />
          <circle cx="0" cy="-12" r="11" fill="#5cc94f" />
        </symbol>

        <symbol id="sc-bush-big" viewBox="-40 -46 80 50" width="80" height="50">
          <ellipse className="sc-shadow" cx="0" cy="6" rx="34" ry="9" />
          <circle cx="-16" cy="-6" r="19" fill="#3f9e3a" />
          <circle cx="14" cy="-9" r="22" fill="#4fb946" />
          <circle cx="0" cy="-20" r="16" fill="#5cc94f" />
          <circle cx="-10" cy="-16" r="5" fill="#ff9f45" />
          <circle cx="10" cy="-14" r="5" fill="#ff6f91" />
        </symbol>

        <symbol id="sc-flower" viewBox="-14 -18 28 22" width="28" height="22">
          <ellipse className="sc-shadow" cx="0" cy="2" rx="10" ry="4" />
          <path d="M0 2 L0 -8" stroke="#3f9e3a" strokeWidth="3" strokeLinecap="round" />
          <circle cx="-5" cy="-12" r="4" fill="#ff6f91" />
          <circle cx="5" cy="-12" r="4" fill="#ffd23f" />
          <circle cx="0" cy="-16" r="4" fill="#ff9f45" />
          <circle cx="0" cy="-12" r="2.5" fill="#fff6d9" />
        </symbol>

        <symbol id="sc-dock" viewBox="-20 -70 220 130" width="220" height="130">
          <ellipse className="sc-shadow" cx="60" cy="34" rx="90" ry="14" />
          <path d="M-10 -6 L150 -34 L164 -22 L4 8 Z" fill="#b98547" stroke="#8a5e2c" strokeWidth="3" strokeLinejoin="round" />
          <rect x="0" y="-4" width="10" height="26" fill="#8a5e2c" />
          <rect x="70" y="-20" width="10" height="26" fill="#8a5e2c" />
          <rect x="140" y="-34" width="10" height="24" fill="#8a5e2c" />
          <g className="sc-boat" transform="translate(150,10)">
            <path d="M-34 8 C -34 24 34 24 34 8 C 20 18 -20 18 -34 8 Z" fill="#e2622f" stroke="#a5441d" strokeWidth="3" />
            <rect x="-3" y="-26" width="5" height="34" fill="#7a4a22" />
            <path d="M2 -24 L2 4 L28 -4 Z" fill="#f4f1e6" stroke="#c9c4b2" strokeWidth="2" />
          </g>
        </symbol>

        <symbol id="sc-lighthouse" viewBox="-30 -140 60 145" width="60" height="145">
          <ellipse className="sc-shadow" cx="0" cy="3" rx="26" ry="8" />
          <path d="M-14 0 L-9 -100 L9 -100 L14 0 Z" fill="#f4f1e6" stroke="#3a3a3a" strokeWidth="3" strokeLinejoin="round" />
          <path d="M-12.4 -18 L-11 -40 L11 -40 L12.4 -18 Z" fill="#d6402e" />
          <path d="M-9.6 -62 L-8.6 -80 L8.6 -80 L9.6 -62 Z" fill="#d6402e" />
          <rect x="-15" y="-112" width="30" height="14" rx="2" fill="#3a3a3a" />
          <rect x="-11" y="-124" width="22" height="14" fill="#f4f1e6" stroke="#3a3a3a" strokeWidth="2" />
          <circle className="sc-lighthouse-glow" cx="0" cy="-117" r="17" fill="#fff3b0" opacity="0.55" />
          <path d="M-15 -132 L15 -132 L9 -124 L-9 -124 Z" fill="#8a1f16" />
        </symbol>

        <symbol id="sc-volcano" viewBox="-95 -135 190 140" width="190" height="140">
          <ellipse className="sc-shadow" cx="0" cy="4" rx="80" ry="12" />
          <path d="M-85 0 L-20 -95 L20 -95 L85 0 Z" fill="#7a5a42" />
          <path d="M-85 0 L-20 -95 L-2 -95 L-58 0 Z" fill="#8f6b50" />
          <path d="M-16 -95 L16 -95 L26 -78 L-26 -78 Z" fill="#5c4536" />
          <circle cx="0" cy="-92" r="9" fill="#e2622f" />
          <path
            className="sc-waterfall"
            d="M28 -74 C 24 -50 30 -26 24 -2"
            stroke="#bdeaf7"
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />
          <ellipse cx="26" cy="4" rx="20" ry="8" fill="#7fd4ee" />
          <g className="sc-smoke">
            <ellipse className="sc-smoke-a" cx="-2" cy="-100" rx="8" ry="10" fill="#e7ecea" opacity="0.6" />
            <ellipse className="sc-smoke-b" cx="4" cy="-112" rx="10" ry="12" fill="#f2f5f4" opacity="0.45" />
            <ellipse className="sc-smoke-c" cx="-1" cy="-126" rx="12" ry="13" fill="#f6f8f7" opacity="0.3" />
          </g>
        </symbol>

        <symbol id="sc-pond" viewBox="-55 -34 110 68" width="110" height="68">
          <ellipse className="sc-shadow" cx="0" cy="26" rx="46" ry="8" />
          <ellipse cx="0" cy="0" rx="50" ry="28" fill="#2f9fd6" />
          <ellipse className="sc-pond-shine" cx="-8" cy="-6" rx="30" ry="15" fill="#7fd4ee" opacity="0.6" />
          <path d="M-44 10 C -40 0 -40 -10 -44 -18" stroke="#3f9e3a" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M40 12 C 44 4 44 -6 40 -14" stroke="#3f9e3a" strokeWidth="5" fill="none" strokeLinecap="round" />
        </symbol>

        {/* A small, low beach marker rather than a tall mast: space 0 sits close to the bottom
            control bar, leaving little headroom for anything taller. */}
        <symbol id="sc-flag" viewBox="-10 -42 34 46" width="34" height="46">
          <ellipse className="sc-shadow" cx="4" cy="4" rx="9" ry="3" />
          <rect x="0" y="-36" width="3" height="39" fill="#8a5e2c" />
          <path d="M3 -36 L15 -31 L3 -26 Z" fill="#d6402e" stroke="#2b3a4a" strokeWidth="2" strokeLinejoin="round" />
          <path d="M3 -33 L9 -31 L3 -29 Z" fill="#f4f1e6" opacity="0.85" />
          <circle cx="1.5" cy="-37" r="3" fill="#ffd23f" stroke="#2b3a4a" strokeWidth="1.5" />
        </symbol>

        <symbol id="sc-cloud" viewBox="-60 -22 120 44" width="120" height="44">
          <ellipse cx="-28" cy="6" rx="26" ry="15" fill="#ffffff" />
          <ellipse cx="10" cy="-4" rx="36" ry="20" fill="#ffffff" />
          <ellipse cx="42" cy="8" rx="24" ry="13" fill="#ffffff" />
          <ellipse cx="10" cy="14" rx="46" ry="10" fill="#eaf7fc" />
        </symbol>
      </defs>

      {/* ---------------- sea ---------------- */}
      <rect x="-300" y="-300" width="2200" height="1500" fill="url(#sc-sea-grad)" />
      <path d={trailD} className="sc-shallow" stroke="#9fe3f7" strokeWidth="420" fill="none" opacity="0.35" />
      <g className="sc-waves">
        <path className="sc-wave" d="M60 130 q40 -14 80 0 t80 0" />
        <path className="sc-wave" d="M1250 90 q40 -14 80 0 t80 0" />
        <path className="sc-wave" d="M120 830 q40 -14 80 0 t80 0" />
        <path className="sc-wave" d="M1300 800 q40 -14 80 0 t80 0" />
        <path className="sc-wave" d="M1420 250 q36 -12 72 0 t72 0" />
        <path className="sc-wave" d="M40 420 q36 -12 72 0 t72 0" />
      </g>

      {/* ---------------- island ---------------- */}
      <g className="sc-island-shadow" transform="translate(0,16)">
        <path d={trailD} stroke="#0d5f8f" strokeWidth="345" fill="#0d5f8f" opacity="0.18" strokeLinejoin="round" />
      </g>
      <path d={trailD} className="sc-sand" stroke="#f3dca4" strokeWidth="330" fill="#f3dca4" strokeLinejoin="round" />
      {/* small sandy spit + dock stand apart from the main loop offset */}
      {dock && (
        <ellipse
          cx={dock.p.x - 40 * Math.cos(dock.angle)}
          cy={dock.p.y - 40 * Math.sin(dock.angle)}
          rx="70"
          ry="46"
          fill="#f3dca4"
        />
      )}
      <path d={trailD} className="sc-grass" stroke="#74c84e" strokeWidth="200" fill="#74c84e" strokeLinejoin="round" />

      {/* ---------------- trail ---------------- */}
      <path d={trailD} stroke="#c99a52" strokeWidth="78" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={trailD} stroke="#e9c27d" strokeWidth="64" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d={trailD}
        className="sc-trail-center"
        stroke="#c99a52"
        strokeWidth="3"
        fill="none"
        strokeDasharray="14 16"
        opacity="0.55"
      />

      {/* ---------------- interior ---------------- */}
      {volcano && (
        <g transform={`translate(${volcano.p.x} ${volcano.p.y}) scale(0.7)`}>
          <use href="#sc-volcano" x={VB_MIN.volcano.x} y={VB_MIN.volcano.y} />
        </g>
      )}
      {pond && <use href="#sc-pond" x={pond.p.x + VB_MIN.pond.x} y={pond.p.y + VB_MIN.pond.y} />}
      {clumps.map((c, i) => (
        <use key={`clump-${i}`} href="#sc-bush-big" x={c.p.x + VB_MIN.bushBig.x} y={c.p.y + VB_MIN.bushBig.y} />
      ))}
      {flowerClumps.map((f, i) => (
        <use key={`iflower-${i}`} href="#sc-flower" x={f.p.x + VB_MIN.flower.x} y={f.p.y + VB_MIN.flower.y} />
      ))}

      {/* ---------------- beach + landmarks ---------------- */}
      {dock && (
        <g transform={`translate(${dock.p.x} ${dock.p.y}) rotate(${(dock.angle * 180) / Math.PI})`}>
          <use href="#sc-dock" x={VB_MIN.dock.x} y={VB_MIN.dock.y} />
        </g>
      )}

      {huts.map((h, i) => (
        <use key={`hut-${i}`} href="#sc-hut" x={h.p.x + VB_MIN.hut.x} y={h.p.y + VB_MIN.hut.y} />
      ))}
      {palms.map((p, i) => (
        <g key={`palm-${i}`} transform={`translate(${p.p.x} ${p.p.y}) scale(${i % 2 ? -0.85 : 1}, ${0.85 + (i % 3) * 0.12})`}>
          <use href="#sc-palm" x={VB_MIN.palm.x} y={VB_MIN.palm.y} />
        </g>
      ))}
      {rocks.map((r, i) => (
        <use key={`rock-${i}`} href="#sc-rock" x={r.p.x + VB_MIN.rock.x} y={r.p.y + VB_MIN.rock.y} />
      ))}
      {bushes.map((b, i) => (
        <use key={`bush-${i}`} href="#sc-bush" x={b.p.x + VB_MIN.bush.x} y={b.p.y + VB_MIN.bush.y} />
      ))}
      {flowers.map((f, i) => (
        <use key={`flower-${i}`} href="#sc-flower" x={f.p.x + VB_MIN.flower.x} y={f.p.y + VB_MIN.flower.y} />
      ))}

      {/* start flag: beside space 0 so it reads as "this is where you begin" without covering it */}
      {flag && (
        <g transform={`translate(${flag.p.x} ${flag.p.y})`}>
          <use href="#sc-flag" x={VB_MIN.flag.x} y={VB_MIN.flag.y} />
        </g>
      )}

      {/* star shop: lighthouse right beside the star space, on the beach */}
      {lighthouse && (
        <g transform={`translate(${lighthouse.p.x} ${lighthouse.p.y})`}>
          <use href="#sc-lighthouse" x={VB_MIN.lighthouse.x} y={VB_MIN.lighthouse.y} />
        </g>
      )}

      {/* ---------------- sky ---------------- */}
      {/* Nudged off whichever side the lighthouse landed on, so a cloud never drifts in front of it. */}
      {(() => {
        const clouds = [
          { cls: 'sc-cloud-a', x: 150, y: 150, w: 150, h: 55 },
          { cls: 'sc-cloud-b', x: 820, y: 130, w: 190, h: 70 },
          { cls: 'sc-cloud-c', x: 1350, y: 165, w: 140, h: 50 },
        ];
        return clouds.map((c) => {
          const x = lighthouse && Math.abs(c.x - lighthouse.p.x) < 200 ? (c.x < lighthouse.p.x ? c.x - 160 : c.x + 160) : c.x;
          return <use key={c.cls} href="#sc-cloud" className={`sc-cloud ${c.cls}`} x={x} y={c.y} width={c.w} height={c.h} />;
        });
      })()}
    </g>
  );
}
