// Building generation: request → recipe → construction/damage state → per-channel geometry.
import type * as THREE from 'three';
import { BUILDINGS, type BuildingDef, type BuildingKind } from '../../content/types';
import type { CultureId } from '../../core/domain';
import type { P2 } from '../../core/math';
import { F, Layer, MAT_COUNT, Mat, MeshBuilder, prng, type V3 } from '../core/builder';
import { newOut, type AnimPart, type Ctx, type DoorwayRec, type EmitterSpec, type FlagSpec } from './parts';
import { applyBreach, applyConstruction, applyDamage, CONSTRUCTION_BREAKS, constructionOfStep, constructionStep } from './states';
import { STYLES } from './style';
import { RECIPES } from './recipes';
import { setEaveReach } from './roof';
import { bakeShade } from './shading';
import { growIvy } from './ivy';

export interface NormalizedRequest {
  kind: BuildingKind;
  level: number;
  culture: CultureId;
  seedBucket: number;
  /** Quantised construction (1 = complete). */
  construction: number;
  /** Quantised damage. */
  damage: number;
  owner: number;
  lod: 0 | 1 | 2;
  /** Gatehouse gate (FortView). */
  gate: 'open' | 'shut' | 'broken';
  /** Quantised breach of a wall or palisade (0, 0.25 … 1). */
  breach: number;
  /** Baked door leaves (true) or the dark doorway only, the renderer drawing the hinged leaves itself (false; docs/INTERIORS.md). */
  leaves: boolean;
}

export interface BuiltAnim {
  pivot: V3;
  geo: THREE.BufferGeometry | null;
  kind: AnimPart['kind'];
  speed: number;
  mat: AnimPart['mat'];
  children: BuiltAnim[];
}

export interface BuiltBuilding {
  key: string;
  geos: (THREE.BufferGeometry | null)[];
  /** Ivy on its walls (ivy.ts), drawn apart with the foliage material; null when it has none. */
  ivy: THREE.BufferGeometry | null;
  doubleSided: boolean;
  anims: BuiltAnim[];
  flags: FlagSpec[];
  doors: P2[];
  smoke: V3[];
  emitters: EmitterSpec[];
  fire: V3[];
  /** Doorways of the model (local): where the renderer hangs real leaves (docs/INTERIORS.md). */
  doorways: DoorwayRec[];
  w: number;
  d: number;
  height: number;
  triangles: number;
  /** How much of the LOD0 extra detail the model kept within its budget (Ctx.rich: 0 none … 2 all). */
  rich: number;
}

/** Construction models cached per kind (stage-aligned bins, states.ts CONSTRUCTION_BREAKS). */
export const CONSTRUCTION_STEPS = CONSTRUCTION_BREAKS.length;
export { constructionStep, constructionOfStep };
export const DAMAGE_STEPS = 4;
export const SEED_BUCKETS = 4;

/** Kinds whose models show a breach (FortView.breach) and a gate (FortView.gate). */
export const BREACH_KINDS: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['wall', 'palisade']);
export const GATE_KINDS: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['gatehouse']);

export function normalizeRequest(req: { kind: BuildingKind; level: number; culture: CultureId; seed: number; construction?: number; damage?: number; ownerColor?: number; lod?: 0 | 1 | 2; gate?: 'open' | 'shut' | 'broken'; breach?: number; doorLeaves?: boolean }): NormalizedRequest {
  const def = BUILDINGS[req.kind];
  const level = Math.max(1, Math.min(def.maxLevel, Math.round(req.level || 1)));
  const c = req.construction ?? 1;
  const construction = constructionOfStep(constructionStep(c));
  const d = req.damage ?? 0;
  const damage = Math.round(Math.max(0, Math.min(1, d)) * DAMAGE_STEPS) / DAMAGE_STEPS;
  return {
    kind: req.kind, level, culture: STYLES[req.culture] ? req.culture : 'anglo',
    seedBucket: ((req.seed | 0) % SEED_BUCKETS + SEED_BUCKETS) % SEED_BUCKETS,
    construction, damage, owner: req.ownerColor ?? 0xa8302a, lod: req.lod ?? 0,
    gate: GATE_KINDS.has(req.kind) && (req.gate === 'shut' || req.gate === 'broken') ? req.gate : 'open',
    breach: BREACH_KINDS.has(req.kind) ? Math.round(Math.max(0, Math.min(1, req.breach ?? 0)) * 4) / 4 : 0,
    leaves: req.doorLeaves !== false || (req.lod ?? 0) > 0,
  };
}

export function requestKey(n: NormalizedRequest): string {
  return `${n.kind}|${n.level}|${n.culture}|${n.seedBucket}|${constructionStep(n.construction)}|${n.damage.toFixed(2)}|${n.owner.toString(16)}|${n.lod}|${n.gate}|${n.breach}${n.leaves ? '' : '|nl'}`;
}

/**
 * LOD0 triangle budgets (docs/ART.md §Budgets; tests/assets/assets.test.ts holds them too). The richer detail of the
 * Valheim pass (Ctx.rich: deep reveals, wall bands, rafter tails, plinth caps) is dropped step by step where it
 * would break them, so the heaviest kinds keep the plainer model they had.
 */
export function triBudget(kind: BuildingKind, level: number): number {
  if (kind === 'cathedral') return 12000;
  if (kind === 'abbey_church' || kind === 'cloister') return 6500;
  if (kind === 'keep_stone' || kind === 'gatehouse') return 3800; // (one or two to a castle, and looked up at)
  if (kind === 'cottage' && level <= 2) return level === 1 ? 800 : 900;
  return 3000;
}

/** Run a recipe and produce the raw builder (before states), for tests and tools. */
export function runRecipe(n: NormalizedRequest, dry = false, rich = 0): { b: MeshBuilder; ctx: Ctx; def: BuildingDef } {
  const def = BUILDINGS[n.kind];
  const seed = hashSeed(n.kind, n.culture, n.seedBucket);
  const b = new MeshBuilder(seed);
  b.dry = dry;
  const ctx: Ctx = { b, s: STYLES[n.culture], level: n.level, lod: n.lod, r: prng(seed ^ 0x5bd1e995), seed, owner: n.owner, out: newOut(), gate: n.gate, bucket: n.seedBucket, rich: n.lod === 0 ? rich : 0 };
  const recipe = RECIPES[n.kind];
  recipe(ctx, def);
  return { b, ctx, def };
}

/** Kinds dug or heaped rather than built up: no scaffold while they are made. */
const EARTHWORKS: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['quarry', 'clay_pit', 'mine', 'charcoal_mound', 'motte', 'salt_pan']);

/** Tries in order: [rich detail, eave reach]. The first within budget and on its plot is kept. */
const TRIES_LOD0: readonly (readonly [number, number])[] = [[2, 1], [1, 1], [0, 1], [0, 0]];
const TRIES_FAR: readonly (readonly [number, number])[] = [[0, 1], [0, 0]];

export function generateBuilding(n: NormalizedRequest): BuiltBuilding {
  const def = BUILDINGS[n.kind];
  const cap = n.lod === 0 ? triBudget(n.kind, n.level) : Infinity;
  const tries = n.lod === 0 ? TRIES_LOD0 : TRIES_FAR;
  for (let i = 0; ; i++) {
    const [rich, reach] = tries[i];
    const was = setEaveReach(reach);
    let g: BuiltBuilding;
    try { g = buildOnce(n, rich); } finally { setEaveReach(was); }
    if (i === tries.length - 1 || (g.triangles <= cap && onPlot(g, def))) return g;
    for (const geo of g.geos) geo?.dispose();
    g.ivy?.dispose();
    for (const a of g.anims) disposeAnim(a);
  }
}

/** Within the footprint, less a hair of the 0.15 m the tests allow. */
function onPlot(g: BuiltBuilding, def: BuildingDef): boolean {
  const m = 0.13;
  for (const geo of g.geos) {
    const bb = geo?.boundingBox;
    if (!bb) continue;
    if (bb.min.x < -def.w / 2 - m || bb.max.x > def.w / 2 + m || bb.min.z < -def.d / 2 - m || bb.max.z > def.d / 2 + m) return false;
  }
  return true;
}

function disposeAnim(a: BuiltAnim): void {
  a.geo?.dispose();
  for (const c of a.children) disposeAnim(c);
}

/**
 * Walls and roofs are laid of patches whose corners do not all meet (a band beside a taller one): hairline cracks let the
 * dark through at their joints. Each patch is let out a few millimetres in its own plane, so neighbours overlap.
 */
function closeSeams(b: MeshBuilder): void {
  const P = b.pos, OUT = 0.004;
  for (let t = 0; t < b.triCount; t++) {
    if ((b.tLayer[t] !== Layer.Wall && b.tLayer[t] !== Layer.Roof) || b.tMat[t] !== Mat.Opaque) continue;
    const o = t * 9;
    const cx = (P[o] + P[o + 3] + P[o + 6]) / 3, cy = (P[o + 1] + P[o + 4] + P[o + 7]) / 3, cz = (P[o + 2] + P[o + 5] + P[o + 8]) / 3;
    const l = Math.max(Math.hypot(P[o] - cx, P[o + 1] - cy, P[o + 2] - cz), Math.hypot(P[o + 3] - cx, P[o + 4] - cy, P[o + 5] - cz), Math.hypot(P[o + 6] - cx, P[o + 7] - cy, P[o + 8] - cz));
    if (l < 0.35) continue;
    for (let v = 0; v < 3; v++) {
      const i = o + v * 3, dx = P[i] - cx, dy = P[i + 1] - cy, dz = P[i + 2] - cz, k = OUT / Math.max(0.05, Math.hypot(dx, dy, dz));
      P[i] += dx * k; P[i + 1] += dy * k; P[i + 2] += dz * k;
    }
  }
}

function buildOnce(n: NormalizedRequest, rich: number): BuiltBuilding {
  const { b, ctx, def } = runRecipe(n, false, rich);
  let src = b;
  const seed = ctx.seed;
  // the leaves hang apart (the renderer swings them) or are baked in; the dark of the doorway goes with the first
  const LR = F.Leaf | F.Recess;
  src = src.filter((t) => (src.tFlags[t] & LR) === 0 || (n.leaves ? (src.tFlags[t] & F.Leaf) !== 0 : (src.tFlags[t] & F.Recess) !== 0));
  const info = { w: def.w, d: def.d, earthwork: EARTHWORKS.has(n.kind) };
  // Coarser LODs drop yard clutter (LOD1+) and small details except lit window panes (LOD2).
  if (n.lod >= 1) src = src.filter((t) => src.tLayer[t] !== Layer.Decor && !(n.lod === 2 && src.tLayer[t] === Layer.Detail && src.tMat[t] !== Mat.Window));
  if (n.construction < 0.95) {
    // the moving parts stand still while the building goes up: a post mill's buck is framed on its post and a mill
    // wheel hung with the rest (their own moving parts, the sails, go on at the end)
    for (const p of ctx.out.anims) {
      if (p.kind !== 'yawToWind' && p.kind !== 'spinX' && p.kind !== 'spinZ') continue;
      b.push(); b.translate(p.pivot[0], p.pivot[1], p.pivot[2]); b.append(p.builder); b.pop();
    }
  }
  if (n.construction < 1) src = applyConstruction(src, n.construction, info, seed);
  if (n.damage > 0) src = applyDamage(src, n.damage, info, seed);
  else if (n.construction >= 1) src = src.filter((t) => src.tLayer[t] !== Layer.RoofFrame);
  if (n.breach > 0 && n.construction >= 1) src = applyBreach(src, n.breach, n.kind === 'palisade', info, seed);
  // the shade of the feet and the eaves, baked into the vertex colours (shading.ts; replaces toGeometry's lighter aoHeight term)
  const shadeK = bakeShade(src);
  closeSeams(src);
  const geos: (THREE.BufferGeometry | null)[] = [];
  let triangles = 0;
  for (let m = 0; m < MAT_COUNT; m++) {
    const g = src.toGeometry({ mat: m as 0, surf: true, sway: m === Mat.Cloth, aoHeight: 0, shade: shadeK });
    if (g) triangles += g.getAttribute('position').count / 3;
    geos.push(g);
  }
  const intact = n.construction >= 1 && n.damage < 0.75;
  const anims: BuiltAnim[] = [];
  if (n.construction >= 0.95) {
    const conv = (p: AnimPart): BuiltAnim => {
      let pb = p.builder;
      if (n.damage > 0) pb = applyDamage(pb, Math.min(0.5, n.damage), info, seed + 9);
      const g = pb.toGeometry({ mat: p.mat === 'cloth' ? Mat.Cloth : Mat.Opaque, surf: true, sway: p.mat === 'cloth', aoHeight: 0 });
      if (g) triangles += g.getAttribute('position').count / 3;
      return { pivot: p.pivot, geo: g, kind: intact ? p.kind : 'swing', speed: intact ? p.speed : 0, mat: p.mat, children: (p.children ?? []).map(conv) };
    };
    for (const p of ctx.out.anims) anims.push(conv(p));
  }
  let height = 0;
  for (const g of geos) if (g?.boundingBox) height = Math.max(height, g.boundingBox.max.y);
  const animTop = (a: BuiltAnim, base: number): void => {
    const r = a.geo?.boundingSphere ? a.geo.boundingSphere.radius + a.geo.boundingSphere.center.length() : 1;
    height = Math.max(height, base + r);
    for (const c of a.children) animTop(c, c.pivot[1]);
  };
  for (const a of anims) animTop(a, a.pivot[1]);
  return {
    key: requestKey(n),
    geos,
    ivy: n.lod === 0 && n.construction >= 1 && n.damage < 0.5 ? growIvy(src, n.kind, seed) : null,
    doubleSided: n.construction < 1 || n.damage > 0,
    anims,
    flags: intact ? ctx.out.flags : [],
    doors: ctx.out.doors,
    smoke: n.construction >= 1 && n.damage < 0.5 ? ctx.out.smoke : [],
    emitters: n.construction >= 1 && n.damage < 0.5 ? ctx.out.emitters : [],
    fire: firePoints(src, def, ctx.out.fire),
    doorways: n.construction >= 1 ? (ctx.out.doorways ?? []) : [],
    w: def.w,
    d: def.d,
    height,
    triangles,
    rich: ctx.rich ?? 0,
  };
}

function firePoints(src: MeshBuilder, def: BuildingDef, extra: V3[]): V3[] {
  if (extra.length) return extra;
  const bb = src.bounds((t) => src.tLayer[t] === Layer.Roof || src.tLayer[t] === Layer.Wall);
  if (bb.isEmpty()) return [[0, 1, 0]];
  const pts: V3[] = [];
  const n = Math.max(2, Math.min(8, Math.round((def.w * def.d) / 30)));
  const r = prng(def.w * 131 + def.d);
  for (let i = 0; i < n; i++) {
    pts.push([bb.min.x + (bb.max.x - bb.min.x) * (0.15 + r() * 0.7), bb.min.y + (bb.max.y - bb.min.y) * (0.55 + r() * 0.4), bb.min.z + (bb.max.z - bb.min.z) * (0.15 + r() * 0.7)]);
  }
  return pts;
}

function hashSeed(kind: string, culture: string, bucket: number): number {
  let h = 2166136261;
  const s = `${kind}:${culture}:${bucket}`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 1000003;
}

export { F };
