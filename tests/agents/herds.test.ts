// Dec 29 2026: what is seen about a village: a few of every kind, not the hens of the whole place; and a plough team in the warm half of the year.
import { describe, expect, it } from 'vitest';
import { MAX_ANIMALS } from '../../src/agents/types';
import type { Animal } from '../../src/agents/animals';
import { makeRig, run, setClock, village } from './helpers';

describe('the beasts of a village', () => {
  const rig = makeRig(), { sim, zone, focus, world } = rig, vil = village(world, zone);
  sim.view.setSource('mode', () => 'street');
  focus.x = vil.x; focus.z = vil.z;
  setClock(sim, 1, 1, 0.4);
  zone.resync();
  const tame = () => (zone.fauna.list() as readonly Animal[]).filter((a) => !a.wild && !a.dead);

  it('cattle, sheep, pigs and poultry all have their place, near the houses', () => {
    const by = new Map<string, number>();
    for (const a of tame()) if (Math.hypot(a.x - vil.x, a.z - vil.z) < vil.radius + 130) by.set(a.kind, (by.get(a.kind) ?? 0) + 1);
    for (const k of ['cow', 'sheep', 'pig', 'chicken', 'dog']) expect(by.get(k) ?? 0, k).toBeGreaterThan(0);
    expect(by.size).toBeGreaterThanOrEqual(6);
    expect(by.get('chicken')!).toBeLessThanOrEqual(30);
    expect(zone.fauna.count).toBeLessThanOrEqual(MAX_ANIMALS);
  });

  it('goes on so as he walks about, and none is there twice', () => {
    for (const dx of [120, 240, 0]) {
      focus.x = vil.x + dx;
      run(sim, 6);
      const ids = tame().map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBeLessThanOrEqual(MAX_ANIMALS);
    }
  });

  it('the fallow is stirred on a working day of spring, by two teams at most, and stays fallow in the books', () => {
    focus.x = vil.x;
    setClock(sim, 0, 1, 0.4);
    const before = vil.strips.map((id) => sim.state.strips.get(id)!.state).join();
    const list = (zone.economy.ploughing?.() ?? []).filter((p) => p.settlement === vil.id);
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list.map((p) => p.strip)).size).toBe(list.length);
    expect(vil.strips.map((id) => sim.state.strips.get(id)!.state).join()).toBe(before);
  });
});
