import type { Format } from '../minigame-kit/contract';
import type { PlayerId } from './types';

/**
 * Trying one minigame with prepared teams (`npm run game:play`). Ordinary play never has any of this: only the separate
 * server in `src/server/playtest.ts` can turn it on.
 */

/** What a playtest was started with. It is in the first line of its save, so it never carries on as something else. */
export interface PlaytestSetup {
  /** `direct`: one round after another, without the board. `match`: once, at the end of round 1 of a short match. */
  mode: 'direct' | 'match';
  /** The one game it is about. It may be a draft. */
  game: string;
  /** Everyone, computer players included. */
  players: number;
  bots: number;
  trio: boolean;
  /** Null leaves it at the first one that fits. */
  format: Format | null;
}

/** What everyone may know about it. Null in every ordinary match. */
export interface MatchPublicPlaytest {
  mode: PlaytestSetup['mode'];
  title: string;
  players: number;
  bots: number;
  /** Seats per team. Seats count from 1, through the teams in order. */
  sizes: number[];
  /** By seat. Null is still free. */
  seats: (PlayerId | null)[];
  /** The formats of this game that fit these teams. */
  formats: Format[];
  /** The one that is played next. */
  format: Format;
  /** Players that are the computer's. */
  computers: PlayerId[];
}

/** Computer players are called Bot 1, Bot 2 and so on, so nobody else may be. */
export const BOT_NAME = /^bot \d+$/i;

/** The team of a seat, both as in `MatchPublicPlaytest`. */
export function teamOfSeat(sizes: readonly number[], seat: number): number {
  let last = 0;
  return sizes.findIndex((size) => seat <= (last += size));
}
