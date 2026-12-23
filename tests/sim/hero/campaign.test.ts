import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import { newSim } from '../helpers';
import * as C from '../../../src/sim/hero/campaign';
import { SCENARIOS, ASK_CHANCE, scenarioDef, spotNear } from '../../../src/sim/hero/scenarios';
import { BAZAAR_RARITY, BOOKS_MAX, bazaarStock, bazaarTier, bookPrice, boughtAt } from '../../../src/sim/hero/bazaar';
import { BEAST_DROPS, FOE_DROPS, foeKindOf, rollFoeDrop } from '../../../src/sim/hero/loot';
import { itemDef } from '../../../src/sim/hero/catalog';
import { skillNodes, cannotTake } from '../../../src/sim/hero/skills';
import type { HeroSave } from '../../../src/sim/hero/types';

function save(over: Partial<HeroSave> = {}): HeroSave {
  return {
    v: 1, person: 1, cls: 'knight', level: 5, xp: 0, points: 0, skills: {}, peak: '', bag: [], equip: {}, nextUid: 1, upgrades: {},
    renown: 0, home: 0, liege: 0, tasks: [], sites: [], kills: 0, deaths: 0, cooldowns: {}, donated: 0, foes: [], deserter: false, away: false,
    ...over,
  } as HeroSave;
}

describe('the hero campaign', () => {
  it('a home garrison of forty, places of your own from the third conquest', () => {
    expect(C.GARRISON_START).toBe(40);
    expect(C.OWN_FROM).toBe(3);
    expect(C.urgeCost(save({ conquests: 0 }))).toBeLessThan(C.urgeCost(save({ conquests: 2 })));
  });

  it('the first assaults go against villages; later ones against anything near', () => {
    const sim = newSim({ seed: 'campaign-targets' });
    const home = sim.world.settlements.find((s) => s.kind === 'town' || s.kind === 'castle' || s.kind === 'village')!;
    const others = new Set(sim.world.settlements.filter((s) => s.id !== home.id).map((s) => s.id));
    const core = (conquests: number): C.HeroCore => ({
      sim, day: sim.absDay, data: () => save({ home: home.id, conquests }), me: () => undefined, notify: () => {}, gainXp: () => {}, touch: () => {},
      houseOfPerson: () => 0, levelAt: () => 3, foreignHouseOf: (sid) => (others.has(sid) ? 99 : 0),
    });
    const early = C.targets(core(0), 20);
    const late = C.targets(core(5), 20);
    expect(early.length).toBeGreaterThan(0);
    if (early.some((t) => t.kind === 'village' || t.kind === 'hamlet')) for (const t of early) expect(['village', 'hamlet']).toContain(t.kind);
    expect(late.length).toBeGreaterThanOrEqual(early.length);
    // nearest first
    for (let i = 1; i < early.length; i++) expect(early[i].dist).toBeGreaterThanOrEqual(early[i - 1].dist);
  });

  it('sellswords at the tavern: dearer men are better men and need a higher level', () => {
    expect(C.HIRE.man_at_arms.price).toBeGreaterThan(C.HIRE.archer.price);
    expect(C.HIRE.archer.price).toBeGreaterThan(C.HIRE.levy.price);
    expect(C.HIRE.man_at_arms.weekly).toBeGreaterThan(C.HIRE.levy.weekly);
  });
});

describe('scenarios', () => {
  it('at least fifty, each with its own id and a way to play it', () => {
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
    for (const m of ['rescue', 'recover', 'find', 'hunt', 'escort', 'defend']) expect(SCENARIOS.some((s) => s.mech === m), m).toBe(true);
    for (const s of SCENARIOS) {
      const ctx = { g: 'Alys', w: 'Tom', place: 'Marshton', dest: 'Malbridge' };
      expect(s.title(ctx).length).toBeGreaterThan(5);
      expect(s.ask(ctx).length).toBeGreaterThan(10);
    }
  });

  it('a child run off into the wolf wood, stolen cows, a lost ring are among them', () => {
    expect(scenarioDef('runaway_wolves')?.threat).toBe('wolves');
    expect(scenarioDef('runaway_wolves')?.forest).toBe(true);
    expect(scenarioDef('rustled_cows')?.cattle).toBeGreaterThan(0);
    expect(scenarioDef('lost_ring_hill')?.mech).toBe('find');
    expect(ASK_CHANCE).toBeGreaterThan(0.05);
  });

  it('the spot is out in the wild, on dry ground, at the distance asked', () => {
    const sim = newSim({ seed: 'scenario-spot' });
    const s = sim.world.settlements[0];
    const rng = new Rng('spot');
    for (let i = 0; i < 10; i++) {
      const p = spotNear(sim, s.x, s.z, [300, 700], true, rng);
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      expect(d).toBeGreaterThanOrEqual(299);
      expect(d).toBeLessThanOrEqual(701);
      expect(sim.world.waterSurfaceAt(p.x, p.z)).toBeNull();
    }
  });
});

describe('bazaars', () => {
  it('towns and cities have one; a city sells the rarer pieces; never a mythic relic', () => {
    const sim = newSim({ seed: 'bazaar' });
    const town = sim.world.settlements.find((s) => s.kind === 'town' || s.kind === 'city')!;
    const tier = bazaarTier(town, true)!;
    expect(tier).not.toBeNull();
    expect(BAZAAR_RARITY.city[2] + BAZAAR_RARITY.city[3]).toBeGreaterThan(BAZAAR_RARITY.village[2] + BAZAAR_RARITY.village[3]);
    for (const t of ['village', 'town', 'city'] as const) expect(BAZAAR_RARITY[t][4]).toBe(0);
    const a = bazaarStock('s', town, tier, 3, 'knight', 10, new Set(), 1, 0, []);
    const b = bazaarStock('s', town, tier, 3, 'knight', 10, new Set(), 1, 0, []);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b)); // the same stall for everyone who looks this week
    // (and one plain weapon of another calling, for a side arm: loot.ts sideArmFor)
    expect(a.filter((w) => w.index === 90)).toHaveLength(1);
    const items = a.filter((w) => w.kind === 'item' && w.index !== 90);
    expect(items.length).toBeGreaterThan(3);
    for (const w of items) {
      const def = itemDef(w.def!)!;
      expect(def.rarity).not.toBe('mythic');
      expect(def.cls === 'knight' || def.cls === 'any').toBe(true);
      expect(w.price).toBeGreaterThan(0);
    }
    const next = bazaarStock('s', town, tier, 4, 'knight', 10, new Set(), 1, 0, []);
    expect(JSON.stringify(next)).not.toBe(JSON.stringify(a)); // new stock each week
  });

  it('books of arms grow dearer; what is bought is marked sold until the week turns', () => {
    expect(bookPrice(3)).toBeGreaterThan(bookPrice(0));
    expect(BOOKS_MAX).toBeGreaterThan(5);
    const d = save();
    boughtAt(d, 5, 2).push(1);
    expect(boughtAt(d, 5, 2)).toEqual([1]);
    expect(boughtAt(d, 5, 3)).toEqual([]); // a new week clears the old record
    expect(d.bought?.['5:2']).toBeUndefined();
  });

  it('the skill tree goes on above the peak: mastery at 28 and a crown at 35, for the peak path only', () => {
    const nodes = skillNodes('knight');
    const crown = nodes.find((n) => n.tier === 6 && n.path === 'templar')!;
    expect(crown).toBeTruthy();
    const pts = { cls: 'knight', points: 40, skills: Object.fromEntries(nodes.filter((n) => !n.path || (n.path === 'templar' && n.tier <= 5)).map((n) => [n.id, n.ranks])), peak: 'templar' };
    expect(cannotTake({ ...pts, level: 30 }, crown.id)).toMatch(/35/);
    expect(cannotTake({ ...pts, level: 36, peak: 'dark' }, crown.id)).not.toBeNull();
    expect(cannotTake({ ...pts, level: 36 }, crown.id)).toBeNull();
  });
});

describe('drops', () => {
  it('a knight carries better than an outlaw; band captains nearly always something', () => {
    expect(FOE_DROPS.knight.item).toBeGreaterThan(FOE_DROPS.outlaw.item);
    expect(FOE_DROPS.knight.rarity[3]).toBeGreaterThan(FOE_DROPS.outlaw.rarity[3]);
    expect(FOE_DROPS.captain.item).toBeGreaterThan(0.7);
    expect(foeKindOf('knight', false)).toBe('knight');
    expect(foeKindOf('outlaw', true)).toBe('captain');
    expect(foeKindOf('archer', false)).toBe('archer');
  });

  it('the odds hold over many kills, and purses grow with the level', () => {
    const rng = new Rng('drops');
    let items = 0, pence1 = 0, pence20 = 0;
    for (let i = 0; i < 3000; i++) {
      const r = rollFoeDrop(rng, 'man_at_arms', 10, 'knight', 10, new Set());
      items += r.items.length;
      pence1 += rollFoeDrop(rng, 'outlaw', 1, 'knight', 10, new Set()).pence;
      pence20 += rollFoeDrop(rng, 'outlaw', 20, 'knight', 10, new Set()).pence;
    }
    expect(items / 3000).toBeGreaterThan(FOE_DROPS.man_at_arms.item - 0.04);
    expect(items / 3000).toBeLessThan(FOE_DROPS.man_at_arms.item + 0.04);
    expect(pence20).toBeGreaterThan(pence1 * 2);
    expect(BEAST_DROPS.wolf.goods.some((g) => g.good === 'hide')).toBe(true);
    expect(BEAST_DROPS.boar.goods.some((g) => g.good === 'meat')).toBe(true);
  });
});
