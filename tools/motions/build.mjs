// Fighting motions for the game's own skeleton, made from openly licensed (CC0) motion sets (see src/assets/characters/human/MOTIONS.md).
//
//   node tools/motions/build.mjs <folder with the source files> [out.json]
//
// The folder holds: AnimationLibrary_Godot_Standard.glb (Quaternius, Universal Animation Library), UAL2_Standard.glb (the same, 2) and
// Knight.glb (KayKit, Adventurers). Every motion is turned bone by bone onto the rig of src/assets/characters/human/skeleton.ts (whose bind
// pose hangs its arms down and faces +z, as these rigs do after their T-pose is taken out), kept in place (the fight moves the body), set on
// the ground, and warped in time so that the blow lands at the moment the fight expects it (arena.clipTime).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRig, qinv, qlerp, qmul, qnorm } from './rig.mjs';

const [dir, out = 'src/assets/characters/human/motions.json'] = process.argv.slice(2);
if (!dir) { console.error('usage: node tools/motions/build.mjs <folder> [out.json]'); process.exit(1); }

const HZ = 30;
const D2R = Math.PI / 180;
const rz = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
const ARM_L = rz(90 * D2R), ARM_R = rz(-90 * D2R), NONE = [0, 0, 0, 1];
// the game's bones in order (skeleton.ts BONE_NAMES), with their parents
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];
const FIX = [NONE, NONE, NONE, NONE, NONE, ARM_L, ARM_L, ARM_L, ARM_R, ARM_R, ARM_R, NONE, NONE, NONE, NONE, NONE, NONE];
const side = (f) => ['L', 'R'].flatMap(f);
const RIGS = {
  ual: { file: 'AnimationLibrary_Godot_Standard.glb', bones: ['DEF-hips', 'DEF-spine.002', 'DEF-spine.003', 'DEF-neck', 'DEF-head', ...side((s) => [`DEF-upper_arm.${s}`, `DEF-forearm.${s}`, `DEF-hand.${s}`]), ...side((s) => [`DEF-thigh.${s}`, `DEF-shin.${s}`, `DEF-foot.${s}`])] },
  ual2: { file: 'UAL2_Standard.glb', bones: ['pelvis', 'spine_02', 'spine_03', 'neck_01', 'Head', ...side((s) => [`upperarm_${s.toLowerCase()}`, `lowerarm_${s.toLowerCase()}`, `hand_${s.toLowerCase()}`]), ...side((s) => [`thigh_${s.toLowerCase()}`, `calf_${s.toLowerCase()}`, `foot_${s.toLowerCase()}`])] },
  // (this rig has no neck: half of the head's turn goes to it)
  kay: { file: 'Knight.glb', bones: ['hips', 'spine', 'chest', null, 'head', ...side((s) => [`upperarm.${s.toLowerCase()}`, `lowerarm.${s.toLowerCase()}`, `hand.${s.toLowerCase()}`]), ...side((s) => [`upperleg.${s.toLowerCase()}`, `lowerleg.${s.toLowerCase()}`, `foot.${s.toLowerCase()}`])] },
};
// the reference body the feet are set down with (fractions of height, skeleton.ts humanDims)
const HIP = 0.47, ANKLE = 0.042, SHIN = (HIP - ANKLE) * 0.48, THIGH = HIP - ANKLE - SHIN, HIPX = 0.049;

// what is made: name → source; `parts` are played one after the other ([clip, from, to]); `hit` is the moment of the blow in the source
// (seconds from the start of the parts) and `at` where the made clip has it; `dur` the made clip's length
const SLASH = { dur: 1.1, at: 0.45 }, HIGH = { dur: 1.1, at: 0.5 }, POINT = { dur: 0.9, at: 0.4 };
const MAKE = {
  // cuts
  attack_slash_3: { rig: 'ual2', parts: [['Sword_Regular_A'], ['Sword_Regular_A_Rec']], hit: 0.25, ...SLASH },
  attack_slash_4: { rig: 'ual2', parts: [['Sword_Regular_B'], ['Sword_Regular_B_Rec']], hit: 0.265, ...SLASH },
  attack_slash_5: { rig: 'ual', parts: [['Sword_Attack', 0, 1.3]], hit: 0.42, ...SLASH },
  attack_slash_6: { rig: 'kay', parts: [['2H_Melee_Attack_Slice']], hit: 0.4, ...SLASH },
  attack_slash_7: { rig: 'kay', parts: [['2H_Melee_Attack_Spin', 0, 1.7]], hit: 1.15, ...SLASH },
  attack_slash_8: { rig: 'kay', parts: [['1H_Melee_Attack_Slice_Diagonal']], hit: 0.42, ...SLASH },
  attack_slash_9: { rig: 'kay', parts: [['1H_Melee_Attack_Slice_Horizontal']], hit: 0.27, ...SLASH },
  // blows from above
  attack_overhead_2: { rig: 'kay', parts: [['2H_Melee_Attack_Chop']], hit: 0.84, ...HIGH },
  attack_overhead_3: { rig: 'kay', parts: [['1H_Melee_Attack_Chop']], hit: 0.6, ...HIGH },
  attack_overhead_4: { rig: 'ual2', parts: [['Sword_Regular_C']], hit: 0.67, ...HIGH },
  attack_overhead_5: { rig: 'ual2', parts: [['Sword_Dash_RM', 0, 1.3]], hit: 0.33, ...HIGH },
  // the point, the fist, the boot and the shield's boss
  attack_thrust_3: { rig: 'kay', parts: [['1H_Melee_Attack_Stab']], hit: 0.42, ...POINT },
  attack_thrust_4: { rig: 'kay', parts: [['2H_Melee_Attack_Stab']], hit: 0.42, ...POINT },
  attack_thrust_5: { rig: 'ual', parts: [['Punch_Jab']], hit: 0.17, ...POINT },
  attack_thrust_6: { rig: 'ual', parts: [['Punch_Cross']], hit: 0.25, ...POINT },
  attack_thrust_7: { rig: 'ual2', parts: [['Melee_Hook'], ['Melee_Hook_Rec']], hit: 0.27, ...POINT },
  attack_overhead_6: { rig: 'kay', parts: [['Unarmed_Melee_Attack_Kick']], hit: 0.37, ...HIGH },
  attack_thrust_9: { rig: 'ual2', parts: [['Shield_OneShot']], hit: 0.12, ...POINT },
  // out of the way: a side step either way, a spring back, a dart forward, the roll
  dodge_1: { rig: 'kay', parts: [['Dodge_Left']] },
  dodge_2: { rig: 'kay', parts: [['Dodge_Right']] },
  dodge_3: { rig: 'kay', parts: [['Dodge_Backward']] },
  dodge_4: { rig: 'kay', parts: [['Dodge_Forward']] },
  dodge_5: { rig: 'ual', parts: [['Roll', 0, 1.2]] },
  // struck
  hit_1: { rig: 'ual', parts: [['Hit_Chest']] },
  hit_2: { rig: 'ual', parts: [['Hit_Head']] },
  hit_3: { rig: 'kay', parts: [['Hit_A']] },
  stagger_2: { rig: 'ual2', parts: [['Idle_Shield_Break']] },
  fall_1: { rig: 'ual2', parts: [['Hit_Knockback']], ground: true },
  // the guard between blows
  guard_twohand: { rig: 'kay', parts: [['2H_Melee_Idle']], loop: true },
  guard_shield: { rig: 'ual2', parts: [['Idle_Shield_Loop']], loop: true },
  guard_fists: { rig: 'kay', parts: [['Unarmed_Idle']], loop: true },
};

const rigs = {};
for (const [k, r] of Object.entries(RIGS)) rigs[k] = { ...loadRig(join(dir, r.file)), bones: r.bones };

/** The game's pose of a source pose: 17 local turns and the hips' offset (fractions of height). */
function pose(R, W) {
  const world = R.bones.map((name, b) => {
    if (name === null) return null;
    const i = R.index.get(name);
    if (i === undefined) throw new Error(`no bone ${name}`);
    return qnorm(qmul(qmul(W[i].r, qinv(R.rest[i].r)), FIX[b]));
  });
  if (!world[3]) world[3] = qlerp(world[2], world[4], 0.5);
  const local = world.map((q, b) => (PARENT[b] < 0 ? q : qnorm(qmul(qinv(world[PARENT[b]]), q))));
  const at = (b) => W[R.index.get(R.bones[b])].t, r0 = (b) => R.rest[R.index.get(R.bones[b])].t;
  const leg = (r0(11)[1] - r0(13)[1]);
  const k = (HIP - ANKLE) / leg;
  // in place: the hips stand over the middle of the feet as they did, wherever the source walked to
  const fx = (at(13)[0] + at(16)[0]) / 2 - (r0(13)[0] + r0(16)[0]) / 2, fz = (at(13)[2] + at(16)[2]) / 2 - (r0(13)[2] + r0(16)[2]) / 2;
  const hips = [(at(0)[0] - r0(0)[0] - fx) * k, (at(0)[1] - r0(0)[1]) * k, (at(0)[2] - r0(0)[2] - fz) * k];
  // how high the lower ankle is in the source, over where it rests: the made body's lower ankle is put as high
  const low = Math.min(at(13)[1], at(16)[1]) - r0(13)[1];
  let mine = Infinity;
  for (const s of [1, -1]) {
    const th = s > 0 ? 11 : 14;
    const p = add(rot(world[0], [s * HIPX, 0, 0]), add(rot(world[th], [0, -THIGH, 0]), rot(world[th + 1], [0, -SHIN, 0])));
    mine = Math.min(mine, HIP + hips[1] + p[1]);
  }
  const lift = ANKLE + low * k - mine;
  if (Math.abs(lift) < 0.12) hips[1] += lift;
  return { local, hips };
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
function rot(q, v) { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }

const clips = {};
let bytes = 0;
for (const [name, m] of Object.entries(MAKE)) {
  const R = rigs[m.rig];
  const parts = m.parts.map(([clip, from = 0, to]) => { const c = R.clips.get(clip); if (!c) throw new Error(`no motion ${clip}`); return { c, from, to: to ?? c.dur }; });
  const total = parts.reduce((a, p) => a + p.to - p.from, 0);
  const at = (t) => { let u = t; for (const p of parts) { const l = p.to - p.from; if (u <= l || p === parts[parts.length - 1]) return pose(R, p.c.at(p.from + Math.min(u, l))); u -= l; } };
  const dur = m.dur ?? total;
  // time warped in two pieces, so the blow lands where it should
  const src = (t) => (m.hit === undefined ? (t / dur) * total : t <= m.at ? (t / m.at) * m.hit : m.hit + ((t - m.at) / (dur - m.at)) * (total - m.hit));
  const frames = Math.max(2, Math.round(dur * HZ) + 1);
  const data = new Int16Array(frames * (17 * 4 + 3));
  let prev = null;
  for (let f = 0; f < frames; f++) {
    const p = at(src((f / (frames - 1)) * dur));
    p.local.forEach((q, b) => {
      let s = q;
      if (prev) { const o = prev[b]; if (o[0] * q[0] + o[1] * q[1] + o[2] * q[2] + o[3] * q[3] < 0) s = q.map((c) => -c); }
      p.local[b] = s;
      for (let c = 0; c < 4; c++) data[f * 71 + b * 4 + c] = Math.round(s[c] * 32000);
    });
    prev = p.local;
    for (let c = 0; c < 3; c++) data[f * 71 + 68 + c] = Math.round(Math.max(-3.9, Math.min(3.9, p.hips[c])) * 8000);
  }
  const b64 = Buffer.from(data.buffer).toString('base64');
  bytes += b64.length;
  clips[name] = { dur: Math.round(dur * 1000) / 1000, frames, ...(m.loop ? { loop: true } : {}), ...(m.ground ? { ground: true } : {}), data: b64 };
}
writeFileSync(out, `{\n${Object.entries(clips).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
console.log(`${Object.keys(clips).length} motions, ${(bytes / 1024).toFixed(0)} KB`);
