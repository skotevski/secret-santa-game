import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';
import {
  drawProblem,
  GREYBOX_EV,
  MATCH_RULES,
  pawnLetter,
  roundsFor,
  teamSizes,
  type DeviceHealth,
  type HealthReport,
  type HealthSummary,
  type MatchHostCommand,
  type MatchLength,
  type MatchPublicState,
  type MotionResult,
} from '../../shared/match';
import type { MinigameTv } from '../../shared/minigame';
import { LEVER_NAMES, STOP_NAMES } from '../../shared/board';
import { ITEM_RULES } from '../../shared/items';
import type { TurnEvent } from '../../shared/turnEvents';
import type { HostInfo } from '../../shared/types';
import { AudioControls, engine, music, useWheelAudio } from '../audio';
import { EndedScreen, StatusPill } from '../common';
import { useCountdown } from '../countdown';
import { readHostKey } from '../HostApp';
import { TeamWheel } from '../wheel/TeamWheel';
import { useSpinReveal } from '../wheel/useSpinReveal';
import './greybox.css';
import { introCards, isOnline, joinNames, matchError, nameOf, OpeningDie, TeamMark, useHealth, useMatchConnection } from './parts';
import { QUALITY_TEXT } from './PhoneCheck';
import { stepsLeftIn, TvBoard, useTvBoard } from './board/TvBoard';
import { Board } from './board/Board';
import { sceneOf, shownItems, shownPawn, shownPrices, shownTotals, type Playback } from './board/playback';
import { casinoHeadline } from './Casino';
import { encounterHeadline } from './Encounters';
import { PaidResult, TvMinigame } from './Minigame';
import { boardText, playtestLabel, PlaytestLobby, PlaytestResult, StuckBots } from './Playtest';
import { TvMoments } from './TvMoments';
import { chanceHeadline, useMatchClock } from './Wheels';
import { contestText, decisionWords, itemName, leftText, liveText, pawnEffects, pawnName, signless, skillText } from './words';

/** Resolves to whether the server accepted it. */
type Run = (command: MatchHostCommand | { type: 'newRoom' }) => Promise<boolean>;
interface View {
  s: MatchPublicState;
  run: Run;
  disabled: boolean;
  /** The pending decision, if any. */
  decisionId: string | null;
  getSocket: () => Socket | null;
}

export function GreyboxTv() {
  const [hostKey] = useState(readHostKey);
  const { snapshot, status, send, getSocket } = useMatchConnection(() => ({ role: 'host', hostKey }));
  const health = useHealth(getSocket);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phones, setPhones] = useState(false);
  const phase = snapshot?.public.phase;
  const track = phase === 'lobby' || phase === 'draw' ? 'lobby' : 'board';
  useEffect(() => {
    if (phase) music.play(track);
  }, [track, phase]);
  useEffect(() => setError(null), [phase, snapshot?.public.turn?.turnId]);

  if (status === 'authError' || !hostKey)
    return <EndedScreen title="Host link needed">Open the shared-screen link printed in the laptop terminal when the game server started.</EndedScreen>;
  if (status === 'replaced') return <EndedScreen title="Host screen opened elsewhere">This tab was replaced by a newer host tab.</EndedScreen>;
  if (!snapshot || snapshot.kind !== 'host') return <div className="loading">Connecting…</div>;

  const { public: s, host } = snapshot;
  const run: Run = async (command) => {
    setBusy(true);
    const res = await send(command);
    setBusy(false);
    setError(res.ok ? null : matchError(res.error));
    return res.ok;
  };
  const disabled = busy || status !== 'connected';
  const view = { s, run, disabled, decisionId: host.decisionId, getSocket };
  const active = s.phase !== 'lobby' && s.phase !== 'finished';
  const unlock = () => {
    engine.unlock();
    music.play(track);
  };

  return (
    <div className="gb-tv" onClick={unlock} data-testid="tv" data-phase={s.phase}>
      <header className="gb-top">
        <b>Room {s.roomCode}</b>
        {s.round > 0 && (
          <span className="gb-round" data-testid="round">
            Round {s.round}{s.playtest?.mode !== 'direct' && ` of ${s.totalRounds}`}
          </span>
        )}
        {s.scenario && (
          <span className="gb-simulated" data-testid="scenario">
            Test: {s.scenario}
          </span>
        )}
        {s.playtest && (
          <span className="gb-simulated" data-testid="playtest-label">
            {playtestLabel(s.playtest)}
          </span>
        )}
        <span className="gb-gap" />
        <AudioControls onUnlock={unlock} />
        {s.phase !== 'lobby' && (
          <button className="btn small" onClick={() => setPhones(!phones)} data-testid="phones-toggle">
            Phones {s.players.filter((p) => p.connected).length}/{s.players.length}
          </button>
        )}
        {active && !s.paused && (
          <button className="btn small" disabled={disabled} onClick={() => run({ type: 'pause' })} data-testid="pause">
            Pause
          </button>
        )}
        <StatusPill status={status} />
      </header>
      {phones && s.phase !== 'lobby' && <PhonesPanel s={s} host={host} health={health} onClose={() => setPhones(false)} />}
      {error && (
        <div className="error gb-error" onClick={() => setError(null)} data-testid="error">
          {error}
        </div>
      )}
      <StuckBots s={s} stuck={host.stuck} />
      <Phase view={view} online={status === 'connected'} host={host} health={health} check={() => getSocket()?.emit(GREYBOX_EV.startCheck)} />
      {s.paused && s.pauseReason !== 'hostDisconnected' && <PausedCard {...view} />}
    </div>
  );
}

function Phase({ view, online, host, health, check }: { view: View; online: boolean; host: HostInfo & { minigame: MinigameTv | null }; health: HealthReport; check: () => void }) {
  const clock = useMatchClock(view.s, view.getSocket);
  switch (view.s.phase) {
    case 'contest':
      return <TvMinigame {...view} tv={host.minigame} online={online} clock={clock} />;
    case 'scheduledGame':
      return view.s.playtest?.mode === 'direct' ? <PlaytestResult {...view} /> : <Playing {...view} />;
    case 'lobby':
      if (view.s.playtest) return <PlaytestLobby {...view} host={host} />;
      return <Lobby {...view} host={host} health={health} check={check} />;
    case 'draw':
      return <Draw {...view} />;
    case 'intro':
      return <Intro {...view} />;
    case 'opening':
      return <Opening {...view} />;
    case 'order':
      return <Order {...view} />;
    case 'finished':
      return <Finished {...view} />;
    default:
      return <Playing {...view} />;
  }
}

// ---------- lobby ----------

/** "2 pairs and 1 solo player" */
export function rosterText(sizes: number[]): string {
  const pairs = sizes.filter((n) => n === 2).length;
  const parts = [];
  if (pairs) parts.push(`${pairs} pair${pairs > 1 ? 's' : ''}`);
  if (sizes.includes(1)) parts.push('1 solo player');
  if (sizes.includes(3)) parts.push('1 team of three');
  return joinNames(parts);
}

const MOTION_TEXT: Record<MotionResult, string> = { works: 'motion works', denied: 'motion declined', blocked: 'motion blocked', none: 'no motion' };

function QualityTag({ health, label }: { health: HealthSummary | null; label?: string }) {
  if (!health) return null;
  const { quality, typicalMs, worstMs, missed, checks } = health;
  return (
    <span className={`gb-quality ${quality}`} title={`Typical ${typicalMs} ms, slowest ${worstMs} ms, ${missed} of ${checks} unanswered`}>
      {label}
      {QUALITY_TEXT[quality]} · {typicalMs} ms
    </span>
  );
}

function PhoneRow({ p, device, children }: { p: MatchPublicState['players'][number]; device?: DeviceHealth; children?: ReactNode }) {
  return (
    <li data-testid={`player-${p.name}`} data-connected={p.connected}>
      <span className={`dot ${p.connected ? 'on' : 'off'}`} />
      <b className="gb-name">{p.name}</b>
      {p.connected ? <QualityTag health={device?.recent ?? null} /> : <span className="gb-quality poor">Disconnected</span>}
      <span className="gb-facts">
        {device?.motion && <span>{MOTION_TEXT[device.motion]}</span>}
        {!!device?.drops && (
          <span>
            dropped {device.drops} time{device.drops > 1 ? 's' : ''}
          </span>
        )}
      </span>
      {children}
    </li>
  );
}

function CheckSummary({ s, health }: { s: MatchPublicState; health: HealthReport }) {
  const tested = s.players.filter((p) => health.devices[p.id]?.check);
  if (health.checking) return <p data-testid="check-result">Checking every phone for four seconds…</p>;
  if (!tested.length) return <p className="muted">Run a quick check once everyone has joined and sat down.</p>;
  const weak = tested.filter((p) => health.devices[p.id].check!.quality !== 'good');
  const untested = s.players.filter((p) => !health.devices[p.id]?.check);
  return (
    <p data-testid="check-result">
      {weak.length ? (
        <>
          <b>Check: </b>
          {weak.map((p) => {
            const { quality, typicalMs, worstMs, missed } = health.devices[p.id].check!;
            return (
              <span key={p.id}>
                {p.name} is {quality} ({typicalMs} ms, slowest {worstMs} ms{missed ? `, ${missed} missed` : ''}).{' '}
              </span>
            );
          })}
          Moving closer to the Wi-Fi router may help.
        </>
      ) : (
        <b>
          Check passed for {tested.length} phone{tested.length > 1 ? 's' : ''}.
        </b>
      )}
      {untested.length > 0 && ` Not checked yet: ${joinNames(untested.map((p) => p.name))}.`}
    </p>
  );
}

/** Why the text in the custom length box can't be used, or null. */
function customProblem(text: string): string | null {
  const max = MATCH_RULES.maxRounds;
  // The box is also empty while it holds something that isn't a number.
  if (!text) return `Enter a number from 1 to ${max}.`;
  if (Number(text) <= 0) return 'The shortest match is 1 round.';
  if (Number(text) > max) return `The longest match is ${max} rounds.`;
  return /^\d+$/.test(text) ? null : `Use a whole number from 1 to ${max}.`;
}

/** A match length the host has chosen that the server hasn't confirmed. A new object each time, even for the same choice. */
type LengthDraft = { length: Exclude<MatchLength, 'custom'> } | { length: 'custom'; text: string };

/**
 * The match length. It shows the server's value until the host picks or types one, then that draft until the
 * server has it. The draw can't start while there is a draft, so the match always gets what is shown.
 *
 * Typing is faster than saving, so a draft often equals an out-of-date value on the way: retyping 36 saves the 3
 * first, while the TV still shows the old 36. So a draft is only done when an update that arrived after it was
 * sent agrees with it. Saves go one at a time and in order, so that update can't be about an earlier one.
 */
function useLength({ s, run, disabled }: View) {
  const { length, customRounds } = s.settings;
  const [draft, setDraft] = useState<LengthDraft | null>(null);
  const [refused, setRefused] = useState<LengthDraft | null>(null);
  /** The last draft sent, and the update on screen when it was. */
  const sent = useRef<{ draft: LengthDraft; seen: MatchPublicState } | null>(null);
  const problem = draft?.length === 'custom' ? customProblem(draft.text) : null;
  useEffect(() => {
    if (!draft || problem) return;
    // Only this draft: another key may already be in, before this has been told about it.
    const drop = () => setDraft((now) => (now === draft ? null : now));
    const wanted = draft.length === 'custom' ? { length: draft.length, customRounds: Number(draft.text) } : { length: draft.length };
    if (sent.current?.draft === draft) {
      const agrees = length === wanted.length && (wanted.customRounds ?? customRounds) === customRounds;
      if (agrees && s !== sent.current.seen) drop();
      return;
    }
    // Anything chosen meanwhile goes out when the save before it is answered.
    if (disabled) return;
    sent.current = { draft, seen: s };
    void run({ type: 'setMatch', settings: wanted }).then((ok) => {
      if (ok) return;
      // A number stays in the box to be corrected. A preset goes back to what the server has.
      if (draft.length === 'custom') setRefused(draft);
      else drop();
    });
  }, [draft, problem, s, disabled]);
  return {
    chosen: draft?.length ?? length,
    text: draft?.length === 'custom' ? draft.text : String(customRounds),
    pending: draft !== null,
    problem: problem ?? (draft && refused === draft ? 'That length was not saved. Change it, or choose another.' : null),
    type: (text: string) => setDraft({ length: 'custom', text }),
    choose: (length: MatchLength) => setDraft(length === 'custom' ? { length, text: String(customRounds) } : { length }),
  };
}
type LengthChoice = ReturnType<typeof useLength>;

function Lobby({ host, health, check, ...view }: View & { host: HostInfo; health: HealthReport; check: () => void }) {
  const { s, run, disabled } = view;
  const length = useLength(view);
  const problem = drawProblem(s.players);
  return (
    <main className="gb-lobby">
      <section className="gb-card gb-join">
        <h2>Join on your phone</h2>
        <img src={host.qrDataUrl} alt="QR code to join" />
        <p className="gb-url" data-testid="join-url">
          {/* Break long addresses before the room code, never inside it. */}
          {host.joinUrl.split('/play/')[0]}
          <wbr />
          /play/{s.roomCode}
        </p>
        <p className="muted">Scan the code, or type the address. Use the same Wi-Fi as this laptop.</p>
      </section>
      <section className="gb-card gb-players">
        <h2>
          Players {s.players.length} <span className="muted">of up to {MATCH_RULES.maxPlayers}</span>
        </h2>
        {s.players.length === 0 && <p className="muted">Waiting for the first phone…</p>}
        <ul className="gb-phones">
          {s.players.map((p) => (
            <PhoneRow key={p.id} p={p} device={health.devices[p.id]}>
              <button className="btn small" disabled={disabled} onClick={() => run({ type: 'removePlayer', playerId: p.id })} data-testid={`remove-${p.name}`} aria-label={`Remove ${p.name}`}>
                Remove
              </button>
            </PhoneRow>
          ))}
        </ul>
        {s.players.length > 0 && (
          <div className="gb-check">
            <button className="btn small" disabled={disabled || health.checking} onClick={check} data-testid="check-phones">
              Check connections
            </button>
            <CheckSummary s={s} health={health} />
          </div>
        )}
      </section>
      <section className="gb-card gb-settings">
        <h2>Match</h2>
        <Settings {...view} length={length} />
      </section>
      <footer className="gb-bar-bottom">
        <p data-testid="match-summary">
          {s.players.length >= MATCH_RULES.minPlayers ? (
            <>
              <b>
                {s.players.length} players: {rosterText(s.settings.sizes)}
              </b>{' '}
              · {s.settings.rounds} rounds
            </>
          ) : (
            matchError('not_enough_players')
          )}
          {length.pending && <span className="gb-warn"> {length.problem ? 'Fix the custom length to start.' : 'Saving the length…'}</span>}
          {problem === 'players_disconnected' && <span className="gb-warn"> {matchError(problem)}</span>}
        </p>
        <button className="btn primary" disabled={disabled || !!problem || length.pending} onClick={() => run({ type: 'startDraw', drawId: s.drawId })} data-testid="start-draw">
          Start the team draw
        </button>
      </footer>
    </main>
  );
}

function Settings({ s, run, disabled, length: choice }: View & { length: LengthChoice }) {
  const { settings, players } = s;
  const teams = settings.sizes.length;
  const rounds = (length: MatchLength) => roundsFor({ ...settings, length }, teams);
  const lengths: [MatchLength, string, string][] = [
    ['standard', `${rounds('standard')} rounds`, 'Recommended. Aims for about 90 minutes.'],
    ['slower', `${rounds('slower')} rounds`, 'For a group that takes its time.'],
    ['test', '10 rounds', 'Short greybox test.'],
    ['reference', '40 rounds', 'The length used in our simulations.'],
    ['custom', 'Choose', ''],
  ];
  return (
    <>
      {MATCH_RULES.trioPlayers.includes(players.length) && (
        <fieldset disabled={disabled}>
          <legend>Teams</legend>
          {[false, true].map((trio) => (
            <label key={String(trio)} className="gb-option">
              <input type="radio" name="trio" checked={settings.trio === trio} onChange={() => run({ type: 'setMatch', settings: { trio } })} data-testid={trio ? 'roster-trio' : 'roster-solo'} />
              <b>{rosterText(teamSizes(players.length, trio))}</b>
            </label>
          ))}
        </fieldset>
      )}
      {/* Never disabled while saving, which would drop quick keys and clicks. The last one is saved next. */}
      <fieldset>
        <legend>Length</legend>
        {lengths.map(([length, label, note]) => (
          <label key={length} className="gb-option">
            <input type="radio" name="length" checked={choice.chosen === length} onChange={() => choice.choose(length)} data-testid={`length-${length}`} />
            <b>{label}</b>
            {length === 'custom' ? (
              <>
                <input
                  type="number"
                  min={1}
                  max={MATCH_RULES.maxRounds}
                  value={choice.text}
                  onChange={(e) => choice.type(e.target.value)}
                  aria-label="Number of rounds"
                  aria-invalid={!!choice.problem}
                  aria-describedby="custom-range custom-problem"
                  data-testid="custom-rounds"
                />
                <span className="muted" id="custom-range" data-testid="custom-range">
                  From 1 to {MATCH_RULES.maxRounds}
                </span>
              </>
            ) : (
              <span className="muted">{note}</span>
            )}
          </label>
        ))}
        {choice.problem && (
          <p className="gb-warn" role="alert" id="custom-problem" data-testid="custom-problem">
            {choice.problem}
          </p>
        )}
      </fieldset>
      <p className="muted">Times are estimates. No group has tested them yet.</p>
    </>
  );
}

function PhonesPanel({ s, host, health, onClose }: { s: MatchPublicState; host: HostInfo; health: HealthReport; onClose: () => void }) {
  return (
    <aside className="gb-card gb-phones-panel" data-testid="phones-panel">
      <button className="btn small" onClick={onClose}>
        Close
      </button>
      <h2>Phones</h2>
      <ul className="gb-phones">
        {s.players.map((p) => (
          <PhoneRow key={p.id} p={p} device={health.devices[p.id]} />
        ))}
      </ul>
      <p>To get back in, open the page again on the same phone and browser. Lost the page? Scan this.</p>
      <img src={host.qrDataUrl} alt="QR code to rejoin" />
      <p className="gb-url">{host.joinUrl}</p>
    </aside>
  );
}

// ---------- team wheel ----------

function Draw({ s, run, disabled }: View) {
  const draw = s.draw!;
  const { spin, landed } = useSpinReveal(draw.last && { ...draw.last, teamId: String(draw.last.team) });
  useWheelAudio(spin, landed);
  const [confirming, setConfirming] = useState(false);
  // Keep the result off the team list until the wheel stops on it.
  const hidden = spin && !landed ? spin.playerId : null;
  const waiting = s.players.filter((p) => p.team === null);
  const onWheel = spin ? spin.candidates.map((id) => ({ id, name: nameOf(s, id) })) : waiting;
  const next = draw.nextTeam === null ? null : s.teams[draw.nextTeam];
  const shown = spin ? (landed ? draw.last : null) : draw.last;
  // The wheel stays up until its last result has been shown.
  const done = draw.nextTeam === null && !spin;
  return (
    <main className={`gb-draw${done ? ' done' : ''}`}>
      <section className="gb-card gb-wheel">
        <h2>{done ? 'Teams are set' : 'Team wheel'}</h2>
        {!done && <TeamWheel names={onWheel} landOn={spin} />}
        <p className="gb-result" data-testid="spin-result">
          {hidden ? 'Spinning…' : shown ? `${nameOf(s, shown.playerId)} joins ${s.teams[shown.team].name}!` : 'Everyone is on the wheel.'}
        </p>
      </section>
      <section className="gb-teams-grid">
        {s.teams.map((team, i) => (
          <div key={i} className="gb-card gb-team" style={{ borderColor: team.color }} data-testid={`draw-team-${i}`}>
            <h3>
              <TeamMark team={team} /> {team.name}
            </h3>
            {Array.from({ length: team.size }, (_, n) => {
              const id = team.members[n];
              return (
                <p key={n} className={id && id !== hidden ? '' : 'gb-empty'}>
                  {id && id !== hidden ? nameOf(s, id) : 'Waiting…'}
                </p>
              );
            })}
          </div>
        ))}
      </section>
      <footer className="gb-bar-bottom">
        {confirming ? (
          <>
            <p>
              <b>Undo the whole draw?</b> Everyone goes back to the lobby, and the next draw will be different.
            </p>
            <button className="btn" onClick={() => setConfirming(false)}>
              Keep these teams
            </button>
            <button className="btn danger" disabled={disabled} onClick={() => run({ type: 'cancelDraw', drawId: s.drawId })} data-testid="cancel-draw-yes">
              Undo the draw
            </button>
          </>
        ) : (
          <>
            <p>
              {done ? 'Teams can rename themselves on their phones if they like. No need to wait.' : `${waiting.length} still to place.`} {s.settings.rounds} rounds.
            </p>
            <button className="btn" disabled={disabled || !!hidden} onClick={() => setConfirming(true)} data-testid="cancel-draw">
              Someone joining or leaving?
            </button>
            {next ? (
              <button className="btn primary" disabled={disabled || !!spin} onClick={() => run({ type: 'spin', drawId: s.drawId, spin: draw.spins + 1 })} data-testid="spin">
                Spin for {next.name}
              </button>
            ) : (
              <button className="btn primary" disabled={disabled || !done} onClick={() => run({ type: 'startIntro', drawId: s.drawId })} data-testid="start-intro">
                Continue
              </button>
            )}
          </>
        )}
      </footer>
    </main>
  );
}

// ---------- introduction and opening rolls ----------

function Intro({ s, run, disabled }: View) {
  const waiting = s.players.filter((p) => !p.ready);
  return (
    <main className="gb-intro">
      <section className="gb-card">
        <Board scene={sceneOf(s)} teams={s.teams} doubled={s.doubled} active={null} />
      </section>
      <section className="gb-intro-cards">
        {s.playtest?.board && (
          <div className="gb-card" data-testid="board-text">
            <h3>Board test</h3>
            <p>{boardText(s.playtest)}</p>
          </div>
        )}
        {introCards(s).map((c) => (
          <div key={c.title} className="gb-card" data-testid="intro-card">
            <h3>{c.title}</h3>
            <p>{c.text}</p>
          </div>
        ))}
      </section>
      <footer className="gb-bar-bottom">
        <p data-testid="ready-count">
          <b>
            {s.players.length - waiting.length} of {s.players.length} ready.
          </b>{' '}
          Waiting for {joinNames(waiting.map((p) => (p.connected ? p.name : `${p.name} (disconnected)`)))}.
        </p>
        <button className="btn" disabled={disabled} onClick={() => run({ type: 'startOpening' })} data-testid="start-opening">
          Start without waiting
        </button>
      </footer>
    </main>
  );
}

function OpeningTeams({ s }: { s: MatchPublicState }) {
  return (
    <section className="gb-teams-grid">
      {s.teams.map((team, i) => {
        const { dice, total } = s.opening!.teams[i];
        return (
          <div key={i} className="gb-card gb-team" style={{ borderColor: team.color }} data-testid={`opening-team-${i}`}>
            <h3>
              <TeamMark team={team} /> {team.name} <span className="gb-total">{total ?? ''}</span>
            </h3>
            <div className="gb-dice">
              {dice.map((d, n) => (
                <OpeningDie key={n} face={d.face} bonus={!d.scoring} label={nameOf(s, d.playerId) + (d.scoring ? '' : ' (own order only)')} />
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Opening(view: View) {
  const { s } = view;
  const left = s.waitingFor.map((id) => nameOf(s, id));
  return (
    <main className="gb-opening">
      <section className="gb-card gb-lead">
        <h2>Roll for turn order</h2>
        <p>
          Everyone rolls a ten-sided die. The highest team total goes first all match. Inside a team, the higher roll goes first.
          {s.settings.sizes.includes(1) && ' A solo player rolls twice.'}
          {s.settings.sizes.includes(3) && ' In the team of three, two dice picked at random count for the team.'}
        </p>
      </section>
      <OpeningTeams s={s} />
      <MissingAlert {...view} />
      <footer className="gb-bar-bottom">
        <p data-testid="opening-waiting">Waiting for {joinNames(left)} to roll.</p>
      </footer>
    </main>
  );
}

function Order({ s, run, disabled }: View) {
  const secs = useCountdown(s.endsAt, s.serverNow, s.pausedAt);
  return (
    <main className="gb-opening">
      <section className="gb-card gb-lead">
        <h2>Turn order for the whole match</h2>
        {s.opening!.notes.map((n) => (
          <p key={n} data-testid="tie-note">
            {n}
          </p>
        ))}
      </section>
      <ol className="gb-order" data-testid="turn-order">
        {s.order.map((t, i) => {
          const team = s.teams[t];
          const { dice, total } = s.opening!.teams[t];
          const names = team.controllers.map((id) => nameOf(s, id));
          return (
            <li key={t} className="gb-card" style={{ borderColor: team.color }}>
              <b className="gb-place">{i + 1}</b>
              <TeamMark team={team} />
              <b className="gb-name">{team.name}</b>
              <span className="gb-dice">
                {dice.map((d, n) => (
                  <OpeningDie key={n} face={d.face} bonus={!d.scoring} label={nameOf(s, d.playerId)} />
                ))}
              </span>
              <b className="gb-total">{total}</b>
              <span className="gb-who">
                {names.length > 1 ? `${names.join(', then ')}.` : `${names[0]} takes every turn.`} Pawn {pawnLetter(team.pawnOrder[0])} moves first.
              </span>
            </li>
          );
        })}
      </ol>
      <footer className="gb-bar-bottom">
        <p>{secs !== null && !s.paused && `Round 1 starts in ${secs} seconds.`}</p>
        <button className="btn primary" disabled={disabled} onClick={() => run({ type: 'startRounds' })} data-testid="start-rounds">
          Start round 1
        </button>
      </footer>
    </main>
  );
}

// ---------- board turns ----------

function Playing(view: View) {
  const { s, run, disabled, getSocket } = view;
  const { play, reduced } = useTvBoard(s);
  const secs = useCountdown(s.endsAt, s.serverNow, s.pausedAt);
  const clock = useMatchClock(s, getSocket);
  const { turn } = s;
  const team = turn && s.teams[turn.team];
  const next = s.nextPlayerId;
  const steps = stepsLeftIn(play.done);
  const { star, surge, bounty } = play.scene;
  /** In a Duel, a rival can have something to decide on someone else's turn. */
  const asked = !play.busy && s.choice && s.choice.kind !== 'defend' ? s.teams.find((x) => x !== team && x.members.includes(s.choice!.playerId)) : undefined;
  return (
    <main className="gb-play">
      <TvBoard s={s} play={play} reduced={reduced} getSocket={getSocket} />
      <TvMoments s={s} play={play} secs={s.paused ? null : secs} clock={clock} />
      <aside className="gb-side">
        <section className="gb-card gb-race" data-testid="race">
          <p className="gb-price">
            <span aria-hidden="true">★</span> <b data-testid="price">{star.price}</b> coins
          </p>
          {surge && (
            <p className="gb-lasting" data-testid="surge" data-until={surge.until}>
              <b>Price Surge</b> {leftText(s, surge.until)} or a sale, then {s.star!.ordinary}
            </p>
          )}
          {bounty && (
            <p className="gb-lasting" data-testid="bounty" data-until={bounty.until} data-marked={bounty.marked.join(',')}>
              <b>Bounty</b>{' '}
              {bounty.marked.map((t) => (
                <TeamMark key={t} team={s.teams[t]} />
              ))}{' '}
              {leftText(s, bounty.until)}
            </p>
          )}
          {s.doubled && (
            <p className="gb-double" data-testid="doubled">
              Blue and Red count double
            </p>
          )}
        </section>
        <Scores s={s} play={play} />
      </aside>
      {!play.busy && <MissingAlert {...view} />}
      {!play.busy && s.game && <GameResult s={s} />}
      <footer className="gb-bar-bottom">
        {turn && team ? (
          <>
            <TeamMark team={team} pawn={turn.pawn} />
            <p className="gb-now">
              <b className="gb-headline" data-testid="headline">
                {headline(s, play)}
              </b>
              <span>
                {asked ? `${asked.name}, on ${team.name}’s turn` : `${team.name}, pawn ${pawnLetter(turn.pawn)}`}
                {!play.busy && s.phase === 'handoff' && secs !== null && !s.paused && ` · next turn in ${Math.min(secs, MATCH_RULES.handoffMs / 1000)}`}
              </span>
            </p>
            {!!steps && (
              <p className="gb-steps" data-testid="steps-left">
                <b>{steps}</b> {steps === 1 ? 'step' : 'steps'} left
              </p>
            )}
            {next && (
              <p className="gb-next" data-testid="next-player">
                Next: <b>{nameOf(s, next)}</b>
                {!isOnline(s, next) && <span className="gb-warn"> (phone disconnected)</span>}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="gb-now">
              <b className="gb-headline">Round {s.round} is done</b>
              <span>{secs !== null && !s.paused && `${s.round === s.totalRounds ? 'The final standings come up' : `Round ${s.round + 1} starts`} in ${secs} seconds.`}</span>
            </p>
            <span className="gb-gap" />
            <button className="btn primary" disabled={disabled} onClick={() => run({ type: 'finishRound', round: s.round })} data-testid="finish-round">
              {s.round === s.totalRounds ? 'See the final standings' : `Start round ${s.round + 1}`}
            </button>
          </>
        )}
      </footer>
    </main>
  );
}

/** Teams in turn order. A total only changes once the board has shown why. */
function Scores({ s, play }: { s: MatchPublicState; play: Playback }) {
  const { turn } = s;
  return (
    <ol className={`gb-scores${s.teams.length > 4 ? ' many' : ''}`} data-testid="scores">
      {s.order.map((t) => {
        const x = s.teams[t];
        const { coins, stars } = shownTotals(play, t);
        const prices = shownPrices(s, play, t);
        return (
          <li key={t} className={`gb-card${turn?.team === t ? ' active' : ''}`} style={{ borderColor: x.color }} data-testid={`score-${t}`}>
            <h3>
              <TeamMark team={x} /> <span className="gb-name">{x.name}</span>
              <span data-testid={`stars-${t}`}>★ {stars}</span>
              <span data-testid={`coins-${t}`}>{signless(coins)} coins</span>
            </h3>
            <p className="gb-members">
              {x.controllers.map((id) => (
                <span key={id} className={`gb-member${turn?.activePlayerId === id ? ' active' : ''}`}>
                  <span className={`dot ${isOnline(s, id) ? 'on' : 'off'}`} />
                  {nameOf(s, id)}
                </span>
              ))}
            </p>
            <p className="gb-carry">
              {x.pawns.map(({ id }) => {
                const p = shownPawn(s, play, id);
                const n = shownItems(s, play, id);
                return (
                  <span key={p.id} data-testid={`carry-${p.id}`} data-items={n}>
                    <TeamMark team={x} pawn={p.id} />
                    <span className="gb-slots" role="img" aria-label={`${n} of ${ITEM_RULES.bagSize} items`}>
                      {Array.from({ length: ITEM_RULES.bagSize }, (_, i) => (
                        <i key={i} className={i < n ? 'full' : ''} />
                      ))}
                    </span>
                    {p.bonus !== 0 && <b className="gb-tag">{p.bonus > 0 ? `+${p.bonus}` : `−${-p.bonus}`}</b>}
                    {p.tripwire && <b className="gb-tag">Trip</b>}
                    {p.detour !== null && <b className="gb-tag">Detour</b>}
                    {p.drain !== null && <b className="gb-tag">Up to −3</b>}
                    {p.slowed && <b className="gb-tag">Max 3</b>}
                    {p.backwards && <b className="gb-tag">Back</b>}
                  </span>
                );
              })}
              {play.scene.bounty?.marked.includes(t) && <b className="gb-tag" data-testid={`marked-${t}`}>Bounty</b>}
              {x.missesShop && <b className="gb-tag">Misses a shop</b>}
              {prices !== 0 && (
                <b className="gb-tag" data-testid={`prices-${t}`}>
                  Shop {prices > 0 ? '+' : '−'}
                  {Math.abs(prices)}
                </b>
              )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/** One line on what is happening right now. */
function headline(s: MatchPublicState, { event, progress }: Playback): string {
  const who = nameOf(s, s.turn!.activePlayerId);
  if (event) return liveText(s, event, progress);
  if (s.phase === 'awaitRoll') return `${who} to roll${s.turn!.again ? ' once more' : ''}`;
  if (s.phase === 'handoff') return `${who} is done`;
  if (s.betting) return contestText(s, s.betting.contest);
  if (s.auction) return 'Every team bids in secret';
  const { choice } = s;
  switch (choice?.kind) {
    case 'bossCard':
      return `${who}: pick a card from the Boss`;
    case 'bossSwitch':
      return `${who}: keep the card, or change?`;
    case 'star':
      return `${who}: buy the star for ${choice.price} coins?`;
    case 'lever':
      return `${who}: pull the ${LEVER_NAMES[choice.lever].name}?`;
    case 'route':
      return choice.detour === null ? `${who}: which way?` : `Detour! ${nameOf(s, choice.playerId)} picks the way for ${pawnName(s, choice.pawn)}`;
    case 'walk':
      return `${who} rolled ${s.turn!.roll}: use an item, or walk?`;
    case 'shop':
      return `${who} is at the ${STOP_NAMES[choice.shop].toLowerCase()}`;
    case 'item':
      return `${who} picks a free item`;
    case 'defend':
      return `${choice.threat.item === 'duel' ? 'Duel' : itemName(choice.threat.item)}: will ${s.teams[choice.threat.team].name} defend?`;
  }
  return choice ? (chanceHeadline(s, choice) ?? encounterHeadline(s, choice) ?? casinoHeadline(s, choice)) : '';
}

/** The game that ended the round. A made-up result says so. */
function GameResult({ s }: { s: MatchPublicState }) {
  const game = s.game!;
  if (!game.simulated)
    return (
      <section className="gb-card gb-game" data-testid="game-result">
        <PaidResult s={s} />
      </section>
    );
  return (
    <section className="gb-card gb-game" data-testid="game-result">
      {game.simulated && <p className="gb-simulated">Simulated result. No minigame was played.</p>}
      <h2>{game.finale ? 'Final game' : `Round ${game.round} game`}</h2>
      <p>
        {game.everyone ? 'Everyone plays.' : `One player from each team: ${joinNames(game.players.map((id) => nameOf(s, id)))}.`} {skillText(game)}.
      </p>
      <ul>
        {game.teams.map((t) => (
          <li key={t}>
            <TeamMark team={s.teams[t]} /> <b>{s.teams[t].name}</b> +{game.coins} coins
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Tells the host who the match is stuck on, and what they can do about it (Q326). Doing nothing is the way to
 * wait. Nothing here ever happens by itself. The server says what is outstanding, so this can't offer something it
 * would refuse, or tell the room what a team is deciding in private.
 */
function MissingAlert({ s, run, disabled, decisionId }: View) {
  if (!s.recovery.length || s.paused) return null;
  if (s.betting || s.auction) {
    const { auction } = s;
    const missing = s.recovery.map((r) => r.playerId);
    const names = joinNames(missing.map((id) => nameOf(s, id)));
    // Only covers who is named here, so somebody who drops out just before the press still has to be decided on.
    return (
      <section className="gb-missing" role="alert" data-testid="missing">
        <div>
          <p>
            <b>
              {names} {missing.length > 1 ? 'are' : 'is'} disconnected.
            </b>{' '}
            {auction
              ? `Time to bid stands still until someone from ${joinNames([...new Set(missing.map((id) => s.teams.find((t) => t.members.includes(id))!.name))])} is back, or you go on without them. What they bid so far would stand.`
              : `Time to bet stands still until ${missing.length > 1 ? 'they are' : `${names} is`} back, or you go on without them.`}
          </p>
          <button className="btn" disabled={disabled} onClick={() => run(auction ? { type: 'bidWithout', auctionId: auction.id, playerIds: missing } : { type: 'playWithout', bettingId: s.betting!.id, playerIds: missing })} data-testid="play-without">
            Go on without them
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="gb-missing" role="alert" data-testid="missing">
      {s.recovery.map(({ playerId, what, helpers, allowed }) => {
        const name = nameOf(s, playerId);
        const names = helpers.map((id) => nameOf(s, id)).join(' or ');
        const solo = s.teams.some((t) => t.size === 1 && t.members.includes(playerId));
        const rolling = what === 'roll' || what === 'openingRoll';
        // Which of their opening dice is next. The faces that are up are public.
        const die = 1 + (s.opening?.teams.flatMap((t) => t.dice).filter((d) => d.playerId === playerId && d.face !== null).length ?? 0);
        const help = solo ? 'They play solo, so nobody can answer for them.' : helpers.length ? 'You can also let a teammate answer this one.' : 'No teammate is connected to answer.';
        return (
          <div key={playerId}>
            <p>
              <b>{name}'s phone is disconnected.</b>{' '}
              {rolling ? 'The game will wait. Ask them to wake it, or roll for them.' : what === 'team' ? `Waiting for ${name} to complete a team decision.` : `${decisionWords(s.choice!).the} will wait for ${name}.`}
              {!rolling && ` ${allowed && helpers.length ? `${names} can answer this one for them now.` : help}`}
            </p>
            {rolling && (
              <button className="btn" disabled={disabled} onClick={() => run(what === 'roll' ? { type: 'rollFor', turnId: s.turn!.turnId, extra: s.turn!.again } : { type: 'openingRollFor', playerId, die })} data-testid={`roll-for-${name}`}>
                Roll for {name}
              </button>
            )}
            {!rolling && !allowed && helpers.length > 0 && (
              <button className="btn" disabled={disabled} onClick={() => run({ type: 'letTeammateAnswer', decisionId: decisionId! })} data-testid="let-teammate">
                Let {names} answer
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

function PausedCard({ s, run, disabled }: View) {
  const recovered = s.pauseReason === 'recovered';
  const missing = s.players.filter((p) => !p.connected);
  const where = s.turn
    ? `Round ${s.round}, ${nameOf(s, s.turn.activePlayerId)}'s turn${s.choice ? `, ${decisionWords(s.choice).doing}` : s.betting ? (s.betting.bets ? ', bets are closed' : ', bets are open') : s.auction ? ', bids are open' : ''}`
    : { draw: `Team draw, ${s.draw?.spins} of ${s.players.length} placed`, intro: 'Introduction', opening: 'Opening rolls', order: 'Turn order', contest: `Round ${s.round}, ${s.minigame?.game.title}` }[s.phase as string] ?? `End of round ${s.round}`;
  return (
    <div className="gb-overlay" data-testid="paused">
      <div className="gb-card">
        <h2>{recovered ? 'The game server restarted' : 'Paused'}</h2>
        {recovered && <p>Everything was saved. Nothing continues until you say so.</p>}
        {s.pauseReason === 'saveFailed' && <p>The game couldn't be saved for a moment, so it stopped. It is saved again now.</p>}
        <p>
          <b>{where}.</b>
        </p>
        <p data-testid="reconnected">
          {missing.length ? `Still disconnected: ${joinNames(missing.map((p) => p.name))}. ${s.phase === 'contest' ? 'The game waits for whoever plays in it.' : 'You can continue without them.'}` : 'Every phone is connected.'}
        </p>
        <button className="btn primary wide" disabled={disabled} onClick={() => run({ type: 'resume' })} data-testid="resume">
          Continue
        </button>
      </div>
    </div>
  );
}

function Finished({ s, run, disabled }: View) {
  const [confirming, setConfirming] = useState(false);
  const ranked = s.teams.map((team) => ({ team, place: 1 + s.teams.filter((x) => x.stars > team.stars || (x.stars === team.stars && x.coins > team.coins)).length }));
  return (
    <main className="gb-opening">
      <section className="gb-card gb-lead">
        <h2>Final standings</h2>
        <p>Bonus stars and the deciding game for ties come in a later stage.</p>
      </section>
      <ol className="gb-order" data-testid="standings">
        {ranked
          .sort((a, b) => a.place - b.place)
          .map(({ team, place }) => (
            <li key={team.shape} className="gb-card" style={{ borderColor: team.color }}>
              <b className="gb-place">{place}</b>
              <TeamMark team={team} />
              <b className="gb-name">{team.name}</b>
              <span className="gb-who">{joinNames(team.members.map((id) => nameOf(s, id)))}</span>
              <b className="gb-total">
                ★ {team.stars} · {team.coins} coins
              </b>
            </li>
          ))}
      </ol>
      <footer className="gb-bar-bottom">
        <p>{confirming ? 'Everyone will need to scan the new code.' : ''}</p>
        <button className="btn" disabled={disabled} onClick={() => (confirming ? run({ type: 'newRoom' }) : setConfirming(true))} data-testid="new-room">
          {confirming ? 'Yes, open a new room' : 'New room'}
        </button>
      </footer>
    </main>
  );
}
