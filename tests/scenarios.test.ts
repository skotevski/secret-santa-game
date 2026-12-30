import { describe, expect, it } from 'vitest';
import { applyEvent } from '../src/client/greybox/board/playback';
import { MatchEngine } from '../src/engine/match';
import { sceneNow } from '../src/engine/play';
import { SCENARIOS } from '../src/engine/scenarios';
import { BOSS_CARDS, PENALTIES, type BossCard } from '../src/shared/boss';
import { ITEM_RULES, ITEMS } from '../src/shared/items';
import { FORTUNE_LIST } from '../src/shared/fortune';
import { EVENTS, type LastingEvent, type RegionEvent } from '../src/shared/regions';
import { TRICK_LIST } from '../src/shared/trickster';
import { exitsFrom, START } from '../src/shared/board';
import { MATCH_RULES } from '../src/shared/match';
import { ROSTERS, Table } from './table';

describe('test scenarios', () => {
  it.each(Object.keys(SCENARIOS))('"%s" opens on every roster, follows the rules, and plays to the end', (scenario) => {
    for (const [players, trio] of ROSTERS) {
      const t = Table.open(players, { trio, rounds: 7, scenario });
      expect(t.pub).toMatchObject({ scenario, round: 1 });
      for (const bag of t.play.inv.bags) {
        expect(bag.length).toBeLessThanOrEqual(ITEM_RULES.bagSize);
        for (const { id } of bag) expect(ITEMS[id]).toBeDefined();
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

  /** The first team's turn, with everybody else pressing what is obvious. */
  const opened = (scenario: string, players: number) => {
    const t = Table.open(players, { rounds: 7, scenario });
    t.keepBetting = true;
    t.roll();
    if (t.pub.choice?.kind === 'walk') t.answer('walk');
    // The Trickster is behind a fork.
    if (t.pub.choice?.kind === 'route') t.answer('p76');
    return t;
  };
  const found = (t: Table, type: string) => t.events.find((e) => e.type === type);
  const [SIZES] = [[3, 4, 7, 10]];

  it.each(Object.keys(BOSS_CARDS) as BossCard[])('"boss-%s": card 1 is that card', (card) => {
    for (const players of SIZES) {
      const t = opened(`boss-${card}`, players);
      t.answer('pick/0');
      t.answer('keep');
      const e = found(t, 'bossCard');
      expect(e?.type === 'bossCard' && e.faces[e.picked]).toBe(card);
      expect(found(t, 'fizzle')).toBeUndefined();
    }
  });

  it('"boss-peek" opens the gift, and nobody can have it', () => {
    for (const players of SIZES) {
      const t = opened('boss-peek', players);
      t.answer('pick/0');
      expect(t.pub.choice).toMatchObject({ kind: 'bossSwitch', shown: { card: 'gift' } });
    }
  });

  it.each([...Object.keys(PENALTIES), 'ties', 'broke'])('"auction-%s": what the lowest bid gets, without anyone bidding', (name) => {
    for (const players of SIZES) {
      const t = opened(`auction-${name}`, players);
      t.answer('pick/0');
      t.answer('keep');
      t.closeAuction();
      expect(found(t, 'penalty')).toMatchObject({ penalty: name in PENALTIES ? name : 'coins' });
      const tosses = found(t, 'tosses');
      if (name === 'ties') {
        const list = tosses?.type === 'tosses' ? tosses.tosses : [];
        expect(list.length).toBeGreaterThan(2);
        expect(list[1].tied).toEqual(list[0].tied);
        expect(list[2].tied).toEqual(list[0].tied);
      }
      expect(Math.min(...t.pub.teams.map((x) => x.coins))).toBe(name === 'broke' ? -3 : Math.min(...t.pub.teams.map((x) => x.coins)));
    }
  });

  it.each(TRICK_LIST)('"trick-%s": the wheel stops there, and it is possible', (trick) => {
    for (const players of SIZES) expect(found(opened(`trick-${trick}`, players), 'trickster')).toMatchObject({ spun: trick, got: trick });
  });

  it('"lasting": the bounty ends after the second turn, and the surge after the third', () => {
    for (const players of SIZES) {
      const t = Table.open(players, { rounds: 7, scenario: 'lasting' });
      const seen: [boolean, boolean, number][] = [];
      for (let turn = 1; turn <= 3; turn++) {
        while (t.pub.turn?.turnId !== turn) t.step();
        seen.push([!!t.pub.surge, !!t.pub.bounty, t.pub.star!.price]);
      }
      if (t.pub.order.length > 2) {
        expect(seen).toEqual([[true, true, 30], [true, true, 30], [true, false, 30]]);
        // The third team stands at the star, and pays the doubled price. The next star costs the ordinary one, and 2 more.
        while (t.pub.choice?.kind !== 'star') t.step();
        expect(t.pub.choice).toMatchObject({ price: 30 });
        t.answer('buy');
        expect(t.pub).toMatchObject({ surge: null, star: { price: 17, ordinary: 17 } });
      }
    }
  });

  it('"trick-nothing", "chance-rare" and "chance-nothing" show what they promise', () => {
    for (const players of SIZES) {
      const t = opened('trick-nothing', players);
      for (let i = 0; i < t.pub.order.length; i++) {
        expect(found(t, 'trickster')).toMatchObject({ got: null });
        t.step();
        if (t.pub.phase === 'awaitRoll') t.roll();
        if (t.pub.choice?.kind === 'route') t.answer('p76');
      }
      const rare = opened('chance-rare', players);
      rare.stop();
      expect(rare.pub.choice).toMatchObject({ kind: 'reel', reel: { name: 'exchange', cells: expect.arrayContaining([6]) } });
      const none = opened('chance-nothing', players);
      while (none.pub.phase === 'choice') none.step();
      expect(found(none, 'exchange')).toMatchObject({ got: null });
    }
  });

  it.each(FORTUNE_LIST.flatMap((fortune) => [['lucky', fortune], ['unlucky', fortune]] as const))('"%s-%s": the wheel stops there, and it is possible', (luck, fortune) => {
    for (const [players, trio] of ROSTERS) {
      const t = Table.open(players, { trio, rounds: 7, scenario: `${luck}-${fortune}` });
      t.roll();
      expect(found(t, 'fortune')).toMatchObject({ luck, spun: fortune, why: null });
    }
  });

  it.each(Object.keys(EVENTS) as RegionEvent[])('"event-%s": that is the Event, and it is possible', (event) => {
    for (const [players, trio] of ROSTERS) {
      const t = Table.open(players, { trio, rounds: 7, scenario: `event-${event}` });
      t.roll();
      expect(found(t, 'region')).toMatchObject({ spun: event, got: event, dropped: null });
    }
  });

  it.each(Object.keys(EVENTS).filter((e) => EVENTS[e as RegionEvent].rounds) as RegionEvent[])('"event-%s": the next team meets it at once', (event) => {
    for (const [players, trio] of ROSTERS) {
      const t = Table.open(players, { trio, rounds: 7, scenario: `event-${event}` });
      t.roll();
      while (t.pub.phase !== 'awaitRoll') t.step();
      t.roll();
      const met = {
        express: () => t.pub.choice?.kind === 'route' && t.pub.choice.options.includes('E'),
        // Nothing is left to choose there.
        closed: () => t.pub.choice?.kind !== 'route' && exitsFrom({ ...t.pub.board!, effects: [] }, 'p58').filter((to) => to !== 'G').includes(t.play.race.pawns[t.pub.turn!.pawn]),
        toll: () => (t.answer('G'), found(t, 'charge')?.type === 'charge'),
        market: () => t.pub.choice?.kind === 'shop' && t.pub.choice.shop === 'market',
        lucky: () => found(t, 'fortune')?.type === 'fortune',
        trap: () => found(t, 'charge')?.type === 'charge',
      }[event as LastingEvent]();
      expect(met, `${players} players`).toBe(true);
    }
  });

  it('the other wheel and Event scenarios show what they promise', () => {
    for (const players of SIZES) {
      const last = Table.open(players, { rounds: 7, scenario: 'lucky-last' });
      const reasons: unknown[] = [];
      for (let i = 0; i < last.pub.order.length; i++) {
        last.roll();
        const e = found(last, 'fortune');
        reasons.push(e?.type === 'fortune' && e.why);
        while (last.pub.phase !== 'awaitRoll' && last.pub.phase !== 'finished') last.step();
      }
      expect(reasons.every(Boolean), String(reasons)).toBe(true);
      const push = opened('event-push', players);
      expect(found(push, 'region')).toMatchObject({ got: 'lucky', dropped: 'market' });
      expect(push.pub.board!.effects.map((e) => e.kind)).toEqual(['trap', 'lucky']);
      const none = Table.open(players, { rounds: 7, scenario: 'event-nothing' });
      while (none.pub.turn!.turnId < none.pub.order.length) none.step();
      none.roll();
      expect(found(none, 'region')).toMatchObject({ got: null });
      expect(Table.open(players, { rounds: 7, scenario: 'event-all' }).pub.board!.effects.map((e) => e.kind)).toEqual(['express', 'toll', 'market', 'trap']);
    }
  });

  it('an ordinary match starts with nothing and never says it is a test', () => {
    const t = Table.open(6);
    expect(t.pub.scenario).toBeNull();
    expect(t.play.inv.bags.flat()).toEqual([]);
    expect(t.play.race.pawns.every((p) => p === START)).toBe(true);
    expect(t.pub.teams.every((x) => x.coins === MATCH_RULES.startingCoins && x.stars === 0)).toBe(true);
    expect(new MatchEngine({ roomCode: 'X', seed: 1 }).publicState().scenario).toBeNull();
  });
});
