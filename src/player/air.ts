// Off the ground (docs/HERO.md §Jumping and falling): a jump, a vault over what stands in the way, a fall from a height, a rider
// thrown from his horse. One flight for all of them: the way he was going when his feet left the ground, the pull of the earth, and the
// first floor, table top, wall-walk or water under him. What the height does to him is the controller's (fallHurts).
import type { Thing, Things } from '../agents/nav/things';
import type { MoveResult, NavApi } from '../agents/types';
import { clamp } from '../core/math';
import type { BodyEnv, BodyState } from './body';

export interface AirState {
  kind: 'jump' | 'vault' | 'fall' | 'thrown';
  vx: number; vy: number; vz: number;
  /** The highest his feet have been: the fall is counted from there. */
  top: number;
  t: number;
  /** How long it will last on level ground (the pose is fitted to it). */
  dur: number;
  /** From a wall-walk: held to it until he is past its edge, then nothing is in his way till he is down. */
  wall: boolean;
  free: boolean;
}

/** A little stronger than the earth's: a jump that hangs in the air feels like the moon. */
export const GRAVITY = 14;
export const JUMP_COST = 7;
/** What a man's jump, his jump under a roof and a horse's jump rise to (m). */
const JUMP_H = 0.95, INDOOR_H = 0.36, HORSE_H = 1.28;
/** The highest thing he gets over with a hand on it, and how deep it may be to be crossed rather than climbed on. */
export const VAULT_H = 1.4;
const VAULT_DEEP = 1.7;
/** Slower than this a horse does not jump (m/s). */
export const HORSE_JUMP_SPEED = 3.4;
/** A drop of this much is landed without harm (m). */
export const SAFE_DROP = 3.1;

const up = (h: number): number => Math.sqrt(2 * GRAVITY * h);

/** The share of his whole health a drop of `h` metres costs: a sprain from a loft, broken bones from a wall, death from a tower. */
export function fallHurts(h: number): number { return h <= SAFE_DROP ? 0 : Math.min(1, 0.05 + (h - SAFE_DROP) * 0.085); }

/** Seconds until he is down again, from this height above the floor under him. */
export function airLeft(a: AirState, above: number): number { return (a.vy + Math.sqrt(Math.max(0, a.vy * a.vy + 2 * GRAVITY * Math.max(0, above)))) / GRAVITY; }

export function launch(b: BodyState, kind: AirState['kind'], vx: number, vy: number, vz: number): AirState {
  b.air = { kind, vx, vy, vz, top: b.y, t: 0, dur: Math.max(0.3, (2 * Math.max(0, vy)) / GRAVITY), wall: b.onWalk, free: false };
  b.sitting = false; b.dodgeT = 0; b.onThing = false; b.ladder = null;
  return b.air;
}

/** How far through a thing the way (hx, hz) goes, at most (m). */
function through(t: Thing, hx: number, hz: number): number {
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  const lx = Math.abs(hx * c - hz * s), lz = Math.abs(hx * s + hz * c);
  return Math.min(lx > 1e-3 ? (2 * t.hw) / lx : 99, lz > 1e-3 ? (2 * t.hd) / lz : 99);
}

/** Space: up he goes, over what is in the way if he can, or on to it. False if this is no moment to jump. */
export function jump(b: BodyState, env: BodyEnv, dirX: number, dirZ: number, mag: number): boolean {
  const nav = env.nav;
  if (b.air || b.lock || b.swim || b.rung || b.landT > 0) return false;
  if (b.mounted) {
    if (b.speed < HORSE_JUMP_SPEED) return false;
    launch(b, 'jump', Math.sin(b.yaw) * b.speed, up(HORSE_H), Math.cos(b.yaw) * b.speed);
    return true;
  }
  if (b.stamina.value < JUMP_COST || b.stamina.exhausted) return false;
  b.stamina.value -= JUMP_COST;
  const hx = mag > 0.05 ? dirX : Math.sin(b.yaw), hz = mag > 0.05 ? dirZ : Math.cos(b.yaw);
  const inside = !!nav.interiorAt && nav.interiorAt(b.x, b.z, b.y) >= 0;
  const things: Things | undefined = nav.things;
  const t = !b.onWalk && !b.onThing ? things?.ahead(b.x, b.z, hx, hz, 0.55 + 0.42 + b.speed * 0.12) ?? null : null;
  const deep = t ? through(t, hx, hz) : 0, over = deep <= VAULT_DEEP;
  if (t && t.h > 0.3 && t.h <= VAULT_H && !(inside && t.h > 1) && (over || t.flat)) {
    const vy = up(Math.max(0.35, t.h + (over ? -0.1 : 0.22))), time = (2 * vy) / GRAVITY;
    const v = over ? clamp((deep + 1.45) / time, 2.2, 6.5) : 2.6;
    launch(b, 'vault', hx * v, vy, hz * v);
    b.yaw = Math.atan2(hx, hz);
    return true;
  }
  const v = mag > 0.05 ? Math.max(2.2, b.speed) : 0;
  launch(b, 'jump', hx * v, up(inside ? INDOOR_H : JUMP_H), hz * v);
  return true;
}

const mr: MoveResult = { x: 0, z: 0, blocked: false, wading: false };
const wm = { x: 0, z: 0, y: 0, blocked: false, fell: false };

/** The highest thing that will hold him under (x, z), for feet at height y. */
export function footing(nav: NavApi, x: number, z: number, y: number, foot: boolean): { y: number; walk: boolean; thing: boolean } {
  const g = nav.groundY(x, z);
  let best = nav.floorY ? nav.floorY(x, z, y) : g;
  let walk = false, thing = false;
  if (nav.walkTopAt && y > g + 1.5) {
    const top = nav.walkTopAt(x, z, y);
    if (top === top && top <= y + 0.35 && top >= best - 0.05 && (!nav.interiorAt || nav.interiorAt(x, z, top) < 0)) { best = top; walk = true; }
  }
  if (foot && nav.things) {
    const h = nav.things.topAt(x, z, Math.max(0, y - g));
    if (h > 0 && g + h > best + 0.05) { best = g + h; walk = false; thing = true; }
  }
  return { y: best, walk, thing };
}

/** Is there anything of the walk under him or just before him along his way? Past its edge he falls free. */
function overEdge(nav: NavApi, x: number, z: number, y: number, vx: number, vz: number): boolean {
  const v = Math.hypot(vx, vz);
  if (v < 0.5 || !nav.walkTopAt) return false;
  for (const d of [0.9, 1.6, 2.4]) {
    const tx = x + (vx / v) * d, tz = z + (vz / v) * d;
    const top = nav.walkTopAt(tx, tz, y);
    if (!(top === top) && nav.walkable(tx, tz)) return true;
  }
  return false;
}

/** One sub-step of the flight. */
export function stepAir(b: BodyState, env: BodyEnv, dt: number): void {
  const a = b.air!, nav = env.nav, foot = b.mounted === null;
  a.t += dt;
  a.vy -= GRAVITY * dt;
  const dx = a.vx * dt, dz = a.vz * dt;
  const x0 = b.x, z0 = b.z, y0 = b.y;
  if (a.wall && !a.free && nav.walkMove) {
    nav.walkMove(b.x, b.z, dx, dz, b.y, wm);
    if (wm.blocked || wm.fell) { if (overEdge(nav, b.x, b.z, b.y, a.vx, a.vz)) a.free = true; else { b.x = wm.x; b.z = wm.z; } } else { b.x = wm.x; b.z = wm.z; }
  }
  if (a.free) { b.x += dx; b.z += dz; }
  else if (!a.wall) {
    const n = nav as NavApi & { light?: boolean };
    // (a hand on it and over: what he vaults is not in his way)
    if (a.kind === 'vault') n.light = true;
    if (foot) nav.swimmer = true;
    nav.move(b.x, b.z, dx, dz, foot ? 0.3 : 0.6, mr, nav.floorY ? b.y : undefined);
    nav.swimmer = false;
    if (a.kind === 'vault') n.light = false;
    if (a.kind !== 'thrown') env.firm?.(b.x, b.z, mr, foot ? 0.26 : 0.55, b.y, dt);
    b.x = mr.x; b.z = mr.z;
    if (mr.blocked && a.kind !== 'vault') { a.vx *= 0.9; a.vz *= 0.9; }
  }
  b.vx = (b.x - x0) / dt; b.vz = (b.z - z0) / dt;
  b.odometer += Math.hypot(b.x - x0, b.z - z0);
  b.y += a.vy * dt;
  a.top = Math.max(a.top, b.y);
  b.speed = Math.hypot(b.vx, b.vz); b.baseSpeed = b.speed; b.blocked = false;
  // over a roof or a wall's foot there is no landing: on he goes till there is ground under him
  // (asked from where he was: one quick step must not carry him through a table's top)
  const f = footing(nav, b.x, b.z, Math.max(b.y, y0 - 0.02), foot);
  if (a.free && !f.walk && !nav.walkable(b.x, b.z) && b.y <= f.y + 0.4) { b.y = f.y + 0.4; a.vy = Math.max(a.vy, -1); const v = Math.hypot(a.vx, a.vz) || 1; if (v < 3) { a.vx *= 3 / v; a.vz *= 3 / v; } if (a.t < 6) return; }
  if (a.vy <= 0 && b.y <= f.y) {
    const drop = a.top - f.y;
    b.y = f.y; b.onWalk = f.walk; b.onThing = f.thing;
    b.air = null;
    b.landT = foot ? clamp(0.12 + drop * 0.05, 0.12, 0.7) : 0;
    b.speed = Math.min(b.speed, foot ? 5 : 20);
    b.landed = drop;
    const w = nav.waterAt?.(b.x, b.z);
    if (drop > SAFE_DROP && !(w && w.surface - w.bed > 1.2)) b.fell = drop;
  }
}
