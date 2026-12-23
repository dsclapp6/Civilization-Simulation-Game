// What drops (docs/HERO.md §Loot). Rarity is rolled first, then a piece the hero's class can wear, then its level near the
// source's. Mythic relics never drop from an ordinary kill or chest: only a mythic cache or a great task gives one, and
// each relic exists once per run.
import type { Rng } from '../../core/rng';
import { allItems, itemDef } from './catalog';
import type { GearSlot, HeroClass, ItemDef, LootSource, Rarity } from './types';
import { MAX_LEVEL, RARITIES } from './types';
export type { Rng };

/** Rarity weights by source (common, uncommon, rare, legendary, mythic). */
export const RARITY_WEIGHTS: Record<LootSource, readonly [number, number, number, number, number]> = {
  kill: [70, 23, 6.4, 0.6, 0],
  elite: [40, 38, 18, 4, 0],
  chest: [30, 38, 24, 8, 0],
  armoury: [25, 40, 27, 8, 0],
  cache: [0, 0, 0, 0, 100],
  quest: [35, 40, 21, 4, 0],
  'great-quest': [0, 15, 45, 37, 3],
  shop: [60, 32, 8, 0, 0],
};

/** Chance that a man killed drops anything at all. */
export const DROP_CHANCE: Record<LootSource, number> = {
  kill: 0.16, elite: 0.7, chest: 1, armoury: 1, cache: 1, quest: 1, 'great-quest': 1, shop: 1,
};

export function rollRarity(rng: Rng, source: LootSource): Rarity {
  return rng.weighted(RARITIES, RARITY_WEIGHTS[source]);
}

/** Item level near the source's (±2, never above 40, never below 1). */
export function rollLevel(rng: Rng, level: number): number {
  return Math.max(1, Math.min(MAX_LEVEL, Math.round(level + rng.range(-2, 2))));
}

/** Slot weights: weapons and body armour come up most. */
const SLOT_WEIGHT: Record<GearSlot, number> = { main: 5, off: 3, head: 3, body: 4, hands: 2, feet: 2, cloak: 2, ring: 1, amulet: 1 };

const poolCache = new Map<string, ItemDef[]>();
function pool(cls: HeroClass, rarity: Rarity): ItemDef[] {
  const k = `${cls}:${rarity}`;
  let p = poolCache.get(k);
  if (!p) {
    p = allItems().filter((d) => (d.cls === cls || d.cls === 'any') && d.rarity === rarity);
    poolCache.set(k, p);
  }
  return p;
}

/**
 * Picks a piece for the class. `owned` holds the mythic and legendary ids already in the world (one each per run);
 * when every relic of the rarity is taken, the roll falls back a rarity. `heroLevel` keeps late legendaries for later.
 */
export function rollItem(rng: Rng, cls: HeroClass, rarity: Rarity, heroLevel: number, owned: ReadonlySet<string>, slot?: GearSlot, fits?: (d: ItemDef) => boolean): ItemDef | null {
  for (let r = RARITIES.indexOf(rarity); r >= 0; r--) {
    const rar = RARITIES[r];
    let cands = pool(cls, rar).filter((d) => (!slot || d.slot === slot) && (d.minLevel ?? 0) <= heroLevel + 3 && (!fits || fits(d)));
    if (rar === 'legendary' || rar === 'mythic') cands = cands.filter((d) => !owned.has(d.id));
    if (!cands.length) continue;
    return rng.weighted(cands, cands.map((d) => SLOT_WEIGHT[d.slot]));
  }
  return null;
}

/** A plain weapon of another calling: a bow for a knight, a sword for an archer, either for a thief (docs/HERO.md §Side arms). */
export function sideArmFor(rng: Rng, cls: HeroClass, heroLevel: number): ItemDef | null {
  const other = cls === 'archer' ? 'knight' : cls === 'knight' ? 'archer' : rng.pick<HeroClass>(['knight', 'archer']);
  const c = pool(other, rng.chance(0.4) ? 'uncommon' : 'common').filter((d) => d.slot === 'main' && d.cls === other && (d.minLevel ?? 0) <= heroLevel + 3);
  return c.length ? rng.pick(c) : null;
}

export interface Drop { def: string; level: number }

/** What a source gives: a list (possibly empty) of item ids and levels. */
export function rollLoot(rng: Rng, source: LootSource, cls: HeroClass, level: number, heroLevel: number, owned: ReadonlySet<string>): Drop[] {
  if (!rng.chance(DROP_CHANCE[source])) return [];
  const n = source === 'armoury' ? rng.int(3, 5) : source === 'chest' ? rng.int(1, 3) : source === 'cache' ? 2 : 1;
  const out: Drop[] = [];
  const taken = new Set(owned);
  for (let i = 0; i < n; i++) {
    // a cache holds one relic and a legendary beside it
    const rarity = source === 'cache' ? (i === 0 ? 'mythic' : 'legendary') : rollRarity(rng, source);
    // an armoury holds arms and armour
    const slot: GearSlot | undefined = source === 'armoury' ? (rng.chance(0.55) ? 'main' : rng.weighted<GearSlot>(['body', 'head', 'off'], [3, 2, 2])) : undefined;
    // now and then a weapon of another calling: plain ones, all he can use
    const other = source !== 'cache' && source !== 'chest' && (!slot || slot === 'main') && rng.chance(0.1);
    const def = other ? sideArmFor(rng, cls, heroLevel) : rollItem(rng, cls, rarity, heroLevel, taken, slot);
    if (!def) continue;
    if (def.rarity === 'legendary' || def.rarity === 'mythic') taken.add(def.id);
    out.push({ def: def.id, level: rollLevel(rng, level) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Second round (docs/HERO.md §Drops): every kind of foe has its own odds, a purse, and beasts give their pelts and meat.
// ---------------------------------------------------------------------------------------------

export type FoeKind = 'outlaw' | 'levy' | 'archer' | 'man_at_arms' | 'knight' | 'captain';

export interface FoeDrop {
  label: string;
  /** Chance of a piece of gear. */
  item: number;
  /** Rarity weights (common … mythic) of the piece. */
  rarity: readonly [number, number, number, number, number];
  /** Purse in pence at level 1 (×(1 + level/8) above). */
  coin: readonly [number, number];
  /** Chance of a purse at all. */
  purse: number;
}

export const FOE_DROPS: Record<FoeKind, FoeDrop> = {
  outlaw: { label: 'Outlaw', item: 0.14, rarity: [70, 23, 6.4, 0.6, 0], coin: [2, 10], purse: 0.6 },
  levy: { label: 'Spearman', item: 0.12, rarity: [74, 21, 4.6, 0.4, 0], coin: [1, 6], purse: 0.45 },
  archer: { label: 'Archer', item: 0.16, rarity: [68, 25, 6.4, 0.6, 0], coin: [1, 8], purse: 0.5 },
  man_at_arms: { label: 'Man-at-arms', item: 0.3, rarity: [52, 33, 13, 2, 0], coin: [5, 18], purse: 0.7 },
  knight: { label: 'Knight', item: 0.55, rarity: [32, 38, 23, 7, 0], coin: [18, 50], purse: 0.9 },
  captain: { label: 'Band captain', item: 0.75, rarity: [40, 38, 18, 4, 0], coin: [12, 36], purse: 1 },
};

export function foeKindOf(career: string, elite: boolean): FoeKind {
  if (elite) return 'captain';
  if (career === 'knight' || career === 'lord' || career === 'noble') return 'knight';
  if (career === 'man_at_arms' || career === 'sergeant' || career === 'squire') return 'man_at_arms';
  if (career === 'archer' || career === 'crossbowman') return 'archer';
  if (career === 'outlaw') return 'outlaw';
  return 'levy';
}

/** What a man killed drops: maybe a piece, maybe a purse. `luck` raises the odds of a piece (the thief's quick hands). */
export function rollFoeDrop(rng: Rng, kind: FoeKind, level: number, cls: HeroClass, heroLevel: number, owned: ReadonlySet<string>, luck = 0): { items: Drop[]; pence: number } {
  const t = FOE_DROPS[kind];
  const items: Drop[] = [];
  if (rng.chance(Math.min(0.95, t.item * (1 + luck)))) {
    const def = rollItem(rng, cls, rng.weighted(RARITIES, t.rarity), heroLevel, owned);
    if (def) items.push({ def: def.id, level: rollLevel(rng, level) });
  }
  const pence = rng.chance(t.purse) ? Math.round(rng.range(t.coin[0], t.coin[1]) * (1 + level / 8)) : 0;
  return { items, pence };
}

/** Beasts: what a carcass gives (goods by key, how many). */
export const BEAST_DROPS: Record<string, { label: string; goods: ReadonlyArray<{ good: string; n: [number, number]; chance: number }> }> = {
  wolf: { label: 'Wolf', goods: [{ good: 'hide', n: [1, 1], chance: 0.85 }, { good: 'meat', n: [1, 2], chance: 0.5 }] },
  boar: { label: 'Boar', goods: [{ good: 'meat', n: [3, 5], chance: 1 }, { good: 'hide', n: [1, 1], chance: 0.7 }, { good: 'tallow', n: [1, 2], chance: 0.6 }] },
  deer: { label: 'Deer', goods: [{ good: 'meat', n: [3, 5], chance: 1 }, { good: 'hide', n: [1, 1], chance: 0.9 }] },
  fox: { label: 'Fox', goods: [{ good: 'hide', n: [1, 1], chance: 0.7 }] },
  hare: { label: 'Hare', goods: [{ good: 'meat', n: [1, 2], chance: 1 }] },
  // owner's pass (Dec 2026): any beast can be killed, and cut up where it lies (sim/wilds): slices of its meat, and what it wears:
  // wool, a hide (leather to a smith: craft.ts), tallow for torches and salves
  sheep: { label: 'Sheep', goods: [{ good: 'meat', n: [4, 7], chance: 1 }, { good: 'wool', n: [2, 4], chance: 1 }, { good: 'hide', n: [1, 1], chance: 0.35 }, { good: 'tallow', n: [1, 2], chance: 0.7 }] },
  goat: { label: 'Goat', goods: [{ good: 'meat', n: [3, 6], chance: 1 }, { good: 'hide', n: [1, 1], chance: 0.7 }] },
  pig: { label: 'Pig', goods: [{ good: 'meat', n: [6, 10], chance: 1 }, { good: 'tallow', n: [2, 4], chance: 1 }] },
  cow: { label: 'Cow', goods: [{ good: 'meat', n: [12, 18], chance: 1 }, { good: 'hide', n: [1, 2], chance: 1 }, { good: 'tallow', n: [2, 4], chance: 1 }] },
  ox: { label: 'Ox', goods: [{ good: 'meat', n: [14, 20], chance: 1 }, { good: 'hide', n: [1, 2], chance: 1 }, { good: 'tallow', n: [2, 4], chance: 1 }] },
  horse: { label: 'Horse', goods: [{ good: 'meat', n: [8, 14], chance: 1 }, { good: 'hide', n: [1, 1], chance: 1 }] },
  chicken: { label: 'Hen', goods: [{ good: 'meat', n: [1, 2], chance: 1 }] },
  goose: { label: 'Goose', goods: [{ good: 'meat', n: [2, 3], chance: 1 }, { good: 'tallow', n: [1, 1], chance: 0.6 }] },
  dog: { label: 'Dog', goods: [{ good: 'hide', n: [1, 1], chance: 0.4 }] },
};

/** True for relics that exist once per run. */
export function isUnique(defId: string): boolean {
  const r = itemDef(defId)?.rarity;
  return r === 'legendary' || r === 'mythic';
}
