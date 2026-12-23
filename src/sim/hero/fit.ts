// Is the hero fit for it? (docs/HERO.md §Fit for the task). A task, a place or a beast has a level; his own level, his arms, his
// armour, his shield and his wounds are weighed against it, and what is short is said in words before he sets out.
import type { HeroClass, Stats } from './types';

export interface Fit {
  /** 'fit', 'hard' (short of something), 'beyond' (well above him). */
  is: 'fit' | 'hard' | 'beyond';
  word: string;
  /** What he is short of, in plain words. */
  lacks: string[];
}

/** What common gear of the level gives a man of the class (its armour rating, its attack). */
const PLAIN: Record<HeroClass, { armour: number; attack: number }> = { knight: { armour: 38, attack: 13 }, archer: { armour: 19, attack: 14 }, thief: { armour: 14, attack: 10 } };

/** The gear a man should have for work of this level: less is asked of a beginner. */
export function gearFor(cls: HeroClass, level: number): { armour: number; attack: number } {
  const g = 1 + 0.075 * (level - 1), k = level <= 2 ? 0.2 : level <= 5 ? 0.5 : 0.7;
  return { armour: Math.round(PLAIN[cls].armour * g * k), attack: Math.round(PLAIN[cls].attack * g * k) };
}

export function fitFor(h: { cls: HeroClass; level: number; stats: Stats; hp: number; shield: number | null }, level: number): Fit {
  const want = gearFor(h.cls, level);
  const lacks: string[] = [];
  const over = level - h.level;
  if ((h.stats.attack ?? 0) < want.attack) lacks.push('better arms');
  if ((h.stats.armour ?? 0) < want.armour) lacks.push('better armour');
  if (h.cls === 'knight' && level > 3 && h.shield === null) lacks.push('a shield');
  if (h.shield !== null && h.shield < 0.4) lacks.push('your shield mended');
  if (h.hp < 0.6) lacks.push('your wounds healed');
  if (over >= 5) return { is: 'beyond', word: `Beyond you yet: level ${level}`, lacks };
  if (over >= 2 || lacks.length) return { is: 'hard', word: lacks.length ? `You want ${list(lacks)} first` : `Hard: level ${level}`, lacks };
  return { is: 'fit', word: 'You are fit for it', lacks };
}

function list(a: readonly string[]): string { return a.length < 2 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`; }
