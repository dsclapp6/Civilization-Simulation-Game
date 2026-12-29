// Vegetation geometry for every ScatterKind at three LODs. Scale 1 = typical adult size.
// Foliage faces carry aLeaf ≥ 0 (per-face random; seasonal tint, leaf fall, blossom, fruit),
// petals aLeaf ≥ 2; bark/rock faces aLeaf = -1 (fixed colour). aSway grows with height.
// Budgets: trees ≤ 360 / 110 / 12 triangles at LOD 0 / 1 / 2 (leaf cards carry the leaves, not triangles).
// Crowns are sprays of separate leaves on cards (lit on top, dark beneath) over crooked, flared trunks with roots.
import type { ScatterKind } from '../../world/types';
import type { CoverKind } from '../types';
import { F, MeshBuilder, leafRect, posHash, type CardRect, type LeafTile, type V3 } from '../core/builder';
import type { Phenology } from './phenology';

export interface PlantSpec {
  phen: Phenology;
  doubleSided: boolean;
  /** Thin plants: smooth shading with normals bent up (lit like the ground). */
  soft?: boolean;
  /** Its near and middle LODs' crowns are leaf cards (alpha-tested leaf atlas, core/leafAtlas.ts); 'grass' the grass atlas. */
  cards?: boolean | 'grass';
  build(b: MeshBuilder, lod: 0 | 1 | 2): void;
}

const BARK = 0x5b4632, BARK_OAK = 0x544232, BARK_GREY = 0x8a8a80, BIRCH = 0xe8e4d8, BIRCH_MARK = 0x6e6860;
const PINE_UP = 0xa0603c, PINE_LO = 0x5e4636, DEAD = 0x8f877c;

/** Grey shade multipliers for foliage faces: lighter on top, darker beneath. */
function leafShade(ny: number, salt: number): number {
  const k = 0.9 + Math.max(-0.16, Math.min(0.1, ny * 0.14)) + (posHash(salt, ny * 10, 3) - 0.5) * 0.08;
  const g = Math.round(Math.max(0.62, Math.min(1, k)) * 255);
  return (g << 16) | (g << 8) | g;
}

function setSway(b: MeshBuilder, H: number, amp: number, pow = 1.6): void {
  b.swayFn = (_x, y) => amp * Math.pow(Math.min(1, Math.max(0, y / H)), pow);
}

function bark(b: MeshBuilder, a: V3, c: V3, r0: number, r1: number, sides: number, col: number, rot = 0): void {
  b.leafRandom = false;
  b.leafValue = -1;
  b.tube(a, c, r0, r1, sides, col, { caps: false, rot });
}

/** Rings of leaf clusters, bottom to top: [count, distance out (of rx), height (−1..1 of ry), size (of rx), droop (unused by cards)]. */
type Rings = readonly (readonly [number, number, number, number, number])[];
interface CrownSpec { c: V3; rx: number; ry: number; rings: Rings }

/** The tip of the needled bough, for the leader at a spruce's top. */
function spire(): CardRect { const [u0, v0, u1, v1] = leafRect('needle'); return [u0 + (u1 - u0) * 0.5, v0, u1, v1]; }

/** Leaf cards' colours, multiplied into the season's tint: warm where the sun reaches the top, cool in the shade beneath. */
const CARD_WARM = 0xfff0d2, CARD_COOL = 0x9fb2bc;

/**
 * A crown of leaf cards: every cluster of `crown` is a handful of sprays of separate leaves (the leaf atlas) facing out from
 * the crown's heart, small and overlapping, so the outline is loose foliage with sky at its edge; dark sprays deep inside
 * close the gaps, so the crown is full from every side. Normals are bent out from the heart (vegetation/index.ts).
 * `hang` (willow) stretches the sprays downwards into curtains.
 */
function cardCrown(b: MeshBuilder, s: CrownSpec, salt: number, perCluster = 8, hang = 0, tile: LeafTile = 'broad'): void {
  const rect = leafRect(tile);
  // the heart: a few big dark sprays standing across one another
  const deep = perCluster >= 5 ? 5 : 3;
  for (let q = 0; q < deep; q++) {
    const a = (q / deep) * Math.PI + posHash(salt, q, 21) * 0.4, tip = (posHash(salt, q, 22) - 0.5) * 0.9;
    const w = s.rx * 0.72, h = s.ry * (0.72 + hang * 0.1);
    b.leafRandom = false;
    b.leafValue = posHash(salt, q, 23);
    b.center = s.c;
    b.card([s.c[0], s.c[1] - s.ry * 0.05, s.c[2]], [Math.cos(a) * w, tip * h * 0.4, Math.sin(a) * w], [-Math.sin(a) * tip * w * 0.6, h, Math.cos(a) * tip * w * 0.6], 0x687880, 0x959a8c, rect);
  }
  let k = 0;
  s.rings.forEach(([n, rad, h, size], ri) => {
    const ph = posHash(salt, ri, 3) * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const j = ri * 10 + i;
      const a = ph + (i / n) * Math.PI * 2 + (posHash(salt, j, 5) - 0.5) * 0.6;
      const rr = rad * s.rx * (n > 1 ? 0.85 + posHash(salt, j, 6) * 0.3 : 1);
      const c: V3 = [s.c[0] + Math.cos(a) * rr, s.c[1] + h * s.ry + (posHash(salt, j, 8) - 0.5) * 0.3 * s.ry, s.c[2] + Math.sin(a) * rr];
      const R = size * s.rx * (0.9 + posHash(salt, j, 4) * 0.2);
      const centre: V3 = [(c[0] + s.c[0]) / 2, (c[1] + s.c[1]) / 2 - s.ry * 0.2, (c[2] + s.c[2]) / 2];
      for (let q = 0; q < perCluster; q++) {
        const z = salt + k * 17 + q * 5;
        // round the cluster evenly (a random scatter leaves holes on one side)
        const ca = (q / perCluster) * Math.PI * 2 + posHash(z, 1, 3) * 1.1, cd = R * 0.72 * Math.sqrt(0.08 + 0.92 * posHash(z, 2, 3));
        const p: V3 = [c[0] + Math.cos(ca) * cd, c[1] + (posHash(z, 3, 3) - 0.45) * R * 0.8, c[2] + Math.sin(ca) * cd];
        // facing: out from the crown's heart (leaning up to the sky), turned a good deal at random
        let nx = (p[0] - s.c[0]) / s.rx + (posHash(z, 4, 3) - 0.5) * 1.3;
        // (never flat on its back: a level card is a thin plate from the side)
        let ny = Math.max(-0.45, Math.min(0.75, ((p[1] - s.c[1]) / s.ry) * 0.6 + 0.2 + (posHash(z, 9, 3) - 0.5) * 0.7));
        let nz = (p[2] - s.c[2]) / s.rx + (posHash(z, 10, 3) - 0.5) * 1.3;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        // u across the card (level), v up it (v = n × u), then spun about n
        let ux = -nz, uz = nx, uy = 0;
        const ul = Math.hypot(ux, uz);
        if (ul < 1e-3) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
        const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
        const sp = hang > 0 ? (posHash(z, 5, 3) - 0.5) * 0.7 : posHash(z, 5, 3) * Math.PI * 2, cs = Math.cos(sp), sn = Math.sin(sp);
        const half = R * (perCluster >= 5 ? 0.46 + posHash(z, 6, 3) * 0.16 : 0.66 + posHash(z, 6, 3) * 0.16);
        const hv = half * (1 + hang);
        const U: V3 = [(ux * cs + vx * sn) * half, (uy * cs + vy * sn) * half, (uz * cs + vz * sn) * half];
        const Vv: V3 = [(vx * cs - ux * sn) * hv, (vy * cs - uy * sn) * hv, (vz * cs - uz * sn) * hv];
        if (hang > 0) p[1] -= hang * half * 0.8;
        b.leafRandom = false;
        b.leafValue = posHash(z, 7, 3);
        b.center = centre;
        // the lower a spray sits in the crown, the deeper its shade
        const lit = 0.62 + 0.38 * Math.min(1, Math.max(0, ((p[1] - s.c[1]) / s.ry + 0.9) / 1.5));
        b.card(p, U, Vv, dim(CARD_COOL, lit), dim(CARD_WARM, Math.min(1, lit + 0.08)), rect);
      }
      k++;
    }
  });
  b.leafValue = -1;
  b.center = [0, 0, 0];
}

function dim(hex: number, k: number): number {
  return (Math.round(((hex >> 16) & 255) * k) << 16) | (Math.round(((hex >> 8) & 255) * k) << 8) | Math.round((hex & 255) * k);
}

/**
 * A needled bough: a card from the stem outwards, bent once so that it droops to its tip; `lift` raises its elbow. The
 * needle quarter of the atlas lies along it, root to tip.
 */
function boughCard(b: MeshBuilder, stem: V3, a: number, len: number, w: number, lift: number, droop: number, lit: number, salt: number, centre: V3): void {
  const dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w, roll = (posHash(salt, 1, 31) - 0.5) * w * 0.7;
  const at = (t: number, y: number, side: number, wk: number): V3 => [stem[0] + dx * len * t + px * side * wk, stem[1] + y + roll * side * wk, stem[2] + dz * len * t + pz * side * wk];
  const [u0, v0, u1, v1] = leafRect('needle'), um = u0 + (u1 - u0) * 0.55;
  b.leafRandom = false;
  b.leafValue = posHash(salt, 2, 31);
  b.center = centre;
  const root = dim(CARD_COOL, lit * 0.62), mid = dim(CARD_WARM, lit * 0.86), tip = dim(CARD_WARM, lit);
  // (cardQuad runs its first edge along u: root → elbow, elbow → tip)
  b.cardQuad(at(0, 0, -1, 1), at(0.55, lift, -1, 1), at(0.55, lift, 1, 1), at(0, 0, 1, 1), root, mid, [u0, v0, um, v1]);
  b.cardQuad(at(0.55, lift, -1, 1), at(1, lift - droop, -1, 1), at(1, lift - droop, 1, 1), at(0.55, lift, 1, 1), mid, tip, [um, v0, u1, v1]);
}

/**
 * A tapered, slightly crooked trunk: a flared foot, two leaning segments, `roots` roots spreading into the ground. `colTop`
 * colours the upper segment (pines). 6 × sides + 6 × roots triangles at most.
 */
function trunk(b: MeshBuilder, top: V3, r0: number, col: number, sides: number, salt: number, roots = 4, colTop = col): void {
  // short, thick trunks (willow, apple) bend less, or their segments stack into lumps
  const bend = Math.min(1, top[1] / 6);
  const wob = (i: number, k: number): number => (posHash(salt, i, k) - 0.5) * r0 * 1.2 * bend;
  const foot: V3 = [wob(1, 1) * 0.3, Math.min(0.8, top[1] * 0.3), wob(1, 2) * 0.3];
  // the targeted visual upgrade: a curved trunk (a quadratic bow from the foot to the top, through a crooked control point)
  // of more, tapering segments, over a root flare that swells into the ground
  const ctl: V3 = [top[0] * 0.5 + wob(2, 1) * 1.4, (foot[1] + top[1]) * 0.5, top[2] * 0.5 + wob(2, 2) * 1.4];
  const bow = (t: number): V3 => {
    const a = (1 - t) * (1 - t), m = 2 * t * (1 - t), c = t * t;
    return [foot[0] * a + ctl[0] * m + top[0] * c, foot[1] * a + ctl[1] * m + top[1] * c, foot[2] * a + ctl[2] * m + top[2] * c];
  };
  // one continuous tube with level rings: separate prisms stepped at every joint and stacked into blocks
  const pts: V3[] = [[0, -0.3, 0], [0, 0.12, 0], [foot[0] * 0.5, foot[1] * 0.5 + 0.06, foot[2] * 0.5], foot, bow(0.35), bow(0.7), top];
  const radii = [r0 * 1.75, r0 * 1.42, r0 * 1.14, r0, r0 * 0.88, r0 * 0.77, r0 * 0.66];
  b.leafRandom = false;
  b.leafValue = -1;
  const rot = posHash(salt, 9, 9) * Math.PI;
  const ring = (i: number, j: number): V3 => {
    const a = rot + (j / sides) * Math.PI * 2;
    return [pts[i][0] + Math.cos(a) * radii[i], pts[i][1], pts[i][2] + Math.sin(a) * radii[i]];
  };
  for (let i = 0; i < pts.length - 1; i++) {
    for (let j = 0; j < sides; j++) b.quad(ring(i, j), ring(i + 1, j), ring(i + 1, j + 1), ring(i, j + 1), i === pts.length - 2 ? colTop : col);
  }
  for (let i = 0; i < roots; i++) {
    const a = (i / roots) * Math.PI * 2 + posHash(salt, i, 3) * 0.9;
    const reach = r0 * (1.9 + posHash(salt, i, 4) * 0.8);
    bark(b, [Math.cos(a) * r0 * 0.55, 0.38, Math.sin(a) * r0 * 0.55], [Math.cos(a) * reach, -0.25, Math.sin(a) * reach], r0 * 0.3, r0 * 0.06, 3, col, a);
  }
}

/** Octahedron (8 tris) for far LODs. */
function octa(b: MeshBuilder, c: V3, r: V3, leaf: boolean, col: number, dim = 1): void {
  b.leafRandom = leaf;
  b.leafValue = leaf ? -1 : -2; // (what is not foliage here is stone)
  b.center = c;
  const [x, y, z] = c;
  const px: V3 = [x + r[0], y, z], nx: V3 = [x - r[0], y, z], py: V3 = [x, y + r[1], z], ny: V3 = [x, y - r[1], z], pz: V3 = [x, y, z + r[2]], nz: V3 = [x, y, z - r[2]];
  const grey = (v: number): number => Math.round(v * dim) * 0x010101;
  const top = leaf ? grey(0xf0) : col, side = leaf ? grey(0xd8) : col, bot = leaf ? grey(0xb4) : col;
  b.tri(px, py, pz, top); b.tri(pz, py, nx, top); b.tri(nx, py, nz, top); b.tri(nz, py, px, top);
  b.tri(pz, ny, px, bot); b.tri(nx, ny, pz, bot); b.tri(nz, ny, nx, side); b.tri(px, ny, nz, side);
  b.leafRandom = false;
  b.center = [0, 0, 0];
}

/** Tapered 3-sided trunk spike (3 tris) for far LODs. */
function spike(b: MeshBuilder, h: number, r: number, col: number): void {
  b.leafRandom = false;
  b.leafValue = -1;
  b.cyl(0, 0, -0.3, h, r, 0, 3, col, { top: false, bottom: false });
}

function broadleaf(o: {
  H: number; trunkH: number; r0: number; barkCol: number; limbs: number; spread: number; amp: number; lean?: number;
  /** The crown's clusters. */
  crown: CrownSpec; salt: number;
  /** Its leaves (the atlas quarter; broad if not said) and how many sprays a cluster has. */
  tile?: LeafTile; leaves?: number;
}): (b: MeshBuilder, lod: 0 | 1 | 2) => void {
  return (b, lod) => {
    setSway(b, o.H, o.amp);
    const lean = o.lean ?? 0;
    const top: V3 = [lean, o.trunkH, lean * 0.5];
    const C = o.crown;
    if (lod === 2) {
      spike(b, C.c[1], o.r0 * 1.2, o.barkCol);
      octa(b, C.c, [C.rx * 1.05, C.ry * 1.05, C.rx * 1.05], true, 0);
      return;
    }
    if (lod === 1) {
      bark(b, [0, -0.3, 0], top, o.r0 * 1.1, o.r0 * 0.7, 4, o.barkCol);
      // on up into the heart of the crown, with a limb to one side: else the crown hangs in the air above a stump
      bark(b, [top[0], top[1] - 0.05, top[2]], C.c, o.r0 * 0.7, o.r0 * 0.3, 3, o.barkCol);
      const L: V3 = [top[0] + o.spread * 0.85, o.trunkH + o.spread, top[2] + o.spread * 0.4], w = o.r0 * 0.45;
      b.tri([top[0], top[1] - w * 2, top[2]], L, [top[0], top[1] + w, top[2]], o.barkCol);
      b.tri([top[0], top[1] + w, top[2]], L, [top[0], top[1] - w * 2, top[2]], o.barkCol);
      // the far trees wear the same rounded leaf clumps as the near ones, two cards a cluster, so nothing pops
      cardCrown(b, C, o.salt, 4, 0, o.tile);
      return;
    }
    trunk(b, top, o.r0, o.barkCol, 5, o.salt, 3);
    for (let i = 0; i < o.limbs; i++) {
      const a = (i / o.limbs) * Math.PI * 2 + 0.6;
      // each limb ends in among the leaves, not short of them
      const up = Math.max(o.trunkH + o.spread * 0.9, C.c[1] - C.ry * 0.4);
      const end: V3 = [top[0] + Math.cos(a) * o.spread, up + (i % 2) * 0.8, top[2] + Math.sin(a) * o.spread];
      bark(b, [top[0], top[1] - 0.4, top[2]], end, o.r0 * 0.5, o.r0 * 0.22, 3, o.barkCol, a);
    }
    // the leader, on into the heart of the crown
    bark(b, [top[0], top[1] - 0.3, top[2]], [C.c[0], C.c[1] + C.ry * 0.2, C.c[2]], o.r0 * 0.62, o.r0 * 0.2, 3, o.barkCol);
    cardCrown(b, C, o.salt, o.leaves ?? 11, 0, o.tile);
  };
}

export const PLANTS: Record<ScatterKind, PlantSpec> = {
  oak: {
    phen: 'oak', doubleSided: false, cards: true,
    build: broadleaf({
      H: 14, trunkH: 4.4, r0: 0.55, barkCol: BARK_OAK, limbs: 4, spread: 3.0, amp: 0.32, salt: 11,
      crown: { c: [0.2, 9.4, 0.1], rx: 4.6, ry: 3.4, rings: [[1, 0, -0.4, 0.72, 0.3], [4, 0.52, -0.02, 0.62, 0.3], [3, 0.34, 0.42, 0.6, 0.25], [1, 0, 0.75, 0.58, 0.2]] },
    }),
  },
  beech: {
    phen: 'beech', doubleSided: false, cards: true,
    build: broadleaf({
      H: 17, trunkH: 6.0, r0: 0.42, barkCol: BARK_GREY, limbs: 3, spread: 2.2, amp: 0.3, salt: 23,
      crown: { c: [0, 11.6, 0], rx: 4.0, ry: 5.0, rings: [[1, 0, -0.55, 0.7, 0.26], [4, 0.45, -0.1, 0.6, 0.24], [3, 0.3, 0.35, 0.58, 0.2], [1, 0, 0.72, 0.52, 0.16]] },
    }),
  },
  birch: {
    phen: 'birch', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 13;
      setSway(b, H, 0.45, 1.3);
      const lean = 0.5;
      const C: CrownSpec = {
        c: [lean * 0.8, 9.0, 0], rx: 2.2, ry: 3.4,
        rings: [[1, 0, -0.7, 0.6, 0.45], [3, 0.45, -0.3, 0.6, 0.45], [3, 0.45, 0.15, 0.6, 0.4], [2, 0.3, 0.55, 0.55, 0.35], [1, 0, 0.85, 0.45, 0.3]],
      };
      if (lod === 2) { spike(b, 9, 0.22, BIRCH); octa(b, [lean * 0.7, 9.0, 0], [2.1, 3.6, 2.1], true, 0); return; }
      if (lod === 1) {
        bark(b, [0, -0.3, 0], [lean * 0.9, 11.9, 0], 0.22, 0.06, 4, BIRCH);
        cardCrown(b, C, 31, 3, 0.25, 'small');
        return;
      }
      // white bark with two narrow grey-black lenticel bands (wide near-black rings read as a stripe)
      const segs: [V3, V3, number][] = [[[0, -0.3, 0], [lean * 0.27, 3.2, 0], BIRCH], [[lean * 0.27, 3.2, 0], [lean * 0.3, 3.46, 0], BIRCH_MARK], [[lean * 0.3, 3.46, 0], [lean * 0.75, 7.5, 0], BIRCH], [[lean * 0.75, 7.5, 0], [lean * 0.78, 7.72, 0], BIRCH_MARK], [[lean * 0.78, 7.72, 0], [lean, 11.5, 0], BIRCH]];
      segs.forEach(([a, c, col], i) => bark(b, a, c, 0.24 - i * 0.03, 0.21 - i * 0.03, 6, col));
      bark(b, [lean * 0.9, 10.2, 0], [lean * 0.85, 12.1, 0], 0.09, 0.03, 4, BIRCH); // up to its topmost leaves
      // fine, slightly drooping twigs: the bare winter outline
      for (let i = 0; i < 4; i++) {
        const a = i * 2.4 + 0.5, y = 5.8 + i * 1.4;
        const s0: V3 = [lean * (y / 11.5), y, 0];
        bark(b, s0, [s0[0] + Math.cos(a) * 1.5, y + 1.1, Math.sin(a) * 1.5], 0.06, 0.03, 3, 0x6a5a4a);
      }
      cardCrown(b, C, 31, 8, 0.25, 'small');
    },
  },
  ash: {
    phen: 'ash', doubleSided: false, cards: true,
    build: broadleaf({
      H: 16, trunkH: 5.5, r0: 0.45, barkCol: 0x7f786c, limbs: 4, spread: 3.2, amp: 0.38, salt: 37, tile: 'long',
      crown: { c: [0, 11.2, 0], rx: 3.8, ry: 3.2, rings: [[1, 0, -0.45, 0.7, 0.4], [4, 0.62, -0.05, 0.55, 0.4], [3, 0.42, 0.45, 0.55, 0.35], [1, 0, 0.8, 0.5, 0.3]] },
    }),
  },
  willow: {
    phen: 'willow', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 7.5;
      setSway(b, H, 0.5, 1.4);
      // weeping: long tips hanging far below each layer
      const C: CrownSpec = { c: [0.1, 5.0, 0], rx: 2.8, ry: 2.4, rings: [[1, 0, 0.1, 1.0, 1.1], [4, 0.55, -0.1, 0.55, 1.0], [3, 0.35, 0.45, 0.5, 0.8], [1, 0, 0.85, 0.45, 0.5]] };
      if (lod === 2) { spike(b, 3, 0.6, BARK); octa(b, [0, 4.6, 0], [2.6, 2.8, 2.6], true, 0); return; }
      if (lod === 1) {
        bark(b, [0, -0.3, 0], [0.1, 2.4, 0], 0.62, 0.5, 4, BARK);
        bark(b, [0.1, 2.35, 0], C.c, 0.5, 0.2, 3, BARK);
        cardCrown(b, C, 43, 3, 0.9, 'long');
        return;
      }
      trunk(b, [0.1, 2.6, 0], 0.55, BARK, 6, 43);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        bark(b, [0.1, 2.6, 0], [0.1 + Math.cos(a) * 1.1, 4.6, Math.sin(a) * 1.1], 0.07, 0.04, 3, 0x6a6a3a);
      }
      cardCrown(b, C, 43, 9, 0.9, 'long');
    },
  },
  pine: {
    phen: 'conifer', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 17;
      setSway(b, H, 0.35, 2);
      // a Scots pine: a long bare trunk, orange above, under flat, layered clusters of needles
      if (lod === 2) { spike(b, 13, 0.4, PINE_UP); octa(b, [0.3, 14, 0], [2.8, 1.8, 2.8], true, 0); return; }
      // sprays of needles lying nearly flat in broad plates, plate above plate
      const plates = (n: number, w: number): void => {
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1), y = 12.1 + t * 3.6, R = 3.1 * Math.sin(Math.PI * (0.28 + t * 0.6));
          const a = i * 2.4 + posHash(i, 3, 53) * 0.6;
          boughCard(b, [0.3 + Math.cos(a) * R * 0.12, y, Math.sin(a) * R * 0.12], a, R * (0.9 + posHash(i, 4, 53) * 0.35), R * w, 0.35, 0.25 + posHash(i, 5, 53) * 0.3, 0.7 + t * 0.3, 53 + i * 7, [0.3, y - 1.6, 0]);
        }
      };
      if (lod === 1) {
        bark(b, [0, -0.3, 0], [0.3, 15, 0], 0.38, 0.12, 4, PINE_UP);
        plates(13, 0.62);
        return;
      }
      trunk(b, [0.35, 15.2, 0.1], 0.4, PINE_LO, 5, 53, 3, PINE_UP);
      for (let i = 0; i < 4; i++) {
        const a = i * 2.2 + 0.4, y = 8.5 + i * 1.6;
        bark(b, [0.2, y, 0], [0.2 + Math.cos(a) * 1.6, y + 0.9, Math.sin(a) * 1.6], 0.08, 0.04, 3, PINE_UP);
      }
      plates(44, 0.5);
    },
  },
  spruce: {
    phen: 'conifer', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 18;
      setSway(b, H, 0.3, 2);
      if (lod === 2) {
        spike(b, 3, 0.35, PINE_LO);
        b.leafRandom = true; b.center = [0, 8, 0];
        b.cyl(0, 0, 1.2, 10, 3.8, 0, 4, 0xe0e0e0, { top: false, bottom: false, rot: 0.4 });
        b.center = [0, 13, 0];
        b.cyl(0, 0, 8, H, 2.4, 0, 4, 0xf0f0f0, { top: false, bottom: false });
        b.leafRandom = false;
        return;
      }
      if (lod === 0) { trunk(b, [0, 3.5, 0], 0.32, PINE_LO, 5, 61); bark(b, [0, 3.4, 0], [0, H - 0.6, 0], 0.21, 0.03, 4, PINE_LO); }
      else bark(b, [0, -0.3, 0], [0, H - 1, 0], 0.36, 0.04, 3, PINE_LO);
      // whorls of drooping boughs, narrowing to the top; each whorl turned against the one below
      const tiers = lod === 0 ? 11 : 6;
      for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1), y = 2.3 + Math.pow(t, 0.92) * (H - 4.4);
        const R = 4.0 * (1 - t * 0.84), n = lod === 0 ? (t < 0.6 ? 6 : 5) : 4;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + i * 1.1 + posHash(i, k, 61) * 0.4;
          boughCard(b, [0, y, 0], a, R * (0.86 + posHash(i, k, 62) * 0.24), R * (lod === 0 ? 0.5 : 0.74), R * 0.06, R * (0.3 + posHash(i, k, 63) * 0.16), 0.66 + t * 0.34, 61 + i * 13 + k, [0, y - R * 0.35, 0]);
        }
      }
      // the leader
      b.leafValue = 0.5;
      b.center = [0, H - 2.5, 0];
      for (let k = 0; k < 2; k++) {
        const x = k ? 0.5 : 0, z = k ? 0 : 0.5, y0 = H - 2.3, y1 = H + 0.3;
        b.cardQuad([-x, y0, -z], [-x, y1, -z], [x, y1, z], [x, y0, z], CARD_COOL, CARD_WARM, spire());
      }
      b.leafValue = -1;
      b.center = [0, 0, 0];
    },
  },
  apple: {
    phen: 'apple', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 5.2;
      setSway(b, H, 0.22, 1.5);
      const C: CrownSpec = { c: [0.1, 3.3, 0], rx: 2.3, ry: 1.5, rings: [[1, 0, -0.4, 0.8, 0.5], [4, 0.55, 0.05, 0.55, 0.4], [2, 0.25, 0.55, 0.55, 0.3]] };
      if (lod === 2) { spike(b, 2, 0.25, BARK); octa(b, [0.2, 3.4, 0], [2.5, 1.7, 2.5], true, 0); return; }
      if (lod === 1) {
        bark(b, [0, -0.3, 0], [0.25, 1.9, 0.1], 0.26, 0.18, 4, BARK);
        bark(b, [0.25, 1.85, 0.1], C.c, 0.18, 0.08, 3, BARK);
        cardCrown(b, C, 71, 3, 0, 'small');
        return;
      }
      trunk(b, [0.1, 1.9, -0.1], 0.22, BARK, 6, 71, 3);
      for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.3; bark(b, [0.1, 1.8, -0.1], [Math.cos(a) * 1.5, 2.8, Math.sin(a) * 1.5], 0.09, 0.05, 4, BARK, a); }
      cardCrown(b, C, 71, 10, 0, 'small');
    },
  },
  bush: {
    phen: 'hawthorn', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 2.3;
      setSway(b, H, 0.15, 1.5);
      const C: CrownSpec = { c: [0, 1.15, 0], rx: 1.3, ry: 1.0, rings: [[1, 0, -0.45, 1.0, 0.45], [4, 0.55, -0.05, 0.55, 0.35], [2, 0.3, 0.5, 0.5, 0.25]] };
      if (lod === 2) { octa(b, [0, 1.0, 0], [1.3, 1.1, 1.3], true, 0); return; }
      if (lod === 1) { cardCrown(b, C, 83, 3, 0, 'small'); return; }
      for (let i = 0; i < 3; i++) { const a = i * 2.1; bark(b, [0, -0.2, 0], [Math.cos(a) * 0.5, 1.0, Math.sin(a) * 0.5], 0.06, 0.04, 3, BARK); }
      cardCrown(b, C, 83, 8, 0, 'small');
    },
  },
  bramble: {
    phen: 'bramble', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 1.1;
      setSway(b, H, 0.12, 1.2);
      const C: CrownSpec = { c: [0, 0.55, 0], rx: 1.4, ry: 0.55, rings: [[1, 0, -0.3, 1.0, 0.6], [3, 0.6, 0, 0.5, 0.5], [1, 0.2, 0.6, 0.5, 0.4]] };
      if (lod === 2) { octa(b, [0, 0.45, 0], [1.2, 0.55, 1.1], true, 0); return; }
      if (lod === 1) { cardCrown(b, C, 89, 3, 0, 'small'); return; }
      cardCrown(b, C, 89, 8, 0, 'small');
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + 0.5;
        const p0: V3 = [Math.cos(a) * 0.4, 0.6, Math.sin(a) * 0.4], p1: V3 = [Math.cos(a) * 1.0, 1.05, Math.sin(a) * 1.0], p2: V3 = [Math.cos(a) * 1.5, 0.3, Math.sin(a) * 1.5];
        bark(b, p0, p1, 0.035, 0.03, 3, 0x6a3a3a); bark(b, p1, p2, 0.03, 0.02, 3, 0x6a3a3a);
      }
    },
  },
  reeds: {
    phen: 'reeds', doubleSided: true, soft: true,
    build: (b, lod) => {
      const H = 2.1;
      setSway(b, H, 0.3, 1.4);
      const n = lod === 0 ? 11 : lod === 1 ? 5 : 2;
      for (let i = 0; i < n; i++) {
        const a = posHash(i, 1, 7) * Math.PI * 2, d = posHash(i, 2, 7) * 0.45;
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        const h = 1.4 + posHash(i, 3, 7) * 0.8;
        const lx = (posHash(i, 4, 7) - 0.5) * 0.4, lz = (posHash(i, 5, 7) - 0.5) * 0.4;
        const w = 0.06;
        const ca = Math.cos(a + 1.2) * w, sa = Math.sin(a + 1.2) * w;
        b.leafValue = posHash(i, 6, 7);
        b.center = [x, 0, z];
        b.tri([x - ca, -0.1, z - sa], [x + ca, -0.1, z + sa], [x + lx, h, z + lz], 0xe0e0e0);
        b.leafValue = -1;
        if (lod === 0 && i % 2 === 0) {
          b.cyl(x + lx * 0.95, z + lz * 0.95, h - 0.24, h - 0.02, 0.03, 0.026, 4, 0x6a4a2e, { top: true, bottom: true });
        }
      }
      b.center = [0, 0, 0];
    },
  },
  fern: {
    phen: 'bracken', doubleSided: true, soft: true, cards: true,
    // fronds of the needle quarter, arching out of one crown and drooping to their tips (a frond is a flat, combed bough)
    build: (b, lod) => {
      setSway(b, 1.0, 0.12, 1.3);
      if (lod === 2) { octa(b, [0, 0.28, 0], [0.6, 0.32, 0.6], true, 0, 0.8); return; }
      const n = lod === 0 ? 9 : 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + posHash(i, 1, 9) * 0.6, len = 0.72 + posHash(i, 2, 9) * 0.4;
        boughCard(b, [0, 0.04, 0], a, len, len * 0.36, len * (0.5 + posHash(i, 3, 9) * 0.25), len * 0.3, 0.95, 9 + i * 5, [0, 0.1, 0]);
      }
      b.leafValue = -1;
      b.center = [0, 0, 0];
    },
  },
  grass_tuft: {
    phen: 'grass', doubleSided: true, soft: true, cards: 'grass',
    build: (b, lod) => { setSway(b, 0.5, 0.08, 1.5); grassCards(b, [4, 3, 2][lod], 0.16, 0.42, 0.42, TURF, 11); },
  },
  flowers: {
    phen: 'flowers', doubleSided: true, soft: true,
    build: (b, lod) => {
      const H = 0.5;
      setSway(b, H, 0.12, 1.2);
      const n = lod === 0 ? 7 : lod === 1 ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + 0.4, d = 0.06 + 0.4 * Math.sqrt(posHash(i, 1, 13));
        const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.26 + posHash(i, 2, 13) * 0.24;
        // the stalk is a plain green stem (aLeaf -1): as foliage the blossom season painted it white with the petals
        b.leafValue = -1;
        b.center = [x, 0, z];
        if (lod < 2) b.tri([x - 0.006, 0, z], [x + 0.006, 0, z], [x, h, z], 0x587a36);
        // the head: a shallow five-sided cup tilted to the sun (aLeaf ≥ 2 = petal channel)
        b.leafValue = 2 + posHash(3, 4, 13) * 0.99;
        b.center = [x, h, z];
        const s = 0.028 + posHash(i, 5, 13) * 0.016, tx = (posHash(i, 6, 13) - 0.5) * 0.9, tz = (posHash(i, 7, 13) - 0.5) * 0.9, sides = lod === 0 ? 5 : 3;
        const rim = (k: number): V3 => { const q = (k / sides) * Math.PI * 2 + i; const rx = Math.cos(q) * s, rz = Math.sin(q) * s; return [x + rx, h + 0.012 + rx * tx + rz * tz, z + rz]; };
        for (let k = 0; k < sides; k++) b.tri([x, h, z], rim(k + 1), rim(k), k % 2 ? 0xf2f2f2 : 0xd8d8d8);
      }
      // A few leaves at the base: plain green, like the stalks (as foliage the blossom season turned them white).
      b.leafValue = -1;
      b.center = [0, 0, 0];
      const m = lod === 0 ? 3 : 1;
      for (let i = 0; i < m; i++) {
        const a = i * 2.1 + 0.3;
        b.tri([Math.cos(a + 1.5) * 0.02, 0, Math.sin(a + 1.5) * 0.02], [Math.cos(a - 1.5) * 0.02, 0, Math.sin(a - 1.5) * 0.02], [Math.cos(a) * 0.12, 0.13, Math.sin(a) * 0.12], 0x566a38);
      }
      b.leafValue = -1;
    },
  },
  rock_small: { phen: 'none', doubleSided: false, build: rock(0.45, 0.32, 0.4, 0, 0) },
  rock_large: { phen: 'none', doubleSided: false, build: rock(1.5, 1.0, 1.25, 1, 0) },
  boulder: { phen: 'none', doubleSided: false, build: rock(2.9, 2.1, 2.5, 1, 1) },
  // a crag: a split tooth of rock standing out of the turf, taller than a man on a horse
  crag: {
    phen: 'none', doubleSided: false,
    build: (b, lod) => {
      bare(b);
      if (lod === 2) { octa(b, [0, 1.2, 0], [1.9, 3.4, 1.6], false, 0x85827a); return; }
      const d = lod === 0 ? 1 : 0;
      b.blob(0, 0.9, 0, 1.75, 3.1, 1.45, stony, 0.2, d, 41);
      b.blob(1.05, 0.2, 0.55, 1.35, 1.75, 1.15, stony, 0.24, 0, 43);
      b.blob(-0.95, 0.1, -0.5, 1.2, 1.25, 1.1, stony, 0.25, 0, 47);
      if (lod === 0) b.blob(-0.3, 2.7, 0.15, 0.95, 1.5, 0.8, stony, 0.22, 0, 53);
    },
  },
  // a shelf: beds of rock breaking the turf one behind another, knee to waist high
  slab: {
    phen: 'none', doubleSided: false,
    build: (b, lod) => {
      bare(b);
      if (lod === 2) { octa(b, [0, -0.1, 0], [3.4, 1.05, 2.3], false, 0x85827a); return; }
      const d = lod === 0 ? 1 : 0;
      b.blob(0, -0.35, 0, 3.6, 1.15, 2.4, stony, 0.16, d, 61);
      b.blob(-0.9, 0.05, 0.35, 2.2, 1.0, 1.5, stony, 0.18, 0, 67);
      if (lod === 0) { b.blob(1.7, 0.0, -0.75, 1.3, 0.85, 1.0, stony, 0.22, 0, 71); b.blob(-2.6, -0.1, -1.2, 0.9, 0.6, 0.8, stony, 0.24, 0, 73); }
    },
  },
  stump: {
    phen: 'none', doubleSided: false,
    build: (b, lod) => {
      b.swayFn = null;
      b.leafValue = -1;
      const sides = lod === 0 ? 7 : lod === 1 ? 5 : 3;
      b.cyl(0, 0, -0.3, 0.55, 0.38, 0.33, sides, { side: BARK, top: 0xc9a77a }, { top: true, bottom: false });
      if (lod === 0) {
        b.cyl(0, 0, 0.55, 0.57, 0.22, 0.2, sides, 0xa8885e, { bottom: false });
        for (let i = 0; i < 3; i++) {
          const a = i * 2.1 + 0.3;
          b.beam([Math.cos(a) * 0.25, 0.25, Math.sin(a) * 0.25], [Math.cos(a) * 0.75, -0.08, Math.sin(a) * 0.75], 0.2, 0.15, BARK);
        }
        b.blob(0.15, 0.35, 0.25, 0.18, 0.12, 0.14, 0x5f7a3a, 0.3, 0, 4);
      }
    },
  },
  log: {
    phen: 'none', doubleSided: false,
    build: (b, lod) => {
      b.swayFn = null;
      b.leafValue = -1;
      const sides = lod === 0 ? 7 : lod === 1 ? 5 : 3;
      b.tube([-2, 0.28, 0], [2, 0.26, 0.15], 0.32, 0.27, sides, { side: BARK, top: 0xb8956a, bottom: 0xb8956a }, { caps: lod < 2 });
      if (lod === 0) {
        b.tube([-0.6, 0.4, 0.15], [-1.0, 0.75, 0.6], 0.09, 0.05, 4, BARK, { caps: false });
        b.tube([0.9, 0.42, 0.05], [1.3, 0.8, -0.4], 0.08, 0.05, 4, BARK, { caps: false });
        b.blob(-0.4, 0.55, 0.05, 0.4, 0.1, 0.22, 0x5f7a3a, 0.3, 0, 8);
        b.blob(1.2, 0.5, 0.1, 0.3, 0.08, 0.2, 0x6a843e, 0.3, 0, 9);
      }
    },
  },
  deadtree: {
    phen: 'none', doubleSided: false,
    build: (b, lod) => {
      const H = 9;
      setSway(b, H, 0.12, 2);
      b.leafValue = -1;
      if (lod === 2) { spike(b, 8, 0.4, DEAD); return; }
      bark(b, [0, -0.3, 0], [0.3, 4.5, 0], 0.42, 0.32, lod === 0 ? 6 : 4, DEAD);
      bark(b, [0.3, 4.5, 0], [0.1, 7.8, 0.3], 0.32, 0.12, lod === 0 ? 5 : 3, DEAD);
      const br: [V3, V3, number][] = [
        [[0.3, 4.0, 0], [2.2, 6.2, 0.6], 0.14], [[0.25, 5.2, 0], [-1.8, 7.0, -0.4], 0.12], [[0.2, 6.3, 0.2], [1.2, 8.6, -0.8], 0.09],
        [[0.3, 3.2, 0], [-1.4, 4.6, 1.2], 0.1], [[0.15, 7.0, 0.25], [-0.8, 8.8, 0.9], 0.07],
      ];
      const nb = lod === 0 ? br.length : 2;
      for (let i = 0; i < nb; i++) bark(b, br[i][0], br[i][1], br[i][2], br[i][2] * 0.4, lod === 0 ? 4 : 3, DEAD);
      if (lod === 0) {
        bark(b, [2.2, 6.2, 0.6], [2.9, 6.6, 1.3], 0.05, 0.02, 3, DEAD);
        bark(b, [-1.8, 7.0, -0.4], [-2.4, 7.9, -0.2], 0.05, 0.02, 3, DEAD);
      }
    },
  },
};

/** The two swards of the grass atlas (core/leafAtlas.ts): short dense turf, and long grass in ear. */
const TURF: CardRect = [0.004, 0, 0.496, 1], EARED: CardRect = [0.504, 0, 0.996, 1];

/**
 * A clump of grass as cards of the grass atlas, dozens of painted blades on each: `n` cards stood round the clump at every
 * angle, their tops leaning out, `w` half wide and `h` high. Dark at the root, so a sward reads as deep.
 */
function grassCards(b: MeshBuilder, n: number, R: number, w: number, h: number, rect: CardRect, salt: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI + posHash(salt, i, 1) * 0.5, side = i % 2 ? 1 : -1;
    const ux = Math.cos(a), uz = Math.sin(a), nx = -uz * side, nz = ux * side;
    const d = R * (0.3 + 0.7 * posHash(salt, i, 2)), x = nx * d, z = nz * d;
    const W = w * (0.85 + posHash(salt, i, 3) * 0.3), H = h * (0.8 + posHash(salt, i, 4) * 0.4), lean = H * (0.12 + posHash(salt, i, 5) * 0.25);
    b.leafValue = posHash(salt, i, 6);
    b.center = [x, 0, z];
    const [u0, v0, u1, v1] = rect, flip = posHash(salt, i, 7) < 0.5;
    b.cardQuad([x - ux * W, -0.04, z - uz * W], [x + ux * W, -0.04, z + uz * W], [x + ux * W + nx * lean, H, z + uz * W + nz * lean], [x - ux * W + nx * lean, H, z - uz * W + nz * lean],
      0xc4c8c0, 0xfffaf0, flip ? [u1, v0, u0, v1] : [u0, v0, u1, v1]);
  }
  b.leafValue = -1;
  b.center = [0, 0, 0];
}

/**
 * A curved blade (the targeted visual upgrade): root, bend and tip in two segments (3 triangles), leaning further out as it
 * rises, dark at the root, its tip warm and pale (the sun-caught, drying end), so a tuft reads as soft arcs, not spikes.
 */
function curvedBlade(b: MeshBuilder, x: number, z: number, a: number, lean: number, h: number, w: number, root: number, tip: number): void {
  const dx = Math.cos(a), dz = Math.sin(a);
  const px = -dz * w, pz = dx * w;
  const r = Math.pow(root, 2.2), m = Math.pow((root * 0.4 + tip * 0.6), 2.2), t = Math.pow(tip, 2.2);
  const R = [r, r, r], M = [m, m, m * 0.97], T = [t, t * 0.93, t * 0.7];
  const mx = x + dx * lean * 0.28, my = h * 0.56, mz = z + dz * lean * 0.28;
  const ex = x + dx * lean, ez = z + dz * lean;
  b.triCols([x - px, -0.04, z - pz], [x + px, -0.04, z + pz], [mx + px * 0.6, my, mz + pz * 0.6], R, R, M);
  b.triCols([x - px, -0.04, z - pz], [mx + px * 0.6, my, mz + pz * 0.6], [mx - px * 0.6, my, mz - pz * 0.6], R, M, M);
  b.triCols([mx - px * 0.6, my, mz - pz * 0.6], [mx + px * 0.6, my, mz + pz * 0.6], [ex, h, ez], M, M, T);
}

/**
 * Ground cover (AssetLibrary.groundCover): laid thickly round the camera by render/vegetation/groundCover.ts. The turf
 * is cards of painted blades (a dozen triangles stand for a hundred blades); the rest are real triangles. Budgets: ≤ 36 triangles.
 */
export const COVER: Record<CoverKind, PlantSpec & { like: ScatterKind }> = {
  grass: {
    like: 'grass_tuft', phen: 'grass', doubleSided: true, soft: true, cards: 'grass',
    build: (b) => { setSway(b, 0.45, 0.07, 1.6); grassCards(b, 4, 0.2, 0.52, 0.36, TURF, 3); },
  },
  tallgrass: {
    like: 'grass_tuft', phen: 'grass', doubleSided: true, soft: true, cards: 'grass',
    build: (b) => { setSway(b, 0.9, 0.15, 1.4); grassCards(b, 4, 0.18, 0.46, 0.74, EARED, 7); grassCards(b, 2, 0.3, 0.5, 0.36, TURF, 9); },
  },
  clover: {
    like: 'grass_tuft', phen: 'grass', doubleSided: true, soft: true,
    // low trefoils: four leaves of three round lobes, a hand's height off the ground (24 triangles)
    build: (b) => {
      setSway(b, 0.12, 0.03, 1);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + posHash(i, 1, 51), d = 0.05 + posHash(i, 2, 51) * 0.16;
        const x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.04 + posHash(i, 3, 51) * 0.05;
        b.center = [x, 0, z];
        b.leafValue = posHash(i, 4, 51);
        for (let l = 0; l < 3; l++) {
          const la = a + l * 2.09, r = 0.045 + posHash(i, 5 + l, 51) * 0.015;
          const cx = x + Math.cos(la) * r, cz = z + Math.sin(la) * r;
          const g = Math.pow(0.66 + posHash(i, 9 + l, 51) * 0.12, 2.2), e = Math.pow(0.5, 2.2);
          const side = r * 0.62;
          const p0: V3 = [x, y, z], p1: V3 = [cx - Math.sin(la) * side, y + 0.004, cz + Math.cos(la) * side];
          const p2: V3 = [x + Math.cos(la) * r * 1.9, y + 0.01, z + Math.sin(la) * r * 1.9], p3: V3 = [cx + Math.sin(la) * side, y + 0.004, cz - Math.cos(la) * side];
          b.triCols(p0, p1, p2, [e, e, e], [g, g, g], [g, g, g]);
          b.triCols(p0, p2, p3, [e, e, e], [g, g, g], [g, g, g]);
        }
      }
    },
  },
  reeds: {
    like: 'reeds', phen: 'reeds', doubleSided: true, soft: true,
    // a shore clump: six curved reeds (18 triangles), two bulrushes standing above them
    build: (b) => {
      setSway(b, 1.6, 0.25, 1.4);
      for (let i = 0; i < 6; i++) {
        const a = posHash(i, 1, 91) * Math.PI * 2, d = posHash(i, 2, 91) * 0.22;
        const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.9 + posHash(i, 3, 91) * 0.7;
        b.center = [x, 0, z];
        b.leafValue = posHash(i, 4, 91);
        curvedBlade(b, x, z, a, h * 0.22, h, 0.035, 0.42, 0.86);
      }
      for (let i = 0; i < 2; i++) {
        const x = (i - 0.5) * 0.12, z = 0.04 * i, y = 1.25 + i * 0.2, br = Math.pow(0.36, 2.2);
        // (the stem first: without it the heads hung in the air over the water like splinters)
        const c: [number, number, number] = [br, br * 0.8, br * 0.6], st: [number, number, number] = [0.2, 0.24, 0.09], w = 0.017;
        b.triCols([x - 0.011, 0, z], [x + 0.011, 0, z], [x, y + 0.24, z], st, st, st);
        for (const [dx, dz] of [[w, 0], [0, w]]) {
          b.triCols([x - dx, y, z - dz], [x + dx, y, z + dz], [x + dx * 0.8, y + 0.15, z + dz * 0.8], c, c, c);
          b.triCols([x - dx, y, z - dz], [x + dx * 0.8, y + 0.15, z + dz * 0.8], [x - dx * 0.8, y + 0.15, z - dz * 0.8], c, c, c);
        }
      }
    },
  },
  outcrop: {
    like: 'rock_large', phen: 'none', doubleSided: false,
    // a rock outcrop breaking a steep slope: a bed of stone sunk into the hill and a lesser one against it (28 triangles)
    build: (b) => {
      bare(b);
      b.blob(0, 0, 0, 1.2, 0.66, 0.85, stony, 0.22, 0, 81);
      octa(b, [-0.95, -0.12, 0.45], [0.62, 0.4, 0.5], false, 0x827f77);
    },
  },
  moss: {
    like: 'rock_small', phen: 'none', doubleSided: false,
    // a mossy stone: a grey boulder under a cap of moss (no season tint: the moss keeps its colour)
    build: (b) => {
      b.swayFn = null;
      const r = 0.32;
      octa(b, [0, r * 0.28, 0], [r, r * 0.66, r * 0.84], false, 0x8a8a82);
      octa(b, [0.02, r * 0.52, -0.01], [r * 0.86, r * 0.36, r * 0.74], false, 0x5f7a3c);
      octa(b, [-r * 0.7, r * 0.12, r * 0.3], [r * 0.42, r * 0.3, r * 0.38], false, 0x7d7d76);
    },
  },
  flowers: {
    like: 'flowers', phen: 'flowers', doubleSided: true, soft: true,
    // the heads only: their stalks take the flowers' pale tint, so the sward round them comes from the grass kit
    build: (b) => PLANTS.flowers.build(b, 0),
  },
  fern: {
    like: 'fern', phen: 'bracken', doubleSided: true, soft: true, cards: true,
    build: (b) => PLANTS.fern.build(b, 1),
  },
  pebbles: {
    like: 'rock_small', phen: 'none', doubleSided: false,
    build: (b) => {
      b.swayFn = null;
      for (let i = 0; i < 3; i++) {
        const a = i * 2.2 + posHash(i, 1, 21), d = 0.12 + posHash(i, 2, 21) * 0.22, r = 0.06 + posHash(i, 3, 21) * 0.08;
        const g = 0.5 + posHash(i, 4, 21) * 0.14;
        const c = (Math.round(g * 255) << 16) | (Math.round(g * 250) << 8) | Math.round(g * 238);
        octa(b, [Math.cos(a) * d, r * 0.25, Math.sin(a) * d], [r, r * 0.6, r * 0.85], false, c);
      }
    },
  },
};

function shadeGrey(k: number): number {
  const g = Math.round(Math.max(0, Math.min(1, k)) * 255);
  return (g << 16) | (g << 8) | g;
}

/** Living rock: no sway, no leaf tint, the texture of a rock face. */
function bare(b: MeshBuilder): void { b.swayFn = null; b.leafValue = -2; b.flags |= F.Crag; }
/** Moss and lichen where it lies flat to the rain, clean grey on the faces, dark below. */
function stony(nx: number, ny: number, nz: number): number {
  if (ny > 0.62) return posHash(nz * 5, ny * 3, 1) < 0.5 ? 0x788052 : 0x9b9a8b;
  if (ny < -0.2) return 0x68665f;
  const k = posHash(nx * 7, nz * 7, 2);
  return k < 0.4 ? 0x918e86 : k < 0.75 ? 0x827f77 : 0x767369;
}

function rock(rx: number, ry: number, rz: number, detail0: number, extra: number): (b: MeshBuilder, lod: 0 | 1 | 2) => void {
  return (b, lod) => {
    bare(b);
    const col = (_nx: number, ny: number, nz: number) => {
      if (ny > 0.55) return posHash(nz * 5, ny * 3, 1) < 0.45 ? 0x7c8458 : 0x9a9a8a;
      if (ny < -0.2) return 0x6c6a64;
      return posHash(_nx * 7, nz * 7, 2) < 0.5 ? 0x8f8c84 : 0x84817a;
    };
    if (lod === 2) { octa(b, [0, ry * 0.25, 0], [rx, ry * 0.8, rz], false, 0x8a877f); return; }
    const d = lod === 0 ? detail0 : 0;
    b.blob(0, ry * 0.25, 0, rx, ry, rz, col, 0.22, d, 17);
    if (extra && lod === 0) b.blob(rx * 0.55, ry * 0.05, rz * 0.3, rx * 0.55, ry * 0.6, rz * 0.5, col, 0.25, 0, 31);
  };
}
