import { useEffect, useState } from 'react';

/** Floating dice block: cycles numbers while spinning, then pops the rolled value. */
export function DiceBlock({ x, y, value, spinning, sides }: { x: number; y: number; value: number; spinning: boolean; sides: number }) {
  const [face, setFace] = useState(value);
  useEffect(() => {
    if (!spinning) return setFace(value);
    const id = setInterval(() => setFace((f) => (f % sides) + 1), 70);
    return () => clearInterval(id);
  }, [spinning, value, sides]);
  return (
    <g className="dice" style={{ transform: `translate(${x}px, ${y}px)` }} data-testid="dice-block">
      <g className={spinning ? 'dice-bob' : 'dice-pop'}>
        <rect x={-34} y={-34} width={68} height={68} rx={14} className="dice-body" />
        <rect x={-26} y={-28} width={52} height={10} rx={5} className="dice-shine" />
        <text className="dice-face" y={16}>
          {face}
        </text>
      </g>
    </g>
  );
}
