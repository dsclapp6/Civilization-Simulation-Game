// The two houses of a city (src/sim/wilds/nobles.ts): the page in the street, the brawl by the well, the seal, and what it brings.
import { describe, expect, it } from 'vitest';
import { installStanding } from '../../src/sim/standing';
import { Nobles, type NobleSave } from '../../src/sim/wilds/nobles';
import { newSim } from './helpers';

function rig() {
  const sim = newSim({ preset: 'small', seed: 'nobles' });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  (sim.state.run as { hero?: object }).hero = { cls: 'knight' };
  const s = sim.world.settlements.filter((q) => q.id !== me.settlement && (sim.state.buildingsAt.get(q.id)?.length ?? 0) > 8)[0];
  const c = s as { kind: string; walls: unknown; radius: number };
  c.kind = 'city'; c.radius = 200;
  c.walls = [{ x: s.x - 200, z: s.z - 200 }, { x: s.x + 200, z: s.z - 200 }, { x: s.x + 200, z: s.z + 200 }, { x: s.x - 200, z: s.z + 200 }];
  const list = sim.state.buildingsAt.get(s.id)!;
  const [a, b] = list.filter((q) => q.construction >= 1).slice(0, 2) as Array<{ kind: string; x: number; z: number; id: number; level: number; settlement: number }>;
  for (const q of list) if ((q.kind as string) === 'manor_house' || q.kind === 'townhouse' || q.kind === 'keep_stone' || q.kind === 'palace') (q as { kind: string }).kind = 'cottage';
  a.kind = b.kind = 'manor_house'; a.x = s.x - 90; a.z = s.z; b.x = s.x + 90; b.z = s.z;
  sim.world.settlementAt = (x, z) => (Math.hypot(x - s.x, z - s.z) < 300 ? s : null);
  const agents = new Map<number, { x: number; z: number; personId: number }>(), fights: Array<{ faction: string; people: number[] }[]> = [], told: string[] = [];
  const body = { x: s.x, y: 0, z: s.z - 100, yaw: 0 };
  let on: number[] = [], inside = -1;
  const zone = {
    nav: { walkable: () => true, nearestWalkable: () => true, interiorAt: () => inside }, agent: (id: number) => agents.get(id),
    summon: (id: number, x: number, z: number) => { agents.set(id, { x, z, personId: id }); }, dismiss: (id: number) => { agents.delete(id); }, command: () => true, say: () => {},
  };
  (sim.services as Record<string, unknown>).combat = { isFighting: (id: number) => on.includes(id), engage: (sides: { faction: string; people: number[] }[]) => { fights.push(sides); on = [...on, ...sides.flatMap((q) => q.people)]; return fights.length; }, joinAlly: (id: number) => { on.push(id); return true; } };
  const standing = installStanding(sim, { mounted: () => false } as never);
  const d: NobleSave = { by: {}, served: 0 };
  const n = new Nobles(sim, { zone, player: { body: () => body, mounted: () => false } } as never, standing, () => d, () => {}, (_k, t) => { told.push(t); });
  const run = (sec: number): void => { for (let i = 0; i < sec * 2; i++) n.step(0.5); };
  return { sim, me, s, a, b, d, n, body, agents, fights, told, standing, run, end: () => { on = []; }, enter: (id: number) => { inside = id; } };
}

describe('the two houses of a city', () => {
  it('has two of them with names of their own, and a page finds a stranger in the street', () => {
    const r = rig(), hs = r.n.houses(r.s.id)!;
    expect(hs.map((h) => h.b.id).sort()).toEqual([r.a.id, r.b.id].sort());
    expect(hs[0].name).not.toBe(hs[1].name);
    r.run(24);
    expect(r.agents.size).toBe(1);
    expect(r.n.meeting()).toBeNull();
    const page = [...r.agents.values()][0];
    page.x = r.body.x + 2; page.z = r.body.z;
    r.run(1);
    const m = r.n.meeting()!;
    expect(m.options.map((o) => o.id)).toEqual(['yes', 'other', 'no']);
    expect(m.title).toMatch(/^House /);
    expect(r.n.answer('yes').ok).toBe(true);
    expect(r.n.meeting()).toBeNull();
    expect(r.n.errand()?.e.kind).toBe('brawl');
  });

  it('the brawl: he goes in on the side he gave his word to, and the steward pays him at the door', () => {
    const r = rig(), e = r.n.begin(r.s, 0, 'brawl');
    r.body.x = e.x; r.body.z = e.z - 10;
    r.run(1);
    expect(r.fights[0]).toHaveLength(2);
    expect(r.n.errand()?.e.stage).toBe('on');
    for (const id of r.fights[0][1].people) r.sim.state.persons.get(id)!.health.hp = 0;
    r.end(); r.n.ended('player'); r.run(1);
    expect(r.n.errand()?.e.stage).toBe('back');
    const at = r.n.errand()!, had = r.me.money;
    r.body.x = at.x; r.body.z = at.z; r.run(1);
    expect(r.me.money).toBeGreaterThan(had);
    expect(r.n.served()).toBe(1);
    expect(r.d.by[r.s.id].f).toEqual([1, -1]);
    expect(r.n.errand()).toBeNull();
  });

  it('the seal is taken inside the other house, and nowhere else; three services open the city to him', () => {
    const r = rig(), opts: Array<{ id: string }> = [];
    r.n.begin(r.s, 1, 'seal');
    r.d.by[r.s.id].f = [-2, 2];
    r.n.list({ kind: 'self' } as never, opts as never);
    expect(opts).toHaveLength(0);
    r.enter(r.n.houses(r.s.id)![0].b.id);
    r.n.list({ kind: 'self' } as never, opts as never);
    expect(opts.map((o) => o.id)).toEqual(['wilds.seal']);
    expect(r.n.complete(opts[0] as never)?.ok).toBe(true);
    r.end(); r.enter(-1);
    const at = r.n.errand()!;
    r.body.x = at.x; r.body.z = at.z; r.run(1);
    expect(r.n.free(r.s.id)).toBe(true);
    expect(r.standing.of(r.s.id)).toBeGreaterThan(10);
  });

  it('the letter: they try to take it on the way, and it is done at the door', () => {
    const r = rig(), e = r.n.begin(r.s, 0, 'letter');
    r.body.x = e.x + 40; r.body.z = e.z; r.run(1);
    expect(r.fights).toHaveLength(1);
    expect(r.fights[0][0].people).toEqual([r.me.id]);
    r.end(); r.body.x = e.x + 1; r.run(1);
    expect(r.n.errand()?.e.stage).toBe('back');
  });
});
