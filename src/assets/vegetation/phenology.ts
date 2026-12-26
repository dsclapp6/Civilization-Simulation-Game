// Seasonal behaviour of plants: for a calendar position, the leaf tint (two variants mixed
// per instance), leafiness (leaf-out / leaf-fall), blossom and fruit amounts per plant type.
import * as THREE from 'three';
import type { Season } from '../../core/time';
import type { FoliageUniforms } from '../core/materials';

export type Phenology =
  | 'oak' | 'beech' | 'birch' | 'ash' | 'willow' | 'apple' | 'hawthorn' | 'bramble' | 'bracken'
  | 'grass' | 'reeds' | 'flowers' | 'conifer' | 'ivy' | 'none';

/** Keyframe: year phase 0..1 (spring start = 0), tint A, tint B (sRGB hex), leafiness. */
type Key = [number, number, number, number];

const DECID_KEYS: Record<string, Key[]> = {
  oak: [
    [0.0, 0x96a74a, 0xa0af50, 0.12], [0.1, 0xa4ba5a, 0xafc060, 0.6], [0.2, 0x84a144, 0x8ca748, 1.0],
    [0.45, 0x678434, 0x6f8938, 1.0], [0.55, 0x7b843a, 0x8a8a3a, 1.0], [0.63, 0xb08a3a, 0x9a6a2e, 0.9],
    [0.71, 0xa0682e, 0x8a5a2a, 0.55], [0.78, 0x8a6236, 0x7a5a34, 0.18], [0.97, 0x7a5a34, 0x7a5a34, 0.12],
  ],
  beech: [
    [0.0, 0xa1b14e, 0xacba58, 0.08], [0.1, 0xb1c860, 0xb9cc68, 0.7], [0.22, 0x8aa948, 0x92ad4c, 1.0],
    [0.45, 0x73943a, 0x7b9a3e, 1.0], [0.55, 0x8e943e, 0x9a9a40, 1.0], [0.62, 0xc07a2e, 0xb5652a, 0.92],
    [0.7, 0xb0602a, 0x9a5228, 0.6], [0.78, 0x9a6a3a, 0x8a5a32, 0.22], [0.97, 0x9a6a3a, 0x8f5f34, 0.16],
  ],
  birch: [
    [0.0, 0xacba60, 0xb5c068, 0.05], [0.1, 0xbbcc6a, 0xc2cf72, 0.65], [0.2, 0x9eb456, 0xa6ba5c, 1.0],
    [0.45, 0x8fa74c, 0x98ad52, 1.0], [0.52, 0xb1ad48, 0xc0b84a, 1.0], [0.6, 0xe0bc3c, 0xd8a838, 0.85],
    [0.68, 0xd8a838, 0xc89a34, 0.4], [0.75, 0xb8903a, 0xb08a38, 0.04], [0.97, 0xb0903a, 0xb08a38, 0.02],
  ],
  ash: [
    [0.0, 0x91a14a, 0x98a74e, 0.02], [0.15, 0xa4ba5a, 0xabbe60, 0.6], [0.25, 0x829d44, 0x89a148, 1.0],
    [0.45, 0x749040, 0x7b9644, 1.0], [0.55, 0x9da148, 0xa7a34c, 0.95], [0.62, 0xc0b450, 0xb4a848, 0.6],
    [0.7, 0xb4a050, 0xaa9a4c, 0.15], [0.76, 0xa09048, 0xa09048, 0.02], [0.97, 0xa09048, 0xa09048, 0.02],
  ],
  willow: [
    [0.0, 0xadb870, 0xb4bc78, 0.2], [0.1, 0xadbc72, 0xb4c07a, 0.75], [0.2, 0x96a766, 0x9ead6c, 1.0],
    [0.5, 0x8d9d62, 0x94a368, 1.0], [0.6, 0xb1ad5c, 0xbcb85c, 0.95], [0.68, 0xd0b44c, 0xc4a848, 0.6],
    [0.76, 0xb89a48, 0xb09448, 0.08], [0.97, 0xb09448, 0xb09448, 0.06],
  ],
  apple: [
    [0.0, 0x96a94e, 0x9faf54, 0.2], [0.1, 0x9fb656, 0xa4ba5a, 0.65], [0.2, 0x809d44, 0x88a348, 1.0],
    [0.45, 0x71943e, 0x779840, 1.0], [0.56, 0x8d9a40, 0x999c42, 1.0], [0.64, 0xb89a3a, 0xa8803a, 0.8],
    [0.72, 0xa0783a, 0x8a6a36, 0.35], [0.78, 0x8a6a3a, 0x8a6a3a, 0.05], [0.97, 0x8a6a3a, 0x8a6a3a, 0.04],
  ],
  hawthorn: [
    [0.0, 0x8ea348, 0x97a94e, 0.25], [0.1, 0x96b150, 0x9db454, 0.8], [0.2, 0x70943a, 0x77983e, 1.0],
    [0.45, 0x658434, 0x6c8838, 1.0], [0.56, 0x7e8438, 0x8a8a3a, 1.0], [0.64, 0xa8642a, 0x9a5a2a, 0.85],
    [0.72, 0x8a5a2a, 0x7a522a, 0.45], [0.78, 0x6f5a3a, 0x6a5232, 0.12], [0.97, 0x6a5232, 0x6a5232, 0.1],
  ],
  bramble: [
    [0.0, 0x65753a, 0x6a6a3a, 0.65], [0.15, 0x75943e, 0x7c9842, 0.9], [0.25, 0x61813a, 0x68843c, 1.0],
    [0.5, 0x587532, 0x5f7b3a, 1.0], [0.62, 0x6b6c34, 0x7a5a32, 0.95], [0.72, 0x7a5232, 0x6a4a34, 0.8],
    [0.8, 0x5a4a34, 0x5a5236, 0.62], [0.97, 0x5a5034, 0x605e36, 0.6],
  ],
  bracken: [
    [0.0, 0x8a6a3a, 0x7f6034, 0.3], [0.1, 0x8cb44e, 0x96ba56, 0.45], [0.2, 0x6f9e3c, 0x78a442, 1.0],
    [0.45, 0x5f903a, 0x689640, 1.0], [0.56, 0x8a9a3e, 0x96963c, 1.0], [0.63, 0xb0702c, 0xa8622a, 1.0],
    [0.72, 0x9a5a2c, 0x8f522a, 0.95], [0.8, 0x8a5a32, 0x7f5430, 0.85], [0.97, 0x80583a, 0x7a5434, 0.6],
  ],
  // living turf: olive and straw among the green, never one flat bright green
  grass: [
    [0.0, 0x8f9c56, 0x9a9f60, 1], [0.12, 0x8fae50, 0xa0b45c, 1], [0.25, 0x849c48, 0x9aa656, 1],
    [0.42, 0x829548, 0xa09e58, 1], [0.5, 0x959850, 0xaaa05c, 1], [0.6, 0x8e9250, 0x9c9458, 1],
    [0.72, 0x82844a, 0x948a56, 1], [0.8, 0x7e7c52, 0x8e8458, 1], [0.97, 0x828450, 0x8c8854, 1],
  ],
  reeds: [
    [0.0, 0xa8925a, 0x9c8a56, 0.6], [0.12, 0x8aa858, 0x92ac5e, 0.85], [0.25, 0x76a050, 0x7ea454, 1],
    [0.5, 0x6f9a4c, 0x7aa050, 1], [0.6, 0x9aa056, 0xa8a058, 1], [0.7, 0xb59a5a, 0xae9456, 1],
    [0.8, 0xb09256, 0xa48a52, 0.85], [0.97, 0xa8905a, 0x9c8a56, 0.7],
  ],
  flowers: [
    [0.0, 0x86a850, 0x7ea64a, 0.6], [0.12, 0x86b84c, 0x8fbc52, 0.9], [0.25, 0x74a644, 0x7cac48, 1],
    [0.45, 0x6f9c40, 0x86a046, 1], [0.55, 0x8a9e48, 0x9aa04c, 1], [0.65, 0x86944a, 0x7f8c44, 0.85],
    [0.75, 0x7c8642, 0x86864a, 0.5], [0.97, 0x7e844e, 0x80844a, 0.4],
  ],
  // evergreen, with a few leaves turned
  ivy: [
    [0.0, 0x68803e, 0x7a9048, 1], [0.25, 0x5f7c3a, 0x74903f, 1], [0.55, 0x667a38, 0x86803a, 1], [0.7, 0x6a6c36, 0x8e5a34, 1], [0.97, 0x5e7038, 0x74703c, 1],
  ],
  conifer: [
    [0.0, 0x598048, 0x63884a, 1], [0.25, 0x618b4a, 0x69904d, 1], [0.5, 0x598046, 0x628548, 1],
    [0.75, 0x527246, 0x597846, 1], [0.97, 0x557a48, 0x5e834a, 1],
  ],
};

/** Blossom amount by kind over the year phase. */
function blossomAt(p: Phenology, y: number): number {
  const bump = (c: number, w: number) => Math.max(0, 1 - Math.abs(y - c) / w);
  switch (p) {
    case 'apple': return Math.min(1, bump(0.12, 0.08) * 1.4) * 0.85;
    case 'hawthorn': return Math.min(1, bump(0.2, 0.06) * 1.5) * 0.7;
    case 'bramble': return bump(0.36, 0.1) * 0.25;
    case 'flowers': return Math.min(1, bump(0.33, 0.24) * 1.6);
    default: return 0;
  }
}

function fruitAt(p: Phenology, y: number): number {
  const bump = (c: number, w: number) => Math.max(0, 1 - Math.abs(y - c) / w);
  switch (p) {
    case 'apple': return Math.min(1, bump(0.58, 0.12) * 1.5) * 0.12;
    case 'hawthorn': return Math.min(1, bump(0.66, 0.1) * 1.5) * 0.18;
    case 'bramble': return Math.min(1, bump(0.52, 0.08) * 1.5) * 0.28;
    default: return 0;
  }
}

const BLOSSOM: Partial<Record<Phenology, number>> = { apple: 0xf6dfe6, hawthorn: 0xf4f1e8, bramble: 0xf0d8e0 };
const FRUIT: Partial<Record<Phenology, number>> = { apple: 0xb8261e, hawthorn: 0xa01818, bramble: 0x2a1630 };
const SNOW_HOLD: Partial<Record<Phenology, number>> = { conifer: 0.78, grass: 0.9, flowers: 0.9, reeds: 0.6, bracken: 0.7, bramble: 0.8, none: 0.85 };

const tA = new THREE.Color(), tB = new THREE.Color(), tC = new THREE.Color(), tD = new THREE.Color();

/**
 * Hero pass, second round: the game's year is sixteen days, so the bare months were hours of play under leafless trees.
 * Leaves now come out within the first day of spring, and the winter crown is thin rather than bare: oak and beech hold
 * their dry brown leaves through the winter (as they do), the others keep a thin crown. Applied to the keys above at
 * load, so the colours stay as they were authored.
 */
const WINTER_FLOOR: Partial<Record<string, number>> = { oak: 0.55, beech: 0.6, birch: 0.32, ash: 0.3, willow: 0.38, apple: 0.35, hawthorn: 0.4 };
/** Spring's leaf-out squeezed into the first tenth of the season (key time t ≤ 0.25 → t × 0.4). */
function quickSpring(keys: Key[]): Key[] {
  return keys.map(([t, a, b, l]) => [t <= 0.25 ? t * 0.4 : t, a, b, l] as Key);
}
for (const [kind, floor] of Object.entries(WINTER_FLOOR)) {
  const keys = DECID_KEYS[kind];
  if (!keys || floor === undefined) continue;
  DECID_KEYS[kind] = quickSpring(keys).map(([t, a, b, l]) => [t, a, b, Math.max(l, floor + (1 - floor) * l * 0.5)] as Key);
}

function sample(keys: Key[], y: number, outA: THREE.Color, outB: THREE.Color): number {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1][0] <= y) i++;
  const k0 = keys[i];
  const k1 = i + 1 < keys.length ? keys[i + 1] : [1 + keys[0][0], keys[0][1], keys[0][2], keys[0][3]] as Key;
  const span = k1[0] - k0[0];
  const t = span > 1e-6 ? Math.min(1, Math.max(0, (y - k0[0]) / span)) : 0;
  tA.setHex(k0[1]); tB.setHex(k1[1]); outA.copy(tA).lerp(tB, t);
  tC.setHex(k0[2]); tD.setHex(k1[2]); outB.copy(tC).lerp(tD, t);
  return k0[3] + (k1[3] - k0[3]) * t;
}

/** Year phase 0..1 from season + progress (0 = first day of spring). */
export function yearPhase(season: Season, progress: number): number {
  return ((season + Math.min(0.999, Math.max(0, progress))) / 4) % 1;
}

export function applyPhenology(p: Phenology, season: Season, progress: number, f: FoliageUniforms): void {
  const y = yearPhase(season, progress);
  if (p === 'none') {
    f.uTintA.value.setRGB(1, 1, 1); f.uTintB.value.setRGB(1, 1, 1);
    f.uLeafiness.value = 1; f.uBlossom.value = 0; f.uFruit.value = 0; f.uSnowHold.value = SNOW_HOLD.none ?? 0.85;
    return;
  }
  const keys = DECID_KEYS[p === 'conifer' ? 'conifer' : p] ?? DECID_KEYS.oak;
  f.uLeafiness.value = sample(keys, y, f.uTintA.value, f.uTintB.value);
  f.uBlossom.value = blossomAt(p, y);
  f.uFruit.value = fruitAt(p, y);
  if (BLOSSOM[p]) f.uBlossomColor.value.setHex(BLOSSOM[p]!);
  if (FRUIT[p]) f.uFruitColor.value.setHex(FRUIT[p]!);
  f.uSnowHold.value = SNOW_HOLD[p] ?? 0.55;
}

/** Seasonal multiplier for grass-flagged surfaces in buildings (turf roofs, mounds). */
export function seasonalGrassTint(season: Season, progress: number, out: THREE.Color): void {
  const y = yearPhase(season, progress);
  const a = new THREE.Color(), b = new THREE.Color();
  sample(DECID_KEYS.grass, y, a, b);
  // Normalise against the summer reference so turf authored in summer green stays put.
  const ref = new THREE.Color(0x849c48);
  out.setRGB(a.r / ref.r, a.g / ref.g, a.b / ref.b);
}
