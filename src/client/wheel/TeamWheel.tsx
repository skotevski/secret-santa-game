import { useRef } from 'react';
import { WHEEL_TURN_MS } from './useSpinReveal';

const R = 100;
const SLICE_COLORS = ['#ffc53d', '#3e8ef7', '#e5484d', '#30a46c', '#f76b15', '#8e4ec6'];
const FULL_TURNS = 5;

/** Cycles the palette, but never gives the last slice the same colour as the first one it touches. */
const sliceColor = (i: number, n: number) =>
  SLICE_COLORS[i === n - 1 && i % SLICE_COLORS.length === 0 ? 1 : i % SLICE_COLORS.length];

/** Point on the wheel's rim at `deg` clockwise from the top. */
const rim = (deg: number, r = R) => {
  const a = (deg * Math.PI) / 180;
  return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
};

/**
 * A prize wheel with one slice per name. When `landOn` changes to a new spin, it turns a few times and stops with
 * that name's slice under the pointer at the top.
 */
export function TeamWheel({ names, landOn }: { names: { id: string; name: string }[]; landOn: { spinId: number; playerId: string } | null }) {
  const n = names.length;
  const slice = n > 0 ? 360 / n : 360;
  const rotation = useRef(0);
  const lastSpinId = useRef<number | null>(null);

  if (landOn && landOn.spinId !== lastSpinId.current) {
    lastSpinId.current = landOn.spinId;
    const k = Math.max(0, names.findIndex((p) => p.id === landOn.playerId));
    // Land somewhere inside the slice, not dead centre, the same way on every screen.
    const jitter = ((((landOn.spinId * 9301 + 49297) % 233280) / 233280) - 0.5) * 0.6 * slice;
    const target = -((k + 0.5) * slice) + jitter;
    const extra = (((target - rotation.current) % 360) + 360) % 360;
    rotation.current += FULL_TURNS * 360 + extra;
  }
  const fontSize = n <= 6 ? 15 : n <= 12 ? 11 : 8;
  const maxChars = n <= 6 ? 12 : n <= 12 ? 10 : 8;

  return (
    <svg className="wheel" viewBox="-112 -118 224 232" role="img" aria-label="Team wheel" data-testid="wheel">
      <circle r={R + 7} className="wheel-rim" />
      <g
        className="wheel-spin"
        style={{
          transform: `rotate(${rotation.current}deg)`,
          transition: landOn ? `transform ${WHEEL_TURN_MS}ms cubic-bezier(0.12, 0.8, 0.2, 1)` : 'none',
        }}
      >
        {n === 0 && <circle r={R} className="wheel-empty" />}
        {n === 1 && <circle r={R} fill={SLICE_COLORS[0]} className="wheel-slice" />}
        {n > 1 &&
          names.map((p, i) => (
            <path
              key={p.id}
              className="wheel-slice"
              fill={sliceColor(i, n)}
              d={`M 0 0 L ${rim(i * slice)} A ${R} ${R} 0 ${slice > 180 ? 1 : 0} 1 ${rim((i + 1) * slice)} Z`}
            />
          ))}
        {names.map((p, i) => {
          const mid = (i + 0.5) * slice;
          // Names on the left half are turned round so none read upside down while the wheel is at rest.
          const flip = mid > 180;
          return (
            <g key={p.id} transform={`rotate(${flip ? mid + 90 : mid - 90})`}>
              <text className="wheel-name" x={(flip ? -1 : 1) * R * 0.58} y={fontSize * 0.35} fontSize={fontSize}>
                {[...p.name].length > maxChars ? `${[...p.name].slice(0, maxChars - 1).join('')}…` : p.name}
              </text>
            </g>
          );
        })}
      </g>
      <circle r={15} className="wheel-hub" />
      <path d="M -11 -116 L 11 -116 L 0 -94 Z" className="wheel-pointer" />
    </svg>
  );
}
