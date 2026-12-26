// Cities at war (src/sim/wilds/fronts.ts): who is at odds, the works at the gates, the fight before one, and what the wardens ask.
import { describe, expect, it } from 'vitest';
import { Fronts, type FrontSave } from '../../src/sim/wilds/fronts';
import { Gates } from '../../src/sim/wilds/gates';
import { installStanding } from '../../src/sim/standing';
import { newSim } from './helpers';

function rig() {
  const sim = newSim({ preset: 'small' });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  (sim.state.run as { hero?: object }).hero = { cls: 'knight' };
  const two = sim.world.settlements.filter((s) => s.id !== me.settlement).slice(0, 2);
  two.forEach((s, i) => {
    const q = s as { kind: string; kingdom: number; walls: unknown; gates: unknown; x: number; z: number; radius: number };
    q.kind = 'city'; q.kingdom = i; q.radius = 200;
    q.walls = [{ x: s.x - 200, z: s.z - 200 }, { x: s.x + 200, z: s.z - 200 }, { x: s.x + 200, z: s.z + 200 }, { x: s.x - 200, z: s.z + 200 }];
    q.gates = [{ x: s.x, z: s.z + 200 }];
  });
  for (const s of sim.world.settlements) if (!two.includes(s) && (s.kind === 'city' || s.kind === 'town')) (s as { kind: string }).kind = 'village';
  const agents = new Map<number, { x: number; z: number; personId: number }>(), fights: Array<{ sides: Array<{ faction: string; people: number[] }> }> = [], said: string[] = [];
  const body = { x: two[0].x, z: two[0].z + 300, yaw: 0 };
  let on = false;
  const nav = { walkable: () => true, nearestWalkable: () => true, works: [] as unknown[] };
  const zone = { nav, agent: (id: number) => agents.get(id), summon: (id: number, x: number, z: number) => { agents.set(id, { x, z, personId: id }); return true; }, dismiss: (id: number) => { agents.delete(id); }, command: () => true, say: () => {} };
  (sim.services as Record<string, unknown>).combat = { isFighting: (id: number) => on && fights.some((f) => f.sides.some((s) => s.people.includes(id))), engage: (sides: never) => { fights.push({ sides }); on = true; return fights.length; }, fightOf: () => 0 };
  (sim.services as Record<string, unknown>).military = undefined;
  sim.world.waterSurfaceAt = () => null;
  const deps = { zone, player: { body: () => body, mounted: () => false } } as never;
  const standing = installStanding(sim, { mounted: () => false } as never);
  const d: FrontSave = { wars: [], next: 0, fought: {}, told: [] };
  const f = new Fronts(sim, deps, () => d, () => {}, (_k, t) => { said.push(t); });
  return { sim, me, a: two[0], b: two[1], d, f, body, agents, fights, said, deps, standing, zone, end: () => { on = false; } };
}

describe('cities at war', () => {
  it('sets two places of different crowns against each other, lays stakes at their gates, and lets it burn out', () => {
    const r = rig();
    r.d.fought[r.a.id] = r.d.fought[r.b.id] = r.sim.absDay;
    r.f.step(0.5);
    expect(r.d.wars).toHaveLength(1);
    expect(r.f.foeOf(r.a.id)?.id).toBe(r.b.id);
    expect(r.said.some((t) => /at war/.test(t))).toBe(true);
    expect(r.f.props().filter((p) => p.kind === 'barricade').length).toBeGreaterThanOrEqual(8);
    expect(r.zone.nav.works.length).toBeGreaterThanOrEqual(8);
    // a way is left through each row, wide enough for a cart
    r.d.wars[0].until = r.sim.absDay - 1; r.d.next = r.sim.absDay + 99;
    r.f.tick();
    expect(r.f.foeOf(r.a.id)).toBeNull();
    expect(r.f.props()).toHaveLength(0);
  });

  it('brings the other side before the gate, and pays him who stood with the city', () => {
    const r = rig();
    r.f.tick();
    const g = { x: r.a.x, z: r.a.z + 200, yaw: 0 };
    expect(r.f.begin(r.a, r.b, g)).toBe(true);
    const f = r.f.fight()!;
    expect(r.fights[0].sides.map((s) => s.people.length)).toEqual([f.theirs.length, f.ours.length]);
    const opts: Array<{ id: string }> = [];
    r.body.x = f.x; r.body.z = f.z + 50;
    r.f.list({ kind: 'self' } as never, opts as never);
    expect(opts.map((o) => o.id)).toEqual(['wilds.stand']);
    (f as { joined: boolean }).joined = true;
    for (const id of f.theirs) r.sim.state.persons.get(id)!.health.hp = 0;
    r.end();
    const had = r.me.money;
    r.f.step(0.5);
    expect(r.me.money).toBeGreaterThan(had);
    expect(r.standing.of(r.a.id)).toBeGreaterThan(10);
  });

  it('does not let a stranger in on the levy alone, but for his word, or silver', () => {
    const r = rig();
    r.f.tick();
    const gates = new Gates(r.sim, r.deps, r.standing, () => {});
    gates.fronts = r.f;
    r.me.money = 500;
    r.body.z = r.a.z + 212;
    for (let i = 0; i < 8; i++) gates.step(0.3);
    const m = gates.meeting()!;
    expect(m.options.map((o) => o.id)).toEqual(['word', 'spy', 'leave']);
    expect(gates.answer('spy').ok).toBe(true);
    expect(r.me.money).toBeLessThan(500);
    expect(r.standing.toll(r.a.id)?.paid).toBe(true);
    // one they know is only asked the levy
    r.standing.change(r.a.id, 60, 'a friend', 0.5);
    expect(r.f.strict(r.a.id)).toBeNull();
  });
});
