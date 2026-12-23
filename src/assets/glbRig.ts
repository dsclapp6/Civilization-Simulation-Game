// Imported models on the game's own rigs (the asset pass, Dec 2026). A loaded GLB is read once in its rest pose (positions,
// colours, joint weights, joint positions), then:
//  - skinned models (animals, outfits) are warped onto a procedural skeleton's bind pose, bone by bone, and re-bound to its
//    bones, so the skinned crowd draws them in its one draw call with every procedural animation, at every distance;
//  - static models (weapons, props) become coloured triangle lists placed in an item's or a prop's own frame.
// Nothing here touches the DOM or WebGL: it reads three.js objects in memory (tests build them by hand).
import * as THREE from 'three';
import { type GeometryData, MAT } from './characters/engine/builder';

export type V3 = readonly [number, number, number];

/** A model read in its rest pose. Positions and joints are in the model's world space (its own units). */
export interface GlbMeshData {
  vertexCount: number;
  position: Float32Array;
  normal: Float32Array;
  /** Linear RGB: the material colour times any vertex colour. */
  color: Float32Array;
  index: Uint32Array;
  /** Four influences per vertex: joint ids (into `joints`) and weights. All zero for static models. */
  skinJoint: Uint16Array;
  skinWeight: Float32Array;
  /** Mesh part (node name) and material of each vertex. */
  part: Uint16Array;
  mat: Uint16Array;
  parts: string[];
  materials: string[];
  joints: string[];
  /** Rest-pose world position of each joint (xyz). */
  jointPos: Float32Array;
  min: [number, number, number];
  max: [number, number, number];
}

export interface ExtractOptions {
  /** Morph target weights by name (an outfit's "Size" shape key). */
  morph?: Readonly<Record<string, number>>;
  /** Leave out the meshes whose node name this returns true for. */
  skip?: (part: string) => boolean;
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _c = new THREE.Color();

function partName(o: THREE.Object3D): string {
  // GLTFLoader names a multi-primitive mesh's group after the node and its children "<node>_1", "<node>_2"…
  const own = o.name.replace(/_\d+$/, '');
  if (o.parent && o.parent.type === 'Group' && o.parent.name && own === o.parent.name) return o.parent.name;
  return own || o.parent?.name || 'mesh';
}

/** Read every mesh under `root` in its rest pose (the pose it was loaded in). */
export function extractGlbMesh(root: THREE.Object3D, opts: ExtractOptions = {}): GlbMeshData {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry?.attributes.position && !(opts.skip && opts.skip(partName(m)))) meshes.push(m);
  });
  let nv = 0, ni = 0;
  for (const m of meshes) {
    const g = m.geometry;
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const out: GlbMeshData = {
    vertexCount: nv, position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), color: new Float32Array(nv * 3),
    index: new Uint32Array(ni), skinJoint: new Uint16Array(nv * 4), skinWeight: new Float32Array(nv * 4),
    part: new Uint16Array(nv), mat: new Uint16Array(nv), parts: [], materials: [], joints: [], jointPos: new Float32Array(0),
    min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity],
  };
  const jointIds = new Map<string, number>();
  const jointPos: number[] = [];
  const partIds = new Map<string, number>(), matIds = new Map<string, number>();
  const idOf = (map: Map<string, number>, list: string[], name: string): number => {
    let id = map.get(name);
    if (id === undefined) { id = list.length; list.push(name); map.set(name, id); }
    return id;
  };
  let vo = 0, io = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nrm = g.attributes.normal as THREE.BufferAttribute | undefined;
    const col = g.attributes.color as THREE.BufferAttribute | undefined;
    const material = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined;
    const base = material?.color ?? _c.setRGB(1, 1, 1);
    const br = base.r, bg = base.g, bb = base.b;
    const pid = idOf(partIds, out.parts, partName(m));
    const mid = idOf(matIds, out.materials, material?.name || `mat${matIds.size}`);
    if (opts.morph && m.morphTargetDictionary && m.morphTargetInfluences) {
      for (const [name, w] of Object.entries(opts.morph)) {
        const i = m.morphTargetDictionary[name];
        if (i !== undefined) m.morphTargetInfluences[i] = w;
      }
    }
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const local: number[] = [];
    const jointOf = (bone: THREE.Object3D): number => {
      const known = jointIds.get(bone.name);
      if (known !== undefined) return known;
      const id = idOf(jointIds, out.joints, bone.name);
      bone.getWorldPosition(_v);
      jointPos[id * 3] = _v.x; jointPos[id * 3 + 1] = _v.y; jointPos[id * 3 + 2] = _v.z;
      return id;
    };
    if (sk) for (const bone of sk.skeleton.bones) local.push(jointOf(bone));
    // a rigid piece hung on a bone (a stag's antlers on its head) follows that bone wholly
    let hungOn = -1;
    if (!sk) {
      for (let p = m.parent; p; p = p.parent) if ((p as THREE.Bone).isBone) { hungOn = jointOf(p); break; }
    }
    const si = g.attributes.skinIndex as THREE.BufferAttribute | undefined;
    const sw = g.attributes.skinWeight as THREE.BufferAttribute | undefined;
    _nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      m.getVertexPosition(i, _v);
      _v.applyMatrix4(m.matrixWorld);
      const o = (vo + i) * 3;
      out.position[o] = _v.x; out.position[o + 1] = _v.y; out.position[o + 2] = _v.z;
      if (_v.x < out.min[0]) out.min[0] = _v.x; if (_v.y < out.min[1]) out.min[1] = _v.y; if (_v.z < out.min[2]) out.min[2] = _v.z;
      if (_v.x > out.max[0]) out.max[0] = _v.x; if (_v.y > out.max[1]) out.max[1] = _v.y; if (_v.z > out.max[2]) out.max[2] = _v.z;
      if (nrm) { _n.fromBufferAttribute(nrm, i).applyMatrix3(_nm).normalize(); out.normal[o] = _n.x; out.normal[o + 1] = _n.y; out.normal[o + 2] = _n.z; }
      else out.normal[o + 1] = 1;
      let r = br, gg = bg, b = bb;
      if (col) { r *= col.getX(i); gg *= col.getY(i); b *= col.getZ(i); }
      out.color[o] = r; out.color[o + 1] = gg; out.color[o + 2] = b;
      out.part[vo + i] = pid; out.mat[vo + i] = mid;
      if (hungOn >= 0) { out.skinJoint[(vo + i) * 4] = hungOn; out.skinWeight[(vo + i) * 4] = 1; }
      else if (sk && si && sw) {
        let sum = 0;
        for (let k = 0; k < 4; k++) sum += sw.getComponent(i, k);
        for (let k = 0; k < 4; k++) {
          const w = sum > 0 ? sw.getComponent(i, k) / sum : 0;
          out.skinJoint[(vo + i) * 4 + k] = w > 0 ? local[si.getComponent(i, k)] ?? 0 : 0;
          out.skinWeight[(vo + i) * 4 + k] = w;
        }
      }
    }
    if (g.index) {
      // three's winding is CCW; a mirrored world matrix flips it
      const flip = m.matrixWorld.determinant() < 0;
      for (let i = 0; i < g.index.count; i += 3) {
        const a = g.index.getX(i), b = g.index.getX(i + 1), c = g.index.getX(i + 2);
        out.index[io + i] = vo + a; out.index[io + i + 1] = vo + (flip ? c : b); out.index[io + i + 2] = vo + (flip ? b : c);
      }
      io += g.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) out.index[io + i] = vo + i;
      io += pos.count;
    }
    vo += pos.count;
  }
  out.jointPos = new Float32Array(jointPos);
  return out;
}

/** World position of a joint by name (null when the model has no such joint). */
export function jointAt(src: GlbMeshData, name: string): [number, number, number] | null {
  const i = src.joints.indexOf(name);
  return i < 0 ? null : [src.jointPos[i * 3], src.jointPos[i * 3 + 1], src.jointPos[i * 3 + 2]];
}

/** Extent of the vertices that a predicate on their dominant joint keeps (null when none do). */
export function boundsWhere(src: GlbMeshData, keep: (joint: string) => boolean): { min: number[]; max: number[] } | null {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const ok = src.joints.map((j) => keep(j));
  let any = false;
  for (let i = 0; i < src.vertexCount; i++) {
    let best = 0, bw = -1;
    for (let k = 0; k < 4; k++) { const w = src.skinWeight[i * 4 + k]; if (w > bw) { bw = w; best = src.skinJoint[i * 4 + k]; } }
    if (!ok[best]) continue;
    any = true;
    for (let a = 0; a < 3; a++) { const p = src.position[i * 3 + a]; if (p < min[a]) min[a] = p; if (p > max[a]) max[a] = p; }
  }
  return any ? { min, max } : null;
}

// ------------------------------------------------------------------------------------------------------------------ warp

/**
 * Where one target bone's vertices go: the source point `srcA` lands on the bone's bind point `dstA`. With segment ends,
 * the source segment is turned onto the target's (the shortest turn) and stretched along it; across it everything scales by
 * `cross`. Without ends the move is a plain scale by `cross` about the two points (no turn).
 */
export interface BoneXf {
  srcA: V3;
  dstA: V3;
  srcB?: V3;
  dstB?: V3;
  cross: number;
  /** Extra scales of the source offsets along x, y, z before the move (a torso fitted box to box; a broad chest). */
  sx?: number;
  sy?: number;
  sz?: number;
}

interface Prepared {
  a: V3; d: V3;
  /** Source axis (unit), 0 for a plain scale. */
  ux: number; uy: number; uz: number;
  along: number;
  cross: number;
  sx: number; sy: number; sz: number;
  /** Rotation (row-major 3×3). */
  m: Float64Array;
  seg: boolean;
  len: number;
}

function prepare(x: BoneXf): Prepared {
  const m = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const p: Prepared = { a: x.srcA, d: x.dstA, ux: 0, uy: 0, uz: 0, along: x.cross, cross: x.cross, sx: x.sx ?? 1, sy: x.sy ?? 1, sz: x.sz ?? 1, m, seg: false, len: 0 };
  if (!x.srcB || !x.dstB) return p;
  const sx = x.srcB[0] - x.srcA[0], sy = x.srcB[1] - x.srcA[1], sz = x.srcB[2] - x.srcA[2];
  const tx = x.dstB[0] - x.dstA[0], ty = x.dstB[1] - x.dstA[1], tz = x.dstB[2] - x.dstA[2];
  const ls = Math.hypot(sx, sy, sz), lt = Math.hypot(tx, ty, tz);
  if (ls < 1e-6 || lt < 1e-6) return p;
  p.seg = true; p.len = ls;
  p.ux = sx / ls; p.uy = sy / ls; p.uz = sz / ls;
  p.along = lt / ls;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(p.ux, p.uy, p.uz), new THREE.Vector3(tx / lt, ty / lt, tz / lt));
  const e = new THREE.Matrix4().makeRotationFromQuaternion(q).elements; // column-major
  m[0] = e[0]; m[1] = e[4]; m[2] = e[8]; m[3] = e[1]; m[4] = e[5]; m[5] = e[9]; m[6] = e[2]; m[7] = e[6]; m[8] = e[10];
  return p;
}

function apply(p: Prepared, x: number, y: number, z: number, out: number[], o: number): void {
  let dx = (x - p.a[0]) * p.sx, dy = (y - p.a[1]) * p.sy, dz = (z - p.a[2]) * p.sz;
  if (p.seg) {
    const t = dx * p.ux + dy * p.uy + dz * p.uz;
    const k = t * (p.along - p.cross);
    dx = dx * p.cross + p.ux * k; dy = dy * p.cross + p.uy * k; dz = dz * p.cross + p.uz * k;
    const m = p.m;
    out[o] = p.d[0] + m[0] * dx + m[1] * dy + m[2] * dz;
    out[o + 1] = p.d[1] + m[3] * dx + m[4] * dy + m[5] * dz;
    out[o + 2] = p.d[2] + m[6] * dx + m[7] * dy + m[8] * dz;
  } else {
    out[o] = p.d[0] + dx * p.cross; out[o + 1] = p.d[1] + dy * p.cross; out[o + 2] = p.d[2] + dz * p.cross;
  }
}

/** Distance from a point to a prepared bone's source segment (or its origin). */
function segDist(p: Prepared, x: number, y: number, z: number): number {
  const dx = x - p.a[0], dy = y - p.a[1], dz = z - p.a[2];
  if (!p.seg) return Math.hypot(dx, dy, dz);
  const t = Math.max(0, Math.min(p.len, dx * p.ux + dy * p.uy + dz * p.uz));
  return Math.hypot(dx - p.ux * t, dy - p.uy * t, dz - p.uz * t);
}

/**
 * A limb or a trunk mapped as one piece: the whole source column (`xf`'s segment) lands on the target column, and the
 * vertices are shared out between the column's bones by where they land: above `cuts[0]` (a target y) the first bone,
 * between the cuts the next… with a soft band of `blend` (m) at each cut. Keeps the model's own shape (no segment is
 * stretched more than another) while the bends fall where the rig's joints are.
 */
export interface Column {
  bones: readonly number[];
  /** Target heights of the joints between consecutive bones, top to bottom. */
  cuts: readonly number[];
  xf: BoneXf;
  blend: number;
}

export interface RigPlan {
  /** Placement of each target bone that receives vertices (indexed by bone id). */
  xf: readonly (BoneXf | undefined)[];
  /**
   * The target of a source joint: a bone; a list (the nearest of those bones' source segments: a long joint split in two);
   * or a column (several bones placed as one piece).
   */
  boneOf: (joint: string) => number | readonly number[] | Column | undefined;
  /** The bone whose placement moves the vertices bound to this bone (ears placed with the head). Default: itself. */
  placeWith?: (bone: number) => number;
  /** Bone for a vertex none of whose joints map. */
  fallback: number;
}

export interface VertexLook {
  /** sRGB 0xRRGGBB. */
  color: number;
  /** Crowd material flag (MAT). */
  flag: number;
}

/** sRGB byte of a linear channel. */
export function linToSrgbByte(c: number): number {
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}
/** Linear channel of an sRGB 0..255 byte. */
export function srgbByteToLin(b: number): number {
  const c = b / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
/** sRGB hex of a vertex's linear colour. */
export function vertexHex(src: GlbMeshData, i: number): number {
  return (linToSrgbByte(src.color[i * 3]) << 16) | (linToSrgbByte(src.color[i * 3 + 1]) << 8) | linToSrgbByte(src.color[i * 3 + 2]);
}

function isColumn(t: unknown): t is Column { return typeof t === 'object' && t !== null && 'cuts' in (t as object); }

/**
 * Warp a skinned model onto a rig's bind pose and bind it to the rig's bones (two per vertex, the crowd's format).
 * `look` gives each vertex its colour and material flag (default: its own colour, cloth).
 */
export function warpToRig(src: GlbMeshData, plan: RigPlan, look?: (i: number) => VertexLook): GeometryData {
  const nb = plan.xf.length;
  const prep: (Prepared | null)[] = plan.xf.map((x) => (x ? prepare(x) : null));
  const placeWith = new Int16Array(nb);
  for (let b = 0; b < nb; b++) {
    const w = plan.placeWith ? plan.placeWith(b) : b;
    placeWith[b] = prep[w] ? w : prep[b] ? b : -1;
  }
  const jointMap = src.joints.map((j) => plan.boneOf(j));
  const colPrep = new Map<Column, Prepared>();
  for (const t of jointMap) if (isColumn(t) && !colPrep.has(t)) colPrep.set(t, prepare(t.xf));
  const n = src.vertexCount;
  const g: GeometryData = {
    vertexCount: n, indexCount: src.index.length, position: new Float32Array(n * 3), normal: new Int8Array(n * 3),
    color: new Uint8Array(n * 3), skin: new Uint8Array(n * 4), index: new Uint32Array(src.index),
  };
  const acc = new Float64Array(nb);
  const touched: number[] = [];
  const tmp = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = src.position[i * 3], y = src.position[i * 3 + 1], z = src.position[i * 3 + 2];
    touched.length = 0;
    let px = 0, py = 0, pz = 0, tw = 0;
    let turn: Prepared | null = null, turnW = -1;
    const add = (b: number, w: number): void => { if (acc[b] === 0) touched.push(b); acc[b] += w; };
    const place = (p: Prepared | null, w: number): void => {
      if (!p) return;
      apply(p, x, y, z, tmp, 0);
      px += tmp[0] * w; py += tmp[1] * w; pz += tmp[2] * w; tw += w;
      if (w > turnW) { turnW = w; turn = p; }
    };
    for (let k = 0; k < 4; k++) {
      const w = src.skinWeight[i * 4 + k];
      if (w <= 0) continue;
      const to = jointMap[src.skinJoint[i * 4 + k]];
      if (to === undefined) continue;
      if (typeof to === 'number') { add(to, w); place(placeWith[to] >= 0 ? prep[placeWith[to]] : null, w); continue; }
      if (isColumn(to)) {
        const cp = colPrep.get(to)!;
        apply(cp, x, y, z, tmp, 0);
        place(cp, w);
        // share the weight out by the landing height
        const ty = tmp[1];
        let left = w;
        for (let c = 0; c < to.cuts.length; c++) {
          const s = Math.max(0, Math.min(1, (ty - (to.cuts[c] - to.blend)) / (2 * to.blend))); // 1 above the cut
          const share = left * s;
          if (share > 0) add(to.bones[c], share);
          left -= share;
          if (left <= 1e-6) break;
        }
        if (left > 1e-6) add(to.bones[to.bones.length - 1], left);
        continue;
      }
      // a joint split over several bones: weigh them by nearness to their source segments
      let sum = 0;
      const ws: number[] = [];
      for (const b of to) {
        const p = prep[b];
        const d = p ? segDist(p, x, y, z) + 1e-4 : 1e9;
        const v = 1 / (d * d * d * d);
        ws.push(v); sum += v;
      }
      to.forEach((b, j) => { const v = (w * ws[j]) / sum; if (v > 0) { add(b, v); place(placeWith[b] >= 0 ? prep[placeWith[b]] : null, v); } });
    }
    if (touched.length === 0) { add(plan.fallback, 1); place(placeWith[plan.fallback] >= 0 ? prep[placeWith[plan.fallback]] : null, 1); }
    if (tw > 0) { px /= tw; py /= tw; pz /= tw; } else { px = x; py = y; pz = z; }
    g.position[i * 3] = px; g.position[i * 3 + 1] = py; g.position[i * 3 + 2] = pz;
    let best = -1, second = -1;
    for (const b of touched) {
      if (best < 0 || acc[b] > acc[best]) { second = best; best = b; } else if (second < 0 || acc[b] > acc[second]) second = b;
    }
    // normal: turned with the strongest placement
    let nx = src.normal[i * 3], ny = src.normal[i * 3 + 1], nz = src.normal[i * 3 + 2];
    const tp = turn as Prepared | null;
    if (tp && tp.seg) {
      const m = tp.m;
      const rx = m[0] * nx + m[1] * ny + m[2] * nz, ry = m[3] * nx + m[4] * ny + m[5] * nz, rz = m[6] * nx + m[7] * ny + m[8] * nz;
      nx = rx; ny = ry; nz = rz;
    }
    const nl = Math.hypot(nx, ny, nz) || 1;
    g.normal[i * 3] = Math.round((nx / nl) * 127); g.normal[i * 3 + 1] = Math.round((ny / nl) * 127); g.normal[i * 3 + 2] = Math.round((nz / nl) * 127);
    const vl = look ? look(i) : { color: vertexHex(src, i), flag: MAT.cloth };
    g.color[i * 3] = (vl.color >> 16) & 255; g.color[i * 3 + 1] = (vl.color >> 8) & 255; g.color[i * 3 + 2] = vl.color & 255;
    const wa = acc[best], wbb = second >= 0 ? acc[second] : 0;
    g.skin[i * 4] = best;
    g.skin[i * 4 + 1] = second >= 0 ? second : best;
    g.skin[i * 4 + 2] = second >= 0 ? Math.round((wbb / (wa + wbb)) * 255) : 0;
    g.skin[i * 4 + 3] = vl.flag;
    for (const b of touched) acc[b] = 0;
  }
  return g;
}

// ------------------------------------------------------------------------------------------------------------ static

/**
 * A static model as crowd geometry on one bone (a held item): `place` maps each source point into the item's frame.
 * Triangles keep their winding unless `place` mirrors.
 */
export function staticToCrowd(src: GlbMeshData, place: (x: number, y: number, z: number, out: number[]) => void, bone: number,
  look?: (i: number) => VertexLook, mirrored = false): GeometryData {
  const n = src.vertexCount;
  const g: GeometryData = {
    vertexCount: n, indexCount: src.index.length, position: new Float32Array(n * 3), normal: new Int8Array(n * 3),
    color: new Uint8Array(n * 3), skin: new Uint8Array(n * 4), index: new Uint32Array(src.index),
  };
  const p = [0, 0, 0], q = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = src.position[i * 3], y = src.position[i * 3 + 1], z = src.position[i * 3 + 2];
    place(x, y, z, p);
    g.position[i * 3] = p[0]; g.position[i * 3 + 1] = p[1]; g.position[i * 3 + 2] = p[2];
    place(x + src.normal[i * 3], y + src.normal[i * 3 + 1], z + src.normal[i * 3 + 2], q);
    const nx = q[0] - p[0], ny = q[1] - p[1], nz = q[2] - p[2], nl = Math.hypot(nx, ny, nz) || 1;
    g.normal[i * 3] = Math.round((nx / nl) * 127); g.normal[i * 3 + 1] = Math.round((ny / nl) * 127); g.normal[i * 3 + 2] = Math.round((nz / nl) * 127);
    const vl = look ? look(i) : { color: vertexHex(src, i), flag: MAT.cloth };
    g.color[i * 3] = (vl.color >> 16) & 255; g.color[i * 3 + 1] = (vl.color >> 8) & 255; g.color[i * 3 + 2] = vl.color & 255;
    g.skin[i * 4] = bone; g.skin[i * 4 + 1] = bone; g.skin[i * 4 + 2] = 0; g.skin[i * 4 + 3] = vl.flag;
  }
  if (mirrored) for (let t = 0; t < g.index.length; t += 3) { const b = g.index[t + 1]; g.index[t + 1] = g.index[t + 2]; g.index[t + 2] = b; }
  return g;
}

/** Fold a material name into a crowd material flag (metal, leather, wood, hair, eyes, skin, fur, cloth). */
export function flagOfMaterial(name: string, fallback: number = MAT.cloth): number {
  const n = name.toLowerCase();
  if (/gold|brass|bronze/.test(n)) return MAT.gold;
  if (/metal|steel|iron|silver|blade|chain|armor|armour/.test(n)) return MAT.steel;
  if (/eye_?white|eye_?black|eyes?\b|eye_|glass/.test(n)) return MAT.glossy;
  if (/hair|mane|eyebrow|beard/.test(n)) return MAT.hair;
  if (/skin|muzzle|nose|face/.test(n)) return MAT.skin;
  if (/hoof|hooves|horn|antler|bone/.test(n)) return MAT.glossy;
  if (/leather|belt|boot|strap|handle|grip/.test(n)) return MAT.leather;
  if (/wood|plank|log|bark|stick/.test(n)) return MAT.wood;
  return fallback;
}
