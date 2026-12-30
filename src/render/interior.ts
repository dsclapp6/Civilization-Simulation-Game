// Interiors in the world (docs/INTERIORS.md). The building the player is in, and any near one with a door open, has its inside
// drawn where it stands — from the same plan the navigation walks — and its model cut open: the doorways that are open become
// holes, and the one the player is in loses its roof, the storeys above him and the walls between the camera and him down to a
// sill (assets/core/materials.ts BUILDING_CUT). The hearths, forges, ovens and candles light the room and the people in it
// (INDOOR_LIGHTS); the window panes show the day outside. Every door near enough to see has a real leaf hung in its frame that
// swings as people come and go (InstancedMesh per leaf shape; the near models are drawn with their doorways dark).
import * as THREE from 'three';
import type { AssetLibrary, BuildingAsset } from '../assets/types';
import { flameSpots, type FlameSpot } from '../assets/interiors/model';
import { archShape, F, Layer, MeshBuilder, shade, type V2 } from '../assets/core/builder';
import { OCCLUDERS } from './post/postFx';
import { BUILDING_CUT, INDOOR_LIGHTS, holedOf, withBuildingCut } from '../assets/core/materials';
import { buildInterior } from '../assets/interiors/model';
import { captiveGear } from '../assets/props/civProps';
import type { InteriorPlan, PDoor, PRect } from '../assets/interiors/types';
import type { BuildingSystem } from './buildings';

export interface InteriorRoomView {
  /** Building id. */
  id: number;
  plan: InteriorPlan;
  /** The player is in it (the cut-away), standing at this level of the plan. */
  inside: boolean;
  level: number;
  /** Additive (docs/INTERIORS.md §Below): a place under the ground, set where it lies; it belongs to no building's model. */
  at?: { x: number; y: number; z: number; rot: number };
}

/** What the game tells the renderer of the insides each frame (app/interior.ts). */
export interface InteriorsView {
  rooms: readonly InteriorRoomView[];
  /** How far a door's leaf stands open (rad, 0 shut), the door found by its threshold in the building's frame. */
  doorAngle(building: number, lx: number, lz: number): number;
}

interface Placed {
  id: number;
  key: string;
  group: THREE.Group;
  meshes: THREE.Mesh[];
  plan: InteriorPlan;
  used: number;
  /** The building's model whose materials were swapped for this room's (given back when the room goes). */
  model: THREE.Object3D | null;
  /** Under the ground: where it lies. */
  at?: { x: number; y: number; z: number; rot: number } | null;
}

interface CutParams {
  on: number;
  inv: THREE.Matrix4;
  cutY: number;
  bounds: THREE.Vector4;
  eye: THREE.Vector3;
  focus: THREE.Vector3;
  holes: Array<[THREE.Vector4, THREE.Vector4]>;
}

const MAX_HOLES = 6;
const LEAF_T = 0.07;
/** How far an outer leaf hangs before the wall's face: before the dark painted in the doorway (parts.ts, 2 cm), or a shut door looks like a hole. */
const PROUD = 0.07;

/** A building model's own materials back, when its inside is no longer drawn. */
function giveBack(model: THREE.Object3D): void {
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.userData.mlCutBase) return;
    mesh.material = (mesh.userData.mlCutWas ?? mesh.userData.mlCutBase) as THREE.Material;
    delete mesh.userData.mlCutBase;
    delete mesh.userData.mlCutWas;
    mesh.onBeforeRender = NOOP;
    mesh.onAfterRender = NOOP;
  });
}
const NOOP = (): void => {};

function applyCut(p: CutParams | null): void {
  if (!p) { BUILDING_CUT.on.value = 0; return; }
  BUILDING_CUT.on.value = p.on;
  BUILDING_CUT.inv.value.copy(p.inv);
  BUILDING_CUT.cutY.value = p.cutY;
  BUILDING_CUT.bounds.value.copy(p.bounds);
  BUILDING_CUT.eye.value.copy(p.eye);
  BUILDING_CUT.focus.value.copy(p.focus);
  for (let i = 0; i < MAX_HOLES; i++) {
    const h = p.holes[i];
    if (h) { BUILDING_CUT.holeA.value[i].copy(h[0]); BUILDING_CUT.holeB.value[i].copy(h[1]); }
    else BUILDING_CUT.holeA.value[i].w = 0;
  }
}

/** A door's leaf, of one shape, in a frame where x runs from the hinge (0) to the free edge (1), y up, z through its thickness. */
function leafGeometry(shape: 'flat' | 'round' | 'pointed' | 'tudor' | 'bars' | 'plug' | 'rubble' | 'gear', aspect: number): THREE.BufferGeometry {
  const b = new MeshBuilder(7);
  b.layer = Layer.Detail;
  b.flags = F.NoAO | F.Burn;
  b.jitter = 0.03;
  const iron = 0x2a2624;
  if (shape === 'bars') {
    for (let i = 0; i <= 7; i++) b.box(i / 7.2 + 0.004, 0, -0.018, i / 7.2 + 0.034, 1, 0.018, 0xd8d8d8);
    for (const y of [0.02, 0.36, 0.62, 0.97]) b.box(0, y - 0.018, -0.026, 1, y + 0.018, 0.026, 0xc4c4c4);
    // the lock
    b.box(0.8, 0.44, -0.06, 0.98, 0.54, 0.06, iron);
    const g = b.toGeometry({ mat: 0, surf: true, aoHeight: 0 })!;
    g.computeBoundingSphere();
    return g;
  }
  if (shape === 'gear') {
    captiveGear(b, 0.5, 0);
    const g = b.toGeometry({ mat: 0, surf: true, aoHeight: 0 })!;
    g.computeBoundingSphere();
    return g;
  }
  if (shape === 'plug' || shape === 'rubble') {
    // the loose stones of a wall (InteriorPlan.plug): in their hole, a finger proud of it and with nothing between them but dust; or lying where he pushed them
    const S: [number, number, number, number][] = [[-0.01, 0, 0.57, 0.48], [0.57, 0, 1.01, 0.41], [-0.01, 0.48, 0.41, 1.01], [0.41, 0.48, 0.81, 1.01], [0.57, 0.41, 1.01, 0.48], [0.81, 0.48, 1.01, 1.01]];
    if (shape === 'plug') S.forEach(([x0, y0, x1, y1], i) => b.box(x0, y0, -0.006 - (i % 3) * 0.003, x1, y1, 0.24, shade(0xffffff, 0.8 - (i % 3) * 0.05)));
    else S.forEach(([x0, y0, x1, y1], i) => {
      const w = (x1 - x0) * 0.9, d = Math.min(0.28, (y1 - y0) * 0.6), x = i < 3 ? -0.62 + i * 0.16 : 1.22 + (i - 3) * 0.17, z = -0.3 - (i % 3) * 0.3, y = i % 3 === 2 ? 0.2 : 0;
      b.box(x - w / 2, y, z - d / 2, x + w / 2, y + 0.2, z + d / 2, shade(0xffffff, 0.79 - (i % 3) * 0.05));
    });
    const g = b.toGeometry({ mat: 0, surf: true, aoHeight: 0 })!;
    g.computeBoundingSphere();
    return g;
  }
  const h = shape === 'flat' ? 1 : aspect;
  if (shape === 'flat') {
    // boards of alternating tone (white × the leaf's colour), ledges and straps
    const n = 5;
    for (let i = 0; i < n; i++) b.box(i / n + 0.003, 0, -LEAF_T / 2, (i + 1) / n - 0.003, h, LEAF_T / 2, shade(0xffffff, i % 2 ? 0.86 : 0.97));
  } else {
    const pts: V2[] = archShape(1, h, shape, 8).map(([x, y]) => [x + 0.5, y] as V2);
    b.extrude(pts, -LEAF_T / 2, LEAF_T / 2, 0xf2f2f2, 0xdadada);
    for (let i = 1; i < 4; i++) for (const z of [-LEAF_T / 2 - 0.004, LEAF_T / 2 + 0.004]) b.box(i / 4 - 0.006, 0, z - 0.002, i / 4 + 0.006, h * 0.7, z + 0.002, 0xb0b0b0);
  }
  for (const y of [0.2, 0.72]) for (const z of [-1, 1]) b.box(0.0, y * h * (shape === 'flat' ? 1 : 0.85) - 0.03, z * (LEAF_T / 2) - 0.008, 0.62, y * h * (shape === 'flat' ? 1 : 0.85) + 0.03, z * (LEAF_T / 2) + 0.008, iron);
  // a ring to pull it by, on both faces, near the free edge
  for (const z of [-1, 1]) b.box(0.84, 0.47 * Math.min(1, h), z * (LEAF_T / 2 + 0.012) - 0.01, 0.9, 0.53 * Math.min(1, h), z * (LEAF_T / 2 + 0.012) + 0.01, iron);
  const g = b.toGeometry({ mat: 0, surf: true, aoHeight: 0 })!;
  g.computeBoundingSphere();
  return g;
}

/** One instanced mesh per leaf shape. */
class LeafPool {
  private readonly meshes = new Map<string, { mesh: THREE.InstancedMesh; n: number }>();
  readonly root = new THREE.Group();
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  constructor(private readonly material: THREE.Material, name: string) { this.root.name = name; }

  begin(): void { for (const v of this.meshes.values()) v.n = 0; }

  add(key: string, shape: 'flat' | 'round' | 'pointed' | 'tudor' | 'bars' | 'plug' | 'rubble' | 'gear', aspect: number, m: THREE.Matrix4, color: number): void {
    let v = this.meshes.get(key);
    if (!v || v.n >= v.mesh.count && v.n >= (v.mesh.instanceMatrix.count ?? 0)) {
      const cap = v ? v.mesh.instanceMatrix.count * 2 : 32;
      const geo = v ? v.mesh.geometry : leafGeometry(shape, aspect);
      const mesh = new THREE.InstancedMesh(geo, this.material, cap);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = `door-leaves:${key}`;
      if (v) {
        // keep what is there
        mesh.instanceMatrix.array.set(v.mesh.instanceMatrix.array as Float32Array);
        (mesh.instanceColor.array as Float32Array).set(v.mesh.instanceColor!.array as Float32Array);
        this.root.remove(v.mesh);
        v.mesh.dispose();
      }
      this.root.add(mesh);
      v = { mesh, n: v ? v.n : 0 };
      this.meshes.set(key, v);
    }
    v.mesh.setMatrixAt(v.n, m);
    v.mesh.setColorAt(v.n, this.c.setHex(color));
    v.n++;
  }

  end(): number {
    let n = 0;
    for (const v of this.meshes.values()) {
      v.mesh.count = v.n;
      v.mesh.visible = v.n > 0;
      v.mesh.instanceMatrix.needsUpdate = true;
      if (v.mesh.instanceColor) v.mesh.instanceColor.needsUpdate = true;
      n += v.n;
    }
    return n;
  }

  forEachMesh(fn: (m: THREE.Mesh) => void): void { for (const v of this.meshes.values()) fn(v.mesh); }

  dispose(): void {
    const geos = new Set<THREE.BufferGeometry>();
    for (const v of this.meshes.values()) { geos.add(v.mesh.geometry); v.mesh.dispose(); }
    for (const g of geos) g.dispose();
    this.meshes.clear();
  }
}

export class InteriorLayer {
  readonly root = new THREE.Group();
  private readonly models = new Map<string, { geos: THREE.BufferGeometry[]; refs: number }>();
  private readonly placed = new Map<number, Placed>();
  private readonly opaque: THREE.Material;
  private readonly opaqueDS: THREE.Material;
  private readonly glow: THREE.Material;
  readonly paneMat = withBuildingCut(new THREE.MeshBasicMaterial({ color: 0xcfe0f0, vertexColors: false, toneMapped: false }), 'ml-interior-pane');
  private readonly leavesOut: LeafPool;
  private readonly leavesIn: LeafPool;
  private readonly cuts = new Map<number, CutParams>();
  /** The rooms drawn this frame. */
  private readonly seen = new Set<number>();
  private frame = 0;
  private time = 0;
  /** Counters for the HUD / tests. */
  stats = { rooms: 0, leaves: 0, inside: -1 };
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpV = new THREE.Vector3();

  constructor(assets: AssetLibrary, private readonly buildings: BuildingSystem) {
    this.root.name = 'interiors';
    const sm = assets.sharedMaterials?.();
    this.opaque = sm?.opaque ?? new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true });
    this.opaqueDS = sm?.opaqueDS ?? this.opaque;
    this.glow = sm?.glow ?? new THREE.MeshBasicMaterial({ vertexColors: true });
    this.leavesOut = new LeafPool(this.opaque, 'door-leaves');
    this.leavesIn = new LeafPool(this.opaqueDS, 'door-leaves-inside');
    this.root.add(this.leavesOut.root, this.leavesIn.root);
  }

  /** Build (or take from the cache) the meshes of a plan's inside. */
  private model(plan: InteriorPlan): THREE.BufferGeometry[] {
    let m = this.models.get(plan.key);
    if (!m) {
      const im = buildInterior(plan);
      const geos = [
        im.body.toGeometry({ mat: 0, surf: true, aoHeight: 0.6, aoStrength: 0.22 }),
        im.glow.toGeometry({ mat: 2, surf: false }),
        im.panes.toGeometry({ mat: 0, surf: false }),
      ].map((g) => g ?? new THREE.BufferGeometry());
      m = { geos, refs: 0 };
      this.models.set(plan.key, m);
    }
    m.refs++;
    return m.geos;
  }

  private release(key: string): void {
    const m = this.models.get(key);
    if (!m) return;
    m.refs--;
    // keep a few spare in the cache (walking up and down a street re-enters the same houses)
    if (m.refs <= 0 && this.models.size > 24) { for (const g of m.geos) g.dispose(); this.models.delete(key); }
  }

  update(view: InteriorsView | null, camera: THREE.Camera, focus: THREE.Vector3, dt: number, daylight: number): void {
    this.frame++;
    this.time += dt;
    const rooms = view?.rooms ?? [];
    const open = new Set<number>(), inside = new Set<number>();
    const cutAt = new Map<number, { cut: number; rooms: readonly PRect[]; bounds: PRect }>();
    for (const r of rooms) {
      open.add(r.id);
      if (!r.inside || r.at) continue;
      inside.add(r.id);
      const lv = Math.max(0, Math.min(r.plan.levels.length - 1, r.level));
      cutAt.set(r.id, { cut: r.plan.levels[lv].cut, rooms: r.plan.rooms.filter((q) => q.level === lv), bounds: r.plan.bounds });
    }
    this.buildings.setInteriorFocus(open, inside, cutAt);
    // place the insides
    let slot = 0;
    this.seen.clear();
    for (const r of rooms) {
      const under = r.at;
      const at = under ? { ...under, asset: null } : this.buildings.placement(r.id);
      if (!at || (!under && !at.asset)) continue;
      const sl = slot++;
      let p = this.placed.get(r.id);
      if (p && p.key !== r.plan.key) { this.unplace(p); p = undefined; }
      if (!p) {
        const geos = this.model(r.plan);
        const group = new THREE.Group();
        group.name = `interior:${r.plan.kind}`;
        const meshes = [new THREE.Mesh(geos[0], this.opaqueDS), new THREE.Mesh(geos[1], this.glow), new THREE.Mesh(geos[2], this.paneMat)];
        meshes[0].castShadow = true;
        meshes[0].receiveShadow = true;
        for (const m of meshes) { m.frustumCulled = false; group.add(m); }
        this.root.add(group);
        p = { id: r.id, key: r.plan.key, group, meshes, plan: r.plan, used: this.frame, model: null };
        this.placed.set(r.id, p);
      }
      p.used = this.frame;
      p.group.position.set(at.x, at.y, at.z);
      p.group.rotation.set(0, at.rot, 0);
      p.group.updateMatrixWorld(true);
      // from the street an inside is seen only through a doorway that stands open: behind shut doors nothing of it is drawn
      // (it is all behind the walls, and it cost a quarter of the frame)
      const seen = !!under || r.inside || r.plan.doors.some((d) => d.outer && (d.open || view!.doorAngle(r.id, d.x, d.z) > 0.03) && this.looksIn(d, p.group.matrixWorld, camera));
      p.group.visible = seen;
      if (!seen) {
        if (p.model) giveBack(p.model);
        p.model = null;
        this.cuts.delete(r.id);
        this.slotOf.delete(r.id);
        slot--;
        continue;
      }
      this.seen.add(r.id);
      // the cut: what of this building to take away
      const cut = this.cutFor(r, p.group.matrixWorld, camera, focus, view!);
      this.cuts.set(r.id, cut);
      this.slotOf.set(r.id, sl);
      const hook = (m: THREE.Object3D): void => {
        m.onBeforeRender = () => applyCut(cut);
        m.onAfterRender = () => applyCut(null);
      };
      const bases = [this.opaqueDS, this.glow, this.paneMat];
      p.meshes.forEach((m, i) => { m.material = this.slotMat(bases[i], sl); hook(m); });
      // the ground floor lies exactly on top of the building's own foundation: drawn a hair nearer, or the two flicker through each
      // other. (The material is shared with the building's outside, so it is set for this mesh alone.)
      const floor = p.meshes[0], mat = floor?.material as THREE.Material | undefined;
      if (floor && mat) {
        floor.onBeforeRender = () => { applyCut(cut); mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -8; };
        floor.onAfterRender = () => { applyCut(null); mat.polygonOffset = false; mat.polygonOffsetFactor = 0; mat.polygonOffsetUnits = 0; };
      }
      p.at = under ?? null;
      if (!at.asset) continue;
      if (p.model && p.model !== at.asset.object) giveBack(p.model);
      p.model = at.asset.object;
      at.asset.object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const wears = mesh.material as THREE.Material | THREE.Material[];
        if (mesh.userData.mlCutBase === undefined) mesh.userData.mlCutWas = wears;
        mesh.layers.disable(OCCLUDERS);
        const base = (mesh.userData.mlCutBase ??= Array.isArray(wears) ? wears.map(holedOf) : holedOf(wears)) as THREE.Material | THREE.Material[];
        mesh.material = Array.isArray(base) ? base.map((b) => this.slotMat(b, sl)) : this.slotMat(base, sl);
        hook(mesh);
      });
    }
    for (const p of [...this.placed.values()]) if (p.used !== this.frame) this.unplace(p);
    for (const id of [...this.cuts.keys()]) if (!open.has(id)) this.cuts.delete(id);
    this.stats.rooms = this.placed.size;
    this.stats.inside = inside.size ? [...inside][0] : -1;
    this.lights(rooms, focus);
    this.fires(rooms, focus);
    // the panes: the light of the day outside
    const k = Math.max(0.08, daylight);
    this.paneMat.color.setRGB(0.55 * k + 0.05, 0.62 * k + 0.07, 0.72 * k + 0.12);
    for (const m of this.slotMats.get(this.paneMat) ?? []) (m as THREE.MeshBasicMaterial).color.copy(this.paneMat.color);
    this.leaves(view, inside);
  }

  /** Is this doorway before the camera, and turned to it? */
  private looksIn(d: PDoor, world: THREE.Matrix4, camera: THREE.Camera): boolean {
    const at = this.tmpV.set(d.x, d.y + d.h / 2, d.z).applyMatrix4(world);
    const out = this.tmpN.set(d.nx, 0, d.nz).transformDirection(world);
    const e = camera.matrixWorld.elements;
    const dx = e[12] - at.x, dy = e[13] - at.y, dz = e[14] - at.z, dist = Math.hypot(dx, dy, dz);
    if (dist > 60) return false;
    if (dist < 4) return true;
    if (out.x * dx + out.z * dz < -0.4) return false;
    // (the camera looks down its own -z) well behind it, or far out to the side
    return e[8] * dx + e[9] * dy + e[10] * dz > dist * 0.25;
  }
  private readonly tmpN = new THREE.Vector3();

  /**
   * The materials of a cut building are copies kept for its slot (the n-th room drawn): three.js uploads a material's uniforms
   * only when the material changes from one draw to the next, so the cut set before a draw reaches the shader only if the
   * building's materials are its own.
   */
  private readonly slotMats = new Map<THREE.Material, THREE.Material[]>();
  private readonly slotOf = new Map<number, number>();
  private slotMat(base: THREE.Material, slot: number): THREE.Material {
    let a = this.slotMats.get(base);
    if (!a) { a = []; this.slotMats.set(base, a); }
    let m = a[slot];
    if (!m) {
      m = base.clone();
      m.onBeforeCompile = base.onBeforeCompile;
      m.customProgramCacheKey = base.customProgramCacheKey;
      a[slot] = m;
    }
    return m;
  }

  private unplace(p: Placed): void {
    if (p.model) giveBack(p.model);
    this.slotOf.delete(p.id);
    this.release(p.key);
    this.placed.delete(p.id);
  }

  private cutFor(r: InteriorRoomView, world: THREE.Matrix4, camera: THREE.Camera, focus: THREE.Vector3, view: InteriorsView): CutParams {
    const inv = new THREE.Matrix4().copy(world).invert();
    const plan = r.plan;
    const lv = plan.levels[Math.max(0, Math.min(plan.levels.length - 1, r.level))];
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv);
    const fl = focus.clone().applyMatrix4(inv);
    const b = plan.bounds;
    const holes: Array<[THREE.Vector4, THREE.Vector4]> = [];
    // the doorways that stand open (or have no leaf) are holes in the outside walls
    // (and, standing inside, the doorways through the masonry between two blocks, whose outer walls the model has too): nearest first
    const near = (d: PDoor): number => Math.hypot(d.x - fl.x, d.z - fl.z) + Math.abs(d.y - lv.y) * 4;
    for (const d of plan.doors.filter((q) => q.kind !== 'small' && (q.outer || (r.inside && q.t > 0.3))).sort((p, q) => near(p) - near(q))) {
      if (holes.length >= MAX_HOLES) break;
      const ang = d.open ? 1 : view.doorAngle(r.id, d.x, d.z);
      if (ang < 0.03 && !r.inside) continue;
      holes.push(doorHole(d));
    }
    // a first-person eye (at the head, within a metre of the body) sees the room whole: walls, ceiling and the floor above
    const firstPerson = Math.hypot(eye.x - fl.x, eye.z - fl.z) < 1.0 && Math.abs(eye.y - fl.y - 1.6) < 0.8;
    // (under the ground the camera keeps to the rooms, camera/belowReach.ts: nothing has to be taken away for it)
    const cutaway = r.inside && !firstPerson && !r.at;
    return {
      on: cutaway ? 2 : 1, inv, cutY: cutaway ? cutOf(plan, r.level, fl.x, fl.z) : 1e9,
      bounds: new THREE.Vector4(b.x0 - 1.4, b.z0 - 1.4, b.x1 + 1.4, b.z1 + 1.4), eye, focus: new THREE.Vector3(fl.x, lv.y, fl.z), holes,
    };
  }

  /** Every fire burning in the rooms drawn, in the world: feedback/flames.ts draws a flame at each. */
  readonly flames: FlameSpot[] = [];
  private readonly spots = new WeakMap<object, FlameSpot[]>();
  private fires(rooms: readonly InteriorRoomView[], focus: THREE.Vector3): void {
    this.flames.length = 0;
    for (const r of rooms) {
      const p = this.placed.get(r.id);
      if (!p || !this.seen.has(r.id)) continue;
      let list = this.spots.get(r.plan);
      if (!list) { list = flameSpots(r.plan); this.spots.set(r.plan, list); }
      for (const q of list) {
        // (what lies above the cut is taken off with the floor over him, and its candles with it: none is left burning in the air)
        if (r.inside && q.y > cutOf(r.plan, r.level, q.x, q.z)) continue;
        this.tmpV.set(q.x, q.y, q.z).applyMatrix4(p.group.matrixWorld);
        if (this.tmpV.distanceToSquared(focus) < 900) this.flames.push({ x: this.tmpV.x, y: this.tmpV.y, z: this.tmpV.z, size: q.size });
      }
    }
  }

  /** The hearths and candles nearest the player in the rooms drawn: four at most, flickering. */
  private lights(rooms: readonly InteriorRoomView[], focus: THREE.Vector3): void {
    const cands: Array<{ d: number; x: number; y: number; z: number; r: number; kind: string }> = [];
    for (const r of rooms) {
      const p = this.placed.get(r.id);
      if (!p || !this.seen.has(r.id)) continue;
      const m = p.group.matrixWorld;
      const lvY = r.plan.levels[Math.max(0, r.level)]?.y ?? 0;
      // (a great hall is lit by few fires at once: each reaches farther there)
      const wide = r.plan.lights.length > 14 ? 1.7 : 1.15;
      for (const l of r.plan.lights) {
        if (r.inside && Math.abs(l.y - lvY) > 3.2) continue;
        this.tmpV.set(l.x, l.y, l.z).applyMatrix4(m);
        cands.push({ d: this.tmpV.distanceTo(focus) - (l.kind === 'candle' ? 0 : 3), x: this.tmpV.x, y: this.tmpV.y, z: this.tmpV.z, r: l.r * wide, kind: l.kind });
      }
    }
    cands.sort((a, c) => a.d - c.d);
    for (let i = 0; i < 4; i++) {
      const c = cands[i];
      const pos = INDOOR_LIGHTS.pos.value[i], col = INDOOR_LIGHTS.col.value[i];
      if (!c || c.d > 18) { pos.w = 0; continue; }
      const fl = c.kind === 'candle' ? 0.97 + 0.03 * Math.sin(this.time * 2.6 + i * 2) : 0.93 + 0.05 * Math.sin(this.time * 1.9 + i) + 0.02 * Math.sin(this.time * 4.7 + i * 3);
      pos.set(c.x, c.y, c.z, c.r);
      // (the last of the four fades out as a fifth comes nearer, so none snaps on or off as he walks)
      const next = cands[4]?.d ?? 99, fade = Math.min(1, Math.max(0, (next - c.d) / 1.6), Math.max(0, (18 - c.d) / 3));
      const k = (c.kind === 'candle' ? 0.9 : c.kind === 'forge' ? 2.2 : 1.8) * fl * fade;
      col.set(1.0 * k, 0.56 * k, 0.24 * k);
    }
  }

  /** The leaves of every door near enough to be drawn with its near model, and of the inner doors of the rooms drawn. */
  private leaves(view: InteriorsView | null, inside: ReadonlySet<number>): void {
    this.leavesOut.begin();
    this.leavesIn.begin();
    const m = this.tmpM;
    const angle = (id: number, lx: number, lz: number): number => (view ? view.doorAngle(id, lx, lz) : 0);
    if (!view?.rooms.some((r) => r.at)) this.buildings.forEachNear((id, x, y, z, rot, asset: BuildingAsset) => {
      const dws = asset.doorways;
      if (!dws?.length) return;
      const pool = inside.has(id) ? this.leavesIn : this.leavesOut;
      for (const d of dws) {
        if (d.open || d.h < 0.6) continue;
        const nl = Math.hypot(d.nx, d.nz) || 1;
        const nx = d.nx / nl, nz = d.nz / nl;
        const a = angle(id, d.x, d.z);
        const hinge = hingeOf(d.x, d.z, nx, nz);
        const two = d.kind === 'wide' && d.w >= 1.6;
        for (let k = 0; k < (two ? 2 : 1); k++) {
          const hg = two ? (k === 0 ? -1 : 1) : hinge;
          const lw = two ? d.w / 2 : d.w;
          const shape = two ? 'flat' : d.shape;
          this.leafMatrix(m, x, y, z, rot, d.x + nx * PROUD, d.y, d.z + nz * PROUD, nx, nz, d.w, lw, shape === 'flat' ? d.h : lw, hg, a);
          pool.add(leafKey(shape, d.h / lw), shape, d.h / lw, m, d.color);
        }
      }
    });
    // inner doors of the rooms drawn (a chamber's door in a partition, a door between two blocks)
    for (const p of this.placed.values()) {
      const at = p.at ?? this.buildings.placement(p.id);
      if (!at) continue;
      const pool = inside.has(p.id) || p.at ? this.leavesIn : this.leavesOut;
      const pg = p.plan.plug;
      if (pg) {
        const out = angle(p.id, pg.x, pg.z) > 0.5, cr = Math.cos(at.rot), sr = Math.sin(at.rot), lx = pg.x - pg.w / 2, lz = pg.z;
        m.set(cr * pg.w, 0, sr, at.x + lx * cr + lz * sr, 0, out ? 1 : pg.h, 0, at.y, -sr * pg.w, 0, cr, at.z - lx * sr + lz * cr, 0, 0, 0, 1);
        pool.add(out ? 'rubble' : 'plug', out ? 'rubble' : 'plug', 1, m, 0xc0b8ac);
      }
      const pen = p.plan.pen;
      if (pen && angle(p.id, pen.x, pen.z) > 0.5) {
        const cr = Math.cos(at.rot), sr = Math.sin(at.rot);
        m.set(cr, 0, sr, at.x + pen.x * cr + pen.z * sr, 0, 1, 0, at.y, -sr, 0, cr, at.z - pen.x * sr + pen.z * cr, 0, 0, 0, 1);
        pool.add('gear', 'gear', 1, m, 0xffffff);
      }
      for (const d of p.plan.doors) {
        if (d.outer || d.open || d.kind !== 'door') continue;
        const hinge = hingeOf(d.x, d.z, d.nx, d.nz);
        this.leafMatrix(m, at.x, at.y, at.z, at.rot, d.x, d.y, d.z, d.nx, d.nz, d.w, d.w, Math.min(d.h, 2.0), hinge, angle(p.id, d.x, d.z));
        if (d.bars) pool.add('bars', 'bars', 2, m, d.color); else pool.add(leafKey('flat', 2), 'flat', 2, m, d.color);
      }
    }
    this.stats.leaves = this.leavesOut.end() + this.leavesIn.end();
    // the leaves of the building one is in are cut with it
    const inId = [...inside, ...(view?.rooms ?? []).filter((r) => r.at).map((r) => r.id)].find((id) => this.cuts.has(id));
    const cut = inId !== undefined ? this.cuts.get(inId)! : null;
    const mat = inId !== undefined ? this.slotMat(this.opaqueDS, this.slotOf.get(inId) ?? 0) : this.opaqueDS;
    this.leavesIn.forEachMesh((mesh) => { mesh.material = mat; mesh.onBeforeRender = () => applyCut(cut); mesh.onAfterRender = () => applyCut(null); });
  }

  /** The matrix of one leaf: hung at the hinge jamb on the outer face, swung in by `a`. */
  private leafMatrix(out: THREE.Matrix4, bx: number, by: number, bz: number, rot: number, dx: number, dy: number, dz: number, nx: number, nz: number, w: number, lw: number, sy: number, hinge: number, a: number): void {
    // u: along the wall, left → right seen from outside
    const ux = nz, uz = -nx;
    const hx = dx + ux * hinge * (w / 2) - nx * (LEAF_T / 2 + 0.005), hz = dz + uz * hinge * (w / 2) - nz * (LEAF_T / 2 + 0.005);
    // from the hinge towards the free edge, swung inwards (−n) by a
    const ex0 = -ux * hinge, ez0 = -uz * hinge;
    const c = Math.cos(a), s = Math.sin(a);
    const ex = ex0 * c - nx * s, ez = ez0 * c - nz * s;
    // the leaf's thickness axis: e × up
    const tx = -ez, tz = ex;
    // into the world: the building's turn
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const W = (lx: number, lz: number): [number, number] => [lx * cr + lz * sr, -lx * sr + lz * cr];
    const [wex, wez] = W(ex, ez), [wtx, wtz] = W(tx, tz), [px, pz] = W(hx, hz);
    out.set(
      wex * lw, 0, wtx, bx + px,
      0, sy, 0, by + dy,
      wez * lw, 0, wtz, bz + pz,
      0, 0, 0, 1,
    );
  }

  dispose(): void {
    for (const p of [...this.placed.values()]) this.unplace(p);
    for (const m of this.models.values()) for (const g of m.geos) g.dispose();
    this.models.clear();
    this.leavesOut.dispose();
    this.leavesIn.dispose();
    this.paneMat.dispose();
    for (const a of this.slotMats.values()) for (const m of a) m.dispose();
    this.slotMats.clear();
    applyCut(null);
    for (const p of INDOOR_LIGHTS.pos.value) p.w = 0;
  }
}

function leafKey(shape: string, aspect: number): string { return shape === 'flat' ? 'flat' : `${shape}@${(Math.round(aspect * 20) / 20).toFixed(2)}`; }

/** The leaf hangs on the jamb nearer the building's end (it opens back against the wall), as the plan says (plan.ts hingeFor). */
export function hingeOf(x: number, z: number, nx: number, nz: number): -1 | 1 {
  const ux = nz, uz = -nx;
  return x * ux + z * uz >= 0 ? 1 : -1;
}

/** The box of a doorway's opening through the wall, in the building's frame (for the cut). */
/** Where the roof is taken off over a body at (x, z) on a level — not at all in a hall so high that the camera stands under its roof too. */
function cutOf(plan: InteriorPlan, level: number, x: number, z: number): number {
  const lv = Math.max(0, Math.min(plan.levels.length - 1, level));
  const room = plan.rooms.find((q) => q.level === lv && x >= q.x0 - 0.6 && x <= q.x1 + 0.6 && z >= q.z0 - 0.6 && z <= q.z1 + 0.6);
  return room && room.ceil - room.y > 9 ? 1e9 : plan.levels[lv].cut;
}

function doorHole(d: PDoor): [THREE.Vector4, THREE.Vector4] {
  const ax = Math.abs(d.nz) > 0.5;
  const hw = d.w / 2 - 0.015;
  const n0 = -d.t - 0.08, n1 = 0.14;
  const a0 = ax ? d.z + d.nz * n0 : d.x + d.nx * n0, a1 = ax ? d.z + d.nz * n1 : d.x + d.nx * n1;
  const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
  const top = d.y + (d.shape === 'flat' ? d.h : d.h - d.w * 0.25);
  // (an inner doorway keeps its threshold)
  const foot = d.outer ? d.y - 0.1 : d.y + 0.01;
  if (ax) return [new THREE.Vector4(d.x - hw, foot, lo, 1), new THREE.Vector4(d.x + hw, top, hi, 0)];
  return [new THREE.Vector4(lo, foot, d.z - hw, 1), new THREE.Vector4(hi, top, d.z + hw, 0)];
}
