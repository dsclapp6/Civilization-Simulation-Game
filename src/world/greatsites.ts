// Where the great cities stand (`WorldGenOptions.greatCities`, docs/WAR.md §The great cities): a few on the water with their walls down to
// the shore, one cut into the side of a mountain, the rest on the plain. The mountain city's ground is a level shelf: the hill above it is
// cut back in high steps of bare rock, and a gentle ramp runs down from its front.
import { hash01 } from '../core/math';
import * as G from './grid';
import { onWorldSize } from './types';
import { Biome } from './types';
import type { GenState } from './state';

let { CELL, N, NN } = G;
onWorldSize(() => { ({ CELL, N, NN } = G); });
const cx = (k: number): number => ((k % N) + 0.5) * CELL;
const cz = (k: number): number => (Math.floor(k / N) + 0.5) * CELL;

/** A level shelf cut into a hillside. */
export interface Shelf { x: number; z: number; r: number; level: number; seed: number }

/** How wide the shelf is: a broad land's cities need more of it. */
export function shelfRadius(s: GenState): number { return s.opts.broad ? 410 : 330; }

/** How far beyond its rim a shelf can still reshape the ground (m). */
export const SHELF_REACH = 170;
/** The cut rock goes up in steps: so high, then a ledge so wide (m). */
const STEP_UP = 26, LEDGE = 7, STEEP = 4.6;
/** The fill in front runs down at this rate. */
const RAMP = 0.3;

/** The rim at an angle: not a drawn circle. */
function rim(s: Shelf, a: number): number {
  return s.r * (1 + 0.05 * Math.sin(a * 3 + s.seed) + 0.035 * Math.sin(a * 5 + s.seed * 2.1) + 0.02 * Math.sin(a * 11 + s.seed * 0.7));
}

/** How high the cut face stands `e` metres behind the rim. */
function face(e: number): number {
  const run = STEP_UP / STEEP + LEDGE;
  const n = Math.floor(e / run), left = e - n * run;
  return n * STEP_UP + Math.min(STEP_UP, left * STEEP);
}

/** The ground at a point once the shelf is cut, given the ground that was there. */
export function cutHeight(s: Shelf, x: number, z: number, natural: number): number {
  const dx = x - s.x, dz = z - s.z, d2 = dx * dx + dz * dz;
  if (d2 > (s.r * 1.12 + SHELF_REACH) ** 2) return natural;
  const d = Math.sqrt(d2), e = d - rim(s, Math.atan2(dz, dx));
  if (e <= 0) return s.level;
  if (natural > s.level) return Math.min(natural, s.level + face(e));
  return Math.max(natural, s.level - RAMP * e);
}

/** True on the shelf itself. */
export function onShelf(s: Shelf, x: number, z: number): boolean {
  const dx = x - s.x, dz = z - s.z;
  return Math.hypot(dx, dz) <= rim(s, Math.atan2(dz, dx));
}

function at(a: ArrayLike<number>, x: number, z: number): number {
  const i = Math.max(0, Math.min(N - 1, Math.floor(x / CELL))), j = Math.max(0, Math.min(N - 1, Math.floor(z / CELL)));
  return a[j * N + i];
}

interface Found { cell: number; score: number }

/** The best shore for a city within `reach` of a point: level ground close to the sea, a lake or a great river, most of the circle dry. */
export function shoreNear(s: GenState, x0: number, z0: number, reach: number, riverNear: Float32Array, lakeDist: Float32Array, clear: (x: number, z: number) => boolean): Found | null {
  let best: Found | null = null;
  const { mainland, height, slope, biome, coastDist, water } = s;
  for (let k = 0; k < NN; k++) {
    if ((k & 1) !== 0 || ((k / N) & 1) !== 0 || !mainland[k] || water[k] !== 0 || slope[k] > 0.06 || height[k] > 60) continue;
    const b = biome[k];
    if (b === Biome.Marsh || b === Biome.Beach) continue;
    const x = cx(k), z = cz(k), d = Math.hypot(x - x0, z - z0);
    if (d > reach) continue;
    const open = Math.min(coastDist[k], lakeDist[k]);
    const river = riverNear[k] >= 15 && s.waterDist[k] > 60 && s.waterDist[k] < 190;
    if (!(open >= 130 && open <= 235) && !river) continue;
    if (!clear(x, z)) continue;
    // most of the circle must be ground to build on, level and dry
    let dry = 0, all = 0, wet = 0;
    for (let q = 0; q < 24; q++) for (const r of [110, 200, 290]) {
      const a = (q / 24) * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r;
      all++;
      if (at(water, X, Z) !== 0 || at(coastDist, X, Z) <= 0) wet++;
      else if (at(slope, X, Z) < 0.12) dry++;
    }
    if (dry < all * 0.6 || wet < all * 0.06) continue;
    const score = 1.4 * (dry / all) + (open <= 235 ? 0.5 : 0) + 0.4 * (s.fertility[k] / 255) - 0.5 * (s.forest[k] / 255) - d / 5200 + 0.1 * hash01(k, 31, 4);
    if (!best || score > best.score) best = { cell: k, score };
  }
  return best;
}

/** The best mountainside for a city within `reach` of a point: a wall of rock to cut into behind, a way up from open ground in front. */
export function mountainNear(s: GenState, x0: number, z0: number, reach: number, lakeDist: Float32Array, clear: (x: number, z: number) => boolean): (Found & { level: number }) | null {
  let best: (Found & { level: number }) | null = null;
  const r = shelfRadius(s);
  const { mainland, height, coastDist, waterDist } = s;
  for (let k = 0; k < NN; k++) {
    if (k % N % 3 !== 0 || ((k / N) | 0) % 3 !== 0 || !mainland[k] || height[k] < 50 || height[k] > 520 || waterDist[k] < 430 || coastDist[k] < 700 || lakeDist[k] < 520) continue;
    const x = cx(k), z = cz(k), d = Math.hypot(x - x0, z - z0);
    if (d > reach || !clear(x, z)) continue;
    // the front: the lowest way out; the ground of the city lies level with its lip
    let front = 0, low = Infinity;
    const ring = new Array<number>(16);
    for (let q = 0; q < 16; q++) {
      const a = (q / 16) * Math.PI * 2;
      ring[q] = at(height, x + Math.cos(a) * r, z + Math.sin(a) * r);
      if (ring[q] < low) { low = ring[q]; front = q; }
    }
    const fa = (front / 16) * Math.PI * 2;
    const level = Math.max(low + 4, (low + at(height, x + Math.cos(fa) * 200, z + Math.sin(fa) * 200)) / 2);
    const out = at(height, x + Math.cos(fa) * (r + 470), z + Math.sin(fa) * (r + 470));
    if (Math.abs(level - out) / 470 > 0.24) continue;
    let walls = 0, high = 0, falls = 0;
    for (let q = 0; q < 16; q++) {
      const a = (q / 16) * Math.PI * 2, back = at(height, x + Math.cos(a) * (r + 100), z + Math.sin(a) * (r + 100)) - level;
      if (back > 30) walls++;
      if (back > high) high = back;
      if (ring[q] < level - 22) falls++;
    }
    if (walls < 4 || high < 55 || high > 260 || falls > 2) continue;
    const score = walls * 0.09 + Math.min(high, 150) / 150 - falls * 0.15 - d / 9000 + 0.05 * hash01(k, 37, 4);
    if (!best || score > best.score) best = { cell: k, score, level };
  }
  return best;
}

/** Cuts the shelf into the macro grids (the fine ground is cut in terrainmodel.ts): heights, slopes, no wood on the shelf or the bare faces. */
export function cutShelf(s: GenState, shelf: Shelf): void {
  s.natural ??= s.height.slice();
  s.shelves.push(shelf);
  const R = shelf.r * 1.12 + SHELF_REACH + CELL * 2;
  const i0 = Math.max(1, Math.floor((shelf.x - R) / CELL)), i1 = Math.min(N - 2, Math.ceil((shelf.x + R) / CELL));
  const j0 = Math.max(1, Math.floor((shelf.z - R) / CELL)), j1 = Math.min(N - 2, Math.ceil((shelf.z + R) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i;
    s.height[k] = cutHeight(shelf, cx(k), cz(k), s.height[k]);
  }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i, x = cx(k), z = cz(k);
    const sl = Math.hypot(s.height[k + 1] - s.height[k - 1], s.height[k + N] - s.height[k - N]) / (2 * CELL);
    const on = onShelf(shelf, x, z);
    s.slope[k] = on && Math.hypot(x - shelf.x, z - shelf.z) < shelf.r - CELL ? 0.005 : sl;
    if (on) { s.forest[k] = 0; if (s.biome[k] !== Biome.Snow) s.biome[k] = Biome.Upland; s.fertility[k] = Math.min(s.fertility[k], 90); }
    else if (Math.abs(s.natural[k] - s.height[k]) > 3 && s.height[k] > shelf.level) { s.forest[k] = 0; s.biome[k] = Biome.Mountain; }
  }
}
