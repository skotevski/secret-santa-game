import { SKILLS, type Skill } from '../shared/betting';
import { SURVIVAL_CHANCE } from '../shared/boss';
import { CONTEST_CHANCE, type Contest } from '../shared/encounters';
import { ITEM, type ItemId } from '../shared/items';
import { stream, type StreamState } from './foundation/streams';

/**
 * TEMPORARY. Makes up the outcome of every contest, because none of them has a game yet. The rules only hear who won,
 * so the real contests replace this file and nothing else.
 *
 * These chances come from the Round 39 study and are not rules of the game. They treat everyone as equally good: no
 * player, team or stake changes them.
 */
const ATTACKER_WINS: Record<ItemId, number> = {
  /** The middle of the 15-20% the Heist defence should be aimed at, which nobody has measured. */
  [ITEM.heist]: 1 - 0.175,
  [ITEM.starChallenge]: 0.5,
};

/** The study gave each kind of contest a place of its own in the row of skills, which moves on every turn (Q381 A). */
const FIRST_SKILL: Record<Contest['type'], number> = { starChallenge: 1, duel: 2, solo: 3 };
export const simulatedSkill = (type: Contest['type'], turn: number): Skill => (turn + FIRST_SKILL[type]) % SKILLS.length;

/** Whether the team that used the item wins. */
export function simulateContest(item: ItemId, seed: number, streams: StreamState): boolean {
  const draw = stream(streams, 'itemContests', seed * 2687 + 217)();
  // The study asked whether the Heist's defender succeeds, and whether the challenger wins.
  return item === ITEM.heist ? draw >= 1 - ATTACKER_WINS[item] : draw < ATTACKER_WINS[item];
}

/** Whether the side that landed on the Duel space wins. */
export const simulateDuel = (seed: number, streams: StreamState): boolean => stream(streams, 'duelContests', seed * 6151 + 443)() < CONTEST_CHANCE.duel / 100;

/** Whether a Solo challenge succeeds. */
export const simulateSolo = (hard: boolean, seed: number, streams: StreamState): boolean =>
  stream(streams, 'soloContests', seed * 5281 + 1091)() < (hard ? CONTEST_CHANCE.hardSolo : CONTEST_CHANCE.solo) / 100;

/** Q383 A: whether each team gets through Survival, one after the other and each by itself. To be looked at again once there is a real one. */
export function simulateSurvival(teams: number, seed: number, streams: StreamState): boolean[] {
  const draw = stream(streams, 'survival', seed * 3917 + 2411);
  return Array.from({ length: teams }, () => draw() < SURVIVAL_CHANCE / 100);
}
