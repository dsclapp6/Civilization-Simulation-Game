// Instancing kits for vegetation: one geometry + one material per kind/LOD, sharing a
// per-kind FoliageUniforms block that setEnvironment updates from the phenology tables.
import * as THREE from 'three';
import type { AssetEnvironment, CoverKind, InstancedKit } from '../types';
import type { ScatterKind } from '../../world/types';
import { MeshBuilder } from '../core/builder';
import { createFoliageUniforms, createVegetationDepthMaterial, createVegetationMaterial, type FoliageUniforms, type SharedUniforms } from '../core/materials';
import { applyPhenology } from './phenology';
import { COVER, PLANTS, type PlantSpec } from './plants';

/** InstancedKit plus the matching shadow depth material (additive to the contract). */
export interface VegetationKit extends InstancedKit {
  /** Assign to InstancedMesh.customDepthMaterial so shadows follow sway and leaf fall. */
  depthMaterial: THREE.Material;
  /** Triangle count of the geometry. */
  triangles: number;
  /** Approximate height at scale 1. */
  height: number;
}

/** How far off ivy is still drawn (m, from the building's middle). */
export const IVY_REACH = 90;

export interface VegetationKits {
  get(kind: ScatterKind, lod: 0 | 1 | 2): VegetationKit;
  /** Valheim pass: ground cover, each kind with its own material (own distance fade), tinted like the plant it mimics. */
  cover(kind: CoverKind): VegetationKit;
  /** The ivy of old walls (buildings/ivy.ts): the leaf cards' material, cut away and thinned like the walls it grows on. */
  ivy(): THREE.Material;
  update(env: AssetEnvironment): void;
  dispose(): void;
}

export function buildPlantGeometry(kind: ScatterKind, lod: 0 | 1 | 2): THREE.BufferGeometry {
  return plantGeometry(PLANTS[kind], lod, kind.length * 31 + lod);
}

/** Ground-cover geometry (COVER): one LOD, drawn only near the camera. */
export function buildCoverGeometry(kind: CoverKind): THREE.BufferGeometry {
  return plantGeometry(COVER[kind], 0, kind.length * 37 + 5);
}

function plantGeometry(spec: PlantSpec, lod: 0 | 1 | 2, seed: number): THREE.BufferGeometry {
  const b = new MeshBuilder(seed);
  b.jitter = 0.05;
  b.flags = 1;
  spec.build(b, lod);
  const g = b.toGeometry({ leaf: true, sway: true, uv: spec.cards === 'grass' || (!!spec.cards && lod <= 1) })!;
  if (spec.soft) bendNormalsUp(g, 0.3);
  else if (spec.phen !== 'none') {
    // Round the lighting across each leaf clump while keeping its silhouette
    // and the facets of the bark. Bake this once per kit, never per tree.
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    const center = g.getAttribute('aCenter'), leaf = g.getAttribute('aLeaf');
    const dir = new THREE.Vector3(), face = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      if (leaf.getX(i) < 0 || center.getY(i) <= 0) continue;
      dir.set(p.getX(i) - center.getX(i), p.getY(i) - center.getY(i), p.getZ(i) - center.getZ(i)).normalize();
      face.fromBufferAttribute(n, i).lerp(dir, 0.65);
      face.y += 0.23;
      face.normalize();
      n.setXYZ(i, face.x, face.y, face.z);
    }
  }
  return g;
}

/** Replace face normals with mostly-up normals (thin plants lit like the ground beneath them). */
export function bendNormalsUp(g: THREE.BufferGeometry, keep: number): void {
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) {
    let x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    if (y < 0) { x = -x; y = -y; z = -z; }
    x *= keep; y = y * keep + 1; z *= keep;
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(i, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
}

export function createVegetationKits(u: SharedUniforms): VegetationKits {
  const foliage = new Map<ScatterKind, FoliageUniforms>();
  const kits = new Map<string, VegetationKit>();
  const mats = new Map<string, { m: THREE.Material; d: THREE.Material }>();
  let last: AssetEnvironment | null = null;

  const fol = (kind: ScatterKind): FoliageUniforms => {
    let f = foliage.get(kind);
    if (!f) {
      f = createFoliageUniforms();
      foliage.set(kind, f);
      if (last) applyPhenology(PLANTS[kind].phen, last.season, last.seasonProgress, f);
    }
    return f;
  };
  // one material per (kind, lod): same shader program, but each lod carries its own distance
  // cross-fade window (material.userData.lodFade), so neighbouring bands can fade into each other
  const matsFor = (kind: ScatterKind, lod: number) => {
    const mk = `${kind}|${lod}`;
    let m = mats.get(mk);
    if (!m) {
      const f = fol(kind);
      const ds = PLANTS[kind].doubleSided;
      // leaf-cluster cards at the near and middle LODs (alpha-tested atlas); the farthest keeps its solid crown
      const cards = PLANTS[kind].cards === 'grass' ? 'grass' as const : !!PLANTS[kind].cards && lod <= 1;
      m = { m: createVegetationMaterial(u, f, ds, !!PLANTS[kind].soft, cards), d: createVegetationDepthMaterial(u, f, ds, cards) };
      if (!PLANTS[kind].soft && PLANTS[kind].phen !== 'none') (m.m as THREE.MeshLambertMaterial).flatShading = false;
      m.m.name = `veg:${kind}`;
      mats.set(mk, m);
    }
    return m;
  };

  const covers = new Map<CoverKind, VegetationKit>();
  const coverMats: THREE.Material[] = [];
  let ivyFol: FoliageUniforms | null = null, ivyMat: THREE.Material | null = null;
  return {
    ivy() {
      if (!ivyMat) {
        ivyFol = createFoliageUniforms();
        if (last) applyPhenology('ivy', last.season, last.seasonProgress, ivyFol);
        ivyMat = createVegetationMaterial(u, ivyFol, true, false, true, true);
        (ivyMat as THREE.MeshLambertMaterial).flatShading = false;
        ivyMat.name = 'veg:ivy';
        ivyMat.userData.lodFade.value.set(-2, -1, IVY_REACH - 14, IVY_REACH);
      }
      return ivyMat;
    },
    cover(kind) {
      let k = covers.get(kind);
      if (!k) {
        const spec = COVER[kind];
        const geometry = buildCoverGeometry(kind);
        const f = fol(spec.like);
        const m = createVegetationMaterial(u, f, spec.doubleSided, !!spec.soft, spec.cards);
        m.name = `cover:${kind}`;
        const d = createVegetationDepthMaterial(u, f, spec.doubleSided, spec.cards);
        coverMats.push(m, d);
        const bb = geometry.boundingBox!;
        k = {
          geometry, material: m, depthMaterial: d,
          radius: geometry.boundingSphere!.radius + geometry.boundingSphere!.center.length(),
          triangles: geometry.getAttribute('position').count / 3,
          height: bb.max.y,
        };
        covers.set(kind, k);
      }
      return k;
    },
    get(kind, lod) {
      const key = `${kind}|${lod}`;
      let k = kits.get(key);
      if (!k) {
        const geometry = buildPlantGeometry(kind, lod);
        const { m, d } = matsFor(kind, lod);
        const bb = geometry.boundingBox!;
        k = {
          geometry, material: m, depthMaterial: d,
          radius: geometry.boundingSphere!.radius + geometry.boundingSphere!.center.length(),
          triangles: geometry.getAttribute('position').count / 3,
          height: bb.max.y,
        };
        kits.set(key, k);
      }
      return k;
    },
    update(env) {
      last = env;
      for (const [kind, f] of foliage) applyPhenology(PLANTS[kind].phen, env.season, env.seasonProgress, f);
      if (ivyFol) applyPhenology('ivy', env.season, env.seasonProgress, ivyFol);
    },
    dispose() {
      ivyMat?.dispose();
      ivyMat = null;
      for (const k of covers.values()) k.geometry.dispose();
      for (const m of coverMats) m.dispose();
      covers.clear();
      coverMats.length = 0;
      for (const k of kits.values()) k.geometry.dispose();
      for (const m of mats.values()) { m.m.dispose(); m.d.dispose(); }
      kits.clear();
      mats.clear();
    },
  };
}
