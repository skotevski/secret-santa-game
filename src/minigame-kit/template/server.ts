import type { GameRules } from '../contract';
import { drawBelow, highestWins } from '../server';
import { DOORS, PICK_AT, SHOW_AT, type Details, type PhoneView, type TvView } from './shared';

export interface State {
  sides: string[][];
  /** Secret, except while the TV shows it and at the end. */
  prize: number;
  step: 'wait' | 'show' | 'pick';
  picks: Record<string, number>;
  gone: string[];
}

export default {
  setup: ({ sides, draw }) => ({ sides, prize: 1 + drawBelow(draw, DOORS), step: 'wait', picks: {}, gone: [] }),
  // Phones can send anything. Check all of it, and return a new state instead of changing the old one.
  input(state, player, data) {
    if (state.step !== 'pick') return { refused: 'not_open' };
    if (player in state.picks) return { refused: 'already_picked' };
    const door = (data as { door?: unknown } | null)?.door;
    if (typeof door !== 'number' || !Number.isInteger(door) || door < 1 || door > DOORS) return { refused: 'not_a_door' };
    return { ...state, picks: { ...state.picks, [player]: door } };
  },
  // What happens by itself, and when.
  nextAt: ({ step }) => ({ wait: SHOW_AT, show: PICK_AT, pick: null })[step],
  advance: (state) => ({ ...state, step: state.step === 'wait' ? 'show' : 'pick' }),
  away: (state, player, gone) => ({ ...state, gone: gone ? [...state.gone, player] : state.gone.filter((p) => p !== player) }),
  finished: ({ sides, picks, gone }) => sides.flat().every((p) => p in picks || gone.includes(p)),
  tvView: ({ step, prize, picks }) => ({ shown: step === 'show' ? prize : null, open: step === 'pick', picked: Object.keys(picks) }),
  phoneView: ({ step, picks }, player) => ({ open: step === 'pick', mine: picks[player] ?? null }),
  outcome({ sides, prize, picks }) {
    const players = sides.flat();
    // Null means they didn't take part, which isn't the same as scoring 0.
    const scores = Object.fromEntries(players.map((p) => [p, p in picks ? Number(picks[p] === prize) : null]));
    return { winners: highestWins(sides, scores), scores, details: { prize, picks: Object.fromEntries(players.map((p) => [p, picks[p] ?? null])) } };
  },
} satisfies GameRules<State, TvView, PhoneView, Details>;
