// Leaves for props that wear no leaf atlas (their material is the buildings' one): each a real little folded leaf of two or four
// triangles. A shell of them over a dark heart makes a bush, a hedge or a head of cabbage read as leaves, not as a lump.
import { shade, type MeshBuilder, type V3 } from '../core/builder';

/** `n` leaves of length `size` lying like tiles on an ellipsoid (centre c, radii r), tips out and down a little; colours by height. */
export function leafShell(b: MeshBuilder, c: V3, r: V3, n: number, size: number, top: number, low: number, rnd: () => number, floor = -0.55): void {
  for (let i = 0; i < n; i++) {
    // an even spread over the ball (golden angle), jostled
    const ny = 1 - ((i + 0.5) / n) * (1 - floor), a = i * 2.39996 + rnd() * 0.7, h = Math.sqrt(Math.max(0, 1 - ny * ny));
    const nx = Math.cos(a) * h, nz = Math.sin(a) * h;
    const k = 0.9 + rnd() * 0.22;
    const x = c[0] + nx * r[0] * k, y = c[1] + ny * r[1] * k, z = c[2] + nz * r[2] * k;
    // along the leaf: down the slope of the ball and round it, by chance; its face to the light
    const spin = (rnd() - 0.5) * 2.4, tx = -nz, tz = nx;
    const dx = Math.cos(a) * ny, dy = -h, dz = Math.sin(a) * ny;
    let ux = dx * Math.cos(spin) + tx * Math.sin(spin), uy = dy * Math.cos(spin), uz = dz * Math.cos(spin) + tz * Math.sin(spin);
    const lift = 0.15 + rnd() * 0.5; // the tip stands off the bush
    ux += nx * lift; uy += ny * lift; uz += nz * lift;
    const l = Math.hypot(ux, uy, uz) || 1, L = (size * (0.75 + rnd() * 0.5)) / l;
    ux *= L; uy *= L; uz *= L;
    // across it: normal × along
    const wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux, w = 0.36;
    const p: V3 = [x, y, z], q: V3 = [x + ux, y + uy, z + uz];
    const m: V3 = [x + ux * 0.45, y + uy * 0.45, z + uz * 0.45], up = size * 0.1;
    const e1: V3 = [m[0] + wx * w + nx * up, m[1] + wy * w + ny * up, m[2] + wz * w + nz * up], e2: V3 = [m[0] - wx * w + nx * up, m[1] - wy * w + ny * up, m[2] - wz * w + nz * up];
    const col = shade(ny > 0.15 + (rnd() - 0.5) * 0.7 ? top : low, 0.78 + rnd() * 0.44);
    b.tri(p, e1, q, col);
    b.tri(p, q, e2, shade(col, 0.86));
  }
}

/** One arching leaf from a root: a strip of two lengths, seen from both sides. `a` its bearing, `out` its reach, `up` its height, `w` half its width. */
export function archLeaf(b: MeshBuilder, x: number, y: number, z: number, a: number, out: number, up: number, w: number, col: number): void {
  const c = Math.cos(a), s = Math.sin(a), px = -s * w, pz = c * w;
  const at = (t: number, h: number, k: number): [V3, V3] => [[x + c * out * t + px * k, y + h, z + s * out * t + pz * k], [x + c * out * t - px * k, y + h, z + s * out * t - pz * k]];
  const [r0, r1] = at(0, 0, 0.25), [m0, m1] = at(0.55, up, 1), t: V3 = [x + c * out, y + up * 0.72, z + s * out];
  const d = shade(col, 0.8), u = shade(col, 0.62);
  b.quad(r1, m1, m0, r0, d); b.tri(m1, t, m0, col);
  b.quad(r0, m0, m1, r1, u); b.tri(m0, t, m1, u);
}
