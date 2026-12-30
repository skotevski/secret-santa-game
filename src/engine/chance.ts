import { ALL_STARS, cellAt, CHANCE_RULES, EXCHANGE_REEL, EXCHANGES, RARE_AT, type ChanceDecision, type Exchange, type Reel, type ReelName } from '../shared/chance';
import { ITEM_RULES } from '../shared/items';
import type { MatchQuestion } from '../shared/match';
import type { PlayerId } from '../shared/types';
import { handOver } from './boss';
import { rule } from './foundation/errors';
import { takeOut, uniform } from './foundation/inventory';
import { available } from './foundation/ledger';
import { stream } from './foundation/streams';
import { ask, choiceId, currentMove, nameOf, note, teamName, type Chance, type ChanceStep, type MatchState, type Play } from './play';
import { moveStars } from './powers';
import { mayExchange, moveCopy } from './trickster';

/**
 * Chance: three reels, and each is stopped by a press. A reel begins on a random entry and runs at a fixed speed, so
 * which entry shows at any moment follows from the clock alone, and the entry at the moment of the press is the result.
 * The phone only says when it was pressed. Ported from `chance` in docs/round-39/encounters.cjs, where nobody pressed.
 */

const startDraw = (s: MatchState) => stream(s.streams, 'chanceReels', s.seed * 8887 + 1709);
/** Whether swapping all stars is on the reel at all. */
const rareDraw = (s: MatchState) => stream(s.streams, 'chanceInclusion', s.seed * 9391 + 2861);
/** For what no press decides: another exchange when the first is impossible, and which item is given. */
const exchangeDraw = (s: MatchState) => stream(s.streams, 'chanceExchanges', s.seed * 6803 + 3119);

const everyone = ({ stars }: Play): number[] => stars.map((_, team) => team);
const membersOf = (play: Play, team: number): PlayerId[] => play.ledger.members[team].map((seat) => play.seats[seat - 1]);

/** A pawn landed on Chance. The reels always run, whoever they pick. */
export function startChance(s: MatchState, play: Play): void {
  const { team, seat } = currentMove(play);
  play.chance = { deal: { by: play.seats[seat - 1], from: null, exchange: null, stopper: null, to: null }, next: 'from', reel: null };
  play.turn.events.push({ type: 'chance', deal: { ...play.chance.deal } });
  note(s, `${teamName(s, team)} landed on Chance`);
}

function cellsFor(s: MatchState, play: Play, name: ReelName): number[] {
  if (name === 'from') return everyone(play);
  if (name === 'to') return everyone(play).filter((t) => t !== play.chance!.deal.from);
  const rare = rareDraw(s)() < CHANCE_RULES.rareChance / 100;
  return rare ? [...EXCHANGE_REEL.slice(0, RARE_AT), ALL_STARS, ...EXCHANGE_REEL.slice(RARE_AT)] : [...EXCHANGE_REEL];
}

/** Carries Chance on until somebody has to press or choose, and then returns true. Returns false once it is over. */
export function carryOnChance(s: MatchState, play: Play): boolean {
  const chance = play.chance!;
  const { deal, next } = chance;
  switch (next) {
    case 'settle':
      play.chance = null;
      settleExchange(s, play, deal.from!, deal.to!, deal.exchange!);
      return false;
    case 'nominate':
      ask(s, play, { kind: 'nominate' }, [...play.ledger.members[deal.from!]]);
      return true;
    default: {
      const cells = cellsFor(s, play, next);
      const first = uniform(startDraw(s), 0, cells.length - 1);
      const seat = play.seats.indexOf(next === 'to' ? deal.stopper! : deal.by) + 1;
      ask(s, play, { kind: 'reel' }, [seat]);
      // It begins to run once every screen has caught up, the same moment for all of them.
      chance.reel = { name: next, cells, first, startedAt: play.turn.readyAt ?? s.now };
      return true;
    }
  }
}

/** Whether this names the reel that is running now, on whichever side of a pause it was seen. */
export const sameReel = (play: Play, id: unknown): boolean => play.choice?.kind === 'reel' && typeof id === 'string' && id.replace(/\d+$/, '') === choiceId(play).replace(/\d+$/, '');

/**
 * Stops the reel on the entry that showed when the player pressed. The press may arrive a little later, which is allowed
 * for up to a limit. An older one is refused, and the reel runs on.
 *
 * `id` also says from which side of a pause the player saw it. The same moment belongs to different entries on the two
 * sides, so a press that was made before the match heard of a pause is refused as well, however quickly it arrives.
 */
export function stopReel(s: MatchState, play: Play, id: string, at: number): void {
  const { chance, choice } = play;
  rule(chance?.reel && choice?.kind === 'reel' && sameReel(play, id), 'stale');
  rule(id === choiceId(play), 'press_late');
  rule(Number.isFinite(at) && at <= s.now + CHANCE_RULES.earlyMs, 'invalid_press');
  rule(at >= s.now - CHANCE_RULES.lateMs, 'press_late');
  const { reel } = chance;
  // Two clocks never agree exactly, so a press can seem to come from just before it began. The phone showed its first entry then.
  settleReel(s, play, reel.name, reel.cells[cellAt(reel, at)]);
}

function settleReel(s: MatchState, play: Play, name: ReelName, result: number): void {
  const chance = play.chance!;
  const { deal } = chance;
  chance.reel = null;
  deal[name] = result;
  play.turn.events.push({ type: 'reel', reel: name, deal: { ...deal } });
  note(s, name === 'exchange' ? `Chance: ${EXCHANGES[result].name}` : `Chance picked ${teamName(s, result)}`);
  if (name === 'from') chance.next = 'exchange';
  else if (name === 'to') chance.next = 'settle';
  else {
    const others = everyone(play).filter((t) => t !== deal.from);
    // With two teams there is nothing left to stop, so nobody has to be named for it.
    if (others.length === 1) return settleReel(s, play, 'to', others[0]);
    const members = membersOf(play, deal.from!);
    chance.next = members.length > 1 ? 'nominate' : 'to';
    if (members.length === 1) deal.stopper = members[0];
  }
}

export function nominate(s: MatchState, play: Play, option: string): void {
  const chance = play.chance!;
  const stopper = option.split('/')[1];
  chance.deal.stopper = stopper;
  chance.next = 'to';
  play.turn.events.push({ type: 'nominated', deal: { ...chance.deal } });
  note(s, `${nameOf(s, stopper)} stops the last reel`);
}

export function chanceDecision(play: Play, step: ChanceStep): ChanceDecision {
  const { deal, reel } = structuredClone(play.chance!) as Chance;
  return step === 'reel' ? { kind: step, deal, reel: reel as Reel } : { kind: step, deal };
}

export const chanceQuestion = (play: Play, step: ChanceStep): MatchQuestion => ({
  ...chanceDecision(play, step),
  // A reel takes a press at the right moment, not an answer.
  options: step === 'reel' ? [] : membersOf(play, play.chance!.deal.from!).map((id) => `name/${id}`),
});

// ---------- the exchange ----------

const both = (team: number) => [2 * team, 2 * team + 1];
const carried = ({ inv }: Play, team: number): number => both(team).reduce((n, p) => n + inv.bags[p].length, 0);

/** Whether this would change anything between the two teams (Q254). For items that only goes by what everyone can see (Q389 C). */
export function exchangeWorks(play: Play, from: number, to: number, exchange: Exchange): boolean {
  const { ledger, stars } = play;
  const coins = available(ledger, from);
  switch (exchange) {
    case 0:
      return coins > 0;
    case 1:
      return coins > 1;
    case 2:
      return coins !== available(ledger, to);
    case 3:
      return mayExchange(play, carried(play, from), to) && carried(play, to) < 2 * ITEM_RULES.bagSize;
    case 4:
      return mayExchange(play, carried(play, from), to) || mayExchange(play, carried(play, to), from);
    case 5:
      return stars[from] > 0;
    default:
      return stars[from] !== stars[to];
  }
}

/** The exchange itself, or another ordinary one between the same teams that is possible, by its share of the reel. */
export function possibleExchange(play: Play, from: number, to: number, wanted: Exchange, draw: () => number): Exchange | null {
  if (exchangeWorks(play, from, to, wanted)) return wanted;
  const others = EXCHANGE_REEL.filter((x) => exchangeWorks(play, from, to, x));
  return others.length ? others[uniform(draw, 0, others.length - 1)] : null;
}

function settleExchange(s: MatchState, play: Play, from: number, to: number, wanted: Exchange): void {
  const { ledger, stars, inv, turn } = play;
  const draw = exchangeDraw(s);
  const got = possibleExchange(play, from, to, wanted, draw);
  if (got !== wanted) {
    const deal = { by: play.seats[currentMove(play).seat - 1], from, exchange: wanted, stopper: null, to };
    turn.events.push({ type: 'exchange', deal, got });
    note(s, got === null ? 'They had nothing to exchange' : `That was impossible, so it is: ${EXCHANGES[got].name}`);
  }
  const coins = available(ledger, from);
  const pay = (a: number, b: number, amount: number) => handOver(play, 'chance', 'chance', a, b, amount);
  switch (got) {
    case null:
      return;
    case 0:
      return pay(from, to, Math.min(CHANCE_RULES.coins, coins));
    case 1:
      return pay(from, to, Math.floor(coins / 2));
    case 2: {
      // Only what they have changes hands, so a debt stays with the team that made it.
      const more = coins - available(ledger, to);
      return more > 0 ? pay(from, to, more) : pay(to, from, -more);
    }
    case 3: {
      const copies = both(from).flatMap((pawn) => inv.bags[pawn].map((copy) => ({ pawn, copy })));
      const { pawn, copy } = copies[uniform(draw, 0, copies.length - 1)];
      const [a, b] = both(to);
      const into = inv.bags[a].length <= inv.bags[b].length ? a : b;
      const named = moveCopy(s, play, takeOut(inv, pawn, copy.uid), pawn, into);
      turn.events.push({ type: 'bags', whole: false, changes: [{ pawn, items: -1 }, { pawn: into, items: 1 }], named, pawns: [[pawn, into]] });
      return;
    }
    case 4: {
      const pairs = [0, 1].map((i): [number, number] => [2 * from + i, 2 * to + i]);
      const before = inv.bags.map((bag) => bag.length);
      const named = pairs.flatMap(([a, b]) => {
        const [mine, theirs] = [inv.bags[a], inv.bags[b]];
        inv.bags[a] = [];
        inv.bags[b] = [];
        return [...mine.flatMap((copy) => moveCopy(s, play, copy, a, b)), ...theirs.flatMap((copy) => moveCopy(s, play, copy, b, a))];
      });
      const changes = pairs.flat().flatMap((pawn) => (inv.bags[pawn].length === before[pawn] ? [] : [{ pawn, items: inv.bags[pawn].length - before[pawn] }]));
      turn.events.push({ type: 'bags', whole: true, changes, named, pawns: pairs });
      return;
    }
    case 5:
      return moveStars(play, 'chance', [{ team: from, stars: -1 }, { team: to, stars: 1 }]);
    default: {
      const more = stars[to] - stars[from];
      return moveStars(play, 'chance', [{ team: from, stars: more }, { team: to, stars: -more }]);
    }
  }
}
