// Test helper: draws a mesh from many sides with a tiny software rasterizer and compares a simplified copy with the model it
// came from. A hole is a pixel well inside the model's outline where the copy shows nothing (front faces only, as the game
// draws them); a patch is one where the copy shows another material than the model does.
import type { GlbMeshData } from '../../src/assets/glbRig';

export interface Drawn { size: number; depth: Float64Array; mat: Int16Array; shade: Float32Array; tri: Int32Array }

/** Unit view directions spread evenly over the sphere. */
export function viewDirs(n: number): [number, number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

/** Orthographic view of `m` along `dir`, framed on the box of `frame` (so two meshes can share one framing). */
export function drawMesh(m: GlbMeshData, dir: readonly number[], frame: GlbMeshData, size = 160): Drawn {
  const [dx, dy, dz] = dir;
  let ux = dz, uy = 0, uz = -dx;
  const ul = Math.hypot(ux, uz);
  if (ul < 1e-6) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
  const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
  const c = [0, 1, 2].map((a) => (frame.min[a] + frame.max[a]) / 2);
  const rad = Math.hypot(frame.max[0] - frame.min[0], frame.max[1] - frame.min[1], frame.max[2] - frame.min[2]) / 2;
  const k = (size / 2 - 2) / rad;
  const n = m.vertexCount, P = m.position;
  const sx = new Float64Array(n), sy = new Float64Array(n), sz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3] - c[0], y = P[i * 3 + 1] - c[1], z = P[i * 3 + 2] - c[2];
    sx[i] = size / 2 + (x * ux + y * uy + z * uz) * k;
    sy[i] = size / 2 - (x * vx + y * vy + z * vz) * k;
    sz[i] = x * dx + y * dy + z * dz;
  }
  const out: Drawn = {
    size, depth: new Float64Array(size * size).fill(-Infinity), mat: new Int16Array(size * size).fill(-1),
    shade: new Float32Array(size * size), tri: new Int32Array(size * size).fill(-1),
  };
  for (let t = 0; t < m.index.length; t += 3) {
    const a = m.index[t], b = m.index[t + 1], d = m.index[t + 2];
    const area = (sx[b] - sx[a]) * (sy[d] - sy[a]) - (sy[b] - sy[a]) * (sx[d] - sx[a]);
    if (area >= 0) continue; // screen y is down: front faces come out negative
    const x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[d]))), x1 = Math.min(size - 1, Math.ceil(Math.max(sx[a], sx[b], sx[d])));
    const y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[d]))), y1 = Math.min(size - 1, Math.ceil(Math.max(sy[a], sy[b], sy[d])));
    const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2];
    const e2x = P[d * 3] - P[a * 3], e2y = P[d * 3 + 1] - P[a * 3 + 1], e2z = P[d * 3 + 2] - P[a * 3 + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const shade = (nx * dx + ny * dy + nz * dz) / (Math.hypot(nx, ny, nz) || 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((sx[b] - px) * (sy[d] - py) - (sy[b] - py) * (sx[d] - px)) / area;
      const w1 = ((sx[d] - px) * (sy[a] - py) - (sy[d] - py) * (sx[a] - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
      const z = w0 * sz[a] + w1 * sz[b] + w2 * sz[d], o = y * size + x;
      if (z <= out.depth[o]) continue;
      out.depth[o] = z; out.mat[o] = m.mat[a]; out.shade[o] = shade; out.tri[o] = t / 3;
    }
  }
  return out;
}

/** The share of the model's inner pixels (over `views` sides) that `copy` leaves open or shows in another material. */
export function compareMeshes(model: GlbMeshData, copy: GlbMeshData, views = 14, size = 160): { holes: number; patches: number; worstHoles: number } {
  let inner = 0, holes = 0, patches = 0, worst = 0;
  const m = Math.max(2, Math.round(size * 0.02));
  for (const dir of viewDirs(views)) {
    const a = drawMesh(model, dir, model, size), b = drawMesh(copy, dir, model, size);
    let vi = 0, vh = 0;
    for (let y = m; y < size - m; y++) for (let x = m; x < size - m; x++) {
      const o = y * size + x;
      // inner: covered here and all round, so a slightly smaller outline is not counted
      if (a.mat[o] < 0 || a.mat[o - m] < 0 || a.mat[o + m] < 0 || a.mat[o - m * size] < 0 || a.mat[o + m * size] < 0) continue;
      vi++;
      if (b.mat[o] < 0) vh++;
      else if (a.mat[o] !== b.mat[o] && a.mat[o - 1] === a.mat[o] && a.mat[o + 1] === a.mat[o]) patches++;
    }
    inner += vi; holes += vh;
    if (vi > 40) worst = Math.max(worst, vh / vi);
  }
  return { holes: holes / Math.max(1, inner), patches: patches / Math.max(1, inner), worstHoles: worst };
}
