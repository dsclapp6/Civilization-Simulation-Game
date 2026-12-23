import { describe, expect, it } from 'vitest';
import { Projectiles, provenPitch } from '../../../src/combat/projectiles';
import { astray, findLane, ringOf, type Ground } from '../../../src/sim/hero/butts';

const flat: Ground = { walkable: () => true, groundY: () => 0, lineClear: () => true };

describe('the straw', () => {
  it('counts by the ring, nine for the gold', () => {
    expect(ringOf(0, 0)).toEqual({ points: 9, ring: 'The gold' });
    expect([0.2, 0.35, 0.5, 0.7, 0.85].map((d) => ringOf(d, 0).points)).toEqual([7, 5, 3, 1, 0]);
    expect(ringOf(0.1, 0.1)).toEqual(ringOf(-0.1, -0.1));
  });

  it('says which way an arrow went', () => {
    expect(astray(0, 0)).toBe('');
    expect(astray(0.3, -0.3)).toBe('low and to the right');
    expect(astray(-0.3, 0)).toBe('to the left');
    expect(astray(0, 0.4)).toBe('high');
  });

  it('finds room to shoot in: level, open, away from the houses and from those who stand about', () => {
    const l = findLane(flat, { x: 0, z: 0 }, 22, { x: 0, z: -50 });
    expect(l.dist).toBe(22);
    expect(Math.cos(l.yaw)).toBeGreaterThan(0.9); // away from a village to the north (−z)
    // a house in the way everywhere but to the east
    const east: Ground = { walkable: (x, z) => Math.abs(z) < 9 && x > -3, groundY: () => 0, lineClear: (x0, z0, x1, z1) => Math.abs(z1) < 9 && x1 > -3 && Math.abs(z0) < 9 && x0 > -3 };
    const e = findLane(east, { x: 0, z: 0 }, 22);
    expect(Math.sin(e.yaw)).toBeGreaterThan(0.9);
    // nobody shoots over the captain's head
    const c = findLane(flat, { x: 11, z: 6 }, 22, undefined, { x: 0, z: 0, r: 6 });
    for (let d = 0; d <= 22; d++) expect(Math.hypot(c.x + Math.sin(c.yaw) * d, c.z + Math.cos(c.yaw) * d)).toBeGreaterThan(6);
    // a hill that hides the straw will not do
    const hill: Ground = { ...flat, groundY: (_x, z) => (z > 8 && z < 14 ? 3 : 0) };
    const h = findLane(hill, { x: 0, z: 0 }, 22);
    for (let d = 0; d <= 22; d++) { const z = h.z + Math.cos(h.yaw) * d; expect(z > 8.5 && z < 13.5).toBe(false); }
    // no room at all: somewhere, all the same
    expect(findLane({ walkable: () => false, groundY: () => 0 }, { x: 5, z: 6 }, 22)).toMatchObject({ x: 5, z: 6 });
  });

  it('an arrow stops in the straw where it met it, and one that goes wide is measured as it passes', () => {
    const p = new Projectiles();
    const down: Array<{ butt: number; u?: number; v?: number }> = [];
    p.setButts([{ id: 1, x: 0, y: 1.5, z: 30, yaw: Math.PI, r: 0.93 }]);
    p.onStraw = (s) => down.push({ butt: s.butt ?? 0, u: s.butt_u, v: s.butt_v });
    const loose = (tx: number, ty: number): void => {
      const yaw = Math.atan2(tx, 30), pitch = provenPitch(Math.hypot(tx, 30), ty - 1.45, 46), cp = Math.cos(pitch);
      p.launch({ kind: 'arrow', x: 0, y: 1.45, z: 0, vx: Math.sin(yaw) * cp * 46, vy: Math.sin(pitch) * 46, vz: Math.cos(yaw) * cp * 46, shooter: 1, side: 0, fight: 0, dmg: 0, ap: 0, weapon: 'longbow', range: 90, straw: true });
      for (let i = 0; i < 400 && p.flying.length; i++) p.step(1 / 60, () => 0, null, () => false);
    };
    loose(0, 1.5);
    expect(down[0].butt).toBe(1);
    expect(Math.hypot(down[0].u!, down[0].v!)).toBeLessThan(0.05); // where he meant it
    // east is to the left of a man who looks south
    loose(0.4, 1.8);
    expect(down[1].butt).toBe(1);
    expect(down[1].u!).toBeCloseTo(-0.4, 1);
    expect(down[1].v!).toBeCloseTo(0.3, 1);
    loose(-2, 1.5);
    expect(down[2].butt).toBe(0);
    expect(down[2].u!).toBeCloseTo(2, 0);
    expect(p.landed.filter((s) => s.butt === 1).length).toBe(2);
    p.pull();
    expect(p.landed.filter((s) => s.butt).length).toBe(0);
    expect(p.landed.length).toBe(1);
  });

  it('an arrow from behind the target does not stop in its face', () => {
    const p = new Projectiles();
    p.setButts([{ id: 1, x: 0, y: 1.5, z: 10, yaw: Math.PI, r: 0.93 }]);
    p.launch({ kind: 'arrow', x: 0, y: 1.5, z: 20, vx: 0, vy: 1, vz: -45, shooter: 1, side: 0, fight: 0, dmg: 0, ap: 0, weapon: 'longbow', range: 90 });
    for (let i = 0; i < 300 && p.flying.length; i++) p.step(1 / 60, () => 0, null, () => false);
    expect(p.landed[0].butt).toBeUndefined();
  });
});
