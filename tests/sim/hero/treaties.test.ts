// The hero's own horse (mounts.ts), treaties with other places (treaties.ts), and the beginning of the tale in the real game.
import { describe, expect, it } from 'vitest';
import { mockGenerator, newSim } from '../helpers';
import type * as C from '../../../src/sim/hero/campaign';
import { retinueCap } from '../../../src/sim/hero/campaign';
import * as TR from '../../../src/sim/hero/treaties';
import * as MO from '../../../src/sim/hero/mounts';
import type { HeroSave } from '../../../src/sim/hero/types';
import { installHero, type HeroRuntime } from '../../../src/sim/hero';
import { Simulation } from '../../../src/sim/sim';
import { installSocial } from '../../../src/sim/social';
import { installEconomy } from '../../../src/sim/economy';
import { installTerritory } from '../../../src/sim/territory';
import type { PlayerApi } from '../../../src/player/types';

function rig(seed: string, level = 10) {
  const sim = newSim({ seed });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const d = { v: 1, person: me.id, cls: 'knight', level, home: me.settlement, liege: 0, foes: [], tasks: [], nextTask: 1, sites: [], renown: 0, retinue: [], held: [] } as unknown as HeroSave;
  const told: string[] = [];
  let day = 0, war = false;
  const like = new Map<number, number>();
  sim.services.standing = { of: (s: number) => like.get(s) ?? 0, change: (s: number, by: number) => { like.set(s, (like.get(s) ?? 0) + by); } } as never;
  sim.services.politics = { stance: () => (war ? 'war' : 'neutral') } as never;
  const H: C.HeroCore = {
    sim, get day() { return sim.absDay + day; }, data: () => d, me: () => me, notify: (_k, t) => { told.push(t); }, gainXp: () => {}, touch: () => {},
    houseOfPerson: () => 0, levelAt: () => 8, foreignHouseOf: () => 77,
  };
  me.house = 5;
  me.money = 5000;
  return { sim, me, d, H, told, like, skip: (n: number) => { day += n; }, war: (on: boolean) => { war = on; } };
}

describe('treaties', () => {
  it('safe conduct, then trade, then sworn aid: each pays more, and each asks for a better name', () => {
    const t = rig('treaty-a');
    const s = t.sim.world.settlements.find((q) => q.kind === 'village' && q.id !== t.d.home)!;
    const first = TR.nextTreaty(t.H, s.id)!;
    expect(first).toMatchObject({ kind: 'passage', why: null });
    const purse = t.me.money;
    expect(TR.sign(t.H, s.id).ok).toBe(true);
    expect(t.me.money).toBe(purse - first.gift);
    expect(TR.nextTreaty(t.H, s.id)).toMatchObject({ kind: 'trade', why: expect.stringMatching(/Let the ink dry/) });
    t.skip(1.5);
    const trade = TR.nextTreaty(t.H, s.id)!;
    expect(trade.why).toBeNull();
    expect(trade.pays).toBeGreaterThan(first.pays * 2);
    expect(TR.sign(t.H, s.id).ok).toBe(true);
    t.skip(5);
    expect(TR.nextTreaty(t.H, s.id)!.why).toMatch(/do not think well enough/);
    t.like.set(s.id, 30);
    const men = retinueCap(t.H);
    expect(TR.sign(t.H, s.id).ok).toBe(true);
    expect(retinueCap(t.H)).toBe(men + TR.AID_MEN);
    expect(TR.nextTreaty(t.H, s.id)).toBeNull();
    expect(t.d.treaties).toHaveLength(1);
  });

  it('they pay by the day; a war between the lords stops the pay, hatred there tears them up', () => {
    const t = rig('treaty-b');
    const [a, b] = t.sim.world.settlements.filter((q) => q.kind === 'village' && q.id !== t.d.home);
    TR.sign(t.H, a.id); TR.sign(t.H, b.id);
    const day = TR.treatyDay(t.H);
    expect(day).toBeGreaterThan(0);
    expect(TR.treatyView(t.H).map((v) => v.paid).reduce((x, y) => x + y, 0)).toBeCloseTo(day, 1);
    t.war(true);
    expect(TR.treatyDay(t.H)).toBe(0);
    expect(TR.treatyView(t.H).every((v) => v.stopped)).toBe(true);
    t.war(false);
    t.like.set(a.id, -60);
    expect(TR.treatyDay(t.H)).toBeGreaterThan(0);
    expect(t.d.treaties!.map((x) => x.sid)).toEqual([b.id]);
    expect(t.told.some((x) => x.includes('tears up its treaty'))).toBe(true);
    // a place he holds himself has no need of one, nor his own home
    t.d.held = [b.id];
    TR.treatyDay(t.H);
    expect(t.d.treaties).toHaveLength(0);
    expect(TR.treatable(t.H, t.d.home)).toBe(false);
  });

  it('a place he is sworn to sends for him when it is attacked, one call at a time', () => {
    const t = rig('treaty-c');
    const s = t.sim.world.settlements.find((q) => q.kind === 'village' && q.id !== t.d.home)!;
    expect(TR.callOn(t.H, s.id)).toBe(true);
    expect(TR.callOn(t.H, s.id)).toBe(false);
    expect(t.d.tasks[0]).toMatchObject({ what: 'relief', ref: s.id, state: 'active' });
  });
});

describe('his own horse', () => {
  it('a slow one for nothing, and faster, better armored ones for money, where they are to be had', () => {
    const t = rig('horse-a', 25);
    const village = t.sim.world.settlements.find((q) => q.kind === 'village')!, town = t.sim.world.settlements.find((q) => q.kind === 'town')!, city = t.sim.world.settlements.find((q) => q.kind === 'city')!;
    expect(MO.giveHorse(t.H, 0)!.name).toBe('Old Dapple');
    expect(MO.horseOf(t.H)).toMatchObject({ barded: false });
    expect(MO.forSale(t.H, village.id).map((o) => o.kind.tier)).toEqual([1]);
    expect(MO.forSale(t.H, town.id).map((o) => o.kind.tier)).toEqual([1, 2, 3]);
    expect(MO.forSale(t.H, city.id).map((o) => o.kind.tier)).toEqual([1, 2, 3, 4]);
    const slow = MO.horseOf(t.H)!;
    const purse = t.me.money;
    expect(MO.buyHorse(t.H, town.id, 3).ok).toBe(true);
    expect(t.me.money).toBeLessThan(purse);
    const war = MO.horseOf(t.H)!;
    expect(war.speed).toBeGreaterThan(slow.speed);
    expect(war.hp).toBeGreaterThan(slow.hp * 2);
    expect(war.barded).toBe(true);
    // the old one comes off the price, and she is never changed for a worse
    expect(MO.forSale(t.H, city.id)[0].price).toBeLessThan(MO.HORSES[4].price);
    MO.giveHorse(t.H, 1);
    expect(MO.horseOf(t.H)!.tier).toBe(3);
    const hh = t.sim.state.households.get(t.me.household)!;
    expect(Object.entries(hh.stores).filter(([k]) => k.startsWith('horse')).reduce((n, [, v]) => n + v, 0)).toBe(1);
    // two found in his stalls (an older save): one is his, and one comes to the whistle
    hh.stores.horse = 2; MO.giveHorse(t.H, 1);
    expect(Object.entries(hh.stores).filter(([k]) => k.startsWith('horse')).reduce((n, [, v]) => n + v, 0)).toBe(1);
    // money and level are asked for
    t.me.money = 3; expect(MO.buyHorse(t.H, city.id, 4).reason).toMatch(/costs/);
    t.me.money = 9999; t.d.level = 5; expect(MO.buyHorse(t.H, city.id, 4).reason).toMatch(/level 21/);
  });
});

function real(story: boolean) {
  const sim = Simulation.newGame({ seed: 'begin-1', difficulty: 'knight', generateWorld: mockGenerator('small'), start: 'hero', heroClass: 'knight', story });
  const social = installSocial(sim), economy = installEconomy(sim, { social });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const home = sim.world.settlements[me.settlement];
  const body = { x: home.x + 4, z: home.z + 4, yaw: 0 };
  const w3 = { economy, social, player: { body: () => body, placeAt: () => {} } as unknown as PlayerApi };
  installTerritory(sim, w3);
  const hero = installHero(sim, w3) as HeroRuntime;
  for (let i = 0; i < 40; i++) sim.step(1 / 20);
  return { sim, me, home, body, hero };
}

describe('how a run begins', () => {
  it('the tale: a wooden sword; the open world: steel; and a horse in both', () => {
    const t = real(true), o = real(false);
    expect(t.hero.view()!.equip.find((e) => e.slot === 'main')!.item!.name).toBe('Wooden Sword');
    expect(t.me.might!.kit!.look!.weaponTier).toBe(-1);
    expect(t.hero.mount!()!.name).toBe('Old Dapple');
    expect(t.hero.noHorse!()).toBeNull();
    expect(o.hero.view()!.equip.find((e) => e.slot === 'main')!.item!.name).toMatch(/Arming Sword/);
    expect(o.hero.mount!()!.name).toBe('Old Dapple');
    // something to bind a wound with, and it lies on the bar at the foot of the screen, where it can be used
    const bar = o.hero.bar!();
    expect(bar).toHaveLength(6);
    const k = bar.findIndex((b) => b?.id === 'heal:bandage');
    expect(bar[k]!.n).toBe(3);
    o.me.health.hp = 0.5;
    expect(o.hero.useQuick!('heal:bandage').ok).toBe(true);
    expect(o.me.health.hp).toBeGreaterThan(0.6);
    expect(o.hero.bar!()[k]!.n).toBe(2);
    // his own choice of place holds, a thing has one place, and null gives the place back
    o.hero.setBar!(0, 'heal:bandage');
    expect(o.hero.bar!().filter((b) => b?.id === 'heal:bandage')).toHaveLength(1);
    expect(o.hero.bar!()[0]!.id).toBe('heal:bandage');
    // (the weapon that lay there went to the linen's old place)
    expect(o.hero.bar!()[k]!.id).toMatch(/^arm:/);
    o.hero.setBar!(k, null); o.hero.setBar!(0, null);
    expect(o.hero.bar!()[0]!.id).toMatch(/^arm:/);
    expect(o.hero.noHorse!()).toBeNull();
    // she goes down under him: at home for a day
    o.hero.hurtHorse!();
    expect(o.hero.noHorse!()).toMatch(/hurt/);
  });

  it('what he is offered at a forge, a market, a stable and another place\'s hall; what the level of each place is', () => {
    const { sim, me, home, hero } = real(false);
    me.money = 5000;
    const options = (id: number): string[] => sim.actions.list(me.id, { kind: 'building', id }).filter((x) => x.provider === 'hero').map((x) => `${x.id}|${x.label}|${x.preview ?? ''}`);
    const all = [...sim.state.buildings.values()];
    const forge = all.find((b) => b.kind === 'smithy')!;
    expect(options(forge.id).join('\n')).toMatch(/hero\.bazaar\|See what the smith makes\|.*(known|village work)/i);
    // a treaty is made at one house of a place, and never at home
    const elsewhere = sim.world.settlements.filter((s) => s.id !== home.id && (sim.state.buildingsAt.get(s.id) ?? []).length);
    const doors = elsewhere.map((s) => (sim.state.buildingsAt.get(s.id) ?? []).filter((b) => options(b.id).some((x) => x.startsWith('hero.treaty'))).length);
    expect(doors.some((n) => n === 1)).toBe(true);
    expect(doors.every((n) => n <= 1)).toBe(true);
    expect((sim.state.buildingsAt.get(home.id) ?? []).some((b) => options(b.id).some((x) => x.startsWith('hero.treaty')))).toBe(false);
    // the men of a city are harder than the land about it, and a man is weighed against his work
    const city = sim.world.settlements.find((s) => s.kind === 'city');
    if (city) expect(hero.placeLevel!(city.id)).toBeGreaterThan(hero.landLevel!(city.x, city.z));
    expect(hero.beastLevel!(1, home.x, home.z)).toBeLessThanOrEqual(3);
    expect(hero.fit(1)!.is).toBe('fit');
    expect(hero.fit(20)!.is).toBe('beyond');
  });
});
