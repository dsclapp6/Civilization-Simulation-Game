// A weapon off the racks in the middle of a fight (src/sim/hero/index.ts `equip`, `raidArmoury`): it can be taken in hand while nobody
// is at arm's length, and those who come for the noise are those who could hear it.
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

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  const combat = installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  sim.step(0.05);
  const me = sim.state.run.playerId;
  const man = (off: number): PersonId => {
    const s = sim.world.settlements[0], b = player.body()!;
    const p = createPerson(sim.state, sim.rng('t'), {
      culture: s.culture, sex: 'm', age: 30, day: 0, settlement: 0, settlementName: s.name, house: 0 as never, career: 'man_at_arms', stage: 1, tier: 2, estate: 'free',
    });
    p.flags.camp = true; p.lvl = 5;
    zone.summon!(p.id, b.x + off, b.z, 0);
    return p.id;
  };
  const fight = (foe: PersonId): void => { const b = player.body()!; combat.engage([{ faction: 'player', people: [me] }, { faction: 'bandits', people: [foe] }], { at: { x: b.x, z: b.z }, reason: 'story' }); };
  const run = (seconds: number): void => { for (let t = 0; t < seconds; t += 0.05) sim.step(0.05); };
  const weapon = (): string => combat.arena.fighterOf(me)!.gear.weapon.id;
  return { sim, zone, player, combat, hero, me, man, fight, run, weapon };
}

describe('changing weapons in a fight', () => {
  it('with nobody at arm\'s length the new blade is in his hand in a moment; a coat of mail waits', () => {
    const r = rig('arm-0');
    const axe = r.hero.debug.give('knight_bearded_axe.1', 1), coat = r.hero.debug.give('knight_gambeson.1', 1);
    r.fight(r.man(16));
    r.sim.step(0.05);
    const had = r.weapon();
    expect(r.hero.equip(coat).ok).toBe(false);
    expect(r.hero.equip(axe)).toMatchObject({ ok: true });
    r.run(1.4);
    expect(r.combat.isFighting(r.me)).toBe(true);
    expect(r.weapon()).not.toBe(had);
    expect(r.weapon()).toMatch(/axe/);
  });

  it('with a man on him another blade still comes to hand (the quick menu), but there is no time to change the shield', () => {
    const r = rig('arm-1'), axe = r.hero.debug.give('knight_bearded_axe.1', 1), shield = r.hero.debug.give('knight_heater_shield.1', 1);
    r.fight(r.man(2));
    r.sim.step(0.05);
    const q = r.hero.quick!().find((x) => x.id === `arm:${axe}`)!;
    expect(q).toMatchObject({ group: 'weapon', on: false });
    expect(r.hero.useQuick!(q.id)).toMatchObject({ ok: true });
    expect(r.hero.quick!().find((x) => x.id === `arm:${axe}`)!.on).toBe(true);
    const a = r.hero.equip(shield);
    expect(a.ok).toBe(false);
    expect(a.reason).toContain('on you');
  });
});

describe('whoever hears the lock', () => {
  it.each(['arm-2', 'arm-3', 'arm-4'])('comes from close by (%s)', (seed) => {
    const r = rig(seed), S = r.sim.state;
    // (his own lord's racks are not to be broken open: some other lord's)
    const lord = [...S.persons.values()].find((p) => p.house > 0 && !p.death)!;
    r.hero.save()!.liege = lord.id;
    const none = (): never[] => [];
    r.sim.services.territory = {
      ownerOf: () => ({ house: lord.house + 9000 }), settlementOf: () => -1, landAt: () => null, landsRadius: () => 0, exitFrom: () => null,
      depositAt: () => null, deposits: none, depositsNear: none, resources: none, version: () => 1,
    } as never;
    const raid = (id: number) => r.sim.actions.list(r.me, { kind: 'building', id }).find((q) => q.id === 'hero.raid');
    const b = [...S.buildings.values()].filter((q) => ['barracks', 'keep_stone', 'palace', 'castle_keep', 'motte_keep'].includes(q.kind) && q.construction >= 1).find((q) => raid(q.id));
    expect(b, 'an armoury').toBeTruthy();
    // (on firm ground beside it: a man who slides has stopped working at the lock)
    let still = false;
    for (let k = 0; k < 12 && !still; k++) {
      r.player.placeAt(b!.x + 14 * Math.cos(k / 2), b!.z + 14 * Math.sin(k / 2), 0);
      r.run(0.5);
      const p = r.player.body()!;
      r.run(0.5);
      const q = r.player.body()!;
      still = Math.hypot(p.x - q.x, p.z - q.z) < 0.01 && Math.hypot(q.x - b!.x, q.z - b!.z) < 18;
    }
    const o = raid(b!.id);
    expect(o?.enabled, o?.reason ?? 'no such thing to do here').toBe(true);
    r.sim.actions.start(r.me, o!);
    r.run(o!.seconds + 0.1);
    const at = r.player.body()!;
    const came = r.combat.against!(r.me)?.people ?? [];
    expect(came.length).toBeGreaterThan(0);
    for (const id of came) { const a = r.zone.agent(id)!; expect(Math.hypot(a.x - at.x, a.z - at.z)).toBeLessThan(48); }
    expect(r.hero.save()!.bag.length).toBeGreaterThan(5);
  });
});
