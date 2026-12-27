// The watchtower (docs/WORKSHOPS.md §Towers): four raking legs braced on every side, a boarded floor under a small hipped roof with a
// breast-high parapet all round, a ladder up the front, a horn to blow and an iron cresset for the night. Level 2 stands it on a stone
// base with a door in it. The heights are those of agents/stations.ts (walkHeight), the ladder's foot that of agents/nav/walls.ts.
import type { BuildingDef } from '../../../content/types';
import { F, Layer, shade, type V3 } from '../../core/builder';
import { flagPole, opening, type Ctx } from '../parts';
import { buildRoof, roofLook } from '../roof';
import { COL, roofTint } from '../style';

/** Height of the fighting floor by level (agents/stations.ts has the same numbers). */
export const WATCH_FLOOR: readonly [number, number] = [8.6, 10.6];

export function watchtower(ctx: Ctx, def: BuildingDef): void {
  const { b, s, lod, level: q } = ctx;
  const H = WATCH_FLOOR[q >= 2 ? 1 : 0];
  const oak = s.timber, raw = COL.timberRaw;
  const base = q >= 2 ? 3.2 : 0;
  const foot = 2.05, head = 1.5, R = def.w / 2 - 0.45;
  const at = (y: number): number => foot + (head - foot) * (y / H);
  const stone = COL.stoneGrey;
  if (base > 0) {
    b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
      b.taperBox(-foot - 0.2, -0.4, -foot - 0.2, foot + 0.2, base, foot + 0.2, 0.18, 0.18, stone);
      b.box(-foot - 0.08, base, -foot - 0.08, foot + 0.08, base + 0.14, foot + 0.08, shade(stone, 1.12), 'b');
      if (lod === 0) for (let i = 0; i < 26; i++) {
        // the stones of the base, picked out here and there
        const side = i % 4, u = ((i * 0.618) % 1) * 3.6 - 1.8, y = 0.25 + ((i * 0.383) % 1) * (base - 0.6), k = foot + 0.21 - 0.05 * (y / base) * 3;
        b.push(); b.rotY((side * Math.PI) / 2); b.box(u - 0.24, y, k - 0.1, u + 0.24, y + 0.26, k + 0.02, shade(stone, 0.86 + ((i * 7) % 5) * 0.07)); b.pop();
      }
    });
    b.push(); b.translate(0, 0, foot + 0.16);
    opening(ctx, { side: 'pz', u: -1.05, w: 0.85, h: 1.9, y: 0.05, kind: 'door', frame: 'stone' });
    b.pop();
  } else {
    // stones under the feet of the posts
    b.state({ layer: Layer.Ground, flags: F.Snow }, () => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * foot - 0.3, -0.35, z * foot - 0.3, x * foot + 0.3, 0.14, z * foot + 0.3, stone); });
  }
  b.state({ layer: Layer.Frame, flags: F.Snow | F.Burn }, () => {
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.beam([x * at(base), base - 0.1, z * at(base)], [x * head, H, z * head], 0.26, 0.26, shade(oak, x * z > 0 ? 1.05 : 0.95));
    // rails and crossed braces, bay over bay
    const bays = 3, h = (H - base) / bays;
    for (let k = 0; k < bays; k++) {
      const y0 = base + k * h + 0.25, y1 = base + (k + 1) * h - 0.1, a = at(y0), c = at(y1);
      for (let side = 0; side < 4; side++) {
        b.push(); b.rotY((side * Math.PI) / 2);
        b.beam([-c - 0.12, y1, c], [c + 0.12, y1, c], 0.16, 0.2, shade(oak, 0.92));
        if (lod < 2 && !(side === 0 && k === 0)) {
          b.beam([-a, y0, a + 0.05], [c, y1, c + 0.05], 0.12, 0.14, shade(raw, 0.95));
          b.beam([a, y0, a - 0.05], [-c, y1, c - 0.05], 0.12, 0.14, shade(raw, 0.88));
        }
        b.pop();
      }
    }
  });
  b.state({ layer: Layer.Wall, flags: F.Snow | F.Burn }, () => {
    // the floor on its joists, boarded
    for (const x of [-1.6, -0.55, 0.55, 1.6]) b.box(x - 0.08, H - 0.32, -R - 0.12, x + 0.08, H - 0.1, R + 0.12, shade(oak, 0.85));
    const n = lod === 0 ? 9 : 1, w = (2 * R) / n;
    for (let i = 0; i < n; i++) b.box(-R + i * w + (n > 1 ? 0.01 : 0), H - 0.1, -R, -R + (i + 1) * w - (n > 1 ? 0.01 : 0), H, R, shade(raw, 0.9 + ((i * 5) % 4) * 0.05));
    // the parapet: boards on a rail, with a gap at the head of the ladder
    for (let side = 0; side < 4; side++) {
      b.push(); b.rotY((side * Math.PI) / 2);
      const runs: [number, number][] = side === 0 ? [[-R, -0.45], [0.45, R]] : [[-R, R]];
      for (const [u0, u1] of runs) {
        b.box(u0, H, R - 0.09, u1, H + 0.98, R, shade(raw, 0.86 + side * 0.04));
        b.box(u0 - 0.03, H + 0.98, R - 0.15, u1 + 0.03, H + 1.08, R + 0.05, shade(oak, 1.05));
        if (lod === 0) for (let u = u0 + 0.35; u < u1 - 0.05; u += 0.38) b.box(u - 0.012, H + 0.02, R, u + 0.012, H + 0.96, R + 0.006, shade(oak, 0.6));
      }
      b.pop();
    }
    // posts up to the plate of the roof
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * (R - 0.09) - 0.09, H, z * (R - 0.09) - 0.09, x * (R - 0.09) + 0.09, H + 2.35, z * (R - 0.09) + 0.09, oak);
    for (let side = 0; side < 4; side++) { b.push(); b.rotY((side * Math.PI) / 2); b.box(-R, H + 2.28, R - 0.2, R, H + 2.44, R - 0.02, shade(oak, 0.95)); b.pop(); }
  });
  const mat = s.id === 'norse' ? 'shingle' : s.id === 'gael' ? 'heather' : 'thatch';
  const lk = roofLook(mat, roofTint(mat, s));
  const roof = buildRoof(b, { x0: -R, x1: R, z0: -R, z1: R, eaveY: H + 2.42, type: 'hip', pitch: 42, ov: 0.35, gov: 0.35, ridge: 'plain', frame: true }, { ...lk, thickness: Math.min(lk.thickness, 0.16) }, lod);
  b.state({ layer: Layer.Detail, flags: F.Snow | F.Burn }, () => {
    // the ladder, steep, from the edge of the plot to the gap in the parapet
    const z0 = def.d / 2 + 0.05, z1 = R + 0.06;
    for (const x of [-0.24, 0.24]) b.beam([x, -0.05, z0], [x, H + 0.95, z1 - 0.06], 0.07, 0.09, raw);
    if (lod < 2) for (let y = 0.35; y < H; y += lod === 0 ? 0.36 : 0.75) { const k = y / (H + 0.95), z = z0 + (z1 - 0.06 - z0) * k; b.beam([-0.27, y, z], [0.27, y, z], 0.045, 0.045, shade(raw, 0.85)); }
    if (lod === 0) {
      // the horn on its peg, a sheaf of arrows in a barrel, the cresset on its arm
      const p: V3 = [R - 0.2, H + 1.75, -R + 0.25];
      b.tube([p[0], p[1], p[2]], [p[0] - 0.22, p[1] - 0.16, p[2] + 0.1], 0.02, 0.05, 6, 0xd8c8a0);
      b.cyl(-R + 0.4, -R + 0.4, H, H + 0.62, 0.2, 0.22, 8, { side: shade(raw, 0.8), top: 0x2a2018 });
      for (let i = 0; i < 7; i++) { const x = -R + 0.4 + Math.cos(i) * 0.1, z = -R + 0.4 + Math.sin(i * 1.7) * 0.1; b.beam([x, H + 0.3, z], [x * 1.01, H + 0.98, z * 1.01], 0.016, 0.016, 0xbfa878); }
      b.beam([R, H + 0.9, R - 0.3], [R, H + 1.5, R - 0.3], 0.05, 0.05, COL.iron);
      b.beam([R, H + 1.5, R - 0.3], [R + 0.34, H + 1.62, R - 0.3], 0.05, 0.05, COL.iron);
      b.cyl(R + 0.38, R - 0.3, H + 1.45, H + 1.78, 0.1, 0.17, 6, { side: COL.iron, top: 0x3a2a1a });
    }
  });
  if (base === 0) ctx.out.doors.push({ x: 0, z: def.d / 2 + 0.4 }); // (no door: the way in is the foot of the ladder)
  flagPole(ctx, 0, roof.topY - 0.25, 0, 2.2, ctx.owner);
}
