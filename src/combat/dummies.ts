// What stands to be hit (docs/WAR.md §The yard): the pells, the straw man, the quintain and the targets of a training ground. They are
// things in the world (economy/propfeed.ts), so a blow or an arrow finds the one it was meant for: it rocks, a quintain swings round,
// the arrow stays in it, and the hand learns by it, if it was the right weapon for the thing.
import { clamp } from '../core/math';
import type { PropKnock, WorldPropView } from '../core/view';
import type { Shot } from './projectiles';

export type DummyKind = 'pell' | 'scarecrow' | 'archery_target' | 'quintain';
interface Body { r: number; h: number; /** how far it goes over for a good blow (rad) */ give: number; /** what is used on it, in words */ needs: string }
const BODY: Record<DummyKind, Body> = {
  pell: { r: 0.2, h: 1.9, give: 0.1, needs: 'a sword, an axe or a mace' },
  scarecrow: { r: 0.36, h: 1.8, give: 0.24, needs: 'a spear' },
  archery_target: { r: 0.62, h: 1.7, give: 0.1, needs: 'a bow' },
  quintain: { r: 0.5, h: 2.3, give: 1, needs: 'a lance or a spear' },
};
const isDummy = (k: string): k is DummyKind => k in BODY;
export type Hand = 'point' | 'edge' | 'bow';
/** Is this the thing to practise on with that in the hand? */
export function suits(kind: DummyKind, hand: Hand): boolean {
  return kind === 'archery_target' ? hand === 'bow' : kind === 'pell' ? hand === 'edge' : hand === 'point';
}
export function needsOf(kind: DummyKind): string { return BODY[kind].needs; }
/** The middle of a target's face above the ground, and how far before its post (m). */
const FACE_Y = 1.0, FACE_OUT = 0.13;

export class Dummies {
  private readonly knocks: PropKnock[] = [];
  constructor(private readonly props: () => readonly WorldPropView[], private readonly groundY: (x: number, z: number) => number) {}

  /** The nearest one of a kind within `range`, before him if `yaw` is given. */
  near(x: number, z: number, range: number, ok: (k: DummyKind) => boolean, yaw?: number): (WorldPropView & { kind: DummyKind }) | null {
    let best: (WorldPropView & { kind: DummyKind }) | null = null, bd = range;
    for (const p of this.props()) {
      if (!isDummy(p.kind) || !ok(p.kind)) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d >= bd) continue;
      if (yaw !== undefined && d > 0.3 && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < 0.5) continue;
      best = p as WorldPropView & { kind: DummyKind }; bd = d;
    }
    return best;
  }

  /** A blow swung from (x, z): the one it meets, which gives to it. */
  strike(x: number, y: number, z: number, yaw: number, reach: number, arc: number, force: number): DummyKind | null {
    let best: WorldPropView | null = null, bs = Infinity;
    for (const p of this.props()) {
      if (!isDummy(p.kind)) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), r = BODY[p.kind].r;
      if (d - r > reach || Math.abs(this.groundY(p.x, p.z) - y) > 1.4) continue;
      let off = Math.abs(Math.atan2(dx, dz) - yaw) % (Math.PI * 2);
      if (off > Math.PI) off = Math.PI * 2 - off;
      if (off > arc + Math.atan2(r, Math.max(0.3, d)) + 0.12) continue;
      if (d + off * 1.3 < bs) { bs = d + off * 1.3; best = p; }
    }
    if (!best) return null;
    this.knock(best, best.x - x, best.z - z, force);
    return best.kind as DummyKind;
  }

  /** A blow of somebody's at practice, `ahead` metres before him. */
  tap(x: number, z: number, yaw: number, ahead: number, force: number): void {
    const px = x + Math.sin(yaw) * ahead, pz = z + Math.cos(yaw) * ahead, p = this.near(px, pz, 1.1, () => true);
    if (p) this.knock(p, Math.sin(yaw), Math.cos(yaw), force);
  }

  /** Does an arrow's step meet one? It is stopped in it; what it struck, and for a target how far from the middle (m). */
  arrow(s: Shot, x0: number, y0: number, z0: number): { kind: DummyKind; off: number } | null {
    for (const p of this.props()) {
      if (!isDummy(p.kind)) continue;
      const b = BODY[p.kind];
      if (Math.abs(p.x - s.x) > 6 || Math.abs(p.z - s.z) > 6) continue;
      const gy = this.groundY(p.x, p.z);
      const dx = s.x - x0, dz = s.z - z0, l2 = dx * dx + dz * dz;
      let t: number, off = 0;
      if (p.kind === 'archery_target') {
        const nx = Math.sin(p.rot), nz = Math.cos(p.rot), cx = p.x + nx * FACE_OUT, cz = p.z + nz * FACE_OUT;
        const d0 = (x0 - cx) * nx + (z0 - cz) * nz, d1 = (s.x - cx) * nx + (s.z - cz) * nz;
        if (d0 * d1 > 0 || d0 === d1) continue;
        t = d0 / (d0 - d1);
        off = Math.hypot((x0 + dx * t - cx) * nz - (z0 + dz * t - cz) * nx, y0 + (s.y - y0) * t - gy - FACE_Y);
        if (off > b.r) continue;
      } else {
        t = l2 > 1e-9 ? clamp(((p.x - x0) * dx + (p.z - z0) * dz) / l2, 0, 1) : 0;
        if (Math.hypot(x0 + dx * t - p.x, z0 + dz * t - p.z) > b.r) continue;
        const h = y0 + (s.y - y0) * t - gy;
        if (h < 0.1 || h > b.h) continue;
      }
      s.x = x0 + dx * t; s.y = y0 + (s.y - y0) * t; s.z = z0 + dz * t;
      this.knock(p, dx, dz, 0.55);
      return { kind: p.kind, off };
    }
    return null;
  }

  private knock(p: WorldPropView, dx: number, dz: number, force: number): void {
    const l = Math.hypot(dx, dz) || 1;
    if (this.knocks.length < 32) this.knocks.push({ id: p.id, dx: dx / l, dz: dz / l, give: BODY[p.kind as DummyKind].give * clamp(force, 0.2, 1.6), spin: p.kind === 'quintain' });
  }
  drain(): readonly PropKnock[] { return this.knocks.length ? this.knocks.splice(0) : NONE; }
}
const NONE: readonly PropKnock[] = [];
