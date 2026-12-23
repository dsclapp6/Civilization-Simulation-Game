// Wraps the outfit pictures round a built body. body.ts and head.ts mark what each vertex belongs to while they build
// (MeshBuilder.wear); here each mark becomes a place in the picture, from where the vertex stands in the bind pose: how far
// round the trunk or limb, and how far down it. So one picture fits every body, and nothing has to be unwrapped by hand.
import type { GeometryData } from '../engine/builder';
import { headFrame } from '../human/head';
import type { HumanDims } from '../human/skeleton';
import { BELT_ROW, WEAR, WEAR_H, WEAR_RECTS, WEAR_W, type WearRect } from './layout';
import { APRON, FUR, HEAD_CLOTH, HELM_STEEL, type Outfit } from './choose';
import { wearLayer } from './wardrobe';

/** Where each garment ends, and the colours that say a limb is bare or booted there (body.ts builds one tube for both). */
export interface DressPlan { skirt: number; over: number; cloak: number; apron: number; skin: number; boot: number }

export const pack565 = (c: number): number => ((((c >> 16) & 255) * 31 + 127) / 255 | 0) << 11 | ((((c >> 8) & 255) * 63 + 127) / 255 | 0) << 5 | (((c & 255) * 31 + 127) / 255 | 0);

const TAU = Math.PI * 2;
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/**
 * Turns the marks in g.outfit into picture coordinates: (u x 32767, v x 65535, layer + 256 x shade, second dye RGB565).
 * Triangles that cross the seam up the back get their own copy of the far vertices, so the picture does not run backwards there.
 */
export function dressBody(g: GeometryData, d: HumanDims, o: Outfit, hems: DressPlan): GeometryData {
  const w = g.outfit;
  if (!w) return g;
  const H = d.H, R = WEAR_RECTS, P = g.position;
  const hf = headFrame(d);
  const L = {
    body: wearLayer(o.body), over: o.over ? wearLayer(o.over) : 0, cloak: wearLayer(o.cloak), arm: wearLayer(o.arm), leg: wearLayer(o.leg), plate: wearLayer(o.plate),
    hood: wearLayer(HEAD_CLOTH), mail: wearLayer(o.coif), helm: wearLayer(HELM_STEEL), apron: wearLayer(APRON), fur: wearLayer(FUR),
  };
  const dyeB = pack565(o.dyeB), overB = pack565(o.overB), cloakB = pack565(o.cloakB);
  const top = d.neckY + 0.012 * H;
  const wristY = d.shoulderY - d.upperArm - d.foreArm;
  const u = new Float32Array(g.vertexCount), v = new Float32Array(g.vertexCount);
  const layer = new Uint8Array(g.vertexCount), dye = new Uint16Array(g.vertexCount), wraps = new Uint8Array(g.vertexCount);

  // half a texel in from every edge, so a neighbour's picture never bleeds in
  const put = (i: number, r: WearRect, s: number, t: number, lay: number, second: number): void => {
    u[i] = (r.x + 0.5 + clamp01(s) * (r.w - 1)) / WEAR_W; v[i] = (r.y + 0.5 + clamp01(t) * (r.h - 1)) / WEAR_H; layer[i] = lay; dye[i] = second;
  };
  const round = (i: number, x: number, z: number, t: number, lay: number, second: number): void => {
    u[i] = 0.5 + Math.atan2(x, z) / TAU; v[i] = (0.5 + clamp01(t) * (R.body.h - 1)) / WEAR_H; layer[i] = lay; dye[i] = second; wraps[i] = 1;
  };
  /** Neck to waist to hem, as rows of the body picture (0..1). */
  const trunk = (y: number, hem: number): number => (y >= d.waistY
    ? (BELT_ROW * (top - y)) / (top - d.waistY)
    : BELT_ROW + ((R.body.h - BELT_ROW) * (d.waistY - y)) / Math.max(0.05 * H, d.waistY - hem)) / R.body.h;
  const half = (x: number, z: number): number => 1 - Math.abs(Math.atan2(x, z)) / Math.PI;

  for (let i = 0; i < g.vertexCount; i++) {
    let tag = w[i * 4 + 2];
    if (!tag) continue;
    if (tag === WEAR.arm || tag === WEAR.leg) {
      const c = (g.color[i * 3] << 16) | (g.color[i * 3 + 1] << 8) | g.color[i * 3 + 2];
      if (c === hems.skin) continue;
      if (c === hems.boot && tag === WEAR.leg) tag = WEAR.boot;
    }
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const ax = Math.sign(x) * d.shoulderX, lx = Math.sign(x) * d.hipX;
    switch (tag) {
      case WEAR.body: round(i, x, z, trunk(y, hems.skirt), L.body, dyeB); break;
      case WEAR.over: round(i, x, z, trunk(y, hems.over), L.over, overB); break;
      case WEAR.apron: round(i, x, z, trunk(y, hems.apron), L.apron, dyeB); break;
      case WEAR.cloak: round(i, x, z + 0.03 * H, (d.neckY + 0.02 * H - y) / (d.neckY + 0.02 * H - hems.cloak), L.cloak, cloakB); break;
      case WEAR.arm: case WEAR.armPlate:
        put(i, R.arm, half(x - ax, z + 0.004 * H), (d.shoulderY + 0.012 * H - y) / (d.shoulderY + 0.012 * H - wristY), tag === WEAR.arm ? L.arm : L.plate, dyeB);
        break;
      case WEAR.leg: case WEAR.legPlate:
        put(i, R.leg, half(x - lx, z), (d.hipY + 0.04 * H - y) / (d.hipY + 0.036 * H - d.ankleY), tag === WEAR.leg ? L.leg : L.plate, dyeB);
        break;
      case WEAR.boot: put(i, R.boot, half(x - lx, z), (d.kneeY - 0.085 * H - y) / (d.kneeY - 0.089 * H - d.ankleY), L.leg, dyeB); break;
      case WEAR.shoe: put(i, R.shoe, y / (d.ankleY * 1.5), (z + 0.035 * H) / (0.15 * H), L.leg, dyeB); break;
      // hoods, veils and coifs are cut from the same cloth or mail as a body, at its own scale
      case WEAR.hood: case WEAR.mailHood: round(i, x, z - hf.cz, (d.crownY + 0.06 * hf.hh - y) / 1.2, tag === WEAR.hood ? L.hood : L.mail, dyeB); break;
      case WEAR.bracer: put(i, R.boot, half(x - ax, z), (d.shoulderY - d.upperArm - 0.03 * H - y) / (d.foreArm - 0.042 * H), L.body, dyeB); break;
      case WEAR.helm: round(i, x, z - hf.cz, (d.crownY + 0.1 * hf.hh - y) / (1.2 * hf.hh), L.helm, dyeB); break;
      case WEAR.fur: round(i, x, z, (y / (0.5 * H)) % 1, L.fur, dyeB); break;
      case WEAR.given: u[i] = w[i * 4] / 65535; v[i] = w[i * 4 + 1] / 65535; layer[i] = w[i * 4 + 3]; dye[i] = dyeB; break;
      default: break;
    }
  }

  // the seam up the back
  const copies: number[] = [], copyOf = new Map<number, number>(), index = g.index;
  for (let t = 0; t < g.indexCount; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (!wraps[a] || !wraps[b] || !wraps[c]) continue;
    const hi = Math.max(u[a], u[b], u[c]);
    if (hi - Math.min(u[a], u[b], u[c]) <= 0.5) continue;
    for (let k = 0; k < 3; k++) {
      const i = index[t + k];
      if (u[i] >= 0.5) continue;
      let n = copyOf.get(i);
      if (n === undefined) { n = g.vertexCount + copies.length; copyOf.set(i, n); copies.push(i); }
      index[t + k] = n;
    }
  }
  const n = g.vertexCount + copies.length;
  const grow = <T extends Float32Array | Int8Array | Uint8Array>(a: T, size: number): T => {
    if (!copies.length) return a;
    const b = new (a.constructor as new (n: number) => T)(n * size);
    b.set(a as never);
    copies.forEach((from, k) => { for (let s = 0; s < size; s++) b[(g.vertexCount + k) * size + s] = a[from * size + s]; });
    return b;
  };
  const wear = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) {
    const from = i < g.vertexCount ? i : copies[i - g.vertexCount];
    if (!layer[from]) continue;
    wear[i * 4] = Math.round((u[from] + (i === from ? 0 : 1)) * 32767); wear[i * 4 + 1] = Math.round(v[from] * 65535);
    wear[i * 4 + 2] = layer[from] + 255 * 256; wear[i * 4 + 3] = dye[from];
  }
  return { vertexCount: n, indexCount: g.indexCount, position: grow(P, 3), normal: grow(g.normal, 3), color: grow(g.color, 3), skin: grow(g.skin, 4), index, outfit: wear };
}
