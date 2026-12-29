// Deterministic per-chunk vegetation and rock scatter with an LRU cache.
import { hedgeOpen } from './hedges';
import { hash01 as _hash01, pointInPolygon } from '../core/math';
import { smoothstep as _smoothstep } from '../core/noise';
import { Biome as _Biome, CHUNKS_PER_SIDE, CHUNK_SIZE, type ScatterItem, type ScatterKind } from './types';
import * as G from './grid';
import { onWorldSize } from './types';
import { pointInQuad } from './geom';
import { BCOLS, BUCKET, Csr } from './terrainmodel';
import type { World } from './world';

let { CELL, N } = G;
onWorldSize(() => { ({ CELL, N } = G); });
const hash01 = _hash01, smoothstep = _smoothstep, Biome = _Biome;
const INV_B = 1 / BUCKET;
const MAX_CACHE = 2000;
const MAX_ITEMS = 4000;

const NON_TREE_PARCELS = new Set(['pasture', 'meadow', 'demesne', 'garden']);
const HEDGE_PARCELS = new Set(['pasture', 'meadow', 'demesne', 'garden', 'orchard']);

/** Half the width of the big stones at scale 1 (m): so much is kept clear of roads, yards, strips and trees. */
const STONE_R: Partial<Record<ScatterKind, number>> = { rock_large: 1.4, boulder: 2.8, crag: 2.2, slab: 3.5 };
/** Chance that a piece of ground of each kind breaks out in stone (per try, twice a chunk). */
const STONY: Readonly<Record<number, number>> = {
  [Biome.Mountain]: 0.95, [Biome.Snow]: 0.6, [Biome.Upland]: 0.8, [Biome.Moor]: 0.75, [Biome.Heath]: 0.5, [Biome.Pine]: 0.42,
  [Biome.Broadleaf]: 0.26, [Biome.Meadow]: 0.22, [Biome.Beach]: 0.34,
};

function vnoise(x: number, z: number, salt: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash01(ix, iz, salt), b = hash01(ix + 1, iz, salt), c = hash01(ix, iz + 1, salt), d = hash01(ix + 1, iz + 1, salt);
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export class Scatter {
  private cache = new Map<number, ScatterItem[]>();
  private parcelCsr: Csr;
  private hedgeCsr: Csr;
  private parcelStamp: Int32Array;
  private hedgeStamp: Int32Array;
  private roadStamp: Int32Array;
  private platStamp: Int32Array;
  private stripStamp: Int32Array;
  private gardenStamp: Int32Array;
  private stamp = 0;
  private readonly nHedge: number;

  static restore(s: Scatter): void {
    Object.setPrototypeOf(s, Scatter.prototype);
    Object.setPrototypeOf(s.hedgeCsr, Csr.prototype);
    Object.setPrototypeOf(s.parcelCsr, Csr.prototype);
  }

  constructor(private w: World) {
    const parcels = w.parcels;
    this.parcelCsr = new Csr(parcels.length, (i, out) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const p of parcels[i].poly) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; }
      out[0] = x0 - 2; out[1] = z0 - 2; out[2] = x1 + 2; out[3] = z1 + 2;
    });
    this.nHedge = Math.floor(w.hedges.length / 4);
    this.hedgeCsr = new Csr(this.nHedge, (i, out) => {
      const h = w.hedges;
      out[0] = Math.min(h[i * 4], h[i * 4 + 2]) - 2; out[1] = Math.min(h[i * 4 + 1], h[i * 4 + 3]) - 2;
      out[2] = Math.max(h[i * 4], h[i * 4 + 2]) + 2; out[3] = Math.max(h[i * 4 + 1], h[i * 4 + 3]) + 2;
    });
    this.parcelStamp = new Int32Array(parcels.length);
    this.hedgeStamp = new Int32Array(this.nHedge);
    this.roadStamp = new Int32Array(w.rdX0.length);
    this.platStamp = new Int32Array(w.pX.length);
    this.stripStamp = new Int32Array(w.strips.length);
    this.gardenStamp = new Int32Array(w.gq.length / 8);
  }

  chunk(cx: number, cz: number): ScatterItem[] {
    if (cx < 0 || cz < 0 || cx >= CHUNKS_PER_SIDE || cz >= CHUNKS_PER_SIDE) return [];
    const key = cz * CHUNKS_PER_SIDE + cx;
    const hit = this.cache.get(key);
    if (hit) { this.cache.delete(key); this.cache.set(key, hit); return hit; }
    const items = this.generate(cx, cz, key);
    this.cache.set(key, items);
    if (this.cache.size > MAX_CACHE) { const first = this.cache.keys().next().value; if (first !== undefined) this.cache.delete(first); }
    return items;
  }

  private gather(csr: Csr, stamp: Int32Array, st: number, x0: number, z0: number, x1: number, z1: number, out: number[]): void {
    out.length = 0;
    const bx0 = Math.max(0, Math.floor(x0 * INV_B)), bx1 = Math.min(BCOLS - 1, Math.floor(x1 * INV_B));
    const bz0 = Math.max(0, Math.floor(z0 * INV_B)), bz1 = Math.min(BCOLS - 1, Math.floor(z1 * INV_B));
    for (let bz = bz0; bz <= bz1; bz++) for (let bx = bx0; bx <= bx1; bx++) {
      const b = bz * BCOLS + bx;
      for (let p = csr.start[b]; p < csr.start[b + 1]; p++) {
        const i = csr.items[p];
        if (stamp[i] !== st) { stamp[i] = st; out.push(i); }
      }
    }
  }

  private generate(cx: number, cz: number, key: number): ScatterItem[] {
    const w = this.w, s = w.s, tm = w.tm;
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE, x1 = x0 + CHUNK_SIZE, z1 = z0 + CHUNK_SIZE;
    const items: ScatterItem[] = [];
    const base = key * 4096;
    // sea-only chunks hold nothing
    {
      const ci = G.cellOf(x0 + 32), cj = G.cellOf(z0 + 32);
      let anyLand = false;
      for (let dj = -1; dj <= 1 && !anyLand; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj;
        if (i >= 0 && j >= 0 && i < N && j < N && s.land[j * N + i]) { anyLand = true; break; }
      }
      if (!anyLand) return items;
    }
    const st = ++this.stamp;
    const rl: number[] = [], pl: number[] = [], sl: number[] = [], gl: number[] = [], parl: number[] = [], hl: number[] = [];
    const m = 9;
    this.gather(w.roadCsr, this.roadStamp, st, x0 - m, z0 - m, x1 + m, z1 + m, rl);
    this.gather(w.platCsr, this.platStamp, st, x0 - m, z0 - m, x1 + m, z1 + m, pl);
    this.gather(w.stripCsr, this.stripStamp, st, x0 - m, z0 - m, x1 + m, z1 + m, sl);
    this.gather(w.gardenCsr, this.gardenStamp, st, x0 - m, z0 - m, x1 + m, z1 + m, gl);
    this.gather(this.parcelCsr, this.parcelStamp, st, x0 - m, z0 - m, x1 + m, z1 + m, parl);
    this.gather(this.hedgeCsr, this.hedgeStamp, st, x0 - m, z0 - m, x1 + m, z1 + m, hl);
    const hasFeatures = rl.length + pl.length + sl.length + gl.length + parl.length > 0;
    const parcels = w.parcels;

    // ---- exclusion tests ----
    const nearRoad = (x: number, z: number, margin: number): boolean => {
      for (let k = 0; k < rl.length; k++) {
        const i = rl[k];
        const dx = x - w.rdX0[i], dz = z - w.rdZ0[i];
        let t = (dx * w.rdDx[i] + dz * w.rdDz[i]) * w.rdInv[i];
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = dx - w.rdDx[i] * t, ez = dz - w.rdDz[i] * t;
        const hw = w.rdHw[i] + margin;
        if (ex * ex + ez * ez < hw * hw) return true;
      }
      return false;
    };
    const nearPlot = (x: number, z: number, extra: number): boolean => {
      for (let k = 0; k < pl.length; k++) {
        const i = pl[k];
        const dx = x - w.pX[i], dz = z - w.pZ[i];
        const lx = Math.abs(dx * w.pCos[i] - dz * w.pSin[i]) - w.pHw[i];
        const lz = Math.abs(dx * w.pSin[i] + dz * w.pCos[i]) - w.pHd[i];
        const yard = w.pYard[i] + extra;
        if (lx < yard && lz < yard) return true;
      }
      return false;
    };
    const inStrip = (x: number, z: number): boolean => {
      for (let k = 0; k < sl.length; k++) if (pointInQuad(x, z, w.sq, sl[k] * 8)) return true;
      return false;
    };
    const inGarden = (x: number, z: number): boolean => {
      for (let k = 0; k < gl.length; k++) if (pointInQuad(x, z, w.gq, gl[k] * 8)) return true;
      return false;
    };
    const parcelUse = (x: number, z: number): string | null => {
      for (let k = 0; k < parl.length; k++) {
        const p = parcels[parl[k]];
        if (pointInPolygon(x, z, p.poly)) return p.use;
      }
      return null;
    };
    const wet = (x: number, z: number, margin: number): boolean => {
      if (x < 5 || z < 5 || x > 15995 || z > 15995) return true;
      const h = tm.macroHeight(x, z);
      if (h < 0.35) return true;
      const hit = tm.riverHit(x, z);
      if (hit.d < hit.hw + margin) return true;
      const k = G.cellOf(z) * N + G.cellOf(x);
      const lid = s.lakeId[k];
      if (lid >= 0 && h < s.lakes[lid].level + 0.6) return true;
      // near any water the exact (detail-noise) terrain decides
      if (s.waterDist[k] < 70 || s.coastDist[k] < 70) return tm.waterSurface(x, z) !== null || tm.waterClearance(x, z, margin + 1) < margin;
      return false;
    };

    const push = (kind: ScatterKind, x: number, z: number, scale: number, rot: number, variant: number): void => {
      if (items.length >= MAX_ITEMS) return;
      items.push({ id: base + items.length, kind, x, z, scale, rot, variant });
    };

    // Macro samples
    const mid = G.cellOf(z0 + 32) * N + G.cellOf(x0 + 32);
    void mid;

    // ---- trees, ferns, deadwood: jittered lattice ----
    const TG = 11, step = CHUNK_SIZE / TG;
    for (let j = 0; j < TG; j++) {
      for (let i = 0; i < TG; i++) {
        const h = hash01(cx * 97 + i, cz * 89 + j, 11);
        const x = x0 + (i + hash01(cx * 31 + i, cz * 37 + j, 3)) * step;
        const z = z0 + (j + hash01(cx * 41 + i, cz * 43 + j, 5)) * step;
        const k = G.cellOf(z) * N + G.cellOf(x);
        const bm = s.biome[k];
        if (bm === Biome.Sea || bm === Biome.Lake || bm === Biome.Snow) continue;
        let f = G.bilerp(s.forest, x, z) / 255;
        const vn = vnoise(x / 24, z / 24, 17);
        let usePar: string | null = null;
        if (parl.length) usePar = parcelUse(x, z);
        if (usePar === 'woodlot') f = Math.max(f, 0.9);
        else if (usePar && NON_TREE_PARCELS.has(usePar)) continue;
        // sparse scrub/hedgerow trees outside woods
        let p = f > 0.04 ? f * (0.62 + 0.75 * vn) : 0;
        if (bm === Biome.Marsh) p = Math.max(p, 0.07);
        if (bm === Biome.Upland || bm === Biome.Heath || bm === Biome.Moor) p = Math.min(p, 0.35) + 0.015;
        if (bm === Biome.Meadow && f < 0.2) p = f * 0.4;
        if (h >= p) {
          // deadwood and understory in wooded cells
          if (f > 0.4 && hash01(cx * 13 + i, cz * 17 + j, 23) < 0.05 * f && !wet(x, z, 1)) {
            const r = hash01(cx + i, cz + j, 29);
            if (!(hasFeatures && (nearRoad(x, z, 2) || nearPlot(x, z, 1.5) || inStrip(x, z)))) push(r < 0.45 ? 'stump' : r < 0.75 ? 'log' : 'deadtree', x, z, 0.8 + 0.5 * hash01(i, j, 31), hash01(cx * 5 + i, cz * 5 + j, 33) * 6.283, Math.floor(hash01(i, j, 37) * 3));
          }
          continue;
        }
        if (wet(x, z, 2.5)) continue;
        if (hasFeatures && (nearRoad(x, z, 2.8) || nearPlot(x, z, 3) || inStrip(x, z) || inGarden(x, z))) continue;
        const u = hash01(cx * 53 + i, cz * 59 + j, 41);
        const vt = vnoise(x / 80, z / 80, 19);
        let kind: ScatterKind;
        if (bm === Biome.Marsh) kind = u < 0.7 ? 'willow' : 'birch';
        else if (bm === Biome.Pine || (bm === Biome.Upland && vt > 0.4)) kind = u < 0.4 + 0.3 * vt ? 'pine' : 'spruce';
        else if (bm === Biome.Moor || bm === Biome.Heath) kind = u < 0.55 ? 'birch' : u < 0.8 ? 'pine' : 'deadtree';
        else if (bm === Biome.Mountain) kind = u < 0.7 ? 'spruce' : 'pine';
        else kind = vt < 0.35 ? (u < 0.7 ? 'oak' : 'ash') : vt < 0.62 ? (u < 0.65 ? 'beech' : 'oak') : vt < 0.82 ? (u < 0.6 ? 'ash' : 'oak') : (u < 0.6 ? 'birch' : 'beech');
        const scale = 0.72 + 0.62 * hash01(cx * 71 + i, cz * 73 + j, 43) + (f > 0.8 ? 0.12 : 0);
        push(kind, x, z, scale, hash01(i, j, 47 + cx) * 6.283, Math.floor(hash01(cx + i * 3, cz + j * 7, 49) * 4));
        // ferns under the canopy
        if (f > 0.4 && hash01(cx * 19 + i, cz * 23 + j, 51) < 0.7) {
          const fx = x + (hash01(i, j, 53) - 0.5) * step * 0.9, fz = z + (hash01(i, j, 55) - 0.5) * step * 0.9;
          if (fx >= x0 && fx < x1 && fz >= z0 && fz < z1 && !wet(fx, fz, 1) && !(hasFeatures && (nearRoad(fx, fz, 1.5) || nearPlot(fx, fz, 1.5) || inStrip(fx, fz)))) push('fern', fx, fz, 0.8 + 0.5 * hash01(i, j, 57), hash01(i, j, 59) * 6.283, Math.floor(hash01(i, j, 61) * 3));
        }
      }
    }
    // ---- bushes and brambles at woodland edges ----
    for (let j = 0; j < 8; j++) {
      for (let i = 0; i < 8; i++) {
        const x = x0 + (i + hash01(cx * 31 + i, cz * 37 + j, 63)) * 8, z = z0 + (j + hash01(cx * 41 + i, cz * 43 + j, 65)) * 8;
        const k = G.cellOf(z) * N + G.cellOf(x);
        const bm = s.biome[k];
        if (bm === Biome.Sea || bm === Biome.Lake || bm === Biome.Snow || bm === Biome.Mountain) continue;
        const f = G.bilerp(s.forest, x, z) / 255;
        let p = 0;
        if (f > 0.1 && f < 0.55) p = 0.35;
        else if (f >= 0.55) p = 0.1;
        if (bm === Biome.Heath || bm === Biome.Moor) p = Math.max(p, 0.18);
        if (p === 0 || hash01(cx * 7 + i, cz * 11 + j, 67) >= p) continue;
        if (wet(x, z, 1.5)) continue;
        if (hasFeatures && (nearRoad(x, z, 2) || nearPlot(x, z, 2) || inStrip(x, z) || inGarden(x, z))) continue;
        if (parl.length) { const u = parcelUse(x, z); if (u && NON_TREE_PARCELS.has(u)) continue; }
        push(hash01(i, j, 69 + cx) < 0.7 ? 'bush' : 'bramble', x, z, 0.7 + 0.6 * hash01(i, j, 71), hash01(i, j, 73) * 6.283, Math.floor(hash01(i, j, 75) * 3));
      }
    }
    // ---- orchards ----
    for (const pi of parl) {
      const par = parcels[pi];
      if (par.use !== 'orchard') continue;
      let px0 = Infinity, pz0 = Infinity, px1 = -Infinity, pz1 = -Infinity;
      for (const q of par.poly) { if (q.x < px0) px0 = q.x; if (q.x > px1) px1 = q.x; if (q.z < pz0) pz0 = q.z; if (q.z > pz1) pz1 = q.z; }
      const gx0 = Math.ceil(Math.max(px0, x0) / 6.4) * 6.4, gz0 = Math.ceil(Math.max(pz0, z0) / 6.4) * 6.4;
      for (let z = gz0; z < Math.min(pz1, z1); z += 6.4) for (let x = gx0; x < Math.min(px1, x1); x += 6.4) {
        const jx = x + (hash01(Math.floor(x), Math.floor(z), 77) - 0.5) * 1.2, jz = z + (hash01(Math.floor(x), Math.floor(z), 79) - 0.5) * 1.2;
        if (jx < x0 || jx >= x1 || jz < z0 || jz >= z1) continue;
        if (!pointInPolygon(jx, jz, par.poly)) continue;
        if (nearPlot(jx, jz, 1) || nearRoad(jx, jz, 1.5)) continue;
        push('apple', jx, jz, 0.8 + 0.3 * hash01(Math.floor(x), Math.floor(z), 81), hash01(Math.floor(x), Math.floor(z), 83) * 6.283, Math.floor(hash01(Math.floor(x), Math.floor(z), 85) * 3));
      }
    }
    // ---- hedgerows along parcel edges and furlong boundaries ----
    const hedgeSeg = (ax: number, az: number, bx: number, bz: number, salt: number): void => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.floor(len / 2.4);
      for (let q = 0; q <= n; q++) {
        const t = n ? q / n : 0;
        const hx = ax + (bx - ax) * t, hz = az + (bz - az) * t;
        if (hx < x0 || hx >= x1 || hz < z0 || hz >= z1) continue;
        const r = hash01(Math.floor(hx * 3), Math.floor(hz * 3), 87 + salt);
        // gap every ~25 m: gates and breaks
        if (vnoise(hx / 11, hz / 11, 89 + salt) < 0.17) continue;
        if (r > 0.9) continue;
        const px = hx + (hash01(Math.floor(hx * 7), Math.floor(hz * 7), 91) - 0.5) * 0.9, pz = hz + (hash01(Math.floor(hx * 5), Math.floor(hz * 5), 93) - 0.5) * 0.9;
        if (px < x0 || px >= x1 || pz < z0 || pz >= z1) continue;
        if (wet(px, pz, 0.8)) continue;
        if (hasFeatures && (nearRoad(px, pz, 1.4) || nearPlot(px, pz, 0.8) || inStrip(px, pz))) continue;
        const kk = hash01(Math.floor(hx * 11), Math.floor(hz * 11), 95);
        // (a gap keeps a tuft in the bush's stead: the numbers of all that is laid after it stay as they were, and with them what a save has felled)
        if (kk >= 0.04 && hedgeOpen(px, pz)) push('grass_tuft', px, pz, 0.75 + 0.5 * r, r * 6.283, Math.floor(r * 3));
        else if (kk < 0.04) push(kk < 0.02 ? 'oak' : 'ash', px, pz, 0.8 + 0.4 * r, r * 6.283, Math.floor(r * 4));
        else push(kk < 0.2 ? 'bramble' : 'bush', px, pz, 0.5 + 0.35 * r, r * 6.283, Math.floor(r * 3));
      }
    };
    for (const pi of parl) {
      const par = parcels[pi];
      if (!HEDGE_PARCELS.has(par.use)) continue;
      const n = par.poly.length;
      for (let e = 0; e < n; e++) hedgeSeg(par.poly[e].x, par.poly[e].z, par.poly[(e + 1) % n].x, par.poly[(e + 1) % n].z, par.id & 7);
    }
    const hd = w.hedges;
    for (const hi of hl) hedgeSeg(hd[hi * 4], hd[hi * 4 + 1], hd[hi * 4 + 2], hd[hi * 4 + 3], 3);
    // ---- willows along rivers ----
    {
      const rc = tm.riverCsr;
      const bx0 = Math.max(0, Math.floor(x0 * INV_B)), bx1 = Math.min(BCOLS - 1, Math.floor((x1 - 0.01) * INV_B));
      const bz0 = Math.max(0, Math.floor(z0 * INV_B)), bz1 = Math.min(BCOLS - 1, Math.floor((z1 - 0.01) * INV_B));
      const seen = new Set<number>();
      for (let bz = bz0; bz <= bz1; bz++) for (let bx = bx0; bx <= bx1; bx++) {
        const b = bz * BCOLS + bx;
        for (let p = rc.start[b]; p < rc.start[b + 1]; p++) {
          const i = rc.items[p];
          if (seen.has(i)) continue;
          seen.add(i);
          const len = Math.hypot(tm.rsDx[i], tm.rsDz[i]);
          if (len < 1) continue;
          const tx = tm.rsDx[i] / len, tz = tm.rsDz[i] / len;
          const hw = (tm.rsW0[i] + tm.rsW1[i]) / 4;
          const cnt = Math.max(1, Math.floor(len / 8));
          for (let q = 0; q < cnt; q++) for (const side of [1, -1]) {
            const r = hash01(i * 3 + q, side + 3, 97);
            if (r > 0.5) continue;
            const t = (q + hash01(i, q, 99)) / cnt;
            const off = hw + 1.6 + 5 * hash01(i + q, side, 101);
            const x = tm.rsX0[i] + tm.rsDx[i] * t - tz * side * off, z = tm.rsZ0[i] + tm.rsDz[i] * t + tx * side * off;
            if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
            if (wet(x, z, 0.8)) continue;
            if (hasFeatures && (nearRoad(x, z, 2.5) || nearPlot(x, z, 2.5) || inStrip(x, z))) continue;
            push('willow', x, z, 0.85 + 0.45 * hash01(i, q, 103), hash01(i, q, 105) * 6.283, Math.floor(hash01(i, q, 107) * 4));
          }
        }
      }
    }
    // ---- reeds at marsh and shores ----
    {
      const ci = G.cellOf(x0 + 32), cj = G.cellOf(z0 + 32);
      let nearWater = false;
      for (let dj = -2; dj <= 2 && !nearWater; dj++) for (let di = -2; di <= 2; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const k = j * N + i;
        if (s.biome[k] === Biome.Marsh || s.water[k] !== 0 || s.riverWidth[k] > 0 || s.lakeId[k] >= 0) { nearWater = true; break; }
      }
      if (nearWater) {
        for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) {
          const x = x0 + (i + hash01(cx * 31 + i, cz * 37 + j, 109)) * 4.57, z = z0 + (j + hash01(cx * 41 + i, cz * 43 + j, 111)) * 4.57;
          const k = G.cellOf(z) * N + G.cellOf(x);
          const marsh = s.biome[k] === Biome.Marsh;
          const clear = tm.waterClearance(x, z, 7);
          const shore = clear > 0.6 && clear < 6.5;
          if (!marsh && !shore) continue;
          if (hash01(cx * 59 + i, cz * 61 + j, 113) > (marsh ? 0.16 : 0.45)) continue;
          if (wet(x, z, 0.5)) continue;
          if (hasFeatures && (nearRoad(x, z, 2) || nearPlot(x, z, 1.5) || inStrip(x, z))) continue;
          push('reeds', x, z, 0.8 + 0.5 * hash01(i, j, 115), hash01(i, j, 117) * 6.283, Math.floor(hash01(i, j, 119) * 3));
        }
      }
    }
    // ---- meadow grass and flowers (denser in pasture/meadow parcels) ----
    for (let j = 0; j < 8; j++) {
      for (let i = 0; i < 8; i++) {
        const x = x0 + (i + hash01(cx * 31 + i, cz * 37 + j, 121)) * 8, z = z0 + (j + hash01(cx * 41 + i, cz * 43 + j, 123)) * 8;
        const k = G.cellOf(z) * N + G.cellOf(x);
        const bm = s.biome[k];
        if (bm !== Biome.Meadow && bm !== Biome.Heath && bm !== Biome.Upland) continue;
        let p = bm === Biome.Meadow ? 0.28 : 0.2;
        if (parl.length) { const u = parcelUse(x, z); if (u === 'pasture' || u === 'meadow') p = 0.6; }
        if (s.forest[k] > 140) p *= 0.3;
        if (hash01(cx * 5 + i, cz * 9 + j, 125) >= p) continue;
        if (wet(x, z, 1)) continue;
        if (hasFeatures && (nearRoad(x, z, 1.2) || nearPlot(x, z, 1) || inStrip(x, z))) continue;
        push(hash01(i, j, 127 + cx) < 0.25 ? 'flowers' : 'grass_tuft', x, z, 0.7 + 0.6 * hash01(i, j, 129), hash01(i, j, 131) * 6.283, Math.floor(hash01(i, j, 133) * 3));
      }
    }
    // ---- rocks on high and rough ground ----
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i < 6; i++) {
        const x = x0 + (i + hash01(cx * 31 + i, cz * 37 + j, 135)) * 10.67, z = z0 + (j + hash01(cx * 41 + i, cz * 43 + j, 137)) * 10.67;
        const k = G.cellOf(z) * N + G.cellOf(x);
        const bm = s.biome[k];
        let p = 0;
        const sl = s.slope[k];
        if (bm === Biome.Mountain) p = 0.5;
        else if (bm === Biome.Snow) p = 0.3;
        else if (bm === Biome.Upland) p = 0.2;
        else if (bm === Biome.Moor) p = 0.16;
        else if (bm === Biome.Heath) p = 0.06;
        else if (bm === Biome.Beach) p = 0.07;
        p *= 1 + 2.5 * smoothstep(0.15, 0.5, sl);
        if (p === 0 || hash01(cx * 3 + i, cz * 5 + j, 139) >= p) continue;
        if (wet(x, z, 1)) continue;
        const r = hash01(i, j, 141 + cx);
        const kind: ScatterKind = r < 0.5 ? 'rock_small' : r < 0.82 ? 'rock_large' : 'boulder';
        const scale = 0.7 + 0.8 * hash01(i, j, 143), room = Math.max(2, (STONE_R[kind] ?? 0.5) * scale + 0.8);
        if (hasFeatures && (nearRoad(x, z, room) || nearPlot(x, z, room) || inStrip(x, z))) continue;
        if (s.opts.broad && kind !== 'rock_small' && this.w.settlements.some((t) => t.walls && Math.hypot(t.x - x, t.z - z) < t.radius && pointInPolygon(x, z, t.walls))) continue; // (no crag left standing in a city's streets)
        push(kind, x, z, scale, hash01(i, j, 145) * 6.283, Math.floor(hash01(i, j, 147) * 3));
      }
    }
    this.stones(cx, cz, x0, z0, x1, z1, items, push, (x, z, room) => {
      if (wet(x, z, room * 0.6)) return false;
      if (!hasFeatures) return true;
      if (nearRoad(x, z, room + 0.8) || nearPlot(x, z, room + 1.5)) return false;
      const e = room * 0.8;
      if (inStrip(x, z) || inGarden(x, z) || (room > 1 && (inStrip(x + e, z) || inStrip(x - e, z) || inStrip(x, z + e) || inStrip(x, z - e)))) return false;
      return true;
    }, parl.length ? parcelUse : null);
    return items;
  }

  /**
   * Stone breaking out of the ground everywhere (owner's request, Dec 2026): not sown evenly but in groups, as bedrock comes up. A tor of
   * crags and boulders, a shelf of rock along the slope, one great boulder the ice left, a spill of field stones; thick on high and steep
   * ground, thinner in the woods and meadows, along the banks of the rivers; never on a road, a yard, a strip or a village green.
   */
  private stones(
    cx: number, cz: number, x0: number, z0: number, x1: number, z1: number, items: ScatterItem[],
    push: (kind: ScatterKind, x: number, z: number, scale: number, rot: number, variant: number) => void,
    free: (x: number, z: number, room: number) => boolean, use: ((x: number, z: number) => string | null) | null,
  ): void {
    const s = this.w.s, tm = this.w.tm;
    const near = this.w.settlements.filter((t) => Math.hypot(t.x - (x0 + 32), t.z - (z0 + 32)) < t.radius + 60);
    const built = (x: number, z: number, room: number): boolean => near.some((t) => Math.hypot(t.x - x, t.z - z) < t.radius + room);
    const big: ScatterItem[] = items.filter((it) => STONE_R[it.kind] !== undefined);
    const trees = items.filter((it) => it.kind !== 'grass_tuft' && it.kind !== 'flowers' && it.kind !== 'fern' && it.kind !== 'reeds' && it.kind !== 'rock_small' && STONE_R[it.kind] === undefined);
    let n = 0;
    const lay = (kind: ScatterKind, x: number, z: number, scale: number): boolean => {
      if (x < x0 + 0.5 || x >= x1 - 0.5 || z < z0 + 0.5 || z >= z1 - 0.5) return false;
      const r = (STONE_R[kind] ?? 0.45) * scale;
      if (!free(x, z, r) || built(x, z, r)) return false;
      if (STONE_R[kind] !== undefined) {
        for (const t of trees) if (Math.hypot(t.x - x, t.z - z) < r + 0.7) return false;
        for (const o of big) if (Math.hypot(o.x - x, o.z - z) < (r + (STONE_R[o.kind] ?? 0) * o.scale) * 0.72) return false;
      }
      const at = items.length;
      push(kind, x, z, scale, hash01(cx * 7 + n, cz * 11 + n, 331) * 6.283, Math.floor(hash01(cx + n, cz, 333) * 3));
      n++;
      if (items.length > at && STONE_R[kind] !== undefined) big.push(items[at]);
      return items.length > at;
    };
    // ---- outcrops ----
    for (let q = 0; q < 2; q++) {
      const u = (k: number): number => hash01(cx * 13 + q * 5, cz * 17 + q * 3, 340 + k);
      const x = x0 + 9 + u(0) * (CHUNK_SIZE - 18), z = z0 + 9 + u(1) * (CHUNK_SIZE - 18);
      const k = G.cellOf(z) * N + G.cellOf(x);
      let p = STONY[s.biome[k]] ?? 0;
      if (p === 0) continue;
      // whole districts are stony and others are deep soil
      const steep = smoothstep(0.1, 0.4, s.slope[k]);
      p *= (0.25 + 1.5 * vnoise(x / 520, z / 520, 351)) * (1 + 1.4 * steep);
      const u0 = use?.(x, z);
      if (u0) p *= u0 === 'pasture' ? 0.5 : 0.12;
      if (u(2) >= p) continue;
      const high = s.biome[k] >= Biome.Upland && s.biome[k] <= Biome.Snow ? 1 : steep;
      const size = 0.85 + 0.6 * u(3) + 0.25 * high, what = u(4);
      const ring = (kind: ScatterKind, count: number, r0: number, r1: number, s0: number, s1: number, salt: number): void => {
        for (let i = 0; i < count; i++) {
          const a = hash01(cx * 3 + i, cz * 5 + q, salt) * 6.283, d = r0 + (r1 - r0) * Math.sqrt(hash01(cx + i * 7, cz + q * 3, salt + 1));
          lay(kind, x + Math.sin(a) * d, z + Math.cos(a) * d, s0 + (s1 - s0) * hash01(cx + i, cz + i + q, salt + 2));
        }
      };
      if (what < 0.2 + 0.2 * high) { // a tor
        lay('crag', x, z, size);
        if (u(5) < 0.5) ring('crag', 1, 3.6, 5.5, 0.55, 0.95, 361);
        ring('boulder', 1 + Math.floor(u(6) * 2), 4.2, 7.5, 0.55, 1.05, 364);
        ring('rock_large', 3 + Math.floor(u(7) * 3), 3.5, 9, 0.6, 1.3, 367);
        ring('rock_small', 5 + Math.floor(u(8) * 4), 2.5, 11, 0.6, 1.5, 370);
      } else if (what < 0.56) { // shelves of bedrock
        lay('slab', x, z, size * 0.95);
        if (u(5) < 0.55) ring('slab', 1, 5.5, 9, 0.55, 1, 373);
        ring('rock_large', 1 + Math.floor(u(6) * 3), 3.5, 9, 0.6, 1.2, 376);
        ring('rock_small', 3 + Math.floor(u(7) * 5), 3, 11, 0.6, 1.4, 379);
      } else if (what < 0.74) { // one great boulder
        lay('boulder', x, z, 1.05 + 0.85 * u(5));
        ring('rock_large', Math.floor(u(6) * 2.2), 4, 8, 0.6, 1.1, 382);
        ring('rock_small', 2 + Math.floor(u(7) * 4), 3.6, 9, 0.6, 1.3, 385);
      } else { // a spill of stones
        ring('rock_large', 2 + Math.floor(u(5) * 4), 0, 11, 0.55, 1.25, 388);
        if (u(6) < 0.4) ring('boulder', 1, 0, 6, 0.5, 0.8, 391);
        ring('rock_small', 5 + Math.floor(u(7) * 6), 0, 14, 0.6, 1.5, 394);
      }
    }
    // ---- single stones in the turf ----
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
      const x = x0 + (i + hash01(cx * 19 + i, cz * 23 + j, 401)) * 12.8, z = z0 + (j + hash01(cx * 29 + i, cz * 31 + j, 403)) * 12.8;
      const k = G.cellOf(z) * N + G.cellOf(x);
      const base = STONY[s.biome[k]] ?? 0;
      if (hash01(cx * 5 + i, cz * 7 + j, 405) >= base * 0.32) continue;
      const r = hash01(cx + i, cz + j, 407);
      lay(r < 0.72 ? 'rock_small' : 'rock_large', x, z, 0.55 + 0.75 * hash01(i + cx, j + cz, 409));
    }
    // ---- the banks of the rivers ----
    const rc = tm.riverCsr, seen = new Set<number>();
    const bx0 = Math.max(0, Math.floor(x0 * INV_B)), bx1 = Math.min(BCOLS - 1, Math.floor((x1 - 0.01) * INV_B));
    const bz0 = Math.max(0, Math.floor(z0 * INV_B)), bz1 = Math.min(BCOLS - 1, Math.floor((z1 - 0.01) * INV_B));
    for (let bz = bz0; bz <= bz1; bz++) for (let bx = bx0; bx <= bx1; bx++) {
      const b = bz * BCOLS + bx;
      for (let p = rc.start[b]; p < rc.start[b + 1]; p++) {
        const i = rc.items[p];
        if (seen.has(i)) continue;
        seen.add(i);
        const len = Math.hypot(tm.rsDx[i], tm.rsDz[i]);
        if (len < 1) continue;
        const tx = tm.rsDx[i] / len, tz = tm.rsDz[i] / len, hw = (tm.rsW0[i] + tm.rsW1[i]) / 4, cnt = Math.max(1, Math.floor(len / 5));
        for (let q = 0; q < cnt; q++) for (const side of [1, -1]) {
          const r = hash01(i * 5 + q, side + 3, 411);
          if (r > 0.42) continue;
          const t = (q + hash01(i, q, 413)) / cnt, off = hw + 0.9 + 3.2 * hash01(i + q, side, 415);
          const x = tm.rsX0[i] + tm.rsDx[i] * t - tz * side * off, z = tm.rsZ0[i] + tm.rsDz[i] * t + tx * side * off;
          lay(r < 0.29 ? 'rock_small' : r < 0.4 ? 'rock_large' : 'boulder', x, z, r < 0.4 ? 0.6 + 0.7 * hash01(i, q, 417) : 0.5 + 0.4 * hash01(i, q, 417));
        }
      }
    }
  }
}
