import { useEffect, useMemo, useState } from 'react';
import type { PublicState } from '../../shared/types';
import type { CameraRect } from '../../shared/camera';
import { playBoardEvent } from '../audio/boardEvents';
import { CoinLoss } from './CoinLoss';
import { CoinShower } from './CoinShower';
import { DiceBlock } from './DiceBlock';
import { Pawn } from './Pawn';
import { SPACE_R, VIEW_H, VIEW_W, spacePoints, trailPathD, type Point } from './path';
import { Scenery } from './Scenery';
import { STAR_MOVE_MS, useBoardAnimation, useReducedMotion, type StarMove } from './useBoardAnimation';
import './board.css';

type SpaceKind = 'start' | 'coin' | 'lose' | 'star' | 'plain';

/** Keeps the dice block clear of the team cards across the top of the screen. */
const DICE_MIN_Y = 200;

/**
 * Anchor for the price sign beside the star space: out from the trail (so it clears the space
 * disc and the pawn/name-tag column above it) and biased along the loop (so it lands to the side
 * of the star-space lighthouse Scenery plants straight outward, rather than through it).
 */
function priceSignAnchor(spaces: Point[], starSpace: number): Point {
  const n = spaces.length;
  const i = ((starSpace % n) + n) % n;
  const star = spaces[i];
  const prev = spaces[(i - 1 + n) % n];
  const next = spaces[(i + 1) % n];
  const cx = spaces.reduce((a, p) => a + p.x, 0) / n;
  const cy = spaces.reduce((a, p) => a + p.y, 0) / n;
  const tangent = { x: next.x - prev.x, y: next.y - prev.y };
  const tLen = Math.hypot(tangent.x, tangent.y) || 1;
  const tHat = { x: tangent.x / tLen, y: tangent.y / tLen };
  let normal = { x: -tHat.y, y: tHat.x };
  if (normal.x * (cx - star.x) + normal.y * (cy - star.y) > 0) normal = { x: -normal.x, y: -normal.y };
  // Mostly along the loop, with enough outward lean to clear the trail and the space itself.
  let dir = { x: tHat.x * 0.65 + normal.x * 0.35, y: tHat.y * 0.65 + normal.y * 0.35 };
  const dLen = Math.hypot(dir.x, dir.y) || 1;
  dir = { x: dir.x / dLen, y: dir.y / dLen };
  const DIST = 220;
  return { x: star.x + dir.x * DIST, y: star.y + dir.y * DIST };
}

export function IslandBoard({
  state,
  viewBox,
  variant = 'tv',
}: {
  state: PublicState;
  /**
   * Board-space rectangle to show, in the same coordinates as `TRAIL_POINTS` (see path.ts).
   * Defaults to the whole board — the TV's normal, unchanged behaviour. The TV passes its eased
   * "look around" camera here; a phone's Board tab passes its own pan/zoom state.
   */
  viewBox?: CameraRect;
  /** 'phone': cheaper scenery animation for a small, battery-powered screen. Doesn't affect the TV. */
  variant?: 'tv' | 'phone';
}) {
  const { rules } = state;
  const spaces = useMemo(() => spacePoints(rules.boardSize), [rules.boardSize]);
  const trailD = useMemo(() => trailPathD(), []);
  // The sign (and the gold space styling) follow the live star, not its starting position.
  const signAt = useMemo(() => priceSignAnchor(spaces, state.starSpace), [spaces, state.starSpace]);
  const reduced = useReducedMotion();
  const { shownPos, hopCount, dice, coinShowers, starMove } = useBoardAnimation(state, reduced, playBoardEvent);

  const kindOf = (i: number): SpaceKind =>
    i === state.starSpace ? 'star' : rules.coinSpaces.includes(i) ? 'coin' : rules.loseSpaces.includes(i) ? 'lose' : i === 0 ? 'start' : 'plain';
  const teamColor = (id: string | null) => state.teams.find((t) => t.id === id)?.color ?? '#888';
  // While a roll plays out, the spotlight stays on the mover even though the server has moved on to the next turn.
  const focusId = dice?.playerId ?? state.turn?.activePlayerId;

  // Fan out pieces that share a space in joining order: rows of up to 4, or tighter rows of 6 for a crowd.
  const bySpace = new Map<number, string[]>();
  for (const p of state.players) {
    const at = shownPos(p.id, p.position);
    bySpace.set(at, [...(bySpace.get(at) ?? []), p.id]);
  }
  const pawns = state.players.map((p) => {
    const at = shownPos(p.id, p.position);
    const group = bySpace.get(at)!;
    const k = group.indexOf(p.id);
    const perRow = group.length > 8 ? 6 : 4;
    const gap = group.length > 8 ? 17 : 26;
    const cols = Math.min(group.length, perRow);
    const rows = Math.ceil(group.length / perRow);
    const col = k % perRow;
    const row = Math.floor(k / perRow);
    const rowCols = row === rows - 1 ? group.length - row * perRow : cols;
    const x = spaces[at].x + (col - (rowCols - 1) / 2) * gap;
    const y = spaces[at].y + (row - (rows - 1) / 2) * (group.length > 8 ? 11 : 15) + 4;
    return { p, x, y, alone: group.length === 1 };
  });
  // Paint back to front, with the spotlit piece on top.
  pawns.sort((a, b) => (a.p.id === focusId ? 1 : b.p.id === focusId ? -1 : a.y - b.y));

  const diceAnchor = dice && pawns.find((w) => w.p.id === dice.playerId);
  const diceAt =
    diceAnchor &&
    (diceAnchor.y - 150 >= DICE_MIN_Y ? { x: diceAnchor.x, y: diceAnchor.y - 150 } : { x: diceAnchor.x + 95, y: diceAnchor.y - 60 });

  const vb = viewBox ?? { x: 0, y: 0, w: VIEW_W, h: VIEW_H };
  return (
    <svg
      className={`island${variant === 'phone' ? ' island-phone' : ''}`}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Game board"
    >
      <Scenery trailD={trailD} spaces={spaces} starSpace={rules.starSpace} />
      <g className="bs-spaces">
        {spaces.map((pt, i) => (
          <Space
            key={i}
            i={i}
            x={pt.x}
            y={pt.y}
            kind={kindOf(i)}
            reward={rules.coinSpaceReward}
            loss={rules.loseSpaceAmount}
            names={state.players.filter((p) => p.position === i).map((p) => p.name)}
          />
        ))}
      </g>
      <g className="bs-pawns">
        {pawns.map(({ p, x, y, alone }) => (
          <Pawn
            key={p.id}
            x={x}
            y={y}
            color={teamColor(p.teamId)}
            name={p.name}
            hop={hopCount[p.id] ?? 0}
            active={p.id === focusId}
            offline={!p.connected}
            showName={alone || p.id === focusId}
          />
        ))}
      </g>
      <g className="bs-coins">
        {coinShowers.flatMap((c) =>
          c.playerIds.map((id) => {
            const w = pawns.find((pw) => pw.p.id === id);
            if (!w) return null;
            return c.kind === 'loss' ? (
              <CoinLoss key={`${c.key}-${id}`} x={w.x} y={w.y} amount={c.amount} />
            ) : (
              <CoinShower key={`${c.key}-${id}`} x={w.x} y={w.y} amount={c.amount} />
            );
          }),
        )}
      </g>
      {dice && diceAt && <DiceBlock key={dice.key} x={diceAt.x} y={diceAt.y} value={dice.value} spinning={dice.spinning} sides={rules.dieSides} />}
      {starMove && <StarFlight key={starMove.key} move={starMove} spaces={spaces} reduced={reduced} />}
      {starMove && <StarMovedBanner key={`banner-${starMove.key}`} />}
      <PriceSign x={signAt.x} y={signAt.y} cost={rules.starCost} reduced={reduced} />
    </svg>
  );
}

/**
 * The "the star moved!" moment: a star icon that flies from the old space to the new one (a plain
 * jump under reduced motion), while the gold space styling has already flipped instantly underneath.
 */
function StarFlight({ move, spaces, reduced }: { move: StarMove; spaces: Point[]; reduced: boolean }) {
  const from = spaces[((move.from % spaces.length) + spaces.length) % spaces.length];
  const to = spaces[((move.to % spaces.length) + spaces.length) % spaces.length];
  const [at, setAt] = useState(reduced ? to : from);
  useEffect(() => {
    if (reduced) {
      setAt(to);
      return;
    }
    setAt(from);
    // Two rAFs: the first commits the starting position, the second (a frame later) changes it, so the
    // browser has something to transition *from* rather than jumping straight to the target.
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => setAt(to));
      cleanup = () => cancelAnimationFrame(raf2);
    });
    let cleanup = () => cancelAnimationFrame(raf1);
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by move.key at the call site; from/to are stable per key
  }, [move.key, reduced]);
  return (
    <g className="star-flight" style={{ transform: `translate(${at.x}px, ${at.y}px)`, transitionDuration: reduced ? '0ms' : `${STAR_MOVE_MS - 200}ms` }}>
      <path className="bs-star-icon" d={starPath(24, 11)} transform="scale(1 0.8) translate(0 -30)" />
    </g>
  );
}

/** A short banner announcing the star's move, above the board. */
function StarMovedBanner() {
  return (
    // Position on the outer group: the inner one's CSS animation sets `transform`, which would override it.
    // y 170 sits below the team cards across the top of the screen.
    <g transform={`translate(${VIEW_W / 2} 170)`}>
      <g className="star-banner">
        <rect x={-150} y={-26} width={300} height={52} rx={18} />
        <text y={2}>The star moved!</text>
      </g>
    </g>
  );
}

/** Signboard beside the star space's lighthouse: the one place the cost of a star is spelled out on the board itself. */
function PriceSign({ x, y, cost, reduced }: { x: number; y: number; cost: number; reduced: boolean }) {
  return (
    <g
      className="bs-sign"
      style={{ transform: `translate(${x}px, ${y}px)`, transitionDuration: reduced ? '0ms' : `${STAR_MOVE_MS}ms` }}
      data-testid="star-price-sign"
    >
      <rect className="bs-sign-post" x={-6} y={0} width={12} height={58} rx={3} />
      <ellipse className="bs-sign-post-shadow" cx={0} cy={58} rx={16} ry={5} />
      <g transform="translate(0 -6)">
        <rect className="bs-sign-board" x={-66} y={-72} width={132} height={72} rx={16} />
        <text className="bs-sign-title" x={0} y={-52}>
          STAR SHOP
        </text>
        <g transform="translate(0 -24)">
          <path className="bs-sign-star" d={starPath(14, 6)} transform="translate(-40 2) scale(1 0.85)" />
          <text className="bs-sign-eq" x={-16} y={8}>
            =
          </text>
          <g className="bs-sign-coin" transform="translate(14 -2)">
            <ellipse rx={14} ry={12} />
            <text y={5}>¢</text>
          </g>
          <text className="bs-sign-cost" x={38} y={8}>
            {cost}
          </text>
        </g>
      </g>
    </g>
  );
}

/** `names` are the players on this space per the server (not the animation), for screen readers and tests. */
function Space({
  i,
  x,
  y,
  kind,
  reward,
  loss,
  names,
}: {
  i: number;
  x: number;
  y: number;
  kind: SpaceKind;
  reward: number;
  loss: number;
  names: string[];
}) {
  const ry = SPACE_R * 0.62;
  return (
    <g className={`bs bs-${kind}`} transform={`translate(${x} ${y})`} data-testid={`space-${i}`}>
      <title>{[`Space ${i}`, ...names].join(', ')}</title>
      <ellipse cy={11} rx={SPACE_R} ry={ry} className="bs-side" />
      <ellipse rx={SPACE_R} ry={ry} className="bs-top" />
      <ellipse rx={SPACE_R - 8} ry={ry - 6} className="bs-inner" />
      {kind === 'coin' && (
        <g className="bs-coin-icon">
          <ellipse rx={15} ry={12} />
          <text y={5}>+{reward}</text>
        </g>
      )}
      {kind === 'lose' && (
        <g className="bs-lose-icon">
          <ellipse rx={15} ry={12} />
          <text y={5}>-{loss}</text>
        </g>
      )}
      {kind === 'star' && <path className="bs-star-icon" d={starPath(19, 8.5)} transform="scale(1 0.8)" />}
      {kind === 'start' && (
        <text className="bs-start-label" y={6}>
          START
        </text>
      )}
    </g>
  );
}

function starPath(outer: number, inner: number): string {
  const pts = Array.from({ length: 10 }, (_, k) => {
    const r = k % 2 === 0 ? outer : inner;
    const a = (k * Math.PI) / 5 - Math.PI / 2;
    return `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
  });
  return `M ${pts.join(' L ')} Z`;
}
