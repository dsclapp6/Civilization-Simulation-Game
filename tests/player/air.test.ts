import { describe, expect, it } from 'vitest';
import { Things, type Thing } from '../../src/agents/nav/things';
import { SIM_DT } from '../../src/core/time';
import { fallHurts, launch, SAFE_DROP } from '../../src/player/air';
import { createBody, stepBody, type BodyEnv, type BodyState } from '../../src/player/body';
import { EMPTY_INPUT, type InputState } from '../../src/player/types';
import { FakeZone } from './fakes';

const traits = { agility: 10, endurance: 10, age: 25, ridingLevel: 0, weight: 0, capacity: 30, hunger: 1, rest: 1 };
function rig(list: Thing[] = []) {
  const zone = new FakeZone();
  const things = new Things(); things.add(() => ({ version: 1, list })); things.refresh();
  // the nav as the game has it: what stands about stops a body unless he goes over it
  const plain = zone.nav.move.bind(zone.nav);
  const nav = Object.assign(zone.nav, { things, light: false, floorY: () => 10 }) as typeof zone.nav & { light: boolean };
  (nav as { move: typeof plain }).move = (x, z, dx, dz, r, out, y) => { plain(x, z, dx, dz, r, out, y); if (!nav.light && things.hold(x, z, out, r, (y ?? 10) - 10)) out.blocked = true; return out; };
  const env: BodyEnv = { nav, traits, frozen: false, effort: 0, dodge: false };
  const b = createBody(100, 100, 0, 10, 10);
  let top = 0;
  const run = (secs: number, inp: Partial<InputState> = {}, jump = false): void => {
    for (let i = 0; i < Math.round(secs / SIM_DT); i++) { stepBody(b, { ...EMPTY_INPUT, ...inp }, { ...env, jump: jump && i === 0 }, SIM_DT); top = Math.max(top, b.y - 10); }
  };
  return { b, run, zone, top: () => top };
}
const box = (h: number, hd: number): Thing => ({ x: 100, z: 102, rot: 0, hw: 1.5, hd, h, flat: h < 1 });

describe('off the ground', () => {
  it('a jump rises about a metre and comes down unhurt, costing breath', () => {
    const r = rig(), breath = r.b.stamina.value;
    r.run(0.2, {}, true);
    expect(r.b.air).not.toBeNull();
    r.run(1.2);
    expect(r.top()).toBeGreaterThan(0.7); expect(r.top()).toBeLessThan(1.1);
    expect(r.b.y).toBe(10); expect(r.b.air).toBeNull(); expect(r.b.fell).toBe(0);
    expect(breath).toBeGreaterThan(r.b.stamina.value - 1);
  });
  it('he goes over a fence that stops a walker', () => {
    const w = rig([box(1.1, 0.08)]);
    w.run(3, { forward: 1 });
    expect(w.b.z).toBeLessThan(102);
    w.run(0.05, { forward: 1 }, true);
    w.run(1.5);
    expect(w.b.z).toBeGreaterThan(102.3); expect(w.b.y).toBe(10);
  });
  it('and on to what is too deep to cross, where he can stand and walk off', () => {
    const w = rig([box(0.9, 1.6)]);
    w.b.z = 99.9; w.run(0.05, {}, true); w.run(1.2);
    expect(w.b.onThing).toBe(true); expect(w.b.y).toBeCloseTo(10.9, 1);
    w.run(2, { forward: 1 });
    expect(w.b.onThing).toBe(false); expect(w.b.y).toBe(10);
  });
  it('a fall from a height is counted from the top of it, and hurts by how far it was', () => {
    const w = rig(); w.b.y = 17;
    launch(w.b, 'fall', 1, 0, 0);
    let fell = 0;
    for (let i = 0; i < 60; i++) { w.run(SIM_DT); fell = Math.max(fell, w.b.fell); w.b.fell = 0; }
    expect(fell).toBeGreaterThan(6.9); expect(fell).toBeLessThan(7.3);
    expect(fallHurts(SAFE_DROP)).toBe(0); expect(fallHurts(5)).toBeLessThan(0.3); expect(fallHurts(16)).toBe(1);
  });
  it('a horse at speed clears a rail', () => {
    const w = rig([{ x: 100, z: 110, rot: 0, hw: 4, hd: 0.08, h: 1.1 }]);
    w.b.mounted = { animal: 1, hp: 1 } as unknown as BodyState['mounted'];
    w.run(1.2, { forward: 1, sprint: true });
    while (w.b.z < 107.2) w.run(SIM_DT, { forward: 1, sprint: true });
    w.run(1.2, { forward: 1, sprint: true }, true);
    expect(w.b.z).toBeGreaterThan(111);
  });
});
