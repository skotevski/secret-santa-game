/**
 * Procedural background music: three short, cleanly-looping step sequences (lobby / board / minigame)
 * played with a lookahead scheduler, so timing comes from `AudioContext.currentTime` rather than
 * `setInterval` drift. See https://web.dev/articles/audio-scheduling ("A Tale of Two Clocks") for the
 * pattern: a fast timer just checks whether it's time to *schedule* the next note a little ahead of
 * when it should actually sound, so a busy main thread never causes an audible stutter.
 *
 * `secondsPerStep`, `stepTime` and `trackForPhase` are pure and unit-tested directly; everything else
 * needs a live `AudioContext` and is exercised structurally (see `useTvAudio` and the event log).
 */
import type { Phase } from '../../shared/types';
import { engine } from './context';
import { kick, noteFreq, noiseBurst, tone } from './synth';

export type TrackName = 'lobby' | 'board' | 'energetic';

/** Which background track plays during a given phase. Pure, so it's trivially unit-testable. */
export function trackForPhase(phase: Phase): TrackName {
  if (phase === 'lobby') return 'lobby';
  if (phase === 'minigameSubmissions') return 'energetic';
  return 'board';
}

/** Seconds per sequencer step at a given tempo, assuming a 4/4 bar split into `stepsPerBar` steps. */
export function secondsPerStep(bpm: number, stepsPerBar: number): number {
  const secondsPerBar = (60 / bpm) * 4;
  return secondsPerBar / stepsPerBar;
}

/** Absolute `AudioContext` time a given step should play at, counting forward from when the track started. */
export function stepTime(trackStartTime: number, step: number, bpm: number, stepsPerBar: number): number {
  return trackStartTime + step * secondsPerStep(bpm, stepsPerBar);
}

type StepValue = number | null;
type PercValue = 'kick' | 'hat' | 'shaker' | null;

interface Track {
  name: TrackName;
  bpm: number;
  stepsPerBar: number;
  /** Declared loop length in bars, purely so the sequencer's own step counter wraps somewhere; the
   *  audible loop is whatever period the pattern arrays below repeat at (they may be shorter and
   *  simply repeat several times per declared loop — see `loop`). */
  bars: number;
  lead: (step: number) => StepValue;
  bass: (step: number) => StepValue;
  perc: (step: number) => PercValue;
}

/** Wraps a short motif so it repeats forever regardless of how long the caller's step counter runs. */
function loop<T>(motif: readonly T[]): (step: number) => T {
  return (step) => motif[((step % motif.length) + motif.length) % motif.length];
}

// A major pentatonic scale (C D E G A, then up an octave), as semitone offsets from A4 — bright and
// steel-drum-friendly since it has no dissonant intervals no matter how notes are combined.
const PENTA = [-9, -7, -5, -2, 0, 3, 5, 7, 10, 12];
const deg = (n: number) => noteFreq(PENTA[((n % PENTA.length) + PENTA.length) % PENTA.length] + 12 * Math.floor(n / PENTA.length));

// --- Board track: ~112 BPM tropical bounce. 2-bar (32-step, 16th-note grid) lead motif, walking bass
// on the beat, and a light kick/shaker so it stays "light percussion" rather than a full drum kit.
const boardLeadDegrees = [0, 2, 4, 2, 5, 4, 2, 0, 4, 5, 7, 5, 4, 2, 0, 2];
const boardLead = loop<StepValue>(
  Array.from({ length: 32 }, (_, i) => (i % 2 === 1 ? null : deg(boardLeadDegrees[(i / 2) % boardLeadDegrees.length]))),
);
const boardBass = loop<StepValue>([noteFreq(-33), null, null, null, noteFreq(-26), null, null, null, noteFreq(-33), null, null, null, noteFreq(-28), null, null, null]);
const boardPerc = loop<PercValue>(['kick', null, 'shaker', null, null, null, 'shaker', null, 'kick', null, 'shaker', null, null, null, 'shaker', null]);

// --- Lobby track: slow (~85 BPM), sparse pad-like lead, long bass notes, almost no percussion — calm
// background while players are still joining.
const lobbyLeadDegrees = [0, null, 4, null, 2, null, 5, null];
const lobbyLead = loop<StepValue>(lobbyLeadDegrees.map((d) => (d === null ? null : deg(d))));
const lobbyBass = loop<StepValue>([noteFreq(-33), null, null, null, null, null, null, null, noteFreq(-28), null, null, null, null, null, null, null]);
const lobbyPerc = loop<PercValue>([null, null, null, null, 'shaker', null, null, null]);

// --- Energetic (minigame) track: faster (~128 BPM), busier staccato lead and a fuller light beat, to
// feel more urgent during a live minigame without turning into a wall of noise.
const energeticLeadDegrees = [0, 4, 7, 4, 2, 7, 5, 4, 0, 5, 9, 5, 7, 4, 2, 0];
const energeticLead = loop<StepValue>(energeticLeadDegrees.map((d) => deg(d)));
const energeticBass = loop<StepValue>([noteFreq(-33), null, noteFreq(-33), null, noteFreq(-26), null, noteFreq(-26), null]);
const energeticPerc = loop<PercValue>(['kick', 'hat', 'shaker', 'hat', 'kick', 'hat', 'shaker', 'hat']);

const TRACKS: Record<TrackName, Track> = {
  board: { name: 'board', bpm: 112, stepsPerBar: 16, bars: 8, lead: boardLead, bass: boardBass, perc: boardPerc },
  lobby: { name: 'lobby', bpm: 85, stepsPerBar: 8, bars: 8, lead: lobbyLead, bass: lobbyBass, perc: lobbyPerc },
  energetic: { name: 'energetic', bpm: 128, stepsPerBar: 16, bars: 8, lead: energeticLead, bass: energeticBass, perc: energeticPerc },
};

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_S = 0.15;
const CROSSFADE_S = 0.8;

/** Runs one track's lookahead scheduler into its own gain node, so it can be independently faded. */
class TrackPlayer {
  private ctx: AudioContext;
  private trackGain: GainNode;
  private track: Track;
  private nextStepTime: number;
  private currentStep = 0;
  private totalSteps: number;
  private timerId: ReturnType<typeof setInterval>;

  constructor(ctx: AudioContext, dest: AudioNode, track: Track) {
    this.ctx = ctx;
    this.track = track;
    this.totalSteps = track.bars * track.stepsPerBar;
    this.trackGain = ctx.createGain();
    this.trackGain.gain.setValueAtTime(0, ctx.currentTime);
    this.trackGain.gain.linearRampToValueAtTime(1, ctx.currentTime + CROSSFADE_S);
    this.trackGain.connect(dest);
    this.nextStepTime = ctx.currentTime + 0.05;
    this.timerId = setInterval(() => this.tick(), LOOKAHEAD_MS);
  }

  private tick(): void {
    while (this.nextStepTime < this.ctx.currentTime + SCHEDULE_AHEAD_S) {
      this.scheduleStep(this.currentStep, this.nextStepTime);
      this.nextStepTime = stepTime(this.nextStepTime, 1, this.track.bpm, this.track.stepsPerBar);
      this.currentStep = (this.currentStep + 1) % this.totalSteps;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const dest = this.trackGain;
    const stepDur = secondsPerStep(this.track.bpm, this.track.stepsPerBar);
    const lead = this.track.lead(step);
    if (lead) tone(this.ctx, dest, { freq: lead, type: 'triangle', start: time, duration: stepDur * 0.92, peak: 0.11, attack: 0.006, release: stepDur * 0.5 });
    const bass = this.track.bass(step);
    if (bass) tone(this.ctx, dest, { freq: bass, type: 'sine', start: time, duration: stepDur * 3.5, peak: 0.14, attack: 0.008, release: stepDur * 1.5 });
    const perc = this.track.perc(step);
    if (perc === 'kick') kick(this.ctx, dest, time, 0.18);
    else if (perc === 'hat') noiseBurst(this.ctx, dest, { start: time, duration: 0.045, peak: 0.05, filterFreq: 9000, filterType: 'highpass', q: 0.6 });
    else if (perc === 'shaker') noiseBurst(this.ctx, dest, { start: time, duration: 0.09, peak: 0.045, filterFreq: 6000, q: 0.9 });
  }

  /** Fades this track out, then stops its scheduler once it's inaudible. */
  stop(fadeS = CROSSFADE_S): void {
    const now = this.ctx.currentTime;
    this.trackGain.gain.cancelScheduledValues(now);
    this.trackGain.gain.setValueAtTime(this.trackGain.gain.value, now);
    this.trackGain.gain.linearRampToValueAtTime(0.0001, now + fadeS);
    clearInterval(this.timerId);
    // The scheduler is already stopped (no more notes queued); just let already-scheduled notes ring out
    // and drop the reference. Nodes that already started clean themselves up once they finish.
  }
}

/** Owns "the currently playing background track" and crossfades between tracks on change. */
class MusicManager {
  private current: TrackPlayer | null = null;
  private currentName: TrackName | null = null;

  /** Starts `name` if it isn't already playing, crossfading out whatever was playing before. */
  play(name: TrackName): void {
    if (name === this.currentName) return;
    const ctx = engine.getCtx();
    const dest = engine.getMusicBus();
    const track = TRACKS[name];
    if (!ctx || !dest || !track) {
      // Not unlocked yet (or Web Audio unavailable): remember the intent isn't needed — the next
      // real phase change, or the unlock handler, calls `play` again with the current phase.
      return;
    }
    const old = this.current;
    this.current = new TrackPlayer(ctx, dest, track);
    this.currentName = name;
    old?.stop();
  }

  /** Stops all music (e.g. music muted). */
  stopAll(): void {
    this.current?.stop(0.3);
    this.current = null;
    this.currentName = null;
  }

  currentTrack(): TrackName | null {
    return this.currentName;
  }
}

export const music = new MusicManager();
