import { AUCTION_RULES, PENALTIES, type MatchPrivateAuction, type MatchPublicAuction, type Penalty, type Toss } from '../shared/boss';
import type { PlayerId } from '../shared/types';
import { loseItem, takeCoins } from './boss';
import { rule } from './foundation/errors';
import { uniform } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { nextMove } from './foundation/schedule';
import { stream } from './foundation/streams';
import { holdWindow, note, showFirst, teamName, teamOfPawn, type MatchState, type Play } from './play';
import { drainOf, moveStars, nextDice, stepsFor } from './powers';
import { mayChangeRoll, shopAhead } from './worth';

/**
 * The Boss Auction. Every team has one secret bid, and nothing that anybody outside the team can see may show that one
 * was made: not the wallets, the public version, the clock or who hears a message (see `isPrivate` in `match.ts`). It
 * always runs its full time, because ending early would give something away too.
 */

const auctionDraw = (s: MatchState) => stream(s.streams, 'auction', s.seed * 5413 + 3331);

const auctionId = (play: Play) => `${play.turn.turnId}/auction`;
const teamOfSeat = ({ ledger }: Play, seat: number): number => ledger.members.findIndex((m) => m.includes(seat));
const membersOf = (play: Play, team: number): PlayerId[] => play.ledger.members[team].map((seat) => play.seats[seat - 1]);

/** Picks from a table of shares in percent. */
export function byShare<T extends string>(table: Readonly<Record<T, { share: number }>>, draw: () => number, names = Object.keys(table) as T[]): T {
  let left = draw() * names.reduce((sum, name) => sum + table[name].share, 0);
  return names.find((name) => (left -= table[name].share) < 0) ?? names.at(-1)!;
}

export function openAuction(s: MatchState, play: Play): void {
  play.turn.events.push({ type: 'auction' });
  play.auction = { bids: play.stars.map(() => null), penalty: byShare(PENALTIES, auctionDraw(s)), left: null, without: [] };
  s.phase = 'auction';
  showFirst(s, play.turn);
  s.endsAt = (play.turn.readyAt ?? s.now) + AUCTION_RULES.windowMs;
  holdAuction(s);
}

/** Q388 A: the players of every team that has nobody here, and that the host hasn't gone on without. */
export function missingFromAuction(s: MatchState): PlayerId[] {
  const { play } = s;
  if (!play?.auction) return [];
  const { without } = play.auction;
  const here = (id: PlayerId) => s.players.some((p) => p.id === id && p.connected);
  return play.stars.flatMap((_, team) => {
    const members = membersOf(play, team);
    return members.some(here) ? [] : members.filter((id) => !without.includes(id));
  });
}

export function holdAuction(s: MatchState): void {
  if (s.play?.auction) holdWindow(s, s.play.auction, missingFromAuction(s).length > 0);
}

/** The host goes on without these missing players, and returns who that is. Their teams' last bids stand. */
export function bidWithout(s: MatchState, play: Play | null, id: string, playerIds: PlayerId[]): PlayerId[] {
  rule(play?.auction && id === auctionId(play) && Array.isArray(playerIds), 'stale');
  const names = missingFromAuction(s).filter((x) => playerIds.includes(x));
  rule(names.length, 'player_is_back');
  play.auction.without.push(...names);
  holdAuction(s);
  return names;
}

export function backInAuction(play: Play | null, playerId: PlayerId): void {
  if (play?.auction) play.auction.without = play.auction.without.filter((id) => id !== playerId);
}

/** Sets the team's bid. The clock may not have looked yet, and a bid doesn't make it look, so both deadlines are checked here. */
export function placeBid(s: MatchState, play: Play, seat: number, id: string, amount: number): void {
  const { auction } = play;
  rule(auction && id === auctionId(play) && s.now < (s.endsAt ?? Infinity), 'auction_closed');
  rule(s.now >= (play.turn.readyAt ?? 0), 'still_moving');
  rule(auction.left === null, 'auction_held');
  rule(Number.isSafeInteger(amount) && amount >= 0, 'invalid_bid');
  const team = teamOfSeat(play, seat);
  rule(amount <= available(play.ledger, team), 'bid_too_high');
  auction.bids[team] = { amount, seat };
}

/** Tosses until one of the tied teams is left. Heads gets away, and if all of them show the same nobody does. */
export function tossFor(tied: number[], draw: () => number): Toss[] {
  const tosses: Toss[] = [];
  while (tied.length > 1) {
    const tails = tied.filter(() => draw() >= 0.5);
    tosses.push({ tied, tails });
    if (tails.length) tied = tails;
  }
  return tosses;
}

/** Time is up: every bid shows at once, the lowest keeps its coins, and all the others pay. */
export function closeAuction(s: MatchState, play: Play): void {
  const { turn, ledger } = play;
  const auction = play.auction!;
  play.auction = null;
  const bids = auction.bids.map((bid) => bid?.amount ?? 0);
  turn.events.push({ type: 'bids', bids });
  const low = Math.min(...bids);
  const tied = bids.flatMap((bid, team) => (bid === low ? [team] : []));
  const tosses = tossFor(tied, auctionDraw(s));
  const last = tosses.at(-1);
  // The last toss always left somebody with tails.
  const loser = last ? last.tails[0] : tied[0];
  if (tosses.length) turn.events.push({ type: 'tosses', tosses, loser });
  const paid = bids.flatMap((amount, team) => (amount && team !== loser ? [{ team, amount }] : []));
  for (const { team, amount } of paid) post(ledger, { id: `bid/${turn.turnId}/${team}`, reason: 'bid', from: team, amount });
  if (paid.length) turn.events.push({ type: 'coins', why: 'auction', changes: paid.map(({ team, amount }) => ({ team, coins: -amount })) });
  note(s, `${teamName(s, loser)} had the lowest bid in the Boss Auction`);
  punish(s, play, loser, auction.penalty);
}

/**
 * Whether capping this pawn's next roll could still cost the team a step (Q254). A Tripwire caps it already. So can what
 * was taken off it, unless something could still be added. Steps that go to a rival anyway are no loss.
 */
export function capMatters(play: Play, pawn: number): boolean {
  const { opening, totalRounds, turn } = play;
  const next = nextMove(opening, totalRounds, turn.turnId, (m) => m.pawn === pawn);
  if (!next) return false;
  const costs = (more: number) => rollsWith(play, pawn, more).some((dice) => worthOf(pawn, { ...dice, slowed: true }) < worthOf(pawn, dice));
  return costs(0) || (costs(Infinity) && mayChangeRoll(play, next).more);
}

/**
 * Whether adding this to the pawn's next roll, or taking it off, could still change what the team gets out of it. Under
 * a cap or at the least of one step it may not, unless something else can still change that roll.
 */
export function stepsMatter(play: Play, pawn: number, steps: number): boolean {
  const { opening, totalRounds, turn } = play;
  const next = nextMove(opening, totalRounds, turn.turnId, (m) => m.pawn === pawn);
  if (!next) return false;
  const differs = (more: number) => rollsWith(play, pawn, more).some((dice) => worthOf(pawn, { ...dice, bonus: dice.bonus + steps }) !== worthOf(pawn, dice));
  const others = Array.from({ length: 12 }, (_, i) => i + 1);
  if (differs(0)) return true;
  const { more, less } = mayChangeRoll(play, next);
  return (more && others.some(differs)) || (less && others.some((n) => differs(-n)));
}

/** Every way that the pawn's next roll could come out, with this much more on it. */
const rollsWith = (play: Play, pawn: number, more: number) => nextDice(play, pawn).map((dice) => ({ ...dice, bonus: dice.bonus + more }));
/** What a roll is worth to the pawn's team. Steps that go to its own other pawn aren't lost. */
const worthOf = (pawn: number, dice: ReturnType<typeof nextDice>[number]): number => stepsFor(dice) + (dice.drain !== null && teamOfPawn(dice.drain) === teamOfPawn(pawn) ? drainOf(dice) : 0);

function punish(s: MatchState, play: Play, team: number, penalty: Penalty): void {
  const { ledger, stars, inv, turn, opening, totalRounds } = play;
  const draw = auctionDraw(s);
  const pawns = [2 * team, 2 * team + 1];
  const moves = (fits: Parameters<typeof nextMove>[3]) => !!nextMove(opening, totalRounds, turn.turnId, fits);
  // Q254: only what could still matter can be lost. All of this is announced, so it only goes by what everyone can see.
  const bags = moves(() => true) ? pawns.filter((p) => inv.bags[p].length) : [];
  const rolls = pawns.filter((p) => capMatters(play, p));
  const shop = !inv.missShop[team] && shopAhead(play, team);
  const { fine, starFine } = AUCTION_RULES;
  const cost = { coins: fine, half: Math.floor(available(ledger, team) / 2), item: bags.length ? 0 : fine, star: stars[team] ? 0 : starFine, rolls: rolls.length ? 0 : fine, shop: shop ? 0 : fine, nothing: 0 }[penalty];
  const replaced = cost > 0 && penalty !== 'coins' && penalty !== 'half';
  turn.events.push({ type: 'penalty', team, penalty, fine: replaced ? cost : null });
  note(s, `${teamName(s, team)} got: ${PENALTIES[penalty].name}`);
  if (cost) return void takeCoins(play, 'auction', 'penalty', [{ team, coins: cost }]);
  switch (penalty) {
    case 'item': {
      const pawn = bags[uniform(draw, 0, bags.length - 1)];
      loseItem(play, pawn, draw, 'in the Boss Auction');
      turn.events.push({ type: 'purge', pawns: [pawn] });
      return;
    }
    case 'star':
      return moveStars(play, 'auction', [{ team, stars: -1 }]);
    case 'rolls':
      for (const pawn of rolls) inv.slowed[pawn] = true;
      turn.events.push({ type: 'slowed', pawns: rolls });
      return;
    case 'shop':
      inv.missShop[team] = true;
      turn.events.push({ type: 'missShop', team });
  }
}

export const publicAuction = (play: Play): MatchPublicAuction | null => play.auction && { id: auctionId(play), left: play.auction.left };

/** For one team only. Both teammates see the same bid. */
export function privateAuction(play: Play, seat: number): MatchPrivateAuction | null {
  if (!play.auction) return null;
  const team = teamOfSeat(play, seat);
  const bid = play.auction.bids[team];
  return { id: auctionId(play), bid: bid?.amount ?? null, by: bid && play.seats[bid.seat - 1], most: available(play.ledger, team) };
}
