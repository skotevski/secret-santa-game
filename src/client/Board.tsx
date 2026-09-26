import type { PublicState } from '../shared/types';
import { IslandBoard } from './board/IslandBoard';

export function Board({ state }: { state: PublicState }) {
  return (
    <div className="board" data-testid="board">
      <IslandBoard state={state} />
    </div>
  );
}
