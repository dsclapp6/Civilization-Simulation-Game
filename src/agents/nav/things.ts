// The things that stand about in the open — carts, tables, barrels, woodpiles, troughs — as boxes a body cannot walk into
// (docs/INTERIORS.md §Solid things). Only moving bodies see them: the planner's grid does not, so a walker steers round them himself
// (`detour`). The app says where they are and how big, from what the renderer draws; without it there are none.

/** One thing: a box turned by `rot` about its own middle, `h` high above the ground. `flat`: its top can be stood upon. */
export interface Thing { x: number; z: number; rot: number; hw: number; hd: number; h: number; flat?: boolean; /** A fence or a hedge: people of the place and beasts have their own ways through (the player and his horse do not). */ rail?: boolean; kind?: string }
export interface ThingSource { version: number; list: readonly Thing[] }

const CELL = 6;


export class Things {
  private readonly cells = new Map<number, Thing[]>();
  private readonly versions: number[] = [];
  private readonly sources: Array<() => ThingSource> = [];
  private readonly near: Thing[] = [];
  count = 0;

  add(src: () => ThingSource): void { this.sources.push(src); this.versions.push(NaN); }
  clear(): void { this.sources.length = 0; this.versions.length = 0; this.cells.clear(); this.count = 0; }

  /** Looks whether the things have changed (once a step). */
  refresh(): void {
    let same = true;
    for (let i = 0; i < this.sources.length; i++) {
      const v = this.sources[i]().version;
      if (v !== this.versions[i]) { this.versions[i] = v; same = false; }
    }
    if (same) return;
    this.cells.clear();
    this.count = 0;
    for (const s of this.sources) for (const t of s().list) this.put(t);
  }

  private put(t: Thing): void {
    this.count++;
    const r = Math.hypot(t.hw, t.hd) + 1.2;
    for (let cz = Math.floor((t.z - r) / CELL); cz <= Math.floor((t.z + r) / CELL); cz++) {
      for (let cx = Math.floor((t.x - r) / CELL); cx <= Math.floor((t.x + r) / CELL); cx++) {
        const k = cz * 8192 + cx;
        const a = this.cells.get(k);
        if (a) a.push(t); else this.cells.set(k, [t]);
      }
    }
  }

  at(x: number, z: number): readonly Thing[] | undefined { return this.count === 0 ? undefined : this.cells.get(Math.floor(z / CELL) * 8192 + Math.floor(x / CELL)); }

  /** Who takes a hacked-down hedge out of the world (the renderer that set it there; app/solids.ts). */
  onCut: ((x: number, z: number) => void) | null = null;
  /** A blow from (x, z) towards `yaw` into the hedge in front of one: the length it opens, or null if no hedge is within `reach`. */
  cutHedge(x: number, z: number, yaw: number, reach: number): Thing | null {
    for (let d = 0.3; d <= reach; d += 0.25) {
      const px = x + Math.sin(yaw) * d, pz = z + Math.cos(yaw) * d;
      const t = this.at(px, pz)?.find((q) => q.kind === 'hedgerow' && Things.depth(q, px, pz, 0.15) > 0);
      if (t) { this.onCut?.(t.x, t.z); return t; }
    }
    return null;
  }

  /** How deep a disc of radius r at (x, z) is in the thing (≤ 0 = clear of it). */
  static depth(t: Thing, x: number, z: number, r: number): number {
    const c = Math.cos(t.rot), s = Math.sin(t.rot), dx = x - t.x, dz = z - t.z;
    return Math.min(t.hw + r - Math.abs(dx * c - dz * s), t.hd + r - Math.abs(dx * s + dz * c));
  }

  /**
   * A step from (x0, z0) to `p` is held out of the things: `p` is moved to where the body slides along them. A body that is already in one
   * (it has just risen from a bench) may go out, never deeper. `up` = how high its feet are above the ground: what is lower is cleared.
   * Things that hold the place (gx, gz) he is going to are not in his way. `nudge`: one who walks straight at a side is led along it.
   */
  hold(x0: number, z0: number, p: { x: number; z: number }, r: number, up = 0, gx = NaN, gz = NaN, nudge = false, rails = true): boolean {
    let hit = false;
    for (let pass = 0; pass < 2; pass++) {
      const list = this.at(p.x, p.z);
      if (!list) return hit;
      let moved = false;
      for (const t of list) {
        if ((up > 0 && up >= t.h - 0.12) || (t.rail && !rails)) continue;
        const c = Math.cos(t.rot), s = Math.sin(t.rot);
        const dx = p.x - t.x, dz = p.z - t.z;
        let lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) >= t.hw + r || Math.abs(lz) >= t.hd + r) continue;
        if (gx === gx && Things.depth(t, gx, gz, r + 0.1) > 0) continue;
        const ex = x0 - t.x, ez = z0 - t.z, l0x = ex * c - ez * s, l0z = ex * s + ez * c;
        const in0 = Math.max(0, Math.min(t.hw + r - Math.abs(l0x), t.hd + r - Math.abs(l0z)));
        const hw = t.hw + r - in0, hd = t.hd + r - in0;
        if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
        // out by the side he came from
        const bx = hw - Math.abs(l0x), bz = hd - Math.abs(l0z);
        if (bx < bz) {
          lx = l0x < 0 ? -hw : hw;
          if (nudge && Math.abs(lz - l0z) < 0.02) lz += (lz < 0 ? -1 : 1) * Math.min(0.03, Math.hypot(p.x - x0, p.z - z0) + 0.01);
        } else {
          lz = l0z < 0 ? -hd : hd;
          if (nudge && Math.abs(lx - l0x) < 0.02) lx += (lx < 0 ? -1 : 1) * Math.min(0.03, Math.hypot(p.x - x0, p.z - z0) + 0.01);
        }
        p.x = t.x + lx * c + lz * s; p.z = t.z - lx * s + lz * c;
        hit = moved = true;
      }
      if (!moved) break;
    }
    return hit;
  }

  /**
   * On the way from (x, z) to (wx, wz): the corner to make for if a thing stands in between within `ahead` metres, or false if the way is
   * clear. Things at the goal (gx, gz) itself are not gone round.
   */
  detour(x: number, z: number, wx: number, wz: number, r: number, gx: number, gz: number, out: { x: number; z: number }, clear: (x: number, z: number) => boolean, ahead = 4.5): boolean {
    if (this.count === 0) return false;
    const dx = wx - x, dz = wz - z, d = Math.hypot(dx, dz);
    if (d < 0.3) return false;
    const f = Math.min(1, ahead / d), ex = x + dx * f, ez = z + dz * f;
    const near = this.near;
    near.length = 0;
    for (let i = 0; i <= 2; i++) { const l = this.at(x + (dx / d) * (i * 2.6 - 0.3), z + (dz / d) * (i * 2.6 - 0.3)); if (l) for (const t of l) if (!near.includes(t)) near.push(t); }
    let first: Thing | null = null, ft = 2;
    for (const t of near) {
      if (t.rail || Things.depth(t, gx, gz, r + 0.1) > 0) continue;
      const q = cross(t, x, z, ex, ez, r + 0.04);
      if (q < ft) { ft = q; first = t; }
    }
    if (!first) return false;
    // the shortest way over the corners of what stands about here: a handful of points, looked at once
    const N = this.nodes, rr = r + 0.04;
    N.length = 0;
    let gox = wx, goz = wz;
    if (d > ahead) { gox = ex; goz = ez; for (let q = 0; q < 6 && near.some((t) => !t.rail && Things.depth(t, gox, goz, rr) > 0); q++) { gox += (dx / d) * 0.5; goz += (dz / d) * 0.5; } }
    N.push({ x, z, g: 0, from: -1, done: false }, { x: gox, z: goz, g: Infinity, from: -1, done: false });
    const solid = near.filter((t) => !t.rail && !(Things.depth(t, gx, gz, r + 0.1) > 0));
    for (const t of solid.slice(0, 7)) {
      const c = Math.cos(t.rot), s = Math.sin(t.rot), hw = t.hw + r + 0.12, hd = t.hd + r + 0.12;
      for (let k = 0; k < 4; k++) {
        const lx = k & 1 ? hw : -hw, lz = k & 2 ? hd : -hd, cx = t.x + lx * c + lz * s, cz = t.z - lx * s + lz * c;
        if (Math.hypot(cx - x, cz - z) < 0.1 || solid.some((o) => o !== t && Things.depth(o, cx, cz, r + 0.02) > 0) || !clear(cx, cz)) continue;
        N.push({ x: cx, z: cz, g: Infinity, from: -1, done: false });
      }
    }
    for (;;) {
      let i = -1;
      for (let k = 0; k < N.length; k++) if (!N[k].done && N[k].g < Infinity && (i < 0 || N[k].g < N[i].g)) i = k;
      if (i < 0) return false;
      if (i === 1) break;
      N[i].done = true;
      for (let k = 1; k < N.length; k++) {
        const n = N[k];
        if (n.done) continue;
        const g = N[i].g + Math.hypot(n.x - N[i].x, n.z - N[i].z);
        if (g >= n.g || solid.some((t) => cross(t, N[i].x, N[i].z, n.x, n.z, rr) <= 1)) continue;
        n.g = g; n.from = i;
      }
    }
    let k = 1;
    while (N[k].from > 0) k = N[k].from;
    out.x = N[k].x; out.z = N[k].z;
    return true;
  }
  private readonly nodes: Array<{ x: number; z: number; g: number; from: number; done: boolean }> = [];

  /** Is (x, z) inside a thing (a waypoint nobody can reach)? */
  covers(x: number, z: number, r: number): boolean {
    const l = this.at(x, z);
    if (l) for (const t of l) if (!t.rail && Things.depth(t, x, z, r) > 0) return true;
    return false;
  }

  /** The height of the flat top under (x, z) that feet `up` above the ground can stand on, or 0. */
  topAt(x: number, z: number, up: number): number {
    let best = 0;
    const list = this.at(x, z);
    if (list) for (const t of list) if (t.flat && t.h <= up + 0.12 && t.h > best && Things.depth(t, x, z, 0.08) > 0) best = t.h;
    return best;
  }

  /** The lowest thing one could climb over that lies just ahead of him along (hx, hz): for the vault. */
  ahead(x: number, z: number, hx: number, hz: number, reach: number): Thing | null {
    const list = this.at(x + hx * reach * 0.5, z + hz * reach * 0.5);
    let best: Thing | null = null, bt = 2;
    if (list) for (const t of list) { const q = cross(t, x, z, x + hx * reach, z + hz * reach, 0.05); if (q < bt) { bt = q; best = t; } }
    return best;
  }
}

/** Where along the way (0..1) from (x0, z0) to (x1, z1) the thing's box, grown by r, is entered; 2 = not at all, or begun inside it. */
export function cross(t: Thing, x0: number, z0: number, x1: number, z1: number, r: number): number {
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  const ax = (x0 - t.x) * c - (z0 - t.z) * s, az = (x0 - t.x) * s + (z0 - t.z) * c;
  const bx = (x1 - t.x) * c - (z1 - t.z) * s, bz = (x1 - t.x) * s + (z1 - t.z) * c;
  const hw = t.hw + r, hd = t.hd + r;
  if (Math.abs(ax) < hw && Math.abs(az) < hd) return 2;
  let lo = 0, hi = 1;
  for (const [a, b, h] of [[ax, bx, hw], [az, bz, hd]]) {
    const d = b - a;
    if (Math.abs(d) < 1e-9) { if (Math.abs(a) >= h) return 2; continue; }
    const p = (-h - a) / d, q = (h - a) / d;
    lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
  }
  return lo < hi ? lo : 2;
}
