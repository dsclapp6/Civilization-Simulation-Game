// Imported weapon and shield models in the hand (the asset pass, Dec 2026). A held item with a model in public/models/weapons
// is drawn with it by everyone who carries one, at every distance, in the crowd's one draw call: the model is turned, sized
// and placed onto the procedural item it replaces (longest side along the shaft, the end with the guard or head where the
// procedural one has it, the blade's side where the procedural edge is), so grips, sheaths and swings line up unchanged.
// Heraldic shields stay procedural (the painted arms are who they fight for); bows stay procedural (the string draws); so do the
// dagger and the scythe (the pack's are a notched fantasy cleaver and a short hook on a twisted stick) and the hero's gilded gear.
import type { HeldItem } from '../../../core/view';
import type { GeometryData } from '../engine/builder';
import { MAT } from '../engine/builder';
import { extractGlbMesh, flagOfMaterial, type GlbMeshData, vertexHex, staticToCrowd } from '../../glbRig';
import { glbAvailable, type LoadedGlbAsset, peekGlb } from '../../glbRegistry';
import { simplifyModel } from '../../glbSimplify';

/** A model's facing, where its shape alone cannot tell: its `modelAxis` (signed) lands on the item's `refAxis` (+). */
interface Facing { refAxis: number; modelAxis: number; sign: 1 | -1 }
// a model faces +Z (glTF's front); a shield's face is +X in the item's (forearm) frame
const SHIELD_FACE: Facing = { refAxis: 0, modelAxis: 2, sign: 1 };
const FACING: Partial<Record<HeldItem, Facing>> = { shield_round: SHIELD_FACE, shield_heater: SHIELD_FACE };

const FILES: Partial<Record<HeldItem, string>> = {
  sword: 'weapons/sword.glb',
  longsword: 'weapons/longsword.glb',
  war_axe: 'weapons/war_axe.glb',
  axe: 'weapons/axe.glb',
  spear: 'weapons/spear.glb',
  shield_round: 'weapons/shield_round.glb',
  shield_heater: 'weapons/shield_heater.glb',
};

/** The model for a held item once it has loaded (null: procedural). Heraldic shields always stay procedural. */
export function itemModel(kind: HeldItem, heraldic: boolean): LoadedGlbAsset | null {
  if (heraldic || !glbAvailable()) return null;
  const f = FILES[kind];
  return f ? peekGlb(f) : null;
}

const meshes = new WeakMap<LoadedGlbAsset, GlbMeshData | null>();
function meshOf(asset: LoadedGlbAsset): GlbMeshData | null {
  let m = meshes.get(asset);
  if (m === undefined) {
    try { m = simplifyModel(asset.path, extractGlbMesh(asset.scene)); } catch (e) { console.warn(`[models] ${asset.path} could not be read`, e); m = null; }
    if (m && m.vertexCount === 0) m = null;
    meshes.set(asset, m);
  }
  return m;
}

interface Shape {
  min: number[]; max: number[];
  /** Per axis: where the wide parts sit along it (−1..1 of the half extent, area weighted), and the skew of the mass. */
  wideAt: number[]; skew: number[];
}

/** The mass layout of a triangle soup (area-weighted triangle centres). */
function shapeOf(pos: ArrayLike<number>, index: ArrayLike<number>): Shape {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { const v = pos[i + a]; if (v < min[a]) min[a] = v; if (v > max[a]) max[a] = v; }
  const c = [0, 1, 2].map((a) => (min[a] + max[a]) / 2), h = [0, 1, 2].map((a) => Math.max(1e-6, (max[a] - min[a]) / 2));
  const cents: number[][] = [], areas: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const A = index[t] * 3, B = index[t + 1] * 3, C = index[t + 2] * 3;
    const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2];
    const vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    if (area <= 0) continue;
    cents.push([0, 1, 2].map((a) => ((pos[A + a] + pos[B + a] + pos[C + a]) / 3 - c[a]) / h[a]));
    areas.push(area);
  }
  const wideAt = [0, 0, 0], skew = [0, 0, 0];
  let tot = 0;
  for (let i = 0; i < cents.length; i++) tot += areas[i];
  for (let a = 0; a < 3; a++) {
    // "wide" = far from the long line through the centre on the other two axes
    let wsum = 0, wpos = 0, m3 = 0;
    for (let i = 0; i < cents.length; i++) {
      const p = cents[i];
      const off = Math.hypot(p[(a + 1) % 3], p[(a + 2) % 3]);
      const w = areas[i] * off * off;
      wsum += w; wpos += w * p[a];
      m3 += areas[i] * p[a] * p[a] * p[a];
    }
    wideAt[a] = wsum > 0 ? wpos / wsum : 0;
    skew[a] = tot > 0 ? m3 / tot : 0;
  }
  return { min, max, wideAt, skew };
}

/**
 * Turn, size and place a model onto a reference shape (the procedural item): axes matched longest to longest, each axis'
 * direction chosen so the wide parts and the lopsided mass fall on the same side, uniform scale by the longest side, centres
 * matched. Returns the mapping and whether it mirrors (never: a mirror is fixed by flipping the least certain axis).
 */
export function fitStatic(src: GlbMeshData, refPos: ArrayLike<number>, refIndex: ArrayLike<number>, facing?: Facing): (x: number, y: number, z: number, out: number[]) => void {
  const G = shapeOf(src.position, src.index), P = shapeOf(refPos, refIndex);
  const ext = (s: Shape): number[] => [0, 1, 2].map((a) => s.max[a] - s.min[a]);
  const ge = ext(G), pe = ext(P);
  // perm[p] = the model axis that lands on reference axis p; a given facing is fixed first, the rest go longest to longest
  const perm = [-1, -1, -1];
  if (facing) perm[facing.refAxis] = facing.modelAxis;
  const rankG = [0, 1, 2].filter((a) => a !== facing?.modelAxis).sort((a, b) => ge[b] - ge[a]);
  const rankP = [0, 1, 2].filter((a) => a !== facing?.refAxis).sort((a, b) => pe[b] - pe[a]);
  for (let r = 0; r < rankP.length; r++) perm[rankP[r]] = rankG[r];
  const longest = [0, 1, 2].reduce((m, a) => (pe[a] > pe[m] ? a : m), 0);
  const sign = [1, 1, 1], certainty = [0, 0, 0];
  for (let p = 0; p < 3; p++) {
    const g = perm[p];
    if (facing && p === facing.refAxis) { sign[p] = facing.sign; certainty[p] = Infinity; continue; }
    // the longest axis by where the wide parts are; the others by the mass's lopsidedness
    const a = p === longest ? G.wideAt[g] : G.skew[g], b = p === longest ? P.wideAt[p] : P.skew[p];
    certainty[p] = Math.min(Math.abs(a), Math.abs(b));
    sign[p] = a * b < 0 ? -1 : 1;
  }
  // a proper turn only: if the axes mirror, flip the one we are least sure of
  const det = (): number => {
    const m = [0, 1, 2].map((p) => [0, 1, 2].map((g) => (perm[p] === g ? sign[p] : 0)));
    return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  };
  if (det() < 0) {
    let least = 0;
    for (let p = 1; p < 3; p++) if (certainty[p] < certainty[least]) least = p;
    sign[least] = -sign[least];
  }
  const k = pe[longest] / Math.max(1e-9, ge[perm[longest]]);
  const gc = [0, 1, 2].map((a) => (G.min[a] + G.max[a]) / 2), pc = [0, 1, 2].map((a) => (P.min[a] + P.max[a]) / 2);
  return (x, y, z, out) => {
    const v = [x - gc[0], y - gc[1], z - gc[2]];
    for (let p = 0; p < 3; p++) out[p] = pc[p] + sign[p] * v[perm[p]] * k;
  };
}

/** Where the shaft of a spear ends inside its imported head, along the shaft (m). */
const SPEAR_NECK = 1.12;

/** Only the steel of a model: the spear's own shaft is thick and wound with thongs that a crowd's triangle budget turns to splinters. */
function steelOf(src: GlbMeshData, flags: readonly number[]): GlbMeshData {
  const keep: number[] = [];
  for (let t = 0; t < src.index.length; t += 3) if (flags[src.mat[src.index[t]]] === MAT.steel) keep.push(src.index[t], src.index[t + 1], src.index[t + 2]);
  return { ...src, index: new Uint32Array(keep) };
}

/** The shaft of the procedural item, up to `end` along +z. */
function shaftOf(p: GeometryData, end: number): GeometryData {
  const position = p.position.slice(), index: number[] = [];
  for (let i = 2; i < position.length; i += 3) position[i] = Math.min(position[i], end);
  for (let t = 0; t < p.index.length; t += 3) {
    if (Math.min(position[p.index[t] * 3 + 2], position[p.index[t + 1] * 3 + 2], position[p.index[t + 2] * 3 + 2]) < end - 1e-4) index.push(p.index[t], p.index[t + 1], p.index[t + 2]);
  }
  return { ...p, position, index: new Uint32Array(index), indexCount: index.length };
}

function join(a: GeometryData, b: GeometryData): GeometryData {
  const cat = <T extends Float32Array | Int8Array | Uint8Array>(x: T, y: T): T => { const o = new (x.constructor as new (n: number) => T)(x.length + y.length); o.set(x); o.set(y, x.length); return o; };
  const index = new Uint32Array(a.index.length + b.index.length);
  index.set(a.index);
  for (let i = 0; i < b.index.length; i++) index[a.index.length + i] = b.index[i] + a.vertexCount;
  return { vertexCount: a.vertexCount + b.vertexCount, indexCount: index.length, position: cat(a.position, b.position), normal: cat(a.normal, b.normal), color: cat(a.color, b.color), skin: cat(a.skin, b.skin), index };
}

const cache = new Map<string, GeometryData>();
/** The model in the item's frame, fitted to the procedural item it replaces (null when it cannot be read). */
export function glbItemGeometry(kind: HeldItem, asset: LoadedGlbAsset, procedural: GeometryData, bone: number): GeometryData | null {
  const key = `${asset.path}:${bone}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const src = meshOf(asset);
  if (!src) return null;
  const place = fitStatic(src, procedural.position, procedural.index, FACING[kind]);
  const flags = src.materials.map((n) => flagOfMaterial(n, MAT.leather));
  let g = staticToCrowd(kind === 'spear' ? steelOf(src, flags) : src, place, bone, (i) => ({ color: vertexHex(src, i), flag: flags[src.mat[i]] }));
  if (kind === 'spear') g = join(shaftOf(procedural, SPEAR_NECK), g);
  cache.set(key, g);
  return g;
}
