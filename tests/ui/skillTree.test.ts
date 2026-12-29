import { describe, expect, it } from 'vitest';
import { TREE_H, TREE_W, nodeIcon, treeBackdrop, treePlan } from '../../src/ui/panels/skillTree';
import { pathsOf, skillNodes } from '../../src/sim/hero/skills';
import type { HeroClass } from '../../src/sim/hero/types';

describe('the class skills as a progression chart', () => {
  for (const cls of ['knight', 'archer', 'thief'] as HeroClass[]) {
    it(`${cls}: every skill has its own place, tier after tier from left to right, each path in its own lane`, () => {
      const nodes = skillNodes(cls), plan = treePlan(nodes, pathsOf(cls));
      expect(plan.spots.map((s) => s.id).sort()).toEqual(nodes.map((n) => n.id).sort());
      for (const s of plan.spots) {
        expect(s.x - s.r).toBeGreaterThan(0); expect(s.x + s.r).toBeLessThan(TREE_W);
        expect(s.y - s.r).toBeGreaterThan(0); expect(s.y + s.r).toBeLessThan(TREE_H);
        for (const o of plan.spots) if (o.tier > s.tier) expect(o.x).toBeGreaterThan(s.x + 60);
        const lane = plan.lanes.find((l) => l.path === s.path);
        if (s.path) { expect(s.y - s.r).toBeGreaterThan(lane!.top); expect(s.y + s.r).toBeLessThan(lane!.top + lane!.h); }
        for (const o of plan.spots) if (o !== s) expect(Math.hypot(o.x - s.x, o.y - s.y), `${s.id} over ${o.id}`).toBeGreaterThan(s.r + o.r + 6);
      }
      // each hangs on something
      for (const s of plan.spots) expect(plan.limbs.some((l) => l.to === s.id || l.from === s.id)).toBe(true);
      for (const n of nodes) expect(nodeIcon(n)).toBeTruthy();
    });
  }
  it('a line is lit only where both its ends are learned', () => {
    const plan = treePlan(skillNodes('knight'), pathsOf('knight'));
    const sap = (lit: (id: string) => boolean): number => (treeBackdrop('knight', plan, lit, () => true).match(/mu-stree-sap/g) ?? []).length;
    expect(sap(() => false)).toBe(0);
    expect(sap((id) => id === 'knight.trunk.vigour')).toBe(1);
    expect(sap((id) => id === 'knight.templar.saint')).toBe(0);
    expect(sap(() => true)).toBe(plan.limbs.length);
  });
});
