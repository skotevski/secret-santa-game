import { describe, expect, it } from 'vitest';
import type { MoveAnswer } from '../src/shared/minigame';
import { asGame, gateGame, gates, quiz, Round, silently, type Gates } from './roundGames';
import { Table } from './table';

const ok = (n: number) => ({ ok: true, n });
const no = (n: number, error: string, more = {}) => ({ ok: false, n, error, ...more });
/** A refusal that is saved, and so uses up the number. */
const saidNo = (n: number, error: string) => no(n, error, { saved: true });
const live = (game = gates(), players = 4, seed = 1) => Round.live(Table.open(players, { games: [game], rounds: 10, seed }));

describe('the order of moves and deadlines', () => {
  /** Eight seconds in, with Cy close to gate 4, which is at 8.0 s and closes at 9.0 s. */
  function atGate4() {
    const r = live();
    const [cy, ben] = r.players;
    const state = r.secret.state as Gates;
    const x = state.gates[3];
    r.to(7_900);
    expect(r.move(cy, { x }, 7_905)).toEqual(ok(1));
    const passed = () => (r.secret.state as Gates).runs[cy].passed;
    return { r, cy, ben, x, passed, far: x > 0.5 ? 0 : 1 };
  }

  it('settles a move that arrived before the gate closed first, however late it is saved', () => {
    const { r, cy, x, passed, far } = atGate4();
    r.move(cy, { x: far }, 7_950);
    const heard = r.send(cy, { x }, { got: 8_980, at: 7_990 });
    expect(heard.answer).toBeNull();
    r.t.m.tick(r.server(9_050));
    expect(heard.answer).toEqual(ok(3));
    expect(passed()).toHaveLength(4);
    expect(passed()[3]).toBe(true);
  });

  it('confirms a move again whose confirmation was lost, and counts it once', () => {
    const { r, cy, x, passed } = atGate4();
    const move = { got: 8_980, at: 7_990, n: 2 };
    r.send(cy, { x }, move);
    r.t.m.tick(r.server(9_050));
    const before = r.t.m.checkpoint();
    expect(r.send(cy, { x: 0 }, { ...move, got: 9_100 }).answer).toEqual(ok(2));
    expect(r.t.m.checkpoint()).toEqual(before);
    expect(passed()).toHaveLength(4);
  });

  it('calls a move from before a pause stale, and keeps the ones that arrived before it', () => {
    const { r, cy, x } = atGate4();
    r.t.m.tick(r.server(9_200));
    const { stretch } = r.mg;
    const early = r.send(cy, { x }, { got: 9_200, at: 9_190 });
    let paused: unknown;
    expect(r.t.m.hostCommand({ commandId: 'pause', command: { type: 'pause' } }, r.server(9_200), (result) => (paused = result))).toEqual({ ok: true, queued: true });
    const zeroAt = r.mg.zeroAt!;
    const same = r.send(cy, { x }, { got: 9_200, at: 9_195 });
    const late = r.send(cy, { x }, { got: 9_201, at: 9_199 });
    expect([paused, early.answer, late.answer]).toEqual([undefined, null, null]);
    r.t.m.tick(zeroAt + 9_201);
    expect([paused, early.answer, same.answer, late.answer]).toEqual([{ ok: true }, ok(2), ok(3), no(4, 'stale')]);
    expect(r.mg).toMatchObject({ stage: 'countdown', stretch: stretch + 1, clock: 9_200, zeroAt: null });
    // Afterwards the clock goes on with the very next millisecond, and numbers begin again.
    const resumed = r.t.m.clock + 60_000;
    r.t.m.hostCommand({ commandId: 'resume', command: { type: 'resume' } }, resumed);
    expect(r.t.pub.endsAt).toBe(resumed + 3_000);
    r.go();
    expect(r.mg.zeroAt).toBe(resumed + 3_000 - 9_201);
    expect(r.move(cy, { x }, 9_300, { n: 1 })).toEqual(ok(1));
    expect(r.move(cy, { x }, 9_310, { n: 5, stretch })).toEqual(no(5, 'stale'));
  });

  it('settles a move before the gate even if saving failed twice in between', () => {
    const { r, cy, x, passed, far } = atGate4();
    r.move(cy, { x: far }, 7_950);
    const save = r.t.m.onSave!;
    silently(() => {
      r.t.m.onSave = () => { throw new Error('disk full'); };
      const heard = r.send(cy, { x }, { got: 8_980, at: 7_990 });
      const before = r.t.m.checkpoint();
      r.t.m.tick(r.server(8_990));
      r.t.m.tick(r.server(9_090));
      expect(r.t.m.checkpoint()).toEqual(before);
      expect(heard.answer).toBeNull();
      r.t.m.onSave = save;
      r.t.m.tick(r.server(9_190));
      expect(heard.answer).toEqual(ok(3));
    });
    expect(passed()).toHaveLength(4);
    expect(passed()[3]).toBe(true);
  });

  it.each(['before', 'after', 'never'])('counts a move that arrives in the millisecond the gate closes, with a save %s it in that millisecond', (when) => {
    const { r, cy, x, passed, far } = atGate4();
    r.move(cy, { x: far }, 7_950);
    r.t.m.tick(r.server(8_999));
    if (when === 'before') r.t.m.tick(r.server(9_000));
    const heard = r.send(cy, { x }, { got: 9_000, at: 8_000 });
    if (when === 'after') r.t.m.tick(r.server(9_000));
    expect(heard.answer).toBeNull();
    r.t.m.tick(r.server(9_001));
    expect(heard.answer).toEqual(ok(3));
    expect(passed()[3]).toBe(true);
  });

  it('refuses it a hundredth of a second later, when the gate has closed', () => {
    const { r, cy, x, passed, far } = atGate4();
    r.move(cy, { x: far }, 7_950);
    expect(r.move(cy, { x }, 9_010, { at: 8_000 })).toEqual(saidNo(3, 'too_late'));
    expect(passed()[3]).toBe(false);
  });

  it('puts moves of one millisecond in order of player and number, whichever came first', () => {
    const seen: string[] = [];
    const order = asGame('order', { ...gateGame(), input: (state, player, data) => (seen.push(`${player}/${(data as { k: number }).k}`), state) });
    const r = live(order);
    const [a, b] = [...r.players].sort();
    const heard = [[b, 2], [b, 1], [a, 1], [a, 2]].map(([p, n]) => r.send(p as string, { k: n }, { got: 500, n: n as number }));
    r.t.m.tick(r.server(501));
    expect(seen).toEqual([`${a}/1`, `${a}/2`, `${b}/1`, `${b}/2`]);
    expect(heard.map((h) => h.answer)).toEqual([ok(2), ok(1), ok(1), ok(2)]);
  });
});

it('judges a move that is sent again by its own time, whether or not the first one was saved yet', () => {
  const [saved, waiting] = [true, false].map((tick) => {
    const r = live(quiz(['individual']));
    const p = r.players[0];
    const first = r.send(p, { points: 3 }, { got: 5_000, n: 2 });
    if (tick) r.t.m.tick(r.server(5_001));
    const missing = r.send(p, 'x', { got: 5_010, n: 1 });
    const again = r.send(p, { points: 3 }, { got: 5_020, at: 5_000, n: 2 });
    r.t.m.tick(r.server(5_021));
    return [first.answer, missing.answer, again.answer];
  });
  expect(saved).toEqual([no(2, 'gap', { send: 1 }), saidNo(1, 'no_answer'), ok(2)]);
  expect(waiting).toEqual(saved);
});

describe('what is refused', () => {
  const at20 = () => {
    const r = live(quiz(['individual', 'onePerTeam'], { seconds: 20 }));
    r.to(5_000);
    return { r, p: r.players[0] };
  };
  it.each([
    ['exactly 1 s late', 5_100, 4_100, 'ok'],
    ['just over 1 s late', 5_100, 4_099, 'too_late'],
    ['exactly 0.3 s ahead', 5_100, 5_400, 'ok'],
    ['just over 0.3 s ahead', 5_100, 5_401, 'invalid_time'],
    ['before GO', 5_100, -1, 'invalid_time'],
    ['at the very end', 20_500, 20_000, 'ok'],
    ['just after the end', 20_500, 20_001, 'after_end'],
    ['at the end, in the last moment', 21_000, 20_000, 'ok'],
  ])('a move %s', (_, got, at, answer) => {
    const { r, p } = at20();
    const heard = r.move(p, { points: 1 }, got, { at });
    expect(heard).toEqual(answer === 'ok' ? ok(1) : saidNo(1, answer));
    // Such a refusal is saved, so sending it again gets the same answer and the number is used up.
    if (answer !== 'ok') {
      expect(r.t.restarted().play.minigame!.refused).toEqual({});
      expect(r.secret.refused[p]).toEqual({ 1: answer });
      expect(r.move(p, { points: 1 }, got + 5, { n: 1 })).toEqual(saidNo(1, answer));
    }
  });

  it('locks a second after the time is up, and refuses what comes later', () => {
    const { r, p } = at20();
    const m = r.t.m;
    r.to(20_999);
    expect(r.mg.stage).toBe('live');
    const zeroAt = r.mg.zeroAt!;
    m.tick(zeroAt + 21_001);
    expect(r.mg).toMatchObject({ stage: 'locked' });
    expect(r.t.pub.endsAt).toBe(zeroAt + 21_000 + 5_000);
    let heard: MoveAnswer | null = null;
    m.receive(p, { ...r.id, stretch: 1, n: 1, at: 20_000, data: { points: 1 } }, zeroAt + 21_001, (a) => (heard = a));
    expect(heard).toEqual(no(1, 'locked'));
  });

  it('refuses the game’s own refusals the same way every time', () => {
    const { r, p } = at20();
    expect(r.move(p, { points: 'many' }, 5_100)).toEqual(saidNo(1, 'no_answer'));
    expect(r.move(p, { points: 3 }, 5_200)).toEqual(ok(2));
    expect(r.move(p, { points: 9 }, 5_300)).toEqual(saidNo(3, 'already_sent'));
    for (const [n, answer] of [[1, saidNo(1, 'no_answer')], [2, ok(2)], [3, saidNo(3, 'already_sent')]] as const) expect(r.move(p, { points: 9 }, 5_400 + n, { n })).toEqual(answer);
    expect((r.secret.state as { points: object }).points).toEqual({ [p]: 3 });
  });

  it('says which number is missing, and keeps the skipped one free', () => {
    const { r, p } = at20();
    expect(r.move(p, { points: 'x' }, 5_100)).toEqual(saidNo(1, 'no_answer'));
    const before = r.secret.last;
    expect(r.move(p, { points: 3 }, 5_200, { n: 3 })).toEqual(no(3, 'gap', { send: 2 }));
    expect(r.secret.last).toEqual(before);
    expect(r.move(p, { points: 3 }, 5_300, { n: 2 })).toEqual(ok(2));
  });

  it('takes 500 characters and 20 moves a second, and leaves the number free otherwise', () => {
    const { r, p } = at20();
    const text = (length: number) => 'x'.repeat(length - 2);
    expect(r.move(p, text(501), 5_100, { n: 1 })).toEqual(no(1, 'too_long'));
    expect(r.move(p, text(500), 5_101, { n: 1 })).toEqual(saidNo(1, 'no_answer'));
    for (let n = 2; n <= 20; n++) expect(r.move(p, 0, 5_101 + n, { n })).toEqual(saidNo(n, 'no_answer'));
    expect(r.move(p, 0, 6_100, { n: 21 })).toEqual(no(21, 'slow_down'));
    expect(r.secret.last[p]).toBe(20);
    expect(r.move(p, 0, 6_101, { n: 21 })).toEqual(saidNo(21, 'no_answer'));
    // Another phone isn't slowed down by it.
    expect(r.move(r.players[1], { points: 1 }, 6_102)).toEqual(ok(1));
  });

  it('refuses people who watch, other attempts, other rounds and nonsense, and none of it changes anything', () => {
    const r = live(quiz(['onePerTeam']), 5);
    const watcher = r.t.pub.players.map((p) => p.id).find((id) => !r.players.includes(id))!;
    const [p] = r.players;
    r.to(100);
    const before = r.t.m.checkpoint();
    const refused = (player: string, more: object) => r.send(player, { points: 1 }, { got: 150, n: 1, ...more }).answer;
    expect(refused(watcher, {})).toEqual(no(1, 'not_playing'));
    expect(refused(p, { attempt: 2 })).toEqual(no(1, 'stale'));
    expect(refused(p, { stretch: 2 })).toEqual(no(1, 'stale'));
    expect(refused(p, { round: r.mg.round + 1 })).toEqual(no(1, 'stale'));
    for (const bad of [null, 'x', {}, { ...r.id, stretch: 1, n: 0, at: 1 }, { ...r.id, stretch: 1, n: 1.5, at: 1 }, { ...r.id, stretch: 1, n: 1, at: 'now' }, { ...r.id, stretch: 1, n: 1, at: NaN }]) {
      let heard: MoveAnswer | null = null;
      r.t.m.receive(p, bad, r.t.m.clock, (a) => (heard = a));
      expect(heard).toMatchObject({ ok: false, error: 'malformed' });
    }
    expect(r.t.m.checkpoint()).toEqual(before);
  });

  it('takes nothing before GO, and leaves that number free', () => {
    const r = Round.next(Table.open(4, { games: [quiz()], rounds: 10 }));
    const heard = (now: number) => {
      let answer: MoveAnswer | null = null;
      r.t.m.receive(r.players[0], { ...r.id, stretch: 1, n: 1, at: 0, data: { points: 1 } }, now, (a) => (answer = a));
      return answer;
    };
    expect(heard(r.t.m.clock)).toEqual(no(1, 'not_started'));
    r.ready();
    const goAt = r.t.pub.endsAt!;
    expect(heard(goAt - 1)).toEqual(no(1, 'not_started'));
    // GO itself is the first moment, even if the clock hasn't looked yet.
    expect(heard(goAt)).toBeNull();
    r.t.m.tick(goAt + 1);
    expect(r.secret.last[r.players[0]]).toBe(1);
  });
});

describe('saving', () => {
  it('answers once the millisecond is over and saved, and not before', () => {
    const r = live(quiz());
    const order: string[] = [];
    const save = r.t.m.onSave!;
    r.t.m.onSave = (input, next) => { order.push('saved'); save(input, next); };
    r.t.m.receive(r.players[0], { ...r.id, stretch: 1, n: 1, at: 4_000, data: { points: 1 } }, r.server(4_000), () => order.push(`answered, live: ${JSON.stringify((r.secret.state as { points: object }).points)}`));
    expect(r.t.m.waitsUntil).toBe(r.server(4_001));
    order.length = 0;
    r.t.m.tick(r.server(4_000));
    r.t.m.tick(r.server(4_001));
    expect(order.at(-2)).toBe('saved');
    expect(order.at(-1)).toBe(`answered, live: {"${r.players[0]}":1}`);
    expect(r.t.m.waitsUntil).toBeNull();
  });

  it('saves the clock at least once in every second, and nothing else while nothing happens', () => {
    const r = live(quiz());
    r.to(3_000);
    const from = r.t.saved.length;
    r.to(13_000);
    const times = r.t.saved.slice(from).map((s) => s.input.now);
    times.forEach((t, i) => i && expect(t - times[i - 1]).toBeLessThanOrEqual(1_000));
    expect(times.length).toBeLessThanOrEqual(11);
    expect(r.t.pub.serverNow - times.at(-1)!).toBeLessThanOrEqual(1_000);
  });

  it('stops exactly a second after saving first failed, whether that takes two seconds or five minutes', () => {
    const states = [2_000, 300_000].map((outage) => silently(() => {
      const r = live(quiz(['individual']));
      const [a, b, c] = r.players;
      const zeroAt = r.mg.zeroAt!;
      const { m } = r.t;
      r.to(4_000);
      expect(r.move(a, { points: 2 }, 4_500)).toEqual(ok(1));
      const save = m.onSave!;
      m.onSave = () => { throw new Error('disk full'); };
      const during = r.send(b, { points: 3 }, { got: 5_000 });
      const before = m.checkpoint();
      for (let t = 5_001; t < 5_000 + outage; t += 100) m.tick(zeroAt + t);
      expect(during.answer).toBeNull();
      expect(m.notSaving).toBe(true);
      expect(m.checkpoint()).toEqual(before);
      // Nothing more is taken, and nobody gets longer to look.
      expect(r.send(c, { points: 9 }, { got: 5_000 + outage, at: 6_000 }).answer).toEqual(no(1, 'save_failed'));
      expect(r.host({ type: 'pause' })).toEqual({ ok: false, error: 'save_failed' });
      expect(m.tvMinigame()).toMatchObject({ view: null, notSaving: true });
      expect(m.privateState(a)!.minigame!.view).toBeNull();
      // Somebody drops out meanwhile, which can't be forgotten.
      m.setPlayerConnected(c, false, zeroAt + 5_000 + outage);
      m.onSave = save;
      m.tick(zeroAt + 5_000 + outage + 1);
      expect(during.answer).toEqual(ok(1));
      expect(m.notSaving).toBe(false);
      expect(r.t.pub).toMatchObject({ paused: true, pauseReason: 'saveFailed', waitingFor: [c] });
      expect(r.mg).toMatchObject({ stage: 'countdown', clock: 6_001, stretch: 2 });
      const { version: _, now: __, pausedAt: ___, ...state } = m.checkpoint();
      return JSON.stringify(state);
    }));
    expect(states[0]).toBe(states[1]);
  });

  it('doesn’t begin late when the countdown couldn’t be saved', () => {
    silently(() => {
      const r = Round.next(Table.open(4, { games: [quiz()], rounds: 10 }));
      r.ready();
      const { m } = r.t;
      const goAt = r.t.pub.endsAt!;
      const save = m.onSave!;
      m.onSave = () => { throw new Error('disk full'); };
      for (let now = goAt; now < goAt + 300_000; now += 100) m.tick(now);
      expect(r.mg.stage).toBe('countdown');
      m.onSave = save;
      m.tick(goAt + 300_000);
      expect(r.t.pub).toMatchObject({ pauseReason: 'saveFailed' });
      expect(r.host({ type: 'resume' })).toEqual({ ok: true });
      expect(r.t.pub.endsAt).toBe(goAt + 303_000);
      r.go();
    });
  });

  it('forgets a failed save once another one works', () => {
    silently(() => {
      const r = live(quiz());
      const { m } = r.t;
      const save = m.onSave!;
      r.to(3_500);
      for (const from of [4_000, 6_000, 8_000]) {
        m.onSave = () => { throw new Error('disk full'); };
        r.send(r.players[0], 0, { got: from });
        for (let t = from + 1; t < from + 900; t += 100) m.tick(r.server(t));
        m.onSave = save;
        m.tick(r.server(from + 950));
      }
      expect(r.mg.stage).toBe('live');
      expect(m.notSaving).toBe(false);
    });
  });
});
