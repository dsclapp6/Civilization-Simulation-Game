// What of a model hangs in the air: its pieces (triangles that share a corner) are joined where their faces come within a few
// centimetres of each other; whatever is not joined, piece by piece, to something that stands on the ground is reported.
import type { MeshBuilder } from '../../src/assets/core/builder';

export interface Loose { x: number; y: number; z: number; w: number; h: number; d: number; tris: number; col: string }

export function floating(parts: readonly MeshBuilder[], ground: number, skip?: (b: MeshBuilder, t: number) => boolean): Loose[] {
  // (a great church is looked at on a coarser grain than a hut)
  let far = 0;
  for (const b of parts) for (let i = 0; i < b.pos.length; i += 9) far = Math.max(far, Math.abs(b.pos[i]), Math.abs(b.pos[i + 2]));
  const CELL = far > 11 ? 0.13 : far > 6.5 ? 0.08 : 0.055;
  const up: number[] = [];
  const find = (a: number): number => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
  const join = (a: number, b: number): void => { const p = find(a), q = find(b); if (p !== q) up[p] = q; };
  const tris: number[][] = [];
  const cols: string[] = [];
  const corner = new Map<string, number>();
  for (const b of parts) for (let t = 0; t < b.triCount; t++) {
    if (skip?.(b, t)) continue;
    const o = t * 9, id = tris.length, P = b.pos;
    up.push(id);
    const q: number[] = [];
    for (let i = 0; i < 9; i++) q.push(P[o + i]);
    tris.push(q);
    cols.push('');
    for (let v = 0; v < 3; v++) {
      const k = `${Math.round(q[v * 3] * 100)},${Math.round(q[v * 3 + 1] * 100)},${Math.round(q[v * 3 + 2] * 100)}`;
      const was = corner.get(k);
      if (was === undefined) corner.set(k, id); else join(was, id);
    }
  }
  const cells = new Map<number, number>();
  const key = (i: number, j: number, k: number): number => (i + 2048) * 16777216 + (j + 2048) * 4096 + (k + 2048);
  const own: Array<[number, number, number, number]> = [];
  tris.forEach((q, id) => {
    const a = Math.hypot(q[3] - q[0], q[4] - q[1], q[5] - q[2]), c = Math.hypot(q[6] - q[0], q[7] - q[1], q[8] - q[2]);
    const n = Math.max(1, Math.ceil(a / CELL)), m = Math.max(1, Math.ceil(c / CELL));
    let last = NaN;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const u = i / n, v = j / m;
      if (u + v > 1.0001) break;
      const x = q[0] + (q[3] - q[0]) * u + (q[6] - q[0]) * v, y = q[1] + (q[4] - q[1]) * u + (q[7] - q[1]) * v, z = q[2] + (q[5] - q[2]) * u + (q[8] - q[2]) * v;
      const ci = Math.floor(x / CELL), cj = Math.floor(y / CELL), ck = Math.floor(z / CELL), k = key(ci, cj, ck);
      if (k === last) continue;
      last = k;
      const was = cells.get(k);
      if (was === undefined) { cells.set(k, id); own.push([ci, cj, ck, id]); } else join(was, id);
    }
  });
  for (const [i, j, k, id] of own) for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const o = cells.get(key(i + a, j + b, k + c));
    if (o !== undefined) join(o, id);
  }
  const box = new Map<number, number[]>();
  tris.forEach((q, id) => {
    const r = find(id);
    let g = box.get(r);
    if (!g) box.set(r, (g = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]));
    for (let v = 0; v < 9; v++) { const a = v % 3; if (q[v] < g[a]) g[a] = q[v]; if (q[v] > g[a + 3]) g[a + 3] = q[v]; }
    g[6]++;
  });
  void cols;
  return [...box.values()].filter((g) => g[1] > ground).map((g) => ({
    x: (g[0] + g[3]) / 2, y: g[1], z: (g[2] + g[5]) / 2, w: g[3] - g[0], h: g[4] - g[1], d: g[5] - g[2], tris: g[6], col: '',
  }));
}
export const say = (l: Loose): string => `${l.w.toFixed(2)}×${l.h.toFixed(2)}×${l.d.toFixed(2)} at ${l.x.toFixed(1)},${l.y.toFixed(2)},${l.z.toFixed(1)}`;
