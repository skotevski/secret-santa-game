import { BET_RULES, LUCK, type Quote, type Skill } from '../../shared/betting';
import type { Contest } from '../../shared/encounters';
import type { PlayerId } from '../../shared/types';

/**
 * Q366 B: payout rates from difficulty and a small adjustment for earlier public results of this match. Ported from
 * `Form` and `offers` in docs/round-39/trial.cjs with the `light` settings of seventh.cjs; the tests compare them.
 *
 * It takes completed results and nothing else, so it can't use hidden skill, what comes next, or what anybody bets.
 */
export const ODDS = {
  /** How far results may move the odds. The study called 0.2 light. */
  strength: 0.2,
  /** A result shared with teammates counts for a third. */
  shared: 1 / 3,
  /** Results in the skill that a player needs, counted like that, before anything about them counts. */
  minimum: 2,
  /** Results that everyone is taken to have had already, all exactly as expected. */
  prior: 8,
  overall: 1.5,
  inSkill: 2,
};

/** Q366: where the odds start. Trial values until the real games are measured. */
export const DIFFICULTY = { duel: 0.5, solo: 0.6, hardSolo: 0.35 };
export const difficultyOf = ({ type, hard }: Pick<Contest, 'type' | 'hard'>): number => (type !== 'solo' ? DIFFICULTY.duel : hard ? DIFFICULTY.hardSolo : DIFFICULTY.solo);

/** A finished round game with a winner, as everyone saw it. `won` has the places of all winning sides. */
export interface GameResult {
  round: number;
  skill: Skill;
  sides: PlayerId[][];
  won: number[];
}

/** How one side did in one finished game. Everyone on it gets the same. */
interface Evidence {
  round: number;
  players: PlayerId[];
  skill: Skill;
  /** Its share of the win, less how often anyone would have won. */
  score: number;
  shared: boolean;
}

/** Everything that has been decided in public, oldest first. A round's contests come before its game. */
export function evidenceOf(contests: readonly Contest[], games: readonly GameResult[]): Evidence[] {
  const fromContests = contests.flatMap(({ round, sides, skill, won, ...contest }): Evidence[] => {
    if (won === null || skill === null) return [];
    const chance = difficultyOf(contest);
    return sides.map(({ players }, i) => ({ round, players, skill, score: Number(won === (i === 0)) - (i ? 1 - chance : chance), shared: players.length > 1 }));
  });
  const fromGames = games.flatMap(({ round, skill, sides, won }) => {
    // One side with teammates makes it a shared game for everyone in it.
    const shared = sides.some((s) => s.length > 1);
    // Q402 A: sides that tie share one win, so a game that often ends in a tie doesn't make everyone look strong.
    return sides.map((players, i): Evidence => ({ round: round + 0.5, players, skill, score: (won.includes(i) ? 1 / won.length : 0) - 1 / sides.length, shared }));
  });
  return [...fromContests, ...fromGames].sort((a, b) => a.round - b.round);
}

/** How strong a player looks in this skill. Everyone is 1 until there is enough to go by. */
export function ratingOf(evidence: readonly Evidence[], player: PlayerId, skill: Skill): number {
  const all = { n: 0, total: 0 };
  const same = { n: 0, total: 0 };
  for (const e of evidence) {
    if (e.skill === LUCK || !e.players.includes(player)) continue;
    const weight = e.shared ? ODDS.shared : 1;
    for (const sum of e.skill === skill ? [all, same] : [all]) {
      sum.n += weight;
      sum.total += e.score * weight;
    }
  }
  // Six thirds have to make two.
  if (skill === LUCK || same.n + 1e-10 < ODDS.minimum) return 1;
  const form = ({ n, total }: typeof all) => total / (n + ODDS.prior);
  return Math.exp(ODDS.strength * (ODDS.overall * form(all) + ODDS.inSkill * form(same)));
}

/** The rates for a contest that is about to be played. */
export function quoteFor(contest: Pick<Contest, 'type' | 'hard' | 'sides'>, skill: Skill, evidence: readonly Evidence[]): Quote {
  const start = difficultyOf(contest);
  const strength = (side: number) => {
    const players = contest.sides[side]?.players;
    // Nobody plays against a Solo challenge.
    return players ? players.reduce((sum, id) => sum + ratingOf(evidence, id, skill), 0) / players.length : 1;
  };
  const [first, second] = [strength(0) * start, strength(1) * (1 - start)];
  const chance = first / (first + second);
  return { chance, rates: [Math.min(BET_RULES.mostTimes, 1 / chance), Math.min(BET_RULES.mostTimes, 1 / (1 - chance))], moved: Math.abs(chance - start) > 1e-9 };
}
