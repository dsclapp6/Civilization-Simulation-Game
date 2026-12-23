import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  glbAvailable, harmonizeMaterials, instantiateLoaded, loadGlbAsset, peekGlb, registerGlbScene, resetGlbRegistry,
} from '../../src/assets/glbRegistry';

function box(h: number, mat: THREE.Material = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 1 })): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, 0.5), mat);
  m.position.y = h / 2 - 0.3; // authored a little below the origin
  g.add(m);
  return g;
}

describe('GLB registry (imported models)', () => {
  it('resolves null headless and does not claim any models', async () => {
    resetGlbRegistry();
    expect(await loadGlbAsset('animals/horse.glb')).toBeNull();
    expect(peekGlb('animals/horse.glb')).toBeNull();
    expect(glbAvailable()).toBe(false);
  });

  it('harmonizes materials: matte, faceted, nearest sRGB textures, shadows', () => {
    const tex = new THREE.Texture();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.1, metalness: 0.9, map: tex });
    const g = box(1, mat);
    harmonizeMaterials(g);
    const mesh = g.children[0] as THREE.Mesh;
    expect(mesh.castShadow).toBe(true);
    expect(mat.roughness).toBeGreaterThanOrEqual(0.78);
    expect(mat.metalness).toBeLessThanOrEqual(0.25);
    expect(mat.flatShading).toBe(true);
    expect(tex.magFilter).toBe(THREE.NearestFilter);
    expect(tex.colorSpace).toBe(THREE.SRGBColorSpace);
  });

  it('instances scale to a height and stand on the ground', () => {
    resetGlbRegistry();
    const a = registerGlbScene('characters/knight.glb', box(2));
    const inst = instantiateLoaded(a, 1.8);
    inst.root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(inst.root);
    expect(b.max.y - b.min.y).toBeCloseTo(1.8, 3);
    expect(b.min.y).toBeCloseTo(0, 3);
    expect(glbAvailable()).toBe(true);
    resetGlbRegistry();
  });
});
