import { useEffect, useRef } from 'react';
import type { PublicState } from '../../shared/types';
import { music, trackForPhase } from './music';
import { sfx } from './sfx';

/**
 * Every TV-side audio reaction that isn't already covered by `useBoardAnimation` (dice/hops/coins/star)
 * or `useWheelAudio` (the team wheel): turn chimes, the end-turn click, minigame stingers, the victory
 * jingle, and background-music track switches. One hook, called once from `HostApp`, keeps this state-
 * change detection in a single place instead of scattered across components.
 */
export function useTvAudio(state: PublicState | null): void {
  const seenRoom = useRef<string | null>(null);
  const seenTurn = useRef<number | null>(null);
  const prevPhase = useRef<string | null>(null);
  const seenMinigameKey = useRef<string | null>(null);
  const seenMatchEnd = useRef(false);

  useEffect(() => {
    if (!state) return;
    const fresh = seenRoom.current === null || seenRoom.current !== state.roomCode;
    seenRoom.current = state.roomCode;

    music.play(trackForPhase(state.phase));

    if (fresh) {
      // The first snapshot for this room — either a genuine first mount, or a reconnect after a
      // refresh mid-match — primes what's "already seen" without replaying one-shot cues for whatever
      // phase happens to be current. Mirrors `useBoardAnimation`'s own `fresh` guard, for the same
      // reason: a reconnecting host shouldn't hear the victory jingle just for reopening the page.
      seenTurn.current = state.turn?.turnId ?? null;
      prevPhase.current = state.phase;
      seenMinigameKey.current = `${state.phase}:${state.minigame?.instanceId ?? ''}`;
      seenMatchEnd.current = state.phase === 'matchEnd';
      return;
    }

    if (state.phase === 'awaitRoll' && state.turn && state.turn.turnId !== seenTurn.current) {
      seenTurn.current = state.turn.turnId;
      sfx.turnChime();
    }
    if (prevPhase.current === 'turnEnd' && state.phase !== 'turnEnd') sfx.endTurn();

    const mg = state.minigame;
    const mgKey = `${state.phase}:${mg?.instanceId ?? ''}`;
    if (mgKey !== seenMinigameKey.current) {
      seenMinigameKey.current = mgKey;
      if (state.phase === 'minigameInstructions') sfx.minigameStart();
      if (state.phase === 'minigameResults' && mg?.results) {
        const won = Object.values(mg.results.rewards).some((v) => v > 0);
        if (won) sfx.minigameWin();
        else sfx.minigameNoWinner();
      }
    }

    if (state.phase === 'matchEnd' && !seenMatchEnd.current) {
      seenMatchEnd.current = true;
      sfx.victory();
    }
    if (state.phase !== 'matchEnd') seenMatchEnd.current = false;

    prevPhase.current = state.phase;
  }, [state, state?.phase, state?.turn?.turnId, state?.minigame?.instanceId, state?.roomCode]);
}
