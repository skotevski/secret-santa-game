import { describe, expect, it } from 'vitest';
import { whyNot } from '../src/engine/fortune';
import { eventMatters } from '../src/engine/regions';
import { shopAhead } from '../src/engine/worth';
import { moveAt } from '../src/engine/foundation/schedule';
import { exitsFrom, SPACES, type SpaceId } from '../src/shared/board';
import { EVENTS, eventsOf, LUCKY_STRETCH, withEffect, type LastingEvent, type RegionEvent } from '../src/shared/regions';
import type { TurnEvent } from '../src/shared/turnEvents';
import { coinsOf, inAuction, landOn, nextDraws, player, teamsOf } from './newSpaces';
import { spinning, Table, valueFor } from './table';

/** From the independent review of PR 19, at commit ee43146: its own cases first, and then the ones next to them. Every new space is on. */

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
type Play = Table['play'];

describe('finding 1: a late press for the first roll', () => {
  let ids = 0;
  const send = (t: Table, command: object) => t.m.playerCommand(t.mover, { commandId: `late/${++ids}`, command }, t.m.clock);
  const host = (t: Table, command: object) => t.m.hostCommand({ commandId: `late/${++ids}`, command }, t.m.clock);
  /** Before the first roll, with the wheel about to stop on Roll again. */
  const before = () => {
    const t = Table.open(4, { rounds: 10, scenario: 'lucky-roll' });
    t.show();
    return t;
  };

  it('never takes the extra roll, not even once the move has been shown', () => {
    const t = before();
    const first = { type: 'roll', turnId: t.pub.turn!.turnId, extra: false };
    expect(send(t, first)).toEqual(ok);
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', turn: { again: true } });
    expect(send(t, first)).toEqual(no('stale'));
    t.show();
    const waiting = t.play;
    expect(send(t, first)).toEqual(no('stale'));
    // Nor does one from a page that knows nothing about extra rolls.
    expect(send(t, { type: 'roll', turnId: t.pub.turn!.turnId })).toEqual(no('stale'));
    expect(t.play).toEqual(waiting);
    // After a crash it is the same.
    const back = t.restarted();
    back.show();
    expect(send(back, first)).toEqual(no('stale'));
    expect(back.play.turn).toEqual(waiting.turn);
    // A fresh press works, and only once.
    const fresh = { ...first, extra: true };
    for (const x of [t, back]) {
      expect(send(x, fresh)).toEqual(ok);
      expect(x.events.filter((e) => e.type === 'roll')).toHaveLength(2);
      expect(send(x, fresh).ok).toBe(false);
    }
  });

  it('is the same for the host, who rolls for somebody who is gone', () => {
    const t = before();
    const first = { type: 'rollFor', turnId: t.pub.turn!.turnId, extra: false };
    const { mover } = t;
    t.m.setPlayerConnected(mover, false, t.m.clock);
    expect(host(t, { ...first, extra: true })).toEqual(no('stale'));
    expect(host(t, first)).toEqual(ok);
    t.show();
    expect(host(t, first)).toEqual(no('stale'));
    expect(host(t, { type: 'rollFor', turnId: first.turnId })).toEqual(no('stale'));
    expect(t.events.filter((e) => e.type === 'roll')).toHaveLength(1);
    expect(host(t, { ...first, extra: true })).toEqual(ok);
    expect(t.events.filter((e) => e.type === 'roll')).toHaveLength(2);
  });

  it('works the other way round too: an extra roll can’t be asked for early', () => {
    const t = before();
    expect(send(t, { type: 'roll', turnId: t.pub.turn!.turnId, extra: true })).toEqual(no('stale'));
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', turn: { roll: null } });
  });
});

/** Turn 40 is the last one. The pawn that moves then belongs to the second team. */
const LAST = moveAt(landOn('p25', { turn: 39 }).play.opening, 40).pawn;
const stand = (play: Play, pawn: number, at: SpaceId, trail: SpaceId[] = [at]) => {
  play.race.pawns[pawn] = at;
  play.race.trails[pawn] = [...trail];
};
const auction = inAuction('shop', { turn: 39, coins: [20, 20] });
/** The team that moves last bids 0 and has to miss its next shop, or pays 15 if there can't be one. */
function missing(change: (play: Play) => void): Table {
  const t = auction.with(change);
  const [first, second] = [0, 1];
  expect(t.bid(player(t, first), 1)).toEqual(ok);
  expect(t.bid(player(t, second), 0)).toEqual(ok);
  t.closeAuction();
  return t;
}
const pays = (t: Table) => coinsOf(t)[1];

/** Plays the last turn in every way there is: each number, road and lever, and each number of an extra roll. */
function everyWay(t: Table): TurnEvent[][] {
  const found: TurnEvent[][] = [];
  const go = (x: Table) => {
    x.show();
    const { phase, choice, turn } = x.pub;
    if (phase === 'awaitRoll')
      for (let face = 1; face <= 6; face++) {
        const next = spinning(x, 'roll').with((_, s) => {
          s.streams[turn!.again ? 'extraRoll' : 'dice'] = { value: valueFor(face, 6), draws: 0 };
          s.streams.backwards = { value: face * 7919, draws: 0 };
          // A Tripwire replaces the die.
          if (x.play.inv.tripped[turn!.pawn]) s.streams.movementEffects = { value: valueFor(face, 6), draws: 0 };
        });
        next.roll();
        go(next);
      }
    else if (phase === 'choice' && (choice!.kind === 'route' || choice!.kind === 'lever'))
      for (const option of x.m.privateState(choice!.playerId)!.choice!.options) {
        const next = x.with(() => {});
        next.answer(option);
        go(next);
      }
    else if (phase === 'choice' && choice!.kind === 'shop') {
      x.answer('leave');
      go(x);
    } else if (phase === 'choice' && ['wager', 'game', 'star'].includes(choice!.kind)) {
      x.step();
      go(x);
    } else found.push(x.events);
  };
  while (t.pub.phase !== 'awaitRoll' || t.pub.turn!.turnId !== 40) t.step();
  go(t);
  return found;
}
const shops = (events: TurnEvent[]) => events.filter((e) => e.type === 'shop').length;

describe('finding 2: whether the team can still get to a shop', () => {
  it('counts an extra roll only after a landing on Lucky', () => {
    const t = missing((play) => {
      stand(play, LAST, 'p20');
      play.inv.bonus[LAST] = -4;
    });
    expect(pays(t)).toBe(5);
    expect(t.play.inv.missShop).toEqual([false, false]);
    const ways = everyWay(t);
    expect(ways.length).toBeGreaterThanOrEqual(6);
    expect(ways.map(shops).every((n) => n === 0)).toBe(true);
  });

  it('counts the extra roll after a walk backwards', () => {
    const t = missing((play) => {
      stand(play, LAST, 'b');
      play.race.board.bridgeReversed = true;
      play.inv.backwards[LAST] = true;
    });
    expect(pays(t)).toBe(20);
    expect(t.play.inv.missShop[teamsOf(t)[1]]).toBe(true);
    // Without the penalty that walk does pass the shop.
    const free = t.with((play) => play.inv.missShop.fill(false));
    expect(everyWay(free).some((events) => shops(events) > 0)).toBe(true);
    // Without an extra roll to come it doesn't.
    expect(pays(missing((play) => (stand(play, LAST, 't4', ['p49', 't4']), void (play.inv.backwards[LAST] = true))))).toBe(5);
  });
});

it.each(['p20', 'b'] as const)('settles the same for a change of shop prices on the wheels: %s', (at) => {
  // The team that lands on Lucky on turn 38 has the last turn too, and the rival in between can change nothing.
  const base = landOn('p20', { turn: 38, change: (play) => {
    play.race.board.effects = [];
    play.race.board.bridgeReversed = at === 'b';
    stand(play, moveAt(play.opening, 39).pawn, 'p39');
    stand(play, LAST, at);
    if (at === 'b') play.inv.backwards[LAST] = true;
    else play.inv.bonus[LAST] = -4;
  } });
  expect(base.pub.turn!.team).toBe(LAST >> 1);
  expect([whyNot(base.play, 'lucky', 'shop'), whyNot(base.play, 'unlucky', 'shop')]).toEqual(at === 'b' ? [null, null] : ['noShop', 'noShop']);
});

it('counts the steps that a rival’s next roll already owes the pawn', () => {
  const t = landOn('p25', { turn: 38 });
  const [next, own] = [39, 40].map((turn) => moveAt(t.play.opening, turn).pawn);
  const reach = (at: SpaceId, owed: boolean, bonus = 0) =>
    shopAhead(
      t.with((play) => {
        play.race.board.effects = [];
        stand(play, next, 'p39');
        stand(play, own, at);
        play.inv.bonus[next] = bonus;
        if (owed) play.inv.drains[next] = own;
      }).play,
      own >> 1,
    );
  const only = SPACES.filter((at) => reach(at, true) && !reach(at, false));
  expect(only.length).toBeGreaterThan(0);
  // A roll that is one step at the most has none to give.
  for (const at of only) expect(reach(at, true, -9)).toBe(false);
});

/** The west Event of turn 39. Nobody carries anything, and nothing else runs. */
const landed = landOn('p19', { turn: 39 }).with((play) => void (play.race.board.effects = []));
/** The same, where the wheel of Events first stops on this one. */
function drawn(event: LastingEvent, change: (play: Play) => void): Table {
  const list = eventsOf('west') as RegionEvent[];
  const i = list.indexOf(event);
  const { events } = nextDraws(auction, 'events', [i / list.length + 1e-9, (i + 1) / list.length - 1e-9]).m.checkpoint().streams;
  return landOn('p19', { turn: 39, change }, (s) => void (s.streams.events = { ...events }));
}
const got = (t: Table) => t.events.find((e) => e.type === 'region');

describe('finding 3: whether an Event can still matter', () => {
  it('goes by the bridge as it stands when nobody can turn it any more', () => {
    const t = drawn('trap', (play) => {
      stand(play, LAST, 'p80');
      play.race.board.bridgeReversed = true;
      play.inv.slowed[LAST] = true;
    });
    expect(got(t)).toMatchObject({ spun: 'trap', got: null });
    expect(t.pub.board!.effects).toEqual([]);
  });

  it('keeps an Event that only an extra roll after a walk backwards can reach', () => {
    const t = drawn('trap', (play) => {
      stand(play, LAST, 'b');
      play.race.board.bridgeReversed = true;
      play.inv.backwards[LAST] = true;
    });
    expect(got(t)).toMatchObject({ spun: 'trap', got: 'trap' });
    expect(everyWay(t).some((events) => events.some((e) => e.type === 'charge' && e.kind === 'trap'))).toBe(true);
  });
});

it('agrees with every way that the last turn can go, with everything that can wait for a roll', () => {
  let x = 11;
  const int = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const met = { shop: [0, 0], event: [0, 0] };
  const near: SpaceId[] = ['p19', 'p20', 'b', 'p21', 'p22', 'p23', 'B', 'c', 'p78', 'p79', 'p80', 'p57', 'p58', 'G', 'p54', 'p44', 'p42', 'p17', 'p61', 'p60'];
  for (let n = 0; n < 120; n++) {
    const at = int(3) ? near[int(near.length)] : SPACES[int(SPACES.length)];
    const backwards = !int(4);
    const [bonus, tripped, slowed, drain, reversed, quarter] = [[0, 0, -4, -2, 2, 3][int(6)], !int(6), !int(4), !int(6), !int(2), int(4)];
    const change = (play: Play) => {
      Object.assign(play.race.board, { bridgeReversed: reversed, quarter });
      // A path of its own, as long as any roll, or none.
      const trail = [at];
      while (backwards && trail.length < 13) {
        const from = SPACES.filter((s) => exitsFrom(play.race.board, s).includes(trail[0]));
        if (!from.length) break;
        trail.unshift(from[int(from.length)]);
      }
      stand(play, LAST, at, trail);
      play.inv.backwards[LAST] = backwards;
      play.inv.bonus[LAST] = bonus;
      play.inv.tripped[LAST] = tripped;
      play.inv.slowed[LAST] = slowed;
      play.inv.drains[LAST] = drain ? LAST ^ 2 : null;
    };
    const label = JSON.stringify({ n, at, backwards, bonus, tripped, slowed, drain, reversed, quarter });
    const t = missing(change);
    const free = t.with((play) => play.inv.missShop.fill(false));
    const passes = everyWay(free).some((events) => shops(events) > 0);
    expect(pays(t) === 20, `shop ${label}`).toBe(passes);
    met.shop[Number(passes)]++;

    const kind = (['market', 'lucky', 'trap', 'toll'] as const)[int(4)];
    const y = landed.with((play) => (change(play), void (play.race.board.effects = [])));
    const { team, turnId } = y.pub.turn!;
    const said = eventMatters(y.play, kind);
    const ran = y.with((play) => void (play.race.board.effects = withEffect([], { kind, team, until: turnId + EVENTS[kind].rounds * 2 })));
    const uses = everyWay(ran).some((events) =>
      events.some((e) => (e.type === 'charge' && e.kind === kind) || (kind === 'market' && e.type === 'shop' && e.shop === 'market') || (kind === 'lucky' && e.type === 'land' && LUCKY_STRETCH.includes(e.space))),
    );
    expect(said, `${kind} ${label}`).toBe(uses);
    met.event[Number(uses)]++;
  }
  expect(Math.min(...met.shop, ...met.event)).toBeGreaterThan(8);
}, 60_000);
