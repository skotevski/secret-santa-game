'use strict';
const assert = require('node:assert/strict');
const { goods } = require('./inventory.cjs');
const { rank } = require('./policy.cjs');
const { uniform } = require('./board.cjs');

function activeChoice(inv, c, style, request, candidates = inv.packs[inv.move.pawn]) {
  const {
    move: { team, pawn, turn, round },
    plan,
    packs,
    book,
  } = inv;
  const { scores, distances, die, used, trails, shown } = c;
  const other = pawn ^ 1;
  const targets = distances.map((_, i) => i).filter((i) => i !== pawn);
  const rivals = targets
    .filter((i) => i >> 1 !== team)
    .sort((a, b) => scores[b >> 1] - scores[a >> 1] || distances[a] - distances[b]);
  if (c.bully != null) rivals.sort((a, b) => Number(b >> 1 === c.bully) - Number(a >> 1 === c.bully));
  // Rival bag contents and private Compass discoveries are never consulted here.
  function action(id) {
    if (goods[id][1] !== 'Active') return;
    let target = rivals[0],
      bit = 1;
    const explicit = request?.id === id;
    if ([8, 10, 11].includes(id)) target = rivals.find((i) => plan.nextPawn(i, turn));
    if (id === 12) target = rivals.find((i) => packs[i].length);
    if (id === 27) target = rivals.find((i) => trails[i].length > 1);
    if (id === 29) target = rivals.find((i) => scores[i >> 1] > 0);
    if (id === 26) target = targets.sort((a, b) => distances[a] - distances[b])[0];
    if (id === 9)
      target =
        rivals.find((i) => scores[i >> 1] && book.available(team) >= 15) ??
        rivals.find((i) => book.available(i >> 1));
    if (explicit && request.target !== undefined) target = request.target;
    if ([8, 9, 10, 11, 12, 27, 29].includes(id) && !rivals.includes(target)) return;
    if ([8, 10, 11].includes(id) && !plan.nextPawn(target, turn)) return;
    if (id === 12 && !packs[target].length) return;
    if (id === 27 && trails[target].length < 2) return;
    if (id === 29 && (!scores[team] || !scores[target >> 1])) return;
    if (id === 26 && !targets.includes(target)) return;
    if (id === 6 && !plan.nextPawn(other, turn)) return;
    if (id === 25 && (round + 4 > plan.moves[team].length || book.available(team) < 5)) return;
    if (id === 17 || id === 23) {
      bit = [1, 2].find((b) => (id === 17 ? !(b & used) : !inv.traps.has(b)));
      if (explicit && request.bit !== undefined) bit = request.bit;
      if (![1, 2].includes(bit) || (id === 17 ? bit & used : inv.traps.has(bit))) return;
    }
    if (id === 28 && !c.canSignal()) return;
    if (id === 22 && trails[pawn].length < 2) return;
    if (!explicit) {
      if (id === 18 && (shown || inv.peek.has(team))) return;
      if (id === 19 && distances[other] >= distances[pawn]) return;
      if (id === 26 && distances[target] >= distances[pawn]) return;
      if (id === 22 && !trails[pawn].slice(-die - 1, -1).includes(c.now)) return;
      if (
        (id === 1 && die > 3) ||
        (id === 3 && die !== c.distance + 1) ||
        (id === 5 && die >= 4) ||
        (id === 7 && die === 6)
      )
        return;
    }
    const star = id === 9 && (request?.star ?? (book.available(team) >= 15 && scores[target >> 1] > 0));
    if (star && (!scores[target >> 1] || book.available(team) < 15)) return;
    if (id === 9 && !star && !book.available(target >> 1)) return;
    const face = request?.face ?? Math.max(1, Math.min(6, c.distance));
    if (id === 20 && !(Number.isInteger(face) && face >= 1 && face <= 6)) return;
    return { id, target, bit, star, face };
  }
  if (request) {
    assert(request.player === undefined || request.player === inv.move.player);
    assert(packs[pawn].includes(request.id), 'item not held');
    const selected = action(request.id);
    assert(selected, 'illegal use');
    return selected;
  }
  for (const id of rank(style, candidates, c)) {
    const selected = action(id);
    if (selected) return selected;
  }
}

function activate(inv, ctx, style, request) {
  const {
    move: { turn, team, pawn, player },
    packs,
    book,
  } = inv;
  const { apply, draw, contest, scores, signal, responses } = ctx;
  const other = pawn ^ 1;
  if (request === false) return {};
  let selected = activeChoice(inv, ctx, style, request);
  // Only request a transfer that can be used now. Otherwise a situational
  // item could bounce between the two controllers indefinitely.
  if (!request && !selected && !inv.active && packs[other].length && packs[pawn].length < 3) {
    const borrowed = activeChoice(inv, ctx, style, null, packs[other]);
    if (borrowed) {
      inv.send({ from: other, slot: packs[other].indexOf(borrowed.id), actor: inv.rights.bags[other] });
      selected = borrowed;
    }
  }
  if (selected) inv.log('prompt', { kind: 'use' });
  if (!selected) return {};
  const { id, target, bit, star, face } = selected,
    victim = target >> 1;
  inv.use(pawn, id);
  const outcome = { id };
  const attack = [8, 9, 10, 11, 12, 26, 27, 29].includes(id) && victim !== team;
  if (attack) {
    inv.log('attack', { id, target });
    inv.log('prompt', { kind: 'target' });
    if (id !== 29 && !star && inv.defend(target, 2, id === 9, responses)) return { id, blocked: true };
  }
  switch (id) {
    case 0:
      outcome.bonus = 2;
      break;
    case 1:
      outcome.face = uniform(draw, 1, 6);
      break;
    case 3:
      outcome.bonus = -1;
      break;
    case 4:
      outcome.bonus = uniform(draw, 1, 6);
      break;
    case 5:
      outcome.face = 4;
      break;
    case 6:
      apply({ kind: 'bonus', target: other, amount: 4 });
      break;
    case 7:
      outcome.face = 6;
      break;
    case 8:
      apply({ kind: 'bonus', target, amount: -2 });
      break;
    case 9:
      if (!star) {
        book.post({
          id: 'theft/' + turn,
          reason: 'theft',
          from: victim,
          to: team,
          amount: Math.min(8, book.available(victim)),
        });
        break;
      }
      book.post({ id: 'fee/' + turn, reason: 'heist', from: team, amount: 15 });
      // Unmeasured defender success target midpoint. No production minigame.
      outcome.defended = contest() < 0.175;
      if (!outcome.defended) {
        outcome.insured = inv.defend(target, 24, true, responses);
        if (!outcome.insured) {
          scores[victim]--;
          scores[team]++;
        }
      }
      break;
    case 10:
      inv.detours.set(target, { team, player });
      break;
    case 11:
      apply({ kind: 'tripwire', target });
      break;
    case 12: {
      const stolen = inv.remove(target, uniform(draw, 0, packs[target].length - 1), 'stolen');
      inv.add(stolen.id, 'snatch', stolen.since);
      break;
    }
    case 17:
      apply({ kind: 'lever', bit });
      break;
    case 18:
      inv.peek.add(team);
      break;
    case 19:
      apply({ kind: 'portal' });
      break;
    case 20:
      outcome.face = face;
      break;
    case 22:
      outcome.reverse = true;
      break;
    case 23:
      inv.traps.add(bit);
      break;
    case 25:
      inv.deposit();
      break;
    case 26:
      apply({ kind: 'swap', target });
      break;
    case 27:
      apply({ kind: 'gust', target });
      break;
    case 28:
      signal();
      break;
    case 29: {
      // Temporary, even individual contest. Insurance makes the bank pay.
      const resolve = (probability = 0.5) => {
        const win = contest() < probability;
        outcome.winner = win ? team : victim;
        outcome.loser = win ? victim : team;
        outcome.opponent = inv.plan.role(
          victim,
          inv.plan.moves[victim].filter((m) => m.turn < turn).length,
        ).player;
        outcome.insured = inv.defend(win ? target : pawn, 24, true, responses);
        if (!outcome.insured) scores[outcome.loser]--;
        scores[outcome.winner]++;
        return outcome;
      };
      if (ctx.challenge) ctx.challenge(victim, resolve);
      else resolve();
      break;
    }
    default:
      throw Error('unsupported active ' + id);
  }
  return outcome;
}
module.exports = { activate };
