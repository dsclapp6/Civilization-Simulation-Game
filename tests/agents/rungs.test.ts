// Every ladder inside every building can be climbed and come down again by the forward key alone, and by the E prompt, however tight its
// corner is (docs/INTERIORS.md §Ladders): the church tower's bell ladders are the tightest there are.
import { describe, expect, it } from 'vitest';
import { Nav } from '../../src/agents/nav';
import { interiorSource } from '../../src/app/interior';
import { createBody, stepBody, takeRung, type BodyEnv, type BodyState } from '../../src/player/body';
import { EMPTY_INPUT } from '../../src/player/types';
import { BUILDINGS, type BuildingKind } from '../../src/content/types';
import { stairEnd } from '../../src/assets/interiors/plan';
import type { BuildingState } from '../../src/sim/state';
import { makeRig } from './helpers';

const rig = makeRig();
const traits = { agility: 10, endurance: 10, age: 25, ridingLevel: 0, weight: 0, capacity: 30, hunger: 1, rest: 1 };
const Y = 500; // (far above the country, which has no say up there)

describe('ladders inside buildings', () => {
  it('go up and down in every kind of building, at every level, in every style', () => {
    const nav = new Nav(rig.sim.world, rig.sim.state, rig.sim.view);
    const src = interiorSource(rig.sim.world, () => rig.sim.state.buildings.values());
    nav.setInteriorSource(src);
    const at = { x: 0, z: 0 };
    const s0 = rig.sim.world.settlements[0];
    nav.nearestWalkable(s0.x + s0.radius + 60, s0.z, 80, at);
    const env: BodyEnv = { nav, traits, frozen: false, effort: 0, dodge: false };
    const bad: string[] = [];
    let n = 0;
    for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) for (const level of [1, 2, 3]) for (const culture of ['anglo', 'franc', 'norse'] as const) for (const seed of [3, 8]) {
      if (level > (BUILDINGS[kind].maxLevel)) continue;
      const plan = src.plan(kind, level, culture, seed);
      if (!plan) continue;
      const ladders = plan.stairs.filter((q) => q.kind === 'ladder');
      if (!ladders.length) continue;
      const rot = 0.7, l = nav.interiors.make2(1, { id: 1, kind, level, culture, seed } as unknown as BuildingState, plan, at.x, Y, at.z, rot);
      nav.interiors.setOnly(l);
      for (const st of ladders) {
        n++;
        const name = `${kind} ${level} ${culture} ${seed} level ${st.from}`;
        const foot = stairEnd(st, 0, 0.7), w = { x: 0, z: 0 };
        nav.interiors.toWorld(l, (foot.x0 + foot.x1) / 2, (foot.z0 + foot.z1) / 2, w);
        nav.interiors.push(w, 0.28, Y + st.y0);
        const up = l.rot + (st.axis === 'x' ? (st.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : st.dir > 0 ? 0 : Math.PI);
        const b: BodyState = createBody(w.x, w.z, up, Y + st.y0, 10);
        // whichever way the view is turned when he walks into it
        const from = { x: b.x, z: b.z };
        for (const side of [1.4, -1.4]) {
          const c = createBody(from.x, from.z, up, Y + st.y0, 10);
          let on = false;
          // straight at it for a moment, and then the view swings round
          for (let t = 0; t < 16 && Math.abs(c.y - Y - st.y1) > 0.3; t += 0.05) { stepBody(c, { ...EMPTY_INPUT, forward: 1, cameraYaw: up + (t < 0.35 ? side * 0.62 : side) }, env, 0.05); on ||= !!c.rung || c.y - Y - st.y0 > 0.2; }
          if (on && Math.abs(c.y - Y - st.y1) > 0.35) bad.push(`${name}: hangs at ${(c.y - Y - st.y0).toFixed(2)} with the view turned ${side}`);
        }
        const go = (yaw: number, to: number, secs = 14): boolean => {
          for (let t = 0; t < secs; t += 0.05) { stepBody(b, { ...EMPTY_INPUT, forward: 1, cameraYaw: yaw }, env, 0.05); if (!b.rung && Math.abs(b.y - Y - to) < 0.3) return true; }
          return false;
        };
        if (!go(up, st.y1)) { bad.push(`${name}: not up (${(b.y - Y).toFixed(2)} of ${st.y1.toFixed(2)})`); continue; }
        // and stands there, free to walk
        for (let i = 0; i < 6; i++) stepBody(b, EMPTY_INPUT, env, 0.05);
        if (Math.abs(b.y - Y - st.y1) > 0.35) { bad.push(`${name}: fell from the head to ${(b.y - Y).toFixed(2)}`); continue; }
        // down by the prompt
        const r = nav.rungNear(b.x, b.z, b.y, 1.35);
        if (!r || r.atFoot) { bad.push(`${name}: no way down at the head`); continue; }
        takeRung(b, r, -1);
        for (let t = 0; t < 14 && b.rung; t += 0.05) stepBody(b, EMPTY_INPUT, env, 0.05);
        for (let i = 0; i < 6; i++) stepBody(b, EMPTY_INPUT, env, 0.05);
        if (b.rung || Math.abs(b.y - Y - st.y0) > 0.35) bad.push(`${name}: not down (${(b.y - Y).toFixed(2)} of ${st.y0.toFixed(2)})`);
      }
    }
    expect(n).toBeGreaterThan(20);
    expect(bad).toEqual([]);
  }, 90000);
});
