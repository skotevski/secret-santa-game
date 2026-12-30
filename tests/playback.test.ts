import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { towardsStar } from '../scripts/steer';
import { Board } from '../src/client/greybox/board/Board';
import { playbackAt, sceneOf, shownTotals, type Scene } from '../src/client/greybox/board/playback';
import { MatchEngine } from '../src/engine/match';
import { choiceId } from '../src/engine/play';
import type { MatchState } from '../src/engine/match';
import { BET_RULES } from '../src/shared/betting';
import { AUCTION_RULES } from '../src/shared/boss';
import { MATCH_RULES, type MatchPublicState } from '../src/shared/match';
import { eventMs, playbackMs, SETTLE_MS } from '../src/shared/turnEvents';
import { closeAuction, closeBetting } from './table';

let ids = 0;
const host = (m: MatchEngine, command: object) => m.hostCommand({ commandId: `h${++ids}`, command }, m.clock);
const phone = (m: MatchEngine, id: string, command: object, commandId = `c${++ids}`) => m.playerCommand(id, { commandId, command }, m.clock);

function started(players: number, seed: number, rounds = 40): MatchEngine {
  const m = new MatchEngine({ roomCode: 'TEST', seed });
  m.setHostConnected(true, 1000);
  for (let i = 1; i <= players; i++) m.addPlayer(`P${i}`, 1000, `t${i}`);
  host(m, { type: 'setMatch', settings: { length: 'custom', customRounds: rounds } });
  const { drawId } = m.publicState();
  host(m, { type: 'startDraw', drawId });
  for (let spin = 1; spin <= players; spin++) host(m, { type: 'spin', drawId, spin });
  host(m, { type: 'startIntro', drawId });
  host(m, { type: 'startOpening' });
  while (m.publicState().phase === 'opening') {
    const [id] = m.publicState().waitingFor;
    phone(m, id, { type: 'openingRoll', die: m.privateState(id)!.openingDie });
  }
  host(m, { type: 'startRounds' });
  return m;
}

const move = (m: MatchEngine, option?: string) => {
  const s = m.publicState();
  const { turn, choice, phase, round } = s;
  if (phase === 'scheduledGame') return host(m, { type: 'finishRound', round });
  if (choice?.kind === 'reel') return phone(m, choice.playerId, { type: 'stopReel', reelId: choiceId(m.checkpoint().play!), at: m.clock });
  if (choice) return phone(m, choice.playerId, { type: 'answer', choiceId: choiceId(m.checkpoint().play!), option: option ?? (choice.kind === 'star' ? 'buy' : choice.kind === 'lever' ? 'pull' : towardsStar(s)) });
  return phone(m, turn!.activePlayerId, { type: phase === 'awaitRoll' ? 'roll' : 'endTurn', turnId: turn!.turnId, extra: turn!.again });
};
const show = (m: MatchEngine) => {
  const readyAt = m.publicState().turn?.readyAt;
  if (readyAt) m.tick(readyAt);
};
const copy = (m: MatchEngine) => new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(m.checkpoint())) as MatchState });

/** A match whose current turn is being shown and stops in `phase`. */
function showing(phase: MatchPublicState['phase'], players = 4): MatchEngine {
  for (let seed = 1; seed < 50; seed++) {
    const m = started(players, seed);
    move(m);
    if (m.publicState().phase === phase) return m;
  }
  throw new Error(`no turn stops in ${phase}`);
}

describe('nothing can be done until the move has been shown', () => {
  it.each(['choice', 'handoff'] as const)('refuses the next action in %s until every step has been on screen, whatever the phone claims', (phase) => {
    const m = showing(phase);
    const { turn } = m.publicState();
    const { readyAt, events } = turn!;
    expect(readyAt).toBe(m.clock + playbackMs(events));
    expect(events.filter((e) => e.type === 'step').length).toBeGreaterThan(0);
    const before = m.checkpoint();
    expect(m.privateState(turn!.activePlayerId)!.actions).toEqual([]);
    for (const wait of [0, 1, readyAt! - m.clock - 1]) {
      expect(m.tick(before.now + wait)).toBe(false);
      expect(move(m)).toEqual({ ok: false, error: 'still_moving' });
    }
    expect({ ...m.checkpoint(), now: 0, version: 0 }).toEqual({ ...before, now: 0, version: 0 });
    // The clock announces the moment to every phone. Nobody has to report back first.
    expect(m.tick(readyAt!)).toBe(true);
    expect(m.publicState().turn!.readyAt).toBeNull();
    expect(m.privateState(turn!.activePlayerId)!.actions).toEqual([phase === 'choice' ? 'answer' : 'endTurn']);
    expect(move(m)).toEqual({ ok: true });
  });

  it('a refused early press can be sent again with the same id', () => {
    const m = showing('handoff');
    const { turnId, activePlayerId, readyAt } = m.publicState().turn!;
    const end = { type: 'endTurn', turnId };
    expect(phone(m, activePlayerId, end, 'end')).toEqual({ ok: false, error: 'still_moving' });
    m.tick(readyAt!);
    expect(phone(m, activePlayerId, end, 'end')).toEqual({ ok: true });
    expect(phone(m, activePlayerId, end, 'end')).toEqual({ ok: true, duplicate: true });
  });

  it('times every stretch of a roll with several decisions, and keeps the five seconds after the last', () => {
    let most = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = started(4, seed);
      for (let turn = 0; turn < 30 && m.publicState().phase !== 'finished'; turn++) {
        let stops = 0;
        while (m.publicState().phase !== 'handoff') {
          show(m);
          if (m.publicState().phase === 'betting') {
            // Time to bet starts once everything has been shown, and nobody has to do anything.
            expect(m.publicState().endsAt).toBe(m.clock + BET_RULES.windowMs);
            closeBetting(m);
            continue;
          }
          if (m.publicState().phase === 'auction') {
            expect(m.publicState().endsAt).toBe(m.clock + AUCTION_RULES.windowMs);
            closeAuction(m);
            continue;
          }
          const at = m.clock;
          expect(move(m)).toEqual({ ok: true });
          const { turn } = m.publicState();
          if (!turn) continue;
          const fresh = turn.events.slice(turn.seen);
          expect(turn.readyAt).toBe(fresh.length ? at + playbackMs(fresh) : null);
          if (m.publicState().phase === 'choice') stops++;
        }
        most = Math.max(most, stops);
        const { readyAt, endsAt } = m.publicState().turn!;
        // Leaving a free item shows nothing, so the five seconds start at once.
        expect(endsAt).toBe((readyAt ?? m.clock) + MATCH_RULES.handoffMs);
        show(m);
        expect(m.tick(endsAt! - 1)).toBe(false);
        expect(m.tick(endsAt!)).toBe(true);
      }
    }
    expect(most).toBeGreaterThanOrEqual(3);
  });

  it('the host cannot roll for a missing player while the last sale is still being shown', () => {
    const m = started(4, 1);
    const { activePlayerId, turnId } = m.publicState().turn!;
    const state = m.checkpoint();
    state.play!.turn.events = [{ type: 'star', result: 'short', price: 15 }];
    state.play!.turn.readyAt = state.now + 1650;
    const held = new MatchEngine({ roomCode: 'TEST', seed: 1, state });
    held.setPlayerConnected(activePlayerId, false, held.clock);
    expect(host(held, { type: 'rollFor', turnId, extra: false })).toEqual({ ok: false, error: 'still_moving' });
    held.tick(held.clock + 1650);
    expect(host(held, { type: 'rollFor', turnId, extra: false })).toEqual({ ok: true });
  });
});

describe('interruptions while a move is being shown', () => {
  it('a pause holds the move where it is, and the rest is still shown afterwards', () => {
    const m = showing('handoff');
    const { readyAt, endsAt, activePlayerId } = m.publicState().turn!;
    m.tick(m.clock + 700);
    host(m, { type: 'pause' });
    const held = m.publicState();
    expect(m.tick(m.clock + 60_000)).toBe(false);
    expect(m.publicState()).toMatchObject({ phase: 'handoff', pausedAt: held.pausedAt, turn: { readyAt } });
    expect(move(m)).toEqual({ ok: false, error: 'paused' });
    host(m, { type: 'resume' });
    expect(m.publicState().turn).toMatchObject({ readyAt: readyAt! + 60_000, endsAt: endsAt! + 60_000 });
    expect(move(m)).toEqual({ ok: false, error: 'still_moving' });
    m.tick(readyAt! + 60_000);
    expect(m.privateState(activePlayerId)!.actions).toEqual(['endTurn']);
  });

  it.each(['choice', 'handoff'] as const)('after a server restart nobody waits for a move that is already settled (%s)', (phase) => {
    const m = showing(phase);
    m.tick(m.clock + 500);
    for (const pausedFirst of [false, true]) {
      const back = copy(m);
      if (pausedFirst) {
        host(back, { type: 'pause' });
        back.tick(back.clock + 5000);
      }
      const settled = back.publicState();
      back.apply({ kind: 'recovered', now: back.clock });
      back.setHostConnected(true, back.clock + 90_000);
      for (const p of back.publicState().players) back.setPlayerConnected(p.id, true, back.clock);
      expect(back.publicState()).toMatchObject({ pauseReason: 'recovered', phase, turn: { readyAt: null, events: settled.turn!.events } });
      expect(playbackAt(back.publicState(), back.clock)).toMatchObject({ busy: false, scene: sceneOf(settled) });
      host(back, { type: 'resume' });
      if (phase === 'handoff') expect(back.publicState().endsAt! - back.clock).toBe(MATCH_RULES.handoffMs);
      expect(move(back)).toEqual({ ok: true });
    }
  });

  it('phones coming and going change nothing about when the match goes on', () => {
    const m = showing('choice');
    const { readyAt } = m.publicState().turn!;
    for (const p of m.publicState().players) m.setPlayerConnected(p.id, false, m.clock + 10);
    expect(m.publicState().turn!.readyAt).toBe(readyAt);
    expect(m.tick(readyAt!)).toBe(true);
    expect(m.publicState()).toMatchObject({ phase: 'choice', turn: { readyAt: null } });
  });
});

describe('what the screens show', () => {
  it('works back to the start of every turn exactly, and forward to how it ended', () => {
    const met = { sale: 0, pull: 0, preview: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      const m = started(seed % 2 ? 4 : 10, seed);
      let start: Scene | null = null;
      let turnId = 0;
      while (m.publicState().phase !== 'finished') {
        const s = m.publicState();
        if (s.turn && s.turn.turnId !== turnId) {
          turnId = s.turn.turnId;
          // Before anything is shown. An early arrival can already have events.
          start = s.turn.events.length ? null : sceneOf(s);
        }
        if (s.turn && start) {
          const { events, readyAt } = s.turn;
          const sorted = (x: Scene) => ({ ...x, board: { ...x.board, locked: [...x.board.locked].sort() } });
          expect(sorted(s.turn.before)).toEqual(sorted(start));
          if (readyAt) {
            const end = playbackAt(s, readyAt);
            expect(end).toMatchObject({ busy: true, progress: 1, event: events.at(-1) });
            expect(shownTotals(playbackAt({ ...s, turn: { ...s.turn, readyAt: null } }, 0), s.turn.team)).toEqual({ coins: s.teams[s.turn.team].coins, stars: s.teams[s.turn.team].stars });
          }
          for (const e of events) {
            if (e.type === 'star' && e.result === 'bought') met.sale++;
            if (e.type === 'lever' && e.pulled) met.pull++;
            if (e.type === 'preview') met.preview++;
          }
        }
        show(m);
        if (m.publicState().phase === 'betting') closeBetting(m);
        else if (m.publicState().phase === 'auction') closeAuction(m);
        else move(m);
      }
    }
    expect(Math.min(...Object.values(met))).toBeGreaterThan(20);
  }, 20_000);

  it('gives every event its full time, in order, and a late or refreshed screen joins at the same point', () => {
    const m = showing('handoff');
    const s = m.publicState();
    const { events, readyAt, seen, pawn, before } = s.turn!;
    expect(seen).toBe(0);
    let at = m.clock;
    let space = before.pawns[pawn];
    for (const event of events) {
      expect(playbackAt(s, at)).toMatchObject({ event, progress: 0, busy: true });
      const middle = playbackAt(s, at + eventMs(event) / 2);
      expect(middle).toMatchObject({ event });
      expect(middle.progress).toBeCloseTo(0.5);
      expect(middle.scene.pawns[pawn]).toBe(space);
      if (event.type === 'step') space = event.to;
      at += eventMs(event);
    }
    expect(at + SETTLE_MS).toBe(readyAt);
    // A device whose clock is behind still starts at the beginning, and one that is ahead waits at the end.
    expect(playbackAt(s, m.clock - 300)).toMatchObject({ event: events[0], progress: 0, done: [] });
    expect(playbackAt(s, readyAt! + 5000)).toMatchObject({ busy: true, event: events.at(-1), progress: 1 });
  });

  it('shows only what is new after a decision', () => {
    const m = showing('choice');
    show(m);
    const { events } = m.publicState().turn!;
    move(m, towardsStar(m.publicState()));
    const s = m.publicState();
    expect(s.turn!.seen).toBe(events.length);
    expect(playbackAt(s, m.clock - 50).done).toEqual(events);
  });
});

describe('where the TV says a pawn stands', () => {
  it('is the end of a step as soon as the pawn is drawn there, not when the phones are asked', () => {
    // A stretch that ends on a step, as before every road and lever choice.
    let m!: MatchEngine;
    for (let seed = 1; !m; seed++) {
      const tried = started(4, seed);
      move(tried);
      if (tried.publicState().turn!.events.at(-1)!.type === 'step') m = tried;
    }
    const s = m.publicState();
    const { events, pawn, readyAt } = s.turn!;
    const [from, to] = events.flatMap((e) => (e.type === 'step' ? [e.to] : [])).slice(-2);
    const at = (clock: number, reduced = false) => {
      const { scene, event, progress } = playbackAt(s, clock);
      const html = renderToStaticMarkup(createElement(Board, { scene, teams: s.teams, doubled: false, active: pawn, event, progress: reduced ? 1 : progress }));
      return html.match(new RegExp(`data-testid="pawn-${pawn}" data-space="([^"]+)"`))![1];
    };
    const arrives = readyAt! - SETTLE_MS;
    expect([arrives - 1, arrives, readyAt! - 1].map((clock) => at(clock))).toEqual([from, to, to]);
    // With reduced motion it is drawn there for the whole step.
    expect(at(arrives - 1, true)).toBe(to);
  });
});
