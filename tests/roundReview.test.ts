import { describe, expect, it } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { broken, gates, quiz, reload, Round, silently, type Gates, type Quiz } from './roundGames';
import { Table } from './table';

/** Astra's review of 9836037: every case here failed before its fix. The controls passed. */

const ok = { ok: true };
const open = (game = quiz(['individual'])) => Table.open(4, { games: [game], rounds: 10 });
/** The host goes on without this player, who dropped out at `at`. */
function without(r: Round, player: string, at: number) {
  r.t.m.setPlayerConnected(player, false, r.server(at));
  r.t.m.tick(r.server(at + 1));
  expect(r.host({ type: 'minigameWithout', playerIds: [player] })).toEqual(ok);
  r.go();
}
function back(r: Round, player: string, at: number) {
  r.to(at - 1);
  r.t.m.setPlayerConnected(player, true, r.server(at));
  r.t.m.tick(r.server(at + 1));
  expect(r.mg).toMatchObject({ stage: 'live', without: [] });
}
/** Lets saves fail while `f` runs. */
function failing<T>(t: Table, f: () => T): T {
  const save = t.m.onSave;
  t.m.onSave = () => {
    throw new Error('disk full');
  };
  try {
    return f();
  } finally {
    t.m.onSave = save;
  }
}
/** Everything saved since `from` gives the same match again. */
function replays(t: Table, from: number) {
  const m = new MatchEngine({ roomCode: 'TEST', seed: 1, state: reload(t.saved[from].after), games: t.games });
  for (const { input } of t.saved.slice(from + 1)) expect(m.apply(reload(input))).toEqual(ok);
  expect(m.checkpoint()).toEqual(t.m.checkpoint());
}

describe('1 · somebody who is away takes no part (Q401 A)', () => {
  it('refuses a move while they are away, leaves its number free, and keeps what they had', () => {
    const r = Round.live(open());
    const from = r.t.saved.length - 1;
    const [a, b] = r.players;
    without(r, a, 500);
    expect(r.move(a, { points: 7 }, 1_000)).toEqual({ ok: false, n: 1, error: 'away' });
    expect((r.secret.state as Quiz).points).toEqual({});
    // Somebody who is there is still heard late.
    expect(r.move(b, { points: 1 }, 1_400, { at: 600 })).toEqual({ ok: true, n: 1 });
    back(r, a, 2_200);
    expect(r.move(a, { points: 7 }, 2_300, { n: 1 })).toEqual({ ok: true, n: 1 });
    replays(r.t, from);
  });

  it('never lets them make up for the time away, only play on from their return', () => {
    const r = Round.live(open(gates({ formats: ['individual'] })));
    const [a, b] = r.players;
    const { gates: at } = r.secret.state as Gates;
    const passed = (p: string) => (r.secret.state as Gates).runs[p].passed;
    without(r, a, 500);
    r.to(1_990);
    expect(r.move(b, { x: at[0] }, 1_995)).toMatchObject(ok);
    back(r, a, 2_200);
    const from = r.t.saved.length - 1;
    const late = { ok: false, n: 1, error: 'was_away', saved: true };
    expect(r.move(a, { x: at[0] }, 2_202, { at: 1_990 })).toEqual(late);
    // The same answer again, and the number is used up.
    expect(r.move(a, { x: at[0] }, 2_204, { at: 1_990, n: 1 })).toEqual(late);
    // Away to the end of the millisecond in which they came back.
    expect(r.move(a, { x: at[0] }, 2_206, { at: 2_200, n: 2 })).toEqual({ ...late, n: 2 });
    expect(r.move(a, { x: at[0] }, 2_208, { at: 2_201, n: 3 })).toEqual({ ok: true, n: 3 });
    expect(r.move(a, { x: at[1] }, 3_990, { n: 4 })).toEqual({ ok: true, n: 4 });
    r.to(5_100);
    expect(passed(a)).toEqual([false, true]);
    expect(passed(b)).toEqual([true, false]);
    replays(r.t, from);
  });

  it.each([false, true])('goes by the order within one millisecond, with a save between them: %s', (cut) => {
    const r = Round.live(open());
    const [a] = r.players;
    without(r, a, 500);
    r.to(1_999);
    const { m } = r.t;
    const before = r.send(a, { points: 1 }, { got: 2_000, n: 1 });
    m.setPlayerConnected(a, true, r.server(2_000));
    if (cut) m.tick(r.server(2_000));
    const same = r.send(a, { points: 2 }, { got: 2_000, n: 1 });
    if (cut) m.tick(r.server(2_001));
    const after = r.send(a, { points: 3 }, { got: 2_001, n: 1 });
    m.tick(r.server(2_002));
    expect([before.answer, same.answer, after.answer]).toEqual([{ ok: false, n: 1, error: 'away' }, { ok: false, n: 1, error: 'away' }, { ok: true, n: 1 }]);
    expect((r.secret.state as Quiz).points).toEqual({ [a]: 3 });
  });

  it('still confirms a move from before, and doesn’t count one from before the pause again', () => {
    const r = Round.live(open());
    const [a] = r.players;
    expect(r.move(a, { points: 7 }, 400)).toEqual({ ok: true, n: 1 });
    without(r, a, 500);
    back(r, a, 900);
    expect(r.move(a, { points: 9 }, 902, { at: 450, n: 1 })).toEqual({ ok: false, n: 1, error: 'was_away', saved: true });
    expect((r.secret.state as Quiz).points).toEqual({ [a]: 7 });
  });
});

describe('2 · nothing gets lost when saving fails', () => {
  const counting = () => {
    const r = Round.next(open());
    r.ready();
    return { r, m: r.t.m, goAt: r.t.pub.endsAt! };
  };
  it('remembers that a player dropped out, and doesn’t begin without them', () => {
    silently(() => {
      const { r, m, goAt } = counting();
      const from = r.t.saved.length - 1;
      const [p] = r.players;
      failing(r.t, () => m.setPlayerConnected(p, false, goAt - 300));
      m.tick(goAt + 2);
      expect(r.mg).toMatchObject({ stage: 'countdown', clock: -1 });
      expect(r.t.pub).toMatchObject({ endsAt: null, waitingFor: [p], paused: false });
      m.setPlayerConnected(p, true, goAt + 5_000);
      expect(r.t.pub.endsAt).toBe(goAt + 8_000);
      r.go();
      replays(r.t, from);
    });
  });

  it('remembers it for the host too, and in the right order if they are back already', () => {
    silently(() => {
      const { r, m, goAt } = counting();
      failing(r.t, () => m.setHostConnected(false, goAt - 300));
      m.tick(goAt + 2);
      expect(r.mg.stage).toBe('countdown');
      expect(r.t.pub).toMatchObject({ paused: true, pauseReason: 'hostDisconnected' });
      m.setHostConnected(true, goAt + 100);
      const again = r.t.pub.endsAt!;
      expect(again).toBe(goAt + 3_100);
      const [p] = r.players;
      failing(r.t, () => {
        m.setPlayerConnected(p, false, again - 500);
        m.setPlayerConnected(p, true, again - 200);
      });
      m.tick(again + 2);
      expect(r.t.pub.players.find((x) => x.id === p)!.connected).toBe(true);
      expect(r.t.pub.endsAt).toBe(again - 200 + 3_000);
    });
  });

  it('lets no command overtake it, and works at any other time of the match', () => {
    silently(() => {
      const { r, m, goAt } = counting();
      const [p] = r.players;
      failing(r.t, () => {
        m.setPlayerConnected(p, false, goAt - 300);
        expect(r.host({ type: 'pause' })).toEqual({ ok: false, error: 'save_failed' });
      });
      expect(r.host({ type: 'minigameWithout', playerIds: [p] })).toEqual(ok);
      expect(r.mg.out).toEqual([p]);

      const t = open();
      const { m: board } = t;
      failing(t, () => board.setPlayerConnected('p2', false, board.clock + 10));
      expect(t.pub.players.find((x) => x.id === 'p2')!.connected).toBe(true);
      board.tick(board.clock + 100);
      expect(t.pub.players.find((x) => x.id === 'p2')!.connected).toBe(false);
    });
  });

  const outage = (upTo: number) => {
    const { r, m, goAt } = counting();
    const from = r.t.saved.length - 1;
    failing(r.t, () => {
      for (let late = 0; late <= upTo; late += 100) m.tick(goAt + late);
    });
    return { r, m, goAt, from };
  };
  it.each<[string, (r: Round, now: number) => void]>([
    ['the next look at the clock', (r, now) => void r.t.m.tick(now)],
    ['a command', (r, now) => void r.t.m.hostCommand({ commandId: 'x', command: { type: 'restartMinigame', round: 0, attempt: 1 } }, now)],
    ['a move', (r, now) => r.t.m.receive(r.players[0], { ...r.id, stretch: 1, n: 1, at: 1_050, data: { points: 1 } }, now, (answer) => expect(answer).toMatchObject({ ok: false, error: 'not_started' }))],
    ['a lost connection', (r, now) => r.t.m.setPlayerConnected(r.players[0], false, now)],
  ])('pauses after a second without saves at GO, even if %s is the first that works', (_, first) => {
    silently(() => {
      const { r, m, goAt, from } = outage(900);
      first(r, goAt + 1_050);
      m.tick(goAt + 1_100);
      expect(r.t.pub).toMatchObject({ paused: true, pauseReason: 'saveFailed', endsAt: null });
      expect(r.mg).toMatchObject({ stage: 'countdown', clock: -1 });
      m.setPlayerConnected(r.players[0], true, goAt + 2_000);
      expect(r.host({ type: 'resume' })).toEqual(ok);
      expect(r.t.pub.endsAt).toBe(m.clock + 3_000);
      r.go();
      replays(r.t, from);
    });
  });

  it('begins on time after less than a second', () => {
    silently(() => {
      const { r, m, goAt } = outage(900);
      m.tick(goAt + 950);
      expect(r.mg).toMatchObject({ stage: 'live', zeroAt: goAt });
      m.tick(goAt + 1_100);
      expect(r.t.pub.paused).toBe(false);
    });
  });

  it('doesn’t take one failed press for a long outage', () => {
    silently(() => {
      const { r, m, goAt } = counting();
      m.tick(goAt - 2_900);
      failing(r.t, () => expect(m.hostCommand({ commandId: 'p', command: { type: 'pause' } }, goAt - 2_850)).toEqual({ ok: false, error: 'save_failed' }));
      for (let now = goAt - 2_800; now <= goAt; now += 100) m.tick(now);
      expect(r.mg.stage).toBe('live');
    });
  });

  it('ends the same after two seconds and five minutes, with somebody who left meanwhile', () => {
    const states = [2_000, 300_000].map((length) => silently(() => {
      const { r, m, goAt } = counting();
      failing(r.t, () => {
        for (let now = goAt - 100; now < goAt + length; now += 100) {
          if (now === goAt + 300) m.setPlayerConnected(r.players[1], false, now);
          m.tick(now);
        }
      });
      m.tick(goAt + length);
      expect(r.t.pub).toMatchObject({ pauseReason: 'saveFailed', waitingFor: [r.players[1]] });
      const { version: _, now: __, ...state } = m.checkpoint();
      return state;
    }));
    expect(states[0]).toEqual(states[1]);
  });
});

describe('3 · a view that breaks belongs to its own attempt', () => {
  /** A quiz whose TV breaks while `bad` is set. */
  const fragile = () => {
    const tv = { bad: false };
    const game = broken({
      tvView: () => {
        if (tv.bad) throw new Error('no picture');
        return null;
      },
    }, { formats: ['individual', 'onePerTeam'] });
    return { tv, r: Round.live(open(game)) };
  };
  const once = ({ tv, r }: ReturnType<typeof fragile>) => {
    tv.bad = true;
    expect(r.t.m.tvMinigame()?.view ?? null).toBeNull();
    tv.bad = false;
  };

  it('keeps a decided result, and doesn’t break the next round', () => {
    silently(() => {
      const f = fragile();
      f.r.answer({ [f.r.players[0]]: 2 });
      once(f);
      f.r.pay();
      expect(f.r.t.pub.game!.ended).toBe('won');
      f.r.t.step();
      const next = Round.live(f.r.t);
      next.to(100);
      expect(next.mg).toMatchObject({ stage: 'live', failures: 0 });
    });
  });

  it.each([100, 2_000])('is written down once saving works again after %i ms', (length) => {
    silently(() => {
      const f = fragile();
      const { r } = f;
      const { m } = r.t;
      r.to(1_000);
      const from = r.t.saved.length - 1;
      once(f);
      const zeroAt = r.mg.zeroAt!;
      failing(r.t, () => {
        for (let t = 1_050; t < 1_050 + length; t += 100) m.tick(zeroAt + t);
      });
      expect(r.mg).toMatchObject({ stage: 'live', failures: 0 });
      m.tick(zeroAt + 1_050 + length);
      expect(r.mg).toMatchObject({ stage: 'broken', failures: 1 });
      m.tick(zeroAt + 9_000);
      expect(r.secret.failures).toEqual([{ attempt: 1, where: 'view' }]);
      replays(r.t, from);
    });
  });

  it('isn’t held against the attempt after a restart', () => {
    silently(() => {
      const f = fragile();
      const { r } = f;
      r.to(1_000);
      once(f);
      expect(r.host({ type: 'restartMinigame' })).toMatchObject(ok);
      r.t.m.tick(r.t.m.clock + 1);
      const { attempt } = r.mg;
      if (r.mg.stage === 'broken') expect(r.host({ type: 'restartMinigame' })).toEqual(ok);
      expect(attempt).toBe(2);
      r.ready();
      r.go();
      r.to(500);
      expect(r.mg).toMatchObject({ stage: 'live', failures: 1 });
    });
  });
});
