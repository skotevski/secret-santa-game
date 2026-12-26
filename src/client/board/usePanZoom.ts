import { useRef, useState, type PointerEvent, type RefObject } from 'react';
import { panCamera, zoomCamera, type CameraRect } from './cameraMath';

/** One step of the + and − buttons. */
export const ZOOM_STEP = 1.35;

/** Drag to pan and pinch to zoom, for a board shown on a phone. Spread `handlers` on the element that holds it. */
export function usePanZoom(initial: CameraRect): {
  camera: CameraRect;
  setCamera: (next: CameraRect | ((camera: CameraRect) => CameraRect)) => void;
  zoom: (factor: number) => void;
  ref: RefObject<HTMLDivElement | null>;
  handlers: Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onPointerLeave', (e: PointerEvent) => void>;
} {
  const [camera, setCamera] = useState<CameraRect>(initial);
  const ref = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ mid: { x: number; y: number }; dist: number } | null>(null);

  const midDist = () => {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return { mid: pts[0] ?? { x: 0, y: 0 }, dist: 0 };
    const [a, b] = pts;
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const onPointerDown = (e: PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = midDist();
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const now = midDist();
    if (!g) {
      gesture.current = now;
      return;
    }
    const rect = ref.current?.getBoundingClientRect();
    const viewportW = rect?.width || 1;
    const viewportH = rect?.height || 1;
    const dxPx = now.mid.x - g.mid.x;
    const dyPx = now.mid.y - g.mid.y;
    const pinching = pointers.current.size === 2;
    setCamera((cam) => {
      let next = cam;
      if (dxPx || dyPx) next = panCamera(next, dxPx, dyPx, viewportW);
      if (pinching && g.dist > 0 && now.dist > 0) {
        const anchorPx = rect ? { x: now.mid.x - rect.left, y: now.mid.y - rect.top } : now.mid;
        next = zoomCamera(next, now.dist / g.dist, anchorPx, { w: viewportW, h: viewportH });
      }
      return next;
    });
    gesture.current = now;
  };
  const endPointer = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    gesture.current = pointers.current.size > 0 ? midDist() : null;
  };

  const zoom = (factor: number) => {
    const rect = ref.current?.getBoundingClientRect();
    const w = rect?.width || 1;
    const h = rect?.height || 1;
    setCamera((cam) => zoomCamera(cam, factor, { x: w / 2, y: h / 2 }, { w, h }));
  };

  return { camera, setCamera, zoom, ref, handlers: { onPointerDown, onPointerMove, onPointerUp: endPointer, onPointerCancel: endPointer, onPointerLeave: endPointer } };
}
