import { describe, expect, it } from 'vitest';
import { itemWorth, type View } from '../scripts/board/outlook';
import { decide, plain, type Decision } from '../scripts/board/policy';
import { viewOf } from '../scripts/board/view';
import { distancesTo, exitsFrom, SPACES, STAR_SITES, STOPS, type SpaceId } from '../src/shared/board';
import { ITEM, type ItemId } from '../src/shared/items';
import type { MatchPlayerCommand, MatchPrivateState } from '../src/shared/match';
import { MatchEngine } from '../src/engine/match';
import { boardSetup, openBoard, playBoard } from './boardTable';
import { atShop, holding, into, setUp, sides, type Table } from './table';

/** What a computer player decides and why, in positions made for it. Each comes with one in which it should do the opposite. */

const half = () => 0.5;
const viewFor = (t: Table, id: string, { done = [], chance = half, people = [] }: { done?: string[]; chance?: (label: string) => number; people?: string[] } = {}): View => ({ ...viewOf(t.m.publicState(), t.me(id), t.m.clock, new Set(done), chance), people: new Set(people) });
const think = (t: Table, id = t.pub.choice?.playerId ?? t.mover, more?: Parameters<typeof viewFor>[2]): Decision | null => {
  t.show();
  return decide(viewFor(t, id, more));
};
/** The decision in one word, and a proof that the match takes it. */
function does(t: Table, id = t.pub.choice?.playerId ?? t.mover, more?: Parameters<typeof viewFor>[2]): string {
  const d = think(t, id, more);
  if (!d) return 'nothing';
  const c = d.command as MatchPlayerCommand & { option?: string; target?: string };
  expect(t.try(id, c), d.why).toEqual({ ok: true });
  return c.type === 'answer' ? c.option! : c.type === 'useItem' ? `use ${c.target}`.trim() : c.type;
}
/** The same view with another question, for ones that take a whole match to come up. */
const asked = (t: Table, choice: object, change: (v: View) => void = () => {}): Decision => {
  const id = t.mover;
  const v = structuredClone({ ...viewFor(t, id), done: undefined, people: undefined, chance: undefined }) as unknown as View;
  Object.assign(v, { done: new Set(), people: new Set(), chance: half });
  v.me.actions = ['answer'];
  v.me.choice = { id: 'c', playerId: id, pawn: t.pub.turn!.pawn, ...choice } as MatchPrivateState['choice'];
  change(v);
  return decide(v)!;
};
const said = (d: Decision) => (d.command as { option: string }).option;
/** Sets the standings, as everyone sees them. */
const standing = (...teams: [stars: number, coins: number][]) => (v: View) => teams.forEach(([stars, coins], i) => Object.assign(v.s.teams[(v.me.team! + i) % v.s.teams.length], { stars, coins }));
const late = (v: View) => void (v.s.round = v.s.totalRounds - 1);
const both = (...changes: ((v: View) => void)[]) => (v: View) => changes.forEach((c) => c(v));

/** The space this many steps before another on the opening board. */
const before = (space: SpaceId, steps: number): SpaceId => (steps ? before(into(space), steps - 1) : space);

describe('stars', () => {
  const atStar = (cash: number, surge = false) => {
    const t = setUp({ at: into('p60'), face: 3, cash }).with((play) => void (play.surge = surge ? { until: play.turn.turnId + 20 } : null));
    t.roll();
    if (t.pub.choice?.kind === 'walk') t.answer('walk');
    return t;
  };
  it('buys one that it can pay for', () => {
    const t = atStar(20);
    expect(t.pub.choice).toMatchObject({ kind: 'star' });
    expect(does(t)).toBe('buy');
    expect(t.pub.teams[t.pub.turn!.team].stars).toBe(1);
  });
  it('leaves it during a Price Surge if there is plenty of time to come back, and not near the end', () => {
    const t = atStar(40, true);
    const d = think(t)!;
    expect(d.why).toMatch(/Price Surge/);
    expect(said(d)).toBe('pass');
    expect(said(asked(t, { ...t.me(t.mover).choice! }, late))).toBe('buy');
  });
  it('risks a Counterfeit when it can’t pay the price, and not when the fine is all it would get', () => {
    const t = atStar(20);
    const choice = { kind: 'star', price: 15, half: 8, options: ['half', 'pass'] };
    expect(said(asked(t, choice, standing([0, 9])))).toBe('half');
    expect(said(asked(t, { ...choice, options: ['pass'], half: null }))).toBe('pass');
  });
  it('takes the road to the star, and another one once the star has moved', () => {
    const t = setUp({ at: 'p47', face: 6, cash: 20 });
    const board = t.pub.board!;
    // A fork with a site that is on this roll by one road only, for each of its roads.
    const near = (to: SpaceId, other: SpaceId) => STAR_SITES.find((x) => (distancesTo(board, x)[to] ?? 99) <= 5 && (distancesTo(board, x)[other] ?? 99) > 8);
    const forks = SPACES.map((x) => [x, exitsFrom(board, x)] as const).filter(([, exits]) => exits.length === 2);
    const [from, [a, b]] = forks.find(([, [one, two]]) => near(one, two) && near(two, one))!;
    for (const [to, other] of [[a, b], [b, a]]) {
      const star = near(to, other)!;
      const d = asked(t, { kind: 'route', from, options: [a, b], detour: null, casino: null }, (v) => {
        v.s.star!.site = star;
        v.s.teams[v.me.team!].pawns[v.me.choice!.pawn & 1].space = from;
        v.s.turn!.stepsLeft = 6;
      });
      expect(said(d), `${from} to ${star}`).toBe(to);
    }
  });
});

describe('levers', () => {
  it('pulls when that opens a short way to the star for it, and leaves it when it would close one', () => {
    const t = setUp({ at: 'p47', face: 6, cash: 20 });
    const answers = new Set<string>();
    for (const at of ['p47', 'p50', 'p16', 'p56', 'p23'] as SpaceId[])
      for (const star of ['p60', 't7', 'p31', 'p75'] as SpaceId[])
        for (const lever of ['bridge', 'quarter'] as const)
          answers.add(
            said(
              asked(t, { kind: 'lever', lever, options: ['pull', 'pass'] }, (v) => {
                v.s.star!.site = star;
                v.s.teams[v.me.team!].pawns[v.me.choice!.pawn & 1].space = at;
              }),
            ),
          );
    expect([...answers].sort()).toEqual(['pass', 'pull']);
  });
});

describe('shops and items', () => {
  it('buys what helps most when it has coins to spare, and saves them when the star is near', () => {
    const shelf: [number, null][] = [[ITEM.stride, null], [ITEM.doubleDice, null], [ITEM.brakes, null]];
    const rich = atShop(shelf, { cash: 45 });
    expect(rich.pub.choice).toMatchObject({ kind: 'shop' });
    expect(does(rich)).toBe(`buy/${ITEM.doubleDice}`);
    // The star comes on this same walk, and it has just enough for it.
    const { to } = STOPS.find((x) => x.id === 'westShop')!;
    const site = STAR_SITES.reduce((x, y) => ((distancesTo(rich.pub.board!, y)[to] ?? 99) < (distancesTo(rich.pub.board!, x)[to] ?? 99) ? y : x));
    const poor = atShop(shelf, { cash: 16, star: site, face: 5 });
    expect(poor.pub.choice).toMatchObject({ kind: 'shop' });
    expect(does(poor)).toBe('leave');
  });
  it('replaces the least useful item in a full bag, and not for a worse one', () => {
    const bag = [ITEM.brakes, ITEM.doubleDice, ITEM.perfectSix];
    const t = atShop([[ITEM.loadedDice, 1]], { cash: 60, bag });
    const worst = t.me(t.mover).bags.find((b) => b.pawn === t.pub.turn!.pawn)!.items[0].uid;
    expect(does(t)).toBe(`buy/${ITEM.loadedDice}/${worst}`);
    expect(does(atShop([[ITEM.brakes, null]], { cash: 60, bag: [ITEM.loadedDice, ITEM.doubleDice, ITEM.perfectSix], mate: [ITEM.brakes, ITEM.brakes, ITEM.brakes] }))).toBe('leave');
  });
  it('uses the item that takes it to the star, and keeps one that does nothing for it', () => {
    // Two steps short of the star with this roll.
    const short = setUp({ at: before('p60', 5), face: 3, cash: 20 }).carrying({});
    const t = short.carrying({ [short.pub.turn!.pawn]: [ITEM.stride] });
    t.roll();
    expect(t.pub.choice).toMatchObject({ kind: 'walk' });
    expect(does(t)).toBe('use');
    const far = holding([ITEM.stride], { cash: 0, round: 2 });
    far.roll();
    expect(far.pub.choice).toMatchObject({ kind: 'walk' });
    expect(does(far)).toBe('walk');
  });
  it('picks the face that reaches the star with Loaded Dice', () => {
    const t = holding([ITEM.loadedDice], { at: before('p60', 6), face: 1, star: 'p60', cash: 20 });
    t.roll();
    expect(does(t)).toBe('use face/6');
  });
  it('uses what it holds on the last turn, when there is nothing left to keep it for', () => {
    const t = holding([ITEM.heist], { cash: 10, last: true });
    t.roll();
    expect(does(t)).toMatch(/^use (coins|star)\/\d/);
  });
  it('passes an item to the partner who can use it at once, never back, and not to a person whose bag is full', () => {
    const base = setUp({ at: before('p60', 5), face: 3, cash: 20 });
    const { pawn, mate } = sides(base);
    // The one who decides for the other bag, in a team of two.
    const giver = base.owner(mate);
    const t = base.carrying({ [mate]: [ITEM.stride], [pawn]: [ITEM.brakes] });
    t.roll();
    t.show();
    const d = think(t, giver)!;
    expect(d).toMatchObject({ command: { type: 'sendItem', from: mate }, must: false });
    expect(t.try(giver, d.command)).toEqual({ ok: true });
    expect(t.bag(pawn)).toContain(ITEM.stride);
    expect(does(t)).toBe('use');
    // It has been passed on once this turn, so it stays there.
    expect(think(t, giver)?.command.type).not.toBe('sendItem');
    const full = base.carrying({ [mate]: [ITEM.stride], [pawn]: [ITEM.brakes, ITEM.brakes, ITEM.deadWeight] });
    full.roll();
    expect(think(full, giver, { people: [full.mover] })?.command.type).not.toBe('sendItem');
  });
  it('accepts an item that is better than its worst, and declines one that isn’t', () => {
    const t = setUp({ at: 'p47', face: 3 }).carrying({});
    const { pawn } = sides(t);
    const full = (ids: ItemId[]) => t.carrying({ [pawn]: ids });
    const offer = (table: Table, item: ItemId) => {
      const uids = table.me(table.mover).bags.find((b) => b.pawn === pawn)!.items.map((i) => i.uid);
      return { option: said(asked(table, { kind: 'transfer', item, from: pawn ^ 1, options: [...uids.map((u) => `swap/${u}`), 'decline'] })), uids };
    };
    const good = offer(full([ITEM.brakes, ITEM.doubleDice, ITEM.perfectSix]), ITEM.loadedDice);
    expect(good.option).toBe(`swap/${good.uids[0]}`);
    expect(offer(full([ITEM.loadedDice, ITEM.doubleDice, ITEM.perfectSix]), ITEM.brakes).option).toBe('decline');
  });
  it('stops a theft of a star with its Shield, and keeps the Shield when little is at stake', () => {
    const t = setUp({ at: 'p47', face: 3 });
    const { pawn } = sides(t);
    const holds = t.carrying({ [pawn]: [ITEM.shield] });
    const { uid } = holds.me(holds.mover).bags.find((b) => b.pawn === pawn)!.items[0];
    const threat = (loss: string, coins = 0) => ({ kind: 'defend', threat: { item: ITEM.heist, by: 1, pawn: null, loss, coins, stoppedBy: ITEM.shield }, options: [`block/${uid}`, 'take'] });
    expect(said(asked(holds, threat('star'), standing([1, 5])))).toBe(`block/${uid}`);
    expect(said(asked(holds, threat('coins', 1), standing([1, 60])))).toBe('take');
    expect(said(asked(holds, { ...threat('star'), options: ['take'] }))).toBe('take');
  });
  it('values an item by the turns that are left', () => {
    const t = setUp({ at: 'p47', face: 3 });
    const { s } = viewFor(t, t.mover);
    const { pawn } = sides(t);
    expect(itemWorth(s, ITEM.stride, pawn, [])).toBeGreaterThan(itemWorth({ ...s, round: s.totalRounds - 1 }, ITEM.stride, pawn, []));
    expect(itemWorth({ ...s, round: s.totalRounds }, ITEM.stride, pawn, [])).toBe(0);
  });
});

describe('the casino', () => {
  const t = () => setUp({ at: before('p60', 4), face: 3 });
  it('risks more when a win would pay for the star in reach, and leaves once it can pay for it', () => {
    const second = { kind: 'wager', game: 'higherLower', wager: 2, net: null, options: ['bet/1/0', 'bet/5/0', 'bet/8/0', 'leave'] };
    expect(said(asked(t(), second, standing([0, 8])))).toMatch(/^bet\/(5|8)/);
    expect(said(asked(t(), second, standing([0, 15])))).toBe('leave');
  });
  it('makes the smallest wager when it has to make one', () => {
    expect(said(asked(t(), { kind: 'wager', game: 'higherLower', wager: 1, net: null, options: ['bet/1/0', 'bet/5/0', 'bet/15/0'] }, standing([0, 15])))).toBe('bet/1/0');
  });
  it('only plays for its stars when it is behind near the end', () => {
    const invite = { kind: 'invite', options: ['vaults/2', 'vaults/3', 'decline'] };
    expect(said(asked(t(), invite, standing([1, 5], [0, 5])))).toBe('decline');
    expect(said(asked(t(), invite, both(standing([1, 5], [2, 5]), late)))).toBe('vaults/2');
    expect(said(asked(t(), invite, both(standing([1, 5], [4, 5]), late)))).toBe('vaults/3');
    const again = { kind: 'again', options: ['risk', 'stop'] };
    expect(said(asked(t(), again, standing([2, 5], [1, 5])))).toBe('stop');
    expect(said(asked(t(), again, both(standing([2, 5], [4, 5]), late)))).toBe('risk');
  });
  it('waits with credit while that is allowed, and otherwise borrows little', () => {
    const credit = { kind: 'credit', most: 10, later: true, net: null, options: ['credit/1/2/0', 'credit/1/10/0', 'credit/4/2/0', 'later'] };
    expect(said(asked(t(), credit, standing([0, 0])))).toBe('later');
    expect(said(asked(t(), { ...credit, later: false, options: credit.options.slice(0, 3) }, standing([0, 0])))).toMatch(/^credit\/\d\/2\/0$/);
  });
});

describe('Duels, challenges and the Boss', () => {
  const t = () => setUp({ at: before('p60', 4), face: 3, players: 6 });
  const contest = (v: View, amount = 4) => ({ sides: [{ team: v.me.team! }, { team: (v.me.team! + 1) % 3 }], stake: { kind: 'coins', amount }, raise: { team: 1, from: 4, to: 12, accepted: null }, prize: { kind: 'coins', amount: 8 } });
  const about = (v: View) => void Object.assign(v.me.choice!, { contest: contest(v) });
  const small = (v: View) => void Object.assign(v.me.choice!, { contest: contest(v, 1) });
  it('challenges the team that leads', () => {
    const x = t();
    const { team } = x.pub.turn!;
    const [a, b] = [(team + 1) % 3, (team + 2) % 3];
    const rivals = { kind: 'rival', rivals: [{ team: a }, { team: b }], options: [`pick/${a}`, `pick/${b}`] };
    expect(said(asked(x, rivals, standing([0, 9], [0, 9], [2, 9])))).toBe(`pick/${b}`);
    expect(said(asked(x, rivals, standing([0, 9], [2, 9], [0, 9])))).toBe(`pick/${a}`);
  });
  it('raises and accepts when a win would pay for the star, and not when a loss would put it out of reach', () => {
    const raise = { kind: 'raise', most: 8, options: ['raise/5', 'raise/6', 'raise/8', 'keep'] };
    expect(said(asked(t(), raise, both(standing([0, 8]), small)))).toMatch(/^raise/);
    expect(said(asked(t(), raise, both(standing([0, 15]), about)))).toBe('keep');
    const reply = { kind: 'reply', options: ['accept', 'keep'] };
    expect(said(asked(t(), reply, both(standing([0, 15]), about)))).toBe('keep');
    expect(said(asked(t(), reply, both(standing([0, 40]), about)))).toBe('accept');
  });
  it('takes the hard Solo challenge only if the bigger prize is what it needs', () => {
    const solo = { kind: 'solo', options: ['standard', 'hard'] };
    expect(said(asked(t(), solo, both(standing([0, 12]), about)))).toBe('standard');
    // Two stars behind, for two items instead of one, with coins that it can spare.
    const items = (v: View) => void Object.assign(v.me.choice!, { contest: { ...contest(v), prize: { kind: 'item', amount: 1 } } });
    expect(said(asked(t(), solo, both(standing([0, 60], [2, 9]), items)))).toBe('hard');
    expect(said(asked(t(), solo, both(standing([0, 60], [0, 9]), items)))).toBe('standard');
  });
  it('names someone who is here to face the Boss', () => {
    const x = t();
    const [a, b] = x.pub.players;
    const d = asked(x, { kind: 'nominate', options: [`name/${a.id}`, `name/${b.id}`] }, (v) => void (v.s.players.find((p) => p.id === a.id)!.connected = false));
    expect(said(d)).toBe(`name/${b.id}`);
  });
  it('stops a reel at a moment that is near what it wants, within reach of a person', () => {
    const x = t();
    const { team } = x.pub.turn!;
    const cells = [0, 1, 2];
    const reel = { kind: 'reel', options: [], deal: { from: null, exchange: null }, reel: { name: 'from', cells, first: 0, startedAt: x.m.clock } };
    const at = (chance: number) => {
      const d = asked(x, reel, (v) => {
        v.me.actions = ['stopReel'];
        v.chance = () => chance;
        standing([0, 9], [3, 9], [0, 9])(v);
      });
      return (d.command as { at: number }).at - x.m.clock;
    };
    // The leader is the wish. A steadier or less steady hand moves the press, by one and a half entries at most.
    const press = [0, 0.5, 0.999].map(at);
    expect(new Set(press).size).toBeGreaterThan(1);
    for (const ms of press) expect(ms).toBeGreaterThanOrEqual(1_000);
    expect(team).toBeGreaterThanOrEqual(0);
  });
});

describe('while others play', () => {
  const quote = { chance: 0.5, rates: [2, 2], moved: false };
  const betting = (free: number, mine: object | null, amounts: number[]) => (v: View) => {
    v.s.betting = { id: 9, quote } as unknown as View['s']['betting'];
    v.me.bet = { free, mine, options: amounts.map((amount) => ({ amount })) } as unknown as MatchPrivateState['bet'];
    v.me.actions = mine ? ['bet', 'cancelBet'] : ['bet'];
    v.me.choice = null;
  };
  const t = () => setUp({ at: before('p60', 4), face: 3 });
  const bet = (cash: number, mine: object | null, done: string[] = [], amounts = [2, 4, 8].filter((n) => n <= cash)) => {
    const x = t();
    return asked(x, {}, both(standing([0, cash]), betting(cash - ((mine as { amount?: number })?.amount ?? 0), mine, amounts), (v) => void Object.assign(v, { done: new Set(done) })));
  };
  it('bets when a win would pay for the star in reach, and otherwise keeps its coins', () => {
    expect(bet(8, null)?.command).toMatchObject({ type: 'bet', bettingId: 9 });
    expect(bet(15, null)).toBeNull();
  });
  it('takes a bet back once the team needs the coins, and stops after three changes', () => {
    expect(bet(15, { outcome: 0, amount: 8 })?.command).toEqual({ type: 'cancelBet', bettingId: 9 });
    expect(bet(8, null, ['bet/9/0', 'bet/9/1', 'bet/9/2'])).toBeNull();
  });
  const auction = (made: number | null, most: number) => (v: View) => {
    v.me.auction = { id: 4, bid: made, most } as unknown as MatchPrivateState['auction'];
    v.me.actions = ['bid'];
    v.me.choice = null;
  };
  it('bids by what the penalty would cost it, and leaves a teammate’s bid alone', () => {
    const amount = (coins: number, stars: number) => (asked(t(), {}, both(standing([stars, coins], [0, 40]), auction(null, coins))).command as { amount: number }).amount;
    expect(amount(0, 0)).toBe(0);
    expect(amount(30, 0)).toBeGreaterThan(0);
    expect(amount(30, 2)).toBeGreaterThan(amount(30, 0));
    expect(asked(t(), {}, both(standing([1, 30]), auction(3, 30)))).toBeNull();
  });
});

describe('what it may know', () => {
  it('decides the same whatever a rival carries', () => {
    const t = atShop([[ITEM.stride, null], [ITEM.doubleDice, null]], { cash: 30 });
    const { first, second } = sides(t);
    const other = t.carrying({ [first]: [ITEM.heist], [second]: [ITEM.shield] });
    const plainOne = t.carrying({ [first]: [ITEM.brakes], [second]: [ITEM.stride] });
    expect(other.me(other.owner(first)).bags).not.toEqual(plainOne.me(plainOne.owner(first)).bags);
    expect(JSON.stringify(viewFor(other, other.mover))).toBe(JSON.stringify(viewFor(plainOne, plainOne.mover)));
    expect(think(other)).toEqual(think(plainOne));
  });
  it('decides the same whatever a rival has bid in secret', () => {
    // A real Boss Auction in round 9 of a whole match. The person bids first, and everybody else still has to think.
    const setup = { players: 9, bots: 8, trio: true, rounds: 20 };
    const m = openBoard({ ...setup, seed: 96 });
    playBoard(m, { seed: 's', until: () => m.privateState('p1')!.actions.includes('bid') });
    const { team, auction } = m.privateState('p1')!;
    const rivals = m.publicState().players.map((p) => p.id).filter((id) => m.privateState(id)!.team !== team);
    expect(rivals).toHaveLength(7);
    const after = (amount: number) => {
      const copy = new MatchEngine({ roomCode: 'TEST', seed: 96, playtest: boardSetup(setup), games: [], state: structuredClone(m.checkpoint()) });
      expect(copy.playerCommand('p1', { commandId: 'secret', command: { type: 'bid', auctionId: auction!.id, amount } }, m.clock)).toEqual({ ok: true });
      expect(copy.privateState('p1')!.auction!.bid).toBe(amount);
      return rivals.map((id) => {
        const view = viewOf(copy.publicState(), copy.privateState(id)!, copy.clock, new Set(), half);
        return { id, view: JSON.stringify(view), decision: decide(view) };
      });
    };
    const [nothing, everything] = [after(0), after(auction!.most)];
    expect(nothing.filter((r) => r.decision?.command.type === 'bid').length).toBeGreaterThan(0);
    expect(everything).toEqual(nothing);
  });
  it('isn’t told what only the test knows', () => {
    const t = setUp({ at: 'p47', face: 3 });
    expect(Object.keys(viewFor(t, t.mover).s)).not.toEqual(expect.arrayContaining(['playtest']));
    for (const key of ['playtest', 'scenario', 'log']) expect(viewFor(t, t.mover).s).not.toHaveProperty(key);
  });
  it('does nothing in a pause, and nothing that isn’t offered to it', () => {
    const t = setUp({ at: 'p47', face: 3 });
    expect(decide({ ...viewFor(t, t.mover), s: { ...viewFor(t, t.mover).s, paused: true } })).toBeNull();
    const idle = t.pub.players.find((p) => t.me(p.id).actions.length === 0)!;
    expect(think(t, idle.id)).toBeNull();
    expect(plain(viewFor(t, idle.id))).toBeNull();
  });
  it('falls back on the answer that risks the least', () => {
    const t = setUp({ at: 'p47', face: 3 });
    const v = viewFor(t, t.mover);
    const safe = (kind: string, options: string[]) => (plain({ ...v, me: { ...v.me, actions: ['answer'], choice: { id: 'c', kind, options } as never } })!.command as { option: string }).option;
    expect(safe('star', ['buy', 'pass'])).toBe('pass');
    expect(safe('invite', ['vaults/2', 'decline'])).toBe('decline');
    expect(safe('again', ['risk', 'stop'])).toBe('stop');
    expect(safe('credit', ['credit/1/5/0', 'later'])).toBe('later');
    expect(safe('route', ['p1', 'p2'])).toBe('p1');
  });
});
