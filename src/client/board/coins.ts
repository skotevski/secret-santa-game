/** A team's coin gain between two snapshots, and who should be shown catching it. */
export interface CoinGain {
  teamId: string;
  amount: number;
  playerIds: string[];
  /** Earned by the piece that just moved (a coin space): play once its hops finish. */
  afterMove: boolean;
}

/**
 * Coin gains since the previous snapshot. A gain for the team of the player who just moved went to that player
 * (they landed on a coin space); any other gain (minigame rewards) is shared by the whole team.
 * Teams not in `prevCoins` (first snapshot, new room) and losses (buying a star) produce nothing.
 */
export function coinGains(
  prevCoins: Readonly<Record<string, number>>,
  teams: readonly { id: string; coins: number }[],
  players: readonly { id: string; teamId: string | null }[],
  moverId: string | null,
): CoinGain[] {
  const gains: CoinGain[] = [];
  for (const t of teams) {
    const before = prevCoins[t.id];
    if (before === undefined || t.coins <= before) continue;
    const amount = t.coins - before;
    const moverOnTeam = moverId !== null && players.some((p) => p.id === moverId && p.teamId === t.id);
    gains.push(
      moverOnTeam
        ? { teamId: t.id, amount, playerIds: [moverId], afterMove: true }
        : { teamId: t.id, amount, playerIds: players.filter((p) => p.teamId === t.id).map((p) => p.id), afterMove: false },
    );
  }
  return gains;
}
