import { useEffect, useState, type ReactNode } from 'react';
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
import { TrackBoard } from './TrackBoard';

type Run = (command: MatchHostCommand | { type: 'newRoom' }) => void;
interface View {
  s: MatchPublicState;
  run: Run;
  disabled: boolean;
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
  };
  const disabled = busy || status !== 'connected';
  const view = { s, run, disabled };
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
            Round {s.round} of {s.totalRounds}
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
      <Phase view={view} host={host} health={health} check={() => getSocket()?.emit(GREYBOX_EV.startCheck)} />
      {s.paused && s.pauseReason !== 'hostDisconnected' && <PausedCard {...view} />}
    </div>
  );
}

function Phase({ view, host, health, check }: { view: View; host: HostInfo; health: HealthReport; check: () => void }) {
  switch (view.s.phase) {
    case 'lobby':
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

function Lobby({ s, run, disabled, host, health, check }: View & { host: HostInfo; health: HealthReport; check: () => void }) {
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
        <Settings s={s} run={run} disabled={disabled} />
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
          {problem === 'players_disconnected' && <span className="gb-warn"> {matchError(problem)}</span>}
        </p>
        <button className="btn primary" disabled={disabled || !!problem} onClick={() => run({ type: 'startDraw' })} data-testid="start-draw">
          Start the team draw
        </button>
      </footer>
    </main>
  );
}

function Settings({ s, run, disabled }: View) {
  const { settings, players } = s;
  const teams = settings.sizes.length;
  const rounds = (length: MatchLength) => roundsFor({ ...settings, length }, teams);
  const [custom, setCustom] = useState(String(settings.customRounds));
  const lengths: [MatchLength, string, string][] = [
    ['standard', `${rounds('standard')} rounds`, 'Recommended. Aims for about 90 minutes.'],
    ['slower', `${rounds('slower')} rounds`, 'For a group that takes its time.'],
    ['test', '10 rounds', 'Short greybox test.'],
    ['reference', '40 rounds', 'The length used in our simulations.'],
    ['custom', 'Choose', ''],
  ];
  const saveCustom = (text: string) => {
    setCustom(text);
    const customRounds = Number(text);
    if (Number.isInteger(customRounds) && customRounds >= 1 && customRounds <= MATCH_RULES.maxRounds) run({ type: 'setMatch', settings: { length: 'custom', customRounds } });
  };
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
      <fieldset disabled={disabled}>
        <legend>Length</legend>
        {lengths.map(([length, label, note]) => (
          <label key={length} className="gb-option">
            <input type="radio" name="length" checked={settings.length === length} onChange={() => run({ type: 'setMatch', settings: { length } })} data-testid={`length-${length}`} />
            <b>{label}</b>
            {length === 'custom' ? (
              <input type="number" min={1} max={MATCH_RULES.maxRounds} value={custom} onChange={(e) => saveCustom(e.target.value)} aria-label="Number of rounds" data-testid="custom-rounds" />
            ) : (
              <span className="muted">{note}</span>
            )}
          </label>
        ))}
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
            <button className="btn danger" disabled={disabled} onClick={() => run({ type: 'cancelDraw' })} data-testid="cancel-draw-yes">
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
              <button className="btn primary" disabled={disabled || !!spin} onClick={() => run({ type: 'spin', spin: draw.spins + 1 })} data-testid="spin">
                Spin for {next.name}
              </button>
            ) : (
              <button className="btn primary" disabled={disabled || !done} onClick={() => run({ type: 'startIntro' })} data-testid="start-intro">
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
        <TrackBoard s={s} />
      </section>
      <section className="gb-intro-cards">
        {introCards(s).map((c) => (
          <div key={c.title} className="gb-card">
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

function Opening({ s, run, disabled }: View) {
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
      <MissingAlert s={s} run={run} disabled={disabled} />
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

function Playing({ s, run, disabled }: View) {
  const secs = useCountdown(s.turn?.endsAt ?? null, s.serverNow, s.pausedAt);
  const { turn } = s;
  const team = turn && s.teams[turn.team];
  const who = nameOf(s, turn?.activePlayerId);
  const next = s.nextPlayerId;
  return (
    <main className="gb-play">
      <section className="gb-card gb-board-card">
        <TrackBoard s={s} />
      </section>
      <ol className="gb-scores" data-testid="scores">
        {s.order.map((t) => {
          const x = s.teams[t];
          return (
            <li key={t} className={`gb-card${turn?.team === t ? ' active' : ''}`} style={{ borderColor: x.color }} data-testid={`score-${t}`}>
              <h3>
                <TeamMark team={x} /> <span className="gb-name">{x.name}</span>
                <span data-testid={`stars-${t}`}>★ {x.stars}</span>
                <span data-testid={`coins-${t}`}>{x.coins} coins</span>
              </h3>
              <p>
                {x.controllers.map((id) => (
                  <span key={id} className={`gb-member${turn?.activePlayerId === id ? ' active' : ''}`}>
                    <span className={`dot ${isOnline(s, id) ? 'on' : 'off'}`} />
                    {nameOf(s, id)}
                  </span>
                ))}
              </p>
            </li>
          );
        })}
      </ol>
      <MissingAlert s={s} run={run} disabled={disabled} />
      <footer className="gb-bar-bottom">
        {turn && team ? (
          <>
            <TeamMark team={team} pawn={turn.pawn} />
            <p>
              <b className="gb-headline" data-testid="headline">
                {s.phase === 'awaitRoll' && `${who} to roll`}
                {s.phase === 'choice' && `${who}: buy the star for ${s.choice!.price} coins?`}
                {s.phase === 'handoff' && `${who} is done`}
              </b>
              <span>
                {team.name}, pawn {pawnLetter(turn.pawn)}
                {secs !== null && !s.paused && ` · next turn in ${secs}`}
              </span>
            </p>
            {next && (
              <p className="gb-next" data-testid="next-player">
                Next: <b>{nameOf(s, next)}</b>
                {!isOnline(s, next) && <span className="gb-warn"> (phone disconnected)</span>}
              </p>
            )}
          </>
        ) : (
          <>
            <p>
              <b className="gb-headline">Round {s.round} is done</b>
              <span>A minigame will go here in a later stage. No prize for now.</span>
            </p>
            <button className="btn primary" disabled={disabled} onClick={() => run({ type: 'finishRound', round: s.round })} data-testid="finish-round">
              {s.round === s.totalRounds ? 'See the final standings' : `Start round ${s.round + 1}`}
            </button>
          </>
        )}
        <ul className="gb-log" data-testid="log">
          {s.log.slice(-3).map((line, i) => (
            <li key={`${s.version}-${i}`}>{line}</li>
          ))}
        </ul>
      </footer>
    </main>
  );
}

/**
 * Tells the host who the match is stuck on, and what they can do about it (Q326). Doing nothing is the way to
 * wait. Nothing here ever happens by itself.
 */
function MissingAlert({ s, run, disabled }: View) {
  const missing = s.waitingFor.filter((id) => !isOnline(s, id));
  if (!missing.length || s.paused) return null;
  return (
    <section className="gb-missing" role="alert" data-testid="missing">
      {missing.map((id) => {
        const name = nameOf(s, id);
        const team = s.teams.find((t) => t.members.includes(id))!;
        const mates = team.members.filter((m) => m !== id && isOnline(s, m)).map((m) => nameOf(s, m));
        const die = s.opening?.teams.flatMap((t) => t.dice).filter((d) => d.playerId === id && d.face !== null).length ?? 0;
        return (
          <div key={id}>
            <p>
              <b>{name}'s phone is disconnected.</b>{' '}
              {s.phase !== 'choice'
                ? 'The game will wait. Ask them to wake it, or roll for them.'
                : s.choice!.cover
                  ? `${joinNames(mates) || 'A teammate'} can answer for them now.`
                  : mates.length
                    ? `The star decision will wait for ${name}. You can also let a teammate answer.`
                    : `The star decision will wait for ${name}. No teammate is connected to answer.`}
            </p>
            {s.phase === 'opening' && (
              <button className="btn" disabled={disabled} onClick={() => run({ type: 'openingRollFor', playerId: id, die: die + 1 })} data-testid={`roll-for-${name}`}>
                Roll for {name}
              </button>
            )}
            {s.phase === 'awaitRoll' && (
              <button className="btn" disabled={disabled} onClick={() => run({ type: 'rollFor', turnId: s.turn!.turnId })} data-testid={`roll-for-${name}`}>
                Roll for {name}
              </button>
            )}
            {s.phase === 'choice' && !s.choice!.cover && mates.length > 0 && (
              <button className="btn" disabled={disabled} onClick={() => run({ type: 'letTeammateAnswer', turnId: s.turn!.turnId })} data-testid="let-teammate">
                Let {mates.join(' or ')} answer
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
    ? `Round ${s.round}, ${nameOf(s, s.turn.activePlayerId)}'s turn${s.choice ? ', deciding on the star' : ''}`
    : { draw: `Team draw, ${s.draw?.spins} of ${s.players.length} placed`, intro: 'Introduction', opening: 'Opening rolls', order: 'Turn order' }[s.phase as string] ?? `End of round ${s.round}`;
  return (
    <div className="gb-overlay" data-testid="paused">
      <div className="gb-card">
        <h2>{recovered ? 'The game server restarted' : 'Paused'}</h2>
        {recovered && <p>Everything was saved. Nothing continues until you say so.</p>}
        <p>
          <b>{where}.</b>
        </p>
        <p data-testid="reconnected">
          {missing.length ? `Still disconnected: ${joinNames(missing.map((p) => p.name))}. You can continue without them.` : 'Every phone is connected.'}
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
