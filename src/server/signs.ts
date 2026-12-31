import { MINIGAME_RULES } from '../shared/minigame';
import type { PlayerId } from '../shared/types';

/** The room looks ten times a second. After a longer gap than this it was the laptop that stood still, not the phones. */
const STALL_MS = 300;

/**
 * Notices a phone that has gone quiet during a minigame while its connection still looks open, for instance because
 * somebody locked it. All times are the server's.
 */
export class SignsOfLife {
  private heard = new Map<PlayerId, number>();
  private silent = new Set<PlayerId>();
  private looked: number | null = null;

  /** This phone was just heard. Returns true if it had gone quiet. */
  hear(id: PlayerId, now: number): boolean {
    this.heard.set(id, now);
    return this.silent.delete(id);
  }

  /** Its connection closed, so there is nothing to listen for any more. */
  forget(id: PlayerId): void {
    this.heard.delete(id);
    this.silent.delete(id);
  }

  /** `watched` are the connected phones that a running minigame needs, or null while none runs. */
  look(now: number, watched: readonly PlayerId[] | null): { gone: PlayerId[]; back: PlayerId[] } {
    if (!watched) {
      const back = [...this.silent];
      this.heard.clear();
      this.silent.clear();
      this.looked = null;
      return { gone: [], back };
    }
    const stalled = this.looked === null ? 0 : now - this.looked;
    this.looked = now;
    const gone: PlayerId[] = [];
    for (const id of watched) {
      // From when it is first needed, a phone has as long as at any other time.
      let last = this.heard.get(id) ?? now;
      // What they sent meanwhile is still waiting to be read.
      if (stalled > STALL_MS) last = Math.min(now, last + stalled);
      this.heard.set(id, last);
      if (now - last < MINIGAME_RULES.silentMs || this.silent.has(id)) continue;
      this.silent.add(id);
      gone.push(id);
    }
    return { gone, back: [] };
  }
}
