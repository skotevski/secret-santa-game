import type { Contest } from '../../shared/encounters';
import type { Ledger } from './ledger';

/** What each team did for the four awards about money, worked out from the ledger alone. */
export interface MoneyAwards {
  /** Coins staked at the casino, credit included. */
  highRoller: number[];
  /** Profit less losses on those stakes. Can be negative. */
  casinoAce: number[];
  /** New income of the whole match (Q255), without anything from the casino (Q365 B). */
  topEarner: number[];
  /** The most of that income in one round. */
  bestRound: number[];
}

/** Q365 B: these change the wallet and nothing else. */
const NOT_EARNED = ['casino', 'credit', 'ticket'];

/**
 * Ported from `categories` and `awardEarnings` in docs/round-39/competition.cjs, with Q365 B. The tests compare the
 * two. The ceremony itself, with its ties and prizes, belongs to a later stage.
 *
 * A free ticket has no stake of the team's own, so it counts for none of these. Refunds and star wagers don't either.
 */
export function moneyAwards({ entries, cash }: Pick<Ledger, 'entries' | 'cash'>): MoneyAwards {
  const none = () => cash.map(() => 0);
  const [highRoller, casinoAce, topEarner, bestRound] = [none(), none(), none(), none()];
  const thisRound = none();
  let round = 0;
  for (const e of entries) {
    if (e.reason === 'casino' || e.reason === 'credit') {
      const team = (e.from ?? e.to)!;
      highRoller[team] += e.stake;
      casinoAce[team] += e.from === null ? e.amount - e.principal : -e.amount;
    }
    if (e.round !== round) {
      round = e.round;
      thisRound.fill(0);
    }
    if (!e.fresh || NOT_EARNED.includes(e.reason)) continue;
    const team = e.to!;
    topEarner[team] += e.fresh;
    thisRound[team] += e.fresh;
    bestRound[team] = Math.max(bestRound[team], thisRound[team]);
  }
  return { highRoller, casinoAce, topEarner, bestRound };
}

/** Duels won by each team, for Duelist. Star Challenges count and Solo challenges don't (docs/round-39/STAGE-5.md). */
export function duelsWon(contests: readonly Contest[], teams: number): number[] {
  const wins = Array.from({ length: teams }, () => 0);
  for (const { won, sides } of contests) if (won !== null && sides.length === 2) wins[sides[won ? 0 : 1].team]++;
  return wins;
}
