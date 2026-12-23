// Which outfit a person wears: a pure function of their CharacterLook, so the same person always dresses the same and a rank,
// a culture or a new coat of mail shows. The look still rules (its style, armour and dyes); this only picks the picture.
import type { CharacterLook } from '../../../core/view';
import { hasWear, helmetModel, type HelmetModel, wardrobeReady } from './wardrobe';

export interface Outfit {
  /** The picture on the trunk and skirt, the sleeves and the legs (names, see wardrobe.ts). */
  body: string; arm: string; leg: string;
  /** The picture on plate pieces built over the limbs. */
  plate: string;
  /** Worn over the rest: a surcoat or a scapular. */
  over: string | null;
  cloak: string;
  /** The mail of a coif or an aventail: a knight's bright, a soldier's dark. */
  coif: string;
  /** Second dye of the body, of the surcoat and of the cloak. */
  dyeB: number; overB: number; cloakB: number;
  /** The first dye of the trunk (the garment's colour unless armour covers it with cloth of its own). */
  dyeA: number;
  helmet: HelmetModel | null;
}

/** Cloth for heads, the fur of trims and the steel of the game's own helmets. */
export const HEAD_CLOTH = 'cloak_plain', FUR = 'ermine', HELM_STEEL = 'helm_steel', APRON = 'apron';

function hash(look: CharacterLook, salt: number): number {
  let h = Math.imul(look.clothing.tunic ^ Math.imul(look.skin, 7919) ^ Math.imul(look.clothing.legs, 104729), 2654435761) ^ Math.imul(salt + 1, 40503);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const lum = (c: number): number => (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;
const apart = (a: number, b: number): number => Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) * 1.4 + Math.abs((a & 255) - (b & 255)) * 0.8;
/** Plain folk's second colours: undyed cream, ochre, madder, woad, weld green, walnut. */
const PLAIN = [0xc6b691, 0xa9843c, 0x86402e, 0x44607c, 0x5c6b3a, 0x5a4431];
const RICH = [0xd0a63a, 0xe2d8c0, 0x9a2430, 0x27457f, 0x2f6240, 0x4a2350];

/** A second dye that stands off from the first. */
export function secondDye(look: CharacterLook, against: number, rich: boolean): number {
  const list = (rich ? RICH : PLAIN).filter((c) => apart(c, against) > 130);
  return list.length ? list[Math.floor(hash(look, 11) * list.length)] : lum(against) > 0.5 ? 0x4a2a20 : 0xc6b691;
}

/** The first of the names that is in the wardrobe, starting from a place set by the person. */
function pick(look: CharacterLook, salt: number, names: readonly string[], spare: string): string {
  const there = names.filter(hasWear);
  return there.length ? there[Math.floor(hash(look, salt) * there.length)] : spare;
}
const first = (...names: string[]): string => names.find(hasWear) ?? names[names.length - 1];

/** His lord's arms worn short over a soldier's armour. A man in a plain cap has a coat dyed in the lord's colours instead (gambeson_livery). */
export function wearsTabard(look: CharacterLook): boolean {
  return look.livery === true && look.heraldry !== undefined && look.clothing.tunicStyle !== 'surcoat' && look.armour !== 'none' && !(look.armour === 'padded' && look.helmet === 'cap');
}

export function isFur(c: number | undefined): boolean {
  return c !== undefined && ((c >> 16) & 255) > 225 && ((c >> 8) & 255) > 220 && (c & 255) > 200;
}

/** The outfit, or null while there is no wardrobe (headless, or not loaded): the plain garments then. */
export function outfitOf(look: CharacterLook): Outfit | null {
  if (!wardrobeReady() || !hasWear('tunic_linen')) return null;
  const c = look.clothing, cu = look.culture, f = look.sex === 'f', child = look.age < 14;
  const trimmed = c.trim !== undefined, fur = isFur(c.trim);
  const north = cu === 'norse' || cu === 'gael', knightly = c.tunicStyle === 'surcoat';
  const clergy = (c.headwear === 'mitre' || look.hairStyle === 7) && c.tunicStyle !== 'habit';
  const p = (salt: number, names: string[], spare: string): string => pick(look, salt, names, spare);

  let body: string;
  switch (c.tunicStyle) {
    case 'rags': body = 'tunic_patched'; break;
    case 'habit': body = 'habit_monk'; break;
    case 'gown':
      body = trimmed ? p(1, fur || cu === 'franc' ? ['gown_lady', 'robe_brocade'] : north ? ['gown_norse', 'gown_lady'] : ['gown_lady', 'gown_frank'], 'gown_lady')
        : p(1, north ? ['gown_norse', 'gown_kirtle'] : ['gown_kirtle', 'gown_frank', 'gown_kirtle'], 'gown_kirtle');
      break;
    case 'robe':
      body = c.headwear === 'mitre' ? 'vestment' : clergy ? first('robe_priest', 'habit_monk')
        : c.headwear === 'crown' ? p(1, ['robe_royal', 'robe_brocade'], 'robe_brocade') : p(1, trimmed ? ['robe_damask', 'robe_damask', 'robe_brocade', 'robe_royal'] : ['tunic_cote', 'habit_monk'], 'tunic_cote');
      break;
    case 'surcoat': body = 'tunic_linen'; break;
    default:
      if (f) body = p(1, trimmed ? ['gown_norse', 'gown_lady'] : cu === 'norse' ? ['gown_norse', 'gown_kirtle'] : ['gown_kirtle', 'gown_kirtle', 'tunic_linen'], 'gown_kirtle');
      else if (child) body = trimmed ? 'tunic_cote' : 'tunic_linen';
      else if (trimmed) body = p(1, north ? ['tunic_tablet', 'tunic_tablet', 'tunic_cote'] : cu === 'franc' ? ['tunic_frank', 'tunic_cote'] : cu === 'teuton' ? ['tunic_cote', 'tunic_parti', 'tunic_frank'] : ['tunic_cote', 'tunic_tablet', 'tunic_parti'], 'tunic_cote');
      else if (c.tunicStyle === 'long') body = p(1, ['tunic_cote', 'tunic_linen'], 'tunic_linen');
      else body = p(1, north ? ['shirt', 'tunic_linen'] : ['tunic_linen', 'tunic_linen', 'tunic_plain'], 'tunic_linen');
  }
  // a lord's man in his colours (sim/heraldry.ts): the tabard over his armour, or the armour itself dyed
  const tabard = wearsTabard(look), livery = look.livery === true && look.heraldry !== undefined;
  if (livery && look.armour === 'none') body = first('tunic_parti', body);
  let arm = body, leg = body, plate = first('plate_white');
  let dyeA = c.tunic;
  switch (look.armour) {
    case 'padded':
      body = arm = livery ? first('gambeson_livery', 'gambeson_channel') : p(2, north ? ['gambeson_brown', 'gambeson_pale', 'jack_studded', 'gambeson_studded'] : cu === 'franc' ? ['gambeson_channel', 'gambeson_studded'] : ['gambeson_channel', 'gambeson_pale', 'gambeson_brown', 'jack_studded'], 'gambeson_channel');
      leg = body;
      break;
    case 'mail':
      body = arm = knightly ? 'mail_hauberk'
        : p(2, cu === 'norse' ? ['mail', 'mail_quilt', 'lamellar'] : cu === 'gael' || cu === 'cymric' ? ['mail_quilt', 'mail'] : cu === 'franc' ? ['mail_dark', 'scale', 'mail_scale'] : cu === 'teuton' ? ['mail_scale', 'mail_dark', 'mail_pteruges'] : ['mail', 'mail_dark', 'mail_quilt'], 'mail_hauberk');
      leg = body;
      break;
    case 'coat_of_plates':
      body = arm = p(2, knightly ? ['brigandine', 'coat_plates'] : cu === 'norse' || cu === 'teuton' ? ['lamellar_mail', 'coat_plates', 'lamellar'] : cu === 'franc' ? ['brigandine', 'scale_harness'] : ['brigandine', 'coat_plates', 'scale_harness'], 'brigandine');
      leg = knightly ? 'mail_hauberk' : body;
      if (look.heraldry) dyeA = look.heraldry.field;
      break;
    case 'plate':
      plate = trimmed || c.headwear === 'crown' || c.headwear === 'circlet' || (look.heraldry !== undefined && hash(look, 5) < 0.3) ? 'plate_gilt' : 'plate_white';
      body = arm = leg = plate; arm = 'mail_hauberk';
      break;
    default: break;
  }
  const hr = look.heraldry;
  const cloak = c.headwear === 'crown' || (fur && trimmed) ? 'cloak_royal' : cu === 'gael' || cu === 'cymric' ? p(3, ['cloak_plaid', 'cloak_plaid', 'cloak_wool'], 'cloak_plain')
    : cu === 'norse' ? p(3, ['cloak_norse', 'cloak_wool'], 'cloak_plain') : p(3, ['cloak_wool', 'cloak_plain'], 'cloak_plain');
  const bright = livery ? look.heraldry!.charge : trimmed && !fur ? c.trim! : secondDye(look, c.tunic, trimmed || knightly);
  return {
    body, arm, leg, plate, dyeA,
    over: knightly || tabard ? `surcoat_${hr ? ((hr.pattern % 12) + 12) % 12 : 2}` : c.tunicStyle === 'habit' ? 'habit_monk' : null,
    cloak, coif: knightly || look.armour === 'plate' ? 'mail_hauberk' : first('mail_coif', 'mail_hauberk'), dyeB: bright, overB: hr?.charge ?? bright, cloakB: trimmed && !fur ? c.trim! : cloak === 'cloak_plaid' ? secondDye(look, c.cloak ?? c.tunic, false) : 0xb8902a,
    helmet: helmetFor(look),
  };
}

/** An imported helmet for the kind the look asks for, by culture and standing; null keeps the game's own. */
function helmetFor(look: CharacterLook): HelmetModel | null {
  const cu = look.culture, great = look.clothing.trim !== undefined || (look.heraldry !== undefined && !look.livery);
  const get = (salt: number, names: string[]): HelmetModel | null => {
    const there = names.filter((n) => helmetModel(n) !== null);
    return there.length ? helmetModel(there[Math.floor(hash(look, salt) * there.length)]) : null;
  };
  switch (look.helmet) {
    case 'nasal': return get(21, cu === 'norse' ? (great ? ['huscarl', 'spangen_mail'] : ['spangen', 'spangen_mail', 'hersir']) : cu === 'anglo' ? (great ? ['sutton_hoo', 'coppergate'] : ['spangen', 'coppergate', 'shorwell']) : cu === 'teuton' ? ['pointed', 'spangen_mail'] : ['spangen', 'pointed']);
    case 'cap': return get(22, cu === 'franc' ? ['frankish'] : cu === 'teuton' ? ['lamellar_helm', 'ridge'] : cu === 'norse' ? ['shorwell', 'spangen'] : ['shorwell', 'ridge']);
    default: return null;
  }
}
/** The crown worn by a ruler (null: the game's own). */
export function crownModel(): HelmetModel | null { return helmetModel('crown_saxon'); }
