'use strict';
const assert = require('node:assert/strict');
const historical = require('./historical.cjs');
const { version, Streams, schedule, authority, Ledger } = require('./foundation.cjs');

const { finalRoll, uniform, Prices, Arrivals, resolveFuture, Regions } = require('./board.cjs');

const { Inventory } = require('./inventory.cjs');
const { strategies, shopVisit, freeChoice } = require('./policy.cjs');
const { Encounters } = require('./encounters.cjs');
const { scheduleGames, categories, standings, finish } = require('./competition.cjs');
const { activate } = require('./powers.cjs');

// Simulation only. Preserve the Round 38 walking loop and bot policy as controls.
function run(
  {
    players,
    rounds,
    seed,
    trio = false,
    regional = true,
    competition = null,
    encounters = !!competition,
    betting = true,
    strategy = encounters ? 'balanced' : null,
    scenario = null,
  },
  inputs = null,
) {
  const settings = { players, rounds, seed, trio, regional, scenario: structuredClone(scenario) };
  if (competition) {
    assert(encounters && typeof competition === 'object' && !Array.isArray(competition));
    assert(competition.stage7 === undefined || typeof competition.stage7 === 'boolean');
    if (competition.stage7) assert([1, 2].includes(competition.lab?.rise ?? 2));
    settings.competition = structuredClone(competition);
  }
  if (encounters) {
    assert(strategy && typeof betting === 'boolean');
    Object.assign(settings, { encounters, betting });
  }
  if (strategy !== null) {
    const styles = Array.isArray(strategy) ? strategy : [strategy];
    assert(styles.every((s) => strategies.includes(s)));
    settings.strategy = structuredClone(strategy);
  }
  // Scripted events and setup are explicit, replayable lab inputs, never bot knowledge.
  const setup = settings.scenario?.setup ?? {};
  const script = settings.scenario?.turns ?? {};
  const streams = new Streams();
  const calendar = schedule(settings, streams);
  const {
    aboard,
    rules,
    boards,
    kinds,
    rotateSpace,
    nearest,
    openingSites,
    initialSites,
    levers,
    stops,
    drawItems,
    drawReward,
    goods,
    signalSites,
    coinMultiplier,
    creditAllowed,
    encounterDeck,
    playVisit,
    rescueVisit,
    stockFor,
    sampleDecisions,
  } = historical(rounds);
  for (const turn of Object.keys(script))
    assert(calendar.turns[Number(turn) - 1], 'scenario turn outside match');
  const decisions = inputs ? null : sampleDecisions(seed);
  // Round 38 generated just five teams' worth of choices. Extend without
  // shifting its first five-team sample, including the second pass for extra steps.
  if (decisions && calendar.teams.length > 5) {
    const extra = new Streams().draw('policy', seed + 3461 + 500000);
    for (let t = 5 * rounds + 1; t <= calendar.turns.length; t++)
      for (let j = 1; j <= 15; j++) decisions[20 * t + j] = extra() < 0.5;
  }
  const log = [];
  function choice(move, key) {
    const value = inputs ? inputs[log.length] : { key, player: move.player, accept: !!decisions[key] };
    assert(
      value && value.key === key && value.player === move.player && typeof value.accept === 'boolean',
      'missing, stale or unauthorized input at turn ' + move.turn,
    );
    log.push({ ...value });
    return value.accept;
  }
  const teamTurns = calendar.teams.length,
    count = teamTurns * 2;
  const participants = calendar.teams.map((t) => t.controllers.length);
  const roundAt = (t) => calendar.turns[t - 1].round;
  const book = new Ledger(calendar, setup.cash ?? rules.start);
  const coins = book.cash,
    usedCredit = book.used;
  const frames = [],
    scores = coins.map(() => 0);
  const pos = Array.from({ length: count }, (_, i) => setup.pos?.[i] ?? 'start'),
    trails = pos.map((x) => [x]);
  const modifiers = Array(count).fill(0),
    visited = scores.map(() => ({}));
  assert(pos.every((x) => boards[0].edges[x]));
  const regions = new Regions(teamTurns);
  const prices = new Prices(
    setup.price ?? rules.price,
    competition?.stage7 ? (competition.lab?.rise ?? rules.rise) : rules.rise,
    teamTurns,
  );
  const arrivals = new Arrivals();
  const tripwires = pos.map(() => false);
  const radius = 4,
    boost = 6;
  const rng = streams.draw.bind(streams);
  const effectsDraw = rng('movementEffects', seed * 7919 + 617);
  const regionDraw = rng('regionalEvents', seed * 18233 + 181);
  const play = competition ? scheduleGames(book, rounds, rng, seed, competition) : null;
  const miniDraw = rng('games', 819329 + seed * 80369);
  const duelDraw = rng('duels', seed * 8713 + 2107),
    creditDraw = rng('credit', seed * 9907 + 989);
  const diversion = rng('routing', 451 + seed * 55507),
    luckDraw = rng('wheel', 90217 + seed * 1973);
  const dice = rng('dice', 1839632 + (seed + 34) * 997),
    deck = rng('stars', 329 + seed * 653);
  const encounterFor = encounterDeck(
    rng('encounters', 76234 + seed * 56879),
    rng('boss', seed * 987131 + 938713),
  );
  const casinoDraw = rng('casino', 781123 + seed * 17303);
  const itemDraw = rng('items', seed * 761 + 2359),
    extraDraw = rng('extra', seed * 3287 + 33);
  const runners = Array(teamTurns).fill(-1),
    secondGoals = Array(teamTurns).fill(null);
  let sites = initialSites.slice(),
    quarter = 0,
    goal = null,
    activation = 1;
  const opening = openingSites();
  let now = setup.now ?? opening[Math.floor(deck() * opening.length)];
  const packs = pos.map(() => []);
  const shopEffect = Array(teamTurns).fill(0),
    capped = Array(count).fill(false);
  let pickup;
  const inv = strategy ? new Inventory(calendar, book, packs, seed) : null;
  const side = encounters ? new Encounters(inv, scores, rng, seed, betting) : null;
  const lab = competition?.lab;
  if (lab) {
    side.lab = lab;
    if (lab.randomRound)
      side.roundDraw = rng(
        'payoutRounding',
        require('./encounters.cjs').initial(seed + 3000000, players * 2 + Number(trio), 9),
      );
    if (lab.form) side.form = new (require('./trial.cjs').Form)(lab);
  }
  if (competition) side.abstain = competition.abstain;
  const styles = Array.isArray(strategy) ? strategy : coins.map(() => strategy);
  assert.equal(styles.length, teamTurns);
  const powerDraw = inv && rng('powers', seed * 3719 + 522);
  const contest = inv && rng('itemContests', seed * 2687 + 217);
  if (inv) {
    for (const [i, bag] of Object.entries(setup.bags ?? {})) {
      assert(bag.length <= 3 && bag.every((id) => goods[id]));
      packs[i] = bag.slice();
      inv.times[i] = bag.map(() => 0);
    }
    if (setup.scores) {
      assert(
        setup.scores.length === teamTurns && setup.scores.every((n) => Number.isInteger(n) && n >= 0),
      );
      scores.splice(0, teamTurns, ...setup.scores);
    }
  }
  function context() {
    const { team, pawn } = inv.move;
    const distances = pos.map((x) => b.dist[x][now]);
    return {
      ...(styles[team] === 'selective'
        ? {
            held: [...packs[pawn], ...packs[pawn ^ 1]],
            roundsLeft: rounds - inv.move.round,
            privateKnown: shown || inv.peek.has(team),
            rivalsWithStars: scores.some((n, i) => i !== team && n > 0),
          }
        : {}),
      distances,
      distance: distances[pawn],
      other: distances[pawn ^ 1],
      behind: scores[team] < Math.max(...scores),
      cash: book.available(team),
      asking: prices.asking,
    };
  }

  function post(reason, from, to, amount, stake = 0, source = reason) {
    book.post({ id: [book.turn, source].join('/'), reason, from, to, amount, stake });
  }
  function bank(reason, team, delta, stake = 0, source) {
    if (delta || stake)
      post(reason, delta < 0 ? team : null, delta < 0 ? null : team, Math.abs(delta), stake, source);
  }
  function casino(team, visit, source) {
    for (const [index, { stake, delta }] of visit.bets.entries()) {
      bank(visit.credit ? 'credit' : 'casino', team, delta, stake, source + '/' + index);
    }
    assert.equal(coins[team], visit.after);
    scores[team] += visit.starChange;
    if (inv && inv.move.team === team) {
      const id = inv.move.pawn;
      const loss = visit.bets.find((b) => b.delta <= -2);
      if (loss && packs[id].includes(15)) {
        inv.log('prompt', { kind: 'refund' });
        if (script[book.turn]?.safety !== false) {
          inv.use(id, 15);
          bank('refund', team, Math.floor(-loss.delta / 2), 0, source + '/refund');
        }
      }
    }
  }
  function landingChange(landed, balance, p, t) {
    balance = Math.max(0, balance);
    let prize = 0,
      recipient = -1,
      bonus = 0,
      spin = '',
      effect = '',
      transfer = 0,
      extra = 0;
    const k = calendar.turns[t - 1].team,
      positive = landed === 'lucky',
      sign = positive ? 1 : -1;
    if (landed === 'item') {
      const behind = Math.max(...scores) - scores[k];
      const options = drawItems(roundAt(t), rules.rounds, itemDraw, behind, rules.rareBoost);
      const chosen = inv
          ? freeChoice(inv, options, styles[k], context())
          : options[Math.floor(itemDraw() * 3)],
        full = packs[p].length >= 3;
      if (!inv && !full) packs[p].push(chosen);
      pickup = { options, chosen, full, behind, late: roundAt(t) > Math.ceil((2 * rules.rounds) / 3) };
    }
    if (rules.luck && (positive || landed === 'unlucky')) {
      const r = luckDraw();
      if (rules.luck === 1) prize = 4 + 2 * Math.floor(r * 3);
      else {
        const row = drawReward(r);
        spin = row[1];
        effect = row[positive ? 2 : 3];
        if (spin === 'five') prize = 5;
        if (spin === 'ten') prize = 10;
        if (spin === 'jackpot') prize = positive ? 20 : Math.floor(balance / 2);
        if (spin === 'item') {
          if (positive) {
            const item = drawItems(roundAt(t), rules.rounds, itemDraw)[0];
            if (inv) {
              effect =
                freeChoice(inv, [item], styles[k], context()) !== null
                  ? 'Received ' + goods[item][0]
                  : 'Passed';
            } else if (packs[p].length < 3) {
              packs[p].push(item);
              effect = 'Received ' + goods[item][0];
            } else effect = 'Inventory full · Passed';
          } else if (!packs[p].length) effect = 'No item to lose';
          else if (inv)
            effect =
              'Lost ' + goods[inv.remove(p, uniform(itemDraw, 0, packs[p].length - 1), 'lost').id][0];
          else
            effect = 'Lost ' + goods[packs[p].splice(Math.floor(itemDraw() * packs[p].length), 1)[0]][0];
        }
        if (spin === 'shop') shopEffect[k] = sign;
        if (spin === 'rivals') {
          for (let j = 1; j < teamTurns; j++) {
            const rival = (k + j) % teamTurns;
            const amount = positive
              ? Math.max(0, Math.min(3, coins[rival]))
              : -Math.min(3, Math.floor(balance / (teamTurns - 1)));
            if (amount)
              post(
                'rivals',
                positive ? rival : k,
                positive ? k : rival,
                Math.abs(amount),
                0,
                'rivals/' + rival,
              );
            transfer += amount;
          }
          prize = Math.abs(transfer);
        }
        if (spin === 'roll' && positive) extra = 1 + Math.floor(extraDraw() * 6);
        if (spin === 'self' || spin === 'partner' || (spin === 'roll' && !positive)) {
          const who = spin === 'partner' ? calendar.role(k, roundAt(t)).pawn : p;
          if (!calendar.nextPawn(who, t) || modifiers[who] || capped[who]) {
            effect = 'Roll unavailable · coins instead';
            prize = 5;
          } else {
            recipient = who;
            if (spin === 'roll') capped[who] = true;
            else {
              bonus = positive ? (spin === 'partner' ? 3 : 2) : -2;
              modifiers[who] = bonus;
            }
          }
        }
      }
    }
    const multiplier = coinMultiplier(t, boost, teamTurns);
    let amount =
      { blue: rules.gain * multiplier, red: -rules.loss * multiplier, lucky: prize, unlucky: -prize }[
        landed
      ] || 0;
    if (inv && landed === 'blue' && packs[p].includes(16)) {
      inv.use(p, 16);
      amount += 6;
    }
    if (inv && landed === 'red' && packs[p].includes(13)) {
      inv.use(p, 13);
      amount = 0;
    }
    return {
      prize,
      amount,
      recipient,
      bonus,
      delta: Math.max(-balance, amount),
      spin,
      effect,
      transfer,
      extra,
    };
  }
  function draw(exclude) {
    const arr = sites.filter((k) => !exclude.includes(k));
    return arr[Math.floor(deck() * arr.length)];
  }
  let next = setup.next ?? draw([now]),
    shown = false,
    b = boards[0],
    pulls = 0,
    used = 0;
  assert(sites.includes(now) && sites.includes(next) && next !== now);
  if (setup.waiting) arrivals.activate(pos, now, activation);
  const reveal = () => {
    if (!shown && nearest(b, pos, now) <= radius) shown = true;
  };
  const state = () => ({
    counts: packs.map((bag) => bag.length),
    pos: pos.slice(),
    scores: scores.slice(),
    coins: coins.slice(),
    price: prices.ordinary,
    asking: prices.asking,
    surgeUntil: prices.until,
    regionalEffects: [...regions.east, ...regions.west],
    activation,
    now,
    preview: shown ? next : null,
    mask: b.mask,
    quarter,
    pulls,
    used,
  });
  const flip = (bit, actor = inv?.move.team) => {
    if (used & bit) return;
    if (inv?.traps.delete(bit)) {
      const team = actor,
        pawn = team === inv.move.team ? inv.move.pawn : 2 * team;
      if (!inv.defend(pawn, 2, true, script[book.turn]?.responses))
        bank('sabotage', team, -Math.min(5, book.available(team)), 0, 'sabotage/' + bit);
    }
    if (bit === 1) {
      const move = (k) => rotateSpace(k, b.mask);
      pos.splice(0, pos.length, ...pos.map(move));
      for (const trail of trails) for (let i = 0; i < trail.length; i++) trail[i] = move(trail[i]);
      sites = sites.map(move);
      now = move(now);
      next = move(next);
      goal = move(goal);
      secondGoals.forEach((v, i) => (secondGoals[i] = move(v)));
      quarter = (quarter + 1) % 4;
      for (let t = 0; t < visited.length; t++) {
        visited[t] = Object.fromEntries(Object.entries(visited[t]).map(([k, v]) => [move(k), v]));
      }
    }
    b = regions.board(boards[b.mask ^ bit]);
    used |= bit;
    pulls++;
    reveal();
  };
  reveal();
  frames.push(state());
  for (const event of calendar.events) {
    if (event.phase === 'close') {
      book.close(event.round);
      continue;
    }
    if (event.phase === 'game') {
      if (play) {
        const beforeGame = standings(frames.at(-1));
        const mini = play(event);
        if (side.form)
          side.form.observe(
            mini.people,
            mini.winners,
            mini.category,
            1 / mini.sides.length,
            mini.sides.some((s) => s.length > 1),
          );
        Object.assign(frames.at(-1), state(), { beforeGame, mini });
        continue;
      }
      const team = Math.floor(miniDraw() * teamTurns),
        prize = event.finale ? 6 : 4;
      bank('game', team, prize);
      Object.assign(frames.at(-1), state(), { mini: { team, coins: prize } });
      continue;
    }
    const { turn: t, team: k, pawn: p, player, round } = event;
    book.turn = t;
    pickup = null;
    const startLog = inv?.history.length;
    inv?.begin(event);
    const partner = calendar.role(k, round).pawn,
      leads = round % 2 === 1;
    const control = script[t] ?? {};
    const test = lab?.focus === k ? lab : {};
    const risk = lab?.casinoTeams?.[k] ?? test.casino ?? lab?.otherCasino;
    const stress = test.stress;
    const chase =
      risk === 'chase' &&
      book.entries
        .filter((e) => ['credit', 'casino'].includes(e.reason) && (e.to ?? e.from) === k)
        .reduce((n, e) => n + e.stake, 0) <
        3 * prices.ordinary;
    const hunt =
      risk === 'seek' || risk === 'volume' || chase || (risk === 'late' && round > rounds - 6);
    const visits = [],
      changes = [];
    prices.begin(t);
    regions.begin(t);
    b = regions.board(boards[b.mask]);
    reveal();
    if (k === calendar.order[0]) used = 0;
    let runner = runners[k];
    const starChecks = [];
    let claim = false,
      paid = 0,
      short = 0,
      prepaid = null,
      starStep = 0;
    // Each activation replaces the entire waiting list. Rotating the platform
    // moves the star and riders together and never creates another offer.
    function purchase(stepNumber, declined = false, via = 'walk') {
      let price = prices.asking;
      declined ||= control.decline?.includes(activation) ?? false;
      const site = now;
      starStep = stepNumber;
      let counterfeit = false,
        caught = false;
      if (inv && !declined && packs[p].includes(21) && book.available(k) >= Math.ceil(price / 2)) {
        inv.log('prompt', { kind: 'counterfeit' });
        if (control.counterfeit ?? coins[k] < price) {
          counterfeit = true;
          inv.use(p, 21);
          price = Math.ceil(price / 2);
          caught = powerDraw() < 0.25;
          if (caught) bank('fine', k, -Math.min(5, book.available(k)), 0, 'fine/' + activation);
        }
      }
      short = caught ? 0 : Math.max(0, price - coins[k]);
      starChecks.push({
        step: stepNumber,
        via,
        ...(inv ? { counterfeit, caught, spend: inv.spentSinceSale[k] } : {}),
        ordinary: prices.ordinary,
        price,
        short,
        activation,
        site,
        declined: declined && !short,
      });
      if (short || declined || caught) return false;
      if (inv) {
        inv.peek.clear();
        inv.spentSinceSale[k] = 0;
      }
      paid += price;
      post('star', k, null, price, 0, 'star/' + activation);
      prices.sale();
      scores[k]++;
      claim = true;
      activation++;
      now = next;
      next = draw([site, now]);
      shown = false;
      goal = now;
      secondGoals[k] = now;
      arrivals.activate(pos, now, activation);
      reveal();
      return true;
    }
    if (arrivals.take(p, pos[p], now, activation)) purchase(0, choice(event, 20 * t), 'waiting');

    function apply(effect) {
      const { kind, target } = effect;
      const riders = pos.flatMap((x, i) => (aboard(x) ? [i] : []));
      const destinations = new Map();
      const change = { kind };
      changes.push(change);
      switch (kind) {
        case 'surge':
          prices.surge(t);
          break;
        case 'express':
        case 'closed':
        case 'toll':
        case 'market':
        case 'lucky':
        case 'trap': {
          const zone = ['express', 'closed', 'toll'].includes(kind) ? 'east' : 'west';
          regions.add(zone, kind, t, k);
          b = regions.board(boards[b.mask]);
          break;
        }
        case 'boost':
        case 'bonus':
        case 'tripwire':
        case 'cap': {
          const targets = kind === 'boost' ? riders : (effect.targets ?? [target]);
          const outcome = resolveFuture(calendar, t, {
            targets,
            source: effect.source,
            balance: coins[effect.team],
            alternatives: effect.alternatives,
          });
          Object.assign(change, outcome);
          if (outcome.fine) bank('auction', effect.team, -outcome.fine);
          if (outcome.coins) bank('solo', effect.team, outcome.coins);
          if (!outcome.targets || outcome.redraw) break;
          for (const id of change.targets) {
            if (kind === 'tripwire') tripwires[id] = true;
            else if (kind === 'cap') capped[id] = true;
            else modifiers[id] += kind === 'boost' ? 2 : effect.amount;
          }
          break;
        }
        case 'shared': {
          const teams = [...new Set(riders.map((i) => Math.floor(i / 2)))];
          assert(teams.includes(k));
          for (const team of teams)
            bank(
              'shared',
              team,
              Math.floor(12 / teams.length) + (team === k ? 12 % teams.length : 0),
              0,
              'shared/' + team,
            );
          break;
        }
        case 'lever':
          assert([1, 2].includes(effect.bit));
          flip(effect.bit);
          break;
        case 'portal':
          destinations.set(p, pos[partner]);
          break;
        case 'displace':
        case 'swap':
          assert(target !== p && pos[target]);
          destinations.set(p, pos[target]);
          destinations.set(target, pos[p]);
          break;
        case 'walkway':
          for (const id of riders) destinations.set(id, b.edges[pos[id]][0]);
          break;
        case 'shuffle': {
          const order = effect.order?.slice() ?? pos.map((_, i) => i);
          if (!effect.order)
            for (let i = count - 1; i > 0; i--) {
              const j = uniform(effectsDraw, 0, i);
              [order[i], order[j]] = [order[j], order[i]];
            }
          assert(
            order.length === count &&
              new Set(order).size === count &&
              order.every((i) => Number.isInteger(i) && pos[i]),
          );
          order.forEach((id, i) => destinations.set(i, pos[id]));
          break;
        }
        case 'gust': {
          assert(pos[target] && Math.floor(target / 2) !== k);
          const trail = trails[target];
          change.distance = uniform(effectsDraw, 2, 6);
          trail.length = Math.max(1, trail.length - change.distance);
          destinations.set(target, trail.at(-1));
          break;
        }
        default:
          throw Error('Unknown effect ' + kind);
      }
      let offer = false;
      for (const [id, dest] of destinations) {
        pos[id] = dest;
        if (kind === 'walkway') trails[id].push(dest);
        else if (kind !== 'gust') trails[id] = [dest];
        if (arrivals.move(kind, id, dest, p, now, activation)) offer = true;
      }
      if (destinations.size) change.destinations = [...destinations];
      if (offer) purchase(0, false, kind);
      reveal();
    }
    if (control.before) {
      assert(['portal', 'swap', 'gust', 'lever'].includes(control.before.kind));
      apply(control.before);
    }
    function signal() {
      const options = signalSites(b, sites, now, next);
      const from = now;
      now = options[uniform(powerDraw, 0, options.length - 1)];
      changes.push({ kind: 'signal', from, to: now });
      arrivals.activate(pos, now, activation);
      secondGoals.fill(null);
      reveal();
    }
    function incoming(r) {
      const sources = Object.keys(b.edges).filter((x) => b.edges[x].includes(pos[p]));
      pos[p] = sources[uniform(r, 0, sources.length - 1)];
    }
    if (side)
      side.begin({
        price: prices.ordinary,
        asking: () => prices.asking,
        apply,
        signal,
        canSignal: () => signalSites(b, sites, now, next).length > 0,
        levers: () => [1, 2].filter((bit) => !(bit & used)),
        lever: flip,
        swap: (target, active) => apply({ kind: active ? 'swap' : 'displace', target }),
        back: (r) => {
          incoming(r);
          incoming(r);
          trails[p] = [pos[p]];
          arrivals.pending.delete(p);
          reveal();
        },
        credit: (team, profile = uniform(side.draw.credit, 0, 2)) => {
          assert([0, 1, 2].includes(profile));
          const visit = rescueVisit(creditDraw, coins[team], prices.ordinary, profile);
          casino(team, visit, 'immediate');
          return visit;
        },
      });
    function usePower(die, request) {
      return activate(
        inv,
        {
          ...context(),
          bully: lab?.stress === 'pile' && k !== lab.focus ? lab.focus : null,
          die,
          used,
          trails,
          scores,
          now,
          shown,
          apply,
          signal,
          draw: powerDraw,
          contest,
          challenge: side
            ? (team, resolve) => side.challenge(team, resolve, control.challenge ?? {})
            : null,
          canSignal: () => signalSites(b, sites, now, next).length > 0,
          responses: control.responses,
        },
        styles[k],
        request,
      );
    }
    let power = {};
    if (inv) {
      for (const action of control.sendBefore ?? []) inv.send(action);
      if (control.useBefore) power = usePower(null, control.useBefore);
    }
    const drawn = uniform(dice, 1, 6);
    const die = control.die ?? drawn;
    assert(Number.isInteger(die) && die >= 1 && die <= 6);
    if (inv) {
      inv.phase = 'after';
      for (const action of control.sendAfter ?? []) inv.send(action);
      if ((!inv.active || control.use) && !(stress === 'hoard' && round <= rounds - 6))
        power = usePower(die, control.use);
      inv.phase = 'walk';
    }
    const modifier = modifiers[p] + (power.bonus ?? 0),
      tripwire = tripwires[p],
      cap = capped[p] || tripwire;
    const replacement = power.face ?? (tripwire ? uniform(effectsDraw, 1, 3) : control.replacement);
    let roll = finalRoll(die, {
        replacement,
        bonus: modifier,
        cap,
        tripwire: tripwire && power.face === undefined,
      }),
      extraStep = 0,
      extraDie = 0,
      landing = null;
    if (side) roll = side.drain(p, roll, modifiers);
    modifiers[p] = 0;
    capped[p] = false;
    tripwires[p] = false;
    const path = [pos[p]];
    if (leads) secondGoals[k] = null;
    goal = now;
    if (shown || inv?.peek.has(k)) {
      if (leads) {
        if (
          b.dist[pos[p]][now] + b.dist[pos[partner]][next] >
          b.dist[pos[p]][next] + b.dist[pos[partner]][now]
        )
          goal = next;
        secondGoals[k] = goal === now ? next : now;
      } else goal = secondGoals[k] === now || secondGoals[k] === next ? secondGoals[k] : next;
    } else if (!leads) goal = null;
    const skipDetour = competition?.skipDetour?.includes(k) || risk === 'avoid';
    if (leads) {
      runner = -1;
      if (
        !skipDetour &&
        risk !== 'pass' &&
        (coins[k] > 0 || creditAllowed(coins[k], usedCredit[k])) &&
        coins[k] < prices.asking
      ) {
        runner = b.dist[pos[p]].p28 < b.dist[pos[partner]].p28 ? p : partner;
      }
    }
    runners[k] = runner;
    let seeking =
      (coins[k] > 0 || creditAllowed(coins[k], usedCredit[k])) &&
      runner === p &&
      coins[k] < prices.asking;

    if (hunt && (coins[k] > 0 || creditAllowed(coins[k], usedCredit[k]))) seeking = true;
    if (runner !== -1) goal = now;
    if (stress === 'camp' && (shown || inv.peek.has(k)) && !leads) {
      goal = next;
      seeking = false;
    }
    if (stress === 'boss') {
      goal = rules.bossSite;
      seeking = false;
    }
    if (stress === 'race') {
      goal = now;
      seeking = false;
    }
    const plan = seeking ? 'Casino' : goal === null ? 'Exploring' : goal === now ? 'Racing' : 'Preview';
    const kindAt = (x) =>
      regions.get('lucky') && ['b', 'p21'].includes(x) ? 'lucky' : kinds[quarter][x];
    let shopIndex = 0;
    function shopAt(shop, market, stepsLeft) {
      if (!inv) return;
      if (side?.skip.delete(k)) {
        visits.at(-1).skipped = true;
        inv.log('skippedShop', { shop, market });
        return;
      }
      inv.arrive(
        shop,
        market,
        shopEffect[k],
        stepsLeft,
        kindAt(market ? 'b' : shop === 0 ? 'p22' : shop === 1 ? 'p55' : 'start'),
      );
      shopVisit(inv, styles[k], context(), control.shops?.[shopIndex++]);
      inv.visit = null;
      shopEffect[k] = 0;
    }
    const forcedReverse = side?.reverse.delete(p);
    const reverseSteps = forcedReverse ? roll : power.reverse ? Math.min(roll, trails[p].length - 1) : 0;
    if (power.reverse || forcedReverse) roll = reverseSteps;
    for (let j = 1; j <= roll; j++) {
      const reverse = j <= reverseSteps;
      if (reverse) {
        if (trails[p].length > 1) {
          trails[p].pop();
          pos[p] = trails[p].at(-1);
        } else {
          incoming(side.draw.trick);
          trails[p] = [pos[p]];
        }
        path.push(pos[p]);
        reveal();
        if (j < reverseSteps) continue;
      }
      if (!reverse) {
        const x = pos[p],
          choices = b.edges[x];
        function cost(y) {
          if (seeking) return b.dist[y].p28;
          if (goal) return b.dist[y][goal];
          return (visited[k][y] || 0) * 100 - b.dist[y][now];
        }
        // Historical detour mode 2 takes every eligible visit and still consumes a draw.
        let y =
          x === 'p28'
            ? (coins[k] > 0 || creditAllowed(coins[k], usedCredit[k])) &&
              !skipDetour &&
              (risk !== 'rescue' || coins[k] < prices.asking) &&
              diversion() < 2
              ? 'p29'
              : 't3'
            : choices.reduce((a, c) => (cost(a) <= cost(c) ? a : c));
        if (stress !== 'boss' && rules.avoid > 0 && choices.length > 1 && x !== 'p28') {
          const left = roll - j,
            site = rules.bossSite || 'p64';
          if (b.dist[y][site] <= left && !b.safe(y, left, site)) {
            const target = seeking ? 'p28' : goal;
            const exits = choices.filter(
              (z) =>
                b.safe(z, left, site) &&
                (!target || rules.avoid === 99 || b.dist[z][target] - b.dist[y][target] <= rules.avoid),
            );
            if (exits.length) y = exits.reduce((a, c) => (cost(a) <= cost(c) ? a : c));
          }
        }
        if (inv && choices.length > 1 && x !== 'p28' && inv.detours.has(p)) {
          const owner = inv.detours.get(p);
          inv.log('prompt', { kind: 'detour', owner });
          y = choices.reduce((a, c) => (b.dist[a][now] >= b.dist[c][now] ? a : c));
          inv.detours.delete(p);
        }
        assert(choices.includes(y));
        const charge = regions.crossing(x, y, k, coins[k]);
        if (charge?.amount) post(charge.reason, k, charge.to, charge.amount, 0, charge.reason + '/' + j);
        if (y === 'b' && regions.get('market')) {
          visits.push({ type: 'market', step: j, discount: 3, minimum: 1 });
          shopAt(0, true, roll - j);
        }
        const price = prices.ordinary;
        for (const stop of stops)
          if (stop.a === x && stop.b === y) {
            if (stop.kind === 'casino') {
              const visit =
                coins[k] <= 0
                  ? rescueVisit(
                      creditDraw,
                      coins[k],
                      price,
                      side ? uniform(side.draw.credit, 0, 2) : undefined,
                    )
                  : (risk
                      ? require('./risk.cjs').casinoPolicy.bind(null, historical(rounds), risk)
                      : playVisit)(
                      casinoDraw,
                      coins[k],
                      scores[k],
                      price,
                      Math.max(...scores) - scores[k],
                      t > teamTurns * Math.floor(rules.rounds * 0.75),
                      roundAt(t),
                    );
              casino(k, visit, 'visit/' + j);
              visits.push({ type: stop.kind, step: j, ...visit });
              seeking = false;
            } else {
              const shop = { p21: 0, p54: 1, p44: 2 }[stop.a];
              visits.push({
                type: stop.kind,
                step: j,
                shop,
                price,
                balance: coins[k],
                stock: stockFor(shop, roundAt(t), rules.rounds, seed),
                adjustment: shopEffect[k],
              });
              shopAt(shop, false, roll - j);
              shopEffect[k] = 0;
            }
          }
        pos[p] = y;
        path.push(y);
        trails[p].push(y);
        visited[k][y] = (visited[k][y] || 0) + 1;
      }
      const y = pos[p];
      if (y === now && j === roll) {
        prepaid = landingChange(kindAt(y), coins[k], p, t);
        if (!prepaid.transfer) bank(kindAt(y), k, prepaid.delta);
      }
      if (y === now) {
        if (purchase(j) && !coins[k]) seeking = false;
      } else if ((shown || inv?.peek.has(k)) && y === next) goal = now;
      reveal();
      const bit = levers.indexOf(y) + 1;
      if (!reverse && bit && !(used & bit)) {
        // The following hop reads the new graph.
        const id = t * 20 + j;
        if (choice(event, id)) flip(bit);
      }
      if (!prepaid && j === roll && kindAt(pos[p]) === 'lucky' && rules.luck === 2) {
        landing = landingChange('lucky', coins[k], p, t);
        if (landing.extra) {
          if (!extraStep) {
            extraStep = j;
            extraDie = landing.extra;
            roll += extraDie;
            landing = null;
          } else
            landing = {
              ...landing,
              amount: 5,
              delta: 5,
              prize: 5,
              effect: 'Repeat roll · 5 coins instead',
            };
        }
      }
      if (!goal && (shown || inv?.peek.has(k))) goal = next;
    }
    const landed = kindAt(pos[p]);
    const { prize, amount, delta, recipient, bonus, spin, effect, transfer } =
      prepaid || landing || landingChange(landed, coins[k], p, t);
    if (!prepaid) {
      if (!transfer) bank(landed, k, delta);
    }
    const encounter = side
      ? side.land(landed, control.encounter)
      : encounterFor(
          landed,
          p,
          landed === 'duel' || landed === 'solo'
            ? {
                coins: coins.slice(),
                scores: scores.slice(),
                usedCredit: usedCredit.slice(),
                items: scores.map((_, i) => packs[2 * i].length + (packs[2 * i + 1]?.length ?? 0)),
                activeTeam: k,
                interval: 2,
                sizes: participants,
                price: prices.ordinary,
                rounds: rules.rounds,
                round: roundAt(t),
              }
            : null,
        );
    if (!side && encounter && ['boss', 'trick'].includes(encounter.kind)) {
      encounter.starless = !scores[k];
    }
    if (!side && encounter) {
      encounter.extraMarket = (seed * 31 + t * 17) % 5 === 0;
      if (landed === 'duel' || landed === 'solo')
        encounter.spectatorUnit = Math.max(1, Math.round(prices.ordinary / 10));
    }
    let duel = side && landed === 'duel' ? encounter : null;
    if (!side && landed === 'duel') {
      const options = encounter.options;
      const spun = options[Math.floor(duelDraw() * options.length)];
      const pick = (rules.targetLeader && options.find((o) => o.leader)) || spun,
        rival = pick.rival;
      const initiator = authority(calendar, t, k),
        challenged = authority(calendar, t, rival);
      encounter.lineups = pick.paired ? [initiator.duel, challenged.duel] : null;
      const wager = pick.stakes[0].kind === 'coins' ? pick.stakes[0].amount : 0;
      const win = duelDraw() < 0.5,
        change = win ? wager : -wager;
      const loser = win ? rival : k;
      const before = coins[loser];
      if (wager) post('duel', loser, win ? k : rival, wager);
      duel = {
        rival,
        change,
        loser,
        before,
        after: coins[loser],
        poorLead: pick.poorLead,
        offered: options.some((o) => o.poorLead),
      };
      if (
        change &&
        before >= 0 &&
        rules.credit === 2 &&
        creditAllowed(coins[loser], usedCredit[loser])
      ) {
        const bet = rescueVisit(creditDraw, coins[loser], prices.ordinary);
        duel.rescue = bet;
        casino(loser, bet, 'rescue');
      }
    }
    if (regional && landed === 'event') {
      const pool =
        pos[p] === 'C'
          ? ['express', 'closed', 'toll']
          : pos[p] === 'p19'
            ? ['market', 'lucky', 'trap']
            : ['walkway', 'boost', 'shared'];
      const legal = pool.filter((kind) =>
        kind === 'boost'
          ? pos.some((x, id) => aboard(x) && calendar.nextPawn(id, t))
          : ['walkway', 'shared'].includes(kind) || t < calendar.turns.length,
      );
      if (legal.length) apply({ kind: legal[uniform(regionDraw, 0, legal.length - 1)] });
    }
    for (const effect of control.after ?? []) {
      assert(!['portal', 'swap', 'gust'].includes(effect.kind));
      apply(effect);
    }
    if (inv) {
      inv.phase = 'end';
      for (const action of control.sendEnd ?? []) inv.send(action);
    }
    const labSeed = (Math.imul(seed, 1836311903) ^ Math.imul(t, 1831565813)) >>> 0;
    frames.push({
      ...state(),
      owner: k,
      p,
      player,
      round,
      mini: null,
      labSeed,
      starChecks,
      changes,
      ...(inv ? { power, items: inv.history.slice(startLog), announcements: inv.notices.slice() } : {}),
      replacement,
      tripwire,
      pickup,
      encounter,
      duel,
      roll,
      die,
      cap,
      extraStep,
      extraDie,
      spin,
      effect,
      transfer,
      modifier,
      bonus,
      recipient,
      claim,
      path,
      plan,
      visits,
      landed,
      short,
      prize,
      paid,
      delta,
      starStep,
    });
  }
  if (inputs) assert.equal(inputs.length, log.length, 'unused inputs');
  const pawns = pos.map((position, id) => ({
    id,
    position,
    trail: trails[id],
    bag: packs[id],
    modifier: modifiers[id],
    capped: capped[id],
    tripwire: tripwires[id],
  }));
  const result = {
    ...(inv
      ? {
          itemLog: inv.history,
          duelWins: scores.map((_, team) =>
            frames.reduce(
              (wins, f) =>
                wins +
                Number(f.power?.winner === team) +
                Number(!!f.duel && (f.duel.loser === f.owner ? f.duel.rival : f.owner) === team),
              0,
            ),
          ),
        }
      : {}),
    ...(side ? { encounterLog: side.log } : {}),
    record: {
      version: competition?.stage7
        ? '39.7'
        : lab
          ? '39.6'
          : competition
            ? '39.5'
            : side
              ? '39.4'
              : inv
                ? '39.3'
                : version,
      settings,
      inputs: log,
      streams: streams.state,
    },
    calendar,
    book,
    frames,
    pawns,
    star: { activation, now, next, ordinary: prices.ordinary, asking: prices.asking },
  };
  if (competition) {
    const data = categories(book, result.duelWins, competition.stage7 === true);
    const checkpoints = [0.25, 0.5, 0.75].map((f) => {
      const round = Math.max(1, Math.floor(rounds * f));
      return { round, ...standings(frames[round * teamTurns]) };
    });
    if (side.form) result.predictions = side.form.log;
    result.competition = {
      data,
      checkpoints,
      beforeFinalGame: frames.at(-1).beforeGame,
      ...finish(frames.at(-1), data, book.members, seed, competition.limit, competition),
    };
  }
  return result;
}

function replay(record) {
  assert([version, '39.1', '39.3', '39.4', '39.5', '39.6', '39.7'].includes(record.version));
  assert(Array.isArray(record.inputs));
  assert.equal(
    record.version === '39.7',
    record.settings.competition?.stage7 === true,
    'mismatched award rules',
  );
  const result = run({ regional: false, ...record.settings }, record.inputs);
  if (record.version === '39.1') {
    result.record.version = record.version;
    for (const name of ['movementEffects', 'regionalEvents']) delete result.record.streams[name];
  }
  assert.deepEqual(result.record.streams, record.streams);
  return result;
}
module.exports = { run, replay };
