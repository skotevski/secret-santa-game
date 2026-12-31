import { rule } from './errors';
import { post, type Ledger } from './ledger';
import { stream, type StreamState } from './streams';

/**
 * Scheduled games: who plays each round and what a win pays. Ported from docs/round-39/competition.cjs; the
 * tests compare the two. Who wins is not decided here. That comes from a real minigame (`../minigames.ts`), or is made up
 * in `../simulatedGames.ts` where no real one fits.
 */
export interface GameSlot {
  /** Everyone plays (60% of rounds, and always the last), or one player per team does. */
  everyone: boolean;
  /** Place in the pool of distinct games, so repeats stay as far apart as possible. */
  slot: number;
}

/** How often each seat has played, and in which round last. Indexed by seat - 1. */
export interface Attendance {
  games: number;
  last: number;
}

export const GAME_PRIZE = 4;
/** The last game pays half as much again (Q299 trial). */
export const FINALE_PRIZE = 6;
const ALL_PLAYER_SHARE = 0.6;
const POOLS = { selected: 12, everyone: 18 };
/** After missing this many games in a row, the longest wait goes first (Q300). */
const MISSED_BEFORE_PRIORITY = 2;

/** The study's mixing of seed, roster and stream number, so related seeds don't give related games. */
export function gameStream(streams: StreamState, seed: number, members: readonly number[][], index: number): () => number {
  const layout = 2 * members.flat().length + Number(members.some((m) => m.length === 3));
  let x = (seed * 997 + layout * 31 + 17 + index) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return stream(streams, `scheduled/${index}`, (x ^ (x >>> 16)) >>> 0);
}

export function shuffle<T>(values: readonly T[], draw: () => number): T[] {
  const list = [...values];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(draw() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function pick<T>(values: readonly T[], weight: (value: T) => number, draw: () => number): T {
  const weights = values.map(weight);
  let target = draw() * weights.reduce((a, b) => a + b, 0);
  return values.find((_, i) => (target -= weights[i]) < 0) ?? values.at(-1)!;
}

/** How many of these rounds are for everyone. */
export const everyoneRounds = (rounds: number): number => Math.max(1, Math.round(rounds * ALL_PLAYER_SHARE));

/** Decides at the start which rounds are for everyone. The last always is. */
export function planGames(rounds: number, draw: () => number): GameSlot[] {
  const pool = (n: number) => shuffle(Array.from({ length: n }, (_, i) => i), draw);
  const selected = pool(POOLS.selected);
  const everyone = pool(POOLS.everyone);
  const count = everyoneRounds(rounds);
  const all = [...shuffle(Array.from({ length: rounds - 1 }, (_, i) => i < count - 1), draw), true];
  const used = { selected: 0, everyone: 0 };
  return all.map((forAll) =>
    forAll
      ? { everyone: true, slot: everyone[used.everyone++ % everyone.length] }
      : { everyone: false, slot: selected[used.selected++ % selected.length] },
  );
}

/** Picks one seat per team, favouring people who have played less or waited longer. */
export function pickRepresentative(team: readonly number[], attendance: readonly Attendance[], round: number, draw: () => number): number {
  const of = (seat: number) => attendance[seat - 1];
  const oldest = Math.min(...team.map((seat) => of(seat).last));
  if (round - oldest > MISSED_BEFORE_PRIORITY) return pick(team.filter((seat) => of(seat).last === oldest), () => 1, draw);
  const most = Math.max(...team.map((seat) => of(seat).games));
  return pick(team, (seat) => 1 + most - of(seat).games + round - 1 - of(seat).last, draw);
}

/**
 * Pays each winning team one prize, however many of its players won, and counts the game for everyone in `seats`.
 * Returns the teams that were paid. No winner has to be said outright: an empty list is a mistake (Q400 A).
 */
export function settleGame(
  ledger: Ledger,
  attendance: Attendance[],
  { round, finale, seats, winners }: { round: number; finale: boolean; seats: number[]; winners: number[] | 'none' },
): { teams: number[]; coins: number } {
  rule(round === ledger.round, 'stale');
  rule(winners === 'none' || (winners.length > 0 && winners.every((seat) => seats.includes(seat))), 'invalid_winners');
  const teams = winners === 'none' ? [] : [...new Set(winners.map((seat) => ledger.members.findIndex((m) => m.includes(seat))))];
  const coins = winners === 'none' ? 0 : finale ? FINALE_PRIZE : GAME_PRIZE;
  for (const to of teams) post(ledger, { id: `scheduled/${round}/${to}`, reason: 'game', to, amount: coins });
  for (const seat of seats) {
    attendance[seat - 1].games++;
    attendance[seat - 1].last = round;
  }
  return { teams, coins };
}
