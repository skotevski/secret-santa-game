import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { kindOf, KINDS, LEVER_NAMES, leverAt, routeName, START, STOP_NAMES, type LookAhead, type SpaceId } from '../../../shared/board';
import { FULL_CAMERA } from '../../../shared/camera';
import { pawnLetter, type MatchPrivateState, type MatchPublicState } from '../../../shared/match';
import { centerCamera } from '../../board/cameraMath';
import { usePanZoom, ZOOM_STEP } from '../../board/usePanZoom';
import { useCameraSender } from '../../phone/useCameraSender';
import { nameOf } from '../parts';
import { Board } from './Board';
import { leverShot, routeShot } from './camera';
import { along, road, spot } from './layout';
import { sceneOf } from './playback';
import { routeOptions } from './TvBoard';

/** What a choice asks, as buttons with everything needed to decide on this phone. */
export function Decision({ s, me, choice, disabled, onAnswer }: { s: MatchPublicState; me: MatchPrivateState; choice: NonNullable<MatchPrivateState['choice']>; disabled: boolean; onAnswer: (option: string) => void }) {
  const forMate = choice.playerId === me.playerId ? '' : `Decide for ${nameOf(s, choice.playerId)}: `;
  const say = (text: string) => (forMate ? forMate + text[0].toLowerCase() + text.slice(1) : text);
  const button = (label: string, option: string, testId: string, primary: boolean) => (
    <button className={`btn huge${primary ? ' primary' : ''}`} disabled={disabled} onClick={() => onAnswer(option)} data-testid={testId}>
      {label}
    </button>
  );
  if (choice.kind === 'star') {
    const { coins } = s.teams[me.team!];
    return (
      <div data-testid="star-choice">
        <p className="big">{say('Buy the star?')}</p>
        <p className="muted">
          Your team has {coins} coins. You'd have {coins - choice.price} left.
        </p>
        <div className="gb-buttons">
          {button(`Buy for ${choice.price}`, 'buy', 'buy', true)}
          {button('Pass', 'pass', 'pass', false)}
        </div>
      </div>
    );
  }
  const scene = sceneOf(s);
  const picture = { scene, teams: s.teams, doubled: s.doubled, active: choice.pawn };
  if (choice.kind === 'lever') {
    const { x, y, w, h } = leverShot(choice.lever);
    const { name, pull, effect } = LEVER_NAMES[choice.lever];
    return (
      <div data-testid="lever-choice">
        <p className="big">{say(`Pull the ${name}?`)}</p>
        <div className="gb-shot">
          <Board {...picture} lever={choice.lever} viewBox={`${x} ${y} ${w} ${h}`} />
        </div>
        <p className="muted">{effect} It then locks for everyone until the next round.</p>
        <div className="gb-buttons">
          {button(pull, 'pull', 'pull', true)}
          {button('Leave it', 'pass', 'leave', false)}
        </div>
      </div>
    );
  }
  const options = routeOptions(scene, choice.from, choice.options, s.turn!.stepsLeft);
  const { x, y, w, h } = routeShot(choice.from, options, scene.board.quarter, 520);
  return (
    <div data-testid="route-choice">
      <p className="big">
        {say('Which way?')} <span className="gb-left">{s.turn!.stepsLeft} left</span>
      </p>
      <div className="gb-shot">
        <Board {...picture} routes={{ from: choice.from, options, chosen: null }} viewBox={`${x} ${y} ${w} ${h}`} />
      </div>
      <div className="gb-buttons">
        {options.map(({ exit, number, ahead }) => (
          <button key={exit} className="btn gb-way" disabled={disabled} onClick={() => onAnswer(exit)} data-testid={`way-${number}`}>
            <b className="gb-badge">{number}</b>
            <svg viewBox="-16 -16 32 32" aria-hidden="true">
              <path d="M -12 0 H 9 M 1 -9 L 11 0 L 1 9" transform={`rotate(${along(road(choice.from, exit, scene.board.quarter), 0.5).angle})`} />
            </svg>
            <span>
              <b>{routeName(exit)}</b>
              <small>{describe(ahead, s)}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Where a road leads with the steps that are left. States what is there, and never which road is better. */
export function describe({ from, spaces, lands, levers, stops }: LookAhead, s: MatchPublicState): string {
  const end = spaces.at(-1)!;
  const kind = kindOf(end);
  const coins = kind === 'blue' ? ` (+${s.doubled ? 6 : 3})` : kind === 'red' ? ` (−${s.doubled ? 6 : 3})` : '';
  const left = s.turn!.stepsLeft - spaces.length;
  const parts = [lands ? `Ends on ${KINDS[kind].name}${coins}` : `Another fork in ${spaces.length}, with ${left} left`];
  const { site } = s.star!;
  if (spaces.includes(site)) parts.push(lands && site === end ? 'on the star' : 'past the star');
  for (const lever of levers) parts.push(`reaches the ${LEVER_NAMES[lever].name}`);
  for (const stop of stops) if (stop.from !== from || stop.to === spaces[0]) parts.push(`past the ${STOP_NAMES[stop.id].toLowerCase()}`);
  return `${parts.join(', ')}.`;
}

/** The whole board for this phone only. The active player can also choose to move the TV's view with it. */
export function PhoneBoard({ s, me, getSocket }: { s: MatchPublicState; me: MatchPrivateState; getSocket: () => Socket | null }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="gb-card gb-look" onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="phone-board">
      <summary>Look at the board</summary>
      {open && <Explorer s={s} me={me} getSocket={getSocket} />}
    </details>
  );
}

function Explorer({ s, me, getSocket }: { s: MatchPublicState; me: MatchPrivateState; getSocket: () => Socket | null }) {
  const { camera, setCamera, zoom, ref, handlers } = usePanZoom(FULL_CAMERA);
  const [onTv, setOnTv] = useState(false);
  const [picked, setPicked] = useState<SpaceId | null>(null);
  const press = useRef<{ x: number; y: number; space: SpaceId | null } | null>(null);
  const myTurn = s.turn?.activePlayerId === me.playerId;
  useEffect(() => {
    if (!myTurn) setOnTv(false);
  }, [myTurn]);
  useCameraSender(getSocket, onTv && myTurn, camera);

  const scene = sceneOf(s);
  const centre = (space: SpaceId) => {
    const at = spot(space, scene.board.quarter);
    setCamera((c) => centerCamera(c.w > 900 ? { ...c, w: 800, h: 450 } : c, at.x, at.y));
  };
  const lever = picked && leverAt(picked);
  return (
    <>
      <div
        ref={ref}
        className="gb-shot"
        style={{ touchAction: 'none' }}
        {...handlers}
        onPointerDown={(e) => {
          press.current = { x: e.clientX, y: e.clientY, space: (e.target as Element).closest('[data-space]')?.getAttribute('data-space') ?? null };
          handlers.onPointerDown(e);
        }}
        onPointerUp={(e) => {
          const p = press.current;
          // A tap, not a drag.
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) setPicked(p.space);
          handlers.onPointerUp(e);
        }}
        data-testid="phone-board-view"
      >
        <Board scene={scene} teams={s.teams} doubled={s.doubled} active={s.turn?.pawn ?? null} viewBox={`${camera.x} ${camera.y} ${camera.w} ${camera.h}`} />
      </div>
      <p className="gb-picked" data-testid="space-info">
        {picked ? (
          <>
            <b>{picked === START ? 'Start' : KINDS[kindOf(picked)].name}.</b> {KINDS[kindOf(picked)].text}
            {KINDS[kindOf(picked)].later && ' Not in this version yet.'}
            {lever && ` It has the ${LEVER_NAMES[lever].name}.`}
          </>
        ) : (
          'Drag to move and pinch to zoom. Tap a space to see what it does. Only you see this.'
        )}
      </p>
      <div className="gb-look-buttons">
        <button className="btn small" onClick={() => zoom(1 / ZOOM_STEP)} aria-label="Zoom out" data-testid="zoom-out">
          −
        </button>
        <button className="btn small" onClick={() => zoom(ZOOM_STEP)} aria-label="Zoom in" data-testid="zoom-in">
          +
        </button>
        <button className="btn small" onClick={() => centre(s.star!.site)} data-testid="find-star">
          Star
        </button>
        {s.teams[me.team!].pawns.map((p) => (
          <button key={p.id} className="btn small" onClick={() => centre(p.space)} data-testid={`find-${pawnLetter(p.id)}`}>
            Pawn {pawnLetter(p.id)}
          </button>
        ))}
      </div>
      {myTurn && (
        <button className={`btn wide${onTv ? ' primary' : ''}`} onClick={() => setOnTv(!onTv)} data-testid="look-around">
          {onTv ? 'Stop moving the TV' : 'Move the TV view too'}
        </button>
      )}
    </>
  );
}
