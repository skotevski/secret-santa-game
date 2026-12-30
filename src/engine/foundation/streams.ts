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

/**
 * A sequence of its own for each name. `stream` alone starts wherever `initial` says and ignores the name, so everything
 * that tells two sequences apart has to be mixed into it.
 */
export function namedStream(state: StreamState, name: string, seed: number, content = name): () => number {
  let x = 2166136261;
  for (const c of `${seed}/${content}`) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return stream(state, name, x ^ (x >>> 16));
}
