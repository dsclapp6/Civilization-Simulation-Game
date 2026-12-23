// The great cities each in its own ground (WorldGenOptions.greatCities; docs/WAR.md §The great cities).
import { describe, expect, it } from 'vitest';
import { cutHeight, onShelf, type Shelf } from '../../src/world/greatsites';
import { buildWorld } from '../../src/world/generate';
import { overlappingPlots, plotsOnRoads } from './helpers';

const ALL = { highland: true, moreVillages: true, greatCastles: true, famedCities: true, closedWalls: true } as const;

describe.each(['great-1', 'great-2'])('great cities (seed %s)', (seed) => {
  const w = buildWorld(seed, { ...ALL, greatCities: true });
  const cities = w.settlements.filter((s) => s.kind === 'city');

  it('a few stand on the water, one in a mountainside, some on the plain, and every one has a castle', () => {
    const n = (k: string): number => cities.filter((c) => c.setting === k).length;
    expect(cities.length).toBeGreaterThanOrEqual(8);
    expect(n('mountain')).toBe(1);
    expect(n('water')).toBeGreaterThanOrEqual(2);
    expect(n('plain')).toBeGreaterThanOrEqual(2);
    for (const c of cities) {
      const kinds = c.plots.map((i) => w.plots[i].kind);
      expect(kinds.some((k) => k === 'palace' || k.startsWith('keep')), c.name).toBe(true);
      expect(kinds.filter((k) => k === 'townhouse' || k === 'cottage').length, c.name).toBeGreaterThan(25);
      expect((c.gates ?? []).length, c.name).toBeGreaterThanOrEqual(1);
    }
  });

  it('a city on the water has the water at its walls and a dock', () => {
    for (const c of cities.filter((q) => q.setting === 'water' && w.kingdoms.some((k) => k.capital === q.id))) {
      let wet = 0;
      for (let a = 0; a < 48; a++) for (const r of [240, 320, 400]) if (w.waterSurfaceAt(c.x + Math.cos(a / 48 * Math.PI * 2) * r, c.z + Math.sin(a / 48 * Math.PI * 2) * r) !== null) { wet++; break; }
      expect(wet, c.name).toBeGreaterThanOrEqual(4);
      expect(c.port, c.name).toBe(true);
    }
  });

  it('the mountain city stands level under bare rock, with a road up to it', () => {
    const c = cities.find((q) => q.setting === 'mountain')!;
    const h0 = w.heightAt(c.x, c.z);
    let rough = 0, walls = 0;
    for (let a = 0; a < 64; a++) {
      const dx = Math.cos(a / 64 * Math.PI * 2), dz = Math.sin(a / 64 * Math.PI * 2);
      for (const r of [60, 140, 220, 280]) if (Math.abs(w.heightAt(c.x + dx * r, c.z + dz * r) - h0) > 1.5) rough++;
      if (w.heightAt(c.x + dx * 420, c.z + dz * 420) - h0 > 40) walls++;
    }
    expect(rough).toBeLessThan(8);
    expect(walls).toBeGreaterThanOrEqual(12);
    expect(w.roads.some((r) => (r.kind === 'highway' || r.kind === 'road') && r.points.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 60))).toBe(true);
  });

  it('nothing overlaps, and there are more villages than before', () => {
    // (the pieces of a wall lap where they must: walls.test.ts)
    const line = new Set(['wall', 'palisade', 'tower', 'gatehouse']);
    expect(overlappingPlots(w).filter(([a, b]) => !line.has(w.plots[a].kind) || !line.has(w.plots[b].kind))).toEqual([]);
    expect(plotsOnRoads(w).filter((i) => !line.has(w.plots[i].kind)).map((i) => w.plots[i].kind)).toEqual([]);
    const old = buildWorld(seed, ALL);
    const v = (x: typeof w): number => x.settlements.filter((s) => s.kind === 'village').length;
    expect(v(w)).toBeGreaterThan(v(old));
    expect(old.settlements.some((s) => s.setting)).toBe(false);
  });
});

describe('the shelf', () => {
  const s: Shelf = { x: 1000, z: 1000, r: 300, level: 100, seed: 1 };
  it('is level inside, goes up in steps behind and runs down in front', () => {
    expect(onShelf(s, 1000, 1100)).toBe(true);
    expect(cutHeight(s, 1000, 1100, 180)).toBe(100);
    expect(cutHeight(s, 1000, 1000 + 286, 190)).toBeLessThan(135);
    expect(cutHeight(s, 1000, 1000 + 345, 190)).toBeGreaterThan(125);
    expect(cutHeight(s, 1000, 1000 - 340, 60)).toBeGreaterThan(80);
    expect(cutHeight(s, 1000, 3000, 60)).toBe(60);
  });
  it('never leaves the ground higher than it was behind, or lower in front', () => {
    for (let r = 0; r < 520; r += 7) { expect(cutHeight(s, 1000 + r, 1000, 220)).toBeLessThanOrEqual(220); expect(cutHeight(s, 1000 + r, 1000, 20)).toBeGreaterThanOrEqual(20); }
  });
});
