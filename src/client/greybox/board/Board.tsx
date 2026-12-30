import { memo, type ReactNode, type Ref } from 'react';
import {
  exitsFrom,
  kindNow,
  LEVERS,
  onPlatform,
  PLATFORM,
  SPACES,
  START,
  STOP_NAMES,
  stopsNow,
  type BoardState,
  type LeverId,
  type LookAhead,
  type SpaceId,
  type SpaceKind,
} from '../../../shared/board';
import { FULL_CAMERA } from '../../../shared/camera';
import type { MatchPublicTeam } from '../../../shared/match';
import { GATE, LUCKY_STRETCH, REGION_RULES, TRAP_AT, type LastingEvent, type RegionEffect } from '../../../shared/regions';
import type { TurnEvent } from '../../../shared/turnEvents';
import { Mark } from '../parts';
import { along, curvePath, EFFECT_SPOTS, LEVER_SPOTS, PLATFORM_CENTRE, PLATFORM_RADIUS, road, roads, SIGNS, SPACE_R, spot, type Curve, type Point, type Road } from './layout';
import { applyEvent, sceneDuring, type Scene } from './playback';

const STAR = 'M 0 -50 L 14 -18 L 48 -15 L 22 8 L 30 41 L 0 23 L -30 41 L -22 8 L -48 -15 L -14 -18 Z';

/** Symbols for the kinds of space, so none depends on its colour. Blue and Red show their coins instead. */
const ICONS: Partial<Record<SpaceKind, ReactNode>> = {
  lucky: <path d="M 0 0 A 6 6 0 1 1 -9 -5 A 6 6 0 1 1 0 -9 A 6 6 0 1 1 9 -5 A 6 6 0 1 1 0 0 M 0 -2 L 3 15" className="line" />,
  unlucky: <path d="M 4 -16 L -9 3 H -1 L -5 16 L 9 -4 H 1 Z" />,
  item: <path d="M -12 -5 H 12 V 13 H -12 Z M 0 -5 V 13 M 0 -5 C -14 -7 -8 -18 0 -5 C 8 -18 14 -7 0 -5" className="line" />,
  duel: <path d="M -12 -12 L 11 11 M 12 -12 L -11 11 M -12 5 L -5 12 M 12 5 L 5 12" className="line" />,
  boss: <path fillRule="evenodd" d="M -13 -3 A 13 13 0 1 1 13 -3 C 13 3 10 5 8 6 V 13 H -8 V 6 C -10 5 -13 3 -13 -3 Z M -8 -2 A 3.5 3.5 0 1 0 -1 -2 A 3.5 3.5 0 1 0 -8 -2 M 1 -2 A 3.5 3.5 0 1 0 8 -2 A 3.5 3.5 0 1 0 1 -2" />,
  // One person on their own.
  solo: <path d="M -5.5 -9 A 5.5 5.5 0 1 0 5.5 -9 A 5.5 5.5 0 1 0 -5.5 -9 M -11 14 C -11 -4 11 -4 11 14 Z" />,
  trickster: <path d="M -13 0 A 13 13 0 1 0 13 0 A 13 13 0 1 0 -13 0 M -13 0 H 13 M -6.5 -11 L 6.5 11 M 6.5 -11 L -6.5 11" className="line" />,
};
const LETTERS: Partial<Record<SpaceKind, string>> = { event: '!', chance: '?' };

function Space({ id, at, doubled, board }: { id: SpaceId; at: Point; doubled: boolean; board: BoardState }) {
  const kind = kindNow(board, id);
  const changed = LUCKY_STRETCH.includes(id) && kind === 'lucky';
  const coins = doubled ? 6 : 3;
  const text = kind === 'blue' ? `+${coins}` : kind === 'red' ? `−${coins}` : LETTERS[kind];
  return (
    <g transform={`translate(${at.x} ${at.y})`} className={`gbb-space ${kind}`} data-space={id} data-kind={kind}>
      {changed && <circle r={SPACE_R + 8} className="changed" />}
      <circle r={SPACE_R} />
      {text ? (
        <text y={kind === 'blue' || kind === 'red' ? 8 : 12} className={kind === 'blue' || kind === 'red' ? 'coins' : ''}>
          {text}
        </text>
      ) : (
        ICONS[kind]
      )}
      {id === START && (
        <text y={47} className="gbb-label">
          START
        </text>
      )}
    </g>
  );
}

function Roads({ list, quarters, className }: { list: Road[]; quarters: number; className: string }) {
  const lines = list.map((r) => road(r.from, r.to, quarters));
  const d = lines.map((c) => curvePath([c])).join(' ');
  return (
    <g className={`gbb-road ${className}`}>
      <path d={d} className="edge" />
      <path d={d} className="top" />
      {lines.map((c, i) => {
        const m = along(c, 0.5);
        return <path key={i} d="M -5 -8 L 6 0 L -5 8" className="arrow" transform={`translate(${m.x} ${m.y}) rotate(${m.angle})`} />;
      })}
    </g>
  );
}

function Sign({ id }: { id: keyof typeof SIGNS }) {
  const { at, sign } = SIGNS[id];
  const casino = id === 'casino';
  const market = id === 'market';
  return (
    <g className={`gbb-sign${casino ? ' casino' : market ? ' now' : ''}`} data-stop={id}>
      <path d={`M ${at.x} ${at.y} L ${sign.x} ${sign.y}`} />
      <circle cx={at.x} cy={at.y} r={8} />
      <rect x={sign.x - 50} y={sign.y - 17} width={100} height={34} rx={8} />
      <text x={sign.x} y={sign.y + 7}>
        {casino ? 'CASINO' : market ? 'MARKET' : 'SHOP'}
      </text>
      <title>{STOP_NAMES[id]}</title>
    </g>
  );
}

/** What regional Events have put on the board for a while. A gate and a trap show whose they are. */
function Effects({ effects, teams, quarters }: { effects: readonly RegionEffect[]; teams: BoardProps['teams']; quarters: number }) {
  const on = (kind: LastingEvent) => effects.find((e) => e.kind === kind);
  const [closed, toll, trap, express] = [on('closed'), on('toll'), on('trap'), on('express')];
  const sign = (kind: LastingEvent, { x, y }: Point, text: string, owner?: number) => (
    <g className={`gbb-sign now ${kind}`} transform={`translate(${x} ${y})`} data-testid={`on-board-${kind}`} data-team={owner}>
      <rect x={owner === undefined ? -52 : -64} y={-17} width={owner === undefined ? 104 : 128} height={34} rx={8} />
      <text x={owner === undefined ? 0 : 17} y={7}>
        {text}
      </text>
      {owner !== undefined && (
        <g transform="translate(-44 0)">
          <circle r={19} className="plate" />
          <Mark team={teams[owner]} />
        </g>
      )}
    </g>
  );
  const at = spot(TRAP_AT, quarters);
  return (
    <>
      {closed && (
        <g className="gbb-shut" data-testid="gate-shut">
          <path d={curvePath([road(GATE.from, GATE.to, 0)])} />
        </g>
      )}
      {express && sign('express', EFFECT_SPOTS.express, 'EXPRESS')}
      {closed && sign('closed', EFFECT_SPOTS.closed, 'CLOSED')}
      {toll && sign('toll', EFFECT_SPOTS.toll, `TOLL ${REGION_RULES.toll}`, toll.team)}
      {trap && (
        <g className="gbb-trap" transform={`translate(${at.x} ${at.y})`} data-testid="on-board-trap" data-team={trap.team}>
          <circle r={SPACE_R + 9} />
          <g transform="translate(-40 34)">
            <circle r={19} className="plate" />
            <Mark team={teams[trap.team]} />
          </g>
        </g>
      )}
    </>
  );
}

/** Everything that only changes when a lever is pulled or an Event changes the roads. Kept apart so moving pawns don't redraw it. */
const Ground = memo(function Ground({ quarter, bridgeReversed, turning, doubled, glow, running }: { quarter: number; bridgeReversed: boolean; turning: number; doubled: boolean; glow: string; running: string }) {
  // Only which Events run matters here, and never whose they are.
  const board: BoardState = { quarter, bridgeReversed, locked: [], effects: running ? running.split(' ').map((kind) => ({ kind: kind as LastingEvent, team: 0, until: 0 })) : [] };
  const { ground, express, platform, bridge } = roads(board);
  const quarters = quarter + turning;
  const onBridge = bridge.flatMap((r) => [r.from, r.to]);
  const spaces = (list: readonly SpaceId[]) => list.map((id) => <Space key={id} id={id} at={spot(id, quarters)} doubled={doubled} board={board} />);
  return (
    <>
      <circle cx={PLATFORM_CENTRE.x} cy={PLATFORM_CENTRE.y} r={PLATFORM_RADIUS} className="gbb-platform" />
      <circle cx={PLATFORM_CENTRE.x} cy={PLATFORM_CENTRE.y} r={PLATFORM_RADIUS - 13} className="gbb-platform-teeth" transform={`rotate(${quarters * 90} ${PLATFORM_CENTRE.x} ${PLATFORM_CENTRE.y})`} />
      {glow && <path d={glow} className="gbb-glow" data-testid="glow" />}
      <Roads list={ground} quarters={quarter} className="ground" />
      <Roads list={express} quarters={quarter} className="express" />
      <Roads list={platform} quarters={quarters} className="platform" />
      {spaces(SPACES.filter((s) => !onPlatform(s) && !onBridge.includes(s)))}
      {spaces(PLATFORM)}
      <Roads list={bridge} quarters={0} className="bridge" />
      {spaces([...new Set(onBridge)])}
      {[...new Set(stopsNow(board).map((stop) => stop.id))].map((id) => (
        <Sign key={id} id={id} />
      ))}
    </>
  );
});

function Lever({ id, scene, pull }: { id: LeverId; scene: Scene; pull: number }) {
  const at = LEVER_SPOTS[id];
  const base = spot(LEVERS[id], 0);
  const locked = scene.board.locked.includes(id);
  const thrown = id === 'platform' ? scene.board.quarter % 2 === 1 : scene.board.bridgeReversed;
  const from = thrown ? 32 : -32;
  return (
    <g className={`gbb-lever${locked ? ' locked' : ''}`} data-testid={`lever-${id}`} data-locked={locked}>
      <path d={`M ${base.x} ${base.y} L ${at.x} ${at.y}`} className="tie" />
      <g transform={`translate(${at.x} ${at.y})`}>
        <g transform={`rotate(${from * (1 - 2 * pull)} 0 8)`}>
          <path d="M 0 8 V -26" className="stick" />
          <circle cy={-28} r={10} className="knob" />
        </g>
        <path d="M -20 18 L -14 4 H 14 L 20 18 Z" className="base" />
        <text y={38}>{id === 'platform' ? 'PLATFORM' : 'BRIDGE'}</text>
        {locked && (
          <g transform="translate(26 -8)" className="lock">
            <path d="M -6 0 V -6 A 6 6 0 0 1 6 -6 V 0" />
            <rect x={-10} y={-1} width={20} height={16} rx={3} />
          </g>
        )}
      </g>
    </g>
  );
}

/** One way on from a fork, numbered the same on the TV and the phone. */
export interface RouteOption {
  exit: SpaceId;
  number: number;
  ahead: LookAhead;
}

function RouteOptions({ from, options, chosen, board }: { from: SpaceId; options: RouteOption[]; chosen: SpaceId | null; board: BoardState }) {
  const lines = routeLines(from, options, board);
  return (
    <g className="gbb-routes">
      {options.map(({ exit, number, ahead }, i) => {
        if (chosen && exit !== chosen) return null;
        const end = spot(ahead.spaces.at(-1)!, board.quarter);
        const badge = badgeSpot(lines[i][0], lines.filter((_, j) => j !== i).map((l) => l[0]));
        return (
          <g key={exit} data-testid={`route-${number}`} data-exit={exit}>
            <circle cx={end.x} cy={end.y} r={SPACE_R + 9} className={ahead.lands ? 'target' : 'target fork'} />
            <g transform={`translate(${badge.x} ${badge.y})`} className="badge">
              <circle r={26} />
              <text y={13}>{number}</text>
            </g>
          </g>
        );
      })}
    </g>
  );
}

const routeLines = (from: SpaceId, options: RouteOption[], board: BoardState) =>
  options.map(({ ahead }) => ahead.spaces.map((to, i) => road(i ? ahead.spaces[i - 1] : from, to, board.quarter)));

/** Beside the first step of a road, on the side away from the other roads. */
function badgeSpot(curve: Curve, others: Curve[]): Point {
  const m = along(curve, 0.75);
  const a = (m.angle * Math.PI) / 180;
  const sides = [1, -1].map((k) => ({ x: m.x - Math.sin(a) * 50 * k, y: m.y + Math.cos(a) * 50 * k }));
  const clear = (p: Point) => Math.min(...others.map((c) => [0.3, 0.7, 1].map((t) => along(c, t))).flat().map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
  return clear(sides[0]) >= clear(sides[1]) ? sides[0] : sides[1];
}

const PER_ROW = 6;
/** Closest a pawn's centre comes to the side of the board. */
const EDGE = 36;
/** Pawns stand above their space, side by side. On the star they stand in front of it, so its price stays readable. */
export function pawnOffset(index: number, count: number, onStar: boolean): Point {
  const row = Math.floor(index / PER_ROW);
  const inRow = Math.min(PER_ROW, count - row * PER_ROW);
  const spread = count > 4 ? 44 : 52;
  return { x: ((index % PER_ROW) - (inRow - 1) / 2) * spread, y: (onStar ? 66 : -40) - row * 52 };
}

interface BoardProps {
  scene: Scene;
  teams: Pick<MatchPublicTeam, 'color' | 'shape' | 'name' | 'pawns'>[];
  doubled: boolean;
  /** Pawn whose turn it is. */
  active: number | null;
  event?: TurnEvent | null;
  progress?: number;
  routes?: { from: SpaceId; options: RouteOption[]; chosen: SpaceId | null } | null;
  /** A lever someone is deciding about. */
  lever?: LeverId | null;
  svgRef?: Ref<SVGSVGElement>;
  viewBox?: string;
  children?: ReactNode;
}

export function Board({ scene, teams, doubled, active, event = null, progress = 0, routes, lever, svgRef, viewBox, children }: BoardProps) {
  const { board, star } = sceneDuring(scene, event, progress, active);
  const pulling = event?.type === 'lever' && event.pulled ? event.lever : null;
  const ease = progress * progress * (3 - 2 * progress);
  // The lever moves first, and then the platform turns.
  const turning = pulling === 'platform' ? smoothstep((progress - 0.25) / 0.65) : 0;
  const quarters = board.quarter + turning;
  const flipped = pulling === 'bridge' && progress > 0.5;

  const lit = routes?.options.filter((o) => !routes.chosen || o.exit === routes.chosen) ?? [];
  const glow = routes ? routeLines(routes.from, lit, board).map(curvePath).join(' ') : '';

  const walked = active === null ? null : event?.type === 'step' ? along(road(scene.pawns[active], event.to, board.quarter), ease) : event?.type === 'back' ? along(road(event.to, scene.pawns[active], board.quarter), 1 - ease) : null;
  // Pawns that jump, swap or are blown back go straight there.
  const jumping = event?.type === 'warp' ? event.moves.map(({ pawn, to }) => ({ id: pawn, at: between(spot(scene.pawns[pawn], quarters), spot(to, quarters), ease) })) : [];
  const moves = walked ? [{ id: active!, at: walked as Point }] : jumping;
  const pawns = teams.flatMap((team) => team.pawns.map((p) => ({ id: p.id, team, space: scene.pawns[p.id] })));
  // A pawn that has reached the end of its step stands there, though the step stays on screen a little longer.
  const standing = event && active !== null && progress === 1 ? applyEvent(scene, event, active).pawns : scene.pawns;
  const site = event?.type === 'signal' && progress > 0.5 ? event.site : star.site;
  const starAt = star.price ? spot(site, quarters) : null;
  const nextAt = star.next ? spot(star.next, quarters) : null;
  const sold = event?.type === 'star' && event.result === 'bought';
  return (
    <svg ref={svgRef} className="gbb" viewBox={viewBox ?? `0 0 ${FULL_CAMERA.w} ${FULL_CAMERA.h}`} role="img" aria-label="Game board" data-testid="board" data-quarter={board.quarter} data-bridge={board.bridgeReversed ? 'reversed' : 'forward'}>
      <Ground quarter={board.quarter} bridgeReversed={board.bridgeReversed !== flipped} turning={turning} doubled={doubled} glow={glow} running={board.effects.map((e) => e.kind).join(' ')} />
      <Effects effects={board.effects} teams={teams} quarters={quarters} />
      {(Object.keys(LEVERS) as LeverId[]).map((id) => (
        <Lever key={id} id={id} scene={scene} pull={pulling === id ? smoothstep(progress / 0.3) : 0} />
      ))}
      {lever && <circle cx={LEVER_SPOTS[lever].x} cy={LEVER_SPOTS[lever].y - 4} r={48} className="gbb-focus" />}
      {nextAt && (
        <g transform={`translate(${nextAt.x} ${nextAt.y})`} className={`gbb-star next${event?.type === 'preview' ? ' new' : ''}`} data-testid="next-star" data-space={star.next}>
          <path d={STAR} transform="scale(0.94)" />
          <text y={7}>NEXT</text>
        </g>
      )}
      {starAt && (
        <g transform={`translate(${starAt.x} ${starAt.y - (sold ? 90 * ease : 0)})`} style={{ opacity: sold ? 1 - ease : 1 }} className="gbb-star" data-testid="star" data-space={site}>
          <path d={STAR} transform="scale(1.12)" />
          <text y={12}>{star.price}</text>
        </g>
      )}
      {pawns
        .map((p) => {
          const moving = moves.find((m) => m.id === p.id);
          if (moving) return { ...p, x: moving.at.x, y: moving.at.y - 40 - 26 * Math.sin(Math.PI * progress), on: moving.at, stem: true };
          const here = pawns.filter((q) => q.space === p.space && !moves.some((m) => m.id === q.id));
          const base = spot(p.space, quarters);
          const at = (i: number) => pawnOffset(i, here.length, p.space === star.site || p.space === star.next);
          const off = at(here.indexOf(p));
          // Next to the edge, the whole group moves in so nobody is cut off.
          const xs = here.map((_, i) => base.x + at(i).x);
          const nudge = Math.max(0, EDGE - Math.min(...xs)) - Math.max(0, Math.max(...xs) - (1600 - EDGE));
          return { ...p, x: base.x + off.x + nudge, y: base.y + off.y, on: { x: base.x + off.x / 3, y: base.y }, stem: here.length < 4 && off.y < 0 };
        })
        // Lower on the screen is nearer, and the pawn that is playing stands in front.
        .sort((a, b) => Number(a.id === active) - Number(b.id === active) || a.y - b.y)
        .map((p) => (
          <g key={p.id} className={`gbb-pawn${p.id === active ? ' active' : ''}`} data-testid={`pawn-${p.id}`} data-space={standing[p.id]}>
            {p.stem && <path d={`M ${p.on.x} ${p.on.y + 4} L ${p.x - 7} ${p.y + 10} H ${p.x + 7} Z`} className="stem" />}
            <g transform={`translate(${p.x} ${p.y})`}>
              {p.id === active && <circle r={34} className="halo" />}
              <g transform="scale(2.05)">
                <Mark team={p.team} pawn={p.id} />
              </g>
            </g>
          </g>
        ))}
      {routes && <RouteOptions {...routes} board={board} />}
      {children}
    </svg>
  );
}

const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function smoothstep(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}
