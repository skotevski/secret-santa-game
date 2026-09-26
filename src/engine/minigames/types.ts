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

export interface MinigameOutcome {
  /** Coins to add per team. Omitted teams get nothing. */
  rewards: Record<TeamId, number>;
  /** Public result details, shown once the minigame completes. */
  details: unknown;
}

/**
 * A minigame plugs into the board engine through this interface only.
 * The board engine owns phases (instructions → submissions → results) and applies rewards.
 */
export interface MinigameDefinition<S = any> {
  id: string;
  title: string;
  instructions: (rules: Rules) => string[];
  init(ctx: MinigameContext): S;
  handleInput(state: S, playerId: PlayerId, input: unknown, ctx: MinigameContext): InputResult<S>;
  hasSubmitted(state: S, playerId: PlayerId): boolean;
  /** True when the minigame can finish without the host closing it. */
  isComplete(state: S, ctx: MinigameContext): boolean;
  /** Public view while in progress. Must not reveal hidden information. */
  publicView(state: S, ctx: MinigameContext): unknown;
  /** What one player may see about their own participation. */
  privateView(state: S, playerId: PlayerId, ctx: MinigameContext): unknown;
  finish(state: S, ctx: MinigameContext): MinigameOutcome;
}
