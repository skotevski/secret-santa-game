/** Small helpers for a game's server.ts. Changing this file changes the fingerprint of every game that uses it. */

/** A whole number from 0 up to but not including `count`. */
export const drawBelow = (draw: () => number, count: number): number => Math.floor(draw() * count);

/** The sides with the highest score, each side counting its best player. 'none' if nobody scored above 0. */
export function highestWins(sides: readonly (readonly string[])[], scores: Record<string, number | null>): number[] | 'none' {
  const best = sides.map((side) => Math.max(0, ...side.map((player) => scores[player] ?? 0)));
  const top = Math.max(...best);
  return top > 0 ? best.flatMap((score, side) => (score === top ? [side] : [])) : 'none';
}
