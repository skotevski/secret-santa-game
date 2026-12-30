import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { LEVERS, type LeverId, type SpaceId } from '../../../shared/board';
import { clampCameraRect, FULL_CAMERA, type CameraRect } from '../../../shared/camera';
import { isEncounterStep } from '../../../shared/encounters';
import type { MatchDecision } from '../../../shared/match';
import { eventSettled } from '../../../shared/turnEvents';
import { EV, type CameraFeedMessage, type PlayerId } from '../../../shared/types';
import { cameraNear, lerpCamera } from '../../board/cameraMath';
import { along, LEVER_SPOTS, PLATFORM_CENTRE, PLATFORM_RADIUS, road, spot, type Point } from './layout';
import type { RouteOption } from './Board';
import type { Playback } from './playback';

/** Fraction of the remaining distance the camera closes per second. */
const FOLLOW_SPEED = 3.2;
const MANUAL_SPEED = 7;
/** Q283: how long after a player last moved the camera it goes back to following the game. */
const RESUME_MS = 1200;
const FOLLOW_W = 860;

const around = ({ x, y }: Point, w: number): CameraRect => clampCameraRect({ x: x - w / 2, y: y - (w * 9) / 32, w, h: (w * 9) / 16 });

/** The smallest view that shows all these points with room to spare, but no closer than `least` wide. */
export function framing(points: Point[], least = 760): CameraRect {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.max(least, right - left + 260, ((bottom - top + 220) * 16) / 9);
  return around({ x: (left + right) / 2, y: (top + bottom) / 2 }, w);
}

export const leverShot = (lever: LeverId): CameraRect =>
  lever === 'platform'
    ? framing([{ x: PLATFORM_CENTRE.x - PLATFORM_RADIUS, y: PLATFORM_CENTRE.y - PLATFORM_RADIUS }, { x: PLATFORM_CENTRE.x + PLATFORM_RADIUS, y: PLATFORM_CENTRE.y + PLATFORM_RADIUS }, LEVER_SPOTS.platform, spot(LEVERS.platform, 0)])
    : framing([LEVER_SPOTS.bridge, spot('H', 0), spot('b', 0), spot('B', 0)]);

const HUB_SHOT = framing([{ x: PLATFORM_CENTRE.x - PLATFORM_RADIUS, y: PLATFORM_CENTRE.y - PLATFORM_RADIUS }, { x: PLATFORM_CENTRE.x + PLATFORM_RADIUS, y: PLATFORM_CENTRE.y + PLATFORM_RADIUS }]);

/** Every space a road choice leads to, and the fork itself. */
export const routeShot = (from: SpaceId, options: RouteOption[], quarter: number, least?: number): CameraRect =>
  framing([from, ...options.flatMap((o) => o.ahead.spaces)].map((s) => spot(s, quarter)), least);

/**
 * What the TV should look at: the whole board between moves, the pawn while it walks, and all of a choice while
 * someone decides. Anything that happens elsewhere on the board is shown from the overview.
 */
export function shotFor({ scene, event, progress, busy }: Playback, pawn: number | null, choice: MatchDecision | null, options: RouteOption[], reduced: boolean): CameraRect {
  const { quarter } = scene.board;
  if (pawn === null) return FULL_CAMERA;
  if (!busy || !event) {
    if (choice?.kind === 'route') return routeShot(choice.from, options, quarter);
    if (choice?.kind === 'lever') return leverShot(choice.lever);
    // Something offered on the spot has nothing to do with where the pawn stands.
    const here = choice && !['walk', 'item', 'defend', 'bossCard', 'bossSwitch', 'reel', 'nominate'].includes(choice.kind) && !isEncounterStep(choice.kind) && !(choice.kind === 'credit' && choice.later);
    return here ? around(spot(scene.pawns[pawn], quarter), FOLLOW_W) : FULL_CAMERA;
  }
  // Following is movement in itself, so someone who asked for less gets the overview.
  if (reduced) return FULL_CAMERA;
  switch (event.type) {
    case 'lever':
      return event.pulled ? leverShot(event.lever) : around(spot(scene.pawns[pawn], quarter), FOLLOW_W);
    // These can be about any pawn or team, anywhere on the board.
    case 'preview':
    case 'signal':
    case 'warp':
    case 'use':
    case 'block':
    case 'snatch':
    case 'coins':
    case 'stars':
    case 'contest':
    case 'ticket':
    case 'duel':
    case 'rival':
    case 'stake':
    case 'raise':
    case 'reply':
    case 'solo':
    case 'ready':
    case 'bets':
    case 'betsSettled':
    case 'outcome':
    case 'left':
    case 'drain':
    case 'drained':
    case 'steps':
    case 'boss':
    case 'bossShown':
    case 'bossCard':
    case 'survival':
    case 'surge':
    case 'bounty':
    case 'donation':
    case 'purge':
    case 'fizzle':
    case 'auction':
    case 'bids':
    case 'tosses':
    case 'penalty':
    case 'slowed':
    case 'missShop':
    case 'trickster':
    case 'backwards':
    case 'bags':
    case 'chance':
    case 'reel':
    case 'nominated':
    case 'exchange':
    case 'fortune':
    case 'shopChange':
      return FULL_CAMERA;
    case 'boosted':
      return HUB_SHOT;
    case 'region': {
      // First the question, and then what changed.
      if (!event.got || !eventSettled(event, progress)) return FULL_CAMERA;
      if (event.region === 'hub') return HUB_SHOT;
      return framing((event.region === 'east' ? ['p58', 'G', 'E'] : ['b', 'p20', 'p22']).map((space) => spot(space, quarter)), 1000);
    }
    case 'star':
      // First the sale, then the whole board to show where the star went.
      if (event.result === 'bought' && progress > 0.45) return FULL_CAMERA;
      break;
    case 'step':
      return around(along(road(scene.pawns[pawn], event.to, quarter), progress), FOLLOW_W);
    case 'back':
      return around(along(road(event.to, scene.pawns[pawn], quarter), 1 - progress), FOLLOW_W);
  }
  return around(spot(scene.pawns[pawn], quarter), FOLLOW_W);
}

export interface TvCamera {
  /** Attach to the board. The view moves on every frame, so it is set directly instead of redrawing the board. */
  ref: (svg: SVGSVGElement | null) => void;
  /** Who is steering the view from their phone. */
  looking: string | null;
}

/** Eases the TV towards `target`, except while the active player is steering it and for a moment afterwards. */
export function useTvCamera(getSocket: () => Socket | null, activePlayerId: PlayerId | null, target: CameraRect, reduced: boolean): TvCamera {
  const svg = useRef<SVGSVGElement | null>(null);
  const now = useRef<CameraRect>(target);
  const goal = useRef(target);
  goal.current = target;
  const manual = useRef<{ view: CameraRect; until: number } | null>(null);
  const [looking, setLooking] = useState<string | null>(null);

  // A new controller always starts with the game's own view.
  useEffect(() => {
    manual.current = null;
    setLooking(null);
    const socket = getSocket();
    if (!socket) return;
    const onCamera = (msg: CameraFeedMessage) => {
      if (msg.playerId !== activePlayerId) return;
      // The phone only sends a view when its player moves it. Letting go hands the camera back at once.
      manual.current = msg.active && msg.view ? { view: msg.view, until: performance.now() + RESUME_MS } : null;
      setLooking(manual.current && msg.name);
    };
    socket.on(EV.camera, onCamera);
    return () => void socket.off(EV.camera, onCamera);
  }, [activePlayerId, getSocket]);

  useEffect(() => {
    let last = performance.now();
    let id = requestAnimationFrame(function frame(time) {
      const dt = Math.min(0.1, Math.max(0, time - last) / 1000);
      last = time;
      if (manual.current && time > manual.current.until) {
        manual.current = null;
        setLooking(null);
      }
      const to = manual.current?.view ?? goal.current;
      const at = now.current;
      if (at !== to) {
        const speed = manual.current ? MANUAL_SPEED : FOLLOW_SPEED;
        now.current = reduced || cameraNear(at, to, 0.3) ? to : lerpCamera(at, to, 1 - Math.exp(-speed * dt));
        show(svg.current, now.current);
      }
      id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  }, [reduced]);

  return {
    ref: (el) => {
      svg.current = el;
      show(el, now.current);
    },
    looking,
  };
}

function show(svg: SVGSVGElement | null, { x, y, w, h }: CameraRect): void {
  svg?.setAttribute('viewBox', `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
}

