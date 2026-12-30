import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { chargesOn, kindNow, KINDS, LEVER_NAMES, leverAt, leverPreview, routeName, START, STOP_NAMES, type LeverId, type LookAhead, type SpaceId } from '../../../shared/board';
import { FULL_CAMERA } from '../../../shared/camera';
import { ITEM_RULES } from '../../../shared/items';
import { effectOn, EVENTS, eventsOf, regionOf, TRAP_AT } from '../../../shared/regions';
import { pawnLetter, type MatchPrivateState, type MatchPublicState } from '../../../shared/match';
import { centerCamera } from '../../board/cameraMath';
import { usePanZoom, ZOOM_STEP } from '../../board/usePanZoom';
import { nameOf, TeamMark } from '../parts';
import { BossAnswer, isBossQuestion } from '../Boss';
import { CasinoAnswer, isCasinoQuestion } from '../Casino';
import { EncounterAnswer, isEncounterQuestion } from '../Encounters';
import { ForMate, ItemDecision } from '../PhoneItems';
import { isChanceQuestion, Nominate } from '../Wheels';
import { coinsText, doorText, effectText, pawnName } from '../words';
import { Board } from './Board';
import { leverShot, routeShot } from './camera';
import { along, road, spot } from './layout';
import { sceneOf, type Scene } from './playback';
import { routeOptions } from './TvBoard';
import { useTvSteering } from './useTvSteering';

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
    const { price, half, options } = choice;
    return (
      <div data-testid="star-choice">
        <p className="big">{say('Buy the star?')}</p>
        <p className="muted">
          Your team has {coins} coins. {options.includes('buy') ? `You'd have ${coins - price} left.` : `The star costs ${price}.`}
        </p>
        <div className="gb-buttons">
          {options.includes('buy') && button(`Buy for ${price}`, 'buy', 'buy', true)}
          {half !== null && button(`Try the Counterfeit Coin: ${half}`, 'half', 'half', false)}
          {button('Pass', 'pass', 'pass', false)}
        </div>
        {half !== null && <p className="muted">1 in 4 Counterfeit Coins is caught. Then you pay up to {ITEM_RULES.counterfeitFine} coins and get no star.</p>}
      </div>
    );
  }
  if (choice.kind === 'lever') {
    const { name, pull } = LEVER_NAMES[choice.lever];
    return (
      <div data-testid="lever-choice">
        <ForMate s={s} me={me} choice={choice} />
        <p className="big">Pull the {name}?</p>
        <LeverCompare s={s} me={me} lever={choice.lever} />
        <div className="gb-buttons gb-either">
          {button('Leave it', 'pass', 'leave', false)}
          {button(pull, 'pull', 'pull', false)}
        </div>
      </div>
    );
  }
  if (isCasinoQuestion(choice)) return <CasinoAnswer s={s} me={me} choice={choice} disabled={disabled} onAnswer={onAnswer} />;
  if (isEncounterQuestion(choice)) return <EncounterAnswer s={s} me={me} choice={choice} disabled={disabled} onAnswer={onAnswer} />;
  if (isBossQuestion(choice)) return <BossAnswer s={s} me={me} choice={choice} disabled={disabled} onAnswer={onAnswer} />;
  if (isChanceQuestion(choice)) return <Nominate s={s} me={me} choice={choice} disabled={disabled} onAnswer={onAnswer} />;
  if (choice.kind !== 'route') return <ItemDecision s={s} me={me} choice={choice} disabled={disabled} onAnswer={onAnswer} />;
  const scene = sceneOf(s);
  const picture = { scene, teams: s.teams, doubled: s.doubled, active: choice.pawn };
  const options = routeOptions(scene, choice.from, choice.options, s.turn!.stepsLeft);
  const { x, y, w, h } = routeShot(choice.from, options, scene.board.quarter, 520);
  return (
    <div data-testid="route-choice">
      <p className="big">
        {choice.detour === me.team ? `Detour! Send ${pawnName(s, choice.pawn)} which way?` : say('Which way?')} <span className="gb-left">{s.turn!.stepsLeft} left</span>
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
              <small>{describe(ahead, s, choice.pawn >> 1)}</small>
              {choice.casino && ahead.stops.some((x) => x.id === 'casino' && x.from === choice.from && x.to === exit) && <small className="gb-door" data-testid="casino-terms">{doorText(choice.casino)}</small>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Both sides of pulling a lever, for a player beside it or one with a Remote Lever. */
export function LeverCompare({ s, me, lever }: { s: MatchPublicState; me: MatchPrivateState; lever: LeverId }) {
  const scene = sceneOf(s);
  const { x, y, w, h } = leverShot(lever);
  const team = s.teams[me.team!];
  const { ways, pawns } = leverPreview(scene.board, lever, scene.star.site, team.pawns.map((p) => p.space));
  const left = s.turn!.stepsLeft;
  const steps = (n: number) => (n === 0 ? 'On the star' : `${n} ${n === 1 ? 'step' : 'steps'}`);
  return (
    <>
      <div className="gb-shot">
        <Board scene={scene} teams={s.teams} doubled={s.doubled} active={s.turn!.pawn} lever={lever} viewBox={`${x} ${y} ${w} ${h}`} />
      </div>
      <p className="muted">{LEVER_NAMES[lever].effect} Locks until the next round.</p>
      <table className="gb-compare" data-testid="lever-preview">
        <thead>
          <tr>
            <td />
            <th scope="col">Leave it</th>
            <th scope="col">Pull lever</th>
          </tr>
        </thead>
        <tbody>
          {ways.map((way) => (
            <tr key={way.name}>
              <th scope="row">{way.name}</th>
              <td>{way.now}</td>
              <td>{way.pulled}</td>
            </tr>
          ))}
          <tr className="gb-compare-title">
            <th scope="colgroup" colSpan={3}>
              Steps to the star
            </th>
          </tr>
          {pawns.map((far, i) => (
            <tr key={team.pawns[i].id} data-testid={`far-${pawnLetter(team.pawns[i].id)}`}>
              <th scope="row">
                <TeamMark team={team} pawn={team.pawns[i].id} /> Pawn {pawnLetter(team.pawns[i].id)}
              </th>
              <td>{steps(far.now)}</td>
              <td>{steps(far.pulled)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="gb-compare-note">
        {left ? `Counted now, with ${left} ${left === 1 ? 'step' : 'steps'} left to walk.` : 'Counted now, with no steps left.'} The star and the board can still change.
      </p>
    </>
  );
}

/** Where a road leads with the steps that are left. States what is there, and never which road is better. */
export function describe({ from, spaces, lands, levers, stops }: LookAhead, s: MatchPublicState, team: number): string {
  const end = spaces.at(-1)!;
  const board = s.board!;
  const kind = kindNow(board, end);
  const coins = kind === 'blue' ? ` (+${s.doubled ? 6 : 3})` : kind === 'red' ? ` (−${s.doubled ? 6 : 3})` : '';
  const left = s.turn!.stepsLeft - spaces.length;
  const parts = [lands ? `Ends on ${KINDS[kind].name}${coins}` : `Another fork in ${spaces.length}, with ${left} left`];
  const { site } = s.star!;
  if (spaces.includes(site)) parts.push(lands && site === end ? 'on the star' : 'past the star');
  for (const lever of levers) parts.push(`reaches the ${LEVER_NAMES[lever].name}`);
  for (const stop of stops) if (stop.from !== from || stop.to === spaces[0]) parts.push(`${stop.id === 'casino' ? 'through' : 'past'} the ${STOP_NAMES[stop.id].toLowerCase()}`);
  for (const { kind, to, coins } of chargesOn(board, [from, ...spaces], team)) parts.push(kind === 'toll' ? `up to ${coinsText(coins)} toll to ${s.teams[to!].name}` : `into a path trap (up to −${coins})`);
  return `${parts.join(', ')}.`;
}

/** The whole board for this phone only. The active player can also choose to move the TV's view with it. */
export function PhoneBoard(props: ExplorerProps) {
  const [open, setOpen] = useState(false);
  return (
    <details className="gb-card gb-look" onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="phone-board">
      <summary>Look at the board</summary>
      {open && <Explorer {...props} />}
    </details>
  );
}

interface ExplorerProps {
  s: MatchPublicState;
  me: MatchPrivateState;
  /** The board as the TV shows it, so a phone never gives the end of a move away. */
  scene: Scene;
  getSocket: () => Socket | null;
}

function Explorer({ s, me, scene, getSocket }: ExplorerProps) {
  const { camera, setCamera, zoom, ref, handlers } = usePanZoom(FULL_CAMERA);
  const [onTv, setOnTv] = useState(false);
  const [picked, setPicked] = useState<SpaceId | null>(null);
  const press = useRef<{ x: number; y: number; space: SpaceId | null } | null>(null);
  const myTurn = s.turn?.activePlayerId === me.playerId;
  useEffect(() => {
    if (!myTurn) setOnTv(false);
  }, [myTurn]);
  const sharing = onTv && myTurn;
  const fingers = useRef(new Set<number>());
  const holding = useCallback(() => fingers.current.size > 0, []);
  useTvSteering(getSocket, sharing, camera, holding);
  useEffect(() => {
    // On the window, so lifting a finger counts wherever it happens.
    const lift = (e: PointerEvent) => void fingers.current.delete(e.pointerId);
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);
    return () => {
      window.removeEventListener('pointerup', lift);
      window.removeEventListener('pointercancel', lift);
    };
  }, []);

  // Star Compass: only this team's phones know, so only they mark it.
  const known = me.secrets.nextStar;
  const seen = known && !scene.star.next ? { ...scene, star: { ...scene.star, next: known } } : scene;
  const centre = (space: SpaceId) => {
    const at = spot(space, scene.board.quarter);
    setCamera((c) => centerCamera(c.w > 900 ? { ...c, w: 800, h: 450 } : c, at.x, at.y));
  };
  const lever = picked && leverAt(picked);
  const kind = picked ? kindNow(scene.board, picked) : null;
  const trap = picked === TRAP_AT && effectOn(scene.board, 'trap');
  return (
    <>
      <div
        ref={ref}
        className="gb-shot"
        style={{ touchAction: 'none' }}
        {...handlers}
        onPointerDown={(e) => {
          fingers.current.add(e.pointerId);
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
        <Board scene={seen} teams={s.teams} doubled={s.doubled} active={s.turn?.pawn ?? null} viewBox={`${camera.x} ${camera.y} ${camera.w} ${camera.h}`} />
      </div>
      <p className="gb-picked" data-testid="space-info">
        {picked ? (
          <>
            <b>{picked === START ? 'Start' : KINDS[kind!].name}.</b> {kind === 'event' ? `One of these happens: ${eventsOf(regionOf(picked)).map((e) => EVENTS[e].name).join(', ')}.` : KINDS[kind!].text}
            {trap && ` Path trap: ${effectText(s, trap)}`}
            {lever && ` It has the ${LEVER_NAMES[lever].name}.`}
          </>
        ) : (
          `Drag to move and pinch to zoom. Tap a space to see what it does. ${sharing ? 'The TV moves with you, and goes back to the game when you stop.' : 'Only you see this.'}`
        )}
      </p>
      <div className="gb-look-buttons">
        <button className="btn small" onClick={() => zoom(1 / ZOOM_STEP)} aria-label="Zoom out" data-testid="zoom-out">
          −
        </button>
        <button className="btn small" onClick={() => zoom(ZOOM_STEP)} aria-label="Zoom in" data-testid="zoom-in">
          +
        </button>
        <button className="btn small" onClick={() => centre(scene.star.site)} data-testid="find-star">
          Star
        </button>
        {s.teams[me.team!].pawns.map((p) => (
          <button key={p.id} className="btn small" onClick={() => centre(scene.pawns[p.id])} data-testid={`find-${pawnLetter(p.id)}`}>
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
