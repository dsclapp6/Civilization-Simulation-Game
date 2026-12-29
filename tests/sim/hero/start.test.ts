// Where the tale begins: one whole village, with everyone and everything the first act needs in walking distance, and no second place
// up against it that could be taken for half of the same one (sim/run.ts startFaults).
import { describe, expect, it } from 'vitest';
import { newRun, startFaults } from '../../../src/sim/run';
import { generateWorld } from '../../../src/world/generate';

// (the world the game itself makes: app/host.ts)
const WORLD = { highland: true, moreVillages: true, greatCastles: true, famedCities: true, closedWalls: true, greatCities: true, concentric: true, castleLands: true, nearWoods: true, broad: true };

describe('the first village', () => {
  for (const seed of ['1thzm1t1', 'whole-2']) it(`is one place with all of it (${seed})`, () => {
    const { world, state } = newRun({ seed, difficulty: 'knight', start: 'hero', heroClass: 'knight', generateWorld: (s) => generateWorld(s, WORLD) });
    const me = state.persons.get(state.run.playerId)!, home = world.settlements[me.settlement];
    expect(startFaults(state, world, home.id)).toBeLessThan(0.5);
    const kinds = state.buildingsAt.get(home.id)!.filter((b) => Math.hypot(b.x - home.x, b.z - home.z) < 130).map((b) => b.kind as string);
    expect(kinds).toContain('smithy');
    expect(kinds.some((k) => k === 'alehouse' || k === 'tavern')).toBe(true);
    for (const q of world.settlements) if (q.id !== home.id) expect(Math.hypot(q.x - home.x, q.z - home.z) - q.radius - home.radius, q.name).toBeGreaterThan(400);
  });
});
