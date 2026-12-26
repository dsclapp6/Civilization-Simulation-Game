// Pure movement rules of the player's body (SPEC §5 stats, §22 controls): gaits, speed modifiers,
// stamina and turning. No sim state, no DOM — the body (body.ts) applies them every sub-step.
import { angleDiff, clamp } from '../core/math';
import type { AnimState } from '../core/view';

// ---- gaits (m/s) ----
// (Owner's pass, Dec 2026: much quicker than life. A jog is the default, the run — Shift, or R to keep it on — nearly twice that.)
export const WALK_SPEED = 1.6;
export const RUN_SPEED = 4.2;
export const SPRINT_SPEED = 7.8;
// A horse is the fast way to go: its easiest pace is nearly a man's run, its gallop more than twice it. The zone's own riders
// (agents/pace.ts) are a little slower, so a good horse gets away. Shift (or R) canters, and held for GALLOP_AFTER seconds the horse
// breaks into a gallop; X walks it. The couched lance of the combat module wants 4.5 m/s or more: any pace but the walk couches it.
export const RIDE_WALK = 2.2;
export const RIDE_TROT = 7;
export const RIDE_CANTER = 11.5;
export const RIDE_GALLOP = 17;
/** Seconds Shift is held at a canter before the horse gallops. */
export const GALLOP_AFTER = 0.8;

export type FootGait = 'walk' | 'run' | 'sprint';
export type RideGait = 'walk' | 'trot' | 'canter' | 'gallop';
export type Gait = FootGait | RideGait;

export function footSpeed(g: FootGait): number { return g === 'walk' ? WALK_SPEED : g === 'run' ? RUN_SPEED : SPRINT_SPEED; }
export function rideSpeed(g: RideGait): number { return g === 'walk' ? RIDE_WALK : g === 'trot' ? RIDE_TROT : g === 'canter' ? RIDE_CANTER : RIDE_GALLOP; }

/** Collision radius of a walking person / a horse and rider (m). */
export const FOOT_RADIUS = 0.35;
export const RIDE_RADIUS = 0.8;

// ---- modifiers ----

/** Agility ±10 % around 10 (SPEC §5). */
export function agilityFactor(agility: number): number { return clamp(1 + 0.02 * (agility - 10), 0.85, 1.12); }

/** Small children have short legs and the old slow down after ~45 (youths are already slower through their trained stats). */
export function ageFactor(age: number): number {
  if (age < 12) return clamp(0.8 + 0.0167 * age, 0.8, 1);
  if (age <= 45) return 1;
  return clamp(1 - 0.008 * (age - 45), 0.6, 1);
}

/** Carrying more than ~60 % of capacity slows you; a full load halves the pace. */
export function loadFactor(weight: number, capacity: number): number {
  if (capacity <= 0) return 1;
  const load = weight / capacity;
  if (load <= 0.6) return 1;
  return clamp(1 - (load - 0.6) * 1.25, 0.5, 1);
}

/** `rise` = metres climbed per metre walked (negative downhill). */
export function slopeFactor(rise: number): number {
  // uphill is felt, not suffered: a steep path costs a good quarter of the pace, never more
  if (rise > 0.08) return clamp(1 - 0.65 * (rise - 0.08), 0.72, 1);
  if (rise < -0.45) return clamp(1 + 0.6 * (rise + 0.45), 0.6, 1); // too steep to hurry down
  if (rise < -0.04) return 1.06;
  return 1;
}

/** Skilled riders get a little more out of a horse. */
export function ridingFactor(level: number): number { return 1 + 0.01 * clamp(level, 0, 20); }

/** Wading through a ford or shallows. */
export const WADE_FACTOR = 0.55;

// ---- stamina ----

/** Endurance sets the pool (SPEC §5): END 10 ⇒ 100. */
export function maxStamina(endurance: number): number { return Math.round(30 + 7 * endurance); }

/** Sleepiness (docs/HERO.md §Nights): with less than half his rest left a man has less breath to spend, down to half of it when he can hardly stand. */
export function tiredFactor(rest: number): number { return rest >= 0.5 ? 1 : clamp(0.5 + rest, 0.5, 1); }
/** In a fight the blood is up: he has more breath than on his best morning, however tired he came to it; it goes when the fight has gone. */
export const BATTLE_BREATH = 1.15;
export const BATTLE_FADES = 30;

// A long run is possible: a fit man runs half a minute before his wind goes, and then jogs on (never a crawl) until it is back.
export const SPRINT_DRAIN = 3.4;
export const GALLOP_DRAIN = 1.6;
export const CANTER_DRAIN = 0.5;
export const DODGE_COST = 9;
/** Out of breath until this share of the pool is back. */
export const RECOVER_FRACTION = 0.25;

export interface StaminaState { value: number; max: number; exhausted: boolean }

export interface StaminaInput {
  dt: number;
  sprinting: boolean;
  galloping: boolean;
  /** Cantering (additive: absent = no). */
  cantering?: boolean;
  moving: boolean;
  sitting: boolean;
  /** Drain per second from heavy work (0 when idle). */
  effort: number;
  /** Hunger need 0..1 (1 = fed): a starving body recovers slowly. */
  hunger: number;
  /** Rest need 0..1 (1 = rested). */
  rest: number;
  // ---- additive (breath after a sprint): absent = an average, fit, unburdened grown man at a standstill-or-jog as before ----
  /** Ground speed (m/s): at a walk or standing the breath comes back fast, at a jog it comes slowly. Absent: `moving` decides (a jog). */
  speed?: number;
  endurance?: number;
  age?: number;
  /** Carried weight over capacity (0..); a heavy load slows the breath too. */
  load?: number;
  /** Health 0..1 (1 = whole): the hurt get their wind back slowly. */
  hp?: number;
}

/** Breath that comes back per second, as a share of the pool: sitting, standing, at a walk, at a jog. A few seconds of rest and you can sprint again. */
export const REGEN_SIT = 0.2;
export const REGEN_STAND = 0.16;
export const REGEN_WALK = 0.12;
export const REGEN_JOG = 0.06;
/** At or below this speed (m/s) you are "walking": the slow walk (1.6) and the ride's walk (2.2) are under it, the jog (4.2) over. */
export const WALK_BREATH_SPEED = 2.4;

/** Breath regained per second as a share of the pool (before the pool is multiplied in). */
export function breathRate(i: StaminaInput): number {
  const moving = i.speed !== undefined ? i.speed > 0.2 : i.moving;
  const walking = i.speed !== undefined ? i.speed <= WALK_BREATH_SPEED : false;
  let r = i.sitting ? REGEN_SIT : !moving ? REGEN_STAND : walking ? REGEN_WALK : REGEN_JOG;
  if (i.endurance !== undefined) r *= clamp(0.6 + 0.04 * i.endurance, 0.7, 1.4);
  if (i.age !== undefined && i.age > 45) r *= clamp(1 - 0.012 * (i.age - 45), 0.55, 1);
  if (i.load !== undefined && i.load > 0.6) r *= clamp(1 - (i.load - 0.6) * 1.25, 0.5, 1);
  if (i.hp !== undefined && i.hp < 1) r *= clamp(0.5 + 0.5 * i.hp, 0.5, 1);
  if (i.hunger < 0.2) r *= 0.5; else if (i.hunger < 0.5) r *= 0.8;
  if (i.rest < 0.2) r *= 0.7;
  return r;
}

export function stepStamina(s: StaminaState, i: StaminaInput): void {
  let delta = 0;
  if (i.sprinting) delta -= SPRINT_DRAIN;
  else if (i.galloping) delta -= GALLOP_DRAIN;
  else if (i.cantering) delta -= CANTER_DRAIN;
  if (i.effort > 0) delta -= i.effort;
  if (delta === 0) delta = breathRate(i) * s.max;
  s.value = clamp(s.value + delta * i.dt, 0, s.max);
  if (s.value <= 0) s.exhausted = true;
  else if (s.exhausted && s.value >= s.max * RECOVER_FRACTION) s.exhausted = false;
}

// ---- gait selection ----

export interface GaitInput {
  sprint: boolean; walkToggle: boolean; exhausted: boolean; stamina: number;
  /** On a horse: seconds the sprint key has been held (a gallop after GALLOP_AFTER). */
  sprintHeld?: number;
}

export function pickFootGait(i: GaitInput): FootGait {
  if (i.walkToggle) return 'walk';
  if (i.sprint && !i.exhausted && i.stamina > 0) return 'sprint';
  return 'run';
}

export function pickRideGait(i: GaitInput): RideGait {
  if (i.walkToggle) return 'walk';
  if (i.sprint && !i.exhausted && i.stamina > 0) return (i.sprintHeld ?? 0) >= GALLOP_AFTER ? 'gallop' : 'canter';
  return 'trot';
}

/** Which locomotion clip to play for a ground speed (m/s of the base gait, before sim-speed scaling). */
export function footAnim(speed: number, carrying: boolean): AnimState {
  if (speed < 0.15) return 'idle';
  if (speed <= 2.5) return carrying ? 'carry_walk' : 'walk';
  if (speed <= 5.6) return 'run';
  return 'sprint';
}

export function rideAnim(speed: number): { human: AnimState; horse: 'idle' | 'walk' | 'trot' | 'gallop' } {
  if (speed < 0.15) return { human: 'ride_idle', horse: 'idle' };
  if (speed <= 2.8) return { human: 'ride_walk', horse: 'walk' };
  if (speed <= 5.2) return { human: 'ride_trot', horse: 'trot' };
  // a canter is drawn with the gallop clip at its own (slower) cycle: the clip follows `moveSpeed`
  return { human: 'ride_gallop', horse: 'gallop' };
}

// ---- turning and acceleration ----

/** Moves `current` toward `target` by at most `maxStep`. */
export function approach(current: number, target: number, maxStep: number): number {
  if (current < target) return Math.min(target, current + maxStep);
  return Math.max(target, current - maxStep);
}

/** Turns `yaw` toward `target` at `rate` rad/s (shortest way). */
export function turnToward(yaw: number, target: number, rate: number, dt: number): number {
  const d = angleDiff(yaw, target);
  const step = rate * dt;
  return yaw + clamp(d, -step, step);
}

/** Heavy work costs stamina per second (animation → effort). */
export function workEffort(anim: AnimState | undefined): number {
  switch (anim) {
    case 'work_hoe': case 'work_scythe': case 'work_axe': case 'work_pick': case 'work_dig': case 'work_lift': case 'work_hammer': case 'work_saw': case 'work_sledge': case 'work_rake':
    case 'work_plough':
      return 0.9;
    case 'work_sickle': case 'work_sow': case 'work_stir': case 'work_knead': case 'work_milk':
      return 0.45;
    default:
      return 0;
  }
}
