import { Component, useEffect, useMemo, useReducer, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';
import { SCREEN_GAMES } from '../../../.generated/screen-games';
import type { Format, Outcome, PhoneProps, TvProps, WatchProps } from '../../minigame-kit/contract';
import { GREYBOX_EV, type MatchHostCommand, type MatchPlayerCommand, type MatchPrivateState, type MatchPublicGame, type MatchPublicState } from '../../shared/match';
import { MINIGAME_RULES, type MatchPublicMinigame, type MinigameTv, type MoveAnswer } from '../../shared/minigame';
import { MoveSender, type MoveStatus } from '../../shared/moves';
import { sfx } from '../audio';
import { useNowTick } from '../clock';
import { isOnline, joinNames, nameOf, TeamMark } from './parts';

/**
 * The minigame that ends a round, on the TV and on phones. Everything around a game is here: getting ready, the countdown,
 * pauses, the reveal and the result. What the game itself shows comes from its own folder.
 */

export const FORMAT_TEXT: Record<Format, string> = {
  individual: 'Everyone for themselves',
  team: 'Team against team',
  alliance: 'Two mixed sides',
  asymmetric: 'One against everyone else',
  onePerTeam: 'One player from each team',
};

const titleOf = (id: string | null) => SCREEN_GAMES.find(({ card }) => card.id === id)?.card.title;

// ---------- a game's own screens ----------

type Loaded<Props> = { Screen: ComponentType<Props>; Watch: ComponentType<WatchProps<any>> | null } | 'loading' | 'failed';

/** Loads one screen of this game. The files come from the laptop, like everything else. */
function useScreen(id: string | null, which: 'Phone'): Loaded<PhoneProps<any, any>>;
function useScreen(id: string | null, which: 'Tv'): Loaded<TvProps<any, any>>;
function useScreen(id: string | null, which: 'Phone' | 'Tv'): Loaded<any> {
  const [loaded, setLoaded] = useState<{ id: string; is: Loaded<any> } | null>(null);
  useEffect(() => {
    if (!id) return;
    let here = true;
    const say = (is: Loaded<any>) => here && setLoaded({ id, is });
    const game = SCREEN_GAMES.find(({ card }) => card.id === id);
    if (game) game[which]().then((m) => say({ Screen: m.default, Watch: m.Watch ?? null }), () => say('failed'));
    else say('failed');
    return () => void (here = false);
  }, [id, which]);
  return loaded?.id === id ? loaded!.is : 'loading';
}

/** A browser can remember that a file didn't load, so trying again takes a new page. The seat is kept. */
const Reload = ({ children }: { children: ReactNode }) => (
  <div className="gb-reload" role="alert" data-testid="game-load-failed">
    <p>{children}</p>
    <button className="btn primary" onClick={() => window.location.reload()} data-testid="game-reload">
      Try again
    </button>
  </div>
);

/** A game's screen that breaks takes nothing else down with it. */
class Safely extends Component<{ children: ReactNode; otherwise: ReactNode; onBreak?: () => void }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError() {
    return { broke: true };
  }
  componentDidCatch() {
    this.props.onBreak?.();
  }
  render() {
    return this.state.broke ? this.props.otherwise : this.props.children;
  }
}

// ---------- time ----------

/** Milliseconds since GO, as every screen sees it. */
const gameTime = ({ zeroAt, clock, game }: MatchPublicMinigame, now: number) => (zeroAt === null ? Math.max(0, clock) : Math.min(game.seconds * 1_000, Math.max(0, now - zeroAt)));

function TimeLeft({ mg, clock }: { mg: MatchPublicMinigame; clock: () => number }) {
  useNowTick(100);
  const t = gameTime(mg, clock());
  const { seconds } = mg.game;
  return (
    <div className="gb-mg-time" data-testid="game-time">
      <b>{mg.stretch === 1 && t < 1_000 ? 'GO!' : `${Math.ceil(seconds - t / 1_000)} s`}</b>
      <span className="gb-bar" aria-hidden="true">
        <span style={{ width: `${100 - t / (seconds * 10)}%` }} />
      </span>
    </div>
  );
}

function CountIn({ endsAt, clock }: { endsAt: number; clock: () => number }) {
  useNowTick(100);
  const left = Math.min(MINIGAME_RULES.countdownMs / 1_000, Math.max(1, Math.ceil((endsAt - clock()) / 1_000)));
  return (
    <p className="gb-mg-count" role="timer" data-testid="count-in">
      {left}
    </p>
  );
}

// ---------- phone ----------

/** Saved refusals of the match. Every other saved one is the game's own, whatever word it uses. */
const SAVED_TEXT: Record<string, string> = {
  too_late: 'That took too long to arrive, so it didn’t count.',
  after_end: 'Time was already up, so that didn’t count.',
  invalid_time: 'That didn’t count, because this phone’s clock was off. Try again.',
  was_away: 'That was from while you were away, so it didn’t count.',
};
const MOVE_TEXT: Record<string, string> = {
  away: 'The game had gone on without you. Do it again.',
  stopped: 'The game stopped just then. If your screen doesn’t show what you did, do it again.',
  stale: 'The game stopped just then. If your screen doesn’t show what you did, do it again.',
  not_started: 'Wait for GO. That didn’t count.',
  locked: 'The game was already over, so that didn’t count.',
  already_settled: 'The game was already over, so that didn’t count.',
};
const moveText = (status: MoveStatus) =>
  ({ none: '', sending: 'Sending…', saved: '✓ Counted', refused: status.state === 'refused' ? ((status.saved ? SAVED_TEXT : MOVE_TEXT)[status.error] ?? 'The game didn’t take that. If you still can, try again.') : '' })[status.state];

/** Says four times a second that this phone is still in somebody's hands. A page in the background says nothing. */
function useSignsOfLife(on: boolean, getSocket: () => Socket | null): void {
  useEffect(() => {
    if (!on) return;
    const say = () => {
      const socket = getSocket();
      // An old sign is worth nothing, so none is kept for later.
      if (document.visibilityState === 'visible' && socket?.connected) socket.volatile.emit(GREYBOX_EV.alive);
    };
    say();
    const id = setInterval(say, MINIGAME_RULES.aliveMs);
    document.addEventListener('visibilitychange', say);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', say);
    };
  }, [on, getSocket]);
}

function useMoves(s: MatchPublicState, me: MatchPrivateState, getSocket: () => Socket | null): MoveSender {
  const [, changed] = useReducer((n: number) => n + 1, 0);
  const [moves] = useState(() => new MoveSender((move, answer) => {
    const socket = getSocket();
    if (socket?.connected) socket.emit(GREYBOX_EV.move, move, (given: MoveAnswer) => answer(given));
  }, changed));
  useEffect(() => moves.update(s.minigame, me.minigame), [moves, s.minigame, me.minigame]);
  const running = s.minigame?.stage === 'live';
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => moves.tick(performance.now()), 100);
    return () => clearInterval(id);
  }, [moves, running]);
  return moves;
}

export interface PhoneGameProps {
  s: MatchPublicState;
  me: MatchPrivateState;
  online: boolean;
  disabled: boolean;
  clock: () => number;
  getSocket: () => Socket | null;
  act: (command: MatchPlayerCommand) => Promise<boolean>;
}

/** From getting ready to the result. It stays up for all of it, so the game loads once. */
export function PhoneMinigame({ s, me, online, disabled, clock, getSocket, act }: PhoneGameProps) {
  const mg = s.minigame;
  const own = me.minigame;
  const loaded = useScreen(mg?.game.id ?? s.game?.game ?? null, 'Phone');
  const moves = useMoves(s, me, getSocket);
  const plays = !!mg?.sides.flat().includes(me.playerId);
  useSignsOfLife(online && plays, getSocket);
  const live = mg?.stage === 'live';
  const heardGo = useRef(false);
  useEffect(() => {
    if (live && !heardGo.current && own?.playing) navigator.vibrate?.(100);
    heardGo.current = live;
  }, [live, own?.playing]);

  if (!mg) return s.game ? <PhoneResult s={s} me={me} game={s.game} loaded={loaded} disabled={disabled} act={act} /> : null;
  const name = (id: string) => nameOf(s, id);
  const time = () => gameTime(mg, clock());
  const others = s.waitingFor.filter((id) => id !== me.playerId);
  const players = mg.sides.flat().filter((id) => !mg.out.includes(id));
  const watching = players.length === s.players.length - 1 ? 'You watch this one.' : `${joinNames(players.map(name))} ${players.length === 1 ? 'plays' : 'play'} this one. You watch.`;

  const body = () => {
    if (!online) return <p className="big">The game waits for your phone.</p>;
    switch (mg.stage) {
      case 'brief': {
        const ready = me.actions.includes('minigameReady');
        const side = mg.sides.find((x) => x.includes(me.playerId))?.filter((id) => id !== me.playerId) ?? [];
        return (
          <>
            <ul className="gb-how">
              {mg.game.howTo.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p data-testid="my-part">{!plays ? watching : side.length ? `You play with ${joinNames(side.map(name))}.` : mg.format === 'onePerTeam' ? 'You play for your team.' : mg.format === 'asymmetric' ? 'You play alone against everyone else.' : 'You play for yourself.'}</p>
            {plays && loaded === 'failed' && <Reload>The game didn’t load on this phone. Check the Wi-Fi and try again. The host can also go on without you.</Reload>}
            {plays && loaded !== 'failed' && ready && (
              <button className="btn huge primary" disabled={disabled || loaded === 'loading'} onClick={() => act({ type: 'minigameReady', round: mg.round, attempt: mg.attempt })} data-testid="game-ready">
                {loaded === 'loading' ? 'Loading the game…' : 'I’m ready'}
              </button>
            )}
            {plays && !ready && !s.paused && <p className="big">Ready! {others.length > 0 && `Waiting for ${joinNames(others.map(name))}.`}</p>}
          </>
        );
      }
      case 'countdown':
        if (s.paused) return <p className="big">The game stands still.</p>;
        if (s.endsAt === null) return <p className="big" data-testid="game-waits">{others.length ? `The game waits for ${joinNames(others.map(name))}.` : 'The game waits for your phone. Keep this page open.'}</p>;
        return (
          <>
            <CountIn endsAt={s.endsAt} clock={clock} />
            <p>{own?.playing ? 'Get ready!' : watching}</p>
          </>
        );
      case 'live': {
        if (!own?.playing) {
          const Watch = loaded === 'loading' || loaded === 'failed' ? null : loaded.Watch;
          return (
            <>
              <TimeLeft mg={mg} clock={clock} />
              <p data-testid="watching">{watching}</p>
              {Watch && own?.view != null ? (
                <Safely otherwise={<p>Watch the TV.</p>}>
                  <Watch view={own.view} time={time} name={name} />
                </Safely>
              ) : (
                <p className="big">Watch the TV.</p>
              )}
            </>
          );
        }
        if (loaded === 'failed') return <Reload>The game didn’t load on this phone.</Reload>;
        if (loaded === 'loading') return <p className="big">Loading the game…</p>;
        if (own.covered) return <p className="big">The game stands still for a moment. Look at the TV.</p>;
        const { status } = moves;
        const send = (data: unknown) => {
          sfx.buttonTap();
          moves.send(data, time(), performance.now());
        };
        return (
          <>
            <TimeLeft mg={mg} clock={clock} />
            <div className="gb-mg-game" data-testid="game-phone">
              <Safely key={`${mg.round}/${mg.attempt}`} otherwise={<Reload>This game’s screen broke on this phone.</Reload>}>
                <loaded.Screen view={own.view} me={me.playerId} send={send} sending={status.state === 'sending'} time={time} name={name} result={null} />
              </Safely>
            </div>
            <p className={`gb-mg-move ${status.state}`} role="status" data-testid="move-status" data-state={status.state}>
              {moveText(status)}
            </p>
          </>
        );
      }
      case 'locked':
        return <p className="big" data-testid="reveal">It’s over! Look at the TV.</p>;
      case 'broken':
        return <p className="big">Something in this game broke. The host decides on the TV how to go on.</p>;
    }
  };
  return (
    <section className="gb-mg-phone" data-testid="minigame" data-stage={mg.stage}>
      <h2>{mg.game.title}</h2>
      {body()}
    </section>
  );
}

function PhoneResult({ s, me, game, loaded, disabled, act }: { game: MatchPublicGame; loaded: Loaded<PhoneProps<any, any>> } & Pick<PhoneGameProps, 's' | 'me' | 'disabled' | 'act'>) {
  const { outcome } = game;
  const played = game.players.includes(me.playerId);
  return (
    <section className="gb-mg-phone" data-testid="phone-result">
      <h2>{titleOf(game.game)}</h2>
      <p className="big" data-testid="my-result">
        {resultText(s, me, game)}
      </p>
      {outcome && played && loaded !== 'loading' && loaded !== 'failed' && (
        <div className="gb-mg-game">
          <Safely otherwise={null}>
            <loaded.Screen view={null} me={me.playerId} send={() => {}} sending={false} time={() => 0} name={(id: string) => nameOf(s, id)} result={outcome} />
          </Safely>
        </div>
      )}
      {me.actions.includes('playAgain') && (
        <button className="btn huge primary" disabled={disabled} onClick={() => act({ type: 'playAgain', round: game.round })} data-testid="play-again">
          Play again
        </button>
      )}
    </section>
  );
}

function resultText(s: MatchPublicState, me: MatchPrivateState, game: MatchPublicGame): string {
  if (game.ended === 'void') return 'This game broke, so the round doesn’t count. No coins.';
  if (game.ended === 'none') return 'No winner this round. No coins.';
  const paid = game.teams.includes(me.team!);
  const coins = paid ? `Your team gets ${game.coins} coins.` : `${joinNames(game.teams.map((t) => s.teams[t].name))} ${game.teams.length > 1 ? 'get' : 'gets'} ${game.coins} coins${game.teams.length > 1 ? ' each' : ''}.`;
  const tied = Array.isArray(game.outcome?.winners) && game.outcome.winners.length > 1;
  if (game.winners.includes(me.playerId)) return `${tied ? 'You tied for first!' : 'You won!'} ${coins}`;
  return paid ? `Your team won! It gets ${game.coins} coins.` : coins;
}

// ---------- TV ----------

type Run = (command: MatchHostCommand) => Promise<boolean>;
export interface TvGameProps {
  s: MatchPublicState;
  tv: MinigameTv | null;
  online: boolean;
  disabled: boolean;
  run: Run;
  clock: () => number;
}

export function TvMinigame({ s, tv, online, disabled, run, clock }: TvGameProps) {
  const mg = s.minigame!;
  const loaded = useScreen(mg.game.id, 'Tv');
  const name = (id: string) => nameOf(s, id);
  const { round, attempt, stage } = mg;
  const shows = stage === 'live' || stage === 'locked';
  const [broke, setBroke] = useState(false);
  const [without, setWithout] = useState(false);
  // Nobody can play by a screen that shows nothing, so the clock doesn't run on. The host decides.
  const unusable = (loaded === 'failed' || broke) && !without && !tv?.result;
  const mustPause = unusable && online && !s.paused && (stage === 'countdown' || stage === 'live');
  useEffect(() => {
    if (mustPause) void run({ type: 'pause' });
  }, [mustPause]);
  const screen = () => {
    // What was on the screen is covered whenever the game stands still, so nobody gets more time to look.
    if (!online) return <Notice title="This screen lost its connection">The game waits. It goes on once the laptop answers again.</Notice>;
    if (tv?.notSaving) return <Notice title="The laptop can’t save the game">The game stands still until saving works again. Check that the disk isn’t full.</Notice>;
    if (stage === 'broken') return <Notice title="Something in this game broke">{mg.mayVoid ? 'It broke before as well. Restart it, or end the round without a result. Then nobody gets coins, and the round doesn’t count.' : 'Restart it to try again. If it breaks once more, you can also end the round.'}</Notice>;
    if (loaded === 'failed' && stage === 'brief') return <Reload>The game didn’t load on this screen.</Reload>;
    if (shows) {
      if (loaded === 'loading') return <Notice title="Loading the game…" />;
      const otherwise = tv?.result ? <PlainResult s={s} mg={mg} outcome={tv.result} /> : <Notice title="This screen can’t show the game">It goes on by itself, on the phones only.</Notice>;
      if (loaded === 'failed') return otherwise;
      if (!tv || tv.covered) return tv?.result ? otherwise : <Notice title="One moment…" />;
      return (
        <div className="gb-mg-game" data-testid="game-tv">
          <Safely key={`${round}/${attempt}`} otherwise={otherwise} onBreak={() => setBroke(true)}>
            <loaded.Screen view={tv.view} time={() => gameTime(mg, clock())} name={name} result={tv.result} />
          </Safely>
        </div>
      );
    }
    if (stage === 'countdown') {
      if (s.paused) return <Notice title="The game stands still" />;
      if (s.endsAt !== null) return <CountIn endsAt={s.endsAt} clock={clock} />;
      const gone = s.waitingFor.map(name);
      return (
        <Notice title={`Waiting for ${joinNames(gone)}`} testId="game-waits">
          {gone.length > 1 ? 'Their phones don’t' : 'That phone doesn’t'} answer. Wake {gone.length > 1 ? 'them' : 'it'} and open the game’s page. The clock stands still, and counts down again before it goes on.
        </Notice>
      );
    }
    return <Sides s={s} mg={mg} />;
  };
  return (
    <main className="gb-mg" data-testid="minigame" data-stage={stage} data-attempt={attempt}>
      <header className="gb-card gb-mg-head">
        <div>
          <h2>{mg.game.title}</h2>
          <p>
            {FORMAT_TEXT[mg.format]}. {mg.finale && 'The final game! '}Each winning team gets {mg.prize} coins.
          </p>
        </div>
        {stage === 'live' && <TimeLeft mg={mg} clock={clock} />}
        {stage === 'brief' && (
          <ol className="gb-mg-how">
            {mg.game.howTo.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
        )}
      </header>
      <section className="gb-card gb-mg-stage">{screen()}</section>
      <HostBar s={s} mg={mg} disabled={disabled || !online || s.paused} run={run} />
      {unusable && s.paused && (
        <div className="gb-overlay gb-mg-unusable">
          <div className="gb-card">
            <h2>This screen can’t show the game</h2>
            <Reload>The match is paused. Trying again opens this page anew, and then you press Continue.</Reload>
            <button className="btn" disabled={disabled} onClick={() => (setWithout(true), void run({ type: 'resume' }))} data-testid="game-without-tv">
              Go on without a picture
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

const Notice = ({ title, children, testId }: { title: string; children?: ReactNode; testId?: string }) => (
  <div className="gb-mg-notice" role="alert" data-testid={testId}>
    <h2>{title}</h2>
    {children && <p>{children}</p>}
  </div>
);

/** Who plays, with whom, and who isn't ready yet. */
function Sides({ s, mg }: { s: MatchPublicState; mg: MatchPublicMinigame }) {
  const watching = s.players.filter((p) => !mg.sides.flat().includes(p.id));
  const state = (id: string) => (mg.out.includes(id) ? 'Left out' : !isOnline(s, id) ? 'Phone not connected' : mg.ready.includes(id) ? '✓ Ready' : 'Getting ready…');
  return (
    <div className="gb-mg-sides">
      <ul data-testid="game-sides" data-many={mg.sides.length > 6}>
        {mg.sides.map((side) => (
          <li key={side.join()}>
            {side.map((id) => (
              <p key={id} data-testid={`plays-${nameOf(s, id)}`} data-ready={mg.ready.includes(id)}>
                <TeamMark team={s.teams[s.players.find((p) => p.id === id)!.team!]} />
                <b className="gb-name">{nameOf(s, id)}</b>
                <span>{state(id)}</span>
              </p>
            ))}
          </li>
        ))}
      </ul>
      {watching.length > 0 && <p data-testid="game-watchers">Watching this round: {joinNames(watching.map((p) => p.name))}</p>}
    </div>
  );
}

/** What is going on, and only what the host can do about it now. Nothing here ever happens by itself. */
function HostBar({ s, mg, disabled, run }: { s: MatchPublicState; mg: MatchPublicMinigame; disabled: boolean; run: Run }) {
  const [confirming, setConfirming] = useState(false);
  const { round, attempt, stage } = mg;
  useEffect(() => setConfirming(false), [stage, attempt]);
  const id = { round, attempt };
  const names = joinNames(s.waitingFor.map((p) => nameOf(s, p)));
  const button = (label: string, command: MatchHostCommand, testId: string, primary = false) => (
    <button className={`btn${primary ? ' primary' : ''}`} disabled={disabled} onClick={() => run(command)} data-testid={testId}>
      {label}
    </button>
  );
  const waits = s.waitingFor.length > 0;
  // Everyone who plays is still needed for as long as nobody is ready.
  const without = waits && (stage !== 'brief' || mg.ready.length > 0) && button(`Go on without ${names}`, { type: 'minigameWithout', ...id, playerIds: s.waitingFor }, 'game-without');
  const again = button(confirming ? 'Yes, start it again' : 'Restart the game', { type: 'restartMinigame', ...id }, 'game-restart', stage === 'broken');
  const text = {
    brief: waits ? `Waiting for ${names} to press Ready.` : 'Everyone is ready.',
    countdown: !waits ? 'Get ready!' : mg.clock < 0 ? `If you go on now, ${names} won’t be in this round.` : `If you go on now, ${names} will keep what they have so far, and can play on once back.`,
    live: confirming ? 'The same players start again, and nothing from this try counts.' : `${joinNames(mg.sides.flat().filter((p) => !mg.out.includes(p)).map((p) => nameOf(s, p)))}`,
    locked: 'Coins are paid in a moment.',
    broken: `Attempt ${attempt} broke.`,
  }[stage];
  return (
    <footer className="gb-bar-bottom">
      <p data-testid="game-status">{text}</p>
      {without}
      {stage === 'live' && !confirming && (
        <button className="btn small" disabled={disabled} onClick={() => setConfirming(true)} data-testid="game-restart-ask">
          Restart…
        </button>
      )}
      {stage === 'live' && confirming && (
        <button className="btn" onClick={() => setConfirming(false)}>
          Go on playing
        </button>
      )}
      {((stage === 'countdown' && waits) || stage === 'broken' || (stage === 'live' && confirming)) && again}
      {mg.mayVoid && button('End the round without a result', { type: 'voidMinigame', ...id }, 'game-void')}
      {stage === 'locked' && button('Continue', { type: 'skipReveal', ...id }, 'skip-reveal', true)}
    </footer>
  );
}

/** For a game whose own picture of the result doesn't work. */
function PlainResult({ s, mg, outcome }: { s: MatchPublicState; mg: MatchPublicMinigame; outcome: Outcome }) {
  const winners = outcome.winners === 'none' ? [] : outcome.winners.flatMap((side) => mg.sides[side]).filter((id) => !mg.out.includes(id));
  return <Notice title={winners.length ? `${joinNames(winners.map((id) => nameOf(s, id)))} won!` : 'No winner'} />;
}

/** The result of a real minigame, once it is paid. */
export function PaidResult({ s }: { s: MatchPublicState }) {
  const game = s.game!;
  const names = joinNames(game.winners.map((id) => nameOf(s, id)));
  const sides = Array.isArray(game.outcome?.winners) ? game.outcome.winners.length : 0;
  const scores = useMemo(() => Object.entries(game.outcome?.scores ?? {}).filter(([id]) => game.players.includes(id)).sort(([, a], [, b]) => (b ?? -Infinity) - (a ?? -Infinity)), [game]);
  return (
    <>
      <h2>{game.finale ? `Final game: ${titleOf(game.game)}` : titleOf(game.game)}</h2>
      {game.ended === 'void' && <p className="gb-mg-won">This game broke, so the round doesn’t count. No coins.</p>}
      {game.ended === 'none' && <p className="gb-mg-won">No winner this round. No coins.</p>}
      {game.ended === 'won' && (
        <p className="gb-mg-won">
          {sides > 1 ? `A tie between ${names}!` : `${names} won!`}
        </p>
      )}
      <ul>
        {game.teams.map((t) => (
          <li key={t} data-testid={`paid-${t}`}>
            <TeamMark team={s.teams[t]} /> <b>{s.teams[t].name}</b> +{game.coins} coins
            {game.winners.filter((id) => s.teams[t].members.includes(id)).length > 1 && ', once for the whole team'}
          </li>
        ))}
      </ul>
      {scores.length > 0 && (
        <ol className="gb-mg-scores" data-testid="game-scores">
          {scores.map(([id, score]) => (
            <li key={id}>
              <TeamMark team={s.teams[s.players.find((p) => p.id === id)!.team!]} />
              <span className="gb-name">{nameOf(s, id)}</span>
              <b>{score ?? 'didn’t play'}</b>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
