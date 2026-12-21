import { describe, expect, it } from 'vitest';
import { playOneMatch, summarize } from '../scripts/simulate-economy';

// Keeps `scripts/simulate-economy.ts` running against the real engine (it broke silently once: review E4).
describe('economy simulation script', () => {
  it('plays whole matches, roll-off and both minigames included, at even and odd player counts', () => {
    for (const players of [4, 7, 10]) {
      const stats = Array.from({ length: 5 }, (_, i) => playOneMatch(players, i + 1));
      for (const m of stats) {
        expect(m.teams).toHaveLength(Math.ceil(players / 2));
        expect(m.winners.length).toBeGreaterThan(0);
        expect(m.teams.map((t) => t.id)).toContain(m.firstTeam);
      }
      const s = summarize(stats);
      expect(s.matches).toBe(5);
      expect(s.starsPerMatch).toBeGreaterThanOrEqual(0);
    }
  });

  it('is deterministic for a seed', () => {
    expect(playOneMatch(6, 42)).toEqual(playOneMatch(6, 42));
  });
});
