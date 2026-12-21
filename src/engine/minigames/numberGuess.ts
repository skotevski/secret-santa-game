import type { PlayerId } from '../../shared/types';
import type { MinigameDefinition } from './types';

export interface NumberGuessState {
  target: number;
  guesses: Record<PlayerId, number>;
}

export interface NumberGuessResult {
  target: number;
  guesses: Record<PlayerId, number | null>;
}

export interface NumberGuessPrivate {
  myGuess: number | null;
  min: number;
  max: number;
}

export const numberGuess: MinigameDefinition<NumberGuessState> = {
  id: 'number-guess',
  title: 'Number Guess',
  instructions: (r) => [
    `Secretly pick a whole number from ${r.guessMin} to ${r.guessMax}. Your answer is final.`,
    `Your score is how far your guess is from a hidden target. Lower is better.`,
  ],
  init: (ctx) => ({ target: ctx.rng.int(ctx.rules.guessMin, ctx.rules.guessMax), guesses: {} }),
  handleInput(state, playerId, input, ctx) {
    if (playerId in state.guesses) return { ok: false, error: 'already_submitted' };
    const guess = (input as { guess?: unknown } | null)?.guess;
    if (typeof guess !== 'number' || !Number.isInteger(guess)) return { ok: false, error: 'invalid_input' };
    if (guess < ctx.rules.guessMin || guess > ctx.rules.guessMax) return { ok: false, error: 'invalid_input' };
    return { ok: true, state: { ...state, guesses: { ...state.guesses, [playerId]: guess } } };
  },
  hasSubmitted: (state, playerId) => playerId in state.guesses,
  isComplete: (state, ctx) => ctx.players.every((p) => p.id in state.guesses),
  publicView: () => ({}),
  privateView: (state, playerId, ctx): NumberGuessPrivate => ({
    myGuess: state.guesses[playerId] ?? null,
    min: ctx.rules.guessMin,
    max: ctx.rules.guessMax,
  }),
  finish(state, ctx) {
    const guesses: Record<PlayerId, number | null> = {};
    // Distance from the target per player; no answer means that player didn't take part.
    const scores: Record<PlayerId, number | null> = {};
    for (const p of ctx.players) {
      const g = state.guesses[p.id];
      guesses[p.id] = g ?? null;
      scores[p.id] = g === undefined ? null : Math.abs(g - state.target);
    }
    const details: NumberGuessResult = { target: state.target, guesses };
    return { scores, lowerIsBetter: true, details };
  },
};
