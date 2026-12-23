// The works of the places themselves (docs/WORKSHOPS.md §Works) on the real continent: sites at every stage when a game begins, the
// people of the place at them, growth from pegs to roof, and a finished watchtower with two bowmen up on it.
import { beforeAll, describe, expect, it } from 'vitest';
import { newIntent } from '../../src/agents/schedule';
import { walkHeight } from '../../src/agents/stations';
import { installConstruction, type ConstructionInstall } from '../../src/sim/construction';
import type { BuildingState } from '../../src/sim/state';
import { makeRig, run, setClock, type Rig } from './helpers';

let rig: Rig;
let C: ConstructionInstall;
let ms = 0;

beforeAll(() => {
  rig = makeRig();
  setClock(rig.sim, 1, 2, 0.35);
  C = installConstruction(rig.sim, { economy: rig.economy, social: rig.social, zone: rig.zone, player: undefined as never });
  const t = performance.now();
  C.seedCommon!(24);
  ms = performance.now() - t;
}, 180000);

const towers = (): BuildingState[] => [...rig.sim.state.buildings.values()].filter((b) => b.kind === 'watchtower');

describe('the works of the places', () => {
  it('are under way at different stages when a game begins, and quick to set out', () => {
    const open = C.sites();
    console.log('sites', open.length, 'towers', towers().length, 'ms', Math.round(ms), [...new Set(open.map((s) => s.kind))].join(','));
    expect(open.length).toBeGreaterThan(8);
    expect(new Set(open.map((s) => s.stage)).size).toBeGreaterThan(1);
    expect(towers().filter((b) => b.construction >= 1).length).toBeGreaterThan(2);
    expect(ms).toBeLessThan(6000);
    expect(open.every((s) => Object.keys(s.missing).length === 0)).toBe(true);
  });

  it('the people of the place work at them, and they grow and are finished', () => {
    const site = C.sites().find((s) => s.kind === 'watchtower') ?? C.sites()[0];
    const from = site.progress;
    const b = rig.sim.state.buildings.get(site.building)!;
    let crew = 0;
    const seen = new Set<number>();
    for (let h = 0; h < 24 * 7 && b.construction < 1; h++) { rig.sim.advanceDays?.(1 / 24); crew = Math.max(crew, C.workersAt(site.id).length); seen.add(b.construction); }
    expect(from).toBeLessThan(1);
    expect(crew).toBeGreaterThan(1);
    expect(seen.size).toBeGreaterThan(5);
    expect(b.construction).toBe(1);
  }, 120000);

  it('two bowmen stand up on a finished watchtower by day, and two by night', () => {
    const b = towers().find((q) => q.construction >= 1)!;
    const I = newIntent();
    for (const frac of [0.4, 0.65, 0.95]) {
      setClock(rig.sim, 3, 3, frac);
      const up = rig.sim.state.residentList(b.settlement).filter((p) => { rig.zone.sched.intent(p, rig.sim.absDay, I); return I.label === 'Watching from the tower' && Math.hypot(I.x - b.x, I.z - b.z) < 3; });
      expect(up.length, `at ${frac}`).toBe(2);
      rig.zone.sched.intent(up[0], rig.sim.absDay, I);
      expect(I.elev).toBeGreaterThan(walkHeight('watchtower', 1) - 2.5);
      expect(['longbow', 'crossbow']).toContain(I.main);
    }
    setClock(rig.sim, 3, 3, 0.4);
    rig.focus.x = b.x; rig.focus.z = b.z;
    rig.zone.resync();
    run(rig.sim, 12);
    const top = rig.world.heightAt(b.x, b.z) + walkHeight('watchtower', b.level);
    const men = rig.zone.agents().filter((a) => Math.hypot(a.x - b.x, a.z - b.z) < 3 && Math.abs(a.y - top) < 1);
    expect(men.length).toBe(2);
    // it is brought down: nobody goes back up to where it was, however long one waits
    b.damage = 0.95; rig.sim.state.touchBuilding(b);
    for (let i = 0; i < 5; i++) {
      run(rig.sim, 10);
      if (i > 2) expect(rig.zone.agents().filter((a) => Math.hypot(a.x - b.x, a.z - b.z) < 4 && a.y - rig.world.heightAt(a.x, a.z) > 1.5)).toHaveLength(0);
    }
  });
});
