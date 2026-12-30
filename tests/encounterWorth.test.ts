import { describe, expect, it } from 'vitest';
import { currentMove } from '../src/engine/play';
import { toUpset } from '../src/engine/upsets';
import { worthHaving } from '../src/engine/worth';
import { exitsFrom, SPACES, START, type SpaceId } from '../src/shared/board';
import { ITEM } from '../src/shared/items';
import { anything, oftenAgain, setUp, Table, valueFor } from './table';

/** Which items shops, boxes and prizes may offer now that Duels put coins and stars at risk. */

/** A path of up to eight spaces that ends here, on the board as it is now. */
const trailTo = ({ race }: Table['play'], space: SpaceId): SpaceId[] => {
  const trail = [space];
  for (let from: SpaceId | undefined; trail.length < 8 && (from = SPACES.find((x) => exitsFrom(race.board, x).includes(trail[0]))); ) trail.unshift(from);
  return trail[0] === START ? trail : [START, ...trail];
};
/** Unlike any number of coins, so an answer that spends this item can't be mistaken for a bet. */
const uid = 5000;
const PROTECTION = [ITEM.safetyNet, ITEM.insurance, ITEM.shield];

describe('protection near the end of a match', () => {
  /** After this team's move, with nothing in any bag, everyone far from everything, and these pawns somewhere else. */
  const after = ({ coins = [20, 20], stars = [0, 0], rivals = 'p43' as SpaceId, turn = 78 }) => {
    // Four players, 20 rounds: turn 78 is the second team's in round 39 of 40 team turns, so one rival turn and one of its own are left.
    const t = setUp({ at: 'p43', face: 1, star: 't7', round: 19, turn: Math.min(turn, 40) });
    const { team } = t.pub.turn!;
    return t.with((play) => {
      play.race.pawns = play.race.pawns.map((_, pawn) => (pawn >> 1 === team ? 'p43' : rivals));
      play.race.trails = play.race.pawns.map((space) => trailTo(play, space));
      play.ledger.cash = play.ledger.cash.map((_, i) => coins[i === team ? 0 : 1]);
      play.stars = play.stars.map((_, i) => stars[i === team ? 0 : 1]);
      play.turn.stepsLeft = 0;
    });
  };
  const worth = (id: number, place: Parameters<typeof after>[0]) => worthHaving(after(place).play, id);
  // The first team has just moved for the last time. Its rival has the very last turn.
  const LAST = 39;

  it('a Safety Net helps on a rival’s turn, once a Duel could leave the team in debt', () => {
    expect(worth(ITEM.safetyNet, { coins: [3, 20], stars: [1, 0], rivals: 'p68', turn: LAST })).toBe(true);
    expect(worth(ITEM.safetyNet, { coins: [3, 20], stars: [1, 0], rivals: 'p43', turn: LAST })).toBe(false);
    // Five coins can always pay for a Duel.
    expect(worth(ITEM.safetyNet, { coins: [5, 20], stars: [1, 0], rivals: 'p68', turn: LAST })).toBe(false);
    // Nobody can fall into debt twice without getting out of it first.
    expect(worth(ITEM.safetyNet, { coins: [-3, 20], stars: [1, 0], rivals: 'p68', turn: LAST })).toBe(false);
    // Nothing is left after the very last turn.
    expect(worth(ITEM.safetyNet, { coins: [3, 20], stars: [1, 0], rivals: 'p68', turn: 40 })).toBe(false);
  });

  /** The first team's last walk, for one step past a shop, with only its rival's last turn after it. Nobody carries anything. */
  const lastShop = ({ at = 'p44' as SpaceId, coins = [7, 20], stars = [0, 1], rival = 'p68' as SpaceId } = {}) => {
    const t = setUp({ at, face: 1, star: 't7', turn: LAST }).with((play) => {
      const { team } = currentMove(play);
      play.race.pawns = play.race.pawns.map((_, pawn) => (pawn >> 1 === team ? at : rival));
      if (at === 'p21') play.inv.shelves.westShop = [{ id: ITEM.safetyNet, left: 1 }];
      play.race.trails = play.race.pawns.map((space) => trailTo(play, space));
      play.ledger.cash = play.ledger.cash.map((_, i) => coins[i === team ? 0 : 1]);
      play.stars = play.stars.map((_, i) => stars[i === team ? 0 : 1]);
    });
    t.roll();
    return t;
  };
  const buysNet = (t: Table) => t.me(t.mover).choice?.options.includes(`buy/${ITEM.safetyNet}`) ?? false;

  it('no shop sells a Safety Net that the walk itself makes useless', () => {
    // The step onto Start pays 6 coins, so no Duel can leave the team in debt, whether it leads or not.
    for (const stars of [[0, 1], [1, 0], [0, 0]]) {
      const t = lastShop({ stars });
      expect(t.play.inv.shelves.southShop.some((x) => x.id === ITEM.safetyNet)).toBe(true);
      expect(buysNet(t)).toBe(false);
      expect(t.say(t.mover, `buy/${ITEM.safetyNet}`).ok).toBe(false);
    }
  });

  it('a shop still sells one if the walk can leave the team poor and open to a Duel', () => {
    // The step past the West shop ends on Red. A team with the only star isn't protected.
    const t = lastShop({ at: 'p21', stars: [1, 0] });
    expect(buysNet(t)).toBe(true);
    // As long as a rival is ahead, nobody can play the same team for coins.
    expect(buysNet(lastShop({ at: 'p21', stars: [0, 1] }))).toBe(false);

    // And it really can be used: the rival lands, wins, and the team bets on credit.
    const buyer = t.pub.turn!.team;
    t.answer(`buy/${ITEM.safetyNet}`);
    if (t.pub.choice?.kind === 'shop') t.answer('leave');
    expect(t.play.ledger.cash[buyer]).toBe(0);
    t.step();
    const duel = t.with((_, s) => {
      s.streams.dice = { value: valueFor(1, 6), draws: 0 };
      s.streams.duelContests = { value: valueFor(1, 6), draws: 0 };
      s.streams.duelStakes = { value: 0, draws: 0 };
    });
    duel.roll();
    if (duel.pub.choice?.kind === 'stake') duel.answer('stake/coins');
    expect(duel.pub.choice?.kind).toBe('credit');
    expect(duel.play.ledger.cash[buyer]).toBe(-5);
    expect(duel.me(duel.pub.choice!.playerId).choice!.options.some((o) => /^credit\/1\/5\/\d+$/.test(o))).toBe(true);
  });

  it('a walk that ends on a Duel space only counts if a rival could be played for coins', () => {
    // The step past the East shop is onto one. The rival's own last walk leads nowhere.
    const at = (coins: number[], stars: number[]) => {
      const t = setUp({ at: 'p54', face: 1, star: 't7', turn: LAST }).with((play) => {
        const { team } = currentMove(play);
        play.race.pawns = play.race.pawns.map((_, pawn) => (pawn >> 1 === team ? 'p54' : 'p43'));
        play.race.trails = play.race.pawns.map((space) => trailTo(play, space));
        play.ledger.cash = play.ledger.cash.map((_, i) => coins[i === team ? 0 : 1]);
        play.stars = play.stars.map((_, i) => stars[i === team ? 0 : 1]);
        play.inv.shelves.eastShop = [{ id: ITEM.safetyNet, left: 1 }];
      });
      t.roll();
      return buysNet(t);
    };
    expect(at([9, 20], [1, 0])).toBe(true);
    expect(at([9, 2], [0, 1])).toBe(true);
    // The rival is behind and has fewer than 5 coins, or owes as much as it can.
    expect(at([9, 2], [1, 0])).toBe(false);
    expect(at([9, -10], [0, 1])).toBe(false);
    // Whoever still has 5 coins can pay for a Duel.
    expect(at([12, 20], [0, 0])).toBe(false);
  });

  it('a team that is protected from Duels for coins can’t fall into debt on a rival’s turn', () => {
    const net = (coins: number[], stars: number[], rivals: SpaceId = 'p68') => worth(ITEM.safetyNet, { coins, stars, rivals, turn: LAST });
    expect(net([3, 20], [0, 1])).toBe(false);
    expect(net([3, 20], [0, 0])).toBe(false);
    expect(net([3, 20], [1, 1])).toBe(false);
    expect(net([3, 20], [2, 1])).toBe(true);
    // Level on stars, whoever has more coins is ahead.
    expect(net([3, 2], [0, 0])).toBe(true);
    // A rival may still spend its coins on the way: past the East shop, onto the other Duel space.
    expect(net([3, 20], [0, 0], 'f')).toBe(true);
    expect(net([3, 20], [0, 1], 'f')).toBe(false);
  });

  it('an Insurance Policy helps while a star can be staked against the team', () => {
    expect(worth(ITEM.insurance, { stars: [1, 1], rivals: 'p68', turn: LAST })).toBe(true);
    expect(worth(ITEM.insurance, { stars: [1, 1], rivals: 'p43', turn: LAST })).toBe(false);
    // Both sides have to have one to play for.
    expect(worth(ITEM.insurance, { stars: [0, 1], rivals: 'p68', turn: LAST })).toBe(false);
    expect(worth(ITEM.insurance, { stars: [1, 0], rivals: 'p68', turn: LAST })).toBe(false);
  });
});

/**
 * The rules may offer something that turns out to be no use, but never hold back something that could have been. So
 * wherever they hold one of these back, it is given anyway, and the rest of the match is played at random many times.
 * Nobody may ever get a chance to use it.
 */
it.each([4, 5, 6])('nothing that is held back could still have been used: %i players', (players) => {
  let x = players;
  const int = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const near: SpaceId[] = ['f', 'p53', 'p54', 'p53', 'p54', 'p68', 'p67', 'p66', 'p67', 'p68', 'p28', 'p29', 'p43', 'B', 'E', 'p62', 'p34', START];
  // From here no single roll reaches the Boss, the Trickster or Chance. After one of those hardly anything is ruled out.
  const calm = near.filter((space) => toUpset(space) > 6);
  const teams = Math.ceil(players / 2);
  const bases = [18, 19, 20].flatMap((round) => Array.from({ length: teams }, (_, i) => setUp({ at: 'p43', face: 1, star: 't7', round, players, turn: (round - 1) * teams + 1 + i })));
  oftenAgain();
  const tested = { heldBack: 0, debt: 0, starDuels: 0, bets: 0 };
  for (let i = 0; i < 900; i++) {
    const base = bases[int(bases.length)];
    const places = int(3) ? calm : near;
    const t = base.with((play, s) => {
      play.race.pawns = play.race.pawns.map(() => places[int(places.length)]);
      play.race.trails = play.race.pawns.map((space) => trailTo(play, space));
      play.race.star.site = (['t7', 't0', 't3'] as const)[int(3)];
      play.ledger.cash = play.ledger.cash.map(() => int(int(2) ? 8 : 30));
      play.stars = play.stars.map(() => int(3));
      play.inv.bags.forEach((bag) => {
        // Policies more often than the rest, or hardly any Duel for a star would ask about one.
        if (!int(4)) bag.push({ uid: ++play.inv.made, id: int(4) ? 1 + int(24) : ITEM.insurance, since: 1 });
      });
      s.streams = { dice: { value: int(1e6), draws: 0 } };
    });
    t.roll();
    // Somewhere on the walk, or at the end of it.
    for (let n = int(4); n > 0 && t.pub.phase === 'choice'; n--) {
      const by = t.pub.players.find((p) => t.me(p.id).choice);
      if (!by || t.pub.choice?.kind === 'reel') t.step();
      else {
        const { options } = t.me(by.id).choice!;
        t.show();
        expect(t.say(by.id, options[int(options.length)])).toEqual({ ok: true });
      }
    }
    if (t.pub.phase !== 'handoff' && t.pub.choice?.kind !== 'shop' && t.pub.choice?.kind !== 'route') continue;
    const { pawn, team } = currentMove(t.play);
    for (const id of PROTECTION) {
      if (t.play.inv.bags[pawn].length === 3 || worthHaving(t.play, id)) continue;
      tested.heldBack++;
      const given = t.with(({ inv }) => void inv.bags[pawn].push({ uid, id, since: 1 }));
      // Bets can bring coins to pay with, and lose the ones a Duel would have needed.
      given.keepBetting = true;
      for (let k = 0; k < 3; k++) {
        const run = given.with((_, s) => void (s.streams = { dice: { value: int(1e6), draws: 0 }, duelStakes: { value: int(1e6), draws: 0 }, duelContests: { value: int(1e6), draws: 0 }, fortune: { value: int(1e6), draws: 0 } }));
        anything(run, int(1e6), (now) => {
          if (Object.keys(now.play.ledger.holds).length) tested.bets++;
          if (now.pub.choice?.kind === 'credit') tested.debt++;
          if (now.pub.choice?.kind === 'defend' && now.play.contests.at(-1)?.stake?.kind === 'star') tested.starDuels++;
          if (!now.pub.choice || !now.play.inv.bags.some((bag, p) => p >> 1 === team && bag.some((c) => c.uid === uid))) return;
          for (const member of now.pub.teams[team].members) {
            const used = now.me(member).choice?.options.filter((o) => new RegExp(`^(bet|credit|block).*/${uid}$`).test(o));
            if (used?.length) throw new Error(`Item ${id} was held back in case ${i}, but ${used[0]} was possible: ${JSON.stringify([t.play.race.pawns, t.play.race.star, t.play.ledger.cash, t.play.stars, currentMove(t.play), t.play.turn.stepsLeft, t.play.inv.bags, now.pub.turn!.events.at(-1)])}`);
          }
        });
      }
    }
  }

  // It only means something if there was enough to find.
  expect(tested.heldBack).toBeGreaterThan(60);
  expect(tested.bets).toBeGreaterThan(20);
  expect(tested.debt).toBeGreaterThan(5);
  expect(tested.starDuels).toBeGreaterThan(3);
}, 90_000);
