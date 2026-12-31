import type { Format } from '../minigame-kit/contract';
import type { PlayerId } from './types';

/**
 * Trying one minigame with prepared teams (`npm run game:play`), or a whole match with computer players
 * (`npm run board:play`). Ordinary play never has any of this: only the separate server in `src/server/playtest.ts` can turn
 * it on.
 */

/** What a playtest was started with. It is in the first line of its save, so it never carries on as something else. */
export interface PlaytestSetup {
  /**
   * `direct`: one round after another, without the board. `match`: once, at the end of round 1 of a short match.
   * `board`: an ordinary match from the opening dice to the final standings. Only the seats are prepared.
   */
  mode: 'direct' | 'match' | 'board';
  /**
   * The one game it is about. It may be a draft. In `board` it takes the place of every other game in the rounds where
   * everyone plays, if it fits, and null leaves every round as it would be.
   */
  game: string | null;
  /** Everyone, computer players included. */
  players: number;
  bots: number;
  trio: boolean;
  /** Null leaves it at the first one that fits. Always null in `board`. */
  format: Format | null;
  /** Only in `board`: how long the match is. Left out otherwise, so older saves still match their setup. */
  rounds?: number;
}

/** What everyone may know about it. Null in every ordinary match. */
export interface MatchPublicPlaytest {
  mode: PlaytestSetup['mode'];
  /** Of the game it is about. Null for a board test with nothing but the ordinary games. */
  title: string | null;
  /** That game isn't approved for ordinary matches. */
  draft: boolean;
  players: number;
  bots: number;
  /** Seats per team. Seats count from 1, through the teams in order. */
  sizes: number[];
  /** By seat. Null is still free. */
  seats: (PlayerId | null)[];
  /** The formats of this game that fit these teams. */
  formats: Format[];
  /** The one that is played next. Null in `board`, where every round has its own. */
  format: Format | null;
  /** Players that are the computer's. */
  computers: PlayerId[];
  /**
   * Only in `board`. `gameRounds` are the rounds that the chosen game takes over, once the match has begun, and
   * `gameCount` is how many there will be.
   */
  board: { rounds: number; gameRounds: number[] | null; gameCount: number } | null;
}

/** What a computer player can be stuck on, in words for the host. It never says what the choice is about. */
export const BOT_STEPS = {
  ready: 'getting ready',
  openingRoll: 'its opening roll',
  roll: 'its roll',
  answer: 'a decision',
  stopReel: 'stopping a reel',
  minigameReady: 'getting ready for the game',
} as const;
export type BotStep = keyof typeof BOT_STEPS;
export interface StuckBot {
  playerId: PlayerId;
  step: BotStep;
}

/** Computer players are called Bot 1, Bot 2 and so on, so nobody else may be. */
export const BOT_NAME = /^bot \d+$/i;

/** The team of a seat, both as in `MatchPublicPlaytest`. */
export function teamOfSeat(sizes: readonly number[], seat: number): number {
  let last = 0;
  return sizes.findIndex((size) => seat <= (last += size));
}
