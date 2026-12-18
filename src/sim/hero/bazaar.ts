// Hero pass, second round (docs/HERO.md §Bazaars): what a place's market sells the hero. Towns and cities hold a bazaar,
// and so do villages with a market. Its stock is new each week and the same for everyone who looks: arms and armour of the
// hero's class near his level (cities have the rarer pieces), and books of arms that teach (a skill point each, dearer
// every time). Bought things are gone from the stall until the week turns.
import { Rng } from '../../core/rng';
import type { Settlement } from '../../world/types';
import { itemDef, itemValue } from './catalog';
import { rollItem, rollLevel } from './loot';
import type { HeroClass, HeroSave, ItemInst, Rarity } from './types';
import { RARITIES } from './types';

export type BazaarTier = 'village' | 'town' | 'city';

/** Rarity weights by bazaar (common, uncommon, rare, legendary, mythic). Mythic relics are never for sale. */
export const BAZAAR_RARITY: Record<BazaarTier, readonly [number, number, number, number, number]> = {
  village: [72, 25, 3, 0, 0],
  town: [50, 36, 13, 1, 0],
  city: [34, 38, 23, 5, 0],
};
/** How many pieces a stall shows. */
export const BAZAAR_SIZE: Record<BazaarTier, number> = { village: 5, town: 9, city: 14 };
/** A merchant's markup over what he would give you for the piece. */
export const MARKUP = 2.2;
/** Books of arms: one a week in a town, two in a city. Each one read costs more. */
export const BOOK_BASE = 60;
export const BOOKS_MAX = 12;

export function bookPrice(read: number): number { return Math.round(BOOK_BASE * Math.pow(1.45, read)); }

export function bazaarTier(s: Settlement, market: boolean): BazaarTier | null {
  if (s.kind === 'city') return 'city';
  if (s.kind === 'town') return 'town';
  if ((s.kind === 'village' || s.kind === 'castle') && market) return 'village';
  return null;
}

export interface Ware { index: number; kind: 'item' | 'book'; def?: string; level?: number; price: number; sold: boolean; name?: string }

const BOOK_NAMES = ['The Book of the Sword', 'Vegetius on War', 'The Master\'s Fencing Book', 'The Art of the Bow', 'The Rule of the Temple', 'A Book of Stratagems', 'The Treatise on Jousting', 'Notes of an Old Captain'];

/** The week's stock of a bazaar (deterministic: the seed, the place, the week, the hero's class and level band). */
export function bazaarStock(seed: string, s: Settlement, tier: BazaarTier, week: number, cls: HeroClass, heroLevel: number, owned: ReadonlySet<string>, buyMult: number, booksRead: number, bought: readonly number[]): Ware[] {
  // the level band moves in steps of 3 so the stall does not change under your feet as you level
  const band = Math.max(1, Math.floor(heroLevel / 3) * 3 + 1);
  const rng = new Rng(`${seed}:bazaar:${s.id}:${week}:${cls}:${band}`);
  const out: Ware[] = [];
  const taken = new Set(owned);
  for (let i = 0; i < BAZAAR_SIZE[tier]; i++) {
    const rarity = rng.weighted<Rarity>(RARITIES, BAZAAR_RARITY[tier]);
    const def = rollItem(rng, cls, rarity, band + 2, taken);
    if (!def) continue;
    if (def.rarity === 'legendary') taken.add(def.id);
    const level = rollLevel(rng, band + (tier === 'city' ? 1 : 0));
    const inst: ItemInst = { uid: 0, def: def.id, level };
    out.push({ index: i, kind: 'item', def: def.id, level, price: Math.max(2, Math.round(itemValue(inst) * MARKUP * buyMult)), sold: bought.includes(i) });
  }
  const books = tier === 'city' ? 2 : tier === 'town' ? 1 : 0;
  for (let b = 0; b < books; b++) {
    const idx = 100 + b;
    out.push({ index: idx, kind: 'book', price: Math.round(bookPrice(booksRead + b) * buyMult), sold: bought.includes(idx) || booksRead + b >= BOOKS_MAX, name: BOOK_NAMES[(s.id * 3 + week + b) % BOOK_NAMES.length] });
  }
  return out;
}

/** Keeps the record of what was bought to the current week. */
export function boughtAt(d: HeroSave, sid: number, week: number): number[] {
  const all = (d.bought ??= {});
  for (const k of Object.keys(all)) if (!k.endsWith(`:${week}`)) delete all[k];
  return (all[`${sid}:${week}`] ??= []);
}

export function wareName(w: Ware): string {
  if (w.kind === 'book') return w.name ?? 'A book of arms';
  return itemDef(w.def ?? '')?.name ?? 'Something';
}
