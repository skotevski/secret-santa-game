export interface Rng {
  /** Integer in [min, max], inclusive. */
  int(min: number, max: number): number;
}

export const mathRng: Rng = {
  int: (min, max) => min + Math.floor(Math.random() * (max - min + 1)),
};

/** Deterministic RNG (mulberry32) for tests and reproducible playtests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { int: (min, max) => min + Math.floor(next() * (max - min + 1)) };
}

/**
 * Returns the given values in order, then keeps returning the last of the initial values.
 * `push` appends to the queue; `next` makes values come out before anything already queued.
 */
export function scriptedRng(values: number[]): Rng & { push(...v: number[]): void; next(...v: number[]): void } {
  const queue = [...values];
  const fallback = values[values.length - 1] ?? 1;
  return {
    int(min, max) {
      const v = queue.length ? queue.shift()! : fallback;
      if (v < min || v > max) throw new Error(`scripted value ${v} outside [${min}, ${max}]`);
      return v;
    },
    push: (...v) => queue.push(...v),
    next: (...v) => queue.unshift(...v),
  };
}
