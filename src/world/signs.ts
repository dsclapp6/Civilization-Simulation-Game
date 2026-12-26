// The signposts of the roads (docs/ROADS.md §Signposts): one where three ways meet, and one where each road leaves a place.
// Every arm points down the way that really leads to the place written on it, by the shortest road. Pure; worked out a post
// at a time as somebody comes near, and kept for the world.
import type { WorldModel } from './types';

export interface SignArm {
  /** The settlement it points to. */
  sid: number;
  name: string;
  /** Metres to it by road. */
  dist: number;
  /** The way it points (a direction on the ground). */
  dx: number;
  dz: number;
}
export interface Signpost { node: number; road: number; x: number; z: number; arms: SignArm[] }

const EDGE_AT = 0.8, AT_FORK = 6, LOOK = 28, MOST = 4;

interface Net { at: Array<Array<{ edge: number; to: number; len: number }>>; posts: Map<number, Signpost[]> }
const nets = new WeakMap<WorldModel, Net>();
function netOf(world: WorldModel): Net {
  let n = nets.get(world);
  if (!n) {
    const at: Net['at'] = world.roadGraph.nodes.map(() => []);
    world.roadGraph.edges.forEach((e, i) => {
      if (!at[e.a] || !at[e.b] || e.a === e.b) return;
      at[e.a].push({ edge: i, to: e.b, len: e.length });
      at[e.b].push({ edge: i, to: e.a, len: e.length });
    });
    nets.set(world, (n = { at, posts: new Map() }));
  }
  return n;
}

/** By which edge out of `node` the shortest road to each settlement goes: edge → settlements, the nearest first. */
export function waysFrom(world: WorldModel, node: number): Map<number, Array<{ sid: number; dist: number }>> {
  const { at } = netOf(world), nodes = world.roadGraph.nodes;
  const best = new Float64Array(nodes.length).fill(Infinity), first = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length);
  const open: number[] = [node];
  best[node] = 0;
  const out = new Map<number, Array<{ sid: number; dist: number }>>();
  while (open.length) {
    let k = 0;
    for (let i = 1; i < open.length; i++) if (best[open[i]] < best[open[k]]) k = i;
    const u = open[k];
    open[k] = open[open.length - 1]; open.pop();
    if (done[u]) continue;
    done[u] = 1;
    const sid = nodes[u].settlement;
    if (u !== node && sid >= 0) {
      const l = out.get(first[u]) ?? [];
      if (!l.length) out.set(first[u], l);
      l.push({ sid, dist: best[u] });
    }
    for (const e of at[u]) {
      const c = best[u] + e.len;
      if (c >= best[e.to]) continue;
      best[e.to] = c; first[e.to] = u === node ? e.edge : first[u];
      open.push(e.to);
    }
  }
  return out;
}

/** The points of an edge's road, from `node` outward. */
function outward(world: WorldModel, edge: number, node: number): Array<{ x: number; z: number }> {
  const e = world.roadGraph.edges[edge], n = world.roadGraph.nodes[node], pts = world.roads[e.roadId]?.points ?? [];
  if (pts.length < 2) return [];
  const a = pts[0], b = pts[pts.length - 1];
  return Math.hypot(a.x - n.x, a.z - n.z) <= Math.hypot(b.x - n.x, b.z - n.z) ? pts : [...pts].reverse();
}

function along(pts: ReadonlyArray<{ x: number; z: number }>, d: number): { x: number; z: number; tx: number; tz: number } {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (d > len && i < pts.length - 2) { d -= len; continue; }
    const t = Math.min(1, d / len);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len };
  }
  return { ...pts[0], tx: 1, tz: 0 };
}

/** The posts that stand by one road; `free` says whether a post may stand there. */
export function signsOn(world: WorldModel, road: number, free: (x: number, z: number) => boolean): Signpost[] {
  const net = netOf(world), had = net.posts.get(road);
  if (had) return had;
  const out: Signpost[] = [];
  net.posts.set(road, out);
  world.roadGraph.edges.forEach((e, i) => { if (e.roadId === road && e.a !== e.b) for (const node of [e.a, e.b]) { const p = postAt(world, net, i, node, free); if (p) out.push(p); } });
  return out;
}

function postAt(world: WorldModel, net: Net, edge: number, node: number, free: (x: number, z: number) => boolean): Signpost | null {
  const n = world.roadGraph.nodes[node], here = n.settlement >= 0 ? world.settlements[n.settlement] : undefined;
  const list = net.at[node];
  // a fork in the open: one post, by the first of its roads
  if (!here && (list.length < 3 || Math.min(...list.map((l) => l.edge)) !== edge)) return null;
  const pts = outward(world, edge, node), e = world.roadGraph.edges[edge], rd = world.roads[e.roadId];
  if (pts.length < 2 || e.length < 24) return null;
  let d0 = AT_FORK + rd.width;
  if (here) { d0 = 12; while (d0 < e.length / 2) { const p = along(pts, d0); if (Math.hypot(p.x - here.x, p.z - here.z) > here.radius * EDGE_AT) break; d0 += 6; } d0 = Math.min(d0, e.length / 2); }
  let spot: { x: number; z: number } | null = null;
  let stood = d0;
  for (const q of [0, 3, -3, 6, 10, -6, 14]) {
    const p = along(pts, Math.max(3, d0 + q));
    for (const side of [1, -1]) {
      const x = p.x - p.tz * side * (rd.width / 2 + 0.9), z = p.z + p.tx * side * (rd.width / 2 + 0.9);
      if (free(x, z)) { spot = { x, z }; stood = Math.max(3, d0 + q); break; }
    }
    if (spot) break;
  }
  if (!spot) return null;
  const ways = waysFrom(world, node), arms: SignArm[] = [];
  const put = (sid: number, dist: number, to: { x: number; z: number }): void => {
    const s = world.settlements[sid], dx = to.x - spot!.x, dz = to.z - spot!.z, l = Math.hypot(dx, dz) || 1;
    if (s && !arms.some((a) => a.sid === sid)) arms.push({ sid, name: s.name, dist, dx: dx / l, dz: dz / l });
  };
  if (here) {
    // out along this road, and back into the place
    for (const w of (ways.get(edge) ?? []).slice(0, 2)) put(w.sid, Math.max(10, w.dist - stood), along(pts, stood + LOOK));
    if (!arms.length) return null;
    put(n.settlement, stood, along(pts, Math.max(0, stood - LOOK)));
  } else {
    const each = list.length === 3 ? 2 : 1;
    for (let k = 0; k < each; k++) for (const l of list) {
      const w = ways.get(l.edge)?.[k];
      if (w && arms.length < MOST) put(w.sid, w.dist, along(outward(world, l.edge, node), LOOK));
    }
    if (!arms.length) return null;
  }
  return { node, road: e.roadId, x: spot.x, z: spot.z, arms };
}
