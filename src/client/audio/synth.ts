/**
 * Small synthesis helpers shared by `sfx.ts` and `music.ts`: a plain enveloped oscillator ("tone"),
 * a filtered noise burst (for rattles, shakers and hi-hats), and a low thump (for a kick drum). Kept
 * generic and reusable rather than duplicated per-sound, since every sound in this game is synthesised
 * from oscillators/noise, not sample files.
 */

export function noteFreq(semitonesFromA4: number): number {
  return 440 * Math.pow(2, semitonesFromA4 / 12);
}

let noiseBufferCache: AudioBuffer | null = null;
function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) return noiseBufferCache;
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noiseBufferCache = buf;
  return buf;
}

export interface ToneOpts {
  freq: number;
  type?: OscillatorType;
  start: number;
  duration: number;
  /** Peak gain (linear, roughly 0..0.4 keeps things cartoony rather than harsh). */
  peak?: number;
  attack?: number;
  release?: number;
  /** Optional pitch bend: ramps from `freq` to this by `duration`. */
  endFreq?: number;
}

/** A short, soft-edged oscillator note: linear attack in, held, then ramped out — never a hard click. */
export function tone(ctx: AudioContext, dest: AudioNode, opts: ToneOpts): void {
  const { freq, type = 'sine', start, duration, peak = 0.25, attack = 0.01, release = 0.1, endFreq } = opts;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(1, freq), start);
  if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + duration);
  const gain = ctx.createGain();
  const releaseStart = Math.max(start + attack, start + duration - release);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.setValueAtTime(peak, releaseStart);
  gain.gain.linearRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(dest);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

export interface NoiseOpts {
  start: number;
  duration: number;
  peak?: number;
  filterFreq?: number;
  filterType?: BiquadFilterType;
  q?: number;
}

/** A filtered burst of noise: a rattle, a shaker tick, a hi-hat, depending on the filter settings. */
export function noiseBurst(ctx: AudioContext, dest: AudioNode, opts: NoiseOpts): void {
  const { start, duration, peak = 0.2, filterFreq = 3000, filterType = 'bandpass', q = 1 } = opts;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filt = ctx.createBiquadFilter();
  filt.type = filterType;
  filt.frequency.value = filterFreq;
  filt.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.02, duration / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  src.connect(filt).connect(gain).connect(dest);
  src.start(start);
  src.stop(start + duration + 0.02);
}

/** A soft low kick/thump: a sine that drops in pitch fast, for light board-music percussion. */
export function kick(ctx: AudioContext, dest: AudioNode, start: number, peak = 0.3): void {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150, start);
  osc.frequency.exponentialRampToValueAtTime(42, start + 0.12);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
  osc.connect(gain).connect(dest);
  osc.start(start);
  osc.stop(start + 0.2);
}
