import { ITEM } from '../shared/items';
import { isEncounterStep } from '../shared/encounters';
import type { MatchDecision, MatchQuestion, MatchThreat } from '../shared/match';
import { CASINO, casinoDecision, casinoQuestion, doorFor } from './casino';
import { encounterDecision, encounterQuestion } from './encounters';
import { holds, isFull, type Copy } from './foundation/inventory';
import { available } from './foundation/ledger';
import { currentMove, otherPawn, type Attack, type Choice, type Offer, type Play } from './play';
import { defences } from './powers';
import { bossDecision, bossQuestion } from './boss';
import { chanceDecision, chanceQuestion } from './chance';
import { canBuy, offersAt } from './shop';
import { halfPrice } from './worth';

/**
 * The two faces of a decision: what everyone may know about it, and what its own player is asked. The answers a
 * player is given are the ones the match accepts, worked out from the live state every time.
 */

const threatOf = ({ item, by, team, pawn, stoppedBy, loss, coins }: Attack): MatchThreat => ({ item, by, team, pawn, stoppedBy, loss, coins });

/** The part of a decision that anyone may see. */
export function decisionOf(play: Play, choice: Choice): MatchDecision {
  switch (choice.kind) {
    case 'star':
      return { kind: 'star', price: choice.price, options: ['buy', 'pass'] };
    case 'lever':
      return { kind: 'lever', lever: choice.lever, options: ['pull', 'pass'] };
    case 'route':
      return { kind: 'route', from: choice.from, options: [...choice.options], detour: choice.detour, casino: choice.from === CASINO.from ? doorFor(play) : null };
    case 'shop':
      return { kind: 'shop', shop: choice.shop };
    case 'defend':
      return { kind: 'defend', threat: threatOf(choice.attack) };
    case 'walk':
    case 'item':
      return { kind: choice.kind };
    case 'bossCard':
    case 'bossSwitch':
      return bossDecision(play, choice.kind);
    case 'reel':
    case 'nominate':
      return chanceDecision(play, choice.kind);
    default:
      return isEncounterStep(choice.kind) ? encounterDecision(play, choice.kind) : casinoDecision(play, choice.kind);
  }
}

/** One answer for each way to fit a new item in: straight in, or in place of a copy that is thrown out. */
const waysIn = (what: string, full: boolean, bag: Copy[]) => (full ? bag.map((c) => `${what}/${c.uid}`) : [what]);

/** What its own player is asked, with every answer the match would accept now. */
export function questionOf(play: Play, choice: Choice): MatchQuestion {
  const { inv, ledger } = play;
  const { team, pawn } = currentMove(play);
  const bag = inv.bags[pawn];
  const full = isFull(inv, pawn);
  switch (choice.kind) {
    case 'star': {
      const { price } = choice;
      const cash = available(ledger, team);
      const half = holds(inv, pawn, ITEM.counterfeit) && cash >= halfPrice(price) ? halfPrice(price) : null;
      return { kind: 'star', price, half, options: [...(cash >= price ? ['buy'] : []), ...(half !== null ? ['half'] : []), 'pass'] };
    }
    case 'lever':
      return { kind: 'lever', lever: choice.lever, options: ['pull', 'pass'] };
    case 'route':
      return { kind: 'route', from: choice.from, detour: choice.detour, casino: choice.from === CASINO.from ? doorFor(play) : null, options: [...choice.options] };
    case 'walk':
      return { kind: 'walk', options: ['walk'] };
    case 'shop': {
      const offers = offersAt(play, choice.shop);
      const coupon = !!holds(inv, pawn, ITEM.loyaltyCard);
      // A Loyalty Card that saves something leaves the bag as it is used, which makes the room.
      const options = offers.filter((o) => canBuy(play, o)).flatMap((o) => waysIn(`buy/${o.item}`, full && !o.card, bag));
      return { kind: 'shop', shop: choice.shop, offers, coupon, change: inv.shopChange[team], options: [...options, 'leave'] };
    }
    case 'item':
      return { kind: 'item', items: [...choice.items], options: [...choice.items.flatMap((id) => waysIn(`take/${id}`, full, bag)), 'pass'] };
    case 'defend':
      return { kind: 'defend', threat: threatOf(choice.attack), options: [...defences(play, choice.attack).map((d) => `block/${d.copy.uid}`), 'take'] };
    case 'bossCard':
    case 'bossSwitch':
      return bossQuestion(play, choice.kind);
    case 'reel':
    case 'nominate':
      return chanceQuestion(play, choice.kind);
    default:
      return isEncounterStep(choice.kind) ? encounterQuestion(play, choice.kind) : casinoQuestion(play, choice.kind);
  }
}

/** What the controller of a full bag is asked when a teammate wants to pass something on. */
export function offerQuestion({ inv }: Play, { from, uid }: Offer): MatchQuestion {
  const item = inv.bags[from].find((c) => c.uid === uid)!.id;
  return { kind: 'transfer', item, from, options: [...inv.bags[otherPawn(from)].map((c) => `swap/${c.uid}`), 'decline'] };
}
