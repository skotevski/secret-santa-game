import type { Skill } from './betting';
import type { PlayerId } from './types';

/** Duels and Solo challenges: what they are worth, and what everyone may know about one. */

/** Approved trial values from docs/round-39 and docs/handoff.md. */
export const DUEL_RULES = {
  /** Rivals to choose from. */
  shortlist: 3,
  /** A team with fewer coins than this can't be challenged, unless it leads. */
  safeCoins: 5,
  /** What a Duel is for when one side has less than that, as far as the debt floor allows. */
  poorStake: 5,
  /** The most steps that a dice stake takes from a roll. At least one always stays. */
  diceSteps: 3,
};

export const SOLO_RULES = {
  coins: 10,
  steps: 3,
  /** What losing the hard version costs. A team has to have it before the version is offered. */
  hardLoss: 5,
};

/** TEMPORARY, from the Round 39 study: how often a made-up contest is won, in percent. Real games replace it. */
export const CONTEST_CHANCE = { duel: 50, solo: 60, hardSolo: 35 };

export type StakeKind = 'coins' | 'item' | 'star' | 'swap' | 'lever' | 'dice' | 'ticket';
/** `amount` is in coins, and 0 for every other kind. */
export interface Stake {
  kind: StakeKind;
  amount: number;
}

/** `amount` counts coins, items or steps. */
export interface SoloPrize {
  kind: 'coins' | 'item' | 'steps';
  amount: number;
}

/** The people who play for a team. The first of them speaks for it (Q378 A). */
export interface Side {
  team: number;
  players: PlayerId[];
}

/**
 * One Duel, Star Challenge or Solo challenge. All of it is public. The match keeps every one, in order, so that a
 * later stage can count wins and look back at how people did. The side that started it comes first, and a Solo
 * challenge has no other.
 */
export interface Contest {
  /** Counts contests of the match from 1, and never changes. */
  id: number;
  type: 'duel' | 'starChallenge' | 'solo';
  turn: number;
  round: number;
  /** `team` is two against two. */
  format: 'individual' | 'team';
  sides: Side[];
  /** The hard version of a Solo challenge. */
  hard: boolean;
  /** What it tests, once nothing else about it can change. Temporary labels until Stage 6 (Q381 A). */
  skill: Skill | null;
  /** What a Duel is for, once that is chosen. After a raise, the raised amount. */
  stake: Stake | null;
  /** The one proposal to raise. `accepted` is null until the other side has answered. */
  raise: { team: number; from: number; to: number; accepted: boolean | null } | null;
  /** What a Solo challenge pays. */
  prize: SoloPrize | null;
  /** Whether the first side won. Null until it has been played. */
  won: boolean | null;
  /** The result was made up because there is no game yet. */
  simulated: boolean;
  /**
   * How it was settled: `paid` as staked, `insured` when the loser kept the star and the bank paid, `left` when the
   * winner didn't want the prize, or `nothing` for a Solo challenge that was lost without a penalty.
   */
  settled: 'paid' | 'insured' | 'left' | 'nothing' | null;
}

/** Decisions in a Duel or Solo challenge, as everyone may see them. */
export type EncounterDecision =
  /** Pick one of these, or let a spin decide between them. */
  | { kind: 'rival'; contest: Contest; rivals: Side[] }
  | { kind: 'stake'; contest: Contest; stakes: Stake[] }
  /** Propose more coins, up to `most`, or play for what there is. */
  | { kind: 'raise'; contest: Contest; most: number }
  /** Agree to the raise in `contest`, or keep the original stake. */
  | { kind: 'reply'; contest: Contest }
  /** Standard, or hard for twice the prize? */
  | { kind: 'solo'; contest: Contest }
  /** Swap these two pawns, or stay? */
  | { kind: 'places'; contest: Contest; pawns: [number, number] }
  /** Pull an open lever from afar, or leave them. */
  | { kind: 'remote'; contest: Contest }
  /** An item was won and both bags are full. Which item it is stays private. */
  | { kind: 'room'; contest: Contest };

export type EncounterStep = EncounterDecision['kind'];
const STEPS: string[] = ['rival', 'stake', 'raise', 'reply', 'solo', 'places', 'remote', 'room'] satisfies EncounterStep[];
export const isEncounterStep = (kind: string): kind is EncounterStep => STEPS.includes(kind);
