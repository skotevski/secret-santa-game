/**
 * Every named sound effect in the game, synthesised on the fly (oscillators + a filtered noise burst,
 * no asset files). Each exported function is a complete, cheap-to-call cue: it logs itself (so a
 * Playwright spy can verify the right sound fired at the right moment even though nobody can "hear"
 * a headless test), then — only if a context exists, is unlocked, and sfx aren't muted — schedules a
 * few short envelopes and returns immediately. A synthesis error never escapes to the caller: it would
 * be worse for a sound glitch to break a turn than to simply be silent.
 */
import { engine, logAudioEvent } from './context';
import { kick, noteFreq, noiseBurst, tone } from './synth';

function play(name: string, fn: (ctx: AudioContext, dest: GainNode) => void): void {
  logAudioEvent(name);
  const ctx = engine.getCtx();
  const dest = engine.getSfxBus();
  if (!ctx || !dest || !engine.sfxEnabled()) return;
  try {
    fn(ctx, dest);
  } catch {
    /* never let a synthesis glitch break gameplay */
  }
}

export const sfx = {
  /** The dice block spinning: a soft rattly noise sweep plus a few random ticks, ~0.7s. */
  diceRoll(): void {
    play('diceRoll', (ctx, dest) => {
      const start = ctx.currentTime;
      noiseBurst(ctx, dest, { start, duration: 0.65, peak: 0.12, filterFreq: 1400, q: 0.6 });
      for (let i = 0; i < 6; i++) {
        tone(ctx, dest, { freq: 480 + Math.random() * 220, type: 'square', start: start + i * 0.1, duration: 0.06, peak: 0.06, attack: 0.001, release: 0.04 });
      }
    });
  },
  /** The dice value reveal: one bright pop, pitched a little higher for a bigger roll. */
  diceReveal(value: number): void {
    play('diceReveal', (ctx, dest) => {
      tone(ctx, dest, { freq: 440 + value * 35, type: 'triangle', start: ctx.currentTime, duration: 0.22, peak: 0.22, attack: 0.004, release: 0.15 });
    });
  },
  /** One board hop: a tiny soft "boop". */
  hop(): void {
    play('hop', (ctx, dest) => {
      tone(ctx, dest, { freq: 300, type: 'sine', start: ctx.currentTime, duration: 0.08, peak: 0.12, attack: 0.002, release: 0.05, endFreq: 340 });
    });
  },
  /** Coin shower: a rising "bling" per coin (capped so a big minigame reward doesn't flood the mix). */
  coinGain(amount: number): void {
    play('coinGain', (ctx, dest) => {
      const n = Math.min(Math.max(amount, 1), 6);
      const start = ctx.currentTime;
      for (let i = 0; i < n; i++) {
        tone(ctx, dest, { freq: 700 + i * 90, type: 'sine', start: start + i * 0.08, duration: 0.18, peak: 0.2, attack: 0.002, release: 0.13 });
      }
    });
  },
  /** Coin loss: one descending sweep, not per-coin. */
  coinLoss(): void {
    play('coinLoss', (ctx, dest) => {
      tone(ctx, dest, { freq: 520, endFreq: 160, type: 'sawtooth', start: ctx.currentTime, duration: 0.38, peak: 0.18, attack: 0.01, release: 0.2 });
    });
  },
  /** Buying a star / the star relocating: a short four-note fanfare. */
  starBought(): void {
    play('starBought', (ctx, dest) => {
      const start = ctx.currentTime;
      [noteFreq(-9), noteFreq(-5), noteFreq(-2), noteFreq(3)].forEach((f, i) =>
        tone(ctx, dest, { freq: f, type: 'triangle', start: start + i * 0.11, duration: 0.4, peak: 0.24, attack: 0.005, release: 0.3 }),
      );
    });
  },
  /** One team-wheel tick as it spins past a name. */
  wheelTick(): void {
    play('wheelTick', (ctx, dest) => {
      tone(ctx, dest, { freq: 900, type: 'square', start: ctx.currentTime, duration: 0.03, peak: 0.1, attack: 0.001, release: 0.02 });
    });
  },
  /** The wheel landing on a name: a bright two-note "ding". */
  wheelDing(): void {
    play('wheelDing', (ctx, dest) => {
      const start = ctx.currentTime;
      tone(ctx, dest, { freq: 880, type: 'sine', start, duration: 0.5, peak: 0.26, attack: 0.005, release: 0.4 });
      tone(ctx, dest, { freq: 1318.5, type: 'sine', start: start + 0.05, duration: 0.45, peak: 0.18, attack: 0.005, release: 0.35 });
    });
  },
  /** A new turn begins: a small two-note chime. */
  turnChime(): void {
    play('turnChime', (ctx, dest) => {
      const start = ctx.currentTime;
      tone(ctx, dest, { freq: 660, type: 'sine', start, duration: 0.2, peak: 0.16, attack: 0.005, release: 0.14 });
      tone(ctx, dest, { freq: 880, type: 'sine', start: start + 0.09, duration: 0.22, peak: 0.16, attack: 0.005, release: 0.16 });
    });
  },
  /** End turn: a light click. */
  endTurn(): void {
    play('endTurn', (ctx, dest) => {
      tone(ctx, dest, { freq: 380, type: 'sine', start: ctx.currentTime, duration: 0.1, peak: 0.14, attack: 0.002, release: 0.07 });
    });
  },
  /** Minigame instructions appear: a bright three-note rise. */
  minigameStart(): void {
    play('minigameStart', (ctx, dest) => {
      const start = ctx.currentTime;
      [noteFreq(-9), noteFreq(-2), noteFreq(3)].forEach((f, i) =>
        tone(ctx, dest, { freq: f, type: 'triangle', start: start + i * 0.08, duration: 0.3, peak: 0.2, attack: 0.004, release: 0.2 }),
      );
    });
  },
  /** A 3-2-1 countdown beep (pitch rises as it gets closer to GO). */
  countdownBeep(secondsLeft: number): void {
    play('countdownBeep', (ctx, dest) => {
      const freq = secondsLeft <= 1 ? 620 : secondsLeft === 2 ? 540 : 470;
      tone(ctx, dest, { freq, type: 'square', start: ctx.currentTime, duration: 0.12, peak: 0.18, attack: 0.002, release: 0.08 });
    });
  },
  /** GO! */
  countdownGo(): void {
    play('countdownGo', (ctx, dest) => {
      tone(ctx, dest, { freq: 900, type: 'square', start: ctx.currentTime, duration: 0.3, peak: 0.26, attack: 0.002, release: 0.2 });
    });
  },
  /** Tap Frenzy's end-of-round whistle. */
  tapWhistle(): void {
    play('tapWhistle', (ctx, dest) => {
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1150, start);
      osc.frequency.linearRampToValueAtTime(1750, start + 0.15);
      osc.frequency.linearRampToValueAtTime(1150, start + 0.5);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.03);
      gain.gain.setValueAtTime(0.22, start + 0.45);
      gain.gain.linearRampToValueAtTime(0.0001, start + 0.55);
      osc.connect(gain).connect(dest);
      osc.start(start);
      osc.stop(start + 0.6);
    });
  },
  /** Minigame results: a team won coins. */
  minigameWin(): void {
    play('minigameWin', (ctx, dest) => {
      const start = ctx.currentTime;
      [noteFreq(-9), noteFreq(-5), noteFreq(-2), noteFreq(3), noteFreq(7)].forEach((f, i) =>
        tone(ctx, dest, { freq: f, type: 'triangle', start: start + i * 0.09, duration: 0.35, peak: 0.22, attack: 0.004, release: 0.24 }),
      );
    });
  },
  /** Minigame results: nobody answered, so no coins were awarded. */
  minigameNoWinner(): void {
    play('minigameNoWinner', (ctx, dest) => {
      tone(ctx, dest, { freq: 300, endFreq: 220, type: 'sine', start: ctx.currentTime, duration: 0.4, peak: 0.13, attack: 0.01, release: 0.28 });
    });
  },
  /** Final standings: a short victory jingle. */
  victory(): void {
    play('victory', (ctx, dest) => {
      const start = ctx.currentTime;
      [noteFreq(-9), noteFreq(-9), noteFreq(3), noteFreq(7), noteFreq(3), noteFreq(7), noteFreq(10)].forEach((f, i) =>
        tone(ctx, dest, { freq: f, type: 'triangle', start: start + i * 0.16, duration: 0.42, peak: 0.24, attack: 0.005, release: 0.28 }),
      );
      kick(ctx, dest, start, 0.15);
    });
  },
  // --- Phone-only cues: kept very short and cheap so rapid taps never bog down. ---
  /** A single Tap Frenzy tap. As short and cheap as possible; it may fire many times a second. */
  tap(): void {
    play('tap', (ctx, dest) => {
      tone(ctx, dest, { freq: 700, type: 'square', start: ctx.currentTime, duration: 0.035, peak: 0.14, attack: 0.001, release: 0.02 });
    });
  },
  /** Generic phone button feedback (Roll, End turn, Buy, Pass, Join). */
  buttonTap(): void {
    play('buttonTap', (ctx, dest) => {
      tone(ctx, dest, { freq: 520, type: 'sine', start: ctx.currentTime, duration: 0.06, peak: 0.14, attack: 0.002, release: 0.04 });
    });
  },
  /** "Your turn!" alert on a phone. */
  yourTurn(): void {
    play('yourTurn', (ctx, dest) => {
      const start = ctx.currentTime;
      tone(ctx, dest, { freq: 784, type: 'sine', start, duration: 0.18, peak: 0.2, attack: 0.004, release: 0.12 });
      tone(ctx, dest, { freq: 1046.5, type: 'sine', start: start + 0.1, duration: 0.22, peak: 0.2, attack: 0.004, release: 0.15 });
    });
  },
  /** This player's team gained coins. */
  coinUp(): void {
    play('coinUp', (ctx, dest) => {
      tone(ctx, dest, { freq: 700, type: 'sine', start: ctx.currentTime, duration: 0.14, peak: 0.13, attack: 0.002, release: 0.1 });
    });
  },
  /** This player's team lost coins. */
  coinDown(): void {
    play('coinDown', (ctx, dest) => {
      tone(ctx, dest, { freq: 480, endFreq: 240, type: 'sine', start: ctx.currentTime, duration: 0.22, peak: 0.13, attack: 0.002, release: 0.16 });
    });
  },
};
