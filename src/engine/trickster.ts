import { COMMON_ITEMS, isPowerful, ITEM_RULES, ITEMS } from '../shared/items';
import { pawnLetter } from '../shared/match';
import { TRICK_LIST, TRICK_RULES, TRICKS, type Trick } from '../shared/trickster';
import { byShare } from './auction';
import { handOver, takeCoins } from './boss';
import { openLevers } from './encounters';
import { acquire, isFull, putIn, takeOut, uniform, type Copy } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { farSites } from './foundation/race';
import { nextMove, type Move } from './foundation/schedule';
import { stream } from './foundation/streams';
import { bagNote, currentMove, note, otherPawn, teamName, teamOfPawn, type MatchState, type Play } from './play';
import { pull, signalStar, swap } from './powers';
import { worthHaving } from './worth';

/**
 * The Trickster's wheel: one spin, and at most one more among what is still possible in the same group. Nothing here is
 * a choice, so everything about it is settled at once. Ported from `trick` in docs/round-39/encounters.cjs, with the
 * outcomes that could do nothing left out (Q254, Q386 A).
 */

const trickDraw = (s: MatchState) => stream(s.streams, 'trickster', s.seed * 7603 + 1423);

/** What the wheel's outcomes could work on now. An empty list means that one can't happen. */
interface Targets {
  trade: number[];
  bags: number[];
  mystery: typeof COMMON_ITEMS;
}

function targetsNow(play: Play): Targets {
  const { inv, race, ledger } = play;
  const { team, pawn } = currentMove(play);
  const rivals = race.pawns.flatMap((_, p) => (teamOfPawn(p) === team ? [] : [p]));
  return {
    trade: rivals.filter((p) => swapMatters(play, p)),
    bags: rivals.filter((p) => mayExchange(play, inv.bags[pawn].length, teamOfPawn(p)) || mayExchange(play, inv.bags[p].length, team)),
    // Q385 A: only what can really be bought, for a slot that is free.
    mystery: available(ledger, team) >= TRICK_RULES.mystery && !isFull(inv, pawn) ? COMMON_ITEMS.filter((id) => worthHaving(play, id, TRICK_RULES.mystery)) : [],
  };
}

const laterIn =
  ({ opening, totalRounds, turn }: Play) =>
  (fits: (move: Move) => boolean) =>
    !!nextMove(opening, totalRounds, turn.turnId, fits);

/**
 * Q389 C: whether a team could get any use out of this many items that change hands. What they are stays secret, and
 * everyone sees whether an exchange was possible, so this must never look at them. Something useless may change hands.
 */
export const mayExchange = (play: Play, items: number, to: number): boolean => items > 0 && laterIn(play)((m) => m.team === to);

/** Whether trading places with this pawn makes any difference: one of the two moves again, or the star can be bought at once. */
function swapMatters(play: Play, other: number): boolean {
  const { race } = play;
  const { pawn } = currentMove(play);
  if (race.pawns[pawn] === race.pawns[other]) return false;
  return race.pawns[other] === race.star.site || laterIn(play)((m) => m.pawn === pawn || m.pawn === other);
}

export function possibleTricks(play: Play): Trick[] {
  const { inv, race, ledger, opening, totalRounds, turn } = play;
  const { team, pawn } = currentMove(play);
  const other = otherPawn(pawn);
  const later = laterIn(play);
  const next = nextMove(opening, totalRounds, turn.turnId, (m) => m.pawn === pawn);
  const targets = targetsNow(play);
  const can: Record<Trick, boolean> = {
    trade: targets.trade.length > 0,
    bags: targets.bags.length > 0,
    reverse: !!next,
    mystery: targets.mystery.length > 0,
    give: available(ledger, team) > 0,
    lever: openLevers(play).length > 0 && later(() => true),
    signal: farSites(race, ITEM_RULES.signalSteps).length > 0 && later(() => true),
    crossed: swapMatters(play, other),
    // The other pawn has to move after the roll that it gets the steps from, and only one can get them.
    borrow: !!next && inv.drains[pawn] === null && !!nextMove(opening, totalRounds, next.turn, (m) => m.pawn === other),
    coins: true,
    boost: !!next,
  };
  return TRICK_LIST.filter((trick) => can[trick]);
}

/** Where the wheel stops, and what happens. */
export function spinTrick(possible: readonly Trick[], draw: () => number): { spun: Trick; got: Trick | null } {
  const spun = byShare(TRICKS, draw);
  if (possible.includes(spun)) return { spun, got: spun };
  const others = possible.filter((trick) => TRICKS[trick].group === TRICKS[spun].group);
  return { spun, got: others.length ? byShare(TRICKS, draw, others) : null };
}

/** A pawn landed on the Trickster. Pulling a trapped lever may leave a decision. */
export function startTrickster(s: MatchState, play: Play): void {
  const { turn, inv, race, ledger } = play;
  const { team, pawn } = currentMove(play);
  const draw = trickDraw(s);
  const { spun, got } = spinTrick(possibleTricks(play), draw);
  turn.events.push({ type: 'trickster', spun, got });
  note(s, `The Trickster got ${teamName(s, team)}: ${got ? TRICKS[got].name : 'nothing was possible'}`);
  if (!got) return;
  const pick = <T,>(list: readonly T[]): T => list[uniform(draw, 0, list.length - 1)];
  const other = otherPawn(pawn);
  switch (got) {
    case 'trade':
      return swap(play, pawn, pick(targetsNow(play).trade), undefined, null, 'trickster');
    case 'crossed':
      return swap(play, pawn, other, undefined, null, 'trickster');
    case 'bags':
      return mixBags(s, play, pick(targetsNow(play).bags), draw);
    case 'reverse':
      inv.backwards[pawn] = true;
      turn.events.push({ type: 'backwards', pawn });
      return;
    case 'mystery': {
      const id = pick(targetsNow(play).mystery);
      takeCoins(play, 'trickster', 'mystery', [{ team, coins: TRICK_RULES.mystery }]);
      acquire(inv, pawn, id, turn.turnId, null);
      // Unlike in a shop, nobody else saw what was on offer.
      turn.events.push({ type: 'gain', item: null });
      bagNote(play, team, `The Trickster sold you ${ITEMS[id].name} for pawn ${pawnLetter(pawn)}`);
      return;
    }
    case 'give': {
      const to = pick(play.stars.flatMap((_, t) => (t === team ? [] : [t])));
      return handOver(play, 'trickster', 'give', team, to, Math.min(TRICK_RULES.give, available(ledger, team)));
    }
    case 'lever':
      return pull(s, play, pick(openLevers(play)));
    case 'signal':
      return signalStar(s, play, draw);
    case 'borrow':
      inv.drains[pawn] = other;
      turn.events.push({ type: 'drain', from: pawn, to: other });
      return;
    case 'coins':
      post(ledger, { id: `trickster/${turn.turnId}`, reason: 'trickster', to: team, amount: TRICK_RULES.coins });
      turn.events.push({ type: 'coins', why: 'trickster', changes: [{ team, coins: TRICK_RULES.coins }] });
      return;
    case 'boost':
      inv.bonus[pawn] += TRICK_RULES.steps;
      turn.events.push({ type: 'steps', pawn, steps: TRICK_RULES.steps });
      return;
  }
}

/** Each bag gives one random item to the other. Both are taken out first, so a full bag is no problem. */
function mixBags(s: MatchState, play: Play, rival: number, draw: () => number): void {
  const { inv } = play;
  const { pawn } = currentMove(play);
  const before = [pawn, rival].map((p) => inv.bags[p].length);
  const take = (p: number): Copy | null => (inv.bags[p].length ? takeOut(inv, p, inv.bags[p][uniform(draw, 0, inv.bags[p].length - 1)].uid) : null);
  const mine = take(pawn);
  const theirs = take(rival);
  const moved = [...moveCopy(s, play, mine, pawn, rival), ...moveCopy(s, play, theirs, rival, pawn)];
  const changes = [pawn, rival].map((p, i) => ({ pawn: p, items: inv.bags[p].length - before[i] })).filter((x) => x.items);
  play.turn.events.push({ type: 'bags', whole: false, changes, named: moved, pawns: [[pawn, rival]] });
}

/** Puts a copy into a rival's bag and tells both teams which. Returns it if everyone may know. */
export function moveCopy(s: MatchState, play: Play, copy: Copy | null, from: number, to: number): { pawn: number; item: number }[] {
  if (!copy) return [];
  putIn(play.inv, to, copy);
  const { name } = ITEMS[copy.id];
  bagNote(play, from >> 1, `${name} went from pawn ${pawnLetter(from)} to ${teamName(s, to >> 1)}`);
  bagNote(play, to >> 1, `${name} came from ${teamName(s, from >> 1)} for pawn ${pawnLetter(to)}`);
  return isPowerful(copy.id) ? [{ pawn: to, item: copy.id }] : [];
}
