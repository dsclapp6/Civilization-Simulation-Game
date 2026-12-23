// What a place's smiths make for the hero (docs/HERO.md §What each place makes): which pieces belong to which craft, what a
// maker's mark adds, how high a village, a town or a city can work, and what a named city's work is called ("a steel heater
// shield of Balgor").
import type { Craft, PlaceCraft } from '../../world/crafts';
import type { GearSlot, ItemDef, ItemInst, Stats } from './types';

const BLADES = new Set(['Arming Sword', 'Broadsword', 'Falchion', 'Longsword', 'Bastard Sword', 'Greatsword', 'Estoc', 'Short Sword', 'Messer']);
const HAMMERS = new Set(['Mace', 'Flanged Mace', 'Morning Star', 'War Hammer', 'Bec de Corbin', 'Battle Axe', 'Bearded Axe', 'Hand Axe']);
const POLEARMS = new Set(['Lance', 'Boar Spear', 'Glaive', 'Poleaxe']);
const KNIVES = new Set(['Throwing Knives', 'Parrying Dagger', 'Main Gauche']);

/** The craft a piece belongs to. */
export function craftOfItem(d: ItemDef): Craft {
  if (d.slot === 'ring' || d.slot === 'amulet') return 'jewels';
  if (d.slot === 'cloak') return 'cloaks';
  if (BLADES.has(d.family)) return 'blades';
  if (HAMMERS.has(d.family)) return 'hammers';
  if (POLEARMS.has(d.family)) return 'polearms';
  if (d.base === 'dagger' || KNIVES.has(d.family)) return 'knives';
  if (d.base === 'crossbow') return 'crossbows';
  if (d.base === 'shortbow' || d.base === 'longbow' || (d.cls === 'archer' && d.slot === 'off')) return 'bows';
  if (d.slot === 'off') return 'shields';
  if (d.base === 'mail_hauberk' || /mail/i.test(d.family)) return 'mail';
  if (d.slot === 'head') return d.base && d.base !== 'cap_helmet' ? 'helms' : d.cls === 'knight' ? 'helms' : 'leather';
  if (d.cls === 'knight' && (d.base === 'coat_of_plates' || d.base === 'plate_harness' || ((d.slot === 'hands' || d.slot === 'feet') && !/riding/i.test(d.family)))) return 'plate';
  if (d.base === 'coat_of_plates') return 'plate';
  return 'leather';
}

/** What the mark of a town or a city known for the craft adds (at level 1; it grows with the piece). */
export const MARK: Record<Craft, Stats> = {
  shields: { block: 5, armour: 1 }, blades: { crit: 3 }, plate: { hp: 3 }, mail: { stamina: 4 }, helms: { hp: 2 }, hammers: { dread: 3 }, polearms: { critDmg: 6 },
  bows: { accuracy: 4 }, knives: { backstab: 8 }, crossbows: { critDmg: 6 }, leather: { dodge: 1.5 }, cloaks: { hp: 2, regen: 1 }, jewels: { haggle: 2 },
};

/** The highest level of work a place can do: past it its smiths shake their heads. */
export const TOP_LEVEL: Record<PlaceCraft['tier'], number> = { village: 10, town: 24, city: 40 };
/** A city's famous shields stand more hacking before they split. */
export const FAMED_SHIELD = 1.4;
/** × what a shield stands before it splits, by who made it: the famous city's most, a town known for them a little more than others. */
export function shieldStands(by: ItemInst['by']): number { return !by?.f ? 1 : by.q >= 1.2 ? FAMED_SHIELD : 1.15; }
/** What the famous work costs over the rest, and what bettering it at its own city saves. */
export const FAMED_PRICE = 1.35;
export const FAMED_REFORGE = 0.75;

/** The maker a piece from this place carries. */
export function makerOf(place: string, c: PlaceCraft, d: ItemDef): NonNullable<ItemInst['by']> {
  const famed = craftOfItem(d) === c.craft;
  return { at: place, q: famed ? c.best : c.make, ...(famed && c.tier !== 'village' ? { f: 1 as const } : {}) };
}

/** "Steel Heater Shield of Balgor", "Balgor Heater Shield of the Marches"; plain work goes by its own name. */
export function madeName(name: string, by: ItemInst['by']): string {
  if (!by?.f) return name;
  return / of /.test(name) ? `${by.at} ${name}` : `${name} of ${by.at}`;
}

/** One line on who made it. */
export function madeLine(by: ItemInst['by']): string | null {
  if (!by) return null;
  if (by.f) return by.q >= 1.2 ? `The famous work of ${by.at}` : `Good work of ${by.at}, known for it`;
  return by.q < 0.95 ? `Plain village work, of ${by.at}` : by.q > 1.08 ? `Fine city work, of ${by.at}` : `Made at ${by.at}`;
}

/** Slots a craft fills, for telling whether a class has any use of it. */
export function craftSlots(c: Craft): GearSlot[] {
  if (c === 'shields') return ['off'];
  if (c === 'helms') return ['head'];
  if (c === 'plate' || c === 'mail' || c === 'leather') return ['body', 'hands', 'feet', 'head'];
  if (c === 'cloaks') return ['cloak'];
  if (c === 'jewels') return ['ring', 'amulet'];
  return ['main', 'off'];
}
