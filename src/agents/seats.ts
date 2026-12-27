// Where one may sit down (docs/INTERIORS.md §Sitting): the places at the tables, on the benches and the chairs of the room he is in, and out
// of doors the benches that stand about: at a table facing it, against a wall with the back to it.
import type { Zone } from './zone';

export interface Seat { x: number; y: number; z: number; yaw: number; /** Height of the seat over the floor (m). */ h: number; /** The building whose seat it is (−1 none). */ building: number; table: boolean }

const USES: ReadonlySet<string> = new Set(['sit', 'eat', 'drink', 'read', 'pray']);

/** The free seat nearest a body at (x, z) with its feet at y, within `reach`. */
export function seatNear(zone: Zone, x: number, z: number, y: number, reach: number): Seat | null {
  let best: Seat | null = null, bd = reach;
  const take = (s: Seat): void => {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d >= bd || Math.abs(s.y - y) > 0.7) return;
    for (const o of zone.indoors.people()) { const w = zone.indoors.positionOf(o.person); if (w && Math.hypot(w.x - s.x, w.z - s.z) < 0.42 && Math.abs(w.y - s.y) < 1) return; }
    for (const a of zone.agentsArr) if (!a.dead && Math.abs(a.x - s.x) < 0.42 && Math.abs(a.z - s.z) < 0.42 && Math.abs(a.y - s.y) < 1) return;
    bd = d; best = s;
  };
  const room = zone.indoors.drawn.find((r) => r.inside);
  if (room) {
    const l = room.loaded, p = { x: 0, z: 0 };
    for (const s of l.plan.spots) {
      if (!USES.has(s.use) || !s.seat || s.seat < 0.2) continue;
      zone.nav.interiors.toWorld(l, s.x, s.z, p);
      const table = l.plan.furniture.some((f) => /table|trestle|counter|desk/.test(f.kind) && Math.abs(f.y - s.y) < 0.6 && Math.hypot(f.x - s.x, f.z - s.z) < Math.max(f.w, f.d) / 2 + 0.7);
      take({ x: p.x, z: p.z, y: l.y + s.y, yaw: s.yaw + l.rot, h: s.seat, building: room.id, table });
    }
    return best;
  }
  const near = zone.nav.things.at(x, z);
  if (near) for (const t of near) {
    if (t.kind !== 'bench' && t.kind !== 'form') continue;
    const at = near.find((o) => o.kind === 'table' && Math.hypot(o.x - t.x, o.z - t.z) < 1.3);
    for (const u of [-0.4, 0.4]) {
      const sx = t.x + Math.cos(t.rot) * u, sz = t.z - Math.sin(t.rot) * u;
      let yaw = t.rot;
      if (at && (at.x - t.x) * Math.sin(t.rot) + (at.z - t.z) * Math.cos(t.rot) < 0) yaw += Math.PI;
      take({ x: sx, z: sz, y: zone.nav.groundY(sx, sz), yaw, h: 0.45, building: at ? zone.houseBy(sx, sz) : -1, table: !!at });
    }
  }
  return best;
}
