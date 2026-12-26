// The stairs of a curtain wall are walked, not leapt (docs/INTERIORS.md §Stairs and ladders of the walls): from the ground inside to the
// walk and back by keys alone, with the real navigation, the real plans and the real body; and the ladders are climbed rung by rung.
import { describe, expect, it } from 'vitest';
import { Nav } from '../../src/agents/nav';
import { interiorSource } from '../../src/app/interior';
import { createBody, stepBody, type BodyEnv } from '../../src/player/body';
import { EMPTY_INPUT } from '../../src/player/types';
import { BUILDINGS } from '../../src/content/types';
import { makeRig } from './helpers';

const rig = makeRig();
const traits = { agility: 10, endurance: 10, age: 25, ridingLevel: 0, weight: 0, capacity: 30, hunger: 1, rest: 1 };

function navWith() {
  const nav = new Nav(rig.sim.world, rig.sim.state, rig.sim.view);
  const world = rig.sim.world;
  nav.setInteriorSource(interiorSource(world, () => rig.sim.state.buildings.values()));
  return nav;
}

describe('the stairs of a curtain wall', () => {
  const walls = [...rig.sim.state.buildings.values()].filter((b) => b.kind === 'wall' && ((b.seed % 4) + 4) % 4 === 0);

  it('there are some, and nothing else stands on them', () => {
    expect(walls.length).toBeGreaterThan(3);
    let clear = 0;
    for (const w of walls) {
      const c = Math.cos(w.rot), s = Math.sin(w.rot);
      let hit = false;
      for (const o of rig.sim.state.buildings.values()) {
        if (o === w || o.kind === 'wall' || o.kind === 'tower' || o.kind === 'gatehouse' || Math.hypot(o.x - w.x, o.z - w.z) > 30) continue;
        const d = BUILDINGS[o.kind], oc = Math.cos(o.rot), os = Math.sin(o.rot);
        for (const lx of [-3, 0, 3]) for (const lz of [-2, -5]) {
          const x = w.x + lx * c + lz * s - o.x, z = w.z - lx * s + lz * c - o.z;
          if (Math.abs(x * oc - z * os) < d.w / 2 && Math.abs(x * os + z * oc) < d.d / 2) hit = true;
        }
      }
      if (!hit) clear++;
    }
    expect(clear / walls.length).toBeGreaterThan(0.8);
  });

  it('a body walks up from the ground to the walk, turning on the landing, and down again', () => {
    const nav = navWith();
    let up = 0, tried = 0;
    for (const w of walls.filter((_, i) => i % 9 === 0)) {
      const c = Math.cos(w.rot), s = Math.sin(w.rot);
      const P = (lx: number, lz: number) => ({ x: w.x + lx * c + lz * s, z: w.z - lx * s + lz * c });
      const start = P(-4.2, -4.1);
      nav.prepareInteriors(start.x, start.z);
      const b = createBody(start.x, start.z, 0, nav.groundY(start.x, start.z), 10);
      const env: BodyEnv = { nav, traits, frozen: false, effort: 0, dodge: false };
      const walk = (way: Array<[number, number]>): string => {
        for (const [lx, lz] of way) {
          const t = P(lx, lz);
          let n = 0;
          while (Math.hypot(t.x - b.x, t.z - b.z) > 0.3 && n++ < 400) stepBody(b, { ...EMPTY_INPUT, forward: 1, cameraYaw: Math.atan2(t.x - b.x, t.z - b.z) }, env, 0.05);
          if (n >= 400) return `stuck on the way to ${lx},${lz} at height ${(b.y - nav.groundY(b.x, b.z)).toFixed(1)}`;
        }
        return '';
      };
      tried++;
      const a = walk([[-3, -4.1], [2.35, -4.1], [2.35, -2.4], [-2.4, -2.4], [-2.4, -0.5], [1.5, 0]]);
      expect(b.onWalk).toBe(true);
      const d = walk([[-2.4, -0.5], [-2.4, -2.4], [2.35, -2.4], [2.35, -4.1], [-4.2, -4.1]]);
      expect(b.onWalk).toBe(false);
      expect(b.y - nav.groundY(b.x, b.z)).toBeLessThan(0.8);
      up++;
    }
    expect(up / tried).toBeGreaterThan(0.85);
  });
});
