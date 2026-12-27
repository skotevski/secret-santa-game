import { kindOf, LEVERS, STAR_SITES, type BoardState, type SpaceId } from '../shared/board';
import { CASINO_RULES, creditRoom, netReturns, stakesFor } from '../shared/casino';
import { ITEM, ITEM_RULES, ITEMS, type ItemId, type ShopId } from '../shared/items';
import { MATCH_RULES } from '../shared/match';
import { GAME_PRIZE } from './foundation/games';
import { freeItems, holds } from './foundation/inventory';
import { available } from './foundation/ledger';
import { fewestSteps, stepsFrom } from './foundation/reach';
import { moveAt, nextMove, type Move } from './foundation/schedule';
import { CASINO } from './casino';
import { currentMove, doubled, otherPawn, type Play } from './play';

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
  // Only an attack on a star can use a policy, so a later turn of the team's own isn't enough.
  // A Shield may have nothing left to block that the team's others can't.
  if (id === ITEM.insurance || id === ITEM.shield) return worksOnThisWalk(play, id, cost, shop);
  if (id === ITEM.safetyNet) return casinoLater(play, own, cost, shop) || worksOnThisWalk(play, id, cost, shop);
  // Everything else works by itself or answers something, which any later turn of the team could bring.
  return !!own || worksOnThisWalk(play, id, cost, shop);
}

// ---------- the casino ----------

/** The most a single wager can turn a coin into: the stake and four times as much again. */
const BEST_WAGER = 5;
const BEST_VISIT = BEST_WAGER ** CASINO_RULES.wagers;
/** The furthest that a Gust pushes a pawn back. */
const GUST_STEPS = 6;

const toCasino = fewestSteps(CASINO.from);
/** Whether a roll from here can take the casino road. It takes one more step than reaching the fork. */
const nearCasino = (space: SpaceId): boolean => toCasino[space] < MATCH_RULES.dieSides;

/**
 * Whether a later turn of the team's own could take a pawn to the casino with something to bet. More than one later turn
 * counts as enough. With only one, its pawn has to get there from where it stands, or where a rival could still put it,
 * with its die and the one item it may use.
 */
function casinoLater(play: Play, own: Move | undefined, cost: number, shop: ShopId | null): boolean {
  if (!own) return false;
  const { opening, totalRounds, race, inv, turn } = play;
  if (nextMove(opening, totalRounds, own.turn, (m) => m.team === own.team)) return true;
  if (!mayBetBy(play, own)) return false;
  // Teams alternate their pawns, so this is never the pawn that walks now.
  const { pawn: last } = own;
  const reach = (extra = 0) => Math.max(1, Math.min(inv.tripped[last] ? 3 : Infinity, MATCH_RULES.dieSides + inv.bonus[last] + extra));
  const near = (space: SpaceId, extra = 0) => toCasino[space] < reach(extra);

  // Anything a rival holds could swap places with a pawn or push it back. Which item it is stays unknown.
  const ahead = turnsAhead(play);
  const armed = ahead.filter((m) => m.turn < own.turn && mayBeArmed(play, ahead, m));
  const spaces = armed.length ? [last, ...armed.map((m) => m.pawn)].flatMap((p) => race.trails[p].slice(-1 - GUST_STEPS).concat(race.pawns[p])) : [race.pawns[last]];
  if (spaces.some((space) => near(space))) return true;

  /** Whether this item, used on that turn, could make the difference. */
  const helps = (id: ItemId): boolean => {
    switch (id) {
      case ITEM.stride:
        return spaces.some((space) => near(space, 2));
      case ITEM.doubleDice:
        return spaces.some((space) => near(space, MATCH_RULES.dieSides));
      case ITEM.portal:
        // It jumps to wherever this walk ends, or wherever a rival moves that pawn to.
        return armed.length > 0 || endsOf(race.board, race.pawns[otherPawn(last)], turn.stepsLeft).some((space) => near(space));
      case ITEM.switcheroo:
        // Any other pawn may have walked anywhere by then.
        return true;
      default:
        return false;
    }
  };
  // Either pawn's items count, since they can be passed over. So does one that this walk could still bring.
  return [...inv.bags[last], ...inv.bags[otherPawn(last)]].some((c) => helps(c.id)) || (turn.stepsLeft > 0 && worksOnThisWalk(play, ITEM.safetyNet, cost, shop, helps));
}

/** Whether a team could have something to bet by this turn. Only a debt with its credit used can rule it out. */
function mayBetBy(play: Play, at: Move): boolean {
  const { ledger, inv, turn } = play;
  const cash = ledger.cash[at.team];
  if (cash >= 0 || !ledger.creditUsed[at.team] || turn.stepsLeft > 0) return true;
  const heist = [2 * at.team, 2 * at.team + 1].some((p) => holds(inv, p, ITEM.heist));
  const capsules = inv.capsules.filter((c) => c.team === at.team && c.due <= at.turn).length;
  return cash + GAME_PRIZE * (at.round - currentMove(play).round) + ITEM_RULES.capsulePays * capsules + (heist ? ITEM_RULES.heistCoins : 0) > 0;
}

/** Every space where a walk of this many steps could end, whatever is pulled on the way. */
function endsOf(board: BoardState, from: SpaceId, steps: number): SpaceId[] {
  let ends = new Map([['', { board, at: from }]]);
  for (let i = 0; i < steps; i++)
    ends = new Map([...ends.values()].flatMap((x) => stepsFrom(x.board, x.at).flatMap(({ to, boards }) => boards.map((b) => [JSON.stringify([to, b]), { board: b, at: to }] as const))));
  return [...ends.values()].map((x) => x.at);
}

/** The most losses one visit could bring that a Safety Net would help with. A single coin can't be one, but it can win more. */
function lossesFor(price: number, coins: number, wagers = CASINO_RULES.wagers): number {
  if (!wagers || coins <= 0) return 0;
  return Math.max(
    ...stakesFor(price, coins).map((stake) => {
      const back = netReturns(stake);
      return Math.max(Number(back > 0) + lossesFor(price, coins - stake + back, wagers - 1), lossesFor(price, coins + stake * (BEST_WAGER - 1), wagers - 1));
    }),
  );
}

// ---------- attacks still to come ----------

/**
 * Every turn after this one, up to ten rounds ahead. By then there are always more attacks than a team's six slots
 * could hold protection for.
 */
function turnsAhead({ opening, totalRounds, turn }: Play): Move[] {
  const last = Math.min(totalRounds, moveAt(opening, turn.turnId).round + 10) * opening.order.length;
  return Array.from({ length: last - turn.turnId }, (_, i) => moveAt(opening, turn.turnId + 1 + i));
}

const carried = ({ inv }: Play, team: number): number => inv.bags[2 * team].length + inv.bags[2 * team + 1].length;

/** A rival attacks with an active item before it walks, so it needs one now, or an earlier turn to get one. */
const mayBeArmed = (play: Play, ahead: Move[], at: Move): boolean => carried(play, at.team) > 0 || ahead.some((m) => m.turn < at.turn && m.team === at.team);

/**
 * How many Shields could be used after this walk: `mine` by the moving pawn alone, and `all` by the whole team. Each
 * rival turn that may be armed is one attack, on either pawn or on the coins they share. Each later turn of the
 * team's own could set off a trap on every lever, and lets Shields change bags again.
 *
 * A pawn that holds a Shield can always be attacked, if only by a Bag Snatch.
 */
function shieldsNeeded(play: Play): { mine: number; all: number } {
  const { team } = currentMove(play);
  const ahead = turnsAhead(play);
  let attacks = 0;
  let sinceOwn = 0;
  let later = 0;
  // Either pawn could take every attack until Shields can change bags, and what is left must last from there.
  const needed = () => Math.max(2 * sinceOwn, sinceOwn + later);
  for (const m of [...ahead].reverse()) {
    if (m.team === team) {
      later = Object.keys(LEVERS).length + needed();
      sinceOwn = 0;
    } else if (mayBeArmed(play, ahead, m)) {
      attacks++;
      sinceOwn++;
    }
  }
  return { mine: Math.min(ITEM_RULES.bagSize, attacks), all: Math.min(2 * ITEM_RULES.bagSize, needed()) };
}

/** What the team can still do on this walk, asked only when it matters. */
interface OnThisWalk {
  buyStar: () => boolean;
  getChallenge: () => boolean;
}

/**
 * The turns on which somebody could still try to take a star from the team that moves, one attack each. It uses
 * the turn order, wallets, stars, pawns, Time Capsules that everyone saw being buried, and how many items a rival
 * holds, never which. Whatever a rival might be holding or might win counts, so this can only be too many.
 */
function starAttacks(play: Play, walk: OnThisWalk): Move[] {
  const { opening, totalRounds, race, inv, ledger, stars, price } = play;
  const now = currentMove(play);
  const { site, next, revealed, waiting } = race.star;
  const ahead = turnsAhead(play);
  const before = (at: Move, team: number) => ahead.filter((m) => m.turn < at.turn && m.team === team);

  /** The most coins a team could have as this turn begins. The casino has no useful limit, for a team that can reach it. */
  const coinsBy = (at: Move, team: number): number => {
    const walks = before(at, team);
    const plain = coinsWithout(at, team, walks);
    if (!(plain > 0 || (creditRoom(ledger.cash[team]) && !ledger.creditUsed[team]))) return plain;
    const reach = (m: Move) => nearCasino(race.pawns[m.pawn]) || ahead.some((t) => t.turn <= m.turn && carried(play, t.team) > 0);
    return walks.length > 1 || walks.some(reach) ? Infinity : plain;
  };

  const coinsWithout = (at: Move, team: number, walks: Move[]): number => {
    // With empty bags, one walk brings an item or the coins of a Blue space, never both.
    const paid = walks.length === 1 && !carried(play, team) ? [] : walks;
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
    if (ahead.some((m) => m.turn < at.turn && m.team !== at.team && (carried(play, m.team) > 0 || STAR_SITES.includes(space)))) return true;
    // Or this team buys the star on this walk, which raises the price of the next one.
    const nextHere = revealed ? next === space : space !== site && STAR_SITES.includes(space);
    return nextHere && coinsBy(at, at.team) >= halfPrice(price + MATCH_RULES.starPriceRise) && walk.buyStar();
  };

  /** Whether a team could own a star by the time it, or somebody else, attacks on this turn. */
  const mayOwnStar = (at: Move, team: number): boolean => {
    if (stars[team] > 0) return true;
    // It takes at least half the price, with a Counterfeit Coin.
    if (coinsBy(at, team) < halfPrice(price)) return false;
    // Any walk could pass the star, and even end on an item after that.
    if (before(at, team).length) return true;
    // Bought as its turn begins, which leaves the Star Challenge as a second item.
    return at.team === team && carried(play, team) > 1 && startsOnStar(at);
  };

  return ahead.filter((m) => {
    if (m.team !== now.team) return mayBeArmed(play, ahead, m) && (coinsBy(m, m.team) >= ITEM_RULES.heistFee || mayOwnStar(m, m.team));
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

/** What a walk is searched for: something for this item to do, a star it can pay for, a Star Challenge to pick up, a lever trap to block, or an item for a later turn. */
type Goal = ItemId | 'star' | 'challenge' | 'trap' | 'later';

/**
 * Tries every road, lever and purchase that is left, and says whether any of them gives the item something to do.
 * Except for an Insurance Policy or a Shield it is the team's last walk, so what it can't do here it never will. Coins are
 * really spent on the way: something on a shelf only helps once it has been paid for.
 *
 * With `later` it says instead whether this walk could still bring one of those items, after paying for this one.
 */
function worksOnThisWalk(play: Play, item: ItemId, cost: number, shop: ShopId | null, later?: (id: ItemId) => boolean): boolean {
  const { opening, totalRounds, turn, race, inv, ledger, stars } = play;
  const { team, pawn } = currentMove(play);
  const count = (id: ItemId, ...pawns: number[]) => pawns.flatMap((p) => inv.bags[p]).filter((c) => c.id === id).length;
  const both = [pawn, otherPawn(pawn)];
  const times = doubled(play) ? 2 : 1;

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

  /**
   * A new Shield goes into the moving pawn's bag. It helps if that pawn could take more attacks than it has Shields,
   * since its partner may not pass one back, or if the team as a whole has too few. Shields that are spare after all
   * that can still run out on the levers ahead.
   */
  const shields = (s: Stand, before: number): boolean => {
    const { mine, all } = shieldsNeeded(play);
    if (before === 2 * ITEM_RULES.bagSize) return false;
    return count(ITEM.shield, pawn) < mine || before < all || works('trap', s, before - all);
  };

  const known = new Map<string, boolean>();
  /** `before` counts the chances that older copies would take. */
  const works = (id: Goal, s: Stand, before: number): boolean => {
    // With turns left, an item that costs too much now stays on show.
    if (id === ITEM.insurance && (own || s.cash >= 0)) return insures(s, before);
    if (id === ITEM.shield && (own || s.cash >= 0)) return shields(s, before);
    if (s.cash < 0) return false;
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
      if (id === 'later' && later!(x.id)) return true;
      // Only these need coins for something else.
      if (id !== 'star' && id !== 'challenge' && id !== 'later' && id !== ITEM.counterfeit) return false;
      if (x.id === ITEM.loyaltyCard) return !s.cards && works(id, { ...then, cards: 1 }, before);
      if (x.id === ITEM.payday) return !s.payday && works(id, { ...then, payday: true }, before);
      return x.id === ITEM.counterfeit && id === 'star' && !s.fakes && works(id, { ...then, fakes: 1 }, before);
    });
  };

  const walking = (id: Goal, s: Stand, before: number, { to, shop, lever, boards }: ReturnType<typeof stepsFrom>[number]): boolean => {
    // Whether to buy anything is decided beside the shop, before stepping on.
    if (shop && s.shop !== shop) return works(id, { ...s, shop }, before);
    // The visit comes before the step, and nobody gets in without something to bet.
    let paid = s.cash;
    if (s.at === CASINO.from && to === CASINO.to) {
      const credit = s.cash > 0 || ledger.creditUsed[team] ? 0 : creditRoom(ledger.cash[team]);
      if (!s.cash && !credit) return false;
      if (id === ITEM.safetyNet && before < (credit ? Number(credit >= CASINO_RULES.netLoss) : lossesFor(s.star.price, s.cash))) return true;
      paid = credit ? Math.max(0, ledger.cash[team] + credit * (BEST_WAGER - 1)) : s.cash * BEST_VISIT;
    }
    const left = s.left - 1;
    const kind = left ? null : kindOf(to);
    if (kind === 'blue' && id === ITEM.payday) return before === 0;
    if (kind === 'item' && id === 'challenge') return true;
    if (kind === 'item' && id === 'later') return freeItems(currentMove(play).round, totalRounds).some(later!);
    // Without coins there is nothing to lose.
    if (kind === 'red' && id === ITEM.rainBoots) return before === 0 && paid > 0;
    // Landing on Blue pays before the star is offered.
    const cash = paid + (kind === 'blue' ? MATCH_RULES.blueCoins * times + (s.payday ? ITEM_RULES.paydayCoins : 0) : 0);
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
    if (id === 'trap' && lever && paid > 0) {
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
  return later ? works('later', start, 0) : works(item, start, older(item));
}

/** Whether a rival still moves after this turn, for things that only a rival's turn can set off. */
export const rivalsMoveLater = (play: Play): boolean => {
  const { team } = currentMove(play);
  return !!nextMove(play.opening, play.totalRounds, play.turn.turnId, (m) => m.team !== team);
};
