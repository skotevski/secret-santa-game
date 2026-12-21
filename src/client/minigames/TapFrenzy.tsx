import { useEffect, useRef, useState } from 'react';
import type { TapFrenzyPrivate, TapFrenzyPublic, TapFrenzyResult } from '../../engine/minigames/tapFrenzy';
import type { PublicState } from '../../shared/types';
import { sfx, useCountdownAudio } from '../audio';
import { useNowTick } from '../clock';
import type { PhoneInputProps, RealtimeWindow } from './index';

/** How often the phone flushes its locally-counted total to the server. Taps themselves are never this slow. */
const REPORT_MS = 200;

function countdownLabel(msLeft: number): string {
  const secs = Math.ceil(msLeft / 1000);
  return secs > 0 ? String(secs) : 'GO!';
}

export function TapFrenzyPhone({ priv, reportInput, disabled, realtime, serverNow }: PhoneInputProps) {
  // Re-render a few times a second so the countdown and the live/over transition track the server clock.
  useNowTick(100);
  const [count, setCount] = useState(0);
  const [pressed, setPressed] = useState(false);
  const countRef = useRef(0);
  const sentRef = useRef(0);
  const p = priv as TapFrenzyPrivate | null;

  const now = serverNow();
  const startsAt = realtime?.startsAt ?? now;
  const endsAt = realtime?.endsAt ?? now;
  const live = !!realtime && now >= startsAt && now < endsAt;
  const over = !!realtime && now >= endsAt;
  useCountdownAudio(now, realtime ? startsAt : null, null);

  // Flush the running total periodically while live...
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => {
      if (countRef.current !== sentRef.current) {
        sentRef.current = countRef.current;
        reportInput({ taps: countRef.current });
      }
    }, REPORT_MS);
    return () => clearInterval(id);
  }, [live, reportInput]);

  // ...plus one final flush the moment the window closes, so the last few taps aren't lost to the interval's timing.
  useEffect(() => {
    if (over && countRef.current !== sentRef.current) {
      sentRef.current = countRef.current;
      reportInput({ taps: countRef.current });
    }
  }, [over, reportInput]);

  if (!p || !realtime) return null;

  if (!live && !over) {
    return (
      <div className="center">
        <p className="big">Get ready to tap!</p>
        <p className="tap-countdown" data-testid="tap-countdown">
          {countdownLabel(startsAt - now)}
        </p>
      </div>
    );
  }

  const tap = () => {
    if (!live || disabled) return;
    countRef.current += 1;
    setCount(countRef.current);
    setPressed(true);
    sfx.tap();
    setTimeout(() => setPressed(false), 90);
  };

  return (
    <div className="center">
      <p className="tap-count" data-testid="tap-count">
        {count}
      </p>
      <button
        type="button"
        className={`tap-target ${pressed ? 'pressed' : ''}`}
        disabled={disabled || over}
        onPointerDown={tap}
        data-testid="tap-target"
      >
        TAP!
      </button>
      {over && <p className="muted">Time! Waiting for results…</p>}
    </div>
  );
}

export function TapFrenzyScreen({
  view,
  state,
  realtime,
  serverNow,
}: {
  view: unknown;
  state: PublicState;
  realtime: RealtimeWindow;
  serverNow: () => number;
}) {
  useNowTick(100);
  const now = serverNow();
  const teamTaps = (view as TapFrenzyPublic | null)?.teamTaps ?? {};
  const startsAt = realtime?.startsAt ?? now;
  const endsAt = realtime?.endsAt ?? now;
  useCountdownAudio(now, realtime ? startsAt : null, realtime ? endsAt : null, { onOver: () => sfx.tapWhistle() });

  if (realtime && now < startsAt) {
    return (
      <div className="center">
        <p className="tap-countdown" data-testid="tap-countdown">
          {countdownLabel(startsAt - now)}
        </p>
      </div>
    );
  }

  const max = Math.max(1, ...state.teams.map((t) => teamTaps[t.id] ?? 0));
  return (
    <div className="tap-bars" data-testid="tap-bars">
      {state.teams.map((t) => (
        <div key={t.id} className="tap-bar-row" data-testid={`tap-bar-${t.id}`}>
          <span className="tap-bar-label">{t.name}</span>
          <span className="tap-bar-track">
            <span
              className="tap-bar-fill"
              style={{ width: `${Math.min(100, ((teamTaps[t.id] ?? 0) / max) * 100)}%`, background: t.color }}
            />
          </span>
          <span className="tap-bar-value">{(teamTaps[t.id] ?? 0).toFixed(1)}</span>
        </div>
      ))}
      {realtime && now < endsAt && (
        <p className="muted center" data-testid="tap-time-left">
          {Math.max(0, Math.ceil((endsAt - now) / 1000))}s left
        </p>
      )}
    </div>
  );
}

export function TapFrenzyResults({ details, state }: { details: unknown; state: PublicState }) {
  const d = details as TapFrenzyResult;
  const placements = state.minigame?.results?.placements ?? [];
  return (
    <div className="results" data-testid="tap-results">
      <table>
        <thead>
          <tr>
            <th>Place</th>
            <th>Team</th>
            <th>Taps</th>
            <th>Average</th>
            <th>Coins</th>
          </tr>
        </thead>
        <tbody>
          {placements.map((pl) => {
            const t = state.teams.find((x) => x.id === pl.teamId);
            if (!t) return null;
            return (
              <tr key={t.id} className={pl.place === 1 ? 'winner' : ''} data-testid={`tap-row-${t.id}`}>
                <td>{pl.place === null ? '—' : `#${pl.place}`}</td>
                <td>
                  <span className="swatch" style={{ background: t.color }} /> {t.name}
                  {pl.place === 1 && ' 🏆'}
                </td>
                <td>
                  {state.players
                    .filter((p) => p.teamId === t.id)
                    .map((p) => `${p.name}: ${d.taps[p.id] ?? 0}`)
                    .join(', ')}
                </td>
                <td>{pl.score === null ? 'no taps' : pl.score.toFixed(1)}</td>
                <td data-testid={`result-coins-${t.id}`}>+{pl.coins}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {placements.every((pl) => pl.place === null) && <p className="muted">Nobody tapped, so no coins were awarded.</p>}
    </div>
  );
}
