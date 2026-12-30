import type { Format, Outcome } from './contract';

/** What a match and the kit's tests both hold a game to. */

/** How many people each format can have. */
export const FORMAT_SIZES: Record<Format, [min: number, max: number]> = { individual: [3, 10], team: [3, 10], alliance: [3, 10], asymmetric: [3, 10], onePerTeam: [2, 5] };

export class GameProblem extends Error {}
export function must(ok: unknown, problem: string): asserts ok {
  if (!ok) throw new GameProblem(problem);
}

/** True if nothing is lost when it is saved and read again. */
export function isPlain(value: unknown): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return false;
  if (Array.isArray(value)) return Object.keys(value).length === value.length && value.every(isPlain);
  // Looks at the shape and not at the class itself, because a card is read in a context of its own.
  const parent = Object.getPrototypeOf(value);
  return (parent === null || Object.getPrototypeOf(parent) === null) && Object.getOwnPropertySymbols(value).length === 0 && Object.values(value).every(isPlain);
}

/** A game that breaks this can't pay anybody. */
export function checkOutcome(outcome: Outcome, sides: readonly string[][]): void {
  const players = sides.flat();
  must(isPlain(outcome) || isPlain({ ...outcome, stats: outcome?.stats ?? null }), 'the outcome must be plain data');
  const { winners, scores, stats = {} } = outcome;
  must(scores && JSON.stringify(Object.keys(scores).sort()) === JSON.stringify([...players].sort()), 'the outcome needs one score for each player, and null for someone who didn’t take part');
  for (const p of players) must(scores[p] === null || typeof scores[p] === 'number', `the score of ${p} must be a number or null`);
  for (const [p, values] of Object.entries(stats)) must(players.includes(p) && Object.values(values).every((v) => typeof v === 'number'), 'statistics are numbers, by player');
  if (winners === 'none') return;
  must(Array.isArray(winners) && winners.length > 0, "winners is empty. Say 'none' if nobody won");
  must(new Set(winners).size === winners.length && winners.every((w) => Number.isInteger(w) && w >= 0 && w < sides.length), 'winners must be places in `sides`, each once');
  must(winners.every((w) => sides[w].some((p) => scores[p] !== null)), 'a side won although none of its players took part');
}
