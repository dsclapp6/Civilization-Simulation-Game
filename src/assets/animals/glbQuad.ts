// Imported animal models on the quadruped rig (the asset pass, Dec 2026). A species with a model in public/models/animals
// is drawn with that model's mesh at every distance: the mesh is fitted onto this animal's own skeleton (its barrel box,
// leg columns, neck, head and tail), bound to the rig's bones and coloured by its coat, then handed to the shared crowd. The
// procedural gaits, grazing, lying, fighting, the halter, saddle and reins all stay exactly as they were.
//
// Joint names are as three's GLTFLoader gives them (dots dropped: "FrontUpperLeg.L" is "FrontUpperLegL"). Two schemes: Quaternius' "AnimalArmature" (horse, bull, cow, deer, stag, wolf, fox: Back / Torso / Torso2 /
// Torso3 / Neck1-3 / Head / FrontUpperLeg / FrontLowerLeg / IKFrontLeg / FF / BackUpperLeg / … / Tail1-8) and its older farm
// rig (sheep, pig: Hips / Torso / Shoulders / Neck / Head / FrontUpLeg / FrontLowLeg / FrontFoot / BackUpLeg / …).
import type { GeometryData } from '../characters/engine/builder';
import { MAT } from '../characters/engine/builder';
import {
  boundsWhere, type BoneXf, type Column, extractGlbMesh, flagOfMaterial, type GlbMeshData, jointAt, linToSrgbByte, type RigPlan,
  srgbByteToLin, type V3, warpToRig,
} from '../glbRig';
import { type LoadedGlbAsset, peekGlb } from '../glbRegistry';
import type { QuadKind } from './kinds';
import { Q_BONES, QB, type QuadDims } from './quadruped';
import { simplifyModel } from '../glbSimplify';

function bright(c: number): number { return (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.55 + (c & 255) * 0.15) / 255; }

/** The model file for an animal (under public/models), or null for a species drawn procedurally. */
export function animalModelFile(kind: QuadKind, coat: number, male: boolean, young: boolean): string | null {
  switch (kind) {
    case 'horse': return bright(coat) > 0.6 ? 'animals/horse_white.glb' : 'animals/horse.glb';
    case 'ox': return 'animals/ox.glb';
    case 'cow': return 'animals/cow.glb';
    case 'deer': return male && !young ? 'animals/stag.glb' : 'animals/deer.glb';
    case 'wolf': return 'animals/wolf.glb';
    case 'fox': return 'animals/fox.glb';
    case 'sheep': return 'animals/sheep.glb';
    case 'pig': return 'animals/pig.glb';
    default: return null;
  }
}

/** The model for this animal if it has loaded (starts loading it otherwise). */
export function animalModel(kind: QuadKind, coat: number, male: boolean, young: boolean): LoadedGlbAsset | null {
  const f = animalModelFile(kind, coat, male, young);
  return f ? peekGlb(f) : null;
}

const meshes = new WeakMap<LoadedGlbAsset, GlbMeshData | null>();
function meshOf(asset: LoadedGlbAsset): GlbMeshData | null {
  let m = meshes.get(asset);
  if (m === undefined) {
    try { m = simplifyModel(asset.path, extractGlbMesh(asset.scene)); } catch (e) { console.warn(`[models] ${asset.path} could not be read`, e); m = null; }
    if (m && (m.joints.length === 0 || m.vertexCount === 0)) m = null;
    meshes.set(asset, m);
  }
  return m;
}

type Scheme = 'armature' | 'farm';

interface Names {
  core: ReadonlySet<string>;
  /** Joints of the barrel that stay with the hind body / the chest. */
  hind: ReadonlySet<string>;
  front: ReadonlySet<string>;
  neck: readonly string[];
  head: string;
  ears: (j: string) => 'L' | 'R' | null;
  tail: readonly string[];
  legTop: (front: boolean, side: 'L' | 'R') => string;
  legFoot: (front: boolean, side: 'L' | 'R') => string;
  legJoints: (front: boolean, side: 'L' | 'R') => readonly string[];
}

const ARMATURE: Names = {
  core: new Set(['Back', 'Torso', 'Torso2', 'Torso3']),
  hind: new Set(['Body', 'Back', 'Torso', 'BackShoulderL', 'BackShoulderR', 'BackLegL', 'BackLegR']),
  front: new Set(['Torso3', 'FrontShoulderL', 'FrontShoulderR']),
  neck: ['Neck1', 'Neck2', 'Neck3'],
  head: 'Head',
  ears: (j) => (/^Ear\dL$/.test(j) ? 'L' : /^Ear\dR$/.test(j) ? 'R' : null),
  tail: ['Tail1', 'Tail2', 'Tail3', 'Tail4', 'Tail5', 'Tail6', 'Tail7', 'Tail8'],
  legTop: (f, s) => (f ? `FrontUpperLeg${s}` : `BackUpperLeg${s}`),
  legFoot: (f, s) => (f ? `FF${s}` : `FFB${s}`),
  legJoints: (f, s) => (f ? [`FrontUpperLeg${s}`, `FrontLowerLeg${s}`, `IKFrontLeg${s}`, `FF${s}`] : [`BackUpperLeg${s}`, `BackLowerLeg${s}`, `IKBackLeg${s}`, `FFB${s}`]),
};

const FARM: Names = {
  core: new Set(['Hips', 'Torso', 'Shoulders', 'Back']),
  hind: new Set(['root', 'Body', 'Hips', 'Back', 'Torso', 'BackLegL', 'BackLegR']),
  front: new Set(['Shoulders', 'FrontLegL', 'FrontLegR']),
  neck: ['Neck'],
  head: 'Head',
  ears: () => null,
  tail: [],
  legTop: (f, s) => (f ? `FrontUpLeg${s}` : `BackUpLeg${s}`),
  legFoot: (f, s) => (f ? `FrontFoot${s}` : `BackFoot${s}`),
  legJoints: (f, s) => (f ? [`FrontUpLeg${s}`, `FrontLowLeg${s}`, `FrontFoot${s}`] : [`BackUpLeg${s}`, `BackLowLeg${s}`, `BackFoot${s}`]),
};

function schemeOf(src: GlbMeshData): Scheme | null {
  if (src.joints.includes('Torso2') && src.joints.includes('FrontUpperLegL')) return 'armature';
  if (src.joints.includes('Shoulders') && src.joints.includes('FrontUpLegL')) return 'farm';
  return null;
}

const b3 = (q: QuadDims, bone: number): [number, number, number] => [q.bind[bone * 3], q.bind[bone * 3 + 1], q.bind[bone * 3 + 2]];
const lerp3 = (a: V3, b: V3, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** How the model's bones land on this animal's rig (exported for tests). */
export function quadPlan(src: GlbMeshData, q: QuadDims): RigPlan | null {
  const scheme = schemeOf(src);
  if (!scheme) return null;
  const N = scheme === 'armature' ? ARMATURE : FARM;
  const box = boundsWhere(src, (j) => N.core.has(j));
  const head = jointAt(src, N.head);
  if (!box || !head) return null;
  const s = q.s, k = q.scale;
  const bh = s.barrelH * k * (q.young ? 0.88 : 1), bw = s.barrelW * k * (q.young ? 0.9 : 1), len = q.len;
  // the barrel: the model's core box onto this animal's (rump to breast, belly to back, flank to flank)
  const tz0 = -len * 0.575, tz1 = len * 0.565, ty0 = q.bodyY - bh * 0.52, ty1 = q.bodyY + bh * 0.5;
  const kz = (tz1 - tz0) / Math.max(1e-6, box.max[2] - box.min[2]);
  const ky = (ty1 - ty0) / Math.max(1e-6, box.max[1] - box.min[1]);
  const kx = bw / Math.max(1e-6, box.max[0] - box.min[0]);
  const torso: BoneXf = {
    srcA: [(box.min[0] + box.max[0]) / 2, box.min[1], box.min[2]], dstA: [0, ty0, tz0], cross: 1, sx: kx, sy: ky, sz: kz,
  };
  const kAvg = (kx + ky + kz) / 3;
  const kLimb = (kx + ky) / 2;
  const xf: (BoneXf | undefined)[] = new Array(Q_BONES).fill(undefined);
  xf[QB.body] = torso;
  xf[QB.chest] = torso;
  // neck: the model's neck line (base → middle → head joint) onto neck1 → neck2 → head
  const nj = N.neck.map((n) => jointAt(src, n)).filter((p): p is [number, number, number] => !!p);
  const n0 = nj[0] ?? head;
  const nm = nj.length >= 3 ? lerp3(nj[1], nj[2], 0.5) : lerp3(n0, head, 0.5);
  xf[QB.neck1] = { srcA: n0, srcB: nm, dstA: b3(q, QB.neck1), dstB: b3(q, QB.neck2), cross: kLimb };
  xf[QB.neck2] = { srcA: nm, srcB: head, dstA: b3(q, QB.neck2), dstB: b3(q, QB.head), cross: kLimb };
  xf[QB.head] = { srcA: head, dstA: b3(q, QB.head), cross: kAvg };
  // tail: the first half of the model's chain onto tail1 → tail2, the rest onto tail2 → its tip
  const tj = N.tail.map((n) => jointAt(src, n)).filter((p): p is [number, number, number] => !!p);
  if (tj.length >= 3) {
    const mid = tj[Math.floor(tj.length / 2)], end = tj[tj.length - 1];
    const t1 = b3(q, QB.tail1), t2 = b3(q, QB.tail2);
    const tip: V3 = [t2[0] * 2 - t1[0], t2[1] * 2 - t1[1], t2[2] * 2 - t1[2]];
    xf[QB.tail1] = { srcA: tj[0], srcB: mid, dstA: t1, dstB: t2, cross: kLimb };
    xf[QB.tail2] = { srcA: mid, srcB: end, dstA: t2, dstB: tip, cross: kLimb };
  }
  // legs: each whole leg as one column, shared out at this animal's knee / fetlock (hock / fetlock) heights
  const columns = new Map<string, Column>();
  for (const front of [true, false]) {
    for (const side of ['L', 'R'] as const) {
      const top = jointAt(src, N.legTop(front, side));
      const foot = jointAt(src, N.legFoot(front, side)) ?? top;
      if (!top || !foot) continue;
      const bones = front ? (side === 'L' ? [QB.fl1, QB.fl2, QB.fl3] : [QB.fr1, QB.fr2, QB.fr3]) : (side === 'L' ? [QB.hl1, QB.hl2, QB.hl3] : [QB.hr1, QB.hr2, QB.hr3]);
      const dTop = b3(q, bones[0]), dLow = b3(q, bones[2]);
      const col: Column = {
        bones,
        cuts: [q.bind[bones[1] * 3 + 1], q.bind[bones[2] * 3 + 1]],
        blend: Math.max(0.015, (dTop[1] - dLow[1]) * 0.06),
        xf: { srcA: top, srcB: [foot[0], src.min[1], foot[2]], dstA: dTop, dstB: [dLow[0], 0, dLow[2]], cross: kLimb },
      };
      for (const j of N.legJoints(front, side)) columns.set(j, col);
    }
  }
  const tailIdx = new Map(N.tail.map((n, i) => [n, i] as const));
  const half = Math.floor(tj.length / 2);
  return {
    xf,
    fallback: QB.body,
    placeWith: (b) => (b === QB.earL || b === QB.earR || b === QB.jaw ? QB.head : b),
    boneOf: (j) => {
      const col = columns.get(j);
      if (col) return col;
      if (j === N.head) return QB.head;
      const ear = N.ears(j);
      if (ear) return ear === 'L' ? QB.earL : QB.earR;
      const ni = N.neck.indexOf(j);
      if (ni >= 0) return N.neck.length >= 3 ? (ni === 0 ? QB.neck1 : ni === 1 ? [QB.neck1, QB.neck2] : QB.neck2) : [QB.neck1, QB.neck2];
      const ti = tailIdx.get(j);
      if (ti !== undefined) return xf[QB.tail1] ? (ti < half ? QB.tail1 : ti === half ? [QB.tail1, QB.tail2] : QB.tail2) : QB.body;
      if (N.front.has(j)) return QB.chest;
      if (N.hind.has(j)) return QB.body;
      return undefined;
    },
  };
}

/** The material that covers most of the model (its coat), by vertex count, among the ones that are not eyes, hooves or horns. */
function coatMaterial(src: GlbMeshData): number {
  const count = new Array<number>(src.materials.length).fill(0);
  for (let i = 0; i < src.vertexCount; i++) count[src.mat[i]]++;
  let best = 0;
  for (let m = 0; m < count.length; m++) {
    const f = flagOfMaterial(src.materials[m], MAT.fur);
    if ((f === MAT.fur || f === MAT.cloth) && count[m] > count[best]) best = m;
  }
  return best;
}

/**
 * The model's mesh fitted to this animal and bound to the quadruped rig, coloured by its coat (null when the model is not
 * loaded or cannot be read). The caller finishes it with buildQuadrupedFrom (tack, ring, contact shading).
 */
export function glbQuadBody(asset: LoadedGlbAsset, q: QuadDims): GeometryData | null {
  const src = meshOf(asset);
  if (!src) return null;
  const plan = quadPlan(src, q);
  if (!plan) return null;
  // coat: this animal's coat colour, with the model's own light and dark patches kept as brightness steps around it
  const main = coatMaterial(src);
  const lum = (r: number, g: number, b: number): number => r * 0.2126 + g * 0.7152 + b * 0.0722;
  let ml = 0, mn = 0;
  for (let i = 0; i < src.vertexCount; i++) if (src.mat[i] === main) { ml += lum(src.color[i * 3], src.color[i * 3 + 1], src.color[i * 3 + 2]); mn++; }
  ml = Math.max(1e-4, mn > 0 ? ml / mn : 1);
  const want = [srgbByteToLin((q.coat >> 16) & 255), srgbByteToLin((q.coat >> 8) & 255), srgbByteToLin(q.coat & 255)];
  const coatFamily = src.materials.map((name, m) => m === main || /main|coat|fur|wool|body/i.test(name));
  const flags = src.materials.map((name) => flagOfMaterial(name, MAT.fur));
  const g = warpToRig(src, plan, (i) => {
    const m = src.mat[i];
    let r = src.color[i * 3], g = src.color[i * 3 + 1], b = src.color[i * 3 + 2];
    if (coatFamily[m]) {
      const k = Math.max(0.35, Math.min(2.6, lum(r, g, b) / ml));
      r = want[0] * k; g = want[1] * k; b = want[2] * k;
    }
    return { color: (linToSrgbByte(r) << 16) | (linToSrgbByte(g) << 8) | linToSrgbByte(b), flag: flags[m] };
  });
  if (q.s.horns === 'ox' && !q.young) longHorns(src, g);
  return g;
}

/** Draught oxen carry the long horns of the old breeds: each horn of the model drawn out sideways and swept up along its own middle line. */
function longHorns(src: GlbMeshData, g: GeometryData): void {
  const horn = src.materials.findIndex((m) => /horn/i.test(m));
  if (horn < 0) return;
  const p = g.position;
  for (const side of [-1, 1]) {
    const own: number[] = [];
    for (let i = 0; i < src.vertexCount; i++) if (src.mat[i] === horn && p[i * 3] * side > 0) own.push(i);
    if (own.length < 12) continue;
    // the root: the middle of the tenth of it nearest the skull
    own.sort((a, b) => Math.abs(p[a * 3]) - Math.abs(p[b * 3]));
    const root = [0, 0, 0], n = Math.max(4, Math.floor(own.length / 10));
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) root[c] += p[own[k] * 3 + c] / n;
    const t = own.map((i) => Math.hypot(p[i * 3] - root[0], p[i * 3 + 1] - root[1], p[i * 3 + 2] - root[2])), L = Math.max(...t);
    if (L < 1e-3) continue;
    const old = own.map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
    own.forEach((i, k) => {
      let w = 0; const mid = [0, 0, 0];
      for (let j = 0; j < own.length; j++) {
        const e = (t[j] - t[k]) / (L * 0.12), v = Math.exp(-e * e);
        w += v; for (let c = 0; c < 3; c++) mid[c] += old[j][c] * v;
      }
      for (let c = 0; c < 3; c++) mid[c] /= w;
      const f = t[k] / L, thick = 1.1 - 0.25 * f;
      const to = [root[0] + (mid[0] - root[0]) * 1.9 + side * L * 0.55 * f, root[1] + (mid[1] - root[1]) * 1.25 + L * 0.3 * f * f, root[2] + (mid[2] - root[2]) * 1.1];
      for (let c = 0; c < 3; c++) p[i * 3 + c] = to[c] + (old[k][c] - mid[c]) * thick;
    });
  }
}
