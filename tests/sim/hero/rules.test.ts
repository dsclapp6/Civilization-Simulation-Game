// Hero pass (docs/HERO.md): the catalogue, the loot rules, the skill tree's exclusive peaks, the walls' aim.
import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import { allItems, itemsFor } from '../../../src/sim/hero/catalog';
import { RARITY_WEIGHTS, rollLevel, rollLoot } from '../../../src/sim/hero/loot';
import { HIRE_OPENS, menAtLevel, nextMenLevel, opensAtLevel, upgradeLevel, xpForKill, xpForTask, xpToNext } from '../../../src/sim/hero/progress';
import { cannotTake, pathsOf, skillNodes } from '../../../src/sim/hero/skills';
import { MAX_LEVEL, type HeroClass } from '../../../src/sim/hero/types';
import { loftAngle } from '../../../src/combat/wallfire';

const CLASSES: HeroClass[] = ['knight', 'archer', 'thief'];

describe('the item catalogue', () => {
  it('has hundreds of weapons and hundreds of armor pieces for every class', () => {
    for (const cls of CLASSES) {
      const mine = itemsFor(cls);
      const weapons = mine.filter((d) => d.slot === 'main' || d.slot === 'off');
      const armour = mine.filter((d) => d.slot === 'head' || d.slot === 'body' || d.slot === 'hands' || d.slot === 'feet');
      expect(weapons.length).toBeGreaterThanOrEqual(100);
      expect(armour.length).toBeGreaterThanOrEqual(100);
    }
    const ids = allItems().map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the mythic relics rare: a handful, all with lore', () => {
    const mythic = allItems().filter((d) => d.rarity === 'mythic');
    expect(mythic.length).toBeGreaterThan(3);
    expect(mythic.length).toBeLessThan(allItems().length / 50);
    for (const d of mythic) expect(d.lore).toBeTruthy();
  });
});

describe('loot', () => {
  it('never drops a mythic item from a kill, a chest or an armory', () => {
    for (const src of ['kill', 'elite', 'chest', 'armoury', 'quest', 'shop'] as const) expect(RARITY_WEIGHTS[src][4]).toBe(0);
    expect(RARITY_WEIGHTS.cache[4]).toBeGreaterThan(0);
    const rng = new Rng('loot');
    for (let i = 0; i < 400; i++) {
      for (const d of rollLoot(rng, 'chest', 'knight', 20, 20, new Set())) expect(itemsFor('knight').concat(itemsFor('archer'), itemsFor('thief')).find((x) => x.id === d.def)?.rarity).not.toBe('mythic');
    }
  });

  it('levels items near the source, between 1 and 40', () => {
    const rng = new Rng('lvl');
    for (let i = 0; i < 300; i++) {
      const l = rollLevel(rng, (i % 45));
      expect(l).toBeGreaterThanOrEqual(1);
      expect(l).toBeLessThanOrEqual(MAX_LEVEL);
    }
    expect(MAX_LEVEL).toBe(40);
  });

  it('asks more xp for each level and pays more for a great task than an odd job', () => {
    for (let l = 1; l < MAX_LEVEL - 1; l++) expect(xpToNext(l + 1)).toBeGreaterThan(xpToNext(l));
    expect(xpForTask('great', 10)).toBeGreaterThan(xpForTask('mission', 10));
    expect(xpForTask('mission', 10)).toBeGreaterThan(xpForTask('job', 10));
  });
});

describe('the skill tree', () => {
  it('gives every class three paths and closes the other peaks once one is climbed', () => {
    for (const cls of CLASSES) {
      const paths = pathsOf(cls);
      expect(paths.length).toBe(3);
      const peaks = skillNodes(cls).filter((n) => n.tier === 3);
      expect(new Set(peaks.map((n) => n.path)).size).toBe(3);
      const [a, b] = [peaks.find((n) => n.path === paths[0].id)!, peaks.find((n) => n.path === paths[1].id)!];
      // a level-30 hero with points everywhere: the second path's peak is shut once the first is his
      const skills: Record<string, number> = {};
      for (const n of skillNodes(cls)) if (n.tier <= 2) skills[n.id] = n.ranks;
      const holder = { cls, level: 30, points: 5, skills, peak: '' };
      expect(cannotTake(holder, a.id)).toBeNull();
      expect(cannotTake({ ...holder, peak: a.path }, b.id)).toMatch(/closed/);
    }
  });
});

describe('the walls shoot', () => {
  it('finds a low arc that reaches a man in bowshot, and none beyond reach', () => {
    const a = loftAngle(60, -8);
    expect(a).not.toBeNull();
    expect(Math.abs(a!)).toBeLessThan(0.5);
    expect(loftAngle(600, 0)).toBeNull();
  });
});

describe('what a level opens (docs/HERO.md §What a level opens)', () => {
  it('the way up is long, and the weak teach little', () => {
    expect(xpToNext(1)).toBe(150);
    expect(xpToNext(20)).toBeGreaterThan(11000);
    expect(xpForKill(2, 20)).toBeLessThanOrEqual(2);
    expect(xpForKill(20, 20)).toBeGreaterThan(80);
  });

  it('men come with the levels: one at first, fourteen at the last, and every step is told', () => {
    expect(menAtLevel(1)).toBe(1);
    expect(menAtLevel(12)).toBe(4);
    expect(menAtLevel(40)).toBe(14);
    for (let l = 2; l <= 40; l++) expect(menAtLevel(l)).toBeGreaterThanOrEqual(menAtLevel(l - 1));
    for (let l = 2; l <= 40; l++) if (menAtLevel(l) > menAtLevel(l - 1)) expect(opensAtLevel(l).join()).toContain(`${menAtLevel(l)} men`);
    expect(nextMenLevel(40)).toBeNull();
  });

  it('a tier, a hired man, a rank of an upgrade: each has its level', () => {
    expect(cannotTake({ cls: 'knight', level: 6, points: 5, skills: { 'knight.trunk.vigour': 4 }, peak: '' }, 'knight.templar.lay_hands')).toMatch(/level 7/);
    expect(opensAtLevel(HIRE_OPENS.knight).join()).toMatch(/knights/);
    expect(upgradeLevel(0)).toBe(1);
    expect(upgradeLevel(9)).toBeLessThanOrEqual(40);
  });
});
