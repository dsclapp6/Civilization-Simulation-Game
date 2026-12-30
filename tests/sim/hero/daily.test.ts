// Small things of every day: a knock at a door, a load on the back, a hedge with room to pass, what a worker lifts, one horse and no more.
import { describe, expect, it } from 'vitest';
import { answerKnock, welcome, type Knock } from '../../../src/sim/knocking';
import { LOAD_FELT, loadBreath, loadPace } from '../../../src/sim/load';
import { hedgeOpen } from '../../../src/world/hedges';
import { liftLoad } from '../../../src/agents/behaviour';
import { SCENES } from '../../../src/sim/hero/script';

const stranger: Knock = { opinion: 0, kin: false, neighbour: false, house: false, above: 0, hour: 11, armed: false, foul: false, hurt: false, roll: 0.5, again: 0 };
const share = (k: Partial<Knock>): number => { let n = 0; for (let i = 0; i < 100; i++) if (answerKnock({ ...stranger, ...k, roll: (i + 0.5) / 100 }).open) n++; return n; };

describe('a knock at a door', () => {
  it('a stranger is mostly turned away, a friend mostly let in, kin always', () => {
    expect(share({})).toBeLessThan(15);
    expect(share({ opinion: 50 })).toBeGreaterThan(70);
    expect(share({ kin: true })).toBe(100);
  });
  it('nobody opens to a drawn blade or an enemy, and few by night', () => {
    expect(share({ armed: true, kin: true })).toBe(0);
    expect(share({ opinion: -40, above: 4 })).toBe(0);
    expect(share({ opinion: 20, hour: 23 })).toBe(0);
    expect(welcome({ ...stranger, opinion: 20, hour: 23 })).toBeLessThan(welcome({ ...stranger, opinion: 20 }));
  });
  it('there is always an answer through the boards, and knocking again does not change it', () => {
    for (let i = 0; i < 40; i++) {
      const k = { ...stranger, roll: 0.3 + i / 60 }, a = answerKnock(k), b = answerKnock({ ...k, again: 2 });
      expect(a.line.length).toBeGreaterThan(3);
      expect(b.open).toBe(a.open);
      if (!a.open) expect(b.line).not.toBe(a.line);
    }
  });
});

describe('a load on the back', () => {
  it('a light pack is not felt; a full one halves the pace and costs breath', () => {
    expect(loadPace(LOAD_FELT * 40, 40)).toBe(1);
    expect(loadPace(28, 40)).toBeCloseTo(0.8425, 2);
    expect(loadPace(40, 40)).toBeCloseTo(0.5, 2);
    let last = 1.01;
    for (let kg = 0; kg <= 50; kg += 2) { const p = loadPace(kg, 40); expect(p).toBeLessThanOrEqual(last); last = p; }
    expect(loadBreath(0.2)).toBe(1);
    expect(loadBreath(1)).toBeGreaterThan(1.5);
  });
});

describe('a hedge along a field', () => {
  it('has a gap within twelve metres, along any line, and still stands for the most part', () => {
    let open = 0, all = 0;
    for (let k = 0; k < 60; k++) {
      for (const along of ['x', 'z'] as const) {
        let run = 0;
        for (let s = 0; s < 300; s += 0.5) {
          const o = along === 'x' ? hedgeOpen(s + k * 311, k * 97.3) : hedgeOpen(k * 97.3, s + k * 311);
          all++; if (o) { open++; run = 0; } else { run += 0.5; expect(run).toBeLessThanOrEqual(12.5); }
        }
      }
    }
    expect(open / all).toBeGreaterThan(0.4);
    expect(open / all).toBeLessThan(0.7);
  });
});

describe('hands at work', () => {
  it('lift what the work is about, never the air', () => {
    expect(liftLoad('Fetching water')).toBe('bucket');
    expect(liftLoad('Stacking firewood')).toBe('bundle_wood');
    expect(liftLoad('Carrying grain to the mill')).toBe('sack');
    expect(liftLoad('Something else')).toBe('basket');
  });
});

describe('the tale after the smithy', () => {
  it('talks like people do, and does not lecture: no speech over 75 words, no scene over sixteen lines', () => {
    const ids = [...SCENES.keys()], from = ids.indexOf('dapple'), to = ids.indexOf('finale');
    expect(from).toBeGreaterThan(0);
    for (const id of ids.slice(from, to + 1)) {
      const s = SCENES.get(id)!;
      expect(s.lines.length, id).toBeLessThanOrEqual(16);
      for (const l of s.lines) expect(l.text.split(/\s+/).length, `${id}: ${l.text}`).toBeLessThanOrEqual(75);
    }
  });
});
