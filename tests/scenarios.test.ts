import { describe, expect, it } from 'vitest';
import { applyEvent } from '../src/client/greybox/board/playback';
import { MatchEngine } from '../src/engine/match';
import { sceneNow } from '../src/engine/play';
import { SCENARIOS } from '../src/engine/scenarios';
import { ITEM_RULES, ITEMS, NOT_YET } from '../src/shared/items';
import { START } from '../src/shared/board';
import { MATCH_RULES } from '../src/shared/match';
import { ROSTERS, Table } from './table';

describe('test scenarios', () => {
  it.each(Object.keys(SCENARIOS))('"%s" opens on every roster, follows the rules, and plays to the end', (scenario) => {
    for (const [players, trio] of ROSTERS) {
      const t = Table.open(players, { trio, rounds: 7, scenario });
      expect(t.pub).toMatchObject({ scenario, round: 1 });
      for (const bag of t.play.inv.bags) {
        expect(bag.length).toBeLessThanOrEqual(ITEM_RULES.bagSize);
        for (const { id } of bag) expect(ITEMS[id] && !NOT_YET.includes(id)).toBe(true);
      }
      t.play.race.pawns.forEach((space, pawn) => {
        const trail = t.play.race.trails[pawn];
        expect([trail[0], trail.at(-1)]).toEqual([START, space]);
      });
      while (t.pub.phase !== 'finished') {
        const { turn } = t.pub;
        if (turn) expect(turn.events.reduce((x, e) => applyEvent(x, e, turn.pawn), turn.before).coins).toEqual(sceneNow(t.play).coins);
        t.step();
      }
    }
  }, 30_000);

  it('an ordinary match starts with nothing and never says it is a test', () => {
    const t = Table.open(6);
    expect(t.pub.scenario).toBeNull();
    expect(t.play.inv.bags.flat()).toEqual([]);
    expect(t.play.race.pawns.every((p) => p === START)).toBe(true);
    expect(t.pub.teams.every((x) => x.coins === MATCH_RULES.startingCoins && x.stars === 0)).toBe(true);
    expect(new MatchEngine({ roomCode: 'X', seed: 1 }).publicState().scenario).toBeNull();
  });
});
