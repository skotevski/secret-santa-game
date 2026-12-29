import { CASINO_RULES } from '../../shared/casino';
import { DUEL_RULES, type StakeKind } from '../../shared/encounters';

/**
 * How a Duel is drawn up: its format, who can be challenged and what it can be for. Ported from `duel` in
 * docs/round-39/encounters.cjs, with the same numbers drawn in the same order; the tests compare the two. It knows
 * nothing about turns, bags or who decides.
 */

const pick = <T>(list: readonly T[], draw: () => number): T => list[Math.floor(draw() * list.length)];

/** Whether the next ordinary Duel is meant for two against two. Every pair of Duels has one of each, in either order. */
export function nextFormat(deck: boolean[], draw: () => number): boolean {
  if (!deck.length) deck.push(...(draw() < 0.5 ? [true, false] : [false, true]));
  return deck.pop()!;
}

export interface Standings {
  coins: readonly number[];
  stars: readonly number[];
}

/** Whether `a` is ahead of `b`, by stars and then by coins. */
export const isAhead = ({ coins, stars }: Standings, a: number, b: number): boolean => stars[a] > stars[b] || (stars[a] === stars[b] && coins[a] > coins[b]);

export interface Challenge {
  team: number;
  /** Two against two. Otherwise `seat` plays for the team. */
  paired: boolean;
  seat: number | null;
}

/**
 * Up to three different rivals. A team below 5 coins is left alone unless nobody is ahead of it. If that leaves
 * nobody, the richest rival is the only one, and `safe` says that the Duel can't be for coins.
 */
export function shortlist(at: Standings, members: readonly (readonly number[])[], team: number, teamDraw: boolean, draw: () => number): { rivals: Challenge[]; safe: boolean } {
  const others = members.flatMap((_, i) => (i === team ? [] : [i]));
  const leads = (t: number) => !members.some((_, i) => isAhead(at, i, t));
  const left = others.filter((t) => at.coins[t] >= DUEL_RULES.safeCoins || leads(t));
  const safe = !left.length;
  if (safe) left.push(others.reduce((best, t) => (at.coins[t] > at.coins[best] ? t : best)));
  const rivals: Challenge[] = [];
  while (left.length && rivals.length < DUEL_RULES.shortlist) {
    // Whoever is ahead of the challenger is twice as likely.
    const rival = pick(left.flatMap((t) => (isAhead(at, t, team) ? [t, t] : [t])), draw);
    left.splice(left.indexOf(rival), 1);
    const paired = teamDraw && members[team].length > 1 && members[rival].length > 1;
    rivals.push({ team: rival, paired, seat: paired ? null : pick(members[rival], draw) });
  }
  return { rivals, safe };
}

/** What is on offer. `possible` holds the kinds that the rules allow now. */
export function stakeMenu({ safe, poorest, round, rounds, possible }: { safe: boolean; poorest: number; round: number; rounds: number; possible: readonly StakeKind[] }, draw: () => number): StakeKind[] {
  const menu: StakeKind[] = [];
  if (!safe && poorest > CASINO_RULES.debtFloor) menu.push('coins');
  if (possible.includes('item') && draw() < 0.65) menu.push('item');
  if (possible.includes('star') && draw() < 0.25) menu.push('star');
  if (!menu.length || (round > rounds / 3 && draw() < 0.15)) menu.push(pick(possible.filter((k) => k !== 'item' && k !== 'star'), draw));
  return menu;
}

/** From which round on these can be a stake at all. */
export const itemsAtStake = (round: number, rounds: number): boolean => round > rounds / 3;
export const starsAtStake = (round: number, rounds: number): boolean => round > (rounds * 2) / 3;

/** The coins a Duel starts at. `poorest` is the lower of the two wallets, and `price` the ordinary price of a star. */
export function coinStake(price: number, poorest: number, draw: () => number): number {
  if (poorest < DUEL_RULES.safeCoins) return Math.min(DUEL_RULES.poorStake, poorest - CASINO_RULES.debtFloor);
  return Math.min(poorest, Math.floor(price / 2), Math.max(1, Math.round(price * (0.2 + 0.1 * draw()))));
}

/** The most it can be raised to. Both sides must really have it. */
export const raiseLimit = (price: number, poorest: number): number => Math.min(price, poorest);
