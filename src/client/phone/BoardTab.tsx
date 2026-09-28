import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { PlayerPrivateState, PublicState } from '../../shared/types';
import { IslandBoard } from '../board/IslandBoard';
import { spacePoints } from '../board/path';
import { FULL_CAMERA, centerCamera, panCamera, zoomCamera, type CameraRect } from '../board/cameraMath';
import { useCameraSender } from './useCameraSender';

const ZOOM_STEP = 1.35;
/** Phases where the piece is actually moving around the board (vs. a minigame or standings screen). */
const BOARD_PHASES = new Set(['awaitRoll', 'starDecision', 'turnEnd']);

/**
 * Phone Board tab: a live, read-only view of the same island board the TV shows (same `IslandBoard`
 * component — same pawns, hops, coin effects, moving star), pinch-to-zoom / drag-to-pan, plus the
 * "Look around on the TV" toggle for whoever's board turn it is.
 */
export function BoardTab({
  s,
  me,
  getSocket,
}: {
  s: PublicState;
  me: PlayerPrivateState;
  getSocket: () => Socket | null | undefined;
}) {
  const [camera, setCamera] = useState<CameraRect>(FULL_CAMERA);
  const [lookAroundOn, setLookAroundOn] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ mid: { x: number; y: number }; dist: number } | null>(null);

  const isMyTurn = s.turn?.activePlayerId === me.playerId && BOARD_PHASES.has(s.phase);
  // Looking around only makes sense during your own board turn; if the turn moves on, stop offering it
  // (the sender hook below also fires the "stop" the instant `enabled` goes false).
  useEffect(() => {
    if (!isMyTurn) setLookAroundOn(false);
  }, [isMyTurn]);
  useCameraSender(getSocket, lookAroundOn && isMyTurn, camera);

  const midDist = () => {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return { mid: pts[0] ?? { x: 0, y: 0 }, dist: 0 };
    const [a, b] = pts;
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = midDist();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const now = midDist();
    if (!g) {
      gesture.current = now;
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    const viewportW = rect?.width || 1;
    const viewportH = rect?.height || 1;
    const dxPx = now.mid.x - g.mid.x;
    const dyPx = now.mid.y - g.mid.y;
    setCamera((cam) => {
      let next = cam;
      if (dxPx || dyPx) next = panCamera(next, dxPx, dyPx, viewportW);
      if (pointers.current.size === 2 && g.dist > 0 && now.dist > 0) {
        const anchorPx = rect ? { x: now.mid.x - rect.left, y: now.mid.y - rect.top } : now.mid;
        next = zoomCamera(next, now.dist / g.dist, anchorPx, { w: viewportW, h: viewportH });
      }
      return next;
    });
    gesture.current = now;
  };
  const endPointer = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    gesture.current = pointers.current.size > 0 ? midDist() : null;
  };

  const zoomButton = (factor: number) => () => {
    const rect = containerRef.current?.getBoundingClientRect();
    const w = rect?.width || 1;
    const h = rect?.height || 1;
    setCamera((cam) => zoomCamera(cam, factor, { x: w / 2, y: h / 2 }, { w, h }));
  };

  const centerOn = (playerId: string | undefined) => () => {
    const p = s.players.find((pl) => pl.id === playerId);
    if (!p) return;
    const pts = spacePoints(s.rules.boardSize);
    const at = pts[((p.position % pts.length) + pts.length) % pts.length];
    setCamera((cam) => centerCamera(cam, at.x, at.y));
  };

  const myTeam = s.teams.find((t) => t.id === me.teamId);

  return (
    <div className="board-tab" data-testid="board-tab">
      <div
        ref={containerRef}
        className="board-tab-view"
        style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={endPointer}
      >
        <IslandBoard state={s} viewBox={camera} variant="phone" />
      </div>
      <div className="board-tab-controls">
        <div className="row">
          <button className="btn small" onClick={zoomButton(1 / ZOOM_STEP)} aria-label="Zoom out" data-testid="board-zoom-out">
            −
          </button>
          <button className="btn small" onClick={zoomButton(ZOOM_STEP)} aria-label="Zoom in" data-testid="board-zoom-in">
            +
          </button>
          <button className="btn small" onClick={centerOn(me.playerId)} data-testid="board-center-me">
            Center on me
          </button>
          <button className="btn small" onClick={centerOn(s.turn?.activePlayerId)} disabled={!s.turn} data-testid="board-center-active">
            Center on active player
          </button>
        </div>
        {isMyTurn && (
          <button
            className={`btn wide${lookAroundOn ? ' primary' : ''}`}
            onClick={() => setLookAroundOn((v) => !v)}
            data-testid="look-around-toggle"
          >
            {lookAroundOn ? 'Stop looking around' : 'Look around on the TV'}
          </button>
        )}
      </div>
      <div className="board-legend" data-testid="board-legend">
        <span>
          <span className="legend-swatch legend-coin">+</span> coin space
        </span>
        <span>
          <span className="legend-swatch legend-lose">−</span> coin-loss space
        </span>
        <span>
          <span className="legend-swatch legend-star">★</span> star
        </span>
        <span>
          <span className="legend-swatch legend-me" style={{ ['--team' as string]: myTeam?.color ?? '#888' }} /> your pawn
        </span>
      </div>
    </div>
  );
}
