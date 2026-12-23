// Underground (docs/INTERIORS.md §Below): while the player is down in a dungeon or a sewer the whole navigation is that place and
// nothing else. The ground is its floor, the only walls are its walls, the ways go by its rooms and stairs. The plans never have one
// floor over another, so a place in them is known by x and z alone, as in the open country, and everything that walks and fights by
// the navigation goes on doing so without knowing where it is.
import type { InteriorPlan, PBox } from '../../assets/interiors/types';
import type { P2 } from '../../core/math';
import { findPath } from '../indoorPath';
import type { MoveResult } from '../types';
import { rampAt, type Interiors, type Loaded } from './interiors';
import type { PathBuf } from './path';

/** Half the width of a grown body, and a hand's breadth. */
const BODY = 0.34;

export class Under {
  /** The place he is in, or null: above ground. */
  at: Loaded | null = null;
  private readonly p = { x: 0, z: 0 };
  private readonly q = { x: 0, z: 0 };

  constructor(private readonly interiors: Interiors) {}

  /** The floor at a place of the plan (the highest: a landing over the rock under it), or NaN outside every room. */
  private floorLocal(plan: InteriorPlan, x: number, z: number): number {
    let y = NaN;
    for (const f of plan.floors) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && !(y >= f.y)) y = f.y;
    for (const s of plan.stairs) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) { const h = rampAt(s, x, z); if (!(y >= h)) y = h; }
    return y;
  }

  groundY(x: number, z: number): number {
    const l = this.at!;
    this.interiors.toLocal(l, x, z, this.p);
    const y = this.floorLocal(l.plan, this.p.x, this.p.z);
    return l.y + (y === y ? y : 0);
  }

  private solidAt(plan: InteriorPlan, x: number, z: number, y: number, r: number): boolean {
    return plan.solids.some((s) => blocks(s, y) && x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
  }

  walkable(x: number, z: number): boolean {
    const l = this.at!;
    this.interiors.toLocal(l, x, z, this.p);
    const y = this.floorLocal(l.plan, this.p.x, this.p.z);
    return y === y && !this.solidAt(l.plan, this.p.x, this.p.z, y, 0.2);
  }

  /** Bodies slide along the walls, the bars and the shut doors, and do not leave the floors. */
  move(x: number, z: number, dx: number, dz: number, radius: number, out: MoveResult): MoveResult {
    const len = Math.hypot(dx, dz), n = Math.max(1, Math.min(24, Math.ceil(len / 0.12)));
    let cx = x, cz = z, blocked = false;
    for (let i = 0; i < n; i++) {
      const y = this.groundY(cx, cz);
      const step = (tx: number, tz: number): boolean => {
        this.q.x = tx; this.q.z = tz;
        if (this.interiors.push(this.q, radius, y) > 0) blocked = true;
        const l = this.at!;
        this.interiors.toLocal(l, this.q.x, this.q.z, this.p);
        const f = this.floorLocal(l.plan, this.p.x, this.p.z);
        return f === f && Math.abs(f + l.y - y) < 0.6;
      };
      const sx = dx / n, sz = dz / n;
      if (step(cx + sx, cz + sz) || (sx !== 0 && step(cx + sx, cz)) || (sz !== 0 && step(cx, cz + sz))) { cx = this.q.x; cz = this.q.z; } else blocked = true;
    }
    out.x = cx; out.z = cz; out.blocked = blocked; out.wading = false;
    return out;
  }

  /** The nearest standing place. */
  nearest(x: number, z: number, maxDist: number, out: P2): boolean {
    if (this.walkable(x, z)) { out.x = x; out.z = z; return true; }
    for (let r = 0.4; r <= Math.min(maxDist, 14); r += 0.4) {
      const n = Math.max(8, Math.ceil(r * 5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, tx = x + Math.sin(a) * r, tz = z + Math.cos(a) * r;
        if (this.walkable(tx, tz)) { out.x = tx; out.z = tz; return true; }
      }
    }
    return false;
  }

  /** Can one see the other: no wall between (one sees through bars). */
  clear(x0: number, z0: number, x1: number, z1: number): boolean {
    const l = this.at!;
    const a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
    this.interiors.toLocal(l, x0, z0, a); this.interiors.toLocal(l, x1, z1, b);
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(len / 0.25);
    const y = this.floorLocal(l.plan, a.x, a.z);
    for (let k = 1; k < n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
      if (l.plan.partitions.some((s) => s.y0 < y + 1.4 && s.y1 > y + 1.4 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1)) return false;
    }
    return true;
  }

  /** The grid the ways are found on takes a slim body: a corner of it is moved off the wall as far as a broad one needs. */
  private roomy(plan: InteriorPlan, q: P2, y: number, out: P2): void {
    out.x = q.x; out.z = q.z;
    if (!this.solidAt(plan, q.x, q.z, y, BODY)) return;
    for (let r = 0.08; r <= 0.4; r += 0.08) for (let k = 0; k < 12; k++) {
      const x = q.x + Math.sin((k * Math.PI) / 6) * r, z = q.z + Math.cos((k * Math.PI) / 6) * r, f = this.floorLocal(plan, x, z);
      if (Math.abs(f - y) < 0.3 && !this.solidAt(plan, x, z, y, BODY)) { out.x = x; out.z = z; return; }
    }
  }

  /** A body can walk straight from one to the other. */
  private open(plan: InteriorPlan, a: P2, b: P2, y: number): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15);
    for (let k = 1; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
      const f = this.floorLocal(plan, x, z);
      if (!(Math.abs(f - y) < 0.3) || this.solidAt(plan, x, z, y, BODY - 0.02)) return false;
    }
    return true;
  }

  way(fx: number, fz: number, tx: number, tz: number, out: PathBuf): boolean {
    const l = this.at!;
    const a = { x: 0, z: 0 }, b = { x: 0, z: 0 }, w = { x: 0, z: 0 };
    this.interiors.toLocal(l, fx, fz, a); this.interiors.toLocal(l, tx, tz, b);
    const ya = this.floorLocal(l.plan, a.x, a.z), yb = this.floorLocal(l.plan, b.x, b.z);
    out.n = 0;
    const way = findPath(l.plan, { x: a.x, y: ya === ya ? ya : 0, z: a.z }, { x: b.x, y: yb === yb ? yb : 0, z: b.z });
    if (!way) return false;
    // from corner to corner: a point is left out when the next can be walked to straight (a flight keeps its foot and its head)
    let at: P2 = { x: a.x, z: a.z };
    const pts = way.map((q, i) => { const o = { x: q.x, z: q.z, y: q.y, st: q.st }; if (!q.st && i < way.length - 1) this.roomy(l.plan, q, q.y, o); return o; });
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i], next = pts[i + 1];
      if (next && !q.st && !next.st && this.open(l.plan, at, next, q.y)) continue;
      this.interiors.toWorld(l, q.x, q.z, w);
      out.push(w.x, w.z);
      at = q;
    }
    return out.n > 0;
  }
}

function blocks(s: PBox, y: number): boolean { return s.y0 < y + 1.5 && s.y1 > y + 0.25; }
