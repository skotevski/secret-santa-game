'use strict';
const assert = require('node:assert/strict');

// Draws are supplied by the caller. A plain cap (Unlucky) does not replace a die.
function finalRoll(die, { replacement, bonus = 0, cap = false, tripwire = false } = {}) {
  const base = replacement ?? die;
  assert(Number.isInteger(base) && base > 0 && Number.isInteger(bonus));
  if (tripwire) assert(replacement >= 1 && replacement <= 3);
  return Math.max(1, Math.min(cap || tripwire ? 3 : Infinity, base + bonus));
}
function uniform(draw, low, high) {
  const r = draw();
  assert(r >= 0 && r < 1);
  return low + Math.floor(r * (high - low + 1));
}

// Count from the next move, inclusive of the last move of the final circuit.
class Prices {
  constructor(ordinary, rise, width) {
    this.ordinary = ordinary;
    this.rise = rise;
    this.width = width;
    this.until = 0;
  }
  surge(turn) {
    this.until = turn + 4 * this.width;
  }
  begin(turn) {
    if (turn > this.until) this.until = 0;
  }
  get asking() {
    return this.ordinary * (this.until ? 2 : 1);
  }
  sale() {
    this.until = 0;
    this.ordinary += this.rise;
  }
}

class Arrivals {
  pending = new Map();
  activate(positions, site, identity) {
    this.pending.clear();
    positions.forEach((space, pawn) => {
      if (space === site) this.pending.set(pawn, identity);
    });
  }
  take(pawn, space, site, identity) {
    const eligible = this.pending.get(pawn) === identity && space === site;
    this.pending.delete(pawn);
    return eligible;
  }
  // All destinations are computed from the same pre-move positions.
  move(kind, pawn, destination, active, site, identity) {
    this.pending.delete(pawn);
    if (destination !== site || kind === 'gust') return false;
    if (pawn === active && (kind === 'portal' || kind === 'swap')) return true;
    this.pending.set(pawn, identity);
    return false;
  }
}

// Use the actual future schedule. A voluntary offer has no automatic fallback.
function opportunities(plan, turn, targets, unit = 'pawn', delay = 1) {
  assert(['team', 'pawn'].includes(unit) && Number.isInteger(delay) && delay > 0);
  const lists = unit === 'team' ? plan.moves : plan.byPawn;
  return targets.filter((id) => lists[id].some((m) => m.turn >= turn + delay));
}
function resolveFuture(plan, turn, { targets, unit, delay, source, balance = 0, alternatives = [] }) {
  const eligible = opportunities(plan, turn, targets, unit, delay);
  if (eligible.length) return { targets: eligible };
  if (source === 'purchase') return { hidden: true };
  if (source === 'auction') return { fine: Math.min(15, Math.max(0, balance)) };
  if (source === 'solo') return { coins: 10 };
  // Caller supplies candidates in draw order with their own legal target sets.
  for (const alt of alternatives) {
    if (alt.source !== source) continue;
    const valid = opportunities(plan, turn, alt.targets, alt.unit, alt.delay);
    if (valid.length) return { redraw: alt.name, targets: valid };
  }
  return { targets: [] };
}

const durations = { east: { express: 2, closed: 2, toll: 6 }, west: { market: 2, lucky: 4, trap: 4 } };
class Regions {
  constructor(width) {
    this.width = width;
    this.east = [];
    this.west = [];
  }
  begin(turn) {
    for (const zone of ['east', 'west']) this[zone] = this[zone].filter((e) => turn <= e.until);
  }
  add(zone, kind, turn, team) {
    const rounds = durations[zone]?.[kind];
    assert(Number.isInteger(rounds));
    const entry = { kind, team, until: turn + rounds * this.width };
    this[zone] = [...this[zone].filter((e) => e.kind !== kind), entry].slice(-2);
    return entry;
  }
  get(kind) {
    return [...this.east, ...this.west].find((e) => e.kind === kind);
  }
  crossing(x, y, team, cash) {
    const trap = this.get('trap'),
      toll = this.get('toll');
    if (y === 'p21' && trap && trap.team !== team) {
      this.west = this.west.filter((e) => e !== trap);
      return { reason: 'trap', to: null, amount: Math.min(4, Math.max(0, cash)) };
    }
    if (x === 'p58' && y === 'G' && toll && !this.get('closed') && toll.team !== team)
      return { reason: 'toll', to: toll.team, amount: Math.min(3, Math.max(0, cash)) };
  }
  board(base) {
    return routes(base, !!this.get('express'), !!this.get('closed'));
  }
}

// Recompute shortest paths and Boss avoidance together when exits change.
const cache = new WeakMap();
function routes(base, express, closed) {
  if (!express && !closed) return base;
  if (!cache.has(base)) cache.set(base, new Map());
  const graphs = cache.get(base),
    key = 2 * Number(express) + Number(closed);
  if (graphs.has(key)) return graphs.get(key);
  const edges = { ...base.edges, p58: base.edges.p58.filter((x) => !closed || x !== 'G') };
  if (express) edges.p58.push('E');
  const dist = {};
  for (const start of Object.keys(edges)) {
    const q = [start],
      d = (dist[start] = { [start]: 0 });
    for (const x of q)
      for (const y of edges[x])
        if (!(y in d)) {
          d[y] = d[x] + 1;
          q.push(y);
        }
    assert.equal(q.length, Object.keys(edges).length);
  }
  const safe = (y, left, site) =>
    left === 0 ? y !== site : edges[y].some((z) => safe(z, left - 1, site));
  const graph = { mask: base.mask, edges, dist, safe };
  graphs.set(key, graph);
  return graph;
}
module.exports = { finalRoll, uniform, Prices, Arrivals, opportunities, resolveFuture, Regions, routes };
