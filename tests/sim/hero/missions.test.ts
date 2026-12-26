// The relief of a town and the lord taken in his own hall (src/sim/hero/missions.ts).
import { describe, expect, it } from 'vitest';
import { newSim } from '../helpers';
import { FakeZone } from '../../player/fakes';
import type * as C from '../../../src/sim/hero/campaign';
import * as MI from '../../../src/sim/hero/missions';
import * as SK from '../../../src/sim/hero/stroke';
import type { HeroSave, HeroTask } from '../../../src/sim/hero/types';

interface Fight { id: number; sides: Array<{ faction: string; people: number[] }>; reason?: string }

function rig(seed: string, level = 14) {
  const sim = newSim({ seed });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const d = { v: 1, person: me.id, cls: 'knight', level, home: me.settlement, liege: 0, foes: [], tasks: [], sites: [], renown: 0, retinue: [] } as unknown as HeroSave;
  const zone = new FakeZone();
  zone.enableSummons();
  const summon = zone.summon!;
  zone.summon = (id, x, z, yaw, o) => { summon(id, x, z, yaw, o); if (!zone.agent(id)) zone.addAgent(id, x, z); };
  const told: string[] = [], fights: Fight[] = [], got: HeroTask[] = [], lost: HeroTask[] = [], taken: number[] = [];
  let foreign = 77;
  const H: C.HeroCore = {
    sim, get day() { return sim.absDay; }, data: () => d, me: () => me, notify: (_k, t) => { told.push(t); }, gainXp: () => {}, touch: () => {},
    houseOfPerson: () => 0, levelAt: () => 8, foreignHouseOf: () => foreign,
  };
  sim.services.military = { occupy: (sid: number) => { taken.push(sid); foreign = 0; } } as never;
  const fightOf = (id: number): Fight | undefined => fights.find((f) => f.sides.some((s) => s.people.includes(id)));
  const P: MI.MissionPorts = {
    H, zone: zone as never,
    combat: {
      engage: (sides, o) => { fights.push({ id: fights.length + 1, sides: sides.map((s) => ({ faction: s.faction, people: [...s.people] })), reason: o?.reason }); return fights.length; },
      isFighting: (id) => !!fightOf(id), fightOf: (id) => fightOf(id)?.id ?? 0,
      joinAlly: (id, ally) => { const s = fightOf(ally)?.sides.find((q) => q.people.includes(ally)); if (!s) return false; s.people.push(id); return true; },
      disperse: (id) => { const i = fights.findIndex((f) => f.id === id); if (i >= 0) fights.splice(i, 1); },
    },
    at: { x: 0, y: 0, z: 0, yaw: 0 }, mounted: true, band: [], standing: () => {}, done: (t) => got.push(t), failed: (t) => { t.state = 'failed'; lost.push(t); },
  };
  /** Puts a fighter down for good. */
  const down = (id: number): void => { for (const f of fights) for (const s of f.sides) s.people = s.people.filter((q) => q !== id); sim.state.persons.get(id)!.health.hp = 0.05; };
  return { sim, me, d, zone, H, P, told, fights, got, lost, taken, down };
}

describe('sent to the relief of a place', () => {
  it('riders are lent, the fight is on when he comes, he joins the side of the place, and saving it is the end of it', () => {
    const t = rig('relief-a');
    const s = t.sim.world.settlements.find((q) => q.kind === 'village')!;
    const task = MI.reliefTask(t.H, 0, s, 0);
    t.P.at = { x: s.x + s.radius + 700, y: 0, z: s.z, yaw: 0 };
    MI.missionTick(t.P, task);
    expect(task.ms!.riders).toHaveLength(MI.RELIEF_RIDERS);
    for (const id of task.ms!.riders!) expect(t.zone.agent(id)).toBeTruthy();
    expect(t.fights).toHaveLength(0);
    t.P.at.x = s.x + s.radius + 40;
    MI.missionTick(t.P, task);
    expect(task.ms!.stage).toBe('on');
    expect(t.fights).toHaveLength(1);
    const [raiders, watch] = t.fights[0].sides;
    expect(raiders.people.length).toBeGreaterThan(watch.people.length - 1);
    t.P.at = { x: task.ms!.x! + 20, y: 0, z: task.ms!.z!, yaw: 0 };
    for (const id of task.ms!.riders!) { const a = t.zone.agent(id)!; a.x = t.P.at.x + 6; a.z = t.P.at.z; }
    MI.missionTick(t.P, task);
    expect(watch.people).toContain(t.me.id);
    expect(watch.people).toEqual(expect.arrayContaining(task.ms!.riders!));
    for (const id of [...task.ms!.foes]) t.down(id);
    MI.missionTick(t.P, task);
    expect(task.have).toBe(1);
    expect(t.got).toEqual([task]);
    MI.missionEnd(t.P, task);
    expect(task.ms!.riders).toHaveLength(0);
  });

  it('a rider left behind is not in the fight till he has come up', () => {
    const t = rig('relief-c');
    const s = t.sim.world.settlements.find((q) => q.kind === 'village')!;
    const task = MI.reliefTask(t.H, 0, s, 0);
    t.P.at = { x: s.x + s.radius + 40, y: 0, z: s.z, yaw: 0 };
    MI.missionTick(t.P, task);
    MI.missionTick(t.P, task);
    const m = task.ms!, slow = m.riders![2];
    t.P.at = { x: m.x! + 20, y: 0, z: m.z!, yaw: 0 };
    for (const id of m.riders!) { const a = t.zone.agent(id)!; a.x = t.P.at.x + 6; a.z = t.P.at.z; }
    t.zone.agent(slow)!.x = t.P.at.x + 90;
    MI.missionTick(t.P, task);
    const watch = t.fights[0].sides[1];
    expect(watch.people).toEqual(expect.arrayContaining(m.riders!.filter((id) => id !== slow)));
    expect(watch.people).not.toContain(slow);
    t.zone.agent(slow)!.x = t.P.at.x + 20;
    MI.missionTick(t.P, task);
    expect(watch.people).toContain(slow);
  });

  it('come too late, or turned away in sight of it, it is lost', () => {
    const t = rig('relief-b');
    const s = t.sim.world.settlements.find((q) => q.kind === 'village')!;
    const late = MI.reliefTask(t.H, 0, s, 0);
    late.dueDay = Math.floor(t.sim.absDay) - 3;
    t.P.at = { x: s.x + 3000, y: 0, z: s.z, yaw: 0 };
    MI.missionTick(t.P, late);
    expect(t.lost).toEqual([late]);
    const left = MI.reliefTask(t.H, 0, s, 0);
    t.P.at.x = s.x + 60;
    MI.missionTick(t.P, left);
    t.P.at.x = s.x + 2000;
    MI.missionTick(t.P, left);
    expect(left.ms!.stage).toBe('lost');
  });
});

describe('the lord in his hall', () => {
  function hall(seed: string) {
    const t = rig(seed);
    const s = t.sim.world.settlements.find((q) => MI.seatOf(t.sim, q.id) && q.kind !== 'abbey')!;
    const b = MI.seatOf(t.sim, s.id)!;
    const task = MI.throneTask(t.H, 0, s)!;
    t.P.at = { x: b.x + 60, y: 0, z: b.z, yaw: 0 };
    return { ...t, s, b, task };
  }

  it('he sits among his guards; beaten, the place changes hands', () => {
    const t = hall('throne-a');
    MI.missionTick(t.P, t.task);
    const m = t.task.ms!;
    expect(m.foes.length).toBeGreaterThanOrEqual(3);
    expect(m.foes).toContain(m.lord);
    for (const id of m.foes) expect(t.zone.agent(id)).toBeTruthy();
    expect(t.fights).toHaveLength(0);
    const seat = t.zone.agent(m.lord!)!;
    t.P.at = { x: seat.x + 5, y: 0, z: seat.z, yaw: 0 };
    MI.missionTick(t.P, t.task);
    expect(m.stage).toBe('on');
    expect(t.fights[0].reason).toBe('throne');
    expect(t.fights[0].sides[1].people).toContain(m.lord);
    t.down(m.lord!);
    MI.missionTick(t.P, t.task);
    expect(m.stage).toBe('won');
    expect(t.taken).toEqual([t.s.id]);
    expect(t.got).toEqual([t.task]);
  });

  it('the men of the place are called in to him though they are about their own day in the yard; beaten there, he is thrown out', () => {
    const t = hall('throne-c');
    MI.missionTick(t.P, t.task);
    const m = t.task.ms!;
    const seat = { ...t.zone.agent(m.lord!)! };
    const guard = m.foes.find((id) => id !== m.lord)!;
    // he has wandered off on his own business: back to his place by the seat
    const a = t.zone.agent(guard)!;
    for (const id of m.foes) t.zone.agent(id)!.control = 'script';
    a.x = seat.x + 45; a.control = 'ai';
    let called = 0;
    const was = t.zone.summon!;
    t.zone.summon = (id, x, z, yaw, o) => { called = id; const g = t.zone.agent(id); if (g) { g.x = x; g.z = z; g.control = 'script'; } else was(id, x, z, yaw, o); };
    MI.missionTick(t.P, t.task);
    expect(called).toBe(guard);
    expect(Math.hypot(a.x - seat.x, a.z - seat.z)).toBeLessThan(12);
    for (const id of m.foes) t.zone.agent(id)!.control = 'script';
    let out: { x: number; z: number } | null = null;
    t.P.castOut = (x, z) => { out = { x, z }; };
    t.P.at = { x: seat.x + 5, y: 0, z: seat.z, yaw: 0 };
    MI.missionTick(t.P, t.task);
    expect(m.stage).toBe('on');
    // it goes ill: the fight is over and the lord is whole
    (t.zone.nav as { doorOf?: unknown }).doorOf = () => ({ x: t.b.x, z: t.b.z + 9, yaw: 0 });
    t.fights.length = 0;
    MI.missionTick(t.P, t.task);
    expect(m.stage).toBe('go');
    expect(out).toBeTruthy();
    expect(t.told.at(-1)).toMatch(/throw you down before the door/);
    expect(t.lost).toHaveLength(0);
  });

  it('getting away is no failure: the men put down stay down, and tried often enough they send the keys', () => {
    const t = hall('throne-b');
    const m = t.task.ms!;
    let tries = 0;
    while (m.stage !== 'won' && tries < 8) {
      m.since = 0;
      t.P.at = { x: t.b.x + 60, y: 0, z: t.b.z, yaw: 0 };
      MI.missionTick(t.P, t.task);
      const seat = t.zone.agent(m.lord!)!;
      t.P.at = { x: seat.x + 5, y: 0, z: seat.z, yaw: 0 };
      MI.missionTick(t.P, t.task);
      expect(m.stage).toBe('on');
      const guard = m.foes.find((id) => id !== m.lord && t.sim.state.persons.get(id)!.health.hp > 0.2);
      const n = m.foes.length;
      if (guard) t.down(guard);
      // out of the door and away
      t.fights.length = 0;
      t.P.at = { x: t.b.x + 200, y: 0, z: t.b.z, yaw: 0 };
      MI.missionTick(t.P, t.task);
      if (guard) expect(m.foes.length).toBe(n - 1);
      tries++;
    }
    expect(m.stage).toBe('won');
    expect(tries).toBeGreaterThan(1);
    expect(tries).toBeLessThan(6);
    expect(t.lost).toHaveLength(0);
  });
});

describe('his first city, from under its floor', () => {
  it('drain, cells, armory, stair, court and hall, and the city is his lord\'s', () => {
    const t = rig('stroke-a', 10);
    const home = t.sim.state.persons.get(t.sim.state.run.playerId)!.settlement;
    t.d.liege = t.sim.state.residentsOf(home).find((p) => p.id !== t.me.id)!.id;
    const s = t.sim.world.settlements.find((q) => SK.strokable(t.H, q.id));
    expect(s, 'no city').toBeTruthy();
    if (!s) return;
    expect(SK.firstCity(t.H, s.id)).toBe(true);
    const task = SK.strokeTask(t.H, t.d.liege, s)!, m = task.ms!;
    let at: { kind: 'dungeon' | 'sewer'; sid: number } | null = null, held = 5, armed = false, crowded = 0, relief = 0;
    t.P.below = { where: () => at, crowd: () => { crowded++; }, held: () => held, armed: () => armed, relief: (n) => { relief = n; } };
    const tick = () => MI.missionTick(t.P, task);
    tick(); expect(m.under!.step).toBe('drain');
    at = { kind: 'sewer', sid: s.id }; tick(); expect(m.under!.step).toBe('sewer');
    at = { kind: 'dungeon', sid: s.id }; tick(); expect(m.under!.step).toBe('cells'); expect(crowded).toBe(1);
    armed = false; held = 0; tick(); expect(m.under!.step).toBe('arms');
    armed = true; tick(); expect(m.under!.step).toBe('stair'); expect(relief).toBe(3);
    // up, beside the great door
    const b = MI.seatOf(t.sim, s.id)!;
    at = null; t.P.at = { x: b.x + 20, y: 0, z: b.z, yaw: 0 };
    tick(); expect(m.under!.step).toBe('yard');
    expect(m.under!.yard!.length).toBeGreaterThanOrEqual(4);
    expect(m.stage).toBe('go');
    // carried off, and up again another day: nobody of those is there any more, and another guard turns out
    const first = [...m.under!.yard!], agent = t.zone.agent.bind(t.zone);
    t.fights.length = 0;
    t.P.zone!.agent = ((id: number) => (first.includes(id) ? null : agent(id))) as never;
    tick(); expect(m.under!.step).toBe('stair');
    tick(); expect(m.under!.step).toBe('yard');
    expect(m.under!.yard!.some((id) => first.includes(id))).toBe(false);
    t.P.zone!.agent = agent;
    for (const id of m.under!.yard!) t.down(id);
    t.fights.length = 0;
    tick(); expect(m.under!.step).toBe('hall');
    const lord = m.lord ?? (tick(), m.lord)!, a = t.zone.agent(lord)!;
    t.P.at = { x: a.x + 2, y: a.y, z: a.z, yaw: 0 }; tick(); expect(m.stage).toBe('on');
    t.down(lord); tick();
    expect(m.stage).toBe('won');
    expect(t.taken).toEqual([s.id]);
    expect(t.d.firstCity).toBe(s.id);
    expect(t.d.conquests ?? 0).toBe(0); // (his lord's, and not one of the three that earn him his own)
    expect(SK.firstCity(t.H, s.id)).toBe(false);
  });
});
