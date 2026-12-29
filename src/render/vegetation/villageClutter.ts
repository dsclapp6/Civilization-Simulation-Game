// Valheim pass: village clutter. Homes and workshops near the camera gather the odds and ends of a lived-in yard
// against their back and side walls and at the front corners: barrels, crates, sacks, a woodpile with its chopping
// stump, logs, straw, a trough. Render-only and deterministic per building (its id and seed), laid out again only when
// the buildings or the camera's 16 m cell change; drawn as one InstancedMesh per prop kit. The sim never sees it.
import { hedgeOpen } from '../../world/hedges';
import * as THREE from 'three';
import type { AssetLibrary, InstancedKit, PropKind } from '../../assets/types';
import { BUILDINGS, type BuildingKind } from '../../content/types';
import type { BuildingView } from '../../core/view';
import { Ground, type Road, type Strip, type WorldModel } from '../../world/types';
import { signsOn } from '../../world/signs';
import { SignLetters } from './signLetters';

/** Kinds that gather clutter, with how much (items per 10 m of wall, before the dice). */
const CLUTTER_KINDS: Partial<Record<BuildingKind, number>> = {
  hovel: 1.6, cottage: 1.8, longhouse: 1.6, townhouse: 1.4, manor_house: 1.2,
  smithy: 2.2, carpenter: 2.4, tannery: 2.0, weaver: 1.6, bakehouse: 2.0, brewhouse: 2.4, alehouse: 2.2, tavern: 2.0,
  slaughterhouse: 1.6, granary: 1.4, barn: 1.0, cowshed: 1.0, stable: 1.2, warehouse: 1.8, market_hall: 1.4,
};

/** The yard set and its weights; work places lean to barrels, crates and timber. */
const HOME_SET: readonly [PropKind, number][] = [
  ['barrel', 3], ['crate', 2], ['sack_pile', 1.5], ['woodpile', 2.2], ['stump', 1.4], ['logs', 1],
  ['straw_bundles', 0.8], ['bench', 0.7], ['trough', 0.5], ['plank_pile', 0.4], ['stone_pile', 0.4],
];
const WORK_SET: readonly [PropKind, number][] = [
  ['barrel', 3.5], ['crate', 3], ['sack_pile', 2], ['plank_pile', 1], ['logs', 1.2], ['woodpile', 1],
  ['stump', 0.6], ['straw_bundles', 0.6], ['stone_pile', 0.5], ['trough', 0.4],
];
const HOMES = new Set<BuildingKind>(['hovel', 'cottage', 'longhouse', 'townhouse', 'manor_house']);
/** Long things lie along the wall. */
const ALONG = new Set<PropKind>(['woodpile', 'logs', 'plank_pile', 'bench', 'trough', 'straw_bundles']);
/** Things that come in twos and threes. */
const SOCIAL = new Set<PropKind>(['barrel', 'crate', 'sack_pile']);
const BARE = new Set<number>([Ground.Road, Ground.Path, Ground.Cobbles, Ground.Field, Ground.Snow]);
const CELL = 16;

function hash(a: number, b: number, salt: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function pickKind(set: readonly [PropKind, number][], r: number): PropKind {
  let tot = 0;
  for (const [, w] of set) tot += w;
  let x = r * tot;
  for (const [k, w] of set) { x -= w; if (x <= 0) return k; }
  return set[set.length - 1][0];
}

/** One placed thing: kind, kit variant, world x, y, z, yaw. */
export interface ClutterItem { kind: PropKind; v: number; x: number; y: number; z: number; rot: number; /** Hacked down: a low ruin of itself that is in nobody's way. */ cut?: boolean; /** What is painted on it ("Ashby|1.2 km"). */ text?: string }

/**
 * The clutter of one building (deterministic). `blocked(x, z)` is true inside any building's footprint (its own
 * included), so the things stay in the yard.
 */
export function clutterFor(world: WorldModel, b: BuildingView, blocked: (x: number, z: number) => boolean): ClutterItem[] {
  const rate = CLUTTER_KINDS[b.kind];
  const def = BUILDINGS[b.kind];
  if (!rate || !def) return [];
  const set = HOMES.has(b.kind) ? HOME_SET : WORK_SET;
  const hw = def.w / 2, hd = def.d / 2;
  const cr = Math.cos(b.rot), sr = Math.sin(b.rot);
  const toWorld = (lx: number, lz: number): [number, number] => [b.x + lx * cr + lz * sr, b.z - lx * sr + lz * cr];
  const id = b.id | 0, seed = b.seed | 0;
  const perim = (def.w + def.d) * 2;
  const n = Math.max(2, Math.round((perim / 10) * rate * (0.7 + hash(id, seed, 1) * 0.6)));
  const out: ClutterItem[] = [];
  const taken: number[] = [];
  const free = (x: number, z: number, r: number): boolean => {
    for (let i = 0; i < taken.length; i += 3) if (Math.hypot(x - taken[i], z - taken[i + 1]) < r + taken[i + 2]) return false;
    return true;
  };
  let tries = 0;
  for (let g = 0; out.length < n && tries < n * 4; g++, tries++) {
    // a group's anchor: the back wall, either end, or a front corner (the middle of the front is the way in)
    const side = Math.floor(hash(id, g, 2) * 7);
    const off = 0.32 + hash(id, g, 3) * 0.3;
    let lx: number, lz: number, ax: number, az: number;
    if (side <= 2) { lx = (hash(id, g, 4) - 0.5) * (def.w - 1.2); lz = -hd - off; ax = 1; az = 0; }
    else if (side === 3) { lx = -hw - off; lz = (hash(id, g, 4) - 0.5) * (def.d - 1.2); ax = 0; az = 1; }
    else if (side === 4) { lx = hw + off; lz = (hash(id, g, 4) - 0.5) * (def.d - 1.2); ax = 0; az = 1; }
    else { const s = side === 5 ? -1 : 1; lx = s * (hw - 0.4 - hash(id, g, 4) * 0.5); lz = hd + off; ax = 1; az = 0; }
    const first = pickKind(set, hash(id, g, 5));
    const count = SOCIAL.has(first) ? 1 + Math.floor(hash(id, g, 6) * 3) : first === 'woodpile' ? 2 : 1;
    for (let i = 0; i < count && out.length < n; i++) {
      // a woodpile brings its chopping stump; barrels, crates and sacks their fellows
      const kind = i === 0 ? first : first === 'woodpile' ? 'stump' : hash(id, g * 7 + i, 7) < 0.7 ? first : pickKind(set, hash(id, g * 7 + i, 8));
      const step = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (kind === 'stump' ? 1.5 : 0.78);
      const jx = lx + ax * step + (hash(id, g * 7 + i, 9) - 0.5) * 0.12;
      const jz = lz + az * step + (hash(id, g * 7 + i, 10) - 0.5) * 0.12;
      const [x, z] = toWorld(jx, jz);
      const r = ALONG.has(kind) ? 0.9 : 0.42;
      if (!free(x, z, r) || blocked(x, z)) continue;
      const ground = world.groundAt(x, z);
      if (BARE.has(ground) || world.waterSurfaceAt(x, z) !== null) continue;
      const y = world.heightAt(x, z);
      // not on a bank: the low corner of a long thing would float
      if (Math.abs(world.heightAt(x + 0.6, z) - y) > 0.35 || Math.abs(world.heightAt(x, z + 0.6) - y) > 0.35) continue;
      const wallYaw = b.rot + (az ? Math.PI / 2 : 0);
      const rot = ALONG.has(kind) ? wallYaw + (hash(id, g * 7 + i, 11) - 0.5) * 0.16 : hash(id, g * 7 + i, 12) * Math.PI * 2;
      taken.push(x, z, r);
      out.push({ kind, v: Math.floor(hash(id, g * 7 + i, 13) * 2), x, y: y - 0.02, z, rot });
    }
  }
  return out;
}

/** Cells (m) the road life and field edges are bucketed in. */
const SIDE_CELL = 64;

/** True on ground a roadside thing may stand on (not on the way itself, a field, water or a bank). */
function standable(world: WorldModel, x: number, z: number): number | null {
  if (x < 1 || z < 1 || x > world.size - 1 || z > world.size - 1) return null;
  if (BARE.has(world.groundAt(x, z)) || world.waterSurfaceAt(x, z) !== null) return null;
  const y = world.heightAt(x, z);
  if (Math.abs(world.heightAt(x + 0.5, z) - y) > 0.3 || Math.abs(world.heightAt(x, z + 0.5) - y) > 0.3) return null;
  return y;
}

/**
 * Road life along one road (the targeted visual upgrade; deterministic): a signpost where it leaves a place or meets
 * another way, milestones along the highways and roads, now and then a wayside shrine or cross, and the odd broken run of fence beside the tracks and paths. Laid on the verge, facing the way.
 */
export function roadsideFor(world: WorldModel, rd: Road): ClutterItem[] {
  const out: ClutterItem[] = [];
  const pts = rd.points;
  if (pts.length < 2 || rd.width < 1.2) return out;
  const hw = rd.width / 2;
  const major = rd.kind === 'road' || rd.kind === 'highway';
  const inVillage = (x: number, z: number): boolean => {
    for (const s of world.settlements) if (Math.abs(s.x - x) < s.radius && Math.abs(s.z - z) < s.radius && Math.hypot(s.x - x, s.z - z) < s.radius * 0.9) return true;
    return false;
  };
  const put = (kind: PropKind, at: number, side: number, off: number, along: boolean, v = 0): void => {
    // the point `at` metres along the road, `off` metres beyond its edge on `side`
    let d = at;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > len && i < pts.length - 2) { d -= len; continue; }
      const t = Math.min(1, d / (len || 1));
      const tx = (b.x - a.x) / (len || 1), tz = (b.z - a.z) / (len || 1);
      const nx = -tz, nz = tx;
      const x = a.x + (b.x - a.x) * t + nx * side * (hw + off), z = a.z + (b.z - a.z) * t + nz * side * (hw + off);
      const y = standable(world, x, z);
      if (y === null) return;
      // long things lie along the way; the rest face it (their front is +z)
      const rot = along ? Math.atan2(-tz, tx) : Math.atan2(-side * nx, -side * nz);
      out.push({ kind, v, x, y: y - 0.02, z, rot });
      return;
    }
  };
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
  if (total < 12) return out;
  const id = rd.id;
  // the signposts (world/signs.ts): every arm points down the road to the place written on it
  for (const s of signsOn(world, id, (x, z) => standable(world, x, z) !== null)) {
    const y = world.heightAt(s.x, s.z) - 0.02;
    out.push({ kind: 'signpost', v: s.node % 4, x: s.x, y, z: s.z, rot: 0 });
    s.arms.forEach((a, i) => out.push({ kind: 'sign_arm', v: (s.node + i) % 4, x: s.x, y: y + 2.2 - i * 0.31, z: s.z, rot: Math.atan2(-a.dz, a.dx), text: `${a.name}|${a.dist >= 950 ? `${(a.dist / 1000).toFixed(a.dist < 9500 ? 1 : 0)} km` : `${Math.round(a.dist / 50) * 50 || 50} m`}` }));
  }
  for (let s = 18; s < total - 18; s += 6) {
    const k = Math.floor(s / 6);
    const [x, z] = pointAt(pts, s);
    const village = inVillage(x, z);
    const side = hash(id, k, 63) < 0.5 ? 1 : -1;
    if (village) continue; // (the villages are lit by their torches: sim/torches.ts)
    if (major && k % 25 === 0) put('milestone', s, side, 0.5, false, Math.floor(hash(id, k, 64) * 4));
    else if (hash(id, k, 65) < (major ? 0.012 : 0.008)) put(hash(id, k, 66) < 0.55 ? 'shrine' : 'wayside_cross', s, side, 1.4, false, Math.floor(hash(id, k, 67) * 4));
    else if (!major && hash(id, k, 68) < 0.03) {
      // a short run of old fence, one length broken
      const n = 2 + Math.floor(hash(id, k, 69) * 3), broken = Math.floor(hash(id, k, 70) * n);
      for (let q = 0; q < n && s + q * 3 < total - 18; q++) put(q === broken ? 'fence_broken' : 'fence_rail', s + q * 3, side, 1.2, true, Math.floor(hash(id, k + q, 71) * 4));
      s += n * 3;
    }
  }
  return out;
}

/** The point `d` metres along a polyline. */
function pointAt(pts: readonly { x: number; z: number }[], d: number): [number, number] {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (d > len && i < pts.length - 2) { d -= len; continue; }
    const t = Math.min(1, d / (len || 1));
    return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
  }
  const p = pts[pts.length - 1];
  return [p.x, p.z];
}

/**
 * The edges of the open fields (the targeted visual upgrade; deterministic): a strip's side that faces land which is
 * not field gets a hedgerow or, in stony and upland country, a dry-stone wall, in 2.6 m lengths just outside it.
 */
export function fieldEdgesFor(world: WorldModel, st: Strip): ClutterItem[] {
  const out: ClutterItem[] = [];
  const p = st.poly;
  if (p.length < 3) return out;
  // stone walls where the land is stony or high (the settlement's own rule, so a field system keeps one kind)
  const s = world.settlements[st.settlement]?.id === st.settlement ? world.settlements[st.settlement] : world.settlements.find((q) => q.id === st.settlement);
  const stony = s ? world.heightAt(s.x, s.z) > 90 || hash(s.id, 7, 81) < 0.35 : false;
  const kind: PropKind = stony ? 'field_wall' : 'hedgerow';
  let cx = 0, cz = 0;
  for (const q of p) { cx += q.x; cz += q.z; }
  cx /= p.length; cz /= p.length;
  for (let e = 0; e < p.length; e++) {
    const a = p[e], b = p[(e + 1) % p.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 3) continue;
    const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
    // the outward normal (away from the strip's middle)
    let nx = -tz, nz = tx;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    // an outer edge: beyond it lies something other than field (a neighbour strip's edge is shared and stays open)
    const ox = mx + nx * 2.2, oz = mz + nz * 2.2;
    if (world.groundAt(ox, oz) === Ground.Field) continue;
    const n = Math.floor(len / 2.6);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = a.x + (b.x - a.x) * t + nx * 1.0, z = a.z + (b.z - a.z) * t + nz * 1.0;
      if (hedgeOpen(x, z)) continue; // a gap: clumps, never a wall (world/hedges.ts)
      const y = standable(world, x, z);
      if (y === null) continue;
      out.push({ kind, v: Math.floor(hash(st.id, e * 32 + i, 85) * 4), x, y: y - 0.04, z, rot: Math.atan2(-tz, tx) });
    }
  }
  return out;
}

interface Group { kits: readonly InstancedKit[]; meshes: (THREE.InstancedMesh | null)[]; items: ClutterItem[] }

export class VillageClutter {
  readonly root = new THREE.Group();
  private radius = 0;
  private list: readonly BuildingView[] = [];
  private ver = -1;
  private laidVer = -2;
  private lastCx = NaN;
  private lastCz = NaN;
  private frame = 0;
  private laidFrame = -999;
  /** Footprints by 16 m cell: x, z, cos, sin, half width, half depth per building. */
  private fp = new Map<number, number[]>();
  private readonly cache = new Map<number, { key: string; items: ClutterItem[] }>();
  private readonly groups = new Map<string, Group>();
  /** Road life and field edges by 64 m cell (laid lazily, a road or strip at a time, as the camera comes near). */
  private sideBuckets: Map<number, number[]> | null = null;
  private readonly sideDone = new Set<number>();
  private readonly side = new Map<number, ClutterItem[]>();
  private readonly letters = new SignLetters();

  constructor(private readonly world: WorldModel, private readonly assets: AssetLibrary) {
    this.root.name = 'village-clutter';
    this.root.add(this.letters.mesh);
  }

  /** Radius (m) round the camera; 0 turns it off. */
  configure(radius: number): void {
    if (radius === this.radius) return;
    this.radius = radius;
    this.root.visible = radius > 0;
    this.lastCx = NaN;
  }

  setBuildings(list: readonly BuildingView[], version: number): void {
    if (version === this.ver) return;
    this.ver = version;
    this.list = list;
    const fp = new Map<number, number[]>();
    for (const b of list) {
      const def = BUILDINGS[b.kind];
      if (!def) continue;
      const hw = def.w / 2 + 0.15, hd = def.d / 2 + 0.15, r = Math.hypot(hw, hd);
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      for (let cz = Math.floor((b.z - r) / CELL); cz <= Math.floor((b.z + r) / CELL); cz++) {
        for (let cx = Math.floor((b.x - r) / CELL); cx <= Math.floor((b.x + r) / CELL); cx++) {
          const key = cz * 4096 + cx;
          let arr = fp.get(key);
          if (!arr) fp.set(key, (arr = []));
          arr.push(b.x, b.z, c, s, hw, hd);
        }
      }
    }
    this.fp = fp;
  }

  get instances(): number {
    let n = 0;
    for (const g of this.groups.values()) for (const m of g.meshes) n += m?.count ?? 0;
    return n;
  }

  update(camera: THREE.Camera): void {
    if (this.radius <= 0 || !this.assets.propKits) return;
    this.frame++;
    const cp = camera.position;
    const cx = Math.floor(cp.x / CELL), cz = Math.floor(cp.z / CELL);
    const moved = cx !== this.lastCx || cz !== this.lastCz;
    // a new building list alone (a wall going up somewhere) is caught up with at most twice a second
    if (!moved && (this.laidVer === this.ver || this.frame - this.laidFrame < 30)) return;
    this.lastCx = cx; this.lastCz = cz; this.laidVer = this.ver; this.laidFrame = this.frame;
    this.layOut(cp.x, cp.z);
  }

  /** A length of hedge hacked down: it lies low where it stood, and one can walk over it. */
  cutHedge(x: number, z: number): void {
    const it = this.laid.items.find((q) => q.kind === 'hedgerow' && Math.abs(q.x - x) < 0.05 && Math.abs(q.z - z) < 0.05);
    if (!it) return;
    it.cut = true;
    it.y -= 0.62;
    this.lastCx = NaN;
  }

  /** Lay out now whatever the camera's cell (loading screens, tests). */
  settle(camera: THREE.Camera): void {
    this.lastCx = NaN;
    this.update(camera);
  }

  dispose(): void {
    this.letters.dispose();
    for (const g of this.groups.values()) for (const m of g.meshes) if (m) { this.root.remove(m); m.dispose(); }
    this.groups.clear();
    this.cache.clear();
    this.side.clear();
    this.sideDone.clear();
  }

  private blocked = (x: number, z: number): boolean => {
    const arr = this.fp.get(Math.floor(z / CELL) * 4096 + Math.floor(x / CELL));
    if (!arr) return false;
    for (let i = 0; i < arr.length; i += 6) {
      const dx = x - arr[i], dz = z - arr[i + 1];
      if (Math.abs(dx * arr[i + 2] - dz * arr[i + 3]) <= arr[i + 4] && Math.abs(dx * arr[i + 3] + dz * arr[i + 2]) <= arr[i + 5]) return true;
    }
    return false;
  };

  /** What lies about now, for the navigation (docs/INTERIORS.md §Solid things). */
  readonly laid: { version: number; items: ClutterItem[] } = { version: 0, items: [] };

  private layOut(px: number, pz: number): void {
    const R = this.radius + CELL * 0.5;
    for (const g of this.groups.values()) g.items.length = 0;
    const seen = new Set<number>();
    for (const b of this.list) {
      if (!CLUTTER_KINDS[b.kind] || b.construction < 1 || b.damage > 0.4 || b.onFire) continue;
      if (Math.abs(b.x - px) > R || Math.abs(b.z - pz) > R || Math.hypot(b.x - px, b.z - pz) > R) continue;
      seen.add(b.id);
      const key = `${b.kind}|${b.x.toFixed(2)}|${b.z.toFixed(2)}|${b.rot.toFixed(3)}|${this.ver}`;
      let c = this.cache.get(b.id);
      if (!c || c.key !== key) {
        // the footprint map only changes with the buildings, so a house keeps its clutter until they do
        c = { key, items: clutterFor(this.world, b, this.blocked) };
        this.cache.set(b.id, c);
      }
      for (const it of c.items) this.groupFor(it.kind, it.v).items.push(it);
    }
    if (this.cache.size > seen.size * 2 + 64) for (const id of [...this.cache.keys()]) if (!seen.has(id)) this.cache.delete(id);
    this.layOutSide(px, pz, R);
    for (const g of this.groups.values()) this.fill(g);
    this.laid.version++;
    this.laid.items = [...this.groups.values()].flatMap((g) => g.items.filter((q) => !q.cut));
    const arms: ClutterItem[] = [];
    for (let v = 0; v < 4; v++) arms.push(...this.groups.get(`sign_arm|${v}`)?.items ?? []);
    this.letters.set(arms);
  }

  /** Road life and field edges within R of (px, pz). Roads are keyed by id, strips by 1e6 + id. */
  private layOutSide(px: number, pz: number, R: number): void {
    if (!this.sideBuckets) {
      const m = new Map<number, number[]>();
      const add = (key: number, x0: number, z0: number, x1: number, z1: number): void => {
        for (let cz = Math.floor(Math.min(z0, z1) / SIDE_CELL); cz <= Math.floor(Math.max(z0, z1) / SIDE_CELL); cz++) {
          for (let cx = Math.floor(Math.min(x0, x1) / SIDE_CELL); cx <= Math.floor(Math.max(x0, x1) / SIDE_CELL); cx++) {
            const k = cz * 4096 + cx;
            let a = m.get(k);
            if (!a) m.set(k, (a = []));
            if (a[a.length - 1] !== key) a.push(key);
          }
        }
      };
      for (const rd of this.world.roads) for (let i = 0; i < rd.points.length - 1; i++) add(rd.id, rd.points[i].x, rd.points[i].z, rd.points[i + 1].x, rd.points[i + 1].z);
      for (let si = 0; si < this.world.strips.length; si++) {
        const st = this.world.strips[si];
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const q of st.poly) { x0 = Math.min(x0, q.x); z0 = Math.min(z0, q.z); x1 = Math.max(x1, q.x); z1 = Math.max(z1, q.z); }
        add(1e6 + si, x0 - 2, z0 - 2, x1 + 2, z1 + 2);
      }
      this.sideBuckets = m;
    }
    const roadById = new Map<number, Road>();
    const R2 = R * R;
    const c0x = Math.floor((px - R) / SIDE_CELL), c1x = Math.floor((px + R) / SIDE_CELL);
    const c0z = Math.floor((pz - R) / SIDE_CELL), c1z = Math.floor((pz + R) / SIDE_CELL);
    // first lay out every road and strip touching the cells (a thing may stand in a cell next to its road's)
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const keys = this.sideBuckets.get(cz * 4096 + cx);
        if (!keys) continue;
        for (const key of keys) {
          if (!this.sideDone.has(key)) {
            this.sideDone.add(key);
            let items: ClutterItem[];
            if (key >= 1e6) items = fieldEdgesFor(this.world, this.world.strips[key - 1e6]);
            else {
              let rd = roadById.get(key);
              if (!rd) { for (const r of this.world.roads) roadById.set(r.id, r); rd = roadById.get(key); }
              items = rd ? roadsideFor(this.world, rd) : [];
            }
            for (const it of items) {
              const ck = Math.floor(it.z / SIDE_CELL) * 4096 + Math.floor(it.x / SIDE_CELL);
              let a = this.side.get(ck);
              if (!a) this.side.set(ck, (a = []));
              a.push(it);
            }
          }
        }
      }
    }
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const items = this.side.get(cz * 4096 + cx);
        if (!items) continue;
        for (const it of items) {
          const dx = it.x - px, dz = it.z - pz;
          if (dx * dx + dz * dz > R2 || this.blocked(it.x, it.z)) continue;
          this.groupFor(it.kind, it.v).items.push(it);
        }
      }
    }
  }

  private groupFor(kind: PropKind, v: number): Group {
    const key = `${kind}|${v}`;
    let g = this.groups.get(key);
    if (!g) {
      const kits = this.assets.propKits!(kind, v, 0);
      g = { kits, meshes: kits.map(() => null), items: [] };
      this.groups.set(key, g);
    }
    return g;
  }

  private fill(g: Group): void {
    const n = g.items.length;
    g.kits.forEach((kit, k) => {
      let mesh = g.meshes[k];
      if (!n) { if (mesh) mesh.count = 0; return; }
      if (!mesh || mesh.instanceMatrix.count < n) {
        if (mesh) { this.root.remove(mesh); mesh.dispose(); }
        mesh = new THREE.InstancedMesh(kit.geometry, kit.material, Math.ceil(n * 1.5) + 8);
        if (kit.depthMaterial) mesh.customDepthMaterial = kit.depthMaterial;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.name = `clutter:${kit.geometry.uuid.slice(0, 6)}`;
        this.root.add(mesh);
        g.meshes[k] = mesh;
      }
      for (let i = 0; i < n; i++) {
        const it = g.items[i];
        _q.setFromAxisAngle(_up, it.rot);
        _p.set(it.x, it.y, it.z);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);
