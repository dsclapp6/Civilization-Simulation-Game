// Keyframed clips for every non-locomotion AnimState. Angles in degrees (see engine/affine.ts
// for axis conventions), root offsets in fractions of body height. Two-handed tools are
// animated "item first": the tool's frame is keyed (ip/ir) and both hands reach it by IK,
// which keeps hands glued to shafts and makes swings read clearly.
import { type Clip, type ClipSpec, type PoseSpec, compileClip, NEUTRAL, sampleClip } from './pose';
import { MOTIONS, sampleMotion } from './motions';

export interface ClipDef extends ClipSpec {
  /** Planted feet (ground frame, fractions of H): extra lateral width, z of left/right foot. */
  stance?: { w: number; zL: number; zR: number };
  /** Item-first frame space. */
  ispace?: 'ground' | 'chest';
  /** Snap to the ground using body probes (lying, kneeling, sitting). */
  ground?: boolean;
  /** Upper-body clip: legs come from the walk cycle when the character is moving. */
  walkable?: boolean;
  /** Off-hand IK onto two-handed weapons when the item has a second grip and the off hand is free. */
  ikLAuto?: boolean;
  /** Seated on a horse: the root follows the saddle. */
  riding?: boolean;
  /** Procedural extras handled by the animator. */
  special?: 'xbowAim' | 'couch' | 'bow' | 'talk' | 'eat' | 'seat';
}

const GUARD: PoseSpec = {
  ...NEUTRAL,
  r: [0, -0.03, 0],
  root: [3, -16, 0], spine: [5, 6, 0], chest: [4, 7, 0], neck: [0, 2, 0], head: [-3, 3, 0],
  uaR: [-40, 10, -16], faR: [-62, 0, 0], handR: [42, 0, 6],
  uaL: [-36, -16, 20], faL: [-78, 0, 0], handL: [0, 0, -10],
};
const GUARD_STANCE = { w: 0.05, zL: 0.12, zR: -0.1 };
/** The knife-fighter's guard (a thief's dagger): low and crouched, the point forward at the belly, the open hand out to check. */
const GUARD_KNIFE: PoseSpec = {
  ...NEUTRAL,
  r: [0, -0.06, 0],
  root: [8, -22, 0], spine: [10, 4, 0], chest: [6, 6, 0], neck: [-4, 4, 0], head: [-8, 8, 0],
  uaR: [-22, 4, -22], faR: [-84, 0, 0], handR: [62, 0, 4],
  uaL: [-52, -22, 16], faL: [-58, 0, 0], handL: [-10, 0, 0],
};
const KNIFE_STANCE = { w: 0.07, zL: 0.15, zR: -0.13 };

const RIDE: PoseSpec = {
  ...NEUTRAL,
  r: [0, 0, 0],
  root: [-4, 0, 0], spine: [4, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [-2, 0, 0],
  thL: [-44, 6, 33], shL: [40, 0, 0], ftL: [-12, 0, 0],
  thR: [-44, -6, -33], shR: [40, 0, 0], ftR: [-12, 0, 0],
  uaL: [-20, 0, 8], faL: [-62, 12, 0], handL: [14, 0, -8],
  uaR: [-20, 0, -8], faR: [-62, -12, 0], handR: [14, 0, 8],
  ch: { seat: 1 },
};

const KNEEL_BOTH: PoseSpec = {
  ...NEUTRAL,
  thL: [2, 0, 4], shL: [90, 0, 0], ftL: [60, 0, 0],
  thR: [2, 0, -4], shR: [90, 0, 0], ftR: [60, 0, 0],
};

const SPECS: Record<string, ClipDef> = {
  // ------------------------------------------------------------------ social
  talk: {
    dur: 3.2, loop: true, stance: { w: 0.01, zL: 0.02, zR: -0.02 }, special: 'talk', walkable: true,
    keys: [
      { t: 0, p: { uaR: [2, 0, -8], faR: [-22, 0, 0], handR: [0, 0, 6], head: [2, 6, 0], spine: [2, 0, 0] } },
      { t: 0.7, p: { uaR: [-28, 12, -18], faR: [-72, 0, 0], handR: [-15, -35, -10], head: [-2, 10, 2], chest: [0, -4, 0] } },
      { t: 1.15, p: { uaR: [-24, 6, -16], faR: [-60, 0, 0], handR: [-5, -30, -6], head: [4, 6, 0] } },
      { t: 1.5, p: { uaL: [-14, -6, 14], faL: [-55, 0, 0], handL: [-10, 30, 6], uaR: [-18, 4, -12], faR: [-48, 0, 0], head: [0, -6, 0] } },
      { t: 2.2, p: { uaL: [2, 0, 7], faL: [-14, 0, 0], handL: [0, 0, -4], head: [5, -2, 0], chest: [0, 2, 0] } },
      { t: 2.7, p: { uaR: [2, 0, -8], faR: [-22, 0, 0], handR: [0, 0, 6] } },
    ],
  },
  eat: {
    dur: 2.6, loop: true, stance: { w: 0.01, zL: 0.02, zR: -0.02 }, special: 'eat', walkable: true,
    base: { ...NEUTRAL, uaR: [-14, 18, -6], faR: [-96, 0, 0], uaL: [-8, -12, 8], faL: [-78, 0, 0], ch: { prop: 1 } },
    keys: [
      { t: 0, p: { head: [4, 0, 0] } },
      { t: 0.65, p: { uaR: [-30, 34, -14], faR: [-138, 0, 0], handR: [-28, 0, 0], head: [10, 0, 0] } },
      { t: 0.95, p: { uaR: [-28, 32, -14], faR: [-132, 0, 0] } },
      { t: 1.4, p: { uaR: [-14, 18, -6], faR: [-96, 0, 0], handR: [0, 0, 0], head: [2, 4, 0] } },
    ],
  },
  drink: {
    dur: 3.0, loop: true, stance: { w: 0.01, zL: 0.02, zR: -0.02 }, walkable: true,
    base: { ...NEUTRAL, uaR: [-18, 16, -10], faR: [-100, 0, 0], handR: [18, 0, 0], ch: { prop2: 1 } },
    keys: [
      { t: 0, p: { head: [2, 0, 0] } },
      { t: 0.8, p: { uaR: [-52, 22, -18], faR: [-124, 0, 0], handR: [-30, 0, 0], head: [-16, 0, 0], neck: [-8, 0, 0] } },
      { t: 1.9, p: { uaR: [-56, 22, -18], faR: [-126, 0, 0], handR: [-42, 0, 0], head: [-22, 0, 0] } },
      { t: 2.4, p: { uaR: [-18, 16, -10], faR: [-100, 0, 0], handR: [18, 0, 0], head: [2, 0, 0], neck: [0, 0, 0] } },
    ],
  },
  // the hand goes to the pouch on the hip, comes up with it, and he eats, drinks or winds a strip of linen round his arm
  pouch_eat: {
    dur: 2.5, loop: false, stance: { w: 0.01, zL: 0.02, zR: -0.02 }, special: 'eat', walkable: true,
    base: { ...NEUTRAL, ch: { prop: 0 } },
    keys: [
      { t: 0, p: {} },
      { t: 0.32, p: { uaR: [26, 6, -20], faR: [-70, 0, 0], handR: [-10, 0, 24], spine: [5, -10, -3], head: [16, -18, 0], ch: { prop: 0 } } },
      { t: 0.52, p: { uaR: [22, 8, -18], faR: [-78, 0, 0], handR: [-14, 0, 20], spine: [5, -10, -3], head: [16, -18, 0], ch: { prop: 1 } } },
      { t: 0.95, p: { uaR: [-34, 34, -14], faR: [-138, 0, 0], handR: [-28, 0, 0], spine: [2, 0, 0], head: [10, 0, 0], ch: { prop: 1 } } },
      { t: 1.25, p: { uaR: [-24, 28, -12], faR: [-116, 0, 0], handR: [-10, 0, 0], head: [2, 4, 0], ch: { prop: 1 } } },
      { t: 1.6, p: { uaR: [-36, 34, -14], faR: [-140, 0, 0], handR: [-28, 0, 0], head: [10, 0, 0], ch: { prop: 1 } } },
      { t: 1.9, p: { uaR: [-20, 22, -10], faR: [-104, 0, 0], handR: [0, 0, 0], head: [2, 0, 0], ch: { prop: 0 } } },
      { t: 2.5, p: { ...NEUTRAL, ch: { prop: 0 } } },
    ],
  },
  pouch_drink: {
    dur: 2.6, loop: false, stance: { w: 0.01, zL: 0.02, zR: -0.02 }, walkable: true,
    base: { ...NEUTRAL, ch: { prop2: 0 } },
    keys: [
      { t: 0, p: {} },
      { t: 0.32, p: { uaR: [26, 6, -20], faR: [-70, 0, 0], handR: [-10, 0, 24], spine: [5, -10, -3], head: [16, -18, 0], ch: { prop2: 0 } } },
      { t: 0.52, p: { uaR: [18, 8, -18], faR: [-84, 0, 0], handR: [10, 0, 10], spine: [4, -8, -3], head: [12, -14, 0], ch: { prop2: 1 } } },
      { t: 1.0, p: { uaR: [-52, 22, -18], faR: [-124, 0, 0], handR: [-30, 0, 0], spine: [0, 0, 0], head: [-16, 0, 0], neck: [-8, 0, 0], ch: { prop2: 1 } } },
      { t: 1.75, p: { uaR: [-56, 22, -18], faR: [-126, 0, 0], handR: [-42, 0, 0], head: [-22, 0, 0], neck: [-8, 0, 0], ch: { prop2: 1 } } },
      { t: 2.1, p: { uaR: [-14, 14, -10], faR: [-84, 0, 0], handR: [10, 0, 0], head: [0, 0, 0], neck: [0, 0, 0], ch: { prop2: 0 } } },
      { t: 2.6, p: { ...NEUTRAL, ch: { prop2: 0 } } },
    ],
  },
  pouch_bind: {
    dur: 2.6, loop: false, stance: { w: 0.01, zL: 0.02, zR: -0.02 }, walkable: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.32, p: { uaR: [26, 6, -20], faR: [-70, 0, 0], handR: [-10, 0, 24], spine: [5, -10, -3], head: [16, -18, 0] } },
      // the hurt arm held out before him, and the strip wound round it three times
      { t: 0.75, p: { uaL: [-34, -26, 10], faL: [-88, 0, 0], uaR: [-30, 40, -8], faR: [-92, 0, 0], handR: [0, 0, 0], spine: [6, 4, 0], head: [22, 10, 0] } },
      { t: 0.98, p: { uaR: [-46, 40, -8], faR: [-104, 0, 0], handR: [-24, 0, 10] } },
      { t: 1.2, p: { uaR: [-28, 46, -4], faR: [-84, 0, 0], handR: [16, 0, -10] } },
      { t: 1.43, p: { uaR: [-46, 40, -8], faR: [-104, 0, 0], handR: [-24, 0, 10] } },
      { t: 1.65, p: { uaR: [-28, 46, -4], faR: [-84, 0, 0], handR: [16, 0, -10] } },
      { t: 1.9, p: { uaR: [-44, 40, -8], faR: [-100, 0, 0], handR: [-24, 0, 10] } },
      { t: 2.1, p: { uaL: [-34, -26, 10], faL: [-88, 0, 0], uaR: [-34, 22, -14], faR: [-74, 0, 0], handR: [0, 0, 0], head: [16, 8, 0] } },
      { t: 2.6, p: { ...NEUTRAL } },
    ],
  },
  pray: {
    dur: 4, loop: true, ground: true,
    base: { ...KNEEL_BOTH, spine: [6, 0, 0], chest: [4, 0, 0], neck: [10, 0, 0], head: [20, 0, 0],
      uaL: [-24, -34, 6], faL: [-106, 0, 0], handL: [-4, 0, -18], uaR: [-24, 34, -6], faR: [-106, 0, 0], handR: [-4, 0, 18] },
    keys: [
      { t: 0, p: { head: [20, 0, 0] } },
      { t: 2, p: { head: [26, 0, 0], chest: [6, 0, 0] } },
    ],
  },
  kneel: {
    dur: 4, loop: true, ground: true,
    base: {
      ...NEUTRAL,
      thL: [2, 0, 5], shL: [90, 0, 0], ftL: [55, 0, 0],
      thR: [-86, 0, -6], shR: [88, 0, 0], ftR: [0, 0, 0],
      spine: [8, 0, 0], chest: [5, 0, 0], head: [12, 0, 0],
      uaR: [-38, 0, -12], faR: [-52, 0, 0], uaL: [-8, 0, 10], faL: [-38, 0, 0],
    },
    keys: [{ t: 0, p: { head: [12, 0, 0] } }, { t: 2, p: { head: [16, 4, 0], chest: [6, 0, 0] } }],
  },
  wave: {
    dur: 1.6, loop: true, stance: { w: 0.01, zL: 0.02, zR: -0.02 }, walkable: true,
    base: { ...NEUTRAL, uaR: [-24, -10, -128], faR: [-42, 0, 0], handR: [0, -20, 0], head: [-4, -10, 0], ch: { mouth: 0.3 } },
    keys: [
      { t: 0, p: { faR: [-42, 24, 0], handR: [0, -10, 10] } },
      { t: 0.4, p: { faR: [-48, -22, 0], handR: [0, -30, -10] } },
      { t: 0.8, p: { faR: [-42, 24, 0], handR: [0, -10, 10] } },
      { t: 1.2, p: { faR: [-48, -22, 0], handR: [0, -30, -10] } },
    ],
  },
  sit_ground: {
    dur: 5, loop: true, ground: true,
    base: {
      ...NEUTRAL,
      thL: [-78, 14, 20], shL: [118, 0, 0], ftL: [-6, 0, 0],
      thR: [-78, -14, -20], shR: [118, 0, 0], ftR: [-6, 0, 0],
      root: [-6, 0, 0], spine: [12, 0, 0], chest: [6, 0, 0], head: [4, 0, 0],
      uaL: [-38, -10, 12], faL: [-58, 0, 0], uaR: [-38, 10, -12], faR: [-58, 0, 0],
    },
    keys: [{ t: 0, p: { chest: [6, 0, 0] } }, { t: 2.5, p: { chest: [8, 0, 0], head: [6, 6, 0] } }],
  },
  sit_seat: {
    dur: 5, loop: true, special: 'seat',
    base: {
      ...NEUTRAL,
      thL: [-88, 8, 6], shL: [90, 0, 0], ftL: [-2, 0, 0],
      thR: [-88, -8, -6], shR: [90, 0, 0], ftR: [-2, 0, 0],
      spine: [6, 0, 0], chest: [2, 0, 0], head: [4, 0, 0],
      uaL: [-8, -8, 8], faL: [-62, 8, 0], handL: [20, 0, 0], uaR: [-8, 8, -8], faR: [-62, -8, 0], handR: [20, 0, 0],
    },
    keys: [{ t: 0, p: { chest: [-2, 0, 0] } }, { t: 2.5, p: { chest: [0, 0, 0], head: [4, -8, 0] } }],
  },
  sleep: {
    dur: 5, loop: true, ground: true,
    base: {
      ...NEUTRAL,
      root: [0, 0, 86], spine: [18, 0, 0], chest: [10, 0, 0], neck: [10, 0, 0], head: [4, 0, -12],
      thL: [-58, 0, 2], shL: [82, 0, 0], thR: [-46, 0, -2], shR: [76, 0, 0], ftL: [20, 0, 0], ftR: [20, 0, 0],
      uaL: [-56, 0, 14], faL: [-72, 0, 0], uaR: [-84, 0, -12], faR: [-96, 0, 0],
    },
    keys: [{ t: 0, p: { chest: [10, 0, 0] } }, { t: 2.5, p: { chest: [13, 0, 0] } }],
  },
  dead_back: {
    dur: 1, loop: true, ground: true,
    base: {
      ...NEUTRAL,
      root: [-89, 0, 0], spine: [-2, 0, 0], chest: [-2, 0, 0], neck: [-4, 0, 0], head: [0, 34, 6],
      uaL: [-6, 0, 74], faL: [-24, 0, 0], handL: [0, 0, -20], uaR: [-28, 0, -52], faR: [-44, 0, 0],
      thL: [-6, 0, 11], shL: [6, 0, 0], thR: [-26, 0, -5], shR: [34, 0, 0], ftL: [30, 0, 0], ftR: [20, 0, 0],
    },
    keys: [{ t: 0, p: { head: [0, 34, 6] } }],
  },
  dead_front: {
    dur: 1, loop: true, ground: true,
    base: {
      ...NEUTRAL,
      root: [89, 0, 0], spine: [-4, 0, 0], chest: [-4, 0, 0], neck: [-14, 0, 0], head: [-18, -70, 0],
      uaL: [-150, 0, 28], faL: [-30, 0, 0], uaR: [12, 0, -24], faR: [-12, 0, 0],
      thL: [-10, 0, 6], shL: [20, 0, 0], thR: [4, 0, -10], shR: [8, 0, 0], ftL: [60, 0, 0], ftR: [60, 0, 0],
    },
    keys: [{ t: 0, p: { head: [-18, -70, 0] } }],
  },
  // ------------------------------------------------------------------ reactions
  hit: {
    dur: 0.5, loop: false, stance: { w: 0.03, zL: 0.06, zR: -0.05 },
    keys: [
      { t: 0, p: { ...NEUTRAL } },
      { t: 0.07, p: { spine: [-9, 12, 0], chest: [-12, 6, 0], head: [-18, 12, 0], uaL: [-30, 0, 34], uaR: [-24, 0, -32], faL: [-50, 0, 0], faR: [-50, 0, 0], r: [0, -0.012, -0.02] } },
      { t: 0.24, p: { spine: [-3, 5, 0], chest: [-4, 3, 0], head: [-6, 4, 0], uaL: [-12, 0, 16], uaR: [-10, 0, -16], r: [0, -0.008, -0.01] } },
      { t: 0.5, p: { ...NEUTRAL, spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], r: [0, 0, 0] } },
    ],
  },
  stagger: {
    dur: 1.0, loop: false,
    keys: [
      { t: 0, p: { ...NEUTRAL } },
      { t: 0.15, p: { r: [0, -0.03, -0.05], spine: [-16, 6, 0], chest: [-6, 0, 0], head: [-10, 0, 0], uaL: [-40, 0, 55], uaR: [-30, 0, -50], faL: [-30, 0, 0], faR: [-30, 0, 0], thR: [22, 0, -4], shR: [40, 0, 0], thL: [-12, 0, 4], shL: [12, 0, 0] } },
      { t: 0.42, p: { r: [0, -0.05, -0.08], spine: [-6, -4, 0], thL: [18, 0, 4], shL: [34, 0, 0], thR: [-14, 0, -4], shR: [18, 0, 0], uaL: [-20, 0, 35], uaR: [-20, 0, -35] } },
      { t: 0.7, p: { r: [0, -0.02, -0.03], spine: [6, 0, 0], thL: [-4, 0, 2], shL: [10, 0, 0], thR: [0, 0, -2], shR: [8, 0, 0] } },
      { t: 1.0, p: { ...NEUTRAL, r: [0, 0, 0], spine: [2, 0, 0], chest: [0, 0, 0], head: [0, 0, 0] } },
    ],
  },
  fall_back: {
    dur: 1.25, loop: false, ground: true,
    keys: [
      { t: 0, p: { ...NEUTRAL } },
      { t: 0.18, p: { thL: [-24, 0, 4], shL: [44, 0, 0], thR: [-20, 0, -4], shR: [40, 0, 0], spine: [-10, 0, 0], head: [-12, 0, 0], uaL: [-50, 0, 40], uaR: [-62, 0, -34], faL: [-30, 0, 0], faR: [-40, 0, 0] } },
      { t: 0.5, p: { root: [-38, 0, 0], thL: [-40, 0, 6], shL: [55, 0, 0], thR: [-34, 0, -6], shR: [50, 0, 0], uaL: [-70, 0, 55], uaR: [-80, 0, -50] } },
      { t: 0.78, p: { root: [-92, 0, 0], spine: [-6, 0, 0], head: [-22, 10, 0], thL: [-14, 0, 9], shL: [20, 0, 0], thR: [-28, 0, -5], shR: [36, 0, 0], uaL: [-30, 0, 70], uaR: [-40, 0, -60] } },
      { t: 0.95, p: { root: [-84, 0, 0], head: [8, 26, 4], spine: [-1, 0, 0] } },
      { t: 1.25, p: { root: [-89, 0, 0], spine: [-2, 0, 0], chest: [-2, 0, 0], neck: [-4, 0, 0], head: [0, 34, 6],
        uaL: [-6, 0, 74], faL: [-24, 0, 0], handL: [0, 0, -20], uaR: [-28, 0, -52], faR: [-44, 0, 0],
        thL: [-6, 0, 11], shL: [6, 0, 0], thR: [-26, 0, -5], shR: [34, 0, 0], ftL: [30, 0, 0], ftR: [20, 0, 0] } },
    ],
  },
  fall_front: {
    dur: 1.2, loop: false, ground: true,
    keys: [
      { t: 0, p: { ...NEUTRAL } },
      { t: 0.2, p: { thL: [-30, 0, 4], shL: [60, 0, 0], thR: [-26, 0, -4], shR: [56, 0, 0], spine: [16, 0, 0], head: [-10, 0, 0], uaL: [-40, 0, 20], uaR: [-30, 0, -20] } },
      { t: 0.55, p: { root: [45, 0, 0], thL: [-40, 0, 6], shL: [80, 0, 0], thR: [-20, 0, -6], shR: [60, 0, 0], uaL: [-90, 0, 15], uaR: [-85, 0, -15], faL: [-20, 0, 0], faR: [-20, 0, 0] } },
      { t: 0.82, p: { root: [92, 0, 0], spine: [-8, 0, 0], neck: [-16, 0, 0], head: [-16, -30, 0], uaL: [-130, 0, 25], uaR: [-40, 0, -30], thL: [-10, 0, 6], shL: [24, 0, 0], thR: [4, 0, -8], shR: [10, 0, 0] } },
      { t: 1.2, p: { root: [89, 0, 0], spine: [-4, 0, 0], chest: [-4, 0, 0], neck: [-14, 0, 0], head: [-18, -70, 0],
        uaL: [-150, 0, 28], faL: [-30, 0, 0], uaR: [12, 0, -24], faR: [-12, 0, 0],
        thL: [-10, 0, 6], shL: [20, 0, 0], thR: [4, 0, -10], shR: [8, 0, 0], ftL: [60, 0, 0], ftR: [60, 0, 0] } },
    ],
  },
  // ------------------------------------------------------------------ combat
  attack_slash: {
    dur: 1.1, loop: true, stance: GUARD_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.3, p: { root: [3, -32, 0], spine: [0, -14, 0], chest: [-4, -26, 0], uaR: [-118, -50, -38], faR: [-72, 0, 0], handR: [-46, 0, -40], head: [-4, 20, 0], r: [0, -0.025, -0.01] } },
      { t: 0.41, p: { root: [5, -6, 0], spine: [6, 2, 0], chest: [4, 8, 0], uaR: [-84, 18, -30], faR: [-28, 0, 0], handR: [18, 0, 36], r: [0, -0.04, 0.03], head: [0, 2, 0] } },
      { t: 0.5, p: { root: [6, 10, 0], spine: [10, 10, 0], chest: [8, 28, 0], uaR: [-58, 62, -16], faR: [-16, 0, 0], handR: [52, 0, 48], r: [0, -0.05, 0.045], head: [2, -10, 0] } },
      { t: 0.68, p: { chest: [8, 30, 0], uaR: [-54, 64, -16], handR: [56, 0, 50] } },
      { t: 1.1, p: { ...GUARD } },
    ],
  },
  attack_overhead: {
    dur: 1.1, loop: true, stance: GUARD_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.36, p: { spine: [-4, 2, 0], chest: [-8, 4, 0], uaR: [-166, 0, -22], faR: [-64, 0, 0], handR: [-30, 0, 0], head: [-8, 0, 0], r: [0, -0.02, -0.01] } },
      { t: 0.5, p: { spine: [20, 4, 0], chest: [12, 6, 0], uaR: [-56, 10, -10], faR: [-10, 0, 0], handR: [62, 0, 0], r: [0, -0.06, 0.04], head: [8, 0, 0] } },
      { t: 0.66, p: { spine: [24, 4, 0], uaR: [-44, 8, -8], faR: [-8, 0, 0], handR: [72, 0, 0] } },
      { t: 1.1, p: { ...GUARD } },
    ],
  },
  attack_thrust: {
    dur: 0.9, loop: true, stance: GUARD_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.25, p: { root: [2, -28, 0], chest: [0, -18, 0], uaR: [-24, -14, -26], faR: [-108, 0, 0], handR: [18, 0, 0], r: [0, -0.04, -0.03] } },
      { t: 0.4, p: { root: [6, -4, 0], spine: [10, 6, 0], chest: [6, 12, 0], uaR: [-86, 14, -8], faR: [-6, 0, 0], handR: [86, 0, 0], r: [0, -0.06, 0.07] } },
      { t: 0.55, p: { uaR: [-82, 12, -8], faR: [-10, 0, 0] } },
      { t: 0.9, p: { ...GUARD } },
    ],
  },
  // ---- the chain of blows (hero pass, combos): each key has variants with the same length and the same moment of impact
  // (slash 0.45, overhead 0.5, thrust 0.4 of the clip), so the fight's timing (arena.clipTime) holds for all of them.
  // A backhand: from the left shoulder across and up to the right, the body unwinding the other way.
  attack_slash_1: {
    dur: 1.1, loop: true, stance: GUARD_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.3, p: { root: [3, 22, 0], spine: [0, 10, 0], chest: [-2, 26, 0], uaR: [-60, 50, -4], faR: [-120, 0, 0], handR: [20, 60, 0], head: [-4, -14, 0], r: [0, -0.03, -0.01] } },
      { t: 0.38, p: { root: [4, 14, 0], spine: [3, 6, 0], chest: [1, 12, 0], uaR: [-76, 30, -16], faR: [-70, 0, 0], handR: [62, 52, 0], r: [0, -0.035, 0.015] } },
      { t: 0.44, p: { root: [5, 4, 0], spine: [6, 2, 0], chest: [4, -4, 0], uaR: [-84, 0, -30], faR: [-24, 0, 0], handR: [80, 30, 0], r: [0, -0.04, 0.03], head: [0, 0, 0] } },
      { t: 0.53, p: { root: [5, -14, 0], spine: [8, -8, 0], chest: [6, -30, 0], uaR: [-64, -58, -34], faR: [-16, 0, 0], handR: [52, 0, -50], r: [0, -0.045, 0.04], head: [2, 12, 0] } },
      { t: 0.7, p: { chest: [6, -32, 0], uaR: [-60, -62, -34], handR: [56, 0, -52] } },
      { t: 1.1, p: { ...GUARD } },
    ],
  },
  // The finisher: a full-bodied diagonal cut from high over the right shoulder down through the left hip, with a step in.
  attack_slash_2: {
    dur: 1.1, loop: true, stance: { w: 0.06, zL: 0.17, zR: -0.12 }, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.32, p: { root: [0, -38, 0], spine: [-6, -12, 0], chest: [-10, -24, 0], uaR: [-158, -28, -30], faR: [-72, 0, 0], handR: [-40, 0, -18], head: [-6, 20, 0], r: [0, -0.02, -0.03] } },
      { t: 0.45, p: { root: [8, 0, 0], spine: [14, 6, 0], chest: [10, 12, 0], uaR: [-84, 28, -18], faR: [-12, 0, 0], handR: [40, 0, 30], r: [0, -0.07, 0.06], head: [0, 0, 0] } },
      { t: 0.56, p: { root: [8, 18, 0], spine: [14, 14, 0], chest: [10, 26, 0], uaR: [-40, 54, -6], faR: [-8, 0, 0], handR: [62, 0, 44], r: [0, -0.065, 0.06], head: [4, -12, 0] } },
      { t: 0.74, p: { spine: [12, 14, 0], uaR: [-38, 56, -6], handR: [64, 0, 46] } },
      { t: 1.1, p: { ...GUARD } },
    ],
  },
  // A cut from above on the other diagonal: up over the left shoulder, down to the right.
  attack_overhead_1: {
    dur: 1.1, loop: true, stance: GUARD_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.36, p: { root: [0, 16, 0], spine: [-4, 8, 0], chest: [-8, 18, 0], uaR: [-152, 38, -8], faR: [-92, 0, 0], handR: [-30, 0, 48], head: [-8, -8, 0], r: [0, -0.02, -0.01] } },
      { t: 0.5, p: { root: [4, -6, 0], spine: [18, -4, 0], chest: [12, -10, 0], uaR: [-62, -10, -20], faR: [-10, 0, 0], handR: [60, 0, -22], r: [0, -0.06, 0.04], head: [8, 4, 0] } },
      { t: 0.66, p: { spine: [22, -8, 0], chest: [10, -18, 0], uaR: [-40, -30, -24], faR: [-8, 0, 0], handR: [70, 0, -34] } },
      { t: 1.1, p: { ...GUARD } },
    ],
  },
  // The cutthroat's stab under the ribs: a duck and a step in, the knife from the hip upward, the open hand pinning the foe.
  attack_thrust_1: {
    dur: 0.9, loop: true, stance: KNIFE_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.22, p: { root: [6, -20, 0], spine: [10, -8, 0], chest: [4, -14, 0], uaR: [8, -10, -22], faR: [-104, 0, 0], handR: [34, 0, 0], uaL: [-62, -12, 12], faL: [-40, 0, 0], handL: [-10, 0, 0], head: [-6, 10, 0], r: [0, -0.07, -0.03] } },
      { t: 0.4, p: { root: [10, 6, 0], spine: [13, 8, 0], chest: [6, 10, 0], uaR: [-62, 8, -10], faR: [-16, 0, 0], handR: [66, 0, 0], uaL: [-42, -20, 26], faL: [-92, 0, 0], r: [0, -0.085, 0.075], head: [-10, 0, 0] } },
      { t: 0.54, p: { uaR: [-60, 8, -10], handR: [66, 34, 0], r: [0, -0.085, 0.08] } },
      { t: 0.9, p: { ...GUARD } },
    ],
  },
  // A rising stab at the throat from low: chambered by the hip, driven up past the foe's guard, the free arm swung back.
  attack_thrust_2: {
    dur: 0.9, loop: true, stance: GUARD_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.24, p: { root: [2, -26, 0], spine: [6, -8, 0], chest: [2, -16, 0], uaR: [12, -18, -26], faR: [-78, 0, 0], handR: [-6, 0, 0], head: [-4, 14, 0], r: [0, -0.06, -0.02] } },
      { t: 0.4, p: { root: [4, 8, 0], spine: [4, 8, 0], chest: [-6, 14, 0], uaR: [-114, 10, -10], faR: [-8, 0, 0], handR: [72, 0, 0], uaL: [-6, 0, 34], faL: [-30, 0, 0], r: [0, -0.02, 0.08], head: [-10, 0, 0] } },
      { t: 0.55, p: { uaR: [-110, 10, -10], faR: [-10, 0, 0], r: [0, -0.02, 0.075] } },
      { t: 0.9, p: { ...GUARD } },
    ],
  },
  // ---- the guard held between blows (the fight's stance): the weapon before the body, weight low, a slow breath and shift
  guard_stance: {
    dur: 2.6, loop: true, stance: GUARD_STANCE, base: GUARD, ikLAuto: true,
    keys: [
      { t: 0, p: {} },
      { t: 1.3, p: { chest: [5, 9, 0], uaR: [-43, 11, -16], handR: [44, 0, 8], r: [0, -0.036, 0.004] } },
    ],
  },
  guard_knife: {
    dur: 2.2, loop: true, stance: KNIFE_STANCE, base: GUARD_KNIFE,
    keys: [
      { t: 0, p: {} },
      { t: 0.55, p: { root: [8, -26, 0], handR: [60, 8, 4], r: [0.006, -0.062, 0] } },
      { t: 1.1, p: { root: [8, -20, 0], uaL: [-56, -24, 16], r: [0, -0.06, 0.004] } },
      { t: 1.65, p: { root: [8, -18, 0], handR: [64, -6, 4], r: [-0.006, -0.058, 0] } },
    ],
  },
  // between blows the shield hangs at his side, the boards along the thigh: it covers him only when he brings it up (block_shield)
  guard_low: {
    dur: 2.6, loop: true, stance: GUARD_STANCE,
    base: { ...GUARD, uaL: [4, -6, 20], faL: [-26, 34, 0], handL: [0, 0, 0] },
    keys: [
      { t: 0, p: {} },
      { t: 1.3, p: { chest: [5, 9, 0], uaR: [-43, 11, -16], handR: [44, 0, 8], uaL: [2, -6, 21], r: [0, -0.036, 0.004] } },
    ],
  },
  // ------------------------------------------------------------------ out of the sheath and home again (the player: controller.ts)
  // the off hand holds the scabbard's throat, the hand crosses the body to the hilt, and the blade is drawn up and across into the guard
  draw_hip: {
    dur: 0.95, loop: false, stance: GUARD_STANCE, walkable: true,
    keys: [
      { t: 0, p: {} },
      // he looks down; the left hand tips the scabbard forward, the right crosses to the hilt
      { t: 0.28, p: { chest: [11, 18, 0], spine: [9, 8, 0], head: [16, 16, 0], uaR: [-28, 26, 28], faR: [-16, 20, 0], handR: [16, 0, 0], uaL: [12, 0, 4], faL: [-28, -10, 0] } },
      { t: 0.4, p: { chest: [11, 20, 0], spine: [9, 8, 0], head: [14, 14, 0], uaR: [-32, 28, 28], faR: [-20, 20, 0], handR: [118, 0, 0], uaL: [16, 0, 4], faL: [-26, -10, 0] } },
      { t: 0.52, p: { chest: [6, 8, 0], spine: [4, 2, 0], head: [6, 6, 0], uaR: [-62, 34, 12], faR: [-70, 14, 0], handR: [112, 0, 0], uaL: [16, 0, 8], faL: [-24, -6, 0] } },
      // drawn up and across the body to the arm's whole length, the scabbard pushed back
      { t: 0.68, p: { chest: [0, -8, 0], spine: [1, -4, 0], head: [-2, 0, 0], uaR: [-104, 20, -26], faR: [-46, 0, 0], handR: [4, 0, 0], uaL: [16, 0, 16], faL: [-40, 18, 0] } },
      { t: 0.8, p: { chest: [3, 2, 0], uaR: [-70, 6, -34], faR: [-44, 0, 0], handR: [30, 0, 4], uaL: [-6, -4, 18], faL: [-46, 4, 0] } },
      { t: 0.95, p: { ...GUARD, uaL: [-10, -8, 16], faL: [-50, 0, 0] } },
    ],
  },
  // the same, and then the shield: the left hand goes up to the strap on the shoulder, hauls it round off the back, and the arm goes through
  draw_hip_shield: {
    dur: 1.6, loop: false, stance: GUARD_STANCE, walkable: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.28, p: { chest: [11, 18, 0], spine: [9, 8, 0], head: [16, 16, 0], uaR: [-28, 26, 28], faR: [-16, 20, 0], handR: [16, 0, 0], uaL: [12, 0, 4], faL: [-28, -10, 0] } },
      { t: 0.4, p: { chest: [11, 20, 0], spine: [9, 8, 0], head: [14, 14, 0], uaR: [-32, 28, 28], faR: [-20, 20, 0], handR: [118, 0, 0], uaL: [16, 0, 4], faL: [-26, -10, 0] } },
      { t: 0.52, p: { chest: [6, 8, 0], spine: [4, 2, 0], head: [6, 6, 0], uaR: [-62, 34, 12], faR: [-70, 14, 0], handR: [112, 0, 0], uaL: [16, 0, 8], faL: [-24, -6, 0] } },
      { t: 0.68, p: { chest: [0, -8, 0], spine: [1, -4, 0], head: [-2, 0, 0], uaR: [-104, 20, -26], faR: [-46, 0, 0], handR: [4, 0, 0], uaL: [2, -10, 14], faL: [-70, 10, 0] } },
      // (the shield: he reaches behind his left side for it, brings it round, and the arm is through the straps)
      { t: 0.92, p: { chest: [3, 26, 0], spine: [3, 8, 0], head: [6, 24, 0], uaR: [-34, 4, -28], faR: [-52, 0, 0], handR: [36, 0, 4], uaL: [50, -10, 24], faL: [-74, 0, 0] } },
      { t: 1.08, p: { chest: [4, 20, 0], head: [6, 18, 0], uaL: [34, 0, 42], faL: [-62, 20, 0] } },
      { t: 1.24, p: { chest: [5, 10, 0], head: [0, 8, 0], uaL: [-20, 8, 50], faL: [-58, 20, 0], uaR: [-36, 8, -20], faR: [-60, 0, 0], handR: [40, 0, 6] } },
      { t: 1.4, p: { chest: [5, 4, 0], head: [-4, 4, 0], uaL: [-50, -26, 18], faL: [-86, 0, 0] } },
      { t: 1.6, p: { ...GUARD } },
    ],
  },
  sheathe_hip: {
    dur: 1.0, loop: false, stance: GUARD_STANCE, walkable: true,
    base: { ...GUARD, uaL: [-10, -8, 16], faL: [-50, 0, 0] },
    keys: [
      { t: 0, p: {} },
      // the point brought back over to the throat of the scabbard, which the left hand holds up to it, and sent home
      { t: 0.34, p: { chest: [4, 4, 0], spine: [4, 4, 0], head: [14, 14, 0], uaR: [-86, 26, 0], faR: [-76, 8, 0], handR: [80, 0, 0], uaL: [12, 0, 6], faL: [-28, -10, 0] } },
      { t: 0.5, p: { chest: [6, 10, 0], spine: [5, 4, 0], head: [16, 16, 0], uaR: [-62, 34, 12], faR: [-70, 14, 0], handR: [114, 0, 0], uaL: [14, 0, 5], faL: [-26, -10, 0] } },
      { t: 0.68, p: { chest: [11, 20, 0], spine: [9, 8, 0], head: [14, 12, 0], uaR: [-32, 28, 28], faR: [-20, 20, 0], handR: [104, 0, 0], uaL: [16, 0, 4], faL: [-26, -10, 0] } },
      { t: 1.0, p: { ...NEUTRAL } },
    ],
  },
  sheathe_hip_shield: {
    dur: 1.6, loop: false, stance: GUARD_STANCE, walkable: true, base: GUARD,
    keys: [
      { t: 0, p: {} },
      // the shield first: swung up over the shoulder onto the back
      { t: 0.24, p: { chest: [5, 10, 0], uaL: [-20, 8, 50], faL: [-58, 20, 0], uaR: [-30, 6, -24], faR: [-54, 0, 0], handR: [40, 0, 4] } },
      { t: 0.44, p: { chest: [4, 20, 0], head: [6, 18, 0], uaL: [34, 0, 42], faL: [-62, 20, 0] } },
      { t: 0.6, p: { chest: [3, 26, 0], head: [6, 22, 0], uaL: [50, -10, 24], faL: [-74, 0, 0] } },
      { t: 0.94, p: { chest: [4, 4, 0], spine: [4, 4, 0], head: [14, 14, 0], uaR: [-86, 26, 0], faR: [-76, 8, 0], handR: [80, 0, 0], uaL: [12, 0, 6], faL: [-28, -10, 0] } },
      { t: 1.1, p: { chest: [6, 10, 0], spine: [5, 4, 0], head: [16, 16, 0], uaR: [-62, 34, 12], faR: [-70, 14, 0], handR: [114, 0, 0], uaL: [14, 0, 5], faL: [-26, -10, 0] } },
      { t: 1.28, p: { chest: [11, 20, 0], spine: [9, 8, 0], head: [14, 12, 0], uaR: [-32, 28, 28], faR: [-20, 20, 0], handR: [104, 0, 0], uaL: [16, 0, 4], faL: [-26, -10, 0] } },
      { t: 1.6, p: { ...NEUTRAL } },
    ],
  },
  // ------------------------------------------------------------------ a torch
  // the right hand goes round to the pack for it, the left has the steel: three strokes down the flint at its head, and it takes
  torch_light: {
    dur: 2.3, loop: false, stance: { w: 0.02, zL: 0.05, zR: -0.04 }, walkable: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.3, p: { chest: [2, -16, 0], spine: [4, -8, 0], head: [10, -24, 0], uaR: [44, 14, -26], faR: [-78, 0, 0], handR: [0, 0, 20], uaL: [4, 0, 10], faL: [-30, 0, 0] } },
      { t: 0.5, p: { chest: [2, -18, 0], spine: [4, -8, 0], head: [10, -24, 0], uaR: [40, 18, -22], faR: [-88, 0, 0], handR: [0, 0, 20] } },
      { t: 0.85, p: { chest: [6, 4, 0], spine: [6, 2, 0], head: [20, 4, 0], uaR: [-42, 26, -10], faR: [-70, 0, 0], handR: [6, 0, 8], uaL: [-44, -30, 10], faL: [-104, 0, 0], handL: [0, 0, 0] } },
      { t: 1.0, p: { uaL: [-58, -34, 10], faL: [-112, 0, 0], handL: [-20, 0, 0] } },
      { t: 1.1, p: { uaL: [-38, -34, 8], faL: [-86, 0, 0], handL: [18, 0, 0] } },
      { t: 1.24, p: { uaL: [-58, -34, 10], faL: [-112, 0, 0], handL: [-20, 0, 0] } },
      { t: 1.34, p: { uaL: [-38, -34, 8], faL: [-86, 0, 0], handL: [18, 0, 0] } },
      { t: 1.48, p: { uaL: [-58, -34, 10], faL: [-112, 0, 0], handL: [-20, 0, 0], head: [20, 4, 0] } },
      { t: 1.58, p: { uaL: [-38, -34, 8], faL: [-86, 0, 0], handL: [18, 0, 0], head: [14, 2, 0] } },
      // it catches: held away from his face, and then up
      { t: 1.82, p: { chest: [-2, -4, 0], spine: [0, 0, 0], head: [-6, 8, 0], uaR: [-58, 0, -26], faR: [-52, 0, 0], handR: [10, 0, 0], uaL: [-10, 0, 10], faL: [-40, 0, 0] } },
      { t: 2.3, p: { ...NEUTRAL, uaR: [-48, 0, -14], faR: [-56, 0, 0], handR: [14, 0, 0] } },
    ],
  },
  torch_left: {
    dur: 1.1, loop: false, stance: GUARD_STANCE, walkable: true,
    base: { ...GUARD },
    keys: [
      { t: 0, p: {} },
      { t: 0.35, p: { chest: [4, 18, 0], head: [8, 20, 0], uaL: [44, -14, 26], faL: [-78, 0, 0] } },
      { t: 0.55, p: { chest: [4, 18, 0], head: [8, 18, 0], uaL: [38, -18, 22], faL: [-88, 0, 0] } },
      { t: 1.1, p: { ...GUARD, uaL: [-48, 0, 14], faL: [-56, 0, 0], handL: [14, 0, 0] } },
    ],
  },
  torch_douse: {
    dur: 1.5, loop: false, stance: { w: 0.02, zL: 0.05, zR: -0.04 }, walkable: true,
    base: { ...NEUTRAL, uaR: [-48, 0, -14], faR: [-56, 0, 0], handR: [14, 0, 0] },
    keys: [
      { t: 0, p: {} },
      // turned down, and beaten out against his boot, twice
      { t: 0.35, p: { spine: [16, 0, 0], chest: [10, -6, 0], head: [20, -10, 0], uaR: [-26, 0, -14], faR: [-10, 0, 0], handR: [70, 0, 0] } },
      { t: 0.5, p: { uaR: [-14, 0, -8], handR: [84, 0, 0] } },
      { t: 0.62, p: { uaR: [-28, 0, -14], handR: [70, 0, 0] } },
      { t: 0.74, p: { uaR: [-14, 0, -8], handR: [84, 0, 0] } },
      { t: 1.08, p: { spine: [4, -8, 0], chest: [2, -16, 0], head: [8, -20, 0], uaR: [42, 16, -24], faR: [-84, 0, 0], handR: [0, 0, 20] } },
      { t: 1.5, p: { ...NEUTRAL } },
    ],
  },
  // up over the shoulder for what is slung on the back: a bow (it comes to the left hand), a spear, a bill
  draw_back: {
    dur: 0.8, loop: false, stance: GUARD_STANCE, walkable: true,
    keys: [
      { t: 0, p: {} },
      { t: 0.2, p: { chest: [-4, 8, 6], head: [2, 14, 4], uaR: [-138, 16, -26], faR: [-112, 0, 0], uaL: [-20, -10, 16], faL: [-40, 0, 0] } },
      { t: 0.34, p: { chest: [-6, 10, 8], uaR: [-150, 18, -28], faR: [-122, 0, 0] } },
      { t: 0.56, p: { chest: [4, -4, 0], head: [0, 0, 0], uaR: [-84, 14, -20], faR: [-52, 0, 0], uaL: [-44, 6, 14], faL: [-52, 0, 0] } },
      { t: 0.8, p: { uaR: [-24, 10, -12], faR: [-52, 0, 0], uaL: [-16, 0, 12], faL: [-68, 0, 0], chest: [2, 0, 0] } },
    ],
  },
  sheathe_back: {
    dur: 0.8, loop: false, stance: GUARD_STANCE, walkable: true,
    base: { ...NEUTRAL, uaR: [-24, 10, -12], faR: [-52, 0, 0], uaL: [-16, 0, 12], faL: [-68, 0, 0] },
    keys: [
      { t: 0, p: {} },
      { t: 0.26, p: { chest: [0, 0, 2], uaR: [-96, 14, -20], faR: [-60, 0, 0], uaL: [-40, 6, 14], faL: [-50, 0, 0] } },
      { t: 0.46, p: { chest: [-6, 10, 8], head: [2, 14, 4], uaR: [-150, 18, -28], faR: [-122, 0, 0], uaL: [-10, 0, 12], faL: [-30, 0, 0] } },
      { t: 0.8, p: { ...NEUTRAL } },
    ],
  },
  block_shield: {
    dur: 1.6, loop: true, stance: GUARD_STANCE, walkable: true,
    base: { ...GUARD, uaL: [-78, -44, 18], faL: [-62, 24, 0], handL: [0, 0, 0], uaR: [-34, -12, -34], faR: [-86, 0, 0], handR: [40, 0, 0], chest: [6, 0, 0], head: [-6, 0, 0] },
    keys: [{ t: 0, p: { r: [0, -0.035, 0] } }, { t: 0.8, p: { r: [0, -0.045, 0], chest: [8, 2, 0] } }],
  },
  block_weapon: {
    dur: 1.6, loop: true, stance: GUARD_STANCE, ikLAuto: true, walkable: true,
    base: { ...GUARD, uaR: [-84, 38, -28], faR: [-46, 0, 0], handR: [-10, 0, -70], uaL: [-42, 18, 10], faL: [-74, 0, 0], head: [-6, 0, 0] },
    keys: [{ t: 0, p: { r: [0, -0.035, 0] } }, { t: 0.8, p: { r: [0, -0.045, 0] } }],
  },
  dodge: {
    dur: 0.6, loop: false, stance: { w: 0.09, zL: 0.04, zR: -0.06 }, base: GUARD,
    keys: [
      { t: 0, p: {} },
      { t: 0.14, p: { r: [0.11, -0.08, -0.01], spine: [10, 0, -18], chest: [6, 0, -8], head: [0, 0, 12], root: [4, -10, 4] } },
      { t: 0.38, p: { r: [0.1, -0.07, 0] } },
      { t: 0.6, p: { ...GUARD } },
    ],
  },
  // ------------------------------------------------------------------ archery (R hand on the string by IK)
  draw_bow: {
    dur: 1.1, loop: false, stance: { w: 0.06, zL: 0.08, zR: -0.06 }, special: 'bow', walkable: true,
    base: {
      ...NEUTRAL, root: [0, -70, 0], spine: [2, -8, 0], chest: [0, -8, 0], neck: [0, 28, 0], head: [-2, 52, 0],
      uaL: [-30, 0, 30], faL: [-30, 0, 0], handL: [0, 90, 0], ch: { ikR: 1, draw: 0, arrow: 0 },
    },
    keys: [
      { t: 0, p: {} },
      { t: 0.12, p: { ch: { arrow: 1 } } },
      { t: 0.4, p: { uaL: [-6, 0, 66], faL: [-12, 0, 0], ch: { draw: 0.08 } } },
      { t: 0.75, p: { uaL: [0, 0, 87], faL: [-4, 0, 0], ch: { draw: 0.7 } } },
      { t: 1.1, p: { ch: { draw: 1 }, chest: [-2, -8, 0] } },
    ],
  },
  aim_bow: {
    dur: 2.4, loop: true, stance: { w: 0.06, zL: 0.08, zR: -0.06 }, special: 'bow', walkable: true,
    base: {
      ...NEUTRAL, root: [0, -70, 0], spine: [2, -8, 0], chest: [-2, -8, 0], neck: [0, 28, 0], head: [-2, 52, 0],
      uaL: [0, 0, 87], faL: [-4, 0, 0], handL: [0, 90, 0], ch: { ikR: 1, draw: 1, arrow: 1 },
    },
    keys: [{ t: 0, p: { uaL: [0, 0, 87] } }, { t: 1.2, p: { uaL: [0.6, 0, 87.6], chest: [-2.4, -8, 0] } }],
  },
  shoot_bow: {
    dur: 0.8, loop: false, stance: { w: 0.06, zL: 0.08, zR: -0.06 }, special: 'bow', walkable: true,
    base: {
      ...NEUTRAL, root: [0, -70, 0], spine: [2, -8, 0], chest: [-2, -8, 0], neck: [0, 28, 0], head: [-2, 52, 0],
      uaL: [0, 0, 87], faL: [-4, 0, 0], handL: [0, 90, 0],
      uaR: [-10, -20, -92], faR: [-128, 0, 0], handR: [0, 0, 0], ch: { ikR: 1, draw: 1, arrow: 1 },
    },
    keys: [
      { t: 0, p: {} },
      { t: 0.04, p: { ch: { draw: 0, arrow: 0, ikR: 0.6 } } },
      { t: 0.25, p: { ch: { ikR: 0 }, uaR: [-6, -30, -96], faR: [-118, 0, 0], uaL: [2, 0, 84] } },
      { t: 0.8, p: { uaL: [0, 0, 80], faL: [-8, 0, 0] } },
    ],
  },
  // ------------------------------------------------------------------ crossbow (item first)
  aim_crossbow: {
    dur: 2.4, loop: true, stance: { w: 0.04, zL: 0.12, zR: -0.08 }, ispace: 'ground', special: 'xbowAim', walkable: true,
    base: {
      ...NEUTRAL, root: [2, -24, 0], spine: [4, 8, 0], chest: [2, 10, 0], neck: [4, 2, 0], head: [10, 6, 0],
      ip: [-0.06, 0.785, 0.1], ir: [0, 0, 0], ch: { ifw: 1, ikL: 1, ikR: 1, cocked: 1, arrow: 1 },
    },
    keys: [{ t: 0, p: { ip: [-0.06, 0.785, 0.1] } }, { t: 1.2, p: { ip: [-0.06, 0.788, 0.1] } }],
  },
  shoot_crossbow: {
    dur: 0.7, loop: false, stance: { w: 0.04, zL: 0.12, zR: -0.08 }, ispace: 'ground', special: 'xbowAim', walkable: true,
    base: {
      ...NEUTRAL, root: [2, -24, 0], spine: [4, 8, 0], chest: [2, 10, 0], neck: [4, 2, 0], head: [10, 6, 0],
      ip: [-0.06, 0.785, 0.1], ir: [0, 0, 0], ch: { ifw: 1, ikL: 1, ikR: 1, cocked: 1, arrow: 1 },
    },
    keys: [
      { t: 0, p: {} },
      { t: 0.03, p: { ch: { cocked: 0, arrow: 0 } } },
      { t: 0.09, p: { ip: [-0.06, 0.8, 0.085], ir: [-9, 0, 0], spine: [0, 8, 0], head: [4, 6, 0] } },
      { t: 0.4, p: { ip: [-0.06, 0.786, 0.098], ir: [-1, 0, 0], spine: [4, 8, 0], head: [10, 6, 0] } },
      { t: 0.7, p: { ip: [-0.06, 0.785, 0.1], ir: [0, 0, 0] } },
    ],
  },
  reload_crossbow: {
    dur: 3.2, loop: false, stance: { w: 0.05, zL: 0.06, zR: -0.05 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1, cocked: 0, arrow: 0 } },
    keys: [
      { t: 0, p: { ip: [-0.04, 0.42, 0.17], ir: [88, 0, 0], spine: [20, 0, 0], chest: [10, 0, 0], head: [16, 0, 0], r: [0, -0.02, 0] } },
      { t: 0.45, p: { ip: [-0.02, 0.4, 0.2], ir: [88, 0, 0], spine: [48, 0, 0], chest: [20, 0, 0], head: [-6, 0, 0], r: [0, -0.06, -0.01] } },
      { t: 1.55, p: { spine: [30, 0, 0], chest: [8, 0, 0], r: [0, -0.04, 0], ch: { cocked: 1 } } },
      { t: 2.0, p: { ip: [-0.05, 0.56, 0.16], ir: [10, 0, 0], spine: [10, 0, 0], chest: [4, 0, 0], head: [14, 0, 0], r: [0, -0.01, 0] } },
      { t: 2.55, p: { ip: [-0.05, 0.57, 0.16], ir: [6, 0, 0], ch: { arrow: 1 } } },
      { t: 3.2, p: { ip: [-0.05, 0.6, 0.15], ir: [12, 0, 0], spine: [4, 0, 0], chest: [2, 0, 0], head: [6, 0, 0], r: [0, 0, 0] } },
    ],
  },
  // ------------------------------------------------------------------ work: farming (tools item-first)
  work_hoe: {
    dur: 1.5, loop: true, stance: { w: 0.05, zL: 0.14, zR: -0.08 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 } },
    keys: [
      { t: 0, p: { ip: [-0.07, 0.86, 0.1], ir: [-42, 0, 0], spine: [6, 0, 0], chest: [-4, -6, 0], head: [12, 4, 0], r: [0, -0.01, 0] } },
      { t: 0.45, p: { ip: [-0.04, 0.5, 0.2], ir: [48, 2, 0], spine: [26, 0, 0], chest: [10, 2, 0], head: [14, 0, 0], r: [0, -0.035, 0] } },
      { t: 0.68, p: { ip: [-0.04, 0.47, 0.14], ir: [56, 2, 0], spine: [30, 0, 0], chest: [12, 0, 0], r: [0, -0.04, 0] } },
      { t: 1.05, p: { ip: [-0.06, 0.66, 0.12], ir: [6, 0, 0], spine: [16, 0, 0], chest: [4, -4, 0], r: [0, -0.02, 0] } },
    ],
  },
  work_scythe: {
    dur: 2.1, loop: true, stance: { w: 0.08, zL: 0.1, zR: -0.08 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 }, spine: [16, 0, 0], chest: [6, 0, 0], head: [10, 0, 0], r: [0, -0.04, 0] },
    keys: [
      { t: 0, p: { ip: [-0.2, 0.5, 0.04], ir: [36, -48, 4], root: [2, -16, 0], spine: [16, -12, 0], chest: [6, -10, 0], head: [10, 14, 0] } },
      { t: 0.5, p: { ip: [-0.08, 0.47, 0.12], ir: [37, -12, 2], root: [2, -4, 0], spine: [18, -2, 0], chest: [6, -2, 0], head: [12, 2, 0] } },
      { t: 0.95, p: { ip: [0.08, 0.48, 0.1], ir: [38, 34, -2], root: [2, 14, 0], spine: [16, 10, 0], chest: [6, 8, 0], head: [10, -10, 0] } },
      { t: 1.35, p: { ip: [0.04, 0.53, 0.08], ir: [30, 26, 0], root: [2, 10, 0], spine: [14, 6, 0] } },
      { t: 1.8, p: { ip: [-0.14, 0.53, 0.05], ir: [32, -36, 4], root: [2, -12, 0], spine: [14, -9, 0], chest: [6, -8, 0] } },
    ],
  },
  work_sickle: {
    dur: 1.3, loop: true, stance: { w: 0.08, zL: 0.12, zR: -0.06 },
    base: { ...NEUTRAL, r: [0, -0.15, 0.0], root: [24, 0, 0], spine: [30, 0, 0], chest: [14, 0, 0], neck: [-8, 0, 0], head: [-16, 0, 0] },
    keys: [
      { t: 0, p: { uaL: [-82, -4, 8], faL: [-14, 0, 0], uaR: [-58, -24, -26], faR: [-62, 0, 0], handR: [30, 0, 0] } },
      { t: 0.32, p: { uaL: [-78, -2, 8], faL: [-34, 0, 0] } },
      { t: 0.55, p: { uaR: [-46, 26, -10], faR: [-36, 0, 0], handR: [62, 0, 10], chest: [14, 8, 0] } },
      { t: 0.82, p: { uaL: [-52, 2, 12], faL: [-64, 0, 0], uaR: [-40, 10, -14], faR: [-50, 0, 0], chest: [12, 0, 0] } },
      { t: 1.05, p: { uaL: [-40, 30, 30], faL: [-40, 0, 0], uaR: [-56, -16, -24], faR: [-60, 0, 0], handR: [30, 0, 0] } },
    ],
  },
  work_sow: {
    dur: 1.6, loop: true, stance: { w: 0.03, zL: 0.06, zR: -0.04 }, walkable: true,
    base: { ...NEUTRAL, uaL: [-8, 0, 16], faL: [-74, 32, 0], handL: [0, 0, -10], spine: [6, 0, 0] },
    keys: [
      { t: 0, p: { uaR: [-24, 46, -4], faR: [-84, 0, 0], handR: [30, 0, 0], chest: [2, 16, 0], head: [6, 10, 0] } },
      { t: 0.55, p: { uaR: [-78, -52, -30], faR: [-16, 0, 0], handR: [-20, 0, 24], chest: [0, -20, 0], head: [0, -16, 0] } },
      { t: 0.85, p: { uaR: [-60, -76, -40], faR: [-22, 0, 0], handR: [-10, 0, 30], chest: [0, -24, 0] } },
      { t: 1.3, p: { uaR: [-34, 20, -10], faR: [-70, 0, 0], handR: [20, 0, 0], chest: [2, 6, 0] } },
    ],
  },
  work_dig: {
    dur: 2.2, loop: true, stance: { w: 0.05, zL: 0.1, zR: -0.08 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 } },
    keys: [
      { t: 0, p: { ip: [-0.03, 0.57, 0.25], ir: [86, 0, 0], spine: [10, 0, 0], chest: [4, 0, 0], head: [16, 0, 0], r: [0, -0.01, 0] } },
      { t: 0.5, p: { ip: [-0.03, 0.5, 0.25], ir: [88, 0, 0], spine: [20, 0, 0], chest: [8, 0, 0], r: [0, -0.04, 0] } },
      { t: 1.0, p: { ip: [-0.05, 0.5, 0.1], ir: [56, 0, 0], spine: [26, 0, 0], chest: [10, 0, 0], r: [0, -0.05, 0] } },
      { t: 1.4, p: { ip: [-0.05, 0.56, 0.12], ir: [26, 0, 0], spine: [26, 0, 0], chest: [6, -6, 0], r: [0, -0.04, 0] } },
      { t: 1.8, p: { ip: [-0.17, 0.62, 0.1], ir: [16, -68, 0], spine: [18, -12, 0], chest: [4, -24, 0], head: [10, -20, 0], r: [0, -0.02, 0] } },
    ],
  },
  work_pick: {
    dur: 1.5, loop: true, stance: { w: 0.06, zL: 0.12, zR: -0.08 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 } },
    keys: [
      { t: 0, p: { ip: [-0.08, 0.97, -0.02], ir: [-160, -8, 0], spine: [-4, 0, 0], chest: [-6, -4, 0], head: [8, 0, 0], r: [0, 0, 0] } },
      { t: 0.42, p: { ip: [-0.02, 0.44, 0.28], ir: [56, 0, 0], spine: [32, 0, 0], chest: [10, 0, 0], head: [10, 0, 0], r: [0, -0.05, 0] } },
      { t: 0.6, p: { ip: [-0.02, 0.46, 0.26], ir: [46, 0, 0], spine: [30, 0, 0], r: [0, -0.045, 0] } },
      { t: 1.05, p: { ip: [-0.08, 0.72, 0.14], ir: [-62, -4, 0], spine: [12, 0, 0], chest: [0, -2, 0], r: [0, -0.02, 0] } },
    ],
  },
  work_axe: {
    dur: 1.4, loop: true, stance: { w: 0.07, zL: 0.12, zR: -0.08 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 } },
    keys: [
      { t: 0, p: { ip: [-0.17, 0.93, -0.02], ir: [-148, -30, 0], root: [0, -14, 0], spine: [-2, -8, 0], chest: [-6, -20, 0], head: [6, 22, 0], r: [0, -0.01, 0] } },
      { t: 0.45, p: { ip: [0.0, 0.5, 0.27], ir: [12, 38, 0], root: [2, 8, 0], spine: [16, 6, 0], chest: [8, 14, 0], head: [10, -14, 0], r: [0, -0.035, 0] } },
      { t: 0.6, p: { ip: [0.0, 0.51, 0.25], ir: [8, 36, 0], r: [0, -0.03, 0] } },
      { t: 1.0, p: { ip: [-0.12, 0.74, 0.12], ir: [-80, -18, 0], root: [0, -8, 0], spine: [6, -4, 0], chest: [0, -12, 0] } },
    ],
  },
  work_saw: {
    dur: 0.9, loop: true, stance: { w: 0.06, zL: 0.1, zR: -0.12 },
    base: { ...NEUTRAL, spine: [24, -6, 0], chest: [10, -6, 0], head: [20, 6, 0], r: [0, -0.03, 0], uaL: [-48, -18, 10], faL: [-40, 0, 0], handL: [30, 0, 0] },
    keys: [
      { t: 0, p: { uaR: [-44, 6, -12], faR: [-48, 0, 0], handR: [62, 0, 0], root: [2, -4, 0] } },
      { t: 0.45, p: { uaR: [-12, 2, -14], faR: [-92, 0, 0], handR: [70, 0, 0], root: [2, -8, 0] } },
    ],
  },
  work_stir: {
    dur: 2.4, loop: true, stance: { w: 0.03, zL: 0.06, zR: -0.04 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikR: 1 }, spine: [12, 0, 0], chest: [6, 0, 0], head: [16, 0, 0], uaL: [-6, 0, 22], faL: [-62, 28, 0] },
    keys: [
      { t: 0, p: { ip: [-0.06, 0.56, 0.2], ir: [62, 0, 0] } },
      { t: 0.6, p: { ip: [0.0, 0.56, 0.25], ir: [64, 10, 0] } },
      { t: 1.2, p: { ip: [0.03, 0.555, 0.2], ir: [62, 0, 0] } },
      { t: 1.8, p: { ip: [-0.02, 0.56, 0.16], ir: [60, -10, 0] } },
    ],
  },
  work_lift: {
    dur: 2.8, loop: true, stance: { w: 0.06, zL: 0.04, zR: -0.04 },
    keys: [
      { t: 0, p: { uaL: [-14, 0, 10], faL: [-20, 0, 0], uaR: [-14, 0, -10], faR: [-20, 0, 0] } },
      { t: 0.7, p: { r: [0, -0.2, -0.02], root: [28, 0, 0], spine: [22, 0, 0], chest: [10, 0, 0], head: [-18, 0, 0], uaL: [-58, 0, 14], faL: [-18, 0, 0], uaR: [-58, 0, -14], faR: [-18, 0, 0] } },
      { t: 1.4, p: { r: [0, -0.02, 0], root: [4, 0, 0], spine: [0, 0, 0], chest: [-8, 0, 0], head: [-2, 0, 0], uaL: [-20, -14, 16], faL: [-104, 0, 0], uaR: [-20, 14, -16], faR: [-104, 0, 0] } },
      { t: 2.1, p: { r: [0, -0.02, 0], chest: [-9, 0, 0] } },
    ],
  },
  work_spin: {
    dur: 1.6, loop: true, stance: { w: 0.01, zL: 0.03, zR: -0.02 },
    base: { ...NEUTRAL, uaL: [-18, -14, 12], faL: [-86, 0, 0], handL: [-4, 0, 0], head: [14, 16, 0], spine: [4, 0, 0] },
    keys: [
      { t: 0, p: { uaR: [-30, 22, -10], faR: [-80, 0, 0], handR: [0, 40, 0] } },
      { t: 0.4, p: { uaR: [-34, 18, -12], faR: [-86, 0, 0], handR: [0, -40, 0] } },
      { t: 0.8, p: { uaR: [-28, 24, -10], faR: [-76, 0, 0], handR: [0, 40, 0] } },
      { t: 1.2, p: { uaR: [-32, 20, -12], faR: [-84, 0, 0], handR: [0, -40, 0] } },
    ],
  },
  work_knead: {
    dur: 1.2, loop: true, stance: { w: 0.03, zL: 0.04, zR: -0.04 },
    base: { ...NEUTRAL, spine: [26, 0, 0], chest: [12, 0, 0], head: [18, 0, 0] },
    keys: [
      { t: 0, p: { r: [0, -0.012, 0], uaL: [-38, -10, 10], faL: [-64, 0, 0], uaR: [-38, 10, -10], faR: [-64, 0, 0] } },
      { t: 0.55, p: { r: [0, -0.03, 0.01], spine: [30, 0, 0], uaL: [-56, -10, 8], faL: [-34, 0, 0], uaR: [-56, 10, -8], faR: [-34, 0, 0] } },
    ],
  },
  work_milk: {
    dur: 0.7, loop: true, special: 'seat',
    base: {
      ...NEUTRAL,
      thL: [-86, 10, 18], shL: [96, 0, 0], ftL: [-14, 0, 0], thR: [-86, -10, -18], shR: [96, 0, 0], ftR: [-14, 0, 0],
      root: [6, 0, 0], spine: [26, 0, 0], chest: [10, 0, 0], head: [8, 18, 0],
    },
    keys: [
      { t: 0, p: { uaL: [-40, -8, 8], faL: [-30, 0, 0], uaR: [-48, 8, -8], faR: [-46, 0, 0] } },
      { t: 0.35, p: { uaL: [-48, -8, 8], faL: [-46, 0, 0], uaR: [-40, 8, -8], faR: [-30, 0, 0] } },
    ],
  },
  work_hammer: {
    dur: 0.85, loop: true, stance: { w: 0.05, zL: 0.12, zR: -0.08 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikR: 1 }, spine: [12, -4, 0], chest: [6, -6, 0], head: [20, 0, 0], r: [0, -0.02, 0],
      uaL: [-24, -14, 8], faL: [-36, 0, 0], handL: [96, 0, 0] },
    keys: [
      // (the head comes down on the bar where it lies on the face of the anvil, 0.8 m up: never through it)
      { t: 0, p: { ip: [-0.1, 0.88, 0.07], ir: [-128, 0, 0], chest: [3, -8, 0] } },
      { t: 0.3, p: { ip: [-0.02, 0.528, 0.165], ir: [2, 0, 0], spine: [16, -4, 0], chest: [10, -4, 0], r: [0, -0.03, 0] } },
      { t: 0.38, p: { ip: [-0.035, 0.575, 0.155], ir: [-14, 0, 0] } },
    ],
  },
  // ------------------------------------------------------------------ working world pass (docs/WORKSHOPS.md)
  // raking: the head set down at arm's length, drawn in along the ground to the feet, lifted and set out again
  work_rake: {
    dur: 1.7, loop: true, stance: { w: 0.05, zL: 0.12, zR: -0.1 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 }, head: [16, 0, 0] },
    keys: [
      { t: 0, p: { ip: [-0.05, 0.6, 0.24], ir: [44, 0, 0], spine: [24, 0, 0], chest: [8, 0, 0], r: [0, -0.03, 0.02] } },
      { t: 0.8, p: { ip: [-0.07, 0.62, 0.0], ir: [46, 0, 0], spine: [8, 0, 0], chest: [2, -4, 0], r: [0, -0.015, -0.02] } },
      { t: 1.05, p: { ip: [-0.07, 0.68, 0.03], ir: [32, 0, 0], spine: [8, 0, 0], chest: [0, -4, 0], r: [0, -0.01, -0.01] } },
      { t: 1.45, p: { ip: [-0.05, 0.66, 0.22], ir: [32, 0, 0], spine: [18, 0, 0], chest: [6, 0, 0], r: [0, -0.02, 0.01] } },
    ],
  },
  // the striker: a two-handed hammer swung over the shoulder onto the bar the smith holds on the anvil (twice the smith's beat)
  work_sledge: {
    dur: 1.7, loop: true, stance: { w: 0.07, zL: 0.14, zR: -0.1 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 }, head: [14, 0, 0] },
    keys: [
      { t: 0, p: { ip: [-0.1, 0.95, -0.03], ir: [-146, -10, 0], root: [0, -8, 0], spine: [-4, -4, 0], chest: [-6, -8, 0], r: [0, 0, 0] } },
      { t: 0.45, p: { ip: [-0.02, 0.542, 0.12], ir: [1, 0, 0], root: [2, 2, 0], spine: [20, 0, 0], chest: [10, 0, 0], r: [0, -0.04, 0] } },
      { t: 0.6, p: { ip: [-0.02, 0.57, 0.12], ir: [-12, 0, 0], spine: [18, 0, 0], chest: [8, 0, 0], r: [0, -0.035, 0] } },
      { t: 1.15, p: { ip: [-0.08, 0.74, 0.08], ir: [-74, -6, 0], root: [0, -5, 0], spine: [6, -2, 0], chest: [0, -4, 0], r: [0, -0.015, 0] } },
    ],
  },
  // pouring: the crucible tipped in its long tongs, both hands on the reins, moved along the row of moulds
  work_pour: {
    dur: 3.4, loop: true, stance: { w: 0.05, zL: 0.1, zR: -0.1 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 }, spine: [16, 0, 0], chest: [8, 0, 0], neck: [6, 0, 0], head: [20, 0, 0], r: [0, -0.03, 0] },
    keys: [
      { t: 0, p: { ip: [-0.07, 0.6, 0.12], ir: [52, -10, 0] } },
      { t: 1.5, p: { ip: [-0.02, 0.59, 0.13], ir: [58, 6, 0], spine: [18, 4, 0] } },
      { t: 1.9, p: { ip: [-0.02, 0.6, 0.13], ir: [56, 8, 0] } },
      { t: 3.0, p: { ip: [-0.07, 0.6, 0.12], ir: [55, -10, 0], spine: [16, -3, 0] } },
    ],
  },
  // at the plough (docs/WORKSHOPS.md): both hands down on the stilts, leaning into it, the plough bucking a little under them; the legs walk
  work_plough: {
    dur: 1.6, loop: true, walkable: true, stance: { w: 0.05, zL: 0.12, zR: -0.12 },
    base: {
      ...NEUTRAL, spine: [16, 0, 0], chest: [9, 0, 0], neck: [-4, 0, 0], head: [2, 0, 0], r: [0, -0.02, 0],
      uaL: [-34, -6, 14], faL: [-69, 0, 0], handL: [22, 0, 0],
      uaR: [-34, 6, -14], faR: [-69, 0, 0], handR: [22, 0, 0],
    },
    keys: [
      { t: 0, p: { chest: [9, 3, 0], uaR: [-32, 6, -14], uaL: [-36, -6, 14] } },
      { t: 0.8, p: { chest: [11, -3, 0], uaR: [-36, 6, -14], uaL: [-32, -6, 14], head: [5, 2, 0] } },
    ],
  },
  // beside the oxen: the long goad held up over their backs, and now and then a tap on the near one's rump
  work_goad: {
    dur: 5.2, loop: true, walkable: true, stance: { w: 0.03, zL: 0.06, zR: -0.06 },
    base: { ...NEUTRAL, spine: [3, 0, 0], chest: [2, -8, 0], head: [0, -14, 0], uaR: [-34, -14, -10], faR: [-58, 0, 0], handR: [34, 0, 0], uaL: [6, 0, 8], faL: [-18, 0, 0] },
    keys: [
      { t: 0, p: {} },
      { t: 2.6, p: { handR: [28, 0, 0], head: [0, -22, 0] } },
      { t: 3.6, p: { uaR: [-52, -18, -10], faR: [-56, 0, 0], handR: [16, 0, 0] } },
      { t: 3.9, p: { uaR: [-40, -26, -10], faR: [-40, 0, 0], handR: [58, 0, 0], head: [6, -24, 0] } },
      { t: 4.2, p: { uaR: [-46, -20, -10], faR: [-54, 0, 0], handR: [30, 0, 0] } },
    ],
  },
  // a bucket taken from the man on one side and handed to the one on the other
  pass_bucket: {
    dur: 1.5, loop: true, stance: { w: 0.08, zL: 0.02, zR: -0.02 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 }, spine: [8, 0, 0], head: [8, 0, 0] },
    keys: [
      { t: 0, p: { ip: [-0.24, 0.5, 0.1], ir: [0, -40, 0], root: [0, -22, 0], spine: [8, -14, 0], chest: [4, -12, 0], head: [8, -20, 0] } },
      { t: 0.55, p: { ip: [0, 0.55, 0.2], ir: [0, 0, 0], spine: [5, 0, 0] } },
      { t: 0.95, p: { ip: [0.22, 0.52, 0.12], ir: [0, 40, 0], root: [0, 22, 0], spine: [7, 14, 0], chest: [4, 12, 0], head: [8, 22, 0] } },
    ],
  },
  // a bucket of water swung back low and flung up at the thatch
  throw_bucket: {
    dur: 1.5, loop: true, stance: { w: 0.07, zL: 0.17, zR: -0.12 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikL: 1, ikR: 1 } },
    keys: [
      { t: 0, p: { ip: [-0.18, 0.44, -0.02], ir: [20, -20, 0], root: [0, -20, 0], spine: [18, -12, 0], chest: [8, -10, 0], r: [0, -0.04, -0.02] } },
      { t: 0.45, p: { ip: [-0.02, 0.86, 0.26], ir: [-70, 0, 0], root: [0, 6, 0], spine: [-6, 6, 0], chest: [-6, 4, 0], head: [-10, 0, 0], r: [0, 0, 0.04] } },
      { t: 0.75, p: { ip: [-0.02, 0.88, 0.26], ir: [-95, 0, 0], root: [0, 6, 0], spine: [-4, 6, 0], chest: [-4, 4, 0], head: [-10, 0, 0], r: [0, 0, 0.04] } },
    ],
  },
  // the bellows: the pole hauled down with both hands and let up again
  work_bellows: {
    dur: 1.8, loop: true, stance: { w: 0.05, zL: 0.1, zR: -0.08 },
    base: { ...NEUTRAL, head: [2, 0, 0] },
    keys: [
      { t: 0, p: { uaR: [-138, 8, -10], faR: [-30, 0, 0], handR: [20, 0, 0], uaL: [-128, -8, 10], faL: [-34, 0, 0], handL: [20, 0, 0], spine: [-4, 0, 0], chest: [-4, 0, 0], r: [0, 0.005, 0] } },
      { t: 0.75, p: { uaR: [-66, 10, -10], faR: [-62, 0, 0], handR: [30, 0, 0], uaL: [-60, -10, 10], faL: [-64, 0, 0], handL: [30, 0, 0], spine: [16, 0, 0], chest: [8, 0, 0], r: [0, -0.045, 0] } },
      { t: 1.0, p: { uaR: [-70, 10, -10], faR: [-60, 0, 0], spine: [14, 0, 0], chest: [6, 0, 0], r: [0, -0.04, 0] } },
    ],
  },
  // grinding: bent over the stone, the blade laid across it edge down and drawn from side to side
  work_grind: {
    dur: 1.9, loop: true, stance: { w: 0.06, zL: 0.1, zR: -0.1 }, ispace: 'ground',
    base: { ...NEUTRAL, ch: { ifw: 1, ikR: 1 }, spine: [24, 0, 0], chest: [12, 0, 0], head: [18, 0, 0], r: [0, -0.04, 0],
      uaL: [-52, -10, 14], faL: [-30, 0, 0], handL: [30, 0, 0] },
    keys: [
      { t: 0, p: { ip: [-0.2, 0.665, 0.25], ir: [4, 74, 0] } },
      { t: 0.95, p: { ip: [-0.11, 0.665, 0.26], ir: [2, 80, 0], chest: [12, 6, 0] } },
    ],
  },
  // ------------------------------------------------------------------ civilization pass (docs/CIV.md §4, §9)
  // a captive: wrists tied together before the belly, shoulders drawn in, head bowed; a slow shift of weight
  bound: {
    dur: 4.2, loop: true, stance: { w: 0.0, zL: 0.03, zR: -0.02 }, walkable: true,
    base: {
      ...NEUTRAL, spine: [5, 0, 0], chest: [7, 0, 0], neck: [10, 0, 0], head: [17, 0, 0],
      uaL: [-16, -26, 4], faL: [-78, 0, 0], handL: [6, 0, 26],
      uaR: [-16, 26, -4], faR: [-78, 0, 0], handR: [6, 0, -26],
    },
    keys: [
      { t: 0, p: { head: [17, 7, 0], chest: [7, 2, 0] } },
      { t: 2.1, p: { head: [13, -9, 2], chest: [6, -2, 0], spine: [7, 0, 0] } },
    ],
  },
  // led on foot: the same bound arms over the walk, the body pulled a little forward by the rope
  bound_walk: {
    dur: 1.2, loop: true, walkable: true, stance: { w: 0.0, zL: 0.04, zR: -0.04 },
    base: {
      ...NEUTRAL, spine: [9, 0, 0], chest: [8, 0, 0], neck: [8, 0, 0], head: [12, 0, 0],
      uaL: [-26, -24, 4], faL: [-70, 0, 0], handL: [4, 0, 26],
      uaR: [-26, 24, -4], faR: [-70, 0, 0], handR: [4, 0, -26],
    },
    keys: [{ t: 0, p: { head: [12, 3, 0] } }, { t: 0.6, p: { head: [14, -3, 0], chest: [9, 1, 0] } }],
  },
  // climbing a scaling ladder (facing it, +z): hand over hand to the rungs above, a knee up and a step at a time
  // off the ground: the push, the knees drawn up with the arms out, the feet reaching down, and the landing on bent legs
  jump: {
    dur: 1, loop: false,
    base: { ...NEUTRAL },
    keys: [
      { t: 0, p: { spine: [20, 0, 0], chest: [6, 0, 0], head: [-14, 0, 0], thL: [-52, 0, 4], shL: [84, 0, 0], ftL: [-26, 0, 0], thR: [-48, 0, -4], shR: [80, 0, 0], ftR: [-26, 0, 0], uaL: [34, 0, 14], faL: [-24, 0, 0], uaR: [34, 0, -14], faR: [-24, 0, 0], r: [0, -0.2, 0] } },
      { t: 0.14, p: { spine: [4, 0, 0], chest: [-2, 0, 0], head: [-8, 0, 0], thL: [10, 0, 4], shL: [14, 0, 0], ftL: [40, 0, 0], thR: [-34, 0, -4], shR: [52, 0, 0], ftR: [20, 0, 0], uaL: [-62, 0, 26], faL: [-46, 0, 0], uaR: [-50, 0, -26], faR: [-46, 0, 0], r: [0, 0, 0] } },
      { t: 0.4, p: { spine: [14, 0, 0], chest: [6, 0, 0], head: [-8, 0, 0], thL: [-50, 0, 6], shL: [78, 0, 0], ftL: [16, 0, 0], thR: [-66, 0, -6], shR: [74, 0, 0], ftR: [10, 0, 0], uaL: [-34, 0, 48], faL: [-40, 0, 0], uaR: [-34, 0, -48], faR: [-40, 0, 0], r: [0, 0, 0] } },
      { t: 0.7, p: { spine: [10, 0, 0], chest: [4, 0, 0], head: [2, 0, 0], thL: [-26, 0, 5], shL: [28, 0, 0], ftL: [12, 0, 0], thR: [-34, 0, -5], shR: [34, 0, 0], ftR: [10, 0, 0], uaL: [-18, 0, 40], faL: [-34, 0, 0], uaR: [-18, 0, -40], faR: [-34, 0, 0], r: [0, 0, 0] } },
      { t: 0.78, p: { spine: [30, 0, 0], chest: [10, 0, 0], head: [-18, 0, 0], thL: [-72, 0, 7], shL: [98, 0, 0], ftL: [-28, 0, 0], thR: [-64, 0, -7], shR: [92, 0, 0], ftR: [-28, 0, 0], uaL: [-8, 0, 30], faL: [-46, 0, 0], uaR: [-8, 0, -30], faR: [-46, 0, 0], r: [0, -0.32, 0] } },
      { t: 1, p: { r: [0, 0, 0] } },
    ],
  },
  // a hand on it and over: the body leans on the left arm, both legs drawn up and swung past on the right
  vault: {
    dur: 0.8, loop: false,
    base: { ...NEUTRAL },
    keys: [
      { t: 0, p: { spine: [24, 0, 0], chest: [8, 0, 0], head: [-16, 0, 0], uaL: [-58, 0, 8], faL: [-18, 0, 0], uaR: [24, 0, -16], faR: [-30, 0, 0], thL: [-10, 0, 4], shL: [30, 0, 0], thR: [-54, 0, -4], shR: [70, 0, 0], r: [0, -0.06, 0] } },
      { t: 0.24, p: { spine: [30, 0, -20], chest: [10, 0, -10], head: [-18, 0, 16], uaL: [-34, 0, 20], faL: [-4, 0, 0], handL: [-30, 0, 0], uaR: [-30, 0, -62], faR: [-24, 0, 0], thL: [-78, 0, -18], shL: [96, 0, 0], ftL: [24, 0, 0], thR: [-84, 0, -30], shR: [82, 0, 0], ftR: [24, 0, 0], r: [0, 0, 0] } },
      { t: 0.5, p: { spine: [20, 0, -12], chest: [6, 0, -6], head: [-8, 0, 8], uaL: [6, 0, 26], faL: [-12, 0, 0], uaR: [-34, 0, -46], faR: [-30, 0, 0], thL: [-62, 0, -8], shL: [58, 0, 0], ftL: [12, 0, 0], thR: [-70, 0, -14], shR: [48, 0, 0], ftR: [10, 0, 0], r: [0, 0, 0] } },
      { t: 0.8, p: { spine: [18, 0, 0], chest: [6, 0, 0], head: [-10, 0, 0], uaL: [-10, 0, 28], faL: [-40, 0, 0], uaR: [-10, 0, -28], faR: [-40, 0, 0], thL: [-40, 0, 5], shL: [52, 0, 0], ftL: [-12, 0, 0], thR: [-30, 0, -5], shR: [44, 0, 0], ftR: [-12, 0, 0], r: [0, -0.1, 0] } },
    ],
  },
  climb: {
    dur: 1.1, loop: true,
    base: { ...NEUTRAL, spine: [14, 0, 0], chest: [6, 0, 0], neck: [-14, 0, 0], head: [-16, 0, 0], r: [0, 0, -0.02] },
    keys: [
      { t: 0, p: {
        uaR: [-158, 6, -8], faR: [-18, 0, 0], handR: [0, 0, 0], uaL: [-96, -6, 12], faL: [-58, 0, 0], handL: [10, 0, 0],
        thL: [-62, 2, 4], shL: [92, 0, 0], ftL: [-24, 0, 0], thR: [-14, -2, -4], shR: [22, 0, 0], ftR: [-6, 0, 0], r: [0, -0.02, -0.02],
      } },
      { t: 0.55, p: {
        uaL: [-158, -6, 8], faL: [-18, 0, 0], handL: [0, 0, 0], uaR: [-96, 6, -12], faR: [-58, 0, 0], handR: [10, 0, 0],
        thR: [-62, -2, -4], shR: [92, 0, 0], ftR: [-24, 0, 0], thL: [-14, 2, 4], shL: [22, 0, 0], ftL: [-6, 0, 0], r: [0, 0.02, -0.02],
      } },
    ],
  },
  // swimming on the breast: stretched out, the arms sweeping out and back, the legs drawn up and kicked together
  swim: {
    dur: 1.5, loop: true,
    base: { ...NEUTRAL, root: [74, 0, 0], spine: [-6, 0, 0], chest: [-8, 0, 0], neck: [-24, 0, 0], head: [-30, 0, 0], ftL: [44, 0, 0], ftR: [44, 0, 0] },
    keys: [
      { t: 0, p: { uaR: [-168, 8, -6], faR: [-8, 0, 0], uaL: [-168, -8, 6], faL: [-8, 0, 0], thL: [-4, 0, 3], thR: [-4, 0, -3], shL: [6, 0, 0], shR: [6, 0, 0] } },
      { t: 0.55, p: { uaR: [-104, 40, -64], faR: [-34, 0, 0], uaL: [-104, -40, 64], faL: [-34, 0, 0], thL: [-10, 0, 8], thR: [-10, 0, -8], shL: [34, 0, 0], shR: [34, 0, 0], r: [0, 0.03, 0] } },
      { t: 0.95, p: { uaR: [-52, 20, -22], faR: [-112, 0, 0], uaL: [-52, -20, 22], faL: [-112, 0, 0], thL: [-58, 14, 26], thR: [-58, -14, -26], shL: [104, 0, 0], shR: [104, 0, 0] } },
      { t: 1.2, p: { uaR: [-140, 8, -8], faR: [-40, 0, 0], uaL: [-140, -8, 8], faL: [-40, 0, 0], thL: [-14, 4, 26], thR: [-14, -4, -26], shL: [18, 0, 0], shR: [18, 0, 0] } },
    ],
  },
  // treading water: upright, the hands sculling, the legs going slowly
  tread: {
    dur: 1.9, loop: true,
    base: { ...NEUTRAL, root: [10, 0, 0], neck: [-6, 0, 0], head: [-6, 0, 0], ftL: [30, 0, 0], ftR: [30, 0, 0] },
    keys: [
      { t: 0, p: { uaR: [-34, 10, -58], faR: [-40, 0, 0], uaL: [-34, -10, 58], faL: [-40, 0, 0], thL: [-34, 0, 8], shL: [58, 0, 0], thR: [-6, 0, -8], shR: [20, 0, 0] } },
      { t: 0.95, p: { uaR: [-46, 16, -30], faR: [-58, 0, 0], uaL: [-46, -16, 30], faL: [-58, 0, 0], thR: [-34, 0, -8], shR: [58, 0, 0], thL: [-6, 0, 8], shL: [20, 0, 0], r: [0, 0.03, 0] } },
    ],
  },
  // shoulder to a ram's beam or a cart: leaning in, arms forward on the timber, legs braced (walking when it moves)
  push: {
    dur: 1.6, loop: true, walkable: true, stance: { w: 0.05, zL: 0.16, zR: -0.2 },
    base: {
      ...NEUTRAL, spine: [20, 0, 0], chest: [12, 0, 0], neck: [-16, 0, 0], head: [-18, 0, 0], r: [0, -0.04, 0],
      uaL: [-72, -12, 10], faL: [-34, 0, 0], handL: [24, 0, 0],
      uaR: [-72, 12, -10], faR: [-34, 0, 0], handR: [24, 0, 0],
    },
    keys: [
      { t: 0, p: { spine: [20, 0, 0], uaL: [-72, -12, 10], uaR: [-72, 12, -10] } },
      { t: 0.8, p: { spine: [24, 0, 0], chest: [14, 0, 0], uaL: [-66, -12, 10], faL: [-40, 0, 0], uaR: [-66, 12, -10], faR: [-40, 0, 0] } },
    ],
  },
  // ------------------------------------------------------------------ riding (root on the saddle)
  ride_idle: {
    dur: 4, loop: true, riding: true, base: RIDE,
    keys: [{ t: 0, p: { head: [-2, 0, 0] } }, { t: 2, p: { head: [0, 10, 0], chest: [1, 2, 0] } }],
  },
  ride_walk: { dur: 2, loop: true, riding: true, base: RIDE, keys: [{ t: 0, p: {} }] },
  ride_trot: { dur: 2, loop: true, riding: true, base: { ...RIDE, spine: [6, 0, 0], thL: [-40, 6, 33], thR: [-40, -6, -33], shL: [36, 0, 0], shR: [36, 0, 0] }, keys: [{ t: 0, p: {} }] },
  ride_gallop: {
    dur: 2, loop: true, riding: true,
    base: { ...RIDE, r: [0, 0.03, 0.01], spine: [16, 0, 0], chest: [6, 0, 0], neck: [-8, 0, 0], head: [-10, 0, 0],
      uaL: [-38, 0, 8], faL: [-44, 12, 0], uaR: [-38, 0, -8], faR: [-44, -12, 0], thL: [-36, 6, 33], thR: [-36, -6, -33], shL: [28, 0, 0], shR: [28, 0, 0] },
    keys: [{ t: 0, p: {} }],
  },
  ride_charge: {
    dur: 2, loop: true, riding: true, ispace: 'ground', special: 'couch',
    base: { ...RIDE, r: [0, 0.02, 0.01], spine: [11, 0, 0], chest: [5, 4, 0], neck: [-6, 0, 0], head: [-10, -4, 0],
      uaL: [-42, -22, 14], faL: [-72, 10, 0], thL: [-34, 6, 33], thR: [-34, -6, -33], shL: [24, 0, 0], shR: [24, 0, 0],
      ip: [-0.105, 0.745, 0.13], ir: [-2, 9, 0], ch: { ifw: 1, ikR: 1 } },
    keys: [{ t: 0, p: {} }],
  },
  // Up on the near side, as it is done: facing her flank, the left hand in the mane and the right on the cantle; the left foot in the stirrup;
  // a dip and a spring off the right leg till he stands in the iron; the right leg straight over the croup; down softly, and the other iron found.
  // (between the ground beside her, seat 0, and the saddle, seat 1; the height he stands at in the iron is over the line between them)
  mount: {
    dur: 2.25, loop: false, riding: true, base: { ...NEUTRAL, ch: { seat: 0 } },
    keys: [
      { t: 0, p: { root: [0, -74, 0], uaL: [-70, 0, 12], faL: [-30, 0, 0], uaR: [-40, 0, -10], faR: [-30, 0, 0] } },
      { t: 0.38, p: { root: [2, -78, 0], r: [0, -0.012, 0], spine: [8, 0, 0], head: [16, 10, 0], uaL: [-112, 0, 22], faL: [-28, 0, 0], uaR: [-104, 0, -26], faR: [-26, 0, 0], thL: [-92, 0, 10], shL: [96, 0, 0], ftL: [-6, 0, 0], thR: [4, 0, -3], shR: [4, 0, 0] } },
      { t: 0.6, p: { root: [4, -76, 0], r: [0, -0.055, 0], spine: [14, 0, 0], thL: [-100, 0, 12], shL: [100, 0, 0], thR: [-20, 0, -3], shR: [42, 0, 0], ftR: [-20, 0, 0] } },
      { t: 0.84, p: { root: [8, -70, 0], r: [0, 0.07, 0], spine: [12, 0, 0], head: [4, 8, 0], uaL: [-92, 0, 20], faL: [-52, 0, 0], uaR: [-84, 0, -24], faR: [-54, 0, 0], thL: [-66, 0, 10], shL: [64, 0, 0], thR: [10, 0, -4], shR: [6, 0, 0], ftR: [40, 0, 0], ch: { seat: 0.24 } } },
      { t: 1.12, p: { root: [12, -52, 0], r: [0, 0.2, 0], spine: [16, 0, 0], uaL: [-58, 0, 18], faL: [-62, 0, 0], uaR: [-52, 0, -22], faR: [-60, 0, 0], thL: [-10, 0, 10], shL: [8, 0, 0], ftL: [0, 0, 0], thR: [22, 0, -16], shR: [28, 0, 0], ftR: [30, 0, 0], ch: { seat: 0.5 } } },
      { t: 1.38, p: { root: [16, -24, 0], r: [0, 0.18, 0], spine: [24, 0, 0], head: [-6, 0, 0], uaL: [-62, 0, 12], faL: [-50, 0, 0], uaR: [-60, 0, -14], faR: [-40, 0, 0], thL: [-14, 0, 18], shL: [10, 0, 0], thR: [34, 0, -66], shR: [26, 0, 0], ftR: [20, 0, 0], ch: { seat: 0.74 } } },
      { t: 1.62, p: { root: [6, -6, 0], r: [0, 0.09, 0], spine: [16, 0, 0], thL: [-28, 4, 28], shL: [24, 0, 0], thR: [-14, -4, -58], shR: [22, 0, 0], ftR: [0, 0, 0], ch: { seat: 0.96 } } },
      { t: 1.84, p: { ...RIDE, r: [0, -0.006, 0], spine: [10, 0, 0], head: [14, -14, 0], thR: [-34, -6, -38], shR: [22, 0, 0] } },
      { t: 2.02, p: { ...RIDE, r: [0, 0.004, 0], spine: [2, 0, 0], head: [4, -4, 0] } },
      { t: 2.25, p: { ...RIDE } },
    ],
  },
  dismount: {
    dur: 1.95, loop: false, riding: true, base: RIDE,
    keys: [
      { t: 0, p: { ...RIDE } },
      { t: 0.26, p: { spine: [16, 0, 0], head: [10, 8, 0], uaL: [-58, 0, 12], faL: [-48, 0, 0], uaR: [-56, 0, -12], faR: [-46, 0, 0], thR: [-30, -6, -40], shR: [18, 0, 0], r: [0, 0.02, 0] } },
      { t: 0.55, p: { root: [16, -20, 0], r: [0, 0.17, 0], spine: [24, 0, 0], thL: [-14, 0, 18], shL: [10, 0, 0], thR: [34, 0, -64], shR: [24, 0, 0], ch: { seat: 0.78 } } },
      { t: 0.86, p: { root: [12, -54, 0], r: [0, 0.2, 0], spine: [14, 0, 0], head: [12, 0, 0], uaL: [-60, 0, 18], faL: [-58, 0, 0], uaR: [-54, 0, -22], faR: [-56, 0, 0], thL: [-8, 0, 8], shL: [8, 0, 0], thR: [12, 0, -8], shR: [10, 0, 0], ch: { seat: 0.46 } } },
      { t: 1.12, p: { root: [6, -68, 0], r: [0, 0.06, 0], spine: [8, 0, 0], uaL: [-104, 0, 20], faL: [-30, 0, 0], uaR: [-98, 0, -24], faR: [-30, 0, 0], thL: [-22, 0, 6], shL: [30, 0, 0], ftL: [24, 0, 0], thR: [-4, 0, -4], shR: [8, 0, 0], ftR: [26, 0, 0], ch: { seat: 0.14 } } },
      { t: 1.34, p: { ...NEUTRAL, root: [8, -60, 0], r: [0, -0.08, 0], spine: [14, 0, 0], thL: [-44, 0, 6], shL: [70, 0, 0], ftL: [-22, 0, 0], thR: [-34, 0, -5], shR: [62, 0, 0], ftR: [-22, 0, 0], uaL: [-60, 0, 24], faL: [-34, 0, 0], uaR: [-30, 0, -26], faR: [-34, 0, 0], ch: { seat: 0 } } },
      { t: 1.62, p: { ...NEUTRAL, root: [2, -26, 0], r: [0, -0.012, 0], thL: [-10, 0, 3], shL: [16, 0, 0], ch: { seat: 0 } } },
      { t: 1.95, p: { ...NEUTRAL, ch: { seat: 0 } } },
    ],
  },
};

export const CLIPS: Record<string, { def: ClipDef; clip: Clip }> = {};
for (const [name, def] of Object.entries(SPECS)) CLIPS[name] = { def, clip: compileClip(def) };

// the motions of the fight (motions.ts): the same table, their legs their own; both hands on a two-handed weapon
for (const [name, m] of Object.entries(MOTIONS)) {
  CLIPS[name] = {
    def: { dur: m.clip.dur, loop: m.clip.loop, keys: [], ground: m.ground, ikLAuto: name.startsWith('attack_') || name.startsWith('guard_') },
    clip: m.clip,
  };
}

/** The pose of any clip at time t. */
export function readClip(clip: Clip, t: number, out: Float32Array): void {
  if (clip.quats) sampleMotion(clip, t, out); else sampleClip(clip, t, out);
}

export function clipFor(name: string): { def: ClipDef; clip: Clip } | undefined { return CLIPS[name]; }
