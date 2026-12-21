import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/engine/game';
import { MinigameRegistry } from '../src/engine/minigames/registry';
import { tapFrenzy } from '../src/engine/minigames/tapFrenzy';
import { scriptedRng } from '../src/engine/rng';
import { RULES, type Rules } from '../src/shared/config';
import type { HostCommand, PlayerCommand } from '../src/shared/types';
import { INSTANT_RULES } from './instantRules';

let idCounter = 0;
const env = <C>(command: C, commandId = `rt${++idCounter}`) => ({ commandId, command });

/**
 * A started match whose only minigame is Tap Frenzy (bypassing Number Guess entirely), so every round drives
 * straight into the real-time flow under test. `rulesOverride` typically shortens the countdown/duration so
 * the maths in each test stay easy to check by hand.
 */
function setup(n = 4, rulesOverride: Partial<Rules> = {}) {
  const registry = new MinigameRegistry().register(tapFrenzy);
  const rng = scriptedRng([1, 1, 1, 1, 1, 1]);
  const g = new GameEngine({
    roomCode: 'RT',
    rng,
    registry,
    rules: { ...INSTANT_RULES, ...rulesOverride },
  });
  g.setHostConnected(true, 0);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = g.addPlayer(`P${i + 1}`, 0);
    if (!r.ok) throw new Error(r.error);
    ids.push(r.playerId);
  }
  const host = (c: HostCommand, now?: number, id?: string) => g.hostCommand(env(c, id), now);
  const player = (pid: string, c: PlayerCommand, now?: number, id?: string) => g.playerCommand(pid, env(c, id), now);
  expect(host({ type: 'autoAssign' }, 0).ok).toBe(true);
  expect(host({ type: 'startMatch' }, 0)).toEqual({ ok: true });
  // Turn-order roll-off: descending, distinct rolls (no ties, so no extra rng draws) reproduce joining
  // order, leaving the six scripted `1`s untouched for the board rolls the tests actually care about.
  rng.next(...ids.map((_, i) => ids.length - i));
  for (const pid of ids) expect(player(pid, { type: 'rollOrder' }, 0, `ro-${pid}`).ok).toBe(true);
  expect(host({ type: 'startRound' }, 0).ok).toBe(true);
  const s = () => g.publicState();
  const turnId = () => s().turn!.turnId;
  const endTurn = (pid: string, now?: number) => player(pid, { type: 'endTurn', turnId: turnId() }, now);
  const roll = (pid: string, now?: number) => {
    const res = player(pid, { type: 'roll', turnId: turnId() }, now);
    if (res.ok && s().phase === 'turnEnd') endTurn(pid, now);
    return res;
  };
  return { g, ids, host, player, s, roll, endTurn };
}

/** Plays every player's board turn at `now`, landing the engine in `minigameInstructions` for Tap Frenzy. */
function toMinigame(t: ReturnType<typeof setup>, now = 0) {
  for (const id of t.ids) t.roll(id, now);
  expect(t.s().phase).toBe('minigameInstructions');
  return t.s().minigame!.instanceId;
}

const input = (
  t: ReturnType<typeof setup>,
  pid: string,
  instanceId: number,
  taps: number,
  now: number,
  commandId?: string,
) => t.player(pid, { type: 'minigameInput', instanceId, input: { taps } }, now, commandId);

describe('real-time minigame framework (Tap Frenzy)', () => {
  it('counts down, opens a live window, and auto-finishes exactly at endsAt', () => {
    const t = setup(4, { tapFrenzyCountdownMs: 1000, tapFrenzyDurationMs: 2000 });
    const instanceId = toMinigame(t, 0);
    expect(t.host({ type: 'startMinigame', instanceId }, 0)).toEqual({ ok: true });
    const rt = t.s().minigame!.realtime!;
    expect(rt).toEqual({ startsAt: 1000, endsAt: 3000 });
    expect(t.s().phase).toBe('minigameSubmissions');

    // Nothing happens while the countdown is still running or the window is still open.
    expect(t.g.tick(500)).toBe(false);
    expect(t.s().phase).toBe('minigameSubmissions');
    expect(t.g.tick(2999)).toBe(false);
    expect(t.s().phase).toBe('minigameSubmissions');

    // At endsAt (not a moment later) the engine finishes it on its own, no host action needed.
    expect(t.g.tick(3000)).toBe(true);
    expect(t.s().phase).toBe('minigameResults');
  });

  it('rejects input before startsAt and at/after endsAt, by the server clock', () => {
    const t = setup(4, { tapFrenzyCountdownMs: 1000, tapFrenzyDurationMs: 2000 });
    const instanceId = toMinigame(t, 0);
    t.host({ type: 'startMinigame', instanceId }, 0); // startsAt=1000, endsAt=3000

    expect(input(t, t.ids[0], instanceId, 1, 500)).toEqual({ ok: false, error: 'too_early' });
    expect(input(t, t.ids[0], instanceId, 1, 1000)).toEqual({ ok: true }); // exactly startsAt: live
    expect(input(t, t.ids[0], instanceId, 2, 3000)).toEqual({ ok: false, error: 'too_late' }); // exactly endsAt: too late
  });

  it('caps the tap rate to a physically possible pace and never lets a report lower the total', () => {
    const t = setup(4, { tapFrenzyCountdownMs: 0, tapFrenzyDurationMs: 5000, tapFrenzyMaxTapsPerSecond: 10 });
    const instanceId = toMinigame(t, 0);
    t.host({ type: 'startMinigame', instanceId }, 0); // startsAt=0
    const myTaps = () => (t.g.privateState(t.ids[0])!.minigame as { myTaps: number }).myTaps;

    // t=0: cap is grace(3) + ceil(0 * 10) = 3. A report of 5 is clamped down to 3.
    expect(input(t, t.ids[0], instanceId, 5, 0)).toEqual({ ok: true });
    expect(myTaps()).toBe(3);

    // t=500ms: cap is 3 + ceil(0.5 * 10) = 8. A wildly inflated report (1000) is clamped, not trusted outright.
    expect(input(t, t.ids[0], instanceId, 1000, 500)).toEqual({ ok: true });
    expect(myTaps()).toBe(8);

    // A stale/reordered report at or below the current total never lowers it.
    expect(input(t, t.ids[0], instanceId, 1, 600)).toEqual({ ok: true });
    expect(myTaps()).toBe(8);
  });

  it('scores each team by the average taps of the players who took part, including a team of one, and pays by place', () => {
    // teamSize=2 with 5 players makes teams of [2, 2, 1] in join order.
    const t = setup(5, { tapFrenzyCountdownMs: 0, tapFrenzyDurationMs: 5000 });
    const instanceId = toMinigame(t, 0);
    t.host({ type: 'startMinigame', instanceId }, 0);
    const teams = t.s().teams.map((x) => x.id);
    expect(teams).toHaveLength(3);

    input(t, t.ids[0], instanceId, 10, 1000); // team 0, player A: 10 (teammate never reports: didn't take part)
    input(t, t.ids[2], instanceId, 6, 1000); // team 1, player A
    input(t, t.ids[3], instanceId, 4, 1000); // team 1, player B
    input(t, t.ids[4], instanceId, 8, 1000); // team 2: a lone player

    expect(t.host({ type: 'closeSubmissions', instanceId }, 1000)).toEqual({ ok: true });
    expect(t.s().phase).toBe('minigameResults');
    expect(t.s().minigame!.results!.placements).toEqual([
      { teamId: teams[0], score: 10, place: 1, coins: RULES.minigamePayouts[0] }, // 10 over the one who tapped
      { teamId: teams[2], score: 8, place: 2, coins: RULES.minigamePayouts[1] }, // a team of one, same scale
      { teamId: teams[1], score: 5, place: 3, coins: RULES.minigamePayouts[2] }, // (6 + 4) / 2
    ]);
  });

  it('lets the host close submissions early, before the live window would end on its own', () => {
    const t = setup(4, { tapFrenzyCountdownMs: 0, tapFrenzyDurationMs: 10_000 });
    const instanceId = toMinigame(t, 0);
    t.host({ type: 'startMinigame', instanceId }, 0);
    expect(t.s().phase).toBe('minigameSubmissions');
    expect(t.host({ type: 'closeSubmissions', instanceId }, 2000)).toEqual({ ok: true });
    expect(t.s().phase).toBe('minigameResults');
  });

  it('pause freezes the live window, and resume shifts its deadlines forward by the paused duration', () => {
    const t = setup(4, { tapFrenzyCountdownMs: 1000, tapFrenzyDurationMs: 2000 });
    const instanceId = toMinigame(t, 0);
    t.host({ type: 'startMinigame', instanceId }, 0); // startsAt=1000, endsAt=3000

    expect(t.host({ type: 'pause' }, 1500)).toEqual({ ok: true }); // already inside the live window
    expect(t.s().paused).toBe(true);
    // Ticks while paused change nothing, even well past what would have been the original endsAt.
    expect(t.g.tick(4000)).toBe(false);
    expect(t.s().phase).toBe('minigameSubmissions');

    expect(t.host({ type: 'resume' }, 5000)).toEqual({ ok: true }); // paused for 3500ms
    const rt = t.s().minigame!.realtime!;
    expect(rt).toEqual({ startsAt: 4500, endsAt: 6500 });
    expect(t.g.tick(6499)).toBe(false);
    expect(t.g.tick(6500)).toBe(true); // exactly the shifted endsAt
    expect(t.s().phase).toBe('minigameResults');
  });

  it('publishes the same absolute deadlines regardless of when the snapshot is taken, so a reconnect resyncs', () => {
    const t = setup(4, { tapFrenzyCountdownMs: 1000, tapFrenzyDurationMs: 2000 });
    const instanceId = toMinigame(t, 0);
    t.host({ type: 'startMinigame', instanceId }, 0);
    const before = t.s().minigame!.realtime;
    t.g.tick(1800); // time passes, as it would while a phone is offline and reconnecting
    const after = t.s().minigame!.realtime;
    expect(after).toEqual(before);
  });

  it('bounds the dedupe store for high-frequency tap reports instead of growing without limit', () => {
    const t = setup(4, { tapFrenzyCountdownMs: 0, tapFrenzyDurationMs: 60_000 });
    const instanceId = toMinigame(t, 0);
    t.host({ type: 'startMinigame', instanceId }, 0);
    for (let i = 0; i < 300; i++) {
      input(t, t.ids[0], instanceId, i, i * 50, `tap-${i}`);
    }
    const dedupe = (t.g as unknown as { realtimeInputDedupe: Map<string, unknown> }).realtimeInputDedupe;
    expect(dedupe.size).toBeGreaterThan(0);
    expect(dedupe.size).toBeLessThanOrEqual(64);
  });
});
