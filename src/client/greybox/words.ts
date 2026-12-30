import { KINDS, LEVER_NAMES, routeName, STOP_NAMES } from '../../shared/board';
import { AUCTION_RULES, BOSS_CARDS, BOSS_RULES, PENALTIES } from '../../shared/boss';
import { CASINO_GAMES, type CasinoDoor } from '../../shared/casino';
import { EXCHANGES } from '../../shared/chance';
import { FORTUNE_RULES, FORTUNES, WHY_NOT } from '../../shared/fortune';
import { SKILLS, type Bet, type Outcome } from '../../shared/betting';
import type { Contest, Side, SoloPrize, Stake } from '../../shared/encounters';
import { ITEM, ITEM_RULES, ITEMS, type ItemId, type ItemType } from '../../shared/items';
import { pawnLetter, type MatchDecision, type MatchPublicState, type MatchThreat } from '../../shared/match';
import { EVENTS, REGION_NAMES, REGION_RULES, type RegionEffect } from '../../shared/regions';
import { TRICKS } from '../../shared/trickster';
import { EVENT_STOPS, eventSettled, type Cause, type TurnEvent } from '../../shared/turnEvents';
import { joinNames, nameOf } from './parts';

/** What the TV and the phones say about items, shops and decisions, so both use the same words. */

export const TYPE_TEXT: Record<ItemType, string> = { active: 'You use it', passive: 'Works by itself', reactive: 'For the right moment' };

export const itemName = (id: ItemId | null): string => (id === null ? 'an item' : ITEMS[id].name);
/** What moved coins or stars, in words. */
export const causeName = (why: Cause): string =>
  typeof why === 'number' ? itemName(why) : { duel: 'a Duel', solo: 'a Solo challenge', boss: 'the Boss', bounty: 'the bounty', auction: 'the Boss Auction', trickster: 'the Trickster', chance: 'Chance', lucky: 'the Lucky wheel', unlucky: 'the Unlucky wheel', event: 'an Event' }[why];
export const pawnName = (s: MatchPublicState, pawn: number): string => `${s.teams[pawn >> 1].name}’s pawn ${pawnLetter(pawn)}`;
/** With a real minus sign, since a team can owe coins. */
export const signless = (n: number): string => (n < 0 ? `−${-n}` : String(n));
export const coinsText = (n: number): string => `${signless(n)} ${Math.abs(n) === 1 ? 'coin' : 'coins'}`;
export const starsText = (n: number): string => `${n} ${n === 1 ? 'star' : 'stars'}`;
export const SIMULATED = 'Simulated result. No game was played.';

/** What taking the casino road commits a team to. */
export function doorText({ credit, least, most }: CasinoDoor, who = 'You'): string {
  if (credit) return `One bet on credit, of ${most === 1 ? '1 coin' : `1 to ${most} coins`}. Losing it means owing more.`;
  return least === most ? `${who} have to bet everything: ${coinsText(least)}.` : `${who} have to make at least one bet, of ${coinsText(least)} or more.`;
}

// ---------- Duels and Solo challenges ----------

export const sideNames = (s: MatchPublicState, { players }: Side): string => joinNames(players.map((id) => nameOf(s, id)));
export const sideText = (s: MatchPublicState, side: Side): string => `${s.teams[side.team].name} (${sideNames(s, side)})`;
/** What a Duel is for, in a few words. */
export function stakeText({ kind, amount }: Stake): string {
  return { coins: coinsText(amount), item: 'A random item', star: 'A star', swap: 'Swap places', lever: 'Pull a lever', dice: 'Steps from a roll', ticket: 'A free casino ticket' }[kind];
}
/** What winning it does. */
export function stakeEffect({ kind, amount }: Stake): string {
  return {
    coins: `The loser pays the winner ${coinsText(amount)}.`,
    item: 'The winner gets one random item that the loser carries.',
    star: 'The loser gives the winner a star. An Insurance Policy keeps it, and then the bank gives one.',
    swap: 'The winner may swap the pawn that landed here with the rival’s next pawn.',
    lever: 'The winner may pull any open lever.',
    dice: 'The winner’s next roll after the loser’s next one gets up to 3 of its steps. The loser always keeps at least 1.',
    ticket: 'The bank pays for one small casino bet for the winner. The loser loses nothing.',
  }[kind];
}
export const stepsText = (n: number): string => `${n} ${n === 1 ? 'step' : 'steps'}`;
export function prizeText({ kind, amount }: SoloPrize): string {
  if (kind === 'coins') return coinsText(amount);
  if (kind === 'steps') return `+${stepsText(amount)} on this pawn’s next roll`;
  return amount === 1 ? '1 random item' : `${amount} random items`;
}
/** The side that has won a contest that has been played. */
export const winnerOf = ({ sides, won }: Contest): Side => (won ? sides[0] : sides[1]);

// ---------- betting ----------

const wins = (players: string[]) => (players.length > 1 ? 'win' : 'wins');
/** A contest in one line, once it can't change any more. */
export function contestText(s: MatchPublicState, { type, hard, sides }: Contest): string {
  if (type === 'solo') return `${sideNames(s, sides[0])}’s ${hard ? 'hard' : 'standard'} Solo challenge`;
  return `${type === 'duel' ? 'Duel' : 'Star Challenge'}: ${sideNames(s, sides[0])} against ${sideNames(s, sides[1])}`;
}
/** Outcome 0 is that whoever started it wins. */
export function outcomeText(s: MatchPublicState, { sides }: Contest, outcome: Outcome): string {
  const side = sides[outcome];
  return side ? `${sideNames(s, side)} ${wins(side.players)}` : `${sideNames(s, sides[0])} loses`;
}
export const betText = (s: MatchPublicState, contest: Contest, { amount, outcome }: Pick<Bet, 'amount' | 'outcome'>): string => `${coinsText(amount)} on “${outcomeText(s, contest, outcome)}”`;
export const rateText = (rate: number): string => `${rate.toFixed(2)}×`;
/** What was gained or lost, always with its sign. */
export const gainText = (coins: number): string => (coins < 0 ? signless(coins) : `+${coins}`);
/** TEMPORARY (Q381 A): the label says that it is made up. */
export const skillText = ({ skill }: Pick<Contest, 'skill'>): string => (skill === null ? 'No skill yet' : `Skill: ${SKILLS[skill].name} (temporary label)`);

/** Each kind of decision: as a subject, and as what someone is doing. */
const DECISIONS: Record<MatchDecision['kind'], { the: string; doing: string }> = {
  star: { the: 'The star decision', doing: 'deciding on the star' },
  lever: { the: 'The lever decision', doing: 'deciding on a lever' },
  route: { the: 'The road decision', doing: 'choosing a road' },
  walk: { the: 'Their move', doing: 'about to walk, and may use an item first' },
  shop: { the: 'The shop visit', doing: 'at the shop' },
  item: { the: 'The free item', doing: 'picking a free item' },
  defend: { the: 'The defence', doing: 'deciding whether to defend' },
  wager: { the: 'The casino bet', doing: 'betting at the casino' },
  invite: { the: 'The star wager', doing: 'deciding whether to bet a star' },
  vault: { the: 'The star wager', doing: 'picking a vault' },
  swap: { the: 'The star wager', doing: 'deciding whether to change vaults' },
  again: { the: 'The star wager', doing: 'deciding whether to bet one more star' },
  credit: { the: 'The bet on credit', doing: 'deciding on a bet on credit' },
  rival: { the: 'The choice of rival', doing: 'choosing a rival for the Duel' },
  stake: { the: 'The choice of stake', doing: 'choosing what the Duel is for' },
  raise: { the: 'The Duel', doing: 'deciding whether to raise the Duel' },
  reply: { the: 'The answer to the raise', doing: 'answering the raise' },
  solo: { the: 'The Solo challenge', doing: 'choosing how hard the Solo challenge is' },
  places: { the: 'The prize', doing: 'deciding whether to swap places' },
  remote: { the: 'The prize', doing: 'deciding on a lever' },
  room: { the: 'The prize', doing: 'making room for a prize' },
  bossCard: { the: 'The Boss', doing: 'picking a card from the Boss' },
  bossSwitch: { the: 'The Boss', doing: 'deciding whether to change cards' },
  reel: { the: 'The reel', doing: 'stopping a reel' },
  nominate: { the: 'The last reel', doing: 'naming who stops the last reel' },
};
export const decisionWords = (d: MatchDecision) => DECISIONS[d.kind];

/** "3", or "3 + 2 = 5" when something changed it. */
export function rollText({ face, bonus, capped, total, taken = 0, lent, slowed }: Extract<TurnEvent, { type: 'roll' }>): string {
  if (taken) return `${rollText({ type: 'roll', face, bonus, capped, slowed, total: total + taken, item: null })}, less ${taken} ${lent ? 'for the other pawn' : 'won by a rival'} = ${total}`;
  const cut = slowed && !capped && face + bonus > AUCTION_RULES.cap;
  if (!bonus && !capped && !cut) return String(total);
  const sum = bonus ? `${face} ${bonus < 0 ? '−' : '+'} ${Math.abs(bonus)}` : String(face);
  return `${sum} = ${total}${capped ? ' (Tripwire: 3 at most)' : cut ? ' (slowed down: 3 at most)' : face + bonus < 1 ? ' (always at least 1)' : ''}`;
}

/** What an attack would do, said to whoever watches. */
export function threatText(s: MatchPublicState, { item, by, team, pawn, loss, coins }: MatchThreat): string {
  const target = pawn === null ? s.teams[team].name : pawnName(s, pawn);
  const who = by === null ? 'A trapped lever' : s.teams[by].name;
  if (item === 'duel') return `${target} is about to lose a star to ${who}.`;
  switch (item) {
    case ITEM.deadWeight:
      return `${who} wants to take 2 off the next roll of ${target}.`;
    case ITEM.tripwire:
      return `${who} wants to limit the next roll of ${target} to 3.`;
    case ITEM.detour:
      return `${who} wants to choose the road at the next fork of ${target}.`;
    case ITEM.gust:
      return `${who} wants to push ${target} 2 to 6 steps back.`;
    case ITEM.switcheroo:
      return `${who} wants to swap places with ${target}.`;
    case ITEM.bagSnatch:
      return `${who} wants a random item from ${target}.`;
    case ITEM.sabotage:
      return `${who} is about to cost ${target} ${coinsText(coins)}.`;
    default:
      return loss === 'star' ? `${target} is about to lose a star to ${itemName(item)}.` : `${who} is about to take ${coinsText(coins)} from ${target}.`;
  }
}

/** One line for an event, for the big screen. */
export function eventText(s: MatchPublicState, event: TurnEvent): string {
  const who = nameOf(s, s.turn!.activePlayerId);
  const team = s.teams[s.turn!.team].name;
  switch (event.type) {
    case 'roll':
      if (event.again) return `${who} rolls again: ${rollText(event)}`;
      return event.item === null ? `${who} rolled ${rollText(event)}` : `${itemName(event.item)} makes it ${rollText(event)}`;
    case 'step':
      return `${who} rolled ${s.turn!.roll}`;
    case 'back':
      return `${who} walks backwards`;
    case 'route':
      return `${who} takes ${routeName(event.to)}`;
    case 'land':
      if (event.item !== null) return event.item === ITEM.payday ? `Payday! ${team} gains ${event.coins} coins` : `Rain Boots: ${team} loses nothing`;
      if (event.coins) return event.coins > 0 ? `${team} gains ${event.coins} coins` : `${team} loses ${-event.coins} coins`;
      if (event.kind === 'red') return `${team} has no coins to lose`;
      if (event.kind === 'duel') return 'Duel space!';
      if (event.kind === 'solo') return 'Solo space!';
      if (event.kind === 'boss') return 'The Boss is waiting!';
      if (event.kind === 'trickster') return 'The Trickster grins…';
      if (event.kind === 'chance') return 'Chance!';
      if (event.kind === 'lucky') return 'Lucky space!';
      if (event.kind === 'unlucky') return 'Unlucky space…';
      if (event.kind === 'event') return 'Event space!';
      return event.kind === 'item' ? 'Item space: a free item!' : `${KINDS[event.kind].name} space: nothing happens yet`;
    case 'lever':
      return event.team !== undefined ? `${s.teams[event.team].name} pulls the ${LEVER_NAMES[event.lever].name}!` : event.pulled ? `${who} pulls the ${LEVER_NAMES[event.lever].name}!` : `${who} leaves the lever`;
    case 'preview':
      return 'Look where the next star will be!';
    case 'star':
      switch (event.result) {
        case 'bought':
          return `${team} buys a star for ${event.price} coins${event.fake ? ' with a Counterfeit Coin' : ''}!`;
        case 'caught':
          return `${team} is caught with a Counterfeit Coin!`;
        case 'short':
          return `Not enough coins: the star costs ${event.price}`;
        case 'passed':
          return `${who} passes on the star`;
      }
      break;
    case 'shop':
      if (event.missed) return `${team} has to miss the ${STOP_NAMES[event.shop].toLowerCase()}`;
      return event.open ? `${who} stops at the ${STOP_NAMES[event.shop].toLowerCase()}` : `${team} can buy nothing at the ${STOP_NAMES[event.shop].toLowerCase()}`;
    case 'buy':
      return `${team} buys ${itemName(event.item)} for ${coinsText(event.price)}`;
    case 'gain':
      return `${team} picks up ${itemName(event.item)}`;
    case 'use':
      return `${who} uses ${itemName(event.item)}${event.pawn !== null ? ` on ${pawnName(s, event.pawn)}` : event.team !== null ? ` on ${s.teams[event.team].name}` : ''}`;
    case 'block':
      return `${s.teams[event.team].name} blocks it with ${itemName(event.item)}!`;
    case 'trap':
      return `The ${LEVER_NAMES[event.lever].name} was trapped!`;
    case 'coins': {
      const [first, second] = event.changes;
      const n = Math.abs(first.coins);
      if (event.why === 'lucky') return second ? `${s.teams[first.team].name} collects ${coinsText(n)} from its rivals!` : `${s.teams[first.team].name} gains ${coinsText(n)}!`;
      if (event.why === 'unlucky') return second ? `${s.teams[first.team].name} gives every rival ${coinsText(second.coins)}` : n ? `${s.teams[first.team].name} loses ${coinsText(n)}` : `${s.teams[first.team].name} loses nothing`;
      if (event.why === 'event') return second ? `The bank shares out ${coinsText(REGION_RULES.shared)}!` : `The bank gives ${s.teams[first.team].name} ${coinsText(n)}!`;
      if (event.why === 'bounty') return `Bounty! ${s.teams[first.team].name} collects ${coinsText(n)}`;
      if (event.why === 'auction' || (event.why === 'boss' && (event.changes.length > 2 || first.coins * (second?.coins ?? 1) > 0))) {
        if (!second) return `${s.teams[first.team].name} loses ${coinsText(n)}`;
        return event.why === 'auction' ? 'All the others pay their bids' : event.changes.some((c) => c.coins > 0) ? 'Everyone’s coins are shared out' : `${event.changes.length} teams lose coins`;
      }
      // Only these two can name the winner first.
      if (second && event.why === 'boss') return `${coinsText(n)} go from ${teamsText(s, event.changes.filter((c) => c.coins < 0))} to ${teamsText(s, event.changes.filter((c) => c.coins > 0))}`;
      if (second && (event.why === 'trickster' || event.why === 'chance')) return `${s.teams[first.team].name} gives ${coinsText(n)} to ${s.teams[second.team].name}`;
      if (event.why === 'trickster') return `${s.teams[first.team].name} ${first.coins > 0 ? 'gets' : 'pays'} ${coinsText(n)}`;
      if (second) return `${s.teams[second.team].name} takes ${coinsText(n)} from ${s.teams[first.team].name}`;
      if (event.why === 'solo') return first.coins > 0 ? `${s.teams[first.team].name} wins ${coinsText(n)}!` : `${s.teams[first.team].name} loses ${coinsText(n)}`;
      if (event.why === ITEM.timeCapsule) return first.coins > 0 ? `Time Capsule: ${s.teams[first.team].name} gets ${n} coins back` : `${s.teams[first.team].name} puts ${n} coins away for ${ITEM_RULES.capsuleRounds} rounds`;
      return `${s.teams[first.team].name} ${event.why === ITEM.heist ? 'pays' : 'loses'} ${coinsText(n)}`;
    }
    case 'stars': {
      const winner = event.changes.find((c) => c.stars > 0);
      const loser = event.changes.find((c) => c.stars < 0);
      if (!winner) return `${s.teams[loser!.team].name} loses a star!`;
      if (!loser && event.why === 'boss') return `${s.teams[winner.team].name} gets a free star!`;
      if (loser && event.why === 'chance') return Math.abs(loser.stars) > 1 ? `${s.teams[winner.team].name} and ${s.teams[loser.team].name} swap their stars!` : `${s.teams[loser.team].name} gives a star to ${s.teams[winner.team].name}!`;
      return loser ? `${s.teams[winner.team].name} takes a star from ${s.teams[loser.team].name}!` : `The bank gives ${s.teams[winner.team].name} a star`;
    }
    case 'contest':
      if (event.item === ITEM.heist) return event.won ? 'The Heist gets through' : `${s.teams[event.rival].name} stops the Heist`;
      return `${s.teams[event.won ? event.team : event.rival].name} wins the Star Challenge`;
    case 'snatch':
      return `${s.teams[event.to >> 1].name} takes ${itemName(event.item)} from ${pawnName(s, event.from)}`;
    case 'warp':
      if (event.by === 'boss') return 'Every pawn is somewhere else!';
      if (event.by === 'walkway') return 'Everyone on the platform moves one step on';
      if (event.by) return `${pawnName(s, event.moves[0].pawn)} and ${pawnName(s, event.moves[1].pawn)} swap places`;
      return event.item === ITEM.gust ? `${pawnName(s, event.moves[0].pawn)} is blown ${event.path.length} ${event.path.length === 1 ? 'step' : 'steps'} back` : event.item === ITEM.portal ? `${who} jumps through the Portal` : 'They swap places';
    case 'signal':
      return 'The star moves!';
    case 'casino':
      if (event.what === 'shut') return `${team} has nothing to bet, so ${who} walks past the casino`;
      return event.what === 'leave' ? `${who} leaves the casino` : `${who} goes into the casino${event.credit ? ' to bet on credit' : ''}`;
    case 'casinoGame':
      return `The game is ${CASINO_GAMES[event.game].name}`;
    case 'invite':
      return `${who} is invited to bet a star instead!`;
    case 'wager': {
      const by = s.teams[event.team].name;
      if (!event.coins) return `${by} gets the ${coinsText(event.stake)} back`;
      return event.coins > 0 ? `${by} wins ${coinsText(event.coins)}!` : `${by} loses ${coinsText(-event.coins)}`;
    }
    case 'opened':
      return event.prize ? `Vault ${event.vault + 1} had the stars!` : `Vault ${event.vault + 1} is empty`;
    case 'starWager':
      return event.stars > 0 ? `${team} wins ${starsText(event.stars)}!` : `${team} loses a star`;
    case 'refund':
      return `${itemName(ITEM.safetyNet)}: ${s.teams[event.team].name} gets ${coinsText(event.coins)} back`;
    case 'ticket':
      return `${s.teams[event.team].name}’s free casino ticket wins ${event.coins ? `${coinsText(event.coins)}!` : 'nothing'}`;
    case 'duel':
      return event.contest.format === 'team' ? 'Duel! Two against two' : 'Duel! One against one';
    case 'rival':
      if (event.how === 'spun') return 'Spinning for a rival';
      return `${s.teams[event.contest.sides[0].team].name} duels ${s.teams[event.contest.sides[1].team].name}`;
    case 'stake':
      return `The Duel is for: ${stakeText(event.contest.stake!)}`;
    case 'raise': {
      const { team: by, to } = event.contest.raise!;
      return `${s.teams[by].name} wants to raise it to ${coinsText(to)}`;
    }
    case 'reply': {
      const { accepted, to, from } = event.contest.raise!;
      return accepted ? `Agreed: ${coinsText(to)}` : `No raise. It stays at ${coinsText(from)}`;
    }
    case 'solo':
      return `Solo challenge for ${who}`;
    case 'ready': {
      const { sides, prize, type } = event.contest;
      return type === 'solo' ? `${who} takes the hard version for ${prizeText(prize!)}` : `${sideNames(s, sides[0])} against ${sideNames(s, sides[1])}`;
    }
    case 'outcome':
      if (event.contest.type === 'solo') return event.contest.won ? `${who} wins the Solo challenge!` : `${who} loses the Solo challenge`;
      return `${s.teams[winnerOf(event.contest).team].name} wins the Duel!`;
    case 'bets':
      return event.bets.length === 1 ? 'Bets are closed. One bet!' : `Bets are closed. ${event.bets.length} bets!`;
    case 'betsSettled': {
      const [first, ...others] = event.changes;
      if (others.length) return 'The bets are paid';
      const by = s.teams[first.team].name;
      return first.coins > 0 ? `${by} wins ${coinsText(first.coins)} on bets!` : first.coins < 0 ? `${by} loses ${coinsText(-first.coins)} on bets` : `${by} breaks even on bets`;
    }
    case 'left':
      return `${s.teams[event.team].name} ${{ swap: 'stays where it is', lever: 'leaves the levers alone' }[event.what as string] ?? 'leaves the item'}`;
    case 'drain':
      return `Up to 3 steps of the next roll of ${pawnName(s, event.from)} will go to ${pawnName(s, event.to)}`;
    case 'drained':
      return `${pawnName(s, event.to)} gets ${stepsText(event.steps)} of this roll`;
    case 'steps':
      return event.steps < 0 ? `${pawnName(s, event.pawn)} loses ${stepsText(-event.steps)} on its next roll` : `${pawnName(s, event.pawn)} gets ${stepsText(event.steps)} on its next roll`;
    case 'boss':
      return `The Boss deals ${event.cards} cards to ${who}`;
    case 'bossShown':
      return `Card ${event.shown.at + 1} was ${BOSS_CARDS[event.shown.card].name}`;
    case 'bossCard': {
      const card = event.faces[event.picked];
      return card === 'gift' ? `${BOSS_CARDS.gift.name}! ${team} gets a star` : `${BOSS_CARDS[card].name}!`;
    }
    case 'survival': {
      const lost = event.teams.filter((t) => !t.through);
      return lost.length === 0 ? 'Survival: every team gets through!' : lost.length === event.teams.length ? 'Survival: nobody gets through!' : `Survival: ${teamsText(s, lost)} ${lost.length > 1 ? 'don’t' : 'doesn’t'} get through`;
    }
    case 'surge':
      return `Price Surge! The star costs ${coinsText(event.price)}`;
    case 'bounty':
      return `Bounty on ${teamsText(s, event.marked.map((marked) => ({ team: marked })))}!`;
    case 'donation':
      return `${s.teams[event.from].name} gives ${event.percent}% to ${s.teams[event.to].name}`;
    case 'purge':
      return event.pawns.length === 1 ? `${pawnName(s, event.pawns[0])} loses an item` : `${event.pawns.length} pawns lose an item each`;
    case 'auction':
      return 'Boss Auction! Every team bids in secret';
    case 'bids':
      return 'The bids are open!';
    case 'tosses':
      return `Tied for the lowest bid! It is ${s.teams[event.loser].name}`;
    case 'penalty':
      return `${s.teams[event.team].name} gets: ${PENALTIES[event.penalty].name}`;
    case 'slowed':
      return event.pawns.length > 1 ? `Both pawns of ${s.teams[event.pawns[0] >> 1].name}: next roll ${AUCTION_RULES.cap} at most` : `${pawnName(s, event.pawns[0])}: next roll ${AUCTION_RULES.cap} at most`;
    case 'missShop':
      return `${s.teams[event.team].name} has to miss its next shop`;
    case 'trickster':
      return event.got ? `${TRICKS[event.got].name}!` : 'The Trickster comes up empty!';
    case 'backwards':
      return `${pawnName(s, event.pawn)} walks backwards on its next roll`;
    case 'bags': {
      const [a, b] = event.pawns[0];
      if (event.whole) return `${s.teams[a >> 1].name} and ${s.teams[b >> 1].name} swap everything they carry`;
      const [got] = event.changes.filter((c) => c.items > 0);
      return got ? `${pawnName(s, got.pawn)} gets ${itemName(event.named[0]?.item ?? null)} from ${s.teams[(got.pawn === a ? b : a) >> 1].name}` : `${pawnName(s, a)} and ${pawnName(s, b)} swap an item`;
    }
    case 'chance':
      return `${who} stops the first two reels`;
    case 'reel': {
      const { from, exchange, to } = event.deal;
      return event.reel === 'exchange' ? `${EXCHANGES[exchange!].name}!` : event.reel === 'from' ? `${s.teams[from!].name} is in it!` : `With ${s.teams[to!].name}!`;
    }
    case 'nominated':
      return `${nameOf(s, event.deal.stopper!)} stops the last reel`;
    case 'exchange':
      return event.got === null ? 'They have nothing to exchange' : `Impossible! So it is: ${EXCHANGES[event.got].name}`;
    case 'fizzle':
      return FIZZLES[event.card] ?? 'Nothing happens';
    case 'fortune':
      return `${FORTUNES[event.spun][event.luck].name}${event.why ? '? Not possible!' : '!'}`;
    case 'shopChange':
      if (!event.coins) return `${s.teams[event.team].name} is back to normal prices`;
      return `${s.teams[event.team].name}: everything costs ${coinsText(Math.abs(event.coins))} ${event.coins < 0 ? 'less' : 'more'} at its next shop`;
    case 'region':
      return event.got ? `${EVENTS[event.got].name}!` : 'Nothing changes here any more';
    case 'boosted':
      return `Everyone on the platform: +${event.steps} next roll`;
    case 'charge': {
      const by = s.teams[event.team].name;
      if (!event.coins) return `${by} has no coins ${event.kind === 'toll' ? 'for the toll' : 'to lose in the path trap'}`;
      return event.kind === 'toll' ? `Toll gate: ${by} pays ${s.teams[event.to!].name} ${coinsText(event.coins)}` : `Path trap! ${by} loses ${coinsText(event.coins)}`;
    }
  }
  return '';
}

/** Why a card of the Boss did nothing. */
const FIZZLES: Partial<Record<keyof typeof BOSS_CARDS, string>> = {
  redistribute: 'Everyone has the same already. Nothing changes',
  robbery: 'No star and no coins. There is nothing to rob!',
  tax: 'Nobody has enough coins to tax',
  shuffle: 'The pawns end up right where they were',
  donation: 'There is nothing to give',
  purge: 'Every bag is empty. Nothing to take!',
};

/** How far through its time each stop of the Trickster's wheel is: the only one, or the first and second. */
export const WHEEL_STOPS = { once: 0.6, again: 0.4, second: 0.8 };
/** The same for a Lucky or Unlucky wheel, which takes longer over something that can't happen. */
export const fortuneStop = ({ why }: { why: unknown }): number => (why ? 0.43 : 0.6);

/** What an event says while it is still being shown, so that a wheel or a toss is not given away before it stops. */
export function liveText(s: MatchPublicState, event: TurnEvent, progress: number): string {
  if (event.type === 'trickster') {
    const again = event.got !== null && event.got !== event.spun;
    if (progress < (again ? WHEEL_STOPS.again : WHEEL_STOPS.once)) return 'The Trickster spins the wheel…';
    if (again && progress < WHEEL_STOPS.second) return `${TRICKS[event.spun].name}? Impossible! Once more…`;
  }
  if (event.type === 'fortune' && progress < fortuneStop(event)) return `${s.teams[s.turn!.team].name} spins the ${event.luck === 'lucky' ? 'Lucky' : 'Unlucky'} wheel…`;
  if (event.type === 'region' && !eventSettled(event, progress)) {
    if (event.got === event.spun || progress < EVENT_STOPS.again) return `Event! What happens at ${REGION_NAMES[event.region]}?`;
    return `${EVENTS[event.spun].name}? That would change nothing now…`;
  }
  if (event.type === 'tosses' && progress < 0.75) return `Tied for the lowest bid: ${teamsText(s, event.tosses[0].tied.map((team) => ({ team })))}`;
  return eventText(s, event);
}

/** One more line about an event at the new spaces: what it means, and for how long. Null if there is nothing to add. */
export function detailText(s: MatchPublicState, event: TurnEvent, progress = 1): string | null {
  switch (event.type) {
    case 'boss':
      return 'Most of them are punishments. With luck, one is a free star.';
    case 'bossShown':
      return event.shown.card === 'gift' ? 'The free star is gone. Only punishments are left!' : 'Nobody gets that one now.';
    case 'bossCard':
      return BOSS_CARDS[event.faces[event.picked]].text;
    case 'survival':
      return `Each team that doesn’t get through pays up to ${coinsText(BOSS_RULES.survivalCoins)}.`;
    case 'surge':
      return `It lasts ${BOSS_RULES.surgeRounds} rounds from the next turn, or until someone buys the star.`;
    case 'bounty':
      return `For ${BOSS_RULES.bountyRounds} rounds from the next turn, the bank pays ${coinsText(BOSS_RULES.bountyCoins)} for each win against them in a Duel or Star Challenge.`;
    case 'donation':
      return 'From the most coins to the fewest.';
    case 'purge':
      return 'Only their own teams can see which.';
    case 'auction':
      return 'The lowest bid keeps its coins, and gets a hidden penalty. All the others pay what they bid.';
    case 'tosses':
      return progress < 0.75 ? 'Heads gets away. Tails stays in.' : null;
    case 'penalty':
      return event.fine === null ? PENALTIES[event.penalty].text : `There is nothing like that to lose. It pays up to ${coinsText(event.fine)} instead.`;
    case 'trickster':
      if (progress < (event.got === event.spun || event.got === null ? WHEEL_STOPS.once : WHEEL_STOPS.second)) return null;
      return event.got ? TRICKS[event.got].text : `“${TRICKS[event.spun].name}” won’t work, and neither will its other tricks. The Trickster checks both sleeves, coughs, and slinks away.`;
    case 'chance':
      return 'Two teams will exchange something. Whoever stops a reel decides where.';
    case 'reel':
      return event.deal.exchange === null ? null : exchangeText(s, event.deal.exchange, event.deal.from, event.deal.to);
    case 'nominated':
      return 'It picks the other team.';
    case 'exchange':
      return event.got === null ? 'Both teams look at each other’s empty pockets, and leave.' : exchangeText(s, event.got, event.deal.from, event.deal.to);
    case 'fortune':
      if (progress < fortuneStop(event)) return null;
      if (!event.why) return FORTUNES[event.spun][event.luck].text;
      return `${WHY_NOT[event.why]}. ${event.luck === 'lucky' ? `So it is ${coinsText(FORTUNE_RULES.instead)} instead!` : `So it costs up to ${coinsText(FORTUNE_RULES.instead)} instead.`}`;
    case 'shopChange':
      return event.coins ? 'Any shop or the market counts. It is used up there, even if they buy nothing.' : 'The sale and the higher prices cancel each other out.';
    case 'region': {
      if (!eventSettled(event, progress)) return null;
      const { got, effect, dropped } = event;
      if (!got) return 'With so few turns left, none of the three could make a difference to anyone.';
      return `${effect ? effectText(s, effect) : EVENTS[got].text}${effect ? ` It lasts ${EVENTS[got].rounds} rounds.` : ''}${dropped ? ` Only two fit here, so ${EVENTS[dropped].name} is over.` : ''}`;
    }
    case 'charge':
      return event.kind === 'trap' ? 'The trap is used up.' : null;
    default:
      return null;
  }
}

const teamsText = (s: MatchPublicState, teams: { team: number }[]): string => joinNames(teams.map(({ team }) => s.teams[team].name));

/** What an exchange does, with the names of the two teams. */
export function exchangeText(s: MatchPublicState, exchange: number, from: number | null, to: number | null): string {
  const a = from === null ? 'The first team' : s.teams[from].name;
  const b = to === null ? 'the second team' : s.teams[to].name;
  const both = `${a} and ${b}`;
  return [`${a} gives ${b} up to 10 coins.`, `${a} gives ${b} half of its coins.`, `${both} swap their coins. A debt stays where it is.`, `${a} gives ${b} one random item.`, `${both} swap everything they carry.`, `${a} gives ${b} a star.`, `${both} swap all of their stars!`][exchange];
}

/** What an Event that is running does, with the name of the team it belongs to. */
export function effectText(s: MatchPublicState, { kind, team }: RegionEffect): string {
  const by = s.teams[team].name;
  if (kind === 'toll') return `Rivals pay ${by} up to ${coinsText(REGION_RULES.toll)} each time they take the road straight on west.`;
  if (kind === 'trap') return `The first rival of ${by} to step on it, before the west shop, loses up to ${coinsText(REGION_RULES.trap)}.`;
  return EVENTS[kind].text;
}

/** How long an effect still lasts: through turn `until`, counted from the end of the turn that is on. */
export function leftText(s: MatchPublicState, until: number): string {
  const width = s.teams.length;
  // Between rounds nobody has a turn, and all of those so far are over.
  const turns = until - (s.turn?.turnId ?? s.round * width);
  if (turns <= 0) return 'until this turn ends';
  return turns % width === 0 ? `${turns / width} more ${turns === width ? 'round' : 'rounds'}` : `${turns} more ${turns === 1 ? 'turn' : 'turns'}`;
}

/** What is waiting for a pawn, in a few words each. Everyone may see these. */
export function pawnEffects(s: MatchPublicState, pawn: number, now = s.teams[pawn >> 1].pawns[pawn & 1]): string[] {
  const { bonus, tripwire, detour, drain, slowed, backwards } = now;
  return [
    ...(bonus ? [`${bonus > 0 ? '+' : '−'}${Math.abs(bonus)} next roll`] : []),
    ...(tripwire ? ['Tripwire: next roll 3 at most'] : []),
    ...(slowed ? [`Slowed down: next roll ${AUCTION_RULES.cap} at most`] : []),
    ...(backwards ? ['Trickster: next roll goes backwards'] : []),
    ...(drain !== null ? [`${drain >> 1 === pawn >> 1 ? 'Borrowed Time' : 'Lost in a Duel'}: up to 3 steps of the next roll go to ${pawnName(s, drain)}`] : []),
    ...(detour !== null ? [`Detour: ${s.teams[detour].name} picks the next road`] : []),
  ];
}
