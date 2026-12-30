import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CasinoAnswer } from '../src/client/greybox/Casino';
import { EncounterAnswer } from '../src/client/greybox/Encounters';
import { duelsWon } from '../src/engine/foundation/awards';
import { coinStake, itemsAtStake, nextFormat, raiseLimit, shortlist, stakeMenu, starsAtStake } from '../src/engine/foundation/duels';
import { currentMove } from '../src/engine/play';
import { moveAt, pairOf, rolesOf } from '../src/engine/foundation/schedule';
import { stream } from '../src/engine/foundation/streams';
import { simulateDuel, simulateSolo } from '../src/engine/simulatedContests';
import { LEVERS, type SpaceId } from '../src/shared/board';
import { CASINO_RULES } from '../src/shared/casino';
import { isEncounterStep, type Contest, type StakeKind } from '../src/shared/encounters';
import { ITEM } from '../src/shared/items';
import type { TurnEvent } from '../src/shared/turnEvents';
import { answersTo, ROSTERS, setUp, Table } from './table';

// The frozen Round 39 study. Only tests load it; the game never does.
const require = createRequire(import.meta.url);
const { Encounters } = require('../docs/round-39/encounters.cjs');
const { categories } = require('../docs/round-39/competition.cjs');

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });

/** A generator of test numbers in [0, 1) that has nothing to do with the game's own. */
const numbers = (seed: number) => {
  let x = seed;
  return () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x80000000;
};

// ---------- the pure rules, next to the study ----------

describe('Duels are drawn up as in the Round 39 study', () => {
  /** The study's own Duel with everything around it taken away, so only its rules are left. */
  const studied = (at: { coins: number[]; stars: number[]; members: number[][]; team: number; round: number; rounds: number; price: number; packs: unknown[][]; levers: string[]; dice: boolean; deck: boolean[]; seed: number }, policy: () => number, choice: object = {}) => {
    const { coins, stars, members, team, round, rounds, price, packs, levers, dice, deck, seed } = at;
    const self = Object.create(Encounters.prototype);
    const settled: unknown[] = [];
    Object.assign(self, {
      team, pawn: 2 * team, turn: 1, round, price, scores: [...stars], ids: members.map((_, i) => i), deck: [...deck],
      // Just enough of a schedule for the study to name two players. Who they are is compared in foundation.test.ts.
      plan: { role: () => ({ pawn: 0, player: 1 }), moves: members.map(() => [{ turn: 1 }]), turns: [{ round: 1, team, player: 1 }], teams: members.map(() => ({ controllers: [] })) },
      book: { cash: [...coins], members }, inv: { rounds, defend: () => false }, packs, borrow: new Map(),
      draw: { format: numbers(seed), shortlist: numbers(seed + 1), stakes: numbers(seed + 2), policy, duel: () => 0, ticket: () => 0 },
      player: members[team][0],
      forecast: () => null, market: () => null, awardBounty: () => null, credit: () => null,
      levers: () => levers, dicePair: () => (dice ? [0, 1] : null), swap() {}, lever() {}, steal() {},
      transfer: (...x: unknown[]) => void settled.push(x),
    });
    return self.duel({ win: true, ...choice });
  };

  it('formats, rivals, stakes and amounts agree in 4,000 made-up situations', () => {
    const next = numbers(99);
    const int = (n: number) => Math.floor(next() * n);
    const met = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      const teams = 2 + int(4);
      // Sometimes with a team of one.
      const members = Array.from({ length: teams }, (_, t) => (t === teams - 1 && int(2) ? [2 * t + 1] : [2 * t + 1, 2 * t + 2]));
      const [coins, stars] = [members.map(() => int(4) === 0 ? int(5) - int(11) : int(30)), members.map(() => int(3))];
      const rounds = 6 + int(30);
      const packs = members.flatMap(() => [int(2) ? [1] : [], int(2) ? [1] : []]);
      const at = { coins, stars, members, team: int(teams), round: 1 + int(rounds), rounds, price: 15 + 2 * int(12), packs, levers: int(4) ? ['bridge'] : [], dice: int(3) > 0, deck: [[], [false], [true]][int(3)], seed: 1 + int(100000) };

      const teamDraw = nextFormat([...at.deck], numbers(at.seed));
      const mine = shortlist({ coins, stars }, members, at.team, teamDraw, numbers(at.seed + 1));
      const theirs = studied(at, () => 0);
      expect(teamDraw).toBe(theirs.teamDraw);
      expect(mine.rivals).toEqual(theirs.options.map((o: any) => ({ team: o.rival, paired: o.paired, seat: o.representative })));
      met.add(teamDraw ? 'team' : 'individual');
      if (mine.rivals.some((r) => r.paired)) met.add('paired');

      for (const { team: rival } of mine.rivals) {
        const poorest = Math.min(coins[at.team], coins[rival]);
        const possible: StakeKind[] = ['swap', 'ticket', ...(at.levers.length ? (['lever'] as const) : []), ...(at.dice ? (['dice'] as const) : [])];
        if (itemsAtStake(at.round, rounds) && [at.team, rival].every((t) => packs[2 * t].length || packs[2 * t + 1].length)) possible.push('item');
        if (starsAtStake(at.round, rounds) && stars[at.team] && stars[rival]) possible.push('star');
        const draw = numbers(at.seed + 2);
        const menu = stakeMenu({ safe: mine.safe, poorest, round: at.round, rounds, possible }, draw);
        menu.forEach((k) => met.add(k));
        // The study's policy picks the stake with its first number: here each one in turn, and then no raise.
        const each = menu.map((_, k) => {
          let n = 0;
          return studied(at, () => (n++ ? 0.99 : (k + 0.5) / menu.length), { rival, spin: false });
        });
        expect(each.map((x) => x.stake)).toEqual(menu);
        if (!menu.includes('coins')) continue;
        const amount = coinStake(at.price, poorest, draw);
        expect(each[menu.indexOf('coins')].amount).toBe(amount);
        // Asking for a raise at all is up to its policy; the limit isn't.
        const raised = studied(at, () => 0, { rival, spin: false, stake: 'coins' });
        expect(raised.raise?.ask ?? null).toBe(raiseLimit(at.price, poorest) > amount ? raiseLimit(at.price, poorest) : null);
      }
    }
    expect([...met].sort()).toEqual(['coins', 'dice', 'individual', 'item', 'lever', 'paired', 'star', 'swap', 'team', 'ticket']);
  });

  it('one of each format in every pair, in either order', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const deck: boolean[] = [];
      const draw = numbers(seed);
      for (let pair = 0; pair < 5; pair++) {
        const two = [nextFormat(deck, draw), nextFormat(deck, draw)];
        expect([...two].sort()).toEqual([false, true]);
        orders.add(two.join());
      }
    }
    expect(orders.size).toBe(2);
  });

  it('whoever is ahead is twice as likely, and nobody comes twice', () => {
    // The challenger has 10 coins. One rival is ahead by stars, one by coins, one is behind.
    const at = { coins: [10, 5, 11, 9], stars: [0, 1, 0, 0] };
    const members = [[1, 2], [3, 4], [5, 6], [7, 8]];
    const draw = numbers(5);
    const first = [0, 0, 0, 0];
    for (let i = 0; i < 20_000; i++) {
      const { rivals } = shortlist(at, members, 0, false, draw);
      expect(new Set(rivals.map((r) => r.team)).size).toBe(3);
      first[rivals[0].team]++;
    }
    expect(first[0]).toBe(0);
    for (const [team, share] of [[1, 0.4], [2, 0.4], [3, 0.2]]) expect(first[team] / 20_000).toBeCloseTo(share, 1);
  });

  it('protects teams below 5 coins, except whoever leads, and falls back on the richest', () => {
    const members = [[1, 2], [3, 4], [5, 6], [7]];
    const list = (coins: number[], stars: number[]) => {
      const { rivals, safe } = shortlist({ coins, stars }, members, 0, false, numbers(3));
      return [rivals.map((r) => r.team).sort(), safe];
    };
    expect(list([20, 4, 5, 6], [0, 0, 0, 0])).toEqual([[2, 3], false]);
    // A leader with nothing can be challenged.
    expect(list([20, 0, 5, 6], [0, 1, 0, 0])).toEqual([[1, 2, 3], false]);
    // So can teams that share the lead.
    expect(list([2, 4, 4, 3], [0, 0, 0, 0])).toEqual([[1, 2], false]);
    expect(list([20, 4, 3, -5], [0, 0, 0, 0])).toEqual([[1], true]);
    expect(list([20, -7, -3, -5], [0, 0, 0, 0])).toEqual([[2], true]);
  });

  it('coins never bring more debt than ten, and a raise is never more than both have', () => {
    for (let price = 15; price <= 61; price += 2)
      for (let poorest = -10; poorest <= 80; poorest++)
        for (const u of [0, 0.5, 0.999]) {
          if (poorest === -10) continue;
          const stake = coinStake(price, poorest, () => u);
          expect(stake).toBeGreaterThan(0);
          expect(stake).toBeLessThanOrEqual(poorest < 5 ? 5 : Math.floor(price / 2));
          expect(poorest - stake).toBeGreaterThanOrEqual(poorest < 5 ? CASINO_RULES.debtFloor : 0);
          const limit = raiseLimit(price, poorest);
          if (limit > stake) expect(poorest - limit).toBeGreaterThanOrEqual(0);
        }
    expect([4, 0, -4, -5, -6, -9].map((poorest) => coinStake(15, poorest, () => 0))).toEqual([5, 5, 5, 5, 4, 1]);
  });
});

it('made-up results come out as often as they say, and never wander into each other’s numbers', () => {
  const streams = {};
  const share = (won: () => boolean) => Array.from({ length: 20_000 }, won).filter(Boolean).length / 20_000;
  expect(share(() => simulateDuel(1, streams))).toBeCloseTo(0.5, 1);
  expect(share(() => simulateSolo(false, 1, streams))).toBeCloseTo(0.6, 1);
  expect(share(() => simulateSolo(true, 1, streams))).toBeCloseTo(0.35, 1);
  expect(Object.keys(streams).sort()).toEqual(['duelContests', 'soloContests']);
});

// ---------- in a real match ----------

type Range = [low: number, high: number];
/** Moves a sequence to a place where its next numbers fall in these ranges. */
const rig = (t: Table, name: string, ...ranges: Range[]) =>
  t.with((_, s) => {
    for (let value = 0; ; value++) {
      const next = stream({ x: { value, draws: 0 } }, 'x', 0);
      if (ranges.every(([low, high]) => { const u = next(); return u >= low && u < high; })) return void (s.streams[name] = { value, draws: 0 });
    }
  });
const WIN: Range = [0, 0.35];
const LOSE: Range = [0.6, 1];
const cash = (t: Table) => t.play.ledger.cash;
const contest = (t: Table): Contest => t.play.contests.at(-1)!;
const types = (t: Table) => t.events.map((e) => e.type);
const last = <T extends TurnEvent['type']>(t: Table, type: T) => t.events.filter((e): e is Extract<TurnEvent, { type: T }> => e.type === type).at(-1)!;
const asked = (t: Table) => t.pub.choice?.kind ?? null;
/** Everyone at the table except these. */
const others = (t: Table, ...ids: string[]) => t.pub.players.map((p) => p.id).filter((id) => !ids.includes(id));

type Place = Partial<Parameters<typeof setUp>[0]> & {
  /** Two against two. */ paired?: boolean;
  /** Whether whoever lands wins. */ won?: boolean;
  /** By place in the turn order, whoever lands first: coins and stars. */ coins?: number[]; stars?: number[];
  bags?: Record<number, number[]>;
  change?: (play: Table['play']) => void;
};
/** The order of teams from the one that is about to move. */
const orderOf = (t: Table): number[] => {
  const { order } = t.play.opening;
  const at = order.indexOf(t.pub.turn!.team);
  return [...order.slice(at), ...order.slice(0, at)];
};
/** Without the Duels and Solo challenges on the way here, or what they paid. */
const afresh = (t: Table) =>
  t.with((play) => {
    play.contests = [];
    play.ledger.entries = play.ledger.entries.filter((e) => !/^((ticket\/)?duel|solo)\//.test(e.id));
  });
/** About to roll a 1 onto a Duel space. */
function beforeDuel({ paired = false, won = true, coins, stars, bags = {}, change = () => {}, ...place }: Place = {}): Table {
  const base = setUp({ at: 'p68', face: 1, star: 't7', cash: 20, ...place });
  const order = orderOf(base);
  const t = afresh(base)
    .with((play) => {
      play.formats = [paired];
      order.forEach((team, i) => {
        if (coins) play.ledger.cash[team] = coins[i];
        play.stars[team] = stars?.[i] ?? 0;
      });
    })
    .carrying(Object.fromEntries(Object.entries(bags).map(([p, ids]) => [2 * order[Number(p) >> 1] + (Number(p) & 1 ? otherOf(base, order[Number(p) >> 1]) : firstOf(base, order[Number(p) >> 1])), ids])))
    .with(change);
  return rig(rig(t, 'duelContests', won ? WIN : LOSE), 'duelStakes', [0.9, 1], [0.9, 1], [0.5, 0.6]);
}
/** 0 or 1: which of a team's pawns moves next, or now. In `bags`, pawn 0 of a team is that one. */
const firstOf = (t: Table, team: number) => rolesOf(t.play.opening, t.pub.turn!.turnId, team)[0].pawn & 1;
const otherOf = (t: Table, team: number) => 1 - firstOf(t, team);
const rolled = (t: Table): Table => {
  t.roll();
  if (asked(t) === 'walk') t.answer('walk');
  if (asked(t) === 'route') t.answer(answersTo(t).includes('p50') ? 'p50' : answersTo(t)[0]);
  return t;
};
const inDuel = (place: Place = {}) => rolled(beforeDuel(place));
/** The same, with this stake: nobody can play for coins, or it is picked from the menu. */
const SPECIAL: Record<string, Range> = { swap: [0, 0.24], ticket: [0.26, 0.49], lever: [0.51, 0.74], dice: [0.76, 1] };
const special = (kind: keyof typeof SPECIAL, place: Place = {}) => {
  const teams = Math.ceil((place.players ?? 4) / 2);
  return rolled(rig(beforeDuel({ coins: Array(teams).fill(-10), ...place }), 'duelStakes', SPECIAL[kind]));
};
/** Passes on raising it, whoever is asked. */
const settle = (t: Table): Table => {
  while (asked(t) === 'raise') t.answer('keep');
  return t;
};

describe('landing on a Duel space', () => {
  it.each<[string, SpaceId, SpaceId]>([['p55', 'p54', 'eastShop' as SpaceId], ['p69', 'p68', '' as SpaceId]])('%s always starts one, once, and the turn then ends as usual', (space, at) => {
    const t = beforeDuel({ at, change: (play) => void (play.inv.shelves.eastShop = []) });
    const before = moveAt(t.play.opening, t.pub.turn!.turnId + 1);
    settle(rolled(t));
    expect(last(t, 'land')).toMatchObject({ space, kind: 'duel', coins: 0 });
    expect(types(t).filter((x) => x === 'duel')).toHaveLength(1);
    expect(t.pub.phase).toBe('handoff');
    expect(t.play.encounter).toBeNull();
    expect(contest(t)).toMatchObject({ type: 'duel', settled: 'paid', turn: t.pub.turn!.turnId, simulated: true });
    t.step();
    // The rotation goes on exactly as it would have.
    expect(currentMove(t.play)).toEqual(before);
    expect(t.play.contests).toHaveLength(1);
  });

  it('only the end of a walk counts: passing over, or being put there, starts nothing', () => {
    const past = rolled(beforeDuel({ face: 2 }));
    expect([past.play.race.pawns[past.pub.turn!.pawn], past.play.contests.length]).toEqual(['p70', 0]);
    // A Portal to a teammate on the space. The walk goes on from there.
    const t = beforeDuel({ at: 'p44', face: 2, bags: { 0: [ITEM.portal] } }).with((play) => void (play.race.pawns[currentMove(play).pawn ^ 1] = 'p69'));
    expect(t.use(ITEM.portal, answersOf(t, ITEM.portal)[0])).toEqual(ok);
    expect(t.play.race.pawns[t.pub.turn!.pawn]).toBe('p69');
    expect(t.play.contests).toHaveLength(0);
    rolled(t);
    expect(t.play.contests).toHaveLength(0);
  });
  const answersOf = (t: Table, id: number) => {
    const uid = t.play.inv.bags[t.pub.turn!.pawn].find((c) => c.id === id)!.uid;
    return t.me(t.mover).usable.find((u) => u.uid === uid)!.targets;
  };

  it('a walk backwards or with extra steps can end there too', () => {
    const back = beforeDuel({ at: 'p70', face: 1, bags: { 0: [ITEM.reverseGear] }, change: (play) => void (play.race.trails[currentMove(play).pawn] = ['p68', 'p69', 'p70']) });
    expect(back.use(ITEM.reverseGear)).toEqual(ok);
    if (back.pub.phase === 'awaitRoll') rolled(back);
    expect([last(back, 'land').space, types(back).filter((x) => x === 'duel').length]).toEqual(['p69', 1]);
    const strider = beforeDuel({ at: 'f', face: 1, bags: { 0: [ITEM.stride] }, change: (play) => void (play.inv.shelves.eastShop = []) });
    expect(strider.use(ITEM.stride)).toEqual(ok);
    rolled(strider);
    expect(last(strider, 'land').space).toBe('p55');
    expect(strider.play.contests).toHaveLength(1);
  });

  it('happens on the very last turn too, and the match then ends', () => {
    const t = settle(inDuel({ round: 20, last: true }));
    expect(contest(t).settled).toBe('paid');
    t.step();
    expect(t.pub.phase).toBe('scheduledGame');
  });

  it('a pawn swapped onto a Duel space doesn’t start another one', () => {
    const t = special('swap', { won: true });
    expect(asked(t)).toBe('places');
    t.answer('swap');
    expect(t.play.race.pawns).toContain('p69');
    expect(types(t).filter((x) => x === 'duel')).toHaveLength(1);
    expect(t.pub.phase).toBe('handoff');
  });
});

describe('who plays in a real Duel', () => {
  it.each(ROSTERS)('individual, then team, then a new pair, wherever pawns land: %i players (trio: %s)', (players, trio) => {
    let t = setUp({ at: 'p68', face: 1, star: 't7', cash: 200, players, trio }).with((play) => void (play.formats = []));
    const formats: boolean[] = [];
    const speakers = new Set<string>();
    for (let i = 0; i < 24; i++) {
      // Every turn ends on the space, with everyone rich, so nothing else changes.
      t = t.with((play, s) => {
        play.race.pawns[currentMove(play).pawn] = 'p68';
        play.ledger.cash.fill(200);
        s.streams.dice = { value: base.dice, draws: 0 };
      });
      if (i % 2) t = t.restarted();
      const { opening } = t.play;
      const move = currentMove(t.play);
      const planned = t.play.formats.length ? t.play.formats.at(-1)! : null;
      rolled(t);
      const { rivals } = t.events.find((e) => e.type === 'duel')! as Extract<TurnEvent, { type: 'duel' }>;
      if (asked(t) === 'rival') t.answer(i % 3 ? 'spin' : `pick/${rivals.at(-1)!.team}`);
      if (asked(t) === 'stake') t.answer('stake/coins');
      settle(t);
      const { sides, format } = contest(t);
      const ids = t.play.seats;
      const [a, b] = sides;
      expect([a.team, a.players[0]]).toEqual([move.team, ids[move.seat - 1]]);
      const sizes = sides.map((x) => opening.teams[x.team].controllers.length);
      const paired = t.play.formats.length ? !t.play.formats.at(-1)! : (planned ?? formats.at(-1) === false);
      formats.push(paired);
      if (paired && Math.min(...sizes) > 1) {
        expect(format).toBe('team');
        for (const side of sides) expect(side.players).toEqual(pairOf(opening, move.turn, side.team).map((seat) => ids[seat - 1]));
      } else {
        expect(format).toBe('individual');
        expect([a.players.length, b.players.length]).toEqual([1, 1]);
        expect(t.pub.teams[b.team].members).toContain(b.players[0]);
      }
      expect(rivals).toContainEqual(b);
      speakers.add(b.players[0]);
      const next = move.turn + 1;
      t.step();
      if (t.pub.phase === 'scheduledGame') t.step();
      if (t.pub.phase === 'finished') break;
      expect(t.pub.turn!.turnId).toBe(next);
    }
    for (let i = 0; i + 1 < formats.length; i += 2) expect([formats[i], formats[i + 1]].sort()).toEqual([false, true]);
    // Sooner or later nearly everyone is challenged, including solos and all of a trio.
    expect(speakers.size).toBeGreaterThan(players / 2);
  }, 30_000);
  const base = { dice: 0 };
  // A sequence value that rolls a 1 first.
  for (; stream({ d: { value: base.dice, draws: 0 } }, 'd', 0)() >= 1 / 6; base.dice++);

  it('shows who would play for each rival before one is picked, and nothing about the stakes', () => {
    for (const paired of [false, true]) {
      const t = inDuel({ players: 9, trio: true, paired });
      expect(asked(t)).toBe('rival');
      const { choice } = t.pub;
      if (choice?.kind !== 'rival') throw new Error();
      expect(choice.rivals).toHaveLength(3);
      for (const r of choice.rivals) expect(r.players).toHaveLength(paired ? 2 : 1);
      expect(choice.contest).toMatchObject({ stake: null, raise: null, won: null, settled: null });
      const everything = JSON.stringify([t.pub, t.pub.players.map((p) => t.me(p.id))]);
      expect(everything).not.toContain('"stakes"');
      // Not drawn yet either, so nobody could work it out.
      expect(t.play.encounter!.stakes).toEqual([]);
    }
  });

  it('a spin only picks from the list, evenly, and never redraws it', () => {
    const t = inDuel({ players: 10 });
    const { rivals } = t.play.encounter!;
    const count: Record<number, number> = {};
    for (let i = 0; i < 300; i++) {
      const x = t.with((_, s) => void (s.streams.duelSpins = { value: i * 7919 + 13, draws: 0 }));
      const lists = x.m.checkpoint().streams.duelRivals;
      x.answer('spin');
      expect(x.m.checkpoint().streams.duelRivals).toEqual(lists);
      expect(last(x, 'rival')).toMatchObject({ how: 'spun', rivals });
      const { team } = contest(x).sides[1];
      count[team] = (count[team] ?? 0) + 1;
    }
    expect(Object.keys(count).map(Number).sort()).toEqual(rivals.map((r) => r.team).sort());
    for (const n of Object.values(count)) expect(n).toBeGreaterThan(65);
    // A team that isn't on the list, or its own, can't be picked.
    const own = t.pub.turn!.team;
    const left = t.pub.teams.findIndex((_, i) => i !== own && !rivals.some((r) => r.team === i));
    for (const option of [`pick/${left}`, `pick/${own}`, 'pick/9', 'pick/', 'stake/coins']) expect(t.say(t.mover, option)).toEqual(no('invalid_option'));
  });

  it('with two teams, or one rival left, nobody is asked', () => {
    const t = inDuel();
    expect(last(t, 'rival').how).toBe('only');
    const poor = inDuel({ players: 6, coins: [20, 4, 9] });
    expect(last(poor, 'rival')).toMatchObject({ how: 'only', rivals: [{ team: orderOf(poor)[2] }] });
  });

  it('the richest rival stands in when all are protected, and never for coins', () => {
    const t = inDuel({ players: 8, coins: [20, -3, 4, 1], change: (play) => void (play.contests = []) });
    expect(contest(t).sides[1].team).toBe(orderOf(t)[2]);
    expect(contest(t).stake!.kind).not.toBe('coins');
  });
});

describe('coins at stake, and one raise', () => {
  const speaker = (t: Table, side: number) => contest(t).sides[side].players[0];

  it.each([true, false])('the loser pays all of it, once (won: %s)', (won) => {
    const t = inDuel({ won, coins: [20, 12] });
    const [a, b] = orderOf(t);
    const amount = contest(t).stake!.amount;
    // A fifth to three tenths of 15.
    expect(amount).toBe(Math.round(15 * 0.25));
    settle(t);
    const change = won ? amount : -amount;
    expect([cash(t)[a], cash(t)[b]]).toEqual([20 + change, 12 - change]);
    expect(t.play.ledger.entries.filter((e) => e.reason === 'duel')).toEqual([expect.objectContaining({ id: `duel/${contest(t).id}`, amount, from: won ? b : a, to: won ? a : b })]);
    expect(types(t).slice(-3)).toEqual(['ready', 'outcome', 'coins']);
  });

  it('whoever landed is asked first, then the rival, and a teammate can’t press for them', () => {
    const t = inDuel({ paired: true, players: 8, coins: [20, 20, 20, 20] });
    t.answer('spin');
    for (const side of [0, 1]) {
      const by = speaker(t, side);
      expect(t.pub.choice).toMatchObject({ kind: 'raise', playerId: by });
      for (const id of others(t, by)) {
        expect(t.me(id).choice).toBeNull();
        expect(t.try(id, { type: 'answer', choiceId: t.me(by).choice!.id, option: 'keep' })).toEqual(no('not_your_choice'));
      }
      t.answer('keep');
    }
    expect(contest(t)).toMatchObject({ raise: null, settled: 'paid' });
  });

  it.each([[0, true], [0, false], [1, true], [1, false]])('side %i proposes, accepted: %s', (side, accepted) => {
    const t = inDuel({ coins: [20, 12] });
    const from = contest(t).stake!.amount;
    if (side) t.answer('keep');
    const by = speaker(t, side);
    // Both have to have it: 12 is the most, and a raise is more than there is already.
    expect(answersTo(t)).toEqual([...Array.from({ length: 12 - from }, (_, i) => `raise/${from + 1 + i}`), 'keep']);
    for (const bad of ['raise/13', `raise/${from}`, 'raise/0', 'raise/-5', 'raise/7.5', 'raise/', 'accept']) expect(t.say(by, bad)).toEqual(no('invalid_option'));
    t.answer('raise/11');
    expect(contest(t)).toMatchObject({ stake: { amount: from }, raise: { team: orderOf(t)[side], from, to: 11, accepted: null } });
    const reply = speaker(t, 1 - side);
    expect(t.pub.choice).toMatchObject({ kind: 'reply', playerId: reply });
    // Nobody can answer their own proposal.
    expect(t.try(by, { type: 'answer', choiceId: t.me(reply).choice!.id, option: 'accept' })).toEqual(no('not_your_choice'));
    t.answer(accepted ? 'accept' : 'keep');
    // One proposal in the whole Duel, whatever came of it.
    expect(asked(t)).toBeNull();
    const amount = accepted ? 11 : from;
    expect(contest(t)).toMatchObject({ stake: { amount }, raise: { accepted }, settled: 'paid' });
    expect(orderOf(t).map((team) => cash(t)[team])).toEqual([20 + amount, 12 - amount]);
  });

  it('nobody can raise more than the ordinary price, or anything on credit', () => {
    const rich = inDuel({ coins: [90, 90] });
    expect(answersTo(rich).at(-2)).toBe('raise/15');
    // A team below 5 plays for 5 whatever it has, and that is it.
    const poor = inDuel({ coins: [3, 20] });
    expect(contest(poor)).toMatchObject({ stake: { amount: 5 }, raise: null, settled: 'paid' });
  });
});

describe('debt and credit', () => {
  /** The next bet on credit: which game, and then whether it wins. Every risk loses above a half, and wins below a fifth. */
  const nextBet = (t: Table, wins: boolean) => rig(t, 'credit', [0, 1], wins ? [0, 0.19] : [0.51, 1]);
  /** Coins that a bet on credit brought or took, from the ledger. */
  const entries = (t: Table, team: number) => t.play.ledger.entries.filter((e) => ['credit', 'refund'].includes(e.reason)).map((e) => [e.reason, e.to === team ? e.amount : -e.amount]);

  it.each([[4, 5, -1], [0, 5, -5], [-2, 5, -7], [-6, 4, -10], [-9, 1, -10]])('a mover with %i coins loses %i and stands at %i', (before, stake, after) => {
    const t = inDuel({ won: false, coins: [before, 20] });
    const [a, b] = orderOf(t);
    expect(contest(t).stake).toEqual({ kind: 'coins', amount: stake });
    expect([cash(t)[a], cash(t)[b]]).toEqual([after, 20 + stake]);
    // Only a team that has just fallen into debt is offered a bet.
    expect(asked(t)).toBe(before >= 0 ? 'credit' : null);
    if (before >= 0) expect(t.pub.choice).toMatchObject({ kind: 'credit', later: true, most: 5, playerId: t.mover });
  });

  it('at ten below, or against someone there, it is never for coins', () => {
    for (const coins of [[-10, 20], [20, -10]]) {
      const t = inDuel({ coins, stars: [0, 1] });
      expect(contest(t).stake!.kind).not.toBe('coins');
    }
  });

  it('one bet for each time a team falls into debt, now or later, and paying it off starts again', () => {
    const t = inDuel({ won: false, coins: [4, 20] });
    const [a] = orderOf(t);
    const later = t.with(() => {});
    later.answer('later');
    expect(later.pub.phase).toBe('handoff');
    expect(later.play.ledger.creditUsed[a]).toBe(false);
    // It owes 1. Only getting back to zero makes room for another bet, in another debt.
    for (const [wins, option, left, used] of [[true, 'credit/1/1', 0, false], [true, 'credit/4/5', 19, false], [false, 'credit/1/1', -2, true], [false, 'credit/4/5', -6, true]] as const) {
      const now = nextBet(t, wins);
      now.answer(option);
      expect([cash(now)[a], now.play.ledger.creditUsed[a], now.pub.phase]).toEqual([left, used, 'handoff']);
      expect(entries(now, a)).toEqual([['credit', left + 1]]);
    }
  });

  it('a win that doesn’t pay the whole debt leaves no second bet', () => {
    const t = nextBet(inDuel({ won: false, coins: [0, 20] }), true);
    const [a] = orderOf(t);
    t.answer('credit/1/3');
    expect([cash(t)[a], t.play.ledger.creditUsed[a], asked(t), t.pub.phase]).toEqual([-2, true, null, 'handoff']);
  });

  it('a rival can fall into debt too, and only ever gets its own bet', () => {
    // The rival leads by a star, so its 3 coins don't protect it.
    const t = inDuel({ coins: [20, 3], stars: [0, 1], paired: true });
    const [a, b] = orderOf(t);
    expect([cash(t)[a], cash(t)[b]]).toEqual([25, -2]);
    const by = contest(t).sides[1].players[0];
    expect(t.pub.choice).toMatchObject({ kind: 'credit', playerId: by });
    const [mover] = contest(t).sides[0].players;
    expect(t.me(mover)).toMatchObject({ choice: null, actions: [] });
    // Nothing of the moving team's is in reach: no roll, no end of turn, no items.
    expect(t.me(by).actions).not.toEqual(expect.arrayContaining(['roll']));
    for (const type of ['roll', 'endTurn']) expect(t.try(by, { type, turnId: t.pub.turn!.turnId })).toMatchObject({ ok: false });
    const pawns = [...t.play.race.pawns];
    for (const [wins, left] of [[true, 3], [false, -7]] as const) {
      const now = nextBet(t, wins);
      now.answer('credit/1/5');
      expect([cash(now)[a], cash(now)[b], now.play.ledger.creditUsed[b]]).toEqual([25, left, !wins]);
      expect(now.play.race.pawns).toEqual(pawns);
      expect(now.pub).toMatchObject({ phase: 'handoff', turn: { activePlayerId: mover } });
    }
  });

  it.each<[string, number[]]>([['the next pawn’s', [2]], ['the other pawn’s', [3]], ['both', [2, 3]]])('off turn, a Safety Net from %s bag can cover that bet (Q380), and stays a secret until it does', (_, at) => {
    const t = inDuel({ coins: [20, 0], stars: [0, 1], bags: Object.fromEntries(at.map((p) => [p, [ITEM.safetyNet]])) });
    const [, b] = orderOf(t);
    const by = t.pub.choice!.playerId;
    // Pawn A's goes first if both have one.
    const pawn = t.play.inv.bags.findIndex((bag) => bag.length);
    const [{ uid }] = t.play.inv.bags[pawn];
    expect(cash(t)[b]).toBe(-5);
    // One coin can't bring anything back, so it can't use one up either.
    expect(answersTo(t).filter((o) => o.split('/').length === 4)).toEqual([1, 2, 4].flatMap((pays) => [2, 3, 4, 5].map((stake) => `credit/${pays}/${stake}/${uid}`)));
    // Only this team's phones know.
    const secret = new RegExp(`credit/\\d/\\d/${uid}|"item":${ITEM.safetyNet}\\b|Safety Net`);
    expect(JSON.stringify(t.pub)).not.toMatch(secret);
    for (const id of others(t, ...t.pub.teams[b].members)) expect(JSON.stringify(t.me(id))).not.toMatch(secret);

    for (const [pays, stake, back] of [[1, 5, 2], [2, 4, 2], [4, 3, 1], [1, 2, 1]]) {
      const lost = nextBet(t, false);
      expect(lost.say(by, `credit/${pays}/${stake}/${uid}`)).toEqual(ok);
      expect(last(lost, 'refund')).toEqual({ type: 'refund', team: b, coins: back, pawn });
      expect(entries(lost, b)).toEqual([['credit', -stake], ['refund', back]]);
      expect([cash(lost)[b], lost.play.ledger.creditUsed[b]]).toEqual([-5 - stake + back, true]);
      // That one is gone, and any other is still there.
      expect(lost.play.inv.bags.map((bag) => bag.length)).toEqual(t.play.inv.bags.map((bag, p) => bag.length - Number(p === pawn)));

      const won = nextBet(t, true);
      expect(won.say(by, `credit/${pays}/${stake}/${uid}`)).toEqual(ok);
      expect(entries(won, b)).toEqual([['credit', pays * stake]]);
      expect([cash(won)[b], won.play.ledger.creditUsed[b]]).toEqual([-5 + pays * stake, pays * stake < 5]);
      expect(won.play.inv.bags).toEqual(t.play.inv.bags);
      expect(JSON.stringify(won.pub)).not.toMatch(secret);
    }
    // Without it, the same loss goes down to the floor and keeps the net.
    const plain = nextBet(t, false);
    expect(plain.say(by, 'credit/1/5')).toEqual(ok);
    expect([cash(plain)[b], entries(plain, b), plain.play.inv.bags]).toEqual([-10, [['credit', -5]], t.play.inv.bags]);
    expect(t.say(by, `credit/1/1/${uid}`)).toEqual(no('invalid_option'));
    expect(t.say(by, 'credit/1/6')).toEqual(no('invalid_option'));
  });

  it('the phone names the pawn whose net would go, and what the chosen bet would get back', () => {
    const phone = (coins: number, bags: Record<number, number[]>, mine = false) => {
      const t = mine ? inDuel({ won: false, coins: [coins, 20], bags }) : inDuel({ coins: [20, coins], stars: [0, 1], bags });
      const me = t.me(t.pub.choice!.playerId);
      const html = renderToStaticMarkup(createElement(CasinoAnswer, { s: t.pub, me, choice: me.choice as Parameters<typeof CasinoAnswer>[0]['choice'], disabled: false, onAnswer: () => {} }));
      const first = t.play.inv.bags.findIndex((bag) => bag.some((c) => c.id === ITEM.safetyNet));
      return { html, letter: first & 1 ? 'B' : 'A' };
    };
    const letters = new Set<string>();
    for (const [bags, mine] of [[{ 2: [ITEM.safetyNet] }, false], [{ 3: [ITEM.safetyNet] }, false], [{ 2: [ITEM.safetyNet], 3: [ITEM.safetyNet] }, false], [{ 0: [ITEM.safetyNet] }, true]] as [Record<number, number[]>, boolean][]) {
      const { html, letter } = phone(0, bags, mine);
      expect(html).toContain(`Use pawn ${letter}’s Safety Net if this loses`);
      expect(html).toContain('You get 2 coins back');
      letters.add(letter);
    }
    expect([...letters].sort()).toEqual(['A', 'B']);
    expect(phone(0, {}).html).not.toContain('Safety Net');
  });

  it('on its own turn, still only the bag of the pawn that moves (Q380)', () => {
    const nets = (at: number) => answersTo(inDuel({ won: false, coins: [0, 20], bags: { [at]: [ITEM.safetyNet] } })).filter((o) => /^credit\/\d\/5\/\d+$/.test(o)).length;
    expect([nets(0) > 0, nets(1)]).toEqual([true, 0]);
  });

  it('winning pays a debt off, and closes it once the team is back at zero', () => {
    for (const [before, open] of [[-3, false], [-8, true]] as const) {
      const t = inDuel({ coins: [before, 20], change: (play) => void (play.ledger.creditUsed[currentMove(play).team] = true) });
      const [a] = orderOf(t);
      const won = contest(t).stake!.amount;
      expect([cash(t)[a], t.play.ledger.creditUsed[a]]).toEqual([before + won, open]);
    }
  });
});

describe('other stakes', () => {
  it('are only offered when both sides could use them (Q254)', () => {
    const offered = (place: Place) => Object.keys(SPECIAL).filter((k) => contest(special(k, place)).stake!.kind === k);
    expect(offered({})).toEqual(['swap', 'ticket', 'lever', 'dice']);
    // On the last turn of all, nothing on the board matters any more.
    for (const k of Object.keys(SPECIAL)) expect(contest(special(k, { round: 20, last: true })).stake!.kind).toBe('ticket');
    // Two pawns on one space have nothing to swap, and locked levers can't be pulled.
    const same = special('swap', { change: (play) => void play.race.pawns.fill('p68') });
    const locked = special('lever', { board: { locked: Object.keys(LEVERS) } });
    expect(contest(same).stake!.kind).toBe('swap');
    expect(contest(locked).stake!.kind).not.toBe('lever');
    // A roll can only be promised once.
    const taken = special('dice', { change: (play) => void play.inv.drains.fill(0) });
    expect(contest(taken).stake!.kind).not.toBe('dice');
  });

  it('items need the last two thirds of the match, stars the last third, and both sides having one', () => {
    const kinds = (round: number, place: Place = {}) => {
      const t = rolled(rig(beforeDuel({ round, bags: { 0: [ITEM.shield], 2: [ITEM.shield] }, stars: [1, 1], ...place }), 'duelStakes', round < 14 || place.bags || place.stars ? [0.16, 0.2] : [0, 0.2], [0.16, 0.24], [0.9, 1]));
      return asked(t) === 'stake' ? answersTo(t).map((o) => o.slice(6)) : [contest(t).stake!.kind];
    };
    expect(kinds(6)).toEqual(['coins']);
    expect(kinds(7)).toEqual(['coins', 'item']);
    expect(kinds(13)).toEqual(['coins', 'item']);
    expect(kinds(14)).toEqual(['coins', 'item', 'star']);
    expect(kinds(14, { bags: { 0: [ITEM.shield] }, stars: [0, 1] })).toEqual(['coins']);
    // In the last round one side has no turn left to use an item.
    expect(kinds(20)).toEqual(['coins', 'star']);
  });

  it.each([true, false])('swap: the winner may trade the two pawns (won: %s)', (won) => {
    const t = special('swap', { won });
    const [winner] = contest(t).sides[won ? 0 : 1].players;
    expect(t.pub.choice).toMatchObject({ kind: 'places', playerId: winner });
    const [mine, theirs] = (t.pub.choice as { pawns: [number, number] }).pawns;
    const before = [...t.play.race.pawns];
    const left = t.with(() => {});
    left.answer('leave');
    expect([left.play.race.pawns, contest(left).settled]).toEqual([before, 'left']);
    t.answer('swap');
    expect([t.play.race.pawns[mine], t.play.race.pawns[theirs]]).toEqual([before[theirs], before[mine]]);
    expect(contest(t).settled).toBe('paid');
  });

  it('swap: onto the star, only the mover can buy at once, and only by winning', () => {
    const onStar = (won: boolean) => special('swap', { won, change: (play) => {
      const { team } = currentMove(play);
      const rival = play.opening.order.find((x) => x !== team)!;
      play.race.pawns[rolesOf(play.opening, play.turn.turnId, rival)[0].pawn] = play.race.star.site;
      play.ledger.cash[team] = 20;
    }, coins: undefined });
    for (const won of [true, false]) {
      let t = onStar(won);
      if (asked(t) !== 'places') t = rolled(rig(beforeDuel({ won, coins: [20, -10], stars: [0, 0], change: (play) => {
        const { team } = currentMove(play);
        const rival = play.opening.order.find((x) => x !== team)!;
        play.race.pawns[rolesOf(play.opening, play.turn.turnId, rival)[0].pawn] = play.race.star.site;
      } }), 'duelStakes', SPECIAL.swap));
      expect(asked(t)).toBe('places');
      t.answer('swap');
      expect(asked(t)).toBe(won ? 'star' : null);
      if (!won) expect(t.play.race.star.waiting).toContain(t.pub.turn!.pawn);
    }
  });

  it.each([true, false])('lever: the winner pulls any open one, or leaves them (won: %s)', (won) => {
    const t = special('lever', { won });
    const [a, b] = orderOf(t);
    expect(t.pub.choice).toMatchObject({ kind: 'remote', playerId: contest(t).sides[won ? 0 : 1].players[0] });
    expect(answersTo(t)).toEqual([...Object.keys(LEVERS).map((l) => `pull/${l}`), 'leave']);
    const left = t.with(() => {});
    left.answer('leave');
    expect([left.play.race.board.locked, contest(left).settled]).toEqual([[], 'left']);
    t.answer('pull/bridge');
    expect(t.play.race.board.locked).toContain('bridge');
    expect(last(t, 'lever')).toEqual({ type: 'lever', lever: 'bridge', pulled: true, ...(won ? {} : { team: b }) });
    expect(a).not.toBe(b);
  });

  it('lever: a trap on it takes from whoever pulls, on either turn, and a Shield from either bag stops it', () => {
    for (const shield of [null, 2, 3]) {
      const t = rolled(rig(beforeDuel({ won: false, coins: [-10, 20], stars: [0, 0], bags: shield === null ? {} : { [shield]: [ITEM.shield] }, change: (play) => void play.inv.traps.push({ lever: 'bridge', team: currentMove(play).team }) }), 'duelStakes', SPECIAL.lever));
      const [, b] = orderOf(t);
      t.answer('pull/bridge');
      expect(asked(t)).toBe('defend');
      if (shield === null) {
        t.show();
        t.m.tick(t.pub.endsAt!);
        expect(cash(t)[b]).toBeLessThan(20);
      } else {
        const by = t.pub.choice!.playerIds.find((id) => t.me(id).choice!.options.some((o) => o.startsWith('block')))!;
        expect(t.say(by, t.me(by).choice!.options[0])).toEqual(ok);
        expect(cash(t)[b]).toBe(20);
      }
      expect(t.play.race.board.locked).toContain('bridge');
      expect(t.pub.phase).toBe('handoff');
    }
  });

  it.each([true, false])('steps: the loser’s next roll gives up to three to the winner’s next one after it (won: %s)', (won) => {
    const t = special('dice', { won });
    const [a, b] = orderOf(t);
    const loser = won ? b : a;
    const { from, to } = last(t, 'drain');
    expect([from >> 1, to >> 1]).toEqual([loser, won ? a : b]);
    expect(t.pub.teams[from >> 1].pawns[from & 1].drain).toBe(to);
    // Every roll keeps at least one step.
    for (const face of [1, 2, 3, 4, 6]) {
      let x = t.with(() => {});
      while (!(x.pub.phase === 'awaitRoll' && x.pub.turn!.pawn === from)) x.step();
      x = x.with((play, s) => {
        for (let value = 0; ; value++) if (1 + Math.floor(stream({ d: { value, draws: 0 } }, 'd', 0)() * 6) === face) { s.streams.dice = { value, draws: 0 }; break; }
        play.race.pawns[from] = 'start';
      });
      x.roll();
      const taken = Math.min(3, face - 1);
      expect(last(x, 'roll')).toMatchObject({ face, total: face - taken, ...(taken ? { taken } : {}) });
      expect(x.play.inv.bonus[to]).toBe(taken);
      expect(x.play.inv.drains[from]).toBeNull();
      if (taken) expect(last(x, 'drained')).toEqual({ type: 'drained', from, to, steps: taken });
      // They arrive once, on the roll they were won for.
      while (!(x.pub.phase === 'awaitRoll' && x.pub.turn!.pawn === to)) x.step();
      expect(x.play.turn.dice.bonus + x.play.inv.bonus[to]).toBe(taken);
    }
  });

  it('a ticket pays the winner from the bank, once, and costs the loser nothing', () => {
    for (const [wins, pays] of [[true, 5], [false, 0]] as const) {
      const base = rig(beforeDuel({ coins: [-10, -10] }), 'duelStakes', SPECIAL.ticket);
      const t = rolled(rig(base, 'casinoTickets', wins ? [0, 0.5] : [0.5, 1]));
      const [a, b] = orderOf(t);
      expect([cash(t)[a], cash(t)[b]]).toEqual([-10 + pays, -10]);
      const paid = t.play.ledger.entries.filter((e) => e.reason === 'ticket');
      expect(paid).toEqual([expect.objectContaining({ from: null, to: a, amount: pays })]);
      // No credit, no visit, no bet: it is over.
      expect([t.play.visit, t.play.ledger.creditUsed[a], t.pub.phase]).toEqual([null, false, 'handoff']);
    }
  });
});

describe('an item at stake (Q379)', () => {
  const itemDuel = (place: Place) => {
    const t = rolled(rig(beforeDuel({ round: 10, ...place }), 'duelStakes', [0, 0.6], [0.2, 1], [0.5, 1]));
    if (asked(t) === 'rival') t.answer(`pick/${orderOf(t)[1]}`);
    t.answer('stake/item');
    return t;
  };
  const uids = (t: Table) => t.play.inv.bags.flat().map((c) => c.uid).sort((x, y) => x - y);

  it.each([true, false])('goes into a free slot by itself, and only both teams hear which it was (won: %s)', (won) => {
    const t = itemDuel({ players: 6, won, bags: { 0: [ITEM.payday], 1: [ITEM.brakes], 2: [ITEM.shield], 3: [ITEM.rainBoots], 4: [ITEM.stride] } });
    const { from, to, item } = last(t, 'snatch');
    expect([from >> 1, to >> 1]).toEqual(won ? [orderOf(t)[1], orderOf(t)[0]] : [orderOf(t)[0], orderOf(t)[1]]);
    expect(item).toBeNull();
    expect(contest(t).settled).toBe('paid');
    // The third team learns nothing.
    const outsider = t.pub.teams[orderOf(t)[2]].members[0];
    expect(JSON.stringify([t.pub, t.me(outsider)])).not.toMatch(/Payday|Shield|Rain Boots|Rubber Brakes/);
  });

  it('is any item the loser carries, each as likely', () => {
    const count: Record<number, number> = {};
    const base = rig(beforeDuel({ round: 10, bags: { 0: [ITEM.payday], 2: [ITEM.shield], 3: [ITEM.rainBoots, ITEM.brakes] } }), 'duelStakes', [0, 0.6], [0.2, 1], [0.5, 1]);
    rolled(base);
    for (let i = 0; i < 300; i++) {
      const t = base.with((_, s) => void (s.streams.duelPrizes = { value: 7919 * i + 5, draws: 0 }));
      const before = uids(t);
      t.answer('stake/item');
      expect(uids(t)).toEqual(before);
      const [id] = t.bag(t.pub.turn!.pawn).filter((x) => x !== ITEM.payday);
      count[id] = (count[id] ?? 0) + 1;
    }
    expect(Object.keys(count)).toHaveLength(3);
    for (const n of Object.values(count)) expect(n).toBeGreaterThan(65);
  });

  it('goes to the other pawn when the first bag is full, and asks when both are', () => {
    const full = [ITEM.payday, ITEM.brakes, ITEM.stride];
    const half = itemDuel({ bags: { 0: full, 1: [], 2: [ITEM.shield] } });
    expect([half.bag(half.pub.turn!.pawn ^ 1), half.pub.phase]).toEqual([[ITEM.shield], 'handoff']);

    const t = itemDuel({ bags: { 0: full, 1: full, 2: [ITEM.shield] } });
    const { pawn } = t.pub.turn!;
    expect(t.pub.choice).toMatchObject({ kind: 'room', playerId: t.mover });
    // The room hears that there is no room, and never what for.
    expect(JSON.stringify(t.pub.choice)).not.toContain('"item":');
    expect(t.me(t.mover).choice).toMatchObject({ kind: 'room', item: ITEM.shield, to: pawn });
    const bag = t.play.inv.bags[pawn].map((c) => c.uid);
    expect(answersTo(t)).toEqual([...bag.map((uid) => `swap/${uid}`), 'leave']);
    const theirs = t.play.inv.bags.findIndex((b) => b.some((c) => c.id === ITEM.shield));
    const left = t.with(() => {});
    left.answer('leave');
    expect([left.bag(theirs), contest(left).settled]).toEqual([[ITEM.shield], 'left']);
    t.answer(`swap/${bag[1]}`);
    expect([t.bag(pawn), t.bag(theirs), contest(t).settled]).toEqual([[ITEM.payday, ITEM.stride, ITEM.shield], [], 'paid']);
  });

  it('a rival who wins with full bags decides on its own phone, and can’t touch the mover’s bags', () => {
    const full = [ITEM.payday, ITEM.brakes, ITEM.stride];
    for (const paired of [false, true]) {
      const t = itemDuel({ won: false, paired, bags: { 0: [ITEM.shield], 2: full, 3: full } });
      const by = contest(t).sides[1].players[0];
      const { choice } = t.me(by);
      if (choice?.kind !== 'room') throw new Error(`${choice?.kind}`);
      expect(choice.to >> 1).toBe(orderOf(t)[1]);
      // In a Duel of two, it is a pawn the speaker decides for.
      if (paired) expect(t.owner(choice.to)).toBe(by);
      expect(t.me(t.mover)).toMatchObject({ choice: null, actions: [] });
      const mine = t.play.inv.bags[t.pub.turn!.pawn][0].uid;
      expect(t.say(by, `swap/${mine}`)).toEqual(no('invalid_option'));
      expect(t.say(by, choice.options[0])).toEqual(ok);
      expect(t.bag(choice.to)).toContain(ITEM.shield);
    }
  });

  describe('won by a trio with full bags: whoever decides for the bag decides what goes (Q250)', () => {
    const full = [ITEM.payday, ITEM.brakes, ITEM.stride];
    /** The trio is challenged one against one on this turn, and this one of its members plays and wins a Shield. */
    const trioWins = (players: number, turn: number, member: number, bags: [number[], number[]] = [full, full]) => {
      const base = beforeDuel({ players, trio: true, round: 10, turn, won: false });
      const trio = base.pub.teams.findIndex((x) => x.members.length === 3);
      const order = orderOf(base);
      const ready = rig(base, 'duelStakes', [0, 0.6], [0.2, 1], [0.5, 1])
        .carrying({ [base.pub.turn!.pawn]: [ITEM.shield], [2 * trio]: bags[0], [2 * trio + 1]: bags[1] })
        // Every other rival is protected, so the trio is the only one. A trio of seven or nine can come anywhere in the order.
        .with((play) => void order.forEach((team, i) => (play.ledger.cash[team] = !i || team === trio ? 20 : 1)));
      const player = base.pub.teams[trio].members[member];
      for (let value = 0; ; value += 7919) {
        const t = ready.with((_, s) => void (s.streams.duelRivals = { value, draws: 0 }));
        rolled(t);
        if (contest(t).sides[1].players[0] !== player) continue;
        expect(contest(t)).toMatchObject({ format: 'individual', sides: [{}, { team: trio, players: [player] }] });
        t.answer('stake/item');
        return { t, trio, player, owners: [t.owner(2 * trio), t.owner(2 * trio + 1)] };
      }
    };
    /** Every turn of the tenth round that isn't the trio's own. */
    const cases = [7, 9].flatMap((players) => {
      const width = Math.floor(players / 2);
      const { order } = Table.open(players, { trio: true, rounds: 20 }).play.opening;
      return Array.from({ length: width }, (_, i) => i)
        .filter((i) => order[i] !== width - 1)
        .flatMap((i) => [0, 1, 2].map((member) => [players, 9 * width + i + 1, member] as const));
    });

    it('covers members who decide for either bag, and for none', () => {
      for (const players of [7, 9]) {
        const met = cases.filter(([n]) => n === players).map(([, turn, member]) => {
          const { player, owners } = trioWins(players, turn, member);
          return owners.indexOf(player);
        });
        expect([...new Set(met)].sort()).toEqual([-1, 0, 1]);
      }
    });

    it.each(cases)('%i players, turn %i, member %i: nobody else can throw it out', (players, turn, member) => {
      const { t, trio, player, owners } = trioWins(players, turn, member);
      const { choice } = t.pub;
      if (choice?.kind !== 'room') throw new Error(`${choice?.kind}`);
      const decides = choice.playerId;
      const { to, options } = t.me(decides).choice as { to: number; options: string[] };
      // The bag is the player's own if they have one, and its owner is the only one asked.
      expect(decides).toBe(t.owner(to));
      if (owners.includes(player)) expect(decides).toBe(player);
      expect(options).toEqual([...t.play.inv.bags[to].map((c) => `swap/${c.uid}`), 'leave']);
      const me = t.me(decides);
      const html = renderToStaticMarkup(createElement(EncounterAnswer, { s: t.pub, me, choice: me.choice as Parameters<typeof EncounterAnswer>[0]['choice'], disabled: false, onAnswer: () => {} }));
      expect(html).toContain(`${decides === player ? 'You' : 'Your team'} won `);
      const before = t.play.inv.bags;
      for (const id of others(t, decides)) {
        expect(t.me(id).choice).toBeNull();
        for (const option of options) expect(t.try(id, { type: 'answer', choiceId: t.me(decides).choice!.id, option })).toEqual(no('not_your_choice'));
      }
      // Not even the owner can reach into another bag.
      for (const c of t.play.inv.bags[to ^ 1]) expect(t.say(decides, `swap/${c.uid}`)).toEqual(no('invalid_option'));
      expect(t.play.inv.bags).toEqual(before);

      const left = t.with(() => {});
      left.answer('leave');
      expect([left.play.inv.bags, contest(left).settled, left.pub.phase]).toEqual([before, 'left', 'handoff']);
      // The same after a restart, and an answer counts once.
      const again = t.restarted();
      expect(again.pub.choice).toEqual(t.pub.choice);
      const answer = { type: 'answer', choiceId: again.me(decides).choice!.id, option: options[0] };
      again.show();
      expect(again.try(decides, answer)).toEqual(ok);
      expect(again.try(decides, answer).ok).toBe(false);
      expect([again.bag(to), again.bag(to ^ 1)]).toEqual([[ITEM.brakes, ITEM.stride, ITEM.shield], full]);
      expect(contest(again)).toMatchObject({ settled: 'paid', sides: [{}, { team: trio, players: [player] }] });
    });

    it.each(cases)('%i players, turn %i, member %i: a free slot takes it by itself', (players, turn, member) => {
      for (const room of [0, 1]) {
        const bags: [number[], number[]] = room ? [full, [ITEM.brakes]] : [[ITEM.brakes], full];
        const { t, trio } = trioWins(players, turn, member, bags);
        expect([t.bag(2 * trio + room), t.bag(2 * trio + 1 - room)]).toEqual([[ITEM.brakes, ITEM.shield], full]);
        expect([asked(t), contest(t).settled, t.pub.phase]).toEqual([null, 'paid', 'handoff']);
      }
    });

    it('waits for a missing bag owner, unless the host lets a teammate decide, until the owner is back (Q372)', () => {
      for (const [players, turn, member] of cases) {
        const { t, player, owners } = trioWins(players, turn, member);
        if (owners.includes(player)) continue;
        t.show();
        const owner = t.pub.choice!.playerId;
        const { id, options } = t.me(owner).choice!;
        t.m.setPlayerConnected(owner, false, t.m.clock);
        // Having played the Duel gives no right to the bag.
        expect(t.try(player, { type: 'answer', choiceId: id, option: options[0] })).toEqual(no('not_your_choice'));
        expect(t.pub.recovery).toMatchObject([{ playerId: owner, what: 'decision', allowed: false }]);
        t.host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
        const back = t.with(() => {});
        expect(t.me(player).choice).toMatchObject({ kind: 'room', id, options });
        // Back in time, so it is the owner's again.
        back.m.setPlayerConnected(owner, true, back.m.clock);
        expect(back.me(player).choice).toBeNull();
        expect(back.try(player, { type: 'answer', choiceId: id, option: options[0] })).toEqual(no('not_your_choice'));
        expect(back.try(owner, { type: 'answer', choiceId: back.me(owner).choice!.id, option: options[0] })).toEqual(ok);
        expect(t.try(player, { type: 'answer', choiceId: id, option: options[0] })).toEqual(ok);
        expect(contest(t).settled).toBe('paid');
      }
    });
  });

  it('a Shield doesn’t stop it', () => {
    const t = itemDuel({ bags: { 0: [ITEM.payday], 2: [ITEM.shield] } });
    expect(types(t)).not.toContain('block');
    expect(contest(t).settled).toBe('paid');
  });
});

describe('a star at stake', () => {
  const starDuel = (place: Place) => {
    const t = rolled(rig(beforeDuel({ round: 16, stars: [1, 2], ...place }), 'duelStakes', [0, 0.2], [0.2, 1], [0.5, 1]));
    t.answer('stake/star');
    return t;
  };
  const stars = (t: Table) => orderOf(t).map((team) => t.play.stars[team]);

  it.each([true, false])('the loser gives one, unless an Insurance Policy from either bag keeps it (won: %s)', (won) => {
    const plain = starDuel({ won });
    expect(plain.pub.choice).toMatchObject({ kind: 'defend', threat: { item: 'duel', stoppedBy: ITEM.insurance } });
    const price = plain.play.price;
    plain.show();
    plain.m.tick(plain.pub.endsAt!);
    expect([stars(plain), contest(plain).settled, plain.play.price]).toEqual([won ? [2, 1] : [0, 3], 'paid', price]);
    for (const at of won ? [2, 3] : [0, 1]) {
      const t = starDuel({ won, bags: { [at]: [ITEM.insurance] } });
      t.show();
      const by = t.pub.choice!.playerIds.find((id) => t.me(id).choice!.options.some((o) => o.startsWith('block')))!;
      expect(t.pub.teams[orderOf(t)[won ? 1 : 0]].members).toContain(by);
      expect(t.say(by, t.me(by).choice!.options[0])).toEqual(ok);
      // The bank pays the winner, and the price stays as it was.
      expect([stars(t), contest(t).settled, t.play.price]).toEqual([won ? [2, 2] : [1, 3], 'insured', price]);
      expect(t.play.inv.bags.flat()).toEqual([]);
      expect(t.pub.phase).toBe('handoff');
    }
  });

  it('the room can’t tell from the wait whether anyone has a policy', () => {
    const look = (bags: Place['bags']) => {
      const t = starDuel({ bags });
      return [t.pub.choice, t.pub.turn!.events];
    };
    expect(look({ 2: [ITEM.insurance] })).toEqual(look({ 2: [ITEM.brakes] }));
  });

  it('a Star Challenge is a Duel of one star that leaves the order of formats alone', () => {
    for (const won of [true, false]) {
      const base = afresh(setUp({ at: 'p44', face: 1, star: 't7', players: 6 })).with((play) => {
        play.stars.fill(1);
        play.formats = [true];
      });
      const t = rig(base.carrying({ [base.pub.turn!.pawn]: [ITEM.starChallenge] }), 'itemContests', won ? [0, 0.5] : [0.5, 1]);
      const [a, b, c] = orderOf(t);
      expect(t.use(ITEM.starChallenge, `star/${c}`)).toEqual(ok);
      expect(t.play.formats).toEqual([true]);
      const seats = t.play.seats;
      expect(contest(t)).toMatchObject({ type: 'starChallenge', format: 'individual', stake: { kind: 'star' }, raise: null, won, sides: [{ team: a, players: [t.mover] }, { team: c, players: [seats[pairOf(t.play.opening, t.pub.turn!.turnId, c)[0] - 1]] }] });
      t.show();
      if (asked(t) === 'defend') t.m.tick(t.pub.endsAt!);
      expect([a, b, c].map((x) => t.play.stars[x])).toEqual(won ? [2, 1, 0] : [0, 1, 2]);
      expect(contest(t).settled).toBe('paid');
      expect(duelsWon(t.play.contests, 3)[won ? a : c]).toBe(1);
    }
  });
});

describe('a Solo challenge', () => {
  const COINS: Range = [0, 0.49];
  const THING: Range = [0.51, 0.89];
  const STEPS: Range = [0.91, 1];
  const solo = (prize: Range, { hard = true, won = true, bags = {}, change = () => {}, ...place }: Place & { hard?: boolean } = {}) => {
    const base = afresh(setUp({ at: 'E', face: 1, star: 't7', cash: 20, ...place }));
    const { pawn } = base.pub.turn!;
    const t = base.carrying(Object.fromEntries(Object.entries(bags).map(([p, ids]) => [pawn ^ Number(p), ids]))).with(change);
    return rolled(rig(rig(t, 'solo', prize, hard ? [0, 0.2] : [0.2, 1]), 'soloContests', won ? WIN : LOSE));
  };
  const me = (t: Table) => t.pub.turn!.team;

  it('one player, at once, with nothing to choose when there is no hard version', () => {
    for (const at of ['E', 'p62'] as const) {
      const t = solo(COINS, { hard: false, at });
      expect(contest(t)).toMatchObject({ type: 'solo', sides: [{ team: me(t), players: [t.mover] }], hard: false, prize: { kind: 'coins', amount: 10 }, won: true, settled: 'paid' });
      expect([cash(t)[me(t)], t.pub.phase]).toEqual([30, 'handoff']);
      expect(types(t).slice(-4)).toEqual(['land', 'solo', 'outcome', 'coins']);
    }
    const lost = solo(COINS, { hard: false, won: false });
    expect([cash(lost)[me(lost)], contest(lost).settled, types(lost).at(-1)]).toEqual([20, 'nothing', 'outcome']);
  });

  it('the hard version needs 5 coins, doubles the prize, and costs 5', () => {
    expect([4, 5].map((n) => asked(solo(COINS, { cash: n })))).toEqual([null, 'solo']);
    const t = solo(COINS);
    // The prize and the price of losing are up before anyone chooses.
    expect(last(t, 'solo')).toMatchObject({ hard: true, contest: { prize: { kind: 'coins', amount: 10 }, won: null } });
    for (const id of others(t, t.mover)) expect(t.me(id).choice).toBeNull();
    const standard = t.with(() => {});
    standard.answer('standard');
    expect(cash(standard)[me(t)]).toBe(30);
    t.answer('hard');
    expect(cash(t)[me(t)]).toBe(40);
    const lost = solo(COINS, { won: false, cash: 5 });
    lost.answer('hard');
    expect([cash(lost)[me(lost)], lost.play.ledger.creditUsed[me(lost)], asked(lost)]).toEqual([0, false, null]);
    const easy = solo(COINS, { won: false, cash: 5 });
    easy.answer('standard');
    expect(cash(easy)[me(easy)]).toBe(5);
  });

  it('steps wait for this pawn’s next roll', () => {
    for (const [option, steps] of [['standard', 3], ['hard', 6]] as const) {
      const t = solo(STEPS);
      const { pawn } = t.pub.turn!;
      t.answer(option);
      expect(last(t, 'steps')).toEqual({ type: 'steps', pawn, steps });
      expect(t.pub.teams[pawn >> 1].pawns[pawn & 1].bonus).toBe(steps);
      while (!(t.pub.phase === 'awaitRoll' && t.pub.turn!.pawn === pawn)) t.step();
      t.roll();
      expect(last(t, 'roll').bonus).toBe(steps);
      expect(t.play.inv.bonus[pawn]).toBe(0);
    }
  });

  it('steps for a pawn that never moves again are paid in coins, in matches of any length', () => {
    // Round 19 of 20: the other pawn moves last. Round 18: this one does.
    for (const [round, kind] of [[18, 'steps'], [19, 'coins'], [20, 'coins']] as const) {
      const t = solo(STEPS, { round, hard: false });
      expect(contest(t).prize!.kind).toBe(kind);
      // A single pawn that alternates: the same for every team.
      const last = solo(STEPS, { round, hard: false, players: 5, team: 1 });
      expect(contest(last).prize!.kind).toBe(kind);
    }
  });

  it('items come one at a time, and a full bag is asked about each', () => {
    const t = solo(THING, { hard: false });
    const { pawn } = t.pub.turn!;
    expect(t.bag(pawn)).toHaveLength(1);
    const full = [ITEM.payday, ITEM.brakes, ITEM.stride];
    // Room for one of the two in the other bag.
    const two = solo(THING, { bags: { 0: full, 1: full.slice(1) } });
    two.answer('walk' as string === asked(two) ? 'walk' : 'hard');
    const p = two.pub.turn!.pawn;
    expect(two.bag(p ^ 1)).toHaveLength(3);
    expect(two.pub.choice).toMatchObject({ kind: 'room' });
    const [first] = two.play.inv.bags[p];
    two.answer(`swap/${first.uid}`);
    expect(two.bag(p)).toHaveLength(3);
    expect(two.bag(p)).not.toContain(ITEM.payday);
    expect(two.pub.phase).toBe('handoff');
    const none = solo(THING, { bags: { 0: full, 1: full } });
    none.answer('hard');
    none.answer('leave');
    expect(asked(none)).toBe('room');
    none.answer('leave');
    expect([none.bag(p), none.bag(p ^ 1)]).toEqual([full, full]);
    expect(none.pub.phase).toBe('handoff');
  });

  it('an item that nobody could use any more is paid in coins', () => {
    const t = solo(THING, { round: 20, last: true, hard: false });
    expect(contest(t).prize).toEqual({ kind: 'coins', amount: 10 });
    expect(cash(t)[me(t)]).toBe(30);
  });

  it('is never a Duel win, and never changes the order of Duels', () => {
    const t = solo(COINS, { hard: false, change: (play) => void (play.formats = [true]) });
    expect(duelsWon(t.play.contests, 2)).toEqual([0, 0]);
    expect(t.play.formats).toEqual([true]);
  });
});

// ---------- authority, saving and restarts, at every decision ----------

/** One match that is waiting at each kind of decision, and an answer to it. */
const full = [ITEM.payday, ITEM.brakes, ITEM.stride];
const WAITING: Record<string, () => { t: Table; option: string }> = {
  rival: () => ({ t: inDuel({ players: 8 }), option: 'spin' }),
  stake: () => ({ t: rolled(rig(beforeDuel({ round: 16, stars: [1, 1] }), 'duelStakes', [0, 0.2], [0.2, 1])), option: 'stake/star' }),
  raise: () => ({ t: inDuel(), option: 'raise/9' }),
  'raise by the rival': () => {
    const t = inDuel({ won: false });
    t.answer('keep');
    return { t, option: 'raise/12' };
  },
  reply: () => {
    const t = inDuel();
    t.answer('raise/9');
    return { t, option: 'accept' };
  },
  credit: () => ({ t: inDuel({ won: false, coins: [2, 20] }), option: 'credit/2/5' }),
  'credit off turn': () => ({ t: inDuel({ coins: [20, 2], stars: [0, 1] }), option: 'credit/2/5' }),
  places: () => ({ t: special('swap'), option: 'swap' }),
  remote: () => ({ t: special('lever', { won: false }), option: 'pull/platform' }),
  room: () => {
    const t = rolled(rig(beforeDuel({ round: 10, won: false, bags: { 0: [ITEM.shield], 2: full, 3: full } }), 'duelStakes', [0, 0.6], [0.2, 1]));
    t.answer('stake/item');
    return { t, option: 'leave' };
  },
  solo: () => ({ t: rolled(rig(setUp({ at: 'E', face: 1, star: 't7', cash: 20 }), 'solo', [0, 1], [0, 0.2])), option: 'hard' }),
};
const names = Object.keys(WAITING);
const money = (t: Table) => [t.play.ledger, t.play.stars, t.play.inv, t.play.race, t.play.contests];

describe('at every decision', () => {
  it.each(names)('%s: only the right player, and only the answers on offer', (name) => {
    const { t, option } = WAITING[name]();
    t.show();
    const by = t.pub.choice!.playerId;
    const { id, options } = t.me(by).choice!;
    const before = t.m.checkpoint();
    expect(options).toContain(option);
    for (const other of others(t, by)) {
      expect(t.me(other).choice).toBeNull();
      expect(t.try(other, { type: 'answer', choiceId: id, option })).toEqual(no('not_your_choice'));
    }
    for (const bad of ['', 'spin/1', 'raise/999', 'pick/7', 'swap/99999', 'pull/moon', `${option}/1`, undefined, null, 5]) expect(t.try(by, { type: 'answer', choiceId: id, option: bad })).toMatchObject({ ok: false });
    expect(t.try(by, { type: 'answer', choiceId: 'x', option })).toEqual(no('stale'));
    // The host has no say in it, and time never answers for anyone.
    for (const command of [{ type: 'answer', choiceId: id, option }, { type: 'rollFor', turnId: t.pub.turn!.turnId, extra: false }, { type: 'letTeammateAnswer', decisionId: t.m.decisionId }]) expect(t.m.hostCommand({ commandId: JSON.stringify(command), command }, t.m.clock)).toMatchObject({ ok: false });
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect({ ...t.m.checkpoint(), clock: 0 }).toEqual({ ...before, clock: 0 });
    // A second press of the same button settles nothing twice.
    const command = { commandId: 'once', command: { type: 'answer', choiceId: id, option } };
    expect(t.m.playerCommand(by, command, t.m.clock)).toEqual(ok);
    t.closeBetting();
    const after = [money(t), t.play.choice, t.play.encounter];
    expect(t.m.playerCommand(by, command, t.m.clock)).toEqual({ ok: true, duplicate: true });
    expect(t.say(by, option)).toMatchObject({ ok: false });
    expect(t.try(by, { type: 'answer', choiceId: id, option })).toEqual(no('stale'));
    expect([money(t), t.play.choice, t.play.encounter]).toEqual(after);
  });

  it.each(names)('%s: nobody is asked before the TV has shown what led to it', (name) => {
    const { t, option } = WAITING[name]();
    const { readyAt } = t.pub.turn!;
    // Passing on a raise shows nothing, so the rival is asked at once.
    expect(readyAt === null).toBe(name === 'raise by the rival');
    if (readyAt === null) return;
    const by = t.pub.choice?.playerId ?? t.play.seats[t.play.choice!.seats[0] - 1];
    const { play } = t;
    const id = t.with((p) => void (p.turn.readyAt = null)).me(by).choice!.id;
    expect(t.try(by, { type: 'answer', choiceId: id, option })).toEqual(no('still_moving'));
    expect(t.play).toEqual(play);
  });

  it.each(names)('%s: a failed save changes nothing, and the same press then works', (name) => {
    const { t, option } = WAITING[name]();
    t.show();
    const by = t.pub.choice!.playerId;
    const before = t.m.checkpoint();
    const wanted = t.with(() => {});
    wanted.answer(option);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const save = t.m.onSave;
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    expect(t.say(by, option)).toEqual(no('save_failed'));
    expect(t.m.checkpoint()).toEqual(before);
    t.m.onSave = save;
    quiet.mockRestore();
    expect(t.say(by, option)).toEqual(ok);
    expect(money(t)).toEqual(money(wanted));
    expect(t.m.checkpoint().streams).toEqual(wanted.m.checkpoint().streams);
  });

  it.each(names)('%s: comes back paused after a restart, with the same result waiting', (name) => {
    const { t, option } = WAITING[name]();
    const back = t.restarted();
    // Nothing is lost but the wait for the TV, which starts again when the host resumes.
    expect(back.play).toEqual({ ...t.play, turn: { ...t.play.turn, readyAt: back.play.turn.readyAt } });
    for (const p of t.pub.players) expect(back.me(p.id).choice).toEqual(t.me(p.id).choice);
    t.answer(option);
    back.answer(option);
    expect(money(back)).toEqual(money(t));
    // And once more, after it has been settled.
    const again = back.restarted();
    expect(money(again)).toEqual(money(t));
  });

  it.each(names)('%s: waits for a missing player, or a teammate the host allows, for this decision only (Q372)', (name) => {
    const { t, option } = WAITING[name]();
    t.show();
    const by = t.pub.choice!.playerId;
    const team = t.pub.teams.find((x) => x.members.includes(by))!;
    const mate = team.members.find((id) => id !== by)!;
    const strangers = others(t, ...team.members);
    t.m.setPlayerConnected(by, false, t.m.clock);
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    const { id } = t.with(() => {}).me(by).choice!;
    expect(t.try(mate, { type: 'answer', choiceId: id, option })).toEqual(no('not_your_choice'));
    t.host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
    for (const s of strangers) expect(t.try(s, { type: 'answer', choiceId: id, option })).toEqual(no('not_your_choice'));
    expect(t.me(mate).choice).toMatchObject({ id, playerId: by });
    const back = t.with(() => {});
    back.m.setPlayerConnected(by, true, back.m.clock);
    expect(back.me(mate).choice).toBeNull();
    expect(back.say(by, option)).toEqual(ok);
    expect(t.say(mate, option)).toEqual(ok);
    expect(money(t)).toEqual(money(back));
    // It covered that one decision.
    if (t.pub.choice && t.pub.choice.playerId === by) expect(t.pub.choice.cover).toBe(false);
  });
});

it('a solo player who is missing is waited for, and nobody else may answer', () => {
  const t = inDuel({ players: 5, team: 1, coins: [20, 20, 20] });
  t.show();
  t.m.setPlayerConnected(t.mover, false, t.m.clock);
  expect(t.m.hostCommand({ commandId: 'x', command: { type: 'letTeammateAnswer', decisionId: t.m.decisionId } }, t.m.clock)).toEqual(no('no_teammate'));
  expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
  expect(asked(t)).toBe('rival');
});

it('the outcome is drawn only once everything else is final, and nothing about it depends on what was played for', () => {
  const t = inDuel({ coins: [20, 20] });
  const seen = (x: Table) => x.m.checkpoint().streams.duelContests;
  const before = seen(t);
  for (const option of ['keep', 'raise/9']) {
    t.answer(option);
    if (option === 'raise/9') expect([seen(t), contest(t).won]).toEqual([before, null]);
  }
  t.answer('keep');
  expect([seen(t).draws, contest(t).won]).toEqual([before.draws + 1, true]);
  // The same Duel for something else has the same winner.
  for (const kind of Object.keys(SPECIAL)) expect(contest(special(kind)).won).toBe(true);
  // What screens were told before the result says nothing about it.
  for (const e of t.events.slice(0, t.events.findIndex((x) => x.type === 'outcome'))) if ('contest' in e) expect(e.contest).toMatchObject({ won: null, settled: null });
});

// ---------- whole matches ----------

describe('whole matches with Duels and Solo challenges', () => {
  const tally: Record<string, number> = {};
  const SPECIAL_MATCHES: [number, boolean, string?][] = [[4, false, 'duel-specials'], [6, false, 'duel-specials'], [8, false, 'duel-specials'], [7, true, 'duel-items']];
  it.each<[number, boolean, string?]>([...ROSTERS, ...SPECIAL_MATCHES])('every coin and win of a contest can be worked out again: %i players (trio: %s) %s', (players, trio, scenario) => {
    const t = Table.open(players, { trio, scenario, rounds: 24, seed: 40 + players });
    const opened = scenario ? t.play.ledger.cash : t.pub.teams.map(() => 15);
    const already = t.play.ledger.entries.length;
    const next = numbers(players);
    while (t.pub.phase !== 'finished') {
      t.show();
      const by = t.pub.players.find((p) => t.me(p.id).choice)?.id;
      if (!by || t.pub.choice?.kind === 'reel') {
        t.step();
        continue;
      }
      const { kind, options } = t.me(by).choice!;
      expect(t.say(by, options[Math.floor(next() * options.length)])).toEqual(ok);
      if (isEncounterStep(kind)) tally[kind] = (tally[kind] ?? 0) + 1;
      expect(Math.min(...cash(t))).toBeGreaterThanOrEqual(CASINO_RULES.debtFloor);
    }
    const { contests, ledger, opening } = t.play;
    expect(contests.map((c) => c.id)).toEqual(contests.map((_, i) => i + 1));
    // 1. Wallets from the entries.
    const wallets = [...opened];
    for (const { from, to, amount } of ledger.entries.slice(already)) {
      if (typeof from === 'number') wallets[from] -= amount;
      if (typeof to === 'number') wallets[to] += amount;
    }
    expect(wallets).toEqual(ledger.cash);
    // 2. Entries from the contests.
    const expected = contests.flatMap((c) => {
      const at = moveAt(opening, c.turn);
      expect([c.round, c.sides[0].team]).toEqual([at.round, at.team]);
      expect(c.settled).not.toBeNull();
      tally[c.stake?.kind ?? c.prize!.kind] = (tally[c.stake?.kind ?? c.prize!.kind] ?? 0) + 1;
      if (c.type === 'solo') {
        if (!c.won) return c.hard ? [['soloLoss', c.sides[0].team, null, 5]] : [];
        return c.prize!.kind === 'coins' ? [['solo', null, c.sides[0].team, c.hard ? 20 : 10]] : [];
      }
      if (c.stake!.kind !== 'coins') return [];
      const [winner, loser] = c.won ? c.sides : [...c.sides].reverse();
      return [['duel', loser.team, winner.team, c.stake!.amount]];
    });
    const booked = ledger.entries.filter((e) => ['duel', 'solo', 'soloLoss'].includes(e.reason)).filter((e) => e.id.split('/').length === 2);
    expect(booked.map((e) => [e.reason, e.from ?? null, e.to ?? null, e.amount])).toEqual(expected);
    // 3. Duels won, as the study counts them, and not as games won.
    const wins = opening.order.map(() => 0);
    for (const c of contests) if (c.type !== 'solo') wins[c.won ? c.sides[0].team : c.sides[1].team]++;
    expect(duelsWon(contests, wins.length)).toEqual(wins);
    const study = categories({ cash: ledger.cash, entries: ledger.entries, roundWins: ledger.cash.map(() => 0), members: ledger.members, rounds: [] }, wins, true);
    expect(JSON.stringify(study)).toContain(JSON.stringify(wins));
  }, 60_000);

  it('met everything a Duel or a Solo challenge can be about', () => {
    for (const kind of ['rival', 'stake', 'raise', 'reply', 'solo', 'coins', 'item', 'steps', 'swap', 'ticket', 'lever', 'dice']) expect(tally[kind] ?? 0, `${kind} in ${JSON.stringify(tally)}`).toBeGreaterThanOrEqual(1);
  });

  it('the same seed and the same answers give the same match', () => {
    const run = () => {
      const t = Table.open(8, { rounds: 10, seed: 9 });
      while (t.pub.phase !== 'finished') t.step();
      return t.m.checkpoint();
    };
    expect(run()).toEqual(run());
  });
});

describe('what the Duel and Solo scenarios promise', () => {
  const open = (scenario: string, players: number) => Table.open(players, { rounds: 10, scenario });
  /** One whole turn, up to the end of its Duel or Solo challenge. `answer` picks what isn't left alone. */
  const play = (t: Table, answer: Record<string, (options: string[]) => string> = {}): Contest => {
    const { turnId } = t.pub.turn!;
    t.roll();
    while (t.pub.phase === 'choice') {
      const kind = asked(t)!;
      if (kind === 'defend') {
        t.show();
        t.m.tick(t.pub.endsAt!);
      } else if (answer[kind]) t.answer(answer[kind](answersTo(t)));
      else t.step();
    }
    const c = contest(t);
    expect(c.turn).toBe(turnId);
    return c;
  };
  const next = (t: Table) => {
    if (t.pub.phase === 'handoff') t.step();
  };
  /** All teams in turn, with what `see` makes of each. */
  const round = <T,>(scenario: string, players: number, answer: Parameters<typeof play>[1], see: (c: Contest, t: Table, i: number) => T): T[] => {
    const t = open(scenario, players);
    return t.pub.order.map((_, i) => {
      const seen = see(play(t, answer), t, i);
      next(t);
      return seen;
    });
  };
  const five = <T,>(all: T[], players: number) => all.slice(0, Math.ceil(players / 2));

  it.each([4, 6, 7, 8, 10])('hold for the teams of %i players', (players) => {
    expect(round('duel', players, {}, (c) => [c.won, c.stake!.kind])).toEqual(five([[true, 'coins'], [false, 'coins'], [true, 'coins'], [false, 'coins'], [true, 'coins']], players));
    const formats = round('duel', players, {}, (c) => c.format);
    expect(formats.slice(0, 1)).toEqual(['individual']);
    if (players % 2 === 0) expect(formats[1]).toBe('team');

    // The second team is challenged off its turn, falls into debt and may use a Safety Net from its other bag.
    const credit = open('duel-credit', players);
    const [, second] = credit.pub.order;
    let nets = 0;
    play(credit, { rival: () => `pick/${second}`, credit: (options) => ((nets += options.filter((o) => o.split('/').length === 4).length), 'later') });
    expect(contest(credit)).toMatchObject({ won: true, stake: { kind: 'coins', amount: 5 } });
    expect(credit.pub.teams[second].coins).toBe(-2);
    expect(nets).toBeGreaterThan(0);

    const poor = round('duel-poor', players, {}, (c, t) => [c.stake!.kind, c.stake!.amount, cash(t)[c.sides[0].team]]);
    expect(poor[0][0]).toBe('dice');
    expect(poor[1]).toEqual(['coins', 2, -10]);
    if (poor[2]) expect(poor[2][0]).not.toBe('coins');

    const items = round('duel-items', players, { stake: (o) => { expect(o).toContain('stake/item'); return 'stake/item'; }, room: (o) => o[0] }, (c) => [c.stake!.kind, c.won, c.settled]);
    expect(items).toEqual(five([['item', true, 'paid'], ['item', false, 'paid'], ['item', true, 'paid'], ['item', false, 'paid'], ['item', true, 'paid']], players));

    round('duel-stars', players, { stake: (o) => { expect(o).toContain('stake/star'); return 'stake/coins'; } }, (c) => expect(c.won).toBe(true));

    const specials = players === 4 ? ['lever', 'swap'] : ['lever', 'dice', 'ticket', 'swap'];
    expect(round('duel-specials', players, {}, (c) => c.stake!.kind).slice(0, specials.length)).toEqual(specials.slice(0, Math.ceil(players / 2)));

    const solo = round('solo', players, { solo: () => 'hard', room: () => 'leave' }, (c) => [c.prize!.kind, c.hard, c.won]);
    expect(solo.slice(0, 3)).toEqual(five([['coins', true, true], ['item', true, true], ['steps', true, true]], players).slice(0, 3));
    for (const [, hard, won] of solo.slice(3)) expect([hard, won]).toEqual([true, false]);

    expect(round('solo-last', players, {}, (c, t) => [c.prize!.kind, c.hard, cash(t)[c.sides[0].team]])).toEqual(five(Array(5).fill(['coins', false, 14]), players));
  });

  it('an Insurance Policy saves the star that every second team stakes', () => {
    const t = open('duel-stars', 4);
    t.roll();
    t.answer('stake/star');
    t.show();
    const by = t.pub.choice!.playerIds.find((id) => t.me(id).choice!.options.some((o) => o.startsWith('block')))!;
    expect(t.say(by, t.me(by).choice!.options[0])).toEqual(ok);
    expect([contest(t).settled, orderOf(t).map((team) => t.play.stars[team])]).toEqual(['insured', [2, 1]]);
  });
});
