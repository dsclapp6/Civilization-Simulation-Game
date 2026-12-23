// The lords' flags as they are drawn (docs/OUTFITS.md §Flags and livery): render/vegetation/villageFlags, assets/buildings/flags.
import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { buildBannerCloth, buildBannerPole, buildFlagGeometry } from '../../src/assets/buildings/flags';
import { createAssetLibrary } from '../../src/assets/library';
import type { BannerView, Heraldry } from '../../src/core/view';
import { VillageFlags } from '../../src/render/vegetation/villageFlags';

const red: Heraldry = { field: 0x9b1c1c, charge: 0xe8d44a, pattern: 0 }, blue: Heraldry = { field: 0x24439b, charge: 0xffffff, pattern: 5 };
const finite = (g: THREE.BufferGeometry): boolean => Array.from(g.getAttribute('position').array).every(Number.isFinite);

describe('flags with arms', () => {
  it('every design makes a sound cloth with the charge on both faces, within its bounds', () => {
    for (let pattern = 0; pattern < 12; pattern++) {
      for (const form of ['standard', 'gonfalon'] as const) {
        const g = buildBannerCloth(form, { ...red, pattern });
        expect(finite(g), `${form} ${pattern}`).toBe(true);
        g.computeBoundingBox();
        const b = g.boundingBox!;
        expect(b.max.y).toBeLessThan(7); expect(b.min.y).toBeGreaterThan(1.4);
        expect(g.getAttribute('aSway')).toBeDefined();
        const z = Array.from(g.getAttribute('position').array).filter((_, i) => i % 3 === 2);
        expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.02);
        // woven whatever its colour: one surface over the whole cloth
        expect(new Set(Array.from(g.getAttribute('aTex').array)).size).toBe(1);
        g.dispose();
      }
      const f = buildFlagGeometry(2, 1.2, red.field, undefined, 'flag', { ...red, pattern });
      expect(finite(f)).toBe(true);
      f.dispose();
    }
    for (const form of ['standard', 'gonfalon'] as const) expect(finite(buildBannerPole(form))).toBe(true);
  });

  it('draws poles together and one cloth to a coat of arms, follows changes and clears away', () => {
    const f = new VillageFlags(createAssetLibrary(), () => 3);
    const at = (form: 'standard' | 'gonfalon', x: number, arms: Heraldry): BannerView => ({ form, settlement: 1, x, z: 0, yaw: 0.5, arms });
    const list = [at('standard', 0, red), at('gonfalon', 10, red), at('gonfalon', 20, red), at('gonfalon', 900, blue)];
    f.update(list, 1, 1, 0, 0.016);
    expect(f.count).toBe(4);
    const n = (): number => f.root.children.length;
    const first = n();
    expect(first).toBe(5); // two kinds of pole, a red standard, red and blue banners
    f.update(list, 1, 1, 0, 0.016);
    expect(n()).toBe(first);
    // the red lord loses the place
    f.update(list.map((b) => ({ ...b, arms: blue })), 2, 1, 0, 0.016);
    expect(n()).toBe(4);
    f.update([], 3, 1, 0, 0.016);
    expect(n()).toBe(0);
    f.dispose();
  });
});
