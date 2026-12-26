// Fires, camps by the road and the men who ask questions (docs/ROADS.md §Camps, §Patrols and watchmen).
import { describe, expect, it } from 'vitest';
import type { ActionOption } from '../../src/sim/actions';
import { installStanding } from '../../src/sim/standing';
import { installWilds } from '../../src/sim/wilds';
import { footing, judge, type Asker } from '../../src/sim/wilds/question';
import { combatRig } from '../combat/helpers';

function rig(seed: string) {
  const r = combatRig({ seed, player: true, preset: 'small' });
  const summon = r.zone.summon!;
  r.zone.summon = (id, x, z, yaw, o) => { summon(id, x, z, yaw, o); if (!r.zone.agent(id)) r.zone.addAgent(id, x, z); };
  const standing = installStanding(r.sim);
  const wilds = installWilds(r.sim, { economy: r.economy, social: r.social, zone: r.zone, player: r.player }, standing);
  const me = r.sim.state.persons.get(r.sim.state.run.playerId)!;
  const road = r.sim.world.roads[0].points;
  const at = { x: (road[0].x + road[1].x) / 2, z: (road[0].z + road[1].z) / 2 };
  return { ...r, standing, wilds, me, at };
}
const optionsOf = (r: ReturnType<typeof rig>, target: ActionOption['target']): ActionOption[] => { const out: ActionOption[] = []; r.wilds.camping.list(target, out); return out; };
const run = (r: ReturnType<typeof rig>, o: ActionOption) => r.wilds.camping.complete(r.sim, o, 1)!;

describe('a campfire', () => {
  it('is made of firewood in the open, cooks what is in the pack, and burns out', () => {
    const r = rig('fire1');
    r.player!.placeAt(r.at.x, r.at.z);
    r.me.inventory.firewood = 2; r.me.inventory.meat = 3; r.me.inventory.tent = 1;
    const make = optionsOf(r, { kind: 'self' }).find((o) => o.id === 'wilds.fire')!;
    expect(make.enabled, make.reason).toBe(true);
    expect(run(r, make).ok).toBe(true);
    expect(r.me.inventory.firewood).toBe(1);
    const f = r.wilds.fires!()[0];
    const thing = r.wilds.near(f.x, f.z, 2).find((t) => t.kind === 'fire')!;
    const list = optionsOf(r, { kind: 'item', id: thing.id });
    const roast = list.find((o) => o.id === 'wilds.cook.roast')!;
    expect(run(r, roast).ok).toBe(true);
    expect(r.me.inventory.roast_meat).toBe(3);
    expect(r.me.inventory.meat ?? 0).toBe(0);
    expect(r.wilds.cooked!()).toBe(3);
    // a tent beside it, and both are gone when it is struck
    const n = r.sim.state.buildings.size;
    expect(run(r, optionsOf(r, { kind: 'item', id: thing.id }).find((o) => o.id === 'wilds.tent')!).ok).toBe(true);
    expect(r.sim.state.buildings.size).toBe(n + 1);
    run(r, optionsOf(r, { kind: 'item', id: thing.id }).find((o) => o.id === 'wilds.douse')!);
    expect(r.sim.state.buildings.size).toBe(n);
    expect(r.wilds.fires!()).toHaveLength(0);
  });

  it('raw meat fills half as much as cooked, and a pot is wanted for a stew', () => {
    const r = rig('fire2');
    r.me.inventory.meat = 1; r.me.inventory.roast_meat = 1; r.me.inventory.vegetables = 2;
    r.me.needs.hunger = 0.1;
    expect(r.economy.consume(r.me.id, 'meat', 1).ok).toBe(true);
    expect(r.me.needs.hunger).toBeCloseTo(0.25, 2);
    r.me.needs.hunger = 0.1;
    expect(r.economy.consume(r.me.id, 'roast_meat', 1).ok).toBe(true);
    expect(r.me.needs.hunger).toBeGreaterThan(0.5);
    r.player!.placeAt(r.at.x, r.at.z);
    r.me.inventory.firewood = 1;
    run(r, optionsOf(r, { kind: 'self' }).find((o) => o.id === 'wilds.fire')!);
    const f = r.wilds.near(r.at.x, r.at.z, 4).find((t) => t.kind === 'fire')!;
    const pottage = () => optionsOf(r, { kind: 'item', id: f.id }).find((o) => o.id === 'wilds.cook.pottage')!;
    expect(pottage().enabled).toBe(false);
    r.me.inventory.pot = 1;
    expect(pottage().enabled).toBe(true);
  });
});

describe('camps by the road', () => {
  it('each kind is pitched with its people and its tents, and nothing of it is left behind', () => {
    const r = rig('camp1');
    r.player!.placeAt(r.at.x, r.at.z);
    const people = r.sim.state.persons.size, houses = r.sim.state.buildings.size;
    let made = 0;
    for (const k of ['traders', 'pilgrims', 'envoys', 'soldiers', 'robbers'] as const) {
      const id = r.wilds.camp!(k, 70);
      if (!id) continue;
      made++;
      const c = r.wilds.camping.camps.find((q) => q.id === id)!;
      expect(c.people.length, k).toBeGreaterThan(1);
      expect(c.tents.length, k).toBeGreaterThan(0);
      expect(c.people.some((p) => p.anim === 'work_stir' || k === 'robbers'), k).toBe(true);
    }
    expect(made).toBeGreaterThanOrEqual(4);
    r.wilds.camping.clear();
    expect(r.sim.state.persons.size).toBe(people);
    expect(r.sim.state.buildings.size).toBe(houses);
  });

  it('honest people share their pot once; robbers ask for the purse of one who walks up to their fire', () => {
    const r = rig('camp2');
    r.player!.placeAt(r.at.x, r.at.z);
    const id = r.wilds.camp!('traders', 70);
    expect(id).toBeGreaterThan(0);
    const c = r.wilds.camping.camps[0];
    r.me.needs.hunger = 0.2;
    const fire = { kind: 'item' as const, id: 72_000_000 + c.id };
    expect(run(r, optionsOf(r, fire).find((o) => o.id === 'wilds.share')!).ok).toBe(true);
    expect(r.me.needs.hunger).toBeGreaterThan(0.6);
    expect(optionsOf(r, fire).some((o) => o.id === 'wilds.share')).toBe(false);
    r.wilds.camping.clear();
    r.player!.placeAt(r.at.x, r.at.z);
    const rid = r.wilds.camp!('robbers', 70);
    const rc = r.wilds.camping.camps.find((q) => q.id === rid)!;
    r.me.money = 100;
    r.player!.placeAt(rc.x + 6, rc.z);
    for (let i = 0; i < 20; i++) r.sim.step(1 / 20);
    const m = r.wilds.meeting!()!;
    expect(m.options.map((o) => o.id)).toEqual(['fight', 'pay', 'ride', 'share']);
    expect(r.wilds.answer!('pay').ok).toBe(true);
    expect(r.me.money).toBeLessThan(100);
    expect(r.wilds.meeting!()).toBeNull();
  });
});

describe('who goes there', () => {
  it('an honest stranger passes, a hated man is known, a bribe costs money', () => {
    const r = rig('ask1');
    const s = r.sim.world.settlements.find((q) => q.id !== r.me.settlement)!;
    const a: Asker = { key: 'x', title: '', who: '', settlement: s.id, where: 'road', men: 4, level: 1 };
    r.me.money = 100;
    if (footing(r.sim, s.id) === 'stranger') expect(judge(r.sim, a, 'honest', 0.5).end).toBe('pass');
    expect(judge(r.sim, a, 'bribe', 0.5).end).toBe('pass');
    expect(r.me.money).toBeLessThan(100);
    r.standing.change(s.id, -90, 'a test');
    expect(footing(r.sim, s.id)).toBe('wanted');
    expect(judge(r.sim, a, 'honest', 0.5).end).toBe('fight');
    expect(judge(r.sim, a, 'leave', 0.5).end).toBe('leave');
  });

  it('a patrol on the road stops a man of another lord, and lets him by when he has answered', () => {
    const r = rig('ask2');
    r.player!.placeAt(r.at.x, r.at.z);
    const p = r.wilds.roads.raise('patrol', 60)!;
    expect(p.members.length).toBeGreaterThanOrEqual(4);
    r.standing.change(p.way.from, -90, 'a test');
    // he walks up to them: the question comes, not a good day first
    for (let off = 24; off > 5 && !r.wilds.meeting!(); off -= 0.2) { r.player!.placeAt(p.spot.x + off, p.spot.z); r.sim.step(1 / 20); }
    expect(r.wilds.meeting!()!.title).toBe('A patrol on the road');
    r.me.money = 500;
    r.wilds.answer!('bribe');
    expect(r.wilds.meeting!()).toBeNull();
    expect(p.state).toBe('travel');
  });

  it('the bounds of a village are walked, and a hated man who comes past them is attacked', () => {
    const r = rig('ask3');
    const s = r.sim.world.settlements.find((q) => q.kind === 'village' && q.id !== r.me.settlement)!;
    r.player!.placeAt(s.x + s.radius + 30, s.z);
    for (let i = 0; i < 30; i++) r.sim.step(1 / 20);
    const beat = r.wilds.perimeter.beats.get(s.id)!;
    expect(beat.ring.length).toBeGreaterThan(5);
    expect(beat.walkers.length).toBeGreaterThanOrEqual(2);
    // a lone man with his sword in its sheath is not troubled
    expect(r.wilds.meeting!()).toBeNull();
    r.standing.change(s.id, -90, 'a test');
    const w = beat.walkers.map((q) => r.zone.agent(q.id)).find((a) => !!a)!;
    expect(w).toBeDefined();
    const k = 1 - 12 / Math.hypot(w.x - s.x, w.z - s.z);
    r.player!.placeAt(s.x + (w.x - s.x) * k, s.z + (w.z - s.z) * k);
    w.yaw = Math.atan2(s.x - w.x, s.z - w.z);
    let fought = false;
    for (let i = 0; i < 240 && !fought; i++) { r.sim.step(1 / 20); fought = r.combat.isFighting(r.me.id); }
    expect(fought).toBe(true);
  });
});
