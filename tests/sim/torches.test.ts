// Torches (docs/HERO.md §Fire and light): where they stand, who lights arrows, and what a burning arrow does.
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../src/agents';
import { installCombat } from '../../src/combat';
import { installPlayer } from '../../src/player';
import { BUILDINGS } from '../../src/content/types';
import { isDark } from '../../src/sim/calendar';
import { installEconomy } from '../../src/sim/economy';
import { fireNear } from '../../src/sim/flames';
import { installHero } from '../../src/sim/hero';
import { allItems } from '../../src/sim/hero/catalog';
import { createPerson } from '../../src/sim/people';
import { installSocial } from '../../src/sim/social';
import { torchSpots } from '../../src/sim/torches';
import { generateWorld } from '../../src/world/generate';
import { Ground } from '../../src/world/types';
import { newSim } from './helpers';

const sim0 = newSim({ preset: 'small', seed: 'torch-0', start: 'hero' });

describe('where torches stand', () => {
  it('every place has some, off the road, out of the houses, and the same every time', () => {
    const w = sim0.world;
    for (const s of w.settlements) {
      const b = sim0.state.buildingsAt.get(s.id) ?? [];
      const list = torchSpots(w, s, b);
      expect(list).toEqual(torchSpots(w, s, b));
      if (s.kind === 'village' || s.kind === 'town' || s.kind === 'city') expect(list.length, s.name).toBeGreaterThan(3);
      for (const t of list) {
        if (t.form !== 'post') continue;
        expect([Ground.Road, Ground.Path]).not.toContain(w.groundAt(t.x, t.z));
        for (const q of b) {
          const def = BUILDINGS[q.kind], dx = t.x - q.x, dz = t.z - q.z, c = Math.cos(q.rot), n = Math.sin(q.rot);
          expect(Math.abs(dx * c - dz * n) < def.w / 2 && Math.abs(dx * n + dz * c) < def.d / 2, `${s.name} in a ${q.kind}`).toBe(false);
        }
      }
    }
  });
  it('a great city is lit along its walls and at its gates', () => {
    const w = generateWorld('torch-1', { sparse: true, famedCities: true });
    const s = w.settlements.find((q) => q.gates?.length)!;
    expect(s).toBeTruthy();
    const sim = newSim({ preset: 'small', seed: 'torch-1', start: 'hero' });
    void sim;
    const list = torchSpots(w, s, [{ kind: 'gatehouse', x: s.gates![0].x, z: s.gates![0].z, rot: 0 }, { kind: 'wall', x: s.gates![0].x + 12, z: s.gates![0].z, rot: 0 }]);
    expect(list.filter((t) => t.form === 'basket')).toHaveLength(4);
    expect(list.filter((t) => t.form === 'wall')).toHaveLength(1);
    expect(list.filter((t) => t.form === 'post').length).toBeGreaterThan(15);
  });
});

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  const combat = installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  sim.step(0.05);
  return { sim, zone, player, combat, hero, me: sim.state.run.playerId };
}

describe('fire arrows', () => {
  it('need a bow and a fire; a torch in the hand will do; they are counted off', () => {
    const { sim, hero, me } = rig('torch-2');
    expect(hero.lightArrows!().ok).toBe(false);
    const bow = allItems().find((d) => d.base === 'shortbow' && d.rarity === 'common')!;
    hero.equip(hero.debug.give(bow.id, 1));
    expect(hero.burning!()).toBe(false);
    sim.state.persons.get(me)!.inventory.torch = 1;
    expect(hero.lightTorch!()).toMatchObject({ ok: true });
    expect(hero.torchLit!()).toBe(true);
    expect(sim.state.persons.get(me)!.inventory.torch ?? 0).toBe(0);
    expect(hero.quick!().find((q) => q.id === 'fire:arrows')).toMatchObject({ on: false });
    expect(hero.useQuick!('fire:arrows').ok).toBe(true);
    let n = 0; while (hero.burning!()) n++;
    expect(n).toBe(10);
  });

  it('an archer by a fire lights his own, and whom they find burns until he rolls', () => {
    const { sim, zone, player, combat, me } = rig('torch-3');
    const b = player.body()!;
    sim.services.wilds = { near: () => [], parties: () => [], fires: () => [{ id: 1, x: b.x + 21, z: b.z, tent: 0 }] };
    expect(fireNear(sim, b.x + 20, b.z, 5)).toMatchObject({ what: 'fire' });
    const s = sim.world.settlements[0];
    const ids: number[] = [];
    for (let i = 0; i < 4; i++) {
      const p = createPerson(sim.state, sim.rng('t'), { culture: s.culture, sex: 'm', age: 30, day: 0, settlement: 0, settlementName: s.name, house: 0 as never, career: 'archer', stage: 1, tier: 2, estate: 'free' });
      p.flags.camp = true; p.lvl = 5; p.inventory.longbow = 1; p.inventory.arrow = 30;
      zone.summon!(p.id, b.x + 19 + i, b.z + 3, 0, { main: 'longbow' });
      ids.push(p.id);
    }
    combat.engage([{ faction: 'player', people: [me] }, { faction: 'bandits', people: ids as never }], { at: { x: b.x, z: b.z }, reason: 'test' } as never);
    let lit = false, shots = 0;
    for (let t = 0; t < 14 && !shots; t += 0.05) {
      sim.step(0.05);
      if (ids.some((id) => (combat.arena.fighterOf(id)?.flame ?? 0) > 0)) lit = true;
      shots += combat.arena.env.proj.flying.filter((q) => q.fire).length;
    }
    expect(lit).toBe(true);
    expect(shots).toBeGreaterThan(0);
    const v = combat.arena.fighterOf(ids[0])!;
    v.burn = 4;
    const hp = v.person!.health.hp;
    for (let i = 0; i < 20; i++) sim.step(0.05);
    expect(v.person!.health.hp).toBeLessThan(hp);
    expect(v.person!.death).toBeFalsy();
  });

  it('it is dark after dusk', () => { expect(isDark(10.95)).toBe(true); expect(isDark(10.5)).toBe(false); });
});
