/**
 * The Boss, the Trickster and Chance can upset anything, and the wheels and Events can move pawns and coins. With `on`,
 * the late-game rules are asked what they say when none of those is near, which is what the older tests are about.
 *
 * `vi.mock('../src/engine/upsets', async (real) => quietly(quiet, await real()))`
 */
export function quietly(quiet: { on: boolean }, real: typeof import('../src/engine/upsets')): typeof import('../src/engine/upsets') {
  const unless = <A extends unknown[], T>(ask: (...args: A) => T, calm: T) => (...args: A): T => (quiet.on ? calm : ask(...args));
  return {
    ...real,
    isUpset: unless(real.isUpset, false),
    toUpset: unless(real.toUpset, Infinity),
    isLucky: unless(real.isLucky, false),
    isUnlucky: unless(real.isUnlucky, false),
    eventAt: unless(real.eventAt, null),
    toLucky: unless(real.toLucky, Infinity),
    toStretch: unless(real.toStretch, Infinity),
    toUnlucky: unless(real.toUnlucky, Infinity),
    toEvent: unless(real.toEvent, Infinity),
  };
}
