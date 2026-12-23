// Where there is a fire to be had (docs/HERO.md §Fire and light): the player's own campfires and other people's, the torches of a place
// after dark, a house that is burning. An archer dips his arrows in it, a man lights his torch at it.
import { isDark } from './calendar';
import type { Simulation } from './sim';

export interface FlameSpot { x: number; z: number; what: 'fire' | 'torch' | 'house' }

/** The nearest fire within `range` of a point, or null. */
export function fireNear(sim: Simulation, x: number, z: number, range: number): FlameSpot | null {
  let best: FlameSpot | null = null, bd = range;
  const take = (fx: number, fz: number, what: FlameSpot['what'], room = 0): void => { const d = Math.max(0, Math.hypot(fx - x, fz - z) - room); if (d < bd) { bd = d; best = { x: fx, z: fz, what }; } };
  const w = sim.services.wilds;
  for (const f of w?.fires?.() ?? []) take(f.x, f.z, 'fire');
  for (const c of w?.camps?.() ?? []) take(c.x, c.z, 'fire');
  const s = sim.world.nearestSettlement(x, z);
  if (s && Math.hypot(s.x - x, s.z - z) < s.radius + range + 40) {
    if (isDark(sim.absDay)) for (const t of sim.view.torchesOf(s.id)) take(t.x, t.z, 'torch');
    for (const b of sim.state.buildingsAt.get(s.id) ?? []) if (b.onFire) take(b.x, b.z, 'house', 5);
  }
  return best;
}
