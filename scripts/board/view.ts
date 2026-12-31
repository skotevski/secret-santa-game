import { createHash } from 'node:crypto';
import type { MatchPrivateState, MatchPublicState } from '../../src/shared/match';
import type { View } from './outlook';

/** This seat's own random numbers. They come from its seed and what they are for, so they never touch the ones that the match draws. */
export const seatChance = (seed: string, n: number) => (label: string): number => createHash('sha256').update(`board/${seed}/${n}/${label}`).digest().readUInt32BE(0) / 0x100000000;

/**
 * What a computer player may go by, out of a message to its own phone. Everything that only a test is told is left out, so
 * no decision can depend on it.
 */
export function viewOf(s: MatchPublicState, me: MatchPrivateState, now: number, done: ReadonlySet<string>, chance: (label: string) => number): View {
  const { playtest, scenario: _scenario, log: _log, ...seen } = s;
  const computers = new Set(playtest?.computers ?? []);
  // Where the star goes next, if this team's own Star Compass told it.
  const star = seen.star && { ...seen.star, next: seen.star.next ?? me.secrets.nextStar };
  return { s: { ...seen, star }, me, now, done, chance, people: new Set(s.players.map((p) => p.id).filter((id) => !computers.has(id))) };
}
