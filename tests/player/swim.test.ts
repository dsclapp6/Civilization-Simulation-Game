// Swimming (src/player/swim.ts): off his feet in deep water, under it by choice for as long as a breath lasts, slower and sooner tired in mail.
import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../../src/core/time';
import { createBody, stepBody, type BodyEnv, type BodyState, type BodyTraits } from '../../src/player/body';
import { airSeconds } from '../../src/player/swim';
import { EMPTY_INPUT, type InputState } from '../../src/player/types';
import { FakeZone } from './fakes';

const traits = (over: Partial<BodyTraits> = {}): BodyTraits => ({ agility: 10, endurance: 10, age: 25, ridingLevel: 0, weight: 0, capacity: 30, hunger: 1, rest: 1, ...over });
/** A bank at z = 0 going down one in four to the bed at −6 m; the water stands at −0.2. */
function lake(): FakeZone {
  const zone = new FakeZone();
  const bed = (z: number): number => Math.max(-6, Math.min(0, -z * 0.25));
  Object.assign(zone.nav, { groundY: (_x: number, z: number) => bed(z), waterAt: (_x: number, z: number) => (bed(z) < -0.2 ? { surface: -0.2, bed: bed(z) } : null) });
  return zone;
}
function go(b: BodyState, zone: FakeZone, seconds: number, inp: Partial<InputState> = {}, t = traits(), extra: Partial<BodyEnv> = {}): void {
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) stepBody(b, { ...EMPTY_INPUT, ...inp }, { nav: zone.nav, traits: t, frozen: false, effort: 0, dodge: false, ...(i === 0 ? extra : {}) }, SIM_DT);
}

describe('swimming', () => {
  it('walks in, floats with the head out, and stands again on the way back', () => {
    const zone = lake(), b = createBody(0, 0, 0, 0, 10);
    go(b, zone, 4, { forward: 1 });
    expect(b.swim).not.toBeNull();
    go(b, zone, 8, { forward: 1 });
    expect(b.y).toBeGreaterThan(-1.9); expect(b.y).toBeLessThan(-1);
    expect(b.swim!.air).toBe(1);
    go(b, zone, 40, { forward: 1, cameraYaw: Math.PI });
    expect(b.swim).toBeNull();
    expect(b.y).toBeGreaterThan(-1.2);
  });

  it('dives at a press, swims down where he looks, and runs out of air', () => {
    const zone = lake(), b = createBody(0, 26, 0, -6, 10);
    go(b, zone, 3);
    go(b, zone, 4, { forward: 1, aim: { x: 0, y: 0, z: 0, dx: 0, dy: -0.8, dz: 0.6 } }, traits(), { dodge: true });
    expect(b.swim!.dive).toBe(true);
    expect(b.y).toBeLessThan(-3.5);
    expect(b.swim!.air).toBeLessThan(1);
    go(b, zone, airSeconds(10));
    expect(b.swim!.air).toBe(0);
    expect(b.swim!.choke).toBeGreaterThan(0);
    go(b, zone, 5, {}, traits(), { dodge: true });
    expect(b.swim!.dive).toBe(false);
    expect(b.swim!.air).toBeGreaterThan(0.5);
  });

  it('mail makes it slow and tiring; a horse does not swim', () => {
    const zone = lake(), light = createBody(0, 26, 0, -6, 10), heavy = createBody(0, 26, 0, -6, 10);
    go(light, zone, 6, { forward: 1 }); go(heavy, zone, 6, { forward: 1 }, traits({ weight: 24 }));
    expect(heavy.z).toBeLessThan(light.z - 2);
    expect(heavy.stamina.value).toBeLessThan(light.stamina.value - 8);
    const rider = createBody(0, 26, 0, -6, 10);
    rider.mounted = { animal: 1, coat: 0, claimed: true };
    go(rider, zone, 1);
    expect(rider.swim).toBeNull();
  });
});
