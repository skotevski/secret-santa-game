import type { PublicState } from '../shared/types';
import { FULL_CAMERA, type CameraRect } from '../shared/camera';
import { IslandBoard } from './board/IslandBoard';

export function Board({ state, camera }: { state: PublicState; camera?: CameraRect }) {
  const vb = camera ?? FULL_CAMERA;
  return (
    // The data-camera-* attributes are for tests: they change as the active player's phone (or the
    // TV's own easing) moves the camera, without needing to inspect the SVG's viewBox string.
    <div
      className="board"
      data-testid="board"
      data-camera-x={Math.round(vb.x)}
      data-camera-y={Math.round(vb.y)}
      data-camera-w={Math.round(vb.w)}
    >
      <IslandBoard state={state} viewBox={vb} />
    </div>
  );
}
