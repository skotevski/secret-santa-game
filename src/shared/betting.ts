import type { Contest } from './encounters';
import type { PlayerId } from './types';

/** Spectator bets on Duels, Solo challenges and Star Challenges: the approved trial values, and what each device may know. */

export const BET_RULES = {
  /** How long bets can be placed, edited and cancelled, counted from when the screens have caught up. */
  windowMs: 10_000,
  /** The warning before it closes. */
  warnMs: 3_000,
  /** A bet is one to three of these. One is a tenth of the ordinary star price, which Price Surge never changes (Q253). */
  units: 3,
  /** No bet returns more than this many times its stake. */
  mostTimes: 3,
};

/**
 * TEMPORARY (Q381 A). What a contest or round game tests, as the Round 39 study labelled them. Until Stage 6 no game is
 * really played, so these only group results for the odds.
 */
export const SKILLS = [
  { name: 'Reflex', text: 'Quick reactions' },
  { name: 'Memory', text: 'Remembering what you saw' },
  { name: 'Observation', text: 'Spotting the detail' },
  { name: 'Communication', text: 'Getting it across' },
  { name: 'Luck', text: 'Nothing but chance' },
] as const;
/** Place in `SKILLS`. */
export type Skill = number;
export const LUCK: Skill = 4;

/** Payout rates, set when betting opens and never changed after that (Q366 B). */
export interface Quote {
  /** How likely the first side is to win, from 0 to 1, as far as public results say. */
  chance: number;
  /** What one coin on each outcome returns, stake included. The second outcome is that the first side loses. */
  rates: [number, number];
  /** Whether earlier results moved it from the difficulty alone. */
  moved: boolean;
}

/** Outcome 0 is that the side which started the contest wins, and 1 that it doesn't. */
export type Outcome = 0 | 1;

/** What a bet returns if it wins, stake included. Whole coins, rounded once per bet. */
export const returnOf = ({ rates }: Pick<Quote, 'rates'>, outcome: Outcome, amount: number): number => Math.round(rates[outcome] * amount);

export const unitFor = (ordinaryPrice: number): number => Math.max(1, Math.round(ordinaryPrice / 10));

/** Every stake that somebody could choose with this much to spend. A team with less than a step can bet what it has. */
export const betsFor = (unit: number, coins: number): number[] =>
  [...new Set(Array.from({ length: BET_RULES.units }, (_, i) => Math.min(coins, (i + 1) * unit)))].filter((n) => n > 0);

/** A bet that is final. Everyone may see it, and nobody could before betting closed. */
export interface Bet {
  playerId: PlayerId;
  team: number;
  outcome: Outcome;
  amount: number;
  /** What it returns if it wins, stake included. */
  gross: number;
}

export const betWon = ({ outcome }: Bet, { won }: Contest): boolean => outcome === (won ? 0 : 1);

/** Betting as everyone may follow it. It never says whether anybody has bet, or could still afford to. */
export interface MatchPublicBetting {
  /** Names this one window, so a late press can't reach another. */
  id: string;
  contest: Contest;
  quote: Quote;
  /** Everyone on a team that isn't in the contest. */
  bettors: PlayerId[];
  /** Milliseconds left, while time stands still because somebody who plays is disconnected (Q330 A). Otherwise null. */
  left: number | null;
  /** Null until betting has closed. Then every bet at once. */
  bets: Bet[] | null;
}

/** Betting for one spectator, while it is open. `free`, `reserved` and `options` count what teammates have reserved, without saying who or on what (Q382 A). */
export interface MatchPrivateBetting {
  id: string;
  /** Coins the team has left to commit. */
  free: number;
  /** Coins the team has reserved, this player's own included. They leave the wallet only when the bets are settled. */
  reserved: number;
  /** The bet the match has accepted from this player. */
  mine: { outcome: Outcome; amount: number; gross: number } | null;
  /** The stakes this player could choose now, with what each returns on either outcome. */
  options: { amount: number; returns: [number, number] }[];
}
