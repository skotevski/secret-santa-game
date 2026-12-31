import { describe, expect, it } from 'vitest';
import type { Bot } from '../../minigame-kit/contract';
import { secret } from '../../minigame-kit/secrets';
import { beatsWeak, strategy } from '../../minigame-kit/strategy';
import { draws, playGame } from '../../minigame-kit/testing';
import bot from './bots';
import card from './game';
import rules, { points, type State } from './server';
import { CLOSE_AT, LENGTH, OPEN_AT, PARCELS, SHOW_MS, type Move, type PhoneView, type TvView } from './shared';

const sides = [['ana'], ['ben'], ['cy'], ['dot']];
const players = sides.flat();
const order = [3, 0, 1, 2, 2];
const start: State = { sides, order, step: LENGTH, guesses: {}, gone: [] };
const after = (guesses: Record<string, number[]>): State => ({ ...start, guesses });

/** Runs everything that is due up to and including a moment, as the match does. */
const upTo = (t: number, state: State = { ...start, step: -1 }): State => {
  for (let next = rules.nextAt(state); next !== null && next <= t; next = rules.nextAt(state)) state = rules.advance(state);
  return state;
};
const accepted = (state: State, player: string, guess: number[], at = 9_000): State => {
  const next = rules.input(state, player, { guess }, at);
  if ('refused' in next) throw new Error(next.refused);
  return next;
};

describe('the parcels', () => {
  it('shows one a second from GO, and then none', () => {
    const shown = (t: number) => rules.tvView(upTo(t)).now;
    expect(rules.tvView({ ...start, step: -1 }).now).toBeNull();
    order.forEach((parcel, place) => {
      expect(shown(place * SHOW_MS)).toEqual({ place, parcel });
      expect(shown((place + 1) * SHOW_MS - 1)).toEqual({ place, parcel });
    });
    expect(shown(OPEN_AT)).toBeNull();
    expect(shown(CLOSE_AT)).toBeNull();
  });

  it('shows only the third at 2.4 seconds, and takes no answer yet', () => {
    const state = upTo(2_400);
    expect(rules.tvView(state)).toEqual({ now: { place: 2, parcel: 1 }, open: false, done: [] });
    expect(rules.phoneView(state, 'ana')).toEqual({ open: false, mine: null });
    expect(rules.input(state, 'ana', { guess: order }, 2_400)).toEqual({ refused: 'too_early' });
  });

  it('draws each of them anew, with every design in every place', () => {
    const orders = Array.from({ length: 400 }, (_, seed) => rules.setup({ sides, draw: draws(seed), practice: false }).order);
    for (let place = 0; place < LENGTH; place++) expect(new Set(orders.map((o) => o[place])).size).toBe(PARCELS.length);
    expect(orders.some((o) => o.some((parcel, i) => i > 0 && parcel === o[i - 1]))).toBe(true);
    expect(new Set(orders.map(String)).size).toBeGreaterThan(250);
  });

  it('fills the time that game.ts gives it', () => {
    expect(card.seconds * 1_000).toBe(CLOSE_AT);
  });
});

describe('answers', () => {
  it('gives 3 1 1 3 2 three points', () => {
    expect(points(order, [3, 1, 1, 3, 2])).toBe(3);
    expect(rules.outcome(accepted(upTo(OPEN_AT), 'ana', [3, 1, 1, 3, 2])).scores).toEqual({ ana: 3, ben: null, cy: null, dot: null });
  });

  it('counts a repeated last parcel only in its own places', () => {
    expect(points(order, [2, 2, 2, 2, 2])).toBe(2);
    expect(points(order, [3, 0, 1, 2, 1])).toBe(4);
  });

  it('is open from the fifth second to the twentieth', () => {
    const at = (t: number, state = upTo(OPEN_AT)) => rules.input(state, 'ana', { guess: order }, t);
    expect(at(OPEN_AT, upTo(OPEN_AT - 1))).toEqual({ refused: 'too_early' });
    // It arrived in time, but was made before the phones opened.
    expect(at(OPEN_AT - 1)).toEqual({ refused: 'too_early' });
    expect(at(OPEN_AT)).toHaveProperty('guesses.ana', order);
    expect(at(CLOSE_AT)).toHaveProperty('guesses.ana', order);
    expect(at(CLOSE_AT + 1)).toEqual({ refused: 'after_end' });
  });

  it('leaves closing to the match, so an answer from the last moment can still arrive', () => {
    expect(rules.nextAt(upTo(OPEN_AT))).toBeNull();
    expect(rules.finished(upTo(CLOSE_AT + 1_000))).toBe(false);
  });

  it.each([
    [null], ['31132'], [[3, 0, 1, 2, 2]], [{}], [{ guess: null }], [{ guess: '30122' }], [{ guess: [] }], [{ guess: [3, 0, 1, 2] }], [{ guess: [3, 0, 1, 2, 2, 2] }],
    [{ guess: [3, 0, 1, 2, 4] }], [{ guess: [-1, 0, 1, 2, 2] }], [{ guess: [3, 0, 1, 2, 1.5] }], [{ guess: [3, 0, 1, 2, '2'] }], [{ guess: [3, 0, 1, 2, null] }], [{ guess: { length: 5 } }],
  ])('refuses %j', (data) => {
    expect(rules.input(start, 'ana', data, 9_000)).toEqual({ refused: 'not_an_order' });
  });

  it('keeps the first one, whatever comes after it', () => {
    const state = accepted(start, 'ana', [3, 1, 1, 3, 2]);
    expect(rules.input(state, 'ana', { guess: order }, 9_500)).toEqual({ refused: 'already_sent' });
    expect(rules.input(state, 'ana', { guess: [3, 1, 1, 3, 2] }, 9_500)).toEqual({ refused: 'already_sent' });
    expect(rules.phoneView(state, 'ana').mine).toEqual([3, 1, 1, 3, 2]);
  });

  it('takes none from somebody who doesn’t play', () => {
    expect(rules.input(start, 'eve', { guess: order }, 9_000)).toEqual({ refused: 'not_a_player' });
  });
});

describe('the end', () => {
  it('comes once everyone has answered', () => {
    let state = start;
    for (const player of players) {
      expect(rules.finished(state)).toBe(false);
      state = accepted(state, player, order);
    }
    expect(rules.finished(state)).toBe(true);
  });

  it('lets everyone with the highest score win', () => {
    expect(rules.outcome(after({ ana: order, ben: [0, 0, 0, 0, 0], cy: order, dot: [3, 0, 1, 2, 1] }))).toMatchObject({ winners: [0, 2], scores: { ana: 5, ben: 1, cy: 5, dot: 4 } });
  });

  it('has no winner if every answer is wrong, and tells a zero from no answer', () => {
    expect(rules.outcome(after({ ana: [0, 1, 2, 3, 3], ben: [1, 1, 0, 0, 0] }))).toMatchObject({ winners: 'none', scores: { ana: 0, ben: 0, cy: null, dot: null } });
  });

  it('has no winner if nobody answers', () => {
    const { winners, scores, details } = rules.outcome(start);
    expect({ winners, scores }).toEqual({ winners: 'none', scores: { ana: null, ben: null, cy: null, dot: null } });
    expect(details).toEqual({ order, guesses: { ana: null, ben: null, cy: null, dot: null } });
  });
});

describe('somebody who drops out', () => {
  it('isn’t waited for, and keeps what they sent', () => {
    let state = accepted(start, 'ana', order);
    state = rules.away(state, 'ana', true);
    for (const player of ['ben', 'cy']) state = accepted(state, player, [0, 0, 0, 0, 0]);
    expect(rules.finished(state)).toBe(false);
    state = rules.away(state, 'dot', true);
    expect(rules.finished(state)).toBe(true);
    expect(rules.outcome(state)).toMatchObject({ winners: [0], scores: { ana: 5, dot: null } });
  });

  it('can answer after coming back, and is waited for again', () => {
    let state = rules.away(upTo(2_400), 'ana', true);
    state = rules.away(upTo(OPEN_AT, state), 'ana', false);
    expect(state.gone).toEqual([]);
    for (const player of ['ben', 'cy', 'dot']) state = accepted(state, player, order);
    expect(rules.finished(state)).toBe(false);
    // Nothing they missed is shown again.
    expect(rules.phoneView(state, 'ana')).toEqual({ open: true, mine: null });
    expect(rules.tvView(state).now).toBeNull();
    expect(rules.finished(accepted(state, 'ana', order))).toBe(true);
  });

  it('ends without a winner once the phones open, if nobody is left', () => {
    const state = players.reduce((s, p) => rules.away(s, p, true), upTo(1_000));
    expect(rules.finished(state)).toBe(false);
    expect(rules.finished(upTo(OPEN_AT, state))).toBe(true);
  });
});

// Each line changes one hidden thing and says exactly who may notice.
const other = (place: number) => (s: State): State => ({ ...s, order: s.order.map((parcel, i) => (i === place ? (parcel + 1) % PARCELS.length : parcel)) });
const everyone = after({ ana: order, ben: [0, 0, 0, 0, 0], cy: [3, 1, 1, 3, 2], dot: order });
for (let place = 0; place < LENGTH; place++)
  secret(`parcel ${place + 1}`, rules, players, [
    { when: 'before GO', state: { ...start, step: -1 }, t: 0, change: other(place), seenBy: [] },
    ...order.map((_, step) => ({ when: `while parcel ${step + 1} is on the TV`, state: upTo(step * SHOW_MS), t: step * SHOW_MS + 400, change: other(place), seenBy: step === place ? ['tv'] : [] })),
    { when: 'while people answer', state: after({ ana: order }), t: 9_000, change: other(place), seenBy: [] },
    { when: 'once the result is up', state: everyone, t: 12_000, over: true, change: other(place), seenBy: ['result'] },
  ]);
secret('somebody’s answer', rules, players, [
  { when: 'while others still answer', state: after({ ana: order, ben: order }), t: 9_000, change: (s) => ({ ...s, guesses: { ...s.guesses, ana: [0, 0, 0, 0, 0] } }), seenBy: ['ana'] },
  { when: 'once the result is up', state: everyone, t: 12_000, over: true, change: (s) => ({ ...s, guesses: { ...s.guesses, ana: [0, 0, 0, 0, 0] } }), seenBy: ['ana', 'result'] },
]);

// What the computer players do with what they see, and that it helps them.
type Screens = { t: number; phone: PhoneView; tv: TvView }[];
/** A whole sequence as it is on the screens. `missed` places never got through. */
const watched = (parcels: number[], missed: number[] = [], open = true): Screens => [
  ...parcels.map((parcel, place) => ({ t: place * SHOW_MS, phone: { open: false, mine: null }, tv: { now: missed.includes(place) ? null : { place, parcel }, open: false, done: [] } })),
  ...(open ? [{ t: OPEN_AT, phone: { open: true, mine: null }, tv: { now: null, open: true, done: [] } }] : []),
];
strategy('enters what it saw, in order', bot, [
  { when: 'the order was 3 0 1 2 2', screens: watched(order), until: 14_000, does: (move: Move) => points(order, move.guess) >= 4 },
  { when: 'the order was 1 1 0 3 0', screens: watched([1, 1, 0, 3, 0]), until: 14_000, does: (move: Move) => points([1, 1, 0, 3, 0], move.guess) >= 4 },
  { when: 'two clues never got through', screens: watched(order, [1, 2]), until: 14_000, does: ({ guess }: Move) => guess.length === LENGTH && [0, 3, 4].filter((i) => guess[i] === order[i]).length >= 2 },
  { when: 'the phones haven’t opened', screens: watched(order, [], false), until: OPEN_AT - 100, does: null },
]);
/** Never looks at the TV. */
const guesses: Bot<PhoneView, TvView> = ({ draw }) => ({ phone }): Move | null => (phone.open && !phone.mine ? { guess: Array.from({ length: LENGTH }, () => Math.floor(draw() * PARCELS.length)) } : null);
beatsWeak('players who only guess', { card, rules, bot }, guesses);

it('has computer players that remember most of it, but not everything', () => {
  // Two of each in every game. The same 200 games every time.
  const scores = { real: [] as number[], blind: [] as number[] };
  let ties = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { outcome } = playGame({ card, rules, bot }, sides, seed, { bots: { cy: guesses, dot: guesses } });
    scores.real.push(outcome.scores.ana!, outcome.scores.ben!);
    scores.blind.push(outcome.scores.cy!, outcome.scores.dot!);
    ties += Number(outcome.winners !== 'none' && outcome.winners.length > 1);
  }
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  if (process.env.SHOW_NUMBERS) console.log({ games: 200, real: mean(scores.real), blind: mean(scores.blind), perfect: scores.real.filter((s) => s === LENGTH).length / 400, ties });
  expect(mean(scores.real)).toBeGreaterThan(3.8);
  expect(mean(scores.real)).toBeLessThan(4.8);
  // Five guesses with one chance in four each.
  expect(Math.abs(mean(scores.blind) - LENGTH / PARCELS.length)).toBeLessThan(0.25);
});
