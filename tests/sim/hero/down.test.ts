// On the ground with the fight over (src/sim/hero/index.ts `lieThere`): a broken leg, or blows that did not quite kill. Nobody is
// left lying there: he is found and carried to where he can mend, once and for one price; or, beaten under a castle, he goes back
// behind its bars.
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../../src/agents';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installEconomy } from '../../../src/sim/economy';
import { installHero } from '../../../src/sim/hero';
import { createPerson } from '../../../src/sim/people';
import { installSocial } from '../../../src/sim/social';
import type { PersonId } from '../../../src/sim/state';
import { newSim } from '../helpers';

const DOWN = 7;

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  const combat = installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  sim.step(0.05);
  const me = sim.state.run.playerId;
  const state = (): number => combat.arena.fighterOf(me)?.st ?? 0;
  const man = (lvl: number): PersonId => {
    const s = sim.world.settlements[0], b = player.body()!;
    const p = createPerson(sim.state, sim.rng('t'), {
      culture: s.culture, sex: 'm', age: 30, day: 0, settlement: 0, settlementName: s.name, house: 0 as never, career: 'man_at_arms', stage: 1, tier: 2, estate: 'free',
    });
    p.flags.camp = true; p.lvl = lvl;
    zone.summon!(p.id, b.x + 3, b.z + 3, 0);
    return p.id;
  };
  const run = (seconds: number, stop?: () => boolean): number => { let t = 0; for (; t < seconds && !stop?.(); t += 0.05) sim.step(0.05); return t; };
  return { sim, zone, player, combat, hero, me, state, man, run };
}

/** Blow on blow until one would have killed him. */
function strikeDown(r: ReturnType<typeof rig>): void {
  let fell = false;
  const off = r.sim.events.on('heroFell', () => { fell = true; });
  for (let i = 0; i < 60 && !fell; i++) r.combat.harm(r.me, 0.9, 'battle');
  off();
  expect(fell).toBe(true);
}

describe('beaten, and not dead of it', () => {
  // (found by the seed: in the first the leg goes at the first blow, in the second he is beaten down without a wound that bleeds)
  it.each(['do-0', 'do-15', 'do-7', 'do-12'])('he does not lie in the road until it heals (%s)', (seed) => {
    const r = rig(seed), foe = r.man(8), b = r.player.body()!;
    r.combat.engage([{ faction: 'player', people: [r.me] }, { faction: 'bandits', people: [foe] }], { at: { x: b.x, z: b.z }, reason: 'story' });
    r.run(20, () => r.state() === DOWN && !r.combat.fightOf!(r.me));
    expect(r.state()).toBe(DOWN);
    expect(r.combat.fallen!(r.me)).not.toBeNull();
    r.run(9);
    expect(r.state()).not.toBe(DOWN);
    expect(r.combat.fallen!(r.me)).toBeNull();
    expect(r.hero.save()!.deaths).toBe(1);
    // and the wounds of that fight do not bring him down again
    r.run(30);
    expect(r.hero.save()!.deaths).toBe(1);
    expect(r.state()).not.toBe(DOWN);
  });

  it('struck down for good with his men still standing: they win it over him, and he is bandaged where he lies', () => {
    const r = rig('do-0'), foe = r.man(8), b = r.player.body()!, friends = [r.man(30), r.man(30), r.man(30)];
    r.combat.engage([{ faction: 'player', people: [r.me, ...friends] }, { faction: 'house:77', people: [foe] }], { at: { x: b.x, z: b.z }, reason: 'story' });
    r.sim.step(0.05);
    const me = r.sim.state.persons.get(r.me)!, purse = me.money, deaths = r.hero.save()!.deaths, x = b.x, z = b.z;
    strikeDown(r);
    r.sim.step(0.05);
    // nobody has carried him off, and the fight goes on
    expect(r.combat.fightOf!(r.me)).toBeGreaterThan(0);
    r.run(39, () => !r.combat.fightOf!(r.me));
    r.run(3);
    const at = r.player.body()!;
    expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(12);
    expect(r.state()).not.toBe(DOWN);
    expect(me.money).toBe(purse);
    expect(r.hero.save()!.deaths).toBe(deaths + 1);
    expect(r.hero.save()!.lastFall).toMatchObject({ pence: 0 });
  });

  it('and with the last of them down, he is carried from the field like any other', () => {
    const r = rig('do-0'), foes = [r.man(38), r.man(38), r.man(38)], b = r.player.body()!, friend = r.man(1);
    r.combat.engage([{ faction: 'player', people: [r.me, friend] }, { faction: 'bandits', people: foes }], { at: { x: b.x, z: b.z }, reason: 'story' });
    r.sim.step(0.05);
    const deaths = r.hero.save()!.deaths, x = b.x, z = b.z;
    strikeDown(r);
    r.run(45, () => r.hero.save()!.deaths > deaths);
    expect(r.hero.save()!.deaths).toBe(deaths + 1);
    const at = r.player.body()!;
    expect(Math.hypot(at.x - x, at.z - z)).toBeGreaterThan(20);
  });

  it('his own side has won it: he is got on his feet, and pays nothing', () => {
    const r = rig('do-0'), foe = r.man(8), b = r.player.body()!, friends = [r.man(30), r.man(30), r.man(30)];
    r.combat.engage([{ faction: 'player', people: [r.me, ...friends] }, { faction: 'bandits', people: [foe] }], { at: { x: b.x, z: b.z }, reason: 'story' });
    r.sim.step(0.05);
    // a leg that will not bear him
    const f = r.combat.arena.fighterOf(r.me)!;
    for (let i = 0; i < 40 && !r.combat.fallen!(r.me); i++) r.combat.harm(r.me, 0.5, 'battle');
    expect(r.combat.fallen!(r.me)).not.toBeNull();
    r.combat.arena.fall(f);
    const deaths = r.hero.save()!.deaths, said: string[] = [];
    r.sim.events.on('notify', (e) => { said.push(e.text); });
    r.run(60, () => !r.combat.fightOf!(r.me));
    r.run(6);
    expect(r.state()).not.toBe(DOWN);
    expect(r.hero.save()!.deaths).toBe(deaths);
    expect(said.some((t) => t.includes('back on your feet'))).toBe(true);
  });

  it.each(['below-3', 'below-4', 'below-5'])('a prisoner who loses to his gaoler is put back behind the bars (%s)', (seed) => {
    const r = rig(seed), below = r.sim.services.below!;
    const s = r.sim.world.settlements.find((q) => (r.sim.state.buildingsAt.get(q.id) ?? []).some((b) => b.kind === 'palace' || b.kind === 'keep_stone'))!;
    expect(r.hero.debug.capture(s.id)).toBe(true);
    r.run(0.3);
    below.answer('up');
    const bars = r.zone.below!.plan.marks!.bars0, w = r.zone.nav.interiors.toWorld(r.zone.below!, bars.x, bars.z, { x: 0, z: 0 });
    r.player.placeAt(w.x, w.z, bars.yaw, r.zone.below!.y);
    const call = r.sim.actions.list(r.me, { kind: 'item', id: 32_000_000_028 }).find((o) => o.id === 'below.call')!;
    r.sim.actions.start(r.me, call);
    r.run(20, () => below.meeting()?.title === 'The gaoler');
    below.answer('anger');
    const bound = () => r.hero.save()!.below!.bound!;
    expect(bound().loose).toBe(true);
    // (he lifts no hand)
    r.run(60, () => !bound().loose);
    expect(bound().loose).toBe(false);
    r.run(4);
    expect(below.inside()).toMatchObject({ kind: 'dungeon', captive: true });
    expect(r.state()).not.toBe(DOWN);
    expect(r.sim.state.persons.get(r.me)!.health.hp).toBeGreaterThan(0.6);
    expect(r.hero.save()!.deaths).toBe(0);
  });
});
