// Paints the game's own outfits (recipes.ts) into the sheet the game loads, or a dyed contact sheet to look at (docs/OUTFITS.md).
//   npx tsx tools/outfits/paint.ts                                   writes public/outfits/own.json, own_colour.png, own_mask.png
//   npx tsx tools/outfits/paint.ts --look out.png [--only tunic,plate] [--scale 3] [--a 8a3a2a] [--b d9b84a]
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { BELT_ROW, DYE_MEAN, WEAR_H, WEAR_RECTS, WEAR_W } from '../../src/assets/characters/outfit/layout';
import { OutfitPainter } from './painter';
import { encodePng } from './png';
import { RECIPES, type Recipe } from './recipes';

const COLS = 8;
/** One recipe's picture. The seed goes with the name, so adding a recipe does not repaint the others. */
export function paintRecipe(r: Recipe): { colour: Uint8Array; mask: Uint8Array } {
  let seed = 7;
  for (const c of r.name) seed = (seed * 31 + c.charCodeAt(0)) % 9973;
  return r.paint(new OutfitPainter(seed)).finish();
}

/** The whole sheet: COLS pictures to a row, in RECIPES order. */
export function ownSheet(): { w: number; h: number; colour: Uint8Array; mask: Uint8Array; meta: object } {
  const w = COLS * WEAR_W, h = Math.ceil(RECIPES.length / COLS) * WEAR_H;
  const colour = new Uint8Array(w * h * 3), mask = new Uint8Array(w * h * 3);
  RECIPES.forEach((r, i) => {
    const p = paintRecipe(r), x0 = (i % COLS) * WEAR_W, y0 = Math.floor(i / COLS) * WEAR_H;
    for (let t = 0; t < WEAR_W * WEAR_H; t++) {
      const o = ((y0 + Math.floor(t / WEAR_W)) * w + x0 + (t % WEAR_W)) * 3;
      for (let k = 0; k < 3; k++) { colour[o + k] = p.colour[t * 4 + k]; mask[o + k] = p.mask[t * 4 + k]; }
    }
  });
  const rects = Object.fromEntries(Object.entries(WEAR_RECTS).map(([k, r]) => [k, [r.x, r.y, r.w, r.h]]));
  return { w, h, colour, mask, meta: { licence: 'original to this game, see CREDITS.md', width: WEAR_W, height: WEAR_H, columns: COLS, belt: BELT_ROW, rects, layers: RECIPES.map((r) => r.name) } };
}

function contactSheet(file: string, only: string[], scale: number, a: string, b: string): void {
  const lin = (s: number): number => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  const srgb = (l: number): number => Math.max(0, Math.min(255, Math.round((l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055) * 255)));
  const dye = [a, b].map((s) => [0, 2, 4].map((i) => lin(parseInt(s.slice(i, i + 2), 16) / 255)));
  const list = RECIPES.filter((r) => only.length === 0 || only.some((o) => r.name.includes(o)));
  const cw = WEAR_W * scale + 6, ch = WEAR_H * scale + 6;
  const cols = Math.min(list.length, Math.max(1, Math.floor(1900 / cw)));
  const w = cols * cw, h = Math.ceil(list.length / cols) * ch, px = new Uint8Array(w * h * 3).fill(40);
  list.forEach((r, n) => {
    const { colour, mask } = paintRecipe(r), x0 = (n % cols) * cw, y0 = Math.floor(n / cols) * ch;
    for (let y = 0; y < WEAR_H; y++) for (let x = 0; x < WEAR_W; x++) {
      const s = (y * WEAR_W + x) * 4, d = mask[s] ? dye[0] : mask[s + 1] ? dye[1] : null;
      const c = [0, 1, 2].map((k) => (d ? srgb((lin(colour[s + k] / 255) / DYE_MEAN) * d[k]) : colour[s + k]));
      for (let yy = 0; yy < scale; yy++) for (let xx = 0; xx < scale; xx++) px.set(c, ((y0 + y * scale + yy) * w + x0 + x * scale + xx) * 3);
    }
  });
  writeFileSync(file, encodePng(w, h, px));
  console.log(`${file}: ${list.map((r) => r.name).join(' ')}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (name: string, d: string): string => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : d; };
  const t0 = performance.now(), look = arg('look', '');
  if (look) contactSheet(look, arg('only', '').split(',').filter(Boolean), Number(arg('scale', '2')), arg('a', '8a3a2a'), arg('b', 'd9b84a'));
  else {
    const s = ownSheet(), dir = fileURLToPath(new URL('../../public/outfits/', import.meta.url));
    writeFileSync(`${dir}own_colour.png`, encodePng(s.w, s.h, s.colour));
    writeFileSync(`${dir}own_mask.png`, encodePng(s.w, s.h, s.mask));
    writeFileSync(`${dir}own.json`, `${JSON.stringify(s.meta, null, 1)}\n`);
    console.log(`${RECIPES.length} outfits into ${dir}`);
  }
  console.log(`${Math.round(performance.now() - t0)} ms`);
}
