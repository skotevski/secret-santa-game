/** What the casino offers and costs. The TV, the phones and the rules all work it out here, so they always agree. */

/** The games of an ordinary visit, one of which is drawn once the team is committed (docs/handoff.md). */
export const CASINO_POOL = ['blackjack', 'roulette', 'higherLower', 'vault', 'pendulum'] as const;
/** Lucky Number only belongs to the study's long shot on credit. */
export type CasinoGame = (typeof CASINO_POOL)[number] | 'luckyNumber';

/**
 * `pays` is the profit per coin staked. `wins` is roughly how often, in percent, on an ordinary visit. Both are trial
 * values that hold until the games can be played (`simulatedCasino.ts`).
 */
export const CASINO_GAMES: Record<CasinoGame, { name: string; pays: number; wins: number }> = {
  blackjack: { name: 'Blackjack', pays: 1, wins: 44 },
  roulette: { name: 'Roulette', pays: 2, wins: 33 },
  higherLower: { name: 'Higher or Lower', pays: 1, wins: 49 },
  vault: { name: 'The Vault', pays: 4, wins: 20 },
  pendulum: { name: 'The Pendulum', pays: 2, wins: 33 },
  luckyNumber: { name: 'Lucky Number', pays: 4, wins: 20 },
};

export const CASINO_RULES = {
  /** Coin wagers in one visit, all on the same game. The first is compulsory. */
  wagers: 3,
  /** The most that can be staked on credit, however much room there is above the floor. */
  creditStake: 5,
  /** No wager and no Duel can take a team below this. */
  debtFloor: -10,
  /** The smallest loss that a Safety Net gives anything back for. */
  netLoss: 2,
};

/**
 * How much risk a team takes on credit, chosen before the game is drawn. `pays` is the profit per coin staked, and
 * a win comes up once in `pays + 1` times, so none of them favours anyone.
 */
export const CREDIT_RISKS = [
  { pays: 1, name: 'Even', odds: '1 in 2' },
  { pays: 2, name: 'Bold', odds: '1 in 3' },
  { pays: 4, name: 'Long shot', odds: '1 in 5' },
] as const;
export type CreditPays = (typeof CREDIT_RISKS)[number]['pays'];

/** Small, medium and large stakes, from the ordinary price of a star. Never use a temporary price here. */
export function stakeLadder(starPrice: number): [small: number, medium: number, large: number] {
  const tier = Math.max(0, Math.floor((starPrice - 15) / 10));
  return [5 + Math.round((10 * tier) / 3), 10 + 5 * tier, 15 + 10 * tier];
}

/** Every stake a team can choose, smallest first. The last one is always everything it has. */
export function stakesFor(starPrice: number, coins: number): number[] {
  if (coins <= 0) return [];
  return [...stakeLadder(starPrice).filter((stake) => stake < coins), coins];
}

/** What a Safety Net gives back of a lost stake: half, rounded down. Nothing for a single coin. */
export const netReturns = (stake: number): number => (stake >= CASINO_RULES.netLoss ? Math.floor(stake / 2) : 0);

/** The most a team can stake on credit, or 0 if it has no debt or no room left above the floor. */
export const creditRoom = (coins: number): number => (coins < 0 ? Math.max(0, Math.min(CASINO_RULES.creditStake, coins - CASINO_RULES.debtFloor)) : 0);

/** What going in would cost at the least. `credit` is the one wager a team in debt may make. */
export interface CasinoDoor {
  credit: boolean;
  /** The smallest wager it would have to make. */
  least: number;
  /** The largest one on credit. */
  most: number;
}

/** Whether a team can go in, and on what terms. Null means it has nothing to bet with and walks past (docs/handoff.md). */
export function casinoDoor(starPrice: number, coins: number, creditUsed: boolean): CasinoDoor | null {
  if (coins > 0) return { credit: false, least: stakesFor(starPrice, coins)[0], most: coins };
  const most = creditUsed ? 0 : creditRoom(coins);
  return most ? { credit: true, least: 1, most } : null;
}

/** How often a visit by a team with a star brings an invitation to bet it. It rises over the last six rounds. */
export function invitationRate(round: number, rounds: number): number {
  const left = rounds - round;
  return left >= 0 && left < 6 ? [0.18, 0.15, 0.12][Math.floor(left / 2)] : 0.1;
}
