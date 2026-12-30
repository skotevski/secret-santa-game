import { describe, expect, it } from 'vitest';
import { stream } from '../src/engine/foundation/streams';
import { MatchEngine, type MatchInput, type MatchState } from '../src/engine/match';
import type { MoveAnswer } from '../src/shared/minigame';
import { asGame, gateGame, reload, Round, silently, type Gates } from './roundGames';
import { Table } from './table';

/**
 * The same 40 streams of moves, each saved in one ordered run and then cut into batches in 50 random ways: also between
 * two moves of one millisecond, with failed saves, and with moves that are sent twice.
 */
describe('however it is cut into saves, it is the same game', () => {
  const SECONDS = 5;
  const game = asGame('short', gateGame(4, 1_000), { seconds: SECONDS, skill: 'Reflex', formats: ['individual', 'onePerTeam'] });
  type Event = { got: number; player: string; stretch: number; n: number; at: number; data: unknown; again?: boolean };
  const base = Round.live(Table.open(3, { games: [game], rounds: 1, seed: 5 })).t;
  const start = reload(base.m.checkpoint());
  const zeroAt = start.play!.minigame!.zeroAt!;
  const players = base.pub.minigame!.sides.flat();
  const targets = (start.play!.minigame!.state as Gates).gates;

  /** Everything that can't depend on how it was saved. */
  const essence = (state: MatchState) => {
    const { version: _, quiet: __, ...rest } = state;
    return JSON.stringify(rest);
  };

  function streamOf(seed: number) {
    const draw = stream({}, 'cuts', seed * 7919 + 13);
    const int = (n: number) => Math.floor(draw() * n);
    const pause = seed % 4 === 0 ? null : seed % 4 === 1 ? 3_000 : 1_000 + 50 * int(79);
    const resume = pause === null ? null : pause + 2_000;
    /** The server's time at which the second part begins, less the game's clock there. */
    const shift = pause === null ? 0 : resume! + 3_000 - (pause + 1);
    // In a third of those with a pause, it is because somebody drops out. The host goes on without them, and they come back.
    const away = seed % 4 === 2 ? players[int(players.length)] : null;
    const back = away ? resume! + 3_000 + 50 * int(20) : null;
    const events: Event[] = [];
    const part = (stretch: number, from: number, to: number, add: number) => {
      for (const player of players) {
        let got = 0;
        let n = 0;
        for (let at = from + 100; at <= to; at += 100) {
          // While they are away, every try is refused and its number stays free.
          const isAway = stretch === 2 && player === away && at + add <= back!;
          // Many arrive exactly a second late, in the very millisecond a gate closes.
          got = Math.max(got, at + (draw() < 0.2 ? 1_000 : 50 * int(5)));
          const x = Math.min(1, targets[Math.min(3, Math.max(0, Math.ceil(at / 1_000) - 1))] + (draw() < 0.2 ? 0.2 : 0));
          const event = { got: got + add, player, stretch, n: isAway ? n + 1 : ++n, at, data: { x } };
          events.push(event);
          if (draw() < 0.1) events.push({ ...event, got: event.got + 50 * int(6), again: true });
        }
      }
    };
    part(1, 0, SECONDS * 1_000, 0);
    if (pause !== null) part(2, pause, SECONDS * 1_000, shift);
    return { pause, resume, away, back, events: events.map((e, i) => ({ e, i })).sort((a, b) => a.e.got - b.e.got || a.i - b.i).map(({ e }) => e), end: SECONDS * 1_000 + 1_000 + shift };
  }

  function run({ pause, resume, away, back, events, end }: ReturnType<typeof streamOf>, cuts: (() => number) | null) {
    const m = new MatchEngine({ roomCode: 'TEST', seed: 5, state: reload(start), games: [game] });
    const journal: MatchInput[] = [];
    let failing = false;
    let failedSince = -Infinity;
    let failed = 0;
    m.onSave = (input) => {
      if (failing) { failed++; throw new Error('disk full'); }
      journal.push(reload(input));
    };
    const answers = new Array<MoveAnswer | null>(events.length).fill(null);
    const tick = (t: number) => {
      failing = !!cuts && cuts() < 0.2 && (failedSince === -Infinity || t - failedSince < 400);
      if (failing && failedSince === -Infinity) failedSince = t;
      m.tick(zeroAt + t);
      if (!failing) failedSince = -Infinity;
      failing = false;
    };
    let next = 0;
    const last = end + 1_300;
    for (let t = 50; t <= last; t += 50) {
      if (cuts && (cuts() < 0.4 || t - failedSince >= 400)) tick(t);
      const same: (() => void)[] = [];
      const from = next;
      while (next < events.length && events[next].got <= t) next++;
      // Moves of one player stay in order, as on a real connection. Everything else comes in any order.
      const queues = players.map((p) => events.slice(from, next).map((e, i) => ({ e, i: from + i })).filter(({ e }) => e.player === p));
      while (queues.some((q) => q.length)) {
        const full = queues.filter((q) => q.length);
        const { e, i } = full[cuts ? Math.floor(cuts() * full.length) : 0].shift()!;
        same.push(() => m.receive(e.player, { round: 1, attempt: 1, stretch: e.stretch, n: e.n, at: e.at, data: e.data }, zeroAt + t, (a) => (answers[i] = a)));
      }
      const add = (act: () => void) => same.splice(cuts ? Math.floor(cuts() * (same.length + 1)) : same.length, 0, act);
      const host = (type: string, more = {}) => add(() => m.hostCommand({ commandId: type, command: { type, ...more } }, zeroAt + t));
      const here = (connected: boolean) => add(() => m.setPlayerConnected(away!, connected, zeroAt + t));
      if (t === pause) away ? here(false) : host('pause');
      if (t === resume) away ? host('minigameWithout', { round: 1, attempt: 1, playerIds: [away] }) : host('resume');
      if (t === back) here(true);
      for (const act of same) {
        act();
        if (cuts && cuts() < 0.2) tick(t);
      }
      // The host sees that it is paused long before continuing.
      if (t === pause) m.tick(zeroAt + t + 1);
      // The countdown ends at its own moment in every run.
      if (m.publicState().phase === 'contest' && m.publicState().endsAt === zeroAt + t && m.publicState().minigame!.stage === 'countdown') while (m.publicState().minigame!.stage === 'countdown') tick(t);
    }
    // A first save that works, the reveal, the prize and the end of the match.
    m.tick(zeroAt + last + 1);
    expect(m.publicState().minigame?.stage).toBe('locked');
    m.tick(zeroAt + last + 20_000);
    expect(m.publicState().phase).toBe('scheduledGame');
    m.tick(zeroAt + last + 40_000);
    return { state: m.checkpoint(), journal, answers, failed };
  }

  const met = { cases: 0, failed: 0, onEdge: 0, refused: 0, paused: 0, away: 0 };
  it.each([0, 1, 2, 3])('streams %# of 4', (part) => {
    silently(() => {
      for (let seed = part * 10; seed < part * 10 + 10; seed++) {
        const events = streamOf(seed);
        met.onEdge += events.events.filter((e) => e.got % 1_000 === 0).length;
        if (events.pause !== null) met.paused++;
        const want = run(events, null);
        met.away += want.answers.filter((a) => a && !a.ok && /away/.test(a.error)).length;
        met.refused += want.answers.filter((a) => a && !a.ok).length;
        expect(want.answers.every(Boolean), `stream ${seed}`).toBe(true);
        for (let cut = 0; cut < 50; cut++) {
          const label = `stream ${seed}, cut ${cut}`;
          const got = run(events, stream({}, 'cut', seed * 104_729 + cut * 31 + 7));
          expect(essence(got.state), label).toBe(essence(want.state));
          expect(got.answers, label).toEqual(want.answers);
          met.failed += got.failed;
          met.cases++;
          // What was written down gives the same game, without any of the timing.
          const again = new MatchEngine({ roomCode: 'TEST', seed: 5, state: reload(start), games: [game] });
          for (const input of got.journal) expect(again.apply(input), label).toEqual({ ok: true });
          expect(JSON.stringify(again.checkpoint()), label).toBe(JSON.stringify(got.state));
        }
      }
    });
  }, 60_000);

  it('met what it is about', () => {
    expect(met.cases).toBe(2_000);
    expect(met.paused).toBe(30);
    expect(met.away).toBeGreaterThan(10);
    expect(Math.min(met.failed, met.onEdge, met.refused), JSON.stringify(met)).toBeGreaterThan(200);
  });
});
