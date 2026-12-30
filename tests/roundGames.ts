import { expect, vi } from 'vitest';
import type { MatchGame } from '../src/engine/minigames';
import type { Format, GameCard, GameRules, Outcome } from '../src/minigame-kit/contract';
import { highestWins } from '../src/minigame-kit/server';
import type { MinigameMove, MoveAnswer } from '../src/shared/minigame';
import type { Table } from './table';

/** Minigames that only tests use, and helpers to play one in a match. They are nowhere near `src/minigames`. */

const card = (id: string, more: Partial<GameCard> = {}): GameCard => ({
  id, kit: 1, rules: 1, status: 'ready', title: `The ${id}`, skill: 'Memory', formats: ['individual', 'team', 'alliance', 'asymmetric', 'onePerTeam'], controls: ['touch'], seconds: 20, restart: 'same', howTo: ['Play.'], ...more,
});
export const asGame = (id: string, rules: GameRules<any, any, any, any>, more: Partial<GameCard> = {}, fingerprint = `print-${id}`): MatchGame => ({ card: card(id, more), rules, fingerprint });

/**
 * One answer each: `{ points }`. Most points win, and with 0 at best nobody does. A hidden number is drawn at the start.
 * The TV shows it from 2 s to 3 s, and otherwise only the result does.
 */
export interface Quiz {
  players: string[];
  sides: string[][];
  secret: number;
  step: number;
  points: Record<string, number>;
  gone: string[];
}
export const quizRules: GameRules<Quiz, unknown, unknown, unknown> = {
  setup: ({ sides, draw }) => ({ players: sides.flat(), sides, secret: Math.floor(draw() * 1e9), step: 0, points: {}, gone: [] }),
  input(state, player, data) {
    if (player in state.points) return { refused: 'already_sent' };
    const points = (data as { points?: unknown } | null)?.points;
    if (typeof points !== 'number' || points < 0) return { refused: 'no_answer' };
    return { ...state, points: { ...state.points, [player]: points } };
  },
  nextAt: ({ step }) => [2_000, 3_000][step] ?? null,
  advance: (state) => ({ ...state, step: state.step + 1 }),
  away: (state, player, gone) => ({ ...state, gone: gone ? [...state.gone, player] : state.gone.filter((p) => p !== player) }),
  finished: ({ players, points, gone }) => players.every((p) => p in points || gone.includes(p)),
  tvView: ({ step, secret, points }) => ({ shown: step === 1 ? secret : null, done: Object.keys(points) }),
  phoneView: ({ points }, player) => ({ mine: points[player] ?? null }),
  watchView: ({ points }) => ({ done: Object.keys(points).length }),
  outcome({ players, sides, points, secret }) {
    const scores = Object.fromEntries(players.map((p) => [p, points[p] ?? null]));
    return { winners: highestWins(sides, scores), scores, details: { secret, points } };
  },
};

/** Gates that everyone passes with the last position from before. Each closes a second after its moment. */
interface Runner {
  at: number;
  x: number;
  passed: boolean[];
  gone: boolean;
}
export interface Gates {
  sides: string[][];
  gates: number[];
  runs: Record<string, Runner>;
}
export const gateGame = (count = 8, every = 2_000): GameRules<Gates, unknown, unknown, unknown> => {
  const gateAt = (i: number) => every * (i + 1);
  const settle = (gates: number[], run: Runner, to: number): Runner => {
    const passed = [...run.passed];
    for (let i = passed.length; i < count && gateAt(i) <= to; i++) passed.push(!run.gone && gateAt(i) - run.at <= 250 && Math.abs(run.x - gates[i]) <= 0.12);
    return { ...run, passed };
  };
  return {
    setup: ({ sides, draw }) => ({ sides, gates: Array.from({ length: count }, () => 0.15 + 0.7 * draw()), runs: Object.fromEntries(sides.flat().map((p) => [p, { at: 0, x: 0.5, passed: [], gone: false }])) }),
    input(state, player, data, at) {
      const run = state.runs[player];
      const x = (data as { x?: unknown } | null)?.x;
      if (typeof x !== 'number' || x < 0 || x > 1) return { refused: 'off_the_track' };
      if (at <= run.at) return { refused: 'out_of_order' };
      // Gates from before this position go by the one before it.
      return { ...state, runs: { ...state.runs, [player]: { ...settle(state.gates, run, at - 1), at, x } } };
    },
    nextAt({ runs }) {
      const open = Math.min(...Object.values(runs).map((r) => r.passed.length));
      return open < count ? gateAt(open) + 1_000 : null;
    },
    advance: (state, t) => ({ ...state, runs: Object.fromEntries(Object.entries(state.runs).map(([p, r]) => [p, settle(state.gates, r, t - 1_000)])) }),
    away: (state, player, gone, t) => ({ ...state, runs: { ...state.runs, [player]: { ...settle(state.gates, state.runs[player], t), gone } } }),
    finished: ({ runs }) => Object.values(runs).every((r) => r.passed.length === count),
    tvView: ({ gates, runs }) => ({ gates, runs }),
    phoneView: ({ gates, runs }) => ({ gates, runs }),
    outcome({ sides, runs }) {
      const scores = Object.fromEntries(Object.entries(runs).map(([p, r]) => [p, r.at ? r.passed.filter(Boolean).length : null]));
      return { winners: highestWins(sides, scores), scores, details: null };
    },
  };
};

export const quiz = (formats?: Format[], more: Partial<GameCard> = {}): MatchGame => asGame('quiz', quizRules, { ...(formats && { formats }), ...more });
export const gates = (more: Partial<GameCard> = {}): MatchGame => asGame('gates', gateGame(), { skill: 'Reflex', ...more });
/** The quiz with one of its functions replaced. */
export const broken = (change: Partial<GameRules<any, any, any, any>>, more: Partial<GameCard> = {}): MatchGame => asGame('broken', { ...quizRules, ...change }, more);

/** The round's game while it runs, with short words for everything a test does to it. */
export class Round {
  private numbers: Record<string, number> = {};
  answers: MoveAnswer[] = [];
  constructor(readonly t: Table) {}
  /** Plays the board up to the next real minigame. */
  static next(t: Table): Round {
    for (let i = 0; t.pub.phase !== 'contest'; i++) {
      if (i > 5_000 || t.pub.phase === 'finished') throw new Error('no real minigame came');
      t.step();
    }
    return new Round(t);
  }
  /** Straight into the live part of the next minigame. */
  static live(t: Table): Round {
    const r = Round.next(t);
    r.ready();
    r.go();
    return r;
  }
  get mg() {
    return this.t.pub.minigame!;
  }
  /** All of it, including what nobody may see. */
  get secret() {
    return this.t.play.minigame!;
  }
  get players() {
    return this.mg.sides.flat();
  }
  get id() {
    return { round: this.mg.round, attempt: this.mg.attempt };
  }
  ready(...ids: string[]) {
    for (const id of ids.length ? ids : this.players) this.t.phone(id, { type: 'minigameReady', ...this.id });
  }
  go() {
    expect(this.mg.stage).toBe('countdown');
    this.t.m.tick(this.t.pub.endsAt!);
    expect(this.mg.stage).toBe('live');
    this.numbers = {};
  }
  /** The server's time at this moment of the game. */
  server(t: number) {
    return this.mg.zeroAt! + t;
  }
  /** Lets the game run up to and including this moment. */
  to(t: number) {
    const end = this.server(t) + 1;
    for (let now = Math.min(end, this.t.m.clock + 100); ; now = Math.min(end, now + 100)) {
      this.t.m.tick(now);
      if (now === end || this.mg?.stage !== 'live') return;
    }
  }
  /** Hands in a move without letting its millisecond end. */
  send(player: string, data: unknown, { got, at = got, ...more }: Partial<MinigameMove> & { got: number }): { answer: MoveAnswer | null } {
    const { round, attempt, stretch } = this.mg;
    const n = more.n ?? (this.numbers[`${player}/${stretch}`] = (this.numbers[`${player}/${stretch}`] ?? 0) + 1);
    const heard: { answer: MoveAnswer | null } = { answer: null };
    this.t.m.receive(player, { round, attempt, stretch, at, data, ...more, n }, this.server(got), (answer) => (heard.answer = answer));
    return heard;
  }
  /** Hands in a move, and lets its millisecond end. */
  move(player: string, data: unknown, got: number, more: Partial<MinigameMove> = {}): MoveAnswer | null {
    const zeroAt = this.mg.zeroAt!;
    const heard = this.send(player, data, { got, ...more });
    this.t.m.tick(zeroAt + got + 1);
    return heard.answer;
  }
  host(command: object) {
    return this.t.m.hostCommand({ commandId: `r${Math.random()}`, command: { ...this.id, ...command } }, this.t.m.clock);
  }
  /** Everyone answers the quiz. Without points a player gets 0. */
  answer(points: Record<string, number> = {}) {
    this.players.filter((p) => !this.mg.out.includes(p) && !this.mg.without.includes(p)).forEach((p, i) => expect(this.move(p, { points: points[p] ?? 0 }, 4_000 + 10 * i)).toMatchObject({ ok: true }));
    expect(this.mg.stage).toBe('locked');
  }
  /** Ends the reveal, which pays. */
  pay() {
    this.t.m.tick(this.t.pub.endsAt!);
    expect(this.t.pub.phase).toBe('scheduledGame');
  }
}

/** Plays whatever the match needs next, with real minigames as well. `points` decides how the quiz goes. */
export function stepAny(t: Table, points: (round: Round) => Record<string, number> = (r) => ({ [r.players[r.mg.round % r.players.length]]: 5 })): void {
  if (t.pub.phase !== 'contest') return t.step();
  const r = new Round(t);
  r.ready();
  r.go();
  r.answer(points(r));
  r.pay();
}

/** For tests in which something is meant to fail, so its lines don't fill the output. Returns what `f` does. */
export function silently<T>(f: () => T): T {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    return f();
  } finally {
    spy.mockRestore();
  }
}

/** A save as text and back, as after a crash. */
export const reload = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export type { Outcome };
