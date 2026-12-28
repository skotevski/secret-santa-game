import { CASINO_GAMES, CASINO_POOL, CREDIT_RISKS, type CasinoGame, type CreditPays } from '../shared/casino';

/**
 * TEMPORARY. Makes up the results of casino games, because none of them can be played yet. The rules in `casino.ts`
 * only hear what a wager came to, so the real games replace this file and nothing else.
 *
 * The chances and payouts are the approved trial models of the Round 38 board, checked against it by the tests.
 * The star vaults are not in here: picking one is the whole game, so that part is already real.
 */

/** How often the stake simply comes back. */
const TIES: Partial<Record<CasinoGame, number>> = { blackjack: 0.1 };
/** The share of every stake the house keeps on average. */
const HOUSE_EDGE = 0.02;
/** Two games for each way of betting on credit. */
const CREDIT_GAMES: Record<CreditPays, [CasinoGame, CasinoGame]> = {
  1: ['blackjack', 'higherLower'],
  2: ['roulette', 'pendulum'],
  4: ['vault', 'luckyNumber'],
};
/** The study's stand-in for a free ticket: an even chance to double the stake. */
const TICKET_WINS = 0.5;

/** All of these take numbers in [0, 1) that the match has already drawn and saved. */
export const drawGame = (at: number): CasinoGame => CASINO_POOL[Math.floor(at * CASINO_POOL.length)];

/** Coins won or lost on one ordinary wager. */
export function playGame(game: CasinoGame, stake: number, at: number): number {
  const { pays } = CASINO_GAMES[game];
  const push = TIES[game] ?? 0;
  const win = (1 - push - HOUSE_EDGE) / (pays + 1);
  if (at < win) return stake * pays;
  return at < win + push ? 0 : -stake;
}

export const drawCreditGame = (pays: CreditPays, at: number): CasinoGame => CREDIT_GAMES[pays][Math.floor(at * 2)];
export const playCredit = (pays: CreditPays, stake: number, at: number): number => (at < 1 / (pays + 1) ? stake * pays : -stake);
export const isCreditRisk = (pays: number): pays is CreditPays => CREDIT_RISKS.some((r) => r.pays === pays);

/** Coins won with a free ticket. Losing costs nothing. */
export const playTicket = (stake: number, at: number): number => (at < TICKET_WINS ? stake : 0);
