// A stall on every village green (owner's pass, Dec 2026; docs/ROADS.md §Stalls): bread, meat and ale, plain clothes, bandages, torches
// — what a village can spare, sold over a board. Towns and cities have their markets from the beginning (world/layout/town.ts); a
// village is given its stall the first time the player comes that way, as a building like any other, and keeps it.
import { BUILDINGS } from '../../content/types';
import { Ground } from '../../world/types';
import type { Settlement } from '../../world/types';
import type { Simulation } from '../sim';
import { NONE, type BuildingState } from '../state';

const VILLAGE: ReadonlySet<string> = new Set(['village', 'hamlet', 'castle']);
/** He is this near to the middle of a village when its stall is seen to (m). */
const NEAR = 420;

/** Clear, level, dry ground for a stall near the middle of a village, its board towards the middle; null when there is none. */
export function stallSpot(sim: Simulation, s: Settlement): { x: number; z: number; rot: number } | null {
  const w = sim.world, list = sim.state.buildingsAt.get(s.id) ?? [];
  const well = list.find((b) => b.kind === 'well');
  const cx = well ? (well.x + s.x) / 2 : s.x, cz = well ? (well.z + s.z) / 2 : s.z;
  const boxes = list.map((b) => ({ x: b.x, z: b.z, r: Math.hypot(BUILDINGS[b.kind].w, BUILDINGS[b.kind].d) / 2 }));
  for (let r = 6; r <= 46; r += 2.5) {
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + s.id * 1.7 + r;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (boxes.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 2.9)) continue;
      const y = w.heightAt(x, z);
      let ok = true;
      for (const [ox, oz] of [[0, 0], [2.1, 0], [-2.1, 0], [0, 2.1], [0, -2.1], [1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]]) {
        const g = w.groundAt(x + ox, z + oz);
        if (g === Ground.Road || g === Ground.Path || g === Ground.Field || g === Ground.Marsh || g === Ground.Cobbles || w.waterSurfaceAt(x + ox, z + oz) !== null || Math.abs(w.heightAt(x + ox, z + oz) - y) > 0.45 || w.walkCostAt(x + ox, z + oz) > 12) { ok = false; break; }
      }
      if (ok) return { x, z, rot: Math.atan2(cx - x, cz - z) };
    }
  }
  return null;
}

export class Stalls {
  private wait = 0;
  constructor(private readonly sim: Simulation, private readonly at: () => { x: number; z: number } | null, private readonly data: () => { stalls?: Record<number, number> }, private readonly touched: () => void) {}

  step(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 2;
    const b = this.at();
    if (!b) return;
    const s = this.sim.world.nearestSettlement(b.x, b.z);
    if (s && Math.hypot(s.x - b.x, s.z - b.z) < NEAR) this.ensure(s);
  }

  /** The stall of a village (its building), set up if it has none yet; 0 where there is none to be had. */
  ensure(s: Settlement): number {
    const st = this.sim.state, d = this.data();
    const have = st.buildingsAt.get(s.id)?.find((b) => b.kind === 'market_stall' || b.kind === 'market_hall');
    if (have) return have.id;
    if (!VILLAGE.has(s.kind) || s.population < 12 || d.stalls?.[s.id] !== undefined) return 0;
    const p = stallSpot(this.sim, s);
    const id = p ? st.nextBuildingId++ : 0;
    (d.stalls ??= {})[s.id] = id;
    if (p) {
      const b = {
        id, plot: -1, kind: 'market_stall', level: 1, settlement: s.id, construction: 1, damage: 0, onFire: false, owner: NONE, household: NONE,
        occupied: false, x: p.x, z: p.z, rot: p.rot, culture: s.culture, seed: id,
      } as unknown as BuildingState;
      st.buildings.set(id, b);
      (st.buildingsAt.get(s.id) ?? st.buildingsAt.set(s.id, []).get(s.id)!).push(b);
      st.touchBuilding(b);
    }
    this.touched();
    return id;
  }
}
