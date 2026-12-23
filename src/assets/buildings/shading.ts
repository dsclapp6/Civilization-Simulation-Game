// Faux ambient occlusion baked into a building's vertex colours (the Valheim pass, docs/OVERHAUL-NOTES.md).
// Walls, frames, trim and plinths darken towards the ground (about 0.55 at the foot) and up under the roof
// (about 0.65 right against the soffit), so a house sits in its own shade instead of lit evenly from sill to
// plate. It replaces the lighter ground-contact term MeshBuilder.toGeometry used to apply (aoHeight).
import { F, Layer, Mat, type MeshBuilder } from '../core/builder';

/** Darkening at ground level (1 - AO_BASE = 0.55) fading out by AO_BASE_H metres up. */
export const AO_BASE = 0.45;
export const AO_BASE_H = 1.1;
/** Darkening right under a soffit (1 - AO_EAVE = 0.65), fading out AO_EAVE_H metres below it. */
export const AO_EAVE = 0.35;
export const AO_EAVE_H = 0.9;

const smooth = (t: number): number => {
  const s = t < 0 ? 0 : t > 1 ? 1 : t;
  return s * s * (3 - 2 * s);
};

const CELL = 2;

/**
 * The baked shade of every vertex of `b` (triangle × 3 + vertex), for MeshBuilder.toGeometry's `shade` option, which
 * multiplies it in after the surface class is read from the colour. Faces flagged F.NoAO, roofs, rafters and window
 * panes keep 1. A face taller than a band (a full-height board or post) would carry the shade from its two
 * ends right across it, so it takes the eave shade not at all and the foot shade only in part.
 */
export function bakeShade(b: MeshBuilder): Float32Array {
  const n = b.triCount;
  const out = new Float32Array(n * 3).fill(1);
  // roof undersides, bucketed on a coarse xz grid
  const soff: number[] = [];
  for (let t = 0; t < n; t++) {
    if (b.tLayer[t] !== Layer.Roof || !(b.tFlags[t] & F.Under)) continue;
    const o = t * 9;
    const ax = b.pos[o], az = b.pos[o + 2], bx = b.pos[o + 3], bz = b.pos[o + 5], cx = b.pos[o + 6], cz = b.pos[o + 8];
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-6) continue;
    soff.push(t);
  }
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);
  for (const t of soff) {
    const o = t * 9;
    const x0 = Math.min(b.pos[o], b.pos[o + 3], b.pos[o + 6]), x1 = Math.max(b.pos[o], b.pos[o + 3], b.pos[o + 6]);
    const z0 = Math.min(b.pos[o + 2], b.pos[o + 5], b.pos[o + 8]), z1 = Math.max(b.pos[o + 2], b.pos[o + 5], b.pos[o + 8]);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const k = key(i, j);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(t);
      }
    }
  }
  // the gap from a point up to the nearest soffit above it (Infinity: open sky)
  const gapAbove = (x: number, y: number, z: number): number => {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return Infinity;
    let best = Infinity;
    for (const t of list) {
      const o = t * 9;
      const ax = b.pos[o], ay = b.pos[o + 1], az = b.pos[o + 2];
      const bx = b.pos[o + 3], by = b.pos[o + 4], bz = b.pos[o + 5];
      const cx = b.pos[o + 6], cy = b.pos[o + 7], cz = b.pos[o + 8];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
      const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
      const l3 = 1 - l1 - l2;
      const e = -0.02;
      if (l1 < e || l2 < e || l3 < e) continue;
      const ys = l1 * ay + l2 * by + l3 * cy;
      const gap = ys - y;
      if (gap > -0.06 && gap < best) best = Math.max(0, gap);
    }
    return best;
  };
  for (let t = 0; t < n; t++) {
    const fl = b.tFlags[t];
    const layer = b.tLayer[t];
    if (fl & F.NoAO || layer === Layer.Roof || layer === Layer.RoofFrame) continue;
    const mat = b.tMat[t];
    if (mat === Mat.Window || mat === Mat.Glow || mat === Mat.Water) continue;
    const o = t * 9;
    const y0 = b.pos[o + 1], y1 = b.pos[o + 4], y2 = b.pos[o + 7];
    const span = Math.max(y0, y1, y2) - Math.min(y0, y1, y2);
    const fit = 1 - smooth((span - 1.3) / 0.9);
    const base = AO_BASE * (0.5 + 0.5 * fit);
    for (let v = 0; v < 3; v++) {
      const p = o + v * 3;
      const y = b.pos[p + 1];
      let k = 1 - base * (1 - smooth(y / AO_BASE_H));
      if (fit > 0 && soff.length) {
        const gap = gapAbove(b.pos[p], y, b.pos[p + 2]);
        if (gap < AO_EAVE_H) k *= 1 - AO_EAVE * fit * (1 - smooth(gap / AO_EAVE_H));
      }
      out[t * 3 + v] = k;
    }
  }
  return out;
}
