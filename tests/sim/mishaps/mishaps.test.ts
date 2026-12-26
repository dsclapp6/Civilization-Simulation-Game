// Cause and effect (docs/WORKSHOPS.md §What gives way, §Fire, §When it goes wrong) on the real continent with the real detail zone: a tree that
// falls on somebody, a line of buckets at a burning house, a tower hewn through with its watch on it, a wall that comes down.
import { beforeAll, describe, expect, it } from 'vitest';
import { installCombat } from '../../../src/combat';
import { leanAt, toppleTime } from '../../../src/core/falls';
import { installHappenings } from '../../../src/sim/happenings';
import { installMishaps, type MishapsRuntime } from '../../../src/sim/mishaps';
import { bucketsFor } from '../../../src/sim/mishaps/firefight';
import { Prio } from '../../../src/sim/mishaps/folk';
import { treeAt } from '../../../src/sim/mishaps/woodmen';
import type { BuildingState } from '../../../src/sim/state';
import type { Settlement } from '../../../src/world/types';
import { makeRig, run, setClock, village, type Rig } from '../../agents/helpers';

let rig: Rig;
let M: MishapsRuntime;
let me: { x: number; y: number; z: number; yaw: number };
let s: Settlement;
const told: string[] = [];

const stand = (x: number, z: number): void => { me.x = x; me.z = z; me.y = rig.world.heightAt(x, z); rig.focus.x = x; rig.focus.z = z; };

beforeAll(() => {
  rig = makeRig();
  const { sim, economy, social, zone, world } = rig;
  setClock(sim, 1, 2, 0.42);
  s = village(world, zone);
  me = { x: s.x, y: 0, z: s.z, yaw: 0 };
  stand(s.x, s.z);
  installCombat(sim, { economy, social, zone });
  if (!sim.services.happenings) installHappenings(sim, { economy, social, zone } as never);
  M = installMishaps(sim, { zone, player: { body: () => me } as never });
  sim.events.on('notify', (e) => told.push(e.text));
  run(sim, 4);
}, 180000);

const people = () => rig.zone.agents().filter((a) => a.visible && a.personId !== rig.sim.state.run.playerId);

describe('what gives way', () => {
  it('goes over slowly at first, then fast, and lies where the sums say', () => {
    const T = toppleTime(10, 1.5);
    expect(T).toBeGreaterThan(3); expect(T).toBeLessThan(7);
    expect(leanAt(T * 0.5, 10, 1.5)).toBeLessThan(0.35);
    expect(leanAt(T + 0.01, 10, 1.5)).toBeCloseTo(1.5, 5);
  });

  it('a felled tree strikes whoever is under it; most look up in time', () => {
    const it0 = treeAt(M.folk, s.x, s.z, 260)!;
    expect(it0).toBeTruthy();
    stand(it0.x - 8, it0.z);
    run(rig.sim, 1);
    // six neighbours stand along where it will lie
    const six = people().slice(0, 8).map((a) => a.personId);
    expect(six.length).toBeGreaterThan(4);
    six.forEach((id, i) => rig.zone.summon(id, it0.x + 2.5 + i * 0.8, it0.z + (i % 2 ? 0.2 : -0.2)));
    const before = six.map((id) => rig.sim.state.persons.get(id)!.health.hp);
    const f = M.fall.tree(it0, 0, Math.PI / 2)!;
    expect(M.falls()).toHaveLength(1);
    expect(rig.sim.view.falls()).toHaveLength(1);
    run(rig.sim, 0.5);
    const ran = six.filter((id) => (M.folk.prioOf(id) as number) === Prio.Evade).length;
    run(rig.sim, f.land);
    const hurt = six.filter((id, i) => { const p = rig.sim.state.persons.get(id)!; return !!p.death || p.health.hp < before[i] || rig.sim.services.combat!.wounds(id).length > 0; });
    console.log('tree', it0.kind, f.h.toFixed(1), 'ran', ran, 'of', six.length, 'hurt', hurt.length, told.slice(-3));
    expect(ran).toBeGreaterThan(0);
    expect(hurt.length).toBeLessThan(six.length);
    // whoever is down has somebody by him
    run(rig.sim, 30);
    expect(M.falls()).toHaveLength(0);
    for (const id of six) rig.zone.dismiss(id);
  }, 60000);

  it('struck square, a man goes down and the nearest run to him', () => {
    stand(s.x, s.z);
    run(rig.sim, 3);
    const a = people().find((q) => people().filter((o) => Math.hypot(o.x - q.x, o.z - q.z) < 25).length > 3 && M.folk.grown(q))!;
    let r = 'unhurt';
    for (let i = 0; i < 12 && r === 'unhurt'; i++) r = M.strike(a.personId, 0.6, 'a falling tree');
    expect(r).not.toBe('unhurt');
    run(rig.sim, 1);
    const come = people().filter((o) => M.folk.prioOf(o.personId) === Prio.Aid).length;
    expect(come).toBeGreaterThan(0);
    expect(told.some((t) => t.includes('a falling tree'))).toBe(true);
    run(rig.sim, 40);
    expect(M.folk.has(a.personId)).toBe(false);
  }, 60000);
});

describe('fire', () => {
  const houses = (): BuildingState[] => (rig.sim.state.buildingsAt.get(s.id) ?? []).filter((b) => (b.kind === 'cottage' || b.kind === 'longhouse' || b.kind === 'hovel') && b.construction >= 1 && !b.onFire && b.damage === 0);

  it('the neighbours come with buckets and put it out', () => {
    const b = houses().sort((p, q) => Math.hypot(p.x - s.x, p.z - s.z) - Math.hypot(q.x - s.x, q.z - s.z))[0];
    stand(b.x + 9, b.z + 9);
    run(rig.sim, 2);
    expect(rig.sim.services.happenings!.setFire!(b.id)).toBe(true);
    let hands = 0, wet = 0, t = 0;
    for (; t < 150 && b.onFire; t++) { run(rig.sim, 1); hands = Math.max(hands, people().filter((o) => M.folk.prioOf(o.personId) === Prio.Fire).length); wet = Math.max(wet, M.fire.water(b.id)); if (t === 20) expect(M.fought(b.id)).toBe(true); }
    console.log('fire', b.kind, 'hands', hands, 'water', wet.toFixed(1), 'of', bucketsFor(b), 'secs', t, 'damage', b.damage, told.slice(-2));
    expect(hands).toBeGreaterThan(4);
    expect(b.onFire).toBe(false);
    expect(b.damage).toBeLessThan(0.9);
    run(rig.sim, 8);
    expect(people().filter((o) => M.folk.prioOf(o.personId) === Prio.Fire)).toHaveLength(0);
  }, 90000);

  it('left alone it falls in, and is a ruin', () => {
    const b = houses()[1];
    stand(b.x + 12, b.z);
    rig.sim.services.happenings!.setFire!(b.id, { burnt: true });
    expect(b.damage).toBeGreaterThan(0.9);
    const f = M.falls().find((q) => q.of === b.kind)!;
    expect(f.how).toBe('crumble');
    expect(M.falling(b.id)).toBe(true);
    run(rig.sim, 6);
    expect(M.falling(b.id)).toBe(false);
  }, 60000);
});

describe('a tower hewn through', () => {
  it('goes over with the men on it', () => {
    const st = rig.sim.state, x = s.x + s.radius + 20;
    const like = [...st.buildings.values()].find((q) => q.settlement === s.id)!;
    const b: BuildingState = { ...like, id: st.nextBuildingId++, plot: -1, kind: 'watchtower', x, z: s.z, rot: 0, level: 1, damage: 0, onFire: false, household: 0 } as BuildingState;
    st.buildings.set(b.id, b); st.buildingsAt.get(s.id)!.push(b); st.touchBuilding(b);
    b.construction = 1;
    stand(b.x - 10, b.z);
    run(rig.sim, 1);
    const a = people().filter((q) => M.folk.grown(q) && !M.folk.has(q.personId))[0], up = rig.world.heightAt(b.x, b.z) + 8.4;
    rig.zone.summon(a.personId, b.x, b.z, 0, { y: up });
    M.building(b.id, 'hewn', { dir: Math.PI / 2 });
    const f = M.fall.views.find((q) => q.building === b)!;
    expect(f.how).toBe('topple');
    // half-way over he is on it still, out to the side and on his way down: he does not stand on air where it was
    run(rig.sim, f.land - 0.45);
    const on = rig.zone.agent(a.personId)!, high = on.y - rig.world.heightAt(b.x, b.z);
    expect(on.x - b.x).toBeGreaterThan(2);
    expect(high).toBeGreaterThan(1);
    expect(high).toBeLessThan(8.2);
    expect(Math.hypot(on.x - b.x, high), 'as far from the foot of it as ever').toBeCloseTo(8.4, 0);
    run(rig.sim, 0.75);
    const q = rig.zone.agent(a.personId);
    if (q) { expect(q.y - rig.world.heightAt(q.x, q.z)).toBeLessThan(1); expect(q.x).toBeGreaterThan(b.x + 3); }
    console.log('tower', f.h, f.land.toFixed(1), told.slice(-2));
  }, 60000);
});

describe('people in the way', () => {
  const st = () => rig.sim.state;
  it('a child left in a burning house is brought out by one of the others, or by the player', () => {
    let b: BuildingState | undefined, who = 0;
    for (const q of st().buildingsAt.get(s.id) ?? []) {
      const hh = q.household ? st().households.get(q.household) : undefined;
      if (!hh || q.onFire || q.damage > 0 || q.construction < 1 || rig.sim.services.happenings!.wouldBurn!(q.id)) continue;
      const kid = hh.members.find((id) => { const p = st().persons.get(id); return p && !p.death && (rig.sim.absDay - p.birthDay) / 48 < 60 && id !== st().run.playerId; });
      if (kid && hh.members.length > 1) { b = q; who = kid; break; }
    }
    stand(b!.x + 10, b!.z + 10);
    run(rig.sim, 3);
    rig.sim.services.happenings!.setFire!(b!.id);
    run(rig.sim, 1);
    // (who is at home when is his own affair: this one is put inside)
    const inside = (M.fire as unknown as { inside: Map<number, { id: number; t: number }> }).inside;
    inside.set(b!.id, { id: who, t: 0 });
    const me0 = st().run.playerId, list = rig.sim.actions.list(me0, { kind: 'building', id: b!.id });
    expect(list.find((o) => o.id === 'fire.rescue')?.enabled).toBe(true);
    expect(list.find((o) => o.id === 'fire.douse')).toBeTruthy();
    (M.fire as unknown as { wet: Map<number, number> }).wet.set(b!.id, -400); // (the fire is not to go out under us)
    for (let i = 0; i < 90 && M.fire.trapped(b!.id); i++) run(rig.sim, 1);
    console.log('rescue', told.slice(-3));
    expect(M.fire.trapped(b!.id)).toBe(0);
    expect(st().persons.get(who)!.death).toBeFalsy();
    expect(rig.zone.agent(who)?.visible).toBe(true);
    rig.sim.services.happenings!.quench!(b!.id);
    run(rig.sim, 15);
  }, 60000);

  it('a galloping horse scatters those in front of it, and rides down the one who does not look', () => {
    stand(s.x, s.z); run(rig.sim, 2);
    const line = people().filter((a) => M.folk.grown(a) && !M.folk.has(a.personId)).slice(0, 10).map((a) => a.personId);
    line.forEach((id, i) => rig.zone.summon(id, s.x + 12 + i * 4, s.z + (i % 2 ? 0.2 : -0.2)));
    (M.street as unknown as { mounted: () => boolean }).mounted = () => true;
    for (let i = 0; i < 100; i++) { me.x += 0.5; rig.sim.step(1 / 20); if (me.x > s.x + 55) break; }
    (M.street as unknown as { mounted: () => boolean }).mounted = () => false;
    const ran = line.filter((id) => M.folk.prioOf(id) === Prio.Evade || Math.abs((rig.zone.agent(id)?.z ?? s.z) - s.z) > 0.8).length;
    console.log('ride', ran, 'of', line.length, told.slice(-2));
    expect(ran).toBeGreaterThan(line.length / 2);
    run(rig.sim, 25);
    for (const id of line) rig.zone.dismiss(id);
  }, 60000);

  it('an accident at work: somebody at something dangerous is hurt, and helped', () => {
    // (the middle of the next morning: nobody hammers through his dinner)
    setClock(rig.sim, 1, 3, 0.42);
    stand(s.x, s.z); run(rig.sim, 3);
    let kind = '';
    const seen = new Set<string>();
    // (among the crews of a town, where there is always a hammer going)
    const town = rig.world.settlements.filter((q) => q.kind === 'town')[0];
    for (const q of (st().buildingsAt.get(town.id) ?? []).filter((o) => ['smithy', 'carpenter', 'stable', 'sawpit', 'lumber_camp', 'warehouse'].includes(o.kind))) {
      stand(q.x + 7, q.z + 7);
      // (they walk between the things they work at now, and it may be the dinner hour: a while at each yard)
      for (let k = 0; k < 14 && !kind; k++) {
        run(rig.sim, 2);
        for (const a of people()) seen.add(`${a.draw.anim}:${rig.zone.whereabouts(a.personId).label}`);
        kind = M.accident!();
      }
      if (kind) break;
    }
    console.log('accident', kind, told.slice(-1), [...seen].filter((q) => q.startsWith('work')).slice(0, 12).join(' | '));
    expect(kind).not.toBe('');
  }, 60000);
});
