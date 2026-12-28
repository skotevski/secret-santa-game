import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { available, closeRound, openLedger, post, reserve, type Ledger, type Posting } from '../src/engine/foundation/ledger';
import { moveAt, pairOf, pawnControllers, rollOpening } from '../src/engine/foundation/schedule';
import { stream, type StreamState } from '../src/engine/foundation/streams';

// The frozen Round 39 study. Only tests load it; the game never does.
const study = createRequire(import.meta.url)('../docs/round-39/foundation.cjs');

const ROSTERS = [3, 4, 5, 6, 7, 8, 9, 10, 11].flatMap((players) =>
  ([7, 9, 11].includes(players) ? [false, true] : [false]).map((trio) => ({ players, trio })),
);

describe('schedule matches the Round 39 study', () => {
  it.each(ROSTERS)('$players players, trio $trio', ({ players, trio }) => {
    for (let seed = 1; seed <= 100; seed++) {
      const rounds = 7;
      const streams: StreamState = {};
      const studyStreams = new study.Streams();
      const opening = rollOpening({ players, trio, seed }, streams);
      const plan = study.schedule({ players, trio, seed, rounds }, studyStreams);
      expect(opening.order).toEqual(plan.order);
      expect(streams).toEqual(studyStreams.state);
      opening.teams.forEach((t, i) => {
        const { total, controllers, pawns, dice } = plan.teams[i];
        expect(t).toMatchObject({ total, controllers, pawns });
        expect(t.dice.map((d) => [d.seat, d.face, d.scoring])).toEqual(dice.map((d: any) => [d.player, d.face, d.scoring]));
      });
      for (const { turn, round, team, pawn, player } of plan.turns) {
        expect(moveAt(opening, turn)).toEqual({ turn, round, team, pawn, seat: player });
        for (let t = 0; t < opening.teams.length; t++) {
          expect(pawnControllers(opening, turn, t)).toEqual(study.authority(plan, turn, t).bags);
          expect(pairOf(opening, turn, t)).toEqual(study.authority(plan, turn, t).duel);
        }
      }
    }
  });

  it('refuses rosters nobody approved', () => {
    for (const [players, trio] of [[2, false], [12, false], [4, true], [8, true], [10, true]] as const)
      expect(() => rollOpening({ players, trio, seed: 1 }, {})).toThrow();
  });

  it('rotates a trio A1 B2 C1 A2 B1 C2', () => {
    const opening = rollOpening({ players: 7, trio: true, seed: 37 }, {});
    const [a, b, c] = opening.teams[2].controllers;
    const [one, two] = opening.teams[2].pawns;
    const mine = Array.from({ length: 18 }, (_, i) => moveAt(opening, i + 1)).filter((m) => m.team === 2);
    expect(mine.map((m) => [m.seat, m.pawn])).toEqual([[a, one], [b, two], [c, one], [a, two], [b, one], [c, two]]);
  });
});

describe('ledger matches the Round 39 study', () => {
  const members = [[1, 2], [3, 4], [7, 5, 6]];
  const plan = { teams: members.map((controllers) => ({ controllers })) };

  it('agrees on 200 random sequences of holds, payments, debts and round closes', () => {
    const outcomes = { ok: 0, refused: 0 };
    for (let seed = 1; seed <= 200; seed++) {
      const next = stream({}, 'test', seed * 7919);
      const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
      const mine = openLedger(structuredClone(members), 8);
      const theirs = new study.Ledger(plan, 8);
      for (let step = 0; step < 80; step++) {
        const id = `id${Math.floor(next() * 40)}`;
        const team = pick([0, 1, 2]);
        const seat = pick([...members[team], 1]);
        const amount = Math.floor(next() * 9) - (next() < 0.05 ? 10 : 0);
        const kind = next();
        let here: () => void, there: () => void;
        if (kind < 0.3) {
          here = () => reserve(mine, id, team, seat, amount);
          there = () => theirs.reserve(id, team, seat, amount);
        } else if (kind < 0.95) {
          const reason = pick(['shop', 'duel', 'credit', 'game', 'refund', 'casino']);
          const other = pick([null, 0, 1, 2]);
          const [from, to] = next() < 0.5 ? [team, other] : [other, team];
          const posting: Posting = { id, reason, from, to, amount, principal: next() < 0.2 ? 1 : 0, stake: pick([0, amount]) };
          here = () => post(mine, { ...posting, seat });
          there = () => theirs.post({ ...posting, player: seat });
        } else {
          here = () => closeRound(mine, mine.round);
          there = () => theirs.close(theirs.round);
        }
        const run = (f: () => void) => {
          try {
            f();
            return true;
          } catch {
            return false;
          }
        };
        const ok = run(here);
        expect(ok).toBe(run(there));
        outcomes[ok ? 'ok' : 'refused']++;
        expect(mine.cash).toEqual(theirs.cash);
        expect(mine.creditUsed).toEqual(theirs.used);
        expect(mine.entries).toEqual(theirs.entries);
        expect(members.map((_, t) => available(mine, t))).toEqual(members.map((_, t) => theirs.available(t)));
      }
    }
    // Both branches need real coverage for the agreement to mean anything.
    expect(outcomes.ok).toBeGreaterThan(1000);
    expect(outcomes.refused).toBeGreaterThan(1000);
  });

  it('settles an id once, protects holds and keeps the reason Q365 B needs', () => {
    const l: Ledger = openLedger(structuredClone(members), 15);
    reserve(l, 'bet', 0, 1, 10);
    expect(() => reserve(l, 'other', 0, 2, 6)).toThrow('cannot_afford');
    expect(() => reserve(l, 'bet', 0, 2, 0)).toThrow('not_your_hold');
    expect(() => post(l, { id: 'star', reason: 'star', from: 0, amount: 6 })).toThrow('cannot_afford');
    post(l, { id: 'bet', reason: 'casino', from: 0, amount: 10, stake: 10, seat: 1 });
    expect(() => post(l, { id: 'bet', reason: 'casino', from: 0, amount: 1 })).toThrow('already_settled');
    post(l, { id: 'win', reason: 'casino', to: 0, amount: 20, principal: 10 });
    expect(l.cash[0]).toBe(25);
    expect(l.entries.at(-1)).toMatchObject({ reason: 'casino', fresh: 10 });
  });
});

it('named sequences are independent and resume from saved state', () => {
  const a: StreamState = {};
  const b: StreamState = {};
  stream(a, 'stars', 9)();
  stream(b, 'stars', 9)();
  for (let i = 0; i < 5; i++) stream(a, 'dice', 5)();
  const saved: StreamState = JSON.parse(JSON.stringify(a));
  expect(stream(saved, 'stars', 9)()).toBe(stream(b, 'stars', 9)());
  expect(stream(saved, 'dice', 5)()).toBe(stream(a, 'dice', 5)());
});
