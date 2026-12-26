import { describe, expect, it } from 'vitest';
import { moveAt, pawnControllers } from '../src/engine/foundation/schedule';
import { START, STOPS } from '../src/shared/board';
import { ITEM, ITEMS, type ShopId } from '../src/shared/items';
import { into, kinds, ROSTERS, setUp, Table } from './table';

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
const WEST = STOPS.find((x) => x.id === 'westShop')!;

/** Rolls so that the pawn stands beside a shop with steps to go. The shelf holds exactly `shelf`. */
function atShop(shelf: [item: number, left: number | null][], { bag = [], mate = [], shop = 'westShop', face = 3, ...rest }: { bag?: number[]; mate?: number[]; shop?: ShopId; face?: number } & Partial<Parameters<typeof setUp>[0]> = {}) {
  const { from } = STOPS.find((x) => x.id === shop)!;
  const base = setUp({ at: from, face, star: 't7', cash: 30, ...rest });
  const { pawn } = base.pub.turn!;
  const t = base.with(({ inv }) => void (inv.shelves[shop] = shelf.map(([id, left]) => ({ id, left })))).carrying({ [pawn]: bag, [pawn ^ 1]: mate });
  t.roll();
  if (t.pub.choice?.kind === 'walk') t.answer('walk');
  return t;
}
const shelfOf = (t: Table, shop: ShopId) => t.pub.shops.find((x) => x.shop === shop)!.items;
const cash = (t: Table) => t.pub.teams[t.pub.turn!.team].coins;

describe('visiting a shop', () => {
  it.each(['westShop', 'eastShop', 'southShop'] as const)('%s opens on its own stretch, takes no step, and the same roll goes on', (shop) => {
    const { from, to } = STOPS.find((x) => x.id === shop)!;
    const t = atShop([[ITEM.stride, null]], { shop, face: 2 });
    expect(t.pub).toMatchObject({ phase: 'choice', choice: { kind: 'shop', shop, playerId: t.mover }, turn: { roll: 2, stepsLeft: 2 }, waitingFor: [t.mover] });
    expect(t.pub.teams[t.pub.turn!.team].pawns[t.pub.turn!.pawn & 1].space).toBe(from);
    t.answer('leave');
    expect(t.events.flatMap((e) => (e.type === 'step' ? [e.to] : []))[0]).toBe(to);
    expect(kinds(t.events).filter((k) => k === 'shop')).toHaveLength(1);
    expect(cash(t)).toBeGreaterThanOrEqual(27);
  });

  it('is visited by a pawn that reaches it mid-walk, and not by one that stops beside it', () => {
    const before = into(WEST.from);
    const passing = setUp({ at: before, face: 2, star: 't7', cash: 30 });
    passing.roll();
    if (passing.pub.choice?.kind === 'lever' || passing.pub.choice?.kind === 'route') passing.answer(passing.pub.choice.kind === 'route' ? WEST.from : 'pass');
    expect(passing.pub).toMatchObject({ choice: { kind: 'shop' }, turn: { stepsLeft: 1 } });
    const stopping = setUp({ at: before, face: 1, star: 't7', cash: 30 });
    stopping.roll();
    expect(kinds(stopping.events)).not.toContain('shop');
  });

  it('charges, stocks and hands over once, then lets the team go on shopping', () => {
    const t = atShop([[ITEM.stride, null], [ITEM.brakes, 2], [ITEM.gust, 1]]);
    const { pawn } = t.pub.turn!;
    t.show();
    const first = t.me(t.mover).choice!;
    expect(t.try(t.mover, { type: 'answer', choiceId: first.id, option: `buy/${ITEM.gust}` })).toEqual(ok);
    expect(cash(t)).toBe(30 - 8);
    expect(t.bag(pawn)).toEqual([ITEM.gust]);
    expect(shelfOf(t, 'westShop')).toContainEqual({ item: ITEM.gust, left: 0 });
    // A second press of the same button is about the shop as it was.
    t.show();
    expect(t.try(t.mover, { type: 'answer', choiceId: first.id, option: `buy/${ITEM.brakes}` })).toEqual(no('stale'));
    // Sold out, though there is money.
    expect(t.say(t.mover, `buy/${ITEM.gust}`)).toEqual(no('invalid_option'));
    for (const id of [ITEM.brakes, ITEM.brakes]) expect(t.say(t.mover, `buy/${id}`)).toEqual(ok);
    expect(cash(t)).toBe(30 - 8 - 3 - 3);
    expect(t.bag(pawn)).toEqual([ITEM.gust, ITEM.brakes, ITEM.brakes]);
    expect(t.pub.turn!.stepsLeft).toBe(3);
    t.answer('leave');
    expect(t.pub.turn!.stepsLeft).toBeLessThan(3);
    expect(t.play.ledger.entries.filter((e) => e.reason === 'shop').map((e) => e.amount)).toEqual([8, 3, 3]);
    expect(t.pub.log).toEqual(expect.arrayContaining([expect.stringContaining('bought Gust for 8 coins')]));
  });

  it('shows what the team cannot pay for, and refuses it', () => {
    const t = atShop([[ITEM.stride, null], [ITEM.loadedDice, 1]], { cash: 6 });
    t.show();
    const choice = t.me(t.mover).choice!;
    expect(choice).toMatchObject({ kind: 'shop', offers: [{ item: ITEM.stride, price: 4 }, { item: ITEM.loadedDice, price: 15 }], options: ['buy/0', 'leave'] });
    const before = t.m.checkpoint();
    expect(t.say(t.mover, `buy/${ITEM.loadedDice}`)).toEqual(no('invalid_option'));
    expect(t.m.checkpoint()).toEqual(before);
    // With nothing left that it can pay for, the pawn walks on by itself.
    t.answer('buy/0');
    expect(t.pub.choice?.kind).not.toBe('shop');
  });

  it('does not stop anyone who could buy nothing', () => {
    const t = atShop([[ITEM.stride, null]], { cash: 3 });
    expect(t.events).toContainEqual({ type: 'shop', shop: 'westShop', open: false });
    expect(t.pub.choice?.kind).not.toBe('shop');
  });

  it('a Loyalty Card in the pawn’s own bag takes 4 off one item, and frees its slot', () => {
    const t = atShop([[ITEM.gust, 2], [ITEM.loyaltyCard, 2]], { bag: [ITEM.loyaltyCard, ITEM.shield, ITEM.shield] });
    const { pawn } = t.pub.turn!;
    t.show();
    expect(t.me(t.mover).choice).toMatchObject({ coupon: true, offers: [{ price: 4 }, { price: 0 }] });
    // Buying needs no replacement, because the card leaves the full bag.
    t.answer(`buy/${ITEM.gust}`);
    expect(t.bag(pawn)).toEqual([ITEM.shield, ITEM.shield, ITEM.gust]);
    expect(cash(t)).toBe(26);
    t.show();
    expect(t.me(t.mover).choice).toMatchObject({ coupon: false, offers: [{ price: 8 }, { price: 3 }] });
  });

  it('a full bag throws one item out as part of the purchase, or nothing changes', () => {
    const t = atShop([[ITEM.gust, 2]], { bag: [ITEM.shield, ITEM.payday, ITEM.rainBoots] });
    const { pawn } = t.pub.turn!;
    const uids = t.play.inv.bags[pawn].map((c) => c.uid);
    t.show();
    expect(t.me(t.mover).choice!.options).toEqual([...uids.map((u) => `buy/${ITEM.gust}/${u}`), 'leave']);
    const before = t.m.checkpoint();
    expect(t.say(t.mover, `buy/${ITEM.gust}`)).toEqual(no('invalid_option'));
    expect(t.say(t.mover, `buy/${ITEM.gust}/999`)).toEqual(no('invalid_option'));
    expect(t.m.checkpoint()).toEqual(before);
    t.answer(`buy/${ITEM.gust}/${uids[1]}`);
    expect(t.bag(pawn)).toEqual([ITEM.shield, ITEM.rainBoots, ITEM.gust]);
    expect(cash(t)).toBe(22);
  });

  it('holds back items that could never be used, near the end', () => {
    const t = atShop([[ITEM.timeCapsule, 2], [ITEM.stride, null]], { round: 17 });
    t.show();
    expect(t.me(t.mover).choice).toMatchObject({ offers: [{ item: ITEM.stride }] });
    expect(t.say(t.mover, `buy/${ITEM.timeCapsule}`)).toEqual(no('invalid_option'));
  });

  it('a save that fails takes nothing', () => {
    const t = atShop([[ITEM.stride, null]]);
    t.show();
    const before = t.m.checkpoint();
    const command = { commandId: 'once', command: { type: 'answer', choiceId: t.me(t.mover).choice!.id, option: 'buy/0' } };
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    expect(t.m.playerCommand(t.mover, command, t.m.clock)).toMatchObject({ ok: false });
    expect(t.m.checkpoint()).toEqual(before);
    t.m.onSave = null;
    expect(t.m.playerCommand(t.mover, command, t.m.clock)).toEqual(ok);
    const after = t.m.checkpoint();
    // The same command again is the same purchase.
    expect(t.m.playerCommand(t.mover, command, t.m.clock)).toMatchObject({ ok: true, duplicate: true });
    expect(t.m.checkpoint().play).toEqual(after.play);
  });

  it('new stock comes in for everyone every four rounds', () => {
    const t = Table.open(4, { rounds: 20 });
    const seen: string[] = [];
    while (t.pub.phase !== 'finished') {
      if (t.pub.phase === 'awaitRoll' && t.pub.turn!.team === t.play.opening.order[0]) {
        seen[t.pub.round] = JSON.stringify(t.pub.shops.map((x) => x.items.map((i) => i.item)));
        expect(t.pub.newStock).toBe(t.pub.round > 16 ? null : Math.ceil(t.pub.round / 4) * 4 + 1);
      }
      t.step();
    }
    for (let round = 2; round <= 20; round++) expect(seen[round] === seen[round - 1]).toBe(round % 4 !== 1);
  });
});

describe('Item spaces', () => {
  const landed = (bag: number[] = [], round = 1) => {
    const base = setUp({ at: into('p35'), face: 1, star: 't7', round });
    const t = base.carrying({ [base.pub.turn!.pawn]: bag });
    t.roll();
    if (t.pub.choice?.kind === 'walk') t.answer('walk');
    if (t.pub.choice?.kind === 'route') t.answer('p35');
    return t;
  };
  it('offers three different items to the team only, and keeps one', () => {
    const t = landed();
    const { pawn, team } = t.pub.turn!;
    expect(t.pub.choice).toEqual({ kind: 'item', playerId: t.mover, playerIds: [t.mover], pawn, cover: false });
    t.show();
    const choice = t.me(t.mover).choice!;
    const items = choice.kind === 'item' ? choice.items : [];
    expect(new Set(items).size).toBe(3);
    expect(t.say(t.mover, `take/${ITEMS.find((i) => !items.includes(i.id))!.id}`)).toEqual(no('invalid_option'));
    t.answer(`take/${items[1]}`);
    expect(t.bag(pawn)).toEqual([items[1]]);
    expect(t.events.at(-1)).toEqual({ type: 'gain', item: null });
    expect(t.pub.log.at(-1)).toBe(`${t.pub.teams[team].name} picked up an item`);
    expect(t.pub.phase).toBe('handoff');
  });
  it('may be left, or fitted into a full bag', () => {
    const t = landed([ITEM.shield, ITEM.shield, ITEM.shield]);
    const { pawn } = t.pub.turn!;
    t.show();
    const { options } = t.me(t.mover).choice!;
    expect(options).toHaveLength(10);
    const left = t.with(() => {});
    left.answer('pass');
    expect(left.bag(pawn)).toEqual([ITEM.shield, ITEM.shield, ITEM.shield]);
    t.answer(options[0]);
    expect(t.bag(pawn)).toEqual([ITEM.shield, ITEM.shield, Number(options[0].split('/')[1])]);
  });
});

describe('passing items over (Q250)', () => {
  const pair = (mine: number[], theirs: number[], rest: Partial<Parameters<typeof setUp>[0]> = {}) => {
    const base = setUp({ at: START, face: 1, star: 't7', ...rest });
    const { pawn } = base.pub.turn!;
    const t = base.carrying({ [pawn]: mine, [pawn ^ 1]: theirs });
    return { t, pawn, mate: pawn ^ 1, other: t.owner(pawn ^ 1) };
  };
  const FULL = [ITEM.shield, ITEM.payday, ITEM.rainBoots];

  it.each(ROSTERS)('gives each bag to the right player on every turn: %i players (trio: %s)', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 6 });
    while (t.pub.phase !== 'finished') {
      if (!t.pub.turn) {
        t.step();
        continue;
      }
      const { turnId, team, pawn } = t.pub.turn;
      const { opening, seats } = t.play;
      for (const p of t.pub.players) {
        const me = t.me(p.id);
        expect(me.bags.map((b) => b.pawn)).toEqual(t.pub.teams[p.team!].pawns.map((x) => x.id));
        const by = pawnControllers(opening, turnId, p.team!);
        for (const b of me.bags) expect(b.playerId).toBe(seats[by[b.pawn] - 1]);
      }
      if (t.pub.phase === 'awaitRoll') {
        expect(t.owner(pawn)).toBe(t.mover);
        const size = t.pub.teams[team].members.length;
        // Alone, one player decides for both bags. Otherwise it's always two people.
        expect(t.owner(pawn ^ 1) === t.mover).toBe(size === 1);
        expect(moveAt(opening, turnId).pawn).toBe(pawn);
      }
      t.step();
    }
  });

  it('goes straight into a free slot, either way, and stays the same copy', () => {
    const { t, pawn, mate, other } = pair([ITEM.stride], [ITEM.gust]);
    const [mine] = t.play.inv.bags[pawn];
    expect(t.send(pawn, ITEM.stride)).toEqual(ok);
    expect(t.play.inv.bags[mate]).toContainEqual(mine);
    expect(t.send(mate, ITEM.gust, other)).toEqual(ok);
    expect(t.bag(pawn)).toEqual([ITEM.gust]);
    expect(t.pub.phase).toBe('awaitRoll');
    // After rolling as well.
    t.roll();
    if (t.pub.choice) t.answer('walk');
    expect(t.pub.phase).toBe('handoff');
    expect(t.send(mate, ITEM.stride, other)).toEqual(ok);
    expect(t.bag(pawn)).toEqual([ITEM.gust, ITEM.stride]);
  });

  it('is refused from someone else’s bag, from a rival, and for a copy that is gone', () => {
    const { t, pawn, mate, other } = pair([ITEM.stride], [ITEM.gust]);
    expect(t.send(pawn, ITEM.stride, other)).toEqual(no('not_your_bag'));
    expect(t.send(mate, ITEM.gust, t.mover)).toEqual(no('not_your_bag'));
    const rival = t.pub.players.find((p) => p.team !== t.pub.turn!.team)!.id;
    expect(t.send(pawn, ITEM.stride, rival)).toEqual(no('not_your_bag'));
    expect(t.try(t.mover, { type: 'sendItem', turnId: t.pub.turn!.turnId, from: pawn, uid: 999 })).toEqual(no('not_held'));
    expect([t.bag(pawn), t.bag(mate)]).toEqual([[ITEM.stride], [ITEM.gust]]);
  });

  it('a full bag needs its own controller, and nothing moves or happens until then', () => {
    const { t, pawn, mate, other } = pair([ITEM.stride], FULL);
    const was = t.play.inv.bags;
    expect(t.send(pawn, ITEM.stride)).toEqual(ok);
    expect(t.play.inv.bags).toEqual(was);
    const question = t.me(other).choice!;
    expect(question).toMatchObject({ kind: 'transfer', item: ITEM.stride, from: pawn, playerId: other });
    expect(t.me(t.mover)).toMatchObject({ actions: ['withdraw'], sending: { item: ITEM.stride, playerId: other } });
    // Nothing tells the rest of the room.
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', choice: null, waitingFor: [t.mover] });
    for (const p of t.pub.players.filter((x) => x.team !== t.pub.turn!.team)) expect(t.me(p.id)).toMatchObject({ choice: null, sending: null });
    const { turnId } = t.pub.turn!;
    for (const command of [{ type: 'roll', turnId }, { type: 'useItem', turnId, uid: was[pawn][0].uid, target: '' }, { type: 'sendItem', turnId, from: pawn, uid: was[pawn][0].uid }])
      expect(t.try(t.mover, command)).toEqual(no('item_waiting'));
    expect(t.try(t.mover, { type: 'answer', choiceId: question.id, option: `swap/${was[mate][0].uid}` })).toEqual(no('not_your_choice'));

    const declined = t.with(() => {});
    expect(declined.say(other, 'decline')).toEqual(ok);
    expect(declined.play.inv).toEqual(t.play.inv);
    expect(declined.pub.phase).toBe('awaitRoll');

    const accepted = t.with(() => {});
    expect(accepted.say(other, `swap/${was[mate][1].uid}`)).toEqual(ok);
    expect(accepted.play.inv.bags[mate]).toEqual([was[mate][0], was[mate][2], was[pawn][0]]);
    expect(accepted.bag(pawn)).toEqual([]);
    expect(accepted.try(other, { type: 'answer', choiceId: question.id, option: 'decline' })).toEqual(no('stale'));

    expect(t.try(t.mover, { type: 'withdraw', choiceId: question.id })).toEqual(ok);
    expect(t.play.inv.bags).toEqual(was);
    expect(t.try(other, { type: 'answer', choiceId: question.id, option: 'decline' })).toEqual(no('stale'));
  });

  it('a solo player answers for the other bag too', () => {
    const { t, pawn, mate } = pair([ITEM.stride], FULL, { players: 3, team: 1 });
    expect(t.owner(mate)).toBe(t.mover);
    const { uid } = t.play.inv.bags[mate][0];
    expect(t.send(pawn, ITEM.stride)).toEqual(ok);
    expect(t.say(t.mover, `swap/${uid}`)).toEqual(ok);
    expect(t.bag(mate)).toEqual([ITEM.payday, ITEM.rainBoots, ITEM.stride]);
  });

  it('works while shopping, and an answer to the shop as it was no longer counts', () => {
    const t = atShop([[ITEM.gust, 2]], { bag: FULL, mate: [ITEM.loyaltyCard] });
    const { pawn } = t.pub.turn!;
    const other = t.owner(pawn ^ 1);
    t.show();
    const { id, options } = t.me(t.mover).choice!;
    expect(t.send(pawn, ITEM.shield)).toEqual(ok);
    expect(t.try(t.mover, { type: 'answer', choiceId: id, option: options[0] })).toEqual(no('stale'));
    expect(t.me(t.mover).choice!.options).toEqual([`buy/${ITEM.gust}`, 'leave']);
    expect(t.send(pawn ^ 1, ITEM.loyaltyCard, other)).toEqual(ok);
    expect(t.me(t.mover).choice).toMatchObject({ coupon: true, offers: [{ price: 4 }] });
    // Nobody can shop while an item waits for room.
    t.with(() => {});
    const full = t.carrying({ [pawn]: FULL, [pawn ^ 1]: [ITEM.stride] });
    full.show();
    expect(full.send(pawn ^ 1, ITEM.stride, other)).toEqual(ok);
    expect(full.me(full.mover).choice).toMatchObject({ kind: 'transfer', playerId: full.mover });
    expect(full.say(full.mover, 'decline')).toEqual(ok);
    expect(full.me(full.mover).choice).toMatchObject({ kind: 'shop' });
  });

  it('holds the handoff until it is answered, then gives the full five seconds again', () => {
    const { t, pawn, other } = pair([ITEM.payday], FULL, { at: into('p31') });
    t.roll();
    if (t.pub.choice) t.answer('p31');
    expect(t.pub.phase).toBe('handoff');
    expect(t.send(pawn, ITEM.payday)).toEqual(ok);
    expect(t.pub.endsAt).toBeNull();
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect(t.try(t.mover, { type: 'endTurn', turnId: t.pub.turn!.turnId })).toEqual(no('item_waiting'));
    const back = t.restarted();
    expect(back.play.offer).toEqual(t.play.offer);
    expect(back.say(other, 'decline')).toEqual(ok);
    expect(back.pub.endsAt).toBe(back.m.clock + 5000);
  });

  it('is over with the turn, and while someone is defending', () => {
    const { t, pawn } = pair([ITEM.deadWeight, ITEM.stride], []);
    const target = t.pub.teams.find((x) => x.name !== t.pub.teams[t.pub.turn!.team].name)!.pawns[0].id;
    expect(t.use(ITEM.deadWeight, `pawn/${target}`)).toEqual(ok);
    expect(t.pub.choice?.kind).toBe('defend');
    expect(t.send(pawn, ITEM.stride)).toEqual(no('not_now'));
  });

  it('says it is waiting for a missing controller only when the match is stuck on them', () => {
    const { t, pawn, other } = pair([ITEM.stride], FULL);
    t.send(pawn, ITEM.stride);
    t.m.setPlayerConnected(other, false, t.m.clock);
    expect(t.pub.waitingFor).toEqual([other]);
    // Q372 is not approved, so nobody else may answer, and the host has nothing to allow.
    expect(t.m.hostCommand({ commandId: 'help', command: { type: 'letTeammateAnswer', turnId: t.pub.turn!.turnId } }, t.m.clock)).toMatchObject({ ok: false });
    expect(t.try(t.mover, { type: 'withdraw', choiceId: t.me(t.mover).sending!.choiceId })).toEqual(ok);
  });
});
