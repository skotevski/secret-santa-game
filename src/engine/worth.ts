import { kindOf, STAR_SITES, type BoardState, type SpaceId } from '../shared/board';
import { ITEM, ITEM_RULES, ITEMS, NOT_YET, type ItemId, type ShopId } from '../shared/items';
import { MATCH_RULES } from '../shared/match';
import { GAME_PRIZE } from './foundation/games';
import { available } from './foundation/ledger';
import { stepsFrom } from './foundation/reach';
import { moveAt, nextMove, type Move } from './foundation/schedule';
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
  // Only an attack on a star can use it, so a later turn of the team's own isn't enough.
  if (id === ITEM.insurance) return worksOnThisWalk(play, id, cost, shop);
  // Everything else works by itself or answers something, which any later turn of the team could bring.
  return !!own || worksOnThisWalk(play, id, cost, shop);
}

// ---------- attacks on a star ----------

/** What the team can still do on this walk, asked only when it matters. */
interface OnThisWalk {
  buyStar: () => boolean;
  getChallenge: () => boolean;
}

/**
 * The turns on which somebody could still try to take a star from the team that moves, one attack each. It uses
 * the turn order, wallets, stars, pawns, Time Capsules that everyone saw being buried, and how many items a rival
 * holds, never which. Whatever a rival might be holding or might win counts, so this can only be too many.
 *
 * It looks ten rounds ahead. By then there are always more attacks than a team's six slots could hold policies.
 */
function starAttacks(play: Play, walk: OnThisWalk): Move[] {
  const { opening, totalRounds, turn, race, inv, ledger, stars, price } = play;
  const now = currentMove(play);
  const { site, next, revealed, waiting } = race.star;
  const last = Math.min(totalRounds, now.round + 10) * opening.order.length;
  const ahead = Array.from({ length: last - now.turn }, (_, i) => moveAt(opening, now.turn + 1 + i));
  const before = (at: Move, team: number) => ahead.filter((m) => m.turn < at.turn && m.team === team);
  const carried = (team: number) => inv.bags[2 * team].length + inv.bags[2 * team + 1].length;

  /** The most coins a team could have as this turn begins. */
  const coinsBy = (at: Move, team: number): number => {
    const walks = before(at, team);
    // With empty bags, one walk brings an item or the coins of a Blue space, never both.
    const paid = walks.length === 1 && !carried(team) ? [] : walks;
    const blue = (m: Move) => MATCH_RULES.blueCoins * (m.round > totalRounds - MATCH_RULES.doubledRounds ? 2 : 1);
    return (
      available(ledger, team) +
      GAME_PRIZE * (at.round - now.round) +
      ITEM_RULES.capsulePays * inv.capsules.filter((c) => c.team === team && c.due <= at.turn).length +
      paid.reduce((sum, m) => sum + blue(m) + ITEM_RULES.paydayCoins + ITEM_RULES.heistCoins, 0)
    );
  };

  /** Whether a pawn could begin this turn on a star it may still buy (Q150). */
  const startsOnStar = (at: Move): boolean => {
    const space = race.pawns[at.pawn];
    if (waiting.includes(at.pawn)) return true;
    // Another team may sell the star, move it, or swap this pawn onto it.
    if (ahead.some((m) => m.turn < at.turn && m.team !== at.team && (carried(m.team) > 0 || STAR_SITES.includes(space)))) return true;
    // Or this team buys the star on this walk, which raises the price of the next one.
    const nextHere = revealed ? next === space : space !== site && STAR_SITES.includes(space);
    return nextHere && coinsBy(at, at.team) >= halfPrice(price + MATCH_RULES.starPriceRise) && walk.buyStar();
  };

  /** Whether a team could own a star by the time it, or somebody else, attacks on this turn. */
  const mayOwnStar = (at: Move, team: number): boolean => {
    if (stars[team] > 0) return true;
    // It takes at least half the price, with a Counterfeit Coin.
    if (coinsBy(at, team) < halfPrice(price)) return false;
    const walks = before(at, team).length;
    if (walks > 1 || (walks && carried(team))) return true;
    // Bought as its turn begins, which leaves the Star Challenge as a second item.
    return at.team === team && carried(team) > 1 && startsOnStar(at);
  };

  return ahead.filter((m) => {
    if (m.team !== now.team) return (carried(m.team) > 0 || before(m, m.team).length > 0) && (coinsBy(m, m.team) >= ITEM_RULES.heistFee || mayOwnStar(m, m.team));
    // Losing its own Star Challenge costs a star too.
    if (!opening.order.some((rival) => rival !== m.team && mayOwnStar(m, rival))) return false;
    const held = [now.pawn, otherPawn(now.pawn)].some((p) => inv.bags[p].some((c) => c.id === ITEM.starChallenge));
    return held || before(m, m.team).length > 0 || walk.getChallenge();
  });
}

// ---------- what this walk can still do ----------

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

/** What a walk is searched for: something for this item to do, a star it can pay for, or a Star Challenge to pick up. */
type Goal = ItemId | 'star' | 'challenge';

/**
 * Tries every road, lever and purchase that is left, and says whether any of them gives the item something to do.
 * Except for an Insurance Policy it is the team's last walk, so what it can't do here it never will. Coins are
 * really spent on the way: something on a shelf only helps once it has been paid for.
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
  const own = nextMove(opening, totalRounds, turn.turnId, (m) => m.team === team);
  /** Copies that would be used up first. Shared coins and stars may be protected from either bag. */
  const older = (id: ItemId) => (id === ITEM.shield || id === ITEM.insurance ? count(id, ...both) : count(id, pawn));

  /** Each policy stops one attack, so there have to be more of those than policies, and a star to lose. */
  const insures = (s: Stand, before: number): boolean => {
    const attacks = starAttacks(play, { buyStar: () => works('star', s, 0), getChallenge: () => works('challenge', s, 0) });
    if (attacks.length <= before) return false;
    // Without a star yet, it has to come from this walk or a later turn.
    return stars[team] > 0 || (!!own && attacks.filter((m) => m.turn >= own.turn).length > before) || works('star', s, 0);
  };

  const known = new Map<string, boolean>();
  /** `before` counts the chances that older copies would take. */
  const works = (id: Goal, s: Stand, before: number): boolean => {
    // With turns left, an item that costs too much now stays on show.
    if (id === ITEM.insurance && (own || s.cash >= 0)) return insures(s, before);
    if (s.cash < 0) return false;
    if (id === ITEM.shield && attackers) return true;
    const key = JSON.stringify([id, s, before]);
    if (!known.has(key)) known.set(key, shopping(id, s, before) || (s.left > 0 && stepsFrom(s.board, s.at).some((step) => walking(id, s, before, step))));
    return known.get(key)!;
  };

  /** Buying something else here that this item needs. */
  const shopping = (id: Goal, s: Stand, before: number): boolean => {
    const { shop } = s;
    if (!shop) return false;
    return inv.shelves[shop].some((x) => {
      const name = `${shop}/${x.id}`;
      const price = costOf(x.id, s.cards > 0);
      if (price > s.cash || (x.left !== null && x.left <= s.bought.filter((b) => b === name).length)) return false;
      const then: Stand = { ...s, cash: s.cash - price, cards: Math.max(0, s.cards - 1), bought: [...s.bought, name].sort() };
      // The next purchase uses up a Loyalty Card, whatever it is. It has to be worth making.
      if (id === ITEM.loyaltyCard) return x.id !== id && ITEMS[x.id].type !== 'active' && works(x.id, then, older(x.id));
      if (id === 'challenge' && x.id === ITEM.starChallenge) return true;
      // Only these need coins for something else.
      if (id !== 'star' && id !== 'challenge' && id !== ITEM.counterfeit) return false;
      if (x.id === ITEM.loyaltyCard) return !s.cards && works(id, { ...then, cards: 1 }, before);
      if (x.id === ITEM.payday) return !s.payday && works(id, { ...then, payday: true }, before);
      return x.id === ITEM.counterfeit && id === 'star' && !s.fakes && works(id, { ...then, fakes: 1 }, before);
    });
  };

  const walking = (id: Goal, s: Stand, before: number, { to, shop, lever, boards }: ReturnType<typeof stepsFrom>[number]): boolean => {
    // Whether to buy anything is decided beside the shop, before stepping on.
    if (shop && s.shop !== shop) return works(id, { ...s, shop }, before);
    const left = s.left - 1;
    const kind = left ? null : kindOf(to);
    if (kind === 'blue' && id === ITEM.payday) return before === 0;
    if (kind === 'item' && id === 'challenge') return true;
    // Without coins there is nothing to lose.
    if (kind === 'red' && id === ITEM.rainBoots) return before === 0 && s.cash > 0;
    // Landing on Blue pays before the star is offered.
    const cash = s.cash + (kind === 'blue' ? MATCH_RULES.blueCoins * times + (s.payday ? ITEM_RULES.paydayCoins : 0) : 0);
    const here: Stand = { ...s, at: to, left, shop: null, cash };
    const after = [here];
    if (s.star.site ? s.star.site === to : STAR_SITES.includes(to)) {
      const half = halfPrice(s.star.price);
      if (id === 'star' && cash >= (s.fakes ? half : s.star.price)) return true;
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
