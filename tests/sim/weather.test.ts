import { describe, expect, it } from 'vitest';
import { sampleWeather, spellOf } from '../../src/sim/weather';

const SEEDS = ['1thzm1t1', 'alpha', 'beta', 'gamma', 'delta', 'epsilon'];

describe('the weather of a year', () => {
  it('never snows outside winter, never rains and snows at once, and does not turn from one to the other within a day', () => {
    for (const seed of SEEDS) {
      let last = '', at = -9;
      for (let t = 0; t < 48; t += 1 / 96) {
        const w = sampleWeather(seed, t);
        expect(w.rain > 0 && w.snow > 0).toBe(false);
        const doy = t % 16;
        if (w.snow > 0) { expect(doy).toBeGreaterThanOrEqual(12); expect(w.temperature).toBeLessThan(1); }
        if (w.rain > 0.02) expect(w.temperature).toBeGreaterThan(1.5);
        const kind = w.rain > 0.02 ? 'rain' : w.snow > 0.02 ? 'snow' : '';
        if (kind) { if (last && last !== kind) expect(t - at).toBeGreaterThan(0.19); last = kind; at = t; }
      }
    }
  });
  it('clouds over before it falls, and changes slowly', () => {
    for (const seed of SEEDS) {
      let p = sampleWeather(seed, 0);
      p = { ...p };
      for (let t = 1 / 96; t < 32; t += 1 / 96) {
        const w = { ...sampleWeather(seed, t) };
        if (w.rain + w.snow > 0.05) expect(w.cloud).toBeGreaterThan(0.6);
        expect(Math.abs(w.cloud - p.cloud)).toBeLessThan(0.12);
        expect(Math.abs(w.rain - p.rain)).toBeLessThan(0.35);
        p = w;
      }
    }
  });
  it('has dry days in every season and wet ones too', () => {
    const wet = [0, 0, 0, 0];
    let n = 0, years = 0;
    for (const seed of SEEDS) for (let y = 0; y < 40; y++) { years++; for (let d = 0; d < 16; d++) if (spellOf(seed, y * 16 + d)) { wet[Math.floor(d / 4)]++; n++; } }
    const share = wet.map((w) => w / (years * 4));
    expect(share[1]).toBeLessThan(share[2]);
    for (const s of share) { expect(s).toBeGreaterThan(0.1); expect(s).toBeLessThan(0.6); }
    expect(n).toBeGreaterThan(0);
  });
});
