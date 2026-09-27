/**
 * Plays many random games through the real `GameEngine` to sanity-check the star/coin economy in
 * `src/shared/config.ts`. Run with `npx tsx scripts/simulate-economy.ts` (optionally
 * `-- --games=500`). No server, no client: this drives the engine's public commands exactly like a
 * room would, so it exercises the same rules the game itself runs on.
 *
 * Policy (deliberately simple — this is a stress test of the numbers, not of clever play):
 * - Roll every turn.
 * - Buy a star whenever the decision is offered (the engine only offers it when affordable).
 * - Minigame guesses are uniform random in [guessMin, guessMax].
 */
import { GameEngine } from '../src/engine/game';
import { seededRng } from '../src/engine/rng';
import { RULES } from '../src/shared/config';
import type { HostCommand, PlayerCommand } from '../src/shared/types';

interface GameStats {
  players: number;
  teams: number;
  /** Final stars/coins per team, winner first (by the same rule the engine uses for standings). */
  finalTeams: { stars: number; coins: number }[];
  /** Times any team's move passed or landed on the star space. */
  starEncounters: number;
  /** Of those, times the team could afford it (and so was offered the buy/pass decision). */
  starAffordable: number;
  decidedBy: 'stars' | 'coins' | 'tied';
}

let idCounter = 0;
const nextId = () => `sim${++idCounter}`;

function playOneGame(players: number, seed: number): GameStats {
  const rng = seededRng(seed);
  const guessRng = seededRng(seed * 7919 + 13);
  const g = new GameEngine({ roomCode: 'SIM', rng });
  g.setHostConnected(true);
  const host = (c: HostCommand) => g.hostCommand({ commandId: nextId(), command: c });
  const player = (pid: string, c: PlayerCommand) => g.playerCommand(pid, { commandId: nextId(), command: c });

  const ids: string[] = [];
  for (let i = 0; i < players; i++) ids.push((g.addPlayer(`P${i + 1}`) as { playerId: string }).playerId);
  host({ type: 'autoAssign' });
  const started = host({ type: 'startMatch' });
  if (!started.ok) throw new Error(`startMatch failed: ${started.error}`);

  let starEncounters = 0;
  let starAffordable = 0;

  // Safety valve: a real match can never loop forever, but a bug here shouldn't hang the script.
  for (let guard = 0; guard < 1_000_000; guard++) {
    const s = g.publicState();
    if (s.phase === 'matchEnd') {
      const finalTeams = s.teams.map((t) => ({ stars: t.stars, coins: t.coins }));
      const sorted = [...finalTeams].sort((a, b) => b.stars - a.stars || b.coins - a.coins);
      const decidedBy: GameStats['decidedBy'] =
        sorted.length < 2 || sorted[0].stars !== sorted[1].stars ? 'stars' : sorted[0].coins !== sorted[1].coins ? 'coins' : 'tied';
      return { players, teams: s.teams.length, finalTeams: sorted, starEncounters, starAffordable, decidedBy };
    }
    if (s.phase === 'awaitRoll') {
      const active = s.turn!.activePlayerId;
      const posBefore = s.players.find((p) => p.id === active)!.position;
      const starBefore = s.starSpace;
      const res = player(active, { type: 'roll', turnId: s.turn!.turnId });
      if (!res.ok) throw new Error(`roll failed: ${res.error}`);
      const after = g.publicState();
      if (after.phase === 'starDecision') {
        starEncounters += 1;
        starAffordable += 1;
        const team = after.teams.find((t) => t.id === after.players.find((p) => p.id === active)!.teamId)!;
        if (team.coins >= after.rules.starCost) player(active, { type: 'buyStar', turnId: after.turn!.turnId });
        else player(active, { type: 'passStar', turnId: after.turn!.turnId });
      } else {
        const roll = after.turn?.lastRoll ?? 0;
        for (let step = 1; step <= roll; step++) {
          if ((posBefore + step) % after.rules.boardSize === starBefore) {
            starEncounters += 1;
            break;
          }
        }
      }
      if (g.publicState().phase === 'turnEnd') player(active, { type: 'endTurn', turnId: g.publicState().turn!.turnId });
      continue;
    }
    if (s.phase === 'minigameInstructions') {
      for (const id of ids) player(id, { type: 'minigameReady', instanceId: s.minigame!.instanceId });
      host({ type: 'startMinigame', instanceId: g.publicState().minigame!.instanceId });
      continue;
    }
    if (s.phase === 'minigameSubmissions') {
      for (const id of ids) {
        const guess = guessRng.int(s.rules.guessMin, s.rules.guessMax);
        player(id, { type: 'minigameInput', instanceId: s.minigame!.instanceId, input: { guess } });
      }
      continue;
    }
    if (s.phase === 'minigameResults') {
      host({ type: 'continue', instanceId: s.minigame!.instanceId });
      continue;
    }
    throw new Error(`unhandled phase ${s.phase}`);
  }
  throw new Error('game did not finish: possible infinite loop');
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

function pct(n: number, of: number): string {
  return of === 0 ? 'n/a' : `${((100 * n) / of).toFixed(0)}%`;
}

function runFor(players: number, games: number): void {
  const stats: GameStats[] = [];
  for (let i = 0; i < games; i++) stats.push(playOneGame(players, i + 1));

  const winnerStars = stats.map((s) => s.finalTeams[0].stars);
  const winnerCoins = stats.map((s) => s.finalTeams[0].coins);
  const allCoins = stats.flatMap((s) => s.finalTeams.map((t) => t.coins));
  const totalEncounters = stats.reduce((a, s) => a + s.starEncounters, 0);
  const totalAffordable = stats.reduce((a, s) => a + s.starAffordable, 0);
  const decidedByStars = stats.filter((s) => s.decidedBy === 'stars').length;
  const decidedByCoins = stats.filter((s) => s.decidedBy === 'coins').length;
  const decidedTied = stats.filter((s) => s.decidedBy === 'tied').length;

  console.log(`\n--- ${players} players (${stats[0].teams} teams), ${games} games ---`);
  console.log(`winning team's stars: mean ${mean(winnerStars).toFixed(2)}, min ${Math.min(...winnerStars)}, max ${Math.max(...winnerStars)}`);
  console.log(`winning team's coins at end: mean ${mean(winnerCoins).toFixed(1)}`);
  console.log(`all teams' coins at end: mean ${mean(allCoins).toFixed(1)}, min ${Math.min(...allCoins)}, max ${Math.max(...allCoins)}`);
  console.log(`star reached (passed or landed): ${totalEncounters} times total, affordable at the time: ${pct(totalAffordable, totalEncounters)}`);
  console.log(`match decided by: stars ${pct(decidedByStars, games)}, coins (tiebreak) ${pct(decidedByCoins, games)}, tied ${pct(decidedTied, games)}`);
}

function main(): void {
  const arg = process.argv.find((a) => a.startsWith('--games='));
  const games = arg ? Number(arg.split('=')[1]) : 500;
  // For quick tuning only: `--set starCost=8 --set loseSpaceAmount=2` overrides numeric fields on
  // top of the real RULES. Final values always come from src/shared/config.ts, never from this flag.
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] !== '--set') continue;
    const [key, value] = (process.argv[i + 1] ?? '').split('=');
    if (key && value !== undefined) (RULES as Record<string, unknown>)[key] = Number(value);
  }
  console.log(`Simulating with RULES = ${JSON.stringify(RULES)}`);
  for (const players of [4, 8, 16]) runFor(players, games);
}

main();
