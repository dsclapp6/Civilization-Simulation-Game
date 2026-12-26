// The garrison (src/sim/wilds/guards.ts), what stands to be hit (src/combat/dummies.ts), and leave for a horse at the gates.
import { describe, expect, it } from 'vitest';
import { Dummies, suits } from '../../src/combat/dummies';
import { Guards } from '../../src/sim/wilds/guards';
import { installStanding } from '../../src/sim/standing';
import type { Shot } from '../../src/combat/projectiles';
import { newSim } from './helpers';

function rig(yaw: number) {
  const sim = newSim({ preset: 'small' });
  const s = sim.world.settlements.find((q) => q.id !== sim.state.persons.get(sim.state.run.playerId)!.settlement)!;
  (s as { kind: string }).kind = 'castle';
  const agents = new Map<number, { x: number; z: number; y: number; yaw: number; personId: number; visible: boolean }>();
  const said: string[] = [], fights: Array<Array<{ faction: string; people: number[] }>> = [];
  const body = { x: s.x, y: 9, z: s.z, yaw: 0, walk: true };
  const posts = [0, 1, 2, 3].map((i) => ({ id: 9000 + i, settlement: s.id, kind: 'wall', x: s.x, z: s.z + 14 + i * 14, y: 9, yaw }));
  const zone = {
    nav: { walls: { passesOf: () => [], posts: () => posts }, walkable: () => true, nearestWalkable: () => false, lineClear: () => true, interiorAt: () => -1, doorOf: () => null },
    agent: (id: number) => agents.get(id), agents: () => [...agents.values()],
    summon: (id: number, x: number, z: number, y: number, o: { y?: number }) => { agents.set(id, { x, z, y: o.y ?? 0, yaw: y, personId: id, visible: true }); return true; },
    dismiss: (id: number) => { agents.delete(id); }, command: () => true, say: (_: number, t: string) => { said.push(t); },
  };
  (sim.services as Record<string, unknown>).combat = { isFighting: () => false, engage: (sides: never) => { fights.push(sides); return fights.length; } };
  // (it is another lord's)
  sim.state.persons.get(sim.state.run.playerId)!.house = 1;
  (sim.services as Record<string, unknown>).territory = { ownerOf: () => ({ house: 2, holder: 0, lord: 0, title: 0 }) };
  (sim.services as Record<string, unknown>).military = undefined; (sim.services as Record<string, unknown>).politics = undefined;
  const g = new Guards(sim, { zone, player: { body: () => body } } as never, () => {});
  return { sim, s, g, body, agents, said, fights };
}

describe('the garrison of a walled place', () => {
  it('mans the wall about him, tells him once to come down, and then comes for him with the bowmen', () => {
    const r = rig(Math.PI);
    r.g.step(0.5);
    expect(r.agents.size).toBeGreaterThanOrEqual(4);
    expect(r.said.filter((t) => /Hold!/.test(t))).toHaveLength(1);
    expect(r.fights).toHaveLength(0);
    for (let i = 0; i < 24 && !r.fights.length; i++) r.g.step(0.5);
    expect(r.said.filter((t) => /Hold!/.test(t))).toHaveLength(1);
    expect(r.fights).toHaveLength(1);
    const men = r.fights[0][1].people.map((id) => r.sim.state.persons.get(id)!.career);
    expect(men).toContain('archer');
    expect(men).toContain('man_at_arms');
  });
  it('lets him alone if he goes down in time', () => {
    const r = rig(Math.PI);
    for (let i = 0; i < 6; i++) r.g.step(0.5);
    r.body.walk = false; r.body.y = 0;
    for (let i = 0; i < 60; i++) r.g.step(0.5);
    expect(r.fights).toHaveLength(0);
  });
  it('a wrong is only seen by one who faces him', () => {
    for (const [yaw, seen] of [[Math.PI, true], [0, false]] as const) {
      const r = rig(yaw);
      r.body.walk = false;
      r.g.step(0.5);
      expect(r.g.wrong('door')).toBe(seen);
      expect(r.fights).toHaveLength(seen ? 1 : 0);
    }
  });
  it('is gone from the books when he is far away', () => {
    const r = rig(Math.PI);
    r.g.step(0.5);
    const ids = [...r.agents.keys()];
    r.body.x += 5000;
    r.g.step(0.5);
    expect(r.agents.size).toBe(0);
    for (const id of ids) expect(r.sim.state.persons.get(id)).toBeUndefined();
  });
});

describe('what stands to be hit', () => {
  const props = [{ id: 1, kind: 'pell', x: 0, z: 1.3, rot: 0, scale: 1 }, { id: 2, kind: 'pell', x: 1.8, z: 1.3, rot: 0, scale: 1 }, { id: 3, kind: 'archery_target', x: 0, z: 20, rot: Math.PI, scale: 1 }];
  const D = () => new Dummies(() => props, () => 0);
  it('a blow finds the one before him, and that one rocks away from it', () => {
    const d = D();
    expect(d.strike(0, 0, 0, 0, 1.6, 0.4, 1)).toBe('pell');
    const [k] = d.drain();
    expect(k.id).toBe(1);
    expect(k.dz).toBeCloseTo(1);
    expect(d.strike(0, 0, 0, Math.PI, 1.6, 0.4, 1)).toBeNull();
    expect(d.drain()).toHaveLength(0);
  });
  it('an arrow stays in the target, and tells how far from the middle it struck', () => {
    const d = D(), s = { x: 0.2, y: 1.0, z: 20.5 } as Shot;
    const m = d.arrow(s, 0.2, 1.0, 18)!;
    expect(m.kind).toBe('archery_target');
    expect(m.off).toBeCloseTo(0.2);
    expect(s.z).toBeCloseTo(19.87);
    expect(d.arrow({ x: 1.2, y: 1, z: 20.5 } as Shot, 1.2, 1, 18)).toBeNull();
  });
  it('each is for its own weapon', () => {
    expect(suits('pell', 'edge')).toBe(true);
    expect(suits('pell', 'bow')).toBe(false);
    expect(suits('scarecrow', 'point')).toBe(true);
    expect(suits('archery_target', 'bow')).toBe(true);
  });
});

describe('a horse at the gate', () => {
  it('needs a permit in a strange city, which runs out', () => {
    const sim = newSim({ preset: 'small' });
    const mine = sim.state.persons.get(sim.state.run.playerId)!.settlement;
    const s = sim.world.settlements.find((q) => q.id !== mine)!;
    Object.assign(s, { kind: 'city', gates: [{ x: s.x, z: s.z, w: 4 }] });
    const st = installStanding(sim, { mounted: () => true } as never);
    const h = st.horse(s.id);
    expect(h.needed).toBe(true);
    expect(h.held).toBe(false);
    expect(h.permit).toBeGreaterThan(h.bribe);
    st.permitHorse(s.id, 0);
    expect(st.horse(s.id).held).toBe(true);
    (sim.state.ext as Record<string, { horse: Record<number, number> }>).standing.horse[s.id] -= 1;
    expect(st.horse(s.id).held).toBe(false);
  });
});
