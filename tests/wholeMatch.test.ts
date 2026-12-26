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
      expect(t.try(id, { type: 'sendItem', turnId: s.turn!.turnId, from: bag.pawn, uid: pick(bag.items).uid })).toEqual(ok);
      count(t.play.offer ? 'offer' : 'send');
    } else if (asked.length) {
      const { id, me } = pick(asked);
      const { options, kind } = me.choice!;
      const buying = options.filter((o) => /^(buy|take|block|swap)/.test(o));
      const option = !active ? (options.find((o) => ['pass', 'leave', 'walk', 'take', 'decline'].includes(o)) ?? pick(options)) : buying.length && pick([0, 1, 2]) ? pick(buying) : pick(options);
      expect(t.say(id, option)).toEqual(ok);
      count(kind);
    } else t.step();
  }
  return met;
}

const uids = (t: Table) => t.play.inv.bags.flat().map((c) => c.uid);

describe('whole matches', () => {
  const seen: Record<string, number> = {};
  it.each<[number, boolean, string?]>([...ROSTERS, [5, false, 'star-attacks'], [6, false, 'attacks'], [7, true, 'bags'], [10, false, 'movement']])('stays consistent, private and recoverable whatever is pressed: %i players (trio: %s) %s', (players, trio, scenario) => {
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
      for (const secret of ['uid', 'bags', 'traps', 'capsules', 'compass', 'secrets', 'offers', 'coupon', 'usable', 'sending', 'bagLog', 'seats', 'passed', 'offer', 'inv']) expect(keys).not.toContain(secret);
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
    for (const kind of ['star', 'lever', 'route', 'walk', 'shop', 'item', 'defend', 'transfer', 'use', 'send', 'offer']) expect(seen[kind], kind).toBeGreaterThanOrEqual(5);
  });

  it.each(ROSTERS)('finishes without anyone touching an item: %i players (trio: %s)', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 40, seed: 4 });
    anything(t, 1, () => {}, false);
    expect(uids(t)).toEqual([]);
    expect(t.play.ledger.entries.some((e) => e.reason === 'shop')).toBe(false);
  }, 30_000);
});

