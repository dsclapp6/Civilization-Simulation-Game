// The way of a plough team over a strip and the hours of its work (docs/WORKSHOPS.md §The plough team; src/sim/ploughing.ts).
import { describe, expect, it } from 'vitest';
import { angleDiff } from '../../src/core/math';
import { isHolyDay } from '../../src/sim/calendar';
import { furrowAt, furrowsCut, HEADLAND, landSpot, leaveOut, nearestWay, NOON, ploughHours, ploughLand, ploughSpans, spanProgress, type PloughLand } from '../../src/sim/ploughing';
import type { Strip } from '../../src/world/types';

const strip = (w: number, l: number, turn: number, flip = false): Strip => {
  const c = Math.cos(turn), s = Math.sin(turn);
  const at = (x: number, z: number) => ({ x: 500 + x * c + z * s, z: 300 - x * s + z * c });
  const p = [at(0, 0), at(w, 0), at(w, l), at(0, l)];
  return { id: 1, settlement: 0, field: 0, area: w * l, poly: flip ? [p[1], p[0], p[3], p[2]] : p } as unknown as Strip;
};
const lands: PloughLand[] = [];
for (const [w, l] of [[8.4, 56], [9.9, 70], [11.6, 92]]) for (const t of [0, 0.7, 2.6]) for (const f of [false, true]) lands.push(ploughLand(strip(w, l, t, f)));
const o = { x: 0, z: 0, yaw: 0, pass: 0, turning: false }, q = { ...o };

describe('the way of a plough team', () => {
  it('runs on without a break or a jerk, the heading always the way it goes, and stays on its own strip\'s length', () => {
    for (const L of lands) for (const side of [0, -0.56, 0.56]) {
      landSpot(L, 0, side, q);
      let step = 0, jerk = 0, slew = 0, lo = Infinity, hi = -Infinity;
      for (let s = 0.05; s < L.way + 5; s += 0.05) {
        landSpot(L, s, side, o);
        step = Math.max(step, Math.hypot(o.x - q.x, o.z - q.z));
        jerk = Math.max(jerk, Math.abs(angleDiff(q.yaw, o.yaw)));
        slew = Math.max(slew, Math.abs(angleDiff(Math.atan2(o.x - q.x, o.z - q.z), q.yaw + angleDiff(q.yaw, o.yaw) / 2)));
        const v = (o.x - L.x) * L.dx + (o.z - L.z) * L.dz;
        lo = Math.min(lo, v); hi = Math.max(hi, v);
        Object.assign(q, o);
      }
      expect(step).toBeLessThan(0.05 * (1 + Math.abs(side) / 1.9) + 1e-6);
      expect(jerk).toBeLessThan(0.05 / 1.9 + 1e-6);
      if (side === 0) expect(slew).toBeLessThan(0.02);
      expect(lo).toBeGreaterThan(-0.2); expect(hi).toBeLessThan(L.length + 0.2);
    }
  });

  it('cuts every slice of the strip once, the first two against each other on either side of the middle, the plough throwing towards it', () => {
    for (const L of lands) {
      const lines = Array.from({ length: L.passes }, (_, k) => furrowAt(L, k)).sort((a, b) => a - b);
      lines.forEach((r, i) => expect(r).toBeCloseTo(-L.width / 2 + (i + 0.5) * L.slice, 6));
      for (let k = 0; k < L.passes; k++) {
        landSpot(L, L.starts[k] + L.cut / 2, 0, o); landSpot(L, L.starts[k] + L.cut / 2, 1, q);
        const r = (o.x - L.x) * L.rx + (o.z - L.z) * L.rz, r1 = (q.x - L.x) * L.rx + (q.z - L.z) * L.rz;
        expect(Math.abs(r1)).toBeLessThan(Math.max(1, Math.abs(r))); // a metre to his right is nearer the middle
        expect(furrowsCut(L, L.starts[k] + L.cut / 2)).toBeCloseTo(k + 0.5, 6);
        const v = (o.x - L.x) * L.dx + (o.z - L.z) * L.dz;
        expect(v).toBeCloseTo(HEADLAND + L.cut / 2, 4);
      }
      expect(L.passes % 2).toBe(0);
    }
  });

  it('may leave furrows out (the player\'s hours told in a minute) and starts where he stands', () => {
    const L = ploughLand(strip(9.9, 70, 0.4));
    const s = nearestWay(L, L.x + L.dx * 30, L.z + L.dz * 30, 0);
    expect(s).toBeCloseTo(30 - HEADLAND, 4);
    expect(L.passes).toBe(12);
    leaveOut(L, 0, 4); // (same way as the first: not from this end)
    expect(L.order.length).toBe(12);
    leaveOut(L, 0, 5);
    expect(L.order).toEqual([0, 5, 6, 7, 8, 9, 10, 11]);
    landSpot(L, L.cut - 0.01, 0, q);
    for (let u = L.cut; u < L.starts[1] + 5; u += 0.05) { landSpot(L, u, 0, o); expect(Math.hypot(o.x - q.x, o.z - q.z)).toBeLessThan(0.07); Object.assign(q, o); }
    expect(furrowsCut(L, L.starts[1] + L.cut / 2)).toBeCloseTo(5.5, 6);
  });
});

describe('the hours of the work', () => {
  it('is a whole day\'s work wherever in the day the farm lands it, never by night, on a holy day or at the noon rest', () => {
    let n = 0;
    for (let flip = 32; flip < 48; flip += 1 / 24) {
      const spans = ploughSpans(flip);
      if (!spans.length) { expect(isHolyDay(Math.floor(flip)) || isHolyDay(Math.floor(flip) - 1)).toBe(true); continue; }
      n++;
      for (const [a, b] of spans) {
        expect(b).toBeGreaterThan(a); expect(b).toBeLessThanOrEqual(flip + 1e-9); expect(a).toBeGreaterThanOrEqual(flip - 1 - 1e-9);
        expect(isHolyDay(Math.floor(a))).toBe(false);
        const f0 = a - Math.floor(a), f1 = b - Math.floor(a);
        expect(f1 <= NOON[0] + 1e-9 || f0 >= NOON[1] - 1e-9).toBe(true);
      }
      expect(spanProgress(spans, spans[0][0])).toBe(0);
      expect(spanProgress(spans, flip)).toBeCloseTo(1, 6);
    }
    expect(n).toBeGreaterThan(200);
    const all = ploughHours(33).reduce((k, [a, b]) => k + b - a, 0) * 1800;
    // a dozen furrows of sixty metres and the turns: at an ox's walk
    for (const L of lands) { const v = L.way / all; expect(v).toBeGreaterThan(0.75); expect(v).toBeLessThan(1.25); }
  });
});
