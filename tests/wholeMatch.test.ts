import { describe, expect, it } from 'vitest';
import { applyEvent } from '../src/client/greybox/board/playback';
import { sceneNow } from '../src/engine/play';
import { ITEM_RULES } from '../src/shared/items';
import { ROSTERS, Table } from './table';

const ok = { ok: true };

/** Plays a whole match by pressing anything that is allowed, and returns how often each thing happened. */
function anything(t: Table, seed: number, check: (t: Table) => void, active = true) {
  let x = seed;
  const pick = <T,>(list: readonly T[]): T => list[(x = (x * 1103515245 + 12345) & 0x7fffffff) % 9973 % list.length];
  const met: Record<string, number> = {};
  const count = (what: string) => (met[what] = (met[what] ?? 0) + 1);
  while (t.pub.phase !== 'finished') {
    t.show();
    check(t);
    const s = t.pub;
    const people = s.players.map((p) => ({ id: p.id, me: t.me(p.id) }));
    const asked = people.filter((p) => p.me.choice);
    const user = people.find((p) => p.me.usable.length);
    const sender = people.filter((p) => p.me.actions.includes('sendItem'));
    if (active && user && pick([0, 1])) {
      const { uid, targets } = pick(user.me.usable);
      expect(t.try(user.id, { type: 'useItem', turnId: s.turn!.turnId, uid, target: pick(targets) })).toEqual(ok);
      count('use');
    } else if (active && sender.length && !pick([0, 1, 2, 3])) {
      const { id, me } = pick(sender);
      const bag = pick(me.bags.filter((b) => b.playerId === id && b.items.length));
      const { uid, sends } = pick(bag.items);
      expect(t.try(id, { type: 'sendItem', turnId: s.turn!.turnId, from: bag.pawn, uid, sends })).toEqual(ok);
      count(t.play.offer ? 'offer' : 'send');
    } else if (asked.length) {
      const { id, me } = pick(asked);
      const { options, kind } = me.choice!;
      const buying = options.filter((o) => /^(buy|take|block|swap)|^(bet\/\d+|credit\/\d+\/\d+)\/\d/.test(o));
      const option = !active ? (options.find((o) => ['pass', 'leave', 'walk', 'take', 'decline'].includes(o)) ?? pick(options)) : buying.length && pick([0, 1, 2]) ? pick(buying) : pick(options);
      expect(t.say(id, option)).toEqual(ok);
      count(kind);
      if (t.events.some((e, i) => e.type === 'refund' && i >= s.turn!.events.length)) count('refund');
    } else t.step();
  }
  return met;
}

const uids = (t: Table) => t.play.inv.bags.flat().map((c) => c.uid);

describe('whole matches', () => {
  const seen: Record<string, number> = {};
  it.each<[number, boolean, string?]>([...ROSTERS, [5, false, 'star-attacks'], [6, false, 'attacks'], [7, true, 'bags'], [10, false, 'movement'], [6, false, 'casino-stars'], [8, false, 'casino-reveal'], [5, false, 'safety-net']])('stays consistent, private and recoverable whatever is pressed: %i players (trio: %s) %s', (players, trio, scenario) => {
    const t = Table.open(players, { trio, scenario, rounds: scenario ? 6 : 12, seed: players + Number(trio) });
    let n = 0;
    const met = anything(t, 7 * players, (now) => {
      const { play, pub } = now;
      expect(new Set(uids(now)).size).toBe(uids(now).length);
      for (const bag of play.inv.bags) expect(bag.length).toBeLessThanOrEqual(ITEM_RULES.bagSize);
      expect(Math.min(...pub.teams.flatMap((x) => [x.coins, x.stars]))).toBeGreaterThanOrEqual(0);
      // What screens replay always ends where the match really is.
      if (pub.turn) {
        const sorted = (x: ReturnType<typeof sceneNow>) => ({ ...x, board: { ...x.board, locked: [...x.board.locked].sort() } });
        expect(sorted(pub.turn.events.reduce((scene, e) => applyEvent(scene, e, pub.turn!.pawn), pub.turn.before))).toEqual(sorted(sceneNow(play)));
      }
      // Nothing private in what everyone gets, or on anyone else's phone.
      const keys = new Set<string>();
      JSON.stringify(pub, (k, v) => (keys.add(k), v));
      for (const secret of ['uid', 'bags', 'traps', 'capsules', 'compass', 'secrets', 'offers', 'coupon', 'sends', 'lapses', 'usable', 'sending', 'bagLog', 'seats', 'passed', 'offer', 'inv', 'visit', 'draws', 'prepared', 'streams', 'lost', 'back']) expect(keys).not.toContain(secret);
      for (const p of pub.players) {
        const me = now.me(p.id);
        const own = play.inv.bags.filter((_, pawn) => pawn >> 1 === p.team).flat().map((c) => c.uid);
        expect(me.bags.flatMap((b) => b.items.map((i) => i.uid))).toEqual(own);
        expect(me.usable.every((u) => own.includes(u.uid))).toBe(true);
      }
      if (n++ % 9 === 0) {
        const back = now.restarted();
        expect(back.play).toEqual(play);
        for (const p of pub.players) expect(back.me(p.id)).toEqual(now.me(p.id));
        expect(back.m.checkpoint().streams).toEqual(now.m.checkpoint().streams);
      }
    });
    for (const [kind, times] of Object.entries(met)) seen[kind] = (seen[kind] ?? 0) + times;
  }, 60_000);

  it('met every kind of moment often enough to mean something', () => {
    for (const kind of ['star', 'lever', 'route', 'walk', 'shop', 'item', 'defend', 'transfer', 'use', 'send', 'offer', 'wager']) expect(seen[kind] ?? 0, kind).toBeGreaterThanOrEqual(5);
    // Rarer, and tried one by one in casino.test.ts.
    for (const kind of ['invite', 'vault', 'swap', 'again', 'refund']) expect(seen[kind] ?? 0, kind).toBeGreaterThanOrEqual(1);
  });

  it.each(ROSTERS)('finishes without anyone touching an item: %i players (trio: %s)', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 40, seed: 4 });
    anything(t, 1, () => {}, false);
    expect(uids(t)).toEqual([]);
    expect(t.play.ledger.entries.some((e) => e.reason === 'shop')).toBe(false);
  }, 30_000);

  /** What the host stepped in for, over all of the next matches. */
  const helped: Record<string, number> = {};
  it.each(ROSTERS)('can always be brought to its end by the host and whoever is left, using only what the TV offers: %i players (trio: %s)', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 30, seed: 3 * players + Number(trio), scenario: 'bags' });
    let x = players;
    const pick = <T,>(list: readonly T[]): T => list[(x = (x * 1103515245 + 12345) & 0x7fffffff) % 9973 % list.length];
    const host = (command: object) => t.m.hostCommand({ commandId: `${t.m.version}/${x}`, command }, t.m.clock);
    const here = (id: string) => t.pub.players.find((p) => p.id === id)!.connected;
    const set = (id: string, connected: boolean) => t.m.setPlayerConnected(id, connected, t.m.clock);
    while (t.pub.phase !== 'finished') {
      t.show();
      const s = t.pub;
      // Phones come and go all the time.
      const someone = pick(s.players).id;
      if (pick([0, 1, 2]) === 0) set(someone, !here(someone));
      const [stuck, more] = t.pub.recovery;
      expect(more).toBeUndefined();
      const { turnId } = s.turn ?? {};
      if (!stuck) {
        // Nothing the host could press for a missing player is right now.
        if (s.phase === 'awaitRoll') expect(host({ type: 'rollFor', turnId })).toMatchObject({ ok: false });
        if (t.m.decisionId) expect(host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId })).toMatchObject({ ok: false });
      } else if (stuck.what === 'roll') {
        if (t.m.decisionId) throw new Error('something comes before the roll');
        expect(host({ type: 'rollFor', turnId })).toEqual(ok);
        helped.roll = (helped.roll ?? 0) + 1;
        continue;
      } else {
        if (s.phase === 'awaitRoll') expect(host({ type: 'rollFor', turnId })).toEqual({ ok: false, error: 'item_waiting' });
        const allowed = host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
        expect(allowed).toEqual(stuck.helpers.length ? ok : { ok: false, error: 'no_teammate' });
        if (!allowed.ok) {
          // Nobody can step in, so it waits for the player.
          expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
          set(stuck.playerId, true);
          helped.waited = (helped.waited ?? 0) + 1;
          continue;
        }
        const by = pick(stuck.helpers);
        const { kind, options } = t.me(by).choice!;
        expect(t.say(by, pick(options))).toEqual(ok);
        const what = stuck.what === 'team' ? 'transfer' : kind;
        helped[what] = (helped[what] ?? 0) + 1;
        continue;
      }
      const people = t.pub.players.filter((p) => p.connected).map((p) => ({ id: p.id, me: t.me(p.id) }));
      const asked = people.filter((p) => p.me.choice);
      const senders = people.filter((p) => p.me.actions.includes('sendItem'));
      if (asked.length) {
        const { id, me } = pick(asked);
        expect(t.say(id, pick(me.choice!.options))).toEqual(ok);
      } else if (senders.length && pick([0, 1])) {
        const { id, me } = pick(senders);
        const bag = pick(me.bags.filter((b) => b.playerId === id && b.items.length));
        const { uid, sends } = pick(bag.items);
        expect(t.try(id, { type: 'sendItem', turnId, from: bag.pawn, uid, sends })).toEqual(ok);
      } else if (s.phase === 'scheduledGame') t.step();
      // Time runs out for a finished turn or a defence, whoever is missing.
      else if (t.pub.endsAt !== null) expect(t.m.tick(t.pub.endsAt)).toBe(true);
      else {
        const mover = people.find((p) => p.me.actions.includes('roll'));
        // Otherwise a missing player has to come back first.
        if (mover) t.roll();
        else for (const p of t.pub.players) set(p.id, true);
      }
      expect(new Set(uids(t)).size).toBe(uids(t).length);
      for (const bag of t.play.inv.bags) expect(bag.length).toBeLessThanOrEqual(ITEM_RULES.bagSize);
    }
  }, 60_000);

  it('had help with every kind of decision along the way', () => {
    for (const kind of ['roll', 'waited', 'star', 'lever', 'route', 'walk', 'shop', 'item', 'transfer', 'wager']) expect(helped[kind] ?? 0, `${kind} in ${JSON.stringify(helped)}`).toBeGreaterThanOrEqual(3);
  });

  it('money adds up and nothing is settled twice', () => {
    for (const [players, trio] of ROSTERS) {
      const t = Table.open(players, { trio, rounds: 10, seed: players, scenario: players % 2 ? 'attacks' : 'shops' });
      const start = t.play.ledger.cash.slice();
      const from = t.play.ledger.entries.length;
      anything(t, players, () => {});
      const { cash, entries } = t.play.ledger;
      const moved = start.slice();
      for (const e of entries.slice(from)) {
        if (typeof e.from === 'number') moved[e.from] -= e.amount;
        if (typeof e.to === 'number') moved[e.to] += e.amount;
      }
      expect(cash).toEqual(moved);
      expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length);
    }
  }, 60_000);
});
