import { exitsFrom, initialBoard, START, STOPS, type SpaceId } from '../shared/board';
import { LUCK } from '../shared/betting';
import { BOSS_CARDS, PENALTIES, PUNISHMENTS, type BossCard, type Penalty } from '../shared/boss';
import { CHANCE_RULES } from '../shared/chance';
import { FORTUNE_LIST, FORTUNES, type Fortune, type Luck } from '../shared/fortune';
import { ITEM, type ItemId, type ShopId } from '../shared/items';
import { EVENT_SPACES, EVENTS, eventsOf, REGION_NAMES, type RegionEffect, type RegionEvent } from '../shared/regions';
import { TRICK_LIST, TRICKS, type Trick } from '../shared/trickster';
import { byShare, tossFor } from './auction';
import { dealBoss } from './boss';
import { CASINO } from './casino';
import { setEffects, warp } from './foundation/race';
import { stream, type StreamState } from './foundation/streams';
import type { Consequence, Play } from './play';

/**
 * Prepared situations for testing on real devices, so nobody has to wait for the right dice. Development only:
 * the server opens one when it is started with `--scenario`, keeps it in its own save folder, and the TV says so
 * all match. Each is set up once, as the first turn begins. Everything after that follows the ordinary rules.
 */

/** Sets up one team. `a` is the pawn that moves first and `b` the other one. `i` is the team's place in the turn order. */
type SetUp = (kit: Kit, team: { i: number; team: number; a: number; b: number }) => void;

interface Scenario {
  text: string;
  coins: number;
  stars?: number;
  each: SetUp;
}

export const SCENARIOS: Record<string, Scenario> = {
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
  casino: {
    text: 'Every team starts at the casino fork with 60 coins. Go in, bet up to three times, or leave earlier.',
    coins: 60,
    each: (kit, { a }) => kit.put(a, CASINO.from),
  },
  'casino-low': {
    text: 'Every team starts at the casino fork: with 3 coins, then with none, then with 12, and again.',
    coins: 0,
    each: (kit, { i, team, a }) => {
      kit.put(a, CASINO.from);
      kit.wallet(team, [3, 0, 12][i % 3]);
    },
  },
  'casino-stars': {
    text: 'Every team has 2 stars and 20 coins at the casino fork, and round 1 always brings the star invitation. The first star is in vault 1.',
    coins: 20,
    stars: 2,
    each: (kit, { a }) => {
      kit.put(a, CASINO.from);
      kit.rig('casino', visits((draws) => draws[1] < 0.1));
      kit.rig('casinoVaults', ([prize, opened]) => prize < 1 / 3 && opened < 0.5);
    },
  },
  'casino-reveal': {
    text: 'As casino-stars, but with 1 star each. The first team takes three vaults, picks vault 1, and sees vault 2 opened with the star in it.',
    coins: 20,
    stars: 1,
    each: (kit, { a }) => {
      kit.put(a, CASINO.from);
      kit.rig('casino', visits((draws) => draws[1] < 0.1));
      kit.rig('casinoVaults', ([prize, opened]) => prize > 0.34 && prize < 0.66 && opened < 0.5);
    },
  },
  'casino-credit': {
    text: 'Every team starts in debt at the casino fork: 4 with an offer of credit at once, then 9 likewise, then 4 with credit used, then 10. The fifth owes 1.',
    coins: 0,
    each: (kit, { i, team, a }) => {
      kit.put(a, CASINO.from);
      kit.wallet(team, [-4, -9, -4, -10, -1][i], i === 2);
      if (i < 2) kit.prepare(i + 1, 'credit');
    },
  },
  'safety-net': {
    text: 'Every team has 40 coins at the casino fork, and the first bet of round 1 always loses. The pawn holds a Safety Net, then its teammate does, then both.',
    coins: 40,
    each: (kit, { i, a, b }) => {
      kit.put(a, CASINO.from);
      if (i % 3 !== 1) kit.give(a, [ITEM.safetyNet]);
      if (i % 3 !== 0) kit.give(b, [ITEM.safetyNet]);
      kit.rig('casino', visits((draws) => draws[2] > 0.6));
    },
  },
  'free-ticket': {
    text: 'Every team begins round 1 by playing a free casino ticket. The first one wins and the second one loses. The third team owes 3 coins.',
    coins: 10,
    each: (kit, { i, team }) => {
      if (i === 2) kit.wallet(team, -3);
      kit.prepare(i + 1, 'ticket');
      kit.rig('casinoTickets', ([first, second]) => first < 0.5 && second >= 0.5);
    },
  },
  duel: {
    text: 'Every team is one step from a Duel space with 20 coins, and round 1 only rolls 1s. The first Duel is one against one, the second is two against two. The first team wins, the second loses.',
    coins: 20,
    each: (kit, { a }) => {
      kit.oneStepFrom('p69', a);
      kit.rig('duelFormats', ([first]) => first < 0.5);
      kit.rig('duelContests', results(win, lose, win, lose, win));
    },
  },
  'duel-credit': {
    text: 'As duel, but only the second team has a star, and it has 3 coins and a Safety Net in the bag of its second pawn. Challenge it: it loses, and bets on credit while it is not its turn. Then every other team loses its own Duel.',
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      kit.oneStepFrom('p69', a);
      if (i === 1) {
        kit.wallet(team, 3);
        kit.stars(team, 1);
        kit.give(b, [ITEM.safetyNet]);
      }
      if (i > 1) kit.wallet(team, 3);
      kit.rig('duelContests', results(win, lose, lose, lose, lose));
    },
  },
  'duel-poor': {
    text: 'As duel, but only the first team has coins. Its rivals are all too poor, so it meets the richest one, for steps from a roll. The second team owes 8 and loses the last 2 it can. The third owes 10 and plays for something else.',
    coins: 20,
    each: (kit, { i, team, a }) => {
      kit.oneStepFrom('p69', a);
      if (i) kit.wallet(team, [-8, -10, 3, 0][i - 1]);
      kit.rig('duelStakes', ([dice]) => dice > 0.75);
      kit.rig('duelContests', results(win, lose, lose, lose, lose));
    },
  },
  'duel-items': {
    text: 'The match has two rounds. As duel, with full bags, and every Duel can be for an item. The first team wins, the second loses.',
    coins: 20,
    each: (kit, { a, b }) => {
      kit.rounds(2);
      kit.oneStepFrom('p69', a);
      kit.give(a, [ITEM.shield, ITEM.payday, ITEM.rainBoots]);
      kit.give(b, [ITEM.stride, ITEM.brakes, ITEM.perfectSix]);
      kit.rig('duelStakes', (next) => [0, 1, 2, 3, 4].every((i) => next[3 * i] < 0.65 && next[3 * i + 1] >= 0.15));
      kit.rig('duelContests', results(win, lose, win, lose, win));
    },
  },
  'duel-stars': {
    text: 'The match has one round. As duel, with a star each, and every Duel can be for a star. Every second team has an Insurance Policy. Whoever lands wins.',
    coins: 20,
    stars: 1,
    each: (kit, { i, a, b }) => {
      kit.rounds(1);
      kit.oneStepFrom('p69', a);
      if (i % 2) kit.give(b, [ITEM.insurance]);
      kit.rig('duelStakes', (next) => [0, 1, 2, 3, 4].every((n) => next[3 * n] < 0.25 && next[3 * n + 1] >= 0.15));
      kit.rig('duelContests', results(win, win, win, win, win));
    },
  },
  'duel-specials': {
    text: 'As duel, but every team owes 10, so nobody can play for coins. With two teams the Duels are for a lever and then for swapping places. With more, they are for a lever, steps from a roll, a free casino ticket and swapping places. Whoever lands wins.',
    coins: -10,
    each: (kit, { i, a, b }) => {
      kit.oneStepFrom('p69', a);
      kit.put(b, (['p25', 'p42', 'p60', 'p35', 'p21'] as const)[i]);
      kit.rig('duelStakes', (next) => (kit.teams === 2 ? [LEVER, SWAP] : [LEVER, DICE, TICKET, SWAP]).every(([from, to], k) => next[k] >= from && next[k] < to));
      kit.rig('duelContests', results(win, win, win, win, win));
    },
  },
  solo: {
    text: 'Every team is one step from a Solo space with 20 coins, and round 1 only rolls 1s. The hard version is always on offer: for coins, then for items with full bags, then for steps, then for whatever comes up. The first three teams win whatever they choose, the others lose.',
    coins: 20,
    each: (kit, { i, a, b }) => {
      kit.oneStepFrom('p50', a);
      if (i === 1) {
        kit.give(a, [ITEM.shield, ITEM.payday, ITEM.rainBoots]);
        kit.give(b, [ITEM.stride, ITEM.brakes, ITEM.perfectSix]);
      }
      kit.rig('solo', (next) => [0, 1, 2, 3, 4].every((n) => next[2 * n + 1] < 0.2) && [coinPrize, itemPrize, stepPrize].every((prize, n) => prize(next[2 * n])));
      kit.rig('soloContests', results(win, win, win, lose, lose));
    },
  },
  'solo-last': {
    text: 'The match has one round. Every team is one step from a Solo space with 4 coins, too few for the hard version. The prizes would be steps, and an item for the last team. Nobody can use those any more, so they are paid in coins. Every team wins.',
    coins: 4,
    each: (kit, { a }) => {
      kit.rounds(1);
      kit.oneStepFrom('p50', a);
      kit.rig('solo', (next) => Array.from({ length: kit.teams }, (_, n) => (n === kit.teams - 1 ? itemPrize : stepPrize)).every((prize, n) => prize(next[2 * n])));
      kit.rig('soloContests', results(win, win, win, win, win));
    },
  },
  'bet-star': {
    text: 'Every team has a star, 20 coins and a Star Challenge to use before it rolls. With three teams or more, whoever isn’t in it can bet. The first team wins its challenge, the second loses.',
    coins: 20,
    stars: 1,
    each: (kit, { a }) => {
      kit.give(a, [ITEM.starChallenge]);
      kit.rig('itemContests', results(win, lose, win, lose, win));
    },
  },
  'bet-funds': {
    text: 'As solo, but the second team has 3 coins to bet with, the third has none, and the others have 20. The first team wins and the second loses.',
    coins: 20,
    each: (kit, { i, team, a }) => {
      kit.oneStepFrom('p50', a);
      if (i === 1) kit.wallet(team, 3);
      if (i === 2) kit.wallet(team, 0);
      kit.rig('solo', (next) => [0, 1, 2, 3, 4].every((n) => coinPrize(next[2 * n])));
      kit.rig('soloContests', results(win, lose, win, lose, win));
    },
  },
  'bet-odds': {
    text: 'As solo, but with made-up earlier results: the first, third and fifth team have won six games of every skill against the others. The rates move for every skill but Luck, which the very first Solo challenge tests. The first team wins, the second loses.',
    coins: 20,
    each: (kit, { i, a }) => {
      kit.oneStepFrom('p50', a);
      if (!i) kit.history(6);
      kit.rig('solo', (next) => [0, 1, 2, 3, 4].every((n) => coinPrize(next[2 * n]) && next[2 * n + 1] < 0.2));
      kit.rig('soloContests', results(win, lose, win, lose, win));
    },
  },
  'bet-duel': {
    text: 'As bet-odds, but one step from a Duel space, so it takes three teams or more. The Duels are one against one, then two against two. The second one tests Luck.',
    coins: 20,
    each: (kit, { i, a }) => {
      kit.oneStepFrom('p69', a);
      if (!i) kit.history(6);
      kit.rig('duelFormats', ([first]) => first < 0.5);
      kit.rig('duelContests', results(win, lose, win, lose, win));
    },
  },
  'casino-last': {
    text: 'The match has one round. The first team, and every second one, is at the casino fork with a Safety Net. The others pass the South shop, which has one but no longer sells it.',
    coins: 40,
    each: (kit, { i, a }) => {
      kit.lastRound([ITEM.safetyNet, ITEM.rainBoots, ITEM.payday]);
      kit.put(a, i % 2 ? STOPS.find((x) => x.id === 'southShop')!.from : CASINO.from);
      if (i % 2 === 0) kit.give(a, [ITEM.safetyNet]);
    },
  },
  'new-spaces': {
    text: 'One step from the Boss, the Trickster, Chance, the Boss and the Trickster, in the turn order.',
    coins: 20,
    each: (kit, { i, a, b }) => {
      kit.oneStepFrom((['p37', 'p76', 'p25', 'p37', 'p76'] as const)[i], a);
      kit.give(b, i % 2 ? [ITEM.rainBoots] : [ITEM.shield, ITEM.payday]);
    },
  },
  'boss-peek': {
    text: 'The first team is one step from the Boss. Pick card 1, and the card that opens is the Lucky Escape, which it can’t take any more.',
    coins: 20,
    each: (kit, { i, team, a }) => {
      kit.uneven(team, i);
      if (!i) kit.oneStepFrom('p37', a);
      kit.rig('boss', (next) => {
        const draw = from(next);
        const hand = dealBoss(draw);
        return hand[0] !== 'gift' && hand[1 + Math.floor(draw() * (hand.length - 1))] === 'gift';
      });
    },
  },
  ...record((Object.keys(BOSS_CARDS) as BossCard[]).map((card) => [`boss-${card}`, bossScenario(card)])),
  ...record((Object.keys(PENALTIES) as Penalty[]).map((penalty) => [`auction-${penalty}`, auctionScenario(penalty)])),
  'auction-ties': {
    text: 'The first team’s card 1 is the Boss Auction. If nobody bids, everyone is tied, and the first two tosses settle nothing.',
    coins: 20,
    each: (kit, at) => {
      auctionScenario('coins').each(kit, at);
      kit.again('auction', (next) => {
        const tosses = tossFor(Array.from({ length: kit.teams }, (_, k) => k), from(next.slice(1)));
        return next[0] < 0.25 && tosses.length > 2 && [0, 1].every((k) => [0, kit.teams].includes(tosses[k].tails.length));
      });
    },
  },
  'auction-broke': {
    text: 'As auction-coins, but the first team has 4 coins, the second one owes 3, and nobody has a star or an item. Nothing can bring a debt.',
    coins: 6,
    each: (kit, at) => {
      auctionScenario('coins').each(kit, at);
      kit.wallet(at.team, [4, -3][at.i] ?? 6);
      kit.give(at.a, []);
      kit.give(at.b, []);
    },
  },
  ...record(TRICK_LIST.map((trick) => [`trick-${trick}`, trickScenario(trick)])),
  'trick-nothing': {
    text: 'The match has one round and nobody has a coin. Every team lands on the Trickster, and nothing that its wheel stops on is possible.',
    coins: 0,
    each: (kit, { a }) => {
      kit.lastRound([ITEM.payday]);
      kit.oneStepFrom('p76', a);
      kit.rig('trickster', (next) => next.slice(0, kit.teams).every((draw) => stopsOn('give', draw)));
    },
  },
  lasting: {
    text: 'A Price Surge and a Bounty on the first team already run, and Blue and Red count double. The bounty ends after the second turn and the surge after the third. The third team is one step from the star.',
    coins: 40,
    stars: 1,
    each: (kit, { i, team, a }) => {
      kit.rounds(3);
      if (!i) kit.lasting(team, 3, 2);
      if (i === 1) kit.oneStepFrom('p69', a);
      if (i === 2) {
        kit.star('t7', 15);
        kit.oneStepFrom('t7', a);
      }
    },
  },
  chance: {
    text: 'Every team is one step from Chance, with coins, stars and items to exchange.',
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      kit.oneStepFrom(i % 2 ? 'p33' : 'p25', a);
      kit.uneven(team, i);
      kit.stars(team, i % 3);
      kit.give(b, i % 2 ? [ITEM.rainBoots, ITEM.payday] : [ITEM.shield]);
    },
  },
  'chance-rare': {
    text: 'As chance, and the first team’s second reel has the rare swap of all stars on it.',
    coins: 20,
    each: (kit, at) => {
      SCENARIOS.chance.each(kit, at);
      kit.stars(at.team, 3 * at.i);
      kit.rig('chanceInclusion', ([first]) => first < CHANCE_RULES.rareChance / 100);
    },
  },
  'chance-nothing': {
    text: 'The first team lands on Chance, and nobody has a coin, a star or an item. No exchange is possible.',
    coins: 0,
    each: (kit, { i, a }) => {
      if (!i) kit.oneStepFrom('p25', a);
    },
  },
  'last-spaces': {
    text: 'The match has one round. Teams land on the Boss, the Trickster and Chance in turn, with nothing left to happen later.',
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      kit.lastRound([ITEM.payday]);
      kit.uneven(team, i);
      kit.oneStepFrom((['p37', 'p76', 'p25'] as const)[i % 3], a);
      kit.give(b, [ITEM.shield]);
    },
  },
  wheels: {
    text: 'One step from Lucky, Unlucky, the west Event, the Event at the fork before the centre and the one on the platform, in the turn order. Nothing is fixed.',
    coins: 20,
    each: (kit, { i, a, b }) => {
      kit.oneStepFrom((['p20', 'p27', EVENT_SPACES.west, EVENT_SPACES.east, EVENT_SPACES.hub] as const)[i], a);
      kit.put(b, (['p54', 'p60', 'p19', 'p57', 'p39'] as const)[i]);
      kit.give(a, i % 2 ? [ITEM.rainBoots] : [ITEM.payday]);
    },
  },
  ...record(FORTUNE_LIST.flatMap((fortune) => (['lucky', 'unlucky'] as const).map((luck): [string, Scenario] => [`${luck}-${fortune}`, wheelScenario(luck, fortune)]))),
  'lucky-full': {
    text: 'As lucky-item, but the bag is full. Leave something behind, or the new item.',
    coins: 20,
    each: (kit, at) => {
      wheelScenario('lucky', 'item').each(kit, at);
      kit.give(at.a, [ITEM.shield, ITEM.payday, ITEM.rainBoots]);
    },
  },
  'lucky-twice': {
    text: 'The first team rolls again on Lucky, and the 5 takes it past the West shop to another Lucky space if it goes left at the fork. Its wheel stops on Roll again once more, which pays 5 coins instead.',
    coins: 20,
    each: (kit, at) => {
      wheelScenario('lucky', 'roll').each(kit, at);
      kit.again('fortune', (next) => next.slice(0, 2).every((draw) => fortuneAt(draw) === 'roll'));
      kit.rig('extraRoll', ([first]) => Math.floor(first * 6) === 4);
    },
  },
  'lucky-last': {
    text: 'The match has one round. Teams land on Lucky and Unlucky in turn, and nothing that the wheels stop on can still happen. Each pays or costs 5 coins.',
    coins: 20,
    each: (kit, { i, a }) => {
      kit.lastRound([]);
      kit.oneStepFrom(i % 2 ? 'p27' : 'p20', a);
      kit.rig('fortune', (next) => (['own', 'roll', 'shop', 'partner', 'own'] as const).every((fortune, n) => fortuneAt(next[n]) === fortune));
    },
  },
  ...record((Object.keys(EVENTS) as RegionEvent[]).map((event) => [`event-${event}`, eventScenario(event)])),
  'event-push': {
    text: 'A market and a path trap are open already. The first team’s Event is the Lucky stretch, so the market, the older of the two, has to go.',
    coins: 20,
    each: (kit, at) => {
      eventScenario('lucky').each(kit, at);
      if (at.i === 1) kit.effects([{ kind: 'market', team: at.team, until: 2 * kit.teams }, { kind: 'trap', team: at.team, until: 4 * kit.teams }]);
    },
  },
  'event-all': {
    text: 'Everything that can run side by side: the express route and a toll gate, the market and a path trap. They end after rounds 1, 2 and 3. Pawns stand just before each.',
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      kit.put(a, (['p58', 'p20', 'p57', 'p80', 'p19'] as const)[i]);
      kit.put(b, (['p20', 'p58', 'p19', 'p57', 'p80'] as const)[i]);
      if (i !== kit.teams - 1) return;
      kit.effects([{ kind: 'express', team, until: kit.teams }, { kind: 'toll', team, until: 3 * kit.teams }, { kind: 'market', team, until: 2 * kit.teams }, { kind: 'trap', team, until: 3 * kit.teams }]);
    },
  },
  'event-closed-toll': {
    text: 'The road straight on west is shut for the first round, and has a toll gate of the last team. While it is shut nobody pays, and afterwards rivals do.',
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      for (const pawn of [a, b]) kit.put(pawn, 'p58');
      if (i === kit.teams - 1) kit.effects([{ kind: 'toll', team, until: 6 * kit.teams }, { kind: 'closed', team, until: kit.teams }]);
    },
  },
  'event-nothing': {
    text: 'The match has one round. The last team lands on the west Event, and nothing it could bring would make a difference any more.',
    coins: 20,
    each: (kit, { i, a }) => {
      kit.lastRound([]);
      if (i === kit.teams - 1) kit.oneStepFrom(EVENT_SPACES.west, a);
      else kit.oneStepFrom('p43', a);
    },
  },
  'market-prices': {
    text: 'Every team is one step before the market. In the turn order: a Loyalty Card and a sale, a surcharge, a sale, a Loyalty Card, and a shop to miss. The market is as good as any shop for all of these.',
    coins: 20,
    each: (kit, { i, team, a }) => {
      kit.put(a, i % 2 ? 'p80' : 'p20');
      kit.give(a, i === 0 || i === 3 ? [ITEM.loyaltyCard] : []);
      kit.prices(team, [-3, 3, -3, 0, 3][i], i === 4);
      kit.stock('westShop', [ITEM.loadedDice, ITEM.stride, ITEM.shield, ITEM.payday, ITEM.insurance]);
      if (!i) kit.effects([{ kind: 'market', team, until: 3 * kit.teams }]);
    },
  },
};

function record(entries: [string, Scenario][]): Record<string, Scenario> {
  return Object.fromEntries(entries);
}

/** Reads these numbers one after another, as a sequence would give them. */
const from = (next: number[]) => {
  let at = 0;
  return () => next[at++];
};

/** The first team lands in front of the Boss, and its first card is this one. */
function bossScenario(card: BossCard): Scenario {
  const after: Partial<Record<BossCard, string>> = {
    surge: ' The next team is one step from the star.',
    bounty: ' The first team has a star, so it is marked, and the next one is one step from a Duel space.',
  };
  return {
    text: `The first team is one step from the Boss. Pick card 1 and keep it for ${BOSS_CARDS[card].name}.${after[card] ?? ''}`,
    coins: 40,
    each: (kit, { i, team, a, b }) => {
      kit.uneven(team, i);
      if (!i) kit.oneStepFrom('p37', a);
      kit.stars(team, i === (card === 'bounty' ? 0 : 1) || (card === 'robbery' && !i) ? 1 : 0);
      kit.give(b, i % 2 ? [ITEM.rainBoots] : [ITEM.payday, ITEM.shield]);
      if (i === 1 && card === 'surge') {
        kit.star('t7', 15);
        kit.oneStepFrom('t7', a);
      }
      if (i === 1 && card === 'bounty') kit.oneStepFrom('p69', a);
      kit.rig('boss', (next) => dealBoss(from(next))[0] === card);
    },
  };
}

function auctionScenario(penalty: Penalty): Scenario {
  return {
    text: `The first team’s card 1 is the Boss Auction. The lowest bid gets: ${PENALTIES[penalty].name}.`,
    coins: 20,
    each: (kit, at) => {
      bossScenario('auction').each(kit, at);
      kit.rig('auction', (next) => byShare(PENALTIES, from(next)) === penalty);
    },
  };
}

const stopsOn = (trick: Trick, draw: number) => byShare(TRICKS, () => draw) === trick;
function trickScenario(trick: Trick): Scenario {
  return {
    text: `The first team is one step from the Trickster, on the right-hand road at the fork. Its wheel stops on ${TRICKS[trick].name}.`,
    coins: 20,
    each: (kit, { i, a, b }) => {
      if (!i) kit.oneStepFrom('p76', a);
      else kit.put(a, (['p60', 'p43', 'p21', 'p54'] as const)[i - 1]);
      if (i !== 0) kit.put(b, (['p31', 'p46', 'p61', 'p22'] as const)[i - 1]);
      kit.give(b, i ? [ITEM.rainBoots] : [ITEM.shield]);
      kit.rig('trickster', ([first]) => stopsOn(trick, first));
    },
  };
}

const fortuneAt = (draw: number): Fortune => byShare(FORTUNES, () => draw);
function wheelScenario(luck: Luck, fortune: Fortune): Scenario {
  const { name, text } = FORTUNES[fortune][luck];
  return {
    text: `The first team is one step from ${luck === 'lucky' ? 'Lucky' : 'Unlucky'}. Its wheel stops on ${name}: ${text}${fortune === 'shop' ? ' Its other pawn is beside the West shop.' : ''}`,
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      kit.uneven(team, i);
      if (!i) kit.oneStepFrom(luck === 'lucky' ? 'p20' : 'p27', a);
      if (!i && fortune === 'shop') kit.put(b, 'p21');
      kit.give(a, i ? [] : [ITEM.rainBoots, ITEM.payday]);
      kit.rig('fortune', ([first]) => fortuneAt(first) === fortune);
    },
  };
}

/** The first team starts this Event, and the next ones stand where they meet it. */
function eventScenario(event: RegionEvent): Scenario {
  const { region, name, text } = EVENTS[event];
  const near = { east: ['p58', 'p57', 'p58', 'p57'], west: [event === 'trap' ? 'b' : 'p20', 'p19', 'p80', 't2'], hub: ['p60', 'bendW', 'bendE', 'p60'] }[region] as SpaceId[];
  return {
    text: `The first team is one step from the Event of ${REGION_NAMES[region]}, which brings: ${name}. ${text} The next teams are about to meet it.`,
    coins: 20,
    each: (kit, { i, team, a, b }) => {
      kit.uneven(team, i);
      if (i) kit.put(a, near[i - 1]);
      else kit.oneStepFrom(EVENT_SPACES[region], a);
      if (i === 1) kit.put(b, near[0]);
      kit.rig('events', ([first]) => eventsOf(region)[Math.floor(first * eventsOf(region).length)] === event);
    },
  };
}

/** The first Duel or Solo challenge of each team, in the turn order: whether its results fit. */
const results = (...fits: ((draw: number) => boolean)[]) => (next: number[]) => fits.every((f, i) => f(next[i]));
const win = (draw: number) => draw < 0.35;
const lose = (draw: number) => draw >= 0.6;
/** The numbers that pick these for a Duel without coins, whether all four are possible or the last one isn't. */
const SWAP = [0, 0.25];
const TICKET = [0.34, 0.5];
const LEVER = [0.5, 0.66];
const DICE = [0.75, 1];
/** What a Solo challenge pays, by its first number. */
const coinPrize = (draw: number) => draw < 0.5;
const itemPrize = (draw: number) => draw >= 0.5 && draw < 0.9;
const stepPrize = (draw: number) => draw >= 0.9;

/** The first visit of each team in round 1. Every visit takes five numbers. */
const visits = (fits: (draws: number[]) => boolean) => (next: number[]) => [0, 1, 2, 3, 4].every((i) => fits(next.slice(5 * i, 5 * i + 5)));

class Kit {
  constructor(
    private readonly play: Play,
    private readonly streams: StreamState,
  ) {}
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
  /** One step short of a space, with only 1s to roll in round 1. */
  oneStepFrom(space: SpaceId, pawn: number): void {
    this.put(pawn, space, 1);
    this.rig('dice', (next) => next.slice(0, this.teams).every((draw) => draw < 1 / 6));
  }
  stars(team: number, stars: number): void {
    this.play.stars[team] = stars;
  }
  /** How long the match is. */
  rounds(rounds: number): void {
    this.play.totalRounds = rounds;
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
  wallet(team: number, coins: number, creditUsed = false): void {
    this.play.ledger.cash[team] = coins;
    this.play.ledger.creditUsed[team] = creditUsed;
  }
  /** What a turn of round 1 begins with, as if a Duel had just left it behind. */
  prepare(turn: number, what: Consequence): void {
    this.play.prepared.push({ turn, what });
  }
  /** A Price Surge and a Bounty on this team that began earlier, and run through these turns. */
  lasting(marked: number, surge: number, bounty: number): void {
    this.play.surge = { until: surge };
    this.play.bounty = { marked: [marked], until: bounty };
  }
  /** What regional Events left on the board earlier, oldest first. */
  effects(effects: RegionEffect[]): void {
    setEffects(this.play.race, effects);
  }
  /** What the wheel does to this team's prices at its next shop, and whether it has to miss one first. */
  prices(team: number, change: number, miss = false): void {
    this.play.inv.shopChange[team] = change;
    this.play.inv.missShop[team] = miss;
  }
  stock(shop: ShopId, items: ItemId[]): void {
    this.play.inv.shelves[shop] = items.map((id) => ({ id, left: this.teams }));
  }
  /** So that some team leads, and nobody is level with it. */
  uneven(team: number, place: number): void {
    this.play.ledger.cash[team] += 3 * place;
  }
  /** Moves a random sequence to a place where the next numbers fit. They are drawn and used like any others. */
  rig(name: string, fits: (next: number[]) => boolean): void {
    if (!this.streams[name]) this.again(name, fits);
  }
  /** The same, whatever was set before. */
  again(name: string, fits: (next: number[]) => boolean): void {
    for (let value = 0; ; value++) {
      const next = stream({ x: { value, draws: 0 } }, 'x', 0);
      if (fits(Array.from({ length: 40 }, next))) return void (this.streams[name] = { value, draws: 0 });
    }
  }
  /** Earlier round games of one player against one, `games` for each skill, all won by the teams with an even place in the order. */
  history(games: number): void {
    const { opening, ledger, seats, results } = this.play;
    const people = (i: number) => ledger.members[opening.order[i]].map((seat) => seats[seat - 1]);
    for (let i = 0; i < this.teams; i += 2) {
      const [winners, losers] = [people(i), people(i + 1 < this.teams ? i + 1 : 1)];
      winners.forEach((id, n) => {
        for (let skill = 0; skill < LUCK; skill++) for (let k = 0; k < games; k++) results.push({ round: 0, skill, sides: [[id], [losers[n % losers.length]]], won: [0] });
      });
    }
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
export function applyScenario(name: string, play: Play, streams: StreamState): void {
  const { coins, stars, each } = SCENARIOS[name];
  const kit = new Kit(play, streams);
  play.ledger.cash.fill(coins);
  if (stars) play.stars.fill(stars);
  play.opening.order.forEach((team, i) => {
    const [a, b] = play.opening.teams[team].pawns;
    each(kit, { i, team, a, b });
  });
}
