import { kindOf } from '../shared/board';
import { ITEM, ITEM_RULES, ITEMS, NOT_YET, type ItemId, type ShopId } from '../shared/items';
import { MATCH_RULES } from '../shared/match';
import { holds } from './foundation/inventory';
import { available } from './foundation/ledger';
import { reach } from './foundation/reach';
import { nextMove, type Move } from './foundation/schedule';
import { currentMove, doubled, teamOfPawn, type Play } from './play';

export const halfPrice = (price: number): number => Math.ceil(price / 2);

/** What an item costs in a shop for a pawn that does or doesn't carry a Loyalty Card. */
export const costOf = (id: ItemId, coupon: boolean): number => Math.max(0, ITEMS[id].price - (coupon ? ITEM_RULES.couponCoins : 0));

/**
 * Whether the moving pawn could still get any use out of an item it picks up now for `cost` (Q254). `shop` is the
 * shop it is standing beside.
 *
 * It says no only when the rules leave no way at all, so it never guesses what anyone will do. It goes by the turns
 * that are really left, by the roads this walk can still take, and by what the whole room can see. Hidden things,
 * such as traps, the queued star and what rivals carry, must not show through what a shop has on offer. An item for
 * a later turn may be passed to the other pawn first (Q250). While a pawn walks, active items have to wait.
 *
 * The Round 39 study only counted turns. docs/greybox-stage-4/items.md lists where this differs, and why.
 */
export function worthHaving(play: Play, id: ItemId, cost = 0, shop: ShopId | null = null): boolean {
  const { opening, totalRounds, turn, race, inv, ledger, stars } = play;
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
  if (own) return true;

  const ahead = reach(race.board, race.pawns[pawn], turn.stepsLeft);
  const cash = available(ledger, team) - cost;
  const shops = [...ahead.shops, ...(shop ? [shop] : [])];
  /** Carried already, or for sale on this walk. */
  const within = (item: ItemId) => !!holds(inv, pawn, item) || shops.some((at) => inv.shelves[at].some((x) => x.id === item && x.left !== 0));
  const endsOn = (kind: string) => [...ahead.ends].some((space) => kindOf(space) === kind);
  /** Whether this walk can still get to the star with this many coins. Landing on Blue pays before the star is offered. */
  const starFor = (price: number) => {
    const { site } = race.star;
    const landing = kindOf(site) === 'blue' ? MATCH_RULES.blueCoins * (doubled(play) ? 2 : 1) + (within(ITEM.payday) ? ITEM_RULES.paydayCoins : 0) : 0;
    return (ahead.passes.has(site) && cash >= price) || (ahead.ends.has(site) && cash + landing >= price);
  };
  /** A rival attacks with an active item, so it needs one now, or a turn to use what it gets on another. */
  const attackers = opening.order.some((rival) => {
    const first = rival === team ? undefined : next(turn.turnId, (m) => m.team === rival);
    const armed = inv.bags.some((bag, p) => teamOfPawn(p) === rival && bag.length > 0);
    return first && (armed || next(first.turn, (m) => m.team === rival));
  });

  switch (id) {
    case ITEM.rainBoots:
      return endsOn('red');
    case ITEM.payday:
      return endsOn('blue');
    case ITEM.counterfeit:
      return starFor(halfPrice(play.price));
    case ITEM.shield:
      // Any open lever could be trapped, as far as anyone may know.
      return attackers || ahead.levers.size > 0;
    case ITEM.insurance:
      return attackers && (stars[team] > 0 || starFor(within(ITEM.counterfeit) ? halfPrice(play.price) : play.price));
    case ITEM.loyaltyCard:
      return shops.some((at) =>
        inv.shelves[at].some((x) => {
          const price = costOf(x.id, true);
          return x.id !== id && x.left !== 0 && price <= cash && worthHaving(play, x.id, cost + price, at);
        }),
      );
    default:
      return true;
  }
}

/** Whether a rival still moves after this turn, for things that only a rival's turn can set off. */
export const rivalsMoveLater = (play: Play): boolean => {
  const { team } = currentMove(play);
  return !!nextMove(play.opening, play.totalRounds, play.turn.turnId, (m) => m.team !== team);
};
