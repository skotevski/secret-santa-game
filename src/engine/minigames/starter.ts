import type { PlayerId } from '../../shared/types';
import type { MinigameDefinition } from './types';

/**
 * A tiny complete minigame to copy: pick a door, and one of the three has the prize. It isn't registered, so
 * nobody meets it in a match. `npm run minigame:new` copies it; see docs/minigame-kit.md.
 */
export interface StarterState {
  /** Secret until the end. Never put it in `publicView` or `privateView`. */
  prize: number;
  picks: Record<PlayerId, number>;
}

export interface StarterPrivate {
  myDoor: number | null;
  doors: number;
}

export interface StarterResult {
  prize: number;
  picks: Record<PlayerId, number | null>;
}

const DOORS = 3;

export const starter: MinigameDefinition<StarterState> = {
  id: 'starter',
  title: 'Starter Game',
  instructions: () => [`Pick one of ${DOORS} doors. One hides the prize.`, 'Find it to score 1.'],
  init: (ctx) => ({ prize: ctx.rng.int(1, DOORS), picks: {} }),
  // Phones can send anything, late or twice. Check all of it, and return a new state instead of changing the old one.
  handleInput(state, playerId, input) {
    if (playerId in state.picks) return { ok: false, error: 'already_submitted' };
    const door = (input as { door?: unknown } | null)?.door;
    if (typeof door !== 'number' || !Number.isInteger(door) || door < 1 || door > DOORS) return { ok: false, error: 'invalid_input' };
    return { ok: true, state: { ...state, picks: { ...state.picks, [playerId]: door } } };
  },
  hasSubmitted: (state, playerId) => playerId in state.picks,
  isComplete: (state, ctx) => ctx.players.every((p) => p.id in state.picks),
  publicView: () => ({}),
  privateView: (state, playerId): StarterPrivate => ({ myDoor: state.picks[playerId] ?? null, doors: DOORS }),
  finish(state, ctx) {
    const picks = Object.fromEntries(ctx.players.map((p) => [p.id, state.picks[p.id] ?? null]));
    // Null means they didn't take part, which isn't the same as scoring 0.
    const scores = Object.fromEntries(ctx.players.map((p) => [p.id, picks[p.id] === null ? null : Number(picks[p.id] === state.prize)]));
    return { scores, details: { prize: state.prize, picks } satisfies StarterResult };
  },
};
