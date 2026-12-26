import { afterPull, distancesTo, exitsFrom, initialBoard, OPENING_STAR_SITES, STAR_SITES, START, type BoardState, type LeverId, type SpaceId } from '../../shared/board';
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
  /** Where each pawn has recently been, oldest first and ending with where it is. Later items retrace it. */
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
