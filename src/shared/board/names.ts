import type { LeverId, SpaceId, SpaceKind, Stop } from './spaces';

/** Plain names for things players see, so nobody ever has to read a space id. */

/** Each way out of a fork. Exits are unique, so the exit alone names the route. */
const ROUTES: Record<SpaceId, string> = {
  p16: 'West road',
  p47: 'Road to the centre',
  p21: 'North, past the west shop',
  p80: 'West bridge',
  p23: 'North road',
  p67: 'Road under the bridge',
  p29: 'Casino road',
  t3: 'Straight past the casino',
  p31: 'East road',
  p71: 'Short cut south',
  p39: 'South road',
  p72: 'Inner road',
  p50: 'East, past the solo space',
  p74: 'South, towards Start',
  p56: 'West, towards the centre',
  p75: 'Back to the east road',
  t6: 'Centre platform',
  G: 'Straight on west',
  p61: 'West, to the bridge lever',
  p76: 'North, past the Trickster',
  p64: 'Straight south',
  p77: 'West bridge',
};
export const routeName = (exit: SpaceId): string => ROUTES[exit] ?? 'This way';

export interface KindInfo {
  name: string;
  text: string;
  /** Has no effect until a later stage of the greybox. */
  later: boolean;
}

export const KINDS: Record<SpaceKind, KindInfo> = {
  blue: { name: 'Blue', text: 'Your team gains 3 coins, or 6 in the last six rounds.', later: false },
  red: { name: 'Red', text: 'Your team loses 3 coins, or 6 in the last six rounds. You never go below zero.', later: false },
  lucky: { name: 'Lucky', text: 'Something good will happen here.', later: true },
  unlucky: { name: 'Unlucky', text: 'Something bad will happen here.', later: true },
  item: { name: 'Item', text: 'Pick a free item. Only your team sees what you can choose from.', later: false },
  event: { name: 'Event', text: 'This will change something nearby.', later: true },
  duel: { name: 'Duel', text: 'You challenge a rival team here.', later: false },
  chance: { name: 'Chance', text: 'Stop the reels to say who gives what to whom. It may not even be your team.', later: false },
  boss: { name: 'Boss', text: 'Pick a hidden card. Most of them hurt, and nothing you carry protects you.', later: false },
  trickster: { name: 'Trickster', text: 'A wheel decides what happens to you.', later: false },
  solo: { name: 'Solo challenge', text: 'You take on a challenge for a prize.', later: false },
};

export const STOP_NAMES: Record<Stop['id'], string> = {
  westShop: 'West shop',
  eastShop: 'East shop',
  southShop: 'South shop',
  casino: 'Casino',
};

export const LEVER_NAMES: Record<LeverId, { name: string; pull: string; effect: string }> = {
  platform: {
    name: 'platform lever',
    pull: 'Turn the platform',
    effect: 'The centre turns a quarter and swaps its exits. Pawns and stars on it ride along.',
  },
  bridge: { name: 'bridge lever', pull: 'Reverse the bridge', effect: 'The west bridge runs the other way.' },
};
