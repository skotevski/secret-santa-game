import assert from 'node:assert/strict';
import { RULES } from '../src/shared/config';
import { seededRng } from '../src/engine/rng';
import { scoreMinigame } from '../src/engine/minigames/scoring';
import type { MinigameContext, MinigameDefinition, MinigameOutcome } from '../src/engine/minigames/types';

/** Plays a minigame on its own with pretend players, with no server, board or phones. */
export interface Entry {
  game: MinigameDefinition;
  /** One pretend player's next input, from what their phone would show. Return null to do nothing. */
  play: (priv: unknown, draw: (min: number, max: number) => number) => unknown;
}

/** Team sizes for 3 to 10 players, with a trio as well at 7 and 9. */
export const ROSTERS = [[2, 1], [2, 2], [2, 2, 1], [2, 2, 2], [2, 2, 2, 1], [3, 2, 2], [2, 2, 2, 2], [2, 2, 2, 2, 1], [3, 2, 2, 2], [2, 2, 2, 2, 2]];

/** How often a pretend player acts in a real-time game. */
const STEP_MS = 200;
const JUNK = [undefined, null, 0, -1, 1e9, NaN, '', 'x', [], {}, { nonsense: true }];

/** What a restart does to a saved game: anything that isn't plain data is lost. */
const reload = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export interface BenchResult extends MinigameOutcome {
  /** Score and place of each team, best first. */
  teams: ReturnType<typeof scoreMinigame>['placements'];
}

/** Plays one game and throws if it breaks a rule every minigame has to follow. `absent` players never act. */
export function playOnce({ game, play }: Entry, sizes: readonly number[], seed: number, absent = 0): BenchResult {
  const rules = { ...RULES };
  const teamIds = sizes.map((_, t) => `team${t + 1}`);
  const players = sizes.flatMap((size, t) => Array.from({ length: size }, (_, i) => ({ id: `player${t + 1}${'abc'[i]}`, teamId: teamIds[t] })));
  const ctx: MinigameContext = { players, teamIds, rules, rng: seededRng(seed) };
  const bots = seededRng(seed + 1);
  const active = players.slice(absent);

  let now = 1_000_000;
  let state = game.init(ctx, now);
  const send = (id: string, input: unknown) => {
    const before = JSON.stringify(state);
    const result = game.handleInput(state, id, input, ctx, now);
    assert.equal(JSON.stringify(state), before, 'handleInput changed the old state. Return a new one instead');
    if (result.ok) state = result.state;
    else assert.ok(result.error, 'a refused input needs an error');
    assert.deepEqual(reload(state), state, 'the state must be plain data, or a restart would lose part of it');
    return result.ok;
  };
  const act = (id: string) => {
    const input = play(reload(game.privateView(state, id, ctx)), bots.int);
    return input === null || send(id, input);
  };

  for (const junk of JUNK) send(active[0].id, junk);
  assert.equal(game.hasSubmitted(state, active[0].id), false, 'a nonsense input counted as an answer');

  if (game.realtime) {
    const { countdownMs, durationMs } = game.realtime(rules);
    const endsAt = now + countdownMs + durationMs;
    for (now += countdownMs; now < endsAt; now += STEP_MS) {
      for (const p of active) act(p.id);
      state = game.tick?.(state, now, ctx) ?? state;
    }
  } else {
    for (const p of active) {
      assert.equal(game.isComplete(state, ctx), false, 'the game ended before everyone answered');
      assert.ok(act(p.id), `the pretend player's input was refused for ${p.id}`);
      assert.ok(game.hasSubmitted(state, p.id), `${p.id} answered, but hasSubmitted says otherwise`);
    }
    assert.equal(game.isComplete(state, ctx), absent === 0, 'isComplete should be true once everyone has answered, and not before');
  }
  for (const p of players) JSON.stringify([game.publicView(state, ctx), game.privateView(state, p.id, ctx)]);

  const outcome = game.finish(state, ctx);
  for (const p of players) {
    const score = outcome.scores[p.id];
    assert.ok(score === null || score === undefined || Number.isFinite(score), `${p.id} has the score ${score}`);
  }
  for (const p of players.slice(0, absent)) assert.equal(outcome.scores[p.id] ?? null, null, `${p.id} didn't take part, so their score should be null`);
  assert.deepEqual(reload(outcome.details), outcome.details, 'the result details must be plain data');
  return { ...outcome, teams: scoreMinigame(outcome, players, teamIds, rules).placements };
}

/** Every roster, with everyone there and with one person missing. The same seed must give the same game. */
export function check(entry: Entry, seeds = 5): number {
  const { game } = entry;
  assert.match(game.id, /^[a-z][a-z0-9-]*$/, 'use a short lowercase id with dashes');
  assert.ok(game.title && game.instructions(RULES).length, 'it needs a title and instructions');
  let games = 0;
  for (const sizes of ROSTERS)
    for (let seed = 1; seed <= seeds; seed++)
      for (const absent of [0, 1]) {
        assert.deepEqual(playOnce(entry, sizes, seed, absent), playOnce(entry, sizes, seed, absent), 'the same seed gave a different game. Use ctx.rng and now, never Math.random or Date');
        games++;
      }
  return games;
}
