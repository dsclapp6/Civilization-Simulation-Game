// Can two people see one another well enough to speak (docs/INTERIORS.md §Through the wall)? A wall between them, a shut door, a floor
// or a whole house stops it; a fence, a table or a fallen log does not. Asked for the few people within arm's reach of the player.
import { BUILDINGS } from '../content/types';
import type { BuildingState } from '../sim/state';
import type { Loaded } from './nav/interiors';
import type { Zone } from './zone';

/** The height at which a thing hides a face (m over the floor), and how far one floor lies above another. */
const FACE = 1.35, STOREY = 1.7;

/** Does the segment a→b (local) cross the box, a hand's breadth inside its edges? */
function crosses(ax: number, az: number, bx: number, bz: number, x0: number, z0: number, x1: number, z1: number): boolean {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, x0, x1], [az, dz, z0, z1]] as const) {
    if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) return false; continue; }
    let a = (lo - p) / d, b = (hi - p) / d;
    if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return false;
  }
  return true;
}

const A = { x: 0, z: 0 }, B = { x: 0, z: 0 };

/** A wall, a screen or a shut leaf of this building between the two points. */
export function walled(zone: Pick<Zone, 'nav' | 'doors'>, l: Loaded, id: number, ax: number, az: number, bx: number, bz: number, y: number): boolean {
  zone.nav.interiors.toLocal(l, ax, az, A);
  zone.nav.interiors.toLocal(l, bx, bz, B);
  const floor = y - l.y;
  const high = (s: { y0: number; y1: number }): boolean => s.y0 < floor + 1.1 && s.y1 > floor + FACE;
  for (const s of l.plan.solids) if (high(s) && crosses(A.x, A.z, B.x, B.z, s.x0, s.z0, s.x1, s.z1)) return true;
  for (const s of l.plan.partitions) if (high(s) && crosses(A.x, A.z, B.x, B.z, s.x0, s.z0, s.x1, s.z1)) return true;
  for (let i = 0; i < l.plan.doors.length; i++) {
    const d = l.plan.doors[i];
    if (d.open || d.bars || d.kind === 'arch' || Math.abs(d.y - floor) > 1.2 || zone.doors.isOpen(id, i)) continue;
    // the leaf stands in the thickness of the wall
    const mx = d.x - d.nx * d.t * 0.5, mz = d.z - d.nz * d.t * 0.5, w = d.w / 2;
    const ex = Math.abs(d.nz) > 0.5 ? w : 0.03, ez = Math.abs(d.nz) > 0.5 ? 0.03 : w;
    if (crosses(A.x, A.z, B.x, B.z, mx - ex, mz - ez, mx + ex, mz + ez)) return true;
  }
  return false;
}

/** Is there nothing between him at (ax, az) and a person at (bx, bz)? `houses` are the buildings about. */
export function inSight(zone: Zone, ax: number, az: number, ay: number, bx: number, bz: number, by: number, houses: readonly BuildingState[]): boolean {
  if (Math.abs(ay - by) > STOREY) return false;
  if (zone.nav.under.at) {
    // the vault under the castle: the same walls and doors, bars let a voice through
    return true;
  }
  const d = Math.hypot(bx - ax, bz - az);
  if (d < 0.75) return true;
  for (const b of houses) {
    const def = BUILDINGS[b.kind];
    if (def.segment || b.kind === 'tent' || b.construction < 1) continue;
    const r = Math.hypot(def.w, def.d) / 2 + 1;
    if (Math.hypot(b.x - (ax + bx) / 2, b.z - (az + bz) / 2) > r + d / 2) continue;
    // (a stall, a well, a market hall has no walls to speak of, and no plan of its inside)
    const l = zone.nav.interiors.loaded.get(b.id) ?? zone.nav.interiors.placed(b);
    if (l && walled(zone, l, b.id, ax, az, bx, bz, Math.min(ay, by))) return false;
  }
  return true;
}
