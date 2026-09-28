import { describe, expect, it } from 'vitest';
import { secondsPerStep, stepTime, trackForPhase } from '../src/client/audio/music';

describe('secondsPerStep', () => {
  it('splits a 4/4 bar evenly across the steps', () => {
    // 120 BPM: a beat is 0.5s, a bar (4 beats) is 2s, split across 16 steps is 0.125s each.
    expect(secondsPerStep(120, 16)).toBeCloseTo(0.125, 6);
  });

  it('scales with tempo', () => {
    expect(secondsPerStep(60, 16)).toBeCloseTo(0.25, 6);
    expect(secondsPerStep(240, 16)).toBeCloseTo(0.0625, 6);
  });

  it('scales with step resolution', () => {
    expect(secondsPerStep(120, 8)).toBeCloseTo(0.25, 6);
    expect(secondsPerStep(120, 32)).toBeCloseTo(0.0625, 6);
  });
});

describe('stepTime', () => {
  it('is the track start time for step 0', () => {
    expect(stepTime(10, 0, 120, 16)).toBeCloseTo(10, 6);
  });

  it('accumulates additively with no drift, matching a lookahead scheduler advancing one step at a time', () => {
    const bpm = 112;
    const stepsPerBar = 16;
    const step = secondsPerStep(bpm, stepsPerBar);
    let t = 5; // an arbitrary AudioContext.currentTime the track happened to start at
    for (let i = 0; i < 64; i++) {
      t = stepTime(t, 1, bpm, stepsPerBar);
    }
    // 64 steps forward should land exactly on 64 * step, however many times stepTime was called.
    expect(t).toBeCloseTo(5 + 64 * step, 6);
  });

  it('a whole bar of steps equals the bar duration', () => {
    const bpm = 100;
    const stepsPerBar = 16;
    let t = 0;
    for (let i = 0; i < stepsPerBar; i++) t = stepTime(t, 1, bpm, stepsPerBar);
    const barSeconds = (60 / bpm) * 4;
    expect(t).toBeCloseTo(barSeconds, 6);
  });
});

describe('trackForPhase', () => {
  it('plays the calm lobby track in the lobby', () => {
    expect(trackForPhase('lobby')).toBe('lobby');
  });

  it('plays the energetic track while a minigame is actually live', () => {
    expect(trackForPhase('minigameSubmissions')).toBe('energetic');
  });

  it('plays the board track for every other phase', () => {
    for (const phase of ['awaitRoll', 'starDecision', 'turnEnd', 'minigameInstructions', 'minigameResults', 'matchEnd'] as const) {
      expect(trackForPhase(phase)).toBe('board');
    }
  });
});
