// What becomes of a burnt or broken building (docs/WAR.md §Fire and rebuilding). Scorched thatch and a cracked wall the neighbours mend
// themselves; a building burnt out (RAZED) is raised again as any building is: its lord — or the household whose home it was — orders
// the work, pays for the timber, the stone and the hands, and a crew of the place's people comes every working day and brings it up
// from the footings (sim/construction). So a rich town is whole again in days and a poor one keeps its black gaps. Nothing is begun
// while anything there still burns or an enemy lies before the walls.
import type { ConstructionApi } from '../construction/types';
import type { Hap } from './core';

/** Damage from which a building has to be raised again rather than patched. */
export const RAZED = 0.45;
/** Building works a place takes on at once for what it lost. */
const AT_ONCE: Record<string, number> = { city: 4, town: 3, castle: 2 };

const construction = (H: Hap): ConstructionApi | undefined => H.sim.services.construction;

/** Is this one waiting for its builders (so nobody mends it for nothing)? */
export function waitsForBuilders(H: Hap, b: { damage: number }): boolean { return b.damage >= RAZED && !!construction(H); }

/** The day's orders: of the listed buildings, those whose owner can pay are begun. */
export function rebuildDaily(H: Hap, ids: readonly number[]): void {
  const K = construction(H);
  if (!K) return;
  const besieged = new Set((H.sim.services.military as { sieges?(): readonly { settlement: number }[] } | undefined)?.sieges?.().map((s) => s.settlement) ?? []);
  const open = new Map<number, number>();
  for (const id of ids) {
    const b = H.state.buildings.get(id);
    if (!b || b.onFire || b.damage < RAZED || K.siteOf(id) || besieged.has(b.settlement)) continue;
    const s = H.settlementById.get(b.settlement);
    const works = open.get(b.settlement) ?? (H.state.buildingsAt.get(b.settlement) ?? []).filter((q) => { const w = K.siteOf(q.id); return !!w && w.status !== 'done' && w.status !== 'cancelled'; }).length;
    open.set(b.settlement, works);
    if (works >= (AT_ONCE[s?.kind ?? ''] ?? 1)) continue;
    if ((H.state.buildingsAt.get(b.settlement) ?? []).some((q) => q.onFire)) continue;
    // the lord of the place first, then the family that lived there
    const lord = H.state.houses.get((H.sim.services.military as { holderOf?(sid: number): number } | undefined)?.holderOf?.(b.settlement) || b.owner)?.head ?? 0;
    const home = b.household ? H.state.households.get(b.household)?.head ?? 0 : 0;
    for (const who of [lord, home]) {
      if (!who || who === H.playerId) continue; // (the player's own places wait for his word)
      if (K.repair(who, id).ok) { open.set(b.settlement, works + 1); break; }
    }
  }
}
