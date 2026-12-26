// Locks and picking them (docs/INTERIORS.md §Locks). A door that is not yours is locked: from the thong on a cottager's latch to the great
// ward lock of a treasury, five grades. A pick opens them in place of an axe — quietly, if the hand is steady and the skill (stealth, which
// grows with every lock that gives) is up to it. Behind the door the household keeps a chest. Pure rules and the bookkeeping of what is
// taken; the doors are agents/doors.ts, the verbs app/interior.ts, the law sim/law/watch.ts.
import type { BuildingKind } from '../content/types';
import type { SimContext } from './context';
import { gainSkill, skillOf } from './skills';
import type { BuildingState, Household, Person } from './state';

/** 0 a latch that a knife lifts … 4 the locks of the great. */
export type LockGrade = 0 | 1 | 2 | 3 | 4;
export const LOCK_NAME: readonly string[] = ['a latch on a thong', 'a plain lock', 'a good lock', 'a strong lock', 'a master’s lock'];

const GRADE: Partial<Record<BuildingKind, LockGrade>> = {
  hovel: 0, barn: 0, cowshed: 0, stable: 0, longhouse: 1, townhouse: 2, manor_house: 3, tithe_barn: 1, granary: 1, warehouse: 3, market_hall: 3,
  guildhall: 3, alehouse: 1, tavern: 2, chapel: 1, church: 2, abbey_church: 3, cloister: 3, cathedral: 4, library: 3, school: 1, watermill: 1,
  windmill: 1, gaol: 4, keep_stone: 4, great_hall: 3, palace: 4, barracks: 2, tower: 2,
};

/** The lock on a building's doors: by what it is, and a better one on a better-built cottage or workshop. */
export function lockGrade(b: Pick<BuildingState, 'kind' | 'level'>): LockGrade {
  if (b.kind === 'cottage') return b.level >= 3 ? 1 : 0;
  return GRADE[b.kind] ?? (b.level >= 2 ? 2 : 1);
}

/** What a lock asks of the hand and the skill together (see `yields`). */
const NEED: readonly number[] = [0.08, 0.34, 0.54, 0.78, 1.02];
const HAND = 0.6, PER_LEVEL = 0.045, THIEF = 0.1;
/** The hand of one who does not play the lock at all. */
const IDLE_HAND = 0.3;

/** Does the lock give? `hand` is the bout's mean (0..1, or −1 when it was not played). No dice: a steadier hand or a better skill opens it. */
export function yields(grade: LockGrade, skill: number, hand: number, thief: boolean): boolean {
  return (hand < 0 ? IDLE_HAND : hand) * HAND + skill * PER_LEVEL + (thief ? THIEF : 0) >= NEED[grade];
}

/** The skill below which not even a perfect hand opens this grade. */
export function skillNeeded(grade: LockGrade, thief: boolean): number {
  return Math.max(0, Math.ceil((NEED[grade] - HAND - (thief ? THIEF : 0)) / PER_LEVEL - 1e-9));
}

/** Seconds at the lock. */
export function pickSeconds(grade: LockGrade, skill: number): number {
  return Math.round([2, 6, 8, 10, 13][grade] * Math.max(0.55, 1 - 0.03 * skill) * 10) / 10;
}

/** How hard the pins are to hit, 0..4: the grade, less what practice takes off it. */
export function feel(grade: LockGrade, skill: number): LockGrade { return Math.max(0, grade - Math.floor(skill / 5)) as LockGrade; }

export const PICK = 'lockpick';
/** What a lock teaches, opened or not. */
export function learnLock(ctx: SimContext, p: Person, grade: LockGrade, opened: boolean): void {
  gainSkill(ctx, p, 'stealth', opened ? 14 + 16 * grade : 4 + 4 * grade);
}
export const burglarSkill = (p: Person): number => skillOf(p, 'stealth');

/** How near someone must be to notice (m): the light, the skill, and what is being done. */
export function noticeRange(night: boolean, skill: number, loud: boolean): number {
  return (loud ? 40 : night ? 9 : 20) * Math.max(0.35, 1 - 0.035 * skill);
}

export interface Haul { pence: number; goods: Array<{ key: string; qty: number }> }
const PURSE_CAP: readonly number[] = [10, 24, 60, 140, 320];

/** What lies in the chest of a household: a share of its coin and a thing or two from its stores. They are the poorer by it. */
export function emptyChest(hh: Household | undefined, grade: LockGrade, roll: () => number): Haul {
  const out: Haul = { pence: 0, goods: [] };
  if (!hh) return out;
  out.pence = Math.floor(Math.min(Math.max(0, hh.purse) * (0.2 + 0.2 * roll()), PURSE_CAP[grade]));
  hh.purse -= out.pence;
  const SMALL = /^(candle|cloth|linen|cheese|honey|salve|bandage|salt|needle|leather|cloak|clothes|yarn|wool|ale|wine|salt_meat|vellum|iron)(#|$)/;
  const keys = Object.keys(hh.stores).filter((k) => SMALL.test(k) && hh.stores[k] >= 1);
  for (let i = 0; i < 2 && keys.length; i++) {
    const k = keys.splice(Math.floor(roll() * keys.length) % keys.length, 1)[0];
    const qty = Math.min(1 + Math.floor(roll() * 2), Math.floor(hh.stores[k]));
    hh.stores[k] -= qty;
    out.goods.push({ key: k, qty });
  }
  return out;
}
