import { distancesTo } from '../src/shared/board';
import type { MatchPublicState } from '../src/shared/match';

/** For tests, the demo and computer players only: the answer to each kind of decision that changes nothing, or as little as it can. */
const NOTHING: Record<string, string> = { star: 'pass', lever: 'pass', walk: 'walk', shop: 'leave', item: 'pass', defend: 'take', invite: 'decline', vault: 'pick/0', swap: 'keep', again: 'stop', raise: 'keep', reply: 'keep', solo: 'standard', places: 'leave', remote: 'leave', room: 'leave', bossCard: 'pick/0', bossSwitch: 'keep' };

/**
 * For tests, the demo and computer players only: the road that brings the pawn to the star soonest, and no to everything else.
 * The game itself never works this out or suggests a road.
 */
export function towardsStar({ choice, board, star }: MatchPublicState): string {
  if (!choice) return '';
  if (choice.kind === 'wager') return choice.wager > 1 ? 'leave' : `bet/${choice.stakes[0]}`;
  if (choice.kind === 'credit') return choice.later ? 'later' : 'credit/1/1';
  if (choice.kind === 'rival') return `pick/${choice.rivals[0].team}`;
  if (choice.kind === 'stake') return `stake/${choice.stakes[0].kind}`;
  if (choice.kind === 'nominate') return `name/${choice.playerId}`;
  if (choice.kind !== 'route') return NOTHING[choice.kind];
  const steps = distancesTo(board!, star!.site);
  return choice.options.reduce((best, s) => ((steps[s] ?? Infinity) < (steps[best] ?? Infinity) ? s : best));
}
