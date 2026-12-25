'use strict';
const assert = require('node:assert/strict');
// Reflex, memory, observation, communication and chance. These are assumptions,
// never inputs to the public form estimate.
const profiles = {
  gamer: [2, 0.85, 0.85, 0.8, 1],
  thinker: [0.8, 2, 0.85, 0.85, 1],
  observer: [0.85, 0.8, 2, 0.85, 1],
  communicator: [0.85, 0.85, 0.8, 2, 1],
  general: [1, 1, 1, 1, 1],
  casual: [0.65, 0.65, 0.65, 0.65, 1],
};
const mean = (a, f) => a.reduce((s, p) => s + f(p), 0) / a.length;
function ability(lab, p, category, round) {
  const profile = lab?.profiles?.[p - 1] ?? 'general';
  const base = profiles[profile][category];
  return lab?.reversal && round > 20 && category !== 4 ? 1 / base : base;
}
function chance(a, b, prior) {
  return (a * prior) / (a * prior + b * (1 - prior));
}
class Form {
  constructor(lab) {
    this.lab = lab;
    this.log = [];
    this.records = new Map();
  }
  observe(people, winners, category, expected, shared = false) {
    const cfg = this.lab.refine;
    if (cfg && category === 4) return;
    const weight = cfg && shared ? cfg.team : 1;
    if (!weight) return;
    for (const p of people) {
      const score = Number(winners.includes(p)) - expected;
      for (const k of [p + '/*', p + '/' + category]) {
        const v = this.records.get(k) ?? { n: 0, total: 0 };
        v.n += weight;
        v.total += score * weight;
        this.records.set(k, v);
      }
    }
  }
  rating(p, category) {
    const get = (k) => {
      const s = this.records.get(p + '/' + k);
      return s ? s.total / (s.n + 8) : 0;
    };
    const cfg = this.lab.refine;
    // Six one-third team results reach a two-game threshold.
    if (cfg && (category === 4 || (this.records.get(p + '/' + category)?.n ?? 0) + 1e-10 < cfg.minimum))
      return 1;
    return Math.exp((cfg?.strength ?? 1) * (1.5 * get('*') + 2 * get(category)));
  }
  preview(lineups, category, prior, round) {
    const odds = (f) => chance(mean(lineups[0], f), lineups[1] ? mean(lineups[1], f) : 1, prior);
    return {
      lineups,
      category,
      prior,
      round,
      forecast: odds((p) => this.rating(p, category)),
      actual: odds((p) => ability(this.lab, p, category, round)),
    };
  }
  close(q, win) {
    this.observe(q.lineups[0], win ? q.lineups[0] : [], q.category, q.prior, q.lineups[0].length > 1);
    if (q.lineups[1])
      this.observe(
        q.lineups[1],
        win ? [] : q.lineups[1],
        q.category,
        1 - q.prior,
        q.lineups[1].length > 1,
      );
    this.log.push({ ...q, win });
  }
}
function offers(model, pool, forecast) {
  const total = pool[0] + pool[1],
    live = pool[0] / total;
  const p = { fixed: 0.5, performance: forecast, hybrid: (forecast + live) / 2, live }[model];
  assert(p > 0 && p < 1);
  return [Math.min(3, 1 / p), Math.min(3, 1 / (1 - p)), 3];
}
function chooseEdits(bot, eligible, edits, m, q, focus, partner) {
  if (!bot || bot === 'random') return edits;
  const choices = edits.filter((x) => !m.book.members[focus].includes(x.player));
  const own = eligible.filter((e) => e.team === focus);
  const unit = m.unit,
    cash = m.book.available(focus);
  const favorite = Number(q.forecast < 0.5);
  for (const [index, { player }] of own.entries()) {
    let side = favorite,
      amount = Math.min(cash, unit),
      ms = 5000 + index;
    if (bot === 'dog') side = 1 - favorite;
    if (bot === 'late' || bot === 'coordinated' || bot === 'value') ms = 9997 + index;
    if (bot === 'early') ms = index;
    if (bot === 'coordinated') {
      if (index > 0 || cash < unit * 3) continue;
      amount = 3 * unit;
    }
    if (bot === 'safe' && cash < unit * 12) continue;
    if (bot === 'partner') {
      if (q.round <= 10) continue;
      side = q.lineups.findIndex((players) => players.some((p) => m.book.members[partner].includes(p)));
      if (side < 0) continue;
      amount = Math.min(cash, 3 * unit);
    }
    choices.push({ player, side, amount, ms, bot });
  }
  return choices;
}
// Late choices see the public quote only. The bettor's own edit can move it.
function place(edit, m, q) {
  const { bot } = edit;
  if (['early', 'late', 'coordinated', 'value'].includes(bot)) {
    const odds = m.odds();
    if (bot === 'value') {
      const ev = [odds[0] * q.forecast, odds[1] * (1 - q.forecast)];
      if (Math.max(...ev) < 1.08) return null;
      edit.side = Number(ev[1] > ev[0]);
    } else {
      if (Math.max(odds[0], odds[1]) < 2.25) return null;
      edit.side = Number(odds[1] > odds[0]);
    }
  }
  return m.edit(edit);
}
module.exports = { Form, ability, profiles, offers, chooseEdits, place };
