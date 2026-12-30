// The men at his side, one by one (src/sim/hero/companions.ts): hired from the lord for a week or for good, left behind, called by pigeon.
import { describe, expect, it } from 'vitest';
import { FakeZone } from '../../player/fakes';
import * as C from '../../../src/sim/hero/campaign';
import * as CM from '../../../src/sim/hero/companions';
import * as CO from '../../../src/sim/hero/company';
import { liveryOf } from '../../../src/sim/heraldry';
import type { HeroSave } from '../../../src/sim/hero/types';
import { newSim } from '../helpers';

function rig(kind: 'village' | 'town' | 'city') {
  const sim = newSim({ seed: `companions-${kind}` });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const s = sim.world.settlements.find((q) => q.kind === kind) ?? sim.world.settlements[0];
  const d = {
    v: 1, person: me.id, cls: 'knight', level: 14, home: me.settlement, liege: 0, foes: [], tasks: [], sites: [], renown: 0, retinue: [],
  } as unknown as HeroSave;
  const zone = new FakeZone();
  zone.enableSummons();
  const summon = zone.summon!;
  zone.summon = (id, x, z, yaw, o) => { summon(id, x, z, yaw, o); if (!zone.agent(id)) zone.addAgent(id, x, z); };
  const told: string[] = [];
  const H: C.HeroCore = {
    sim, get day() { return sim.absDay; }, data: () => d, me: () => me, notify: (_k, t) => { told.push(t); }, gainXp: () => {}, touch: () => {},
    houseOfPerson: () => 0, levelAt: () => 8, foreignHouseOf: () => 0,
  };
  me.money = 50_000;
  return { sim, me, s, d, zone, H, told };
}

describe('the lord\'s men', () => {
  it('cost far more for good than for a week; a week ends, and he goes home', () => {
    const { sim, me, zone, d, H, s, told } = rig('city');
    const o = CM.lordOffers(H, s.id);
    expect(o.map((q) => q.kind)).toContain('knight');
    for (const q of o) expect(q.good).toBeGreaterThan(q.week * 8);
    const had = me.money;
    expect(CM.hireMan(H, s.id, 'levy', false).ok).toBe(true);
    expect(me.money).toBe(had - o[0].week);
    expect(CM.hireMan(H, s.id, 'archer', true).ok).toBe(true);
    const [lent, own] = C.aliveRetinue(H);
    // paid beforehand: neither wants a wage
    expect(C.retinueWage(H)).toBe(0);
    // the one wears his lord's colours, the other is nobody's man but the hero's
    const arms = { field: 1, charge: 2, pattern: 0 } as never;
    expect(liveryOf(sim.state, lent, () => arms)).toBe(arms);
    expect(liveryOf(sim.state, own, () => arms)).toBeUndefined();
    d.terms![lent.id] = H.day - 0.01;
    CM.termsHourly(H, zone);
    expect(C.aliveRetinue(H).map((p) => p.id)).toEqual([own.id]);
    expect(told.some((t) => /week is out/.test(t))).toBe(true);
  });
  it('will not follow a nobody, nor a man their town will not drink with', () => {
    const { H, d, s } = rig('town');
    d.level = 1;
    expect(CM.hireMan(H, s.id, 'levy', false).ok).toBe(false);
  });
});

describe('stay, follow, and the pigeon', () => {
  it('one stays where he is told while the other follows; a voice reaches so far and no farther', () => {
    const { H, d, s, zone } = rig('town');
    CM.hireMan(H, s.id, 'levy', true); CM.hireMan(H, s.id, 'archer', true);
    const [a, b] = C.aliveRetinue(H);
    const at = { x: s.x, z: s.z, yaw: 0 };
    C.retinueStep(H, zone as never, at, undefined);
    expect(CM.stay(H, a.id, at, zone).ok).toBe(true);
    expect(CO.followers(H, C.aliveRetinue(H)).map((p) => p.id)).toEqual([b.id]);
    const off = { x: s.x + 2500, z: s.z, yaw: 0 };
    for (const p of [a, b]) zone.dismiss?.(p.id);
    expect(CM.follow(H, a.id, off, zone).ok).toBe(false);
    expect(CM.menView(H, off, zone, 0).men.find((m) => m.id === a.id)!.where).toContain(s.name);
    expect(CM.follow(H, a.id, at, zone).ok).toBe(true);
    expect(CO.followers(H, C.aliveRetinue(H))).toHaveLength(2);
    expect(d.posts![a.id]).toBeUndefined();
  });
  it('the bird and his bread are paid; he comes in his own time, to the hero or to the place named', () => {
    const { H, d, s, zone, sim, me, told } = rig('town');
    CM.hireMan(H, s.id, 'levy', true);
    const [a] = C.aliveRetinue(H);
    CM.stay(H, a.id, { x: s.x, z: s.z, yaw: 0 }, zone);
    const camp = { x: s.x + 1800, z: s.z + 300, yaw: 0 };
    const cost = CM.pigeonCost(H, 'all', 'here', camp, zone), had = me.money;
    expect(cost).toBeGreaterThan(1);
    expect(CM.pigeon(H, 'all', 'here', camp, zone).ok).toBe(true);
    expect(me.money).toBe(had - cost);
    CM.postStep(H, camp, zone);
    expect(d.posts![a.id].state).toBe('road');
    // the farther, the dearer and the longer
    const far = CM.journey(H, a, { x: s.x + 6000, z: s.z }), near = CM.journey(H, a, { x: s.x + 600, z: s.z });
    expect(far.days).toBeGreaterThan(near.days); expect(far.food).toBeGreaterThan(near.food);
    d.posts![a.id].eta = sim.absDay - 0.001;
    CM.postStep(H, camp, zone);
    expect(d.posts![a.id]).toBeUndefined();
    expect(told.some((t) => /has come at your call/.test(t))).toBe(true);
    // to another town: he is there, waiting, when he gets there
    CM.stay(H, a.id, camp, zone);
    const to = sim.world.settlements.find((q) => q.id !== s.id && Math.hypot(q.x - camp.x, q.z - camp.z) > 700)!;
    expect(CM.pigeon(H, 'all', to.id, camp, zone).ok).toBe(true);
    d.posts![a.id].eta = sim.absDay - 0.001;
    CM.postStep(H, camp, zone);
    expect(d.posts![a.id]).toMatchObject({ state: 'stay', sid: to.id });
  });
});

describe('a rare friend', () => {
  it('is one of the people of the place, comes for good, and only once', () => {
    const { d, H, s, told } = rig('town');
    expect(CM.rareFriend(H, s.id, 0)).toBeNull();
    const p = CM.rareFriend(H, s.id, 1)!;
    expect(p.culture).toBe(s.culture);
    expect(p.lvl).toBeGreaterThan(d.level);
    expect(d.sworn).toContain(p.id);
    expect(told.join()).toContain('throws in his lot with you');
    expect(CM.rareFriend(H, s.id, 1)).toBeNull();
  });
});

describe('friends for life, and paid drill', () => {
  it('there are never more than four, and they come up with him', () => {
    const { H, d, s, sim } = rig('town');
    expect(CM.FRIENDS_MAX).toBe(4);
    d.level = 30;
    let n = 0;
    for (let i = 0; i < 60; i++) { sim.advanceDays(1); const p = CM.rareFriend(H, s.id, 1); if (p) { n++; expect(CM.isFriend(H, p.id)).toBe(true); } }
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(4);
    CM.friendsRise(H);
    for (const p of C.aliveRetinue(H).filter((q) => CM.isFriend(H, q.id))) expect(p.lvl).toBeGreaterThanOrEqual(30);
  });
  it('a hired man is made better for money, once a day, and not far past his master', () => {
    const { H, d, s, me, sim } = rig('city');
    expect(CM.hireMan(H, s.id, 'levy', true).ok).toBe(true);
    const p = C.aliveRetinue(H)[0], l0 = p.lvl ?? 1, had = me.money;
    d.level = l0;
    expect(CM.drill(H, p.id).ok).toBe(true);
    expect(p.lvl).toBe(l0 + 1);
    expect(me.money).toBeCloseTo(had - CM.drillPrice(l0));
    expect(CM.drill(H, p.id).ok).toBe(false);
    for (let i = 0; i < 6; i++) { sim.advanceDays(1); CM.drill(H, p.id); }
    expect(p.lvl).toBeLessThanOrEqual(l0 + 3);
  });
});
