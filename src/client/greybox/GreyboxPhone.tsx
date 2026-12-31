import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';
import { MATCH_RULES, pawnLetter, type MatchPlayerCommand, type MatchPrivateState, type MatchPublicState, type Quality } from '../../shared/match';
import { kindNow, KINDS, START, type BoardState, type SpaceId } from '../../shared/board';
import type { TurnEvent } from '../../shared/turnEvents';
import type { CommandResult } from '../../shared/types';
import { engine, PhoneMuteToggle, sfx } from '../audio';
import { EndedScreen, StatusPill } from '../common';
import type { ConnStatus } from '../connection';
import { useCountdown } from '../countdown';
import { ordinal, safeGet, safeSet, tokenKey } from '../PhoneApp';
import { useSpinReveal } from '../wheel/useSpinReveal';
import './greybox.css';
import { Decision, PhoneBoard } from './board/PhoneBoard';
import { isBetEvent, PhoneBetEvent, PhoneBetting } from './Betting';
import { ownPart, PhoneAuction } from './Boss';
import { shownItems, shownPrices, shownTotals, usePlayback, type Playback } from './board/playback';
import { RunningEvents } from './Fortunes';
import { introCards, isOnline, joinNames, matchError, nameOf, OpeningDie, TeamMark, useMatchConnection } from './parts';
import { PhoneMinigame } from './Minigame';
import { SeatPicker } from './Playtest';
import { MotionCheck, QUALITY_TEXT, useProbe } from './PhoneCheck';
import { Bags, ForMate, Sending, Shops, UsableItems, UseItem } from './PhoneItems';
import { StopReel, useMatchClock } from './Wheels';
import { coinsText, decisionWords, detailText, leftText, liveText, pawnName, rollText, signless, threatText } from './words';

export function GreyboxPhone({ room }: { room: string }) {
  const tokenRef = useRef<string | null>(safeGet(tokenKey(room)));
  const { snapshot, status, authError, send, emitJoin, reconnect, getSocket } = useMatchConnection(() => ({
    role: 'player',
    room,
    token: tokenRef.current ?? undefined,
  }));
  const quality = useProbe(getSocket);
  const [seat, setSeat] = useState<number | null>(null);

  // The host removed this seat while the phone was away: forget it, so the person can join again.
  useEffect(() => {
    if (authError === 'unknown_seat') {
      tokenRef.current = null;
      safeSet(tokenKey(room), null);
      reconnect();
    }
  }, [authError, room, reconnect]);

  if (status === 'ended') return <EndedScreen title="This room has closed">Scan the new code on the TV to join again.</EndedScreen>;
  if (status === 'replaced')
    return (
      <EndedScreen title="Open in another tab">
        Your seat is now controlled from a newer tab.{' '}
        <button className="btn" onClick={() => window.location.reload()}>
          Use this one
        </button>
      </EndedScreen>
    );
  if (status === 'removed')
    return (
      <EndedScreen title="You were removed">
        The host removed you from the lobby.{' '}
        <button className="btn" onClick={() => window.location.reload()}>
          Join again
        </button>
      </EndedScreen>
    );
  if (!snapshot) return <div className="loading">Connecting…</div>;

  const s = snapshot.public;
  if (snapshot.kind !== 'player') {
    if (s.phase === 'draw') return <EndedScreen title="Teams are being drawn">Ask the host to undo the draw if you want to play. This page will update.</EndedScreen>;
    if (s.phase !== 'lobby') return <EndedScreen title={s.playtest ? 'The game has started' : 'Match in progress'}>Already playing? Open the page in the same browser you joined with.</EndedScreen>;
    const { playtest } = s;
    if (playtest && s.players.length >= playtest.players - playtest.bots) return <EndedScreen title="Every seat is taken">The other seats are for computer players. The host can remove somebody on the TV. This page will update.</EndedScreen>;
    // The first free one, until this person picks another. Someone else may take it in the meantime.
    const chosen = playtest && (seat !== null && playtest.seats[seat - 1] === null ? seat : playtest.seats.indexOf(null) + 1);
    return (
      <NameForm
        title={playtest?.title && playtest.mode !== 'board' ? playtest.title : 'Join the game'}
        button="Join"
        max={MATCH_RULES.maxNameLength}
        disabled={status !== 'connected'}
        onSave={async (name) => {
          const res = await emitJoin(name, chosen ?? undefined);
          if (!res.ok || !res.token) return matchError(res.error ?? 'unknown');
          tokenRef.current = res.token;
          safeSet(tokenKey(room), res.token);
          return null;
        }}
      >
        {playtest && <SeatPicker s={s} seat={chosen} disabled={status !== 'connected'} onPick={setSeat} />}
      </NameForm>
    );
  }
  return <Player s={s} me={snapshot.me} status={status} quality={quality} send={send} getSocket={getSocket} />;
}

/** The join page, and the same form for changing a name later. */
function NameForm({
  title,
  button,
  max,
  disabled,
  initial = '',
  onSave,
  children,
}: {
  title: string;
  button: string;
  max: number;
  disabled: boolean;
  initial?: string;
  onSave: (name: string) => Promise<string | null>;
  children?: ReactNode;
}) {
  const [name, setName] = useState(initial);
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
        setError(await onSave(name));
        setBusy(false);
      }}
    >
      <h1>{title}</h1>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Name" maxLength={max} autoComplete="off" data-testid="name-input" />
      {children}
      <button className="btn primary wide" disabled={busy || disabled || !name.trim()} data-testid="name-save">
        {button}
      </button>
      {error && (
        <p className="error" data-testid="name-error">
          {error}
        </p>
      )}
    </form>
  );
}

function Rename({ label, current, onSave, disabled, testId }: { label: string; current: string; onSave: (name: string) => Promise<string | null>; disabled: boolean; testId: string }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="btn small" disabled={disabled} onClick={() => setOpen(true)} data-testid={testId}>
        {label}
      </button>
    );
  return (
    <div className="gb-rename">
      <NameForm
        title={label}
        button="Save"
        max={MATCH_RULES.maxNameLength}
        disabled={disabled}
        initial={current}
        onSave={async (name) => {
          const error = await onSave(name);
          if (!error) setOpen(false);
          return error;
        }}
      />
      <button className="btn small" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}

function Player({
  s,
  me,
  status,
  quality,
  send,
  getSocket,
}: {
  s: MatchPublicState;
  me: MatchPrivateState;
  status: ConnStatus;
  quality: Quality | null;
  send: (c: MatchPlayerCommand) => Promise<CommandResult>;
  getSocket: () => Socket | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const online = status === 'connected';
  const disabled = busy || !online;
  const can = (action: MatchPlayerCommand['type']) => me.actions.includes(action);
  const { spin, landed } = useSpinReveal(s.draw?.last ? { ...s.draw.last, teamId: String(s.draw.last.team) } : null);
  const hidden = s.phase === 'draw' && spin && !landed ? spin.playerId : null;
  const team = me.team === null || hidden === me.playerId ? null : s.teams[me.team];
  const mates = team ? team.members.filter((id) => id !== me.playerId && id !== hidden).map((id) => nameOf(s, id)) : [];
  const { turn } = s;
  const secs = useCountdown(s.endsAt, s.serverNow, s.pausedAt);
  // The TV is still showing the move, so its next question would come too soon. The match decides when that is
  // over, the same for every phone, and takes no action before then.
  const play = usePlayback(s, { frames: false });
  const { busy: moving, done } = play;
  const clock = useMatchClock(s, getSocket);
  const totals = team && shownTotals(play, me.team!);
  const inTurn = s.phase === 'awaitRoll' || s.phase === 'choice' || s.phase === 'betting' || s.phase === 'auction' || s.phase === 'handoff';

  // The item this player is looking at before using it. It closes by itself once it can't be used.
  const [using, setUsing] = useState<number | null>(null);
  const open = me.usable.some((u) => u.uid === using) ? using : null;

  // Sound and vibration the moment this phone is needed.
  const needed = can('minigameReady') ? `game${s.minigame!.round}/${s.minigame!.attempt}` : can('roll') ? `roll${turn!.turnId}${turn!.again ? '/extra' : ''}` : can('openingRoll') ? `open${me.openingDie}` : can('stopReel') ? me.choice!.id : can('bid') ? me.auction!.id : can('answer') ? me.choice!.id.split('/').slice(0, 3).join('/') : can('bet') || can('cancelBet') ? me.bet!.id : null;
  const alerted = useRef(needed);
  useEffect(() => {
    if (needed && needed !== alerted.current) {
      sfx.yourTurn();
      navigator.vibrate?.(150);
    }
    alerted.current = needed;
  }, [needed]);
  useEffect(() => setError(null), [s.phase, turn?.turnId]);

  const save = async (command: MatchPlayerCommand): Promise<string | null> => {
    const res = await send(command);
    return res.ok ? null : matchError(res.error);
  };
  const act = async (command: MatchPlayerCommand) => {
    engine.unlock();
    sfx.buttonTap();
    setBusy(true);
    const problem = await save(command);
    setError(problem);
    setBusy(false);
    return !problem;
  };
  const big = (label: string, command: MatchPlayerCommand, testId: string, primary = true) => (
    <button className={`btn huge${primary ? ' primary' : ''}`} disabled={disabled} onClick={() => act(command)} data-testid={testId}>
      {label}
    </button>
  );

  // It stays in one place from getting ready to the result, so that its screen loads only once.
  const realGame = s.phase === 'contest' || (s.phase === 'scheduledGame' && !!s.game && !s.game.simulated);
  const body = (): ReactNode => {
    if (me.sending && me.choice?.kind !== 'transfer') return <Sending s={s} me={me} disabled={disabled} act={act} />;
    if (me.choice?.kind === 'transfer') {
      const { choice } = me;
      // The sender may be the one helping a missing teammate. Saying no also takes the item back.
      return <Decision key={choice.id} s={s} me={me} choice={choice} disabled={disabled} onAnswer={(option) => act({ type: 'answer', choiceId: choice.id, option })} />;
    }
    if (open !== null && !moving) return <UseItem key={open} s={s} me={me} uid={open} disabled={disabled} act={act} onBack={() => setUsing(null)} />;
    if (moving && inTurn) {
      const mine = turn!.activePlayerId === me.playerId;
      const who = mine ? 'You' : nameOf(s, turn!.activePlayerId);
      const roll = lastRoll(done);
      const { event } = play;
      if (event && isBetEvent(event)) return <PhoneBetEvent s={s} me={me} event={event} />;
      const quiet = !event || ['roll', 'step', 'back', 'land', 'route', 'preview'].includes(event.type);
      return <Waiting s={s} me={me} more={event && !quiet ? [ownPart(s, me, event), detailText(s, event, play.progress)] : []} text={!quiet ? `${liveText(s, event, play.progress)}.`.replace(/([!?…])\.$/, '$1') : roll ? `${who} rolled ${rollText(roll)}.` : mine ? 'Rolling…' : `${who} is playing.`} />;
    }
    switch (s.phase) {
      case 'lobby':
        if (s.playtest)
          return (
            <>
              <p className="big">You're in!</p>
              <p className="muted">Press Start on the laptop once everyone is here.</p>
              <SeatPicker s={s} mine={me.playerId} seat={s.playtest.seats.indexOf(me.playerId) + 1} disabled={disabled} onPick={(seat) => void act({ type: 'takeSeat', seat })} />
              <Rename label="Change my name" current={me.name} disabled={disabled} onSave={(name) => save({ type: 'rename', name })} testId="rename" />
            </>
          );
        return (
          <>
            <p className="big">You're in!</p>
            <p className="muted">The host will spin the wheel to make teams.</p>
            <Rename label="Change my name" current={me.name} disabled={disabled} onSave={(name) => save({ type: 'rename', name })} testId="rename" />
            <MotionCheck getSocket={getSocket} />
          </>
        );
      case 'draw':
        return (
          <>
            <p className="big" data-testid="my-team">
              {team ? `You're on ${team.name}!` : hidden ? 'The wheel is spinning…' : 'Watch the wheel on the TV'}
            </p>
            {team && (
              <>
                <p className="muted">{mates.length ? `With ${joinNames(mates)}.` : team.size > 1 ? 'Your teammate is still on the wheel.' : 'You play solo and control both pawns.'}</p>
                {can('renameTeam') && <Rename label="Rename our team" current={team.name} disabled={disabled} onSave={(name) => save({ type: 'renameTeam', drawId: s.drawId, name })} testId="rename-team" />}
              </>
            )}
          </>
        );
      case 'intro':
        return (
          <>
            {can('ready') ? big("I'm ready", { type: 'ready' }, 'ready') : <p className="big">Ready! Waiting for the others…</p>}
            <HowToPlay s={s} />
          </>
        );
      case 'opening': {
        const mine = s.opening!.teams[me.team!].dice.filter((d) => d.playerId === me.playerId);
        return (
          <>
            {can('openingRoll') ? (
              <>
                <p className="big">Roll for turn order</p>
                {big(mine.length > 1 ? `Roll ${me.openingDie} of ${mine.length}` : 'Roll', { type: 'openingRoll', die: me.openingDie! }, 'opening-roll')}
              </>
            ) : (
              !me.openingDie && <p className="big">Done! Waiting for the others…</p>
            )}
            <p className="gb-dice" data-testid="my-dice">
              {mine.map((d, i) => (
                <OpeningDie key={i} face={d.face} bonus={!d.scoring} label={mine.length > 1 ? `Roll ${i + 1}` : 'Your roll'} />
              ))}
            </p>
            {mine.some((d) => !d.scoring) && <p className="muted">Your die only sets your place inside the team. The other two count for the team total.</p>}
          </>
        );
      }
      case 'order':
        return (
          <>
            <p className="big" data-testid="my-order">
              {team!.name} goes {ordinal(s.order.indexOf(me.team!) + 1)} each round
            </p>
            <p className="muted">
              {team!.controllers.length > 1
                ? `You take your team's ${ordinal(team!.controllers.indexOf(me.playerId) + 1)} turn. After that you keep rotating.`
                : 'You take every turn for your team.'}
            </p>
          </>
        );
      case 'awaitRoll':
        if (can('roll'))
          return (
            <div data-testid="your-turn">
              <p className="your-turn-title">{turn!.again ? 'Roll again!' : 'Your turn!'}</p>
              <p className="muted" data-testid="roll-note">
                {turn!.again && 'The Lucky wheel gives you one more roll. It is a plain one: no item can change it. '}Move pawn {pawnLetter(turn!.pawn)}, now on {spaceName(s.teams[turn!.team].pawns.find((p) => p.id === turn!.pawn)!.space, s.board!)}.
              </p>
              {big('Roll', { type: 'roll', turnId: turn!.turnId, extra: turn!.again }, 'roll')}
              <UsableItems me={me} disabled={disabled} onPick={setUsing} />
            </div>
          );
        return <Waiting s={s} me={me} text={turn!.activePlayerId === me.playerId ? 'Your turn is waiting.' : `${nameOf(s, turn!.activePlayerId)} is about to roll.`} />;
      case 'choice': {
        const { choice } = me;
        if (!choice) {
          const now = s.choice!;
          if (now.kind === 'defend') return <Waiting s={s} me={me} text={threatText(s, now.threat)} />;
          return <Waiting s={s} me={me} text={`${nameOf(s, now.playerId)} is ${decisionWords(now).doing}${now.kind === 'route' && now.detour !== null ? ` for ${pawnName(s, now.pawn)}` : ''}.`} />;
        }
        if (choice.kind === 'walk')
          return (
            <div data-testid="walk-choice">
              <ForMate s={s} me={me} choice={choice} />
              <p className="big">You rolled {rollText(lastRoll(turn!.events)!)}</p>
              {big(`Walk ${turn!.stepsLeft} ${turn!.stepsLeft === 1 ? 'step' : 'steps'}`, { type: 'answer', choiceId: choice.id, option: 'walk' }, 'walk')}
              {me.usable.length ? <UsableItems me={me} disabled={disabled} onPick={setUsing} /> : <p className="muted">Your other pawn carries an item that would work now. It can be passed over first, even into a full bag if one item is thrown out.</p>}
            </div>
          );
        if (choice.kind === 'reel') return <StopReel key={choice.id} s={s} me={me} choice={choice} disabled={disabled} clock={clock} onStop={(at) => act({ type: 'stopReel', reelId: choice.id, at })} />;
        return <Decision key={choice.id} s={s} me={me} choice={choice} disabled={disabled} onAnswer={(option) => act({ type: 'answer', choiceId: choice.id, option })} />;
      }
      case 'auction':
        return <PhoneAuction s={s} me={me} secs={s.paused ? null : secs} disabled={disabled} act={act} />;
      case 'betting':
        if (s.betting!.bets) return <PhoneBetEvent s={s} me={me} event={{ type: 'bets', contest: s.betting!.contest, bets: s.betting!.bets }} />;
        return <PhoneBetting s={s} me={me} secs={s.paused ? null : secs} disabled={disabled} act={act} />;
      case 'handoff':
        if (can('endTurn'))
          return (
            <>
              <p className="big">Your move is done</p>
              <p className="muted">Pawn {pawnLetter(turn!.pawn)} is now on {spaceName(s.teams[turn!.team].pawns.find((p) => p.id === turn!.pawn)!.space, s.board!)}.</p>
              {big(`End turn${secs !== null ? ` (${Math.min(secs, MATCH_RULES.handoffMs / 1000)})` : ''}`, { type: 'endTurn', turnId: turn!.turnId }, 'end-turn')}
            </>
          );
        return <Waiting s={s} me={me} text={`${nameOf(s, turn!.activePlayerId)} is done.`} />;
      case 'contest':
        return null;
      case 'scheduledGame':
        if (realGame) return null;
        return <Waiting s={s} me={me} text={gameText(s, me)} />;
      case 'finished': {
        const place = 1 + s.teams.filter((x) => x.stars > team!.stars || (x.stars === team!.stars && x.coins > team!.coins)).length;
        return (
          <p className="big" data-testid="my-place">
            {place === 1 ? 'Your team finished 1st!' : `Your team finished ${ordinal(place)}.`}
          </p>
        );
      }
    }
  };

  return (
    <div className="phone gb-phone" style={{ ['--team' as string]: team?.color ?? '#666' }} data-testid="phone" data-phase={s.phase}>
      <header className="phone-head">
        <div>
          <div className="me-name" data-testid="me-name">
            {me.name}
          </div>
          <div className="gb-my-team">
            {team ? (
              <>
                <TeamMark team={team} /> {team.name}
                {mates.length > 0 && ` with ${joinNames(mates)}`}
              </>
            ) : (
              'No team yet'
            )}
          </div>
        </div>
        <PhoneMuteToggle />
        {online && quality && quality !== 'good' ? (
          <span className={`gb-quality ${quality}`} data-testid="conn-status">
            {QUALITY_TEXT[quality]} connection
          </span>
        ) : (
          <StatusPill status={status} />
        )}
      </header>
      {team && s.round > 0 && !(realGame && s.phase === 'contest') && (
        <div className="phone-stats" data-testid="my-stats">
          <span>
            ★ {totals!.stars} · {signless(totals!.coins)} coins
          </span>
          <span>
            Round {s.round}{s.playtest?.mode !== 'direct' && `/${s.totalRounds}`}
          </span>
        </div>
      )}
      {!online && <div className="banner">Reconnecting… your seat is safe.</div>}
      {online && s.paused && (
        <div className="banner" data-testid="paused">
          {s.pauseReason === 'hostDisconnected' ? 'Waiting for the TV to reconnect…' : s.pauseReason === 'recovered' ? 'The game was restored. Waiting for the host to continue.' : s.pauseReason === 'saveFailed' ? 'The game couldn’t be saved for a moment. Waiting for the host to continue.' : 'Paused by the host'}
        </div>
      )}
      <main className="phone-body center">
        {realGame && <PhoneMinigame s={s} me={me} online={online} disabled={disabled} clock={clock} getSocket={getSocket} act={act} />}
        {body()}
      </main>
      {error && (
        <p className="error" data-testid="error">
          {error}
        </p>
      )}
      {s.round > 0 && s.phase !== 'finished' && s.phase !== 'contest' && s.playtest?.mode !== 'direct' && (
        <>
          <PhoneBoard s={s} me={me} scene={play.scene} getSocket={getSocket} />
          <Bags s={s} me={me} play={play} disabled={disabled} act={act} />
          <MyTeam s={s} me={me} play={play} />
          <Shops s={s} />
          <details className="gb-card">
            <summary>How to play</summary>
            <HowToPlay s={s} />
          </details>
        </>
      )}
    </div>
  );
}

const lastRoll = (events: TurnEvent[]) => events.flatMap((e) => (e.type === 'roll' ? [e] : [])).at(-1);

/** Where a pawn is, in words that match the board's legend. */
const spaceName = (space: SpaceId, board: BoardState) => {
  const { name } = KINDS[kindNow(board, space)];
  return space === START ? 'Start' : `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name} space`;
};

/** Only for a made-up result. A real one has its own screen. */
function gameText(s: MatchPublicState, me: MatchPrivateState): string {
  const game = s.game!;
  const won = game.teams.includes(me.team!);
  return won ? `Your team won ${game.coins} coins! (Simulated game)` : `${joinNames(game.teams.map((t) => s.teams[t].name))} won the simulated game.`;
}

function Waiting({ s, me, text, more = [] }: { s: MatchPublicState; me: MatchPrivateState; text: string; more?: (string | null)[] }) {
  const next = s.nextPlayerId === me.playerId;
  return (
    <>
      {next && (
        <p className="gb-up-next" data-testid="up-next">
          You're next!
        </p>
      )}
      <p className="big" data-testid="waiting">
        {text}
      </p>
      {more.map((line) => line && <p key={line}>{line}</p>)}
      <p className="muted">Watch the TV.</p>
    </>
  );
}

/** Which pawns this player decides for now, where they are, and when each team moves. */
function MyTeam({ s, me, play }: { s: MatchPublicState; me: MatchPrivateState; play: Playback }) {
  const { scene } = play;
  const team = s.teams[me.team!];
  const prices = shownPrices(s, play, me.team!);
  return (
    <section className="gb-card" data-testid="team-info">
      <ul className="gb-pawns">
        {team.pawns.map((p) => (
          <li key={p.id} data-testid={`my-pawn-${pawnLetter(p.id)}`}>
            <TeamMark team={team} pawn={p.id} /> {spaceName(scene.pawns[p.id], scene.board)}
            {me.pawns.includes(p.id) && <b className="gb-yours">Yours</b>}
          </li>
        ))}
      </ul>
      <p>
        ★ The star costs {scene.star.price} coins{scene.star.next ? '. The next one is showing.' : '.'}
        {scene.surge && ` Price Surge: ${leftText(s, scene.surge.until)}, or until a sale. Then ${s.star!.ordinary} again.`}
      </p>
      {scene.bounty && (
        <p data-testid="phone-bounty">
          Bounty on {joinNames(scene.bounty.marked.map((t) => s.teams[t].name))}: {leftText(s, scene.bounty.until)}.
        </p>
      )}
      {team.missesShop && <p>Your team has to miss its next shop.</p>}
      {prices !== 0 && (
        <p data-testid="phone-prices">
          Everything costs your team {coinsText(Math.abs(prices))} {prices < 0 ? 'less' : 'more'} at its next shop{team.missesShop ? ' after that' : ''}.
        </p>
      )}
      <RunningEvents s={s} effects={scene.board.effects} explain />
      <ol className="gb-mini-order">
        {s.order.map((t) => {
          const { coins, stars } = shownTotals(play, t);
          return (
            <li key={t} className={s.turn?.team === t ? 'active' : ''}>
              <TeamMark team={s.teams[t]} /> {s.teams[t].name} <span>★ {stars} · {signless(coins)} coins</span>
              <small>
                {s.teams[t].pawns.map((p) => `Pawn ${pawnLetter(p.id)}: ${shownItems(s, play, p.id)} ${shownItems(s, play, p.id) === 1 ? 'item' : 'items'}`).join(' · ')}
              </small>
              {s.teams[t].controllers.some((id) => !isOnline(s, id)) && <span className="dot off" title="A phone is disconnected" />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function HowToPlay({ s }: { s: MatchPublicState }) {
  return (
    <ul className="gb-how">
      {introCards(s).map((c) => (
        <li key={c.title}>
          <b>{c.title}.</b> {c.text}
        </li>
      ))}
    </ul>
  );
}
