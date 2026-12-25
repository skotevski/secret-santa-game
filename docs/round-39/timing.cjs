'use strict';
const assert = require('node:assert/strict');
const pace = { turn: 12, handoff: 2, instructions: 9, ready: 6, play: 30, transition: 5, pause: 15 };
const variants = {
  standard: {},
  slowTurn: { turn: 17 },
  fullWait: { handoff: 5 },
  ready: { ready: 11 },
  longGame: { play: 45 },
  interruptions: { pause: 45 },
  slow: { turn: 17, handoff: 5, ready: 11, play: 45, pause: 45 },
};
// A segment marks occupied people for its whole duration. Only the accepted
// bettors get optional credit, during the first ten seconds of the contest.
function timeline(r) {
  const people = r.book.members.flat(),
    events = [],
    segments = [];
  const push = (seconds, active = [], optional = []) => segments.push({ seconds, active, optional });
  for (const e of r.encounterLog) (events[e.turn] ??= []).push(e);
  push(120 + 120 + 60, people);
  for (const [t, f] of r.frames.entries()) {
    if (!t) continue;
    const move = [f.player];
    const prompts = f.items.filter((e) => e.type === 'prompt' && e.kind === 'shop').length;
    const decisions = f.starChecks.length;
    const bets = f.visits
      .filter((e) => e.type === 'casino')
      .reduce((s, e) => s + e.bets.length + (e.target ? 1 + Number(e.pressed) : 0), 0);
    const blocks = f.items.filter((e) => e.type === 'block').map((e) => e.player);
    push('turn', move);
    if (prompts || decisions || bets) push(5 * prompts + 2 * decisions + 8 * bets, move);
    for (const p of blocks) push(3, [...move, p]);
    for (const e of events[t] ?? []) {
      const players =
        e.kind === 'duel' ? e.lineups.flat() : e.kind === 'challenge' ? [f.player, e.opponent] : move;
      if (['challenge', 'duel', 'solo'].includes(e.kind)) {
        push(10, players, e.market?.slips.map((s) => s.player) ?? []);
        push(e.kind === 'solo' ? 10 : 20, players);
        if (e.rescue) push(8, e.lineups[e.loser === e.team ? 0 : 1]);
      }
      if (e.kind === 'chance') {
        push(7, move);
        push(3, [e.nominee]);
      }
      if (e.kind === 'trick') push(5, move);
      if (e.kind === 'boss') {
        push(10, move);
        if (e.effect === 'survival') push(25, people);
        // One acting person per team, represented by its current round controller.
        if (e.auction)
          push(
            15 + e.auction.flips.length * 2,
            r.calendar.moves.map((a) => a[f.round - 1].player),
          );
      }
    }
    push('handoff');
    if (t % 20 === 0) push('pause');
    if (f.mini) {
      push('instructions');
      push('ready', f.mini.people);
      push('play', f.mini.people);
      push('transition');
    }
  }
  push(45 + 15 * r.competition.cards.length);
  if (r.competition.death)
    push(
      45,
      r.competition.death.nominees.map((x) => x.player),
    );
  return segments;
}
function measure(segments, people, config = {}) {
  const times = { ...pace, ...config },
    last = Array(people + 1).fill(0),
    optional = last.slice(),
    max = last.slice(),
    withBets = last.slice();
  let clock = 0;
  function active(id, last, peak, duration) {
    assert(Number.isInteger(id) && id > 0 && id <= people);
    peak[id] = Math.max(peak[id], clock - last[id]);
    last[id] = clock + duration;
  }
  for (const seg of segments) {
    const seconds = times[seg.seconds] ?? seg.seconds;
    for (const p of seg.active) active(p, last, max, seconds);
    for (const p of new Set([...seg.active, ...seg.optional])) active(p, optional, withBets, seconds);
    clock += seconds;
  }
  for (let i = 1; i <= people; i++) {
    active(i, last, max, 0);
    active(i, optional, withBets, 0);
    assert(withBets[i] <= max[i]);
  }
  return { clock, max, withBets };
}
module.exports = { timeline, measure, variants };
