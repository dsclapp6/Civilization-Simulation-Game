// Held items, back items and carried loads.
// Held items are authored in RIGHT-hand grip space: origin = centre of the fist, the shaft runs
// along +Z (forward when the arm hangs), the working face/edge points -Y, flat sides ±X.
// Shields are authored in forearm space (face towards +X = outward on the left arm).
// Local bone ids in templates: 0 = item, 1 = string (bows), 2 = flag cloth, 3 = arrow/bolt.
import type { BackLook, CarryLook, CharacterLook, Heraldry, HeldItem } from '../../../core/view';
import { type GeometryData, MAT, MeshBuilder, shade } from '../engine/builder';
import { designPolys, emitPolys } from './heraldry';
import { humanDims } from './skeleton';
import { glbItemGeometry, itemModel } from './glbItems';

export const IB = { item: 0, string: 1, flag: 2, arrow: 3 } as const;

export const WOOD = 0x7a5534;
export const WOOD_LIGHT = 0x9a7650;
export const WOOD_DARK = 0x5a3c24;
export const IRON = 0x7d828a;
export const BRIGHT = 0xbcc2ca;
const LEATHER = 0x5a3b26;
const STRAW = 0xd9b864;
const WICKER = 0xa67c48;
const GOLD = 0xcda64a;

export type GripKind =
  | 'free' | 'light' | 'upright' | 'shoulder' | 'bow' | 'crossbow' | 'container' | 'torch' | 'book' | 'shield' | 'twohand';

export interface ItemDef {
  /** How the item is carried in non-work animations. */
  grip: GripKind;
  /** Off-hand grip on the shaft (item space z), with sliding range for IK; undefined = one-handed. */
  grip2?: { z: number; min: number; max: number; y?: number };
  /** Which hand it visually lives in: 'R', 'L' (bows), 'forearmL' (shields). */
  hand: 'R' | 'L' | 'forearmL';
  /** Approximate length (for picking/culling). */
  len: number;
}

export const ITEMS: Record<Exclude<HeldItem, 'none'>, ItemDef> = {
  sickle: { grip: 'light', hand: 'R', len: 0.4 },
  scythe: { grip: 'shoulder', grip2: { z: 0.55, min: 0.5, max: 0.6 }, hand: 'R', len: 1.6 },
  hoe: { grip: 'shoulder', grip2: { z: 0.5, min: 0.3, max: 0.75 }, hand: 'R', len: 1.4 },
  pitchfork: { grip: 'upright', grip2: { z: 0.5, min: 0.3, max: 0.8 }, hand: 'R', len: 1.6 },
  flail: { grip: 'shoulder', grip2: { z: 0.35, min: 0.2, max: 0.55 }, hand: 'R', len: 1.5 },
  spade: { grip: 'shoulder', grip2: { z: 0.45, min: 0.3, max: 0.6 }, hand: 'R', len: 1.1 },
  axe: { grip: 'shoulder', grip2: { z: -0.1, min: -0.12, max: 0.25 }, hand: 'R', len: 0.9 },
  pick: { grip: 'shoulder', grip2: { z: -0.1, min: -0.12, max: 0.25 }, hand: 'R', len: 0.95 },
  hammer: { grip: 'light', hand: 'R', len: 0.4 },
  tongs: { grip: 'light', hand: 'R', len: 0.5 },
  saw: { grip: 'light', hand: 'R', len: 0.75 },
  chisel: { grip: 'light', hand: 'R', len: 0.25 },
  distaff: { grip: 'upright', hand: 'L', len: 1.0 },
  basket: { grip: 'container', hand: 'R', len: 0.5 },
  bucket: { grip: 'container', hand: 'R', len: 0.45 },
  sack: { grip: 'container', hand: 'R', len: 0.5 },
  staff: { grip: 'upright', hand: 'R', len: 1.7 },
  goad: { grip: 'upright', hand: 'R', len: 2.5 },
  crook: { grip: 'upright', hand: 'R', len: 1.8 },
  book: { grip: 'book', hand: 'R', len: 0.3 },
  cup: { grip: 'light', hand: 'R', len: 0.15 },
  torch: { grip: 'torch', hand: 'R', len: 0.6 },
  torch_unlit: { grip: 'torch', hand: 'R', len: 0.5 },
  ladle: { grip: 'light', hand: 'R', len: 0.5 },
  dagger: { grip: 'light', hand: 'R', len: 0.35 },
  sword: { grip: 'light', hand: 'R', len: 0.95 },
  longsword: { grip: 'twohand', grip2: { z: -0.13, min: -0.16, max: -0.1 }, hand: 'R', len: 1.25 },
  war_axe: { grip: 'twohand', grip2: { z: -0.18, min: -0.22, max: 0.0 }, hand: 'R', len: 1.0 },
  mace: { grip: 'light', hand: 'R', len: 0.65 },
  spear: { grip: 'upright', grip2: { z: -0.55, min: -0.8, max: -0.35 }, hand: 'R', len: 2.3 },
  bill: { grip: 'upright', grip2: { z: -0.55, min: -0.8, max: -0.35 }, hand: 'R', len: 2.2 },
  lance: { grip: 'upright', hand: 'R', len: 3.3 },
  longbow: { grip: 'bow', hand: 'L', len: 1.85 },
  shortbow: { grip: 'bow', hand: 'L', len: 1.25 },
  crossbow: { grip: 'crossbow', grip2: { z: 0.3, min: 0.26, max: 0.36, y: -0.03 }, hand: 'R', len: 0.8 },
  shield_round: { grip: 'shield', hand: 'forearmL', len: 0.85 },
  shield_heater: { grip: 'shield', hand: 'forearmL', len: 0.8 },
  shield_kite: { grip: 'shield', hand: 'forearmL', len: 1.05 },
  banner: { grip: 'upright', grip2: { z: -0.45, min: -0.6, max: -0.3 }, hand: 'R', len: 2.6 },
  cleaver: { grip: 'light', hand: 'R', len: 0.34 },
  rake: { grip: 'shoulder', grip2: { z: 0.5, min: 0.3, max: 0.75 }, hand: 'R', len: 1.6 },
  sledge: { grip: 'shoulder', grip2: { z: -0.18, min: -0.24, max: 0.2 }, hand: 'R', len: 0.9 },
  crucible: { grip: 'light', grip2: { z: 0.16, min: 0.1, max: 0.24 }, hand: 'R', len: 0.75 },
  crucible_pour: { grip: 'light', grip2: { z: 0.16, min: 0.1, max: 0.24 }, hand: 'R', len: 0.75 },
};

export function isShield(h: HeldItem): boolean { return h === 'shield_round' || h === 'shield_heater' || h === 'shield_kite'; }
export function isBow(h: HeldItem): boolean { return h === 'longbow' || h === 'shortbow'; }

/** How fine the item being built is (0 common .. 4 mythic): from 3 the hilt, the guard and the rim are gilt; at 4 the steel is bright. */
let tierNow = 0;
const hiltMetal = (b: MeshBuilder, plain = IRON): MeshBuilder => (tierNow < 0 ? b.color(0x7d5a36).flag(MAT.wood) : tierNow >= 3 ? b.color(GOLD).flag(MAT.gold) : b.color(plain).flag(MAT.steel));
const bladeColor = (): number => (tierNow < 0 ? 0xa5794a : tierNow >= 4 ? 0xe2e9f2 : tierNow >= 2 ? 0xc8ced6 : BRIGHT);

// ---------------------------------------------------------------- geometry helpers
function shaft(b: MeshBuilder, z0: number, z1: number, r0: number, r1 = r0, seg = 6, color = WOOD): void {
  b.color(color).flag(MAT.wood).tube(0, 0, z0, 0, 0, z1, r0, r1, seg);
}

function blade(b: MeshBuilder, z0: number, z1: number, w0: number, w1: number, t: number, color = bladeColor()): void {
  // blade along +Z, edges along ±Y, a raised spine along ±X: a diamond cross-section that tapers to the point, so the flats
  // catch the light on one side and fall into shade on the other (a lit edge, not a grey stick)
  // (after Rx(+90°) the loft's y runs along +Z, ring rz spans ±Y: the width, ring rx spans ±X: the thickness)
  const L = z1 - z0;
  b.color(color).flag(tierNow < 0 ? MAT.wood : MAT.steel).push().rotate(Math.PI / 2, 0, 0);
  if (tierNow < 0) t *= 1.9; // a lath, thicker than steel
  b.loft([
    { y: z0, rx: t * 0.55, rz: w0 / 2 },
    { y: z0 + L * 0.5, rx: t * 0.5, rz: (w0 * 0.42 + w1 * 0.58) / 2 },
    { y: z1 - w1 * 1.1, rx: t * 0.44, rz: w1 / 2, c: shade(color, 1.07) },
    { y: z1, rx: t * 0.06, rz: 0.0015 },
  ], { seg: 4, capStart: true, capEnd: true });
  b.pop();
  // the fuller: a dark groove down the first two thirds of each flat
  b.color(shade(color, 0.72));
  if (tierNow >= 0) for (const s of [1, -1]) b.box(s * t * 0.42, 0, z0 + L * 0.34, t * 0.25, Math.max(0.004, w1 * 0.16), L * 0.6);
}

/** A grip wrapped in leather bands, a wheel or scent-stopper pommel and a cross-guard with curled quillon tips. */
function hilt(b: MeshBuilder, gripZ0: number, guardZ: number, guardW: number, wheel: boolean): void {
  const n = Math.max(3, Math.round((guardZ - gripZ0) / 0.028));
  for (let i = 0; i < n; i++) {
    const za = gripZ0 + ((guardZ - 0.012 - gripZ0) * i) / n, zb = gripZ0 + ((guardZ - 0.012 - gripZ0) * (i + 1)) / n;
    b.color(i % 2 ? shade(LEATHER, 0.78) : LEATHER).flag(MAT.leather).tube(0, 0, za, 0, 0, zb, 0.016, 0.017, 6, i === 0 || i === n - 1);
  }
  // pommel: a faceted wheel across the grip, or a pear
  if (wheel) {
    hiltMetal(b).push().translate(0, 0, gripZ0 - 0.022).rotate(0, Math.PI / 2, 0);
    b.tube(-0.012, 0, 0, 0.012, 0, 0, 0.03, 0.03, 8, true);
    b.pop();
  } else hiltMetal(b).sphere(0, 0, gripZ0 - 0.02, 0.024, 0.024, 0.03, 6, 4);
  // guard: thick at the blade, tapering to the tips, which turn towards the blade
  hiltMetal(b);
  b.box(0, 0, guardZ, 0.026, 0.05, 0.026);
  for (const s of [1, -1]) {
    b.tube(0, s * 0.02, guardZ, 0, s * guardW * 0.5, guardZ + 0.006, 0.012, 0.008, 5, false);
    b.sphere(0, s * guardW * 0.5, guardZ + 0.014, 0.011, 0.011, 0.013, 5, 3);
  }
}

function shieldShape(kind: HeldItem): (readonly [number, number])[] {
  if (kind === 'shield_round') {
    const pts: [number, number][] = [];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; pts.push([Math.sin(a) * 0.42, Math.cos(a) * 0.42]); }
    return pts;
  }
  if (kind === 'shield_kite') {
    return [[-0.25, 0.42], [0.25, 0.42], [0.27, 0.25], [0.2, -0.05], [0.08, -0.38], [0, -0.58], [-0.08, -0.38], [-0.2, -0.05], [-0.27, 0.25]];
  }
  return [[-0.29, 0.36], [0.29, 0.36], [0.29, 0.08], [0.24, -0.12], [0.14, -0.28], [0, -0.4], [-0.14, -0.28], [-0.24, -0.12], [-0.29, 0.08]];
}

function halfWidthAt(kind: HeldItem, v: number): number {
  // v in [-1,1] over the shield height; approximate outline half-width
  if (kind === 'shield_round') return 0.42 * Math.sqrt(Math.max(0.02, 1 - v * v)) * 0.95;
  if (kind === 'shield_kite') {
    const y = -0.08 + v * 0.5; // centre −0.08, half-height 0.5
    if (y > 0.25) return 0.25;
    return Math.max(0.01, 0.26 * Math.min(1, (y + 0.58) / 0.83) ** 0.8);
  }
  const y = -0.02 + v * 0.38;
  if (y > 0.08) return 0.28;
  return Math.max(0.01, 0.28 * Math.min(1, (y + 0.4) / 0.48) ** 0.7);
}

/**
 * Every shield is drawn at this share of the outlines above (a round shield 60 cm across, a heater 55 cm tall): at their full
 * size they hid the man behind them. The imported models are fitted to these, so they follow.
 */
export const SHIELD_SCALE = 0.72;

/**
 * Shield in its own plane: face towards +X, top towards +Y (forearm frame: along the forearm towards the elbow).
 * Used both on the forearm and slung on the back.
 */
export function buildShield(b: MeshBuilder, kind: HeldItem, heraldry: Heraldry | undefined, fallback: number, tier = tierNow): void {
  const gilt = tier >= 3;
  const field = heraldry?.field ?? fallback;
  const pts = shieldShape(kind);
  const round = kind === 'shield_round';
  const thick = round ? 0.025 : 0.03;
  b.push().scale(SHIELD_SCALE, SHIELD_SCALE, SHIELD_SCALE);
  b.flag(round ? MAT.wood : MAT.cloth).color(field);
  // slab is in XY extruded along Z; rotate so the face points +X
  b.push().rotate(0, Math.PI / 2, 0);
  b.slab(pts, thick);
  // rim
  if (gilt) b.color(GOLD).flag(MAT.gold);
  else b.color(round ? IRON : shade(field, 0.7)).flag(round ? MAT.steel : MAT.leather);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    b.tube(p[0], p[1], 0, q[0], q[1], 0, gilt ? 0.017 : 0.014, gilt ? 0.017 : 0.014, 4, false);
  }
  b.pop();
  // the boards of a round shield show as seams under the paint; a heater's or kite's leather-faced edge is a raised band
  if (round) {
    b.color(shade(field, 0.7)).flag(MAT.wood);
    for (const z of [-0.28, -0.14, 0, 0.14, 0.28]) {
      const half = Math.sqrt(Math.max(0, 0.42 * 0.42 - z * z)) * 0.96;
      b.box(thick / 2 + 0.0012, 0, z, 0.002, half * 2, 0.006);
    }
  } else {
    b.color(shade(field, 0.78)).flag(MAT.leather);
    b.push().rotate(0, Math.PI / 2, 0);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      b.tube(p[0] * 0.93, p[1] * 0.93 - 0.004, thick / 2 + 0.002, q[0] * 0.93, q[1] * 0.93 - 0.004, thick / 2 + 0.002, 0.007, 0.007, 4, false);
    }
    b.pop();
  }
  // a fine shield has studs round its face
  if (tier >= 2 && !round) {
    b.color(gilt ? GOLD : BRIGHT).flag(gilt ? MAT.gold : MAT.steel);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const mx = (p[0] + q[0]) / 2 * 0.9, my = (p[1] + q[1]) / 2 * 0.9;
      b.sphere(thick / 2 + 0.004, my, -mx, 0.011, 0.011, 0.011, 5, 3);
    }
  }
  // charge
  if (heraldry) {
    b.color(heraldry.charge).flag(MAT.cloth);
    const yC = kind === 'shield_round' ? 0 : kind === 'shield_kite' ? -0.08 : -0.02;
    const hH = kind === 'shield_round' ? 0.4 : kind === 'shield_kite' ? 0.5 : 0.38;
    emitPolys(b, designPolys(heraldry.pattern), (u, v, out) => {
      const y = yC + v * hH * 0.97;
      const hw = halfWidthAt(kind, v) * 0.97;
      out[0] = thick / 2 + 0.003; out[1] = y; out[2] = -u * hw;
    }, 3);
  } else if (!round) {
    // simple painted band so plain shields aren't blank
    b.color(shade(field, 1.35)).flag(MAT.cloth);
    emitPolys(b, designPolys(1), (u, v, out) => {
      const y = -0.02 + v * 0.37;
      out[0] = thick / 2 + 0.003; out[1] = y; out[2] = -u * halfWidthAt(kind, v) * 0.97;
    }, 2);
  }
  if (round) {
    // boss
    (gilt ? b.color(GOLD).flag(MAT.gold) : b.color(BRIGHT).flag(MAT.steel)).push().rotate(0, 0, -Math.PI / 2);
    b.loft([{ y: thick / 2, rx: 0.1, rz: 0.1 }, { y: thick / 2 + 0.05, rx: 0.07, rz: 0.07 }, { y: thick / 2 + 0.08, rx: 0.02, rz: 0.02 }], { seg: 8, capEnd: true });
    b.pop();
  }
  // straps on the back
  b.color(LEATHER).flag(MAT.leather).box(-thick / 2 - 0.012, 0.0, 0, 0.02, 0.22, 0.04);
  b.pop();
  b.flag(MAT.cloth);
}

// ---------------------------------------------------------------- held item templates
function buildItem(kind: Exclude<HeldItem, 'none'>, look: CharacterLook | null): GeometryData {
  const b = new MeshBuilder();
  b.bind(IB.item).flag(MAT.cloth);
  switch (kind) {
    case 'sickle': {
      shaft(b, -0.05, 0.08, 0.017, 0.015, 6);
      b.color(IRON).flag(MAT.steel);
      // crescent blade arcing forward and down
      const R = 0.14, cz = 0.08, cy = -R;
      let px = 0, py = 0, pz = cz;
      for (let i = 1; i <= 7; i++) {
        const a = (i / 7) * Math.PI * 1.15;
        const y = cy + Math.cos(a) * R, z = cz + Math.sin(a) * R * 0.9;
        const w = 0.016 * (1 - i / 9);
        b.tube(0, py, pz, 0, y, z, w, w * 0.8, 4, true);
        px = 0; py = y; pz = z;
      }
      void px;
      break;
    }
    case 'scythe': {
      // snath: grip at the upper nib, runs forward to the blade
      shaft(b, -0.28, 1.25, 0.019, 0.017, 6);
      // nibs (handles sticking out of the snath)
      b.color(WOOD_LIGHT).flag(MAT.wood);
      b.tube(0, 0, 0.0, 0, -0.12, 0.02, 0.014, 0.014, 5);
      b.tube(0, 0, 0.55, 0, -0.12, 0.57, 0.014, 0.014, 5);
      // blade: long, slightly curved, lying across (towards +X), edge forward
      b.color(BRIGHT).flag(MAT.steel);
      let x0 = 0, z0 = 1.25;
      for (let i = 1; i <= 6; i++) {
        const k = i / 6;
        const x = k * 0.72, z = 1.25 + Math.sin(k * 1.4) * 0.18 - k * 0.04;
        b.push().translate((x + x0) / 2, -0.02, (z + z0) / 2).rotate(0, Math.atan2(x - x0, z - z0), 0);
        b.box(0, 0, 0, 0.006, 0.06 * (1 - k * 0.6), Math.hypot(x - x0, z - z0) * 1.05);
        b.pop();
        x0 = x; z0 = z;
      }
      break;
    }
    case 'hoe':
      shaft(b, -0.12, 1.25, 0.018, 0.016);
      b.color(IRON).flag(MAT.steel).box(0, -0.08, 1.27, 0.15, 0.17, 0.012);
      b.color(IRON).box(0, 0.0, 1.25, 0.04, 0.05, 0.05);
      break;
    case 'pitchfork':
      shaft(b, -0.3, 1.2, 0.018, 0.016);
      b.color(WOOD_LIGHT);
      b.tube(-0.07, 0, 1.2, 0.07, 0, 1.2, 0.012, 0.012, 4);
      for (const x of [-0.065, 0.065]) b.color(WOOD_LIGHT).tube(x, 0, 1.2, x * 1.2, -0.04, 1.55, 0.011, 0.006, 4);
      b.tube(0, 0, 1.2, 0, -0.04, 1.52, 0.011, 0.006, 4);
      break;
    case 'flail':
      shaft(b, -0.2, 0.85, 0.018, 0.017);
      b.color(LEATHER).flag(MAT.leather).sphere(0, 0, 0.88, 0.025, 0.025, 0.025, 5, 3);
      b.color(WOOD_LIGHT).flag(MAT.wood).tube(0, 0, 0.9, 0, -0.42, 1.12, 0.022, 0.02, 5);
      break;
    case 'spade':
      shaft(b, -0.15, 0.72, 0.018, 0.018);
      b.color(WOOD_LIGHT).tube(-0.07, 0, -0.17, 0.07, 0, -0.17, 0.016, 0.016, 5);
      b.color(IRON).flag(MAT.steel).box(0, 0, 0.88, 0.17, 0.012, 0.3, 0.9, 1);
      break;
    case 'axe':
      shaft(b, -0.15, 0.72, 0.017, 0.019);
      b.color(IRON).flag(MAT.steel).push().translate(0, -0.02, 0.66);
      // a woodsman's head: the socket and poll, a wedge cheek flaring to a curved, ground edge
      b.box(0, 0.02, 0, 0.034, 0.07, 0.07, 0.9, 0.9);
      b.color(shade(IRON, 1.05)).slabZY([[0.035, 0.0], [0.05, -0.08], [0.065, -0.14], [-0.065, -0.14], [-0.05, -0.08], [-0.035, 0.0]], 0.022);
      b.color(BRIGHT).slabZY([[0.065, -0.135], [0.07, -0.16], [0.0, -0.17], [-0.07, -0.16], [-0.065, -0.135]], 0.008);
      b.pop();
      break;
    case 'pick':
      shaft(b, -0.15, 0.75, 0.018, 0.02);
      b.color(IRON).flag(MAT.steel);
      b.tube(0, 0.0, 0.74, 0, 0.26, 0.66, 0.026, 0.008, 5);
      b.tube(0, 0.0, 0.74, 0, -0.26, 0.66, 0.026, 0.008, 5);
      break;
    case 'hammer':
      shaft(b, -0.08, 0.27, 0.015, 0.016);
      b.color(IRON).flag(MAT.steel).box(0, -0.01, 0.28, 0.05, 0.14, 0.05);
      break;
    case 'tongs':
      b.color(IRON).flag(MAT.steel);
      for (const x of [-0.012, 0.012]) b.tube(x, 0, -0.06, x * 0.6, 0, 0.42, 0.008, 0.007, 4);
      // glowing bar held in the jaws
      b.color(0xff8a2a).flag(MAT.glow).box(0, -0.0, 0.5, 0.034, 0.03, 0.24);
      b.color(0xc8481a).box(0, -0.0, 0.37, 0.03, 0.026, 0.05);
      break;
    case 'saw':
      shaft(b, -0.05, 0.06, 0.02, 0.02, 5, WOOD_DARK);
      b.color(BRIGHT).flag(MAT.steel).box(0, -0.04, 0.37, 0.004, 0.12, 0.62, 1, 1);
      b.color(IRON).box(0, -0.1, 0.37, 0.004, 0.02, 0.62);
      break;
    case 'chisel':
      shaft(b, -0.06, 0.06, 0.016, 0.014, 5);
      b.color(IRON).flag(MAT.steel).box(0, 0, 0.15, 0.012, 0.02, 0.18, 1, 0.3);
      break;
    case 'distaff':
      shaft(b, -0.35, 0.65, 0.014, 0.012, 5, WOOD_LIGHT);
      b.color(0xeee6d2).flag(MAT.hair).sphere(0, 0, 0.72, 0.07, 0.07, 0.14, 6, 4);
      break;
    case 'basket':
      b.color(WICKER).flag(MAT.wood);
      b.push().translate(0, -0.27, 0.0);
      b.loft([{ y: -0.1, rx: 0.12, rz: 0.12 }, { y: 0.06, rx: 0.17, rz: 0.17 }, { y: 0.09, rx: 0.175, rz: 0.175 }], { seg: 9, capStart: true });
      b.color(shade(WICKER, 0.8)).loft([{ y: 0.0, rx: 0.152, rz: 0.152 }, { y: 0.03, rx: 0.164, rz: 0.164 }], { seg: 9 });
      b.pop();
      b.color(WICKER).tube(0, -0.18, -0.16, 0, 0.0, -0.05, 0.012, 0.012, 4, false);
      b.tube(0, 0.0, -0.05, 0, 0.0, 0.05, 0.012, 0.012, 4, false);
      b.tube(0, 0.0, 0.05, 0, -0.18, 0.16, 0.012, 0.012, 4, false);
      break;
    case 'bucket':
      b.color(WOOD_LIGHT).flag(MAT.wood).push().translate(0, -0.3, 0);
      b.loft([{ y: -0.12, rx: 0.11, rz: 0.11 }, { y: 0.12, rx: 0.13, rz: 0.13 }], { seg: 8, capStart: true });
      b.color(IRON).flag(MAT.steel);
      b.loft([{ y: -0.08, rx: 0.115, rz: 0.115 }, { y: -0.06, rx: 0.117, rz: 0.117 }], { seg: 8 });
      b.loft([{ y: 0.07, rx: 0.128, rz: 0.128 }, { y: 0.09, rx: 0.13, rz: 0.13 }], { seg: 8 });
      b.color(0x5a7a8a).flag(MAT.glossy).loft([{ y: 0.08, rx: 0.12, rz: 0.12 }], { seg: 8, capStart: true });
      b.pop();
      b.color(IRON).flag(MAT.steel);
      b.tube(-0.13, -0.2, 0, -0.06, 0.0, 0, 0.006, 0.006, 4, false);
      b.tube(-0.06, 0.0, 0, 0.06, 0.0, 0, 0.006, 0.006, 4, false);
      b.tube(0.06, 0.0, 0, 0.13, -0.2, 0, 0.006, 0.006, 4, false);
      break;
    case 'sack':
      b.color(0xbfa77a).flag(MAT.cloth).push().translate(0, -0.25, 0.01);
      b.loft([{ y: -0.18, rx: 0.12, rz: 0.1 }, { y: -0.05, rx: 0.15, rz: 0.13 }, { y: 0.1, rx: 0.12, rz: 0.1 }, { y: 0.2, rx: 0.04, rz: 0.04 }], { seg: 8, capStart: true });
      b.color(0x8a7550).loft([{ y: 0.17, rx: 0.045, rz: 0.045 }, { y: 0.22, rx: 0.045, rz: 0.045 }], { seg: 6 });
      b.pop();
      break;
    case 'staff':
      shaft(b, -0.55, 1.15, 0.02, 0.018, 6, WOOD);
      break;
    case 'goad':
      // a long hazel rod with an iron point
      shaft(b, -0.35, 2.05, 0.014, 0.009, 5, WOOD_LIGHT);
      break;
    case 'crook':
      shaft(b, -0.55, 1.1, 0.018, 0.016, 6, WOOD_LIGHT);
      b.color(WOOD_LIGHT).flag(MAT.wood);
      {
        let py = 0, pz = 1.1;
        for (let i = 1; i <= 6; i++) {
          const a = (i / 6) * Math.PI * 1.2;
          const y = -0.1 + Math.cos(a) * 0.1, z = 1.1 + Math.sin(a) * 0.1;
          b.tube(0, py, pz, 0, y, z, 0.016, 0.015, 5);
          py = y; pz = z;
        }
      }
      break;
    case 'book':
      b.color(0x6a2420).flag(MAT.leather).box(0.0, -0.02, 0.07, 0.05, 0.2, 0.15);
      b.color(0xeae0c4).flag(MAT.cloth).box(0.0, -0.02, 0.072, 0.042, 0.19, 0.14);
      b.color(GOLD).flag(MAT.gold).box(0.026, -0.02, 0.07, 0.004, 0.05, 0.05);
      break;
    case 'cup':
      b.color(WOOD_LIGHT).flag(MAT.wood).push().translate(0, 0, 0.0).rotate(Math.PI / 2, 0, 0);
      b.loft([{ y: -0.05, rx: 0.033, rz: 0.033 }, { y: 0.05, rx: 0.04, rz: 0.04 }], { seg: 7, capStart: true });
      b.color(0x6a3a1a).flag(MAT.glossy).loft([{ y: 0.04, rx: 0.036, rz: 0.036 }], { seg: 7, capStart: true });
      b.pop();
      break;
    case 'torch_unlit':
      shaft(b, -0.12, 0.42, 0.018, 0.022, 6, WOOD_DARK);
      b.color(0x3a2a1a).flag(MAT.cloth).tube(0, 0, 0.36, 0, 0, 0.5, 0.036, 0.03, 6);
      break;
    case 'torch':
      shaft(b, -0.12, 0.42, 0.018, 0.022, 6, WOOD_DARK);
      b.color(0x3a2a1a).flag(MAT.cloth).tube(0, 0, 0.38, 0, 0, 0.48, 0.034, 0.034, 6);
      b.color(0xffa032).flag(MAT.glow).push().translate(0, 0, 0.48).rotate(Math.PI / 2, 0, 0);
      b.loft([{ y: 0, rx: 0.045, rz: 0.045 }, { y: 0.08, rx: 0.035, rz: 0.035 }, { y: 0.19, rx: 0.0, rz: 0.0 }], { seg: 6 });
      b.color(0xffe08a).loft([{ y: 0.01, rx: 0.025, rz: 0.025 }, { y: 0.12, rx: 0.0, rz: 0.0 }], { seg: 5 });
      b.pop();
      break;
    case 'ladle':
      shaft(b, -0.08, 0.38, 0.012, 0.01, 5, WOOD_LIGHT);
      b.color(WOOD_LIGHT).flag(MAT.wood).sphere(0, -0.03, 0.42, 0.05, 0.04, 0.05, 6, 3);
      break;
    case 'rake':
      // a hay rake: a long ash shaft, the head-board across it and a row of wooden teeth
      shaft(b, -0.18, 1.42, 0.017, 0.015, 6, WOOD_LIGHT);
      b.color(WOOD).flag(MAT.wood).box(0, 0, 1.42, 0.68, 0.035, 0.04);
      for (const s of [-1, 1]) b.color(WOOD).tube(s * 0.02, 0, 1.12, s * 0.2, 0, 1.41, 0.007, 0.007, 4);
      for (let i = 0; i < 9; i++) b.color(WOOD_LIGHT).tube(-0.3 + i * 0.075, -0.01, 1.42, -0.3 + i * 0.075, -0.11, 1.425, 0.008, 0.005, 4);
      break;
    case 'sledge':
      // the striker's hammer: a long haft and a heavy square head, face down
      shaft(b, -0.3, 0.6, 0.017, 0.019, 6, WOOD_LIGHT);
      b.color(IRON).flag(MAT.steel).box(0, 0, 0.55, 0.075, 0.2, 0.075);
      b.color(shade(IRON, 1.25)).box(0, -0.1, 0.55, 0.068, 0.012, 0.068);
      b.color(shade(IRON, 1.25)).box(0, 0.1, 0.55, 0.068, 0.012, 0.068);
      break;
    case 'crucible': case 'crucible_pour': {
      // ring tongs round a clay pot of melted bronze; tipped, the metal runs over its lip in a thin bright string
      b.color(IRON).flag(MAT.steel);
      for (const x of [-0.02, 0.02]) b.tube(x, 0, -0.1, x * 0.8, 0, 0.5, 0.009, 0.008, 4);
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
        b.tube(Math.cos(a0) * 0.085, 0, 0.58 + Math.sin(a0) * 0.085, Math.cos(a1) * 0.085, 0, 0.58 + Math.sin(a1) * 0.085, 0.009, 0.009, 4, false);
      }
      b.push().translate(0, 0, 0.58);
      b.color(0x6e5c4c).flag(MAT.wood).loft([{ y: -0.1, rx: 0.04, rz: 0.04 }, { y: -0.04, rx: 0.075, rz: 0.075 }, { y: 0.07, rx: 0.08, rz: 0.08 }], { seg: 8, capStart: true });
      b.color(0xffa53a).flag(MAT.glow).loft([{ y: 0.052, rx: 0.072, rz: 0.072 }], { seg: 8, capStart: true });
      b.color(0xffd27a).flag(MAT.glow).box(0, 0.056, 0, 0.07, 0.006, 0.06);
      b.pop();
      if (kind === 'crucible_pour') {
        // (the pot is tipped about 56° in work_pour: straight down in the world is this way in the hand's frame)
        const c = Math.cos(0.97), s = Math.sin(0.97), y0 = 0.075, z0 = 0.665;
        b.color(0xffb84a).flag(MAT.glow).tube(0, 0.06, 0.62, 0, y0, z0, 0.02, 0.014, 5);
        b.color(0xffc45a).tube(0, y0, z0, 0, y0 - c * 0.22, z0 + s * 0.22, 0.013, 0.008, 5);
      }
      break;
    }
    case 'cleaver':
      // a butcher's cleaver (CIV §8): a riveted wooden grip and iron bolster, a broad deep blade hanging below its thick
      // spine with a bright ground edge, the hanging hole in the far corner
      shaft(b, -0.075, 0.075, 0.015, 0.017, 6);
      b.color(IRON).flag(MAT.steel).box(0, 0, 0.085, 0.016, 0.03, 0.025);
      for (const z of [-0.04, 0.02]) b.color(0xc8ccd2).flag(MAT.steel).box(0, 0, z, 0.034, 0.009, 0.009);
      b.color(IRON).flag(MAT.steel).box(0, -0.05, 0.19, 0.009, 0.115, 0.19);
      b.color(shade(IRON, 1.18)).box(0, 0.006, 0.19, 0.012, 0.012, 0.19);
      b.color(0xd8dce2).box(0, -0.104, 0.19, 0.006, 0.014, 0.188);
      b.color(0x141210).box(0, -0.016, 0.255, 0.011, 0.024, 0.024);
      break;
    case 'dagger':
      hilt(b, -0.05, 0.055, 0.08, false);
      blade(b, 0.066, 0.28, 0.036, 0.024, 0.009);
      break;
    case 'sword':
      hilt(b, -0.06, 0.062, 0.19, true);
      blade(b, 0.074, 0.86, 0.052, 0.03, 0.011);
      break;
    case 'longsword':
      hilt(b, -0.2, 0.064, 0.23, true);
      blade(b, 0.076, 1.05, 0.052, 0.026, 0.012);
      break;
    case 'war_axe':
      shaft(b, -0.24, 0.8, 0.018, 0.02, 6, WOOD_DARK);
      if (tierNow >= 3) b.color(GOLD).flag(MAT.gold).tube(0, 0, 0.66, 0, 0, 0.7, 0.024, 0.024, 6);
      b.color(IRON).flag(MAT.steel).push().translate(0, -0.03, 0.74);
      // the socket round the haft, with a spike of a poll behind it
      b.box(0, 0.03, 0, 0.04, 0.05, 0.09, 0.85, 0.85);
      b.box(0, 0.07, 0, 0.026, 0.035, 0.05, 0.5, 0.6);
      // bearded head: the cheek thick at the socket, thin at the edge; edge faces -Y, beard sweeps back towards the grip
      b.color(shade(IRON, 1.06)).slabZY([[0.04, 0.0], [0.06, -0.07], [0.075, -0.18], [-0.05, -0.17], [-0.035, -0.1], [-0.04, 0.0]], 0.02);
      b.color(BRIGHT).slabZY([[0.075, -0.17], [0.085, -0.215], [-0.065, -0.205], [-0.05, -0.17]], 0.009);
      b.pop();
      // leather grip and a ferrule at the butt
      b.color(LEATHER).flag(MAT.leather).tube(0, 0, -0.2, 0, 0, 0.05, 0.022, 0.022, 6, false);
      b.color(IRON).flag(MAT.steel).tube(0, 0, -0.25, 0, 0, -0.21, 0.023, 0.02, 6);
      break;
    case 'mace':
      shaft(b, -0.1, 0.48, 0.016, 0.018, 6, WOOD_DARK);
      if (tierNow >= 3) b.color(GOLD).flag(MAT.gold).tube(0, 0, 0.42, 0, 0, 0.46, 0.022, 0.022, 6);
      b.color(tierNow >= 4 ? 0xd8dee6 : IRON).flag(MAT.steel).sphere(0, 0, 0.52, 0.045, 0.045, 0.06, 6, 4);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        b.push().translate(Math.sin(a) * 0.045, Math.cos(a) * 0.045, 0.52).rotate(0, 0, -a);
        b.box(0, 0.015, 0, 0.012, 0.035, 0.1, 1, 0.5);
        b.pop();
      }
      break;
    case 'spear': {
      shaft(b, -0.95, 1.25, 0.017, 0.015, 6, WOOD_LIGHT);
      // socket, bound to the shaft with a twist of rawhide, then a leaf blade: widest a third up, a ridge down its middle
      b.color(LEATHER).flag(MAT.leather).tube(0, 0, 1.12, 0, 0, 1.17, 0.02, 0.02, 6);
      b.color(IRON).flag(MAT.steel).tube(0, 0, 1.17, 0, 0, 1.3, 0.021, 0.015, 6);
      const sc = bladeColor();
      b.color(sc).push().rotate(Math.PI / 2, 0, 0);
      b.loft([
        { y: 1.29, rx: 0.012, rz: 0.014 },
        { y: 1.36, rx: 0.011, rz: 0.036 },
        { y: 1.45, rx: 0.009, rz: 0.03, c: shade(sc, 1.06) },
        { y: 1.56, rx: 0.002, rz: 0.002 },
      ], { seg: 4, capEnd: true });
      b.pop();
      b.flag(MAT.cloth);
      break;
    }
    case 'bill':
      shaft(b, -0.95, 1.15, 0.018, 0.016, 6, WOOD);
      b.color(IRON).flag(MAT.steel).tube(0, 0, 1.12, 0, 0, 1.2, 0.024, 0.02, 6);
      b.push().translate(0, 0, 1.2);
      // hooked bill blade with a top spike
      b.color(BRIGHT).slabZY([[0.0, 0.02], [0.32, 0.03], [0.4, 0.0], [0.3, -0.06], [0.2, -0.14], [0.12, -0.08], [0.0, -0.02]], 0.014);
      b.slabZY([[0.25, 0.02], [0.27, 0.12], [0.3, 0.02]], 0.012);
      b.pop();
      break;
    case 'lance': {
      // tapered painted shaft with a vamplate
      const col = look?.heraldry?.field ?? 0xe8dcc0;
      const col2 = look?.heraldry?.charge ?? 0x8a2a2a;
      for (let i = 0; i < 6; i++) {
        const z0 = -0.85 + i * 0.52, z1 = z0 + 0.52;
        const r0 = i === 0 ? 0.03 : 0.035 - i * 0.004, r1 = 0.035 - (i + 1) * 0.004;
        b.color(i % 2 ? col2 : col).flag(MAT.wood).tube(0, 0, z0, 0, 0, z1, Math.max(0.012, r0), Math.max(0.01, r1), 6);
      }
      b.color(IRON).flag(MAT.steel).tube(0, 0, 2.27, 0, 0, 2.42, 0.014, 0.002, 5);
      b.push().translate(0, 0, 0.12).rotate(Math.PI / 2, 0, 0);
      b.loft([{ y: 0, rx: 0.03, rz: 0.03 }, { y: 0.12, rx: 0.13, rz: 0.13 }, { y: 0.135, rx: 0.13, rz: 0.13 }], { seg: 10 });
      b.pop();
      break;
    }
    case 'longbow':
    case 'shortbow': {
      const L = kind === 'longbow' ? 0.9 : 0.6;
      const brace = kind === 'longbow' ? 0.15 : 0.13;
      const recurve = kind === 'shortbow';
      b.color(kind === 'longbow' ? 0xa47a44 : 0x6a4426).flag(MAT.wood);
      // stave: grip at origin, limbs along ±Z curving towards +Y (archer side)
      const N = 6;
      const pt = (k: number): [number, number] => {
        const z = k * L;
        let y = (k * k) * brace * 0.8;
        if (recurve && Math.abs(k) > 0.8) y -= (Math.abs(k) - 0.8) * 0.25;
        return [y, z];
      };
      for (const s of [1, -1]) {
        for (let i = 0; i < N; i++) {
          const [y0, z0] = pt((s * i) / N), [y1, z1] = pt((s * (i + 1)) / N);
          const r0 = 0.018 * (1 - (i / N) * 0.55), r1 = 0.018 * (1 - ((i + 1) / N) * 0.55);
          b.tube(0, y0, z0, 0, y1, z1, r0, r1, 5, false);
        }
      }
      b.color(LEATHER).flag(MAT.leather).tube(0, 0, -0.06, 0, 0, 0.06, 0.022, 0.022, 6);
      // string: tips bound to the bow, centre to the string bone
      const [ty] = pt(1);
      b.color(0xe8e0c8).flag(MAT.cloth);
      for (const s of [1, -1]) {
        b.bind(IB.item);
        const a = b.v(0, ty, s * L);
        const a2 = b.v(0.004, ty, s * L);
        b.bind(IB.string);
        const c = b.v(0, 0, 0);
        const c2 = b.v(0.004, 0, 0);
        b.quad(a, a2, c2, c);
      }
      break;
    }
    case 'crossbow': {
      // stock along +Z (prod at the front), top of the stock towards +Y
      b.color(WOOD).flag(MAT.wood).box(0, 0.02, 0.2, 0.05, 0.055, 0.66, 1, 1);
      b.box(0, -0.03, -0.1, 0.045, 0.09, 0.14);
      b.color(IRON).flag(MAT.steel).box(0, 0.06, 0.0, 0.02, 0.03, 0.04); // nut
      b.tube(0, -0.02, 0.0, 0, -0.08, 0.03, 0.006, 0.005, 4); // trigger
      // prod (steel bow across X)
      b.color(shade(IRON, 1.1));
      const half = 0.36;
      for (const s of [1, -1]) {
        b.tube(0, 0.04, 0.52, s * half * 0.5, 0.04, 0.5, 0.016, 0.013, 5, false);
        b.tube(s * half * 0.5, 0.04, 0.5, s * half, 0.04, 0.44, 0.013, 0.009, 5, false);
      }
      // stirrup at the front
      b.color(IRON).tube(-0.05, 0.0, 0.53, -0.04, -0.02, 0.66, 0.008, 0.008, 4);
      b.tube(0.05, 0.0, 0.53, 0.04, -0.02, 0.66, 0.008, 0.008, 4);
      b.tube(-0.04, -0.02, 0.66, 0.04, -0.02, 0.66, 0.008, 0.008, 4);
      // string from the prod tips to the string bone (nut when cocked)
      b.color(0xe8e0c8).flag(MAT.cloth);
      for (const s of [1, -1]) {
        b.bind(IB.item);
        const a = b.v(s * half, 0.04, 0.44), a2 = b.v(s * half, 0.046, 0.44);
        b.bind(IB.string);
        const c = b.v(0, 0, 0), c2 = b.v(0, 0.006, 0);
        b.quad(a, a2, c2, c);
      }
      // bolt (shown when loaded)
      b.bind(IB.arrow).color(WOOD_LIGHT).flag(MAT.wood).tube(0, 0, -0.0, 0, 0, 0.36, 0.008, 0.008, 4);
      b.color(IRON).flag(MAT.steel).tube(0, 0, 0.36, 0, 0, 0.4, 0.012, 0.0, 4);
      b.color(0xd8d0c0).flag(MAT.cloth).box(0, 0.01, 0.03, 0.002, 0.02, 0.05);
      break;
    }
    case 'shield_round':
    case 'shield_heater':
    case 'shield_kite':
      buildShield(b, kind, look?.heraldry, kind === 'shield_round' ? 0x8a5a32 : 0x7a2a26);
      break;
    case 'banner': {
      shaft(b, -0.85, 1.65, 0.02, 0.018, 6, WOOD);
      b.color(GOLD).flag(MAT.gold).sphere(0, 0, 1.68, 0.035, 0.035, 0.045, 6, 3);
      b.color(WOOD).flag(MAT.wood).tube(0, -0.0, 1.55, 0, -0.62, 1.55, 0.012, 0.012, 4); // crossbar towards -Y
      const field = look?.heraldry?.field ?? 0x8a1f1f;
      const charge = look?.heraldry?.charge ?? 0xd8b13a;
      // flag cloth hanging from the crossbar: top bound to the pole, lower part to the flag bone
      b.flag(MAT.cloth).color(field);
      const W = 0.62, Hh = 0.85, nx = 4, ny = 5;
      const grid: number[] = [];
      for (let i = 0; i <= ny; i++) {
        for (let j = 0; j <= nx; j++) {
          const u = j / nx, v = i / ny;
          const w = Math.min(1, v * 0.9 + u * 0.35);
          b.bind([IB.item, IB.flag, w]);
          grid.push(b.v(0, -u * W, 1.55 - v * Hh));
        }
      }
      for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) {
        const a = grid[i * (nx + 1) + j];
        b.quad(a, grid[i * (nx + 1) + j + 1], grid[(i + 1) * (nx + 1) + j + 1], grid[(i + 1) * (nx + 1) + j]);
      }
      if (look?.heraldry) {
        b.color(charge);
        for (const side of [1, -1]) {
          emitPolys(b, designPolys(look.heraldry.pattern), (u, v, out) => {
            const uu = (u + 1) / 2, vv = (1 - v) / 2;
            out[0] = side * 0.004; out[1] = -uu * W; out[2] = 1.55 - vv * Hh;
          }, 2);
        }
      }
      // swallow tail
      b.bind([IB.item, IB.flag, 1]).color(field);
      b.triangle(0, -0.0, 1.55 - Hh, 0, -W * 0.5, 1.55 - Hh - 0.14, 0, -W, 1.55 - Hh);
      break;
    }
  }
  return b.finish();
}

const cache = new Map<string, GeometryData>();
/** Geometry template for a held item (heraldic items are keyed by heraldry). */
export function itemGeometry(kind: Exclude<HeldItem, 'none'>, look: CharacterLook | null, tier = 0): GeometryData {
  const heraldic = kind === 'banner' || kind === 'lance' || isShield(kind);
  const h = look?.heraldry;
  // −1: a trainee's sword or knife, of wood
  const t = Math.max(kind === 'sword' || kind === 'dagger' ? -1 : 0, Math.min(4, Math.round(tier)));
  // an imported model (glbItems.ts) for the plain kinds; heraldic shields and the hero's finer (gilded) gear stay procedural
  const model = t >= 0 && t <= 1 ? itemModel(kind, heraldic && !!h) : null;
  const key = `${heraldic && h ? `${kind}:${h.field}:${h.charge}:${h.pattern}` : kind}${t ? `:t${t}` : ''}${model ? ':glb' : ''}`;
  let g = cache.get(key);
  if (!g) {
    tierNow = t;
    g = buildItem(kind, heraldic ? look : null);
    tierNow = 0;
    if (model) g = glbItemGeometry(kind, model, g, IB.item) ?? g;
    if (cache.size > 400) cache.clear();
    cache.set(key, g);
  }
  return g;
}

// ---------------------------------------------------------------- back items
/** Gear worn but not in hand (hero pass): the shape of the slung shield, the weapon at the belt or on the back, how fine they are. */
export interface BackExtra { shield?: HeldItem; sheathed?: HeldItem; tier?: number }

/** Where a weapon is worn when it is not in hand: blades and maces at the belt, bows and staves across the back. */
export function sheathPlace(kind: HeldItem): 'hip' | 'back' | 'none' {
  switch (kind) {
    case 'dagger': case 'sword': case 'longsword': case 'mace': case 'war_axe': case 'hammer': return 'hip';
    case 'spear': case 'bill': case 'longbow': case 'shortbow': case 'crossbow': return 'back';
    default: return 'none';
  }
}

const SCABBARD = 0x3e2a1c;
/** Local bones of the back chunk: IB.item is the back bone; IB.string is the hips (layer.ts maps it to the root bone). */
const TO_HIP = [IB.string, IB.string, IB.string, IB.string];
const TO_BACK = [IB.item, IB.item, IB.item, IB.item];

/**
 * A weapon at the belt, authored in the body's own space (the root bone skins it about the hips): a sword or a longsword in its
 * scabbard on the left hip, sloping back; a dagger on the right; a mace, an axe or a hammer hanging head-down from a loop.
 */
function hipWeapon(b: MeshBuilder, kind: HeldItem, look: CharacterLook, tier: number): void {
  const d = humanDims(look);
  const side = d.hipX + 0.046 * d.H * d.girth;
  const beltY = d.waistY - 0.035 * d.H;
  const dagger = kind === 'dagger';
  const hanging = kind === 'mace' || kind === 'war_axe' || kind === 'hammer';
  const a = hanging ? 0.16 : kind === 'longsword' ? 0.7 : dagger ? 0.42 : 0.6; // the slope from the vertical
  const dirY = -Math.cos(a), dirZ = -Math.sin(a);
  const along = hanging ? 0.12 : dagger ? 0.055 : 0.07; // the length of the item's frame that sits above the belt
  const x = dagger ? -side : side;
  const z = dagger ? -0.03 * d.H : 0.035 * d.H;
  b.bind(IB.string);
  b.push().translate(x, beltY - along * dirY, z - along * dirZ).rotate(Math.PI / 2 + a, 0, 0).rotate(0, 0, dagger ? -0.1 : 0.1);
  b.append(itemGeometry(kind as Exclude<HeldItem, 'none'>, null, tier), TO_HIP);
  if (!hanging) {
    // the scabbard over the blade: leather, a metal locket at the throat and a chape at the point
    const z0 = dagger ? 0.058 : 0.068, z1 = kind === 'longsword' ? 1.08 : kind === 'sword' ? 0.89 : 0.3, w0 = dagger ? 0.045 : 0.066, w1 = dagger ? 0.03 : 0.042;
    b.bind(IB.string).color(SCABBARD).flag(MAT.leather);
    b.slabZY([[z0, -w0 / 2], [z1 - w1, -w1 / 2], [z1, 0], [z1 - w1, w1 / 2], [z0, w0 / 2]], dagger ? 0.022 : 0.026);
    const metal = tier >= 3 ? GOLD : IRON;
    b.color(metal).flag(tier >= 3 ? MAT.gold : MAT.steel);
    b.box(0, 0, z0 + 0.025, 0.03, w0 + 0.008, 0.04);
    b.slabZY([[z1 - w1 * 2.2, -w1 / 2 - 0.004], [z1 - w1, -w1 / 2], [z1 + 0.006, 0], [z1 - w1, w1 / 2], [z1 - w1 * 2.2, w1 / 2 + 0.004]], 0.03);
    // the belt frog it hangs from
    b.color(LEATHER).flag(MAT.leather).box(0, 0.03, z0 + 0.06, 0.034, 0.02, 0.07);
  }
  b.pop();
  b.bind(IB.item);
}

/** A bow, a crossbow or a polearm slung across the back (the back bone's frame: +Y up, the back towards -Z, +X the left). */
function backWeapon(b: MeshBuilder, kind: HeldItem, tier: number): void {
  b.bind(IB.item);
  if (kind === 'longbow' || kind === 'shortbow') {
    // the stave on a sling, from over the left shoulder to the right hip, the string outermost
    const L = kind === 'longbow' ? 0.9 : 0.6, brace = kind === 'longbow' ? 0.15 : 0.13;
    b.push().translate(0, -0.12, -0.12).rotate(0, 0, -0.55);
    b.color(kind === 'longbow' ? 0xa47a44 : 0x6a4426).flag(MAT.wood);
    const N = 6;
    const pt = (k: number): [number, number] => [k * L, -(k * k) * brace * 0.55];
    for (const sgn of [1, -1]) for (let i = 0; i < N; i++) {
      const [y0, z0] = pt((sgn * i) / N), [y1, z1] = pt((sgn * (i + 1)) / N);
      const r0 = 0.018 * (1 - (i / N) * 0.55), r1 = 0.018 * (1 - ((i + 1) / N) * 0.55);
      b.tube(0, y0, z0, 0, y1, z1, r0, r1, 5, false);
    }
    (tier >= 3 ? b.color(GOLD).flag(MAT.gold) : b.color(LEATHER).flag(MAT.leather)).tube(0, -0.06, 0, 0, 0.06, 0, 0.022, 0.022, 6);
    const [ty, tz] = pt(1);
    b.color(0xe8e0c8).flag(MAT.cloth).tube(0, ty, tz, 0, -ty, tz, 0.003, 0.003, 3, false);
    b.pop();
    return;
  }
  if (kind === 'crossbow') {
    // stock up, the prod above the shoulders, the stock's top against the back
    b.push().translate(0.04, -0.3, -0.11).rotate(-Math.PI / 2, 0, 0).rotate(0, 0, 0.25);
    b.append(itemGeometry('crossbow', null, tier), TO_BACK);
    b.pop();
    return;
  }
  // a spear or a bill: on its sling, the head over the left shoulder
  b.push().translate(0, -0.05, -0.13).rotate(0, 0, -0.42).rotate(-Math.PI / 2, 0, 0).translate(0, 0, -0.55);
  b.append(itemGeometry(kind as Exclude<HeldItem, 'none'>, null, tier), TO_BACK);
  b.pop();
}

/** Back items are authored relative to the back bone (chest frame, origin at the middle of the upper back surface). */
export function backGeometry(kind: BackLook, look: CharacterLook, extra?: BackExtra): GeometryData {
  const b = new MeshBuilder();
  b.bind(IB.item);
  const tier = extra?.tier ?? 0;
  const sh = extra?.sheathed;
  if (sh && sh !== 'none') {
    const where = sheathPlace(sh);
    if (where === 'hip') hipWeapon(b, sh, look, tier);
    else if (where === 'back') backWeapon(b, sh, tier);
  }
  switch (kind) {
    case 'none': break;
    case 'quiver': {
      b.push().translate(-0.1, -0.08, -0.05).rotate(-0.15, 0, -0.45);
      b.color(LEATHER).flag(MAT.leather).loft([{ y: -0.32, rx: 0.055, rz: 0.045 }, { y: 0.26, rx: 0.06, rz: 0.05 }], { seg: 7, capStart: true });
      b.color(shade(LEATHER, 0.8)).loft([{ y: 0.2, rx: 0.062, rz: 0.052 }, { y: 0.26, rx: 0.064, rz: 0.054 }], { seg: 7 });
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9, r = 0.03;
        const x = Math.sin(a) * r, z = Math.cos(a) * r;
        b.color(WOOD_LIGHT).flag(MAT.wood).tube(x, 0.2, z, x * 1.3, 0.38, z * 1.3, 0.005, 0.005, 3, false);
        b.color(i % 2 ? 0xe9e1cf : 0x9a3a2a).flag(MAT.cloth).box(x * 1.3, 0.37, z * 1.3, 0.003, 0.06, 0.02);
      }
      b.pop();
      // strap across the chest
      b.color(LEATHER).flag(MAT.leather);
      break;
    }
    case 'shield': {
      const kindS: HeldItem = extra?.shield && isShield(extra.shield) ? extra.shield : look.heraldry ? 'shield_heater' : 'shield_round';
      // face (+X in shield space) points backwards (-Z); a kite hangs a little lower, its point at the small of the back
      b.push().translate(0, kindS === 'shield_kite' ? -0.06 : -0.1, -0.07 - (sh && sheathPlace(sh) === 'back' ? 0.03 : 0)).rotate(0, Math.PI / 2, 0);
      buildShield(b, kindS, look.heraldry, kindS === 'shield_round' ? 0x8a5a32 : 0x7a2a26, tier);
      b.pop();
      break;
    }
    case 'bundle':
      b.color(0x9a8a6a).flag(MAT.cloth).push().translate(0, 0.02, -0.08).rotate(0, 0, Math.PI / 2);
      b.loft([{ y: -0.22, rx: 0.09, rz: 0.09 }, { y: 0.22, rx: 0.09, rz: 0.09 }], { seg: 7, capStart: true, capEnd: true });
      b.color(LEATHER).loft([{ y: -0.12, rx: 0.095, rz: 0.095 }, { y: -0.09, rx: 0.095, rz: 0.095 }], { seg: 7 });
      b.loft([{ y: 0.09, rx: 0.095, rz: 0.095 }, { y: 0.12, rx: 0.095, rz: 0.095 }], { seg: 7 });
      b.pop();
      break;
    case 'pack':
      b.color(0x7a5a3a).flag(MAT.leather).box(0, -0.1, -0.09, 0.3, 0.36, 0.16, 0.95, 0.9);
      b.color(0x5a4028).box(0, 0.02, -0.17, 0.26, 0.12, 0.02);
      b.color(0x8a6a4a).flag(MAT.cloth).push().translate(0, 0.12, -0.09).rotate(0, 0, Math.PI / 2);
      b.loft([{ y: -0.17, rx: 0.06, rz: 0.06 }, { y: 0.17, rx: 0.06, rz: 0.06 }], { seg: 6, capStart: true, capEnd: true });
      b.pop();
      break;
  }
  return b.finish();
}

// ---------------------------------------------------------------- carried loads
/** Carry geometry is authored in the carry bone's frame (see animator for the per-load anchor). */
export function carryGeometry(kind: Exclude<CarryLook, 'none' | 'child'>): GeometryData {
  const b = new MeshBuilder();
  b.bind(IB.item);
  switch (kind) {
    case 'sack':
      b.color(0xc2aa7c).flag(MAT.cloth).push().rotate(0, 0, Math.PI / 2);
      b.loft([
        { y: -0.32, rx: 0.06, rz: 0.06 }, { y: -0.26, rx: 0.15, rz: 0.13 }, { y: 0.0, rx: 0.19, rz: 0.15 },
        { y: 0.22, rx: 0.16, rz: 0.13 }, { y: 0.3, rx: 0.05, rz: 0.05 },
      ], { seg: 8, capStart: true, capEnd: true });
      b.color(0x8a7550).loft([{ y: 0.29, rx: 0.052, rz: 0.052 }, { y: 0.34, rx: 0.05, rz: 0.05 }], { seg: 6 });
      b.pop();
      break;
    case 'deer': {
      // a buck across the shoulders (its length along x): the body slack, the legs brought together before him, the head hanging
      const hide = 0x8a5f3a, belly = 0xd8c6a4;
      b.color(hide).flag(MAT.cloth).push().rotate(0, 0, Math.PI / 2);
      b.loft([{ y: -0.42, rx: 0.07, rz: 0.08 }, { y: -0.28, rx: 0.13, rz: 0.13 }, { y: 0, rx: 0.12, rz: 0.13 }, { y: 0.26, rx: 0.13, rz: 0.14 }, { y: 0.42, rx: 0.07, rz: 0.08 }], { seg: 8, capStart: true, capEnd: true });
      b.pop();
      for (const [x, s] of [[0.3, 1], [0.36, 1], [-0.32, -1], [-0.38, -1]] as const) { b.color(hide).tube(x, -0.04, 0.06, x - s * 0.06, -0.34, 0.2, 0.04, 0.02, 5); b.color(0x2c2218).tube(x - s * 0.06, -0.34, 0.2, x - s * 0.07, -0.4, 0.21, 0.02, 0.018, 5); }
      b.color(hide).tube(0.4, 0, 0, 0.56, -0.14, 0.06, 0.065, 0.05, 6).tube(0.56, -0.14, 0.06, 0.6, -0.34, 0.1, 0.055, 0.028, 6);
      for (const s of [1, -1]) b.color(0xb79a6a).flag(MAT.wood).tube(0.58, -0.13, 0.06 + s * 0.04, 0.78, -0.1, 0.06 + s * 0.16, 0.014, 0.006, 4).tube(0.68, -0.115, 0.06 + s * 0.1, 0.72, 0.0, 0.06 + s * 0.14, 0.01, 0.004, 4);
      b.color(belly).flag(MAT.cloth).sphere(-0.46, 0.02, 0, 0.05, 0.06, 0.05, 5, 4);
      break;
    }
    case 'bundle_wood':
      for (let i = 0; i < 6; i++) {
        const row = i < 3 ? 0 : 1;
        const x = (i % 3 - 1) * 0.085 + row * 0.04, y = row * 0.075;
        b.color(i % 2 ? 0x6e4f33 : 0x7d5c3c).flag(MAT.wood).tube(x, y, -0.4, x, y, 0.4, 0.042, 0.04, 6);
        b.color(0xc8a676).loft([{ y: 0, rx: 0.036, rz: 0.036 }], { seg: 6 });
      }
      b.color(0x6a5a3a).flag(MAT.cloth).loft([{ y: 0.0, rx: 0.15, rz: 0.1, z: -0.2, x: 0.02 }, { y: 0.03, rx: 0.15, rz: 0.1, z: -0.2, x: 0.02 }], { seg: 8 });
      break;
    case 'sheaf':
      b.color(STRAW).flag(MAT.wood).loft([
        { y: -0.42, rx: 0.12, rz: 0.11 }, { y: -0.05, rx: 0.07, rz: 0.065 }, { y: 0.05, rx: 0.075, rz: 0.07 }, { y: 0.4, rx: 0.16, rz: 0.14 },
      ], { seg: 8, capStart: true, capEnd: true });
      b.color(0xb8963a).loft([{ y: 0.38, rx: 0.17, rz: 0.15 }, { y: 0.5, rx: 0.1, rz: 0.08 }], { seg: 8, capEnd: true });
      b.color(0x8a6a2a).loft([{ y: -0.02, rx: 0.08, rz: 0.075 }, { y: 0.03, rx: 0.08, rz: 0.075 }], { seg: 8 });
      break;
    case 'basket':
      b.color(WICKER).flag(MAT.wood);
      b.loft([{ y: -0.12, rx: 0.14, rz: 0.13 }, { y: 0.08, rx: 0.2, rz: 0.18 }, { y: 0.11, rx: 0.205, rz: 0.185 }], { seg: 10, capStart: true });
      b.color(shade(WICKER, 0.82)).loft([{ y: -0.02, rx: 0.175, rz: 0.16 }, { y: 0.02, rx: 0.185, rz: 0.168 }], { seg: 10 });
      // contents: apples/turnips
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3;
        b.color(i % 2 ? 0xb8402a : 0xd8c070).flag(MAT.glossy).sphere(Math.sin(a) * 0.09, 0.1, Math.cos(a) * 0.08, 0.05, 0.045, 0.05, 5, 3);
      }
      break;
    case 'barrel':
      b.color(0x8a6238).flag(MAT.wood).loft([
        { y: -0.3, rx: 0.17, rz: 0.17 }, { y: -0.12, rx: 0.205, rz: 0.205 }, { y: 0.12, rx: 0.205, rz: 0.205 }, { y: 0.3, rx: 0.17, rz: 0.17 },
      ], { seg: 10, capStart: true, capEnd: true });
      b.color(IRON).flag(MAT.steel);
      for (const y of [-0.24, 0.24]) b.loft([{ y: y - 0.02, rx: 0.188, rz: 0.188 }, { y: y + 0.02, rx: 0.19, rz: 0.19 }], { seg: 10 });
      break;
    case 'stone':
      b.color(0xa49d90).flag(MAT.cloth).box(0, 0, 0, 0.38, 0.24, 0.26, 0.92, 0.9);
      b.color(0x948d80).box(0.05, 0.13, 0.02, 0.2, 0.03, 0.18);
      break;
    case 'bucket':
      b.color(WOOD_LIGHT).flag(MAT.wood).push().translate(0, -0.3, 0);
      b.loft([{ y: -0.12, rx: 0.11, rz: 0.11 }, { y: 0.12, rx: 0.13, rz: 0.13 }], { seg: 8, capStart: true });
      b.color(IRON).flag(MAT.steel).loft([{ y: 0.07, rx: 0.128, rz: 0.128 }, { y: 0.09, rx: 0.13, rz: 0.13 }], { seg: 8 });
      b.color(0x5a7a8a).flag(MAT.glossy).loft([{ y: 0.08, rx: 0.12, rz: 0.12 }], { seg: 8, capStart: true });
      b.pop();
      b.color(IRON).flag(MAT.steel);
      b.tube(-0.13, -0.2, 0, 0, 0.0, 0, 0.006, 0.006, 4, false);
      b.tube(0, 0.0, 0, 0.13, -0.2, 0, 0.006, 0.006, 4, false);
      break;
  }
  return b.finish();
}

/** Implicit props for eat/drink: a bread roll and a cup, both in the right fist. */
export function propGeometry(): GeometryData {
  const b = new MeshBuilder();
  b.bind(IB.item);
  b.color(0xc08a4a).flag(MAT.cloth).sphere(0, 0.0, 0.05, 0.045, 0.04, 0.06, 6, 4);
  b.color(0xa06a32).sphere(0, 0.02, 0.05, 0.035, 0.025, 0.05, 5, 3);
  return b.finish();
}
export function cupGeometry(): GeometryData {
  const b = new MeshBuilder();
  b.bind(IB.item);
  b.color(WOOD_LIGHT).flag(MAT.wood).push().rotate(Math.PI / 2, 0, 0);
  b.loft([{ y: -0.05, rx: 0.033, rz: 0.033 }, { y: 0.05, rx: 0.04, rz: 0.04 }], { seg: 7, capStart: true });
  b.color(0x6a3a1a).flag(MAT.glossy).loft([{ y: 0.04, rx: 0.036, rz: 0.036 }], { seg: 7, capStart: true });
  b.pop();
  return b.finish();
}

/** The nocked arrow (bound to the arrow bone: origin at the nock, pointing +Z). */
export function arrowGeometry(): GeometryData {
  const b = new MeshBuilder();
  b.bind(IB.item);
  b.color(WOOD_LIGHT).flag(MAT.wood).tube(0, 0, 0, 0, 0, 0.74, 0.0055, 0.0055, 4, false);
  b.color(IRON).flag(MAT.steel).tube(0, 0, 0.74, 0, 0, 0.8, 0.011, 0.0, 4, false);
  b.color(0xe9e1cf).flag(MAT.cloth);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.push().rotate(0, 0, a);
    b.box(0, 0.012, 0.06, 0.002, 0.018, 0.09, 1, 0.6);
    b.pop();
  }
  return b.finish();
}
