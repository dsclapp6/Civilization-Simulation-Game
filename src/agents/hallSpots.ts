// The seat of a great house and the places round it (docs/INTERIORS.md §Who keeps the throne room): where its lord sits, and where the
// men who guard him stand, on the open floor of that very room. Read from the insides' plans; pure.
import type { PRoom } from '../assets/interiors/types';
import type { Interiors, Loaded } from './nav/interiors';
import type { BuildingState } from '../sim/state';

export interface HallSpot { x: number; y: number; z: number; yaw: number }
export interface Hall {
  building: number;
  /** "the throne room", "the great hall". */
  room: string;
  seat: HallSpot;
  /** Places to stand round it, the nearest to the seat first. */
  places: HallSpot[];
  /** Half the longer side of the room (m). */
  reach: number;
}

const CLEAR = 0.5;

function clear(l: Loaded, x: number, z: number, y: number): boolean {
  for (const q of l.plan.solids) {
    if (q.y0 > y + 1.6 || q.y1 < y + 0.15) continue;
    // the box may be turned: its own frame
    const dx = x - (q.x0 + q.x1) / 2, dz = z - (q.z0 + q.z1) / 2;
    if (Math.abs(dx) < (q.x1 - q.x0) / 2 + CLEAR && Math.abs(dz) < (q.z1 - q.z0) / 2 + CLEAR) return false;
  }
  return true;
}

/** The highest floor of the room at a point: the dais where it is raised. */
function floorOf(l: Loaded, x: number, z: number, room: PRoom): number {
  let y = room.y;
  for (const f of l.plan.floors) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1 && f.y > y && f.y < room.y + 0.6) y = f.y;
  return y;
}

/** The seat of the house and up to `n` places about it; null when it has no such room. */
export function hallOf(interiors: Interiors, b: BuildingState, n: number): Hall | null {
  const l = interiors.placed(b);
  if (!l) return null;
  const plan = l.plan;
  const area = (r: PRoom): number => (r.x1 - r.x0) * (r.z1 - r.z0);
  const roomOf = (id: number): PRoom | undefined => plan.rooms.find((r) => r.id === id);
  // the seat of honour: a marked place at the head of the room, else the throne, the high table or the best chair in the hall
  interface Seat { x: number; z: number; y: number; yaw: number; room: PRoom; rank: number }
  const seats: Seat[] = [];
  for (const q of plan.spots) {
    const r = roomOf(q.room);
    if (r && q.head && (q.use === 'sit' || q.use === 'eat')) seats.push({ x: q.x, z: q.z, y: q.y, yaw: q.yaw, room: r, rank: r.name.includes('throne') ? 4 : 3 });
  }
  for (const q of plan.furniture) {
    const rank = q.kind === 'throne' ? 2 : q.kind === 'high_table' ? 1 : q.kind === 'chair' ? 0 : -1;
    const r = rank < 0 ? undefined : plan.rooms.find((o) => q.x > o.x0 && q.x < o.x1 && q.z > o.z0 && q.z < o.z1 && q.y > o.y - 0.3 && q.y < o.ceil);
    if (r && /hall|throne/.test(r.name)) seats.push({ x: q.x, z: q.z, y: q.y, yaw: q.yaw, room: r, rank });
  }
  seats.sort((p, q) => q.rank - p.rank || area(q.room) - area(p.room) || p.x - q.x || p.z - q.z);
  const s = seats[0];
  if (!s) return null;
  const room = s.room;
  const w = { x: 0, z: 0 };
  const at = (x: number, z: number, y: number, yaw: number): HallSpot => { interiors.toWorld(l, x, z, w); return { x: w.x, y: l.y + y, z: w.z, yaw: yaw + l.rot }; };
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const cand: Array<{ x: number; z: number; d: number }> = [];
  for (let x = room.x0 + 0.7; x <= room.x1 - 0.7; x += 0.55) for (let z = room.z0 + 0.7; z <= room.z1 - 0.7; z += 0.55) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
    const ahead = dx * fx + dz * fz;
    // before him and to either hand; never in the way between him and the door
    if (d < 1.7 || ahead < 0.6 || !clear(l, x, z, room.y)) continue;
    const off = Math.abs(dx * fz - dz * fx);
    cand.push({ x, z, d: d + (off < 1 ? 2.5 : 0) });
  }
  cand.sort((p, q) => p.d - q.d || p.x - q.x || p.z - q.z);
  const got: Array<{ x: number; z: number }> = [];
  for (const c of cand) {
    if (got.length >= n) break;
    if (got.every((g) => Math.hypot(g.x - c.x, g.z - c.z) > 1.35)) got.push(c);
  }
  return {
    building: b.id, room: room.name, seat: at(s.x, s.z, s.y, s.yaw), reach: Math.max(room.x1 - room.x0, room.z1 - room.z0) / 2,
    // (the floor from the plan itself: the insides are only loaded for walking near the player)
    places: got.map((g) => at(g.x, g.z, floorOf(l, g.x, g.z, room), s.yaw)),
  };
}
