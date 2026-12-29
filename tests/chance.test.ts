import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { exchangeWorks, possibleExchange } from '../src/engine/chance';
import { stream } from '../src/engine/foundation/streams';
import { currentMove } from '../src/engine/play';
import { ALL_STARS, cellAt, CHANCE_RULES, EXCHANGE_REEL, EXCHANGES, type Deal, type Reel } from '../src/shared/chance';
import { ITEM } from '../src/shared/items';
import { coinsOf, landOn, nextDraws, type Place, starsOf, teamsOf } from './newSpaces';
import { ROSTERS, Table } from './table';

const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
const last = (t: Table, type: string) => t.events.filter((e) => e.type === type).at(-1);
const STEP = CHANCE_RULES.stepMs;

const reelOf = (t: Table): Reel => {
  if (t.pub.choice?.kind !== 'reel') throw new Error(`no reel but ${t.pub.choice?.kind ?? t.pub.phase}`);
  return t.pub.choice.reel;
};
const dealOf = (t: Table): Deal => (t.pub.choice as unknown as { deal: Deal }).deal;
/** Presses at `at` on the match's clock, which the server hears about `late` milliseconds later. */
const press = (t: Table, at: number, late = 0, id = t.pub.choice!.playerId, reelId = t.me(id).choice?.id ?? 'x') =>
  t.m.playerCommand(id, { commandId: `press/${at}/${late}/${id}/${t.m.version}`, command: { type: 'stopReel', reelId, at } }, at + late);

/** Plays Chance to the end: the first team, the exchange and the second team by place in the turn order from the one that moves. */
function chance(from: number, exchange: number, to: number, place: Place = {}): Table {
  const t = landOn('p25', place);
  const teams = teamsOf(t);
  expect(t.stop(teams[from])).toEqual(ok);
  expect(t.stop(exchange)).toEqual(ok);
  if (t.pub.choice?.kind === 'nominate') t.answer(t.me(t.pub.choice.playerId).choice!.options[0]);
  if (t.pub.choice?.kind === 'reel') expect(t.stop(teams[to])).toEqual(ok);
  return t;
}

describe('stopping a reel', () => {
  it('starts at the same moment on every screen, once they have caught up, and has no deadline', () => {
    const t = landOn('p25', { players: 6 });
    const { readyAt } = t.pub.turn!;
    expect(reelOf(t)).toMatchObject({ name: 'from', cells: [0, 1, 2], startedAt: readyAt });
    expect(press(t, t.m.clock + 1)).toEqual(no('still_moving'));
    t.show();
    expect(t.pub.endsAt).toBeNull();
    const before = t.m.checkpoint();
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect(t.pub.choice).toMatchObject({ kind: 'reel' });
    expect(t.m.checkpoint().play).toEqual(before.play);
  });

  it('gives exactly the entry that shows at the press, for every entry, from its first to its last millisecond', () => {
    const t = landOn('p25', { players: 10 });
    t.show();
    t.stop();
    t.show();
    const reel = reelOf(t);
    expect(reel).toMatchObject({ name: 'exchange', cells: EXCHANGE_REEL });
    for (let k = 0; k < reel.cells.length + 3; k++)
      for (const ms of [0, 1, STEP - 1]) {
        const at = reel.startedAt + k * STEP + ms;
        const x = t.with(() => {});
        expect(press(x, at)).toEqual(ok);
        expect((last(x, 'reel') as { deal: Deal }).deal.exchange).toBe(reel.cells[(reel.first + k) % reel.cells.length]);
        expect(reel.cells[cellAt(reel, at)]).toBe(reel.cells[(reel.first + k) % reel.cells.length]);
      }
  });

  it('nothing but the press decides: other random sequences, the wait and the message’s delay change nothing', () => {
    const t = landOn('p25', { players: 8 });
    t.show();
    const { startedAt } = reelOf(t);
    const got = (late: number, seed: number) => {
      const x = t.with((_, s) => void (s.seed += seed));
      expect(press(x, startedAt + 5 * STEP + 100, late)).toEqual(ok);
      return (last(x, 'reel') as { deal: Deal }).deal.from;
    };
    const first = got(0, 0);
    for (const late of [1, 80, 400, 999, CHANCE_RULES.lateMs]) for (const seed of [0, 1, 99]) expect(got(late, seed)).toBe(first);
  });

  it('refuses a press from too long ago or from the future, and runs on', () => {
    const t = landOn('p25', { players: 6 });
    t.show();
    const { startedAt } = reelOf(t);
    const now = startedAt + 9000;
    t.m.tick(now);
    const id = t.pub.choice!.playerId;
    const send = (at: unknown) => t.try(id, { type: 'stopReel', reelId: t.me(id).choice!.id, at });
    const before = t.m.checkpoint();
    expect(send(t.m.clock - CHANCE_RULES.lateMs - 1)).toEqual(no('press_late'));
    expect(send(t.m.clock + CHANCE_RULES.earlyMs + 1)).toEqual(no('invalid_press'));
    for (const at of [NaN, Infinity, 'now', null, undefined]) expect(send(at)).toEqual(no('invalid_press'));
    expect(t.m.checkpoint()).toEqual(before);
    expect(send(t.m.clock + CHANCE_RULES.earlyMs)).toEqual(ok);
  });

  it('a press that seems to come from before it began counts as its first entry', () => {
    const t = landOn('p25', { players: 6 });
    t.show();
    const { startedAt, cells, first } = reelOf(t);
    expect(press(t, startedAt - 90, 90)).toEqual(ok);
    expect((last(t, 'reel') as { deal: Deal }).deal.from).toBe(cells[first]);
  });

  it('takes no result from the phone', () => {
    const t = landOn('p25', { players: 6 });
    t.show();
    const { startedAt, cells, first } = reelOf(t);
    t.m.tick(startedAt);
    const id = t.mover;
    const { id: reelId } = t.me(id).choice!;
    const other = cells.find((c) => c !== cells[first])!;
    expect(t.me(id).choice!.options).toEqual([]);
    expect(t.try(id, { type: 'answer', choiceId: reelId, option: String(other) })).toMatchObject({ ok: false });
    expect(t.try(id, { type: 'stopReel', reelId, at: startedAt, result: other, cell: other })).toEqual(ok);
    expect((last(t, 'reel') as { deal: Deal }).deal.from).toBe(cells[first]);
  });

  it('a second press, or one meant for the last reel, stops nothing', () => {
    const t = landOn('p25', { players: 6 });
    t.show();
    const { startedAt } = reelOf(t);
    const id = t.mover;
    const reelId = t.me(id).choice!.id;
    const command = { commandId: 'once', command: { type: 'stopReel', reelId, at: startedAt + 300 } };
    expect(t.m.playerCommand(id, command, startedAt + 300)).toEqual(ok);
    expect(t.m.playerCommand(id, command, startedAt + 320)).toEqual({ ok: true, duplicate: true });
    t.show();
    expect(reelOf(t).name).toBe('exchange');
    const before = t.m.checkpoint();
    expect(press(t, t.m.clock, 0, id, reelId)).toEqual(no('stale'));
    expect(t.m.checkpoint().play).toEqual(before.play);
  });

  it('only the player it belongs to can stop it, or a teammate the host allows while they are away', () => {
    const t = landOn('p25', { players: 6 });
    t.show();
    const id = t.mover;
    const mate = t.pub.teams[t.pub.turn!.team].members.find((x) => x !== id)!;
    const reelId = t.me(id).choice!.id;
    for (const p of t.pub.players.filter((x) => x.id !== id)) {
      expect(t.me(p.id).actions).not.toContain('stopReel');
      expect(press(t, t.m.clock, 0, p.id, reelId)).toEqual(no('not_your_choice'));
    }
    t.m.setPlayerConnected(id, false, t.m.clock);
    expect(t.pub.recovery).toEqual([{ playerId: id, what: 'decision', helpers: [mate], allowed: false }]);
    t.host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
    expect(t.me(mate).actions).toEqual(['stopReel']);
    expect(press(t, t.m.clock, 0, mate, reelId)).toEqual(ok);
    // It covered that one reel.
    t.show();
    expect(t.pub.recovery).toMatchObject([{ playerId: id, allowed: false }]);
  });

  it('stands still in a pause and goes on from the same entry', () => {
    const t = landOn('p25', { players: 6 });
    t.show();
    const { startedAt } = reelOf(t);
    t.m.tick(startedAt + 1000);
    t.host({ type: 'pause' });
    const at = cellAt(reelOf(t), t.pub.pausedAt!);
    expect(press(t, t.m.clock)).toEqual(no('paused'));
    t.m.tick(t.m.clock + 77_777);
    t.host({ type: 'resume' });
    expect(cellAt(reelOf(t), t.m.clock)).toBe(at);
    expect(reelOf(t).startedAt).toBe(startedAt + 77_777);
    // A press from before the pause can't count for a moment that never showed.
    expect(press(t, t.m.clock)).toEqual(ok);
    expect((last(t, 'reel') as { deal: Deal }).deal.from).toBe(reelOf(landOn('p25', { players: 6 })).cells[at]);
  });

  it.each(['from', 'exchange', 'nominate', 'to'] as const)('survives a restart and a failed save during %s, and starts nothing over', (stage) => {
    const t = landOn('p25', { players: 6 });
    if (stage !== 'from') t.stop();
    if (stage !== 'from' && stage !== 'exchange') t.stop();
    if (stage === 'to') t.answer(t.me(t.pub.choice!.playerId).choice!.options[0]);
    t.show();
    t.m.tick(t.m.clock + 1300);
    const back = t.restarted();
    expect(back.play.chance).toMatchObject({ deal: t.play.chance!.deal, next: t.play.chance!.next });
    if (stage !== 'nominate') expect([reelOf(back).cells, cellAt(reelOf(back), back.m.clock)]).toEqual([reelOf(t).cells, cellAt(reelOf(t), back.m.clock)]);
    expect(back.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
    const before = t.m.checkpoint();
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    const go = (x: Table) => (stage === 'nominate' ? x.say(x.pub.choice!.playerId, x.me(x.pub.choice!.playerId).choice!.options[1]) : x.stop());
    expect(go(t)).toEqual(no('save_failed'));
    expect(t.m.checkpoint()).toEqual(before);
    t.m.onSave = null;
    for (const x of [t, back]) {
      expect(go(x)).toEqual(ok);
      for (x.show(); x.pub.phase === 'choice'; x.show()) x.step();
    }
    expect(last(back, 'reel')).toBeTruthy();
    expect(back.play.chance).toBeNull();
  });
});

describe('who does what', () => {
  it('the player who landed there stops two reels, and then the first team names anyone of its own for the last', () => {
    const t = landOn('p25', { players: 7, trio: true });
    const mover = t.mover;
    const trio = t.pub.teams.findIndex((x) => x.members.length === 3);
    expect(t.stop(trio)).toEqual(ok);
    expect(reelOf(t).name).toBe('exchange');
    expect(t.pub.choice!.playerId).toBe(mover);
    t.stop();
    t.show();
    const { members } = t.pub.teams[trio];
    expect(t.pub.choice).toMatchObject({ kind: 'nominate', deal: { by: mover, from: trio, stopper: null } });
    for (const p of t.pub.players) {
      const mine = members.includes(p.id);
      expect(t.me(p.id).choice ? [...t.me(p.id).choice!.options].sort() : null).toEqual(mine ? members.map((id) => `name/${id}`).sort() : null);
    }
    const [a, b, c] = members;
    const { id } = t.me(a).choice!;
    const outsider = t.pub.players.find((p) => !members.includes(p.id))!.id;
    expect(t.try(outsider, { type: 'answer', choiceId: id, option: `name/${a}` })).toEqual(no('not_your_choice'));
    expect(t.say(b, `name/${outsider}`)).toEqual(no('invalid_option'));
    // Any of them may, and it may be somebody else.
    expect(t.say(b, `name/${c}`)).toEqual(ok);
    t.show();
    expect(t.pub.choice).toMatchObject({ kind: 'reel', playerId: c, deal: { stopper: c } });
    expect(reelOf(t).cells).toEqual([0, 1, 2].filter((x) => x !== trio));
    expect(press(t, t.m.clock, 0, b, t.me(c).choice!.id)).toEqual(no('not_your_choice'));
    expect(t.stop()).toEqual(ok);
    expect(t.play.chance).toBeNull();
  });

  it('nobody has to be named on a team of one, or with only two teams', () => {
    const solo = landOn('p25', { players: 5 });
    const one = solo.pub.teams.findIndex((x) => x.members.length === 1);
    solo.stop(one);
    solo.stop(0);
    solo.show();
    expect(solo.pub.choice).toMatchObject({ kind: 'reel', playerId: solo.pub.teams[one].members[0], reel: { name: 'to' } });
    const two = landOn('p25', { players: 4 });
    two.stop(teamsOf(two)[0]);
    two.stop(0);
    expect(two.pub.phase).toBe('handoff');
    expect(coinsOf(two)).toEqual([5, 25]);
  });

  it('while some of the first team are away, whoever is there can name someone', () => {
    const t = landOn('p25', { players: 6 });
    const from = teamsOf(t)[1];
    t.stop(from);
    t.stop();
    t.show();
    const [a, b] = t.pub.teams[from].members;
    t.m.setPlayerConnected(a, false, t.m.clock);
    expect([t.pub.waitingFor, t.pub.recovery]).toEqual([[b], []]);
    t.m.setPlayerConnected(b, false, t.m.clock);
    expect(t.pub.recovery.map((x) => x.playerId).sort()).toEqual([a, b].sort());
    t.m.setPlayerConnected(b, true, t.m.clock);
    expect(t.say(b, `name/${b}`)).toEqual(ok);
  });
});

describe('the exchange reel', () => {
  it('has the study’s shares, and spreads the same entries apart', () => {
    const counts = [0, 1, 2, 3, 4, 5].map((x) => EXCHANGE_REEL.filter((y) => y === x).length);
    expect(counts.map((n) => 5 * n)).toEqual([30, 20, 15, 15, 10, 10]);
    EXCHANGE_REEL.forEach((x, i) => expect(EXCHANGE_REEL[(i + 1) % 20] === x && x !== 0).toBe(false));
    expect(EXCHANGES).toHaveLength(7);
  });

  it('has all stars on it in about 1% of games of Chance, and then only if the player stops there', () => {
    let rare = 0;
    const t = landOn('p25', { players: 6 });
    t.show();
    for (let k = 0; k < 4000; k++) rare += Number(stream({}, 'chanceInclusion', k * 9391 + 2861)() < CHANCE_RULES.rareChance / 100);
    expect(rare).toBeGreaterThan(15);
    expect(rare).toBeLessThan(70);
    const on = nextDraws(t, 'chanceInclusion', [0, 0.0099]);
    on.stop();
    expect(reelOf(on).cells).toHaveLength(21);
    expect(reelOf(on).cells.filter((x) => x === ALL_STARS)).toHaveLength(1);
    const off = nextDraws(t, 'chanceInclusion', [0.0101, 1]);
    off.stop();
    expect(reelOf(off).cells).toEqual(EXCHANGE_REEL);
  });
});

describe('the exchanges', () => {
  const three = { players: 6 };
  it.each<[string, number, number[], number[]]>([
    ['give 10', 0, [15, 20, 8], [5, 20, 18]],
    ['give 10 with less', 0, [6, 20, -4], [0, 20, 2]],
    ['give half', 1, [15, 20, 8], [8, 20, 15]],
    ['swap wallets', 2, [15, 20, 8], [8, 20, 15]],
    ['swap wallets with a debt, which stays', 2, [-3, 20, 8], [5, 20, 0]],
  ])('%s', (_, exchange, coins, after) => {
    const t = chance(0, exchange, 2, { ...three, coins });
    expect(coinsOf(t)).toEqual(after);
    expect(last(t, 'exchange')).toBeUndefined();
    expect(t.play.ledger.entries.filter((e) => e.reason === 'chance')).toHaveLength(1);
  });

  it('works between two teams that did nothing, and never touches the one that landed', () => {
    const t = chance(1, 0, 2, { ...three, coins: [15, 20, 8] });
    expect(coinsOf(t)).toEqual([15, 10, 18]);
  });

  it('give an item: one at random, into the emptier bag, and only the two teams hear which', () => {
    const t = chance(0, 3, 1, { ...three, bags: { 0: [ITEM.shield], 2: [ITEM.gust] } });
    const [a, b] = teamsOf(t);
    const { pawn } = t.pub.turn!;
    expect([t.bag(pawn), t.bag(2 * a + 1 - (pawn & 1)), t.bag(2 * b), t.bag(2 * b + 1)]).toEqual([[], [], [ITEM.gust], [ITEM.shield]]);
    expect(JSON.stringify([t.pub, t.me(t.pub.teams[teamsOf(t)[2]].members[0])])).not.toContain('Shield');
    expect(t.me(t.pub.teams[b].members[0]).bagLog.join()).toContain('Shield');
  });

  it('swap bags: everything, pawn for pawn', () => {
    const t = chance(0, 4, 1, { ...three, bags: { 0: [ITEM.shield, ITEM.stride], 1: [ITEM.portal], 2: [ITEM.gust] } });
    const { pawn, team } = t.pub.turn!;
    const b = teamsOf(t)[1];
    const theirs = [t.bag(2 * b), t.bag(2 * b + 1)];
    const mine = [t.bag(2 * team), t.bag(2 * team + 1)];
    expect(theirs[pawn & 1]).toEqual([ITEM.shield, ITEM.stride]);
    expect(theirs[1 - (pawn & 1)]).toEqual([ITEM.portal]);
    expect(mine).toEqual([[ITEM.gust], []]);
    expect(last(t, 'bags')).toMatchObject({ whole: true, named: [] });
  });

  it('give a star, and swap all stars, also with a team that has none', () => {
    expect(starsOf(chance(0, 5, 2, { ...three, stars: [2, 0, 0] }))).toEqual([1, 0, 1]);
    let t = nextDraws(landOn('p25', { ...three, stars: [0, 1, 4] }), 'chanceInclusion', [0, 0.0099]);
    const teams = teamsOf(t);
    t.stop(teams[0]);
    t.stop(ALL_STARS);
    t = t.with(() => {});
    t.answer(t.me(t.pub.choice!.playerId).choice!.options[0]);
    t.stop(teams[2]);
    expect(starsOf(t)).toEqual([4, 1, 0]);
    expect(t.play.ledger.entries.some((e) => e.reason === 'star')).toBe(false);
  });

  it('an impossible one becomes another ordinary one between the same two teams, and says so', () => {
    const met = new Set<number>();
    for (let k = 0; k < 40; k++) {
      const t = landOn('p25', { ...three, coins: [15, 3, 15], stars: [0, 1, 0] }, (s) => void (s.streams.chanceExchanges = { value: k * 7919, draws: 0 }));
      const teams = teamsOf(t);
      t.stop(teams[0]);
      t.stop(5);
      t.answer(t.me(t.pub.choice!.playerId).choice!.options[0]);
      t.stop(teams[1]);
      const { got, deal } = last(t, 'exchange') as { got: number; deal: Deal };
      expect(deal).toMatchObject({ from: teams[0], to: teams[1], exchange: 5 });
      // Without a star or an item it can only be about coins.
      expect([0, 1, 2]).toContain(got);
      expect(coinsOf(t)).toEqual({ 0: [5, 13, 15], 1: [8, 10, 15], 2: [3, 15, 15] }[got]);
      expect(starsOf(t)).toEqual([0, 1, 0]);
      met.add(got);
    }
    expect(met.size).toBe(3);
  });

  it('nothing at all happens if no exchange is possible', () => {
    const t = chance(0, 0, 1, { ...three, coins: [0, -5, 15] });
    expect(last(t, 'exchange')).toMatchObject({ got: null });
    expect([coinsOf(t), t.pub.phase]).toEqual([[0, -5, 15], 'handoff']);
  });

  it('is possible exactly where the study says, except for what would change nothing (Q254)', () => {
    const base = landOn('p25', three);
    const draw = stream({}, 'x', 8);
    const pick = (n: number) => Math.floor(draw() * n);
    let compared = 0;
    for (let k = 0; k < 400; k++) {
      const { play } = base;
      play.ledger.cash = play.ledger.cash.map(() => pick(5) - 2);
      play.stars = play.stars.map(() => pick(3));
      play.inv.bags = play.inv.bags.map((_, p) => Array.from({ length: pick(4) }, (_x, i) => ({ uid: 100 * p + i, id: 1, since: 1 })));
      const f = { coins: play.ledger.cash, scores: play.stars, counts: play.inv.bags.map((b) => b.length) };
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]])
        for (let x = 0; x <= 6; x++) {
          const theirs = study.legalExchange(f, a, b, x, draw) === x;
          const ours = exchangeWorks(play, a, b, x);
          if (ours) expect(theirs, `${x} ${JSON.stringify(f)}`).toBe(true);
          if (theirs && !ours) expect([1, 2, 4, 6]).toContain(x);
          compared += Number(ours === theirs);
        }
    }
    expect(compared).toBeGreaterThan(7000);
  });

  it('chooses again by the reel’s own shares', () => {
    const { play } = landOn('p25', { ...three, coins: [40, 10, 10], stars: [0, 1, 1], bags: { 0: [ITEM.stride] } });
    const [a, b] = play.opening.order.slice(play.opening.order.indexOf(currentMove(play).team)).concat(play.opening.order);
    const draw = stream({}, 'x', 4);
    const met: Record<number, number> = {};
    for (let k = 0; k < 20_000; k++) {
      const got = possibleExchange(play, a, b, 5, draw)!;
      met[got] = (met[got] ?? 0) + 1;
    }
    expect(Object.keys(met)).toEqual(['0', '1', '2', '3', '4']);
    [6, 4, 3, 3, 2].forEach((n, x) => expect(Math.abs(met[x] / 20_000 - n / 18)).toBeLessThan(0.015));
  });
});

it.each(ROSTERS)('every exchange works for %i players (trio: %s)', (players, trio) => {
  for (let exchange = 0; exchange < 6; exchange++) {
    const t = chance(0, exchange, 1, { players, trio, coins: [20, 11], stars: [1, 0], bags: { 0: [ITEM.stride], 3: [ITEM.shield] } });
    expect(last(t, 'exchange')).toBeUndefined();
    expect(t.pub.phase).toBe('handoff');
  }
});
