// The ploughman's gear (docs/WORKSHOPS.md §The plough team): the heavy plough — a fore-carriage on two wheels, a beam, the iron coulter that
// slits the sward, the share under it, the mouldboard that turns the slice over to the right, and two stilts to steer by — and the yoke that
// lies on the necks of a pair of oxen, with the draught pole back to the plough. Drawn by the siege works' layer, like the wagons. Front +z.
// (The right of one facing +z is −x.) The plough stands on the ground at y = 0 with its share at the origin; the yoke's origin is the middle of its beam.
import { COL } from './buildings/style';
import { F, Layer, MeshBuilder, shade } from './core/builder';
import { wheel } from './roadWorks';
import type { SiegeModel } from './siege';

const WOOD = 0x7a5c3c, WOOD_D = 0x55402a, WOOD_L = 0x9a7a52, IRON = COL.iron, STEEL = 0x9aa0a4, EARTH = 0x4a3524, EARTH_L = 0x63482f;

export function ploughModel(lod: 0 | 1): SiegeModel {
  const b = new MeshBuilder(83);
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    // the beam, bowed a little, from the foot of the stilts to the fore-carriage
    b.beam([0, 0.44, -0.62], [0, 0.66, 0.45], 0.13, 0.13, WOOD);
    b.beam([0, 0.66, 0.42], [0, 0.6, 1.72], 0.12, 0.12, WOOD);
    // the sole that slides in the furrow, and the post that ties it to the beam
    b.box(-0.07, -0.06, -0.85, 0.09, 0.1, 0.02, { side: WOOD_D, top: WOOD });
    b.beam([0, 0.05, -0.3], [0, 0.55, -0.16], 0.1, 0.12, WOOD_D);
    b.beam([0, 0.05, -0.72], [0, 0.47, -0.55], 0.09, 0.1, WOOD_D);
    // the mouldboard: from behind the share out to the right, leaning over more the further back it goes
    const n = lod === 0 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const p = (t: number): [[number, number, number], [number, number, number]] => {
        const z = 0.04 - t * 0.98, x = 0.05 + 0.36 * t * t + 0.05 * t;
        return [[-x, 0.0 + 0.03 * t, z], [-x - 0.02 - 0.2 * t, 0.36 + 0.12 * t, z + 0.02]];
      };
      const [a0, a1] = p(i / n), [b0, b1] = p((i + 1) / n);
      const c = i % 2 ? WOOD : shade(WOOD, 0.92);
      b.quad(a0, b0, b1, a1, c);
      b.quad(b0, a0, a1, b1, shade(c, 0.75));
    }
    // the axle of the fore-carriage and the bolster the beam rests on
    b.box(-0.42, 0.3, 1.33, 0.42, 0.4, 1.43, WOOD_D);
    b.box(-0.16, 0.4, 1.32, 0.16, 0.56, 1.44, WOOD_D);
    // the stilts: gripped by the ploughman, with a rung between them
    b.beam([-0.06, 0.12, -0.6], [-0.27, 0.9, -1.36], 0.06, 0.07, WOOD);
    b.beam([0.05, 0.12, -0.6], [0.27, 0.9, -1.36], 0.06, 0.07, WOOD);
    b.beam([-0.27, 0.9, -1.34], [-0.29, 0.93, -1.56], 0.045, 0.045, WOOD_L);
    b.beam([0.27, 0.9, -1.34], [0.29, 0.93, -1.56], 0.045, 0.045, WOOD_L);
    b.beam([-0.2, 0.62, -1.08], [0.2, 0.62, -1.08], 0.04, 0.04, WOOD_L);
  });
  b.state({ layer: Layer.Detail, flags: F.Plain }, () => {
    // the coulter wedged through the beam, the share before the sole, and the bands
    b.beam([0, 0.86, 0.36], [0, -0.07, 0.5], 0.03, 0.09, IRON);
    b.quad([0, -0.09, 0.38], [-0.2, -0.07, -0.1], [0.0, 0.1, -0.04], [0, 0.0, 0.3], STEEL);
    b.quad([-0.2, -0.07, -0.1], [0, -0.09, 0.38], [0, 0.0, 0.3], [0.0, 0.1, -0.04], shade(STEEL, 0.7));
    b.quad([0.1, -0.07, -0.06], [0, -0.09, 0.38], [0, 0.0, 0.3], [0.05, 0.1, -0.04], STEEL);
    b.box(-0.075, 0.58, 0.28, 0.075, 0.76, 0.34, IRON);
    b.box(-0.07, 0.53, 1.5, 0.07, 0.68, 1.56, IRON);
    b.push(); b.translate(0, 0.6, 1.76); b.rotX(Math.PI / 2); b.cyl(0, 0, -0.03, 0.03, 0.07, 0.07, 6, IRON, { bottom: true }); b.pop();
  });
  // the slice of earth rising along the mouldboard and falling over to the right (shown while the share is in the ground)
  const part = new MeshBuilder(84);
  part.state({ layer: Layer.Detail, flags: F.Plain }, () => {
    const n = lod === 0 ? 7 : 4;
    const ring = (t: number): Array<[number, number, number]> => {
      // flat on the ground at the share, on edge half way, over on its face behind
      const z = 0.3 - t * 1.75, turn = Math.min(1, t * 1.15) * 2.5, cx = 0.08 + 0.42 * Math.min(1, t * 1.2), w = 0.26, th = 0.11;
      const up = 0.02 + 0.2 * Math.sin(Math.min(1, t * 1.1) * Math.PI);
      const ca = Math.cos(turn), sa = Math.sin(turn);
      const at = (u: number, v: number): [number, number, number] => [-(cx - u * ca + v * sa), up + Math.max(-0.04, u * sa + v * ca * 0.8), z];
      return [at(w, 0), at(w * 0.3, th), at(-w, th * 0.6), at(-w, -th * 0.4)];
    };
    for (let i = 0; i < n; i++) {
      const p = ring(i / n), q = ring((i + 1) / n);
      for (let k = 0; k < 4; k++) {
        const c = (i + k) % 3 === 0 ? EARTH_L : (i + k) % 2 ? EARTH : shade(EARTH, 0.85), k1 = (k + 1) % 4;
        part.quad(p[k], q[k], q[k1], p[k1], c);
        part.quad(q[k], p[k], p[k1], q[k1], shade(c, 0.8));
      }
    }
    for (const [x, z, r] of [[0.62, -0.75, 0.07], [0.7, -1.2, 0.09], [0.44, -1.5, 0.08], [0.78, -1.55, 0.06], [0.3, -1.15, 0.05]] as const) {
      part.blob(-x, 0.04, z, r * 1.3, r, r, (_x, ny) => (ny > 0.1 ? EARTH_L : EARTH), 0.35, 0, Math.round(x * 90));
    }
  });
  const sides = lod === 0 ? 12 : 7;
  return {
    body: b, part, pivot: [0, 0, 0], fire: [[0, 0.8, 0.3]],
    wheels: [{ b: wheel(0.35, sides, WOOD_D, WOOD, 6), pivot: [-0.5, 0.35, 1.38], r: 0.35 }, { b: wheel(0.35, sides, WOOD_D, WOOD, 6), pivot: [0.5, 0.35, 1.38], r: 0.35 }],
  };
}

/** Half the distance between the necks of a yoked pair (m). */
export const YOKE_HALF = 0.56;

export function yokeModel(lod: 0 | 1): SiegeModel {
  const b = new MeshBuilder(87);
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    // the beam, hollowed over each neck
    const xs = [-0.98, -0.78, -YOKE_HALF, -0.32, 0, 0.32, YOKE_HALF, 0.78, 0.98], ys = [0, 0.02, 0.06, 0.02, -0.02, 0.02, 0.06, 0.02, 0];
    for (let i = 0; i + 1 < xs.length; i++) b.beam([xs[i], ys[i], 0], [xs[i + 1], ys[i + 1], 0], 0.13, 0.12, i % 2 ? WOOD : shade(WOOD, 0.93));
    // the bows: bent ash under each neck
    for (const sx of [-1, 1]) {
      const cx = sx * YOKE_HALF, n = lod === 0 ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const p = (t: number): [number, number, number] => { const a = Math.PI * t; return [cx - Math.cos(a) * 0.23, 0.04 - Math.sin(a) * 0.62, 0]; };
        b.beam(p(i / n), p((i + 1) / n), 0.045, 0.045, WOOD_L);
      }
      for (const s of [-1, 1]) b.beam([cx + s * 0.23, 0.0, 0], [cx + s * 0.23, 0.15, 0], 0.045, 0.045, WOOD_L);
    }
  });
  b.state({ layer: Layer.Detail, flags: F.Plain }, () => {
    b.box(-0.06, -0.1, -0.075, 0.06, 0.06, 0.075, IRON);
  });
  // the draught pole, one metre long (stretched to the plough by the renderer)
  const part = new MeshBuilder(88);
  part.state({ layer: Layer.Wall, flags: F.Snow }, () => { part.beam([0, 0, 0.12], [0, 0, -1], 0.085, 0.085, WOOD_L); });
  return { body: b, part, pivot: [0, -0.06, 0], fire: [[0, 0.2, 0]] };
}
