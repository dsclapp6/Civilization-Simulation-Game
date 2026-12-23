// Work made to order out of the hero's own stuff (docs/HERO.md §Made to order). A smith (or the armourer of a barracks) makes a piece of
// the hero's kind from what he brings: iron, planks, leather or raw hides, cloth or wool; the smith asks a fee for his arm. It is the
// cheap way to decent gear, and what the hides of beasts and the iron in dead men's bags are good for. Nothing better than rare is made
// so, and that only by a city's smiths and for twice the stuff. Pure over the hero runtime.
import type { PlaceCraft } from '../../world/crafts';
import { allItems, itemDef, itemValue } from './catalog';
import { TOP_LEVEL } from './makers';
import type { GearSlot, HeroClass, ItemDef, ItemInst, Rarity } from './types';

/** What the smith counts in, and what may be laid down for it (the first is taken first). */
export const STUFF: Record<Stuff, { label: string; goods: ReadonlyArray<readonly [good: string, worth: number]> }> = {
  iron: { label: 'iron', goods: [['iron', 1]] },
  wood: { label: 'planks', goods: [['planks', 1], ['timber', 5]] },
  leather: { label: 'leather', goods: [['leather', 1], ['hide', 1]] },
  cloth: { label: 'cloth', goods: [['cloth', 1], ['wool', 0.34], ['linen', 1]] },
};
export type Stuff = 'iron' | 'wood' | 'leather' | 'cloth';
export type Bill = Partial<Record<Stuff, number>>;

const BILL: Partial<Record<GearSlot, (d: ItemDef) => Bill>> = {
  main: (d) => (d.base === 'shortbow' || d.base === 'longbow' ? { wood: 2, cloth: 1 } : d.base === 'crossbow' ? { iron: 1, wood: 2, cloth: 1 }
    : d.base === 'spear' || d.base === 'lance' || d.base === 'bill' ? { iron: 1, wood: 2 } : d.base === 'dagger' ? { iron: 1, leather: 1 } : d.base === 'longsword' ? { iron: 4, leather: 1 } : { iron: 3, leather: 1 }),
  off: (d) => (d.base.startsWith('shield') ? { wood: 3, leather: 1, iron: 1 } : { iron: 1, leather: 1 }),
  head: (d) => (d.base && d.base !== 'cap_helmet' ? { iron: 2, leather: 1 } : { leather: 1, cloth: 1 }),
  body: (d) => (d.base === 'padded_armour' || !d.base ? { cloth: 3, leather: 2 } : { iron: 6, leather: 2 }),
  hands: (d) => (d.cls === 'knight' ? { iron: 1, leather: 1 } : { leather: 1 }),
  feet: (d) => (d.cls === 'knight' ? { iron: 1, leather: 1 } : { leather: 1 }),
  cloak: () => ({ cloth: 2 }),
};
const TIMES: Partial<Record<Rarity, number>> = { common: 1, uncommon: 1.5, rare: 2.5 };

export function billOf(d: ItemDef): Bill | null {
  const b = BILL[d.slot]?.(d), k = TIMES[d.rarity];
  if (!b || !k) return null;
  const out: Bill = {};
  for (const [s, n] of Object.entries(b) as Array<[Stuff, number]>) out[s] = Math.ceil(n * k);
  return out;
}

export interface Pattern { index: number; def: string; level: number; by?: ItemInst['by']; bill: Bill; fee: number }

/** The smith's arm: a good part of what the piece is worth, never the whole of a stall's price. */
export function feeFor(it: ItemInst): number { return Math.max(2, Math.round(itemValue(it) * 0.45)); }

/** What this place's smith can make for the hero this week: one of each kind of piece, the best his place can. */
export function patterns(cls: HeroClass, heroLevel: number, craft: PlaceCraft | null, week: number, salt: number, make: (d: ItemDef) => ItemInst['by'], buyMult: number): Pattern[] {
  const tier = craft?.tier ?? 'village';
  const level = Math.min(TOP_LEVEL[tier], heroLevel + 1);
  const rarities: Rarity[] = tier === 'city' ? ['rare', 'uncommon'] : tier === 'town' ? ['uncommon', 'common'] : ['common'];
  const slots: GearSlot[] = ['main', 'main', 'off', 'head', 'body', 'hands', 'feet', 'cloak'];
  const out: Pattern[] = [], had = new Set<string>();
  slots.forEach((slot, i) => {
    const rarity = rarities[i % rarities.length];
    const c = allItems().filter((d) => d.cls === cls && d.slot === slot && d.rarity === rarity && !had.has(d.family) && !d.id.startsWith('start.') && billOf(d));
    if (!c.length) return;
    const d = c[Math.abs((week * 31 + salt * 17 + i * 7) | 0) % c.length];
    had.add(d.family);
    const by = make(d);
    out.push({ index: i, def: d.id, level, by, bill: billOf(d)!, fee: Math.round(feeFor({ uid: 0, def: d.id, level, by }) * buyMult) });
  });
  return out;
}

/** What is left of a piece taken apart: about a third of what went into it. */
export function scrapOf(defId: string): Array<{ good: string; n: number }> {
  const d = itemDef(defId), b = d ? billOf(d) : null;
  if (!b) return [];
  return (Object.entries(b) as Array<[Stuff, number]>).map(([s, n]) => ({ good: STUFF[s].goods[0][0], n: Math.floor(n * 0.4 + 0.2) })).filter((x) => x.n > 0);
}

/** How much of a stuff the hero has, in the smith's count. */
export function have(count: (good: string) => number, s: Stuff): number { return Math.floor(STUFF[s].goods.reduce((n, [g, w]) => n + count(g) * w, 0) + 1e-6); }

/** Lays down `n` of a stuff: the plain good first, what is dearer after it. */
export function layDown(count: (good: string) => number, take: (good: string, n: number) => void, s: Stuff, n: number): void {
  let left = n;
  for (const [g, w] of STUFF[s].goods) {
    if (left <= 1e-6) return;
    const q = Math.min(count(g), Math.ceil(left / w - 1e-6));
    if (q > 0) { take(g, q); left -= q * w; }
  }
}

export function billText(b: Bill): string { return (Object.entries(b) as Array<[Stuff, number]>).map(([s, n]) => `${n} ${STUFF[s].label}`).join(', '); }
