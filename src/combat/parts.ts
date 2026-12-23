// Hero pass, second round (docs/HERO.md §Wounds): where on the body, finer than the six regions of the wound book. A blow
// to the head may take the skull, the face, the jaw, the throat or, rarely, an eye; one to the chest the heart, a lung, the
// ribs, the belly, the shoulder or the groin; one to an arm the hand, the forearm or the upper arm; one to a leg the thigh,
// the knee, the shin or the foot. Each part has its own weight of harm (relative to its region's, about 1 on average so
// the overall balance stands), its own chance of a mortal wound, its own bleeding and its own effect on the body: a knee
// struck brings a man down, a hand struck spoils his next blow, a lung struck takes his wind, a blow to the eye or the
// heart kills. A critical blow seeks the vital parts.
import type { Rng } from '../core/rng';
import type { HitLocation } from '../sim/wave3';

export type HitPart =
  | 'skull' | 'face' | 'eye' | 'jaw' | 'neck'
  | 'heart' | 'lung' | 'ribs' | 'belly' | 'shoulder' | 'groin'
  | 'hand' | 'forearm' | 'upper_arm'
  | 'thigh' | 'knee' | 'shin' | 'foot';

export type PartEffect = 'stun' | 'blind' | 'disarm' | 'kneel' | 'wind' | 'artery' | 'doubled';

export interface PartDef {
  name: string;
  /** Harm relative to the region's own (LOCATION_DAMAGE in wounds.ts). */
  dmg: number;
  /** × the region's chance of a mortal wound. */
  mortal: number;
  /** × the region's bleeding. */
  bleed: number;
  /** Chance of a broken bone, per unit severity, on top of the region's. */
  fracture: number;
  vital?: boolean;
  effect?: PartEffect;
}

export const PARTS: Record<HitPart, PartDef> = {
  skull: { name: 'skull', dmg: 1.05, mortal: 1.1, bleed: 0.8, fracture: 0.25, vital: true, effect: 'stun' },
  face: { name: 'face', dmg: 0.85, mortal: 0.4, bleed: 1.2, fracture: 0.1 },
  eye: { name: 'eye', dmg: 1.6, mortal: 2.2, bleed: 1, fracture: 0, vital: true, effect: 'blind' },
  jaw: { name: 'jaw', dmg: 0.75, mortal: 0.3, bleed: 0.9, fracture: 0.3, effect: 'stun' },
  neck: { name: 'throat', dmg: 1.2, mortal: 1.6, bleed: 2.4, fracture: 0, vital: true, effect: 'artery' },
  heart: { name: 'heart', dmg: 2.6, mortal: 3.5, bleed: 2.5, fracture: 0, vital: true },
  lung: { name: 'lung', dmg: 1.25, mortal: 1.3, bleed: 1.3, fracture: 0, effect: 'wind' },
  ribs: { name: 'ribs', dmg: 0.8, mortal: 0.35, bleed: 0.7, fracture: 0.35, effect: 'wind' },
  belly: { name: 'belly', dmg: 1, mortal: 0.9, bleed: 1.1, fracture: 0, effect: 'doubled' },
  shoulder: { name: 'shoulder', dmg: 0.7, mortal: 0.1, bleed: 0.9, fracture: 0.2, effect: 'disarm' },
  groin: { name: 'groin', dmg: 1.1, mortal: 0.9, bleed: 2, fracture: 0, effect: 'doubled' },
  hand: { name: 'hand', dmg: 0.6, mortal: 0, bleed: 0.6, fracture: 0.4, effect: 'disarm' },
  forearm: { name: 'forearm', dmg: 0.95, mortal: 0, bleed: 0.9, fracture: 0.25 },
  upper_arm: { name: 'upper arm', dmg: 1.2, mortal: 0, bleed: 1.3, fracture: 0.2 },
  thigh: { name: 'thigh', dmg: 1.2, mortal: 3, bleed: 1.8, fracture: 0.15, effect: 'artery' },
  knee: { name: 'knee', dmg: 0.95, mortal: 0, bleed: 0.7, fracture: 0.4, effect: 'kneel' },
  shin: { name: 'shin', dmg: 0.85, mortal: 0, bleed: 0.6, fracture: 0.35 },
  foot: { name: 'foot', dmg: 0.6, mortal: 0, bleed: 0.5, fracture: 0.3 },
};

type Region = 'head' | 'torso' | 'arm' | 'leg';
type How = 'slash' | 'overhead' | 'thrust' | 'arrow' | 'low';

export function regionOf(loc: HitLocation): Region {
  return loc === 'head' ? 'head' : loc === 'torso' ? 'torso' : loc === 'arm_l' || loc === 'arm_r' ? 'arm' : 'leg';
}

/** Where in a region a blow lands, by the way it comes. Weights. */
const WEIGHTS: Record<Region, Partial<Record<How, Partial<Record<HitPart, number>>>> & { base: Partial<Record<HitPart, number>> }> = {
  head: {
    base: { skull: 35, face: 25, eye: 4, jaw: 14, neck: 22 },
    slash: { skull: 25, face: 24, eye: 3, jaw: 18, neck: 30 },
    overhead: { skull: 62, face: 20, eye: 2, jaw: 8, neck: 8 },
    thrust: { skull: 18, face: 34, eye: 8, jaw: 12, neck: 28 },
    arrow: { skull: 34, face: 30, eye: 6, jaw: 12, neck: 18 },
  },
  torso: {
    base: { heart: 6, lung: 20, ribs: 26, belly: 20, shoulder: 22, groin: 6 },
    slash: { heart: 3, lung: 14, ribs: 30, belly: 22, shoulder: 26, groin: 5 },
    overhead: { heart: 3, lung: 14, ribs: 14, belly: 8, shoulder: 58, groin: 3 },
    thrust: { heart: 7, lung: 20, ribs: 24, belly: 28, shoulder: 14, groin: 7 },
    arrow: { heart: 7, lung: 22, ribs: 24, belly: 22, shoulder: 16, groin: 6 },
    low: { heart: 1, lung: 6, ribs: 18, belly: 40, shoulder: 5, groin: 30 },
  },
  arm: {
    base: { hand: 25, forearm: 40, upper_arm: 35 },
    overhead: { hand: 15, forearm: 30, upper_arm: 55 },
    thrust: { hand: 30, forearm: 40, upper_arm: 30 },
  },
  leg: {
    base: { thigh: 40, knee: 20, shin: 28, foot: 12 },
    low: { thigh: 26, knee: 28, shin: 32, foot: 14 },
    overhead: { thigh: 62, knee: 22, shin: 12, foot: 4 },
  },
};

/** Rolls the part a blow finds in its region. A critical blow (`vital`) is three times as likely to find a vital part. */
export function rollPart(rng: Rng, loc: HitLocation, how: How, vital = false): HitPart {
  const r = regionOf(loc);
  const table = WEIGHTS[r][how] ?? WEIGHTS[r].base;
  const parts = Object.keys(table) as HitPart[];
  const w = parts.map((p) => (table[p] ?? 0) * (vital && PARTS[p].vital ? 3 : 1));
  return rng.weighted(parts, w);
}

/**
 * The part an arrow finds from where it strikes: `rel` its height on the body (0 feet, 1 crown), `lat` its offset across
 * (m, + to the man's left). The heart lies left of the breastbone.
 */
export function partOfArrow(rng: Rng, loc: HitLocation, rel: number, lat: number, vital = false): HitPart {
  const r = regionOf(loc);
  if (r === 'head') {
    const sub = (rel - 0.86) / 0.14;
    if (sub > 0.62) return 'skull';
    if (sub > 0.3) return rng.chance(vital ? 0.3 : 0.12) ? 'eye' : 'face';
    return sub > 0.15 ? 'jaw' : 'neck';
  }
  if (r === 'torso') {
    const sub = (rel - 0.5) / 0.36;
    if (sub > 0.86) return Math.abs(lat) < 0.07 ? 'neck' : 'shoulder';
    if (sub > 0.45) {
      // the breast: the heart a hand's breadth left of the middle, the lungs either side
      if (lat > -0.03 && lat < 0.13 && sub < 0.78 && rng.chance(vital ? 0.75 : 0.45)) return 'heart';
      return Math.abs(lat) > 0.16 && sub > 0.7 ? 'shoulder' : 'lung';
    }
    if (sub > 0.15) return sub > 0.32 ? 'ribs' : 'belly';
    return rng.chance(0.4) ? 'groin' : 'belly';
  }
  if (r === 'arm') {
    const sub = (rel - 0.45) / 0.41;
    return sub > 0.62 ? 'upper_arm' : sub > 0.22 ? 'forearm' : 'hand';
  }
  const sub = rel / 0.5;
  return sub > 0.58 ? 'thigh' : sub > 0.44 ? 'knee' : sub > 0.1 ? 'shin' : 'foot';
}

/** The words for a blow that found a vital part, from the striker's side ("Through the heart!"); null for the rest. */
export function vitalWords(part: HitPart, arrow: boolean, blunt = false): string | null {
  // (a fist, a mace or a boot opens nothing and goes through nothing)
  if (blunt && !arrow) {
    switch (part) {
      case 'heart': return 'Over the heart! The breath goes out of him.';
      case 'eye': return 'Full in the eye!';
      case 'neck': return 'Across the throat!';
      case 'skull': return 'A blow to the skull!';
      default: return null;
    }
  }
  switch (part) {
    case 'heart': return arrow ? 'Heart shot! Straight through the heart.' : 'Through the heart!';
    case 'eye': return arrow ? 'Through the eye!' : 'The point finds his eye!';
    case 'neck': return arrow ? 'An arrow in the throat!' : 'You open his throat!';
    case 'skull': return arrow ? 'Headshot!' : 'A blow to the skull!';
    default: return null;
  }
}
