// A lord's door (docs/ROADS.md §At a lord's door): the levy at a gate buys the streets and nothing else; he knocks, is received or is not,
// and his arms hang at the door until he comes out.
import { describe, expect, it } from 'vitest';
import { interiorSource } from '../../../src/app/interior';
import { installAgents } from '../../../src/agents';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installEconomy } from '../../../src/sim/economy';
import { installHero } from '../../../src/sim/hero';
import { installPolitics } from '../../../src/sim/politics';
import { installSocial } from '../../../src/sim/social';
import { installStanding } from '../../../src/sim/standing';
import { installTerritory } from '../../../src/sim/territory';
import { installWilds } from '../../../src/sim/wilds';
import { footing, questionOf } from '../../../src/sim/wilds/question';
import { newSim } from '../helpers';

function rig(seed = 'halls-1') {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social });
  installPolitics(sim, { economy, social }); installTerritory(sim, { economy, social });
  const zone = installAgents(sim, { economy, social }), player = installPlayer(sim, { zone, economy, social });
  zone.nav.setInteriorSource(interiorSource(sim.world, () => sim.state.buildings.values()));
  const combat = installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  const standing = sim.services.standing ?? installStanding(sim, { mounted: () => false } as never);
  const wilds = installWilds(sim, { economy, social, zone, player, combat } as never, standing as never);
  sim.step(0.05);
  const me = sim.state.persons.get(sim.state.run.playerId)!, d = hero.save()!;
  const run = (seconds: number, stop?: () => boolean): void => { for (let t = 0; t < seconds && !stop?.(); t += 0.05) sim.step(0.05); };
  // a lord's house in a place that is not his lord's, and he a stranger there
  const b = [...sim.state.buildings.values()].find((q) => /^(palace|keep_stone|great_hall|manor_house)$/.test(q.kind) && q.construction >= 1 && footing(sim, q.settlement) === 'stranger');
  const stand = (id: number, name: number): void => { d.renown = name; standing.change(id, -standing.of(id), 'test'); };
  /** Before the door of it, outside. */
  const door = (out = 1.6): void => { const q = zone.nav.doorOf(b!.id)!; player.placeAt(q.x + Math.sin(q.yaw) * out, q.z + Math.cos(q.yaw) * out, q.yaw + Math.PI); run(0.6); };
  const main = zone.nav.interiors.placed(b!)!.plan.main;
  return { main, sim, zone, player, hero, standing, wilds, me, d, run, b: b!, stand, door };
}

describe('a lord\'s door', () => {
  it('has a door in it: no lord\'s house stands open to the street', () => {
    const r = rig();
    const all = [...r.sim.state.buildings.values()].filter((q) => /^(palace|keep_stone|great_hall|manor_house)$/.test(q.kind) && q.construction >= 1);
    expect(all.length).toBeGreaterThan(0);
    for (const q of all) { const p = r.zone.nav.interiors.placed(q)!.plan; for (const d of p.doors) if (d.outer) expect(d.open, `${q.kind} ${q.id}`).toBeFalsy(); }
    for (const q of all) if (footing(r.sim, q.settlement) === 'stranger') expect(r.zone.doorBook.lockFor(r.me, q, r.zone.nav.interiors.placed(q)!.plan.main).locked).toBe(true);
  });
  it('is shut to a stranger by day as by night; a name nobody knows is not let in, a known one is, without his arms', () => {
    const r = rig();
    expect(r.b, 'a lord\'s house among strangers').toBeTruthy();
    r.door();
    expect(r.zone.doorBook.lockFor(r.me, r.b, r.main).locked).toBe(true);
    r.stand(r.b.settlement, 0);
    // some day or other they will not have him
    let no = false;
    for (let k = 0; k < 12 && !no; k++) {
      r.sim.state.clock.absDay = Math.floor(r.sim.state.clock.absDay) + 1.5;
      expect(r.wilds.knock!(r.b, 0)!.ok).toBe(true);
      expect(r.wilds.meeting!()!.title).toMatch(/^At the/);
      r.wilds.answer!('name');
      no = !r.wilds.meeting!();
      if (!no) r.wilds.answer!('leave');
    }
    expect(no, 'turned away').toBe(true);
    expect(r.d.racked).toBeUndefined();
    // but a name goes before him
    r.stand(r.b.settlement, 80);
    const arms = { ...r.d.equip }, bag = r.d.bag.length;
    expect(arms.main).toBeDefined();
    r.wilds.knock!(r.b, 0); r.wilds.answer!('name');
    expect(r.wilds.meeting!()!.options.map((o) => o.id)).toEqual(['give', 'leave']);
    r.wilds.answer!('give');
    expect(r.d.racked).toBeTruthy();
    expect(r.d.equip.main).toBeUndefined(); expect(r.d.equip.off).toBeUndefined(); expect(r.d.equip.body).toBe(arms.body);
    expect(Object.keys(r.me.inventory).some((k) => /^(spear|shortbow|arrow)/.test(k))).toBe(false);
    expect(r.zone.doorBook.lockFor(r.me, r.b, r.main).locked).toBe(false);
    // in, and out again: they are his once more
    r.run(1); expect(r.d.racked).toBeTruthy();
    r.d.racked!.been = true;
    r.door(5); r.run(1);
    expect(r.d.racked).toBeUndefined();
    expect(r.d.equip).toEqual(arms); expect(r.d.bag.length).toBe(bag);
    expect(r.zone.doorBook.lockFor(r.me, r.b, r.main).locked).toBe(true);
  });
  it('once they are his enemies nobody hands him anything: he has to come and take it', () => {
    const r = rig();
    r.door(); r.stand(r.b.settlement, 80);
    r.wilds.knock!(r.b, 0); r.wilds.answer!('name'); r.wilds.answer!('give');
    const k = r.d.racked!; k.been = true;
    r.standing.change(r.b.settlement, -100, 'test');
    expect(footing(r.sim, r.b.settlement)).toBe('wanted');
    r.player.placeAt(k.x + 30, k.z, 0); r.run(1);
    expect(r.d.racked).toBeTruthy();
    r.player.placeAt(k.x, k.z, 0); r.run(1);
    expect(r.d.racked).toBeUndefined();
    expect(r.d.equip.main).toBeDefined();
  });
  it('his own lord\'s door is as it was, and a guard at a castle\'s gate cannot be paid', () => {
    const r = rig();
    const home = [...r.sim.state.buildings.values()].find((q) => /^(palace|keep_stone|great_hall|manor_house)$/.test(q.kind) && footing(r.sim, q.settlement) === 'ours');
    if (home) expect(r.wilds.knock!(home, 0)).toBeNull();
    if (home && /manor|great_hall/.test(home.kind)) expect(r.zone.doorBook.lockFor(r.me, home, r.zone.nav.interiors.placed(home)!.plan.main).locked).toBe(false);
    const ask = (where: 'ward' | 'edge') => questionOf(r.sim, { key: 'x', title: '', who: '', settlement: r.b.settlement, where, men: 2, level: 3 }).options.map((o) => o.id);
    expect(ask('ward')).not.toContain('bribe');
    expect(ask('edge')).toContain('bribe');
  });
});
