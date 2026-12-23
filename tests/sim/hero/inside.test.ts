// The ways in (src/sim/hero/inside.ts): up the drain and a gate opened from within; the keys of a castle's own gate.
import { describe, expect, it } from 'vitest';
import { newSim } from '../helpers';
import { FakeZone } from '../../player/fakes';
import type * as C from '../../../src/sim/hero/campaign';
import { soldiersAt } from '../../../src/sim/hero/campaign';
import * as IN from '../../../src/sim/hero/inside';
import * as MI from '../../../src/sim/hero/missions';
import type { HeroSave, HeroTask } from '../../../src/sim/hero/types';

interface Fight { id: number; sides: Array<{ faction: string; people: number[] }>; reason?: string }

function rig(seed: string, level = 14) {
  const sim = newSim({ seed, preset: 'small' });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const d = { v: 1, person: me.id, cls: 'knight', level, home: me.settlement, liege: 0, foes: [], tasks: [], sites: [], renown: 0, retinue: [] } as unknown as HeroSave;
  const zone = new FakeZone();
  zone.enableSummons();
  const summon = zone.summon!;
  zone.summon = (id, x, z, yaw, o) => { summon(id, x, z, yaw, o); if (!zone.agent(id)) zone.addAgent(id, x, z); };
  const gates = new Map<number, boolean | 'shut'>();
  const told: string[] = [], fights: Fight[] = [], got: HeroTask[] = [], lost: HeroTask[] = [], taken: number[] = [];
  let foreign = 77;
  const H: C.HeroCore = {
    sim, get day() { return sim.absDay; }, data: () => d, me: () => me, notify: (_k, t) => { told.push(t); }, gainXp: () => {}, touch: () => {},
    houseOfPerson: () => 0, levelAt: () => 8, foreignHouseOf: () => foreign,
  };
  sim.services.military = { holdGate: (b: number, o: boolean | 'shut') => { gates.set(b, o); }, occupy: (sid: number) => { taken.push(sid); foreign = 0; } } as never;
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
  return { gates, sim, me, d, zone, H, P, told, fights, got, lost, taken, down };
}

/** The city of the little world, with a castle of its own in it: a palace, its gate before it, and the city's gate farther off. */
function city(seed: string, level = 14) {
  const t = rig(seed, level);
  const s = t.sim.world.settlements.find((q) => q.kind === 'city' && q.walls?.length)!;
  const list = t.sim.state.buildingsAt.get(s.id)!;
  const old = list.find((b) => b.kind === 'gatehouse')!;
  const put = (kind: string, x: number, z: number, id: number) => { const b = { ...old, id, kind, x, z, construction: 1 } as typeof old; list.push(b); t.sim.state.buildings.set(id, b); return b; };
  for (const b of [...list]) if (['gatehouse', 'palace', 'keep_stone'].includes(b.kind)) { list.splice(list.indexOf(b), 1); }
  const palace = put('palace', s.x - 20, s.z - 60, 990001), inner = put('gatehouse', s.x - 20, s.z, 990002), outer = put('gatehouse', s.x, s.z + s.radius * 0.8, 990003);
  t.me.might = { ...(t.me.might ?? {}), stealth: 0 } as typeof t.me.might;
  const use = (task: HeroTask, target: { kind: 'person' | 'building'; id: number }, id: string) => {
    const o = IN.insideOptions(t.P, [task], target).find((x) => x.id === id);
    expect(o, id).toBeTruthy();
    expect(o!.enabled ?? true, o!.reason).toBe(true);
    return IN.insideAct(t.P, task, id);
  };
  return { ...t, s, palace, inner, outer, use };
}

describe('the gates opened from inside', () => {
  it('a watch at the gate; past it the bar is lifted, his men run in, and with the garrison beaten the city is taken', () => {
    const t = city('in-a'), task = IN.gatesTask(t.H, 0, t.s)!, m = task.ms!;
    expect(task.what).toBe('gates');
    // out in the fields nothing happens
    t.P.at = { x: t.s.x + t.s.radius + 900, y: 0, z: t.s.z, yaw: 0 };
    MI.missionTick(t.P, task);
    expect(m.foes).toHaveLength(0);
    // up in a street, and on to the gate
    t.P.at = { x: t.outer.x, y: 0, z: t.outer.z - 40, yaw: 0 };
    MI.missionTick(t.P, task);
    expect(m.gate).toBe(t.outer.id);
    expect(m.foes).toHaveLength(4);
    for (const id of m.foes) expect(t.zone.agent(id)).toBeTruthy();
    // they stand before the bar
    t.P.at.z = t.outer.z - 9;
    expect(IN.insideOptions(t.P, [task], { kind: 'building', id: t.outer.id }).find((o) => o.id === 'hero.in.bar')!.enabled).toBe(false);
    expect(t.use(task, { kind: 'person', id: m.foes[0] }, 'hero.in.fight').ok).toBe(true);
    expect(t.fights[0].reason).toBe('gate');
    for (const id of [...m.foes]) t.down(id);
    t.fights.length = 0;
    expect(t.use(task, { kind: 'building', id: t.outer.id }, 'hero.in.bar').ok).toBe(true);
    expect(t.gates.get(t.outer.id)).toBe(true);
    expect(m.stage).toBe('on');
    expect(m.allies!.length).toBeGreaterThanOrEqual(8);
    const f = t.fights[0];
    expect(f.reason).toBe('gates');
    expect(f.sides[0].people).toEqual(expect.arrayContaining([t.me.id, ...m.allies!]));
    expect(f.sides[1].people.length).toBeGreaterThanOrEqual(8);
    for (const id of [...f.sides[1].people]) t.down(id);
    MI.missionTick(t.P, task);
    expect(m.stage).toBe('won');
    expect(t.taken).toEqual([t.s.id]);
    expect(t.got).toEqual([task]);
    expect(t.gates.get(t.outer.id)).toBe(false);
    const raised = [...m.allies!];
    t.fights.length = 0;
    MI.missionEnd(t.P, task);
    for (const id of raised) expect(t.sim.state.persons.has(id)).toBe(false);
  });

  it('the sergeant can be talked away, or not; a stranger who only stands about is challenged', () => {
    let sent = 0, caught = 0;
    for (let k = 0; k < 10; k++) {
      const t = city(`in-w${k}`), task = IN.gatesTask(t.H, 0, t.s)!, m = task.ms!;
      t.d.renown = 60;
      t.P.at = { x: t.outer.x, y: 0, z: t.outer.z - 12, yaw: 0 };
      MI.missionTick(t.P, task);
      if (t.use(task, { kind: 'person', id: m.foes[0] }, 'hero.in.word').ok) {
        sent++;
        expect(m.passed).toBe(true);
        expect(t.fights).toHaveLength(0);
        expect(IN.insideOptions(t.P, [task], { kind: 'building', id: t.outer.id }).find((o) => o.id === 'hero.in.bar')!.enabled).toBe(true);
      } else { caught++; expect(t.fights[0].reason).toBe('gate'); }
    }
    expect(sent).toBeGreaterThan(0);
    expect(caught).toBeGreaterThan(0);
    const t = city('in-s'), task = IN.gatesTask(t.H, 0, t.s)!;
    t.P.at = { x: t.outer.x, y: 0, z: t.outer.z - 9, yaw: 0 };
    for (let i = 0; i < 14 && !t.fights.length; i++) MI.missionTick(t.P, task);
    expect(t.fights).toHaveLength(1);
  });

  it('left to themselves his men are thrown out again, and he may try once more', () => {
    const t = city('in-l'), task = IN.gatesTask(t.H, 0, t.s)!, m = task.ms!;
    t.P.at = { x: t.outer.x, y: 0, z: t.outer.z - 12, yaw: 0 };
    m.passed = true;
    MI.missionTick(t.P, task);
    expect(IN.liftBar(t.P, task).ok).toBe(true);
    t.fights.length = 0;
    t.P.at.z = t.outer.z - 400;
    MI.missionTick(t.P, task);
    expect(m.stage).toBe('go');
    expect(m.tries).toBe(1);
    expect(t.gates.get(t.outer.id)).toBe(false);
  });
});

describe('the keys of the inner gate', () => {
  it('a castle in a city keeps its gate locked; the captain has the keys, and they open it', () => {
    const t = city('key-a'), task = MI.throneTask(t.H, 0, t.s)!, m = task.ms!;
    expect(IN.innerGate(t.sim, t.s.id)?.id).toBe(t.inner.id);
    t.P.at = { x: t.inner.x, y: 0, z: t.inner.z + 40, yaw: 0 };
    MI.missionTick(t.P, task);
    expect(t.gates.get(t.inner.id)).toBe('shut');
    MI.missionTick(t.P, task);
    const k = m.keys!;
    expect(t.zone.agent(k.who)).toBeTruthy();
    expect(MI.missionSpot(t.H, task)!.label).toContain('captain');
    const gate = { kind: 'building' as const, id: t.inner.id };
    expect(IN.insideOptions(t.P, [task], gate).find((o) => o.id === 'hero.in.unlock')!.enabled).toBe(false);
    t.me.money = 1000;
    expect(t.use(task, { kind: 'person', id: k.who }, 'hero.in.buy').ok).toBe(true);
    expect(t.me.money).toBe(1000 - IN.keysPrice(m.level));
    expect(t.use(task, gate, 'hero.in.unlock').ok).toBe(true);
    MI.missionTick(t.P, task);
    expect(t.gates.get(t.inner.id)).toBe(true);
    expect(IN.insideOptions(t.P, [task], gate)).toEqual([]);
  });

  it('they can be cut from his belt, best from behind; a clumsy hand is a fight, and beaten he gives them up', () => {
    let cut = 0, rang = 0;
    for (let i = 0; i < 12; i++) {
      const t = city(`key-c${i}`), task = MI.throneTask(t.H, 0, t.s)!, m = task.ms!;
      t.P.at = { x: t.inner.x, y: 0, z: t.inner.z + 40, yaw: 0 };
      MI.missionTick(t.P, task); MI.missionTick(t.P, task);
      const k = m.keys!, a = t.zone.agent(k.who)!;
      a.yaw = 0;
      t.P.at = { x: a.x, y: 0, z: a.z + 2, yaw: 0 };
      const front = IN.cutOdds(t.P, m);
      t.P.at.z = a.z - 2;
      const back = IN.cutOdds(t.P, m);
      expect(back.behind).toBe(true);
      expect(back.p).toBeGreaterThan(front.p);
      if (t.use(task, { kind: 'person', id: k.who }, 'hero.in.cut').ok) { cut++; expect(k.got).toBe(true); continue; }
      rang++;
      expect(t.fights[0].reason).toBe('keys');
      t.down(k.who);
      t.fights.length = 0;
      MI.missionTick(t.P, task);
      expect(k.got).toBe(true);
    }
    expect(cut).toBeGreaterThan(0);
    expect(rang).toBeGreaterThan(0);
  });
});

describe('whose soldiers they are', () => {
  it('the captain with the keys is not drafted into the king\'s own guard, nor is anyone who only lies in the cells', () => {
    const t = city('keys-c');
    const m: MI.MissionState = { kind: 'throne', sid: t.s.id, level: 12, since: t.sim.absDay, stage: 'go', foes: [], building: t.palace.id };
    t.P.at = { x: t.inner.x, y: 0, z: t.inner.z + 20, yaw: 0 };
    IN.keys(t.P, m, t.s);
    const men = [m.keys!.who, ...m.keys!.men];
    const roll = soldiersAt(t.sim, t.s.id).map((p) => p.id);
    for (const id of men) expect(roll).not.toContain(id);
    // one of the city's own, put behind bars and written up as such, is no soldier of its either
    const p = t.sim.state.residentsOf(t.s.id).find((q) => roll.includes(q.id));
    if (p) { p.flags.camp = true; expect(soldiersAt(t.sim, t.s.id).map((q) => q.id)).not.toContain(p.id); }
  });
});

describe('beforehand', () => {
  it('the bell, the horses and a barrel for the watch: each once, and each makes the rest easier', () => {
    const t = city('pre-a'), task = IN.gatesTask(t.H, 0, t.s)!, m = task.ms!, list = t.sim.state.buildingsAt.get(t.s.id)!;
    const at = (...kinds: string[]) => ({ kind: 'building' as const, id: list.find((b) => kinds.includes(b.kind))!.id });
    t.me.money = 100;
    const word = IN.wordOdds(t.H, m);
    t.use(task, at('church', 'cathedral'), 'hero.in.bell');
    t.use(task, at('tavern', 'alehouse', 'brewhouse'), 'hero.in.ale');
    expect(t.me.money).toBe(55);
    expect(IN.wordOdds(t.H, m)).toBeGreaterThan(word);
    expect(IN.insideOptions(t.P, [task], at('church', 'cathedral')).some((o) => o.id === 'hero.in.bell')).toBe(false);
    m.passed = true;
    t.P.at = { x: t.outer.x, y: 0, z: t.outer.z - 9, yaw: 0 };
    IN.liftBar(t.P, task);
    expect(t.fights[0].sides[1].people.length).toBeLessThanOrEqual(6);
  });
});

describe('beforehand, for the lord in his hall', () => {
  it('the bell and the barrel are worth the trouble; the horses are not offered', () => {
    const t = city('pre-b'), task = MI.throneTask(t.H, 0, t.s)!, list = t.sim.state.buildingsAt.get(t.s.id)!;
    const church = list.find((b) => b.kind === 'church' || b.kind === 'cathedral')!;
    list.push({ ...church, id: 990009, kind: 'stable' }); t.sim.state.buildings.set(990009, list[list.length - 1]);
    const ids = (id: number, q = task) => IN.insideOptions(t.P, [q], { kind: 'building', id }).map((o) => o.id);
    expect(ids(church.id)).toEqual(['hero.in.bell']);
    expect(ids(990009)).toEqual([]);
    expect(ids(990009, IN.gatesTask(t.H, 0, t.s)!)).toEqual(['hero.in.horses']);
  });
});

describe('their armoury', () => {
  it('stands in the barracks and the keeps of other lords, and is bare for a while after', () => {
    const t = city('rack-a'), b = { kind: 'barracks', settlement: t.s.id, construction: 1 };
    expect(IN.rackState(t.H, b, undefined)).toEqual({ ready: true });
    expect(IN.rackState(t.H, { ...b, kind: 'cottage' }, undefined)).toBeNull();
    expect(IN.rackState(t.H, b, { [t.s.id]: t.H.day - 2 })!.ready).toBe(false);
    expect(IN.rackState(t.H, b, { [t.s.id]: t.H.day - IN.RACKS_FULL - 1 })!.ready).toBe(true);
  });
});
