import { exitsFrom, initialBoard, kindNow, kindOf, LEVERS, onPlatform, SPACES, STAR_SITES, STOPS, type BoardState, type SpaceId } from '../shared/board';
import { CASINO_RULES, creditRoom, netReturns, stakesFor } from '../shared/casino';
import { BET_RULES, unitFor } from '../shared/betting';
import { AUCTION_RULES } from '../shared/boss';
import { DUEL_RULES, SOLO_RULES } from '../shared/encounters';
import { FORTUNE_RULES } from '../shared/fortune';
import { COMMON_ITEMS, ITEM, ITEM_RULES, ITEMS, shelfOf, type Counter, type ItemId } from '../shared/items';
import { MATCH_RULES } from '../shared/match';
import { costOf } from '../shared/prices';
import { effectOn, GATE, LUCKY_STRETCH, MARKET_AT, REGION_RULES, TRAP_AT, withEffect, type LastingEvent, type Region, type RegionEffect } from '../shared/regions';
import { TRICK_RULES } from '../shared/trickster';
import { itemsAtStake, starsAtStake } from './foundation/duels';
import { GAME_PRIZE } from './foundation/games';
import { freeItems, holds } from './foundation/inventory';
import { available } from './foundation/ledger';
import { fewestSteps, stepsFrom, stepsToAny } from './foundation/reach';
import { moveAt, nextMove, rolesOf, type Move } from './foundation/schedule';
import { CASINO } from './casino';
import { askingPrice, currentMove, doubled, otherPawn, type Play } from './play';
import { drainOf, nextDice, stepsFor } from './powers';
import { eventAt, isLucky, isUnlucky, isUpset, REGIONS, toEvent, toLucky, toStretch, toUnlucky, toUpset } from './upsets';

export const halfPrice = (price: number): number => Math.ceil(price / 2);

/** Whether a Loyalty Card would make this any cheaper. If not, it isn't used up. */
const cardHelps = (id: ItemId, shop: Counter, change: number): boolean => costOf(id, { shop, change, coupon: true }) < costOf(id, { shop, change });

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
export function worthHaving(play: Play, id: ItemId, cost = 0, shop: Counter | null = null): boolean {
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
      // The Trickster may have turned that roll around already.
      if (own && play.inv.backwards[own.pawn] && !next(own.turn, (m) => m.team === team)) return false;
      return !!own && (own.pawn === pawn || race.trails[own.pawn].length > 1 || !!next(own.turn, (m) => m.team === team));
  }
  if (ITEMS[id].type === 'active') return !!own;
  // Only an attack on a star can use a policy, so a later turn of the team's own isn't enough.
  // A Shield may have nothing left to block that the team's others can't.
  if (id === ITEM.insurance || id === ITEM.shield) return worksOnThisWalk(play, id, cost, shop);
  // Falling into debt in a Duel brings a wager on credit, even on a rival's turn (Q380 A).
  if (id === ITEM.safetyNet) return casinoLater(play, own, cost, shop) || debtAhead(play, cost, shop) || worksOnThisWalk(play, id, cost, shop);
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

// ---------- Duels still to come ----------

const DUEL_SPACES = SPACES.filter((space) => kindOf(space) === 'duel');
const SOLO_SPACES = SPACES.filter((space) => kindOf(space) === 'solo');
const toDuel = stepsToAny(DUEL_SPACES);
const toSolo = stepsToAny(SOLO_SPACES);
/** The fewest steps to a Duel space on a walk that first goes this way. */
const toDuelBy = (ways: { from: SpaceId; to: SpaceId }[]) => {
  const each = ways.map(({ from, to }) => ({ steps: fewestSteps(from), then: kindOf(to) === 'duel' ? 0 : toDuel(to) }));
  return (space: SpaceId) => Math.min(...each.map(({ steps, then }) => steps[space] + 1 + then));
};
const viaCasino = toDuelBy([CASINO]);
/** Past something that can cost coins: a shop, the market, the casino, a toll, the path trap, or a lever with a trap on it. */
const viaCosts = toDuelBy([...STOPS, GATE, ...[MARKET_AT, TRAP_AT, ...Object.values(LEVERS)].flatMap((to) => SPACES.map((from) => ({ from, to })).filter(({ from }) => fewestSteps(to)[from] === 1))]);

// ---------- Lucky, Unlucky and Event spaces still to come ----------

const gateSteps = fewestSteps(GATE.from);
/** The fewest steps of a walk that takes any road on from the fork that the eastern Events change. */
const toGate = (space: SpaceId): number => gateSteps[space] + 1;
const toMarket = stepsToAny([MARKET_AT]);
const toTrap = stepsToAny([TRAP_AT]);
/** Each space that is or could be Lucky, with the steps to it. */
const luckyFrom = [...SPACES.filter((space) => kindOf(space) === 'lucky'), ...LUCKY_STRETCH].map((space) => ({ space, to: fewestSteps(space, true) }));
const PLAIN = initialBoard();
const STRETCHED: BoardState = { ...PLAIN, effects: [{ kind: 'lucky', team: 0, until: 0 }] };

const starTables = new Map<SpaceId, { first: Record<SpaceId, number>; again: Record<SpaceId, number> }>();
function toStar(site: SpaceId) {
  if (!starTables.has(site)) starTables.set(site, { first: fewestSteps(site), again: fewestSteps(site, true) });
  return starTables.get(site)!;
}

/** The longest a next roll could be with what already waits for it, without any item. */
function mostSteps(tripped: boolean, bonus: number, drained: boolean, slowed: boolean): number {
  const steps = Math.max(1, Math.min(tripped ? 3 : Infinity, slowed ? AUCTION_RULES.cap : Infinity, MATCH_RULES.dieSides + bonus));
  return drained ? steps - Math.min(DUEL_RULES.diceSteps, steps - 1) : steps;
}

/** Whether this walk could still end on such a space, whatever is pulled on the way. */
const mayEndOn = (play: Play, fits: (space: SpaceId) => boolean): boolean => {
  return walkEnds(play, currentMove(play).pawn).some(fits);
};
const duelNow = (play: Play): boolean => mayEndOn(play, (space) => kindOf(space) === 'duel');
const soloNow = (play: Play): boolean => mayEndOn(play, (space) => kindOf(space) === 'solo');

/** Whether this walk could still bring the team one of these items. */
type Brings = (wanted: (id: ItemId) => boolean) => boolean;
const bringer = (play: Play, id: ItemId, cost: number, shop: Counter | null): Brings => (wanted) => play.turn.stepsLeft > 0 && worksOnThisWalk(play, id, cost, shop, wanted);

/** The turns still to come, and which of them could end on a Duel or a Solo space. Worked out once for each question. */
interface Ahead {
  moves: Move[];
  /** Turns that could bring an ordinary Duel. Any team can be in it, whoever lands. */
  duels: Move[];
  /** The same for this walk. */
  duelNow: boolean;
  /**
   * Whether the Boss, the Trickster or Chance could come before this turn. After that nobody can say any more where a
   * pawn stands or what a team has.
   */
  upsetBefore: (at: Move) => boolean;
  /** How many landings on the Event space of this region could come before this turn. */
  eventsBefore: (at: Move, region: Region) => number;
  /** The most that others could take from every team before this turn, with the Lucky wheel. */
  takenBefore: (at: Move) => number;
  /** The most that others could hand this team before then: from the Unlucky wheel, a shared prize, or at its toll gate. */
  givenBefore: (at: Move, team: number) => number;
  /** Whether the Lucky stretch, or the market, could be there on this turn. */
  mayHave: (at: Move, effect: LastingEvent) => boolean;
  /** Whether this turn could take its pawn to somewhere, by the fewest steps from each space. Without `items` it may use none of its own. */
  mayReach: (at: Move, steps: (space: SpaceId) => number, items?: boolean) => boolean;
}

/** With `openly` it only goes by what the whole room can see, also for the team that moves. */
function lookFurther(play: Play, brings: Brings, openly = false): Ahead {
  const { race, inv, turn } = play;
  const now = currentMove(play);
  const moves = turnsAhead(play);
  const onDuel = duelNow(play);
  const duels: Move[] = [];
  const upsets: Move[] = [];
  const upsetNow = mayEndOn(play, isUpset);
  const upsetBefore = (at: Move) => upsetNow || upsets.some((m) => m.turn < at.turn);
  const events: Record<Region, Move[]> = { east: [], west: [], hub: [] };
  const eventNow = Object.fromEntries(REGIONS.map((region) => [region, mayEndOn(play, (space) => eventAt(space) === region)])) as Record<Region, boolean>;
  const eventsBefore = (at: Move, region: Region) => Number(eventNow[region]) + events[region].filter((m) => m.turn < at.turn).length;
  const mayHave = (at: Move, effect: LastingEvent) => (effectOn(race.board, effect)?.until ?? 0) >= at.turn || eventsBefore(at, effect === 'express' || effect === 'closed' || effect === 'toll' ? 'east' : 'west') > 0;

  /** Turns that could stop on the Lucky or Unlucky wheel, or cross the gate. This walk comes first, if it could. */
  const wheels = { lucky: [] as Move[], unlucky: [] as Move[], gate: [] as Move[] };
  if (mayEndOn(play, (space) => isLucky(race.board, space))) wheels.lucky.push(now);
  if (mayEndOn(play, isUnlucky)) wheels.unlucky.push(now);
  if (passed(play, now.pawn).includes(GATE.to)) wheels.gate.push(now);
  const takenBefore = (at: Move) => FORTUNE_RULES.each * wheels.lucky.filter((m) => m.turn < at.turn && m.team !== at.team).length;
  const givenBefore = (at: Move, team: number) => {
    const before = (list: Move[]) => list.filter((m) => m.turn < at.turn && m.team !== team).length;
    const riding = before(moves) < moves.filter((m) => m.turn < at.turn).length || [0, 1].some((i) => onPlatform(race.pawns[2 * team + i]));
    const toll = mayHave(at, 'toll') && (effectOn(race.board, 'toll')?.team === team || events.east.some((m) => m.team === team && m.turn < at.turn));
    // A long turn can take a pawn past the gate twice.
    return FORTUNE_RULES.each * before(wheels.unlucky) + (riding ? (REGION_RULES.shared / 2) * (before(events.hub) + Number(eventNow.hub && now.team !== team)) : 0) + (toll ? 2 * REGION_RULES.toll * before(wheels.gate) : 0);
  };

  /**
   * A team with an earlier turn counts as able to get anywhere. Otherwise the pawn has to get there from where it
   * stands, or from where somebody could still put it, with its die and the one item it may use.
   */
  const mayReach = (at: Move, steps: (space: SpaceId) => number, items = true): boolean => {
    const mine = !openly && at.team === now.team;
    if (moves.some((m) => m.turn < at.turn && m.team === at.team)) return true;
    const { pawn } = at;
    // A pawn that goes backwards leaves the arrows behind.
    if (upsetBefore(at) || inv.backwards[pawn]) return true;
    const before = moves.filter((m) => m.turn < at.turn);
    const fought = duels.some((m) => m.turn < at.turn);
    // Steps won in a Duel come off the loser's next roll, so that has to come first.
    const won = before.some((m) => m.team !== at.team && (onDuel || duels.some((d) => d.turn < m.turn))) ? DUEL_RULES.diceSteps : 0;
    // So do those that a rival's next roll already owes this pawn.
    const owed = DUEL_RULES.diceSteps * before.filter((m) => inv.drains[m.pawn] === pawn).length;
    // Whoever is on the platform can be moved on by an Event there, or get a longer roll.
    const hubs = eventsBefore(at, 'hub');
    // Landing on Lucky can bring one more roll.
    const stretch = mayHave(at, 'lucky');
    const lucky = luckyFrom.filter((x) => isLucky(stretch ? STRETCHED : PLAIN, x.space));
    const near = (space: SpaceId, extra = 0) => {
      const ride = onPlatform(space) ? hubs : 0;
      const most = ride + mostSteps(inv.tripped[pawn], inv.bonus[pawn] + won + owed + extra + REGION_RULES.boost * ride, inv.drains[pawn] !== null, inv.slowed[pawn]);
      return steps(space) <= most || lucky.some((x) => x.to[space] <= most && steps(x.space) <= MATCH_RULES.dieSides);
    };

    // Anything that others hold could swap places with a pawn or push it back. Which item it is stays unknown.
    const armed = before.filter((m) => mayBeArmed(play, { moves, upsetBefore }, m));
    const spaces = armed.length ? [pawn, ...armed.map((m) => m.pawn)].flatMap((p) => race.trails[p].slice(-1 - GUST_STEPS).concat(race.pawns[p])) : [race.pawns[pawn]];
    // So could a Duel: it swaps the pawn that landed there with a rival's next one.
    if (fought || (onDuel && !mine)) spaces.push(...DUEL_SPACES);
    if (spaces.some((space) => near(space))) return true;
    if (!items) return false;
    if (!mine) {
      // Whatever a rival holds could be the best there is for it: more dice, or the place of any other pawn.
      if (!carried(play, at.team)) return false;
      // Pawns that move before then could be anywhere.
      const walked = before.length ? SPACES : turn.stepsLeft ? walkEnds(play, now.pawn) : [race.pawns[now.pawn]];
      return spaces.some((space) => near(space, MATCH_RULES.dieSides)) || [...race.pawns, ...walked].some((space) => near(space));
    }

    /** Whether this item, used on that turn, could make the difference. */
    const helps = (id: ItemId): boolean => {
      switch (id) {
        case ITEM.stride:
          return spaces.some((space) => near(space, 2));
        case ITEM.doubleDice:
          return spaces.some((space) => near(space, MATCH_RULES.dieSides));
        case ITEM.portal:
          // It jumps to wherever this walk ends, or wherever a rival moves that pawn to.
          return armed.length > 0 || fought || onDuel || (turn.stepsLeft ? walkEnds(play, otherPawn(pawn)) : [race.pawns[otherPawn(pawn)]]).some((space) => near(space));
        case ITEM.switcheroo:
          // Any other pawn may have walked anywhere by then.
          return true;
        default:
          return false;
      }
    };
    // Either pawn's items count, since they can be passed over. So does one that this walk could still bring.
    return [...inv.bags[pawn], ...inv.bags[otherPawn(pawn)]].some((c) => helps(c.id)) || brings(helps);
  };
  for (const m of moves) {
    // Both are worked out before either is noted, so neither counts as coming before itself.
    const [duel, upset] = [toDuel, toUpset].map((steps) => mayReach(m, steps));
    const landings = REGIONS.filter((region) => mayReach(m, (space) => toEvent(space, region)));
    const lucky = mayReach(m, toLucky) || (mayHave(m, 'lucky') && mayReach(m, toStretch));
    const [unlucky, gate] = [toUnlucky, toGate].map((steps) => mayReach(m, steps));
    if (duel) duels.push(m);
    if (upset) upsets.push(m);
    for (const region of landings) events[region].push(m);
    if (lucky) wheels.lucky.push(m);
    if (unlucky) wheels.unlucky.push(m);
    if (gate) wheels.gate.push(m);
  }
  return { moves, duels, duelNow: onDuel, upsetBefore, eventsBefore, takenBefore, givenBefore, mayHave, mayReach };
}

/**
 * The most that a team could stake on contests of others before this turn, one entry for each turn that could bring one.
 * A Solo challenge leaves every other team out. A Duel or a Star Challenge takes a third team. The walk that is under way
 * counts too, for everybody but the team that moves. What rivals hold stays unknown, so any item could be a Star Challenge.
 * `onIt` adds one more on that turn itself.
 */
function betsBefore(play: Play, further: Ahead, team: number, turnId: number, onIt = false): number[] {
  const { moves, duels, duelNow: onDuel, mayReach } = further;
  const { opening, ledger, price } = play;
  const third = opening.order.length > 2;
  const now = currentMove(play).team;
  const most = (sales: number) => BET_RULES.units * unitFor(price + MATCH_RULES.starPriceRise * sales) * ledger.members[team].length;
  const before = moves.filter((m) => m.turn < turnId);
  const list = now !== team && (soloNow(play) || (third && onDuel)) ? [most(1)] : [];
  before.forEach((m, i) => {
    if (m.team !== team && ((third && (duels.includes(m) || mayBeArmed(play, further, m))) || mayReach(m, toSolo))) list.push(most(i + 2));
  });
  if (onIt) list.push(most(before.length + 2));
  return list;
}

/**
 * Whether a Duel could still leave the team in debt, with a wager on credit that a Safety Net would help with. That
 * takes a wallet of 0 to 4 coins as the Duel begins. `cost` is what the net would take out of it first.
 */
function debtAhead(play: Play, cost: number, shop: Counter | null): boolean {
  const { ledger, inv, turn } = play;
  const { team, pawn, round } = currentMove(play);
  const nets = (...pawns: number[]) => pawns.flatMap((p) => inv.bags[p]).filter((c) => c.id === ITEM.safetyNet).length;
  // On the team's own turn, only the bag of the pawn that moves counts.
  const further = lookFurther(play, bringer(play, ITEM.safetyNet, cost, shop));
  const { moves: ahead, duelNow: soon } = further;
  if (!nets(pawn) && soon && mayChallenge(play) && mayBePoor(play, cost, shop, true)) return true;

  const duels = further.duels.filter((m) => mayBeChallenged(play, further, m, cost));
  const last = duels.at(-1);
  // Each of those Duels brings one wager at the most.
  if (!last || nets(pawn, otherPawn(pawn)) >= duels.length + Number(soon)) return false;
  // A turn of its own before then, or that very walk, can spend whatever there is. The Boss or Chance can take it.
  if (ahead.some((m) => m.team === team && m.turn <= last.turn) || further.upsetBefore(last)) return true;
  const coins = ledger.cash[team] - cost;
  // A team that already owes something has to get out of it first.
  if (coins < 0) return turn.stepsLeft > 0 || last.round > round || duels.length > 1;
  const thefts = ahead.filter((m) => m.turn <= last.turn && mayBeArmed(play, further, m)).length;
  // On the turn of that Duel itself, only a Star Challenge between others can come first.
  const bets = betsBefore(play, further, team, last.turn, play.opening.order.length > 2 && mayBeArmed(play, further, last)).reduce((a, b) => a + b, 0);
  return mayBePoor(play, cost, shop, false, ITEM_RULES.heistCoins * thefts + play.price * (duels.length - 1) + bets + further.takenBefore(last));
}

/** Every space that this walk could still step on. */
function passed(play: Play, pawn: number): SpaceId[] {
  const { race, turn } = play;
  const steps = (board: BoardState, from: SpaceId, most: number) => Array.from({ length: most }, (_, i) => endsOf(board, from, i + 1)).flat();
  return [...steps(race.board, race.pawns[pawn], turn.stepsLeft), ...luckyEnds(play, pawn).flatMap((x) => steps(x.board, x.at, MATCH_RULES.dieSides))].map((x) => x.at);
}

/** Whether a Duel at the end of this walk could be for coins. That takes a rival who isn't left alone, and has some to lose. */
function mayChallenge(play: Play): boolean {
  const { opening, ledger, stars } = play;
  const { team, pawn } = currentMove(play);
  // Until then, only the casino could still put this team behind a rival.
  if (passed(play, pawn).includes(CASINO.to)) return true;
  const cash = (t: number) => ledger.cash[t];
  const behind = (rival: number) => opening.order.some((t) => stars[t] > stars[rival] || (t !== team && stars[t] === stars[rival] && cash(t) > cash(rival)));
  return opening.order.some((t) => t !== team && (cash(t) >= DUEL_RULES.safeCoins || (cash(t) > CASINO_RULES.debtFloor && !behind(t))));
}

/**
 * Whether the Duel of this turn could be for coins against the team that moves now, while it has fewer than 5. Such a
 * team is left alone as long as anybody is ahead of it, by stars and then by coins. It says no only if somebody
 * surely is: nothing before that Duel can change the stars, and nobody level on stars can lose their coins.
 */
function mayBeChallenged(play: Play, further: Ahead, at: Move, cost: number): boolean {
  const { moves, duels, duelNow: soon, mayReach, upsetBefore } = further;
  const { opening, turn, ledger, stars } = play;
  const price = askingPrice(play);
  const { team, pawn } = currentMove(play);
  if (upsetBefore(at)) return true;
  const before = moves.filter((m) => m.turn < at.turn);
  // A turn of its own can bring it a star. An item, a Duel or the casino can move one between any two teams.
  if (before.some((m) => m.team === team || mayBeArmed(play, further, m) || duels.includes(m) || mayReach(m, (space) => toCasino[space] + 1))) return true;
  if (carried(play, at.team)) return true;
  if (turn.stepsLeft > 0) {
    if (soon) return true;
    // This walk could still pay for a star, or win one at the casino.
    const spaces = passed(play, pawn);
    if (spaces.includes(CASINO.to)) return true;
    const most = available(ledger, team) - cost + MATCH_RULES.blueCoins * 2 + ITEM_RULES.paydayCoins;
    if (most >= halfPrice(price) && spaces.some((space) => STAR_SITES.includes(space))) return true;
  }
  return !opening.order.some((rival) => {
    if (rival === team) return false;
    // Whoever lands there could still bet a star on the way.
    if (rival === at.team && stars[rival] > 0 && mayReach(at, viaCasino)) return false;
    if (stars[rival] !== stars[team]) return stars[rival] > stars[team];
    // Its own turn can spend coins, and so can a bet on somebody else's contest.
    const spends = before.some((m) => m.team === rival) || betsBefore(play, further, rival, at.turn).length > 0 || (rival === at.team && mayReach(at, viaCosts));
    return !spends && ledger.cash[rival] - further.takenBefore(at) - (rival === at.team && mayLandLucky(play) ? FORTUNE_RULES.each : 0) >= DUEL_RULES.safeCoins;
  });
}

/**
 * Whether the team could be down to 0 to 4 coins once this walk is over, or as it lands on a Duel space if `onDuel`.
 * Follows the fewest coins it could have along every road, whether it spends, bets or loses them. What the last space
 * pays is certain, so it counts. `later` is the most that others could take after the walk.
 */
function mayBePoor(play: Play, cost: number, shop: Counter | null, onDuel: boolean, later = 0): boolean {
  const { race, inv, turn, ledger, price, opening } = play;
  const { team, pawn } = currentMove(play);
  const coins = available(ledger, team) - cost;
  if (coins < 0) return false;
  const times = doubled(play) ? 2 : 1;
  const fake = [pawn, otherPawn(pawn)].some((p) => holds(inv, p, ITEM.counterfeit));
  const card = !shop && !!holds(inv, pawn, ITEM.loyaltyCard);
  const rivals = opening.order.length - 1;
  // The wheel's change of prices is used up at the first shop, which may not be this one.
  const changes = [...new Set([inv.shopChange[team], 0])];
  const poor = (low: number) => low < DUEL_RULES.safeCoins;

  /** The fewest coins that shopping here can leave. */
  const spent = (at: Counter, low: number): number => {
    const lows = changes.flatMap((change) => {
      const price = (id: ItemId, coupon = false) => costOf(id, { shop: at, change, coupon });
      const sold = inv.shelves[shelfOf(at)].filter((x) => x.id !== ITEM.safetyNet && x.left !== 0 && worthHaving(play, x.id, cost + price(x.id, card), at === shop ? shop : null));
      const left = new Set([low]);
      // One purchase may go on the Loyalty Card.
      if (card) for (const x of sold) if (price(x.id, true) <= low) left.add(low - price(x.id, true));
      // The market sells one item each time.
      for (const have of at === 'market' ? [low] : left) for (const x of sold) if (price(x.id) > 0 && price(x.id) <= have) left.add(have - price(x.id));
      return [...left];
    });
    return Math.min(...lows);
  };

  const known = new Map<string, boolean>();
  const from = (board: BoardState, at: SpaceId, left: number, low: number, again: boolean): boolean => {
    const key = JSON.stringify([board, at, left, low, again]);
    if (!known.has(key)) known.set(key, stepsFrom(board, at, team).some((step) => take(at, left - 1, low, step, again)));
    return known.get(key)!;
  };
  const take = (at: SpaceId, left: number, before: number, { to, shop: beside, charge, lever, boards }: ReturnType<typeof stepsFrom>[number], again: boolean): boolean => {
    let low = beside ? spent(beside, before) : before;
    if (at === CASINO.from && to === CASINO.to && coins > 0) low = 0;
    low = Math.max(0, low - charge);
    // A star that is for sale here, or one that only comes into view on the way.
    const prices = play.surge ? [askingPrice(play), price] : [price];
    const buy = to === race.star.site || (race.star.site !== to && STAR_SITES.includes(to)) ? prices.flatMap((p) => [p, ...(fake ? [halfPrice(p)] : [])]) : [];
    const landed = (n: number): boolean => {
      const kind = kindNow(boards[0], to);
      // One more roll, from any way the board can stand by now.
      if (kind === 'lucky' && !again && FACES.some((steps) => boards.some((board) => from(board, to, steps, n, true)))) return true;
      if (onDuel) return kind === 'duel' && poor(n);
      // A bid can be everything there is, and so can what Chance takes.
      if (kind === 'boss' || kind === 'chance') return true;
      if (kind === 'unlucky') return poor(n - Math.max(Math.min(n, FORTUNE_RULES.manyCoins), Math.floor(n / 2), rivals * Math.min(FORTUNE_RULES.each, Math.floor(n / rivals))) - later);
      const lost = { red: MATCH_RULES.redCoins * times, duel: price, solo: SOLO_RULES.hardLoss, trickster: TRICK_RULES.mystery, blue: -MATCH_RULES.blueCoins * times }[kind as string] ?? 0;
      return poor(n - lost - later);
    };
    return [low, ...buy.filter((p) => p <= low).map((p) => low - p)].some((n) => {
      if (!left) return landed(n);
      return boards.some((board, pulled) => from(board, to, left, lever && pulled ? Math.max(0, n - ITEM_RULES.sabotageCoins) : n, again));
    });
  };
  if (turn.stepsLeft > 0) return from(race.board, race.pawns[pawn], turn.stepsLeft, coins, turn.again !== null);
  return !onDuel && poor(coins - later);
}

/**
 * Whether a later turn of the team's own could take a pawn to the casino with something to bet. More than one later turn
 * counts as enough.
 */
function casinoLater(play: Play, own: Move | undefined, cost: number, shop: Counter | null): boolean {
  if (!own) return false;
  if (nextMove(play.opening, play.totalRounds, own.turn, (m) => m.team === own.team)) return true;
  const further = lookFurther(play, bringer(play, ITEM.safetyNet, cost, shop));
  // Taking its road is one more step than reaching the fork.
  return mayBetBy(play, own, further) && further.mayReach(own, (space) => toCasino[space] + 1);
}

/** Whether a team could have something to bet by this turn. Only a team with nothing, and its credit used, can be ruled out. */
function mayBetBy(play: Play, at: Move, { duels, upsetBefore, givenBefore }: Ahead): boolean {
  const { ledger, inv, turn } = play;
  const cash = ledger.cash[at.team];
  // Winning a Duel can pay off any debt, and so can the Boss or Chance.
  if (upsetBefore(at)) return true;
  if (duels.some((m) => m.turn < at.turn)) return true;
  if (cash > 0 || !ledger.creditUsed[at.team] || turn.stepsLeft > 0) return true;
  const heist = [2 * at.team, 2 * at.team + 1].some((p) => holds(inv, p, ITEM.heist));
  const capsules = inv.capsules.filter((c) => c.team === at.team && c.due <= at.turn).length;
  return cash + GAME_PRIZE * (at.round - currentMove(play).round) + ITEM_RULES.capsulePays * capsules + (heist ? ITEM_RULES.heistCoins : 0) + givenBefore(at, at.team) > 0;
}

/** Every space where a walk of this many steps could end, whatever is pulled on the way. */
function endsOf(board: BoardState, from: SpaceId, steps: number): { board: BoardState; at: SpaceId }[] {
  let ends = new Map([['', { board, at: from }]]);
  // Who walks only decides whether the path trap is still there afterwards, which changes no road.
  for (let i = 0; i < steps; i++)
    ends = new Map([...ends.values()].flatMap((x) => stepsFrom(x.board, x.at, NOBODY).flatMap(({ to, boards }) => boards.map((b) => [JSON.stringify([to, b]), { board: b, at: to }] as const))));
  return [...ends.values()];
}
const NOBODY = -1;
const FACES = Array.from({ length: MATCH_RULES.dieSides }, (_, i) => i + 1);

/** Where the walk that is under way could stop on Lucky with the extra roll still to come. */
function luckyEnds({ race, turn }: Play, pawn: number): { board: BoardState; at: SpaceId }[] {
  if (!turn.stepsLeft || turn.again !== null) return [];
  return endsOf(race.board, race.pawns[pawn], turn.stepsLeft).filter((x) => isLucky(x.board, x.at));
}
const mayLandLucky = (play: Play): boolean => mayEndOn(play, (space) => isLucky(play.race.board, space));

/** Every space where the walk that is under way could end, also after an extra roll. Empty if nobody is walking. */
function walkEnds(play: Play, pawn: number): SpaceId[] {
  const { race, turn } = play;
  if (!turn.stepsLeft) return [];
  return [...endsOf(race.board, race.pawns[pawn], turn.stepsLeft), ...luckyEnds(play, pawn).flatMap((x) => FACES.flatMap((steps) => endsOf(x.board, x.at, steps)))].map((x) => x.at);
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

// ---------- what a penalty could still take away ----------

const SHOP_STOPS = STOPS.filter((stop) => stop !== CASINO);
/** The fewest steps of a walk that visits a shop. It takes the step beside it, too. */
const shopSteps = SHOP_STOPS.map(({ from }) => fewestSteps(from));
const toShop = (space: SpaceId): number => 1 + Math.min(...shopSteps.map((steps) => steps[space]));
const toLever = stepsToAny(Object.values(LEVERS));

/** Everything that one roll could do: along every road, with every lever, for every number, and after an extra roll from Lucky. */
interface Walks {
  /** The most shops and markets that one of these walks passes. */
  shops: number;
  /** Steps along the arrows, as `from>to`. */
  steps: Set<string>;
  market: boolean;
  levers: boolean;
  /** Where the roll could end, or the extra one after it. */
  lands: Set<SpaceId>;
  /** Where a walk backwards could have to pick a way against the arrows, because the pawn's own path ends there. */
  astray: Set<SpaceId>;
}

/** Tries everything the next roll of this pawn could come to, from where it stands and with what waits for it now. */
function walksOf(play: Play, { pawn, team }: Move, board: BoardState, mayBet: boolean): Walks {
  const { race, inv } = play;
  const all: Walks = { shops: 0, steps: new Set(), market: false, levers: false, lands: new Set(), astray: new Set() };
  const known = new Map<string, number>();
  const most = (counts: number[]) => Math.max(0, ...counts);
  /** The most shops from here on. */
  const forward = (on: BoardState, at: SpaceId, left: number, again: boolean): number => {
    if (!left) return land(on, at, again);
    const key = JSON.stringify([on, at, left, again]);
    let found = known.get(key);
    if (found === undefined) {
      const roads = stepsFrom(on, at, team).filter(({ to }) => mayBet || at !== CASINO.from || to !== CASINO.to);
      found = most(
        roads.map(({ to, shop, lever, boards }): number => {
          all.steps.add(`${at}>${to}`);
          all.market ||= shop === 'market';
          all.levers ||= !!lever;
          return Number(!!shop) + most(boards.map((next) => forward(next, to, left - 1, again)));
        }),
      );
      known.set(key, found);
    }
    return found;
  };
  const land = (on: BoardState, at: SpaceId, again: boolean): number => {
    all.lands.add(at);
    return again && isLucky(on, at) ? most(FACES.map((steps) => forward(on, at, steps, false))) : 0;
  };
  /** Back along the pawn's own path, and then along any arrow. It meets nothing on the way, but it lands. */
  const back = (trail: readonly SpaceId[], left: number): number => {
    const at = trail.at(-1)!;
    if (!left) return land(board, at, true);
    if (trail.length > 1) return back(trail.slice(0, -1), left - 1);
    all.astray.add(at);
    const ways = SPACES.filter((from) => exitsFrom(board, from).includes(at));
    return ways.length ? most(ways.map((from) => back([from], left - 1))) : land(board, at, true);
  };
  const rolls = [...new Set(nextDice(play, pawn).map(stepsFor))];
  all.shops = most(rolls.map((steps) => (inv.backwards[pawn] ? back(race.trails[pawn], steps) : forward(board, race.pawns[pawn], steps, true))));
  return all;
}

/**
 * What a later turn could do, exactly, or null if anything before it could still change where its pawn stands, how far it
 * goes, or the roads. Then only `mayReach` is left, which rather says yes. It goes by what the whole room can see: an
 * item in a bag could be any. `effects` are the Events on the board from now on.
 */
function exactly(play: Play, { moves, duels, upsetBefore, eventsBefore, mayReach }: Ahead, effects: RegionEffect[], bets: (at: Move) => boolean): (at: Move) => Walks | null {
  const { race, turn } = play;
  const { round } = currentMove(play);
  const known = new Map<number, Walks | null>();
  const walks = (at: Move): Walks | null => {
    if (!known.has(at.turn)) known.set(at.turn, isSettled(at) ? walksOf(play, at, { ...race.board, effects: effects.filter((e) => e.until >= at.turn), ...(at.round > round ? { locked: [] } : {}) }, bets(at)) : null);
    return known.get(at.turn)!;
  };
  const endsOn = (m: Move, fits: (space: SpaceId) => boolean, otherwise: () => boolean): boolean => {
    const w = walks(m);
    return w ? [...w.lands].some(fits) : otherwise();
  };
  /** Whether this turn could bring its team an item. */
  const gains = (m: Move): boolean => (walks(m)?.shops ?? 1) > 0 || endsOn(m, isGift, () => true);
  const isSettled = (at: Move): boolean => {
    if (turn.stepsLeft > 0 || turn.again === 'due' || carried(play, at.team)) return false;
    const before = moves.filter((m) => m.turn < at.turn);
    return before.every(
      (m, i) =>
        m.pawn !== at.pawn &&
        !lends(play, m.pawn, at.pawn) &&
        // A rival with an item can move this pawn, or slow it down.
        !carried(play, m.team) &&
        !before.slice(0, i).some((x) => x.team === m.team && gains(x)) &&
        !endsOn(m, (space) => isUpset(space) || kindOf(space) === 'duel' || eventAt(space) !== null, () => upsetBefore(at) || duels.includes(m) || REGIONS.some((region) => eventsBefore(at, region))) &&
        !(walks(m)?.levers ?? mayReach(m, toLever)) &&
        // Items, steps and slower rolls from the team's other pawn.
        (m.team !== at.team || !(gains(m) || endsOn(m, isUnlucky, () => mayReach(m, toUnlucky)))),
    );
  };
  return walks;
}
/** Whether part of what this pawn rolls next will go to the other one. */
const lends = (play: Play, from: number, to: number): boolean => play.inv.drains[from] === to && nextDice(play, from).some((dice) => drainOf(dice) > 0);
const isGift = (space: SpaceId): boolean => ['item', 'solo', 'lucky'].includes(kindOf(space)) || LUCKY_STRETCH.includes(space);

/** What can be said about the turns ahead from what everyone can see. */
function openly(play: Play, effects = play.race.board.effects) {
  const further = lookFurther(play, () => false, true);
  // An earlier turn of its own could bring it something to bet.
  const bets = (at: Move) => further.moves.some((m) => m.turn < at.turn && m.team === at.team) || mayBetBy(play, at, further);
  return { ...further, walks: exactly(play, further, effects, bets) };
}

/**
 * Whether a team could still walk past a shop after this turn. Everyone sees what comes of this, so it only goes by what
 * everyone can see. A shop counts whatever it sells, as it does for the penalty itself. So does the market (Q398 A). If
 * the team has to miss one first, it takes a second.
 */
export function shopAhead(play: Play, team: number): boolean {
  const { moves, walks, mayReach, mayHave } = openly(play);
  const needed = play.inv.missShop[team] ? 2 : 1;
  // Once anything can change, nobody can count them any more.
  const most = (at: Move): number => walks(at)?.shops ?? (mayReach(at, toShop) || (mayHave(at, 'market') && mayReach(at, toMarket)) ? needed : 0);
  return moves.filter((m) => m.team === team).reduce((sum, at) => sum + most(at), 0) >= needed;
}

/** Whether anything could still add to this pawn's next roll, or take something off it. Again only by what everyone can see. */
export function mayChangeRoll(play: Play, at: Move): { more: boolean; less: boolean } {
  const { moves, duels, upsetBefore, eventsBefore, walks } = openly(play);
  if (walks(at)) return { more: false, less: false };
  const before = moves.filter((m) => m.turn < at.turn);
  const either = upsetBefore(at) || before.some((m) => m.team === at.team || duels.includes(m));
  const lent = before.some((m) => lends(play, m.pawn, at.pawn));
  return {
    more: either || lent || carried(play, at.team) > 0 || (onPlatform(play.race.pawns[at.pawn]) && eventsBefore(at, 'hub') > 0),
    less: either || play.inv.bags.some((bag) => bag.length > 0) || before.some((m, i) => before.slice(0, i).some((x) => x.team === m.team)),
  };
}

/**
 * For the regional Events: the turns ahead, and whether one of them could meet what this Event leaves on the board. Again
 * only by what everyone can see.
 */
export function eventReach(play: Play, effect: RegionEffect): { moves: Move[]; meets: (at: Move) => boolean } {
  const { kind } = effect;
  const { moves, mayReach, walks } = openly(play, withEffect(play.race.board.effects, effect));
  const steps = { express: toGate, closed: toGate, toll: toGate, market: toMarket, lucky: toStretch, trap: toTrap }[kind];
  const meets = (at: Move): boolean => {
    const w = walks(at);
    if (!w) return mayReach(at, steps);
    const all = [...w.steps];
    switch (kind) {
      case 'market':
        return w.market;
      case 'lucky':
        return LUCKY_STRETCH.some((space) => w.lands.has(space));
      case 'trap':
        return all.some((step) => step.endsWith(`>${TRAP_AT}`));
      case 'toll':
        return w.steps.has(`${GATE.from}>${GATE.to}`);
      // These change the ways at the fork, and from the other end the ways back to it.
      case 'express':
      case 'closed':
        return all.some((step) => step.startsWith(`${GATE.from}>`)) || w.astray.has(kind === 'express' ? GATE.express : GATE.to);
    }
  };
  return { moves, meets };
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

/** A rival attacks with an active item before it walks, so it needs one now, or an earlier turn to get one. Or the Trickster or Chance hands it one. */
const mayBeArmed = (play: Play, { moves, upsetBefore }: Pick<Ahead, 'moves' | 'upsetBefore'>, at: Move): boolean =>
  carried(play, at.team) > 0 || upsetBefore(at) || moves.some((m) => m.turn < at.turn && m.team === at.team);

/**
 * How many Shields could be used after this walk: `mine` by the moving pawn alone, and `all` by the whole team. Each
 * rival turn that may be armed is one attack, on either pawn or on the coins they share. Each later turn of the
 * team's own could set off a trap on every lever, and lets Shields change bags again. On a rival's turn, winning a Duel
 * can lead to a trapped lever too. A Shield from either bag stops that one.
 *
 * A pawn that holds a Shield can always be attacked, if only by a Bag Snatch.
 */
function shieldsNeeded(play: Play, brings: Brings): { mine: number; all: number } {
  const { team } = currentMove(play);
  const further = lookFurther(play, brings);
  const { moves: ahead, duels } = further;
  let attacks = 0;
  let sinceOwn = 0;
  let shared = 0;
  let later = 0;
  // Either pawn could take every attack until Shields can change bags, and what is left must last from there.
  const needed = () => shared + Math.max(2 * sinceOwn, sinceOwn + later);
  for (const m of [...ahead].reverse()) {
    if (m.team === team) {
      later = Object.keys(LEVERS).length + needed();
      sinceOwn = 0;
      shared = 0;
    } else {
      // A lever that nobody can use afterwards is never at stake.
      if (duels.includes(m) && m.turn < play.totalRounds * play.opening.order.length) shared++;
      if (!mayBeArmed(play, further, m)) continue;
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
 * The turns on which somebody could still try to take a star from the team that moves, one entry for each attack. An
 * item is one, and in the last third of the match a Duel is another, whoever lands on the space. It uses
 * the turn order, wallets, stars, pawns, Time Capsules that everyone saw being buried, and how many items a rival
 * holds, never which. Whatever a rival might be holding or might win counts, so this can only be too many.
 */
function starAttacks(play: Play, walk: OnThisWalk, brings: Brings): Move[] {
  const { opening, totalRounds, race, inv, ledger, stars, price } = play;
  const now = currentMove(play);
  const { site, next, revealed, waiting } = race.star;
  const further = lookFurther(play, brings);
  const { moves: ahead, duels, mayReach, upsetBefore, eventsBefore, givenBefore, mayHave } = further;
  const before = (at: Move, team: number) => ahead.filter((m) => m.turn < at.turn && m.team === team);

  /** The most coins a team could have as this turn begins. The casino has no useful limit, for a team that can reach it. */
  const coinsBy = (at: Move, team: number): number => {
    if (upsetBefore(at)) return Infinity;
    const walks = before(at, team);
    // Winning bets on the contests of others can multiply what there is.
    const plain = betsBefore(play, further, team, at.turn).reduce((coins, stake) => coins + Math.max(0, Math.min(coins, stake)) * (BET_RULES.mostTimes - 1), coinsWithout(at, team, walks));
    if (!(plain > 0 || (creditRoom(ledger.cash[team]) && !ledger.creditUsed[team]))) return plain;
    const reach = (m: Move) => mayReach(m, (space) => toCasino[space] + 1) || ahead.some((t) => t.turn <= m.turn && carried(play, t.team) > 0);
    return walks.length > 1 || walks.some(reach) ? Infinity : plain;
  };

  const coinsWithout = (at: Move, team: number, walks: Move[]): number => {
    // With empty bags, one walk brings an item or the coins of a Blue space, never both.
    const paid = walks.length === 1 && !carried(play, team) ? [] : walks;
    const wheel = (m: Move) => (mayReach(m, toLucky) || (mayHave(m, 'lucky') && mayReach(m, toStretch)) ? Math.max(FORTUNE_RULES.jackpot, FORTUNE_RULES.each * (opening.order.length - 1)) : 0);
    const blue = (m: Move) => MATCH_RULES.blueCoins * (m.round > totalRounds - MATCH_RULES.doubledRounds ? 2 : 1);
    return (
      available(ledger, team) +
      GAME_PRIZE * (at.round - now.round) +
      ITEM_RULES.capsulePays * inv.capsules.filter((c) => c.team === team && c.due <= at.turn).length +
      // The best space a walk could end on, and every Duel that a rival could start with this team.
      paid.reduce((sum, m) => sum + Math.max(blue(m) + ITEM_RULES.paydayCoins, mayReach(m, toSolo) ? 2 * SOLO_RULES.coins : 0, duels.includes(m) ? price : 0, wheel(m), mayReach(m, (space) => toEvent(space, 'hub')) ? REGION_RULES.shared : 0) + ITEM_RULES.heistCoins, 0) +
      givenBefore(at, team) +
      price * duels.filter((m) => m.turn < at.turn && m.team !== team).length
    );
  };

  /** Whether a pawn could begin this turn on a star it may still buy (Q150). */
  const startsOnStar = (at: Move): boolean => {
    if (upsetBefore(at)) return true;
    const space = race.pawns[at.pawn];
    if (waiting.includes(at.pawn)) return true;
    // The walkway can take it there from the space before.
    if (onPlatform(space) && eventsBefore(at, 'hub') > 0) return true;
    // Another team may sell the star, move it, or swap this pawn onto it.
    if (ahead.some((m) => m.turn < at.turn && m.team !== at.team && (carried(play, m.team) > 0 || STAR_SITES.includes(space)))) return true;
    // Or this team buys the star on this walk, which raises the price of the next one.
    const nextHere = revealed ? next === space : space !== site && STAR_SITES.includes(space);
    return nextHere && coinsBy(at, at.team) >= halfPrice(price + MATCH_RULES.starPriceRise) && walk.buyStar();
  };

  /** Whether a team could own a star by the time it, or somebody else, attacks on this turn. */
  const mayOwnStar = (at: Move, team: number): boolean => {
    // Without buying it: a gift from the Boss, or one that Chance hands over.
    if (stars[team] > 0 || upsetBefore(at)) return true;
    // It takes at least half the price, with a Counterfeit Coin.
    if (coinsBy(at, team) < halfPrice(price)) return false;
    // Any walk could pass the star, and even end on an item after that.
    if (before(at, team).length) return true;
    // Bought as its turn begins, which leaves the Star Challenge as a second item.
    return at.team === team && carried(play, team) > 1 && startsOnStar(at);
  };

  /** Whether a team could buy a star on the walk that then takes it to a Duel. */
  const buysOnTheWay = (at: Move): boolean => {
    const coins = coinsBy(at, at.team);
    const items = before(at, at.team).length ? Infinity : carried(play, at.team);
    const starts = startsOnStar(at);
    const past = (sites: readonly SpaceId[], cost: number) => {
      const steps = (space: SpaceId) => Math.min(...sites.map((x) => (starts ? toStar(x).first : toStar(x).again)[space] + toDuel(x)));
      // A Counterfeit Coin is one item, and whatever helps the pawn along is another.
      return (coins >= cost && mayReach(at, steps)) || (coins >= halfPrice(cost) && items > 0 && mayReach(at, steps, items > 1));
    };
    // The star stays where it is unless somebody else buys it first.
    const moved = at !== ahead[0] || walk.buyStar();
    return past(site ? [site] : STAR_SITES, play.surge && at.turn <= play.surge.until ? askingPrice(play) : price) || (moved && past(STAR_SITES, price + MATCH_RULES.starPriceRise));
  };

  /** A star can only be staked if both sides have one. */
  const staked = duels.filter((m) => starsAtStake(m.round, totalRounds) && opening.order.some((rival) => rival !== now.team && (m.team === now.team || m.team === rival) && (mayOwnStar(m, rival) || (m.team === rival && buysOnTheWay(m)))));
  const attacks = ahead.filter((m) => {
    if (m.team !== now.team) return mayBeArmed(play, further, m) && (coinsBy(m, m.team) >= ITEM_RULES.heistFee || mayOwnStar(m, m.team));
    // Losing its own Star Challenge costs a star too.
    if (!opening.order.some((rival) => rival !== m.team && mayOwnStar(m, rival))) return false;
    const held = [now.pawn, otherPawn(now.pawn)].some((p) => inv.bags[p].some((c) => c.id === ITEM.starChallenge));
    return held || before(m, m.team).length > 0 || walk.getChallenge();
  });
  return [...attacks, ...staked];
}

// ---------- what this walk can still do ----------

/** Where a walk could stand, with everything the team could still pay for on it. */
interface Stand {
  board: BoardState;
  at: SpaceId;
  left: number;
  /** The shop or market it is beside, before the next step. */
  shop: Counter | null;
  /** What the wheel does to prices here. After a shop, a surcharge is taken as used up and a sale as still there. */
  change: number;
  /** The extra roll from Lucky has been used. */
  again: boolean;
  cash: number;
  /** What is for sale. The site is null when nobody can know it yet, so it could be any. */
  star: { site: SpaceId | null; price: number; ordinary: number };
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
function worksOnThisWalk(play: Play, item: ItemId, cost: number, shop: Counter | null, later?: (id: ItemId) => boolean): boolean {
  const { opening, totalRounds, turn, race, inv, ledger, stars } = play;
  const { team, pawn, round } = currentMove(play);
  const count = (id: ItemId, ...pawns: number[]) => pawns.flatMap((p) => inv.bags[p]).filter((c) => c.id === id).length;
  const both = [pawn, otherPawn(pawn)];
  const times = doubled(play) ? 2 : 1;

  const own = nextMove(opening, totalRounds, turn.turnId, (m) => m.team === team);
  /** Copies that would be used up first. Shared coins and stars may be protected from either bag. */
  const older = (id: ItemId) => (id === ITEM.shield || id === ITEM.insurance ? count(id, ...both) : count(id, pawn));

  /** Each policy stops one attack, so there have to be more of those than policies, and a star to lose. */
  const insures = (s: Stand, before: number): boolean => {
    const attacks = starAttacks(play, { buyStar: () => works('star', s, 0), getChallenge: () => works('challenge', s, 0) }, bringer(play, item, cost, shop));
    const now = starsAtStake(round, totalRounds) && stars.some((n, t) => t !== team && n > 0) && duelNow(play) && (stars[team] > 0 || works('star', s, 0));
    if (attacks.length + Number(now) <= before) return false;
    if (now) return true;
    // Without a star yet, it has to come from this walk or a later turn.
    return stars[team] > 0 || (!!own && attacks.filter((m) => m.turn >= own.turn).length > before) || works('star', s, 0);
  };

  /**
   * A new Shield goes into the moving pawn's bag. It helps if that pawn could take more attacks than it has Shields,
   * since its partner may not pass one back, or if the team as a whole has too few. Shields that are spare after all
   * that can still run out on the levers ahead.
   */
  const shields = (s: Stand, before: number): boolean => {
    const { mine, all } = shieldsNeeded(play, bringer(play, item, cost, shop));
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
    if (!known.has(key)) known.set(key, shopping(id, s, before) || (s.left > 0 && stepsFrom(s.board, s.at, team).some((step) => walking(id, s, before, step))));
    return known.get(key)!;
  };

  /** Buying something else here that this item needs. */
  const shopping = (id: Goal, s: Stand, before: number): boolean => {
    const { shop } = s;
    // The market sells one item each time a pawn passes.
    if (!shop || s.bought.includes('market')) return false;
    return inv.shelves[shelfOf(shop)].some((x) => {
      const name = `${shelfOf(shop)}/${x.id}`;
      const price = costOf(x.id, { shop, change: s.change, coupon: s.cards > 0 });
      // A Loyalty Card that would save nothing stays in the bag.
      const card = cardHelps(x.id, shop, s.change) ? 1 : 0;
      if (price > s.cash || (x.left !== null && x.left <= s.bought.filter((b) => b === name).length)) return false;
      const then: Stand = { ...s, cash: s.cash - price, cards: Math.max(0, s.cards - card), bought: [...s.bought, name, ...(shop === 'market' ? [shop] : [])].sort() };
      // The next purchase that it makes cheaper uses up a Loyalty Card, whatever it is. It has to be worth making.
      if (id === ITEM.loyaltyCard && card) return x.id !== id && ITEMS[x.id].type !== 'active' && works(x.id, then, older(x.id));
      if (id === 'challenge' && x.id === ITEM.starChallenge) return true;
      if (id === 'later' && later!(x.id)) return true;
      // Only these need coins for something else.
      if (id === ITEM.loyaltyCard) return works(id, then, before);
      if (id !== 'star' && id !== 'challenge' && id !== 'later' && id !== ITEM.counterfeit) return false;
      if (x.id === ITEM.loyaltyCard) return !s.cards && works(id, { ...then, cards: 1 }, before);
      if (x.id === ITEM.payday) return !s.payday && works(id, { ...then, payday: true }, before);
      return x.id === ITEM.counterfeit && id === 'star' && !s.fakes && works(id, { ...then, fakes: 1 }, before);
    });
  };

  const walking = (id: Goal, s: Stand, before: number, { to, shop, charge, lever, boards }: ReturnType<typeof stepsFrom>[number]): boolean => {
    // Whether to buy anything is decided beside the shop, before stepping on.
    if (shop && s.shop !== shop) return works(id, { ...s, shop }, before);
    // The visit comes before the step, and nobody gets in without something to bet.
    let paid = s.cash;
    if (s.at === CASINO.from && to === CASINO.to) {
      const credit = s.cash > 0 || ledger.creditUsed[team] ? 0 : creditRoom(ledger.cash[team]);
      if (!s.cash && !credit) return false;
      if (id === ITEM.safetyNet && before < (credit ? Number(credit >= CASINO_RULES.netLoss) : lossesFor(s.star.ordinary, s.cash))) return true;
      paid = credit ? Math.max(0, ledger.cash[team] + credit * (BEST_WAGER - 1)) : s.cash * BEST_VISIT;
    }
    paid = Math.max(0, paid - charge);
    const left = s.left - 1;
    const kind = left ? null : kindNow(s.board, to);
    if (kind === 'blue' && id === ITEM.payday) return before === 0;
    // A Solo challenge may pay with an item, and a Duel may be for one. Whatever a rival carries counts.
    const wins = kind === 'duel' && itemsAtStake(round, totalRounds) && carried(play, team) > 0 && opening.order.some((t) => t !== team && carried(play, t) > 0);
    if ((kind === 'item' || kind === 'solo' || kind === 'lucky' || wins) && id === 'challenge') return true;
    if (wins && id === 'later') return true;
    // The Trickster and Chance can swap or hand over whatever a rival carries.
    const swaps = (kind === 'trickster' || kind === 'chance') && opening.order.some((t) => t !== team && carried(play, t) > 0);
    if (swaps && (id === 'challenge' || id === 'later')) return true;
    if (kind === 'trickster' && id === 'later' && paid >= TRICK_RULES.mystery && COMMON_ITEMS.some(later!)) return true;
    if (kind === 'lucky' && id === 'later' && freeItems(round, totalRounds).some(later!)) return true;
    if ((kind === 'item' || kind === 'solo') && id === 'later') return freeItems(round, totalRounds).some(later!);
    // Without coins there is nothing to lose.
    if (kind === 'red' && id === ITEM.rainBoots) return before === 0 && paid > 0;
    // Landing on Blue pays before the star is offered.
    const cash = paid + (kind === 'blue' ? MATCH_RULES.blueCoins * times + (s.payday ? ITEM_RULES.paydayCoins : 0) : 0);
    const here: Stand = { ...s, at: to, left, shop: null, cash, change: shop ? Math.min(0, s.change) : s.change, bought: s.bought.filter((b) => b !== 'market') };
    // Lucky can bring one more roll.
    if (kind === 'lucky' && !s.again && FACES.some((steps) => boards.some((board) => works(id, { ...here, board, left: steps, again: true }, before)))) return true;
    const after = [here];
    // Winning a Duel can swap this pawn onto the star, if a rival's next pawn stands on it.
    const onStar = (space: SpaceId) => (s.star.site ? space === s.star.site : STAR_SITES.includes(space));
    const swapped = kind === 'duel' ? opening.order.some((t) => t !== team && nextPawnOnStar(play, t, s.star.site)) : kind === 'trickster' && race.pawns.some((space, p) => p !== pawn && onStar(space));
    // The Boss may give one away, and Chance may take one from somebody who has any.
    if (id === 'star' && (kind === 'boss' || (kind === 'chance' && stars.some((n, t) => t !== team && n > 0)))) return true;
    if (swapped || (s.star.site ? s.star.site === to : STAR_SITES.includes(to))) {
      const half = halfPrice(s.star.price);
      if (id === 'star' && cash >= (s.fakes ? half : s.star.price)) return true;
      if (id === ITEM.counterfeit && cash >= half) {
        if (!before) return true;
        // An older one goes first. It buys this star, or is noticed.
        const site = race.star.revealed && s.star.site === race.star.site ? race.star.next : null;
        const next = s.star.ordinary + MATCH_RULES.starPriceRise;
        after.push({ ...here, cash: cash - half, star: { site, price: next, ordinary: next } });
        after.push({ ...here, cash: Math.max(0, cash - ITEM_RULES.counterfeitFine) });
      }
    }
    // Any open lever could be trapped, as far as anyone may know. The trap takes coins, if there are any.
    // A Duel can be for a lever and the Trickster can pull one, as long as one is open and somebody still moves.
    if (id === 'trap' && (kind === 'duel' || kind === 'trickster') && paid > 0 && !before && s.board.locked.length < Object.keys(LEVERS).length && nextMove(opening, totalRounds, turn.turnId, () => true)) return true;
    if (id === 'trap' && lever && paid > 0) {
      if (!before) return true;
      if (works(id, { ...here, board: boards[1] }, before - 1)) return true;
    }
    if (!left) return false;
    return after.some((x) => boards.some((board) => works(id, { ...x, board }, x === here ? before : before - 1)));
  };

  // The price already counts the moving pawn's Loyalty Card, which this purchase uses up.
  const change = inv.shopChange[team];
  const used = shop && count(ITEM.loyaltyCard, pawn) && cardHelps(item, shop, change) ? 1 : 0;
  const start: Stand = {
    board: race.board,
    at: race.pawns[pawn],
    left: turn.stepsLeft,
    shop,
    change,
    again: turn.again !== null,
    cash: available(ledger, team) - cost,
    star: { site: race.star.site, price: askingPrice(play), ordinary: play.price },
    payday: count(ITEM.payday, ...both) > 0,
    fakes: count(ITEM.counterfeit, ...both),
    cards: count(ITEM.loyaltyCard, ...both) - used + (item === ITEM.loyaltyCard ? 1 : 0),
    bought: shop ? [`${shelfOf(shop)}/${item}`, ...(shop === 'market' ? [shop] : [])] : [],
  };
  return later ? works('later', start, 0) : works(item, start, older(item));
}

/** Whether the pawn that a Duel would swap stands on the star, or could if nobody knows where it is. */
function nextPawnOnStar(play: Play, team: number, site: SpaceId | null): boolean {
  const space = play.race.pawns[rolesOf(play.opening, play.turn.turnId, team)[0].pawn];
  return site ? space === site : STAR_SITES.includes(space);
}

/** Whether a rival still moves after this turn, for things that only a rival's turn can set off. */
export const rivalsMoveLater = (play: Play): boolean => {
  const { team } = currentMove(play);
  return !!nextMove(play.opening, play.totalRounds, play.turn.turnId, (m) => m.team !== team);
};
