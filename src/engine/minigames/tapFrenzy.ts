import type { PlayerId, TeamId } from '../../shared/types';
import type { MinigameDefinition } from './types';

export interface TapFrenzyState {
  /** Absolute server time (ms) the live window opens; taps are rate-capped against elapsed time since this. */
  startsAt: number;
  taps: Record<PlayerId, number>;
}

export interface TapFrenzyResult {
  taps: Record<PlayerId, number | null>;
}

export interface TapFrenzyPrivate {
  myTaps: number;
}

export interface TapFrenzyPublic {
  /** Live per-team average, for the shared screen's bar race. Never reveals individual phones' exact taps. */
  teamTaps: Record<TeamId, number>;
}

/** Small allowance so an early burst right as the window opens (or before the first tick lands) isn't clipped. */
const GRACE_TAPS = 3;

function teamAverage(state: TapFrenzyState, teamId: TeamId, players: { id: PlayerId; teamId: TeamId }[]): number {
  const members = players.filter((p) => p.teamId === teamId);
  if (members.length === 0) return 0;
  const sum = members.reduce((acc, p) => acc + (state.taps[p.id] ?? 0), 0);
  return sum / members.length;
}

/**
 * Tap as fast as you can for the live window. Each player's score is their tap count; the engine averages
 * them per team over the players who took part (see `scoring.ts`). The live bar race (`publicView`) still
 * averages over every teammate.
 *
 * Real-time: phones count taps locally for instant feedback and report their running total every ~150–250ms
 * (see the client), not on every tap. The server never trusts the reported number outright: `handleInput`
 * accepts a report only if it doesn't lower the count, and clamps it to what's physically reachable at the
 * configured tap-rate cap since the window opened — a modified client claiming 10,000 taps in one second is
 * simply capped, not rejected outright (rejecting would just make the phone see its own taps vanish).
 */
export const tapFrenzy: MinigameDefinition<TapFrenzyState> = {
  id: 'tap-frenzy',
  title: 'Tap Frenzy',
  realtime: (rules) => ({ countdownMs: rules.tapFrenzyCountdownMs, durationMs: rules.tapFrenzyDurationMs }),
  instructions: (rules) => [
    `When the countdown ends, tap as fast as you can for ${Math.round(rules.tapFrenzyDurationMs / 1000)} seconds.`,
    `Your score is your number of taps. More is better.`,
  ],
  init: (ctx, now) => ({ startsAt: now + ctx.rules.tapFrenzyCountdownMs, taps: {} }),
  handleInput(state, playerId, input, ctx, now) {
    const reported = (input as { taps?: unknown } | null)?.taps;
    if (typeof reported !== 'number' || !Number.isInteger(reported) || reported < 0) return { ok: false, error: 'invalid_input' };
    const elapsedMs = Math.max(0, now - state.startsAt);
    const cap = GRACE_TAPS + Math.ceil((elapsedMs / 1000) * ctx.rules.tapFrenzyMaxTapsPerSecond);
    const current = state.taps[playerId] ?? 0;
    const next = Math.min(reported, cap);
    // A report at or below what we already have is a stale/reordered send, not an error: ignore it quietly.
    if (next <= current) return { ok: true, state };
    return { ok: true, state: { ...state, taps: { ...state.taps, [playerId]: next } } };
  },
  hasSubmitted: (state, playerId) => playerId in state.taps,
  // Completion is time-driven (the engine auto-finishes at `endsAt`), never input-driven.
  isComplete: () => false,
  publicView: (state, ctx): TapFrenzyPublic => ({
    teamTaps: Object.fromEntries(ctx.teamIds.map((t) => [t, teamAverage(state, t, ctx.players)])),
  }),
  privateView: (state, playerId): TapFrenzyPrivate => ({ myTaps: state.taps[playerId] ?? 0 }),
  finish(state, ctx) {
    const taps: Record<PlayerId, number | null> = Object.fromEntries(ctx.players.map((p) => [p.id, state.taps[p.id] ?? null]));
    // A player with no tap report didn't take part.
    return { scores: { ...taps }, details: { taps } satisfies TapFrenzyResult };
  },
};
