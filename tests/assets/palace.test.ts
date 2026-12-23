// The royal castle (docs/INTERIORS.md §The royal castle): its rooms, the throne room one walks to from the great door, and where the
// world puts it — only in worlds that ask for great castles, so a saved game's world is the one it was.
import { describe, expect, it } from 'vitest';
import { interiorPlan } from '../../src/assets/interiors/plan';
import { buildInterior } from '../../src/assets/interiors/model';
import { generateWorld } from '../../src/world/generate';

describe('the royal castle', () => {
  it('has a feasting hall, a throne room behind it, a kitchen with fires to cook at, and rooms above', () => {
    const p = interiorPlan('palace', 2, 'anglo', 0)!;
    const names = p.rooms.map((r) => r.name);
    for (const n of ['the feasting hall', 'the throne room', 'the great kitchen', 'the buttery', 'the armoury', 'the council chamber', 'the royal chamber', 'the guest chamber']) expect(names).toContain(n);
    const at = (n: string) => p.rooms.find((r) => r.name === n)!;
    const hall = at('the feasting hall'), throne = at('the throne room');
    expect(hall.ceil - hall.y).toBeGreaterThan(10);
    // the main door opens on the hall, and the arch in its far wall on the throne room
    expect(p.doors[p.main].z).toBeGreaterThan(hall.z1);
    expect(p.doors.some((d) => d.kind === 'arch' && d.w >= 3.5 && Math.abs(d.x) < 0.1)).toBe(true);
    const seat = p.spots.find((s) => s.room === throne.id && s.head)!;
    expect(seat.use).toBe('sit');
    expect(seat.y).toBeGreaterThan(throne.y + 0.2);
    expect(p.spots.filter((s) => s.room === throne.id && s.use === 'guard').length).toBeGreaterThanOrEqual(2);
    expect(p.spots.filter((s) => s.room === at('the great kitchen').id && s.use === 'cook').length).toBeGreaterThanOrEqual(3);
    expect(p.spots.filter((s) => s.room === hall.id && s.use === 'eat').length).toBeGreaterThanOrEqual(12);
    expect(buildInterior(p).body.triCount).toBeGreaterThan(2000);
  });

  it('stands in the cities of a new world, and in none of an older one', () => {
    const old = generateWorld('palace-1', { sparse: true });
    expect(old.plots.some((p) => p.kind === 'palace')).toBe(false);
    const w = generateWorld('palace-1', { sparse: true, greatCastles: true });
    const cities = w.settlements.filter((s) => s.kind === 'city');
    const withOne = cities.filter((c) => c.plots.some((i) => w.plots[i].kind === 'palace'));
    expect(withOne.length / cities.length).toBeGreaterThan(0.7);
    for (const c of withOne) {
      const near = c.plots.map((i) => w.plots[i]);
      const hall = near.find((q) => q.kind === 'palace')!;
      const keep = near.filter((q) => q.kind === 'keep_stone').some((q) => Math.hypot(q.x - hall.x, q.z - hall.z) < 90);
      expect(keep, c.name).toBe(true);
    }
  }, 60000);
});
