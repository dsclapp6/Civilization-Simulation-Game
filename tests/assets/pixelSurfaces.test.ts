import { describe, expect, it } from 'vitest';
import { PIXEL_KEYS, PIXEL_TILE, mulberry32, paintPixelSurfaces } from '../../src/assets/core/pixelSurfaces';
import { SURF, SURF_COUNT, pixelLayerParams } from '../../src/assets/core/surfaceTextures';
import { PALETTE } from '../../src/assets/palette';
import { computeAtmosphere, createAtmosphereState, gradePixelLook, PIXEL_LIGHT, type AtmosphereInput } from '../../src/render/sky/atmosphere';
import { daylight } from '../../src/core/time';
import { readSettings } from '../../src/app/settings';
import { newProfile } from '../../src/sim/legacy';

const S = PIXEL_TILE;
const set = paintPixelSurfaces();
const lum = (layer: number, x: number, y: number): number => {
  const o = (layer * S * S + (((y % S) + S) % S) * S + (((x % S) + S) % S)) * 4;
  return 0.2126 * set.alb[o] + 0.7152 * set.alb[o + 1] + 0.0722 * set.alb[o + 2];
};

describe('pixel surface textures', () => {
  it('has one layer for every surface, in the order of the photo set', () => {
    expect(PIXEL_KEYS.length).toBe(SURF_COUNT);
    PIXEL_KEYS.forEach((k, i) => expect(SURF[k]).toBe(i));
    expect(set.alb.length).toBe(S * S * 4 * SURF_COUNT);
    expect(set.nor.length).toBe(S * S * 2 * SURF_COUNT);
  });

  it('paints the same bytes every time (a seeded generator)', () => {
    const again = paintPixelSurfaces();
    expect(Buffer.from(again.alb).equals(Buffer.from(set.alb))).toBe(true);
    expect(Buffer.from(again.nor).equals(Buffer.from(set.nor))).toBe(true);
    const a = mulberry32(42), b = mulberry32(42);
    for (let i = 0; i < 5; i++) expect(a()).toBe(b());
  });

  it('wraps without a seam: the step across the tile edge is no harder than the hardest step inside it', () => {
    // the step between column (or row) a and a + 1, summed down the tile; a course or a joint may fall on the edge
    // (it is part of the pattern), but the edge must not be a new, harder line than any the tile already has
    const stepX = (L: number, a: number): number => { let s = 0; for (let k = 0; k < S; k++) s += Math.abs(lum(L, a, k) - lum(L, a + 1, k)); return s; };
    const stepY = (L: number, a: number): number => { let s = 0; for (let k = 0; k < S; k++) s += Math.abs(lum(L, k, a) - lum(L, k, a + 1)); return s; };
    for (let L = 0; L < SURF_COUNT; L++) {
      let maxX = 0, maxY = 0;
      for (let a = 0; a < S - 1; a++) { maxX = Math.max(maxX, stepX(L, a)); maxY = Math.max(maxY, stepY(L, a)); }
      // (in a random pattern the edge is one more sample and may be the largest by a little; a true seam stands far above)
      expect(stepX(L, S - 1), `${PIXEL_KEYS[L]} x`).toBeLessThanOrEqual(maxX * 1.3 + 1);
      expect(stepY(L, S - 1), `${PIXEL_KEYS[L]} y`).toBeLessThanOrEqual(maxY * 1.3 + 1);
    }
  });

  it('gives every layer a visible pattern and a sane relief', () => {
    for (const [L, info] of set.layers.entries()) {
      expect(info.contrast, info.key).toBeGreaterThan(0.02);
      expect(info.contrast, info.key).toBeLessThan(2);
      expect(info.mean.every((c) => c > 0 && c < 1), info.key).toBe(true);
      for (let i = 0; i < S * S; i++) {
        const nx = set.nor[(L * S * S + i) * 2] / 127.5 - 1, ny = set.nor[(L * S * S + i) * 2 + 1] / 127.5 - 1;
        expect(nx * nx + ny * ny).toBeLessThan(1.02);
      }
    }
  });

  it('turns into finite shader parameters, tiles a metre or more on the ground', () => {
    const p = pixelLayerParams();
    expect(p.params.length).toBe(SURF_COUNT);
    for (const v of [...p.params, ...p.mean]) expect([v.x, v.y, v.z, v.w].every(Number.isFinite)).toBe(true);
    for (const k of ['grass', 'soil', 'cobble', 'rock'] as const) expect(1 / p.params[SURF[k]].x).toBeGreaterThanOrEqual(1);
  });

  it('paints in a few flat tones with dark joints, and the shaders keep the whole pattern', () => {
    const p = pixelLayerParams();
    for (const [L, info] of set.layers.entries()) {
      // nothing is toned down: the pattern is applied as painted
      expect(p.params[L].y, info.key).toBeCloseTo(info.albedo, 5);
      // a handful of brightness levels (tints such as moss and dry stems aside), not a smooth gradient
      const levels = new Set<number>();
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) levels.add(Math.round(lum(L, x, y)));
      expect(levels.size, info.key).toBeLessThan(24);
    }
    // joints, cracks and the shadows under overlaps go deep (under half the tile's mean brightness)
    for (const k of ['cobble', 'stone', 'rock', 'thatch', 'slate', 'tiles', 'planks', 'bark'] as const) {
      const L = SURF[k];
      let min = 255, sum = 0;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = lum(L, x, y); min = Math.min(min, v); sum += v; }
      expect(min / (sum / (S * S)), k).toBeLessThan(0.5);
    }
  });

  it('keeps every world surface at 16 to 24 texels a metre (cloth and leather on people are finer)', () => {
    for (const info of set.layers) {
      if (info.key === 'linen' || info.key === 'wool' || info.key === 'leather' || info.key === 'sand') continue;
      const tpm = S / info.metres;
      expect(tpm, info.key).toBeGreaterThanOrEqual(16);
      expect(tpm, info.key).toBeLessThanOrEqual(24);
    }
  });
});

describe('the pixel look\'s light', () => {
  const base = (dayFraction: number): AtmosphereInput => ({ dayFraction, season: 1, seasonProgress: 0.2, absDay: 20, cloud: 0, rain: 0, snow: 0, fog: 0 });

  it('warms the noon sun, cools the shade and thickens the air', () => {
    const plain = computeAtmosphere(base(0.5), PALETTE, createAtmosphereState());
    const graded = gradePixelLook(computeAtmosphere(base(0.5), PALETTE, createAtmosphereState()));
    expect(graded.lightColor.r / graded.lightColor.b).toBeGreaterThan(plain.lightColor.r / plain.lightColor.b);
    expect(graded.hemiSky.b / graded.hemiSky.r).toBeGreaterThan(plain.hemiSky.b / plain.hemiSky.r);
    expect(graded.fogDensity).toBeGreaterThan(plain.fogDensity * 1.3);
  });

  it('keeps the sun low all day, so shadows fall long', () => {
    for (const season of [0, 1, 2, 3] as const) {
      const a = gradePixelLook(computeAtmosphere({ ...base(0.5), season }, PALETTE, createAtmosphereState()));
      const elev = Math.asin(a.sunDir.y);
      expect(elev, `season ${season}`).toBeGreaterThan(0.3);
      expect(elev, `season ${season}`).toBeLessThanOrEqual(PIXEL_LIGHT.sunCap + 1e-6);
      // the key light follows the disc
      expect(a.lightDir.y).toBeLessThan(Math.sin(PIXEL_LIGHT.sunCap) + 0.02);
    }
    // dawn is hardly moved
    const d = daylight(1);
    const plain = computeAtmosphere(base(d.sunrise + 0.02), PALETTE, createAtmosphereState());
    const graded = gradePixelLook(computeAtmosphere(base(d.sunrise + 0.02), PALETTE, createAtmosphereState()));
    expect(Math.abs(graded.sunDir.y - plain.sunDir.y)).toBeLessThan(0.02);
  });

  it('leaves the shaded side deep: far less sky light and fill against the sun than the photo look', () => {
    const plain = computeAtmosphere(base(0.5), PALETTE, createAtmosphereState());
    const graded = gradePixelLook(computeAtmosphere(base(0.5), PALETTE, createAtmosphereState()));
    const lum = (c: { r: number; g: number; b: number }): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    // irradiance on a wall turned away from the sun, against flat ground in the sun (as in tests/render/atmosphere.test.ts)
    const ratio = (a: typeof plain): number => {
      const shade = a.hemiIntensity * 0.5 * (lum(a.hemiSky) + lum(a.hemiGround)) + a.fillIntensity * lum(a.fillColor) * Math.hypot(a.fillDir.x, a.fillDir.z);
      return shade / (a.lightIntensity * lum(a.lightColor) * a.lightDir.y + a.hemiIntensity * lum(a.hemiSky));
    };
    expect(ratio(graded)).toBeLessThan(ratio(plain) * 0.6);
    expect(ratio(graded)).toBeGreaterThan(0.03);
  });

  it('leaves the night alone', () => {
    const plain = computeAtmosphere(base(0.02), PALETTE, createAtmosphereState());
    const graded = gradePixelLook(computeAtmosphere(base(0.02), PALETTE, createAtmosphereState()));
    expect(graded.lightColor.getHex()).toBe(plain.lightColor.getHex());
    expect(graded.fogDensity).toBeCloseTo(plain.fogDensity, 9);
  });
});

describe('look settings', () => {
  it('the realistic look is the default, an old profile is moved to it once, and a choice after that is kept', () => {
    const fresh = readSettings(newProfile());
    expect(fresh.pixelTextures).toBe(false);
    expect(fresh.keysTurn).toBe(true);
    const p = newProfile();
    p.settings = { pixelTextures: true, keysTurn: false, thirdPersonDefault: true };
    expect(readSettings(p).pixelTextures).toBe(false);
    p.settings = { ...p.settings, realisticDefault: true };
    const s = readSettings(p);
    expect(s.pixelTextures).toBe(true);
    expect(s.keysTurn).toBe(false);
  });
});
