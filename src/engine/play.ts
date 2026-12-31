import type { Bet, Outcome, Quote } from '../shared/betting';
import type { LeverId, SpaceId } from '../shared/board';
import { BOSS_RULES, type BossCard, type Penalty } from '../shared/boss';
import type { CasinoGame } from '../shared/casino';
import type { Deal, Reel } from '../shared/chance';
import type { Contest, EncounterStep, Side, Stake } from '../shared/encounters';
import type { Counter, ItemId } from '../shared/items';
import { MATCH_RULES, type BoardScene, type GreyboxSettings, type MatchPhase, type MatchPublicGame, type MatchThreat } from '../shared/match';
import type { RoundRecord } from '../shared/minigame';
import { playbackMs, type TurnEvent } from '../shared/turnEvents';
import type { PlayerId } from '../shared/types';
import { rule } from './foundation/errors';
import type { Attendance, GameSlot } from './foundation/games';
import type { Inventory } from './foundation/inventory';
import type { Ledger } from './foundation/ledger';
import type { GameResult } from './foundation/odds';
import type { Race } from './foundation/race';
import type { GamePick, Minigame } from './minigames';
import type { Playtest } from './playtest';
import { moveAt, pawnControllers, type Move, type Opening } from './foundation/schedule';
import type { StreamState } from './foundation/streams';

/** The state of a match, and the small steps that the turn flow, the shops and the items all share. */

/** What a defender may stop, and what happens next either way. */
export interface Attack extends MatchThreat {
  /** For a trapped lever: the lever that is being pulled. */
  lever: LeverId | null;
  /** For a contest that is already decided: the team that won it. */
  winner: number | null;
}

/** What is being decided. The answers are worked out from the live state each time, in `questions.ts`. */
export type Pending =
  | { kind: 'star'; price: number }
  | { kind: 'lever'; lever: LeverId }
  | { kind: 'route'; from: SpaceId; options: SpaceId[]; detour: number | null }
  | { kind: 'walk' }
  | { kind: 'shop'; shop: Counter }
  | { kind: 'item'; items: ItemId[] }
  | { kind: 'defend'; attack: Attack }
  /** At the casino. What it is about is in `Play.visit`. */
  | { kind: CasinoStep }
  /** In a Duel or a Solo challenge. What it is about is in `Play.encounter`. */
  | { kind: EncounterStep }
  /** In front of the Boss, see `Play.boss`, or at the reels, see `Play.chance`. */
  | { kind: BossStep }
  | { kind: ChanceStep };

export type BossStep = 'bossCard' | 'bossSwitch';
export type ChanceStep = 'reel' | 'nominate';

export type CasinoStep = 'wager' | 'invite' | 'vault' | 'swap' | 'again' | 'credit';

/**
 * A team at the casino, or offered a wager on credit where it stands. It is settled completely before the pawn takes
 * another step. Nothing in here is public as it is: `questions.ts` says what may be shown.
 */
export interface Visit {
  /** Counts visits from 1. Every payment is named after it, so none can be made twice. */
  number: number;
  team: number;
  /** Seats that decide. Null is whoever's turn it is. */
  seats: number[] | null;
  /** The pawn walked in, so it steps out on the far side. False for credit offered on the spot. */
  road: boolean;
  credit: boolean;
  next: CasinoStep | 'end';
  game: CasinoGame | null;
  /** Hidden numbers that decide the coin wagers, drawn as the team went in so that nothing it does can change them. */
  draws: number[];
  /** Coin wagers made. */
  wagers: number;
  /** The star wager in progress. */
  vaults: Vaults | null;
}

export interface Vaults {
  count: number;
  /** Where the star is. Hidden until the wager is over. */
  prize: number;
  /** Stars gained by finding it. */
  wins: number;
  picked: number | null;
  /** The empty vault that was opened, of three. */
  opened: number | null;
  /** The second wager of the visit, which is the last. */
  extra: boolean;
}

/**
 * A Duel, a Solo challenge or a Star Challenge in progress. It is settled completely before the turn can end. The contest itself is the
 * last one in `Play.contests`; this holds what is still open about it.
 */
export interface Encounter {
  /** The next thing to decide, or `locked` once nothing about the contest can change any more, and `end` after it. */
  next: EncounterStep | 'locked' | 'end';
  /** The rivals to choose from. */
  rivals: Side[];
  /** Every rival was too poor to be challenged for coins. */
  safe: boolean;
  /** What this Duel can be for. Empty until the rival is settled. */
  stakes: Stake[];
  /** The team that may propose a raise. */
  raiser: number;
  /** An item that was won and needs room. `uid` and `from` say which copy, unless it is a new one. */
  item: { id: ItemId; uid: number | null; from: number | null } | null;
  /** Solo items still to hand over, counting that one. */
  items: number;
}

/**
 * Bets on the contest in progress. It lasts from when betting opens until they are paid. While it is open the coins are
 * only reserved, in `Ledger.holds`.
 */
export interface Betting {
  /** Set as betting opens, and never worked out again. */
  quote: Quote;
  unit: number;
  /** What each spectator has chosen so far. Private until betting has closed. */
  slips: { seat: number; outcome: Outcome; amount: number }[];
  /** Every bet, once betting has closed. */
  bets: Bet[] | null;
  /** Time left while the clock stands still for somebody who plays. `MatchState.endsAt` is null then. */
  left: number | null;
  /** The missing players the host said to go on without. Each one is off this list again once they are back. */
  without: PlayerId[];
}

/** A hand that the Boss has dealt. What is on the cards stays hidden until the decision is final. */
export interface BossHand {
  faces: BossCard[];
  /** The first pick. */
  picked: number | null;
  /** The card that was opened blind after it. */
  shown: number | null;
}

/** A Boss Auction whose bids are open. Everything in it but the clock is private. */
export interface Auction {
  /** By team. A team has one bid, and any of its players may change it. */
  bids: ({ amount: number; seat: number } | null)[];
  /** Drawn before anybody could bid, so no bid can change it. Hidden until the loser is known. */
  penalty: Penalty;
  left: number | null;
  without: PlayerId[];
}

/** A Chance space in progress. */
export interface Chance {
  deal: Deal;
  next: 'from' | 'exchange' | 'nominate' | 'to' | 'settle';
  /** The reel that is running, or the last one that was. */
  reel: Reel | null;
}

/** A decision the match is waiting for, with everything needed to settle it after a restart. */
export type Choice = Pending & {
  /** Counts every decision of the match from 1. */
  number: number;
  /**
   * Goes up when a purchase or a transfer changes what this decision offers, or a pause moves a reel, so an answer to how
   * it looked before is out of date.
   */
  edition: number;
  /** Seats that may answer. More than one only when a whole team may defend itself. */
  seats: number[];
  /** Seats that have decided not to defend. */
  passed: number[];
  pawn: number;
} & Permission;

/**
 * Whether the host has let a teammate answer while the player is missing (Q368, Q371, Q372). It lives and ends with
 * the one decision, so permission for one can never carry over to the next.
 */
export interface Permission {
  cover: boolean;
  /** Times permission ran out while this stayed open, so the host's old press can't bring it back. */
  lapses: number;
}

/** An item on its way to a full bag. Nothing has moved yet, and nothing else can happen until it is answered. */
export interface Offer extends Permission {
  number: number;
  uid: number;
  from: number;
  sender: number;
  receiver: number;
}

/**
 * Something still to settle where the pawn stands. `arrival` is a star that appeared under it between turns.
 * Each entry is removed before it is acted on, so nothing here can happen twice.
 */
export type Todo = 'arrival' | 'land' | 'star' | 'lever' | Consequence;

/** What a test scenario may begin a turn with, as if a Duel had just left it behind: a free casino ticket, or a wager on credit. */
export type Consequence = 'ticket' | 'credit';

export interface Turn {
  turnId: number;
  before: BoardScene;
  /** The die and what changes it. Items used before the roll are kept here until it. */
  dice: { face: number | null; bonus: number; capped: boolean; slowed: boolean; drain: number | null };
  roll: number | null;
  stepsLeft: number;
  /** An active item has been used. One is allowed, before or after the roll. */
  used: boolean;
  /** The pawn has set off, so the time for active items is over. */
  walking: boolean;
  /** Reverse Gear: this roll goes backwards. */
  reverse: boolean;
  /** The Trickster turned this roll around. Unlike Reverse Gear, it goes on where the pawn's own path ends. */
  backwards: boolean;
  /** The extra roll that the Lucky wheel can give once a turn (Q390 A): not given, waiting to be rolled, or used. */
  again: null | 'due' | 'done';
  /** The shop beside the next step has been dealt with. */
  shopped: boolean;
  todo: Todo[];
  /** By copy: how often it was passed to the other pawn this turn. See `send` in `shop.ts`. */
  sends: Record<number, number>;
  events: TurnEvent[];
  /** Events from before the last roll or answer. Screens have already played these. */
  seen: number;
  /**
   * When every screen has shown the events since then, or null once that time has come. Until it is null,
   * nobody can roll, answer or end the turn, whatever their own device shows or claims.
   */
  readyAt: number | null;
}

/** The team wheel, from locking the roster until the match ends. */
export interface Draw {
  /** Which draw this is, so a new one after a cancel is never mistaken for the old one. */
  number: number;
  sizes: number[];
  picks: { playerId: PlayerId; team: number; candidates: PlayerId[] }[];
  names: string[];
}

/**
 * Created when the introduction starts. The whole opening is drawn at once by the Round 39 rules, and stays
 * hidden: each player's roll only turns over their own die, so timing and reconnects can't change it.
 */
export interface Play {
  totalRounds: number;
  opening: Opening;
  /** Opening dice each seat has turned over. */
  rolled: number[];
  /** Player holding each seat. Seat 1 is index 0. */
  seats: PlayerId[];
  ledger: Ledger;
  stars: number[];
  race: Race;
  /** The ordinary price of the star that is for sale now. `askingPrice` adds a Price Surge (Q253). */
  price: number;
  /** Runs through turn `until`, or until a star is sold. */
  surge: { until: number } | null;
  /** The marked teams stay the same through turn `until`, whatever the standings do (Q384 A). */
  bounty: { marked: number[]; until: number } | null;
  inv: Inventory;
  turn: Turn;
  /** Who plays the scheduled game of each round, drawn at the start and hidden until then. */
  games: GameSlot[];
  /** The real minigame of each round, or null where the result is made up. Hidden as well. */
  picks: (GamePick | null)[];
  attendance: Attendance[];
  /** The real minigame in progress, from its players being picked until it is paid. */
  minigame: Minigame | null;
  /** Every round that is over. No round can be settled again. */
  records: RoundRecord[];
  /** The scheduled game whose result is on screen. */
  game: MatchPublicGame | null;
  choice: Choice | null;
  offer: Offer | null;
  visit: Visit | null;
  /** Casino visits so far, and credit offered on the spot. */
  visits: number;
  encounter: Encounter | null;
  /** Every Duel, Star Challenge and Solo challenge so far. All public. */
  contests: Contest[];
  betting: Betting | null;
  boss: BossHand | null;
  auction: Auction | null;
  chance: Chance | null;
  /** Every round game with a winner so far, as everyone saw it end. */
  results: GameResult[];
  /** Formats of the ordinary Duels to come, of the pair that is being used up. True is two against two. */
  formats: boolean[];
  /** Test scenarios only: what these turns begin with. Always empty in an ordinary match. */
  prepared: { turn: number; what: Consequence }[];
  /** Decisions and offers made so far. */
  decisions: number;
  /** By team, what happened to its bags. Never sent to anyone else. */
  bagLogs: string[][];
}

/** The whole match as plain data, including hidden draws. Saved as checkpoints and never sent to a client. */
export interface MatchState {
  roomCode: string;
  seed: number;
  /** The test scenario this match was opened with. Null in every ordinary match. */
  scenario: string | null;
  /** The match was opened to try one minigame. Absent in every ordinary match. */
  playtest?: Playtest;
  version: number;
  /** How many of those versions only changed somebody's private bet. The public count leaves them out, so it can't give away that anyone bet. */
  quiet: number;
  /** When something last happened that isn't private. A bet leaves it alone, so neither the saves of the clock nor a restart can tell when one was made. */
  now: number;
  phase: MatchPhase;
  hostConnected: boolean;
  pausedByHost: boolean;
  recovered: boolean;
  /** Saving failed for too long during a minigame. The host has to confirm before it goes on. */
  saveFailed: boolean;
  pausedAt: number | null;
  /** Everyone who ever joined, so an id is never given out twice. */
  joined: number;
  players: { id: PlayerId; name: string; connected: boolean; ready: boolean }[];
  settings: GreyboxSettings;
  draws: number;
  draw: Draw | null;
  /** When the phase moves on by itself, or when time to defend runs out. */
  endsAt: number | null;
  streams: StreamState;
  play: Play | null;
  /** Recently accepted commands per sender, oldest first. */
  accepted: Record<string, { id: string; command: string }[]>;
  log: string[];
}

const LOG_LIMIT = 12;
const BAG_LOG_LIMIT = 8;

export const currentMove = (play: Play): Move => moveAt(play.opening, play.turn.turnId);
export const teamOfPawn = (pawn: number): number => pawn >> 1;
export const otherPawn = (pawn: number): number => pawn ^ 1;

/** What the star costs now. Everything else that goes by the price of a star uses `ordinaryPrice`. */
export const askingPrice = ({ price, surge }: Pick<Play, 'price' | 'surge'>): number => (surge ? BOSS_RULES.surgeTimes * price : price);

/** Blue and Red count double in the last rounds. */
export const doubled = (play: Play): boolean => currentMove(play).round > play.totalRounds - MATCH_RULES.doubledRounds;

/** Names what a decision offers right now, so an answer to an earlier version of it is refused. */
export const choiceId = ({ choice, turn }: Pick<Play, 'choice' | 'turn'>) => `${turn.turnId}/${choice!.kind}/${choice!.number}/${choice!.edition}`;
export const offerId = ({ offer, turn }: Play) => `${turn.turnId}/transfer/${offer!.number}`;

/** Seat that decides for a pawn's bag right now (Q250). */
export const controllerOf = (play: Play, pawn: number): number => pawnControllers(play.opening, play.turn.turnId, teamOfPawn(pawn))[pawn];

export const sideOf = (play: Play, team: number, seats: number[]): Side => ({ team, players: seats.map((seat) => play.seats[seat - 1]) });

/** Starts the record of a contest. It never overlaps with another, so until it is over it is the last one. */
export function openContest(play: Play, start: Pick<Contest, 'type' | 'sides'> & Partial<Contest>): Contest {
  const { turn, round } = currentMove(play);
  const contest: Contest = { id: play.contests.length + 1, turn, round, format: 'individual', hard: false, skill: null, stake: null, raise: null, prize: null, won: null, simulated: true, settled: null, ...start };
  play.contests.push(contest);
  return contest;
}
/** Starts what is still open about that contest. */
export const beginEncounter = (play: Play, start: Partial<Encounter>): Encounter =>
  (play.encounter = { next: 'end', rivals: [], safe: false, stakes: [], raiser: currentMove(play).team, item: null, items: 0, ...start });
export const contestNow = (play: Play): Contest => play.contests.at(-1)!;

/** The seat of the player who speaks for this side of a contest (Q378 A). */
export const speakerOf = (play: Play, { players }: Side): number => play.seats.indexOf(players[0]) + 1;

export const nameOf = (s: MatchState, id: PlayerId): string => s.players.find((p) => p.id === id)!.name;
export const seatName = (s: MatchState, seat: number): string => nameOf(s, s.play!.seats[seat - 1]);
export const teamName = (s: MatchState, team: number): string => s.draw!.names[team];

/** Public commentary only. Everyone in the room can read this. */
export function note(s: MatchState, line: string): void {
  s.log.push(line);
  if (s.log.length > LOG_LIMIT) s.log.shift();
}

/** For one team only. */
export function bagNote(play: Play, team: number, line: string): void {
  play.bagLogs[team].push(line);
  if (play.bagLogs[team].length > BAG_LOG_LIMIT) play.bagLogs[team].shift();
}

/** The public picture of the match at this moment. */
export function sceneNow({ race, price, surge, bounty, ledger, stars }: Pick<Play, 'race' | 'price' | 'surge' | 'bounty' | 'ledger' | 'stars'>): BoardScene {
  return structuredClone({
    board: race.board,
    pawns: race.pawns,
    star: { site: race.star.site, price: askingPrice({ price, surge }), next: race.star.revealed ? race.star.next : null },
    coins: ledger.cash,
    stars,
    surge,
    bounty,
  });
}

export const newTurn = (turnId: number, before: BoardScene): Turn => ({
  turnId,
  before,
  dice: { face: null, bonus: 0, capped: false, slowed: false, drain: null },
  roll: null,
  stepsLeft: 0,
  used: false,
  walking: false,
  reverse: false,
  backwards: false,
  again: null,
  shopped: false,
  todo: [],
  sends: {},
  events: [],
  seen: 0,
  readyAt: null,
});

/** Stops the match for a decision. Without `seats` it belongs to whoever's turn it is. */
export function ask(s: MatchState, play: Play, pending: Pending, seats?: number[]): void {
  const { pawn, seat } = currentMove(play);
  play.choice = { ...pending, number: ++play.decisions, edition: 1, seats: seats ?? [seat], passed: [], pawn, cover: false, lapses: 0 };
  s.phase = 'choice';
  s.endsAt = null;
  showFirst(s, play.turn);
}

/** Permission is over: the player is back, or a purchase settled what it was for. */
export function lapse(open: Permission): void {
  if (open.cover) open.lapses++;
  open.cover = false;
}

/** The turn has stopped for someone. Holds them back until the screens have shown how it got here. */
export function showFirst(s: MatchState, turn: Turn): void {
  const ms = playbackMs(turn.events.slice(turn.seen));
  turn.readyAt = ms ? s.now + ms : null;
}

/**
 * Stops the clock of an open window while somebody it can't go on without is missing, and lets it run on after that.
 * Call this after anything that changes who is here. A pause has its own way of moving deadlines, so this counts from
 * when it began.
 */
export function holdWindow(s: MatchState, window: { left: number | null }, missing: boolean): void {
  const from = Math.max(s.pausedAt ?? s.now, s.play!.turn.readyAt ?? 0);
  if (missing && window.left === null) {
    window.left = Math.max(0, s.endsAt! - from);
    s.endsAt = null;
  } else if (!missing && window.left !== null) {
    s.endsAt = from + window.left;
    window.left = null;
  }
}

export const requireShown = (play: Play): void => rule(play.turn.readyAt === null, 'still_moving');

/** Tells everyone where the queued star is. Only call this once the rules have revealed it. */
export function revealNext(play: Play): void {
  play.turn.events.push({ type: 'preview', site: play.race.star.next });
}
