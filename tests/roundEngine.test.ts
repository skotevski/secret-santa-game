import { describe, expect, it } from 'vitest';
import { FORMAT_SIZES } from '../src/minigame-kit/checks';
import type { Format } from '../src/minigame-kit/contract';
import { gameStream, planGames } from '../src/engine/foundation/games';
import { evidenceOf } from '../src/engine/foundation/odds';
import { MatchEngine } from '../src/engine/match';
import { choiceStream, chooseGames } from '../src/engine/minigames';
import { MATCH_RULES, teamSizes } from '../src/shared/match';
import { asGame, broken, gates, quiz, quizRules, reload, Round, silently, stepAny, type Quiz } from './roundGames';
import { ROSTERS, Table } from './table';

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
const EVERY: Format[] = ['individual', 'team', 'alliance', 'asymmetric'];
/** Four players in two pairs, at the next minigame of this kind. */
const next = (game = quiz(['individual']), players = 4, options = {}) => Round.next(Table.open(players, { games: [game], rounds: 10, ...options }));
const live = (game = quiz(['individual']), players = 4, options = {}) => Round.live(Table.open(players, { games: [game], rounds: 10, ...options }));
const coins = (r: Round) => r.t.pub.teams.map((t) => t.coins);
const attendance = (r: Round) => Object.fromEntries(r.t.play.seats.map((id, i) => [id, r.t.play.attendance[i].games]));

describe('choosing the games', () => {
  const some = (...ids: string[]) => ids.map((id) => ({ id, formats: [...EVERY, 'onePerTeam'] as Format[] }));
  const choose = (games: Parameters<typeof chooseGames>[2], { players = 4, trio = false, seed = 1, rounds = 20 } = {}) => {
    const sizes = teamSizes(players, trio);
    const slots = planGames(rounds, gameStream({}, seed, sizes.map((n) => Array(n).fill(0)), 0));
    return { slots, picks: chooseGames(slots, sizes, games, choiceStream({ seed, streams: {} })) };
  };

  it.each(ROSTERS)('only takes games that fit %i players (trio: %s)', (players, trio) => {
    const teams = teamSizes(players, trio).length;
    const games = [...some('any'), { id: 'big', formats: EVERY, players: [8, 10] as [number, number] }, { id: 'three', formats: ['onePerTeam'] as Format[], players: [3, 3] as [number, number] }];
    const seen = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const { slots, picks } = choose(games, { players, trio, seed });
      expect(slots.at(-1)!.everyone).toBe(true);
      expect(slots.filter((s) => s.everyone)).toHaveLength(12);
      picks.forEach((pick, i) => {
        seen.add(pick!.game);
        const people = slots[i].everyone ? players : teams;
        expect(pick!.format === 'onePerTeam').toBe(!slots[i].everyone);
        const [min, max] = FORMAT_SIZES[pick!.format];
        expect(people >= min && people <= max).toBe(true);
      });
    }
    expect([...seen].sort()).toEqual(['any', ...(players >= 8 ? ['big'] : []), ...(teams === 3 ? ['three'] : [])].sort());
  });

  it('plays every game once before any comes back, and then the one from longest ago', () => {
    for (let seed = 0; seed < 30; seed++) {
      const { picks } = choose(some('a', 'b', 'c', 'd', 'e'), { seed });
      const ids = picks.map((p) => p!.game);
      expect(new Set(ids.slice(0, 5)).size).toBe(5);
      for (let i = 5; i < ids.length; i++) expect(ids[i]).toBe(ids[i - 5]);
    }
  });

  it('doesn’t depend on the order in which the games were found, and does on the seed', () => {
    const games = some('b-game', 'a-game', 'c-game', 'a2-game');
    const lists = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const { picks } = choose(games, { seed });
      expect(choose([...games].reverse(), { seed }).picks).toEqual(picks);
      lists.add(JSON.stringify(picks));
    }
    expect(lists.size).toBeGreaterThan(25);
  });

  it('makes up exactly the rounds that nothing fits, and all of them without games', () => {
    const { slots, picks } = choose([{ id: 'only', formats: ['individual'] }]);
    expect(picks.map((p) => p === null)).toEqual(slots.map((s) => !s.everyone));
    expect(choose([]).picks).toEqual(slots.map(() => null));
  });

  it('is part of the saved match before anybody hears of it, and never shifts dice, stars or shops', () => {
    const [without, withGames] = [[], [quiz()]].map((games) => Table.open(6, { games, rounds: 10, seed: 9 }));
    expect(withGames.play.picks.every((p) => p?.game === 'quiz')).toBe(true);
    for (const t of [without, withGames]) while (t.pub.phase !== 'contest' && t.pub.phase !== 'scheduledGame') t.step();
    const board = (t: Table) => {
      const { picks: _, minigame: __, records: ___, game: ____, results: _____, attendance: ______, ledger, ...play } = t.play;
      return { play, coins: ledger.entries.filter((e) => e.reason !== 'game'), streams: Object.fromEntries(Object.entries(t.m.checkpoint().streams).filter(([name]) => !/^(scheduled|minigame)/.test(name))) };
    };
    expect(board(withGames)).toEqual(board(without));
    expect(JSON.stringify([withGames.pub, withGames.me('p1'), withGames.m.tvMinigame()])).not.toContain('"picks"');
  });

  it('keeps today’s made-up results where no game fits, and says so', () => {
    const t = Table.open(4, { games: [quiz(['individual'])], rounds: 10 });
    const kinds = new Set<string>();
    while (t.pub.phase !== 'finished') {
      if (t.pub.phase === 'scheduledGame') {
        const { everyone, simulated, game } = t.pub.game!;
        expect(simulated).toBe(!everyone);
        expect(game).toBe(everyone ? 'quiz' : null);
        kinds.add(`${simulated}`);
      }
      stepAny(t);
    }
    expect(kinds.size).toBe(2);
    expect(t.play.records.map((r) => r.simulated)).toEqual(t.play.games.map((g) => !g.everyone));
  });
});

describe('whole matches', () => {
  it.each(ROSTERS)('%i players (trio: %s) play every format through to the end', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 12, games: [quiz(), gates({ formats: ['individual'], status: 'ready' })].slice(0, 1), seed: players });
    const formats = new Set<Format>();
    const played: Record<string, number> = {};
    let paid = 0;
    while (t.pub.phase !== 'finished') {
      if (t.pub.phase === 'contest') {
        const { sides, format } = t.pub.minigame!;
        formats.add(format);
        const teamOf = (id: string) => t.pub.players.find((p) => p.id === id)!.team;
        const everyone = t.pub.players.map((p) => p.id).sort();
        if (format === 'onePerTeam') expect(sides.map((side) => side.map(teamOf))).toEqual(t.pub.teams.map((_, i) => [i]));
        else expect(sides.flat().sort()).toEqual(everyone);
        if (format === 'team') expect(sides.map((side) => [...side].sort())).toEqual(t.pub.teams.map((x) => [...x.members].sort()));
        if (format === 'alliance') expect(Math.abs(sides[0].length - sides[1].length)).toBeLessThanOrEqual(1);
        if (format === 'asymmetric') expect(sides[0]).toHaveLength(1);
        for (const id of sides.flat()) played[id] = (played[id] ?? 0) + 1;
      } else if (t.pub.phase === 'scheduledGame') {
        const { teams, coins: prize, finale, round } = t.pub.game!;
        expect([prize, finale]).toEqual(round === 12 ? [6, true] : [4, false]);
        paid += teams.length * prize;
      }
      stepAny(t);
    }
    expect(t.play.records.map((r) => r.id)).toEqual(Array.from({ length: 12 }, (_, i) => `scheduled/${i + 1}`));
    expect(Object.fromEntries(t.play.seats.map((id, i) => [id, t.play.attendance[i].games]))).toEqual(played);
    expect(t.play.ledger.entries.filter((e) => e.reason === 'game').reduce((sum, e) => sum + e.amount, 0)).toBe(paid);
    expect(formats.has('onePerTeam')).toBe(true);
    expect(formats.size).toBeGreaterThan(2);
    expect(Object.keys(t.m.checkpoint().streams).filter((name) => name.startsWith('minigame/'))).toHaveLength(12);
  });

  it('picks somebody who has missed two games in a row before anyone who hasn’t', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = Table.open(7, { trio: true, games: [quiz()], rounds: 20, seed });
      let checked = 0;
      while (t.pub.phase !== 'finished') {
        if (t.pub.phase === 'contest' && t.pub.minigame!.format === 'onePerTeam') {
          const { round } = t.pub.minigame!;
          const last = (id: string) => t.play.attendance[t.play.seats.indexOf(id)].last;
          t.pub.teams.forEach(({ members }, i) => {
            const [picked] = t.pub.minigame!.sides[i];
            const oldest = Math.min(...members.map(last));
            if (round - oldest <= 2) return;
            checked++;
            expect(last(picked)).toBe(oldest);
          });
        }
        stepAny(t);
      }
      if (checked) return;
    }
    throw new Error('nobody ever waited that long');
  });
});

describe('getting ready', () => {
  it('waits for everyone without a time limit, and counts down once', () => {
    const r = next();
    expect(r.mg).toMatchObject({ stage: 'brief', attempt: 1, ready: [], out: [], game: { id: 'quiz', title: 'The quiz' } });
    expect(r.t.pub.waitingFor).toEqual(r.players);
    for (const p of r.players) expect(r.t.me(p).actions).toEqual(['minigameReady']);
    r.t.m.tick(r.t.m.clock + 3_600_000);
    expect(r.mg.stage).toBe('brief');
    r.ready(...r.players.slice(1));
    r.ready(r.players[1]);
    expect(r.t.pub).toMatchObject({ endsAt: null, waitingFor: [r.players[0]] });
    r.ready(r.players[0]);
    expect(r.mg.stage).toBe('countdown');
    expect(r.t.pub.endsAt).toBe(r.t.m.clock + 3_000);
    r.t.m.tick(r.t.pub.endsAt! - 1);
    expect(r.mg.stage).toBe('countdown');
    const goAt = r.t.pub.endsAt!;
    r.t.m.tick(goAt + 40);
    // GO is when it was announced, not when the clock looked.
    expect(r.mg).toMatchObject({ stage: 'live', zeroAt: goAt });
  });

  it('refuses people who watch and a press for another attempt', () => {
    const r = next(quiz(['onePerTeam']), 5);
    const watcher = r.t.pub.players.map((p) => p.id).find((id) => !r.players.includes(id))!;
    expect(r.t.me(watcher)).toMatchObject({ actions: [], minigame: { playing: false } });
    expect(r.t.try(watcher, { type: 'minigameReady', ...r.id })).toEqual(no('not_playing'));
    expect(r.t.try(r.players[0], { type: 'minigameReady', ...r.id, attempt: 2 })).toEqual(no('stale'));
    expect(r.t.try(r.players[0], { type: 'minigameReady', ...r.id, round: r.id.round + 1 })).toEqual(no('stale'));
  });

  it('goes on without somebody who isn’t ready: no score, and it doesn’t count as played', () => {
    const r = next();
    const [a, b, c, d] = r.players;
    const before = attendance(r);
    r.ready(a, b, c);
    // Only covers who is named, and nobody who is ready and here.
    expect(r.host({ type: 'minigameWithout', playerIds: [a] })).toEqual(no('player_is_back'));
    expect(r.host({ type: 'minigameWithout', playerIds: [d] })).toEqual(ok);
    expect(r.mg).toMatchObject({ stage: 'countdown', out: [d] });
    r.go();
    expect(r.t.me(d).minigame).toMatchObject({ playing: false, view: { done: 0 } });
    expect(r.move(d, { points: 9 }, 3_500)).toEqual({ ...no('not_playing'), n: 1 });
    // Dropping out or coming back changes nothing any more.
    for (const here of [false, true]) r.t.m.setPlayerConnected(d, here, r.t.m.clock);
    r.answer({ a: 0, [a]: 2 });
    r.pay();
    expect(r.t.pub.game).toMatchObject({ players: [a, b, c], winners: [a], outcome: { scores: { [a]: 2, [b]: 0, [c]: 0, [d]: null } } });
    expect(attendance(r)).toEqual({ ...before, [a]: before[a] + 1, [b]: before[b] + 1, [c]: before[c] + 1 });
    // The odds hear of the three who played.
    expect(r.t.play.results.at(-1)).toMatchObject({ sides: [[a], [b], [c]], won: [0] });
  });

  it('can be left out in the countdown as well, and get ready after all before it', () => {
    const r = next();
    const [a, b, c, d] = r.players;
    expect(r.host({ type: 'minigameWithout', playerIds: [c, d] })).toEqual(ok);
    r.ready(d, a);
    expect(r.mg.out).toEqual([c]);
    r.t.m.setPlayerConnected(a, false, r.t.m.clock);
    r.ready(b);
    expect(r.mg.stage).toBe('countdown');
    expect(r.t.pub).toMatchObject({ endsAt: null, waitingFor: [a], recovery: [{ playerId: a, what: 'minigame' }] });
    expect(r.host({ type: 'minigameWithout', playerIds: [a] })).toEqual(ok);
    expect(r.mg.out).toEqual([c, a]);
    r.go();
    r.answer({ [b]: 1 });
    r.pay();
    expect(r.t.pub.game).toMatchObject({ players: [b, d], winners: [b] });
  });

  it('comes to no winner by itself if nobody is left', () => {
    const r = next();
    expect(r.host({ type: 'minigameWithout', playerIds: r.players })).toEqual(ok);
    r.go();
    r.to(1);
    r.pay();
    expect(r.t.pub.game).toMatchObject({ ended: 'none', players: [], teams: [] });
    expect(Object.values(attendance(r)).reduce((a, b) => a + b, 0)).toBe(r.t.play.records.filter((x) => x.simulated).length * 2);
  });
});

describe('when somebody drops out', () => {
  it('stops at once for a player, counts down again, and goes on from the same moment', () => {
    const r = live();
    const [a, b] = r.players;
    r.to(2_500);
    const { secret } = r.secret.state as Quiz;
    expect(r.t.m.tvMinigame()!.view).toEqual({ shown: secret, done: [] });
    r.t.m.setPlayerConnected(b, false, r.server(2_600));
    r.t.m.tick(r.server(2_601));
    expect(r.mg).toMatchObject({ stage: 'countdown', clock: 2_600, stretch: 2 });
    expect(r.t.pub).toMatchObject({ endsAt: null, paused: false, waitingFor: [b] });
    // Covered on the server, not only on the screen.
    expect(r.t.m.tvMinigame()!.view).toBeNull();
    expect(r.t.me(a).minigame!.view).toBeNull();
    r.t.m.tick(r.t.m.clock + 600_000);
    expect(r.mg.clock).toBe(2_600);
    r.t.m.setPlayerConnected(b, true, r.t.m.clock);
    expect(r.t.pub.endsAt).toBe(r.t.m.clock + 3_000);
    r.go();
    r.t.m.tick(r.server(2_700));
    expect(r.t.m.tvMinigame()!.view).toEqual({ shown: secret, done: [] });
    r.to(3_001);
    expect(r.t.m.tvMinigame()!.view).toEqual({ shown: null, done: [] });
  });

  it('stops the countdown too, and begins it anew', () => {
    const r = next();
    r.ready();
    r.t.m.tick(r.t.m.clock + 2_000);
    r.t.m.setPlayerConnected(r.players[0], false, r.t.m.clock);
    expect(r.t.pub.endsAt).toBeNull();
    r.t.m.setPlayerConnected(r.players[0], true, r.t.m.clock + 50);
    expect(r.t.pub.endsAt).toBe(r.t.m.clock + 3_000);
  });

  it('changes nothing for somebody who watches', () => {
    const [quietRound, busy] = [false, true].map((drops) => {
      const r = live(quiz(['onePerTeam']), 5);
      const watcher = r.t.pub.players.map((p) => p.id).find((id) => !r.players.includes(id))!;
      r.to(2_000);
      for (const here of drops ? [false, true, false, true] : []) {
        r.t.m.setPlayerConnected(watcher, here, r.t.m.clock + 30);
        r.to(r.t.m.clock - r.mg.zeroAt! + 50);
        expect(r.mg.stage).toBe('live');
      }
      r.answer({ [r.players[1]]: 3 });
      return { ...r.secret };
    });
    expect(busy).toEqual(quietRound);
  });

  it('keeps what they had once the host goes on, and lets them play on when they are back (Q401 A)', () => {
    const r = live(gates({ formats: ['individual'] }));
    const [cy, ben] = r.players;
    const { gates: at } = r.secret.state as { gates: number[] };
    const pass = (p: string, gate: number) => expect(r.move(p, { x: at[gate] }, 2_000 * (gate + 1) - 10 - 5 * r.players.indexOf(p))).toMatchObject({ ok: true });
    const passed = () => (r.secret.state as { runs: Record<string, { passed: boolean[] }> }).runs[cy].passed;
    pass(ben, 0); pass(cy, 0);
    pass(ben, 1); pass(cy, 1);
    r.to(5_500);
    expect(passed()).toEqual([true, true]);
    r.t.m.setPlayerConnected(cy, false, r.server(5_600));
    r.t.m.tick(r.server(5_601));
    expect(r.host({ type: 'minigameWithout', playerIds: [ben] })).toEqual(no('player_is_back'));
    expect(r.host({ type: 'minigameWithout', playerIds: [cy] })).toEqual(ok);
    expect(r.mg.without).toEqual([cy]);
    r.go();
    pass(ben, 2); pass(ben, 3);
    r.to(9_100);
    expect(passed()).toEqual([true, true, false, false]);
    // Back: no countdown for the others, and nothing filled in.
    r.t.m.setPlayerConnected(cy, true, r.server(9_200));
    r.t.m.tick(r.server(9_201));
    expect(r.mg).toMatchObject({ stage: 'live', without: [] });
    pass(ben, 4); pass(cy, 4);
    r.to(11_100);
    expect(passed()).toEqual([true, true, false, false, true]);
    // Dropping out again is a new matter for the host.
    r.t.m.setPlayerConnected(cy, false, r.server(11_200));
    r.t.m.tick(r.server(11_201));
    expect(r.t.pub.waitingFor).toEqual([cy]);
    expect(r.host({ type: 'minigameWithout', playerIds: [cy] })).toEqual(ok);
    r.go();
    const before = attendance(r);
    r.to(18_000);
    r.pay();
    expect(r.t.pub.game!.outcome!.scores).toMatchObject({ [cy]: 3, [ben]: 5 });
    expect(attendance(r)[cy]).toBe(before[cy] + 1);
  });

  it('keeps an answer that was already sent, and can still win with it', () => {
    const r = live();
    const [a, b, c, d] = r.players;
    r.move(a, { points: 7 }, 1_000);
    r.t.m.setPlayerConnected(a, false, r.server(1_100));
    r.t.m.tick(r.server(1_101));
    r.host({ type: 'minigameWithout', playerIds: [a] });
    r.go();
    for (const [i, p] of [b, c, d].entries()) r.move(p, { points: 1 }, 2_000 + i);
    r.pay();
    expect(r.t.pub.game).toMatchObject({ winners: [a], players: [a, b, c, d] });
  });

  it('ends at once if everyone else was already done', () => {
    const r = live();
    const [a, ...rest] = r.players;
    rest.forEach((p, i) => r.move(p, { points: 1 }, 1_000 + i));
    r.t.m.setPlayerConnected(a, false, r.server(1_100));
    r.t.m.tick(r.server(1_101));
    expect(r.host({ type: 'minigameWithout', playerIds: [a] })).toEqual(ok);
    expect(r.mg.stage).toBe('locked');
    expect(r.t.pub.endsAt).toBe(r.t.m.clock + 5_000);
    r.pay();
    expect(r.t.pub.game!.outcome!.scores[a]).toBeNull();
    // Was in at GO, so it counts as played.
    expect(r.t.pub.game!.players).toContain(a);
  });

  it('stops for the host and the TV as well', () => {
    const r = live();
    r.to(1_000);
    r.t.m.setHostConnected(false, r.server(1_050));
    r.t.m.tick(r.server(1_051));
    expect(r.t.pub).toMatchObject({ paused: true, pauseReason: 'hostDisconnected', endsAt: null });
    expect(r.mg).toMatchObject({ stage: 'countdown', clock: 1_050 });
    r.t.m.setHostConnected(true, r.t.m.clock + 5_000);
    expect(r.t.pub.endsAt).toBe(r.t.m.clock + 3_000);
  });
});

describe('restarting', () => {
  it.each(['same', 'fresh'] as const)('begins again with %s content, the same players and the same prize', (restart) => {
    const r = live(quiz(['individual'], { restart }));
    const [a, b] = r.players;
    const first = (r.secret.state as Quiz).secret;
    const { sides } = r.mg;
    r.move(a, { points: 50 }, 1_000);
    const old = { ...r.id, stretch: 1, n: 2, at: 1_100, data: { points: 1 } };
    let result: unknown;
    r.t.m.hostCommand({ commandId: 'again', command: { type: 'restartMinigame', ...r.id } }, r.server(1_200), (x) => (result = x));
    r.t.m.tick(r.server(1_201));
    expect(result).toEqual(ok);
    expect(r.mg).toMatchObject({ stage: 'brief', attempt: 2, stretch: 1, ready: [], sides, game: { id: 'quiz' } });
    // The old attempt is over for everyone: its moves, its presses and the host's own second press.
    let late: unknown;
    r.t.m.receive(b, old, r.t.m.clock, (x) => (late = x));
    expect(late).toEqual({ ...no('stale'), n: 2 });
    expect(r.t.m.hostCommand({ commandId: 'more', command: { type: 'restartMinigame', round: old.round, attempt: 1 } }, r.t.m.clock)).toEqual(no('stale'));
    expect(r.t.m.hostCommand({ commandId: 'again', command: { type: 'restartMinigame', round: old.round, attempt: 1 } }, r.t.m.clock)).toEqual({ ok: true, duplicate: true });
    r.ready();
    r.go();
    const second = (r.secret.state as Quiz).secret;
    expect(second === first).toBe(restart === 'same');
    expect((r.secret.state as Quiz).points).toEqual({});
    r.answer({ [b]: 3 });
    const wallet = coins(r);
    r.pay();
    expect(r.t.pub.game).toMatchObject({ winners: [b], coins: 4 });
    expect(coins(r).reduce((x, y) => x + y)).toBe(wallet.reduce((x, y) => x + y) + 4);

    // The saved inputs alone give the same match, with the same content in both attempts.
    const start = Table.open(4, { games: r.t.games, rounds: 10 }).m.checkpoint();
    const from = r.t.saved.findIndex((s) => JSON.stringify(s.after) === JSON.stringify(start));
    const again = new MatchEngine({ roomCode: 'TEST', seed: 1, state: reload(start), games: r.t.games });
    for (const { input } of r.t.saved.slice(from + 1)) expect(again.apply(reload(input))).toEqual(ok);
    expect(again.checkpoint()).toEqual(r.t.m.checkpoint());
  });

  it('isn’t possible before it began or once the result is decided', () => {
    const r = next();
    expect(r.host({ type: 'restartMinigame' })).toEqual(no('wrong_phase'));
    r.ready();
    r.go();
    r.answer({ [r.players[0]]: 1 });
    expect(r.host({ type: 'restartMinigame' })).toEqual(no('locked'));
    r.pay();
    expect(r.t.m.hostCommand({ commandId: 'x', command: { type: 'restartMinigame', round: r.t.pub.round, attempt: 1 } }, r.t.m.clock)).toEqual(no('already_settled'));
  });

  it('never happens by itself after a crash, whenever that is', () => {
    const r = live();
    const [a] = r.players;
    r.move(a, { points: 7 }, 2_500);
    const { state } = r.secret;
    const back = new Round(r.t.restarted());
    expect(back.mg).toMatchObject({ stage: 'countdown', attempt: 1, stretch: 2 });
    expect(back.secret.state).toEqual(state);
    back.go();
    expect(back.t.m.checkpoint().streams).toEqual(r.t.m.checkpoint().streams);
    expect(back.move(a, { points: 1 }, 2_600)).toEqual({ ...no('already_sent'), n: 1, saved: true });
  });
});

describe('when the game itself breaks', () => {
  const crash = () => { throw new Error('the answer is 4711'); };
  const cases: [string, Parameters<typeof broken>[0], string][] = [
    ['setup throws', { setup: crash }, 'setup'],
    ['setup gives nothing', { setup: () => null }, 'setup'],
    ['a move breaks it', { input: crash }, 'input'],
    ['a move leaves something that can’t be saved', { input: (s: Quiz) => ({ ...s, when: new Date() }) }, 'input'],
    ['a refusal isn’t a code', { input: () => ({ refused: 'The answer is 4711!' }) }, 'input'],
    ['something due breaks it', { advance: crash }, 'advance'],
    ['time doesn’t go on', { advance: (s: Quiz) => s }, 'nextAt'],
    ['the next time is nonsense', { nextAt: () => NaN }, 'nextAt'],
    ['it can’t say whether it is over', { finished: crash }, 'finished'],
    ['the outcome breaks', { outcome: crash }, 'outcome'],
    ['nobody is named as the winner', { outcome: (s: Quiz) => ({ ...quizRules.outcome(s), winners: [] }) }, 'outcome'],
    ['a side wins that isn’t there', { outcome: (s: Quiz) => ({ ...quizRules.outcome(s), winners: [9] }) }, 'outcome'],
    ['a score is missing', { outcome: (s: Quiz) => ({ ...quizRules.outcome(s), scores: {} }) }, 'outcome'],
    ['the TV’s view breaks', { tvView: crash }, 'view'],
    ['a phone’s view breaks', { phoneView: crash }, 'view'],
  ];
  /** Ready, GO, everyone answers, and whatever else is needed to run into it. */
  function runInto(r: Round) {
    r.ready();
    r.t.m.tick(r.t.pub.endsAt!);
    for (const [i, p] of r.players.entries()) {
      if (r.mg.stage !== 'live') return;
      r.t.m.tvMinigame();
      r.t.m.privateState(p);
      r.move(p, { points: 1 }, 3_500 + i);
    }
  }
  it.each(cases)('%s: the attempt is over, the match is safe, and the host decides', (_, change, where) => {
    silently(() => {
      const r = next(broken(change, { formats: ['individual'] }));
      const before = { coins: coins(r), attendance: attendance(r), results: r.t.play.results };
      runInto(r);
      expect(r.mg).toMatchObject({ stage: 'broken', failures: 1, mayVoid: false });
      expect(r.secret.failures).toEqual([{ attempt: 1, where }]);
      expect({ coins: coins(r), attendance: attendance(r), results: r.t.play.results }).toEqual(before);
      // It waits like this for as long as it takes, also after a restart of the server.
      r.t.m.tick(r.t.m.clock + 600_000);
      const back = new Round(r.t.restarted());
      expect(back.mg).toMatchObject({ stage: 'broken', failures: 1 });
      expect(back.host({ type: 'voidMinigame' })).toEqual(no('wrong_phase'));
      expect(back.host({ type: 'restartMinigame' })).toEqual(ok);
      runInto(back);
      expect(back.mg).toMatchObject({ stage: 'broken', attempt: 2, failures: 2, mayVoid: true });
      const { round } = back.mg;
      expect(back.host({ type: 'voidMinigame' })).toEqual(ok);
      expect(back.t.pub).toMatchObject({ phase: 'scheduledGame', minigame: null, game: { ended: 'void', teams: [], coins: 0, players: [], outcome: null } });
      expect(back.t.play.records.at(-1)).toEqual({ id: `scheduled/${round}`, round, ended: 'void', simulated: false });
      expect({ coins: coins(back), attendance: attendance(back), results: back.t.play.results }).toEqual(before);
      expect(back.t.m.hostCommand({ commandId: 'v', command: { type: 'voidMinigame', round, attempt: 2 } }, back.t.m.clock)).toEqual(no('already_settled'));
      const after = back.t.restarted();
      expect(after.play.records).toEqual(back.t.play.records);
      // What was saved replays without running the broken rules again.
      const replayed = new MatchEngine({ roomCode: 'TEST', seed: 1, state: reload(r.t.m.checkpoint()), games: r.t.games });
      for (const { input } of back.t.saved) expect(replayed.apply(reload(input))).toEqual(ok);
      expect(replayed.checkpoint().play!.records).toEqual(back.t.play.records);
      back.t.step();
      expect(back.t.pub.round).toBe(round + 1);
    });
  });

  it('says where on the laptop, and never prints or saves what could be an answer', () => {
    const lines: string[] = [];
    const real = console.error;
    console.error = (...args) => void lines.push(args.join(' '));
    try {
      const r = next(broken({ advance: crash }, { formats: ['individual'] }));
      runInto(r);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('The minigame "broken" broke in advance (round');
      expect(lines.join() + JSON.stringify([r.t.saved, r.t.pub])).not.toContain('4711');
    } finally {
      console.error = real;
    }
  });

  it('counts nothing else as a failure', () => {
    silently(() => {
      const r = live(quiz(['individual']));
      const [a, b] = r.players;
      r.move(a, 'nonsense', 1_000);
      r.move(a, { points: 1 }, 1_100, { n: 9 });
      r.t.m.setPlayerConnected(b, false, r.server(1_200));
      r.t.m.tick(r.server(1_201));
      r.t.m.setPlayerConnected(b, true, r.t.m.clock);
      const save = r.t.m.onSave;
      r.t.m.onSave = () => { throw new Error('disk full'); };
      r.t.m.tick(r.t.pub.endsAt!);
      r.t.m.onSave = save;
      r.go();
      expect(r.host({ type: 'restartMinigame' })).toMatchObject({ queued: true });
      r.t.m.tick(r.t.m.clock + 1);
      r.ready();
      r.go();
      r.answer();
      expect(r.secret.failures).toEqual([]);
    });
  });

  it('may be voided after two failures with a good attempt between them, and not while it runs', () => {
    silently(() => {
      let bad = true;
      const r = next(broken({ setup: (from) => (bad ? crash() : quizRules.setup(from)) }, { formats: ['individual'] }));
      const again = () => expect(r.host({ type: 'restartMinigame' })).toMatchObject({ ok: true });
      runInto(r);
      again();
      bad = false;
      r.ready();
      r.go();
      expect(r.host({ type: 'voidMinigame' })).toMatchObject({ queued: true });
      again();
      r.t.m.tick(r.t.m.clock + 1);
      expect(r.mg).toMatchObject({ stage: 'brief', attempt: 3, failures: 1, mayVoid: false });
      bad = true;
      runInto(r);
      expect(r.mg.mayVoid).toBe(true);
    });
  });

  it('keeps a decided result even if a view breaks during the reveal', () => {
    silently(() => {
      let bad = false;
      const r = live(broken({ tvView: () => (bad ? crash() : null) }, { formats: ['individual'] }));
      r.answer({ [r.players[0]]: 2 });
      bad = true;
      expect(r.t.m.tvMinigame()).toBeNull();
      r.t.m.tick(r.t.m.clock + 100);
      expect(r.mg.stage).toBe('locked');
      r.pay();
      expect(r.t.pub.game!.ended).toBe('won');
    });
  });
});

describe('the prize', () => {
  /** The seats of four players: Red has a and c, Blue b and d. */
  function decided(points: (red: string[], blue: string[]) => Record<string, number>, format: Format = 'individual', rounds = 10) {
    const r = live(quiz([format]), 4, { rounds });
    const [red, blue] = r.t.pub.teams.map((t) => t.members);
    const before = { coins: coins(r), attendance: attendance(r), results: r.t.play.results.length };
    r.answer(points(red, blue));
    return { r, red, blue, before };
  }
  const gained = ({ r, before }: ReturnType<typeof decided>) => coins(r).map((c, i) => c - before.coins[i]);

  it('is 4 for each of two teams that tie, and 6 each in the finale', () => {
    for (const [rounds, prize] of [[10, 4], [1, 6]]) {
      const d = decided(([a], [b]) => ({ [a]: 3, [b]: 3 }), 'individual', rounds);
      d.r.pay();
      expect(gained(d)).toEqual([prize, prize]);
      expect(d.r.t.pub.game).toMatchObject({ finale: rounds === 1, ended: 'won', teams: [0, 1], coins: prize });
      d.r.t.step();
      expect(d.r.t.pub.phase).toBe(rounds === 1 ? 'finished' : 'awaitRoll');
    }
  });

  it('is paid once to a team with two winners, and both keep their part for the odds', () => {
    const d = decided(([a, c]) => ({ [a]: 3, [c]: 3 }));
    d.r.pay();
    expect(gained(d)).toEqual([4, 0]);
    const { results } = d.r.t.play;
    expect(results.at(-1)!.won.map((i) => results.at(-1)!.sides[i][0]).sort()).toEqual([...d.red].sort());
    const scores = Object.fromEntries(evidenceOf([], results.slice(-1)).map((e) => [e.players[0], e.score]));
    expect(scores).toEqual({ [d.red[0]]: 0.25, [d.red[1]]: 0.25, [d.blue[0]]: -0.25, [d.blue[1]]: -0.25 });
  });

  it('goes to nobody without a winner. It counts as played, also for someone who left, and not for the odds (Q400 A)', () => {
    const r = live();
    const before = { coins: coins(r), attendance: attendance(r), results: r.t.play.results };
    const [a] = r.players;
    r.t.m.setPlayerConnected(a, false, r.server(500));
    r.t.m.tick(r.server(501));
    r.host({ type: 'minigameWithout', playerIds: [a] });
    r.go();
    r.answer();
    r.pay();
    expect(coins(r)).toEqual(before.coins);
    expect(attendance(r)).toEqual(Object.fromEntries(Object.entries(before.attendance).map(([p, n]) => [p, n + 1])));
    expect(r.t.play.results).toEqual(before.results);
    expect(r.t.pub.game).toMatchObject({ ended: 'none', winners: [], teams: [], coins: 0 });
    expect(r.t.play.records.at(-1)).toMatchObject({ ended: 'none' });
    expect(r.t.m.hostCommand({ commandId: 'x', command: { type: 'skipReveal', ...{ round: r.t.pub.round, attempt: 1 } } }, r.t.m.clock)).toEqual(no('already_settled'));
    r.t.m.tick(r.t.pub.endsAt!);
    expect(r.t.pub.phase).toBe('awaitRoll');
  });

  it('says nothing about it before the reveal is over', () => {
    const d = decided(([a]) => ({ [a]: 3 }));
    const { r, before } = d;
    expect(gained(d)).toEqual([0, 0]);
    expect(attendance(r)).toEqual(before.attendance);
    expect(r.t.play.results).toHaveLength(before.results);
    expect(r.t.play.records.some((x) => x.round === r.mg.round)).toBe(false);
    // Only the TV has the result. No phone could show it early.
    expect(r.t.m.tvMinigame()!.result).toMatchObject({ winners: [r.players.indexOf(d.red[0])] });
    const others = JSON.stringify([r.t.pub, ...r.players.map((p) => r.t.me(p))]);
    for (const word of ['"winners"', '"scores"', '"details"', `${(r.secret.state as Quiz).secret}`]) expect(others).not.toContain(word);
    expect(r.t.pub.log.join()).not.toMatch(new RegExp(`Round ${r.mg.round} game`));
    r.pay();
    expect(r.t.pub.game!.outcome).toMatchObject({ details: { points: { [d.red[0]]: 3 } } });
  });

  it('is paid once, whatever happens around it', () => {
    const d = decided(([a]) => ({ [a]: 3 }));
    const { r } = d;
    const { round, attempt } = r.mg;
    const skip = { commandId: 'skip', command: { type: 'skipReveal', round, attempt } };
    // A crash just before: the result is safe, the match waits for the host, and the reveal goes on.
    const back = new Round(r.t.restarted());
    expect(back.mg.stage).toBe('locked');
    expect(back.t.m.tvMinigame()!.result).toEqual(r.t.m.tvMinigame()!.result);
    for (const { t } of [r, back]) {
      expect(t.m.playerCommand('p1', { commandId: 'p', command: skip.command }, t.m.clock)).toEqual(no('unknown_command'));
      expect(t.m.hostCommand(skip, t.m.clock)).toEqual(ok);
      const paid = t.pub.teams.map((x) => x.coins);
      expect(paid).toEqual([d.before.coins[0] + 4, d.before.coins[1]]);
      // Its confirmation got lost, somebody else presses too, and then the server crashes.
      expect(t.m.hostCommand(skip, t.m.clock)).toEqual({ ok: true, duplicate: true });
      expect(t.m.hostCommand({ ...skip, commandId: 'other' }, t.m.clock)).toEqual(no('already_settled'));
      const after = t.restarted();
      expect(after.pub).toMatchObject({ phase: 'scheduledGame', game: { teams: [0], coins: 4 } });
      expect(after.pub.teams.map((x) => x.coins)).toEqual(paid);
      expect(after.m.hostCommand({ ...skip, commandId: 'third' }, after.m.clock)).toEqual(no('already_settled'));
      let late: unknown;
      after.m.receive('p1', { round, attempt, stretch: 1, n: 1, at: 1, data: null }, after.m.clock, (x) => (late = x));
      expect(late).toEqual({ ...no('already_settled'), n: 1 });
      expect(after.play.ledger.entries.filter((e) => e.id.startsWith(`scheduled/${round}/`))).toHaveLength(1);
    }
  });

  it('changes nothing if it can’t be saved, and is paid once when it can', () => {
    silently(() => {
      const d = decided(([a]) => ({ [a]: 3 }));
      const { m } = d.r.t;
      const save = m.onSave;
      m.onSave = () => { throw new Error('disk full'); };
      const before = m.checkpoint();
      m.tick(d.r.t.pub.endsAt!);
      expect(m.checkpoint()).toEqual(before);
      m.onSave = save;
      m.tick(m.clock + 100);
      expect(gained(d)).toEqual([4, 0]);
      expect(d.r.t.pub.phase).toBe('scheduledGame');
    });
  });

  it('stays up for 12 seconds or until the host goes on, also with a pause in the reveal', () => {
    const { r } = decided(([a]) => ({ [a]: 3 }));
    const left = r.t.pub.endsAt! - r.t.m.clock;
    r.host({ type: 'pause' });
    r.t.m.tick(r.t.m.clock + 60_000);
    expect(r.mg.stage).toBe('locked');
    expect(r.host({ type: 'skipReveal' })).toEqual(no('paused'));
    r.host({ type: 'resume' });
    expect(r.t.pub.endsAt! - r.t.m.clock).toBe(left);
    r.pay();
    expect(r.t.pub.endsAt).toBe(r.t.m.clock + MATCH_RULES.gameResultMs);
    r.t.step();
    expect(r.t.pub.phase).toBe('awaitRoll');
  });

  it('replays to the same match from every save on the way, so a crash at any point changes nothing', () => {
    const t = Table.open(4, { games: [quiz(['individual'], { restart: 'fresh' })], rounds: 2, seed: 3 });
    const start = t.m.checkpoint();
    const first = t.saved.length;
    while (t.pub.phase !== 'finished') stepAny(t);
    const inputs = t.saved.slice(first);
    const end = JSON.stringify(t.m.checkpoint());
    let state = start;
    for (let i = 0; i < inputs.length; i++) {
      const m = new MatchEngine({ roomCode: 'TEST', seed: 3, state: reload(state), games: t.games });
      expect(m.apply(reload(inputs[i].input))).toEqual(ok);
      expect(JSON.stringify(m.checkpoint())).toBe(JSON.stringify(inputs[i].after));
      state = inputs[i].after;
    }
    expect(JSON.stringify(state)).toBe(end);
  });
});

describe('who may know what', () => {
  /** Everything each device is sent, by who it is. */
  const screens = (t: Table) => ({ public: t.pub, tv: t.m.tvMinigame(), ...Object.fromEntries(t.pub.players.map((p) => [p.id, t.me(p.id)])) }) as Record<string, unknown>;
  function noticed(r: Round, change: (state: Quiz) => void): string[] {
    const twin = r.t.with((play) => change(play.minigame!.state as Quiz));
    twin.m.tick(r.t.m.clock);
    const [one, two] = [screens(r.t), screens(twin)];
    return Object.keys(one).filter((who) => JSON.stringify(one[who]) !== JSON.stringify(two[who]));
  }

  it('shows the hidden number to nobody before its time, then only on the TV', () => {
    const r = live(quiz(['onePerTeam']), 5);
    const change = (s: Quiz) => void (s.secret = 1);
    r.to(1_998);
    expect(noticed(r, change)).toEqual([]);
    r.to(2_500);
    expect(noticed(r, change)).toEqual(['tv']);
    r.to(3_500);
    expect(noticed(r, change)).toEqual([]);
  });

  it('tells only the player what they answered', () => {
    const r = live(quiz(['onePerTeam']), 5);
    const [a] = r.players;
    expect(r.move(a, { points: 5 }, 3_500)).toEqual({ ok: true, n: 1 });
    expect(noticed(r, (s) => void (s.points[a] = 6))).toEqual([a]);
  });

  it('gives a phone that reconnects its own view and its last number, and nothing else', () => {
    const r = live(quiz(['onePerTeam']), 5);
    const [a] = r.players;
    r.move(a, { points: 5 }, 3_500);
    expect(r.t.me(a).minigame).toEqual({ playing: true, last: 1, covered: false, view: { mine: 5 } });
    const watcher = r.t.pub.players.map((p) => p.id).find((id) => !r.players.includes(id))!;
    expect(r.t.me(watcher).minigame).toEqual({ playing: false, last: 0, covered: false, view: { done: 1 } });
  });

  it('never sends the game’s state, the random numbers, what was refused or how the match was planned', () => {
    const r = live(quiz(['onePerTeam']), 5);
    r.move(r.players[0], 'x', 1_000);
    const stages = [screens(r.t)];
    r.answer({ [r.players[0]]: 1 });
    stages.push(screens(r.t));
    r.pay();
    stages.push(screens(r.t));
    const keys = new Set<string>();
    JSON.stringify(stages, (key, value) => (keys.add(key), value));
    for (const secret of ['state', 'refused', 'picks', 'games', 'streams', 'seed', 'attendance', 'records', 'results', 'got']) expect(keys, secret).not.toContain(secret);
  });

  it('doesn’t count a move where others could see it', () => {
    const r = live();
    r.to(1_000);
    const { version } = r.t.pub;
    r.move(r.players[0], { points: 1 }, 1_500);
    expect(r.t.pub.version).toBe(version);
  });

  it('never shows a moment that isn’t settled yet', () => {
    const r = live();
    // The number is due at 2 s, and the clock hasn't looked since.
    r.to(1_950);
    r.t.m.receive(r.players[0], null, r.server(2_400), () => {});
    expect(r.t.m.tvMinigame()!.view).toMatchObject({ shown: null });
    r.t.m.tick(r.server(2_401));
    expect(r.t.m.tvMinigame()!.view).toMatchObject({ shown: expect.any(Number) });
  });
});

it('a pending decision outlives the handoff, and the minigame waits for it', () => {
  const t = Table.open(4, { games: [quiz()], rounds: 10 });
  while (!(t.pub.phase === 'handoff' && t.pub.turn!.turnId === t.pub.order.length)) t.step();
  const { pawn } = t.pub.turn!;
  const held = t.carrying({ [pawn]: [1], [pawn ^ 1]: [2, 3, 4] });
  held.show();
  expect(held.send(pawn, 1)).toEqual(ok);
  expect(held.play.offer).not.toBeNull();
  held.m.tick(held.m.clock + 60_000);
  expect(held.pub.phase).toBe('handoff');
  const receiver = held.owner(pawn ^ 1);
  expect(held.say(receiver, 'decline')).toEqual(ok);
  held.m.tick(held.pub.endsAt!);
  expect(held.pub.phase).toBe('contest');
});

it('refuses to open a match whose minigame isn’t there', () => {
  const r = next();
  const m = new MatchEngine({ roomCode: 'TEST', seed: 1, state: r.t.m.checkpoint(), games: [asGame('other', quizRules)] });
  expect(() => m.publicState()).toThrow('"quiz"');
});
