import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { paintLeafAtlas } from '../../src/assets/core/leafAtlas';
import { LEAF_ALPHA_TEST } from '../../src/assets/core/materials';
import { LEAF_U0 } from '../../src/assets/core/builder';
import { buildPlantGeometry } from '../../src/assets/vegetation/index';
import { PLANTS } from '../../src/assets/vegetation/plants';
import { createAssetLibrary } from '../../src/assets/library';

describe('leaf-cluster cards (the targeted visual upgrade)', () => {
  it('the atlas has an opaque white strip and leaves with holes between them', () => {
    const px = paintLeafAtlas();
    const N = 64;
    for (let y = 0; y < N; y += 7) for (let x = 0; x < 8; x++) expect(px[(y * N + x) * 4 + 3]).toBe(255);
    let solid = 0, hole = 0;
    for (let y = 0; y < N; y++) for (let x = 8; x < N; x++) (px[(y * N + x) * 4 + 3] > 0 ? solid++ : hole++);
    const f = solid / (solid + hole);
    expect(f).toBeGreaterThan(0.35);
    expect(f).toBeLessThan(0.85);
  });

  it('broadleaf crowns are cards at LOD 0 and 1, with atlas UVs; bark samples the white strip', () => {
    for (const kind of ['oak', 'beech', 'birch', 'ash', 'willow', 'apple'] as const) {
      expect(PLANTS[kind].cards, kind).toBe(true);
      const g0 = buildPlantGeometry(kind, 0);
      const uv = g0.getAttribute('uv');
      expect(uv, kind).toBeTruthy();
      let cards = 0, plain = 0;
      for (let i = 0; i < uv.count; i++) (uv.getX(i) >= LEAF_U0 - 1e-6 ? cards++ : plain++);
      expect(cards, kind).toBeGreaterThan(60);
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
