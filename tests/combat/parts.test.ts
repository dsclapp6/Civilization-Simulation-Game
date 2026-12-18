import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { PARTS, partOfArrow, rollPart, type HitPart } from '../../src/combat/parts';
import { shapeWound } from '../../src/combat/wounds';
import type { HitLocation } from '../../src/sim/wave3';

describe('hit parts', () => {
  it('weigh about the same as their region on average, so the balance of armour and weapons stands', () => {
    const rng = new Rng('parts-avg');
    for (const loc of ['head', 'torso', 'arm_l', 'leg_r'] as HitLocation[]) {
      for (const how of ['slash', 'thrust', 'overhead', 'arrow', 'low'] as const) {
        let sum = 0;
        const n = 4000;
        for (let i = 0; i < n; i++) sum += PARTS[rollPart(rng, loc, how)].dmg;
        expect(sum / n, `${loc} ${how}`).toBeGreaterThan(0.85);
        expect(sum / n, `${loc} ${how}`).toBeLessThan(1.12);
      }
    }
  });

  it('a heart or a skull is struck far harder than a hand or a foot', () => {
    const rng = new Rng('parts-harm');
    const heart = shapeWound(rng, 'torso', 'pierce', 20, 80, 'heart');
    const ribs = shapeWound(rng, 'torso', 'pierce', 20, 80, 'ribs');
    const skull = shapeWound(rng, 'head', 'cut', 20, 80, 'skull');
    const hand = shapeWound(rng, 'arm_r', 'cut', 20, 80, 'hand');
    const foot = shapeWound(rng, 'leg_l', 'cut', 20, 80, 'foot');
    expect(heart.damage).toBeGreaterThan(ribs.damage * 2.5);
    expect(skull.damage).toBeGreaterThan(hand.damage * 4);
    expect(skull.damage).toBeGreaterThan(foot.damage * 4);
    expect(heart.part).toBe('heart');
  });

  it('a deep thrust to the heart is nearly always mortal; one that barely got through the mail far less often', () => {
    let deep = 0, shallow = 0;
    for (let i = 0; i < 400; i++) {
      if (shapeWound(new Rng(`h${i}`), 'torso', 'pierce', 30, 80, 'heart', 1).mortal) deep++;
      if (shapeWound(new Rng(`h${i}`), 'torso', 'pierce', 30, 80, 'heart', 0.2).mortal) shallow++;
    }
    expect(deep / 400).toBeGreaterThan(0.75);
    expect(shallow).toBeLessThan(deep);
  });

  it('a critical blow finds the vital parts more often', () => {
    const count = (vital: boolean): number => {
      const rng = new Rng(`vital${vital}`);
      let n = 0;
      for (let i = 0; i < 3000; i++) if (PARTS[rollPart(rng, 'torso', 'thrust', vital)].vital) n++;
      return n;
    };
    expect(count(true)).toBeGreaterThan(count(false) * 2);
  });

  it('an arrow finds the part where it struck', () => {
    const rng = new Rng('arrow-parts');
    expect(partOfArrow(rng, 'head', 0.98, 0)).toBe('skull');
    expect(partOfArrow(rng, 'leg_l', 0.03, 0.1)).toBe('foot');
    expect(partOfArrow(rng, 'leg_r', 0.45, -0.1)).toBe('thigh');
    expect(partOfArrow(rng, 'arm_l', 0.47, 0.3)).toBe('hand');
    const chest = new Set<HitPart>();
    for (let i = 0; i < 200; i++) chest.add(partOfArrow(rng, 'torso', 0.72, 0.05));
    expect(chest.has('heart')).toBe(true);
    expect(chest.has('lung')).toBe(true);
  });
});
