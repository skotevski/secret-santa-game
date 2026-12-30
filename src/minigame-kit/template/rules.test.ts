import { describe, expect, it } from 'vitest';
import type { Bot } from '../contract';
import { secret } from '../secrets';
import { beatsWeak, strategy } from '../strategy';
import bot from './bots';
import card from './game';
import rules, { type State } from './server';
import { DOORS, type PhoneView, type TvView } from './shared';

const sides = [['ana'], ['ben'], ['cy'], ['dot']];
const start: State = { sides, prize: 2, step: 'pick', picks: {}, gone: [] };
const after = (picks: Record<string, number>): State => ({ ...start, picks });

describe('starter', () => {
  it('lets several people win', () => {
    expect(rules.outcome(after({ ana: 2, ben: 2, cy: 1 }))).toMatchObject({ winners: [0, 1], scores: { ana: 1, ben: 1, cy: 0, dot: null } });
  });

  it('has no winner if nobody finds the prize', () => {
    expect(rules.outcome(after({ ana: 1, ben: 3, cy: 1, dot: 1 })).winners).toBe('none');
  });

  it('waits until the TV has hidden the prize', () => {
    expect(rules.input({ ...start, step: 'show' }, 'ana', { door: 2 })).toEqual({ refused: 'not_open' });
  });

  it('keeps the first pick', () => {
    expect(rules.input(after({ ana: 1 }), 'ana', { door: 2 })).toEqual({ refused: 'already_picked' });
  });
});

// Each line changes one hidden thing and says exactly who may notice.
secret('the prize', rules, sides.flat(), [
  { when: 'before the TV shows it', state: { ...start, step: 'wait' }, t: 500, change: (s) => ({ ...s, prize: 3 }), seenBy: [] },
  { when: 'while the TV shows it', state: { ...start, step: 'show' }, t: 1_500, change: (s) => ({ ...s, prize: 3 }), seenBy: ['tv'] },
  { when: 'while people pick', state: after({ ana: 1 }), t: 3_000, change: (s) => ({ ...s, prize: 3 }), seenBy: [] },
  { when: 'once the result is up', state: after({ ana: 1, ben: 2, cy: 3, dot: 1 }), t: 9_000, over: true, change: (s) => ({ ...s, prize: 3 }), seenBy: ['result'] },
]);
secret("someone's pick", rules, sides.flat(), [
  { when: 'while others still pick', state: after({ ana: 1 }), t: 3_000, change: (s) => ({ ...s, picks: { ana: 3 } }), seenBy: ['ana'] },
]);

// What the computer players do with what they see, and that it helps them.
const phone = (open: boolean): PhoneView => ({ open, mine: null });
const tv = (shown: number | null, open = false): TvView => ({ shown, open, picked: [] });
strategy('remembers the door', bot, [
  { when: 'door 2 was shown', screens: [{ t: 0, phone: phone(false), tv: tv(null) }, { t: 1_000, phone: phone(false), tv: tv(2) }, { t: 2_000, phone: phone(true), tv: tv(null, true) }], until: 4_000, does: { door: 2 } },
  { when: 'door 3 was shown', screens: [{ t: 0, phone: phone(false), tv: tv(null) }, { t: 1_000, phone: phone(false), tv: tv(3) }, { t: 2_000, phone: phone(true), tv: tv(null, true) }], until: 4_000, does: { door: 3 } },
  { when: 'picking hasn’t opened yet', screens: [{ t: 0, phone: phone(false), tv: tv(null) }, { t: 1_000, phone: phone(false), tv: tv(2) }], until: 4_000, does: null },
]);
const guesses: Bot<PhoneView, TvView> = ({ draw }) => ({ phone }) => (phone.open && phone.mine === null ? { door: 1 + Math.floor(draw() * DOORS) } : null);
beatsWeak('players who only guess', { card, rules, bot }, guesses);
