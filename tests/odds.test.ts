import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { DIFFICULTY, difficultyOf, evidenceOf, ODDS, quoteFor, ratingOf, type GameResult } from '../src/engine/foundation/odds';
import { simulatedSkill } from '../src/engine/simulatedContests';
import { BET_RULES, betsFor, LUCK, returnOf, SKILLS, unitFor } from '../src/shared/betting';
import type { Contest } from '../src/shared/encounters';

// The frozen Round 39 study. Only tests load it; the game never does.
const require = createRequire(import.meta.url);
const { Form, offers } = require('../docs/round-39/trial.cjs');
const { light, candidate } = require('../docs/round-39/seventh.cjs');

/** A contest with only what the odds look at. */
const contest = (type: Contest['type'], sides: string[][], { hard = false, skill = 0, won = null as boolean | null, round = 1 } = {}): Contest => ({
  id: 1, type, turn: 1, round, format: 'individual', hard, skill, won, stake: null, raise: null, prize: null, simulated: true, settled: null,
  sides: sides.map((players, team) => ({ team, players })),
});
const game = (sides: string[][], won: number | number[], skill = 0, round = 1): GameResult => ({ sides, won: [won].flat(), skill, round });
const times = <T,>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));

describe('the payout rates (Q366 B)', () => {
  it('start from the difficulty alone', () => {
    const start = (type: Contest['type'], hard = false) => quoteFor(contest(type, type === 'solo' ? [['a']] : [['a'], ['b']], { hard }), 0, []);
    expect(DIFFICULTY).toEqual({ duel: 0.5, solo: 0.6, hardSolo: 0.35 });
    expect(start('duel')).toEqual({ chance: 0.5, rates: [2, 2], moved: false });
    expect(start('starChallenge')).toEqual({ chance: 0.5, rates: [2, 2], moved: false });
    expect(start('solo').rates.map((x) => x.toFixed(4))).toEqual(['1.6667', '2.5000']);
    expect(start('solo', true).rates.map((x) => x.toFixed(4))).toEqual(['2.8571', '1.5385']);
    expect(start('solo').moved || start('solo', true).moved).toBe(false);
  });

  it('stakes follow the star price, and whole coins are rounded once per bet', () => {
    expect([15, 17, 24, 25, 35, 61].map(unitFor)).toEqual([2, 2, 2, 3, 4, 6]);
    expect(betsFor(2, 100)).toEqual([2, 4, 6]);
    // With less than a step left, a player can still bet all of it.
    expect([5, 3, 2, 1, 0, -4].map((coins) => betsFor(2, coins))).toEqual([[2, 4, 5], [2, 3], [2], [1], [], []]);
    const { rates } = quoteFor(contest('solo', [['a']]), 0, []);
    expect([2, 4, 6].map((n) => [returnOf({ rates }, 0, n), returnOf({ rates }, 1, n)])).toEqual([[3, 5], [7, 10], [10, 15]]);
    const hard = quoteFor(contest('solo', [['a']], { hard: true }), 0, []);
    expect([2, 4, 6].map((n) => [returnOf(hard, 0, n), returnOf(hard, 1, n)])).toEqual([[6, 3], [11, 6], [17, 9]]);
  });

  it('the worked example: six wins against six losses', () => {
    const past = evidenceOf([], times(6, () => game([['a'], ['b']], 0)));
    // Six results, each half a win better than expected, over 6 + 8.
    expect(ratingOf(past, 'a', 0)).toBeCloseTo(Math.exp(0.2 * (1.5 + 2) * (3 / 14)), 12);
    expect(ratingOf(past, 'a', 0)).toBeCloseTo(1.1618, 4);
    expect(ratingOf(past, 'b', 0)).toBeCloseTo(0.8607, 4);
    const quote = quoteFor(contest('duel', [['a'], ['b']]), 0, past);
    expect(quote.chance).toBeCloseTo(0.5744, 4);
    expect(quote.rates.map((x) => x.toFixed(2))).toEqual(['1.74', '2.35']);
    expect([returnOf(quote, 0, 6), returnOf(quote, 1, 6)]).toEqual([10, 14]);
    expect(quote.moved).toBe(true);
  });

  it('two results of a player’s own count, and one doesn’t', () => {
    const after = (n: number) => quoteFor(contest('duel', [['a'], ['c']]), 0, evidenceOf([], times(n, () => game([['a'], ['b']], 0))));
    expect(after(1)).toEqual({ chance: 0.5, rates: [2, 2], moved: false });
    expect(after(2).moved).toBe(true);
    // Results in another skill say nothing until there are two in this one, and count a little after that.
    const mixed = (own: number) => ratingOf(evidenceOf([], [...times(5, () => game([['a'], ['b']], 0, 1)), ...times(own, () => game([['a'], ['b']], 0, 0))]), 'a', 0);
    expect(mixed(1)).toBe(1);
    expect(mixed(2)).toBeGreaterThan(ratingOf(evidenceOf([], times(2, () => game([['a'], ['b']], 0, 0))), 'a', 0));
  });

  it('a result shared with a teammate counts for a third, so it takes six', () => {
    const shared = (n: number) => ratingOf(evidenceOf([], times(n, () => game([['a', 'x'], ['b', 'y']], 0))), 'a', 0);
    expect([1, 5].map(shared)).toEqual([1, 1]);
    // Six thirds are two results, at half a win each.
    expect(shared(6)).toBeCloseTo(Math.exp(0.2 * 3.5 * (1 / 10)), 12);
    const contests = (n: number) => ratingOf(evidenceOf(times(n, () => contest('duel', [['a', 'x'], ['b', 'y']], { won: true })), []), 'a', 0);
    expect([contests(5), contests(6)]).toEqual([1, shared(6)]);
    // Someone alone against a pair earns a whole result in a Duel.
    expect(ratingOf(evidenceOf(times(2, () => contest('duel', [['a'], ['b', 'y']], { won: true })), []), 'a', 0)).toBeGreaterThan(1);
  });

  it('luck never counts, neither as a result nor in the rates', () => {
    const past = evidenceOf([], [...times(9, () => game([['a'], ['b']], 0, LUCK)), ...times(9, () => game([['a'], ['b']], 0, 1))]);
    expect(SKILLS[LUCK].name).toBe('Luck');
    expect(quoteFor(contest('duel', [['a'], ['b']]), LUCK, past)).toEqual({ chance: 0.5, rates: [2, 2], moved: false });
    expect(ratingOf(past, 'a', 1)).toBe(ratingOf(evidenceOf([], times(9, () => game([['a'], ['b']], 0, 1))), 'a', 1));
  });

  it('nothing pays more than three times the stake', () => {
    const past = evidenceOf([], [...times(60, () => game([['a'], ['b']], 1, 0))]);
    const { chance, rates } = quoteFor(contest('solo', [['a']], { hard: true }), 0, past);
    expect(1 / chance).toBeGreaterThan(3);
    expect(rates[0]).toBe(BET_RULES.mostTimes);
    expect(returnOf({ rates }, 0, 6)).toBe(18);
  });

  it('a contest that hasn’t been played is no evidence', () => {
    expect(evidenceOf([contest('duel', [['a'], ['b']]), { ...contest('duel', [['a'], ['b']], { won: true }), skill: null }], [])).toEqual([]);
  });

  it('shares one win between the sides that tie (Q402 A)', () => {
    const four = [['a'], ['b'], ['c'], ['d']];
    const scores = (sides: string[][], won: number[]) => evidenceOf([], [game(sides, won)]).map((e) => e.score);
    expect(scores(four, [0])).toEqual([0.75, -0.25, -0.25, -0.25]);
    expect(scores(four, [0, 1])).toEqual([0.25, 0.25, -0.25, -0.25]);
    expect(scores(four, [0, 1, 2, 3])).toEqual([0, 0, 0, 0]);
    for (let n = 2; n <= 10; n++)
      for (let k = 1; k <= n; k++) {
        const all = scores(times(n, (i) => [`p${i}`]), times(k, (i) => i));
        expect(all.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 12);
        expect(all[0]).toBeCloseTo(1 / k - 1 / n, 12);
      }
  });

  it('counts a tie as played, and a tie moves the odds less than a win of one’s own', () => {
    const four = [['a'], ['b'], ['c'], ['d']];
    const after = (won: number[], n = 6) => ratingOf(evidenceOf([], times(n, () => game(four, won))), 'a', 0);
    expect(after([0])).toBeGreaterThan(after([0, 1]));
    expect(after([0, 1])).toBeGreaterThan(1);
    expect(after([0, 1, 2, 3])).toBe(1);
    expect(after([1, 2])).toBeLessThan(1);
    // Four ties and two wins: with the ties left out it would look like two wins out of two.
    const wins = times(2, () => game(four, 0));
    expect(ratingOf(evidenceOf([], [...wins, ...times(4, () => game(four, [0, 1, 2, 3]))]), 'a', 0)).toBeLessThan(ratingOf(evidenceOf([], wins), 'a', 0));
    expect(after([0, 1], 1)).toBe(1);
  });

  it('weighs a tie between teams like any shared game, and never counts Luck', () => {
    const teams = [['a', 'x'], ['b', 'y'], ['c', 'z']];
    const tie = (n: number, skill = 0) => ratingOf(evidenceOf([], times(n, () => game(teams, [0, 1], skill))), 'a', skill);
    expect(tie(5)).toBe(1);
    expect(tie(6)).toBeGreaterThan(1);
    expect(tie(9, LUCK)).toBe(1);
  });

  it('agrees with the approved study in 3,000 made-up histories', () => {
    expect(candidate.refine).toEqual(light);
    expect(light).toEqual({ team: ODDS.shared, minimum: ODDS.minimum, strength: ODDS.strength });
    let x = 7;
    const int = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
    const met = { moved: 0, capped: 0, still: 0 };
    const people = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const some = (n: number) => people.map((p) => ({ p, at: int(1000) })).sort((a, b) => a.at - b.at).slice(0, n).map(({ p }) => p);
    for (let i = 0; i < 3000; i++) {
      const form = new Form({ refine: light });
      const contests: Contest[] = [];
      const games: GameResult[] = [];
      // Some histories are one-sided, so the odds get far enough to meet the cap.
      const luckyA = !int(3);
      const played = (list: string[]) => (luckyA ? ['a', ...list.filter((p) => p !== 'a')].slice(0, list.length) : list);
      for (let n = (luckyA ? 20 : 0) + int(40); n > 0; n--) {
        const skill = luckyA ? int(2) : int(5);
        if (int(2)) {
          const size = 1 + int(2);
          const picked = played(some(4 * size > 7 ? 7 : 4 * size));
          const sides = times(size > 1 ? 2 + int(2) : 2 + int(3), (k) => picked.slice(k * size, (k + 1) * size));
          const won = luckyA && sides.some((s) => s.includes('a')) ? sides.findIndex((s) => !s.includes('a')) : int(sides.length);
          games.push(game(sides, won, skill));
          form.observe(sides.flat(), sides[won], skill, 1 / sides.length, size > 1);
        } else {
          const type = (['solo', 'duel', 'starChallenge'] as const)[int(3)];
          const hard = type === 'solo' && !!int(2);
          const picked = played(some(4));
          const sides = type === 'solo' ? [picked.slice(0, 1)] : [picked.slice(0, 1 + int(2)), picked.slice(2, 3 + int(2))];
          const won = luckyA && sides[0].includes('a') ? false : !!int(2);
          contests.push(contest(type, sides, { hard, skill, won }));
          form.close({ lineups: sides, category: skill, prior: difficultyOf({ type, hard }) }, won);
        }
      }
      const type = (['solo', 'duel'] as const)[int(2)];
      const hard = type === 'solo' && !!int(2);
      const others = some(4).filter((p) => p !== 'a');
      const sides = type === 'solo' ? [['a']] : [['a'], others.slice(0, 1 + int(2))];
      const skill = int(5);
      const quote = quoteFor(contest(type, sides, { hard }), skill, evidenceOf(contests, games));
      const { forecast } = form.preview(sides, skill, difficultyOf({ type, hard }), 2);
      const [first, second] = offers('performance', [1, 1], forecast);
      expect(quote.chance).toBeCloseTo(forecast, 12);
      expect(quote.rates[0]).toBeCloseTo(first, 12);
      expect(quote.rates[1]).toBeCloseTo(second, 12);
      met[quote.rates.includes(3) ? 'capped' : quote.moved ? 'moved' : 'still']++;
    }
    expect(Math.min(...Object.values(met)), JSON.stringify(met)).toBeGreaterThan(30);
  });

  it('gives every kind of contest its own place in the row of skills, as the study did', () => {
    expect((['starChallenge', 'duel', 'solo'] as const).map((type) => times(5, (i) => simulatedSkill(type, i + 1)))).toEqual([[2, 3, 4, 0, 1], [3, 4, 0, 1, 2], [4, 0, 1, 2, 3]]);
  });
});
