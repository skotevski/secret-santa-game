import { gameStream, pick, pickRepresentative, shuffle, type Attendance, type GameSlot } from './foundation/games';
import type { StreamState } from './foundation/streams';
import { SKILLS, type Skill } from '../shared/betting';

/**
 * TEMPORARY. Makes up the result of a scheduled game so the match economy can be felt before any minigame
 * exists. Every side has the same chance. Stage 6 replaces this with real contests, and only this file knows
 * how a result is made up: the rules in `foundation/games.ts` just receive who played and who won.
 */
export interface SimulatedResult {
  seats: number[];
  winners: number[];
  /** Everyone who played, by side, and the place of the side that won. */
  sides: number[][];
  won: number;
  skill: Skill;
}

/** Formats by slot in the all-player pool, as in the studies: 6 team, 6 individual, 4 two-sided, 2 one against the rest. */
type Format = 'team' | 'individual' | 'alliance' | 'asymmetric';
const formatOf = (slot: number): Format => (slot < 6 ? 'team' : slot < 12 ? 'individual' : slot < 16 ? 'alliance' : 'asymmetric');
/** The other half of the selected-player pool is for team nominations. Nobody nominates yet, so it picks at random. */
const PICKED_FOR_THEM = 6;

export function simulateGame(
  { everyone, slot }: GameSlot,
  { round, members, attendance, seed, streams }: { round: number; members: number[][]; attendance: Attendance[]; seed: number; streams: StreamState },
): SimulatedResult {
  const draw = (index: number) => gameStream(streams, seed, members, index);
  const [select, outcome, nominate, split] = [1, 2, 3, 4].map(draw);
  const seats = everyone
    ? members.flat().sort((a, b) => a - b)
    : members.map((team) => (slot < PICKED_FOR_THEM ? pickRepresentative(team, attendance, round, select) : pick(team, () => 1, nominate)));
  const mixed = shuffle(seats, split);
  const format = everyone ? formatOf(slot) : 'individual';
  const cut = format === 'asymmetric' ? 1 : Math.floor(seats.length / 2);
  const sides = format === 'team' ? members : format === 'individual' ? seats.map((s) => [s]) : [mixed.slice(0, cut), mixed.slice(cut)];
  const winners = pick(sides, () => 1, outcome);
  return { seats, winners: [...winners], sides: sides.map((side) => [...side]), won: sides.indexOf(winners), skill: (slot + (everyone ? 0 : 3)) % SKILLS.length };
}
