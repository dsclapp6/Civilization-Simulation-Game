// Owner's pass (Dec 2026): the hero's home town keeps a livery stable, raised on the hero's first steps if it has none.
import { describe, expect, it } from 'vitest';
import { Simulation } from '../../../src/sim/sim';
import { installSocial } from '../../../src/sim/social';
import { installEconomy } from '../../../src/sim/economy';
import { installTerritory } from '../../../src/sim/territory';
import { installConstruction } from '../../../src/sim/construction';
import { installHero } from '../../../src/sim/hero';
import { liverySpots } from '../../../src/agents/animals';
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

  const apart = (spots: Array<{ x: number; z: number }>): number => {
    let least = Infinity;
    for (let i = 0; i < spots.length; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z));
    return least;
  };

  it('ties its three horses in a row, each in its own place, on a side with room', () => {
    const b = { x: 100, z: 200, rot: 0.7 };
    const open = liverySpots(b, () => true);
    expect(open).toHaveLength(3);
    expect(apart(open)).toBeGreaterThan(2);
    // the front is built up against: the row moves to another side, still whole
    const front = (x: number, z: number): boolean => (x - b.x) * Math.sin(b.rot) + (z - b.z) * Math.cos(b.rot) > 3;
    const moved = liverySpots(b, (x, z) => !front(x, z));
    expect(moved).toHaveLength(3);
    expect(apart(moved)).toBeGreaterThan(2);
    for (const s of moved) expect(front(s.x, s.z)).toBe(false);
  });

  it('never puts two horses on one spot where there is little room, and none where there is no room', () => {
    const b = { x: 0, z: 0, rot: 0 };
    const tight = liverySpots(b, (x) => x > 0.5);
    expect(tight.length).toBeGreaterThanOrEqual(1);
    if (tight.length > 1) expect(apart(tight)).toBeGreaterThan(1.9);
    expect(liverySpots(b, () => false)).toHaveLength(0);
  });
});
