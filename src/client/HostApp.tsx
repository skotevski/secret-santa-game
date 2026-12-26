import { useState } from 'react';
import type { MatchSettings } from '../shared/config';
import { nextSpinTeam, startProblem } from '../shared/lobby';
import type { HostCommand, PublicPlayer, PublicState } from '../shared/types';
import { AudioControls, engine, music, trackForPhase, useTvAudio, useWheelAudio } from './audio';
import { Board } from './Board';
import { useServerClock } from './clock';
import { errorText, useGameConnection } from './connection';
import { useCountdown } from './countdown';
import { isHeld, useHeldWhile } from './hold';
import { CLIENT_MINIGAMES } from './minigames';
import { TeamWheel } from './wheel/TeamWheel';
import { useSpinReveal } from './wheel/useSpinReveal';
import { EndedScreen, Standings, StatusPill } from './common';
import { useEasedCamera } from './board/useCameraFeed';

const HOST_KEY_STORAGE = 'hostKey';

export function readHostKey(): string {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get('key');
  if (fromUrl) {
    localStorage.setItem(HOST_KEY_STORAGE, fromUrl);
    url.searchParams.delete('key');
    window.history.replaceState(null, '', url.pathname + url.search);
    return fromUrl;
  }
  return localStorage.getItem(HOST_KEY_STORAGE) ?? '';
}

export function HostApp() {
  const [hostKey] = useState(readHostKey);
  const { snapshot, status, send, getSocket } = useGameConnection(() => ({ role: 'host', hostKey }));
  const serverNow = useServerClock(getSocket);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Called unconditionally (rules of hooks): the early returns below happen before any hook in this
  // component, never after, so this stays reachable on every render regardless of connection state.
  const activePlayerId = snapshot?.kind === 'host' ? snapshot.public.turn?.activePlayerId : undefined;
  const { camera, looking } = useEasedCamera(getSocket, activePlayerId);
  // Every other hook below needs `s`, which only exists past the early returns; audio hooks take the
  // nullable public state instead so they can be called unconditionally (rules of hooks) this early.
  const pub = snapshot?.kind === 'host' ? snapshot.public : null;
  useTvAudio(pub);
  // Scores and the log wait for the move animation, like the phones do (review M4).
  const heldTeams = useHeldWhile(pub?.teams, isHeld(pub));
  const heldLog = useHeldWhile(pub?.log, isHeld(pub));

  if (status === 'authError' || !hostKey)
    return (
      <EndedScreen title="Host session ended">
        Open the shared-screen link printed in the laptop terminal when the game server started.
      </EndedScreen>
    );
  if (status === 'replaced')
    return <EndedScreen title="Host screen opened elsewhere">This tab was replaced by a newer host tab.</EndedScreen>;
  if (!snapshot || snapshot.kind !== 'host') return <div className="loading">Connecting…</div>;

  const s = snapshot.public;
  const offline = status !== 'connected';
  const run = async (command: HostCommand) => {
    setBusy(true);
    const res = await send(command);
    setBusy(false);
    setError(res.ok ? null : errorText(res.error));
  };
  const disabled = busy || offline;
  // A click anywhere on the host page unlocks audio (the host clicks around here constantly anyway),
  // and also starts the right music track immediately rather than waiting for the next phase change.
  const handleUnlock = () => {
    engine.unlock();
    music.play(trackForPhase(s.phase));
  };

  if (s.phase !== 'lobby') {
    const boardPhase = s.phase === 'awaitRoll' || s.phase === 'starDecision' || s.phase === 'turnEnd';
    return (
      <div className="stage" onClick={handleUnlock}>
        <Board state={s} camera={camera} />
        {looking && (
          <div className="camera-looking" data-testid="camera-looking">
            {looking.name} is looking around 👀
          </div>
        )}
        <header className="hud-top">
          <div className="hud-pill">
            <b>Room {s.roomCode}</b>
            {s.debug && (
              <span className="debug-badge" data-testid="debug-badge">
                DEBUG
              </span>
            )}
            {s.phase === 'turnOrder' && <span> · Turn order</span>}
            {s.phase !== 'matchEnd' && s.phase !== 'turnOrder' && (
              <span data-testid="round">
                {' '}
                · Round {s.round} of {s.totalRounds}
              </span>
            )}
          </div>
          <Teams s={heldTeams ? { ...s, teams: heldTeams } : s} />
          <div className="hud-pill hud-controls">
            <AudioControls onUnlock={handleUnlock} />
            {s.phase !== 'matchEnd' && (
              <button
                className="btn small"
                disabled={disabled}
                onClick={() => run({ type: s.paused ? 'resume' : 'pause' })}
                data-testid="pause-toggle"
              >
                {s.paused ? 'Resume' : 'Pause'}
              </button>
            )}
            {s.phase !== 'matchEnd' && <ManagePlayers s={s} run={run} disabled={disabled} />}
            <StatusPill status={status} />
          </div>
        </header>
        <div className="hud-toasts">
          {error && (
            <div className="error" onClick={() => setError(null)}>
              {error}
            </div>
          )}
          {s.paused && <div className="banner">Game paused</div>}
        </div>
        {boardPhase ? (
          <div className="hud-bottom">
            <HostPhasePanel s={s} run={run} disabled={disabled} serverNow={serverNow} />
          </div>
        ) : (
          <div className="modal-backdrop">
            <div className="modal">
              <HostPhasePanel s={s} run={run} disabled={disabled} serverNow={serverNow} />
            </div>
          </div>
        )}
        <div className="ticker">
          <ul className="log" data-testid="log">
            {(heldLog ?? s.log).slice(-3).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          <p className="small">Rejoin: {snapshot.host.joinUrl}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="host lobby-screen" onClick={handleUnlock}>
      <header className="topbar">
        <div className="hud-pill">
          <b>Room {s.roomCode}</b>
          {s.debug && (
            <span className="debug-badge" data-testid="debug-badge">
              DEBUG
            </span>
          )}
        </div>
        <AudioControls onUnlock={handleUnlock} />
        <StatusPill status={status} />
      </header>
      {error && (
        <div className="error" onClick={() => setError(null)}>
          {error}
        </div>
      )}
      <Lobby s={s} joinUrl={snapshot.host.joinUrl} qr={snapshot.host.qrDataUrl} run={run} disabled={disabled} />
    </div>
  );
}

function Lobby({
  s,
  joinUrl,
  qr,
  run,
  disabled,
}: {
  s: PublicState;
  joinUrl: string;
  qr: string;
  run: (c: HostCommand) => void;
  disabled: boolean;
}) {
  const { spin, landed } = useSpinReveal(s.lastSpin);
  useWheelAudio(spin, landed);
  // While the wheel turns, the player it picked still shows as waiting, so the screen doesn't give it away.
  const shownTeam = (p: PublicPlayer) => (spin && !landed && p.id === spin.playerId ? null : p.teamId);
  const players = s.players.map((p) => ({ ...p, teamId: shownTeam(p) }));
  const waiting = players.filter((p) => !p.teamId);
  const wheelNames = spin ? spin.candidates.map((id) => s.players.find((p) => p.id === id)!).filter(Boolean) : waiting;
  const teamName = (id: string | null) => s.lobbyTeams.find((t) => t.id === id)?.name ?? '';
  const nextTeam = spin ? spin.teamId : nextSpinTeam(s.players, s.rules);
  const teamCount = (id: string) => s.players.filter((p) => p.teamId === id).length;
  const problemCode = startProblem(s.players, s.rules, s.debug);
  const problem = problemCode && errorText(problemCode);
  // The latest result stays up until the next spin (and shows at once with reduced motion).
  const result = spin ? (landed ? spin : null) : s.lastSpin;
  const resultPlayer = result && s.players.find((p) => p.id === result.playerId);

  const row = (p: PublicPlayer) => (
    <li key={p.id} data-testid={`roster-${p.name}`}>
      <span className={`dot ${p.connected ? 'on' : 'off'}`} />
      <span className="name">{p.name}</span>
      <select
        value={shownTeam(p) ?? ''}
        disabled={disabled || !!spin}
        aria-label={`Team for ${p.name}`}
        onChange={(e) => run({ type: 'assignTeam', playerId: p.id, teamId: e.target.value || null })}
      >
        <option value="">No team</option>
        {s.lobbyTeams.map((t) => (
          <option key={t.id} value={t.id} disabled={t.id !== p.teamId && teamCount(t.id) >= s.rules.teamSize}>
            {t.name} ({teamCount(t.id)}/{s.rules.teamSize})
          </option>
        ))}
      </select>
      <RemoveButton name={p.name} disabled={disabled} onRemove={() => run({ type: 'removePlayer', playerId: p.id })} testId={`lobby-remove-${p.name}`} />
    </li>
  );

  return (
    <div className="lobby">
      <div className="join-card">
        <img src={qr} alt="QR code to join" width={260} height={260} />
        <p className="join-url" data-testid="join-url">
          {joinUrl}
        </p>
        <p className="muted">Scan with a phone on the same Wi-Fi. Room code {s.roomCode}.</p>
      </div>
      <SettingsPanel s={s} run={run} disabled={disabled} />
      <div className="wheel-card">
        <h2>Team wheel</h2>
        <p className="wheel-next">
          {nextTeam ? (
            <>
              Spinning for <b>Team {teamName(nextTeam)}</b>
            </>
          ) : s.players.length > 0 ? (
            'Everyone has a team!'
          ) : (
            'Waiting for players to join…'
          )}
        </p>
        <TeamWheel names={wheelNames} landOn={spin} />
        <p key={result?.spinId} className={`wheel-result ${result ? 'show' : ''}`} data-testid="spin-result">
          {resultPlayer ? `${resultPlayer.name} joins Team ${teamName(result!.teamId)}!` : '\u00a0'}
        </p>
        <button
          className="btn primary wide"
          disabled={disabled || !!spin || waiting.length === 0}
          onClick={() => run({ type: 'spinTeam' })}
          data-testid="spin-wheel"
        >
          Spin the wheel
        </button>
      </div>
      <div className="roster">
        <h2>Players ({s.players.length})</h2>
        {s.players.length === 0 && <p className="muted">Waiting for players to join…</p>}
        {s.lobbyTeams.map((t) => {
          const members = players.filter((p) => p.teamId === t.id);
          return (
            <div key={t.id} className="roster-team" style={{ ['--team' as string]: t.color }} data-testid={`lobby-team-${t.id}`}>
              <div className="roster-team-head">
                <b>Team {t.name}</b>
                <span className="muted small">
                  {members.length}/{s.rules.teamSize}
                </span>
              </div>
              {members.length > 0 && <ul>{members.map((p) => row(s.players.find((x) => x.id === p.id)!))}</ul>}
            </div>
          );
        })}
        {waiting.length > 0 && (
          <div className="roster-team waiting">
            <div className="roster-team-head">
              <b>Waiting for the wheel</b>
              <span className="muted small">{waiting.length}</span>
            </div>
            <ul>{waiting.map((p) => row(s.players.find((x) => x.id === p.id)!))}</ul>
          </div>
        )}
        <div className="row">
          <button className="btn primary" disabled={disabled || !!problem || !!spin} onClick={() => run({ type: 'startMatch' })} data-testid="start-match">
            Start match
          </button>
          <button className="btn" disabled={disabled || s.players.length === 0 || !!spin} onClick={() => run({ type: 'autoAssign' })} data-testid="auto-assign">
            Skip the wheel (join order)
          </button>
          <button
            className="btn"
            disabled={disabled || !!spin || s.players.every((p) => !p.teamId)}
            onClick={() => run({ type: 'resetTeams' })}
            data-testid="reset-teams"
          >
            Reset teams
          </button>
          {s.debug && (
            <button className="btn" disabled={disabled} onClick={() => run({ type: 'addTestPlayer' })} data-testid="add-test-player">
              Add test player
            </button>
          )}
        </div>
        {s.debug && (
          <p className="muted small">
            Debug mode: one player, one team and offline players are allowed. Test players have no phone; play their turns
            from this screen.
          </p>
        )}
        {problem && <p className="muted">{problem}</p>}
      </div>
    </div>
  );
}

/** Lobby only: pacing settings for the match (rounds, auto end turn, away skip, roll timer). */
function SettingsPanel({ s, run, disabled }: { s: PublicState; run: (c: HostCommand) => void; disabled: boolean }) {
  const set = (patch: Partial<MatchSettings>) => run({ type: 'setSettings', settings: patch });
  const optValue = (v: number | null) => (v === null ? 'off' : String(v));
  const optParse = (v: string) => (v === 'off' ? null : Number(v));
  return (
    <div className="settings-card" data-testid="settings-panel">
      <h2>Match settings</h2>
      <label className="settings-row">
        <span>Rounds</span>
        <select
          value={s.settings.rounds}
          disabled={disabled}
          onChange={(e) => set({ rounds: Number(e.target.value) })}
          data-testid="settings-rounds"
        >
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="settings-row">
        <span>Auto end turn</span>
        <select
          value={optValue(s.settings.autoEndTurnSec)}
          disabled={disabled}
          onChange={(e) => set({ autoEndTurnSec: optParse(e.target.value) })}
          data-testid="settings-auto-end-turn"
        >
          <option value="off">Off</option>
          <option value="5">5s</option>
          <option value="10">10s</option>
          <option value="15">15s</option>
        </select>
      </label>
      <label className="settings-row">
        <span>Away players</span>
        <select
          value={optValue(s.settings.awaySkipSec)}
          disabled={disabled}
          onChange={(e) => set({ awaySkipSec: optParse(e.target.value) })}
          data-testid="settings-away-skip"
        >
          <option value="off">Off</option>
          <option value="15">15s</option>
          <option value="30">30s</option>
          <option value="60">60s</option>
        </select>
      </label>
      <label className="settings-row">
        <span>Roll &amp; star timer</span>
        <select
          value={optValue(s.settings.rollTimerSec)}
          disabled={disabled}
          onChange={(e) => set({ rollTimerSec: optParse(e.target.value) })}
          data-testid="settings-roll-timer"
        >
          <option value="off">Off</option>
          <option value="30">30s</option>
          <option value="60">60s</option>
        </select>
      </label>
    </div>
  );
}

function Teams({ s }: { s: PublicState }) {
  return (
    <div className={`teams ${s.teams.length > 5 ? 'many' : ''}`} data-testid="teams">
      {s.teams.map((t) => (
        <div key={t.id} className="team" style={{ ['--team' as string]: t.color }} data-testid={`team-${t.id}`}>
          <div className="team-head">
            <b>{t.name}</b>
            <span className="score">
              <span className="stat">
                <span className="icon star">★</span>
                <Counter value={t.stars} testId={`stars-${t.id}`} />
              </span>
              <span className={`stat${t.coins >= s.rules.starCost ? ' can-afford' : ''}`}>
                <span className="icon coin">c</span>
                <Counter value={t.coins} testId={`coins-${t.id}`} />
                {t.coins >= s.rules.starCost && (
                  <span className="afford-badge" title={`Can buy a star for ${s.rules.starCost} coins`}>
                    can buy ★
                  </span>
                )}
              </span>
            </span>
          </div>
          <div className="members">
            {s.players
              .filter((p) => p.teamId === t.id)
              .map((p) => (
                <span key={p.id} className={p.id === s.turn?.activePlayerId ? 'member active' : 'member'}>
                  <span className={`dot ${p.connected ? 'on' : 'off'}`} />
                  {p.name}
                </span>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Host control, shown during a match: remove a player from the turn order. Their team keeps its score. */
function ManagePlayers({ s, run, disabled }: { s: PublicState; run: (c: HostCommand) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="manage-players">
      <button className="btn small" disabled={disabled} onClick={() => setOpen((o) => !o)} data-testid="manage-players-toggle">
        Players
      </button>
      {open && (
        <div className="manage-players-menu" data-testid="manage-players-menu">
          {s.players.length === 0 && <p className="muted small">No players.</p>}
          {s.players.map((p) => (
            <div key={p.id} className="manage-players-row" data-testid={`manage-player-${p.name}`}>
              <span className={`dot ${p.connected ? 'on' : 'off'}`} />
              <span className="name">{p.name}</span>
              <RemoveButton
                name={p.name}
                disabled={disabled}
                onRemove={() => {
                  run({ type: 'removePlayer', playerId: p.id });
                  setOpen(false);
                }}
                testId={`remove-player-${p.name}`}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Remove, with a confirmation step (review H2): the first click asks "Remove Ana?", and only
 * "Yes, remove" sends the command. Removing a player can't be undone.
 */
function RemoveButton({ name, disabled, onRemove, testId }: { name: string; disabled: boolean; onRemove: () => void; testId: string }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button className="btn small" disabled={disabled} onClick={() => setAsking(true)} data-testid={testId}>
        Remove
      </button>
    );
  return (
    <span className="confirm-remove" data-testid={`confirm-remove-${name}`}>
      <span className="small">Remove {name}?</span>
      <button
        className="btn small danger"
        disabled={disabled}
        onClick={() => {
          setAsking(false);
          onRemove();
        }}
        data-testid={`confirm-remove-yes-${name}`}
      >
        Yes, remove
      </button>
      <button className="btn small" onClick={() => setAsking(false)} data-testid={`confirm-remove-no-${name}`}>
        Cancel
      </button>
    </span>
  );
}

/** A number that pops briefly whenever it changes. */
function Counter({ value, testId }: { value: number; testId: string }) {
  return (
    <span key={value} className="counter" data-testid={testId}>
      {value}
    </span>
  );
}

function HostPhasePanel({
  s,
  run,
  disabled,
  serverNow,
}: {
  s: PublicState;
  run: (c: HostCommand) => void;
  disabled: boolean;
  serverNow: () => number;
}) {
  const name = (id?: string) => s.players.find((p) => p.id === id)?.name ?? '';
  const mg = s.minigame;
  // At most one of these applies at a time in practice (away only while disconnected, roll only in
  // awaitRoll while connected, turn-end only in turnEnd); showing whichever is running is enough.
  const awaySecs = useCountdown(s.turn?.awayDeadline ?? null, s.serverNow, s.pausedAt);
  // The roll timer also runs on the star decision (review P2).
  const rollSecs = useCountdown(
    s.phase === 'awaitRoll' || s.phase === 'starDecision' ? (s.turn?.rollDeadline ?? null) : null,
    s.serverNow,
    s.pausedAt,
  );
  const turnEndSecs = useCountdown(s.phase === 'turnEnd' ? (s.turn?.turnEndDeadline ?? null) : null, s.serverNow, s.pausedAt);
  // Show whichever timer will actually fire first (e.g. a disconnected player in turnEnd can have
  // both the away-skip and auto-end-turn timers running at once).
  const running = [awaySecs, rollSecs, turnEndSecs].filter((v): v is number => v !== null);
  const countdown = running.length ? Math.min(...running) : null;
  const revealSecs = useCountdown(s.phase === 'turnOrder' ? (s.turnOrderReveal?.revealDeadline ?? null) : null, s.serverNow, s.pausedAt);
  // A real-time minigame's own countdown and clock stop where they were while paused (review H4).
  const clock = s.pausedAt !== null ? () => s.pausedAt! : serverNow;
  switch (s.phase) {
    case 'turnOrder': {
      const reveal = s.turnOrderReveal;
      if (!reveal) return null;
      const rolledCount = Object.keys(reveal.rolls).length;
      if (!reveal.order) {
        return (
          <div className="panel" data-testid="phase-panel">
            <h2>Rolling for turn order…</h2>
            <p className="muted" data-testid="order-roll-count">
              {rolledCount} of {s.players.length} rolled
            </p>
            <ul className="members">
              {s.players.map((p) => (
                <li key={p.id} data-testid={`order-roll-${p.name}`}>
                  {p.name}: {reveal.rolls[p.id] !== undefined ? `\u{1F3B2} ${reveal.rolls[p.id]}` : '…'}
                </li>
              ))}
            </ul>
            {s.debug && (
              <div className="row debug-tools" data-testid="debug-act-as">
                <span className="muted small">Debug, play for them:</span>
                {s.players
                  .filter((p) => reveal.rolls[p.id] === undefined)
                  .map((p) => (
                    <button
                      key={p.id}
                      className="btn small"
                      disabled={disabled}
                      onClick={() => run({ type: 'actAs', playerId: p.id, command: { type: 'rollOrder' } })}
                      data-testid={`debug-roll-order-${p.name}`}
                    >
                      Roll for {p.name}
                    </button>
                  ))}
              </div>
            )}
          </div>
        );
      }
      return (
        <div className="panel" data-testid="phase-panel">
          <div className="phase-heading">
            <h2>Turn order</h2>
            {revealSecs !== null && (
              <span className="countdown" data-testid="countdown">
                {revealSecs}s
              </span>
            )}
          </div>
          <ol data-testid="turn-order-list">
            {reveal.order.map((id) => {
              const p = s.players.find((x) => x.id === id)!;
              return (
                <li key={id} data-testid={`turn-order-${p.name}`}>
                  {p.name} (rolled {reveal.rolls[id]})
                </li>
              );
            })}
          </ol>
          {reveal.notes.length > 0 && (
            <ul className="muted small" data-testid="turn-order-notes">
              {reveal.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          <button className="btn primary" disabled={disabled} onClick={() => run({ type: 'startRound' })} data-testid="start-round">
            Start
          </button>
        </div>
      );
    }
    case 'awaitRoll':
    case 'starDecision':
    case 'turnEnd': {
      const active = s.players.find((p) => p.id === s.turn?.activePlayerId);
      const activeTeam = s.teams.find((t) => t.id === active?.teamId);
      const heading = {
        awaitRoll: `${name(active?.id)} to roll`,
        starDecision: `${name(active?.id)} is at the Star Shop`,
        turnEnd: `${name(active?.id)} to end turn`,
      }[s.phase];
      const skipLabel = { awaitRoll: 'Skip turn', starDecision: 'Skip decision (pass)', turnEnd: 'End turn for them' }[s.phase];
      return (
        <div className="panel" data-testid="phase-panel">
          <div className="phase-heading">
            <h2 data-testid="active-player">{heading}</h2>
            {countdown !== null && (
              <span className="countdown" data-testid="countdown">
                {countdown}s
              </span>
            )}
          </div>
          {s.phase === 'starDecision' && activeTeam && (
            <p className="muted">
              Buy a ★ for {s.rules.starCost} coins? ({activeTeam.name} has {activeTeam.coins})
            </p>
          )}
          <p className="muted">
            Turn {s.turn!.index + 1} of {s.players.length}
            {active && !active.connected && ' · player disconnected'}
          </p>
          <button className="btn" disabled={disabled} onClick={() => run({ type: 'skipTurn', turnId: s.turn!.turnId })} data-testid="skip-turn">
            {skipLabel}
          </button>
          {s.debug && active && <DebugActAs s={s} playerId={active.id} run={run} disabled={disabled} />}
        </div>
      );
    }
    case 'minigameInstructions':
      return (
        <div className="panel" data-testid="phase-panel" data-minigame={mg!.gameId}>
          <h2>Minigame: {mg!.title}</h2>
          <ol>
            {mg!.instructions.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
          <p data-testid="ready-count">
            Ready: {mg!.ready.length} of {s.players.length}
          </p>
          <button className="btn primary" disabled={disabled} onClick={() => run({ type: 'startMinigame', instanceId: mg!.instanceId })} data-testid="start-minigame">
            Start minigame
          </button>
        </div>
      );
    case 'minigameSubmissions': {
      const Screen = CLIENT_MINIGAMES[mg!.gameId]?.Screen;
      return (
        <div className="panel" data-testid="phase-panel">
          <h2>{mg!.title}</h2>
          <p data-testid="submitted-count">
            Answers in: {mg!.submitted.length} of {s.players.length}
          </p>
          <div className="members">
            {s.players.map((p) => (
              <span key={p.id} className="member">
                {mg!.submitted.includes(p.id) ? '✓' : '…'} {p.name}
              </span>
            ))}
          </div>
          {Screen && <Screen view={mg!.view} state={s} realtime={mg!.realtime} serverNow={clock} />}
          <button className="btn" disabled={disabled} onClick={() => run({ type: 'closeSubmissions', instanceId: mg!.instanceId })} data-testid="close-submissions">
            Close submissions
          </button>
        </div>
      );
    }
    case 'minigameResults': {
      const Results = CLIENT_MINIGAMES[mg!.gameId]?.Results;
      return (
        <div className="panel" data-testid="phase-panel">
          <h2>{mg!.title}: results</h2>
          {Results && <Results details={mg!.results!.details} state={s} />}
          <button className="btn primary" disabled={disabled} onClick={() => run({ type: 'continue', instanceId: mg!.instanceId })} data-testid="continue">
            {s.round >= s.totalRounds ? 'Final standings' : `Start round ${s.round + 1}`}
          </button>
        </div>
      );
    }
    case 'matchEnd':
      return (
        <div className="panel" data-testid="phase-panel">
          <h2>Final standings</h2>
          <Standings s={s} />
          <button className="btn" disabled={disabled} onClick={() => run({ type: 'newRoom' })} data-testid="new-room">
            New game (new room)
          </button>
        </div>
      );
    default:
      return null;
  }
}

/** Debug only: take the active player's turn from the shared screen. */
function DebugActAs({
  s,
  playerId,
  run,
  disabled,
}: {
  s: PublicState;
  playerId: string;
  run: (c: HostCommand) => void;
  disabled: boolean;
}) {
  const turnId = s.turn!.turnId;
  const act = (type: 'roll' | 'buyStar' | 'passStar' | 'endTurn') => run({ type: 'actAs', playerId, command: { type, turnId } });
  // While the board is still showing the move, the mover's next action is held by the engine (review P3).
  if (s.turn!.holdUntil !== null) disabled = true;
  return (
    <div className="row debug-tools" data-testid="debug-act-as">
      <span className="muted small">Debug, play for them:</span>
      {s.phase === 'awaitRoll' ? (
        <button className="btn small" disabled={disabled} onClick={() => act('roll')} data-testid="debug-roll">
          Roll
        </button>
      ) : s.phase === 'turnEnd' ? (
        <button className="btn small" disabled={disabled} onClick={() => act('endTurn')} data-testid="debug-end-turn">
          End turn
        </button>
      ) : (
        <>
          <button className="btn small" disabled={disabled} onClick={() => act('buyStar')} data-testid="debug-buy">
            Buy star
          </button>
          <button className="btn small" disabled={disabled} onClick={() => act('passStar')} data-testid="debug-pass">
            Pass
          </button>
        </>
      )}
    </div>
  );
}
