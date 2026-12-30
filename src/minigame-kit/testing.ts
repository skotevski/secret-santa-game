import { stream } from '../engine/foundation/streams';
import type { Bot, Format, GameCard, GameRules, Outcome } from './contract';
import { computerPlayer } from './players';

/**
 * Plays a game with computer players and checks what every game has to get right. It follows the order of messages
 * and deadlines that the Stage 6A plan sets for real matches. Never part of a build.
 */
export interface TestGame {
  card: GameCard;
  rules: GameRules<any, any, any, any>;
  bot: Bot<any, any>;
}

/** Team sizes for 3 to 10 people, with a trio as well at 7 and 9. */
export const TEAMS = [[2, 1], [2, 2], [2, 2, 1], [2, 2, 2], [2, 2, 2, 1], [3, 2, 2], [2, 2, 2, 2], [2, 2, 2, 2, 1], [3, 2, 2, 2], [2, 2, 2, 2, 2]];
/** How many people each format can have. */
export const FORMAT_SIZES: Record<Format, [min: number, max: number]> = { individual: [3, 10], team: [3, 10], alliance: [3, 10], asymmetric: [3, 10], onePerTeam: [2, 5] };

const TICK_MS = 100;
/** Messages may arrive this long after the end. */
const LATE_MS = 1_000;
/** Nobody moved for this long before the time was up, so nobody was going to. */
const STALL_MS = 3_000;
const JUNK = [undefined, null, 0, -1, 1e9, '', 'x', true, [], [null], {}, { nonsense: true }];

export class GameProblem extends Error {}
function must(ok: unknown, problem: string): asserts ok {
  if (!ok) throw new GameProblem(problem);
}

/** The same generator as in a match. Another name or seed starts somewhere else, so no player's luck follows the game's. */
export function draws(seed: number, name = 'test'): () => number {
  let start = 2166136261;
  for (const c of `${name}/${seed}`) start = Math.imul(start ^ c.charCodeAt(0), 16777619);
  start = Math.imul(start ^ (start >>> 16), 2246822507);
  start = Math.imul(start ^ (start >>> 13), 3266489909);
  return stream({}, name, start ^ (start >>> 16));
}

/** True if nothing is lost when it is saved and read again. */
export function isPlain(value: unknown): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return false;
  if (Array.isArray(value)) return Object.keys(value).length === value.length && value.every(isPlain);
  // Looks at the shape and not at the class itself, because a card is read in a context of its own.
  const parent = Object.getPrototypeOf(value);
  return (parent === null || Object.getPrototypeOf(parent) === null) && Object.getOwnPropertySymbols(value).length === 0 && Object.values(value).every(isPlain);
}
const reload = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

/** Who is on which side, as a match would set it up. */
export function sidesFor(format: Format, teams: readonly number[], draw: () => number): string[][] {
  let n = 0;
  const members = teams.map((size) => Array.from({ length: size }, () => `p${++n}`));
  if (format === 'team') return members;
  if (format === 'onePerTeam') return members.map((team) => [team[Math.floor(draw() * team.length)]]);
  const all = members.flat();
  if (format === 'individual') return all.map((p) => [p]);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(draw() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  const cut = format === 'asymmetric' ? 1 : Math.floor(all.length / 2);
  return [all.slice(0, cut), all.slice(cut)];
}

export function checkOutcome(outcome: Outcome, sides: readonly string[][]): void {
  const players = sides.flat();
  must(isPlain(outcome) || isPlain({ ...outcome, stats: outcome?.stats ?? null }), 'the outcome must be plain data');
  const { winners, scores, stats = {} } = outcome;
  must(scores && JSON.stringify(Object.keys(scores).sort()) === JSON.stringify([...players].sort()), 'the outcome needs one score for each player, and null for someone who didn’t take part');
  for (const p of players) must(scores[p] === null || typeof scores[p] === 'number', `the score of ${p} must be a number or null`);
  for (const [p, values] of Object.entries(stats)) must(players.includes(p) && Object.values(values).every((v) => typeof v === 'number'), 'statistics are numbers, by player');
  if (winners === 'none') return;
  must(Array.isArray(winners) && winners.length > 0, "winners is empty. Say 'none' if nobody won");
  must(new Set(winners).size === winners.length && winners.every((w) => Number.isInteger(w) && w >= 0 && w < sides.length), 'winners must be places in `sides`, each once');
  must(winners.every((w) => sides[w].some((p) => scores[p] !== null)), 'a side won although none of its players took part');
}

/** What happens to some of the players. */
export interface Absence {
  players: string[];
  /** They make no move from here on. */
  from: number;
  /** The host goes on without them now. Leave it out and the game just waits. */
  gone?: number;
  back?: number;
}

export interface Played {
  outcome: Outcome;
  /** When it ended, at the latest when its time was up. */
  endedAt: number;
  accepted: number;
  /** Players with at least one accepted move. */
  moved: string[];
  /** The largest view sent, in bytes. */
  largestView: number;
  /** Everything any screen got, to compare two games. */
  trace: string;
  /** What each computer player saw and did. */
  seats: Record<string, { t: number; phone: unknown; tv: unknown; move: unknown }[]>;
}

/** Plays one game to the end and throws a `GameProblem` if it breaks a rule that every game has to follow. */
export function playGame(
  { card, rules, bot }: TestGame,
  sides: string[][],
  seed: number,
  {
    absence,
    practice = false,
    saved = false,
    junk = false,
    bots = {},
  }: {
    absence?: Absence;
    practice?: boolean;
    /** Save and read the state after every step. */
    saved?: boolean;
    junk?: boolean;
    /** Other players for some seats: a weaker strategy, or a script that stands for one or more people. */
    bots?: Record<string, Bot<any, any>>;
  } = {},
): Played {
  const players = sides.flat();
  const delay = draws(seed, 'delay');
  const seats: Played['seats'] = Object.fromEntries(players.map((p) => [p, []]));
  const play = Object.fromEntries(players.map((p) => [p, computerPlayer(bots[p] ?? bot, p, draws(seed, `player ${p}`))]));
  const gameDraw = draws(seed, 'game');
  const end = card.seconds * 1_000;
  const trace: string[] = [];
  let largestView = 0;
  let accepted = 0;
  const moved = new Set<string>();
  let refused = 0;
  let drawn = 0;

  let state: unknown;
  /** Runs one of the game's functions, and makes sure that it leaves the state alone. */
  const ask = <T>(name: string, f: () => T): T => {
    const before = JSON.stringify(state);
    const result = f();
    must(JSON.stringify(state) === before, `${name} changed the state it was given. Return a new one instead`);
    return result;
  };
  const become = (name: string, next: unknown) => {
    must(next !== null && typeof next === 'object' && isPlain(next), `${name} must return plain data as its state, or a restart would lose part of it`);
    state = saved ? reload(next) : next;
  };
  const finished = () => {
    const done = ask('finished', () => rules.finished(state));
    must(typeof done === 'boolean', 'finished must return true or false');
    return done;
  };
  const show = (name: string, view: unknown) => {
    must(view !== undefined && isPlain(view), `${name} must return plain data`);
    const text = JSON.stringify(view);
    largestView = Math.max(largestView, new TextEncoder().encode(text).length);
    trace.push(text);
    return view;
  };
  const nextAt = () => {
    const next = ask('nextAt', () => rules.nextAt(state));
    must(next === null || Number.isFinite(next), 'nextAt must return a time or null');
    return next;
  };
  /** What was due before a moment, or up to it. */
  const settle = (to: number, including: boolean) => {
    while (!finished()) {
      const next = nextAt();
      if (next === null || next > to || (next === to && !including)) return;
      become('advance', ask('advance', () => rules.advance(state, next)));
      if (finished()) return;
      const after = nextAt();
      must(after === null || after > next, `nextAt still says ${after} after advance(state, ${next}), so the game would never go on`);
    }
  };
  const send = (player: string, data: unknown, at: number): boolean => {
    const result = ask('input', () => rules.input(state, player, reload(data), at));
    if (result && typeof result === 'object' && 'refused' in result) {
      must(typeof result.refused === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(result.refused), `a refusal is a short code like 'too_early', not ${JSON.stringify(result.refused)}. Phones get it, so it must not give anything away`);
      return false;
    }
    become('input', result);
    return true;
  };

  become('setup', rules.setup({ sides: structuredClone(sides), practice, draw: () => (drawn++, gameDraw()) }));
  must(card.restart === 'same' || drawn > 0, "game.ts says restart: 'fresh', but setup never uses draw, so a restart would show the same thing");

  const lastAt: Record<string, number> = {};
  let movedAt = 0;
  let endedAt = end;
  for (let t = 0; t <= end; t += TICK_MS) {
    settle(t, false);
    for (const player of players) {
      if (absence?.players.includes(player) && t >= absence.from && (absence.back === undefined || t < absence.back)) continue;
      if (finished()) break;
      const view = show('phoneView', ask('phoneView', () => rules.phoneView(state, player, t)));
      const tv = ask('tvView', () => rules.tvView(state, t));
      const data = play[player](t, view, tv);
      seats[player].push(reload({ t, phone: view, tv, move: data }));
      if (data === null) continue;
      if (junk) {
        for (const value of JUNK) must(!send(player, value, t), `the move ${JSON.stringify(value) ?? 'undefined'} makes no sense, but input accepted it. A real move should be an object with a name in it, like { door: 2 }`);
        junk = false;
      }
      // Moves reach the laptop a little after they were made, but always in order.
      const at = Math.max((lastAt[player] ?? -1) + 1, t - Math.floor(delay() * TICK_MS));
      lastAt[player] = at;
      if (send(player, data, at)) {
        accepted++;
        moved.add(player);
        movedAt = t;
      } else refused++;
    }
    settle(t, true);
    if (absence && (t === absence.gone || t === absence.back) && !finished()) {
      for (const player of absence.players) become('away', ask('away', () => rules.away(state, player, t === absence.gone, t)));
      movedAt = t;
    }
    show('tvView', ask('tvView', () => rules.tvView(state, t)));
    if (rules.watchView) show('watchView', ask('watchView', () => rules.watchView!(state, t)));
    if (finished()) {
      endedAt = t;
      break;
    }
  }
  // Somebody who is still there and passes may be waited for until the time is up.
  const leftForGood = absence?.gone !== undefined && absence.gone <= end && absence.back === undefined ? absence.players : [];
  const nobodyToWaitFor = players.every((p) => moved.has(p) || leftForGood.includes(p));
  if (nobodyToWaitFor && !finished() && nextAt() === null && end - movedAt >= STALL_MS)
    throw new GameProblem(absence ? `the host went on without ${absence.players.join(', ')}, but the game still waited for them until its time was up` : 'everyone had made their moves and nothing more was due, but the game waited until its time was up');
  settle(end + LATE_MS, true);
  must(accepted > 0 || refused === 0, `every move of the computer players was refused (${refused} moves). Check bots.ts`);
  const outcome = ask('outcome', () => rules.outcome(state));
  checkOutcome(outcome, sides);
  trace.push(JSON.stringify(outcome));

  // Somebody who leaves keeps what they have done.
  for (const player of players) {
    const { scores } = rules.outcome(ask('away', () => rules.away(state, player, true, endedAt)));
    must(scores[player] === outcome.scores[player], `away took back what ${player} had already done: the score went from ${outcome.scores[player]} to ${scores[player]}`);
  }
  return { outcome, endedAt, accepted, moved: [...moved], largestView, trace: trace.join('\n'), seats };
}

/** Plays every seat again alone, with nothing but its own screens. It must do the same, or it knew something else. */
function checkSeats(bot: Bot<any, any>, { seats }: Played, seed: number): void {
  for (const [player, moments] of Object.entries(seats)) {
    const play = computerPlayer(bot, player, draws(seed, `player ${player}`));
    for (const { t, phone, tv, move } of moments)
      must(JSON.stringify(play(t, phone, tv)) === JSON.stringify(move), `the computer player ${player} moved differently when it was alone with its own screens. Keep its memory inside the function in bots.ts, where no other player and no earlier game can reach it`);
  }
}

export interface Report {
  games: number;
  /** Games with everyone there. The next three numbers are only about these. */
  ordinary: number;
  ties: number;
  withoutWinner: number;
  /** Middle value. */
  usualSeconds: number;
  largestView: number;
  /** Numbers of people it was played with. */
  sizes: number[];
}

/** Sitting out one game is fine. Nobody may sit out this many in a row. */
const SEAT_GAMES = 20;

/** Every format and every allowed group: everyone there, nobody moving, and people leaving and coming back. */
export function checkGame(game: TestGame, seeds = 3): Report {
  const { card } = game;
  const report: Report = { games: 0, ordinary: 0, ties: 0, withoutWinner: 0, usualSeconds: 0, largestView: 0, sizes: [] };
  const lengths: number[] = [];
  const play = (sides: string[][], seed: number, options: Parameters<typeof playGame>[3], what: string): Played => {
    try {
      const played = playGame(game, sides, seed, options);
      report.games++;
      report.largestView = Math.max(report.largestView, played.largestView);
      return played;
    } catch (err) {
      const text = err instanceof GameProblem ? err.message : `the game crashed: ${(err as Error)?.stack ?? err}`;
      throw new GameProblem(`${text}\n  (${what}, seed ${seed}, sides ${sides.map((s) => s.join('+')).join(' ')})`);
    }
  };
  for (const format of card.formats) {
    const [min, max] = card.players ?? FORMAT_SIZES[format];
    const groups = TEAMS.filter((teams) => {
      const people = format === 'onePerTeam' ? teams.length : teams.reduce((a, b) => a + b);
      return people >= min && people <= max;
    });
    must(groups.length, `no group from 3 to 10 people can play "${format}" with ${min} to ${max} players`);
    for (const teams of groups) {
      const ordinary = (seed: number) => {
        const sides = sidesFor(format, teams, draws(seed, 'sides'));
        const usual = play(sides, seed, { junk: true }, format);
        sides.forEach((side, i) => side.forEach((player, j) => usual.moved.includes(player) && active.add(`${i}/${j}`)));
        return { seed, sides, usual };
      };
      // Seats are places here, because other people sit in them each time.
      const active = new Set<string>();
      const games = Array.from({ length: seeds }, (_, i) => ordinary(i + 1));
      const seats = games[0].sides.flatMap((side, i) => side.map((_, j) => ({ side: i, key: `${i}/${j}` })));
      for (let seed = seeds + 1; seed <= SEAT_GAMES && active.size < seats.length; seed++) ordinary(seed);
      const idle = seats.find(({ key }) => !active.has(key));
      must(!idle, `a computer player never made a move that counted in ${Math.max(seeds, SEAT_GAMES)} games. Every seat has to try to win in every group. Check bots.ts\n  (${format}, side ${(idle?.side ?? 0) + 1} of ${games[0].sides.length}, sides of ${games[0].sides.map((s) => s.length).join(', ')})`);

      for (const { seed, sides, usual } of games) {
        const players = sides.flat();
        try {
          checkSeats(game.bot, usual, seed);
        } catch (err) {
          throw new GameProblem(`${(err as Error).message}\n  (${format}, seed ${seed})`);
        }
        // The same game again, without nonsense in between and with a restart after every step.
        const again = play(sides, seed, { saved: true }, `${format}, restored after every step`);
        must(usual.trace === again.trace, `the same seed gave a different game. Use draw and the times you are given, never Math.random or Date\n  (${format}, seed ${seed})`);
        const one = [players[seed % players.length]];
        play(sides, seed, { absence: { players, from: 0 } }, `${format}, nobody moves`);
        play(sides, seed, { absence: { players, from: 0, gone: 500 } }, `${format}, everyone leaves`);
        play(sides, seed, { absence: { players: one, from: 0, gone: 1_000 } }, `${format}, ${one} leaves`);
        play(sides, seed, { absence: { players: one, from: 500, gone: 1_000, back: 2_500 } }, `${format}, ${one} leaves and comes back`);
        if (seed === 1) play(sides, seed, { practice: true }, `${format}, practice`);
        if (!report.sizes.includes(players.length)) report.sizes.push(players.length);
        report.ordinary++;
        lengths.push(usual.endedAt);
        if (usual.outcome.winners === 'none') report.withoutWinner++;
        else if (usual.outcome.winners.length > 1) report.ties++;
      }
    }
  }
  report.usualSeconds = lengths.sort((a, b) => a - b)[lengths.length >> 1] / 1_000;
  report.sizes.sort((a, b) => a - b);
  return report;
}

/** Who can tell two states apart: 'tv', 'watch', 'result' or a player's phone. Sorted. */
export function whoNotices<State>(rules: GameRules<State, any, any, any>, a: State, b: State, players: readonly string[], t: number, over = false): string[] {
  const differs = (f: (state: State) => unknown) => JSON.stringify(f(a)) !== JSON.stringify(f(b));
  return [
    ...(differs((s) => rules.tvView(s, t)) ? ['tv'] : []),
    ...(rules.watchView && differs((s) => rules.watchView!(s, t)) ? ['watch'] : []),
    ...(over && differs((s) => rules.outcome(s)) ? ['result'] : []),
    ...players.filter((p) => differs((s) => rules.phoneView(s, p, t))),
  ].sort();
}
