import { describe, expect, it } from 'vitest';
import { sceneNow } from '../src/engine/play';
import { worthHaving } from '../src/engine/worth';
import { ITEM } from '../src/shared/items';
import type { SpaceId } from '../src/shared/board';
import { QUIET } from './newSpaces';
import { setUp } from './table';

/**
 * What a shop or a box may offer near the end, now that the Boss, the Trickster and Chance can upset things. The other
 * files ask about the older rules with those spaces out of the way; `encounterWorth.test.ts` plays on to see that nothing
 * that was held back could have been used.
 */

/** After this team's move in the last round but one: its rival moves once more, then itself. Nobody carries anything. */
const after = ({ rival, coins = [20, 20], stars = [1, 0], turn = 38 }: { rival: SpaceId; coins?: number[]; stars?: number[]; turn?: number }, item: number) => {
  const t = setUp({ at: QUIET, face: 1, star: 't7', turn }).with((play) => {
    const team = play.opening.order[(turn - 1) % 2];
    play.race.pawns = play.race.pawns.map((_, p) => (p >> 1 === team ? QUIET : rival));
    play.race.trails = play.race.pawns.map((space) => [space]);
    play.ledger.cash = play.ledger.cash.map((_, i) => coins[Number(i !== team)]);
    play.stars = play.stars.map((_, i) => stars[Number(i !== team)]);
    play.turn.stepsLeft = 0;
    play.turn.before = sceneNow(play);
  });
  return worthHaving(t.play, item);
};

describe('with a rival in reach of the Boss, the Trickster or Chance', () => {
  it('the Boss or Chance could take the coins that keep a team out of debt', () => {
    // The last turn of the match belongs to the rival, so only it could still land anywhere.
    expect(after({ rival: QUIET, coins: [20, 20] }, ITEM.safetyNet)).toBe(false);
    // From t0 it is one step to Chance, and then this team's own last turn could follow with an empty wallet.
    expect(after({ rival: 't0', coins: [20, 20] }, ITEM.safetyNet)).toBe(true);
  });

  it('an item that the Trickster or Chance hands a rival could be used on its next turn, never on the same one', () => {
    // One rival turn left: whatever it gets on landing comes too late.
    expect(after({ rival: 't0', turn: 39 }, ITEM.insurance)).toBe(false);
    expect(after({ rival: 't0', turn: 39 }, ITEM.shield)).toBe(false);
  });
});

describe('what the auction and the Trickster leave behind counts', () => {
  const reverse = (backwards: boolean, turn = 38) => {
    const t = setUp({ at: QUIET, face: 1, star: 't7', turn }).with((play) => void play.inv.backwards.fill(backwards));
    return worthHaving(t.play, ITEM.reverseGear);
  };
  it('Reverse Gear is no use to a pawn whose only roll left goes backwards already', () => {
    expect([reverse(false), reverse(true)]).toEqual([true, false]);
    // With more turns to come it is.
    expect(reverse(true, 30)).toBe(true);
  });
});
