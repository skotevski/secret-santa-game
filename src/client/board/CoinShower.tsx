/** Most coins drawn for one gain, so a big minigame reward doesn't bury the pawn. */
const MAX_COINS = 8;
/** Slight left/right scatter per coin, in drop order. */
const SCATTER = [0, -12, 11, -5, 7, -14, 13, 2];

/** Coins falling onto a pawn standing at (x, y), with a "+N" pop above it. */
export function CoinShower({ x, y, amount }: { x: number; y: number; amount: number }) {
  const count = Math.min(amount, MAX_COINS);
  return (
    <g className="coin-shower" transform={`translate(${x} ${y})`} data-testid="coin-shower">
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(${SCATTER[i % SCATTER.length]} 0)`}>
          <g className="coin-drop" style={{ animationDelay: `${i * 80}ms` }}>
            <g className="coin-spin" style={{ animationDelay: `${i * 70}ms` }}>
              <circle r={11} className="coin-face" />
              <circle r={6.5} className="coin-rim" />
              <rect x={-2} y={-5.5} width={4} height={11} rx={2} className="coin-mark" />
            </g>
          </g>
        </g>
      ))}
      <g className="coin-plus" transform="translate(0 -142)">
        <text>+{amount}</text>
      </g>
    </g>
  );
}
