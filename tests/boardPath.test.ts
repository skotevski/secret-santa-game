import { describe, expect, it } from 'vitest';
import { SPACE_R, VIEW_H, VIEW_W, hopPath, spacePoints, trailPathD } from '../src/client/board/path';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('board layout', () => {
  for (const n of [12, 16]) {
    it(`places ${n} spaces evenly inside the view, none overlapping`, () => {
      const pts = spacePoints(n);
      expect(pts).toHaveLength(n);
      for (const p of pts) {
        expect(p.x).toBeGreaterThan(SPACE_R);
        expect(p.x).toBeLessThan(VIEW_W - SPACE_R);
        expect(p.y).toBeGreaterThan(SPACE_R);
        expect(p.y).toBeLessThan(VIEW_H - SPACE_R);
      }
      const gaps = pts.map((p, i) => dist(p, pts[(i + 1) % n]));
      expect(Math.min(...gaps)).toBeGreaterThan(2 * SPACE_R);
      expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.25);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(dist(pts[i], pts[j])).toBeGreaterThan(2 * SPACE_R);
    });
  }

  it('starts space 0 at the first trail point and draws a closed trail', () => {
    expect(spacePoints(12)[0]).toEqual({ x: 800, y: 700 });
    expect(trailPathD()).toMatch(/^M 800 700 C .* Z$/);
  });
});

describe('hopPath', () => {
  it('lists every space visited, ending at the destination', () => {
    expect(hopPath(2, 5, 12, 6)).toEqual([3, 4, 5]);
  });

  it('wraps around the loop', () => {
    expect(hopPath(10, 1, 12, 6)).toEqual([11, 0, 1]);
  });

  it('snaps instead of animating for no move, backward moves or jumps longer than a roll', () => {
    expect(hopPath(4, 4, 12, 6)).toBeNull();
    expect(hopPath(5, 4, 12, 6)).toBeNull();
    expect(hopPath(0, 7, 12, 6)).toBeNull();
  });
});
