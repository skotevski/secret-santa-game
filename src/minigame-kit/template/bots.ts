import type { Bot } from '../contract';
import { DOORS, type PhoneView, type TvView } from './shared';

/** Watches the TV, remembers the door and picks it. Like people, some are slower, and some look away. */
const bot: Bot<PhoneView, TvView> = ({ draw }) => {
  const thinks = 200 + draw() * 1_000;
  const looksAway = draw() < 0.2;
  let remembered: number | null = null;
  let openedAt: number | null = null;
  let picked = false;
  return ({ t, phone, tv }) => {
    if (!looksAway) remembered = tv.shown ?? remembered;
    if (!phone.open || picked) return null;
    openedAt ??= t;
    if (t < openedAt + thinks) return null;
    picked = true;
    return { door: remembered ?? 1 + Math.floor(draw() * DOORS) };
  };
};

export default bot;
