/** Position of every named random sequence. Plain data, so a checkpoint resumes each one exactly. */
export type StreamState = Record<string, { value: number; draws: number }>;

/**
 * One independent sequence per system (Q335), using the generator the Round 39 studies used. Drawing a
 * star never shifts the dice. `initial` only matters on the first draw. Returns numbers in [0, 1).
 */
export function stream(state: StreamState, name: string, initial: number): () => number {
  const s = (state[name] ??= { value: initial >>> 0, draws: 0 });
  return () => {
    s.value = (Math.imul(1664525, s.value) + 1013904223) >>> 0;
    s.draws++;
    return s.value / 4294967296;
  };
}
