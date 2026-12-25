import type { HostInfo, PlayerId } from './types';

/**
 * Greybox match (Milestone 2). It runs beside the original game, whose rules stay in `config.ts`.
 * Coin values are the approved trial settings from docs/handoff.md.
 */
export const MATCH_RULES = {
  /** Change this when an update would make a saved match replay differently. */
  version: 'greybox-1',
  minPlayers: 3,
  maxPlayers: 10,
  trioPlayers: [7, 9] as number[],
  defaultRounds: 40,
  maxRounds: 100,
  startingCoins: 15,
  starPrice: 15,
  starPriceRise: 2,
  blueCoins: 3,
  redCoins: 3,
  dieSides: 6,
  /** Q294: the turn passes on by itself this long after nothing is left to do. Never answers a choice. */
  handoffMs: 5_000,
  maxNameLength: 16,
};

/** Temporary 12-space loop so a turn has somewhere to go. Stage 3 replaces it with the 84-space board. */
export const TEMP_TRACK = {
  spaces: 12,
  blue: [3, 6, 9] as number[],
  red: [1, 5, 10] as number[],
  /** Every space except Start. */
  starSites: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as number[],
  /** The opening star is more than six steps from Start. */
  openingStarSites: [7, 8, 9, 10, 11] as number[],
};

export type MatchPhase = 'lobby' | 'awaitRoll' | 'choice' | 'handoff' | 'scheduledGame' | 'finished';
export type MatchPauseReason = 'host' | 'hostDisconnected' | 'recovered';

export type MatchPlayerCommand =
  | { type: 'roll'; turnId: number }
  | { type: 'answer'; choiceId: string; option: string }
  | { type: 'endTurn'; turnId: number };

export type MatchHostCommand =
  | { type: 'startMatch'; rounds?: number; trio?: boolean }
  | { type: 'pause' }
  /** Also the confirmation that a match recovered after a restart may continue. */
  | { type: 'resume' }
  /** Closes the round without a prize until scheduled games exist. */
  | { type: 'finishRound'; round: number };

export interface MatchPublicState {
  roomCode: string;
  version: number;
  /** Server clock for this snapshot. Compare it with `turn.endsAt`. */
  serverNow: number;
  phase: MatchPhase;
  paused: boolean;
  pauseReason: MatchPauseReason | null;
  hostConnected: boolean;
  players: { id: PlayerId; name: string; connected: boolean; team: number | null }[];
  teams: {
    name: string;
    color: string;
    coins: number;
    stars: number;
    pawns: { id: number; space: number }[];
    /** Members in the order they take turns. */
    controllers: PlayerId[];
  }[];
  /** Teams in turn order. */
  order: number[];
  round: number;
  totalRounds: number;
  star: { space: number; price: number } | null;
  turn: {
    turnId: number;
    team: number;
    pawn: number;
    activePlayerId: PlayerId;
    roll: number | null;
    stepsLeft: number;
    path: number[];
    /** When the turn passes on by itself, once nothing is left to do. */
    endsAt: number | null;
  } | null;
  /** What the room is waiting for. The answer is only accepted from `playerId`. */
  choice: { kind: 'star'; playerId: PlayerId; price: number } | null;
  log: string[];
}

export interface MatchPrivateState {
  playerId: PlayerId;
  name: string;
  team: number | null;
  /** Pawns this player currently decides for. */
  pawns: number[];
  /** Commands the server would accept from this player right now. */
  actions: MatchPlayerCommand['type'][];
  choice: { id: string; kind: 'star'; pawn: number; price: number; options: string[] } | null;
}

export type MatchSnapshot =
  | { kind: 'host'; public: MatchPublicState; host: HostInfo }
  | { kind: 'player'; public: MatchPublicState; me: MatchPrivateState }
  | { kind: 'guest'; public: MatchPublicState };
