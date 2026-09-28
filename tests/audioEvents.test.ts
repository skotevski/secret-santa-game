import { describe, expect, it } from 'vitest';
import { nextCountdownBeep } from '../src/client/audio/useCountdownAudio';
import { wheelTickOffsets } from '../src/client/audio/useWheelAudio';

describe('wheelTickOffsets', () => {
  it('returns nothing for zero ticks', () => {
    expect(wheelTickOffsets(0, 4000)).toEqual([]);
  });

  it('starts at 0 and ends before the spin completes, decelerating (later gaps are bigger)', () => {
    const offsets = wheelTickOffsets(10, 4000);
    expect(offsets).toHaveLength(10);
    expect(offsets[0]).toBe(0);
    expect(offsets.every((t) => t >= 0 && t < 4000)).toBe(true);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    const gaps = offsets.slice(1).map((t, i) => t - offsets[i]);
    // A decelerating wheel: later gaps between ticks are at least as big as earlier ones.
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThanOrEqual(gaps[i - 1]);
  });
});

describe('nextCountdownBeep', () => {
  it('stays silent more than 3 seconds out', () => {
    expect(nextCountdownBeep(3400, null)).toEqual({ beep: null, second: null });
  });

  it('beeps 3 exactly once even across several calls at the same second', () => {
    let last: number | null = null;
    const first = nextCountdownBeep(2900, last);
    last = first.second;
    expect(first.beep).toEqual({ kind: 'tick', second: 3 });
    const second = nextCountdownBeep(2850, last);
    expect(second.beep).toBeNull();
    expect(second.second).toBe(3);
  });

  it('walks 3 -> 2 -> 1 -> GO without skipping or repeating', () => {
    let last: number | null = null;
    const seq: (number | string | null)[] = [];
    const samples = [2900, 1900, 900, 0, -50];
    for (const msLeft of samples) {
      const { beep, second } = nextCountdownBeep(msLeft, last);
      last = second;
      seq.push(beep ? (beep.kind === 'go' ? 'go' : beep.second) : null);
    }
    expect(seq).toEqual([3, 2, 1, 'go', null]);
  });

  it('never beeps for anything past 3 seconds out', () => {
    expect(nextCountdownBeep(5000, null)).toEqual({ beep: null, second: null });
  });

  it('fires GO exactly once at zero/negative time remaining', () => {
    const go = nextCountdownBeep(0, 1);
    expect(go.beep).toEqual({ kind: 'go' });
    const again = nextCountdownBeep(-10, go.second);
    expect(again.beep).toBeNull();
  });
});
