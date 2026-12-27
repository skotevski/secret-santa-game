import { distancesTo } from '../src/shared/board';
import type { MatchPublicState } from '../src/shared/match';

/** For tests and the demo only: the answer to each kind of decision that changes nothing. */
const NOTHING: Record<string, string> = { star: 'pass', lever: 'pass', walk: 'walk', shop: 'leave', item: 'pass', defend: 'take' };

/**
 * For tests and the demo only: the road that brings the pawn to the star soonest, and no to everything else.
 * The game itself never works this out or suggests a road.
 */
export function towardsStar({ choice, board, star }: MatchPublicState): string {
  if (!choice) return '';
  if (choice.kind !== 'route') return NOTHING[choice.kind];
  const steps = distancesTo(board!, star!.site);
  return choice.options.reduce((best, s) => ((steps[s] ?? Infinity) < (steps[best] ?? Infinity) ? s : best));
}
