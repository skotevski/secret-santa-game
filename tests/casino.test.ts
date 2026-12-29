import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyEvent } from '../src/client/greybox/board/playback';
import { CASINO, doorFor, offerCredit, redeemTicket } from '../src/engine/casino';
import { moneyAwards } from '../src/engine/foundation/awards';
import { closeRound, openLedger, post } from '../src/engine/foundation/ledger';
import { fewestSteps } from '../src/engine/foundation/reach';
import { stream } from '../src/engine/foundation/streams';
import { MatchEngine } from '../src/engine/match';
import { choiceId as idOf, sceneNow } from '../src/engine/play';
import { drawCreditGame, drawGame, playCredit, playGame, playTicket } from '../src/engine/simulatedCasino';
import { worthHaving } from '../src/engine/worth';
import { distancesTo, exitsFrom, kindOf, START, type SpaceId } from '../src/shared/board';
import { CASINO_GAMES, CASINO_POOL, CASINO_RULES, casinoDoor, CREDIT_RISKS, creditRoom, invitationRate, stakeLadder, stakesFor, type CreditPays } from '../src/shared/casino';
import { ITEM } from '../src/shared/items';
import { atShop, ROSTERS, setUp, sides, Table } from './table';

/** The Boss, the Trickster and Chance can upset anything. A test that sets `quiet.on` asks what the older rules say when none of them is near. */
const quiet = vi.hoisted(() => ({ on: false }));
vi.mock('../src/engine/upsets', async (real) => {
  const { isUpset, toUpset } = await real<typeof import('../src/engine/upsets')>();
  return { isUpset: (space: string) => !quiet.on && isUpset(space), toUpset: (space: string) => (quiet.on ? Infinity : toUpset(space)) };
});
afterEach(() => void (quiet.on = false));

const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const { categories } = require('../docs/round-39/competition.cjs');

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });

// ---------- setting the scene ----------

type Range = [from: number, to: number];
const ANY: Range = [0, 1];
/** The same match with the next numbers of a random sequence in these ranges. */
const fix = (t: Table, name: string, ranges: Range[]) =>
  t.with((_, s) => {
    for (let value = 0; ; value++) {
      const next = stream({ x: { value, draws: 0 } }, 'x', 0);
      if (ranges.every(([from, to]) => ((n) => n >= from && n < to)(next()))) return void (s.streams[name] = { value, draws: 0 });
    }
  });
const gameAt = (i: number): Range => [i / 5, (i + 1) / 5];
const WIN: Range = [0, 0.19];
const LOSE: Range = [0.9, 1];
const TIE: Range = [0.45, 0.53];
const INVITED: Range = [0, 0.1];
const UNINVITED: Range = [0.2, 1];

interface Place {
  cash?: number;
  stars?: number;
  face?: number;
  price?: number;
  used?: boolean;
  nets?: [mine: number, mates: number];
  rest?: Partial<Parameters<typeof setUp>[0]>;
}
/** Standing at the casino fork, about to choose a road. */
function atFork({ cash = 60, stars = 0, face = 1, price = 15, used = false, nets: [mine, mates] = [0, 0], rest = {} }: Place = {}, change: (t: Table) => Table = (t) => t): Table {
  const base = setUp({ at: 'p28', face, star: 't7', ...rest });
  const { pawn, team } = base.pub.turn!;
  const net = (n: number) => Array.from({ length: n }, () => ITEM.safetyNet);
  const t = change(
    base.carrying({ [pawn]: net(mine), [pawn ^ 1]: net(mates) }).with((play) => {
      play.price = price;
      play.ledger.cash[team] = cash;
      play.ledger.creditUsed[team] = used;
      play.stars[team] = stars;
      play.turn.before = sceneNow(play);
    }),
  );
  t.roll();
  return t;
}
/** Goes in for a visit whose random numbers are fixed. The game defaults to Higher or Lower, which pays 1 to 1. */
function inside(place: Place = {}, rolls: Range[] = [], { game = 2, invited = UNINVITED }: { game?: number; invited?: Range } = {}): Table {
  const t = atFork(place, (x) => fix(x, 'casino', [gameAt(game), invited, ...rolls]));
  t.answer('p29');
  return t;
}
/** Goes in on credit, with fixed numbers for the game and the result. */
function onCredit(place: Place, result: Range): Table {
  const t = atFork(place, (x) => fix(x, 'credit', [ANY, result]));
  t.answer('p29');
  return t;
}
const mine = (t: Table) => t.pub.teams[t.pub.turn!.team];
const cash = (t: Table) => mine(t).coins;
const paid = (t: Table, ...reasons: string[]) => t.play.ledger.entries.filter((e) => reasons.includes(e.reason));
const types = (t: Table) => t.events.map((e) => (e.type === 'casino' ? `casino ${e.what}` : e.type));
const options = (t: Table) => t.me(t.pub.choice!.playerId).choice!.options;
/** What the screens replay always ends where the match really is. */
const agrees = (t: Table) => {
  const { before, events, pawn } = t.pub.turn!;
  const { coins, stars, pawns } = events.reduce((x, e) => applyEvent(x, e, pawn), before);
  expect({ coins, stars, pawns }).toMatchObject({ coins: t.play.ledger.cash, stars: t.play.stars, pawns: t.play.race.pawns });
};

// ---------- the numbers ----------

describe('the approved numbers', () => {
  it.each([
    [15, [5, 10, 15]], [24, [5, 10, 15]], [25, [8, 15, 25]], [34, [8, 15, 25]], [35, [12, 20, 35]], [44, [12, 20, 35]], [45, [15, 25, 45]], [54, [15, 25, 45]],
  ])('a star at %i makes the stakes %j', (price, ladder) => {
    expect(stakeLadder(price)).toEqual(ladder);
  });

  it('follows the study’s ladder at every other price', () => {
    for (let price = 1; price <= 250; price++) expect(stakeLadder(price)).toEqual(study.presets(price));
  });

  it('offers what a team can pay, and always everything it has', () => {
    expect(stakesFor(15, 60)).toEqual([5, 10, 15, 60]);
    expect(stakesFor(15, 15)).toEqual([5, 10, 15]);
    expect(stakesFor(15, 12)).toEqual([5, 10, 12]);
    expect(stakesFor(15, 5)).toEqual([5]);
    expect(stakesFor(15, 3)).toEqual([3]);
    expect(stakesFor(45, 14)).toEqual([14]);
    expect(stakesFor(15, 0)).toEqual([]);
    expect(stakesFor(15, -4)).toEqual([]);
  });

  it('invites 10% of eligible visits, and 12, 12, 15, 15, 18, 18% in the last six rounds', () => {
    expect([34, 35, 36, 37, 38, 39, 40].map((round) => invitationRate(round, 40))).toEqual([0.1, 0.12, 0.12, 0.15, 0.15, 0.18, 0.18]);
    // The same dividing line as the study, in every round.
    for (let round = 1; round <= 40; round++)
      for (const [step, invited] of [[-1e-9, true], [1e-9, false]] as const) {
        const draws = [0, invitationRate(round, 40) + step, 0, 0, 0];
        expect(study.rollVisit(() => draws.shift(), 1, 1, round).offer).toBe(invited);
      }
    expect([1, 2, 3].map((round) => invitationRate(round, 3))).toEqual([0.15, 0.18, 0.18]);
  });

  it('every game pays out like the study’s model, for every roll', () => {
    CASINO_POOL.forEach((id, i) => {
      const { game } = study.rollVisit(() => (i + 0.5) / 5, 0, 0, 1);
      expect([drawGame((i + 0.5) / 5), CASINO_GAMES[id]]).toMatchObject([id, { name: game.name, pays: game.pay }]);
      let wins = 0;
      let total = 0;
      for (let n = 0; n < 5000; n++) {
        const at = (n + 0.5) / 5000;
        const coins = playGame(id, 10, at);
        expect(coins).toBe(study.payout(game, 10, at, 0.02));
        wins += Number(coins > 0);
        total += coins;
      }
      // What the phone tells the player, and a small edge for the house.
      expect(Math.round(wins / 50)).toBe(CASINO_GAMES[id].wins);
      expect(total / 50000).toBeCloseTo(-0.02, 2);
    });
  });

  it('credit pays 1, 2 or 4 times at 1 in 2, 3 or 5, without an edge, with the study’s games', () => {
    CREDIT_RISKS.forEach(({ pays }, profile) => {
      let sum = 0;
      for (let n = 0; n < 3000; n++) {
        const at = (n + 0.5) / 3000;
        for (const pick of [0.25, 0.75]) {
          const draws = [pick, at];
          const theirs = study.rescueVisit(() => draws.shift(), -4, 15, profile);
          expect(playCredit(pays, 5, at)).toBe(theirs.bets[0].delta);
          expect(theirs.game).toContain(CASINO_GAMES[drawCreditGame(pays, pick)].name);
        }
        sum += playCredit(pays, 5, at);
      }
      expect(Math.abs(sum / 3000)).toBeLessThan(0.02);
    });
    expect([-1, -4, -5, -6, -9, -10, 0, 3].map(creditRoom)).toEqual([5, 5, 5, 4, 1, 0, 0, 0]);
  });

  it('a free ticket wins its stake half the time, and never costs anything', () => {
    expect([0, 0.499, 0.5, 0.99].map((at) => playTicket(5, at))).toEqual([5, 5, 0, 0]);
  });

  it('says what the door costs before anyone goes in', () => {
    expect(casinoDoor(15, 60, false)).toEqual({ credit: false, least: 5, most: 60 });
    expect(casinoDoor(15, 3, false)).toEqual({ credit: false, least: 3, most: 3 });
    expect(casinoDoor(15, 3, true)).toEqual({ credit: false, least: 3, most: 3 });
    expect(casinoDoor(15, -4, false)).toEqual({ credit: true, least: 1, most: 5 });
    expect(casinoDoor(15, -9, false)).toEqual({ credit: true, least: 1, most: 1 });
    expect([casinoDoor(15, 0, false), casinoDoor(15, -4, true), casinoDoor(15, -10, false)]).toEqual([null, null, null]);
  });
});

// ---------- getting there ----------

describe('the casino road', () => {
  it('is one step longer, and says the smallest bet to everyone before the player chooses', () => {
    const t = atFork({ face: 3, price: 25 });
    expect(t.pub.choice).toMatchObject({ kind: 'route', from: 'p28', options: ['p29', 't3'], casino: { credit: false, least: 8, most: 60 }, playerId: t.mover });
    expect(t.me(t.mover).choice).toMatchObject({ casino: { least: 8 } });
    const past = t.with(() => {});
    past.answer('t3');
    expect(types(past)).not.toContain('casino enter');
    expect(past.pub.choice?.kind).not.toBe('wager');
    expect(paid(past, 'casino')).toEqual([]);
    const board = t.pub.board!;
    expect(distancesTo(board, 't3').p29).toBe(1);
  });

  it('other forks never mention the casino', () => {
    const t = setUp({ at: 'A', face: 3 });
    t.roll();
    expect(t.pub.choice).toMatchObject({ kind: 'route', casino: null });
  });

  it('settles the whole visit before the step, then walks the rest of the roll', () => {
    const t = inside({ face: 4 }, [WIN]);
    expect(t.play.race.pawns[t.pub.turn!.pawn]).toBe('p28');
    expect(t.pub.turn!.stepsLeft).toBe(4);
    expect(types(t)).toEqual(['roll', 'route', 'casino enter', 'casinoGame']);
    t.answer('bet/5');
    t.answer('leave');
    // p29, t3, C is a fork.
    expect(types(t).slice(4)).toEqual(['wager', 'casino leave', 'step', 'step', 'step']);
    expect(t.pub.turn!.stepsLeft).toBe(1);
    agrees(t);
  });

  it('pays the Blue space behind the casino after the visit, never into it', () => {
    const t = inside({ cash: 5, face: 1 }, [LOSE]);
    t.answer('bet/5');
    expect(types(t).slice(4)).toEqual(['wager', 'casino leave', 'step', 'land']);
    expect(cash(t)).toBe(3);
    expect(t.pub.phase).toBe('handoff');
  });

  it('walks past with no coins, without asking', () => {
    const t = atFork({ cash: 0, face: 2 });
    expect(types(t)).toEqual(['roll', 'casino shut', 'step', 'step', 'land']);
    expect(t.pub.choice).toBeNull();
    expect(t.play.visits).toBe(0);
    agrees(t);
  });

  it.each([['whose credit is used', { cash: -4, used: true }], ['at the floor', { cash: -10 }]])('walks past in debt %s', (_, place) => {
    const t = atFork({ ...place, face: 1 });
    expect(types(t).slice(0, 3)).toEqual(['roll', 'casino shut', 'step']);
    expect(t.play.race.pawns[t.pub.turn!.pawn]).toBe('t3');
  });

  it('a Detour can’t send anyone in, and waits for the next fork', () => {
    const t = atFork({}, (x) => x.with((play) => void (play.inv.detours[x.pub.turn!.pawn] = { team: x.pub.turn!.team ^ 1, seat: 1 })));
    expect(t.pub.choice).toMatchObject({ kind: 'route', detour: null, playerId: t.mover });
    t.answer('p29');
    expect(t.play.inv.detours[t.pub.turn!.pawn]).not.toBeNull();
    for (const p of t.pub.players) if (p.id !== t.mover) expect(t.try(p.id, { type: 'answer', choiceId: idOf(t.play), option: 'bet/5' })).toEqual(no('not_your_choice'));
  });

  it('only walking forward through the fork is a visit: not landing on p29, a Portal, or walking backwards', () => {
    // Stops on the fork itself.
    const stop = setUp({ at: 'c', face: 1 });
    stop.roll();
    expect(stop.pub.phase).toBe('handoff');
    // Jumps to the other pawn on p29 and walks on.
    const jump = setUp({ at: 'A', face: 1, star: 't7' });
    const { pawn } = jump.pub.turn!;
    const portal = jump.carrying({ [pawn]: [ITEM.portal] }).with((play) => void (play.race.pawns[pawn ^ 1] = 'p29'));
    expect(portal.use(ITEM.portal)).toEqual(ok);
    portal.roll();
    // Backwards over it.
    const back = setUp({ at: 'p29', face: 2, star: 't7' })
      .with((play) => void (play.race.trails[pawn] = ['B', 'p23', 'c', 'p28', 'p29']))
      .carrying({ [pawn]: [ITEM.reverseGear] });
    expect(back.use(ITEM.reverseGear)).toEqual(ok);
    back.roll();
    for (const t of [stop, portal, back]) {
      expect(t.play.visits).toBe(0);
      expect(types(t).some((x) => x.startsWith('casino'))).toBe(false);
    }
  });

  it('a pawn that starts on the fork is asked, and can come back for another visit in a later turn', () => {
    const t = inside({}, [LOSE]);
    t.answer('bet/5');
    t.answer('leave');
    const again = t.with((play) => play.race.pawns.fill('p28'));
    again.step();
    while (again.pub.choice?.kind !== 'route') again.step();
    again.answer('p29');
    expect(again.play.visit).toMatchObject({ number: 2, wagers: 0 });
  });
});

// ---------- coin wagers ----------

describe('coin wagers', () => {
  it('the first is compulsory, and the player may leave after the first or second', () => {
    const t = inside({}, [WIN, LOSE, WIN]);
    expect(options(t)).toEqual(['bet/5', 'bet/10', 'bet/15', 'bet/60']);
    expect(t.say(t.mover, 'leave')).toEqual(no('invalid_option'));
    t.answer('bet/10');
    expect([cash(t), options(t)]).toEqual([70, ['bet/5', 'bet/10', 'bet/15', 'bet/70', 'leave']]);
    const early = t.with(() => {});
    early.answer('leave');
    expect([cash(early), early.pub.phase]).toEqual([73, 'handoff']);
    t.answer('bet/5');
    expect(cash(t)).toBe(65);
    expect(t.pub.choice).toMatchObject({ kind: 'wager', game: 'higherLower', wager: 3 });
    t.answer('bet/15');
    // The third ends it by itself, and Blue pays 3.
    expect([cash(t), t.pub.phase]).toEqual([83, 'handoff']);
    expect(paid(t, 'casino').map((e) => [e.from, e.to, e.amount, e.stake])).toEqual([[null, t.pub.turn!.team, 10, 10], [t.pub.turn!.team, null, 5, 5], [null, t.pub.turn!.team, 15, 15]]);
    agrees(t);
  });

  it('stays on the game that was drawn, for each of the five', () => {
    CASINO_POOL.forEach((id, game) => {
      const t = inside({}, [WIN, WIN], { game });
      expect(t.pub.choice).toMatchObject({ kind: 'wager', game: id });
      t.answer('bet/10');
      expect(cash(t)).toBe(60 + 10 * CASINO_GAMES[id].pays);
      expect(t.pub.choice).toMatchObject({ kind: 'wager', game: id, wager: 2 });
    });
  });

  it('a tie gives the stake back and still counts as a wager', () => {
    const t = inside({}, [TIE, TIE, TIE], { game: 0 });
    for (let n = 0; n < 3; n++) t.answer('bet/15');
    expect(cash(t)).toBe(63);
    expect(paid(t, 'casino').map((e) => [e.amount, e.stake])).toEqual([[0, 15], [0, 15], [0, 15]]);
  });

  it('works out what is left after every wager, and stops at nothing instead of going into debt', () => {
    const t = inside({ cash: 12 }, [LOSE, LOSE, WIN]);
    expect(options(t)).toEqual(['bet/5', 'bet/10', 'bet/12']);
    t.answer('bet/10');
    expect(options(t)).toEqual(['bet/2', 'leave']);
    t.answer('bet/2');
    expect([types(t).at(-3), cash(t), t.pub.phase]).toEqual(['casino leave', 3, 'handoff']);
    expect(paid(t, 'casino').map((e) => [e.to, e.amount])).toEqual([[null, 10], [null, 2]]);
  });

  it('below the smallest stake the remaining coins are the only bet', () => {
    const t = inside({ cash: 3 }, [WIN]);
    expect(options(t)).toEqual(['bet/3']);
    t.answer('bet/3');
    expect(options(t)).toEqual(['bet/5', 'bet/6', 'leave']);
  });

  it('refuses any other stake', () => {
    const t = inside({}, [WIN]);
    for (const bad of ['bet/61', 'bet/1', 'bet/0', 'bet/-5', 'bet/5.5', 'bet/', 'bet', 'credit/1/5', 'vaults/2', 'pick/0', 'use/1', '']) expect(t.say(t.mover, bad)).toEqual(no('invalid_option'));
    expect(paid(t, 'casino')).toEqual([]);
  });

  it('never moves the star or its price', () => {
    const t = inside({}, [WIN]);
    const { star, price } = { star: t.play.race.star, price: t.play.price };
    t.answer('bet/60');
    expect([t.play.race.star, t.play.price]).toEqual([star, price]);
  });
});

// ---------- star wagers ----------

/** Vault numbers count from 0 here. `opened` picks the first or second of the two that weren't picked. */
const prizeAt = (vault: number, of: number): Range => [vault / of, (vault + 1) / of];
const FIRST: Range = [0, 0.5];
const SECOND: Range = [0.5, 1];
function invited(stars: number, draws: Range[], place: Place = {}): Table {
  const t = atFork({ stars, ...place }, (x) => fix(fix(x, 'casinoVaults', draws), 'casino', [gameAt(1), INVITED]));
  t.answer('p29');
  return t;
}

describe('star wagers', () => {
  it('only invites a team with a star, and says which game waits otherwise', () => {
    const t = invited(1, []);
    expect(types(t)).toEqual(['roll', 'route', 'casino enter', 'casinoGame', 'invite']);
    expect(t.pub.choice).toMatchObject({ kind: 'invite' });
    expect(options(t)).toEqual(['vaults/2', 'vaults/3', 'decline']);
    const none = invited(0, []);
    expect(none.pub.choice).toMatchObject({ kind: 'wager', wager: 1 });
    expect(types(none)).not.toContain('invite');
    // Without an invitation there is no star to bet either.
    expect(inside({ stars: 3 }).pub.choice?.kind).toBe('wager');
  });

  it('a team in debt is never invited', () => {
    const t = atFork({ stars: 2, cash: -4 }, (x) => fix(x, 'casino', [ANY, INVITED]));
    t.answer('p29');
    expect(t.pub.choice).toMatchObject({ kind: 'credit' });
  });

  it('declining means one coin wager has to follow', () => {
    const t = invited(2, []);
    t.answer('decline');
    expect(t.pub.choice).toMatchObject({ kind: 'wager', wager: 1 });
    expect(options(t)).not.toContain('leave');
    t.answer('bet/5');
    t.answer('leave');
    expect(mine(t).stars).toBe(2);
    expect(types(t)).not.toContain('starWager');
  });

  /** Every branch, starting with 2 stars. `last` answers the offer of one more. */
  it.each<[string, string[], Range[], number, string[]]>([
    ['two vaults, lost, leave', ['vaults/2', 'pick/0', 'stop'], [prizeAt(1, 2)], -1, ['starWager']],
    ['two vaults, lost, then lost', ['vaults/2', 'pick/0', 'risk', 'pick/0'], [prizeAt(1, 2), prizeAt(1, 2)], -2, ['starWager', 'starWager']],
    ['two vaults, lost, then won', ['vaults/2', 'pick/0', 'risk', 'pick/1'], [prizeAt(1, 2), prizeAt(1, 2)], 0, ['starWager', 'starWager']],
    ['two vaults, won, leave', ['vaults/2', 'pick/1', 'stop'], [prizeAt(1, 2)], 1, ['starWager']],
    ['two vaults, won, then lost', ['vaults/2', 'pick/1', 'risk', 'pick/1'], [prizeAt(1, 2), prizeAt(0, 2)], 0, ['starWager', 'starWager']],
    ['two vaults, won, then won', ['vaults/2', 'pick/1', 'risk', 'pick/0'], [prizeAt(1, 2), prizeAt(0, 2)], 2, ['starWager', 'starWager']],
    ['three vaults, kept and won, leave', ['vaults/3', 'pick/2', 'keep', 'stop'], [prizeAt(2, 3), FIRST], 2, ['opened', 'starWager']],
    ['three vaults, changed away from it', ['vaults/3', 'pick/2', 'switch', 'stop'], [prizeAt(2, 3), FIRST], -1, ['opened', 'starWager']],
    ['three vaults, changed to it, then won', ['vaults/3', 'pick/0', 'switch', 'risk', 'pick/0'], [prizeAt(2, 3), FIRST, prizeAt(0, 2)], 3, ['opened', 'starWager', 'starWager']],
    ['three vaults, changed to it, then lost', ['vaults/3', 'pick/0', 'switch', 'risk', 'pick/1'], [prizeAt(2, 3), FIRST, prizeAt(0, 2)], 1, ['opened', 'starWager', 'starWager']],
    ['three vaults, opened with the star, leave', ['vaults/3', 'pick/0', 'stop'], [prizeAt(2, 3), SECOND], -1, ['opened', 'starWager']],
    ['three vaults, opened with the star, then won', ['vaults/3', 'pick/0', 'risk', 'pick/0'], [prizeAt(2, 3), SECOND, prizeAt(0, 2)], 0, ['opened', 'starWager', 'starWager']],
    ['three vaults, opened with the star, then lost', ['vaults/3', 'pick/0', 'risk', 'pick/1'], [prizeAt(2, 3), SECOND, prizeAt(0, 2)], -2, ['opened', 'starWager', 'starWager']],
  ])('%s', (_, answers, draws, net, events) => {
    const t = invited(2, draws);
    const { star, price } = t.play.race.star.site ? { star: structuredClone(t.play.race.star), price: t.play.price } : { star: null, price: 0 };
    for (const a of answers) t.answer(a);
    expect(mine(t).stars).toBe(2 + net);
    expect(types(t).filter((x) => x === 'opened' || x === 'starWager')).toEqual(events);
    // No coin wager follows, there is no third star wager, and nothing was bought.
    expect(t.pub.phase).toBe('handoff');
    expect([cash(t), paid(t, 'casino', 'star')]).toEqual([63, []]);
    expect([t.play.race.star, t.play.price]).toEqual([star, price]);
    agrees(t);
  });

  it('losing the only star ends the visit', () => {
    const t = invited(1, [prizeAt(1, 2)]);
    t.answer('vaults/2');
    t.answer('pick/0');
    expect([mine(t).stars, t.pub.phase]).toEqual([0, 'handoff']);
  });

  it('needs no coins once inside, and leaves them alone', () => {
    const t = invited(1, [prizeAt(0, 2)], { cash: 1 });
    t.answer('vaults/2');
    t.answer('pick/0');
    t.answer('stop');
    expect([mine(t).stars, cash(t)]).toEqual([2, 4]);
  });

  it('opens a vault blind: one in three wins whatever the player does, and one in three is lost at once', () => {
    const base = invited(5, []);
    base.answer('vaults/3');
    const count = { keep: 0, switch: 0, gone: 0, places: [0, 0, 0] };
    const N = 1500;
    const quiet = base.m.checkpoint();
    for (let n = 0; n < N; n++) {
      const state = structuredClone(quiet);
      // As if this were the n-th match: both hidden numbers come from its own sequence.
      const draw = stream({}, 'v', n * 7919 + 13);
      state.play!.visit!.vaults!.prize = Math.floor(draw() * 3);
      state.streams.casinoVaults = { value: (n * 104729 + 71) >>> 0, draws: 0 };
      count.places[state.play!.visit!.vaults!.prize]++;
      const t = new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state }));
      t.answer(`pick/${n % 3}`);
      const seen = t.events.find((e) => e.type === 'opened')!;
      if (seen.prize) {
        count.gone++;
        expect(mine(t).stars).toBe(4);
        continue;
      }
      const { choice } = t.pub;
      expect(choice).toMatchObject({ kind: 'swap', picked: n % 3, opened: seen.vault });
      for (const how of ['keep', 'switch'] as const) {
        const x = t.with(() => {});
        x.answer(how);
        if (mine(x).stars === 7) count[how]++;
      }
    }
    for (const share of [count.keep, count.switch, count.gone, ...count.places]) expect(Math.abs(share / N - 1 / 3)).toBeLessThan(0.05);
  }, 30_000);

  it('tells nobody where the star is, before or after a restart', () => {
    const t = invited(2, [prizeAt(2, 3), FIRST]);
    const hidden = (x: Table) => {
      expect(x.play.visit!.vaults!.prize).toBe(2);
      for (const sent of [x.pub, ...x.pub.players.map((p) => x.me(p.id))]) {
        const text = JSON.stringify(sent);
        for (const secret of ['"visit"', '"vaults":{', '"draws"', '"streams"']) expect(text).not.toContain(secret);
        // The only `prize` anywhere belongs to a vault that has been opened.
        expect((text.match(/"prize":/g) ?? []).length).toBe('events' in ((sent as Table['pub']).turn ?? {}) ? x.events.filter((e) => e.type === 'opened').length : 0);
      }
    };
    t.answer('vaults/3');
    hidden(t);
    hidden(t.restarted());
    t.answer('pick/0');
    expect(t.events.at(-1)).toEqual({ type: 'opened', team: t.pub.turn!.team, vault: 1, prize: false });
    hidden(t);
    hidden(t.restarted());
    // Two matches that differ only in where the star is look the same to everyone.
    const elsewhere = t.with((play) => void (play.visit!.vaults!.prize = 0));
    expect(elsewhere.pub).toEqual({ ...t.pub, version: elsewhere.pub.version, serverNow: elsewhere.pub.serverNow });
    expect(elsewhere.me(t.mover)).toEqual(t.me(t.mover));
  });
});

// ---------- credit ----------

describe('credit', () => {
  it('offers one bet of up to 5 coins within the floor, and nothing else', () => {
    const t = onCredit({ cash: -7 }, WIN);
    expect(types(t)).toEqual(['roll', 'route', 'casino enter']);
    expect(t.pub.choice).toMatchObject({ kind: 'credit', most: 3, later: false });
    expect(options(t)).toEqual([1, 2, 4].flatMap((pays) => [1, 2, 3].map((n) => `credit/${pays}/${n}`)));
    for (const bad of ['credit/1/4', 'credit/3/1', 'credit/1/0', 'later', 'leave', 'bet/5']) expect(t.say(t.mover, bad)).toEqual(no('invalid_option'));
  });

  it.each<[CreditPays, number]>([[1, -4 + 5], [2, -4 + 10], [4, -4 + 20]])('wins %i times the stake, then the visit is over even with coins', (pays, coins) => {
    const t = onCredit({ cash: -4 }, WIN);
    t.answer(`credit/${pays}/5`);
    expect(types(t).slice(3)).toEqual(['casinoGame', 'wager', 'casino leave', 'step', 'land']);
    expect([cash(t), t.play.ledger.creditUsed[t.pub.turn!.team]]).toEqual([coins + 3, false]);
    agrees(t);
  });

  it('losing deepens the debt, never past 10, and uses the credit of this debt', () => {
    const t = onCredit({ cash: -7, face: 4 }, LOSE);
    t.answer('credit/4/3');
    expect([cash(t), t.play.ledger.creditUsed[t.pub.turn!.team]]).toEqual([-10, true]);
    expect(paid(t, 'credit')).toMatchObject([{ amount: 3, stake: 3 }]);
    expect(doorFor(t.play)).toBeNull();
  });

  it('a win too small to clear the debt still uses it', () => {
    const t = onCredit({ cash: -9, face: 4 }, WIN);
    t.answer('credit/1/1');
    expect([cash(t), t.play.ledger.creditUsed[t.pub.turn!.team]]).toEqual([-8, true]);
  });

  /** The team that moves is offered credit on the spot, as a Duel would do it. */
  const offered = (place: Place, result: Range) => {
    const t = setUp({ at: 'p28', face: 1, star: 't7', turn: 2 });
    const { team } = t.pub.turn!;
    const next = fix(t, 'credit', [ANY, result]).with((play, s) => {
      play.ledger.cash[team] = place.cash!;
      play.ledger.creditUsed[team] = place.used ?? false;
      play.prepared = [];
      play.turn.before = sceneNow(play);
      s.phase = 'awaitRoll';
    });
    // Back to the end of the turn before, so that this one starts with it.
    return { t: next, team };
  };
  it('can be taken at once or kept for a visit, and declining keeps it', () => {
    const open = (cashNow: number, used = false) => {
      const { t, team } = offered({ cash: cashNow, used }, WIN);
      return { team, t: t.with((play, s) => { if (offerCredit(play, team)) { play.choice = { kind: 'credit', number: ++play.decisions, edition: 1, seats: [play.seats.indexOf(t.mover) + 1], passed: [], pawn: t.pub.turn!.pawn, cover: false, lapses: 0 }; s.phase = 'choice'; } }) };
    };
    const { t } = open(-4);
    expect(t.pub.choice).toMatchObject({ kind: 'credit', most: 5, later: true });
    const now = t.with(() => {});
    now.answer('credit/1/5');
    expect([cash(now), now.pub.phase, types(now)]).toEqual([1, 'awaitRoll', ['casinoGame', 'wager']]);
    // Still at the start of the turn: it walks as usual, and the pawn never went into the casino.
    t.answer('later');
    expect([cash(t), t.pub.phase, t.play.ledger.creditUsed.some(Boolean)]).toEqual([-4, 'awaitRoll', false]);
    t.roll();
    expect(t.pub.choice).toMatchObject({ kind: 'route', casino: { credit: true, most: 5 } });
    t.answer('p29');
    expect(t.pub.choice).toMatchObject({ kind: 'credit', later: false });
    for (const [coins, used] of [[-4, true], [-10, false], [0, false], [5, false]] as const) expect(open(coins, used).t.pub.choice).toBeNull();
  });

  it('another team can be asked in its own seat while someone else moves, and keeps its bags to itself', () => {
    const base = setUp({ at: 'p28', face: 1, star: 't7' });
    const { rival, defender, first } = sides(base);
    const seat = base.play.seats.indexOf(defender) + 1;
    const t = fix(base, 'credit', [ANY, LOSE])
      .carrying({ [first]: [ITEM.safetyNet], [base.pub.turn!.pawn]: [ITEM.stride] })
      .with((play, s) => {
        play.ledger.cash[rival] = -4;
        expect(offerCredit(play, rival, [seat])).toBe(true);
        play.choice = { kind: 'credit', number: ++play.decisions, edition: 1, seats: [seat], passed: [], pawn: play.turn.turnId, cover: false, lapses: 0 };
        s.phase = 'choice';
      });
    expect(t.pub.choice).toMatchObject({ kind: 'credit', playerId: defender });
    expect(t.me(t.mover).choice).toBeNull();
    for (const p of t.pub.players) expect(t.me(p.id).actions).not.toContain('sendItem');
    expect(t.say(defender, 'credit/1/5')).toEqual(ok);
    // Its Safety Net doesn't work outside its own turn.
    expect([t.pub.teams[rival].coins, t.bag(first), t.pub.phase]).toEqual([-9, [ITEM.safetyNet], 'awaitRoll']);
  });

  it('comes back only after the debt was paid, not with every new loss', () => {
    const l = openLedger([[1], [2]], 0);
    const duel = (id: string, amount: number) => post(l, { id, reason: 'duel', from: 0, to: 1, amount });
    const bet = (id: string) => post(l, { id, reason: 'credit', from: 0, amount: 1, stake: 1 });
    duel('a', 3);
    bet('1');
    expect(() => bet('2')).toThrow('credit_unavailable');
    duel('b', 2);
    expect(() => bet('2')).toThrow('credit_unavailable');
    // Some income isn't enough.
    post(l, { id: 'c', reason: 'blue', to: 0, amount: 3 });
    expect([l.cash[0], l.creditUsed[0]]).toEqual([-3, true]);
    post(l, { id: 'd', reason: 'game', to: 0, amount: 3 });
    expect([l.cash[0], l.creditUsed[0]]).toEqual([0, false]);
    expect(() => bet('2')).toThrow('credit_unavailable');
    duel('e', 1);
    bet('2');
    expect(l.cash[0]).toBe(-2);
  });

  it('income pays the debt, and nothing else can make it', () => {
    const l = openLedger([[1], [2]], 4);
    post(l, { id: 'a', reason: 'duel', from: 0, to: 1, amount: 9 });
    post(l, { id: 'b', reason: 'ticket', to: 0, amount: 8 });
    expect(l.cash[0]).toBe(3);
    for (const reason of ['casino', 'red', 'shop', 'heist', 'fine', 'sabotage', 'deposit']) expect(() => post(l, { id: reason, reason, from: 0, amount: 4, stake: 4 })).toThrow('cannot_afford');
  });
});

// ---------- Safety Net ----------

describe('Safety Net', () => {
  const nets = (t: Table) => t.play.inv.bags.map((b) => b.filter((c) => c.id === ITEM.safetyNet).length);
  /** Makes a bet that a net covers if it loses. */
  const covered = (t: Table, bet: string) => t.answer(options(t).find((o) => o.startsWith(`${bet}/`))!);

  it.each([[2, 1], [3, 1], [5, 2], [10, 5], [15, 7]])('gives half of a loss of %i back, rounded down: %i', (stake, back) => {
    const coins = stake < 5 ? stake : 60;
    const t = inside({ cash: coins, nets: [1, 0] }, [LOSE, WIN]);
    covered(t, `bet/${stake}`);
    // Q376 A: at once, and it can be bet again.
    expect(types(t).slice(-2)).toEqual(['wager', 'refund']);
    expect(cash(t)).toBe(coins - stake + back);
    expect(t.pub.choice).toMatchObject({ kind: 'wager', wager: 2, stakes: stakesFor(15, coins - stake + back) });
    expect(paid(t, 'refund')).toMatchObject([{ amount: back, fresh: 0 }]);
    expect(nets(t)[t.pub.turn!.pawn]).toBe(0);
    agrees(t);
  });

  it('stays in the bag after a tie or a win, and is never offered for a single coin', () => {
    const one = inside({ cash: 1, nets: [1, 0] }, [LOSE]);
    expect(options(one)).toEqual(['bet/1']);
    one.answer('bet/1');
    expect([one.pub.phase, nets(one)[one.pub.turn!.pawn]]).toEqual(['handoff', 1]);
    const tie = inside({ nets: [1, 0] }, [TIE], { game: 0 });
    const win = inside({ nets: [1, 0] }, [WIN]);
    for (const [t, coins] of [[tie, 60], [win, 70]] as const) {
      covered(t, 'bet/10');
      expect([cash(t), t.pub.choice?.kind, nets(t)[t.pub.turn!.pawn]]).toEqual([coins, 'wager', 1]);
      expect(paid(t, 'refund')).toEqual([]);
    }
  });

  it('is the player’s choice for every bet, even the last one', () => {
    const t = inside({ nets: [1, 0] }, [LOSE, LOSE, LOSE]);
    t.answer('bet/10');
    expect([cash(t), nets(t)[t.pub.turn!.pawn]]).toEqual([50, 1]);
    t.answer('bet/10');
    covered(t, 'bet/10');
    expect([cash(t), t.pub.phase, nets(t)[t.pub.turn!.pawn]]).toEqual([38, 'handoff', 0]);
    expect(paid(t, 'refund')).toHaveLength(1);
  });

  it('one net covers one loss, and only the copy that was offered can be named', () => {
    const t = inside({ nets: [2, 1] }, [LOSE, LOSE]);
    const { pawn } = t.pub.turn!;
    const [first, second] = t.play.inv.bags[pawn];
    const [mates] = t.play.inv.bags[pawn ^ 1];
    expect(options(t)).toEqual([5, 10, 15, 60].flatMap((n) => [`bet/${n}`, `bet/${n}/${first.uid}`]));
    for (const { uid } of [second, mates, { uid: 0 }, { uid: 999 }]) expect(t.say(t.mover, `bet/10/${uid}`)).toEqual(no('invalid_option'));
    covered(t, 'bet/10');
    expect(t.play.inv.bags[pawn]).toEqual([second]);
    expect(t.say(t.mover, `bet/10/${first.uid}`)).toEqual(no('invalid_option'));
    covered(t, 'bet/10');
    expect(paid(t, 'refund').map((e) => e.amount)).toEqual([5, 5]);
    expect(nets(t).reduce((a, b) => a + b)).toBe(1);
  });

  it('an all-in loss goes on with the refund, and ends without it', () => {
    const t = inside({ cash: 9, nets: [1, 0] }, [LOSE, WIN]);
    const without = t.with(() => {});
    without.answer('bet/9');
    expect([cash(without), without.pub.phase]).toEqual([3, 'handoff']);
    covered(t, 'bet/9');
    expect([cash(t), options(t)]).toEqual([4, ['bet/4', 'leave']]);
  });

  it('has to be in the moving pawn’s bag, so a teammate’s has to be passed over before the bet', () => {
    const t = inside({ nets: [0, 1] }, [LOSE]);
    const { pawn } = t.pub.turn!;
    expect(options(t)).toEqual(['bet/5', 'bet/10', 'bet/15', 'bet/60']);
    const old = idOf(t.play);
    const uid = t.play.inv.bags[pawn ^ 1][0].uid;
    expect(t.say(t.mover, `bet/10/${uid}`)).toEqual(no('invalid_option'));
    expect(t.send(pawn ^ 1, ITEM.safetyNet)).toEqual(ok);
    expect(t.try(t.mover, { type: 'answer', choiceId: old, option: 'bet/10' })).toEqual(no('stale'));
    t.answer(`bet/10/${uid}`);
    expect([cash(t), nets(t).reduce((a, b) => a + b)]).toEqual([55, 0]);
  });

  it('works on credit, not for stars', () => {
    const t = onCredit({ cash: -4, face: 4, nets: [1, 0] }, LOSE);
    const { uid } = t.play.inv.bags[t.pub.turn!.pawn][0];
    // Not for 1 coin, like everywhere else.
    expect(options(t).filter((o) => o.startsWith('credit/1/'))).toEqual(['credit/1/1', ...[2, 3, 4, 5].flatMap((n) => [`credit/1/${n}`, `credit/1/${n}/${uid}`])]);
    covered(t, 'credit/1/5');
    expect([cash(t), t.play.ledger.creditUsed[t.pub.turn!.team], t.play.visit]).toEqual([-7, true, null]);
    agrees(t);
    const star = invited(2, [prizeAt(1, 2)], { nets: [1, 0] });
    expect(options(star)).toEqual(['vaults/2', 'vaults/3', 'decline']);
  });

  // Holding a net, or having it ready, may not show before it pays out (Q377). A Shield is the other item in the bag.
  describe('nobody else can tell that a team holds one', () => {
    /** All that the room and the other teams are sent. The clock and version only count what was pressed. */
    const seen = (t: Table) => {
      const { team } = t.pub.turn!;
      const { serverNow, version, ...room } = t.pub;
      return structuredClone([room, ...room.players.filter((p) => p.team !== team).map((p) => t.me(p.id))]);
    };
    /** What they see at every moment of a visit: as it happens, once the screens are done, and after a restart. */
    const watch = (t: Table, bets: string[], cover: boolean) => {
      const shots = [seen(t)];
      for (const bet of bets) {
        const found = cover ? options(t).find((o) => o.startsWith(`${bet}/`)) : undefined;
        t.answer(found ?? bet);
        shots.push(seen(t));
        t.show();
        shots.push(seen(t), seen(t.restarted()));
      }
      return shots;
    };
    type Bag = (item: number) => Record<number, number[]>;
    const visit = (cash: number, rolls: Range[], carry: Bag, game = 2) => (item: number) =>
      atFork({ cash }, (x) => {
        const { pawn } = x.pub.turn!;
        const bags = Object.entries(carry(item)).map(([mate, ids]) => [pawn ^ Number(mate), ids]);
        return fix(fix(x.carrying(Object.fromEntries(bags)), 'casino', [gameAt(game), UNINVITED, ...rolls]), 'credit', [ANY, rolls[0]]);
      });
    const own: Bag = (item) => ({ 0: [item] });
    const mates: Bag = (item) => ({ 1: [item] });

    it.each<[string, ReturnType<typeof visit>, string[]]>([
      ['5 of 10 lost, with another bet to come', visit(10, [LOSE, LOSE], own), ['p29', 'bet/5']],
      ['5 of 10 lost, then leaving', visit(10, [LOSE], own), ['p29', 'bet/5', 'leave']],
      ['everything lost', visit(10, [LOSE], own), ['p29', 'bet/10']],
      ['the third bet lost', visit(60, [WIN, LOSE, LOSE], own), ['p29', 'bet/5', 'bet/5', 'bet/5']],
      ['credit lost', visit(-4, [LOSE], own), ['p29', 'credit/1/5']],
      ['one in the teammate’s bag', visit(10, [LOSE], mates), ['p29', 'bet/10']],
      ['one in each bag', visit(60, [LOSE, LOSE, LOSE], (item) => ({ 0: [item], 1: [item] })), ['p29', 'bet/5', 'bet/10', 'bet/15']],
    ])('when it isn’t used: %s', (_, start, answers) => {
      const [shield, net] = [ITEM.shield, ITEM.safetyNet].map((item) => watch(start(item), answers, false));
      expect(net).toEqual(shield);
    });

    it.each<[string, ReturnType<typeof visit>, string[]]>([
      ['a win', visit(60, [WIN, WIN, WIN], own), ['p29', 'bet/5', 'bet/65', 'bet/15']],
      ['a tie', visit(60, [TIE], own, 0), ['p29', 'bet/60']],
      ['credit won', visit(-4, [WIN], own), ['p29', 'credit/4/5']],
    ])('when it is ready but the bet doesn’t lose: %s', (_, start, answers) => {
      const [shield, net] = [ITEM.shield, ITEM.safetyNet].map((item) => watch(start(item), answers, true));
      expect(net).toEqual(shield);
    });

    it('until it pays, when everyone is told', () => {
      const [shield, net] = [ITEM.shield, ITEM.safetyNet].map((item) => watch(visit(10, [LOSE], own)(item), ['p29', 'bet/10'], true));
      // The same up to the moment of the bet.
      expect(net.slice(0, 4)).toEqual(shield.slice(0, 4));
      expect(net.at(-1)).not.toEqual(shield.at(-1));
      const t = visit(10, [LOSE], own)(ITEM.safetyNet);
      t.answer('p29');
      covered(t, 'bet/10');
      expect(t.events.at(-1)).toMatchObject({ type: 'refund', coins: 5 });
    });

    it('but the team’s own player is offered it', () => {
      const t = visit(10, [LOSE], own)(ITEM.safetyNet);
      t.answer('p29');
      expect(t.me(t.mover).choice!.options).toEqual(['bet/5', 'bet/5/1', 'bet/10', 'bet/10/1']);
      expect(t.pub.choice).not.toHaveProperty('options');
      for (const p of t.pub.players) if (p.id !== t.mover) expect(t.me(p.id).choice).toBeNull();
    });
  });

  // ---------- when it is sold ----------

  it('is sold in the South shop at its own price while a turn is left', () => {
    const t = atShop([[ITEM.safetyNet, 2]], { shop: 'southShop' });
    expect(t.me(t.mover).choice).toMatchObject({ offers: [{ item: ITEM.safetyNet, price: 7, left: 2 }] });
    t.answer(`buy/${ITEM.safetyNet}`);
    expect(t.bag(t.pub.turn!.pawn)).toEqual([ITEM.safetyNet]);
  });

  it('isn’t sold on the last turn, when the walk can’t get to the casino any more', () => {
    const t = atShop([[ITEM.safetyNet, 2]], { shop: 'southShop', round: 20, last: true });
    expect(t.events).toContainEqual({ type: 'shop', shop: 'southShop', open: false });
  });

  it('isn’t sold when the only turn left can’t get to the casino (Q254)', () => {
    // As reviewed: turn 38 of 40, a 1 rolled at p44, 7 coins, every other pawn at Start, empty bags, the real stock of seed 1.
    const base = setUp({ at: 'p44', face: 1, star: 't7', turn: 38, cash: 7 });
    const t = base.with((play) => {
      const { pawn } = base.pub.turn!;
      play.race.pawns = play.race.pawns.map((_, p) => (p === pawn ? 'p44' : START));
      play.race.trails = play.race.pawns.map((space) => [space]);
      play.inv.bags = play.inv.bags.map(() => []);
      play.turn.before = sceneNow(play);
    });
    t.roll();
    expect(t.play.inv.shelves.southShop).toContainEqual({ id: ITEM.safetyNet, left: 2 });
    const { choice } = t.me(t.mover);
    expect(choice).toMatchObject({ kind: 'shop', shop: 'southShop' });
    expect(choice!.kind === 'shop' && choice!.offers.map((o) => o.item)).not.toContain(ITEM.safetyNet);
    expect(t.say(t.mover, `buy/${ITEM.safetyNet}`)).toEqual(no('invalid_option'));
  });

  describe('with one turn left', () => {
    const near = fewestSteps('p28');
    const duel = (['p55', 'p69'] as const).map((space) => fewestSteps(space, true));
    /** A space this many steps before the casino fork, and as far as there is from any Duel, which could matter as well. */
    const away = (steps: number) => (Object.keys(near) as SpaceId[]).filter((s) => near[s] === steps && s !== 'p44').reduce((best, s) => (Math.min(...duel.map((d) => d[s])) > Math.min(...duel.map((d) => d[best])) ? s : best));
    // Round 19 of 20: each team has one more turn, taken by its other pawn.
    const base = setUp({ at: 'p44', face: 1, star: 't7', turn: 38 });
    const { pawn } = base.pub.turn!;
    /** The rival pawn that moves in between. */
    const rival = base.with((play) => void (play.turn.turnId = 39)).pub.turn!.pawn;
    interface Case {
      mate?: SpaceId;
      at?: SpaceId;
      left?: number;
      bags?: Record<number, number[]>;
      coins?: number;
      shelf?: number[];
      change?: (play: Table['play']) => void;
    }
    /** Beside the South shop by default. Without steps left it is a free item. */
    const ask = ({ mate = away(9), at = 'p44', left = 1, bags = {}, coins = 7, shelf = [], change = () => {} }: Case) => {
      const t = base.with((play) => {
        play.race.pawns = play.race.pawns.map((_, p) => (p === pawn ? at : p === (pawn ^ 1) ? mate : away(9)));
        play.race.trails = play.race.pawns.map((space) => [space]);
        play.inv.bags = play.inv.bags.map((_, p) => (bags[p] ?? []).map((id, i) => ({ uid: 900 + 10 * p + i, id, since: 1 })));
        play.inv.shelves.southShop = [ITEM.safetyNet, ...shelf].map((id) => ({ id, left: 1 }));
        play.turn.stepsLeft = left;
        play.turn.walking = true;
        play.ledger.cash[pawn >> 1] = coins;
        change(play);
      });
      const coupon = bags[pawn]?.includes(ITEM.loyaltyCard);
      return left ? worthHaving(t.play, ITEM.safetyNet, coupon ? 3 : 7, 'southShop') : worthHaving(t.play, ITEM.safetyNet);
    };

    it('the other pawn has to be close enough for its roll, whether it is bought or free', () => {
      quiet.on = true;
      for (const left of [0, 1]) for (let n = 0; n <= 9; n++) expect(ask({ mate: away(n), left }), `${n} steps, ${left} left`).toBe(n <= 5);
      // What already waits for that roll counts.
      expect(ask({ mate: away(9), change: (play) => void (play.inv.bonus[pawn ^ 1] = 4) })).toBe(true);
      expect(ask({ mate: away(5), change: (play) => void (play.inv.bonus[pawn ^ 1] = -2) })).toBe(false);
      expect([2, 3].map((n) => ask({ mate: away(n), change: (play) => void (play.inv.tripped[pawn ^ 1] = true) }))).toEqual([true, false]);
    });

    it('an item helps from either bag, but only if it gets the pawn there', () => {
      quiet.on = true;
      for (const p of [pawn, pawn ^ 1]) {
        expect([7, 8].map((n) => ask({ mate: away(n), bags: { [p]: [ITEM.stride] } }))).toEqual([true, false]);
        expect(ask({ bags: { [p]: [ITEM.doubleDice] } })).toBe(true);
        expect(ask({ bags: { [p]: [ITEM.switcheroo] } })).toBe(true);
        // A Tripwire caps those as well.
        expect(ask({ mate: away(7), bags: { [p]: [ITEM.doubleDice] }, change: (play) => void (play.inv.tripped[pawn ^ 1] = true) })).toBe(false);
        // These never add a step.
        expect(ask({ bags: { [p]: [ITEM.shield, ITEM.perfectSix, ITEM.brakes] } })).toBe(false);
        // Portal goes to where this walk ends.
        expect(ask({ bags: { [p]: [ITEM.portal] } })).toBe(false);
        expect(ask({ at: away(3), left: 0, bags: { [p]: [ITEM.portal] } })).toBe(true);
      }
    });

    it('an item on the shelf helps only if both can be paid for', () => {
      quiet.on = true;
      expect([10, 11].map((coins) => ask({ mate: away(7), shelf: [ITEM.stride], coins }))).toEqual([false, true]);
      // The Loyalty Card makes the net cost 3.
      expect([6, 7].map((coins) => ask({ mate: away(7), shelf: [ITEM.stride], coins, bags: { [pawn]: [ITEM.loyaltyCard] } }))).toEqual([false, true]);
      expect(ask({ mate: away(8), shelf: [ITEM.stride], coins: 60 })).toBe(false);
      expect(ask({ shelf: [ITEM.shield, ITEM.payday, ITEM.remoteLever], coins: 60 })).toBe(false);
    });

    it('a walk that can still end on an Item space may bring one', () => {
      const ends = (left: number) => {
        let at: SpaceId[] = ['p44'];
        for (let i = 0; i < left; i++) at = [...new Set(at.flatMap((s) => exitsFrom(base.play.race.board, s)))];
        return at.map(kindOf);
      };
      // Double Dice and a Relay Baton make rolls of up to 16.
      const toItem = Array.from({ length: 15 }, (_, i) => i + 1).find((n) => ends(n).includes('item'))!;
      expect(toItem).toBeGreaterThan(1);
      expect(ask({ left: toItem, coins: 7 })).toBe(true);
    });

    it('a rival’s item counts by what any item could do, never by which it is', () => {
      quiet.on = true;
      const verdicts = (place: SpaceId) => [ITEM.shield, ITEM.switcheroo, ITEM.gust, ITEM.stride].map((id) => ask({ bags: { [rival]: [id] }, change: (play) => void ((play.race.pawns[rival] = place), (play.race.trails[rival] = [place])) }));
      // It could swap the pawn to where it stands itself.
      expect(verdicts(away(4))).toEqual([true, true, true, true]);
      expect(verdicts(away(9))).toEqual([false, false, false, false]);
      // With empty bags it can't.
      expect(ask({ change: (play) => void (play.race.pawns[rival] = away(4)) })).toBe(false);
      // Or push it back to before the fork.
      const back = (id?: number) => ask({ mate: 'p29', bags: id === undefined ? {} : { [rival]: [id] }, change: (play) => void (play.race.trails[pawn ^ 1] = ['p28', 'p29']) });
      expect([back(), back(ITEM.shield), back(ITEM.gust)]).toEqual([false, true, true]);
    });

    it('a debt that can’t be paid by then leaves nothing to bet', () => {
      quiet.on = true;
      const owing = (coins: number, used: boolean, bags = {}) => ask({ mate: away(0), left: 0, coins, bags, change: (play) => void (play.ledger.creditUsed[pawn >> 1] = used) });
      expect([owing(-9, true), owing(-9, false), owing(-3, true), owing(-4, true), owing(-9, true, { [pawn]: [ITEM.heist] })]).toEqual([false, true, true, false, true]);
    });

    it('with another turn after that one it stays on offer', () => {
      const early = setUp({ at: 'p44', face: 1, star: 't7', turn: 36 });
      const far = early.with((play) => void ((play.race.pawns = play.race.pawns.map(() => away(9))), (play.inv.bags = play.inv.bags.map(() => []))));
      expect(worthHaving(far.play, ITEM.safetyNet)).toBe(true);
    });
  });

  it('one coin can be won up to five on the last walk, lost, and half of it caught after a restart', () => {
    const t = inside({ cash: 1, nets: [1, 0], rest: { round: 20, last: true } }, [WIN, LOSE], { game: 3 });
    expect(options(t)).toEqual(['bet/1']);
    t.answer('bet/1');
    expect(cash(t)).toBe(5);
    const back = t.restarted();
    covered(back, 'bet/5');
    expect([cash(back), options(back)]).toEqual([2, ['bet/2', 'leave']]);
    agrees(back);
  });

  /** The last walk of all, standing `left` steps from the end, beside no shop. */
  const lastWalk = (at: SpaceId, left: number, coins: number, held: number, used = false) => {
    const t = last.with((play) => {
      const { pawn, team } = last.pub.turn!;
      play.race.pawns[pawn] = at;
      play.turn.stepsLeft = left;
      play.turn.walking = true;
      play.ledger.cash[team] = coins;
      play.ledger.creditUsed[team] = used;
      play.inv.bags = play.inv.bags.map(() => []);
      play.inv.bags[pawn] = Array.from({ length: held }, (_, uid) => ({ uid, id: ITEM.safetyNet, since: 1 }));
    });
    return worthHaving(t.play, ITEM.safetyNet);
  };
  const last = setUp({ at: 'A', face: 1, star: 't7', round: 20, last: true });

  it('on the last walk, needs the casino road, something to lose, and a loss that older ones don’t cover', () => {
    expect([lastWalk('c', 2, 20, 0), lastWalk('c', 1, 20, 0), lastWalk('p28', 1, 20, 0), lastWalk('p29', 6, 20, 0)]).toEqual([true, false, true, false]);
    // A single coin can't be refunded, but it could be won up to five and then lost, even twice.
    expect([0, 1, 2, 3].map((coins) => lastWalk('p28', 1, coins, 0))).toEqual([false, true, true, true]);
    expect([lastWalk('p28', 1, 1, 1), lastWalk('p28', 1, 1, 2)]).toEqual([true, false]);
    expect([0, 1, 2].map((held) => lastWalk('p28', 1, 60, held))).toEqual([true, true, true]);
    expect([lastWalk('p28', 1, 60, 3), lastWalk('p28', 1, 2, 1), lastWalk('p28', 1, 2, 2)]).toEqual([false, true, false]);
    // On credit there is one bet: of 5 with room for it, but never of more than 1 at 9 in debt.
    expect([lastWalk('p28', 1, -4, 0), lastWalk('p28', 1, -4, 1), lastWalk('p28', 1, -9, 0), lastWalk('p28', 1, -4, 0, true)]).toEqual([true, false, false, false]);
  });
});

// ---------- winnings that others things depend on ----------

it('a win at the casino can pay for the star behind it, so an item for that star is worth having', () => {
  // On the last turn, 2 coins at the fork, with the star on t3 for 15.
  const last = setUp({ at: 'p28', face: 2, star: 't3', round: 20, last: true, cash: 2 });
  const { team } = last.pub.turn!;
  const ask = (coins: number, price = 15, used = false) =>
    worthHaving(
      last.with((play) => {
        play.turn.stepsLeft = 2;
        play.turn.walking = true;
        play.price = price;
        play.ledger.cash[team] = coins;
        play.ledger.creditUsed[team] = used;
        play.inv.bags = play.inv.bags.map(() => []);
      }).play,
      ITEM.counterfeit,
    );
  expect([ask(2), ask(0), ask(-4), ask(-4, 15, true)]).toEqual([true, false, true, false]);
  // 5 on credit at the best risk leaves −4 + 20 = 16 coins, and Blue adds 6 in the last round: half of 44, not of 45.
  expect([ask(-4, 44), ask(-4, 45)]).toEqual([true, false]);
  const t = atFork({ cash: 3, face: 2, rest: { star: 't3' } }, (x) => fix(x, 'casino', [gameAt(3), UNINVITED, WIN]));
  t.answer('p29');
  t.answer('bet/3');
  t.answer('leave');
  // 3 + 12, and 3 for Blue.
  expect(cash(t)).toBe(18);
  expect(t.pub.choice).toMatchObject({ kind: 'star', price: 15 });
});

it('an Insurance Policy counts a star that a rival with empty bags could still buy on its only walk', () => {
  quiet.on = true;
  // The last round but one: the rival walks once, then this team plays its Star Challenge on its last turn.
  const t = setUp({ at: 'A', face: 1, star: 'p23', turn: 38 });
  const { pawn, team } = t.pub.turn!;
  // Too far from the casino for its winnings to matter.
  const steps = fewestSteps('p28');
  const far = (Object.keys(steps) as SpaceId[]).find((s) => steps[s] === 8)!;
  const ask = (coins: number) =>
    worthHaving(
      t.with((play) => {
        play.inv.bags = play.inv.bags.map(() => []);
        play.inv.bags[pawn ^ 1] = [{ uid: 900, id: ITEM.starChallenge, since: 1 }];
        play.stars.fill(0);
        play.stars[team] = 1;
        play.ledger.cash.fill(0);
        play.ledger.cash[team ^ 1] = coins;
        play.race.pawns.fill(far);
      }).play,
      ITEM.insurance,
    );
  expect([ask(40), ask(0)]).toEqual([true, false]);
});

// ---------- tickets ----------

describe('free casino tickets', () => {
  it('play the smallest ordinary stake for the bank, once each', () => {
    const base = setUp({ at: 'A', face: 1, cash: 10 });
    const play = (range: Range, price: number, coins = 10) => {
      const state = fix(base, 'casinoTickets', [range]).with((p) => ((p.price = price), (p.ledger.cash[0] = coins))).m.checkpoint();
      redeemTicket(state, state.play!, 0, 'x');
      expect(() => redeemTicket(state, state.play!, 0, 'x')).toThrow('already_settled');
      return [state.play!.ledger.cash[0], state.play!.turn.events.at(-1), state.play!.ledger.entries.at(-1)];
    };
    expect(play(FIRST, 15)).toMatchObject([15, { type: 'ticket', team: 0, stake: 5, coins: 5 }, { reason: 'ticket', amount: 5, stake: 0 }]);
    expect(play(FIRST, 35)).toMatchObject([22, { stake: 12, coins: 12 }, { amount: 12 }]);
    expect(play(SECOND, 15)).toMatchObject([10, { stake: 5, coins: 0 }, { amount: 0 }]);
    // Winnings pay debt like any income.
    expect(play(FIRST, 15, -3)).toMatchObject([2, { coins: 5 }, {}]);
  });
});

// ---------- awards ----------

describe('award accounts (Q365 B)', () => {
  it('the approved example: 10 staked and 20 back is 10 more in the wallet, 10 staked, 10 profit, and no earnings', () => {
    const t = inside({}, [WIN]);
    const { team } = t.pub.turn!;
    const before = moneyAwards(t.play.ledger);
    t.answer('bet/10');
    const now = moneyAwards(t.play.ledger);
    expect(cash(t)).toBe(70);
    expect([now.highRoller[team], now.casinoAce[team]]).toEqual([10, 10]);
    expect([now.topEarner, now.bestRound]).toEqual([before.topEarner, before.bestRound]);
  });

  it('keeps every category for casino, credit, tickets, refunds and ordinary income', () => {
    const l = openLedger([[1], [2]], 15);
    post(l, { id: 'a', reason: 'casino', to: 0, amount: 20, stake: 10 });
    post(l, { id: 'b', reason: 'casino', from: 0, amount: 15, stake: 15 });
    post(l, { id: 'c', reason: 'casino', from: 0, amount: 0, stake: 5 });
    post(l, { id: 'd', reason: 'refund', to: 0, amount: 7 });
    post(l, { id: 'e', reason: 'ticket', to: 0, amount: 5 });
    post(l, { id: 'f', reason: 'blue', to: 0, amount: 3 });
    post(l, { id: 'g', reason: 'duel', from: 1, to: 0, amount: 16 });
    post(l, { id: 'h', reason: 'credit', from: 1, amount: 5, stake: 5 });
    closeRound(l, 1);
    post(l, { id: 'i', reason: 'maturity', to: 0, amount: 15, principal: 5 });
    post(l, { id: 'j', reason: 'game', to: 0, amount: 4 });
    expect(moneyAwards(l)).toEqual({ highRoller: [30, 5], casinoAce: [5, -5], topEarner: [33, 0], bestRound: [19, 0] });
    expect(l.cash).toEqual([70, -6]);
  });

  it('agrees with the study’s award accounts over whole matches of ledger entries', () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = Table.open(6, { rounds: 8, seed });
      play(t, seed);
      const { ledger } = t.play;
      const { highRoller, casinoAce, topEarner, bestRound } = moneyAwards(ledger);
      const theirs = categories({ ...ledger, earned: [], best: [] }, ledger.cash.map(() => 0), true);
      const ours = [highRoller, casinoAce, topEarner, bestRound];
      theirs.slice(0, 4).forEach((c: { best?: number; values?: number[] }, i: number) => expect(Math.max(0, ...ours[i]), `category ${i}`).toBe(c.values ? Math.max(0, ...c.values) : (c.best ?? 0)));
    }
  });
});

/** Plays to the end, going into the casino whenever it can and answering anything at random. */
function play(t: Table, seed: number, check: (t: Table) => void = () => {}): Record<string, number> {
  const draw = stream({}, 'answers', seed * 31 + 7);
  const met: Record<string, number> = {};
  while (t.pub.phase !== 'finished') {
    t.show();
    check(t);
    const { choice } = t.pub;
    if (!choice || choice.kind === 'reel') t.step();
    else {
      const all = t.me(choice.playerId).choice!.options;
      met[choice.kind] = (met[choice.kind] ?? 0) + 1;
      t.answer(choice.kind === 'route' && all.includes('p29') ? 'p29' : all[Math.floor(draw() * all.length)]);
    }
  }
  return met;
}

// ---------- authority and recovery ----------

describe('every decision at the casino', () => {
  /** Each with an answer that settles something. */
  const DECISIONS: Record<string, () => { t: Table; option: string }> = {
    wager: () => ({ t: inside({}, [WIN]), option: 'bet/10' }),
    'second wager': () => {
      const t = inside({}, [LOSE, WIN]);
      t.answer('bet/10');
      return { t, option: 'bet/10' };
    },
    invite: () => ({ t: invited(2, [prizeAt(0, 2)]), option: 'vaults/2' }),
    vault: () => {
      const t = invited(2, [prizeAt(0, 2)]);
      t.answer('vaults/2');
      return { t, option: 'pick/0' };
    },
    swap: () => {
      const t = invited(2, [prizeAt(0, 3), FIRST]);
      t.answer('vaults/3');
      t.answer('pick/0');
      return { t, option: 'keep' };
    },
    again: () => {
      const t = invited(2, [prizeAt(0, 2), prizeAt(0, 2)]);
      t.answer('vaults/2');
      t.answer('pick/0');
      return { t, option: 'risk' };
    },
    credit: () => ({ t: onCredit({ cash: -4, face: 2 }, LOSE), option: 'credit/4/5' }),
    'covered wager': () => {
      const t = inside({ nets: [1, 0] }, [LOSE, WIN]);
      return { t, option: options(t).find((o) => o.startsWith('bet/10/'))! };
    },
    'covered credit': () => {
      const t = onCredit({ cash: -4, face: 2, nets: [1, 0] }, LOSE);
      return { t, option: options(t).find((o) => o.startsWith('credit/4/5/'))! };
    },
  };
  const names = Object.keys(DECISIONS);
  const money = (t: Table) => [t.play.ledger, t.play.stars, t.play.inv, t.play.visit];

  it.each(names)('%s: takes one answer from the right player, and an old one never again', (name) => {
    const { t, option } = DECISIONS[name]();
    const { mover } = t;
    const id = idOf(t.play);
    const before = money(t);
    // Not before the TV got there, not from anyone else, and not for another decision.
    if (t.pub.turn!.readyAt) expect(t.try(mover, { type: 'answer', choiceId: id, option })).toEqual(no('still_moving'));
    t.show();
    for (const p of t.pub.players) if (p.id !== mover) expect(t.try(p.id, { type: 'answer', choiceId: id, option })).toEqual(no('not_your_choice'));
    expect(t.try(mover, { type: 'answer', choiceId: `${id}0`, option })).toEqual(no('stale'));
    expect(t.try(mover, { type: 'roll', turnId: t.pub.turn!.turnId })).toEqual(no('wrong_phase'));
    expect(t.try(mover, { type: 'endTurn', turnId: t.pub.turn!.turnId })).toEqual(no('wrong_phase'));
    expect(money(t)).toEqual(before);
    const press = { commandId: 'once', command: { type: 'answer', choiceId: id, option } };
    expect(t.m.playerCommand(mover, press, t.m.clock)).toEqual(ok);
    const after = money(t);
    expect(after).not.toEqual(before);
    expect(t.m.playerCommand(mover, press, t.m.clock)).toEqual({ ok: true, duplicate: true });
    t.show();
    expect(t.try(mover, { type: 'answer', choiceId: id, option })).toEqual(no('stale'));
    expect(money(t)).toEqual(after);
  });

  it.each(names)('%s: a failed save changes nothing, and the same press then works', (name) => {
    const { t, option } = DECISIONS[name]();
    t.show();
    const before = t.m.checkpoint();
    const wanted = t.with(() => {});
    wanted.answer(option);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const save = t.m.onSave;
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    expect(t.say(t.mover, option)).toEqual(no('save_failed'));
    expect(t.m.checkpoint()).toEqual(before);
    t.m.onSave = save;
    quiet.mockRestore();
    expect(t.say(t.mover, option)).toEqual(ok);
    // With the same result as if nothing had gone wrong.
    expect(money(t)).toEqual(money(wanted));
    expect(t.m.checkpoint().streams).toEqual(wanted.m.checkpoint().streams);
  });

  it.each(names)('%s: comes back paused after a restart, with the same result waiting', (name) => {
    const { t, option } = DECISIONS[name]();
    const back = t.restarted();
    expect(money(back)).toEqual(money(t));
    expect(back.pub.choice).toEqual(t.pub.choice);
    expect(back.me(t.mover).choice).toEqual(t.me(t.mover).choice);
    back.answer(option);
    t.answer(option);
    expect(money(back)).toEqual(money(t));
    expect(back.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
    agrees(back);
  });

  it.each(names)('%s: waits for a missing player without end, and help is for this one decision only', (name) => {
    const { t, option } = DECISIONS[name]();
    t.show();
    const { mover, m } = t;
    const mate = mine(t).members.find((id) => id !== mover)!;
    const before = money(t);
    const allow = () => m.hostCommand({ commandId: `a${m.version}`, command: { type: 'letTeammateAnswer', decisionId: m.decisionId } }, m.clock);
    expect(allow()).toEqual(no('player_is_back'));
    m.setPlayerConnected(mover, false, m.clock);
    expect(m.tick(m.clock + 3_600_000)).toBe(false);
    expect(money(t)).toEqual(before);
    expect(t.pub.recovery).toEqual([{ playerId: mover, what: 'decision', helpers: [mate], allowed: false }]);
    expect(t.try(mate, { type: 'answer', choiceId: idOf(t.play), option })).toEqual(no('not_your_choice'));
    // The host can't answer it, only hand it over.
    expect(m.hostCommand({ commandId: 'h', command: { type: 'answer', choiceId: idOf(t.play), option } }, m.clock)).toEqual(no('unknown_command'));
    expect(allow()).toEqual(ok);
    // Back in time, the player decides after all.
    const home = t.with(() => {});
    home.m.setPlayerConnected(mover, true, m.clock);
    expect(home.try(mate, { type: 'answer', choiceId: idOf(home.play), option })).toEqual(no('not_your_choice'));
    expect(home.say(mover, option)).toEqual(ok);
    expect(t.me(mate).choice).toMatchObject({ playerId: mover });
    expect(t.say(mate, option)).toEqual(ok);
    expect(money(t)).toEqual(money(home));
    // The next one needs a new permission.
    if (t.pub.choice) expect([t.pub.choice.cover, t.me(mate).choice]).toEqual([false, null]);
  });

  it('passing an item during a wager doesn’t change the wager, but makes an old answer stale', () => {
    const { t } = DECISIONS.wager();
    const x = t.carrying({ [t.pub.turn!.pawn]: [ITEM.stride] });
    const old = idOf(x.play);
    expect(x.send(x.pub.turn!.pawn, ITEM.stride)).toEqual(ok);
    expect(x.try(x.mover, { type: 'answer', choiceId: old, option: 'bet/10' })).toEqual(no('stale'));
    x.answer('bet/10');
    expect(cash(x)).toBe(70);
  });

  it('settles one bet when a press arrives twice at once under different names', () => {
    const { t } = DECISIONS.wager();
    t.show();
    const command = { type: 'answer', choiceId: idOf(t.play), option: 'bet/60' };
    expect(['a', 'b'].map((commandId) => t.m.playerCommand(t.mover, { commandId, command }, t.m.clock))).toEqual([ok, no('stale')]);
    expect(paid(t, 'casino')).toHaveLength(1);
  });
});

describe('randomness', () => {
  it('replaying what was saved gives exactly the same match', () => {
    for (const scenario of ['casino-stars', 'casino-credit', 'safety-net', 'free-ticket']) {
      const t = Table.open(6, { rounds: 3, seed: 5, scenario });
      const start = t.m.checkpoint();
      t.saved = [];
      play(t, 9);
      const again = new Table(new MatchEngine({ roomCode: 'TEST', seed: 5, state: start }));
      for (const { input } of t.saved) expect(again.m.apply(input)).toEqual(ok);
      expect(again.m.checkpoint()).toEqual(t.m.checkpoint());
    }
  });

  it('nothing done at the casino moves any other sequence, and every visit takes the same share of its own', () => {
    const streams = (answers: string[], place: Place = {}) => {
      const t = atFork({ stars: 2, ...place });
      const before = t.m.checkpoint().streams;
      for (const a of answers) t.answer(a);
      const after = t.m.checkpoint().streams;
      const moved = Object.keys(after).filter((k) => after[k].draws !== (before[k]?.draws ?? 0));
      return { moved, casino: after.casino?.draws ?? 0 };
    };
    expect(streams(['t3'])).toEqual({ moved: [], casino: 0 });
    expect(streams(['p29'])).toEqual({ moved: ['casino'], casino: 5 });
    expect(streams(['p29', 'bet/5', 'leave'])).toEqual({ moved: ['casino'], casino: 5 });
    expect(streams(['p29', 'bet/5', 'bet/5', 'bet/5'])).toEqual({ moved: ['casino'], casino: 5 });
    expect(streams(['p29', 'credit/1/5'], { cash: -4 })).toEqual({ moved: ['credit'], casino: 0 });
  });

  it('how much is bet never changes whether it wins', () => {
    for (const stake of [5, 10, 15, 60]) {
      const t = atFork();
      t.answer('p29');
      const signs = (x: Table) => x.events.flatMap((e) => (e.type === 'wager' ? [Math.sign(e.coins)] : []));
      const small = t.with(() => {});
      small.answer('bet/5');
      t.answer(`bet/${stake}`);
      expect(signs(t)).toEqual(signs(small));
    }
  });
});

describe('an ordinary match', () => {
  it('only ever has debt, credit and tickets from Duels, and its casino adds up', () => {
    const met: Record<string, number> = {};
    for (const [players, trio] of ROSTERS) {
      const seed = players + Number(trio);
      const t = Table.open(players, { trio, rounds: 14, seed });
      const seen = play(t, seed, (x) => {
        expect(Math.min(...x.play.ledger.cash)).toBeGreaterThanOrEqual(CASINO_RULES.debtFloor);
        expect(x.play.prepared).toEqual([]);
        if (x.pub.turn) agrees(x);
      });
      for (const [k, n] of Object.entries(seen)) met[k] = (met[k] ?? 0) + n;
      const { entries, cash: wallets } = t.play.ledger;
      // Whoever drops below zero does so by losing a Duel, or a wager on credit after one.
      const now = wallets.map(() => 15);
      for (const e of entries) {
        if (typeof e.to === 'number') now[e.to] += e.amount;
        if (typeof e.from !== 'number') continue;
        const before = now[e.from];
        now[e.from] -= e.amount;
        if (now[e.from] < 0) expect([e.reason, before >= 0]).toEqual(e.reason === 'duel' ? ['duel', expect.any(Boolean)] : ['credit', false]);
      }
      const tickets = t.play.contests.filter((c) => c.stake?.kind === 'ticket').length;
      expect(paid(t, 'ticket').length).toBeLessThanOrEqual(tickets);
      const sum = wallets.map((_, team) => 15 + entries.reduce((n, e) => n + (e.to === team ? e.amount : 0) - (e.from === team ? e.amount : 0), 0));
      expect(sum).toEqual(wallets);
    }
    expect(met.wager).toBeGreaterThan(30);
  }, 60_000);
});

it('the casino is where the board says it is', () => {
  expect(CASINO).toMatchObject({ from: 'p28', to: 'p29' });
});

describe('what the casino scenarios promise', () => {
  const open = (scenario: string, players = 10) => Table.open(players, { rounds: 10, scenario });
  /** Rolls and takes the casino road, or walks past if nobody is asked. */
  const goIn = (t: Table) => {
    while (t.pub.choice?.kind === 'credit') t.answer('later');
    t.roll();
    if (t.pub.choice?.kind === 'route' && t.pub.choice.casino) t.answer('p29');
  };
  /** The rest of this turn, changing as little as possible. */
  const finish = (t: Table) => {
    const { turnId } = t.pub.turn!;
    while (t.pub.phase !== 'scheduledGame' && t.pub.turn!.turnId === turnId) t.step();
  };

  it.each([3, 4, 6, 7, 10])('hold for the teams of %i players', (players) => {
    const low = open('casino-low', players);
    const stars = open('casino-stars', players);
    const net = open('safety-net', players);
    const credit = open('casino-credit', players);
    const ticket = open('free-ticket', players);
    const teams = low.pub.teams.length;
    const debts = [-4, -9, -4, -10, -1].slice(0, teams);
    expect(credit.pub.order.map((team) => credit.pub.teams[team].coins)).toEqual(debts);
    for (let i = 0; i < teams; i++) {
      expect(cash(low)).toBe([3, 0, 12][i % 3]);
      goIn(low);
      if (i % 3 === 1) expect(types(low)).toContain('casino shut');
      else expect(low.pub.choice?.kind).toBe('wager');
      finish(low);

      goIn(stars);
      expect(stars.pub.choice?.kind).toBe('invite');
      finish(stars);

      goIn(net);
      // The first bet loses, with the net at hand or with the teammate.
      const cover = options(net).find((o) => o.startsWith('bet/5/'));
      expect(!!cover).toBe(i % 3 !== 1);
      net.answer(cover ?? 'bet/5');
      expect(cash(net)).toBe(cover ? 37 : 35);
      finish(net);

      expect(credit.pub.choice?.kind).toBe(i < 2 ? 'credit' : undefined);
      goIn(credit);
      if (i === 2 || i === 3) expect(types(credit)).toContain('casino shut');
      else expect(credit.pub.choice).toMatchObject({ kind: 'credit', later: false, most: i === 1 ? 1 : 5 });
      finish(credit);

      const [won] = ticket.events.flatMap((e) => (e.type === 'ticket' ? [e.coins] : []));
      if (i < 2) expect(won).toBe(i ? 0 : 5);
      else expect([0, 5]).toContain(won);
      finish(ticket);
    }
  });

  it('casino-stars and casino-reveal put the first stars where they say', () => {
    const stars = open('casino-stars', 4);
    goIn(stars);
    for (const a of ['vaults/3', 'pick/0', 'keep']) stars.answer(a);
    expect(mine(stars).stars).toBe(4);
    const reveal = open('casino-reveal', 4);
    goIn(reveal);
    for (const a of ['vaults/3', 'pick/0']) reveal.answer(a);
    expect(reveal.events).toContainEqual({ type: 'opened', team: reveal.pub.turn!.team, vault: 1, prize: true });
    expect(mine(reveal).stars).toBe(0);
  });

  it('casino-last lets the first team use its net and doesn’t sell the second one', () => {
    const t = open('casino-last', 4);
    expect(t.bag(t.pub.turn!.pawn)).toEqual([ITEM.safetyNet]);
    goIn(t);
    expect(t.pub.choice).toMatchObject({ kind: 'wager' });
    finish(t);
    t.roll();
    const shown = t.me(t.mover).choice;
    if (shown?.kind === 'shop') expect(shown.offers.map((o) => o.item)).not.toContain(ITEM.safetyNet);
    expect(t.play.inv.shelves.southShop.map((x) => x.id)).toContain(ITEM.safetyNet);
  });
});
