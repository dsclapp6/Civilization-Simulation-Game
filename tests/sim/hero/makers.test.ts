// What each place makes, levels by place, and whether a man is fit for the work (docs/HERO.md).
import { describe, expect, it } from 'vitest';
import { generateWorld } from '../../../src/world/generate';
import { GREAT_CITY_NAME, craftLine, craftOf, craftsOf, greatCity } from '../../../src/world/crafts';
import { bazaarStock } from '../../../src/sim/hero/bazaar';
import { allItems, itemDef, itemName, itemScore, itemStats, itemValue } from '../../../src/sim/hero/catalog';
import { TOP_LEVEL, craftOfItem, makerOf } from '../../../src/sim/hero/makers';
import { fitFor, gearFor } from '../../../src/sim/hero/fit';

const world = generateWorld('makers-1', { sparse: true, famedCities: true });
const cities = world.settlements.filter((s) => s.kind === 'city');

describe('what a place is known for', () => {
  it('no two cities for the same thing; the greatest is Balgor, for its shields', () => {
    const crafts = cities.map((c) => craftOf(world, c.id)!);
    expect(new Set(crafts.map((c) => c.craft)).size).toBe(Math.min(13, cities.length));
    const great = greatCity(world.settlements)!;
    expect(great.name).toBe(GREAT_CITY_NAME);
    expect(craftOf(world, great.id)).toMatchObject({ craft: 'shields', great: true });
    expect(craftLine(craftOf(world, great.id)!)).toMatch(/across the realm for its shields/);
    // the same every time, and the other names are what they were
    expect(craftsOf(world.seed, world.settlements)).toEqual(craftsOf(world.seed, world.settlements));
    const plain = generateWorld('makers-1', { sparse: true });
    expect(plain.settlements.filter((s, i) => s.name !== world.settlements[i].name).map((s) => s.id)).toEqual([great.id]);
  });

  it('every piece belongs to a craft', () => {
    const by = new Map<string, number>();
    for (const d of allItems()) by.set(craftOfItem(d), (by.get(craftOfItem(d)) ?? 0) + 1);
    expect(by.size).toBe(13);
    expect(craftOfItem(itemDef('knight_heater_shield.3')!)).toBe('shields');
    expect(craftOfItem(itemDef('knight_longsword.3')!)).toBe('blades');
    expect(craftOfItem(itemDef('knight_hauberk.3')!)).toBe('mail');
    expect(craftOfItem(itemDef('archer_war_bow.3')!)).toBe('bows');
  });

  it('a shield of Balgor beats one of any other place, and says whose it is', () => {
    const great = greatCity(world.settlements)!, village = world.settlements.find((s) => s.kind === 'village')!;
    const other = cities.find((c) => c.id !== great.id)!;
    const d = itemDef('knight_heater_shield.6')!;
    const of = (s: typeof great): { uid: number; def: string; level: number; by: ReturnType<typeof makerOf> } => ({ uid: 0, def: d.id, level: 10, by: makerOf(s.name, craftOf(world, s.id)!, d) });
    const a = of(great), b = of(other), c = of(village);
    expect(itemScore(a)).toBeGreaterThan(itemScore(b));
    expect(itemScore(b)).toBeGreaterThan(itemScore(c));
    expect(itemStats(a).block!).toBeGreaterThan(itemStats(b).block! * 1.3);
    expect(itemName(a)).toMatch(/Heater Shield of Balgor$/);
    expect(itemName(c)).toBe(d.name);
    expect(itemValue(a)).toBeGreaterThan(itemValue(b));
    // and its good swords are good, but the sword city's are better
    const swords = cities.find((x) => craftOf(world, x.id)!.craft === 'blades')!;
    const s = itemDef('knight_longsword.6')!;
    const sword = (p: typeof great): number => itemScore({ uid: 0, def: s.id, level: 10, by: makerOf(p.name, craftOf(world, p.id)!, s) });
    expect(sword(swords)).toBeGreaterThan(sword(great));
    expect(sword(great)).toBeGreaterThan(sword(cities.find((x) => x.id !== great.id && x.id !== swords.id)!));
  });

  it('villages work low, cities high; a city\'s stall leads with what it is known for', () => {
    const great = greatCity(world.settlements)!, village = world.settlements.find((s) => s.kind === 'village')!;
    const stock = (s: typeof great, tier: 'village' | 'city', lvl: number) => bazaarStock('s', s, tier, 2, 'knight', lvl, new Set(), 1, 0, [], craftOf(world, s.id)).filter((w) => w.kind === 'item');
    expect(Math.max(...stock(village, 'village', 30).map((w) => w.level!))).toBeLessThanOrEqual(TOP_LEVEL.village);
    expect(Math.max(...stock(great, 'city', 30).map((w) => w.level!))).toBeGreaterThan(25);
    const first = stock(great, 'city', 12).slice(0, 5);
    expect(first.every((w) => itemDef(w.def!)!.slot === 'off' && w.by?.f === 1)).toBe(true);
    // with no maker it is what it always was
    expect(bazaarStock('s', great, 'city', 2, 'knight', 12, new Set(), 1, 0, []).every((w) => w.by === undefined)).toBe(true);
  });
});

describe('fit for the work', () => {
  const need = gearFor('knight', 12);
  it('weighs level, arms, armour, shield and wounds', () => {
    const well = { cls: 'knight' as const, level: 12, stats: { attack: need.attack + 1, armour: need.armour + 1 }, hp: 1, shield: 1 };
    expect(fitFor(well, 12).is).toBe('fit');
    expect(fitFor({ ...well, stats: { attack: need.attack + 1, armour: 5 } }, 12)).toMatchObject({ is: 'hard', word: 'You want better armour first' });
    expect(fitFor({ ...well, shield: 0.2, hp: 0.3 }, 12).lacks).toEqual(['your shield mended', 'your wounds healed']);
    expect(fitFor(well, 20).is).toBe('beyond');
    // a beginner with his wooden sword is fit for a beginner's work
    expect(fitFor({ cls: 'knight', level: 1, stats: { attack: 6, armour: 8 }, hp: 1, shield: null }, 1).is).toBe('fit');
  });
});
