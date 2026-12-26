// Who has throwing engines (docs/WAR.md §Engines). Few places know how to build one: the greatest city and some of the others keep a yard
// where carpenters and a master engineer make them. They stand within those walls in a siege, and go with those cities' own hosts. Anybody
// else has them by paying for one there, or by taking the city. What a man bought goes with the host he marches in, and guards the place he holds.
import { hash3 } from '../../core/math';
import { greatCity } from '../../world/crafts';
import type { Settlement } from '../../world/types';

import type { Mil } from './store';
import type { Army } from './types';

/** What one costs, and how many one side can field at a storm. */
export const ENGINE_PRICE = 380;
export const MOST_ENGINES = 3;

const cache = new WeakMap<readonly Settlement[], Set<number>>();
/** The cities that build them: the greatest, and about half of the rest. */
export function engineCities(world: { settlements: readonly Settlement[] }): ReadonlySet<number> {
  let out = cache.get(world.settlements);
  if (out) return out;
  out = new Set();
  const great = greatCity(world.settlements);
  if (great) out.add(great.id);
  const rest = world.settlements.filter((s) => s.kind === 'city' && s !== great).sort((a, b) => hash3(a.id, 77) - hash3(b.id, 77) || a.id - b.id);
  for (const s of rest.slice(0, Math.max(1, Math.ceil(rest.length / 2)))) out.add(s.id);
  cache.set(world.settlements, out);
  return out;
}

/** A House's own: bought by its people or taken with a city. */
function ofHouse(M: Mil, house: number): number { return M.data.engines?.[house] ?? 0; }

export function giveEngine(M: Mil, house: number, n = 1): number {
  const e = (M.data.engines ??= {});
  e[house] = Math.min(MOST_ENGINES, (e[house] ?? 0) + n);
  M.touch();
  return e[house];
}
export function enginesOf(M: Mil, house: number): number { return ofHouse(M, house); }

/** Engines a host brings with it, of those who can serve them. */
export function engineTrain(M: Mil, a: Army): number {
  if (a.men.length < 14) return 0;
  const own = engineCities(M.world).has(a.home) ? (a.men.length >= 60 ? 2 : 1) : 0;
  return Math.min(MOST_ENGINES, own + ofHouse(M, a.house));
}

/** Engines that stand within a place's walls. */
export function engineGuard(M: Mil, sid: number): number {
  const own = engineCities(M.world).has(sid) ? (greatCity(M.world.settlements)?.id === sid ? 3 : 2) : 0;
  const holder = M.realm.holderOf(sid), kind = M.settlementById.get(sid)?.kind;
  // (a House's bought engines stand at its castles and cities, not on a village green)
  return Math.min(MOST_ENGINES, own + (holder && (kind === 'castle' || kind === 'city' || kind === 'town') ? Math.min(1, ofHouse(M, holder)) : 0));
}

/** What is kept hot over the gate: oil is dear, and only the richest burn it; the rest have water, or sand that gets into the mail. */
export function boilAt(M: Mil, sid: number): 'oil' | 'water' | 'sand' | 'none' {
  const kind = M.settlementById.get(sid)?.kind;
  if (engineCities(M.world).has(sid)) return 'oil';
  if (kind === 'castle') return hash3(sid, 91) % 3 === 0 ? 'oil' : hash3(sid, 91) % 3 === 1 ? 'sand' : 'water';
  return kind === 'city' || kind === 'town' ? 'water' : 'none';
}
