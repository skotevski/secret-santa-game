import { chargeOn, effectOn, GATE, LUCKY_STRETCH, MARKET_AT, type RegionEffect } from '../regions';
import { kindOf, leverAt, STOPS, type LeverId, type SpaceId, type SpaceKind, type Stop } from './spaces';

/** Everything about the board that can change. Plain data, saved with the match. */
export interface BoardState {
  /** Clockwise quarter turns of the central platform, 0 to 3. */
  quarter: number;
  /** Whether the west bridge runs from the west road up to H instead of down from it. */
  bridgeReversed: boolean;
  /** Levers already pulled this round. */
  locked: LeverId[];
  /** What the regional Events have changed for a while, oldest first. */
  effects: RegionEffect[];
}

export const initialBoard = (): BoardState => ({ quarter: 0, bridgeReversed: false, locked: [], effects: [] });

/** One-way tracks that never change. A space where several start is a fork. Tracks that merely cross don't meet. */
export const TRACKS: readonly (readonly SpaceId[])[] = [
  ['A', 'p16', 'p17', 't2', 'p19', 'p20', 'b'],
  ['b', 'p21', 'p22', 'B'],
  ['B', 'p23', 't0', 'p25', 'p26', 'p27', 'c'],
  ['c', 'p28'],
  ['p28', 'p29', 't3'],
  ['p28', 't3'],
  ['t3', 'C'],
  ['C', 'p31', 'p32', 'p33', 'p34', 'd'],
  ['d', 'p35', 't1', 'p37', 'p38', 'D'],
  ['D', 'p39', 'p40', 't4', 'p42', 'p43', 'e'],
  ['e', 'p44', 'start', 'p46', 'A'],
  ['A', 'p47', 'a'],
  ['E', 'p50', 't5', 'p52', 'f'],
  ['f', 'p53', 'p54', 'p55', 'F'],
  ['F', 'p56', 'p57', 'g'],
  ['g', 'p58', 't6'],
  ['G', 'p61', 'p62', 'p63', 'H'],
  ['H', 'p64', 't7', 'h'],
  ['h', 'p66', 'a'],
  ['B', 'p67', 'p68', 'p69', 'p70', 'h'],
  ['C', 'p71', 'g'],
  ['D', 'p72', 'p73', 'f'],
  ['E', 'p74', 'e'],
  ['F', 'p75', 'd'],
  ['G', 'p76', 'c'],
  ['p58', 'G'],
];

/** The road that the express route opens for a while. */
export const EXPRESS: readonly SpaceId[] = [GATE.from, GATE.express];

/** The west bridge in its opening direction. */
export const BRIDGE: readonly SpaceId[] = ['H', 'p77', 'p78', 'p79', 'p80', 'b'];

/**
 * The platform. `RIM` lists its four rim spaces clockwise from the west, as they start. Pawns always enter at
 * the west and east and leave at the north and south, whichever spaces are there. A bend joins each pair.
 */
export const RIM: readonly SpaceId[] = ['p49', 'north', 'p60', 'south'];
export const PLATFORM: readonly SpaceId[] = [...RIM, 'bendW', 'bendE'];
export const onPlatform = (space: SpaceId): boolean => PLATFORM.includes(space);

/** The platform's tracks for one orientation, in the direction of travel. */
export function platformTracks(quarter: number): SpaceId[][] {
  const rim = (place: number) => RIM[(place - quarter + 4) % 4];
  const [west, north, east, south] = [0, 1, 2, 3].map(rim);
  // Two quarter turns swap which bend is on the west side, and an odd turn swaps the exits.
  const [bendWest, bendEast] = quarter < 2 ? ['bendW', 'bendE'] : ['bendE', 'bendW'];
  const odd = quarter % 2 === 1;
  return [
    ['a', west, bendWest, odd ? north : south],
    ['t6', east, bendEast, odd ? south : north],
    [north, 'G'],
    [south, 'E'],
  ];
}

interface Topology {
  exits: Record<SpaceId, SpaceId[]>;
  distances: Map<SpaceId, Record<SpaceId, number>>;
}

const topologies = new Map<string, Topology>();

function topology(board: BoardState): Topology {
  const { quarter, bridgeReversed } = board;
  const [express, closed] = [!!effectOn(board, 'express'), !!effectOn(board, 'closed')];
  const key = [quarter, bridgeReversed, express, closed].join();
  let found = topologies.get(key);
  if (!found) {
    const exits: Record<SpaceId, SpaceId[]> = {};
    const bridge = bridgeReversed ? [...BRIDGE].reverse() : BRIDGE;
    for (const track of [...TRACKS, bridge, ...platformTracks(quarter), ...(express ? [EXPRESS] : [])])
      for (let i = 1; i < track.length; i++) if (!closed || track[i - 1] !== GATE.from || track[i] !== GATE.to) (exits[track[i - 1]] ??= []).push(track[i]);
    topologies.set(key, (found = { exits, distances: new Map() }));
  }
  return found;
}

export const SPACES: readonly SpaceId[] = Object.keys(topology(initialBoard()).exits);

/** Spaces a pawn may step to from here. More than one makes it a fork. */
export function exitsFrom(board: BoardState, space: SpaceId): readonly SpaceId[] {
  return topology(board).exits[space] ?? [];
}

/** Directed steps from every space to `site`, following the arrows as they are now. */
export function distancesTo(board: BoardState, site: SpaceId): Readonly<Record<SpaceId, number>> {
  const { exits, distances } = topology(board);
  let found = distances.get(site);
  if (!found) {
    const into: Record<SpaceId, SpaceId[]> = {};
    for (const [from, list] of Object.entries(exits)) for (const to of list) (into[to] ??= []).push(from);
    found = { [site]: 0 };
    const queue = [site];
    for (const space of queue)
      for (const from of into[space] ?? [])
        if (!(from in found)) {
          found[from] = found[space] + 1;
          queue.push(from);
        }
    distances.set(site, found);
  }
  return found;
}

/** The board after pulling a lever. It doesn't check the lock; the rules do. */
export function afterPull(board: BoardState, lever: LeverId): BoardState {
  return {
    quarter: lever === 'platform' ? (board.quarter + 1) % 4 : board.quarter,
    bridgeReversed: lever === 'bridge' ? !board.bridgeReversed : board.bridgeReversed,
    locked: [...board.locked, lever],
    effects: board.effects,
  };
}

/** What a space is right now. Only the Lucky stretch ever changes one. */
export const kindNow = (board: BoardState, space: SpaceId): SpaceKind => (LUCKY_STRETCH.includes(space) && effectOn(board, 'lucky') ? 'lucky' : kindOf(space));

/** Every shop and the casino, with the market while it is open. */
export const stopsNow = (board: BoardState): Stop[] => [...STOPS, ...(effectOn(board, 'market') ? MARKET_STOPS : [])];
const MARKET_STOPS: Stop[] = ['p20', 'p80'].map((from) => ({ id: 'market', from, to: MARKET_AT }));

export interface LookAhead {
  from: SpaceId;
  /** Spaces stepped on, starting with the exit itself. */
  spaces: SpaceId[];
  /** The last space is where the move ends. Otherwise it is the next fork, with steps to spare. */
  lands: boolean;
  levers: LeverId[];
  stops: Stop[];
}

/** What a pawn meets by taking `exit` with `steps` left, up to its next fork. Uses the board as it is now. */
export function lookAhead(board: BoardState, from: SpaceId, exit: SpaceId, steps: number): LookAhead {
  const spaces = [exit];
  while (spaces.length < steps && exitsFrom(board, spaces.at(-1)!).length === 1) spaces.push(exitsFrom(board, spaces.at(-1)!)[0]);
  const path = [from, ...spaces];
  return {
    from,
    spaces,
    lands: spaces.length === steps,
    levers: spaces.flatMap((s) => leverAt(s) ?? []).filter((id) => !board.locked.includes(id)),
    stops: stopsNow(board).filter((stop) => path.some((s, i) => s === stop.from && path[i + 1] === stop.to)),
  };
}

/** What a pawn of this team would have to pay along this path, in order. The trap only works once. */
export function chargesOn(board: BoardState, path: readonly SpaceId[], team: number): NonNullable<ReturnType<typeof chargeOn>>[] {
  const all = path.slice(1).flatMap((to, i) => chargeOn(board, path[i], to, team) ?? []);
  return all.filter((c, i) => c.kind === 'toll' || all.findIndex((x) => x.kind === 'trap') === i);
}
