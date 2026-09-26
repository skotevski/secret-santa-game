import { HOP_MS } from './useBoardAnimation';

/** A player's character token. (x, y) is where its feet stand; the body is drawn upward from there. */
export function Pawn({
  x,
  y,
  color,
  name,
  hop,
  active,
  offline,
  showName,
}: {
  x: number;
  y: number;
  color: string;
  name: string;
  /** Changes on every hop so the jump animation restarts. */
  hop: number;
  active: boolean;
  offline: boolean;
  showName: boolean;
}) {
  const initial = [...name.trim()][0]?.toUpperCase() ?? '?';
  const tagW = Math.min(180, name.length * 9.5 + 22);
  return (
    <g
      className={`pawn ${active ? 'active' : ''} ${offline ? 'offline' : ''}`}
      style={{ transform: `translate(${x}px, ${y}px)`, transitionDuration: `${HOP_MS}ms` }}
      data-testid={`pawn-${name}`}
      data-connected={String(!offline)}
    >
      <title>{offline ? `${name} (disconnected)` : name}</title>
      <ellipse className="pawn-shadow" rx={17} ry={6} />
      {active && <ellipse className="pawn-ring" rx={30} ry={11} />}
      <g key={hop} className={hop > 0 ? 'pawn-hop' : undefined} style={{ animationDuration: `${HOP_MS}ms` }}>
        <g className="pawn-figure">
          <rect x={-16} y={-40} width={32} height={36} rx={13} fill={color} className="pawn-outline" />
          <rect x={-10} y={-36} width={7} height={18} rx={3.5} className="pawn-shine" />
          <text className="pawn-initial" y={-15}>
            {initial}
          </text>
          <circle cy={-50} r={15} className="pawn-face pawn-outline" />
          <path d="M -15.5 -52 A 15.5 15.5 0 0 1 15.5 -52 L 19 -50 L -19 -50 Z" fill={color} className="pawn-outline" />
          <ellipse cx={-5} cy={-45} rx={2.2} ry={3} className="pawn-eye" />
          <ellipse cx={5} cy={-45} rx={2.2} ry={3} className="pawn-eye" />
        </g>
      </g>
      {showName && (
        <g className="pawn-tag" transform="translate(0 -84)">
          <rect x={-tagW / 2} y={-13} width={tagW} height={24} rx={12} />
          <text y={4}>{name}</text>
        </g>
      )}
      {active && (
        <g className="pawn-arrow" transform={`translate(0 ${showName ? -112 : -84})`}>
          <path d="M -12 -10 L 12 -10 L 0 6 Z" />
        </g>
      )}
      {offline && showName && (
        <text className="pawn-zz" x={16} y={-62}>
          zz
        </text>
      )}
    </g>
  );
}
