import { useEffect, useRef } from 'react';
import type { Socket } from 'socket.io-client';
import { lookAhead, type SpaceId } from '../../../shared/board';
import type { MatchPublicState } from '../../../shared/match';
import type { TurnEvent } from '../../../shared/turnEvents';
import { sfx } from '../../audio';
import { useReducedMotion } from '../../board/useBoardAnimation';
import { isOnline } from '../parts';
import { RunningEvents } from '../Fortunes';
import { Board, type RouteOption } from './Board';
import { shotFor, useTvCamera } from './camera';
import { sceneDuring, usePlayback, type Playback, type Scene } from './playback';

/** The roads out of a fork, numbered from the left-hand end of the list the rules give. */
export const routeOptions = (scene: Scene, from: SpaceId, exits: SpaceId[], stepsLeft: number): RouteOption[] =>
  exits.map((exit, i) => ({ exit, number: i + 1, ahead: lookAhead(scene.board, from, exit, stepsLeft) }));

/** Steps still to walk at this point of the playback. Null before the roll has been shown. */
export function stepsLeftIn(done: TurnEvent[]): number | null {
  // An item can change the roll before the first step, and Reverse Gear can run out of path.
  const last = done.map((e) => e.type).lastIndexOf('roll');
  const roll = done[last];
  if (roll?.type !== 'roll') return null;
  // An extra roll starts a second walk.
  const since = done.slice(last);
  return since.some((e) => e.type === 'land') ? 0 : roll.total - since.filter((e) => e.type === 'step' || e.type === 'back').length;
}

export function useTvBoard(s: MatchPublicState) {
  const reduced = useReducedMotion();
  const play = usePlayback(s, { reduced, frames: true });
  useMoveSounds(play);
  return { play, reduced };
}

export function TvBoard({ s, play, reduced, getSocket }: { s: MatchPublicState; play: Playback; reduced: boolean; getSocket: () => Socket | null }) {
  const { scene, event, busy } = play;
  const { turn } = s;
  const choice = busy ? null : s.choice;
  const options = choice?.kind === 'route' ? routeOptions(scene, choice.from, choice.options, turn!.stepsLeft) : [];
  const taken = useTaken(options, event);
  // A phone that drops out while steering lets go of the view.
  const steering = turn && isOnline(s, turn.activePlayerId) ? turn.activePlayerId : null;
  const camera = useTvCamera(getSocket, steering, shotFor(play, turn?.pawn ?? null, choice, options, reduced), reduced);
  return (
    <div className="gb-board-card gb-tv-board">
      <Board
        svgRef={camera.ref}
        scene={scene}
        teams={s.teams}
        doubled={s.doubled}
        active={turn?.pawn ?? null}
        event={event}
        progress={play.progress}
        lever={choice?.kind === 'lever' ? choice.lever : null}
        routes={choice?.kind === 'route' ? { from: choice.from, options, chosen: null } : taken}
      />
      <RunningEvents s={s} effects={sceneDuring(scene, event, play.progress, turn?.pawn ?? null).board.effects} />
      {camera.looking && (
        <p className="gb-looking" data-testid="looking">
          {camera.looking} is looking around
        </p>
      )}
    </div>
  );
}

/** Keeps the chosen road lit for a moment after the choice itself has gone. */
function useTaken(options: RouteOption[], event: TurnEvent | null) {
  const last = useRef<RouteOption[]>([]);
  if (options.length) last.current = options;
  if (event?.type !== 'route') return null;
  const chosen = last.current.find((o) => o.exit === event.to);
  return chosen ? { from: chosen.ahead.from, options: last.current, chosen: event.to } : null;
}

function useMoveSounds({ event, done }: Playback): void {
  const type = event?.type;
  useEffect(() => {
    if (type === 'step' || type === 'back') sfx.hop();
    if (type === 'roll') sfx.diceRoll();
  }, [type, done.length]);
}
