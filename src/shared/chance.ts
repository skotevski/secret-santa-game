import type { PlayerId } from './types';

/** Chance: three reels that players stop themselves. */

export const CHANCE_RULES = {
  /** Q387 A: how long each entry shows. */
  stepMs: 235,
  /** How often swapping all stars is on the exchange reel at all, in percent. It still has to be stopped on. */
  rareChance: 1,
  coins: 10,
  /**
   * A press says when it was made, on the match's clock, because it takes a moment to arrive. One that is older than this
   * is refused, and so is one from further ahead than two clocks can differ. The reel then simply runs on.
   */
  lateMs: 1_000,
  earlyMs: 300,
};

/** What the two teams may have to exchange. Entries are named by their place here. */
export const EXCHANGES = [
  { name: 'Give 10 coins', text: 'The first team gives the second up to 10 coins.' },
  { name: 'Give half', text: 'The first team gives the second half of its coins.' },
  { name: 'Swap wallets', text: 'The two teams swap their coins. Debts stay where they are.' },
  { name: 'Give an item', text: 'The first team gives the second one random item.' },
  { name: 'Swap bags', text: 'The two teams swap everything they carry.' },
  { name: 'Give a star', text: 'The first team gives the second a star.' },
  { name: 'Swap all stars', text: 'The two teams swap all of their stars!' },
] as const;
/** Place in `EXCHANGES`. */
export type Exchange = number;
export const ALL_STARS: Exchange = 6;

/** The exchange reel, in the order it runs: 30, 20, 15, 15, 10 and 10 percent of it. */
export const EXCHANGE_REEL: readonly Exchange[] = [0, 1, 3, 2, 0, 4, 1, 0, 5, 2, 3, 0, 1, 4, 0, 2, 5, 1, 3, 0];
/** Where the extra entry goes when it is there. */
export const RARE_AT = 7;

export type ReelName = 'from' | 'exchange' | 'to';
/** A reel that is running. Everyone sees the same entry at the same moment, because it only depends on the match's clock. */
export interface Reel {
  name: ReelName;
  /** Teams, or places in `EXCHANGES`. */
  cells: number[];
  /** The entry it began with. */
  first: number;
  startedAt: number;
}

/** Which entry shows at this moment. This is all there is to stopping a reel: no draw follows it. */
export const cellAt = ({ cells, first, startedAt }: Reel, at: number): number =>
  (first + Math.max(0, Math.floor((at - startedAt) / CHANCE_RULES.stepMs))) % cells.length;

/** What the reels have settled so far. */
export interface Deal {
  /** Whoever landed here. They stop the first two reels. */
  by: PlayerId;
  from: number | null;
  exchange: Exchange | null;
  /** Who stops the last reel, named by the first team. */
  stopper: PlayerId | null;
  to: number | null;
}

export type ChanceDecision =
  | { kind: 'reel'; deal: Deal; reel: Reel }
  /** Anyone on the first team may name who stops the last reel. */
  | { kind: 'nominate'; deal: Deal };
