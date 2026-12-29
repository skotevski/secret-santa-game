import { rule } from './errors';
import { stream, type StreamState } from './streams';

/**
 * Opening order and whose turn it is. Ported from docs/round-39/foundation.cjs; the tests compare the two.
 * Seats are numbered from 1 in team order: seats 1-2 are team 0, 3-4 team 1, and the last team takes what
 * is left (a solo, a pair or a trio). Team `t` always has pawns `2t` and `2t + 1`.
 */
export interface OpeningDie {
  seat: number;
  face: number;
  /** Two dice per team count towards turn order. A trio's third die only ranks its controllers. */
  scoring: boolean;
}

export interface OpeningTeam {
  total: number;
  dice: OpeningDie[];
  /** Seats in the order they take turns. */
  controllers: number[];
  /** Pawns in the order they move. */
  pawns: number[];
}

export interface Opening {
  teams: OpeningTeam[];
  /** Teams in turn order, fixed for the match. */
  order: number[];
}

export interface Role {
  team: number;
  pawn: number;
  seat: number;
}

export interface Move extends Role {
  turn: number;
  round: number;
}

export function rollOpening(
  { players, trio = false, seed }: { players: number; trio?: boolean; seed: number },
  streams: StreamState,
): Opening {
  // Eleven stays a rules-only case. The room itself admits 3-10.
  rule(Number.isInteger(players) && players >= 3 && players <= 11, 'invalid_roster');
  rule(!trio || [7, 9, 11].includes(players), 'trio_not_available');
  const width = trio ? Math.floor(players / 2) : Math.ceil(players / 2);
  const draw = stream(streams, 'opening', 1084487 + seed * 19739);
  const die = (next: () => number) => 1 + Math.floor(next() * 10);

  const rolled = Array.from({ length: width }, (_, team) => {
    const size = team === width - 1 ? players - team * 2 : 2;
    const members = Array.from({ length: size }, (_, i) => team * 2 + i + 1);
    const extra = stream(streams, 'trio', 168901 * seed + 77011);
    const third = size === 3 ? members.splice(Math.floor(extra() * 3), 1)[0] : null;
    const dice: (OpeningDie & { pawn?: number })[] = [0, 1].map((i) => ({
      seat: members[i] ?? members[0],
      face: die(draw),
      scoring: true,
      pawn: team * 2 + i,
    }));
    const total = dice[0].face + dice[1].face;
    const heads = draw() < 0.5;
    const tie = draw();
    const pawns = [team * 2, team * 2 + 1];
    if (dice[0].face < dice[1].face || (dice[0].face === dice[1].face && !heads)) pawns.reverse();
    if (third !== null) {
      // Shuffle first so the stable sort below settles equal faces at random.
      if (dice[0].pawn !== pawns[0]) dice.reverse();
      dice.push({ seat: third, face: die(extra), scoring: false });
      for (let j = 2; j > 0; j--) {
        const i = Math.floor(extra() * (j + 1));
        [dice[i], dice[j]] = [dice[j], dice[i]];
      }
      dice.sort((a, b) => b.face - a.face);
    }
    const controllers = third !== null ? dice.map((d) => d.seat) : size === 1 ? members : pawns.map((p) => p + 1);
    return { team, tie, total, dice: dice.map(({ pawn, ...d }) => d), controllers, pawns };
  });

  const order = [...rolled].sort((a, b) => b.total - a.total || b.tie - a.tie).map((t) => t.team);
  return { teams: rolled.map(({ team, tie, ...t }) => t), order };
}

/** Pawns alternate every round; controllers rotate independently, so a trio plays A1 B2 C1 A2 B1 C2. */
function role(opening: Opening, team: number, index: number): Role {
  const { pawns, controllers } = opening.teams[team];
  return { team, pawn: pawns[index % 2], seat: controllers[index % controllers.length] };
}

export function moveAt(opening: Opening, turn: number): Move {
  const width = opening.order.length;
  const round = Math.ceil(turn / width);
  return { ...role(opening, opening.order[(turn - 1) % width], round - 1), turn, round };
}

/** The first move after `turn` that fits, or undefined if the match ends before one. */
export function nextMove(opening: Opening, rounds: number, turn: number, fits: (move: Move) => boolean): Move | undefined {
  for (let t = turn + 1; t <= rounds * opening.order.length; t++) {
    const move = moveAt(opening, t);
    if (fits(move)) return move;
  }
}

/** A team's next two roles from here on. During its own turn, the first is the one it is playing. */
export function rolesOf(opening: Opening, turn: number, team: number): [Role, Role] {
  const width = opening.order.length;
  const { round } = moveAt(opening, turn);
  const ownTurn = (round - 1) * width + opening.order.indexOf(team) + 1;
  const index = round - 1 + Number(ownTurn < turn);
  return [role(opening, team, index), role(opening, team, index + 1)];
}

/** Who plays for a team in a Duel of two against two: whoever moves next for it, then the one after. Only one if it is a solo. */
export const pairOf = (opening: Opening, turn: number, team: number): number[] => [...new Set(rolesOf(opening, turn, team).map((r) => r.seat))];

/**
 * Who may decide for each of a team's pawns right now (Q250). The next seat to move a pawn manages it, so
 * control passes on as soon as a team's turn is over, even if no moves remain.
 */
export function pawnControllers(opening: Opening, turn: number, team: number): Record<number, number> {
  const [first, second] = rolesOf(opening, turn, team);
  return { [first.pawn]: first.seat, [second.pawn]: second.seat };
}
