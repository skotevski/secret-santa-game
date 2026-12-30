import { onPlatform, type SpaceId } from '../shared/board';
import { chargeOn, effectOn, EVENTS, eventsOf, REGION_RULES, regionOf, withEffect, withoutTrap, type LastingEvent, type RegionEvent } from '../shared/regions';
import { stepsMatter } from './auction';
import { uniform } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { carry, setEffects } from './foundation/race';
import { nextMove } from './foundation/schedule';
import { stream } from './foundation/streams';
import { currentMove, note, revealNext, teamName, teamOfPawn, type MatchState, type Play } from './play';
import { eventReach } from './worth';

/**
 * The regional Events, and what they leave on the board for a while. Ported from `Regions` in docs/round-39/board.cjs and
 * `apply` in docs/round-39/match.cjs. What runs is part of the board, so every route is worked out with it.
 */

const eventDraw = (s: MatchState) => stream(s.streams, 'events', s.seed * 5147 + 1913);

const ridersOf = ({ race }: Play): number[] => race.pawns.flatMap((space, pawn) => (onPlatform(space) ? [pawn] : []));
const isLasting = (event: RegionEvent): event is LastingEvent => EVENTS[event].rounds > 0;
/** The last turn that an Event of this turn is still felt on. */
const untilOf = ({ opening, turn }: Play, event: LastingEvent): number => turn.turnId + EVENTS[event].rounds * opening.order.length;

/** Whether this Event could still make a difference to anybody, as far as everyone can see (Q395 A). */
export function eventMatters(play: Play, event: RegionEvent): boolean {
  const { opening, totalRounds, turn, race } = play;
  const { team } = currentMove(play);
  const movesAgain = (pawn: number) => !!nextMove(opening, totalRounds, turn.turnId, (m) => m.pawn === pawn);
  if (!isLasting(event)) return event === 'shared' || ridersOf(play).some((p) => movesAgain(p) && (event === 'walkway' || stepsMatter(play, p, REGION_RULES.boost)));
  const until = untilOf(play, event);
  const running = effectOn(race.board, event);
  const owned = event === 'toll' || event === 'trap';
  // One that runs already only gains the turns that are added, unless it changes hands.
  const from = running && (!owned || running.team === team) ? running.until : turn.turnId;
  const shut = event === 'toll' ? effectOn({ effects: withEffect(race.board.effects, { kind: event, team, until }) }, 'closed') : undefined;
  const { moves, meets } = eventReach(play, { kind: event, team, until });
  // While the gate is shut there is no toll.
  return moves.some((m) => m.turn > from && m.turn <= until && (!owned || m.team !== team) && m.turn > (shut?.until ?? 0) && meets(m));
}

/** A pawn landed on an Event space. One of the region's Events happens, and nothing about it is a choice. */
export function startEvent(s: MatchState, play: Play, space: SpaceId): void {
  const { turn, race, inv, ledger } = play;
  const { team, pawn } = currentMove(play);
  const region = regionOf(space);
  const draw = eventDraw(s);
  const pick = (list: RegionEvent[]) => list[uniform(draw, 0, list.length - 1)];
  const spun = pick(eventsOf(region));
  const left = eventsOf(region).filter((event) => eventMatters(play, event));
  const got = left.includes(spun) ? spun : left.length ? pick(left) : null;
  const effect = got && isLasting(got) ? { kind: got, team, until: untilOf(play, got) } : null;
  const before = race.board.effects;
  const after = effect ? withEffect(before, effect) : before;
  const dropped = before.find((e) => !after.some((x) => x.kind === e.kind))?.kind ?? null;
  turn.events.push({ type: 'region', region, spun, got, effect, dropped });
  note(s, got ? `Event: ${EVENTS[got].name}. ${EVENTS[got].text}` : 'Event: nothing here can make a difference any more');
  if (effect && setEffects(race, after)) revealNext(play);
  switch (got) {
    case 'walkway': {
      const { moves, shown } = carry(race, ridersOf(play));
      turn.events.push({ type: 'warp', item: null, moves, path: [], by: 'walkway' });
      // Q252: even the pawn whose turn it is has to wait before it may buy a star there.
      if (moves.some((m) => m.pawn === pawn)) turn.todo = turn.todo.filter((job) => job !== 'star');
      if (shown) revealNext(play);
      return;
    }
    case 'boost': {
      const pawns = ridersOf(play).filter((p) => nextMove(play.opening, play.totalRounds, turn.turnId, (m) => m.pawn === p) && stepsMatter(play, p, REGION_RULES.boost));
      for (const p of pawns) inv.bonus[p] += REGION_RULES.boost;
      turn.events.push({ type: 'boosted', pawns, steps: REGION_RULES.boost });
      return;
    }
    case 'shared': {
      // Once for each team, however many of its pawns are there. The team that landed gets what doesn't divide.
      const teams = [...new Set(ridersOf(play).map(teamOfPawn))];
      const changes = teams.map((t) => ({ team: t, coins: Math.floor(REGION_RULES.shared / teams.length) + (t === team ? REGION_RULES.shared % teams.length : 0) }));
      for (const { team: to, coins } of changes) post(ledger, { id: `shared/${turn.turnId}/${to}`, reason: 'shared', to, amount: coins });
      turn.events.push({ type: 'coins', why: 'event', changes });
    }
  }
}

/** The moving pawn has just walked this step. A rival's toll gate or the path trap takes coins, but never brings debt. */
export function payOnTheWay(s: MatchState, play: Play, from: SpaceId, to: SpaceId): void {
  const { race, ledger, turn } = play;
  const { team } = currentMove(play);
  const charge = chargeOn(race.board, from, to, team);
  if (!charge) return;
  const { kind, to: owner } = charge;
  const coins = Math.min(charge.coins, available(ledger, team));
  // An extra roll can bring a pawn past the gate twice in one turn.
  if (coins) post(ledger, { id: `${kind}/${turn.turnId}/${turn.events.length}`, reason: kind, from: team, to: owner, amount: coins });
  if (kind === 'trap') race.board = withoutTrap(race.board);
  turn.events.push({ type: 'charge', kind, team, to: owner, coins });
  note(s, `${teamName(s, team)} ${coins ? `lost ${coins} ${coins === 1 ? 'coin' : 'coins'}` : 'had no coins to lose'} ${kind === 'toll' ? `at the toll gate of ${teamName(s, owner!)}` : 'in the path trap'}`);
}

/** Ends what has run its time, as a turn begins. Returns whether anything did. */
export function endEvents(s: MatchState, { race }: Play, turnId: number): boolean {
  const over = race.board.effects.filter((e) => turnId > e.until);
  for (const { kind } of over) note(s, `${EVENTS[kind].name} is over`);
  race.board.effects = race.board.effects.filter((e) => turnId <= e.until);
  return over.length > 0;
}
