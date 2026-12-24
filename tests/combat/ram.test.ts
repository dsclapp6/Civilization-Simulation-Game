// The ram at the gate (owner's report, Dec 24 2026: "the battering ram didn't hit its target, it hit the air"): the iron is at the gate when
// the gate is hurt, square to it; a sortie stops it where it stands; and once the gate is down it is hauled out of the gateway.
import { describe, expect, it } from 'vitest';
import { gateFace, RAM_HEAD, RAM_STRIKE, RAM_TOUCH, ramLean } from '../../src/core/ram';
import { BUILDINGS } from '../../src/content/types';
import { storm, type Storm } from './stormHelpers';


const works = (s: Storm) => s.r.combat.arena.fights.get(s.id)!.scene!;

describe('the ram', () => {
  it('swings back, strikes at the furthest point of its swing, and comes to rest', () => {
    expect(ramLean(0)).toBeCloseTo(0, 5);
    expect(ramLean(0.42)).toBeLessThan(-0.5);
    for (let s = 0; s <= 1; s += 0.01) expect(ramLean(s)).toBeLessThanOrEqual(ramLean(RAM_STRIKE) + 1e-9);
    expect(ramLean(1)).toBeCloseTo(0, 5);
    expect(RAM_TOUCH).toBeGreaterThan(RAM_HEAD + 0.5);
  });

  for (const level of [1, 2]) {
    it(`its head meets the ${level === 1 ? 'timber' : 'stone'} gate at every blow, and it is square to it`, () => {
      const s = storm(`ram-${level}`, { archers: 0, foot: 24 }, { archers: 0, foot: 8 }, { rams: 1, ladders: 0, engines: 0, unplanned: false });
      s.fort.gate.level = level;
      const sc = works(s), g = s.fort.gate, ram = sc.works.find((w) => w.kind === 'ram')!;
      const hits: number[] = [];
      let was = g.damage, far = false;
      for (let i = 0; i < 20 * 150 && hits.length < 5; i++) {
        s.r.combat.arena.step(0.05);
        if (g.damage > was) {
          was = g.damage;
          const hx = ram.x + Math.sin(ram.yaw) * RAM_TOUCH, hz = ram.z + Math.cos(ram.yaw) * RAM_TOUCH;
          hits.push(Math.hypot(hx - g.x, hz - (g.z + gateFace('gatehouse', level, BUILDINGS.gatehouse.d / 2))));
          if (Math.abs(ram.swing - RAM_STRIKE) > 0.05) far = true;
        }
      }
      expect(hits.length).toBe(5);
      expect(Math.max(...hits)).toBeLessThan(0.35);
      expect(far).toBe(false);
    });
  }

  it('stands still while the gate is open for a sortie, and never strikes before it has come up to the gate', () => {
    const s = storm('ram-sortie', { archers: 0, foot: 24 }, { archers: 0, foot: 14 }, { rams: 1, ladders: 0, engines: 0, unplanned: false });
    const sc = works(s), ram = sc.works.find((w) => w.kind === 'ram')!;
    for (let i = 0; i < 20 * 6; i++) s.r.combat.arena.step(0.05);
    expect(ram.phase).toBe('march');
    sc.events.gateHeld = true;
    for (let i = 0; i < 20 * 3; i++) s.r.combat.arena.step(0.05);
    expect(ram.phase).toBe('march');
    sc.events.gateHeld = false;
    const d = s.fort.gate.damage;
    s.r.combat.arena.step(0.05);
    expect(ram.phase).toBe('march');
    expect(s.fort.gate.damage).toBe(d);
  });

  it('is hauled out of the gateway when the gate is down', () => {
    const s = storm('ram-back', { archers: 0, foot: 24 }, { archers: 0, foot: 6 }, { rams: 1, ladders: 0, engines: 0, unplanned: false });
    const sc = works(s), ram = sc.works.find((w) => w.kind === 'ram')!, g = s.fort.gate;
    for (let i = 0; i < 20 * 150 && ram.phase !== 'batter'; i++) s.r.combat.arena.step(0.05);
    expect(ram.phase).toBe('batter');
    g.damage = 0.95;
    for (let i = 0; i < 20 * 25 && ram.phase !== 'idle'; i++) s.r.combat.arena.step(0.05);
    expect(ram.phase).toBe('idle');
    expect(Math.abs(ram.x - g.x)).toBeGreaterThan(4);
  });
});
