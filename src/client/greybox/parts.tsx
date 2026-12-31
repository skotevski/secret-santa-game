import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  GREYBOX_EV,
  pawnLetter,
  type HealthReport,
  type MatchHostCommand,
  type MatchPlayerCommand,
  type MatchPublicState,
  type MatchPublicTeam,
  type MatchSnapshot,
  type TeamShape,
} from '../../shared/match';
import type { CommandResult, HandshakeAuth, HostCommand } from '../../shared/types';
import { errorText, useGameConnection } from '../connection';

/** The shared connection, typed for the greybox's own snapshots and commands. */
export function useMatchConnection(getAuth: () => HandshakeAuth) {
  const { snapshot, send, ...rest } = useGameConnection(getAuth);
  return {
    ...rest,
    snapshot: snapshot as unknown as MatchSnapshot | null,
    send: (command: MatchPlayerCommand | MatchHostCommand | { type: 'newRoom' }): Promise<CommandResult> => send(command as unknown as HostCommand),
  };
}

const GREYBOX_ERRORS: Record<string, string> = {
  not_enough_players: 'You need at least 3 players.',
  room_full: 'This game is full. It holds 10 players.',
  players_disconnected: 'Every phone must be connected before the draw. Wake the missing phones, or remove them.',
  draw_started: 'Teams are already being drawn.',
  settings_locked: 'Settings are locked once the introduction starts.',
  trio_not_available: 'A team of three needs 7 or 9 players.',
  invalid_settings: 'Choose between 1 and 100 rounds.',
  player_is_back: 'They just reconnected, so they can do it themselves.',
  no_teammate: 'No teammate is connected to answer.',
  seat_taken: 'Someone just took that seat. Pick another one.',
  pick_a_seat: 'Pick a seat first.',
  seats_free: 'Not everyone has a seat yet.',
  already_settled: 'That round is already over.',
  not_playing: 'You aren’t playing in this round.',
  locked: 'The result is already decided.',
  not_your_choice: 'That decision is not yours.',
  betting_closed: 'Bets are closed. That came too late, so nothing changed.',
  betting_held: 'Bets are on hold until everyone who plays is back.',
  not_a_bettor: 'Your team is in this one, so you can’t bet on it.',
  bet_too_high: 'Your team no longer has that many coins free. Your bet has not changed.',
  invalid_bet: 'That bet isn’t possible any more. Your bet has not changed.',
  no_bet: 'You have no bet to take back.',
  auction_closed: 'Bidding is over. That came too late, so nothing changed.',
  auction_held: 'Bids are on hold until someone from every team is back.',
  invalid_bid: 'That bid isn’t possible. Your team’s bid has not changed.',
  bid_too_high: 'Your team doesn’t have that many coins. Your bid has not changed.',
  press_late: 'That press took too long to arrive. The reel is still running, so press again.',
  invalid_press: 'That press didn’t count. The reel is still running, so press again.',
  still_moving: 'Watch the TV. The move is still being shown.',
  item_waiting: 'An item is waiting for room in a full bag. That comes first.',
  item_window_closed: 'You can use one item each turn, before your pawn walks.',
  not_now: 'That can’t be done right now.',
  invalid_target: 'That no longer works. Look again.',
  not_held: 'That item is no longer there.',
  not_your_bag: 'Your teammate decides about that bag now.',
  bag_full: 'That bag is full.',
  sold_out: 'That is sold out.',
  cannot_afford: 'Your team can’t pay for that.',
  save_failed: 'The game could not save that, so nothing changed. Try again.',
  internal_error: 'Something went wrong on the game server. Try again.',
};
export const matchError = (code: string) => GREYBOX_ERRORS[code] ?? errorText(code);

export function useHealth(getSocket: () => Socket | null): HealthReport {
  const [health, setHealth] = useState<HealthReport>({ checking: false, devices: {} });
  useEffect(() => {
    const socket = getSocket();
    socket?.on(GREYBOX_EV.health, setHealth);
    return () => void socket?.off(GREYBOX_EV.health, setHealth);
  }, [getSocket]);
  return health;
}

export const nameOf = (s: MatchPublicState, id: string | null | undefined) => s.players.find((p) => p.id === id)?.name ?? '';
export const isOnline = (s: MatchPublicState, id: string | null | undefined) => !!s.players.find((p) => p.id === id)?.connected;

/** "Ana", "Ana and Ben", "Ana, Ben and Cy". */
export const joinNames = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

const SHAPES: Record<TeamShape, string> = {
  circle: 'M -10 0 A 10 10 0 1 0 10 0 A 10 10 0 1 0 -10 0 Z',
  triangle: 'M 0 -12 L 12 9 L -12 9 Z',
  square: 'M -9 -9 H 9 V 9 H -9 Z',
  diamond: 'M 0 -12.5 L 12.5 0 L 0 12.5 L -12.5 0 Z',
  cross: 'M -5 -11 H 5 V -5 H 11 V 5 H 5 V 11 H -5 V 5 H -11 V -5 H -5 Z',
  hexagon: 'M -6 -10.5 H 6 L 12 0 L 6 10.5 H -6 L -12 0 Z',
};

/**
 * A team's colour and mark, with a pawn letter inside when it stands for one pawn. Pawn A is solid and pawn B is
 * white with a coloured edge, so a team's two pawns differ from across the room. For use inside an svg.
 */
export function Mark({ team, pawn }: { team: Pick<MatchPublicTeam, 'color' | 'shape'>; pawn?: number }) {
  const hollow = pawn !== undefined && pawn % 2 === 1;
  return (
    <>
      <path d={SHAPES[team.shape]} fill={hollow ? '#fff' : team.color} stroke="var(--ink)" strokeWidth={hollow ? 5.4 : 1.8} strokeLinejoin="round" />
      {hollow && <path d={SHAPES[team.shape]} fill="none" stroke={team.color} strokeWidth={3.2} strokeLinejoin="round" />}
      {pawn !== undefined && (
        <text className={`gb-mark-letter${hollow ? ' hollow' : ''}`} y={team.shape === 'triangle' ? 6 : 4.2}>
          {pawnLetter(pawn)}
        </text>
      )}
    </>
  );
}

export function TeamMark({ team, pawn }: { team: Pick<MatchPublicTeam, 'color' | 'shape'>; pawn?: number }) {
  return (
    <svg className="gb-mark" viewBox="-14 -14 28 28" aria-hidden="true">
      <Mark team={team} pawn={pawn} />
    </svg>
  );
}

/** What the match is about (Q276), shown on the TV and repeated on phones. Only what the greybox has so far. */
export const introCards = (s: MatchPublicState) => [
  { title: 'Win with stars', text: `The team with the most stars after ${s.totalRounds || s.settings.rounds} rounds wins. Coins break ties.` },
  { title: 'One star at a time', text: `Reach the star and you can buy it. It costs ${s.star?.price ?? 15} coins. Then it moves somewhere new and costs 2 more.` },
  { title: 'Pick your road', text: 'Roll, then choose your way at each fork. Blue gives 3 coins, and red costs 3. Orange levers change the roads for everyone.' },
  { title: 'Buy and use items', text: 'Buy items in a shop you pass, or land on an Item space for a free one. Each pawn carries three. Use one each turn.' },
  { title: 'Dare the casino', text: 'Its road is one step longer, and you have to bet there. Win big, or lose every coin your team has.' },
  { title: 'Take on a rival', text: 'A Duel space makes you challenge a rival team. A Solo space brings a challenge of your own.' },
  { title: 'Bet on the others', text: 'Not in a Duel or a challenge? You have ten seconds to bet team coins on who wins, if you like.' },
  { title: 'Expect a surprise', text: 'Lucky, Unlucky and the Trickster spin a wheel. The Boss deals hidden cards. Chance makes two teams trade. Events change the board for a while.' },
  { title: 'Play as a team', text: 'Your team shares its coins and stars. You have two pawns, A and B. They take turns, and so do you.' },
];

export function OpeningDie({ face, label, bonus }: { face: number | null; label: string; bonus?: boolean }) {
  return (
    <span className={`gb-die${face === null ? ' waiting' : ''}${bonus ? ' bonus' : ''}`}>
      <b>{face ?? '?'}</b>
      <span>{label}</span>
    </span>
  );
}
