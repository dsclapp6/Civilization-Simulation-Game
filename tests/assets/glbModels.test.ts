import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { preloadGlbModels, registerGlbScene, resetGlbRegistry } from '../../src/assets/glbRegistry';
import { extractGlbMesh } from '../../src/assets/glbRig';
import { simplifyGlbMesh } from '../../src/assets/glbSimplify';
import { animalModel, glbQuadBody } from '../../src/assets/animals/glbQuad';
import { quadSpec } from '../../src/assets/animals/kinds';
import { Q_BONES, QB, quadDims } from '../../src/assets/animals/quadruped';
import { fitStatic } from '../../src/assets/characters/human/glbItems';
import { itemGeometry } from '../../src/assets/characters/human/items';
import { buildProp } from '../../src/assets/props/props';

const mat = (name: string, color = 0x8a6440): THREE.MeshStandardMaterial => {
  const m = new THREE.MeshStandardMaterial({ color });
  m.name = name;
  return m;
};

/** A box mesh at a place (a static model piece). */
function boxAt(w: number, h: number, d: number, x: number, y: number, z: number, m = mat('Wood')): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/**
 * A little skinned quadruped on the farm rig's bone names (sheep, pig): +z forward, legs to the ground. Every vertex is
 * skinned to the bone its place says, like an exported model.
 */
function farmBeast(): THREE.Group {
  const root = new THREE.Group();
  const bones = new Map<string, THREE.Bone>();
  const world = new Map<string, THREE.Vector3>();
  const bone = (name: string, parent: string | null, x: number, y: number, z: number): void => {
    const b = new THREE.Bone();
    b.name = name;
    const p = parent ? world.get(parent)! : new THREE.Vector3();
    b.position.set(x - p.x, y - p.y, z - p.z);
    (parent ? bones.get(parent)! : root).add(b);
    bones.set(name, b);
    world.set(name, new THREE.Vector3(x, y, z));
  };
  bone('Hips', null, 0, 0.55, -0.35);
  bone('Torso', 'Hips', 0, 0.6, 0);
  bone('Shoulders', 'Torso', 0, 0.6, 0.35);
  bone('Neck', 'Shoulders', 0, 0.75, 0.5);
  bone('Head', 'Neck', 0, 0.9, 0.65);
  for (const [s, x] of [['L', 0.15], ['R', -0.15]] as const) {
    for (const [f, z, top] of [['Front', 0.35, 'Shoulders'], ['Back', -0.35, 'Hips']] as const) {
      bone(`${f}UpLeg${s}`, top, x, 0.45, z);
      bone(`${f}LowLeg${s}`, `${f}UpLeg${s}`, x, 0.25, z);
      bone(`${f}Foot${s}`, `${f}LowLeg${s}`, x, 0.03, z);
    }
  }
  const list = [...bones.values()];
  const skeleton = new THREE.Skeleton(list);
  const ids = new Map(list.map((b, i) => [b.name, i]));
  const piece = (geo: THREE.BufferGeometry, at: THREE.Vector3, m: THREE.Material, boneAt: (p: THREE.Vector3) => string): void => {
    geo.translate(at.x, at.y, at.z);
    const pos = geo.attributes.position;
    const si = new Uint16Array(pos.count * 4), sw = new Float32Array(pos.count * 4);
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); si[i * 4] = ids.get(boneAt(p))!; sw[i * 4] = 1; }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const mesh = new THREE.SkinnedMesh(geo, m);
    root.add(mesh);
    root.updateMatrixWorld(true);
    mesh.bind(skeleton);
  };
  const wool = mat('Main', 0xe8e0cc);
  piece(new THREE.BoxGeometry(0.4, 0.4, 1.0, 2, 2, 6), new THREE.Vector3(0, 0.6, 0), wool, (p) => (p.z < -0.2 ? 'Hips' : p.z > 0.2 ? 'Shoulders' : 'Torso'));
  piece(new THREE.BoxGeometry(0.14, 0.14, 0.24, 1, 1, 2), new THREE.Vector3(0, 0.8, 0.56), wool, () => 'Neck');
  piece(new THREE.BoxGeometry(0.16, 0.16, 0.22), new THREE.Vector3(0, 0.92, 0.72), mat('Face', 0x3a3028), () => 'Head');
  for (const [s, x] of [['L', 0.15], ['R', -0.15]] as const) {
    for (const [f, z] of [['Front', 0.35], ['Back', -0.35]] as const) {
      piece(new THREE.BoxGeometry(0.08, 0.45, 0.08, 1, 6, 1), new THREE.Vector3(x, 0.225, z), mat('Legs', 0x3a3028),
        (p) => (p.y < 0.05 ? `${f}Foot${s}` : p.y < 0.25 ? `${f}LowLeg${s}` : `${f}UpLeg${s}`));
    }
  }
  return root;
}

describe('imported models (asset pass)', () => {
  it('preloading resolves at once headless', async () => {
    resetGlbRegistry();
    await expect(preloadGlbModels(50)).resolves.toBeUndefined();
  });

  it('reads a skinned model: joints by name, weights, and a rigid piece hung on a bone follows that bone', () => {
    const scene = farmBeast();
    const horn = boxAt(0.04, 0.2, 0.04, 0, 0.12, 0, mat('Horn'));
    scene.getObjectByName('Head')!.add(horn);
    const m = extractGlbMesh(scene);
    expect(m.joints).toContain('FrontUpLegL');
    expect(m.vertexCount).toBeGreaterThan(100);
    const head = m.joints.indexOf('Head');
    const hornMat = m.materials.indexOf('Horn');
    for (let i = 0; i < m.vertexCount; i++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += m.skinWeight[i * 4 + k];
      expect(sum).toBeCloseTo(1, 4);
      if (m.mat[i] === hornMat) expect(m.skinJoint[i * 4]).toBe(head);
    }
    // the bind pose is where the pieces were put: feet on the ground, the head up front
    expect(m.min[1]).toBeCloseTo(0, 3);
    expect(m.max[2]).toBeGreaterThan(0.8);
  });

  it('simplifies to the budget and keeps the outline and the materials', () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 24), mat('Steel', 0x888888)));
    g.add(boxAt(0.2, 1.6, 0.2, 0, -1.2, 0, mat('Wood')));
    const m = extractGlbMesh(g);
    expect(m.index.length / 3).toBeGreaterThan(1200);
    const s = simplifyGlbMesh(m, 200);
    expect(s.index.length / 3).toBeLessThanOrEqual(200);
    expect(s.index.length / 3).toBeGreaterThan(60);
    // nothing is lost from the outline: the bounds hold within a few centimetres
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < s.vertexCount; i++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], s.position[i * 3 + a]); hi[a] = Math.max(hi[a], s.position[i * 3 + a]); }
    for (let a = 0; a < 3; a++) { expect(lo[a]).toBeCloseTo(m.min[a], 1); expect(hi[a]).toBeCloseTo(m.max[a], 1); }
    // both materials are still there, and no triangle mixes them
    expect(new Set(s.mat)).toEqual(new Set([0, 1]));
    for (let t = 0; t < s.index.length; t += 3) {
      expect(s.mat[s.index[t]]).toBe(s.mat[s.index[t + 1]]);
      expect(s.mat[s.index[t]]).toBe(s.mat[s.index[t + 2]]);
    }
    // a model already within its budget is handed back as it is
    expect(simplifyGlbMesh(s, 1000)).toBe(s);
  });

  it('fits an animal model onto the quadruped rig: legs to the ground, bound to the rig, coat-coloured', () => {
    resetGlbRegistry();
    registerGlbScene('animals/sheep.glb', farmBeast());
    const coat = 0x5a4a3a;
    const asset = animalModel('sheep', coat, false, false);
    expect(asset).not.toBeNull();
    const q = quadDims(quadSpec('sheep', coat), 1, false, coat, false);
    const g = glbQuadBody(asset!, q)!;
    expect(g).not.toBeNull();
    expect(g.vertexCount).toBeGreaterThan(100);
    let minY = Infinity, maxY = -Infinity;
    const used = new Set<number>();
    for (let i = 0; i < g.vertexCount; i++) {
      minY = Math.min(minY, g.position[i * 3 + 1]);
      maxY = Math.max(maxY, g.position[i * 3 + 1]);
      used.add(g.skin[i * 4]);
      expect(g.skin[i * 4]).toBeLessThan(Q_BONES);
      expect(g.skin[i * 4 + 1]).toBeLessThan(Q_BONES);
    }
    expect(Math.abs(minY)).toBeLessThan(0.06);
    expect(maxY).toBeLessThan(q.bind[QB.head * 3 + 1] + 0.4);
    for (const b of [QB.body, QB.head, QB.fl1, QB.fr3, QB.hl2, QB.hr1]) expect(used.has(b)).toBe(true);
    // the wool takes the coat colour (dark here), the face keeps its own
    const coatByte = (coat >> 16) & 255;
    let near = 0;
    for (let i = 0; i < g.vertexCount; i++) if (Math.abs(((g.color[i * 3] ?? 0)) - coatByte) < 40) near++;
    expect(near).toBeGreaterThan(g.vertexCount * 0.3);
    resetGlbRegistry();
  });

  it('fits a weapon model to the procedural item: shaft along +Z, the guard at the hilt, the blade beyond', () => {
    resetGlbRegistry();
    // a sword lying along y, guard across x, grip below the guard
    const g = new THREE.Group();
    g.add(boxAt(0.05, 0.8, 0.01, 0, 0.5, 0, mat('Steel', 0xcccccc)));
    g.add(boxAt(0.24, 0.03, 0.03, 0, 0.1, 0, mat('DarkSteel', 0x555555)));
    g.add(boxAt(0.03, 0.1, 0.03, 0, 0.04, 0, mat('Leather', 0x4a3020)));
    const src = extractGlbMesh(g);
    const ref = itemGeometry('sword', null, 0);
    const place = fitStatic(src, ref.position, ref.index);
    const guard = [0, 0, 0], tip = [0, 0, 0], guardEnd = [0, 0, 0];
    place(0, 0.1, 0, guard);
    place(0, 0.9, 0, tip);
    place(0.12, 0.1, 0, guardEnd);
    expect(tip[2]).toBeGreaterThan(guard[2] + 0.5);
    expect(tip[2]).toBeGreaterThan(0.7);
    expect(guard[2]).toBeLessThan(0.2);
    // the guard runs across the edge (item Y), not through the flats (item X)
    expect(Math.abs(guardEnd[1] - guard[1])).toBeGreaterThan(Math.abs(guardEnd[0] - guard[0]));
  });

  it('props take the model when it is there and stay procedural when it is not', () => {
    resetGlbRegistry();
    const proc = buildProp('barrel', 3).b.toGeometry({ mat: 0 })!;
    const procTris = proc.getAttribute('position').count / 3;
    const g = new THREE.Group();
    g.add(boxAt(0.32, 0.4, 0.32, 0, 0.2, 0, mat('Wood')));
    registerGlbScene('props/barrel.glb', g);
    const geo = buildProp('barrel', 3).b.toGeometry({ mat: 0 })!;
    geo.computeBoundingBox();
    const tris = geo.getAttribute('position').count / 3;
    expect([12, 24]).toContain(tris);
    expect(tris).not.toBe(procTris);
    expect(geo.boundingBox!.min.y).toBeCloseTo(0, 3);
    expect(geo.boundingBox!.max.y).toBeCloseTo(0.95, 2);
    resetGlbRegistry();
  });
});
