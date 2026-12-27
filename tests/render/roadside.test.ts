import { describe, expect, it } from 'vitest';
import { createStubWorld } from '../../src/render/dev/stubWorld';
import { fieldEdgesFor, roadsideFor } from '../../src/render/vegetation/villageClutter';
import { Ground } from '../../src/world/types';
import { PROP_KINDS } from '../../src/assets/props/props';
import { buildProp } from '../../src/assets/props/props';

const world = createStubWorld('roadside-test');
const OFF = new Set<number>([Ground.Road, Ground.Path, Ground.Cobbles, Ground.Field, Ground.Snow]);

describe('road life and field edges (the targeted visual upgrade)', () => {
  it('signposts, milestones, shrines and old fences stand beside the ways, never on them', () => {
    const count: Record<string, number> = {};
    const bad: string[] = [];
    for (const rd of world.roads) {
      const a = roadsideFor(world, rd);
      expect(roadsideFor(world, rd)).toEqual(a);
      for (const it of a) {
        count[it.kind] = (count[it.kind] ?? 0) + 1;
        if (OFF.has(world.groundAt(it.x, it.z))) bad.push(`${it.kind} on ground ${world.groundAt(it.x, it.z)}`);
        if (world.waterSurfaceAt(it.x, it.z) !== null) bad.push(`${it.kind} in water`);
        if (it.kind !== 'sign_arm' && Math.abs(it.y + 0.02 - world.heightAt(it.x, it.z)) > 1e-4) bad.push(`${it.kind} off the ground`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(count.signpost ?? 0).toBeGreaterThan(5);
    expect(count.milestone ?? 0).toBeGreaterThan(0);
    expect(count.lantern_post).toBeUndefined();
  });

  it('the open fields are edged with hedgerows or walls outside the strips, not between them', () => {
    let n = 0;
    const bad: string[] = [];
    for (const st of world.strips.slice(0, 400)) {
      for (const it of fieldEdgesFor(world, st)) {
        n++;
        expect(['hedgerow', 'field_wall']).toContain(it.kind);
        if (world.groundAt(it.x, it.z) === Ground.Field) bad.push(`${it.kind} in a field at ${it.x.toFixed(1)},${it.z.toFixed(1)}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(n).toBeGreaterThan(50);
  });

  it('the new props are listed and small', () => {
    for (const k of ['milestone', 'shrine', 'fence_broken', 'hedgerow', 'field_wall'] as const) {
      expect(PROP_KINDS).toContain(k);
      const { b } = buildProp(k, 1, 0);
      const g = b.toGeometry({});
      const tris = g ? g.getAttribute('position').count / 3 : 0;
      expect(tris, k).toBeGreaterThan(4);
      expect(tris, k).toBeLessThan(700);
    }
  });
});
