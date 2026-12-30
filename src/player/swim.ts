// The body in deep water (docs/HERO.md §Swimming): it floats with its head out, dives at a press of the dodge key and swims where the
// view looks, holds its breath below, and is soon worn out in mail. A horse wades and swims with her rider on her (body.ts). Pure over the nav, like body.ts.
import { angleDiff, clamp } from '../core/math';
import type { MoveResult, NavApi } from '../agents/types';
import type { BodyEnv, BodyState } from './body';
import type { InputState } from './types';

export interface SwimState {
  /** Under the water by his own will. */
  dive: boolean;
  /** Breath held, 1 (full) … 0 (none left). */
  air: number;
  /** Seconds without air. */
  choke: number;
  /** Height of the water's surface here (m), and how deep it is. */
  surface: number;
  deep: number;
  /** Seconds in the water. */
  t: number;
  /** 0 treading water … 1 stretched out and swimming. */
  flat: number;
}

/** Water this deep takes him off his feet, and this shallow lets him stand again (m). */
export const SWIM_IN = 1.45;
export const SWIM_OUT = 1.28;
/** A horse swims when it is deeper than this: her back is awash and her rider wet to the thigh (m). */
export const HORSE_FLOATS = 1.35;
/** There is no diving in less than this. */
export const DIVE_MIN = 1.9;
const SPEED = 1.55, FAST = 2.7;
/** Feet below the surface: treading water, and stretched out. */
const TREAD = 1.42, STRETCHED = 1.06;
/** The feet are at least this far under when he is under (the pelvis, where the body turns, well below the surface). */
const UNDER = 2.05;
const RISE = 1.9;

/** How long a breath lasts below (s): a fit man holds it half a minute and more. */
export function airSeconds(endurance: number): number { return 20 + 1.1 * clamp(endurance, 1, 30); }

/** What he carries drags at him: 0 in his shirt … 1 in full harness with a pack. */
export function drag(weight: number, capacity: number): number { return capacity > 0 ? clamp((weight / capacity - 0.15) / 0.6, 0, 1) : 0; }

const mr: MoveResult = { x: 0, z: 0, blocked: false, wading: false };

export function enterWater(b: BodyState, surface: number, deep: number): void {
  b.swim = { dive: false, air: 1, choke: 0, surface, deep, t: 0, flat: 0 };
  b.sitting = false; b.onWalk = false; b.ladder = null; b.dodgeT = 0; b.wading = false;
}

/** Is it deep here for one standing at height `y` (not over it, on a bridge)? */
export function outOfDepth(nav: NavApi, x: number, z: number, y: number): { surface: number; bed: number } | null {
  const w = nav.waterAt?.(x, z);
  return w && w.surface - w.bed > SWIM_IN && y < w.surface - 0.6 ? w : null;
}

export function stepSwim(b: BodyState, input: InputState, env: BodyEnv, dt: number): void {
  const s = b.swim!, t = env.traits, st = b.stamina, nav = env.nav;
  s.t += dt;
  b.px = b.x; b.py = b.y; b.pz = b.z; b.pyaw = b.yaw;
  const cy = Math.cos(input.cameraYaw), sy = Math.sin(input.cameraYaw);
  let f = env.frozen ? 0 : input.forward, r = env.frozen ? 0 : input.right;
  const mag = Math.min(1, Math.hypot(f, r));
  if (mag > 0.05) { const l = Math.hypot(f, r); f /= l; r /= l; }
  // camera-right is −x at yaw 0 (the convention of body.ts)
  const dirX = sy * f - cy * r, dirZ = cy * f + sy * r;
  if (env.dodge && !env.frozen) s.dive = !s.dive && s.deep > DIVE_MIN;
  const heavy = drag(t.weight, t.capacity);
  const hard = input.sprint && mag > 0.05 && !st.exhausted;
  const want = mag > 0.05 ? (hard ? FAST : SPEED) * mag * (1 - 0.45 * heavy) * (st.exhausted ? 0.6 : 1) : 0;
  b.speed += clamp(want - b.speed, -3.5 * dt, 3 * dt);
  b.baseSpeed = want; b.gait = mag > 0.05 ? 'walk' : 'idle'; b.turning = false;
  if (mag > 0.05) { const off = angleDiff(b.yaw, Math.atan2(dirX, dirZ)); b.yaw += clamp(off, -3.6 * dt, 3.6 * dt); }
  else if (input.faceCamera) { const off = angleDiff(b.yaw, input.cameraYaw); b.yaw += clamp(off, -3.6 * dt, 3.6 * dt); }
  b.hx = Math.sin(b.yaw); b.hz = Math.cos(b.yaw);
  s.flat += ((b.speed > 0.5 ? 1 : 0) - s.flat) * (1 - Math.exp(-dt * 3.2));
  // below, he goes where he looks: the view's pitch takes the pace between along and up or down
  const look = s.dive && f > 0.3 ? clamp(input.aim?.dy ?? 0, -0.85, 0.85) : 0;
  const along = s.dive ? Math.sqrt(1 - look * look) : 1;
  if (b.speed > 1e-3) {
    nav.swimmer = true;
    nav.move(b.x, b.z, b.hx * b.speed * along * dt, b.hz * b.speed * along * dt, 0.35, mr);
    nav.swimmer = false;
    const dx = mr.x - b.x, dz = mr.z - b.z;
    b.vx = dx / dt; b.vz = dz / dt; b.odometer += Math.hypot(dx, dz); b.blocked = mr.blocked;
    b.x = mr.x; b.z = mr.z;
  } else { b.vx = b.vz = 0; b.blocked = false; }
  const w = nav.waterAt?.(b.x, b.z) ?? null;
  if (!w || w.surface - w.bed < SWIM_OUT) {
    // his feet find the bottom
    b.swim = null;
    b.y = w ? w.bed : nav.groundY(b.x, b.z);
    return;
  }
  s.surface = w.surface; s.deep = w.surface - w.bed;
  if (s.dive && s.deep < DIVE_MIN - 0.25) s.dive = false;
  if (s.dive) {
    const top = w.surface - UNDER, low = Math.min(top, w.bed + 0.25);
    let vy = look * b.speed * 1.25;
    if (b.y > top + 0.02) vy = Math.min(vy, -RISE * 0.8); // still going down head first
    else if (look > 0.3 && b.y > top - 0.12) s.dive = false; // swum up to the light
    b.y = b.y > top + 0.02 ? b.y + vy * dt : clamp(b.y + vy * dt, low, top);
    s.air = Math.max(0, s.air - dt / airSeconds(t.endurance));
  } else {
    const float = w.surface - (TREAD + (STRETCHED - TREAD) * s.flat);
    b.y += clamp(float - b.y, -RISE * 1.6 * dt, RISE * dt);
    // worn out in his harness he cannot keep his mouth above it
    if (st.exhausted && heavy > 0.25) s.air = Math.max(0, s.air - dt / 14);
    else if (b.y > float - 0.5) s.air = Math.min(1, s.air + dt / 2.5);
    else s.air = Math.max(0, s.air - dt / airSeconds(t.endurance));
  }
  s.choke = s.air <= 0 ? s.choke + dt : 0;
  // breath of the other kind: it goes with the pace and the load; lying still in the water in light clothes one rests
  const cost = (hard ? 3.6 : mag > 0.05 ? 0.7 : -1.6) + heavy * 2.6;
  st.value = clamp(st.value - cost * dt, 0, st.max);
  if (st.value <= 0) st.exhausted = true; else if (st.value > st.max * 0.25) st.exhausted = false;
}
