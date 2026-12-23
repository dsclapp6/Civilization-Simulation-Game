// Mesh simplification for imported models (the asset pass, Dec 2026). The CC0 packs are modelled for a close look (a barrel
// of 1,300 triangles, a shield of 2,000 with every rivet), but the game draws hundreds of each: a soldier's sword and shield
// go into the crowd's one buffer per soldier, a village's barrels are instanced by the hundred. So every model is brought
// down to a triangle budget once, when it is first read: greedy edge collapse ordered by the quadric error (Garland and
// Heckbert), each vertex collapsing onto a neighbour.
//
// The surface stays whole. Corners are joined by place alone, so two materials meeting on an edge share its vertices and
// cannot shrink apart; that edge, like an open rim, is a line its vertices only slide along, held by extra error planes, and
// a vertex where such lines meet or end does not move. No collapse folds a face over or closes a solid piece flat, so a thin
// part keeps its two sides, and a patch of colour never shrinks away altogether. A model whose pieces leave nothing more to
// collapse within MAX_DRIFT stays above its budget.
import type { GlbMeshData } from './glbRig';

/** Extra weight on the planes that hold open rims and material edges in place. */
const LINE_WEIGHT = 6;
/** Error is weighed by the area it touches to this power below one, so a thin grip counts for more than its few pixels. */
const AREA_POWER = 0.5;
/** How far a collapse may carry the surface, as a share of the model's longest side (about, by area). */
const MAX_DRIFT = 0.015;
/** Separate pieces smaller than this share of the model (nail heads) are left out of a model that is over its budget. */
const SPECK = 0.025;

/**
 * Triangles each shipped model may keep, by its path under public/models. Every soldier carries a copy of his weapon and
 * shield in the crowd's buffer and props are instanced by the hundred; tests/assets/glbShipped.test.ts holds each to a clean
 * surface at its budget. The barrel's hoops stand only a finger proud of its staves: below 900 they sink into them.
 */
const BUDGETS: Record<string, number> = {
  'animals/stag.glb': 1500, 'animals/wolf.glb': 900, 'animals/fox.glb': 900,
  'weapons/sword.glb': 200, 'weapons/longsword.glb': 230, 'weapons/war_axe.glb': 320, 'weapons/axe.glb': 320, 'weapons/spear.glb': 260,
  'weapons/shield_round.glb': 380, 'weapons/shield_heater.glb': 560,
  'props/barrel.glb': 900, 'props/crate.glb': 440, 'props/sacks.glb': 300, 'props/bench.glb': 230, 'props/bench_plain.glb': 170,
  'props/cauldron.glb': 560,
};
/** About what the procedural beasts have. */
const DEFAULT_BUDGET = 1200;

/** A shipped model's mesh brought to its budget. */
export function simplifyModel(path: string, mesh: GlbMeshData): GlbMeshData {
  return simplifyGlbMesh(mesh, BUDGETS[path] ?? DEFAULT_BUDGET);
}

class Heap {
  private readonly cost: number[] = [];
  private readonly data: number[] = []; // from, to, stampFrom, stampTo
  get size(): number { return this.cost.length; }
  push(c: number, from: number, to: number, sf: number, st: number): void {
    const cost = this.cost, data = this.data;
    let i = cost.length;
    cost.push(c); data.push(from, to, sf, st);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (cost[p] <= c) break;
      this.swap(i, p); i = p;
    }
  }
  /** Pops the cheapest into `out` (from, to, stampFrom, stampTo). */
  pop(out: number[]): void {
    const cost = this.cost, data = this.data;
    out[0] = data[0]; out[1] = data[1]; out[2] = data[2]; out[3] = data[3];
    const last = cost.length - 1;
    this.swap(0, last);
    cost.pop(); data.length -= 4;
    let i = 0;
    for (;;) {
      const l = i * 2 + 1, r = l + 1;
      let m = i;
      if (l < cost.length && cost[l] < cost[m]) m = l;
      if (r < cost.length && cost[r] < cost[m]) m = r;
      if (m === i) break;
      this.swap(i, m); i = m;
    }
  }
  private swap(a: number, b: number): void {
    const c = this.cost, d = this.data;
    const t = c[a]; c[a] = c[b]; c[b] = t;
    for (let k = 0; k < 4; k++) { const u = d[a * 4 + k]; d[a * 4 + k] = d[b * 4 + k]; d[b * 4 + k] = u; }
  }
}

function addPlane(Q: Float64Array, v: number, nx: number, ny: number, nz: number, d: number, w: number): void {
  const o = v * 10;
  Q[o] += w * nx * nx; Q[o + 1] += w * nx * ny; Q[o + 2] += w * nx * nz; Q[o + 3] += w * nx * d;
  Q[o + 4] += w * ny * ny; Q[o + 5] += w * ny * nz; Q[o + 6] += w * ny * d;
  Q[o + 7] += w * nz * nz; Q[o + 8] += w * nz * d; Q[o + 9] += w * d * d;
}

/**
 * A copy of `src` brought toward `targetTris` triangles (the same object when it already has no more). It stops early, above
 * the target, once every collapse left would carry the surface further than `maxDrift` of the model's longest side.
 */
export function simplifyGlbMesh(src: GlbMeshData, targetTris: number, maxDrift = MAX_DRIFT): GlbMeshData {
  const triCount = src.index.length / 3;
  if (triCount <= targetTris) return src;
  const P = src.position;
  // join the corners that share a place (flat-shaded models split every corner per face, and every material per edge)
  const ext = Math.max(src.max[0] - src.min[0], src.max[1] - src.min[1], src.max[2] - src.min[2], 1e-9);
  const qz = 2e5 / ext;
  const keyOf = new Map<string, number>();
  const weld = new Int32Array(src.vertexCount);
  const rep: number[] = [];
  for (let i = 0; i < src.vertexCount; i++) {
    const k = `${Math.round(P[i * 3] * qz)},${Math.round(P[i * 3 + 1] * qz)},${Math.round(P[i * 3 + 2] * qz)}`;
    let w = keyOf.get(k);
    if (w === undefined) { w = rep.length; rep.push(i); keyOf.set(k, w); }
    weld[i] = w;
  }
  const V = rep.length;
  const pos = new Float64Array(V * 3);
  for (let v = 0; v < V; v++) for (let a = 0; a < 3; a++) pos[v * 3 + a] = P[rep[v] * 3 + a];
  // each place's corner in each material: what a face of that material looks like there
  const M = src.materials.length + 1;
  const cornerOf = new Map<number, number>();
  for (let i = 0; i < src.vertexCount; i++) { const k = weld[i] * M + src.mat[i]; if (!cornerOf.has(k)) cornerOf.set(k, i); }
  // faces, without the specks
  const keep = specks(src, weld, V, pos, ext * SPECK);
  const F: number[] = [], firstCorner: number[] = [];
  for (let t = 0; t < triCount; t++) {
    const a = weld[src.index[t * 3]], b = weld[src.index[t * 3 + 1]], c = weld[src.index[t * 3 + 2]];
    if (a !== b && b !== c && a !== c && keep(a)) { F.push(a, b, c); firstCorner.push(src.index[t * 3]); }
  }
  const faces = new Int32Array(F);
  const nF = faces.length / 3;
  const alive = new Uint8Array(nF).fill(1);
  const matOf = (f: number): number => src.mat[firstCorner[f]];
  const has = (f: number, v: number): boolean => faces[f * 3] === v || faces[f * 3 + 1] === v || faces[f * 3 + 2] === v;
  const vf: number[][] = Array.from({ length: V }, () => []);
  for (let f = 0; f < nF; f++) for (let k = 0; k < 3; k++) vf[faces[f * 3 + k]].push(f);
  /** Is u–v a line of the model: an open rim, an edge between two materials, or one where more than two faces meet? */
  const isLine = (u: number, v: number): boolean => {
    let n = 0, m = -1, mixed = false;
    for (const f of vf[u]) if (has(f, v)) { n++; const q = matOf(f); if (m >= 0 && q !== m) mixed = true; m = q; }
    return n !== 2 || mixed;
  };
  const normalOf = (f: number, out: number[]): number => {
    const a = faces[f * 3] * 3, b = faces[f * 3 + 1] * 3, c = faces[f * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    out[0] = uy * wz - uz * wy; out[1] = uz * wx - ux * wz; out[2] = ux * wy - uy * wx;
    return Math.hypot(out[0], out[1], out[2]);
  };
  // the error quadrics: each face's plane by its area, each line by a plane standing on it
  const Q = new Float64Array(V * 10);
  const area = new Float64Array(V);
  const onLine = new Uint8Array(V);
  const n3 = [0, 0, 0];
  for (let f = 0; f < nF; f++) {
    const len = normalOf(f, n3);
    if (len <= 0) continue;
    const nx = n3[0] / len, ny = n3[1] / len, nz = n3[2] / len;
    const a = faces[f * 3];
    const d = -(nx * pos[a * 3] + ny * pos[a * 3 + 1] + nz * pos[a * 3 + 2]);
    for (let k = 0; k < 3; k++) { const v = faces[f * 3 + k]; addPlane(Q, v, nx, ny, nz, d, len / 2); area[v] += len / 2; }
    for (let k = 0; k < 3; k++) {
      const u = faces[f * 3 + k], w = faces[f * 3 + (k + 1) % 3];
      if (!isLine(u, w)) continue;
      onLine[u] = 1; onLine[w] = 1;
      const ex = pos[w * 3] - pos[u * 3], ey = pos[w * 3 + 1] - pos[u * 3 + 1], ez = pos[w * 3 + 2] - pos[u * 3 + 2];
      let px = ey * nz - ez * ny, py = ez * nx - ex * nz, pz = ex * ny - ey * nx;
      const pl = Math.hypot(px, py, pz);
      if (pl <= 0) continue;
      px /= pl; py /= pl; pz /= pl;
      const dd = -(px * pos[u * 3] + py * pos[u * 3 + 1] + pz * pos[u * 3 + 2]);
      const w2 = LINE_WEIGHT * (ex * ex + ey * ey + ez * ez);
      addPlane(Q, u, px, py, pz, dd, w2); addPlane(Q, w, px, py, pz, dd, w2);
    }
  }
  /** Squared error (by area) of `from` carried to `to`. */
  const errorOf = (from: number, to: number): number => {
    const x = pos[to * 3], y = pos[to * 3 + 1], z = pos[to * 3 + 2];
    const a = from * 10, b = to * 10;
    const q = (k: number): number => Q[a + k] + Q[b + k];
    return Math.max(0, q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y
      + q(7) * z * z + 2 * q(8) * z + q(9));
  };
  const cost = (from: number, to: number): number => {
    const w = area[from] + area[to];
    // on flat ground, where nothing is lost, the short edges go first
    const dx = pos[to * 3] - pos[from * 3], dy = pos[to * 3 + 1] - pos[from * 3 + 1], dz = pos[to * 3 + 2] - pos[from * 3 + 2];
    return (errorOf(from, to) + 1e-5 * w * (dx * dx + dy * dy + dz * dz)) / Math.pow(Math.max(w, 1e-30), AREA_POWER);
  };
  const drift2 = (maxDrift * ext) ** 2;
  const stamp = new Int32Array(V);
  const dead = new Uint8Array(V);
  const heap = new Heap();
  const neighbours = (v: number, out: Set<number>): Set<number> => {
    out.clear();
    for (const f of vf[v]) for (let k = 0; k < 3; k++) { const w = faces[f * 3 + k]; if (w !== v) out.add(w); }
    return out;
  };
  const nb = new Set<number>();
  const pushAround = (v: number): void => {
    for (const w of neighbours(v, nb)) {
      heap.push(cost(v, w), v, w, stamp[v], stamp[w]);
      heap.push(cost(w, v), w, v, stamp[w], stamp[v]);
    }
  };
  for (let v = 0; v < V; v++) {
    for (const w of neighbours(v, nb)) if (w > v) {
      heap.push(cost(v, w), v, w, 0, 0);
      heap.push(cost(w, v), w, v, 0, 0);
    }
  }
  const before = [0, 0, 0], after = [0, 0, 0];
  const nu = new Set<number>(), nv = new Set<number>();
  /** May u go onto v with the surface left whole and facing as it did? */
  const allowed = (u: number, v: number): boolean => {
    neighbours(u, nu); neighbours(v, nv);
    if (onLine[u]) {
      // along its line only, and not where lines cross or end
      if (!isLine(u, v)) return false;
      let lines = 0;
      for (const w of nu) if (isLine(u, w)) lines++;
      if (lines !== 2) return false;
    }
    // u and v may have in common only the far corners of the faces on their edge
    let shared = 0;
    for (const f of vf[u]) {
      if (!has(f, v)) continue;
      const a = faces[f * 3], b = faces[f * 3 + 1], c = faces[f * 3 + 2];
      // the last triangle of a patch of colour (the light in a horse's eye) stays
      if (onLine[a] && onLine[b] && onLine[c] && isLine(a, b) && isLine(b, c) && isLine(c, a)) return false;
      shared++; nv.delete(a); nv.delete(b); nv.delete(c);
    }
    if (shared === 0 || errorOf(u, v) > drift2 * (area[u] + area[v])) return false;
    for (const w of nu) if (nv.has(w)) return false;
    for (const f of vf[u]) {
      if (has(f, v)) continue;
      const o = f * 3, k = faces[o] === u ? 0 : faces[o + 1] === u ? 1 : 2;
      // two faces back to back on the same corners: a solid piece closed flat
      const a = faces[o + (k + 1) % 3], b = faces[o + (k + 2) % 3];
      for (const g of vf[v]) if (has(g, a) && has(g, b)) return false;
      const lb = normalOf(f, before);
      faces[o + k] = v;
      const la = normalOf(f, after);
      faces[o + k] = u;
      if (la <= lb * 1e-3 || (before[0] * after[0] + before[1] * after[1] + before[2] * after[2]) < 0.2 * la * lb) return false;
    }
    return true;
  };
  let faceCount = nF;
  const e = [0, 0, 0, 0];
  while (faceCount > targetTris && heap.size > 0) {
    heap.pop(e);
    const u = e[0], v = e[1];
    if (dead[u] || dead[v] || stamp[u] !== e[2] || stamp[v] !== e[3] || !allowed(u, v)) continue;
    // collapse u onto v
    for (const f of vf[u]) {
      const o = f * 3;
      if (has(f, v)) {
        alive[f] = 0; faceCount--;
        for (let k = 0; k < 3; k++) { const w = faces[o + k]; if (w !== u) vf[w] = vf[w].filter((g) => g !== f); }
      } else {
        for (let k = 0; k < 3; k++) if (faces[o + k] === u) faces[o + k] = v;
        vf[v].push(f);
      }
    }
    vf[u] = [];
    dead[u] = 1;
    for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k];
    area[v] += area[u];
    stamp[v]++;
    for (const w of neighbours(v, nb)) stamp[w]++;
    pushAround(v);
    for (const w of [...nb]) pushAround(w);
  }
  // compact: one vertex per place and material still in use
  const slot = new Map<number, number>();
  const at: number[] = [], look: number[] = [];
  const idx: number[] = [];
  for (let f = 0; f < nF; f++) {
    if (!alive[f]) continue;
    for (let k = 0; k < 3; k++) {
      const w = faces[f * 3 + k], key = w * M + matOf(f);
      let i = slot.get(key);
      if (i === undefined) {
        i = at.length; slot.set(key, i);
        const own = cornerOf.get(key);
        at.push(own ?? rep[w]); look.push(own ?? firstCorner[f]);
      }
      idx.push(i);
    }
  }
  const n = at.length;
  const out: GlbMeshData = {
    vertexCount: n,
    position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3),
    index: new Uint32Array(idx),
    skinJoint: new Uint16Array(n * 4), skinWeight: new Float32Array(n * 4),
    part: new Uint16Array(n), mat: new Uint16Array(n),
    parts: src.parts, materials: src.materials, joints: src.joints, jointPos: src.jointPos,
    min: [...src.min] as [number, number, number], max: [...src.max] as [number, number, number],
  };
  for (let i = 0; i < n; i++) {
    const r = at[i], l = look[i];
    for (let a = 0; a < 3; a++) {
      out.position[i * 3 + a] = P[r * 3 + a];
      out.color[i * 3 + a] = src.color[l * 3 + a];
    }
    for (let a = 0; a < 4; a++) { out.skinJoint[i * 4 + a] = src.skinJoint[r * 4 + a]; out.skinWeight[i * 4 + a] = src.skinWeight[r * 4 + a]; }
    out.part[i] = src.part[l]; out.mat[i] = src.mat[l];
  }
  // normals from the faces now round each corner (area weighted)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, p = out.position;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const o of [a, b, c]) { out.normal[o] += nx; out.normal[o + 1] += ny; out.normal[o + 2] += nz; }
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(out.normal[i * 3], out.normal[i * 3 + 1], out.normal[i * 3 + 2]) || 1;
    for (let a = 0; a < 3; a++) out.normal[i * 3 + a] /= l;
  }
  return out;
}

/** Which places belong to a piece of at least `size` across (the rest are specks). */
function specks(src: GlbMeshData, weld: Int32Array, V: number, pos: Float64Array, size: number): (v: number) => boolean {
  const up = Int32Array.from({ length: V }, (_, i) => i);
  const root = (x: number): number => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
  for (let t = 0; t < src.index.length; t += 3) {
    const a = root(weld[src.index[t]]);
    up[root(weld[src.index[t + 1]])] = a; up[root(weld[src.index[t + 2]])] = a;
  }
  const lo = new Float64Array(V * 3).fill(Infinity), hi = new Float64Array(V * 3).fill(-Infinity);
  for (let v = 0; v < V; v++) {
    const r = root(v) * 3;
    for (let a = 0; a < 3; a++) { lo[r + a] = Math.min(lo[r + a], pos[v * 3 + a]); hi[r + a] = Math.max(hi[r + a], pos[v * 3 + a]); }
  }
  return (v) => { const r = root(v) * 3; return Math.max(hi[r] - lo[r], hi[r + 1] - lo[r + 1], hi[r + 2] - lo[r + 2]) >= size; };
}
