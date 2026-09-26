import type { PlayerId, TeamId } from '../../shared/types';
import type { MinigameDefinition } from './types';

export interface NumberGuessState {
  target: number;
  guesses: Record<PlayerId, number>;
}

export interface NumberGuessResult {
  target: number;
  guesses: Record<PlayerId, number | null>;
  teamScores: Record<TeamId, number>;
  winners: TeamId[];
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
    `Your team scores the average distance of its guesses from a hidden target. Lower is better.`,
    `No answer counts as ${r.missingGuessPenalty} points. The lowest team wins ${r.minigameWinReward} coins; tied teams all win.`,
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
    // Average per team, so a team of one (odd player counts) is scored on the same scale as a pair.
    const totals: Record<TeamId, { sum: number; n: number }> = Object.fromEntries(ctx.teamIds.map((t) => [t, { sum: 0, n: 0 }]));
    for (const p of ctx.players) {
      const g = state.guesses[p.id];
      guesses[p.id] = g ?? null;
      totals[p.teamId].sum += g === undefined ? ctx.rules.missingGuessPenalty : Math.abs(g - state.target);
      totals[p.teamId].n += 1;
    }
    const teamScores: Record<TeamId, number> = Object.fromEntries(
      ctx.teamIds.map((t) => [t, totals[t].n ? totals[t].sum / totals[t].n : ctx.rules.missingGuessPenalty]),
    );
    let winners: TeamId[] = [];
    if (Object.keys(state.guesses).length > 0) {
      const best = Math.min(...ctx.teamIds.map((t) => teamScores[t]));
      winners = ctx.teamIds.filter((t) => teamScores[t] === best);
    }
    const details: NumberGuessResult = { target: state.target, guesses, teamScores, winners };
    return {
      rewards: Object.fromEntries(winners.map((t) => [t, ctx.rules.minigameWinReward])),
      details,
    };
  },
};
