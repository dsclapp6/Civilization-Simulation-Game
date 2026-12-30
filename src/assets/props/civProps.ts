// Props of the civilization pass (docs/CIV.md §5, §7, §8): the results of the new work and the materials on building
// sites, as world props (SimView.worldProps, fed by the economy's prop feed). Carcasses hanging (from a hook at the
// slaughterhouse's rail, or from sheerlegs in a yard) and on the block, a hide stretched on its frame, joints of meat on
// a rack, a tallow pot over embers; brick hacks at kilns, clay heaps at pits, salt heaps at the pans, trunks stacked at
// lumber camps; squared timber, straw bundles (thatch) at sites. Piles grow with `size` (1..8). Origin at the base
// centre, front +z, like every prop.
import { F, Mat, type MeshBuilder } from '../core/builder';
import { COL } from '../buildings/style';

type Fn = (b: MeshBuilder, r: () => number, lod: 0 | 1 | 2, meta: { emitters: { kind: 'smoke' | 'fire' | 'sparks' | 'hearth_smoke'; pos: [number, number, number]; rate: number }[] }, size: number) => void;

const FLESH = 0xc98272, FLESH_D = 0x9c4c40, FAT = 0xe9d6c0, WOOD = 0x7a5a3a, WOOD_D = 0x5a412b, BARK = COL.bark, LOG_END = 0xc9a77a;
const HIDE_OUT = 0x8c6446, HIDE_IN = 0xd9c09c, BRICK = [0x9a5038, 0xa85c40, 0x8a4630, 0xb06848], CLAY = 0xb7834c, SALT = 0xf0ece2;
const STRAW = 0xd6b766, STRAW_D = 0xb8984e;

/** A dressed carcass hanging head down from a gambrel whose hook is at (0, top, 0). */
function carcass(b: MeshBuilder, top: number, r: () => number, lod: 0 | 1 | 2): void {
  const big = r() < 0.3;
  const k = big ? 1.25 : 1;
  b.beam([0, top + 0.18, 0], [0, top - 0.02, 0], 0.025, 0.025, COL.iron);
  b.beam([-0.24 * k, top - 0.04, 0], [0.24 * k, top - 0.04, 0], 0.05, 0.05, WOOD_D);
  for (const sx of [-1, 1]) b.beam([sx * 0.2 * k, top - 0.04, 0], [sx * 0.1 * k, top - 0.42 * k, 0.01], 0.07, 0.07, FLESH_D);
  const cy = top - 0.42 * k - 0.48 * k;
  b.blob(0, cy, 0, 0.2 * k, 0.5 * k, 0.16 * k, (nx, ny, nz) => (nz > 0.35 ? FAT : ny < -0.6 ? FLESH_D : FLESH), 0.12, lod === 0 ? 1 : 0, Math.floor(r() * 100));
  // the opened belly
  if (lod === 0) b.box(-0.035, cy - 0.38 * k, 0.12 * k, 0.035, cy + 0.36 * k, 0.15 * k, 0x6e2a24);
  b.blob(0, cy - 0.58 * k, 0.03, 0.1 * k, 0.12 * k, 0.11 * k, FLESH, 0.15, 0, 3);
}

/** A cage of the wild tribes: a pole every hand's breadth, rails lashed round them with hide, more poles across the top, bracken on the floor.
 *  The gate is at +z. `how`: shut, its gate swung out, or two poles of the back wall pushed aside. */
function cage(b: MeshBuilder, r: () => number, lod: 0 | 1 | 2, how: 'shut' | 'gate' | 'back'): void {
  const H = 1.2, top = 2.02, n = lod === 2 ? 5 : 8, sides = lod === 0 ? 5 : 4, HIDE = 0xa88a62;
  const pole = (x: number, z: number, dx = 0, dz = 0, t = 0.042): void => { const j = (r() - 0.5) * 0.07, h = top + 0.08 + r() * 0.34; b.tube([x, -0.25, z], [x + dx + j, h, z + dz + (r() - 0.5) * 0.07], t + r() * 0.012, t * 0.8, sides, { side: r() < 0.5 ? WOOD : WOOD_D, top: LOG_END, bottom: LOG_END }); };
  const rail = (a: [number, number, number], c: [number, number, number]): void => { b.tube(a, c, 0.045, 0.038, sides, { side: WOOD_D, top: LOG_END, bottom: LOG_END }); };
  const tie = (x: number, y: number, z: number): void => { if (lod === 0) { b.box(x - 0.062, y - 0.05, z - 0.062, x + 0.062, y + 0.05, z + 0.062, HIDE); if (r() < 0.25) b.beam([x, y - 0.04, z], [x + 0.05, y - 0.24, z + 0.03], 0.018, 0.012, HIDE); } };
  // the corners, stout
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.tube([sx * H, -0.3, sz * H], [sx * (H - 0.03), top + 0.34, sz * (H - 0.03)], 0.085, 0.07, sides, { side: BARK, top: LOG_END, bottom: LOG_END });
  const across = (i: number): number => -H + ((2 * H) * i) / n;
  for (let i = 1; i < n; i++) {
    const t = across(i), mid = Math.abs(t) < 0.66;
    pole(-H, t); pole(H, t);
    if (!(mid && how === 'gate')) pole(t, H);
    if (mid && how === 'back') { if (Math.abs(t) > 0.45) pole(t, -H, Math.sign(t || 1) * 0.3, -0.2); } else pole(t, -H);
  }
  for (const y of [0.34, 1.86, 1.12]) {
    rail([-H, y, -H - 0.1], [-H, y + 0.03, H + 0.1]); rail([H, y + 0.02, -H - 0.1], [H, y, H + 0.1]);
    if (how !== 'gate' || y > 1.8) rail([-H - 0.1, y, H], [H + 0.1, y + 0.02, H]); else { rail([-H - 0.1, y, H], [-0.66, y, H]); rail([0.66, y, H], [H + 0.1, y, H]); }
    if (how !== 'back' || y > 1.8) rail([-H - 0.1, y + 0.02, -H], [H + 0.1, y, -H]); else { rail([-H - 0.1, y, -H], [-0.6, y - 0.05, -H]); rail([0.6, y - 0.05, -H], [H + 0.1, y, -H]); }
    for (let i = 0; i <= n; i += 4) { const t = across(i); if (y === 1.12) break; tie(-H, y, t); tie(H, y, t); tie(t, y, H); if (how !== 'back' || Math.abs(t) > 0.6) tie(t, y, -H); }
  }
  // across the top, with boughs thrown over one corner
  for (let i = 0; i <= n; i += lod === 0 ? 1 : 2) { const t = across(i); b.tube([-H - 0.16, top - 0.02 + r() * 0.05, t], [H + 0.16, top + r() * 0.05, t + (r() - 0.5) * 0.12], 0.036, 0.03, 5, { side: WOOD, top: LOG_END, bottom: LOG_END }); }
  if (lod < 2) for (let i = 0; i < 5; i++) b.blob(-0.6 + r() * 0.7, top + 0.12, -0.6 + r() * 0.6, 0.4, 0.07, 0.3, i % 2 ? 0x5c5a34 : 0x6e5c38, 0.2, 0, i);
  // the gate: its own frame, swung out on hide hinges
  if (how === 'gate') {
    const a = 1.95, c = Math.cos(a), s = Math.sin(a), g = (u: number, y: number): [number, number, number] => [0.66 - u * c * 1 , y, H + u * s];
    for (let i = 0; i < 4; i++) b.tube(g(0.1 + i * 0.37, 0.1), g(0.1 + i * 0.37, 1.8), 0.04, 0.034, sides, { side: WOOD, top: LOG_END, bottom: LOG_END });
    rail(g(0, 1.5), g(1.3, 1.5));
  } else if (lod === 0) { b.tube([0.2, 1.12, H + 0.02], [0.52, 1.14, H + 0.09], 0.03, 0.022, 6, LOG_END); }
  // bracken underfoot, and what is left of somebody's dinner
  for (let i = 0; i < (lod === 0 ? 4 : 3); i++) b.blob(-0.8 + r() * 1.6, 0.03, -0.8 + r() * 1.6, 0.3 + r() * 0.2, 0.05, 0.24, i % 3 ? 0x8a6a38 : 0x6e5a30, 0.3, 0, i);
  if (lod === 0) { for (let i = 0; i < 4; i++) { const x = 0.3 + r() * 0.6, z = -0.2 + r() * 0.8; b.beam([x, 0.09, z], [x + 0.16, 0.1, z + 0.09], 0.03, 0.02, 0xe0d6bc); } }
}

/** What was taken off a prisoner, laid out: a shield, a sword in its scabbard, a helmet on a folded coat, a belt with its purse, and his boots.
 *  `base`: the height it lies at (a bench); the boots stand on the floor before it (docs/HERO.md §Your gear). */
export function captiveGear(b: MeshBuilder, base: number, lod: 0 | 1 | 2): void {
  const STEEL = 0xa8aeb2, STEEL_D = 0x7e868c, LEATHER = 0x5a3b22, COAT = 0x7a2f2a, sides = lod === 0 ? 10 : 7;
  // the shield, leaning back, its boss to the room
  b.push(); b.translate(-0.42, base + 0.36, -0.12); b.rotX(-0.2);
  const ring = (r: number, z: number): [number, number, number][] => Array.from({ length: sides + 2 }, (_, i) => { const a = (i / (sides + 2)) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, z] as [number, number, number]; });
  b.poly(ring(0.36, 0.0), 0x8a3a2c); b.poly(ring(0.36, -0.03).reverse(), WOOD_D);
  b.poly(ring(0.2, 0.006), 0xd8c89a);
  b.blob(0, 0, 0.03, 0.085, 0.085, 0.06, STEEL, 0.05, 0, 3);
  if (lod === 0) { const o = ring(0.355, 0.012); for (let i = 0; i < o.length; i++) b.beam(o[i], o[(i + 1) % o.length], 0.03, 0.03, STEEL_D); }
  b.pop();
  // the coat, folded, the helmet on it
  b.box(0.0, base, -0.2, 0.46, base + 0.1, 0.16, { side: COAT, top: 0x8c3a33 });
  b.box(0.02, base + 0.1, -0.18, 0.44, base + 0.16, 0.12, { side: 0x6a2824, top: COAT });
  b.lathe([[0.135, 0], [0.14, 0.08], [0.11, 0.17], [0.05, 0.22], [0.0, 0.235]].map(([r, y]) => [r, y + base + 0.16] as [number, number]), sides, STEEL);
  b.box(-0.016, base + 0.2, 0.1, 0.016, base + 0.32, 0.15, STEEL_D);
  // the sword along the front edge, in its scabbard
  b.beam([-0.5, base + 0.03, 0.2], [0.36, base + 0.03, 0.22], 0.055, 0.03, LEATHER);
  b.beam([0.42, base + 0.04, 0.12], [0.42, base + 0.04, 0.33], 0.03, 0.03, STEEL_D);
  b.beam([0.43, base + 0.04, 0.222], [0.58, base + 0.04, 0.226], 0.032, 0.032, 0x3a2618);
  b.blob(0.62, base + 0.04, 0.228, 0.034, 0.034, 0.034, STEEL, 0.05, 0, 5);
  // the belt and the purse
  if (lod < 2) { b.box(0.52, base, -0.14, 0.7, base + 0.03, 0.04, LEATHER); b.blob(0.61, base + 0.08, -0.05, 0.075, 0.08, 0.065, 0x9a7440, 0.12, 0, 7); }
  // his boots, on the ground
  for (const x of [-0.24, -0.06]) { b.box(x - 0.05, 0, 0.32, x + 0.05, 0.07, 0.56, LEATHER); b.cyl(x, 0.37, 0.06, 0.3, 0.06, 0.068, 7, { side: LEATHER, top: 0x2a1a10 }); }
}

export const CIV_PROPS: Record<string, Fn> = {
  captive_gear(b, r, lod) {
    // a hide spread by the fire, a split log across it, and what they took on the log
    b.push(); b.scale(1.12, 1, 1);
    b.blob(0, 0.012, 0.12, 0.86, 0.03, 0.62, HIDE_OUT, 0.2, 0, 2 + Math.floor(r() * 9));
    b.pop();
    b.tube([-0.78, 0.1, -0.02], [0.8, 0.1, 0.0], 0.15, 0.14, lod === 0 ? 8 : 6, { side: BARK, top: LOG_END, bottom: LOG_END });
    b.box(-0.76, 0.2, -0.22, 0.78, 0.26, 0.2, WOOD);
    captiveGear(b, 0.26, lod);
  },
  pole_cage(b, r, lod) { cage(b, r, lod, 'shut'); },
  pole_cage_open(b, r, lod) { cage(b, r, lod, 'gate'); },
  pole_cage_gap(b, r, lod) { cage(b, r, lod, 'back'); },
  carcass_hook(b, r, lod) { carcass(b, 2.12, r, lod); },
  carcass_hanging(b, r, lod) {
    // sheerlegs: two poles crossing over the carcass, a third behind as a prop
    for (const sx of [-1, 1]) b.beam([sx * 0.75, 0, 0.25], [0, 2.55, 0], 0.07, 0.07, WOOD);
    b.beam([0, 0, -0.9], [0, 2.5, 0], 0.07, 0.07, WOOD_D);
    b.beam([0, 2.5, 0], [0, 2.3, 0], 0.02, 0.02, COL.rope);
    carcass(b, 2.32, r, lod);
  },
  carcass_block(b, r, lod) {
    // a heavy trestle bench, a side of meat on it, joints cut off, the cleaver
    b.box(-0.75, 0.72, -0.32, 0.75, 0.84, 0.32, { side: WOOD, top: 0xa48058 });
    for (const x of [-0.6, 0.6]) for (const z of [-0.24, 0.24]) b.box(x - 0.05, 0, z - 0.05, x + 0.05, 0.72, z + 0.05, WOOD_D);
    b.blob(-0.15, 0.95, 0, 0.5, 0.12, 0.24, (nx, ny) => (ny > 0.4 ? FAT : FLESH), 0.12, 0, Math.floor(r() * 50));
    for (let i = 0; i < (lod === 0 ? 3 : 1); i++) b.blob(0.42 + (i % 2) * 0.12, 0.9, -0.15 + i * 0.14, 0.1, 0.07, 0.08, i === 1 ? FLESH_D : FLESH, 0.15, 0, i);
    if (lod === 0) {
      b.box(0.15, 0.845, 0.12, 0.38, 0.855, 0.24, 0x2f2d2b);
      b.box(0.38, 0.84, 0.16, 0.52, 0.87, 0.2, WOOD_D);
      b.box(-0.7, 0.841, -0.3, 0.7, 0.843, 0.3, 0x7a3a30);
    }
  },
  hide_frame(b, r, lod) {
    // a frame of poles leaning back on a prop, the hide laced into it (hair side out, flesh side in)
    b.push(); b.translate(0, 0, 0.1); b.rotX(-0.22);
    b.beam([-0.8, 0, 0], [-0.8, 1.9, 0], 0.07, 0.07, WOOD);
    b.beam([0.8, 0, 0], [0.8, 1.9, 0], 0.07, 0.07, WOOD);
    b.beam([-0.9, 1.8, 0], [0.9, 1.8, 0], 0.06, 0.06, WOOD);
    b.beam([-0.9, 0.2, 0], [0.9, 0.2, 0], 0.06, 0.06, WOOD);
    const pts: [number, number][] = [[-0.55, 0.35], [0, 0.3], [0.55, 0.38], [0.66, 0.9], [0.58, 1.55], [0.1, 1.7], [-0.5, 1.62], [-0.64, 1.0]];
    const v = pts.map(([x, y]) => [x + (r() - 0.5) * 0.05, y, 0.0] as [number, number, number]);
    b.state({ flags: F.Snow | F.Burn }, () => {
      b.poly(v.map(([x, y]) => [x, y, 0.012] as [number, number, number]), HIDE_IN);
      b.poly([...v].reverse().map(([x, y]) => [x, y, -0.012] as [number, number, number]), HIDE_OUT);
      if (lod === 0) for (const [x, y] of v) b.beam([x, y, 0], [Math.sign(x) * 0.8, Math.min(1.8, Math.max(0.2, y)), 0], 0.012, 0.012, COL.rope);
    });
    b.pop();
    b.beam([0, 0, -0.75], [0, 1.4, -0.1], 0.06, 0.06, WOOD_D);
  },
  meat_joints(b, r, lod) {
    for (const x of [-0.75, 0.75]) b.box(x - 0.06, 0, -0.06, x + 0.06, 1.85, 0.06, WOOD_D);
    b.box(-0.85, 1.78, -0.05, 0.85, 1.88, 0.05, WOOD);
    const n = lod === 0 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const x = -0.5 + (i * 1.0) / Math.max(1, n - 1);
      const smoked = r() < 0.4;
      b.beam([x, 1.78, 0], [x, 1.45, 0], 0.012, 0.012, COL.rope);
      b.blob(x, 1.2, 0, 0.13, 0.26, 0.11, (nx, ny) => (ny > 0.55 ? FAT : smoked ? 0x6e3a2a : FLESH), 0.15, 0, i);
    }
  },
  tallow_pot(b, r, lod, meta) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      b.beam([Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32], [Math.cos(a) * 0.24, 0.42, Math.sin(a) * 0.24], 0.03, 0.03, COL.iron);
    }
    b.lathe([[0.08, 0.36], [0.28, 0.42], [0.31, 0.6], [0.27, 0.74], [0.25, 0.74]], 9, COL.iron, { capBottom: true });
    b.cyl(0, 0, 0.66, 0.7, 0.25, 0.25, 9, { side: 0xe8dcc0, top: 0xf0e6cc }, { bottom: false });
    b.state({ mat: Mat.Glow, flags: F.NoAO }, () => b.blob(0, 0.06, 0, 0.26, 0.06, 0.26, COL.ember, 0.3));
    // cakes of tallow cooling on a board
    if (lod === 0) {
      b.box(0.45, 0, -0.2, 0.95, 0.05, 0.2, WOOD);
      for (let i = 0; i < 3; i++) b.cyl(0.55 + i * 0.16, (i % 2) * 0.08 - 0.04, 0.05, 0.12, 0.07, 0.065, 7, { side: 0xe6d9bc, top: 0xf2e8d0 });
    }
    meta.emitters.push({ kind: 'smoke', pos: [0, 0.8, 0], rate: 0.6 });
    void r;
  },
  brick_stack(b, r, lod, _meta, size) {
    // hacks of bricks: stacks built in courses, more and higher as the kiln turns them out
    const n = size > 0 ? Math.max(1, Math.min(8, size)) : 3;
    const stacks = Math.min(4, 1 + Math.floor((n - 1) / 2));
    const courses = 2 + ((n - 1) % 2) * 2 + Math.floor(n / 3);
    for (let s = 0; s < stacks; s++) {
      const x = (s - (stacks - 1) / 2) * 1.05;
      for (let c = 0; c < courses; c++) {
        const y = c * 0.1;
        const k = lod === 0 ? 4 : 1;
        for (let i = 0; i < k; i++) {
          const z0 = -0.3 + (i * 0.6) / k, z1 = z0 + 0.6 / k - 0.01;
          b.box(x - 0.45, y, z0, x + 0.45, y + 0.095, z1, { side: BRICK[(c + i + s) % 4], top: BRICK[(c + i + s + 1) % 4] });
        }
      }
    }
    void r;
  },
  clay_heap(b, r, lod, _meta, size) {
    const n = size > 0 ? Math.max(1, Math.min(8, size)) : 3;
    const R = 0.45 + n * 0.13, H = 0.3 + n * 0.09;
    b.lathe([[R, -0.08], [R * 0.9, H * 0.3], [R * 0.55, H * 0.8], [0.1, H], [0, H]], lod === 0 ? 9 : 6, [0x7e5c3e, CLAY, 0xc08c52, 0xc08c52], {});
    if (lod === 0 && n >= 4) {
      b.push(); b.translate(R * 0.3, H * 0.75, 0.1); b.rotX(0.3); b.rotZ(-0.25);
      b.box(-0.09, -0.15, -0.012, 0.09, 0.12, 0.012, COL.iron);
      b.cyl(0, 0, 0.12, 0.85, 0.022, 0.02, 5, COL.timberRaw, { top: false, bottom: false });
      b.pop();
    }
    void r;
  },
  salt_heap(b, r, lod, _meta, size) {
    const n = size > 0 ? Math.max(1, Math.min(8, size)) : 3;
    const R = 0.35 + n * 0.11, H = 0.3 + n * 0.1;
    b.box(-R - 0.15, 0, -R - 0.15, R + 0.15, 0.05, R + 0.15, WOOD);
    b.push(); b.translate(0, 0.05, 0);
    b.lathe([[R, 0], [R * 0.85, H * 0.3], [R * 0.45, H * 0.75], [0.08, H * 0.97], [0, H]], lod === 0 ? 9 : 6, [0xe2ddd0, SALT, 0xf6f3ea, SALT], {});
    b.pop();
    void r;
  },
  log_pile(b, r, lod, _meta, size) {
    // felled trunks on two skids, stacked in a pyramid
    const n = size > 0 ? Math.max(1, Math.min(8, size)) : 4;
    const count = [1, 2, 3, 4, 6, 7, 9, 10][n - 1];
    const L = 4.2, sides = lod === 0 ? 7 : 5;
    for (const x of [-1.3, 1.3]) b.tube([x, 0.08, -0.9], [x, 0.08, 0.9], 0.09, 0.09, 5, WOOD_D);
    let placed = 0;
    for (let row = 0; placed < count; row++) {
      const per = Math.max(1, 4 - row);
      for (let i = 0; i < per && placed < count; i++, placed++) {
        const rr = 0.2 + r() * 0.07;
        const z = (i - (per - 1) / 2) * 0.48;
        const y = 0.16 + rr + row * 0.4;
        const j = (r() - 0.5) * 0.4;
        b.tube([-L / 2 + j, y, z], [L / 2 + j, y, z + (r() - 0.5) * 0.08], rr, rr * 0.93, sides, { side: BARK, top: LOG_END, bottom: 0xbf9c6c });
      }
    }
  },
  timber_stack(b, r, lod, _meta, size) {
    // squared timbers stacked crib-fashion, a layer each way, on bearers
    const n = size > 0 ? Math.max(1, Math.min(8, size)) : 3;
    const L = 3.2;
    for (const x of [-1.1, 1.1]) b.box(x - 0.08, 0, -0.75, x + 0.08, 0.12, 0.75, WOOD_D);
    for (let layer = 0; layer < n; layer++) {
      const y = 0.12 + layer * 0.2;
      const along = layer % 2 === 0;
      const k = along ? 3 : 2;
      for (let i = 0; i < k; i++) {
        const o = (i - (k - 1) / 2) * (along ? 0.5 : 1.6);
        const c = (layer + i) % 2 ? 0x9a7a52 : 0xa8875e;
        if (along) b.box(-L / 2 + (r() - 0.5) * 0.1, y, o - 0.1, L / 2, y + 0.2, o + 0.1, { side: c, px: LOG_END, nx: LOG_END });
        else b.box(o - 0.1, y, -0.75, o + 0.1, y + 0.2, 0.75, { side: c, pz: LOG_END, nz: LOG_END });
      }
    }
    void lod;
  },
  mask_pole(b, r, lod) {
    // what the wild tribes set round a hearth: a crooked pole, a beast's skull on it, rags and bones hanging
    const lean = (r() - 0.5) * 0.3, h = 2.1 + r() * 0.5;
    b.beam([0, -0.2, 0], [lean, h, 0], 0.09, 0.09, WOOD_D);
    b.beam([lean * 0.8 - 0.42, h - 0.45, 0], [lean * 0.8 + 0.42, h - 0.38, 0], 0.05, 0.05, WOOD);
    b.blob(lean, h + 0.12, 0.03, 0.14, 0.15, 0.17, 0xddd2b8, 0.08, lod === 0 ? 1 : 0, 5);
    b.box(lean - 0.07, h - 0.08, 0.1, lean + 0.07, h + 0.04, 0.3, 0xd2c5a6);
    for (const s of [-1, 1]) {
      b.box(lean + s * 0.07 - 0.03, h + 0.12, 0.17, lean + s * 0.07 + 0.03, h + 0.18, 0.21, 0x14100c);
      b.beam([lean + s * 0.1, h + 0.2, 0], [lean + s * 0.34, h + 0.36, -0.02], 0.045, 0.045, 0xb8a684);
      b.beam([lean + s * 0.34, h + 0.36, -0.02], [lean + s * 0.38, h + 0.62, 0.02], 0.03, 0.03, 0xcabb98);
      const x = lean * 0.8 + s * 0.34;
      b.box(x - 0.09, h - 1.05, -0.012, x + 0.09, h - 0.42, 0.012, s < 0 ? 0x6c2a22 : 0x3a3630);
      if (lod === 0) b.beam([x - s * 0.17, h - 0.42, 0], [x - s * 0.17, h - 0.8, 0.02], 0.025, 0.025, 0xe0d6bc);
    }
  },
  barricade(b, r, lod) {
    // stakes for keeping horse and cart out of a road: a trunk with sharpened poles through it both ways, lashed, a board nailed across
    const L = 1.3, y = 0.62;
    b.tube([-L, y, 0], [L, y + (r() - 0.5) * 0.08, 0], 0.11, 0.095, lod === 0 ? 7 : 5, { side: BARK, top: LOG_END, bottom: LOG_END });
    const n = lod === 0 ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const x = -L + 0.2 + ((2 * L - 0.4) * i) / (n - 1), s = i % 2 ? 1 : -1, j = (r() - 0.5) * 0.1, h = 1.28 + r() * 0.2;
      const top: [number, number, number] = [x + j, h, s * (0.72 + r() * 0.08)];
      b.tube([x, -0.12, -s * 0.8], top, 0.055, 0.05, 5, WOOD);
      b.tube(top, [top[0] + j * 0.2, top[1] + 0.17, top[2] + s * 0.19], 0.05, 0.004, 5, LOG_END);
      if (lod === 0) b.tube([x - 0.07, y, 0], [x + 0.07, y, 0], 0.125, 0.125, 7, COL.rope, { caps: false });
    }
    if (lod === 0) b.beam([-L * 0.8, 0.34, 0.42], [L * 0.75, 0.46, 0.4], 0.03, 0.17, WOOD_D);
  },
  brush_bed(b, r, lod) {
    // a long low heap of bracken, trodden to a man's length, with cut boughs round its edge
    const GREEN = [0x5c6b34, 0x6d7a3c, 0x7c7040, 0x4e5c2c];
    b.box(-0.5, 0, -1.0, 0.5, 0.14, 1.0, { side: 0x5a5a30, top: 0x72743e });
    const n = lod === 0 ? 34 : 14;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, e = i % 3 ? 1 : 0.55, x = Math.sin(a) * 0.52 * e, z = Math.cos(a) * 1.02 * e, t = a + (r() - 0.5) * 1.6, l = 0.28 + r() * 0.26;
      const c = GREEN[i % 4], y = 0.09 + r() * 0.1;
      b.tube([x - Math.sin(t) * l * 0.5, y, z - Math.cos(t) * l * 0.5], [x + Math.sin(t) * l * 0.5, y + (r() - 0.3) * 0.12, z + Math.cos(t) * l * 0.5], 0.045, 0.012, 3, { side: c, top: c, bottom: c });
    }
    b.box(-0.3, 0.13, 0.6, 0.3, 0.26, 0.92, { side: 0x6b6a3a, top: 0x83803f });
  },
  straw_bundles(b, r, lod, _meta, size) {
    // bundles ("bottles") of thatching straw, tied twice, stacked in a heap
    const n = size > 0 ? Math.max(1, Math.min(8, size)) : 3;
    const count = n * 3;
    const sides = lod === 0 ? 7 : 5;
    let placed = 0;
    for (let row = 0; placed < count; row++) {
      const per = Math.max(1, 5 - row);
      for (let i = 0; i < per && placed < count; i++, placed++) {
        const z = (i - (per - 1) / 2) * 0.32, y = 0.15 + row * 0.27;
        const tilt = (r() - 0.5) * 0.15;
        b.tube([-0.55, y, z], [0.55, y + tilt, z], 0.15, 0.13, sides, { side: r() < 0.5 ? STRAW : STRAW_D, top: 0xc4a456, bottom: 0xc4a456 });
        if (lod === 0) for (const x of [-0.25, 0.25]) b.tube([x - 0.025, y + tilt * (x + 0.55) / 1.1, z], [x + 0.025, y + tilt * (x + 0.55) / 1.1, z], 0.155, 0.155, sides, COL.rope, { caps: false });
      }
    }
  },
};

export const CIV_PROP_KINDS = Object.keys(CIV_PROPS);
export const CIV_PILE_KINDS = ['brick_stack', 'clay_heap', 'salt_heap', 'log_pile', 'timber_stack', 'straw_bundles'];
