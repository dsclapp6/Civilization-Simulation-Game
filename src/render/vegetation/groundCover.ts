// Valheim pass: dense ground cover round the camera. Grass, tall grass, wildflowers, ferns and pebbles are laid per 8 m
// cell from the ground under them (meadow thick, heath tussocky, forest floor ferny, shingle stony; never on roads,
// yards, fields, water or under a building) and gathered at the feet of trees, rocks, stumps and logs, so woods read as
// groves with undergrowth rather than poles on a lawn. Render-only: the sim never sees it (nothing to fell or walk round).
// Deterministic per cell, built a few cells a frame, faded out at its radius by the kits' own dithered distance fade.
import * as THREE from 'three';
import type { AssetLibrary, CoverKind, InstancedKit } from '../../assets/types';
import { BUILDINGS } from '../../content/types';
import type { BuildingView } from '../../core/view';
import { CHUNK_SIZE, CHUNKS_PER_SIDE, Ground, onWorldSize, type ScatterItem, type ScatterKind, type WorldModel } from '../../world/types';

export const COVER_KINDS: readonly CoverKind[] = ['grass', 'tallgrass', 'flowers', 'fern', 'pebbles', 'clover', 'moss', 'reeds', 'outcrop'];
const K_GRASS = 0, K_TALL = 1, K_FLOWERS = 2, K_FERN = 3, K_PEBBLES = 4, K_CLOVER = 5, K_MOSS = 6, K_REEDS = 7, K_OUTCROP = 8;
/** Grounds a shore may grow reeds on (the rest of the shore gets pebbles). */
const REEDY = new Set<number>([Ground.Grass, Ground.Meadow, Ground.Marsh, Ground.Mud, Ground.ForestFloor, Ground.Heath, Ground.Moor]);
const SHINGLY = new Set<number>([Ground.Sand, Ground.Shingle, Ground.Dirt, Ground.Rock]);
/** Cell edge (m); a scatter chunk holds 8 × 8 cells. */
export const COVER_CELL = 8;
/** One candidate plant per STEP × STEP metres. */
const STEP = 0.66667;
const SUB = Math.round(COVER_CELL / STEP);
let CELLS_PER_SIDE = CHUNKS_PER_SIDE * (CHUNK_SIZE / COVER_CELL);
onWorldSize(() => { CELLS_PER_SIDE = CHUNKS_PER_SIDE * (CHUNK_SIZE / COVER_CELL); });

/** Chance per candidate of [grass, tall grass, flowers, fern, pebbles, clover, mossy stone] by ground id; grounds not listed stay bare. */
const MIX: Partial<Record<number, readonly [number, number, number, number, number, number, number]>> = {
  [Ground.Grass]: [0.8, 0.05, 0.03, 0, 0.015, 0.05, 0],
  [Ground.Meadow]: [0.74, 0.12, 0.08, 0, 0.01, 0.04, 0],
  [Ground.Heath]: [0.42, 0.3, 0.03, 0.04, 0.05, 0.01, 0.01],
  [Ground.Moor]: [0.26, 0.4, 0.02, 0.02, 0.05, 0, 0.02],
  [Ground.ForestFloor]: [0.18, 0.06, 0.01, 0.16, 0.02, 0.03, 0.05],
  [Ground.Dirt]: [0.06, 0.01, 0, 0, 0.05, 0.02, 0],
  [Ground.Mud]: [0.03, 0.04, 0, 0, 0.03, 0, 0],
  [Ground.Sand]: [0, 0.03, 0, 0, 0.05, 0, 0],
  [Ground.Shingle]: [0, 0, 0, 0, 0.16, 0, 0],
  [Ground.Rock]: [0.04, 0.02, 0, 0, 0.08, 0, 0.04],
  [Ground.Marsh]: [0.25, 0.5, 0, 0, 0, 0, 0],
};
/** Hard ground beside which the sward grows thick and tall (a verge): roads, paths, cobbles and yards. */
const VERGE = new Set<number>([Ground.Road, Ground.Path, Ground.Cobbles, Ground.Yard]);

/** Clumps gathered at the foot of scatter items: [count, inner, outer radius (× scale)]. */
const FOOT: Partial<Record<ScatterKind, readonly [number, number, number]>> = {
  oak: [6, 0.7, 2.4], beech: [6, 0.7, 2.4], ash: [5, 0.6, 2.0], birch: [4, 0.5, 1.6], willow: [6, 0.8, 2.4],
  pine: [5, 0.6, 2.0], spruce: [5, 0.7, 2.2], apple: [4, 0.5, 1.6], deadtree: [4, 0.5, 1.6],
  boulder: [7, 2.4, 3.2], crag: [7, 1.8, 2.8], slab: [8, 2.6, 3.9], rock_large: [5, 1.2, 1.8], rock_small: [3, 0.4, 0.7], stump: [3, 0.4, 0.8], log: [4, 0.4, 1.4],
  bush: [3, 0.8, 1.4], bramble: [3, 0.9, 1.5],
};
const TREE = new Set<ScatterKind>(['oak', 'beech', 'ash', 'birch', 'willow', 'pine', 'spruce', 'apple', 'deadtree']);

function hash(x: number, z: number, salt: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise on a `size` m lattice, 0..1: meadow sward thins into tussocks and back. */
function patch(x: number, z: number, size: number, salt: number): number {
  const gx = x / size, gz = z / size, ix = Math.floor(gx), iz = Math.floor(gz);
  let fx = gx - ix, fz = gz - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, salt), b = hash(ix + 1, iz, salt), c = hash(ix, iz + 1, salt), d = hash(ix + 1, iz + 1, salt);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Numbers per plant in CoverCellData: x, y, z, yaw, scale, and the lie of the ground under it (rise per metre along x and z). */
export const COVER_STRIDE = 7;

/** Plants of one cell, per kind (COVER_STRIDE numbers each). */
export type CoverCellData = number[][];

/** Footprint test for buildings (local box, padded): true when (x, z) lies under one. */
export type CoverBlocker = (x: number, z: number) => boolean;

/**
 * Lay out one cell (cell coords: x0 = cx * COVER_CELL). Pure and deterministic; `feet` are the scatter items standing
 * in the cell, `blocked` the building footprints.
 */
export function coverCell(world: WorldModel, cx: number, cz: number, feet: readonly ScatterItem[], blocked?: CoverBlocker): CoverCellData {
  const out: CoverCellData = COVER_KINDS.map(() => []);
  const x0 = cx * COVER_CELL, z0 = cz * COVER_CELL;
  const put = (k: number, x: number, z: number, salt: number): void => {
    if (world.waterSurfaceAt(x, z) !== null) return;
    if (blocked?.(x, z)) return;
    const s = k === K_FERN ? 0.5 + hash(cx, salt, 31) * 0.4 : k === K_PEBBLES || k === K_MOSS ? 0.7 + hash(cx, salt, 33) * 0.7
      : k === K_OUTCROP ? 0.8 + hash(cx, salt, 39) * 1.1 : 0.8 + hash(cz, salt, 35) * 0.45;
    // (a spray of turf a metre wide lies along its slope: level, its uphill half was buried and bare plates of ground showed)
    const h = world.heightAt(x, z), lie = (v: number): number => Math.max(-0.9, Math.min(0.9, (v - h) / 0.4));
    out[k].push(x, h - 0.03, z, hash(cz, salt, 37) * Math.PI * 2, s, lie(world.heightAt(x + 0.4, z)), lie(world.heightAt(x, z + 0.4)));
  };
  for (let j = 0; j < SUB; j++) {
    for (let i = 0; i < SUB; i++) {
      const salt = j * SUB + i;
      const x = x0 + (i + hash(cx * SUB + i, cz * SUB + j, 1)) * STEP;
      const z = z0 + (j + hash(cx * SUB + i, cz * SUB + j, 2)) * STEP;
      const g = world.groundAt(x, z);
      const mix = MIX[g];
      if (!mix) continue;
      const rr = hash(cx * SUB + i, cz * SUB + j, 5);
      // the shore (the targeted visual upgrade): water a step or two away gives reeds on soft ground, pebbles on hard
      if (world.waterSurfaceAt(x, z) === null && (world.waterSurfaceAt(x + 1.6, z) !== null || world.waterSurfaceAt(x - 1.6, z) !== null
        || world.waterSurfaceAt(x, z + 1.6) !== null || world.waterSurfaceAt(x, z - 1.6) !== null)) {
        if (REEDY.has(g) && rr < 0.42) { put(K_REEDS, x, z, salt * 7 + K_REEDS); continue; }
        if (SHINGLY.has(g) && rr < 0.36) { put(K_PEBBLES, x, z, salt * 7 + K_PEBBLES); continue; }
      }
      // rock breaking through where the slope is steep
      const h0 = world.heightAt(x, z);
      const slope = Math.hypot(world.heightAt(x + 0.8, z) - h0, world.heightAt(x, z + 0.8) - h0) / 0.8;
      if (slope > 0.7 && rr < 0.05 + (slope - 0.7) * 0.08) { put(K_OUTCROP, x, z, salt * 7 + K_OUTCROP); continue; }
      const f = world.forestAt(x, z);
      const n = patch(x, z, 7, 5);
      // a verge: thick, tall sward where the ground beside is a road, path, street or yard (never on it)
      const verge = VERGE.has(world.groundAt(x + 1.5, z)) || VERGE.has(world.groundAt(x - 1.5, z))
        || VERGE.has(world.groundAt(x, z + 1.5)) || VERGE.has(world.groundAt(x, z - 1.5));
      const vk = verge ? 1 : 0;
      const p0 = mix[K_GRASS] * (1 - 0.55 * f) * (0.7 + 0.5 * n) * (1 + 0.25 * vk);
      const p1 = mix[K_TALL] * (1 - 0.3 * f) * (0.25 + 1.5 * (1 - n)) + 0.16 * vk;
      const p2 = mix[K_FLOWERS] * (1 - 0.8 * f) * (patch(x, z, 11, 9) > 0.45 ? 1.6 : 0.3);
      const p3 = mix[K_FERN] + 0.22 * f;
      const p4 = mix[K_PEBBLES];
      // clover in patches, mossy stones where the wood is deepest
      const p5 = mix[K_CLOVER] * (patch(x, z, 5, 13) > 0.55 ? 2.2 : 0.2);
      const p6 = mix[K_MOSS] * (0.4 + 1.6 * f);
      let r = hash(cx * SUB + i, cz * SUB + j, 3);
      const ps = [p0, p1, p2, p3, p4, p5, p6];
      for (let k = 0; k < ps.length; k++) {
        if (r < ps[k]) { put(k, x, z, salt * 7 + k); break; }
        r -= ps[k];
      }
    }
  }
  // undergrowth at the feet of trees, rocks, stumps and logs
  for (let t = 0; t < feet.length; t++) {
    const it = feet[t];
    const foot = FOOT[it.kind];
    if (!foot) continue;
    const [count, inner, outer] = foot;
    const tree = TREE.has(it.kind);
    const f = tree ? world.forestAt(it.x, it.z) : 0;
    for (let q = 0; q < count; q++) {
      const salt = 1000 + t * 16 + q;
      const a = (q / count) * Math.PI * 2 + hash(it.id, q, 41) * 1.2;
      const d = (inner + (outer - inner) * hash(it.id, q, 43)) * it.scale;
      const x = it.x + Math.cos(a) * d, z = it.z + Math.sin(a) * d;
      if (!MIX[world.groundAt(x, z)]) continue;
      const r = hash(it.id, q, 47);
      const k = tree ? (f > 0.3 ? (r < 0.5 ? K_FERN : K_TALL) : r < 0.7 ? K_TALL : K_GRASS) : r < 0.55 ? K_GRASS : K_TALL;
      put(k, x, z, salt);
    }
  }
  return out;
}

interface Cell { data: CoverCellData; used: number }

/** Plants written into the buffers in one frame, about (64 bytes each). */
const PLANTS_A_FRAME = 2600;

export class GroundCover {
  readonly root = new THREE.Group();
  private radius = 0;
  private readonly cells = new Map<number, Cell>();
  private readonly feet = new Map<number, ScatterItem[][]>();
  private wanted: number[] = [];
  private readonly meshes: (THREE.InstancedMesh | null)[] = COVER_KINDS.map(() => null);
  private kits: InstancedKit[] | null = null;
  private lastCx = NaN;
  private lastCz = NaN;
  private lastSector = NaN;
  private dirty = false;
  private frame = 0;
  private buildVer = -1;
  /** Building footprints by cell: x, z, cos, sin, half width, half depth per building. */
  private fp = new Map<number, number[]>();

  constructor(private readonly world: WorldModel, private readonly assets: AssetLibrary) {
    this.root.name = 'ground-cover';
  }

  /** Radius (m) of the cover round the camera; 0 turns it off. */
  configure(radius: number): void {
    if (radius === this.radius) return;
    this.radius = radius;
    this.lastCx = NaN;
    this.root.visible = radius > 0;
    if (this.kits) for (const k of this.kits) (k.material as THREE.Material).userData.lodFade?.value.set(-2, -1, radius - 9, radius);
  }

  /** Building footprints keep the cover out of houses; cells whose buildings changed are laid out again. */
  setBuildings(list: readonly BuildingView[], version: number): void {
    if (version === this.buildVer) return;
    this.buildVer = version;
    const next = new Map<number, number[]>();
    for (const b of list) {
      const def = BUILDINGS[b.kind];
      if (!def) continue;
      const hw = def.w / 2 + 0.3, hd = def.d / 2 + 0.3, r = Math.hypot(hw, hd);
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      for (let cz = Math.floor((b.z - r) / COVER_CELL); cz <= Math.floor((b.z + r) / COVER_CELL); cz++) {
        for (let cx = Math.floor((b.x - r) / COVER_CELL); cx <= Math.floor((b.x + r) / COVER_CELL); cx++) {
          const key = cz * CELLS_PER_SIDE + cx;
          let arr = next.get(key);
          if (!arr) { arr = []; next.set(key, arr); }
          arr.push(b.x, b.z, c, s, hw, hd);
        }
      }
    }
    for (const key of [...this.cells.keys()]) {
      const a = this.fp.get(key), n = next.get(key);
      if ((a?.length ?? 0) !== (n?.length ?? 0) || (a && n && a.some((v, i) => v !== n[i]))) { this.cells.delete(key); this.dirty = true; }
    }
    this.fp = next;
  }

  get instances(): number {
    let n = 0;
    for (const m of this.meshes) n += m?.count ?? 0;
    return n;
  }

  update(camera: THREE.Camera, budgetMs: number): void {
    if (this.radius <= 0 || !this.assets.groundCover) return;
    this.frame++;
    const t0 = performance.now();
    if (!this.kits) {
      this.kits = COVER_KINDS.map((k) => this.assets.groundCover!(k));
      for (const k of this.kits) (k.material as THREE.Material).userData.lodFade?.value.set(-2, -1, this.radius - 9, this.radius);
    }
    const cp = camera.position;
    camera.getWorldDirection(_dir);
    const fl = Math.hypot(_dir.x, _dir.z);
    const fx = fl > 1e-3 ? _dir.x / fl : 0, fz = fl > 1e-3 ? _dir.z / fl : 0;
    const ccx = Math.floor(cp.x / COVER_CELL), ccz = Math.floor(cp.z / COVER_CELL);
    const sector = fl > 1e-3 ? Math.round(Math.atan2(fz, fx) / (Math.PI / 8)) : 99;
    if (ccx !== this.lastCx || ccz !== this.lastCz || sector !== this.lastSector) {
      this.lastCx = ccx; this.lastCz = ccz; this.lastSector = sector;
      this.wanted = this.wantedCells(cp.x, cp.z, fx, fz);
      this.dirty = true;
    }
    for (const key of this.wanted) {
      const c = this.cells.get(key);
      if (c) { c.used = this.frame; continue; }
      if (performance.now() - t0 > budgetMs) continue;
      this.cells.set(key, { data: this.layOut(key), used: this.frame });
      this.dirty = true;
    }
    if (this.dirty) { this.dirty = false; this.stale = (1 << COVER_KINDS.length) - 1; }
    // (a kind or two a frame: all of them at once is a megabyte written under the hands of the graphics card, and a hitch at every bend of the road)
    if (this.stale) this.gather(budgetMs > 1000 ? Infinity : PLANTS_A_FRAME);
    if (this.cells.size > this.wanted.length * 2 + 96) {
      const old = [...this.cells.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < old.length - this.wanted.length - 48; i++) this.cells.delete(old[i][0]);
    }
  }

  /** Lay out every wanted cell now (loading screens, tests). */
  settle(camera: THREE.Camera): void {
    this.lastCx = NaN;
    this.update(camera, 1e9);
  }

  dispose(): void {
    for (const m of this.meshes) { if (m) { this.root.remove(m); m.dispose(); } }
    this.meshes.fill(null);
    this.cells.clear();
    this.feet.clear();
  }

  private wantedCells(px: number, pz: number, fx: number, fz: number): number[] {
    const R = this.radius + COVER_CELL * 0.75;
    const out: { key: number; d: number }[] = [];
    const c0x = Math.floor((px - R) / COVER_CELL), c1x = Math.floor((px + R) / COVER_CELL);
    const c0z = Math.floor((pz - R) / COVER_CELL), c1z = Math.floor((pz + R) / COVER_CELL);
    for (let cz = Math.max(0, c0z); cz <= Math.min(CELLS_PER_SIDE - 1, c1z); cz++) {
      for (let cx = Math.max(0, c0x); cx <= Math.min(CELLS_PER_SIDE - 1, c1x); cx++) {
        const dx = (cx + 0.5) * COVER_CELL - px, dz = (cz + 0.5) * COVER_CELL - pz;
        const d = Math.hypot(dx, dz);
        if (d > R) continue;
        // well behind the camera: never on screen
        if (dx * fx + dz * fz < -(COVER_CELL * 0.75 + 8)) continue;
        out.push({ key: cz * CELLS_PER_SIDE + cx, d });
      }
    }
    out.sort((a, b) => a.d - b.d);
    return out.map((o) => o.key);
  }

  private layOut(key: number): CoverCellData {
    const cx = key % CELLS_PER_SIDE, cz = Math.floor(key / CELLS_PER_SIDE);
    const per = CHUNK_SIZE / COVER_CELL;
    const kx = Math.floor(cx / per), kz = Math.floor(cz / per), ck = kz * CHUNKS_PER_SIDE + kx;
    let buckets = this.feet.get(ck);
    if (!buckets) {
      buckets = Array.from({ length: per * per }, () => []);
      for (const it of this.world.scatterInChunk(kx, kz)) {
        if (!FOOT[it.kind]) continue;
        const bx = Math.min(per - 1, Math.max(0, Math.floor(it.x / COVER_CELL) - kx * per));
        const bz = Math.min(per - 1, Math.max(0, Math.floor(it.z / COVER_CELL) - kz * per));
        buckets[bz * per + bx].push(it);
      }
      if (this.feet.size > 24) this.feet.delete(this.feet.keys().next().value!);
      this.feet.set(ck, buckets);
    }
    const fp = this.fp.get(key);
    const blocked: CoverBlocker | undefined = fp ? (x, z) => {
      for (let i = 0; i < fp.length; i += 6) {
        const dx = x - fp[i], dz = z - fp[i + 1];
        if (Math.abs(dx * fp[i + 2] - dz * fp[i + 3]) <= fp[i + 4] && Math.abs(dx * fp[i + 3] + dz * fp[i + 2]) <= fp[i + 5]) return true;
      }
      return false;
    } : undefined;
    return coverCell(this.world, cx, cz, buckets[(cz - kz * per) * per + (cx - kx * per)], blocked);
  }

  /** The kinds whose instances must be laid out afresh (bits), and the one to go on from. */
  private stale = 0;
  private next = 0;

  private gather(most: number): void {
    const kits = this.kits!;
    let written = 0;
    for (let n = 0; n < COVER_KINDS.length && this.stale && written < most; n++) {
      const k = this.next;
      this.next = (k + 1) % COVER_KINDS.length;
      if (!(this.stale & (1 << k))) continue;
      this.stale &= ~(1 << k);
      let need = 0;
      for (const key of this.wanted) need += (this.cells.get(key)?.data[k].length ?? 0) / COVER_STRIDE;
      let mesh = this.meshes[k];
      if (!need) { if (mesh) mesh.count = 0; continue; }
      if (!mesh || mesh.instanceMatrix.count < need) {
        if (mesh) { this.root.remove(mesh); mesh.dispose(); }
        mesh = new THREE.InstancedMesh(kits[k].geometry, kits[k].material, Math.ceil(need * 1.5) + 64);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.name = `cover:${COVER_KINDS[k]}`;
        this.root.add(mesh);
        this.meshes[k] = mesh;
      }
      const m = mesh.instanceMatrix.array as Float32Array;
      let o = 0;
      for (const key of this.wanted) {
        const d = this.cells.get(key)?.data[k];
        if (!d) continue;
        for (let i = 0; i < d.length; i += COVER_STRIDE) {
          const c = Math.cos(d[i + 3]) * d[i + 4], s = Math.sin(d[i + 3]) * d[i + 4], b = o * 16;
          m[b] = c; m[b + 1] = c * d[i + 5] - s * d[i + 6]; m[b + 2] = -s; m[b + 3] = 0;
          m[b + 4] = 0; m[b + 5] = d[i + 4]; m[b + 6] = 0; m[b + 7] = 0;
          m[b + 8] = s; m[b + 9] = s * d[i + 5] + c * d[i + 6]; m[b + 10] = c; m[b + 11] = 0;
          m[b + 12] = d[i]; m[b + 13] = d[i + 1]; m[b + 14] = d[i + 2]; m[b + 15] = 1;
          o++;
        }
      }
      mesh.count = o;
      written += o;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, o * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

const _dir = new THREE.Vector3();
