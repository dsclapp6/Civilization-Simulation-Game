// Dec 2026: the quick menu, weapons that wear and break, another calling's weapon, the fallen searched, work made to order.
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../../src/agents';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installEconomy } from '../../../src/sim/economy';
import { GOODS } from '../../../src/sim/economy/data';
import { installHero } from '../../../src/sim/hero';
import { billOf, have, layDown, patterns, scrapOf, STUFF } from '../../../src/sim/hero/craft';
import { allItems, itemDef, itemStats } from '../../../src/sim/hero/catalog';
import { rollSpoils, bodyKind } from '../../../src/sim/hero/spoils';
import { LIFE, wearBy, wearOf } from '../../../src/sim/hero/wear';
import { createPerson } from '../../../src/sim/people';
import { installSocial } from '../../../src/sim/social';
import { installStanding } from '../../../src/sim/standing';
import { installWilds } from '../../../src/sim/wilds';
import { Rng } from '../../../src/core/rng';
import { newSim } from '../helpers';

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  const combat = installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  sim.step(0.05);
  const pid = sim.state.run.playerId;
  return { sim, player, combat, hero, pid, me: sim.state.persons.get(pid)!, zone, economy, social };
}

describe('the quick menu', () => {
  it('lists what is in the bag and nothing else; a bandage stops the blood and mends, one at a time', () => {
    const { hero, me, sim, player } = rig('quick-1');
    const has = (id: string) => hero.quick!().find((q) => q.id === id);
    // three in every pack from the start; without them there is nothing to put on
    expect(has('heal:bandage')).toMatchObject({ n: 3 });
    delete me.inventory.bandage;
    expect(has('heal:bandage')).toMatchObject({ n: 0 });
    expect(hero.useQuick!('heal:bandage').ok).toBe(false);
    me.inventory.bandage = 2; me.inventory.roast_meat = 1; me.health.hp = 0.4; me.needs.hunger = 0.3;
    expect(has('heal:bandage')!.why).toBeUndefined();
    expect(hero.useQuick!('heal:bandage').ok).toBe(true);
    expect(me.health.hp).toBeCloseTo(0.54);
    expect(me.inventory.bandage).toBe(1);
    // not two at once
    expect(hero.useQuick!('heal:bandage').ok).toBe(false);
    expect(has('eat:roast_meat')).toBeTruthy();
    // his hands are at the linen for a moment: the meat waits
    expect(hero.useQuick!('eat:roast_meat')).toMatchObject({ ok: false, reason: 'Your hands are not free' });
    for (let i = 0; i < 60; i++) { sim.step(0.05); player.frame?.(0.05); }
    me.needs.hunger = 0.3;
    expect(hero.useQuick!('eat:roast_meat').ok).toBe(true);
    expect(me.inventory.roast_meat ?? 0).toBe(0);
    expect(me.needs.hunger).toBeGreaterThan(0.3);
    expect(hero.quick!().length).toBeLessThanOrEqual(9);
  });
});

describe('weapons wear', () => {
  it('by what they hit, a shield worst; a relic never; and a broken one is out of his hand', () => {
    const def = allItems().find((d) => d.cls === 'knight' && d.slot === 'main' && d.rarity === 'common' && !d.id.startsWith('start.'))!;
    const flesh = { uid: 1, def: def.id, level: 1 }, guard = { uid: 2, def: def.id, level: 1 };
    let n = 0; while (!wearBy(flesh, 'flesh') && n < 5000) n++;
    let m = 0; while (!wearBy(guard, 'guard') && m < 5000) m++;
    expect(n).toBeGreaterThan(LIFE * 0.9);
    expect(m).toBeLessThan(n / 2);
    const relic = { uid: 3, def: allItems().find((d) => d.slot === 'main' && d.rarity === 'legendary')!.id, level: 1 };
    for (let i = 0; i < 2000; i++) wearBy(relic, 'guard');
    expect(wearOf(relic)).toBe(1);

    const { hero } = rig('wear-1');
    const uid = hero.debug.give(def.id, 1);
    expect(hero.equip(uid).ok).toBe(true);
    hero.save()!.bag.find((i) => i.uid === uid)!.wear = 0.001;
    hero.struck!('guard');
    expect(hero.save()!.equip.main).not.toBe(uid);
    expect(hero.equip(uid)).toMatchObject({ ok: false });
  });
});

describe('another calling\'s weapon', () => {
  it('a knight can carry a plain bow, at half its weight, without his skills; not a fine one, nor an archer\'s coat', () => {
    const { hero, me } = rig('side-1');
    const pick = (cls: string, slot: string, rarity: string) => allItems().find((d) => d.cls === cls && d.slot === slot && d.rarity === rarity && (slot !== 'main' || d.base === 'shortbow' || d.base === 'longbow'))!;
    const bow = pick('archer', 'main', 'common');
    const uid = hero.debug.give(bow.id, 1);
    expect(hero.equip(uid)).toMatchObject({ ok: true });
    const st = hero.view()!.stats;
    expect(st.attack ?? 0).toBeLessThanOrEqual((itemStats({ uid: 0, def: bow.id, level: 1 }).attack ?? 0) * 0.55 + 0.01);
    expect(hero.view()!.equip.find((e) => e.slot === 'main')!.item!.side).toBe(true);
    expect(hero.abilityIn(1)).toBeNull();
    expect(me.might).toBeTruthy();
    expect(hero.equip(hero.debug.give(pick('archer', 'main', 'rare').id, 1)).ok).toBe(false);
    expect(hero.equip(hero.debug.give(pick('archer', 'body', 'common').id, 1)).ok).toBe(false);
  });
});

describe('the fallen', () => {
  it('carry what they were: real goods, a purse, now and then their gear', () => {
    const rng = new Rng('spoils');
    for (const kind of ['outlaw', 'levy', 'archer', 'man_at_arms', 'knight', 'captain', 'folk', 'merchant', 'noble'] as const) {
      let something = 0, pence = 0;
      for (let i = 0; i < 300; i++) {
        const s = rollSpoils(rng, kind, 5, 'knight', 5, new Set());
        if (s.pence || s.goods.length || s.items.length) something++;
        pence += s.pence;
        for (const g of s.goods) expect(GOODS[g.key], g.key).toBeTruthy();
      }
      expect(something / 300, kind).toBeGreaterThan(kind === 'folk' ? 0.5 : 0.7);
      expect(pence).toBeGreaterThan(0);
    }
    expect(bodyKind('ploughman', 1, 'levy')).toBe('folk');
    expect(bodyKind('soldier', 3, 'levy')).toBe('levy');
  });

  it('are searched where they lie, once', () => {
    const { sim, hero, pid, me, player, economy, social, zone } = rig('body-1');
    const standing = installStanding(sim, { economy, social, zone, player } as never);
    const wilds = installWilds(sim, { economy, social, zone, player } as never, standing);
    const s = sim.world.settlements[0], b = player.body()!;
    const man = createPerson(sim.state, sim.rng('t'), { culture: s.culture, sex: 'm', age: 30, day: 0, settlement: 0, settlementName: s.name, house: 0 as never, career: 'outlaw', stage: 1, tier: 1, estate: 'free' });
    const purse = me.money, bag = hero.save()!.bag.length;
    sim.events.emit('slain', { victim: man.id, killer: pid, elite: false, x: b.x + 1, z: b.z });
    // nothing jumps out of him
    expect(me.money).toBe(purse);
    expect(hero.save()!.bag.length).toBe(bag);
    const thing = wilds.near(b.x, b.z, 2).find((t) => t.kind === 'body')!;
    expect(thing.label).toContain(man.first);
    const opt = sim.actions.list(pid, { kind: 'item', id: thing.id }).find((o) => o.id === 'wilds.search')!;
    expect(opt).toBeTruthy();
    expect(hero.searchBody!(man.id)).toBeInstanceOf(Array);
    wilds.things.searched(wilds.things.body(thing.id)!);
    expect(wilds.near(b.x, b.z, 2).some((t) => t.kind === 'body')).toBe(false);
  });
});

describe('made to order', () => {
  it('every pattern has a bill of real goods, laid down plain stuff first', () => {
    for (const cls of ['knight', 'archer', 'thief'] as const) for (const tier of ['village', 'town', 'city'] as const) {
      const list = patterns(cls, 8, { craft: 'blades', tier, make: 1, best: 1.2, great: false } as never, 3, 5, () => undefined, 1);
      expect(list.length, `${cls} ${tier}`).toBeGreaterThanOrEqual(5);
      for (const p of list) { expect(billOf(itemDef(p.def)!)).toEqual(p.bill); expect(p.fee).toBeGreaterThan(0); expect(['common', 'uncommon', 'rare']).toContain(itemDef(p.def)!.rarity); }
    }
    for (const s of Object.values(STUFF)) for (const [g] of s.goods) expect(GOODS[g], g).toBeTruthy();
    const bag: Record<string, number> = { leather: 1, hide: 3 };
    const count = (g: string): number => bag[g] ?? 0;
    expect(have(count, 'leather')).toBe(4);
    layDown(count, (g, n) => { bag[g] -= n; }, 'leather', 2);
    expect(bag).toEqual({ leather: 0, hide: 2 });
  });

  it('old gear comes apart into stuff', () => {
    expect(scrapOf('knight_hauberk.3').find((x) => x.good === 'iron')!.n).toBeGreaterThan(1);
  });
});
