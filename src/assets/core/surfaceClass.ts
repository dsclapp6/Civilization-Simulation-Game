// Which photo layer (assets/core/surfaceTextures.ts) a built face wears. Models are written as coloured triangles with a
// construction layer and flags (core/builder.ts); the colour comes from the named materials in buildings/style.ts, so the
// nearest named colour, among those that make sense for the face's construction layer, says what the face is made of.
// Faces whose colour is far from all of them (paint, glass, fire, cloth trim) keep their plain colour.
import { COL } from '../buildings/style';
import { SURF, type SurfKey } from './surfaceTextures';

type Group = 'roof' | 'frame' | 'wall' | 'ground' | 'detail' | 'decor';

/** Named colours and what they are made of, per group of construction layers. */
const REFS: Record<Group, [number, SurfKey][]> = {
  roof: [
    [COL.thatch, 'thatch'], [COL.thatchOld, 'thatch'], [COL.heather, 'thatch'], [COL.straw, 'thatch'], [COL.hay, 'thatch'],
    [COL.slate, 'slate'], [COL.slateWelsh, 'slate'], [COL.stoneSlate, 'slate'], [COL.shingle, 'slate'], [COL.shingleTar, 'slate'],
    [COL.tile, 'tiles'], [COL.tileBrown, 'tiles'], [COL.tileTeuton, 'tiles'],
    [COL.turf, 'grass'], [COL.grass, 'grass'], [COL.ridgeGreen, 'grass'],
    [COL.lead, 'metal'], [COL.plank, 'planks'], [COL.plankTar, 'planks'],
    [COL.timber, 'timber'], [COL.timberDark, 'timber'], [COL.timberRaw, 'timber'],
  ],
  frame: [
    [COL.timber, 'timber'], [COL.timberDark, 'timber'], [COL.timberRed, 'timber'], [COL.timberGrey, 'timber'], [COL.timberRaw, 'timber'],
    [COL.bark, 'bark'], [COL.stone, 'stone'], [COL.stoneTrim, 'ashlar'],
  ],
  wall: [
    [COL.daub, 'plaster'], [COL.daubWarm, 'plaster'], [COL.daubPink, 'plaster'], [COL.daubOchre, 'plaster'], [COL.limewash, 'plaster'],
    [COL.render, 'plaster'], [COL.lime, 'plaster'], [COL.white, 'plaster'],
    [COL.stone, 'stone'], [COL.stoneGrey, 'stone'], [COL.stoneDark, 'stone'], [COL.stoneRed, 'stone'], [COL.flint, 'stone'], [COL.rubble, 'stone'],
    [COL.stoneHoney, 'ashlar'], [COL.stonePale, 'ashlar'], [COL.stoneTrim, 'ashlar'],
    [COL.brick, 'brick'],
    [COL.timber, 'timber'], [COL.timberDark, 'timber'], [COL.timberRed, 'timber'], [COL.timberGrey, 'timber'], [COL.timberRaw, 'timber'],
    [COL.plank, 'planks'], [COL.plankTar, 'planks'], [COL.weatherboard, 'planks'], [COL.weatherboardGrey, 'planks'],
    [COL.bark, 'bark'], [COL.iron, 'metal'], [COL.ironRust, 'metal'], [COL.lead, 'metal'],
    [COL.thatch, 'thatch'], [COL.straw, 'thatch'], [COL.hay, 'thatch'], [COL.turf, 'grass'], [COL.grass, 'grass'],
  ],
  ground: [
    [COL.stone, 'stone'], [COL.stoneGrey, 'stone'], [COL.stoneDark, 'stone'], [COL.rubble, 'stone'], [COL.flint, 'stone'],
    [COL.stoneHoney, 'ashlar'], [COL.stonePale, 'ashlar'], [COL.stoneTrim, 'ashlar'], [COL.brick, 'brick'],
    [COL.plank, 'planks'], [COL.plankTar, 'planks'], [COL.timber, 'timber'], [COL.timberDark, 'timber'],
    [COL.earth, 'soil'], [COL.soil, 'field'], [COL.mud, 'mud'], [COL.yard, 'soil'], [COL.sand, 'sand'],
    [COL.grass, 'grass'], [COL.grassDark, 'grass'], [COL.turf, 'grass'], [COL.daub, 'plaster'], [COL.limewash, 'plaster'],
  ],
  detail: [
    [COL.doorOak, 'planks'], [COL.doorGreen, 'planks'], [COL.doorRed, 'planks'], [COL.doorBlue, 'planks'],
    [COL.shutterBlue, 'planks'], [COL.shutterGreen, 'planks'], [COL.shutterOx, 'planks'],
    [COL.plank, 'planks'], [COL.plankTar, 'planks'], [COL.weatherboard, 'planks'],
    [COL.timber, 'timber'], [COL.timberDark, 'timber'], [COL.timberRaw, 'timber'],
    [COL.iron, 'metal'], [COL.ironRust, 'metal'], [COL.lead, 'metal'],
    [COL.stone, 'stone'], [COL.stoneTrim, 'ashlar'], [COL.daub, 'plaster'], [COL.limewash, 'plaster'],
    [COL.canvas, 'linen'], [COL.canvasDark, 'linen'], [COL.wool, 'wool'], [COL.hide, 'leather'],
    [COL.thatch, 'thatch'], [COL.straw, 'thatch'],
  ],
  decor: [
    [COL.plank, 'planks'], [COL.plankTar, 'planks'], [COL.timber, 'timber'], [COL.timberRaw, 'timber'], [COL.timberDark, 'timber'],
    [COL.bark, 'bark'], [COL.straw, 'thatch'], [COL.hay, 'thatch'], [COL.thatch, 'thatch'],
    [COL.canvas, 'linen'], [COL.canvasDark, 'linen'], [COL.wool, 'wool'], [COL.hide, 'leather'],
    [COL.stone, 'stone'], [COL.rubble, 'stone'], [COL.iron, 'metal'], [COL.ironRust, 'metal'],
    [COL.earth, 'soil'], [COL.soil, 'field'], [COL.mud, 'mud'], [COL.sand, 'sand'], [COL.coal, 'stone'], [COL.ore, 'stone'],
  ],
};

/** Construction layer (core/builder.ts Layer) → group. */
const GROUP_OF: Group[] = ['ground', 'frame', 'wall', 'roof', 'roof', 'detail', 'decor'];

/** Farthest a face may be from its named colour (in the comparison space below) and still wear its photo. */
const MAX_DIST = 0.2;

interface Ref { l: number; a: number; b: number; layer: number; }
const prepared = new Map<Group, Ref[]>();

/** sRGB hex → (log luminance, two chroma axes): brightness changes (shading, jitter) cost less than hue changes. */
function space(r: number, g: number, b: number): [number, number, number] {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b + 1e-3;
  const s = r + g + b + 1e-3;
  return [Math.log(lum) * 0.45, (r - b) / s, (g - (r + b) * 0.5) / s];
}

function srgbToLin(c: number): number { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

function refs(group: Group): Ref[] {
  let out = prepared.get(group);
  if (!out) {
    out = REFS[group].map(([hex, key]) => {
      const [l, a, b] = space(srgbToLin(((hex >> 16) & 255) / 255), srgbToLin(((hex >> 8) & 255) / 255), srgbToLin((hex & 255) / 255));
      return { l, a, b, layer: SURF[key] };
    });
    prepared.set(group, out);
  }
  return out;
}

const cache = new Map<number, number>();

/**
 * The photo layer + 1 for a face of linear colour (r, g, b) on construction layer `layer`, or 0 for none.
 * (Stored +1 so that a geometry without the attribute, which reads 0, gets no photo.)
 */
export function surfaceFor(r: number, g: number, b: number, layer: number): number {
  const group = GROUP_OF[layer] ?? 'wall';
  // quantise for the cache: 6 bits a channel and the group
  const key = ((Math.min(63, Math.round(Math.sqrt(Math.max(0, r)) * 63)) << 15) | (Math.min(63, Math.round(Math.sqrt(Math.max(0, g)) * 63)) << 9)
    | (Math.min(63, Math.round(Math.sqrt(Math.max(0, b)) * 63)) << 3) | (layer & 7));
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const [l, a, bb] = space(r, g, b);
  let best = -1, bestD = MAX_DIST * MAX_DIST;
  for (const ref of refs(group)) {
    const dl = l - ref.l, da = a - ref.a, db = bb - ref.b;
    const d = dl * dl + da * da + db * db;
    if (d < bestD) { bestD = d; best = ref.layer; }
  }
  const out = best < 0 ? 0 : best + 1;
  cache.set(key, out);
  return out;
}
