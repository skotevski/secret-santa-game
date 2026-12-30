import { describe, expect, it } from 'vitest';
import { costOf } from '../src/shared/prices';
import type { SpaceId } from '../src/shared/board';
import { ITEM, ITEMS, type Counter } from '../src/shared/items';
import { QUIET } from './newSpaces';
import { setUp, Table } from './table';

/** Prices from several sources at once, at the shops and at the market (Q392 A, Q394 A, Q396 A to Q398 A). */

const ok = { ok: true };
const CARD = ITEM.loyaltyCard;
const TOUR = { westShop: 'p21', market: 'p20', eastShop: 'p54' } as const;
interface Visit {
  at?: keyof typeof TOUR;
  change?: number;
  bag?: number[];
  cash?: number;
  shelf?: number[];
  miss?: boolean;
  face?: number;
  round?: number;
  market?: boolean;
}
/** Walks past a shop or the market, where these items are out. */
function visit({ at = 'westShop', change = 0, bag = [], cash = 30, shelf = [ITEM.stride, ITEM.payday], miss = false, face = 1, market = at === 'market' }: Visit = {}): Table {
  const base = setUp({ at: TOUR[at] as SpaceId, face, star: 't7', cash });
  const { pawn, team } = base.pub.turn!;
  const t = base
    .with((play) => {
      play.inv.shelves[at === 'market' ? 'westShop' : at] = shelf.map((id) => ({ id, left: 2 }));
      play.inv.shopChange[team] = change;
      play.inv.missShop[team] = miss;
      play.race.pawns = play.race.pawns.map((s, p) => (p === pawn ? s : QUIET));
      if (market) play.race.board.effects = [{ kind: 'market', team, until: 60 }];
      play.turn.before = { ...play.turn.before, board: structuredClone(play.race.board), pawns: [...play.race.pawns] };
    })
    .carrying({ [pawn]: bag });
  t.roll();
  if (t.pub.choice?.kind === 'walk') t.answer('walk');
  return t;
}
const question = (t: Table) => {
  const { choice } = t.me(t.mover);
  if (choice?.kind !== 'shop') throw new Error('no shop is open');
  return choice;
};
const shown = (t: Table) => question(t).offers.map((o) => [o.item, o.price, o.card]);
const left = (t: Table) => {
  const { team, pawn } = t.pub.turn!;
  return { coins: t.play.ledger.cash[team], bag: t.bag(pawn), change: t.play.inv.shopChange[team], miss: t.play.inv.missShop[team] };
};

describe('what an item costs', () => {
  it('adds everything up first, and only then stops at 0, or at 1 at the market', () => {
    for (const { id, price } of ITEMS)
      for (const shop of ['westShop', 'market'] as Counter[])
        for (const change of [-3, 0, 3])
          for (const coupon of [false, true]) {
            const sum = price + change - (coupon ? 4 : 0) - (shop === 'market' ? 3 : 0);
            expect(costOf(id, { shop, change, coupon }), `${id} ${shop} ${change} ${coupon}`).toBe(Math.max(shop === 'market' ? 1 : 0, sum));
          }
    // 3 for the card itself: with a sale it is free, with a surcharge and the market it is as always.
    expect([-3, 0, 3].map((change) => costOf(CARD, { shop: 'westShop', change }))).toEqual([0, 3, 6]);
    expect([-3, 0, 3].map((change) => costOf(CARD, { shop: 'market', change }))).toEqual([1, 1, 3]);
    // Clamping each step instead would make this 2 + 3 = 5 or 0 + 3 = 3.
    expect(costOf(CARD, { shop: 'westShop', change: 3, coupon: true })).toBe(2);
  });

  it('is what the phone shows, with what the card takes off, and what is paid', () => {
    const [stride, payday] = [ITEMS[ITEM.stride].price, ITEMS[ITEM.payday].price];
    for (const [change, bag, at] of [[-3, [CARD], 'westShop'], [3, [CARD], 'westShop'], [-3, [CARD], 'market'], [3, [], 'market'], [0, [CARD], 'market'], [-3, [], 'eastShop']] as const) {
      const t = visit({ change, bag: [...bag], at });
      const cost = (price: number, coupon: boolean) => Math.max(at === 'market' ? 1 : 0, price + change - (at === 'market' ? 3 : 0) - (coupon ? 4 : 0));
      const saved = (price: number) => cost(price, false) - cost(price, bag.length > 0);
      expect(shown(t)).toEqual([[ITEM.stride, cost(stride, bag.length > 0), saved(stride)], [ITEM.payday, cost(payday, bag.length > 0), saved(payday)]]);
      expect(question(t)).toMatchObject({ change, coupon: bag.length > 0, shop: at });
      t.answer(`buy/${ITEM.payday}`);
      expect(t.play.ledger.entries.filter((e) => e.reason === 'shop' && e.from === t.pub.turn!.team).at(-1)?.amount).toBe(cost(payday, bag.length > 0));
      const buy = t.events.find((e) => e.type === 'buy') as { price: number };
      expect(buy.price).toBe(cost(payday, bag.length > 0));
    }
  });
});

describe('a Loyalty Card', () => {
  it('stays in the bag when it saves nothing, and is used up when it saves anything', () => {
    // A sale makes this 3-coin item free already.
    const free = ITEMS.find((x) => x.price === 3 && x.id !== CARD)?.id;
    for (const [at, change] of [['westShop', -3], ['market', 0], ['market', -3]] as const) {
      const item = at === 'market' && !change ? ITEMS.find((x) => x.price === 4)?.id ?? free : free;
      if (item === undefined) continue;
      const t = visit({ at, change, bag: [CARD], shelf: [item] });
      expect(shown(t)[0][2]).toBe(0);
      t.answer(`buy/${item}`);
      expect(left(t).bag.sort()).toEqual([CARD, item].sort());
    }
    const saves = visit({ change: -3, bag: [CARD] });
    saves.answer(`buy/${ITEM.stride}`);
    expect(left(saves).bag).toEqual([ITEM.stride]);
  });

  it('only makes room in a full bag if it is used', () => {
    const cheap = ITEMS.filter((x) => x.price === 3 && x.id !== CARD).map((x) => x.id);
    if (!cheap.length) return expect(ITEMS.filter((x) => x.price < 4).map((x) => x.id)).toEqual([CARD]);
    const t = visit({ change: -3, bag: [CARD, ITEM.shield, ITEM.rainBoots], shelf: [cheap[0], ITEM.payday] });
    const { options } = question(t);
    expect(options).toContain(`buy/${ITEM.payday}`);
    expect(options).not.toContain(`buy/${cheap[0]}`);
    expect(options.filter((o) => o.startsWith(`buy/${cheap[0]}/`))).toHaveLength(3);
  });
});

describe('when the wheel’s change of prices is used up', () => {
  it('at the end of the visit, however many items were bought', () => {
    const t = visit({ change: -3 });
    t.answer(`buy/${ITEM.stride}`);
    expect(left(t).change).toBe(-3);
    // A restart in the middle keeps the prices.
    const back = t.restarted();
    expect(shown(back)).toEqual(shown(t));
    back.answer('leave');
    expect(left(back).change).toBe(0);
  });

  it('also by declining everything', () => {
    for (const at of ['westShop', 'market'] as const)
      for (const change of [-3, 3]) {
        const t = visit({ at, change, bag: [CARD] });
        t.answer('leave');
        expect(left(t)).toMatchObject({ change: 0, bag: [CARD], coins: expect.any(Number) });
      }
  });

  it('but not by a shop that never opened, because nothing there could be paid for', () => {
    const t = visit({ change: 3, cash: 5 });
    expect(t.pub.choice).toBeNull();
    expect(left(t)).toMatchObject({ change: 3 });
  });

  it('nor by one that the team had to miss: only the penalty is used up there (Q398 A)', () => {
    for (const at of ['westShop', 'market'] as const)
      for (const change of [-3, 3]) {
        const t = visit({ at, change, bag: [CARD], miss: true });
        expect(t.pub.choice).toBeNull();
        expect(left(t)).toMatchObject({ change, bag: [CARD], miss: false });
        t.show();
        const back = t.restarted();
        expect(left(back)).toEqual(left(t));
      }
  });

  it('missing the market leaves the West shop right after it open', () => {
    const t = visit({ at: 'market', change: -3, miss: true, face: 4 });
    expect(question(t)).toMatchObject({ shop: 'westShop', change: -3 });
    expect(left(t).miss).toBe(false);
  });
});

describe('the market', () => {
  it('sells one item each time a pawn passes, from the stock of the West shop', () => {
    const t = visit({ at: 'market', face: 4, change: -3 });
    expect(question(t).shop).toBe('market');
    const { pawn } = t.pub.turn!;
    t.show();
    const { id: choiceId } = t.me(t.mover).choice!;
    expect(t.try(t.mover, { type: 'answer', choiceId, option: `buy/${ITEM.payday}` })).toEqual(ok);
    // Pressing again buys nothing more.
    expect(t.try(t.mover, { type: 'answer', choiceId, option: `buy/${ITEM.payday}` }).ok).toBe(false);
    expect(t.play.inv.shelves.westShop.find((x) => x.id === ITEM.payday)!.left).toBe(1);
    // On to the West shop, at ordinary prices: the sale was for one shop.
    expect(question(t)).toMatchObject({ shop: 'westShop', change: 0 });
    expect(shown(t)[0]).toEqual([ITEM.stride, ITEMS[ITEM.stride].price, 0]);
    t.answer(`buy/${ITEM.stride}`);
    expect(t.bag(pawn)).toEqual([ITEM.payday, ITEM.stride]);
  });

  it('is only there while the Event runs, and never on the way backwards', () => {
    expect(visit({ at: 'market', market: false }).pub.choice).toBeNull();
    const t = visit({ at: 'market' });
    expect(question(t).shop).toBe('market');
    expect(t.events.filter((e) => e.type === 'shop')).toMatchObject([{ shop: 'market', open: true }]);
  });

  it('can’t be shopped at by anyone else, and a disconnected shopper keeps the question', () => {
    const t = visit({ at: 'market' });
    const { id: choiceId, options } = t.me(t.mover).choice!;
    const other = t.pub.players.find((p) => p.id !== t.mover)!.id;
    t.show();
    expect(t.try(other, { type: 'answer', choiceId, option: options[0] }).ok).toBe(false);
    expect(t.try(t.mover, { type: 'answer', choiceId, option: `buy/${ITEM.heist}` }).ok).toBe(false);
    const back = t.restarted();
    expect(back.me(back.mover).choice).toEqual(t.me(t.mover).choice);
    expect(back.play.ledger).toEqual(t.play.ledger);
  });
});
