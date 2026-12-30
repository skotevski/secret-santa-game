import { MINIGAME_RULES, type MoveAnswer } from '../shared/minigame';
import type { CommandResult, PlayerId } from '../shared/types';
import type { SavedMove } from './attempt';

/**
 * What has arrived for a live minigame and isn't saved yet. Nothing in here has happened, and a crash loses it: nobody has
 * been told otherwise. Everything keeps the time at which it arrived, however long saving takes.
 */
export class Desk<Input extends { now: number }> {
  /** In the order they arrived. One that is sent again waits as well: what it is told may depend on its own time. */
  moves: { move: SavedMove; reply: (answer: MoveAnswer) => void }[] = [];
  /** Pauses, disconnects and whatever the host does. They come last in their millisecond. */
  actions: { input: Input; reply?: (result: CommandResult) => void }[] = [];
  /** Phones or the TV that came or went outside a live minigame, and couldn't be saved. They happen before anything else does. */
  late: Input[] = [];
  /** When a save first failed, and hasn't worked since. */
  private failingSince: number | null = null;
  /** The game stands still after this moment, because saving failed for too long. */
  frozenAt: number | null = null;
  private taken = new Map<PlayerId, number[]>();

  /** Whether this phone may send another one now. Everything it sends counts, also what is sent again. */
  mayTake(player: PlayerId, now: number): boolean {
    const recent = (this.taken.get(player) ?? []).filter((t) => t > now - 1_000);
    const free = recent.length < MINIGAME_RULES.perSecond;
    if (free) recent.push(now);
    this.taken.set(player, recent);
    return free;
  }

  /** Where the next batch has to end, because something else happens then. */
  cut(): { at: number; actions: Desk<Input>['actions']; frozen: boolean } | null {
    const at = Math.min(this.actions[0]?.input.now ?? Infinity, this.frozenAt ?? Infinity);
    return at === Infinity ? null : { at, actions: this.actions.filter((a) => a.input.now === at), frozen: this.frozenAt === at };
  }

  /** Notes how long saving has been failing. */
  watch(now: number): void {
    if (this.failingSince !== null && now - this.failingSince >= MINIGAME_RULES.saveMs) this.frozenAt ??= this.failingSince + MINIGAME_RULES.saveMs;
  }
  failed(now: number): void {
    this.failingSince ??= now;
    this.watch(now);
  }
  saved(): void {
    this.failingSince = null;
  }
  thaw(): void {
    this.failingSince = this.frozenAt = null;
  }

  /** Saving failed the last time, so it is tried again at every look at the clock. */
  get failing(): boolean {
    return this.failingSince !== null;
  }

  get waiting(): boolean {
    return this.moves.length > 0 || this.actions.length > 0 || this.frozenAt !== null;
  }
  /** The first moment at which something that waits can be saved: its own millisecond has to be over. */
  get closesAt(): number | null {
    const first = Math.min(...this.moves.map((m) => m.move.got), ...this.actions.map((a) => a.input.now));
    return first === Infinity ? null : first + 1;
  }
}
