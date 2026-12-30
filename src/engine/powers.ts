import { LEVER_NAMES, LEVERS, type LeverId, type SpaceId } from '../shared/board';
import { AUCTION_RULES } from '../shared/boss';
import { DUEL_RULES } from '../shared/encounters';
import { isPowerful, ITEM, ITEM_RULES, ITEMS, type ItemId } from '../shared/items';
import { MATCH_RULES, pawnLetter } from '../shared/match';
import type { Cause, Mover } from '../shared/turnEvents';
import { rule } from './foundation/errors';
import { holds, takeOut, uniform, type Copy } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { canPull, farSites, moveStar, pullLever, pushBack, warp } from './foundation/race';
import { moveAt, nextMove, pairOf, type Move } from './foundation/schedule';
import { stream } from './foundation/streams';
import { ask, askingPrice, bagNote, beginEncounter, contestNow, controllerOf, currentMove, note, openContest, otherPawn, revealNext, sideOf, teamName, teamOfPawn, type Attack, type MatchState, type Play, type Turn } from './play';
import { simulateContest } from './simulatedContests';
import { rivalsMoveLater } from './worth';

/** What every item does, who it may be aimed at, and who may stop it. Whose turn it is belongs to `match.ts`. */

const powerDraw = (s: MatchState) => stream(s.streams, 'powers', s.seed * 3719 + 522);
export const movementDraw = (s: MatchState) => stream(s.streams, 'movementEffects', s.seed * 7919 + 617);
const pawnName = (s: MatchState, pawn: number) => `${teamName(s, teamOfPawn(pawn))}’s pawn ${pawnLetter(pawn)}`;

// ---------- the roll ----------

type Dice = Turn['dice'];

/** Q251: the die or what replaces it, then bonuses, then the cap of a Tripwire or a Boss Auction. Never less than one step. */
const beforeDrain = ({ face, bonus, capped, slowed }: Dice): number => Math.max(1, Math.min(capped ? 3 : Infinity, slowed ? AUCTION_RULES.cap : Infinity, face! + bonus));

/** What goes to the pawn that part of this roll was won or borrowed for. At least one step stays. */
export const drainOf = (dice: Dice): number => (dice.drain === null ? 0 : Math.min(DUEL_RULES.diceSteps, beforeDrain(dice) - 1));

export const stepsFor = (dice: Dice): number => beforeDrain(dice) - drainOf(dice);

/** Settles what the roll is worth now, and says so. */
export function showRoll(play: Play, item: ItemId | null): void {
  const { turn } = play;
  const { face, bonus, capped, slowed, drain } = turn.dice;
  turn.roll = turn.stepsLeft = stepsFor(turn.dice);
  const taken = drainOf(turn.dice);
  const lent = taken > 0 && teamOfPawn(drain!) === currentMove(play).team;
  turn.events.push({ type: 'roll', face: face!, bonus, capped, total: turn.roll, item, ...(taken ? { taken } : {}), ...(lent ? { lent } : {}), ...(slowed ? { slowed } : {}), ...(turn.again === 'done' ? { again: true } : {}) });
}

/** Every way that a pawn's next roll could come out, without using an item. A Tripwire replaces the die with a 1, 2 or 3. */
export const nextDice = ({ inv }: Play, pawn: number): Dice[] =>
  (inv.tripped[pawn] ? [1, 2, 3] : FACES_OF_DIE).map((face) => ({ face, bonus: inv.bonus[pawn], capped: inv.tripped[pawn], slowed: inv.slowed[pawn], drain: inv.drains[pawn] }));

// ---------- what an item may be aimed at ----------

/** Items that set the die to a number of their own. */
const FACES: Partial<Record<ItemId, number>> = { [ITEM.paceSetter]: 4, [ITEM.perfectSix]: 6 };
/** Items that change the roll by a fixed amount. */
const BONUSES: Partial<Record<ItemId, number>> = { [ITEM.stride]: 2, [ITEM.brakes]: -1 };
const ANY = [''];
const FACES_OF_DIE = Array.from({ length: MATCH_RULES.dieSides }, (_, i) => i + 1);

/**
 * How the roll stands, or before it every way the die could still fall. Looking at all of them, rather than trying
 * one, needs no random number and never misses an item that only sometimes helps.
 */
function possibleDice(play: Play): Dice[] {
  const { turn } = play;
  if (turn.roll !== null) return [turn.dice];
  return nextDice(play, currentMove(play).pawn).map((dice) => ({ ...dice, bonus: dice.bonus + turn.dice.bonus }));
}

/**
 * Every target the match would accept for an item the moving pawn uses now: `''` when it needs none, and nothing
 * at all when it would do nothing. Works only from public information and the team's own, so the list itself never
 * tells a player something they shouldn't know.
 */
export function targetsFor(s: MatchState, play: Play, id: ItemId): string[] {
  const { turn, inv, race, opening, totalRounds, stars, ledger } = play;
  const move = currentMove(play);
  const { team, pawn, round } = move;
  if (ITEMS[id].type !== 'active') return [];
  const rolled = turn.roll !== null;
  const matters = (...changes: ((dice: Dice) => Partial<Dice>)[]) =>
    possibleDice(play).some((dice) => changes.some((change) => stepsFor({ ...dice, ...change(dice) }) !== stepsFor(dice)));
  const movesAgain = (p: number) => !!nextMove(opening, totalRounds, turn.turnId, (m) => m.pawn === p);
  const pawns = (ok: (pawn: number) => boolean) => race.pawns.flatMap((_, p) => (p !== pawn && ok(p) ? [`pawn/${p}`] : []));
  const rivals = (ok: (pawn: number) => boolean) => pawns((p) => teamOfPawn(p) !== team && ok(p));
  const teams = (what: string, ok: (team: number) => boolean) => stars.flatMap((_, t) => (t !== team && ok(t) ? [`${what}/${t}`] : []));
  const levers = (ok: (lever: LeverId) => boolean) => (Object.keys(LEVERS) as LeverId[]).filter(ok).map((l) => `lever/${l}`);
  const when = (ok: boolean) => (ok ? ANY : []);
  switch (id) {
    case ITEM.stride:
    case ITEM.brakes:
      return when(matters(({ bonus }) => ({ bonus: bonus + BONUSES[id]! })));
    case ITEM.doubleDice:
      return when(matters(...FACES_OF_DIE.map((second) => ({ bonus }: Dice) => ({ bonus: bonus + second }))));
    case ITEM.secondChance:
      return when(rolled && matters(...FACES_OF_DIE.map((face) => () => ({ face }))));
    case ITEM.paceSetter:
    case ITEM.perfectSix:
      return when(matters(() => ({ face: FACES[id]! })));
    case ITEM.loadedDice:
      return FACES_OF_DIE.flatMap((face) => (matters(() => ({ face })) ? [`face/${face}`] : []));
    case ITEM.reverseGear:
      // A roll that goes backwards anyway has no use for it.
      return when(race.trails[pawn].length > 1 && !inv.backwards[pawn] && !turn.backwards);
    case ITEM.relayBaton:
      return when(movesAgain(otherPawn(pawn)));
    case ITEM.deadWeight:
      return rivals(movesAgain);
    case ITEM.tripwire:
      return rivals((p) => movesAgain(p) && !inv.tripped[p]);
    case ITEM.detour:
      return rivals((p) => movesAgain(p) && !inv.detours[p]);
    case ITEM.bagSnatch:
      return rivals((p) => inv.bags[p].length > 0);
    case ITEM.gust:
      return rivals((p) => race.trails[p].length > 1);
    case ITEM.portal:
      return when(race.pawns[pawn] !== race.pawns[otherPawn(pawn)]);
    case ITEM.switcheroo:
      return pawns((p) => race.pawns[p] !== race.pawns[pawn]);
    case ITEM.remoteLever:
      return levers((l) => canPull(race, l));
    case ITEM.sabotage:
      // Only the team's own traps count. Leaving out a rival's would give it away (Q373, Q375).
      return rivalsMoveLater(play) ? levers((l) => !inv.traps.some((t) => t.lever === l && t.team === team)) : [];
    case ITEM.starCompass:
      return when(!race.star.revealed && !inv.compass.includes(team));
    case ITEM.starSignal:
      return when(farSites(race, ITEM_RULES.signalSteps).length > 0);
    case ITEM.timeCapsule:
      return when(round + ITEM_RULES.capsuleRounds <= totalRounds && available(ledger, team) >= ITEM_RULES.capsuleDeposit);
    case ITEM.heist:
      return [
        ...teams('coins', (t) => available(ledger, t) > 0),
        ...(available(ledger, team) >= ITEM_RULES.heistFee ? teams('star', (t) => stars[t] > 0) : []),
      ];
    case ITEM.starChallenge:
      return stars[team] > 0 ? teams('star', (t) => stars[t] > 0) : [];
    default:
      return [];
  }
}

/** Copies the moving pawn could use now. Empty once an item has been used or the pawn has set off. */
export function usableNow(s: MatchState, play: Play): { uid: number; targets: string[] }[] {
  const { turn, inv } = play;
  if (turn.used || turn.walking) return [];
  return inv.bags[currentMove(play).pawn].map(({ uid, id }) => ({ uid, targets: targetsFor(s, play, id) })).filter((x) => x.targets.length > 0);
}

/**
 * Whether there is a reason to stop between the roll and the first step. An item in the other bag counts, since it
 * may still be passed over (Q250). That holds for a full bag too: its controller may make room.
 */
export function mayUseAfterRoll(s: MatchState, play: Play): boolean {
  if (play.turn.used) return false;
  const { pawn } = currentMove(play);
  const { bags } = play.inv;
  return [...bags[pawn], ...bags[otherPawn(pawn)]].some((c) => targetsFor(s, play, c.id).length > 0);
}

// ---------- using one ----------

/** Uses one copy from the moving pawn's bag. It may leave a decision for whoever can defend. */
export function useItem(s: MatchState, play: Play, uid: number, target: string): void {
  const { turn, inv } = play;
  const move = currentMove(play);
  const copy = inv.bags[move.pawn].find((c) => c.uid === uid);
  rule(copy, 'not_held');
  rule(!turn.used && !turn.walking, 'item_window_closed');
  rule(targetsFor(s, play, copy.id).includes(target), 'invalid_target');
  takeOut(inv, move.pawn, uid);
  turn.used = true;
  turn.seen = turn.events.length;
  const [what, value] = target.split('/');
  const pawn = what === 'pawn' ? Number(value) : null;
  const team = what === 'coins' || what === 'star' ? Number(value) : null;
  const { name } = ITEMS[copy.id];
  if (copy.id === ITEM.sabotage) {
    // Q373: only the team hears about it. Even "used an item" would give it away, since every other item is named.
    bagNote(play, move.team, `Used ${name} on the ${LEVER_NAMES[value as LeverId].name}`);
  } else {
    const aim = pawn !== null ? ` on ${pawnName(s, pawn)}` : team !== null ? ` on ${teamName(s, team)}` : '';
    turn.events.push({ type: 'use', item: copy.id, pawn, team });
    note(s, `${teamName(s, move.team)} used ${name}${aim}`);
    bagNote(play, move.team, `Used ${name}${aim}`);
  }
  apply(s, play, move, copy, { pawn, team, lever: value as LeverId, face: Number(value), star: what === 'star' });
}

interface Aim {
  pawn: number | null;
  team: number | null;
  lever: LeverId;
  face: number;
  star: boolean;
}

function apply(s: MatchState, play: Play, move: Move, { id }: Copy, aim: Aim): void {
  const { turn, inv, race, ledger } = play;
  const { team, pawn } = move;
  /** Changes the roll now, or keeps the change for the roll to come. */
  const change = (dice: Partial<Dice>) => {
    Object.assign(turn.dice, dice);
    if (turn.roll !== null) showRoll(play, id);
  };
  const personal = { item: id, by: team, team: teamOfPawn(aim.pawn ?? 0), pawn: aim.pawn, stoppedBy: ITEM.shield, coins: 0, lever: null, winner: null };
  switch (id) {
    case ITEM.stride:
    case ITEM.brakes:
      return change({ bonus: turn.dice.bonus + BONUSES[id]! });
    case ITEM.doubleDice:
      return change({ bonus: turn.dice.bonus + uniform(powerDraw(s), 1, MATCH_RULES.dieSides) });
    case ITEM.secondChance:
      return change({ face: uniform(powerDraw(s), 1, MATCH_RULES.dieSides) });
    case ITEM.paceSetter:
    case ITEM.perfectSix:
      return change({ face: FACES[id]! });
    case ITEM.loadedDice:
      return change({ face: aim.face });
    case ITEM.reverseGear:
      turn.reverse = true;
      return;
    case ITEM.relayBaton:
      inv.bonus[otherPawn(pawn)] += 4;
      return;
    case ITEM.portal:
      return jump(play, id, [{ pawn, to: race.pawns[otherPawn(pawn)] }], []);
    case ITEM.remoteLever:
      return pull(s, play, aim.lever);
    case ITEM.sabotage:
      inv.traps.push({ lever: aim.lever, team });
      return;
    case ITEM.starCompass:
      inv.compass.push(team);
      return;
    case ITEM.starSignal:
      return signalStar(s, play, powerDraw(s));
    case ITEM.timeCapsule: {
      const { capsuleDeposit: amount, capsuleRounds } = ITEM_RULES;
      post(ledger, { id: `deposit/${turn.turnId}`, reason: 'deposit', from: team, amount });
      inv.capsules.push({ team, buried: turn.turnId, due: turn.turnId + capsuleRounds * play.opening.order.length });
      turn.events.push({ type: 'coins', why: id, changes: [{ team, coins: -amount }] });
      return;
    }
    case ITEM.switcheroo:
      if (teamOfPawn(aim.pawn!) === team) return swap(play, pawn, aim.pawn!);
      return threaten(s, play, { ...personal, loss: 'move' });
    case ITEM.deadWeight:
    case ITEM.tripwire:
    case ITEM.detour:
    case ITEM.gust:
      return threaten(s, play, { ...personal, loss: 'move' });
    case ITEM.bagSnatch:
      return threaten(s, play, { ...personal, loss: 'item' });
    case ITEM.heist: {
      const rival = aim.team!;
      const threat = { ...personal, team: rival, pawn: null };
      if (!aim.star) return threaten(s, play, { ...threat, loss: 'coins', coins: Math.min(ITEM_RULES.heistCoins, available(ledger, rival)) });
      post(ledger, { id: `heist/${turn.turnId}`, reason: 'heist', from: team, amount: ITEM_RULES.heistFee });
      turn.events.push({ type: 'coins', why: id, changes: [{ team, coins: -ITEM_RULES.heistFee }] });
      const won = simulateContest(id, s.seed, s.streams);
      turn.events.push({ type: 'contest', item: id, team, rival, won, players: [] });
      if (!won) return note(s, `${teamName(s, rival)} stopped the Heist (simulated)`);
      return threaten(s, play, { ...threat, loss: 'star', stoppedBy: ITEM.insurance, winner: team });
    }
    case ITEM.starChallenge: {
      const rival = aim.team!;
      // One against one: whoever used it, and whoever moves next for the rival. It is no ordinary Duel, so it leaves
      // the order of those alone.
      const sides = [sideOf(play, team, [move.seat]), sideOf(play, rival, pairOf(play.opening, turn.turnId, rival).slice(0, 1))];
      openContest(play, { type: 'starChallenge', sides, stake: { kind: 'star', amount: 0 } });
      // The item is gone and both sides are set. The others may bet on it before it is played: see `encounters.ts`.
      beginEncounter(play, { next: 'locked' });
      return;
    }
    default:
      rule(false, 'invalid_target');
  }
}

/** Moves the star that is for sale to a random site far away. There has to be one. */
export function signalStar(s: MatchState, play: Play, draw: () => number): void {
  const sites = farSites(play.race, ITEM_RULES.signalSteps);
  const site = sites[uniform(draw, 0, sites.length - 1)];
  const shown = moveStar(play.race, site);
  play.turn.events.push({ type: 'signal', site });
  note(s, 'The star moved');
  if (shown) revealNext(play);
}

/** Moves pawns without walking. The pawn whose turn it is may buy a star it arrives on (Q150). */
export function jump(play: Play, item: ItemId | null, moves: { pawn: number; to: SpaceId }[], later: number[], by?: Mover): void {
  const { turn, race } = play;
  const shown = warp(race, moves, later);
  turn.events.push({ type: 'warp', item, moves, path: [], ...(by ? { by } : {}) });
  if (shown) revealNext(play);
  const { pawn } = currentMove(play);
  if (!moves.some((m) => m.pawn === pawn)) return;
  // Whatever was still open about the star belongs to the space it stood on.
  turn.todo = turn.todo.filter((job) => job !== 'star');
  if (!later.includes(pawn)) turn.todo.push('star');
}

/** Swaps two pawns. Those in `later` may only buy a star they arrive on once their own turn begins (Q150). */
export const swap = (play: Play, a: number, b: number, later = [b], item: ItemId | null = ITEM.switcheroo, by?: 'trickster') =>
  jump(play, item, [{ pawn: a, to: play.race.pawns[b] }, { pawn: b, to: play.race.pawns[a] }], later, by);

// ---------- levers ----------

/**
 * Pulls a lever, from its space or from far away. The oldest trap on it goes off first, and any others wait (Q375).
 * After a Duel, `team` can be one whose turn it isn't.
 */
export function pull(s: MatchState, play: Play, lever: LeverId, team = currentMove(play).team): void {
  const { inv, turn, ledger } = play;
  const at = inv.traps.findIndex((t) => t.lever === lever);
  if (at < 0) return finishPull(s, play, lever, team);
  inv.traps.splice(at, 1);
  turn.events.push({ type: 'trap', lever });
  note(s, `The ${LEVER_NAMES[lever].name} was trapped`);
  const coins = Math.min(ITEM_RULES.sabotageCoins, available(ledger, team));
  if (!coins) return finishPull(s, play, lever, team);
  threaten(s, play, { item: ITEM.sabotage, by: null, team, pawn: null, stoppedBy: ITEM.shield, loss: 'coins', coins, lever, winner: null });
}

function finishPull(s: MatchState, play: Play, lever: LeverId, team: number): void {
  play.turn.events.push({ type: 'lever', lever, pulled: true, ...(team === currentMove(play).team ? {} : { team }) });
  note(s, `${teamName(s, team)} pulled the ${LEVER_NAMES[lever].name}`);
  if (pullLever(play.race, lever)) revealNext(play);
}

// ---------- attack and defence ----------

/** Copies that could stop this attack: from the pawn's own bag, or from either bag if the team's coins or star are at stake. */
export function defences({ inv }: Play, { team, pawn, stoppedBy }: Attack): { pawn: number; copy: Copy }[] {
  const bags = pawn === null ? [2 * team, 2 * team + 1] : [pawn];
  return bags.flatMap((p) => {
    const copy = holds(inv, p, stoppedBy);
    return copy ? [{ pawn: p, copy }] : [];
  });
}

/**
 * Gives the other side its five seconds to defend. It always does, even when they have nothing to defend with:
 * carrying on at once would show the room that they can't (Q374).
 */
export function threaten(s: MatchState, play: Play, attack: Attack): void {
  const { team, pawn } = attack;
  const seats = pawn === null ? [...play.opening.teams[team].controllers] : [controllerOf(play, pawn)];
  ask(s, play, { kind: 'defend', attack }, seats);
  s.endsAt = (play.turn.readyAt ?? s.now) + ITEM_RULES.defendMs;
}

/** Uses up a defender's item and calls the attack off. */
export function block(s: MatchState, play: Play, attack: Attack, uid: number): void {
  const found = defences(play, attack).find((d) => d.copy.uid === uid);
  rule(found, 'not_held');
  takeOut(play.inv, found.pawn, uid);
  const { team, stoppedBy } = attack;
  play.turn.events.push({ type: 'block', team, item: stoppedBy });
  note(s, `${teamName(s, team)} used ${ITEMS[stoppedBy].name}`);
  bagNote(play, team, `Used ${ITEMS[stoppedBy].name} ${attack.item === 'duel' ? 'in a Duel' : `against ${ITEMS[attack.item].name}`}`);
  // The bank still pays whoever won a Star Challenge or a Duel, without raising the price.
  if (attack.item === ITEM.starChallenge || attack.item === 'duel') {
    moveStars(play, attack.item, [{ team: attack.winner!, stars: 1 }]);
    contestNow(play).settled = 'insured';
  }
  if (attack.lever) finishPull(s, play, attack.lever, team);
}

/** Nobody stopped it, so it takes effect. */
export function strike(s: MatchState, play: Play, attack: Attack): void {
  const { inv, race, turn, ledger } = play;
  const { pawn: target, team, by, item, coins } = attack;
  const move = currentMove(play);
  switch (item) {
    case ITEM.deadWeight:
      inv.bonus[target!] -= 2;
      return;
    case ITEM.tripwire:
      inv.tripped[target!] = true;
      return;
    case ITEM.detour:
      inv.detours[target!] = { team: by!, seat: move.seat };
      return;
    case ITEM.switcheroo:
      return swap(play, move.pawn, target!);
    case ITEM.gust: {
      const { path, shown } = pushBack(race, target!, uniform(movementDraw(s), 2, 6));
      turn.events.push({ type: 'warp', item, moves: [{ pawn: target!, to: race.pawns[target!] }], path });
      if (shown) revealNext(play);
      return;
    }
    case ITEM.bagSnatch: {
      const bag = inv.bags[target!];
      const copy = takeOut(inv, target!, bag[uniform(powerDraw(s), 0, bag.length - 1)].uid);
      // The Bag Snatch itself left a free slot.
      inv.bags[move.pawn].push(copy);
      turn.events.push({ type: 'snatch', from: target!, to: move.pawn, item: isPowerful(copy.id) ? copy.id : null });
      bagNote(play, team, `${teamName(s, by!)} took ${ITEMS[copy.id].name} from pawn ${pawnLetter(target!)}`);
      bagNote(play, by!, `Took ${ITEMS[copy.id].name} from ${pawnName(s, target!)}`);
      return;
    }
    case ITEM.sabotage:
      post(ledger, { id: `sabotage/${turn.turnId}/${attack.lever}`, reason: 'sabotage', from: team, amount: coins });
      turn.events.push({ type: 'coins', why: item, changes: [{ team, coins: -coins }] });
      return finishPull(s, play, attack.lever!, team);
    case 'duel':
    case ITEM.starChallenge:
      contestNow(play).settled = 'paid';
      return moveStars(play, item, [{ team, stars: -1 }, { team: attack.winner!, stars: 1 }]);
    case ITEM.heist:
      if (attack.loss === 'star') {
        note(s, `${teamName(s, by!)} stole a star from ${teamName(s, team)}`);
        return moveStars(play, item, [{ team, stars: -1 }, { team: by!, stars: 1 }]);
      }
      post(ledger, { id: `theft/${turn.turnId}`, reason: 'theft', from: team, to: by, amount: coins });
      turn.events.push({ type: 'coins', why: item, changes: [{ team, coins: -coins }, { team: by!, coins }] });
      return note(s, `${teamName(s, by!)} took ${coins} coins from ${teamName(s, team)}`);
    default:
      throw new Error(`item ${item} does not attack`);
  }
}

export function moveStars(play: Play, why: Cause, changes: { team: number; stars: number }[]): void {
  for (const { team, stars } of changes) play.stars[team] += stars;
  play.turn.events.push({ type: 'stars', why, changes });
}

// ---------- effects that come due ----------

/** Opens the Time Capsules that are due on this turn, and pays the team that buried them. */
export function openCapsules(s: MatchState, play: Play): void {
  const { inv, ledger, turn } = play;
  const { team } = currentMove(play);
  for (const { buried } of inv.capsules.filter((c) => c.due === turn.turnId)) {
    const { capsulePays: amount, capsuleDeposit: principal } = ITEM_RULES;
    post(ledger, { id: `mature/${buried}`, reason: 'maturity', to: team, amount, principal });
    turn.events.push({ type: 'coins', why: ITEM.timeCapsule, changes: [{ team, coins: amount }] });
    note(s, `${teamName(s, team)}’s Time Capsule paid ${amount} coins`);
  }
  inv.capsules = inv.capsules.filter((c) => c.due !== turn.turnId);
}

/** Tries a Counterfeit Coin. Returns whether it was noticed, which costs a fine and the star. */
export function counterfeitCaught(s: MatchState, play: Play, uid: number, id: string): boolean {
  const { ledger, turn } = play;
  const { team, pawn } = currentMove(play);
  takeOut(play.inv, pawn, uid);
  if (powerDraw(s)() >= ITEM_RULES.counterfeitRisk) return false;
  const fine = Math.min(ITEM_RULES.counterfeitFine, available(ledger, team));
  if (fine) post(ledger, { id, reason: 'fine', from: team, amount: fine });
  turn.events.push({ type: 'star', result: 'caught', price: askingPrice(play) });
  if (fine) turn.events.push({ type: 'coins', why: ITEM.counterfeit, changes: [{ team, coins: -fine }] });
  note(s, `${teamName(s, team)} was caught with a Counterfeit Coin`);
  return true;
}
