import { expect, onTestFinished } from 'vitest';
import { towardsStar } from '../scripts/steer';
import { stream } from '../src/engine/foundation/streams';
import { MatchEngine, type MatchInput, type MatchState } from '../src/engine/match';
import type { MatchGame } from '../src/engine/minigames';
import { choiceId as idOf, sceneNow } from '../src/engine/play';
import type { Outcome } from '../src/shared/betting';
import { cellAt, CHANCE_RULES } from '../src/shared/chance';
import { exitsFrom, SPACES, START, STOPS, type SpaceId } from '../src/shared/board';
import { FORTUNE_LIST, FORTUNES, type Fortune } from '../src/shared/fortune';
import type { ShopId } from '../src/shared/items';
import type { TurnEvent } from '../src/shared/turnEvents';

/** Helpers for tests that play a greybox match in memory. */

export const ROSTERS: [number, boolean][] = [[3, false], [4, false], [5, false], [6, false], [7, false], [7, true], [8, false], [9, false], [9, true], [10, false]];

/** Lets the time to bet run out, and the bets be shown, up to the result. Does nothing while no bets are open. */
export function closeBetting(m: MatchEngine) {
  while (m.publicState().phase === 'betting') m.tick(m.publicState().endsAt!);
}
/** The same for a Boss Auction. */
export function closeAuction(m: MatchEngine) {
  while (m.publicState().phase === 'auction') m.tick(m.publicState().endsAt!);
}

/** One match in memory, with every accepted input kept as a journal would. */
export class Table {
  private ids = 0;
  /**
   * Most tests are about what comes before or after betting, so it closes at once with whatever has been bet. Tests about
   * betting itself set this, and then it stays open until they say so.
   */
  keepBetting = false;
  saved: { input: MatchInput; after: MatchState }[] = [];
  constructor(readonly m: MatchEngine, readonly games: MatchGame[] = []) {
    m.onSave = (input, after) => void this.saved.push(structuredClone({ input, after }));
  }
  static open(players = 4, { trio = false, rounds = 40, seed = 1, scenario, games }: { trio?: boolean; rounds?: number; seed?: number; scenario?: string; games?: MatchGame[] } = {}): Table {
    const t = new Table(new MatchEngine({ roomCode: 'TEST', seed, scenario, games }), games);
    t.m.setHostConnected(true, 1);
    for (let i = 1; i <= players; i++) t.m.addPlayer(`P${i}`, 1, `t${i}`);
    t.host({ type: 'setMatch', settings: { trio, length: 'custom', customRounds: rounds } });
    const { drawId } = t.pub;
    t.host({ type: 'startDraw', drawId });
    for (let spin = 1; spin <= players; spin++) t.host({ type: 'spin', drawId, spin });
    t.host({ type: 'startIntro', drawId });
    t.host({ type: 'startOpening' });
    while (t.pub.phase === 'opening') {
      const id = t.pub.waitingFor[0];
      t.phone(id, { type: 'openingRoll', die: t.m.privateState(id)!.openingDie });
    }
    t.host({ type: 'startRounds' });
    return t;
  }
  /** The same match with its saved state changed, to set up a situation directly. */
  with(change: (play: NonNullable<MatchState['play']>, s: MatchState) => void): Table {
    const state = this.m.checkpoint();
    change(state.play!, state);
    return Object.assign(new Table(new MatchEngine({ roomCode: 'TEST', seed: state.seed, state, games: this.games }), this.games), { keepBetting: this.keepBetting });
  }
  /** As after a crash: reloaded from text, everyone back, and the host has confirmed. */
  restarted(): Table {
    const t = Object.assign(new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(this.m.checkpoint())), games: this.games }), this.games), { keepBetting: this.keepBetting });
    t.m.apply({ kind: 'recovered', now: t.m.clock });
    t.m.setHostConnected(true, t.m.clock);
    for (const p of t.pub.players) t.m.setPlayerConnected(p.id, true, t.m.clock);
    expect(t.pub).toMatchObject({ paused: true, pauseReason: 'recovered' });
    t.host({ type: 'resume' });
    return t;
  }
  get pub() {
    return this.m.publicState();
  }
  get play() {
    return this.m.checkpoint().play!;
  }
  get mover() {
    return this.pub.turn!.activePlayerId;
  }
  get events(): TurnEvent[] {
    return this.pub.turn!.events;
  }
  host(command: object) {
    expect(this.m.hostCommand({ commandId: `h${++this.ids}/${this.m.version}`, command }, this.m.clock)).toEqual({ ok: true });
  }
  try(id: string, command: object) {
    const result = this.m.playerCommand(id, { commandId: `c${++this.ids}/${this.m.version}`, command }, this.m.clock);
    if (!this.keepBetting) this.closeBetting();
    return result;
  }
  /** Lets the time to bet run out, and the bets be shown, up to the result. */
  closeBetting() {
    if (this.pub.phase === 'betting' && this.pub.endsAt === null) this.host({ type: 'playWithout', bettingId: this.pub.betting!.id, playerIds: this.pub.waitingFor });
    closeBetting(this.m);
  }
  /** Bets for this player as their phone would. */
  bet(id: string, outcome: Outcome, amount: number) {
    return this.try(id, { type: 'bet', bettingId: this.pub.betting?.id, outcome, amount });
  }
  cancel(id: string) {
    return this.try(id, { type: 'cancelBet', bettingId: this.pub.betting?.id });
  }
  phone(id: string, command: object) {
    expect(this.try(id, command)).toEqual({ ok: true });
  }
  me(id: string) {
    return this.m.privateState(id)!;
  }
  /** What this pawn carries, in order. */
  bag(pawn: number): number[] {
    return this.play.inv.bags[pawn].map((c) => c.id);
  }
  /** Whoever decides for this pawn's bag. */
  owner(pawn: number): string {
    return this.me(this.pub.teams[pawn >> 1].members[0]).bags.find((b) => b.pawn === pawn)!.playerId;
  }
  /** The same match with these items in these pawns' bags. */
  carrying(bags: Record<number, number[]>): Table {
    return this.with(({ inv }) => {
      for (const [pawn, ids] of Object.entries(bags)) inv.bags[Number(pawn)] = ids.map((id) => ({ uid: ++inv.made, id, since: 1 }));
    });
  }
  /** Uses an item from the moving pawn's bag. */
  use(id: number, target = '') {
    this.show();
    return this.try(this.mover, { type: 'useItem', turnId: this.pub.turn!.turnId, uid: this.play.inv.bags[this.pub.turn!.pawn].find((c) => c.id === id)?.uid, target });
  }
  send(from: number, id: number, by = this.owner(from)) {
    this.show();
    const { uid, sends } = this.me(this.owner(from)).bags.find((b) => b.pawn === from)!.items.find((i) => i.item === id)!;
    return this.try(by, { type: 'sendItem', turnId: this.pub.turn!.turnId, from, uid, sends });
  }
  /** Answers with whatever this player is being asked. */
  say(id: string, option: string) {
    this.show();
    return this.try(id, { type: 'answer', choiceId: this.me(id).choice?.id, option });
  }
  bid(id: string, amount: number) {
    return this.try(id, { type: 'bid', auctionId: this.pub.auction?.id, amount });
  }
  /** Lets the time to bid run out, up to where the match needs somebody. */
  closeAuction() {
    if (this.pub.phase === 'auction' && this.pub.endsAt === null) this.host({ type: 'bidWithout', auctionId: this.pub.auction!.id, playerIds: this.pub.waitingFor });
    closeAuction(this.m);
  }
  /** Stops the reel on this entry, by waiting until it shows. Without one it is stopped where it is. */
  stop(result?: number) {
    this.show();
    const { choice } = this.pub;
    if (choice?.kind !== 'reel') throw new Error('no reel is running');
    while (result !== undefined && choice.reel.cells[cellAt(choice.reel, this.m.clock)] !== result) this.m.tick(this.m.clock + CHANCE_RULES.stepMs);
    return this.try(choice.playerId, { type: 'stopReel', reelId: this.me(choice.playerId).choice!.id, at: this.m.clock });
  }
  /** Lets the screens finish showing the move so far. */
  show() {
    // Once the bets have been shown, the result comes by itself and has to be shown too.
    for (let readyAt; (readyAt = this.pub.turn?.readyAt); ) {
      this.m.tick(readyAt);
      if (!this.keepBetting) this.closeBetting();
    }
    if (!this.keepBetting) this.closeBetting();
  }
  roll() {
    this.show();
    this.phone(this.mover, { type: 'roll', turnId: this.pub.turn!.turnId, extra: this.pub.turn!.again });
  }
  answer(option: string) {
    this.show();
    this.phone(this.pub.choice!.playerId, { type: 'answer', choiceId: idOf(this.play), option });
  }
  /** The next obvious step. */
  step(option = towardsStar(this.pub)) {
    const { phase, turn, round } = this.pub;
    if (phase === 'scheduledGame') this.host({ type: 'finishRound', round });
    else if (phase === 'choice' && this.pub.choice!.kind === 'reel') expect(this.stop()).toEqual({ ok: true });
    else if (phase === 'choice') this.answer(option);
    else if (phase === 'awaitRoll') this.roll();
    else if (phase === 'betting') this.closeBetting();
    else if (phase === 'auction') this.closeAuction();
    else {
      this.show();
      this.phone(this.mover, { type: 'endTurn', turnId: turn!.turnId });
    }
  }
}

/** A position of the dice sequence that shows `face` next. */
export function valueFor(face: number, sides: number): number {
  for (let value = 0; ; value++) if (1 + Math.floor(stream({ dice: { value, draws: 0 } }, 'dice', 0)() * sides) === face) return value;
}

/** Puts the pawn that moves next on `at`, with the star on `star`, and makes the dice show `face`. */
export function setUp({ at, face, star = 'p60', next = 't5', cash = 15, board = {}, round = 1, players = 4, trio = false, team, turn, last = false }: { at: SpaceId; face: number; star?: SpaceId; next?: SpaceId; cash?: number; board?: object; round?: number; players?: number; trio?: boolean; team?: number; turn?: number; last?: boolean }): Table {
  const base = Table.open(players, { rounds: 20, trio });
  while (base.pub.round < round) base.step();
  // `team` is a team size: wait for the turn of a team like that.
  while (team && !(base.pub.phase === 'awaitRoll' && base.pub.teams[base.pub.turn!.team].members.length === team)) base.step();
  while (turn && !(base.pub.phase === 'awaitRoll' && base.pub.turn!.turnId === turn)) base.step();
  // Nobody moves after this turn.
  while (last && !(base.pub.phase === 'awaitRoll' && base.pub.turn!.turnId === 20 * base.pub.order.length)) base.step();
  return base.with((play, s) => {
    const { pawn } = base.pub.turn!;
    play.race.pawns[pawn] = at;
    Object.assign(play.race.board, { effects: [] }, board);
    Object.assign(play.race.star, { site: star, next, revealed: false, waiting: [] });
    play.price = 15;
    play.ledger.cash.fill(cash);
    // Duels, Solo challenges and the rest on the way here may have left something behind.
    const { bags, bonus, drains, slowed, backwards, missShop, shopChange } = play.inv;
    slowed.fill(false);
    backwards.fill(false);
    missShop.fill(false);
    shopChange.fill(0);
    play.surge = null;
    play.bounty = null;
    bags.forEach((bag) => (bag.length = 0));
    bonus.fill(0);
    drains.fill(null);
    play.ledger.creditUsed.fill(false);
    s.streams.dice = { value: valueFor(face, 6), draws: 0 };
    play.turn.before = sceneNow(play);
  });
}

/** Every answer the match would take from whoever is asked. */
export const answersTo = (t: Table): string[] => {
  const { choice } = t.pub;
  return choice ? t.m.privateState(choice.playerId)!.choice!.options : [];
};

export const kinds = (events: TurnEvent[]) => events.map((e) => (e.type === 'star' ? `star ${e.result}` : e.type));

/** Some space that leads to this one on the opening board. */
export const into = (space: SpaceId): SpaceId => SPACES.find((s) => exitsFrom({ quarter: 0, bridgeReversed: false, locked: [], effects: [] }, s).includes(space))!;

/** The moving pawn, its partner, and one rival team's two pawns with whoever decides for each. */
export function sides(t: Table) {
  const { pawn, team } = t.pub.turn!;
  const rival = t.pub.teams.findIndex((_, i) => i !== team);
  const [first, second] = t.pub.teams[rival].pawns.map((p) => p.id);
  return { pawn, team, mate: pawn ^ 1, rival, first, second, defender: t.owner(first), bench: t.owner(second) };
}
/** Someone about to roll `face` from Start, far from the star, holding `items`. */
export const holding = (items: number[], { face = 3, at = START, ...rest }: Partial<Parameters<typeof setUp>[0]> = {}) => {
  const t = setUp({ at, face, star: 't7', ...rest });
  return t.carrying({ [t.pub.turn!.pawn]: items });
};
/** A position of the sequence whose next number in [0, 1) falls in this range. */
export const draws = (t: Table, name: string, low: number, high: number) =>
  t.with((_, s) => {
    for (let value = 0; ; value++) {
      const next = stream({ x: { value, draws: 0 } }, 'x', 0)();
      if (next >= low && next < high) return void (s.streams[name] = { value, draws: 0 });
    }
  });
/** For the rest of this test the Lucky wheel mostly gives its extra roll, which takes a pawn further than anything else. */
export const oftenAgain = () => {
  const roll = FORTUNES.roll as { share: number };
  const { share } = roll;
  roll.share = 200;
  onTestFinished(() => void (roll.share = share));
};
/** The next spin of the Lucky or Unlucky wheel stops here. */
export const spinning = (t: Table, fortune: Fortune) => {
  const before = FORTUNE_LIST.slice(0, FORTUNE_LIST.indexOf(fortune)).reduce((sum, f) => sum + FORTUNES[f].share, 0);
  return draws(t, 'fortune', before / 100, (before + FORTUNES[fortune].share) / 100);
};
/** Rolls so that the pawn stands beside a shop with steps to go. The shelf holds exactly `shelf`. */
export function atShop(shelf: [item: number, left: number | null][], { bag = [], mate = [], shop = 'westShop', face = 3, ...rest }: { bag?: number[]; mate?: number[]; shop?: ShopId; face?: number } & Partial<Parameters<typeof setUp>[0]> = {}) {
  const { from } = STOPS.find((x) => x.id === shop)!;
  const base = setUp({ at: from, face, star: 't7', cash: 30, ...rest });
  const { pawn } = base.pub.turn!;
  const t = base.with(({ inv }) => void (inv.shelves[shop] = shelf.map(([id, left]) => ({ id, left })))).carrying({ [pawn]: bag, [pawn ^ 1]: mate });
  t.roll();
  if (t.pub.choice?.kind === 'walk') t.answer('walk');
  return t;
}

/** Plays a whole match by pressing anything that is allowed, and returns how often each thing happened. */
export function anything(t: Table, seed: number, check: (t: Table) => void = () => {}, active = true) {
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
      expect(t.try(user.id, { type: 'useItem', turnId: s.turn!.turnId, uid, target: pick(targets) })).toEqual({ ok: true });
      count('use');
    } else if (active && sender.length && !pick([0, 1, 2, 3])) {
      const { id, me } = pick(sender);
      const bag = pick(me.bags.filter((b) => b.playerId === id && b.items.length));
      const { uid, sends } = pick(bag.items);
      expect(t.try(id, { type: 'sendItem', turnId: s.turn!.turnId, from: bag.pawn, uid, sends })).toEqual({ ok: true });
      count(t.play.offer ? 'offer' : 'send');
    } else if (s.choice?.kind === 'reel') {
      // Any moment will do, within a few turns of the reel.
      t.m.tick(t.m.clock + pick(Array.from({ length: 97 }, (_, i) => 131 * i)));
      expect(t.stop()).toEqual({ ok: true });
      count(`reel ${s.choice.reel.name}`);
    } else if (s.phase === 'auction') {
      // A few bids and changes by anyone, and then time runs out.
      for (let n = active ? pick([0, 1, 2, 5, 9]) : 0; n > 0; n--) {
        const { id, me } = pick(people);
        expect(t.bid(id, pick([0, 1, 4, 9, me.auction!.most].filter((x) => x <= me.auction!.most)))).toEqual({ ok: true });
        count('bid');
        check(t);
      }
      t.m.tick(t.pub.endsAt!);
      count('auction');
    } else if (asked.length) {
      const { id, me } = pick(asked);
      const { options, kind } = me.choice!;
      const buying = options.filter((o) => /^(buy|take|block|swap)|^(bet\/\d+|credit\/\d+\/\d+)\/\d/.test(o));
      const option = !active ? (options.find((o) => ['pass', 'leave', 'walk', 'take', 'decline'].includes(o)) ?? pick(options)) : buying.length && pick([0, 1, 2]) ? pick(buying) : pick(options);
      expect(t.say(id, option)).toEqual({ ok: true });
      count(kind);
      if (t.events.some((e, i) => e.type === 'refund' && i >= s.turn!.events.length)) count('refund');
    } else if (s.phase === 'betting' && !s.betting!.bets) {
      // A few presses by anyone who may, and then time runs out.
      for (let n = active ? pick([0, 1, 2, 4, 6]) : 0; n > 0; n--) {
        const bettors = t.pub.players.filter((p) => t.me(p.id).actions.some((a) => a === 'bet' || a === 'cancelBet'));
        if (!bettors.length) break;
        const { id } = pick(bettors);
        const { options, mine } = t.me(id).bet!;
        const back = mine && (!options.length || pick([0, 1, 2]) === 0);
        expect(back ? t.cancel(id) : t.bet(id, pick([0, 1] as const), pick(options).amount)).toEqual({ ok: true });
        count(back ? 'cancelBet' : 'bet');
        check(t);
      }
      t.m.tick(t.pub.endsAt!);
    } else if (s.phase === 'betting') t.m.tick(s.endsAt!);
    else t.step();
  }
  return met;
}
