// The item catalogue (docs/HERO.md §Items): hundreds of weapons and pieces of armour for each class, built from families
// (a longsword, a war bow, a stiletto…), materials (rusted iron to gilded steel, willow to heartwood yew), the marks of
// uncommon and rare make, named legendaries and a handful of mythic relics of the Matter of Britain and its neighbours.
// Pure data, built once, the same in every run.
import type { GearSlot, HeroClass, ItemDef, ItemInst, Rarity, Stats, StatKey } from './types';
import { MAX_LEVEL } from './types';
import { FAMED_PRICE, MARK, craftOfItem, madeName } from './makers';

// ---------------------------------------------------------------------------------------------
// Families
// ---------------------------------------------------------------------------------------------

interface Family {
  name: string;
  slot: GearSlot;
  cls: HeroClass | 'any';
  base: string;
  /** Stats at level 1, common, before the material. */
  stats: Stats;
  /** Which material ladder names it. */
  ladder: 'steel' | 'wood' | 'leather' | 'cloth' | 'jewel' | 'plate';
}

const F = (name: string, slot: GearSlot, cls: HeroClass | 'any', base: string, ladder: Family['ladder'], stats: Stats): Family => ({ name, slot, cls, base, ladder, stats });

const FAMILIES: Family[] = [
  // ---- knight: weapons ----
  F('Arming Sword', 'main', 'knight', 'sword', 'steel', { attack: 10, crit: 4 }),
  F('Broadsword', 'main', 'knight', 'sword', 'steel', { attack: 12, crit: 3 }),
  F('Falchion', 'main', 'knight', 'sword', 'steel', { attack: 13, critDmg: 10 }),
  F('Longsword', 'main', 'knight', 'longsword', 'steel', { attack: 15, crit: 4 }),
  F('Bastard Sword', 'main', 'knight', 'longsword', 'steel', { attack: 16, block: 4 }),
  F('Greatsword', 'main', 'knight', 'longsword', 'steel', { attack: 19, critDmg: 12 }),
  F('Estoc', 'main', 'knight', 'longsword', 'steel', { attack: 14, crit: 7 }),
  F('Mace', 'main', 'knight', 'mace', 'steel', { attack: 14, dread: 3 }),
  F('Flanged Mace', 'main', 'knight', 'mace', 'steel', { attack: 16, dread: 4 }),
  F('Morning Star', 'main', 'knight', 'mace', 'steel', { attack: 17, critDmg: 8 }),
  F('War Hammer', 'main', 'knight', 'hammer', 'steel', { attack: 17, dread: 5 }),
  F('Bec de Corbin', 'main', 'knight', 'hammer', 'steel', { attack: 18, crit: 3 }),
  F('Battle Axe', 'main', 'knight', 'war_axe', 'steel', { attack: 17, critDmg: 10 }),
  F('Bearded Axe', 'main', 'knight', 'war_axe', 'steel', { attack: 16, crit: 4 }),
  F('Lance', 'main', 'knight', 'lance', 'wood', { attack: 20, dread: 4 }),
  F('Boar Spear', 'main', 'knight', 'spear', 'steel', { attack: 13, block: 3 }),
  F('Glaive', 'main', 'knight', 'bill', 'steel', { attack: 17, crit: 3 }),
  F('Poleaxe', 'main', 'knight', 'bill', 'steel', { attack: 19, dread: 3 }),
  // ---- knight: armour ----
  F('Nasal Helm', 'head', 'knight', 'cap_helmet', 'plate', { armour: 6 }),
  F('Kettle Hat', 'head', 'knight', 'kettle_hat', 'plate', { armour: 7 }),
  F('Bascinet', 'head', 'knight', 'bascinet', 'plate', { armour: 9 }),
  F('Sallet', 'head', 'knight', 'bascinet', 'plate', { armour: 9, crit: 1 }),
  F('Barbute', 'head', 'knight', 'bascinet', 'plate', { armour: 8, stamina: 2 }),
  F('Great Helm', 'head', 'knight', 'great_helm', 'plate', { armour: 12 }),
  F('Armet', 'head', 'knight', 'great_helm', 'plate', { armour: 11, hp: 2 }),
  F('Frog-mouth Helm', 'head', 'knight', 'great_helm', 'plate', { armour: 13 }),
  F('Gambeson', 'body', 'knight', 'padded_armour', 'cloth', { armour: 12, stamina: 3 }),
  F('Byrnie', 'body', 'knight', 'mail_hauberk', 'plate', { armour: 18 }),
  F('Hauberk', 'body', 'knight', 'mail_hauberk', 'plate', { armour: 21 }),
  F('Brigandine', 'body', 'knight', 'coat_of_plates', 'plate', { armour: 23, stamina: 2 }),
  F('Coat of Plates', 'body', 'knight', 'coat_of_plates', 'plate', { armour: 26 }),
  F('Cuirass', 'body', 'knight', 'plate_harness', 'plate', { armour: 28 }),
  F('Plate Harness', 'body', 'knight', 'plate_harness', 'plate', { armour: 32 }),
  F('Gothic Plate', 'body', 'knight', 'plate_harness', 'plate', { armour: 34, hp: 2 }),
  F('Mail Mittens', 'hands', 'knight', '', 'plate', { armour: 4 }),
  F('Gauntlets', 'hands', 'knight', '', 'plate', { armour: 6 }),
  F('Hourglass Gauntlets', 'hands', 'knight', '', 'plate', { armour: 6, crit: 1 }),
  F('Riding Gloves', 'hands', 'knight', '', 'leather', { armour: 3, block: 2 }),
  F('Mail Chausses', 'feet', 'knight', '', 'plate', { armour: 5 }),
  F('Greaves', 'feet', 'knight', '', 'plate', { armour: 6 }),
  F('Sabatons', 'feet', 'knight', '', 'plate', { armour: 7 }),
  F('Riding Boots', 'feet', 'knight', '', 'leather', { armour: 3, speed: 2 }),
  F('Round Shield', 'off', 'knight', 'shield', 'wood', { armour: 4, block: 8 }),
  F('Heater Shield', 'off', 'knight', 'shield_heater', 'wood', { armour: 5, block: 10 }),
  F('Kite Shield', 'off', 'knight', 'shield_kite', 'wood', { armour: 6, block: 11 }),
  F('Targe', 'off', 'knight', 'shield', 'leather', { armour: 3, block: 9, dodge: 1 }),
  F('Pavise', 'off', 'knight', 'shield_kite', 'wood', { armour: 8, block: 12 }),
  F('Surcoat', 'cloak', 'knight', '', 'cloth', { hp: 3 }),
  F('Tabard', 'cloak', 'knight', '', 'cloth', { hp: 2, holy: 2 }),
  F('Mantle', 'cloak', 'knight', '', 'cloth', { hp: 3, regen: 1 }),
  F('Riding Cloak', 'cloak', 'knight', '', 'cloth', { hp: 2, speed: 1 }),
  // ---- archer: weapons ----
  F('Hunting Bow', 'main', 'archer', 'shortbow', 'wood', { attack: 9, accuracy: 4 }),
  F('Short Bow', 'main', 'archer', 'shortbow', 'wood', { attack: 10, speed: 1 }),
  F('Recurve Bow', 'main', 'archer', 'shortbow', 'wood', { attack: 12, crit: 3 }),
  F('Horn Bow', 'main', 'archer', 'shortbow', 'wood', { attack: 13, critDmg: 8 }),
  F('Flatbow', 'main', 'archer', 'shortbow', 'wood', { attack: 11, accuracy: 6 }),
  F('Longbow', 'main', 'archer', 'longbow', 'wood', { attack: 15, accuracy: 3 }),
  F('War Bow', 'main', 'archer', 'longbow', 'wood', { attack: 18, critDmg: 6 }),
  F('Yew Longbow', 'main', 'archer', 'longbow', 'wood', { attack: 17, accuracy: 5 }),
  F('Elm Bow', 'main', 'archer', 'longbow', 'wood', { attack: 14, crit: 4 }),
  F('Crossbow', 'main', 'archer', 'crossbow', 'steel', { attack: 17, crit: 3 }),
  F('Arbalest', 'main', 'archer', 'crossbow', 'steel', { attack: 21, critDmg: 10 }),
  F('Latchbow', 'main', 'archer', 'crossbow', 'steel', { attack: 14, accuracy: 6 }),
  // ---- archer: armour ----
  F('Archer\'s Hood', 'head', 'archer', '', 'cloth', { armour: 2, accuracy: 2 }),
  F('Mail Coif', 'head', 'archer', 'cap_helmet', 'plate', { armour: 5 }),
  F('Archer\'s Kettle', 'head', 'archer', 'kettle_hat', 'plate', { armour: 6 }),
  F('Forester\'s Cap', 'head', 'archer', '', 'leather', { armour: 3, stealth: 2 }),
  F('Jack', 'body', 'archer', 'padded_armour', 'cloth', { armour: 11, stamina: 3 }),
  F('Leather Jerkin', 'body', 'archer', 'padded_armour', 'leather', { armour: 10, dodge: 2 }),
  F('Mail Shirt', 'body', 'archer', 'mail_hauberk', 'plate', { armour: 15 }),
  F('Archer\'s Brigandine', 'body', 'archer', 'coat_of_plates', 'plate', { armour: 17, accuracy: 1 }),
  F('Bracer', 'hands', 'archer', '', 'leather', { armour: 2, accuracy: 3 }),
  F('Shooting Glove', 'hands', 'archer', '', 'leather', { armour: 2, crit: 2 }),
  F('Archer\'s Gauntlets', 'hands', 'archer', '', 'plate', { armour: 4, accuracy: 1 }),
  F('Forest Boots', 'feet', 'archer', '', 'leather', { armour: 3, speed: 3 }),
  F('Turnshoes', 'feet', 'archer', '', 'cloth', { armour: 1, stealth: 3, speed: 2 }),
  F('Riding Boots', 'feet', 'archer', '', 'leather', { armour: 3, dodge: 1 }),
  F('Quiver', 'off', 'archer', '', 'leather', { multishot: 0, crit: 2 }),
  F('Arrow Bag', 'off', 'archer', '', 'cloth', { accuracy: 2, stamina: 2 }),
  F('Bodkin Quiver', 'off', 'archer', '', 'leather', { critDmg: 8 }),
  F('Broadhead Quiver', 'off', 'archer', '', 'leather', { attack: 3 }),
  F('Hooded Cloak', 'cloak', 'archer', '', 'cloth', { stealth: 3, hp: 1 }),
  F('Ranger\'s Cloak', 'cloak', 'archer', '', 'cloth', { dodge: 2, hp: 1 }),
  F('Forester\'s Mantle', 'cloak', 'archer', '', 'cloth', { accuracy: 2, hp: 2 }),
  // ---- thief: weapons ----
  F('Dagger', 'main', 'thief', 'dagger', 'steel', { attack: 8, crit: 6, backstab: 10 }),
  F('Stiletto', 'main', 'thief', 'dagger', 'steel', { attack: 7, crit: 9, backstab: 15 }),
  F('Rondel', 'main', 'thief', 'dagger', 'steel', { attack: 9, crit: 6, backstab: 12 }),
  F('Baselard', 'main', 'thief', 'dagger', 'steel', { attack: 10, crit: 5, backstab: 10 }),
  F('Misericorde', 'main', 'thief', 'dagger', 'steel', { attack: 8, crit: 7, backstab: 20 }),
  F('Bollock Dagger', 'main', 'thief', 'dagger', 'steel', { attack: 9, crit: 6, backstab: 12 }),
  F('Seax', 'main', 'thief', 'dagger', 'steel', { attack: 11, critDmg: 10, backstab: 8 }),
  F('Dirk', 'main', 'thief', 'dagger', 'steel', { attack: 10, crit: 7, backstab: 10 }),
  F('Cinquedea', 'main', 'thief', 'dagger', 'steel', { attack: 11, crit: 5, backstab: 12 }),
  F('Short Sword', 'main', 'thief', 'sword', 'steel', { attack: 12, crit: 4, backstab: 6 }),
  F('Messer', 'main', 'thief', 'sword', 'steel', { attack: 13, critDmg: 8, backstab: 6 }),
  F('Hand Axe', 'main', 'thief', 'axe', 'steel', { attack: 12, crit: 4, backstab: 8 }),
  // ---- thief: armour ----
  F('Cowl', 'head', 'thief', '', 'cloth', { armour: 1, stealth: 4 }),
  F('Thief\'s Hood', 'head', 'thief', '', 'cloth', { armour: 2, stealth: 3, dodge: 1 }),
  F('Half Mask', 'head', 'thief', '', 'leather', { armour: 2, crit: 2, stealth: 2 }),
  F('Leather Coif', 'head', 'thief', 'cap_helmet', 'leather', { armour: 4 }),
  F('Dark Doublet', 'body', 'thief', 'padded_armour', 'cloth', { armour: 8, stealth: 4 }),
  F('Leather Jerkin', 'body', 'thief', 'padded_armour', 'leather', { armour: 10, dodge: 3 }),
  F('Studded Jack', 'body', 'thief', 'padded_armour', 'leather', { armour: 12, dodge: 2 }),
  F('Shadow Jack', 'body', 'thief', 'padded_armour', 'cloth', { armour: 9, stealth: 5, dodge: 2 }),
  F('Fingerless Gloves', 'hands', 'thief', '', 'leather', { armour: 1, crit: 3 }),
  F('Soft Gloves', 'hands', 'thief', '', 'cloth', { armour: 1, stealth: 3 }),
  F('Cutpurse\'s Gloves', 'hands', 'thief', '', 'leather', { armour: 2, haggle: 2, crit: 1 }),
  F('Soft Boots', 'feet', 'thief', '', 'leather', { armour: 2, stealth: 4, speed: 2 }),
  F('Turnshoes', 'feet', 'thief', '', 'cloth', { armour: 1, stealth: 5 }),
  F('Rooftop Boots', 'feet', 'thief', '', 'leather', { armour: 2, dodge: 3, speed: 3 }),
  F('Parrying Dagger', 'off', 'thief', '', 'steel', { block: 6, crit: 2 }),
  F('Main Gauche', 'off', 'thief', '', 'steel', { block: 7, dodge: 2 }),
  F('Buckler', 'off', 'thief', '', 'steel', { armour: 3, block: 8 }),
  F('Throwing Knives', 'off', 'thief', '', 'steel', { attack: 3, crit: 3 }),
  F('Black Cloak', 'cloak', 'thief', '', 'cloth', { stealth: 5 }),
  F('Cutpurse\'s Cloak', 'cloak', 'thief', '', 'cloth', { stealth: 3, haggle: 3 }),
  F('Night Mantle', 'cloak', 'thief', '', 'cloth', { stealth: 4, dodge: 2 }),
  // ---- anyone: trinkets ----
  F('Ring', 'ring', 'any', '', 'jewel', { hp: 2 }),
  F('Signet', 'ring', 'any', '', 'jewel', { haggle: 2, hp: 1 }),
  F('Band', 'ring', 'any', '', 'jewel', { stamina: 3 }),
  F('Seal Ring', 'ring', 'any', '', 'jewel', { crit: 2 }),
  F('Amulet', 'amulet', 'any', '', 'jewel', { hp: 3 }),
  F('Pendant', 'amulet', 'any', '', 'jewel', { regen: 1, hp: 1 }),
  F('Talisman', 'amulet', 'any', '', 'jewel', { dodge: 2 }),
  F('Reliquary', 'amulet', 'any', '', 'jewel', { holy: 4, hp: 1 }),
  F('Pilgrim Badge', 'amulet', 'any', '', 'jewel', { thrift: 4 }),
];

// ---------------------------------------------------------------------------------------------
// Materials: a ladder per kind of stuff. The higher the rung, the better (a small factor: the item level does most).
// ---------------------------------------------------------------------------------------------

const LADDERS: Record<Family['ladder'], string[]> = {
  steel: ['Rusted', 'Crude Iron', 'Iron', 'Forged', 'Steel', 'Tempered', 'Fine Steel', 'Blued', 'Damascened', 'Milanese', 'Masterwork', 'Gilded'],
  plate: ['Battered', 'Riveted', 'Iron', 'Forged', 'Steel', 'Tempered', 'Fluted', 'Blued', 'Polished', 'Milanese', 'Masterwork', 'Gilded'],
  wood: ['Green Willow', 'Ash', 'Hazel', 'Elm', 'Wych Elm', 'Yew', 'Horn-backed', 'Sinew-backed', 'Seasoned Yew', 'Heartwood', 'Masterwork', 'Gilded'],
  leather: ['Raw Hide', 'Tanned', 'Cured', 'Boiled', 'Oiled', 'Cordwain', 'Studded', 'Hardened', 'Embossed', 'Tooled', 'Masterwork', 'Gilded'],
  cloth: ['Ragged', 'Russet', 'Linen', 'Wool', 'Fulled', 'Dyed', 'Quilted', 'Fustian', 'Velvet', 'Samite', 'Masterwork', 'Cloth-of-Gold'],
  jewel: ['Copper', 'Tin', 'Bronze', 'Pewter', 'Brass', 'Silver', 'Jet', 'Amber', 'Garnet', 'Gold', 'Sapphire', 'Ruby'],
};
const MATERIAL_FACTOR = (rung: number): number => 0.85 + rung * 0.045; // 0.85 .. 1.35

// ---------------------------------------------------------------------------------------------
// Marks of make: uncommon and rare variants of every family
// ---------------------------------------------------------------------------------------------

interface Mark { name: string; prefix: boolean; add: Stats; rarity: Rarity }
const MARKS: Mark[] = [
  { name: 'Keen', prefix: true, add: { crit: 4 }, rarity: 'uncommon' },
  { name: 'Balanced', prefix: true, add: { stamina: 4, dodge: 1 }, rarity: 'uncommon' },
  { name: 'Heavy', prefix: true, add: { attack: 4, armour: 4 }, rarity: 'uncommon' },
  { name: 'Sturdy', prefix: true, add: { hp: 4 }, rarity: 'uncommon' },
  { name: 'Swift', prefix: true, add: { speed: 3, dodge: 1 }, rarity: 'uncommon' },
  { name: 'Quiet', prefix: true, add: { stealth: 4 }, rarity: 'uncommon' },
  { name: 'of the Marches', prefix: false, add: { hp: 5, armour: 4 }, rarity: 'rare' },
  { name: 'of Valour', prefix: false, add: { attack: 5, dread: 3 }, rarity: 'rare' },
  { name: 'Crusader\'s', prefix: true, add: { holy: 6, hp: 3 }, rarity: 'rare' },
  { name: 'Warden\'s', prefix: true, add: { block: 6, armour: 5 }, rarity: 'rare' },
  { name: 'of the Night', prefix: false, add: { stealth: 6, backstab: 10 }, rarity: 'rare' },
  { name: 'Huntsman\'s', prefix: true, add: { accuracy: 6, crit: 3 }, rarity: 'rare' },
];

// ---------------------------------------------------------------------------------------------
// Named legendaries and mythic relics
// ---------------------------------------------------------------------------------------------

/** What a piece weighs (kg), by the harness it stands for; cloth, rings and small things next to nothing. */
const KG: Record<string, number> = {
  padded_armour: 4, mail_hauberk: 12, coat_of_plates: 14, plate_harness: 22, cap_helmet: 1.2, kettle_hat: 1.8, bascinet: 2.5, great_helm: 3.6,
  shield: 4.5, shield_heater: 3.5, shield_kite: 4.8, longsword: 1.8, sword: 1.3, war_axe: 1.8, hammer: 1.9, mace: 1.7, lance: 4, crossbow: 3.5,
};
export function gearKg(def: string): number { const d = itemDef(def); return d ? KG[d.base] ?? (d.slot === 'ring' || d.slot === 'amulet' ? 0 : 0.7) : 0; }

interface Named { name: string; slot: GearSlot; cls: HeroClass | 'any'; base: string; family: string; stats: Stats; lore: string; minLevel: number }
const LEGENDARY: Named[] = [
  { name: 'Hauteclere', slot: 'main', cls: 'knight', base: 'longsword', family: 'Longsword', stats: { attack: 22, crit: 8, holy: 6 }, lore: 'Oliver\'s blade, crystal in its pommel, gold in its hilt.', minLevel: 8 },
  { name: 'Almace', slot: 'main', cls: 'knight', base: 'sword', family: 'Arming Sword', stats: { attack: 19, holy: 10 }, lore: 'Archbishop Turpin\'s sword at Roncevaux.', minLevel: 6 },
  { name: 'Courtain', slot: 'main', cls: 'knight', base: 'sword', family: 'Broadsword', stats: { attack: 20, block: 6, hp: 4 }, lore: 'Ogier\'s sword, broken short at the point.', minLevel: 10 },
  { name: 'The Brabant Hammer', slot: 'main', cls: 'knight', base: 'hammer', family: 'War Hammer', stats: { attack: 24, dread: 10 }, lore: 'It broke a dozen helms at Woeringen.', minLevel: 12 },
  { name: 'Black Prince\'s Mace', slot: 'main', cls: 'knight', base: 'mace', family: 'Flanged Mace', stats: { attack: 23, dread: 8, critDmg: 10 }, lore: 'Six flanges, each named for a battle.', minLevel: 18 },
  { name: 'Lionheart\'s Axe', slot: 'main', cls: 'knight', base: 'war_axe', family: 'Battle Axe', stats: { attack: 25, critDmg: 14 }, lore: 'Twenty pounds of steel, the chroniclers swore.', minLevel: 20 },
  { name: 'The Saint\'s Shield', slot: 'off', cls: 'knight', base: 'shield_heater', family: 'Heater Shield', stats: { armour: 10, block: 18, holy: 5 }, lore: 'A white field and a red cross, never pierced.', minLevel: 9 },
  { name: 'Plate of the Black Knight', slot: 'body', cls: 'knight', base: 'plate_harness', family: 'Plate Harness', stats: { armour: 44, dread: 6, lifesteal: 3 }, lore: 'Nobody knows whose it was. Everybody knows its colour.', minLevel: 22 },
  { name: 'Crown-Helm of Bouvines', slot: 'head', cls: 'knight', base: 'great_helm', family: 'Great Helm', stats: { armour: 18, hp: 6 }, lore: 'A king was unhorsed in it and lived.', minLevel: 16 },
  { name: 'Tell\'s Crossbow', slot: 'main', cls: 'archer', base: 'crossbow', family: 'Crossbow', stats: { attack: 24, accuracy: 16 }, lore: 'An apple at a hundred paces, and a second bolt for the bailiff.', minLevel: 14 },
  { name: 'The Locksley Bow', slot: 'main', cls: 'archer', base: 'longbow', family: 'Yew Longbow', stats: { attack: 22, accuracy: 10, crit: 6 }, lore: 'Split a willow wand at Nottingham fair.', minLevel: 10 },
  { name: 'Crécy War Bow', slot: 'main', cls: 'archer', base: 'longbow', family: 'War Bow', stats: { attack: 26, multishot: 1 }, lore: 'One of the bows that emptied the French saddles.', minLevel: 18 },
  { name: 'Bow of the Grey Goose', slot: 'main', cls: 'archer', base: 'shortbow', family: 'Recurve Bow', stats: { attack: 18, crit: 8, speed: 4 }, lore: 'Fletched with grey goose, strung with silk.', minLevel: 6 },
  { name: 'Fletcher-King\'s Quiver', slot: 'off', cls: 'archer', base: '', family: 'Quiver', stats: { multishot: 1, critDmg: 14 }, lore: 'It is never quite empty.', minLevel: 12 },
  { name: 'Mantle of Sherwood', slot: 'cloak', cls: 'archer', base: '', family: 'Ranger\'s Cloak', stats: { stealth: 10, dodge: 6 }, lore: 'Lincoln green, darker than the wood.', minLevel: 8 },
  { name: 'Hereward\'s Seax', slot: 'main', cls: 'thief', base: 'dagger', family: 'Seax', stats: { attack: 16, crit: 10, backstab: 30 }, lore: 'The Wake carried it through the fens.', minLevel: 8 },
  { name: 'Fouke\'s Knife', slot: 'main', cls: 'thief', base: 'dagger', family: 'Rondel', stats: { attack: 15, backstab: 40, stealth: 4 }, lore: 'Fouke FitzWarin, outlaw of the Marches, slept with it.', minLevel: 12 },
  { name: 'The Pardoner\'s Blade', slot: 'main', cls: 'thief', base: 'sword', family: 'Messer', stats: { attack: 19, crit: 8, haggle: 6 }, lore: 'Every sin forgiven, for a price.', minLevel: 16 },
  { name: 'Cloak of Eustace the Monk', slot: 'cloak', cls: 'thief', base: '', family: 'Black Cloak', stats: { stealth: 14, dodge: 4 }, lore: 'The black monk who turned pirate could not be seen at sea.', minLevel: 14 },
  { name: 'Gloves of the Cutpurse King', slot: 'hands', cls: 'thief', base: '', family: 'Cutpurse\'s Gloves', stats: { crit: 8, haggle: 8 }, lore: 'A purse lifted from a bishop at his own altar.', minLevel: 10 },
  { name: 'Ring of Solomon', slot: 'ring', cls: 'any', base: '', family: 'Seal Ring', stats: { learning: 12, haggle: 6 }, lore: 'A copy, they say. A good one.', minLevel: 15 },
  { name: 'Eleanor\'s Pendant', slot: 'amulet', cls: 'any', base: '', family: 'Pendant', stats: { hp: 10, regen: 3 }, lore: 'Queen of two kingdoms, mother of two kings.', minLevel: 12 },
];

/** What a trainee of the tale begins with (never found, never sold: no level is high enough for a roll to find them). */
const YARD: Array<{ name: string; cls: HeroClass | 'any'; base: string; stats: Stats; lore: string }> = [
  { name: 'Wooden Sword', cls: 'knight', base: 'sword', stats: { attack: 2 }, lore: 'Ash wood, notched by other people\'s mistakes.' },
  { name: 'Old Bow', cls: 'archer', base: 'shortbow', stats: { attack: 2 }, lore: 'The string has been mended twice.' },
  { name: 'Wooden Knife', cls: 'thief', base: 'dagger', stats: { attack: 1, crit: 2 }, lore: 'It would not frighten a cheese.' },
  // (what a prisoner takes out of his gaoler's hand: bound.ts)
  { name: 'Gaoler\'s Mace', cls: 'any', base: 'mace', stats: { attack: 6 }, lore: 'Iron, on an ash stick, and worn smooth where it was held.' },
  // (and out of the hand of the one who watched his cage: caged.ts)
  { name: 'Cage Knife', cls: 'any', base: 'dagger', stats: { attack: 7 }, lore: 'Black stone, bound into a deer\'s foot with its own sinew.' },
];

const MYTHIC: Named[] = [
  { name: 'Excalibur', slot: 'main', cls: 'knight', base: 'longsword', family: 'Longsword', stats: { attack: 34, crit: 12, holy: 15, hp: 8 }, lore: 'Given by the Lady of the Lake. While its scabbard is worn, no blood is lost.', minLevel: 1 },
  { name: 'Clarent', slot: 'main', cls: 'knight', base: 'sword', family: 'Arming Sword', stats: { attack: 30, crit: 10, dread: 12 }, lore: 'The sword of peace, which Mordred turned to treason.', minLevel: 1 },
  { name: 'Arondight', slot: 'main', cls: 'knight', base: 'longsword', family: 'Bastard Sword', stats: { attack: 32, lifesteal: 6, critDmg: 20 }, lore: 'Lancelot\'s sword, from the Lady of the Lake as well.', minLevel: 1 },
  { name: 'Galatine', slot: 'main', cls: 'knight', base: 'sword', family: 'Broadsword', stats: { attack: 31, stamina: 12, holy: 8 }, lore: 'Gawain\'s blade, stronger as the sun climbs.', minLevel: 1 },
  { name: 'Rhongomyniad', slot: 'main', cls: 'knight', base: 'lance', family: 'Lance', stats: { attack: 38, dread: 14 }, lore: 'Arthur\'s spear, the Striker.', minLevel: 1 },
  { name: 'Shield of Galahad', slot: 'off', cls: 'knight', base: 'shield_heater', family: 'Heater Shield', stats: { armour: 16, block: 26, holy: 12 }, lore: 'White, with a cross drawn in the blood of Joseph of Arimathea.', minLevel: 1 },
  { name: 'Pridwen', slot: 'off', cls: 'knight', base: 'shield', family: 'Round Shield', stats: { armour: 14, block: 22, hp: 8 }, lore: 'Arthur\'s shield, the Virgin painted on its inside.', minLevel: 1 },
  { name: 'Helm of Uther', slot: 'head', cls: 'knight', base: 'great_helm', family: 'Great Helm', stats: { armour: 24, hp: 10, dread: 6 }, lore: 'The dragon on its crest gave the Pendragon his name.', minLevel: 1 },
  { name: 'Failnaught', slot: 'main', cls: 'archer', base: 'longbow', family: 'Yew Longbow', stats: { attack: 34, accuracy: 30, crit: 10 }, lore: 'Tristan\'s bow, that never missed.', minLevel: 1 },
  { name: 'Bow of the Fisher King', slot: 'main', cls: 'archer', base: 'longbow', family: 'War Bow', stats: { attack: 36, multishot: 2, critDmg: 18 }, lore: 'From the waste land, where the wounded king waits.', minLevel: 1 },
  { name: 'Quiver of Avalon', slot: 'off', cls: 'archer', base: '', family: 'Quiver', stats: { multishot: 2, crit: 10, regen: 2 }, lore: 'Apple-wood shafts from the Isle of Apples.', minLevel: 1 },
  { name: 'Mantle of Herne', slot: 'cloak', cls: 'archer', base: '', family: 'Forester\'s Mantle', stats: { stealth: 18, accuracy: 12, dodge: 8 }, lore: 'The Hunter\'s, from the oak in Windsor Forest.', minLevel: 1 },
  { name: 'Carnwennan', slot: 'main', cls: 'thief', base: 'dagger', family: 'Dagger', stats: { attack: 26, backstab: 70, stealth: 16 }, lore: 'Arthur\'s little white-hilted knife, that shrouds its bearer in shadow.', minLevel: 1 },
  { name: 'Knife of Morgan le Fay', slot: 'main', cls: 'thief', base: 'dagger', family: 'Stiletto', stats: { attack: 24, crit: 20, lifesteal: 8 }, lore: 'The enchantress\'s, from the Valley of No Return.', minLevel: 1 },
  { name: 'Mantle of Arthur', slot: 'cloak', cls: 'thief', base: '', family: 'Night Mantle', stats: { stealth: 30, dodge: 10 }, lore: 'Gwenn: whoever wore it saw everyone and was seen by none.', minLevel: 1 },
  { name: 'Scabbard of Excalibur', slot: 'amulet', cls: 'any', base: '', family: 'Reliquary', stats: { hp: 20, regen: 5, armour: 10 }, lore: 'Worth ten of the sword, said Merlin: who wears it loses no blood.', minLevel: 1 },
  { name: 'Ring of Lunete', slot: 'ring', cls: 'any', base: '', family: 'Ring', stats: { stealth: 20, dodge: 8, hp: 6 }, lore: 'Owain wore it and walked unseen among his foes.', minLevel: 1 },
  { name: 'Horn of Bran Galed', slot: 'amulet', cls: 'any', base: '', family: 'Talisman', stats: { thrift: 40, stamina: 15 }, lore: 'One of the Thirteen Treasures: whatever drink one wished was in it.', minLevel: 1 },
];

// ---------------------------------------------------------------------------------------------
// Building the catalogue
// ---------------------------------------------------------------------------------------------

function slug(s: string): string { return s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }

function scaled(stats: Stats, k: number): Stats {
  const out: Stats = {};
  for (const [key, v] of Object.entries(stats) as Array<[StatKey, number]>) {
    // whole arrows stay whole
    out[key] = key === 'multishot' || key === 'carry' ? v : Math.round(v * k * 10) / 10;
  }
  return out;
}
function plus(a: Stats, b: Stats): Stats {
  const out: Stats = { ...a };
  for (const [key, v] of Object.entries(b) as Array<[StatKey, number]>) out[key] = Math.round(((out[key] ?? 0) + v) * 10) / 10;
  return out;
}

/** Marks that suit a family: no stealth on a great helm, no holy fervour on a thief's gloves. */
function markSuits(f: Family, m: Mark): boolean {
  if (m.add.stealth && f.cls === 'knight') return false;
  if (m.add.holy && f.cls === 'thief') return false;
  if (m.add.accuracy && f.cls !== 'archer') return false;
  if (m.add.backstab && f.cls !== 'thief') return false;
  if (m.add.block && f.cls === 'archer') return false;
  return true;
}

function build(): { all: ItemDef[]; byId: Map<string, ItemDef> } {
  const all: ItemDef[] = [];
  const famIds = new Map<string, number>();
  for (const f of FAMILIES) {
    const fk = `${f.cls}_${slug(f.name)}`;
    const dup = famIds.get(fk) ?? 0;
    famIds.set(fk, dup + 1);
    const fid = dup ? `${fk}${dup + 1}` : fk;
    const ladder = LADDERS[f.ladder];
    ladder.forEach((mat, rung) => {
      const rarity: Rarity = rung >= 10 ? 'rare' : rung >= 7 ? 'uncommon' : 'common';
      all.push({
        id: `${fid}.${rung}`, name: `${mat} ${f.name}`, slot: f.slot, cls: f.cls, rarity, base: f.base, family: f.name,
        stats: scaled(f.stats, MATERIAL_FACTOR(rung)),
      });
    });
    for (const m of MARKS) {
      if (!markSuits(f, m)) continue;
      all.push({
        id: `${fid}.${slug(m.name)}`, name: m.prefix ? `${m.name} ${f.name}` : `${f.name} ${m.name}`, slot: f.slot, cls: f.cls, rarity: m.rarity,
        base: f.base, family: f.name, stats: plus(scaled(f.stats, 1.05), m.add),
      });
    }
  }
  for (const n of LEGENDARY) {
    all.push({ id: `legend.${slug(n.name)}`, name: n.name, slot: n.slot, cls: n.cls, rarity: 'legendary', base: n.base, family: n.family, stats: n.stats, lore: n.lore, minLevel: n.minLevel });
  }
  for (const n of MYTHIC) {
    all.push({ id: `myth.${slug(n.name)}`, name: n.name, slot: n.slot, cls: n.cls, rarity: 'mythic', base: n.base, family: n.family, stats: n.stats, lore: n.lore, minLevel: n.minLevel });
  }
  for (const n of YARD) all.push({ id: `start.${slug(n.name)}`, name: n.name, slot: 'main', cls: n.cls, rarity: 'common', base: n.base, family: n.name, stats: n.stats, lore: n.lore, minLevel: 99 });
  const byId = new Map<string, ItemDef>();
  for (const d of all) {
    if (byId.has(d.id)) throw new Error(`duplicate item id ${d.id}`);
    byId.set(d.id, d);
  }
  return { all, byId };
}

const CATALOGUE = build();

export function allItems(): readonly ItemDef[] { return CATALOGUE.all; }
export function itemDef(id: string): ItemDef | undefined { return CATALOGUE.byId.get(id); }

/** Items a class can wear (its own and the trinkets), optionally of one slot and rarity. */
export function itemsFor(cls: HeroClass, slot?: GearSlot, rarity?: Rarity): ItemDef[] {
  return CATALOGUE.all.filter((d) => (d.cls === cls || d.cls === 'any') && (!slot || d.slot === slot) && (!rarity || d.rarity === rarity));
}

/** How rarity lifts an item's numbers. */
export const RARITY_MULT: Record<Rarity, number> = { common: 1, uncommon: 1.15, rare: 1.35, legendary: 1.65, mythic: 2 };
export const RARITY_LABEL: Record<Rarity, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', legendary: 'Legendary', mythic: 'Mythic' };

/** Ratings grow 7.5% a level; percentages 3% a level (a level 40 sword is ≈ 3.9× a level 1 one, its crit ≈ 2.2×). */
const RATING: ReadonlySet<StatKey> = new Set<StatKey>(['attack', 'armour']);

/** The stats of an item at its level. */
export function itemStats(inst: ItemInst): Stats {
  const def = itemDef(inst.def);
  if (!def) return {};
  const lv = Math.max(1, Math.min(MAX_LEVEL, inst.level));
  const r = RARITY_MULT[def.rarity] * (inst.by?.q ?? 1);
  const out: Stats = {};
  // the mark of a place known for the craft (makers.ts)
  const stats = inst.by?.f ? plus(def.stats, MARK[craftOfItem(def)]) : def.stats;
  for (const [key, v] of Object.entries(stats) as Array<[StatKey, number]>) {
    if (key === 'multishot' || key === 'carry') { out[key] = v; continue; }
    const grow = RATING.has(key) ? 1 + 0.075 * (lv - 1) : 1 + 0.03 * (lv - 1);
    out[key] = Math.round(v * grow * r * 10) / 10;
  }
  return out;
}

/** What a merchant pays for it (pence). */
export function itemValue(inst: ItemInst): number {
  const def = itemDef(inst.def);
  if (!def) return 0;
  return Math.round((2 + inst.level * 1.5) * RARITY_MULT[def.rarity] ** 3 * (inst.by ? inst.by.q ** 2 * (inst.by.f ? FAMED_PRICE : 1) : 1));
}

/** A one-glance power number for comparing two items of a slot. */
export function itemScore(inst: ItemInst): number {
  const s = itemStats(inst);
  let v = 0;
  for (const [k, x] of Object.entries(s) as Array<[StatKey, number]>) v += (k === 'attack' || k === 'armour' ? 1 : k === 'multishot' ? 15 : 0.6) * x;
  return Math.round(v);
}

export function itemName(inst: ItemInst): string { return madeName(itemDef(inst.def)?.name ?? inst.def, inst.by); }
