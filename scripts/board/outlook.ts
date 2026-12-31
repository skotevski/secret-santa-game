import { afterPull, chargesOn, distancesTo, exitsFrom, kindNow, leverAt, STAR_SITES, stopsNow, type BoardState, type LeverId, type SpaceId } from '../../src/shared/board';
import { AUCTION_RULES } from '../../src/shared/boss';
import { DUEL_RULES } from '../../src/shared/encounters';
import { ITEM, ITEM_RULES, type ItemId } from '../../src/shared/items';
import { MATCH_RULES, type MatchPrivateState, type MatchPublicState } from '../../src/shared/match';
import type { TurnEvent } from '../../src/shared/turnEvents';
import type { PlayerId } from '../../src/shared/types';

/**
 * How good a position looks to a computer player, in coins. Everything here comes from what every phone in the room is
 * shown: arrows, distances, prices, coins and turn order. It never rolls, draws or looks anything up in the match.
 *
 * It is a rough guess on purpose. It has to tell a good move from a bad one, not find the best.
 */

/** The public part, without what only a test is told: which rounds the tested game comes in, for example. */
export type Seen = Omit<MatchPublicState, 'playtest' | 'scenario' | 'log'>;

/** Everything a decision may go by. */
export interface View {
  s: Seen;
  me: MatchPrivateState;
  /** The match's clock. */
  now: number;
  /** Players that aren't the computer's, as the names on the TV say. */
  people: ReadonlySet<PlayerId>;
  /** What this seat already did and shouldn't start again, such as passing one item on in one turn. */
  done: ReadonlySet<string>;
  /** This seat's own random number from 0 to 1. The same label gives the same number, however often it asks. */
  chance: (label: string) => number;
}

/** The part of a position that a move can change. */
export interface World {
  s: Seen;
  board: BoardState;
  pawns: SpaceId[];
  coins: number[];
  /** Null once it has been bought and nobody knows where the next one is. */
  star: SpaceId | null;
}

export const worldOf = (s: Seen): World => ({ s, board: s.board!, pawns: s.teams.flatMap((t) => t.pawns.map((p) => p.space)), coins: s.teams.map((t) => t.coins), star: s.star!.site });
export const teamOfPawn = (pawn: number) => pawn >> 1;
export const otherPawn = (pawn: number) => pawn ^ 1;
const pawnOf = ({ teams }: Seen, pawn: number) => teams[teamOfPawn(pawn)].pawns[pawn & 1];

/** An average roll. */
const PACE = 3.5;
/** What a team usually earns in a round, between spaces and games. */
const INCOME = 1.5;
/** What waiting one round for something takes off it. */
const PATIENCE = 0.94;

// ---------- whose turn comes when ----------

/** The moves this pawn still has after the current turn, and how many rounds away the first is. */
export function movesOf(s: Seen, pawn: number): { left: number; wait: number } {
  const team = teamOfPawn(pawn);
  const { pawnOrder } = s.teams[team];
  const later = s.order.indexOf(team) > s.order.indexOf(s.turn?.team ?? -1);
  let first = s.round + (later ? 0 : 1);
  if (pawnOrder.length && pawnOrder[(first - 1) % 2] !== pawn) first++;
  return { left: Math.max(0, Math.floor((s.totalRounds - first) / 2) + 1), wait: Math.max(0, first - s.round) };
}
export const roundsLeft = (s: Seen) => s.totalRounds - s.round;

// ---------- what things are worth ----------

/** Stars decide the match, so one is worth more than it costs. Towards the end coins can't be turned into anything else. */
export const starWorth = (s: Seen) => s.star!.ordinary * (roundsLeft(s) <= 3 ? 4 : 2.2);

/** Coins up to the price of a star count in full. More than that a little less, and more than two stars cost much less. */
export function purse({ star }: Seen, coins: number): number {
  const { price } = star!;
  return Math.min(coins, price) + 0.7 * Math.min(price, Math.max(0, coins - price)) + 0.4 * Math.max(0, coins - 2 * price);
}

/** What this pawn can still make of the star that is for sale. `extra` are steps further away than it really is. */
export function starInReach(w: World, pawn: number, extra = 0): number {
  const { s } = w;
  const { left, wait } = movesOf(s, pawn);
  if (!left) return 0;
  const gain = Math.max(0, starWorth(s) - s.star!.price);
  // Nobody knows where the next one is, so it is some way off for everyone.
  const steps = w.star === null ? 14 : distancesTo(w.board, w.star)[w.pawns[pawn]];
  if (steps === undefined) return 0;
  // Someone who stands on it already has to come round again.
  const distance = (steps || 30) + extra;
  const next = pawnOf(s, pawn);
  const first = next.tripwire || next.slowed ? 2 : Math.max(1, PACE + next.bonus);
  const moves = Math.max(1, 1 + (distance - first) / PACE);
  if (moves > left + 0.5) return 0;
  const rounds = wait + 2 * (moves - 1);
  const cash = Math.max(0, w.coins[teamOfPawn(pawn)] + INCOME * rounds);
  return gain * Math.min(1, cash / s.star!.price) ** 3 * PATIENCE ** rounds;
}

/** What a team has and can hope for. */
export function outlook(w: World, team: number): number {
  const reach = [2 * team, 2 * team + 1].map((pawn) => starInReach(w, pawn));
  return purse(w.s, w.coins[team]) + Math.max(...reach) + 0.3 * Math.min(...reach);
}

const standing = (s: Seen, team: number) => s.teams[team].stars * 1000 + s.teams[team].coins;
/** Teams in front of this one count more: what they lose is worth something. */
export function rivalWeight(s: Seen, me: number, rival: number): number {
  if (s.teams.length === 2) return 0.7;
  return s.teams.every((_, t) => t === me || standing(s, t) <= standing(s, rival)) ? 0.4 : 0.15;
}
/** How many stars the best rival is ahead. Below zero, this team leads. */
export const starsBehind = (s: Seen, me: number) => Math.max(...s.teams.filter((_, t) => t !== me).map((t) => t.stars)) - s.teams[me].stars;
/** Behind, and running out of time to catch up in the ordinary way. */
export const mustGamble = (s: Seen, me: number) => starsBehind(s, me) >= 2 || (starsBehind(s, me) >= 1 && roundsLeft(s) <= Math.max(3, s.totalRounds * 0.3));

/** This team's outlook against everyone else's. */
export const score = (w: World, me: number) => outlook(w, me) - w.s.teams.reduce((sum, _, t) => (t === me ? sum : sum + rivalWeight(w.s, me, t) * outlook(w, t)), 0);

/** The same with this many more coins. */
export const withCoins = (w: World, team: number, more: number): World => ({ ...w, coins: w.coins.map((c, t) => (t === team ? c + more : c)) });
/** What a chance to win `gain` and otherwise lose `loss` does for the team. It is worth it when a win would pay for a star in reach. */
export const gamble = (w: World, team: number, chance: number, gain: number, loss: number) => chance * outlook(withCoins(w, team, gain), team) + (1 - chance) * outlook(withCoins(w, team, -loss), team) - outlook(w, team);

// ---------- a walk ----------

export interface Mover {
  pawn: number;
  /** Items that work by themselves where it lands. */
  payday?: boolean;
  boots?: boolean;
  /** A rival picks its next road. */
  misled?: boolean;
}

/** What landing on a space is worth, apart from coins that are certain. */
const LANDING: Partial<Record<ReturnType<typeof kindNow>, number>> = { lucky: 5, unlucky: -4.5, item: 5, event: 1.5, solo: 5, boss: -6, trickster: -1 };

/** What the pawn's team can expect if it walks on from here with this many steps, taking the best road at every fork. */
export function walk(w: World, mover: Mover, steps: number): number {
  const { s, board } = w;
  const { pawn } = mover;
  const team = teamOfPawn(pawn);
  const at = w.pawns[pawn];
  if (steps <= 0) return landed(w, mover, team, at);
  const exits = exitsFrom(board, at);
  if (!exits.length) return outlook(w, team);
  const roads = exits.map((to) => takeRoad(w, mover, to, steps, exits.length > 1));
  return mover.misled && exits.length > 1 ? Math.min(...roads) : Math.max(...roads);
}

/** The same if it takes this road first. */
export function takeRoad(w: World, mover: Mover, to: SpaceId, steps: number, fork: boolean): number {
  const { s, board } = w;
  const team = teamOfPawn(mover.pawn);
  const from = w.pawns[mover.pawn];
  let extra = 0;
  let next: World = { ...w, pawns: w.pawns.map((p, i) => (i === mover.pawn ? to : p)) };
  const paid = chargesOn(board, [from, to], team).reduce((sum, c) => sum + c.coins, 0);
  if (paid) next = withCoins(next, team, -Math.min(paid, Math.max(0, w.coins[team])));
  const stop = stopsNow(board).find((x) => x.from === from && x.to === to);
  if (stop) extra += stop.id === 'casino' ? casinoWorth(w, team) : w.coins[team] >= 5 && movesOf(s, mover.pawn).left > 0 ? 1.5 : 0;
  if (to === w.star && w.coins[team] >= s.star!.price && starWorth(s) > s.star!.price) {
    extra += starWorth(s);
    next = { ...withCoins(next, team, -s.star!.price), star: s.star!.next };
  }
  const lever = leverAt(to);
  if (lever && !board.locked.includes(lever)) extra += 0.5;
  return extra + walk(next, fork ? { ...mover, misled: false } : mover, steps - 1);
}

/** Going in means one wager at least. That usually costs a little, unless winning it would pay for a star. */
export function casinoWorth(w: World, team: number): number {
  const coins = w.coins[team];
  const stake = coins > 0 ? Math.min(coins, 5) : 1;
  return Math.max(-3, gamble(w, team, 0.46, stake, stake)) + (coins < 0 ? 0.5 : -0.5);
}

function landed(w: World, { payday, boots }: Mover, team: number, at: SpaceId): number {
  const kind = kindNow(w.board, at);
  const times = w.s.doubled ? 2 : 1;
  if (kind === 'blue') return outlook(withCoins(w, team, MATCH_RULES.blueCoins * times + (payday ? ITEM_RULES.paydayCoins : 0)), team);
  if (kind === 'red') return outlook(withCoins(w, team, boots ? 0 : -Math.min(MATCH_RULES.redCoins * times, Math.max(0, w.coins[team]))), team);
  return outlook(w, team) + (LANDING[kind] ?? 0);
}

// ---------- rolls ----------

export interface Dice {
  face: number;
  bonus: number;
  /** A Tripwire or a Boss Auction caps it. */
  capped: boolean;
  /** Some of it goes to another pawn. */
  drained: boolean;
}

export function stepsFor({ face, bonus, capped, drained }: Dice): number {
  const steps = Math.max(1, Math.min(capped ? AUCTION_RULES.cap : Infinity, face + bonus));
  return steps - (drained ? Math.min(DUEL_RULES.diceSteps, steps - 1) : 0);
}

/** The roll that is on the table, or null before there is one. */
export function rollNow({ turn }: Seen): Dice | null {
  const last = turn?.events.filter((e): e is Extract<TurnEvent, { type: 'roll' }> => e.type === 'roll').at(-1);
  return last && turn!.roll !== null ? { face: last.face, bonus: last.bonus, capped: last.capped || !!last.slowed, drained: !!last.taken } : null;
}

const FACES = [1, 2, 3, 4, 5, 6];
export const average = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** What a pawn's team can expect from its next move, over everything the die could show. */
export function nextMove(w: World, pawn: number, change: { bonus?: number; tripwire?: boolean; misled?: boolean } = {}): number {
  const p = pawnOf(w.s, pawn);
  const tripwire = p.tripwire || !!change.tripwire;
  const mover = { pawn, misled: change.misled ?? p.detour !== null };
  return average((tripwire ? [1, 2, 3] : FACES).map((face) => walk(w, mover, stepsFor({ face, bonus: p.bonus + (change.bonus ?? 0), capped: tripwire || p.slowed, drained: p.drain !== null }))));
}

// ---------- levers and the star ----------

/** What pulling it does for this team against the others. `walking` is its own pawn that still has steps to go. */
export function pullGain(w: World, me: number, lever: LeverId, walking?: { mover: Mover; steps: number }): number {
  const after = { ...w, board: afterPull(w.board, lever) };
  const own = (x: World) => (walking ? walk(x, walking.mover, walking.steps) : outlook(x, me));
  const rivals = (x: World) => outlook(x, me) - score(x, me);
  return own(after) - own(w) - (rivals(after) - rivals(w));
}

/** The places a Star Signal can send the star to: far away, whichever way one walks. */
export const farSites = ({ board, star, s }: World) => STAR_SITES.filter((x) => star !== null && x !== star && x !== s.star!.next && Math.min(distancesTo(board, x)[star] ?? 0, distancesTo(board, star)[x] ?? 0) >= ITEM_RULES.signalSteps);

/** Spaces exactly this many steps behind another. */
export function behind(board: BoardState, space: SpaceId, steps: number, all: readonly SpaceId[]): SpaceId[] {
  let now = [space];
  for (let i = 0; i < steps; i++) now = all.filter((x) => exitsFrom(board, x).some((to) => now.includes(to)));
  return now;
}

// ---------- items ----------

/** What each item is worth to a team that has a use for it, on an ordinary day. */
const WORTH: Record<ItemId, number> = {
  [ITEM.stride]: 5, [ITEM.secondChance]: 4.5, [ITEM.shield]: 4.5, [ITEM.brakes]: 2.5, [ITEM.doubleDice]: 8.5, [ITEM.paceSetter]: 7, [ITEM.relayBaton]: 8.5, [ITEM.perfectSix]: 11,
  [ITEM.deadWeight]: 4, [ITEM.heist]: 14, [ITEM.detour]: 6, [ITEM.tripwire]: 8, [ITEM.bagSnatch]: 10, [ITEM.rainBoots]: 4, [ITEM.loyaltyCard]: 4, [ITEM.safetyNet]: 2.5, [ITEM.payday]: 7.5,
  [ITEM.remoteLever]: 9, [ITEM.starCompass]: 5, [ITEM.portal]: 9, [ITEM.loadedDice]: 14, [ITEM.counterfeit]: 10, [ITEM.reverseGear]: 3, [ITEM.sabotage]: 6, [ITEM.insurance]: 11, [ITEM.timeCapsule]: 9,
  [ITEM.switcheroo]: 14, [ITEM.gust]: 7, [ITEM.starSignal]: 10, [ITEM.starChallenge]: 12,
};
const MOVES_PAWN: readonly ItemId[] = [ITEM.stride, ITEM.secondChance, ITEM.doubleDice, ITEM.paceSetter, ITEM.perfectSix, ITEM.loadedDice, ITEM.portal, ITEM.switcheroo];

/** What carrying this item is worth to a pawn, given what else is in its bag. */
export function itemWorth(s: Seen, id: ItemId, pawn: number, others: readonly ItemId[]): number {
  const team = teamOfPawn(pawn);
  const { left, wait } = movesOf(s, pawn);
  const { stars } = s.teams[team];
  // These two work for as long as there is something to protect.
  if (!left && id !== ITEM.insurance) return 0;
  let worth = WORTH[id];
  if (id === ITEM.insurance && !stars) worth = 1;
  if (id === ITEM.starChallenge) worth = !stars ? 0 : starsBehind(s, team) > 0 ? 16 : 5;
  if (id === ITEM.counterfeit) worth = Math.min(12, s.star!.price * 0.45);
  if (id === ITEM.timeCapsule && s.round + wait + ITEM_RULES.capsuleRounds > s.totalRounds) worth = 0;
  // The closer the star, the more a few steps matter.
  if (MOVES_PAWN.includes(id)) worth *= 0.75 + 0.6 * Math.min(1, starInReach(worldOf(s), pawn) / Math.max(1, starWorth(s) - s.star!.price));
  // With few turns left there may be no good moment, and only one can be used in each.
  worth *= Math.min(1, 0.55 + 0.15 * left);
  worth *= 1 - 0.12 * others.length;
  return others.includes(id) ? worth * 0.6 : worth;
}
