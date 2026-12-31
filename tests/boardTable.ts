import { decide, type Decision } from '../scripts/board/policy';
import { seatChance, viewOf } from '../scripts/board/view';
import { MatchEngine } from '../src/engine/match';
import type { MatchGame } from '../src/engine/minigames';
import type { PlaytestSetup } from '../src/shared/playtest';

/** Whole board tests in memory: the real rules and the real decisions, on a clock that jumps instead of waiting. */

export const boardSetup = (more: Partial<PlaytestSetup> = {}): PlaytestSetup => ({ mode: 'board', game: null, players: 8, bots: 7, trio: false, format: null, rounds: 10, ...more });

export interface Played {
  m: MatchEngine;
  /** Every accepted decision, with the kind of question it answered. */
  made: { player: string; round: number; what: string; option: string; decision: Decision }[];
  refused: { player: string; decision: Decision; error: string }[];
  /** Moments in which nobody had anything to do and only the clock moved on. */
  ticks: number;
}

/** A started board test. Every person is played by the same policy unless a test does it by itself. */
export function openBoard({ seed = 1, games = [], ...more }: Partial<PlaytestSetup> & { seed?: number; games?: MatchGame[] } = {}): MatchEngine {
  const playtest = boardSetup(more);
  const m = new MatchEngine({ roomCode: 'TEST', seed, playtest, games });
  m.setHostConnected(true, 1);
  for (let seat = 1; seat <= playtest.players - playtest.bots; seat++) m.addPlayer(`P${seat}`, 1, `t${seat}`, seat);
  const result = m.hostCommand({ commandId: 'start', command: { type: 'startPlaytest' } }, 1);
  if (!result.ok) throw new Error(result.error);
  for (const id of m.publicState().playtest!.computers) m.setPlayerConnected(id, true, m.clock);
  return m;
}

/** Plays on until `until` says so, or the match is over. `onDecision` comes before each press. If it says false, it stops there with the question still open. */
export function playBoard(m: MatchEngine, { seed = '1', until = () => false, onDecision }: { seed?: string; until?: (m: MatchEngine) => boolean; onDecision?: (m: MatchEngine, player: string, d: Decision) => boolean | void } = {}): Played {
  const played: Played = { m, made: [], refused: [], ticks: 0 };
  const seats = m.publicState().players.map(({ id }, i) => ({ id, done: new Set<string>(), chance: seatChance(seed, i + 1) }));
  let quiet = 0;
  while (m.publicState().phase !== 'finished' && !until(m)) {
    let acted = false;
    /** The next moment at which something can happen. */
    let next = Infinity;
    let s = m.publicState();
    for (const { id, done, chance } of seats) {
      const me = m.privateState(id)!;
      if (!me.actions.length) continue;
      const d = decide(viewOf(s, me, m.clock, done, chance));
      if (!d || done.has(d.key)) continue;
      if ((d.at ?? 0) > m.clock) {
        next = Math.min(next, d.at!);
        continue;
      }
      if (onDecision?.(m, id, d) === false) return played;
      const what = d.command.type === 'answer' ? me.choice!.kind : d.command.type;
      const result = m.playerCommand(id, { commandId: `${id}/${d.key}`, command: d.command }, m.clock);
      if (result.ok) {
        done.add(d.key);
        played.made.push({ player: id, round: s.round, what, option: d.command.type === 'answer' ? d.command.option : '', decision: d });
        acted = true;
        s = m.publicState();
      } else played.refused.push({ player: id, decision: d, error: result.error });
    }
    if (acted) {
      quiet = 0;
      continue;
    }
    if (++quiet > 1_200) throw new Error(`stuck in ${m.publicState().phase} ${JSON.stringify(m.publicState().choice)} waiting for ${m.publicState().waitingFor}`);
    played.ticks++;
    // The clock of the room looks every 100 ms.
    next = Math.min(next, s.endsAt ?? Infinity, s.turn?.readyAt ?? Infinity);
    m.tick(Math.max(m.clock + 100, Number.isFinite(next) ? Math.ceil(next) : 0));
  }
  return played;
}
