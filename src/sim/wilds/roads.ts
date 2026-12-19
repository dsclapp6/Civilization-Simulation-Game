// The king's roads as a traveller goes them (owner's pass, Dec 2026; docs/ROADS.md): the nearest road to a point, and a way along
// the roads from one settlement to another that passes it, with the direction of travel at every metre.
import { angleDiff, hash01, type P2 } from '../../core/math';
import type { WorldModel } from '../../world/types';

const CELL = 128;
/** Spacing (m) of the points the index keeps along each road. */
const STEP = 24;

export interface RoadSpot { road: number; /** Metres along the road from its first point. */ s: number; x: number; z: number; d: number }

/** A way along the roads: points with the distance run at each, and the settlements at its two ends (−1 unknown). */
export interface Way { points: P2[]; cum: number[]; total: number; from: number; to: number; width: number }

export interface WaySample { x: number; z: number; yaw: number }

interface Link { edge: number; to: number; road: number }
interface RoadIndex { cells: Map<number, RoadSpot[]>; length: Float64Array; adj: Link[][]; edgeOf: Map<number, number> }
const cache = new WeakMap<WorldModel, RoadIndex>();

function indexOf(world: WorldModel): RoadIndex {
  let ix = cache.get(world);
  if (ix) return ix;
  const cells = new Map<number, RoadSpot[]>();
  const length = new Float64Array(world.roads.length);
  const nodes = world.roadGraph.nodes;
  const adj: Link[][] = nodes.map(() => []);
  const edgeOf = new Map<number, number>();
  world.roadGraph.edges.forEach((e, i) => {
    if (!adj[e.a] || !adj[e.b]) return;
    adj[e.a].push({ edge: i, to: e.b, road: e.roadId });
    adj[e.b].push({ edge: i, to: e.a, road: e.roadId });
    edgeOf.set(e.roadId, i);
  });
  for (const r of world.roads) {
    // only the roads between places: a village's field paths see no traffic
    if (!edgeOf.has(r.id) || r.points.length < 2) continue;
    let run = 0, next = 0;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      while (next <= run + len) {
        const t = len > 0 ? (next - run) / len : 0;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        const key = Math.floor(z / CELL) * 4096 + Math.floor(x / CELL);
        const list = cells.get(key);
        const spot = { road: r.id, s: next, x, z, d: 0 };
        if (list) list.push(spot); else cells.set(key, [spot]);
        next += STEP;
      }
      run += len;
    }
    length[r.id] = run;
  }
  ix = { cells, length, adj, edgeOf };
  cache.set(world, ix);
  return ix;
}

/** The nearest point of a road between places within `maxD` metres (as near as the index's spacing), or null. */
export function nearestRoad(world: WorldModel, x: number, z: number, maxD: number): RoadSpot | null {
  const ix = indexOf(world);
  let best: RoadSpot | null = null, bd = maxD + STEP * 0.5;
  for (let cz = Math.floor((z - maxD) / CELL); cz <= Math.floor((z + maxD) / CELL); cz++) {
    for (let cx = Math.floor((x - maxD) / CELL); cx <= Math.floor((x + maxD) / CELL); cx++) {
      for (const q of ix.cells.get(cz * 4096 + cx) ?? []) {
        const d = Math.hypot(q.x - x, q.z - z);
        if (d < bd) { bd = d; best = q; }
      }
    }
  }
  return best ? { ...best, d: bd } : null;
}

/** Every spaced point of the roads between places in a box (for what grows beside them). */
export function roadSpotsIn(world: WorldModel, x0: number, z0: number, x1: number, z1: number, fn: (s: RoadSpot) => void): void {
  const ix = indexOf(world);
  for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (const q of ix.cells.get(cz * 4096 + cx) ?? []) if (q.x >= x0 && q.x <= x1 && q.z >= z0 && q.z <= z1) fn(q);
    }
  }
}

/**
 * A journey between two settlements that goes over the road at this spot: the road itself, carried on at both ends over the roads that
 * meet it until a settlement is reached. `seed` picks among the turnings.
 */
export function wayThrough(world: WorldModel, spot: RoadSpot, seed: number): { way: Way; at: number } | null {
  const ix = indexOf(world);
  const nodes = world.roadGraph.nodes;
  const first = ix.edgeOf.get(spot.road);
  if (first === undefined) return null;
  const e0 = world.roadGraph.edges[first];
  const used = new Set<number>([first]);
  const important = (n: number): boolean => {
    const s = world.settlements[nodes[n]?.settlement ?? -1];
    return !!s && (s.kind === 'city' || s.kind === 'town' || s.kind === 'castle');
  };
  const walk = (start: number, salt: number): Array<{ road: number; from: number }> => {
    const out: Array<{ road: number; from: number }> = [];
    let at = start;
    for (let hop = 0; hop < 7; hop++) {
      const here = nodes[at]?.settlement ?? -1;
      if (here >= 0 && (important(at) || hash01(seed, salt, hop) < 0.35)) break;
      const opts = ix.adj[at].filter((l) => !used.has(l.edge));
      if (!opts.length) break;
      // the better road where the ways part
      const rank = (l: Link): number => (world.roads[l.road].kind === 'highway' ? 0 : 1) + hash01(seed, l.edge, salt) * 1.2;
      const pick = opts.sort((a, b) => rank(a) - rank(b))[0];
      used.add(pick.edge);
      out.push({ road: pick.road, from: at });
      at = pick.to;
    }
    end = at;
    return out;
  };
  let end = e0.a;
  const back = walk(e0.a, 1);
  const a = end;
  end = e0.b;
  const fore = walk(e0.b, 2);
  const b = end;
  const points: P2[] = [];
  const push = (p: P2): void => { const l = points[points.length - 1]; if (!l || Math.hypot(l.x - p.x, l.z - p.z) > 0.6) points.push({ x: p.x, z: p.z }); };
  const along = (road: number, from: number): void => {
    const pts = world.roads[road].points;
    const n = nodes[from];
    const fwd = Math.hypot(pts[0].x - n.x, pts[0].z - n.z) <= Math.hypot(pts[pts.length - 1].x - n.x, pts[pts.length - 1].z - n.z);
    if (fwd) for (let i = 0; i < pts.length; i++) push(pts[i]); else for (let i = pts.length - 1; i >= 0; i--) push(pts[i]);
  };
  // the back part was walked outwards from the middle: lay it down the other way round
  const before = [...back].reverse();
  for (const leg of before) {
    const pts = world.roads[leg.road].points;
    const n = nodes[leg.from];
    const fwd = Math.hypot(pts[0].x - n.x, pts[0].z - n.z) <= Math.hypot(pts[pts.length - 1].x - n.x, pts[pts.length - 1].z - n.z);
    if (fwd) for (let i = pts.length - 1; i >= 0; i--) push(pts[i]); else for (let i = 0; i < pts.length; i++) push(pts[i]);
  }
  along(spot.road, e0.a);
  for (const leg of fore) along(leg.road, leg.from);
  if (points.length < 2) return null;
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const sa = nodes[a]?.settlement ?? -1, sb = nodes[b]?.settlement ?? -1;
  const ends = [points[0], points[points.length - 1]];
  const place = (s: number, p: P2): number => (s >= 0 ? s : world.nearestSettlement(p.x, p.z).id);
  const way: Way = {
    points, cum, total: cum[cum.length - 1], width: world.roads[spot.road].width,
    from: place(sa, ends[0]), to: place(sb, ends[1]),
  };
  return { way, at: project(way, spot.x, spot.z) };
}

/** The same way gone from the other end. */
export function reversed(way: Way): Way {
  const points = [...way.points].reverse();
  return { points, cum: [...way.cum].reverse().map((c) => way.total - c), total: way.total, from: way.to, to: way.from, width: way.width };
}

/** The distance along a way of its point nearest to (x, z). */
export function project(way: Way, x: number, z: number): number {
  let best = 0, bd = Infinity;
  for (let i = 1; i < way.points.length; i++) {
    const a = way.points[i - 1], b = way.points[i];
    const vx = b.x - a.x, vz = b.z - a.z;
    const l2 = vx * vx + vz * vz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / l2)) : 0;
    const d = (a.x + vx * t - x) ** 2 + (a.z + vz * t - z) ** 2;
    if (d < bd) { bd = d; best = way.cum[i - 1] + Math.sqrt(l2) * t; }
  }
  return best;
}

function at(way: Way, s: number, out: { x: number; z: number }): void {
  const d = Math.max(0, Math.min(way.total, s));
  let lo = 0, hi = way.points.length - 2;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (way.cum[mid] <= d) lo = mid; else hi = mid - 1; }
  const a = way.points[lo], b = way.points[lo + 1];
  const len = way.cum[lo + 1] - way.cum[lo];
  const t = len > 1e-9 ? (d - way.cum[lo]) / len : 0;
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
}

const p0 = { x: 0, z: 0 }, p1 = { x: 0, z: 0 };
/** Where a traveller is at `s` metres along, `side` metres off the middle (+ = right of the way he goes), facing along it. */
export function sample(way: Way, s: number, side: number, out: WaySample): WaySample {
  // the bends are rounded: the direction is taken over a few metres either side
  at(way, s - 2.5, p0); at(way, s + 2.5, p1);
  const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  out.x = (p0.x + p1.x) / 2 - Math.cos(yaw) * side;
  out.z = (p0.z + p1.z) / 2 + Math.sin(yaw) * side;
  out.yaw = yaw;
  return out;
}

/** Turns `from` towards `to` by at most `max` radians. */
export function turnTowards(from: number, to: number, max: number): number {
  const d = angleDiff(from, to);
  return from + Math.max(-max, Math.min(max, d));
}
