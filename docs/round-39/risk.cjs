'use strict';
// The policy commits before seeing the random game. Reuse the snapshot's
// game selection, stake ladder, offer, vault and payout helpers.
function casinoPolicy(h, policy, r, balance, owned, price, behind, late, round) {
  const last = round > h.rules.rounds - 6;
  if (
    !['small', 'large', 'volume', 'chase', 'late', 'stars'].includes(policy) ||
    (policy === 'late' && !last)
  )
    return h.playVisit(r, balance, owned, price, behind, late, round);
  if (policy === 'stars') return h.playVisit(r, balance, owned, price, 2, last, round);
  const { game, offer, eligible, rolls } = h.rollVisit(r, owned, balance, round);
  let after = balance,
    starChange = 0,
    target = 0,
    first = 0,
    vault = null,
    pressed = false;
  const chips = h.presets(price),
    bets = [];
  if (offer && late && behind >= 2 && !['volume', 'chase', 'late'].includes(policy)) {
    target = 2;
    vault = h.vaultTrial(target, rolls[0], rolls[1], h.rules.switchPick);
    first = vault.won ? 2 : -1;
    pressed = first > 0 || owned > 1;
    starChange = first + (pressed ? (rolls[2] < 0.5 ? 1 : -1) : 0);
  } else {
    for (let i = 0; i < 3 && after > 0; i++) {
      if (i && ['large', 'small'].includes(policy) && after >= price) break;
      const stake = ['volume', 'late'].includes(policy)
        ? after
        : ((policy === 'small' ? chips.slice(0, 1) : chips).filter((v) => v <= after).at(-1) ??
          (i === 0 ? after : 0));
      if (!stake) break;
      const delta = h.payout(game, stake, rolls[i], h.rules.edge);
      bets.push({ stake, delta });
      after += delta;
    }
  }
  return {
    balance,
    price,
    eligible,
    closing: last,
    after,
    starChange,
    first,
    vault,
    pressed,
    target,
    offer,
    late,
    behind,
    bets,
    game: game.name,
  };
}
module.exports = { casinoPolicy };
