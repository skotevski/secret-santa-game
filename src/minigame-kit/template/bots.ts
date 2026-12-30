import type { Bot } from '../contract';
import { DOORS, type PhoneView } from './shared';

/** Waits a moment, then picks any door. */
const bot: Bot<PhoneView> = ({ mine }, { t, draw }) => (mine !== null || t < 1_000 || draw() < 0.8 ? null : { door: 1 + Math.floor(draw() * DOORS) });

export default bot;
