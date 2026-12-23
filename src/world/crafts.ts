// What the smiths and workshops of a place are known for (docs/HERO.md §What each place makes). Every city is known for one
// kind of work and no two of the first dozen for the same; the greatest city makes everything well and shields best of all,
// and in new worlds it is called Balgor. Towns have a lesser name for something; villages make plain honest gear and no more.
// Pure: the seed and the list of places, the same every time it is asked.
import { hash3 } from '../core/math';
import type { Settlement } from './types';

export type Craft = 'shields' | 'blades' | 'plate' | 'mail' | 'helms' | 'hammers' | 'polearms' | 'bows' | 'knives' | 'crossbows' | 'leather' | 'cloaks' | 'jewels';

/** The cities take these in turn, the greatest first (shields); then the rest. */
const CITY_CRAFTS: readonly Craft[] = ['shields', 'blades', 'plate', 'bows', 'mail', 'hammers', 'knives', 'helms', 'polearms', 'crossbows', 'leather', 'jewels', 'cloaks'];
const TOWN_CRAFTS: readonly Craft[] = ['helms', 'leather', 'crossbows', 'cloaks', 'polearms', 'jewels', 'mail', 'blades', 'bows', 'knives', 'shields', 'hammers'];
const VILLAGE_CRAFTS: readonly Craft[] = ['leather', 'bows', 'knives', 'cloaks', 'shields', 'polearms', 'helms'];

export const CRAFT_WORD: Record<Craft, string> = {
  shields: 'shields', blades: 'swords', plate: 'plate armour', mail: 'mail', helms: 'helms', hammers: 'axes, maces and hammers', polearms: 'spears and lances',
  bows: 'bows', knives: 'knives', crossbows: 'crossbows', leather: 'leather', cloaks: 'cloaks and cloth', jewels: 'rings and jewels',
};

/** The name the great shield city takes (`WorldGenOptions.famedCities`). */
export const GREAT_CITY_NAME = 'Balgor';

export interface PlaceCraft {
  craft: Craft;
  tier: 'village' | 'town' | 'city';
  /** How good its common work is, against a piece found in the field (1). */
  make: number;
  /** How good the work it is known for is. */
  best: number;
  /** The greatest city: good across the board, and known for its shields. */
  great: boolean;
}

/** Quality of the work by what the place is: everything else, and the thing it is known for. */
export const MAKE = {
  village: { make: 0.88, best: 0.95 },
  town: { make: 1, best: 1.1 },
  city: { make: 1.05, best: 1.2 },
  great: { make: 1.12, best: 1.26 },
} as const;

/** The greatest city of the land: the most people, the lowest number when they are level. */
export function greatCity(places: readonly Settlement[]): Settlement | null {
  let best: Settlement | null = null;
  for (const s of places) if (s.kind === 'city' && (!best || s.population > best.population)) best = s;
  return best;
}

export function craftsOf(seed: string, places: readonly Settlement[]): Map<number, PlaceCraft> {
  let h0 = 2166136261;
  for (let i = 0; i < seed.length; i++) h0 = Math.imul(h0 ^ seed.charCodeAt(i), 16777619);
  const h = (id: number, k: number): number => hash3(h0 ^ id, k);
  const out = new Map<number, PlaceCraft>();
  const great = greatCity(places);
  const cities = places.filter((s) => s.kind === 'city' && s !== great).sort((a, b) => h(a.id, 3) - h(b.id, 3) || a.id - b.id);
  if (great) out.set(great.id, { craft: 'shields', tier: 'city', ...MAKE.great, great: true });
  cities.forEach((s, i) => out.set(s.id, { craft: CITY_CRAFTS[1 + (i % (CITY_CRAFTS.length - 1))], tier: 'city', ...MAKE.city, great: false }));
  const towns = places.filter((s) => s.kind === 'town').sort((a, b) => h(a.id, 5) - h(b.id, 5) || a.id - b.id);
  towns.forEach((s, i) => out.set(s.id, { craft: TOWN_CRAFTS[i % TOWN_CRAFTS.length], tier: 'town', ...MAKE.town, great: false }));
  for (const s of places) {
    if (s.kind !== 'village' && s.kind !== 'castle') continue;
    out.set(s.id, { craft: VILLAGE_CRAFTS[h(s.id, 7) % VILLAGE_CRAFTS.length], tier: 'village', ...MAKE.village, great: false });
  }
  return out;
}

const cache = new WeakMap<readonly Settlement[], Map<number, PlaceCraft>>();
/** What a place is known for (null: a hamlet, an abbey, the wild). */
export function craftOf(world: { seed: string; settlements: readonly Settlement[] }, sid: number): PlaceCraft | null {
  let m = cache.get(world.settlements);
  if (!m) { m = craftsOf(world.seed, world.settlements); cache.set(world.settlements, m); }
  return m.get(sid) ?? null;
}

/** "Known across the realm for its shields, and good at all else" — one line for a card. */
export function craftLine(c: PlaceCraft): string {
  const w = CRAFT_WORD[c.craft];
  if (c.great) return `Known across the realm for its ${w}, and the best smiths of every other kind`;
  if (c.tier === 'city') return `Known across the realm for its ${w}`;
  if (c.tier === 'town') return `Known hereabouts for its ${w}`;
  return `Plain village work; the best of it is ${w}`;
}
