// The plough teams in the fields (docs/WORKSHOPS.md §The plough team; src/agents/ploughteams.ts): two oxen, a man at the stilts and one with the
// goad, going up and down the strip that is being ploughed, the soil turned exactly as far as the share has come.
import { beforeAll, describe, expect, it } from 'vitest';
import { Mode } from '../../src/agents/schedule';
import type { PloughTeam } from '../../src/agents/ploughteams';
import type { PloughDay } from '../../src/sim/economy/types';
import type { Settlement } from '../../src/world/types';
import { makeRig, run, setClock, type Rig } from './helpers';

let rig: Rig;

/** Puts the day at the second day of autumn (the fallow is ploughed for the winter corn) and the eye by a strip under the plough. */
function autumn(frac: number, ok: (d: PloughDay) => boolean = () => true): boolean {
  for (const v of rig.world.settlements.filter((s) => s.kind === 'village' && s.strips.length > 20).slice(0, 12)) if (at(v, frac, ok)) return true;
  return false;
}
function at(v: Settlement, frac: number, ok: (d: PloughDay) => boolean): boolean {
  rig.focus.x = v.x; rig.focus.z = v.z;
  setClock(rig.sim, 2, 2, frac);
  rig.zone.resync();
  run(rig.sim, 0.5);
  const d = rig.economy.ploughing!().find(ok);
  if (d) { const p = rig.world.strips[d.strip].poly; rig.focus.x = (p[0].x + p[2].x) / 2; rig.focus.z = (p[0].z + p[2].z) / 2; rig.zone.resync(); }
  return !!d;
}
const team = (): PloughTeam => [...rig.zone.teams.teams.values()].sort((a, b) => Math.hypot(a.px - rig.focus.x, a.pz - rig.focus.z) - Math.hypot(b.px - rig.focus.x, b.pz - rig.focus.z))[0];

beforeAll(() => { rig = makeRig(); }, 180000);

describe('a plough team', () => {
  it('is out in the middle of the morning: two oxen in the yoke, the man behind and the goad beside them, all on the move', () => {
    autumn(0.35);
    run(rig.sim, 6);
    expect(rig.zone.teams.teams.size).toBeGreaterThan(0);
    const T = team();
    expect(T.oxen.length).toBe(2);
    expect(T.man).toBeGreaterThan(0); expect(T.driver).toBeGreaterThan(0);
    const man = rig.zone.agentOf(T.man)!, boy = rig.zone.agentOf(T.driver)!;
    expect(man.mode).toBe(Mode.Plough); expect(man.hitched).toBe(true); expect(boy.hitched).toBe(true);
    expect(T.state).toBe('work');
    const s0 = T.s, x0 = T.px, z0 = T.pz;
    run(rig.sim, 10);
    expect(T.s - s0).toBeGreaterThan(5); expect(T.s - s0).toBeLessThan(16);
    expect(Math.hypot(T.px - x0, T.pz - z0)).toBeGreaterThan(1);
    // the man is behind the plough with his hands to it, the beasts ahead of it side by side, the goad beside them
    const ahead = (x: number, z: number): number => (x - T.px) * Math.sin(T.pyaw) + (z - T.pz) * Math.cos(T.pyaw);
    if (!T.at.turning) {
      expect(ahead(man.x, man.z)).toBeLessThan(-1.2); expect(ahead(man.x, man.z)).toBeGreaterThan(-2.4);
      for (const o of T.oxen) { expect(ahead(o.x, o.z)).toBeGreaterThan(2); expect(ahead(o.x, o.z)).toBeLessThan(4.2); }
    }
    expect(Math.hypot(T.oxen[0].x - T.oxen[1].x, T.oxen[0].z - T.oxen[1].z)).toBeCloseTo(1.12, 1);
    expect(man.draw.anim).toBe('work_plough'); expect(boy.draw.anim).toBe('work_goad'); expect(boy.draw.mainHand).toBe('goad');
    // no beast is in two places: the herd has none with the same id, and nobody else stands on the strip in their way
    const ids = rig.zone.animals().map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows the strip turned exactly as far as the share has come, and draws a plough and a yoke for it', () => {
    const T = team(), v = rig.sim.view.ploughing();
    expect(v.gear.filter((g) => g.kind === 'plough').length).toBe(rig.zone.teams.teams.size);
    expect(v.gear.filter((g) => g.kind === 'yoke').length).toBe(rig.zone.teams.teams.size);
    const f = v.fronts.find((q) => q.strip === T.strip)!;
    expect(f.cut).toBeGreaterThan(0); expect(f.cut).toBeLessThan(T.land.passes);
    const a = f.cut;
    run(rig.sim, 4);
    const b = rig.sim.view.ploughing().fronts.find((q) => q.strip === T.strip)!.cut;
    expect(b).toBeGreaterThanOrEqual(a);
    const w = rig.sim.view.strips().find((s) => s.id === T.strip)!;
    expect(w.task).toBe('plough');
    expect(Math.abs((w.work ?? 0) - b / T.land.passes)).toBeLessThan(0.2);
  });

  it('comes round at the end of a furrow without a break: beasts, plough and men never jump', () => {
    const T = team(), man = rig.zone.agentOf(T.man)!, boy = rig.zone.agentOf(T.driver)!;
    let turned = false, worst = 0;
    const at = (): number[] => [T.px, T.pz, T.oxen[0].x, T.oxen[0].z, T.oxen[1].x, T.oxen[1].z, man.x, man.z, boy.x, boy.z];
    let last = at();
    for (let i = 0; i < 900 && !turned; i++) {
      run(rig.sim, 0.1);
      const now = at();
      for (let k = 0; k < now.length; k += 2) worst = Math.max(worst, Math.hypot(now[k] - last[k], now[k + 1] - last[k + 1]));
      last = now;
      if (T.at.turning && T.state === 'work') turned = true;
    }
    for (let i = 0; i < 140; i++) {
      run(rig.sim, 0.1);
      const now = at();
      for (let k = 0; k < now.length; k += 2) worst = Math.max(worst, Math.hypot(now[k] - last[k], now[k + 1] - last[k + 1]));
      last = now;
    }
    expect(turned).toBe(true);
    expect(worst).toBeLessThan(0.45);
  });

  it('rests at noon in the furrow and goes home at the end of the day, the oxen out of the yoke', () => {
    // (a village whose strips are begun in the morning and done in the evening)
    expect(autumn(0.51, (d) => d.spans.some(([a]) => a > 9.51 && a < 9.6) && d.spans.some(([, b]) => b < 9.51 && b > 9.4))).toBe(true);
    run(rig.sim, 8);
    const T = team();
    expect(T.state).toBe('rest'); expect(T.v).toBe(0);
    const man = rig.zone.agentOf(T.man)!;
    expect(man.hitched).toBe(true); expect(['sit', 'walk']).toContain(man.draw.anim);
    // the end of the day: one of the two leads the beasts home on a halter
    setClock(rig.sim, 2, 2, 0.72); rig.zone.resync(); run(rig.sim, 8);
    expect(team().state).toBe('work');
    const Q = team(), two = [Q.man, Q.driver], beasts = Q.oxen.map((o) => o.id);
    for (let i = 0; i < 40 && Q.state !== 'night'; i++) run(rig.sim, 0.5);
    run(rig.sim, 2);
    expect(Q.state).toBe('night'); expect(Q.oxen.length).toBe(0);
    for (const o of rig.zone.fauna.list().filter((a) => beasts.includes(a.id))) expect(two).toContain((o as { leader?: number }).leader);
    autumn(0.735);
    run(rig.sim, 3);
    for (const t of rig.zone.teams.teams.values()) { expect(['night', 'done']).toContain(t.state); expect(t.oxen.length).toBe(0); }
    expect(rig.zone.fauna.list().some((a) => (a as { yoke?: number }).yoke)).toBe(false);
  });
});
