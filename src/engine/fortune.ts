import { FORTUNE_RULES, FORTUNES, WHY_NOT, type Fortune, type Luck, type WhyNot } from '../shared/fortune';
import { byShare, capMatters, stepsMatter } from './auction';
import { loseItem, takeCoins } from './boss';
import { drawFree, freeItems, isFull } from './foundation/inventory';
import { available, post } from './foundation/ledger';
import { nextMove, type Move } from './foundation/schedule';
import { stream } from './foundation/streams';
import { ask, currentMove, note, otherPawn, teamName, type MatchState, type Play } from './play';
import { takeFree } from './shop';
import { shopAhead, worthHaving } from './worth';

/**
 * The wheels of the Lucky and Unlucky spaces: one spin, and coins instead of anything that can't happen (Q390 A, Q391 A).
 * Ported from `landingChange` in docs/round-39/match.cjs. Nothing is a choice, except what leaves a full bag for a new item.
 */

const fortuneDraw = (s: MatchState) => stream(s.streams, 'fortune', s.seed * 6133 + 2087);
const itemDraw = (s: MatchState) => stream(s.streams, 'fortuneItems', s.seed * 4273 + 911);

const rivalsOf = ({ stars }: Play, team: number): number[] => stars.flatMap((_, t) => (t === team ? [] : [t]));

/** What each rival gets from an Unlucky team, the same for all of them. */
const shareFor = (play: Play, team: number): number => Math.min(FORTUNE_RULES.each, Math.floor(available(play.ledger, team) / rivalsOf(play, team).length));

/** Why this can't happen now, or null. The whole room hears it, so it only goes by what everyone can see (Q254). */
export function whyNot(play: Play, luck: Luck, fortune: Fortune): WhyNot | null {
  const { inv, ledger, opening, totalRounds, turn } = play;
  const { team, pawn, round } = currentMove(play);
  const later = (fits: (move: Move) => boolean) => !!nextMove(opening, totalRounds, turn.turnId, fits);
  const good = luck === 'lucky';
  const roll = (p: number, steps: number, never: WhyNot): WhyNot | null => (!later((m) => m.pawn === p) ? never : stepsMatter(play, p, steps) ? null : 'noDifference');
  switch (fortune) {
    case 'coins':
    case 'many':
    case 'jackpot':
      return null;
    case 'own':
      return roll(pawn, FORTUNE_RULES.own[luck], 'noRoll');
    case 'partner':
      return roll(otherPawn(pawn), FORTUNE_RULES.partner[luck], 'noPartnerRoll');
    case 'item':
      // What a team can still use is decided as at an Item space, which shows as much. A loss must never look into the bag.
      if (good) return freeItems(round, totalRounds).some((id) => worthHaving(play, id)) ? null : 'noUse';
      return !inv.bags[pawn].length ? 'emptyBag' : later(() => true) ? null : 'noItemUse';
    case 'shop':
      if (!shopAhead(play, team)) return 'noShop';
      // Changes never add up. The same one again would change nothing (Q392 A).
      return inv.shopChange[team] === shopChangeOf(luck) ? 'sameShop' : null;
    case 'roll':
      if (good) return turn.again === null ? null : 'rolledAgain';
      return !later((m) => m.pawn === pawn) ? 'noRoll' : capMatters(play, pawn) ? null : 'noDifference';
    case 'rivals':
      if (good) return rivalsOf(play, team).some((t) => available(ledger, t) > 0) ? null : 'rivalsBroke';
      return shareFor(play, team) > 0 ? null : 'tooFew';
  }
}

const shopChangeOf = (luck: Luck): number => (luck === 'lucky' ? -FORTUNE_RULES.shop : FORTUNE_RULES.shop);

/** A pawn landed on Lucky or Unlucky. It may leave a decision about a full bag, or an extra roll to come. */
export function spinFortune(s: MatchState, play: Play, luck: Luck): void {
  const { inv, ledger, turn } = play;
  const { team, pawn, round } = currentMove(play);
  const good = luck === 'lucky';
  const spun = byShare(FORTUNES, fortuneDraw(s));
  const why = whyNot(play, luck, spun);
  turn.events.push({ type: 'fortune', luck, spun, why });
  note(s, `${teamName(s, team)} spun the ${good ? 'Lucky' : 'Unlucky'} wheel: ${FORTUNES[spun][luck].name}${why ? `. ${WHY_NOT[why]}, so it was for coins` : ''}`);

  /** Coins from the bank, or up to that many to it. An ordinary loss, so it never brings debt. */
  const coins = (amount: number) => {
    if (good) {
      post(ledger, { id: `lucky/${turn.turnId}`, reason: 'lucky', to: team, amount });
      turn.events.push({ type: 'coins', why: luck, changes: [{ team, coins: amount }] });
    } else if (!takeCoins(play, luck, luck, [{ team, coins: amount }])) turn.events.push({ type: 'coins', why: luck, changes: [{ team, coins: 0 }] });
  };
  if (why) return coins(FORTUNE_RULES.instead);

  const steps = (p: number, amount: number) => {
    inv.bonus[p] += amount;
    turn.events.push({ type: 'steps', pawn: p, steps: amount });
  };
  switch (spun) {
    case 'coins':
      return coins(FORTUNE_RULES.coins);
    case 'many':
      return coins(FORTUNE_RULES.manyCoins);
    case 'jackpot':
      return coins(good ? FORTUNE_RULES.jackpot : Math.floor(available(ledger, team) / 2));
    case 'own':
      return steps(pawn, FORTUNE_RULES.own[luck]);
    case 'partner':
      return steps(otherPawn(pawn), FORTUNE_RULES.partner[luck]);
    case 'item': {
      if (!good) {
        loseItem(play, pawn, itemDraw(s), 'to the Unlucky wheel');
        turn.events.push({ type: 'purge', pawns: [pawn] });
        return;
      }
      // Drawn without favouring a team that is behind, as in the study.
      const [id] = drawFree({ round, rounds: play.totalRounds, behind: 0 }, itemDraw(s), (x) => worthHaving(play, x));
      // With a full bag, its controller makes room or leaves it (Q250).
      return isFull(inv, pawn) ? ask(s, play, { kind: 'item', items: [id] }) : takeFree(s, play, id, null);
    }
    case 'shop': {
      const change = shopChangeOf(luck);
      // An opposite change that is still waiting cancels out with it.
      inv.shopChange[team] = inv.shopChange[team] ? 0 : change;
      turn.events.push({ type: 'shopChange', team, coins: inv.shopChange[team] });
      return;
    }
    case 'roll':
      if (good) turn.again = 'due';
      else {
        inv.slowed[pawn] = true;
        turn.events.push({ type: 'slowed', pawns: [pawn] });
      }
      return;
    case 'rivals': {
      const rivals = rivalsOf(play, team);
      const each = rivals.map((rival) => ({ rival, amount: good ? Math.min(FORTUNE_RULES.each, available(ledger, rival)) : shareFor(play, team) })).filter((x) => x.amount);
      for (const { rival, amount } of each) post(ledger, { id: `${luck}/${turn.turnId}/${rival}`, reason: luck, from: good ? rival : team, to: good ? team : rival, amount });
      const total = each.reduce((sum, x) => sum + x.amount, 0);
      const sign = good ? 1 : -1;
      turn.events.push({ type: 'coins', why: luck, changes: [{ team, coins: sign * total }, ...each.map((x) => ({ team: x.rival, coins: -sign * x.amount }))] });
    }
  }
}
