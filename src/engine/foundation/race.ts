import { afterPull, distancesTo, exitsFrom, initialBoard, OPENING_STAR_SITES, SPACES, STAR_SITES, START, type BoardState, type LeverId, type SpaceId } from '../../shared/board';
import type { RegionEffect } from '../../shared/regions';
import { rule } from './errors';
import { stream, type StreamState } from './streams';

/**
 * Pawns, the star and the levers on the 84-space board. Ported from docs/round-39/board.cjs and match.cjs; the
 * tests replay whole studies against it. It knows nothing about turns, wallets or who decides. Functions change
 * the race they are given, so call them on a draft of the match state.
 */
export interface Race {
  board: BoardState;
  /** Space of each pawn. */
  pawns: SpaceId[];
  /** Where each pawn has recently been, oldest first and ending with where it is. Reverse Gear and Gust retrace it. */
  trails: SpaceId[][];
  star: {
    site: SpaceId;
    /** The queued site. Hidden from everyone until `revealed`. */
    next: SpaceId;
    revealed: boolean;
    /** Counts stars from 1, so each can only be sold once. */
    activation: number;
    /** Pawns that were already here when this star appeared and haven't had a turn since. */
    waiting: number[];
  };
}

/** The queued star is shown once any pawn is within this many steps of the current one. */
const PREVIEW_STEPS = 4;
const TRAIL_LIMIT = 40;

function drawSite(streams: StreamState, seed: number, sites: readonly SpaceId[]): SpaceId {
  return sites[Math.floor(stream(streams, 'stars', 329 + seed * 653)() * sites.length)];
}

const drawNext = (streams: StreamState, seed: number, exclude: SpaceId[]) =>
  drawSite(streams, seed, STAR_SITES.filter((s) => !exclude.includes(s)));

export function openRace(pawns: number, seed: number, streams: StreamState): Race {
  const site = drawSite(streams, seed, OPENING_STAR_SITES);
  return {
    board: initialBoard(),
    pawns: Array.from({ length: pawns }, () => START),
    trails: Array.from({ length: pawns }, () => [START]),
    star: { site, next: drawNext(streams, seed, [site]), revealed: false, activation: 1, waiting: [] },
  };
}

/** Shows the queued star if a pawn is close enough. It then stays shown until the sale. Returns whether it just appeared. */
function preview(race: Race): boolean {
  const { star, pawns, board } = race;
  if (star.revealed) return false;
  const steps = distancesTo(board, star.site);
  star.revealed = pawns.some((space) => steps[space] <= PREVIEW_STEPS);
  return star.revealed;
}

/** One step along an arrow. Returns whether the queued star just appeared. */
export function step(race: Race, pawn: number, to: SpaceId): boolean {
  rule(exitsFrom(race.board, race.pawns[pawn]).includes(to), 'illegal_step');
  race.pawns[pawn] = to;
  race.trails[pawn].push(to);
  if (race.trails[pawn].length > TRAIL_LIMIT) race.trails[pawn].shift();
  return preview(race);
}

/** One step back along the pawn's own path. Returns whether the queued star just appeared. */
export function stepBack(race: Race, pawn: number): boolean {
  const trail = race.trails[pawn];
  rule(trail.length > 1, 'no_trail');
  trail.pop();
  race.pawns[pawn] = trail.at(-1)!;
  return preview(race);
}

/** Every space with an arrow to where this pawn stands, as the board is now. */
export const waysBack = ({ board, pawns }: Race, pawn: number): SpaceId[] => SPACES.filter((from) => exitsFrom(board, from).includes(pawns[pawn]));

/** One step against an arrow, for a pawn whose own path is used up. Returns whether the queued star just appeared. */
export function stepInto(race: Race, pawn: number, to: SpaceId): boolean {
  rule(waysBack(race, pawn).includes(to), 'illegal_step');
  race.pawns[pawn] = to;
  race.trails[pawn] = [to];
  return preview(race);
}

/** Pushes a pawn back along its own path, as far as that is known. Nothing on the way or at the end applies. */
export function pushBack(race: Race, pawn: number, steps: number): { path: SpaceId[]; shown: boolean } {
  const trail = race.trails[pawn];
  const path = trail.splice(Math.max(1, trail.length - steps));
  race.pawns[pawn] = trail.at(-1)!;
  race.star.waiting = race.star.waiting.filter((p) => p !== pawn);
  return { path: [...trail.slice(-1), ...path.slice(0, -1)].reverse(), shown: preview(race) };
}

/**
 * Moves pawns straight to other spaces, all at once, without landing. Their paths start again there. A pawn in
 * `later` that arrives on the star may buy it at the start of its own next turn, like an early arrival.
 */
export function warp(race: Race, moves: readonly { pawn: number; to: SpaceId }[], later: readonly number[]): boolean {
  const { star } = race;
  for (const { pawn, to } of moves) {
    race.pawns[pawn] = to;
    race.trails[pawn] = [to];
    star.waiting = star.waiting.filter((p) => p !== pawn);
    if (later.includes(pawn) && atStar(race, pawn)) star.waiting.push(pawn);
  }
  return preview(race);
}

/**
 * Moves these pawns one step along their arrow, all at once, without landing. There must be no fork. Like after any mass
 * movement, whoever arrives on the star has to wait for a turn of its own to begin there (Q252).
 */
export function carry(race: Race, pawns: readonly number[]): { moves: { pawn: number; to: SpaceId }[]; shown: boolean } {
  const { star, board, trails } = race;
  const moves = pawns.map((pawn) => ({ pawn, to: exitsFrom(board, race.pawns[pawn])[0] }));
  for (const { pawn, to } of moves) {
    race.pawns[pawn] = to;
    trails[pawn].push(to);
    if (trails[pawn].length > TRAIL_LIMIT) trails[pawn].shift();
    star.waiting = star.waiting.filter((p) => p !== pawn);
    if (atStar(race, pawn)) star.waiting.push(pawn);
  }
  return { moves, shown: preview(race) };
}

/** Changes what the regional Events do to the board. Shorter roads can bring the queued star into view, which this returns. */
export function setEffects(race: Race, effects: RegionEffect[]): boolean {
  race.board = { ...race.board, effects };
  return preview(race);
}

/** Where the star may be moved to: at least `steps` away both ways, and never the queued site. */
export function farSites({ board, star }: Race, steps: number): SpaceId[] {
  return STAR_SITES.filter(
    (s) => s !== star.site && s !== star.next && distancesTo(board, s)[star.site] >= steps && distancesTo(board, star.site)[s] >= steps,
  );
}

/** Moves the star that is for sale. The queue stays, and pawns already at the new site wait for their next turn. */
export function moveStar(race: Race, site: SpaceId): boolean {
  race.star.site = site;
  race.star.waiting = race.pawns.flatMap((space, pawn) => (space === site ? [pawn] : []));
  return preview(race);
}

export const atStar = (race: Race, pawn: number): boolean => race.pawns[pawn] === race.star.site;

/**
 * The current star has been sold: the queued one takes its place at once and a new one is drawn. Pawns already
 * standing there may buy at the start of their own next turn. Returns whether the new queued star is shown.
 */
export function sellStar(race: Race, seed: number, streams: StreamState): boolean {
  const { site: sold, next: site, activation } = race.star;
  race.star = {
    site,
    next: drawNext(streams, seed, [sold, site]),
    revealed: false,
    activation: activation + 1,
    waiting: race.pawns.flatMap((space, pawn) => (space === site ? [pawn] : [])),
  };
  return preview(race);
}

/** Uses up a pawn's early arrival, and returns whether it had one. */
export function takeEarlyArrival(race: Race, pawn: number): boolean {
  const { star } = race;
  const waited = star.waiting.includes(pawn) && atStar(race, pawn);
  star.waiting = star.waiting.filter((p) => p !== pawn);
  return waited;
}

export const canPull = (race: Race, lever: LeverId): boolean => !race.board.locked.includes(lever);

/** Changes the board and locks the lever for the round. Never offers a star. Returns whether the queued star just appeared. */
export function pullLever(race: Race, lever: LeverId): boolean {
  rule(canPull(race, lever), 'lever_locked');
  race.board = afterPull(race.board, lever);
  return preview(race);
}

export function unlockLevers(race: Race): void {
  race.board.locked = [];
}
