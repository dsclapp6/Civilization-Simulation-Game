// Whose arms a place shows (docs/OUTFITS.md §Flags and livery): the House that holds its title, else the one it is held from,
// and so up to the crown. The flags over the place, the livery of its men and the banners on its keep all ask here, so when a
// place changes hands they change together.
import type { Heraldry } from '../core/view';
import type { Settlement, WorldModel } from '../world/types';
import type { CareerId } from './careers';
import type { GameState, HouseId, Person } from './state';
import { resolveOwner, titleOfSettlement } from './territory/owners';

/** The arms flown over a settlement (`holder`: the House that occupies it, if another than its lord's). Always something: an abbey flies its patron's, a place nobody holds its kingdom's colour. */
export function armsOfPlace(state: GameState, world: WorldModel, s: Settlement, absDay: number, holder: HouseId = 0): Heraldry {
  // a conqueror's colours go up the day he takes the place, whatever the parchments say
  const taken = holder ? state.houses.get(holder)?.heraldry : undefined;
  if (taken) return taken;
  const title = titleOfSettlement(state, world, s);
  let t = title;
  for (let i = 0; t && i < 6; i++) {
    const arms = state.houses.get(resolveOwner(state, t, absDay).house)?.heraldry;
    if (arms) return arms;
    t = t.liege ? state.titles.get(t.liege) : undefined;
  }
  const crown = state.titleFor('kingdom', s.kingdom);
  const royal = crown ? state.houses.get(resolveOwner(state, crown, absDay).house)?.heraldry : undefined;
  if (royal) return royal;
  const k = world.kingdoms.find((x) => x.id === s.kingdom);
  return { field: k?.color ?? 0x8a1f1f, charge: 0xe8e4d8, pattern: Math.max(0, s.kingdom) % 8 };
}

/** Careers whose men wear the colours of the lord they serve. */
export const LIVERIED: ReadonlySet<CareerId> = new Set<CareerId>(['soldier', 'archer', 'crossbowman', 'man_at_arms', 'sergeant', 'squire']);

/**
 * The arms on a fighting man's coat and shield, or undefined: those of the House he is sworn to, else of the place he serves.
 * The player dresses himself; a stranger from no place (a rebel, a champion of the tale) serves nobody here.
 */
export function liveryOf(state: GameState, p: Person, armsAt: (settlement: number) => Heraldry | undefined): Heraldry | undefined {
  if (!LIVERIED.has(p.career) || p.flags.player || p.flags.outlaw || p.flags.captive) return undefined;
  const own = state.houses.get(p.house)?.heraldry;
  if (own) return own;
  if (p.flags.camp && !p.flags.road && !p.flags.lent && p.career !== 'sergeant') return undefined;
  return armsAt(p.settlement);
}
