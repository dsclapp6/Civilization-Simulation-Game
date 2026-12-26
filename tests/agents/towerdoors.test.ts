// The wall-walk goes on through the towers by their doors (docs/INTERIORS.md): one can walk round a walled place on its walls.
import { describe, expect, it } from 'vitest';
import { Nav } from '../../src/agents/nav';
import { WallWalk } from '../../src/agents/nav/walls';
import { interiorPlan } from '../../src/assets/interiors/plan';
import { interiorSource } from '../../src/app/interior';
import { SIM_DT } from '../../src/core/time';
import { createBody, stepBody } from '../../src/player/body';
import { EMPTY_INPUT } from '../../src/player/types';
import { Simulation } from '../../src/sim/sim';
import { generateWorld } from '../../src/world/generate';

const sim = Simulation.newGame({ seed: 'looks', difficulty: 'knight', start: 'hero', generateWorld: generateWorld as never, worldOptions: { sparse: true, famedCities: true, greatCastles: true, closedWalls: true } as never });
const w = sim.world, st = sim.state;

describe('doors through the towers', () => {
  it('every culture\'s tower has a floor and three doors at the height of the walls beside it', () => {
    for (const c of ['anglo', 'franc', 'teuton', 'norse'] as const) for (const level of [1, 2]) {
      const p = interiorPlan('tower', level, c, 3)!;
      const up = p.doors.filter((d) => d.y > 5);
      expect(up.length, `${c} ${level}`).toBe(3);
      for (const d of up) {
        expect(d.y).toBeCloseTo(level >= 2 ? 9.05 : 7.05, 1);
        expect(p.floors.some((f) => Math.abs(f.y - d.y) < 0.3), `${c} ${level} floor`).toBe(true);
      }
    }
  });

  it('most towers of a ring have a length of wall at two of them', () => {
    const ww = new WallWalk(w, st), all = ww.passesOf(), by = new Map<number, number>();
    for (const q of all) by.set(q.building, (by.get(q.building) ?? 0) + (q.live ? 1 : 0));
    const n = [...by.values()];
    expect(n.length).toBeGreaterThan(20);
    expect(n.filter((k) => k >= 2).length / n.length).toBeGreaterThan(0.8);
  });

  it('a man walks in at one door and out at another, on along the wall', () => {
    const nav = new Nav(w, st, sim.view);
    nav.setInteriorSource(interiorSource(w as never, () => st.buildings.values()));
    nav.interiors.doorShut = () => false;
    const ids = [...new Set(nav.walls.passesOf().filter((q) => q.live).map((q) => q.building))].filter((b) => nav.walls.passesOf(b).filter((q) => q.live).length === 2).slice(0, 12);
    let through = 0;
    for (const id of ids) {
      const [a, z] = nav.walls.passesOf(id).filter((q) => q.live);
      nav.prepareInteriors(a.x, a.z);
      const b = createBody(a.ox + a.nx, a.oz + a.nz, 0, 10, 10);
      b.x = b.px = a.ox + a.nx * 0.6; b.z = b.pz = a.oz + a.nz * 0.6; b.y = b.py = a.oy; b.onWalk = true;
      let was = false;
      for (let i = 0; i < 12 / SIM_DT; i++) {
        const to = was ? { x: z.ox + z.nx * 2, z: z.oz + z.nz * 2 } : { x: a.ix, z: a.iz };
        stepBody(b, { ...EMPTY_INPUT, forward: 1, walk: true, cameraYaw: Math.atan2(to.x - b.x, to.z - b.z) }, { nav, traits: { agility: 10, endurance: 10, age: 25, ridingLevel: 0, weight: 0, capacity: 30, hunger: 1, rest: 1 }, frozen: false, effort: 0, dodge: false }, SIM_DT);
        if (!b.onWalk && nav.interiorAt(b.x, b.z, b.y) === id) was = true;
        if (was && b.onWalk && Math.hypot(b.x - z.ox, b.z - z.oz) < 2.5) { through++; break; }
      }
    }
    expect(ids.length).toBeGreaterThan(6);
    expect(through / ids.length).toBeGreaterThan(0.85);
  });
});
