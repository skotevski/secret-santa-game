import { exitsFrom, kindNow, LEVER_NAMES, leverAt, routeName, STAR_SITES, START, stopsNow, type SpaceId } from '../shared/board';
import { teamDef } from '../shared/config';
import { ITEM, ITEM_RULES, SHOPS, type Counter } from '../shared/items';
import { isEncounterStep } from '../shared/encounters';
import { MINIGAME_RULES, type MinigameMove, type MinigameScreen, type MinigameTv, type MoveAnswer } from '../shared/minigame';
import type { Luck } from '../shared/fortune';
import { checkName } from '../shared/lobby';
import {
  MATCH_RULES,
  TEAM_SHAPES,
  drawProblem,
  nextDrawTeam,
  roundsFor,
  teamSizes,
  type GreyboxSettings,
  type MatchHostCommand,
  type MatchPauseReason,
  type MatchPlayerCommand,
  type MatchPrivateState,
  type MatchPublicState,
  type MatchRecovery,
} from '../shared/match';
import { BOT_NAME, type PlaytestSetup } from '../shared/playtest';
import type { CommandResult, PlayerId } from '../shared/types';
import { backInContest, cancelBet, closeBetting, holdClock, missingFromContest, placeBet, playWithout, privateBetting, publicBetting } from './betting';
import { backInAuction, bidWithout, closeAuction, holdAuction, missingFromAuction, placeBid, privateAuction, publicAuction } from './auction';
import { answerBoss, startBoss } from './boss';
import { answerAtCasino, CASINO, carryOn, doorFor, enterCasino, offerCredit, redeemTicket } from './casino';
import { carryOnChance, nominate, sameReel, startChance, stopReel } from './chance';
import { answerEncounter, carryOnEncounter, startDuel, startSolo } from './encounters';
import { GameFault, type SavedMove } from './attempt';
import { Desk } from './desk';
import { spinFortune } from './fortune';
import { RuleError, rule } from './foundation/errors';
import { holds, openInventory, restock, takeOut, uniform } from './foundation/inventory';
import { available, closeRound, openLedger, post } from './foundation/ledger';
import { gameStream, planGames, settleGame, type GameSlot } from './foundation/games';
import {
  answerNow,
  backInMinigame,
  choiceStream,
  chooseGames,
  closeGame,
  describeFault,
  gameOf,
  getReady,
  goOnWithout,
  holdMinigame,
  isLive,
  minigameDue,
  minigameFailed,
  minigameTimeUp,
  missingFromMinigame,
  openMinigame,
  phoneMinigame,
  playBatch,
  publicMinigame,
  restartMinigame,
  skipReveal,
  tvMinigame,
  voidMinigame,
  type GamePick,
  type MatchGame,
} from './minigames';
import { atStar, canPull, openRace, sellStar, setEffects, step, stepBack, stepInto, takeEarlyArrival, unlockLevers, waysBack } from './foundation/race';
import { moveAt, pawnControllers, rollOpening } from './foundation/schedule';
import { namedStream, stream } from './foundation/streams';
import {
  ask,
  askingPrice,
  bagNote,
  choiceId,
  currentMove,
  doubled,
  lapse,
  nameOf,
  newTurn,
  note,
  offerId,
  requireShown,
  revealNext,
  sceneNow,
  showFirst,
  teamName,
  type Choice,
  type Draw,
  type MatchState,
  type Permission,
  type Play,
  type Todo,
} from './play';
import { block, counterfeitCaught, drainOf, mayUseAfterRoll, movementDraw, openCapsules, pull, showRoll, strike, usableNow, useItem } from './powers';
import { forceFirstRound, gameTried, NO_LAST_ROUND, openPlaytest, publicPlaytest, seatComputers, seated, takeSeat, TEST_ROUNDS, useOnBoard, type Playtest } from './playtest';
import { decisionOf, offerQuestion, questionOf } from './questions';
import { endEvents, payOnTheWay, startEvent } from './regions';
import { applyScenario } from './scenarios';
import { answerOffer, buy, canBuy, leaveShop, offerFree, offersAt, send, sendableFrom, sendsOf, takeFree, visitShop } from './shop';
import { simulateGame } from './simulatedGames';
import { startTrickster } from './trickster';
import { halfPrice } from './worth';

export type { MatchState } from './play';

/** Everything that can change a match. These are what the journal stores and replays. */
export type MatchInput =
  /** `seat` only while trying a minigame. */
  | { kind: 'join'; now: number; name: string; token: string; seat?: number }
  | { kind: 'hostConnected'; now: number; connected: boolean }
  | { kind: 'playerConnected'; now: number; playerId: PlayerId; connected: boolean }
  | { kind: 'hostCommand'; now: number; commandId: string; command: MatchHostCommand }
  | { kind: 'playerCommand'; now: number; playerId: PlayerId; commandId: string; command: MatchPlayerCommand }
  | { kind: 'tick'; now: number }
  /** The server restarted: nobody is connected and the match waits for the host. */
  | { kind: 'recovered'; now: number }
  /** A live minigame up to and including `now`: the moves that arrived, and what happened last in that millisecond. */
  | { kind: 'batch'; now: number; moves: SavedMove[]; then: (Queued | { kind: 'savesFailed'; now: number })[] }
  /** Saving failed for so long that a minigame stopped. Written by the first save that works again. */
  | { kind: 'savesFailed'; now: number }
  /** The rules of a minigame broke. What they were doing is not saved, so a replay never runs into it again. */
  | { kind: 'gameFailed'; now: number; round: number; attempt: number; where: string };

/** What has to wait its turn while a minigame is live. */
type Queued = Extract<MatchInput, { kind: 'hostConnected' | 'playerConnected' | 'hostCommand' | 'playerCommand' }>;
const isQueued = (input: MatchInput): input is Queued => ['hostConnected', 'playerConnected', 'hostCommand', 'playerCommand'].includes(input.kind);
/** A phone or the TV came or went. That is a fact, so it can't be refused, only saved later. */
const isPresence = (input: MatchInput): input is Extract<MatchInput, { kind: 'hostConnected' | 'playerConnected' }> => input.kind === 'hostConnected' || input.kind === 'playerConnected';
const isCommand = (input: MatchInput) => input.kind === 'hostCommand' || input.kind === 'playerCommand';

/** Bets and bids. They change nothing that anyone outside the team may notice, not even that it happened. Refused ones count too. */
const isPrivate = (input: MatchInput): input is Extract<MatchInput, { kind: 'playerCommand' }> =>
  input.kind === 'playerCommand' && ['bet', 'cancelBet', 'bid'].includes(input.command?.type);

type Applied = { ok: true; duplicate?: boolean; unchanged?: boolean; batch?: Batch };
/** What a batch came to: the answers to its moves, the results of what came last, and whether any screen could change. */
interface Batch {
  answers: MoveAnswer[];
  results: CommandResult[];
  heard: boolean;
}
type Committed = CommandResult & { batch?: Batch; fault?: GameFault };

/** Older ids can be forgotten: a draw, turn or choice command that old names one that is over, so it is stale. */
const REMEMBERED_COMMANDS = 64;
const MAX_COMMAND_ID = 64;
const MAX_COMMAND_LENGTH = 500;
/** How often the clock is saved while a timer runs. A crash can give back at most this much of the timer. */
const CLOCK_SAVE_MS = 1000;
/** In a live minigame, so that a clock that looks ten times a second saves at least once in any second. */
const LIVE_SAVE_MS = 900;

export interface MatchOptions {
  roomCode: string;
  seed: number;
  /** Opens the match in a prepared test situation instead of an ordinary start. See `scenarios.ts`. */
  scenario?: string;
  /** Opens the match to try one of its minigames. Never set for ordinary play. See `playtest.ts`. */
  playtest?: PlaytestSetup;
  /** Continue from a checkpoint instead of an empty lobby. */
  state?: MatchState;
  /** The minigames this match may use, all of them ready. Without any, every round's result is made up. */
  games?: readonly MatchGame[];
}

/**
 * Server-side greybox match. Each input runs on a draft, is saved, and only then becomes the live state,
 * so a refused action, a rule bug or a failed save changes nothing. It never reads the clock or an unnamed
 * random source, which makes replaying the saved inputs exact.
 */
export class MatchEngine {
  /** Called with each accepted input before it takes effect. Throwing refuses the input. */
  onSave: ((input: MatchInput, next: MatchState) => void) | null = null;
  private state: MatchState;
  private now: number;
  private onlyFor: number | null = null;
  private readonly games: readonly MatchGame[];
  private readonly desk = new Desk<Queued>();
  /** A view that broke, and in which attempt. The next tick notes it, because looking at a match never changes it. */
  private brokenView: { fault: GameFault; round: number; attempt: number } | null = null;
  /** Something happened between two ticks that the room hasn't heard of. */
  private unheard = false;
  private lastFault = '';

  constructor({ roomCode, seed, scenario, playtest, state, games = [] }: MatchOptions) {
    this.games = games;
    this.state = state ?? {
      roomCode,
      seed,
      scenario: scenario ?? null,
      ...(playtest && { playtest: openPlaytest(playtest, cardOf(games, playtest)) }),
      version: 0,
      quiet: 0,
      now: 0,
      phase: 'lobby',
      hostConnected: false,
      pausedByHost: false,
      recovered: false,
      saveFailed: false,
      pausedAt: null,
      joined: 0,
      players: [],
      settings: { trio: false, length: 'standard', customRounds: 20 },
      draws: 0,
      draw: null,
      endsAt: null,
      streams: {},
      play: null,
      accepted: {},
      log: [],
    };
    this.now = this.state.now;
  }

  get roomCode(): string {
    return this.state.roomCode;
  }

  get version(): number {
    return this.state.version;
  }

  get clock(): number {
    return this.now;
  }

  /**
   * The team that alone may hear about what was last accepted, or null if everyone may. A bet or a bid changes nothing
   * that the others can see, so telling them would only give away that somebody made one.
   */
  get privateTo(): number | null {
    return this.onlyFor;
  }

  /** A copy of the complete state, for checkpoints and tests. Contains hidden information. */
  checkpoint(): MatchState {
    return structuredClone(this.state);
  }

  /**
   * A deadline that has passed is settled before anything else, whether or not the timer has looked yet. What a
   * player pressed too late then meets the match as it really is. The timeout is saved as an input of its own, so
   * the timeline may move on even when `input` itself is refused: compare `version` to find out.
   *
   * Bets and bids are the exception. They check the deadlines themselves and leave the timeline and the clock as they are, because
   * everyone can see those.
   *
   * While a minigame is live, only its batches move the match on. Everything else waits there for the end of its
   * millisecond, so that it can't overtake a move. Then the result is `queued`, and `reply` gets the real one.
   *
   * A phone or TV that comes or goes is never forgotten if it can't be saved. It happens later, before anything else does.
   */
  apply(input: MatchInput, reply?: (result: CommandResult) => void): CommandResult {
    const seen = this.now;
    this.now = Math.max(this.now, input.now);
    const keep = (result: CommandResult): CommandResult => {
      if (!result.ok && result.error === 'save_failed' && isPresence(input)) this.desk.late.push({ ...input, now: this.now });
      return result;
    };
    if ((isQueued(input) || input.kind === 'join') && !isPrivate(input)) {
      if (!this.catchUp()) return keep({ ok: false, error: 'save_failed' });
      if (timerDue(this.state, this.now)) {
        const settled = this.run({ kind: 'tick', now: this.now });
        if (!settled.ok) return keep(settled);
      }
      if (isLive(this.state) && isQueued(input)) {
        this.desk.watch(this.now);
        if (this.notSaving && isCommand(input)) return { ok: false, error: 'save_failed' };
        this.desk.actions.push({ input: { ...input, now: this.now }, reply });
        return { ok: true, queued: true };
      }
    }
    const { batch: _, fault: __, ...result } = this.run(input, input.kind === 'batch' ? input.now : this.now);
    if (isPrivate(input)) this.now = seen;
    return keep(result);
  }

  /**
   * Outside a live minigame: saves what couldn't be saved when it happened, before anything else can. Returns false if that
   * still doesn't work.
   */
  private catchUp(): boolean {
    this.desk.watch(this.now);
    if (isLive(this.state)) return true;
    const { version } = this;
    const done = this.saveLate();
    if (this.version !== version) this.unheard = true;
    return done;
  }

  private saveLate(): boolean {
    const { desk } = this;
    if (desk.frozenAt !== null) {
      // First of all, so that no countdown or reveal runs out that nobody could save.
      const at = Math.min(desk.frozenAt, desk.late[0]?.now ?? Infinity);
      if (this.state.phase === 'contest' && !this.commit({ kind: 'savesFailed', now: at }, at).ok) return false;
      desk.thaw();
    }
    while (desk.late.length) {
      const [input] = desk.late;
      if (timerDue(this.state, input.now) && !this.run({ kind: 'tick', now: input.now }, input.now).ok) return false;
      if (isLive(this.state)) {
        desk.actions.unshift(...desk.late.splice(0).map((late) => ({ input: late })));
        return true;
      }
      const result = this.run(input, input.now);
      if (!result.ok && result.error === 'save_failed') return false;
      desk.late.shift();
    }
    return true;
  }

  /** Commits an input. If a minigame's rules broke in it, that is saved instead. */
  private run(input: MatchInput, at = this.now): Committed {
    const result = this.commit(input, at);
    if (!result.fault) return result;
    const noted = this.noteFault(result.fault);
    if (!noted.ok) return noted;
    // Somebody dropped out or came back all the same.
    return isCommand(input) || input.kind === 'batch' ? { ok: false, error: 'game_failed' } : this.commit(input, at);
  }

  private describe(fault: GameFault): void {
    const text = describeFault(this.state.play!.minigame!, fault);
    if (text !== this.lastFault) console.error(text);
    this.lastFault = text;
  }

  private noteFault(fault: GameFault): CommandResult {
    const mg = this.state.play!.minigame!;
    this.describe(fault);
    return this.commit({ kind: 'gameFailed', now: this.now, round: mg.round, attempt: mg.attempt, where: fault.where });
  }

  private commit(input: MatchInput, at = this.now): Committed {
    const next = structuredClone(this.state);
    next.now = Math.max(next.now, at);
    let result: Applied;
    try {
      result = reduce(next, input, this.games);
    } catch (err) {
      if (err instanceof RuleError) return { ok: false, error: err.code };
      if (err instanceof GameFault) return { ok: false, error: 'game_failed', fault: err };
      console.error(`Match input "${input.kind}" failed and was not applied:`, err);
      return { ok: false, error: 'internal_error' };
    }
    if (result.duplicate) return { ok: true, duplicate: true };
    if (result.unchanged) return { ok: true };
    next.version++;
    // Otherwise the next save of the clock would come later, and the public version with it.
    if (isPrivate(input)) next.now = this.state.now;
    try {
      this.onSave?.({ ...input, now: at }, next);
    } catch (err) {
      console.error(`Match input "${input.kind}" could not be saved and was not applied:`, err);
      // While a countdown or reveal runs, too long without saves has to stop it.
      if (this.state.phase === 'contest' && clockRunning(this.state)) this.desk.failed(this.now);
      return { ok: false, error: 'save_failed' };
    }
    this.desk.saved();
    this.onlyFor = isPrivate(input) ? teamOf(next, input.playerId) : null;
    this.state = next;
    return result.batch ? { ok: true, batch: result.batch } : { ok: true };
  }

  /**
   * A move in the live minigame. The time it arrived is noted at once. `reply` hears nothing until the move is saved, which
   * takes until its millisecond is over: see `waitsUntil`.
   */
  receive(player: PlayerId, message: unknown, now: number, reply: (answer: MoveAnswer) => void): void {
    this.now = Math.max(this.now, now);
    if (this.catchUp() && timerDue(this.state, this.now) && this.run({ kind: 'tick', now: this.now }).ok) this.unheard = true;
    const { round, attempt, stretch, n, at, data = null } = (message ?? {}) as MinigameMove;
    const no = (error: string) => reply({ ok: false, n: Number.isInteger(n) ? n : 0, error });
    if (![round, attempt, stretch, n].every((x) => Number.isInteger(x) && x > 0) || typeof at !== 'number' || !Number.isFinite(at)) return no('malformed');
    if (JSON.stringify(data).length > MINIGAME_RULES.maxLength) return no('too_long');
    if (!this.desk.mayTake(player, this.now)) return no('slow_down');
    const move: SavedMove = { player, round, attempt, stretch, n, at, got: this.now, data };
    const answer = answerNow(this.state, move);
    if (answer) return reply(answer);
    if (this.notSaving) return no('save_failed');
    this.desk.moves.push({ move, reply });
  }

  /** When the next `tick` could save something that waits in a live minigame, or null if nothing does. */
  get waitsUntil(): number | null {
    return this.desk.closesAt;
  }

  /** Saving has failed for so long that the minigame stands still. */
  get notSaving(): boolean {
    return this.desk.frozenAt !== null;
  }

  /** Saves what has happened in a live minigame, up to the last millisecond that is over. Returns whether any screen could change. */
  private settleLive(): boolean {
    const { desk } = this;
    let heard = false;
    desk.watch(this.now);
    const seen = this.brokenView;
    const mg = this.state.play?.minigame;
    if (seen && isLive(this.state) && mg?.round === seen.round && mg.attempt === seen.attempt) {
      heard = this.noteFault(seen.fault).ok;
      // The game doesn't go on until it is written down.
      if (!heard) {
        desk.failed(this.now);
        return false;
      }
    }
    this.brokenView = null;
    while (isLive(this.state)) {
      const cut = desk.cut();
      const upTo = Math.min(this.now - 1, cut?.at ?? Infinity);
      const ends = cut?.at === upTo;
      const due = desk.moves.filter(({ move }) => move.got <= upTo);
      if (!ends && !due.length && !minigameDue(this.state, this.games, upTo, LIVE_SAVE_MS)) return heard;
      const actions = ends ? cut.actions : [];
      const then: Extract<MatchInput, { kind: 'batch' }>['then'] = [...actions.map((a) => a.input), ...(ends && cut.frozen ? [{ kind: 'savesFailed' as const, now: upTo }] : [])];
      const result = this.run({ kind: 'batch', now: upTo, moves: due.map((d) => d.move), then }, upTo);
      if (!result.ok && result.error !== 'game_failed') {
        desk.failed(this.now);
        return heard;
      }
      desk.moves = desk.moves.filter((d) => !due.includes(d));
      const { batch } = result as Committed;
      due.forEach(({ move, reply }, i) => reply(batch?.answers[i] ?? { ok: false, n: move.n, error: 'game_failed' }));
      heard ||= !batch || batch.heard;
      // After a fault they still have to happen, and nothing is live any more.
      if (!batch) break;
      desk.actions = desk.actions.filter((a) => !actions.includes(a));
      actions.forEach(({ reply }, i) => reply?.(batch.results[i]));
      if (ends && cut.frozen) desk.thaw();
    }
    return this.clearDesk() || heard;
  }

  /** The minigame stands still, so nothing has to wait for it any longer. */
  private clearDesk(): boolean {
    const { desk, version } = this;
    if (!this.catchUp()) return false;
    if (isLive(this.state)) return this.version !== version;
    for (const { move, reply } of desk.moves.splice(0)) reply(answerNow(this.state, move) ?? { ok: false, n: move.n, error: 'stale' });
    for (const { input, reply } of desk.actions.splice(0)) {
      const result = this.apply(input, reply);
      if (!(result.ok && result.queued)) reply?.(result);
    }
    return this.version !== version;
  }

  addPlayer(name: string, now: number, token: string, seat?: number): { ok: true; playerId: PlayerId } | { ok: false; error: string } {
    const result = this.apply({ kind: 'join', now, name, token, ...(this.state.playtest && { seat }) });
    return result.ok ? { ok: true, playerId: this.state.players.at(-1)!.id } : result;
  }

  /** The seat of the computer player with this number, counted from 1, once there is one. */
  computerPlayer(n: unknown): PlayerId | null {
    return (Number.isInteger(n) && this.state.playtest?.computers[(n as number) - 1]) || null;
  }

  hasPlayer(id: PlayerId): boolean {
    return this.state.players.some((p) => p.id === id);
  }

  setHostConnected(connected: boolean, now: number): void {
    this.apply({ kind: 'hostConnected', now, connected });
  }

  setPlayerConnected(playerId: PlayerId, connected: boolean, now: number): void {
    this.apply({ kind: 'playerConnected', now, playerId, connected });
  }

  hostCommand(env: unknown, now: number, reply?: (result: CommandResult) => void): CommandResult {
    const { commandId, command } = (env ?? {}) as { commandId: string; command: MatchHostCommand };
    return this.apply({ kind: 'hostCommand', now, commandId, command }, reply);
  }

  playerCommand(playerId: PlayerId, env: unknown, now: number, reply?: (result: CommandResult) => void): CommandResult {
    const { commandId, command } = (env ?? {}) as { commandId: string; command: MatchPlayerCommand };
    return this.apply({ kind: 'playerCommand', now, playerId, commandId, command }, reply);
  }

  /** Advances the clock. Returns true when a timer fired and the room should hear about it. */
  tick(now: number): boolean {
    this.now = Math.max(this.now, now);
    const caughtUp = this.catchUp();
    const heard = this.unheard;
    this.unheard = false;
    if (!caughtUp) return heard;
    if (isLive(this.state) || this.desk.waiting) return this.settleLive() || heard;
    if (timerDue(this.state, this.now)) return this.apply({ kind: 'tick', now }).ok || heard;
    if (clockRunning(this.state) && (this.desk.failing || this.now - this.state.now >= CLOCK_SAVE_MS)) this.apply({ kind: 'tick', now });
    return heard;
  }

  publicState(): MatchPublicState {
    const s = this.state;
    const { play, draw, settings } = s;
    const known = orderKnown(s);
    const move = play && currentMove(play);
    const paused = pauseReason(s);
    const inTurn = ['awaitRoll', 'choice', 'betting', 'auction', 'handoff'].includes(s.phase);
    const sizes = draw?.sizes ?? teamSizes(s.players.length, settings.trio);
    return {
      roomCode: s.roomCode,
      version: s.version - s.quiet,
      serverNow: this.now,
      phase: s.phase,
      paused: paused !== null,
      pauseReason: paused,
      pausedAt: s.pausedAt,
      hostConnected: s.hostConnected,
      players: s.players.map((p) => ({ ...p, team: teamOf(s, p.id) })),
      settings: { ...settings, sizes, rounds: play?.totalRounds ?? roundsFor(settings, sizes.length) },
      teams: (draw?.sizes ?? []).map((size, i) => ({
        name: draw!.names[i],
        color: teamDef(i).color,
        shape: TEAM_SHAPES[i],
        size,
        members: membersOf(draw!, i),
        coins: play?.ledger.cash[i] ?? MATCH_RULES.startingCoins,
        stars: play?.stars[i] ?? 0,
        pawns: [2 * i, 2 * i + 1].map((id) => ({
          id,
          space: play?.race.pawns[id] ?? START,
          items: play?.inv.bags[id].length ?? 0,
          bonus: play?.inv.bonus[id] ?? 0,
          tripwire: play?.inv.tripped[id] ?? false,
          detour: play?.inv.detours[id]?.team ?? null,
          drain: play?.inv.drains[id] ?? null,
          slowed: play?.inv.slowed[id] ?? false,
          backwards: play?.inv.backwards[id] ?? false,
        })),
        missesShop: play?.inv.missShop[i] ?? false,
        shopChange: play?.inv.shopChange[i] ?? 0,
        controllers: known ? play!.opening.teams[i].controllers.map((seat) => play!.seats[seat - 1]) : [],
        pawnOrder: known ? [...play!.opening.teams[i].pawns] : [],
      })),
      drawId: drawId(s),
      draw: draw && {
        nextTeam: nextDrawTeam(draw.sizes, draw.picks),
        spins: draw.picks.length,
        last: draw.picks.length ? { spinId: draw.number * 100 + draw.picks.length, ...draw.picks.at(-1)! } : null,
      },
      opening: play && (s.phase === 'opening' || s.phase === 'order') ? publicOpening(s, play) : null,
      order: known ? [...play!.opening.order] : [],
      round: known ? move!.round : 0,
      totalRounds: play?.totalRounds ?? 0,
      doubled: known && doubled(play!),
      board: play && structuredClone(play.race.board),
      star: play && {
        site: play.race.star.site,
        price: askingPrice(play),
        ordinary: play.price,
        next: play.race.star.revealed ? play.race.star.next : null,
      },
      surge: play && structuredClone(play.surge),
      bounty: play && structuredClone(play.bounty),
      turn:
        play && move && inTurn
          ? {
              turnId: move.turn,
              team: move.team,
              pawn: move.pawn,
              activePlayerId: play.seats[move.seat - 1],
              roll: play.turn.roll,
              stepsLeft: play.turn.stepsLeft,
              again: play.turn.again === 'due',
              before: structuredClone(play.turn.before),
              events: structuredClone(play.turn.events),
              seen: play.turn.seen,
              readyAt: play.turn.readyAt,
              endsAt: s.endsAt,
            }
          : null,
      endsAt: s.endsAt,
      nextPlayerId: play && known ? upNext(s, play) : null,
      choice: play?.choice
        ? {
            ...decisionOf(play, play.choice),
            playerId: play.seats[play.choice.seats[0] - 1],
            playerIds: play.choice.seats.map((seat) => play.seats[seat - 1]),
            pawn: play.choice.pawn,
            cover: play.choice.cover,
          }
        : null,
      betting: play && publicBetting(play),
      auction: play && publicAuction(play),
      shops: play ? SHOPS.map((shop) => ({ shop, items: play.inv.shelves[shop].map(({ id, left }) => ({ item: id, left })) })) : [],
      newStock: play && known ? newStock(play) : null,
      scenario: s.scenario,
      playtest: s.playtest ? publicPlaytest(s.playtest, cardOf(this.games, s.playtest), play) : null,
      minigame: publicMinigame(s, this.games),
      game: play && structuredClone(play.game),
      waitingFor: waitingFor(s),
      recovery: recovery(s),
      log: [...s.log],
    };
  }

  /** Everyone whose phone the running minigame needs, from the countdown on. Null while none runs. */
  get minigameNeeds(): PlayerId[] | null {
    const mg = this.state.phase === 'contest' ? this.state.play?.minigame : null;
    return mg && (mg.stage === 'countdown' || mg.stage === 'live') ? mg.sides.flat().filter((id) => !mg.out.includes(id)) : null;
  }

  /** The cue on the TV that everyone in the room can see right now. Never the result. */
  get tvCue(): MinigameScreen {
    const tv = isLive(this.state) ? this.tvMinigame() : null;
    return tv ? { covered: tv.covered, view: tv.view } : { covered: true, view: null };
  }

  /** What the round's minigame shows on the TV. For nobody else: during the reveal it holds the result. */
  tvMinigame(): MinigameTv | null {
    return this.look(() => tvMinigame(this.state, this.games, this.now, this.notSaving));
  }

  /** A view that breaks shows nothing, and the attempt ends with the next tick. */
  private look<T>(view: () => T): T | null {
    try {
      return view();
    } catch (err) {
      if (!(err instanceof GameFault)) throw err;
      const { round, attempt } = this.state.play!.minigame!;
      // Once the result is decided, a picture that breaks can't take it back.
      if (isLive(this.state)) this.brokenView ??= { fault: err, round, attempt };
      else this.describe(err);
      return null;
    }
  }

  /** Names the pending decision for the host. Unlike the choice's own id, it can't be used to answer. */
  get decisionId(): string | null {
    return decisionId(this.state);
  }

  privateState(playerId: PlayerId): MatchPrivateState | null {
    const s = this.state;
    const { play, phase } = s;
    const player = s.players.find((p) => p.id === playerId);
    if (!player) return null;
    const team = teamOf(s, playerId);
    const me: MatchPrivateState = { playerId, name: player.name, team, pawns: [], actions: [], openingDie: null, choice: null, bags: [], usable: [], sending: null, bet: null, auction: null, minigame: null, secrets: { nextStar: null, traps: [], capsules: [] }, bagLog: [] };
    const running = !pauseReason(s);
    if (phase === 'lobby') me.actions = s.playtest ? ['rename', 'takeSeat'] : ['rename'];
    if (running && canRenameTeam(s) && team !== null) me.actions.push('renameTeam');
    if (!play) return me;

    const seat = play.seats.indexOf(playerId) + 1;
    if (phase === 'opening' && play.rolled[seat - 1] < openingDice(play, seat).length) me.openingDie = play.rolled[seat - 1] + 1;
    if (orderKnown(s)) {
      const { inv, race, turn } = play;
      const controllers = Object.entries(pawnControllers(play.opening, turn.turnId, team!)).map(([pawn, controller]) => ({ pawn: Number(pawn), controller }));
      me.pawns = controllers.filter((c) => c.controller === seat).map((c) => c.pawn);
      me.bags = controllers.map(({ pawn, controller }) => ({ pawn, playerId: play.seats[controller - 1], items: inv.bags[pawn].map(({ uid, id }) => ({ uid, item: id, sends: sendsOf(play, uid) })) }));
      me.secrets = {
        nextStar: inv.compass.includes(team!) ? race.star.next : null,
        traps: inv.traps.filter((t) => t.team === team).map((t) => t.lever),
        capsules: inv.capsules.filter((c) => c.team === team).map((c) => moveAt(play.opening, c.due).round),
      };
      me.bagLog = [...play.bagLogs[team!]];
    }
    me.bet = privateBetting(play, seat);
    me.auction = privateAuction(play, seat);
    me.minigame = this.look(() => phoneMinigame(s, this.games, this.now, this.notSaving, playerId));
    const { offer } = play;
    if (offer) {
      const receiver = play.seats[offer.receiver - 1];
      if (mayAccept(s, play, playerId)) me.choice = { ...offerQuestion(play, offer), id: offerId(play), playerId: receiver, pawn: offer.from ^ 1 };
      // Someone who plays alone just answers.
      if (offer.sender === seat && offer.receiver !== seat)
        me.sending = { choiceId: offerId(play), item: play.inv.bags[offer.from].find((c) => c.uid === offer.uid)!.id, playerId: receiver };
    } else if (play.choice && mayAnswer(s, play, playerId)) {
      const { seats, pawn } = play.choice;
      me.choice = { ...questionOf(play, play.choice), id: choiceId(play), playerId: seats.includes(seat) ? playerId : play.seats[seats[0] - 1], pawn };
    }
    if (!running || play.turn.readyAt !== null) return me;
    const mine = currentMove(play).seat === seat;
    if (phase === 'intro' && !player.ready) me.actions.push('ready');
    const { minigame } = play;
    if (minigame?.stage === 'brief' && minigame.sides.flat().includes(playerId) && !minigame.ready.includes(playerId)) me.actions.push('minigameReady');
    if (phase === 'scheduledGame' && mayPlayAgain(s, playerId)) me.actions.push('playAgain');
    if (me.openingDie) me.actions = ['openingRoll'];
    if (phase === 'awaitRoll' && mine) me.actions = ['roll'];
    if (phase === 'handoff' && mine) me.actions = ['endTurn'];
    if (me.choice) me.actions = me.choice.kind === 'reel' ? ['stopReel'] : ['answer'];
    if (me.auction && play.auction!.left === null) me.actions = ['bid'];
    if (me.bet && play.betting!.left === null) me.actions = [...(me.bet.options.length ? ['bet' as const] : []), ...(me.bet.mine ? ['cancelBet' as const] : [])];
    if (offer) {
      if (me.sending) me.actions = me.choice ? ['answer', 'withdraw'] : ['withdraw'];
      return me;
    }
    if (mayUse(s, play, playerId)) me.usable = usableNow(s, play);
    if (me.usable.length) me.actions.push('useItem');
    if (maySend(s, play) && sendableFrom(play, seat).some((pawn) => play.inv.bags[pawn].length)) me.actions.push('sendItem');
    return me;
  }
}

// ---------- applying one input to a draft ----------

function reduce(s: MatchState, input: MatchInput, games: readonly MatchGame[]): Applied {
  const result = change(s, input, games);
  holdMinigame(s, pauseReason(s) !== null);
  return result;
}

function change(s: MatchState, input: MatchInput, games: readonly MatchGame[]): Applied {
  switch (input.kind) {
    case 'join': {
      lobbyOnly(s);
      rule(s.players.length < MATCH_RULES.maxPlayers, 'room_full');
      const { playtest } = s;
      if (playtest) rule(s.players.length < playtest.players - playtest.bots, 'room_full');
      const name = goodName(input.name, s.players, playtest);
      const id = `p${++s.joined}`;
      if (playtest) takeSeat(playtest, id, input.seat);
      s.players.push({ id, name, connected: true, ready: false });
      checkTrio(s);
      return { ok: true };
    }
    case 'hostConnected':
      if (s.hostConnected === input.connected) return { ok: true, unchanged: true };
      s.hostConnected = input.connected;
      syncPause(s);
      return { ok: true };
    case 'playerConnected': {
      const player = s.players.find((p) => p.id === input.playerId);
      rule(player, 'unknown_player');
      if (player.connected === input.connected) return { ok: true, unchanged: true };
      player.connected = input.connected;
      // Back in time to decide for themselves, so nobody covers for them any more.
      if (input.connected && s.play) {
        const { offer, choice, seats } = s.play;
        if (offer && seats[offer.receiver - 1] === player.id) lapse(offer);
        if (choice && seats[choice.seats[0] - 1] === player.id) lapse(choice);
        backInContest(s.play, player.id);
        backInAuction(s.play, player.id);
        backInMinigame(s, games, player.id);
      }
      holdClock(s);
      holdAuction(s);
      return { ok: true };
    }
    case 'recovered':
      s.hostConnected = false;
      for (const p of s.players) p.connected = false;
      s.recovered = isActive(s);
      syncPause(s);
      holdClock(s);
      holdAuction(s);
      skipPlayback(s);
      return { ok: true };
    case 'tick':
      if (!clockRunning(s)) return { ok: true, unchanged: true };
      // Otherwise only the clock moves on, so a restart knows how much of the timer was used.
      if (s.play && playbackOver(s, s.now)) s.play.turn.readyAt = null;
      if (s.endsAt !== null && s.now >= s.endsAt) {
        if (s.phase === 'order') beginTurn(s, s.play!, 1);
        else if (s.phase === 'scheduledGame') finishRound(s, s.play!);
        else if (s.phase === 'contest') minigameTimeUp(s, games);
        else if (s.phase === 'handoff') nextTurn(s, s.play!);
        else timeUp(s, s.play!);
      }
      return { ok: true };
    case 'hostCommand':
      return once(s, 'host', input, () => hostCommand(s, input.command, games));
    case 'batch':
      return { ok: true, batch: reduceBatch(s, input, games) };
    case 'savesFailed':
      s.saveFailed = isActive(s);
      syncPause(s);
      return { ok: true };
    case 'gameFailed':
      minigameFailed(s, input.round, input.attempt, input.where);
      return { ok: true };
    case 'playerCommand':
      rule(s.players.some((p) => p.id === input.playerId), 'unknown_player');
      return once(s, input.playerId, input, () => playerCommand(s, input.playerId, input.command));
  }
}

/** A live minigame up to `now`, and then whatever happened last in that millisecond. */
function reduceBatch(s: MatchState, { now, moves, then }: Extract<MatchInput, { kind: 'batch' }>, games: readonly MatchGame[]): Batch {
  const { answers, moved } = playBatch(s, games, now, moves);
  const results = then.map((input): CommandResult => {
    // The reveal can be over already, if nobody looked at the clock for that long.
    if (timerDue(s, s.now)) reduce(s, { kind: 'tick', now: s.now }, games);
    // On a copy, because a command that is refused must change nothing, and the rest of the batch stands.
    const next = structuredClone(s);
    try {
      const { duplicate } = reduce(next, input, games);
      Object.assign(s, next);
      return duplicate ? { ok: true, duplicate } : { ok: true };
    } catch (err) {
      if (err instanceof RuleError) return { ok: false, error: err.code };
      throw err;
    }
  });
  // Nobody else learns from the count that somebody made a move.
  if (!then.length && isLive(s)) s.quiet++;
  return { answers, results, heard: moved || moves.length > 0 || then.length > 0 };
}

/** Runs a command unless this sender's id was already accepted. Refused commands may be tried again. */
function once(
  s: MatchState,
  sender: string,
  { commandId, command }: { commandId: unknown; command: unknown },
  run: () => void,
): Applied {
  rule(typeof commandId === 'string' && commandId && commandId.length <= MAX_COMMAND_ID, 'malformed');
  rule(command && typeof command === 'object', 'malformed');
  const text = JSON.stringify(command);
  rule(text.length <= MAX_COMMAND_LENGTH, 'malformed');
  const list = (s.accepted[sender] ??= []);
  const earlier = list.find((c) => c.id === commandId);
  if (earlier) {
    rule(earlier.command === text, 'command_id_reused');
    return { ok: true, duplicate: true };
  }
  run();
  list.push({ id: commandId, command: text });
  if (list.length > REMEMBERED_COMMANDS) list.shift();
  return { ok: true };
}

function hostCommand(s: MatchState, cmd: MatchHostCommand, games: readonly MatchGame[]): void {
  // Checked here for every command, so a new one can't forget it. The lobby is never paused.
  if (cmd.type !== 'pause' && cmd.type !== 'resume') rule(!pauseReason(s), 'paused');
  switch (cmd.type) {
    case 'setMatch':
      return setMatch(s, cmd.settings);
    case 'removePlayer': {
      lobbyOnly(s);
      rule(s.players.some((p) => p.id === cmd.playerId), 'unknown_player');
      s.players = s.players.filter((p) => p.id !== cmd.playerId);
      delete s.accepted[cmd.playerId];
      if (s.playtest) delete s.playtest.seats[cmd.playerId];
      return checkTrio(s);
    }
    case 'startDraw': {
      lobbyOnly(s);
      rule(!s.playtest, 'wrong_phase');
      rule(cmd.drawId === drawId(s), 'stale');
      const problem = drawProblem(s.players);
      rule(!problem, problem ?? '');
      const sizes = teamSizes(s.players.length, s.settings.trio);
      s.draw = { number: ++s.draws, sizes, picks: [], names: sizes.map((_, i) => teamDef(i).name) };
      s.phase = 'draw';
      return;
    }
    case 'spin':
      rule(s.phase === 'draw' && s.draw, 'wrong_phase');
      rule(cmd.drawId === drawId(s) && cmd.spin === s.draw.picks.length + 1, 'stale');
      return spin(s, s.draw);
    case 'cancelDraw':
      rule(s.phase === 'draw', 'wrong_phase');
      rule(cmd.drawId === drawId(s), 'stale');
      s.draw = null;
      s.phase = 'lobby';
      return;
    case 'startIntro':
      rule(s.phase === 'draw' && s.draw, 'wrong_phase');
      rule(cmd.drawId === drawId(s), 'stale');
      rule(nextDrawTeam(s.draw.sizes, s.draw.picks) === null, 'draw_unfinished');
      return startIntro(s, s.draw, games);
    case 'startOpening':
      rule(s.phase === 'intro', 'wrong_phase');
      s.phase = 'opening';
      return;
    case 'openingRollFor':
      requireMissing(s, cmd.playerId);
      return openingRoll(s, cmd.playerId, cmd.die);
    case 'startRounds':
      rule(s.phase === 'order', 'wrong_phase');
      return beginTurn(s, s.play!, 1);
    case 'rollFor': {
      const { play } = s;
      rule(play && s.phase === 'awaitRoll', 'wrong_phase');
      requireThisRoll(play, cmd);
      requireShown(play);
      rule(!play.offer, 'item_waiting');
      const playerId = play.seats[currentMove(play).seat - 1];
      requireMissing(s, playerId);
      note(s, `The host rolls for ${nameOf(s, playerId)}`);
      return roll(s, play, playerId);
    }
    case 'letTeammateAnswer': {
      const { play } = s;
      const open = play && openDecision(play);
      rule(open && cmd.decisionId === decisionId(s), 'stale');
      // Defending has its own five seconds, and belongs to those who carry the protection (Q374). The whole team may name
      // who stops the last reel, so nobody needs permission for that.
      rule(play.offer || !['defend', 'nominate'].includes(play.choice!.kind), 'must_wait');
      const { playerId } = open;
      requireMissing(s, playerId);
      rule(helpersOf(s, playerId).length, 'no_teammate');
      open.permission.cover = true;
      note(s, `A teammate can answer for ${nameOf(s, playerId)}`);
      return;
    }
    case 'playWithout': {
      const missing = playWithout(s, s.play, cmd.bettingId, cmd.playerIds);
      note(s, `The host goes on without ${missing.map((id) => nameOf(s, id)).join(' and ')}`);
      return;
    }
    case 'bidWithout': {
      const missing = bidWithout(s, s.play, cmd.auctionId, cmd.playerIds);
      note(s, `The host goes on without ${missing.map((id) => nameOf(s, id)).join(' and ')}`);
      return;
    }
    case 'pause':
      rule(isActive(s), 'wrong_phase');
      rule(!s.pausedByHost && !s.recovered && !s.saveFailed, 'already_paused');
      s.pausedByHost = true;
      return syncPause(s);
    case 'resume':
      rule(s.pausedByHost || s.recovered || s.saveFailed, 'not_paused');
      s.pausedByHost = false;
      s.recovered = false;
      s.saveFailed = false;
      return syncPause(s);
    case 'minigameWithout': {
      const missing = goOnWithout(s, games, cmd.round, cmd.attempt, cmd.playerIds);
      note(s, `The host goes on without ${missing.map((id) => nameOf(s, id)).join(' and ')}`);
      return;
    }
    case 'restartMinigame':
      return restartMinigame(s, cmd.round, cmd.attempt);
    case 'skipReveal':
      return skipReveal(s, games, cmd.round, cmd.attempt);
    case 'voidMinigame':
      return voidMinigame(s, games, cmd.round, cmd.attempt);
    case 'finishRound': {
      const { play } = s;
      rule(play && s.phase === 'scheduledGame', 'wrong_phase');
      rule(cmd.round === play.ledger.round, 'stale');
      return finishRound(s, play);
    }
    case 'startPlaytest':
      return startPlaytest(s, games);
    case 'playtestFormat': {
      const { playtest } = s;
      rule(playtest && (s.phase === 'lobby' || (playtest.mode === 'direct' && s.phase === 'scheduledGame')), 'wrong_phase');
      rule(publicPlaytest(playtest, cardOf(games, playtest), null).formats.includes(cmd.format), 'format_not_available');
      playtest.format = cmd.format;
      return;
    }
    default:
      rule(false, 'unknown_command');
  }
}

function playerCommand(s: MatchState, playerId: PlayerId, cmd: MatchPlayerCommand): void {
  rule(!pauseReason(s), 'paused');
  if (cmd.type === 'rename') {
    lobbyOnly(s);
    const player = s.players.find((p) => p.id === playerId)!;
    player.name = goodName(cmd.name, s.players.filter((p) => p !== player), s.playtest);
    return;
  }
  if (cmd.type === 'takeSeat') {
    lobbyOnly(s);
    rule(s.playtest, 'wrong_phase');
    return takeSeat(s.playtest, playerId, cmd.seat);
  }
  if (cmd.type === 'renameTeam') {
    const team = teamOf(s, playerId);
    rule(canRenameTeam(s) && s.draw && team !== null, 'wrong_phase');
    rule(cmd.drawId === drawId(s), 'stale');
    s.draw.names[team] = goodName(cmd.name, s.draw.names.filter((_, i) => i !== team).map((name) => ({ name })));
    return;
  }
  const { play } = s;
  rule(play, 'wrong_phase');
  if (cmd.type === 'ready') {
    rule(s.phase === 'intro', 'wrong_phase');
    s.players.find((p) => p.id === playerId)!.ready = true;
    if (s.players.every((p) => p.ready)) s.phase = 'opening';
    return;
  }
  if (cmd.type === 'openingRoll') return openingRoll(s, playerId, cmd.die);
  if (cmd.type === 'playAgain') {
    rule(cmd.round === play.ledger.round, 'stale');
    rule(s.phase === 'scheduledGame' && mayPlayAgain(s, playerId), 'wrong_phase');
    return finishRound(s, play);
  }
  if (cmd.type === 'minigameReady') return getReady(s, playerId, cmd.round, cmd.attempt);
  const seat = play.seats.indexOf(playerId) + 1;
  if (play.offer && (cmd.type === 'answer' || cmd.type === 'withdraw') && cmd.choiceId === offerId(play)) return answerSend(s, play, playerId, cmd);
  switch (cmd.type) {
    case 'roll': {
      requireThisRoll(play, cmd);
      rule(currentMove(play).seat === seat, 'not_your_turn');
      rule(s.phase === 'awaitRoll', 'wrong_phase');
      requireShown(play);
      rule(!play.offer, 'item_waiting');
      return roll(s, play, playerId);
    }
    case 'answer': {
      const { choice } = play;
      rule(choice && cmd.choiceId === choiceId(play), 'stale');
      rule(mayAnswer(s, play, playerId), 'not_your_choice');
      requireShown(play);
      rule(!play.offer, 'item_waiting');
      rule(questionOf(play, choice).options.includes(cmd.option), 'invalid_option');
      if (choice.kind === 'defend' && cmd.option === 'take') {
        choice.passed.push(seat);
        // Someone else on the team may still step in.
        if (choice.passed.length < choice.seats.length) return;
      }
      play.choice = null;
      play.turn.seen = play.turn.events.length;
      settle(s, play, choice, cmd.option);
      return proceed(s, play);
    }
    case 'useItem': {
      rule(cmd.turnId === play.turn.turnId, 'stale');
      rule(mayUse(s, play, playerId), 'not_now');
      requireShown(play);
      rule(!play.offer, 'item_waiting');
      play.choice = null;
      useItem(s, play, cmd.uid, cmd.target);
      return proceed(s, play);
    }
    case 'sendItem':
      rule(cmd.turnId === play.turn.turnId, 'stale');
      rule(maySend(s, play), 'not_now');
      requireShown(play);
      rule(!play.offer, 'item_waiting');
      return send(s, play, seat, cmd.from, cmd.uid, cmd.sends);
    case 'withdraw':
      return rule(false, 'stale');
    case 'bet':
    case 'cancelBet':
      if (cmd.type === 'bet') placeBet(s, play, seat, cmd.bettingId, cmd.outcome, cmd.amount);
      else cancelBet(s, play, seat, cmd.bettingId);
      s.quiet++;
      return;
    case 'bid':
      placeBid(s, play, seat, cmd.auctionId, cmd.amount);
      s.quiet++;
      return;
    case 'stopReel': {
      rule(sameReel(play, cmd.reelId), 'stale');
      rule(mayAnswer(s, play, playerId), 'not_your_choice');
      requireShown(play);
      play.turn.seen = play.turn.events.length;
      stopReel(s, play, cmd.reelId, cmd.at);
      play.choice = null;
      return proceed(s, play);
    }
    case 'endTurn':
      rule(cmd.turnId === play.turn.turnId, 'stale');
      rule(currentMove(play).seat === seat, 'not_your_turn');
      rule(s.phase === 'handoff', 'wrong_phase');
      requireShown(play);
      rule(!play.offer, 'item_waiting');
      return nextTurn(s, play);
    default:
      rule(false, 'unknown_command');
  }
}

// ---------- match flow ----------

function setMatch(s: MatchState, patch: Partial<GreyboxSettings>): void {
  rule(!s.playtest, 'settings_locked');
  rule(patch && typeof patch === 'object', 'malformed');
  rule(s.phase === 'lobby' || s.phase === 'draw', 'settings_locked');
  const { trio, length, customRounds } = { ...s.settings, ...patch };
  rule(typeof trio === 'boolean', 'invalid_settings');
  if (trio !== s.settings.trio) {
    // The wheel fills slots that were set beforehand, so they can't change under it.
    lobbyOnly(s);
    rule(!trio || MATCH_RULES.trioPlayers.includes(s.players.length), 'trio_not_available');
  }
  rule(['standard', 'slower', 'test', 'reference', 'custom'].includes(length), 'invalid_settings');
  rule(Number.isInteger(customRounds) && customRounds >= 1 && customRounds <= MATCH_RULES.maxRounds, 'invalid_settings');
  s.settings = { trio, length, customRounds };
}

/** A trio only fits some player counts, so the choice lapses when someone joins or leaves. */
function checkTrio(s: MatchState): void {
  if (!MATCH_RULES.trioPlayers.includes(s.players.length)) s.settings.trio = false;
}

function spin(s: MatchState, draw: Draw): void {
  const team = nextDrawTeam(draw.sizes, draw.picks);
  rule(team !== null, 'everyone_assigned');
  const candidates = s.players.map((p) => p.id).filter((id) => !draw.picks.some((p) => p.playerId === id));
  const next = stream(s.streams, 'wheel', 702911 + s.seed * 7919);
  draw.picks.push({ playerId: candidates[Math.floor(next() * candidates.length)], team, candidates });
}

/** The game a playtest is about, if it is about one. */
const cardOf = (games: readonly MatchGame[], { game }: PlaytestSetup) => (game === null ? null : gameOf(games, { game }).card);

/**
 * Puts everyone in the seats they chose, without a wheel. A board test then begins like any match, with getting ready and
 * the opening dice. Otherwise it goes straight to the minigame.
 */
function startPlaytest(s: MatchState, games: readonly MatchGame[]): void {
  const { playtest } = s;
  rule(playtest, 'wrong_phase');
  lobbyOnly(s);
  rule(s.players.length === playtest.players - playtest.bots, 'seats_free');
  rule(s.players.every((p) => p.connected), 'players_disconnected');
  seatComputers(s, playtest);
  const sizes = teamSizes(playtest.players, playtest.trio);
  s.settings = { trio: playtest.trio, length: 'custom', customRounds: playtest.rounds ?? TEST_ROUNDS };
  s.draw = { number: ++s.draws, sizes, picks: seated(playtest), names: sizes.map((_, i) => teamDef(i).name) };
  startIntro(s, s.draw, games);
  if (playtest.mode === 'board') return;
  const play = s.play!;
  play.rolled = play.seats.map((_, i) => openingDice(play, i + 1).length);
  if (playtest.mode === 'direct') {
    play.totalRounds = NO_LAST_ROUND;
    beginTurn(s, play, 1);
    return openMinigame(s, play, gameTried(playtest));
  }
  forceFirstRound(play, gameTried(playtest));
  beginTurn(s, play, 1);
  // Nobody has moved in round 1. Its last turn is over in a moment, and then the match goes on in its usual way.
  beginTurn(s, play, play.opening.order.length);
  play.turn.todo = [];
  s.phase = 'handoff';
  s.endsAt = s.now + MATCH_RULES.handoffMs;
}

/** Anyone who isn't a computer player may ask for another round, so one person never has to walk back to the laptop. */
const mayPlayAgain = ({ playtest }: MatchState, playerId: PlayerId) => playtest?.mode === 'direct' && !playtest.computers.includes(playerId);

function startIntro(s: MatchState, draw: Draw, games: readonly MatchGame[]): void {
  const { trio } = s.settings;
  const opening = rollOpening({ players: s.players.length, trio, seed: s.seed }, s.streams);
  const members = opening.teams.map((t) => [...t.controllers]);
  const totalRounds = roundsFor(s.settings, draw.sizes.length);
  const ledger = openLedger(members, MATCH_RULES.startingCoins);
  const stars = opening.teams.map(() => 0);
  const pawns = 2 * opening.teams.length;
  const race = openRace(pawns, s.seed, s.streams);
  const price = MATCH_RULES.starPrice;
  const [surge, bounty] = [null, null];
  const slots = planGames(totalRounds, gameStream(s.streams, s.seed, members, 0));
  s.play = {
    totalRounds,
    opening,
    rolled: s.players.map(() => 0),
    // Seats run through the teams in order, and within a team in the order the wheel picked.
    seats: draw.sizes.flatMap((_, team) => membersOf(draw, team)),
    ledger,
    stars,
    race,
    price,
    surge,
    bounty,
    inv: openInventory(pawns),
    turn: newTurn(1, sceneNow({ race, price, surge, bounty, ledger, stars })),
    games: slots,
    picks: picksFor(s, slots, draw.sizes, games),
    minigame: null,
    records: [],
    attendance: s.players.map(() => ({ games: 0, last: 0 })),
    game: null,
    choice: null,
    offer: null,
    visit: null,
    visits: 0,
    encounter: null,
    contests: [],
    betting: null,
    boss: null,
    auction: null,
    chance: null,
    results: [],
    formats: [],
    prepared: [],
    decisions: 0,
    bagLogs: opening.teams.map(() => []),
  };
  s.phase = 'intro';
}

/** What each round is played with. A game that a board test was given is only used where that test puts it, unless it is ready anyway. */
function picksFor(s: MatchState, slots: GameSlot[], sizes: number[], games: readonly MatchGame[]): (GamePick | null)[] {
  const { playtest } = s;
  const card = playtest?.mode === 'board' ? cardOf(games, playtest) : null;
  const picks = chooseGames(slots, sizes, games.map((g) => g.card).filter((c) => c !== card || c.status === 'ready'), choiceStream(s));
  return card ? useOnBoard(slots, picks, card, sizes, namedStream(s.streams, 'boardTest', s.seed)) : picks;
}

/** Turns over a player's next opening die. The last one settles the order. */
function openingRoll(s: MatchState, playerId: PlayerId, die: number): void {
  const { play } = s;
  rule(play && s.phase === 'opening', 'wrong_phase');
  const seat = play.seats.indexOf(playerId) + 1;
  rule(die === play.rolled[seat - 1] + 1 && die <= openingDice(play, seat).length, 'stale');
  play.rolled[seat - 1]++;
  if (play.rolled.some((n, i) => n < openingDice(play, i + 1).length)) return;
  s.phase = 'order';
  s.endsAt = s.now + MATCH_RULES.orderMs;
}

function beginTurn(s: MatchState, play: Play, turnId: number): void {
  const { race, inv } = play;
  s.endsAt = null;
  play.ledger.turn = turnId;
  play.turn.turnId = turnId;
  const { round } = currentMove(play);
  // Levers free up, and new stock comes in, as the first team of a round begins.
  if ((turnId - 1) % play.opening.order.length === 0) {
    unlockLevers(race);
    if (restock(inv, round, play.totalRounds, s.seed) && round > 1) note(s, 'The shops have new stock');
  }
  if (play.surge && turnId > play.surge.until) {
    play.surge = null;
    note(s, 'The Price Surge is over');
  }
  if (play.bounty && turnId > play.bounty.until) {
    play.bounty = null;
    note(s, 'The bounty is over');
  }
  const ended = endEvents(s, play, turnId);
  if (turnId === 1 && s.scenario) applyScenario(s.scenario, play, s.streams);
  play.turn = newTurn(turnId, sceneNow(play));
  // A road that opens again can bring the queued star into view.
  if (ended && setEffects(race, race.board.effects)) revealNext(play);
  play.turn.todo = ['arrival', ...play.prepared.filter((p) => p.turn === turnId).map((p) => p.what)];
  openCapsules(s, play);
  proceed(s, play);
}

/** A press belongs to one roll. The extra one from Lucky is another, in the same turn and the same phase. */
function requireThisRoll({ turn }: Play, { turnId, extra }: { turnId: number; extra: boolean }): void {
  rule(turnId === turn.turnId && extra === (turn.again === 'due'), 'stale');
}

/** Rolls the die. Effects that were waiting for this pawn's next roll are used up by it. */
function roll(s: MatchState, play: Play, playerId: PlayerId): void {
  const { inv, turn } = play;
  const { pawn } = currentMove(play);
  if (turn.again === 'due') return rollAgain(s, play, playerId);
  const dice = stream(s.streams, 'dice', 1839632 + (s.seed + 34) * 997);
  const face = 1 + Math.floor(dice() * MATCH_RULES.dieSides);
  const capped = inv.tripped[pawn];
  turn.dice = { face: turn.dice.face ?? (capped ? uniform(movementDraw(s), 1, 3) : face), bonus: turn.dice.bonus + inv.bonus[pawn], capped, slowed: inv.slowed[pawn], drain: inv.drains[pawn] };
  turn.backwards = inv.backwards[pawn];
  inv.bonus[pawn] = 0;
  inv.slowed[pawn] = false;
  inv.backwards[pawn] = false;
  inv.drains[pawn] = null;
  inv.tripped[pawn] = false;
  turn.seen = turn.events.length;
  showRoll(play, null);
  note(s, `${nameOf(s, playerId)} rolled ${turn.roll}`);
  proceed(s, play);
}

/**
 * The extra roll from the Lucky wheel. It is only the die: what waits for the pawn's next roll goes on waiting, and the
 * time for items is over. The pawn walks on at once.
 */
function rollAgain(s: MatchState, play: Play, playerId: PlayerId): void {
  const { turn } = play;
  const die = stream(s.streams, 'extraRoll', s.seed * 3301 + 1277);
  turn.again = 'done';
  turn.reverse = false;
  turn.backwards = false;
  turn.dice = { face: uniform(die, 1, MATCH_RULES.dieSides), bonus: 0, capped: false, slowed: false, drain: null };
  turn.seen = turn.events.length;
  showRoll(play, null);
  note(s, `${nameOf(s, playerId)} rolled again: ${turn.roll}`);
  proceed(s, play);
}

/** Carries the turn on from exactly where it stands, until it needs someone or nothing is left to settle. */
function proceed(s: MatchState, play: Play): void {
  const { turn, race, inv } = play;
  const { pawn } = currentMove(play);
  // An item or a trap left something to decide first, or the Boss opened an auction, which has a clock of its own.
  if (play.choice || play.auction) return;
  s.endsAt = null;
  for (;;) {
    if (play.visit) {
      const { road } = play.visit;
      if (carryOn(s, play)) return;
      if (road) walk(s, play, CASINO.to);
      continue;
    }
    if (play.encounter) {
      if (carryOnEncounter(s, play)) return;
      continue;
    }
    if (play.chance) {
      if (carryOnChance(s, play)) return;
      continue;
    }
    const job = turn.todo.shift();
    if (job) {
      if (resolve(s, play, job)) return;
      continue;
    }
    if (turn.roll === null) {
      s.phase = 'awaitRoll';
      return showFirst(s, turn);
    }
    if (!turn.walking) {
      if (mayUseAfterRoll(s, play)) return ask(s, play, { kind: 'walk' });
      setOff(s, play);
      continue;
    }
    if (turn.stepsLeft === 0) {
      if (turn.again === 'due') {
        s.phase = 'awaitRoll';
        return showFirst(s, turn);
      }
      s.phase = 'handoff';
      showFirst(s, turn);
      s.endsAt = (turn.readyAt ?? s.now) + MATCH_RULES.handoffMs;
      return;
    }
    const from = race.pawns[pawn];
    const exits = exitsFrom(race.board, from);
    if (exits.length > 1) {
      const casino = from === CASINO.from;
      if (casino && !doorFor(play)) {
        // With nothing to bet there is nothing to choose either.
        const { team } = currentMove(play);
        turn.events.push({ type: 'casino', what: 'shut', team, credit: false });
        note(s, `${teamName(s, team)} had nothing to bet at the casino`);
        walk(s, play, exits.find((to) => to !== CASINO.to)!);
        continue;
      }
      // Whether to go to the casino always stays with the player who moves.
      const detour = casino ? null : inv.detours[pawn];
      return ask(s, play, { kind: 'route', from, options: [...exits], detour: detour?.team ?? null }, detour ? [detour.seat] : undefined);
    }
    const shop = stopsNow(race.board).find((stop) => stop.id !== 'casino' && stop.from === from && stop.to === exits[0]);
    if (shop && !turn.shopped) {
      turn.shopped = true;
      if (visitShop(s, play, shop.id as Counter)) return;
    }
    walk(s, play, exits[0]);
  }
}

/**
 * The pawn starts walking. With Reverse Gear it goes back along its own path at once, and only the end counts. The
 * Trickster sends it back the same way, but further than that path if the roll does: then along any arrow that leads there.
 */
function setOff(s: MatchState, play: Play): void {
  const { turn, race, inv } = play;
  const { pawn } = currentMove(play);
  turn.walking = true;
  // No item can change the roll any more, so this is what a rival won of it.
  const steps = drainOf(turn.dice);
  if (steps) {
    const to = turn.dice.drain!;
    inv.bonus[to] += steps;
    turn.events.push({ type: 'drained', from: pawn, to, steps });
  }
  if (!turn.reverse && !turn.backwards) return;
  const draw = stream(s.streams, 'backwards', s.seed * 5897 + 1511);
  for (; turn.stepsLeft > 0; turn.stepsLeft--) {
    const onPath = race.trails[pawn].length > 1;
    const ways = onPath || !turn.backwards ? [] : waysBack(race, pawn);
    if (!onPath && !ways.length) break;
    const shown = onPath ? stepBack(race, pawn) : stepInto(race, pawn, ways[uniform(draw, 0, ways.length - 1)]);
    turn.events.push({ type: 'back', to: race.pawns[pawn] });
    if (shown) revealNext(play);
  }
  turn.stepsLeft = 0;
  turn.todo = ['land', 'star'];
}

/**
 * Nobody defended in time, so their items are kept and the attack takes effect. Or time to bid is over, and the auction
 * is settled. Or time to bet is over: then everyone sees the bets, and after that the contest is played. Nothing else
 * ever runs out.
 */
function timeUp(s: MatchState, play: Play): void {
  const { choice, turn, betting } = play;
  if (play.auction) {
    turn.seen = turn.events.length;
    closeAuction(s, play);
    return proceed(s, play);
  }
  if (betting) {
    turn.seen = turn.events.length;
    if (!betting.bets && closeBetting(s, play)) return;
    return proceed(s, play);
  }
  if (choice?.kind !== 'defend') return;
  play.choice = null;
  turn.seen = turn.events.length;
  strike(s, play, choice.attack);
  proceed(s, play);
}

/**
 * After a restart every screen starts from the settled board, so there is nothing left to wait for. The end of
 * the turn moves up by the same amount, which leaves the usual five seconds.
 */
function skipPlayback(s: MatchState): void {
  const turn = s.play?.turn;
  if (!turn || turn.readyAt === null) return;
  // A reel that was going to start then has already started.
  moveReel(s.play!, (s.pausedAt ?? s.now) - turn.readyAt);
  // Bets that were just revealed stay up for as long as they would have.
  if (s.endsAt !== null && !s.play!.betting?.bets) s.endsAt -= turn.readyAt - (s.pausedAt ?? s.now);
  turn.readyAt = null;
}

/** Applies the answer to a decision. The turn then carries on by itself, or asks again if the decision is still open. */
function settle(s: MatchState, play: Play, choice: Choice, option: string): void {
  const { team } = currentMove(play);
  const { events } = play.turn;
  const [what, first, second] = option.split('/');
  const replace = second === undefined ? null : Number(second);
  switch (choice.kind) {
    case 'route':
      events.push({ type: 'route', to: option });
      note(s, `${teamName(s, team)} ${choice.detour === null ? 'took a turning' : `was sent another way by ${teamName(s, choice.detour)}`}: ${routeName(option)}`);
      if (choice.detour !== null) play.inv.detours[choice.pawn] = null;
      // The visit comes before the step. The walk goes on once it is over.
      return choice.from === CASINO.from && option === CASINO.to ? enterCasino(s, play) : walk(s, play, option);
    case 'lever':
      if (option === 'pull') return pull(s, play, choice.lever);
      events.push({ type: 'lever', lever: choice.lever, pulled: false });
      note(s, `${teamName(s, team)} left the ${LEVER_NAMES[choice.lever].name}`);
      return;
    case 'star':
      if (option === 'buy') return buyStar(s, play, team, choice.price, false);
      if (option === 'half') {
        const fake = holds(play.inv, choice.pawn, ITEM.counterfeit)!;
        bagNote(play, team, 'Tried the Counterfeit Coin');
        if (!counterfeitCaught(s, play, fake.uid, `fine/${choice.number}`)) buyStar(s, play, team, halfPrice(choice.price), true);
        return;
      }
      events.push({ type: 'star', result: 'passed', price: choice.price });
      note(s, `${teamName(s, team)} passed on the star`);
      return;
    case 'walk':
      return setOff(s, play);
    case 'shop': {
      if (what === 'leave') return leaveShop(play);
      buy(s, play, choice.shop, Number(first), replace);
      // The market sells one item each time a pawn passes.
      if (choice.shop === 'market' || !offersAt(play, choice.shop).some((o) => canBuy(play, o))) return leaveShop(play);
      // The same visit goes on, with new prices and stock. Help was for that one purchase (Q372).
      play.choice = { ...choice, edition: choice.edition + 1 };
      lapse(play.choice);
      return showFirst(s, play.turn);
    }
    case 'item':
      if (what === 'take') return takeFree(s, play, Number(first), replace);
      note(s, `${teamName(s, team)} left the free item`);
      return;
    case 'bossCard':
    case 'bossSwitch':
      return answerBoss(s, play, choice.kind, option);
    case 'nominate':
      return nominate(s, play, option);
    case 'reel':
      return rule(false, 'invalid_option');
    case 'defend':
      return what === 'block' ? block(s, play, choice.attack, Number(first)) : strike(s, play, choice.attack);
    default:
      return isEncounterStep(choice.kind) ? answerEncounter(s, play, choice.kind, option) : answerAtCasino(s, play, choice.kind, option);
  }
}

/** The controller of a full bag answers, or the sender takes the item back. Either way the turn goes on as it was. */
function answerSend(s: MatchState, play: Play, playerId: PlayerId, cmd: { type: 'answer'; option: string } | { type: 'withdraw' }): void {
  const offer = play.offer!;
  const seat = play.seats.indexOf(playerId) + 1;
  if (cmd.type === 'withdraw') rule(offer.sender === seat, 'not_your_choice');
  else {
    rule(mayAccept(s, play, playerId), 'not_your_choice');
    rule(offerQuestion(play, offer).options.includes(cmd.option), 'invalid_option');
    const [what, uid] = cmd.option.split('/');
    answerOffer(s, play, offer, seat, what === 'swap' ? Number(uid) : null);
  }
  play.offer = null;
  if (s.phase === 'handoff') s.endsAt = s.now + MATCH_RULES.handoffMs;
}

/** One step, and what has to be settled there. Star sites land before the offer, because Blue can pay for the star. */
function walk(s: MatchState, play: Play, to: SpaceId): void {
  const { turn, race } = play;
  const { pawn } = currentMove(play);
  const from = race.pawns[pawn];
  turn.stepsLeft--;
  turn.shopped = false;
  turn.events.push({ type: 'step', to });
  if (step(race, pawn, to)) revealNext(play);
  payOnTheWay(s, play, from, to);
  if (turn.stepsLeft > 0) turn.todo = ['star', 'lever'];
  else turn.todo = STAR_SITES.includes(to) ? ['land', 'star', 'lever'] : ['lever', 'land'];
}

/** Settles one thing where the pawn stands. Returns true if someone has to decide first. */
function resolve(s: MatchState, play: Play, job: Todo): boolean {
  const { race } = play;
  const { pawn } = currentMove(play);
  const space = race.pawns[pawn];
  switch (job) {
    case 'arrival':
      return takeEarlyArrival(race, pawn) && offerStar(s, play);
    case 'star':
      return atStar(race, pawn) && offerStar(s, play);
    case 'lever': {
      const lever = leverAt(space);
      if (!lever || !canPull(race, lever)) return false;
      ask(s, play, { kind: 'lever', lever });
      return true;
    }
    case 'land':
      land(s, play, space);
      switch (kindNow(race.board, space)) {
        case 'item':
          return offerFree(s, play);
        case 'duel':
          startDuel(s, play);
          return false;
        case 'solo':
          startSolo(s, play);
          return false;
        case 'boss':
          startBoss(s, play);
          return play.choice !== null;
        case 'trickster':
          startTrickster(s, play);
          // A trap on a lever may be going off.
          return play.choice !== null;
        case 'chance':
          startChance(s, play);
          return false;
        case 'lucky':
        case 'unlucky':
          spinFortune(s, play, kindNow(race.board, space) as Luck);
          // A free item may need room in a full bag.
          return play.choice !== null;
        case 'event':
          startEvent(s, play, space);
          return false;
        default:
          return false;
      }
    case 'ticket':
      redeemTicket(s, play, currentMove(play).team, `turn/${play.turn.turnId}`);
      return false;
    case 'credit':
      offerCredit(play, currentMove(play).team);
      return false;
  }
}

function land(s: MatchState, play: Play, space: SpaceId): void {
  const { team, pawn } = currentMove(play);
  const { ledger, turn, inv } = play;
  const id = `${turn.turnId}/landing`;
  const kind = kindNow(play.race.board, space);
  const times = doubled(play) ? 2 : 1;
  const passive = kind === 'blue' ? holds(inv, pawn, ITEM.payday) : kind === 'red' ? holds(inv, pawn, ITEM.rainBoots) : undefined;
  if (passive) {
    takeOut(inv, pawn, passive.uid);
    bagNote(play, team, `Used ${kind === 'blue' ? 'Payday' : 'Rain Boots'} on pawn ${pawn % 2 ? 'B' : 'A'}`);
  }
  let coins = 0;
  if (kind === 'blue') {
    // Payday is added after doubling, so it pays the same all match.
    coins = MATCH_RULES.blueCoins * times + (passive ? ITEM_RULES.paydayCoins : 0);
    post(ledger, { id, reason: 'blue', to: team, amount: coins });
    note(s, `${teamName(s, team)} gained ${coins} coins`);
  } else if (kind === 'red') {
    // Ordinary losses take what is there and never cause debt.
    const lost = passive ? 0 : Math.min(MATCH_RULES.redCoins * times, available(ledger, team));
    if (lost) post(ledger, { id, reason: 'red', from: team, amount: lost });
    coins = 0 - lost;
    note(s, passive ? `${teamName(s, team)}’s Rain Boots saved them from a Red space` : `${teamName(s, team)} lost ${lost} coins`);
  }
  turn.events.push({ type: 'land', space, kind, coins: coins || 0, item: passive?.id ?? null });
}

function offerStar(s: MatchState, play: Play): boolean {
  const { team, pawn } = currentMove(play);
  const price = askingPrice(play);
  const cash = available(play.ledger, team);
  if (cash < price && !(holds(play.inv, pawn, ITEM.counterfeit) && cash >= halfPrice(price))) {
    play.turn.events.push({ type: 'star', result: 'short', price });
    note(s, `${teamName(s, team)} could not afford the star (${price} coins)`);
    return false;
  }
  ask(s, play, { kind: 'star', price });
  return true;
}

function buyStar(s: MatchState, play: Play, team: number, price: number, fake: boolean): void {
  const { race } = play;
  // The activation makes a second sale of the same star impossible.
  post(play.ledger, { id: `star/${race.star.activation}`, reason: 'star', from: team, amount: price });
  play.stars[team]++;
  // Q253: any sale ends a Price Surge, and the ordinary price goes up as always.
  play.price += MATCH_RULES.starPriceRise;
  play.surge = null;
  // The next star is a new one, so what a Star Compass showed is no longer a secret worth keeping.
  play.inv.compass = [];
  note(s, `${teamName(s, team)} bought a star for ${price} coins`);
  const shown = sellStar(race, s.seed, s.streams);
  play.turn.events.push({ type: 'star', result: 'bought', price, site: race.star.site, nextPrice: play.price, fake });
  if (shown) revealNext(play);
}

function nextTurn(s: MatchState, play: Play): void {
  s.endsAt = null;
  const { turnId } = play.turn;
  if (turnId % play.opening.order.length === 0) playScheduledGame(s, play);
  else beginTurn(s, play, turnId + 1);
}

/** Ends the round with its scheduled game. Where no real one fits, the result is made up, but the prize is real. */
function playScheduledGame(s: MatchState, play: Play): void {
  const { ledger, attendance, seats } = play;
  const { round, members } = ledger;
  const picked = play.picks[round - 1];
  if (picked) return openMinigame(s, play, picked);
  const slot = play.games[round - 1];
  const finale = round === play.totalRounds;
  const result = simulateGame(slot, { round, members, attendance, seed: s.seed, streams: s.streams });
  const { teams, coins } = settleGame(ledger, attendance, { round, finale, ...result });
  const names = (list: number[]) => list.map((seat) => seats[seat - 1]);
  play.game = {
    round,
    everyone: slot.everyone,
    finale,
    players: names(result.seats),
    winners: names(result.winners),
    skill: result.skill,
    sides: result.sides.map(names),
    teams,
    coins,
    simulated: true,
    ended: 'won',
    game: null,
    outcome: null,
  };
  play.results.push({ round, skill: result.skill, sides: result.sides.map(names), won: [result.won] });
  note(s, `Round ${round} game (simulated): ${teams.map((t) => s.draw!.names[t]).join(' and ')} won ${coins} coins`);
  closeGame(s, play, 'won', true);
}

function finishRound(s: MatchState, play: Play): void {
  const { round } = play.ledger;
  s.endsAt = null;
  play.game = null;
  closeRound(play.ledger, round);
  if (s.playtest?.mode === 'direct') {
    // The turns of the next round are skipped as well.
    play.turn = newTurn(play.turn.turnId + play.opening.order.length, sceneNow(play));
    play.ledger.turn = play.turn.turnId;
    openMinigame(s, play, gameTried(s.playtest));
  } else if (round === play.totalRounds) s.phase = 'finished';
  else beginTurn(s, play, play.turn.turnId + 1);
}

// ---------- helpers ----------

/** The round in which new stock comes in, or null if the match ends first. */
function newStock(play: Play): number | null {
  const next = (play.inv.batch + 1) * ITEM_RULES.refreshRounds + 1;
  return next > play.totalRounds ? null : next;
}

function teamOf(s: MatchState, playerId: PlayerId): number | null {
  return s.draw?.picks.find((p) => p.playerId === playerId)?.team ?? null;
}

/** Includes the room, so a command from a closed room can't match either. */
const drawId = (s: MatchState) => `${s.roomCode}/draw/${s.draw?.number ?? s.draws + 1}`;

/**
 * The decision everything else waits for, and whose it is. An item on its way to a full bag comes before whatever it
 * interrupted.
 */
function openDecision({ offer, choice, seats }: Play): { permission: Permission & { number: number }; playerId: PlayerId } | null {
  if (offer) return { permission: offer, playerId: seats[offer.receiver - 1] };
  return choice && { permission: choice, playerId: seats[choice.seats[0] - 1] };
}

/** Changes when permission runs out as well, so every permission needs a new press. */
function decisionId(s: MatchState): string | null {
  const open = s.play && openDecision(s.play);
  return open ? `${s.roomCode}/decision/${open.permission.number}/${open.permission.lapses}` : null;
}

const membersOf = (draw: Draw, team: number) => draw.picks.filter((p) => p.team === team).map((p) => p.playerId);

const isConnected = (s: MatchState, id: PlayerId) => s.players.some((p) => p.id === id && p.connected);

/** The host may only step in for someone who really is missing. */
function requireMissing(s: MatchState, id: PlayerId): void {
  rule(s.players.some((p) => p.id === id), 'unknown_player');
  rule(!isConnected(s, id), 'player_is_back');
}

function lobbyOnly(s: MatchState): void {
  rule(s.phase === 'lobby', s.phase === 'draw' ? 'draw_started' : 'match_started');
}

function goodName(name: unknown, others: { name: string }[], playtest?: Playtest): string {
  const checked = checkName(name, others, MATCH_RULES.maxNameLength);
  rule(checked.ok, checked.ok ? '' : checked.error);
  rule(!playtest || !BOT_NAME.test(checked.name), 'name_taken');
  return checked.name;
}

const canRenameTeam = (s: MatchState) => s.phase === 'draw' || s.phase === 'intro';

/** Turn order and who controls what stay hidden until the last opening die is rolled. */
const orderKnown = (s: MatchState) => s.play !== null && s.phase !== 'intro' && s.phase !== 'opening';

/** Whose turn follows this one, or null at the end of the match. */
function upNext(s: MatchState, play: Play): PlayerId | null {
  if (s.phase === 'finished') return null;
  const { turnId } = play.turn;
  const turn = s.phase === 'order' ? 1 : turnId + 1;
  return turn > play.totalRounds * play.opening.order.length ? null : play.seats[moveAt(play.opening, turn).seat - 1];
}

/** Connected teammates of this player. */
const helpersOf = (s: MatchState, playerId: PlayerId) => membersOf(s.draw!, teamOf(s, playerId)!).filter((id) => id !== playerId && isConnected(s, id));

/** Whether this player may answer for `missing`: the host allowed it, and the player still isn't there. */
const mayHelp = (s: MatchState, { cover }: Permission, missing: PlayerId, playerId: PlayerId) =>
  cover && !isConnected(s, missing) && helpersOf(s, missing).includes(playerId);

function mayAnswer(s: MatchState, play: Play, playerId: PlayerId): boolean {
  const { seats, passed } = play.choice!;
  const seat = play.seats.indexOf(playerId) + 1;
  if (seats.includes(seat)) return !passed.includes(seat);
  return mayHelp(s, play.choice!, play.seats[seats[0] - 1], playerId);
}

/** Whether this player may make room in the full bag that an item is waiting for. */
function mayAccept(s: MatchState, { offer, seats }: Play, playerId: PlayerId): boolean {
  const receiver = seats[offer!.receiver - 1];
  return receiver === playerId || mayHelp(s, offer!, receiver, playerId);
}

/** Whether this player may use an active item now: before rolling, or between the roll and the first step. */
function mayUse(s: MatchState, play: Play, playerId: PlayerId): boolean {
  if (s.phase === 'awaitRoll') return play.seats[currentMove(play).seat - 1] === playerId;
  return play.choice?.kind === 'walk' && mayAnswer(s, play, playerId);
}

/** Items can be passed over at any time in the team's turn, except while someone is defending or a rival decides in a Duel. */
function maySend(s: MatchState, play: Play): boolean {
  if (s.phase === 'awaitRoll' || s.phase === 'handoff') return true;
  const { choice, ledger } = play;
  // Passing one on changes what a decision is called, and a press on a reel must never miss because of that.
  if (!choice || choice.kind === 'defend' || choice.kind === 'reel') return false;
  // A rival who only picks the road stops nobody from passing items (Q250).
  return choice.kind === 'route' || ledger.members[currentMove(play).team].includes(choice.seats[0]);
}

function waitingFor(s: MatchState): PlayerId[] {
  const { play } = s;
  if (!play) return [];
  if (s.phase === 'intro') return s.players.filter((p) => !p.ready).map((p) => p.id);
  if (s.phase === 'betting') return missingFromContest(s);
  if (s.phase === 'auction') return missingFromAuction(s);
  if (s.phase === 'contest') return missingFromMinigame(s);
  if (s.phase === 'opening') return play.seats.filter((_, i) => play.rolled[i] < openingDice(play, i + 1).length);
  const { choice, offer } = play;
  // Anyone on the team may name who stops the last reel, so whoever is here will do.
  if (choice?.kind === 'nominate') {
    const team = choice.seats.map((seat) => play.seats[seat - 1]);
    const here = team.filter((id) => isConnected(s, id));
    if (!offer) return here.length ? here : team;
  }
  const next = s.phase === 'awaitRoll' ? [play.seats[currentMove(play).seat - 1]] : choice && choice.kind !== 'defend' ? [play.seats[choice.seats[0] - 1]] : [];
  if (!offer) return next;
  // An item waiting for room is the team's own business, until someone is missing. Then it is what has to go first.
  const receiver = play.seats[offer.receiver - 1];
  return [receiver, ...next].every((id) => isConnected(s, id)) ? next : [receiver];
}

/** Everyone missing that the match is stuck on, with exactly what `hostCommand` would accept for them. */
function recovery(s: MatchState): MatchRecovery[] {
  const { play, phase } = s;
  if (!play || phase === 'intro') return [];
  const open = openDecision(play);
  if (phase === 'betting') return waitingFor(s).map((playerId) => ({ playerId, what: 'contest', helpers: [], allowed: false }));
  if (phase === 'auction') return waitingFor(s).map((playerId) => ({ playerId, what: 'auction', helpers: [], allowed: false }));
  // Whoever isn't ready may be left out as well, for instance if the game doesn't load on their phone.
  if (phase === 'contest') return waitingFor(s).map((playerId) => ({ playerId, what: 'minigame', helpers: [], allowed: false }));
  const what = phase === 'opening' ? 'openingRoll' : play.offer ? 'team' : open ? 'decision' : 'roll';
  return waitingFor(s)
    .filter((id) => !isConnected(s, id))
    .map((playerId) => ({ playerId, what, helpers: helpersOf(s, playerId), allowed: open?.permission.cover ?? false }));
}

// ---------- opening rolls ----------

/** One seat's opening dice, in the order it rolls them. */
const openingDice = (play: Play, seat: number) => play.opening.teams.flatMap((t) => t.dice).filter((d) => d.seat === seat);

function publicOpening(s: MatchState, play: Play): NonNullable<MatchPublicState['opening']> {
  const teams = play.opening.teams.map((team) => {
    // In seat order: the rules sort a trio's dice by face, which would give the result away.
    const seats = [...team.controllers].sort((a, b) => a - b);
    const dice = seats.flatMap((seat) =>
      openingDice(play, seat).map((d, i) => ({
        playerId: play.seats[seat - 1],
        scoring: d.scoring,
        face: i < play.rolled[seat - 1] ? d.face : null,
      })),
    );
    return { dice, total: dice.some((d) => d.scoring && d.face === null) ? null : team.total };
  });
  return { teams, notes: s.phase === 'order' ? tieNotes(s, play) : [] };
}

const list = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** Plain-English record of every tie the opening rules had to break. */
function tieNotes(s: MatchState, play: Play): string[] {
  const { teams, order } = play.opening;
  const notes: string[] = [];
  for (const total of new Set(order.map((t) => teams[t].total))) {
    const tied = order.filter((t) => teams[t].total === total).map((t) => s.draw!.names[t]);
    if (tied.length === 2) notes.push(`${list(tied)} tied on ${total}. A coin flip put ${tied[0]} first.`);
    if (tied.length > 2) notes.push(`${tied.length} teams tied on ${total}. A random draw gave ${list(tied)}, in that order.`);
  }
  teams.forEach(({ dice, controllers }) => {
    if (controllers.length === 1) return;
    for (const face of new Set(dice.map((d) => d.face))) {
      const tied = controllers.filter((seat) => dice.some((d) => d.seat === seat && d.face === face));
      const names = tied.map((seat) => nameOf(s, play.seats[seat - 1]));
      if (tied.length === 2) notes.push(`${list(names)} both rolled ${face}. A coin flip put ${names[0]} first.`);
      if (tied.length > 2) notes.push(`${list(names)} all rolled ${face}. A random draw set that order.`);
    }
  });
  return notes;
}

const isActive = (s: MatchState) => s.phase !== 'lobby' && s.phase !== 'finished';

function pauseReason(s: MatchState): MatchPauseReason | null {
  if (!isActive(s)) return null;
  if (s.recovered) return 'recovered';
  if (!s.hostConnected) return 'hostDisconnected';
  if (s.saveFailed) return 'saveFailed';
  return s.pausedByHost ? 'host' : null;
}

const readyAt = (s: MatchState) => s.play?.turn.readyAt ?? null;

function timerRunning(s: MatchState): boolean {
  return (s.endsAt !== null || readyAt(s) !== null) && !pauseReason(s);
}

/** Whether a restart has to know what time it was: for a deadline, or for a reel, which runs without one. */
const clockRunning = (s: MatchState): boolean => timerRunning(s) || (!!s.play?.chance?.reel && !pauseReason(s));

const playbackOver = (s: MatchState, now: number) => now >= (readyAt(s) ?? Infinity);

function timerDue(s: MatchState, now: number): boolean {
  return timerRunning(s) && (playbackOver(s, now) || now >= (s.endsAt ?? Infinity));
}

/**
 * Moves the start of a running reel, so it stands still for as long as the match does. From then on another entry belongs
 * to the same moment, so the reel gets a new edition: a press from before names the old one.
 */
function moveReel({ chance, choice }: Play, by: number): void {
  if (!chance?.reel || !by) return;
  chance.reel.startedAt += by;
  choice!.edition++;
}

/** Freezes the running timers while paused by moving their deadlines on by the length of the pause. */
function syncPause(s: MatchState): void {
  if (pauseReason(s)) {
    s.pausedAt ??= s.now;
  } else if (s.pausedAt !== null) {
    const paused = s.now - s.pausedAt;
    if (s.endsAt !== null) s.endsAt += paused;
    if (s.play && s.play.turn.readyAt !== null) s.play.turn.readyAt += paused;
    if (s.play) moveReel(s.play, paused);
    s.pausedAt = null;
  }
}
