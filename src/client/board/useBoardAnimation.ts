import { useEffect, useReducer, useRef, useState } from 'react';
import type { Phase, PublicState } from '../../shared/types';
import type { BoardAudioEvent } from '../audio/boardEvents';
import { coinGains, coinLosses, type CoinGain } from './coins';
import { hopPath } from './path';

/** Time per space when a piece hops along the trail. */
export const HOP_MS = 320;
const DICE_SPIN_MS = 750;
const DICE_REVEAL_MS = 350;
const DICE_LINGER_MS = 1100;
/** How long a coin shower (or loss) stays on screen. */
export const COIN_SHOWER_MS = 1500;
/** When the catcher does a happy hop, as the coins land (or a sad one, as they fly off). */
const COIN_CATCH_MS = 650;
/** How long the "star moved!" moment (flight + banner) plays before the star just sits at its new space. */
export const STAR_MOVE_MS = 1400;
/** Phases where the board is visible (no minigame or standings card over it). */
const BOARD_PHASES: ReadonlySet<Phase> = new Set(['awaitRoll', 'starDecision', 'turnEnd']);

export interface DiceShow {
  key: number;
  playerId: string;
  value: number;
  spinning: boolean;
}

export interface CoinShower extends CoinGain {
  key: number;
  kind: 'gain' | 'loss';
}

/** A star relocation to replay: it flew from `from` to `to`, most recently at `key`. */
export interface StarMove {
  key: number;
  from: number;
  to: number;
}

export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(query);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/**
 * Display-only animation on top of authoritative snapshots.
 * The server moves a piece and starts the next turn in one step, so the roll is detected here from the
 * previous active player's position change: show a spinning dice block, reveal the number, then hop space by space.
 * Anything that isn't a normal forward move (reconnect snapshot, new room, reduced motion) snaps instantly.
 * Coin gains rain onto whoever earned them: after the mover's last hop for a coin space, or on the whole team
 * once the board is visible again for minigame rewards.
 *
 * `onEvent`, if given, is called at each of these already-detected moments (a roll starting, its
 * reveal, each hop, a coin shower starting, the star relocating) so sound can hook onto them without
 * this hook needing to know anything about audio. Sound fires regardless of `reducedMotion` — audio
 * isn't motion — but a hop that reduced motion skips (the piece just snaps) has no hop sound either,
 * since no hop actually happened.
 */
export function useBoardAnimation(state: PublicState, reducedMotion: boolean, onEvent?: (e: BoardAudioEvent) => void) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const shown = useRef<Record<string, number>>({});
  const hopCount = useRef<Record<string, number>>({});
  const queues = useRef<Record<string, number[]>>({});
  const dice = useRef<DiceShow | null>(null);
  const diceKey = useRef(0);
  const holdUntil = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerKind = useRef<'step' | 'linger' | null>(null);
  const prev = useRef<{ room: string; phase: Phase; activeId: string | undefined; coins: Record<string, number>; starSpace: number } | null>(
    null,
  );
  const pendingCoins = useRef<CoinShower[]>([]);
  const coinShowers = useRef<CoinShower[]>([]);
  const coinKey = useRef(0);
  const coinTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const [starMove, setStarMove] = useState<StarMove | null>(null);
  const starMoveKey = useRef(0);

  const later = (ms: number, fn: () => void) => {
    const id = setTimeout(() => {
      coinTimers.current.delete(id);
      fn();
    }, ms);
    coinTimers.current.add(id);
  };

  /** Starts the coin showers whose moment has come; the rest wait for the next check. */
  const startCoins = () => {
    const boardVisible = prev.current !== null && BOARD_PHASES.has(prev.current.phase);
    const ready = (c: CoinShower) =>
      c.afterMove ? !dice.current?.spinning && c.playerIds.every((id) => !queues.current[id]?.length) : boardVisible;
    const now = pendingCoins.current.filter(ready);
    if (now.length === 0) return;
    pendingCoins.current = pendingCoins.current.filter((c) => !ready(c));
    for (const c of now) {
      coinShowers.current = [...coinShowers.current, c];
      onEvent?.({ type: 'coin', kind: c.kind, amount: c.amount });
      // The dice block has done its job; clear it so the payout has the stage.
      if (dice.current && c.playerIds.includes(dice.current.playerId)) dice.current = null;
      later(COIN_CATCH_MS, () => {
        for (const id of c.playerIds) hopCount.current[id] = (hopCount.current[id] ?? 0) + 1;
        rerender();
      });
      later(COIN_SHOWER_MS, () => {
        coinShowers.current = coinShowers.current.filter((x) => x !== c);
        rerender();
      });
    }
    rerender();
  };

  const setTimer = (kind: 'step' | 'linger', ms: number, fn: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    timerKind.current = kind;
    timer.current = setTimeout(() => {
      timer.current = null;
      timerKind.current = null;
      fn();
    }, ms);
  };

  const step = () => {
    const now = performance.now();
    if (now < holdUntil.current) return setTimer('step', holdUntil.current - now, step);
    if (dice.current?.spinning) {
      dice.current = { ...dice.current, spinning: false };
      onEvent?.({ type: 'diceReveal', value: dice.current.value });
      rerender();
      return setTimer('step', DICE_REVEAL_MS, step);
    }
    let moved = false;
    for (const [id, q] of Object.entries(queues.current)) {
      if (q.length === 0) continue;
      shown.current[id] = q.shift()!;
      hopCount.current[id] = (hopCount.current[id] ?? 0) + 1;
      moved = true;
    }
    if (moved) {
      onEvent?.({ type: 'hop' });
      rerender();
      return setTimer('step', HOP_MS, step);
    }
    startCoins();
    const d = dice.current;
    if (d)
      setTimer('linger', DICE_LINGER_MS, () => {
        if (dice.current === d) {
          dice.current = null;
          rerender();
        }
      });
  };

  const positions = state.players.map((p) => `${p.id}:${p.position}`).join(',');
  const teamCoins = state.teams.map((t) => `${t.id}:${t.coins}`).join(',');
  useEffect(() => {
    const p = prev.current;
    const fresh = !p || p.room !== state.roomCode;
    const present = new Set<string>();
    let started = false;
    let moverId: string | null = null;
    for (const pl of state.players) {
      present.add(pl.id);
      const q = queues.current[pl.id] ?? [];
      const last = q.length > 0 ? q[q.length - 1] : shown.current[pl.id];
      if (last === pl.position) continue;
      const path = fresh || last === undefined ? null : hopPath(last, pl.position, state.rules.boardSize, state.rules.dieSides);
      if (path && p && pl.id === p.activeId) moverId = pl.id;
      // A roll: the player who was about to roll has moved. A move resumed after a star decision is not a new roll.
      if (path && p && pl.id === p.activeId && p.phase === 'awaitRoll') {
        const sameTurn = state.turn?.activePlayerId === pl.id && state.turn.lastRoll;
        dice.current = { key: ++diceKey.current, playerId: pl.id, value: sameTurn ? state.turn!.lastRoll! : path.length, spinning: !reducedMotion };
        holdUntil.current = reducedMotion ? 0 : performance.now() + DICE_SPIN_MS;
        started = true;
        onEvent?.({ type: 'diceRoll' });
        // Under reduced motion there's no spin phase for `step()` to reveal later, so reveal now.
        if (reducedMotion) onEvent?.({ type: 'diceReveal', value: dice.current.value });
      }
      if (!path || reducedMotion) {
        queues.current[pl.id] = [];
        shown.current[pl.id] = pl.position;
      } else {
        queues.current[pl.id] = [...q, ...path];
        started = true;
      }
    }
    for (const id of Object.keys(shown.current)) {
      if (present.has(id)) continue;
      delete shown.current[id];
      delete queues.current[id];
    }
    const coins = Object.fromEntries(state.teams.map((t) => [t.id, t.coins]));
    if (fresh) {
      pendingCoins.current = [];
    } else {
      // A coin drop right after a star decision was the purchase's cost, not a loss-space landing.
      const boughtStar = p.phase === 'starDecision';
      for (const gain of coinGains(p.coins, state.teams, state.players, moverId))
        pendingCoins.current.push({ ...gain, kind: 'gain', key: ++coinKey.current });
      for (const loss of coinLosses(p.coins, state.teams, state.players, moverId, boughtStar))
        pendingCoins.current.push({ ...loss, kind: 'loss', key: ++coinKey.current });
    }
    if (!fresh && p && p.starSpace !== state.starSpace) {
      setStarMove({ key: ++starMoveKey.current, from: p.starSpace, to: state.starSpace });
      onEvent?.({ type: 'starMoved' });
      later(STAR_MOVE_MS, () => setStarMove((m) => (m && m.to === state.starSpace ? null : m)));
    }
    prev.current = { room: state.roomCode, phase: state.phase, activeId: state.turn?.activePlayerId, coins, starSpace: state.starSpace };
    rerender();
    if (started && timerKind.current !== 'step') setTimer('step', 0, step);
    else if (timerKind.current !== 'step') startCoins();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `positions` and `teamCoins` summarise state
  }, [positions, teamCoins, state.roomCode, state.phase, state.turn?.turnId, state.starSpace, reducedMotion]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      for (const id of coinTimers.current) clearTimeout(id);
    },
    [],
  );

  const shownPos = (id: string, fallback: number) => shown.current[id] ?? fallback;
  const hopping = Object.values(queues.current).some((q) => q.length > 0);
  return { shownPos, hopCount: hopCount.current, dice: dice.current, hopping, coinShowers: coinShowers.current, starMove };
}
