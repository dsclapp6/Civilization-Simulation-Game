// The outfit painter: a small set of brushes (weaves, folds, quilting, mail, plate, rivets, bands, heraldry) that paint one
// wardrobe picture (layout.ts). recipes.ts uses them; docs/OUTFITS.md shows how to add an outfit. Pure arithmetic (no canvas,
// no DOM); paint.ts runs it and writes public/outfits/own_*.png.
//
// Each texel holds a paint (a fixed colour, or one of the two dyes) and a brightness. Brushes that lay a material set both;
// brushes that light it (folds, shadows, lips) only multiply the brightness. finish() steps the brightness into a few tones
// with an ordered dither, which is what gives the crisp hand-placed look of the game's other pixel surfaces.
import { BELT_ROW, DYE_MEAN, WEAR_H, WEAR_RECTS, WEAR_W, type WearPart } from '../../src/assets/characters/outfit/layout';

/** What a texel is made of: a dye channel (1 = the garment's colour, 2 = its trim) or a fixed colour; metal shines. */
export interface Paint { dye?: 1 | 2; hex?: number; metal?: boolean }
export const DYE_A: Paint = { dye: 1 };
export const DYE_B: Paint = { dye: 2 };
export const LINEN: Paint = { hex: 0xd8cdb4 };
export const LEATHER: Paint = { hex: 0x5a3b26 };
export const DARK_LEATHER: Paint = { hex: 0x3e2a1d };
export const TAN: Paint = { hex: 0x8a6440 };
export const IRON: Paint = { hex: 0xa2a8b0, metal: true };
export const STEEL: Paint = { hex: 0xc6ccd4, metal: true };
export const GILT: Paint = { hex: 0xc79a3a, metal: true };

const lin = (s: number): number => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
const srgb = (l: number): number => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2147483647 - 1021);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth noise 0..1 that repeats every `per` cells across (so the body's back seam does not show). */
export function noise(x: number, y: number, per: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const w = (i: number): number => ((i % per) + per) % per;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(w(x0), y0, seed), b = hash2(w(x0 + 1), y0, seed), c = hash2(w(x0), y0 + 1, seed), d = hash2(w(x0 + 1), y0 + 1, seed);
  return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
}

export type Where = (x: number, y: number, w: number, h: number) => boolean;
export type Tone = (x: number, y: number, w: number, h: number) => number;
export type Weave = 'linen' | 'wool' | 'silk' | 'velvet' | 'none';

export class OutfitPainter {
  /** Linear colour of the paint (3 per texel), its brightness, and the masks (dye A, dye B, metal). */
  private readonly base = new Float32Array(WEAR_W * WEAR_H * 3);
  private readonly val = new Float32Array(WEAR_W * WEAR_H).fill(1);
  private readonly mask = new Uint8Array(WEAR_W * WEAR_H * 3);

  constructor(readonly seed: number) {}

  /** Lay a paint where `where` says (everywhere if omitted), at a brightness. Coordinates are the part's own texels. */
  lay(part: WearPart, paint: Paint, where?: Where | null, tone?: Tone | number): this {
    const r = WEAR_RECTS[part];
    const h = paint.hex ?? 0;
    const cr = paint.dye ? DYE_MEAN : lin(((h >> 16) & 255) / 255), cg = paint.dye ? DYE_MEAN : lin(((h >> 8) & 255) / 255), cb = paint.dye ? DYE_MEAN : lin((h & 255) / 255);
    for (let y = 0; y < r.h; y++) {
      for (let x = 0; x < r.w; x++) {
        if (where && !where(x, y, r.w, r.h)) continue;
        const i = (r.y + y) * WEAR_W + r.x + x;
        this.base[i * 3] = cr; this.base[i * 3 + 1] = cg; this.base[i * 3 + 2] = cb;
        this.val[i] = tone === undefined ? 1 : typeof tone === 'number' ? tone : tone(x, y, r.w, r.h);
        this.mask[i * 3] = paint.dye === 1 ? 255 : 0; this.mask[i * 3 + 1] = paint.dye === 2 ? 255 : 0; this.mask[i * 3 + 2] = paint.metal ? 255 : 0;
      }
    }
    return this;
  }

  /** Multiply the brightness (light and shade) without touching the paint. */
  light(part: WearPart, tone: Tone): this {
    const r = WEAR_RECTS[part];
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) this.val[(r.y + y) * WEAR_W + r.x + x] *= tone(x, y, r.w, r.h);
    return this;
  }

  // ------------------------------------------------------------------------------------------------------------ cloth

  /** Woven cloth over a part. */
  cloth(part: WearPart, paint: Paint, weave: Weave = 'wool', where?: Where): this {
    const s = this.seed;
    const tone: Tone = (x, y) => {
      const n = hash2(x, y, s) - 0.5;
      switch (weave) {
        case 'linen': return 1 + ((x + y) & 1 ? 0.07 : -0.07) + n * 0.14 + (hash2(x, 0, s + 1) > 0.86 ? -0.1 : 0);
        case 'wool': return 1 + ((x + y) % 3 === 0 ? -0.1 : 0.05) + n * 0.12;
        case 'silk': return 1 + n * 0.05;
        case 'velvet': return 0.94 + n * 0.16;
        default: return 1;
      }
    };
    return this.lay(part, paint, where ?? null, tone);
  }

  /** The trunk's folds: cloth drawn from the shoulders to the belt, and gathers that open towards the hem. */
  folds(chest = 1, skirt = 1, gathers = 13): this {
    const s = this.seed;
    return this.light('body', (x, y) => {
      if (y < BELT_ROW) {
        const fx = Math.abs(((x + 64) % 64) - 32) / 32; // 0 at the sides, 1 at the front and the back
        const k = y / BELT_ROW;
        const swag = Math.sin((k * 2.2 + (1 - fx) * 1.5 + noise(x / 16, y / 20, 8, s) * 0.7) * Math.PI * 2);
        const pull = Math.sin((x / 128) * Math.PI * 2 * 9 + noise(x / 8, y / 24, 16, s + 3) * 5) * Math.max(0, k - 0.55) * 1.6;
        return 1 + chest * (0.13 * swag * (0.35 + 0.65 * fx) + 0.12 * pull - 0.14 * Math.max(0, k - 0.86) * 7);
      }
      const k = (y - BELT_ROW) / (159 - BELT_ROW);
      const g = Math.sin((x / 128) * Math.PI * 2 * gathers + (noise(x / 8, k * 1.6, 16, s + 5) - 0.5) * 7);
      const wide = Math.sin((x / 128) * Math.PI * 2 * 5 + noise(x / 16, k, 8, s + 7) * 6);
      return 1 + skirt * ((0.1 + 0.16 * k) * g + 0.12 * k * wide - 0.22 * Math.max(0, 1 - k * 9));
    });
  }

  /** The body's neckline: an undershirt (or bare metal, mail) in the opening and a band round it, front and back. */
  neckline(depth = 13, half = 13, band: Paint | null = DYE_B, inner: Paint = LINEN, wide = 3): this {
    const d = (x: number, y: number, a: number, b: number): number => {
      const fx = x - 63.5, bx = ((x + 64) % 128) - 63.5;
      return Math.min(Math.hypot(fx / a, y / b), Math.hypot(bx / a, y / (b * 0.6)));
    };
    if (band) this.lay('body', band, (x, y) => d(x, y, half + wide, depth + wide) < 1, (x, y) => (d(x, y, half + 1, depth + 1) < 1 ? 0.7 : 1.08));
    return this.lay('body', inner, (x, y) => d(x, y, half, depth) < 1, (x, y) => 0.86 + ((x + y) & 1) * 0.1 - 0.25 * Math.max(0, d(x, y, half, depth) - 0.7));
  }

  /** A woven or embroidered band across the body between two rows. */
  band(y0: number, y1: number, paint: Paint, pattern: 'plain' | 'tablet' | 'key' | 'gold' = 'tablet', accent: Paint = GILT): this {
    this.lay('body', paint, (_x, y) => y >= y0 && y < y1, (_x, y) => (y === y0 ? 1.2 : y === y1 - 1 ? 0.72 : 1));
    const mid = (y0 + y1 - 1) / 2;
    if (pattern === 'tablet') this.lay('body', accent, (x, y) => y > y0 && y < y1 - 1 && Math.abs(((x % 8) + 8) % 8 - 3.5) + Math.abs(y - mid) * 1.3 < 2.6);
    else if (pattern === 'key') this.lay('body', accent, (x, y) => y > y0 && y < y1 - 1 && ((x % 6 < 4 && Math.round(y - mid) === 0) || (x % 6 === 1 && Math.abs(y - mid) < 2)));
    else if (pattern === 'gold') this.lay('body', accent, (x, y) => y > y0 && y < y1 - 1 && ((x + y) % 4 !== 0), (x, y) => (((x >> 1) + y) & 1 ? 1.15 : 0.85));
    return this;
  }

  /** Hose: a leg of cloth with the seam behind, the knee and a garter. */
  hose(paint: Paint = DYE_A, garter: Paint | null = null, weave: Weave = 'wool'): this {
    this.cloth('leg', paint, weave).light('leg', (x, y) => {
      const front = x / 47;
      const knee = Math.exp(-(((y - 47) / 7) ** 2)) * Math.exp(-(((front - 1) / 0.45) ** 2));
      const creases = y > 52 && y < 62 && front < 0.5 ? (y & 1 ? 0.88 : 1.05) : 1;
      const ankle = y > 82 ? ((y >> 1) & 1 ? 0.85 : 1.05) : 1;
      return (0.86 + 0.18 * front + 0.12 * knee) * creases * ankle * (x === 0 ? 0.62 : x === 1 ? 1.12 : 1);
    });
    if (garter) this.lay('leg', garter, (_x, y) => y >= 55 && y < 58, (_x, y) => (y === 57 ? 0.7 : 1.05));
    return this;
  }

  /** Winingas: strips wound from the ankle to the knee. */
  legWraps(paint: Paint = LINEN): this {
    const at = (x: number, y: number): number => (((y + x * 0.22) % 7) + 7) % 7;
    return this.cloth('leg', paint, 'linen', (_x, y) => y > 54).light('leg', (x, y) => (y > 54 ? (at(x, y) < 1 ? 0.52 : at(x, y) < 2 ? 1.18 : 1) : 1))
      .lay('leg', LEATHER, (_x, y) => y >= 54 && y < 57, (_x, y) => (y === 56 ? 0.7 : 1.1));
  }

  /** A sleeve, its elbow creases and an optional cuff. */
  sleeve(paint: Paint = DYE_A, cuff: Paint | null = null, weave: Weave = 'wool'): this {
    this.cloth('arm', paint, weave).light('arm', (x, y) => {
      const f = x / 39;
      const elbow = Math.exp(-(((y - 48) / 9) ** 2)) * (0.2 * Math.sin(y * 1.5 + f * 2.4));
      const arm = y < 26 ? 0.1 * Math.sin(y * 0.55 + f * 3 + this.seed) : 0;
      const wrist = y > 74 && y < 90 ? 0.1 * Math.sin(y * 1.9 + f) : 0;
      return 0.9 + 0.14 * Math.sin(f * Math.PI) + elbow + arm + wrist;
    });
    // the seam where the sleeve is set in
    this.light('arm', (_x, y) => (y === 3 ? 0.62 : y === 4 ? 1.14 : 1));
    if (cuff) this.lay('arm', cuff, (_x, y) => y >= 86, (_x, y) => (y === 86 ? 1.25 : y === 95 ? 0.7 : 1));
    return this;
  }

  /** Ankle shoes and riding boots of one leather. */
  footwear(leather: Paint = LEATHER, fastening: Paint = TAN, laced = false): this {
    this.lay('shoe', leather, null, (x, y) => 0.86 + 0.22 * (x / 39) + (hash2(x, y, this.seed) - 0.5) * 0.18 - (y < 3 ? 0.2 : 0));
    this.lay('shoe', DARK_LEATHER, (x) => x < 5, (x) => (x === 4 ? 1.7 : 0.8));
    this.light('shoe', (_x, y) => (y === 15 ? 0.6 : y === 16 ? 1.22 : 1));
    if (laced) this.lay('shoe', fastening, (x, y) => x > 27 && y > 4 && y < 15 && (y & 1) === 0, 1.1);
    else this.lay('shoe', fastening, (x, y) => y >= 8 && y < 11 && x > 8, (_x, y) => (y === 10 ? 0.65 : 1.1)).lay('shoe', GILT, (x, y) => x >= 24 && x < 28 && y >= 7 && y < 12);
    this.lay('boot', leather, null, (x, y) => 0.84 + 0.26 * Math.sin((x / 39) * Math.PI) + (hash2(x, y, this.seed + 1) - 0.5) * 0.18 - (y > 25 && (y & 1) ? 0.2 : 0));
    this.lay('boot', fastening, (_x, y) => y < 4, (_x, y) => (y === 3 ? 0.6 : 1.05));
    this.lay('boot', DARK_LEATHER, (_x, y) => y >= 21 && y < 24, (_x, y) => (y === 21 ? 1.5 : 1)).lay('boot', GILT, (x, y) => x >= 30 && x < 34 && y >= 20 && y < 25);
    return this.light('boot', (x) => (x === 0 ? 0.6 : 1));
  }

  /** Stitched lines: dashes of light and dark thread along where `on` says. */
  stitches(part: WearPart, on: Where): this {
    return this.light(part, (x, y, w, h) => (on(x, y, w, h) ? ((x + y) & 1 ? 1.35 : 0.6) : 1));
  }

  // ---------------------------------------------------------------------------------------------------------- padding

  /** Quilting in channels (cols round the trunk) or diamonds, padded: bright on the swell, dark in the stitching. */
  quilt(part: WearPart, kind: 'channel' | 'diamond', size: number, y0 = 0, y1 = 999, depth = 1): this {
    return this.light(part, (x, y) => {
      if (y < y0 || y >= y1) return 1;
      if (kind === 'channel') {
        const k = (x % size) / size;
        const tuft = (y + (Math.floor(x / size) & 1) * 6) % 13 === 0 ? 0.8 : 1;
        return k * size < 1 ? 1 - 0.55 * depth : (1 + depth * 0.24 * Math.sin(k * Math.PI)) * tuft;
      }
      const a = (((x + y) % size) + size) % size, b = (((x - y) % size) + size) % size;
      if (a === 0 || b === 0) return 1 - 0.52 * depth;
      const d = Math.min(a, size - a, b, size - b) / (size / 2);
      return 1 + depth * (0.26 * d - 0.06) + (a === 1 && b === size - 1 ? 0.2 : 0);
    });
  }

  // ------------------------------------------------------------------------------------------------------------ metal

  /** Mail: rows of rings, each row hung half a ring over. */
  mail(part: WearPart, where?: Where, paint: Paint = IRON): this {
    const s = this.seed;
    return this.lay(part, paint, where ?? null, (x, y) => {
      const row = Math.floor(y / 3), c = (x + (row & 1) * 2) % 4, r = y % 3;
      const ring = r === 0 ? (c === 1 || c === 2 ? 1.32 : 0.62) : r === 1 ? (c === 0 || c === 3 ? 1.0 : 0.3) : c === 1 || c === 2 ? 0.72 : 0.4;
      return ring * (0.9 + 0.22 * noise(x / 10, y / 9, 13, s) + (hash2(x >> 1, row, s) - 0.5) * 0.14);
    });
  }

  /** Beaten metal over a region: a soft sheen, a few dents and scratches. */
  plate(part: WearPart, where: Where | null, paint: Paint = STEEL, tone: Tone | number = 1): this {
    const s = this.seed;
    return this.lay(part, paint, where, (x, y, w, h) => {
      const k = typeof tone === 'number' ? tone : tone(x, y, w, h);
      const scratch = hash2(Math.floor((x + y * 2) / 9), y, s) > 0.965 ? 1.16 : 1;
      return k * (0.92 + 0.18 * noise(x / 13, y / 11, 10, s + 9)) * scratch;
    });
  }

  /** An edge where one plate laps another: a bright lip over a shadow, wherever `row` puts it (a row for each column). */
  lap(part: WearPart, row: (x: number) => number, where?: Where): this {
    return this.light(part, (x, y, w, h) => {
      if (where && !where(x, y, w, h)) return 1;
      const d = y - Math.round(row(x));
      return d === -1 ? 1.4 : d === 0 ? 0.36 : d === 1 ? 0.7 : 1;
    });
  }

  /** One rivet or stud: a lit head over its own shadow. (Touches only its own few texels: some coats carry hundreds.) */
  stud(part: WearPart, cx: number, cy: number, paint: Paint = GILT, big = false): this {
    const r = WEAR_RECTS[part], n = big ? 2 : 1, h = paint.hex ?? 0;
    const c = paint.dye ? [DYE_MEAN, DYE_MEAN, DYE_MEAN] : [lin(((h >> 16) & 255) / 255), lin(((h >> 8) & 255) / 255), lin((h & 255) / 255)];
    for (let y = 0; y <= n; y++) {
      for (let x = 0; x <= n; x++) {
        const px = part === 'body' ? (((cx + x) % r.w) + r.w) % r.w : cx + x, py = cy + y;
        if (px < 0 || px >= r.w || py < 0 || py >= r.h) continue;
        const i = (r.y + py) * WEAR_W + r.x + px;
        if (x < n && y < n) {
          this.base.set(c, i * 3); this.val[i] = x + y === 0 ? 1.5 : 1;
          this.mask[i * 3] = paint.dye === 1 ? 255 : 0; this.mask[i * 3 + 1] = paint.dye === 2 ? 255 : 0; this.mask[i * 3 + 2] = paint.metal ? 255 : 0;
        } else if (y === n ? x < n : y === 0) this.val[i] *= 0.5;
      }
    }
    return this;
  }

  /** A strap with a buckle, between two texels of a part. */
  strap(part: WearPart, x0: number, x1: number, y: number, h = 3, leather: Paint = LEATHER, buckle: Paint = STEEL): this {
    this.lay(part, leather, (x, yy) => x >= x0 && x < x1 && yy >= y && yy < y + h, (_x, yy) => (yy === y ? 1.3 : yy === y + h - 1 ? 0.65 : 1));
    const m = Math.round((x0 + x1) / 2);
    return this.lay(part, buckle, (x, yy) => x >= m - 2 && x < m + 2 && yy >= y - 1 && yy < y + h + 1 && !(x >= m - 1 && x < m + 1 && yy >= y && yy < y + h));
  }

  /** Cut-out cloth sewn on: a shape in another paint with a dark edge and thread along it. */
  applique(part: WearPart, inside: (x: number, y: number) => boolean, paint: Paint, weave: Weave = 'wool'): this {
    const edge = (x: number, y: number): boolean => !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    return this.cloth(part, paint, weave, (x, y) => inside(x, y)).light(part, (x, y) => (inside(x, y) && edge(x, y) ? ((x + y) % 3 === 0 ? 1.15 : 0.66) : 1));
  }

  /** The picture: sRGB colour (RGBA, opaque) and the masks (dye A, dye B, metal, 255). */
  finish(): { colour: Uint8Array; mask: Uint8Array } {
    const n = WEAR_W * WEAR_H;
    const colour = new Uint8Array(n * 4), mask = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = i % WEAR_W, y = (i / WEAR_W) | 0;
      // five tones to the doubling, dithered: flat enough to read as placed texels, fine enough for a fold to turn
      const stop = Math.log2(Math.max(0.12, Math.min(2.6, this.val[i])));
      const q = Math.floor(stop * 5 + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 * 0.7 + 0.15) / 5;
      const v = 2 ** q;
      for (let k = 0; k < 3; k++) {
        colour[i * 4 + k] = Math.max(0, Math.min(255, Math.round(srgb(Math.min(1, this.base[i * 3 + k] * v)) * 255)));
        mask[i * 4 + k] = this.mask[i * 3 + k];
      }
      colour[i * 4 + 3] = 255; mask[i * 4 + 3] = 255;
    }
    return { colour, mask };
  }
}
