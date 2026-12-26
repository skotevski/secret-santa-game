import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Socket } from 'socket.io-client';
import type { PlayerCommand, PlayerPrivateState, PublicState } from '../shared/types';
import { engine, PhoneMuteToggle, sfx, usePhoneCoinSound, usePhoneTurnAlert } from './audio';
import { useServerClock } from './clock';
import { EndedScreen, Standings, StatusPill } from './common';
import { errorText, useGameConnection } from './connection';
import { useCountdown } from './countdown';
import { useHeldWhile } from './hold';
import { CLIENT_MINIGAMES } from './minigames';
import { useSpinReveal } from './wheel/useSpinReveal';
import { BoardTab } from './phone/BoardTab';
import { ItemsTab } from './phone/ItemsTab';
import { PhoneTabs, type PhoneTab } from './phone/PhoneTabs';

export const tokenKey = (room: string) => `seat:${room}`;

/** 1 -> "1st", 2 -> "2nd", 3 -> "3rd", 4 -> "4th", 11-13 -> "11th"/"12th"/"13th", … */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function safeSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: seat just won't survive a refresh */
  }
}

export function PhoneApp({ room }: { room: string }) {
  const tokenRef = useRef<string | null>(safeGet(tokenKey(room)));
  const { snapshot, status, authError, send, emitJoin, reconnect, getSocket } = useGameConnection(() => ({
    role: 'player',
    room,
    token: tokenRef.current ?? undefined,
  }));
  const serverNow = useServerClock(getSocket);

  // The server no longer knows this seat (e.g. host removed us in the lobby): forget it and come back as a guest.
  useEffect(() => {
    if (authError === 'unknown_seat') {
      tokenRef.current = null;
      safeSet(tokenKey(room), null);
      reconnect();
    }
  }, [authError, room, reconnect]);

  if (status === 'ended')
    return (
      <EndedScreen title="Session ended">
        This game room is no longer running. Scan the new QR code on the shared screen to join again.
      </EndedScreen>
    );
  if (status === 'replaced')
    return (
      <EndedScreen title="Opened on another tab">
        Your seat is now controlled from a newer tab or window. <button className="btn" onClick={() => window.location.reload()}>Take it back</button>
      </EndedScreen>
    );
  if (status === 'removed')
    return <EndedScreen title="Removed">You were removed from the game.</EndedScreen>;
  if (!snapshot) return <div className="loading">Connecting…</div>;

  if (snapshot.kind === 'guest' || snapshot.kind === 'host') {
    if (snapshot.public.phase !== 'lobby')
      return <EndedScreen title="Match in progress">New players can't join once the match has started.</EndedScreen>;
    return (
      <JoinForm
        offline={status !== 'connected'}
        onJoin={async (name) => {
          const res = await emitJoin(name);
          if (res.ok && res.token) {
            tokenRef.current = res.token;
            safeSet(tokenKey(room), res.token);
            return null;
          }
          return errorText(res.error ?? 'unknown');
        }}
      />
    );
  }

  return (
    <PlayerView
      s={snapshot.public}
      me={snapshot.me}
      online={status === 'connected'}
      status={status}
      send={send}
      serverNow={serverNow}
      getSocket={getSocket}
    />
  );
}

/** Shown to the mover while the TV is still playing their dice, hops and coins (review M4). */
function WatchTv() {
  return (
    <div className="center" data-testid="watch-tv">
      <p className="watch-tv">Rolling… watch the TV!</p>
    </div>
  );
}

function JoinForm({ onJoin, offline }: { onJoin: (name: string) => Promise<string | null>; offline: boolean }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="phone join"
      onSubmit={async (e) => {
        e.preventDefault();
        engine.unlock();
        sfx.buttonTap();
        setBusy(true);
        setError(await onJoin(name));
        setBusy(false);
      }}
    >
      <h1>Join the game</h1>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
        maxLength={16}
        autoFocus
        data-testid="name-input"
      />
      <button className="btn primary wide" disabled={busy || offline || !name.trim()} data-testid="join-button">
        Join
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function PlayerView({
  s,
  me,
  online,
  status,
  send,
  serverNow,
  getSocket,
}: {
  s: PublicState;
  me: PlayerPrivateState;
  online: boolean;
  status: Parameters<typeof StatusPill>[0]['status'];
  send: (c: PlayerCommand) => Promise<{ ok: boolean; error?: string }>;
  serverNow: () => number;
  getSocket: () => Socket | null | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<PhoneTab>('play');
  const { spin, landed } = useSpinReveal(s.lastSpin);
  const can = (a: string) => me.actions.includes(a as never);
  // An action is waiting on Play (roll, end turn, star decision, minigame ready/input) regardless of
  // which tab is open right now — shown as a badge so nobody misses their turn by browsing Board/Items.
  const actionWaiting = me.actions.length > 0;
  // Switch back to Play the moment it's this phone's turn, or a minigame starts, so nobody's stuck
  // looking at the board or the items menu while their action is waiting.
  useEffect(() => {
    if (s.turn?.activePlayerId === me.playerId) setTab('play');
  }, [s.turn?.activePlayerId, me.playerId]);
  useEffect(() => {
    if (s.phase === 'minigameInstructions' || s.phase === 'minigameSubmissions') setTab('play');
  }, [s.phase, s.minigame?.instanceId]);
  // Only meaningful while it's this phone's turn to act; null the rest of the time so the label stays plain.
  const rollSecs = useCountdown(can('roll') || can('passStar') ? (s.turn?.rollDeadline ?? null) : null, s.serverNow, s.pausedAt);
  const endTurnSecs = useCountdown(can('endTurn') ? (s.turn?.turnEndDeadline ?? null) : null, s.serverNow, s.pausedAt);
  // A real-time minigame's own clock stops where it was while paused (review H4).
  const clock = s.pausedAt !== null ? () => s.pausedAt! : serverNow;
  // The TV is still showing the move (dice, hops, coins): don't give the result away yet (review P3/M4).
  const moving = (s.phase === 'starDecision' || s.phase === 'turnEnd') && s.turn?.holdUntil != null;
  const myMove = moving && s.turn?.activePlayerId === me.playerId;
  // Keep a fresh wheel result hidden until the shared screen's wheel stops on it.
  const hidden = (id: string) => !!spin && !landed && spin.playerId === id;
  const myTeamId = hidden(me.playerId) ? null : me.teamId;
  const team = s.phase === 'lobby' ? undefined : s.teams.find((t) => t.id === myTeamId);
  const lobbyTeam = s.lobbyTeams.find((t) => t.id === myTeamId);
  const teamColor = (team ?? lobbyTeam)?.color ?? '#666';
  const mate = s.players.find((p) => myTeamId && p.teamId === myTeamId && p.id !== me.playerId && !hidden(p.id));
  const disabled = busy || !online;

  const act = async (command: PlayerCommand) => {
    // Roll counts as the first gesture for phones that skipped Join (e.g. already seated on reconnect).
    engine.unlock();
    sfx.buttonTap();
    setBusy(true);
    const res = await send(command);
    setBusy(false);
    setError(res.ok ? null : errorText(res.error ?? 'unknown'));
  };
  usePhoneTurnAlert(s, me.playerId);
  // The stats bar keeps the pre-move score and space until the TV has shown the move (review M4).
  const shownStats = useHeldWhile(team ? { stars: team.stars, coins: team.coins } : undefined, moving);
  usePhoneCoinSound(shownStats?.coins);

  // Clear stale errors when the game moves on.
  useEffect(() => setError(null), [s.phase, s.turn?.turnId]);

  const activeName = s.players.find((p) => p.id === s.turn?.activePlayerId)?.name;
  const myPos = s.players.find((p) => p.id === me.playerId)?.position;
  const shownPos = useHeldWhile(myPos, moving);
  const activePos = s.players.find((p) => p.id === s.turn?.activePlayerId)?.position;
  // The mover just landed on a red coin-loss space: shown to them and their teammate alike during turnEnd.
  const lostOnLanding = s.phase === 'turnEnd' && !moving && activePos !== undefined && s.rules.loseSpaces.includes(activePos);

  let body: ReactElement;
  switch (s.phase) {
    case 'lobby':
      body = (
        <div className="center">
          <p className="big">You're in!</p>
          <p className="muted" data-testid="lobby-team">
            {lobbyTeam
              ? `You're on Team ${lobbyTeam.name}${mate ? ` with ${mate.name}` : ''}!`
              : spin && !landed
                ? 'The wheel is spinning…'
                : 'Waiting for the team wheel…'}
          </p>
        </div>
      );
      break;
    case 'turnOrder': {
      const reveal = s.turnOrderReveal;
      const myRoll = reveal?.rolls[me.playerId];
      if (reveal?.order) {
        const place = reveal.order.indexOf(me.playerId) + 1;
        body = (
          <div className="center">
            <p className="big">Turn order is set!</p>
            <p className="muted" data-testid="turn-order-place">
              You go {ordinal(place)}.
            </p>
          </div>
        );
      } else if (can('rollOrder')) {
        body = (
          <div className="center">
            <p className="big">Roll for turn order!</p>
            <button className="btn primary huge" disabled={disabled} onClick={() => act({ type: 'rollOrder' })} data-testid="roll-order">
              Roll
            </button>
          </div>
        );
      } else if (myRoll !== undefined) {
        body = (
          <div className="center">
            <p className="big" data-testid="turn-order-my-roll">
              You rolled {myRoll}!
            </p>
            <p className="muted">Waiting for everyone else to roll…</p>
          </div>
        );
      } else {
        body = <p className="center muted">Waiting for turn order…</p>;
      }
      break;
    }
    case 'awaitRoll':
      body = can('roll') ? (
        <div className="center" data-testid="your-turn">
          {/* Keyed by turn so the flash plays once when the turn starts (review M3). */}
          <div key={s.turn!.turnId} className="turn-flash" data-testid="turn-flash" aria-hidden="true">
            YOUR TURN!
          </div>
          <p className="your-turn-title">Your turn!</p>
          <p className="muted">Roll the dice, then watch the TV.</p>
          <div className="roll-dock">
            <button className="btn primary huge" disabled={disabled} onClick={() => act({ type: 'roll', turnId: s.turn!.turnId })} data-testid="roll">
              {rollSecs !== null ? `Roll (${rollSecs})` : 'Roll'}
            </button>
          </div>
        </div>
      ) : (
        <p className="center muted">Waiting for {activeName} to roll…</p>
      );
      break;
    case 'starDecision':
      body = myMove ? (
        <WatchTv />
      ) : moving ? (
        <p className="center muted">Watch the TV: {activeName} is moving…</p>
      ) : can('buyStar') ? (
        <div className="center">
          <p className="big">Buy a ★ for {s.rules.starCost} coins?</p>
          <p className="muted">You rolled {s.turn!.lastRoll}.</p>
          <p className="muted">
            Team {team?.name}: {team?.coins} coins
            {team && team.coins >= s.rules.starCost && ` → ${team.coins - s.rules.starCost} after buying`}
          </p>
          <div className="row">
            <button className="btn primary huge" disabled={disabled} onClick={() => act({ type: 'buyStar', turnId: s.turn!.turnId })} data-testid="buy-star">
              Buy ★ for {s.rules.starCost}
            </button>
            <button className="btn huge" disabled={disabled} onClick={() => act({ type: 'passStar', turnId: s.turn!.turnId })} data-testid="pass-star">
              {rollSecs !== null ? `Pass (${rollSecs})` : 'Pass'}
            </button>
          </div>
        </div>
      ) : (
        <p className="center muted">{activeName} is deciding whether to buy a star…</p>
      );
      break;
    case 'turnEnd':
      body = myMove ? (
        <WatchTv />
      ) : moving ? (
        <p className="center muted">Watch the TV: {activeName} is moving…</p>
      ) : can('endTurn') ? (
        <div className="center">
          <p className="big">
            You rolled {s.turn!.lastRoll} and moved to space {myPos}.
          </p>
          {lostOnLanding && (
            <p className="muted" data-testid="lose-space-message">
              Ouch, a coin-loss space! -{s.rules.loseSpaceAmount} coins.
            </p>
          )}
          <p className="muted">Watch the board, then end your turn.</p>
          <button className="btn primary huge" disabled={disabled} onClick={() => act({ type: 'endTurn', turnId: s.turn!.turnId })} data-testid="end-turn">
            {endTurnSecs !== null ? `End turn (${endTurnSecs})` : 'End turn'}
          </button>
        </div>
      ) : (
        <div className="center">
          <p className="muted">Waiting for {activeName} to end their turn…</p>
          {lostOnLanding && (
            <p className="muted" data-testid="lose-space-message">
              {activeName} hit a coin-loss space: -{s.rules.loseSpaceAmount} coins.
            </p>
          )}
        </div>
      );
      break;
    case 'minigameInstructions':
      body = (
        <div>
          <h2>{s.minigame!.title}</h2>
          <ol>
            {s.minigame!.instructions.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
          {can('minigameReady') ? (
            <button className="btn primary wide" disabled={disabled} onClick={() => act({ type: 'minigameReady', instanceId: s.minigame!.instanceId })} data-testid="ready">
              I'm ready
            </button>
          ) : (
            <p className="muted" data-testid="waiting-start">
              Waiting for the host to start…
            </p>
          )}
        </div>
      );
      break;
    case 'minigameSubmissions': {
      const Phone = CLIENT_MINIGAMES[s.minigame!.gameId]?.Phone;
      body = Phone ? (
        <Phone
          priv={me.minigame}
          disabled={disabled}
          canSubmit={can('minigameInput')}
          submit={(input) => act({ type: 'minigameInput', instanceId: s.minigame!.instanceId, input })}
          // Fire-and-forget: a real-time game's frequent reports must never toggle the phone's busy state
          // (that would disable the tap target for the round trip and throttle taps to network speed).
          reportInput={(input) => {
            void send({ type: 'minigameInput', instanceId: s.minigame!.instanceId, input });
          }}
          realtime={s.minigame!.realtime}
          serverNow={clock}
        />
      ) : (
        <p>Unknown minigame</p>
      );
      break;
    }
    case 'minigameResults': {
      const mine = s.minigame!.results!.placements.find((pl) => pl.teamId === me.teamId);
      const won = mine?.coins ?? 0;
      body = (
        <div className="center" data-testid="minigame-result">
          <p className="big">
            {mine?.place ? `${ordinal(mine.place)} place! ` : ''}
            {won > 0 ? `Your team won ${won} coins!` : 'No coins this time.'}
          </p>
          <p className="muted">Results are on the shared screen.</p>
        </div>
      );
      break;
    }
    case 'matchEnd':
      body = (
        <div>
          <h2>Final standings</h2>
          <Standings s={s} />
        </div>
      );
      break;
  }

  return (
    <div className={`phone${s.phase !== 'lobby' ? ' with-tabs' : ''}`} style={{ ['--team' as string]: teamColor }}>
      <header className="phone-head">
        <div>
          <div className="me-name" data-testid="me-name">
            {me.name}
          </div>
          <div className="muted small">
            {(team ?? lobbyTeam) ? `Team ${(team ?? lobbyTeam)!.name}${mate ? ` with ${mate.name}` : ''}` : 'No team yet'}
          </div>
        </div>
        <PhoneMuteToggle />
        <StatusPill status={status} />
      </header>
      {team && (
        <div className="phone-stats">
          <span>
            ★ {(shownStats ?? team).stars} · {(shownStats ?? team).coins} coins{' '}
            <span className="muted">(★ costs {s.rules.starCost})</span>
            {(shownStats ?? team).coins >= s.rules.starCost && <span className="afford-badge">can buy</span>}
          </span>
          {s.phase !== 'lobby' && s.phase !== 'matchEnd' && s.phase !== 'turnOrder' && (
            <span>
              Round {s.round}/{s.totalRounds} · space {shownPos}
            </span>
          )}
        </div>
      )}
      {!online && <div className="banner">Reconnecting… actions are disabled.</div>}
      {s.paused && (
        <div className="banner" data-testid="paused">
          {s.pauseReason === 'hostDisconnected' ? 'Waiting for the shared screen to reconnect…' : 'Paused by the host'}
        </div>
      )}
      {tab === 'play' && (
        <main className="phone-body" data-testid="phase" data-phase={s.phase}>
          {body}
        </main>
      )}
      {tab === 'board' && <BoardTab s={s} me={me} getSocket={getSocket} />}
      {tab === 'items' && <ItemsTab team={team} />}
      {error && <p className="error">{error}</p>}
      {s.phase !== 'lobby' && <PhoneTabs tab={tab} onChange={setTab} playBadge={actionWaiting} />}
    </div>
  );
}
