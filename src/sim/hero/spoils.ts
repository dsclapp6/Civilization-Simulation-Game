// What is on a man who was struck down (docs/HERO.md §Searching the fallen). Nothing jumps out of him any more: he is searched where he
// lies, and what he has about him depends on what he was. A purse, now and then a piece of his gear, and the small things people carry:
// bread, a bandage, arrows, a strip of leather or a bar of iron that a smith can use (craft.ts). Pure.
import { itemKey } from '../economy/types';
import { rollFoeDrop, type Drop, type FoeKind } from './loot';
import type { HeroClass } from './types';
import type { Rng } from '../../core/rng';

export type BodyKind = FoeKind | 'folk' | 'merchant' | 'noble';

export interface Spoils { items: Drop[]; pence: number; goods: Array<{ key: string; n: number }> }

type Carried = ReadonlyArray<readonly [good: string, chance: number, from: number, to: number]>;
const CARRIED: Record<BodyKind, Carried> = {
  outlaw: [['bread', 0.45, 1, 2], ['salt_meat', 0.2, 1, 2], ['bandage', 0.22, 1, 1], ['torch', 0.25, 1, 2], ['lockpick', 0.14, 1, 1], ['leather', 0.12, 1, 1], ['iron', 0.12, 1, 1], ['ale', 0.15, 1, 1]],
  levy: [['bread', 0.5, 1, 2], ['cheese', 0.25, 1, 1], ['bandage', 0.18, 1, 1], ['cloth', 0.1, 1, 1], ['iron', 0.1, 1, 1], ['torch', 0.12, 1, 1]],
  archer: [['arrow', 0.9, 4, 12], ['bread', 0.4, 1, 2], ['bandage', 0.2, 1, 1], ['leather', 0.18, 1, 1], ['yarn', 0.2, 1, 2]],
  man_at_arms: [['bread', 0.4, 1, 2], ['salt_meat', 0.25, 1, 2], ['bandage', 0.35, 1, 2], ['iron', 0.35, 1, 2], ['leather', 0.25, 1, 1]],
  knight: [['bandage', 0.5, 1, 2], ['salve', 0.35, 1, 1], ['iron', 0.5, 1, 3], ['leather', 0.3, 1, 1], ['cloth', 0.3, 1, 1]],
  captain: [['bandage', 0.6, 1, 3], ['salve', 0.4, 1, 1], ['iron', 0.5, 1, 3], ['leather', 0.4, 1, 2], ['salt_meat', 0.4, 1, 3]],
  folk: [['bread', 0.45, 1, 1], ['cheese', 0.2, 1, 1], ['yarn', 0.12, 1, 1], ['needle', 0.08, 1, 1], ['torch', 0.08, 1, 1]],
  merchant: [['bread', 0.4, 1, 2], ['cloth', 0.4, 1, 2], ['salve', 0.25, 1, 1], ['honey', 0.2, 1, 2]],
  noble: [['cloth', 0.5, 1, 2], ['salve', 0.3, 1, 1], ['honey', 0.2, 1, 1]],
};
/** What those who are no fighters have in their purse (pence, at level 1), and how often there is one. */
const PURSE: Record<'folk' | 'merchant' | 'noble', readonly [number, number, number]> = { folk: [0, 4, 0.5], merchant: [20, 60, 1], noble: [40, 140, 1] };

const PEACEFUL = new Set<BodyKind>(['folk', 'merchant', 'noble']);
const FIGHTERS = new Set(['outlaw', 'soldier', 'archer', 'crossbowman', 'man_at_arms', 'sergeant', 'squire', 'knight', 'guard', 'mercenary', 'levy']);

/** What a man was, for this. `foe`: what the fight took him for (loot.ts foeKindOf). */
export function bodyKind(career: string, rankTier: number, foe: FoeKind): BodyKind {
  if (foe !== 'levy' || FIGHTERS.has(career)) return foe === 'knight' && (career === 'noble' || career === 'lord') && !FIGHTERS.has(career) ? 'noble' : foe;
  return career === 'merchant' ? 'merchant' : rankTier >= 5 ? 'noble' : 'folk';
}

export function rollSpoils(rng: Rng, kind: BodyKind, level: number, cls: HeroClass, heroLevel: number, owned: ReadonlySet<string>, luck = 0): Spoils {
  const goods: Spoils['goods'] = [];
  const base = PEACEFUL.has(kind) ? null : rollFoeDrop(rng, kind as FoeKind, level, cls, heroLevel, owned, luck);
  let pence = base?.pence ?? 0;
  if (!base) { const [a, b, p] = PURSE[kind as 'folk']; if (rng.chance(p)) pence = Math.round(rng.range(a, b) * (1 + level / 12)); }
  for (const [good, p, a, b] of CARRIED[kind]) if (rng.chance(Math.min(0.95, p * (1 + luck * 0.5)))) goods.push({ key: itemKey(good), n: rng.int(a, b) });
  return { items: base?.items ?? [], pence, goods };
}
