// Motions made elsewhere and set onto this rig (tools/motions/build.mjs; sources and licences: MOTIONS.md): the cuts, thrusts, kicks,
// side steps, rolls and reactions of a fight. A motion keeps its bones' turns as quaternions (an arm held straight out sits on the pole of
// the Euler angles the keyed clips use), and is read into the same pose vector as every other clip, so the layers above need not know.
import { CH, type Clip, POSE_N } from './pose';
import { POSE_BONES } from './skeleton';
import DATA from './motions.json';

/** Numbers in one stored frame: a quaternion per bone and the hips' offset (fractions of height). */
const STRIDE = POSE_BONES * 4 + 3;

interface Stored { dur: number; frames: number; loop?: boolean; ground?: boolean; data: string }

function decode(m: Stored): Float32Array {
  const bin = atob(m.data);
  const n = m.frames * STRIDE;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
    if (v > 32767) v -= 65536;
    out[i] = i % STRIDE >= POSE_BONES * 4 ? v / 8000 : v / 32000;
  }
  return out;
}

export interface Motion { clip: Clip; ground: boolean }

/** Every motion by name (`attack_slash_3`, `dodge_1`, `hit_2`, `guard_shield` …). */
export const MOTIONS: Readonly<Record<string, Motion>> = Object.fromEntries(
  Object.entries(DATA as Record<string, Stored>).map(([name, m]) => [name, {
    clip: { dur: m.dur, loop: m.loop === true || name.startsWith('attack_'), frames: m.frames, data: new Float32Array(0), quats: decode(m) },
    ground: m.ground === true,
  }]),
);

/** Euler angles (YXZ, as engine/affine.ts) of a quaternion, written at `o`. */
export function quatToEuler(x: number, y: number, z: number, w: number, out: Float32Array, o: number): void {
  const s = 2 * (y * z - w * x); // −sin(pitch) sits in row 1, column 2
  const m12 = s > 1 ? 1 : s < -1 ? -1 : s;
  out[o] = Math.asin(-m12);
  if (Math.abs(m12) < 0.99999) {
    out[o + 1] = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
    out[o + 2] = Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z));
  } else {
    out[o + 1] = Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z));
    out[o + 2] = 0;
  }
}

/** The quaternion of YXZ Euler angles, written to `out`. */
export function eulerToQuat(ex: number, ey: number, ez: number, out: Float64Array): void {
  const cx = Math.cos(ex / 2), sx = Math.sin(ex / 2), cy = Math.cos(ey / 2), sy = Math.sin(ey / 2), cz = Math.cos(ez / 2), sz = Math.sin(ez / 2);
  out[0] = cy * sx * cz + sy * cx * sz;
  out[1] = sy * cx * cz - cy * sx * sz;
  out[2] = cy * cx * sz - sy * sx * cz;
  out[3] = cy * cx * cz + sy * sx * sz;
}

/** Reads a stored motion at time t (seconds) into a pose. */
export function sampleMotion(clip: Clip, t: number, out: Float32Array): void {
  const q = clip.quats!;
  let tt = t;
  if (clip.loop) { tt = t % clip.dur; if (tt < 0) tt += clip.dur; } else tt = Math.max(0, Math.min(clip.dur, t));
  const fpos = (tt / clip.dur) * (clip.frames - 1);
  const f0 = Math.min(clip.frames - 1, Math.floor(fpos)), f1 = Math.min(clip.frames - 1, f0 + 1);
  const u = fpos - f0, v = 1 - u;
  const a = f0 * STRIDE, b = f1 * STRIDE;
  out.fill(0, 0, POSE_N);
  for (let i = 0; i < POSE_BONES; i++) {
    const o = i * 4;
    // (neighbouring frames are stored on the same side, so a straight blend is the short way)
    let x = q[a + o] * v + q[b + o] * u, y = q[a + o + 1] * v + q[b + o + 1] * u, z = q[a + o + 2] * v + q[b + o + 2] * u, w = q[a + o + 3] * v + q[b + o + 3] * u;
    const l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
    x *= l; y *= l; z *= l; w *= l;
    quatToEuler(x, y, z, w, out, i * 3);
  }
  const r = POSE_BONES * 4;
  out[CH.rootX] = q[a + r] * v + q[b + r] * u;
  out[CH.rootY] = q[a + r + 1] * v + q[b + r + 1] * u;
  out[CH.rootZ] = q[a + r + 2] * v + q[b + r + 2] * u;
}

const qa = new Float64Array(4), qb = new Float64Array(4);

/** From pose a to pose b by t: every bone turns the short way (angles alone would spin an arm that passes its pole). */
export function blendPose(out: Float32Array, a: Float32Array, b: Float32Array, t: number): void {
  for (let i = 0; i < POSE_BONES * 3; i += 3) {
    const dx = b[i] - a[i], dy = b[i + 1] - a[i + 1], dz = b[i + 2] - a[i + 2];
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 0.5) { out[i] = a[i] + dx * t; out[i + 1] = a[i + 1] + dy * t; out[i + 2] = a[i + 2] + dz * t; continue; }
    eulerToQuat(a[i], a[i + 1], a[i + 2], qa);
    eulerToQuat(b[i], b[i + 1], b[i + 2], qb);
    const s = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3] < 0 ? -t : t, v = 1 - t;
    const x = qa[0] * v + qb[0] * s, y = qa[1] * v + qb[1] * s, z = qa[2] * v + qb[2] * s, w = qa[3] * v + qb[3] * s;
    const l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
    quatToEuler(x * l, y * l, z * l, w * l, out, i);
  }
  for (let c = POSE_BONES * 3; c < POSE_N; c++) out[c] = a[c] + (b[c] - a[c]) * t;
}
