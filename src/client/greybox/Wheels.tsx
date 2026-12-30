import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Socket } from 'socket.io-client';
import { ALL_STARS, cellAt, EXCHANGES, type ChanceDecision, type Deal, type Reel, type ReelName } from '../../shared/chance';
import type { MatchDecision, MatchPrivateState, MatchPublicState } from '../../shared/match';
import { TRICK_LIST, TRICKS, type Trick } from '../../shared/trickster';
import type { TurnEvent } from '../../shared/turnEvents';
import { useServerClock } from '../clock';
import { useHeardClock, type Playback } from './board/playback';
import { isOnline, nameOf, TeamMark } from './parts';
import { ForMate } from './PhoneItems';
import { detailText, exchangeText, liveText, WHEEL_STOPS } from './words';

/** The Trickster's wheel and Chance's reels on both screens. */

type Question = NonNullable<MatchPrivateState['choice']>;
type ChanceQuestion = Extract<Question, { kind: ChanceDecision['kind'] }>;
type Moment = Extract<TurnEvent, { type: 'trickster' | 'backwards' | 'bags' | 'chance' | 'reel' | 'nominated' | 'exchange' }>;

const MOMENTS: string[] = ['trickster', 'backwards', 'bags', 'chance', 'reel', 'nominated', 'exchange'] satisfies Moment['type'][];
export const isWheelEvent = (event: TurnEvent): event is Moment => MOMENTS.includes(event.type);
const isChanceStep = (kind: string): kind is ChanceDecision['kind'] => kind === 'reel' || kind === 'nominate';
export const isChanceQuestion = (choice: Question): choice is ChanceQuestion => isChanceStep(choice.kind);
const isChanceDecision = (choice: MatchDecision): choice is ChanceDecision => isChanceStep(choice.kind);

/**
 * The match's clock on this device, as exactly as it can be known. Round trips measure it best. Until there has been
 * one, the times that came with the match itself are close enough.
 */
export function useMatchClock(s: MatchPublicState, getSocket: () => Socket | null): () => number {
  const heard = useHeardClock(s);
  const measured = useServerClock(getSocket);
  return () => {
    const [a, b] = [heard(), measured()];
    return Math.abs(b - a) < 1500 ? b : a;
  };
}

// ---------- the reels ----------

/**
 * The entry that a running reel shows, and the moment that this belongs to. Drawn straight away in each frame, so a
 * press names the very moment that was on screen. The entries change the same way with reduced motion: they are the game.
 */
function useCell(reel: Reel, clock: () => number, pausedAt: number | null) {
  const now = () => pausedAt ?? clock();
  const [first] = useState(now);
  const [cell, setCell] = useState(() => cellAt(reel, first));
  const drawn = useRef(first);
  const time = useRef(now);
  time.current = now;
  useEffect(() => {
    let last = -1;
    let id = 0;
    const draw = () => {
      const at = time.current();
      const next = cellAt(reel, at);
      if (next !== last) flushSync(() => setCell(next));
      last = next;
      drawn.current = at;
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
    // A reel never changes while it runs, except that a pause moves its start.
  }, [reel.name, reel.startedAt]);
  return { cell, drawn };
}

const NAMES: Record<ReelName, string> = { from: 'First team', exchange: 'What they do', to: 'Second team' };

function Entry({ s, name, value }: { s: MatchPublicState; name: ReelName; value: number }) {
  if (name === 'exchange') return <span className={value === ALL_STARS ? 'rare' : ''}>{EXCHANGES[value].name}</span>;
  return (
    <span>
      <TeamMark team={s.teams[value]} /> {s.teams[value].name}
    </span>
  );
}

/** Three entries of a reel, with the one that counts in the middle. */
function Window({ s, reel, cell }: { s: MatchPublicState; reel: Reel; cell: number }) {
  const { cells, name } = reel;
  const at = (i: number) => cells[(i + cells.length) % cells.length];
  return (
    <div className="gb-reel running" data-testid={`reel-${name}`} data-cell={cell} data-value={cells[cell]}>
      <small aria-hidden="true">
        <Entry s={s} name={name} value={at(cell - 1)} />
      </small>
      <b data-testid="reel-now">
        <Entry s={s} name={name} value={cells[cell]} />
      </b>
      <small aria-hidden="true">
        <Entry s={s} name={name} value={at(cell + 1)} />
      </small>
    </div>
  );
}

const Running = ({ s, reel, clock }: { s: MatchPublicState; reel: Reel; clock: () => number }) => <Window s={s} reel={reel} cell={useCell(reel, clock, s.pausedAt).cell} />;

/** All three reels: stopped, running or still to come. */
function Reels({ s, deal, reel, clock }: { s: MatchPublicState; deal: Deal; reel?: Reel; clock: () => number }) {
  return (
    <div className="gb-reels" data-testid="reels">
      {(['from', 'exchange', 'to'] as const).map((name) => {
        const value = deal[name];
        return (
          <div key={name}>
            <p>{NAMES[name]}</p>
            {value !== null ? (
              <div className="gb-reel stopped" data-testid={`reel-${name}`} data-value={value}>
                <b>
                  <Entry s={s} name={name} value={value} />
                </b>
              </div>
            ) : reel?.name === name ? (
              <Running key={reel.startedAt} s={s} reel={reel} clock={clock} />
            ) : (
              <div className="gb-reel" data-testid={`reel-${name}`}>
                <b>?</b>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- the wheel ----------

/** Every wheel is drawn with the real shares, so what looks likely is likely. */
export interface Slice {
  share: number;
  fill: string;
}
/** Where each slice begins, in percent of the way around. */
const startsOf = (slices: readonly { share: number }[]) => slices.map((_, i) => slices.slice(0, i).reduce((n, x) => n + x.share, 0));
export const middleOf = (slices: readonly { share: number }[], i: number) => startsOf(slices)[i] + slices[i].share / 2;
/** The slice under the pointer when the wheel has turned this far. */
export const sliceAt = (slices: readonly { share: number }[], at: number) => startsOf(slices).filter((start) => start <= at).length - 1;
export const around = (percent: number) => ((percent % 100) + 100) % 100;
const FILLS = { beneficial: ['#1c7a50', '#2d9465'], disruptive: ['#b3261e', '#cb4a35'], situational: ['#5a34ad', '#7650c4'] };
const rim = (percent: number, r: number) => {
  const a = (percent / 50) * Math.PI;
  return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
};

const TRICK_SLICES: Slice[] = TRICK_LIST.map((t, i) => ({ share: TRICKS[t].share, fill: FILLS[TRICKS[t].group][i % 2] }));
const middle = (trick: Trick) => middleOf(TRICK_SLICES, TRICK_LIST.indexOf(trick));

/** The wheel at one moment, turned so that `at` percent of the way around is under the pointer. */
export function Wheel({ slices, at, label }: { slices: Slice[]; at: number; label: string }) {
  const starts = startsOf(slices);
  return (
    <svg className="gb-trick-wheel" viewBox="-105 -118 210 224" role="img" aria-label={label}>
      <g transform={`rotate(${-3.6 * at})`}>
        {slices.map(({ share, fill }, i) => (
          <path key={i} d={`M 0 0 L ${rim(starts[i], 100)} A 100 100 0 0 1 ${rim(starts[i] + share, 100)} Z`} fill={fill} stroke="#fff" strokeWidth={2} data-share={share} />
        ))}
      </g>
      <circle r={16} fill="#1d1418" stroke="#fff" strokeWidth={3} />
      <path d="M -12 -116 H 12 L 0 -90 Z" fill="#ffe600" stroke="#1d1418" strokeWidth={3} strokeLinejoin="round" />
    </svg>
  );
}

export const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** The wheel turns, stops, and turns once more if that was impossible. Without an outcome it only shudders. */
function Spin({ event: { spun, got }, progress }: { event: Extract<Moment, { type: 'trickster' }>; progress: number }) {
  const again = got !== spun && got !== null;
  const [first, second] = [again ? WHEEL_STOPS.again : WHEEL_STOPS.once, WHEEL_STOPS.second];
  const start = middle(spun) - 300;
  const back = again ? middle(got) + (middle(got) > middle(spun) ? 0 : 100) - middle(spun) : 0;
  const turned = start + 300 * ease(progress / first) + back * ease((progress - first - 0.08) / (second - first - 0.08));
  const at = around(turned);
  const under = TRICK_LIST[sliceAt(TRICK_SLICES, at)];
  return (
    <>
      <Wheel slices={TRICK_SLICES} at={at} label="The Trickster’s wheel" />
      <p className="gb-stakes">
        <b data-testid="wheel-entry">{TRICKS[under].name}</b>
      </p>
    </>
  );
}

// ---------- TV ----------

export function WheelEvent({ s, play, event, clock }: { s: MatchPublicState; play: Playback; event: Moment; clock: () => number }) {
  const detail = detailText(s, event, play.progress);
  return (
    <section className={`gb-card gb-moment ${'deal' in event ? 'chance' : 'trickster'}`} data-testid="moment" data-event={event.type}>
      <h2>{liveText(s, event, play.progress)}</h2>
      {event.type === 'trickster' && <Spin event={event} progress={play.progress} />}
      {'deal' in event && <Reels s={s} deal={event.deal} clock={clock} />}
      {detail && <p data-testid="moment-detail">{detail}</p>}
    </section>
  );
}

/** The TV's line for a decision here, or null for any other. */
export function chanceHeadline(s: MatchPublicState, choice: NonNullable<MatchPublicState['choice']>): string | null {
  if (choice.kind === 'reel') return `${nameOf(s, choice.playerId)}: stop the reel!`;
  if (choice.kind === 'nominate') return `${s.teams[choice.deal.from!].name}: who stops the last reel?`;
  return null;
}

export function ChanceChoice({ s, clock }: { s: MatchPublicState; clock: () => number }) {
  const { choice } = s;
  if (!choice || !isChanceDecision(choice)) return null;
  const { deal } = choice;
  return (
    <section className="gb-card gb-moment chance" data-testid="tv-chance" data-kind={choice.kind}>
      <h2>{choice.kind === 'reel' ? `${nameOf(s, choice.playerId)}, stop the reel on your phone!` : `${s.teams[deal.from!].name}, choose who stops the last reel!`}</h2>
      <Reels s={s} deal={deal} reel={choice.kind === 'reel' ? choice.reel : undefined} clock={clock} />
      <p>{deal.exchange !== null ? exchangeText(s, deal.exchange, deal.from, deal.to) : 'Two teams will exchange something. It stops exactly where you press.'}</p>
    </section>
  );
}

// ---------- phone ----------

interface AnswerProps {
  s: MatchPublicState;
  me: MatchPrivateState;
  choice: ChanceQuestion;
  disabled: boolean;
  onAnswer: (option: string) => void;
}

export function Nominate({ s, me, choice, disabled, onAnswer }: AnswerProps) {
  const { deal } = choice;
  return (
    <div data-testid="nominate-choice">
      <p className="big">Who stops the last reel?</p>
      <p className="muted">It picks the other team. {exchangeText(s, deal.exchange!, deal.from, null)}</p>
      <div className="gb-buttons">
        {choice.options.map((option) => {
          const id = option.slice(5);
          return (
            <button key={option} className="btn huge" disabled={disabled} onClick={() => onAnswer(option)} data-testid={`name-${nameOf(s, id)}`}>
              {id === me.playerId ? 'I do it' : nameOf(s, id)}
              {!isOnline(s, id) && <small>Phone disconnected</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A running reel with one large button. The press counts from when the finger comes down, for the entry on this screen. */
export function StopReel({ s, me, choice, disabled, clock, onStop }: { s: MatchPublicState; me: MatchPrivateState; choice: Extract<ChanceQuestion, { kind: 'reel' }>; disabled: boolean; clock: () => number; onStop: (at: number) => Promise<boolean> }) {
  const { reel, deal } = choice;
  // A pause gives the reel a new id and this component a new start, so what was drawn always belongs to `choice.id`.
  const { cell, drawn } = useCell(reel, clock, s.pausedAt);
  const [stopped, setStopped] = useState<number | null>(null);
  const pressed = useRef(false);
  const stop = async () => {
    if (disabled || s.paused || pressed.current) return;
    pressed.current = true;
    // Always what this screen showed. If it was stuck for longer than a press may take, the server refuses it.
    const at = Math.floor(drawn.current);
    setStopped(cellAt(reel, at));
    if (!(await onStop(at))) {
      // It came too late, or was not saved. The reel is still running.
      pressed.current = false;
      setStopped(null);
    }
  };
  const lead: Record<ReelName, ReactNode> = {
    from: 'Stop the first reel. This team goes first.',
    exchange: `Now stop what ${s.teams[deal.from ?? 0].name} has to do.`,
    to: `Stop the last reel. ${deal.exchange === null ? '' : exchangeText(s, deal.exchange, deal.from, null)}`,
  };
  return (
    <div data-testid="reel-choice" data-reel={reel.name}>
      <ForMate s={s} me={me} choice={choice} />
      <p className="muted">{lead[reel.name]}</p>
      <Window s={s} reel={reel} cell={stopped ?? cell} />
      <button className="btn huge primary gb-stop" aria-disabled={disabled || stopped !== null} onPointerDown={stop} onClick={(e) => e.detail === 0 && stop()} data-testid="stop-reel">
        {stopped !== null ? 'Stopped!' : 'STOP'}
      </button>
      <p className="muted">No hurry: it runs until you press.</p>
    </div>
  );
}
