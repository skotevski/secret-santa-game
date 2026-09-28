/**
 * The one shared Web Audio engine for the whole client: a single `AudioContext`, three gain buses
 * (master, music, sfx), persisted on/off + volume settings, and a tiny event log used to verify
 * (structurally, since nobody can "hear" a headless test) that the right sounds fire at the right
 * moments. Nothing here ever throws when Web Audio is unavailable (SSR, Vitest's Node environment,
 * a locked-down browser) or before a user gesture has unlocked the context — every entry point is a
 * no-op in that case.
 */

export interface AudioSettings {
  musicOn: boolean;
  sfxOn: boolean;
  /** Master volume, 0..1. */
  volume: number;
}

const STORAGE_KEY = 'audioSettings';
const DEFAULTS: AudioSettings = { musicOn: true, sfxOn: true, volume: 0.7 };

function loadSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      musicOn: typeof parsed.musicOn === 'boolean' ? parsed.musicOn : DEFAULTS.musicOn,
      sfxOn: typeof parsed.sfxOn === 'boolean' ? parsed.sfxOn : DEFAULTS.sfxOn,
      volume: typeof parsed.volume === 'number' && Number.isFinite(parsed.volume) ? Math.min(1, Math.max(0, parsed.volume)) : DEFAULTS.volume,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function saveSettings(s: AudioSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* private browsing, quota exceeded, or no localStorage at all: settings just won't persist */
  }
}

type Listener = (s: AudioSettings) => void;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private unlocked = false;
  private settings: AudioSettings = loadSettings();
  private listeners = new Set<Listener>();

  /** Lazily creates the context and its gain graph. Returns null (never throws) when unavailable. */
  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext | undefined =
      (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ??
      (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      const musicBus = ctx.createGain();
      const sfxBus = ctx.createGain();
      musicBus.connect(master);
      sfxBus.connect(master);
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.musicBus = musicBus;
      this.sfxBus = sfxBus;
      this.applyGains();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private applyGains() {
    if (!this.ctx || !this.master || !this.musicBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.volume, now, 0.05);
    this.musicBus.gain.setTargetAtTime(this.settings.musicOn ? 1 : 0, now, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfxOn ? 1 : 0, now, 0.05);
  }

  /** Call from a user gesture handler (a click, a tap). Safe to call many times. */
  unlock(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    this.unlocked = true;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getSettings(): AudioSettings {
    return this.settings;
  }

  update(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.applyGains();
    for (const l of this.listeners) l(this.settings);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Null until Web Audio is available and unlocked; every sound function must handle that. */
  getCtx(): AudioContext | null {
    return this.ctx;
  }
  getSfxBus(): GainNode | null {
    return this.sfxBus;
  }
  getMusicBus(): GainNode | null {
    return this.musicBus;
  }
  sfxEnabled(): boolean {
    return this.settings.sfxOn;
  }
  musicEnabled(): boolean {
    return this.settings.musicOn;
  }
}

/** One engine instance for the whole tab (TV or phone each have their own, since each is a separate page). */
export const engine = new AudioEngine();

/**
 * Verification aid: every named sound event is appended here (name + a rounded timestamp), capped so
 * a long soak run can't leak memory. Read from the console or a Playwright script as `window.__audioLog`.
 */
const LOG_CAP = 500;
export function logAudioEvent(name: string): void {
  try {
    const w = window as unknown as { __audioLog?: { name: string; t: number }[] };
    if (!w.__audioLog) w.__audioLog = [];
    w.__audioLog.push({ name, t: Math.round(performance.now()) });
    if (w.__audioLog.length > LOG_CAP) w.__audioLog.splice(0, w.__audioLog.length - LOG_CAP);
  } catch {
    /* no window (SSR, Vitest's Node environment) */
  }
}
