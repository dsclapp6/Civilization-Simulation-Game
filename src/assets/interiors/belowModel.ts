// The look of the places under the ground (docs/INTERIORS.md §Below): walls of coursed stone, vaults over the rooms, flights cut in
// the rock, irons on the walls, gratings, the water of a drain, ladders up to the light. Drawn from the plans of below.ts by
// interiors/model.ts. The vaults face down only, so a camera over them looks into the rooms.
import { F, mixHex, shade, type MeshBuilder } from '../core/builder';
import type { InteriorPlan, PBox, PFurn, PStair } from './types';

export const BELOW: ReadonlySet<string> = new Set(['dungeon', 'sewer']);
const STONE = 0x7d776d, DAMP = 0x5c6152, IRON = 0x34302c, RUST = 0x6a4530, BONE = 0xcfc6ae, WATER = 0x3c4a38;

/** A wall of coursed stone: the surface tile draws the courses (assets/core/pixelSurfaces.ts), so the model is plain; damp and green at the foot. */
export function drawStoneWall(b: MeshBuilder, p: PBox, kind: string): void {
  const base = kind === 'sewer' ? mixHex(STONE, 0x7a5a48, 0.45) : STONE;
  const bands: [number, number, number][] = [[p.y0, 0.42, 0.5], [0.42, 0.84, 0.22], [0.84, p.y1, 0.04]];
  b.state({ flags: b.flags | F.Dressed }, () => {
    for (const [a, c, damp] of bands) {
      const y0 = Math.max(a, p.y0), y1 = Math.min(c, p.y1);
      if (y1 - y0 < 0.01) continue;
      const col = shade(mixHex(base, DAMP, damp), damp > 0.4 ? 0.92 : 1.08);
      b.box(p.x0, y0, p.z0, p.x1, y1, p.z1, { side: col, top: shade(base, 0.4), bottom: shade(col, 0.7) }, 'b');
    }
  });
}

/** The vault over a room: a low barrel across its shorter way, seen from below only, with a rib every few metres. */
export function drawVault(b: MeshBuilder, plan: InteriorPlan): void {
  for (const r of plan.rooms) {
    if (r.level > 0 && plan.kind === 'dungeon') { b.quad([r.x0, r.ceil, r.z0], [r.x1, r.ceil, r.z0], [r.x1, r.ceil, r.z1], [r.x0, r.ceil, r.z1], shade(STONE, 0.55)); continue; }
    const w = r.x1 - r.x0, d = r.z1 - r.z0, acrossX = w < d, S = acrossX ? w : d, L = acrossX ? d : w;
    const rise = Math.min(0.75, S * 0.16), n = 6;
    const P = (t: number, a: number, lift: number): [number, number, number] => {
      const y = r.ceil - rise + rise * Math.sin(Math.PI * t) + lift;
      return acrossX ? [r.x0 + t * S, y, r.z0 + a] : [r.x0 + a, y, r.z0 + t * S];
    };
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, c = shade(plan.kind === 'sewer' ? mixHex(STONE, 0x7a5a48, 0.45) : STONE, 0.6 + (i % 2) * 0.05);
      const q = acrossX ? [P(t0, 0, 0), P(t1, 0, 0), P(t1, L, 0), P(t0, L, 0)] : [P(t1, 0, 0), P(t0, 0, 0), P(t0, L, 0), P(t1, L, 0)];
      b.state({ flags: b.flags | F.Dressed }, () => b.quad(q[0], q[1], q[2], q[3], c));
    }
    const ribs = Math.floor(L / 3.6);
    for (let k = 1; k <= ribs; k++) {
      const a = (k * L) / (ribs + 1);
      // (a rib is one dressed piece after another, too narrow for the tile of blocks)
      b.state({ flags: b.flags | F.Plain }, () => { for (let i = 0; i < n; i++) b.beam(P(i / n, a, -0.07), P((i + 1) / n, a, -0.07), 0.3, 0.16, shade(STONE, 0.74 + (i % 2) * 0.08)); });
    }
  }
}

/** A light on the wall: an iron basket of fire on an arm out of the stone (or on a chain from the vault, where no wall is near). */
export function drawCresset(b: MeshBuilder, glow: MeshBuilder, plan: InteriorPlan, x: number, y: number, z: number): void {
  let ax = 0, az = 0, best = 0.6;
  for (const w of plan.partitions) {
    if (w.y0 > y || w.y1 < y) continue;
    const nx = Math.max(w.x0, Math.min(x, w.x1)), nz = Math.max(w.z0, Math.min(z, w.z1)), d = Math.hypot(nx - x, nz - z);
    if (d < best && d > 1e-3) { best = d; ax = (nx - x) / d; az = (nz - z) / d; }
  }
  const wall = ax !== 0 || az !== 0, off = wall ? Math.max(0, 0.26 - best) : 0, cx = x - ax * off, cz = z - az * off;
  if (wall) b.beam([x + ax * best, y - 0.3, z + az * best], [cx, y - 0.12, cz], 0.045, 0.045, IRON);
  else b.beam([cx, y + 0.1, cz], [cx, y + 1.2, cz], 0.02, 0.02, IRON);
  b.cyl(cx, cz, y - 0.16, y + 0.02, 0.07, 0.12, 7, IRON);
  b.cyl(cx, cz, y + 0.0, y + 0.03, 0.1, 0.1, 7, 0x1c1512);
  glow.blob(cx, y + 0.12, cz, 0.075, 0.13, 0.075, 0xff9a3a, 0.16, 0, 1);
  glow.blob(cx, y + 0.09, cz, 0.045, 0.08, 0.045, 0xffd27a, 0.1, 0, 1);
}

/** A flight of stone steps, worn in the middle. */
export function drawRockStair(b: MeshBuilder, s: PStair): void {
  const rise = s.y1 - s.y0, len = s.axis === 'x' ? s.x1 - s.x0 : s.z1 - s.z0, n = Math.max(3, Math.round(rise / 0.2)), t = len / n;
  for (let i = 0; i < n; i++) {
    const a = s.dir > 0 ? t * i : len - t * (i + 1), y = s.y0 + (rise * (i + 1)) / n, c = shade(STONE, 0.9 + (i % 3) * 0.05);
    b.state({ flags: b.flags | F.Plain }, () => {
      if (s.axis === 'x') b.box(s.x0 + a, s.y0 - 0.3, s.z0, s.x0 + a + t, y, s.z1, { top: c, side: shade(c, 0.76) }, 'b');
      else b.box(s.x0, s.y0 - 0.3, s.z0 + a, s.x1, y, s.z0 + a + t, { top: c, side: shade(c, 0.76) }, 'b');
    });
  }
}

/** What is only found down here. True when it drew it. (The builder stands at the thing, turned its way; front +z.) */
export function drawBelowFurn(b: MeshBuilder, glow: MeshBuilder, f: PFurn): boolean {
  const hw = f.w / 2, hd = f.d / 2;
  switch (f.kind) {
    case 'pillar': {
      // drums of stone one on another, a foot under them and a head over them
      const n = Math.max(3, Math.round(f.h / 0.7)), a = 0.22, c = Math.max(0.6, f.h - 0.26);
      b.state({ flags: b.flags | F.Plain }, () => {
        b.box(-hw * 1.35, 0, -hd * 1.35, hw * 1.35, a, hd * 1.35, shade(STONE, 0.82), 'b');
        for (let i = 0; i < n; i++) b.cyl(0, 0, a + ((c - a) * i) / n, a + ((c - a) * (i + 1)) / n - 0.012, hw * 0.95, hw * 0.95, 10, shade(STONE, 0.94 + ((i * 3) % 4) * 0.045));
        b.cyl(0, 0, a, c, hw * 0.9, hw * 0.9, 10, shade(STONE, 0.45));
        b.box(-hw * 1.3, c, -hd * 1.3, hw * 1.3, f.h, hd * 1.3, shade(STONE, 0.88));
      });
      return true;
    }
    case 'chains': {
      // two irons hung from staples, one closed
      for (const sx of [-1, 1]) {
        const x = sx * hw * 0.62;
        b.box(x - 0.05, 1.62, -0.02, x + 0.05, 1.74, 0.05, IRON);
        for (let i = 0; i < 6; i++) b.box(x - (i % 2 ? 0.016 : 0.032), 1.6 - i * 0.085, 0.03 - (i % 2 ? 0.032 : 0.016), x + (i % 2 ? 0.016 : 0.032), 1.66 - i * 0.085, 0.03 + (i % 2 ? 0.032 : 0.016), i % 3 ? IRON : RUST);
        b.tube([x, 1.08, 0.0], [x, 1.08, 0.06], 0.075, 0.075, 7, RUST);
      }
      return true;
    }
    case 'bones':
      for (let i = 0; i < 5; i++) { const a = f.v * 6 + i * 1.3, r = 0.12 + (i % 3) * 0.09; b.beam([Math.cos(a) * r, 0.03 + (i % 2) * 0.03, 0.25 + Math.sin(a) * r * 0.6], [Math.cos(a + 0.9) * (r + 0.24), 0.03, 0.25 + Math.sin(a + 0.9) * r], 0.035, 0.035, i % 2 ? BONE : shade(BONE, 0.86)); }
      b.blob(0.22, 0.1, 0.32, 0.1, 0.1, 0.12, BONE, 0.08, 0, 3);
      b.box(0.17, 0.08, 0.42, 0.2, 0.12, 0.44, 0x2a241e); b.box(0.25, 0.08, 0.42, 0.28, 0.12, 0.44, 0x2a241e);
      return true;
    case 'key_hook':
      b.box(-hw, -0.02, -0.03, hw, 0.12, 0.03, 0x5a4230);
      for (const x of [-0.15, 0, 0.15]) b.box(x - 0.012, -0.06, 0.02, x + 0.012, 0.05, 0.07, IRON);
      return true;
    case 'grate':
      b.box(-hw - 0.1, 0, -hd - 0.1, hw + 0.1, 0.03, hd + 0.1, shade(STONE, 0.7));
      b.box(-hw, 0.031, -hd, hw, 0.034, hd, 0x0c0d0c);
      for (let i = 0; i <= 5; i++) { const u = -hw + (f.w * i) / 5; b.box(u - 0.02, 0.034, -hd, u + 0.02, f.h, hd, IRON); }
      for (const z of [-hd, 0, hd]) b.box(-hw, 0.034, z - 0.025, hw, f.h + 0.006, z + 0.025, IRON);
      return true;
    case 'ladder_up':
      for (const x of [-hw + 0.04, hw - 0.04]) b.box(x - 0.035, 0, -0.04, x + 0.035, f.h, 0.04, 0x6a4c34);
      for (let y = 0.3; y < f.h - 0.1; y += 0.32) b.box(-hw + 0.04, y - 0.025, -0.025, hw - 0.04, y + 0.025, 0.025, 0x7c5a3e);
      // the light that falls down it
      glow.box(-0.34, f.h - 0.02, 0.06, 0.34, f.h, 0.62, 0xaec4d8);
      return true;
    case 'channel': {
      b.box(-hw, 0, -hd, hw, 0.02, hd, { top: shade(DAMP, 0.5), side: DAMP }, 'b');
      for (const sx of [-1, 1]) b.box(sx * hw - 0.03, 0, -hd, sx * hw + 0.03, 0.43, hd, shade(DAMP, 0.7), 'b');
      const n = Math.max(2, Math.round(f.d / 1.6));
      b.state({ flags: b.flags | F.Plain }, () => { for (let i = 0; i < n; i++) b.box(-hw + 0.02, 0.08, -hd + (f.d * i) / n, hw - 0.02, 0.1 + (i % 2) * 0.008, -hd + (f.d * (i + 1)) / n, { top: shade(WATER, 0.9 + ((i * 5) % 4) * 0.09), side: WATER }, 'b'); });
      return true;
    }
    default: return false;
  }
}
