// Imported prop models (the asset pass, Dec 2026): Quaternius' CC0 village pieces drawn in place of the procedural barrel,
// crate, sack pile, bench and cauldron once public/models lists them. A model is read once, brought down to a triangle
// budget (glbSimplify.ts: props are instanced by the hundred round the camera and baked into building yards), then written
// into the prop's builder as plain triangles in the model's own colours, sized and placed where the procedural pieces stood,
// so the instancing, the photo-texture classes (core/surfaceClass.ts), snow, shadows and the props' FX stay as they were.
import type { PropKind } from '../types';
import type { MeshBuilder } from '../core/builder';
import { extractGlbMesh, type GlbMeshData } from '../glbRig';
import { glbAvailable, type LoadedGlbAsset, peekGlb } from '../glbRegistry';
import { simplifyModel } from '../glbSimplify';

type ModelName = 'barrel' | 'crate' | 'sacks' | 'bench' | 'bench_plain' | 'cauldron';

/** The pack's woods are a shade darker than the game's (its barrel 0x8a6440 against the model's 0x7a4e38): lifted to sit with the procedural yards. */
const LIFT = 1.45;

const meshes = new WeakMap<LoadedGlbAsset, GlbMeshData | null>();
function model(name: ModelName): GlbMeshData | null {
  if (!glbAvailable()) return null;
  const asset = peekGlb(`props/${name}.glb`);
  if (!asset) return null;
  let m = meshes.get(asset);
  if (m === undefined) {
    try { m = simplifyModel(asset.path, extractGlbMesh(asset.scene)); } catch (e) { console.warn(`[models] ${asset.path} could not be read`, e); m = null; }
    if (m && m.vertexCount === 0) m = null;
    meshes.set(asset, m);
  }
  return m;
}

/**
 * Write a model into the builder at its current transform: standing on y, centred on (x, z), turned by `yaw`, scaled
 * uniformly so its height is `h` (or, with `w`, its wider side is `w`).
 */
function put(b: MeshBuilder, m: GlbMeshData, x: number, y: number, z: number, yaw: number, size: { h?: number; w?: number }): void {
  const ex = m.max[0] - m.min[0], ey = m.max[1] - m.min[1], ez = m.max[2] - m.min[2];
  const k = size.w !== undefined ? size.w / Math.max(1e-6, ex, ez) : (size.h ?? 1) / Math.max(1e-6, ey);
  const cx = (m.min[0] + m.max[0]) / 2, cz = (m.min[2] + m.max[2]) / 2;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = m.position, C = m.color, I = m.index;
  const at = (i: number): [number, number, number] => {
    const px = (P[i * 3] - cx) * k, py = (P[i * 3 + 1] - m.min[1]) * k, pz = (P[i * 3 + 2] - cz) * k;
    return [x + px * c + pz * s, y + py, z - px * s + pz * c];
  };
  const col = (i: number): number[] => [C[i * 3] * LIFT, C[i * 3 + 1] * LIFT, C[i * 3 + 2] * LIFT];
  for (let t = 0; t < I.length; t += 3) b.triCols(at(I[t]), at(I[t + 1]), at(I[t + 2]), col(I[t]), col(I[t + 1]), col(I[t + 2]));
}

/**
 * The prop drawn from models, in place of `P[kind]` (props.ts), when this kind has them loaded; false leaves it procedural.
 * `r` is the prop's own random stream, so a seed gives the same pile either way.
 */
export function glbPropInto(b: MeshBuilder, kind: PropKind, r: () => number, size: number): boolean {
  switch (kind) {
    case 'barrel': {
      const m = model('barrel');
      if (!m) return false;
      put(b, m, 0, 0, 0, r() * Math.PI * 2, { h: 0.95 });
      if (r() < 0.4) put(b, m, 0.75, 0, 0.1, r() * Math.PI * 2, { h: 0.88 });
      return true;
    }
    case 'crate': {
      const m = model('crate');
      if (!m) return false;
      put(b, m, 0, 0, 0, r() * 0.3, { h: 0.7 });
      if (r() < 0.5) put(b, m, 0.1, 0.7, 0.05, 0.4 + r() * 0.3, { h: 0.55 });
      if (r() < 0.5) put(b, m, 0.75, 0, 0.1, -0.2, { h: 0.6 });
      return true;
    }
    case 'sack_pile': {
      // the growing piles (a granary's stock, PILE_KINDS) stay procedural: they are counted sack by sack
      if (size > 0) return false;
      const m = model('sacks');
      if (!m) return false;
      put(b, m, 0, 0, 0, (r() - 0.5) * 0.8, { w: 1.25 });
      if (r() < 0.4) put(b, m, 0.55, 0, 0.45, 1.2 + r(), { w: 0.95 });
      return true;
    }
    case 'bench': {
      const back = r() < 0.5;
      const m = model(back ? 'bench' : 'bench_plain');
      if (!m) return false;
      // the backed bench's model has its back on +z: turned so the back is on −z like the procedural one's
      put(b, m, 0, 0, 0, back ? Math.PI : 0, { w: 1.6 });
      return true;
    }
    default:
      return false;
  }
}

/** The cauldron's pot from its model, on its own feet over the embers (props.ts keeps the fire, logs and smoke); false: none. */
export function glbCauldronPot(b: MeshBuilder, r: () => number): boolean {
  const m = model('cauldron');
  if (!m) return false;
  put(b, m, 0, 0.06, 0, r() * Math.PI * 2, { w: 0.85 });
  return true;
}

/** The compact yard form (props.ts decorInto: against a wall on −z, shallow), or false for the procedural one. */
export function glbDecorInto(b: MeshBuilder, kind: PropKind, r: () => number): boolean {
  switch (kind) {
    case 'barrel': {
      const m = model('barrel');
      if (!m) return false;
      put(b, m, 0, 0, 0, r() * Math.PI * 2, { h: 0.8 });
      return true;
    }
    case 'crate': {
      const m = model('crate');
      if (!m) return false;
      put(b, m, 0, 0, 0, 0, { h: 0.54 });
      put(b, m, 0.53, 0, -0.01, 0.15, { h: 0.42 });
      return true;
    }
    case 'sack_pile': {
      const m = model('sacks');
      if (!m) return false;
      put(b, m, 0, 0, 0, 0, { w: 1.0 });
      return true;
    }
    case 'bench': {
      const m = model('bench_plain');
      if (!m) return false;
      put(b, m, 0, 0, 0, 0, { w: 1.5 });
      return true;
    }
    default:
      return false;
  }
}
