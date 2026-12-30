import { stream } from '../src/engine/foundation/streams';
import type { MatchState } from '../src/engine/match';
import { sceneNow } from '../src/engine/play';
import type { BossCard, Penalty } from '../src/shared/boss';
import { PUNISHMENTS } from '../src/shared/boss';
import { moveAt } from '../src/engine/foundation/schedule';
import type { SpaceId } from '../src/shared/board';
import { into, setUp, Table, valueFor } from './table';

/** Helpers for tests of the Boss, its auction, the Trickster and Chance. */

export type Place = Partial<Parameters<typeof setUp>[0]> & {
  /** Coins and stars by place in the turn order, beginning with the team that lands. */
  coins?: number[];
  stars?: number[];
  bags?: Record<number, number[]>;
  change?: (play: Table['play'], t: { pawn: number; team: number; teams: number[] }) => void;
};

/** Everyone waits here, far from the star and everything else. */
export const QUIET: SpaceId = 'p39';

/** The team that moves lands on this space, and everything is as `place` says. Pawns in `bags` count from the moving one: 0 and 1 are its team's. */
export function landOn(space: SpaceId, { coins = [], stars = [], bags = {}, change = () => {}, ...rest }: Place = {}, state: (s: MatchState) => void = () => {}): Table {
  const base = setUp({ at: into(space), face: 1, star: 't7', ...rest });
  const { pawn, team, turnId } = base.pub.turn!;
  const { order } = base.pub;
  const teams = order.map((_, i) => order[(order.indexOf(team) + i) % order.length]);
  const t = base.with((play, s) => {
    state(s);
    play.race.pawns = play.race.pawns.map((at, p) => (p === pawn ? at : QUIET));
    play.race.trails = play.race.trails.map((trail, p) => (p === pawn ? trail : [QUIET]));
    teams.forEach((x, i) => {
      if (coins[i] !== undefined) play.ledger.cash[x] = coins[i];
      play.stars[x] = stars[i] ?? 0;
    });
    for (const [p, ids] of Object.entries(bags)) {
      const x = teams[Number(p) >> 1];
      const own = x === team ? pawn ^ (Number(p) & 1) : 2 * x + (Number(p) & 1);
      play.inv.bags[own] = ids.map((id) => ({ uid: ++play.inv.made, id, since: 1 }));
    }
    change(play, { pawn, team, teams });
    play.turn.before = sceneNow(play);
  });
  if (turnId !== t.pub.turn!.turnId) throw new Error('the turn moved on');
  t.keepBetting = true;
  t.roll();
  // An item that could still change the roll makes it wait first.
  if (t.pub.choice?.kind === 'walk') t.answer('walk');
  if (t.pub.choice?.kind === 'route') t.answer(space);
  return t;
}

/** Teams from the one that moves, in turn order. */
export const teamsOf = (t: Table): number[] => {
  const { order } = t.pub;
  const from = order.indexOf(moveAt(t.play.opening, t.pub.turn!.turnId).team);
  return order.map((_, i) => order[(from + i) % order.length]);
};
export const coinsOf = (t: Table): number[] => teamsOf(t).map((x) => t.play.ledger.cash[x]);
export const starsOf = (t: Table): number[] => teamsOf(t).map((x) => t.play.stars[x]);

/** The Boss's first card is this one, and the team keeps it. */
export function bossGives(card: BossCard, place: Place = {}, between: (t: Table) => Table = (t) => t): Table {
  const t = landOn('p37', place).with((play) => void (play.boss!.faces = [card, ...PUNISHMENTS.filter((c) => c !== card).slice(0, 2)]));
  t.answer('pick/0');
  const ready = between(t);
  ready.answer('keep');
  return ready;
}

/** An open auction with this penalty for the lowest bid. */
export const inAuction = (penalty: Penalty, place: Place = {}): Table => {
  const t = bossGives('auction', place).with((play) => void (play.auction!.penalty = penalty));
  t.show();
  return t;
};

/** Someone on this team, by place in the order `coinsOf` uses. */
export const player = (t: Table, team: number, member = 0): string => t.pub.teams[teamsOf(t)[team]].members[member];

/** Makes a sequence's next numbers fall in these ranges. */
export const nextDraws = (t: Table, name: string, ...ranges: [number, number][]): Table =>
  t.with((_, s) => {
    for (let value = 0; ; value++) {
      const draw = stream({ x: { value, draws: 0 } }, 'x', 0);
      if (ranges.every(([low, high]) => ((n) => n >= low && n < high)(draw()))) return void (s.streams[name] = { value, draws: 0 });
    }
  });

/** Plays the whole turn after this one, with nothing in it but 3 coins for a Blue space. Then the pawns are put back. */
export function quietTurn(t: Table): Table {
  t.show();
  if (t.pub.phase === 'handoff') t.step();
  if (t.pub.phase === 'scheduledGame') t.step();
  const next = t.with((play, s) => {
    play.race.pawns.fill(QUIET);
    play.race.trails = play.race.trails.map(() => [QUIET]);
    const { pawn } = moveAt(play.opening, play.turn.turnId);
    play.race.pawns[pawn] = 'p46';
    play.race.trails[pawn] = ['p46'];
    play.race.star.waiting = [];
    s.streams.dice = { value: valueFor(1, 6), draws: 0 };
    play.turn.before = sceneNow(play);
  });
  next.keepBetting = true;
  next.roll();
  next.show();
  const back = next.with((play) => {
    play.race.pawns.fill(QUIET);
    play.race.trails = play.race.trails.map(() => [QUIET]);
  });
  back.keepBetting = true;
  return back;
}
