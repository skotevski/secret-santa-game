import { isPowerful, ITEM, ITEMS, type ItemId, type ShopId } from '../shared/items';
import { pawnLetter, type ShopOffer } from '../shared/match';
import { rule } from './foundation/errors';
import { acquire, drawFree, holds, isFull, itemStream, transfer } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { ask, bagNote, controllerOf, currentMove, note, otherPawn, seatName, teamName, type MatchState, type Offer, type Play } from './play';
import { costOf, worthHaving } from './worth';

/** Getting items: shops, Item spaces, and passing them between a team's two pawns. */

// ---------- shops ----------

/** What the shop sells this team, at the price it would pay now. Items that could never be used are held back (Q254). */
export function offersAt(play: Play, shop: ShopId): ShopOffer[] {
  const coupon = !!holds(play.inv, currentMove(play).pawn, ITEM.loyaltyCard);
  return play.inv.shelves[shop]
    .map(({ id, left }) => ({ item: id, price: costOf(id, coupon), left }))
    .filter(({ item, price }) => worthHaving(play, item, price, shop));
}

export function canBuy(play: Play, { price, left }: ShopOffer): boolean {
  return left !== 0 && price <= available(play.ledger, currentMove(play).team);
}

/** Opens the shop beside the next step. Returns whether there is something to decide. */
export function visitShop(s: MatchState, play: Play, shop: ShopId): boolean {
  const { team } = currentMove(play);
  if (play.inv.missShop[team]) {
    // A Boss Auction took this one away. Any shop counts, also one that would have had nothing for them.
    play.inv.missShop[team] = false;
    play.turn.events.push({ type: 'shop', shop, open: false, missed: true });
    note(s, `${teamName(s, team)} had to miss the shop`);
    return false;
  }
  const open = offersAt(play, shop).some((o) => canBuy(play, o));
  play.turn.events.push({ type: 'shop', shop, open });
  if (open) ask(s, play, { kind: 'shop', shop });
  return open;
}

/**
 * Buys one item. A Loyalty Card is used up and frees its own slot. With a full bag `replace` names the copy to
 * throw out. Everything happens together or, if a rule refuses any of it, not at all.
 */
export function buy(s: MatchState, play: Play, shop: ShopId, id: ItemId, replace: number | null): void {
  const { inv, ledger, turn } = play;
  const { team, pawn } = currentMove(play);
  const offer = offersAt(play, shop).find((o) => o.item === id);
  rule(offer && offer.left !== 0, 'sold_out');
  rule(canBuy(play, offer), 'cannot_afford');
  const coupon = holds(inv, pawn, ITEM.loyaltyCard);
  if (coupon) inv.bags[pawn] = inv.bags[pawn].filter((c) => c !== coupon);
  const { uid } = acquire(inv, pawn, id, turn.turnId, replace);
  post(ledger, { id: `buy/${uid}`, reason: 'shop', from: team, amount: offer.price });
  const shelf = inv.shelves[shop].find((x) => x.id === id)!;
  if (shelf.left !== null) shelf.left--;
  turn.events.push({ type: 'buy', item: id, price: offer.price });
  note(s, `${teamName(s, team)} bought ${ITEMS[id].name} for ${offer.price} coins`);
  bagNote(play, team, `Bought ${ITEMS[id].name} for pawn ${pawnLetter(pawn)}${coupon ? ' with the Loyalty Card' : ''}`);
}

// ---------- Item spaces ----------

/** Offers up to three free items to a pawn that landed on an Item space. Returns whether there is one to pick. */
export function offerFree(s: MatchState, play: Play): boolean {
  const { team, round } = currentMove(play);
  const behind = Math.max(...play.stars) - play.stars[team];
  const items = drawFree({ round, rounds: play.totalRounds, behind }, itemStream(s.streams, s.seed), (id) => worthHaving(play, id));
  if (!items.length) {
    note(s, 'No item is any use now, so there is nothing to pick');
    return false;
  }
  ask(s, play, { kind: 'item', items });
  return true;
}

export function takeFree(s: MatchState, play: Play, id: ItemId, replace: number | null): void {
  const { team, pawn } = currentMove(play);
  acquire(play.inv, pawn, id, play.turn.turnId, replace);
  play.turn.events.push({ type: 'gain', item: isPowerful(id) ? id : null });
  note(s, `${teamName(s, team)} picked up ${isPowerful(id) ? ITEMS[id].name : 'an item'}`);
  bagNote(play, team, `Picked up ${ITEMS[id].name} for pawn ${pawnLetter(pawn)}`);
}

// ---------- passing items over ----------

/** Pawns whose bag this seat may send from. Only the team whose turn it is can pass items over (Q250). */
export function sendableFrom(play: Play, seat: number): number[] {
  const { team } = currentMove(play);
  return [2 * team, 2 * team + 1].filter((pawn) => controllerOf(play, pawn) === seat);
}

/** How often a copy has been passed on this turn, whether or not it was accepted. */
export const sendsOf = (play: Play, uid: number): number => play.turn.sends[uid] ?? 0;

/**
 * Passes a copy to the team's other pawn. `sends` says which passing on this is, so an old press can never do it
 * again, however long ago it was. With room it arrives at once. A full bag needs its own controller to
 * make room or say no, and until then nothing has moved.
 */
export function send(s: MatchState, play: Play, seat: number, from: number, uid: number, sends: number): void {
  const { inv, turn } = play;
  rule(sendableFrom(play, seat).includes(from), 'not_your_bag');
  const copy = inv.bags[from].find((c) => c.uid === uid);
  rule(copy, 'not_held');
  rule(sends === sendsOf(play, uid), 'stale');
  turn.sends[uid] = sends + 1;
  const to = otherPawn(from);
  if (isFull(inv, to)) {
    play.offer = { number: ++play.decisions, uid, from, sender: seat, receiver: controllerOf(play, to), cover: false, lapses: 0 };
    // The turn can't pass on while this is open.
    s.endsAt = null;
    return;
  }
  transfer(inv, from, uid, null);
  sent(s, play, seat, from, copy.id);
}

/** Seat `by` answers an item that was waiting for room. `replace` is the copy to throw out, or null to say no. */
export function answerOffer(s: MatchState, play: Play, offer: Offer, by: number, replace: number | null): void {
  const { inv } = play;
  const { from, uid, sender } = offer;
  const { team } = currentMove(play);
  const to = otherPawn(from);
  const id = inv.bags[from].find((c) => c.uid === uid)!.id;
  if (replace === null) {
    bagNote(play, team, `${seatName(s, by)} kept pawn ${pawnLetter(to)}’s bag as it is`);
    return;
  }
  const out = inv.bags[to].find((c) => c.uid === replace);
  rule(out, 'not_held');
  transfer(inv, from, uid, replace);
  bagNote(play, team, `Threw out ${ITEMS[out.id].name} to make room`);
  sent(s, play, sender, from, id);
}

function sent(s: MatchState, play: Play, seat: number, from: number, id: ItemId): void {
  bagNote(play, currentMove(play).team, `${seatName(s, seat)} passed ${ITEMS[id].name} to pawn ${pawnLetter(otherPawn(from))}`);
  // What a shop charges and a star costs can depend on the bag, so an answer to how it was is out of date.
  if (play.choice) play.choice.edition++;
}
