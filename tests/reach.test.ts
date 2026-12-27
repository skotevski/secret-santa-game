import { describe, expect, it } from 'vitest';
import { reach } from '../src/engine/foundation/reach';
import { afterPull, exitsFrom, initialBoard, leverAt, SPACES, STOPS, type BoardState } from '../src/shared/board';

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

  it('is nothing without steps', () => {
    expect(reach(initialBoard(), 'p21', 0)).toEqual({ passes: new Set(), ends: new Set(), levers: new Set(), shops: new Set() });
  });
});
