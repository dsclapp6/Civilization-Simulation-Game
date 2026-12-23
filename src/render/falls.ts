// What is coming down (SimView.falls, docs/WORKSHOPS.md §What gives way). A tree goes over whole on its root and lies there. A building is
// the model it stood as, cut into pieces: a watchtower leans and goes over in one, and breaks where it lands; a burnt house falls in on itself
// from the ridge down; a length of wall spills out from the middle. Every piece's flight is worked out from the seconds since the
// first crack, so nothing here is stepped or kept. The ruin that is left is the building system's own model.
import * as THREE from 'three';
import { CREAK, leanAt, toppleTime } from '../core/falls';
import { hash01 } from '../core/math';
import type { FallView, FxEvent } from '../core/view';
import type { BuildingKind } from '../content/types';
import type { ScatterKind } from '../world/types';
import type { AssetLibrary } from '../assets/types';

/** About this many pieces to a building, and how big a piece is (m). */
const MOST = 26;
const PIECE = 2.7;
const G = 9.8;
/** The last seconds of its time it sinks into the heap. */
const SINK = 5;

interface Piece {
  obj: THREE.Group;
  /** Its middle, in the building's own space. */
  c: THREE.Vector3;
  r: number;
  wait: number; vx: number; vy: number; vz: number; ax: number; ay: number; az: number; rest: number;
  dusted: boolean;
}
interface Placed {
  root: THREE.Group;
  tree: THREE.InstancedMesh | null;
  pieces: Piece[];
  geos: THREE.BufferGeometry[];
  fxT: number;
  landed: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Cuts the geometry of a model into pieces by where each triangle's middle lies. Exported for the tests. */
export function cutUp(meshes: ReadonlyArray<{ geometry: THREE.BufferGeometry; material: THREE.Material; matrix?: THREE.Matrix4 }>, size: number, most: number): Array<{ centre: THREE.Vector3; r: number; parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> }> {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const src = meshes.map((m) => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    if (m.matrix) g.applyMatrix4(m.matrix);
    g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox);
    return { g, material: m.material };
  });
  if (box.isEmpty()) return [];
  const dim = box.getSize(new THREE.Vector3());
  let n = { x: 1, y: 1, z: 1 };
  for (let s = size; ; s *= 1.15) {
    n = { x: Math.max(1, Math.round(dim.x / s)), y: Math.max(1, Math.round(dim.y / s)), z: Math.max(1, Math.round(dim.z / s)) };
    if (n.x * n.y * n.z <= most) break;
  }
  const cells = new Map<number, Map<number, number[]>>();
  src.forEach(({ g }, mi) => {
    const p = g.getAttribute('position');
    for (let t = 0; t + 2 < p.count; t += 3) {
      const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3, cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
      const i = Math.min(n.x - 1, Math.floor(((cx - box.min.x) / Math.max(0.01, dim.x)) * n.x)), j = Math.min(n.y - 1, Math.floor(((cy - box.min.y) / Math.max(0.01, dim.y)) * n.y)), k = Math.min(n.z - 1, Math.floor(((cz - box.min.z) / Math.max(0.01, dim.z)) * n.z));
      const key = i + n.x * (j + n.y * k);
      let by = cells.get(key);
      if (!by) { by = new Map(); cells.set(key, by); }
      const list = by.get(mi);
      if (list) list.push(t); else by.set(mi, [t]);
    }
  });
  const out: ReturnType<typeof cutUp> = [];
  for (const [, by] of [...cells].sort((a, b) => a[0] - b[0])) {
    const bb = new THREE.Box3();
    for (const [mi, tris] of by) { const p = src[mi].g.getAttribute('position'); for (const t of tris) for (let q = 0; q < 3; q++) bb.expandByPoint(v.fromBufferAttribute(p, t + q)); }
    const centre = bb.getCenter(new THREE.Vector3()), parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
    for (const [mi, tris] of by) {
      const g = src[mi].g, piece = new THREE.BufferGeometry();
      for (const name of Object.keys(g.attributes)) {
        const a = g.getAttribute(name) as THREE.BufferAttribute, w = a.itemSize, from = a.array, to = new (from.constructor as new (n: number) => Float32Array)(tris.length * 3 * w);
        tris.forEach((t, i) => { for (let q = 0; q < 3 * w; q++) to[i * 3 * w + q] = from[t * w + q]; });
        if (name === 'position') for (let i = 0; i < to.length; i += 3) { to[i] -= centre.x; to[i + 1] -= centre.y; to[i + 2] -= centre.z; }
        piece.setAttribute(name, new THREE.BufferAttribute(to, w, a.normalized));
      }
      parts.push({ geometry: piece, material: src[mi].material });
    }
    out.push({ centre, r: bb.getSize(v).length() / 2, parts });
  }
  for (const s of src) s.g.dispose();
  return out;
}

export class FallsLayer {
  readonly root = new THREE.Group();
  private readonly placed = new Map<number, Placed>();
  private readonly fxOut: FxEvent[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  count = 0;

  constructor(private readonly assets: AssetLibrary, private readonly heightAt: (x: number, z: number) => number) { this.root.name = 'falls'; }

  private tree(f: FallView, camera: THREE.Camera): Placed {
    const far = Math.hypot(camera.position.x - f.x, camera.position.z - f.z);
    const kit = this.assets.vegetation(f.of as ScatterKind, far < 70 ? 0 : 1);
    const mesh = new THREE.InstancedMesh(kit.geometry, kit.material, 1);
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    if (kit.depthMaterial) mesh.customDepthMaterial = kit.depthMaterial;
    const root = new THREE.Group();
    root.add(mesh);
    return { root, tree: mesh, pieces: [], geos: [], fxT: 0, landed: false };
  }

  private building(f: FallView): Placed {
    const root = new THREE.Group(), out: Placed = { root, tree: null, pieces: [], geos: [], fxT: 0, landed: false };
    // as it stood just before: scorched and holed when fire had it
    const asset = this.assets.building({ kind: f.of as BuildingKind, level: f.level ?? 1, culture: f.culture ?? 'anglo', seed: f.seed, damage: f.how === 'wall' ? 0.25 : 0.5, lod: 1 });
    asset.object.position.set(0, 0, 0); asset.object.rotation.set(0, 0, 0);
    asset.object.updateMatrixWorld(true);
    const meshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material; matrix: THREE.Matrix4 }> = [];
    asset.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || Array.isArray(m.material) || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
      if (m.material.transparent) return;
      meshes.push({ geometry: m.geometry, material: m.material, matrix: m.matrixWorld });
    });
    const half = f.how === 'wall' ? (asset.w / 2) * Math.max(0.35, f.span ?? 1) : Infinity;
    const local = f.dir - f.rot, ox = Math.sin(local), oz = Math.cos(local), top = Math.max(1, asset.height);
    cutUp(meshes, PIECE, MOST).forEach((p, i) => {
      if (Math.abs(p.centre.x) > half + 0.8) { for (const q of p.parts) q.geometry.dispose(); return; }
      const obj = new THREE.Group();
      for (const q of p.parts) {
        const m = new THREE.Mesh(q.geometry, q.material);
        m.castShadow = true; m.receiveShadow = true;
        obj.add(m); out.geos.push(q.geometry);
      }
      const h = p.centre.y / top, a = hash01(f.id, i, 1), b = hash01(f.id, i, 2), c = hash01(f.id, i, 3);
      const piece: Piece = { obj, c: p.centre, r: p.r, wait: 0, vx: 0, vy: 0, vz: 0, ax: (a - 0.5) * 2.4, ay: (b - 0.5) * 1.2, az: (c - 0.5) * 2.4, rest: Math.min(p.r * 0.45, 0.25 + 0.5 * a) * (0.5 + 0.5 * b), dusted: false };
      if (f.how === 'crumble') {
        // the ridge first, inward; then the walls, mostly outward
        piece.wait = CREAK.crumble + (1 - h) * 0.45 + a * 0.2;
        const out1 = h > 0.62 ? -0.25 : 0.35 + 0.9 * b, d = Math.hypot(p.centre.x, p.centre.z) || 1;
        piece.vx = (p.centre.x / d) * out1; piece.vz = (p.centre.z / d) * out1;
      } else if (f.how === 'wall') {
        piece.wait = CREAK.wall + (Math.abs(p.centre.x) / Math.max(1, half)) * 0.35 + a * 0.12;
        const way = b < 0.7 ? 1 : -0.6;
        piece.vx = ox * (0.6 + 2.6 * h) * way + (c - 0.5) * 0.8; piece.vz = oz * (0.6 + 2.6 * h) * way;
        piece.vy = 0.4 * h;
      } else {
        // it breaks where it lands: the pieces run on a little the way it fell
        piece.wait = toppleTime(f.h, f.to) + a * 0.05;
        piece.vx = ox * (0.4 + 2.2 * h) + (b - 0.5) * 2.2; piece.vz = oz * (0.4 + 2.2 * h) + (c - 0.5) * 2.2; piece.vy = 0.8 * a;
        piece.ax *= 0.5; piece.az *= 0.5;
      }
      root.add(obj);
      out.pieces.push(piece);
    });
    asset.dispose();
    return out;
  }

  private puff(kind: FxEvent['kind'], x: number, y: number, z: number, intensity: number): void { this.fxOut.push({ kind, x, y, z, intensity }); }

  update(list: readonly FallView[], camera: THREE.Camera, dt: number): readonly FxEvent[] {
    this.fxOut.length = 0;
    if (list.length === 0 && this.placed.size === 0) return this.fxOut;
    const seen = new Set<number>();
    for (const f of list) {
      seen.add(f.id);
      let p = this.placed.get(f.id);
      if (!p) { p = f.kind === 'tree' ? this.tree(f, camera) : this.building(f); this.placed.set(f.id, p); this.root.add(p.root); }
      const sink = Math.max(0, f.t - (f.life - SINK)) * 0.32;
      if (p.tree) this.drawTree(f, p, sink); else this.drawPieces(f, p, sink);
      // dust and splinters while it groans
      p.fxT -= dt;
      if (p.fxT <= 0 && f.t < (f.how === 'topple' ? CREAK.topple : CREAK[f.how]) + 0.6) {
        p.fxT = 0.22;
        const a = hash01(f.id, Math.floor(f.t * 9)) * Math.PI * 2, r = f.kind === 'tree' ? 0.3 : 1.6;
        this.puff(f.kind === 'tree' || f.of === 'watchtower' ? 'chips' : 'dust', f.x + Math.sin(a) * r, f.y + (f.kind === 'tree' ? 0.5 : 2.2), f.z + Math.cos(a) * r, 0.9);
      }
    }
    for (const [id, p] of this.placed) if (!seen.has(id)) { this.drop(p); this.placed.delete(id); }
    this.count = this.placed.size;
    return this.fxOut;
  }

  private drawTree(f: FallView, p: Placed, sink: number): void {
    const land = toppleTime(f.h, f.to);
    let lean = leanAt(f.t, f.h, f.to);
    // it springs on its boughs once or twice
    if (f.t > land) { const s = f.t - land; lean -= Math.abs(Math.sin(s * 5.2)) * 0.075 * Math.exp(-s * 2.6); }
    this.axis.set(Math.cos(f.dir), 0, -Math.sin(f.dir));
    this.q.setFromAxisAngle(this.axis, lean);
    this.q.multiply(this.q2.setFromAxisAngle(UP, f.rot));
    this.m.compose(this.v.set(f.x, f.y + 0.25 * Math.min(1, lean) - sink, f.z), this.q, this.one.setScalar(f.scale));
    this.one.setScalar(1);
    const mesh = p.tree as THREE.InstancedMesh;
    mesh.setMatrixAt(0, this.m);
    mesh.instanceMatrix.needsUpdate = true;
    if (!p.landed && f.t >= land) {
      p.landed = true;
      for (let i = 1; i <= 7; i++) {
        const k = (i / 7) * f.h * 0.95, x = f.x + Math.sin(f.dir) * k, z = f.z + Math.cos(f.dir) * k;
        this.puff('dust', x, this.heightAt(x, z) + 0.3, z, 1.4);
        if (i > 3) this.puff('chaff', x, this.heightAt(x, z) + 1.1, z, 1);
      }
    }
  }

  private drawPieces(f: FallView, p: Placed, sink: number): void {
    const g = p.root;
    g.position.set(f.x, f.y, f.z);
    g.rotation.set(0, f.rot, 0);
    const topple = f.how === 'topple', land = topple ? toppleTime(f.h, f.to) : 0;
    const lean = topple ? leanAt(f.t, f.h, f.to) : 0, local = f.dir - f.rot;
    this.axis.set(Math.cos(local), 0, -Math.sin(local));
    this.q.setFromAxisAngle(this.axis, lean);
    const cs = Math.cos(f.rot), sn = Math.sin(f.rot);
    for (const q of p.pieces) {
      const o = q.obj, v = this.v.copy(q.c);
      if (topple) v.applyQuaternion(this.q); // (over on its foot, all in one)
      const s = f.t - q.wait;
      if (s <= 0) {
        o.position.copy(v);
        if (topple) o.quaternion.copy(this.q); else { const j = 0.02 * Math.min(1, f.t / 0.8) * Math.sin(f.t * 41 + q.c.x * 3); o.position.x += j; o.rotation.set(j * 0.4, 0, j * 0.4); }
        continue;
      }
      // the ground under where it comes down, in the building's space
      const x = v.x + q.vx * s, z = v.z + q.vz * s;
      const down = (h0: number): number => (q.vy + Math.sqrt(Math.max(0, q.vy * q.vy + 2 * G * Math.max(0, h0)))) / G;
      const gx = f.x + x * cs + z * sn, gz = f.z - x * sn + z * cs, floor = this.heightAt(gx, gz) - f.y + q.rest;
      const T = Math.max(0.05, down(v.y - floor)), t = Math.min(s, T);
      // (it runs on along the ground for a moment and stops)
      const run = t + (s > T ? 0.25 * (1 - Math.exp(-(s - T) * 5)) : 0);
      o.position.set(v.x + q.vx * run, s >= T ? floor : v.y + q.vy * t - 0.5 * G * t * t, v.z + q.vz * run);
      o.position.y -= sink * (0.7 + q.r * 0.2);
      this.q2.setFromEuler(new THREE.Euler(q.ax * t, q.ay * t, q.az * t));
      o.quaternion.copy(this.q2);
      if (topple) o.quaternion.multiply(this.q);
      if (!q.dusted && s >= T) { q.dusted = true; this.puff('dust', gx, f.y + floor, gz, 1.7); if (q.r > 1.3) this.puff(f.how === 'wall' ? 'impact' : 'chips', gx, f.y + floor + 0.3, gz, 1.2); }
    }
    if (topple && !p.landed && f.t >= land) {
      p.landed = true;
      for (let i = 1; i <= 6; i++) { const k = (i / 6) * f.h, x = f.x + Math.sin(f.dir) * k, z = f.z + Math.cos(f.dir) * k; this.puff('dust', x, this.heightAt(x, z) + 0.4, z, 2); }
    }
  }

  private drop(p: Placed): void {
    this.root.remove(p.root);
    p.tree?.dispose();
    for (const g of p.geos) g.dispose();
  }

  dispose(): void { for (const p of this.placed.values()) this.drop(p); this.placed.clear(); this.root.clear(); }
}
