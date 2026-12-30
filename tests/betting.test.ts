import { describe, expect, it } from 'vitest';
import { applyEvent } from '../src/client/greybox/board/playback';
import { moneyAwards } from '../src/engine/foundation/awards';
import { available, held } from '../src/engine/foundation/ledger';
import { evidenceOf, quoteFor } from '../src/engine/foundation/odds';
import { sceneNow } from '../src/engine/play';
import { BET_RULES, betWon, returnOf, type Outcome } from '../src/shared/betting';
import type { Contest } from '../src/shared/encounters';
import { ITEM } from '../src/shared/items';
import { playbackMs, type TurnEvent } from '../src/shared/turnEvents';
import { anything, ROSTERS, setUp, Table } from './table';

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
type Event<T extends TurnEvent['type']> = Extract<TurnEvent, { type: T }>;
const last = <T extends TurnEvent['type']>(t: Table, type: T) => t.events.filter((e): e is Event<T> => e.type === type).at(-1);

/** A test situation, played to the first time that bets are open. They stay open. */
function betting(scenario: string, players = 4, { trio = false, prefer = {} as Record<string, string>, change = (() => {}) as Parameters<Table['with']>[0], show = true } = {}): Table {
  const t = Table.open(players, { trio, scenario, rounds: 7 }).with(change);
  t.keepBetting = true;
  for (let i = 0; i < 60 && t.pub.phase !== 'betting'; i++) {
    const kind = t.pub.choice?.kind;
    if (t.pub.phase === 'awaitRoll' && scenario === 'bet-star' && !t.play.contests.length) {
      t.show();
      const { uid, targets } = t.me(t.mover).usable[0];
      expect(t.try(t.mover, { type: 'useItem', turnId: t.pub.turn!.turnId, uid, target: prefer.target ?? targets[0] })).toEqual(ok);
    } else t.step(kind ? prefer[kind] : undefined);
  }
  expect(t.pub.phase).toBe('betting');
  if (show) t.show();
  return t;
}
/** Players who may bet, by team. */
const watching = (t: Table): string[][] => t.pub.teams.filter((_, i) => !t.pub.betting!.contest.sides.some((x) => x.team === i)).map((x) => x.members);
const coins = (t: Table, id: string) => t.pub.teams[t.me(id).team!].coins;
/** Time runs out, and then everyone has seen the bets. */
const lock = (t: Table) => t.m.tick(t.pub.endsAt!);

describe('when bets are open', () => {
  it('a Solo challenge lets the other pair bet, for ten seconds, and nobody else', () => {
    const t = betting('solo', 4, { prefer: { solo: 'hard' }, show: false });
    const { readyAt } = t.pub.turn!;
    // Time starts once the screens have shown what came before.
    expect(t.pub.endsAt).toBe((readyAt ?? t.m.clock) + 10_000);
    t.show();
    const { contest, quote, bettors, bets, left } = t.pub.betting!;
    expect(contest).toMatchObject({ type: 'solo', hard: true, won: null });
    expect(quote.rates).toEqual([1 / 0.35, 1 / 0.65]);
    expect([bets, left]).toEqual([null, null]);
    expect([...bettors].sort()).toEqual(watching(t).flat().sort());
    expect(bettors).toHaveLength(2);
    for (const id of bettors) expect(t.me(id)).toMatchObject({ actions: ['bet'], bet: { free: 20, reserved: 0, mine: null, options: [{ amount: 2, returns: [6, 3] }, { amount: 4, returns: [11, 6] }, { amount: 6, returns: [17, 9] }] } });
    // Even a teammate who takes no part can't.
    for (const id of t.pub.teams[contest.sides[0].team].members) {
      expect(t.me(id)).toMatchObject({ bet: null });
      expect(t.me(id).actions).not.toContain('bet');
      expect(t.bet(id, 0, 2)).toEqual(no('not_a_bettor'));
    }
  });

  it('a Duel lets every third team bet, and one between two teams doesn’t stop for it', () => {
    const t = betting('duel', 6);
    expect(t.pub.betting!.contest.sides).toHaveLength(2);
    expect(watching(t)).toHaveLength(1);
    expect(t.pub.betting!.quote.rates).toEqual([2, 2]);

    const two = Table.open(4, { scenario: 'duel', rounds: 3 });
    two.keepBetting = true;
    let duels = 0;
    while (two.pub.phase !== 'finished') {
      two.step();
      if (two.pub.betting) expect(two.pub.betting.contest.type).toBe('solo');
      duels = two.play.contests.filter((c) => c.type === 'duel' && c.won !== null).length;
    }
    expect(duels).toBeGreaterThanOrEqual(2);
  });

  it('a Star Challenge uses up its item, and waits for the bets before anything is drawn', () => {
    const t = betting('bet-star', 6);
    const { pawn } = t.pub.turn!;
    const { contest } = t.pub.betting!;
    expect(contest).toMatchObject({ id: 1, type: 'starChallenge', stake: { kind: 'star', amount: 0 }, won: null });
    expect(contest.sides.map((x) => x.players.length)).toEqual([1, 1]);
    expect(t.bag(pawn)).toEqual([]);
    expect(t.events.filter((e) => e.type === 'use')).toHaveLength(1);
    const { draws } = t.m.checkpoint().streams.itemContests;
    const [id] = watching(t).flat();
    expect(t.bet(id, 0, 4)).toEqual(ok);
    // The restart is in the middle of it.
    const back = t.restarted();
    expect(back.pub.betting).toEqual(t.pub.betting);
    expect(back.me(id).bet).toEqual(t.me(id).bet);
    for (const x of [t, back]) {
      lock(x);
      expect(x.m.checkpoint().streams.itemContests.draws).toBe(draws);
      expect(x.pub.teams.map((team) => team.stars)).toEqual([1, 1, 1]);
      lock(x);
      expect(x.m.checkpoint().streams.itemContests.draws).toBe(draws + 1);
      expect(x.play.contests).toHaveLength(1);
      // The loser carries something, so it is asked whether it defends, without a word about what it has.
      expect(x.pub.choice?.kind).toBe('defend');
      expect(coins(x, id)).toBe(24);
      lock(x);
      expect(x.play.contests[0]).toMatchObject({ won: true, settled: 'paid' });
      expect(x.bag(pawn)).toEqual([]);
      expect(x.pub.teams.map((team) => team.stars).sort()).toEqual([0, 1, 2]);
      // The turn is still theirs: they haven't rolled yet.
      expect(x.pub).toMatchObject({ phase: 'awaitRoll', betting: null });
    }
    expect(back.play.contests).toEqual(t.play.contests);
    expect(back.play.ledger).toEqual(t.play.ledger);
  });

  it('is asked before an Insurance Policy is, and both work', () => {
    const t = betting('bet-star', 6, { change: ({ inv }) => inv.bags.forEach((bag) => void bag.push({ uid: ++inv.made, id: ITEM.insurance, since: 1 })) });
    const [id] = watching(t).flat();
    expect(t.bet(id, 1, 6)).toEqual(ok);
    lock(t);
    expect(t.pub.choice).toBeNull();
    lock(t);
    // The bets are paid already while the loser decides.
    expect(t.pub.choice?.kind).toBe('defend');
    expect(coins(t, id)).toBe(14);
    t.show();
    const by = t.pub.players.find((p) => t.me(p.id).choice)!;
    t.phone(by.id, { type: 'answer', choiceId: t.me(by.id).choice!.id, option: t.me(by.id).choice!.options.find((o) => o.startsWith('block'))! });
    expect(t.pub.teams.map((x) => x.stars).sort()).toEqual([1, 1, 2]);
  });

  it('doesn’t open if no team that watches has a coin, and does if one has', () => {
    const poor = Table.open(6, { scenario: 'duel', rounds: 2 }).with(({ ledger }) => ledger.cash.fill(0));
    poor.keepBetting = true;
    while (!poor.play.contests.some((c) => c.won !== null)) {
      expect(poor.pub.phase).not.toBe('betting');
      poor.step();
    }
    // The screens then show who plays, as they did without betting.
    expect(poor.events.some((e) => e.type === 'ready')).toBe(true);

    const t = betting('bet-funds', 6);
    const [second, third] = t.pub.order.slice(1);
    expect(t.pub.betting!.bettors).toHaveLength(4);
    expect(t.me(t.pub.teams[second].members[0]).bet).toMatchObject({ free: 3, options: [{ amount: 2 }, { amount: 3 }] });
    for (const id of t.pub.teams[third].members) {
      expect(t.me(id)).toMatchObject({ actions: [], bet: { free: 0, options: [] } });
      expect(t.bet(id, 0, 1)).toEqual(no('bet_too_high'));
    }
  });

  it.each(ROSTERS)('works for every team size: %i players (trio: %s)', (players, trio) => {
    for (const scenario of ['solo', 'bet-star', 'duel']) {
      if (scenario !== 'solo' && players < 5) continue;
      const t = betting(scenario, players, { trio });
      const teams = watching(t);
      expect(teams).toHaveLength(t.pub.teams.length - t.pub.betting!.contest.sides.length);
      const before = t.pub.teams.map((x) => x.coins);
      // Everybody bets the least there is, and teammates on opposite outcomes.
      const chosen = teams.flatMap((members) => members.map((id, i) => ({ id, outcome: (i % 2) as Outcome })));
      for (const { id, outcome } of chosen) expect(t.bet(id, outcome, 2)).toEqual(ok);
      lock(t);
      expect(t.pub.betting!.bets!.map((b) => b.playerId).sort()).toEqual(chosen.map((c) => c.id).sort());
      lock(t);
      const { bets, contest, changes } = last(t, 'betsSettled')!;
      for (const { team, coins: n } of changes) expect(n).toBe(bets.filter((b) => b.team === team).reduce((sum, b) => sum + (betWon(b, contest) ? b.gross : 0) - b.amount, 0));
      for (const members of teams) {
        const { team } = t.me(members[0]);
        expect(t.play.ledger.entries.filter((e) => e.id.startsWith('bet/') && (e.from === team || e.to === team)).reduce((n, e) => n + (e.to === team ? e.amount : -e.amount), 0)).toBe(changes.find((c) => c.team === team)!.coins);
        if (scenario === 'solo') expect(t.pub.teams[team!].coins).toBe(before[team!] + changes.find((c) => c.team === team)!.coins);
      }
    }
  });
});

describe('coins that are reserved', () => {
  it('teammates share a wallet, pick for themselves, and can never reserve more than there is', () => {
    const t = betting('bet-funds', 6);
    const [a, b] = t.pub.teams[t.pub.order[1]].members;
    expect(t.bet(a, 0, 2)).toEqual(ok);
    // The team still owns all three. One is left to commit.
    expect(coins(t, a)).toBe(3);
    expect(t.me(a).bet).toMatchObject({ free: 1, reserved: 2, mine: { outcome: 0, amount: 2, gross: 3 }, options: [{ amount: 2 }, { amount: 3 }] });
    expect(t.me(b).bet).toMatchObject({ free: 1, reserved: 2, mine: null, options: [{ amount: 1, returns: [2, 3] }] });
    expect(t.bet(b, 1, 2)).toEqual(no('bet_too_high'));
    expect(t.bet(b, 1, 1)).toEqual(ok);
    // The first one can't grow into the other's coin, and keeps what they had.
    const before = t.m.checkpoint();
    expect(t.bet(a, 1, 3)).toEqual(no('bet_too_high'));
    expect({ ...t.m.checkpoint(), now: 0, version: 0 }).toEqual({ ...before, now: 0, version: 0 });
    expect(t.me(a).bet!.mine).toEqual({ outcome: 0, amount: 2, gross: 3 });
    // Taking one back frees it for the other.
    expect(t.cancel(b)).toEqual(ok);
    expect(t.bet(a, 1, 3)).toEqual(ok);
    expect(t.me(b).bet).toMatchObject({ free: 0, reserved: 3, options: [] });
    expect(t.me(b).actions).toEqual([]);
    expect(t.bet(b, 0, 1)).toEqual(no('bet_too_high'));
    lock(t);
    lock(t);
    // They bet against the winner.
    expect(coins(t, a)).toBe(0);
    expect(held(t.play.ledger, t.me(a).team!)).toBe(0);
  });

  it('a bet can be changed and taken back until it closes, and only the last one counts', () => {
    const t = betting('solo');
    const [a] = watching(t).flat();
    for (const [outcome, amount] of [[0, 2], [1, 6], [1, 4], [0, 6]] as [Outcome, number][]) {
      expect(t.bet(a, outcome, amount)).toEqual(ok);
      expect(t.me(a)).toMatchObject({ actions: ['bet', 'cancelBet'], bet: { free: 20 - amount, reserved: amount, mine: { outcome, amount } } });
    }
    expect(t.cancel(a)).toEqual(ok);
    expect(t.me(a)).toMatchObject({ actions: ['bet'], bet: { free: 20, reserved: 0, mine: null } });
    expect(t.cancel(a)).toEqual(no('no_bet'));
    expect(t.bet(a, 0, 4)).toEqual(ok);
    lock(t);
    lock(t);
    expect(coins(t, a)).toBe(23);
    expect(t.play.ledger.entries.filter((e) => e.id.startsWith('bet/')).map(({ reason, amount }) => [reason, amount])).toEqual([['bet', 4], ['payout', 7]]);
  });

  it('only takes bets that are on offer', () => {
    const t = betting('solo');
    const [a] = watching(t).flat();
    const before = t.m.checkpoint();
    for (const amount of [1, 3, 5, 7, 8]) expect(t.bet(a, 0, amount)).toEqual(no('invalid_bet'));
    for (const amount of [0, -2, 2.5, NaN, Infinity, '2', null, undefined]) expect(t.bet(a, 0, amount as number).ok).toBe(false);
    for (const outcome of [2, -1, '0', null, undefined]) expect(t.bet(a, outcome as Outcome, 2).ok).toBe(false);
    expect(t.bet(a, 0, 100)).toEqual(no('bet_too_high'));
    expect(t.m.checkpoint().play).toEqual(before.play);
  });

  it('the limits grow with the ordinary price of a star', () => {
    // Price Surge doesn't exist yet. `ordinaryPrice` is what will leave it out (Q253).
    const at = (price: number) => {
      const t = betting('solo', 4, { change: (play) => void (play.price = price) });
      return t.me(watching(t).flat()[0]).bet!.options.map((o) => o.amount);
    };
    expect([15, 25, 35].map(at)).toEqual([[2, 4, 6], [3, 6, 9], [4, 8, 12]]);
  });
});

describe('closing', () => {
  it('counts what the server heard before ten seconds, and nothing after', () => {
    const t = betting('solo');
    const [a, b] = watching(t).flat();
    const { endsAt } = t.pub;
    const { id } = t.pub.betting!;
    expect(t.m.tick(endsAt! - 1)).toBe(false);
    expect(t.bet(a, 0, 2)).toEqual(ok);
    const at = (now: number, by: string) => t.m.playerCommand(by, { commandId: `late${now}${by}`, command: { type: 'bet', bettingId: id, outcome: 0, amount: 4 } }, now);
    // Heard at the very moment it closes: too late, even though nothing has closed it yet. The press doesn't do that either.
    expect(at(endsAt!, b)).toEqual(no('betting_closed'));
    expect(t.pub.betting!.bets).toBeNull();
    expect(t.m.tick(endsAt!)).toBe(true);
    expect(t.pub.betting!.bets).toEqual([{ playerId: a, team: t.me(a).team, outcome: 0, amount: 2, gross: 3 }]);
    expect(at(endsAt! + 5, a)).toEqual(no('betting_closed'));
    expect(t.cancel(a)).toEqual(no('betting_closed'));
    lock(t);
    // The same press can't reach the next contest either.
    expect(at(t.m.clock, a)).toEqual(no('betting_closed'));
    expect(coins(t, a)).toBe(21);
  });

  it('keeps its ten seconds when everybody has bet, and goes on at once when nobody has', () => {
    const t = betting('solo');
    const { endsAt } = t.pub;
    for (const id of watching(t).flat()) expect(t.bet(id, 0, 2)).toEqual(ok);
    expect(t.pub.endsAt).toBe(endsAt);

    const none = betting('solo');
    const wallets = none.pub.teams.map((x) => x.coins);
    lock(none);
    expect(none.pub.betting).toBeNull();
    expect(none.play.contests[0].won).toBe(true);
    expect(none.events.some((e) => e.type === 'bets' || e.type === 'betsSettled')).toBe(false);
    expect(none.pub.teams.map((x) => x.coins).reduce((x, y) => x + y)).toBe(wallets.reduce((x, y) => x + y) + 10);
  });

  it('shows every bet at once, in the same order whoever was first, before anything is drawn', () => {
    const t = betting('duel', 8);
    const people = watching(t).flat();
    const draws = () => t.m.checkpoint().streams.duelContests.draws;
    const before = draws();
    const other = t.with(() => {});
    for (const id of people) expect(t.bet(id, 0, 2)).toEqual(ok);
    for (const id of [...people].reverse()) expect(other.bet(id, 0, 2)).toEqual(ok);
    expect(t.pub.betting!.bets).toBeNull();
    lock(t);
    const { bets } = t.pub.betting!;
    expect(bets).toHaveLength(4);
    // It doesn't tell who was first.
    lock(other);
    expect(other.pub.betting!.bets).toEqual(bets);
    expect(last(t, 'bets')).toMatchObject({ bets, contest: { won: null } });
    expect([draws(), t.play.contests[0].won]).toEqual([before, null]);
    // They stay up for a moment of their own.
    expect(t.pub.endsAt! - t.m.clock).toBe(playbackMs(t.events.slice(t.pub.turn!.seen)));
    expect(t.m.tick(t.pub.endsAt! - 1)).toBe(false);
    lock(t);
    expect([draws(), t.play.contests[0].won]).toEqual([before + 1, true]);
    expect(t.pub.betting).toBeNull();
  });

  it('repeated and out-of-date presses do nothing', () => {
    const t = betting('solo');
    const [a] = watching(t).flat();
    const { id } = t.pub.betting!;
    const send = (commandId: string, command: object) => t.m.playerCommand(a, { commandId, command }, t.m.clock);
    const bet = { type: 'bet', bettingId: id, outcome: 0, amount: 4 };
    expect(send('one', bet)).toEqual(ok);
    expect(send('two', { ...bet, amount: 2 })).toEqual(ok);
    // The first one again, as after a lost answer. It mustn't undo the second.
    expect(send('one', bet)).toEqual({ ok: true, duplicate: true });
    expect(t.me(a).bet!.mine!.amount).toBe(2);
    expect(send('three', { ...bet, bettingId: '1/betting/99' })).toEqual(no('betting_closed'));
    expect(send('four', { type: 'cancelBet', bettingId: 'x' })).toEqual(no('betting_closed'));
    expect(send('five', { type: 'cancelBet', bettingId: id })).toEqual(ok);
    expect(send('five', { type: 'cancelBet', bettingId: id })).toEqual({ ok: true, duplicate: true });
    expect(send('one', bet)).toEqual({ ok: true, duplicate: true });
    expect(t.me(a).bet!.mine).toBeNull();
    expect(held(t.play.ledger, t.me(a).team!)).toBe(0);
  });

  it('nothing else can be done meanwhile', () => {
    const t = betting('solo', 6);
    for (const p of t.pub.players) {
      expect(t.me(p.id)).toMatchObject({ usable: [], choice: null });
      expect(t.me(p.id).actions).not.toContain('sendItem');
      expect(t.try(p.id, { type: 'endTurn', turnId: t.pub.turn!.turnId }).ok).toBe(false);
      expect(t.try(p.id, { type: 'roll', turnId: t.pub.turn!.turnId, extra: false }).ok).toBe(false);
    }
  });
});

describe('paying out', () => {
  it('pays the frozen rate, and only the profit counts as income (Q255, Q365 B)', () => {
    const t = betting('duel', 6);
    const [a, b] = watching(t).flat();
    const team = t.me(a).team!;
    const before = moneyAwards(t.play.ledger);
    expect(t.bet(a, 0, 6)).toEqual(ok);
    expect(t.bet(b, 1, 4)).toEqual(ok);
    lock(t);
    lock(t);
    // The side that started it won: 12 back for 6, and nothing for the other 4.
    expect(last(t, 'betsSettled')!.changes).toEqual([{ team, coins: 2 }]);
    expect(t.pub.teams[team].coins).toBe(22);
    const after = moneyAwards(t.play.ledger);
    // The six that came back are no income, and the lost four take nothing away.
    expect(after.topEarner[team] - before.topEarner[team]).toBe(6);
    expect(after.bestRound[team]).toBe(before.topEarner[team] + 6);
    // It isn't the casino either.
    expect([after.highRoller, after.casinoAce]).toEqual([before.highRoller, before.casinoAce]);
    expect(t.play.ledger.entries.filter((e) => e.id.startsWith('bet/')).map(({ reason, amount, fresh }) => ({ reason, amount, fresh }))).toEqual([
      { reason: 'bet', amount: 6, fresh: 0 },
      { reason: 'payout', amount: 12, fresh: 6 },
      { reason: 'bet', amount: 4, fresh: 0 },
    ]);
  });

  it('comes before the contest pays, and touches none of its coins', () => {
    for (const bets of [true, false]) {
      const t = betting('duel', 6, { prefer: { stake: 'stake/coins' } });
      const { sides, stake } = t.pub.betting!.contest;
      const start = t.pub.teams.map((x) => x.coins);
      if (bets) for (const id of watching(t).flat()) expect(t.bet(id, 1, 6)).toEqual(ok);
      lock(t);
      if (bets) lock(t);
      expect(t.pub.teams[sides[0].team].coins).toBe(start[sides[0].team] + stake!.amount);
      expect(t.pub.teams[sides[1].team].coins).toBe(start[sides[1].team] - stake!.amount);
      const order = t.events.map((e) => e.type).filter((x) => ['bets', 'outcome', 'betsSettled', 'coins'].includes(x));
      expect(order).toEqual(bets ? ['bets', 'outcome', 'betsSettled', 'coins'] : ['outcome', 'coins']);
    }
  });

  it('a losing bet uses no Safety Net, no credit and leaves no debt', () => {
    const t = betting('bet-funds', 6, { change: ({ inv }) => inv.bags.forEach((bag) => void bag.push({ uid: ++inv.made, id: ITEM.safetyNet, since: 1 })) });
    const [a, b] = t.pub.teams[t.pub.order[1]].members;
    expect(t.bet(a, 1, 2)).toEqual(ok);
    expect(t.bet(b, 1, 1)).toEqual(ok);
    lock(t);
    lock(t);
    const team = t.me(a).team!;
    expect(t.pub.teams[team].coins).toBe(0);
    expect(t.play.ledger.creditUsed[team]).toBe(false);
    expect(t.play.inv.bags.flat().filter((x) => x.id === ITEM.safetyNet)).toHaveLength(6);
    expect(t.events.some((e) => e.type === 'refund')).toBe(false);
  });

  it('a team in debt can’t bet', () => {
    const t = betting('bet-funds', 6, { change: (play) => void (play.ledger.cash[play.opening.order[2]] = -4) });
    for (const id of t.pub.teams[t.pub.order[2]].members) {
      expect(t.me(id)).toMatchObject({ actions: [], bet: { free: 0, reserved: 0, options: [] } });
      expect(t.bet(id, 0, 1)).toEqual(no('bet_too_high'));
    }
  });
});

describe('the rates in a match', () => {
  it('go by finished public results, and are the same whatever anybody bets', () => {
    // The very first Solo challenge tests Luck, so nothing moves it. The second one can move.
    const t = betting('bet-odds');
    expect(t.pub.betting).toMatchObject({ contest: { skill: 4 }, quote: { chance: 0.6, moved: false } });
    lock(t);
    while (t.pub.phase !== 'betting') t.step();
    t.show();
    const { contest, quote } = t.pub.betting!;
    expect(contest.skill).toBe(0);
    expect(quote.moved).toBe(true);
    expect(quote).toEqual(quoteFor(contest, 0, evidenceOf(t.play.contests, t.play.results)));
    // This team lost six games of every skill, so its win pays more than 1.67.
    expect(quote.rates.map((x) => x.toFixed(2))).toEqual(['1.81', '2.23']);
    const people = watching(t).flat();
    for (const id of people) expect(t.bet(id, 0, 6)).toEqual(ok);
    expect(t.bet(people[0], 1, 2)).toEqual(ok);
    expect(t.cancel(people[1])).toEqual(ok);
    expect(t.pub.betting!.quote).toEqual(quote);
    lock(t);
    expect(t.pub.betting!.bets![0].gross).toBe(returnOf(quote, 1, 2));
  });

  it('a Duel’s move with both sides’ results', () => {
    const t = betting('bet-duel', 6);
    const { contest, quote } = t.pub.betting!;
    expect(contest.skill).toBe(3);
    // Winner against loser, or against another winner.
    expect(quote).toEqual(quoteFor(contest, 3, evidenceOf(t.play.contests, t.play.results)));
    expect(quote.chance).toBeGreaterThanOrEqual(0.5);
  });

  it('every finished contest and round game is remembered once, with its label', () => {
    const t = Table.open(6, { rounds: 8 });
    anything(t, 5);
    expect(t.play.results.map((r) => r.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (const c of t.play.contests) expect([c.won === null, c.skill]).toEqual([false, expect.any(Number)]);
  });

  it('a skill is only named once the contest is final', () => {
    const t = Table.open(6, { scenario: 'duel' });
    t.keepBetting = true;
    while (t.pub.phase !== 'betting') {
      t.step();
      const { choice } = t.pub;
      if (choice && 'contest' in choice) expect((choice.contest as Contest).skill).toBeNull();
    }
    expect(t.pub.betting!.contest.skill).not.toBeNull();
  });
});

describe('people who come and go (Q330 A)', () => {
  it('a spectator who leaves holds nobody up, and finds their bet when they are back', () => {
    const t = betting('solo');
    const [a] = watching(t).flat();
    expect(t.bet(a, 0, 4)).toEqual(ok);
    const { endsAt } = t.pub;
    t.m.setPlayerConnected(a, false, t.m.clock + 1000);
    expect(t.pub).toMatchObject({ endsAt, paused: false, waitingFor: [], recovery: [], betting: { left: null } });
    t.m.setPlayerConnected(a, true, t.m.clock + 1000);
    expect(t.me(a)).toMatchObject({ actions: ['bet', 'cancelBet'], bet: { mine: { outcome: 0, amount: 4 } } });
    t.m.setPlayerConnected(a, false, t.m.clock);
    lock(t);
    lock(t);
    expect(coins(t, a)).toBe(23);
  });

  it('time stands still for somebody who plays, and carries on where it was', () => {
    const t = betting('solo');
    const [a] = watching(t).flat();
    const [player] = t.pub.betting!.contest.sides[0].players;
    expect(t.bet(a, 0, 4)).toEqual(ok);
    t.m.tick(t.m.clock + 4000);
    const start = t.m.clock;
    t.m.setPlayerConnected(player, false, start);
    const left = t.pub.betting!.left!;
    expect(left).toBeGreaterThan(5000);
    expect(t.pub).toMatchObject({ endsAt: null, waitingFor: [player], recovery: [{ playerId: player, what: 'contest', helpers: [], allowed: false }] });
    expect(t.me(a)).toMatchObject({ actions: [], bet: { mine: { amount: 4 } } });
    expect(t.bet(a, 1, 2)).toEqual(no('betting_held'));
    expect(t.cancel(a)).toEqual(no('betting_held'));
    expect(t.m.tick(start + 600_000)).toBe(false);
    // Also through a restart, a pause and whatever else happens.
    const back = t.with(() => {});
    t.m.setPlayerConnected(player, true, start + 700_000);
    expect(t.pub).toMatchObject({ endsAt: start + 700_000 + left, waitingFor: [], recovery: [], betting: { left: null } });
    expect(t.bet(a, 1, 2)).toEqual(ok);

    // Or the host goes on without them.
    const { id } = back.pub.betting!;
    const now = back.m.clock;
    const host = (command: object) => back.m.hostCommand({ commandId: `${back.m.version}`, command }, back.m.clock);
    expect(host({ type: 'playWithout', bettingId: 'x', playerIds: [player] })).toEqual(no('stale'));
    expect(host({ type: 'playWithout', bettingId: id, playerIds: [player] })).toEqual(ok);
    expect(back.pub).toMatchObject({ endsAt: now + left, waitingFor: [], recovery: [], betting: { left: null } });
    expect(host({ type: 'playWithout', bettingId: id, playerIds: [player] })).toEqual(no('player_is_back'));
    lock(back);
    lock(back);
    expect(coins(back, a)).toBe(23);
  });

  describe('going on without someone covers only who the host was shown', () => {
    /** A Duel between two pairs, so that two people play, with a bet by somebody who doesn't. */
    const duel = () => {
      const t = betting('duel', 6);
      const [a, b] = t.pub.betting!.contest.sides.flatMap((x) => x.players);
      const [bettor] = watching(t).flat();
      expect(t.bet(bettor, 0, 4)).toEqual(ok);
      const set = (id: string, connected: boolean, at = t.m.clock) => t.m.setPlayerConnected(id, connected, at);
      return { t, a, b, bettor, set };
    };
    let n = 0;
    const goOn = (t: Table, ...playerIds: string[]) => t.m.hostCommand({ commandId: `without${++n}`, command: { type: 'playWithout', bettingId: t.pub.betting!.id, playerIds } }, t.m.clock);
    const held = (t: Table, ...ids: string[]) => {
      expect(t.pub).toMatchObject({ endsAt: null, waitingFor: ids, betting: { left: expect.any(Number) } });
      expect(t.pub.recovery).toEqual(ids.map((playerId) => ({ playerId, what: 'contest', helpers: [], allowed: false })));
      const { left } = t.pub.betting!;
      expect(t.m.tick(t.m.clock + 60_000)).toBe(false);
      expect(t.pub.betting!.left).toBe(left);
    };
    const running = (t: Table) => expect(t.pub).toMatchObject({ endsAt: expect.any(Number), waitingFor: [], recovery: [], betting: { left: null } });

    it('someone else who drops later stops the time again', () => {
      const { t, a, b, bettor, set } = duel();
      t.m.tick(t.m.clock + 2000);
      set(a, false);
      const { left } = t.pub.betting!;
      held(t, a);
      expect(goOn(t, a)).toEqual(ok);
      running(t);
      expect(t.pub.endsAt! - t.m.clock).toBe(left);
      set(b, false, t.m.clock + 1000);
      expect(t.pub.betting!.left).toBe(left! - 1000);
      held(t, b);
      expect(t.bet(bettor, 1, 2)).toEqual(no('betting_held'));
      // The one who came back doesn't change what the other is waited for.
      set(a, true);
      held(t, b);
      expect(goOn(t, a)).toEqual(no('player_is_back'));
      expect(goOn(t, b)).toEqual(ok);
      running(t);
      expect(t.pub.log.filter((x) => x.startsWith('The host goes on without'))).toEqual([`The host goes on without ${t.pub.players.find((p) => p.id === a)!.name}`, `The host goes on without ${t.pub.players.find((p) => p.id === b)!.name}`]);
      lock(t);
      lock(t);
      expect(t.pub.betting).toBeNull();
    });

    it('two at once can go together, or one by one', () => {
      const { t, a, b, set } = duel();
      set(a, false);
      set(b, false, t.m.clock + 500);
      held(t, ...t.pub.players.map((p) => p.id).filter((id) => id === a || id === b));
      const one = t.with(() => {});
      expect(goOn(t, a, b)).toEqual(ok);
      running(t);
      expect(goOn(one, a)).toEqual(ok);
      held(one, b);
      expect(goOn(one, a)).toEqual(no('player_is_back'));
      expect(goOn(one, b)).toEqual(ok);
      running(one);
      expect(one.pub.endsAt! - one.m.clock).toBe(t.pub.endsAt! - t.m.clock);
    });

    it('a press doesn’t cover somebody who dropped while it was on its way', () => {
      const { t, a, b, set } = duel();
      set(a, false);
      set(b, false);
      // The screen only named the first.
      expect(goOn(t, a)).toEqual(ok);
      held(t, b);
      // It may also be that the one it named is back.
      set(a, true);
      expect(goOn(t, a)).toEqual(no('player_is_back'));
      held(t, b);
    });

    it('it ends when that player is back, so dropping again stops the time again', () => {
      const { t, a, set } = duel();
      set(a, false);
      expect(goOn(t, a)).toEqual(ok);
      set(a, true, t.m.clock + 100);
      running(t);
      set(a, false, t.m.clock + 100);
      held(t, a);
    });

    it('never covers a spectator, or anyone who is here', () => {
      const { t, a, b, bettor, set } = duel();
      const { endsAt } = t.pub;
      set(bettor, false);
      expect(t.pub).toMatchObject({ endsAt, waitingFor: [], recovery: [] });
      set(a, false);
      const before = t.m.checkpoint();
      for (const list of [[], [b], [bettor], ['x'], undefined, 'p1', null, 5, [null]])
        expect(t.m.hostCommand({ commandId: `odd${++n}`, command: { type: 'playWithout', bettingId: t.pub.betting!.id, playerIds: list } }, t.m.clock)).toMatchObject({ ok: false });
      expect(t.m.checkpoint()).toEqual(before);
      expect(goOn(t, a, b, bettor)).toEqual(ok);
      running(t);
      set(b, false);
      held(t, b);
    });

    it('lasts through a pause, and somebody who drops in the pause is waited for after it', () => {
      const { t, a, b, set } = duel();
      set(a, false);
      expect(goOn(t, a)).toEqual(ok);
      const left = t.pub.endsAt! - t.m.clock;
      t.host({ type: 'pause' });
      t.m.tick(t.m.clock + 30_000);
      expect(goOn(t, a)).toEqual(no('paused'));
      set(b, false);
      expect(t.pub.recovery.map((r) => r.playerId)).toEqual([b]);
      expect(t.pub.betting!.left).toBe(left);
      t.m.tick(t.m.clock + 30_000);
      t.host({ type: 'resume' });
      held(t, b);
      expect(goOn(t, b)).toEqual(ok);
      expect(t.pub.endsAt! - t.m.clock).toBe(left);
    });

    it('a restart keeps who is covered while they are still away, and nobody else', () => {
      const { t, a, b, set } = duel();
      set(a, false);
      expect(goOn(t, a)).toEqual(ok);
      const left = t.pub.endsAt! - t.m.clock;
      const back = t.with(() => {});
      back.m.apply({ kind: 'recovered', now: back.m.clock });
      back.m.setHostConnected(true, back.m.clock);
      // Nobody is back yet. The one who was here before the restart is waited for.
      back.host({ type: 'resume' });
      held(back, b);
      expect(back.pub.betting!.left).toBe(left);
      back.m.setPlayerConnected(b, true, back.m.clock);
      running(back);
      expect(back.pub.endsAt! - back.m.clock).toBe(left);
      back.m.setPlayerConnected(b, false, back.m.clock);
      held(back, b);
      // The journal says the same.
      const again = t.with(() => {});
      for (const { input } of back.saved) expect(again.m.apply(input)).toEqual(ok);
      expect(again.m.checkpoint()).toEqual(back.m.checkpoint());
    });
  });

  it('nobody who is missing when bets open gets less time for it', () => {
    const t = Table.open(4, { scenario: 'solo', rounds: 3 });
    t.keepBetting = true;
    while (t.pub.choice?.kind !== 'solo') t.step();
    t.show();
    const { mover } = t;
    const mate = t.pub.teams[t.pub.turn!.team].members.find((id) => id !== mover)!;
    t.m.setPlayerConnected(mover, false, t.m.clock);
    t.host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
    t.phone(mate, { type: 'answer', choiceId: t.me(mate).choice!.id, option: 'standard' });
    expect(t.pub).toMatchObject({ phase: 'betting', endsAt: null, betting: { left: BET_RULES.windowMs } });
    // The screens still show the choice, if they show anything, before time starts again.
    const { readyAt } = t.pub.turn!;
    t.m.setPlayerConnected(mover, true, t.m.clock);
    expect(t.pub.endsAt).toBe((readyAt ?? t.m.clock) + BET_RULES.windowMs);
  });

  it('a pause keeps the time that was left, with or without somebody missing', () => {
    for (const missing of [false, true]) {
      const t = betting('solo');
      const [a] = watching(t).flat();
      const [player] = t.pub.betting!.contest.sides[0].players;
      expect(t.bet(a, 0, 2)).toEqual(ok);
      t.m.tick(t.m.clock + 3000);
      const left = t.pub.endsAt! - t.m.clock;
      t.host({ type: 'pause' });
      const paused = t.m.clock;
      expect(t.bet(a, 0, 4)).toEqual(no('paused'));
      expect(t.cancel(a)).toEqual(no('paused'));
      expect(t.me(a)).toMatchObject({ actions: [], bet: { mine: { amount: 2 } } });
      if (missing) {
        t.m.setPlayerConnected(player, false, paused + 5000);
        t.m.setPlayerConnected(player, true, paused + 9000);
      }
      t.m.tick(paused + 60_000);
      const from = t.m.clock;
      t.host({ type: 'resume' });
      expect(t.pub.endsAt! - from).toBe(left);
      expect(t.bet(a, 0, 4)).toEqual(ok);
    }
  });
});

describe('restarts and failed saves', () => {
  /** Everything but the clock and the counters. */
  const state = (t: Table) => {
    const { play, streams, phase } = t.m.checkpoint();
    return { play, streams, phase };
  };

  it('a restart at any point gives the same match, and never pays or takes twice', () => {
    for (const scenario of ['solo', 'duel', 'bet-star', 'bet-odds']) {
      const t = betting(scenario, 6);
      const people = watching(t).flat();
      t.bet(people[0], 0, 2);
      if (people[1]) t.bet(people[1], 1, 4);
      const left = t.pub.endsAt! - t.m.clock;
      const open = t.restarted();
      expect(open.pub.endsAt! - open.m.clock).toBe(left);
      expect(state(open)).toEqual(state(t));
      for (const p of t.pub.players) expect(open.me(p.id)).toEqual(t.me(p.id));
      lock(t);
      lock(open);
      const closed = t.restarted();
      expect(closed.pub.betting!.bets).toEqual(t.pub.betting!.bets);
      // The reveal is already settled on screen, but the bets keep their moment.
      expect(closed.pub.phase).toBe('betting');
      for (const x of [t, open, closed]) lock(x);
      const paid = t.restarted();
      for (const x of [open, closed, paid]) {
        expect(x.play.ledger).toEqual(t.play.ledger);
        expect(x.play.contests).toEqual(t.play.contests);
        expect(x.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
      }
      const ids = t.play.ledger.entries.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('replaying the saved inputs gives the same bets', () => {
    const t = Table.open(6, { scenario: 'bet-odds', rounds: 2 });
    t.keepBetting = true;
    const from = t.m.checkpoint();
    const start = t.saved.length;
    let n = 0;
    while (t.pub.phase !== 'finished') {
      if (t.pub.phase === 'betting') {
        t.show();
        for (const id of watching(t).flat()) if (t.me(id).bet?.options.length) t.bet(id, (n++ % 2) as Outcome, t.me(id).bet!.options[n % t.me(id).bet!.options.length].amount);
      }
      t.step();
    }
    expect(n).toBeGreaterThan(5);
    const again = t.with((_, s) => void Object.assign(s, from));
    for (const { input } of t.saved.slice(start)) expect(again.m.apply(input)).toEqual(ok);
    expect(again.m.checkpoint()).toEqual(t.m.checkpoint());
  });

  it('a save that fails changes nothing', () => {
    const t = betting('solo');
    const [a, b] = watching(t).flat();
    expect(t.bet(a, 0, 4)).toEqual(ok);
    const save = t.m.onSave;
    const fails = (act: () => unknown) => {
      const before = t.m.checkpoint();
      t.m.onSave = () => { throw new Error('disk full'); };
      const result = act();
      t.m.onSave = save;
      expect(t.m.checkpoint()).toEqual(before);
      return result;
    };
    expect(fails(() => t.bet(a, 1, 6))).toEqual(no('save_failed'));
    expect(fails(() => t.bet(b, 1, 6))).toEqual(no('save_failed'));
    expect(fails(() => t.cancel(a))).toEqual(no('save_failed'));
    expect(t.me(a).bet!.mine).toEqual({ outcome: 0, amount: 4, gross: 7 });
    const { endsAt } = t.pub;
    fails(() => { try { t.m.tick(endsAt!); } catch { /* The clock tries again. */ } });
    expect(t.pub.betting!.bets).toBeNull();
    t.m.tick(endsAt!);
    fails(() => { try { t.m.tick(t.pub.endsAt!); } catch { /* As above. */ } });
    expect(coins(t, a)).toBe(20);
    lock(t);
    expect(coins(t, a)).toBe(23);
  });
});

describe('what each device is sent', () => {
  it('a bet shows nowhere but on its own team’s phones, and there only as coins', () => {
    const t = betting('duel', 8);
    const [team, others] = watching(t);
    const [a, b] = team;
    const views = () => Object.fromEntries(t.pub.players.map((p) => [p.id, JSON.stringify(t.me(p.id))]));
    const [pub, before] = [JSON.stringify(t.pub), views()];
    expect(t.bet(a, 1, 6)).toEqual(ok);
    // Not even that something happened.
    expect(JSON.stringify(t.pub)).toBe(pub);
    expect(t.m.privateTo).toBe(t.me(a).team);
    const after = views();
    for (const p of t.pub.players) if (!team.includes(p.id)) expect(after[p.id]).toBe(before[p.id]);
    expect(others.every((id) => t.me(id).bet!.reserved === 0)).toBe(true);
    // The teammate sees that six are gone (Q382 A), and neither who took them nor on what.
    expect(t.me(b).bet).toMatchObject({ free: 14, reserved: 6, mine: null });
    const as = (outcome: Outcome) => {
      const x = t.with(() => {});
      expect(x.bet(a, outcome, 6)).toEqual(ok);
      return JSON.stringify([x.pub, x.me(b)]);
    };
    expect(as(0)).toBe(as(1));
    expect(t.cancel(a)).toEqual(ok);
    expect(JSON.stringify(t.pub)).toBe(pub);
    expect(views()).toEqual(before);
  });

  describe('the clock gives nothing away either', () => {
    /** Everything another device could see. */
    const seen = (t: Table, team: string[]) => JSON.stringify([t.pub, ...t.pub.players.filter((p) => !team.includes(p.id)).map((p) => t.me(p.id))]);

    it('the same window looks the same at every moment, with and without private activity', () => {
      for (const [scenario, players] of [['solo', 4], ['duel', 6], ['bet-star', 6]] as const) {
        // How far apart the presses are, and how far off the server's own beat.
        for (const [every, off] of [[600, 50], [300, 1], [900, 99], [1000, 0], [2600, 37]]) {
          const quiet = betting(scenario, players);
          const busy = quiet.with(() => {});
          const [team] = watching(busy);
          const [a] = team;
          const start = quiet.m.clock;
          const saves = quiet.saved.length;
          const versions = new Set<number>();
          let presses = 0;
          for (let at = 100; at < 9900; at += 100) {
            for (const t of [quiet, busy]) t.m.tick(start + at);
            if (at % every === 0) {
              // Placing, changing, one that is refused, taking back, and one that had nothing to take back.
              const command = [{ type: 'bet', outcome: 0, amount: 2 }, { type: 'bet', outcome: 1, amount: 4 }, { type: 'bet', outcome: 1, amount: 5 }, { type: 'cancelBet' }, { type: 'cancelBet' }][presses++ % 5];
              const result = busy.m.playerCommand(a, { commandId: `b${at}`, command: { bettingId: busy.pub.betting!.id, ...command } }, start + at + off);
              expect(result.ok).toBe([true, true, false, true, false][(presses - 1) % 5]);
            }
            expect(seen(busy, team), `${scenario}, a press every ${every} ms, ${at} ms in`).toBe(seen(quiet, team));
            versions.add(quiet.pub.version);
          }
          expect(presses).toBeGreaterThan(2);
          // The clock is still saved every second, so several saves went by.
          expect(versions.size).toBeGreaterThanOrEqual(9);
          expect(quiet.saved.length - saves).toBeGreaterThanOrEqual(9);
          expect(busy.saved.filter((x) => x.input.kind === 'tick')).toHaveLength(quiet.saved.length - saves);
          // And betting closes at the same moment.
          for (const t of [quiet, busy]) t.m.tick(start + 10_000);
          expect(busy.pub.version).toBe(quiet.pub.version);
        }
      }
    });

    it('a bet between two saves of the clock doesn’t put off the next one', () => {
      const quiet = betting('solo');
      const busy = quiet.with(() => {});
      const { version } = quiet.pub;
      const start = quiet.m.clock;
      busy.m.tick(start + 650);
      expect(busy.bet(watching(busy)[0][0], 0, 2)).toEqual(ok);
      for (const t of [quiet, busy]) {
        t.m.tick(start + 1300);
        expect(t.pub.version).toBe(version + 1);
      }
    });

    it('the time that is left after a crash doesn’t tell when somebody last bet', () => {
      const after = (press: boolean) => {
        const t = betting('solo');
        const from = t.m.checkpoint();
        const saved = t.saved.length;
        const start = t.m.clock;
        for (let at = 100; at <= 2700; at += 100) {
          t.m.tick(start + at);
          if (press && at === 2600) expect(t.m.playerCommand(watching(t)[0][0], { commandId: 'b', command: { type: 'bet', bettingId: t.pub.betting!.id, outcome: 0, amount: 2 } }, start + at + 50)).toEqual(ok);
        }
        // From the last checkpoint, and from an older one with the inputs after it.
        const now = t.with(() => {});
        const replayed = t.with((_, s) => void Object.assign(s, from));
        for (const { input } of t.saved.slice(saved)) expect(replayed.m.apply(input)).toEqual(ok);
        expect(replayed.m.checkpoint()).toEqual(t.m.checkpoint());
        return [now, replayed].map((x) => {
          expect(x.play.betting!.slips).toHaveLength(press ? 1 : 0);
          x.m.apply({ kind: 'recovered', now: x.m.clock });
          // At most one clock save is given back.
          expect(x.pub.endsAt! - x.pub.pausedAt!).toBeLessThanOrEqual(10_000 - 2700 + 1000);
          return JSON.stringify(x.pub);
        });
      };
      const [quiet, busy] = [after(false), after(true)];
      expect(quiet[1]).toBe(quiet[0]);
      expect(busy).toEqual(quiet);
    });

    it('a press just before the clock looks doesn’t open or close betting for everyone', () => {
      for (const scenario of ['solo', 'duel']) {
        // The screens still have a second and a half to go.
        const quiet = betting(scenario, 6).with((play, s) => {
          play.turn.readyAt = s.now + 1500;
          s.endsAt = s.now + 11_500;
        });
        const busy = quiet.with(() => {});
        const [team] = watching(busy);
        const { endsAt } = quiet.pub;
        const opens = endsAt! - 10_000;
        let n = 0;
        const press = (now: number, command: object) => busy.m.playerCommand(team[0], { commandId: `p${++n}`, command: { bettingId: busy.pub.betting?.id ?? 'x', ...command } }, now);
        const same = () => {
          expect(seen(busy, team)).toBe(seen(quiet, team));
          expect(busy.m.checkpoint().now).toBe(quiet.m.checkpoint().now);
        };
        const tick = (now: number) => {
          for (const t of [quiet, busy]) t.m.tick(now);
          same();
        };
        const bet = { type: 'bet', outcome: 0, amount: 2 };
        tick(opens - 40);
        expect(press(opens - 1, bet)).toMatchObject({ ok: false });
        same();
        // The screens are ready and the server's clock is about to notice.
        expect(press(opens, bet)).toEqual(ok);
        same();
        tick(opens + 60);
        for (let at = 160; at < 9900; at += 100) tick(opens + at);
        expect(press(endsAt! - 1, { type: 'cancelBet' })).toEqual(ok);
        same();
        // Time is up, whether or not the clock has looked.
        expect(press(endsAt!, bet)).toEqual(no('betting_closed'));
        expect(press(endsAt! + 30, { type: 'cancelBet' })).toEqual(no('betting_closed'));
        same();
        expect(busy.pub.phase).toBe('betting');
        tick(endsAt! + 60);
        expect(busy.pub.betting).toBeNull();
      }
    });
  });

  it('the history says nothing about bets before the result', () => {
    const t = betting('solo');
    const [a] = watching(t).flat();
    const log = JSON.stringify([t.pub.log, t.events]);
    expect(t.bet(a, 0, 6)).toEqual(ok);
    expect(JSON.stringify([t.pub.log, t.events])).toBe(log);
    lock(t);
    lock(t);
    expect(JSON.stringify(t.pub.log)).toContain('on bets');
  });
});

describe('betting changes nothing else', () => {
  it('the same match has the same dice, contests and prizes, whoever bets', () => {
    for (const [players, trio] of [[4, false], [7, true], [6, false]] as const) {
      const play = (bets: boolean) => {
        const t = Table.open(players, { trio, scenario: 'solo', rounds: 1 });
        t.keepBetting = true;
        let n = 0;
        while (t.pub.phase !== 'finished') {
          if (bets && t.pub.phase === 'betting') {
            t.show();
            for (const id of watching(t).flat()) if (t.me(id).bet?.options.length && t.bet(id, (n++ % 2) as Outcome, t.me(id).bet!.options[0].amount).ok === false) throw new Error('refused');
          }
          t.step();
        }
        return { n, contests: t.play.contests, results: t.play.results, streams: t.m.checkpoint().streams, pawns: t.play.race.pawns };
      };
      const [without, withBets] = [play(false), play(true)];
      expect(withBets.n).toBeGreaterThan(2);
      expect({ ...withBets, n: 0 }).toEqual(without);
    }
  });

  it('screens end up where the match is after every bet', () => {
    const t = betting('duel', 6);
    for (const id of watching(t).flat()) t.bet(id, 0, 6);
    lock(t);
    lock(t);
    const { turn } = t.pub;
    expect(turn!.events.reduce((x, e) => applyEvent(x, e, turn!.pawn), turn!.before).coins).toEqual(sceneNow(t.play).coins);
  });

  it('coins that were reserved are free again for what comes next', () => {
    const t = setUp({ at: 'p43', face: 1, players: 6 });
    expect(t.pub.teams.every((_, team) => available(t.play.ledger, team) === t.play.ledger.cash[team])).toBe(true);
  });
});
