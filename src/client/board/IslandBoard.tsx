import { useMemo } from 'react';
import type { PublicState } from '../../shared/types';
import { CoinShower } from './CoinShower';
import { DiceBlock } from './DiceBlock';
import { Pawn } from './Pawn';
import { SPACE_R, VIEW_H, VIEW_W, spacePoints, trailPathD } from './path';
import { Scenery } from './Scenery';
import { useBoardAnimation, useReducedMotion } from './useBoardAnimation';
import './board.css';

type SpaceKind = 'start' | 'coin' | 'star' | 'plain';

/** Keeps the dice block clear of the team cards across the top of the screen. */
const DICE_MIN_Y = 200;

export function IslandBoard({ state }: { state: PublicState }) {
  const { rules } = state;
  const spaces = useMemo(() => spacePoints(rules.boardSize), [rules.boardSize]);
  const trailD = useMemo(() => trailPathD(), []);
  const reduced = useReducedMotion();
  const { shownPos, hopCount, dice, coinShowers } = useBoardAnimation(state, reduced);

  const kindOf = (i: number): SpaceKind =>
    i === rules.starSpace ? 'star' : rules.coinSpaces.includes(i) ? 'coin' : i === 0 ? 'start' : 'plain';
  const teamColor = (id: string | null) => state.teams.find((t) => t.id === id)?.color ?? '#888';
  // While a roll plays out, the spotlight stays on the mover even though the server has moved on to the next turn.
  const focusId = dice?.playerId ?? state.turn?.activePlayerId;

  // Fan out pieces that share a space: rows of up to 4, in joining order.
  const bySpace = new Map<number, string[]>();
  for (const p of state.players) {
    const at = shownPos(p.id, p.position);
    bySpace.set(at, [...(bySpace.get(at) ?? []), p.id]);
  }
  const pawns = state.players.map((p) => {
    const at = shownPos(p.id, p.position);
    const group = bySpace.get(at)!;
    const k = group.indexOf(p.id);
    const cols = Math.min(group.length, 4);
    const rows = Math.ceil(group.length / 4);
    const col = k % 4;
    const row = Math.floor(k / 4);
    const rowCols = row === rows - 1 ? group.length - row * 4 : cols;
    const x = spaces[at].x + (col - (rowCols - 1) / 2) * 26;
    const y = spaces[at].y + (row - (rows - 1) / 2) * 15 + 4;
    return { p, x, y, alone: group.length === 1 };
  });
  // Paint back to front, with the spotlit piece on top.
  pawns.sort((a, b) => (a.p.id === focusId ? 1 : b.p.id === focusId ? -1 : a.y - b.y));

  const diceAnchor = dice && pawns.find((w) => w.p.id === dice.playerId);
  const diceAt =
    diceAnchor &&
    (diceAnchor.y - 150 >= DICE_MIN_Y ? { x: diceAnchor.x, y: diceAnchor.y - 150 } : { x: diceAnchor.x + 95, y: diceAnchor.y - 60 });

  return (
    <svg className="island" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Game board">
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
            return w && <CoinShower key={`${c.key}-${id}`} x={w.x} y={w.y} amount={c.amount} />;
          }),
        )}
      </g>
      {dice && diceAt && <DiceBlock key={dice.key} x={diceAt.x} y={diceAt.y} value={dice.value} spinning={dice.spinning} sides={rules.dieSides} />}
    </svg>
  );
}

/** `names` are the players on this space per the server (not the animation), for screen readers and tests. */
function Space({ i, x, y, kind, reward, names }: { i: number; x: number; y: number; kind: SpaceKind; reward: number; names: string[] }) {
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
