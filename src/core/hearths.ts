// When a house's fire is seen and when it is not (docs/ART.md §Smoke and lamplight): smoke rises from a roof while something is cooked
// or worked over the fire under it, and a window shows firelight while the people behind it are up. One rule for the smoke the
// renderer draws and for the person who stands at the pot (agents/indoors.ts), so the two always agree.
import type { BuildingKind } from '../content/types';
import { hash01 } from './math';

const span = (h: number, a: number, b: number): boolean => h >= a && h < b;

/** Is something on the fire in this building at this hour (0..24)? A home cooks a little while before each meal, each at its own time. */
export function cooking(kind: BuildingKind, id: number, hour: number): boolean {
  const u = hash01(id, 31), v = hash01(id, 32), w = hash01(id, 33);
  switch (kind) {
    case 'hovel': case 'cottage': case 'longhouse': case 'townhouse': case 'manor_house':
      return (u < 0.55 && span(hour, 5.5 + v, 5.95 + v)) || (v < 0.6 && span(hour, 10.7 + w * 0.9, 11.2 + w * 0.9)) || (w < 0.85 && span(hour, 16.9 + u * 1.3, 17.5 + u * 1.3));
    case 'great_hall': case 'palace': return span(hour, 9.5, 11.8) || span(hour, 15.8, 18);
    case 'tavern': case 'alehouse': return span(hour, 10.6 + u * 0.6, 12.3 + u * 0.4) || span(hour, 16.6 + v, 19 + v * 0.8);
    case 'bakehouse': return span(hour, 4.2 + u, 7.6 + u);
    case 'brewhouse': return span(hour, 8 + u, 11.5 + u);
    case 'smithy': return span(hour, 7 + u * 0.5, 11.8) || span(hour, 13 + v * 0.4, 17.2);
    case 'bloomery': case 'kiln': return span(hour, 6.5, 18);
    case 'charcoal_mound': return true;
    default: return false;
  }
}

/** Houses somebody works in though no household lives there: their fires are kept all the same. */
const WORKED: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['tavern', 'alehouse', 'bakehouse', 'brewhouse', 'smithy', 'bloomery', 'kiln', 'charcoal_mound', 'great_hall', 'palace', 'gatehouse', 'keep_stone']);
export function kept(kind: BuildingKind, occupied: boolean): boolean { return occupied || WORKED.has(kind); }

/** Is anybody up behind these windows (so that fire and candle show through them after dark)? */
export function awake(kind: BuildingKind, id: number, hour: number): boolean {
  const u = hash01(id, 34);
  if (kind === 'tavern' || kind === 'alehouse' || kind === 'great_hall' || kind === 'palace' || kind === 'gatehouse' || kind === 'keep_stone') return hour < 0.3 || hour > 4.8;
  return span(hour, 4.8 + u, 20.9 + u * 1.7);
}
