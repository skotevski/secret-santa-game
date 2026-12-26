import { distancesTo } from '../src/shared/board';
import type { MatchPublicState } from '../src/shared/match';

/**
 * For tests and the demo only: an answer to a road or lever choice that brings the pawn to the star soonest.
 * The game itself never works this out or suggests a road.
 */
export function towardsStar({ choice, board, star }: MatchPublicState): string {
  if (choice?.kind !== 'route') return 'pass';
  const steps = distancesTo(board!, star!.site);
  return choice.options.reduce((best, s) => ((steps[s] ?? Infinity) < (steps[best] ?? Infinity) ? s : best));
}
