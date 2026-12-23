import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createAssetLibrary } from '../../src/assets/library';
import { BUILDINGS, type BuildingKind } from '../../src/content/types';
import type { BuildingView } from '../../src/core/view';
import { createStubWorld } from '../../src/render/dev/stubWorld';
import { VillageClutter, clutterFor } from '../../src/render/vegetation/villageClutter';
import { Ground } from '../../src/world/types';

const world = createStubWorld('clutter-test');

/** Open grass near the first settlement, flat enough to build on. */
function plot(): { x: number; z: number } {
  const s = world.settlements[0];
  for (let r = 0; r < 4000; r += 40) {
    for (let a = 0; a < 6.28; a += 0.3) {
      const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      let ok = 0;
      for (let k = 0; k < 9; k++) {
        const px = x + ((k % 3) - 1) * 10, pz = z + (Math.floor(k / 3) - 1) * 10;
        const g = world.groundAt(px, pz);
        if ((g === Ground.Grass || g === Ground.Meadow) && Math.abs(world.heightAt(px, pz) - world.heightAt(x, z)) < 1.5) ok++;
      }
      if (ok === 9 && world.waterSurfaceAt(x, z) === null) return { x, z };
    }
  }
  throw new Error('no open plot in the stub world');
}
const P = plot();

function house(id: number, kind: BuildingKind, x: number, z: number, rot: number, extra: Partial<BuildingView> = {}): BuildingView {
  return { id, kind, level: 1, x, z, rot, culture: 'anglo', seed: id * 7, settlement: 0, construction: 1, damage: 0, onFire: false, occupied: true, ...extra };
}

/** Inside a building's footprint (grown by `m`)? */
function inside(b: BuildingView, x: number, z: number, m = 0): boolean {
  const def = BUILDINGS[b.kind];
  const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot), s = Math.sin(b.rot);
  return Math.abs(dx * c - dz * s) <= def.w / 2 + m && Math.abs(dx * s + dz * c) <= def.d / 2 + m;
}

describe('village clutter', () => {
  it('gathers a few things round a home, outside its walls and off the road, the same every time', () => {
    const homes = [house(1, 'cottage', P.x, P.z, 0.3), house(2, 'longhouse', P.x + 30, P.z + 4, -1.2), house(3, 'smithy', P.x - 25, P.z - 6, 2.0)];
    const blocked = (x: number, z: number) => homes.some((b) => inside(b, x, z, 0.15));
    let total = 0;
    for (const b of homes) {
      const items = clutterFor(world, b, blocked);
      expect(clutterFor(world, b, blocked), b.kind).toEqual(items);
      expect(items.length, b.kind).toBeGreaterThan(0);
      total += items.length;
      for (const it of items) {
        expect(inside(b, it.x, it.z, 0.15), `${b.kind} ${it.kind} inside`).toBe(false);
        // against the walls: within a few metres of the footprint
        expect(inside(b, it.x, it.z, 3), `${b.kind} ${it.kind} strayed`).toBe(true);
        expect([Ground.Road, Ground.Path, Ground.Cobbles, Ground.Field, Ground.Snow]).not.toContain(world.groundAt(it.x, it.z));
        expect(world.waterSurfaceAt(it.x, it.z)).toBeNull();
        expect(Math.abs(it.y - world.heightAt(it.x, it.z))).toBeLessThan(0.05);
      }
    }
    expect(total).toBeGreaterThanOrEqual(9);
    // churches, walls and the like gather none
    expect(clutterFor(world, house(4, 'church', P.x, P.z, 0), () => false)).toEqual([]);
  });

  it('draws the clutter of nearby finished homes only, and turns off', () => {
    const lib = createAssetLibrary();
    const c = new VillageClutter(world, lib);
    c.configure(80);
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    cam.position.set(P.x, world.heightAt(P.x, P.z) + 10, P.z);
    cam.lookAt(P.x + 10, world.heightAt(P.x, P.z), P.z);
    const done = house(1, 'cottage', P.x, P.z, 0.3);
    const going = [house(1, 'cottage', P.x, P.z, 0.3, { construction: 0.5 }), house(2, 'cottage', P.x + 400, P.z, 0)];
    // the road life and field edges round about (the targeted visual upgrade) are there whatever the houses
    c.setBuildings(going, 1);
    c.settle(cam);
    const base = c.instances;
    c.setBuildings([done], 2);
    c.settle(cam);
    const n = c.instances;
    expect(n).toBeGreaterThan(base);
    // a house still going up, or one far away, has nothing in its yard yet
    c.setBuildings(going, 3);
    c.settle(cam);
    expect(c.instances).toBe(base);
    c.setBuildings([done], 4);
    c.settle(cam);
    expect(c.instances).toBe(n);
    c.configure(0);
    expect(c.root.visible).toBe(false);
    c.dispose();
    lib.dispose();
  });
});
