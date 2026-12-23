// Might (docs/HERO.md §Might): the multipliers combat and the needs read. The hero's come from level, gear, skills and
// upgrades; everyone else's from their level (the danger of where they live, their trade, and the guards of a site).
// Kept on the person (`Person.might` for the hero, `Person.lvl` for others) so wounds and blows need no other lookup.
import type { Person } from '../state';
import type { Stats, StatKey } from './types';
import { MAX_LEVEL } from './types';
import type { HeroVisual } from './visual';

export interface Might {
  level: number;
  /** Maximum health ×. */
  hp: number;
  /** Damage dealt ×. */
  dmg: number;
  /** Damage taken ×. */
  ward: number;
  /** Stamina ×. */
  stamina: number;
  /** Chance (0..1) and size (× extra) of a critical blow. */
  crit: number;
  critDmg: number;
  /** Chance (0..1) to slip a blow. */
  dodge: number;
  /** Scatter × (lower is better). */
  scatter: number;
  /** Stealth (0..1+): harder to notice. */
  stealth: number;
  /** Damage × of a blow from hiding or from behind (on top of `dmg`). */
  backstab: number;
  /** Speed on foot ×. */
  speed: number;
  /** Block ×. */
  block: number;
  /** Hunger and thirst ×. */
  thrift: number;
  /** Health per minute of play out of a fight (fraction of the maximum). */
  regen: number;
  /** Extra arrows in a volley. */
  multishot: number;
  /** Fraction of the damage dealt drawn back as health. */
  lifesteal: number;
  /** Damage × against outlaws and rebels. */
  holy: number;
  /** Chance (0..1) a blow strikes fear. */
  dread: number;
  /** Prices: buying ×, selling ×. */
  buy: number;
  sell: number;
  /** Experience ×. */
  learning: number;
  /** Bag places beyond the base. */
  carry: number;
  /** What the hero carries into a fight (content/weapons.json ids), from the equipped items; the arena's kit override. */
  kit?: HeroKit;
  /** Quality (0..4) the kit is drawn and struck at: the rarity of the weapon. */
  kitQ?: number;
}

/** The combat kit of the hero's gear. `shield`/`ranged` null = none carried. */
export interface HeroKit {
  weapon?: string; shield?: string | null; ranged?: string | null; armour?: string[]; /** The worn weapon's name ("Iron Arming Sword"). */ name?: string;
  /** Which shield it is (its wear is kept by it: sim/shield.ts). */
  shieldId?: string;
  /** How much more hacking it stands than another of its kind (a famous city's work: makers.ts). */
  shieldStands?: number;
  /** What the worn gear looks like on the body (visual.ts): the player's draw and the Gear tab's portrait. */
  look?: HeroVisual;
}

export function addStats(into: Stats, s: Stats): Stats {
  for (const [k, v] of Object.entries(s) as Array<[StatKey, number]>) into[k] = (into[k] ?? 0) + v;
  return into;
}

/** Turns the summed stats into multipliers. Diminishing returns keep chances below certainty. */
export function mightOfStats(level: number, s: Stats): Might {
  const pct = (k: StatKey): number => (s[k] ?? 0) / 100;
  const soft = (x: number, cap: number): number => cap * (1 - Math.exp(-x / cap));
  return {
    level,
    hp: 1 + pct('hp'),
    dmg: 1 + pct('attack'),
    ward: 100 / (100 + Math.max(0, s.armour ?? 0)),
    stamina: 1 + pct('stamina'),
    crit: soft(0.04 + pct('crit'), 0.6),
    critDmg: 0.5 + pct('critDmg'),
    dodge: soft(pct('dodge'), 0.45),
    scatter: Math.max(0.25, 1 / (1 + pct('accuracy'))),
    stealth: pct('stealth'),
    backstab: 1.25 + pct('backstab'),
    speed: 1 + soft(pct('speed'), 0.35),
    block: 1 + pct('block'),
    thrift: Math.max(0.25, 1 - soft(pct('thrift'), 0.7)),
    regen: (s.regen ?? 0) / 100,
    multishot: Math.max(0, Math.floor(s.multishot ?? 0)),
    lifesteal: soft(pct('lifesteal'), 0.5),
    holy: 1 + pct('holy'),
    dread: soft(pct('dread'), 0.5),
    buy: Math.max(0.6, 1 - soft(pct('haggle'), 0.4)),
    sell: 1 + soft(pct('haggle'), 0.5),
    learning: 1 + pct('learning'),
    carry: Math.max(0, Math.floor(s.carry ?? 0)),
  };
}

/** Somebody's level (the hero's own, else the level they were given, else 1). */
export function levelOf(p: Person): number { return p.might?.level ?? p.lvl ?? 1; }

/** An ordinary person of a level: tougher and harder-hitting as it climbs (a level 40 man has ≈ 3.9× the health). */
export function hpMult(p: Person): number {
  if (p.might) return p.might.hp;
  const l = p.lvl ?? 1;
  return 1 + 0.075 * (l - 1);
}
export function dmgMult(p: Person): number {
  if (p.might) return p.might.dmg;
  const l = p.lvl ?? 1;
  return 1 + 0.055 * (l - 1);
}
export function wardMult(p: Person): number {
  if (p.might) return p.might.ward;
  const l = p.lvl ?? 1;
  return 1 / (1 + 0.012 * (l - 1));
}

export function clampLevel(l: number): number { return Math.max(1, Math.min(MAX_LEVEL, Math.round(l))); }
