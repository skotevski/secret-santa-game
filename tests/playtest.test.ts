import { describe, expect, it } from 'vitest';
import { boardPress } from '../scripts/gameBots';
import { MatchEngine } from '../src/engine/match';
import type { MatchGame } from '../src/engine/minigames';
import type { Format } from '../src/minigame-kit/contract';
import { MATCH_RULES, teamSizes } from '../src/shared/match';
import { teamOfSeat, type PlaytestSetup } from '../src/shared/playtest';
import { quiz, reload, Round } from './roundGames';
import { ROSTERS, Table } from './table';

/** Trying one minigame with prepared teams: seats, who plays, playing again, and the way back to the board. */

const setup = (more: Partial<PlaytestSetup> = {}): PlaytestSetup => ({ mode: 'direct', game: 'quiz', players: 4, bots: 3, trio: false, format: null, ...more });

/** The lobby, with people in these seats. The rest is for computer players. */
function lobby(more: Partial<PlaytestSetup> = {}, seats?: number[], games: MatchGame[] = [quiz()]): Table {
  const playtest = setup(more);
  const t = new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, playtest, games }), games);
  t.m.setHostConnected(true, 1);
  const people = playtest.players - playtest.bots;
  for (const [i, seat] of (seats ?? Array.from({ length: people }, (_, n) => n + 1)).entries()) expect(t.m.addPlayer(`P${i + 1}`, 1, `t${i}`, seat)).toMatchObject({ ok: true });
  return t;
}
/** And everyone's phone there, computer players included. */
function started(...args: Parameters<typeof lobby>): Table {
  const t = lobby(...args);
  t.host({ type: 'startPlaytest' });
  for (const id of t.pub.playtest!.computers) t.m.setPlayerConnected(id, true, t.m.clock);
  return t;
}
/** From getting ready to the paid result. */
function playRound(t: Table, points: Record<string, number> = {}): Round {
  const r = new Round(t);
  r.ready();
  r.go();
  r.answer(points);
  r.pay();
  return r;
}
const names = (t: Table, ids: string[]) => ids.map((id) => t.pub.players.find((p) => p.id === id)!.name);

describe('seats', () => {
  it('lets people choose, change and leave them, and keeps the rest for computer players', () => {
    const t = lobby({ bots: 2 }, [3]);
    const join = (name: string, seat?: number) => t.m.addPlayer(name, 1, `x${name}`, seat);
    expect(join('Zoe', 3)).toEqual({ ok: false, error: 'seat_taken' });
    for (const seat of [undefined, 0, 5, 1.5, '2' as never]) expect(join('Zoe', seat)).toEqual({ ok: false, error: 'pick_a_seat' });
    expect(join('bot 1', 1)).toEqual({ ok: false, error: 'name_taken' });
    expect(join('Zoe', 1)).toEqual({ ok: true, playerId: 'p2' });
    expect(join('Max', 2)).toEqual({ ok: false, error: 'room_full' });
    expect(t.try('p2', { type: 'takeSeat', seat: 3 })).toEqual({ ok: false, error: 'seat_taken' });
    expect(t.try('p2', { type: 'rename', name: 'Bot 2' })).toEqual({ ok: false, error: 'name_taken' });
    t.phone('p2', { type: 'takeSeat', seat: 4 });
    expect(t.pub.playtest!.seats).toEqual([null, null, 'p1', 'p2']);
    t.host({ type: 'removePlayer', playerId: 'p1' });
    expect(t.pub.playtest!.seats).toEqual([null, null, null, 'p2']);
    expect(t.m.hostCommand({ commandId: 'early', command: { type: 'startPlaytest' } }, 1)).toEqual({ ok: false, error: 'seats_free' });
    expect(join('Max', 1)).toMatchObject({ ok: true });
    t.m.setPlayerConnected('p2', false, 1);
    expect(t.m.hostCommand({ commandId: 'away', command: { type: 'startPlaytest' } }, 1)).toEqual({ ok: false, error: 'players_disconnected' });
    t.m.setPlayerConnected('p2', true, 1);
    for (const command of [{ type: 'startDraw', drawId: 0 }, { type: 'setMatch', settings: { trio: true } }]) expect(t.m.hostCommand({ commandId: command.type, command }, 1)).toMatchObject({ ok: false });
    t.host({ type: 'startPlaytest' });
    const { seats, computers } = t.pub.playtest!;
    expect(names(t, seats as string[])).toEqual(['Max', 'Bot 1', 'Bot 2', 'Zoe']);
    expect(names(t, computers)).toEqual(['Bot 1', 'Bot 2']);
    expect(t.pub.teams.map((team) => names(t, team.members))).toEqual([['Max', 'Bot 1'], ['Bot 2', 'Zoe']]);
  });

  it.each(ROSTERS)('%i players, trio %s: a round in every format that fits, with people anywhere', (players, trio) => {
    const sizes = teamSizes(players, trio);
    for (const mode of ['direct', 'match'] as const) {
      const { formats } = lobby({ mode, players, trio, bots: players - 1 }).pub.playtest!;
      expect(formats).toContain('individual');
      expect(formats).toContain('onePerTeam');
      for (const [i, format] of formats.entries()) {
        const seat = 1 + ((i * 3) % players);
        const t = started({ mode, players, trio, bots: players - 1, format }, [seat]);
        expect(t.pub.teams.map((team) => team.members.length)).toEqual(sizes);
        expect(t.pub.players.find((p) => p.id === 'p1')!.team).toBe(teamOfSeat(sizes, seat));
        if (mode === 'match') t.m.tick(t.pub.endsAt!);
        expect(t.pub).toMatchObject({ phase: 'contest', round: 1, minigame: { format, finale: false, stage: 'brief' } });
        const { sides } = t.pub.minigame!;
        expect(sides.flat()).toHaveLength(format === 'onePerTeam' ? sizes.length : players);
        // One person is never the one who only watches.
        expect(sides.flat()).toContain('p1');
        playRound(t, { p1: 5 });
        expect(t.pub.game).toMatchObject({ simulated: false, ended: 'won', coins: 4 });
        expect(t.pub.game!.winners).toContain('p1');
      }
    }
  });

  it('refuses what cannot work', () => {
    expect(() => lobby({ format: 'team', players: 3, trio: false, bots: 0 }, [], [quiz(['individual'])])).toThrow('tried like this');
    expect(() => lobby({ bots: 4 }, [])).toThrow('tried like this');
    expect(() => lobby({ game: 'other' }, [])).toThrow();
  });
});

describe('one per team', () => {
  it('has people take turns within a team, and never sits one out for a computer player', () => {
    // Red is two people, Blue a person and a computer player, Green two computer players.
    const t = started({ players: 6, bots: 3, format: 'onePerTeam' }, [1, 2, 4]);
    const played: string[][] = [];
    for (let i = 0; i < 4; i++) {
      played.push(names(t, t.pub.minigame!.sides.flat()));
      playRound(t, {});
      t.phone('p1', { type: 'playAgain', round: t.pub.game!.round });
    }
    expect(played.map(([red]) => red)).toEqual(['P1', 'P2', 'P1', 'P2']);
    expect(new Set(played.map(([, blue]) => blue))).toEqual(new Set(['P3']));
    // Computer players share the seat of their own team as people would.
    expect(new Set(played.map(([, , green]) => green)).size).toBe(2);
  });
});

describe('playing again', () => {
  it('is a new round with the same seats, nothing of the last one, and one prize each', () => {
    const t = started();
    const coins = () => t.pub.teams.map((x) => x.coins);
    const first = coins();
    const a = new Round(t);
    const [p, bot] = a.players;
    const seats = t.pub.playtest!.seats;
    a.ready();
    a.go();
    const secret = (a.secret.state as { secret: number }).secret;
    a.answer({ [p]: 5 });
    a.pay();
    expect(coins()).toEqual([first[0] + 4, first[1]]);
    expect(t.pub.endsAt).toBeNull();
    // It waits for as long as it takes.
    t.m.tick(t.m.clock + 3_600_000);
    expect(t.pub.phase).toBe('scheduledGame');
    expect(t.me(p).actions).toEqual(['playAgain']);
    expect(t.me(bot).actions).toEqual([]);
    expect(t.try(bot, { type: 'playAgain', round: 1 })).toEqual({ ok: false, error: 'wrong_phase' });
    expect(t.try(p, { type: 'playAgain', round: 2 })).toEqual({ ok: false, error: 'stale' });
    t.phone(p, { type: 'playAgain', round: 1 });
    // Two presses, or one on the phone and one on the TV, are one new round.
    expect(t.try(p, { type: 'playAgain', round: 1 })).toMatchObject({ ok: false });
    expect(t.m.hostCommand({ commandId: 'tv', command: { type: 'finishRound', round: 1 } }, t.m.clock)).toMatchObject({ ok: false });
    expect(t.pub).toMatchObject({ phase: 'contest', round: 2, minigame: { round: 2, attempt: 1, stretch: 1, stage: 'brief', ready: [] } });
    const b = new Round(t);
    expect(t.pub.playtest!.seats).toEqual(seats);
    b.ready();
    b.go();
    expect(b.secret.state).toMatchObject({ points: {}, step: 0 });
    expect((b.secret.state as { secret: number }).secret).not.toBe(secret);
    expect(t.me(p).minigame!.last).toBe(0);
    // A move from the last round arrives late.
    expect(b.move(p, { points: 9 }, 500, { round: 1, n: 1 })).toMatchObject({ ok: false, error: 'already_settled' });
    b.answer({ [bot]: 3 });
    b.pay();
    expect(coins()).toEqual([first[0] + 8, first[1]]);
  });

  it('can go on in another format, but not in one that does not fit', () => {
    const t = started({ bots: 2 }, [1, 2], [quiz(['individual', 'team'])]);
    const format = (f: Format) => t.m.hostCommand({ commandId: `${f}${t.m.version}`, command: { type: 'playtestFormat', format: f } }, t.m.clock);
    expect(format('team')).toEqual({ ok: false, error: 'wrong_phase' });
    playRound(t);
    expect(format('alliance')).toEqual({ ok: false, error: 'format_not_available' });
    expect(format('team')).toEqual({ ok: true });
    t.host({ type: 'finishRound', round: 1 });
    expect(t.pub.minigame!.sides.map((side) => [...side].sort())).toEqual(t.pub.teams.map((x) => x.members));
  });

  it('survives a restart of the server at the result and in the next round', () => {
    const t = started();
    playRound(t, { p1: 5 });
    const at = t.restarted();
    expect(at.pub).toMatchObject({ phase: 'scheduledGame', endsAt: null });
    at.phone('p1', { type: 'playAgain', round: 1 });
    const again = at.restarted();
    expect(again.pub.minigame).toMatchObject({ round: 2, stage: 'brief' });
    playRound(again, { p1: 5 });
    expect(again.pub.teams[0].coins).toBe(t.pub.teams[0].coins + 4);
  });
});

describe('in a match', () => {
  it.each(ROSTERS)('%i players, trio %s: once at the end of round 1, and then the board goes on', (players, trio) => {
    for (const format of ['individual', 'onePerTeam'] as const) {
      const t = started({ mode: 'match', players, trio, bots: players - 1, format });
      expect(t.pub).toMatchObject({ phase: 'handoff', round: 1, totalRounds: 5, playtest: { mode: 'match' } });
      expect(t.pub.endsAt! - t.m.clock).toBe(MATCH_RULES.handoffMs);
      const before = t.pub.teams.map((x) => x.coins);
      t.m.tick(t.pub.endsAt!);
      playRound(t, { p1: 5 });
      expect(t.pub.teams.map((x) => x.coins)).toEqual(before.map((c, i) => c + (t.pub.teams[i].members.includes('p1') ? 4 : 0)));
      expect(t.pub.endsAt! - t.m.clock).toBe(MATCH_RULES.gameResultMs);
      expect(t.me('p1').actions).not.toContain('playAgain');
      expect(t.try('p1', { type: 'playAgain', round: 1 })).toMatchObject({ ok: false });
      t.m.tick(t.pub.endsAt!);
      expect(t.pub).toMatchObject({ phase: 'awaitRoll', round: 2 });
      // The rest is an ordinary short match with made-up games.
      let games = 0;
      for (let i = 0; t.pub.phase !== 'finished'; i++) {
        expect(i).toBeLessThan(3_000);
        expect(t.pub.phase).not.toBe('contest');
        if (t.pub.phase === 'scheduledGame' && t.pub.game!.round > games) {
          games = t.pub.game!.round;
          expect(t.pub.game!.simulated).toBe(true);
        }
        t.step();
      }
      expect(t.pub.round).toBe(5);
    }
  }, 60_000);
});

describe('computer players on the board', () => {
  const asked = new Set<string>();
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))('never get stuck, whatever comes (seed %i)', (seed) => {
    const games = [quiz()];
    const m = new MatchEngine({ roomCode: 'TEST', seed, playtest: setup({ mode: 'match', players: 7, bots: 6 }), games });
    m.setHostConnected(true, 1);
    m.addPlayer('Ann', 1, 'a', 1);
    const t = new Table(m, games);
    t.host({ type: 'startPlaytest' });
    for (const id of t.pub.playtest!.computers) m.setPlayerConnected(id, true, m.clock);
    m.tick(t.pub.endsAt!);
    playRound(t);
    for (let quiet = 0; t.pub.phase !== 'finished'; ) {
      // Ann's phone does the same here, so every seat is one of theirs.
      const pressed = t.pub.players.some(({ id }) => {
        const command = boardPress(t.pub, t.me(id), m.clock);
        if (!command) return false;
        asked.add(command.type === 'answer' ? t.me(id).choice!.kind : command.type);
        expect(m.playerCommand(id, { commandId: `${id}/${m.version}`, command }, m.clock)).toMatchObject({ ok: true });
        return true;
      });
      quiet = pressed ? 0 : quiet + 1;
      // Two minutes in which nobody can do anything and nothing happens by itself.
      expect(quiet).toBeLessThan(1_200);
      m.tick(m.clock + 100);
    }
  }, 60_000);
  it('were asked many kinds of things in these', () => expect([...asked].sort()).toEqual(expect.arrayContaining(['lever', 'roll', 'route', 'shop', 'star'])));
});

describe('ordinary matches', () => {
  it('have none of it, in what they save or allow', () => {
    const t = Table.open(4, { games: [quiz()] });
    expect(t.pub.playtest).toBeNull();
    expect(t.m.checkpoint()).not.toHaveProperty('playtest');
    expect(JSON.stringify(t.saved)).not.toContain('playtest');
    for (const command of [{ type: 'startPlaytest' }, { type: 'playtestFormat', format: 'team' }]) expect(t.m.hostCommand({ commandId: command.type, command }, t.m.clock)).toEqual({ ok: false, error: 'wrong_phase' });
    for (const command of [{ type: 'takeSeat', seat: 1 }, { type: 'playAgain', round: 1 }]) expect(t.try('p1', command)).toMatchObject({ ok: false });
    const fresh = new MatchEngine({ roomCode: 'TEST', seed: 1, games: [quiz()] });
    fresh.setHostConnected(true, 1);
    expect(fresh.addPlayer('Bot 1', 1, 'x', 2)).toMatchObject({ ok: true });
    expect(fresh.hostCommand({ commandId: 'a', command: { type: 'startPlaytest' } }, 1)).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('a save of a playtest is one, with the same seats and choices', () => {
    const t = lobby({ bots: 2 }, [4, 2]);
    const back = new MatchEngine({ roomCode: 'TEST', seed: 9, state: reload(t.m.checkpoint()), games: [quiz()] });
    expect(back.publicState().playtest).toEqual(t.pub.playtest);
  });
});
