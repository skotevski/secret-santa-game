import { describe, expect, it } from 'vitest';
import { playbackAt, shownItems, shownPawn, shownPrices, shownTotals } from '../src/client/greybox/board/playback';
import { byShare } from '../src/engine/auction';
import { whyNot } from '../src/engine/fortune';
import { stream } from '../src/engine/foundation/streams';
import type { SpaceId } from '../src/shared/board';
import { FORTUNE_LIST, FORTUNES, type Fortune, type Luck } from '../src/shared/fortune';
import { ITEM } from '../src/shared/items';
import { playbackMs } from '../src/shared/turnEvents';
import { coinsOf, landOn, type Place, QUIET, quietTurn, starsOf } from './newSpaces';
import { ROSTERS, spinning, Table, valueFor } from './table';

const SPACE: Record<Luck, SpaceId> = { lucky: 'p20', unlucky: 'p27' };
const START = Table.open(4);
const lands = new Map<Fortune, object>();
/** Lands on the wheel, which stops here. */
function spun(luck: Luck, fortune: Fortune, place: Place = {}): Table {
  if (!lands.has(fortune)) lands.set(fortune, spinning(START, fortune).m.checkpoint().streams.fortune);
  return landOn(SPACE[luck], place, (s) => void (s.streams.fortune = structuredClone(lands.get(fortune)) as { value: number; draws: number }));
}
const last = (t: Table, type: string) => t.events.filter((e) => e.type === type).at(-1);
const why = (t: Table) => (last(t, 'fortune') as { why: string | null }).why;
/** How far the pawn's next own roll goes, showing this. Rivals do nothing in between. */
function nextRoll(t: Table, face: number, which: 'own' | 'partner'): number {
  const pawn = t.pub.turn!.pawn ^ (which === 'own' ? 0 : 1);
  t.show();
  let at = t;
  do at = quietTurn(at);
  while (at.play.opening && at.pub.phase === 'handoff' && nextPawn(at) !== pawn);
  at.step();
  if (at.pub.phase === 'scheduledGame') at.step();
  expect(at.pub.turn!.pawn).toBe(pawn);
  const now = at.with((_, s) => void (s.streams.dice = { value: valueFor(face, 6), draws: 0 }));
  now.roll();
  return (last(now, 'roll') as unknown as { total: number }).total;
}
const nextPawn = (t: Table) => {
  const copy = t.with(() => {});
  copy.step();
  if (copy.pub.phase === 'scheduledGame') copy.step();
  return copy.pub.turn!.pawn;
};

describe('the wheel', () => {
  it('has the approved shares, which are true for both spaces (Q390 A)', () => {
    expect(Object.fromEntries(FORTUNE_LIST.map((f) => [f, FORTUNES[f].share]))).toEqual({ coins: 38, many: 12, own: 10, item: 12, partner: 10, shop: 8, roll: 3, rivals: 2, jackpot: 5 });
    const draw = stream({}, 'x', 4);
    const n = 60_000;
    const met: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const f = byShare(FORTUNES, draw);
      met[f] = (met[f] ?? 0) + 1;
    }
    for (const f of FORTUNE_LIST) expect(Math.abs((100 * met[f]) / n - FORTUNES[f].share), f).toBeLessThan(0.8);
  });

  it('spins once, never again after a restart, and leaves the other sequences alone', () => {
    const t = spun('lucky', 'item');
    t.show();
    const { streams } = t.m.checkpoint();
    expect(streams.fortune.draws).toBe(1);
    const back = t.restarted();
    expect(back.play).toEqual(t.play);
    expect(back.m.checkpoint().streams).toEqual(streams);
    const coins = spun('lucky', 'coins').m.checkpoint().streams;
    for (const name of ['stars', 'shelves', 'games']) expect(coins[name]).toEqual(streams[name]);
  });

  it('changes nothing if it can’t be saved, and pays once however often the button is pressed', () => {
    const t = Table.open(4, { scenario: 'lucky-jackpot' });
    t.show();
    const [state, save] = [t.m.checkpoint(), t.m.onSave];
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    const roll = { type: 'roll', turnId: t.pub.turn!.turnId, extra: false };
    expect(t.try(t.mover, roll).ok).toBe(false);
    expect(t.m.checkpoint()).toEqual(state);
    t.m.onSave = save;
    const cash = coinsOf(t)[0];
    t.phone(t.mover, roll);
    expect(coinsOf(t)[0]).toBe(cash + 20);
    // A second press of the same button.
    expect(t.try(t.mover, roll).ok).toBe(false);
    expect(coinsOf(t)[0]).toBe(cash + 20);
  });
});

describe('each outcome', () => {
  it.each<[Luck, Fortune, number, number]>([
    ['lucky', 'coins', 15, 20],
    ['lucky', 'many', 15, 25],
    ['lucky', 'jackpot', 15, 35],
    ['unlucky', 'coins', 15, 10],
    ['unlucky', 'many', 15, 5],
    ['unlucky', 'jackpot', 15, 8],
    ['unlucky', 'jackpot', 20, 10],
    ['unlucky', 'jackpot', 1, 1],
    // It never takes more than there is, and never brings or deepens debt.
    ['unlucky', 'coins', 3, 0],
    ['unlucky', 'many', 7, 0],
    ['unlucky', 'coins', 0, 0],
    ['unlucky', 'many', -6, -6],
    ['unlucky', 'jackpot', -6, -6],
    ['lucky', 'coins', -6, -1],
  ])('%s %s: from %i coins to %i', (luck, fortune, before, after) => {
    const t = spun(luck, fortune, { coins: [before, 12] });
    expect(coinsOf(t)).toEqual([after, 12]);
    expect(why(t)).toBeNull();
    expect(last(t, 'coins')).toEqual({ type: 'coins', why: luck, changes: [{ team: t.pub.turn!.team, coins: after - before }] });
    expect(t.pub.phase).toBe('handoff');
  });

  it('changes the next roll of the right pawn, once', () => {
    expect(nextRoll(spun('lucky', 'own'), 3, 'own')).toBe(5);
    expect(nextRoll(spun('unlucky', 'own'), 5, 'own')).toBe(3);
    expect(nextRoll(spun('unlucky', 'own'), 1, 'own')).toBe(1);
    expect(nextRoll(spun('lucky', 'partner'), 3, 'partner')).toBe(6);
    expect(nextRoll(spun('unlucky', 'partner'), 6, 'partner')).toBe(4);
    expect(nextRoll(spun('unlucky', 'roll'), 6, 'own')).toBe(3);
    expect(nextRoll(spun('unlucky', 'roll'), 2, 'own')).toBe(2);
  });

  it('Free item: one item that only the team hears about, unless it is powerful', () => {
    const t = spun('lucky', 'item');
    const { pawn, team } = t.pub.turn!;
    expect(t.bag(pawn)).toHaveLength(1);
    const gain = last(t, 'gain') as { item: number | null };
    expect([null, t.bag(pawn)[0]]).toContain(gain.item);
    for (const p of t.pub.players.filter((x) => x.team !== team)) expect(JSON.stringify(t.me(p.id))).not.toContain(`"uid":${t.play.inv.bags[pawn][0].uid}`);
  });

  it('Free item with a full bag: whoever decides for the pawn makes room or leaves it, also after a restart', () => {
    const full = [ITEM.shield, ITEM.payday, ITEM.rainBoots];
    for (const take of [true, false]) {
      const t = spun('lucky', 'item', { bags: { 0: full } }).restarted();
      const { pawn } = t.pub.turn!;
      expect(t.pub.choice?.kind).toBe('item');
      const { choice } = t.me(t.pub.choice!.playerId);
      const option = choice!.options.find((o) => (o === 'pass' ? !take : take))!;
      const other = t.pub.players.find((p) => p.id !== t.pub.choice!.playerId)!.id;
      t.show();
      expect(t.try(other, { type: 'answer', choiceId: choice!.id, option }).ok).toBe(false);
      t.answer(option);
      expect(t.bag(pawn)).toHaveLength(3);
      expect(t.bag(pawn).join() === full.join()).toBe(!take);
      expect(t.pub.phase).toBe('handoff');
    }
  });

  it('Lose an item: a random one, and the room only hears that one is gone', () => {
    const t = spun('unlucky', 'item', { bags: { 0: [ITEM.stride, ITEM.shield], 1: [ITEM.payday] } });
    const { pawn } = t.pub.turn!;
    expect([t.bag(pawn).length, t.bag(pawn ^ 1)]).toEqual([1, [ITEM.payday]]);
    expect(last(t, 'purge')).toEqual({ type: 'purge', pawns: [pawn] });
    // No Shield or policy asks about it.
    expect(t.pub.choice).toBeNull();
  });

  it('Pass the hat takes up to 3 from every rival, and Pay the table gives them all the same', () => {
    const hat = spun('lucky', 'rivals', { players: 8, coins: [10, 1, -4, 20] });
    expect(coinsOf(hat)).toEqual([14, 0, -4, 17]);
    const pay = (coins: number) => coinsOf(spun('unlucky', 'rivals', { players: 8, coins: [coins, 1, -4, 20] }));
    expect(pay(10)).toEqual([1, 4, -1, 23]);
    expect(pay(8)).toEqual([2, 3, -2, 22]);
    expect(pay(3)).toEqual([0, 2, -3, 21]);
  });

  it('Shop sale and Pricey shop wait for the team’s next shop, don’t add up, and cancel each other', () => {
    const change = (luck: Luck, before: number) => {
      const t = spun(luck, 'shop', { change: (play, { team }) => void (play.inv.shopChange[team] = before) });
      return [t.pub.teams[t.pub.turn!.team].shopChange, why(t), coinsOf(t)[0]];
    };
    expect(change('lucky', 0)).toEqual([-3, null, 15]);
    expect(change('unlucky', 0)).toEqual([3, null, 15]);
    expect(change('lucky', 3)).toEqual([0, null, 15]);
    expect(change('unlucky', -3)).toEqual([0, null, 15]);
    // The same one again would change nothing, so it is 5 coins instead (Q391 A).
    expect(change('lucky', -3)).toEqual([-3, 'sameShop', 20]);
    expect(change('unlucky', 3)).toEqual([3, 'sameShop', 10]);
  });
});

describe('Roll again', () => {
  const again = (face: number, place: Place = {}) => {
    const t = spun('lucky', 'roll', place).with((_, s) => void (s.streams.extraRoll = { value: valueFor(face, 6), draws: 0 }));
    t.keepBetting = true;
    return t;
  };
  it('waits for a press, and then walks and lands like any roll', () => {
    const t = again(2);
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', turn: { again: true, stepsLeft: 0 } });
    // The time for items is over, and the turn can't be ended yet.
    const { turnId, pawn } = t.pub.turn!;
    const holding = t.carrying({ [pawn]: [ITEM.stride] });
    holding.show();
    expect(holding.use(ITEM.stride).ok).toBe(false);
    expect(t.try(t.mover, { type: 'endTurn', turnId }).ok).toBe(false);
    const back = t.restarted();
    back.roll();
    expect(last(back, 'roll')).toMatchObject({ total: 2, again: true });
    expect(back.play.race.pawns[pawn]).toBe('p21');
    expect(back.pub.turn!.again).toBe(false);
    expect(coinsOf(back)[0]).toBe(18);
    expect(back.pub.phase).toBe('handoff');
  });

  it('is only the die: what waits for the next roll goes on waiting', () => {
    const t = again(6);
    const waiting = t.with((play) => {
      const { pawn } = t.pub.turn!;
      play.inv.bonus[pawn] = 2;
      play.inv.slowed[pawn] = true;
      play.inv.backwards[pawn] = true;
    });
    waiting.roll();
    if (waiting.pub.choice) waiting.step();
    expect(last(waiting, 'roll')).toMatchObject({ total: 6, bonus: 0 });
    const { pawn } = waiting.pub.turn!;
    expect([waiting.play.inv.bonus[pawn], waiting.play.inv.slowed[pawn], waiting.play.inv.backwards[pawn]]).toEqual([2, true, true]);
  });

  it('comes once in a turn. A second one pays 5 coins, so no turn goes on forever', () => {
    // Five steps on is the next Lucky space, past the West shop and the fork.
    const t = again(5, { coins: [0, 0] });
    const next = spinning(t, 'roll');
    next.keepBetting = true;
    next.roll();
    while (next.pub.choice) next.answer(next.pub.choice.kind === 'route' ? 'p23' : 'leave');
    expect(next.events.filter((e) => e.type === 'fortune')).toMatchObject([{ why: null }, { why: 'rolledAgain' }]);
    expect(coinsOf(next)[0]).toBe(5);
    expect(next.pub.phase).toBe('handoff');
  });

  it('can buy the star on the way, and the host can roll for somebody who is gone', () => {
    const t = again(6, { star: 't0', coins: [20, 0] });
    const { activePlayerId, turnId } = t.pub.turn!;
    t.show();
    t.m.setPlayerConnected(activePlayerId, false, t.m.clock);
    t.host({ type: 'rollFor', turnId, extra: true });
    while (t.pub.choice) {
      const { kind, playerId } = t.pub.choice;
      t.m.setPlayerConnected(playerId, true, t.m.clock);
      if (t.pub.paused) t.host({ type: 'resume' });
      t.answer(kind === 'route' ? 'p23' : kind === 'star' ? 'buy' : 'leave');
    }
    expect(starsOf(t)[0]).toBe(1);
  });
});

describe('what can’t happen becomes 5 coins, and everyone hears why (Q391 A)', () => {
  const LAST = { round: 20, last: true } as const;
  it.each<[Luck, Fortune, string, Place]>([
    ['lucky', 'own', 'noRoll', LAST],
    ['unlucky', 'own', 'noRoll', LAST],
    ['unlucky', 'roll', 'noRoll', LAST],
    ['lucky', 'partner', 'noPartnerRoll', LAST],
    ['unlucky', 'partner', 'noPartnerRoll', LAST],
    ['lucky', 'item', 'noUse', LAST],
    ['unlucky', 'item', 'emptyBag', {}],
    ['unlucky', 'item', 'noItemUse', { ...LAST, bags: { 0: [ITEM.shield] } }],
    ['lucky', 'shop', 'noShop', LAST],
    ['unlucky', 'shop', 'noShop', LAST],
    ['lucky', 'rivals', 'rivalsBroke', { coins: [15, 0] }],
    ['lucky', 'rivals', 'rivalsBroke', { coins: [15, -3] }],
    ['unlucky', 'rivals', 'tooFew', { players: 8, coins: [2, 9, 9, 9] }],
  ])('%s %s: %s', (luck, fortune, reason, place) => {
    const t = spun(luck, fortune, place);
    const before = place.coins?.[0] ?? 15;
    expect(last(t, 'fortune')).toMatchObject({ luck, spun: fortune, why: reason });
    expect(coinsOf(t)[0]).toBe(luck === 'lucky' ? before + 5 : Math.max(0, before - 5));
    expect(t.pub.phase).toBe('handoff');
  });

  it('leaves alone a roll that it couldn’t change', () => {
    // Far below one step, two more make no difference.
    const t = landOn('p20');
    const stuck = t.with((play) => ((play.inv.bonus[t.pub.turn!.pawn] = -40), play.race.pawns.fill(QUIET)));
    expect(whyNot(stuck.play, 'lucky', 'own')).toBe('noDifference');
    expect(whyNot(t.play, 'lucky', 'own')).toBeNull();
  });

  it('no screen shows what the wheel brings before it has stopped', () => {
    const shown = (t: Table) => {
      const { pawn, team, readyAt, events } = t.pub.turn!;
      const wheel = playbackMs(events.slice(events.findIndex((e) => e.type === 'fortune')));
      return [readyAt! - wheel + 100, null].map((clock) => {
        if (clock === null) t.show();
        const play = playbackAt(t.pub, clock ?? 0);
        const p = shownPawn(t.pub, play, pawn);
        return [p.bonus, p.slowed, shownPawn(t.pub, play, pawn ^ 1).bonus, shownPrices(t.pub, play, team), shownItems(t.pub, play, pawn), shownTotals(play, team).coins];
      });
    };
    const after = (luck: Luck, fortune: Fortune, place: Place = {}) => shown(spun(luck, fortune, { coins: [20], ...place }));
    expect(after('lucky', 'own')).toEqual([[0, false, 0, 0, 0, 20], [2, false, 0, 0, 0, 20]]);
    expect(after('unlucky', 'partner')).toEqual([[0, false, 0, 0, 0, 20], [0, false, -2, 0, 0, 20]]);
    expect(after('unlucky', 'roll')).toEqual([[0, false, 0, 0, 0, 20], [0, true, 0, 0, 0, 20]]);
    expect(after('lucky', 'item')).toEqual([[0, false, 0, 0, 0, 20], [0, false, 0, 0, 1, 20]]);
    expect(after('unlucky', 'item', { bags: { 0: [ITEM.shield, ITEM.payday] } })).toEqual([[0, false, 0, 0, 2, 20], [0, false, 0, 0, 1, 20]]);
    expect(after('lucky', 'shop')).toEqual([[0, false, 0, 0, 0, 20], [0, false, 0, -3, 0, 20]]);
    // Two that cancel out: the one that waited stays until then.
    expect(after('lucky', 'shop', { change: (play, { teams }) => void (play.inv.shopChange[teams[0]] = 3) })).toEqual([[0, false, 0, 3, 0, 20], [0, false, 0, 0, 0, 20]]);
    expect(after('lucky', 'jackpot').map((x) => x[5])).toEqual([20, 40]);
  });

  it('never tells what is in a bag', () => {
    const verdicts = (mine: number[], theirs: number[]) =>
      (['lucky', 'unlucky'] as const).flatMap((luck) => {
        const t = landOn(SPACE[luck], { bags: { 0: mine, 2: theirs }, turn: 37 });
        return FORTUNE_LIST.filter((f) => !(luck === 'lucky' && f === 'item')).map((f) => whyNot(t.play, luck, f));
      });
    const plain = verdicts([ITEM.shield], [ITEM.payday]);
    for (const [mine, theirs] of [[ITEM.stride, ITEM.shield], [ITEM.safetyNet, ITEM.gust], [ITEM.timeCapsule, ITEM.brakes]]) expect(verdicts([mine], [theirs])).toEqual(plain);
  });
});

it.each(ROSTERS)('every outcome works for %i players (trio: %s)', (players, trio) => {
  for (const luck of ['lucky', 'unlucky'] as const)
    for (const fortune of FORTUNE_LIST) {
      const t = spun(luck, fortune, { players, trio, bags: { 0: [ITEM.payday] } });
      expect(last(t, 'fortune')).toMatchObject({ spun: fortune, why: null });
      t.show();
      while (t.pub.phase !== 'handoff') t.step();
      t.show();
      expect(t.restarted().play).toEqual(t.play);
    }
}, 30_000);
