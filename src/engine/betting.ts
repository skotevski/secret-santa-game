import { BET_RULES, betsFor, betWon, returnOf, unitFor, type Bet, type MatchPrivateBetting, type MatchPublicBetting, type Outcome } from '../shared/betting';
import type { PlayerId } from '../shared/types';
import { ordinaryPrice } from './casino';
import { rule } from './foundation/errors';
import { available, held, post, reserve } from './foundation/ledger';
import { evidenceOf, quoteFor } from './foundation/odds';
import { contestNow, note, showFirst, teamName, type Betting, type MatchState, type Play } from './play';

/**
 * Spectator bets, around the contest in progress (Stage 5C). `encounters.ts` opens betting once nothing about the contest
 * can change any more, and draws the outcome only after it has closed. Nothing in here takes a random number, so whether
 * and how anybody bets can't change who wins.
 */

/** Names this window. A contest has one at the most. */
const bettingId = (play: Play) => `${play.turn.turnId}/betting/${contestNow(play).id}`;
const slipId = (play: Play, seat: number) => `bet/${contestNow(play).id}/${seat}`;

const teamOfSeat = ({ ledger }: Play, seat: number): number => ledger.members.findIndex((m) => m.includes(seat));

/** Everyone on a team that isn't in the contest, whether or not they have coins. */
const spectators = (play: Play): number[] => {
  const { sides } = contestNow(play);
  return play.ledger.members.flatMap((seats, team) => (sides.some((x) => x.team === team) ? [] : seats));
};

/** Opens betting, unless nobody could make a bet. Returns whether it did. */
export function openBetting(s: MatchState, play: Play): boolean {
  if (!spectators(play).some((seat) => available(play.ledger, teamOfSeat(play, seat)) > 0)) return false;
  const contest = contestNow(play);
  play.betting = {
    quote: quoteFor(contest, contest.skill!, evidenceOf(play.contests, play.results)),
    unit: unitFor(ordinaryPrice(play)),
    slips: [],
    bets: null,
    left: null,
    without: [],
  };
  s.phase = 'betting';
  showFirst(s, play.turn);
  // Everyone gets all of it, however long the screens still need to catch up.
  s.endsAt = (play.turn.readyAt ?? s.now) + BET_RULES.windowMs;
  holdClock(s);
  return true;
}

/** Betting that still takes changes, or null. */
const openNow = (play: Play | null): Betting | null => (play?.betting && !play.betting.bets ? play.betting : null);

/** The players in the contest who are disconnected, and whom the host hasn't gone on without, while that still matters. */
export function missingFromContest(s: MatchState): PlayerId[] {
  const betting = openNow(s.play);
  if (!betting) return [];
  const players = contestNow(s.play!).sides.flatMap((x) => x.players);
  return s.players.filter((p) => !p.connected && players.includes(p.id) && !betting.without.includes(p.id)).map((p) => p.id);
}

/**
 * Q330 A: time to bet stands still while somebody who plays is disconnected. A missing spectator stops nothing. Call
 * this after anything that changes who is here. A pause has its own way of moving deadlines, so this counts from when it
 * began.
 */
export function holdClock(s: MatchState): void {
  const { play } = s;
  const betting = openNow(play);
  if (!play || !betting) return;
  const from = Math.max(s.pausedAt ?? s.now, play.turn.readyAt ?? 0);
  const missing = missingFromContest(s).length > 0;
  if (missing && betting.left === null) {
    betting.left = Math.max(0, s.endsAt! - from);
    s.endsAt = null;
  } else if (!missing && betting.left !== null) {
    s.endsAt = from + betting.left;
    betting.left = null;
  }
}

/**
 * The host goes on without these missing players, and returns who that is. Somebody the host didn't name, or who drops
 * out later, is still waited for. Every bet and the rates stay as they are.
 */
export function playWithout(s: MatchState, play: Play | null, id: string, playerIds: PlayerId[]): PlayerId[] {
  const betting = openNow(play);
  rule(play && betting && id === bettingId(play) && Array.isArray(playerIds), 'stale');
  const names = missingFromContest(s).filter((x) => playerIds.includes(x));
  rule(names.length, 'player_is_back');
  betting.without.push(...names);
  holdClock(s);
  return names;
}

/** Back in time to play, so dropping out again is a new matter for the host. */
export function backInContest(play: Play | null, playerId: PlayerId): void {
  const betting = openNow(play);
  if (betting) betting.without = betting.without.filter((id) => id !== playerId);
}

const optionsFor = (play: Play, seat: number): number[] => {
  const own = play.betting!.slips.find((x) => x.seat === seat)?.amount ?? 0;
  return betsFor(play.betting!.unit, available(play.ledger, teamOfSeat(play, seat)) + own);
};

/**
 * What every change to a bet has to meet, in the order the server hears them. The clock may not have looked yet, and a bet
 * doesn't make it look, so both deadlines are checked here.
 */
function requireBettor(s: MatchState, play: Play, seat: number, id: unknown): Betting {
  const betting = openNow(play);
  rule(betting && id === bettingId(play) && s.now < (s.endsAt ?? Infinity), 'betting_closed');
  rule(spectators(play).includes(seat), 'not_a_bettor');
  rule(s.now >= (play.turn.readyAt ?? 0), 'still_moving');
  rule(betting.left === null, 'betting_held');
  return betting;
}

/** Places a bet or replaces the player's own. Everything is checked first, so a refused change leaves the old one as it was. */
export function placeBet(s: MatchState, play: Play, seat: number, id: string, outcome: Outcome, amount: number): void {
  const betting = requireBettor(s, play, seat, id);
  rule(outcome === 0 || outcome === 1, 'invalid_bet');
  rule(Number.isSafeInteger(amount) && amount > 0, 'invalid_bet');
  const team = teamOfSeat(play, seat);
  const old = betting.slips.find((x) => x.seat === seat);
  rule(amount <= available(play.ledger, team) + (old?.amount ?? 0), 'bet_too_high');
  rule(optionsFor(play, seat).includes(amount), 'invalid_bet');
  reserve(play.ledger, slipId(play, seat), team, seat, amount);
  if (old) Object.assign(old, { outcome, amount });
  else betting.slips.push({ seat, outcome, amount });
}

export function cancelBet(s: MatchState, play: Play, seat: number, id: string): void {
  const betting = requireBettor(s, play, seat, id);
  rule(betting.slips.some((x) => x.seat === seat), 'no_bet');
  reserve(play.ledger, slipId(play, seat), teamOfSeat(play, seat), seat, 0);
  betting.slips = betting.slips.filter((x) => x.seat !== seat);
}

/** Time is up. Every bet becomes final at once, in seat order so that nothing shows who was first. Returns whether there are any to show. */
export function closeBetting(s: MatchState, play: Play): boolean {
  const betting = play.betting!;
  const { quote, slips } = betting;
  betting.bets = [...slips]
    .sort((a, b) => a.seat - b.seat)
    .map(({ seat, outcome, amount }): Bet => ({ playerId: play.seats[seat - 1], team: teamOfSeat(play, seat), outcome, amount, gross: returnOf(quote, outcome, amount) }));
  betting.slips = [];
  if (!betting.bets.length) return false;
  play.turn.events.push({ type: 'bets', contest: structuredClone(contestNow(play)), bets: structuredClone(betting.bets) });
  // The outcome is drawn only once everyone has seen the bets, so no message can hold both before then.
  showFirst(s, play.turn);
  s.endsAt = play.turn.readyAt ?? s.now;
  return true;
}

/** Pays the bets once the outcome is known, before the contest itself pays anything. That way no coins are still reserved when a debt is worked out. */
export function settleBets(s: MatchState, play: Play): void {
  const { betting, ledger, turn } = play;
  play.betting = null;
  if (!betting?.bets?.length) return;
  const { bets } = betting;
  const contest = contestNow(play);
  const totals = new Map<number, number>();
  for (const bet of bets) {
    const { playerId, team, amount, gross } = bet;
    const seat = play.seats.indexOf(playerId) + 1;
    const id = slipId(play, seat);
    const won = betWon(bet, contest);
    post(ledger, { id, reason: 'bet', from: team, amount, stake: amount, seat });
    // Q255: the stake that comes back is no income.
    if (won) post(ledger, { id: `${id}/win`, reason: 'payout', to: team, amount: gross, principal: amount });
    totals.set(team, (totals.get(team) ?? 0) + (won ? gross : 0) - amount);
  }
  const changes = [...totals].map(([team, coins]) => ({ team, coins }));
  turn.events.push({ type: 'betsSettled', contest: structuredClone(contest), bets, changes });
  for (const { team, coins } of changes) note(s, `${teamName(s, team)} ${coins > 0 ? `won ${coins} coins` : coins < 0 ? `lost ${-coins} coins` : 'broke even'} on bets`);
}

export function publicBetting(play: Play): MatchPublicBetting | null {
  if (!play.betting) return null;
  const { quote, bets, left } = play.betting;
  return structuredClone({ id: bettingId(play), contest: contestNow(play), quote, bettors: spectators(play).map((seat) => play.seats[seat - 1]), left, bets });
}

/** For the player on this seat only. What a teammate chose is left out: only the coins that are left show (Q382 A). */
export function privateBetting(play: Play, seat: number): MatchPrivateBetting | null {
  const betting = openNow(play);
  if (!betting || !spectators(play).includes(seat)) return null;
  const { quote, slips } = betting;
  const team = teamOfSeat(play, seat);
  const own = slips.find((x) => x.seat === seat);
  return {
    id: bettingId(play),
    free: available(play.ledger, team),
    reserved: held(play.ledger, team),
    mine: own ? { outcome: own.outcome, amount: own.amount, gross: returnOf(quote, own.outcome, own.amount) } : null,
    options: optionsFor(play, seat).map((amount) => ({ amount, returns: [returnOf(quote, 0, amount), returnOf(quote, 1, amount)] })),
  };
}
