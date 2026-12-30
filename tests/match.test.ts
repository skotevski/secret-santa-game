import { afterEach, describe, expect, it, vi } from 'vitest';
import { MatchEngine, type MatchInput, type MatchState } from '../src/engine/match';
import { moveAt } from '../src/engine/foundation/schedule';
import { towardsStar } from '../scripts/steer';
import { exitsFrom, initialBoard, START } from '../src/shared/board';
import { MATCH_RULES } from '../src/shared/match';
import { playbackMs } from '../src/shared/turnEvents';
import { closeAuction, closeBetting } from './table';

let ids = 0;
afterEach(() => vi.restoreAllMocks());

interface Saved {
  input: MatchInput;
  after: MatchState;
}

function started({ players = 4, trio = false, rounds = 10, seed = 1 } = {}) {
  const m = new MatchEngine({ roomCode: 'TEST', seed });
  const saved: Saved[] = [];
  m.onSave = (input, after) => void saved.push(structuredClone({ input, after }));
  m.setHostConnected(true, 1);
  for (let i = 1; i <= players; i++) expect(m.addPlayer(`P${i}`, 1, `t${i}`)).toEqual({ ok: true, playerId: `p${i}` });
  formTeams(m, { rounds, trio });
  rollForOrder(m);
  return { m, saved };
}

/** From a full lobby to the introduction: settings, then every spin of the wheel. */
function formTeams(m: MatchEngine, { rounds = 10, trio = false } = {}) {
  const ok = (command: object) => expect(host(m, command)).toEqual({ ok: true });
  ok({ type: 'setMatch', settings: { trio, length: 'custom', customRounds: rounds } });
  const { drawId } = m.publicState();
  ok({ type: 'startDraw', drawId });
  while (m.publicState().draw!.nextTeam !== null) ok({ type: 'spin', drawId, spin: m.publicState().draw!.spins + 1 });
  ok({ type: 'startIntro', drawId });
}

/** From the introduction to the first turn, with everyone playing their part. */
function rollForOrder(m: MatchEngine) {
  for (const p of m.publicState().players) expect(play(m, p.id, { type: 'ready' })).toEqual({ ok: true });
  while (m.publicState().phase === 'opening') {
    const id = m.publicState().waitingFor[0];
    expect(play(m, id, { type: 'openingRoll', die: m.privateState(id)!.openingDie })).toEqual({ ok: true });
  }
  expect(host(m, { type: 'startRounds' })).toEqual({ ok: true });
}
const host = (m: MatchEngine, command: object, commandId = `h${++ids}`) => m.hostCommand({ commandId, command }, m.clock);
const play = (m: MatchEngine, id: string, command: object, commandId = `c${++ids}`) =>
  m.playerCommand(id, { commandId, command }, m.clock);
/** Lets the screens finish showing the move so far. */
const show = (m: MatchEngine): void => {
  const { readyAt } = m.publicState().turn ?? {};
  if (readyAt) m.tick(readyAt);
  // Spectators may bet, and never have to. The match goes on by itself.
  if (!['betting', 'auction'].includes(m.publicState().phase)) return;
  closeBetting(m);
  closeAuction(m);
  show(m);
};
const active = (m: MatchEngine) => m.publicState().turn!.activePlayerId;
const wallet = (m: MatchEngine, team: number) => m.publicState().teams[team].coins;

/** Takes the obvious next step. Heads for the star, and buys or passes on it according to `buy`. */
function step(m: MatchEngine, buy: (choiceId: string) => boolean = () => true) {
  show(m);
  const s = m.publicState();
  if (s.phase === 'scheduledGame') return host(m, { type: 'finishRound', round: s.round });
  const me = m.privateState(s.choice?.playerId ?? active(m))!;
  const { choice } = me;
  if (choice?.kind === 'reel') return play(m, me.playerId, { type: 'stopReel', reelId: choice.id, at: m.clock });
  if (choice) {
    // Every third lever is pulled, so later play runs on boards in every state.
    const pull = choice.kind === 'lever' && s.turn!.turnId % 3 === 0;
    const option = choice.kind === 'star' ? (buy(choice.id) ? 'buy' : 'pass') : pull ? 'pull' : towardsStar(s);
    return play(m, me.playerId, { type: 'answer', choiceId: choice.id, option });
  }
  return play(m, me.playerId, { type: s.phase === 'awaitRoll' ? 'roll' : 'endTurn', turnId: s.turn!.turnId, extra: s.turn!.again });
}

function untilStar(options: Parameters<typeof started>[0] = {}) {
  const game = started({ rounds: 40, ...options });
  for (let i = 0; i < 2000 && game.m.publicState().choice?.kind !== 'star'; i++) step(game.m);
  expect(game.m.publicState().choice?.kind).toBe('star');
  show(game.m);
  return game;
}

const others = (m: MatchEngine, id: string) => m.publicState().players.map((p) => p.id).filter((p) => p !== id);

describe('a team turn', () => {
  it('rolls, moves one pawn, settles the landing once and hands over', () => {
    const { m } = started();
    const { team, pawn, turnId } = m.publicState().turn!;
    const mover = active(m);
    expect(play(m, mover, { type: 'roll', turnId, extra: false })).toEqual({ ok: true });
    while (m.publicState().phase === 'choice') step(m);
    const s = m.publicState();
    const { roll, before, events } = s.turn!;
    const from = before.pawns[pawn];
    expect(from).toBe(START);
    const path = [from, ...events.flatMap((e) => (e.type === 'step' ? [e.to] : []))];
    expect(path).toHaveLength(roll! + 1);
    path.slice(1).forEach((to, i) => expect(exitsFrom(initialBoard(), path[i])).toContain(to));
    expect(s.teams[team].pawns).toEqual([2 * team, 2 * team + 1].map((id) => ({ id, space: id === pawn ? path.at(-1) : START, items: 0, bonus: 0, tripwire: false, detour: null, drain: null, slowed: false, backwards: false })));
    const landings = events.flatMap((e) => (e.type === 'land' ? [e] : []));
    expect(landings).toMatchObject([{ space: path.at(-1) }]);
    expect(s.teams[team].coins).toBe(15 + landings[0].coins);
    expect(s.phase).toBe('handoff');
    show(m);
    expect(play(m, mover, { type: 'endTurn', turnId })).toEqual({ ok: true });
    expect(m.publicState().turn!.turnId).toBe(turnId + 1);
    expect(m.publicState().turn!.team).not.toBe(team);
  });

  it.each([
    { name: 'solo', players: 3, trio: false },
    { name: 'pair', players: 4, trio: false },
    { name: 'trio', players: 7, trio: true },
  ])('$name: only the scheduled controller can act, over six rounds', ({ name, players, trio }) => {
    const { m } = started({ players, trio, rounds: 6 });
    const team = m.publicState().teams.length - 1;
    const seen: [string, number][] = [];
    while (m.publicState().phase !== 'finished') {
      const s = m.publicState();
      if (s.turn) {
        // In a Duel it can be the rival's turn to answer.
        const mover = s.choice?.playerId ?? active(m);
        const before = m.checkpoint();
        for (const id of others(m, mover)) {
          // A teammate who won an item in a Solo challenge may pass it on.
          const sends = s.phase !== 'scheduledGame' && m.privateState(id)!.bags.some((b) => b.playerId === id && b.items.some((i) => i.sends !== null));
          // Anyone on a team that takes no part may bet on a contest.
          const bets = s.phase === 'betting' && !s.betting!.contest.sides.some((side) => side.team === s.teams.findIndex((x) => x.members.includes(id)));
          expect(m.privateState(id)!.actions.filter((a) => !(sends && a === 'sendItem') && !(bets && a === 'bet'))).toEqual([]);
          expect(m.privateState(id)!.choice).toBeNull();
          const cmd = s.phase === 'choice'
            ? { type: 'answer', choiceId: m.privateState(mover)!.choice!.id, option: m.privateState(mover)!.choice!.options[0] }
            : { type: s.phase === 'awaitRoll' ? 'roll' : 'endTurn', turnId: s.turn.turnId, extra: s.turn.again };
          expect(play(m, id, cmd)).toMatchObject({ ok: false, error: s.phase === 'choice' ? 'not_your_choice' : 'not_your_turn' });
        }
        expect(m.checkpoint()).toEqual(before);
        if (s.phase === 'awaitRoll' && s.turn.team === team) seen.push([mover, s.turn.pawn]);
      }
      expect(step(m)).toEqual({ ok: true });
    }
    const { controllers } = m.publicState().teams[team];
    expect(controllers).toHaveLength({ solo: 1, pair: 2, trio: 3 }[name]!);
    expect(seen.map(([who]) => who)).toEqual(Array.from({ length: 6 }, (_, i) => controllers[i % controllers.length]));
    expect(seen.map(([, pawn]) => pawn)).toEqual(Array.from({ length: 6 }, (_, i) => seen[i % 2][1]));
    expect(new Set(seen.map(([, pawn]) => pawn))).toEqual(new Set([2 * team, 2 * team + 1]));
  });

  it('teammates earn into and buy stars from one wallet', () => {
    let bothBought = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { m } = started({ rounds: 40, seed });
      // The Boss, Chance and Duels move stars as well, and every such move is an event of its turn.
      const moved = new Map<number, number[]>();
      while (m.publicState().phase !== 'finished') {
        const { turn, teams } = m.publicState();
        if (turn) moved.set(turn.turnId, teams.map((_, team) => turn.events.flatMap((e) => (e.type === 'stars' ? e.changes : e.type === 'starWager' ? [e] : [])).reduce((n, c) => n + (c.team === team ? c.stars : 0), 0)));
        step(m);
      }
      const { ledger, opening, stars } = m.checkpoint().play!;
      opening.teams.forEach((_, team) => {
        const mine = ledger.entries.filter((e) => e.from === team || e.to === team);
        expect(wallet(m, team)).toBe(mine.reduce((sum, e) => sum + (e.to === team ? e.amount : -e.amount), 15));
        const sales = mine.filter((e) => e.reason === 'star');
        expect(sales).toHaveLength(stars[team] - [...moved.values()].reduce((n, by) => n + by[team], 0));
        if (new Set(sales.map((e) => moveAt(opening, e.turn).seat)).size === 2) bothBought++;
      });
    }
    expect(bothBought).toBeGreaterThan(0);
  });

  it('raises the price by 2 per sale and moves the star to its hidden successor', () => {
    const { m } = untilStar();
    const { race, price } = m.checkpoint().play!;
    expect(price).toBe(15);
    step(m);
    expect(m.publicState().star).toMatchObject({ site: race.star.next, price: 17 });
  });

  it('ends the turn by itself after five seconds, but never answers a choice', () => {
    const { m } = untilStar();
    const at = m.clock;
    expect(m.tick(at + 600_000)).toBe(false);
    expect(m.publicState().phase).toBe('choice');
    while (m.publicState().phase === 'choice') step(m, () => false);
    const { endsAt, turnId, events, seen, readyAt } = m.publicState().turn!;
    // The five seconds begin once the TV has shown the rest of the move.
    expect(readyAt).toBe(m.clock + playbackMs(events.slice(seen)));
    expect(endsAt).toBe(readyAt! + MATCH_RULES.handoffMs);
    expect(m.tick(readyAt!)).toBe(true);
    expect(m.publicState().turn).toMatchObject({ turnId, readyAt: null, endsAt });
    expect(m.tick(endsAt! - 1)).toBe(false);
    expect(m.tick(endsAt!)).toBe(true);
    expect(m.publicState().turn?.turnId).not.toBe(turnId);
  });
});

describe('repeated and invalid actions', () => {
  it('a resent purchase charges once, awards once and advances once', () => {
    const { m } = untilStar();
    const { playerId, choice } = m.privateState(m.publicState().choice!.playerId)!;
    const answer = { type: 'answer', choiceId: choice!.id, option: 'buy' };
    expect(play(m, playerId, answer, 'buy-1')).toEqual({ ok: true });
    const after = m.checkpoint();
    expect(play(m, playerId, answer, 'buy-1')).toEqual({ ok: true, duplicate: true });
    expect(play(m, playerId, answer, 'buy-2')).toEqual({ ok: false, error: 'stale' });
    expect(play(m, playerId, { ...answer, option: 'pass' }, 'buy-1')).toEqual({ ok: false, error: 'command_id_reused' });
    expect(m.checkpoint()).toEqual(after);
  });

  it('refuses a second roll, a stale turn, a wrong phase and malformed input without changing anything', () => {
    const { m, saved } = started();
    const mover = active(m);
    const { turnId } = m.publicState().turn!;
    expect(play(m, mover, { type: 'endTurn', turnId })).toEqual({ ok: false, error: 'wrong_phase' });
    expect(play(m, mover, { type: 'roll', turnId, extra: false }, 'r')).toEqual({ ok: true });
    while (m.publicState().phase === 'choice') step(m);
    const after = m.checkpoint();
    const writes = saved.length;
    expect(play(m, mover, { type: 'roll', turnId, extra: false }, 'r')).toEqual({ ok: true, duplicate: true });
    expect(play(m, mover, { type: 'roll', turnId, extra: false })).toEqual({ ok: false, error: 'wrong_phase' });
    expect(play(m, mover, { type: 'endTurn', turnId: turnId - 1 })).toEqual({ ok: false, error: 'stale' });
    expect(play(m, 'p99', { type: 'roll', turnId, extra: false })).toEqual({ ok: false, error: 'unknown_player' });
    expect(play(m, mover, { type: 'pause' })).toEqual({ ok: false, error: 'unknown_command' });
    expect(play(m, mover, { type: 'roll', turnId, extra: false, junk: 'x'.repeat(1000) })).toEqual({ ok: false, error: 'malformed' });
    for (const env of [undefined, null, 5, {}, { commandId: 'x' }, { commandId: '', command: {} }, { commandId: 'x', command: 'roll' }])
      expect(m.playerCommand(mover, env, m.clock)).toEqual({ ok: false, error: 'malformed' });
    expect(m.checkpoint()).toEqual(after);
    expect(saved).toHaveLength(writes);
  });

  it('a repeated finishRound cannot close two rounds', () => {
    const { m } = started();
    while (m.publicState().phase !== 'scheduledGame') step(m);
    expect(host(m, { type: 'finishRound', round: 1 }, 'f')).toEqual({ ok: true });
    expect(host(m, { type: 'finishRound', round: 1 }, 'f')).toEqual({ ok: true, duplicate: true });
    expect(host(m, { type: 'finishRound', round: 1 })).toMatchObject({ ok: false });
    expect(m.publicState().round).toBe(2);
  });

  it('validates the roster and settings before starting', () => {
    const lobby = (players: number) => {
      const m = new MatchEngine({ roomCode: 'T', seed: 1 });
      m.setHostConnected(true, 1);
      for (let i = 0; i < players; i++) m.addPlayer(`P${i}`, 1, `t${i}`);
      return m;
    };
    expect(host(lobby(2), { type: 'startDraw', drawId: 'T/draw/1' })).toEqual({ ok: false, error: 'not_enough_players' });
    expect(host(lobby(8), { type: 'setMatch', settings: { trio: true } })).toEqual({ ok: false, error: 'trio_not_available' });
    for (const customRounds of [0, 101, 2.5, '10']) expect(host(lobby(4), { type: 'setMatch', settings: { customRounds } })).toEqual({ ok: false, error: 'invalid_settings' });
    expect(lobby(10).addPlayer('Late', 1, 't')).toEqual({ ok: false, error: 'room_full' });
  });
});

describe('saving', () => {
  it('a failed save changes nothing, and the same action works once saving recovers', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { m } = untilStar();
    const { playerId, choice } = m.privateState(m.publicState().choice!.playerId)!;
    const answer = { type: 'answer', choiceId: choice!.id, option: 'buy' };
    const before = m.checkpoint();
    m.onSave = () => {
      throw new Error('disk full');
    };
    expect(play(m, playerId, answer, 'buy')).toEqual({ ok: false, error: 'save_failed' });
    expect(m.checkpoint()).toEqual(before);
    m.onSave = null;
    expect(play(m, playerId, answer, 'buy')).toEqual({ ok: true });
  });

  it.each([{ players: 3 }, { players: 4 }, { players: 7, trio: true }, { players: 10 }])(
    'every checkpoint plus the later inputs equals uninterrupted play: %o',
    (roster) => {
      const { m, saved } = started({ ...roster, rounds: 12, seed: 5 });
      let n = 0;
      while (m.publicState().phase !== 'finished') expect(step(m, () => ++n % 3 !== 0)).toEqual({ ok: true });
      const final = m.checkpoint();
      expect(saved.some((x) => x.after.phase === 'choice')).toBe(true);
      expect(final.play!.stars.some((stars) => stars > 0)).toBe(true);
      const replay = (state: MatchState | undefined, inputs: Saved[]) => {
        const again = new MatchEngine({ roomCode: 'TEST', seed: 5, state });
        for (const { input } of inputs) expect(again.apply(input)).toEqual({ ok: true });
        return again.checkpoint();
      };
      expect(replay(undefined, saved)).toEqual(final);
      // Every pending choice, plus a spread of other moments, each through a JSON round trip.
      saved.forEach(({ after }, i) => {
        if (after.phase !== 'choice' && i % 10) return;
        expect(replay(JSON.parse(JSON.stringify(after)), saved.slice(i + 1))).toEqual(final);
      });
    },
    // Ten players make about 140 replays, which takes over four seconds even on an idle laptop.
    20_000,
  );

  it('resumes a pending choice only when the host confirms, with identical later play', () => {
    const { m } = untilStar();
    const restored = new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(m.checkpoint())) });
    const { playerId, choice } = m.privateState(m.publicState().choice!.playerId)!;
    const answer = { type: 'answer', choiceId: choice!.id, option: 'buy' };
    restored.apply({ kind: 'recovered', now: restored.clock });
    restored.setHostConnected(true, restored.clock + 60_000);
    for (const p of restored.publicState().players) restored.setPlayerConnected(p.id, true, restored.clock);
    expect(restored.publicState()).toMatchObject({ paused: true, pauseReason: 'recovered', phase: 'choice' });
    expect(restored.privateState(playerId)).toMatchObject({ choice, actions: [] });
    expect(play(restored, playerId, answer)).toEqual({ ok: false, error: 'paused' });
    expect(host(restored, { type: 'resume' })).toEqual({ ok: true });
    for (const e of [m, restored]) expect(play(e, playerId, answer, 'buy')).toEqual({ ok: true });
    for (let i = 0; i < 60; i++) for (const e of [m, restored]) step(e);
    expect(restored.checkpoint().play!.ledger).toEqual(m.checkpoint().play!.ledger);
    expect(restored.checkpoint().play!.race).toEqual(m.checkpoint().play!.race);
    expect(restored.checkpoint().streams).toEqual(m.checkpoint().streams);
  });

  it('keeps the time left on the handoff across a pause or an outage', () => {
    const { m } = started();
    while (m.publicState().phase !== 'handoff') step(m);
    const { endsAt } = m.publicState().turn!;
    m.tick(endsAt! - 2000);
    m.apply({ kind: 'recovered', now: m.clock });
    m.tick(m.clock + 90_000);
    expect(m.publicState().phase).toBe('handoff');
    m.setHostConnected(true, m.clock);
    m.tick(m.clock + 5_000);
    host(m, { type: 'resume' });
    expect(m.publicState().turn!.endsAt! - m.clock).toBe(2000);
  });

  it('a crash during the handoff gives back at most a second', () => {
    const { m } = started();
    while (m.publicState().phase !== 'handoff') step(m);
    show(m);
    const from = m.checkpoint();
    const saved: MatchInput[] = [];
    m.onSave = (input) => saved.push(structuredClone(input));
    const { endsAt, turnId } = m.publicState().turn!;
    const crashAt = endsAt! - 1300;
    // The room's clock runs ten times a second. None of these ticks changes what anyone sees.
    for (let now = m.clock; now <= crashAt; now += 100) expect(m.tick(now)).toBe(false);
    expect(saved.length).toBeLessThanOrEqual(Math.ceil((endsAt! - from.now) / 1000));

    const restored = new MatchEngine({ roomCode: 'TEST', seed: 1, state: from });
    for (const input of saved) expect(restored.apply(input)).toEqual({ ok: true });
    restored.apply({ kind: 'recovered', now: restored.clock });
    restored.setHostConnected(true, crashAt + 60_000);
    host(restored, { type: 'resume' });
    const turn = restored.publicState().turn!;
    expect(turn.turnId).toBe(turnId);
    const left = turn.endsAt! - restored.clock;
    expect(left).toBeGreaterThanOrEqual(1300);
    expect(left).toBeLessThanOrEqual(2300);
    expect(restored.tick(turn.endsAt!)).toBe(true);
  });
});

it('no view reveals the hidden star, seed, random sequences, saved commands or reservations', () => {
  const { m } = untilStar();
  const chooser = m.publicState().choice!.playerId;
  const pub = m.publicState();
  expect(Object.keys(pub.star!).sort()).toEqual(['next', 'ordinary', 'price', 'site']);
  expect(Object.keys(pub.choice!).sort()).toEqual(['cover', 'kind', 'options', 'pawn', 'playerId', 'playerIds', 'price']);
  const views = [pub, ...pub.players.map((p) => m.privateState(p.id))];
  const keys = new Set<string>();
  JSON.stringify(views, (k, v) => (keys.add(k), v));
  for (const hidden of ['games', 'attendance', 'waiting', 'trails', 'seed', 'streams', 'accepted', 'holds', 'ledger', 'activation', 'token']) expect(keys).not.toContain(hidden);
  for (const id of others(m, chooser)) expect(m.privateState(id)).toMatchObject({ choice: null, actions: [] });
  // Later stages add reservations to the same wallet. The public balance must not move when one is made.
  const state = m.checkpoint();
  state.play!.ledger.holds.bet = { team: 0, seat: state.play!.opening.teams[0].controllers[0], amount: 1 };
  expect(new MatchEngine({ roomCode: 'TEST', seed: 1, state }).publicState().teams).toEqual(pub.teams);
});
