import type { MatchPrivateBetting, MatchPublicBetting, Outcome, Skill } from './betting';
import type { BoardState, LeverId, SpaceId } from './board';
import type { BossDecision, MatchPrivateAuction, MatchPublicAuction } from './boss';
import type { CasinoDoor, CasinoGame } from './casino';
import type { ChanceDecision } from './chance';
import type { EncounterDecision } from './encounters';
import type { Counter, ItemId, ShopId } from './items';
import type { Format, Outcome as GameOutcome } from '../minigame-kit/contract';
import type { MatchPublicMinigame, MinigamePhone, MinigameScreen, MinigameTv } from './minigame';
import type { MatchPublicPlaytest, StuckBot } from './playtest';
import type { TurnEvent } from './turnEvents';
import type { HostInfo, PlayerId } from './types';

/**
 * Greybox match (Milestone 2). It runs beside the original game, whose rules stay in `config.ts`.
 * Coin values are the approved trial settings from docs/handoff.md.
 */
export const MATCH_RULES = {
  /** Change this when an update would make a saved match replay differently. */
  version: 'greybox-19',
  minPlayers: 3,
  maxPlayers: 10,
  trioPlayers: [7, 9] as number[],
  maxRounds: 100,
  startingCoins: 15,
  starPrice: 15,
  starPriceRise: 2,
  blueCoins: 3,
  redCoins: 3,
  /** Blue and Red count double in this many rounds at the end. */
  doubledRounds: 6,
  dieSides: 6,
  /**
   * Q294: the turn passes on by itself this long after nothing is left to do, counted from when the pawn has
   * finished moving on screen. Never answers a choice.
   */
  handoffMs: 5_000,
  /** How long the turn order stays up before round 1 starts by itself. The host can start sooner. */
  orderMs: 20_000,
  /** How long the result of a scheduled game stays up before the next round starts by itself. */
  gameResultMs: 12_000,
  maxNameLength: 16,
};

/** Fixed marks that go with the team colours, so teams never depend on colour alone (Q317, Q364). */
export const TEAM_SHAPES = ['circle', 'triangle', 'square', 'diamond', 'cross', 'hexagon'] as const;
export type TeamShape = (typeof TEAM_SHAPES)[number];

/**
 * `standard` aims for about 90 minutes and `slower` suits a group that takes its time. Both are estimates
 * from Milestone 1 that no real group has checked yet. `test` is the short greybox match and `reference` the
 * length the simulations used.
 */
export type MatchLength = 'standard' | 'slower' | 'test' | 'reference' | 'custom';

/** Rounds by number of teams (docs/round-39/STAGE-7.md). */
const ROUND_GUIDE: Record<number, { standard: number; slower: number }> = {
  2: { standard: 58, slower: 52 },
  3: { standard: 48, slower: 44 },
  4: { standard: 40, slower: 36 },
  5: { standard: 36, slower: 32 },
  6: { standard: 32, slower: 28 },
};

export interface GreyboxSettings {
  /** Seven or nine players only: one team of three instead of a player on their own. */
  trio: boolean;
  length: MatchLength;
  customRounds: number;
}

export function roundsFor({ length, customRounds }: GreyboxSettings, teams: number): number {
  if (length === 'custom') return customRounds;
  if (length === 'test') return 10;
  if (length === 'reference') return 40;
  return ROUND_GUIDE[Math.min(6, Math.max(2, teams))][length];
}

/** Players per team, fixed before the draw. The last team is the odd one: a solo, or the trio. */
export function teamSizes(players: number, trio: boolean): number[] {
  const teams = trio ? Math.floor(players / 2) : Math.ceil(players / 2);
  return Array.from({ length: teams }, (_, i) => (i < teams - 1 ? 2 : players - 2 * i));
}

/** The team the next spin fills: the one after the last team filled, skipping full teams (Q275). */
export function nextDrawTeam(sizes: readonly number[], picks: readonly { team: number }[]): number | null {
  if (picks.length >= sizes.reduce((sum, n) => sum + n, 0)) return null;
  let team = picks.at(-1)?.team ?? -1;
  do team = (team + 1) % sizes.length;
  while (picks.filter((p) => p.team === team).length >= sizes[team]);
  return team;
}

/** Why the team draw can't start yet, or null. */
export function drawProblem(players: readonly { connected: boolean }[]): string | null {
  if (players.length < MATCH_RULES.minPlayers) return 'not_enough_players';
  return players.every((p) => p.connected) ? null : 'players_disconnected';
}

export const pawnLetter = (pawn: number) => (pawn % 2 ? 'B' : 'A');

export type MatchPhase =
  /** Joining and settings. */
  | 'lobby'
  /** The team wheel. The roster is locked. */
  | 'draw'
  /** What the game is about, while everyone gets ready. Settings are locked. */
  | 'intro'
  /** Everyone rolls for turn order. */
  | 'opening'
  /** The turn order is explained, then round 1 starts. */
  | 'order'
  | 'awaitRoll'
  | 'choice'
  /** Spectators may bet on a contest that is about to be played, and then see everyone's bets. */
  | 'betting'
  /** Every team bids in a Boss Auction. */
  | 'auction'
  | 'handoff'
  /** The real minigame that ends a round, from getting ready to the reveal. */
  | 'contest'
  /** The result of the game that ends a round. */
  | 'scheduledGame'
  | 'finished';
export type MatchPauseReason = 'host' | 'hostDisconnected' | 'recovered' | 'saveFailed';

/**
 * A decision the match is waiting for, as everyone may see it. What it offers can depend on a private bag, so only
 * the people who decide get the answers it accepts: see `MatchQuestion`.
 */
export type MatchDecision =
  | { kind: 'star'; price: number; options: ('buy' | 'pass')[] }
  | { kind: 'lever'; lever: LeverId; options: ('pull' | 'pass')[] }
  /**
   * `from` is the fork the pawn is standing on. `detour` is the rival team that chooses, if one does. `casino` is what
   * the casino road would cost at the least, at the fork that has one.
   */
  | { kind: 'route'; from: SpaceId; options: SpaceId[]; detour: number | null; casino: CasinoDoor | null }
  /** Rolled, and may still use an item before walking. */
  | { kind: 'walk' }
  | { kind: 'shop'; shop: Counter }
  /** Picking a free item. */
  | { kind: 'item' }
  /** A rival's item, or a trap, is about to take effect. `endsAt` on the match says when time runs out. */
  | { kind: 'defend'; threat: MatchThreat }
  | CasinoDecision
  | EncounterDecision
  | BossDecision
  | ChanceDecision;

/** Decisions at the casino that everyone may follow. */
export type CasinoDecision =
  /** A coin wager. `wager` counts them from 1, and only the first has to be made. */
  | { kind: 'wager'; game: CasinoGame; wager: number; stakes: number[] }
  /** Bet a star instead of coins, with two vaults or three? */
  | { kind: 'invite' }
  /** Picking one of these vaults for a star wager that wins `wins` stars. `extra` is the second one of a visit. */
  | { kind: 'vault'; vaults: number; wins: number; extra: boolean }
  /** One vault was empty: keep the one that was picked, or change to the other? */
  | { kind: 'swap'; picked: number; opened: number; wins: number }
  /** One more star wager at even chances? */
  | { kind: 'again' }
  /** The one wager in debt. `later` says it may wait until a pawn walks to the casino. */
  | { kind: 'credit'; most: number; later: boolean };

/** What a defender may stop. Public: it never says whether they can. */
export interface MatchThreat {
  /** The item that attacks, or `duel` for a star that was lost in one. */
  item: ItemId | 'duel';
  /** Null for a trapped lever: whoever set it stays secret. For a Duel, the winner. */
  by: number | null;
  team: number;
  /** The pawn under attack, or null if it is the whole team's coins or star. Then any teammate may answer. */
  pawn: number | null;
  /** The kind of item that would stop it. */
  stoppedBy: ItemId;
  /** What it would take. */
  loss: 'coins' | 'star' | 'item' | 'move';
  coins: number;
}

export interface ShopOffer {
  item: ItemId;
  /** What it costs this team now, after everything that changes prices (Q396 A). */
  price: number;
  /** What a Loyalty Card takes off that. With 0 the card would save nothing, so buying this doesn't use it up. */
  card: number;
  /** Null is without limit. */
  left: number | null;
}

export interface BagItem {
  /** Names this one copy, so a late press can never use or move another. */
  uid: number;
  item: ItemId;
  /** Times it was passed on this turn. `sendItem` names it, so an old press can't pass it on again. */
  sends: number;
}

/**
 * A decision as the people who may answer it see it. `options` are the only answers the match accepts:
 * - star: `buy`, `half` (with a Counterfeit Coin) or `pass`
 * - lever: `pull` or `pass`; route: the space to step to; walk: `walk`
 * - shop: `buy/<item>`, or `buy/<item>/<uid>` to throw a copy out of a full bag for it, or `leave`
 * - item: `take/<item>`, `take/<item>/<uid>` or `pass`
 * - defend: `block/<uid>` or `take`
 * - transfer: `swap/<uid>` to throw that copy out and accept, or `decline`
 * - wager: `bet/<coins>`, `bet/<coins>/<uid>` to use that Safety Net if it loses (Q377), or `leave` once one has been made
 * - invite: `vaults/2`, `vaults/3` or `decline`; vault: `pick/<vault>`; swap: `keep` or `switch`; again: `risk` or `stop`
 * - credit: `credit/<pays>/<coins>`, `credit/<pays>/<coins>/<uid>` with a Safety Net, or `later` if it may wait
 * - rival: `pick/<team>` or `spin`; stake: `stake/<kind>`; raise: `raise/<coins>` or `keep`; reply: `accept` or `keep`
 * - solo: `standard` or `hard`; places: `swap` or `leave`; remote: `pull/<lever>` or `leave`
 * - room: `swap/<uid>` to throw that copy out for the prize, `take` once there is room, or `leave`
 * - bossCard: `pick/<card>`; bossSwitch: `keep`, or `pick/<card>` for one that is still hidden
 * - nominate: `name/<player>`; reel: none, because it takes a `stopReel`
 */
export type MatchQuestion = { options: string[] } & (
  | { kind: 'star'; price: number; half: number | null }
  | { kind: 'lever'; lever: LeverId }
  | { kind: 'route'; from: SpaceId; detour: number | null; casino: CasinoDoor | null }
  | { kind: 'walk' }
  /** `change` is what the Lucky or Unlucky wheel does to every price of this visit. */
  | { kind: 'shop'; shop: Counter; offers: ShopOffer[]; coupon: boolean; change: number }
  | { kind: 'item'; items: ItemId[] }
  | { kind: 'defend'; threat: MatchThreat }
  /** A teammate wants to pass this on, and the bag it would go into is full. */
  | { kind: 'transfer'; item: ItemId; from: number }
  | CasinoDecision
  | BossDecision
  | ChanceDecision
  | Exclude<EncounterDecision, { kind: 'room' }>
  /** The item that was won, and the pawn it would go to. */
  | (Extract<EncounterDecision, { kind: 'room' }> & { item: ItemId; to: number })
);

/**
 * A missing player the match is stuck on. `what` is all that the room may know about it:
 * - openingRoll, roll: the host may roll for them (Q367, Q369)
 * - decision: the one in `MatchPublicState.choice`
 * - team: something between teammates. What it is stays on the team's own phones.
 * - contest: they are about to play one, and time to bet stands still. The host may go on without them (Q330 A).
 * - auction: nobody on their team is connected, and time to bid stands still. The host may go on without them (Q388 A).
 * - minigame: they play the round's minigame, and it stands still. The host may go on without them (Q401 A).
 *
 * For a decision, or something in a team, the host may let one of the `helpers` answer (Q368, Q371, Q372). `allowed` says they have.
 */
export interface MatchRecovery {
  playerId: PlayerId;
  what: 'openingRoll' | 'roll' | 'decision' | 'team' | 'contest' | 'auction' | 'minigame';
  /** Teammates who are connected. */
  helpers: PlayerId[];
  allowed: boolean;
}

export type MatchPlayerCommand =
  | { type: 'rename'; name: string }
  /** `drawId` keeps a late rename from an undone draw off the player's new team. */
  | { type: 'renameTeam'; drawId: string; name: string }
  | { type: 'ready' }
  /** `die` counts this player's own opening dice from 1. Solo players have two. */
  | { type: 'openingRoll'; die: number }
  /** `extra` says which roll of the turn is meant: the ordinary one, or the one that the Lucky wheel gave. A late press never takes the other. */
  | { type: 'roll'; turnId: number; extra: boolean }
  | { type: 'answer'; choiceId: string; option: string }
  /** `target` is one of the targets in `MatchPrivateState.usable`. */
  | { type: 'useItem'; turnId: number; uid: number; target: string }
  /** Passes a copy from pawn `from` to the team's other pawn. */
  | { type: 'sendItem'; turnId: number; from: number; uid: number; sends: number }
  /** Takes back an item that is waiting for room in a full bag. */
  | { type: 'withdraw'; choiceId: string }
  /** Places a bet, or replaces the one this player has. If it is refused, the earlier one stands. */
  | { type: 'bet'; bettingId: string; outcome: Outcome; amount: number }
  | { type: 'cancelBet'; bettingId: string }
  /** Sets the team's one bid in a Boss Auction. The last one the match accepts from any teammate counts. */
  | { type: 'bid'; auctionId: string; amount: number }
  /** Stops a reel. `at` is when it was pressed, on the match's clock, so the entry is the one the player saw. It never says which entry. */
  | { type: 'stopReel'; reelId: string; at: number }
  /** The round's minigame has loaded on this phone, and its player is ready. */
  | { type: 'minigameReady'; round: number; attempt: number }
  /** Only while trying a minigame: moves to another free seat before it starts, and plays another round after `round`. */
  | { type: 'takeSeat'; seat: number }
  | { type: 'playAgain'; round: number }
  | { type: 'endTurn'; turnId: number };

export type MatchHostCommand =
  | { type: 'setMatch'; settings: Partial<GreyboxSettings> }
  | { type: 'removePlayer'; playerId: PlayerId }
  /** Commands about a draw name the one they mean (`MatchPublicState.drawId`), so a late one can't touch another. */
  | { type: 'startDraw'; drawId: string }
  /** `spin` counts from 1, so a repeated press never spins twice. */
  | { type: 'spin'; drawId: string; spin: number }
  /** Undoes the whole draw so people can join or leave. The next draw is a new random one. */
  | { type: 'cancelDraw'; drawId: string }
  | { type: 'startIntro'; drawId: string }
  /** Starts the opening rolls without waiting for everyone to be ready. */
  | { type: 'startOpening' }
  /** Q369: reveals the die a disconnected player would have rolled. */
  | { type: 'openingRollFor'; playerId: PlayerId; die: number }
  /** Ends the look at the turn order early. */
  | { type: 'startRounds' }
  /** Q367: rolls for a disconnected player. */
  | { type: 'rollFor'; turnId: number; extra: boolean }
  /** Q368, Q371 and Q372: lets a teammate answer this one decision while the player is disconnected. */
  | { type: 'letTeammateAnswer'; decisionId: string }
  /**
   * Q330 A: lets time to bet run on while these players of the contest are disconnected. Anyone else who is missing, or
   * drops out later, is still waited for. It ends when a player is back.
   */
  | { type: 'playWithout'; bettingId: string; playerIds: PlayerId[] }
  /** Q388 A: lets time to bid run on while these players are disconnected. Their teams' last bids stand. */
  | { type: 'bidWithout'; auctionId: string; playerIds: PlayerId[] }
  | { type: 'pause' }
  /** Also the confirmation that a match recovered after a restart may continue. */
  | { type: 'resume' }
  /**
   * Goes on without these players, who aren't ready or are disconnected (Q401 A). Left out before GO they haven't played.
   * After GO they keep what they have, and may play on once they are back.
   */
  | { type: 'minigameWithout'; round: number; attempt: number; playerIds: PlayerId[] }
  /** Q336 D: begins the same minigame again, for the same players and prize. Only until its result is decided. */
  | { type: 'restartMinigame'; round: number; attempt: number }
  /** Ends the reveal early. */
  | { type: 'skipReveal'; round: number; attempt: number }
  /** Q403 A: ends the round without a result, once the game itself broke in two attempts. */
  | { type: 'voidMinigame'; round: number; attempt: number }
  /** Moves on from the result of the round's scheduled game without waiting. While trying a minigame on its own, plays it again. */
  | { type: 'finishRound'; round: number }
  /** Only while trying a minigame: begins with the people who are here, and chooses the format of the next round. */
  | { type: 'startPlaytest' }
  | { type: 'playtestFormat'; format: Format };

export interface MatchPublicPawn {
  id: number;
  space: SpaceId;
  /** How many items it carries. What they are is private. */
  items: number;
  /** Waiting for its next roll. */
  bonus: number;
  tripwire: boolean;
  /** The rival team that chooses its next fork. */
  detour: number | null;
  /** The pawn that gets up to three steps of its next roll: a rival's, or the team's own other one (Borrowed Time). */
  drain: number | null;
  /** A Boss Auction or the Unlucky wheel caps its next roll. */
  slowed: boolean;
  /** The Trickster turns its next roll around. */
  backwards: boolean;
}

/** The board and the race as everyone sees them at one moment. */
export interface BoardScene {
  board: BoardState;
  /** By pawn id. */
  pawns: SpaceId[];
  /** `price` is what it costs now, with any Price Surge. */
  star: { site: SpaceId; price: number; next: SpaceId | null };
  /** By team. */
  coins: number[];
  stars: number[];
  /** Effects on the whole table, each through turn `until`. */
  surge: { until: number } | null;
  bounty: { marked: number[]; until: number } | null;
}

export interface MatchPublicTeam {
  name: string;
  color: string;
  shape: TeamShape;
  /** Players it has room for. */
  size: number;
  /** Members in the order the wheel picked them. */
  members: PlayerId[];
  coins: number;
  stars: number;
  pawns: MatchPublicPawn[];
  /** It has to walk past the next shop. */
  missesShop: boolean;
  /** What the Lucky or Unlucky wheel does to every price at its next shop. */
  shopChange: number;
  /** Members in the order they take turns. Empty until the opening rolls are done. */
  controllers: PlayerId[];
  /** Pawns in the order they move, starting in round 1. Empty until the opening rolls are done. */
  pawnOrder: number[];
}

export interface MatchPublicGame {
  round: number;
  /** Everyone played, rather than one player from each team. */
  everyone: boolean;
  finale: boolean;
  players: PlayerId[];
  winners: PlayerId[];
  /** What it tested. A temporary label until Stage 6 (Q381 A). */
  skill: Skill;
  /** Everyone who played, by side. A side on its own is one player. */
  sides: PlayerId[][];
  /** Teams that were paid, and how much each. A team is paid once however many of its players won. */
  teams: number[];
  coins: number;
  /** The result was made up because no real minigame fits this round. */
  simulated: boolean;
  /** `none`: nobody won, and nobody was paid. `void`: the game broke, so the round doesn't count (Q403 A). */
  ended: 'won' | 'none' | 'void';
  /** Which minigame it was, and what it came to. Null for a made-up result, and `outcome` for a round that doesn't count. */
  game: string | null;
  outcome: GameOutcome | null;
}

export interface MatchPublicState {
  roomCode: string;
  version: number;
  /** Server clock for this snapshot. Compare it with `endsAt`. */
  serverNow: number;
  phase: MatchPhase;
  paused: boolean;
  pauseReason: MatchPauseReason | null;
  pausedAt: number | null;
  hostConnected: boolean;
  players: { id: PlayerId; name: string; connected: boolean; team: number | null; ready: boolean }[];
  settings: GreyboxSettings & { rounds: number; sizes: number[] };
  /** Empty in the lobby. */
  teams: MatchPublicTeam[];
  /** The draw in progress. In the lobby, the one that would start next. Never used twice, in any room. */
  drawId: string;
  draw: {
    /** The team the next spin fills, or null once everyone has a team. */
    nextTeam: number | null;
    /** Spins so far. The next one is `spins + 1`. */
    spins: number;
    last: { spinId: number; candidates: PlayerId[]; playerId: PlayerId; team: number } | null;
  } | null;
  opening: {
    /** By team. A face stays null until that die has been rolled. */
    teams: { dice: { playerId: PlayerId; scoring: boolean; face: number | null }[]; total: number | null }[];
    /** How ties were settled. Empty until every die is rolled. */
    notes: string[];
  } | null;
  /** Teams in turn order. Empty until the opening rolls are done. */
  order: number[];
  round: number;
  totalRounds: number;
  /** Whether Blue and Red count double this round. */
  doubled: boolean;
  board: BoardState | null;
  /**
   * `next` is the queued site, and stays null until a pawn comes close enough to reveal it. `ordinary` is the price
   * without a Price Surge, which is what every other stake goes by (Q253).
   */
  star: { site: SpaceId; price: number; ordinary: number; next: SpaceId | null } | null;
  surge: BoardScene['surge'];
  bounty: BoardScene['bounty'];
  turn: {
    turnId: number;
    team: number;
    pawn: number;
    activePlayerId: PlayerId;
    /** Steps this roll is worth, after every item and effect. */
    roll: number | null;
    stepsLeft: number;
    /** The roll that is waited for is the extra one from the Lucky wheel. No item can change it. */
    again: boolean;
    /** How things stood when the turn began. Playing `events` on it gives how they stand now. */
    before: BoardScene;
    /** Everything that has happened this turn, in order. */
    events: TurnEvent[];
    /** How many of them the screens had already shown before the last roll or answer. */
    seen: number;
    /**
     * When the screens have finished showing `events`. Null means they have, so the match is ready for the next
     * roll, answer or end of turn. Every screen plays the events back to end at this moment.
     */
    readyAt: number | null;
    /** When the turn passes on by itself, once nothing is left to do. */
    endsAt: number | null;
  } | null;
  /** When the current screen moves on by itself: the turn order, a finished turn or a game's result. */
  endsAt: number | null;
  /** Who takes the turn after this one, so they can be warned (Q289, Q325). */
  nextPlayerId: PlayerId | null;
  /**
   * What the room is waiting for. Only `playerIds` can answer, unless the host let a teammate `cover`. `playerId`
   * is the first of them, and the only one except when a whole team may defend itself.
   */
  choice: (MatchDecision & { playerId: PlayerId; playerIds: PlayerId[]; pawn: number; cover: boolean }) | null;
  /** Bets on the contest that is about to be played, from when they open until the result. */
  betting: MatchPublicBetting | null;
  /** A Boss Auction, while bids are open. */
  auction: MatchPublicAuction | null;
  /** What each shop has out. Everyone can look at any time. */
  shops: { shop: ShopId; items: { item: ItemId; left: number | null }[] }[];
  /** The round in which the shelves change next, or null if they won't again. */
  newStock: number | null;
  /** Set when the match was opened as a test scenario, which ordinary play never is. */
  scenario: string | null;
  /** Set when the match was opened to try one minigame, which ordinary play never is. */
  playtest: MatchPublicPlaytest | null;
  /** The real minigame of this round, until it is paid. */
  minigame: MatchPublicMinigame | null;
  /** The scheduled game that ended this round, while its result is up. */
  game: MatchPublicGame | null;
  /** Everyone the match can't continue without right now. */
  waitingFor: PlayerId[];
  /** Those of them who are disconnected, and what the host can do. The TV offers this and nothing else. */
  recovery: MatchRecovery[];
  log: string[];
}

export interface MatchPrivateState {
  playerId: PlayerId;
  name: string;
  team: number | null;
  /** Pawns this player currently decides for. Empty until the opening rolls are done. */
  pawns: number[];
  /** Commands the server would accept from this player right now. Empty while a move is still being shown. */
  actions: MatchPlayerCommand['type'][];
  /** This player's next opening die, counting from 1. */
  openingDie: number | null;
  /** `playerId` is whose decision it is, which can be a missing teammate's. */
  choice: (MatchQuestion & { id: string; playerId: PlayerId; pawn: number }) | null;
  /** The team's own bags, pawn A first. Empty until the opening rolls are done. */
  bags: { pawn: number; playerId: PlayerId; items: BagItem[] }[];
  /** Items this player could use right now, with every target the match would accept. An item without one has `''`. */
  usable: { uid: number; targets: string[] }[];
  /** An item this player sent that waits for the other bag's controller. */
  sending: { choiceId: string; item: ItemId; playerId: PlayerId } | null;
  /** This player's bet, while bets are open and they may make one. */
  bet: MatchPrivateBetting | null;
  /** The team's bid, while a Boss Auction is open. */
  auction: MatchPrivateAuction | null;
  /** What the round's minigame shows on this phone. */
  minigame: MinigamePhone | null;
  /** What only this team knows. */
  secrets: {
    /** Where the next star will be, from a Star Compass. */
    nextStar: SpaceId | null;
    traps: LeverId[];
    /** The round each Time Capsule pays out. */
    capsules: number[];
  };
  /** What happened to the team's bags lately, newest last. */
  bagLog: string[];
}

/** `stuck`: computer players that can't get on by themselves. */
export type MatchHostInfo = HostInfo & { decisionId: string | null; minigame: MinigameTv | null; stuck: StuckBot[] };

export type MatchSnapshot =
  /** `decisionId` names the pending decision, so the host can hand over that one only. It can't be used to answer. `minigame` is only for the TV. */
  | { kind: 'host'; public: MatchPublicState; host: MatchHostInfo }
  /** `tv` is only for computer players: what the TV shows of the minigame right now, as anyone in the room can see. */
  | { kind: 'player'; public: MatchPublicState; me: MatchPrivateState; tv?: MinigameScreen }
  | { kind: 'guest'; public: MatchPublicState };

// ---------- connection health (never saved, and no effect on the match) ----------

/** `blocked` means the page isn't secure (plain http), where browsers withhold motion. */
export const MOTION_RESULTS = ['works', 'denied', 'blocked', 'none'] as const;
export type MotionResult = (typeof MOTION_RESULTS)[number];
export type Quality = 'good' | 'fair' | 'poor';

export interface HealthSummary {
  quality: Quality;
  typicalMs: number;
  worstMs: number;
  /** Checks that got no answer. */
  missed: number;
  checks: number;
}

export interface DeviceHealth {
  recent: HealthSummary | null;
  /** The last result of the check the host runs before play. */
  check: HealthSummary | null;
  /** Times this phone has dropped out since the server started. */
  drops: number;
  motion: MotionResult | null;
}

export interface HealthReport {
  checking: boolean;
  devices: Record<PlayerId, DeviceHealth>;
}

/** Socket events only the greybox uses. */
export const GREYBOX_EV = {
  /** Server to phone, answered at once. Carries the phone's own latest quality. */
  probe: 'greybox_probe',
  /** Server to host: a `HealthReport`. */
  health: 'greybox_health',
  /** Host to server: run the check before play. */
  startCheck: 'greybox_start_check',
  /** Phone to server: a `MotionResult`. */
  motion: 'greybox_motion',
  /** Phone to server: a `MinigameMove`, answered with a `MoveAnswer` once it is saved. */
  move: 'greybox_move',
  /** Phone to server: a sign of life while a minigame runs. */
  alive: 'greybox_alive',
  /** Computer player to server: a `BotStep` it can't get past by itself, or null once it can. */
  stuck: 'greybox_stuck',
} as const;
