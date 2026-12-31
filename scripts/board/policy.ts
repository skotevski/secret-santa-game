import { SPACES, type LeverId } from '../../src/shared/board';
import { returnOf, type Outcome } from '../../src/shared/betting';
import { BOSS_RULES, PENALTIES } from '../../src/shared/boss';
import { CASINO_GAMES, netReturns } from '../../src/shared/casino';
import { CHANCE_RULES, type Reel } from '../../src/shared/chance';
import { CONTEST_CHANCE, SOLO_RULES, type Stake } from '../../src/shared/encounters';
import { ITEM, ITEM_RULES, type ItemId } from '../../src/shared/items';
import type { MatchPlayerCommand, MatchPrivateState } from '../../src/shared/match';
import {
  average, behind, farSites, gamble, itemWorth, movesOf, mustGamble, nextMove, otherPawn, outlook, pullGain, rivalWeight, rollNow, roundsLeft, score, starsBehind, starWorth, stepsFor, takeRoad,
  teamOfPawn, walk, withCoins, worldOf, type Dice, type Mover, type Seen, type View, type World,
} from './outlook';

/**
 * What a computer player does on the board. `decide` is a plain function of what this seat's phone shows: no socket, no
 * clock of its own, no memory. The same view always gives the same answer. It only ever picks from answers that the
 * match offered to this seat.
 *
 * One balanced player on purpose: it goes for stars, spends what it doesn't need for the next one, and takes a gamble
 * only when it is behind or a win would pay for a star in reach.
 */
export interface Decision {
  /** Names this one decision. The runner sends at most one accepted command for it. */
  key: string;
  command: MatchPlayerCommand;
  /** Said in tests and reports, never sent to anybody. */
  why: string;
  /** The match can't go on until this seat does it. Everything else is a chance that passes. */
  must: boolean;
  /** Not before this moment of the match's clock. */
  at?: number;
}

type Choice = NonNullable<MatchPrivateState['choice']>;
type Of<K extends Choice['kind']> = Extract<Choice, { kind: K }>;
interface Pick {
  option: string;
  why: string;
}

/** The best of these, and the first of them if several are as good. */
export const best = <T>(list: readonly T[], value: (x: T) => number): T => list.reduce((a, b) => (value(b) > value(a) ? b : a));
const itemsOf = (me: MatchPrivateState, pawn: number): ItemId[] => me.bags.find((b) => b.pawn === pawn)?.items.map((i) => i.item) ?? [];
const moverOf = ({ s, me }: View, pawn: number): Mover => {
  const own = teamOfPawn(pawn) === me.team ? itemsOf(me, pawn) : [];
  return { pawn, payday: own.includes(ITEM.payday), boots: own.includes(ITEM.rainBoots), misled: s.teams[teamOfPawn(pawn)].pawns[pawn & 1].detour !== null };
};

/** Everything that has only one answer. */
function obvious({ s, me }: View): Decision | null {
  const can = (action: MatchPlayerCommand['type']) => me.actions.includes(action);
  if (can('ready')) return { key: 'ready', command: { type: 'ready' }, why: 'ready to play', must: true };
  if (can('openingRoll')) return { key: `opening/${me.openingDie}`, command: { type: 'openingRoll', die: me.openingDie! }, why: 'rolls for turn order', must: true };
  if (can('minigameReady')) {
    const { round, attempt } = s.minigame!;
    return { key: `game/${round}/${attempt}`, command: { type: 'minigameReady', round, attempt }, why: 'ready for the game', must: true };
  }
  return null;
}
const rollIt = ({ s, me }: View): Decision | null =>
  me.actions.includes('roll') ? { key: `roll/${s.turn!.turnId}/${s.turn!.again}`, command: { type: 'roll', turnId: s.turn!.turnId, extra: s.turn!.again }, why: 'rolls first, so that items can be judged by the roll', must: true } : null;

/** What has to be done, in the way that risks the least and without any reasoning. For when `decide` fails or is refused. */
export function plain(view: View): Decision | null {
  const { s, me, now } = view;
  if (s.paused) return null;
  const { choice, actions } = me;
  if (choice && actions.includes('stopReel')) return { key: `reel/${choice.id}`, command: { type: 'stopReel', reelId: choice.id, at: Math.round(now) }, why: 'stops it where it is', must: true };
  if (choice && actions.includes('answer')) return { key: `answer/${choice.id}`, command: { type: 'answer', choiceId: choice.id, option: safest(choice) }, why: 'the safest answer', must: choice.kind !== 'defend' };
  return obvious(view) ?? rollIt(view);
}

/** What this many coins more or less do for the team, including on the way that its own pawn still has to go in this turn. */
function coinsWorth(view: View): (more: number) => number {
  const { s, me } = view;
  const team = me.team!;
  const w = worldOf(s);
  const turn = s.turn!;
  const own = (x: World) => (turn.team === team && turn.stepsLeft > 0 ? walk(x, moverOf(view, turn.pawn), turn.stepsLeft) : outlook(x, team));
  const now = own(w);
  return (more) => (more ? own(withCoins(w, team, more)) - now : 0);
}

export function decide(view: View): Decision | null {
  const { s, me } = view;
  if (s.paused) return null;
  const can = (action: MatchPlayerCommand['type']) => me.actions.includes(action);
  const only = obvious(view);
  if (only) return only;
  if (can('bid')) return bid(view);
  if (s.betting && me.bet) return spectate(view);
  if (can('stopReel')) return stopReel(view);
  // An item on its way to somebody who left would hold everyone up.
  if (can('withdraw') && !can('answer'))
    return s.players.find((p) => p.id === me.sending!.playerId)?.connected ? null : { key: `withdraw/${me.sending!.choiceId}`, command: { type: 'withdraw', choiceId: me.sending!.choiceId }, why: 'the teammate who has to make room left', must: true };
  const sent = can('sendItem') ? passOn(view) : null;
  if (sent) return sent;
  if (can('useItem')) {
    const used = useItem(view);
    if (used) return used;
  }
  if (can('answer')) {
    const choice = me.choice!;
    const { option, why } = answer(view, choice);
    // Someone on a defending team who can't or won't stop it says so at once. Time would run out by itself.
    return { key: `answer/${choice.id}`, command: { type: 'answer', choiceId: choice.id, option }, why, must: choice.kind !== 'defend' };
  }
  if (can('roll')) return rollIt(view);
  // The turn passes on by itself. A teammate who may still want to hand something over gets the time for it.
  if (can('endTurn') && !s.teams[me.team!].members.some((id) => id !== me.playerId && view.people.has(id))) return { key: `end/${s.turn!.turnId}`, command: { type: 'endTurn', turnId: s.turn!.turnId }, why: 'nothing left to do', must: false };
  return null;
}

/** An answer that is always allowed and risks the least. */
function safest({ options, kind }: { options: string[]; kind: string }): string {
  const first = (...wishes: string[]) => wishes.find((w) => options.includes(w));
  return first('pass', 'leave', 'decline', 'take', 'later', 'keep', 'stop', 'walk', 'standard') ?? options.find((o) => (kind === 'wager' ? o.split('/').length === 2 : true)) ?? options[0];
}

// ---------- answers ----------

function answer(view: View, choice: Choice): Pick {
  const { s, me } = view;
  const team = me.team!;
  const w = worldOf(s);
  switch (choice.kind) {
    case 'star':
      return star(view, choice);
    case 'route':
      return route(view, choice);
    case 'lever': {
      const gain = pullGain(w, team, choice.lever, s.turn!.team === team ? { mover: moverOf(view, choice.pawn), steps: s.turn!.stepsLeft } : undefined);
      return gain > 0.5 ? { option: 'pull', why: `the roads get better by ${gain.toFixed(1)}` } : { option: 'pass', why: 'the roads are better as they are' };
    }
    case 'walk':
      return { option: 'walk', why: 'no item would help enough' };
    case 'shop':
      return shop(view, choice);
    case 'item': {
      const [found] = fitting(view, choice.pawn, choice.items.map((id) => ({ id, cost: 0, frees: false })), 'take', choice.options);
      return found && found.gain > 0 ? { option: found.option, why: 'the best of the free items' } : { option: 'pass', why: 'nothing better than what it carries' };
    }
    case 'defend':
      return defend(view, choice);
    case 'transfer': {
      const [worst, loss] = worstOf(s, me, choice.pawn);
      const gain = itemWorth(s, choice.item, choice.pawn, itemsOf(me, choice.pawn).slice(1));
      return worst && gain > loss + 1 ? { option: `swap/${worst}`, why: 'worth more than the item it replaces' } : { option: 'decline', why: 'the bag is better as it is' };
    }
    case 'room': {
      if (choice.options.includes('take')) return { option: 'take', why: 'there is room' };
      const [worst, loss] = worstOf(s, me, choice.to);
      const gain = itemWorth(s, choice.item, choice.to, itemsOf(me, choice.to).slice(1));
      return worst && gain > loss && choice.options.includes(`swap/${worst}`) ? { option: `swap/${worst}`, why: 'the prize is worth more' } : { option: 'leave', why: 'the bag is better as it is' };
    }
    case 'wager':
      return wager(view, choice);
    case 'credit':
      return credit(view, choice);
    case 'invite':
      if (!mustGamble(s, team)) return { option: 'decline', why: 'a star in hand is worth more than an even chance of two' };
      return starsBehind(s, team) >= 2 && choice.options.includes('vaults/3') ? { option: 'vaults/3', why: 'far behind, and only two stars at once can still help' } : { option: 'vaults/2', why: 'behind, with little time left' };
    case 'vault':
      return { option: choice.options[Math.floor(view.chance(choice.id) * choice.options.length)], why: 'every vault is as good as another' };
    case 'swap':
      // The empty one was opened blind, so the two that are left are equally good.
      return { option: 'keep', why: 'changing makes no difference' };
    case 'again':
      return mustGamble(s, team) ? { option: 'risk', why: 'still behind' } : { option: 'stop', why: 'far enough' };
    case 'rival':
      return rival(view, choice);
    case 'stake':
      return stake(view, choice);
    case 'raise': {
      const { amount } = choice.contest.stake!;
      const most = choice.most;
      const gain = (to: number) => evenBet(w, team, to) - evenBet(w, team, amount);
      const to = [Math.ceil((amount + most) / 2), most].filter((n) => n > amount && choice.options.includes(`raise/${n}`));
      const wish = to.length ? best(to, gain) : null;
      return wish !== null && (gain(wish) > 0.5 || (mustGamble(s, team) && s.teams[team].coins - wish >= 0)) ? { option: `raise/${wish}`, why: 'winning more would pay for a star, or it is behind' } : { option: 'keep', why: 'enough is at stake' };
    }
    case 'reply': {
      const { from, to } = choice.contest.raise!;
      const gain = evenBet(w, team, to) - evenBet(w, team, from);
      return gain > -0.5 || mustGamble(s, team) ? { option: 'accept', why: 'it can afford to lose that' } : { option: 'keep', why: 'losing that would put a star out of reach' };
    }
    case 'solo':
      return solo(view, choice);
    case 'places': {
      const [a, b] = choice.pawns;
      const pawns = [...w.pawns];
      [pawns[a], pawns[b]] = [pawns[b], pawns[a]];
      const gain = score({ ...w, pawns }, team) - score(w, team);
      return gain > 0.5 ? { option: 'swap', why: `the other place is better by ${gain.toFixed(1)}` } : { option: 'leave', why: 'its own place is better' };
    }
    case 'remote': {
      const gain = (o: string) => (o === 'leave' ? 0.5 : pullGain(w, team, o.split('/')[1] as LeverId));
      const option = best(choice.options, gain);
      return { option, why: option === 'leave' ? 'the roads are better as they are' : 'better roads' };
    }
    case 'bossCard':
      return { option: choice.options[Math.floor(view.chance(choice.id) * choice.options.length)], why: 'nobody knows what they hide' };
    case 'bossSwitch':
      return { option: 'keep', why: 'the card that was shown says nothing about the others' };
    case 'nominate': {
      // Whoever is here can stop it. It takes that on itself if it may.
      const here = choice.options.filter((o) => s.players.some((p) => p.connected && `name/${p.id}` === o));
      return { option: here.find((o) => o === `name/${me.playerId}`) ?? here[0] ?? choice.options[0], why: 'someone who is here' };
    }
    case 'reel':
      return { option: '', why: 'stopped by `stopReel`' };
  }
}

function star({ s, me }: View, { options, price, half }: Of<'star'>): Pick {
  const team = me.team!;
  const { ordinary } = s.star!;
  const worth = starWorth(s);
  const buy = options.includes('buy') ? worth - price : -Infinity;
  const fine = Math.min(ITEM_RULES.counterfeitFine, s.teams[team].coins);
  const cheat = half !== null && options.includes('half') ? (1 - ITEM_RULES.counterfeitRisk) * (worth - half) - ITEM_RULES.counterfeitRisk * fine : -Infinity;
  // During a Price Surge the same star may cost half as much on the next way round.
  const { left, wait } = movesOf(s, me.choice!.pawn);
  const cheaperLater = s.surge && price > 1.5 * ordinary && left >= 3 && roundsLeft(s) >= BOSS_RULES.surgeRounds + 6 && wait > 0 ? 0.45 * (worth - ordinary) : 0;
  if (Math.max(buy, cheat) <= cheaperLater) return { option: 'pass', why: `a Price Surge doubles it to ${price}, and there is time to come back` };
  return cheat > buy ? { option: 'half', why: 'half the price is worth the risk' } : { option: 'buy', why: 'stars decide the match' };
}

function route(view: View, { options, pawn, detour }: Of<'route'>): Pick {
  const { s, me } = view;
  const w = worldOf(s);
  const mover = { ...moverOf(view, pawn), misled: false };
  const { stepsLeft } = s.turn!;
  const worth = (to: string) => takeRoad(w, mover, to, stepsLeft, true);
  // Sending a rival somewhere: the road that is worst for them.
  if (detour !== null && teamOfPawn(pawn) !== me.team) return { option: best(options, (to) => -worth(to)), why: 'the worst road for that rival' };
  return { option: best(options, worth), why: 'the best road to the star and what lies on the way' };
}

/** The least useful item in this bag, as its uid and what it is worth. */
function worstOf(s: Seen, me: MatchPrivateState, pawn: number): [uid: number | null, worth: number] {
  const items = me.bags.find((b) => b.pawn === pawn)?.items ?? [];
  if (!items.length) return [null, 0];
  const worth = (uid: number) => itemWorth(s, items.find((i) => i.uid === uid)!.item, pawn, items.filter((i) => i.uid !== uid).map((i) => i.item));
  const uid = best(items.map((i) => i.uid), (x) => -worth(x));
  return [uid, worth(uid)];
}

/** Every new item with the best way to take it, best first. `frees`: paying for it empties a place in the bag. */
function fitting({ s, me }: View, pawn: number, items: { id: ItemId; cost: number; frees: boolean }[], verb: 'buy' | 'take', options: string[]): { option: string; id: ItemId; gain: number }[] {
  const bag = itemsOf(me, pawn);
  const [worst, loss] = worstOf(s, me, pawn);
  return items
    .flatMap(({ id, cost, frees }) => {
      const full = bag.length >= ITEM_RULES.bagSize && !frees;
      const option = full ? `${verb}/${id}/${worst}` : `${verb}/${id}`;
      const gain = itemWorth(s, id, pawn, full ? bag.slice(1) : bag) - (full ? loss : 0) - cost;
      return options.includes(option) ? [{ option, id, gain }] : [];
    })
    .sort((a, b) => b.gain - a.gain);
}

function shop(view: View, { offers, options, pawn }: Of<'shop'>): Pick {
  const worth = coinsWorth(view);
  // Coins that a star in reach needs cost more than their number.
  const cost = (price: number) => -worth(-price);
  const [found] = fitting(view, pawn, offers.map((o) => ({ id: o.item, cost: cost(o.price), frees: o.card > 0 })), 'buy', options);
  return found && found.gain > 0.5 ? { option: found.option, why: `worth ${found.gain.toFixed(1)} more than it costs` } : { option: 'leave', why: 'saves its coins' };
}

function defend(view: View, { threat, options }: Of<'defend'>): Pick {
  const { s, me } = view;
  const team = me.team!;
  const block = options.find((o) => o.startsWith('block/'));
  if (!block) return { option: 'take', why: 'it has nothing to stop it with' };
  const w = worldOf(s);
  const uid = Number(block.split('/')[1]);
  const bag = me.bags.find((b) => b.items.some((i) => i.uid === uid))!;
  const keep = itemWorth(s, threat.stoppedBy, bag.pawn, itemsOf(me, bag.pawn).slice(1));
  const move = () => {
    const pawn = threat.pawn!;
    if (threat.item === ITEM.deadWeight) return nextMove(w, pawn) - nextMove(w, pawn, { bonus: -2 });
    if (threat.item === ITEM.tripwire) return nextMove(w, pawn) - nextMove(w, pawn, { tripwire: true });
    if (threat.item === ITEM.detour) return nextMove(w, pawn) - nextMove(w, pawn, { misled: true });
    return 5;
  };
  const loss = threat.loss === 'star' ? starWorth(s) : threat.loss === 'coins' ? outlook(w, team) - outlook(withCoins(w, team, -threat.coins), team) : threat.loss === 'item' ? 6 : move();
  return loss > keep * 0.6 ? { option: block, why: `it would cost ${loss.toFixed(1)}` } : { option: 'take', why: 'it keeps its protection for something worse' };
}

// ---------- the casino ----------

function wager(view: View, { options, game, wager: number }: Of<'wager'>): Pick {
  const change = coinsWorth(view);
  // Both are on the phone.
  const { pays, wins } = CASINO_GAMES[game];
  const chance = wins / 100;
  const worth = (option: string) => {
    if (option === 'leave') return 0;
    const [, coins, net] = option.split('/').map(Number);
    return chance * change(pays * coins) + (1 - chance) * change((net ? netReturns(coins) : 0) - coins) - (net ? 1.5 : 0);
  };
  // A Safety Net is only spent on a stake that is big enough.
  const list = number > 1 ? ['leave', ...options.filter((o) => o !== 'leave')] : options;
  const option = best(list, (o) => (o === 'leave' ? 0.3 : worth(o)));
  return { option, why: option === 'leave' ? 'the house wins in the end' : number > 1 ? 'a win would pay for a star in reach' : 'the first wager has to be made' };
}

function credit({ s, me }: View, { options, later }: Of<'credit'>): Pick {
  const team = me.team!;
  const w = worldOf(s);
  const worth = (option: string) => {
    if (option === 'later') return 0;
    const [, pays, coins, net] = option.split('/').map(Number);
    return gamble(w, team, 1 / (pays + 1), pays * coins, coins - (net ? netReturns(coins) : 0)) - (net ? 1.5 : 0);
  };
  const plain = options.filter((o) => o !== 'later');
  if (later && options.includes('later') && !mustGamble(s, team) && Math.max(...plain.map(worth)) < 0.5) return { option: 'later', why: 'no need to borrow more yet' };
  const { coins } = s.teams[team];
  // Enough to get out of debt with one win, if it gambles at all.
  const clears = plain.filter((o) => Number(o.split('/')[1]) * Number(o.split('/')[2]) + coins >= 0);
  if (mustGamble(s, team) && clears.length) return { option: best(clears, worth), why: 'behind, and one win clears the debt' };
  return { option: best(plain, worth), why: 'the least risky wager on credit' };
}

// ---------- Duels and Solo challenges ----------

/** An even chance to win or lose this much. */
const evenBet = (w: World, team: number, amount: number) => gamble(w, team, 0.5, amount, amount);

function rival({ s, me }: View, { rivals }: Of<'rival'>): Pick {
  const { team } = best(rivals, (r) => rivalWeight(s, me.team!, r.team) * 100 + s.teams[r.team].stars * 5 + Math.min(30, s.teams[r.team].coins));
  return { option: `pick/${team}`, why: 'the rival with the most to lose' };
}

function stake({ s, me }: View, { stakes, contest }: Of<'stake'>): Pick {
  const team = me.team!;
  const w = worldOf(s);
  const other = contest.sides.find((x) => x.team !== team)!.team;
  const weight = rivalWeight(s, team, other);
  const worth = ({ kind, amount }: Stake) => {
    switch (kind) {
      case 'coins':
        return evenBet(w, team, amount) + 0.5 * weight * amount;
      case 'star':
        return mustGamble(s, team) ? 0.5 * weight * starWorth(s) + 3 : -0.2 * starWorth(s);
      case 'ticket':
        return 1.5;
      case 'swap':
      case 'lever':
      case 'dice':
        return 1;
      default:
        return 0.5;
    }
  };
  const { kind } = best(stakes, worth);
  return { option: `stake/${kind}`, why: 'the most to win for the least to lose' };
}

function solo({ s, me }: View, { contest, options }: Of<'solo'>): Pick {
  const w = worldOf(s);
  const team = me.team!;
  const { kind, amount } = contest.prize!;
  const gain = (n: number) => (kind === 'coins' ? outlook(withCoins(w, team, n), team) - outlook(w, team) : (kind === 'item' ? 6 : 1.5) * n);
  const standard = (CONTEST_CHANCE.solo / 100) * gain(amount);
  const lost = outlook(withCoins(w, team, -SOLO_RULES.hardLoss), team) - outlook(w, team);
  const hard = (CONTEST_CHANCE.hardSolo / 100) * gain(2 * amount) + (1 - CONTEST_CHANCE.hardSolo / 100) * lost;
  // Behind and with little time left, it takes the chance even if it is a little worse.
  return options.includes('hard') && hard > standard - (mustGamble(s, team) ? 2 : 0) ? { option: 'hard', why: 'only twice the prize would help enough' } : { option: 'standard', why: 'the better odds' };
}

// ---------- items ----------

/** What using this now does for the team, before counting that the item is gone. Null if that can't be judged. */
export function useGain(view: View, w: World, item: ItemId, target: string, dice: Dice): number | null {
  const { s, me } = view;
  const team = me.team!;
  const { pawn } = s.turn!;
  const mover = moverOf(view, pawn);
  const mate = otherPawn(pawn);
  const steps = stepsFor(dice);
  const now = walk(w, mover, steps);
  const rolled = (change: Partial<Dice>) => walk(w, mover, stepsFor({ ...dice, ...change })) - now;
  const [what, value] = target.split('/');
  const aim = Number(value);
  const theirs = what === 'pawn' ? teamOfPawn(aim) : what === 'coins' || what === 'star' ? aim : team;
  const weight = theirs === team ? 0 : rivalWeight(s, team, theirs);
  /** Rivals may have a Shield. */
  const lands = 0.85;
  const moved = (pawns: World['pawns']) => walk({ ...w, pawns }, mover, steps) - now;
  switch (item) {
    case ITEM.stride:
      return rolled({ bonus: dice.bonus + 2 });
    case ITEM.brakes:
      return rolled({ bonus: dice.bonus - 1 });
    case ITEM.doubleDice:
      return average([1, 2, 3, 4, 5, 6].map((n) => rolled({ bonus: dice.bonus + n })));
    case ITEM.secondChance:
      return average([1, 2, 3, 4, 5, 6].map((face) => rolled({ face })));
    case ITEM.paceSetter:
      return rolled({ face: 4 });
    case ITEM.perfectSix:
      return rolled({ face: 6 });
    case ITEM.loadedDice:
      return rolled({ face: aim });
    case ITEM.reverseGear: {
      const back = behind(w.board, w.pawns[pawn], steps, SPACES);
      return back.length ? average(back.map((to) => walk({ ...w, pawns: w.pawns.map((p, i) => (i === pawn ? to : p)) }, mover, 0) + (to === w.star && s.teams[team].coins >= s.star!.price ? starWorth(s) - s.star!.price : 0))) - now : null;
    }
    case ITEM.portal:
      return moved(w.pawns.map((p, i) => (i === pawn ? w.pawns[mate] : p)));
    case ITEM.switcheroo: {
      const pawns = w.pawns.map((p, i) => (i === pawn ? w.pawns[aim] : i === aim ? w.pawns[pawn] : p));
      return lands * (moved(pawns) - weight * (outlook({ ...w, pawns }, theirs) - outlook(w, theirs)));
    }
    case ITEM.relayBaton:
      return nextMove(w, mate, { bonus: 4 }) - nextMove(w, mate);
    case ITEM.deadWeight:
      return lands * weight * (nextMove(w, aim) - nextMove(w, aim, { bonus: -2 }));
    case ITEM.tripwire:
      return lands * weight * (nextMove(w, aim) - nextMove(w, aim, { tripwire: true }));
    case ITEM.detour:
      return lands * weight * (nextMove(w, aim) - nextMove(w, aim, { misled: true }));
    case ITEM.gust: {
      const back = behind(w.board, w.pawns[aim], 4, SPACES);
      return lands * weight * (outlook(w, theirs) - average(back.map((to) => outlook({ ...w, pawns: w.pawns.map((p, i) => (i === aim ? to : p)) }, theirs))));
    }
    case ITEM.bagSnatch:
      return lands * (6 + 6 * weight);
    case ITEM.heist: {
      if (what === 'coins') {
        const taken = Math.min(ITEM_RULES.heistCoins, Math.max(0, s.teams[theirs].coins));
        return lands * (outlook(withCoins(w, team, taken), team) - outlook(w, team) + weight * taken);
      }
      // Nobody is told the odds, so it counts on an even chance.
      return 0.5 * lands * starWorth(s) * (1 + weight) + outlook(withCoins(w, team, -ITEM_RULES.heistFee), team) - outlook(w, team);
    }
    case ITEM.starChallenge:
      return 0.5 * weight * starWorth(s) + (mustGamble(s, team) ? 0.25 : starsBehind(s, team) > 0 ? 0.1 : -0.3) * starWorth(s);
    case ITEM.remoteLever:
      return pullGain(w, team, value as LeverId, { mover, steps });
    case ITEM.sabotage:
      return me.secrets.traps.length ? 2 : 4.5;
    case ITEM.starCompass:
      return 3.5;
    case ITEM.starSignal: {
      const sites = farSites(w);
      return sites.length ? average(sites.map((x) => walk({ ...w, star: x }, mover, steps) - (outlook({ ...w, star: x }, team) - score({ ...w, star: x }, team)))) - (now - (outlook(w, team) - score(w, team))) : null;
    }
    case ITEM.timeCapsule:
      return 0.8 * ITEM_RULES.capsulePays + outlook(withCoins(w, team, -ITEM_RULES.capsuleDeposit), team) - outlook(w, team);
    default:
      return null;
  }
}

/** Uses an item once it can see the roll, if that helps more than keeping it for later. */
function useItem(view: View): Decision | null {
  const { s, me } = view;
  const dice = rollNow(s);
  if (!dice) return null;
  const { turnId, pawn } = s.turn!;
  const w = worldOf(s);
  const items = me.bags.find((b) => b.pawn === pawn)!.items;
  const found = me.usable.flatMap(({ uid, targets }) => {
    const { item } = items.find((i) => i.uid === uid)!;
    const keep = itemWorth(s, item, pawn, items.filter((i) => i.uid !== uid).map((i) => i.item));
    return targets.flatMap((target) => {
      const gain = useGain(view, w, item, target, dice);
      return gain === null ? [] : [{ uid, target, gain, more: gain - Math.max(0.5, 0.6 * keep) }];
    });
  });
  if (!found.length) return null;
  const { uid, target, gain, more } = best(found, (x) => x.more);
  return more > 0 ? { key: `use/${turnId}`, command: { type: 'useItem', turnId, uid, target }, why: `worth ${gain.toFixed(1)} now, more than keeping it`, must: true } : null;
}

/** Passes an item to the team's other pawn if it is more use there. Each one at most once a turn. */
function passOn(view: View): Decision | null {
  const { s, me, people, done } = view;
  const { turnId, pawn: moving } = s.turn!;
  const dice = s.phase === 'choice' && me.team === s.turn!.team && s.choice?.kind === 'walk' ? rollNow(s) : null;
  const w = worldOf(s);
  const found = me.bags.filter((b) => b.playerId === me.playerId).flatMap(({ pawn, items }) =>
    items.flatMap(({ uid, item, sends }) => {
      const to = otherPawn(pawn);
      const mate = me.bags.find((b) => b.pawn === to)!;
      const full = mate.items.length >= ITEM_RULES.bagSize;
      const [, loss] = worstOf(s, me, to);
      // A person with a full bag would have to answer before anybody can go on, so it doesn't ask.
      if (sends > 0 || done.has(`send/${turnId}/${uid}`) || (full && mate.playerId !== me.playerId && people.has(mate.playerId))) return [];
      const keep = itemWorth(s, item, pawn, items.filter((i) => i.uid !== uid).map((i) => i.item));
      const there = itemWorth(s, item, to, mate.items.slice(Number(full)).map((i) => i.item)) - (full ? loss + 1 : 0);
      // The pawn that is about to walk could use it right now, on a roll that everyone can see.
      const targets = dice && to === moving && !full ? targetsNow(s, item, to) : [];
      const now = targets.length ? Math.max(...targets.map((t) => useGain(view, w, item, t, dice!) ?? 0)) : 0;
      return [{ uid, pawn, sends, gain: Math.max(there, now) - keep, now: now > there }];
    }),
  );
  if (!found.length) return null;
  const { uid, pawn, sends, gain, now } = best(found, (x) => x.gain);
  return gain > 2.5 ? { key: `send/${turnId}/${uid}`, command: { type: 'sendItem', turnId, from: pawn, uid, sends }, why: now ? 'the other pawn can use it on this roll' : 'more use to the other pawn', must: false } : null;
}

/** What an item that only concerns the walk could do right now, for one that isn't in the moving pawn's bag yet. */
function targetsNow(s: Seen, item: ItemId, pawn: number): string[] {
  if (([ITEM.stride, ITEM.doubleDice, ITEM.paceSetter, ITEM.perfectSix, ITEM.secondChance, ITEM.portal] as ItemId[]).includes(item)) return [''];
  return item === ITEM.loadedDice && movesOf(s, pawn).left >= 0 ? [1, 2, 3, 4, 5, 6].map((n) => `face/${n}`) : [];
}

// ---------- while others play ----------

/**
 * A bet on somebody else's contest. The rates are fair, so on its own a bet is worth nothing. It makes one when winning
 * would pay for a star that is in reach, changes it if a teammate used the coins, and takes it back if it no longer helps.
 */
function spectate(view: View): Decision | null {
  const { s, me, done } = view;
  const { quote, id } = s.betting!;
  const { free, options, mine } = me.bet!;
  const team = me.team!;
  // What teammates have reserved may be gone.
  const w = { ...worldOf(s), coins: s.teams.map((t, i) => (i === team ? free + (mine?.amount ?? 0) : t.coins)) };
  const gain = (outcome: Outcome, amount: number) => gamble(w, team, outcome ? 1 - quote.chance : quote.chance, returnOf(quote, outcome, amount) - amount, amount);
  const all = options.flatMap(({ amount }) => ([0, 1] as const).map((outcome) => ({ amount, outcome, gain: gain(outcome, amount) })));
  const wish = all.length ? best(all, (x) => x.gain) : null;
  const wanted = wish && wish.gain > 0.4 ? wish : null;
  // Three changes are plenty for one contest.
  const step = [0, 1, 2].find((n) => !done.has(`bet/${id}/${n}`));
  if (step === undefined) return null;
  const key = `bet/${id}/${step}`;
  if (mine) {
    const now = gain(mine.outcome, mine.amount);
    if (now < 0 && !wanted && me.actions.includes('cancelBet')) return { key, command: { type: 'cancelBet', bettingId: id }, why: 'the team can’t spare it any more', must: false };
    if (!wanted || (wanted.amount === mine.amount && wanted.outcome === mine.outcome) || wanted.gain < now + 0.5) return null;
  }
  if (!wanted || !me.actions.includes('bet')) return null;
  return { key, command: { type: 'bet', bettingId: id, outcome: wanted.outcome, amount: wanted.amount }, why: 'a win would pay for a star in reach', must: false };
}

/** The lowest bid keeps its coins and gets the penalty. So it bids about what the penalty would cost, and less if others are poor. */
function bid({ s, me, chance }: View): Decision | null {
  const { id, bid: made, most } = me.auction!;
  // One bid per team. A teammate's stands.
  if (made !== null) return null;
  const { coins, stars, pawns } = s.teams[me.team!];
  const cash = Math.max(0, coins);
  const items = pawns.some((p) => p.items);
  const costs: Record<keyof typeof PENALTIES, number> = { coins: Math.min(15, cash), half: Math.floor(cash / 2), item: items ? 5 : Math.min(15, cash), star: stars ? starWorth(s) : Math.min(10, cash), rolls: 4, shop: 2, nothing: 0 };
  const names = Object.keys(PENALTIES) as (keyof typeof PENALTIES)[];
  const penalty = names.reduce((sum, name) => sum + PENALTIES[name].share * costs[name], 0) / 100;
  const richest = Math.max(...s.teams.filter((_, t) => t !== me.team).map((t) => Math.max(0, t.coins)));
  const wish = Math.min(most, richest + 1, Math.round(penalty * (0.35 + 0.6 * chance(`bid/${id}`))));
  return { key: `bid/${id}`, command: { type: 'bid', auctionId: id, amount: wish }, why: `the penalty would cost about ${penalty.toFixed(1)}`, must: false };
}

// ---------- the reels ----------

/** The entry it would like. People see the reel run, and so does it. */
function wishFor({ s, me }: View, { name, cells }: Reel, from: number | null, exchange: number | null): number {
  const team = me.team!;
  const { teams } = s;
  const rich = (t: number) => teams[t].stars * 20 + teams[t].coins;
  if (name === 'from') return best(cells, (t) => (t === team ? -1 : rich(t)));
  if (name === 'exchange') {
    const giver = from!;
    const sign = giver === team ? -1 : 1;
    const { coins, stars, pawns } = teams[giver];
    // Give 10, give half, swap wallets, an item, swap bags, a star, all stars.
    const cost = [Math.min(10, Math.max(0, coins)), Math.max(0, coins) / 2, Math.max(0, coins) - average(teams.map((t) => t.coins)), pawns.some((p) => p.items) ? 6 : 0, pawns.reduce((n, p) => n + p.items, 0) - 2, stars ? starWorth(s) : 0, stars * 5];
    return best(cells, (x) => sign * cost[x]);
  }
  // Whoever is named gets it from this team. Swapping is good with somebody richer.
  const swap = exchange === 2 || exchange === 4 || exchange === 6;
  return best(cells, (t) => (t === team ? -Infinity : swap ? rich(t) : -rich(t)));
}

/** Aims at an entry with a steady hand, but not a perfect one: it can be up to one and a half entries off, as people are. */
function stopReel(view: View): Decision {
  const { me, now, chance } = view;
  const { id, reel, deal } = me.choice as Of<'reel'>;
  const { cells, first, startedAt } = reel;
  const { stepMs } = CHANCE_RULES;
  const wish = wishFor(view, reel, deal.from, deal.exchange);
  const place = (cells.indexOf(wish) - first + 2 * cells.length) % cells.length;
  const lap = cells.length * stepMs;
  const off = (chance(`reel/${id}`) - 0.5) * 3 * stepMs;
  // A moment to look first. After that, the next time it comes past.
  let at = startedAt + (place + 0.5) * stepMs + off;
  while (at < Math.max(startedAt + 1_200, now - stepMs / 2)) at += lap;
  return { key: `reel/${id}`, command: { type: 'stopReel', reelId: id, at: Math.max(now, Math.round(at)) }, why: 'aims at the entry that suits its team', must: true, at };
}
