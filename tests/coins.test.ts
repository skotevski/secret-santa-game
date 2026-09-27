import { describe, expect, it } from 'vitest';
import { coinGains, coinLosses } from '../src/client/board/coins';

const players = [
  { id: 'ana', teamId: 'red' },
  { id: 'ben', teamId: 'red' },
  { id: 'cai', teamId: 'blue' },
  { id: 'dee', teamId: 'blue' },
];

describe('coinGains', () => {
  it('gives a coin-space gain to the player who just moved, after their hops', () => {
    const teams = [
      { id: 'red', coins: 13 },
      { id: 'blue', coins: 10 },
    ];
    expect(coinGains({ red: 10, blue: 10 }, teams, players, 'ana')).toEqual([
      { teamId: 'red', amount: 3, playerIds: ['ana'], afterMove: true },
    ]);
  });

  it('shares other gains (minigame rewards) across every team that earned them', () => {
    const teams = [
      { id: 'red', coins: 15 },
      { id: 'blue', coins: 15 },
    ];
    expect(coinGains({ red: 10, blue: 10 }, teams, players, null)).toEqual([
      { teamId: 'red', amount: 5, playerIds: ['ana', 'ben'], afterMove: false },
      { teamId: 'blue', amount: 5, playerIds: ['cai', 'dee'], afterMove: false },
    ]);
  });

  it('does not credit the mover with another team’s gain', () => {
    expect(coinGains({ red: 10, blue: 10 }, [{ id: 'blue', coins: 15 }], players, 'ana')).toEqual([
      { teamId: 'blue', amount: 5, playerIds: ['cai', 'dee'], afterMove: false },
    ]);
  });

  it('ignores losses, unchanged teams and teams with no earlier snapshot', () => {
    const teams = [
      { id: 'red', coins: 0 },
      { id: 'blue', coins: 10 },
      { id: 'green', coins: 25 },
    ];
    expect(coinGains({ red: 10, blue: 10 }, teams, players, 'ana')).toEqual([]);
  });
});

describe('coinLosses', () => {
  it('attributes a coin-space-style loss to the mover, on their own team', () => {
    const teams = [
      { id: 'red', coins: 7 },
      { id: 'blue', coins: 10 },
    ];
    expect(coinLosses({ red: 10, blue: 10 }, teams, players, 'ana', false)).toEqual([
      { teamId: 'red', amount: 3, playerIds: ['ana'], afterMove: true },
    ]);
  });

  it('never fires for a star purchase (a drop while the previous snapshot was a star decision)', () => {
    const teams = [{ id: 'red', coins: 0 }];
    expect(coinLosses({ red: 8 }, teams, players, 'ana', true)).toEqual([]);
  });

  it('ignores gains, teams the mover is not on, and drops with no mover', () => {
    const teams = [
      { id: 'red', coins: 10 },
      { id: 'blue', coins: 7 },
    ];
    // ana is on red, which gained; blue dropped but ana isn't on it.
    expect(coinLosses({ red: 10, blue: 10 }, teams, players, 'ana', false)).toEqual([]);
    expect(coinLosses({ red: 10 }, [{ id: 'red', coins: 7 }], players, null, false)).toEqual([]);
  });
});
