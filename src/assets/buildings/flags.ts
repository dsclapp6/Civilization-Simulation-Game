// Flag / banner cloth geometry: hangs from the pivot (pole top) along +x and waves in the
// cloth shader (aSway grows towards the free edge). The pivot is yawed downwind at runtime.
import type * as THREE from 'three';
import type { BannerForm, Heraldry } from '../../core/view';
import { designPolys } from '../characters/human/heraldry';
import { F, Layer, Mat, MeshBuilder, shade } from '../core/builder';
import { COL } from './style';

type P2 = readonly [number, number];

/** A convex polygon cut to a box (each side in turn). */
function clipTo(poly: readonly P2[], x0: number, y0: number, x1: number, y1: number): P2[] {
  let p: P2[] = [...poly];
  for (const [axis, at, keep] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]] as const) {
    const q: P2[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const da = (a[axis] - at) * keep, db = (b[axis] - at) * keep;
      if (da >= 0) q.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    p = q;
    if (p.length < 3) return [];
  }
  return p;
}

/**
 * Cloth with a coat of arms: the field in cells, and the charge (the design worn on the men's surcoats and shields) laid on
 * both faces, cut to the same cells so that field and charge ride the wave together. From (x0, y0) at the lower hoist, w by h.
 */
function armsCloth(b: MeshBuilder, x0: number, y0: number, w: number, h: number, nx: number, ny: number, arms: Heraldry): void {
  const off = 0.014, polys = designPolys(arms.pattern).map((poly) => poly.map(([u, v]): P2 => [x0 + ((u + 1) / 2) * w, y0 + ((v + 1) / 2) * h]));
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const xa = x0 + (w * i) / nx, xb = x0 + (w * (i + 1)) / nx, ya = y0 + (h * j) / ny, yb = y0 + (h * (j + 1)) / ny;
    b.quad([xa, ya, 0], [xb, ya, 0], [xb, yb, 0], [xa, yb, 0], arms.field);
    for (const poly of polys) {
      let p = clipTo(poly, xa, ya, xb, yb);
      // (whichever way round the design was drawn)
      let area = 0;
      for (let k = 0; k < p.length; k++) { const q = p[(k + 1) % p.length]; area += p[k][0] * q[1] - q[0] * p[k][1]; }
      if (area < 0) p = p.reverse();
      for (let k = 1; k < p.length - 1; k++) {
        b.tri([p[0][0], p[0][1], off], [p[k][0], p[k][1], off], [p[k + 1][0], p[k + 1][1], off], arms.charge);
        b.tri([p[0][0], p[0][1], -off], [p[k + 1][0], p[k + 1][1], -off], [p[k][0], p[k][1], -off], arms.charge);
      }
    }
  }
}

function clothBuilder(): MeshBuilder {
  const b = new MeshBuilder(7);
  b.layer = Layer.Detail; b.mat = Mat.Cloth; b.flags = F.NoAO; b.jitter = 0.02;
  return b;
}

/** Height of a village standard's pole and of a hanging banner's crossbar (m). */
const STANDARD_H = 6.8, CROSSBAR_H = 3.5;

/** The cloth of a village flag in the space of its pole (docs/OUTFITS.md §Flags and livery): the standard streams along +x, the hanging banner faces ±z. */
export function buildBannerCloth(form: BannerForm, arms: Heraldry): THREE.BufferGeometry {
  const b = clothBuilder();
  if (form === 'standard') {
    const w = 2.5, h = 1.65, x0 = 0.09;
    b.swayFn = (x) => Math.min(1, Math.max(0, (x - x0) / w)) * 1.3;
    armsCloth(b, x0, STANDARD_H - 0.12 - h, w, h, 10, 5, arms);
  } else {
    const w = 0.98, h = 1.5, y1 = CROSSBAR_H - 0.03, y0 = y1 - h;
    b.swayFn = (_x, y) => Math.min(1, Math.max(0, (y1 - y) / (h + 0.4))) * 0.55;
    b.push(); b.translate(0, 0, 0.1);
    armsCloth(b, -w / 2, y0, w, h, 4, 6, arms);
    // two tails below, edged with the charge
    for (const s of [-1, 1]) {
      b.tri([Math.min(0, s * w / 2), y0, 0], [Math.max(0, s * w / 2), y0, 0], [s * w * 0.25, y0 - 0.4, 0], arms.field);
      b.quad([Math.min(0, s * w / 2), y0 - 0.02, 0.012], [Math.max(0, s * w / 2), y0 - 0.02, 0.012], [Math.max(0, s * w / 2), y0 + 0.07, 0.012], [Math.min(0, s * w / 2), y0 + 0.07, 0.012], arms.charge);
    }
    b.pop();
  }
  b.swayFn = null;
  return b.toGeometry({ mat: Mat.Cloth, surf: true, sway: true })!;
}

/** The pole of a village flag, set in the ground: a tall mast on a braced foot, or a post with a crossbar and a gilt spearhead. */
export function buildBannerPole(form: BannerForm): THREE.BufferGeometry {
  const b = new MeshBuilder(11);
  b.layer = Layer.Detail; b.flags = F.Snow;
  if (form === 'standard') {
    b.cyl(0, 0, -0.5, STANDARD_H, 0.085, 0.05, 7, COL.timberDark);
    b.blob(0, STANDARD_H + 0.09, 0, 0.11, 0.13, 0.11, COL.gold, 0.06);
    b.box(-0.3, -0.3, -0.3, 0.3, 0.22, 0.3, { side: COL.stoneGrey, top: COL.stone });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.785, c = Math.cos(a), n = Math.sin(a);
      b.tube([c * 0.62, -0.05, n * 0.62], [c * 0.07, 0.95, n * 0.07], 0.04, 0.035, 5, COL.timber);
    }
  } else {
    b.cyl(0, 0, -0.5, CROSSBAR_H + 0.22, 0.06, 0.042, 6, COL.timberDark);
    b.tube([-0.58, CROSSBAR_H, 0.06], [0.58, CROSSBAR_H, 0.06], 0.026, 0.026, 5, COL.timber);
    for (const s of [-1, 1]) b.blob(s * 0.6, CROSSBAR_H, 0.06, 0.045, 0.045, 0.045, COL.gold, 0.06);
    b.cyl(0, 0, CROSSBAR_H + 0.22, CROSSBAR_H + 0.34, 0.05, 0.075, 5, COL.gold);
    b.cyl(0, 0, CROSSBAR_H + 0.34, CROSSBAR_H + 0.58, 0.075, 0.004, 5, COL.gold);
    b.box(-0.13, -0.3, -0.13, 0.13, 0.14, 0.13, COL.stoneGrey);
  }
  return b.toGeometry({ mat: Mat.Opaque, surf: true, aoHeight: 0.4, aoStrength: 0.25 })!;
}

export function buildFlagGeometry(w: number, h: number, color: number, color2: number | undefined, kind: string, arms?: Heraldry): THREE.BufferGeometry {
  if (arms && kind !== 'pennant') {
    // a flag over a keep or a hall: the whole arms
    const c = clothBuilder();
    c.swayFn = (x) => Math.min(1, Math.max(0, (x - 0.06) / w)) * 1.25;
    armsCloth(c, 0.06, -h, w, h, 8, 4, arms);
    c.swayFn = null;
    return c.toGeometry({ mat: Mat.Cloth, surf: true, sway: true })!;
  }
  const b = new MeshBuilder(7);
  b.layer = Layer.Detail;
  b.mat = Mat.Cloth;
  b.flags = F.NoAO;
  b.jitter = 0.02;
  const nx = 6, ny = 3;
  const x0 = 0.06;
  b.swayFn = (x) => Math.min(1, Math.max(0, (x - x0) / w)) * 1.25;
  const c2 = color2 ?? COL.gold;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const xa = x0 + (w * i) / nx, xb = x0 + (w * (i + 1)) / nx;
      let ya = -h + (h * j) / ny, yb = -h + (h * (j + 1)) / ny;
      if (kind === 'pennant') {
        // Tapering triangle: shrink towards the tip.
        const ta = 1 - i / nx, tb = 1 - (i + 1) / nx;
        const ca = -h / 2, hb = h / 2;
        const yaA = ca + (ya + h / 2) * ta, ybA = ca + (yb + h / 2) * ta;
        const yaB = ca + (ya + h / 2) * tb, ybB = ca + (yb + h / 2) * tb;
        void hb;
        const col = j === 1 ? c2 : color;
        b.quad([xa, yaA, 0], [xb, yaB, 0], [xb, ybB, 0], [xa, ybA, 0], col);
        continue;
      }
      if (kind === 'standard' && i === nx - 1 && j === 1) {
        // Swallow-tail notch.
        b.tri([xa, ya, 0], [xb, ya - 0.05, 0], [xa + (xb - xa) * 0.3, (ya + yb) / 2, 0], color);
        b.tri([xa + (xb - xa) * 0.3, (ya + yb) / 2, 0], [xb, yb + 0.05, 0], [xa, yb, 0], color);
        continue;
      }
      // Field with a central pale (vertical stripe) of the second tincture.
      const pale = i === 2 || i === 3;
      const col = pale && kind !== 'standard' ? c2 : color;
      void ya; void yb;
      ya = -h + (h * j) / ny; yb = -h + (h * (j + 1)) / ny;
      b.quad([xa, ya, 0], [xb, ya, 0], [xb, yb, 0], [xa, yb, 0], col);
    }
  }
  // Hem at the hoist.
  b.quad([0.02, -h, 0], [x0, -h, 0], [x0, 0, 0], [0.02, 0, 0], shade(color, 0.7));
  b.swayFn = null;
  return b.toGeometry({ mat: Mat.Cloth, surf: true, sway: true })!;
}
