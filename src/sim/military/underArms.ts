// When the courtesies stop (owner's report, Dec 24 2026; docs/WAR.md §No courtesies in a storm). A man who stands in a battle, or in the host
// before a place, is an enemy to those within and one of many to those without: nobody asks him the levy, his business or his name, no riders
// come to warn him off the lawn, and nobody has anything to sell. Everything that stops the player to talk to him asks here first.
import type { Simulation } from '../sim';

type World = Pick<Simulation, 'state' | 'services'>;
interface Campaign { phase: string; target: number; stormDay?: number }

/** Days a place that has been stormed takes no levy at its gate: there is nobody to take it, or those who hold it now came in with him. */
export const SACKED_DAYS = 3;

const campaign = (sim: World): Campaign | undefined => sim.state.ext['campaign'] as Campaign | undefined;

/** Is the player in a fight, or with a host at the walls of a place? */
export function underArms(sim: World): boolean {
  const c = campaign(sim);
  if (c && c.phase !== 'done') return true;
  return !!sim.services.combat?.isFighting(sim.state.run.playerId);
}

/** Is this place being fought over, or was it stormed in the last days? */
export function warAt(sim: World, settlement: number): boolean {
  if (settlement < 0) return false;
  if (sim.services.military?.alertOf?.(settlement) === 'assault') return true;
  const c = campaign(sim);
  return !!c && c.target === settlement && (c.phase !== 'done' || (c.stormDay !== undefined && sim.state.clock.absDay - c.stormDay < SACKED_DAYS));
}
