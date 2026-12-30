// Buildings from view.buildings(): library assets near the camera at the detail level their
// distance needs (request.lod 0 <= 120 m, 1 <= 400 m, 2 beyond; docs/ART.md section 8), nearest
// first within a mesh/draw-call budget, plus cheap instanced box-and-roof proxies for everything
// else so settlements still read as clusters from afar. First-time generation of a model costs
// 5-60 ms, so at most one uncached model is generated per frame (cached ones cost ~0.1 ms); the
// loading screen (settle) warms everything in range. Animates moving parts, lights windows at
// night and feeds the FX layer from the asset's smokePoints / emitters / firePoints.
import type { PRect } from '../assets/interiors/types';
import * as THREE from 'three';
import { awake, cooking, kept } from '../core/hearths';
import { BUILDINGS, type BuildingKind } from '../content/types';
import type { CultureId } from '../core/domain';
import { hash01 } from '../core/math';
import type { BuildingView, FortView, FxEvent } from '../core/view';
import type { AssetLibrary, BuildingAsset, Palette } from '../assets/types';
import type { WorldModel } from '../world/types';
import { adoptObject } from './sky/atmospherePatch';
import { BUILDING_FADE, holedOf, solidOf } from '../assets/core/materials';
import { OCCLUDERS } from './post/postFx';
import { SEE_RADIUS, SEE_THROUGH } from '../assets/core/seeThrough';
import { constructionStep } from '../assets/buildings/states';
import { IVY_REACH } from '../assets/vegetation/index';
import { placedRot, placedY, WALL_PIECES, type WallPiece } from '../assets/buildings/placement';

/** Seconds a building takes to cross-fade from one detail level (lod) to the next. */
const LOD_FADE_S = 0.6;
interface Fade { e: Entry; old: BuildingAsset; oldKey: string; t0: number; t: number }

interface Entry {
  id: number;
  kind: BuildingKind;
  /** Request key without the lod (changes force a rebuild). */
  key: string;
  x: number;
  y: number;
  z: number;
  /** Placement yaw (water buildings may be turned to put their mill race on the water side). */
  rot: number;
  occupied: boolean;
  onFire: boolean;
  construction: number;
  view: BuildingView;
  asset: BuildingAsset | null;
  assetLod: -1 | 0 | 1 | 2;
  assetKey: string;
  meshes: number;
  detailed: boolean;
  dist: number;
  smoke: THREE.Vector3[];
  emitters: { kind: FxEvent['kind']; pos: THREE.Vector3; rate: number; acc: number }[];
  fire: THREE.Vector3[];
  smokeTimer: number;
  lit: number;
  height: number;
  lastDetailed: number;
  /** Asset is a plain set of meshes (no animated pivots or flags): eligible for instancing. */
  isStatic: boolean;
  /** Currently drawn through an instanced batch (its own object stays hidden). */
  batched: boolean;
  /** Slots in the wall / roof / tower proxy buffers (-1 = none) and whether they are shown. */
  proxySlots: [number, number, number];
  proxyShown: boolean;
  /** Cross-fading from a previous lod (kept out of instanced batches meanwhile). */
  fade: Fade | null;
  /** Its model wears the solid twins of its materials (assets/core/materials.ts `solidOf`). */
  solid: boolean;
}

/** Identical static buildings drawn as one InstancedMesh per sub-mesh (docs/ART.md section 11). */
interface Batch { meshes: THREE.InstancedMesh[]; /** Whose models they are. */ ids: number[]; solid: boolean }
/** Smallest group worth instancing. */
const BATCH_MIN = 3;

/** Kinds whose asset carries its mill race / quay on local -z (docs/ART.md section 8). */
/** Distance thresholds for request.lod 0 and 1, with hysteresis on the way out. */
const LOD_NEAR = 120;
const LOD_MID = 400;
const LOD_HYST = 1.15;
/** Radius of the near list used by short raycasts (labels, camera boom). */
const NEAR_R = 420;

/** Rough proxy shape per kind: wall height, roof height factor, tower height (0 = none). */
function proxyShape(kind: BuildingKind, level: number): { wall: number; roof: number; tower: number; stone: boolean } {
  const def = BUILDINGS[kind];
  const lvl = Math.max(1, level);
  switch (kind) {
    case 'church': return { wall: 6.5, roof: 0.55, tower: 15 + lvl * 2, stone: true };
    case 'chapel': return { wall: 5, roof: 0.55, tower: 0, stone: true };
    case 'abbey_church': case 'cathedral': return { wall: 13, roof: 0.5, tower: 34, stone: true };
    case 'keep_stone': return { wall: 16 + lvl * 3, roof: 0, tower: 0, stone: true };
    case 'tower': case 'gatehouse': return { wall: 11, roof: 0, tower: 0, stone: true };
    case 'watchtower': return { wall: 8.6 + (lvl > 1 ? 2 : 0), roof: 0.8, tower: 0, stone: false };
    case 'wall': return { wall: 7, roof: 0, tower: 0, stone: true };
    case 'palisade': return { wall: 4.5, roof: 0, tower: 0, stone: false };
    case 'windmill': return { wall: 8, roof: 0.4, tower: 0, stone: false };
    case 'motte': return { wall: 8, roof: 0.5, tower: 0, stone: false };
    case 'well': case 'market_stall': case 'market_cross': case 'stocks': case 'gallows': case 'tent':
      return { wall: 2, roof: 0.4, tower: 0, stone: false };
    case 'archery_butts': case 'training_yard': case 'sawpit': case 'quarry': case 'sheepfold': case 'dock':
      return { wall: 0, roof: 0, tower: 0, stone: false };
    default: {
      const tall = kind === 'townhouse' || kind === 'guildhall';
      return { wall: (def.cat === 'farm' ? 3.6 : 2.7) + (lvl - 1) * 0.5 + (tall ? 4 : 0), roof: 0.6, tower: 0, stone: false };
    }
  }
}

function roofColor(p: Palette, culture: CultureId, kind: BuildingKind, seed: number): number {
  const town = kind === 'townhouse' || kind === 'guildhall' || kind === 'tavern' || kind === 'market_hall' || kind === 'warehouse';
  const v = hash01(seed, 3);
  if (BUILDINGS[kind].cat === 'church') return p.slate;
  if (culture === 'norse') return 0x6f7a3e;
  if (culture === 'franc') return v < 0.5 ? p.slate : p.roofTile;
  if (culture === 'teuton') return town || v < 0.6 ? p.roofTile : p.thatch;
  if (culture === 'gael' || culture === 'cymric') return v < 0.75 ? p.thatch : p.slate;
  return town ? (v < 0.5 ? p.roofTile : p.slate) : p.thatch;
}

function unitGable(): THREE.BufferGeometry {
  const p = [
    -0.5, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5, -0.5, 0, 0.5, 0, 1, -0.5, -0.5, 0, -0.5,
    0.5, 0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0.5, 0, -0.5, 0, 1, 0.5, 0.5, 0, 0.5,
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5, 0, 1, -0.5,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

/** Kinds whose lit doorways throw a warm pool of light on the ground at night. */
const POOL_KINDS = new Set<BuildingKind>(['hovel', 'cottage', 'longhouse', 'townhouse', 'manor_house', 'smithy', 'bakehouse', 'brewhouse', 'alehouse', 'tavern', 'great_hall', 'palace', 'guildhall', 'market_hall']);
const MAX_POOLS = 160;

const POOL_VERT = /* glsl */`
varying vec2 vUv;
varying float vK;
varying float vPh;
void main() {
  vUv = uv * 2.0 - 1.0;
  vPh = instanceColor.g;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // seen edge-on the flat pool would show its clipped edges: fade it at grazing angles
  float up = abs(normalize(cameraPosition - wp.xyz).y);
  vK = instanceColor.r * smoothstep(0.04, 0.3, up);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const POOL_FRAG = /* glsl */`
uniform float uNight;
uniform float uTime;
varying vec2 vUv;
varying float vK;
varying float vPh;
void main() {
  // lamplight spilling out of a doorway: a warm, soft pool, brightest by the door (vUv.y = 1), flickering with the
  // house's hearth (the same phase and beat as its windows: assets/core/materials.ts createWindowMaterial)
  float r = length(vUv * vec2(1.0, 0.85) - vec2(0.0, 0.25));
  float fl = 0.93 + 0.05 * sin(uTime * 1.7 + vPh) + 0.02 * sin(uTime * 4.1 + vPh * 2.3);
  float a = pow(max(0.0, 1.0 - r), 2.4) * vK * uNight * fl;
  gl_FragColor = vec4(vec3(1.0, 0.52, 0.17) * a * 0.62, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SMOKE_KINDS = new Set<BuildingKind>(['hovel', 'cottage', 'longhouse', 'townhouse', 'manor_house', 'smithy', 'bakehouse', 'brewhouse', 'alehouse', 'tavern', 'great_hall', 'palace', 'bloomery', 'kiln', 'charcoal_mound']);

export interface BuildingSettings {
  detailDistance: number;
  drawBudget: number;
}

/**
 * Put on the solid or the cuttable twin of every material of a model; a mesh the interiors layer dresses is left alone. A solid
 * wall is laid down in the depth pass (post/postFx.ts OCCLUDERS), one that is cut or thinned is not.
 */
function wear(o: THREE.Object3D, solid: boolean): void {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.mlCutBase) return;
    const of = solid ? solidOf : holedOf;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(of) : of(mesh.material);
    if (solid && (mesh.material as THREE.Material).name === 'ml-opaque') mesh.layers.enable(OCCLUDERS);
    else mesh.layers.disable(OCCLUDERS);
  });
}

export class BuildingSystem {
  readonly root = new THREE.Group();
  private readonly detailRoot = new THREE.Group();
  private readonly entries = new Map<number, Entry>();
  private version = -1;
  /** The hour of the day (0..24): whose fire smokes and whose windows are lit. */
  hour = 12;
  private wallMesh: THREE.InstancedMesh;
  private roofMesh: THREE.InstancedMesh;
  private towerMesh: THREE.InstancedMesh;
  private readonly proxyMat: THREE.MeshLambertMaterial;
  private readonly boxGeo: THREE.BufferGeometry;
  private readonly gableGeo: THREE.BufferGeometry;
  private proxyDirty = true;
  private ordered: Entry[] = [];
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private proxyStore: Float32Array[] = [new Float32Array(0), new Float32Array(0), new Float32Array(0)];
  private proxyLaidOut = false;
  private proxyColors: Float32Array[] = [];
  private proxyLimit = 0;
  private proxyCentre = new THREE.Vector3(Infinity, Infinity, Infinity);
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();
  private readonly yAxis = new THREE.Vector3(0, 1, 0);
  private readonly fxOut: FxEvent[] = [];
  private readonly wantDetail = new Set<Entry>();
  private pending: ({ e: Entry; lod: 0 | 1 | 2 } | null)[] = [];
  private readonly detailedList: Entry[] = [];
  /** Buildings within NEAR_R of the camera at the last evaluation (short rays: labels, camera boom, picks nearby). */
  private readonly nearList: Entry[] = [];
  private nearValid = false;
  private readonly evalPos = new THREE.Vector3(Infinity, 0, 0);
  private evalFrame = -100;
  private readonly batchRoot = new THREE.Group();
  private readonly batches: Batch[] = [];
  private batchDirty = true;
  private lastBatch = -100;
  batchedCount = 0;
  /** Library cache bookkeeping (scheduling hints): models in use and when each was last touched. */
  private readonly keyRefs = new Map<string, number>();
  private readonly keySeen = new Map<string, number>();
  private frame = 0;
  /** Frames to wait before the next first-time model generation. */
  private genCooldown = 0;
  detailedCount = 0;
  meshesUsed = 0;
  /** 0 day … 1 night (set by the renderer each frame): lit doorways throw light pools. */
  nightLight = 0;
  private readonly poolMesh: THREE.InstancedMesh;
  private readonly poolMat: THREE.ShaderMaterial;
  private poolFrame = -100;
  private readonly fades: Fade[] = [];
  private now = 0;
  /** Lod swaps may cross-fade (off while settling: nothing moves then). */
  private fadeSwaps = false;
  /** Gates and breaches (SimView.forts, civilization pass) by building id, and when they last changed. */
  private readonly forts = new Map<number, FortView>();
  private fortsVer = -1;
  private fortsDirty = false;

  constructor(private readonly world: WorldModel, private readonly assets: AssetLibrary, private settings: BuildingSettings) {
    this.root.name = 'buildings';
    this.detailRoot.name = 'buildings-detail';
    this.batchRoot.name = 'buildings-batched';
    this.root.add(this.detailRoot, this.batchRoot);
    this.proxyMat = new THREE.MeshLambertMaterial({ flatShading: true });
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.gableGeo = unitGable();
    const mk = (geo: THREE.BufferGeometry, name: string) => {
      const m = new THREE.InstancedMesh(geo, this.proxyMat, 16);
      m.name = name;
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.castShadow = true;
      this.root.add(m);
      return m;
    };
    this.wallMesh = mk(this.boxGeo, 'building-proxy-walls');
    this.roofMesh = mk(this.gableGeo, 'building-proxy-roofs');
    this.towerMesh = mk(this.boxGeo, 'building-proxy-towers');
    this.poolMat = new THREE.ShaderMaterial({
      uniforms: { uNight: { value: 0 }, uTime: { value: 0 } }, vertexShader: POOL_VERT, fragmentShader: POOL_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12,
    });
    const pg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.poolMesh = new THREE.InstancedMesh(pg, this.poolMat, MAX_POOLS);
    this.poolMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_POOLS * 3), 3);
    this.poolMesh.name = 'door-light-pools';
    this.poolMesh.count = 0;
    this.poolMesh.frustumCulled = false;
    this.poolMesh.renderOrder = 2;
    this.root.add(this.poolMesh);
  }

  configure(s: BuildingSettings): void { this.settings = s; this.evalPos.setScalar(Infinity); this.nearValid = false; }

  /** Gates (open, shut, broken) and breaches of walls and palisades: the models follow them (rebuilt when they change). */
  setForts(list: readonly FortView[], version: number): void {
    if (version === this.fortsVer) return;
    this.fortsVer = version;
    this.forts.clear();
    for (const f of list) this.forts.set(f.building, f);
    this.fortsDirty = true;
  }

  /** The fort state a building's model shows ('' when none). */
  private fortKey(id: number): string {
    const f = this.forts.get(id);
    if (!f) return '';
    return `${f.gate ?? 'open'}:${Math.round(Math.max(0, Math.min(1, f.breach || 0)) * 4)}`;
  }

  get count(): number { return this.entries.size; }

  private requestKey(b: BuildingView): string {
    const c = constructionStep(b.construction);
    const d = Math.round(b.damage * 4);
    const a = b.ownerArms;
    return `${b.kind}|${b.level}|${b.culture}|${b.seed}|${c}|${d}|${b.ownerColor ?? -1}${a ? `:${a.charge}:${a.pattern}` : ''}|${this.fortKey(b.id)}`;
  }

  /**
   * Mirror of the library's geometry cache key (kind, clamped level, culture, seed bucket,
   * construction/damage steps, owner, lod) so the scheduler can tell cheap cached requests from
   * expensive first-time generations. Only a scheduling hint.
   */
  private cacheKey(b: BuildingView, lod: number): string {
    const def = BUILDINGS[b.kind];
    const level = Math.max(1, Math.min(def.maxLevel, Math.round(b.level || 1)));
    const c = constructionStep(b.construction);
    const d = Math.round(Math.max(0, Math.min(1, b.damage)) * 4);
    return `${b.kind}|${level}|${b.culture}|${(((b.seed | 0) % 4) + 4) % 4}|${c}|${d}|${b.ownerColor ?? -1}|${lod}|${this.fortKey(b.id)}`;
  }

  private isWarm(key: string): boolean {
    if ((this.keyRefs.get(key) ?? 0) > 0) return true;
    const seen = this.keySeen.get(key);
    // the library keeps ~96 unused models in an LRU; assume a released one survives a while
    return seen !== undefined && this.frame - seen < 2400;
  }

  private ref(key: string, delta: number): void {
    this.keyRefs.set(key, (this.keyRefs.get(key) ?? 0) + delta);
    this.keySeen.set(key, this.frame);
  }

  /** Water buildings face their door away from the water; models sit on their lower corners (assets/buildings/placement.ts). */
  private orient(b: BuildingView, pieces?: Iterable<WallPiece>): number { return placedRot(this.placeWorld, b, pieces); }
  private groundY(b: BuildingView, rot: number): number { return placedY(this.placeWorld, b, rot); }
  private get placeWorld(): import('../assets/buildings/placement').PlacementWorld { return this.world as unknown as import('../assets/buildings/placement').PlacementWorld; }

  private sync(list: readonly BuildingView[]): void {
    const seen = new Set<number>();
    // the lengths of wall a tower stands against: its door is not turned into one (placement.ts towerTurn)
    let pieces: WallPiece[] | undefined;
    if (list.some((q) => q.kind === 'tower')) pieces = list.filter((q) => WALL_PIECES.has(q.kind));
    for (const b of list) {
      seen.add(b.id);
      const key = this.requestKey(b);
      let e = this.entries.get(b.id);
      if (e && e.key !== key) { this.dropAsset(e); e.key = key; e.kind = b.kind; }
      let moved = false;
      if (!e) {
        e = {
          id: b.id, kind: b.kind, key, x: b.x, y: 0, z: b.z, rot: b.rot, occupied: b.occupied, onFire: b.onFire,
          construction: b.construction, view: b, asset: null, assetLod: -1, assetKey: '', meshes: 3, detailed: false,
          dist: Infinity, smoke: [], emitters: [], fire: [], smokeTimer: hash01(b.id, 7) * 0.5, lit: -1, height: 6, lastDetailed: -1,
          isStatic: false, batched: false, proxySlots: [-1, -1, -1], proxyShown: false, fade: null, solid: false,
        };
        this.entries.set(b.id, e);
        if (b.kind === 'tent' && this.entries.size > 1 && this.now > 3) this.rising.set(b.id, this.now);
        moved = true;
      } else if (e.x !== b.x || e.z !== b.z || e.view.rot !== b.rot || (b.kind === 'tower' && this.orient(b, pieces) !== e.rot)) moved = true;
      if (moved) {
        e.x = b.x; e.z = b.z;
        e.rot = this.orient(b, pieces);
        e.y = this.groundY(b, e.rot);
        if (e.asset) this.place(e);
      }
      if (e.occupied !== b.occupied) e.lit = -1;
      e.view = { ...b };
      e.occupied = b.occupied;
      e.onFire = b.onFire;
      e.construction = b.construction;
    }
    for (const e of [...this.entries.values()]) {
      if (!seen.has(e.id)) { this.dropAsset(e); this.entries.delete(e.id); }
    }
    this.ordered = [...this.entries.values()];
    this.nearValid = false;
    this.proxyDirty = true;
    this.proxyLaidOut = false;
  }

  /** Tents that have just gone up: the canvas is hauled up the pole. */
  private readonly rising = new Map<number, number>();
  private raise(): void {
    for (const [id, t0] of this.rising) {
      const e = this.entries.get(id), k = Math.min(1, (this.now - t0) / 1.5);
      if (!e || e.dist > 90 && k > 0.2) { this.rising.delete(id); if (e?.asset) { e.asset.object.scale.set(1, 1, 1); e.asset.object.updateMatrixWorld(true); } continue; }
      if (!e.asset) continue;
      const s = 1 - (1 - k) ** 3;
      e.asset.object.scale.set(1.12 - 0.12 * s, Math.max(0.06, s * (1 + 0.05 * Math.sin(k * 9) * (1 - k))), 1.12 - 0.12 * s);
      e.asset.object.updateMatrixWorld(true);
      if (k >= 1) this.rising.delete(id);
    }
  }

  /** Position the asset and bake its FX anchors into world space. */
  private place(e: Entry): void {
    const a = e.asset!;
    const o = a.object;
    o.position.set(e.x, e.y, e.z);
    o.rotation.set(0, e.rot, 0);
    o.updateMatrixWorld(true);
    const m = o.matrixWorld;
    e.smoke = (a.smokePoints ?? []).map((p) => p.clone().applyMatrix4(m));
    e.fire = (a.firePoints ?? []).map((p) => p.clone().applyMatrix4(m));
    e.emitters = (a.emitters ?? []).map((em) => ({ kind: em.kind, pos: em.position.clone().applyMatrix4(m), rate: em.rate, acc: 0 }));
    if (!a.smokePoints) {
      // assets without anchors: chimney-named nodes, else the roof top of hearth buildings
      o.traverse((c) => {
        const n = c.name.toLowerCase();
        if (n.includes('chimney') || n.includes('smoke')) e.smoke.push(c.getWorldPosition(new THREE.Vector3()));
      });
      if (!e.smoke.length && SMOKE_KINDS.has(e.kind)) e.smoke.push(new THREE.Vector3(e.x, e.y + a.height, e.z));
    }
    if (!e.fire.length) e.fire.push(new THREE.Vector3(e.x, e.y + a.height * 0.5, e.z));
  }

  /** Create (or swap to) the asset at the given lod; the old one is released after the swap. */
  private setAsset(e: Entry, lod: 0 | 1 | 2): void {
    const b = e.view;
    const key = this.cacheKey(b, lod);
    const f = this.forts.get(b.id);
    const asset = this.assets.building({
      kind: b.kind, level: b.level, culture: b.culture, seed: b.seed,
      construction: b.construction, damage: b.damage, ownerColor: b.ownerColor, ownerArms: b.ownerArms, lod, gate: f?.gate, breach: f?.breach,
      // near models leave their doorways dark: the interiors layer hangs the leaves that swing (docs/INTERIORS.md)
      doorLeaves: lod > 0,
    });
    const old = e.asset;
    const wasVisible = old ? old.object.visible : false;
    if (e.fade) this.endFade(e.fade);
    let fade: Fade | null = null;
    if (old && wasVisible && this.fadeSwaps && !e.batched && e.assetLod !== lod && e.assetLod >= 0) {
      // keep the outgoing model and dither one into the other (no pop at the lod thresholds)
      fade = { e, old, oldKey: e.assetKey, t0: this.now, t: 0 };
      this.fades.push(fade);
      e.fade = fade;
      wear(old.object, false);
      this.hookFade(old.object, fade, 2);
    } else if (old) {
      this.detailRoot.remove(old.object);
      old.dispose();
      this.ref(e.assetKey, -1);
    }
    e.asset = asset;
    e.solid = false;
    e.assetLod = lod;
    e.assetKey = key;
    this.ref(key, 1);
    e.height = asset.height;
    let meshes = 0;
    asset.object.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        meshes++;
        o.receiveShadow = true;
      }
    });
    e.meshes = Math.max(1, meshes);
    e.isStatic = asset.object.children.length > 0 && asset.object.children.every((c) => (c as THREE.Mesh).isMesh && c.children.length === 0);
    this.batchDirty = true;
    adoptObject(asset.object);
    this.place(e);
    e.lit = -1;
    asset.object.visible = wasVisible;
    this.detailRoot.add(asset.object);
    if (fade) this.hookFade(asset.object, fade, 1);
  }

  private hookFade(obj: THREE.Object3D, f: Fade, mode: 1 | 2): void {
    obj.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      o.onBeforeRender = () => { BUILDING_FADE.value.set(f.t, mode); };
      o.onAfterRender = () => { BUILDING_FADE.value.set(0, 0); };
    });
  }

  private static readonly NOOP = (): void => {};

  private endFade(f: Fade): void {
    const e = f.e;
    this.detailRoot.remove(f.old.object);
    f.old.dispose();
    this.ref(f.oldKey, -1);
    if (e.fade === f) {
      e.fade = null;
      e.asset?.object.traverse((o) => { o.onBeforeRender = BuildingSystem.NOOP; o.onAfterRender = BuildingSystem.NOOP; });
    }
    const i = this.fades.indexOf(f);
    if (i >= 0) this.fades.splice(i, 1);
    this.batchDirty = true;
  }

  private stepFades(): void {
    for (let i = this.fades.length - 1; i >= 0; i--) {
      const f = this.fades[i];
      f.t = Math.min(1, (this.now - f.t0) / LOD_FADE_S);
      const vis = f.e.asset ? f.e.asset.object.visible : false;
      f.old.object.visible = vis;
      if (f.t >= 1 || !vis || f.e.fade !== f) this.endFade(f);
    }
  }

  /** Ivy on the walls near by: its own meshes, as the models themselves may be drawn in batches. */
  private tendIvy(): void {
    for (const [e, m] of this.ivies) {
      if (e.asset?.ivy && e.asset.ivy.geometry === m.geometry && e.detailed && e.dist < IVY_REACH + 4) continue;
      this.root.remove(m);
      this.ivies.delete(e);
    }
    for (const e of this.nearList) {
      const ivy = e.asset?.ivy;
      if (!ivy || e.dist > IVY_REACH) continue;
      let m = this.ivies.get(e);
      if (!m) {
        if (!e.detailed) continue;
        m = new THREE.Mesh(ivy.geometry, ivy.material);
        m.name = 'ivy';
        m.receiveShadow = true;
        adoptObject(m);
        this.ivies.set(e, m);
        this.root.add(m);
      }
      if (m.position.x !== e.x || m.position.y !== e.y || m.position.z !== e.z || m.rotation.y !== e.rot) { m.position.set(e.x, e.y, e.z); m.rotation.y = e.rot; }
    }
  }
  private readonly ivies = new Map<Entry, THREE.Mesh>();

  private dropAsset(e: Entry): void {
    if (e.fade) this.endFade(e.fade);
    if (!e.asset) return;
    this.detailRoot.remove(e.asset.object);
    e.asset.dispose();
    this.ref(e.assetKey, -1);
    e.asset = null;
    e.assetLod = -1;
    e.detailed = false;
    e.batched = false;
    this.proxyDirty = true;
    this.batchDirty = true;
  }

  private lodFor(e: Entry): 0 | 1 | 2 {
    const d = e.dist, cur = e.assetLod;
    // refine immediately, coarsen with hysteresis so assets do not flicker at the thresholds
    if (d < LOD_NEAR || (cur === 0 && d < LOD_NEAR * LOD_HYST)) return 0;
    if (d < LOD_MID || (cur === 1 && d < LOD_MID * LOD_HYST)) return 1;
    return 2;
  }

  /**
   * @param generous loading screens: generate every needed model now (no per-frame limits)
   * @returns FX events (chimney smoke, sparks, fire) to feed to the FX layer this frame
   */
  update(list: readonly BuildingView[], version: number, camera: THREE.Camera, time: number, dt: number,
    budgetMs: number, generous = false): readonly FxEvent[] {
    this.frame++;
    this.now = time;
    if (this.rising.size) this.raise();
    this.poolMat.uniforms.uTime.value = time;
    this.fadeSwaps = dt > 0 && !generous;
    this.fxOut.length = 0;
    const s = this.settings;
    const cp = camera.position;
    let changed = false;
    if (version !== this.version || this.fortsDirty) { this.version = version; this.fortsDirty = false; this.sync(list); changed = true; }
    // the full scan (distances, nearest-first selection, LODs) runs when the camera moved or
    // a periodic eviction pass is due; other frames only animate and feed FX for the detailed buildings
    if (changed || generous || cp.distanceToSquared(this.evalPos) > 4 || this.frame - this.evalFrame >= 120) {
      this.evaluate(cp);
    }
    // create / swap assets: cached models within the time budget; a first-time model (5-60 ms of
    // procedural generation, atomic) at most once per frame, and after an expensive one the next
    // waits ~cost / 4 ms frames so generation never averages more than ~4 ms per frame
    const deadline = performance.now() + budgetMs;
    let fresh = generous ? Infinity : this.genCooldown > 0 ? 0 : 1;
    if (this.genCooldown > 0) this.genCooldown--;
    let created = false;
    for (let k = 0; k < this.pending.length; k++) {
      const job = this.pending[k];
      if (!job) continue;
      if (!generous && performance.now() > deadline) break;
      const { e, lod } = job;
      if (e.asset && e.assetLod === lod) { this.pending[k] = null; continue; }
      const cold = !this.isWarm(this.cacheKey(e.view, lod));
      if (cold) {
        if (fresh <= 0) continue;
        fresh--;
      }
      const tg = performance.now();
      this.setAsset(e, lod);
      this.pending[k] = null;
      created = true;
      if (cold && !generous) this.genCooldown = Math.min(30, Math.floor((performance.now() - tg) / 4));
    }
    if (created) this.pending = this.pending.filter((j): j is { e: Entry; lod: 0 | 1 | 2 } => j !== null);
    // nothing uncached needed right now: warm the cache for buildings just beyond the detail range
    if (!generous && fresh > 0 && this.genCooldown === 0 && this.pending.length === 0 && performance.now() < deadline && this.frame % 4 === 0) {
      for (const e of this.ordered) {
        if (e.asset || e.dist > s.detailDistance * 1.5 || e.dist < s.detailDistance) continue;
        const key = this.cacheKey(e.view, 2);
        if (this.isWarm(key)) continue;
        const b = e.view;
        const f = this.forts.get(b.id);
        this.assets.building({
          kind: b.kind, level: b.level, culture: b.culture, seed: b.seed,
          construction: b.construction, damage: b.damage, ownerColor: b.ownerColor, ownerArms: b.ownerArms, lod: 2, gate: f?.gate, breach: f?.breach,
        }).dispose();
        this.keySeen.set(key, this.frame);
        this.genCooldown = 6;
        break;
      }
    }
    if (created) this.applyVisibility();
    this.stepFades();
    let detailed = 0;
    this.thinned.clear();
    for (const e of this.detailedList) {
      if (!e.asset || !e.detailed) continue;
      detailed++;
      const d = Math.sqrt((e.x - cp.x) ** 2 + (e.y - cp.y) ** 2 + (e.z - cp.z) ** 2);
      if (d < 700) e.asset.update?.(time, dt);
      // the library multiplies by the night level itself (docs/ART.md section 6)
      const lit = kept(e.kind, e.occupied) && awake(e.kind, e.id, this.hour) ? 1 : 0;
      if (lit !== e.lit) { e.asset.setLit?.(lit); e.lit = lit; e.solid = false; this.batchDirty = true; }
      this.dress(e);
      if (d < 450) this.emitFx(e, dt);
    }
    this.detailedCount = detailed;
    if (this.nearValid) this.tendIvy();
    this.updatePools();
    // Repack far settlement silhouettes only on crossing a 64m region or changing detail.
    const altitude = cp.y - this.world.heightAt(Math.max(0, Math.min(this.world.size, cp.x)), Math.max(0, Math.min(this.world.size, cp.z)));
    const limit = altitude > 1800 ? Infinity : altitude > 550 ? 7500 : Math.max(2600, s.detailDistance * 2.4);
    if (this.proxyDirty || this.proxyLimit !== limit || cp.distanceToSquared(this.proxyCentre) > 4096) {
      this.proxyLimit = limit;
      this.proxyCentre.copy(cp);
      this.rebuildProxies();
    }
    if (this.batchDirty && this.frame - this.lastBatch >= 8) this.rebuildBatches();
    for (const b of this.batches) {
      let solid = true;
      if (this.thinned.size) for (const id of b.ids) if (this.thinned.has(id)) { solid = false; break; }
      if (b.solid === solid) continue;
      b.solid = solid;
      for (const m of b.meshes) wear(m, solid);
    }
    return this.fxOut;
  }

  /** The buildings the line from the camera to the player passes: their walls thin out (assets/core/seeThrough.ts). */
  private readonly thinned = new Set<number>();
  /** A wall that has to be cut or thinned wears the material that can be; every other the solid one, which is far cheaper. */
  private dress(e: Entry): void {
    let solid = !e.fade;
    if (solid && SEE_THROUGH.on.value > 0.5) {
      const a = SEE_THROUGH.eye.value, b = SEE_THROUGH.focus.value, def = BUILDINGS[e.kind];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((e.x - a.x) * dx + (e.z - a.z) * dz) / l2)) : 0;
      const r = Math.hypot(def.w, def.d) / 2 + SEE_RADIUS + 1.5;
      if ((e.x - a.x - dx * t) ** 2 + (e.z - a.z - dz * t) ** 2 < r * r) { solid = false; this.thinned.add(e.id); }
    }
    // (a house whose inside is drawn has its materials set by the interiors layer: looked at again every frame)
    if (e.solid === solid && !this.unbatched.has(e.id)) return;
    e.solid = solid;
    wear(e.asset!.object, solid);
  }

  /** Warm light pools in front of the doors of lit, occupied homes and inns at night. */
  private updatePools(): void {
    const night = this.nightLight;
    this.poolMat.uniforms.uNight.value = night;
    if (night < 0.03) { this.poolMesh.count = 0; this.poolMesh.visible = false; return; }
    this.poolMesh.visible = true;
    if (this.frame - this.poolFrame < 10) return;
    this.poolFrame = this.frame;
    const m = this.tmpM, q = this.tmpQ, p = this.tmpV, s = this.tmpS, c = this.tmpC;
    let n = 0;
    const W = this.world.size;
    for (const e of this.detailedList) {
      if (n >= MAX_POOLS) break;
      const a = e.asset;
      if (!a || !e.lit || !kept(e.kind, e.occupied) || e.onFire || e.construction < 1 || e.dist > 240 || !POOL_KINDS.has(e.kind) || !a.doors.length) continue;
      const def = BUILDINGS[e.kind];
      const cr = Math.cos(e.rot), sr = Math.sin(e.rot);
      for (let k = 0; k < Math.min(2, a.doors.length) && n < MAX_POOLS; k++) {
        const dx = a.doors[k].x, dz = a.doors[k].z;
        // outward from the wall the door sits in
        const ox = Math.abs(dx) / Math.max(0.5, def.w / 2) > Math.abs(dz) / Math.max(0.5, def.d / 2) ? Math.sign(dx) : 0;
        const oz = ox === 0 ? (Math.sign(dz) || 1) : 0;
        const lx = dx + ox * 1.7, lz = dz + oz * 1.7;
        const wx = e.x + lx * cr + lz * sr, wz = e.z - lx * sr + lz * cr;
        const r = e.kind === 'tavern' || e.kind === 'alehouse' || e.kind === 'great_hall' || e.kind === 'palace' ? 4.6 : 3.6;
        // rest on the highest ground under the pool so the terrain does not slice through it
        let gy = -Infinity;
        for (let j = 0; j < 5; j++) {
          const ax = j === 0 ? 0 : (j === 1 ? 1 : j === 2 ? -1 : 0) * r * 0.7, az = j < 3 ? 0 : (j === 3 ? 1 : -1) * r * 0.7;
          gy = Math.max(gy, this.world.heightAt(Math.min(W, Math.max(0, wx + ax)), Math.min(W, Math.max(0, wz + az))));
        }
        q.setFromAxisAngle(this.yAxis, e.rot + Math.atan2(ox, oz));
        m.compose(p.set(wx, gy + 0.06, wz), q, s.set(r, 1, r * 1.15));
        this.poolMesh.setMatrixAt(n, m);
        // not every hearth burns as bright
        const ph = (((e.x * 0.37 + e.z * 0.61) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        this.poolMesh.setColorAt(n, c.setRGB(0.6 + 0.4 * hash01(e.id, 11 + k), ph, 0));
        n++;
      }
    }
    this.poolMesh.count = n;
    this.poolMesh.instanceMatrix.needsUpdate = true;
    if (this.poolMesh.instanceColor) this.poolMesh.instanceColor.needsUpdate = true;
  }

  /** Distances, nearest-first selection within the mesh budget, LODs and the work list. */
  private evaluate(cp: THREE.Vector3): void {
    const s = this.settings;
    this.evalPos.copy(cp);
    this.evalFrame = this.frame;
    const cands: Entry[] = [];
    this.nearList.length = 0;
    for (const e of this.ordered) {
      e.dist = Math.sqrt((e.x - cp.x) ** 2 + (e.y - cp.y) ** 2 + (e.z - cp.z) ** 2);
      if (e.dist < NEAR_R) this.nearList.push(e);
      if (e.dist < s.detailDistance * (e.detailed ? 1.08 : 1)) cands.push(e);
    }
    this.nearValid = true;
    cands.sort((a, b) => a.dist - b.dist);
    let used = 0;
    const wantDetail = this.wantDetail;
    wantDetail.clear();
    this.pending.length = 0;
    for (const e of cands) {
      const est = e.asset ? e.meshes : 3;
      if (used + est > s.drawBudget) break;
      used += est;
      wantDetail.add(e);
      const lod = this.lodFor(e);
      if (!e.asset || e.assetLod !== lod) this.pending.push({ e, lod });
    }
    this.meshesUsed = used;
    this.applyVisibility();
  }

  /** Detailed vs proxy state for every building after the wanted set or assets changed. */
  private applyVisibility(): void {
    const s = this.settings;
    this.detailedList.length = 0;
    for (const e of this.ordered) {
      const want = this.wantDetail.has(e) && e.asset !== null;
      if (want !== e.detailed) { e.detailed = want; this.proxyDirty = true; this.batchDirty = true; }
      if (e.asset) {
        e.asset.object.visible = want && !e.batched;
        if (want) e.lastDetailed = this.frame;
        else if (this.frame - e.lastDetailed > 600 && e.dist > s.detailDistance * 1.3) this.dropAsset(e);
      }
      if (want) this.detailedList.push(e);
    }
  }

  private emitFx(e: Entry, dt: number): void {
    const out = this.fxOut;
    if (e.onFire) {
      e.smokeTimer -= dt;
      if (e.smokeTimer <= 0) {
        e.smokeTimer = 0.25 + hash01(e.id, this.frame) * 0.2;
        for (const p of e.fire) {
          out.push({ kind: 'fire', x: p.x, y: p.y, z: p.z, intensity: 1 });
          out.push({ kind: 'smoke', x: p.x, y: p.y + 1.5, z: p.z, intensity: 1 });
        }
        // it runs along the roof as it takes hold: more tongues the longer it burns, on both slopes, and out at the eaves
        const def = BUILDINGS[e.kind], c = Math.cos(e.rot), s = Math.sin(e.rot), top = e.fire[0].y, tongues = 2 + Math.round(e.view.damage * 7);
        for (let i = 0; i < tongues; i++) {
          const u = hash01(e.id * 7 + i, this.frame) - 0.5, v = hash01(e.id * 13 + i, this.frame + 5) - 0.5;
          const lx = u * def.w * 0.8, lz = v * def.d * 0.7;
          out.push({ kind: 'fire', x: e.x + lx * c + lz * s, y: top - Math.abs(v) * e.height * 0.55, z: e.z - lx * s + lz * c, intensity: 0.75 });
        }
      }
      return;
    }
    if (e.construction < 1) return;
    // smoke only while something is on the fire (core/hearths.ts), thin and light
    if (kept(e.kind, e.occupied) && e.smoke.length && cooking(e.kind, e.id, this.hour)) {
      e.smokeTimer -= dt;
      if (e.smokeTimer <= 0) {
        e.smokeTimer = 0.75 * (0.85 + hash01(e.id, this.frame) * 0.3);
        for (const p of e.smoke) out.push({ kind: 'hearth_smoke', x: p.x, y: p.y, z: p.z, intensity: 0.85 });
      }
    }
    for (const em of e.emitters) {
      // working anchors (forge sparks) need someone home; mill splash runs regardless
      if (em.kind !== 'splash' && !(e.occupied || (kept(e.kind, false) && cooking(e.kind, e.id, this.hour)))) continue;
      em.acc += dt * em.rate;
      let n = 0;
      while (em.acc >= 1 && n < 4) {
        em.acc -= 1;
        n++;
        out.push({ kind: em.kind, x: em.pos.x, y: em.pos.y, z: em.pos.z, intensity: 0.7 });
      }
      if (em.acc > 4) em.acc = 0;
    }
  }

  /**
   * Group detailed static assets that share a model (library cache key) and lit state, and draw
   * each group's sub-meshes as InstancedMeshes over the shared geometry and materials.
   */
  private rebuildBatches(): void {
    this.batchDirty = false;
    this.lastBatch = this.frame;
    for (const b of this.batches) for (const m of b.meshes) { this.batchRoot.remove(m); m.dispose(); }
    this.batches.length = 0;
    const groups = new Map<string, Entry[]>();
    for (const e of this.ordered) {
      e.batched = false;
      if (!e.detailed || !e.asset || !e.isStatic || e.fade || this.unbatched.has(e.id)) continue;
      const key = `${e.assetKey}|${e.lit}`;
      let list = groups.get(key);
      if (!list) { list = []; groups.set(key, list); }
      list.push(e);
    }
    let batchedCount = 0;
    for (const list of groups.values()) {
      if (list.length < BATCH_MIN) continue;
      const proto = list[0].asset!.object.children as THREE.Mesh[];
      const meshes: THREE.InstancedMesh[] = [];
      for (let k = 0; k < proto.length; k++) {
        const pm = proto[k];
        const im = new THREE.InstancedMesh(pm.geometry, pm.material, list.length);
        im.name = `building-batch:${pm.name}`;
        im.castShadow = pm.castShadow;
        im.receiveShadow = pm.receiveShadow;
        if (pm.customDepthMaterial) im.customDepthMaterial = pm.customDepthMaterial;
        for (let i = 0; i < list.length; i++) {
          // the member's own sub-mesh transform (usually identity) under its placed object
          const obj = list[i].asset!.object;
          const child = obj.children[k];
          child.updateMatrixWorld();
          im.setMatrixAt(i, child.matrixWorld);
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.matrixAutoUpdate = false;
        this.batchRoot.add(im);
        meshes.push(im);
      }
      for (const im of meshes) wear(im, true);
      this.batches.push({ meshes, ids: list.map((e) => e.id), solid: true });
      for (const e of list) { e.batched = true; e.asset!.object.visible = false; }
      batchedCount += list.length;
    }
    this.batchedCount = batchedCount;
  }

  private ensureCapacity(mesh: THREE.InstancedMesh, n: number): THREE.InstancedMesh {
    if ((mesh.instanceMatrix.count ?? 0) >= n) return mesh;
    const cap = Math.ceil(n * 1.3) + 16;
    const fresh = new THREE.InstancedMesh(mesh.geometry, this.proxyMat, cap);
    fresh.name = mesh.name;
    fresh.frustumCulled = false;
    fresh.castShadow = true;
    fresh.receiveShadow = true;
    fresh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.root.remove(mesh);
    mesh.dispose();
    this.root.add(fresh);
    return fresh;
  }

  /**
   * Full proxy layout (when the building list changes): every building gets fixed slots in the
   * wall / roof / tower instance buffers, with its matrices kept aside so showing or hiding one
   * building later only rewrites its own slots.
   */
  private layoutProxies(): void {
    const palette = this.assets.palette;
    const n = this.ordered.length;
    const walls = this.wallMesh = this.ensureCapacity(this.wallMesh, n);
    const roofs = this.roofMesh = this.ensureCapacity(this.roofMesh, n);
    const towers = this.towerMesh = this.ensureCapacity(this.towerMesh, n);
    this.proxyStore = [new Float32Array(walls.instanceMatrix.count * 16), new Float32Array(roofs.instanceMatrix.count * 16), new Float32Array(towers.instanceMatrix.count * 16)];
    let nw = 0, nr = 0, nt = 0;
    for (const e of this.ordered) {
      e.proxySlots = [-1, -1, -1];
      e.proxyShown = false;
      const v = e.view;
      const def = BUILDINGS[v.kind];
      const sh = proxyShape(v.kind, v.level);
      if (sh.wall <= 0) continue;
      const cons = Math.min(1, Math.max(0.2, v.construction));
      const wallH = sh.wall * cons;
      this.tmpQ.setFromAxisAngle(this.yAxis, e.rot);
      const daub = sh.stone ? palette.stone : (v.culture === 'gael' || v.culture === 'cymric' ? palette.stone : v.culture === 'norse' ? palette.timber : palette.daub);
      const dmg = 1 - v.damage * 0.5;
      const isWallPiece = v.kind === 'wall' || v.kind === 'palisade';
      const ww = isWallPiece ? def.w + 0.3 : def.w * 0.98;
      this.tmpM.compose(this.tmpV.set(e.x, e.y, e.z), this.tmpQ, this.tmpS.set(ww, wallH, def.d * 0.98));
      this.tmpM.toArray(this.proxyStore[0], nw * 16);
      walls.setColorAt(nw, this.tmpC.setHex(daub).multiplyScalar(dmg * (0.94 + hash01(e.id, 1) * 0.1)));
      e.proxySlots[0] = nw++;
      if (sh.roof > 0 && cons >= 1 && v.damage < 0.8) {
        const span = Math.min(def.w, def.d) + 0.8, len = Math.max(def.w, def.d) + 0.8;
        const rh = span * sh.roof * 0.6;
        const along = def.w > def.d;
        this.tmpQ2.setFromAxisAngle(this.yAxis, along ? Math.PI / 2 : 0).premultiply(this.tmpQ);
        this.tmpM.compose(this.tmpV.set(e.x, e.y + wallH, e.z), this.tmpQ2, this.tmpS.set(span, rh, len));
        this.tmpM.toArray(this.proxyStore[1], nr * 16);
        roofs.setColorAt(nr, this.tmpC.setHex(roofColor(palette, v.culture, v.kind, v.seed)).multiplyScalar(0.92 + hash01(e.id, 2) * 0.12));
        e.proxySlots[1] = nr++;
      }
      if (sh.tower > 0) {
        const tw = v.kind === 'church' ? Math.min(5.5, def.d * 0.65) : def.d * 0.55;
        const lx = -def.w / 2 + tw / 2;
        const c = Math.cos(e.rot), s = Math.sin(e.rot);
        this.tmpM.compose(this.tmpV.set(e.x + lx * c, e.y, e.z - lx * s), this.tmpQ, this.tmpS.set(tw, sh.tower, tw));
        this.tmpM.toArray(this.proxyStore[2], nt * 16);
        towers.setColorAt(nt, this.tmpC.setHex(palette.stone).multiplyScalar(0.9));
        e.proxySlots[2] = nt++;
      }
    }
    const meshes = [walls, roofs, towers];
    this.proxyColors = meshes.map(m => m.instanceColor ? new Float32Array(m.instanceColor.array) : new Float32Array());
    this.proxyLaidOut = true;
  }

  private rebuildProxies(): void {
    this.proxyDirty = false;
    if (!this.proxyLaidOut) this.layoutProxies();
    const meshes = [this.wallMesh, this.roofMesh, this.towerMesh];
    for (const m of meshes) m.count = 0;
    for (const e of this.ordered) {
      e.proxyShown = !(e.detailed && e.asset) && e.dist <= this.proxyLimit;
      if (!e.proxyShown) continue;
      for (let k = 0; k < 3; k++) {
        const slot = e.proxySlots[k];
        if (slot < 0) continue;
        const m = meshes[k], dst = m.count++;
        m.instanceMatrix.array.set(this.proxyStore[k].subarray(slot * 16, slot * 16 + 16), dst * 16);
        m.instanceColor!.array.set(this.proxyColors[k].subarray(slot * 3, slot * 3 + 3), dst * 3);
      }
    }
    for (const m of meshes) {
      if (!m.count) continue;
      for (const a of [m.instanceMatrix, m.instanceColor!]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, m.count * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  /** The detailed model drawn for a building (placed in world space; hidden while batched), or null. */
  assetObject(id: number): THREE.Object3D | null {
    const e = this.entries.get(id);
    return e?.asset ? e.asset.object : null;
  }

  /**
   * Does a building stand between two points (labels over people)? Footprint boxes slightly shrunk (yards and
   * eaves are not walls); a box holding either end is ignored — someone in a churchyard or a market stall is
   * not hidden by the plot they stand in.
   */
  occludes(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const d = from.distanceTo(to);
    if (d < 1e-3) return false;
    const inv = this.rcInv, local = this.rcRay, box = this.rcBox, hit = this.rcHit, end = this.ocEnd;
    const ray = this.ocRay.set(from, this.ocDir.subVectors(to, from).multiplyScalar(1 / d));
    const near = this.nearValid && d + 60 + from.distanceTo(this.evalPos) < NEAR_R;
    for (const e of near ? this.nearList : this.ordered) {
      if (e.dist > d + 60) continue;
      const def = BUILDINGS[e.kind];
      const h = e.asset ? e.asset.height : proxyShape(e.kind, e.view.level).wall + 3;
      inv.makeRotationY(e.rot).setPosition(e.x, e.y, e.z).invert();
      local.copy(ray).applyMatrix4(inv);
      box.min.set(-def.w * 0.42, 0, -def.d * 0.42);
      box.max.set(def.w * 0.42, Math.max(1, h * 0.9), def.d * 0.42);
      if (box.containsPoint(local.origin) || box.containsPoint(end.copy(to).applyMatrix4(inv))) continue;
      if (local.intersectBox(box, hit) && hit.distanceTo(local.origin) < d - 0.4) return true;
    }
    return false;
  }
  private readonly ocRay = new THREE.Ray();
  private readonly ocDir = new THREE.Vector3();
  private readonly ocEnd = new THREE.Vector3();

  /** Ray vs building footprint boxes (cheap pick / camera collision). Returns nearest hit. */
  private readonly rcInv = new THREE.Matrix4();
  private readonly rcRay = new THREE.Ray();
  private readonly rcBox = new THREE.Box3();
  private readonly rcHit = new THREE.Vector3();

  /** `pad` grows the box sideways and up (eaves overhang the footprint) for a camera boom; a start point inside only the padding counts as outside. */
  // ---- interiors (docs/INTERIORS.md) ----

  /** Buildings drawn by their own model (never instanced) because they are cut open; the camera's boom passes through these. */
  private readonly unbatched = new Set<number>();
  /** The building one is inside, and the height (local) its cut-away takes off above: the boom stays in the room or leaves over the cut. */
  private readonly rayPass = new Map<number, { cut: number; rooms: readonly PRect[]; bounds: PRect }>();
  setInteriorFocus(open: ReadonlySet<number>, inside: ReadonlySet<number>, cutAt?: ReadonlyMap<number, { cut: number; rooms: readonly PRect[]; bounds: PRect }>): void {
    let changed = open.size !== this.unbatched.size;
    if (!changed) for (const id of open) if (!this.unbatched.has(id)) { changed = true; break; }
    if (changed) { this.unbatched.clear(); for (const id of open) this.unbatched.add(id); this.batchDirty = true; this.lastBatch = -100; }
    this.rayPass.clear();
    for (const id of inside) { const c = cutAt?.get(id); if (c) this.rayPass.set(id, c); }
  }

  /** The player is inside a building (its cut-away is on; the camera's boom stays in the room): J2's camera passes walls only outside. */
  isInside(): boolean { return this.rayPass.size > 0; }

  /** Where a building's model stands (world), and its detailed model when one is drawn. */
  placement(id: number): { x: number; y: number; z: number; rot: number; asset: BuildingAsset | null; lod: number; visible: boolean } | null {
    const e = this.entries.get(id);
    if (!e) return null;
    return { x: e.x, y: e.y, z: e.z, rot: e.rot, asset: e.asset, lod: e.assetLod, visible: !!e.asset && (e.asset.object.visible || e.batched) && e.detailed };
  }

  /** Every building drawn with its near model (lod 0): for the door leaves. */
  forEachNear(fn: (id: number, x: number, y: number, z: number, rot: number, asset: BuildingAsset) => void): void {
    for (const e of this.detailedList) if (e.asset && e.assetLod === 0 && e.detailed) fn(e.id, e.x, e.y, e.z, e.rot, e.asset);
  }

  raycast(ray: THREE.Ray, maxDist: number, pad = 0): { id: number; distance: number } | null {
    let best: { id: number; distance: number } | null = null;
    const inv = this.rcInv, local = this.rcRay, box = this.rcBox, hit = this.rcHit;
    // short rays from near the last evaluation point only need the buildings close by
    const near = this.nearValid && maxDist + 60 + ray.origin.distanceTo(this.evalPos) < NEAR_R;
    for (const e of near ? this.nearList : this.ordered) {
      if (e.dist > maxDist + 60) continue;
      const def = BUILDINGS[e.kind];
      const pass = this.rayPass.get(e.id);
      if (pass) {
        // inside: the boom runs in the room (the one the head is in) until it leaves it — over the cut (free) or through a
        // wall (stopped there)
        inv.makeRotationY(e.rot).setPosition(e.x, e.y, e.z).invert();
        local.copy(ray).applyMatrix4(inv);
        const o = local.origin, d = local.direction, cutY = pass.cut;
        const within = (m: number) => (q: PRect): boolean => o.x > q.x0 - m && o.x < q.x1 + m && o.z > q.z0 - m && o.z < q.z1 + m;
        const rm = pass.rooms.find(within(0)) ?? pass.rooms.find(within(0.3)) ?? pass.bounds;
        const ext = (p: number, v: number, lo: number, hi: number): number => (v > 1e-9 ? (hi - p) / v : v < -1e-9 ? (lo - p) / v : Infinity);
        const tx = ext(o.x, d.x, rm.x0 - 0.3, rm.x1 + 0.3), tz = ext(o.z, d.z, rm.z0 - 0.3, rm.z1 + 0.3), ty = ext(o.y, d.y, -50, cutY);
        const tw = Math.min(tx, tz);
        // a room too small for the camera (a passage, the foot of a stair by the back wall): the boom goes out through the wall,
        // which the cut-away takes away between the camera and the player
        if (o.y < cutY && tw < ty && tw >= 2.6 && tw <= maxDist && (!best || tw < best.distance)) best = { id: e.id, distance: tw };
        continue;
      }
      const h = e.asset ? e.asset.height : proxyShape(e.kind, e.view.level).wall + 3;
      inv.makeRotationY(e.rot).setPosition(e.x, e.y, e.z).invert();
      local.copy(ray).applyMatrix4(inv);
      box.min.set(-def.w / 2, 0, -def.d / 2);
      box.max.set(def.w / 2, Math.max(1, h), def.d / 2);
      // standing inside a walk-through footprint (market stall, cross, well): the boom must stay
      // short, under the awning, rather than run out to the far side of the box
      if (box.containsPoint(local.origin)) { if (!best || best.distance > 0) best = { id: e.id, distance: 0 }; continue; }
      if (pad > 0) {
        box.min.x -= pad; box.min.z -= pad; box.max.x += pad; box.max.z += pad; box.max.y += pad * 0.5;
        if (box.containsPoint(local.origin)) {
          box.min.x += pad; box.min.z += pad; box.max.x -= pad; box.max.z -= pad; box.max.y -= pad * 0.5;
        }
      }
      if (local.intersectBox(box, hit)) {
        const d = hit.distanceTo(local.origin);
        if (d <= maxDist && (!best || d < best.distance)) best = { id: e.id, distance: d };
      }
    }
    return best;
  }

  dispose(): void {
    for (const b of this.batches) for (const m of b.meshes) m.dispose();
    this.batches.length = 0;
    for (const e of this.entries.values()) this.dropAsset(e);
    this.entries.clear();
    this.wallMesh.dispose(); this.roofMesh.dispose(); this.towerMesh.dispose();
    this.poolMesh.dispose(); this.poolMesh.geometry.dispose(); this.poolMat.dispose();
    this.boxGeo.dispose(); this.gableGeo.dispose(); this.proxyMat.dispose();
  }
}
