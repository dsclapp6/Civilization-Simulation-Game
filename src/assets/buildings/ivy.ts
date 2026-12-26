// Ivy on old walls: vines rooted at the foot of a wall that climb and spread over it, each a drift of leaf sprays (the leaf
// atlas, core/leafAtlas.ts) lying close on the stone, thick low down and ragged at its reach. Grown from the finished model
// (after construction, damage and breaches), so it keeps to the walls that stand and clear of doors, windows and loops.
// A second geometry beside the model's own (BuiltBuilding.ivy): it wears the foliage material and is only drawn near by.
import type * as THREE from 'three';
import type { BuildingKind } from '../../content/types';
import { Layer, Mat, MeshBuilder, leafRect, posHash, type V3 } from '../core/builder';

/** How often a model of a kind wears ivy, and how high it climbs (m). Kinds not named never do (yards, tents, mills, barns). */
const OLD: Partial<Record<BuildingKind, readonly [number, number]>> = {
  wall: [0.18, 5.5], tower: [0.18, 9], gatehouse: [0.18, 7], keep_stone: [0.27, 11], church: [0.27, 6], abbey_church: [0.27, 9], cloister: [0.22, 4.5], cathedral: [0.18, 9],
  manor_house: [0.27, 5.5], cottage: [0.18, 3.4], longhouse: [0.14, 2.8], townhouse: [0.11, 4.5], alehouse: [0.18, 4], guildhall: [0.14, 5], smithy: [0.09, 3],
};

/** A flat stretch of wall: its plane, its axes (u level, v up) and its triangles in (u, v). */
interface Face { n: V3; o: V3; u: V3; tris: number[]; u0: number; u1: number; v0: number; v1: number; holes: [number, number, number, number][] }

const inTri = (t: readonly number[], i: number, u: number, v: number): boolean => {
  const c = (a: number, b: number): number => (t[i + b * 2] - t[i + a * 2]) * (v - t[i + a * 2 + 1]) - (t[i + b * 2 + 1] - t[i + a * 2 + 1]) * (u - t[i + a * 2]);
  const p = c(0, 1), q = c(1, 2), r = c(2, 0);
  return (p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0);
};

/** The model's upright outer wall planes. */
function faces(src: MeshBuilder): Face[] {
  const by = new Map<string, Face>();
  const P = src.pos;
  const holes: number[] = [];
  for (let t = 0; t < src.triCount; t++) {
    const o = t * 9;
    if (src.tLayer[t] === Layer.Detail) { holes.push(t); continue; }
    if (src.tLayer[t] !== Layer.Wall || src.tMat[t] !== Mat.Opaque) continue;
    const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by1 = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
    let nx = ay * bz - az * by1, ny = az * bx - ax * bz, nz = ax * by1 - ay * bx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 0.3) continue;
    nx /= l; ny /= l; nz /= l;
    if (Math.abs(ny) > 0.12) continue;
    const d = nx * P[o] + nz * P[o + 2];
    // an outer wall looks away from the middle of the model
    if (d < 0.5) continue;
    const k = `${Math.round(nx * 20)}|${Math.round(nz * 20)}|${Math.round(d * 8)}`;
    let f = by.get(k);
    if (!f) by.set(k, (f = { n: [nx, 0, nz], o: [nx * d, 0, nz * d], u: [nz, 0, -nx], tris: [], u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, holes: [] }));
    for (let v = 0; v < 3; v++) {
      const u = P[o + v * 3] * f.u[0] + P[o + v * 3 + 2] * f.u[2], y = P[o + v * 3 + 1];
      f.tris.push(u, y);
      f.u0 = Math.min(f.u0, u); f.u1 = Math.max(f.u1, u); f.v0 = Math.min(f.v0, y); f.v1 = Math.max(f.v1, y);
    }
  }
  const out = [...by.values()].filter((f) => f.u1 - f.u0 > 0.9 && f.v1 - f.v0 > 1.2 && f.v0 < 0.9);
  for (const t of holes) {
    const o = t * 9;
    for (const f of out) {
      const d = (P[o] * f.n[0] + P[o + 2] * f.n[2]) - (f.o[0] * f.n[0] + f.o[2] * f.n[2]);
      if (Math.abs(d) > 0.45) continue;
      let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
      for (let v = 0; v < 3; v++) { const u = P[o + v * 3] * f.u[0] + P[o + v * 3 + 2] * f.u[2], y = P[o + v * 3 + 1]; a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, y); e = Math.max(e, y); }
      if (b > f.u0 && a < f.u1) f.holes.push([a - 0.16, b + 0.16, c - 0.16, e + 0.12]);
    }
  }
  return out;
}

const HALF = 0.36;

/** The ivy of a model, or null when it has none. */
export function growIvy(src: MeshBuilder, kind: BuildingKind, seed: number): THREE.BufferGeometry | null {
  const old = OLD[kind];
  if (!old || posHash(seed, 1, 77) >= old[0]) return null;
  const fs = faces(src);
  if (!fs.length) return null;
  const b = new MeshBuilder(seed);
  b.jitter = 0.07;
  b.flags = 0;
  b.swayFn = () => 0.02;
  const rect = leafRect('broad');
  const vines = 2 + Math.floor(posHash(seed, 2, 77) * 2.6);
  for (let k = 0; k < vines; k++) {
    // wide walls are likelier to be picked
    let pick = posHash(seed, k, 78) * fs.reduce((s, f) => s + f.u1 - f.u0, 0), fi = 0;
    while (fi < fs.length - 1 && (pick -= fs[fi].u1 - fs[fi].u0) > 0) fi++;
    const f = fs[fi];
    const foot = f.u0 + (0.1 + 0.8 * posHash(seed, k, 79)) * (f.u1 - f.u0);
    const reach = Math.min(f.v1 - 0.15, old[1] * (0.45 + 0.65 * posHash(seed, k, 80)));
    const wide = 0.7 + posHash(seed, k, 81) * 1.5, ph = posHash(seed, k, 82) * 6.28;
    const step = 0.34, rows = Math.ceil((reach - f.v0) / step);
    for (let r = 0; r <= rows; r++) {
      const v = Math.max(0, f.v0) + r * step, t = v / Math.max(0.5, reach);
      if (t > 1.02) break;
      const mid = foot + Math.sin(v * 0.62 + ph) * 0.42 * wide * t + Math.sin(v * 1.7 + ph * 2) * 0.14;
      // a foot, a spread half way up, fingers at the top
      const half = wide * (0.4 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.85)));
      const n = Math.ceil((half * 2) / step);
      for (let i = 0; i <= n; i++) {
        const q = r * 64 + i + k * 4096, e = n ? Math.abs(i / n - 0.5) * 2 : 0;
        if (posHash(seed, q, 83) < 0.12 + 0.62 * e * e + 0.5 * t * t * t) continue;
        const u = mid - half + i * step + (posHash(seed, q, 84) - 0.5) * 0.22, y = v + (posHash(seed, q, 85) - 0.5) * 0.22;
        const size = HALF * (0.75 + posHash(seed, q, 86) * 0.5) * (1 - 0.3 * t);
        let on = false;
        for (let j = 0; j < f.tris.length && !on; j += 6) on = inTri(f.tris, j, u, y);
        if (!on || u - size * 0.6 < f.u0 || u + size * 0.6 > f.u1) continue;
        if (f.holes.some((h) => u > h[0] - size * 0.5 && u < h[1] + size * 0.5 && y > h[2] - size * 0.5 && y < h[3] + size * 0.5)) continue;
        const out = 0.035 + posHash(seed, q, 87) * 0.07, tip = (posHash(seed, q, 88) - 0.3) * 0.34, spin = posHash(seed, q, 89) * 6.28;
        const c: V3 = [f.o[0] + f.u[0] * u + f.n[0] * out, y, f.o[2] + f.u[2] * u + f.n[2] * out];
        const cs = Math.cos(spin) * size, sn = Math.sin(spin) * size;
        const U: V3 = [f.u[0] * cs, sn, f.u[2] * cs];
        const V: V3 = [-f.u[0] * sn + f.n[0] * tip * size, cs, -f.u[2] * sn + f.n[2] * tip * size];
        b.leafValue = posHash(seed, q, 90);
        b.center = [c[0] - f.n[0] * 0.8, y - 0.5, c[2] - f.n[2] * 0.8];
        const lit = Math.round((0.7 + 0.3 * posHash(seed, q, 91)) * 255) * 0x010101;
        b.card(c, U, V, lit, lit, rect);
      }
    }
  }
  if (b.triCount < 12) return null;
  return b.toGeometry({ leaf: true, sway: true, uv: true });
}
