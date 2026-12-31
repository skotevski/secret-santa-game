import { sortGames, type MatchGame } from '../engine/minigames';
import type { GameCard } from '../minigame-kit/contract';

/**
 * Which minigames a room may use. It is written into the first line of the room's journal as the room opens, and stays as
 * it is for as long as the room does.
 */

/** Everything about a game that could change a result. Its look, title and instructions aren't here, so they may change. */
export type RememberedGame = Pick<GameCard, 'id' | 'kit' | 'rules' | 'formats' | 'players' | 'controls' | 'seconds' | 'restart' | 'skill'> & { fingerprint: string };

export interface RememberedGames {
  /** The code that opened the room, so a message can say which one still can. */
  code: string;
  /** Sorted by id. */
  games: RememberedGame[];
  /** Ids of games that were ready but not wanted. */
  excluded: string[];
}

const KIT = 1;

export function rememberGames(all: readonly MatchGame[], { code = 'unknown', exclude = [], only, also }: { code?: string; exclude?: readonly string[]; /** Trying this one game, which may be a draft. */ only?: string; /** On top of the ones that are ready, for a board test. */ also?: string } = {}): RememberedGames {
  const usable = all.filter(({ card }) => (only === undefined ? card.status === 'ready' || card.id === also : card.id === only) && card.kit === KIT && card.controls.every((c) => c === 'touch'));
  return {
    code,
    games: sortGames(usable.filter(({ card }) => !exclude.includes(card.id)).map(({ card, fingerprint }) => {
      const { id, kit, rules, formats, players, controls, seconds, restart, skill } = card;
      return { id, kit, rules, formats, ...(players && { players }), controls, seconds, restart, skill, fingerprint };
    })),
    excluded: usable.map(({ card }) => card.id).filter((id) => exclude.includes(id)).sort(),
  };
}

/**
 * The same games as they are now, for a room that was opened with `saved`, and what stands in the way of using them. A
 * game that was added since isn't among them, and one that went back to draft still is.
 */
export function findRemembered(saved: RememberedGames, all: readonly MatchGame[]): { games: MatchGame[]; problems: string[] } {
  const games: MatchGame[] = [];
  const problems: string[] = [];
  for (const old of saved.games) {
    const now = all.find(({ card }) => card.id === old.id);
    if (!now) problems.push(`the minigame "${old.id}" (rules ${old.rules}) is no longer there`);
    else if (now.fingerprint !== old.fingerprint) problems.push(`the minigame "${old.id}" has changed (saved with rules ${old.rules}, ${old.fingerprint}, now rules ${now.card.rules}, ${now.fingerprint})`);
    else games.push(now);
  }
  return { games, problems };
}
