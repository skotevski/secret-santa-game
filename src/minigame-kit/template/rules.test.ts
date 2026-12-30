import { describe, expect, it } from 'vitest';
import { secret } from '../secrets';
import rules, { type State } from './server';

const sides = [['ana'], ['ben'], ['cy'], ['dot']];
const start: State = { sides, prize: 2, picks: {}, gone: [] };
const after = (picks: Record<string, number>): State => ({ ...start, picks });

describe('starter', () => {
  it('lets several people win', () => {
    expect(rules.outcome(after({ ana: 2, ben: 2, cy: 1 }))).toMatchObject({ winners: [0, 1], scores: { ana: 1, ben: 1, cy: 0, dot: null } });
  });

  it('has no winner if nobody finds the prize', () => {
    expect(rules.outcome(after({ ana: 1, ben: 3, cy: 1, dot: 1 })).winners).toBe('none');
  });

  it('keeps the first pick', () => {
    expect(rules.input(after({ ana: 1 }), 'ana', { door: 2 })).toEqual({ refused: 'already_picked' });
  });
});

// Each line changes one hidden thing and says exactly who may notice.
secret('the prize', rules, sides.flat(), [
  { when: 'while people pick', state: after({ ana: 1 }), t: 3_000, change: (s) => ({ ...s, prize: 3 }), seenBy: [] },
  { when: 'once the result is up', state: after({ ana: 1, ben: 2, cy: 3, dot: 1 }), t: 9_000, over: true, change: (s) => ({ ...s, prize: 3 }), seenBy: ['result'] },
]);
secret("someone's pick", rules, sides.flat(), [
  { when: 'while others still pick', state: after({ ana: 1 }), t: 3_000, change: (s) => ({ ...s, picks: { ana: 3 } }), seenBy: ['ana'] },
]);
