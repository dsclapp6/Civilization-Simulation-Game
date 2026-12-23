import { describe, expect, it } from 'vitest';
import { generateBuilding, normalizeRequest, runRecipe, triBudget } from '../../src/assets/buildings/index';
import { AO_BASE, AO_EAVE, bakeShade } from '../../src/assets/buildings/shading';
import { F, Layer, Mat } from '../../src/assets/core/builder';
import { CULTURES } from '../../src/core/domain';

describe('baked building shade (Valheim pass)', () => {
  it('darkens wall feet towards 0.55 and wall tops under the eaves towards 0.65, and leaves panes and roofs alone', () => {
    const { b } = runRecipe(normalizeRequest({ kind: 'cottage', level: 2, culture: 'anglo', seed: 3 }), false, 2);
    const k = bakeShade(b);
    expect(k.length).toBe(b.triCount * 3);
    let foot = 1, top = 1, panes = 0, roofs = 0;
    for (let t = 0; t < b.triCount; t++) {
      for (let v = 0; v < 3; v++) {
        const y = b.pos[t * 9 + v * 3 + 1], kv = k[t * 3 + v];
        if (b.tMat[t] === Mat.Window) { panes++; expect(kv).toBe(1); }
        if (b.tLayer[t] === Layer.Roof) { roofs++; expect(kv).toBe(1); }
        if (b.tFlags[t] & F.NoAO) expect(kv).toBe(1);
        if (b.tLayer[t] === Layer.Wall && y < 0.35) foot = Math.min(foot, kv);
        if (b.tLayer[t] === Layer.Wall && y > 2.8 && y < 3) top = Math.min(top, kv);
        expect(kv).toBeGreaterThanOrEqual(1 - AO_BASE - AO_EAVE - 1e-6);
        expect(kv).toBeLessThanOrEqual(1);
      }
    }
    expect(panes).toBeGreaterThan(0);
    expect(roofs).toBeGreaterThan(0);
    expect(foot).toBeLessThan(0.7);
    expect(foot).toBeGreaterThan(0.5);
    expect(top).toBeLessThan(0.7);
  });

  it('keeps the extra LOD0 detail where the budget allows and drops it where it would not', () => {
    let rich = 0, plain = 0;
    for (const culture of CULTURES) {
      for (const kind of ['cottage', 'longhouse', 'smithy', 'keep_stone'] as const) {
        const g = generateBuilding(normalizeRequest({ kind, level: 1, culture, seed: 1 }));
        expect(g.triangles, `${kind} ${culture}`).toBeLessThanOrEqual(triBudget(kind, 1));
        if (g.rich === 2) rich++; else plain++;
        for (const geo of g.geos) geo?.dispose();
        // coarser models never carry it
        const l1 = generateBuilding(normalizeRequest({ kind, level: 1, culture, seed: 1, lod: 1 }));
        expect(l1.rich).toBe(0);
        for (const geo of l1.geos) geo?.dispose();
      }
    }
    expect(rich).toBeGreaterThan(plain);
  });

  it('deep reveals stand proud of the wall round windows and doors', () => {
    const n = normalizeRequest({ kind: 'cottage', level: 2, culture: 'anglo', seed: 3 });
    const flat = runRecipe(n, false, 0).b, deep = runRecipe(n, false, 1).b;
    const detail = (b: typeof flat) => { let c = 0; for (let t = 0; t < b.triCount; t++) if (b.tLayer[t] === Layer.Detail) c++; return c; };
    expect(detail(deep)).toBeGreaterThan(detail(flat));
  });
});
