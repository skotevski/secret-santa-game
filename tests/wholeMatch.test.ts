import { describe, expect, it } from 'vitest';
import { applyEvent } from '../src/client/greybox/board/playback';
import { sceneNow } from '../src/engine/play';
import { CASINO_RULES } from '../src/shared/casino';
import { ITEM_RULES } from '../src/shared/items';
import type { TurnEvent } from '../src/shared/turnEvents';
import { EVENTS, REGION_RULES } from '../src/shared/regions';
import { anything, ROSTERS, Table } from './table';

const ok = { ok: true };

const uids = (t: Table) => t.play.inv.bags.flat().map((c) => c.uid);

describe('whole matches', () => {
  const seen: Record<string, number> = {};
  it.each<[number, boolean, string?]>([...ROSTERS, [5, false, 'star-attacks'], [6, false, 'attacks'], [7, true, 'bags'], [10, false, 'movement'], [6, false, 'casino-stars'], [8, false, 'casino-reveal'], [5, false, 'safety-net'], [6, false, 'duel'], [5, false, 'duel-items'], [8, false, 'duel-items'], [10, false, 'duel-items'], [4, false, 'duel-specials'], [8, false, 'duel-specials'], [4, false, 'duel-items'], [7, true, 'duel-items'], [9, false, 'duel-items'], [6, false, 'duel-items'], [6, false, 'duel-credit'], [4, false, 'solo'], [6, false, 'solo'], [8, false, 'solo'], [10, false, 'solo'], [6, false, 'bet-star'], [7, true, 'bet-funds'], [8, false, 'bet-odds'], [9, false, 'bet-duel'], [4, false, 'new-spaces'], [7, true, 'new-spaces'], [10, false, 'new-spaces'], [4, false, 'boss-auction'], [9, true, 'auction-ties'], [5, false, 'chance-rare'], [8, false, 'chance'], [6, false, 'boss-surge'], [6, false, 'boss-bounty'], [4, false, 'wheels'], [7, true, 'wheels'], [10, false, 'wheels'], [6, false, 'event-all'], [9, true, 'event-all'], [8, false, 'market-prices'], [3, false, 'lucky-twice'], [6, false, 'event-closed-toll']])('stays consistent, private and recoverable whatever is pressed: %i players (trio: %s) %s', (players, trio, scenario) => {
    const t = Table.open(players, { trio, scenario, rounds: scenario ? 6 : 12, seed: players + Number(trio) });
    t.keepBetting = true;
    if (scenario?.includes('auction')) {
      // Its first team takes the card that the scenario is about.
      t.roll();
      if (t.pub.choice?.kind === 'walk') t.answer('walk');
      t.answer('pick/0');
      t.answer('keep');
    }
    let n = 0;
    const met = anything(t, 7 * players, (now) => {
      const { play, pub } = now;
      expect(new Set(uids(now)).size).toBe(uids(now).length);
      for (const bag of play.inv.bags) expect(bag.length).toBeLessThanOrEqual(ITEM_RULES.bagSize);
      expect(Math.min(...pub.teams.map((x) => x.stars))).toBeGreaterThanOrEqual(0);
      // Only a Duel brings debt, and never more than ten.
      expect(Math.min(...pub.teams.map((x) => x.coins))).toBeGreaterThanOrEqual(CASINO_RULES.debtFloor);
      // At most two regional effects of each region, none twice, and none past its time.
      const { effects } = pub.board!;
      expect(new Set(effects.map((e) => e.kind)).size).toBe(effects.length);
      for (const region of ['east', 'west', 'hub'] as const) expect(effects.filter((e) => EVENTS[e.kind].region === region).length).toBeLessThanOrEqual(region === 'hub' ? 0 : REGION_RULES.slots);
      if (pub.turn) for (const e of effects) expect(e.until).toBeGreaterThanOrEqual(pub.turn.turnId);
      for (const x of pub.teams) expect([-3, 0, 3]).toContain(x.shopChange);
      // What screens replay always ends where the match really is.
      if (pub.turn) {
        const sorted = (x: ReturnType<typeof sceneNow>) => ({ ...x, board: { ...x.board, locked: [...x.board.locked].sort() } });
        expect(sorted(pub.turn.events.reduce((scene, e) => applyEvent(scene, e, pub.turn!.pawn), pub.turn.before))).toEqual(sorted(sceneNow(play)));
      }
      // Neither the Boss's cards, nor whether anybody has bid.
      if (play.boss) expect(JSON.stringify([pub.choice, ...pub.players.map((p) => now.me(p.id).choice)])).not.toContain('faces');
      if (play.auction) expect([pub.auction, JSON.stringify(pub).includes('"penalty"')]).toEqual([{ id: `${pub.turn!.turnId}/auction`, left: null }, false]);
      // Nothing private in what everyone gets, or on anyone else's phone.
      const keys = new Set<string>();
      JSON.stringify(pub, (k, v) => (keys.add(k), v));
      for (const secret of ['uid', 'bags', 'traps', 'capsules', 'compass', 'secrets', 'offers', 'coupon', 'sends', 'lapses', 'usable', 'sending', 'bagLog', 'seats', 'passed', 'offer', 'inv', 'visit', 'draws', 'prepared', 'streams', 'lost', 'back', 'encounter', 'raiser', 'safe', 'formats', 'drains', 'slips', 'holds', 'free', 'reserved', 'mine', 'quiet', 'without', 'results', 'unit']) expect(keys).not.toContain(secret);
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
    // Rarer, and tried one by one in casino.test.ts and encounters.test.ts.
    for (const kind of ['rival', 'stake', 'raise', 'reply', 'solo', 'bet', 'cancelBet', 'bossCard', 'bossSwitch', 'reel from', 'reel exchange', 'reel to', 'nominate']) expect(seen[kind] ?? 0, kind).toBeGreaterThanOrEqual(5);
    for (const kind of ['invite', 'vault', 'swap', 'again', 'refund', 'credit', 'places', 'remote', 'room', 'auction', 'bid']) expect(seen[kind] ?? 0, kind).toBeGreaterThanOrEqual(1);
  });

  it.each(ROSTERS)('finishes without anyone touching an item: %i players (trio: %s)', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 40, seed: 4 });
    const spins = new Set<number>();
    const gives = (e: TurnEvent) => (e.type === 'fortune' && e.luck === 'lucky' && e.spun === 'item' && !e.why) || (e.type === 'trickster' && e.got === 'mystery');
    anything(t, 1, (now) => now.pub.turn?.events.some(gives) && spins.add(now.pub.turn!.turnId), false);
    // Solo challenges still pay with some, and so do the Lucky wheel and the Trickster, one at a time. Nothing else does.
    const won = t.play.contests.reduce((n, c) => n + (c.type === 'solo' && c.won && c.prize!.kind === 'item' ? c.prize!.amount : 0), 0);
    expect(t.play.inv.made).toBeLessThanOrEqual(won + spins.size);
    expect(t.play.ledger.entries.some((e) => e.reason === 'shop')).toBe(false);
  }, 30_000);

  /** What the host stepped in for, over all of the next matches. */
  const helped: Record<string, number> = {};
  it.each(ROSTERS)('can always be brought to its end by the host and whoever is left, using only what the TV offers: %i players (trio: %s)', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 30, seed: 3 * players + Number(trio), scenario: 'bags' });
    t.keepBetting = true;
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
      if (stuck?.what === 'contest') {
        // Both sides of a Duel can be away. Time to bet waits until the host goes on.
        expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
        expect(host({ type: 'playWithout', bettingId: t.pub.betting!.id, playerIds: t.pub.waitingFor })).toEqual(ok);
        expect(t.pub.recovery).toEqual([]);
        helped.contest = (helped.contest ?? 0) + 1;
        continue;
      }
      if (stuck?.what === 'auction') {
        // Every team that has nobody left keeps the clock from running, until the host goes on without them.
        expect(s.endsAt).toBeNull();
        expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
        expect(host({ type: 'bidWithout', auctionId: s.auction!.id, playerIds: s.waitingFor })).toEqual(ok);
        expect(t.pub.recovery).toEqual([]);
        helped.auction = (helped.auction ?? 0) + 1;
        continue;
      }
      // Anyone on a team may name who stops the last reel, so if they are all gone it waits for any of them.
      if (s.choice?.kind !== 'nominate') expect(more).toBeUndefined();
      const { turnId } = s.turn ?? {};
      if (!stuck) {
        // Nothing the host could press for a missing player is right now.
        if (s.phase === 'awaitRoll') expect(host({ type: 'rollFor', turnId, extra: s.turn!.again })).toMatchObject({ ok: false });
        if (t.m.decisionId) expect(host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId })).toMatchObject({ ok: false });
      } else if (stuck.what === 'roll') {
        if (t.m.decisionId) throw new Error('something comes before the roll');
        expect(host({ type: 'rollFor', turnId, extra: s.turn!.again })).toEqual(ok);
        helped.roll = (helped.roll ?? 0) + 1;
        continue;
      } else {
        if (s.phase === 'awaitRoll') expect(host({ type: 'rollFor', turnId, extra: s.turn!.again })).toEqual({ ok: false, error: 'item_waiting' });
        const allowed = host({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
        expect(allowed).toEqual(stuck.helpers.length ? ok : { ok: false, error: s.choice?.kind === 'nominate' && !t.play.offer ? 'must_wait' : 'no_teammate' });
        if (!allowed.ok) {
          // Nobody can step in, so it waits for the player.
          expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
          set(stuck.playerId, true);
          helped.waited = (helped.waited ?? 0) + 1;
          continue;
        }
        const by = pick(stuck.helpers);
        const { id, kind, options } = t.me(by).choice!;
        expect(kind === 'reel' ? t.try(by, { type: 'stopReel', reelId: id, at: t.m.clock }) : t.say(by, pick(options))).toEqual(ok);
        const what = stuck.what === 'team' ? 'transfer' : kind;
        helped[what] = (helped[what] ?? 0) + 1;
        continue;
      }
      const people = t.pub.players.filter((p) => p.connected).map((p) => ({ id: p.id, me: t.me(p.id) }));
      const asked = people.filter((p) => p.me.choice);
      const senders = people.filter((p) => p.me.actions.includes('sendItem'));
      if (s.choice?.kind === 'reel') t.step();
      else if (asked.length) {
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
    for (const kind of ['roll', 'waited', 'star', 'lever', 'route', 'walk', 'shop', 'item', 'transfer', 'wager', 'contest', 'reel']) expect(helped[kind] ?? 0, `${kind} in ${JSON.stringify(helped)}`).toBeGreaterThanOrEqual(3);
  });

  it('money adds up and nothing is settled twice', () => {
    let bets = 0;
    for (const [players, trio] of ROSTERS) {
      const t = Table.open(players, { trio, rounds: 10, seed: players, scenario: players % 2 ? 'attacks' : 'solo' });
      t.keepBetting = true;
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
      expect(t.play.ledger.holds).toEqual({});
      bets += entries.filter((e) => e.reason === 'bet').length;
    }
    expect(bets).toBeGreaterThan(20);
  }, 60_000);
});
