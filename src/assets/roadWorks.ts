// What rolls along the roads (owner's pass, Dec 2026; docs/ROADS.md): the trader's laden wagon under its canvas hoops, and the noble's
// carriage — a painted body slung on four wheels, with curtains, a gilt cornice, a box for the coachman and a chest strapped behind.
// Built like the siege works (src/assets/siege.ts): a body, and here four wheels of their own that turn as it goes. Front +z, the
// ground at y = 0, the middle of the bed at the origin.
import { COL } from './buildings/style';
import { F, Layer, MeshBuilder, shade } from './core/builder';
import type { SiegeModel } from './siege';

const WOOD = 0x7a5c3c, WOOD_D = 0x55402a, WOOD_L = 0x9a7a52, IRON = COL.iron, CANVAS = 0xd9cdb0, CANVAS_D = 0xbfb08e, SACK = 0xb79c6c, GILT = 0xc9a24a;
/** The colours of a house: body, trim and curtain. */
export const COACH_COLOURS: ReadonlyArray<readonly [number, number, number]> = [
  [0x7c2430, GILT, 0xd8c9a0], [0x27456e, GILT, 0xb8c6d8], [0x2f5a3c, GILT, 0xd9d2a8], [0x5a2f62, 0xd0b060, 0xcbb9d6], [0x3a3631, GILT, 0xa83238], [0x9c6a1c, 0x2c2a28, 0xe0d3ad],
];

/** One spoked wheel about its own axle (local x), radius `r`. */
export function wheel(r: number, sides: number, rim: number, spoke: number, spokes: number, painted = false): MeshBuilder {
  const b = new MeshBuilder(61);
  b.state({ layer: Layer.Detail, flags: painted ? F.Snow | F.Plain : F.Snow }, () => {
    const t = 0.055;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      b.beam([0, Math.cos(a0) * (r - 0.05), Math.sin(a0) * (r - 0.05)], [0, Math.cos(a1) * (r - 0.05), Math.sin(a1) * (r - 0.05)], t * 2, 0.11, i % 2 ? rim : shade(rim, 0.92));
    }
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      b.beam([0, Math.cos(a) * 0.07, Math.sin(a) * 0.07], [0, Math.cos(a) * (r - 0.08), Math.sin(a) * (r - 0.08)], 0.045, 0.05, spoke);
    }
    b.push(); b.rotZ(Math.PI / 2); b.cyl(0, 0, -0.1, 0.1, 0.09, 0.09, 8, { side: IRON, top: IRON, bottom: IRON }, { bottom: true }); b.pop();
  });
  return b;
}

function axles(b: MeshBuilder, half: number, zs: readonly number[], ys: readonly number[]): void {
  zs.forEach((z, i) => b.box(-half, ys[i] - 0.06, z - 0.06, half, ys[i] + 0.06, z + 0.06, WOOD_D));
}

/** The trader's wagon: high sides, hoops with canvas over the back half, sacks and bales in the front. */
export function wagonModel(lod: 0 | 1): SiegeModel {
  const b = new MeshBuilder(67);
  const W = 0.82, L = 1.8, Y = 0.92;
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    b.box(-W, Y, -L, W, Y + 0.1, L, { side: WOOD, top: WOOD_L });
    for (const sx of [-1, 1]) {
      const x = sx * W;
      for (let i = 0; i < 3; i++) b.box(Math.min(x, x + sx * 0.05), Y + 0.1 + i * 0.16, -L, Math.max(x, x + sx * 0.05), Y + 0.23 + i * 0.16, L, i % 2 ? WOOD : shade(WOOD, 1.08));
      if (lod === 0) for (let i = 0; i < 5; i++) { const z = -L + 0.1 + i * ((2 * L - 0.2) / 4); b.box(Math.min(x + sx * 0.04, x + sx * 0.1), Y - 0.06, z - 0.04, Math.max(x + sx * 0.04, x + sx * 0.1), Y + 0.64, z + 0.04, WOOD_D); }
    }
    for (const z of [-L, L - 0.05]) b.box(-W, Y + 0.1, z, W, Y + 0.52, z + 0.05, WOOD);
    // the box the carter sits on, and the boards under his feet
    b.box(-0.6, Y + 0.1, L - 0.72, 0.6, Y + 0.58, L - 0.3, { side: WOOD_D, top: WOOD_L });
    axles(b, W + 0.22, [-1.15, 1.2], [0.64, 0.56]);
    b.beam([0, 0.86, -1.15], [0, 0.82, 1.2], 0.12, 0.12, WOOD_D);
    // the shafts, to the horse's shoulders
    for (const sx of [-1, 1]) b.beam([sx * 0.46, 0.62, 1.3], [sx * 0.44, 1.02, 4.35], 0.075, 0.075, WOOD_L);
    b.beam([-0.46, 0.62, 1.34], [0.46, 0.62, 1.34], 0.09, 0.09, WOOD_D);
  });
  // canvas on hoops over the load
  b.state({ layer: Layer.Roof, flags: F.Snow }, () => {
    const n = lod === 0 ? 7 : 4, z0 = -L - 0.12, z1 = 0.62, R = W + 0.06, y0 = Y + 0.5;
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI * (i / n), a1 = Math.PI * ((i + 1) / n);
      const p = (a: number): [number, number] => [-Math.cos(a) * R, y0 + Math.sin(a) * 1.02];
      const [x0, ya] = p(a0), [x1, yb] = p(a1);
      const c = i % 2 ? CANVAS : CANVAS_D;
      b.quad([x0, ya, z0], [x0, ya, z1], [x1, yb, z1], [x1, yb, z0], c);
      b.quad([x0, ya, z1], [x0, ya, z0], [x1, yb, z0], [x1, yb, z1], shade(c, 0.6));
    }
    b.poly([[-R, y0, z0], ...Array.from({ length: n - 1 }, (_, i): [number, number, number] => { const a = Math.PI * ((i + 1) / n); return [-Math.cos(a) * R, y0 + Math.sin(a) * 1.02, z0]; }), [R, y0, z0]], shade(CANVAS_D, 0.85));
  });
  b.state({ layer: Layer.Detail, flags: F.Snow }, () => {
    for (const [x, y, z, s] of [[-0.42, 0.16, 0.2, 1], [0.35, 0.16, 0.35, 1.05], [-0.1, 0.5, 0.1, 0.9], [0.4, 0.5, -0.25, 1]] as const) {
      b.blob(x, Y + y + 0.16, z, 0.3 * s, 0.22 * s, 0.36 * s, (_x, ny) => (ny > 0.2 ? shade(SACK, 1.1) : SACK), 0.12, 0, Math.round(x * 50 + 60));
    }
    b.box(-0.6, Y + 0.1, -1.5, 0.1, Y + 0.6, -0.8, { side: 0x8c4a3a, top: 0xa25a46 });
    b.box(0.15, Y + 0.1, -1.55, 0.7, Y + 0.5, -0.7, { side: 0x4f6a86, top: 0x5f7c9a });
    // a water barrel slung at the side
    b.push(); b.translate(W + 0.22, Y + 0.05, 0.1); b.rotX(Math.PI / 2); b.cyl(0, 0, -0.3, 0.3, 0.17, 0.17, 8, { side: WOOD, top: WOOD_L, bottom: WOOD_L }, { bottom: true }); b.pop();
  });
  const sides = lod === 0 ? 14 : 8;
  return {
    body: b, part: null, pivot: [0, 0, 0], fire: [[0, 1.6, -0.6], [0, 1.4, 0.6]],
    wheels: [
      { b: wheel(0.64, sides, WOOD_D, WOOD, 10), pivot: [-W - 0.18, 0.64, -1.15], r: 0.64 }, { b: wheel(0.64, sides, WOOD_D, WOOD, 10), pivot: [W + 0.18, 0.64, -1.15], r: 0.64 },
      { b: wheel(0.56, sides, WOOD_D, WOOD, 8), pivot: [-W - 0.18, 0.56, 1.2], r: 0.56 }, { b: wheel(0.56, sides, WOOD_D, WOOD, 8), pivot: [W + 0.18, 0.56, 1.2], r: 0.56 },
    ],
  };
}

/** The noble's carriage in the colours of a house. */
export function coachModel(lod: 0 | 1, variant = 0): SiegeModel {
  const [paint, trim, curtain] = COACH_COLOURS[((variant % COACH_COLOURS.length) + COACH_COLOURS.length) % COACH_COLOURS.length];
  const b = new MeshBuilder(71);
  const W = 0.84, Y = 0.94, Z0 = -1.35, Z1 = 1.0, H = 1.55;
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    // frame and sill
    b.beam([0, 0.8, -1.5], [0, 0.78, 1.55], 0.16, 0.16, WOOD_D);
    axles(b, W + 0.24, [-1.2, 1.35], [0.7, 0.56]);
    b.box(-W, Y, Z0, W, Y + 0.1, Z1, { side: trim, top: WOOD_D });
  });
  b.state({ layer: Layer.Wall, flags: F.Snow | F.Plain }, () => {
    // the body: lower panels painted, windows between posts, curtains drawn inside
    for (const sx of [-1, 1]) {
      const x0 = sx > 0 ? W - 0.07 : -W, x1 = sx > 0 ? W : -W + 0.07;
      b.box(x0, Y + 0.1, Z0, x1, Y + 0.78, Z1, paint);
      b.box(sx > 0 ? W : -W - 0.02, Y + 0.72, Z0, sx > 0 ? W + 0.02 : -W, Y + 0.8, Z1, trim);
      for (const z of [Z0, -0.62, 0.22, Z1 - 0.1]) b.box(x0, Y + 0.78, z, x1, Y + H, z + 0.1, shade(paint, 0.85));
      b.box(sx > 0 ? W - 0.09 : -W + 0.05, Y + 0.78, Z0 + 0.1, sx > 0 ? W - 0.05 : -W + 0.09, Y + H, Z1 - 0.1, curtain);
      // the door's frame and its arms
      if (lod === 0) {
        b.box(sx > 0 ? W : -W - 0.025, Y + 0.14, -0.6, sx > 0 ? W + 0.025 : -W, Y + 0.7, -0.55, trim);
        b.box(sx > 0 ? W : -W - 0.025, Y + 0.14, 0.2, sx > 0 ? W + 0.025 : -W, Y + 0.7, 0.25, trim);
        b.box(sx > 0 ? W : -W - 0.03, Y + 0.3, -0.32, sx > 0 ? W + 0.03 : -W, Y + 0.6, -0.04, trim);
        b.box(sx > 0 ? W + 0.03 : -W - 0.1, Y - 0.3, -0.45, sx > 0 ? W + 0.1 : -W - 0.03, Y - 0.25, 0.1, IRON);
      }
    }
    for (const z of [Z0, Z1 - 0.07]) b.box(-W, Y + 0.1, z, W, Y + H, z + 0.07, paint);
    // the coachman's box and footboard, and the chest behind
    b.box(-0.6, Y - 0.04, Z1 + 0.02, 0.6, Y + 0.72, Z1 + 0.62, { side: shade(paint, 0.8), top: WOOD_D });
  });
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    b.box(-0.62, Y - 0.1, Z1 + 0.62, 0.62, Y + 0.24, Z1 + 0.96, { side: WOOD_D, top: WOOD });
    b.box(-0.62, Y - 0.08, Z0 - 0.56, 0.62, Y + 0.46, Z0 - 0.04, { side: 0x5b3d22, top: 0x6f4b2b });
    for (const x of [-0.4, 0.34]) b.box(x, Y - 0.09, Z0 - 0.58, x + 0.06, Y + 0.48, Z0 - 0.03, IRON);
    // the pole between the two horses, and the bar they pull on
    b.beam([0, 0.66, 1.35], [0, 0.98, 4.9], 0.085, 0.085, WOOD_L);
    b.beam([-0.95, 0.72, 2.7], [0.95, 0.72, 2.7], 0.08, 0.08, WOOD_D);
  });
  // the roof: a low barrel, gilt at the eaves, with a finial at each corner
  b.state({ layer: Layer.Roof, flags: F.Snow | F.Plain }, () => {
    const n = lod === 0 ? 6 : 3, R = W + 0.1, y0 = Y + H, z0 = Z0 - 0.1, z1 = Z1 + 0.12, rise = 0.34;
    const p = (i: number): [number, number] => { const a = Math.PI * (i / n); return [-Math.cos(a) * R, y0 + Math.sin(a) * rise]; };
    for (let i = 0; i < n; i++) {
      const [x0, ya] = p(i), [x1, yb] = p(i + 1);
      b.quad([x0, ya, z0], [x0, ya, z1], [x1, yb, z1], [x1, yb, z0], i % 2 ? shade(paint, 0.72) : shade(paint, 0.78));
    }
    for (const z of [z0, z1]) {
      const pts: Array<[number, number, number]> = Array.from({ length: n + 1 }, (_, i) => { const [x, y] = p(i); return [x, y, z]; });
      b.poly(z === z0 ? pts : pts.reverse(), trim);
    }
    b.box(-R, y0 - 0.06, z0, R, y0 + 0.015, z1, trim);
    for (const sx of [-1, 1]) for (const z of [z0 + 0.08, z1 - 0.08]) { b.push(); b.translate(sx * (R - 0.08), y0, z); b.lathe([[0.05, 0], [0.075, 0.07], [0.02, 0.2]], 6, [trim, trim]); b.pop(); }
  });
  const sides = lod === 0 ? 16 : 8, rim = shade(paint, 0.7);
  return {
    body: b, part: null, pivot: [0, 0, 0], fire: [[0, 1.8, 0], [0, 1.4, -0.8]],
    wheels: [
      { b: wheel(0.7, sides, rim, trim, 12, true), pivot: [-W - 0.2, 0.7, -1.2], r: 0.7 }, { b: wheel(0.7, sides, rim, trim, 12, true), pivot: [W + 0.2, 0.7, -1.2], r: 0.7 },
      { b: wheel(0.56, sides, rim, trim, 10, true), pivot: [-W - 0.2, 0.56, 1.35], r: 0.56 }, { b: wheel(0.56, sides, rim, trim, 10, true), pivot: [W + 0.2, 0.56, 1.35], r: 0.56 },
    ],
  };
}
