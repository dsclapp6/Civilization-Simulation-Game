// The host forms up before a storm (docs/WAR.md §From the camp to the wall): nobody is set down before the gate, nobody fights until the
// trumpets, and the trumpets wait for the player to be in his place in the line.
import { describe, expect, it } from 'vitest';
import { storm, type Storm } from './stormHelpers';

const LINE = 66, CAMP = 150;

function rig(seed: string, over: { march?: boolean } = {}): Storm & { line: { x: number; z: number }; from: { x: number; z: number } } {
  // (the fort of the helper lies round the castle: its gate looks south)
  const probe = storm(seed, { archers: 0, foot: 1 }, { archers: 0, foot: 1 });
  const { cx, cz, half } = probe.fort;
  const line = { x: cx, z: cz + half + LINE }, from = { x: cx + 6, z: cz + half + (over.march ? LINE + 48 : CAMP) };
  const s = storm(seed, { archers: 6, foot: 26 }, { archers: 6, foot: 10 }, { rams: 1, ladders: 2, engines: 0, unplanned: false, muster: { line, from, ...over } }, 'wall', 'attacker');
  return { ...s, line, from };
}

const run = (s: Storm, seconds: number, done: () => boolean = () => false): number => {
  let t = 0;
  for (; t < seconds && !done(); t += 0.05) s.r.combat.arena.step(0.05);
  return t;
};

describe('the muster before a storm', () => {
  it('the men begin at the camp, walk to the line, and nobody is hurt or shoots until the player is in his place and the trumpets sound', () => {
    const s = rig('mu-form'), a = s.r.combat.arena, me = s.r.sim.state.run.playerId;
    const sc = a.fights.get(s.id)!.scene!;
    const own = s.attackers.map((id) => a.fighterOf(id)!);
    const foes = s.defenders.map((id) => a.fighterOf(id)!);
    s.r.player!.placeAt(s.from.x, s.from.z, Math.PI);
    let begun = 0;
    s.r.sim.events.on('stormBegun', () => { begun++; });
    expect(s.r.combat.mustering!()).toBe(true);
    const men = own.filter((f) => !f.work);
    expect(men.every((f) => Math.hypot(f.x - s.from.x, f.z - s.from.z) < 30)).toBe(true);
    // no man jumps: every step is a walking step
    let far = 0;
    for (let i = 0; i < 20 * 70; i++) {
      const was = own.map((f) => [f.x, f.z]);
      a.step(0.05);
      own.forEach((f, k) => { far = Math.max(far, Math.hypot(f.x - was[k][0], f.z - was[k][1])); });
    }
    expect(far).toBeLessThan(0.5);
    // they stand in their ranks, and wait for him
    expect(s.r.combat.mustering!()).toBe(true);
    expect(begun).toBe(0);
    const st = s.r.combat.siegeStatus()!.muster!;
    expect(st.formed).toBeGreaterThan(0.8);
    expect(st.there).toBe(false);
    expect(men.filter((f) => Math.hypot(f.x - s.line.x, f.z - s.line.z) < 14).length).toBeGreaterThan(men.length * 0.8);
    expect([...own, ...foes].every((f) => f.hitsTaken === 0 && f.active)).toBe(true);
    expect(s.fort.gate.damage).toBe(0);
    // he takes his place: a few words, and in they go
    s.r.player!.placeAt(st.x, st.z, Math.PI);
    run(s, 20, () => begun > 0);
    expect(begun).toBe(1);
    expect(s.r.combat.mustering!()).toBe(false);
    expect(sc.muster).toBeNull();
    expect(s.r.combat.isFighting(me)).toBe(true);
    run(s, 140, () => s.fort.gate.damage > 0);
    expect(s.fort.gate.damage).toBeGreaterThan(0);
  });

  it('they do not wait for ever for a man who does not come', () => {
    const s = rig('mu-late');
    s.r.player!.placeAt(s.from.x + 20, s.from.z, Math.PI);
    const t = run(s, 130, () => !s.r.combat.mustering!());
    expect(t).toBeGreaterThan(60);
    expect(t).toBeLessThan(105);
  });

  it('going at the wall alone begins it at once', () => {
    const s = rig('mu-early');
    run(s, 5);
    expect(s.r.combat.mustering!()).toBe(true);
    s.r.player!.placeAt(s.fort.cx + 4, s.fort.cz + s.fort.half + 24, Math.PI);
    run(s, 1);
    expect(s.r.combat.mustering!()).toBe(false);
  });

  it('up the road by day they come in file, with no camp behind them', () => {
    const s = rig('mu-march', { march: true });
    s.r.player!.placeAt(s.from.x + 5, s.from.z, Math.PI);
    run(s, 45);
    expect(s.r.combat.siegeStatus()!.muster!.formed).toBeGreaterThan(0.75);
  });
});
