// Walls without holes (WorldGenOptions.closedWalls; docs/WAR.md): a real gatehouse in every gate of a town, a city and a castle, and the
// curtain up against it on both sides. A world made before keeps the walls it had.
import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../../src/content/types';
import { innerWardGate } from '../../src/core/wards';
import { buildWorld } from '../../src/world/generate';
import type { Plot, Settlement } from '../../src/world/types';
import type { World } from '../../src/world/world';

const KINDS = new Set(['wall', 'palisade', 'tower', 'gatehouse']);
const works = (w: World, s: Settlement): Plot[] => s.plots.map((i) => w.plots[i]).filter((p) => KINDS.has(p.kind));

/** The longest step sideways from a gatehouse before some other work of the wall is met (m, up to 14). */
function hole(ps: readonly Plot[], g: Plot, side: number): number {
  const sin = Math.sin(g.rot), cos = Math.cos(g.rot);
  for (let k = 0.2; k < 14; k += 0.2) {
    const x = g.x + cos * side * (BUILDINGS.gatehouse.w / 2 + k), z = g.z - sin * side * (BUILDINGS.gatehouse.w / 2 + k);
    for (let o = -7; o <= 7; o += 0.5) {
      for (const p of ps) {
        if (p === g) continue;
        const dx = x + sin * o - p.x, dz = z + cos * o - p.z, c = Math.cos(p.rot), q = Math.sin(p.rot);
        if (Math.abs(dx * c - dz * q) <= BUILDINGS[p.kind].w / 2 && Math.abs(dx * q + dz * c) <= BUILDINGS[p.kind].d / 2) return k;
      }
    }
  }
  return 14;
}

describe('walls without holes', () => {
  it('every gate of a walled place has its gatehouse, with the wall up against it', () => {
    const w = buildWorld('walls-1', { sparse: true, highland: true, moreVillages: true, greatCastles: true, famedCities: true, closedWalls: true });
    let gates = 0, bare = 0, sides = 0, holes = 0;
    for (const s of w.settlements) {
      if (!s.walls || !s.gates?.length || (s.kind !== 'city' && s.kind !== 'town' && s.kind !== 'castle')) continue;
      const ps = works(w, s), houses = ps.filter((p) => p.kind === 'gatehouse');
      for (const g of s.gates) {
        gates++;
        // (a castle's gate is marked on the road before its gatehouse)
        const h = houses.find((p) => Math.hypot(p.x - g.x, p.z - g.z) < (s.kind === 'castle' ? 20 : 9));
        if (!h) { bare++; continue; }
        for (const side of [-1, 1]) { sides++; if (hole(ps, h, side) > 1.2) holes++; }
      }
    }
    expect(gates).toBeGreaterThan(12);
    expect(bare / gates).toBeLessThan(0.05);
    expect(holes / sides).toBeLessThan(0.05);
  }, 60000);

  it('is asked for: without the option a seed gives the world it always gave', () => {
    const a = buildWorld('walls-1', { sparse: true }), b = buildWorld('walls-1', { sparse: true, closedWalls: false });
    expect(b.plots.length).toBe(a.plots.length);
    expect(b.plots[b.plots.length - 1]).toEqual(a.plots[a.plots.length - 1]);
  }, 60000);

  it('a great castle stands in two rings, each closed, the outer gate before the inner one (concentric)', () => {
    const base = { sparse: true, highland: true, moreVillages: true, greatCastles: true, famedCities: true, closedWalls: true } as const;
    const w = buildWorld('walls-1', { ...base, concentric: true });
    let ringed = 0, sides = 0, holes = 0;
    const seen: string[] = [];
    for (const s of w.settlements) {
      if (s.kind !== 'castle') continue;
      const ps = works(w, s), houses = ps.filter((p) => p.kind === 'gatehouse');
      seen.push(`${s.name}: ${houses.length} gates, ${ps.filter((p) => p.kind === 'tower').length} towers, ${ps.filter((p) => p.kind === 'wall').length} walls`);
      if (houses.length < 2) continue;
      ringed++;
      const inner = innerWardGate(s.kind, s.x, s.z, houses), out = houses.find((h) => h.id !== inner)!, inn = houses.find((h) => h.id === inner)!;
      expect(Math.hypot(out.x - s.x, out.z - s.z)).toBeGreaterThan(Math.hypot(inn.x - s.x, inn.z - s.z) + 10);
      // (the road comes in at the outer gate, and the garrison's own door behind it is never the one that is stormed)
      expect(Math.hypot(out.x - s.gates![0].x, out.z - s.gates![0].z)).toBeLessThan(12);
      for (const h of houses) for (const side of [-1, 1]) { sides++; if (hole(ps, h, side) > 1.2) holes++; }
      expect(ps.filter((p) => p.kind === 'tower').length).toBeGreaterThan(15);
    }
    if (!ringed) console.log(seen.join('\n'));
    expect(ringed).toBeGreaterThan(0);
    expect(holes / sides).toBeLessThan(0.05);
  }, 60000);
});
