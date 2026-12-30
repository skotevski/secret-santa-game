import { BRIDGE, EXPRESS, exitsFrom, onPlatform, SPACES, TRACKS, type BoardState, type SpaceId, type Stop } from '../../../shared/board';
import { GATE } from '../../../shared/regions';

/**
 * Where things are drawn. Only pictures depend on this file: the rules know which spaces connect, never where
 * they are. Places come from the approved layout in docs/round-38/board.html, scaled to fill a 16:9 screen.
 */
export interface Point {
  x: number;
  y: number;
}
/** A cubic curve: start, two controls, end. */
export type Curve = readonly [Point, Point, Point, Point];

const SCALE = 1.36;
const place = ([x, y]: readonly number[]): Point => ({ x: (x - 620) * SCALE + 800, y: (y - 317) * SCALE + 450 });

/** As drawn before the platform has turned. */
const DRAWN: Record<SpaceId, [number, number]> = {
  A: [334, 525], b: [91, 366], B: [91, 144], c: [494, 126], C: [804, 90], d: [1152, 250], D: [1030, 510],
  e: [600, 577], a: [420, 373], E: [600, 458], f: [830, 423], F: [1008, 276], g: [817, 219], G: [600, 186],
  h: [313, 366], H: [313, 144], p16: [269, 560], p17: [199, 579], t2: [130, 555], p19: [73, 508], p20: [70, 437],
  p21: [91, 292], p22: [91, 218], p23: [157, 99], t0: [227, 61], p25: [305, 64], p26: [379, 111], p27: [431, 147],
  p28: [568, 112], p29: [641, 39], t3: [724, 112], p31: [873, 147], p32: [965, 76], p33: [1054, 111],
  p34: [1113, 176], p35: [1168, 314], t1: [1172, 379], p37: [1136, 433], p38: [1084, 473], p39: [971, 563],
  p40: [902, 596], t4: [824, 565], p42: [749, 523], p43: [676, 557], p44: [532, 563], start: [465, 530],
  p46: [399, 528], p47: [373, 452], p49: [522, 322], p50: [661, 456], t5: [721, 445], p52: [775, 432],
  p53: [895, 413], p54: [958, 394], p55: [992, 340], p56: [944, 257], p57: [881, 238], p58: [761, 199],
  t6: [716, 247], p60: [678, 322], p61: [501, 221], p62: [430, 207], p63: [365, 181], p64: [313, 218],
  t7: [313, 292], p66: [366, 388], p67: [135, 188], p68: [172, 225], p69: [232, 285], p70: [269, 322],
  p71: [810, 154], p72: [944, 487], p73: [880, 473], p74: [600, 518], p75: [1080, 263], p76: [546, 151],
  p77: [269, 188], p78: [232, 225], p79: [172, 285], p80: [135, 322], north: [600, 244], south: [600, 400],
  bendW: [570, 352], bendE: [630, 292],
};
const HOME: Record<SpaceId, Point> = Object.fromEntries(Object.entries(DRAWN).map(([id, at]) => [id, place(at)]));

export const PLATFORM_CENTRE = place([600, 322]);
export const PLATFORM_RADIUS = 146;
export const SPACE_R = 27;

function turned({ x, y }: Point, quarters: number): Point {
  const a = (quarters * Math.PI) / 2;
  const [dx, dy] = [x - PLATFORM_CENTRE.x, y - PLATFORM_CENTRE.y];
  return { x: PLATFORM_CENTRE.x + dx * Math.cos(a) - dy * Math.sin(a), y: PLATFORM_CENTRE.y + dx * Math.sin(a) + dy * Math.cos(a) };
}

/** Where a space is after `quarters` turns of the platform, which may be a fraction while it moves. */
export const spot = (space: SpaceId, quarters: number): Point => (onPlatform(space) ? turned(HOME[space], quarters) : HOME[space]);

/** Smooth curves through a line of points, one for each gap. */
function smooth(points: Point[]): Curve[] {
  return points.slice(1).map((end, i) => {
    const start = points[i];
    const before = points[i - 1] ?? start;
    const after = points[i + 2] ?? end;
    return [
      start,
      { x: start.x + (end.x - before.x) / 6, y: start.y + (end.y - before.y) / 6 },
      { x: end.x - (after.x - start.x) / 6, y: end.y - (after.y - start.y) / 6 },
      end,
    ];
  });
}

const curves = new Map<string, Curve>();
const PLATFORM_ARCS = [
  ['p49', 'bendW', 'south'],
  ['p60', 'bendE', 'north'],
];
for (const track of [...TRACKS, BRIDGE, ...PLATFORM_ARCS])
  smooth(track.map((s) => HOME[s])).forEach((curve, i) => {
    const [from, to] = [track[i], track[i + 1]];
    curves.set(`${from}>${to}`, curve);
    curves.set(`${to}>${from}`, [...curve].reverse() as unknown as Curve);
  });

/** The express route bends around the platform and joins the road out of it from above. */
const [EXPRESS_FROM, EXPRESS_TO] = EXPRESS;
curves.set(`${EXPRESS_FROM}>${EXPRESS_TO}`, [HOME[EXPRESS_FROM], place([800, 330]), place([700, 400]), HOME[EXPRESS_TO]]);

/** The road from one space to the next, in the direction of travel. */
export function road(from: SpaceId, to: SpaceId, quarters: number): Curve {
  const curve = curves.get(`${from}>${to}`);
  if (curve && onPlatform(from)) return curve.map((p) => turned(p, quarters)) as unknown as Curve;
  if (curve) return curve;
  // Roads that meet the platform are straight, and stay put while it turns.
  const [a, b] = [spot(from, quarters), spot(to, quarters)];
  return [a, { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 }, { x: a.x + ((b.x - a.x) * 2) / 3, y: a.y + ((b.y - a.y) * 2) / 3 }, b];
}

export function along([a, b, c, d]: Curve, t: number): Point & { angle: number } {
  const u = 1 - t;
  const mix = (k: 'x' | 'y') => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
  const slope = (k: 'x' | 'y') => 3 * u * u * (b[k] - a[k]) + 6 * u * t * (c[k] - b[k]) + 3 * t * t * (d[k] - c[k]);
  return { x: mix('x'), y: mix('y'), angle: (Math.atan2(slope('y'), slope('x')) * 180) / Math.PI };
}

const n = (value: number) => Math.round(value * 10) / 10;
export const curvePath = (list: readonly Curve[]) =>
  list.map(([a, b, c, d], i) => `${i ? 'L' : 'M'} ${n(a.x)} ${n(a.y)} C ${n(b.x)} ${n(b.y)} ${n(c.x)} ${n(c.y)} ${n(d.x)} ${n(d.y)}`).join(' ');

export interface Road {
  from: SpaceId;
  to: SpaceId;
}
/** Every road as it runs now, in groups that are drawn in turn: ground, express route, platform, then the bridge over them. */
export function roads(board: BoardState): Record<'ground' | 'platform' | 'bridge' | 'express', Road[]> {
  const all = SPACES.flatMap((from) => exitsFrom(board, from).map((to) => ({ from, to })));
  const deck = new Set(BRIDGE.slice(1).flatMap((to, i) => [`${BRIDGE[i]}>${to}`, `${to}>${BRIDGE[i]}`]));
  const isExpress = (r: Road) => r.from === EXPRESS_FROM && r.to === EXPRESS_TO;
  const isDeck = (r: Road) => deck.has(`${r.from}>${r.to}`);
  const isPlatform = (r: Road) => onPlatform(r.from) && onPlatform(r.to);
  return {
    ground: all.filter((r) => !isDeck(r) && !isPlatform(r) && !isExpress(r)),
    express: all.filter(isExpress),
    platform: all.filter(isPlatform),
    bridge: all.filter(isDeck),
  };
}

/** Signs for places that sit beside the road, and the point on the road they belong to. */
export const SIGNS: Record<Stop['id'], { at: Point; sign: Point }> = {
  westShop: { at: place([91, 255]), sign: place([148, 255]) },
  eastShop: { at: place([977, 369]), sign: place([1046, 372]) },
  southShop: { at: place([497, 548]), sign: place([480, 602]) },
  casino: { at: place([599, 80]), sign: place([533, 56]) },
  market: { at: place([91, 388]), sign: place([160, 402]) },
};

const GATE_AT = along(road(GATE.from, GATE.to, 0), 0.5);
/** Where the board shows what a regional Event changed. */
export const EFFECT_SPOTS = { closed: GATE_AT, toll: { x: GATE_AT.x, y: GATE_AT.y - 38 }, express: { x: place([775, 330]).x + 34, y: place([775, 330]).y } };

/** Lever handles stand next to their space. */
export const LEVER_SPOTS = {
  platform: { x: HOME.p17.x + 62, y: HOME.p17.y + 34 },
  bridge: { x: HOME.p61.x - 8, y: HOME.p61.y + 62 },
};
