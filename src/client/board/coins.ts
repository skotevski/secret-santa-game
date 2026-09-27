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

/**
 * Coin losses since the previous snapshot, caused by the mover landing on a red coin-loss space.
 * A team's coins can also drop from buying a star; `boughtStar` (true when the previous snapshot
 * was mid star-decision) tells that spend apart from a loss so a purchase never triggers a loss
 * animation. Only the active mover's own team is considered: nothing else can make a team's coins
 * drop between two snapshots (minigame rewards only ever add coins).
 */
export function coinLosses(
  prevCoins: Readonly<Record<string, number>>,
  teams: readonly { id: string; coins: number }[],
  players: readonly { id: string; teamId: string | null }[],
  moverId: string | null,
  boughtStar: boolean,
): CoinGain[] {
  if (boughtStar || moverId === null) return [];
  const losses: CoinGain[] = [];
  for (const t of teams) {
    const before = prevCoins[t.id];
    if (before === undefined || t.coins >= before) continue;
    const moverOnTeam = players.some((p) => p.id === moverId && p.teamId === t.id);
    if (!moverOnTeam) continue;
    losses.push({ teamId: t.id, amount: before - t.coins, playerIds: [moverId], afterMove: true });
  }
  return losses;
}
