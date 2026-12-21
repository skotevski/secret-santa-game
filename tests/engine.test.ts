import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/engine/game';
import { scriptedRng } from '../src/engine/rng';
import { RULES, type MatchSettings } from '../src/shared/config';
import type { HostCommand, PlayerCommand } from '../src/shared/types';
import { INSTANT_RULES } from './instantRules';

let idCounter = 0;
const env = <C>(command: C, commandId = `c${++idCounter}`) => ({ commandId, command });

/**
 * Drives the turn-order roll-off so it reproduces joining order, then skips the reveal: `ids.length`
 * must be at most the die's sides (6). Descending values (n, n-1, …, 1), rolled in join order, always
 * resolve to join order regardless of how `autoAssign` paired players into teams — see the engine's
 * `resolveTurnOrder`: a team's rank follows its *highest* roll, and within a team the higher roll goes
 * first, so consecutively-descending rolls in join order can never disagree with join order itself.
 */
function rollOffInJoinOrder(
  rng: ReturnType<typeof scriptedRng>,
  player: (pid: string, c: PlayerCommand, now?: number, id?: string) => unknown,
  host: (c: HostCommand, now?: number, id?: string) => unknown,
  ids: string[],
  now?: number,
) {
  if (ids.length > 6) throw new Error('rollOffInJoinOrder only supports up to 6 players (die sides)');
  rng.next(...ids.map((_, i) => ids.length - i));
  for (const pid of ids) expect((player(pid, { type: 'rollOrder' }, now) as { ok: boolean }).ok).toBe(true);
  expect((host({ type: 'startRound' }, now) as { ok: boolean }).ok).toBe(true);
}

/** Builds a started match with `n` players paired in join order. Die rolls come from `rolls`. */
function setup(n = 4, rolls: number[] = []) {
  const rng = scriptedRng(rolls);
  const g = new GameEngine({ roomCode: 'TEST', rules: INSTANT_RULES, rng });
  g.setHostConnected(true);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = g.addPlayer(`P${i + 1}`);
    if (!r.ok) throw new Error(r.error);
    ids.push(r.playerId);
  }
  const host = (c: HostCommand, id?: string) => g.hostCommand(env(c, id));
  const player = (pid: string, c: PlayerCommand, id?: string) => g.playerCommand(pid, env(c, id));
  expect(host({ type: 'autoAssign' }).ok).toBe(true);
  expect(host({ type: 'startMatch' })).toEqual({ ok: true });
  rollOffInJoinOrder(rng, (pid, c, _now, id) => player(pid, c, id), (c, _now, id) => host(c, id), ids);
  const s = () => g.publicState();
  const team = (tid: string) => s().teams.find((t) => t.id === tid)!;
  const pos = (pid: string) => s().players.find((p) => p.id === pid)!.position;
  const turnId = () => s().turn!.turnId;
  const endTurn = (pid: string) => player(pid, { type: 'endTurn', turnId: turnId() });
  /** Takes a whole turn: rolls, then ends the turn unless the move stopped for a star decision. */
  const roll = (pid: string) => {
    const res = player(pid, { type: 'roll', turnId: turnId() });
    if (res.ok && s().phase === 'turnEnd') endTurn(pid);
    return res;
  };
  /** Whoever's turn it is (turn order reverses by team in even rounds). */
  const active = () => s().turn!.activePlayerId;
  /** The active player rolls exactly `value` (it jumps the scripted queue), then ends the turn as `roll` does. */
  const rollAs = (pid: string, value: number) => {
    expect(active()).toBe(pid);
    rng.next(value);
    return roll(pid);
  };
  /** Every remaining board turn of this round, rolling whatever the script gives. */
  const finishBoard = () => {
    while (s().turn) expect(roll(active()).ok).toBe(true);
  };
  return { g, rng, ids, host, player, s, team, pos, turnId, roll, endTurn, active, rollAs, finishBoard };
}

/**
 * Plays the board part of a round where nobody lands near the star, then finishes the minigame.
 * The default registry now alternates Number Guess and Tap Frenzy by round, so this only drives Number
 * Guess's own input shape; on a Tap Frenzy round it just closes submissions early (nobody taps), same as
 * "nobody answers" for Number Guess: both mean no rewards, which is all these particular tests check.
 */
function playMinigame(t: ReturnType<typeof setup>, guesses: Record<string, number>, target: number) {
  const mg = () => t.s().minigame!;
  expect(t.s().phase).toBe('minigameInstructions');
  const numberGuess = mg().gameId === 'number-guess';
  if (numberGuess) t.rng.next(target);
  expect(t.host({ type: 'startMinigame', instanceId: mg().instanceId }).ok).toBe(true);
  if (numberGuess) {
    for (const [pid, guess] of Object.entries(guesses)) {
      expect(t.player(pid, { type: 'minigameInput', instanceId: mg().instanceId, input: { guess } })).toEqual({ ok: true });
    }
  }
  if (t.s().phase === 'minigameSubmissions') t.host({ type: 'closeSubmissions', instanceId: mg().instanceId });
  expect(t.s().phase).toBe('minigameResults');
  return mg().results!;
}

describe('lobby', () => {
  const lobby = (rolls: number[] = []) => {
    const g = new GameEngine({ roomCode: 'X', rules: INSTANT_RULES, rng: scriptedRng(rolls) });
    g.setHostConnected(true);
    const host = (c: HostCommand) => g.hostCommand(env(c));
    const add = (...names: string[]) => names.map((n) => (g.addPlayer(n) as { playerId: string }).playerId);
    const teamOf = (id: string) => g.publicState().players.find((p) => p.id === id)!.teamId;
    return { g, host, add, teamOf };
  };

  it('validates names and has no player limit', () => {
    const g = new GameEngine({ roomCode: 'X', rules: INSTANT_RULES });
    expect(g.addPlayer('  ')).toEqual({ ok: false, error: 'name_required' });
    expect(g.addPlayer('x'.repeat(17))).toEqual({ ok: false, error: 'name_too_long' });
    expect(g.addPlayer('Ann').ok).toBe(true);
    expect(g.addPlayer('ann')).toEqual({ ok: false, error: 'name_taken' });
    for (let i = 0; i < 24; i++) expect(g.addPlayer(`P${i}`).ok).toBe(true);
    // 25 players make 13 teams: the 12 named ones, then numbered teams.
    const teams = g.publicState().lobbyTeams;
    expect(teams).toHaveLength(13);
    expect(teams[0]).toMatchObject({ id: 'red', name: 'Red' });
    expect(teams[12]).toMatchObject({ id: 'team-13', name: 'Team 13' });
  });

  it('starts with 3+ connected players, at most two per team', () => {
    const { g, host, add } = lobby();
    const start = () => host({ type: 'startMatch' });
    const ids = add('A', 'B');
    expect(start()).toEqual({ ok: false, error: 'not_enough_players' });
    ids.push(...add('C'));
    expect(g.publicState().lobbyTeams.map((t) => t.id)).toEqual(['red', 'blue']);
    expect(start()).toEqual({ ok: false, error: 'unassigned_players' });
    host({ type: 'assignTeam', playerId: ids[0], teamId: 'red' });
    host({ type: 'assignTeam', playerId: ids[1], teamId: 'red' });
    expect(host({ type: 'assignTeam', playerId: ids[2], teamId: 'red' })).toEqual({ ok: false, error: 'team_full' });
    // Three players only make two teams.
    expect(host({ type: 'assignTeam', playerId: ids[2], teamId: 'green' })).toEqual({ ok: false, error: 'unknown_team' });
    host({ type: 'assignTeam', playerId: ids[2], teamId: 'blue' });
    g.setPlayerConnected(ids[2], false);
    expect(start()).toEqual({ ok: false, error: 'players_disconnected' });
    g.setPlayerConnected(ids[2], true);
    expect(start()).toEqual({ ok: true });
    expect(g.publicState().teams.map((t) => [t.id, t.coins, t.stars])).toEqual([
      ['red', RULES.startingCoins, 0],
      ['blue', RULES.startingCoins, 0],
    ]);
    expect(g.publicState().lobbyTeams).toEqual([]);
    expect(g.addPlayer('Late')).toEqual({ ok: false, error: 'match_started' });
  });

  it('spins a random unassigned player onto each team in turn, leaving a team of one for odd counts', () => {
    // Each spin draws an index into the unassigned players (in joining order).
    const { g, host, add, teamOf } = lobby([2, 0, 2, 1, 0]);
    const [a, b, c, d, e] = add('A', 'B', 'C', 'D', 'E');
    expect(g.publicState().lobbyTeams.map((t) => t.id)).toEqual(['red', 'blue', 'green']);
    expect(host({ type: 'spinTeam' })).toEqual({ ok: true });
    expect(g.publicState().lastSpin).toEqual({ spinId: 1, candidates: [a, b, c, d, e], playerId: c, teamId: 'red' });
    host({ type: 'spinTeam' }); // A → blue
    host({ type: 'spinTeam' }); // from B, D, E: E → green
    host({ type: 'spinTeam' }); // from B, D: D → red (second seat)
    host({ type: 'spinTeam' }); // B → blue
    expect(g.publicState().lastSpin).toMatchObject({ spinId: 5, candidates: [b], playerId: b, teamId: 'blue' });
    expect([a, b, c, d, e].map(teamOf)).toEqual(['blue', 'blue', 'red', 'red', 'green']);
    expect(host({ type: 'spinTeam' })).toEqual({ ok: false, error: 'everyone_assigned' });
    expect(host({ type: 'startMatch' })).toEqual({ ok: true });
    expect(g.publicState().teams.map((t) => t.id)).toEqual(['red', 'blue', 'green']);
    expect(g.publicState().lastSpin).toBeNull();
  });

  it('resets teams so the wheel can start over', () => {
    const { g, host, add, teamOf } = lobby([0]);
    const ids = add('A', 'B', 'C', 'D');
    host({ type: 'spinTeam' });
    host({ type: 'spinTeam' });
    expect(host({ type: 'resetTeams' })).toEqual({ ok: true });
    expect(ids.map(teamOf)).toEqual([null, null, null, null]);
    expect(g.publicState().lastSpin).toBeNull();
    host({ type: 'spinTeam' });
    expect(g.publicState().lastSpin).toMatchObject({ spinId: 3, teamId: 'red' });
  });

  it('quick-assigns in joining order into numbered teams beyond the named ones', () => {
    const { g, host, add } = lobby();
    add(...Array.from({ length: 25 }, (_, i) => `P${i}`));
    expect(host({ type: 'autoAssign' })).toEqual({ ok: true });
    expect(host({ type: 'startMatch' })).toEqual({ ok: true });
    const teams = g.publicState().teams;
    expect(teams).toHaveLength(13);
    expect(teams.at(-1)).toMatchObject({ id: 'team-13', name: 'Team 13' });
    expect(g.publicState().players.filter((p) => p.teamId === 'team-13')).toHaveLength(1);
  });
});

describe('debug mode', () => {
  const debugEngine = (rolls: number[] = []) => {
    const rng = scriptedRng(rolls);
    const g = new GameEngine({ roomCode: 'DBG', rules: INSTANT_RULES, rng, debug: true });
    g.setHostConnected(true);
    const host = (c: HostCommand) => g.hostCommand(env(c));
    return { g, host, rng };
  };

  it('is off by default and rejects debug-only commands', () => {
    const g = new GameEngine({ roomCode: 'X', rules: INSTANT_RULES });
    g.setHostConnected(true);
    expect(g.publicState().debug).toBe(false);
    expect(g.hostCommand(env({ type: 'addTestPlayer' }))).toEqual({ ok: false, error: 'debug_only' });
    expect(g.hostCommand(env({ type: 'actAs', playerId: 'p1', command: { type: 'roll', turnId: 1 } }))).toEqual({
      ok: false,
      error: 'debug_only',
    });
  });

  it('starts with one player on a team of one', () => {
    const { g, host } = debugEngine();
    expect(g.publicState().debug).toBe(true);
    expect(host({ type: 'startMatch' })).toEqual({ ok: false, error: 'no_players' });
    g.addPlayer('Solo');
    expect(host({ type: 'startMatch' })).toEqual({ ok: false, error: 'unassigned_players' });
    host({ type: 'autoAssign' });
    expect(host({ type: 'startMatch' })).toEqual({ ok: true });
    expect(g.publicState().teams.map((t) => t.id)).toEqual(['red']);
  });

  it('allows uneven teams and offline test players, and the host can play their turns', () => {
    const { g, host, rng } = debugEngine([4]);
    const me = (g.addPlayer('Me') as { playerId: string }).playerId;
    expect(host({ type: 'addTestPlayer' })).toEqual({ ok: true });
    expect(host({ type: 'addTestPlayer' })).toEqual({ ok: true });
    const players = g.publicState().players;
    expect(players.map((p) => [p.name, p.connected])).toEqual([
      ['Me', true],
      ['Test 1', false],
      ['Test 2', false],
    ]);
    host({ type: 'autoAssign' });
    expect(host({ type: 'startMatch' })).toEqual({ ok: true });
    expect(g.publicState().teams.map((t) => t.id)).toEqual(['red', 'blue']);
    // Turn-order roll-off: nobody has a phone, so the host rolls for everyone (descending, so the
    // final order comes out as joining order: Me, Test 1, Test 2).
    expect(g.publicState().phase).toBe('turnOrder');
    rng.next(3, 2, 1);
    for (const p of players) {
      expect(host({ type: 'actAs', playerId: p.id, command: { type: 'rollOrder' } })).toEqual({ ok: true });
    }
    expect(g.publicState().turnOrder).toEqual(players.map((p) => p.id));
    expect(host({ type: 'startRound' })).toEqual({ ok: true });
    // Me's turn, played by the host.
    const turnId = g.publicState().turn!.turnId;
    expect(host({ type: 'actAs', playerId: me, command: { type: 'roll', turnId } })).toEqual({ ok: true });
    expect(g.publicState().players.find((p) => p.id === me)!.position).toBe(4);
    expect(host({ type: 'actAs', playerId: me, command: { type: 'endTurn', turnId } })).toEqual({ ok: true });
    // Normal turn rules still apply to actAs.
    const next = g.publicState().turn!;
    expect(host({ type: 'actAs', playerId: me, command: { type: 'roll', turnId: next.turnId } })).toEqual({
      ok: false,
      error: 'not_your_turn',
    });
  });
});

describe('board turns', () => {
  it('waits for the player to end their turn after moving', () => {
    const t = setup(4, [2]);
    const [p1, p2] = t.ids;
    const tid = t.turnId();
    expect(t.player(p1, { type: 'roll', turnId: tid })).toEqual({ ok: true });
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().turn!.activePlayerId).toBe(p1);
    expect(t.g.privateState(p1)!.actions).toEqual(['endTurn']);
    expect(t.g.privateState(p2)!.actions).toEqual([]);
    expect(t.player(p1, { type: 'roll', turnId: tid })).toEqual({ ok: false, error: 'wrong_phase' });
    expect(t.player(p2, { type: 'endTurn', turnId: tid })).toEqual({ ok: false, error: 'not_your_turn' });
    expect(t.player(p1, { type: 'endTurn', turnId: tid + 1 })).toEqual({ ok: false, error: 'stale' });
    expect(t.player(p1, { type: 'endTurn', turnId: tid }, 'end')).toEqual({ ok: true });
    expect(t.player(p1, { type: 'endTurn', turnId: tid }, 'end')).toEqual({ ok: true, duplicate: true });
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.s().turn!.activePlayerId).toBe(p2);
  });

  it('starts the minigame only once the last player ends their turn', () => {
    const t = setup(4, [1]);
    for (const id of t.ids.slice(0, 3)) t.roll(id);
    const last = t.ids[3];
    expect(t.player(last, { type: 'roll', turnId: t.turnId() }).ok).toBe(true);
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().minigame).toBeNull();
    expect(t.endTurn(last).ok).toBe(true);
    expect(t.s().phase).toBe('minigameInstructions');
  });

  it('lets the host end a waiting turn, and skipping a star decision finishes the whole turn', () => {
    const t = setup(4, [1]);
    t.player(t.ids[0], { type: 'roll', turnId: t.turnId() });
    t.host({ type: 'pause' });
    expect(t.endTurn(t.ids[0])).toEqual({ ok: false, error: 'paused' });
    t.host({ type: 'resume' });
    expect(t.host({ type: 'skipTurn', turnId: t.turnId() })).toEqual({ ok: true });
    expect(t.s().turn!.activePlayerId).toBe(t.ids[1]);
    expect(t.s().log.at(-1)).toBe("P1's turn was ended by the host");
  });

  it('gives each player one turn per round in joining order, then a minigame', () => {
    const t = setup(4, [1, 1, 1, 1]);
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      order.push(t.s().turn!.activePlayerId);
      expect(t.roll(t.s().turn!.activePlayerId).ok).toBe(true);
    }
    expect(order).toEqual(t.ids);
    expect(t.s().phase).toBe('minigameInstructions');
    expect(t.s().round).toBe(1);
  });

  it('awards coins on 3, 6 and 9 only when landing', () => {
    const t = setup(4, [3, 5, 2, 5]);
    t.roll(t.ids[0]); // lands 3 (coin): +3
    t.roll(t.ids[1]); // passes 3, lands 5 (plain): no change
    expect(t.team('red').coins).toBe(RULES.startingCoins + RULES.coinSpaceReward);
    t.roll(t.ids[2]); // lands 2 (plain)
    t.roll(t.ids[3]); // lands 5 (plain)
    expect(t.team('blue').coins).toBe(RULES.startingCoins);
  });

  it('loses coins on red spaces when landing, but never below zero', () => {
    // loseSpaces are [4, 7, 10]; coinSpaces [3, 6, 9] are only crossed, never landed on, below.
    const t = setup(4, [4, 4, 2, 2]);
    t.roll(t.ids[0]); // P1: 0 -> 4 (lose, crossing coin space 3 on the way): startingCoins - 3
    expect(t.team('red').coins).toBe(RULES.startingCoins - RULES.loseSpaceAmount);
    t.roll(t.ids[1]); // P2: 0 -> 4 (lose): another -3
    expect(t.team('red').coins).toBe(Math.max(0, RULES.startingCoins - 2 * RULES.loseSpaceAmount));
    t.roll(t.ids[2]); // P3, P4 (blue): harmless plain landings
    t.roll(t.ids[3]);
    expect(t.team('blue').coins).toBe(RULES.startingCoins);
    playMinigame(t, {}, 5);
    t.host({ type: 'continue', instanceId: t.s().minigame!.instanceId });
    // Round 2 starts with blue (even rounds reverse the order by team): plain landings at 5.
    t.rollAs(t.ids[2], 3);
    t.rollAs(t.ids[3], 3);
    // P1: 4 -> 7 (lose again). Red is already at 0 (or below the loss amount): clamped, not negative.
    t.rollAs(t.ids[0], 3);
    expect(t.team('red').coins).toBe(0);
  });

  it('keeps the first three spaces after START free of coin-loss spaces', () => {
    for (const space of [1, 2, 3]) expect(RULES.loseSpaces).not.toContain(space);
  });

  it('passes over an unaffordable star without stopping, and the final landing space still applies', () => {
    // Starting coins are below the star cost, so a fresh team can't buy on its very first encounter.
    const t = setup(4, [5, 2, 2, 2]);
    expect(RULES.startingCoins).toBeLessThan(RULES.starCost);
    t.roll(t.ids[0]); // P1: 0 -> 5 (plain)
    const coins = RULES.startingCoins;
    expect(t.team('red').coins).toBe(coins);
    t.roll(t.ids[1]); // P2-4: harmless plain landings
    t.roll(t.ids[2]);
    t.roll(t.ids[3]);
    playMinigame(t, {}, 5);
    t.host({ type: 'continue', instanceId: t.s().minigame!.instanceId });
    // Round 2 starts with blue.
    t.rollAs(t.ids[2], 3);
    t.rollAs(t.ids[3], 3);
    // P1: 5 -> 11, crossing the coin space at 6, the lose space at 7, the star at 8 (unaffordable: no stop),
    // and 9 and 10, landing on the plain space 11. Only the final landing space (11, plain) applies.
    expect(coins).toBeLessThan(RULES.starCost);
    expect(t.rollAs(t.ids[0], 6).ok).toBe(true);
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.pos(t.ids[0])).toBe(11);
    expect(t.team('red').coins).toBe(coins);
    expect(t.team('red').stars).toBe(0);
    expect(t.s().log.some((l) => l.includes('needs') && l.includes('coins for a star'))).toBe(true);
    expect(t.s().starSpace).toBe(RULES.starSpace);
  });

  describe('buying relocates the star', () => {
    /** Gets P1's team to `RULES.starCost + 1` coins and lands them exactly on the (still-starting) star space. */
    function reachStarAffordably() {
      const t = setup(4, [RULES.coinSpaces[1], 2, 1, 2]);
      t.roll(t.ids[0]); // P1: 0 -> a coin space: startingCoins + reward
      t.roll(t.ids[1]); // P2: 0 -> 2 (plain)
      t.roll(t.ids[2]); // P3: 0 -> 1 (plain)
      t.roll(t.ids[3]); // P4: 0 -> 2 (plain)
      playMinigame(t, {}, 5);
      t.host({ type: 'continue', instanceId: t.s().minigame!.instanceId });
      // Round 2 starts with blue: P3 1 -> 3 (coin), P4 2 -> 5 (plain).
      t.rollAs(t.ids[2], 2);
      t.rollAs(t.ids[3], 3);
      // P1: coin space -> star space exactly.
      const tid = t.turnId();
      expect(t.active()).toBe(t.ids[0]);
      t.rng.next(RULES.starSpace - RULES.coinSpaces[1]);
      expect(t.player(t.ids[0], { type: 'roll', turnId: tid }).ok).toBe(true);
      expect(t.s().phase).toBe('starDecision');
      expect(t.pos(t.ids[0])).toBe(RULES.starSpace);
      return { t, tid, coinsBeforeBuy: t.team('red').coins };
    }

    it('never to the start space, the old star space, or a space directly beside it, deterministically', () => {
      const { t, tid, coinsBeforeBuy } = reachStarAffordably();
      // Excluding {0, 7, 8, 9}, the candidate pool in join order is [1, 2, 3, 4, 5, 6, 10, 11]; index 3 -> 4.
      t.rng.next(3);
      expect(t.player(t.ids[0], { type: 'buyStar', turnId: tid }).ok).toBe(true);
      expect(t.team('red').coins).toBe(coinsBeforeBuy - RULES.starCost);
      expect(t.team('red').stars).toBe(1);
      expect(t.s().starSpace).toBe(4);
      expect([0, 7, 8, 9]).not.toContain(t.s().starSpace);
      // The move had 0 steps left (an exact landing), so the turn is over.
      expect(t.s().phase).toBe('turnEnd');
    });

    it('does not relocate (or spend coins) when the team passes instead', () => {
      const { t, tid, coinsBeforeBuy } = reachStarAffordably();
      expect(t.player(t.ids[0], { type: 'passStar', turnId: tid }).ok).toBe(true);
      expect(t.team('red').coins).toBe(coinsBeforeBuy);
      expect(t.team('red').stars).toBe(0);
      expect(t.s().starSpace).toBe(RULES.starSpace);
    });

    it('offers the decision again at the relocated space, for any team that reaches it', () => {
      // P1 buys and the star relocates to space 5 (pool [1, 2, 3, 4, 5, 6, 10, 11], index 4).
      const { t, tid } = reachStarAffordably();
      t.rng.next(4);
      t.player(t.ids[0], { type: 'buyStar', turnId: tid });
      t.endTurn(t.ids[0]);
      expect(t.s().starSpace).toBe(5);
      // P2 (red, same team): 2 -> 3, a coin space.
      t.rollAs(t.ids[1], 1);
      playMinigame(t, {}, 5);
      t.host({ type: 'continue', instanceId: t.s().minigame!.instanceId });
      // Round 3 (two teams: red first again): P1 8 -> 9, P2 3 -> 4.
      t.rollAs(t.ids[0], 1);
      t.rollAs(t.ids[1], 1);
      // P3 (blue, 9 coins): 3 -> 5, landing exactly on the relocated star, affordably.
      expect(t.team('blue').coins).toBeGreaterThanOrEqual(RULES.starCost);
      const tid2 = t.turnId();
      t.rng.next(2);
      expect(t.player(t.ids[2], { type: 'roll', turnId: tid2 }).ok).toBe(true);
      expect(t.s().phase).toBe('starDecision');
      expect(t.pos(t.ids[2])).toBe(5);
      const blueCoins = t.team('blue').coins;
      // Passing leaves the relocated star exactly where it is.
      expect(t.player(t.ids[2], { type: 'passStar', turnId: tid2 }).ok).toBe(true);
      expect(t.team('blue').coins).toBe(blueCoins);
      expect(t.s().starSpace).toBe(5);
    });
  });

  it('ends after three rounds and ranks by stars then coins with shared places', () => {
    const t = setup(6, [1]);
    for (let round = 1; round <= 3; round++) {
      t.finishBoard();
      // Nobody answers: no coins.
      const res = playMinigame(t, {}, 5);
      expect(res.rewards).toEqual({});
      t.host({ type: 'continue', instanceId: t.s().minigame!.instanceId });
    }
    const s = t.s();
    expect(s.phase).toBe('matchEnd');
    // Everyone ends round 3 on space 3 → every team gains 6 coins, all tied.
    expect(s.standings!.map((x) => x.place)).toEqual([1, 1, 1]);
  });
});

describe('number guessing', () => {
  it('scores distance averaged over the teammates who answered, and pays tied teams the same place', () => {
    const t = setup(6, [1, 1, 1, 1, 1, 1]);
    for (const id of t.ids) t.roll(id);
    const [a1, a2, b1, b2, c1, c2] = t.ids;
    // target 6, averaged per team over who answered: red 5,7 → (1+1)/2 = 1; blue 6,8 → (0+2)/2 = 1;
    // green 6 and no answer → 0 (the missing teammate doesn't count against them).
    const res = playMinigame(t, { [a1]: 5, [a2]: 7, [b1]: 6, [b2]: 8, [c1]: 6 }, 6);
    expect(res.placements).toEqual([
      { teamId: 'green', score: 0, place: 1, coins: RULES.minigamePayouts[0] },
      { teamId: 'red', score: 1, place: 2, coins: RULES.minigamePayouts[1] },
      { teamId: 'blue', score: 1, place: 2, coins: RULES.minigamePayouts[1] },
    ]);
    expect(res.rewards).toEqual({ green: 6, red: 4, blue: 4 });
    expect((res.details as { guesses: Record<string, number | null> }).guesses[c2]).toBeNull();
    // Everyone rolled onto space 1 (plain), so coins are the starting coins plus the payout.
    expect(t.team('green').coins).toBe(RULES.startingCoins + 6);
    expect(t.team('red').coins).toBe(RULES.startingCoins + 4);
    expect(t.team('blue').coins).toBe(RULES.startingCoins + 4);
  });

  it('auto-reveals when everyone has answered, and answers are final and validated', () => {
    const t = setup(4, [1, 1, 1, 1]);
    for (const id of t.ids) t.roll(id);
    t.rng.push(3);
    const inst = t.s().minigame!.instanceId;
    t.host({ type: 'startMinigame', instanceId: inst });
    const input = (pid: string, guess: unknown) => t.player(pid, { type: 'minigameInput', instanceId: inst, input: { guess } });
    expect(input(t.ids[0], 0)).toEqual({ ok: false, error: 'invalid_input' });
    expect(input(t.ids[0], 11)).toEqual({ ok: false, error: 'invalid_input' });
    expect(input(t.ids[0], 2.5)).toEqual({ ok: false, error: 'invalid_input' });
    expect(input(t.ids[0], '3')).toEqual({ ok: false, error: 'invalid_input' });
    expect(input(t.ids[0], 3)).toEqual({ ok: true });
    expect(input(t.ids[0], 4)).toEqual({ ok: false, error: 'already_submitted' });
    expect(t.s().phase).toBe('minigameSubmissions');
    input(t.ids[1], 3);
    input(t.ids[2], 3);
    input(t.ids[3], 10);
    expect(t.s().phase).toBe('minigameResults');
    // Red (both exact) places 1st, blue (0 and 7 → 3.5) 2nd.
    expect(t.team('red').coins).toBe(RULES.startingCoins + RULES.minigamePayouts[0]);
    expect(t.team('blue').coins).toBe(RULES.startingCoins + RULES.minigamePayouts[1]);
  });

  it('never leaks the target or other guesses before results', () => {
    const t = setup(4, [1, 1, 1, 1]);
    for (const id of t.ids) t.roll(id);
    t.rng.push(7);
    const inst = t.s().minigame!.instanceId;
    t.host({ type: 'startMinigame', instanceId: inst });
    t.player(t.ids[0], { type: 'minigameInput', instanceId: inst, input: { guess: 9 } });
    const pub = JSON.stringify(t.s());
    expect(pub).not.toMatch(/"target"/);
    expect(pub).not.toMatch(/"guesses"/);
    expect(t.g.privateState(t.ids[0])!.minigame).toMatchObject({ myGuess: 9 });
    expect(t.g.privateState(t.ids[1])!.minigame).toMatchObject({ myGuess: null });
    expect(JSON.stringify(t.g.privateState(t.ids[1]))).not.toContain('9');
  });
});

describe('command safety', () => {
  it('rejects wrong actor, stale turn ids, wrong phase, malformed and unknown commands', () => {
    const t = setup(4, [2, 2]);
    const tid = t.turnId();
    const before = JSON.stringify(t.s());
    expect(t.player(t.ids[1], { type: 'roll', turnId: tid })).toEqual({ ok: false, error: 'not_your_turn' });
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid + 5 })).toEqual({ ok: false, error: 'stale' });
    expect(t.player(t.ids[0], { type: 'buyStar', turnId: tid })).toEqual({ ok: false, error: 'wrong_phase' });
    expect(t.player('nobody', { type: 'roll', turnId: tid })).toEqual({ ok: false, error: 'unknown_player' });
    expect(t.g.playerCommand(t.ids[0], { commandId: '', command: { type: 'roll', turnId: tid } })).toEqual({ ok: false, error: 'malformed' });
    expect(t.g.playerCommand(t.ids[0], { commandId: 'z', command: null as never })).toEqual({ ok: false, error: 'malformed' });
    expect(t.player(t.ids[0], { type: 'hack' } as never)).toEqual({ ok: false, error: 'unknown_command' });
    expect(JSON.stringify(t.s())).toBe(before);
    // A delayed roll from the previous turn cannot move the next player.
    t.roll(t.ids[0]);
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid })).toEqual({ ok: false, error: 'stale' });
    expect(t.player(t.ids[1], { type: 'roll', turnId: tid })).toEqual({ ok: false, error: 'stale' });
  });

  it('applies a repeated command id only once', () => {
    const t = setup(4, [3, 3]);
    const tid = t.turnId();
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid }, 'same')).toEqual({ ok: true });
    const v = t.g.version;
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid }, 'same')).toEqual({ ok: true, duplicate: true });
    expect(t.g.version).toBe(v);
    expect(t.pos(t.ids[0])).toBe(3);
    expect(t.team('red').coins).toBe(RULES.startingCoins + RULES.coinSpaceReward);
  });

  it('keeps command ids separate per actor', () => {
    const t = setup(4, [1, 1]);
    expect(t.player(t.ids[0], { type: 'roll', turnId: t.turnId() }, 'x')).toEqual({ ok: true });
    expect(t.endTurn(t.ids[0]).ok).toBe(true);
    expect(t.player(t.ids[1], { type: 'roll', turnId: t.turnId() }, 'x')).toEqual({ ok: true });
  });
});

describe('host controls', () => {
  it('pause blocks gameplay; resume allows it', () => {
    const t = setup(4, [1]);
    expect(t.host({ type: 'pause' }).ok).toBe(true);
    expect(t.s().paused).toBe(true);
    expect(t.g.privateState(t.ids[0])!.actions).toEqual([]);
    expect(t.roll(t.ids[0])).toEqual({ ok: false, error: 'paused' });
    expect(t.host({ type: 'skipTurn', turnId: t.turnId() })).toEqual({ ok: false, error: 'paused' });
    expect(t.host({ type: 'resume' }).ok).toBe(true);
    expect(t.roll(t.ids[0]).ok).toBe(true);
  });

  it('host disconnect pauses an active match until the host returns', () => {
    const t = setup(4, [1]);
    t.g.setHostConnected(false);
    expect(t.s()).toMatchObject({ paused: true, pauseReason: 'hostDisconnected' });
    expect(t.roll(t.ids[0])).toEqual({ ok: false, error: 'paused' });
    t.g.setHostConnected(true);
    expect(t.s().paused).toBe(false);
    expect(t.roll(t.ids[0]).ok).toBe(true);
  });

  it('host disconnect does not pause the lobby', () => {
    const g = new GameEngine({ roomCode: 'X', rules: INSTANT_RULES });
    expect(g.publicState().paused).toBe(false);
  });

  it('skip before roll forfeits the turn', () => {
    const t = setup(4, [2]);
    t.g.setPlayerConnected(t.ids[0], false);
    expect(t.s().turn!.activePlayerId).toBe(t.ids[0]);
    expect(t.host({ type: 'skipTurn', turnId: t.turnId() }).ok).toBe(true);
    expect(t.pos(t.ids[0])).toBe(0);
    expect(t.s().turn!.activePlayerId).toBe(t.ids[1]);
  });

  it('skipping a star decision passes and finishes the rolled movement', () => {
    const t = setup(4, [6, 2, 2, 2]);
    t.roll(t.ids[0]); // P1: 0 -> 6 (coin): startingCoins + reward
    for (const id of t.ids.slice(1)) t.roll(id); // P2-4: harmless plain landings
    playMinigame(t, {}, 5);
    t.host({ type: 'continue', instanceId: t.s().minigame!.instanceId });
    t.rollAs(t.ids[2], 3); // round 2 starts with blue
    t.rollAs(t.ids[3], 3);
    // P1 rolls 5 from 6: passes the star at 8 (affordable, 3 steps left), then 9 and 10 on
    // the way to 11 (plain) — passing through doesn't trigger their landing effects, only 11's does.
    t.rng.next(5);
    t.roll(t.ids[0]);
    expect(t.s().phase).toBe('starDecision');
    const stale = t.turnId();
    expect(t.host({ type: 'skipTurn', turnId: stale }).ok).toBe(true);
    expect(t.pos(t.ids[0])).toBe(11);
    expect(t.team('red').stars).toBe(0);
    expect(t.team('red').coins).toBe(RULES.startingCoins + RULES.coinSpaceReward);
    expect(t.s().starSpace).toBe(RULES.starSpace);
    expect(t.host({ type: 'skipTurn', turnId: stale })).toEqual({ ok: false, error: 'stale' });
  });

  it('closing submissions pays nothing to a team where nobody answered', () => {
    const t = setup(4, [1, 1, 1, 1]);
    for (const id of t.ids) t.roll(id);
    // Only P1 answers, 0 away from the target: red is scored on P1 alone; blue didn't take part.
    const res = playMinigame(t, { [t.ids[0]]: 5 }, 5);
    expect(res.placements).toEqual([
      { teamId: 'red', score: 0, place: 1, coins: RULES.minigamePayouts[0] },
      { teamId: 'blue', score: null, place: null, coins: 0 },
    ]);
    expect(res.rewards).toEqual({ red: RULES.minigamePayouts[0] });
  });

  it('stale minigame ids cannot close or continue a later minigame', () => {
    const t = setup(4, [1]);
    for (const id of t.ids) t.roll(id);
    const first = t.s().minigame!.instanceId;
    playMinigame(t, {}, 5);
    t.host({ type: 'continue', instanceId: first });
    t.finishBoard();
    expect(t.host({ type: 'startMinigame', instanceId: first })).toEqual({ ok: false, error: 'stale' });
  });
});

describe('rules config', () => {
  it('uses the documented defaults', () => {
    expect(RULES).toMatchObject({
      boardSize: 12,
      starSpace: 8,
      starCost: 8,
      startingCoins: 6,
      rounds: 3,
      coinSpaces: [3, 6, 9],
      loseSpaces: [4, 7, 10],
      loseSpaceAmount: 3,
    });
    // Starting below the star cost is the point: nobody can buy a star before earning anything.
    expect(RULES.startingCoins).toBeLessThan(RULES.starCost);
  });
});

describe('game clock', () => {
  it('takes time only from its inputs and never runs backwards', () => {
    const g = new GameEngine({ roomCode: 'CLK', rules: INSTANT_RULES });
    expect(g.clock).toBe(0);
    g.addPlayer('Ann', 1_000);
    expect(g.clock).toBe(1_000);
    g.setHostConnected(true, 500);
    expect(g.clock).toBe(1_000);
    g.hostCommand(env({ type: 'autoAssign' }), 2_000);
    expect(g.clock).toBe(2_000);
  });

  it('tick advances the clock and reports whether anything changed', () => {
    const g = new GameEngine({ roomCode: 'CLK', rules: INSTANT_RULES });
    expect(g.tick(5_000)).toBe(false);
    expect(g.clock).toBe(5_000);
  });
});

describe('pacing settings', () => {
  /** A started match with `n` players, explicit `now` on every command so deadlines are exact. */
  function setupTimed(n = 4, rolls: number[] = [], settings: Partial<MatchSettings> = {}) {
    const rng = scriptedRng(rolls);
    const g = new GameEngine({ roomCode: 'CLK', rules: INSTANT_RULES, rng });
    g.setHostConnected(true, 0);
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const r = g.addPlayer(`P${i + 1}`, 0);
      if (!r.ok) throw new Error(r.error);
      ids.push(r.playerId);
    }
    const host = (c: HostCommand, now?: number, id?: string) => g.hostCommand(env(c, id), now);
    const player = (pid: string, c: PlayerCommand, now?: number, id?: string) => g.playerCommand(pid, env(c, id), now);
    // The roll timer (on by default) stays off unless a test asks for it, so it never fires unseen.
    expect(host({ type: 'setSettings', settings: { rollTimerSec: null, ...settings } }, 0).ok).toBe(true);
    expect(host({ type: 'autoAssign' }, 0).ok).toBe(true);
    expect(host({ type: 'startMatch' }, 0)).toEqual({ ok: true });
    rollOffInJoinOrder(rng, player, host, ids, 0);
    const s = () => g.publicState();
    const turnId = () => s().turn!.turnId;
    return { g, rng, ids, host, player, s, turnId };
  }

  it('settings default to the documented values, and rejects settings outside the lobby and out of range', () => {
    const g = new GameEngine({ roomCode: 'X', rules: INSTANT_RULES });
    g.setHostConnected(true, 0);
    expect(g.publicState().settings).toEqual({ rounds: 3, autoEndTurnSec: 10, awaySkipSec: 30, rollTimerSec: 30 });
    const host = (c: HostCommand) => g.hostCommand(env(c), 0);
    expect(host({ type: 'setSettings', settings: { rounds: 0 } })).toEqual({ ok: false, error: 'invalid_settings' });
    expect(host({ type: 'setSettings', settings: { rounds: 11 } })).toEqual({ ok: false, error: 'invalid_settings' });
    expect(host({ type: 'setSettings', settings: { autoEndTurnSec: 7 as never } })).toEqual({ ok: false, error: 'invalid_settings' });
    expect(host({ type: 'setSettings', settings: { awaySkipSec: 99 as never } })).toEqual({ ok: false, error: 'invalid_settings' });
    expect(host({ type: 'setSettings', settings: { rollTimerSec: 1 as never } })).toEqual({ ok: false, error: 'invalid_settings' });
    // Rejected attempts never change anything.
    expect(g.publicState().settings).toEqual({ rounds: 3, autoEndTurnSec: 10, awaySkipSec: 30, rollTimerSec: 30 });
    expect(host({ type: 'setSettings', settings: { rounds: 5, autoEndTurnSec: null } })).toEqual({ ok: true });
    expect(g.publicState().settings).toEqual({ rounds: 5, autoEndTurnSec: null, awaySkipSec: 30, rollTimerSec: 30 });

    g.addPlayer('A', 0);
    g.addPlayer('B', 0);
    g.addPlayer('C', 0);
    g.hostCommand(env({ type: 'autoAssign' }), 0);
    expect(g.hostCommand(env({ type: 'startMatch' }), 0)).toEqual({ ok: true });
    expect(g.hostCommand(env({ type: 'setSettings', settings: { rounds: 2 } }), 0)).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('auto end turn fires exactly at the deadline, not before, and only once', () => {
    const t = setupTimed(4, [2], { autoEndTurnSec: 5 });
    const tid = t.turnId();
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid }, 1_000)).toEqual({ ok: true });
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().turn!.turnEndDeadline).toBe(6_000);

    expect(t.g.tick(5_999)).toBe(false);
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().turn!.activePlayerId).toBe(t.ids[0]);

    expect(t.g.tick(6_000)).toBe(true);
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.s().turn!.activePlayerId).toBe(t.ids[1]);
    expect(t.s().log.at(-1)).toBe("P1's turn ended automatically");

    // A late endTurn for the now-superseded turn is rejected (wrong phase, and it would be stale too),
    // not double-applied.
    expect(t.player(t.ids[0], { type: 'endTurn', turnId: tid }, 6_500)).toEqual({ ok: false, error: 'wrong_phase' });
    expect(t.g.tick(50_000)).toBe(false);
  });

  it('away skip applies only while the active player is disconnected, and restarts on reconnect', () => {
    const t = setupTimed(4, [], { awaySkipSec: 15 });
    const p1 = t.ids[0];
    const firstTurnId = t.turnId();
    expect(t.s().turn!.activePlayerId).toBe(p1);

    t.g.setPlayerConnected(p1, false, 1_000);
    expect(t.s().turn!.awayDeadline).toBe(16_000);
    expect(t.g.tick(15_999)).toBe(false);
    expect(t.s().turn!.activePlayerId).toBe(p1);

    // Reconnecting clears the timer; a later disconnect starts a fresh one rather than resuming the old.
    t.g.setPlayerConnected(p1, true, 16_000);
    expect(t.s().turn!.awayDeadline).toBeNull();
    t.g.setPlayerConnected(p1, false, 20_000);
    expect(t.s().turn!.awayDeadline).toBe(35_000);
    expect(t.g.tick(34_999)).toBe(false);
    expect(t.s().turn!.activePlayerId).toBe(p1);

    expect(t.g.tick(35_000)).toBe(true);
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.s().turn!.activePlayerId).toBe(t.ids[1]);
    expect(t.s().log.at(-1)).toBe("P1's turn was skipped (away)");
    expect(t.s().players.find((p) => p.id === p1)!.position).toBe(0);

    // The superseded turn id can no longer be used by anyone.
    expect(t.player(p1, { type: 'roll', turnId: firstTurnId }, 36_000)).toEqual({ ok: false, error: 'stale' });
  });

  it('a pending star decision also counts as away, and passes when skipped', () => {
    // Round 1: P1 rolls 3 onto a coin space (red 6 → 9 coins), P2 rolls 2 onto a plain space, blue rolls 1s.
    // The round-1 minigame target takes the 5, and the script then repeats its last value: P1 rolls 5 in
    // round 2, 3 → 8, landing exactly on the star with enough coins (9 ≥ 8) to be offered it.
    const t = setupTimed(4, [3, 2, 1, 1, 5], { awaySkipSec: 15 });
    for (const id of t.ids) {
      const tid = t.turnId();
      expect(t.player(id, { type: 'roll', turnId: tid }, 0)).toEqual({ ok: true });
      expect(t.player(id, { type: 'endTurn', turnId: tid }, 0)).toEqual({ ok: true });
    }
    expect(t.s().phase).toBe('minigameInstructions');
    const inst = t.s().minigame!.instanceId;
    expect(t.host({ type: 'startMinigame', instanceId: inst }, 0)).toEqual({ ok: true });
    expect(t.host({ type: 'closeSubmissions', instanceId: inst }, 0)).toEqual({ ok: true });
    expect(t.host({ type: 'continue', instanceId: inst }, 0)).toEqual({ ok: true });
    // Round 2 starts with blue (even rounds reverse the order by team): both roll 5, from 1 to the coin space at 6.
    for (const id of [t.ids[2], t.ids[3]]) {
      const btid = t.turnId();
      expect(t.player(id, { type: 'roll', turnId: btid }, 0)).toEqual({ ok: true });
      expect(t.player(id, { type: 'endTurn', turnId: btid }, 0)).toEqual({ ok: true });
    }

    const tid = t.turnId();
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid }, 0)).toEqual({ ok: true });
    expect(t.s().phase).toBe('starDecision');
    t.g.setPlayerConnected(t.ids[0], false, 1_000);
    expect(t.s().turn!.awayDeadline).toBe(16_000);
    expect(t.g.tick(16_000)).toBe(true);
    expect(t.s().log.at(-1)).toBe("P1's star decision was skipped (away, pass)");
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.s().turn!.activePlayerId).toBe(t.ids[1]);
  });

  it('the roll timer rolls for a connected player exactly once', () => {
    const t = setupTimed(4, [3], { rollTimerSec: 30, autoEndTurnSec: null });
    expect(t.s().turn!.rollDeadline).toBe(30_000);
    expect(t.g.tick(29_999)).toBe(false);
    expect(t.s().turn!.lastRoll).toBeNull();

    expect(t.g.tick(30_000)).toBe(true);
    expect(t.s().turn!.lastRoll).toBe(3);
    expect(t.s().log).toContain('P1 rolled 3 (auto)');
    expect(t.s().phase).toBe('turnEnd'); // 3 is a coin space; movement finishes immediately.
    expect(t.s().turn!.rollDeadline).toBeNull(); // no longer awaitRoll: nothing left to roll for.

    // Nothing rolls again, however long the clock runs.
    expect(t.g.tick(100_000)).toBe(false);
    expect(t.s().turn!.lastRoll).toBe(3);
  });

  it('the rounds setting is respected by the flow and the standings', () => {
    const t = setupTimed(4, [1, 1, 1, 1], { rounds: 1 });
    expect(t.s().totalRounds).toBe(1);
    for (const id of t.ids) {
      const tid = t.turnId();
      expect(t.player(id, { type: 'roll', turnId: tid }, 0)).toEqual({ ok: true });
      expect(t.player(id, { type: 'endTurn', turnId: tid }, 0)).toEqual({ ok: true });
    }
    expect(t.s().phase).toBe('minigameInstructions');
    t.rng.next(5); // minigame target
    const inst = t.s().minigame!.instanceId;
    expect(t.host({ type: 'startMinigame', instanceId: inst }, 0)).toEqual({ ok: true });
    expect(t.host({ type: 'closeSubmissions', instanceId: inst }, 0)).toEqual({ ok: true });
    expect(t.s().phase).toBe('minigameResults');
    expect(t.host({ type: 'continue', instanceId: inst }, 0)).toEqual({ ok: true });
    expect(t.s().phase).toBe('matchEnd');
    expect(t.s().standings).not.toBeNull();
    expect(t.s().standings!.length).toBe(2);
  });

  it('removing a player mid-turn hands the turn to whoever takes their slot, and a removed last player ends the round', () => {
    const t = setupTimed(3, [1]);
    const [p1, p2, p3] = t.ids;
    expect(t.s().turn!.activePlayerId).toBe(p1);
    const tid0 = t.turnId();
    expect(t.player(p1, { type: 'roll', turnId: tid0 }, 0)).toEqual({ ok: true });
    expect(t.player(p1, { type: 'endTurn', turnId: tid0 }, 0)).toEqual({ ok: true });
    expect(t.s().turn!.activePlayerId).toBe(p2);
    const tid1 = t.turnId();

    // Removing a non-active player (before the active one in join order) just re-numbers the turn.
    expect(t.host({ type: 'removePlayer', playerId: p1 }, 0)).toEqual({ ok: true });
    expect(t.s().players.map((p) => p.id)).toEqual([p2, p3]);
    expect(t.s().turn!.activePlayerId).toBe(p2);
    expect(t.s().turn!.index).toBe(0);
    expect(t.s().turn!.turnId).toBe(tid1); // same turn: no discontinuity for an unrelated removal.

    // The existing turn id still works after the bookkeeping-only change above.
    expect(t.player(p2, { type: 'roll', turnId: tid1 }, 0)).toEqual({ ok: true });
    expect(t.player(p2, { type: 'endTurn', turnId: tid1 }, 0)).toEqual({ ok: true });
    expect(t.s().turn!.activePlayerId).toBe(p3);
    const tid2 = t.turnId();

    // Removing the active player, who is last in this (now two-player) round, ends the round outright.
    expect(t.host({ type: 'removePlayer', playerId: p3 }, 0)).toEqual({ ok: true });
    expect(t.s().phase).toBe('minigameInstructions');
    expect(t.s().turn).toBeNull();
    expect(t.s().players.map((p) => p.id)).toEqual([p2]);
    // Blue's only player is gone, so Blue leaves the match; Red keeps its score.
    expect(t.s().teams.map((x) => x.id)).toEqual(['red']);
    expect(t.s().log).toContain('Team Blue left the match');

    // The old turn id is dead either way.
    expect(t.player(p2, { type: 'roll', turnId: tid2 }, 0)).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('pause freezes deadlines: a paused match never auto-ends a turn, and the remaining time is preserved across the pause', () => {
    const t = setupTimed(4, [2], { autoEndTurnSec: 5 });
    const tid = t.turnId();
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid }, 0)).toEqual({ ok: true });
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().turn!.turnEndDeadline).toBe(5_000); // 4s left when we pause at 1s below.

    expect(t.host({ type: 'pause' }, 1_000)).toEqual({ ok: true });
    // Paused: ticking well past the original deadline does nothing.
    expect(t.g.tick(2_000)).toBe(false);
    expect(t.g.tick(50_000)).toBe(false);
    expect(t.s().phase).toBe('turnEnd');
    expect(t.s().turn!.activePlayerId).toBe(t.ids[0]);

    // Resuming shifts the deadline forward by the paused duration (49s), preserving the 4s that were left.
    expect(t.host({ type: 'resume' }, 50_000)).toEqual({ ok: true });
    expect(t.s().turn!.turnEndDeadline).toBe(54_000);
    expect(t.g.tick(53_999)).toBe(false);
    expect(t.s().phase).toBe('turnEnd');
    expect(t.g.tick(54_000)).toBe(true);
    expect(t.s().phase).toBe('awaitRoll');
  });

  it('a stale roll arriving after the roll timer already fired is rejected, and repeating it is a no-op', () => {
    const t = setupTimed(4, [2], { rollTimerSec: 30 });
    const tid = t.turnId();
    expect(t.g.tick(30_000)).toBe(true);
    expect(t.s().phase).toBe('turnEnd'); // auto-rolled and finished moving already
    const before = t.g.version;

    // The player's own (now redundant) roll for the same turn is rejected, not applied a second time.
    const late = t.player(t.ids[0], { type: 'roll', turnId: tid }, 30_500, 'late-roll');
    expect(late).toEqual({ ok: false, error: 'wrong_phase' });
    expect(t.g.version).toBe(before);

    // Retrying the identical command id replays the same rejection rather than re-evaluating anything.
    expect(t.player(t.ids[0], { type: 'roll', turnId: tid }, 31_000, 'late-roll')).toEqual({ ok: false, error: 'wrong_phase' });
    expect(t.g.version).toBe(before);
  });
});

describe('turn order', () => {
  /** A lobby with `n` players, auto-assigned into teams, ready to roll for turn order. */
  function readyLobby(n: number, rolls: number[] = []) {
    const rng = scriptedRng(rolls);
    const g = new GameEngine({ roomCode: 'ORD', rules: INSTANT_RULES, rng });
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
    const s = () => g.publicState();
    return { g, rng, ids, host, player, s };
  }

  it("orders by each team's best roll, and by the higher teammate first within a team", () => {
    // autoAssign pairs consecutive joiners: red = [P1, P2], blue = [P3, P4].
    const t = readyLobby(4, [3, 5, 6, 2]);
    const [p1, p2, p3, p4] = t.ids;
    expect(t.player(p1, { type: 'rollOrder' })).toEqual({ ok: true });
    expect(t.player(p2, { type: 'rollOrder' })).toEqual({ ok: true });
    expect(t.player(p3, { type: 'rollOrder' })).toEqual({ ok: true });
    const res = t.player(p4, { type: 'rollOrder' });
    expect(res).toEqual({ ok: true });
    // Blue's best (P3=6) beats red's best (P2=5): blue goes first, higher roller (P3) before P4.
    // Then red, P2 (5) before P1 (3).
    expect(t.s().turnOrder).toEqual([p3, p4, p2, p1]);
    expect(t.s().turnOrderReveal).toMatchObject({ order: [p3, p4, p2, p1], notes: [] });
    expect(t.s().phase).toBe('turnOrder');
  });

  it('handles a mix of teams of one and two', () => {
    // 5 players: red = [P1, P2], blue = [P3, P4], green = [P5] alone.
    const t = readyLobby(5, [1, 2, 4, 3, 6]);
    for (const id of t.ids) expect(t.player(id, { type: 'rollOrder' }).ok).toBe(true);
    // Bests: red=2 (P2 > P1), blue=4 (P3 > P4), green=6 (P5 alone). Order: green, blue, red.
    const [p1, p2, p3, p4, p5] = t.ids;
    expect(t.s().turnOrder).toEqual([p5, p3, p4, p2, p1]);
  });

  it('breaks a team tie by comparing second rolls, then falls back to rng for a full tie', () => {
    // Case 1: same best roll (6), different second roll (1 vs 3) - no rng needed to settle it.
    {
      const t = readyLobby(4, [6, 1, 6, 3]);
      const [p1, p2, p3, p4] = t.ids;
      for (const id of t.ids) t.player(id, { type: 'rollOrder' });
      // Both teams' best is 6; blue's second (3) beats red's second (1).
      expect(t.s().turnOrder).toEqual([p3, p4, p1, p2]);
      expect(t.s().turnOrderReveal!.notes).toEqual([]);
    }
    // Case 2: both best (6) and second (3) tie exactly - the tie-break is a single rng.int(0, 1) draw,
    // made the instant the last player rolls, so it must be queued *after* all four rolls (`push`, not
    // `next`, which would jump the queue and corrupt the rolls themselves).
    {
      const t = readyLobby(4, [6, 3, 6, 3]);
      const [p1, p2, p3, p4] = t.ids;
      t.rng.push(0); // rng.int(0,1) -> 0: swaps the tied pair, so blue (second in join order) goes first.
      for (const id of t.ids) t.player(id, { type: 'rollOrder' });
      expect(t.s().turnOrder).toEqual([p3, p4, p1, p2]);
      expect(t.s().turnOrderReveal!.notes).toEqual(['Blue, Red tied on 6 (and 3); Blue won the tiebreak']);
    }
  });

  it('breaks a tie between teammates with rng', () => {
    // Debug mode allows a two-player, one-team match, isolating the teammate tie-break from any
    // team-vs-team comparison.
    const rng = scriptedRng([4, 4]);
    const g = new GameEngine({ roomCode: 'ORD', rules: INSTANT_RULES, rng, debug: true });
    g.setHostConnected(true, 0);
    const p1 = (g.addPlayer('P1', 0) as { playerId: string }).playerId;
    const p2 = (g.addPlayer('P2', 0) as { playerId: string }).playerId;
    expect(g.hostCommand({ commandId: 'a', command: { type: 'autoAssign' } }, 0).ok).toBe(true);
    expect(g.hostCommand({ commandId: 'b', command: { type: 'startMatch' } }, 0)).toEqual({ ok: true });
    rng.push(1); // rng.int(0,1) -> 1: the second-listed teammate (P2, by join order) rolls first.
    g.playerCommand(p1, { commandId: 'c', command: { type: 'rollOrder' } }, 0);
    g.playerCommand(p2, { commandId: 'd', command: { type: 'rollOrder' } }, 0);
    expect(g.publicState().turnOrder).toEqual([p2, p1]);
    expect(g.publicState().turnOrderReveal!.notes).toEqual(['P1 and P2 tied on 4 for Red; P2 won the tiebreak']);
  });

  it("rejects a second roll, an unknown player, and a roll outside the phase", () => {
    const t = readyLobby(3, [4, 3, 2]);
    const [p1, p2, p3] = t.ids;
    expect(t.player(p1, { type: 'rollOrder' })).toEqual({ ok: true });
    expect(t.player(p1, { type: 'rollOrder' })).toEqual({ ok: false, error: 'already_rolled' });
    expect(t.player('nobody', { type: 'rollOrder' })).toEqual({ ok: false, error: 'unknown_player' });
    expect(t.player(p2, { type: 'rollOrder' })).toEqual({ ok: true });
    expect(t.player(p3, { type: 'rollOrder' })).toEqual({ ok: true });
    // The order is resolved now; nobody can roll again even though the phase is still 'turnOrder'.
    expect(t.s().phase).toBe('turnOrder');
    expect(t.s().turnOrderReveal!.order).not.toBeNull();
    expect(t.player(p1, { type: 'rollOrder' })).toEqual({ ok: false, error: 'wrong_phase' });
    // Once round 1 has started, the roll-off command is rejected outright.
    expect(t.host({ type: 'startRound' }).ok).toBe(true);
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.player(p1, { type: 'rollOrder' })).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('auto-rolls a disconnected player after awaySkipSec, and a slow connected player after rollTimerSec', () => {
    const t = readyLobby(3, [5, 4, 3]);
    const [p1, p2, p3] = t.ids;
    // p1 disconnects: their away-skip deadline is armed from right now.
    t.g.setPlayerConnected(p1, false, 0);
    expect(t.s().turnOrderReveal!.awayDeadlines[p1]).toBe(30_000); // default awaySkipSec is 30s
    expect(t.g.tick(29_999)).toBe(false);
    expect(t.s().turnOrderReveal!.rolls[p1]).toBeUndefined();
    expect(t.g.tick(30_000)).toBe(true);
    expect(t.s().turnOrderReveal!.rolls[p1]).toBe(5);
    expect(t.s().log.at(-1)).toBe('P1 rolled 5 for turn order (auto)');
    // p2 and p3 roll for themselves; the match then reveals and starts as usual.
    expect(t.player(p2, { type: 'rollOrder' }, 30_000)).toEqual({ ok: true });
    expect(t.player(p3, { type: 'rollOrder' }, 30_000)).toEqual({ ok: true });
    expect(t.s().turnOrder).toEqual([p1, p2, p3]);
  });

  it("auto-rolls a connected-but-slow player once the lobby's roll timer is set", () => {
    const rng = scriptedRng([2, 5, 1]);
    const g = new GameEngine({ roomCode: 'ORD2', rules: INSTANT_RULES, rng });
    g.setHostConnected(true, 0);
    const ids = ['A', 'B', 'C'].map((n) => (g.addPlayer(n, 0) as { playerId: string }).playerId);
    expect(g.hostCommand({ commandId: 'c1', command: { type: 'setSettings', settings: { rollTimerSec: 30 } } }, 0)).toEqual({ ok: true });
    expect(g.hostCommand({ commandId: 'c2', command: { type: 'autoAssign' } }, 0)).toEqual({ ok: true });
    expect(g.hostCommand({ commandId: 'c3', command: { type: 'startMatch' } }, 0)).toEqual({ ok: true });
    expect(g.publicState().turnOrderReveal!.rollDeadlines[ids[0]]).toBe(30_000);
    expect(g.tick(29_999)).toBe(false);
    expect(g.tick(30_000)).toBe(true);
    expect(g.publicState().turnOrderReveal!.rolls[ids[0]]).toBe(2);
    expect(g.publicState().log.at(-1)).toBe('A rolled 2 for turn order (auto)');
  });

  it("reveals the final order, auto-advancing into round 1 at its deadline, but the host can start early", () => {
    const t = readyLobby(3, [3, 2, 1]);
    const [p1, p2, p3] = t.ids;
    for (const id of t.ids) t.player(id, { type: 'rollOrder' }, 0);
    expect(t.s().phase).toBe('turnOrder');
    const deadline = t.s().turnOrderReveal!.revealDeadline!;
    expect(t.g.tick(deadline - 1)).toBe(false);
    expect(t.s().phase).toBe('turnOrder');
    expect(t.g.tick(deadline)).toBe(true);
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.s().round).toBe(1);
    expect(t.s().turn!.activePlayerId).toBe(p1);
    void p2;
    void p3;
  });

  it('the host can skip the reveal and start round 1 immediately', () => {
    const t = readyLobby(3, [3, 2, 1]);
    for (const id of t.ids) t.player(id, { type: 'rollOrder' }, 0);
    expect(t.host({ type: 'startRound' }, 100)).toEqual({ ok: true });
    expect(t.s().phase).toBe('awaitRoll');
    expect(t.s().round).toBe(1);
    // Skipping ahead before everyone has rolled does nothing.
    const t2 = readyLobby(3, [3, 2, 1]);
    t2.player(t2.ids[0], { type: 'rollOrder' }, 0);
    expect(t2.host({ type: 'startRound' }, 100)).toEqual({ ok: false, error: 'not_ready' });
  });

  it('turns follow the rolled order, reversed by team in even rounds, not joining order', () => {
    // Rolls put P3 first, then P1, then P2 (see the first test in this block for the same shape).
    const t = readyLobby(3, [4, 6, 2]);
    const [p1, p2, p3] = t.ids;
    for (const id of t.ids) t.player(id, { type: 'rollOrder' }, 0);
    expect(t.s().turnOrder).toEqual([p2, p1, p3]);
    expect(t.host({ type: 'startRound' }, 0)).toEqual({ ok: true });

    const turnId = () => t.s().turn!.turnId;
    const roll = (pid: string) => {
      const res = t.player(pid, { type: 'roll', turnId: turnId() }, 0);
      if (res.ok && t.s().phase === 'turnEnd') t.player(pid, { type: 'endTurn', turnId: turnId() }, 0);
      return res;
    };

    // Round 1: the rolled order, not P1/P2/P3 joining order.
    expect(t.s().turn!.activePlayerId).toBe(p2);
    expect(roll(p2).ok).toBe(true);
    expect(t.s().turn!.activePlayerId).toBe(p1);
    expect(roll(p1).ok).toBe(true);
    expect(t.s().turn!.activePlayerId).toBe(p3);
    expect(roll(p3).ok).toBe(true);
    expect(t.s().phase).toBe('minigameInstructions');

    // Finish round 1's minigame and check round 2 still follows the same order.
    const mg = t.s().minigame!;
    t.host({ type: 'startMinigame', instanceId: mg.instanceId }, 0);
    if (t.s().phase === 'minigameSubmissions') {
      for (const id of t.ids) t.player(id, { type: 'minigameInput', instanceId: mg.instanceId, input: { guess: 1 } }, 0);
    }
    if (t.s().phase === 'minigameSubmissions') t.host({ type: 'closeSubmissions', instanceId: mg.instanceId }, 0);
    expect(t.s().phase).toBe('minigameResults');
    t.host({ type: 'continue', instanceId: mg.instanceId }, 0);
    expect(t.s().round).toBe(2);
    // Round 2 reverses the rolled order by team: Blue (p3) first, then Red in its rolled order.
    expect(t.s().players.map((p) => p.id)).toEqual([p3, p2, p1]);
    expect(t.s().turn!.activePlayerId).toBe(p3);
    expect(t.s().log).toContain('Round 2: P3 goes first');
    expect(t.s().turnOrder).toEqual([p2, p1, p3]);
  });

  it('mid-match removal drops the player from the rolled turn order and keeps the rest consistent', () => {
    const t = readyLobby(3, [4, 6, 2]);
    const [p1, p2, p3] = t.ids;
    for (const id of t.ids) t.player(id, { type: 'rollOrder' }, 0);
    expect(t.s().turnOrder).toEqual([p2, p1, p3]);
    t.host({ type: 'startRound' }, 0);
    // p2 is active (first in the rolled order); removing p1 (later in the order, not active) just
    // re-numbers, and the rolled order itself drops p1 rather than falling back to joining order.
    expect(t.host({ type: 'removePlayer', playerId: p1 }, 0)).toEqual({ ok: true });
    expect(t.s().turnOrder).toEqual([p2, p3]);
    expect(t.s().players.map((p) => p.id)).toEqual([p2, p3]);
    expect(t.s().turn!.activePlayerId).toBe(p2);
  });

  it('removing a player still rolling can complete the roll-off with those left', () => {
    const t = readyLobby(3, [4, 6]);
    const [p1, p2, p3] = t.ids;
    expect(t.player(p1, { type: 'rollOrder' }, 0)).toEqual({ ok: true });
    // p3 never rolls; removing them lets the roll-off resolve with just p1 and p2.
    expect(t.host({ type: 'removePlayer', playerId: p3 }, 0)).toEqual({ ok: true });
    expect(t.s().turnOrderReveal!.order).toBeNull();
    expect(t.player(p2, { type: 'rollOrder' }, 0)).toEqual({ ok: true });
    expect(t.s().turnOrder).toEqual([p2, p1]);
    expect(t.s().players.map((p) => p.id)).toEqual([p2, p1]);
  });
});
