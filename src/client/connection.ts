import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  EV,
  type CommandResult,
  type HandshakeAuth,
  type HostCommand,
  type PlayerCommand,
  type Snapshot,
} from '../shared/types';

export type ConnStatus = 'connecting' | 'connected' | 'offline' | 'ended' | 'replaced' | 'authError' | 'removed';

/** Works on plain-http LAN origins, where crypto.randomUUID is unavailable. */
export function newCommandId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useGameConnection(getAuth: () => HandshakeAuth) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<ConnStatus>('connecting');
  const [authError, setAuthError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const authRef = useRef(getAuth);
  authRef.current = getAuth;
  const terminal = useRef(false);

  useEffect(() => {
    const socket = io({ auth: (cb) => cb(authRef.current() as unknown as object) });
    socketRef.current = socket;
    (window as unknown as { __game: unknown }).__game = { socket };

    socket.on('connect', () => {
      // Never replay gameplay commands buffered while offline.
      (socket as unknown as { sendBuffer: unknown[] }).sendBuffer = [];
      setStatus('connected');
      setAuthError(null);
    });
    socket.on('disconnect', () => {
      if (!terminal.current) setStatus('offline');
    });
    socket.on('connect_error', () => {
      if (!terminal.current) setStatus('offline');
    });
    socket.on(EV.snapshot, (snap: Snapshot) => {
      setSnapshot((prev) =>
        !prev || prev.public.roomCode !== snap.public.roomCode || snap.public.version >= prev.public.version
          ? snap
          : prev,
      );
    });
    socket.on(EV.sessionEnded, () => {
      terminal.current = true;
      setStatus('ended');
    });
    socket.on(EV.replaced, () => {
      terminal.current = true;
      setStatus('replaced');
    });
    socket.on(EV.authError, (e: { reason: string }) => {
      terminal.current = true;
      setAuthError(e.reason);
      setStatus('authError');
    });
    socket.on(EV.removed, () => {
      terminal.current = true;
      setStatus('removed');
    });

    // Phones that lock/sleep often drop the socket; reconnect as soon as the page is visible again.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !terminal.current && !socket.connected) socket.connect();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      window.removeEventListener('focus', onVisible);
      socket.close();
    };
  }, []);

  const send = useCallback((command: PlayerCommand | HostCommand): Promise<CommandResult> => {
    const socket = socketRef.current;
    if (!socket?.connected) return Promise.resolve({ ok: false, error: 'offline' });
    return new Promise((resolve) => {
      socket
        .timeout(8000)
        .emit(EV.command, { commandId: newCommandId(), command }, (err: unknown, res: CommandResult) =>
          resolve(err ? { ok: false, error: 'timeout' } : res),
        );
    });
  }, []);

  const emitJoin = useCallback(
    (name: string, seat?: number) =>
      new Promise<{ ok: boolean; token?: string; error?: string }>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) return resolve({ ok: false, error: 'offline' });
        socket.timeout(8000).emit(EV.join, { name, ...(seat !== undefined && { seat }) }, (err: unknown, res: { ok: boolean; token?: string; error?: string }) =>
          resolve(err ? { ok: false, error: 'timeout' } : res),
        );
      }),
    [],
  );

  /** Reconnect from scratch (e.g. after clearing an unknown seat token). */
  const reconnect = useCallback(() => {
    const socket = socketRef.current;
    if (!socket) return;
    terminal.current = false;
    setAuthError(null);
    setStatus('connecting');
    socket.disconnect();
    socket.connect();
  }, []);

  /** For `useServerClock`: the live socket, or null before it connects. Stable identity across renders. */
  const getSocket = useCallback(() => socketRef.current, []);

  return { snapshot, status, authError, send, emitJoin, reconnect, getSocket };
}

export const ERROR_TEXT: Record<string, string> = {
  offline: 'You are offline. Reconnecting…',
  timeout: 'No answer from the game. Check your connection.',
  paused: 'The game is paused.',
  stale: 'That action is out of date.',
  wrong_phase: 'That is not possible right now.',
  not_your_turn: 'It is not your turn.',
  cannot_afford: 'Your team cannot afford that.',
  already_submitted: 'You already answered.',
  invalid_input: 'That answer is not valid.',
  too_early: 'Wait for GO!',
  too_late: 'Time is up.',
  name_required: 'Please enter a name.',
  name_too_long: 'That name is too long.',
  name_taken: 'Someone already has that name.',
  match_started: 'The match has already started.',
  team_full: 'That team is full.',
  unknown_team: 'That team is not in this game.',
  not_enough_players: 'You need at least 3 players (two teams).',
  need_two_teams: 'Players need to be on at least two teams.',
  everyone_assigned: 'Everyone already has a team.',
  teams_full: 'Every team is full.',
  unassigned_players: 'Every player needs a team.',
  players_disconnected: 'Everyone must be connected to start.',
  no_players: 'Add at least one player.',
  already_rolled: 'You already rolled for turn order.',
  not_ready: 'Not everyone has rolled yet.',
  debug_only: 'Only available when the server runs with --debug.',
  invalid_settings: 'Those settings are not valid.',
  malformed: 'That request was not valid.',
  animating: 'Watch the TV first!',
  internal_error: 'Something went wrong on the game server. Try again, or skip this turn from the TV.',
};

export const errorText = (code: string) => ERROR_TEXT[code] ?? `Not allowed (${code}).`;
