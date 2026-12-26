import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GRASS_ATLAS, LEAF_ATLAS_SIZE, coverageMips, paintGrassAtlas, paintLeafAtlas } from '../../src/assets/core/leafAtlas';
import { LEAF_ALPHA_TEST } from '../../src/assets/core/materials';
import { LEAF_TILES, NO_CARD_UV } from '../../src/assets/core/builder';
import { buildPlantGeometry } from '../../src/assets/vegetation/index';
import { PLANTS } from '../../src/assets/vegetation/plants';
import { createAssetLibrary } from '../../src/assets/library';

describe('leaf-cluster cards (the targeted visual upgrade)', () => {
  it('the atlas has an opaque white corner, and four sprays of leaves with holes between them', () => {
    const px = paintLeafAtlas(), N = LEAF_ATLAS_SIZE, H = N / 2;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) expect(px[(y * N + x) * 4 + 3]).toBe(255);
    for (const [name, i] of Object.entries(LEAF_TILES)) {
      const x0 = (i % 2) * H, y0 = Math.floor(i / 2) * H;
      let solid = 0;
      const tones = new Set<number>();
      for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) { const o = ((y0 + y) * N + x0 + x) * 4; if (px[o + 3] > 115) { solid++; tones.add(px[o]); } }
      expect(solid / (H * H), name).toBeGreaterThan(0.25);
      expect(solid / (H * H), name).toBeLessThan(0.85);
      // separate leaves, each its own tone
      expect(tones.size, name).toBeGreaterThan(60);
    }
  });

  it('far mip levels keep as much of the leaves as the full picture (trees do not go bare with distance)', () => {
    const px = paintGrassAtlas(), { w, h } = GRASS_ATLAS;
    const mips = coverageMips(px, w, h, 2, 1);
    const cover = (d: Uint8Array): number => { let n = 0; for (let o = 3; o < d.length; o += 4) if (d[o] >= LEAF_ALPHA_TEST * 255) n++; return n / (d.length / 4); };
    const full = cover(px);
    expect(mips.at(-1)!.width).toBe(1);
    for (const m of mips.slice(1, 5)) expect(Math.abs(cover(m.data) - full), `${m.width}`).toBeLessThan(0.06);
  });

  it('crowns are cards at LOD 0 and 1, each in its own quarter of the atlas; bark samples the white corner', () => {
    for (const kind of ['oak', 'beech', 'birch', 'ash', 'willow', 'apple', 'pine', 'spruce'] as const) {
      expect(PLANTS[kind].cards, kind).toBe(true);
      const uv = buildPlantGeometry(kind, 0).getAttribute('uv');
      expect(uv, kind).toBeTruthy();
      let cards = 0, plain = 0;
      for (let i = 0; i < uv.count; i++) (Math.abs(uv.getX(i) - NO_CARD_UV[0]) > 1e-6 ? cards++ : plain++);
      expect(cards, kind).toBeGreaterThan(200);
      expect(plain, kind).toBeGreaterThan(30);
      expect(buildPlantGeometry(kind, 1).getAttribute('uv'), kind).toBeTruthy();
      expect(buildPlantGeometry(kind, 2).getAttribute('uv'), kind).toBeUndefined();
    }
  });

  it('the cards material alpha-tests the atlas at 0.45, its shadows too', () => {
    const lib = createAssetLibrary();
    const k = lib.vegetation('oak', 0) as unknown as { material: THREE.MeshLambertMaterial; depthMaterial: THREE.MeshDepthMaterial };
    expect(k.material.alphaTest).toBe(LEAF_ALPHA_TEST);
    expect(LEAF_ALPHA_TEST).toBe(0.45);
    expect(k.material.map).toBeTruthy();
    expect(k.material.side).toBe(THREE.DoubleSide);
    expect(k.depthMaterial.alphaTest).toBe(0.45);
    const far = lib.vegetation('oak', 2) as unknown as { material: THREE.MeshLambertMaterial };
    expect(far.material.map).toBeFalsy();
  });
});
