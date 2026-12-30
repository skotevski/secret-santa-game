import { ITEM_RULES, ITEMS, type Counter, type ItemId } from './items';
import { REGION_RULES } from './regions';

/** What changes prices for one purchase: where it is, what the Lucky or Unlucky wheel left behind, and a Loyalty Card. */
export interface Terms {
  shop: Counter;
  change: number;
  coupon?: boolean;
}

/** What an item costs. Everything is added up first (Q396 A), and then nothing costs less than 0 coins, or 1 at the market. */
export function costOf(id: ItemId, { shop, change, coupon = false }: Terms): number {
  const market = shop === 'market';
  const sum = ITEMS[id].price + change - (market ? REGION_RULES.marketOff : 0) - (coupon ? ITEM_RULES.couponCoins : 0);
  return Math.max(market ? REGION_RULES.marketLeast : 0, sum);
}
