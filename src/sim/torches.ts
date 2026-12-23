// Where the torches of a place stand (docs/HERO.md §Fire and light): on posts along its streets and before its great doors, in brackets
// on the inner face of its walls, in iron baskets on either side of its gates. After dark they are what it is lit by. Pure and
// deterministic, from the world and its buildings, like the flags (banners.ts), whose ground they keep clear of.
import { BUILDINGS, type BuildingKind } from '../content/types';
import { hash01 } from '../core/math';
import type { TorchForm } from '../core/view';
import { Ground, type Settlement, type WorldModel } from '../world/types';
import type { BannerSpot, Footing } from './banners';

export interface TorchSpot { form: TorchForm; x: number; z: number; yaw: number }

/** Metres between two along a street, and how many streets of each kind of place may have. */
const PLAN: Record<Settlement['kind'], { gap: number; street: number }> = {
  city: { gap: 17, street: 64 }, town: { gap: 19, street: 34 }, castle: { gap: 16, street: 10 }, village: { gap: 24, street: 12 }, hamlet: { gap: 28, street: 4 },
  abbey: { gap: 24, street: 4 }, priory: { gap: 24, street: 3 }, nunnery: { gap: 24, street: 3 },
};
/** Buildings with a torch by the door, and whether by both its sides. */
const DOORS: Partial<Record<BuildingKind, 1 | 2>> = {
  tavern: 1, alehouse: 1, smithy: 1, barracks: 2, great_hall: 2, palace: 2, keep_stone: 2, manor_house: 2, market_hall: 2, guildhall: 1, church: 1, cathedral: 2, abbey_church: 1, stable: 1,
};
const WAY = new Set<number>([Ground.Road, Ground.Path, Ground.Field]);
const APART = 6;
/** Half the thickness of a curtain wall: its inner face (assets/buildings/recipes/defence.ts curtainWall). */
const WALL_BACK = 1.5;

export function torchSpots(world: WorldModel, s: Settlement, buildings: readonly Footing[], flags: readonly BannerSpot[] = []): TorchSpot[] {
  const plan = PLAN[s.kind];
  const out: TorchSpot[] = [];
  const local = (b: Footing, lx: number, lz: number): { x: number; z: number } => {
    const c = Math.cos(b.rot), n = Math.sin(b.rot);
    return { x: b.x + lx * c + lz * n, z: b.z - lx * n + lz * c };
  };
  const fits = (x: number, z: number, room: number, apart: number): boolean => {
    if (x < 2 || z < 2 || x > world.size - 2 || z > world.size - 2) return false;
    if (WAY.has(world.groundAt(x, z)) || world.waterSurfaceAt(x, z) !== null) return false;
    const y = world.heightAt(x, z);
    if (Math.abs(world.heightAt(x + 0.7, z) - y) > 0.6 || Math.abs(world.heightAt(x, z + 0.7) - y) > 0.6) return false;
    for (const o of out) if (Math.hypot(o.x - x, o.z - z) < apart) return false;
    for (const o of flags) if (Math.hypot(o.x - x, o.z - z) < 1.3) return false;
    for (const b of buildings) {
      const def = BUILDINGS[b.kind];
      if (!def) continue;
      const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot), n = Math.sin(b.rot);
      if (Math.abs(dx * c - dz * n) < def.w / 2 + room && Math.abs(dx * n + dz * c) < def.d / 2 + room) return false;
    }
    return true;
  };
  const put = (form: TorchForm, x: number, z: number, yaw: number, room = 0.35, apart = APART): boolean => {
    if (!fits(x, z, room, apart)) return false;
    out.push({ form, x, z, yaw });
    return true;
  };

  let wall = 0;
  for (const b of buildings) {
    const def = BUILDINGS[b.kind];
    if (!def) continue;
    // the walls: every other length has one on its inner face (never by a stair, whose lengths these are not)
    if (b.kind === 'wall') {
      if (wall++ % 2 === 0) { const p = local(b, 0, -WALL_BACK); out.push({ form: 'wall', x: p.x, z: p.z, yaw: b.rot + Math.PI }); }
      continue;
    }
    if (b.kind === 'gatehouse') {
      for (const end of [1, -1]) for (const side of [-1, 1]) { const p = local(b, side * 2.7, end * (def.d / 2 + 0.7)); out.push({ form: 'basket', x: p.x, z: p.z, yaw: b.rot }); }
      continue;
    }
    const n = DOORS[b.kind];
    if (!n) continue;
    for (const side of n === 2 ? [-1, 1] : [hash01(Math.round(b.x * 3 + b.z), 5) < 0.5 ? -1 : 1]) {
      const wide = b.kind === 'palace' || b.kind === 'keep_stone' ? 3.2 : Math.min(2.2, def.w / 2 - 0.4);
      for (const ahead of [0.9, 1.7, 2.8]) {
        const p = local(b, side * wide, def.d / 2 + ahead);
        if (put(b.kind === 'palace' || b.kind === 'keep_stone' ? 'basket' : 'post', p.x, p.z, b.rot, 0.3, 2.5)) break;
      }
    }
  }

  // along the streets, one side and then the other, from the middle out
  const R = s.radius * 0.96;
  const street: Array<{ x: number; z: number; tx: number; tz: number; w: number; d: number }> = [];
  for (const rd of world.roads) {
    if (rd.width < 1.2) continue;
    let along = plan.gap * 0.4;
    for (let i = 0; i < rd.points.length - 1; i++) {
      const a = rd.points[i], b = rd.points[i + 1];
      if (Math.min(a.x, b.x) > s.x + R || Math.max(a.x, b.x) < s.x - R || Math.min(a.z, b.z) > s.z + R || Math.max(a.z, b.z) < s.z - R) continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.01) continue;
      const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
      for (; along < len; along += plan.gap) {
        const x = a.x + tx * along, z = a.z + tz * along, d = Math.hypot(x - s.x, z - s.z);
        if (d < R) street.push({ x, z, tx, tz, w: rd.width, d });
      }
      along -= len;
    }
  }
  street.sort((p, q) => p.d - q.d || p.x - q.x);
  let lit = 0;
  for (const m of street) {
    if (lit >= plan.street) break;
    const side = lit % 2 ? -1 : 1;
    search: for (const o of [side, -side]) for (const off of [0.9, 1.6, 2.5]) {
      const k = o * (m.w / 2 + off);
      if (put('post', m.x + m.tz * k, m.z - m.tx * k, Math.atan2(-m.tz * o, m.tx * o), 0.3, plan.gap * 0.62)) { lit++; break search; }
    }
  }
  return out;
}
