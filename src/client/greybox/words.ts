import { KINDS, LEVER_NAMES, routeName, STOP_NAMES } from '../../shared/board';
import { CASINO_GAMES, type CasinoDoor } from '../../shared/casino';
import { SKILLS, type Bet, type Outcome } from '../../shared/betting';
import type { Contest, Side, SoloPrize, Stake } from '../../shared/encounters';
import { ITEM, ITEM_RULES, ITEMS, type ItemId, type ItemType } from '../../shared/items';
import { pawnLetter, type MatchDecision, type MatchPublicState, type MatchThreat } from '../../shared/match';
import type { Cause, TurnEvent } from '../../shared/turnEvents';
import { joinNames, nameOf } from './parts';

/** What the TV and the phones say about items, shops and decisions, so both use the same words. */

export const TYPE_TEXT: Record<ItemType, string> = { active: 'You use it', passive: 'Works by itself', reactive: 'For the right moment' };

export const itemName = (id: ItemId | null): string => (id === null ? 'an item' : ITEMS[id].name);
/** What moved coins or stars, in words. */
export const causeName = (why: Cause): string => (why === 'duel' ? 'a Duel' : why === 'solo' ? 'a Solo challenge' : itemName(why));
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
};
export const decisionWords = (d: MatchDecision) => DECISIONS[d.kind];

/** "3", or "3 + 2 = 5" when something changed it. */
export function rollText({ face, bonus, capped, total, taken = 0 }: Extract<TurnEvent, { type: 'roll' }>): string {
  if (taken) return `${rollText({ type: 'roll', face, bonus, capped, total: total + taken, item: null })}, less ${taken} won by a rival = ${total}`;
  if (!bonus && !capped) return String(total);
  const sum = bonus ? `${face} ${bonus < 0 ? '−' : '+'} ${Math.abs(bonus)}` : String(face);
  return `${sum} = ${total}${capped ? ' (Tripwire: 3 at most)' : face + bonus < 1 ? ' (always at least 1)' : ''}`;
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
      if (second) return `${s.teams[second.team].name} takes ${coinsText(n)} from ${s.teams[first.team].name}`;
      if (event.why === 'solo') return first.coins > 0 ? `${s.teams[first.team].name} wins ${coinsText(n)}!` : `${s.teams[first.team].name} loses ${coinsText(n)}`;
      if (event.why === ITEM.timeCapsule) return first.coins > 0 ? `Time Capsule: ${s.teams[first.team].name} gets ${n} coins back` : `${s.teams[first.team].name} puts ${n} coins away for ${ITEM_RULES.capsuleRounds} rounds`;
      return `${s.teams[first.team].name} ${event.why === ITEM.heist ? 'pays' : 'loses'} ${coinsText(n)}`;
    }
    case 'stars': {
      const winner = event.changes.find((c) => c.stars > 0)!;
      const loser = event.changes.find((c) => c.stars < 0);
      return loser ? `${s.teams[winner.team].name} takes a star from ${s.teams[loser.team].name}!` : `The bank gives ${s.teams[winner.team].name} a star`;
    }
    case 'contest':
      if (event.item === ITEM.heist) return event.won ? 'The Heist gets through' : `${s.teams[event.rival].name} stops the Heist`;
      return `${s.teams[event.won ? event.team : event.rival].name} wins the Star Challenge`;
    case 'snatch':
      return `${s.teams[event.to >> 1].name} takes ${itemName(event.item)} from ${pawnName(s, event.from)}`;
    case 'warp':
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
      return `${pawnName(s, event.pawn)} gets ${stepsText(event.steps)} on its next roll`;
  }
  return '';
}

/** What is waiting for a pawn, in a few words each. Everyone may see these. */
export function pawnEffects(s: MatchPublicState, pawn: number): string[] {
  const { bonus, tripwire, detour, drain } = s.teams[pawn >> 1].pawns[pawn & 1];
  return [
    ...(bonus ? [`${bonus > 0 ? '+' : '−'}${Math.abs(bonus)} next roll`] : []),
    ...(tripwire ? ['Tripwire: next roll 3 at most'] : []),
    ...(drain !== null ? [`Lost in a Duel: up to 3 steps of the next roll go to ${pawnName(s, drain)}`] : []),
    ...(detour !== null ? [`Detour: ${s.teams[detour].name} picks the next road`] : []),
  ];
}
