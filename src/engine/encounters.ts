import { LEVERS, type LeverId } from '../shared/board';
import { BOSS_RULES } from '../shared/boss';
import { SOLO_RULES, type Contest, type EncounterDecision, type EncounterStep, type Side, type SoloPrize, type Stake, type StakeKind } from '../shared/encounters';
import { isPowerful, ITEM, ITEM_RULES, ITEMS } from '../shared/items';
import { pawnLetter, type MatchQuestion } from '../shared/match';
import { openBetting, settleBets } from './betting';
import { offerCredit, ordinaryPrice, redeemTicket } from './casino';
import { coinStake, itemsAtStake, nextFormat, raiseLimit, shortlist, stakeMenu, starsAtStake } from './foundation/duels';
import { rule } from './foundation/errors';
import { acquire, drawFree, freeItems, isFull, putIn, takeOut, uniform } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { canPull } from './foundation/race';
import { nextMove, pairOf, rolesOf } from './foundation/schedule';
import { stream } from './foundation/streams';
import { ask, bagNote, beginEncounter as begin, contestNow, controllerOf, currentMove, note, openContest, otherPawn, sideOf, speakerOf, teamName, type MatchState, type Play } from './play';
import { pull, swap, threaten } from './powers';
import { simulateContest, simulatedSkill, simulateDuel, simulateSolo } from './simulatedContests';
import { worthHaving } from './worth';

/**
 * Duels and Solo challenges, from landing on the space until everything they bring is settled. `match.ts` starts one
 * and calls `carryOnEncounter` until it is over. A Star Challenge comes in from `powers.ts` once it is already `locked`.
 *
 * Everything about a contest is final once it is `locked`. Then spectators may bet (`betting.ts`), and only after that is
 * the outcome drawn. Every draw comes from a sequence of its own and is saved with the input that led to it.
 */

const draws = (name: string, times: number, plus: number) => (s: MatchState) => stream(s.streams, name, s.seed * times + plus);
const formatDraw = draws('duelFormats', 8713, 2107);
const rivalDraw = draws('duelRivals', 7349, 1319);
const spinDraw = draws('duelSpins', 4793, 2689);
const stakeDraw = draws('duelStakes', 9241, 577);
const prizeDraw = draws('duelPrizes', 3583, 1987);
const soloDraw = draws('solo', 6917, 829);

const other = (contest: Contest, team: number): Side => contest.sides.find((x) => x.team !== team)!;
const sideFor = (contest: Contest, team: number): Side => contest.sides.find((x) => x.team === team)!;
const show = (play: Play): Contest => structuredClone(contestNow(play));
const both = (team: number) => [2 * team, 2 * team + 1];

// ---------- a Duel ----------

/** A pawn landed on a Duel space, and there is no way around it. */
export function startDuel(s: MatchState, play: Play): void {
  const { team, seat } = currentMove(play);
  const { members, cash } = play.ledger;
  // A team that plays alone still uses up its place in the order of formats.
  const teamDraw = nextFormat(play.formats, formatDraw(s));
  const { rivals, safe } = shortlist({ coins: cash, stars: play.stars }, members, team, teamDraw, rivalDraw(s));
  const list = rivals.map((r) => sideOf(play, r.team, r.paired ? pairOf(play.opening, play.turn.turnId, r.team) : [r.seat!]));
  openContest(play, { type: 'duel', format: teamDraw && members[team].length > 1 ? 'team' : 'individual', sides: [sideOf(play, team, [seat])] });
  begin(play, { rivals: list, safe, next: 'rival' });
  note(s, `${teamName(s, team)} landed on a Duel space`);
  play.turn.events.push({ type: 'duel', contest: show(play), rivals: structuredClone(list) });
  if (list.length === 1) settleRival(s, play, list[0], 'only');
}

/** The rival is final. Only now are the stakes drawn, so nobody could choose a rival by them. */
function settleRival(s: MatchState, play: Play, rival: Side, how: 'picked' | 'spun' | 'only'): void {
  const encounter = play.encounter!;
  const contest = contestNow(play);
  const { team, seat, turn } = currentMove(play);
  const paired = rival.players.length > 1;
  contest.format = paired ? 'team' : 'individual';
  contest.sides = [sideOf(play, team, paired ? pairOf(play.opening, turn, team) : [seat]), rival];
  play.turn.events.push({ type: 'rival', contest: show(play), rivals: structuredClone(encounter.rivals), how });
  note(s, `${teamName(s, team)} duels ${teamName(s, rival.team)}`);

  const draw = stakeDraw(s);
  const { round } = contest;
  const poorest = poorestOf(play, contest);
  const menu = stakeMenu({ safe: encounter.safe, poorest, round, rounds: play.totalRounds, possible: possibleStakes(play, team, rival.team) }, draw);
  encounter.stakes = menu.map((kind) => ({ kind, amount: kind === 'coins' ? coinStake(ordinaryPrice(play), poorest, draw) : 0 }));
  if (encounter.stakes.length === 1) settleStake(play, encounter.stakes[0]);
  else encounter.next = 'stake';
}

const poorestOf = (play: Play, { sides }: Contest) => Math.min(...sides.map((x) => play.ledger.cash[x.team]));

/** What two teams could play for besides coins. A stake that neither could use any more is never offered (Q254). */
export function possibleStakes(play: Play, a: number, b: number): StakeKind[] {
  const { opening, totalRounds, turn, inv, race, stars } = play;
  const { pawn, round } = currentMove(play);
  const later = (fits: Parameters<typeof nextMove>[3]) => !!nextMove(opening, totalRounds, turn.turnId, fits);
  const target = nextPawnOf(play, b);
  const list: StakeKind[] = [];
  if (race.pawns[pawn] !== race.pawns[target] && later((m) => m.pawn === pawn || m.pawn === target)) list.push('swap');
  list.push('ticket');
  if (openLevers(play).length && later(() => true)) list.push('lever');
  if (dicePair(play, a, b) && dicePair(play, b, a)) list.push('dice');
  // Whether anyone carries something is public, but not what.
  if (itemsAtStake(round, totalRounds) && [a, b].every((t) => both(t).some((p) => inv.bags[p].length) && later((m) => m.team === t))) list.push('item');
  if (starsAtStake(round, totalRounds) && stars[a] && stars[b]) list.push('star');
  return list;
}

const nextPawnOf = (play: Play, team: number): number => rolesOf(play.opening, play.turn.turnId, team)[0].pawn;
export const openLevers = ({ race }: Play): LeverId[] => (Object.keys(LEVERS) as LeverId[]).filter((l) => canPull(race, l));

/** The loser's next pawn to roll, and the winner's next one after that. Null if there is no such pair, or that roll is already spoken for. */
export function dicePair(play: Play, loser: number, winner: number): [from: number, to: number] | null {
  const { opening, totalRounds, turn, inv } = play;
  const from = nextMove(opening, totalRounds, turn.turnId, (m) => m.team === loser);
  const to = from && nextMove(opening, totalRounds, from.turn, (m) => m.team === winner);
  return to && inv.drains[from.pawn] === null ? [from.pawn, to.pawn] : null;
}

function settleStake(play: Play, stake: Stake): void {
  const encounter = play.encounter!;
  const contest = contestNow(play);
  contest.stake = { ...stake };
  play.turn.events.push({ type: 'stake', contest: show(play) });
  encounter.next = mostFor(play) > stake.amount ? 'raise' : 'locked';
}

/** The most the coins at stake could be raised to, or 0 for any other stake. */
const mostFor = (play: Play): number => (contestNow(play).stake?.kind === 'coins' ? raiseLimit(ordinaryPrice(play), poorestOf(play, contestNow(play))) : 0);

function answerRaise(s: MatchState, play: Play, amount: number | null): void {
  const encounter = play.encounter!;
  const contest = contestNow(play);
  const team = encounter.raiser;
  if (amount !== null) {
    const from = contest.stake!.amount;
    rule(amount > from && amount <= mostFor(play), 'invalid_option');
    contest.raise = { team, from, to: amount, accepted: null };
    play.turn.events.push({ type: 'raise', contest: show(play) });
    note(s, `${teamName(s, team)} wants to raise the Duel to ${amount} coins`);
    encounter.next = 'reply';
  } else if (team === contest.sides[0].team) encounter.raiser = contest.sides[1].team;
  else encounter.next = 'locked';
}

/** Yes or no, that was the only raise of this Duel. */
function answerReply(s: MatchState, play: Play, accepted: boolean): void {
  const contest = contestNow(play);
  const raise = contest.raise!;
  raise.accepted = accepted;
  if (accepted) contest.stake!.amount = raise.to;
  play.turn.events.push({ type: 'reply', contest: show(play) });
  note(s, `${teamName(s, other(contest, raise.team).team)} ${accepted ? 'agreed' : `kept it at ${raise.from} coins`}`);
  play.encounter!.next = 'locked';
}

/** Q384 A: the bank pays whoever beats a marked team, once for each contest. Marked teams can't collect from each other. */
function payBounty(s: MatchState, play: Play, winner: number, loser: number): void {
  const { bounty, ledger, turn } = play;
  if (!bounty?.marked.includes(loser) || bounty.marked.includes(winner)) return;
  const amount = BOSS_RULES.bountyCoins;
  post(ledger, { id: `bounty/${contestNow(play).id}`, reason: 'bounty', to: winner, amount });
  turn.events.push({ type: 'coins', why: 'bounty', changes: [{ team: winner, coins: amount }] });
  note(s, `${teamName(s, winner)} collected the bounty on ${teamName(s, loser)}`);
}

/** Moves the stake of a Duel that has been played, or asks the winner what to do with it. */
function settleDuel(s: MatchState, play: Play): void {
  const encounter = play.encounter!;
  const contest = contestNow(play);
  const [a, b] = contest.sides;
  const [winner, loser] = contest.won ? [a, b] : [b, a];
  const { ledger, inv, turn } = play;
  note(s, `${teamName(s, winner.team)} won the Duel against ${teamName(s, loser.team)} (simulated)`);
  payBounty(s, play, winner.team, loser.team);
  encounter.next = 'end';
  const stake = contest.stake!;
  switch (stake.kind) {
    case 'coins': {
      const before = ledger.cash[loser.team];
      post(ledger, { id: `duel/${contest.id}`, reason: 'duel', from: loser.team, to: winner.team, amount: stake.amount });
      turn.events.push({ type: 'coins', why: 'duel', changes: [{ team: loser.team, coins: -stake.amount }, { team: winner.team, coins: stake.amount }] });
      contest.settled = 'paid';
      // A team that only now fell into debt may bet its way out at once.
      if (before >= 0 && ledger.cash[loser.team] < 0) offerCredit(play, loser.team, [speakerOf(play, loser)]);
      return;
    }
    case 'star':
      return threaten(s, play, { item: 'duel', by: winner.team, team: loser.team, pawn: null, stoppedBy: ITEM.insurance, loss: 'star', coins: 0, lever: null, winner: winner.team });
    case 'item': {
      // Q379 A: every item the loser carries is as likely as any other.
      const copies = both(loser.team).flatMap((from) => inv.bags[from].map((copy) => ({ from, copy })));
      const { from, copy } = copies[uniform(prizeDraw(s), 0, copies.length - 1)];
      encounter.item = { id: copy.id, uid: copy.uid, from };
      return deliver(s, play);
    }
    case 'swap':
      encounter.next = 'places';
      return;
    case 'lever':
      encounter.next = 'remote';
      return;
    case 'dice': {
      const [from, to] = dicePair(play, loser.team, winner.team)!;
      inv.drains[from] = to;
      turn.events.push({ type: 'drain', from, to });
      contest.settled = 'paid';
      return;
    }
    case 'ticket':
      redeemTicket(s, play, winner.team, `duel/${contest.id}`);
      contest.settled = 'paid';
  }
}

/** Plays a Star Challenge. The item was used up before anyone could bet, so there is no way back from here. */
function settleChallenge(s: MatchState, play: Play): void {
  const contest = contestNow(play);
  const [a, b] = contest.sides;
  const item = ITEM.starChallenge;
  contest.won = simulateContest(item, s.seed, s.streams);
  play.turn.events.push({ type: 'contest', item, team: a.team, rival: b.team, won: contest.won, players: contest.sides.flatMap((x) => x.players) });
  settleBets(s, play);
  const [winner, loser] = contest.won ? [a, b] : [b, a];
  note(s, `${teamName(s, winner.team)} won the Star Challenge (simulated)`);
  payBounty(s, play, winner.team, loser.team);
  play.encounter!.next = 'end';
  threaten(s, play, { item, by: a.team, team: loser.team, pawn: null, stoppedBy: ITEM.insurance, loss: 'star', coins: 0, lever: null, winner: winner.team });
}

/** The side that has the prize of a contest that has been played. */
const winnerOf = ({ sides, won }: Contest): Side => (won ? sides[0] : sides[1]);

function leave(s: MatchState, play: Play, what: StakeKind): void {
  const contest = contestNow(play);
  const { team } = winnerOf(contest);
  if (contest.type === 'duel') contest.settled = 'left';
  play.turn.events.push({ type: 'left', team, what });
  note(s, `${teamName(s, team)} left the prize`);
}

// ---------- a Solo challenge ----------

/** A pawn landed on a Solo space. */
export function startSolo(s: MatchState, play: Play): void {
  const { team, seat, pawn, round } = currentMove(play);
  const { opening, totalRounds, turn, ledger } = play;
  const draw = soloDraw(s);
  // Always two numbers, so nobody's wallet can shift what later challenges bring.
  const [what, version] = [draw(), draw()];
  const wanted: SoloPrize['kind'] = what < 0.5 ? 'coins' : what < 0.9 ? 'item' : 'steps';
  // A prize that can't be used any more is paid in coins (Q254).
  const usable = { coins: true, item: freeItems(round, totalRounds).some((id) => worthHaving(play, id)), steps: !!nextMove(opening, totalRounds, turn.turnId, (m) => m.pawn === pawn) };
  const kind = usable[wanted] ? wanted : 'coins';
  const hard = version < 0.2 && available(ledger, team) >= SOLO_RULES.hardLoss;
  openContest(play, { type: 'solo', sides: [sideOf(play, team, [seat])], prize: prizeOf(kind, false) });
  begin(play, { next: hard ? 'solo' : 'locked' });
  note(s, `${teamName(s, team)} landed on a Solo space`);
  play.turn.events.push({ type: 'solo', contest: show(play), hard });
}

/** The hard version doubles it. */
export const prizeOf = (kind: SoloPrize['kind'], hard: boolean): SoloPrize => ({ kind, amount: { coins: SOLO_RULES.coins, item: 1, steps: SOLO_RULES.steps }[kind] * (hard ? 2 : 1) });

function settleSolo(s: MatchState, play: Play): void {
  const encounter = play.encounter!;
  const contest = contestNow(play);
  const { team, pawn } = currentMove(play);
  const { ledger, inv, turn } = play;
  const id = `solo/${contest.id}`;
  encounter.next = 'end';
  note(s, `${teamName(s, team)} ${contest.won ? 'beat' : 'lost'} the ${contest.hard ? 'hard ' : ''}Solo challenge (simulated)`);
  contest.settled = contest.won || contest.hard ? 'paid' : 'nothing';
  if (!contest.won) {
    if (!contest.hard) return;
    // They had it when they chose this. An ordinary loss never makes a debt.
    const amount = Math.min(SOLO_RULES.hardLoss, available(ledger, team));
    post(ledger, { id, reason: 'soloLoss', from: team, amount });
    turn.events.push({ type: 'coins', why: 'solo', changes: [{ team, coins: -amount }] });
    return;
  }
  const { kind, amount } = contest.prize!;
  if (kind === 'coins') paySolo(play, id, amount);
  else if (kind === 'steps') {
    inv.bonus[pawn] += amount;
    turn.events.push({ type: 'steps', pawn, steps: amount });
  } else {
    encounter.items = amount;
    nextSoloItem(s, play);
  }
}

function paySolo(play: Play, id: string, amount: number): void {
  const { team } = currentMove(play);
  post(play.ledger, { id, reason: 'solo', to: team, amount });
  play.turn.events.push({ type: 'coins', why: 'solo', changes: [{ team, coins: amount }] });
}

/** Draws one more item for the winner, by the odds of an Item space. If nothing is any use by now, coins stand in for it (Q254). */
function nextSoloItem(s: MatchState, play: Play): void {
  const encounter = play.encounter!;
  const { team, round } = currentMove(play);
  const behind = Math.max(...play.stars) - play.stars[team];
  const [id] = drawFree({ round, rounds: play.totalRounds, behind }, soloItemDraw(s), (item) => worthHaving(play, item));
  if (id !== undefined) {
    encounter.item = { id, uid: null, from: null };
    return deliver(s, play);
  }
  paySolo(play, `solo/${contestNow(play).id}/${encounter.items}`, SOLO_RULES.coins);
  handedOver(s, play);
}
const soloItemDraw = draws('soloItems', 5813, 2203);

// ---------- won items ----------

/**
 * The bag that an item is meant for: of the pawn that landed, or the one its winner decides for. Whoever plays for a
 * trio may decide for neither bag. Then it is the bag of the pawn that moves next.
 */
function bagFor(play: Play): number {
  const { pawn, team } = currentMove(play);
  const winner = winnerOf(contestNow(play));
  if (winner.team === team) return pawn;
  const seat = speakerOf(play, winner);
  const pawns = rolesOf(play.opening, play.turn.turnId, winner.team).map((r) => r.pawn);
  return pawns.find((p) => controllerOf(play, p) === seat) ?? pawns[0];
}

/** Puts a won item into a free slot: of that bag, or else of the other one. Without any, whoever decides for that bag has to make room. */
function deliver(s: MatchState, play: Play): void {
  const { inv } = play;
  const meant = bagFor(play);
  const to = [meant, otherPawn(meant)].find((p) => !isFull(inv, p));
  if (to === undefined) play.encounter!.next = 'room';
  else receive(s, play, to, null);
}

function receive(s: MatchState, play: Play, to: number, replace: number | null): void {
  const { inv, turn } = play;
  const { id, uid, from } = play.encounter!.item!;
  const { team } = winnerOf(contestNow(play));
  const item = isPowerful(id) ? id : null;
  const { name } = ITEMS[id];
  if (from === null) {
    const out = inv.bags[to].find((c) => c.uid === replace);
    acquire(inv, to, id, turn.turnId, replace);
    if (out) bagNote(play, team, `Threw out ${ITEMS[out.id].name} to make room`);
    turn.events.push({ type: 'gain', item });
    bagNote(play, team, `Won ${name} for pawn ${pawnLetter(to)}`);
  } else {
    if (replace !== null) bagNote(play, team, `Threw out ${ITEMS[takeOut(inv, to, replace).id].name} to make room`);
    putIn(inv, to, takeOut(inv, from, uid!));
    turn.events.push({ type: 'snatch', from, to, item });
    bagNote(play, team, `Won ${name} from ${teamName(s, from >> 1)} for pawn ${pawnLetter(to)}`);
    bagNote(play, from >> 1, `Lost ${name} from pawn ${pawnLetter(from)} to ${teamName(s, team)}`);
  }
  note(s, `${teamName(s, team)} won ${item === null ? 'an item' : name}`);
  if (contestNow(play).type === 'duel') contestNow(play).settled = 'paid';
  handedOver(s, play);
}

/** One item is dealt with. The hard Solo version has a second one. */
function handedOver(s: MatchState, play: Play): void {
  const encounter = play.encounter!;
  encounter.item = null;
  encounter.next = 'end';
  if (encounter.items > 0 && --encounter.items > 0) nextSoloItem(s, play);
}

// ---------- the flow ----------

/**
 * Carries the encounter on until someone has to decide, and then returns true. Returns false once there is nothing
 * left of it, apart from a wager on credit, which `match.ts` lets the team make first.
 */
export function carryOnEncounter(s: MatchState, play: Play): boolean {
  const encounter = play.encounter!;
  const contest = contestNow(play);
  if (encounter.next === 'end') {
    play.encounter = null;
    return false;
  }
  if (encounter.next === 'locked') {
    // Nothing about the contest changes from here on, and nothing has been drawn.
    if (contest.skill === null) {
      contest.skill = simulatedSkill(contest.type, contest.turn);
      if (openBetting(s, play)) return true;
      // While bets are open the screens show who plays and for what. Otherwise they do it here.
      if (contest.type === 'duel' || contest.hard) play.turn.events.push({ type: 'ready', contest: show(play) });
    }
    if (contest.type === 'starChallenge') settleChallenge(s, play);
    else {
      contest.won = contest.type === 'duel' ? simulateDuel(s.seed, s.streams) : simulateSolo(contest.hard, s.seed, s.streams);
      play.turn.events.push({ type: 'outcome', contest: show(play) });
      settleBets(s, play);
      if (contest.type === 'duel') settleDuel(s, play);
      else settleSolo(s, play);
    }
    // Defending a star is already being asked. Credit comes before the end.
    return play.choice !== null;
  }
  ask(s, play, { kind: encounter.next }, [deciderOf(play, encounter.next)]);
  return true;
}

/** Q378 A: one player speaks for each side. Only throwing something out is up to whoever decides for that bag (Q250). */
function deciderOf(play: Play, step: EncounterStep): number {
  const contest = contestNow(play);
  switch (step) {
    case 'raise':
      return speakerOf(play, sideFor(contest, play.encounter!.raiser));
    case 'reply':
      return speakerOf(play, other(contest, contest.raise!.team));
    case 'places':
    case 'remote':
      return speakerOf(play, winnerOf(contest));
    case 'room':
      return controllerOf(play, bagFor(play));
    default:
      return speakerOf(play, contest.sides[0]);
  }
}

/** The part of a decision that anyone may see. */
export function encounterDecision(play: Play, step: EncounterStep): EncounterDecision {
  const contest = show(play);
  const { rivals, stakes } = play.encounter!;
  switch (step) {
    case 'rival':
      return { kind: step, contest, rivals: structuredClone(rivals) };
    case 'stake':
      return { kind: step, contest, stakes: structuredClone(stakes) };
    case 'raise':
      return { kind: step, contest, most: mostFor(play) };
    case 'places':
      return { kind: step, contest, pawns: placesOf(play, contest) };
    default:
      return { kind: step, contest };
  }
}

/** The pawn that landed, and the rival's next one to move. */
const placesOf = (play: Play, contest: Contest): [number, number] => [currentMove(play).pawn, nextPawnOf(play, contest.sides[1].team)];

/** The same for whoever decides, with every answer the match would accept now. */
export function encounterQuestion(play: Play, step: EncounterStep): MatchQuestion {
  const decision = encounterDecision(play, step);
  switch (decision.kind) {
    case 'rival':
      return { ...decision, options: [...decision.rivals.map((r) => `pick/${r.team}`), 'spin'] };
    case 'stake':
      return { ...decision, options: decision.stakes.map((x) => `stake/${x.kind}`) };
    case 'raise': {
      const { amount } = decision.contest.stake!;
      return { ...decision, options: [...Array.from({ length: decision.most - amount }, (_, i) => `raise/${amount + 1 + i}`), 'keep'] };
    }
    case 'reply':
      return { ...decision, options: ['accept', 'keep'] };
    case 'solo':
      return { ...decision, options: ['standard', 'hard'] };
    case 'places':
      return { ...decision, options: ['swap', 'leave'] };
    case 'remote':
      return { ...decision, options: [...openLevers(play).map((l) => `pull/${l}`), 'leave'] };
    case 'room': {
      const to = bagFor(play);
      const bag = play.inv.bags[to];
      return { ...decision, item: play.encounter!.item!.id, to, options: [...(bag.length < ITEM_RULES.bagSize ? ['take'] : bag.map((c) => `swap/${c.uid}`)), 'leave'] };
    }
  }
}

/** Settles one answer. What it may be was checked against `encounterQuestion`. */
export function answerEncounter(s: MatchState, play: Play, step: EncounterStep, option: string): void {
  const encounter = play.encounter!;
  const contest = contestNow(play);
  const [what, value] = option.split('/');
  switch (step) {
    case 'rival': {
      const spun = what === 'spin';
      const rival = spun ? encounter.rivals[uniform(spinDraw(s), 0, encounter.rivals.length - 1)] : encounter.rivals.find((r) => r.team === Number(value))!;
      return settleRival(s, play, rival, spun ? 'spun' : 'picked');
    }
    case 'stake':
      return settleStake(play, encounter.stakes.find((x) => x.kind === value)!);
    case 'raise':
      return answerRaise(s, play, what === 'raise' ? Number(value) : null);
    case 'reply':
      return answerReply(s, play, what === 'accept');
    case 'solo':
      contest.hard = what === 'hard';
      contest.prize = prizeOf(contest.prize!.kind, contest.hard);
      encounter.next = 'locked';
      return;
    case 'places': {
      encounter.next = 'end';
      if (what === 'leave') return leave(s, play, 'swap');
      const [mine, rival] = placesOf(play, contest);
      // Only the player whose turn it is may buy a star at once, and only as the winner (Q150).
      swap(play, mine, rival, contest.won ? [rival] : [mine, rival], null);
      contest.settled = 'paid';
      return note(s, `${teamName(s, winnerOf(contest).team)} swapped the two pawns`);
    }
    case 'remote':
      encounter.next = 'end';
      if (what === 'leave') return leave(s, play, 'lever');
      contest.settled = 'paid';
      return pull(s, play, value as LeverId, winnerOf(contest).team);
    case 'room':
      if (what !== 'leave') return receive(s, play, bagFor(play), what === 'swap' ? Number(value) : null);
      leave(s, play, 'item');
      return handedOver(s, play);
  }
}
