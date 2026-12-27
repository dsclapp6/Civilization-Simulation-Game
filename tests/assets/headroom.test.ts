// Nobody's head goes through a roof (docs/INTERIORS.md §Headroom), and nothing hangs in the air: the inside of every kind of building
// is measured from its floors up to the first thing overhead, and every piece of a model stands on, hangs from or is fixed to another.
import { describe, expect, it } from 'vitest';
import { BUILDINGS, type BuildingKind } from '../../src/content/types';
import type { CultureId } from '../../src/core/domain';
import { interiorPlan } from '../../src/assets/interiors/plan';
import { buildInterior } from '../../src/assets/interiors/model';
import { normalizeRequest, runRecipe } from '../../src/assets/buildings/index';
import { Layer, type MeshBuilder } from '../../src/assets/core/builder';
import { floating, say } from './floating';

const CULTURES: CultureId[] = ['anglo', 'norse', 'franc', 'teuton', 'gael', 'cymric'];
const out = process.env.SCAN;

/** Height of the first thing over (x, z) above y. */
function over(meshes: Array<{ b: MeshBuilder; skip?: (t: number) => boolean }>, pts: Array<{ x: number; z: number; y: number; up: number }>): void {
  for (const { b, skip } of meshes) {
    const P = b.pos;
    for (let t = 0; t < b.triCount; t++) {
      if (skip?.(t)) continue;
      const o = t * 9;
      const ax = P[o], ay = P[o + 1], az = P[o + 2], bx = P[o + 3], by = P[o + 4], bz = P[o + 5], cx = P[o + 6], cy = P[o + 7], cz = P[o + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-7) continue;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz), top = Math.max(ay, by, cy);
      for (const p of pts) {
        if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1 || top < p.y + 1.15) continue;
        const u = ((bz - cz) * (p.x - cx) + (cx - bx) * (p.z - cz)) / d, v = ((cz - az) * (p.x - cx) + (ax - cx) * (p.z - cz)) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const h = u * ay + v * by + (1 - u - v) * cy - p.y;
        if (h > 1.15 && h < p.up) p.up = h;
      }
    }
  }
}

export function lowPlaces(kind: BuildingKind, lv: number, c: CultureId): Array<{ room: string; share: number; min: number; pts: string[] }> {
  const p = interiorPlan(kind, lv, c, 0);
  if (!p) return [];
  const shell = runRecipe(normalizeRequest({ kind, level: lv, culture: c, seed: 0, doorLeaves: false })).b;
  const im = buildInterior(p);
  const res: Array<{ room: string; share: number; min: number; pts: string[] }> = [];
  for (const r of p.rooms) {
    const pts: Array<{ x: number; z: number; y: number; up: number }> = [];
    for (let x = r.x0 + 0.3; x <= r.x1 - 0.3; x += 0.4) for (let z = r.z0 + 0.3; z <= r.z1 - 0.3; z += 0.4) {
      if (p.solids.some((q) => x > q.x0 - 0.25 && x < q.x1 + 0.25 && z > q.z0 - 0.25 && z < q.z1 + 0.25 && q.y0 < r.y + 1.7 && q.y1 > r.y + 0.3)) continue;
      if (p.furniture.some((f) => Math.abs(f.y - r.y) < 1 && Math.hypot(f.x - x, f.z - z) < Math.hypot(f.w, f.d) / 2 + 0.2)) continue;
      if (p.stairs.some((s) => x > s.x0 - 0.4 && x < s.x1 + 0.4 && z > s.z0 - 0.4 && z < s.z1 + 0.4)) continue;
      pts.push({ x, z, y: r.y, up: 99 });
    }
    if (!pts.length || (kind as string) === 'pigsty') continue; // (the pigs' own)
    over([{ b: shell, skip: (t) => shell.tLayer[t] === Layer.RoofFrame }, { b: im.body }], pts);
    const low = pts.filter((q) => q.up < 1.9);
    if (low.length) res.push({ room: r.name, share: low.length / pts.length, min: Math.min(...low.map((q) => q.up)), pts: low.map((q) => `${q.x.toFixed(1)},${q.z.toFixed(1)}:${q.up.toFixed(2)}`) });
  }
  return res;
}

const HOMES: BuildingKind[] = ['hovel', 'cottage', 'longhouse', 'townhouse', 'manor_house', 'tavern', 'alehouse', 'smithy', 'church'];

describe('headroom', () => {
  it('a man stands upright in every room he can enter', async () => {
    const lines: string[] = [], bad: string[] = [];
    for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) for (const c of CULTURES) for (let lv = 1; lv <= BUILDINGS[kind].maxLevel; lv++) {
      for (const q of lowPlaces(kind, lv, c)) {
        const say = `${kind}${lv} ${c} ${q.room} ${(q.share * 100).toFixed(0)}% min ${q.min.toFixed(2)}`;
        lines.push(say);
        // (a post, the eave of a porch or a table's edge is passed by; a room under a roof too low for him is not. The leads of a
        // gatehouse have their own hood over the stair)
        if (q.share > 0.12 && kind !== 'gatehouse') bad.push(say);
      }
    }
    if (out) (await import('node:fs')).writeFileSync(out, lines.join('\n'));
    expect(bad).toEqual([]);
  }, 300000);
});

describe('nothing hangs in the air', () => {
  it('no candle, cross or shelf floats at eye level in a house', () => {
    const bad: string[] = [];
    for (const kind of HOMES) {
      const p = interiorPlan(kind, BUILDINGS[kind].maxLevel, 'cymric', 0)!;
      const m = buildInterior(p), y0 = p.levels[0].y;
      for (const l of floating([m.body, m.glow], y0 + 0.12)) if (l.w < 1.5 && l.d < 1.5 && !p.windows.some((w) => Math.hypot(w.x - l.x, w.z - l.z) < 1)) bad.push(`${kind} ${say(l)}`);
      // a candle stands on something, or in its chandelier
      for (const l of p.lights) if (l.kind === 'candle') {
        const on = p.furniture.some((f) => (f.kind === 'chandelier' || f.kind === 'altar' || Math.abs(f.y + f.h - (l.y - 0.36)) < 0.15) && Math.hypot(f.x - l.x, f.z - l.z) < Math.max(f.w, f.d) / 2 + 0.1);
        if (!on) bad.push(`${kind} candle at ${l.x.toFixed(1)},${l.y.toFixed(2)},${l.z.toFixed(1)}`);
      }
    }
    expect(bad).toEqual([]);
  }, 60000);
});
