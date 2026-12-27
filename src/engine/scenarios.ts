import { exitsFrom, initialBoard, START, STOPS, type SpaceId } from '../shared/board';
import { ITEM, type ItemId } from '../shared/items';
import { warp } from './foundation/race';
import type { Play } from './play';

/**
 * Prepared situations for testing on real devices, so nobody has to wait for the right dice. Development only:
 * the server opens one when it is started with `--scenario`, keeps it in its own save folder, and the TV says so
 * all match. Each is set up once, as the first turn begins. Everything after that follows the ordinary rules.
 */

/** Sets up one team. `a` is the pawn that moves first and `b` the other one. `i` is the team's place in the turn order. */
type SetUp = (kit: Kit, team: { i: number; team: number; a: number; b: number }) => void;

export const SCENARIOS: Record<string, { text: string; coins: number; stars?: number; each: SetUp }> = {
  shops: {
    text: 'Every team starts beside a shop with 40 coins: West, East, South, then West again.',
    coins: 40,
    each: (kit, { i, a }) => {
      kit.put(a, STOPS.find((x) => x.id === (['westShop', 'eastShop', 'southShop'] as const)[i % 3])!.from);
      kit.give(a, i % 2 ? [] : [ITEM.loyaltyCard]);
    },
  },
  bags: {
    text: 'Every bag is full and every team starts beside the West shop. Replace items, and pass them between pawns.',
    coins: 40,
    each: (kit, { a, b }) => {
      kit.put(a, STOPS.find((x) => x.id === 'westShop')!.from);
      kit.give(a, [ITEM.stride, ITEM.brakes, ITEM.rainBoots]);
      kit.give(b, [ITEM.payday, ITEM.shield, ITEM.secondChance]);
    },
  },
  'full-bags': {
    text: 'The bag of the pawn that moves is full of items that work by themselves. Its teammate holds items for after the roll.',
    coins: 15,
    each: (kit, { a, b }) => {
      kit.give(a, [ITEM.shield, ITEM.payday, ITEM.rainBoots]);
      kit.give(b, [ITEM.loadedDice, ITEM.secondChance]);
    },
  },
  'free-items': {
    text: 'Every team is 3 steps from an Item space and holds Loaded Dice. Choose 3 to land on it.',
    coins: 15,
    each: (kit, { a }) => {
      kit.put(a, 'p35', 3);
      kit.give(a, [ITEM.loadedDice]);
    },
  },
  movement: {
    text: 'Pawns are spread over the board, with movement items to use before or after rolling.',
    coins: 15,
    each: (kit, { i, a, b }) => {
      kit.put(a, ['p25', 'p42', 'p60', 'p35', 'p21'][i]);
      kit.put(b, ['p54', 'p20', 'p33', 'p63', 'p44'][i]);
      kit.give(a, [
        [ITEM.stride, ITEM.secondChance, ITEM.loadedDice],
        [ITEM.reverseGear, ITEM.portal, ITEM.doubleDice],
        [ITEM.remoteLever, ITEM.starSignal, ITEM.relayBaton],
        [ITEM.switcheroo, ITEM.perfectSix, ITEM.brakes],
        [ITEM.paceSetter, ITEM.portal, ITEM.stride],
      ][i]);
      kit.give(b, [ITEM.reverseGear, ITEM.starCompass]);
    },
  },
  attacks: {
    text: 'Everyone can attack. Pawn A of each team has a Shield, and pawn B has none.',
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      kit.put(a, ['p25', 'p42', 'p60', 'p35', 'p21'][i]);
      kit.put(b, ['p54', 'p20', 'p33', 'p63', 'p44'][i]);
      const weapons = [
        [ITEM.gust, ITEM.bagSnatch],
        [ITEM.tripwire, ITEM.deadWeight],
        [ITEM.detour, ITEM.switcheroo],
        [ITEM.sabotage, ITEM.gust],
        [ITEM.heist, ITEM.deadWeight],
      ];
      for (const pawn of [a, b]) kit.give(pawn, [...weapons[(i + Number(pawn === b)) % 5], ...(pawn === 2 * team ? [ITEM.shield] : [])]);
    },
  },
  traps: {
    text: 'Every team holds a Sabotaged Lever and is one step from the platform lever. Every second team has a Shield.',
    coins: 20,
    each: (kit, { i, a, b }) => {
      kit.put(a, 'p17', 1);
      kit.give(a, [ITEM.sabotage]);
      kit.give(b, [...(i % 2 ? [ITEM.shield] : []), ITEM.remoteLever]);
    },
  },
  'last-turns': {
    text: 'The match has one round. Every team starts beside the South shop with 40 coins, and it sells only what can still be used.',
    coins: 40,
    each: (kit, { a }) => {
      kit.lastRound([ITEM.stride, ITEM.shield, ITEM.rainBoots, ITEM.payday, ITEM.counterfeit, ITEM.insurance]);
      kit.put(a, STOPS.find((x) => x.id === 'southShop')!.from);
    },
  },
  'last-coin': {
    text: 'The match has one round. A star for 17 coins is six steps away, and Loaded Dice reach it. Every team has 10 coins, and every second team also has a Payday.',
    coins: 10,
    each: (kit, { i, a }) => {
      kit.lastRound([ITEM.counterfeit, ITEM.payday]);
      kit.star('t2', 17);
      kit.put(a, STOPS.find((x) => x.id === 'southShop')!.from);
      kit.give(a, i % 2 ? [ITEM.loadedDice, ITEM.payday] : [ITEM.loadedDice]);
    },
  },
  'star-attacks': {
    text: 'Every team has 2 stars, a Heist Contract and a Star Challenge. Only the first team has no Insurance Policy.',
    coins: 40,
    stars: 2,
    each: (kit, { i, a, b }) => {
      kit.give(a, i % 2 ? [ITEM.starChallenge, ITEM.heist] : [ITEM.heist, ITEM.starChallenge]);
      kit.give(b, i ? [ITEM.insurance, ITEM.heist] : [ITEM.heist, ITEM.starChallenge]);
    },
  },
  delayed: {
    text: 'A Time Capsule pays every team in round 2. The first two teams hold another one, and the platform lever is trapped by the last team.',
    coins: 20,
    each: (kit, { i, team, a }) => {
      kit.capsule(team, i);
      kit.give(a, i < 2 ? [ITEM.timeCapsule, ITEM.payday, ITEM.starCompass] : [ITEM.rainBoots, ITEM.sabotage]);
      if (i === 0) kit.put(a, 'p17', 1);
      if (i === kit.teams - 1) kit.trap(team);
    },
  },
};

class Kit {
  constructor(private readonly play: Play) {}
  get teams(): number {
    return this.play.opening.teams.length;
  }
  give(pawn: number, items: ItemId[]): void {
    const { inv } = this.play;
    inv.bags[pawn] = items.map((id) => ({ uid: ++inv.made, id, since: 1 }));
  }
  /** Puts a pawn `short` steps before a space, as if it had walked there from Start. */
  put(pawn: number, space: SpaceId, short = 0): void {
    const path = pathTo(space);
    const trail = path.slice(0, path.length - short);
    warp(this.play.race, [{ pawn, to: trail.at(-1)! }], []);
    this.play.race.trails[pawn] = trail;
  }
  /** Ends the match after this round, with these items in the South shop. */
  lastRound(items: ItemId[]): void {
    this.play.totalRounds = 1;
    this.play.inv.shelves.southShop = items.map((id) => ({ id, left: 2 }));
  }
  /** Puts the star that is for sale here, at this price. */
  star(site: SpaceId, price: number): void {
    const { star } = this.play.race;
    if (star.next === site) star.next = star.site;
    star.site = site;
    this.play.price = price;
  }
  capsule(team: number, place: number): void {
    this.play.inv.capsules.push({ team, buried: -place, due: this.teams + place + 1 });
  }
  trap(team: number): void {
    this.play.inv.traps.push({ lever: 'platform', team });
  }
}

/** The shortest walk from Start on the opening board. */
function pathTo(space: SpaceId): SpaceId[] {
  const board = initialBoard();
  const from = new Map<SpaceId, SpaceId | null>([[START, null]]);
  for (const at of from.keys()) for (const next of exitsFrom(board, at)) if (!from.has(next)) from.set(next, at);
  if (!from.has(space)) throw new Error(`no way to ${space}`);
  const path = [space];
  for (let at = from.get(space); at; at = from.get(at)) path.unshift(at);
  return path;
}

/** Changes the match as its first turn begins. */
export function applyScenario(name: string, play: Play): void {
  const { coins, stars, each } = SCENARIOS[name];
  const kit = new Kit(play);
  play.ledger.cash.fill(coins);
  if (stars) play.stars.fill(stars);
  play.opening.order.forEach((team, i) => {
    const [a, b] = play.opening.teams[team].pawns;
    each(kit, { i, team, a, b });
  });
}
