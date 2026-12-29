import { CASINO_RULES, creditRoom } from '../../shared/casino';
import { rule } from './errors';

/**
 * Shared team wallets. Every coin moves through `post`, which settles an id at most once and debits and
 * credits together. Ported from docs/round-39/foundation.cjs; the tests compare the two. Functions change
 * the ledger they are given, so call them on a draft of the match state.
 */
export interface Hold {
  team: number;
  seat: number;
  amount: number;
}

export interface LedgerEntry {
  id: string;
  round: number;
  turn: number;
  reason: string;
  /** Paying and receiving team. Null is the bank. */
  from: number | null;
  to: number | null;
  amount: number;
  /** Part of `amount` that is a returned stake or deposit. */
  principal: number;
  stake: number;
  /**
   * New income under Q255, before any award filter. Top Earner and Best Round also leave out casino, credit and
   * ticket reasons (Q365 B): see `awards.ts`.
   */
  fresh: number;
}

export interface Ledger {
  members: number[][];
  cash: number[];
  /** Private reservations. Never publish these or the available balance. */
  holds: Record<string, Hold>;
  /** Whether a team has used the one credit wager of its current debt. */
  creditUsed: boolean[];
  entries: LedgerEntry[];
  round: number;
  turn: number;
}

export const DEBT_FLOOR = CASINO_RULES.debtFloor;

const validAmount = (n: number) => Number.isSafeInteger(n) && n >= 0;

export function openLedger(members: number[][], start: number): Ledger {
  return {
    members,
    cash: members.map(() => start),
    holds: {},
    creditUsed: members.map(() => false),
    entries: [],
    round: 1,
    turn: 0,
  };
}

/** Coins a team has reserved. Only its own players may know. */
export function held(ledger: Ledger, team: number): number {
  return Object.values(ledger.holds).reduce((sum, h) => sum + (h.team === team ? h.amount : 0), 0);
}

/** Coins a team can still commit: its balance less private reservations, never below zero. */
export function available(ledger: Ledger, team: number): number {
  rule(ledger.cash[team] !== undefined, 'unknown_team');
  return Math.max(0, ledger.cash[team] - held(ledger, team));
}

const settled = (ledger: Ledger, id: string) => ledger.entries.some((e) => e.id === id);

/** Sets, edits or (with 0) releases one player's reservation against the shared wallet. */
export function reserve(ledger: Ledger, id: string, team: number, seat: number, amount: number): void {
  rule(ledger.members[team]?.includes(seat), 'not_a_teammate');
  rule(id && validAmount(amount), 'invalid_amount');
  rule(!settled(ledger, id), 'already_settled');
  const old = ledger.holds[id];
  rule(!old || (old.team === team && old.seat === seat), 'not_your_hold');
  rule(amount - (old?.amount ?? 0) <= available(ledger, team), 'cannot_afford');
  if (amount) ledger.holds[id] = { team, seat, amount };
  else delete ledger.holds[id];
}

export interface Posting {
  id: string;
  reason: string;
  from?: number | null;
  to?: number | null;
  amount: number;
  principal?: number;
  stake?: number;
  /** Required when settling a reservation: the seat that made it. */
  seat?: number;
}

export function post(ledger: Ledger, posting: Posting): void {
  const { id, reason, from = null, to = null, amount, principal = 0, stake = 0, seat } = posting;
  rule(id && reason && from !== to, 'invalid_posting');
  rule(validAmount(amount) && validAmount(principal) && principal <= amount && validAmount(stake), 'invalid_amount');
  rule([from, to].every((team) => team === null || ledger.cash[team] !== undefined), 'unknown_team');
  rule(!settled(ledger, id), 'already_settled');
  const hold = ledger.holds[id];
  if (hold) rule(hold.team === from && hold.seat === seat && hold.amount === amount, 'not_your_hold');
  if (reason === 'credit') {
    rule(from === null || to === null, 'invalid_posting');
    const team = (from ?? to)!;
    rule(!ledger.creditUsed[team], 'credit_unavailable');
    rule(stake > 0 && stake <= creditRoom(ledger.cash[team]) && (from === null || amount === stake), 'credit_unavailable');
  }
  if (from !== null) {
    const free = available(ledger, from) + (hold?.amount ?? 0);
    // Only a compulsory Duel loss or casino credit may create or deepen debt.
    const mayOwe =
      (reason === 'duel' || reason === 'credit') &&
      held(ledger, from) === 0 &&
      ledger.cash[from] - amount >= DEBT_FLOOR;
    rule(amount <= free || mayOwe, 'cannot_afford');
    rule(reason !== 'duel' || to !== null, 'invalid_posting');
  }

  delete ledger.holds[id];
  if (reason === 'credit') ledger.creditUsed[(from ?? to)!] = true;
  if (from !== null) ledger.cash[from] -= amount;
  if (to !== null) {
    ledger.cash[to] += amount;
    if (ledger.cash[to] >= 0) ledger.creditUsed[to] = false;
  }
  const fresh = to === null || reason === 'refund' ? 0 : amount - principal;
  ledger.entries.push({ id, round: ledger.round, turn: ledger.turn, reason, from, to, amount, principal, stake, fresh });
}

/** Ends a round. Every reservation must have settled or been released. */
export function closeRound(ledger: Ledger, round: number): void {
  rule(round === ledger.round, 'stale');
  rule(Object.keys(ledger.holds).length === 0, 'holds_open');
  ledger.round++;
}
