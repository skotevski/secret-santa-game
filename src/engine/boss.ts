import { BOSS_CARDS, BOSS_RULES, PUNISHMENTS, type BossCard, type BossDecision } from '../shared/boss';
import { ITEMS } from '../shared/items';
import { pawnLetter, type MatchQuestion } from '../shared/match';
import type { Cause } from '../shared/turnEvents';
import { openAuction } from './auction';
import { isAhead } from './foundation/duels';
import { takeOut, uniform } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { nextMove } from './foundation/schedule';
import { stream, type StreamState } from './foundation/streams';
import { ask, askingPrice, bagNote, currentMove, note, teamName, type BossStep, type MatchState, type Play } from './play';
import { jump, moveStars } from './powers';
import { simulateSurvival } from './simulatedContests';

/**
 * The Boss: a hand of hidden cards, one blind look at another card, and then what the final card does. Nothing that a
 * team carries protects it (no Shield, no Insurance Policy). Ported from `boss` in docs/round-39/encounters.cjs.
 */

export const bossStream = (streams: StreamState, seed: number) => stream(streams, 'boss', seed * 8191 + 1201);
const effectDraw = (s: MatchState) => stream(s.streams, 'bossEffects', s.seed * 6421 + 2749);

const everyone = ({ stars }: Play): number[] => stars.map((_, team) => team);

/** Every team that nobody is ahead of, by stars and then by coins. */
export function leaders({ ledger, stars }: Play): number[] {
  const at = { coins: ledger.cash, stars };
  return stars.flatMap((_, team) => (stars.some((_, other) => isAhead(at, other, team)) ? [] : [team]));
}

/** Whether a card could still do what it says. The others may find nothing to work on, but they can always be dealt. */
function playable(play: Play, card: BossCard): boolean {
  if (card !== 'surge' && card !== 'bounty') return true;
  if (!nextMove(play.opening, play.totalRounds, play.turn.turnId, () => true)) return false;
  return card === 'surge' || leaders(play).length < play.stars.length;
}

/**
 * Three to five different cards. The gift is one of them with a chance of 5% for each card, so it is behind any card on
 * 5% of landings however many there are. Every punishment that is still possible is as likely as any other.
 */
export function dealBoss(draw: () => number, punishments: readonly BossCard[] = PUNISHMENTS): BossCard[] {
  const count = uniform(draw, BOSS_RULES.leastCards, BOSS_RULES.mostCards);
  const pool = [...punishments];
  const hand: BossCard[] = [];
  if (draw() < count / 20) hand.push('gift');
  while (hand.length < count) hand.push(pool.splice(uniform(draw, 0, pool.length - 1), 1)[0]);
  for (let i = count - 1; i > 0; i--) {
    const j = uniform(draw, 0, i);
    [hand[i], hand[j]] = [hand[j], hand[i]];
  }
  return hand;
}

/** A pawn landed in front of the Boss. */
export function startBoss(s: MatchState, play: Play): void {
  const faces = dealBoss(bossStream(s.streams, s.seed), PUNISHMENTS.filter((card) => playable(play, card)));
  play.boss = { faces, picked: null, shown: null };
  play.turn.events.push({ type: 'boss', cards: faces.length });
  note(s, `${teamName(s, currentMove(play).team)} faces the Boss`);
  ask(s, play, { kind: 'bossCard' });
}

/** What everyone may see. Only the card that was opened has a face. */
export function bossDecision(play: Play, step: BossStep): BossDecision {
  const { faces, picked, shown } = play.boss!;
  const cards = faces.length;
  return step === 'bossCard' ? { kind: step, cards } : { kind: step, cards, picked: picked!, shown: { at: shown!, card: faces[shown!] } };
}

export function bossQuestion(play: Play, step: BossStep): MatchQuestion {
  const { faces, picked, shown } = play.boss!;
  const hidden = faces.flatMap((_, i) => (i === picked || i === shown ? [] : [`pick/${i}`]));
  return { ...bossDecision(play, step), options: step === 'bossCard' ? hidden : ['keep', ...hidden] };
}

export function answerBoss(s: MatchState, play: Play, step: BossStep, option: string): void {
  const hand = play.boss!;
  const [what, card] = option.split('/');
  if (step === 'bossCard') {
    hand.picked = Number(card);
    const others = hand.faces.flatMap((_, i) => (i === hand.picked ? [] : [i]));
    hand.shown = others[uniform(bossStream(s.streams, s.seed), 0, others.length - 1)];
    play.turn.events.push({ type: 'bossShown', cards: hand.faces.length, picked: hand.picked, shown: { at: hand.shown, card: hand.faces[hand.shown] } });
    return ask(s, play, { kind: 'bossSwitch' });
  }
  const { faces } = hand;
  const first = hand.picked!;
  const picked = what === 'keep' ? first : Number(card);
  play.boss = null;
  play.turn.events.push({ type: 'bossCard', faces: [...faces], first, picked });
  note(s, `${teamName(s, currentMove(play).team)} got ${BOSS_CARDS[faces[picked]].name} from the Boss`);
  playCard(s, play, faces[picked]);
}

// ---------- what the cards do ----------

/** Takes up to these coins from each team, all at once. An ordinary loss, so it never makes or deepens a debt. */
export function takeCoins(play: Play, why: Cause, reason: string, wanted: { team: number; coins: number }[]): boolean {
  const { ledger, turn } = play;
  const changes = wanted.map(({ team, coins }) => ({ team, coins: -Math.min(coins, available(ledger, team)) })).filter((x) => x.coins < 0);
  for (const { team, coins } of changes) post(ledger, { id: `${reason}/${turn.turnId}/${team}`, reason, from: team, amount: -coins });
  if (changes.length) turn.events.push({ type: 'coins', why, changes });
  return changes.length > 0;
}

/** Hands coins from one team to another. */
export function handOver(play: Play, why: Cause, reason: string, from: number, to: number, amount: number): void {
  post(play.ledger, { id: `${reason}/${play.turn.turnId}`, reason, from, to, amount });
  play.turn.events.push({ type: 'coins', why, changes: [{ team: from, coins: -amount }, { team: to, coins: amount }] });
}

/** Carries out a card. It may leave an auction open, which is the only one that takes any time. */
export function playCard(s: MatchState, play: Play, card: BossCard): void {
  const { turn, stars, ledger, race, inv, opening } = play;
  const { team } = currentMove(play);
  const { events, turnId } = turn;
  const teams = everyone(play);
  const width = opening.order.length;
  let worked = true;
  switch (card) {
    case 'redistribute':
      worked = redistribute(play);
      break;
    case 'robbery':
      if (stars[team]) moveStars(play, 'boss', [{ team, stars: -1 }]);
      else worked = takeCoins(play, 'boss', card, [{ team, coins: BOSS_RULES.robberyCoins }]);
      break;
    case 'tax':
      worked = takeCoins(play, 'boss', card, teams.map((t) => ({ team: t, coins: Math.floor(available(ledger, t) / 2) })));
      break;
    case 'survival': {
      const passed = simulateSurvival(teams.length, s.seed, s.streams);
      events.push({ type: 'survival', teams: teams.map((t) => ({ team: t, through: passed[t] })) });
      const lost = teams.filter((t) => !passed[t]);
      note(s, lost.length ? `Survival (simulated): ${lost.map((t) => teamName(s, t)).join(' and ')} didn’t get through` : 'Survival (simulated): every team got through');
      // Q383 A: once for the whole team, however many play for it.
      takeCoins(play, 'boss', card, lost.map((t) => ({ team: t, coins: BOSS_RULES.survivalCoins })));
      return;
    }
    case 'shuffle': {
      const spaces = [...race.pawns];
      const draw = effectDraw(s);
      for (let i = spaces.length - 1; i > 0; i--) {
        const j = uniform(draw, 0, i);
        [spaces[i], spaces[j]] = [spaces[j], spaces[i]];
      }
      const moves = spaces.map((to, pawn) => ({ pawn, to }));
      worked = moves.some(({ pawn, to }) => race.pawns[pawn] !== to);
      // Q252: whoever ends up on the star has to wait for a turn of its own to begin there.
      if (worked) jump(play, null, moves, moves.map((m) => m.pawn), 'boss');
      break;
    }
    case 'surge':
      // Another one starts the time again, and never doubles twice.
      play.surge = { until: turnId + BOSS_RULES.surgeRounds * width };
      events.push({ type: 'surge', until: play.surge.until, price: askingPrice(play) });
      break;
    case 'bounty':
      // Q384 A: this replaces an earlier one completely.
      play.bounty = { marked: leaders(play), until: turnId + BOSS_RULES.bountyRounds * width };
      events.push({ type: 'bounty', ...structuredClone(play.bounty) });
      break;
    case 'donation':
      worked = donate(s, play);
      break;
    case 'purge': {
      const draw = effectDraw(s);
      const pawns = inv.bags.flatMap((bag, pawn) => (bag.length ? [pawn] : []));
      for (const pawn of pawns) loseItem(play, pawn, draw, 'to the Boss');
      worked = pawns.length > 0;
      if (worked) events.push({ type: 'purge', pawns });
      break;
    }
    case 'auction':
      return openAuction(s, play);
    case 'gift':
      moveStars(play, 'boss', [{ team, stars: 1 }]);
      break;
  }
  if (!worked) events.push({ type: 'fizzle', card });
}

/** One random item from this bag is gone for good. Only its team hears which. */
export function loseItem(play: Play, pawn: number, draw: () => number, where: string): void {
  const bag = play.inv.bags[pawn];
  const copy = takeOut(play.inv, pawn, bag[uniform(draw, 0, bag.length - 1)].uid);
  bagNote(play, pawn >> 1, `Lost ${ITEMS[copy.id].name} from pawn ${pawnLetter(pawn)} ${where}`);
}

/** Shares out what everyone has. Lower-ranked teams get what doesn't divide. Only the differences move, so nobody's own coins count as income (Q255). */
function redistribute(play: Play): boolean {
  const { ledger, stars, turn } = play;
  const teams = everyone(play);
  const has = teams.map((t) => available(ledger, t));
  const total = has.reduce((sum, n) => sum + n, 0);
  const lowestFirst = [...teams].sort((a, b) => stars[a] - stars[b] || ledger.cash[a] - ledger.cash[b] || b - a);
  const due = teams.map((t) => Math.floor(total / teams.length) + Number(lowestFirst.indexOf(t) < total % teams.length) - has[t]);
  const changes = due.flatMap((coins, team) => (coins ? [{ team, coins }] : []));
  for (const from of teams)
    for (const to of teams) {
      const amount = Math.min(-due[from], due[to]);
      if (amount <= 0) continue;
      post(ledger, { id: `redistribute/${turn.turnId}/${from}/${to}`, reason: 'redistribute', from, to, amount });
      due[from] += amount;
      due[to] -= amount;
    }
  if (changes.length) turn.events.push({ type: 'coins', why: 'boss', changes });
  return changes.length > 0;
}

function donate(s: MatchState, play: Play): boolean {
  const { cash } = play.ledger;
  const draw = effectDraw(s);
  const percent = uniform(draw, BOSS_RULES.leastDonation, BOSS_RULES.mostDonation);
  const [high, low] = [Math.max(...cash), Math.min(...cash)];
  const oneOf = (coins: number) => {
    const level = everyone(play).filter((t) => cash[t] === coins);
    return level[uniform(draw, 0, level.length - 1)];
  };
  const [from, to] = [oneOf(high), oneOf(low)];
  const amount = Math.floor((Math.max(0, high) * percent) / 100);
  if (high === low || !amount) return false;
  play.turn.events.push({ type: 'donation', from, to, percent });
  handOver(play, 'boss', 'donation', from, to, amount);
  return true;
}
