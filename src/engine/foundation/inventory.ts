import type { LeverId } from '../../shared/board';
import { COMMON_ITEMS, isPowerful, ITEM, ITEM_RULES, ITEMS, SHELVES, SHOPS, TIER_SIZE, type ItemId, type ShopId } from '../../shared/items';
import { rule } from './errors';
import { stream, type StreamState } from './streams';

/**
 * Bags, shop shelves and effects that are waiting for their moment. Ported from docs/round-39/inventory.cjs and
 * the stock and draw rules in docs/round-38/board.html; the tests compare them. It knows nothing about wallets,
 * whose decision something is, or what an item does. Functions change the inventory they are given, so call them
 * on a draft of the match state.
 */
export interface Copy {
  /** Names this one copy for the whole match, through every transfer and theft. */
  uid: number;
  id: ItemId;
  /** The turn it was first acquired. */
  since: number;
}

export interface Inventory {
  /** By pawn. A bag belongs to the pawn, whoever controls it. */
  bags: Copy[][];
  /** Copies made so far. */
  made: number;
  /** Which four-round period the shelves belong to, and what is left on each. Null is without limit. */
  batch: number;
  shelves: Record<ShopId, { id: ItemId; left: number | null }[]>;
  /** By pawn: added to its next roll. */
  bonus: number[];
  /** By pawn: a Tripwire waits for its next roll. */
  tripped: boolean[];
  /** By pawn: who chooses its next fork. */
  detours: (null | { team: number; seat: number })[];
  /** By pawn: the pawn that gets up to three steps of its next roll, won in a Duel or through Borrowed Time. */
  drains: (number | null)[];
  /** By pawn: a Boss Auction or the Unlucky wheel caps its next roll. Unlike a Tripwire, that leaves the die alone. */
  slowed: boolean[];
  /** By pawn: the Trickster turns its next roll around. */
  backwards: boolean[];
  /** By team: it has to walk past the next shop. */
  missShop: boolean[];
  /** By team: what every price changes by at its next shop (Q392 A). Never more than one change, up or down. */
  shopChange: number[];
  /** Oldest first. Several teams may have trapped the same lever, each of them once (Q375). */
  traps: { lever: LeverId; team: number }[];
  /** Teams that know where the next star will be. Forgotten when the star is sold. */
  compass: number[];
  /** `due` is the team's turn on which it pays. */
  capsules: { team: number; buried: number; due: number }[];
}

export function openInventory(pawns: number): Inventory {
  const each = <T,>(value: () => T) => Array.from({ length: pawns }, value);
  return {
    bags: each(() => []),
    made: 0,
    batch: -1,
    shelves: { westShop: [], eastShop: [], southShop: [] },
    bonus: each(() => 0),
    tripped: each(() => false),
    detours: each(() => null),
    drains: each(() => null),
    slowed: each(() => false),
    backwards: each(() => false),
    missShop: Array.from({ length: pawns / 2 }, () => false),
    shopChange: Array.from({ length: pawns / 2 }, () => 0),
    traps: [],
    compass: [],
    capsules: [],
  };
}

/** A whole number from `low` to `high`, each equally likely. */
export const uniform = (draw: () => number, low: number, high: number): number => low + Math.floor(draw() * (high - low + 1));

// ---------- shelves and free draws ----------

const batchOf = (round: number) => Math.floor((round - 1) / ITEM_RULES.refreshRounds);

/** What a shop puts out for the four rounds that include `round`. Depends only on the seed, so nobody can influence it. */
export function stockFor(shop: ShopId, round: number, rounds: number, seed: number): ItemId[] {
  const batch = batchOf(round);
  const tier = Math.min(2, Math.floor((batch * 3) / Math.ceil(rounds / ITEM_RULES.refreshRounds)));
  const first = (batch + seed) % 3;
  const draw = stream({}, shop, seed * 17207 + SHOPS.indexOf(shop) * 539 + batch * 317 + 52);
  const pool = SHELVES[shop].slice(0, TIER_SIZE * (tier + 1));
  const pick = (start: number): ItemId => pool.splice(uniform(draw, start, pool.length - 1), 1)[0];
  // One item is always from the newest tier.
  return [COMMON_ITEMS[first], COMMON_ITEMS[(first + 1) % 3], pick(tier * TIER_SIZE), pick(0), pick(0)];
}

/** Puts new stock out when a four-round period begins. Returns whether it did. */
export function restock(inv: Inventory, round: number, rounds: number, seed: number): boolean {
  if (inv.batch === batchOf(round)) return false;
  inv.batch = batchOf(round);
  for (const shop of SHOPS)
    inv.shelves[shop] = stockFor(shop, round, rounds, seed).map((id) => ({
      id,
      left: COMMON_ITEMS.includes(id) ? null : isPowerful(id) ? ITEM_RULES.lateCopies : ITEM_RULES.copies,
    }));
  return true;
}

/** Everything an Item space could offer in this round. */
export function freeItems(round: number, rounds: number): ItemId[] {
  const tier = Math.min(2, Math.floor(((round - 1) * 3) / rounds));
  return [...COMMON_ITEMS, ...SHOPS.flatMap((shop) => SHELVES[shop].slice(0, TIER_SIZE * (tier + 1)))];
}

/**
 * Up to three different free items for an Item space. `behind` is how many stars the team trails the leader by.
 * Items that could never be used are drawn again (Q254), so near the end there can be fewer than three.
 */
export function drawFree(
  { round, rounds, behind }: { round: number; rounds: number; behind: number },
  draw: () => number,
  usable: (id: ItemId) => boolean = () => true,
): ItemId[] {
  const pool = freeItems(round, rounds);
  const rare = behind >= ITEM_RULES.behindStars ? ITEM_RULES.behindBoost : 1;
  const weight = (id: ItemId) => (isPowerful(id) ? rare : ITEMS[id].price >= 7 ? 3 : 5);
  const picked: ItemId[] = [];
  while (picked.length < 3 && pool.length) {
    let x = draw() * pool.reduce((sum, id) => sum + weight(id), 0);
    let i = 0;
    while (i < pool.length - 1 && x >= weight(pool[i])) x -= weight(pool[i++]);
    const [id] = pool.splice(i, 1);
    if (usable(id)) picked.push(id);
  }
  return picked;
}

export const itemStream = (streams: StreamState, seed: number) => stream(streams, 'items', seed * 761 + 2359);

// ---------- bags ----------

export const isFull = (inv: Inventory, pawn: number): boolean => inv.bags[pawn].length >= ITEM_RULES.bagSize;
export const holds = (inv: Inventory, pawn: number, id: ItemId): Copy | undefined => inv.bags[pawn].find((c) => c.id === id);

/** Takes one copy out of a bag, for good unless the caller puts it somewhere. */
export function takeOut(inv: Inventory, pawn: number, uid: number): Copy {
  const at = inv.bags[pawn].findIndex((c) => c.uid === uid);
  rule(at >= 0, 'not_held');
  return inv.bags[pawn].splice(at, 1)[0];
}

export function putIn(inv: Inventory, pawn: number, copy: Copy): void {
  rule(!isFull(inv, pawn), 'bag_full');
  inv.bags[pawn].push(copy);
}

/** Makes a new copy in a bag. With a full bag, `replace` names the copy it pushes out. */
export function acquire(inv: Inventory, pawn: number, id: ItemId, turn: number, replace: number | null): Copy {
  if (isFull(inv, pawn)) {
    rule(replace !== null, 'bag_full');
    takeOut(inv, pawn, replace);
  }
  const copy = { uid: ++inv.made, id, since: turn };
  putIn(inv, pawn, copy);
  return copy;
}

/** Moves a copy to the team's other pawn, keeping what it is and how old it is. */
export function transfer(inv: Inventory, from: number, uid: number, replace: number | null): Copy {
  const copy = takeOut(inv, from, uid);
  const to = from ^ 1;
  if (isFull(inv, to)) {
    rule(replace !== null, 'bag_full');
    takeOut(inv, to, replace);
  }
  putIn(inv, to, copy);
  return copy;
}
