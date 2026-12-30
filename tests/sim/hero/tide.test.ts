// The wars of others (src/sim/hero/tide.ts), fire put by hand, and what is raised again from the ashes (src/sim/happenings/rebuild.ts).
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../../src/agents';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installConstruction } from '../../../src/sim/construction';
import { installEconomy } from '../../../src/sim/economy';
import { installHappenings } from '../../../src/sim/happenings';
import { fireHourly } from '../../../src/sim/happenings/disasters';
import { rebuildDaily } from '../../../src/sim/happenings/rebuild';
import { installHero } from '../../../src/sim/hero';
import type { HeroCore } from '../../../src/sim/hero/campaign';
import * as T from '../../../src/sim/hero/tide';
import { installMilitary } from '../../../src/sim/military';
import { installPolitics } from '../../../src/sim/politics';
import { installSocial } from '../../../src/sim/social';
import { installStanding } from '../../../src/sim/standing';
import { newSim } from '../helpers';

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  const deps = { economy, social, zone, player };
  installCombat(sim, deps);
  installPolitics(sim, deps);
  installMilitary(sim, deps);
  const build = installConstruction(sim, deps), hap = installHappenings(sim, deps);
  const hero = installHero(sim, deps);
  const standing = installStanding(sim);
  sim.step(0.05);
  const me = sim.state.persons.get(sim.state.run.playerId)!, d = hero.save()!;
  const told: string[] = [];
  const H = {
    sim, get day() { return sim.absDay; }, data: () => d, me: () => me, notify: (_k: string, t: string) => { told.push(t); }, touch: () => {}, gainXp: () => {},
    houseOfPerson: (id: number) => sim.state.persons.get(id)?.house ?? 0, levelAt: () => 8, foreignHouseOf: () => 0,
  } as unknown as HeroCore;
  return { sim, me, d, H, told, hero, standing, build, hap, mil: sim.services.military as unknown as { holderOf(s: number): number } };
}

describe('the tide of war', () => {
  it('a king takes a place of another realm: word first, then the letter, his flags, fires, and men after the hero', () => {
    const { sim, H, d, mil } = rig('tide-a');
    const at = { x: sim.world.settlements[d.home].x, z: sim.world.settlements[d.home].z };
    const sent: string[] = [];
    const ports = { at, zone: null, quiet: false, hunt: (from: number, label: string) => { sent.push(`${from}:${label}`); return true; } };
    T.tideHourly(H, ports);
    const t = d.tide!;
    expect(t.next).toBeGreaterThan(sim.absDay + 3);
    t.next = sim.absDay - 0.01;
    T.tideHourly(H, ports);
    expect(t.plan).toBeTruthy();
    expect(t.word[0].text).toMatch(/gathering a host/);
    const plan = { ...t.plan!, sids: t.plan!.sids.slice() };
    expect(plan.sids).not.toContain(d.home);
    for (const s of plan.sids) expect(mil.holderOf(s)).not.toBe(plan.house);
    t.plan!.day = sim.absDay - 0.01;
    T.tideHourly(H, ports);
    for (const s of plan.sids) expect(mil.holderOf(s)).toBe(plan.house);
    expect(t.word[0].text).toMatch(/A rider brings a letter: .* has taken/);
    const hurt = [...sim.state.buildingsAt.get(plan.sids[0])!].filter((b) => b.onFire || b.damage > 0.8);
    expect(hurt.length).toBeGreaterThan(0);
    // a conqueror with a grudge sends men, again and again, until he is gone or has a treaty
    t.foes = [{ house: plan.house, sid: plan.sids[0], by: 'King Hal', until: sim.absDay + 9, next: sim.absDay - 0.1, sent: 0 }];
    T.tideHourly(H, { ...ports, quiet: true });
    expect(sent).toHaveLength(0);
    T.tideHourly(H, ports);
    expect(sent).toEqual([`${plan.sids[0]}:King Hal's men`]);
    expect(t.foes[0].next).toBeGreaterThan(sim.absDay + 1);
    d.treaties = [{ sid: plan.sids[0], kind: 'passage', since: 0, paid: 0 }];
    T.tideHourly(H, ports);
    expect(t.foes).toHaveLength(0);
  });

  it('an attack announced comes in the end though he stays within sight of it, and never while he stands in it', () => {
    const { sim, H, d } = rig('tide-c');
    const s = sim.world.settlements.find((q) => q.id !== d.home)!, house = sim.state.persons.get(d.person)!.house;
    const ports = (off: number) => ({ at: { x: s.x + s.radius + off, z: s.z }, zone: null, quiet: true, hunt: () => false });
    const due = (late: number): void => { T.tideSave(H)!.next = sim.absDay + 90; d.tide!.plan = { house, from: 0, sids: [s.id], day: sim.absDay - late }; };
    due(0.1); T.tideHourly(H, ports(300)); expect(d.tide!.plan).toBeTruthy();
    due(0.6); T.tideHourly(H, ports(-20)); expect(d.tide!.plan).toBeTruthy();
    due(2.1); T.tideHourly(H, ports(-20)); expect(d.tide!.plan).toBeUndefined();
    expect(d.tide!.word[0].text).toMatch(/gone home to think/);
    due(0.6); T.tideHourly(H, ports(300)); expect(d.tide!.plan).toBeUndefined();
    expect(d.tide!.word[0].text).toMatch(/has taken/);
  });

  it('never behind his back: not his own places, not his home, not where he stands', () => {
    const { sim, H, d } = rig('tide-b');
    for (const s of sim.world.settlements.slice(0, 6)) {
      d.held = [s.id];
      const c = T.choose(H, { x: s.x, z: s.z });
      if (c) { expect(c.sids).not.toContain(s.id); expect(c.sids).not.toContain(d.home); }
    }
  });
});

describe('fire and rebuilding', () => {
  it('a torch burns a house down in hours; stone does not burn; the lord who can pay has it raised again by his people, stage by stage', () => {
    const { sim, build, hap, hero, d, standing } = rig('ashes-a');
    const list = [...sim.state.buildings.values()];
    const stone = list.find((b) => b.kind === 'church' || b.kind === 'well')!;
    expect(hap.wouldBurn!(stone.id)).toMatch(/Stone/);
    const lordAt = (sid: number): number => sim.state.houses.get((sim.services.military as unknown as { holderOf(s: number): number }).holderOf(sid))?.head ?? 0;
    const b = list.find((q) => q.kind === 'cottage' && q.settlement !== d.home && q.damage === 0 && lordAt(q.settlement) && !hap.wouldBurn!(q.id))!;
    const was = standing.of(b.settlement);
    expect(hero.arson!(b.id).ok).toBe(true);
    expect(b.onFire).toBe(true);
    expect(standing.of(b.settlement)).toBeLessThanOrEqual(was); // (seen or not)
    for (let i = 0; i < 6 && b.onFire; i++) fireHourly(hap.hap, { hour: 12 } as never);
    expect(b.onFire).toBe(false);
    expect(b.damage).toBeGreaterThan(0.9);
    // everything else there out too, and no money: it stays a black gap
    for (const q of sim.state.buildingsAt.get(b.settlement)!) q.onFire = false;
    const lord = sim.state.persons.get(lordAt(b.settlement))!, hh = sim.state.households.get(lord.household)!;
    const purse = lord.money;
    lord.money = 0;
    for (const m of hh.members) { const p = sim.state.persons.get(m); if (p) p.money = 0; }
    const stores = hh.stores; hh.stores = {};
    rebuildDaily(hap.hap, [b.id]);
    const poor = build.siteOf(b.id);
    lord.money = Math.max(purse, 40_000); hh.stores = { ...stores, timber: 400, planks: 400, straw: 400, nails: 400, stone: 400, clay: 400, thatch: 400 };
    if (!poor) rebuildDaily(hap.hap, [b.id]);
    const site = build.siteOf(b.id)!;
    expect(site).toBeTruthy();
    expect(site.work).toBe('repair');
    const seen: number[] = [];
    for (let day = 0; day < 24 && b.damage + (1 - b.construction) > 0; day++) {
      const me = sim.state.persons.get(sim.state.run.playerId)!; // (a hero eats and drinks, or he does not live to see it built)
      me.needs.hunger = me.needs.thirst = 1;
      sim.advanceDays(1); seen.push(b.construction);
    }
    expect(b.construction).toBe(1); expect(b.damage).toBe(0); expect(seen.some((v) => v < 1)).toBe(true);
  });
});
