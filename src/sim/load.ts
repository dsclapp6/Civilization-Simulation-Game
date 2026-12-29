// What a load on his back does to a man (docs/HERO.md §Saddlebags): up to a third of what he can bear he does not feel it; from there it
// takes from his pace and his breath, gently at first; laden to the full he goes at half pace.
import { clamp } from '../core/math';

/** The share of what he can bear from which a load is felt. */
export const LOAD_FELT = 0.35;

/** × his pace on foot. */
export function loadPace(weight: number, capacity: number): number {
  if (capacity <= 0) return 1;
  const load = weight / capacity;
  return load <= LOAD_FELT ? 1 : load <= 0.7 ? 1 - (load - LOAD_FELT) * 0.45 : clamp(0.8425 - (load - 0.7) * 1.1417, 0.5, 1);
}

/** × what a run costs him in breath: half as much again under a full load. */
export function loadBreath(load: number): number { return 1 + clamp((load - LOAD_FELT) / (1 - LOAD_FELT), 0, 1.2) * 0.55; }
