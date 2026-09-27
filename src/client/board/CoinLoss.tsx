/** Most coins drawn for one loss, so a big penalty doesn't bury the pawn. */
const MAX_COINS = 8;
/** Slight left/right scatter per coin, in toss order. */
const SCATTER = [0, -12, 11, -5, 7, -14, 13, 2];

/** The opposite of `CoinShower`: coins flying off a pawn standing at (x, y), with a red "-N" pop above it. */
export function CoinLoss({ x, y, amount }: { x: number; y: number; amount: number }) {
  const count = Math.min(amount, MAX_COINS);
  return (
    <g className="coin-loss" transform={`translate(${x} ${y})`} data-testid="coin-loss">
      {Array.from({ length: count }, (_, i) => (
        <g key={i} transform={`translate(${SCATTER[i % SCATTER.length]} 0)`}>
          <g className="coin-toss" style={{ animationDelay: `${i * 70}ms` }}>
            <g className="coin-spin" style={{ animationDelay: `${i * 70}ms` }}>
              <circle r={11} className="coin-face" />
              <circle r={6.5} className="coin-rim" />
              <rect x={-2} y={-5.5} width={4} height={11} rx={2} className="coin-mark" />
            </g>
          </g>
        </g>
      ))}
      <g className="coin-minus" transform="translate(0 -142)">
        <text>-{amount}</text>
      </g>
    </g>
  );
}
