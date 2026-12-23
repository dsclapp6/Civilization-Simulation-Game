// Reading a glTF binary's skeleton and motions, with nothing but Node: just enough for tools/motions/build.mjs.
import { readFileSync } from 'node:fs';

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qrot = (q, v) => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
export const qnorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((c) => c / l); };
export const qlerp = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; return qnorm(a.map((c, i) => c * (1 - t) + s * b[i] * t)); };

const COMP = { 5126: [Float32Array, 4], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5121: [Uint8Array, 1] };
const WIDTH = { SCALAR: 1, VEC3: 3, VEC4: 4 };

export function loadRig(path) {
  const b = readFileSync(path);
  const n = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + n).toString('utf8'));
  const bin = b.subarray(20 + n + 8);
  const acc = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], [T, s] = COMP[a.componentType], w = WIDTH[a.type];
    const o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Float64Array(a.count * w);
    const stride = v.byteStride ?? s * w;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < w; c++) out[k * w + c] = T === Float32Array ? bin.readFloatLE(o + k * stride + c * 4) : T === Uint16Array ? bin.readUInt16LE(o + k * stride + c * 2) : bin.readUInt8(o + k * stride + c);
    return out;
  };
  const parent = j.nodes.map(() => -1);
  j.nodes.forEach((o, i) => (o.children ?? []).forEach((c) => { parent[c] = i; }));
  const index = new Map(j.nodes.map((o, i) => [o.name, i]));
  const rest = j.nodes.map((o) => ({ t: o.translation ?? [0, 0, 0], r: o.rotation ?? [0, 0, 0, 1] }));
  const world = (local) => {
    const W = [];
    const w = (i) => {
      if (W[i]) return W[i];
      const l = local[i];
      if (parent[i] < 0) return (W[i] = { t: l.t, r: l.r });
      const p = w(parent[i]), t = qrot(p.r, l.t);
      return (W[i] = { t: [t[0] + p.t[0], t[1] + p.t[1], t[2] + p.t[2]], r: qmul(p.r, l.r) });
    };
    j.nodes.forEach((_, i) => w(i));
    return W;
  };
  const clips = new Map();
  for (const a of j.animations ?? []) {
    const ch = a.channels.map((c) => ({ node: c.target.node, path: c.target.path, s: a.samplers[c.sampler] })).filter((c) => c.path !== 'scale' && c.path !== 'weights')
      .map((c) => ({ ...c, times: acc(c.s.input), values: acc(c.s.output), cubic: c.s.interpolation === 'CUBICSPLINE', step: c.s.interpolation === 'STEP' }));
    const dur = Math.max(...ch.map((c) => c.times[c.times.length - 1]));
    const at = (t) => {
      const local = rest.map((r) => ({ t: r.t, r: r.r }));
      for (const c of ch) {
        const w = c.path === 'rotation' ? 4 : 3, T = c.times;
        let k = 0;
        while (k < T.length - 2 && T[k + 1] <= t) k++;
        const k1 = Math.min(T.length - 1, k + 1);
        const u = c.step || k1 === k ? 0 : Math.max(0, Math.min(1, (t - T[k]) / (T[k1] - T[k] || 1)));
        const g = (q) => { const o = (c.cubic ? q * 3 + 1 : q) * w; return Array.from(c.values.subarray(o, o + w)); };
        const A = g(k), B = g(k1);
        local[c.node][c.path === 'rotation' ? 'r' : 't'] = c.path === 'rotation' ? qlerp(A, B, u) : A.map((x, i) => x + (B[i] - x) * u);
      }
      return world(local);
    };
    clips.set(a.name, { dur, at });
  }
  return { index, rest: world(rest), clips };
}
