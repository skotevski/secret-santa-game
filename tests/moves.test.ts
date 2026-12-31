import { describe, expect, it } from 'vitest';
import { MINIGAME_RULES, type MinigameMove, type MoveAnswer } from '../src/shared/minigame';
import { MoveSender, RESEND_MS } from '../src/shared/moves';
import { SignsOfLife } from '../src/server/signs';
import { asGame, quiz, quizRules, Round } from './roundGames';
import { Table } from './table';

/** What a phone does with a move until the match has answered, and how the room notices that a phone has gone quiet. */

/** Takes any number of answers from everyone, so an order can be checked. Ends with its time. */
const many = asGame('many', {
  ...quizRules,
  input: (state, player, data) => ({ ...state, points: { ...state.points, [player]: (state.points[player] ?? 0) * 10 + (data as { digit: number }).digit } }),
  finished: () => false,
});

/** One player's sender on a real match. `lose` says whether a message, or its answer, gets lost on the way. */
function wired(r: Round, id: string, lose: (what: 'move' | 'answer', move: MinigameMove, n: number) => boolean = () => false) {
  const sent: MinigameMove[] = [];
  const sender = new MoveSender((move, answer) => {
    const copy = structuredClone(move);
    sent.push(copy);
    const n = sent.length;
    if (lose('move', copy, n)) return;
    r.t.m.receive(id, copy, r.t.m.clock, (a: MoveAnswer) => void (lose('answer', copy, n) || answer(a)));
  });
  const update = () => sender.update(r.t.pub.minigame, r.t.me(id).minigame);
  update();
  /** Lets the match and the sender run on together. */
  const run = (ms: number) => {
    for (const end = r.t.m.clock + ms; r.t.m.clock < end; ) {
      r.t.m.tick(r.t.m.clock + 50);
      update();
      sender.tick(r.t.m.clock);
    }
  };
  const press = (data: unknown) => sender.send(data, r.t.m.clock - r.mg.zeroAt!, r.t.m.clock);
  return { sender, sent, run, press, update, digits: () => (r.secret.state as { points: Record<string, number> }).points[id] };
}
/** While a game is live, a press of the host waits for the end of its millisecond. */
const hostNow = (r: Round, command: object) => {
  expect(r.host(command)).toMatchObject({ ok: true });
  r.t.m.tick(r.t.m.clock + 1);
};
const live = (game = many) => Round.live(Table.open(4, { games: [game] }));

const firstTries = (count: number) => {
  const tries: Record<number, number> = {};
  return (what: string, { n }: MinigameMove) => what === 'move' && (tries[n] = (tries[n] ?? 0) + 1) <= count;
};

describe('handing in moves', () => {
  it('confirms only what is saved', () => {
    const r = live(quiz(['individual']));
    const p = wired(r, r.players[0]);
    expect(p.sender.status).toEqual({ state: 'none' });
    p.press({ points: 5 });
    expect(p.sender.status).toEqual({ state: 'sending' });
    p.run(100);
    expect(p.sender.status).toEqual({ state: 'saved' });
    p.press({ points: 6 });
    p.run(100);
    expect(p.sender.status).toEqual({ state: 'refused', error: 'already_sent', saved: true });
    expect(p.digits()).toBe(5);
  });

  it.each<[string, Parameters<typeof wired>[2]]>([
    ['the first two tries of every move', firstTries(2)],
    ['every other answer', (what, _, n) => what === 'answer' && n % 2 === 1],
    ['the first move, but not the second', (what, _, n) => what === 'move' && n === 1],
  ])('counts each once and in order when the network loses %s', (_, lose) => {
    const r = live();
    const p = wired(r, r.players[0], lose);
    for (const digit of [1, 2, 3, 4]) {
      p.press({ digit });
      p.run(100);
    }
    p.run(6 * RESEND_MS);
    expect(p.digits()).toBe(1234);
    expect(p.sender.status).toEqual({ state: 'saved' });
    // The time of a move stays the one from when it was made.
    for (const n of [1, 2, 3, 4]) expect(new Set(p.sent.filter((m) => m.n === n).map((m) => m.at)).size).toBe(1);
  });

  it('gives a number back that the match did not use', () => {
    const r = live();
    const p = wired(r, r.players[0]);
    p.press({ digit: 1 });
    p.press('x'.repeat(600));
    p.press({ digit: 2 });
    p.run(1_000);
    expect(p.digits()).toBe(12);
  });

  /** Every reason that the match itself has for not using up a number. A game may use the same word for a refusal of its own. */
  const WORDS = ['slow_down', 'save_failed', 'gap', 'too_long', 'malformed', 'stale', 'locked', 'away', 'not_playing', 'already_settled'];
  const picky = asGame('picky', { ...many.rules, input: (state, player, data, at) => ((data as { no?: string }).no ? { refused: (data as { no: string }).no } : many.rules.input(state, player, data, at)) });

  it.each(WORDS)('takes "%s" from the game itself as its last word on that move, also when the answer got lost', (no) => {
    for (const lost of [0, 1, 2]) {
      const r = live(picky);
      const [id] = r.players;
      const p = wired(r, id, (what, m, n) => what === 'answer' && n <= lost);
      p.press({ no });
      p.run(100 + lost * (RESEND_MS + 100));
      expect(p.sender.status).toEqual({ state: 'refused', error: no, saved: true });
      expect(p.sent).toHaveLength(1 + lost);
      expect(r.t.me(id).minigame!.last).toBe(1);
      // The number is used up, so the next move gets the next one.
      p.press({ digit: 4 });
      p.press({ no });
      p.press({ digit: 2 });
      p.run(1_000);
      expect(p.digits()).toBe(42);
      expect(p.sender.status).toEqual({ state: 'saved' });
      expect(p.sent.slice(1 + lost).map((m) => m.n)).toEqual([2, 3, 4]);
    }
  });

  it('sends again what came too fast, until all of it counts', () => {
    const r = live();
    const heard: string[] = [];
    const [id] = r.players;
    const p = wired(r, id);
    // This phone has already sent all that it may in a second.
    for (let i = 0; i <= MINIGAME_RULES.perSecond; i++) r.t.m.receive(id, { round: 1, attempt: 1, stretch: 99, n: 1, at: 0 }, r.t.m.clock, (a) => void heard.push(a.ok ? 'ok' : a.error));
    expect(heard.at(-1)).toBe('slow_down');
    p.run(500);
    p.press({ digit: 7 });
    p.press({ digit: 8 });
    p.run(100);
    expect(p.sender.status).toEqual({ state: 'sending' });
    p.run(1_500);
    expect(p.digits()).toBe(78);
    expect(p.sender.status).toEqual({ state: 'saved' });
  });

  it('drops what a pause made old, says so, and starts at 1 again', () => {
    const r = live();
    const [id] = r.players;
    const p = wired(r, id, (what, m) => what === 'move' && m.stretch === 1);
    p.press({ digit: 1 });
    p.run(200);
    hostNow(r, { type: 'pause' });
    p.update();
    expect(p.sender.status).toEqual({ state: 'refused', error: 'stopped' });
    p.press({ digit: 2 });
    expect(p.sent.every((m) => (m.data as { digit: number }).digit === 1)).toBe(true);
    r.t.host({ type: 'resume' });
    r.go();
    p.update();
    p.press({ digit: 3 });
    p.run(200);
    expect(p.sent.at(-1)).toMatchObject({ stretch: 2, n: 1 });
    expect(p.digits()).toBe(3);
  });

  it('goes on after a reload of the page in the middle of it', () => {
    const r = live();
    const before = wired(r, r.players[0]);
    before.press({ digit: 1 });
    before.run(100);
    const after = wired(r, r.players[0]);
    after.press({ digit: 2 });
    after.run(100);
    expect(after.digits()).toBe(12);
  });

  it('keeps nothing for another room, although its first round has the same numbers', () => {
    const old = live();
    const p = wired(old, old.players[0], (what, m) => what === 'move' && m.n === 2);
    p.press({ digit: 1 });
    p.run(100);
    p.press({ digit: 2 });
    expect(p.sender.status).toEqual({ state: 'sending' });
    const tries = p.sent.length;
    p.sender.update(null, null);
    expect(p.sender.status).toEqual({ state: 'none' });
    const next = live();
    p.sender.update(next.t.pub.minigame, next.t.me(next.players[0]).minigame);
    p.sender.tick(old.t.m.clock + 10 * RESEND_MS);
    expect(p.sent).toHaveLength(tries);
    p.press({ digit: 3 });
    expect(p.sent.at(-1)).toMatchObject({ round: 1, attempt: 1, stretch: 1, n: 1, data: { digit: 3 } });
  });

  it('keeps nothing for the next attempt', () => {
    const r = live();
    const p = wired(r, r.players[0], (what) => what === 'move');
    p.press({ digit: 1 });
    hostNow(r, { type: 'restartMinigame' });
    r.ready();
    p.update();
    expect(p.sender.status).toEqual({ state: 'none' });
    r.go();
    const tries = p.sent.length;
    p.run(1_000);
    expect(p.sent).toHaveLength(tries);
  });
});

describe('noticing silence', () => {
  /** Looks every 100 ms as the room does, up to and including `to`. Returns when each phone was called gone. */
  const watch = (signs: SignsOfLife, from: number, to: number, heard: (id: string, t: number) => boolean, ids = ['a', 'b']) => {
    const gone: [string, number][] = [];
    for (let t = from; t <= to; t += 10) {
      for (const id of ids) if (heard(id, t)) signs.hear(id, t);
      if ((t - from) % 100 === 0) for (const id of signs.look(t, ids).gone) gone.push([id, t]);
    }
    return gone;
  };

  it('takes a second without any sign, by the server’s clock', () => {
    const signs = new SignsOfLife();
    expect(watch(signs, 0, 999, () => false)).toEqual([]);
    expect(signs.look(1_000, ['a', 'b']).gone).toEqual(['a', 'b']);
    // It is said once.
    expect(signs.look(1_100, ['a', 'b']).gone).toEqual([]);
    expect(signs.hear('a', 1_150)).toBe(true);
    expect(signs.hear('a', 1_160)).toBe(false);
  });

  it.each([0, 100, 250, 400, 600])('never does so for a phone whose signs come up to %i ms late', (late) => {
    let n = 0;
    // Uneven on purpose, and the same every time.
    const at = Array.from({ length: 200 }, (_, i) => Math.floor((i * 250 + late * (((n = (n * 1103515245 + 12345) & 0x7fffffff), n) / 0x7fffffff)) / 10) * 10);
    expect(watch(new SignsOfLife(), 0, 49_000, (_, t) => at.includes(t))).toEqual([]);
  });

  it('starts counting when a phone is first needed, and again after a new connection', () => {
    const signs = new SignsOfLife();
    signs.hear('a', 0);
    signs.look(0, null);
    expect(signs.look(60_000, ['a']).gone).toEqual([]);
    watch(signs, 60_100, 60_900, () => false, ['a']);
    signs.forget('a');
    signs.hear('a', 60_900);
    expect(watch(signs, 61_000, 61_800, () => false, ['a'])).toEqual([]);
    expect(signs.look(61_900, ['a']).gone).toEqual(['a']);
  });

  it('doesn’t blame the phones when the laptop stood still', () => {
    const signs = new SignsOfLife();
    watch(signs, 0, 2_000, (_, t) => t % 250 === 0);
    expect(signs.look(9_000, ['a', 'b']).gone).toEqual([]);
    signs.hear('a', 9_050);
    expect(watch(signs, 9_100, 10_500, (id, t) => id === 'a' && t % 250 === 0).map(([id]) => id)).toEqual(['b']);
  });

  it('gives everyone back once the game no longer runs', () => {
    const signs = new SignsOfLife();
    signs.look(0, ['a', 'b']);
    for (let t = 100; t <= 1_000; t += 100) signs.look(t, ['a', 'b']);
    expect(signs.look(1_100, null).back).toEqual(['a', 'b']);
    expect(signs.look(1_200, null).back).toEqual([]);
  });
});
