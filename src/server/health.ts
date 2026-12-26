import type { DeviceHealth, HealthReport, HealthSummary, MotionResult } from '../shared/match';
import type { PlayerId } from '../shared/types';

/** Answers kept per phone. At one probe every three seconds this covers the last half minute. */
const RECENT = 10;

/** Trial limits, to be tuned on real Wi-Fi. A phone saving power often takes 100-200 ms to answer. */
const FAIR = { typicalMs: 150, worstMs: 500, missed: 1 };
const POOR = { typicalMs: 400, worstMs: 1500, missed: 2 };

/** Turns round-trip times into one verdict. `null` is a probe nobody answered. */
export function summarise(samples: readonly (number | null)[]): HealthSummary | null {
  if (!samples.length) return null;
  const times = samples.filter((ms): ms is number => ms !== null).sort((a, b) => a - b);
  const typicalMs = Math.round(times[Math.floor(times.length / 2)] ?? 0);
  const worstMs = Math.round(times.at(-1) ?? 0);
  const missed = samples.length - times.length;
  const beyond = (limit: typeof FAIR) => typicalMs > limit.typicalMs || worstMs > limit.worstMs || missed >= limit.missed;
  return { quality: beyond(POOR) || !times.length ? 'poor' : beyond(FAIR) ? 'fair' : 'good', typicalMs, worstMs, missed, checks: samples.length };
}

/**
 * How well each phone's connection is doing. Kept in memory only: it never enters the save and never
 * affects the match.
 */
export class HealthMonitor {
  checking = false;
  private devices = new Map<PlayerId, { recent: (number | null)[] } & Omit<DeviceHealth, 'recent'>>();

  private device(id: PlayerId) {
    let d = this.devices.get(id);
    if (!d) this.devices.set(id, (d = { recent: [], check: null, drops: 0, motion: null }));
    return d;
  }

  probed(id: PlayerId, ms: number | null): void {
    const { recent } = this.device(id);
    recent.push(ms);
    if (recent.length > RECENT) recent.shift();
  }

  checked(id: PlayerId, samples: (number | null)[]): void {
    this.device(id).check = summarise(samples);
  }

  dropped(id: PlayerId): void {
    const d = this.device(id);
    d.drops++;
    d.recent = [];
  }

  motion(id: PlayerId, result: MotionResult): void {
    this.device(id).motion = result;
  }

  recent(id: PlayerId): HealthSummary | null {
    return summarise(this.devices.get(id)?.recent ?? []);
  }

  clear(): void {
    this.devices.clear();
    this.checking = false;
  }

  report(): HealthReport {
    return {
      checking: this.checking,
      devices: Object.fromEntries([...this.devices].map(([id, d]) => [id, { ...d, recent: summarise(d.recent) }])),
    };
  }
}
