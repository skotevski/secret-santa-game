'use strict';
const { goods } = require('./inventory.cjs');
const strategies = [
  'saver',
  'conservative',
  'balanced',
  'aggressive',
  'movement',
  'support',
  'opportunistic',
  'selective',
];
const movement = [0, 1, 3, 4, 5, 7, 17, 19, 20, 22, 26];
const attacks = [8, 9, 10, 11, 12, 23, 27, 28, 29];
const support = [2, 6, 13, 14, 15, 16, 18, 21, 24, 25];

// Trial preferences use only own items, visible positions, balances and stock.
function value(style, id, context) {
  const { distance, other, cash, asking, behind } = context;
  if (style === 'selective') {
    const { roundsLeft = 40, privateKnown = false, rivalsWithStars = false } = context;
    if (
      id === 16 ||
      (id === 18 && privateKnown) ||
      (id === 25 && roundsLeft < 5) ||
      (id === 19 && other >= distance) ||
      (id === 21 && asking < 25) ||
      ([24, 29].includes(id) && !rivalsWithStars)
    )
      return -1;
    if (id === 19 && other + 3 < distance) return 10;
    if (id === 25 && cash >= 10) return 8;
    if (distance <= 8 && [0, 4, 5, 7, 20].includes(id)) return 9;
    if (behind && attacks.includes(id)) return 7;
    if ([2, 6, 13, 14, 15].includes(id)) return 5;
    return [0, 1, 4, 7, 8, 11, 20, 27].includes(id) ? 4 : 0;
  }
  let score = goods[id][2] / 3 + 2;
  if (style === 'aggressive' && attacks.includes(id)) score += 10;
  if (style === 'movement' && movement.includes(id)) score += 10;
  if (style === 'support' && support.includes(id)) score += 10;
  if (style === 'opportunistic') {
    if (id === 19 && other < distance) score += 10;
    if (distance <= 8 && movement.includes(id)) score += 5;
    if (cash < asking && [9, 14, 16, 21, 25].includes(id)) score += 8;
    if (behind && attacks.includes(id)) score += 6;
  }
  return score;
}

function approach(style, context) {
  const { cash, asking, distance } = context;
  if (style === 'saver') return 0;
  if (style === 'selective')
    return Math.max(0, cash - Math.ceil(asking * (distance <= 6 ? 1 : context.behind ? 0.45 : 0.8)));
  const reserve =
    style === 'conservative'
      ? asking
      : style === 'opportunistic'
        ? distance <= 6
          ? asking
          : 0
        : style === 'balanced'
          ? Math.ceil(asking * 0.6)
          : Math.ceil(asking * 0.25);
  return Math.max(0, cash - reserve);
}

function rank(style, options, ctx) {
  return options.slice().sort((a, b) => value(style, b, ctx) - value(style, a, ctx));
}

function makeRoom(inv, id, style, ctx, coupon) {
  const { pawn, player } = inv.move,
    bag = inv.packs[pawn];
  const action = { actor: player, id };
  if (bag.length === 3 && !coupon) {
    const worst = rank(style, bag, ctx).at(-1);
    const slot = bag.indexOf(worst);
    if (inv.packs[pawn ^ 1].length < 3) action.send = { from: pawn, slot, actor: player };
    else if (value(style, id, ctx) > value(style, worst, ctx)) action.replace = slot;
    else return null;
  }
  return action;
}

function freeChoice(inv, options, style, ctx) {
  inv.log('prompt', { kind: 'free' });
  const id = rank(style, options, ctx)[0];
  const action = makeRoom(inv, id, style, ctx, false);
  return action && inv.acquire(action, true) ? id : null;
}

function shopVisit(inv, style, ctx, script) {
  const { pawn, team, player } = inv.move;
  const { shop, market } = inv.visit;
  const initial = inv.offers();
  const affordable = initial.some((o) => o.left && o.price <= ctx.cash);
  const sold = initial.filter((o) => !o.left).map((o) => o.id);
  const budget = approach(style, ctx);
  const limit = market || style === 'selective' ? 1 : 2;
  const suitable = (o) =>
    style !== 'selective' || (!ctx.held.includes(o.id) && value(style, o.id, ctx) > 0);
  let spent = 0;
  const chosen = new Set();
  const options = initial.filter((o) => suitable(o) && o.price <= budget);
  const wanted = rank(
    style,
    options.map((o) => o.id),
    ctx,
  )[0];
  if (initial.length) inv.log('prompt', { kind: 'shop' });
  if (script) {
    for (const action of script) {
      if (action.sendOnly) inv.send(action.sendOnly);
      else if (!inv.acquire({ actor: player, ...action })) break;
    }
  } else if (style !== 'saver') {
    while (chosen.size < limit) {
      const offers = inv
        .offers()
        .filter((o) => suitable(o) && o.left && !chosen.has(o.id) && o.price <= budget - spent);
      const id = rank(
        style,
        offers.map((o) => o.id),
        ctx,
      )[0];
      if (id === undefined) break;
      if (chosen.size) inv.log('prompt', { kind: 'repeat' });
      const action = makeRoom(inv, id, style, ctx, inv.packs[pawn].includes(14));
      if (!action || !inv.acquire(action)) break;
      chosen.add(id);
      spent += offers.find((o) => o.id === id).price;
    }
  }
  inv.log('visit', {
    shop,
    market,
    affordable,
    sold,
    unavailable: sold.includes(wanted),
    bought: inv.visit.bought,
    passForBudget: affordable && !inv.visit.bought && (style === 'saver' || !options.length),
    balance: inv.book.cash[team],
  });
}
module.exports = { strategies, rank, shopVisit, freeChoice };
