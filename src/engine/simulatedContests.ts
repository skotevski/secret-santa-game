import { ITEM, type ItemId } from '../shared/items';
import { stream, type StreamState } from './foundation/streams';

/**
 * TEMPORARY. Makes up the outcome of the two contests that items start, because neither has a game yet. The rules
 * in `powers.ts` only hear who won, so the real contests replace this file and nothing else.
 *
 * These chances come from the Round 39 study and are not rules of the game. The first is the middle of the 15-20%
 * the Heist defence should be aimed at, which nobody has measured. The second treats both sides as equals.
 */
const ATTACKER_WINS: Record<ItemId, number> = {
  [ITEM.heist]: 1 - 0.175,
  [ITEM.starChallenge]: 0.5,
};

/** Whether the team that used the item wins. */
export function simulateContest(item: ItemId, seed: number, streams: StreamState): boolean {
  const draw = stream(streams, 'itemContests', seed * 2687 + 217)();
  // The study asked whether the Heist's defender succeeds, and whether the challenger wins.
  return item === ITEM.heist ? draw >= 1 - ATTACKER_WINS[item] : draw < ATTACKER_WINS[item];
}
