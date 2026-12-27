import { kindOf, STAR_SITES, type BoardState, type SpaceId } from '../shared/board';
import { ITEM, ITEM_RULES, ITEMS, NOT_YET, type ItemId, type ShopId } from '../shared/items';
import { MATCH_RULES } from '../shared/match';
import { available } from './foundation/ledger';
import { stepsFrom } from './foundation/reach';
import { nextMove, type Move } from './foundation/schedule';
import { currentMove, doubled, otherPawn, teamOfPawn, type Play } from './play';

export const halfPrice = (price: number): number => Math.ceil(price / 2);

/** What an item costs in a shop for a pawn that does or doesn't carry a Loyalty Card. */
export const costOf = (id: ItemId, coupon: boolean): number => Math.max(0, ITEMS[id].price - (coupon ? ITEM_RULES.couponCoins : 0));

/**
 * Whether the moving pawn could still get any use out of an item it picks up now for `cost` (Q254). `shop` is the
 * shop it is standing beside.
 *
 * It says no only when the rules leave no way at all, so it never guesses what anyone will do. It goes by the turns
 * that are really left, by the roads this walk can still take and what the team can still pay for on them, and by
 * what the whole room can see. Hidden things, such as traps, the queued star and what rivals carry, must not show
 * through what a shop has on offer. An item for a later turn may be passed to the other pawn first (Q250). While a
 * pawn walks, active items have to wait.
 *
 * The Round 39 study only counted turns. docs/greybox-stage-4/items.md lists where this differs, and why.
 */
export function worthHaving(play: Play, id: ItemId, cost = 0, shop: ShopId | null = null): boolean {
  const { opening, totalRounds, turn, race } = play;
  const { team, pawn, round } = currentMove(play);
  const next = (from: number, fits: (move: Move) => boolean) => nextMove(opening, totalRounds, from, fits);
  const own = next(turn.turnId, (m) => m.team === team);
  if (NOT_YET.includes(id)) return false;

  switch (id) {
    case ITEM.timeCapsule:
      return round + 1 + ITEM_RULES.capsuleRounds <= totalRounds;
    // Used on the team's next turn, it helps the turn after that.
    case ITEM.relayBaton:
      return !!own && !!next(own.turn, (m) => m.team === team);
    case ITEM.deadWeight:
    case ITEM.detour:
    case ITEM.tripwire:
    case ITEM.sabotage:
      return !!own && !!next(own.turn, (m) => m.team !== team);
    // There has to be a path to walk back along: one that exists, or one made on an earlier turn.
    case ITEM.reverseGear:
      return !!own && (own.pawn === pawn || race.trails[own.pawn].length > 1 || !!next(own.turn, (m) => m.team === team));
  }
  if (ITEMS[id].type === 'active') return !!own;
  // Everything else works by itself or answers something, which any later turn of the team could bring.
  return !!own || worksOnThisWalk(play, id, cost, shop);
}

// ---------- the team's last walk ----------

/** Where a walk could stand, with everything the team could still pay for on it. */
interface Stand {
  board: BoardState;
  at: SpaceId;
  left: number;
  /** The shop it is beside, before the next step. */
  shop: ShopId | null;
  cash: number;
  /** What is for sale. The site is null when nobody can know it yet, so it could be any. */
  star: { site: SpaceId | null; price: number };
  payday: boolean;
  fakes: number;
  cards: number;
  /** Bought on the way, so it is gone from the shelf. */
  bought: string[];
}

/**
 * Tries every road, lever and purchase that is left, and says whether any of them gives the item something to do.
 * It is the team's last walk, so what it can't do here it never will. Coins are really spent on the way: something
 * on a shelf only helps once it has been paid for.
 */
function worksOnThisWalk(play: Play, item: ItemId, cost: number, shop: ShopId | null): boolean {
  const { opening, totalRounds, turn, race, inv, ledger, stars } = play;
  const { team, pawn } = currentMove(play);
  const count = (id: ItemId, ...pawns: number[]) => pawns.flatMap((p) => inv.bags[p]).filter((c) => c.id === id).length;
  const both = [pawn, otherPawn(pawn)];
  const times = doubled(play) ? 2 : 1;

  /** A rival attacks with an active item, so it needs one now, or a turn to use what it gets on another. */
  const attackers = opening.order.some((rival) => {
    const next = (from: number) => nextMove(opening, totalRounds, from, (m) => m.team === rival);
    const first = rival === team ? undefined : next(turn.turnId);
    const armed = inv.bags.some((bag, p) => teamOfPawn(p) === rival && bag.length > 0);
    return first && (armed || next(first.turn));
  });
  /** Copies that would be used up first. A Shield for shared coins may come from either bag. */
  const older = (id: ItemId) => (id === ITEM.shield ? count(id, ...both) : count(id, pawn));

  const failed = new Set<string>();
  /** `before` counts the chances that older copies would take. */
  const works = (id: ItemId, s: Stand, before: number): boolean => {
    if (s.cash < 0) return false;
    if (id === ITEM.shield && attackers) return true;
    if (id === ITEM.insurance && (!attackers || stars[team] > 0)) return attackers;
    const key = JSON.stringify([id, s, before]);
    if (failed.has(key)) return false;
    failed.add(key);
    return shopping(id, s, before) || (s.left > 0 && stepsFrom(s.board, s.at).some((step) => walking(id, s, before, step)));
  };

  /** Buying something else here that this item needs. */
  const shopping = (id: ItemId, s: Stand, before: number): boolean => {
    const { shop } = s;
    if (!shop) return false;
    const star = id === ITEM.counterfeit || id === ITEM.insurance;
    return inv.shelves[shop].some((x) => {
      const name = `${shop}/${x.id}`;
      const price = costOf(x.id, s.cards > 0);
      if (price > s.cash || (x.left !== null && x.left <= s.bought.filter((b) => b === name).length)) return false;
      const then: Stand = { ...s, cash: s.cash - price, cards: Math.max(0, s.cards - 1), bought: [...s.bought, name].sort() };
      // The next purchase uses up a Loyalty Card, whatever it is. It has to be worth making.
      if (id === ITEM.loyaltyCard) return x.id !== id && ITEMS[x.id].type !== 'active' && works(x.id, then, older(x.id));
      // Everything else only needs the coins for a star.
      if (!star) return false;
      if (x.id === ITEM.loyaltyCard) return !s.cards && works(id, { ...then, cards: 1 }, before);
      if (x.id === ITEM.payday) return !s.payday && works(id, { ...then, payday: true }, before);
      return x.id === ITEM.counterfeit && id === ITEM.insurance && !s.fakes && works(id, { ...then, fakes: 1 }, before);
    });
  };

  const walking = (id: ItemId, s: Stand, before: number, { to, shop, lever, boards }: ReturnType<typeof stepsFrom>[number]): boolean => {
    // Whether to buy anything is decided beside the shop, before stepping on.
    if (shop && s.shop !== shop) return works(id, { ...s, shop }, before);
    const left = s.left - 1;
    const kind = left ? null : kindOf(to);
    if (kind === 'blue' && id === ITEM.payday) return before === 0;
    // Without coins there is nothing to lose.
    if (kind === 'red' && id === ITEM.rainBoots) return before === 0 && s.cash > 0;
    // Landing on Blue pays before the star is offered.
    const cash = s.cash + (kind === 'blue' ? MATCH_RULES.blueCoins * times + (s.payday ? ITEM_RULES.paydayCoins : 0) : 0);
    const here: Stand = { ...s, at: to, left, shop: null, cash };
    const after = [here];
    if (s.star.site ? s.star.site === to : STAR_SITES.includes(to)) {
      const half = halfPrice(s.star.price);
      if (id === ITEM.insurance && cash >= (s.fakes ? half : s.star.price)) return true;
      if (id === ITEM.counterfeit && cash >= half) {
        if (!before) return true;
        // An older one goes first. It buys this star, or is noticed.
        const site = race.star.revealed && s.star.site === race.star.site ? race.star.next : null;
        after.push({ ...here, cash: cash - half, star: { site, price: s.star.price + MATCH_RULES.starPriceRise } });
        after.push({ ...here, cash: Math.max(0, cash - ITEM_RULES.counterfeitFine) });
      }
    }
    // Any open lever could be trapped, as far as anyone may know. The trap takes coins, if there are any.
    if (id === ITEM.shield && lever && s.cash > 0) {
      if (!before) return true;
      if (works(id, { ...here, board: boards[1] }, before - 1)) return true;
    }
    if (!left) return false;
    return after.some((x) => boards.some((board) => works(id, { ...x, board }, x === here ? before : before - 1)));
  };

  // The price already counts the moving pawn's Loyalty Card, which this purchase uses up.
  const used = shop && count(ITEM.loyaltyCard, pawn) ? 1 : 0;
  const start: Stand = {
    board: race.board,
    at: race.pawns[pawn],
    left: turn.stepsLeft,
    shop,
    cash: available(ledger, team) - cost,
    star: { site: race.star.site, price: play.price },
    payday: count(ITEM.payday, ...both) > 0,
    fakes: count(ITEM.counterfeit, ...both),
    cards: count(ITEM.loyaltyCard, ...both) - used + (item === ITEM.loyaltyCard ? 1 : 0),
    bought: shop ? [`${shop}/${item}`] : [],
  };
  return works(item, start, older(item));
}

/** Whether a rival still moves after this turn, for things that only a rival's turn can set off. */
export const rivalsMoveLater = (play: Play): boolean => {
  const { team } = currentMove(play);
  return !!nextMove(play.opening, play.totalRounds, play.turn.turnId, (m) => m.team !== team);
};
