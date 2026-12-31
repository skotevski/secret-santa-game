import { isPlain } from '../minigame-kit/checks';
import type { GameRules } from '../minigame-kit/contract';
import { MINIGAME_RULES, type MinigameMove, type MoveAnswer } from '../shared/minigame';
import type { PlayerId } from '../shared/types';

/**
 * One attempt at a minigame: its clock, its moves and what happens by itself, always in the same order. It knows nothing
 * about teams, coins or the board, so playing a game on its own can use it as well.
 *
 * The order is: whatever was due in an earlier millisecond, then the moves received in this one by player and number, then
 * what is due in it. It never depends on when anything was saved.
 */
export interface Attempt {
  stretch: number;
  /** The last millisecond since GO that is settled. -1 before GO. */
  clock: number;
  /** The server's time at which the clock shows 0, or null while it stands still. Moves on with every pause. */
  zeroAt: number | null;
  /** By player, the number of the last saved move in this stretch, and those of them that were refused. */
  last: Record<PlayerId, number>;
  refused: Record<PlayerId, Record<number, string>>;
  /** The host went on without them, and they aren't back. They take no part (Q401 A). */
  without: PlayerId[];
  /** By player, the last millisecond of the game that they were away for. They can't make up for anything until then. */
  backAt: Record<PlayerId, number>;
  /** The game's own state. Null before GO. Never sent to anybody. */
  state: unknown;
}

export type AnyRules = GameRules<any, any, any, any>;

/** A move as it is saved. `got` is the server's time when it arrived. */
export interface SavedMove extends MinigameMove {
  player: PlayerId;
  got: number;
}

export const newAttempt = (): Attempt => ({ stretch: 1, clock: -1, zeroAt: null, last: {}, refused: {}, without: [], backAt: {}, state: null });

/** The game's own rules failed, or broke the contract. It doesn't say with what: that could be an answer. */
export class GameFault extends Error {
  constructor(
    readonly where: string,
    cause?: unknown,
  ) {
    super(where, { cause });
  }
}

/** Runs one of the game's functions. */
export function ask<T>(where: string, f: () => T): T {
  try {
    return f();
  } catch (err) {
    throw err instanceof GameFault ? err : new GameFault(where, err);
  }
}

export function become(a: Attempt, where: string, f: () => unknown): void {
  const next = ask(where, f);
  if (next === null || typeof next !== 'object' || !ask(where, () => isPlain(next))) throw new GameFault(where);
  a.state = next;
}

/** The last moment at which anything can still happen. */
export const lastMoment = (seconds: number): number => seconds * 1_000 + MINIGAME_RULES.lateMs;

const isOver = (a: Attempt, rules: AnyRules): boolean => ask('finished', () => rules.finished(a.state));

function nextDue(a: Attempt, rules: AnyRules): number | null {
  const next = ask('nextAt', () => rules.nextAt(a.state));
  if (next !== null && !Number.isFinite(next)) throw new GameFault('nextAt');
  return next;
}

/** Everything due before `to`, or also in it. Returns the moment at which the game ended, or null. */
function runTo(a: Attempt, rules: AnyRules, seconds: number, to: number, including: boolean): number | null {
  const end = lastMoment(seconds);
  const reached = (t: number) => (including ? t <= to : t < to);
  for (let before = -Infinity; ; ) {
    if (isOver(a, rules)) return Math.max(0, a.clock);
    const next = nextDue(a, rules);
    if (next !== null && next <= before) throw new GameFault('nextAt');
    if (next !== null && next <= end && reached(next)) {
      become(a, 'advance', () => rules.advance(a.state, next));
      a.clock = Math.max(a.clock, Math.ceil(next));
      before = next;
    } else return reached(end) ? (a.clock = end) : null;
  }
}

const inOrder = (a: SavedMove, b: SavedMove) => a.got - b.got || (a.player < b.player ? -1 : a.player > b.player ? 1 : a.n - b.n);

/** The answer that a saved move got, or null if it isn't saved. */
export function savedAnswer(a: Attempt, player: PlayerId, n: number): MoveAnswer | null {
  if (n > (a.last[player] ?? 0)) return null;
  const error = a.refused[player]?.[n];
  return error === undefined ? { ok: true, n } : { ok: false, n, error, saved: true };
}

/** What the time of a move alone rules out. `t` is when it arrived, on the game's clock. */
function timeProblem(at: number, t: number, seconds: number): string | null {
  if (at < 0 || at - t > MINIGAME_RULES.earlyMs) return 'invalid_time';
  if (at > seconds * 1_000) return 'after_end';
  return t - at > MINIGAME_RULES.lateMs ? 'too_late' : null;
}

function judge(a: Attempt, rules: AnyRules, seconds: number, move: SavedMove, t: number): MoveAnswer {
  const { player, n, at, data } = move;
  const saved = savedAnswer(a, player, n);
  if (saved) return saved;
  // Whoever comes back does so at the end of a millisecond, after its moves.
  if (a.without.includes(player)) return { ok: false, n, error: 'away' };
  const send = (a.last[player] ?? 0) + 1;
  if (n !== send) return { ok: false, n, error: 'gap', send };
  let error = timeProblem(at, t, seconds) ?? (Math.floor(at) <= (a.backAt[player] ?? -1) ? 'was_away' : null);
  if (!error) {
    const result = ask('input', () => rules.input(a.state, player, data, at));
    if (result && typeof result === 'object' && 'refused' in result) {
      error = result.refused;
      if (typeof error !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(error)) throw new GameFault('input');
    } else become(a, 'input', () => result);
  }
  a.clock = Math.max(a.clock, t);
  a.last[player] = n;
  if (error) (a.refused[player] ??= {})[n] = error;
  return savedAnswer(a, player, n)!;
}

export interface BatchResult {
  /** In the order of the moves that were handed in. */
  answers: MoveAnswer[];
  /** When the game ended, on its own clock. */
  endedAt: number | null;
  /** Anything but the clock changed. */
  moved: boolean;
}

/** Settles everything up to and including the millisecond `upTo` of the server's time. `moves` are all that arrived in it. */
export function runBatch(a: Attempt, rules: AnyRules, seconds: number, upTo: number, moves: readonly SavedMove[]): BatchResult {
  const zeroAt = a.zeroAt!;
  const before = a.state;
  const answers = new Map<SavedMove, MoveAnswer>();
  let endedAt: number | null = null;
  for (const move of [...moves].sort(inOrder)) {
    const t = move.got - zeroAt;
    endedAt ??= runTo(a, rules, seconds, t, false);
    // What was saved before the end keeps its answer.
    answers.set(move, endedAt === null ? judge(a, rules, seconds, move, t) : (savedAnswer(a, move.player, move.n) ?? { ok: false, n: move.n, error: 'locked' }));
  }
  endedAt ??= runTo(a, rules, seconds, upTo - zeroAt, true);
  a.clock = endedAt ?? upTo - zeroAt;
  return { answers: moves.map((m) => answers.get(m)!), endedAt, moved: a.state !== before || endedAt !== null };
}

/** Whether something is due by this moment. A game that can't say is looked at more closely in the batch. */
export function isDue(a: Attempt, rules: AnyRules, seconds: number, t: number): boolean {
  try {
    return t >= lastMoment(seconds) || isOver(a, rules) || (nextDue(a, rules) ?? Infinity) <= t;
  } catch {
    return true;
  }
}

/** The moment a screen may show: never past something that isn't settled yet. */
export function viewMoment(a: Attempt, rules: AnyRules, now: number): number {
  if (a.zeroAt === null) return Math.max(0, a.clock);
  return Math.max(0, a.clock, Math.min(now - a.zeroAt, nextDue(a, rules) ?? Infinity));
}

/** The clock stops after the millisecond that is settled. Moves from before belong to the old stretch. */
export function stopClock(a: Attempt): void {
  if (a.zeroAt === null) return;
  a.zeroAt = null;
  a.stretch++;
  a.last = {};
  a.refused = {};
}

/** The clock goes on with the next millisecond, which begins at `at`. */
export function startClock(a: Attempt, at: number): void {
  a.zeroAt = at - (a.clock + 1);
}
