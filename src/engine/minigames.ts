import { checkOutcome } from '../minigame-kit/checks';
import type { Format, GameCard, Outcome } from '../minigame-kit/contract';
import { SKILLS } from '../shared/betting';
import { MATCH_RULES, type MatchPublicGame } from '../shared/match';
import { MINIGAME_RULES, type MatchPublicMinigame, type MinigamePhone, type MinigameScreen, type MinigameStage, type MinigameTv, type MoveAnswer } from '../shared/minigame';
import type { PlayerId } from '../shared/types';
import { ask, become, GameFault, isDue, newAttempt, runBatch, savedAnswer, startClock, stopClock, viewMoment, type AnyRules, type Attempt, type SavedMove } from './attempt';
import { rule } from './foundation/errors';
import { FINALE_PRIZE, GAME_PRIZE, gameStream, pick, pickRepresentative, settleGame, shuffle, type GameSlot } from './foundation/games';
import { namedStream } from './foundation/streams';
import { note, type MatchState, type Play } from './play';
import { fits, personFor } from './playtest';

/**
 * Real minigames at the end of a round: which one, who plays, one attempt from getting ready to the reveal, and paying it
 * once. What a move does, and in which order, is in `attempt.ts`. Rounds that no real game fits are made up in
 * `simulatedGames.ts`.
 */

/** A game as the server hands it to the match. The engine never looks for games itself. */
export interface MatchGame {
  card: GameCard;
  rules: AnyRules;
  fingerprint: string;
}

/** What a round is played with, or null for a made-up result. Drawn for the whole match at the start, and hidden. */
export interface GamePick {
  game: string;
  format: Format;
}

/** The minigame in progress. Everything in here is saved, and most of it is secret. */
export interface Minigame extends Attempt {
  round: number;
  game: string;
  format: Format;
  sides: PlayerId[][];
  stage: MinigameStage;
  ready: PlayerId[];
  out: PlayerId[];
  attempt: number;
  outcome: Outcome | null;
  /** Attempts in which the game itself broke (Q403 A). Nothing else ever counts. */
  failures: { attempt: number; where: string }[];
}

export const sortGames = <T extends { id: string }>(games: readonly T[]): T[] => [...games].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

export const FOR_EVERYONE: Format[] = ['individual', 'team', 'alliance', 'asymmetric'];

/**
 * Picks a game and a format for every round: one that fits and wasn't used yet if possible, otherwise the one used longest
 * ago (Q301 B). `sizes` are the players per team. The order in which the games were found makes no difference.
 */
export function chooseGames(slots: readonly GameSlot[], sizes: readonly number[], games: readonly Pick<GameCard, 'id' | 'formats' | 'players'>[], draw: () => number): (GamePick | null)[] {
  const sorted = sortGames(games);
  const used = new Map<string, number>();
  const any = <T>(list: readonly T[]) => pick(list, () => 1, draw);
  return slots.map(({ everyone }, i) => {
    const fitting = sorted
      .map((card) => ({ id: card.id, formats: (everyone ? FOR_EVERYONE : (['onePerTeam'] as const)).filter((f) => fits(card, f, sizes)) }))
      .filter((g) => g.formats.length);
    if (!fitting.length) return null;
    const last = (id: string) => used.get(id) ?? -1;
    const longest = Math.min(...fitting.map((g) => last(g.id)));
    const { id, formats } = any(fitting.filter((g) => last(g.id) === longest));
    used.set(id, i);
    return { game: id, format: any(formats) };
  });
}

/** Its own random numbers, so games never shift dice, stars or shops. */
export const choiceStream = (s: Pick<MatchState, 'streams' | 'seed'>) => namedStream(s.streams, 'minigames', s.seed);

export function gameOf(games: readonly MatchGame[], { game }: Pick<Minigame, 'game'>): MatchGame {
  const found = games.find((g) => g.card.id === game);
  // The server checks this before it opens a saved match.
  if (!found) throw new Error(`the match uses the minigame "${game}", which isn't there`);
  return found;
}

const playersOf = (mg: Minigame): PlayerId[] => mg.sides.flat();
const isHere = (s: MatchState, id: PlayerId) => s.players.some((p) => p.id === id && p.connected);
const isRunning = (stage: MinigameStage) => stage === 'countdown' || stage === 'live';

/** The players whom the game waits for. Before the countdown that is anyone who isn't ready. */
export function missingFromMinigame(s: MatchState): PlayerId[] {
  const mg = s.play?.minigame;
  if (!mg) return [];
  const inIt = playersOf(mg).filter((id) => !mg.out.includes(id) && !mg.without.includes(id));
  if (mg.stage === 'brief') return inIt.filter((id) => !mg.ready.includes(id));
  return isRunning(mg.stage) ? inIt.filter((id) => !isHere(s, id)) : [];
}

// ---------- one attempt ----------

/** Picks who plays this round, and saves it before anybody hears of it. */
export function openMinigame(s: MatchState, play: Play, { game, format }: GamePick): void {
  const { ledger, attendance } = play;
  const { round, members } = ledger;
  const draw = (index: number) => gameStream(s.streams, s.seed, members, index);
  const everyone = members.flat().sort((a, b) => a - b);
  const mixed = format === 'alliance' || format === 'asymmetric' ? shuffle(everyone, draw(4)) : everyone;
  const cut = format === 'asymmetric' ? 1 : Math.floor(mixed.length / 2);
  const sides = {
    individual: () => everyone.map((seat) => [seat]),
    team: () => members,
    alliance: () => [mixed.slice(0, cut), mixed.slice(cut)],
    asymmetric: () => [mixed.slice(0, cut), mixed.slice(cut)],
    onePerTeam: () => members.map((team) => [personFor(s, team, attendance) ?? pickRepresentative(team, attendance, round, draw(1))]),
  }[format]();
  play.minigame = {
    ...newAttempt(),
    round,
    game,
    format,
    sides: sides.map((side) => side.map((seat) => play.seats[seat - 1])),
    stage: 'brief',
    ready: [],
    out: [],
    attempt: 1,
    outcome: null,
    failures: [],
  };
  s.phase = 'contest';
  s.endsAt = null;
}

export const recordOf = (play: Play, round: number) => play.records.find((r) => r.round === round);

/** The minigame that a command means. A round that is over refuses everything, so nothing about it can happen twice. */
function current(s: MatchState, round: unknown, attempt: unknown): Minigame {
  const { play } = s;
  rule(play, 'wrong_phase');
  rule(!play.records.some((r) => r.round === round), 'already_settled');
  const mg = play.minigame;
  rule(mg && mg.round === round && mg.attempt === attempt, 'stale');
  return mg;
}

/** Everyone who is still in is ready, so the countdown can begin. */
function beginIfReady(mg: Minigame): void {
  if (playersOf(mg).every((id) => mg.ready.includes(id) || mg.out.includes(id))) mg.stage = 'countdown';
}

export function getReady(s: MatchState, playerId: PlayerId, round: number, attempt: number): void {
  const mg = current(s, round, attempt);
  rule(playersOf(mg).includes(playerId), 'not_playing');
  rule(mg.stage === 'brief', 'wrong_phase');
  // Back in time after all.
  mg.out = mg.out.filter((id) => id !== playerId);
  if (!mg.ready.includes(playerId)) mg.ready.push(playerId);
  beginIfReady(mg);
}

/** The countdown is over. The first time, this draws what the game needs. */
function go(s: MatchState, mg: Minigame, { card, rules }: MatchGame): void {
  if (mg.state === null) {
    const name = `minigame/${mg.round}/${mg.attempt}`;
    // Q336 D: a restart repeats the same content, unless the first attempt gave answers away.
    const draw = namedStream(s.streams, name, s.seed, card.restart === 'same' ? `minigame/${mg.round}/1` : name);
    become(mg, 'setup', () => rules.setup({ sides: structuredClone(mg.sides), draw, practice: false }));
    for (const id of mg.out) become(mg, 'away', () => rules.away(mg.state, id, true, 0));
  }
  startClock(mg, s.endsAt!);
  mg.stage = 'live';
  s.endsAt = null;
}

/** Decides the outcome. It is saved before the TV shows it, and nobody is paid until the show is over. */
function lock(s: MatchState, mg: Minigame, game: MatchGame, at: number): void {
  const outcome = ask('outcome', () => game.rules.outcome(mg.state));
  ask('outcome', () => {
    for (const id of mg.out) if (outcome.scores[id] !== undefined) outcome.scores[id] = null;
    checkOutcome(outcome, mg.sides);
  });
  mg.outcome = outcome;
  mg.stage = 'locked';
  mg.zeroAt = null;
  s.endsAt = at + MINIGAME_RULES.revealMs;
}

/** Something that has to go through the game's own order, while it is live. */
export const isLive = (s: MatchState): boolean => s.phase === 'contest' && s.play?.minigame?.stage === 'live';

/** Whether anything has to be saved by this moment of the server's time. */
export function minigameDue(s: MatchState, games: readonly MatchGame[], upTo: number, saveEvery: number): boolean {
  const mg = s.play!.minigame!;
  const { card, rules } = gameOf(games, mg);
  const t = upTo - mg.zeroAt!;
  return t - mg.clock >= saveEvery || (t > mg.clock && isDue(mg, rules, card.seconds, t));
}

/** Settles a live game up to and including `upTo`. Returns what each move is answered, and whether more than the clock changed. */
export function playBatch(s: MatchState, games: readonly MatchGame[], upTo: number, moves: readonly SavedMove[]): { answers: MoveAnswer[]; moved: boolean } {
  rule(isLive(s), 'wrong_phase');
  const mg = s.play!.minigame!;
  const game = gameOf(games, mg);
  const zeroAt = mg.zeroAt!;
  // Checked when they arrived as well. A pause may have come in between.
  const known = moves.map((move) => answerNow(s, move));
  const { answers, endedAt, moved } = runBatch(mg, game.rules, game.card.seconds, upTo, moves.filter((_, i) => !known[i]));
  if (endedAt !== null) lock(s, mg, game, zeroAt + endedAt);
  return { answers: known.map((answer) => answer ?? answers.shift()!), moved };
}

/** What a move is told without asking the game, or null if the game has to decide. */
export function answerNow(s: MatchState, { player, round, attempt, stretch, n }: Pick<SavedMove, 'player' | 'round' | 'attempt' | 'stretch' | 'n'>): MoveAnswer | null {
  const no = (error: string): MoveAnswer => ({ ok: false, n, error });
  if (s.play && recordOf(s.play, round)) return no('already_settled');
  const mg = s.play?.minigame;
  if (!mg || mg.round !== round || mg.attempt !== attempt) return no('stale');
  if (!playersOf(mg).includes(player) || mg.out.includes(player)) return no('not_playing');
  if (mg.stretch !== stretch) return no('stale');
  const saved = savedAnswer(mg, player, n);
  if (saved) return saved;
  if (mg.stage === 'live') return null;
  return no({ brief: 'not_started', countdown: 'not_started', locked: 'locked', broken: 'game_failed' }[mg.stage]);
}

/**
 * Stops or starts the clock after anything that could matter to it. It stands still while the match is paused or somebody
 * who plays is missing (Q330 A), and counts down again before it goes on. Somebody who only watches stops nothing.
 */
export function holdMinigame(s: MatchState, paused: boolean): void {
  const mg = s.play?.minigame;
  if (!mg || !isRunning(mg.stage)) return;
  if (paused || missingFromMinigame(s).length) {
    stopClock(mg);
    mg.stage = 'countdown';
    s.endsAt = null;
  } else if (mg.stage === 'countdown') s.endsAt ??= s.now + MINIGAME_RULES.countdownMs;
}

/** The countdown or the reveal is over. */
export function minigameTimeUp(s: MatchState, games: readonly MatchGame[]): void {
  const mg = s.play!.minigame!;
  if (mg.stage === 'countdown') go(s, mg, gameOf(games, mg));
  else if (mg.stage === 'locked') settleMinigame(s, s.play!, mg, gameOf(games, mg));
}

/**
 * The host goes on without these players, and hears who that is. Before GO they are left out: no score, and it doesn't
 * count as played. After GO they keep what they have (Q401 A).
 */
export function goOnWithout(s: MatchState, games: readonly MatchGame[], round: number, attempt: number, playerIds: PlayerId[]): PlayerId[] {
  const mg = current(s, round, attempt);
  rule(Array.isArray(playerIds), 'malformed');
  rule(mg.stage !== 'locked' && mg.stage !== 'broken', mg.stage === 'locked' ? 'locked' : 'wrong_phase');
  const waited = mg.stage === 'brief' ? playersOf(mg).filter((id) => !mg.out.includes(id) && (!mg.ready.includes(id) || !isHere(s, id))) : missingFromMinigame(s);
  const names = waited.filter((id) => playerIds.includes(id));
  rule(names.length, 'player_is_back');
  if (mg.state === null) {
    mg.out.push(...names);
    mg.ready = mg.ready.filter((id) => !names.includes(id));
    if (mg.stage === 'brief') beginIfReady(mg);
    return names;
  }
  const game = gameOf(games, mg);
  for (const id of names) {
    mg.without.push(id);
    become(mg, 'away', () => game.rules.away(mg.state, id, true, Math.max(0, mg.clock)));
  }
  // Everyone else may have been done already.
  if (ask('finished', () => game.rules.finished(mg.state))) lock(s, mg, game, s.now);
  return names;
}

/** They play again from here on. Nothing is filled in for the time they were away. */
export function backInMinigame(s: MatchState, games: readonly MatchGame[], playerId: PlayerId): void {
  const mg = s.play?.minigame;
  if (!mg || !isRunning(mg.stage) || !mg.without.includes(playerId)) return;
  mg.without = mg.without.filter((id) => id !== playerId);
  mg.backAt[playerId] = mg.clock;
  const { rules } = gameOf(games, mg);
  become(mg, 'away', () => rules.away(mg.state, playerId, false, Math.max(0, mg.clock)));
}

/** Q336 D: the same game, players and prize. What happened in the old attempt counts for nothing. */
export function restartMinigame(s: MatchState, round: number, attempt: number): void {
  const mg = current(s, round, attempt);
  rule(mg.stage !== 'locked', 'locked');
  rule(mg.stage !== 'brief', 'wrong_phase');
  Object.assign(mg, { ...newAttempt(), stage: 'brief', ready: [], out: [], attempt: mg.attempt + 1 } satisfies Partial<Minigame>);
  s.endsAt = null;
  note(s, `The host restarts the round ${round} game`);
}

/** The game's own rules broke. Everything stays as it was last saved, and the host decides (Q403 A). */
export function minigameFailed(s: MatchState, round: number, attempt: number, where: string): void {
  const mg = current(s, round, attempt);
  rule(isRunning(mg.stage), 'wrong_phase');
  mg.failures.push({ attempt, where });
  mg.stage = 'broken';
  mg.zeroAt = null;
  mg.state = null;
  s.endsAt = null;
}

const mayVoid = (mg: Minigame) => mg.stage === 'broken' && mg.failures.length >= MINIGAME_RULES.failuresToVoid;

// ---------- the end of the round ----------

export function skipReveal(s: MatchState, games: readonly MatchGame[], round: number, attempt: number): void {
  const mg = current(s, round, attempt);
  rule(mg.stage === 'locked', 'wrong_phase');
  settleMinigame(s, s.play!, mg, gameOf(games, mg));
}

/** Writes down that the round is over, in the same step as everything it changes. */
export function closeGame(s: MatchState, play: Play, ended: 'won' | 'none' | 'void', simulated: boolean): void {
  const { round } = play.ledger;
  rule(!recordOf(play, round), 'already_settled');
  play.records.push({ id: `scheduled/${round}`, round, ended, simulated });
  play.minigame = null;
  s.phase = 'scheduledGame';
  // Trying a game on its own goes on when somebody asks for another round.
  s.endsAt = s.playtest?.mode === 'direct' ? null : s.now + MATCH_RULES.gameResultMs;
}

function show(play: Play, mg: Minigame, card: GameCard, players: PlayerId[]): MatchPublicGame {
  return {
    round: mg.round,
    everyone: mg.format !== 'onePerTeam',
    finale: mg.round === play.totalRounds,
    players,
    winners: [],
    skill: skillOf(card),
    sides: mg.sides,
    teams: [],
    coins: 0,
    simulated: false,
    ended: 'void',
    game: mg.game,
    outcome: null,
  };
}
const skillOf = ({ skill }: GameCard) => SKILLS.findIndex(({ name }) => name === skill);

/** Result, attendance, evidence for the odds and coins, all in one step and once. */
function settleMinigame(s: MatchState, play: Play, mg: Minigame, { card }: MatchGame): void {
  rule(mg.outcome, 'wrong_phase');
  const { round } = mg;
  const { winners } = mg.outcome;
  const seatOf = (id: PlayerId) => play.seats.indexOf(id) + 1;
  const isIn = (id: PlayerId) => !mg.out.includes(id);
  const won = winners === 'none' ? [] : winners.flatMap((side) => mg.sides[side]).filter(isIn);
  const { teams, coins } = settleGame(play.ledger, play.attendance, {
    round,
    finale: round === play.totalRounds,
    seats: playersOf(mg).filter(isIn).map(seatOf),
    winners: winners === 'none' ? 'none' : won.map(seatOf),
  });
  play.game = { ...show(play, mg, card, playersOf(mg).filter(isIn)), winners: won, teams, coins, ended: winners === 'none' ? 'none' : 'won', outcome: mg.outcome };
  // Sides are kept apart here even if one team has several of them (Q402 A). A round without a winner says nothing about anybody.
  if (winners !== 'none') {
    const sides = mg.sides.map((side, i) => ({ side: side.filter(isIn), won: winners.includes(i) })).filter((x) => x.side.length);
    play.results.push({ round, skill: skillOf(card), sides: sides.map((x) => x.side), won: sides.flatMap((x, i) => (x.won ? [i] : [])) });
  }
  const names = teams.map((t) => s.draw!.names[t]).join(' and ');
  note(s, winners === 'none' ? `Round ${round} game: no winner` : `Round ${round} game: ${names} won ${coins} coins`);
  closeGame(s, play, winners === 'none' ? 'none' : 'won', false);
}

/** Q403 A: ends a round whose game broke twice. No coins, and it counts for nobody. */
export function voidMinigame(s: MatchState, games: readonly MatchGame[], round: number, attempt: number): void {
  const mg = current(s, round, attempt);
  rule(mayVoid(mg), 'wrong_phase');
  const play = s.play!;
  play.game = show(play, mg, gameOf(games, mg).card, []);
  note(s, `The round ${round} game broke, so the round doesn’t count`);
  closeGame(s, play, 'void', false);
}

// ---------- what each screen gets ----------

export function publicMinigame(s: MatchState, games: readonly MatchGame[]): MatchPublicMinigame | null {
  const mg = s.play?.minigame;
  if (!mg) return null;
  const { id, title, howTo, seconds } = gameOf(games, mg).card;
  const { round, format, stage, attempt, stretch, sides, ready, out, without, zeroAt, clock, failures } = mg;
  return structuredClone({
    round,
    game: { id, title, howTo, seconds },
    format,
    finale: round === s.play!.totalRounds,
    prize: round === s.play!.totalRounds ? FINALE_PRIZE : GAME_PRIZE,
    stage,
    attempt,
    stretch,
    sides,
    ready,
    out,
    without,
    zeroAt,
    // While it runs, how far it has been saved is nobody's business.
    clock: zeroAt === null ? clock : 0,
    failures: failures.length,
    mayVoid: mayVoid(mg),
  });
}

/** The game's view for one screen. Null while the game stands still, so a pause never gives more time to look. */
function screenFor(mg: Minigame, { rules }: MatchGame, now: number, covered: boolean, view: (t: number) => unknown): MinigameScreen {
  if (mg.stage !== 'locked' && (mg.stage !== 'live' || covered)) return { covered: true, view: null };
  return { covered: false, view: ask('view', () => structuredClone(view(viewMoment(mg, rules, now)) ?? null)) };
}

export function tvMinigame(s: MatchState, games: readonly MatchGame[], now: number, notSaving: boolean): MinigameTv | null {
  const mg = s.play?.minigame;
  if (!mg) return null;
  const game = gameOf(games, mg);
  return { ...screenFor(mg, game, now, notSaving, (t) => game.rules.tvView(mg.state, t)), result: mg.outcome && structuredClone(mg.outcome), notSaving };
}

export function phoneMinigame(s: MatchState, games: readonly MatchGame[], now: number, covered: boolean, playerId: PlayerId): MinigamePhone | null {
  const mg = s.play?.minigame;
  if (!mg) return null;
  const game = gameOf(games, mg);
  const playing = playersOf(mg).includes(playerId) && !mg.out.includes(playerId);
  const view = (t: number) => (playing ? game.rules.phoneView(mg.state, playerId, t) : game.rules.watchView?.(mg.state, t));
  return { playing, last: mg.last[playerId] ?? 0, ...screenFor(mg, game, now, covered, view) };
}

/** Lines for the log on the laptop. An error's own message could hold an answer, so only the places in the code are named. */
export function describeFault(mg: Pick<Minigame, 'game' | 'round' | 'attempt'>, fault: GameFault): string {
  const places = String((fault.cause as Error | undefined)?.stack ?? '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 4);
  return [`The minigame "${mg.game}" broke in ${fault.where} (round ${mg.round}, attempt ${mg.attempt}).`, ...places].join('\n');
}
