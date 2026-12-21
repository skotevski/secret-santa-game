import type { Rules } from '../../shared/config';
import type { PlayerId, TeamId } from '../../shared/types';
import type { Rng } from '../rng';

export interface MinigameContext {
  players: { id: PlayerId; teamId: TeamId }[];
  teamIds: TeamId[];
  rules: Rules;
  rng: Rng;
}

export type InputResult<S> = { ok: true; state: S } | { ok: false; error: string };

/**
 * What a minigame reports when it finishes: one score per player, never coins. The engine turns these
 * into team scores, placements and payouts with the same rules for every minigame (see `scoreMinigame`
 * in `scoring.ts`): a team scores the average of its players who took part, and is paid by placement.
 */
export interface MinigameOutcome {
  /** Score per player in `ctx.players`; null (or absent) means that player didn't take part. */
  scores: Record<PlayerId, number | null>;
  /** Whether a lower score is better (e.g. a distance). Defaults to higher is better. */
  lowerIsBetter?: boolean;
  /** Public result details, shown once the minigame completes. */
  details: unknown;
}

/** Countdown then a live, clock-driven window. Absolute `startsAt`/`endsAt` are computed by the engine from these. */
export interface RealtimeConfig {
  /** Shown as a countdown ("3, 2, 1, GO!") before input is accepted. */
  countdownMs: number;
  /** Length of the live window during which input is accepted, after the countdown. */
  durationMs: number;
}

/**
 * A minigame plugs into the board engine through this interface only.
 * The board engine owns phases (instructions → submissions → results), team scoring and payouts.
 *
 * Turn-based games (e.g. Number Guess) omit `realtime` and `tick`, and work exactly as before: everyone
 * submits secretly, then the host closes submissions or the game auto-completes once `isComplete` is true.
 *
 * Real-time games (e.g. Tap Frenzy) add `realtime`: the host's `startMinigame` then begins a countdown, and
 * the engine itself accepts `handleInput` only between the resulting `startsAt` and `endsAt` (published on
 * `PublicMinigame.realtime`, in absolute server time), auto-finishing exactly at `endsAt` via `tick`.
 * `isComplete` should simply return false for a real-time game, since completion is time-driven, not
 * input-driven. `init` and `handleInput` receive `now` (server ms) so real-time games can time-gate or
 * rate-limit their own state (see `tapFrenzy.ts`); turn-based games can ignore the parameter.
 */
export interface MinigameDefinition<S = any> {
  id: string;
  title: string;
  /** How to play. The engine appends the shared scoring and payout lines itself. */
  instructions: (rules: Rules) => string[];
  /** Present only for real-time minigames. Rules-driven so tests (and future tuning) can override timing. */
  realtime?: (rules: Rules) => RealtimeConfig;
  init(ctx: MinigameContext, now: number): S;
  handleInput(state: S, playerId: PlayerId, input: unknown, ctx: MinigameContext, now: number): InputResult<S>;
  /** Real-time games only: called every engine tick (~100ms) while the live window is open. Return the same
   *  state reference when nothing changes, so the engine knows not to bump the version needlessly. */
  tick?(state: S, now: number, ctx: MinigameContext): S;
  hasSubmitted(state: S, playerId: PlayerId): boolean;
  /** True when the minigame can finish without the host closing it (ignored for real-time games; see above). */
  isComplete(state: S, ctx: MinigameContext): boolean;
  /** Public view while in progress. Must not reveal hidden information. */
  publicView(state: S, ctx: MinigameContext): unknown;
  /** What one player may see about their own participation. */
  privateView(state: S, playerId: PlayerId, ctx: MinigameContext): unknown;
  finish(state: S, ctx: MinigameContext): MinigameOutcome;
}
