import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { PlayerPrivateState, PublicState } from '../../shared/types';
import { IslandBoard } from '../board/IslandBoard';
import { spacePoints } from '../board/path';
import { FULL_CAMERA, centerCamera } from '../board/cameraMath';
import { usePanZoom, ZOOM_STEP } from '../board/usePanZoom';
import { useCameraSender } from './useCameraSender';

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
  const { camera, setCamera, zoom, ref, handlers } = usePanZoom(FULL_CAMERA);
  const [lookAroundOn, setLookAroundOn] = useState(false);

  const isMyTurn = s.turn?.activePlayerId === me.playerId && BOARD_PHASES.has(s.phase);
  // Looking around only makes sense during your own board turn; if the turn moves on, stop offering it
  // (the sender hook below also fires the "stop" the instant `enabled` goes false).
  useEffect(() => {
    if (!isMyTurn) setLookAroundOn(false);
  }, [isMyTurn]);
  useCameraSender(getSocket, lookAroundOn && isMyTurn, camera);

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
        ref={ref}
        className="board-tab-view"
        style={{ touchAction: 'none' }}
        {...handlers}
      >
        <IslandBoard state={s} viewBox={camera} variant="phone" />
      </div>
      <div className="board-tab-controls">
        <div className="row">
          <button className="btn small" onClick={() => zoom(1 / ZOOM_STEP)} aria-label="Zoom out" data-testid="board-zoom-out">
            −
          </button>
          <button className="btn small" onClick={() => zoom(ZOOM_STEP)} aria-label="Zoom in" data-testid="board-zoom-in">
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
