// The marks on the ground that lead to the followed task go down the road, start before the player's feet and end at the place.
import { describe, expect, it } from 'vitest';
import { generateWorld } from '../../src/world/generate';
import { Lead, wayFrom } from '../../src/player/lead';
import type { NavApi } from '../../src/agents/types';

const world = generateWorld('signs', { sparse: true });
// (the real one too gives the turns to come, not the start: the marks once began at the first turn, 50 m off)
const nav = { findPath: (_a: object, b: object) => [b] } as unknown as NavApi;
const total = (p: ReadonlyArray<{ x: number; z: number }>): number => p.reduce((n, q, i) => n + (i ? Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0);

describe('the way to the followed task', () => {
  it('goes on along the road he stands on, not back to its beginning', () => {
    let n = 0;
    for (const rd of world.roads) {
      if (rd.points.length < 12 || rd.to < 0) continue;
      const k = Math.floor(rd.points.length / 2), at = rd.points[k], to = world.settlements[rd.to];
      const end = rd.points[rd.points.length - 1];
      if (Math.hypot(end.x - to.x, end.z - to.z) > 80) continue;
      const w = wayFrom(world, at, to);
      expect(total(w)).toBeLessThan(total(rd.points.slice(k)) * 1.3 + 120);
      n++;
    }
    expect(n).toBeGreaterThan(3);
  });

  it('is laid afresh as he walks, and is gone when he is there', () => {
    const l = new Lead(world, () => nav), s = world.settlements[0], at = { x: s.x + 60, z: s.z };
    l.tick(1, at, { x: s.x, z: s.z });
    expect(l.view.n).toBeGreaterThan(10);
    expect(Math.hypot(l.view.marks[0] - at.x, l.view.marks[1] - at.z)).toBeLessThan(4);
    const v = l.view.version;
    l.tick(1, { x: s.x + 30, z: s.z }, { x: s.x, z: s.z });
    expect(l.view.version).toBeGreaterThan(v);
    l.tick(1, { x: s.x + 2, z: s.z }, { x: s.x, z: s.z });
    expect(l.view.n).toBe(0);
    l.tick(1, at, null);
    expect(l.view.n).toBe(0);
  });

  it('brings him there: walking after the marks from another village arrives', () => {
    const from = world.settlements[0], to = world.settlements.find((q) => { const d = Math.hypot(q.x - from.x, q.z - from.z); return d > 500 && d < 2500; })!;
    const l = new Lead(world, () => nav), at = { x: from.x, z: from.z };
    let far = Math.hypot(to.x - at.x, to.z - at.z), steps = 0;
    while (Math.hypot(to.x - at.x, to.z - at.z) > 8 && steps++ < 3000) {
      l.tick(1, at, to);
      if (!l.view.n) break;
      const i = Math.min(1, l.view.n - 1);
      at.x = l.view.marks[i * 3]; at.z = l.view.marks[i * 3 + 1];
      far = Math.hypot(to.x - at.x, to.z - at.z);
    }
    expect(far).toBeLessThan(12);
  });
});
