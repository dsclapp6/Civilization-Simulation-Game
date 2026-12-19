// Owner's pass (Dec 2026): the hero's home town keeps a livery stable, raised on the hero's first steps if it has none.
import { describe, expect, it } from 'vitest';
import { Simulation } from '../../../src/sim/sim';
import { installSocial } from '../../../src/sim/social';
import { installEconomy } from '../../../src/sim/economy';
import { installTerritory } from '../../../src/sim/territory';
import { installConstruction } from '../../../src/sim/construction';
import { installHero } from '../../../src/sim/hero';
import { NONE } from '../../../src/sim/state';
import { mockGenerator } from '../helpers';
import type { PlayerApi } from '../../../src/player/types';

describe('the livery stable', () => {
  it('stands in the hero’s home town within the first seconds, open to all (no household, no owner)', () => {
    const sim = Simulation.newGame({ seed: 'livery-1', difficulty: 'knight', generateWorld: mockGenerator('small'), start: 'hero', heroClass: 'knight' });
    const social = installSocial(sim);
    const economy = installEconomy(sim, { social });
    const me = sim.state.persons.get(sim.state.run.playerId)!;
    const home = sim.world.settlements[me.settlement];
    const body = { x: home.x + 4, z: home.z + 4, yaw: 0 };
    const player = { body: () => body, placeAt: () => {} } as unknown as PlayerApi;
    const w3 = { economy, social, player };
    installTerritory(sim, w3);
    installConstruction(sim, w3);
    const hero = installHero(sim, w3);
    expect(hero).toBeTruthy();
    for (let i = 0; i < 20 * 20; i++) sim.step(1 / 20);
    const stables = (sim.state.buildingsAt.get(home.id) ?? []).filter((b) => b.kind === 'stable' && b.household === NONE && b.owner === NONE);
    expect(stables.length).toBeGreaterThanOrEqual(1);
    const s = stables[0];
    expect(Math.hypot(s.x - home.x, s.z - home.z)).toBeLessThan(home.radius + 80);
    expect(s.construction).toBeGreaterThanOrEqual(1);
  });
});
