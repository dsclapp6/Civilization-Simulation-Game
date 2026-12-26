// The foliage atlases, painted in code (no image file, no canvas, so they build headless too).
//
// Leaf atlas: 1024 × 1024 in four quarters, each a spray of separate leaves on their twigs, back leaves dark and front
// leaves light, every leaf with its own tone, midrib, veins and a lit and a shaded half: broad lobed leaves (oak, beech),
// small round ones (birch, thorn, bramble, apple), long thin ones (willow, ash) and needles (pine, spruce). In greys: the
// season's tint gives the colour. A few texels in the corner are opaque white, for every face that is not a leaf card
// (bark, branches), so a whole tree draws with one material.
//
// Grass atlas: 512 × 256, two swards side by side: short dense turf, and long grass with seed heads.
//
// Both carry their own mip levels: a plain average of an alpha cut-out thins out with distance until far trees are bare
// twigs, so each level's alpha is scaled to keep as much of the card covered as the full picture (Castaño's method).
import * as THREE from 'three';
import { LEAF_TILES } from './builder';

export const LEAF_ATLAS_SIZE = 1024;
const TILE = LEAF_ATLAS_SIZE / 2;
/** The opaque white corner (px). */
const WHITE = 8;
/** What the materials cut at (materials.ts LEAF_ALPHA_TEST). */
const CUT = 0.45;

type Rnd = () => number;
function rng(seed: number): Rnd {
  let s = seed | 0;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000003) / 1000003; };
}

interface Canvas { px: Uint8Array; w: number; x0: number; y0: number; x1: number; y1: number }

function dab(c: Canvas, x: number, y: number, g: number, a: number): void {
  if (x < c.x0 || y < c.y0 || x >= c.x1 || y >= c.y1) return;
  const o = (y * c.w + x) * 4;
  const v = Math.max(0, Math.min(255, Math.round(g * 255)));
  if (a >= 250 || a >= c.px[o + 3]) { c.px[o] = c.px[o + 1] = c.px[o + 2] = v; c.px[o + 3] = Math.max(c.px[o + 3], a); }
}

/** A tapering stroke (twig, needle, blade): from (x, y) at angle `a`, `len` long, bending by `bend` radians. */
function stroke(c: Canvas, x: number, y: number, a: number, len: number, r0: number, r1: number, bend: number, g0: number, g1: number): [number, number, number] {
  const n = Math.max(2, Math.ceil(len));
  for (let i = 0; i <= n; i++) {
    const t = i / n, r = r0 + (r1 - r0) * t, g = g0 + (g1 - g0) * t;
    const R = Math.ceil(r + 0.5);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const px = Math.floor(x) + dx, py = Math.floor(y) + dy;
      const d = Math.hypot(px + 0.5 - x, py + 0.5 - y);
      if (d <= r + 0.5) dab(c, px, py, g * (dx + dy > 0 ? 1.05 : 0.94), d <= r ? 255 : Math.round(255 * (r + 0.5 - d) / 0.5));
    }
    x += Math.cos(a) * (len / n); y += Math.sin(a) * (len / n);
    a += bend / n;
  }
  return [x, y, a];
}

/** One leaf: its stalk end at (x, y), pointing along `a`; `l` long and `w` wide (half), `lobes` round lobes a side (oak). */
function leaf(c: Canvas, x: number, y: number, a: number, l: number, w: number, tone: number, lobes: number): void {
  const ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(Math.hypot(l * 0.5, w) + 1);
  const mx = x + ca * l * 0.5, my = y + sa * l * 0.5;
  for (let py = Math.floor(my - R); py <= my + R; py++) {
    for (let px = Math.floor(mx - R); px <= mx + R; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y;
      const u = (dx * ca + dy * sa) / l;
      if (u < 0 || u > 1) continue;
      const v = (-dx * sa + dy * ca) / w;
      let half = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.75);
      if (lobes) half *= 0.72 + 0.28 * Math.abs(Math.sin(u * Math.PI * lobes));
      const av = Math.abs(v);
      if (av > half) continue;
      const edge = Math.min(1, (half - av) * w);
      // a fold down the midrib: one half catches the light; veins slant off the rib; the rim is a shade darker
      let g = tone * (v > 0 ? 1.12 : 0.9);
      if (av * w < 0.75) g *= 1.18;
      else if (Math.abs(((u * 6 + av * 1.6) % 1) - 0.5) < 0.09 && w > 5) g *= 0.9;
      if (half - av < 0.16) g *= 0.8;
      g *= 0.88 + 0.2 * u;
      dab(c, px, py, g, Math.round(130 + 125 * edge));
    }
  }
}

interface SprayStyle { seed: number; twigs: number; leaves: number; l: number; w: number; lobes: number }

/** A spray of leaves filling a rounded, ragged patch of the tile: three depths, the back one dark. */
function spray(c: Canvas, s: SprayStyle): void {
  const r = rng(s.seed), cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2, half = (c.x1 - c.x0) / 2;
  for (let depth = 0; depth < 3; depth++) {
    const tone0 = [0.5, 0.74, 0.96][depth];
    const reach = half * [0.93, 0.95, 0.9][depth];
    const twigs = Math.round(s.twigs * [1, 1, 0.85][depth]);
    for (let t = 0; t < twigs; t++) {
      // twigs start anywhere in the patch and grow outwards, with leaves in pairs along them
      const a0 = (t / twigs) * Math.PI * 2 + r() * 0.8, d0 = Math.sqrt(r()) * reach * 0.66;
      let x = cx + Math.cos(a0) * d0, y = cy + Math.sin(a0) * d0;
      // (those near the heart grow any way they like, or the middle of the spray stays an empty ring)
      let a = a0 + (r() - 0.5) * (d0 < reach * 0.36 ? 6 : 1.3);
      const len = Math.min(reach - d0, half * (0.34 + r() * 0.3));
      const pairs = s.leaves, step = len / pairs, bend = (r() - 0.5) * 0.8;
      if (depth > 0) stroke(c, x, y, a, len * 0.92, 1.6, 0.7, bend, 0.34 * tone0 + 0.1, 0.4 * tone0 + 0.12);
      for (let k = 0; k < pairs; k++) {
        x += Math.cos(a) * step; y += Math.sin(a) * step; a += bend / pairs;
        if (Math.hypot(x - cx, y - cy) > reach - s.l * 0.7) break;
        for (const side of [-1, 1]) {
          const size = 0.72 + r() * 0.5;
          const la = a + side * (0.55 + r() * 0.6);
          leaf(c, x, y, la, s.l * size, s.w * size * (0.75 + r() * 0.35), tone0 * (0.8 + r() * 0.36) * (0.9 + 0.16 * (y - c.y0) / (half * 2)), s.lobes);
        }
      }
      if (Math.hypot(x - cx, y - cy) < reach - s.l) leaf(c, x, y, a, s.l, s.w * 0.9, tone0 * (0.95 + r() * 0.2), s.lobes);
    }
  }
}

/** A needled bough lying along u (its root at the left edge), side shoots drooping from it: conifers. */
function bough(c: Canvas, seed: number): void {
  const r = rng(seed), w = c.x1 - c.x0, h = c.y1 - c.y0, my = c.y0 + h * 0.5;
  const shoot = (x: number, y: number, a: number, len: number, tone: number, nl: number): void => {
    const n = Math.max(4, Math.round(len / 2.6));
    let q = a;
    const bend = (r() - 0.5) * 0.35;
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = nl * (1 - 0.45 * t);
      for (const side of [-1, 1]) {
        const na = q + side * (0.75 + r() * 0.35);
        stroke(c, x, y, na, k * (0.8 + r() * 0.4), 1.25, 0.5, side * -0.25, tone * 0.66, tone * (0.95 + r() * 0.3));
      }
      x += Math.cos(q) * (len / n); y += Math.sin(q) * (len / n); q += bend / n;
    }
    stroke(c, x, y, q, nl * 0.8, 1.2, 0.5, 0, tone * 0.8, tone * 1.15);
  };
  for (let depth = 0; depth < 3; depth++) {
    const tone = [0.52, 0.74, 0.98][depth], n = 13;
    for (let i = 0; i < n; i++) {
      const t = (i + r() * 0.7) / n;
      // widest a third of the way along, narrowing to the tip
      const spread = h * 0.47 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.82)), 0.8);
      for (const side of [-1, 1]) shoot(c.x0 + 6 + t * w * 0.82, my, side * (0.75 + r() * 0.4), Math.max(10, spread * (0.85 + r() * 0.35)) * 0.95, tone * (0.85 + r() * 0.3), 15);
    }
    shoot(c.x0 + 4, my, 0, w * 0.88, tone, 16);
  }
  stroke(c, c.x0, my, 0, w * 0.8, 3, 1, 0, 0.3, 0.42);
}

/** Paint the leaf atlas (RGBA, row 0 at v = 0). Exposed for tests. */
export function paintLeafAtlas(): Uint8Array {
  const N = LEAF_ATLAS_SIZE, px = new Uint8Array(N * N * 4);
  const tile = (i: number): Canvas => {
    const x = (i % 2) * TILE, y = Math.floor(i / 2) * TILE;
    return { px, w: N, x0: x + 2, y0: y + 2, x1: x + TILE - 2, y1: y + TILE - 2 };
  };
  spray(tile(LEAF_TILES.broad), { seed: 0x2545f491, twigs: 30, leaves: 6, l: 40, w: 13.5, lobes: 3 });
  spray(tile(LEAF_TILES.small), { seed: 0x1b873593, twigs: 44, leaves: 7, l: 25, w: 9.5, lobes: 0 });
  spray(tile(LEAF_TILES.long), { seed: 0x6c078965, twigs: 40, leaves: 8, l: 38, w: 6.2, lobes: 0 });
  bough(tile(LEAF_TILES.needle), 0x5bd1e995);
  for (let y = 0; y < WHITE; y++) for (let x = 0; x < WHITE; x++) px.fill(255, (y * N + x) * 4, (y * N + x) * 4 + 4);
  return px;
}

export const GRASS_ATLAS = { w: 512, h: 256 } as const;

/** Paint the grass atlas: hundreds of separate blades, back ones dark, roots dark and tips pale; long grass bears ears. */
export function paintGrassAtlas(): Uint8Array {
  const { w: W, h: H } = GRASS_ATLAS, px = new Uint8Array(W * H * 4);
  const half = W / 2;
  for (let t = 0; t < 2; t++) {
    const c: Canvas = { px, w: W, x0: t * half + 1, y0: 0, x1: (t + 1) * half - 1, y1: H };
    const r = rng(t ? 0x38b34ae5 : 0x71ee1a2b);
    const rows = 3, per = t ? 26 : 40;
    for (let d = 0; d < rows; d++) {
      for (let i = 0; i < per; i++) {
        // blades crowd the middle of the card and thin towards its ends, so no card shows a square edge
        const e = (r() + r()) / 2, x = c.x0 + 14 + e * (half - 30);
        const mid = 1 - Math.pow(Math.abs(e - 0.5) * 2, 2) * 0.45;
        const len = H * (t ? 0.55 + r() * 0.36 : 0.42 + r() * 0.44) * mid * (1 - d * 0.08);
        const lean = (r() - 0.5) * 0.55 + (e - 0.5) * 0.7, bend = lean * -1.1 + (r() - 0.5) * 0.7;
        const tone = [0.68, 0.84, 1.0][d] * (0.84 + r() * 0.24);
        const [ex, ey, ea] = stroke(c, x, -2, Math.PI / 2 - lean, len, t ? 2.3 : 3.0, 0.5, bend, tone * 0.5, tone * 1.06);
        if (t && d === 2 && i % 4 === 0) {
          let sx = ex, sy = ey;
          for (let k = 0; k < 9; k++) {
            leaf(c, sx, sy, ea + (k % 2 ? 0.5 : -0.5), 9, 2.6, 1.0, 0);
            sx += Math.cos(ea) * 3; sy += Math.sin(ea) * 3;
          }
        }
      }
    }
  }
  return px;
}

/** Give the empty texels the mean tone of the painted ones, so filtering never draws a pale or black rim round a leaf. */
function fillEmpty(px: Uint8Array): void {
  let sum = 0, n = 0;
  for (let o = 0; o < px.length; o += 4) if (px[o + 3] > 200) { sum += px[o]; n++; }
  const m = n ? Math.round((sum / n) * 0.92) : 128;
  for (let o = 0; o < px.length; o += 4) if (px[o + 3] === 0) px[o] = px[o + 1] = px[o + 2] = m;
}

export interface MipLevel { data: Uint8Array; width: number; height: number }

/** Every mip level; the alpha of each `cols` × `rows` tile is scaled so that the cut keeps the tile's coverage. */
export function coverageMips(px: Uint8Array, w: number, h: number, cols: number, rows: number): MipLevel[] {
  const out: MipLevel[] = [{ data: px, width: w, height: h }];
  const want: number[] = [];
  const cover = (d: Uint8Array, lw: number, tx: number, ty: number, tw: number, th: number, k: number): number => {
    let n = 0;
    for (let y = ty * th; y < (ty + 1) * th; y++) for (let x = tx * tw; x < (tx + 1) * tw; x++) if (d[(y * lw + x) * 4 + 3] * k >= CUT * 255) n++;
    return n / (tw * th);
  };
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) want.push(cover(px, w, tx, ty, w / cols, h / rows, 1));
  let src = px, sw = w, sh = h;
  while (sw > 1 || sh > 1) {
    const dw = Math.max(1, sw >> 1), dh = Math.max(1, sh >> 1), d = new Uint8Array(dw * dh * 4);
    const ix = sw > 1 ? 1 : 0, iy = sh > 1 ? 1 : 0;
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        const a = ((y << iy) * sw + (x << ix)) * 4, b = a + ix * 4, c = a + iy * sw * 4, e = c + ix * 4;
        const wa = src[a + 3] + 1, wb = src[b + 3] + 1, wc = src[c + 3] + 1, we = src[e + 3] + 1, ws = wa + wb + wc + we;
        const o = (y * dw + x) * 4;
        // (the colour of a texel counts by how much of it is leaf)
        const g = (src[a] * wa + src[b] * wb + src[c] * wc + src[e] * we) / ws;
        d[o] = d[o + 1] = d[o + 2] = Math.round(g);
        d[o + 3] = Math.round((ws - 4) / 4);
      }
    }
    const lvl = new Uint8Array(d);
    if (dw >= cols * 2 && dh >= rows * 2) {
      const tw = dw / cols, th = dh / rows;
      for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
        let lo = 0.4, hi = 5;
        for (let q = 0; q < 9; q++) { const k = (lo + hi) / 2; if (cover(d, dw, tx, ty, tw, th, k) < want[ty * cols + tx]) lo = k; else hi = k; }
        const k = (lo + hi) / 2;
        for (let y = ty * th; y < (ty + 1) * th; y++) for (let x = tx * tw; x < (tx + 1) * tw; x++) { const o = (y * dw + x) * 4 + 3; lvl[o] = Math.min(255, Math.round(d[o] * k)); }
      }
    }
    out.push({ data: lvl, width: dw, height: dh });
    src = d; sw = dw; sh = dh;
  }
  return out;
}

function make(px: Uint8Array, w: number, h: number, name: string, aniso: number): THREE.DataTexture {
  fillEmpty(px);
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = false;
  t.mipmaps = coverageMips(px, w, h, 2, w === h ? 2 : 1) as unknown as typeof t.mipmaps;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  t.name = name;
  return t;
}

let atlas: THREE.DataTexture | null = null;
/** The shared leaf atlas (made once). */
export function leafAtlas(): THREE.DataTexture {
  return atlas ??= make(paintLeafAtlas(), LEAF_ATLAS_SIZE, LEAF_ATLAS_SIZE, 'leaf-atlas', 2);
}

let grass: THREE.DataTexture | null = null;
/** The shared grass atlas (made once). */
export function grassAtlas(): THREE.DataTexture {
  return grass ??= make(paintGrassAtlas(), GRASS_ATLAS.w, GRASS_ATLAS.h, 'grass-atlas', 1);
}
