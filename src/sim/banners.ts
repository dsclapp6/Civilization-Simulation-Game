// The lord's flags in every place (docs/OUTFITS.md §Flags and livery): his standard on a tall pole at the green, a pair of
// hanging banners where each road comes in, more along the street and two before his hall. Pure and deterministic: where they
// stand follows from the world and its buildings; whose arms they bear is asked of heraldry.ts by the caller.
import { BUILDINGS, type BuildingKind } from '../content/types';
import { hash01 } from '../core/math';
import type { BannerForm } from '../core/view';
import { Ground, type Road, type Settlement, type WorldModel } from '../world/types';

export interface BannerSpot { form: BannerForm; x: number; z: number; yaw: number }
export interface Footing { kind: BuildingKind; x: number; z: number; rot: number }

/** Road mouths and street banners a place gets, by its kind. */
const PLAN: Record<Settlement['kind'], { mouths: number; street: number; hall: boolean }> = {
  city: { mouths: 6, street: 18, hall: true }, town: { mouths: 4, street: 10, hall: true }, castle: { mouths: 1, street: 2, hall: true },
  village: { mouths: 3, street: 5, hall: true }, hamlet: { mouths: 2, street: 1, hall: true },
  abbey: { mouths: 1, street: 0, hall: false }, priory: { mouths: 1, street: 0, hall: false }, nunnery: { mouths: 1, street: 0, hall: false },
};
const HALLS: readonly BuildingKind[] = ['manor_house', 'palace', 'great_hall', 'keep_stone', 'motte'];
/** Metres between two poles at the least, and between two banners along a street. */
const APART = 5, STREET = 26;
const WAY = new Set<number>([Ground.Road, Ground.Path, Ground.Field]);

export function bannerSpots(world: WorldModel, s: Settlement, buildings: readonly Footing[]): BannerSpot[] {
  const plan = PLAN[s.kind];
  const out: BannerSpot[] = [];
  const fits = (x: number, z: number, room: number, apart = APART): boolean => {
    if (x < 2 || z < 2 || x > world.size - 2 || z > world.size - 2) return false;
    if (WAY.has(world.groundAt(x, z)) || world.waterSurfaceAt(x, z) !== null) return false;
    const y = world.heightAt(x, z);
    if (Math.abs(world.heightAt(x + 0.7, z) - y) > 0.45 || Math.abs(world.heightAt(x, z + 0.7) - y) > 0.45) return false;
    for (const o of out) if (Math.hypot(o.x - x, o.z - z) < apart) return false;
    for (const b of buildings) {
      const def = BUILDINGS[b.kind];
      if (!def) continue;
      const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot), n = Math.sin(b.rot);
      if (Math.abs(dx * c - dz * n) < def.w / 2 + room && Math.abs(dx * n + dz * c) < def.d / 2 + room) return false;
    }
    return true;
  };
  const put = (form: BannerForm, x: number, z: number, yaw: number, room: number, apart?: number): boolean => {
    if (!fits(x, z, room, apart)) return false;
    out.push({ form, x, z, yaw });
    return true;
  };

  // the standard: the first open ground outward from the middle
  const turn = hash01(s.id, 41) * Math.PI * 2;
  search: for (let r = 2.5; r < Math.max(24, s.radius * 0.7); r += 1.75) {
    for (let k = 0; k < 12; k++) {
      const a = turn + (k / 12) * Math.PI * 2 + r * 0.37;
      if (put('standard', s.x + Math.sin(a) * r, s.z + Math.cos(a) * r, a, 1.8)) break search;
    }
  }

  // before the hall of the lord: one at either corner, clear of the door
  if (plan.hall) {
    const hall = HALLS.map((k) => buildings.find((b) => b.kind === k)).find((b) => b);
    const def = hall && BUILDINGS[hall.kind];
    if (hall && def) {
      for (const side of [-1, 1]) {
        for (const ahead of [1.6, 3, 4.6]) {
          const lx = side * Math.max(3, def.w / 2 - 0.6), lz = def.d / 2 + ahead;
          if (put('gonfalon', hall.x + lx * Math.cos(hall.rot) + lz * Math.sin(hall.rot), hall.z - lx * Math.sin(hall.rot) + lz * Math.cos(hall.rot), hall.rot, 0.5)) break;
        }
      }
    }
  }

  // the roads: a pair at each mouth (at the gates of a walled place), then one side and the other along the street
  const R = s.radius * 0.88;
  const mouths: { x: number; z: number; tx: number; tz: number; w: number }[] = [];
  const street: { x: number; z: number; tx: number; tz: number; w: number }[] = [];
  for (const rd of world.roads as readonly Road[]) {
    if (rd.width < 1.2) continue;
    let along = STREET * 0.5;
    for (let i = 0; i < rd.points.length - 1; i++) {
      const a = rd.points[i], b = rd.points[i + 1];
      if (Math.min(a.x, b.x) > s.x + s.radius || Math.max(a.x, b.x) < s.x - s.radius || Math.min(a.z, b.z) > s.z + s.radius || Math.max(a.z, b.z) < s.z - s.radius) continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.01) continue;
      const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
      const da = Math.hypot(a.x - s.x, a.z - s.z), db = Math.hypot(b.x - s.x, b.z - s.z);
      if (da > R !== db > R) {
        const f = (R - da) / (db - da);
        mouths.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, tx, tz, w: rd.width });
      }
      for (; along < len; along += STREET) {
        const x = a.x + tx * along, z = a.z + tz * along;
        if (Math.hypot(x - s.x, z - s.z) < R - 8) street.push({ x, z, tx, tz, w: rd.width });
      }
      along -= len;
    }
  }
  if (s.gates?.length) {
    mouths.length = 0;
    for (const g of s.gates) {
      const l = Math.hypot(g.x - s.x, g.z - s.z) || 1, tx = (g.x - s.x) / l, tz = (g.z - s.z) / l;
      mouths.push({ x: g.x + tx * 7.5, z: g.z + tz * 7.5, tx, tz, w: 7 });
    }
  }
  let pairs = 0;
  const done: { x: number; z: number }[] = [];
  for (const m of mouths) {
    if (pairs >= plan.mouths) break;
    if (done.some((d) => Math.hypot(d.x - m.x, d.z - m.z) < 24)) continue;
    let any = false;
    for (const side of [-1, 1]) {
      for (const off of [1.1, 1.9, 2.9]) {
        const o = side * (m.w / 2 + off);
        if (put('gonfalon', m.x + m.tz * o, m.z - m.tx * o, Math.atan2(m.tx, m.tz), 0.6, 3)) { any = true; break; }
      }
    }
    if (any) { pairs++; done.push(m); }
  }
  let hung = 0;
  street.sort((p, q) => Math.hypot(p.x - s.x, p.z - s.z) - Math.hypot(q.x - s.x, q.z - s.z));
  for (const m of street) {
    if (hung >= plan.street) break;
    const side = hung % 2 ? -1 : 1;
    for (const o of [side, -side]) {
      const off = o * (m.w / 2 + 1);
      if (put('gonfalon', m.x + m.tz * off, m.z - m.tx * off, Math.atan2(m.tx, m.tz), 0.6, 14)) { hung++; break; }
    }
  }
  return out;
}
