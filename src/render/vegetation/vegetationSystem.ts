// Instanced vegetation and rocks from world.scatterInChunk, plus hedgerows along world.hedges.
// Chunks near the camera are loaded (time-sliced), split per kind into ready-made instance arrays,
// and aggregated into one InstancedMesh per (LOD band, kind) from the chunks currently in that
// band and in view. Felled scatter ids (view.felled()) are skipped; chunks containing changed ids
// are rebuilt. Shadows use the kit's depth material so they follow sway and leaf fall.
// Band edges do not pop: chunks straddling the near/mid edge feed both meshes and each instance
// cross-fades (dithered, by its own distance) over FADE metres; grass and small plants fade out
// at their radius instead of vanishing chunk by chunk.
import * as THREE from 'three';
import { hash01, hash3 } from '../../core/math';
import { CHUNK_SIZE, CHUNKS_PER_SIDE, type ScatterItem, type ScatterKind, type WorldModel } from '../../world/types';
import type { AssetLibrary, InstancedKit } from '../../assets/types';
import type { BuildingView } from '../../core/view';
import { GroundCover } from './groundCover';
import { VillageClutter } from './villageClutter';
import { hedgeOpen } from '../../world/hedges';

/** Dense ground cover (groundCover.ts) inside most of the grass radius; off on low quality, where that radius is small. */
export function coverRadius(s: Pick<VegetationSettings, 'grass'>): number {
  return s.grass >= 20 ? Math.min(42, s.grass * 0.8) : 0;
}

/** Village clutter (villageClutter.ts) round the camera: nearer on low quality. */
function clutterRadius(s: VegetationSettings): number {
  return s.grass >= 20 ? 80 : 45;
}

const KINDS: ScatterKind[] = [
  'oak', 'beech', 'birch', 'ash', 'willow', 'pine', 'spruce', 'apple', 'bush', 'bramble', 'reeds', 'fern',
  'grass_tuft', 'flowers', 'rock_small', 'rock_large', 'boulder', 'stump', 'log', 'deadtree', 'crag', 'slab',
];
const KIND_INDEX = new Map<ScatterKind, number>(KINDS.map((k, i) => [k, i]));

/**
 * How far each kind is drawn: 0 = grass radius only, 1 = near band only, 2 = near + mid,
 * 3 = all bands. Small things stop at the near band: further out they only read as speckle.
 */
const REACH: Record<ScatterKind, 0 | 1 | 2 | 3> = {
  oak: 3, beech: 3, birch: 3, ash: 3, willow: 3, pine: 3, spruce: 3, apple: 3, deadtree: 2, boulder: 2, crag: 2, slab: 2, rock_large: 1,
  bush: 1, bramble: 1, reeds: 1, fern: 1, rock_small: 1, stump: 1, log: 1, grass_tuft: 0, flowers: 0,
};
/** Stones that lie along the slope of the ground (a crag stands up out of it). */
const LYING = new Set<ScatterKind>(['rock_small', 'rock_large', 'boulder', 'slab']);
const TREES = new Set<ScatterKind>(['oak', 'beech', 'birch', 'ash', 'willow', 'pine', 'spruce', 'apple', 'deadtree']);

/** Instances of one kind in a chunk; woodland trees come first (the first `farCount` are drawn in the far band). */
interface KindArrays { matrices: Float32Array; count: number; farCount: number }

interface VegChunk {
  key: number;
  cx: number;
  cz: number;
  minY: number;
  maxY: number;
  kinds: (KindArrays | null)[];
  /** chunkIndex values found in item ids (for mapping felled ids back to chunks). */
  idChunk: number;
  band: number;
  /** Near-band chunk reaching past the near/mid fade start: also feeds the mid band. */
  edge: boolean;
  visible: boolean;
  lastUsed: number;
  /** Distance from the camera at the last evaluation (m). */
  dist: number;
}

interface BandMesh {
  mesh: THREE.InstancedMesh | null;
  capacity: number;
  // Unchanged stretches retain their GPU offsets across nearby chunk changes.
  spans: Map<KindArrays, {start: number; count: number; sink: number}>;
  dirty: boolean;
  count: number;
  /** Per-instance distance fade window of this band (see createVegetationMaterial). */
  fade: THREE.Vector4;
}

export interface VegetationSettings {
  near: number;
  mid: number;
  far: number;
  grass: number;
  maxPerKind: number;
  /** Triangle cap per (band, kind) mesh. */
  kindTris: number;
}

function kitTriangles(kit: InstancedKit): number {
  const g = kit.geometry;
  return Math.max(1, (g.index ? g.index.count : g.getAttribute('position').count) / 3);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _lean = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);
const _box = new THREE.Box3();
/** Width of the dithered cross-fade at the grass / near / mid band edges (m). */
const FADE = 18;
/** Farthest instance in a chunk from its nearest point (chunk diagonal). */
const CHUNK_REACH = CHUNK_SIZE * Math.SQRT2;
const NO_FADE = new THREE.Vector4(-2, -1, 1e9, 2e9);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/** Plants written into the buffers in one frame, about (64 bytes each). */
const PLANTS_A_FRAME = 3200;

export class VegetationSystem {
  readonly root = new THREE.Group();
  private readonly chunks = new Map<number, VegChunk>();
  private readonly hedgeBuckets = new Map<number, number[]>();
  /** band (0 grass, 1 near, 2 mid, 3 far) × kind */
  private readonly meshes: BandMesh[][] = [];
  private readonly kits = new Map<string, InstancedKit>();
  private readonly queue: number[] = [];
  private lastEval = new THREE.Vector3(Infinity, 0, 0);
  private lastDir = new THREE.Vector3();
  private frame = 0;
  private felledVersion = -1;
  private felledCopy = new Set<number>();
  private felled: ReadonlySet<number> = new Set();
  private readonly wideFrustum = new THREE.Frustum();
  private readonly wideCam = new THREE.PerspectiveCamera();
  private forceEval = true;
  /** Running cost of loading one chunk (ms) and frames without progress. */
  private chunkMs = 0.8;
  private starved = 0;
  instances = 0;
  loadedChunks = 0;

  /** Valheim pass: render-only grass, flowers, ferns and pebbles round the camera. */
  readonly cover: GroundCover;
  /** Valheim pass: render-only barrels, crates, woodpiles and the like round the homes near the camera. */
  readonly clutter: VillageClutter;

  constructor(private readonly world: WorldModel, private readonly assets: AssetLibrary, private settings: VegetationSettings) {
    this.root.name = 'vegetation';
    this.cover = new GroundCover(world, assets);
    this.cover.configure(coverRadius(settings));
    this.root.add(this.cover.root);
    this.clutter = new VillageClutter(world, assets);
    this.clutter.configure(clutterRadius(settings));
    this.root.add(this.clutter.root);
    // hedgerow segments bucketed by the scatter chunks they cross
    const h = world.hedges;
    if (h) {
      for (let si = 0; si < h.length / 4; si++) {
        const x0 = Math.min(h[si * 4], h[si * 4 + 2]), x1 = Math.max(h[si * 4], h[si * 4 + 2]);
        const z0 = Math.min(h[si * 4 + 1], h[si * 4 + 3]), z1 = Math.max(h[si * 4 + 1], h[si * 4 + 3]);
        for (let cz = Math.floor((z0 - 1) / CHUNK_SIZE); cz <= Math.floor((z1 + 1) / CHUNK_SIZE); cz++) {
          for (let cx = Math.floor((x0 - 1) / CHUNK_SIZE); cx <= Math.floor((x1 + 1) / CHUNK_SIZE); cx++) {
            if (cx < 0 || cz < 0 || cx >= CHUNKS_PER_SIDE || cz >= CHUNKS_PER_SIDE) continue;
            const key = cz * CHUNKS_PER_SIDE + cx;
            let list = this.hedgeBuckets.get(key);
            if (!list) { list = []; this.hedgeBuckets.set(key, list); }
            list.push(si);
          }
        }
      }
    }
    for (let b = 0; b < 4; b++) {
      this.meshes.push(KINDS.map(() => ({ mesh: null, capacity: 0, spans: new Map(), dirty: false, count: 0, fade: NO_FADE.clone() })));
    }
  }

  configure(s: VegetationSettings): void {
    this.settings = s;
    this.cover.configure(coverRadius(s));
    this.clutter.configure(clutterRadius(s));
    for (const band of this.meshes) for (const m of band) m.dirty = true;
    this.forceEval = true;
  }

  private kit(kind: ScatterKind, lod: 0 | 1 | 2): InstancedKit {
    const key = `${kind}:${lod}`;
    let k = this.kits.get(key);
    if (!k) { k = this.assets.vegetation(kind, lod); this.kits.set(key, k); }
    return k;
  }

  /** Mark chunks containing felled ids that changed since the last call. */
  setFelled(version: number, felled: ReadonlySet<number>): void {
    if (version === this.felledVersion) { this.felled = felled; return; }
    this.felledVersion = version;
    const changed = new Set<number>();
    for (const id of felled) if (!this.felledCopy.has(id)) changed.add(Math.floor(id / 4096));
    for (const id of this.felledCopy) if (!felled.has(id)) changed.add(Math.floor(id / 4096));
    this.felledCopy = new Set(felled);
    this.felled = felled;
    if (!changed.size) return;
    for (const c of this.chunks.values()) {
      if (changed.has(c.idChunk)) {
        this.disposeChunk(c);
        this.markBandDirty(c);
      }
    }
    this.forceEval = true;
  }

  update(camera: THREE.PerspectiveCamera, budgetMs: number): number {
    this.frame++;
    const t0 = performance.now();
    const cp = camera.position;
    camera.getWorldDirection(_v1);
    const moved = cp.distanceTo(this.lastEval) > 3 || _v1.dot(this.lastDir) < 0.9985 || this.frame % 30 === 0;
    if (moved || this.forceEval) {
      this.forceEval = false;
      this.lastEval.copy(cp);
      this.lastDir.copy(_v1);
      this.evaluate(camera);
    }
    // load queued chunks within budget (a chunk starts only if it is expected to fit; one is
    // forced after a few starved frames so loading always progresses)
    const deadline = t0 + budgetMs;
    let loaded = 0;
    while (this.queue.length) {
      const now = performance.now();
      if (now + this.chunkMs > deadline && !(loaded === 0 && this.starved >= 4)) break;
      const key = this.queue.shift()!;
      if (this.chunks.has(key)) continue;
      this.loadChunk(key);
      this.chunkMs = this.chunkMs * 0.85 + (performance.now() - now) * 0.15;
      this.forceEval = true;
      loaded++;
    }
    this.starved = loaded > 0 || !this.queue.length ? 0 : this.starved + 1;
    this.rebuildDirty(this.settling ? Infinity : PLANTS_A_FRAME);
    this.cover.update(camera, Math.max(0.4, budgetMs - (performance.now() - t0)));
    this.clutter.update(camera);
    return performance.now() - t0;
  }

  /** Everything at once: behind a loading screen, or for a test. */
  private settling = false;

  settle(camera: THREE.PerspectiveCamera, maxMs: number): void {
    const t0 = performance.now();
    this.settling = true;
    this.forceEval = true;
    for (let i = 0; i < 400; i++) {
      this.update(camera, 50);
      if (!this.queue.length) break;
      if (performance.now() - t0 > maxMs) break;
    }
    this.forceEval = true;
    this.update(camera, 0);
    this.settling = false;
    this.cover.settle(camera);
    this.clutter.settle(camera);
  }

  /** Buildings keep the ground cover out of their footprints and gather the village clutter. */
  setBuildings(list: readonly BuildingView[], version: number): void {
    this.cover.setBuildings(list, version);
    this.clutter.setBuildings(list, version);
  }

  private evaluate(camera: THREE.PerspectiveCamera): void {
    const s = this.settings;
    const cp = camera.position;
    // widened frustum so small rotations do not churn the instance buffers
    this.wideCam.copy(camera);
    this.wideCam.fov = Math.min(170, camera.fov * 1.35 + 8);
    this.wideCam.near = 0.5;
    this.wideCam.far = s.far + 200;
    this.wideCam.updateProjectionMatrix();
    this.wideCam.updateMatrixWorld();
    _m.multiplyMatrices(this.wideCam.projectionMatrix, this.wideCam.matrixWorldInverse);
    this.wideFrustum.setFromProjectionMatrix(_m);

    const R = s.far;
    const c0x = Math.max(0, Math.floor((cp.x - R) / CHUNK_SIZE)), c1x = Math.min(CHUNKS_PER_SIDE - 1, Math.floor((cp.x + R) / CHUNK_SIZE));
    const c0z = Math.max(0, Math.floor((cp.z - R) / CHUNK_SIZE)), c1z = Math.min(CHUNKS_PER_SIDE - 1, Math.floor((cp.z + R) / CHUNK_SIZE));
    const want: { key: number; d: number }[] = [];
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
        const dx = Math.max(x0 - cp.x, 0, cp.x - (x0 + CHUNK_SIZE));
        const dz = Math.max(z0 - cp.z, 0, cp.z - (z0 + CHUNK_SIZE));
        const key = cz * CHUNKS_PER_SIDE + cx;
        const c = this.chunks.get(key);
        // unloaded chunks: assume ground somewhere below 1500 m so high (map) cameras load nothing
        const dyEst = c ? Math.max(c.minY - cp.y, 0, cp.y - c.maxY) : Math.max(0, cp.y - 1500);
        const d = Math.sqrt(dx * dx + dz * dz + dyEst * dyEst);
        if (d > R) continue;
        if (!c) {
          // Don't generate unseen forests behind the camera. Keep a full ring for turns.
          _box.set(_v1.set(x0, -120, z0), _v2.set(x0 + CHUNK_SIZE, 1850, z0 + CHUNK_SIZE));
          if (d < s.mid || this.wideFrustum.intersectsBox(_box)) want.push({ key, d });
          continue;
        }
        c.lastUsed = this.frame;
        if (Math.abs(c.dist - d) > 40) this.markBandDirty(c);
        c.dist = d;
        // bands by horizontal distance, the same measure the shader fades by (instance distances
        // in a chunk are never below the chunk's), so the near/mid hand-over has no gaps
        const dh = Math.sqrt(dx * dx + dz * dz);
        const band = dh < s.grass ? 0 : dh < s.near ? 1 : dh < s.mid ? 2 : 3;
        const edge = band <= 1 && dh + CHUNK_REACH > s.near - FADE;
        _box.set(_v1.set(x0, c.minY - 2, z0), _v2.set(x0 + CHUNK_SIZE, c.maxY + 44, z0 + CHUNK_SIZE));
        const vis = d < 40 || this.wideFrustum.intersectsBox(_box);
        if (band !== c.band || vis !== c.visible || edge !== c.edge) {
          this.markBandDirty(c);
          c.band = band;
          c.visible = vis;
          c.edge = edge;
          this.markBandDirty(c);
        }
      }
    }
    // chunks now out of range
    for (const c of this.chunks.values()) {
      if (c.lastUsed !== this.frame && c.band !== -1) {
        this.markBandDirty(c);
        c.band = -1;
        c.visible = false;
      }
    }
    want.sort((a, b) => a.d - b.d);
    this.queue.length = 0;
    for (const w of want) this.queue.push(w.key);
    // evict far chunks
    if (this.chunks.size > 4500) {
      const old = [...this.chunks.values()].filter((c) => c.band === -1).sort((a, b) => a.lastUsed - b.lastUsed);
      for (let k = 0; k < old.length && this.chunks.size > 3800; k++) this.disposeChunk(old[k]);
    }
    this.loadedChunks = this.chunks.size;
  }

  /** Which bands a chunk in band `band` contributes to for kind index k. */
  private markBandDirty(c: VegChunk): void {
    if (c.band < 0 || !c.visible) return;
    for (let k = 0; k < KINDS.length; k++) {
      if (!c.kinds[k]) continue;
      const b = this.bandFor(KINDS[k], c.band);
      if (b >= 0) this.meshes[b][k].dirty = true;
      if (c.edge && this.bandFor(KINDS[k], 2) === 2) this.meshes[2][k].dirty = true;
    }
  }

  /** Mesh band used by a kind in a chunk band (-1 = not drawn). Grass band uses lod0 kits. */
  private bandFor(kind: ScatterKind, chunkBand: number): number {
    const reach = REACH[kind];
    if (reach === 0) return chunkBand === 0 ? 0 : -1;
    if (reach === 1) return chunkBand <= 1 ? 1 : -1;
    if (reach === 2) return chunkBand <= 1 ? 1 : chunkBand === 2 ? 2 : -1;
    return chunkBand <= 1 ? 1 : chunkBand;
  }

  /** Hedgerow plants falling in a chunk: dense bushes every ~1.7 m and the odd hedgerow tree. */
  private hedgeItems(key: number, cx: number, cz: number): ScatterItem[] {
    const segs = this.hedgeBuckets.get(key);
    if (!segs) return [];
    const h = this.world.hedges!;
    const out: ScatterItem[] = [];
    const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
    for (const si of segs) {
      const ax = h[si * 4], az = h[si * 4 + 1], bx = h[si * 4 + 2], bz = h[si * 4 + 3];
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.floor(len / 1.7));
      const nx = -(bz - az) / (len || 1), nz = (bx - ax) / (len || 1);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const hs = hash3(si, i, 77);
        const off = ((hs & 255) / 255 - 0.5) * 0.7;
        const x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off;
        if (x < x0 || x >= x0 + CHUNK_SIZE || z < z0 || z >= z0 + CHUNK_SIZE) continue;
        const tree = (hs >>> 8) % 23 === 0;
        if (!tree && hedgeOpen(x, z)) continue;
        out.push({
          // synthetic ids stay negative so they never collide with felled scatter ids
          id: -(si * 4096 + i + 1), kind: tree ? ((hs >>> 16) % 3 === 0 ? 'ash' : 'oak') : 'bush',
          x, z, scale: tree ? 0.75 + ((hs >>> 20) & 15) / 40 : 0.5 + ((hs >>> 20) & 15) / 60, rot: ((hs >>> 4) % 628) / 100, variant: hs % 4,
        });
      }
    }
    return out;
  }

  private loadChunk(key: number): void {
    const cx = key % CHUNKS_PER_SIDE, cz = Math.floor(key / CHUNKS_PER_SIDE);
    const hedge = this.hedgeItems(key, cx, cz);
    const scatter = this.world.scatterInChunk(cx, cz);
    const items = hedge.length ? [...scatter, ...hedge] : scatter;
    const counts = new Int32Array(KINDS.length);
    for (const it of items) if (!this.felled.has(it.id)) counts[KIND_INDEX.get(it.kind) ?? 0]++;
    const kinds: (KindArrays | null)[] = KINDS.map((_, k) => counts[k] ? { matrices: new Float32Array(counts[k] * 16), count: 0, farCount: 0 } : null);
    let minY = Infinity, maxY = -Infinity;
    let idChunk = key;
    // far band: only trees standing in woodland (isolated field trees far away read as speckle);
    // woodland trees first, then a deterministic shuffle so prefixes are spatially uniform (thinning)
    const inWood = items.map((it) => TREES.has(it.kind) && it.id >= 0 && this.world.forestAt(it.x, it.z) > 0.3);
    const order = items.map((_, i) => i).sort((a, b) => (inWood[a] === inWood[b] ? hash3(items[a].id, 3) - hash3(items[b].id, 3) : inWood[a] ? -1 : 1));
    for (const idx of order) {
      const it = items[idx];
      if (it.id >= 0) idChunk = Math.floor(it.id / 4096);
      if (this.felled.has(it.id)) continue;
      const k = KIND_INDEX.get(it.kind) ?? 0;
      const arr = kinds[k]!;
      const y = this.world.heightAt(it.x, it.z) - 0.08 * it.scale;
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      const v = it.variant % 4;
      const stretch = 0.9 + v * 0.06;
      let sx = it.scale, sy = it.scale * stretch;
      // hero pass, second round: about a fifth of the trees are old giants, a third to two-thirds taller and broader in the crown
      if (TREES.has(it.kind) && it.kind !== 'apple' && it.kind !== 'deadtree') {
        const g = hash01(Math.abs(it.id) + 7, it.variant, 91);
        if (g < 0.2) { const k = 1.3 + g * 1.8; sy *= k; sx *= 1 + (k - 1) * 0.5; }
      }
      _q.setFromAxisAngle(_y, it.rot);
      if (LYING.has(it.kind)) {
        const r = it.kind === 'slab' ? 2.6 : 1.2, w = this.world;
        _v1.set(w.heightAt(it.x - r, it.z) - w.heightAt(it.x + r, it.z), 2 * r, w.heightAt(it.x, it.z - r) - w.heightAt(it.x, it.z + r)).normalize();
        _q.premultiply(_lean.setFromUnitVectors(_y, _v1));
      }
      _m.compose(_p.set(it.x, y, it.z), _q, _s.set(sx, sy, sx));
      _m.toArray(arr.matrices, arr.count * 16);
      arr.count++;
      if (inWood[idx]) arr.farCount++;
    }
    if (minY === Infinity) { minY = this.world.heightAt(cx * CHUNK_SIZE + 32, cz * CHUNK_SIZE + 32); maxY = minY; }
    const chunk: VegChunk = { key, cx, cz, minY, maxY, kinds, idChunk, band: -1, edge: false, visible: false, lastUsed: this.frame, dist: Infinity };
    this.chunks.set(key, chunk);
  }

  private disposeChunk(c: VegChunk): void {
    this.markBandDirty(c);
    this.chunks.delete(c.key);
  }

  /** The kind whose turn it is when not all of them can be done in one frame. */
  private turn = 0;

  /**
   * Writes the instances of the kinds that have changed: all the bands of one kind together (a plant passes from one to the next, and must
   * not be missing between them), and no more than `most` plants in a frame. Riding fast changes nearly every kind at once.
   */
  private rebuildDirty(most: number): void {
    const s = this.settings;
    let total = 0, written = 0;
    const from = this.turn;
    for (let i = 0; i < KINDS.length; i++) {
      const k = (from + i) % KINDS.length;
      const wait = written >= most;
      if (wait && this.turn === from) this.turn = k;
      for (let b = 0; b < 4; b++) {
        if (wait) { total += this.meshes[b][k].count; continue; }
        const bm = this.meshes[b][k];
        if (!bm.dirty) { total += bm.count; continue; }
        bm.dirty = false;
        // gather contributing chunks
        let need = 0;
        const list: KindArrays[] = [];
        const sinks: number[] = [];
        for (const c of this.chunks.values()) {
          if (!c.visible || c.band < 0) continue;
          const arr = c.kinds[k];
          if (!arr || !arr.count) continue;
          const own = this.bandFor(KINDS[k], c.band) === b;
          // near chunks straddling the near/mid edge also feed the mid band (cross-fade)
          if (!own && !(b === 2 && c.edge && this.bandFor(KINDS[k], 2) === 2)) continue;
          if (b === 3 && !arr.farCount) continue;
          list.push(arr);
          // coarser terrain LODs sag below hilltops; sink distant plants so they never float
          sinks.push(Math.min(4, Math.max(0, (c.dist - 140) * 0.0035)));
          need += b === 3 ? arr.farCount : arr.count;
        }
        // per-instance fade windows: grass fades out at its radius, the near band hands over to
        // the mid band over FADE metres, kinds that stop at the near band fade out there
        const reach = REACH[KINDS[k]];
        if (b === 0) bm.fade.set(-2, -1, s.grass - FADE * 0.7, s.grass);
        else if (b === 1) bm.fade.set(-2, -1, s.near - FADE, s.near);
        else if (b === 2) bm.fade.set(s.near - FADE, s.near, reach === 2 ? s.mid - FADE : 1e9, reach === 2 ? s.mid : 2e9);
        else bm.fade.copy(NO_FADE);
        const lodK = (b <= 1 ? 0 : b === 2 ? 1 : 2) as 0 | 1 | 2;
        const cap = Math.min(s.maxPerKind, Math.floor(s.kindTris / kitTriangles(this.kit(KINDS[k], lodK))));
        const ratio = need > cap ? cap / need : 1;
        const avail = (a: KindArrays) => (b === 3 ? a.farCount : a.count);
        if (ratio < 1) need = 0, list.forEach((a) => { need += Math.floor(avail(a) * ratio); });
        if (need === 0) {
          if (bm.mesh) bm.mesh.count = 0;
          bm.spans.clear();
          bm.count = 0;
          continue;
        }
        if (!bm.mesh || bm.capacity < need) {
          if (bm.mesh) { this.root.remove(bm.mesh); bm.mesh.dispose(); }
          const lod = (b <= 1 ? 0 : b === 2 ? 1 : 2) as 0 | 1 | 2;
          const kit = this.kit(KINDS[k], lod);
          const cap = Math.ceil(need * 1.8) + 96;
          const mesh = new THREE.InstancedMesh(kit.geometry, kit.material, cap);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.frustumCulled = false;
          mesh.castShadow = b <= 1 && KINDS[k] !== 'grass_tuft' && KINDS[k] !== 'flowers';
          // shadows follow wind sway and leaf fall (docs/ART.md section 6)
          if (kit.depthMaterial) mesh.customDepthMaterial = kit.depthMaterial;
          mesh.receiveShadow = true;
          mesh.name = `veg:${KINDS[k]}:${b}`;

          mesh.matrixAutoUpdate = false;
          this.root.add(mesh);
          bm.spans.clear();
          bm.mesh = mesh;
          bm.capacity = cap;
        }
        const mats = bm.mesh.instanceMatrix.array as Float32Array;
        let o = 0, first = Infinity, last = 0;
        const spans: BandMesh['spans'] = new Map();
        for (let li = 0; li < list.length; li++) {
          const a = list[li];
          const n = ratio < 1 ? Math.floor(avail(a) * ratio) : avail(a);
          if (!n) continue;
          let sink = sinks[li];
          const prev = bm.spans.get(a);
          if (prev && Math.abs(prev.sink - sink) < 0.07) sink = prev.sink;
          if (!prev || prev.start !== o || prev.count !== n || prev.sink !== sink) {
            mats.set(a.matrices.subarray(0, n * 16), o * 16);
            if (sink > 0) for (let q = 0; q < n; q++) mats[(o + q) * 16 + 13] -= sink;
            first = Math.min(first, o);
            last = o + n;
          }
          spans.set(a, { start: o, count: n, sink });
          o += n;
        }
        // the kit's material is per (kind, lod), and each band uses its own lod: set its fade window
        const fadeU = (bm.mesh.material as THREE.Material).userData?.lodFade as { value: THREE.Vector4 } | undefined;
        fadeU?.value.copy(bm.fade);
        bm.mesh.count = o;
        bm.spans = spans;
        if (last > first) {
          written += last - first;
          const attr = bm.mesh.instanceMatrix;
          // During warm-up several edits may precede a single draw.
          for (const range of attr.updateRanges) {
            first = Math.min(first, range.start / 16);
            last = Math.max(last, (range.start + range.count) / 16);
          }
          attr.clearUpdateRanges();
          attr.addUpdateRange(first * 16, (last - first) * 16);
          attr.needsUpdate = true;
        }
        bm.count = o;
        total += o;
      }
    }
    this.instances = total;
  }

  dispose(): void {
    this.cover.dispose();
    this.clutter.dispose();
    for (const band of this.meshes) for (const bm of band) bm.mesh?.dispose();
    this.chunks.clear();
    this.root.clear();
  }
}
