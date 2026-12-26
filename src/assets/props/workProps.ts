// Props of the work pass (docs/WORK.md): what hands-on work leaves in the world, as world props fed by the economy's prop
// feed. A garden bed in every state of its year — marked out and partly turned, half dug, dug (dark turned soil), sown
// (drills with seed), then rows of cabbage, onions, leeks or turnips from seedlings to ripe (weedy when not weeded), and
// a basket of what was gathered; and the fresh results of a craft at the bench: loaves on a board, cheeses, bolts of
// cloth and hanks of yarn, a blade or tool on the anvil, a dish steaming on a trestle, pots, tanned leather, iron blooms.
// Origin at the base centre, front +z, like every prop. `size` (1..8) is the stage or the pile.
import { F, shade, type MeshBuilder } from '../core/builder';
import { COL } from '../buildings/style';
import { archLeaf, leafShell } from './leaves';

type Fn = (b: MeshBuilder, r: () => number, lod: 0 | 1 | 2, meta: { emitters: { kind: 'smoke' | 'fire' | 'sparks' | 'hearth_smoke'; pos: [number, number, number]; rate: number }[] }, size: number) => void;

const SOIL = 0x3b2918, SOIL_L = 0x4e3722, SOIL_D = 0x2c1e12, SOD = 0x5d7436, SOD_D = 0x4a5e2a, PEG = 0x8a6a44, TWINE = 0xd8c79a;
const WOOD = 0x7a5a3a, WOOD_D = 0x5a412b, WICKER = 0xa9804a, WICKER_D = 0x82602f;
const LEAF = 0x5a8238, LEAF_D = 0x43692b, LEAF_L = 0x7a9a48, CABBAGE = 0x86a868, CABBAGE_D = 0x62854a, ONION = 0xd9b26a, ONION_SKIN = 0xb7803e;
const LEEK = 0xe8edd2, LEEK_TOP = 0x3f6e3a, TURNIP = 0xe9e0d6, TURNIP_TOP = 0x9a5aa0, WEED = 0x6f8f3a;

/** A bed's size (m): across (x) and along (z). */
export const BED_W = 1.5, BED_L = 3.2;

/** The turned soil of a bed, from z0 to z1 (local), raised a little, with the spade's ridges across it. */
function turned(b: MeshBuilder, z0: number, z1: number, lod: 0 | 1 | 2, r: () => number): void {
  const w = BED_W / 2;
  b.box(-w, 0, z0, w, 0.12, z1, { side: SOIL_D, top: SOIL });
  if (lod === 2) return;
  // clods: ridges across the bed where each spit of earth was turned
  const n = Math.max(1, Math.round((z1 - z0) / 0.28));
  for (let i = 0; i < n; i++) {
    const z = z0 + ((i + 0.5) * (z1 - z0)) / n;
    b.box(-w + 0.06, 0.11, z - 0.07, w - 0.06, 0.16 + r() * 0.03, z + 0.07, { side: SOIL_D, top: i % 2 ? SOIL_L : SOIL });
  }
}

/** Sod not yet dug (a little greener than the ground, so the bed's outline reads), with pegs and a line marking it out. */
function sod(b: MeshBuilder, z0: number, z1: number): void {
  const w = BED_W / 2;
  b.box(-w, 0, z0, w, 0.04, z1, { side: SOD_D, top: SOD });
}

function pegs(b: MeshBuilder, lod: 0 | 1 | 2): void {
  const w = BED_W / 2 + 0.05, l = BED_L / 2 + 0.05;
  for (const [x, z] of [[-w, -l], [w, -l], [w, l], [-w, l]] as const) b.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.32, z + 0.025, PEG);
  if (lod === 0) {
    b.beam([-w, 0.28, -l], [-w, 0.28, l], 0.012, 0.012, TWINE);
    b.beam([w, 0.28, -l], [w, 0.28, l], 0.012, 0.012, TWINE);
  }
}

/** A spade stuck upright in the earth (the bed is being dug). */
function spade(b: MeshBuilder, z: number): void {
  b.push(); b.translate(0.35, 0.1, z); b.rotZ(0.12);
  b.box(-0.09, -0.12, -0.015, 0.09, 0.14, 0.015, COL.iron);
  b.cyl(0, 0, 0.14, 0.95, 0.022, 0.02, 5, WOOD, { top: false, bottom: false });
  b.box(-0.08, 0.95, -0.02, 0.08, 1.0, 0.02, WOOD_D);
  b.pop();
}

/** Drills (shallow furrows) along the bed, with seed in them while `seed`. */
function drills(b: MeshBuilder, lod: 0 | 1 | 2, seed: boolean, r: () => number): void {
  const l = BED_L / 2 - 0.15;
  for (const x of [-0.45, 0, 0.45]) {
    b.box(x - 0.05, 0.12, -l, x + 0.05, 0.135, l, { side: SOIL_D, top: SOIL_D });
    if (seed && lod === 0) for (let i = 0; i < 10; i++) {
      const z = -l + ((i + r() * 0.5) / 10) * 2 * l;
      b.box(x - 0.02, 0.135, z - 0.02, x + 0.02, 0.15, z + 0.02, 0xd9c79a);
    }
  }
}

/** One plant of a crop at (x, z) on the bed, grown `g` (0.15 seedling .. 1 ripe). */
function plant(b: MeshBuilder, crop: string, x: number, z: number, g: number, lod: 0 | 1 | 2, r: () => number): void {
  const y = 0.13;
  const sides = lod === 0 ? 6 : 4;
  switch (crop) {
    case 'cabbage': {
      const R = 0.06 + 0.2 * g;
      b.blob(x, y + R * 0.6, z, R, R * (g > 0.7 ? 0.9 : 0.6), R, (nx, ny) => (ny > 0.4 ? CABBAGE : ny < -0.3 ? CABBAGE_D : LEAF), 0.25, 0, Math.floor(r() * 100));
      // the loose leaves round the head, broad and blue-green, bent out and down
      if (lod === 0) { const n = g > 0.5 ? 7 : 4; for (let k = 0; k < n; k++) archLeaf(b, x, y + 0.01, z, (k / n) * Math.PI * 2 + r(), R * (1.35 + r() * 0.35), R * (0.55 + r() * 0.4), R * 0.55, k % 2 ? CABBAGE_D : LEAF); }
      break;
    }
    case 'onions': {
      const n = g < 0.3 || lod > 0 ? 1 : 2;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const h = 0.08 + 0.3 * g;
        b.beam([x, y, z], [x + Math.cos(a) * 0.04, y + h, z + Math.sin(a) * 0.04], 0.018, 0.018, k % 2 ? LEAF : LEAF_D);
      }
      if (g > 0.6) b.blob(x, y + 0.03, z, 0.05 * g + 0.02, 0.05 * g, 0.05 * g + 0.02, (nx, ny) => (ny > 0.3 ? ONION : ONION_SKIN), 0.1, 0, 3);
      break;
    }
    case 'leeks': {
      const h = 0.1 + 0.45 * g;
      b.cyl(x, z, y, y + h * 0.55, 0.012 + 0.025 * g, 0.012 + 0.022 * g, sides, LEEK, { bottom: false });
      for (let k = 0; k < (lod === 0 ? 4 : 2); k++) archLeaf(b, x, y + h * 0.45, z, k * 1.7 + r(), 0.12 * g + 0.03, h * 0.6, 0.02 * g + 0.008, k % 2 ? LEEK_TOP : shade(LEEK_TOP, 1.2));
      break;
    }
    default: {
      // turnips: a rosette of rough leaves; the root's purple shoulder shows as it swells
      if (g > 0.55) b.blob(x, y + 0.02, z, 0.04 + 0.05 * g, 0.05 * g, 0.04 + 0.05 * g, (nx, ny) => (ny > 0.35 ? TURNIP_TOP : TURNIP), 0.12, 0, 5);
      const n = g < 0.3 || lod > 0 ? 3 : 5;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + 0.4 + r() * 0.5;
        const L = 0.06 + 0.2 * g;
        archLeaf(b, x, y + 0.02, z, a, L, L * 0.95, 0.03 + 0.045 * g, k % 2 ? LEAF_L : LEAF);
      }
    }
  }
}

/** A bed of a crop: size 1..4 = seedlings, young, grown, ripe; 5..8 the same, weedy (not weeded). */
function cropBed(crop: string): Fn {
  return (b, r, lod, _meta, size) => {
    const n = Math.max(1, Math.min(8, size || 4));
    const stage = ((n - 1) % 4) + 1;
    const weedy = n > 4;
    const g = [0.15, 0.4, 0.72, 1][stage - 1];
    turned(b, -BED_L / 2, BED_L / 2, lod === 0 ? 1 : lod, r);
    drills(b, lod, false, r);
    const per = crop === 'cabbage' ? 5 : crop === 'leeks' || crop === 'onions' ? 7 : 5;
    const step = lod === 2 ? 2 : 1;
    const l = BED_L / 2 - 0.25;
    for (const x of [-0.45, 0, 0.45]) {
      for (let i = 0; i < per; i += step) plant(b, crop, x + (r() - 0.5) * 0.04, -l + ((i + 0.5) / per) * 2 * l, g * (0.9 + r() * 0.2), lod, r);
    }
    if (weedy && lod !== 2) {
      for (let i = 0; i < 10; i++) {
        const x = (r() - 0.5) * (BED_W - 0.2), z = (r() - 0.5) * (BED_L - 0.2), h = 0.08 + r() * 0.16;
        b.beam([x, 0.12, z], [x + (r() - 0.5) * 0.1, 0.12 + h, z + (r() - 0.5) * 0.1], 0.03, 0.03, WEED);
      }
    }
  };
}

/** A berry bush: size is its stage (1 bare twigs, 2 leaf only, 3 spring: low, white flowers and red fruit, 4 summer: red, 5 autumn: dark). */
function berryBush(b: MeshBuilder, r: () => number, lod: 0 | 1 | 2, _meta: unknown, size: number): void {
  const st = Math.max(1, Math.min(5, size || 4));
  const low = st === 3;
  const H = low ? 0.42 : 0.95, R = low ? 0.62 : 0.72;
  const twigs = lod === 0 ? 9 : 4;
  for (let i = 0; i < twigs; i++) {
    const a = (i / twigs) * Math.PI * 2 + r() * 0.5, d = R * (0.45 + r() * 0.5);
    b.beam([Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08], [Math.cos(a) * d, H * (0.7 + r() * 0.4), Math.sin(a) * d], 0.03, 0.03, st === 1 ? 0x6b5640 : 0x5a4a30);
  }
  if (st === 1) return;
  // the greens of the hedges and undergrowth round it (brighter ones read as a plastic slab in a field)
  const leafA = st === 5 ? 0x566430 : st === 3 ? 0x44702c : 0x3b6828, leafB = st === 5 ? 0x86552e : st === 3 ? 0x5c8a38 : 0x4f7f34;
  const lobes = lod === 0 ? 7 : lod === 1 ? 6 : 4, heart = lod === 0 ? 0.52 : 1;
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + 0.4, d = i === 0 ? 0 : R * 0.48;
    const lc: [number, number, number] = [Math.cos(a) * d, H * (0.46 + (i % 3) * 0.17), Math.sin(a) * d], lr: [number, number, number] = [R * (0.4 + (i % 2) * 0.12), H * (0.42 + (i % 3) * 0.08), R * (0.4 + (i % 2) * 0.12)];
    // near by a dark heart under a shell of real leaves; farther off the lobes themselves
    b.blob(Math.cos(a) * d, H * (0.46 + (i % 3) * 0.17), Math.sin(a) * d, R * (0.4 + (i % 2) * 0.12), H * (0.42 + (i % 3) * 0.08), R * (0.4 + (i % 2) * 0.12), (nx, ny) => heart < 1 ? shade(leafA, heart) : (ny > 0.35 || nx > 0.6 ? leafB : leafA), 0.22, 0, i * 7 + Math.floor(r() * 40));
    if (lod === 0) leafShell(b, lc, lr, 46, 0.11, leafB, leafA, r);
  }
  if (st === 2 || lod === 2) return;
  const fruit = st === 3 ? 0xd0202c : st === 4 ? 0xc2183a : 0x2a1838;
  const n = lod === 0 ? 30 : 12;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, up = 0.15 + r() * 0.8;
    const d = R * (0.62 + 0.3 * Math.sqrt(1 - Math.abs(up - 0.5) * 1.4)) * (0.95 + r() * 0.12);
    const x = Math.cos(a) * d, y = H * (0.22 + up * 0.82), z = Math.sin(a) * d, s = 0.024 + r() * 0.014;
    b.box(x - s, y - s, z - s, x + s, y + s, z + s, { side: fruit, top: shade(fruit, 1.35) });
    if (st === 3 && i % 3 === 0) b.box(x * 0.9 - 0.04, y + 0.08, z * 0.9 - 0.04, x * 0.9 + 0.04, y + 0.1, z * 0.9 + 0.04, 0xf6f2e6);
  }
}

/** What lies or grows for the taking: 1 windfall apples, 2 wild roots, 3 mushrooms, 4 hazelnuts under their leaves. */
function forage(b: MeshBuilder, r: () => number, lod: 0 | 1 | 2, _meta: unknown, size: number): void {
  const kind = Math.max(1, Math.min(4, size || 1)), seg = lod === 0 ? 7 : 5;
  const spot = (i: number, n: number, R: number): [number, number] => { const a = (i / n) * Math.PI * 2 + r() * 0.9, d = R * (0.35 + 0.65 * r()); return [Math.cos(a) * d, Math.sin(a) * d]; };
  if (kind === 1) {
    for (let i = 0; i < 9; i++) {
      const [x, z] = spot(i, 9, 0.62), s = 0.05 + r() * 0.012, c = i % 3 === 0 ? 0xa8b02e : i % 3 === 1 ? 0xb5241c : 0xcf4a22;
      b.blob(x, s * 0.85, z, s, s * 0.92, s, () => c, 0.08, 0, seg);
      if (lod === 0) b.beam([x, s * 1.6, z], [x + 0.012, s * 1.6 + 0.03, z], 0.008, 0.008, 0x4a3620);
    }
    if (lod < 2) for (let i = 0; i < 5; i++) { const [x, z] = spot(i, 5, 0.7); archLeaf(b, x, 0.012, z, r() * 6.28, 0.09, 0.03, 0.05, i % 2 ? 0x7c8a34 : 0x9a7a30); }
  } else if (kind === 2) {
    for (let i = 0; i < 4; i++) {
      const [x, z] = spot(i, 4, 0.42);
      b.blob(x, 0.03, z, 0.05, 0.055, 0.05, (_nx, ny) => (ny > 0.3 ? TURNIP_TOP : TURNIP), 0.1, 0, seg);
      const n = lod === 0 ? 6 : 4;
      for (let k = 0; k < n; k++) archLeaf(b, x, 0.06, z, (k / n) * Math.PI * 2 + r(), 0.2, 0.2, 0.06, k % 2 ? LEAF_L : LEAF);
    }
  } else if (kind === 3) {
    for (let i = 0; i < 8; i++) {
      const [x, z] = spot(i, 8, 0.34), h = 0.05 + r() * 0.06, s = 0.035 + r() * 0.03;
      b.beam([x, 0, z], [x + (r() - 0.5) * 0.02, h, z], 0.022, 0.022, 0xe6dcc4);
      b.blob(x, h + 0.008, z, s, s * 0.55, s, (_nx, ny) => (ny > -0.1 ? 0x9a6a3c : 0xe0d2b4), 0.06, 0, seg);
    }
  } else {
    for (let i = 0; i < 6; i++) { const [x, z] = spot(i, 6, 0.42); archLeaf(b, x, 0.012, z, r() * 6.28, 0.13, 0.03, 0.09, i % 2 ? 0x8a7a34 : 0x7a5a2a); }
    for (let i = 0; i < 12; i++) { const [x, z] = spot(i, 12, 0.4), s = 0.022 + r() * 0.006; b.blob(x, 0.035, z, s, s, s, () => (i % 3 ? 0x8f5f30 : 0xa87a42), 0.05, 0, 5); }
  }
}

export const WORK_PROPS: Record<string, Fn> = {
  berry_bush: berryBush,
  forage,
  /**
   * The soil stages of a garden bed: 1..3 being dug (a quarter, half, three quarters turned; pegs and line mark it out
   * and the spade stands in it), 4 dug: dark turned soil the whole length, 5 sown: drills with seed, 6 cleared after
   * the harvest (a few stalks left).
   */
  garden_bed(b, r, lod, _meta, size) {
    const n = Math.max(1, Math.min(8, size || 4));
    const L = BED_L / 2;
    if (n <= 3) {
      const zc = -L + BED_L * (n * 0.25);
      turned(b, -L, zc, lod, r);
      sod(b, zc, L);
      pegs(b, lod);
      spade(b, zc - 0.05);
      return;
    }
    turned(b, -L, L, lod, r);
    if (n === 5) drills(b, lod, true, r);
    if (n === 6 && lod === 0) for (let i = 0; i < 7; i++) {
      const x = (r() - 0.5) * (BED_W - 0.3), z = (r() - 0.5) * (BED_L - 0.3);
      b.beam([x, 0.12, z], [x + 0.12, 0.15, z + 0.05], 0.06, 0.012, 0x8a8a4a);
    }
  },
  /**
   * Arrows standing in the straw of an archery target (placed where the target stands, face +z; size 1..8: from a few to a
   * crowd, thickest near the gold). They are pulled out when the shooter collects them.
   */
  target_arrows(b, r, lod, _meta, size) {
    const n = Math.max(1, Math.min(8, size || 3)) * (lod === 2 ? 2 : 3);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = Math.abs(r() + r() - 1) * 0.5; // clustered towards the middle
      const x = Math.cos(a) * d, y = 1.0 + Math.sin(a) * d * 0.98;
      const lean = (r() - 0.5) * 0.16;
      b.beam([x, y, 0.13], [x + lean, y + 0.05, 0.62], 0.012, 0.012, 0xb08e62);
      if (lod < 2) {
        const fx = x + lean * 0.9, fy = y + 0.045;
        b.box(fx - 0.02, fy - 0.015, 0.54, fx + 0.02, fy + 0.015, 0.66, i % 3 === 0 ? 0xc0302a : 0xe8e0c8);
      }
    }
  },
  bed_cabbage: cropBed('cabbage'),
  bed_onions: cropBed('onions'),
  bed_leeks: cropBed('leeks'),
  bed_turnips: cropBed('turnips'),
  /** A wicker basket of vegetables (size: how full, 1..8). */
  veg_basket(b, r, lod, _meta, size) {
    const n = Math.max(1, Math.min(8, size || 4));
    const sides = lod === 0 ? 9 : 6;
    b.lathe([[0.2, 0], [0.27, 0.12], [0.3, 0.3], [0.28, 0.31]], sides, [WICKER_D, WICKER, WICKER, WICKER_D], { capBottom: true });
    b.beam([-0.27, 0.3, 0], [0.27, 0.3, 0], 0.03, 0.03, WICKER_D);
    const fill = 0.12 + 0.03 * n;
    const cols = [CABBAGE, ONION, TURNIP, LEEK, CABBAGE_D];
    for (let i = 0; i < 3 + n; i++) {
      const a = r() * Math.PI * 2, d = r() * 0.16;
      b.blob(Math.cos(a) * d, fill + r() * 0.06, Math.sin(a) * d, 0.07, 0.06, 0.07, cols[i % cols.length], 0.15, 0, i);
    }
  },
  /** Loaves cooling on a board on a trestle (size: loaves, by twos). */
  bread_board(b, r, lod, _meta, size) {
    trestle(b);
    const n = Math.max(1, Math.min(8, size || 3)) * 2;
    for (let i = 0; i < n; i++) {
      const x = -0.45 + (i % 4) * 0.3, z = -0.12 + Math.floor(i / 4) * 0.22 - 0.2;
      b.blob(x, 0.82, z, 0.12, 0.07, 0.09, (nx, ny) => (ny > 0.3 ? 0xb9773a : 0x9a5f2c), 0.12, 0, i);
    }
    void r;
  },
  /** Cheeses on a board (size: how many). */
  cheese_board(b, r, lod, _meta, size) {
    trestle(b);
    const n = Math.max(1, Math.min(8, size || 2));
    for (let i = 0; i < n; i++) b.cyl(-0.45 + (i % 4) * 0.3, -0.12 + Math.floor(i / 4) * 0.26, 0.76, 0.86, 0.12, 0.12, lod === 0 ? 9 : 6, { side: 0xe7c76a, top: 0xf0d98a });
    void r;
  },
  /** Bolts of cloth and hanks of yarn on a trestle (size: how many). */
  cloth_bolts(b, r, lod, _meta, size) {
    trestle(b);
    const n = Math.max(1, Math.min(8, size || 2));
    const cols = [0xb8a98a, 0x8a5a4a, 0x5a6a8a, 0xd8d0b8, 0x6a7a4a];
    for (let i = 0; i < n; i++) {
      const z = -0.25 + (i % 3) * 0.22, y = 0.83 + Math.floor(i / 3) * 0.17;
      b.tube([-0.5, y, z], [0.5, y, z], 0.09, 0.09, lod === 0 ? 8 : 5, { side: cols[(i + Math.floor(r() * 2)) % cols.length], top: 0xe8e0c8, bottom: 0xe8e0c8 });
    }
  },
  /** A fresh blade or tool laid on the anvil, still glowing at the edge, with the hammer beside it (size: pieces). */
  anvil_work(b, r, lod, meta, size) {
    // the anvil on its block
    b.cyl(0, 0, 0, 0.45, 0.24, 0.22, lod === 0 ? 8 : 6, { side: WOOD_D, top: WOOD });
    b.box(-0.3, 0.45, -0.1, 0.3, 0.62, 0.1, 0x3a3a40);
    b.box(-0.18, 0.4, -0.08, 0.18, 0.45, 0.08, 0x2e2e33);
    b.beam([0.3, 0.6, 0], [0.48, 0.58, 0], 0.08, 0.06, 0x3a3a40);
    const n = Math.max(1, Math.min(8, size || 1));
    for (let i = 0; i < Math.min(3, n); i++) {
      const z = -0.05 + i * 0.05;
      b.box(-0.26, 0.62 + i * 0.012, z - 0.025, 0.12, 0.632 + i * 0.012, z + 0.025, i === 0 ? 0xd8662a : 0x8a8a92);
      b.box(0.12, 0.62 + i * 0.012, z - 0.035, 0.2, 0.64 + i * 0.012, z + 0.035, WOOD_D);
    }
    b.push(); b.translate(0.1, 0.63, 0.16); b.rotY(0.6);
    b.box(-0.05, 0, -0.03, 0.05, 0.06, 0.03, 0x2e2e33);
    b.beam([0, 0.03, 0], [0.3, 0.03, 0], 0.025, 0.025, WOOD);
    b.pop();
    if (n > 3) for (let i = 0; i < n - 3; i++) b.box(-0.6 + i * 0.12, 0, 0.3, -0.52 + i * 0.12, 0.04, 0.75, 0x7a7a82);
    meta.emitters.push({ kind: 'sparks', pos: [-0.2, 0.66, 0], rate: 0.4 });
    void r;
  },
  /** A dish steaming in its pot on a trestle by the door (size: bowls set out). */
  dish_pot(b, r, lod, meta, size) {
    trestle(b);
    const sides = lod === 0 ? 10 : 6;
    b.lathe([[0.16, 0.76], [0.22, 0.82], [0.23, 0.95], [0.2, 1.0]], sides, [0x2e2e33, 0x3a3a40, 0x3a3a40, 0x2e2e33], { capBottom: true });
    b.cyl(0, 0, 0.97, 0.975, 0.19, 0.19, sides, { side: 0x9a6a3a, top: 0xa8743e });
    const n = Math.max(1, Math.min(6, size || 2));
    for (let i = 0; i < n; i++) {
      const x = -0.55 + (i % 3) * 0.17 + (i >= 3 ? 0.75 : 0);
      b.push(); b.translate(x, 0, 0.2);
      b.lathe([[0.04, 0.76], [0.08, 0.79], [0.085, 0.82]], sides, [WOOD_D, WOOD, WOOD], { capBottom: true });
      b.pop();
    }
    meta.emitters.push({ kind: 'hearth_smoke', pos: [0, 1.05, 0], rate: 0.5 });
    void r;
  },
  /** Fired pots in rows (size: rows). */
  pot_rows(b, r, lod, _meta, size) {
    const n = Math.max(1, Math.min(8, size || 2));
    const sides = lod === 0 ? 7 : 5;
    for (let i = 0; i < Math.min(12, n * 2); i++) {
      const x = -0.5 + (i % 4) * 0.33, z = -0.4 + Math.floor(i / 4) * 0.33;
      b.push(); b.translate(x, 0, z);
      b.lathe([[0.08, 0], [0.13, 0.08], [0.12, 0.2], [0.08, 0.26], [0.09, 0.29]], sides, [0xa85c40, 0xb86c48, 0xb86c48, 0x9a5038, 0xa85c40], { capBottom: true });
      b.pop();
    }
    void r;
  },
  /** A dungeon's stairhead in a castle yard: a low house of stone with an iron-bound door ajar on the dark, a torch beside it. */
  dungeon_head(b, r, lod, meta) {
    const S1 = 0x8a8678, S2 = 0x7a766a, S3 = 0x9a9686, DARK = 0x0c0b0a, IRON = 0x35332f, OAK = 0x4a3626;
    // the walls, and a pitched roof of slabs falling away behind
    b.state({ flags: b.flags | F.Dressed }, () => {
      for (const x of [-1, 1]) b.box(Math.min(x * 0.72, x * 1.12), 0, -1.5, Math.max(x * 0.72, x * 1.12), 2.1, 0.56, S1);
      b.box(-0.72, 0, -1.5, 0.72, 1.3, -1.15, S2);
    });
    b.box(-1.18, 2.1, 0.1, 1.18, 2.4, 0.62, { side: S3, top: 0xa6a292 });
    for (let i = 0; i < 5; i++) b.box(-1.2, 2.06 - i * 0.17, 0.1 - (i + 1) * 0.36, 1.2, 2.3 - i * 0.17, 0.12 - i * 0.36, { side: S2, top: i % 2 ? S1 : S3 });
    b.box(-0.72, 0, 0.42, -0.6, 2.1, 0.5, S3); b.box(0.6, 0, 0.42, 0.72, 2.1, 0.5, S3);
    // the way down: steps going into black
    b.box(-0.72, 0, -1.15, 0.72, 0.03, 0.45, DARK);
    for (let i = 0; i < 3; i++) b.box(-0.6, 0.02, 0.32 - i * 0.26, 0.6, 0.09 - i * 0.03, 0.5 - i * 0.26, { side: 0x3a382f, top: 0x55524a - i * 0x101010 });
    b.box(-0.7, 0.03, -1.14, 0.7, 2.0, -1.12, DARK);
    // the door stands open against the wall, bound with iron
    b.push(); b.translate(0.72, 0, 0.5); b.rotY(-1.9);
    b.box(-1.2, 0.04, -0.04, 0, 1.95, 0.04, OAK);
    if (lod < 2) { for (const y of [0.35, 1.0, 1.65]) b.box(-1.18, y, -0.055, -0.02, y + 0.1, 0.055, IRON); b.box(-1.1, 0.92, 0.05, -1.0, 1.18, 0.1, IRON); }
    b.pop();
    // a torch in its bracket
    b.beam([-0.92, 1.35, 0.56], [-0.92, 1.72, 0.74], 0.05, 0.05, IRON);
    b.beam([-0.92, 1.5, 0.66], [-0.92, 1.92, 0.8], 0.06, 0.06, OAK);
    b.box(-0.98, 1.9, 0.75, -0.86, 2.02, 0.87, 0xffa040);
    meta.emitters.push({ kind: 'fire', pos: [-0.92, 2.05, 0.81], rate: 0.5 });
    void r;
  },
  /** A street torch: a squared post with an iron ring at its head and the torch slanting out of it (its flame stands at TORCH_TIP). */
  torch_post(b, r, lod) {
    const IRON = 0x35332f, OAK = 0x5a4430, PITCH = 0x2a211a;
    b.box(-0.085, -0.4, -0.085, 0.085, 2.05, 0.085, { side: OAK, top: 0x7a6248 });
    if (lod < 2) {
      b.box(-0.17, -0.05, -0.17, 0.17, 0.16, 0.17, { side: 0x6b685d, top: 0x7d796c });
      b.box(-0.105, 1.74, -0.105, 0.105, 1.82, 0.105, IRON);
      b.beam([0, 1.55, 0.08], [0, 1.86, 0.3], 0.04, 0.04, IRON);
    }
    b.beam([0, 1.62, 0.16], [0, 2.2, 0.36], 0.065, 0.065, OAK);
    b.beam([0, 2.14, 0.34], [0, 2.32, 0.4], 0.12, 0.12, PITCH);
    void r;
  },
  /** The same in a bracket on a wall behind it (its foot is the foot of the wall). */
  torch_wall(b, r, lod) {
    const IRON = 0x35332f, OAK = 0x5a4430, PITCH = 0x2a211a;
    b.box(-0.07, 2.0, -0.02, 0.07, 2.42, 0.05, IRON);
    if (lod < 2) b.beam([0, 2.1, 0.03], [0, 2.26, 0.27], 0.04, 0.04, IRON);
    b.beam([0, 2.02, 0.14], [0, 2.62, 0.35], 0.065, 0.065, OAK);
    b.beam([0, 2.56, 0.33], [0, 2.74, 0.39], 0.12, 0.12, PITCH);
    void r;
  },
  /** An iron basket of fire on three legs, before a gate or a great door. */
  torch_basket(b, r, lod) {
    const IRON = 0x33312d;
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; b.beam([Math.cos(a) * 0.42, -0.1, Math.sin(a) * 0.42], [Math.cos(a) * 0.12, 1.12, Math.sin(a) * 0.12], 0.05, 0.05, IRON); }
    b.lathe([[0.16, 1.02], [0.26, 1.1], [0.33, 1.34], [0.35, 1.38]], lod === 0 ? 8 : 6, IRON, { capBottom: true });
    b.cyl(0, 0, 1.2, 1.32, 0.29, 0.27, 6, 0x2a211a);
    if (lod < 2) for (let i = 0; i < 4; i++) { const a = i * 1.7; b.beam([Math.cos(a) * 0.2, 1.28, Math.sin(a) * 0.2], [Math.cos(a + 2.6) * 0.16, 1.44, Math.sin(a + 2.6) * 0.16], 0.07, 0.07, 0x4a3626); }
    void r;
  },
  /** Where a sewer comes out: a barred arch in a bank of masonry, a dark trickle out of it. */
  sewer_mouth(b, r, lod) {
    const S1 = 0x7d796c, S2 = 0x6b685d, IRON = 0x3a3630, DARK = 0x0a0b0a, MOSS = 0x55683a;
    // the bank it comes out of: turf, falling away to both sides and behind
    b.state({ flags: b.flags | F.Grass }, () => {
      b.taperBox(-3.6, -0.7, -4.4, 3.6, 1.62, -0.12, 1.5, 1.3, MOSS);
      b.taperBox(-2.5, -0.7, -3.4, 2.5, 1.78, 0.0, 0.5, 0.55, shade(MOSS, 0.9));
    });
    // its face of masonry, with a coping
    b.state({ flags: b.flags | F.Dressed }, () => {
      b.box(-1.9, -0.6, -1.4, -0.75, 1.35, 0.03, S1); b.box(0.75, -0.6, -1.4, 1.9, 1.35, 0.03, S1);
      b.box(-0.8, 1.2, -1.4, 0.8, 1.35, 0.02, S1);
    });
    b.state({ flags: b.flags | F.Plain }, () => { for (let i = 0; i < 5; i++) b.box(-2.0 + i * 0.8, 1.35, -0.5, -2.0 + (i + 1) * 0.8 - 0.015, 1.56, 0.12, { side: i % 2 ? S2 : S1, top: i % 2 ? 0x8a8677 : 0x959180 }); });
    // the arch: voussoirs in a half ring
    const n = lod === 0 ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * ((i + 0.5) / n);
      b.push(); b.translate(Math.cos(a) * 0.78, 0.55 + Math.sin(a) * 0.78, 0.02); b.rotZ(a - Math.PI / 2);
      b.state({ flags: b.flags | F.Plain }, () => b.box(-0.17, -0.14, -0.2, 0.17, 0.14, 0.06, i % 2 ? S1 : 0x8c887a));
      b.pop();
    }
    b.box(-0.78, -0.5, -0.5, 0.78, 1.34, -0.46, DARK);
    for (let i = -2; i <= 2; i++) b.beam([i * 0.28, -0.2, -0.06], [i * 0.28, 1.2 - Math.abs(i) * 0.12, -0.06], 0.05, 0.05, IRON);
    b.beam([-0.76, 0.5, -0.05], [0.76, 0.5, -0.05], 0.05, 0.05, IRON);
    // the wet
    b.state({ flags: b.flags | F.Plain }, () => { b.box(-0.5, 0.0, -0.4, 0.5, 0.035, 1.1, { side: 0x23281f, top: 0x2e3a30 }); b.box(-0.34, 0.0, 1.1, 0.3, 0.03, 2.1, { side: 0x23281f, top: 0x36402f }); });
    if (lod < 2) for (let i = 0; i < 6; i++) { const x = -1.5 + r() * 3, z = 0.2 + r() * 0.7; b.box(x, 0, z, x + 0.12 + r() * 0.2, 0.1 + r() * 0.12, z + 0.15 + r() * 0.12, S2); }
  },
  /** A sewer's grating in a street: an iron lid in a ring of stone. */
  sewer_grate(b, _r, lod) {
    const S1 = 0x847f70, IRON = 0x3a3834;
    for (const [x0, z0, x1, z1] of [[-0.75, -0.75, 0.75, -0.5], [-0.75, 0.5, 0.75, 0.75], [-0.75, -0.5, -0.5, 0.5], [0.5, -0.5, 0.75, 0.5]] as const) b.box(x0, 0, z0, x1, 0.12, z1, S1);
    b.box(-0.5, 0, -0.5, 0.5, 0.03, 0.5, 0x0a0a0a);
    const n = lod === 2 ? 3 : 6;
    for (let i = 0; i <= n; i++) { const x = -0.46 + (i / n) * 0.92; b.beam([x, 0.09, -0.5], [x, 0.09, 0.5], 0.05, 0.05, IRON); }
    b.beam([-0.5, 0.11, 0], [0.5, 0.11, 0], 0.06, 0.05, IRON);
    b.beam([-0.12, 0.17, 0.3], [0.12, 0.17, 0.3], 0.03, 0.03, IRON);
  },
  /** Tanned leather over a rail (size: hides). */
  leather_rail(b, r, lod, _meta, size) {
    for (const x of [-0.8, 0.8]) b.box(x - 0.04, 0, -0.04, x + 0.04, 1.1, 0.04, WOOD_D);
    b.beam([-0.85, 1.08, 0], [0.85, 1.08, 0], 0.06, 0.06, WOOD);
    const n = Math.max(1, Math.min(4, size || 1));
    for (let i = 0; i < n; i++) {
      const x = -0.55 + i * 0.37;
      b.box(x - 0.16, 0.45, -0.07, x + 0.16, 1.08, -0.05, i % 2 ? 0x8a5a32 : 0x9a6a3a);
      b.box(x - 0.16, 0.5, 0.05, x + 0.16, 1.08, 0.07, i % 2 ? 0x8a5a32 : 0x9a6a3a);
    }
    void r; void lod;
  },
};

/** A trestle table 0.75 m high (the board the work is set out on). */
function trestle(b: MeshBuilder): void {
  b.box(-0.7, 0.72, -0.35, 0.7, 0.76, 0.35, { side: WOOD_D, top: WOOD });
  for (const x of [-0.55, 0.55]) {
    b.beam([x, 0, -0.28], [x, 0.72, 0], 0.05, 0.05, WOOD_D);
    b.beam([x, 0, 0.28], [x, 0.72, 0], 0.05, 0.05, WOOD_D);
  }
}

export const WORK_PROP_KINDS = Object.keys(WORK_PROPS);
/** Every work prop's look follows its size (the stage of a bed, or a pile). */
export const WORK_PILE_KINDS = WORK_PROP_KINDS;
