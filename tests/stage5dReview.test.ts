import { afterEach, describe, expect, it, vi } from 'vitest';
import { capMatters } from '../src/engine/auction';
import { exchangeWorks } from '../src/engine/chance';
import { MatchEngine } from '../src/engine/match';
import { stepsFrom } from '../src/engine/foundation/reach';
import { moveAt } from '../src/engine/foundation/schedule';
import { stepsFor } from '../src/engine/powers';
import { possibleTricks } from '../src/engine/trickster';
import { shopAhead } from '../src/engine/worth';
import { kindOf, SPACES, type BoardState, type SpaceId } from '../src/shared/board';
import type { Penalty } from '../src/shared/boss';
import { cellAt, type Reel, type ReelName } from '../src/shared/chance';
import { ITEM, ITEMS } from '../src/shared/items';
import { coinsOf, inAuction, landOn, nextDraws, type Place, player, QUIET, starsOf, teamsOf } from './newSpaces';
import { anything, oftenAgain, Table } from './table';

/** See tests/quiet.ts. */
const quiet = vi.hoisted(() => ({ on: false }));
vi.mock('../src/engine/upsets', async (real) => (await import('./quiet')).quietly(quiet, await real()));
afterEach(() => void (quiet.on = false));

/** From the independent review of PR 18, at commit 10df200: its own cases first, and then the ones next to them. */

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
const REELS: ReelName[] = ['from', 'exchange', 'to'];
/** A game of Chance that has come to this reel, just as it begins to run. */
function atReel(name: ReelName): Table {
  const t = landOn('p25', { players: 6, coins: [20, 20, 20] });
  if (name !== 'from') t.stop();
  if (name === 'to') {
    t.stop();
    t.answer(t.me(t.pub.choice!.playerId).choice!.options[0]);
  }
  t.show();
  expect(reelOf(t).name).toBe(name);
  return t;
}
const reelOf = (t: Table): Reel => t.play.chance!.reel!;
const reelId = (t: Table) => t.me(t.pub.choice!.playerId).choice!.id;
let presses = 0;
/** A press that was made at `at` for the reel called `id`, and reaches the server at `arrives`. */
const press = (t: Table, id: string, at: number, arrives: number) =>
  t.m.playerCommand(t.pub.choice!.playerId, { commandId: `review/${++presses}`, command: { type: 'stopReel', reelId: id, at } }, arrives);
const pause = (t: Table, from: number, to: number) => {
  t.m.tick(from);
  t.host({ type: 'pause' });
  t.m.tick(to);
  t.host({ type: 'resume' });
};

describe('finding 1: a press across a pause', () => {
  it.each(REELS)('never stops the %s reel on an entry that was not showing', (name) => {
    const t = atReel(name);
    const start = t.m.clock;
    const id = reelId(t);
    const before = t.play.chance!.deal;
    pause(t, start + 260, start + 660);
    expect(press(t, id, start + 220, start + 700)).toEqual(no('press_late'));
    expect(t.play.chance!.deal).toEqual(before);
    // The reel still runs, and the next press counts for what shows then.
    const reel = reelOf(t);
    const shown = reel.cells[cellAt(reel, start + 900)];
    expect(press(t, reelId(t), start + 900, start + 950)).toEqual(ok);
    expect(t.events.filter((e) => e.type === 'reel').at(-1)).toMatchObject({ reel: name, deal: { [name]: shown } });
  });

  it('refuses a press by somebody who has not heard of the pause yet, even after it is over', () => {
    const t = atReel('from');
    const start = t.m.clock;
    const id = reelId(t);
    const seen = reelOf(t);
    pause(t, start + 260, start + 460);
    // Their screen ran on through the pause, so it is ahead of the reel.
    expect(seen.cells[cellAt(seen, start + 500)]).not.toBe(seen.cells[cellAt(reelOf(t), start + 500)]);
    expect(press(t, id, start + 500, start + 520)).toEqual(no('press_late'));
  });

  it('holds after several pauses, for a lost connection and for a press from before a crash', () => {
    const t = atReel('from');
    const start = t.m.clock;
    const ids = [reelId(t)];
    for (const from of [100, 300, 500]) {
      pause(t, start + from, start + from + 100);
      ids.push(reelId(t));
    }
    expect(new Set(ids).size).toBe(4);
    for (const id of ids.slice(0, 3)) expect(press(t, id, start + 590, start + 650)).toEqual(no('press_late'));
    const mover = t.pub.choice!.playerId;
    const back = new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(t.m.checkpoint())) }));
    const { clock } = back.m;
    back.m.apply({ kind: 'recovered', now: clock });
    back.m.setHostConnected(true, clock + 300);
    for (const p of back.pub.players) back.m.setPlayerConnected(p.id, true, clock + 300);
    back.host({ type: 'resume' });
    expect(press(back, ids[3], clock - 10, clock + 320)).toEqual(no('press_late'));
    expect(press(back, ids[3], clock + 310, clock + 330)).toEqual(no('press_late'));
    expect(press(back, reelId(back), clock + 340, clock + 350)).toEqual(ok);
    // Losing the connection stops nothing, so the reel is still the one they saw.
    const reel = reelOf(t);
    t.m.setPlayerConnected(mover, false, start + 700);
    t.m.setPlayerConnected(mover, true, start + 900);
    expect(press(t, ids[3], start + 690, start + 950)).toEqual(ok);
    expect(t.play.chance!.deal.from).toBe(reel.cells[cellAt(reel, start + 690)]);
  });

  it('gives what the phone showed or nothing, whatever the pauses, delays and clocks are like', () => {
    let x = 7;
    const pick = (low: number, high: number) => low + ((x = (x * 1103515245 + 12345) & 0x7fffffff) % 9973 % (high - low + 1));
    const met: Record<string, number> = {};
    const bases = REELS.map(atReel);
    for (let n = 0; n < 1500; n++) {
      const t = bases[n % 3].with(() => {});
      const name = REELS[n % 3];
      const start = t.m.clock;
      const view = () => ({ id: reelId(t), reel: reelOf(t), paused: t.pub.paused });
      const heard = [{ at: start, ...view() }];
      const [pressed, clockOff] = [start + pick(1, 3000), pick(-150, 150)];
      const arrives = pressed + pick(0, 1200);
      // The host pauses and goes on up to three times. The phone hears of each a little later, in order.
      for (let at = start + pick(1, 900), k = pick(0, 6); k > 0 && at < arrives; k--, at += pick(20, 900)) {
        t.m.tick(at);
        t.host({ type: t.pub.paused ? 'resume' : 'pause' });
        heard.push({ at: Math.max(heard.at(-1)!.at, at + pick(10, 400)), ...view() });
      }
      const seen = heard.filter((v) => v.at <= pressed).at(-1)!;
      if (seen.paused) continue;
      const at = pressed + clockOff;
      const result = press(t, seen.id, at, arrives);
      const got = result.ok ? 'ok' : (result.error ?? '');
      met[got] = (met[got] ?? 0) + 1;
      const last = t.events.filter((e) => e.type === 'reel').at(-1);
      if (result.ok) expect(last).toMatchObject({ reel: name, deal: { [name]: seen.reel.cells[cellAt(seen.reel, at)] } });
      else {
        expect(reelOf(t).name).toBe(name);
        if (t.pub.paused) t.host({ type: 'resume' });
        expect(press(t, reelId(t), t.m.clock, t.m.clock + 50)).toEqual(ok);
      }
    }
    expect(Object.keys(met).sort()).toEqual(['invalid_press', 'ok', 'paused', 'press_late'].filter((k) => met[k]).sort());
    for (const k of ['ok', 'paused', 'press_late']) expect(met[k]).toBeGreaterThan(50);
  });
});

describe('finding 2: a reel that nobody stops', () => {
  it.each(REELS)('keeps its time through a crash, to within a second: %s', (name) => {
    for (const seconds of [2, 12, 600]) {
      const t = atReel(name);
      const start = t.m.clock;
      t.saved = [];
      for (let i = 1; i <= seconds * 10; i++) expect(t.m.tick(start + i * 100)).toBe(false);
      // Still without any deadline, and with one small save a second.
      expect(t.pub.endsAt).toBeNull();
      expect(t.saved.map((x) => x.input.kind)).toEqual(Array.from({ length: seconds }, () => 'tick'));
      const back = t.restarted();
      const [a, b] = [t.play.chance!, back.play.chance!];
      const lost = t.m.clock - a.reel!.startedAt - (back.m.clock - b.reel!.startedAt);
      expect(lost).toBeGreaterThanOrEqual(0);
      expect(lost).toBeLessThanOrEqual(1000);
      expect(b).toEqual({ ...a, reel: { ...a.reel, startedAt: b.reel!.startedAt } });
      expect(back.pub.choice!.playerId).toBe(t.pub.choice!.playerId);
      expect(back.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
    }
  });

  it('loses less than a second when the crash comes between two saves', () => {
    const t = atReel('exchange');
    const start = t.m.clock;
    for (let i = 1; i <= 129; i++) t.m.tick(start + i * 100);
    const back = t.restarted();
    expect(12_900 - (back.m.clock - reelOf(back).startedAt)).toBe(900);
  });

  it('saves no time in a pause, or while nothing runs', () => {
    const t = atReel('exchange');
    t.host({ type: 'pause' });
    const { version } = t.m;
    for (let i = 1; i <= 50; i++) t.m.tick(t.m.clock + 100);
    expect(t.m.version).toBe(version);
    t.host({ type: 'resume' });
    t.stop();
    t.show();
    expect(t.pub.choice!.kind).toBe('nominate');
    const named = t.m.version;
    for (let i = 1; i <= 50; i++) t.m.tick(t.m.clock + 100);
    expect(t.m.version).toBe(named);
  });
});

/** The rival bids 0 and gets this penalty, with only the last turn of the match left, which is its own. */
const LAST = moveAt(landOn('p25', { turn: 39 }).play.opening, 40).pawn;
type Change = NonNullable<Place['change']>;
/** Playing up to a turn takes a moment, so every auction on it starts from the same one. */
const auctions = new Map<number, Table>();
function punished(penalty: Penalty, change: Change = () => {}, { turn = 39, bags = {} }: Pick<Place, 'turn' | 'bags'> = {}, loser = 1) {
  if (!auctions.has(turn)) auctions.set(turn, inAuction('nothing', { turn, coins: [20, 20] }));
  const base = auctions.get(turn)!;
  const teams = teamsOf(base);
  const { pawn, team } = base.pub.turn!;
  const t = base.with((play) => {
    play.auction!.penalty = penalty;
    for (const [p, ids] of Object.entries(bags)) play.inv.bags[2 * teams[Number(p) >> 1] + (Number(p) & 1)] = ids.map((id) => ({ uid: ++play.inv.made, id, since: 1 }));
    change(play, { pawn, team, teams });
  });
  expect(t.bid(player(t, 1 - loser), 1)).toEqual(ok);
  t.closeAuction();
  return { t, coins: coinsOf(t)[loser] };
}
const stand = (play: Table['play'], pawn: number, at: SpaceId) => {
  play.race.pawns[pawn] = at;
  play.race.trails[pawn] = [at];
};

describe('finding 3: missing a shop that nobody could reach', () => {
  /** A roll of any number, and after a landing on Lucky one more (Stage 5E). */
  const reachesShop = (at: SpaceId, board: BoardState, n: number, again = true): boolean =>
    (n > 0 && stepsFrom(board, at, 0).some((x) => !!x.shop || x.boards.some((b) => reachesShop(x.to, b, n - 1, again)))) || (again && kindOf(at) === 'lucky' && n < 6 && reachesShop(at, board, 6, false));
  /** What is left of 20 coins: 20 if the next shop is shut, or 5 after the fine. */
  const left = (at: SpaceId, change: Change = () => {}, place: Parameters<typeof punished>[2] = {}) => {
    const { t, coins } = punished('shop', (play, about) => {
      for (const pawn of [2 * about.teams[1], 2 * about.teams[1] + 1]) stand(play, pawn, at);
      change(play, about);
    }, place);
    expect(t.play.inv.missShop[teamsOf(t)[1]]).toBe(coins === 20);
    return coins;
  };

  it('costs coins instead, exactly where one walk can’t pass a shop', () => {
    const { board } = landOn('p25').play.race;
    for (const at of SPACES) expect([at, left(at)]).toEqual([at, reachesShop(at, board, 6) ? 20 : 5]);
  });

  it('counts how the levers stand, unless somebody could still pull one', () => {
    // From p80 the East shop is three steps away, but not while the bridge runs the other way.
    const reversed: Change = (play) => void (play.race.board.bridgeReversed = true);
    expect([left('p80'), left('p80', reversed)]).toEqual([20, 5]);
    /** The team that lands loses. It moves once more, after a rival that stands here. */
    const after = (rival: SpaceId) =>
      punished('shop', (play, { pawn, teams }) => {
        play.race.board.bridgeReversed = true;
        stand(play, pawn ^ 1, 'p80');
        for (const p of [2 * teams[1], 2 * teams[1] + 1]) stand(play, p, rival);
      }, { turn: 38 }, 0).coins;
    // G is one step from the lever of the bridge.
    expect([after(QUIET), after('G')]).toEqual([5, 20]);
  });

  it('counts what waits for that roll: steps, a Tripwire, an earlier cap and going backwards', () => {
    quiet.on = true;
    // t4 is five steps away, and A eight.
    expect([left('t4'), left('A')]).toEqual([20, 5]);
    expect(left('A', (play) => void (play.inv.bonus[LAST] = 2))).toBe(20);
    expect(left('t4', (play) => void (play.inv.bonus[LAST] = -2))).toBe(5);
    expect(left('t4', (play) => void (play.inv.tripped[LAST] = true))).toBe(5);
    expect(left('t4', (play) => void (play.inv.slowed[LAST] = true))).toBe(5);
    expect(left('t4', (play) => void (play.inv.drains[LAST] = LAST ^ 2))).toBe(5);
    expect(left('t4', (play) => void (play.inv.backwards[LAST] = true))).toBe(5);
  });

  it('leaves the penalty alone while an item, a rival or a second turn could still bring a shop', () => {
    quiet.on = true;
    const [carries, rivals] = [{ 2: [ITEM.timeCapsule] }, { 0: [ITEM.stride] }];
    // Any item could be Double Dice, as far as the others know. Only the last pawn moves, so what rivals hold comes too late.
    expect([left('A', undefined, { bags: carries }), left('A', undefined, { bags: rivals })]).toEqual([20, 5]);
    expect(left('A', undefined, { turn: 37 })).toBe(20);
    // Two turns that can only end where nothing happens don’t bring one either.
    expect(left('p26', undefined, { turn: 37 })).toBe(5);
    expect(left('p26', undefined, { turn: 31 })).toBe(20);
  });

  it('never says too early that no shop can come: nobody who paid instead ever passes one', () => {
    oftenAgain();
    let [early, visits] = [0, 0];
    for (let seed = 1; seed <= 60; seed++) {
      let x = seed * 7919;
      const pick = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) % 9973) % n;
      const base = Table.open([4, 5, 6, 7][seed % 4], { rounds: 2 + (seed % 3), seed });
      const t = base.with((play) => {
        play.race.pawns.forEach((_, p) => stand(play, p, SPACES[pick(SPACES.length)]));
        play.race.board.bridgeReversed = !pick(2);
        play.inv.tripped = play.inv.tripped.map(() => !pick(4));
        play.inv.backwards = play.inv.backwards.map(() => !pick(8));
        if (!pick(3)) play.inv.bags[pick(play.inv.bags.length)] = [{ uid: ++play.inv.made, id: pick(ITEMS.length), since: 1 }];
      });
      const over = new Map<number, number>();
      anything(t, seed, ({ pub, play }) => {
        if (!pub.turn) return;
        const { turnId, team, events } = pub.turn;
        if (events.some((e) => e.type === 'shop')) {
          visits++;
          expect(over.get(team) ?? turnId).toBe(turnId);
        }
        if (pub.phase !== 'handoff') return;
        for (const about of pub.order) if (!over.has(about) && !shopAhead(play, about)) over.set(about, turnId);
      });
      early += [...over.values()].filter((turn) => turn < (2 + (seed % 3)) * t.pub.order.length).length;
    }
    expect([early > 60, visits > 60]).toEqual([true, true]);
  });
});

describe('finding 4: capping a roll that is short already', () => {
  const slow = (change: Change = () => {}, place: Parameters<typeof punished>[2] = {}) => {
    const { t, coins } = punished('rolls', change, place);
    return { coins, slowed: t.play.inv.slowed.flatMap((on, p) => (on ? [p] : [])) };
  };
  it('costs coins instead if a Tripwire caps the only roll left, whatever is added to it', () => {
    expect(slow()).toEqual({ coins: 20, slowed: [LAST] });
    for (const bonus of [-2, 0, 7]) expect(slow((play) => ((play.inv.tripped[LAST] = true), void (play.inv.bonus[LAST] = bonus)))).toEqual({ coins: 5, slowed: [] });
    expect(slow((play) => void (play.inv.tripped[LAST] = true), { bags: { 2: [ITEM.stride] } })).toEqual({ coins: 5, slowed: [] });
  });

  it('still caps the one pawn that can lose something, and only that one', () => {
    const both = { turn: 37 };
    expect(slow(undefined, both).slowed).toEqual([LAST & ~1, LAST | 1]);
    expect(slow((play) => void (play.inv.tripped[LAST] = true), both)).toEqual({ coins: 20, slowed: [LAST ^ 1] });
    expect(slow((play) => void (play.inv.slowed[LAST ^ 1] = true), both).coins).toBe(20);
    expect(slow((play) => ((play.inv.tripped[LAST] = true), void (play.inv.slowed[LAST ^ 1] = true)), both).coins).toBe(5);
  });

  it('counts what was taken off that roll, unless something could still add to it', () => {
    const minus = (n: number): Change => (play) => void (play.inv.bonus[LAST] = -n);
    expect([1, 2, 3, 4].map((n) => slow(minus(n)).coins)).toEqual([20, 20, 5, 5]);
    // The item could be Stride.
    expect(slow(minus(3), { bags: { 2: [ITEM.timeCapsule] } }).coins).toBe(20);
    // A turn of its own comes first, which could bring it one.
    expect(slow((play) => ((play.inv.bonus[LAST] = -3), void (play.inv.tripped[LAST ^ 1] = true)), { turn: 37 }).coins).toBe(20);
  });

  it('counts steps that go to somebody else only if the team keeps them', () => {
    const drained = (to: number, bonus: number): Change => (play) => ((play.inv.drains[LAST] = to), void (play.inv.bonus[LAST] = bonus));
    // A roll of 4 or less leaves one step either way once a rival has had its three.
    expect([slow(drained(LAST ^ 2, 0)).coins, slow(drained(LAST ^ 2, -2)).coins]).toEqual([20, 5]);
    expect(slow(drained(LAST ^ 1, -2)).coins).toBe(20);
  });

  it('never says too early that a cap is useless: it would change none of those rolls', () => {
    let useless = 0;
    for (let seed = 1; seed <= 60; seed++) {
      let x = seed * 104_729;
      const pick = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) % 9973) % n;
      const t = Table.open([4, 5, 6][seed % 3], { rounds: 3, seed }).with(({ race, inv }) => {
        race.pawns.forEach((_, p) => stand({ race } as Table['play'], p, SPACES[pick(SPACES.length)]));
        inv.bonus = inv.bonus.map(() => -pick(6));
        inv.tripped = inv.tripped.map(() => !pick(3));
      });
      const idle = new Map<number, number>();
      anything(t, seed, ({ pub, play }) => {
        if (!pub.turn) return;
        const { turnId, pawn, roll } = pub.turn;
        if (roll !== null && idle.has(pawn) && idle.get(pawn)! < turnId) {
          idle.delete(pawn);
          useless++;
          expect(stepsFor({ ...play.turn.dice, slowed: true })).toBe(stepsFor(play.turn.dice));
        }
        if (pub.phase !== 'handoff') return;
        pub.teams.flatMap((x) => x.pawns).forEach(({ id }) => {
          if (capMatters(play, id)) idle.delete(id);
          else if (!idle.has(id)) idle.set(id, turnId);
        });
      });
    }
    expect(useless).toBeGreaterThan(40);
  });
});

it('losing an item costs coins instead once nobody moves any more, and not before', () => {
  const bags = { 0: [ITEM.stride], 2: [ITEM.stride] };
  const last = punished('item', undefined, { turn: 40, bags }, 0);
  expect([last.coins, last.t.pub.teams.map((x) => x.pawns.reduce((n, p) => n + p.items, 0))]).toEqual([5, [1, 1]]);
  // A Shield could still stop the very last turn, so this item might matter.
  const before = punished('item', undefined, { turn: 39, bags }, 0);
  expect([before.coins, before.t.play.inv.bags.flat()]).toMatchObject([20, [{ id: ITEM.stride }]]);
});

describe('finding 5, settled by Q389 C: what secret items are never decides whether they can change hands', () => {
  const SECRET = [ITEM.timeCapsule, ITEM.stride, ITEM.shield, ITEM.relayBaton, ITEM.tripwire, ITEM.loyaltyCard];

  it('swaps a Time Capsule that nobody can use any more like any other item', () => {
    const t = landOn('p25', { turn: 39, coins: [0, 0], bags: { 0: [ITEM.timeCapsule] } });
    t.stop(teamsOf(t)[0]);
    t.stop(4);
    expect(t.events.filter((e) => e.type === 'exchange')).toEqual([]);
    expect(t.events.filter((e) => e.type === 'bags')).toMatchObject([{ whole: true, named: [] }]);
    expect(t.play.inv.bags[2 * teamsOf(t)[1]].concat(t.play.inv.bags[2 * teamsOf(t)[1] + 1])).toMatchObject([{ id: ITEM.timeCapsule }]);
  });

  /** All that the TV and everyone outside these teams receive. */
  const outside = (t: Table, teams: number[]) => JSON.stringify([t.pub, ...t.pub.players.filter((p) => !teams.includes(p.team!)).map((p) => t.me(p.id))]);
  const same = (views: string[]) => views.forEach((v) => expect(v).toBe(views[0]));

  // Six players make three teams, so there are 60 turns: one round, three and six before the end, and the last turns.
  it.each([4, 3, 2, 1, 0].flatMap((x) => [55, 57, 58, 59, 60].map((turn) => [x, turn])))('Chance, exchange %i on turn %i: the room sees the same whatever is in the bags', (exchange, turn) => {
    const base = landOn('p25', { players: 6, turn, coins: [0, 0, 5] });
    const teams = teamsOf(base).slice(0, 2);
    for (const holder of [0, 1])
      same(
        SECRET.map((id) => {
          const t = base.with(({ inv }) => void (inv.bags[2 * teams[holder]] = [{ uid: 900, id, since: 1 }, { uid: 901, id: SECRET[0], since: 1 }]));
          for (let k = 0, stops = [teams[0], exchange, teams[1]]; t.play.chance; k++) {
            if (t.pub.choice!.kind === 'nominate') t.answer(t.me(t.pub.choice!.playerId).choice!.options[0]);
            expect(t.stop(stops[k])).toEqual(ok);
          }
          return outside(t, teams);
        }),
      );
  });

  it.each([55, 58, 59, 60])('the Trickster on turn %i: the same, for the spin, the second spin and the swap', (turn) => {
    const stream = nextDraws(Table.open(4), 'trickster', [0.071, 0.149]).m.checkpoint().streams.trickster;
    same(
      SECRET.map((id) => {
        // Everyone else has a bag as well, so whoever is drawn shows whether the kind of item matters.
        const t = landOn('p76', { players: 6, turn, coins: [0, 0, 0], bags: { 2: [id], 3: [id], 4: [id], 5: [id] } }, (s) => void (s.streams.trickster = stream));
        expect(t.events.find((e) => e.type === 'trickster')).toMatchObject({ spun: 'bags' });
        return JSON.stringify(t.pub);
      }),
    );
  });

  it('goes by how many there are, the room for them and who still has a turn, for every item there is', () => {
    for (const turn of [55, 57, 58, 59, 60]) {
      const { play } = landOn('p25', { players: 6, turn });
      const [me, next, third] = teamsOf(landOn('p25', { players: 6, turn }));
      const { pawn } = moveAt(play.opening, turn);
      const answers = ITEMS.map(({ id }) => {
        const carry = (pawns: number[], n = 1) => (play.inv.bags = play.inv.bags.map((_, p) => (pawns.includes(p) ? Array.from({ length: n }, (_x, i) => ({ uid: 10 * p + i, id, since: 1 })) : [])));
        const all: boolean[] = [];
        for (const [from, to] of [[me, next], [next, me], [next, third], [third, next]])
          for (const pawns of [[], [2 * from], [2 * to], [2 * from, 2 * to]]) {
            carry(pawns);
            all.push(exchangeWorks(play, from, to, 3), exchangeWorks(play, from, to, 4));
          }
        carry([2 * me, 2 * next, 2 * next + 1], 3);
        all.push(exchangeWorks(play, me, next, 3));
        carry([pawn]);
        all.push(possibleTricks(play).includes('bags'));
        carry([2 * next]);
        all.push(possibleTricks(play).includes('bags'));
        return all;
      });
      same(answers.map((x) => JSON.stringify(x)));
    }
  });

  it('and what an auction can still take away gives nothing away either', () => {
    for (const penalty of ['shop', 'rolls', 'item'] as const)
      for (const turn of [37, 38, 39, 40])
        same(
          SECRET.map((id) => {
            const { t } = punished(penalty, (play) => ((play.inv.bonus[LAST] = -3), void play.race.pawns.forEach((_, p) => stand(play, p, 'A'))), { turn, bags: { 2: [id] } });
            return JSON.stringify(t.pub);
          }),
        );
  });
});

it('a Trickster swap onto the star during a Price Surge sells it once, for double, also across a restart', () => {
  const stream = nextDraws(Table.open(4), 'trickster', [0.001, 0.069]).m.checkpoint().streams.trickster;
  const t = landOn(
    'p76',
    {
      coins: [40, 20],
      star: 't5',
      next: 't7',
      change: (play, { teams }) => {
        play.surge = { until: 7 };
        for (const pawn of [2 * teams[1], 2 * teams[1] + 1]) play.race.pawns[pawn] = 't5';
      },
    },
    (s) => void (s.streams.trickster = stream),
  );
  expect(t.pub.choice).toMatchObject({ kind: 'star', price: 30 });
  const back = t.restarted();
  back.answer('buy');
  expect([coinsOf(back), starsOf(back)]).toEqual([[10, 20], [1, 0]]);
  expect(back.pub.star).toMatchObject({ price: 17, ordinary: 17 });
  expect(back.pub.surge).toBeNull();
});
