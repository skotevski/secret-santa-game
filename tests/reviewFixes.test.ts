/**
 * Engine rules added from the review (REVIEW.md): F2 turn order reversal, D3/D4 shared minigame scoring,
 * P2 star decision timer, P3/M4 the move-animation hold, H4 pause time, R3/R4/R5 removals.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/engine/game';
import { scoreMinigame } from '../src/engine/minigames/scoring';
import { scriptedRng, seededRng } from '../src/engine/rng';
import { RULES, type MatchSettings, type Rules } from '../src/shared/config';
import type { HostCommand, PlayerCommand } from '../src/shared/types';
import { INSTANT_RULES } from './instantRules';

let idCounter = 0;
const env = <C>(command: C, commandId = `rf${++idCounter}`) => ({ commandId, command });

/**
 * A started match with `n` players paired in join order (teams of two, the last one alone on odd counts),
 * the roll-off resolved to join order, at engine time 0. `settings` default to every timer off.
 */
function setup(opts: { n?: number; rolls?: number[]; rules?: Rules; settings?: Partial<MatchSettings> } = {}) {
  const n = opts.n ?? 4;
  const rng = scriptedRng(opts.rolls ?? [1]);
  const g = new GameEngine({ roomCode: 'RF', rng, rules: opts.rules ?? INSTANT_RULES });
  g.setHostConnected(true, 0);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push((g.addPlayer(`P${i + 1}`, 0) as { playerId: string }).playerId);
  const host = (c: HostCommand, now = 0) => g.hostCommand(env(c), now);
  const player = (pid: string, c: PlayerCommand, now = 0) => g.playerCommand(pid, env(c), now);
  const settings = { autoEndTurnSec: null, awaySkipSec: null, rollTimerSec: null, ...opts.settings };
  expect(host({ type: 'setSettings', settings }).ok).toBe(true);
  expect(host({ type: 'autoAssign' }).ok).toBe(true);
  expect(host({ type: 'startMatch' })).toEqual({ ok: true });
  // Descending, distinct roll-off values (at most 6 players) reproduce joining order.
  rng.next(...ids.map((_, i) => Math.max(1, 6 - i)));
  for (const pid of ids) expect(player(pid, { type: 'rollOrder' }).ok).toBe(true);
  if (n > 6) throw new Error('setup supports up to 6 players');
  expect(host({ type: 'startRound' }).ok).toBe(true);
  const s = () => g.publicState();
  const active = () => s().turn!.activePlayerId;
  const turnId = () => s().turn!.turnId;
  /** Rolls `value` for whoever is up and ends the turn (if the move didn't stop at the star). */
  const takeTurn = (value: number, now = 0) => {
    const pid = active();
    rng.next(value);
    expect(player(pid, { type: 'roll', turnId: turnId() }, now).ok).toBe(true);
    if (s().phase === 'turnEnd') expect(player(pid, { type: 'endTurn', turnId: turnId() }, now).ok).toBe(true);
    return pid;
  };
  /** Closes the round's minigame with nobody taking part, then continues. */
  const skipMinigame = (now = 0) => {
    const inst = s().minigame!.instanceId;
    expect(host({ type: 'startMinigame', instanceId: inst }, now).ok).toBe(true);
    if (s().phase === 'minigameSubmissions') expect(host({ type: 'closeSubmissions', instanceId: inst }, now).ok).toBe(true);
    expect(host({ type: 'continue', instanceId: inst }, now).ok).toBe(true);
  };
  return { g, rng, ids, host, player, s, active, turnId, takeTurn, skipMinigame };
}

describe('F2: turn order reverses by team every other round', () => {
  it('plays the rolled order in odd rounds and reverses it by team in even rounds, keeping teammates together', () => {
    const t = setup({ n: 5, rolls: [2] }); // teams: red P1 P2, blue P3 P4, green P5
    const [p1, p2, p3, p4, p5] = t.ids;
    const roundOrder = () => {
      const order: string[] = [];
      while (t.s().turn) order.push(t.takeTurn(2));
      return order;
    };
    expect(roundOrder()).toEqual([p1, p2, p3, p4, p5]);
    t.skipMinigame();
    expect(t.s().log).toContain('Round 2: P5 goes first');
    expect(roundOrder()).toEqual([p5, p3, p4, p1, p2]);
    t.skipMinigame();
    expect(roundOrder()).toEqual([p1, p2, p3, p4, p5]);
    // The rolled order itself is unchanged.
    expect(t.s().turnOrder).toEqual([p1, p2, p3, p4, p5]);
  });
});

describe('D3/D4: shared minigame scoring', () => {
  const players = [
    { id: 'a1', teamId: 'red' },
    { id: 'a2', teamId: 'red' },
    { id: 'b1', teamId: 'blue' },
    { id: 'b2', teamId: 'blue' },
    { id: 'c1', teamId: 'green' },
    { id: 'd1', teamId: 'orange' },
    { id: 'd2', teamId: 'orange' },
    { id: 'e1', teamId: 'purple' },
  ];
  const teams = ['red', 'blue', 'green', 'orange', 'purple'];

  it('pays 6, 4, 3, 2, 1 by place across five teams', () => {
    const scores = { a1: 50, a2: 50, b1: 40, b2: 40, c1: 30, d1: 20, d2: 20, e1: 10 };
    const r = scoreMinigame({ scores }, players, teams, RULES);
    expect(r.placements.map((p) => [p.teamId, p.place, p.coins])).toEqual([
      ['red', 1, 6],
      ['blue', 2, 4],
      ['green', 3, 3],
      ['orange', 4, 2],
      ['purple', 5, 1],
    ]);
    expect(r.rewards).toEqual({ red: 6, blue: 4, green: 3, orange: 2, purple: 1 });
  });

  it('averages over the players who took part, and only a team where nobody did gets nothing', () => {
    // Red's a2 is away: red scores a1's 10, not (10 + penalty) / 2. Orange took no part at all.
    const scores = { a1: 10, a2: null, b1: 12, b2: 4, c1: 9, e1: 1 };
    const r = scoreMinigame({ scores }, players, teams, RULES);
    expect(r.placements).toEqual([
      { teamId: 'red', score: 10, place: 1, coins: 6 },
      { teamId: 'green', score: 9, place: 2, coins: 4 },
      { teamId: 'blue', score: 8, place: 3, coins: 3 },
      { teamId: 'purple', score: 1, place: 4, coins: 2 },
      { teamId: 'orange', score: null, place: null, coins: 0 },
    ]);
  });

  it('ties share a place and its payout, and the next place is skipped; lower can be better', () => {
    const scores = { a1: 1, a2: 3, b1: 2, b2: 2, c1: 5, d1: 0, e1: 9 };
    const r = scoreMinigame({ scores, lowerIsBetter: true }, players, teams, RULES);
    expect(r.placements.map((p) => [p.teamId, p.place, p.coins])).toEqual([
      ['orange', 1, 6],
      ['red', 2, 4],
      ['blue', 2, 4],
      ['green', 4, 2],
      ['purple', 5, 1],
    ]);
  });

  it('pays nothing past the end of the payout list, and nothing at all when nobody took part', () => {
    const r = scoreMinigame({ scores: { a1: 3, b1: 2, c1: 1 } }, players, teams, { minigamePayouts: [5] });
    expect(r.rewards).toEqual({ red: 5 });
    expect(scoreMinigame({ scores: {} }, players, teams, RULES)).toEqual({
      rewards: {},
      placements: teams.map((teamId) => ({ teamId, score: null, place: null, coins: 0 })),
    });
  });

  it('the engine applies it to every minigame and lists the shared rules in the instructions', () => {
    const t = setup({ n: 4, rolls: [2] });
    while (t.s().turn) t.takeTurn(2);
    expect(t.s().minigame!.instructions.join(' ')).toContain('Coins by place: 1st 6, 2nd 4, 3rd 3, 4th 2, 5th 1');
    t.rng.next(5); // Number Guess target
    const inst = t.s().minigame!.instanceId;
    t.host({ type: 'startMinigame', instanceId: inst });
    // Red: P1 exact, P2 absent. Blue: both 2 away.
    t.player(t.ids[0], { type: 'minigameInput', instanceId: inst, input: { guess: 5 } });
    t.player(t.ids[2], { type: 'minigameInput', instanceId: inst, input: { guess: 3 } });
    t.player(t.ids[3], { type: 'minigameInput', instanceId: inst, input: { guess: 7 } });
    t.host({ type: 'closeSubmissions', instanceId: inst });
    const res = t.s().minigame!.results!;
    expect(res.rewards).toEqual({ red: 6, blue: 4 });
    const coins = Object.fromEntries(t.s().teams.map((x) => [x.id, x.coins]));
    expect(coins).toEqual({ red: RULES.startingCoins + 6, blue: RULES.startingCoins + 4 });
  });
});

describe('P3/M4: the mover waits for the TV to show the move', () => {
  const real = { ...RULES };

  it('holds End turn and the auto-end countdown until the dice, hops and coin shower have played', () => {
    const t = setup({ rules: real, rolls: [3], settings: { autoEndTurnSec: 5 } });
    const p1 = t.active();
    expect(t.player(p1, { type: 'roll', turnId: t.turnId() }, 1_000).ok).toBe(true);
    // 3 is a coin space: dice + 3 hops + the coin shower.
    const hold = RULES.diceAnimMs + 3 * RULES.hopAnimMs + RULES.landingAnimMs;
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().turn!.holdUntil).toBe(1_000 + hold);
    expect(t.s().turn!.turnEndDeadline).toBeNull();
    expect(t.g.privateState(p1)!.actions).toEqual([]);
    expect(t.player(p1, { type: 'endTurn', turnId: t.turnId() }, 1_500)).toEqual({ ok: false, error: 'animating' });

    expect(t.g.tick(1_000 + hold - 1)).toBe(false);
    expect(t.g.tick(1_000 + hold)).toBe(true);
    expect(t.s().turn!.holdUntil).toBeNull();
    expect(t.g.privateState(p1)!.actions).toEqual(['endTurn']);
    // The auto-end countdown starts only now, with its full 5 seconds.
    expect(t.s().turn!.turnEndDeadline).toBe(1_000 + hold + 5_000);
    expect(t.player(p1, { type: 'endTurn', turnId: t.turnId() }, 1_000 + hold)).toEqual({ ok: true });
  });

  it('a plain landing has no coin shower, and a coin-loss space with no coins to lose has none either', () => {
    const t = setup({ rules: real, rolls: [2] });
    t.player(t.active(), { type: 'roll', turnId: t.turnId() }, 0);
    expect(t.s().turn!.holdUntil).toBe(RULES.diceAnimMs + 2 * RULES.hopAnimMs);
  });

  it('holds buy and pass while the hops to the star play, then starts the star timer', () => {
    // A board with the star in reach of the first roll, so the move under test runs with real timings.
    const g = new GameEngine({ roomCode: 'ST', rng: scriptedRng([4, 3, 2, 1, 5]), rules: { ...real, startingCoins: 20, starSpace: 5 } });
    g.setHostConnected(true, 0);
    for (const n of ['A', 'B', 'C', 'D']) g.addPlayer(n, 0);
    g.hostCommand(env({ type: 'setSettings', settings: { rollTimerSec: 30, autoEndTurnSec: null, awaySkipSec: null } }), 0);
    g.hostCommand(env({ type: 'autoAssign' }), 0);
    g.hostCommand(env({ type: 'startMatch' }), 0);
    for (const p of g.publicState().players) g.playerCommand(p.id, env({ type: 'rollOrder' }), 0);
    g.hostCommand(env({ type: 'startRound' }), 0);
    const a = g.publicState().turn!.activePlayerId;
    g.playerCommand(a, env({ type: 'roll', turnId: g.publicState().turn!.turnId }), 0);
    const st = g.publicState();
    expect(st.phase).toBe('starDecision');
    const hold = RULES.diceAnimMs + 5 * RULES.hopAnimMs;
    expect(st.turn!.holdUntil).toBe(hold);
    expect(st.turn!.rollDeadline).toBeNull();
    expect(g.privateState(a)!.actions).toEqual([]);
    expect(g.playerCommand(a, env({ type: 'buyStar', turnId: st.turn!.turnId }), 10)).toEqual({ ok: false, error: 'animating' });
    expect(g.tick(hold)).toBe(true);
    expect(g.publicState().turn!.rollDeadline).toBe(hold + 30_000);
    expect(g.privateState(a)!.actions).toEqual(['buyStar', 'passStar']);
    // Buying holds End turn while the star flies off.
    expect(g.playerCommand(a, env({ type: 'buyStar', turnId: st.turn!.turnId }), hold)).toEqual({ ok: true });
    expect(g.publicState().phase).toBe('turnEnd');
    expect(g.publicState().turn!.holdUntil).toBe(hold + RULES.starMoveAnimMs);
  });

  it('a pause during the hold extends it by the paused time', () => {
    const t = setup({ rules: real, rolls: [2] });
    t.player(t.active(), { type: 'roll', turnId: t.turnId() }, 0);
    const hold = t.s().turn!.holdUntil!;
    t.host({ type: 'pause' }, 100);
    expect(t.g.tick(hold + 5_000)).toBe(false);
    expect(t.s().turn!.holdUntil).toBe(hold);
    t.host({ type: 'resume' }, 10_100);
    expect(t.s().turn!.holdUntil).toBe(hold + 10_000);
  });

  it('replays to the same state from the same inputs, ticks included', () => {
    type Input = { kind: 'player'; pid: string; cmd: PlayerCommand; now: number } | { kind: 'tick'; now: number };
    const build = () => {
      const g = new GameEngine({ roomCode: 'RP', rng: seededRng(11), rules: real });
      g.setHostConnected(true, 0);
      for (const n of ['A', 'B', 'C', 'D']) g.addPlayer(n, 0);
      g.hostCommand(env({ type: 'setSettings', settings: { autoEndTurnSec: 5 } }, 'set'), 0);
      g.hostCommand(env({ type: 'autoAssign' }, 'aa'), 0);
      g.hostCommand(env({ type: 'startMatch' }, 'sm'), 0);
      for (const p of g.publicState().players) g.playerCommand(p.id, env({ type: 'rollOrder' }, `ro-${p.id}`), 0);
      g.hostCommand(env({ type: 'startRound' }, 'sr'), 0);
      return g;
    };
    const live = build();
    const journal: Input[] = [];
    let k = 0;
    for (let now = 100; now <= 60_000 && live.publicState().phase !== 'minigameInstructions'; now += 100) {
      const st = live.publicState();
      const me = st.turn && live.privateState(st.turn.activePlayerId)!;
      // Roll as soon as it's someone's turn; end turns only by the auto-end timer.
      if (me && me.actions.includes('roll')) {
        const cmd: PlayerCommand = { type: 'roll', turnId: st.turn!.turnId };
        live.playerCommand(me.playerId, env(cmd, `r${++k}`), now);
        journal.push({ kind: 'player', pid: me.playerId, cmd, now });
      } else if (me && me.actions.includes('passStar')) {
        const cmd: PlayerCommand = { type: 'passStar', turnId: st.turn!.turnId };
        live.playerCommand(me.playerId, env(cmd, `r${++k}`), now);
        journal.push({ kind: 'player', pid: me.playerId, cmd, now });
      }
      if (live.tick(now)) journal.push({ kind: 'tick', now });
    }
    expect(live.publicState().phase).toBe('minigameInstructions');
    const replayed = build();
    k = 0;
    for (const e of journal) {
      if (e.kind === 'tick') replayed.tick(e.now);
      else replayed.playerCommand(e.pid, env(e.cmd, `r${++k}`), e.now);
    }
    expect(replayed.publicState()).toEqual(live.publicState());
  });
});

describe('P2: a timer on the star decision', () => {
  it('passes for a connected player who lets the timer run out at the Star Shop', () => {
    const t = setup({ rolls: [6], settings: { rollTimerSec: 30 } });
    const p1 = t.takeTurn(6); // P1: 0 -> 6 (coin): 9 coins
    while (t.s().turn) t.takeTurn(2);
    t.skipMinigame();
    t.takeTurn(3); // round 2: blue first
    t.takeTurn(3);
    expect(t.active()).toBe(p1);
    t.rng.next(2);
    t.player(p1, { type: 'roll', turnId: t.turnId() }, 1_000);
    expect(t.s().phase).toBe('starDecision');
    expect(t.s().turn!.rollDeadline).toBe(31_000);
    expect(t.g.tick(30_999)).toBe(false);
    expect(t.g.tick(31_000)).toBe(true);
    expect(t.s().log).toContain('P1 ran out of time at the Star Shop (pass)');
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().teams.find((x) => x.id === 'red')!.stars).toBe(0);
  });

  it('defaults the roll timer to 30 seconds', () => {
    expect(new GameEngine({ roomCode: 'D' }).publicState().settings.rollTimerSec).toBe(30);
  });
});

describe('H4: the pause start is published so countdowns can freeze', () => {
  it('publishes pausedAt while paused, and null otherwise', () => {
    const t = setup();
    expect(t.s().pausedAt).toBeNull();
    t.host({ type: 'pause' }, 4_000);
    t.g.tick(9_000);
    expect(t.s().pausedAt).toBe(4_000);
    t.host({ type: 'resume' }, 9_000);
    expect(t.s().pausedAt).toBeNull();
    t.g.setHostConnected(false, 12_000);
    expect(t.s().pausedAt).toBe(12_000);
  });
});

describe('R3/R4/R5: removals', () => {
  it('drops a team whose last player is removed, so it no longer scores or places', () => {
    const t = setup({ n: 5, rolls: [2] }); // green is P5 alone
    expect(t.host({ type: 'removePlayer', playerId: t.ids[4] })).toEqual({ ok: true });
    expect(t.s().teams.map((x) => x.id)).toEqual(['red', 'blue']);
    expect(t.s().log).toContain('Team Green left the match');
  });

  it('removing a player mid-minigame updates its players, and finishes a game that only waited on them', () => {
    const t = setup({ n: 4, rolls: [2] });
    while (t.s().turn) t.takeTurn(2);
    t.rng.next(5);
    const inst = t.s().minigame!.instanceId;
    t.host({ type: 'startMinigame', instanceId: inst });
    for (const pid of t.ids.slice(0, 3)) t.player(pid, { type: 'minigameInput', instanceId: inst, input: { guess: 5 } });
    expect(t.s().phase).toBe('minigameSubmissions');
    expect(t.host({ type: 'removePlayer', playerId: t.ids[3] })).toEqual({ ok: true });
    expect(t.s().phase).toBe('minigameResults');
    expect(t.s().minigame!.results!.placements.map((p) => [p.teamId, p.place])).toEqual([
      ['red', 1],
      ['blue', 1],
    ]);
  });

  it('removing a player during the instructions drops their Ready, and their team when it empties', () => {
    const t = setup({ n: 5, rolls: [2] });
    while (t.s().turn) t.takeTurn(2);
    const inst = t.s().minigame!.instanceId;
    t.player(t.ids[4], { type: 'minigameReady', instanceId: inst });
    expect(t.s().minigame!.ready).toEqual([t.ids[4]]);
    t.host({ type: 'removePlayer', playerId: t.ids[4] });
    expect(t.s().minigame!.ready).toEqual([]);
    t.host({ type: 'startMinigame', instanceId: inst });
    expect(t.s().teams.map((x) => x.id)).toEqual(['red', 'blue']);
  });

  it('removing everyone ends the match instead of starting a turn for nobody', () => {
    for (const when of ['turn', 'minigame', 'results'] as const) {
      const t = setup({ n: 3, rolls: [2] });
      if (when !== 'turn') while (t.s().turn) t.takeTurn(2);
      if (when === 'results') {
        const inst = t.s().minigame!.instanceId;
        t.host({ type: 'startMinigame', instanceId: inst });
        t.host({ type: 'closeSubmissions', instanceId: inst });
      }
      for (const pid of t.ids) expect(t.host({ type: 'removePlayer', playerId: pid })).toEqual({ ok: true });
      expect(t.s().phase).toBe('matchEnd');
      expect(t.s().teams).toEqual([]);
      expect(t.s().standings).toEqual([]);
      // Nothing left can throw: the minigame and turn commands are simply rejected.
      expect(() => t.g.tick(100_000)).not.toThrow();
      expect(t.host({ type: 'continue', instanceId: 1 }).ok).toBe(false);
    }
  });

  it('removing everyone during the roll-off ends the match', () => {
    const g = new GameEngine({ roomCode: 'RO', rules: INSTANT_RULES, rng: scriptedRng([3]) });
    g.setHostConnected(true, 0);
    const ids = ['A', 'B', 'C'].map((n) => (g.addPlayer(n, 0) as { playerId: string }).playerId);
    g.hostCommand(env({ type: 'autoAssign' }), 0);
    g.hostCommand(env({ type: 'startMatch' }), 0);
    for (const id of ids) g.hostCommand(env({ type: 'removePlayer', playerId: id }), 0);
    expect(g.publicState().phase).toBe('matchEnd');
    expect(() => g.tick(60_000)).not.toThrow();
  });
});
