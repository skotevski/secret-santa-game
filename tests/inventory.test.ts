import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { drawFree, stockFor, uniform } from '../src/engine/foundation/inventory';
import { worthHaving } from '../src/engine/worth';
import { farSites, openRace } from '../src/engine/foundation/race';
import { moveAt, rollOpening } from '../src/engine/foundation/schedule';
import { stream } from '../src/engine/foundation/streams';
import { stepsFor } from '../src/engine/powers';
import { STAR_SITES } from '../src/shared/board';
import { COMMON_ITEMS, isPowerful, ITEM, ITEM_RULES, ITEMS, NOT_YET, SHELVES, SHOPS, tierOf } from '../src/shared/items';
import { ROSTERS, Table } from './table';

// The verified study, read only. Production code never imports it.
const require = createRequire(import.meta.url);
const historical = require('../docs/round-39/historical.cjs');
const study = historical(40);
const { finalRoll } = require('../docs/round-39/board.cjs');
const { schedule, Streams } = require('../docs/round-39/foundation.cjs');
const { Inventory } = require('../docs/round-39/inventory.cjs');

const swallow = (id: number, list: readonly number[]) => list.includes(id);

describe('the approved catalogue', () => {
  it('has the names, kinds and prices of the design', () => {
    expect(ITEMS.map((i) => [i.name, i.type, i.price])).toEqual(study.goods.map(([name, type, price]: [string, string, number]) => [name, type.toLowerCase(), price]));
    for (const { id } of ITEMS) {
      expect(isPowerful(id)).toBe(study.isRare(id));
      const copies = COMMON_ITEMS.includes(id) ? Infinity : isPowerful(id) ? ITEM_RULES.lateCopies : ITEM_RULES.copies;
      expect(copies).toBe(study.shelfCount(id));
    }
    expect([...COMMON_ITEMS, ...Object.values(SHELVES).flat()].sort((a, b) => a - b)).toEqual(ITEMS.map((i) => i.id));
  });

  it.each([10, 20, 32, 40, 58, 100])('puts out the same stock as the study over %i rounds', (rounds) => {
    for (let seed = 1; seed <= 60; seed++)
      for (let round = 1; round <= rounds; round++)
        SHOPS.forEach((shop, region) => {
          const theirs = study.stockFor(region, round, rounds, seed);
          expect(stockFor(shop, round, rounds, seed, [])).toEqual(theirs);
          const ours = stockFor(shop, round, rounds, seed);
          // Safety Net is drawn again. Any shelf without it is untouched.
          if (!theirs.some((id: number) => swallow(id, NOT_YET))) expect(ours).toEqual(theirs);
          expect(ours.some((id) => swallow(id, NOT_YET))).toBe(false);
          expect(new Set(ours).size).toBe(5);
        });
  });

  it('keeps one shelf for four rounds, shares two common items, and unlocks stronger items over time', () => {
    for (let round = 1; round <= 40; round++) {
      const [w, e, s] = SHOPS.map((shop) => stockFor(shop, round, 40, 7));
      expect(e.slice(0, 2)).toEqual(w.slice(0, 2));
      expect(s.slice(0, 2)).toEqual(w.slice(0, 2));
      if (round % 4 !== 1) expect(w).toEqual(stockFor('westShop', round - 1, 40, 7));
      const best = Math.max(...[...w, ...e, ...s].map((id) => tierOf(id) ?? 0));
      expect(best).toBe(round <= 16 ? 0 : round <= 28 ? 1 : 2);
    }
  });

  it('draws the same free items as the study, with the same chances for teams that trail', () => {
    for (const behind of [0, 1, 2, 5])
      for (let seed = 1; seed <= 200; seed++)
        for (const round of [1, 13, 14, 15, 27, 28, 40]) {
          const [ours, theirs] = [0, 1].map(() => stream({}, 'items', seed * 761 + 2359));
          const expected = study.drawItems(round, 40, theirs, behind, 1.5);
          const got = drawFree({ round, rounds: 40, behind }, ours);
          expect(got).toHaveLength(3);
          expect(new Set(got).size).toBe(3);
          if (!expected.some((id: number) => swallow(id, NOT_YET))) expect(got).toEqual(expected);
          else expect(got.some((id) => swallow(id, NOT_YET))).toBe(false);
        }
  });

  it('draws again for items that are no use any more, and offers fewer when too few are left', () => {
    const draw = () => stream({}, 'items', 5);
    const only = [0, 2, 24];
    expect(drawFree({ round: 40, rounds: 40, behind: 0 }, draw(), (id) => only.includes(id)).sort((a, b) => a - b)).toEqual(only);
    expect(drawFree({ round: 40, rounds: 40, behind: 0 }, draw(), (id) => id === 2)).toEqual([2]);
    expect(drawFree({ round: 40, rounds: 40, behind: 0 }, draw(), () => false)).toEqual([]);
  });
});

describe('rules shared with the study', () => {
  it.each(ROSTERS)('agrees on which items can still be used, except where counting turns isn’t enough: %i players (trio: %s)', (players, trio) => {
    const seed = 3;
    const plays = [1, 2, 6, 10].map((rounds) => ({ rounds, base: Table.open(players, { trio, rounds, seed }).play }));
    // Decided by what this walk can reach, or by who can still attack. tests/stage4Review.test.ts has those cases.
    const byWalk: number[] = [ITEM.rainBoots, ITEM.payday, ITEM.loyaltyCard, ITEM.counterfeit, ITEM.shield, ITEM.insurance];
    for (const { rounds, base } of plays) {
      const plan = schedule({ players, trio, rounds, seed }, new Streams());
      const inv = new Inventory(plan, null, plan.teams.flatMap(() => [[], []]), seed);
      for (let turn = 1; turn <= plan.turns.length; turn++) {
        const move = plan.turns[turn - 1];
        expect(moveAt(base.opening, turn)).toMatchObject({ team: move.team, pawn: move.pawn, round: move.round });
        Object.assign(inv, { move, stepsLeft: 0, arrivalKind: 'item' });
        const play = { ...base, turn: { ...base.turn, turnId: turn, stepsLeft: 0 } };
        // Every pawn has walked by now.
        play.race = { ...play.race, trails: play.race.trails.map(() => ['p46', 'A']) };
        const later = plan.turns.slice(turn);
        const own = later.find((m: { team: number }) => m.team === move.team);
        for (const { id, name } of ITEMS) {
          const label = `${name}, turn ${turn} of ${rounds} rounds`;
          const ours = worthHaving(play, id);
          if (NOT_YET.includes(id)) expect(ours, label).toBe(false);
          // The study asked for a whole round after the trap. One later rival is enough.
          else if (id === ITEM.sabotage) expect(ours, label).toBe(!!own && later.some((m: { turn: number; team: number }) => m.turn > own.turn && m.team !== move.team));
          // Nobody has a star, an item or enough coins here, so tests/stage4Review.test.ts covers this one.
          else if (id === ITEM.insurance) continue;
          else if (own || !byWalk.includes(id)) expect(ours, label).toBe(!!inv.usableLater(id));
        }
      }
    }
  });

  it('works out a roll in the agreed order: die, bonuses, cap, and at least one step (Q251)', () => {
    for (let face = 1; face <= 6; face++)
      for (let bonus = -4; bonus <= 10; bonus++)
        for (const capped of [false, true]) expect(stepsFor({ face, bonus, capped })).toBe(finalRoll(face, { bonus, cap: capped }));
    // A Tripwire's cap survives a Relay Baton.
    expect(stepsFor({ face: 2, bonus: 4, capped: true })).toBe(3);
  });

  it('finds the same places for a Star Signal on every version of the board', () => {
    const race = openRace(4, 1, {});
    let least = Infinity;
    for (const quarter of [0, 1])
      for (const bridgeReversed of [false, true])
        for (const site of STAR_SITES)
          for (const next of STAR_SITES.filter((x) => x !== site)) {
            Object.assign(race.board, { quarter, bridgeReversed });
            Object.assign(race.star, { site, next });
            const place = (space: string) => (quarter ? study.rotateSpace(space, 0) : space);
            const theirs = study.signalSites(study.boards[quarter | (bridgeReversed ? 2 : 0)], STAR_SITES.map(place), place(site), place(next));
            const ours = farSites(race, ITEM_RULES.signalSteps);
            expect(ours.map(place)).toEqual(theirs);
            least = Math.min(least, ours.length);
          }
    expect(least).toBeGreaterThan(0);
  });

  it('draws whole numbers evenly', () => {
    const draw = stream({}, 'x', 1);
    const counts = Array(5).fill(0);
    for (let i = 0; i < 50_000; i++) counts[uniform(draw, 2, 6) - 2]++;
    for (const n of counts) expect(n / 10_000).toBeCloseTo(1, 1);
  });
});
