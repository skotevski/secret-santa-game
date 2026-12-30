import type { GameRules } from '../contract';
import { drawBelow, highestWins } from '../server';
import { DOORS, type Details, type PhoneView, type TvView } from './shared';

export interface State {
  sides: string[][];
  /** Secret until the end. Never put it in a view. */
  prize: number;
  picks: Record<string, number>;
  gone: string[];
}

export default {
  setup: ({ sides, draw }) => ({ sides, prize: 1 + drawBelow(draw, DOORS), picks: {}, gone: [] }),
  // Phones can send anything. Check all of it, and return a new state instead of changing the old one.
  input(state, player, data) {
    if (player in state.picks) return { refused: 'already_picked' };
    const door = (data as { door?: unknown } | null)?.door;
    if (typeof door !== 'number' || !Number.isInteger(door) || door < 1 || door > DOORS) return { refused: 'not_a_door' };
    return { ...state, picks: { ...state.picks, [player]: door } };
  },
  // Nothing happens by itself here. A game that shows something every second would say when the next one is due.
  nextAt: () => null,
  advance: (state) => state,
  away: (state, player, gone) => ({ ...state, gone: gone ? [...state.gone, player] : state.gone.filter((p) => p !== player) }),
  finished: ({ sides, picks, gone }) => sides.flat().every((p) => p in picks || gone.includes(p)),
  tvView: ({ picks }) => ({ picked: Object.keys(picks) }),
  phoneView: ({ picks }, player) => ({ mine: picks[player] ?? null }),
  outcome({ sides, prize, picks }) {
    const players = sides.flat();
    // Null means they didn't take part, which isn't the same as scoring 0.
    const scores = Object.fromEntries(players.map((p) => [p, p in picks ? Number(picks[p] === prize) : null]));
    return { winners: highestWins(sides, scores), scores, details: { prize, picks: Object.fromEntries(players.map((p) => [p, picks[p] ?? null])) } };
  },
} satisfies GameRules<State, TvView, PhoneView, Details>;
