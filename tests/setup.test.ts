import { describe, expect, it } from 'vitest';
import { MatchEngine, type MatchInput, type MatchState } from '../src/engine/match';
import { choiceId } from '../src/engine/play';
import { rollOpening } from '../src/engine/foundation/schedule';
import { MATCH_RULES, nextDrawTeam, roundsFor, teamSizes, type GreyboxSettings } from '../src/shared/match';
import { towardsStar } from '../scripts/steer';
import { closeBetting } from './table';

/** Every approved roster, including both arrangements at seven and nine. */
const ROSTERS = [
  { players: 3, trio: false, sizes: [2, 1] },
  { players: 4, trio: false, sizes: [2, 2] },
  { players: 5, trio: false, sizes: [2, 2, 1] },
  { players: 6, trio: false, sizes: [2, 2, 2] },
  { players: 7, trio: false, sizes: [2, 2, 2, 1] },
  { players: 7, trio: true, sizes: [2, 2, 3] },
  { players: 8, trio: false, sizes: [2, 2, 2, 2] },
  { players: 9, trio: false, sizes: [2, 2, 2, 2, 1] },
  { players: 9, trio: true, sizes: [2, 2, 2, 3] },
  { players: 10, trio: false, sizes: [2, 2, 2, 2, 2] },
];

let ids = 0;
class Table {
  saved: { input: MatchInput; after: MatchState }[] = [];
  constructor(readonly m: MatchEngine) {
    m.onSave = (input, after) => void this.saved.push(structuredClone({ input, after }));
  }
  static lobby(players: number, seed = 1): Table {
    const t = new Table(new MatchEngine({ roomCode: 'TEST', seed }));
    t.m.setHostConnected(true, 1);
    for (let i = 1; i <= players; i++) expect(t.m.addPlayer(`P${i}`, 1, `t${i}`)).toMatchObject({ ok: true });
    return t;
  }
  get pub() {
    return this.m.publicState();
  }
  me(id: string) {
    return this.m.privateState(id)!;
  }
  host(command: object, commandId = `h${++ids}`) {
    return this.m.hostCommand({ commandId, command }, this.m.clock);
  }
  /** Lets the screens finish showing the move so far. */
  show(): this {
    const readyAt = this.pub.turn?.readyAt;
    if (readyAt) this.m.tick(readyAt);
    // Spectators may bet, and never have to. The match goes on by itself.
    if (this.pub.phase !== 'betting') return this;
    closeBetting(this.m);
    return this.show();
  }
  /** A phone acts once the move has been shown. */
  phone(id: string, command: object, commandId = `c${++ids}`) {
    this.show();
    return this.m.playerCommand(id, { commandId, command }, this.m.clock);
  }
  ok(...commands: object[]): this {
    for (const c of commands) expect(this.host(c)).toEqual({ ok: true });
    return this;
  }
  /** The pending choice's own id, which only those who may answer receive. */
  get choiceId() {
    const { play } = this.m.checkpoint();
    return play?.choice ? choiceId(play) : null;
  }
  /** A command about the current draw, or in the lobby the next one. */
  draw(command: { type: string; [k: string]: unknown }, commandId?: string) {
    return this.host({ drawId: this.pub.drawId, ...command }, commandId);
  }
  toDraw(settings: Partial<GreyboxSettings> = {}): this {
    this.ok({ type: 'setMatch', settings });
    expect(this.draw({ type: 'startDraw' })).toEqual({ ok: true });
    return this;
  }
  spin(): this {
    expect(this.draw({ type: 'spin', spin: this.pub.draw!.spins + 1 })).toEqual({ ok: true });
    return this;
  }
  finishDraw(): this {
    while (this.pub.draw!.nextTeam !== null) this.spin();
    expect(this.draw({ type: 'startIntro' })).toEqual({ ok: true });
    return this;
  }
  toIntro(settings: Partial<GreyboxSettings> = {}): this {
    return this.toDraw(settings).finishDraw();
  }
  toOpening(settings: Partial<GreyboxSettings> = {}): this {
    return this.toIntro(settings).ok({ type: 'startOpening' });
  }
  rollNext(): void {
    const id = this.pub.waitingFor.at(-1)!;
    expect(this.phone(id, { type: 'openingRoll', die: this.me(id).openingDie })).toEqual({ ok: true });
  }
  toOrder(settings: Partial<GreyboxSettings> = {}): this {
    this.toOpening(settings);
    while (this.pub.phase === 'opening') this.rollNext();
    return this;
  }
  toTurns(settings: Partial<GreyboxSettings> = {}): this {
    return this.toOrder(settings).ok({ type: 'startRounds' });
  }
  /** A new engine carrying on from this one's save, as after a restart. */
  restarted(): Table {
    const t = new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(this.m.checkpoint())) }));
    t.m.apply({ kind: 'recovered', now: t.m.clock });
    t.m.setHostConnected(true, t.m.clock);
    for (const p of t.pub.players) t.m.setPlayerConnected(p.id, true, t.m.clock);
    return t;
  }
  drop(id: string): this {
    this.m.setPlayerConnected(id, false, this.m.clock);
    return this;
  }
}

describe('lobby', () => {
  it('never reuses an id, and frees the name, when someone is removed', () => {
    const t = Table.lobby(3).ok({ type: 'removePlayer', playerId: 'p2' });
    expect(t.m.addPlayer('p2', 1, 'x')).toEqual({ ok: true, playerId: 'p4' });
    expect(t.pub.players.map((p) => p.id)).toEqual(['p1', 'p3', 'p4']);
    expect(t.m.addPlayer(' P1 ', 1, 'y')).toEqual({ ok: false, error: 'name_taken' });
    expect(t.phone('p1', { type: 'rename', name: 'p3' })).toEqual({ ok: false, error: 'name_taken' });
    expect(t.phone('p1', { type: 'rename', name: '  Ana   B ' })).toEqual({ ok: true });
    expect(t.pub.players[0].name).toBe('Ana B');
  });

  it('recommends the approved lengths, and keeps 11 players ready for later', () => {
    const settings = (length: GreyboxSettings['length']) => ({ trio: false, length, customRounds: 17 });
    expect([2, 3, 4, 5, 6].map((n) => roundsFor(settings('standard'), n))).toEqual([58, 48, 40, 36, 32]);
    expect([2, 3, 4, 5, 6].map((n) => roundsFor(settings('slower'), n))).toEqual([52, 44, 36, 32, 28]);
    expect((['test', 'reference', 'custom'] as const).map((l) => roundsFor(settings(l), 3))).toEqual([10, 40, 17]);
    expect([teamSizes(11, false), teamSizes(11, true)]).toEqual([[2, 2, 2, 2, 2, 1], [2, 2, 2, 2, 3]]);
  });

  it('drops the trio when the player count no longer allows it', () => {
    const t = Table.lobby(7).ok({ type: 'setMatch', settings: { trio: true } });
    expect(t.pub.settings).toMatchObject({ sizes: [2, 2, 3], rounds: 48 });
    t.m.addPlayer('P8', 1, 't8');
    expect(t.pub.settings).toMatchObject({ trio: false, sizes: [2, 2, 2, 2], rounds: 40 });
  });

  it('locks the roster at the draw and every setting at the introduction', () => {
    const t = Table.lobby(7).toDraw();
    expect(t.host({ type: 'setMatch', settings: { trio: true } })).toEqual({ ok: false, error: 'draw_started' });
    expect(t.host({ type: 'removePlayer', playerId: 'p1' })).toEqual({ ok: false, error: 'draw_started' });
    expect(t.m.addPlayer('Late', 1, 'x')).toEqual({ ok: false, error: 'draw_started' });
    t.ok({ type: 'setMatch', settings: { length: 'test' } });
    t.finishDraw();
    expect(t.pub.totalRounds).toBe(10);
    expect(t.host({ type: 'setMatch', settings: { length: 'slower' } })).toEqual({ ok: false, error: 'settings_locked' });
    expect(t.draw({ type: 'cancelDraw' })).toEqual({ ok: false, error: 'wrong_phase' });
  });

  it('will not draw teams while a phone is missing', () => {
    expect(Table.lobby(4).drop('p2').draw({ type: 'startDraw' })).toEqual({ ok: false, error: 'players_disconnected' });
  });
});

describe('team wheel', () => {
  it.each(ROSTERS)('$players players, trio $trio: fills $sizes one spin at a time', ({ players, trio, sizes }) => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const t = Table.lobby(players, seed).toDraw({ trio });
      const filled: number[] = [];
      for (let i = 1; i <= players; i++) {
        expect(t.draw({ type: 'startIntro' })).toEqual({ ok: false, error: 'draw_unfinished' });
        filled.push(t.pub.draw!.nextTeam!);
        t.spin();
        expect(t.pub.draw!.last).toMatchObject({ team: filled.at(-1) });
        expect(t.pub.draw!.last!.candidates).toHaveLength(players - i + 1);
      }
      expect(t.pub.teams.map((team) => team.members.length)).toEqual(sizes);
      expect(t.pub.teams.flatMap((team) => team.members).sort()).toEqual(t.pub.players.map((p) => p.id).sort());
      expect(t.draw({ type: 'spin', spin: players + 1 })).toEqual({ ok: false, error: 'everyone_assigned' });
      // Every team gets its first player, then its second. Only then does a trio get its third.
      expect(filled).toEqual([0, 1, 2].flatMap((n) => sizes.flatMap((size, team) => (size > n ? [team] : []))));
      if (trio) expect(filled.at(-1)).toBe(sizes.length - 1);
      seen.add(t.pub.teams.map((team) => team.members.join()).join('|'));
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it('gives everyone an even chance of being picked first', () => {
    const counts = [0, 0, 0, 0, 0];
    for (let seed = 1; seed <= 2000; seed++) {
      const t = Table.lobby(5, seed).toDraw().spin();
      counts[Number(t.pub.draw!.last!.playerId.slice(1)) - 1]++;
    }
    for (const n of counts) expect(Math.abs(n - 400)).toBeLessThan(80);
  });

  it('a repeated spin never picks twice, and a cancelled draw starts fresh', () => {
    const t = Table.lobby(4).toDraw();
    expect(t.draw({ type: 'spin', spin: 1 }, 's')).toEqual({ ok: true });
    expect(t.draw({ type: 'spin', spin: 1 }, 's')).toEqual({ ok: true, duplicate: true });
    expect(t.draw({ type: 'spin', spin: 1 })).toEqual({ ok: false, error: 'stale' });
    const first = t.pub.draw!.last!.spinId;
    expect(t.draw({ type: 'cancelDraw' })).toEqual({ ok: true });
    expect(t.pub).toMatchObject({ phase: 'lobby', draw: null, teams: [] });
    t.toDraw().spin();
    expect(t.pub.draw!.last!.spinId).not.toBe(first);
  });

  it('teams start with a name, colour and mark, and only members can rename theirs', () => {
    const t = Table.lobby(4).toDraw().spin();
    const { playerId } = t.pub.draw!.last!;
    const waiting = t.pub.players.find((p) => p.team === null)!.id;
    expect(t.phone(waiting, { type: 'renameTeam', drawId: t.pub.drawId, name: 'X' })).toEqual({ ok: false, error: 'wrong_phase' });
    expect(t.phone(playerId, { type: 'renameTeam', drawId: t.pub.drawId, name: 'blue' })).toEqual({ ok: false, error: 'name_taken' });
    expect(t.phone(playerId, { type: 'renameTeam', drawId: t.pub.drawId, name: 'Lava Llamas' })).toEqual({ ok: true });
    expect(t.pub.teams).toMatchObject([
      { name: 'Lava Llamas', color: '#e5484d', shape: 'circle' },
      { name: 'Blue', color: '#3e63dd', shape: 'triangle' },
    ]);
  });
});

describe('opening rolls', () => {
  it.each(ROSTERS)('$players players, trio $trio: phones reveal exactly the Round 39 opening', ({ players, trio, sizes }) => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = Table.lobby(players, seed).toOrder({ trio });
      const plan = rollOpening({ players, trio, seed }, {});
      const seats = t.pub.teams.flatMap((team) => team.members);
      expect(t.pub.order).toEqual(plan.order);
      t.pub.teams.forEach((team, i) => {
        expect(team.controllers).toEqual(plan.teams[i].controllers.map((seat) => seats[seat - 1]));
        const { dice, total } = t.pub.opening!.teams[i];
        expect(total).toBe(plan.teams[i].total);
        expect(dice.filter((d) => d.scoring).reduce((sum, d) => sum + d.face!, 0)).toBe(total);
        expect(dice).toHaveLength(sizes[i] === 3 ? 3 : 2);
        for (const d of plan.teams[i].dice) expect(dice).toContainEqual({ playerId: seats[d.seat - 1], scoring: d.scoring, face: d.face });
      });
      t.ok({ type: 'startRounds' });
      const first = plan.order[0];
      expect(t.pub.turn).toMatchObject({ turnId: 1, team: first, pawn: plan.teams[first].pawns[0], activePlayerId: t.pub.teams[first].controllers[0] });
    }
  });

  it('shows no result early, and marks a trio\'s scoring dice before anyone rolls', () => {
    const t = Table.lobby(7).toIntro({ trio: true });
    const secret = () => JSON.stringify([t.pub, ...t.pub.players.map((p) => t.me(p.id))]);
    expect(t.pub).toMatchObject({ order: [], nextPlayerId: null, opening: null, round: 0 });
    t.ok({ type: 'startOpening' });
    const trio = t.pub.opening!.teams[2].dice;
    expect(trio.map((d) => d.scoring).sort()).toEqual([false, true, true]);
    // In the order the wheel picked them, not in the order they will finish.
    expect(trio.map((d) => d.playerId)).toEqual(t.pub.teams[2].members);
    while (t.pub.phase === 'opening') {
      expect(t.pub).toMatchObject({ order: [], nextPlayerId: null });
      expect(t.pub.teams.every((team) => !team.controllers.length)).toBe(true);
      expect(t.pub.opening!.notes).toEqual([]);
      expect(secret()).not.toMatch(/"rolled"|"seats"|"picks"/);
      const faces = t.pub.opening!.teams.flatMap((x) => x.dice).filter((d) => d.face !== null);
      expect(faces).toHaveLength(7 - t.pub.waitingFor.length);
      t.rollNext();
    }
    expect(t.pub.opening!.teams.every((x) => x.total !== null)).toBe(true);
  });

  it('explains ties between teams and between teammates', () => {
    let pair = 0, crowd = 0, mates = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { pub } = Table.lobby(10, seed).toOrder();
      const totals = pub.order.map((team) => pub.opening!.teams[team].total);
      const groups = new Map<number, number>();
      for (const n of totals) groups.set(n!, (groups.get(n!) ?? 0) + 1);
      const inTeams = pub.opening!.teams.filter(({ dice: [a, b] }) => a.face === b.face).length;
      const tied = [...groups.values()].filter((n) => n > 1);
      expect(pub.opening!.notes).toHaveLength(tied.length + inTeams);
      pair += tied.filter((n) => n === 2).length;
      crowd += tied.filter((n) => n > 2).length;
      mates += inTeams;
    }
    expect(Math.min(pair, crowd, mates)).toBeGreaterThan(5);
  });

  it('a solo player rolls twice, and no roll counts twice', () => {
    const t = Table.lobby(3).toOpening();
    const [solo] = t.pub.teams[1].members;
    expect(t.phone(solo, { type: 'openingRoll', die: 2 })).toEqual({ ok: false, error: 'stale' });
    expect(t.phone(solo, { type: 'openingRoll', die: 1 }, 'a')).toEqual({ ok: true });
    expect(t.phone(solo, { type: 'openingRoll', die: 1 }, 'a')).toEqual({ ok: true, duplicate: true });
    expect(t.phone(solo, { type: 'openingRoll', die: 1 })).toEqual({ ok: false, error: 'stale' });
    expect(t.me(solo).openingDie).toBe(2);
    expect(t.phone(solo, { type: 'openingRoll', die: 2 })).toEqual({ ok: true });
    expect(t.phone(solo, { type: 'openingRoll', die: 3 })).toEqual({ ok: false, error: 'stale' });
  });

  it('starts once everyone is ready, or when the host decides, and never by itself', () => {
    const t = Table.lobby(4).toIntro();
    for (const id of ['p1', 'p2', 'p3']) t.phone(id, { type: 'ready' });
    expect(t.pub).toMatchObject({ phase: 'intro', waitingFor: ['p4'] });
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    t.phone('p4', { type: 'ready' });
    expect(t.pub.phase).toBe('opening');
    expect(Table.lobby(4).toIntro().ok({ type: 'startOpening' }).pub.phase).toBe('opening');
  });

  it('shows the order for a while, then starts round 1 once', () => {
    const t = Table.lobby(4).toOrder();
    expect(t.pub.endsAt).toBe(t.m.clock + MATCH_RULES.orderMs);
    expect(t.pub.nextPlayerId).toBe(t.pub.teams[t.pub.order[0]].controllers[0]);
    t.ok({ type: 'pause' });
    expect(t.m.tick(t.m.clock + 60_000)).toBe(false);
    t.ok({ type: 'resume' });
    expect(t.pub.endsAt).toBe(t.m.clock + MATCH_RULES.orderMs);
    expect(t.m.tick(t.pub.endsAt!)).toBe(true);
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', round: 1, turn: { turnId: 1 } });
    expect(t.host({ type: 'startRounds' })).toEqual({ ok: false, error: 'wrong_phase' });
  });
});

describe('missing players', () => {
  it('Q369: the host reveals the same opening die the player would have rolled', () => {
    const present = Table.lobby(4).toOrder();
    const t = Table.lobby(4).toOpening();
    const [id] = t.pub.waitingFor;
    expect(t.host({ type: 'openingRollFor', playerId: id, die: 1 })).toEqual({ ok: false, error: 'player_is_back' });
    t.drop(id).ok({ type: 'openingRollFor', playerId: id, die: 1 });
    expect(t.host({ type: 'openingRollFor', playerId: id, die: 1 })).toEqual({ ok: false, error: 'stale' });
    while (t.pub.phase === 'opening') t.rollNext();
    expect(t.pub.opening).toEqual(present.pub.opening);
    expect(t.pub.order).toEqual(present.pub.order);
  });

  it('Q367: the host rolls for a missing player, and never automatically', () => {
    const present = Table.lobby(4).toTurns();
    const t = Table.lobby(4).toTurns();
    const { turnId, activePlayerId } = t.pub.turn!;
    expect(t.host({ type: 'rollFor', turnId, extra: false })).toEqual({ ok: false, error: 'player_is_back' });
    t.drop(activePlayerId);
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', waitingFor: [activePlayerId], paused: false });
    expect(t.host({ type: 'rollFor', turnId: turnId + 1, extra: false })).toEqual({ ok: false, error: 'stale' });
    t.ok({ type: 'rollFor', turnId, extra: false });
    present.phone(activePlayerId, { type: 'roll', turnId, extra: false });
    expect(t.pub.turn!.events).toEqual(present.pub.turn!.events);
    expect(t.pub.teams).toEqual(present.pub.teams);
    expect(t.host({ type: 'rollFor', turnId, extra: false })).toEqual({ ok: false, error: 'wrong_phase' });
  });

  /** Plays on until a player reaches the star. */
  const atStar = (players: number, want: (t: Table) => boolean = () => true, trio = false): Table => {
    for (let seed = 1; seed < 60; seed++) {
      const t = Table.lobby(players, seed).toTurns({ length: 'reference', trio });
      for (let i = 0; i < 1500 && t.pub.phase !== 'finished'; i++) {
        const { phase, turn, round, choice } = t.show().pub;
        if (choice?.kind === 'star' && want(t)) return t;
        if (phase === 'scheduledGame') t.ok({ type: 'finishRound', round });
        else if (choice) t.phone(choice.playerId, { type: 'answer', choiceId: t.me(choice.playerId).choice!.id, option: towardsStar(t.pub) });
        else t.phone(turn!.activePlayerId, { type: phase === 'awaitRoll' ? 'roll' : 'endTurn', turnId: turn!.turnId, extra: turn!.again });
      }
    }
    throw new Error('no star was reached');
  };

  it.each([{ players: 4, trio: false }, { players: 7, trio: true }])('Q368: a teammate answers only after the host allows it ($players players)', ({ players, trio }) => {
    const t = atStar(players, (x) => x.pub.teams[x.pub.turn!.team].members.length === (trio ? 3 : 2), trio);
    const { playerId } = t.pub.choice!;
    const { team } = t.pub.turn!;
    const mates = t.pub.teams[team].members.filter((id) => id !== playerId);
    const rival = t.pub.players.find((p) => p.team !== team)!.id;
    const { choice } = t.me(playerId);
    const buy = { type: 'answer', choiceId: choice!.id, option: 'buy' };
    expect(t.host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId })).toEqual({ ok: false, error: 'player_is_back' });
    t.drop(playerId);
    expect(t.phone(mates[0], buy)).toEqual({ ok: false, error: 'not_your_choice' });
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    t.ok({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
    for (const id of mates) expect(t.me(id)).toMatchObject({ choice: { ...choice, playerId }, actions: ['answer'] });
    expect(t.phone(rival, buy)).toEqual({ ok: false, error: 'not_your_choice' });

    // Coming back in time takes the decision back.
    t.m.setPlayerConnected(playerId, true, t.m.clock);
    expect(t.me(mates[0]).choice).toBeNull();
    expect(t.phone(mates[0], buy)).toEqual({ ok: false, error: 'not_your_choice' });

    t.drop(playerId).ok({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
    const { stars } = t.pub.teams[team];
    expect(t.phone(mates.at(-1)!, buy)).toEqual({ ok: true });
    expect(t.pub.teams[team].stars).toBe(stars + 1);
    expect(t.phone(mates[0], buy)).toMatchObject({ ok: false });
  });

  it('Q368: a solo player has no teammate, so the match waits', () => {
    const t = atStar(3, (x) => x.pub.teams[x.pub.turn!.team].members.length === 1);
    t.drop(t.pub.choice!.playerId);
    expect(t.host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId })).toEqual({ ok: false, error: 'no_teammate' });
    expect(t.pub.phase).toBe('choice');
  });
});

describe('Q368: permission covers one decision', () => {
  type Pub = Table['pub'];
  const buy = (choiceId: string | null) => ({ type: 'answer', choiceId, option: 'buy' });
  /** Carries on from a copy, so trying something out changes nothing. */
  const copy = (t: Table) => new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state: t.m.checkpoint() }));
  const teamOf = ({ teams, turn }: Pub) => teams[turn!.team].members;

  /** Plays on, passing on every star, to a purchase that leads straight to a second one in the same turn. */
  const twoStars = (players: number, trio: boolean, teamSize: number, seed: number): Table => {
    const t = Table.lobby(players, seed).toTurns({ length: 'reference', trio });
    while (t.pub.phase !== 'finished') {
      const { phase, turn, round, choice } = t.show().pub;
      if (choice) {
        if (choice.kind === 'star' && teamOf(t.pub).length === teamSize) {
          const ahead = copy(t);
          ahead.phone(choice.playerId, buy(t.choiceId));
          // The team holds no item, so there is nothing else for a teammate to do.
          const { bags } = t.m.checkpoint().play!.inv;
          if (ahead.pub.choice?.kind === 'star' && !bags[2 * turn!.team].length && !bags[2 * turn!.team + 1].length) return t;
        }
        t.phone(choice.playerId, { type: 'answer', choiceId: t.choiceId, option: towardsStar(t.pub) });
      } else if (phase === 'scheduledGame') t.ok({ type: 'finishRound', round });
      else t.phone(turn!.activePlayerId, { type: phase === 'awaitRoll' ? 'roll' : 'endTurn', turnId: turn!.turnId, extra: turn!.again });
    }
    throw new Error('no turn reached two stars');
  };
  // It is rare, so this is a seed where it happens: t6 sells and the next star is one step on.
  const cases = [
    { name: 'pair of four', players: 4, trio: false, size: 2, seed: 112 },
    { name: 'pair of ten', players: 10, trio: false, size: 2, seed: 112 },
    { name: 'trio of seven', players: 7, trio: true, size: 3, seed: 112 },
    { name: 'trio of nine', players: 9, trio: true, size: 3, seed: 112 },
  ];

  it('finds a turn with two purchases', () => {
    const t = twoStars(4, false, 2, 112);
    expect([t.choiceId, t.pub.star!.price]).toEqual(['21/star/26/1', 15]);
    t.phone(t.pub.choice!.playerId, buy(t.choiceId));
    expect([t.choiceId, t.pub.star!.price]).toEqual(['21/star/27/1', 17]);
  });

  it.each(cases)('a second purchase needs fresh permission ($name)', ({ players, trio, size, seed }) => {
    const t = twoStars(players, trio, size, seed);
    const { playerId } = t.pub.choice!;
    const first = t.choiceId;
    const { team } = t.pub.turn!;
    const mates = t.pub.teams[team].members.filter((id) => id !== playerId);
    const outsiders = t.pub.players.filter((p) => p.team !== team).map((p) => p.id);
    const nobodyMayAnswer = () => {
      t.show();
      for (const id of [...mates, ...outsiders]) {
        expect(t.me(id)).toMatchObject({ choice: null, actions: [] });
        expect(t.phone(id, buy(t.choiceId))).toEqual({ ok: false, error: 'not_your_choice' });
      }
    };
    t.drop(playerId);
    nobodyMayAnswer();
    const allow = { type: 'letTeammateAnswer', decisionId: t.m.decisionId };
    expect(t.host(allow, 'allow')).toEqual({ ok: true });
    for (const id of outsiders) expect(t.me(id).choice).toBeNull();
    expect(t.phone(mates[0], buy(first), 'buy-1')).toEqual({ ok: true });

    const second = t.choiceId;
    expect(second).not.toBe(first);
    expect(t.pub.choice).toMatchObject({ playerId, cover: false });
    nobodyMayAnswer();
    // Nothing left over from the first decision opens the second.
    const before = t.m.checkpoint();
    expect(t.host(allow, 'allow')).toEqual({ ok: true, duplicate: true });
    expect(t.host(allow)).toEqual({ ok: false, error: 'stale' });
    expect(t.phone(mates[0], buy(first), 'buy-1')).toEqual({ ok: true, duplicate: true });
    for (const id of mates) expect(t.phone(id, buy(first))).toEqual({ ok: false, error: 'stale' });
    expect(t.host({ type: 'letTeammateAnswer', decisionId: second })).toEqual({ ok: false, error: 'stale' });
    expect(t.m.checkpoint()).toEqual(before);

    t.ok({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
    expect(t.phone(mates.at(-1)!, buy(second))).toEqual({ ok: true });
    expect(t.pub.teams[team].stars).toBe(2);
    expect(t.pub.choice).toBeNull();
  });

  it.each(cases)('survives a restart for the same decision only, and the player can take it back ($name)', ({ players, trio, size, seed }) => {
    const t = twoStars(players, trio, size, seed);
    const { playerId } = t.pub.choice!;
    const first = t.choiceId;
    const [mate] = teamOf(t.pub).filter((id) => id !== playerId);
    t.drop(playerId).ok({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });

    /** Restarts with everyone but the missing player coming back. */
    const restart = () => {
      const again = copy(t);
      again.m.apply({ kind: 'recovered', now: again.m.clock });
      again.m.setHostConnected(true, again.m.clock);
      for (const p of again.pub.players) if (p.id !== playerId) again.m.setPlayerConnected(p.id, true, again.m.clock);
      return again;
    };
    const carried = restart();
    expect(carried.pub).toMatchObject({ pauseReason: 'recovered', choice: { playerId, cover: true } });
    expect(carried.phone(mate, buy(first))).toEqual({ ok: false, error: 'paused' });
    carried.ok({ type: 'resume' });
    expect(carried.phone(mate, buy(first))).toEqual({ ok: true });
    expect(carried.pub.choice).toMatchObject({ playerId, cover: false });
    expect(carried.phone(mate, buy(carried.choiceId))).toEqual({ ok: false, error: 'not_your_choice' });

    const returned = restart();
    returned.m.setPlayerConnected(playerId, true, returned.m.clock);
    returned.ok({ type: 'resume' });
    expect(returned.me(mate).choice).toBeNull();
    expect(returned.phone(mate, buy(first))).toEqual({ ok: false, error: 'not_your_choice' });
    // Dropping out again doesn't bring the old permission back.
    returned.drop(playerId);
    expect(returned.phone(mate, buy(first))).toEqual({ ok: false, error: 'not_your_choice' });
    returned.m.setPlayerConnected(playerId, true, returned.m.clock);
    expect(returned.phone(playerId, buy(first))).toEqual({ ok: true });

    // A restart between the two purchases grants nothing.
    expect(t.phone(mate, buy(first))).toEqual({ ok: true });
    t.show();
    const between = restart().ok({ type: 'resume' });
    expect(between.phone(mate, buy(between.choiceId))).toEqual({ ok: false, error: 'not_your_choice' });
  });

  it('waits for a solo player at both purchases', () => {
    const t = twoStars(3, false, 1, 112);
    const { playerId } = t.pub.choice!;
    for (let i = 0; i < 2; i++) {
      t.show().drop(playerId);
      expect(t.host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId })).toEqual({ ok: false, error: 'no_teammate' });
      expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
      for (const p of t.pub.players) if (p.id !== playerId) expect(t.phone(p.id, buy(t.choiceId))).toEqual({ ok: false, error: 'not_your_choice' });
      t.m.setPlayerConnected(playerId, true, t.m.clock);
      expect(t.phone(playerId, buy(t.choiceId))).toEqual({ ok: true });
    }
  });
});

describe('commands left over from an earlier draw', () => {
  /** Enough other commands for the server to forget every earlier one from the host. */
  const forget = (t: Table) => {
    for (let i = 0; i < 70; i++) t.ok({ type: 'setMatch', settings: { length: i % 2 ? 'test' : 'standard' } });
  };

  it('cannot touch a new draw, even after the server has forgotten them', () => {
    const t = Table.lobby(4);
    const drawId = t.pub.drawId;
    const old = {
      start: { type: 'startDraw', drawId },
      spin: { type: 'spin', drawId, spin: 1 },
      cancel: { type: 'cancelDraw', drawId },
      intro: { type: 'startIntro', drawId },
    };
    expect(t.host(old.start, 'start')).toEqual({ ok: true });
    expect(t.pub.drawId).toBe(drawId);
    expect(t.host(old.spin, 'spin')).toEqual({ ok: true });
    expect(t.host(old.spin, 'spin')).toEqual({ ok: true, duplicate: true });
    expect(t.host(old.cancel, 'cancel')).toEqual({ ok: true });
    forget(t);
    expect(t.m.checkpoint().accepted.host.some((c) => ['start', 'spin', 'cancel'].includes(c.id))).toBe(false);

    // Undoing a draw is final: a late start can't open the next one.
    expect(t.pub.drawId).not.toBe(drawId);
    expect(t.host(old.start, 'start')).toEqual({ ok: false, error: 'stale' });
    expect(t.pub.phase).toBe('lobby');

    t.toDraw();
    const before = t.m.checkpoint();
    for (const [id, command] of Object.entries(old).slice(1)) expect(t.host(command, id)).toEqual({ ok: false, error: 'stale' });
    expect(t.host({ type: 'spin', spin: 1 })).toEqual({ ok: false, error: 'stale' });
    expect(t.m.checkpoint()).toEqual(before);
    while (t.pub.draw!.nextTeam !== null) t.spin();
    expect(t.host(old.intro, 'intro')).toEqual({ ok: false, error: 'stale' });
    expect(t.host(old.cancel, 'cancel')).toEqual({ ok: false, error: 'stale' });
    expect(t.draw({ type: 'startIntro' })).toEqual({ ok: true });
  });

  it('cannot rename a player\'s new team', () => {
    const t = Table.lobby(4).toDraw();
    const old = { type: 'renameTeam', drawId: t.pub.drawId, name: 'Old name' };
    while (t.pub.draw!.nextTeam !== null) t.spin();
    expect(t.phone('p1', old)).toEqual({ ok: true });
    expect(t.draw({ type: 'cancelDraw' })).toEqual({ ok: true });
    t.toDraw();
    while (t.pub.draw!.nextTeam !== null) t.spin();
    expect(t.phone('p1', old)).toEqual({ ok: false, error: 'stale' });
    expect(t.phone('p1', { ...old, drawId: t.pub.drawId })).toEqual({ ok: true });
  });

  it('keeps the draw, its spins and the random sequence through a restart', () => {
    const t = Table.lobby(4).toDraw().spin();
    const cancelled = t.pub.drawId;
    expect(t.draw({ type: 'cancelDraw' })).toEqual({ ok: true });
    // The next draw's identity is settled while still in the lobby.
    expect(t.restarted().pub.drawId).toBe(t.pub.drawId);
    t.toDraw().spin().spin();
    const back = t.restarted().ok({ type: 'resume' });
    expect(back.pub).toMatchObject({ drawId: t.pub.drawId, draw: t.pub.draw });
    expect(back.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
    expect(back.host({ type: 'spin', drawId: cancelled, spin: 3 })).toEqual({ ok: false, error: 'stale' });
    expect(back.draw({ type: 'spin', spin: 2 })).toEqual({ ok: false, error: 'stale' });
    for (const x of [t, back]) x.spin().spin();
    expect(back.pub.teams).toEqual(t.pub.teams);
  });

  it('cannot match a draw in another room', () => {
    const next = new Table(new MatchEngine({ roomCode: 'NEXT', seed: 1 }));
    expect(next.pub.drawId).not.toBe(Table.lobby(4).pub.drawId);
  });
});

describe('recovery during setup', () => {
  it.each([{ players: 4, trio: false }, { players: 7, trio: true }, { players: 3, trio: false }])(
    'any save point during setup leads to the same match ($players players)',
    ({ players, trio }) => {
      const t = Table.lobby(players).toTurns({ trio, length: 'test' });
      const final = t.m.checkpoint();
      const phases = new Set(t.saved.map((x) => x.after.phase));
      expect([...phases]).toEqual(['lobby', 'draw', 'intro', 'opening', 'order', 'awaitRoll']);
      t.saved.forEach(({ after }, i) => {
        const again = new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(after)) });
        for (const { input } of t.saved.slice(i + 1)) expect(again.apply(input)).toEqual({ ok: true });
        expect(again.checkpoint()).toEqual(final);
      });
    },
  );

  it.each([4, 7])('settings cannot change during a paused draw, and the saved ones stay exactly as they were (%i players)', (players) => {
    const settings = { trio: players === 7, length: 'custom', customRounds: 23 } as const;
    const t = Table.lobby(players).toDraw(settings).spin();
    const back = t.restarted();
    const before = back.m.checkpoint();
    expect(back.pub).toMatchObject({ phase: 'draw', pauseReason: 'recovered', settings: { ...settings, rounds: 23 } });
    // Every host command that isn't about the pause itself, and every phone command.
    for (const command of [
      { type: 'setMatch', settings: { length: 'test' } },
      { type: 'setMatch', settings: { customRounds: 50 } },
      { type: 'setMatch', settings: {} },
      { type: 'removePlayer', playerId: 'p1' },
      { type: 'startDraw', drawId: back.pub.drawId },
      { type: 'spin', drawId: back.pub.drawId, spin: 2 },
      { type: 'cancelDraw', drawId: back.pub.drawId },
      { type: 'startIntro', drawId: back.pub.drawId },
      { type: 'startOpening' },
      { type: 'startRounds' },
    ])
      expect(back.host(command)).toEqual({ ok: false, error: 'paused' });
    const { playerId } = t.pub.draw!.last!;
    expect(back.phone(playerId, { type: 'renameTeam', drawId: back.pub.drawId, name: 'X' })).toEqual({ ok: false, error: 'paused' });
    expect(back.m.checkpoint()).toEqual(before);

    // Phones may still come and go. Continuing brings back only what this phase allows.
    back.drop('p2').m.setPlayerConnected('p2', true, back.m.clock);
    back.ok({ type: 'resume' });
    expect(back.pub.settings).toEqual(t.pub.settings);
    expect(back.host({ type: 'setMatch', settings: { trio: !settings.trio } })).toEqual({ ok: false, error: 'draw_started' });
    back.ok({ type: 'setMatch', settings: { length: 'test' } });
    expect(back.pub.settings).toMatchObject({ trio: settings.trio, rounds: 10 });

    back.ok({ type: 'pause' });
    expect(back.host({ type: 'setMatch', settings: { length: 'slower' } })).toEqual({ ok: false, error: 'paused' });
    back.ok({ type: 'resume' }).finishDraw();
    expect(back.pub.totalRounds).toBe(10);
    expect(back.host({ type: 'setMatch', settings: { length: 'slower' } })).toEqual({ ok: false, error: 'settings_locked' });
  });

  it('waits for the host after a restart in every phase but the lobby, keeping what was settled', () => {
    const lobby = Table.lobby(4).ok({ type: 'setMatch', settings: { length: 'test' } }).restarted();
    expect(lobby.pub).toMatchObject({ phase: 'lobby', paused: false, settings: { length: 'test' } });

    const draw = Table.lobby(4).toDraw().spin().spin();
    const back = draw.restarted();
    expect(back.pub).toMatchObject({ phase: 'draw', pauseReason: 'recovered', draw: draw.pub.draw, teams: draw.pub.teams });
    expect(back.draw({ type: 'spin', spin: 3 })).toEqual({ ok: false, error: 'paused' });
    back.ok({ type: 'resume' }).spin();
    draw.spin();
    expect(back.pub.teams).toEqual(draw.pub.teams);

    const rolls = Table.lobby(4).toOpening();
    rolls.rollNext();
    const again = rolls.restarted();
    expect(again.pub.opening).toEqual(rolls.pub.opening);
    expect(again.phone(again.pub.waitingFor[0], { type: 'openingRoll', die: 1 })).toEqual({ ok: false, error: 'paused' });

    const order = Table.lobby(4).toOrder();
    const left = order.pub.endsAt! - order.m.clock;
    const reopened = order.restarted().ok({ type: 'resume' });
    expect(reopened.pub.endsAt! - reopened.m.clock).toBe(left);
    expect(reopened.pub.order).toEqual(order.pub.order);
  });
});

it('nextDrawTeam cycles through the configured teams only', () => {
  const order = (sizes: number[]) => {
    const picks: { team: number }[] = [];
    for (let team = nextDrawTeam(sizes, picks); team !== null; team = nextDrawTeam(sizes, picks)) picks.push({ team });
    return picks.map((p) => p.team + 1);
  };
  expect(order([2, 2, 2, 2, 2])).toEqual([1, 2, 3, 4, 5, 1, 2, 3, 4, 5]);
  expect(order([2, 2, 3])).toEqual([1, 2, 3, 1, 2, 3, 3]);
  expect(order([2, 1])).toEqual([1, 2, 1]);
});
