// Pixel surface detail (the "pixel textures" look, Settings → Pixel textures): the same 24 surface layers as the photo set
// (surfaceTextures.ts SURF) painted procedurally as 32 × 32 tiles of hard-edged pixels: grass blades, cobbles, brick courses,
// thatch, slates, weave. A seeded generator (Mulberry32) paints them, so they are identical on every run and every machine.
// Each tile wraps seamlessly, carries a height field whose facets become its relief (normal) map, and is drawn with
// nearest-neighbour magnification so the pixels stay crisp up close. Every tile ends on a ramp of four or five flat tones
// per material, darkest in the joints, cracks and shadowed overlaps, as a pixel artist would paint it (Tile.posterize). Like the photos they only modulate the authored colour
// (brightness, a little hue), so palettes, seasons, snow and the builder's tints still rule.
//
// Pure (no three.js, no DOM): returns the bytes; surfaceTextures.ts turns them into the shared texture arrays.

export const PIXEL_TILE = 32;

/** Layer keys in the order of surfaceTextures.ts SURF (a test checks the two agree). */
export const PIXEL_KEYS = [
  'grass', 'forest', 'soil', 'sand', 'field', 'rock', 'snow', 'cobble', 'mud', 'furrows',
  'thatch', 'plaster', 'timber', 'planks', 'stone', 'brick', 'slate', 'tiles',
  'linen', 'wool', 'leather', 'bark', 'metal', 'ashlar',
] as const;
export type PixelKey = typeof PIXEL_KEYS[number];

export interface PixelLayerInfo {
  key: PixelKey;
  /** Size of one tile in the world (m): 32 px over this. */
  metres: number;
  /** Mean linear colour of the tile. */
  mean: [number, number, number];
  /** Brightness spread of the tile (std / mean of linear luminance). */
  contrast: number;
  /** How much of the tile's brightness pattern is applied. */
  albedo: number;
  /** Relief (normal) strength. */
  relief: number;
  /** How much of the tile's own hue comes through (0 = brightness only). */
  hue: number;
}

export interface PixelSurfaceSet {
  size: number;
  /** RGBA, sRGB, `size × size` per layer, layers in PIXEL_KEYS order. */
  alb: Uint8Array;
  /** RG tangent-space normal (0..255 = −1..1), same layout, 2 bytes per texel. */
  nor: Uint8Array;
  layers: PixelLayerInfo[];
}

/** Mulberry32: a small, fast, seeded generator; the same seed gives the same sequence everywhere. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const S = PIXEL_TILE;
const wrap = (v: number): number => ((v % S) + S) % S;
const idx = (x: number, y: number): number => wrap(y) * S + wrap(x);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** One tile being painted: brightness (≈1 on average), a colour tint per texel and a height (0..1). */
class Tile {
  readonly v = new Float32Array(S * S).fill(1);
  readonly h = new Float32Array(S * S).fill(0.5);
  readonly tr = new Float32Array(S * S).fill(1);
  readonly tg = new Float32Array(S * S).fill(1);
  readonly tb = new Float32Array(S * S).fill(1);
  readonly rnd: () => number;
  constructor(rnd: () => number) { this.rnd = rnd; }
  set(x: number, y: number, v: number, h?: number): void { const i = idx(x, y); this.v[i] = v; if (h !== undefined) this.h[i] = h; }
  /** A random texel coordinate. */
  ri(): number { return Math.floor(this.rnd() * S); }
  mul(x: number, y: number, k: number): void { this.v[idx(x, y)] *= k; }
  tint(x: number, y: number, r: number, g: number, b: number): void { const i = idx(x, y); this.tr[i] = r; this.tg[i] = g; this.tb[i] = b; }
  /** Every texel: f(x, y). */
  each(f: (x: number, y: number, i: number) => void): void { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) f(x, y, y * S + x); }
  /** Bakes a little light from the top left into the brightness, from the height: the pixel-art bevel. */
  bevel(k: number): void {
    const v = this.v.slice();
    this.each((x, y, i) => { v[i] *= 1 + k * (this.h[i] - this.h[idx(x + 1, y + 1)]); });
    this.v.set(v);
  }
  /**
   * Pixel-art tones: pushes the brightness away from its mean by `gain`, then snaps every texel to the nearest tone of
   * `ramp` (multipliers of the layer's colour, darkest first). `dither` 0..1 jitters the pick near a band's edge, texel by
   * texel, so the bands break into speckle the way a hand-painted tile does instead of running in smooth contours.
   */
  posterize(ramp: readonly number[], gain: number, dither: number): void {
    let m = 0;
    for (const v of this.v) m += v;
    m /= this.v.length;
    const last = ramp.length - 1;
    this.each((_x, _y, i) => {
      const v = 1 + (this.v[i] / m - 1) * gain;
      if (v <= ramp[0]) { this.v[i] = ramp[0]; return; }
      if (v >= ramp[last]) { this.v[i] = ramp[last]; return; }
      let k = 0;
      while (v > ramp[k + 1]) k++;
      const f = (v - ramp[k]) / (ramp[k + 1] - ramp[k]) + dither * (this.rnd() - 0.5);
      this.v[i] = f > 0.5 ? ramp[k + 1] : ramp[k];
    });
  }
}

/** Value noise that wraps at the tile edge: `cells` lattice cells across the tile. */
function noise(rnd: () => number, cells: number): (x: number, y: number) => number {
  const g = Array.from({ length: cells * cells }, () => rnd());
  const at = (i: number, j: number): number => g[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
  const step = S / cells;
  return (x, y) => {
    const fx = x / step, fy = y / step;
    const i = Math.floor(fx), j = Math.floor(fy);
    const u = fx - i, w = fy - j;
    const su = u * u * (3 - 2 * u), sw = w * w * (3 - 2 * w);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
    return a + (b - a) * sw;
  };
}

interface Cell { x: number; y: number; id: number }
/** Jittered points, `n × n`, for cells (Voronoi) that wrap at the tile edge. */
function cells(rnd: () => number, n: number, jitter = 0.8): Cell[] {
  const out: Cell[] = [];
  const step = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    out.push({ x: (i + 0.5 + (rnd() - 0.5) * jitter) * step, y: (j + 0.5 + (rnd() - 0.5) * jitter) * step, id: out.length });
  }
  return out;
}
/** Nearest and second-nearest cell at a texel (distances wrap). */
function nearest(pts: readonly Cell[], x: number, y: number): { c: Cell; d1: number; d2: number; dx: number; dy: number } {
  let c = pts[0], d1 = 1e9, d2 = 1e9, bx = 0, by = 0;
  for (const p of pts) {
    let dx = x + 0.5 - p.x, dy = y + 0.5 - p.y;
    dx -= Math.round(dx / S) * S; dy -= Math.round(dy / S) * S;
    const d = Math.hypot(dx, dy);
    if (d < d1) { d2 = d1; d1 = d; c = p; bx = dx; by = dy; } else if (d < d2) d2 = d;
  }
  return { c, d1, d2, dx: bx, dy: by };
}

/**
 * Courses of blocks (bricks, ashlar, stone): `rowH` texels high, a row of widths summing to the tile, started `shift` texels
 * in (so a staggered row wraps round the tile edge whole), with a one-texel joint below and to the right of each block.
 */
function courses(t: Tile, rowH: number, width: (row: number) => number[], mortar: number, shade: (id: number) => number, round = false, shift: (row: number) => number = () => 0): void {
  let id = 0;
  for (let row = 0; row < S / rowH; row++) {
    const ws = width(row);
    let x0 = shift(row);
    for (const w of ws) {
      const s = shade(id++);
      for (let yy = 0; yy < rowH; yy++) for (let xx = 0; xx < w; xx++) {
        const x = x0 + xx, y = row * rowH + yy;
        const joint = yy === rowH - 1 || xx === w - 1;
        const corner = round && (xx === 0 || xx === w - 2) && (yy === 0 || yy === rowH - 2);
        if (joint || corner) { t.set(x, y, mortar, 0.1); continue; }
        const edge = Math.min(xx, w - 2 - xx, yy, rowH - 2 - yy);
        t.set(x, y, s * (0.94 + t.rnd() * 0.12), 0.55 + 0.45 * Math.min(1, edge / 1.5));
      }
      x0 += w;
    }
  }
}
/** Splits a row of S texels into pieces between `min` and `max` wide (the caller staggers the rows). */
function pieces(rnd: () => number, min: number, max: number): number[] {
  const out: number[] = [];
  let left = S;
  while (left > 0) {
    let w = Math.min(left, min + Math.floor(rnd() * (max - min + 1)));
    if (left - w > 0 && left - w < min) w = left;
    out.push(w); left -= w;
  }
  return out;
}

/**
 * Moss and lichen in the joints of stone: where a broad noise says the wall stays damp, texels in or beside a joint (a low
 * height) turn a darker green. `cover` 0..1 is how much of the tile can grow it.
 */
function moss(t: Tile, cover: number): void {
  const n = noise(t.rnd, 4);
  const h0 = Float32Array.from(t.h);
  t.each((x, y, i) => {
    const p = n(x, y) - (1 - cover);
    if (p <= 0) return;
    const joint = h0[i] < 0.15 || h0[idx(x, y - 1)] < 0.15 || h0[idx(x - 1, y)] < 0.15 || h0[idx(x + 1, y)] < 0.15;
    if (!joint && t.rnd() > p * 1.5) return;
    if (t.rnd() > 0.45 + p * 2.2) return;
    t.mul(x, y, 0.76 + 0.1 * t.rnd());
    t.tint(x, y, 0.84, 1.03, 0.7);
  });
}

/**
 * A pebble `w × h` texels: lit on its upper side (+x +y, the way the bevel lights everything), darker on the far edge,
 * a cast shadow below and to the side, greyer than the earth round it.
 */
function pebble(t: Tile, x: number, y: number, w: number, h: number): void {
  for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
    const lit = dx === w - 1 && dy === h - 1 ? 1.34 : dx === 0 || dy === 0 ? 1.0 : 1.16;
    t.set(x + dx, y + dy, lit, 0.9);
    t.tint(x + dx, y + dy, 0.84, 0.96, 1.2);
  }
  for (let dx = -1; dx < w - 1; dx++) t.set(x + dx, y - 1, 0.5, 0.05);
  for (let dy = 0; dy < h - 1; dy++) t.set(x - 1, y + dy, 0.55, 0.05);
}

/** A short crooked crack, one texel wide. */
function crack(t: Tile, len: number, v: number): void {
  let x = t.ri(), y = t.ri();
  const dx = t.rnd() < 0.5 ? 1 : -1;
  for (let k = 0; k < len; k++) {
    t.set(x, y, v, 0.05);
    if (t.rnd() < 0.6) x += dx; else y += t.rnd() < 0.5 ? 1 : -1;
  }
}

/** Value noise along one axis only (wraps): `cells` lattice points over the tile. */
function noise1(rnd: () => number, cells: number): (u: number) => number {
  const g = Array.from({ length: cells }, () => rnd());
  const step = S / cells;
  return (u) => {
    const f = u / step, i = Math.floor(f), w = f - i, s = w * w * (3 - 2 * w);
    const a = g[((i % cells) + cells) % cells], b = g[(((i + 1) % cells) + cells) % cells];
    return a + (b - a) * s;
  };
}

type Painter = (t: Tile) => void;

const PAINT: Record<PixelKey, Painter> = {
  grass(t) {
    // a dark mat of stems; clumps of blades fanning out of a shadowed root, lighter to the tips; dry stems, clover and a
    // speck of bare earth between
    const n = noise(t.rnd, 4);
    t.each((x, y) => t.set(x, y, 0.76 + 0.22 * n(x, y) + 0.1 * t.rnd(), 0.25 + 0.2 * t.rnd()));
    for (let d = 0; d < 3; d++) {
      const x = t.ri(), y = t.ri();
      for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1]]) { t.set(x + dx, y + dy, 0.78, 0.12); t.tint(x + dx, y + dy, 1.5, 0.92, 0.86); }
    }
    for (let c = 0; c < 34; c++) {
      const cx = t.ri(), cy = t.ri();
      t.set(cx, cy + 1, 0.58, 0.02); t.set(cx - 1, cy + 1, 0.68, 0.06); t.set(cx + 1, cy + 1, 0.68, 0.06);
      const blades = 3 + Math.floor(t.rnd() * 3);
      for (let b = 0; b < blades; b++) {
        const lean = (b - (blades - 1) / 2) * (0.5 + 0.4 * t.rnd());
        const len = 2 + Math.floor(t.rnd() * 3);
        for (let k = 0; k < len; k++) t.set(cx + Math.round((lean * (k + 1)) / len), cy - k, 1.0 + (0.26 * k) / len + 0.05 * t.rnd(), 0.5 + (0.5 * k) / len);
      }
    }
    for (let d = 0; d < 10; d++) {
      const x = t.ri(), y = t.ri();
      for (let k = 0; k < 2; k++) { t.set(x, y - k, 1.12, 0.6); t.tint(x, y - k, 1.28, 1.08, 0.62); }
    }
    for (let d = 0; d < 5; d++) {
      const x = t.ri(), y = t.ri();
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1]]) { t.set(x + dx, y + dy, 0.88 + 0.08 * t.rnd(), 0.45); t.tint(x + dx, y + dy, 0.86, 1.05, 0.92); }
    }
  },
  forest(t) {
    // overlapping leaves (on the canopies and in the litter under them): each a small pointed shape lit on its upper side,
    // dark in the gaps between, a few turned brown, a twig or two
    const n = noise(t.rnd, 4);
    t.each((x, y) => t.set(x, y, 0.56 + 0.18 * n(x, y) + 0.08 * t.rnd(), 0.1 + 0.1 * t.rnd()));
    const LEAF: [number, number, number][] = [[0, -2, 1.16], [-1, -1, 1.18], [0, -1, 1.1], [-1, 0, 1.04], [0, 0, 1.0], [1, 0, 0.94], [0, 1, 0.9], [1, 1, 0.84], [1, 2, 0.78]];
    for (let l = 0; l < 64; l++) {
      const x = t.ri(), y = t.ri(), s = 0.88 + 0.26 * t.rnd(), brown = t.rnd() < 0.12, flip = t.rnd() < 0.5;
      for (const [dx, dy, k] of LEAF) {
        const px = x + (flip ? -dx : dx), py = y + dy;
        t.set(px, py, s * k, 0.45 + 0.4 * (k - 0.78) / 0.4);
        if (brown) t.tint(px, py, 1.35, 1.0, 0.62); else t.tint(px, py, 1, 1, 1);
      }
    }
    for (let s = 0; s < 4; s++) {
      let x = t.ri(), y = t.ri();
      for (let k = 0; k < 6; k++) { t.set(x, y, 0.55, 0.7); t.tint(x, y, 1.3, 1.0, 0.75); x += 1; if (t.rnd() < 0.5) y += 1; }
    }
  },
  soil(t) {
    // trodden earth: lumps in two or three shades, hairline cracks, pebbles with their shadows
    const n = noise(t.rnd, 8);
    t.each((x, y) => t.set(x, y, 0.86 + 0.16 * n(x, y) + 0.08 * t.rnd(), 0.3 + 0.25 * n(x, y)));
    for (let c = 0; c < 4; c++) crack(t, 5 + Math.floor(t.rnd() * 4), 0.6);
    t.bevel(0.8);
    for (let p = 0; p < 14; p++) pebble(t, t.ri(), t.ri(), 2 + Math.floor(t.rnd() * 2), 1 + Math.floor(t.rnd() * 2));
  },
  sand(t) {
    t.each((x, y) => {
      const r = 0.5 + 0.5 * Math.sin((2 * Math.PI * (y + 2 * Math.sin((2 * Math.PI * x) / S))) / 8);
      t.set(x, y, 0.92 + 0.1 * r + 0.06 * t.rnd(), 0.3 + 0.4 * r);
    });
    for (let p = 0; p < 6; p++) { const x = t.ri(), y = t.ri(); t.set(x, y, 1.12, 0.8); t.set(x - 1, y - 1, 0.86, 0.2); }
  },
  field(t) {
    // ploughed earth: clods lit on top with a shadow under them, a few stones
    const n = noise(t.rnd, 8);
    t.each((x, y) => t.set(x, y, 0.76 + 0.3 * n(x, y) + 0.1 * t.rnd(), 0.25 + 0.35 * n(x, y)));
    for (let c = 0; c < 24; c++) {
      const x = t.ri(), y = t.ri();
      t.set(x, y, 0.92, 0.7); t.set(x + 1, y, 1.04, 0.8); t.set(x, y + 1, 1.06, 0.85); t.set(x + 1, y + 1, 1.22, 0.9); t.set(x, y - 1, 0.6, 0.2);
    }
    for (let p = 0; p < 4; p++) pebble(t, t.ri(), t.ri(), 2, 1);
  },
  rock(t) {
    const pts = cells(t.rnd, 3, 0.9);
    const shade = pts.map(() => 0.82 + 0.3 * t.rnd());
    const slope = pts.map(() => [(t.rnd() - 0.5) * 0.08, (t.rnd() - 0.5) * 0.08]);
    t.each((x, y) => {
      const { c, d1, d2, dx, dy } = nearest(pts, x, y);
      if (d2 - d1 < 1.1) { t.set(x, y, 0.4, 0.05); return; }
      t.set(x, y, shade[c.id] * (0.95 + 0.1 * t.rnd()), clamp01(0.6 + slope[c.id][0] * dx + slope[c.id][1] * dy));
    });
    for (let c = 0; c < 3; c++) crack(t, 4 + Math.floor(t.rnd() * 3), 0.5);
    moss(t, 0.3);
    t.bevel(1.6);
  },
  snow(t) {
    const n = noise(t.rnd, 4);
    t.each((x, y) => t.set(x, y, 0.96 + 0.06 * n(x, y) + 0.03 * t.rnd(), 0.3 + 0.5 * n(x, y)));
    for (let s = 0; s < 10; s++) t.set(t.ri(), t.ri(), 1.14);
  },
  cobble(t) {
    const pts = cells(t.rnd, 5, 0.6);
    const shade = pts.map(() => 0.8 + 0.34 * t.rnd());
    const warm = pts.map(() => (t.rnd() - 0.5) * 0.12);
    t.each((x, y) => {
      const { c, d1, d2 } = nearest(pts, x, y);
      if (d2 - d1 < 1.4) { t.set(x, y, 0.36, 0.0); return; }
      const dome = clamp01(1 - (d1 / 4.2) ** 2);
      t.set(x, y, shade[c.id] * (0.96 + 0.08 * t.rnd()), 0.35 + 0.65 * dome);
      t.tint(x, y, 1 + warm[c.id], 1, 1 - warm[c.id]);
    });
    moss(t, 0.35);
    t.bevel(1.8);
  },
  mud(t) {
    const n = noise(t.rnd, 8), m = noise(t.rnd, 8);
    t.each((x, y) => {
      if (n(x, y) > 0.74) {
        // standing water: dark, cooler, a glint of sky on its far rim
        const rim = n(x, y + 1) <= 0.74;
        t.set(x, y, rim ? 1.1 : 0.6 + 0.04 * t.rnd(), 0.15); t.tint(x, y, 0.9, 0.96, 1.1);
        return;
      }
      t.set(x, y, 0.84 + 0.28 * m(x, y) + 0.1 * t.rnd(), 0.4 + 0.4 * m(x, y));
    });
    for (let c = 0; c < 14; c++) { const x = t.ri(), y = t.ri(); t.set(x, y, 1.14, 0.8); t.set(x - 1, y - 1, 0.66, 0.3); }
    t.bevel(0.5);
  },
  furrows(t) {
    t.each((x, y) => {
      const r = 0.5 + 0.5 * Math.cos((2 * Math.PI * y) / 8);
      t.set(x, y, 0.7 + 0.42 * r + 0.08 * t.rnd(), r);
    });
    for (let c = 0; c < 20; c++) { const x = t.ri(), y = 8 * Math.floor(t.rnd() * 4); t.set(x, y, 1.22, 1); t.set(x + 1, y, 1.12, 1); t.set(x, y - 1, 0.62, 0.4); }
  },
  thatch(t) {
    // courses of straw 8 texels deep, the straws running down the roof (texture y is up the slope): each straw a streak of
    // its own shade, the butt end of each course a bright ragged lip with a deep shadow under it on the course below
    for (let course = 0; course < S / 8; course++) {
      const ragged: number[] = [];
      for (let x = 0; x < S; x++) ragged.push(t.rnd() < 0.35 ? 1 : 0);
      for (let x = 0; x < S; x++) {
        let tone = 0.84 + 0.3 * t.rnd();
        for (let yy = 0; yy < 8; yy++) {
          const y = course * 8 + yy;
          if (yy < 1 + ragged[x]) { t.set(x, y, 0.3 + 0.06 * t.rnd(), 0.0); continue; }
          if (t.rnd() < 0.3) tone = 0.84 + 0.3 * t.rnd();
          if (t.rnd() < 0.04) tone = 0.66;
          const lip = yy === 1 + ragged[x] ? 1.2 : yy === 7 ? 0.8 : 1;
          t.set(x, y, tone * lip, 0.2 + 0.8 * (1 - yy / 8));
        }
      }
    }
  },
  plaster(t) {
    // lime-washed daub: broad trowel sweeps (a pale ridge with a shadowed edge under it), specks of grit, a hairline crack,
    // and a patch or two where the wash has worn off and the browner daub shows
    const n = noise(t.rnd, 4);
    t.each((x, y) => t.set(x, y, 0.95 + 0.07 * n(x, y) + 0.02 * t.rnd(), 0.5 + 0.2 * n(x, y)));
    for (let s = 0; s < 12; s++) {
      const x0 = t.ri(), y0 = t.ri(), len = 8 + Math.floor(t.rnd() * 8), bend = (t.rnd() - 0.5) * 0.7, dir = t.rnd() < 0.5 ? 1 : -1;
      for (let k = 0; k < len; k++) {
        const x = x0 + k * dir, y = y0 + Math.round((bend * k * k) / len);
        t.set(x, y + 1, 1.04, 0.6); t.set(x, y, 1.1, 0.65); t.set(x, y - 1, 0.84, 0.35);
      }
    }
    for (let s = 0; s < 10; s++) t.set(t.ri(), t.ri(), 0.8, 0.35);
    crack(t, 6, 0.72);
    for (let p = 0; p < 2; p++) {
      const px = t.ri(), py = t.ri(), w = 3 + p, h = 2;
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) { t.set(px + dx, py + dy, 0.74, 0.3); t.tint(px + dx, py + dy, 1.08, 0.95, 0.8); }
      for (let dx = 0; dx < w; dx++) t.set(px + dx, py + h, 1.06, 0.6);
    }
  },
  timber(t) {
    // grain running along the timber (texture y, up a post): streaks of a few shades, a dark split here and there, a knot
    const cols = Array.from({ length: S }, () => noise1(t.rnd, 4));
    const band = noise1(t.rnd, 8);
    t.each((x, y) => {
      const g = cols[x](y);
      t.set(x, y, (0.84 + 0.22 * g) * (0.94 + 0.12 * band(x)) + 0.03 * t.rnd(), 0.4 + 0.3 * g);
    });
    for (let s = 0; s < 5; s++) {
      const x = t.ri(), y = t.ri(), len = 4 + Math.floor(t.rnd() * 6);
      for (let k = 0; k < len; k++) t.set(x + (k > len / 2 && t.rnd() < 0.3 ? 1 : 0), y + k, 0.44, 0.05);
    }
    const kx = t.ri(), ky = t.ri();
    for (let dy = -2; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) {
      const r = Math.abs(dx) + Math.abs(dy) * 0.6;
      t.set(kx + dx, ky + dy, r < 0.7 ? 0.42 : r < 1.7 ? 0.64 : 0.86, 0.3);
    }
    t.bevel(0.6);
  },
  planks(t) {
    // boards eight texels deep, laid along the wall: a dark seam with the shadow of the lip above it, the lower board's top
    // edge catching the light, grain streaks along each board, nails at the butt joints
    for (let b = 0; b < S / 8; b++) {
      const tone = 0.84 + 0.24 * t.rnd(), joint = t.ri();
      const rows = Array.from({ length: 8 }, () => noise1(t.rnd, 4));
      for (let yy = 0; yy < 8; yy++) for (let x = 0; x < S; x++) {
        const y = b * 8 + yy;
        if (yy === 7 || wrap(x - joint) === 0) { t.set(x, y, 0.32, 0.0); continue; }
        const edge = yy === 6 ? 1.14 : yy === 0 ? 0.82 : 1;
        t.set(x, y, tone * edge * (0.86 + 0.2 * rows[yy](x)) * (0.97 + 0.06 * t.rnd()), yy === 6 ? 0.75 : 0.6);
      }
      t.set(joint + 2, b * 8 + 2, 0.3, 0.1); t.set(joint + 2, b * 8 + 5, 0.3, 0.1);
      t.set(joint - 2, b * 8 + 3, 0.3, 0.1);
    }
    t.bevel(0.9);
  },
  stone(t) {
    courses(t, 8, () => pieces(t.rnd, 6, 12), 0.34, () => 0.78 + 0.36 * t.rnd(), true, () => t.ri());
    moss(t, 0.4);
    t.bevel(1.8);
  },
  brick(t) {
    courses(t, 4, () => [8, 8, 8, 8], 0.6, () => (t.rnd() < 0.15 ? 0.7 : 0.86 + 0.22 * t.rnd()), false, (row) => (row % 2) * 4);
    t.bevel(1.4);
  },
  slate(t) {
    // rows of slates eight texels deep: each slate's lower lip lit, a deep shadow under it, a dark gap at its side, the top
    // of the row below darkened under the overlap, a chipped corner now and then
    for (let row = 0; row < S / 8; row++) {
      const off = row % 2 === 0 ? 0 : 4;
      for (let s = 0; s < S / 8; s++) {
        const tone = 0.82 + 0.28 * t.rnd(), chip = t.rnd() < 0.3;
        for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) {
          const x = off + s * 8 + xx, y = row * 8 + yy;
          if (yy === 0 || (chip && yy === 1 && xx === 0)) { t.set(x, y, 0.3, 0.0); continue; }
          if (xx === 7) { t.set(x, y, 0.5, 0.15); continue; }
          const lip = yy === 1 ? 1.18 : yy === 7 ? 0.82 : 1;
          t.set(x, y, tone * lip * (0.96 + 0.06 * t.rnd()), 0.3 + 0.7 * (1 - yy / 8));
        }
      }
    }
  },
  tiles(t) {
    for (let row = 0; row < S / 8; row++) for (let yy = 0; yy < 8; yy++) for (let x = 0; x < S; x++) {
      const y = row * 8 + yy;
      const roll = Math.sin((Math.PI * ((x % 4) + 0.5)) / 4);
      if (yy === 0) { t.set(x, y, 0.32, 0.0); continue; }
      const lip = yy === 1 ? 1.1 : yy === 7 ? 0.84 : 1;
      t.set(x, y, (0.66 + 0.46 * roll) * lip * (0.95 + 0.08 * t.rnd()), roll * (0.6 + 0.4 * (1 - yy / 8)));
    }
  },
  linen(t) {
    t.each((x, y) => {
      const over = (x + y) % 2 === 0;
      t.set(x, y, (over ? 1.05 : 0.93) * (y % 7 === 0 ? 0.94 : 1) * (0.98 + 0.04 * t.rnd()), over ? 0.7 : 0.3);
    });
  },
  wool(t) {
    const n = noise(t.rnd, 8);
    t.each((x, y) => {
      const over = (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0;
      t.set(x, y, (over ? 1.07 : 0.9) * (0.92 + 0.12 * n(x, y)) * (0.95 + 0.1 * t.rnd()), over ? 0.75 : 0.25);
    });
  },
  leather(t) {
    const n = noise(t.rnd, 4);
    t.each((x, y) => t.set(x, y, 0.92 + 0.12 * n(x, y) + 0.04 * t.rnd(), 0.5 + 0.2 * n(x, y)));
    for (let p = 0; p < 24; p++) t.set(t.ri(), t.ri(), 0.82, 0.35);
    for (let c = 0; c < 2; c++) {
      let x = t.ri(); const y0 = t.ri();
      for (let k = 0; k < 10; k++) { t.set(x, y0 + Math.round(Math.sin(k * 0.8)), 0.74, 0.2); x++; }
    }
  },
  bark(t) {
    // plates of bark between deep fissures that run up the trunk (texture y), each plate lit on one side, broken every so often
    const n = noise(t.rnd, 4);
    t.each((x, y) => {
      const wob = Math.round(1.5 * Math.sin((2 * Math.PI * y) / 16 + x * 0.3) + 2 * (n(x, y) - 0.5));
      const c = wrap(x + wob) % 6;
      if (c === 0) { t.set(x, y, 0.34, 0.0); return; }
      const crest = 1 - Math.abs(c - 3) / 3;
      t.set(x, y, (0.8 + 0.34 * crest) * (0.94 + 0.1 * t.rnd()), 0.3 + 0.7 * crest);
    });
    for (let b = 0; b < 8; b++) { const x = t.ri(), y = t.ri(); t.set(x, y, 0.42, 0.1); t.set(x + 1, y, 0.42, 0.1); }
    moss(t, 0.2);
    t.bevel(1.0);
  },
  metal(t) {
    t.each((x, y) => {
      const seam = x % 16 === 15 || y % 16 === 15;
      if (seam) { t.set(x, y, 0.6, 0.1); return; }
      t.set(x, y, 0.95 + 0.06 * Math.sin(y * 2.1 + (x >> 4)) + 0.03 * t.rnd(), 0.55);
    });
    for (const [px, py] of [[2, 2], [12, 2], [2, 12], [12, 12]]) for (let oy = 0; oy < S; oy += 16) for (let ox = 0; ox < S; ox += 16) {
      t.set(ox + px, oy + py, 1.3, 1); t.set(ox + px + 1, oy + py + 1, 0.6, 0.2);
    }
  },
  ashlar(t) {
    courses(t, 8, () => [16, 16], 0.5, () => 0.88 + 0.2 * t.rnd(), false, (row) => (row % 2) * 8);
    t.each((x, y, i) => { if (t.h[i] > 0.2 && t.rnd() < 0.12) t.mul(x, y, 0.9); });
    moss(t, 0.28);
    t.bevel(1.4);
  },
};

/** Tone ramps (multipliers of the layer's colour, darkest first): four or five flat tones per material. */
const R_GROUND = [0.46, 0.68, 0.86, 1.0, 1.18];
const R_LEAF = [0.44, 0.64, 0.84, 1.0, 1.2];
const R_STONE = [0.34, 0.6, 0.82, 1.0, 1.2];
const R_WOOD = [0.4, 0.62, 0.8, 0.95, 1.12];
const R_ROOF = [0.32, 0.58, 0.8, 1.0, 1.18];
const R_PLASTER = [0.66, 0.82, 0.92, 1.0, 1.07];
const R_CLOTH = [0.74, 0.88, 1.0, 1.1];
const R_PALE = [0.84, 0.93, 1.0, 1.07];

interface LayerLook {
  base: [number, number, number]; metres: number; albedo: number; relief: number; hue: number;
  /** The tones the tile ends on, how far its pattern is pushed out to them, and how much the band edges speckle. */
  ramp: readonly number[]; gain: number; dither: number;
}
/** The colour under the pattern (sRGB; only its hue matters, and only by `hue`), tile size, strengths and tones. */
const LOOK: Record<PixelKey, LayerLook> = {
  grass: { base: [90, 122, 58], metres: 2.0, albedo: 1.0, relief: 0.7, hue: 0.25, ramp: R_GROUND, gain: 1.3, dither: 0.35 },
  forest: { base: [74, 80, 46], metres: 2.0, albedo: 1.0, relief: 0.8, hue: 0.3, ramp: R_LEAF, gain: 1.4, dither: 0.4 },
  soil: { base: [122, 94, 66], metres: 2.0, albedo: 1.0, relief: 0.9, hue: 0.2, ramp: R_GROUND, gain: 1.4, dither: 0.5 },
  sand: { base: [204, 180, 134], metres: 2.4, albedo: 0.9, relief: 0.5, hue: 0.15, ramp: R_PALE, gain: 1.6, dither: 0.5 },
  field: { base: [98, 72, 48], metres: 2.0, albedo: 1.0, relief: 0.9, hue: 0.15, ramp: R_GROUND, gain: 1.5, dither: 0.5 },
  rock: { base: [128, 124, 116], metres: 2.0, albedo: 1.0, relief: 1.1, hue: 0.35, ramp: R_STONE, gain: 1.2, dither: 0.25 },
  snow: { base: [236, 240, 246], metres: 2.0, albedo: 0.8, relief: 0.5, hue: 0, ramp: R_PALE, gain: 1.5, dither: 0.5 },
  cobble: { base: [132, 126, 116], metres: 2.0, albedo: 1.0, relief: 1.2, hue: 0.35, ramp: R_STONE, gain: 1.1, dither: 0.25 },
  mud: { base: [96, 72, 48], metres: 2.0, albedo: 1.0, relief: 0.8, hue: 0.15, ramp: R_GROUND, gain: 1.5, dither: 0.5 },
  furrows: { base: [100, 74, 48], metres: 2.0, albedo: 1.0, relief: 1.0, hue: 0.1, ramp: R_GROUND, gain: 1.4, dither: 0.4 },
  thatch: { base: [176, 144, 84], metres: 1.6, albedo: 1.0, relief: 1.1, hue: 0, ramp: R_ROOF, gain: 1.3, dither: 0.2 },
  plaster: { base: [214, 204, 182], metres: 2.0, albedo: 1.0, relief: 0.6, hue: 0.2, ramp: R_PLASTER, gain: 1.6, dither: 0.15 },
  timber: { base: [112, 78, 48], metres: 1.6, albedo: 1.0, relief: 0.8, hue: 0, ramp: R_WOOD, gain: 1.8, dither: 0.3 },
  planks: { base: [120, 88, 58], metres: 1.6, albedo: 1.0, relief: 1.0, hue: 0, ramp: R_WOOD, gain: 1.3, dither: 0.3 },
  stone: { base: [136, 132, 124], metres: 2.0, albedo: 1.0, relief: 1.2, hue: 0.4, ramp: R_STONE, gain: 1.1, dither: 0.25 },
  brick: { base: [150, 82, 58], metres: 1.6, albedo: 1.0, relief: 1.0, hue: 0.05, ramp: R_STONE, gain: 1.1, dither: 0.2 },
  slate: { base: [92, 98, 108], metres: 1.6, albedo: 1.0, relief: 1.1, hue: 0, ramp: R_ROOF, gain: 1.3, dither: 0.2 },
  tiles: { base: [168, 84, 54], metres: 1.6, albedo: 1.0, relief: 1.1, hue: 0, ramp: R_ROOF, gain: 1.3, dither: 0.2 },
  linen: { base: [214, 206, 186], metres: 0.25, albedo: 0.9, relief: 0.6, hue: 0, ramp: R_CLOTH, gain: 1.2, dither: 0.2 },
  wool: { base: [150, 120, 96], metres: 0.4, albedo: 0.9, relief: 0.6, hue: 0, ramp: R_CLOTH, gain: 1.2, dither: 0.2 },
  leather: { base: [110, 76, 48], metres: 0.6, albedo: 1.0, relief: 0.6, hue: 0, ramp: R_CLOTH, gain: 1.5, dither: 0.2 },
  bark: { base: [96, 76, 56], metres: 1.6, albedo: 1.0, relief: 1.2, hue: 0.15, ramp: R_WOOD, gain: 1.2, dither: 0.3 },
  metal: { base: [120, 124, 130], metres: 1.4, albedo: 0.8, relief: 0.6, hue: 0, ramp: R_CLOTH, gain: 1.3, dither: 0.1 },
  ashlar: { base: [176, 160, 128], metres: 1.4, albedo: 1.0, relief: 1.1, hue: 0.35, ramp: R_STONE, gain: 1.2, dither: 0.25 },
};

const srgbToLinear = (c: number): number => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

/** How strongly the relief follows the height: facets of one texel tilt about 35° at a full step. */
const RELIEF_STEP = 1.4;

/** Paints all 24 layers. Deterministic: the same bytes on every call. */
export function paintPixelSurfaces(): PixelSurfaceSet {
  const per = S * S;
  const alb = new Uint8Array(per * 4 * PIXEL_KEYS.length);
  const nor = new Uint8Array(per * 2 * PIXEL_KEYS.length);
  const layers: PixelLayerInfo[] = [];
  PIXEL_KEYS.forEach((key, L) => {
    const look = LOOK[key];
    const t = new Tile(mulberry32(0x5eed + L * 7919));
    PAINT[key](t);
    t.posterize(look.ramp, look.gain, look.dither);
    let sr = 0, sg = 0, sb = 0, sl = 0, sl2 = 0;
    for (let i = 0; i < per; i++) {
      const v = Math.max(0, t.v[i]);
      const r = Math.max(0, Math.min(255, Math.round(look.base[0] * v * t.tr[i])));
      const g = Math.max(0, Math.min(255, Math.round(look.base[1] * v * t.tg[i])));
      const b = Math.max(0, Math.min(255, Math.round(look.base[2] * v * t.tb[i])));
      const o = (L * per + i) * 4;
      alb[o] = r; alb[o + 1] = g; alb[o + 2] = b; alb[o + 3] = 255;
      const lr = srgbToLinear(r), lg = srgbToLinear(g), lb = srgbToLinear(b);
      sr += lr; sg += lg; sb += lb;
      const lum = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
      sl += lum; sl2 += lum * lum;
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (t.h[idx(x + 1, y)] - t.h[idx(x - 1, y)]) * RELIEF_STEP;
      const dy = (t.h[idx(x, y + 1)] - t.h[idx(x, y - 1)]) * RELIEF_STEP;
      const len = Math.hypot(dx, dy, 1);
      const o = (L * per + y * S + x) * 2;
      nor[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      nor[o + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
    }
    const meanLum = sl / per;
    const std = Math.sqrt(Math.max(0, sl2 / per - meanLum * meanLum));
    layers.push({
      key, metres: look.metres, mean: [sr / per, sg / per, sb / per], contrast: std / Math.max(1e-4, meanLum),
      albedo: look.albedo, relief: look.relief, hue: look.hue,
    });
  });
  return { size: S, alb, nor, layers };
}
