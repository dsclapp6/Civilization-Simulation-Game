// What stands in the yards where people work (working world pass, docs/WORKSHOPS.md): the smith's hearth with its bellows and
// pole, the founder's box of clay moulds, the slack tub, the carpenter's sawhorse and the beam being squared, the cooper's cask,
// the wheel on its stool, the mason's banker with a block half dressed, the tanner's beam and vat, the baker's trough, the
// brewer's mash tun, the butcher's block, the potter's wheel, a craftsman's bench, the dipping vat; the quintain for riders; and
// what is left where a building came down. Laid out by sim/workyards.ts and drawn as world props; the people of agents/ stand at
// them. Origin at the base centre, front +z, like every prop. `size` (1..8) only means something for the heap kinds.
import { F, Mat, shade, type MeshBuilder } from '../core/builder';
import { COL } from '../buildings/style';

type Fn = (b: MeshBuilder, r: () => number, lod: 0 | 1 | 2, meta: { emitters: { kind: 'smoke' | 'fire' | 'sparks' | 'hearth_smoke'; pos: [number, number, number]; rate: number }[] }, size: number) => void;

const WOOD = 0x7a5a3a, WOOD_D = 0x5a412b, WOOD_L = 0xa8875e, FRESH = 0xc9a56c, CLAY = 0xb0805a, SAND = 0xb59b6e, HIDE = 0xc79a6a;

const water = (b: MeshBuilder, f: () => void): void => { b.state({ mat: Mat.Water }, f); };
const glow = (b: MeshBuilder, f: () => void): void => { b.state({ mat: Mat.Glow, flags: F.NoAO }, f); };

/** A tub of staves with two hoops, open at the top, with something in it up to `fill`. */
function tub(b: MeshBuilder, lod: 0 | 1 | 2, R: number, h: number, liquid: number, fill = 0.82, wet = true): void {
  const n = lod === 0 ? 12 : 7;
  b.lathe([[R * 0.86, 0], [R, h * 0.5], [R * 0.96, h], [R * 0.88, h], [R * 0.88, h * fill]], n, [WOOD, WOOD, WOOD_L, WOOD_D, WOOD_D], { capBottom: true });
  if (lod < 2) for (const y of [h * 0.22, h * 0.72]) b.cyl(0, 0, y, y + 0.045, R * 1.015, R * 1.015, n, shade(COL.iron, 0.9), { top: false, bottom: false });
  const top = (): void => { b.cyl(0, 0, h * fill - 0.02, h * fill, R * 0.88, R * 0.88, n, liquid, { bottom: false }); };
  if (wet) water(b, top); else top();
}

/** Two crossed-leg trestles under something laid along x, its underside at `y`. */
function trestles(b: MeshBuilder, half: number, y: number): void {
  for (const x of [-half, half]) {
    b.beam([x, 0, -0.32], [x, y + 0.16, 0.12], 0.06, 0.06, WOOD_D);
    b.beam([x, 0, 0.32], [x, y + 0.16, -0.12], 0.06, 0.06, WOOD_D);
  }
}

export const YARD_PROPS: Record<string, Fn> = {
  /** A plank on two pairs of legs: people sit on it from either side. */
  form(b) {
    b.box(-0.8, 0.4, -0.16, 0.8, 0.46, 0.16, { side: WOOD, top: shade(WOOD, 1.2) });
    for (const x of [-0.62, 0.62]) for (const z of [-0.1, 0.1]) b.beam([x, 0, z * 1.3], [x, 0.41, z * 0.7], 0.06, 0.06, WOOD_D);
    b.box(-0.6, 0.18, -0.025, 0.6, 0.23, 0.025, WOOD_D);
  },
  /** The open hearth: a stone box of coals under a hood of clay on posts, the bellows behind it and the pole that works them (at −x). */
  forge_hearth(b, r, lod, meta) {
    b.box(-0.62, 0, -0.48, 0.62, 0.72, 0.48, { side: COL.stoneGrey, top: COL.stoneDark });
    if (lod === 0) for (let i = 0; i < 7; i++) b.box(-0.63, 0.06 + (i % 3) * 0.22, -0.4 + i * 0.12, -0.6, 0.22 + (i % 3) * 0.22, -0.28 + i * 0.12, shade(COL.stoneGrey, 0.8 + r() * 0.3));
    b.box(-0.62, 0.72, -0.48, 0.62, 0.86, -0.36, COL.stoneDark);
    for (const x of [-0.62, 0.5]) b.box(x, 0.72, -0.36, x + 0.12, 0.84, 0.48, COL.stoneDark);
    glow(b, () => {
      b.blob(0, 0.76, 0.04, 0.4, 0.08, 0.32, COL.ember, 0.3);
      b.blob(0.03, 0.8, 0.02, 0.22, 0.07, 0.18, COL.fire, 0.3, 0, 2);
    });
    // a bar left in the coals, its end white-hot
    b.beam([0.12, 0.83, 0.62], [0.05, 0.82, 0.16], 0.025, 0.025, COL.iron);
    // bellows on their frame behind, the pole over a post beside the hearth and the cord to it
    b.push(); b.translate(-0.05, 0.62, -0.95);
    b.box(-0.3, -0.62, -0.1, -0.22, 0.0, 0.1, WOOD_D); b.box(0.22, -0.62, -0.1, 0.3, 0.0, 0.1, WOOD_D);
    b.box(-0.32, 0.0, -0.5, 0.32, 0.05, 0.36, WOOD);
    b.box(-0.3, 0.05, -0.46, 0.3, 0.24, 0.24, 0x5a3a26);
    b.push(); b.translate(0, 0.24, 0.3); b.rotX(0.16); b.box(-0.32, 0, -0.84, 0.32, 0.05, 0.06, WOOD); b.pop();
    b.beam([0, 0.1, 0.34], [0, 0.12, 0.62], 0.05, 0.05, COL.iron);
    b.pop();
    b.box(-1.08, 0, -0.98, -0.98, 2.0, -0.88, WOOD_D);
    b.beam([-0.1, 2.0, -1.36], [-1.75, 1.94, -0.52], 0.06, 0.06, WOOD);
    if (lod < 2) { b.beam([-0.12, 1.98, -1.34], [-0.1, 0.98, -1.38], 0.014, 0.014, 0xc9b98a); b.beam([-1.72, 1.92, -0.54], [-1.72, 1.35, -0.54], 0.016, 0.016, 0xc9b98a); }
    meta.emitters.push({ kind: 'sparks', pos: [0, 0.9, 0], rate: 0.35 }, { kind: 'smoke', pos: [0, 1.0, -0.05], rate: 0.45 });
  },
  /** The founder's sand box: clay moulds bedded in a row, the poured ones glowing at the mouth, cold castings laid out on the end. */
  mould_bench(b, r, lod, meta) {
    b.box(-0.95, 0, -0.34, 0.95, 0.34, -0.28, WOOD); b.box(-0.95, 0, 0.28, 0.95, 0.34, 0.34, WOOD);
    b.box(-0.95, 0, -0.28, -0.89, 0.34, 0.28, WOOD_D); b.box(0.89, 0, -0.28, 0.95, 0.34, 0.28, WOOD_D);
    b.box(-0.89, 0, -0.28, 0.89, 0.28, 0.28, { side: SAND, top: SAND });
    for (let i = 0; i < 5; i++) {
      const x = -0.68 + i * 0.27;
      b.push(); b.translate(x, 0.26, 0); b.rotY((i % 2 - 0.5) * 0.2);
      b.box(-0.09, 0, -0.12, 0.09, 0.17, 0.12, { side: shade(CLAY, 0.86 + r() * 0.2), top: CLAY });
      b.box(-0.095, 0.05, -0.125, 0.095, 0.075, 0.125, shade(CLAY, 0.6));
      if (i < 3) glow(b, () => b.box(-0.035, 0.165, -0.05, 0.035, 0.18, 0.05, i === 0 ? COL.fire : COL.ember));
      else b.box(-0.03, 0.165, -0.045, 0.03, 0.174, 0.045, 0x2a1c14);
      b.pop();
    }
    // two castings knocked out of their moulds
    b.box(0.68, 0.28, -0.12, 0.8, 0.31, 0.02, 0xc08a3e); b.box(0.7, 0.28, 0.08, 0.76, 0.33, 0.2, 0xb07a34);
    if (lod === 0) for (let i = 0; i < 4; i++) b.box(0.2 + i * 0.16, 0, 0.42 + (i % 2) * 0.1, 0.28 + i * 0.16, 0.05, 0.5 + (i % 2) * 0.1, shade(CLAY, 0.7));
    meta.emitters.push({ kind: 'smoke', pos: [-0.6, 0.5, 0], rate: 0.2 });
  },
  /** The slack tub blades are quenched in, a tool rack on its rim. */
  quench_tub(b, _r, lod) {
    tub(b, lod, 0.36, 0.66, 0x2e4650);
    b.box(-0.5, 0.66, 0.24, 0.5, 0.7, 0.3, WOOD_D);
    if (lod === 0) for (const x of [-0.3, -0.05, 0.22]) b.beam([x, 0.7, 0.27], [x + 0.03, 0.2, 0.36], 0.02, 0.02, COL.iron);
  },
  /** A log across two trestles with the saw's cut half way down it, sawdust and offcuts below. */
  saw_horse(b, r, lod) {
    trestles(b, 0.55, 0.62);
    b.tube([-1.0, 0.76, 0], [1.05, 0.76, 0], 0.13, 0.115, lod === 0 ? 8 : 5, { side: COL.bark, top: FRESH, bottom: FRESH });
    b.box(-0.05, 0.74, -0.14, -0.03, 0.9, 0.14, 0xe2c89a);
    b.blob(-0.04, 0.02, 0.05, 0.32, 0.05, 0.26, 0xdcc291, 0.4);
    if (lod < 2) for (let i = 0; i < 3; i++) b.tube([0.75 + i * 0.1, 0.1 + (i % 2) * 0.16, 0.45], [0.85 + i * 0.1, 0.1 + (i % 2) * 0.16, 0.85], 0.1, 0.1, 6, { side: COL.bark, top: FRESH, bottom: FRESH });
    void r;
  },
  /** A beam on low blocks, squared along half its length, the chips round it. */
  hewn_beam(b, r, lod) {
    for (const x of [-1.2, 1.2]) b.box(x - 0.1, 0, -0.3, x + 0.1, 0.26, 0.3, WOOD_D);
    b.box(-1.7, 0.26, -0.15, 0.2, 0.56, 0.15, { side: FRESH, top: shade(FRESH, 1.08) });
    b.tube([0.15, 0.42, 0], [1.75, 0.42, 0], 0.19, 0.17, lod === 0 ? 8 : 5, { side: COL.bark, top: FRESH, bottom: FRESH });
    const n = lod === 0 ? 14 : 4;
    for (let i = 0; i < n; i++) { const x = -0.5 + r() * 1.6, z = 0.3 + r() * 0.5; b.push(); b.translate(x, 0, z); b.rotY(r() * 3); b.box(-0.07, 0, -0.03, 0.07, 0.02, 0.03, shade(FRESH, 0.9 + r() * 0.25)); b.pop(); }
  },
  /** A cask with its hoops half driven and staves standing by. */
  cask_work(b, r, lod) {
    const n = lod === 0 ? 12 : 7;
    b.lathe([[0.27, 0.0], [0.34, 0.4], [0.28, 0.82], [0.24, 0.82], [0.24, 0.6]], n, [FRESH, WOOD_L, FRESH, WOOD_D, WOOD_D], { capBottom: true });
    for (const [y, R] of [[0.1, 0.3], [0.5, 0.345]] as const) b.cyl(0, 0, y, y + 0.05, R, R, n, COL.iron, { top: false, bottom: false });
    b.box(-0.9, 0, -0.2, -0.5, 0.5, 0.2, { side: COL.bark, top: FRESH });
    for (let i = 0; i < 5; i++) b.beam([0.52 + i * 0.09, 0, 0.3], [0.5 + i * 0.09, 0.9, 0.0], 0.075, 0.025, i % 2 ? FRESH : WOOD_L);
    if (lod === 0) for (let i = 0; i < 3; i++) b.cyl(-0.7, 0.55 + i * 0.05, 0.02 + i * 0.03, 0.05 + i * 0.03, 0.3, 0.3, 10, COL.iron, { top: false, bottom: false });
    void r;
  },
  /** A cartwheel lying on the wheelwright's stool, the last spokes being driven. */
  wheel_work(b, _r, lod) {
    for (let i = 0; i < 3; i++) { const a = i * 2.1; b.beam([Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5], [Math.cos(a) * 0.15, 0.62, Math.sin(a) * 0.15], 0.06, 0.06, WOOD_D); }
    b.cyl(0, 0, 0.6, 0.84, 0.13, 0.12, 8, { side: WOOD_D, top: WOOD });
    const n = lod === 0 ? 12 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      b.beam([Math.cos(a) * 0.12, 0.72, Math.sin(a) * 0.12], [Math.cos(a) * 0.62, 0.72, Math.sin(a) * 0.62], 0.05, 0.05, WOOD_L);
      if (i < n - 2) b.beam([Math.cos(a) * 0.66, 0.72, Math.sin(a) * 0.66], [Math.cos(a1) * 0.66, 0.72, Math.sin(a1) * 0.66], 0.1, 0.09, WOOD);
    }
    b.beam([0.75, 0.05, 0.75], [1.05, 0.05, 0.4], 0.1, 0.09, WOOD);
  },
  /** The mason's banker: a block of stone on a bench, one face dressed and squared, rough at the other, chippings round it. */
  stone_banker(b, r, lod) {
    b.box(-0.45, 0, -0.35, 0.45, 0.5, 0.35, { side: COL.stoneDark, top: COL.stoneGrey });
    b.box(-0.42, 0.5, -0.26, 0.12, 0.92, 0.26, { side: 0x9a917e, top: 0xa39a87 });
    b.taperBox(0.12, 0.5, -0.27, 0.46, 0.88, 0.27, 0.04, 0.05, 0x857d6b);
    const n = lod === 0 ? 12 : 4;
    for (let i = 0; i < n; i++) b.box(-0.7 + r() * 1.4, 0, 0.4 + r() * 0.5, -0.64 + r() * 1.4, 0.04 + r() * 0.05, 0.46 + r() * 0.5, 0x968d7a);
    b.box(0.75, 0, -0.35, 1.2, 0.34, 0.1, { side: 0x8c8472, top: 0x989080 });
  },
  /** The tanner's beam: a sloping half log with a hide thrown over it to be scraped. */
  hide_beam(b, _r, lod) {
    b.beam([0, 0.02, 0.62], [0, 0.98, -0.5], 0.36, 0.14, WOOD);
    for (const x of [-0.3, 0.3]) b.beam([x, 0, -0.62], [x * 0.4, 0.92, -0.42], 0.07, 0.07, WOOD_D);
    b.beam([0, 0.12, 0.62], [0, 1.08, -0.5], 0.52, 0.02, HIDE);
    for (const s of [-1, 1]) b.beam([s * 0.3, 0.18, 0.46], [s * 0.3, 0.88, -0.36], 0.12, 0.02, shade(HIDE, 0.82));
    if (lod === 0) { b.box(-0.5, 0, 0.5, 0.5, 0.03, 0.9, 0x6a5440); b.blob(0.35, 0.03, 0.7, 0.16, 0.06, 0.12, 0xb8a58c, 0.4); }
  },
  /** A tanner's vat let into the ground, brown with oak bark, a hide hanging on its pole. */
  tan_vat(b, _r, lod) {
    b.box(-0.75, 0, -0.6, 0.75, 0.42, -0.52, WOOD_D); b.box(-0.75, 0, 0.52, 0.75, 0.42, 0.6, WOOD_D);
    b.box(-0.75, 0, -0.52, -0.67, 0.42, 0.52, WOOD_D); b.box(0.67, 0, -0.52, 0.75, 0.42, 0.52, WOOD_D);
    water(b, () => b.box(-0.67, 0.2, -0.52, 0.67, 0.32, 0.52, 0x4a2c16));
    b.beam([-0.9, 0.5, -0.3], [0.9, 0.5, -0.3], 0.05, 0.05, WOOD);
    if (lod < 2) b.box(-0.35, 0.2, -0.34, 0.3, 0.52, -0.3, shade(HIDE, 0.75));
  },
  /** The baker's trough on its trestle with the dough in it, flour on the board. */
  dough_trough(b, _r, lod) {
    trestles(b, 0.5, 0.6);
    b.box(-0.75, 0.62, -0.3, 0.75, 0.68, 0.3, WOOD_D);
    b.box(-0.75, 0.68, -0.32, 0.75, 0.86, -0.26, WOOD); b.box(-0.75, 0.68, 0.26, 0.75, 0.86, 0.32, WOOD);
    b.box(-0.8, 0.68, -0.32, -0.74, 0.86, 0.32, WOOD); b.box(0.74, 0.68, -0.32, 0.8, 0.86, 0.32, WOOD);
    b.blob(-0.15, 0.76, 0, 0.42, 0.13, 0.22, 0xeadfc2, 0.25);
    if (lod === 0) for (let i = 0; i < 3; i++) b.blob(0.42 + (i % 2) * 0.16, 0.76, -0.12 + i * 0.12, 0.09, 0.07, 0.08, 0xeee3c8, 0.15, 0, i);
  },
  /** The brewer's mash tun: a deep tub on a low stand, the mash steaming. */
  mash_tun(b, _r, lod, meta) {
    b.box(-0.45, 0, -0.45, 0.45, 0.16, 0.45, WOOD_D);
    b.push(); b.translate(0, 0.16, 0); tub(b, lod, 0.52, 0.66, 0xa9824a, 0.86, false); b.pop();
    meta.emitters.push({ kind: 'hearth_smoke', pos: [0, 0.95, 0], rate: 0.35 });
  },
  /** The butcher's block: a round of tree trunk on three legs, a joint on it. */
  chop_block(b, _r, lod) {
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5; b.beam([Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32], [Math.cos(a) * 0.22, 0.5, Math.sin(a) * 0.22], 0.08, 0.08, WOOD_D); }
    b.cyl(0, 0, 0.46, 0.8, 0.36, 0.36, lod === 0 ? 10 : 7, { side: COL.bark, top: 0xb98f64 });
    b.blob(-0.05, 0.86, 0.02, 0.18, 0.08, 0.12, 0x9a3a30, 0.25);
    b.blob(-0.14, 0.88, 0.02, 0.06, 0.05, 0.08, 0xe6d3bd, 0.2);
  },
  /** The potter's kick wheel with a pot rising on it. */
  potters_wheel(b, _r, lod) {
    const n = lod === 0 ? 12 : 7;
    b.cyl(0, 0, 0.08, 0.2, 0.42, 0.42, n, { side: WOOD_D, top: WOOD });
    b.cyl(0, 0, 0.2, 0.7, 0.05, 0.05, 6, WOOD_D);
    b.cyl(0, 0, 0.7, 0.76, 0.24, 0.24, n, { side: WOOD, top: WOOD_L });
    b.lathe([[0.1, 0.76], [0.15, 0.86], [0.13, 0.97], [0.09, 1.0], [0.11, 1.04]], n, [CLAY, CLAY, shade(CLAY, 1.1), CLAY, CLAY]);
    b.box(-0.55, 0, 0.42, 0.55, 0.42, 0.62, WOOD);
  },
  /** A craftsman's bench with his small tools and what he has in hand (a last, a strap, a shaft). */
  work_bench(b, r, lod) {
    b.box(-0.75, 0.74, -0.32, 0.75, 0.82, 0.32, { side: WOOD, top: WOOD_L });
    for (const x of [-0.62, 0.62]) for (const z of [-0.24, 0.24]) b.box(x - 0.05, 0, z - 0.05, x + 0.05, 0.74, z + 0.05, WOOD_D);
    b.box(-0.18, 0.82, -0.05, 0.12, 0.92, 0.07, 0x5a3b26);
    if (lod === 0) {
      b.beam([0.25, 0.84, -0.15], [0.6, 0.84, 0.05], 0.02, 0.03, COL.iron); b.beam([-0.6, 0.84, -0.1], [-0.35, 0.84, 0.15], 0.03, 0.03, WOOD);
      for (let i = 0; i < 5; i++) b.beam([-0.62 + i * 0.03, 0.835, -0.24], [-0.5 + i * 0.03, 0.835, 0.22], 0.012, 0.012, FRESH);
    }
    void r;
  },
  /** The chandler's vat over a slow fire, a rod of candles hung on the frame beside it. */
  candle_vat(b, _r, lod, meta) {
    for (let i = 0; i < 3; i++) { const a = i * 2.1; b.beam([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * 0.26, 0.4, Math.sin(a) * 0.26], 0.04, 0.04, COL.iron); }
    b.lathe([[0.2, 0.36], [0.3, 0.46], [0.31, 0.78]], lod === 0 ? 10 : 6, COL.iron, { capBottom: true });
    b.cyl(0, 0, 0.7, 0.72, 0.3, 0.3, 8, 0xe9dcae, { bottom: false });
    glow(b, () => b.blob(0, 0.05, 0, 0.2, 0.05, 0.2, COL.ember, 0.3));
    for (const x of [0.55, 1.25]) b.box(x - 0.03, 0, -0.03, x + 0.03, 1.2, 0.03, WOOD_D);
    b.beam([0.5, 1.18, 0], [1.3, 1.18, 0], 0.03, 0.03, WOOD);
    for (let i = 0; i < 7; i++) b.cyl(0.62 + i * 0.09, 0, 0.88, 1.14, 0.018, 0.012, 5, 0xefe4bd);
    meta.emitters.push({ kind: 'smoke', pos: [0, 0.85, 0], rate: 0.15 });
  },
  /** The quintain for riders: a post with a swinging arm, a painted shield on one end and a sandbag on the other. */
  quintain(b, _r, lod) {
    b.box(-0.35, 0, -0.35, 0.35, 0.12, 0.35, WOOD_D);
    b.box(-0.09, 0, -0.09, 0.09, 2.05, 0.09, WOOD);
    b.beam([-1.35, 2.08, 0], [1.35, 2.08, 0], 0.11, 0.1, WOOD_L);
    b.box(-1.36, 1.35, -0.05, -0.92, 2.02, 0.05, { side: 0xb23a2c, top: 0xb23a2c });
    b.box(-1.18, 1.35, -0.06, -1.1, 2.02, 0.06, 0xe6d9b4);
    b.beam([1.28, 2.05, 0], [1.28, 1.6, 0], 0.02, 0.02, 0xc9b98a);
    b.blob(1.28, 1.42, 0, 0.17, 0.22, 0.17, 0xc2a676, 0.15);
    if (lod === 0) b.blob(1.28, 1.62, 0, 0.05, 0.06, 0.05, 0xb09466, 0.1);
  },
  /** What is left on the ground where a building came down: beams, thatch, stones (size 1..8). */
  rubble_heap(b, r, lod, _m, size) {
    const n = Math.max(1, Math.min(8, size || 4));
    const k = 0.6 + n * 0.13;
    b.blob(0, 0.05, 0, 1.1 * k, 0.22 * k, 0.9 * k, 0x6c6455, 0.45);
    for (let i = 0; i < (lod === 0 ? 5 + n * 2 : 4); i++) {
      const a = r() * 6.28, d = r() * 1.1 * k, s = 0.1 + r() * 0.16;
      b.push(); b.translate(Math.cos(a) * d, 0.04 + (1 - d / (1.3 * k)) * 0.2, Math.sin(a) * d); b.rotY(r() * 3); b.rotX(r() - 0.5);
      b.box(-s, -s * 0.5, -s * 0.8, s, s * 0.6, s * 0.8, shade(COL.stoneGrey, 0.8 + r() * 0.35)); b.pop();
    }
    for (let i = 0; i < 2 + (n >> 1); i++) { const a = r() * 3.14; b.beam([Math.cos(a) * 1.0 * k, 0.05, Math.sin(a) * 1.0 * k], [-Math.cos(a) * 0.7 * k, 0.35 + r() * 0.35, -Math.sin(a) * 0.7 * k], 0.12, 0.11, i % 2 ? 0x3a2d22 : WOOD_D); }
  },
  /** Charred beams, still smoking (size 1..8). */
  charred_heap(b, r, lod, meta, size) {
    const n = Math.max(1, Math.min(8, size || 4));
    const k = 0.6 + n * 0.13;
    b.blob(0, 0.03, 0, 1.2 * k, 0.14 * k, 1.0 * k, 0x2b2622, 0.4);
    for (let i = 0; i < 3 + n; i++) {
      const a = r() * 6.28, L = (0.6 + r() * 0.7) * k;
      b.beam([Math.cos(a) * L, 0.04, Math.sin(a) * L], [-Math.cos(a + 0.3) * L * 0.6, 0.15 + r() * 0.5, -Math.sin(a + 0.3) * L * 0.6], 0.13, 0.12, shade(0x2a221c, 0.8 + r() * 0.5));
    }
    glow(b, () => { for (let i = 0; i < 3; i++) b.blob((r() - 0.5) * k, 0.1, (r() - 0.5) * k, 0.12, 0.04, 0.1, COL.ember, 0.4, 0, i); });
    meta.emitters.push({ kind: 'smoke', pos: [0, 0.4, 0], rate: 0.8 });
    void lod;
  },
};

export type YardPropKind = 'form' | 'forge_hearth' | 'mould_bench' | 'quench_tub' | 'saw_horse' | 'hewn_beam' | 'cask_work' | 'wheel_work' | 'stone_banker' | 'hide_beam' | 'tan_vat'
  | 'dough_trough' | 'mash_tun' | 'chop_block' | 'potters_wheel' | 'work_bench' | 'candle_vat' | 'quintain' | 'rubble_heap' | 'charred_heap';
export const YARD_PROP_KINDS = Object.keys(YARD_PROPS);
/** The kinds whose `count` is a pile size. */
export const YARD_PILE_KINDS: readonly string[] = ['rubble_heap', 'charred_heap'];
