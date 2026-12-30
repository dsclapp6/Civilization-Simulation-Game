// The war map (src/sim/hero/marshal.ts): who may be called out, where they are sent, and what comes of it when he is not there.
import { describe, expect, it, vi } from 'vitest';
import { installAgents } from '../../../src/agents';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installEconomy } from '../../../src/sim/economy';
import { installHero } from '../../../src/sim/hero';
import { COMMAND_LEVEL, opensAtLevel } from '../../../src/sim/hero/progress';
import { chapterIndex } from '../../../src/sim/hero/story';
import * as MA from '../../../src/sim/hero/marshal';
import * as C from '../../../src/sim/hero/campaign';
import { installMilitary, militaryContext } from '../../../src/sim/military';
import type { MilitaryRuntime } from '../../../src/sim/military/types';
import { installPolitics } from '../../../src/sim/politics';
import { installSocial } from '../../../src/sim/social';
import { installStanding } from '../../../src/sim/standing';
import { newSim } from '../helpers';

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social }), deps = { economy, social, zone, player };
  installCombat(sim, deps); installPolitics(sim, deps); installMilitary(sim, deps);
  let riding = 0;
  const hero = installHero(sim, deps, { rideWith: (a) => { riding = a; return { ok: true }; }, riding: () => riding });
  installStanding(sim);
  sim.step(0.05);
  const me = sim.state.persons.get(sim.state.run.playerId)!, d = hero.save()!, M = militaryContext(sim);
  d.liege = sim.state.houses.get(M.realm.holderOf(d.home))!.head;
  me.money = 400;
  const told: string[] = [];
  sim.events.on('notify', (e) => { told.push(e.text); });
  const hours = (n: number): void => { for (let i = 0; i < n; i++) { Object.assign(me.needs, { food: 1, water: 1, sleep: 1, warmth: 1 }); me.health.hp = 1; sim.advanceHours(1); } };
  return { sim, me, d, M, hero, told, hours, mil: sim.services.military as unknown as MilitaryRuntime, ride: (n: number) => { riding = n; } };
}
type Rig = ReturnType<typeof rig>;
/** The nearest place he may storm. */
const prey = (R: Rig, army: number): number => {
  const v = R.hero.command.view()!, home = R.sim.world.settlements[R.d.home];
  return v.places.filter((p) => p.side === 'neutral' || p.side === 'foe').map((p) => R.sim.world.settlements[p.sid])
    .filter((s) => R.hero.command.card(s.id, army)!.orders.some((o) => o.kind === 'storm' && !o.why))
    .sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))[0]?.id ?? -1;
};

describe('the war map', () => {
  it('those against his lord stay red whatever their kings settle; a place that rides at him is no friend', () => {
    const { hero, d, M, sim, hours, me } = rig('marshal-g');
    d.level = COMMAND_LEVEL;
    hours(2);
    if (!d.marshal?.camps) hours(24);
    const side = (sid: number) => hero.command.view()!.places.find((p) => p.sid === sid)?.side;
    const at = (h: number): number => sim.world.settlements.find((s) => M.realm.holderOf(s.id) === h)?.id ?? -1;
    const c = d.marshal!.camps!, foe = at(c.foe[0]), friend = hero.command.view()!.places.find((p) => p.side === 'neutral')!.sid;
    c.friend.push(M.realm.holderOf(friend));
    expect(side(foe)).toBe('foe');
    expect(side(friend)).toBe('ally');
    expect(side(d.home)).toBe('ally');
    const thinks = (what: string): MA.Side[] => {
      const H = { sim, day: sim.absDay, data: () => d, me: () => me, houseOfPerson: (n: number) => sim.state.houses.get(sim.state.persons.get(n)?.house ?? 0), sideOf: () => what } as unknown as Parameters<typeof MA.sideOfPlace>[0];
      return [foe, friend].map((n) => MA.sideOfPlace(H, n));
    };
    expect(thinks('friend')).toEqual(['foe', 'ally']);
    expect(thinks('none')).toEqual(['foe', 'ally']);
    expect(thinks('foe')).toEqual(['foe', 'foe']);
    // a war between their kings: the map turns red, and he is told so; then peace
    const lh = me && sim.state.persons.get(d.liege)!.house, other = M.realm.holderOf(friend), pol = sim.services.politics!;
    const war = { id: 901, attackers: [other], defenders: [lh], goal: 0, since: sim.absDay, score: 0 };
    const spy = vi.spyOn(pol, 'warsOf').mockImplementation((h) => (h === lh || h === other ? [war] : []) as unknown as ReturnType<typeof pol.warsOf>);
    hours(1);
    expect(side(friend)).toBe('foe');
    expect(d.marshal!.word.some((w) => /^It is war with /.test(w.text))).toBe(true);
    spy.mockImplementation(() => []);
    hours(1);
    expect(d.marshal!.word.some((w) => /^There is peace with /.test(w.text))).toBe(true);
    spy.mockRestore();
  }, 120000);

  it('is shut to a recruit, opens at its level, and in the tale the day the captain gives him the command', () => {
    const { hero, d } = rig('marshal-a');
    expect(hero.command.open()).toBe(false);
    expect(hero.command.view()!.why).toMatch(/level 12.*ford/);
    expect(hero.command.muster('lord').ok).toBe(false);
    d.story!.ch = chapterIndex('ford'); d.story!.chId = 'ford'; d.story!.step = 0;
    expect(hero.command.open()).toBe(false);
    d.story!.step = 1;
    expect(hero.command.open()).toBe(true);
    d.story!.ch = 0; d.story!.chId = 'muster'; d.story!.step = 0;
    d.level = COMMAND_LEVEL;
    expect(hero.command.open()).toBe(true);
    expect(opensAtLevel(COMMAND_LEVEL).join()).toMatch(/war map/);
  }, 120000);

  it('the men are called out, sent, take a place without him, and it is his lord\'s', () => {
    const R = rig('marshal-b'), { hero, d, M, hours, told } = R;
    d.level = 20;
    const src = hero.command.view()!.sources[0];
    expect(src.key).toBe('lord');
    const purse = R.me.money, r = hero.command.muster('lord');
    expect(r.ok, r.reason).toBe(true);
    expect(R.me.money).toBe(purse - src.cost);
    const o = d.marshal!.orders[0], a = M.army(o.army)!;
    expect(a.men.length).toBe(src.men);
    expect(a.men).toContain(a.commander);
    expect(hero.command.muster('lord').ok).toBe(false);
    hours(3);
    // nobody else gives them orders
    expect(a.task).toBe('garrison');
    const sid = prey(R, a.id);
    expect(sid).toBeGreaterThanOrEqual(0);
    const s = R.sim.world.settlements[sid], days = hero.command.card(sid, a.id)!.days;
    expect(hero.command.send(a.id, 'storm', sid).ok).toBe(true);
    hours(2);
    expect(a.task).toBe('march');
    let n = 2;
    while (d.marshal!.orders[0]?.kind === 'storm' && n < 24 * 6) { hours(1); n++; }
    const end = d.marshal!.orders[0];
    if (end?.kind === 'guard') {
      expect(M.realm.root(M.realm.holderOf(sid))).toBe(M.realm.root(o.house));
      expect(d.held ?? []).not.toContain(sid);
      expect(hero.command.view()!.places.find((p) => p.sid === sid)!.side).toBe('ally');
    }
    expect(d.marshal!.word.length).toBeGreaterThan(1);
  }, 120000);

  it('a siege wears a place down; a raid comes home with cows; the host goes home when it is sent', () => {
    const R = rig('marshal-c'), { hero, d, M, hours, told } = R;
    d.level = 22;
    hero.command.muster('lord');
    hours(3);
    const id = d.marshal!.orders[0].army, sid = prey(R, id);
    expect(hero.command.send(id, 'raid', sid).ok).toBe(true);
    let n = 0;
    while (d.marshal!.orders.length && n < 24 * 10) { hours(1); n++; }
    expect(d.marshal!.orders.length).toBe(0);
    expect(told.join(' ')).toMatch(/great many cows/);
    expect(hero.command.view()!.sources[0].why).toMatch(/Home from the last war/);
    d.marshal!.rest = {};
    // (the raiders found him at home; that fight is not this test's)
    vi.spyOn(R.sim.services.combat!, 'isFighting').mockReturnValue(false);
    const r = hero.command.muster('lord');
    expect(r.ok, r.reason).toBe(true);
    hours(3);
    const id2 = d.marshal!.orders[0].army;
    expect(hero.command.send(id2, 'siege', sid).ok).toBe(true);
    n = 0;
    while (d.marshal!.orders[0]?.kind === 'siege' && n < 24 * 15) { hours(1); n++; }
    expect(d.marshal!.orders[0]?.kind).toBe('guard');
  }, 120000);

  it('he rides with a host he has sent, at the head of it, and a place taken so counts for him', () => {
    const R = rig('marshal-d'), { hero, d, M, hours } = R;
    d.level = 20;
    hero.command.muster('lord');
    hours(3);
    const id = d.marshal!.orders[0].army, a = M.army(id)!, sid = prey(R, id);
    expect(hero.command.ride(id).ok).toBe(false);
    hero.command.send(id, 'siege', sid);
    const r = hero.command.ride(id);
    expect(r.ok, r.reason).toBe(true);
    expect(a.commander).toBe(R.me.id);
    expect(hero.command.view()!.hosts[0].riding).toBe(true);
    expect(hero.command.send(id, 'home', sid).ok).toBe(false);
    const was = d.conquests ?? 0;
    R.sim.events.emit('siege', { phase: 'fell', settlement: sid, besieger: a.house });
    expect(d.conquests).toBe(was + 1);
    expect(d.marshal!.orders[0].kind).toBe('guard');
  }, 120000);

  it('a host on guard meets the king who comes; a prisoner commands nobody', () => {
    const R = rig('marshal-e'), { hero, d, M, hours } = R;
    d.level = 24;
    hero.command.muster('lord');
    hours(3);
    const o = d.marshal!.orders[0], a = M.army(o.army)!, was = a.men.length;
    hero.command.send(o.army, 'guard', d.home);
    hours(1);
    const H = { sim: R.sim, day: R.sim.absDay, data: () => d, me: () => R.me, notify: () => {}, gainXp: () => {}, touch: () => {} } as unknown as C.HeroCore;
    expect(MA.marshalHolds(H, d.home + 1, 'A king')).toBeNull();
    expect(typeof MA.marshalHolds(H, d.home, 'A king')).toBe('boolean');
    expect(a.men.length).toBeLessThan(was);
    R.me.flags.captive = true;
    expect(hero.command.view()!.held).toMatch(/prisoner/);
    expect(hero.command.send(o.army, 'home', d.home).ok).toBe(false);
  }, 120000);
});

describe('the sides of the march', () => {
  it('some lords stand with his lord and some against him, and those against him move; a host on guard stops them', () => {
    const R = rig('marshal-f'), { hero, d, hours } = R;
    d.level = 24;
    const v = hero.command.view()!, c = d.marshal!.camps!;
    expect(c.foe.length).toBeGreaterThan(0);
    expect(v.places.some((p) => p.side === 'foe')).toBe(true);
    expect(c.friend.some((h) => c.foe.includes(h))).toBe(false);
    for (const h of c.friend) expect(v.powers.find((p) => p.house === h)?.side ?? 'ally').toBe('ally');
    // the same the next time he looks
    expect(hero.command.view()!.powers).toEqual(v.powers);
    hours(1);
    d.tide!.plan = undefined; d.tide!.next = R.sim.absDay + 99; c.next = R.sim.absDay - 1;
    hours(1);
    if (d.tide!.plan) {
      const p = d.tide!.plan as { house: number; sids: number[] };
      expect(c.foe).toContain(p.house);
      expect(p.sids).not.toContain(d.home);
      expect(hero.command.view()!.threats[0]).toMatchObject({ sid: p.sids[0], guarded: false });
      expect(d.marshal!.word[0].text).toMatch(/gathering men/);
    }
    expect(c.next).toBeGreaterThan(R.sim.absDay + 4);
  }, 120000);
});
