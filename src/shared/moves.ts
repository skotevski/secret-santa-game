import type { MatchPublicMinigame, MinigameMove, MinigamePhone, MoveAnswer } from './minigame';

/**
 * Hands in the moves of one player: numbers them, sends them again until the match has answered, and forgets the ones
 * from before a pause. Phones and computer players use the same one.
 */

/** Sent again after this long without an answer. A move may arrive a second late, so there is time for a few tries. */
export const RESEND_MS = 300;

/** What became of the last move, for the person who made it. */
export type MoveStatus =
  | { state: 'none' }
  | { state: 'sending' }
  | { state: 'saved' }
  /** `error` is the match's reason, or `stopped` if a pause came first. With `saved` it can also be any word of the game's own. */
  | { state: 'refused'; error: string; saved?: true };

// These are the match's own words. A game may use the same ones, and then the answer says that it is saved.
/** The match didn't use up the number, and the same move can still count. */
const LATER = ['slow_down', 'save_failed'];
/** The match didn't use up the number, and this move never counts. */
const NEVER = ['malformed', 'too_long'];
/** It belongs to something that is over. */
const OVER = ['stale', 'not_started', 'locked', 'already_settled', 'game_failed', 'away', 'not_playing'];

interface Waiting {
  move: MinigameMove;
  sentAt: number;
}

export class MoveSender {
  private stretch: { round: number; attempt: number; stretch: number } | null = null;
  private live = false;
  private next = 1;
  private waiting: Waiting[] = [];
  private current: MoveStatus = { state: 'none' };

  /** `emit` sends one move and reports the answer, if one comes. `changed` hears whenever `status` is another. */
  constructor(
    private readonly emit: (move: MinigameMove, answer: (answer: MoveAnswer) => void) => void,
    private readonly changed: () => void = () => {},
  ) {}

  get status(): MoveStatus {
    return this.current;
  }

  private say(status: MoveStatus): void {
    if (JSON.stringify(status) === JSON.stringify(this.current)) return;
    this.current = status;
    this.changed();
  }

  /** Call this with everything the match sends. */
  update(mg: MatchPublicMinigame | null, phone: MinigamePhone | null): void {
    const old = this.stretch;
    const same = mg && old && mg.round === old.round && mg.attempt === old.attempt && mg.stretch === old.stretch;
    if (!same) {
      const sameAttempt = mg && old && mg.round === old.round && mg.attempt === old.attempt;
      this.stretch = mg && { round: mg.round, attempt: mg.attempt, stretch: mg.stretch };
      this.next = (phone?.last ?? 0) + 1;
      const lost = this.waiting.length > 0;
      this.waiting = [];
      if (!sameAttempt) this.say({ state: 'none' });
      // Nobody can tell whether it arrived in time. The game's own screen shows what counted.
      else if (lost) this.say({ state: 'refused', error: 'stopped' });
    }
    this.live = mg?.stage === 'live' && !!phone?.playing;
    // After a reload, this phone has made moves that this page knows nothing about.
    if (phone && !this.waiting.length) this.next = Math.max(this.next, phone.last + 1);
  }

  /** Makes a move. `at` is the time on the game's clock. Does nothing while the game stands still. */
  send(data: unknown, at: number, now: number): void {
    if (!this.live || !this.stretch) return;
    const entry = { move: { ...this.stretch, n: this.next++, at: Math.max(0, Math.round(at)), data }, sentAt: now };
    this.waiting.push(entry);
    this.say({ state: 'sending' });
    this.post(entry, now);
  }

  /** Call this a few times a second. Everything unanswered goes out again, always in the same order. */
  tick(now: number): void {
    if (!this.waiting.length || now - this.waiting[0].sentAt < RESEND_MS) return;
    // Never more at once than the match takes from one phone.
    for (const entry of this.waiting.slice(0, 4)) this.post(entry, now);
  }

  private post(entry: Waiting, now: number): void {
    entry.sentAt = now;
    const { n } = entry.move;
    this.emit(entry.move, (answer) => {
      // Answered before, given another number since, or from before a pause.
      if (this.waiting.includes(entry) && entry.move.n === n) this.hear(entry, answer);
    });
  }

  private hear(entry: Waiting, answer: MoveAnswer): void {
    const drop = () => void (this.waiting = this.waiting.filter((w) => w !== entry));
    const settled = (status: MoveStatus) => {
      drop();
      this.say(this.waiting.length ? { state: 'sending' } : status);
    };
    if (answer.ok) return settled({ state: 'saved' });
    const { error } = answer;
    if (answer.saved) return settled({ state: 'refused', error, saved: true });
    if (LATER.includes(error)) return;
    if (error === 'gap') return this.renumber(answer.send ?? 1);
    if (NEVER.includes(error)) {
      const from = entry.move.n;
      settled({ state: 'refused', error });
      return this.renumber(from, from);
    }
    if (OVER.includes(error)) {
      this.waiting = [];
      return this.say({ state: 'refused', error });
    }
    settled({ state: 'refused', error });
  }

  /** The match waits for number `n`, so the first move from `after` on gets it, and the rest follow. They go out with the next tick. */
  private renumber(n: number, after = 0): void {
    const later = this.waiting.filter((w) => w.move.n >= after);
    // One of these is number n, and has got lost on the way.
    if (later.some((w) => w.move.n === n)) {
      for (const w of later) w.sentAt = -Infinity;
      return;
    }
    later.forEach((w, i) => {
      w.move = { ...w.move, n: n + i };
      w.sentAt = -Infinity;
    });
    this.next = n + later.length;
  }
}
