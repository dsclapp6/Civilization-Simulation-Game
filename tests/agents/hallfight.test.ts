// A fight in a lord's own hall (docs/INTERIORS.md §Who keeps the throne room): his guards stand on its floor about his seat, and go
// for a man inside it without leaving the floor or the walls.
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../src/agents';
import { interiorSource } from '../../src/app/interior';
import { interiorPlan } from '../../src/assets/interiors/plan';
import { installCombat } from '../../src/combat';
import { SIM_DT } from '../../src/core/time';
import { installEconomy } from '../../src/sim/economy';
import { installSocial } from '../../src/sim/social';
import { adultMen } from '../combat/helpers';
import { newSim } from '../sim/helpers';

function rig() {
  const sim = newSim({ preset: 'small', seed: 'interiors' });
  const social = installSocial(sim);
  const economy = installEconomy(sim, { social });
  const zone = installAgents(sim, { economy, social });
  const combat = installCombat(sim, { economy, social, zone });
  zone.nav.setInteriorSource(interiorSource(sim.world, () => sim.state.buildings.values()));
  sim.step(0.05);
  return { sim, zone, combat };
}

describe('the hall of a lord', () => {
  it('his guards stand about his seat and fight on its floor, inside its walls', () => {
    const { sim, zone, combat } = rig();
    const b = [...sim.state.buildings.values()].find((q) => ['palace', 'keep_stone', 'great_hall', 'manor_house'].includes(q.kind) && zone.hall(q.id, 4))!;
    expect(b, 'a building with a lord\'s seat').toBeTruthy();
    sim.view.setSource('focus', () => ({ x: b.x, z: b.z }));
    sim.step(0.05);
    zone.nav.prepareInteriors(b.x, b.z);
    const h = zone.hall(b.id, 4)!;
    expect(h.places.length).toBeGreaterThanOrEqual(3);
    const nav = zone.nav;
    for (const q of h.places) {
      expect(nav.interiorAt!(q.x, q.z, q.y)).toBeGreaterThanOrEqual(0);
      expect(nav.floorY!(q.x, q.z, q.y)).toBeCloseTo(q.y, 1);
    }
    const men = adultMen(sim, 4);
    men.slice(0, 3).forEach((p, i) => zone.summon(p.id, h.places[i].x, h.places[i].z, h.places[i].yaw, { main: 'sword', y: h.places[i].y }));
    const far = h.places[h.places.length - 1];
    zone.summon(men[3].id, far.x, far.z, 0, { main: 'sword', y: far.y });
    expect(zone.agent(men[0].id)!.y).toBeCloseTo(h.places[0].y, 1);
    const id = combat.engage([{ faction: 'house:1', people: men.slice(0, 3).map((p) => p.id) }, { faction: 'player', people: [men[3].id] }], { at: h.seat, reason: 'throne', indoors: true });
    expect(id).toBeGreaterThan(0);
    const start = men.map((p) => ({ ...combat.arena.fighterOf(p.id)! })).map((f) => ({ x: f.x, z: f.z }));
    let moved = 0;
    for (let t = 0; t < 12 && combat.arena.fights.has(id); t += SIM_DT) {
      sim.step(SIM_DT);
      men.forEach((p, i) => {
        const f = combat.arena.fighterOf(p.id);
        if (!f || !f.active) return;
        moved = Math.max(moved, Math.hypot(f.x - start[i].x, f.z - start[i].z));
        expect(nav.interiorAt!(f.x, f.z, f.y), 'still inside').toBeGreaterThanOrEqual(0);
        expect(Math.abs(f.y - h.places[0].y), 'on the floor').toBeLessThan(0.7);
      });
    }
    expect(moved).toBeGreaterThan(0.5);
  });

  it('a house empties when the player fights in it', () => {
    const { sim, zone, combat } = rig();
    const houses = [...sim.state.buildings.values()].filter((q) => ['palace', 'keep_stone', 'great_hall', 'manor_house'].includes(q.kind) && zone.hall(q.id, 4));
    const me = sim.state.persons.get(sim.state.run.playerId)!;
    let filled = 0, cleared = 0;
    for (const b of houses.slice(0, 3)) {
      sim.view.setSource('focus', () => ({ x: b.x, z: b.z }));
      sim.step(0.05);
      zone.nav.prepareInteriors(b.x, b.z);
      const h = zone.hall(b.id, 4)!;
      const draw = { ...sim.view.characters()[0], id: me.id, x: h.places[0].x, y: h.places[0].y, z: h.places[0].z };
      zone.attachPlayer(me.id, draw);
      // a house full of people with nothing to do but sit about
      const folk = adultMen(sim, 6).filter((p) => p.id !== me.id);
      const plain = zone.sched.intent.bind(zone.sched);
      zone.sched.intent = (p, t, out) => { plain(p, t, out); if (folk.includes(p)) { out.away = false; out.indoors = true; out.building = b.id; out.travel = 1; out.activity = 'home'; } return out; };
      for (const p of folk) { sim.state.households.get(p.household)!.home = b.id; zone.dismiss(p.id); }
      for (let i = 0; i < 80; i++) sim.step(SIM_DT);
      const inside = [...zone.indoors.people()].filter((o) => o.building === b.id);
      filled += inside.length;
      if (inside.length) {
        const was = combat.isFighting.bind(combat);
        combat.isFighting = (id) => id === me.id || was(id);
        for (let t = 0; t < 45; t += SIM_DT) sim.step(SIM_DT);
        expect([...zone.indoors.people()].filter((o) => o.building === b.id)).toHaveLength(0);
        cleared++;
        combat.isFighting = was;
      }
      zone.sched.intent = plain;
      zone.detachPlayer();
    }
    expect(filled).toBeGreaterThan(0);
    expect(cleared).toBeGreaterThan(0);
  });

  it('in a royal castle nobody but the ruler and his wife is given a throne to sit on', () => {
    const { sim, zone } = rig();
    const plan = interiorPlan('palace', 2, 'anglo', 0)!;
    const isThrone = (i: number): boolean => plan.furniture.some((f) => f.kind === 'throne' && Math.hypot(f.x - plan.spots[i].x, f.z - plan.spots[i].z) < 0.7);
    const thrones = plan.spots.map((_, i) => i).filter(isThrone);
    expect(thrones).toHaveLength(2);
    const lord = [...sim.state.persons.values()].find((p) => p.spouse > 0 && sim.state.titlesHeldBy(p.id).size > 0 && !p.death)!;
    const wife = sim.state.persons.get(lord.spouse)!;
    const others = [...sim.state.persons.values()].filter((p) => !p.death && ![p.id, p.spouse].some((id) => id > 0 && sim.state.titlesHeldBy(id).size > 0)).slice(0, 40);
    // every other seat in the house is taken
    const room = { id: 7, loaded: { plan, b: { id: 7, household: 0 } }, inside: true, level: 0 };
    const taken = new Set(plan.spots.flatMap((_, i) => (isThrone(i) ? [] : [`7:${i}`])));
    const pick = (p: unknown): number => (zone.indoors as unknown as { pickSpot(r: unknown, p: unknown, act: string, t: Set<string>): number }).pickSpot(room, p, 'home', taken);
    expect(thrones).toContain(pick(lord));
    expect(thrones).toContain(pick(wife));
    for (const p of others) expect(pick(p), `${p.first} on a throne`).toBe(-1);
  });
});
