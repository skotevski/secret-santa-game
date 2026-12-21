/**
 * Plays many random matches through the real `GameEngine` to check the star/coin economy in
 * `src/shared/config.ts` and the fairness of turn order. No server, no client: this drives the engine's
 * public commands exactly like a room would, so it exercises the same rules the game runs on, including
 * the turn-order roll-off and both minigames.
 *
 *   npx tsx scripts/simulate-economy.ts                       # 3,000 matches each at 6, 7 and 10 players
 *   npx tsx scripts/simulate-economy.ts --games=500 --players=4,8 --rounds=6
 *   npx tsx scripts/simulate-economy.ts --set starCost=10     # try a rule change (never saved)
 *
 * Policy (deliberately simple: a stress test of the numbers, not of clever play):
 * - Everyone rolls for turn order, then the host starts round 1 straight away.
 * - Roll every turn; buy a star whenever the decision is offered (the engine only offers it when affordable).
 * - Number Guess: guesses are uniform in [guessMin, guessMax].
 * - Tap Frenzy: each player has a tap skill drawn once per match from a normal distribution (mean 60,
 *   sd 15 taps per window) and reports it once inside the live window.
 * - Every match timer is off, and the move-animation hold is 0, so nothing happens on its own.
 *
 * `tests/simulateEconomy.test.ts` runs a few matches of this in the unit suite so it can't rot again.
 */
import { pathToFileURL } from 'node:url';
import { GameEngine } from '../src/engine/game';
import { seededRng } from '../src/engine/rng';
import { RULES, type Rules } from '../src/shared/config';
import type { HostCommand, PlayerCommand, PublicState } from '../src/shared/types';

export interface MatchStats {
  players: number;
  /** Final stars and coins per team, in the teams' own (lobby) order. */
  teams: { id: string; size: number; stars: number; coins: number }[];
  /** The team whose player won the roll-off (first to move in round 1). */
  firstTeam: string;
  /** Teams in roll-off order (round 1's turn order). */
  orderTeams: string[];
  /** Teams sharing first place (most stars, then most coins). */
  winners: string[];
}

/** Rules for simulating: the real rules, with the animation hold off (nothing waits on a TV here). */
export function simRules(overrides: Partial<Rules> = {}): Rules {
  return { ...RULES, diceAnimMs: 0, hopAnimMs: 0, landingAnimMs: 0, starMoveAnimMs: 0, ...overrides };
}

export function playOneMatch(players: number, seed: number, opts: { rounds?: number; rules?: Rules } = {}): MatchStats {
  const g = new GameEngine({ roomCode: 'SIM', rng: seededRng(seed), rules: opts.rules ?? simRules() });
  // Player behaviour has its own stream, so it doesn't shift the engine's dice when the policy changes.
  const behaviour = seededRng(seed * 7919 + 13);
  const uniform = () => behaviour.int(0, 999_999) / 1_000_000;
  const normal = (mean: number, sd: number) => mean + sd * Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());

  let now = 0;
  let cmd = 0;
  g.setHostConnected(true, now);
  const host = (c: HostCommand) => g.hostCommand({ commandId: `h${++cmd}`, command: c }, now);
  const player = (pid: string, c: PlayerCommand) => g.playerCommand(pid, { commandId: `p${++cmd}`, command: c }, now);
  const must = (what: string, res: { ok: boolean; error?: string }) => {
    if (!res.ok) throw new Error(`${what} failed: ${res.error}`);
  };

  const ids: string[] = [];
  for (let i = 0; i < players; i++) {
    const res = g.addPlayer(`P${i + 1}`, now);
    if (!res.ok) throw new Error(res.error);
    ids.push(res.playerId);
  }
  const tapSkill = Object.fromEntries(ids.map((id) => [id, Math.max(5, Math.round(normal(60, 15)))]));
  must('setSettings', host({ type: 'setSettings', settings: { rounds: opts.rounds ?? 3, autoEndTurnSec: null, awaySkipSec: null, rollTimerSec: null } }));
  must('autoAssign', host({ type: 'autoAssign' }));
  must('startMatch', host({ type: 'startMatch' }));

  let firstTeam = '';
  let orderTeams: string[] = [];
  for (let guard = 0; guard < 100_000; guard++) {
    now += 1;
    const s: PublicState = g.publicState();
    switch (s.phase) {
      case 'turnOrder':
        for (const id of ids) if (s.turnOrderReveal && s.turnOrderReveal.rolls[id] === undefined) must('rollOrder', player(id, { type: 'rollOrder' }));
        {
          const after = g.publicState();
          const teamOf = (id: string) => after.players.find((p) => p.id === id)!.teamId!;
          orderTeams = [...new Set(after.turnOrder.map(teamOf))];
          firstTeam = orderTeams[0];
        }
        must('startRound', host({ type: 'startRound' }));
        break;
      case 'awaitRoll':
        must('roll', player(s.turn!.activePlayerId, { type: 'roll', turnId: s.turn!.turnId }));
        break;
      case 'starDecision':
        must('buyStar', player(s.turn!.activePlayerId, { type: 'buyStar', turnId: s.turn!.turnId }));
        break;
      case 'turnEnd':
        must('endTurn', player(s.turn!.activePlayerId, { type: 'endTurn', turnId: s.turn!.turnId }));
        break;
      case 'minigameInstructions':
        for (const id of ids) player(id, { type: 'minigameReady', instanceId: s.minigame!.instanceId });
        must('startMinigame', host({ type: 'startMinigame', instanceId: s.minigame!.instanceId }));
        break;
      case 'minigameSubmissions': {
        const mg = s.minigame!;
        if (mg.realtime) {
          // Report each player's taps once, just before the window closes, then let the clock end it.
          now = Math.max(now, mg.realtime.endsAt - 1);
          for (const id of ids) player(id, { type: 'minigameInput', instanceId: mg.instanceId, input: { taps: tapSkill[id] } });
          now = mg.realtime.endsAt;
          g.tick(now);
        } else {
          for (const id of ids) {
            const guess = behaviour.int(s.rules.guessMin, s.rules.guessMax);
            player(id, { type: 'minigameInput', instanceId: mg.instanceId, input: { guess } });
          }
          if (g.publicState().phase === 'minigameSubmissions') host({ type: 'closeSubmissions', instanceId: mg.instanceId });
        }
        break;
      }
      case 'minigameResults':
        must('continue', host({ type: 'continue', instanceId: s.minigame!.instanceId }));
        break;
      case 'matchEnd': {
        const teams = s.teams.map((t) => ({
          id: t.id,
          size: s.players.filter((p) => p.teamId === t.id).length,
          stars: t.stars,
          coins: t.coins,
        }));
        const winners = s.standings!.filter((x) => x.place === 1).map((x) => x.teamId);
        return { players, teams, firstTeam, orderTeams, winners };
      }
      default:
        throw new Error(`unhandled phase ${s.phase}`);
    }
  }
  throw new Error('match did not finish: possible infinite loop');
}

export interface Summary {
  players: number;
  teams: number;
  matches: number;
  starsPerMatch: number;
  zeroStarTeams: number;
  winnerOneStar: number;
  tieForFirst: number;
  /** Share of wins (ties split evenly) going to the team that moved first in round 1. */
  firstInOrderWins: number;
  fairShare: number;
  /** Per-team win share by team size, when the match has both (odd player counts). */
  soloWins: number | null;
  pairWins: number | null;
  /** Win share (ties split) by roll-off position: [first team, second team, …]. */
  winsByOrder: number[];
}

export function summarize(stats: MatchStats[]): Summary {
  const n = stats.length;
  const teams = stats[0].teams.length;
  let stars = 0;
  let zero = 0;
  let oneStar = 0;
  let ties = 0;
  let first = 0;
  const bySize = { 1: { wins: 0, teams: 0 }, 2: { wins: 0, teams: 0 } };
  const byOrder = Array.from({ length: teams }, () => 0);
  for (const m of stats) {
    stars += m.teams.reduce((a, t) => a + t.stars, 0);
    zero += m.teams.filter((t) => t.stars === 0).length;
    const share = 1 / m.winners.length;
    if (m.winners.length > 1) ties++;
    if (m.teams.find((t) => t.id === m.winners[0])!.stars === 1) oneStar++;
    if (m.winners.includes(m.firstTeam)) first += share;
    m.orderTeams.forEach((id, i) => {
      if (m.winners.includes(id)) byOrder[i] += share;
    });
    for (const t of m.teams) {
      const k = t.size === 1 ? 1 : 2;
      bySize[k].teams++;
      if (m.winners.includes(t.id)) bySize[k].wins += share;
    }
  }
  const hasSolo = bySize[1].teams > 0;
  return {
    players: stats[0].players,
    teams,
    matches: n,
    starsPerMatch: stars / n,
    zeroStarTeams: zero / (n * teams),
    winnerOneStar: oneStar / n,
    tieForFirst: ties / n,
    firstInOrderWins: first / n,
    fairShare: 1 / teams,
    soloWins: hasSolo ? bySize[1].wins / bySize[1].teams : null,
    pairWins: hasSolo ? bySize[2].wins / bySize[2].teams : null,
    winsByOrder: byOrder.map((w) => w / n),
  };
}

function main(): void {
  const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  const games = Number(arg('games') ?? 3000);
  const rounds = Number(arg('rounds') ?? 3);
  const counts = (arg('players') ?? '6,7,10').split(',').map(Number);
  const overrides: Record<string, number> = {};
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] !== '--set') continue;
    const [key, value] = (process.argv[i + 1] ?? '').split('=');
    if (key && value !== undefined) overrides[key] = Number(value);
  }
  const rules = simRules(overrides as Partial<Rules>);
  const pct = (x: number | null) => (x === null ? 'n/a' : `${(100 * x).toFixed(1)}%`);
  console.log(`${games} matches per row, ${rounds} rounds, always buy${Object.keys(overrides).length ? `, overrides ${JSON.stringify(overrides)}` : ''}`);
  console.log(
    'players | teams | stars/match | teams w/ 0 stars | winner has 1 star | tie for 1st | first in order wins (fair) | solo / pair win | wins by roll-off position',
  );
  for (const players of counts) {
    const stats = Array.from({ length: games }, (_, i) => playOneMatch(players, i + 1, { rounds, rules }));
    const s = summarize(stats);
    console.log(
      [
        s.players,
        s.teams,
        s.starsPerMatch.toFixed(2),
        pct(s.zeroStarTeams),
        pct(s.winnerOneStar),
        pct(s.tieForFirst),
        `${pct(s.firstInOrderWins)} (${pct(s.fairShare)})`,
        s.soloWins === null ? 'n/a' : `${pct(s.soloWins)} / ${pct(s.pairWins)}`,
        s.winsByOrder.map((w) => pct(w)).join(' '),
      ].join(' | '),
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
