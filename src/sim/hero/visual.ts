// What the hero's worn gear looks like on the body (docs/HERO.md §Gear on the body): the weapon in the hand or at the belt, the
// shield on the arm or slung on the back (its true shape: round, a pointed heater, a long kite), the harness and the helm, a hood,
// the colour of the cloak, and how fine the pieces are (legendary and mythic ones are gilt). Pure: the player's draw (in the
// world) and the Gear tab's portrait read it alike.
import type { ArmourLook, CharacterLook, ClothingLook, HeldItem, HelmetLook } from '../../core/view';
import { itemDef } from './catalog';
import type { GearSlot, HeroClass, Rarity } from './types';

/** How fine a piece is: 0 common .. 4 mythic. Legendary (3) and mythic (4) pieces show gilt; a mythic blade has a sheen. */
export const RARITY_TIER: Record<Rarity, number> = { common: 0, uncommon: 1, rare: 2, legendary: 3, mythic: 4 };

export interface HeroVisual {
  /** In the hand when drawn (and at the belt or on the back when not). */
  main: HeldItem;
  /** The shield (none for an archer's quiver or a thief's off-hand). */
  shield: HeldItem;
  /** Slung on the back when the hands are empty: 'quiver' for a bowman, 'shield' when there is one. */
  back: 'none' | 'quiver' | 'shield';
  armour: ArmourLook;
  helmet: HelmetLook;
  /** A hood instead of a helm (an archer's hood, a forester's cap). */
  hood: boolean;
  /** The cloak's colour, if one is worn; and a trim for a fine one. */
  cloak?: number;
  trim?: number;
  /** A surcoat over the harness (the knight's surcoat and tabard). */
  surcoat: boolean;
  /** Boots, from the feet slot. */
  boots: boolean;
  /** How fine the weapon and the shield are (RARITY_TIER); −1 = a trainee's, of wood. */
  weaponTier: number;
  shieldTier: number;
}

const ARMOUR: Record<string, ArmourLook> = { padded_armour: 'padded', mail_hauberk: 'mail', coat_of_plates: 'coat_of_plates', plate_harness: 'plate' };
const HELMET: Record<string, HelmetLook> = { kettle_hat: 'kettle', bascinet: 'bascinet', great_helm: 'great_helm' };
const RANGED = new Set(['shortbow', 'longbow', 'crossbow']);

/** The held item a weapon base stands for. */
export function heldOfBase(base: string): HeldItem {
  switch (base) {
    case 'shield': return 'shield_round';
    case 'shield_heater': case 'shield_kite': case 'dagger': case 'sword': case 'longsword': case 'mace': case 'spear': case 'bill': case 'lance':
    case 'longbow': case 'shortbow': case 'crossbow': case 'hammer':
      return base;
    case 'war_axe': case 'axe': return 'war_axe';
    default: return 'none';
  }
}

/** The look of the worn pieces, by slot (an item's def id, or undefined for an empty slot). */
export function heroVisual(cls: HeroClass | string, worn: Partial<Record<GearSlot, string | undefined>>): HeroVisual {
  const def = (s: GearSlot) => { const id = worn[s]; return id ? itemDef(id) : undefined; };
  const main = def('main'), off = def('off'), body = def('body'), head = def('head'), cloak = def('cloak'), feet = def('feet');
  const ranged = !!main && RANGED.has(main.base);
  const shield = !ranged && off && off.base.startsWith('shield') ? heldOfBase(off.base) : 'none';
  const v: HeroVisual = {
    main: main ? heldOfBase(main.base) : 'none',
    shield,
    back: ranged ? 'quiver' : shield !== 'none' ? 'shield' : 'none',
    armour: body ? ARMOUR[body.base] ?? 'none' : 'none',
    helmet: 'none',
    hood: false,
    surcoat: false,
    boots: !!feet && /boot|greave|sabaton|chausses/i.test(feet.family),
    weaponTier: main ? (main.id.startsWith('start.wooden') ? -1 : RARITY_TIER[main.rarity]) : 0,
    shieldTier: off ? RARITY_TIER[off.rarity] : 0,
  };
  if (head) {
    if (head.base === 'cap_helmet') v.helmet = /nasal/i.test(head.family) ? 'nasal' : 'cap';
    else if (HELMET[head.base]) v.helmet = HELMET[head.base];
    else v.hood = true;
  }
  if (cloak) {
    const t = RARITY_TIER[cloak.rarity];
    if (cls === 'knight' && /surcoat|tabard/i.test(cloak.family)) v.surcoat = true;
    else v.cloak = t >= 4 ? 0xe6e1d2 : cls === 'archer' ? (t >= 3 ? 0x2f4a1f : 0x41602c) : cls === 'thief' ? (t >= 3 ? 0x17151a : 0x2b2826) : (t >= 3 ? 0x7a1820 : 0x3a4a6a);
    if (t >= 3) v.trim = t >= 4 ? 0xd8b24a : 0xb08a3a;
  }
  return v;
}

/** The look a weapon worn at the belt or on the back takes: one-handed blades and maces at the hip, staves and bows on the back. */
export function sheathOf(main: HeldItem): 'hip' | 'back' | 'none' {
  switch (main) {
    case 'dagger': case 'sword': case 'longsword': case 'mace': case 'war_axe': case 'hammer': return 'hip';
    case 'spear': case 'bill': case 'longbow': case 'shortbow': case 'crossbow': return 'back';
    default: return 'none';
  }
}

/** The cloth the hero's gear puts over a person's own (only the parts it changes): a cloak and its trim, a hood under no helm, a surcoat, boots. */
export function heroClothing(v: HeroVisual, helmed: boolean): Partial<ClothingLook> {
  const c: Partial<ClothingLook> = {};
  if (v.cloak !== undefined) c.cloak = v.cloak;
  if (v.trim !== undefined) c.trim = v.trim;
  if (helmed) c.headwear = 'none';
  else if (v.hood) { c.headwear = 'hood'; if (v.cloak !== undefined) c.headColor = v.cloak; }
  if (v.surcoat) c.tunicStyle = 'surcoat';
  if (v.boots) c.shoes = 'boots';
  return c;
}

/** The look with the hero's cloth gear on it. Armour and helm are the caller's. */
export function applyHeroVisual(look: CharacterLook, v: HeroVisual): CharacterLook {
  return { ...look, clothing: { ...look.clothing, ...heroClothing(v, look.helmet !== 'none') } };
}

/** A short signature of the cloth gear, for change detection. */
export function heroVisualKey(v: HeroVisual | null | undefined): string {
  return v ? `${v.cloak ?? ''}:${v.trim ?? ''}:${v.hood ? 1 : 0}:${v.surcoat ? 1 : 0}:${v.boots ? 1 : 0}` : '';
}
