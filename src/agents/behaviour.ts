// What an agent does each step: re-read its intention from the schedule, walk, steer around others,
// carry out the micro-behaviour at its spot (work loops with breaks, chatting, archery, play,
// errands), and react to the player (look, greet, kneel, wave). Everything here is visual: the
// macro tier stays the truth, so none of it touches simulation state or random streams.
import { angleDiff, clamp, distToSegment, hash01, smoothstep, yawTo } from '../core/math';
import type { AnimState, CarryLook, HeldItem } from '../core/view';
import { ageYears, hasFlag } from '../sim/state';
import { Agent, Ph, St } from './agent';
import { DAY_SECONDS } from '../core/time';
import { ACCEL, DECEL, ENTER_RADIUS, JOG_END, JOG_START, LATE_OK, SEEN_RADIUS, WARP_FAR, WARP_MAX, WARP_NEAR } from './config';
import { DETOUR, GROUND_MAX, HORSE_ACCEL, HORSE_CANTER, HORSE_DECEL, HORSE_GALLOP, MAX_HURRY, RUN_CLIP_OFF, RUN_CLIP_ON, WALK_TOP, gaitSpeed, horseSpeed, loadFactor, rideClips } from './pace';
import { Mode, type Intent } from './schedule';
import { stopAt, type YardStop } from '../sim/workyards';
import type { AgentGait } from './types';
import type { Zone } from './zone';

const TURN_RATE = 7;
const TWO_PI = Math.PI * 2;

// ---------------------------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------------------------

function turnToward(cur: number, target: number, maxStep: number): number {
  const d = angleDiff(cur, target);
  if (Math.abs(d) <= maxStep) return target;
  return cur + (d > 0 ? maxStep : -maxStep);
}

/** Per-agent pseudo-random in [0, 1), advancing with a counter (visual variation only). */
function rnd(a: Agent, salt: number): number { return hash01(a.personId, a.counter++, salt); }

/** The tool a kind of work cannot be done without. */
const TOOL_OF: Partial<Record<AnimState, HeldItem>> = {
  work_axe: 'axe', work_dig: 'spade', work_hammer: 'hammer', work_hoe: 'hoe', work_rake: 'rake', work_saw: 'saw', work_scythe: 'scythe', work_sickle: 'sickle',
  work_pick: 'pick', work_sledge: 'sledge', work_stir: 'ladle', work_spin: 'distaff',
};

/** What is lifted at a place, by the name of the errand: a man who stoops and rises with nothing in his hands looks to be at his prayers. */
export function liftLoad(label: string): CarryLook {
  if (/water|well|butt|milk|ale|brew/i.test(label)) return 'bucket';
  if (/wood|kindling|log|fuel|plank|beam|timber|charcoal/i.test(label)) return 'bundle_wood';
  if (/flour|grain|corn|malt|sack|meal|wool|salt|seed/i.test(label)) return 'sack';
  if (/stone|rubble|ore|brick/i.test(label)) return 'stone';
  if (/sheaf|sheaves|hay|straw/i.test(label)) return 'sheaf';
  if (/barrel|cask|tun/i.test(label)) return 'barrel';
  return 'basket';
}

/** Nobody works at nothing: hands that are empty at a task are given what the task is done with, for as long as it lasts. */
function furnish(a: Agent): void {
  const d = a.draw;
  if (a.lent !== '' && a.lent !== d.anim) { if (a.lent === 'work_lift') { if (d.carry === a.lentWhat) d.carry = 'none'; } else if (d.mainHand === a.lentWhat) d.mainHand = 'none'; a.lent = ''; }
  if (d.anim === 'work_lift') {
    if (d.carry === 'none' && d.mainHand === 'none') { d.carry = liftLoad(a.intentLabel); a.lent = 'work_lift'; a.lentWhat = d.carry; }
    return;
  }
  const t = TOOL_OF[d.anim];
  if (t && d.mainHand === 'none') { d.mainHand = t; a.lent = d.anim; a.lentWhat = t; }
}

function setAnim(a: Agent, anim: AnimState): void {
  const d = a.draw;
  if (d.anim !== anim) { d.anim = anim; d.animTime = 0; }
}

const WORK_ANIMS: ReadonlySet<AnimState> = new Set<AnimState>([
  'work_hoe', 'work_scythe', 'work_sickle', 'work_sow', 'work_hammer', 'work_axe', 'work_pick', 'work_saw', 'work_dig', 'work_stir',
  'work_lift', 'work_spin', 'work_knead', 'work_milk', 'work_rake', 'work_sledge', 'work_pour', 'work_bellows', 'work_grind',
  'work_plough', 'work_goad',
]);

function warp(dist: number): number {
  return 1 + (WARP_MAX - 1) * smoothstep(WARP_NEAR, WARP_FAR, dist);
}

// ---------------------------------------------------------------------------------------------
// planning: from the schedule's intent to a target, a look and a way of being there
// ---------------------------------------------------------------------------------------------

function signature(I: Intent): number {
  let h = I.activity.length * 131 + (I.indoors ? 7 : 0) + (I.away ? 13 : 0) + (I.leaving ? 19 : 0) + I.mode * 17;
  // (at the plough his place moves with the team: that is no change of plan)
  if (I.mode !== Mode.Plough) { h = (h * 31 + Math.round(I.x * 2)) | 0; h = (h * 31 + Math.round(I.z * 2)) | 0; }
  h = (h * 31 + I.building) | 0;
  h = (h * 31 + I.anim.length * 3 + I.anim.charCodeAt(I.anim.length - 1)) | 0;
  h = (h * 31 + I.main.length * 5 + I.main.charCodeAt(0)) | 0;
  h = (h * 31 + I.carry.length) | 0;
  h = (h * 31 + I.group) | 0;
  h = (h * 31 + Math.round(I.elev)) | 0;
  if (I.rounds) h = (h * 31 + I.rounds.length * 7 + Math.round(I.roundS) + I.label.length * 3) | 0;
  if (I.ride) h = (h * 31 + 23) | 0;
  return h;
}

/** Reads the schedule and (re)points the agent: new target, look and behaviour when anything changed. */
export function replan(z: Zone, a: Agent, spawning: boolean): void {
  const I = z.I;
  z.sched.intent(a.person, z.now, I);
  // look again when the person is due to set out for their next place, and now and then in between
  const next = I.travel < 1 ? I.until : Math.max(I.leave, z.now + 0.002);
  a.replanAt = Math.min(next, z.now + 0.012 + 0.004 * ((a.personId * 7) % 5));
  // a walk the schedule has under way is due to end at `arrive` (they set out early enough for their own pace); otherwise no deadline
  a.arriveBy = I.travel < 1 ? I.arrive : z.now;
  const due = I.travel < 1;
  const sig = signature(I);
  if (sig === a.sig && !spawning) return;
  // a man on a post whose day has changed (the alert is over) goes down the stair inside and is seen at his next place a little later
  if (!spawning && a.elev > 0.5 && I.elev <= 0.5 && a.control === 'ai') { a.dead = true; z.hide(a.personId, z.now + 0.011); return; }
  const hadSpot = a.sig !== 0;
  a.sig = sig;
  a.activity = I.away || I.leaving ? 'travel' : I.activity;
  a.intentLabel = I.label; a.baseLabel = I.label;
  a.mode = I.mode;
  a.hitched = false;
  a.group = I.group;
  a.anim = I.anim === 'walk' || I.anim === 'run' || I.anim === 'carry_walk' ? 'idle' : I.anim;
  a.main = I.main; a.off = I.off; a.carry = I.carry; a.back = I.back; a.seat = I.seat;
  a.radiusWander = I.radius;
  a.facing = NaN;
  a.leg = 0; a.ph = Ph.Work; a.timer = WORK_ANIMS.has(a.anim) ? 6 + 24 * rnd(a, 3) : 2 + 8 * rnd(a, 3);
  a.bx = I.bx; a.bz = I.bz;
  a.wantIn = false; a.wantAway = false; a.wantUp = false;
  a.rounds = I.rounds; a.roundS = I.roundS; a.stop = -1;
  a.draw.gearTier = undefined; a.draw.fightStance = undefined; a.draw.animVariant = undefined;
  a.building = I.building;
  a.tyaw = I.yaw;
  if (I.away || I.leaving) {
    a.wantAway = true;
    a.tx = Number.isFinite(I.exitX) ? I.exitX : I.x; a.tz = Number.isFinite(I.exitZ) ? I.exitZ : I.z;
    a.carry = I.carry;
  } else if (I.indoors && I.building >= 0) {
    a.wantIn = true;
    if (z.nav.doorInto(I.building, z.door)) { a.tx = z.door.x; a.tz = z.door.z; a.tyaw = z.door.yaw; } else { a.tx = I.x; a.tz = I.z; }
  } else if (I.elev > 0.5 && !spawning && a.elev <= 0.5) {
    // a post on a wall or a tower: he walks to the foot of the stair (the ground beside the post) and goes up
    a.wantUp = true;
    a.postX = I.x; a.postZ = I.z;
    const out = z.tmpP;
    if (z.nav.nearestWalkable(I.x, I.z, 14, out)) { a.tx = out.x; a.tz = out.z; } else { a.tx = I.x; a.tz = I.z; }
  } else {
    a.tx = I.x; a.tz = I.z;
  }
  if (spawning) a.wantUp = false;
  if (!a.summoned) inTheSaddle(z, a, I.ride, spawning);
  // props now (walking agents show them too: a sack on the shoulder, a hoe in hand)
  const d = a.draw;
  d.mainHand = a.main; d.offHand = a.off; d.back = a.back;
  d.carry = a.mode === Mode.Errand ? 'none' : a.carry;
  d.seatHeight = a.anim === 'sit' ? a.seat : 0;
  if (a.wantAway && a.carry === 'none') d.carry = 'none';
  a.stuck = 0;
  const dist = Math.hypot(a.tx - a.x, a.tz - a.z);
  if (!hadSpot && !spawning) return;
  a.jog = false; a.contN = 0;
  if (dist > (a.wantIn || a.wantAway ? 0.9 : 1.3)) goTo(z, a, a.tx, a.tz, arrivalPace(z, a, due), due);
  else if (a.wantIn) { a.st = St.Door; } else { a.st = St.Idle; a.timer = 1 + 5 * rnd(a, 4); }
}

/**
 * Up into the saddle for a duty that is ridden, and down again after it. Out of sight he is simply mounted or not; in sight he walks to
 * where the horses are kept, gets up there, and leaves the horse there when he has done.
 */
function inTheSaddle(z: Zone, a: Agent, ride: boolean, spawning: boolean): void {
  a.saddle = 0;
  if (a.mounted) a.rideTo = horseSpeed('trot');
  if (ride === a.mounted) return;
  const seen = !spawning && a.distFocus < 75;
  if (seen) {
    const h = z.horsesAt(a.person.settlement, a.x, a.z);
    if (h) {
      a.saddle = ride ? 1 : 2;
      a.tx = h.x; a.tz = h.z; a.tyaw = h.yaw;
      if (a.mounted) a.rideTo = horseSpeed('trot');
      return;
    }
  }
  if (ride) z.saddleUp(a); else z.unsaddle(a);
}

/** The way left to walk along the path in hand (metres). */
function remaining(a: Agent): number {
  let x = a.x, zz = a.z, len = 0;
  for (let i = a.pathI; i < a.pathN; i++) {
    const px = a.path[i * 2], pz = a.path[i * 2 + 1];
    len += Math.hypot(px - x, pz - zz);
    x = px; zz = pz;
  }
  // a path that stops short of the goal (it lies beyond the map the navigation knows) goes on in a straight line
  if (a.cont) len += Math.hypot(a.tx - x, a.tz - zz) * DETOUR;
  return len;
}

/**
 * The pace (a multiple of the person's own unhurried walk) that gets them to a place by the time the schedule wants them there, with
 * `rem` metres to go: their own walk when there is time, hurrying (at most MAX_HURRY) when behind, and a jog — only if they are able —
 * when they would be badly late even hurrying. Looked at again about once a second while the walk lasts.
 */
function paceFor(z: Zone, a: Agent, rem: number): number {
  // (rough ground slows a walker, but the schedule has allowed for most of that)
  const cruise = Math.max(0.5, a.baseSpeed * loadFactor(a.draw.carry) * Math.min(1, Math.max(0.75, a.tf)));
  const left = (a.arriveBy - z.now) * DAY_SECONDS;
  // how late they would be if they hurried all the way
  const late = rem / (cruise * MAX_HURRY) - Math.max(0, left);
  if (a.jog) { if (late < JOG_END) a.jog = false; }
  else if (late > JOG_START && a.canRun) a.jog = true;
  if (a.jog) return Math.max(1, a.runSpeed / cruise);
  if (left <= 1) return rem > 6 ? MAX_HURRY : 1;
  // a few seconds' lateness is no reason to hurry: people keep their own pace unless they would be noticeably behind
  return Math.max(1, Math.min(MAX_HURRY, rem / (left + LATE_OK) / cruise));
}

/** First pace for a walk about to begin: the way is not known yet, so the straight line and a little more. */
function arrivalPace(z: Zone, a: Agent, due: boolean): number {
  if (!due) return 1;
  return paceFor(z, a, Math.hypot(a.tx - a.x, a.tz - a.z) * DETOUR);
}

/**
 * Finishes a trip nobody can see: the person is simply there. A person bound for a door goes in, one
 * leaving the settlement is gone.
 */
function teleport(z: Zone, a: Agent, tx: number, tz: number): void {
  if (a.wantIn || a.wantAway) { a.dead = true; z.hide(a.personId, a.arriveBy + 0.001); return; }
  // a place beyond the reach of the zone: the person is simply there, not here
  if (!a.summoned && Math.hypot(tx - z.focusX, tz - z.focusZ) > ENTER_RADIUS + 12) { a.dead = true; z.hide(a.personId, a.arriveBy + 0.001); return; }
  const out = z.tmpP;
  if (z.nav.nearestWalkable(tx, tz, 2.5, out)) { tx = out.x; tz = out.z; }
  a.x = tx; a.z = tz; a.y = z.nav.groundY(tx, tz);
  a.pathN = a.pathI = 0; a.st = St.Idle; a.stuck = 0; a.cont = false; a.contN = 0;
  legDone(z, a);
}

/** A path that starts out of sight: the walker joins it where it comes into view (or the trip is skipped). */
function enterSeen(z: Zone, a: Agent): void {
  const fx = z.focusX, fz = z.focusZ, R = SEEN_RADIUS;
  let px = a.x, pz = a.z;
  for (let i = 0; i < a.pathN; i++) {
    const qx = a.path[i * 2], qz = a.path[i * 2 + 1];
    const dx = qx - px, dz = qz - pz;
    const ox = px - fx, oz = pz - fz;
    const A = dx * dx + dz * dz, B = 2 * (ox * dx + oz * dz), C = ox * ox + oz * oz - R * R;
    if (C <= 0) return;
    const disc = B * B - 4 * A * C;
    if (A > 1e-6 && disc >= 0) {
      const t = (-B - Math.sqrt(disc)) / (2 * A);
      if (t >= 0 && t <= 1) {
        a.x = px + dx * t; a.z = pz + dz * t; a.y = z.nav.groundY(a.x, a.z);
        // drop the waypoints already passed
        const keep = a.pathN - i;
        for (let k = 0; k < keep; k++) { a.path[k * 2] = a.path[(i + k) * 2]; a.path[k * 2 + 1] = a.path[(i + k) * 2 + 1]; }
        a.pathN = keep; a.pathI = 0;
        return;
      }
    }
    px = qx; pz = qz;
  }
  teleport(z, a, a.tx, a.tz);
}

/** Heads for (tx, tz): straight when close and clear, else through the path finder. */
export function goTo(z: Zone, a: Agent, tx: number, tz: number, pace: number, scheduled = false): void {
  a.paceScale = pace;
  a.scheduled = scheduled;
  a.paceT = 1;
  a.cont = false;
  const dx = tx - a.x, dz = tz - a.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 0.45) { a.st = St.Idle; a.pathN = a.pathI = 0; return; }
  // where the path is searched to: the goal, or as far towards it as the navigation map goes
  let px = tx, pz = tz;
  if (a.control === 'ai' && d > 6) {
    // out of sight and not coming into it: no need to walk
    const fx = z.focusX, fz = z.focusZ;
    if (a.distFocus > SEEN_RADIUS && Math.hypot(tx - fx, tz - fz) > SEEN_RADIUS && distToSegment(fx, fz, a.x, a.z, tx, tz) > SEEN_RADIUS) {
      teleport(z, a, tx, tz);
      return;
    }
    if (!z.nav.grid.inWindow(Math.floor(tx / 2), Math.floor(tz / 2))) {
      if (!z.nav.grid.inWindow(Math.floor(a.x / 2), Math.floor(a.z / 2))) { a.setDirect(tx, tz); a.st = St.Walk; return; }
      // the goal is beyond the map the navigation knows: walk a path towards it as far as the map goes, then carry on
      // (walkers out of sight finish the trip off-screen; see walk())
      let s = Math.min(1, 200 / d);
      while (s > 0.15 && !z.nav.grid.inWindow(Math.floor((a.x + dx * s) / 2), Math.floor((a.z + dz * s) / 2))) s -= 0.1;
      px = a.x + dx * s; pz = a.z + dz * s;
      a.cont = true;
    }
  }
  if (d < 9 && z.nav.finder.lineClear(a.x, a.z, tx, tz)) { a.setDirect(tx, tz); a.st = St.Walk; return; }
  a.st = St.Wait;
  a.pathAsked = z.zoneT;
  z.nav.queue.request({
    owner: a.personId, fx: a.x, fz: a.z, tx: px, tz: pz, maxLength: 0, priority: a.distFocus,
    done: (ok, buf) => {
      if (a.dead || a.st !== St.Wait) return;
      if (ok && buf.n > 0) {
        a.setPath(buf.x, buf.z, buf.n); a.st = St.Walk; a.pathFails = 0;
        // a partial path (the goal is beyond the search box, or sealed in) ends short of it: on from there when it ends
        if (!buf.complete) a.cont = true;
        if (a.leg === 1 && (a.mode === Mode.Errand || a.mode === Mode.Patrol)) { a.route.set(a.path.subarray(0, a.pathN * 2)); a.routeN = a.pathN; }
        if (a.control === 'ai' && a.distFocus > SEEN_RADIUS) enterSeen(z, a);
        return;
      }
      a.pathFails++;
      // no route: the walker is beyond the navigation window (nothing to search there), or the goal is sealed in.
      // Out where nobody can see, slide to where the way comes into sight and look again; close by, walk straight at it
      if (a.control === 'ai' && a.distFocus > SEEN_RADIUS + 10) { slideIn(z, a, tx, tz); return; }
      if (d > 3 && d < 24 && a.pathFails < 4) { a.setDirect(tx, tz); a.st = St.Walk; return; }
      // nowhere to go from here: stay put and look again a little later
      a.st = St.Idle; a.replanAt = z.now + 0.04;
    },
  });
}

/**
 * A walker too far away for a path to be searched: when the way to the goal passes through the part of the world people
 * can see, the walker joins it at that edge (a small, far-off step); a trip that never comes into sight just ends.
 */
function slideIn(z: Zone, a: Agent, tx: number, tz: number): void {
  const fx = z.focusX, fz = z.focusZ, R = SEEN_RADIUS;
  const ox = a.x - fx, oz = a.z - fz, dx = tx - a.x, dz = tz - a.z;
  const A = dx * dx + dz * dz, B = 2 * (ox * dx + oz * dz), C = ox * ox + oz * oz - R * R;
  const disc = B * B - 4 * A * C;
  if (A > 1e-6 && disc >= 0 && C > 0) {
    const t = (-B - Math.sqrt(disc)) / (2 * A);
    if (t >= 0 && t <= 1) {
      a.x += dx * t; a.z += dz * t; a.y = z.nav.groundY(a.x, a.z);
      a.st = St.Idle; a.pathFails = 0; a.replanAt = z.now; a.sig = 0;
      return;
    }
  }
  teleport(z, a, tx, tz);
}

// ---------------------------------------------------------------------------------------------
// the step
// ---------------------------------------------------------------------------------------------

export function updateAgent(z: Zone, a: Agent, dt: number): void {
  a.dx = 0; a.dz = 0; a.dy = 0;
  const x0 = a.x, z0 = a.z, y0 = a.y;
  const d = a.draw;
  d.animTime += dt * z.clockSpeed;
  if (d.animTime > 3600) d.animTime -= 3600;

  if (a.control === 'held') hold(z, a, dt);
  else if (a.control === 'script') script(z, a, dt);
  else {
    if (z.now >= a.replanAt) replan(z, a, false);
    if (d.badge?.hp !== undefined) { d.badge.hp = undefined; z.showPlate(a); } // (the fight is over)
    switch (a.st) {
      case St.Wait: waiting(z, a, dt); break;
      case St.Walk: walk(z, a, dt); break;
      case St.Idle: atSpot(z, a, dt); break;
      case St.Door: atDoor(z, a, dt); break;
      case St.Ghost: ghost(z, a, dt); break;
    }
    reactions(z, a, dt);
  }
  // not walking (or waiting for a way): no speed to carry over, no deadline to keep
  if (a.st !== St.Walk && a.st !== St.Wait) { a.vel = 0; a.scheduled = false; }
  // overlay animations (a kneel, a wave) win over the routine
  if (a.overlay !== '' && z.zoneT < a.overlayUntil) setAnim(a, a.overlay);
  else if (a.overlay !== '') a.overlay = '';

  a.dx = a.x - x0; a.dz = a.z - z0;
  if (a.dx !== 0 || a.dz !== 0) { a.y = z.nav.groundY(a.x, a.z) + a.elev; }
  a.dy = a.y - y0;
  const v = Math.sqrt(a.dx * a.dx + a.dz * a.dz) / dt;
  a.speed = v;
  // the stride the renderer draws follows the ground speed, smoothed over a fraction of a second (no stutter from a nudge by a neighbour)
  a.msm = v < 0.02 ? 0 : a.msm + (v - a.msm) * Math.min(1, dt * 12);
  d.moveSpeed = a.msm * z.clockSpeed;
  if (a.mounted) rideLook(z, a); else furnish(a);
  // speech bubble: a spoken line replaces the nameplate while it lasts
  if (a.speech !== null) {
    if (z.zoneT >= a.speechUntil) { a.speech = null; z.showPlate(a); } else d.label = a.speech;
  } else if (z.debugLabels) d.label = `${a.person.first}: ${a.intentLabel}`;
}

/** A rider is drawn on his horse: the clips follow the ground speed (docs/CIV.md §3), the horse under him in step. */
function rideLook(z: Zone, a: Agent): void {
  const d = a.draw;
  if (z.zoneT < a.saddleT && a.st !== St.Walk) {
    // getting up
    if (d.anim !== 'mount') { d.anim = 'mount'; d.animTime = 0; }
    d.mount = { coat: a.mountCoat, anim: 'idle', animTime: d.animTime };
    return;
  }
  const c = rideClips(a.msm);
  // a run at the quintain: the lance comes down as the horse is put to the gallop
  if (a.rounds && a.stop >= 0 && a.rounds[a.stop]?.anim === 'ride_charge' && a.st === St.Walk && a.msm > 5) c.rider = 'ride_charge';
  if (d.anim !== c.rider) { d.anim = c.rider; d.animTime = 0; }
  const m = d.mount;
  if (m) { m.coat = a.mountCoat; m.anim = c.horse; m.animTime = d.animTime; }
  else d.mount = { coat: a.mountCoat, anim: c.horse, animTime: d.animTime };
}

function waiting(z: Zone, a: Agent, dt: number): void {
  // keep the pose of the place while the path is being found (usually a frame or two)
  void dt;
  restLook(a);
  if (z.zoneT - a.pathAsked > 6) { a.st = St.Idle; a.replanAt = 0; }
}

function restLook(a: Agent): void {
  if (a.st === St.Walk) return;
  setAnim(a, a.ph === Ph.Break ? 'idle' : a.anim);
}

// ---------------------------------------------------------------------------------------------
// walking
// ---------------------------------------------------------------------------------------------

const corner = { x: 0, z: 0 };

function walk(z: Zone, a: Agent, dt: number): void {
  if (a.pathI >= a.pathN) { arrive(z, a); return; }
  let wx = a.path[a.pathI * 2], wz = a.path[a.pathI * 2 + 1];
  let dx = wx - a.x, dz = wz - a.z;
  let dist = Math.sqrt(dx * dx + dz * dz);
  const last = a.pathI === a.pathN - 1;
  // (underground a corner is a doorway or a gap in the bars: it is walked to, not cut)
  if (dist < (last ? 0.4 : z.nav.beneath() ? 0.3 : 0.9)) {
    a.pathI++;
    if (a.pathI >= a.pathN) { arrive(z, a); return; }
    wx = a.path[a.pathI * 2]; wz = a.path[a.pathI * 2 + 1];
    dx = wx - a.x; dz = wz - a.z; dist = Math.sqrt(dx * dx + dz * dz);
  }
  // (a way that leads through a barrel: what lies beyond it is made for)
  const seen = a.distFocus < 90 && z.zoneT >= a.light, things = z.nav.things;
  if (seen && a.pathI < a.pathN - 1 && dist < 3 && things.covers(wx, wz, a.radius)) {
    a.pathI++;
    wx = a.path[a.pathI * 2]; wz = a.path[a.pathI * 2 + 1];
    dx = wx - a.x; dz = wz - a.z; dist = Math.sqrt(dx * dx + dz * dz);
  }
  if (dist < 1e-4) return;
  // round the carts, tables and barrels in between
  const body = a.mounted ? 0.55 : a.radius;
  if (seen && (z.zoneT >= a.cornT || Math.hypot(a.cornX - a.x, a.cornZ - a.z) < 0.12)) {
    a.cornT = z.zoneT + 0.22;
    a.corner = things.detour(a.x, a.z, wx, wz, body, a.tx, a.tz, corner, (x, y) => !z.nav.obstacles.blocked(x, y, a.radius));
    if (a.corner) { a.cornX = corner.x; a.cornZ = corner.z; }
  }
  if (seen && a.corner) {
    dx = a.cornX - a.x; dz = a.cornZ - a.z; dist = Math.max(1e-3, Math.sqrt(dx * dx + dz * dz));
  }
  const lastLeg = a.pathI === a.pathN - 1;
  // a walk with a time to be there by: the pace is looked at again about once a second
  if (a.scheduled) {
    a.paceT -= dt;
    if (a.paceT <= 0) { a.paceT = 1; a.paceScale = paceFor(z, a, remaining(a)); }
  }
  // the ground under the feet: roads a little quicker, mud and shallows slower
  if (a.counter % 6 === 0) a.tf = Math.min(GROUND_MAX, z.nav.speedFactor(a.x, a.z) || 0.6);
  a.counter++;
  // how fast: the person's own walk (or run) at the pace asked for, slowed by what they carry and the ground, easing into the stride
  // and into the stop. Only far from the player (beyond SEEN_RADIUS) is a walker hurried along a little.
  // (a rider is seen from farther off than a man afoot, and a horse hurried along looks like a horse shot from a bow: never)
  const wp = a.mounted ? 1 : warp(a.distFocus);
  let want: number;
  if (a.mounted) {
    // a rider goes at the horse's gait asked of him (pace.ts HORSE_*), eased in and out more quickly than a man afoot
    // (a horse is slowed by bad ground but not quickened by a road: a gallop is 10 m/s)
    want = a.rideTo * Math.min(1, a.tf) * wp;
    if (lastLeg && dist < 2.4) want *= 0.35 + 0.65 * (dist / 2.4);
    a.vel += clamp(want - a.vel, -HORSE_DECEL * dt, HORSE_ACCEL * dt);
  } else {
    want = gaitSpeed(a.baseSpeed * a.paceScale * loadFactor(a.draw.carry) * a.tf) * wp;
    if (lastLeg && dist < 1.8) want *= 0.5 + 0.5 * (dist / 1.8);
    a.vel += clamp(want - a.vel, -DECEL * dt, ACCEL * dt);
  }
  const v = a.vel;
  // step away from others (ranks, the player) while keeping the way
  if (a.distFocus > SEEN_RADIUS + 20) { z.sepX = 0; z.sepZ = 0; } else z.separation(a);
  let vx = (dx / dist) * v + z.sepX, vz = (dz / dist) * v + z.sepZ;
  const sp = Math.sqrt(vx * vx + vz * vz);
  // a walker pushed aside by a crowd never goes faster than a walk
  const running = a.draw.anim === 'run' ? v / wp > RUN_CLIP_OFF : v / wp > RUN_CLIP_ON;
  const cap = a.mounted ? v * 1.05 + 0.2 : running ? v * 1.12 + 0.12 : Math.min(WALK_TOP + 0.02, v * 1.12 + 0.1);
  let sp2 = sp;
  if (sp > cap) { vx *= cap / sp; vz *= cap / sp; sp2 = cap; }
  const mr = z.mr;
  z.nav.goX = a.tx; z.nav.goZ = a.tz; z.nav.light = !seen;
  z.nav.move(a.x, a.z, vx * dt, vz * dt, a.radius, mr);
  z.nav.goX = z.nav.goZ = NaN; z.nav.light = false;
  // nobody walks through anybody (after a while in a crush they squeeze by)
  if (a.distFocus < 60 && a.stuck < 1.8) z.bodies(a.x, a.z, mr, a.mounted ? 0.5 : 0.25, a.y, a, null);
  const got = Math.hypot(mr.x - a.x, mr.z - a.z) / Math.max(1e-4, dt);
  a.real += (got - a.real) * Math.min(1, dt * 6);
  a.x = mr.x; a.z = mr.z;
  // walkers who have left the area people can see finish their trip out of sight
  if (a.control === 'ai' && a.distFocus > SEEN_RADIUS + 10 && a.pathN > 0) {
    // (a path that ends short of the goal leads on to the goal itself)
    const ex = a.cont ? a.tx : a.path[(a.pathN - 1) * 2], ez = a.cont ? a.tz : a.path[(a.pathN - 1) * 2 + 1];
    if (Math.hypot(ex - z.focusX, ez - z.focusZ) > SEEN_RADIUS + 10 && Math.hypot(ex - a.x, ez - a.z) > 10) { teleport(z, a, ex, ez); return; }
  }
  if (mr.wading) a.wading = true; else a.wading = false;
  // face the way of travel
  a.yaw = turnToward(a.yaw, Math.atan2(vx, vz), TURN_RATE * dt);
  // animation: the clip follows the ground speed (the run clip only when really running; the far-off speed-up is not shown)
  if (a.overlay === '' && !a.mounted) {
    // (the smoothed pace, or this very step's when it is quicker: whoever breaks into a run is drawn running at once)
    const real = Math.min(sp2, Math.max(a.real * 1.15, got)) / wp;
    // (held up: he stands and waits, he does not tread on the spot)
    if (a.real < 0.18 && sp2 > 0.3 && a.stuck > 0) setAnim(a, 'idle'); else {
    const run = a.draw.anim === 'run' ? real > RUN_CLIP_OFF : real > RUN_CLIP_ON;
    setAnim(a, run ? 'run' : a.draw.carry !== 'none' ? 'carry_walk' : 'walk');
    }
  }
  // stuck? (walking into something that will not give)
  a.progT += dt;
  if (a.progT >= 0.9) {
    const moved2 = Math.hypot(a.x - a.progX, a.z - a.progZ);
    a.progT = 0; a.progX = a.x; a.progZ = a.z;
    if (moved2 < 0.1 * Math.max(0.5, v)) { a.stuck += 0.9; unstick(z, a); } else a.stuck = 0;
  }
}

/**
 * Held up by a crowd, a gap that is too narrow, a door that is busy: look for another way, step past a waypoint, and in the end be
 * satisfied with being near enough — nobody is carried across the street in sight (only unseen walkers are put at their goal).
 */
function unstick(z: Zone, a: Agent): void {
  const toGoal = Math.hypot(a.tx - a.x, a.tz - a.z);
  const seen = a.distFocus <= SEEN_RADIUS + 10;
  if ((a.stuck >= 1.8 && a.stuck < 2.7) || (a.stuck >= 5 && a.stuck < 5.9)) { goTo(z, a, a.tx, a.tz, a.paceScale, a.scheduled); return; }
  if (a.stuck >= 2.7 && a.stuck < 3.6) a.light = z.zoneT + 4;
  if (a.stuck >= 3.6 && a.stuck < 4.5) a.pathI = Math.min(a.pathN - 1, a.pathI + 1);
  if (a.stuck < 7) return;
  if (toGoal < 4.5) { arrive(z, a); return; }
  if (!seen) { a.x = a.tx; a.z = a.tz; a.y = z.nav.groundY(a.x, a.z); arrive(z, a); return; }
  if (a.stuck >= 14) {
    // no way through for now: stand where they are and look again a little later
    a.pathN = 0; a.pathI = 0; a.st = St.Idle; a.stuck = 0; a.replanAt = z.now + 0.03; a.timer = 2 + 4 * rnd(a, 29);
  }
}

/** Before a shut gate with the goal beyond it: the watch knows its own people and lets them through by the wicket. */
function byTheWicket(z: Zone, a: Agent): boolean {
  if (a.control !== 'ai' || a.mounted) return false;
  const g = z.nav.shutGate(a.x, a.z, 13);
  if (!g || Math.hypot(a.tx - g.ox, a.tz - g.oz) >= Math.hypot(a.tx - g.x, a.tz - g.z)) return false;
  if (z.nav.finder.sameSide(a.x, a.z, a.tx, a.tz)) return false;
  a.st = St.Ghost;
  a.wicket = 2; a.ghostX = g.x; a.ghostZ = g.z;
  a.wicketX = g.ox; a.wicketZ = g.oz;
  return true;
}

function arrive(z: Zone, a: Agent): void {
  a.pathN = 0; a.pathI = 0; a.stuck = 0;
  // a path that ended short of the goal (beyond the map, or a long way round): go on from where it ended
  if (a.cont && a.contN < 12 && Math.hypot(a.tx - a.x, a.tz - a.z) > 4) {
    a.contN++;
    if (byTheWicket(z, a)) return;
    goTo(z, a, a.tx, a.tz, a.paceScale, a.scheduled);
    return;
  }
  a.contN = 0; a.cont = false;
  a.st = St.Idle;
  if (a.saddle > 0) {
    // at the horses: up, or down, and then on to where his day has him
    if (a.saddle === 1) z.saddleUp(a); else z.unsaddle(a);
    a.saddle = 0; a.saddleT = z.zoneT + 1.6; a.sig = 0; a.replanAt = z.now + 1.7 / DAY_SECONDS;
    return;
  }
  if (a.wantAway) {
    // left the settlement (a gate, the edge of the village): fold back into the macro tier
    a.dead = true;
    z.hide(a.personId, a.arriveBy + 0.001);
    return;
  }
  if (a.wantIn) { a.st = St.Door; return; }
  if (a.wantUp) {
    // at the foot of the stair: in at the wall, up, and out on the top (the scan shows him on his post a few seconds later)
    a.st = St.Ghost;
    const dx = a.postX - a.x, dz = a.postZ - a.z;
    const d = Math.hypot(dx, dz) || 1;
    a.wicket = 0;
    a.ghostX = a.x + (dx / d) * Math.min(1.6, d); a.ghostZ = a.z + (dz / d) * Math.min(1.6, d);
    return;
  }
  legDone(z, a);
}

/** What follows reaching a waypoint of the micro-behaviour. */
function legDone(z: Zone, a: Agent): void {
  switch (a.mode) {
    case Mode.Errand: case Mode.Patrol:
      // a long pause at the home end, a short one at the far end, so errand runners are not forever on the move
      if (a.leg === 1) { a.leg = 2; a.timer = a.mode === Mode.Patrol ? 3 + 5 * rnd(a, 5) : 2 + 3 * rnd(a, 5); a.draw.carry = a.mode === Mode.Errand ? a.carry : 'none'; }
      else if (a.leg === 3) { a.leg = 0; a.timer = a.mode === Mode.Patrol ? 5 + 8 * rnd(a, 6) : 8 + 22 * rnd(a, 6); a.draw.carry = 'none'; }
      else { a.leg = 0; a.timer = 2 + 8 * rnd(a, 7); }
      break;
    case Mode.Wander: a.leg = 0; a.timer = 3 + 7 * rnd(a, 8); break;
    case Mode.Play: a.timer = 0.4 + 2.2 * rnd(a, 9); setAnim(a, 'idle'); break;
    case Mode.Furrow: a.ph = Ph.Work; a.timer = 9 + 9 * rnd(a, 10); break;
    case Mode.Rounds: a.timer = a.rounds?.[Math.max(0, a.stop)]?.seconds ?? 1; break;
    default: a.timer = 1 + 4 * rnd(a, 11); break;
  }
  a.paceScale = 1;
  void z;
}

// ---------------------------------------------------------------------------------------------
// at the spot
// ---------------------------------------------------------------------------------------------

function atSpot(z: Zone, a: Agent, dt: number): void {
  a.timer -= dt;
  const d = a.draw;
  a.stuck = 0;
  switch (a.mode) {
    case Mode.Wander: wander(z, a, dt); break;
    case Mode.Errand: errand(z, a, dt, false); break;
    case Mode.Patrol: errand(z, a, dt, true); break;
    case Mode.Play: play(z, a, dt); break;
    case Mode.Shoot: shoot(z, a, dt); break;
    case Mode.Furrow: furrow(z, a, dt); break;
    case Mode.Rounds: rounds(z, a, dt); break;
    case Mode.Plough: atPlough(z, a, dt); break;
    default: stay(z, a, dt); break;
  }
  // chatting: look at the others of the group
  if (a.group >= 0 && a.mode !== Mode.Errand) faceGroup(z, a);
  // turn to the facing
  const f = Number.isFinite(a.facing) ? a.facing : a.tyaw;
  if (a.mode !== Mode.Play || a.ph !== Ph.Run) a.yaw = turnToward(a.yaw, f, TURN_RATE * 0.6 * dt);
  if (a.control === 'ai' && a.elev <= 0.5 && a.st === St.Idle && a.mode !== Mode.Plough && a.mode !== Mode.Play && !a.mounted) apart(z, a);
  // drift back to the spot when jostled
  if (a.mode === Mode.Stay || a.mode === Mode.Furrow) {
    const ex = a.tx - a.x, ez = a.tz - a.z;
    const e = Math.sqrt(ex * ex + ez * ez);
    if (e > 0.5 && a.st === St.Idle && a.overlay === '') { goTo(z, a, a.tx, a.tz, 0.6); }
  }
  void d;
}

function stay(z: Zone, a: Agent, dt: number): void {
  const d = a.draw;
  if (WORK_ANIMS.has(a.anim)) {
    // work in bouts with a pause between: stretch, a drink, a look round
    if (a.timer <= 0) {
      if (a.ph === Ph.Work) { a.ph = Ph.Break; a.timer = 2.2 + 4 * rnd(a, 12); a.breakAnim = rnd(a, 13) < 0.3 ? 'drink' : 'idle'; }
      else { a.ph = Ph.Work; a.timer = 12 + 26 * rnd(a, 14); }
    }
    setAnim(a, a.ph === Ph.Break ? a.breakAnim : a.anim);
    d.mainHand = a.ph === Ph.Break && a.breakAnim === 'drink' ? 'none' : a.main;
    if (a.ph !== Ph.Break) z.work.at(a, undefined, dt * z.clockSpeed);
    return;
  }
  setAnim(a, a.anim);
  d.carry = a.anim === 'carry_walk' ? 'none' : (a.mode === Mode.Errand ? 'none' : a.carry);
}

const so = { index: 0, into: 0 };

/** What he waits for at this stop is being handed him now (the yard he stands before has come to that point of its round). */
function waited(z: Zone, a: Agent, s: YardStop | undefined): boolean {
  if (!s?.wait || a.st !== St.Idle || Math.hypot(a.tx - a.x, a.tz - a.z) > 0.5) return false;
  const w = s.wait, t = ((z.zoneT + ((w.b * 7.3) % 60)) % w.total + w.total) % w.total;
  return t >= w.at && t < w.at + 4;
}

/** A word to the one he serves, when somebody stands before him. */
function handOver(z: Zone, a: Agent, s: YardStop): void {
  if (!s.say || a.speech !== null || a.distFocus > 40) return;
  const hx = a.x + Math.sin(s.yaw) * 1.05, hz = a.z + Math.cos(s.yaw) * 1.05;
  const n = z.grid.query(hx, hz, 1.1, z.nbuf);
  for (let k = 0; k < n; k++) {
    const b = z.agentsArr[z.nbuf[k]];
    if (b === a || b.dead || b.st !== St.Idle) continue;
    z.say(a.personId, s.say[Math.floor(hash01(a.personId, a.counter, 5) * s.say.length) % s.say.length], 3.2);
    return;
  }
}

/** How near two people stand to one another at the least (m). */
const APART = 0.62;

/**
 * Nobody stands where somebody stands: whoever comes to a place that is taken (or finds the player in it) goes to the nearest free ground
 * beside it. The one who has it by his work, or was the first of the two on the parish roll, keeps it.
 */
/** The player walks at him where he stands: a step to the side, out of the way he presses (hx, hz). */
export function stepAside(z: Zone, a: Agent, hx: number, hz: number): boolean {
  if (a.control !== 'ai' || a.st !== St.Idle || a.seat > 0 || a.mounted || a.elev > 0.5 || a.hitched) return false;
  for (const [s, f] of [[0.9, 0.2], [-0.9, 0.2], [0.8, 0.8], [-0.8, 0.8], [0, 1.1]]) {
    const x = a.x + hz * s + hx * f, y = a.z - hx * s + hz * f;
    if (!z.nav.walkable(x, y) || z.nav.obstacles.blocked(x, y, 0.3) || z.nav.things.covers(x, y, 0.2)) continue;
    a.tx = x; a.tz = y;
    a.setDirect(x, y); a.st = St.Walk; a.paceScale = 1;
    return true;
  }
  return false;
}

function apart(z: Zone, a: Agent): void {
  if (z.zoneT < a.apartT) return;
  a.apartT = z.zoneT + 0.45 + 0.2 * hash01(a.personId, 9);
  if (a.distFocus > 90) return;
  const fixed = (b: Agent): boolean => b.mode === Mode.Rounds && b.roundS > 0;
  const p = z.player;
  const taken = (x: number, y: number, all: boolean): boolean => {
    if (p && Math.hypot(p.x - x, p.z - y) < APART) return true;
    const n = z.grid.query(x, y, APART + 0.3, z.nbuf);
    for (let k = 0; k < n; k++) {
      const b = z.agentsArr[z.nbuf[k]];
      if (b === a || b.dead || b.elev > 0.5 !== a.elev > 0.5) continue;
      if (!all && (b.st !== St.Idle || (fixed(b) ? false : fixed(a) || b.personId > a.personId))) continue;
      if (Math.hypot(b.x - x, b.z - y) < APART) return true;
    }
    return false;
  };
  if (!taken(a.x, a.z, false)) return;
  const k0 = Math.floor(hash01(a.personId, 21) * 8);
  for (const r of [0.8, 1.2, 1.7, 2.4]) for (let k = 0; k < 8; k++) {
    const t = ((k + k0) / 8) * Math.PI * 2, x = a.x + Math.sin(t) * r, y = a.z + Math.cos(t) * r;
    if (!z.nav.walkable(x, y) || !z.nav.finder.lineClear(a.x, a.z, x, y) || taken(x, y, true)) continue;
    a.tx = x; a.tz = y;
    a.setDirect(x, y); a.st = St.Walk; a.paceScale = 0.7;
    return;
  }
}

/**
 * A round of stops (sim/workyards.ts): the smith from the hearth to the anvil to the slack tub, the striker across from him on the same
 * clock; a man at the pell or facing his partner; a patrol from point to point. He stands exactly where the work is, faces it, and his
 * tool lands on it.
 */
function rounds(z: Zone, a: Agent, dt: number): void {
  const R = a.rounds;
  if (!R || R.length === 0) { stay(z, a, dt); return; }
  const d = a.draw;
  let i = a.stop;
  if (a.roundS > 0) {
    // the yard's clock, the same for everyone who works in it
    stopAt(R, a.roundS, z.zoneT + ((a.building * 7.3) % 60), so);
    i = so.index;
  } else if (i < 0) i = 0;
  else if (waited(z, a, R[i]) || a.timer <= 0) i = R.length > 1 ? (i + 1) % R.length : i;
  if (i !== a.stop) {
    a.stop = i;
    const s = R[i];
    a.timer = s.seconds;
    a.tx = s.x; a.tz = s.z; a.tyaw = s.yaw;
    a.intentLabel = s.label ?? a.baseLabel;
    a.seat = s.seat ?? 0; d.seatHeight = 0;
    a.said = false;
    // (nobody walks about pouring)
    d.mainHand = s.main === 'crucible_pour' ? 'crucible' : s.main; d.offHand = s.off; d.carry = s.carry;
    if (a.mounted) a.rideTo = horseSpeed(s.gait ?? 'walk');
    if (Math.hypot(s.x - a.x, s.z - a.z) > 0.45) { goTo(z, a, s.x, s.z, a.roundS > 0 ? 1 : 0.9); if (a.st !== St.Idle) return; }
  }
  const s = R[i];
  if (a.mounted) return;
  // the last hand's breadth: to the very spot
  const ex = a.tx - a.x, ez = a.tz - a.z, e = Math.hypot(ex, ez);
  // (no way to it for now: he waits where he is, or on a patrol goes on to the next point)
  if (e > 0.9) { if (a.roundS > 0 && a.pathFails < 3) goTo(z, a, a.tx, a.tz, 0.8); else setAnim(a, 'idle'); return; }
  if (e > 0.02) { const k = Math.min(1, (0.7 * dt) / e); a.x += ex * k; a.z += ez * k; }
  a.facing = NaN;
  if (Math.abs(angleDiff(a.yaw, s.yaw)) > 0.5) { setAnim(a, 'idle'); return; }
  d.mainHand = s.main; d.offHand = s.off; d.carry = s.carry;
  d.seatHeight = s.anim === 'sit' ? s.seat ?? 0 : 0;
  if (s.say && !a.said) { a.said = true; handOver(z, a, s); }
  if (s.bout) { bout(z, a, s, dt); return; }
  if (d.anim !== s.anim) {
    setAnim(a, s.anim);
    // smith and striker strike in turn: both keep the yard's beat, the sledge between the hammer's blows
    if (s.anim === 'work_hammer') d.animTime = z.zoneT % 0.85;
    else if (s.anim === 'work_sledge') d.animTime = (z.zoneT + 1.42) % 1.7;
  }
  z.work.at(a, s.fx, dt * z.clockSpeed);
}

/**
 * At the plough (ploughteams.ts): he walks up to his place, and once there goes with the team — hands on the stilts behind it, or beside the
 * beasts with the goad — until the day's work is done; at noon he sits down to his dinner by the furrow.
 */
function atPlough(z: Zone, a: Agent, dt: number): void {
  const s = z.teams.standFor(a.personId);
  if (!s) { a.hitched = false; setAnim(a, 'idle'); return; }
  const d = a.draw;
  let ex = s.x - a.x, ez = s.z - a.z, e = Math.hypot(ex, ez);
  if (e > (a.hitched ? 4 : 1.2)) {
    a.hitched = false;
    a.tx = s.x; a.tz = s.z;
    if (a.control === 'ai') { goTo(z, a, s.x, s.z, 1.15); setAnim(a, a.st === St.Idle ? 'idle' : 'walk'); return; }
  }
  a.hitched = true;
  // (a step quicker than the team until he has the place exactly)
  const k = e > 1e-6 ? Math.min(1, (Math.max(0.9, s.speed * 1.9 + 0.5) * dt) / e) : 0;
  a.x += ex * k; a.z += ez * k;
  ex = s.x - a.x; ez = s.z - a.z; e = Math.hypot(ex, ez);
  a.facing = s.yaw;
  a.yaw = turnToward(a.yaw, s.yaw, TURN_RATE * dt);
  d.carry = 'none'; d.offHand = 'none';
  if (s.doing === 'rest') { d.mainHand = 'none'; d.seatHeight = 0; setAnim(a, e > 0.1 ? 'walk' : s.role === 'plough' ? 'sit' : 'eat'); return; }
  d.mainHand = s.role === 'goad' ? 'goad' : 'none';
  setAnim(a, s.role === 'goad' ? (s.doing === 'work' ? 'work_goad' : 'idle') : 'work_plough');
}

const BLOWS: readonly AnimState[] = ['attack_slash', 'attack_overhead', 'attack_slash', 'attack_thrust', 'attack_slash', 'attack_overhead'];

/** Practice with wooden swords: blow after blow at the pell, or blow and guard by turns with the man across. */
function bout(z: Zone, a: Agent, s: YardStop, dt: number): void {
  const d = a.draw;
  if (s.main === 'sword') d.gearTier = -1;
  d.fightStance = true;
  if (s.bout === 'pell') {
    const beat = 2.1, t = z.zoneT + a.personId * 0.37;
    const n = Math.floor(t / beat), u = t - n * beat;
    const every = s.anim === 'attack_thrust' ? 'attack_thrust' : BLOWS[(n + a.personId) % BLOWS.length];
    // (a breather after a few)
    if (n % 9 >= 7) { d.fightStance = false; setAnim(a, 'idle'); return; }
    if (u < (every === 'attack_thrust' ? 0.9 : 1.1)) { d.animVariant = n % 3 === 1 && every === 'attack_slash' ? 1 : 0; setAnim(a, every); z.work.knock(a, dt * z.clockSpeed, 1.05); }
    else setAnim(a, 'idle');
    return;
  }
  // is the other man in his place?
  const px = a.x + Math.sin(s.yaw) * 1.64, pz = a.z + Math.cos(s.yaw) * 1.64;
  let there = false;
  const k = z.grid.query(px, pz, 0.8, z.nbuf);
  for (let i = 0; i < k; i++) { const b = z.agentsArr[z.nbuf[i]]; if (b !== a && !b.dead && b.mode === Mode.Rounds && b.st === St.Idle) { there = true; break; } }
  if (!there) { d.fightStance = false; setAnim(a, 'idle'); return; }
  const beat = 1.5, t = z.zoneT + ((a.building * 0.7) % 3), n = Math.floor(t / beat), u = t - n * beat;
  if (n % 16 >= 13) { d.fightStance = false; setAnim(a, n % 16 === 14 ? 'talk' : 'idle'); return; }
  const mine = (n % 2 === 0) === (s.bout === 'spar0');
  if (u > 1.12) { setAnim(a, 'idle'); return; }
  if (mine) { const b = BLOWS[Math.floor(n / 2) % BLOWS.length]; d.animVariant = Math.floor(n / 2) % 3 === 2 && b === 'attack_slash' ? 1 : 0; setAnim(a, b); z.work.knock(a, dt * z.clockSpeed, 0.8); }
  else setAnim(a, u > 0.12 && u < 0.85 ? 'block' : 'idle');
}

function wander(z: Zone, a: Agent, dt: number): void {
  void dt;
  setAnim(a, a.anim === 'carry_walk' ? 'idle' : a.anim);
  if (a.timer > 0) return;
  // drift to another point near the spot, as shoppers and loiterers do
  const ang = rnd(a, 15) * TWO_PI, r = Math.sqrt(rnd(a, 16)) * Math.max(1, a.radiusWander);
  const nx = a.tx + Math.cos(ang) * r, nz = a.tz + Math.sin(ang) * r;
  a.leg = 1;
  a.timer = 1;
  if (z.nav.walkable(nx, nz) && z.nav.finder.lineClear(a.x, a.z, nx, nz)) {
    a.setDirect(nx, nz); a.st = St.Walk; a.paceScale = 0.55;
    a.facing = NaN;
  } else a.timer = 1.5 + 3 * rnd(a, 17);
  if (a.draw.carry === 'none' && a.carry !== 'none' && a.anim === 'carry_walk') a.draw.carry = a.carry;
}

function errand(z: Zone, a: Agent, dt: number, patrol: boolean): void {
  void dt;
  const d = a.draw;
  // idle at either end of the route, then go the other way
  if (a.leg === 0 || a.leg === 2) {
    setAnim(a, patrol ? 'idle' : (a.leg === 2 ? 'work_lift' : (WORK_ANIMS.has(a.anim) ? a.anim : 'idle')));
    d.carry = a.leg === 2 && !patrol ? a.carry : 'none';
    if (a.timer > 0) return;
    if (a.leg === 0) { a.leg = 1; a.routeN = 0; goTo(z, a, a.bx, a.bz, patrol ? 0.8 : 0.95); }
    else {
      a.leg = 3;
      if (a.routeN > 1 && Math.hypot(a.x - a.bx, a.z - a.bz) < 3) {
        // the way back is the way there, reversed (the last waypoint of the way there is where we stand)
        const n = a.routeN - 1;
        for (let k = 0; k < n; k++) { a.path[k * 2] = a.route[(n - 1 - k) * 2]; a.path[k * 2 + 1] = a.route[(n - 1 - k) * 2 + 1]; }
        a.path[n * 2] = a.tx; a.path[n * 2 + 1] = a.tz;
        a.pathN = n + 1; a.pathI = 0; a.st = St.Walk; a.paceScale = patrol ? 0.8 : 0.95;
      } else goTo(z, a, a.tx, a.tz, patrol ? 0.8 : 0.95);
    }
    d.carry = a.mode === Mode.Errand ? a.carry : 'none';
  }
}

function play(z: Zone, a: Agent, dt: number): void {
  void dt;
  a.ph = Ph.Run;
  if (a.timer > 0) { setAnim(a, 'idle'); return; }
  // chase or flee from another child, or race to a spot on the green
  let tx: number, tz: number;
  let pace = 0.9 + 0.5 * rnd(a, 18);
  const n = z.grid.query(a.x, a.z, 11, z.nbuf);
  let mate: Agent | null = null;
  if (n > 1 && rnd(a, 19) < 0.5) {
    for (let k = 0; k < n; k++) {
      const b = z.agentsArr[z.nbuf[k]];
      if (b !== a && !b.dead && b.mode === Mode.Play && b.st === St.Idle) { mate = b; break; }
    }
  }
  if (mate) {
    const ang = rnd(a, 20) * TWO_PI;
    tx = mate.x + Math.cos(ang) * 1.1; tz = mate.z + Math.sin(ang) * 1.1;
    mate.timer = Math.min(mate.timer, 0.25);
    pace = 1.1;
  } else {
    const ang = rnd(a, 21) * TWO_PI, r = (0.3 + 0.7 * rnd(a, 22)) * Math.max(3, a.radiusWander);
    tx = a.tx + Math.cos(ang) * r; tz = a.tz + Math.sin(ang) * r;
  }
  if (!z.nav.walkable(tx, tz)) { a.timer = 0.8; return; }
  a.runPace = true;
  // children at play run in bursts (2.8–3.4 m/s), then stop to catch their breath
  a.paceScale = (a.runSpeed * (0.86 + 0.2 * (pace - 0.9) / 0.5)) / a.baseSpeed;
  if (z.nav.finder.lineClear(a.x, a.z, tx, tz)) { a.setDirect(tx, tz); a.st = St.Walk; } else { a.timer = 0.8; }
}

function shoot(z: Zone, a: Agent, dt: number): void {
  void z; void dt;
  const d = a.draw;
  d.mainHand = 'longbow'; d.back = 'quiver';
  // draw, aim, loose, then a pause to fetch an arrow
  if (a.timer <= 0) {
    switch (a.ph) {
      case Ph.Draw: a.ph = Ph.Aim; a.timer = 0.9 + 1.6 * rnd(a, 23); break;
      case Ph.Aim: a.ph = Ph.Loose; a.timer = 0.75; break;
      case Ph.Loose: a.ph = Ph.Rest; a.timer = 1.8 + 3.5 * rnd(a, 24); break;
      default: a.ph = Ph.Draw; a.timer = 1.15; break;
    }
  }
  setAnim(a, a.ph === Ph.Draw ? 'draw_bow' : a.ph === Ph.Aim ? 'aim_bow' : a.ph === Ph.Loose ? 'shoot_bow' : 'idle');
  a.facing = a.tyaw;
}

function furrow(z: Zone, a: Agent, dt: number): void {
  if (a.ph === Ph.Break) {
    setAnim(a, a.breakAnim);
    if (a.timer <= 0) { a.ph = Ph.Work; a.timer = 8 + 10 * rnd(a, 25); }
    return;
  }
  setAnim(a, a.anim);
  a.draw.mainHand = a.main;
  z.work.at(a, undefined, dt * z.clockSpeed);
  if (a.timer > 0) return;
  if (rnd(a, 26) < 0.2) { a.ph = Ph.Break; a.timer = 2 + 3.5 * rnd(a, 27); a.breakAnim = rnd(a, 28) < 0.4 ? 'drink' : 'idle'; a.draw.mainHand = a.breakAnim === 'drink' ? 'none' : a.main; return; }
  // a pace or two along the strip, turning at the ends
  a.stepsDone++;
  if (a.stepsDone > 7) { a.stepsDone = 0; a.stepDir = -a.stepDir; }
  const step = 1.1 * a.stepDir;
  const nx = a.tx + Math.sin(a.tyaw) * step, nz = a.tz + Math.cos(a.tyaw) * step;
  if (z.nav.walkable(nx, nz)) { a.tx = nx; a.tz = nz; a.setDirect(nx, nz); a.st = St.Walk; a.paceScale = 0.45; a.leg = 1; a.facing = a.tyaw; }
  else { a.stepDir = -a.stepDir; a.timer = 3; }
}

function faceGroup(z: Zone, a: Agent): void {
  if (a.counter % 30 !== 0) { a.counter++; return; }
  a.counter++;
  const n = z.grid.query(a.x, a.z, 4.5, z.nbuf);
  let best: Agent | null = null, bd = 1e9;
  for (let k = 0; k < n; k++) {
    const b = z.agentsArr[z.nbuf[k]];
    if (b === a || b.dead || b.group !== a.group || b.st !== St.Idle) continue;
    const dd = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
    if (dd < bd) { bd = dd; best = b; }
  }
  if (best) { a.facing = yawTo(a.x, a.z, best.x, best.z); setAnim(a, 'talk'); }
  else if (a.anim === 'talk') { a.facing = NaN; setAnim(a, 'idle'); }
}

// ---------------------------------------------------------------------------------------------
// doors
// ---------------------------------------------------------------------------------------------

function atDoor(z: Zone, a: Agent, dt: number): void {
  void dt;
  setAnim(a, 'idle');
  a.draw.carry = a.carry === 'child' ? 'child' : a.draw.carry;
  if (a.building < 0) { a.dead = true; z.hide(a.personId, a.arriveBy + 0.001); return; }
  a.yaw = turnToward(a.yaw, a.tyaw + Math.PI, TURN_RATE * 0.5 * dt);
  // still bound for this door? The schedule may have them set off again before they could go in: then they do not step in and out
  if (z.zoneT >= a.doorCheck) {
    a.doorCheck = z.zoneT + 0.6;
    z.sched.intent(a.person, z.now, z.I);
    if (!z.I.indoors || z.I.away || z.I.building !== a.building) { a.st = St.Idle; a.replanAt = 0; return; }
  }
  const free = z.doorNext.get(a.building) ?? 0;
  if (z.zoneT < free) return;
  z.doorNext.set(a.building, z.zoneT + 0.7);
  // the door opens for them and swings to behind them (docs/INTERIORS.md)
  const bs = z.state.buildings.get(a.building);
  const pl = bs ? z.nav.interiors.placed(bs) : null;
  if (pl && pl.plan.main >= 0) z.doors.pass(a.building, pl.plan.main);
  // step through the door: one metre towards the building, then gone
  a.st = St.Ghost;
  a.wicket = 0;
  a.ghostX = a.x - Math.sin(a.tyaw) * 1.5; a.ghostZ = a.z - Math.cos(a.tyaw) * 1.5;
}

function ghost(z: Zone, a: Agent, dt: number): void {
  const dx = a.ghostX - a.x, dz = a.ghostZ - a.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const v = 1.5 * dt;
  setAnim(a, a.draw.carry !== 'none' ? 'carry_walk' : 'walk');
  a.draw.moveSpeed = 1.5 * z.clockSpeed;
  a.yaw = turnToward(a.yaw, Math.atan2(dx, dz), TURN_RATE * dt);
  if (d <= v && a.wicket > 0) {
    // to the wicket, and through it; then on
    a.x = a.ghostX; a.z = a.ghostZ;
    if (--a.wicket > 0) { a.ghostX = a.wicketX; a.ghostZ = a.wicketZ; return; }
    a.y = z.nav.groundY(a.x, a.z);
    goTo(z, a, a.tx, a.tz, a.paceScale, a.scheduled);
    return;
  }
  if (d <= v) {
    a.x = a.ghostX; a.z = a.ghostZ; a.dead = true;
    // up a stair takes a few seconds: he is seen on the top after that
    z.hide(a.personId, a.wantUp ? Math.max(a.arriveBy, z.now) + 0.011 : a.arriveBy + 0.001);
    // in at the door of a room that is drawn: they walk on in to their place
    if (a.building >= 0) z.indoors.arrive(a.personId);
    return;
  }
  a.x += (dx / d) * v; a.z += (dz / d) * v;
}

// ---------------------------------------------------------------------------------------------
// held and scripted
// ---------------------------------------------------------------------------------------------

function hold(z: Zone, a: Agent, dt: number): void {
  setAnim(a, a.heldFace ? 'talk' : 'idle');
  const other = a.heldFace ? z.positionOf(a.heldFace) : null;
  if (other) a.yaw = turnToward(a.yaw, yawTo(a.x, a.z, other.x, other.z), TURN_RATE * dt);
  a.draw.carry = 'none';
  if (z.zoneT > a.heldUntil) { a.control = 'ai'; a.replanAt = 0; }
}

function script(z: Zone, a: Agent, dt: number): void {
  const o = a.order;
  if (!o && a.mode === Mode.Plough && a.summoned) { atPlough(z, a, dt); return; }
  if (!o) {
    setAnim(a, 'idle');
    // unordered summoned people face the player
    const p = z.player;
    if (p && a.summoned) a.yaw = turnToward(a.yaw, yawTo(a.x, a.z, p.x, p.z), TURN_RATE * 0.5 * dt);
    return;
  }
  a.orderT += dt;
  switch (o.kind) {
    case 'goto':
      if (o.main) a.draw.mainHand = o.main;
      if (a.st === St.Walk) { walk(z, a, dt); return; }
      if (a.st === St.Wait) { waiting(z, a, dt); return; }
      if (a.orderT < dt * 1.5) {
        // a rider goes at the gait ordered, a man at his walk or (told to hurry) his run
        const g = o.gait ?? (o.run ? 'jog' : 'walk');
        a.gait = g; a.rideTo = horseSpeed(g);
        goTo(z, a, o.x, o.z, g === 'walk' ? 1.1 : Math.max(2.2, a.runSpeed / a.baseSpeed));
        return;
      }
      a.order = null; a.rideTo = 0; setAnim(a, 'idle');
      return;
    case 'approach': {
      const m = z.motionOf(o.target);
      if (!m) { a.rideTo = 0; setAnim(a, 'idle'); return; }
      const want = o.distance ?? 3;
      const d = Math.hypot(m.x - a.x, m.z - a.z);
      // as fast as ordered when far, slowing as he closes (a horse gallops, canters, trots, walks; a man runs, then walks)
      const top = o.gait ?? (a.mounted ? 'trot' : 'walk');
      const near: AgentGait = a.mounted ? (d > 70 ? 'gallop' : d > 28 ? 'canter' : d > 12 ? 'trot' : 'walk') : (d > 14 ? 'jog' : 'walk');
      const g: AgentGait = GAIT_RANK[near] < GAIT_RANK[top] ? near : top;
      a.gait = g;
      a.rideTo = horseSpeed(g);
      a.paceScale = g === 'walk' ? 1.15 : Math.max(2.2, a.runSpeed / a.baseSpeed);
      if (d <= want + 0.8) {
        // up with him: stands, facing him
        a.rideTo = 0;
        if (a.st !== St.Idle) { a.st = St.Idle; a.pathN = a.pathI = 0; }
        a.yaw = turnToward(a.yaw, yawTo(a.x, a.z, m.x, m.z), TURN_RATE * 0.8 * dt);
        setAnim(a, 'idle');
        return;
      }
      // the place to stand: `want` metres from him, on the line to us, turned to one side so the men do not queue in his shadow
      const ang = Math.atan2(a.x - m.x, a.z - m.z) + (o.side ?? 0) * 0.5;
      chase(z, a, m.x + Math.sin(ang) * want, m.z + Math.cos(ang) * want, dt);
      if (a.st === St.Walk) walk(z, a, dt); else if (a.st === St.Wait) waiting(z, a, dt);
      return;
    }
    case 'follow': {
      const lead = z.positionOf(o.leader);
      if (!lead) { setAnim(a, 'idle'); a.rideTo = 0; return; }
      const dist = Math.hypot(lead.x - a.x, lead.z - a.z);
      const want = o.distance ?? 2.2;
      if (a.mounted) {
        // a rider keeps the leader's pace (never faster than a canter) and rides on after him as he walks
        const lm = z.motionOf(o.leader);
        a.rideTo = clamp((lm ? lm.speed : 0) * 1.05 + Math.max(0, dist - want) * 0.35, 0, Math.max(HORSE_CANTER, (lm ? lm.speed : 0) * 1.15 + 0.6));
        if (dist <= want + 0.4) {
          a.rideTo = 0;
          if (a.st !== St.Idle) { a.st = St.Idle; a.pathN = a.pathI = 0; }
          a.yaw = turnToward(a.yaw, yawTo(a.x, a.z, lead.x, lead.z), TURN_RATE * 0.5 * dt);
          setAnim(a, 'idle');
          return;
        }
        chase(z, a, lead.x, lead.z, dt);
        if (a.st === St.Walk) walk(z, a, dt); else if (a.st === St.Wait) waiting(z, a, dt);
        return;
      }
      if (a.st === St.Walk) {
        // keep to the leader's pace
        a.paceScale = clamp(0.8 + (dist - want) / 5, 0.7, 2.4);
        walk(z, a, dt);
        if (dist < want + 0.3) { a.st = St.Idle; a.pathN = a.pathI = 0; }
        return;
      }
      if (a.st === St.Wait) { waiting(z, a, dt); return; }
      setAnim(a, 'idle');
      a.yaw = turnToward(a.yaw, yawTo(a.x, a.z, lead.x, lead.z), TURN_RATE * 0.5 * dt);
      if (dist > want + 1.6) goTo(z, a, lead.x, lead.z, clamp(0.9 + (dist - want) / 6, 0.9, 2.3));
      return;
    }
    case 'face': {
      const t = z.positionOf(o.target);
      setAnim(a, 'idle');
      if (t) a.yaw = turnToward(a.yaw, yawTo(a.x, a.z, t.x, t.z), TURN_RATE * dt);
      return;
    }
    case 'perform':
      setAnim(a, o.anim);
      if (o.mainHand) a.draw.mainHand = o.mainHand;
      if (o.yaw !== undefined) a.yaw = turnToward(a.yaw, o.yaw, TURN_RATE * dt);
      if (a.orderT >= o.seconds) endOrder(a);
      return;
    case 'flee': {
      const dx = a.x - o.from.x, dz = a.z - o.from.z;
      const d = Math.hypot(dx, dz) || 1;
      const sp = a.runSpeed;
      z.nav.move(a.x, a.z, (dx / d) * sp * dt, (dz / d) * sp * dt, a.radius, z.mr);
      a.x = z.mr.x; a.z = z.mr.z;
      a.yaw = turnToward(a.yaw, Math.atan2(dx, dz), TURN_RATE * dt);
      setAnim(a, 'run');
      if (a.orderT > 7 || d > 60) endOrder(a);
      return;
    }
    case 'resume': endOrder(a); return;
  }
}

const GAIT_RANK: Record<AgentGait, number> = { walk: 0, jog: 1, trot: 1, canter: 2, gallop: 3 };

/**
 * Keeps going to a point that moves (a person walking): a fresh path when the point has moved far from where the last one was aimed,
 * and at the latest every second or so while it is not near; a path in hand is followed meanwhile. Sets Wait/Walk like `goTo`.
 */
function chase(z: Zone, a: Agent, tx: number, tz: number, dt: number): void {
  a.apT -= dt;
  const moved = Math.hypot(tx - a.apX, tz - a.apZ);
  if (a.st === St.Idle || (a.apT <= 0 && moved > 2.2) || a.apT < -3) {
    a.apT = 0.7; a.apX = tx; a.apZ = tz;
    goTo(z, a, tx, tz, a.paceScale);
  }
}

/** An order is over: back to the routine, except for summoned people, who stay put until dismissed. */
export function endOrder(a: Agent): void {
  a.order = null;
  a.rideTo = 0;
  if (a.summoned) { a.st = St.Idle; return; }
  a.control = 'ai'; a.replanAt = 0; a.sig = 0;
}

// ---------------------------------------------------------------------------------------------
// reactions to the player
// ---------------------------------------------------------------------------------------------

function reactions(z: Zone, a: Agent, dt: number): void {
  const p = z.player;
  const d = a.draw;
  if (!p) { d.lookYaw = 0; return; }
  const dx = p.x - a.x, dz = p.z - a.z;
  const dist2 = dx * dx + dz * dz;
  if (dist2 > 100) {
    if (a.lookYaw !== 0) { a.lookYaw *= 0.9; if (Math.abs(a.lookYaw) < 0.01) a.lookYaw = 0; d.lookYaw = a.lookYaw; }
    return;
  }
  const dist = Math.sqrt(dist2);
  // glance at the player when they are near and roughly in front
  const rel = angleDiff(a.yaw, Math.atan2(dx, dz));
  const target = Math.abs(rel) < 2.0 && dist < 8 ? clamp(rel, -1.1, 1.1) : 0;
  a.lookYaw += (target - a.lookYaw) * Math.min(1, dt * 4);
  d.lookYaw = a.lookYaw;
  if (a.greetCool > 0) a.greetCool -= dt;
  if (a.overlay !== '' || a.st === St.Door || a.st === St.Ghost) return;
  if (dist > 3.4 || a.speech !== null) return;
  const playerTier = p.tier;
  // a lord passes: peasants kneel briefly (rarely all at once), kin wave, others greet
  if (a.greetCool <= 0) {
    if (z.canGreet()) {
      const kin = z.isKin(a, p.who);
      const sit: 'greet' | 'greet_superior' | 'greet_kin' = kin ? 'greet_kin' : playerTier >= a.tier + 2 ? 'greet_superior' : 'greet';
      if (playerTier >= 5 && a.tier <= 2 && a.st === St.Idle && a.anim !== 'sit' && hash01(a.personId, Math.floor(z.now), 41) < 0.35) {
        a.overlay = 'kneel'; a.overlayUntil = z.zoneT + 2.6;
      } else if (kin && dist > 1.2) {
        a.overlay = 'wave'; a.overlayUntil = z.zoneT + 1.9;
      }
      z.greet(a, sit);
      a.greetCool = 50 + 70 * hash01(a.personId, Math.floor(z.zoneT / 10), 42);
    }
  }
}

/** Is the person someone to step aside for (rank)? */
export function ageOf(z: Zone, a: Agent): number { return ageYears(a.person, z.now); }
export { hasFlag };
