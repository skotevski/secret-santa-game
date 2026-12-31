import { randomUUID } from 'node:crypto';
import type { Socket } from 'socket.io-client';
import type { Bot } from '../../src/minigame-kit/contract';
import { GREYBOX_EV, type MatchPublicState, type MatchSnapshot } from '../../src/shared/match';
import { BOT_STEPS, type BotStep } from '../../src/shared/playtest';
import { EV, type CommandResult } from '../../src/shared/types';
import { connectSeat, minigameSeat, type BotOptions } from '../gameBots';
import { decide, plain, type Decision } from './policy';
import type { View } from './outlook';
import { seatChance, viewOf } from './view';

/**
 * Plays one seat of a board test over an ordinary connection. `policy.ts` says what to do. This says when, sends it, and
 * sees to it that it arrives exactly once: it looks again right before sending, repeats a lost message under the same id,
 * and tells the host if it can't get on.
 */

/** Only how long a computer player thinks. The match's own clock, its animations and everybody's time to react never change. */
export type Speed = 'realistic' | 'fast' | 'instant';
export const SPEEDS: Record<Speed, { think: [number, number]; watch: [number, number]; endsTurn: boolean }> = {
  /** `think` is for its own decisions and `watch` for bets and bids, in ms. */
  realistic: { think: [1_500, 3_500], watch: [2_500, 6_000], endsTurn: false },
  fast: { think: [350, 800], watch: [800, 2_000], endsTurn: true },
  instant: { think: [0, 0], watch: [0, 0], endsTurn: true },
};
/** The pawn that is about to walk waits this much longer, so a teammate can still pass it something. */
const FOR_TEAMMATE = 250;

export const RUNNER = {
  lookMs: 100,
  /** How long an answer may take before it is sent again under the same id. */
  ackMs: 4_000,
  /** After this many refusals in the same situation it gives the safest answer instead. */
  plainAfter: 2,
  /** After this many attempts in the same situation, refused or lost and whatever it tried, the host hears of it, and it only tries now and then. */
  stuckAfter: 5,
  againMs: 400,
  stuckEveryMs: 10_000,
  /** An accepted decision that is still being asked after this long. */
  echoMs: 6_000,
};

export interface BoardBotOptions extends Pick<BotOptions, 'url' | 'key' | 'n' | 'seed' | 'onMove'> {
  speed: Speed;
  /** The strategy for each minigame, by id. */
  botFor: (game: string) => Bot<any, any> | null;
  /** For tests and the summary at the end. */
  onEvent?: (event: BotEvent) => void;
  /** Once it has its seat, with what the whole room can see. */
  onSeated?: (s: MatchPublicState) => void;
  /** For tests. */
  think?: (view: View) => Decision | null;
}
export type BotEvent = { n: number } & (
  | { type: 'done'; decision: Decision }
  | { type: 'refused'; decision: Decision; error: string }
  | { type: 'lost'; decision: Decision }
  | { type: 'failed'; error: unknown }
  | { type: 'stuck'; step: BotStep | null }
);

interface Job {
  key: string;
  due: number;
  sending: boolean;
  /** The last one that got no answer. It may have counted. */
  unsure: { commandId: string; text: string } | null;
}

/**
 * What went wrong since anything last changed for this seat. It belongs to the situation and not to one press, because a
 * computer player that gives a safer answer instead is still held up by the same thing.
 */
interface Trouble {
  at: string;
  attempts: number;
  refusals: number;
  /** Nothing is sent before this. */
  until: number;
}
const noTrouble = (at = ''): Trouble => ({ at, attempts: 0, refusals: 0, until: 0 });
/** Everything that says what is being asked of this seat, and nothing about how it might answer. */
const situationOf = ({ public: s, me }: Extract<MatchSnapshot, { kind: 'player' }>): string =>
  JSON.stringify([s.phase, s.round, s.turn?.turnId, s.turn?.again, s.minigame?.attempt, s.betting?.id, me.actions, me.choice?.id, me.openingDie, me.auction?.id, me.sending?.choiceId]);

export function startBoardBot({ url, key, n, seed, speed, botFor, onMove, onEvent = () => {}, onSeated, think = decide }: BoardBotOptions): { stop: () => void; socket: Socket } {
  const pace = SPEEDS[speed];
  const chance = seatChance(seed, n);
  let done = new Set<string>();
  let doneAt = 0;
  let job: Job | null = null;
  let trouble = noTrouble();
  let stuck: { step: BotStep; on: string | undefined } | null = null;
  let stopped = false;
  let seated = false;
  let soon: ReturnType<typeof setTimeout> | null = null;

  const seat = connectSeat({
    url,
    key,
    n,
    // Another room, or no seat yet. Nothing from before may reach it.
    onForget: () => {
      game.forget();
      done = new Set();
      job = null;
      trouble = noTrouble();
      stuck = null;
      seated = false;
    },
  });
  const { socket, serverNow } = seat;
  const game = minigameSeat(seat, { n, seed, botFor, onMove });

  const report = (step: BotStep | null) => {
    if (step === null ? !stuck : stuck?.step === step && stuck.on === socket.id) return;
    if (step !== stuck?.step) onEvent({ n, type: 'stuck', step });
    stuck = step && { step, on: socket.id };
    socket.emit(GREYBOX_EV.stuck, step);
  };
  /** What the host may be told: which kind of thing, and never what about. Bets, bids and favours hold nobody up. */
  const stepOf = ({ must, command: { type } }: Decision): BotStep | null => (!must ? null : Object.hasOwn(BOT_STEPS, type) ? (type as BotStep) : 'answer');

  const look = (now: number, carefully: boolean): Decision | null => {
    const { snap } = seat;
    if (snap?.kind !== 'player') return null;
    const view = viewOf(snap.public, snap.me, now, done, chance);
    const safe = carefully ? plain(view) : null;
    if (safe) return safe;
    try {
      const decision = think(view);
      // Only what holds the match up is worth another try. A chance isn't.
      if (carefully && !decision?.must) return null;
      return decision?.command.type === 'endTurn' && !pace.endsTurn ? null : decision;
    } catch (error) {
      onEvent({ n, type: 'failed', error });
      return plain(view);
    }
  };

  const delayOf = ({ key: what, command: { type }, at }: Decision): number => {
    if (at !== undefined) return Math.max(0, at - serverNow());
    const [least, most] = ['bet', 'cancelBet', 'bid'].includes(type) ? pace.watch : pace.think;
    const { snap } = seat;
    const mate = snap?.kind === 'player' && snap.me.choice?.kind === 'walk' && snap.me.bags.some((b) => b.playerId !== snap.me.playerId && b.items.length) ? FOR_TEAMMATE : 0;
    return least + (most - least) * chance(`delay/${what}`) + (type === 'sendItem' ? 0 : mate);
  };

  const step = () => {
    if (stopped) return;
    const { snap } = seat;
    // After a lost connection it waits for a new message, and then decides anew.
    if (!seat.fresh || snap?.kind !== 'player') return;
    if (!seated) onSeated?.(snap.public);
    seated = true;
    if (snap.public.minigame) game.think(snap);
    if (job?.sending) return;
    const at = situationOf(snap);
    if (trouble.at !== at) {
      trouble = noTrouble(at);
      report(null);
    }
    const decision = look(serverNow(), trouble.refusals >= RUNNER.plainAfter);
    if (!decision) {
      job = null;
      return report(null);
    }
    const now = performance.now();
    if (done.has(decision.key)) {
      job = null;
      // Accepted, and the news of it is on its way. If it never comes, it asks how things stand and tries once more.
      if (now - doneAt < RUNNER.echoMs) return;
      done.delete(decision.key);
      doneAt = now;
      socket.emit(EV.sync);
      return;
    }
    // Another answer to the same thing has to wait as long as the last one would have.
    if (job?.key !== decision.key) job = { key: decision.key, due: Math.max(now + delayOf(decision), trouble.until), sending: false, unsure: null };
    if (now < job.due) {
      // More exact than the next look, which matters for a reel.
      soon ??= setTimeout(() => {
        soon = null;
        step();
      }, Math.min(RUNNER.lookMs, job.due - now));
      return;
    }
    // A reel that has to come round once more.
    const early = (decision.at ?? 0) - serverNow();
    if (early > RUNNER.lookMs) return void (job.due = now + early);
    void send(job, decision);
  };

  const send = async (mine: Job, decision: Decision) => {
    const text = JSON.stringify(decision.command);
    // The same press again keeps its id, so it can never count twice. A different one is a new press.
    const commandId = mine.unsure?.text === text ? mine.unsure.commandId : `bot-${randomUUID()}`;
    mine.sending = true;
    trouble.attempts++;
    mine.unsure = { commandId, text };
    const result: CommandResult | null = await socket.timeout(RUNNER.ackMs).emitWithAck(EV.command, { commandId, command: decision.command }).catch(() => null);
    mine.sending = false;
    // Meanwhile it may have been moved to another room.
    if (job !== mine || stopped) return;
    if (result?.ok) {
      done.add(mine.key);
      doneAt = performance.now();
      job = null;
      trouble = noTrouble();
      onEvent({ n, type: 'done', decision });
      return report(null);
    }
    const now = performance.now();
    const often = trouble.attempts >= RUNNER.stuckAfter;
    mine.due = trouble.until = now + (often ? RUNNER.stuckEveryMs : RUNNER.againMs * trouble.attempts);
    if (result) {
      mine.unsure = null;
      trouble.refusals++;
      onEvent({ n, type: 'refused', decision, error: result.error ?? 'unknown' });
      // Only a chance that has passed.
      if (!decision.must && trouble.refusals >= RUNNER.plainAfter) {
        done.add(mine.key);
        doneAt = now;
      }
    } else onEvent({ n, type: 'lost', decision });
    const step = stepOf(decision);
    if (often && step) report(step);
  };

  const timer = setInterval(step, RUNNER.lookMs);
  return {
    socket,
    stop: () => {
      stopped = true;
      clearInterval(timer);
      if (soon) clearTimeout(soon);
      seat.stop();
    },
  };
}
