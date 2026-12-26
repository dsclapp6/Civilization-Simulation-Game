// A castle lives off its own land (world/layout/castle.ts homeFarm; docs/WAR.md §What a castle is made of).
import { describe, expect, it } from 'vitest';
import { buildWorld } from '../../src/world/generate';
import { pointInPolygon } from '../../src/core/math';

const base = { sparse: true, highland: true, moreVillages: true, greatCastles: true, closedWalls: true, concentric: true } as const;

describe('what a castle is made of', () => {
  const w = buildWorld('lands-1', { ...base, castleLands: true });
  const castles = w.settlements.filter((s) => s.kind === 'castle');
  const plots = (sid: number) => w.plots.filter((p) => p.settlement === sid);

  it('kitchens and stores within the walls, cottages and a barn outside them, and fields', () => {
    expect(castles.length).toBeGreaterThan(2);
    let farms = 0, kitchens = 0, fields = 0;
    for (const c of castles) {
      const mine = plots(c.id), within = (p: { x: number; z: number }) => !!c.walls && pointInPolygon(p.x, p.z, c.walls);
      const homes = mine.filter((p) => p.kind === 'cottage');
      for (const h of homes) expect(within(h)).toBe(false);
      if (homes.length >= 2) farms++;
      if (mine.some((p) => p.kind === 'bakehouse' && within(p))) kitchens++;
      if (c.strips.length > 5) fields++;
    }
    expect(farms).toBeGreaterThan(castles.length * 0.6);
    expect(kitchens).toBeGreaterThan(castles.length * 0.5);
    expect(fields).toBeGreaterThan(castles.length * 0.4);
  });

  it('without the option the land is as it was', () => {
    const old = buildWorld('lands-1', base);
    for (const c of old.settlements.filter((s) => s.kind === 'castle')) expect(old.plots.some((p) => p.settlement === c.id && p.kind === 'cottage')).toBe(false);
  });
});
