import { describe, expect, it } from 'vitest';
import { bestOffset, sampleOffset } from '../src/client/clock';

describe('clock sync maths', () => {
  it('estimates zero offset for a symmetric round trip against a clock in perfect sync', () => {
    // t0=100 (client sends), 10ms out, server (in sync) reads 110 on receipt, 10ms back, t3=120.
    const sample = sampleOffset(100, 110, 120);
    expect(sample.rtt).toBe(20);
    expect(sample.offset).toBe(0); // the server's clock agrees with the client's at every point in the trip
  });

  it('estimates a positive offset when the server clock is ahead', () => {
    // Server is 500ms ahead. Round trip is 40ms (20ms out, 20ms back), so at t0+20 the server should read t0+520.
    const sample = sampleOffset(1000, 1520, 1040);
    expect(sample.rtt).toBe(40);
    expect(sample.offset).toBe(500);
  });

  it('estimates a negative offset when the server clock is behind', () => {
    const sample = sampleOffset(1000, 480, 1040); // server reads 480 when the client's clock reads ~1020
    expect(sample.rtt).toBe(40);
    expect(sample.offset).toBe(-540);
  });

  it('never reports a negative RTT even if clocks or timers misbehave', () => {
    const sample = sampleOffset(1000, 1000, 900); // t3 before t0: shouldn't happen, but must not blow up
    expect(sample.rtt).toBe(0);
  });

  it('bestOffset picks the sample with the lowest round-trip time', () => {
    const samples = [
      { offset: 10, rtt: 80 }, // noisy sample: more one-way-delay uncertainty
      { offset: 3, rtt: 12 }, // the tightest round trip: most trustworthy
      { offset: 25, rtt: 200 },
    ];
    expect(bestOffset(samples)).toBe(3);
  });

  it('bestOffset is 0 with no samples (e.g. every ping timed out)', () => {
    expect(bestOffset([])).toBe(0);
  });
});
