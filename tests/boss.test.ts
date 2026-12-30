import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { bossStream, dealBoss, leaders } from '../src/engine/boss';
import { stream } from '../src/engine/foundation/streams';
import { currentMove } from '../src/engine/play';
import { BOSS_CARDS, BOSS_RULES, PUNISHMENTS, type BossCard } from '../src/shared/boss';
import { ITEM } from '../src/shared/items';
import { bossGives, coinsOf, landOn, nextDraws, player, QUIET, quietTurn, starsOf, teamsOf } from './newSpaces';
import { into, kinds, ROSTERS, setUp, Table } from './table';

const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const no = (error: string) => ({ ok: false, error });
const last = (t: Table, type: string) => t.events.filter((e) => e.type === type).at(-1);

describe('the hand', () => {
  it('holds three to five different cards, a gift behind any one of them on 5% of landings, and every punishment as often', () => {
    const draw = stream({}, 'x', 77);
    const n = 60_000;
    const sizes: Record<number, number> = {};
    const first: Record<string, number> = {};
    const gifts = [0, 0, 0, 0, 0];
    const at = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const hand = dealBoss(draw);
      expect(new Set(hand).size).toBe(hand.length);
      sizes[hand.length] = (sizes[hand.length] ?? 0) + 1;
      first[hand[0]] = (first[hand[0]] ?? 0) + 1;
      hand.forEach((card, k) => (at[k]++, card === 'gift' && gifts[k]++));
    }
    expect(Object.keys(sizes)).toEqual(['3', '4', '5']);
    for (const k of [3, 4, 5]) expect(sizes[k] / n).toBeCloseTo(1 / 3, 1);
    gifts.forEach((g, k) => expect(Math.abs(g / at[k] - 0.05)).toBeLessThan(0.006));
    // 95% shared by ten punishments.
    for (const card of PUNISHMENTS) expect(Math.abs(first[card] / n - 0.095)).toBeLessThan(0.006);
    expect(PUNISHMENTS).toHaveLength(10);
  });

  it('is the study’s, card for card, from the same numbers', () => {
    const names = [...PUNISHMENTS, 'gift'];
    // The study keeps its own order of the ten punishments, so only the places in it are compared.
    const [a, b] = [stream({}, 'x', 5), stream({}, 'x', 5)];
    for (let i = 0; i < 3000; i++) expect(dealBoss(a).map((card) => names.indexOf(card))).toEqual(study.dealBoss(b));
  });

  it('leaves out what can no longer happen, and stays equal among the rest', () => {
    // The very last turn of the match: no later turn for a Price Surge or a Bounty.
    const base = setUp({ at: into('p37'), face: 1, star: 't7', last: true });
    const seen: Record<string, number> = {};
    for (let k = 0; k < 400; k++) {
      const t = base.with((play, s) => (play.stars.fill(0), void (play.stars[0] = 1), void (s.streams.boss = { value: k * 7919, draws: 0 })));
      t.roll();
      for (const card of t.play.boss!.faces) seen[card] = (seen[card] ?? 0) + 1;
    }
    expect([seen.surge, seen.bounty]).toEqual([undefined, undefined]);
    // 400 hands of 4 cards on average, shared by the other eight.
    for (const card of PUNISHMENTS.filter((c) => c !== 'surge' && c !== 'bounty')) expect(Math.abs(seen[card] - 190)).toBeLessThan(45);
  });
});

describe('picking a card', () => {
  it('opens another one blind, which may be the gift, and then lets the same player keep or switch', () => {
    const t = landOn('p37').with((play) => void (play.boss!.faces = ['tax', 'gift', 'purge', 'robbery']));
    expect(t.pub.choice).toMatchObject({ kind: 'bossCard', cards: 4, playerId: t.mover });
    expect(t.me(t.mover).choice!.options).toEqual(['pick/0', 'pick/1', 'pick/2', 'pick/3']);
    const shown = new Set<number>();
    for (let k = 0; k < 40; k++) {
      const x = t.with((_, s) => void (s.streams.boss = { value: k * 7919, draws: 0 }));
      x.answer('pick/2');
      expect(x.pub.choice).toMatchObject({ kind: 'bossSwitch', picked: 2, playerId: t.mover });
      const { shown: open } = x.pub.choice as { shown: { at: number; card: BossCard } };
      expect(open.at).not.toBe(2);
      expect(open.card).toBe(['tax', 'gift', 'purge', 'robbery'][open.at]);
      shown.add(open.at);
      expect(x.me(x.mover).choice!.options).toEqual(['keep', ...[0, 1, 3].filter((i) => i !== open.at).map((i) => `pick/${i}`)]);
      // Neither the open card nor the one already held can be taken.
      for (const at of [2, open.at, 4, -1]) expect(x.say(x.mover, `pick/${at}`)).toEqual(no('invalid_option'));
    }
    expect([...shown].sort()).toEqual([0, 1, 3]);
  });

  it('switching gives the other card, and only then are all of them shown', () => {
    const t = nextDraws(landOn('p37').with((play) => void (play.boss!.faces = ['tax', 'gift', 'robbery'])), 'boss', [0, 0.5]);
    t.answer('pick/0');
    expect(t.pub.choice).toMatchObject({ shown: { at: 1, card: 'gift' } });
    t.answer('pick/2');
    expect(last(t, 'bossCard')).toEqual({ type: 'bossCard', faces: ['tax', 'gift', 'robbery'], first: 0, picked: 2 });
    expect(coinsOf(t)).toEqual([5, 15]);
    expect(t.pub.phase).toBe('handoff');
  });

  it('nothing on any screen or phone says what a hidden card is, before or after a restart', () => {
    const t = landOn('p37').with((play) => void (play.boss!.faces = ['donation', 'redistribute', 'purge', 'tax', 'survival']));
    const views = (x: Table) => JSON.stringify([x.pub, ...x.pub.players.map((p) => x.me(p.id))]);
    const leaked = (x: Table) => ['donation', 'redistribute', 'purge', 'survival', 'tax'].filter((card) => views(x).includes(`"${card}"`));
    expect(leaked(t)).toEqual([]);
    expect(leaked(t.restarted())).toEqual([]);
    t.answer('pick/1');
    const { card } = (t.pub.choice as { shown: { card: string } }).shown;
    expect(leaked(t)).toEqual([card]);
    expect(leaked(t.restarted())).toEqual([card]);
  });

  it('belongs to the player who landed there', () => {
    const t = landOn('p37');
    t.show();
    for (const p of t.pub.players.filter((x) => x.id !== t.mover)) {
      expect(t.me(p.id).choice).toBeNull();
      expect(t.try(p.id, { type: 'answer', choiceId: t.me(t.mover).choice!.id, option: 'pick/0' })).toEqual(no('not_your_choice'));
    }
    const { id } = t.me(t.mover).choice!;
    t.answer('pick/0');
    t.show();
    // The first press again, late.
    expect(t.try(t.mover, { type: 'answer', choiceId: id, option: 'pick/1' })).toEqual(no('stale'));
  });

  it('draws nothing again after a restart, a pause or a save that fails', () => {
    const t = landOn('p37');
    const plain = t.with(() => {});
    plain.answer('pick/0');
    const back = t.restarted();
    back.answer('pick/0');
    expect(back.play.boss).toEqual(plain.play.boss);
    t.show();
    const before = t.m.checkpoint();
    const save = t.m.onSave;
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    expect(t.say(t.mover, 'pick/0')).toEqual(no('save_failed'));
    expect(t.m.checkpoint()).toEqual(before);
    t.m.onSave = save;
    t.answer('pick/0');
    expect(t.play.boss).toEqual(plain.play.boss);
    t.answer('keep');
    const again = plain.restarted();
    again.answer('keep');
    expect(again.play.ledger).toEqual(t.play.ledger);
    expect(again.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
  });
});

describe('what each card does', () => {
  it('Redistribution shares out what there is. Debts stay, and what doesn’t divide goes to the lowest teams', () => {
    // 20 + 8 + 0 = 28, so 9 each and one more for the last team, on top of its debt.
    const t = bossGives('redistribute', { players: 6, coins: [20, 8, -3], stars: [0, 0, 0] });
    expect(coinsOf(t)).toEqual([9, 9, 7]);
    // Only the differences moved.
    const moved = t.play.ledger.entries.filter((e) => e.reason === 'redistribute');
    expect(moved.reduce((n, e) => n + e.amount, 0)).toBe(11);
    expect(moved.every((e) => typeof e.from === 'number' && typeof e.to === 'number')).toBe(true);
    const even = bossGives('redistribute', { coins: [12, 12] });
    expect([coinsOf(even), last(even, 'fizzle')]).toEqual([[12, 12], { type: 'fizzle', card: 'redistribute' }]);
  });

  it.each([
    { stars: [2, 0], coins: [15, 15], left: [1, 0], cash: [15, 15] },
    { stars: [0, 1], coins: [15, 15], left: [0, 1], cash: [5, 15] },
    { stars: [0, 0], coins: [4, 15], left: [0, 0], cash: [0, 15] },
    { stars: [0, 0], coins: [-3, 15], left: [0, 0], cash: [-3, 15] },
  ])('Star Robbery with $stars stars and $coins coins', ({ stars, coins, left, cash }) => {
    // Q253: nothing that is carried helps.
    const t = bossGives('robbery', { stars, coins, bags: { 0: [ITEM.insurance, ITEM.shield], 1: [ITEM.insurance] } });
    expect([starsOf(t), coinsOf(t), t.bag(t.pub.turn!.pawn)]).toEqual([left, cash, [ITEM.insurance, ITEM.shield]]);
  });

  it('Heavy Tax takes half from everyone at once, rounded down', () => {
    expect(coinsOf(bossGives('tax', { players: 8, coins: [15, 8, 1, -6] }))).toEqual([8, 4, 1, -6]);
  });

  it('Survival: each team passes or fails on its own, and pays up to 8 once, whatever its size (Q383 A)', () => {
    const fails = (coins: number[], ...ranges: [number, number][]) => bossGives('survival', { players: 7, trio: true, coins }, (t) => nextDraws(t, 'survival', ...ranges));
    const results = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const t = bossGives('survival', { players: 7, trio: true, coins: [15, 5, -2] }, (x) => x.with((_, s) => void (s.streams.survival = { value: k * 104729, draws: 0 })));
      const { teams } = last(t, 'survival') as { teams: { team: number; through: boolean }[] };
      const passed = teamsOf(t).map((x) => teams.find((y) => y.team === x)!.through);
      expect(coinsOf(t)).toEqual([15, 5, -2].map((n, i) => (passed[i] || n < 0 ? n : Math.max(0, n - BOSS_RULES.survivalCoins))));
      results.add(passed.map(Number).join(''));
    }
    // Every combination of three teams, all and none included.
    expect(results.size).toBe(8);
    expect(coinsOf(fails([15, 15, 15], [0, 0.5], [0, 0.5], [0, 0.5]))).not.toBeNull();
  });

  it('Survival comes out as a coin toss for every team', () => {
    const passes = [0, 0, 0];
    const t = landOn('p37', { players: 6 }).with((play) => void (play.boss!.faces = ['survival', 'tax', 'purge']));
    t.answer('pick/0');
    for (let k = 0; k < 400; k++) {
      const x = t.with((_, s) => void (s.streams.survival = { value: k * 15485863, draws: 0 }));
      x.answer('keep');
      (last(x, 'survival') as { teams: { through: boolean }[] }).teams.forEach((y, i) => (passes[i] += Number(y.through)));
    }
    for (const n of passes) expect(Math.abs(n / 400 - 0.5)).toBeLessThan(0.1);
  });

  it('Shuffle only trades the spaces that pawns stand on, and none of them does anything', () => {
    const t = bossGives('shuffle', { players: 6, change: (play, { teams }) => [0, 1].forEach((i) => (play.race.pawns[2 * teams[1] + i] = (['p68', 'p25'] as const)[i])) });
    const spaces = [...t.pub.turn!.before.pawns];
    spaces[t.pub.turn!.pawn] = 'p37';
    expect([...t.play.race.pawns].sort()).toEqual(spaces.sort());
    expect(kinds(t.events).slice(-2)).toEqual(['bossCard', 'warp']);
    expect(t.pub.phase).toBe('handoff');
    expect(coinsOf(t)).toEqual([15, 15, 15]);
    // Whoever stands on the star now may buy it when its own turn begins.
    const star = bossGives('shuffle', { star: QUIET });
    expect(star.play.race.star.waiting.every((p) => star.play.race.pawns[p] === QUIET)).toBe(true);
  });

  it('Shuffle does nothing if every pawn is on the same space', () => {
    const t = bossGives('shuffle', { change: (play, { pawn }) => play.race.pawns.forEach((_, p) => p !== pawn && (play.race.pawns[p] = 'p37')) });
    expect(last(t, 'fizzle')).toEqual({ type: 'fizzle', card: 'shuffle' });
  });

  it('Forced Donation goes from the richest to the poorest, for 20 to 50 percent, and can pay off a debt', () => {
    const percents = new Set<number>();
    for (let k = 0; k < 120; k++) {
      const t = bossGives('donation', { players: 6, coins: [12, 40, -5] }, (x) => x.with((_, s) => void (s.streams.bossEffects = { value: k * 7919, draws: 0 })));
      const { percent, from, to } = last(t, 'donation') as { percent: number; from: number; to: number };
      expect([from, to]).toEqual([teamsOf(t)[1], teamsOf(t)[2]]);
      percents.add(percent);
      const gift = Math.floor((40 * percent) / 100);
      expect(coinsOf(t)).toEqual([12, 40 - gift, -5 + gift]);
    }
    expect([Math.min(...percents), Math.max(...percents)]).toEqual([20, 50]);
    // Tied teams are drawn by lot, and with everyone level there is nothing to do.
    const givers = new Set(Array.from({ length: 30 }, (_, k) => (last(bossGives('donation', { players: 6, coins: [20, 20, 1] }, (x) => x.with((_p, s) => void (s.streams.bossEffects = { value: k * 7919, draws: 0 }))), 'donation') as { from: number }).from));
    expect(givers.size).toBe(2);
    expect(last(bossGives('donation', { coins: [9, 9] }), 'fizzle')).toEqual({ type: 'fizzle', card: 'donation' });
    expect(last(bossGives('donation', { coins: [0, -4] }), 'fizzle')).toEqual({ type: 'fizzle', card: 'donation' });
  });

  it('Inventory Purge takes one random item from every bag that has any, and only its team hears which', () => {
    const t = bossGives('purge', { bags: { 0: [ITEM.shield, ITEM.portal, ITEM.stride], 2: [ITEM.gust] } });
    const { pawn, team } = t.pub.turn!;
    const rival = teamsOf(t)[1];
    expect([t.bag(pawn).length, t.bag(pawn ^ 1).length, t.bag(2 * rival).length, t.bag(2 * rival + 1).length]).toEqual([2, 0, 0, 0]);
    expect(last(t, 'purge')).toEqual({ type: 'purge', pawns: [pawn, 2 * rival].sort((a, b) => a - b) });
    expect(t.me(t.pub.teams[rival].members[0]).bagLog.join()).toContain('Gust');
    expect(JSON.stringify([t.pub, t.me(t.pub.teams[team].members[0])])).not.toContain('Gust');
    expect(last(bossGives('purge'), 'fizzle')).toEqual({ type: 'fizzle', card: 'purge' });
  });

  it('Lucky Escape is a free star, and the one on the board stays', () => {
    const t = bossGives('gift');
    expect([starsOf(t), coinsOf(t), t.pub.star]).toEqual([[1, 0], [15, 15], { site: 't7', price: 15, ordinary: 15, next: null }]);
  });

  it('every card has a name, a text, and ends the turn or opens the auction', () => {
    for (const card of Object.keys(BOSS_CARDS) as BossCard[]) {
      const t = bossGives(card, { players: 6, bags: { 0: [ITEM.stride] }, coins: [10, 20, 30] });
      expect(t.pub.phase, card).toBe(card === 'auction' ? 'auction' : 'handoff');
      expect(t.play.boss, card).toBeNull();
    }
  });
});

describe('Price Surge (Q253)', () => {
  it.each([4, 6, 10])('doubles the price from the next turn on for four trips around the table, and then it is over (%i players)', (players) => {
    let t = bossGives('surge', { players });
    const { turnId } = t.pub.turn!;
    const until = turnId + 4 * t.pub.order.length;
    expect(t.pub.surge).toEqual({ until });
    expect(t.pub.star).toMatchObject({ price: 30, ordinary: 15 });
    while (t.pub.turn!.turnId < until) {
      t = quietTurn(t);
      expect([t.pub.turn!.turnId, t.pub.star!.price]).toEqual([t.pub.turn!.turnId, 30]);
      expect(t.pub.turn!.before.surge).toEqual({ until });
    }
    t = quietTurn(t);
    expect(t.pub.turn!.turnId).toBe(until + 1);
    expect([t.pub.surge, t.pub.star!.price, t.pub.star!.ordinary]).toEqual([null, 15, 15]);
  });

  it('another one only starts the time again', () => {
    const t = bossGives('surge', { change: (play) => void (play.surge = { until: play.turn.turnId + 3 }) });
    expect([t.pub.surge!.until, t.pub.star!.price]).toEqual([t.pub.turn!.turnId + 8, 30]);
  });

  const buying = (cash: number, items: number[] = []) => {
    const base = setUp({ at: into('t7'), face: 1, star: 't7', cash });
    const t = base.with((play) => void (play.surge = { until: play.turn.turnId + 5 })).carrying({ [base.pub.turn!.pawn]: items });
    t.roll();
    if (t.pub.choice?.kind === 'walk') t.answer('walk');
    return t;
  };
  it('the first sale costs double and ends it. The next star costs the usual 2 more', () => {
    const t = buying(40);
    expect(t.pub.choice).toMatchObject({ kind: 'star', price: 30 });
    t.answer('buy');
    // The space is Blue, which pays 3 before anyone buys.
    expect(coinsOf(t)[0]).toBe(13);
    expect([t.pub.surge, t.pub.star!.price, t.pub.star!.ordinary]).toEqual([null, 17, 17]);
    expect([26, 27].map((cash) => buying(cash).pub.choice?.kind)).toEqual([undefined, 'star']);
  });

  it('a Counterfeit Coin takes half of the doubled price', () => {
    const t = nextDraws(buying(12, [ITEM.counterfeit]), 'powers', [0.25, 1]);
    expect(t.me(t.mover).choice).toMatchObject({ kind: 'star', half: 15, options: ['half', 'pass'] });
    t.answer('half');
    expect([coinsOf(t)[0], t.pub.surge, t.pub.star!.price]).toEqual([0, null, 17]);
  });

  it('passing on the star leaves it running, also through a restart', () => {
    const t = buying(40);
    t.answer('pass');
    expect(t.restarted().pub).toMatchObject({ surge: t.pub.surge!, star: { price: 30, ordinary: 15 } });
  });

  it('casino and Duel limits go by the ordinary price', () => {
    const wager = (surge: boolean) => {
      const t = setUp({ at: 'p28', face: 2, star: 't7', cash: 60 }).with((play) => void (play.surge = surge ? { until: 50 } : null));
      t.roll();
      t.answer('p29');
      return t.me(t.mover).choice!.options;
    };
    expect(wager(true)).toEqual(wager(false));
    const duel = (surge: boolean) => {
      const t = landOn('p69', { coins: [60, 60], change: (play) => void (play.surge = surge ? { until: 50 } : null) });
      while (['rival', 'stake'].includes(t.pub.choice?.kind ?? '')) t.answer(t.pub.choice!.kind === 'rival' ? t.me(t.mover).choice!.options[0] : 'stake/coins');
      return [t.pub.choice?.kind, t.me(t.pub.choice!.playerId).choice!.options];
    };
    expect(duel(true)).toEqual(duel(false));
    expect(duel(true)[0]).toBe('raise');
  });
});

describe('Bounty (Q384 A)', () => {
  const marked = (t: Table) => t.pub.bounty!.marked.map((x) => teamsOf(t).indexOf(x)).sort();

  it('marks the leader or everyone tied in front, for two trips around the table, whatever happens after', () => {
    let t = bossGives('bounty', { players: 6, stars: [0, 2, 1] });
    expect(marked(t)).toEqual([1]);
    const until = t.pub.turn!.turnId + 6;
    expect(t.pub.bounty!.until).toBe(until);
    const targets = t.pub.bounty!.marked;
    t = t.with((play) => void play.stars.reverse());
    while (t.pub.turn!.turnId < until) {
      t = quietTurn(t);
      expect(t.pub.bounty).toEqual({ marked: targets, until });
    }
    expect(quietTurn(t).pub.bounty).toBeNull();
    expect(marked(bossGives('bounty', { players: 6, stars: [1, 1, 0], coins: [20, 20, 90] }))).toEqual([0, 1]);
    expect(marked(bossGives('bounty', { players: 6, stars: [1, 1, 0], coins: [20, 21, 90] }))).toEqual([1]);
  });

  it('a new one replaces the old one completely', () => {
    const t = bossGives('bounty', { players: 6, stars: [0, 0, 3], change: (play, { teams }) => void (play.bounty = { marked: [teams[1]], until: play.turn.turnId + 1 }) });
    expect(marked(t)).toEqual([2]);
    expect(t.pub.bounty!.until).toBe(t.pub.turn!.turnId + 6);
  });

  it('can’t be dealt while everybody is level', () => {
    const t = landOn('p37', { coins: [15, 15] });
    expect(leaders(t.play)).toHaveLength(2);
    const base = setUp({ at: into('p37'), face: 1, star: 't7' });
    for (let k = 0; k < 200; k++) {
      const x = base.with((play, s) => (play.stars.fill(0), void (s.streams.boss = { value: k * 7919, draws: 0 })));
      x.roll();
      expect(x.play.boss!.faces).not.toContain('bounty');
    }
  });

  /** One Duel for coins against a marked rival, which the team that lands wins or loses. */
  const duel = (marks: number[], won: boolean, stars: number[] = [0, 1]) => {
    let t = landOn('p69', { coins: [20, 20], stars, change: (play, { teams }) => void (play.bounty = { marked: marks.map((i) => teams[i]), until: 99 }) });
    t = nextDraws(t, 'duelContests', won ? [0, 0.5] : [0.5, 1]);
    t.keepBetting = false;
    while (t.pub.phase === 'choice') {
      const { kind } = t.pub.choice!;
      const { options } = t.me(t.pub.choice!.playerId).choice!;
      t.answer(kind === 'stake' ? 'stake/coins' : kind === 'raise' ? 'keep' : options[0]);
      if (kind !== 'raise') t = nextDraws(t, 'duelContests', won ? [0, 0.5] : [0.5, 1]);
    }
    return t;
  };
  const bounties = (t: Table) => t.play.ledger.entries.filter((e) => e.reason === 'bounty').map((e) => [e.from ?? null, teamsOf(t).indexOf(e.to as number), e.amount]);

  it('the bank pays the winner of a Duel against a marked team 10 coins, once, on top of the stake', () => {
    for (const won of [true, false]) {
      const t = duel([won ? 1 : 0], won);
      expect(t.play.contests.at(-1)!.won).toBe(won);
      expect(bounties(t)).toEqual([[null, won ? 0 : 1, 10]]);
      const { amount } = t.play.contests.at(-1)!.stake as { amount: number };
      expect(coinsOf(t)).toEqual(won ? [20 + amount + 10, 20 - amount] : [20 - amount, 20 + amount + 10]);
      expect(bounties(t.restarted())).toHaveLength(1);
    }
  });

  it('pays nothing when the marked team wins, and marked teams can’t collect from each other', () => {
    expect(bounties(duel([1], false))).toEqual([]);
    expect(bounties(duel([0, 1], true))).toEqual([]);
    expect(bounties(duel([0, 1], false))).toEqual([]);
  });

  it('counts for a Star Challenge as well, whoever starts it', () => {
    const base = setUp({ at: QUIET, face: 1, star: 't7', cash: 20 });
    for (const won of [true, false]) {
      let t = base.with((play) => {
        const { team } = currentMove(play);
        play.stars.fill(1);
        play.bounty = { marked: [won ? 1 - team : team], until: 99 };
      });
      t = t.carrying({ [t.pub.turn!.pawn]: [ITEM.starChallenge] });
      const { targets } = t.me(t.mover).usable[0];
      expect(t.use(ITEM.starChallenge, targets[0])).toEqual({ ok: true });
      for (t.show(); t.pub.choice?.kind === 'defend'; t.show()) t.m.tick(t.pub.endsAt!);
      const contest = t.play.contests.at(-1)!;
      expect(contest.type).toBe('starChallenge');
      expect(bounties(t)).toEqual(contest.won === won ? [[null, won ? 0 : 1, 10]] : []);
    }
  });
});

it('the hand and everything after it come from sequences of their own', () => {
  const t = landOn('p37', { bags: { 0: [ITEM.stride] } }).with((play) => void (play.boss!.faces = ['purge', 'tax', 'robbery']));
  const before = t.m.checkpoint().streams;
  t.answer('pick/0');
  t.answer('keep');
  const after = t.m.checkpoint().streams;
  expect(Object.keys(after).filter((k) => after[k].draws !== (before[k]?.draws ?? 0)).sort()).toEqual(['boss', 'bossEffects']);
  expect(bossStream({}, 1)()).toBe(bossStream({}, 1)());
});

it.each(ROSTERS)('every card works for %i players (trio: %s)', (players, trio) => {
  for (const card of Object.keys(BOSS_CARDS) as BossCard[]) {
    const t = bossGives(card, { players, trio, coins: [12, 20, -4, 0, 7], stars: [1, 2, 0, 0, 1], bags: { 0: [ITEM.stride], 3: [ITEM.shield] } });
    if (card === 'auction') t.closeAuction();
    expect(t.pub.phase).toBe('handoff');
    expect(Math.min(...t.pub.teams.map((x) => x.coins))).toBeGreaterThanOrEqual(-4);
    expect(player(t, 0)).toBeTruthy();
    t.step();
  }
});
