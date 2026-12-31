import type { GameRules } from '../../minigame-kit/contract';
import { drawBelow, highestWins } from '../../minigame-kit/server';
import { CLOSE_AT, LENGTH, OPEN_AT, PARCELS, SHOW_MS, type Details, type PhoneView, type TvView } from './shared';

export interface State {
  sides: string[][];
  /** Secret. The TV gets one parcel at a time, and everything comes out with the result. */
  order: number[];
  /** -1 before GO, then the place of the parcel on the TV. LENGTH once the TV has hidden the last one and phones may answer. */
  step: number;
  /** Secret until the result, except each player's own. */
  guesses: Record<string, number[]>;
  gone: string[];
}

const isOpen = ({ step }: State) => step === LENGTH;
const isGuess = (guess: unknown): guess is number[] => Array.isArray(guess) && guess.length === LENGTH && guess.every((parcel) => Number.isInteger(parcel) && parcel >= 0 && parcel < PARCELS.length);

/** One point for each parcel in exactly the right place. */
export const points = (order: readonly number[], guess: readonly number[]): number => guess.filter((parcel, place) => parcel === order[place]).length;

export default {
  setup: ({ sides, draw }) => ({ sides, order: Array.from({ length: LENGTH }, () => drawBelow(draw, PARCELS.length)), step: -1, guesses: {}, gone: [] }),
  input(state, player, data, at) {
    // Both, because `at` is what the phone says and may be up to a second old.
    if (!isOpen(state) || at < OPEN_AT) return { refused: 'too_early' };
    // The match says this first. It stays here so that the rules are complete on their own.
    if (at > CLOSE_AT) return { refused: 'after_end' };
    if (!state.sides.flat().includes(player)) return { refused: 'not_a_player' };
    if (player in state.guesses) return { refused: 'already_sent' };
    const guess = (data as { guess?: unknown } | null)?.guess;
    if (!isGuess(guess)) return { refused: 'not_an_order' };
    return { ...state, guesses: { ...state.guesses, [player]: [...guess] } };
  },
  // The first parcel is due at GO. After the last one, the match closes the game by itself: answers from the last
  // moment may arrive for one more second.
  nextAt: (state) => (isOpen(state) ? null : (state.step + 1) * SHOW_MS),
  advance: (state) => ({ ...state, step: state.step + 1 }),
  away: (state, player, gone) => ({ ...state, gone: [...state.gone.filter((p) => p !== player), ...(gone ? [player] : [])] }),
  finished: (state) => isOpen(state) && state.sides.flat().every((p) => p in state.guesses || state.gone.includes(p)),
  tvView: (state) => ({
    now: state.step >= 0 && state.step < LENGTH ? { place: state.step, parcel: state.order[state.step] } : null,
    open: isOpen(state),
    done: Object.keys(state.guesses),
  }),
  phoneView: (state, player) => ({ open: isOpen(state), mine: state.guesses[player] ?? null }),
  outcome({ sides, order, guesses }) {
    const players = sides.flat();
    // Null is no answer. Zero is an answer with nothing in the right place.
    const scores = Object.fromEntries(players.map((p) => [p, p in guesses ? points(order, guesses[p]) : null]));
    return { winners: highestWins(sides, scores), scores, details: { order, guesses: Object.fromEntries(players.map((p) => [p, guesses[p] ?? null])) } };
  },
} satisfies GameRules<State, TvView, PhoneView, Details>;
