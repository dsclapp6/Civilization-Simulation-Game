// The saddlebags (docs/HERO.md §Saddlebags): goods and spare harness go from his back to hers, by weight, only when she is beside him.
import { describe, expect, it } from 'vitest';
import { Packs, type PackSave } from '../../src/sim/wilds/packs';
import { GOODS } from '../../src/sim/economy/data';
import type { Simulation } from '../../src/sim/sim';
import type { Wave3Deps } from '../../src/sim/wave3deps';

function rig(save: PackSave, near = true) {
  const me = { id: 1, household: 7, inventory: { stone: 2, ale: 3 } as Record<string, number> };
  const gear = [{ uid: 4, name: 'Spear', kg: 2, worn: false }, { uid: 5, name: 'Mail', kg: 14, worn: false }, { uid: 6, name: 'Sword', kg: 1.5, worn: true }];
  const inventory = () => ({ weight: Object.entries(me.inventory).reduce((w, [k, n]) => w + (GOODS[k]?.weight ?? 0) * n, 0), capacity: 47, equipment: {} });
  const sim = {
    state: { persons: new Map([[1, me]]), run: { playerId: 1 }, touch: () => {} },
    services: { hero: { active: () => true, gear: () => gear, burden: () => ({ worn: 1.5, spare: 16 }), mount: () => ({}) } },
  } as unknown as Simulation;
  const deps = { economy: { inventory }, player: { body: () => ({ x: 0, z: 0, yaw: 0 }) }, zone: { animals: () => [{ kind: 'horse', owner: 7, x: near ? 2 : 60, z: 0 }] } } as unknown as Wave3Deps;
  return { me, packs: new Packs(sim, deps, () => save, () => {}), save };
}

describe('saddlebags', () => {
  it('goods and harness go over and come back, and the weight goes with them', () => {
    const t = rig({ load: {} });
    expect(t.packs.shut()).toBeNull();
    const before = t.packs.view();
    expect(t.packs.move('good:stone', 'horse', 2).ok).toBe(true);
    expect(t.packs.move('gear:5', 'horse').ok).toBe(true);
    const v = t.packs.view();
    expect(v.kgMine).toBeCloseTo(before.kgMine - 24 - 14, 3);
    expect(v.kgHers).toBeCloseTo(38, 3);
    expect(v.paceMine).toBeGreaterThan(before.paceMine);
    expect(v.paceHers).toBeLessThan(before.paceHers);
    expect(t.packs.has(5)).toBe(true);
    expect(v.hers.map((r) => r.name)).toEqual(expect.arrayContaining(['Mail']));
    expect(t.packs.move('gear:5', 'man').ok).toBe(true);
    expect(t.packs.move('good:stone', 'man').ok).toBe(true);
    expect(t.me.inventory.stone).toBe(1);
  });
  it('what he wears stays on him, and she can be too full', () => {
    const t = rig({ load: { stone: 8 } }), mine = t.packs.view().mine.map((r) => r.id);
    expect(mine).toContain('gear:4');
    expect(mine).not.toContain('gear:6');
    expect(t.packs.move('gear:6', 'horse').ok).toBe(false);
    expect(t.packs.move('good:stone', 'horse').reason).toMatch(/bear no more/);
  });
  it('out of reach the bags are shut', () => {
    const t = rig({ load: {} }, false);
    expect(t.packs.shut()).toMatch(/not beside you/);
    expect(t.packs.move('good:stone', 'horse').ok).toBe(false);
  });
  it('an older save with all the harness on her keeps it there', () => {
    const t = rig({ load: {}, spare: true });
    expect(t.packs.has(4) && t.packs.has(5)).toBe(true);
    expect(t.save.spare).toBeUndefined();
    expect(t.packs.onHim()).toBeCloseTo(0, 3);
  });
});
