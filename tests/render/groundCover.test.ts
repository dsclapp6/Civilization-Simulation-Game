import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createAssetLibrary } from '../../src/assets/library';
import { buildCoverGeometry } from '../../src/assets/vegetation/index';
import { createStubWorld } from '../../src/render/dev/stubWorld';
import { COVER_CELL, COVER_KINDS, COVER_STRIDE, GroundCover, coverCell } from '../../src/render/vegetation/groundCover';
import { CHUNK_SIZE, Ground, type ScatterItem } from '../../src/world/types';

const world = createStubWorld('cover-test');
const BARE: number[] = [Ground.Road, Ground.Path, Ground.Cobbles, Ground.Yard, Ground.Field, Ground.Snow];

/** A meadow near the first settlement (its own ground may be coast or town). */
function grassland(): { x: number; z: number } {
  const s = world.settlements[0];
  for (let r = 0; r < 4000; r += 40) {
    for (let a = 0; a < 6.28; a += 0.3) {
      const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      let ok = 0;
      for (let k = 0; k < 9; k++) {
        const g = world.groundAt(x + ((k % 3) - 1) * 30, z + (Math.floor(k / 3) - 1) * 30);
        if (g === Ground.Grass || g === Ground.Meadow) ok++;
      }
      if (ok >= 7) return { x, z };
    }
  }
  throw new Error('no grassland in the stub world');
}
const MEADOW = grassland();

function feetIn(cx: number, cz: number): ScatterItem[] {
  const x0 = cx * COVER_CELL, z0 = cz * COVER_CELL;
  return world.scatterInChunk(Math.floor(x0 / CHUNK_SIZE), Math.floor(z0 / CHUNK_SIZE))
    .filter((it) => it.x >= x0 && it.x < x0 + COVER_CELL && it.z >= z0 && it.z < z0 + COVER_CELL);
}

describe('ground cover', () => {
  it('kits are small swaying plants (turf and ferns on cards of painted blades, the rest real leaves)', () => {
    for (const k of COVER_KINDS) {
      const g = buildCoverGeometry(k);
      const n = g.getAttribute('position').count / 3;
      expect(n, k).toBeGreaterThan(0);
      expect(n, k).toBeLessThanOrEqual(k === 'flowers' ? 48 : 28);
      expect(!!g.getAttribute('uv'), k).toBe(k === 'grass' || k === 'tallgrass' || k === 'fern');
      expect(g.getAttribute('aSway'), k).toBeTruthy();
      expect(g.getAttribute('aLeaf'), k).toBeTruthy();
      g.dispose();
    }
  });

  it('lays grassland thickly and keeps off roads, yards, fields, water and buildings', () => {
    const s = MEADOW;
    const scx = Math.floor(s.x / COVER_CELL), scz = Math.floor(s.z / COVER_CELL);
    const under = (x: number, z: number) => Math.hypot(x - s.x, z - s.z) < 5;
    const bad: string[] = [];
    let plants = 0, grassy = 0;
    for (let dz = -10; dz <= 10; dz++) {
      for (let dx = -10; dx <= 10; dx++) {
        const cx = scx + dx, cz = scz + dz;
        const feet = feetIn(cx, cz);
        const a = coverCell(world, cx, cz, feet, under);
        if (dx === dz) expect(coverCell(world, cx, cz, feet, under)).toEqual(a);
        const g0 = world.groundAt((cx + 0.5) * COVER_CELL, (cz + 0.5) * COVER_CELL);
        if (g0 === Ground.Grass || g0 === Ground.Meadow) grassy++;
        a.forEach((arr, k) => {
          for (let i = 0; i < arr.length; i += COVER_STRIDE) {
            const x = arr[i], y = arr[i + 1], z = arr[i + 2];
            const g = world.groundAt(x, z);
            if (BARE.includes(g)) bad.push(`${COVER_KINDS[k]} on ground ${g} at ${x.toFixed(1)},${z.toFixed(1)}`);
            if (world.waterSurfaceAt(x, z) !== null) bad.push(`${COVER_KINDS[k]} in water`);
            if (under(x, z)) bad.push(`${COVER_KINDS[k]} under a building`);
            if (Math.abs(y - (world.heightAt(x, z) - 0.03)) > 1e-4) bad.push(`${COVER_KINDS[k]} off the ground`);
            plants++;
          }
        });
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(grassy).toBeGreaterThan(20);
    // a grassy 8 m cell holds dozens of plants (the world scatter has about one tuft in it)
    expect(plants / grassy).toBeGreaterThan(80);
  });

  it('fills its radius round the camera, fades out at the edge and lets buildings clear it', () => {
    const lib = createAssetLibrary();
    const cover = new GroundCover(world, lib);
    cover.configure(36);
    const { x, z } = MEADOW;
    const cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.3, 3000);
    cam.position.set(x, world.heightAt(x, z) + 6, z);
    cam.lookAt(x + 20, world.heightAt(x + 20, z), z);
    cam.updateMatrixWorld();
    cover.settle(cam);
    const n = cover.instances;
    expect(n).toBeGreaterThan(500);
    const fade = (lib.groundCover!('grass').material as THREE.Material).userData.lodFade.value as THREE.Vector4;
    expect(fade.w).toBe(36);
    expect(fade.z).toBeLessThan(36);
    // a big building in front of the camera: the cells under it are laid out again without it
    cover.setBuildings([{ id: 1, kind: 'manor_house', level: 1, x: x + 12, z, rot: 0, culture: 'anglo', seed: 1, settlement: world.settlements[0].id, construction: 1, damage: 0, onFire: false, occupied: true }], 1);
    cover.settle(cam);
    expect(cover.instances).toBeLessThan(n);
    cover.configure(0);
    expect(cover.root.visible).toBe(false);
    cover.dispose();
    lib.dispose?.();
  });
});
