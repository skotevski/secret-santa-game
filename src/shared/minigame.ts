import type { Format, Outcome } from '../minigame-kit/contract';
import type { PlayerId } from './types';

/** The minigame that ends a round, from the players being picked until it is paid (Stage 6A). */

/** Trial values from docs/plans/stage-6a-minigame-architecture.md. */
export const MINIGAME_RULES = {
  /** Before GO, and before going on after a pause. */
  countdownMs: 3_000,
  /** The outcome is locked and shown on the TV. Nobody is paid yet. */
  revealMs: 5_000,
  /** A move may arrive this long after it was made, and the game stays open for as long after its time is up. */
  lateMs: 1_000,
  /** Two clocks can differ by this much. */
  earlyMs: 300,
  /** Moves from one phone in any second. */
  perSecond: 20,
  /** Characters in what a phone sends with one move. */
  maxLength: 500,
  /** The game stops once saving has failed for this long. */
  saveMs: 1_000,
  /** The host may end the round without a result after this many attempts in which the game itself broke (Q403 A). */
  failuresToVoid: 2,
  /** How often a phone in a running minigame says that it is still there, and how long without that counts as gone. */
  aliveMs: 250,
  silentMs: 1_000,
};

/**
 * One move in a live minigame. `n` counts this player's moves in this stretch from 1. A stretch ends at every pause. `at`
 * is when it was made, in milliseconds since GO.
 */
export interface MinigameMove {
  round: number;
  attempt: number;
  stretch: number;
  n: number;
  at: number;
  data: unknown;
}

/**
 * What a phone hears once its move is saved, or at once if it can't count. `send` is the number that is missing.
 * With `saved`, the refusal itself is saved: it uses up the number and never changes. Those are `too_late`, `invalid_time`,
 * `after_end`, `was_away` and the game's own, which can be any word. Without it, the number is still free.
 */
export type MoveAnswer = { ok: true; n: number } | { ok: false; n: number; error: string; send?: number; saved?: true };

export type MinigameStage =
  /** Everyone who plays gets ready. No clock runs. */
  | 'brief'
  /** 3, 2, 1. With no `endsAt` it waits for somebody, or for the match to go on. */
  | 'countdown'
  | 'live'
  /** Decided and saved. Only the TV has the result so far. */
  | 'locked'
  /** The game itself broke. The host decides what happens. */
  | 'broken';

/** What everyone may know about it. What the game shows is in `MinigameScreen`. */
export interface MatchPublicMinigame {
  round: number;
  game: { id: string; title: string; howTo: string[]; seconds: number };
  format: Format;
  finale: boolean;
  /** What each winning team gets, once however many of its players won. */
  prize: number;
  stage: MinigameStage;
  attempt: number;
  stretch: number;
  /** Everyone who was picked. */
  sides: PlayerId[][];
  ready: PlayerId[];
  /** Left out before GO: no score, and it doesn't count as played. */
  out: PlayerId[];
  /** The host went on without them after GO. They keep what they have. */
  without: PlayerId[];
  /** The clock of the game. It shows `now - zeroAt` while it runs, and otherwise stands at `clock`. */
  zeroAt: number | null;
  clock: number;
  /** Attempts in which the game itself broke. */
  failures: number;
  /** The host may end the round without a result. */
  mayVoid: boolean;
}

/** What the game shows on one screen. */
export interface MinigameScreen {
  /** Nobody may see anything of the game now, so `view` is null. A game can also have nothing to say, which is null as well. */
  covered: boolean;
  view: unknown;
}
export interface MinigamePhone extends MinigameScreen {
  /** Whether this player can make moves. Otherwise `view` is the one for people who watch. */
  playing: boolean;
  /** The last of this player's moves in this stretch that was saved. */
  last: number;
}
export interface MinigameTv extends MinigameScreen {
  /** Only the TV has it during the reveal. */
  result: Outcome | null;
  /** Saving has failed for so long that the game stands still. */
  notSaving: boolean;
}

/** What one of these rounds came to. It is kept even if nobody was paid, so no round can end twice. */
export interface RoundRecord {
  /** Such as `scheduled/4`. */
  id: string;
  round: number;
  /** `void`: the game broke, so the round doesn't count. */
  ended: 'won' | 'none' | 'void';
  simulated: boolean;
}
