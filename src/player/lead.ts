// The way to the task that is followed (docs/CLARITY.md §The way to go): marks on the ground a few steps ahead of the player, down
// the road or the lane that really leads there, not as the crow flies. Worked out a little at a time as he walks. Pure of three.
import type { NavApi } from '../agents/types';
import { dist, type P2 } from '../core/math';
import type { LeadView } from '../core/view';
import type { WorldModel } from '../world/types';
import { planWay, RouteCursor } from './route';

export const LEAD_MARKS = 22;
/** First mark, the space between them, and how far ahead of him the road is looked down (m). */
const FIRST = 3.2, STEP = 2.2, AHEAD = 58;
/** Within this of the place there is no more to show. */
const THERE = 6;
/** Nearer than this he is led by the lanes and yards alone; farther, by the roads. */
const NEAR = 130;
const EVERY = 0.6;
/** On a road when no farther than this from it. */
const ON_ROAD = 22;

/** The road way from here: if he stands on a road, along it one way or the other; else the plan's own. */
export function wayFrom(world: WorldModel, from: P2, to: P2): P2[] {
  let best = planWay(world, from, to), bestCost = best.total * 1.25;
  let on: { pts: readonly P2[]; seg: number; x: number; z: number; d: number } | null = null;
  for (const rd of world.roads) for (let i = 0; i < rd.points.length - 1; i++) {
    const a = rd.points[i], b = rd.points[i + 1];
    if (Math.min(a.x, b.x) - ON_ROAD > from.x || Math.max(a.x, b.x) + ON_ROAD < from.x || Math.min(a.z, b.z) - ON_ROAD > from.z || Math.max(a.z, b.z) + ON_ROAD < from.z) continue;
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((from.x - a.x) * dx + (from.z - a.z) * dz) / l2));
    const x = a.x + dx * t, z = a.z + dz * t, d = dist(from.x, from.z, x, z);
    if (d < ON_ROAD && (!on || d < on.d)) on = { pts: rd.points, seg: i, x, z, d };
  }
  let out = best.points;
  if (on) for (const fwd of [true, false]) {
    const run = [{ x: on.x, z: on.z }, ...(fwd ? on.pts.slice(on.seg + 1) : on.pts.slice(0, on.seg + 1).reverse())];
    // (the place may lie beside this very road)
    let len = 0, k = 0, near = Infinity, at = 0;
    const cum = run.map((p, i) => { if (i) len += dist(run[i - 1].x, run[i - 1].z, p.x, p.z); return len; });
    run.forEach((p, i) => { const d = dist(p.x, p.z, to.x, to.z); if (d < near) { near = d; k = i; at = cum[i]; } });
    if (near < 60 && at + near < bestCost) { bestCost = at + near; out = [...run.slice(0, k + 1), to]; }
    best = planWay(world, run[run.length - 1], to);
    if (len + best.total < bestCost) { bestCost = len + best.total; out = [...run, ...best.points]; }
  }
  return out;
}

export class Lead {
  readonly view: LeadView = { version: 0, n: 0, marks: new Float32Array(LEAD_MARKS * 3) };
  private t = 0;
  private way: { pts: P2[]; cur: RouteCursor; to: P2 } | null = null;

  constructor(private readonly world: WorldModel, private readonly nav: () => NavApi) {}

  clear(): void { this.way = null; this.t = 0; if (this.view.n) { this.view.n = 0; this.view.version++; } }

  /** `to` null: nothing is followed, or this is no time for it. */
  tick(dt: number, at: P2, to: P2 | null): void {
    if (!to || dist(at.x, at.z, to.x, to.z) < THERE) { if (this.view.n || this.way) this.clear(); return; }
    this.t -= dt;
    if (this.t > 0) return;
    this.t = EVERY;
    const d = dist(at.x, at.z, to.x, to.z);
    let next: P2 = to;
    if (d > NEAR) {
      const w = this.follow(at, to);
      next = { x: w.pos.x, z: w.pos.z };
    } else this.way = null;
    const path = this.nav().findPath({ x: at.x, z: at.z }, next, Math.min(320, dist(at.x, at.z, next.x, next.z) * 2.2 + 50));
    // (a path begins at its first turn, not at his feet)
    this.lay(path && path.length ? [{ x: at.x, z: at.z }, ...path] : [{ x: at.x, z: at.z }, next]);
  }

  /** The spot on the road some way ahead of him. */
  private follow(at: P2, to: P2): RouteCursor {
    let w = this.way;
    if (w && dist(w.to.x, w.to.z, to.x, to.z) > 12) w = null;
    if (w) {
      // where on it he is: the nearest point from a little behind the last to well ahead
      const c = w.cur, s0 = Math.max(0, c.s - AHEAD - 40);
      let best = Infinity, bs = c.s;
      for (let s = s0; s <= Math.min(c.plan.total, c.s + 60); s += 4) { c.seek(s); const q = dist(c.pos.x, c.pos.z, at.x, at.z); if (q < best) { best = q; bs = s; } }
      if (best > 45) w = null; else c.seek(bs + AHEAD);
    }
    if (!w) {
      const pts = wayFrom(this.world, at, to);
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1].x, pts[i - 1].z, pts[i].x, pts[i].z));
      const cur = new RouteCursor({ points: pts, cum, total: cum[cum.length - 1], kinds: pts.slice(1).map(() => 'road' as const) });
      cur.seek(AHEAD);
      w = { pts, cur, to: { x: to.x, z: to.z } };
    }
    this.way = w;
    return w.cur;
  }

  private lay(path: readonly P2[]): void {
    const v = this.view;
    let n = 0, want = FIRST, gone = 0;
    for (let i = 0; i < path.length - 1 && n < LEAD_MARKS; i++) {
      const a = path[i], b = path[i + 1], len = dist(a.x, a.z, b.x, b.z);
      if (len < 1e-3) continue;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      while (want <= gone + len && n < LEAD_MARKS) {
        const t = (want - gone) / len;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        v.marks[n * 3] = x; v.marks[n * 3 + 1] = z; v.marks[n * 3 + 2] = yaw;
        n++; want += STEP;
      }
      gone += len;
    }
    v.n = n;
    v.version++;
  }
}
