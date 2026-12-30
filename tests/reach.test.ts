import { describe, expect, it } from 'vitest';
import { stepsFrom } from '../src/engine/foundation/reach';
import { afterPull, exitsFrom, initialBoard, leverAt, SPACES, STOPS, type BoardState, type SpaceId } from '../src/shared/board';

/** Everything that following every step finds. */
function reach(from: BoardState, start: SpaceId, steps: number) {
  const found = { passes: new Set<string>(), ends: new Set<string>(), levers: new Set<string>(), shops: new Set<string>() };
  const seen = new Set<string>();
  const walk = (board: BoardState, at: SpaceId, left: number): void => {
    const key = JSON.stringify([board, at, left]);
    if (!left || seen.has(key)) return;
    seen.add(key);
    for (const { to, shop, lever, boards } of stepsFrom(board, at, 0)) {
      if (shop) found.shops.add(shop);
      if (lever) found.levers.add(lever);
      (left > 1 ? found.passes : found.ends).add(to);
      for (const next of boards) walk(next, to, left - 1);
    }
  };
  walk(from, start, steps);
  return found;
}

describe('what a walk can still reach', () => {
  it('is exactly what walking around at random finds', () => {
    let x = 7;
    const random = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
    const boards: BoardState[] = [0, 1, 2, 3].flatMap((quarter) => [false, true].map((bridgeReversed) => ({ ...initialBoard(), quarter, bridgeReversed })));
    for (const start of SPACES)
      for (const steps of [1, 4, 8]) {
        const board = { ...boards[random(8)], locked: random(3) ? [] : (['platform'] as const).slice() };
        const found = { passes: new Set<string>(), ends: new Set<string>(), levers: new Set<string>(), shops: new Set<string>() };
        for (let i = 0; i < 4000; i++) {
          let now: BoardState = board;
          let at = start;
          for (let left = steps; left > 0; left--) {
            const exits = exitsFrom(now, at);
            const to = exits[random(exits.length)];
            const shop = STOPS.find((s) => s.id !== 'casino' && s.from === at && s.to === to);
            if (shop) found.shops.add(shop.id);
            at = to;
            (left > 1 ? found.passes : found.ends).add(at);
            const lever = leverAt(at);
            if (!lever || now.locked.includes(lever)) continue;
            found.levers.add(lever);
            if (random(2)) now = afterPull(now, lever);
          }
        }
        expect(reach(board, start, steps), `${start}, ${steps} steps`).toEqual(found);
      }
  });
});
