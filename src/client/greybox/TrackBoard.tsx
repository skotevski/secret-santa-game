import { useEffect, useRef, useState } from 'react';
import { TEMP_TRACK, type MatchPublicState } from '../../shared/match';
import { sfx } from '../audio';
import { useReducedMotion } from '../board/useBoardAnimation';
import { Mark } from './parts';

const HOP_MS = 280;
const CX = 500;
const CY = 320;

/** Pawns gather inside the loop, up to this many to a row. */
const PAWN = 54;
const PER_ROW = 4;

const at = (space: number) => {
  const a = Math.PI + (space / TEMP_TRACK.spaces) * 2 * Math.PI;
  return { x: CX + 415 * Math.cos(a), y: CY + 250 * Math.sin(a) };
};

/** The place of pawn `n` of `count` on a space, clear of the space itself. */
function pawnSpot(space: number, n: number, count: number) {
  const { x, y } = at(space);
  const columns = Math.min(PER_ROW, count);
  const rows = Math.ceil(count / PER_ROW);
  const length = Math.hypot(CX - x, CY - y);
  const [dx, dy] = [(CX - x) / length, (CY - y) / length];
  const away = 50 + (Math.abs(dx) * columns * PAWN) / 2 + (Math.abs(dy) * rows * PAWN) / 2;
  return {
    x: x + dx * away + ((n % PER_ROW) - (columns - 1) / 2) * PAWN,
    y: y + dy * away + (Math.floor(n / PER_ROW) - (rows - 1) / 2) * PAWN,
  };
}

/**
 * Where to draw the moving pawn. The server moves it in one step, so this walks it along the turn's path.
 * Display only: a new screen, a new turn and reduced motion go straight to the real position.
 */
function useWalk(turn: MatchPublicState['turn']): number | null {
  const reduced = useReducedMotion();
  const shown = useRef({ turnId: turn?.turnId ?? 0, step: (turn?.path.length ?? 1) - 1 });
  const [, redraw] = useState(0);
  const last = (turn?.path.length ?? 1) - 1;
  if (turn && turn.turnId !== shown.current.turnId) shown.current = { turnId: turn.turnId, step: 0 };
  if (reduced) shown.current.step = last;
  const { step } = shown.current;
  useEffect(() => {
    if (step >= last) return;
    const timer = setTimeout(() => {
      shown.current.step++;
      sfx.hop();
      redraw((n) => n + 1);
    }, HOP_MS);
    return () => clearTimeout(timer);
  }, [step, last, turn?.turnId]);
  return turn ? turn.path[Math.min(step, last)] : null;
}

/** The temporary 12-space loop. Stage 3 replaces it with the real board. */
export function TrackBoard({ s }: { s: MatchPublicState }) {
  const walking = useWalk(s.turn);
  const pawns = s.teams.flatMap((team) =>
    team.pawns.map((p) => ({ ...p, team, active: p.id === s.turn?.pawn, space: p.id === s.turn?.pawn ? walking! : p.space })),
  );
  return (
    <svg className="gb-board" viewBox="0 0 1000 640" role="img" aria-label="Temporary board" data-testid="board">
      <ellipse cx={CX} cy={CY} rx={415} ry={250} className="gb-track" />
      {Array.from({ length: TEMP_TRACK.spaces }, (_, i) => {
        const { x, y } = at(i);
        const kind = TEMP_TRACK.blue.includes(i) ? 'blue' : TEMP_TRACK.red.includes(i) ? 'red' : i === 0 ? 'start' : 'plain';
        return (
          <g key={i} transform={`translate(${x} ${y})`} className={`gb-space ${kind}`}>
            <circle r={44} />
            <text y={10}>{{ blue: '+3', red: '−3', start: 'Start', plain: i }[kind]}</text>
          </g>
        );
      })}
      {s.star && (
        <g transform={`translate(${at(s.star.space).x} ${at(s.star.space).y})`} className="gb-star" data-testid="star" data-space={s.star.space}>
          <path d="M 0 -56 L 15 -20 L 54 -17 L 24 8 L 34 46 L 0 25 L -34 46 L -24 8 L -54 -17 L -15 -20 Z" />
          <text y={11}>{s.star.price}</text>
        </g>
      )}
      {pawns.map((p) => {
        const here = pawns.filter((q) => q.space === p.space);
        const { x, y } = pawnSpot(p.space, here.indexOf(p), here.length);
        return (
          <g
            key={p.id}
            className="gb-pawn"
            style={{ transform: `translate(${x}px, ${y}px)` }}
            data-testid={`pawn-${p.id}`}
            data-space={p.space}
          >
            {p.active && <circle r={33} className="gb-active" />}
            <g transform="scale(1.9)">
              <Mark team={p.team} pawn={p.id} />
            </g>
          </g>
        );
      })}
      <g className="gb-centre">
        {s.turn?.roll ? (
          <text x={CX + 70} y={CY + 10} className="gb-roll" data-testid="rolled">
            Rolled {s.turn.roll}
          </text>
        ) : (
          <text x={CX + 70} y={CY + 10}>★ Star: {s.star?.price} coins</text>
        )}
      </g>
    </svg>
  );
}
