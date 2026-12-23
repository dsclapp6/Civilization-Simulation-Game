// A village taken with the hero's own men (src/sim/hero/seize.ts): its flag comes down and his goes up.
import { describe, expect, it } from 'vitest';
import { milSim } from '../military/helpers';
import { militaryContext } from '../../../src/sim/military';
import { bannerSpots } from '../../../src/sim/banners';
import { armsOfPlace } from '../../../src/sim/heraldry';
import * as C from '../../../src/sim/hero/campaign';
import * as SZ from '../../../src/sim/hero/seize';
import type { HeroSave } from '../../../src/sim/hero/types';

function rig(seed: string) {
  SZ.resetSeize();
  const ctx = milSim({ seed });
  const { sim } = ctx;
  const M = militaryContext(sim);
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const royal = [...sim.state.houses.values()].filter((h) => h.kind === 'royal' && h.heraldry && h.head);
  const s = sim.world.settlements.find((q) => (q.kind === 'village' || q.kind === 'hamlet') && M.realm.root(M.realm.holderOf(q.id)) !== royal[0].id && M.realm.holderOf(q.id)
    && bannerSpots(sim.world, q, sim.state.buildingsAt.get(q.id) ?? []).some((b) => b.form === 'standard'))!;
  const d = { v: 1, person: me.id, cls: 'knight', level: 12, home: me.settlement, liege: royal[0].head, foes: [], tasks: [], sites: [], renown: 0, retinue: [], held: [] } as unknown as HeroSave;
  const told: string[] = [];
  const H: C.HeroCore = {
    sim, get day() { return sim.absDay; }, data: () => d, me: () => me, notify: (_k, t) => { told.push(t); }, gainXp: () => {}, touch: () => {},
    houseOfPerson: () => royal[0].id, levelAt: () => 4, foreignHouseOf: (sid) => M.realm.holderOf(sid),
  };
  me.money = 9000;
  const pole = bannerSpots(sim.world, s, sim.state.buildingsAt.get(s.id) ?? []).find((b) => b.form === 'standard')!;
  const at = { x: pole.x + 1, z: pole.z };
  const fights: number[][] = [];
  const ports: SZ.SeizePorts = {
    H, zone: { agent: () => at }, at,
    combat: { engage: (sides: Array<{ people: number[] }>) => { fights.push(sides.map((q) => q.people.length)); return 42; } } as never,
  };
  return { sim, M, me, s, d, H, ports, told, fights, house: royal[0] };
}

describe('taking a village', () => {
  it('asks for four men of your own at its standard', () => {
    const t = rig('seize-a');
    expect(SZ.villageAt(t.ports)?.sid).toBe(t.s.id);
    expect(SZ.seizeOption(t.ports)!.enabled).toBe(false);
    for (let i = 0; i < SZ.SEIZE_MEN; i++) C.hire(t.H, 'levy');
    expect(SZ.seizeOption(t.ports)!.enabled).toBe(true);
    expect(SZ.seizeOption({ ...t.ports, at: { x: t.s.x + 2000, z: t.s.z } })).toBeNull();
  });

  it('won, the place is held for his lord and every flag in it is his from that moment; lost, nothing changes', () => {
    const t = rig('seize-b');
    for (let i = 0; i < SZ.SEIZE_MEN; i++) C.hire(t.H, 'levy');
    const was = t.M.realm.holderOf(t.s.id);
    const before = t.sim.view.armsAt(t.s.id);
    expect(SZ.seize(t.ports).ok).toBe(true);
    expect(t.fights[0][0]).toBe(SZ.SEIZE_MEN + 1);
    expect(SZ.seizing()).toBe(t.s.id);
    SZ.seizeEnded(t.H, { id: 42, winner: 'house:9' } as never);
    expect(t.M.realm.holderOf(t.s.id)).toBe(was);
    expect(SZ.seize(t.ports).ok).toBe(true);
    const v = t.sim.view.bannersVersion?.() ?? 0;
    SZ.seizeEnded(t.H, { id: 42, winner: 'player', taken: 'garrison' } as never);
    expect(t.M.realm.holderOf(t.s.id)).toBe(t.house.id);
    const arms = armsOfPlace(t.sim.state, t.sim.world, t.s, t.sim.absDay, t.M.realm.holderOf(t.s.id));
    expect([arms.field, arms.charge, arms.pattern]).toEqual([t.house.heraldry!.field, t.house.heraldry!.charge, t.house.heraldry!.pattern]);
    const now = t.sim.view.armsAt(t.s.id);
    expect(now).not.toEqual(before);
    expect([now!.field, now!.charge]).toEqual([t.house.heraldry!.field, t.house.heraldry!.charge]);
    void v;
  });
});
