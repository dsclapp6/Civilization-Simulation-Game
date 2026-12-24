// Vegetation geometry for every ScatterKind at three LODs. Scale 1 = typical adult size.
// Foliage faces carry aLeaf ≥ 0 (per-face random; seasonal tint, leaf fall, blossom, fruit),
// petals aLeaf ≥ 2; bark/rock faces aLeaf = -1 (fixed colour). aSway grows with height.
// Budgets: trees ≤ 300 / 60 / 12 triangles at LOD 0 / 1 / 2.
// Crowns are layers of jagged fronds (lit on top, dark beneath, drooping tips) over crooked, flared trunks with roots.
import type { ScatterKind } from '../../world/types';
import type { CoverKind } from '../types';
import { F, MeshBuilder, posHash, type V3 } from '../core/builder';
import type { Phenology } from './phenology';

export interface PlantSpec {
  phen: Phenology;
  doubleSided: boolean;
  /** Thin plants: smooth shading with normals bent up (lit like the ground). */
  soft?: boolean;
  /** Its near and middle LODs' crowns are leaf-cluster cards (alpha-tested leaf atlas, core/leafAtlas.ts). */
  cards?: boolean;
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

/** Grey shade multipliers for a frond layer: its top lit, its underside dark. */
const TOP = (salt: number): number => leafShade(0.9, salt);
const UNDER = (salt: number): number => leafShade(-1, salt);

/**
 * One layer of leafy fronds, the building block of every crown: a shallow lens whose rim alternates long drooping tips
 * and short notches, so a crown's edge reads as jagged leaves rather than a smooth or crumpled blob. Its top fans out from
 * an apex `rise` above `c`, its underside from a point a little under the notches. 4 × `points` triangles. Its lighting
 * rounds about `centre` (vegetation/index.ts bends the normals away from it).
 */
function fronds(b: MeshBuilder, c: V3, R: number, rise: number, droop: number, points: number, salt: number, centre: V3, up: V3 = [0, 1, 0]): void {
  b.leafRandom = true;
  b.center = centre;
  // the layer's own frame: `up` its axis (straight up, or tilted out from the crown), U and V across it
  const [dx, dy, dz] = up;
  const ref: V3 = Math.abs(dz) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  let ux = dy * ref[2] - dz * ref[1], uy = dz * ref[0] - dx * ref[2], uz = dx * ref[1] - dy * ref[0];
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  const vx = uy * dz - uz * dy, vy = uz * dx - ux * dz, vz = ux * dy - uy * dx;
  const at = (a: number, r: number, h: number): V3 => {
    const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
    return [c[0] + ux * ca + vx * sa + dx * h, c[1] + uy * ca + vy * sa + dy * h, c[2] + uz * ca + vz * sa + dz * h];
  };
  const n = points * 2;
  const a0 = posHash(salt, 1, 5) * Math.PI * 2;
  const rim: V3[] = [];
  for (let i = 0; i < n; i++) {
    const tip = i % 2 === 0;
    const a = a0 + ((i + (posHash(salt, i, 7) - 0.5) * 0.5) / n) * Math.PI * 2;
    const r = R * (tip ? 0.95 + posHash(salt, i, 9) * 0.17 : 0.74 + posHash(salt, i, 11) * 0.1);
    rim.push(at(a, r, -droop * (tip ? 0.8 + posHash(salt, i, 13) * 0.4 : 0.35)));
  }
  const apex = at(0, 0, rise);
  const under = at(0, 0, -droop * 0.3);
  for (let i = 0; i < n; i++) {
    const p = rim[i], q = rim[(i + 1) % n];
    b.tri(apex, q, p, TOP(salt + i));
    b.tri(under, p, q, UNDER(salt + i));
  }
  b.leafRandom = false;
  b.center = [0, 0, 0];
}

/** Rings of frond layers, bottom to top: [count, distance out (of rx), height (−1..1 of ry), size (of rx), droop (of ry)]. */
type Rings = readonly (readonly [number, number, number, number, number])[];
interface CrownSpec {
  c: V3; rx: number; ry: number; rings: Rings;
  /** Dome height of each layer (of its size): 0.55 round, 0.3 flat (pines). */
  rise?: number;
  /** How far each layer turns to face out from the crown's heart: 1 a jagged ball of clusters, 0 flat tiers (willow, pine). */
  tilt?: number;
}

/** A crown of frond layers: a broad skirt under rings of clusters and a cap, each cluster lit on top and jagged at its edge. */
function crown(b: MeshBuilder, s: CrownSpec, points: number, salt: number): void {
  let k = 0;
  s.rings.forEach(([n, rad, h, size, droop], ri) => {
    const ph = posHash(salt, ri, 3) * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const j = ri * 10 + i;
      const a = ph + (i / n) * Math.PI * 2 + (posHash(salt, j, 5) - 0.5) * 0.6;
      const rr = rad * s.rx * (n > 1 ? 0.85 + posHash(salt, j, 6) * 0.3 : 1);
      const c: V3 = [s.c[0] + Math.cos(a) * rr, s.c[1] + h * s.ry + (posHash(salt, j, 8) - 0.5) * 0.3 * s.ry, s.c[2] + Math.sin(a) * rr];
      const R = size * s.rx * (0.9 + posHash(salt, j, 4) * 0.2);
      // light rounds about a point between the cluster and the crown's heart, so the crown reads as one mass of clusters
      const centre: V3 = [(c[0] + s.c[0]) / 2, (c[1] + s.c[1]) / 2 - s.ry * 0.2, (c[2] + s.c[2]) / 2];
      // face out from the crown's heart (leaning up, so tops still catch the sky)
      const t = s.tilt ?? 1;
      let ox = (c[0] - s.c[0]) / s.rx, oy = (c[1] - s.c[1]) / s.ry + 0.6, oz = (c[2] - s.c[2]) / s.rx;
      const ol = Math.hypot(ox, oy, oz) || 1;
      ox = (ox / ol) * t; oy = (oy / ol) * t + (1 - t); oz = (oz / ol) * t;
      const ul = Math.hypot(ox, oy, oz) || 1;
      fronds(b, c, R, R * (s.rise ?? 0.55), droop * s.ry, points, salt + k * 17, centre, [ox / ul, oy / ul, oz / ul]);
      k++;
    }
  });
}

/** Leaf cards' colours, multiplied into the season's tint: warm where the sun reaches the top, cool in the shade beneath. */
const CARD_WARM = 0xfff0d2, CARD_COOL = 0x9fb2bc;

/**
 * A crown of leaf-cluster cards (the targeted visual upgrade): the same clusters as `crown`, each a few crossed cards of the
 * leaf atlas facing out from the crown's heart (their normals are bent out from it too, vegetation/index.ts), so the
 * outline is rounded clumps of leaves with sky between them instead of a spiky shell. A dim core keeps the heart full.
 * `hang` (willow) stretches the cards downwards into curtains.
 */
function cardCrown(b: MeshBuilder, s: CrownSpec, salt: number, perCluster = 6, hang = 0): void {
  octa(b, s.c, [s.rx * 0.44, s.ry * 0.42, s.rx * 0.44], true, 0, 0.5);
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
        const ca = posHash(z, 1, 3) * Math.PI * 2, cd = R * 0.62 * Math.sqrt(posHash(z, 2, 3));
        const p: V3 = [c[0] + Math.cos(ca) * cd, c[1] + (posHash(z, 3, 3) - 0.45) * R * 0.6, c[2] + Math.sin(ca) * cd];
        // facing: out from the crown's heart (leaning up to the sky), turned a little at random
        let nx = (p[0] - s.c[0]) / s.rx + (posHash(z, 4, 3) - 0.5) * 0.9;
        let ny = (p[1] - s.c[1]) / s.ry + 0.45 + (posHash(z, 9, 3) - 0.5) * 0.5;
        let nz = (p[2] - s.c[2]) / s.rx + (posHash(z, 10, 3) - 0.5) * 0.9;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        // u across the card (level), v up it (v = n × u), then spun about n
        let ux = -nz, uz = nx, uy = 0;
        const ul = Math.hypot(ux, uz);
        if (ul < 1e-3) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
        const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
        const sp = (posHash(z, 5, 3) - 0.5) * 1.3, cs = Math.cos(sp), sn = Math.sin(sp);
        const half = R * (0.5 + posHash(z, 6, 3) * 0.16);
        const hv = half * (1 + hang);
        const U: V3 = [(ux * cs + vx * sn) * half, (uy * cs + vy * sn) * half, (uz * cs + vz * sn) * half];
        const Vv: V3 = [(vx * cs - ux * sn) * hv, (vy * cs - uy * sn) * hv, (vz * cs - uz * sn) * hv];
        if (hang > 0) p[1] -= hang * half * 0.8;
        b.leafRandom = false;
        b.leafValue = posHash(z, 7, 3);
        b.center = centre;
        b.card(p, U, Vv, CARD_COOL, CARD_WARM);
      }
      k++;
    }
  });
  b.leafValue = -1;
  b.center = [0, 0, 0];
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
  /** The crown at LOD 0 (nine frond layers of six points) and its two-layer stand-in at LOD 1. */
  crown: CrownSpec; rings1: Rings; salt: number;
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
      cardCrown(b, C, o.salt, 2);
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
    cardCrown(b, C, o.salt);
  };
}

/** LOD 1 of the broadleaf crowns: two broad domes, the upper one set to the side (no tiered, fir-like outline). */
const RINGS1: Rings = [[1, 0, -0.15, 0.95, 0.25], [1, 0.28, 0.45, 0.85, 0.2]];

export const PLANTS: Record<ScatterKind, PlantSpec> = {
  oak: {
    phen: 'oak', doubleSided: false, cards: true,
    build: broadleaf({
      H: 14, trunkH: 4.4, r0: 0.55, barkCol: BARK_OAK, limbs: 4, spread: 3.0, amp: 0.32, salt: 11,
      crown: { c: [0.2, 9.4, 0.1], rx: 4.6, ry: 3.4, rings: [[1, 0, -0.4, 0.72, 0.3], [4, 0.52, -0.02, 0.62, 0.3], [3, 0.34, 0.42, 0.6, 0.25], [1, 0, 0.75, 0.58, 0.2]] },
      rings1: RINGS1,
    }),
  },
  beech: {
    phen: 'beech', doubleSided: false, cards: true,
    build: broadleaf({
      H: 17, trunkH: 6.0, r0: 0.42, barkCol: BARK_GREY, limbs: 3, spread: 2.2, amp: 0.3, salt: 23,
      crown: { c: [0, 11.6, 0], rx: 4.0, ry: 5.0, rings: [[1, 0, -0.55, 0.7, 0.26], [4, 0.45, -0.1, 0.6, 0.24], [3, 0.3, 0.35, 0.58, 0.2], [1, 0, 0.72, 0.52, 0.16]] },
      rings1: RINGS1,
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
        cardCrown(b, C, 31, 2, 0.25);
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
      cardCrown(b, C, 31, 5, 0.25);
    },
  },
  ash: {
    phen: 'ash', doubleSided: false, cards: true,
    build: broadleaf({
      H: 16, trunkH: 5.5, r0: 0.45, barkCol: 0x7f786c, limbs: 4, spread: 3.2, amp: 0.38, salt: 37,
      crown: { c: [0, 11.2, 0], rx: 3.8, ry: 3.2, rings: [[1, 0, -0.45, 0.7, 0.4], [4, 0.62, -0.05, 0.55, 0.4], [3, 0.42, 0.45, 0.55, 0.35], [1, 0, 0.8, 0.5, 0.3]] },
      rings1: RINGS1,
    }),
  },
  willow: {
    phen: 'willow', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 7.5;
      setSway(b, H, 0.5, 1.4);
      // weeping: long tips hanging far below each layer
      const C: CrownSpec = { c: [0.1, 5.0, 0], rx: 2.8, ry: 2.4, tilt: 0.25, rings: [[1, 0, 0.1, 1.0, 1.1], [4, 0.55, -0.1, 0.55, 1.0], [3, 0.35, 0.45, 0.5, 0.8], [1, 0, 0.85, 0.45, 0.5]] };
      if (lod === 2) { spike(b, 3, 0.6, BARK); octa(b, [0, 4.6, 0], [2.6, 2.8, 2.6], true, 0); return; }
      if (lod === 1) {
        bark(b, [0, -0.3, 0], [0.1, 2.4, 0], 0.62, 0.5, 4, BARK);
        bark(b, [0.1, 2.35, 0], C.c, 0.5, 0.2, 3, BARK);
        cardCrown(b, C, 43, 2, 0.9);
        return;
      }
      trunk(b, [0.1, 2.6, 0], 0.55, BARK, 6, 43);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        bark(b, [0.1, 2.6, 0], [0.1 + Math.cos(a) * 1.1, 4.6, Math.sin(a) * 1.1], 0.07, 0.04, 3, 0x6a6a3a);
      }
      cardCrown(b, C, 43, 5, 0.9);
    },
  },
  pine: {
    phen: 'conifer', doubleSided: false,
    build: (b, lod) => {
      const H = 17;
      setSway(b, H, 0.35, 2);
      // a Scots pine: a long bare trunk, orange above, under flat, layered clusters of needles
      const C: CrownSpec = { c: [0.4, 13.8, 0], rx: 3.0, ry: 2.0, rise: 0.3, tilt: 0.3, rings: [[1, 0, -0.4, 0.75, 0.25], [4, 0.6, -0.1, 0.5, 0.25], [3, 0.4, 0.4, 0.45, 0.2], [1, 0, 0.8, 0.4, 0.15]] };
      if (lod === 2) { spike(b, 13, 0.4, PINE_UP); octa(b, [0.3, 14, 0], [2.8, 1.8, 2.8], true, 0); return; }
      if (lod === 1) {
        bark(b, [0, -0.3, 0], [0.3, 14, 0], 0.38, 0.18, 4, PINE_UP);
        crown(b, { ...C, rings: [[1, 0, -0.25, 0.85, 0.25], [1, 0.25, 0.5, 0.6, 0.2]] }, 6, 53);
        return;
      }
      trunk(b, [0.35, 15.2, 0.1], 0.4, PINE_LO, 4, 53, 3, PINE_UP);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.2 + 0.4, y = 8.5 + i * 1.6;
        bark(b, [0.2, y, 0], [0.2 + Math.cos(a) * 1.6, y + 0.9, Math.sin(a) * 1.6], 0.08, 0.04, 3, PINE_UP);
      }
      crown(b, C, 6, 53);
    },
  },
  spruce: {
    phen: 'conifer', doubleSided: false,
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
      if (lod === 0) trunk(b, [0, 3.5, 0], 0.32, PINE_LO, 4, 61);
      else bark(b, [0, -0.3, 0], [0, 3.5, 0], 0.36, 0.3, 4, PINE_LO);
      // tiers of drooping, jagged skirts, narrowing to the top
      const tiers = lod === 0 ? 8 : 3, points = lod === 0 ? 7 : 4;
      for (let i = 0; i < tiers; i++) {
        const t = i / tiers;
        const y0 = 1.8 + t * (H - 4.6);
        const tierH = (lod === 0 ? 3.4 : 6.2) * (1 - t * 0.3);
        const R = 3.9 * (1 - t * 0.8);
        const d = 0.6 + R * 0.25;
        fronds(b, [0, y0 + d, 0], R, Math.min(H, y0 + tierH) - (y0 + d), d, points, 61 + i * 13, [0, y0 + tierH * 0.4, 0]);
      }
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
        cardCrown(b, C, 71, 2);
        return;
      }
      trunk(b, [0.1, 1.9, -0.1], 0.22, BARK, 6, 71, 3);
      for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.3; bark(b, [0.1, 1.8, -0.1], [Math.cos(a) * 1.5, 2.8, Math.sin(a) * 1.5], 0.09, 0.05, 4, BARK, a); }
      cardCrown(b, C, 71, 5);
    },
  },
  bush: {
    phen: 'hawthorn', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 2.3;
      setSway(b, H, 0.15, 1.5);
      const C: CrownSpec = { c: [0, 1.15, 0], rx: 1.3, ry: 1.0, rings: [[1, 0, -0.45, 1.0, 0.45], [4, 0.55, -0.05, 0.55, 0.35], [2, 0.3, 0.5, 0.5, 0.25]] };
      if (lod === 2) { octa(b, [0, 1.0, 0], [1.3, 1.1, 1.3], true, 0); return; }
      if (lod === 1) { cardCrown(b, C, 83, 2); return; }
      for (let i = 0; i < 3; i++) { const a = i * 2.1; bark(b, [0, -0.2, 0], [Math.cos(a) * 0.5, 1.0, Math.sin(a) * 0.5], 0.06, 0.04, 3, BARK); }
      cardCrown(b, C, 83, 5);
    },
  },
  bramble: {
    phen: 'bramble', doubleSided: false, cards: true,
    build: (b, lod) => {
      const H = 1.1;
      setSway(b, H, 0.12, 1.2);
      const C: CrownSpec = { c: [0, 0.55, 0], rx: 1.4, ry: 0.55, rings: [[1, 0, -0.3, 1.0, 0.6], [3, 0.6, 0, 0.5, 0.5], [1, 0.2, 0.6, 0.5, 0.4]] };
      if (lod === 2) { octa(b, [0, 0.45, 0], [1.2, 0.55, 1.1], true, 0); return; }
      if (lod === 1) { cardCrown(b, C, 89, 2); return; }
      cardCrown(b, C, 89, 5);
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
          b.cyl(x + lx * 0.95, z + lz * 0.95, h - 0.32, h + 0.05, 0.05, 0.012, 3, 0x6a4a2e, { top: false, bottom: false });
        }
      }
      b.center = [0, 0, 0];
    },
  },
  fern: {
    phen: 'bracken', doubleSided: true, soft: true,
    build: (b, lod) => {
      const H = 1.0;
      setSway(b, H, 0.14, 1.2);
      const n = lod === 0 ? 7 : lod === 1 ? 4 : 2;
      const segs = lod === 0 ? 3 : lod === 1 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + posHash(i, 1, 9) * 0.6;
        const len = 0.85 + posHash(i, 2, 9) * 0.35;
        const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
        b.leafValue = posHash(i, 3, 9);
        b.center = [dx * 0.3, 0.4, dz * 0.3];
        let prev: V3 = [0, 0.05, 0];
        for (let s = 1; s <= segs; s++) {
          const t = s / segs;
          const r = len * t;
          const y = 0.05 + Math.sin(t * Math.PI * 0.85) * 0.75 * len;
          const cur: V3 = [dx * r, y, dz * r];
          const w = 0.22 * Math.sin(Math.PI * Math.min(0.95, t * 0.9 + 0.1));
          const wp = 0.22 * Math.sin(Math.PI * Math.min(0.95, (t - 1 / segs) * 0.9 + 0.1));
          b.quad([prev[0] - px * wp, prev[1], prev[2] - pz * wp], [prev[0] + px * wp, prev[1], prev[2] + pz * wp], [cur[0] + px * w, cur[1], cur[2] + pz * w], [cur[0] - px * w, cur[1], cur[2] - pz * w], 0xe4e4e4);
          prev = cur;
        }
      }
      b.leafValue = -1;
      b.center = [0, 0, 0];
    },
  },
  grass_tuft: {
    phen: 'grass', doubleSided: true, soft: true,
    build: (b, lod) => {
      const H = 0.5;
      setSway(b, H, 0.12, 1.3);
      const n = lod === 0 ? 8 : lod === 1 ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + posHash(i, 1, 11) * 0.7;
        const lean = 0.05 + posHash(i, 2, 11) * 0.12;
        const h = 0.22 + posHash(i, 3, 11) * 0.22;
        const w = 0.07;
        const x = Math.cos(a) * 0.05, z = Math.sin(a) * 0.05;
        b.leafValue = posHash(i, 4, 11);
        b.center = [0, 0, 0];
        b.tri([x - Math.sin(a) * w, -0.05, z + Math.cos(a) * w], [x + Math.sin(a) * w, -0.05, z - Math.cos(a) * w], [x + Math.cos(a) * lean, h, z + Math.sin(a) * lean], shadeGrey(0.85 + posHash(i, 5, 11) * 0.15));
      }
      b.leafValue = -1;
    },
  },
  flowers: {
    phen: 'flowers', doubleSided: true, soft: true,
    build: (b, lod) => {
      const H = 0.5;
      setSway(b, H, 0.12, 1.2);
      const n = lod === 0 ? 4 : lod === 1 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.4;
        const d = n === 1 ? 0 : 0.12 + posHash(i, 1, 13) * 0.1;
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        const h = 0.3 + posHash(i, 2, 13) * 0.18;
        // the stalk is a plain green stem (aLeaf -1): as foliage the blossom season painted it white with the petals
        b.leafValue = -1;
        b.center = [x, 0, z];
        if (lod < 2) b.tri([x - 0.015, 0, z], [x + 0.015, 0, z], [x, h, z], 0x587a36);
        // Petals: crossed squares around the head (aLeaf ≥ 2 = petal channel).
        b.leafValue = 2 + posHash(i, 4, 13) * 0.99;
        b.center = [x, h, z];
        const s = 0.075;
        const petals = lod === 0 ? 5 : 3;
        for (let k = 0; k < petals; k++) {
          const a0 = (k / petals) * Math.PI * 2 + i;
          const a1 = a0 + (Math.PI * 2) / petals * 0.5;
          const a2 = a0 + (Math.PI * 2) / petals;
          b.tri([x, h + 0.012, z], [x + Math.cos(a1) * s * 0.35, h, z + Math.sin(a1) * s * 0.35], [x + Math.cos(a0) * s, h + 0.02, z + Math.sin(a0) * s], 0xf2f2f2);
          void a2;
        }
      }
      // A few leaves at the base: plain green, like the stalks (as foliage the blossom season turned them white).
      b.leafValue = -1;
      b.center = [0, 0, 0];
      const m = lod === 0 ? 3 : 1;
      for (let i = 0; i < m; i++) {
        const a = i * 2.1 + 0.3;
        b.tri([Math.cos(a + 1.5) * 0.04, 0, Math.sin(a + 1.5) * 0.04], [Math.cos(a - 1.5) * 0.04, 0, Math.sin(a - 1.5) * 0.04], [Math.cos(a) * 0.18, 0.22, Math.sin(a) * 0.18], 0x5f8a3a);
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

/**
 * One blade: a thin, sharp triangle from a dark root to a pale tip (the root shade is what makes a sward read as
 * depth). Linear vertex colours, as MeshBuilder.triCols wants.
 */
function blade(b: MeshBuilder, x: number, z: number, a: number, lean: number, h: number, w: number, root: number, tip: number): void {
  const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
  const r = Math.pow(root, 2.2), t = Math.pow(tip, 2.2);
  b.triCols([x - px, -0.04, z - pz], [x + px, -0.04, z + pz], [x + Math.cos(a) * lean, h, z + Math.sin(a) * lean], [r, r, r], [r, r, r], [t, t, t]);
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

/** `n` tufts over a disc of radius `R`: each three curved blades fanned out of one root, heights h0..h1. */
function tufts(b: MeshBuilder, n: number, R: number, h0: number, h1: number, w: number, salt: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + posHash(salt, i, 1) * 1.4;
    const d = R * Math.sqrt(posHash(salt, i, 2));
    const x = Math.cos(a * 1.7 + 0.5) * d, z = Math.sin(a * 1.7 + 0.5) * d;
    const h = h0 + posHash(salt, i, 3) * (h1 - h0);
    b.center = [x, 0, z];
    for (let k = 0; k < 3; k++) {
      const q = i * 3 + k;
      const ba = a + k * 2.09 + (posHash(salt, q, 8) - 0.5) * 0.8;
      const bh = h * (0.72 + posHash(salt, q, 9) * 0.4);
      b.leafValue = posHash(salt, q, 4);
      curvedBlade(b, x, z, ba, bh * (0.32 + posHash(salt, q, 5) * 0.3), bh, w, 0.4 + posHash(salt, q, 6) * 0.12, 0.92 + posHash(salt, q, 7) * 0.1);
    }
  }
}

/** A sward patch: `n` blades fanned over a disc of radius `R`, heights h0..h1. */
function sward(b: MeshBuilder, n: number, R: number, h0: number, h1: number, w: number, salt: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + posHash(salt, i, 1) * 1.4;
    const d = R * Math.sqrt(posHash(salt, i, 2));
    const x = Math.cos(a * 1.7 + 0.5) * d, z = Math.sin(a * 1.7 + 0.5) * d;
    const h = h0 + posHash(salt, i, 3) * (h1 - h0);
    b.leafValue = posHash(salt, i, 4);
    b.center = [x, 0, z];
    blade(b, x, z, a, h * (0.2 + posHash(salt, i, 5) * 0.35), h, w, 0.42 + posHash(salt, i, 6) * 0.12, 0.92 + posHash(salt, i, 7) * 0.12);
  }
}

/**
 * Ground cover (AssetLibrary.groundCover): laid thickly round the camera by render/vegetation/groundCover.ts. Blades are
 * real triangles, not alpha cards, so they stay crisp, cast no fuzzy fringe and need no alpha test. Budgets: ≤ 24 triangles.
 */
export const COVER: Record<CoverKind, PlantSpec & { like: ScatterKind }> = {
  // the targeted visual upgrade: bent three-blade tufts, not straight spikes (27 and 36 triangles)
  grass: {
    like: 'grass_tuft', phen: 'grass', doubleSided: true, soft: true,
    build: (b) => { setSway(b, 0.45, 0.1, 1.4); tufts(b, 3, 0.3, 0.2, 0.42, 0.045, 3); },
  },
  tallgrass: {
    like: 'grass_tuft', phen: 'grass', doubleSided: true, soft: true,
    build: (b) => { setSway(b, 0.9, 0.18, 1.3); tufts(b, 3, 0.22, 0.48, 0.9, 0.05, 7); tufts(b, 1, 0.3, 0.16, 0.3, 0.05, 9); },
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
    // a shore clump: seven curved reeds (21 triangles), two bulrush heads standing above them
    build: (b) => {
      setSway(b, 1.6, 0.25, 1.4);
      for (let i = 0; i < 7; i++) {
        const a = posHash(i, 1, 91) * Math.PI * 2, d = posHash(i, 2, 91) * 0.22;
        const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.9 + posHash(i, 3, 91) * 0.7;
        b.center = [x, 0, z];
        b.leafValue = posHash(i, 4, 91);
        curvedBlade(b, x, z, a, h * 0.22, h, 0.035, 0.42, 0.86);
      }
      for (let i = 0; i < 2; i++) {
        const x = (i - 0.5) * 0.12, z = 0.04 * i, y = 1.25 + i * 0.2, br = Math.pow(0.36, 2.2);
        b.triCols([x - 0.025, y, z], [x + 0.025, y, z], [x, y + 0.2, z], [br, br * 0.8, br * 0.6], [br, br * 0.8, br * 0.6], [br, br * 0.8, br * 0.6]);
        b.triCols([x, y, z - 0.025], [x, y, z + 0.025], [x, y + 0.2, z], [br, br * 0.8, br * 0.6], [br, br * 0.8, br * 0.6], [br, br * 0.8, br * 0.6]);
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
    like: 'fern', phen: 'bracken', doubleSided: true, soft: true,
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
