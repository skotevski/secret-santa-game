import { STOPS } from '../shared/board';
import { CASINO_GAMES, CASINO_RULES, casinoDoor, creditRoom, CREDIT_RISKS, invitationRate, netReturns, stakeLadder, stakesFor, type CasinoDoor } from '../shared/casino';
import { ITEM, ITEMS } from '../shared/items';
import type { CasinoDecision, MatchQuestion } from '../shared/match';
import { rule } from './foundation/errors';
import { holds, takeOut, uniform } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { stream } from './foundation/streams';
import { ask, bagNote, currentMove, note, teamName, type CasinoStep, type MatchState, type Play, type Vaults, type Visit } from './play';
import { drawCreditGame, drawGame, isCreditRisk, playCredit, playGame, playTicket } from './simulatedCasino';

/**
 * The casino: coin wagers, star wagers, credit, Safety Nets and free tickets. `match.ts` decides when a team is here,
 * and carries on with the walk once `carryOn` says the visit is over.
 *
 * Every random result is drawn and saved before anyone hears of it, from sequences of its own, so neither the casino
 * nor a reconnect can change anything else in the match, or the other way round.
 */

/** The step that leads through the casino. */
export const CASINO = STOPS.find((stop) => stop.id === 'casino')!;

/**
 * What a star costs without any temporary change, which is what stakes go by. Price Surge doesn't exist yet. When it
 * does, this has to keep returning the price underneath it.
 */
export const ordinaryPrice = (play: Play): number => play.price;

/** What the casino road would cost this team, or null if it can't go in. */
export const doorFor = (play: Play, team = currentMove(play).team): CasinoDoor | null => casinoDoor(ordinaryPrice(play), play.ledger.cash[team], play.ledger.creditUsed[team]);

const visitDraw = (s: MatchState) => stream(s.streams, 'casino', 781123 + s.seed * 17303);
const creditDraw = (s: MatchState) => stream(s.streams, 'credit', s.seed * 9907 + 989);
const vaultDraw = (s: MatchState) => stream(s.streams, 'casinoVaults', s.seed * 6151 + 3301);
const ticketDraw = (s: MatchState) => stream(s.streams, 'casinoTickets', s.seed * 4409 + 1777);

const newVisit = (play: Play, start: Pick<Visit, 'team' | 'seats' | 'road' | 'credit' | 'next'>): Visit => ({
  number: ++play.visits,
  game: null,
  draws: [],
  wagers: 0,
  vaults: null,
  ...start,
});

// ---------- going in ----------

/** The player took the casino road, which commits the team. Only now is the game drawn. */
export function enterCasino(s: MatchState, play: Play): void {
  const { team, round } = currentMove(play);
  const door = doorFor(play);
  rule(door, 'cannot_afford');
  const { events } = play.turn;
  events.push({ type: 'casino', what: 'enter', team, credit: door.credit });
  const visit = (play.visit = newVisit(play, { team, seats: null, road: true, credit: door.credit, next: door.credit ? 'credit' : 'wager' }));
  note(s, `${teamName(s, team)} went into the casino${door.credit ? ' to play on credit' : ''}`);
  if (door.credit) return;
  // Always five numbers for a visit, like the study, so no answer can shift what later visits bring.
  const draw = visitDraw(s);
  visit.game = drawGame(draw());
  const invited = draw() < invitationRate(round, play.totalRounds) && play.stars[team] > 0;
  visit.draws = [draw(), draw(), draw()];
  events.push({ type: 'casinoGame', team, game: visit.game });
  if (!invited) return;
  events.push({ type: 'invite', team });
  visit.next = 'invite';
}

/**
 * Offers the one wager on credit of this debt, on the spot. Saying "later" keeps it for a walk to the casino. Meant
 * for whatever puts a team into debt, so the caller says who decides. Returns false if the team has no such wager.
 */
export function offerCredit(play: Play, team: number, seats: number[] | null = null): boolean {
  if (!doorFor(play, team)?.credit) return false;
  play.visit = newVisit(play, { team, seats, road: false, credit: true, next: 'credit' });
  return true;
}

/**
 * Asks the next thing that has to be decided. Once nothing is left it closes the visit and returns false, and the
 * pawn may walk on.
 */
export function carryOn(s: MatchState, play: Play): boolean {
  const visit = play.visit!;
  if (visit.next !== 'end') {
    ask(s, play, { kind: visit.next }, visit.seats ?? undefined);
    return true;
  }
  if (visit.road) play.turn.events.push({ type: 'casino', what: 'leave', team: visit.team, credit: visit.credit });
  play.visit = null;
  return false;
}

/** There is another wager only on coins the team really has, and never a second one on credit. */
const afterWager = (play: Play, { credit, wagers, team }: Visit): 'wager' | 'end' =>
  !credit && wagers < CASINO_RULES.wagers && available(play.ledger, team) > 0 ? 'wager' : 'end';

// ---------- questions ----------

/**
 * What everyone may know about a decision here. It never says where a star is, or that a Safety Net is at hand: a team
 * with one is asked exactly the same things at the same moments as a team without (Q377).
 */
export function casinoDecision(play: Play, step: CasinoStep): CasinoDecision {
  const { ledger } = play;
  const { team, game, wagers, vaults, road } = play.visit!;
  switch (step) {
    case 'wager':
      return { kind: 'wager', game: game!, wager: wagers + 1, stakes: stakesFor(ordinaryPrice(play), available(ledger, team)) };
    case 'credit':
      return { kind: 'credit', most: creditRoom(ledger.cash[team]), later: !road };
    case 'vault':
      return { kind: 'vault', vaults: vaults!.count, wins: vaults!.wins, extra: vaults!.extra };
    case 'swap':
      return { kind: 'swap', picked: vaults!.picked!, opened: vaults!.opened!, wins: vaults!.wins };
    case 'invite':
    case 'again':
      return { kind: step };
  }
}

/** The same for whoever decides, with every answer the match would accept now. */
export function casinoQuestion(play: Play, step: CasinoStep): MatchQuestion {
  const decision = casinoDecision(play, step);
  return { ...decision, options: answersFor(decision, netAtHand(play, play.visit!)?.uid ?? null) };
}

/** `net` is the Safety Net that could cover a bet. Each stake it would help with can then be bet with or without it. */
function answersFor(d: CasinoDecision, net: number | null): string[] {
  const bet = (what: string, stake: number) => [`${what}/${stake}`, ...(net !== null && netReturns(stake) ? [`${what}/${stake}/${net}`] : [])];
  switch (d.kind) {
    case 'wager':
      return [...d.stakes.flatMap((stake) => bet('bet', stake)), ...(d.wager > 1 ? ['leave'] : [])];
    case 'invite':
      return ['vaults/2', 'vaults/3', 'decline'];
    case 'vault':
      return Array.from({ length: d.vaults }, (_, v) => `pick/${v}`);
    case 'swap':
      return ['keep', 'switch'];
    case 'again':
      return ['risk', 'stop'];
    case 'credit':
      return [...CREDIT_RISKS.flatMap(({ pays }) => Array.from({ length: d.most }, (_, i) => bet(`credit/${pays}`, i + 1)).flat()), ...(d.later ? ['later'] : [])];
  }
}

// ---------- answers ----------

/** Settles one answer. What it may be was checked against `questionOf`, and is checked again wherever coins move. */
export function answerAtCasino(s: MatchState, play: Play, step: CasinoStep, option: string): void {
  const visit = play.visit!;
  const { team } = visit;
  const [what, first, second, third] = option.split('/');
  const net = (uid: string | undefined) => (uid === undefined ? null : Number(uid));
  switch (step) {
    case 'wager':
      if (what === 'leave') visit.next = 'end';
      else placeBet(s, play, visit, Number(first), net(second));
      return;
    case 'credit':
      if (what === 'later') {
        visit.next = 'end';
        note(s, `${teamName(s, team)} kept their wager on credit for later`);
      } else placeCredit(s, play, visit, Number(first), Number(second), net(third));
      return;
    case 'invite':
      if (what === 'decline') {
        visit.next = 'wager';
        note(s, `${teamName(s, team)} kept their star and bet coins instead`);
      } else hideStar(s, visit, Number(first), false);
      return;
    case 'vault':
      return pickVault(s, play, visit, Number(first));
    case 'swap': {
      const vaults = visit.vaults!;
      if (what === 'switch') vaults.picked = [0, 1, 2].find((v) => v !== vaults.picked && v !== vaults.opened)!;
      return settleStar(s, play, visit, vaults);
    }
    case 'again':
      if (what === 'risk') hideStar(s, visit, 2, true);
      else visit.next = 'end';
  }
}

// ---------- coins ----------

function placeBet(s: MatchState, play: Play, visit: Visit, stake: number, net: number | null): void {
  const { team, game, number, draws } = visit;
  const coins = playGame(game!, stake, draws[visit.wagers]);
  visit.wagers++;
  settleBet(s, play, visit, { id: `casino/${number}/${visit.wagers}`, reason: 'casino', stake, coins });
  play.turn.events.push({ type: 'wager', team, game: game!, stake, coins, credit: false });
  afterBet(s, play, visit, coins, net);
}

/** The risk is chosen first, then the game is drawn from those that carry it. */
function placeCredit(s: MatchState, play: Play, visit: Visit, pays: number, stake: number, net: number | null): void {
  rule(isCreditRisk(pays), 'invalid_option');
  const { team, number } = visit;
  const draw = creditDraw(s);
  const game = (visit.game = drawCreditGame(pays, draw()));
  const coins = playCredit(pays, stake, draw());
  visit.wagers++;
  settleBet(s, play, visit, { id: `credit/${number}`, reason: 'credit', stake, coins });
  play.turn.events.push({ type: 'casinoGame', team, game }, { type: 'wager', team, game, stake, coins, credit: true });
  afterBet(s, play, visit, coins, net);
}

/** One entry for each wager, with its result, so that a stake can never be taken without being settled. */
function settleBet(s: MatchState, play: Play, visit: Visit, { id, reason, stake, coins }: { id: string; reason: 'casino' | 'credit'; stake: number; coins: number }): void {
  const { team, game } = visit;
  post(play.ledger, { id, reason, ...(coins > 0 ? { to: team } : { from: team }), amount: Math.abs(coins), stake });
  const result = coins > 0 ? `won ${coins}` : coins ? 'lost' : 'got the stake back';
  note(s, `${teamName(s, team)} bet ${stake} on ${CASINO_GAMES[game!].name} and ${result} (simulated)`);
}

/** A loss that was covered is paid back before anything else, so the coins count for whether there is another wager. */
function afterBet(s: MatchState, play: Play, visit: Visit, coins: number, net: number | null): void {
  if (coins < 0 && net !== null) catchLoss(s, play, visit, -coins, net);
  visit.next = afterWager(play, visit);
}

/**
 * Plays a free casino ticket at once, for the smallest ordinary stake. The bank puts it up, so losing costs nothing.
 * `id` names the ticket, and the same one can never be played again.
 */
export function redeemTicket(s: MatchState, play: Play, team: number, id: string): void {
  const [stake] = stakeLadder(ordinaryPrice(play));
  const coins = playTicket(stake, ticketDraw(s)());
  post(play.ledger, { id: `ticket/${id}`, reason: 'ticket', to: team, amount: coins });
  play.turn.events.push({ type: 'ticket', team, stake, coins });
  note(s, `${teamName(s, team)}’s free casino ticket ${coins ? `won ${coins} coins` : 'won nothing'} (simulated)`);
}

// ---------- Safety Net ----------

/**
 * The Safety Net that could cover the next bet, if there is one, and the pawn that carries it. On the team's own turn
 * it has to be in the bag of the pawn that moves, so a teammate has to pass theirs over before the bet (Q250). Nothing
 * can be passed over outside its own turn, so a team that bets on credit then may use one from either bag (Q380 A).
 */
function netAtHand(play: Play, { team }: Visit): { pawn: number; uid: number } | null {
  const { pawn: moving, team: active } = currentMove(play);
  for (const pawn of team === active ? [moving] : [2 * team, 2 * team + 1]) {
    const net = holds(play.inv, pawn, ITEM.safetyNet);
    if (net) return { pawn, uid: net.uid };
  }
  return null;
}

/**
 * Q377 A: whether to use a net is decided with the bet. Stopping after a loss would tell the room that there is one.
 * Q376 A: the coins are back at once, so the team may bet them again in the same visit.
 */
function catchLoss(s: MatchState, play: Play, visit: Visit, lost: number, uid: number): void {
  const { team, number, wagers } = visit;
  const { pawn } = netAtHand(play, visit)!;
  takeOut(play.inv, pawn, uid);
  const coins = netReturns(lost);
  post(play.ledger, { id: `refund/${number}/${wagers}`, reason: 'refund', to: team, amount: coins });
  play.turn.events.push({ type: 'refund', team, coins, ...(pawn === currentMove(play).pawn ? {} : { pawn }) });
  note(s, `${teamName(s, team)} used ${ITEMS[ITEM.safetyNet].name} and got ${coins} coins back`);
  bagNote(play, team, `Used ${ITEMS[ITEM.safetyNet].name} at the casino`);
}

// ---------- stars ----------

/** Puts the star behind one of the vaults, before anyone picks. */
function hideStar(s: MatchState, visit: Visit, count: number, extra: boolean): void {
  visit.vaults = { count, prize: uniform(vaultDraw(s), 0, count - 1), wins: extra ? 1 : count - 1, picked: null, opened: null, extra };
  visit.next = 'vault';
}

/** Two vaults are settled at once. Of three, one of the others is opened blind, and it can turn out to hold the star. */
function pickVault(s: MatchState, play: Play, visit: Visit, picked: number): void {
  const vaults = visit.vaults!;
  vaults.picked = picked;
  if (vaults.count === 2) return settleStar(s, play, visit, vaults);
  const others = [0, 1, 2].filter((v) => v !== picked);
  const vault = others[uniform(vaultDraw(s), 0, 1)];
  const prize = vault === vaults.prize;
  play.turn.events.push({ type: 'opened', team: visit.team, vault, prize });
  if (prize) return settleStar(s, play, visit, vaults);
  vaults.opened = vault;
  visit.next = 'swap';
}

/** Casino stars come from the bank and go back to it. The star on the board keeps its place and its price. */
function settleStar(s: MatchState, play: Play, visit: Visit, { count, prize, picked, wins, extra }: Vaults): void {
  const { team } = visit;
  const stars = picked === prize ? wins : -1;
  play.stars[team] += stars;
  play.turn.events.push({ type: 'starWager', team, vaults: count, picked: picked!, prize, stars });
  note(s, `${teamName(s, team)} ${stars > 0 ? `won ${stars} ${stars === 1 ? 'star' : 'stars'}` : 'lost a star'} at the casino`);
  visit.vaults = null;
  visit.next = !extra && play.stars[team] > 0 ? 'again' : 'end';
}
