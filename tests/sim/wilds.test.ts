// The open country and what each place thinks of the player (owner's pass, Dec 2026; docs/ROADS.md): sim/standing, sim/wilds.
import { describe, expect, it } from 'vitest';
import { installStanding, standingWord, tollFor } from '../../src/sim/standing';
import type { ActionOption } from '../../src/sim/actions';
import { installWilds } from '../../src/sim/wilds';
import { nearestRoad } from '../../src/sim/wilds/roads';
import { combatRig } from '../combat/helpers';

function rig(seed: string) {
  const r = combatRig({ seed, player: true, preset: 'small' });
  // whoever is summoned stands in the zone
  const summon = r.zone.summon!;
  r.zone.summon = (id, x, z, yaw, o) => { summon(id, x, z, yaw, o); if (!r.zone.agent(id)) r.zone.addAgent(id, x, z); };
  const standing = installStanding(r.sim);
  const wilds = installWilds(r.sim, { economy: r.economy, social: r.social, zone: r.zone, player: r.player }, standing);
  return { ...r, standing, wilds };
}

describe('standing', () => {
  it('a hated man is barred, a liked one pays half, a horse doubles the levy', () => {
    expect(tollFor(4, 0, false)).toEqual({ pence: 4, barred: false });
    expect(tollFor(4, 0, true).pence).toBe(8);
    expect(tollFor(4, 20, false).pence).toBe(2);
    expect(tollFor(4, -20, false).pence).toBe(8);
    expect(tollFor(4, 60, false).pence).toBe(0);
    expect(tollFor(4, -60, false).barred).toBe(true);
  });

  it('a deed is remembered where it was done, and the levy is paid once a day', () => {
    const { sim, standing } = rig('stand1');
    const me = sim.state.persons.get(sim.state.run.playerId)!;
    const s = sim.world.settlements.find((x) => x.gates?.length && (x.kind === 'city' || x.kind === 'town') && x.id !== me.settlement);
    const id = s?.id ?? 0;
    standing.change(id, -30, 'a test');
    expect(standingWord(standing.of(id))).toBe('distrusted');
    if (!s) return;
    expect(standing.toll(id)!.paid).toBe(false);
    standing.payToll(id);
    expect(standing.toll(id)!.paid).toBe(true);
  });
});

describe('a shut gate', () => {
  it('is opened to a friend who calls, not to a hated man, and not while the walls are stormed', () => {
    const { sim, wilds, standing, player, zone } = rig('wicket1');
    const s = sim.world.settlements.find((x) => x.walls && x.gates?.length && (x.kind === 'city' || x.kind === 'town'))!;
    const gate = { building: [...sim.state.buildings.values()].find((b) => b.settlement === s.id)!.id, x: s.gates![0].x, z: s.gates![0].z };
    const dx = s.x - gate.x, dz = s.z - gate.z, l = Math.hypot(dx, dz);
    const inside = { x: gate.x + (dx / l) * 6, z: gate.z + (dz / l) * 6 }, before = { x: gate.x - (dx / l) * 6, z: gate.z - (dz / l) * 6 };
    zone.nav.shutGate = () => ({ building: gate.building, x: before.x, z: before.z, ox: inside.x, oz: inside.z });
    let level = 'watch';
    const mil = sim.services.military;
    sim.services.military = { ...mil, alertOf: () => level } as unknown as NonNullable<typeof mil>;
    player!.placeAt(before.x, before.z);
    const wicket = () => { const out: ActionOption[] = []; wilds.gates.list({ kind: 'self' }, out); return out.find((o) => o.id === 'wilds.wicket')!; };
    expect(wicket().enabled).toBe(true);
    level = 'assault';
    expect(wicket().enabled).toBe(false);
    level = 'watch';
    standing.change(s.id, -90, 'a test');
    expect(wicket().enabled).toBe(false);
    standing.change(s.id, 90, 'a test');
    expect(wilds.gates.complete(wicket(), 1)!.ok).toBe(true);
    const at = player!.body()!;
    expect(Math.hypot(at.x - inside.x, at.z - inside.z)).toBeLessThan(3);
  });
});

describe('the roads', () => {
  it('each kind of party comes onto the road, and robbing a wagon pays and is remembered', () => {
    const { sim, wilds, standing, player } = rig('road1');
    const road = sim.world.roads[0].points;
    const x = (road[0].x + road[1].x) / 2, z = (road[0].z + road[1].z) / 2;
    expect(nearestRoad(sim.world, x, z, 60)).not.toBeNull();
    player!.placeAt(x, z);
    for (const k of ['folk', 'traders', 'noble', 'highwaymen', 'ambush'] as const) {
      const p = wilds.roads.raise(k, 60);
      expect(p, k).not.toBeNull();
      expect(p!.members.length + p!.robbers.length, k).toBeGreaterThan(0);
      if (k === 'noble') expect(p!.members.filter((m) => m.guard && m.mounted).length).toBeGreaterThanOrEqual(2);
    }
    const me = sim.state.persons.get(sim.state.run.playerId)!;
    const p = wilds.roads.parties.find((q) => q.kind === 'traders')!;
    for (const m of p.members) if (m.guard) m.loose = true;
    const had = me.money, was = standing.of(p.way.from);
    expect(wilds.roads.rob(p).ok).toBe(true);
    expect(me.money).toBeGreaterThan(had);
    expect(standing.of(p.way.from)).toBeLessThan(was);
    const n = sim.state.persons.size;
    wilds.roads.clear();
    expect(sim.state.persons.size).toBeLessThan(n);
  });

  it('a killed beast leaves a carcass, which is gone once taken', () => {
    const { sim, wilds, player } = rig('meat1');
    const b = player!.body()!;
    sim.events.emit('beast-slain', { kind: 'deer', killer: sim.state.run.playerId, x: b.x + 1, z: b.z, id: 5 });
    const c = wilds.near(b.x, b.z, 3).find((w) => w.kind === 'carcass')!;
    expect(c).toBeDefined();
    wilds.things.take(wilds.things.carcass(c.id)!);
    expect(wilds.near(b.x, b.z, 3).some((w) => w.kind === 'carcass')).toBe(false);
  });
});

describe('highwaymen', () => {
  it('can be run from instead of answered: he takes to his heels, and once he is clear of them it is over and nobody is hurt', () => {
    const { sim, wilds, player, combat, zone } = rig('ride-off1');
    const me = sim.state.persons.get(sim.state.run.playerId)!;
    const road = sim.world.roads[0].points;
    player!.placeAt((road[0].x + road[1].x) / 2, (road[0].z + road[1].z) / 2);
    const p = wilds.roads.raise('highwaymen', 30)!;
    // he walks up to them until they speak
    for (let i = 0; i < 80 && !wilds.meeting!(); i++) {
      const b = player!.body()!, r = zone.agent(p.robbers[0].id) ?? p.spot, dx = r.x - b.x, dz = r.z - b.z, l = Math.hypot(dx, dz) || 1;
      player!.placeAt(b.x + (dx / l) * Math.min(1, l - 3), b.z + (dz / l) * Math.min(1, l - 3), Math.atan2(dx, dz));
      for (let k = 0; k < 5; k++) sim.step(1 / 20);
    }
    expect(wilds.meeting!()).not.toBeNull();
    const ride = wilds.meeting!()!.options.find((o) => o.id === 'ride')!;
    expect(ride.enabled).toBe(true);
    expect(ride.label).toBe('Run for it');
    const ended: Array<{ escaped?: boolean }> = [];
    sim.events.on('fightEnded', (e) => ended.push(e as { escaped?: boolean }));
    const had = me.money, from = { ...player!.body()! };
    expect(wilds.answer!('ride').ok).toBe(true);
    expect(wilds.meeting!()).toBeNull();
    for (let i = 0; i < 80 && !ended.length; i++) { const b = player!.body()!; player!.placeAt(b.x + 2.2, b.z, Math.PI / 2); for (let k = 0; k < 5; k++) sim.step(1 / 20); }
    expect(ended[0]?.escaped).toBe(true);
    expect(combat.isFighting(me.id)).toBe(false);
    expect(player!.body()!.x - from.x).toBeGreaterThan(30);
    expect(me.money).toBe(had);
  });
});

describe('the gate', () => {
  it('a rider called to from afar draws rein short of it, and the warden\'s question stands until it is answered', () => {
    const { sim, wilds, player } = rig('gate1');
    const me = sim.state.persons.get(sim.state.run.playerId)!;
    // a town with a wall and one gate, if the stand-in world has none of its own
    const s = sim.world.settlements.find((x) => (x.kind === 'city' || x.kind === 'town') && x.id !== me.settlement)!;
    const q = s.radius;
    s.walls = [{ x: s.x - q, z: s.z - q }, { x: s.x + q, z: s.z - q }, { x: s.x + q, z: s.z + q }, { x: s.x - q, z: s.z + q }];
    s.gates = [{ x: s.x, z: s.z + q }];
    me.money = 500;
    const go = (d: number): void => { player!.placeAt(s.x, s.z + q + d, Math.PI); for (let i = 0; i < 5; i++) sim.step(1 / 20); };
    // at a gallop: six metres every quarter of a second
    for (let d = 60; d > 18 && !wilds.meeting!(); d -= 6) go(d);
    const m = wilds.meeting!();
    expect(m).not.toBeNull();
    expect(m!.options.map((o) => o.id)).toContain('pay');
    // he has stopped to hear it, some way off
    for (let i = 0; i < 100; i++) sim.step(1 / 20);
    expect(wilds.meeting!()).not.toBeNull();
    const had = me.money;
    expect(wilds.answer!('pay').ok).toBe(true);
    expect(me.money).toBeLessThan(had);
    expect(wilds.meeting!()).toBeNull();
  });
});
