// Every village has a wood in walking distance (world/fields.ts plantWoods), and nothing else of the land is moved by it.
import { describe, expect, it } from 'vitest';
import { buildWorld } from '../../src/world/generate';

const base = { sparse: true, highland: true, moreVillages: true, castleLands: true } as const;

describe('the wood by the village', () => {
  const w = buildWorld('woods-1', { ...base, nearWoods: true }), old = buildWorld('woods-1', base);
  const near = (land: typeof w, s: { x: number; z: number; radius: number }, reach: number): boolean => {
    for (let r = s.radius + 80; r <= reach; r += 25) for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      if (land.forestAt(s.x + Math.sin(a) * r, s.z + Math.cos(a) * r) > 0.5) return true;
    }
    return false;
  };

  it('nine villages in ten have one within eight hundred metres, more than before', () => {
    const v = w.settlements.filter((s) => s.kind === 'village' || s.kind === 'hamlet');
    const now = v.filter((s) => near(w, s, 800)).length, was = v.filter((s) => near(old, s, 800)).length;
    expect(now).toBeGreaterThan(v.length * 0.9);
    expect(now).toBeGreaterThan(was);
  });

  it('the houses, roads and strips are where they were, and no tree stands on a strip', () => {
    expect(w.plots.length).toBe(old.plots.length);
    expect(w.strips.length).toBe(old.strips.length);
    for (let i = 0; i < w.plots.length; i += 37) expect(w.plots[i].x).toBe(old.plots[i].x);
    for (let i = 0; i < w.strips.length; i += 53) { const p = w.strips[i].poly[0], q = w.strips[i].poly[2]; expect(w.forestAt((p.x + q.x) / 2, (p.z + q.z) / 2)).toBe(0); }
  });
});
