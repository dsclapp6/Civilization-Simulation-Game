// Hero pass (docs/HERO.md): a few villages stand on the mountain tops.
import { describe, expect, it } from 'vitest';
import { generateWorld } from '../../src/world/generate';

describe('highland villages', () => {
  it('puts a few villages on high, level summits', () => {
    const w = generateWorld('highland-1', { highland: true });
    const hi = w.settlements.filter((s) => s.highland);
    const heights = hi.map((s) => Math.round(w.heightAt(s.x, s.z)));
    console.log(`highland: ${hi.length} of ${w.settlements.length}: ${hi.map((s, i) => `${s.name}@${heights[i]}m`).join(', ')}`);
    expect(hi.length).toBeGreaterThan(0);
    for (const h of heights) expect(h).toBeGreaterThan(130);
    for (const s of hi) expect(s.kind).toBe('village');
  }, 200000);

  it('adds none without the option, so older saves regenerate the world they were made in', () => {
    const a = generateWorld('highland-1');
    expect(a.settlements.some((s) => s.highland)).toBe(false);
  }, 200000);
});

describe('a countryside thick with villages', () => {
  it('has about a third more villages and a few more cities with the option', () => {
    const t0 = Date.now();
    const a = generateWorld('villages-1');
    const t1 = Date.now();
    const b = generateWorld('villages-1', { moreVillages: true, highland: true });
    const t2 = Date.now();
    const count = (w: typeof a, k: string): number => w.settlements.filter((s) => s.kind === k).length;
    console.log(`villages ${count(a, 'village')} -> ${count(b, 'village')}, cities ${count(a, 'city')} -> ${count(b, 'city')}, towns ${count(a, 'town')} -> ${count(b, 'town')}; ${t1 - t0} ms -> ${t2 - t1} ms`);
    expect(count(b, 'village')).toBeGreaterThan(count(a, 'village') * 1.2);
    expect(count(b, 'city')).toBeGreaterThan(count(a, 'city'));
  }, 300000);
});
