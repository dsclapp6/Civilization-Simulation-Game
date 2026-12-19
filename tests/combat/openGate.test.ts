// Storms as the hero meets them (owner's pass, Dec 2026; docs/WAR.md): a walled town whose gate stands open, men who come up late,
// the stairs of the wall, the last men on it, and a host that goes in without being told.
import { describe, expect, it } from 'vitest';
import { S } from '../../src/combat/fighter';
import type { SiegeSetup } from '../../src/sim/military/war';
import { adultMen, combatRig, setStats, stepFor } from './helpers';
import { fortify, storm } from './stormHelpers';

const SWORD = { weapon: 'sword', shield: 'shield', armour: ['padded_armour'] };
const BOW = { weapon: 'dagger', ranged: 'longbow', armour: [] as string[] };

/** The ring of the other storm tests with its gatehouse taken away: a gap in the south wall, named as the town's gate. */
function openTown(seed: string, n: number, m: number, over: { player?: boolean; span?: number } = {}) {
  const r = combatRig({ seed, preset: 'small', player: !!over.player });
  const fort = fortify(r, 'wall');
  const st = r.sim.state;
  st.buildings.delete(fort.gate.id);
  st.buildingsAt.set(fort.sid, (st.buildingsAt.get(fort.sid) ?? []).filter((b) => b.id !== fort.gate.id));
  const town = r.sim.world.settlements.find((s) => s.id === fort.sid)!;
  town.gates = [{ x: fort.cx, z: fort.cz + fort.half }];
  const men = adultMen(r.sim, n + m, 17, 45);
  men.forEach((p, i) => { setStats(p, { str: 12, agi: 11, end: 12 }); p.needs.hunger = 1; p.needs.rest = 1; p.rankTier = 2; p.traits = []; r.combat.arena.setKitOverride(p.id, i % 5 === 4 ? BOW : SWORD); });
  const A = men.slice(0, n).map((p) => p.id), D = men.slice(n).map((p) => p.id);
  const camp = { x: fort.cx, z: fort.cz + fort.half + 70 };
  const setup: SiegeSetup = { settlement: fort.sid, attackers: 0, defenders: 1, rams: 0, ladders: 2, engines: 0, camp };
  const pid = st.run.playerId;
  if (over.player) r.player!.placeAt(camp.x, camp.z, Math.PI);
  const id = r.combat.engage([{ faction: 'house:1', people: over.player ? [pid, ...A] : A }, { faction: 'house:2', people: D }],
    { at: camp, reason: 'storm', siege: setup, yieldAllowed: true, ...(over.span ? { command: { side: 0, span: over.span } } : {}) } as Parameters<typeof r.combat.engage>[1]);
  return { r, fort, id, A, D, arena: r.combat.arena, scene: r.combat.arena.fights.get(id)!.scene! };
}

describe('a walled town with an open gate', () => {
  it('the host forms up before the gap, the garrison stands behind it, and the gate counts as open from the start', () => {
    const t = openTown('og-set', 20, 12);
    expect(t.scene.gateOpen()).toBe(true);
    expect(t.scene.status().gate).toBe('open');
    for (const id of t.A) expect(t.arena.fighterOf(id)!.z).toBeGreaterThan(t.fort.cz + t.fort.half + 20);
    for (const id of t.D) { const f = t.arena.fighterOf(id)!; if (!f.onWall) expect(f.z).toBeLessThan(t.fort.cz + t.fort.half); }
  });

  it('the besiegers go in through it', () => {
    const t = openTown('og-in', 24, 10);
    let inside = 0;
    for (let i = 0; i < 90 && inside < 3; i++) {
      stepFor(t.r.sim, 1);
      inside = t.A.filter((id) => { const f = t.arena.fighterOf(id); return !!f && !f.onWall && f.z < t.fort.cz + t.fort.half - 2 && Math.abs(f.x - t.fort.cx) < t.fort.half; }).length;
    }
    expect(inside).toBeGreaterThanOrEqual(3);
  });

  it('the hero\'s own men go in by the plan while he has given no order; once he has, they keep to it', () => {
    const t = openTown('og-cmd', 20, 10, { player: true, span: 12 });
    const cmd = t.arena.fights.get(t.id)!.cmd!;
    stepFor(t.r.sim, 4);
    const foot = cmd.find(0, 1, 0)!;
    expect(foot.count).toBeGreaterThan(0);
    expect(foot.order).not.toBe('hold');
    expect(cmd.give(foot, { kind: 'hold' }, true).ok).toBe(true);
    stepFor(t.r.sim, 4);
    expect(foot.order).toBe('hold');
  });
});

describe('coming up late', () => {
  it('a man who joins a storm under way takes his place and moves nobody else', () => {
    const t = storm('late-1', { archers: 4, foot: 12 }, { archers: 5, foot: 6 });
    stepFor(t.r.sim, 2);
    const arena = t.r.combat.arena;
    const all = [...t.attackers, ...t.defenders].map((id) => arena.fighterOf(id)!);
    const was = all.map((f) => [f.x, f.z, f.onWall]);
    const late = adultMen(t.r.sim, t.attackers.length + t.defenders.length + 3, 17, 45).find((p) => !arena.fighterOf(p.id))!;
    expect(arena.join(late.id, t.id, 0)).toBe(true);
    all.forEach((f, i) => expect([f.x, f.z, f.onWall]).toEqual(was[i]));
    // he stands with his own side, outside the walls
    const me = arena.fighterOf(late.id)!;
    expect(me.z).toBeGreaterThan(t.fort.cz + t.fort.half);
    expect(me.onWall).toBe(false);
  });
});

describe('the stairs of the wall', () => {
  it('however many go up by the same stairs, each lands within a few steps of the man he came for', () => {
    const t = storm('stairs-1', { archers: 2, foot: 14 }, { archers: 4, foot: 4 });
    const scene = t.r.combat.arena.fights.get(t.id)!.scene!;
    const st = scene.stations.find((x) => x.holder)!;
    const f = t.r.combat.arena.fighterOf(t.attackers[0])!;
    for (let n = 0; n < 40; n++) {
      (scene as unknown as { land(f: unknown, s: unknown, w: { landed: number }): void }).land(f, st, { landed: n });
      expect(Math.hypot(f.x - st.x, f.z - st.z), `the ${n + 1}th up`).toBeLessThan(3.2);
    }
  });

  it('when the place is lost the last man on the wall throws down his arms, and the storm ends', () => {
    const t = storm('last-1', { archers: 0, foot: 12 }, { archers: 5, foot: 5 });
    const arena = t.r.combat.arena;
    const scene = arena.fights.get(t.id)!.scene!;
    t.fort.gate.damage = 1;
    t.r.sim.state.touchBuilding(t.fort.gate);
    expect(scene.gateOpen()).toBe(true);
    const up = t.defenders.map((id) => arena.fighterOf(id)!).find((f) => f.onWall)!;
    for (const id of t.defenders) { const f = arena.fighterOf(id)!; if (f !== up) f.fled = true; }
    // the besiegers stand inside, and nobody can come at him
    t.attackers.forEach((id, i) => { const f = arena.fighterOf(id)!; f.x = f.px = t.fort.cx - 8 + (i % 6) * 2; f.z = f.pz = t.fort.cz - 10 + Math.floor(i / 6) * 2; });
    up.person!.health.hp = 1;
    let gave = false;
    for (let i = 0; i < 40 && !gave; i++) { stepFor(t.r.sim, 0.5); gave = up.yielded || up.st === S.Dead || !arena.fights.get(t.id); }
    expect(gave).toBe(true);
    stepFor(t.r.sim, 12);
    expect(arena.fights.get(t.id)?.ended ?? true).toBe(true);
  });
});
