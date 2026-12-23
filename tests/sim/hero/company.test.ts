// Companies for hire and the horn (src/sim/hero/company.ts).
import { describe, expect, it } from 'vitest';
import { newSim } from '../helpers';
import { FakeZone } from '../../player/fakes';
import * as C from '../../../src/sim/hero/campaign';
import * as CO from '../../../src/sim/hero/company';
import type { HeroSave } from '../../../src/sim/hero/types';

function rig(kind: 'village' | 'town' | 'city') {
  const sim = newSim({ seed: `company-${kind}` });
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
    houseOfPerson: () => 0, levelAt: () => 6, foreignHouseOf: () => 0,
  };
  me.money = 5000;
  return { sim, me, s, d, zone, H, told };
}

describe('a company for hire', () => {
  it('a town\'s are bigger than a village\'s, and the same ones all week', () => {
    const v = rig('village'), t = rig('town');
    const a = CO.companyOffers(v.H, v.s.id), b = CO.companyOffers(t.H, t.s.id);
    expect(a.length).toBeGreaterThan(0);
    if (t.s.kind === 'town') expect(b[0].size).toBeGreaterThan(a[0].size);
    expect(CO.companyOffers(v.H, v.s.id)).toEqual(a);
    expect(CO.describeMix({ levy: 3, archer: 1, man_at_arms: 0, knight: 0 })).toBe('3 spearmen, 1 archer');
  });

  it('is paid at once, waits, comes to the horn, is sent off, and goes when its days are out', () => {
    CO.resetHorn();
    const { me, s, d, zone, H, sim, told } = rig('village');
    const o = CO.companyOffers(H, s.id)[0];
    const had = me.money;
    expect(CO.engageCompany(H, s.id, 0).ok).toBe(true);
    expect(me.money).toBe(had - o.price);
    expect(d.company!.men).toHaveLength(o.size);
    expect(CO.engageCompany(H, s.id, 0).ok).toBe(false);
    // waiting: nobody follows him
    expect(CO.followers(H, [])).toHaveLength(0);
    expect(CO.canCall(H, 0)).toBe(true);
    expect(CO.soundHorn(H, 0).ok).toBe(true);
    const at = { x: s.x + s.radius + 80, z: s.z, yaw: 0 };
    let came = false;
    for (let i = 0; i < 20 && !came; i++) came = CO.hornStep(H, 0.5, at, [], zone);
    expect(came).toBe(true);
    for (const id of d.company!.men) {
      const a = zone.agent(id)!;
      expect(Math.hypot(a.x - at.x, a.z - at.z)).toBeGreaterThan(25);
    }
    expect(CO.followers(H, [])).toHaveLength(o.size);
    expect(CO.standDown(H, zone).ok).toBe(true);
    expect(CO.followers(H, [])).toHaveLength(0);
    d.company!.until = sim.absDay - 0.1;
    const people = sim.state.persons.size;
    CO.companyHourly(H, zone);
    expect(d.company).toBeUndefined();
    expect(sim.state.persons.size).toBe(people - o.size);
    expect(told.some((t) => /shoulder their spears/.test(t))).toBe(true);
  });

  it('his own men can be told to wait and called back with the same horn', () => {
    CO.resetHorn();
    const { d, H, zone, s } = rig('village');
    C.hire(H, 'levy'); C.hire(H, 'archer');
    const own = C.aliveRetinue(H);
    expect(own).toHaveLength(2);
    expect(CO.followers(H, own)).toHaveLength(2);
    CO.standDown(H, zone);
    expect(CO.followers(H, own)).toHaveLength(0);
    CO.soundHorn(H, 2);
    for (let i = 0; i < 14; i++) CO.hornStep(H, 0.5, { x: s.x + s.radius + 80, z: s.z, yaw: 1 }, own, zone);
    expect(d.waiting).toBe(false);
    expect(CO.followers(H, own)).toHaveLength(2);
  });
});
