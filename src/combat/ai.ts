// What NPC fighters decide (SPEC §14): approach and take a flanking place, circle, strike, answer a blow with a
// guard, a roll or a step back, archers keep their distance and loose when the line is clear, beasts rush
// in and fall back, and when the odds turn morale breaks: the humble run, nobles yield for ransom.
// Thinking runs every ~0.12 s per fighter; the state machine in arena.tickShared does the timing.
import { LONG } from './strike';
import { clamp, hash01, sideOf, yawTo } from '../core/math';
import { gap, type Arena, type Fight } from './arena';
import { BASH, CHAIN, KICK, styleOf, type Move } from './styles';
import { D, R, S, normAngle, type Fighter, type Line } from './fighter';
import { absorbRate } from './aiHelpers';
import { ballisticPitch } from './projectiles';
import { COUCH_MIN_SPEED, couchable, type AttackKey } from './weapons';

const THINK_PERIOD = 0.11;
const FLEE_SPEED = 1.0;
/** How many men press one foe at a time (the rest wait their chance round him): fewer on the player, so a fight reads. */
export const PRESS_ON_PLAYER = 2;
export const PRESS_ON_MAN = 3;

export function think(a: Arena, f: Fighter, dt: number): void {
  const fight = a.fights.get(f.fight);
  if (!fight) return;
  f.think -= dt;
  if (f.turnRest > 0) f.turnRest -= dt;
  switch (f.st) {
    case S.Dead: case S.Gone: case S.Down: case S.Hit: case S.Stagger: case S.Yield: case S.Shoot:
      f.wantSpeed = 0;
      if (f.st === S.Shoot && f.target) f.wantYaw = yawTo(f.x, f.z, f.target.x, f.target.z);
      return;
    case S.Windup: case S.Recover: {
      f.wantSpeed = 0;
      const t = f.target;
      if (t && f.st === S.Windup && !Number.isNaN(f.wantYaw)) f.wantYaw = yawTo(f.x, f.z, t.x, t.z);
      // a long point goes after a man who leaps back from it (strike.ts reachesAfter)
      if (t && t.isPlayer && f.st === S.Windup && t.st === S.Dodge && t.dodgeAt > 0.1 && f.gear.weapon.reach >= LONG && !f.mounted && !f.isAnimal) f.lunge = Math.max(f.lunge, 4.6);
      // a practised fighter feints: the blow is checked as the foe commits his guard to it, and the guard is drawn wide
      if (t && f.st === S.Windup && f.t > f.dur * 0.35 && f.t < f.dur * 0.6 && t.st === S.Block && t.guardLine === f.line && f.melee >= 6 && !f.isAnimal
        && f.feints < 4 && f.answeredSerial !== -f.serial) {
        f.answeredSerial = -f.serial; // decide once per blow
        if (hash01(f.personId, f.serial, 11) < 0.08 + 0.015 * f.melee) feint(a, f, t);
      }
      return;
    }
    case S.Dodge: return;
    case S.Block:
      f.wantSpeed = 0;
      if (f.t >= f.guardFor) a.toIdle(f);
      else if (f.target) f.wantYaw = yawTo(f.x, f.z, f.target.x, f.target.z);
      return;
    default: break;
  }
  // the host is forming up: nobody fights yet
  if (fight.scene?.muster) { fight.scene.muster.direct(f); return; }
  const aiming = f.st === S.Aim || f.st === S.Draw;
  if (f.think > 0 && !aiming) return;
  if (!aiming) f.think = THINK_PERIOD + (f.key % 7) * 0.006;
  f.dtThink = dt;

  // ---- courage ----
  if (moraleBreaks(a, f, fight)) return;
  if (f.st === S.Flee) { fleeStep(a, f, fight); return; }

  // ---- the storm: a man with a job (ram, ladder, wall) is the scene's ----
  if (fight.scene && (f.role !== 0 || fight.scene.events.ducks(f)) && fight.scene.direct(a, f, fight)) return;
  if (fight.field && f.role === R.Engine && fight.field.engines.crewStep(f)) return;
  // ---- the order of his group (command.ts) ----
  if (f.dMode !== D.Free || f.dTarget !== null) { if (obey(a, f, fight)) return; }

  // ---- who ----
  f.retarget -= THINK_PERIOD;
  if (f.target && f.target.hiddenT > 0 && Math.hypot(f.target.x - f.x, f.target.z - f.z) > 1.6) { f.target = null; f.retarget = 0; }
  if (!f.target || !f.target.active || f.retarget <= 0) {
    f.target = pickTarget(a, f, fight);
    f.retarget = 0.7 + (f.key % 5) * 0.15;
  }
  const t = f.target;
  if (!t) { f.wantSpeed = 0; return; }
  const g = gap(f, t);
  f.wantYaw = yawTo(f.x, f.z, t.x, t.z);

  if (f.isAnimal) { beastThink(a, f, t, g, fight); return; }
  if (fight.t < fight.beat && t.isPlayer) { f.wantSpeed = 0; return; }
  if (f.gear.ranged && f.shotsLeft > 0 && f.preferRanged) { if (rangedThink(a, f, t, g, fight)) return; }
  meleeThink(a, f, t, g, fight);
}

// ---------------------------------------------------------------------------------------------
// Courage
// ---------------------------------------------------------------------------------------------

function moraleBreaks(a: Arena, f: Fighter, fight: Fight): boolean {
  if (f.st === S.Flee) return false;
  const limit = f.isAnimal ? 22 : 16;
  if (f.morale > limit) return false;
  const p = f.person;
  // nobles and wounded men of rank yield rather than run, when yielding is allowed and the foe is a man; so does anyone
  // faced with a patrol that is taking prisoners
  const taken = fight.subdueSide >= 0 && f.side !== fight.subdueSide;
  if (p && fight.yieldAllowed && (p.rankTier >= 5 || taken || (fight.reason === 'bout' && !f.isPlayer)) && enemiesArePeople(a, f, fight)) {
    f.yielded = true;
    f.set(S.Yield, 'kneel');
    f.wantSpeed = 0;
    a.env.fx.add('dust', f.x, f.y + 0.05, f.z, 0.3);
    a.env.ctx.state.log(a.absDay, 'combat', `${p.first} ${p.byname} yielded.`, [p.id]);
    return true;
  }
  if (f.isPlayer) return false;
  f.fled = true;
  f.target = null;
  f.set(S.Flee, 'run');
  return true;
}

function enemiesArePeople(_a: Arena, f: Fighter, fight: Fight): boolean {
  for (let i = 0; i < fight.sides.length; i++) {
    if (i === f.side) continue;
    for (const e of fight.sides[i].members) if (e.active && e.person) return true;
  }
  return false;
}

function fleeStep(a: Arena, f: Fighter, fight: Fight): void {
  // away from the nearest enemy, along the open ground
  const e = a.nearestEnemy(f, fight, false);
  if (!e) { f.wantSpeed = 0; return; }
  const away = yawTo(e.x, e.z, f.x, f.z);
  f.wantX = Math.sin(away); f.wantZ = Math.cos(away);
  f.wantSpeed = (f.isAnimal ? f.beastRun() : f.mounted ? 8 : 3.7) * FLEE_SPEED;
  f.wantYaw = away;
  f.anim = f.mounted ? 'ride_gallop' : 'run';
  // sidestep a wall
  if (a.nav) {
    const out = { x: 0, z: 0, blocked: false, wading: false };
    a.nav.move(f.x, f.z, f.wantX * 1.5, f.wantZ * 1.5, f.radius, out);
    if (Math.hypot(out.x - f.x, out.z - f.z) < 0.4) {
      const alt = away + (f.key % 2 === 0 ? 1.1 : -1.1);
      f.wantX = Math.sin(alt); f.wantZ = Math.cos(alt);
    }
  }
  if (Math.hypot(e.x - f.x, e.z - f.z) > 48) {
    // out of sight and out of mind: they are not part of this any more
    f.st = S.Gone;
    f.gone = true;
  }
}

// ---------------------------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------------------------

function pickTarget(a: Arena, f: Fighter, fight: Fight): Fighter | null {
  let best: Fighter | null = null;
  let bs = Infinity;
  const mine = fight.sides[f.side].members;
  const allowDown = f.isAnimal || (!f.subduing && (f.person?.rep.cruelty ?? 0) > 25);
  for (let si = 0; si < fight.sides.length; si++) {
    if (si === f.side) continue;
    for (const e of fight.sides[si].members) {
      if (e.gone || e.fled || e.st === S.Dead || e.st === S.Yield) continue;
      // unseen (hero pass): a thief in the shadows or the smoke is not there to be struck at, unless he is close enough to touch
      if (e.hiddenT > 0 && Math.hypot(e.x - f.x, e.z - f.z) > 1.6) continue;
      // a man on the ground cannot strike a man on the wall-walk (or the other way); bows reach everywhere
      if (e.onWall !== f.onWall && !(f.preferRanged && f.shotsLeft > 0 && f.gear.ranged)) continue;
      const downed = e.st === S.Down;
      if (downed && !allowDown) continue;
      let s = Math.hypot(e.x - f.x, e.z - f.z) + (downed ? 25 : 0);
      let crowd = 0;
      for (const m of mine) if (m !== f && m.target === e) crowd++;
      s += crowd * 1.7;
      if (e === f.target) s -= 2.5;
      if (e.isPlayer) s -= 0.5;
      if (s < bs) { bs = s; best = e; }
    }
  }
  void a;
  return best;
}

// ---------------------------------------------------------------------------------------------
// Melee
// ---------------------------------------------------------------------------------------------

/** Speed (m/s) of a destrier at the charge; below `LANCE_MIN` the point has no weight. */
const LANCE_GALLOP = 9.5;

/** A mounted man with a lance: gallop at the foe, strike at the point, wheel away, come round again. True if it took the turn. */
function lanceThink(a: Arena, f: Fighter, t: Fighter, g: number): boolean {
  if (f.wheel > 0) {
    f.wheel -= THINK_PERIOD;
    if (f.wheel <= 0) f.shockDealt = false;
    if (f.st === S.Charge) a.toIdle(f);
    const away = yawTo(t.x, t.z, f.x, f.z) + (f.key % 2 === 0 ? 0.7 : -0.7);
    f.wantX = Math.sin(away); f.wantZ = Math.cos(away); f.wantSpeed = 6.5; f.wantYaw = away; f.anim = 'ride_gallop';
    return true;
  }
  const reach = f.gear.weapon.reach + 0.6;
  if (f.st === S.Idle || f.st === S.Block || f.st === S.Recover) f.set(S.Charge, 'ride_charge', 99);
  const off = Math.abs(normAngle(yawTo(f.x, f.z, t.x, t.z) - f.yaw));
  if (g <= reach && off < 0.38 && f.speed >= COUCH_MIN_SPEED) {
    a.lanceStrike(f, t, f.speed);
    f.wheel = 1.8 + a.rng.next() * 0.8;
    a.toIdle(f);
    return true;
  }
  f.wantX = Math.sin(f.wantYaw); f.wantZ = Math.cos(f.wantYaw);
  f.wantSpeed = g > 6 ? LANCE_GALLOP : 7;
  return true;
}

/**
 * A rider under a charge order with a sword (or any weapon that is not couched): canter in on the man, cut in passing, ride on
 * through and wheel out, then come round again. Before this, horse that had charged stood in the press at a walk among the foot and
 * were pulled down one by one (owner's report, Dec 2026: six riders in, none out); horse fight by their pace.
 */
function passThink(a: Arena, f: Fighter, t: Fighter, g: number): boolean {
  if (f.wheel > 0) {
    f.wheel -= THINK_PERIOD;
    const away = yawTo(t.x, t.z, f.x, f.z) + (f.key % 2 === 0 ? 0.7 : -0.7);
    f.wantX = Math.sin(away); f.wantZ = Math.cos(away); f.wantSpeed = 6.5; f.wantYaw = away; f.anim = 'ride_gallop';
    if (f.wheel <= 0) f.shockDealt = false;
    return true;
  }
  if (f.passing) {
    // the cut is on its way: keep the pace through the man, then wheel once the arm is back
    if (f.st === S.Windup) { f.wantX = Math.sin(f.wantYaw); f.wantZ = Math.cos(f.wantYaw); f.wantSpeed = 4.5; return true; }
    f.passing = false;
    f.wheel = 1.6 + a.rng.next() * 0.7;
    return true;
  }
  const reach = f.gear.weapon.reach + 0.5;
  if (g <= reach && f.cooldown <= 0 && (f.st === S.Idle || f.st === S.Charge || f.st === S.Recover)) {
    if (f.st !== S.Idle) a.toIdle(f);
    if (a.startAttack(f, 'slash')) { f.passing = true; f.cooldown = 0.9; return true; }
  }
  if (f.st === S.Idle && g > 8) f.set(S.Charge, 'ride_charge', 99);
  f.wantX = Math.sin(f.wantYaw); f.wantZ = Math.cos(f.wantYaw);
  f.wantSpeed = g > 10 ? 8 : 6;
  f.anim = 'ride_gallop';
  return true;
}

function meleeThink(a: Arena, f: Fighter, t: Fighter, g: number, fight: Fight): void {
  if (f.mounted && !f.isPlayer && couchable(f.gear.weapon) && lanceThink(a, f, t, g)) return;
  if (f.mounted && !f.isPlayer && f.dMode === D.Charge && passThink(a, f, t, g)) return;
  const w = f.gear.weapon;
  const reach = w.reach;
  // a man with a bow and a foe on top of him fights with what is at his belt
  const bearing = f.wantYaw;
  const incoming = t.st === S.Windup && t.target === f && g <= t.gear.weapon.reach + 0.6;
  if (incoming && answer(a, f, t, g)) return;

  // ---- taking turns: only a few press one foe at once; the rest wait their chance round him (hero pass, second round) ----
  if (!f.mounted && !f.isPlayer && !t.mounted && f.dMode === D.Free) {
    f.pressing = mayPress(f, t, g, fight);
    if (!f.pressing) {
      // ...but a man busy striking at someone else leaves his flank open
      const busy = (t.st === S.Windup && t.target !== f) || t.st === S.Recover || t.st === S.Stagger;
      if (!(busy && !t.isPlayer && g <= reach + 0.2 && f.cooldown <= 0)) { waitTurn(a, f, t, g); return; }
    }
  }
  // ---- an opening is taken at once: his guard drawn wide by a parry or a feint ----
  if (g <= reach + 0.25 && t.openT > 0 && t.st !== S.Block && f.stamina > f.staminaMax * 0.3) f.cooldown = Math.min(f.cooldown, 0.04);

  if (g > reach + 0.2) {
    // close in, taking a place round the target rather than all queueing in one line
    const slot = ((f.key % 5) - 2) * 0.3 + f.slot;
    const toward = bearing + (g > 3 ? slot : slot * 0.4);
    f.wantX = Math.sin(toward); f.wantZ = Math.cos(toward);
    f.wantSpeed = (g > 7 ? 3.7 : g > 2.5 ? 3.0 : 1.9) * (f.mounted ? 1.9 : 1);
    f.anim = f.mounted ? (f.wantSpeed > 4 ? 'ride_trot' : 'ride_walk') : f.wantSpeed > 2.4 ? 'run' : 'walk';
    return;
  }
  // in reach
  if (reach >= 1.6 && g < reach * (t.isPlayer ? 0.42 : 0.35)) {
    // too close for a pike: give ground
    const away = bearing + Math.PI;
    f.wantX = Math.sin(away); f.wantZ = Math.cos(away); f.wantSpeed = 1.8; f.anim = 'walk';
    return;
  }
  // a parry is answered at once
  if (f.riposteT > 0) f.cooldown = 0;
  // a knife man does not stay in reach: in, a stab or two, and out again
  if (f.backT > 0 && g < reach + 0.7) {
    const away = bearing + Math.PI + 0.5 * f.strafe;
    f.wantX = Math.sin(away); f.wantZ = Math.cos(away); f.wantSpeed = 2.6; f.anim = 'walk';
    return;
  }
  // a raised shield facing him: work round it (now and then a cut at the legs or a blow over it instead)
  if (f.cooldown <= 0 && t.st === S.Block && t.gear.shield && !f.isAnimal && f.melee >= 3) {
    const facing = Math.abs(normAngle(yawTo(t.x, t.z, f.x, f.z) - t.yaw)) < 0.9;
    if (facing && hash01(f.personId, t.serial + Math.floor(t.t * 4), 23) < 0.6) {
      const side = bearing + (Math.PI / 2) * f.strafe * 1.1;
      f.wantX = Math.sin(side); f.wantZ = Math.cos(side); f.wantSpeed = 1.9; f.anim = 'walk';
      return;
    }
  }
  if (f.cooldown <= 0 && f.stamina > 6 && canStrike(f, t)) {
    const key = chooseAttack(a, f, t, g);
    // the line: a cut at the legs when the foe guards high, and with a sword under the rim of a shield (or now and then to keep him honest)
    const low = key === 'slash' && !f.isAnimal && hash01(f.personId, f.serial, 13) < (t.st !== S.Block ? 0.14 : t.guardLine === 'high' ? 0.45 : t.guardLine !== 'low' && behindShield(t) && w.held === 'sword' ? 0.36 : 0.14);
    const jab = key === 'thrust' && w.hands === 1 && behindShield(t) && !f.mounted;
    // a jab goes where the shield is not, when he has the eye for it
    const hook = !jab && behindShield(t) ? hookOf(f, t) : undefined;
    const line: Line | undefined = jab ? (hash01(f.personId, f.serial, 19) < 0.3 + 0.04 * f.melee ? (t.guardLine === 'low' ? 'high' : 'low') : 'mid') : low ? 'low' : undefined;
    // the shield in his face, or a boot, now and then: a man who only ever guards is driven back and opened
    const shove = !hook && g < 0.8 && t.st === S.Block && !t.mounted && f.str >= t.str - 2 && hash01(f.personId, f.serial, 29) < 0.14;
    if (shove ? a.startAttack(f, 'thrust', false, 'mid', false, f.gear.shield && w.hands === 1 ? BASH : KICK) : a.startAttack(f, hook?.key ?? key, false, line, jab, hook)) {
      f.cooldown = (0.25 + a.rng.next() * 0.9) / f.aggression;
      f.wantSpeed = 0;
      runOfBlows(f, t, w.held === 'dagger');
      // others are waiting for their chance at him: after this blow, give way to the next
      if (waiting(f, t, fight) > 0) f.turnRest = 0.9 + a.rng.next() * 0.9;
      return;
    }
  }
  // circle while waiting
  f.strafeT -= THINK_PERIOD;
  if (f.strafeT <= 0) { f.strafe = a.rng.next() < 0.55 ? f.strafe : -f.strafe; f.strafeT = 1.0 + a.rng.next() * 2.2; }
  const tangent = bearing + (Math.PI / 2) * f.strafe;
  const radial = g > reach * 0.9 ? 0.5 : g < reach * 0.5 ? -0.6 : 0;
  const dx = Math.sin(tangent) + Math.sin(bearing) * radial, dz = Math.cos(tangent) + Math.cos(bearing) * radial;
  const l = Math.hypot(dx, dz) || 1;
  f.wantX = dx / l; f.wantZ = dz / l;
  f.wantSpeed = 1.15;
  f.anim = 'walk';
}

/** How hurt a fighter is: 1 whole, 0 dead. */
function whole(f: Fighter): number {
  if (f.person) return clamp(f.person.health.hp, 0, 1);
  return f.beastMax > 0 ? clamp(f.beastHp / f.beastMax, 0, 1) : 1;
}

/**
 * True if this man is among the few who press `t` now: those nearest him, the man who has just struck counting as
 * further off (he gives way), a badly hurt man further still (he lets the fresh ones fight). Hysteresis keeps a man who
 * is pressing at it, so the ring does not flicker.
 */
function mayPress(f: Fighter, t: Fighter, g: number, fight: Fight): boolean {
  const cap = t.isPlayer ? PRESS_ON_PLAYER : PRESS_ON_MAN;
  const score = (m: Fighter, gm: number): number => gm + (m.turnRest > 0 ? 1.6 : 0) - (m.pressing ? 0.6 : 0) + (whole(m) < 0.3 ? 2.5 : 0);
  const mine = score(f, g);
  let ahead = 0;
  for (const m of fight.sides[f.side].members) {
    if (m === f || m.target !== t || !m.alive || m.fled || m.mounted || m.st === S.Flee || m.st === S.Down || m.st === S.Yield) continue;
    if (m.gear.ranged && m.preferRanged && m.shotsLeft > 0) continue; // archers stand off: they do not take a turn
    if (score(m, gap(m, t)) < mine && ++ahead >= cap) return false;
  }
  return true;
}

/** Men of the same side after `t` who are waiting their turn. */
function waiting(f: Fighter, t: Fighter, fight: Fight): number {
  let n = 0;
  for (const m of fight.sides[f.side].members) if (m !== f && m.target === t && m.alive && !m.pressing && !m.fled && !m.mounted) n++;
  return n;
}

/**
 * Waiting a turn: a step outside the foe's reach, spread round him and drawn to his flanks and back (a man fighting
 * two in front has a third behind him), facing him, ready.
 */
function waitTurn(a: Arena, f: Fighter, t: Fighter, g: number): void {
  const ring = t.gear.weapon.reach + 1.3 + (whole(f) < 0.3 ? 1.2 : 0);
  const spread = ((f.key % 5) - 2) * 0.75;
  const ang = t.yaw + Math.PI + spread; // round his back
  const px = t.x + Math.sin(ang) * (ring + 0.8), pz = t.z + Math.cos(ang) * (ring + 0.8);
  const dx = px - f.x, dz = pz - f.z;
  const d = Math.hypot(dx, dz);
  f.wantYaw = yawTo(f.x, f.z, t.x, t.z);
  if (g < ring - 0.3) {
    // too close for one who is waiting: a step back
    const away = f.wantYaw + Math.PI + f.strafe * 0.5;
    f.wantX = Math.sin(away); f.wantZ = Math.cos(away); f.wantSpeed = 1.6; f.anim = 'walk';
    return;
  }
  if (d > 0.8) {
    // round to his flank: along the ring rather than through him
    const toSpot = Math.atan2(dx, dz);
    const tangent = f.wantYaw + (Math.PI / 2) * (normAngle(toSpot - f.wantYaw) > 0 ? 1 : -1);
    const mix = g > ring + 2 ? 0 : 0.65;
    const vx = Math.sin(toSpot) * (1 - mix) + Math.sin(tangent) * mix, vz = Math.cos(toSpot) * (1 - mix) + Math.cos(tangent) * mix;
    const l = Math.hypot(vx, vz) || 1;
    f.wantX = vx / l; f.wantZ = vz / l;
    f.wantSpeed = d > 4 ? 2.8 : 1.5;
    f.anim = f.wantSpeed > 2.4 ? 'run' : 'walk';
    return;
  }
  f.wantSpeed = 0;
  f.anim = 'idle';
  void a;
}

/** A feint: the blow is checked before it lands; the foe who guarded against it is drawn wide for a moment. */
export function feint(a: Arena, f: Fighter, t: Fighter | null): void {
  a.toIdle(f);
  f.attack = null; f.impacted = false;
  f.stamina = Math.max(0, f.stamina - 4);
  f.feints++;
  f.cooldown = 0;
  if (t && t.st === S.Block) {
    t.openT = 0.6;
    a.toIdle(t);
    if (t.isPlayer) a.env.notify('warn', 'A feint! Your guard is drawn wide.', t.personId);
  }
}

/**
 * How his blows follow one another. A practised hand throws two or three in a run, one flowing out of the last, then stands off a little
 * longer: as many blows in a minute as before, but in bursts with room between them to answer. A knife man springs back after his.
 */
function runOfBlows(f: Fighter, t: Fighter, knife: boolean): void {
  if (f.isAnimal || f.mounted) return;
  if (f.follow > 0) {
    f.follow--;
    if (f.follow > 0) { f.cooldown = 0; return; }
    f.cooldown *= 1.5 + 0.35 * f.combo;
    if (knife) f.backT = 1.1;
    return;
  }
  const h = hash01(f.personId, f.serial, 31);
  const p = clamp(0.12 + 0.035 * f.melee + (t.st === S.Hit || t.st === S.Stagger ? 0.25 : 0), 0, 0.6) * (f.breath > 0.45 ? 1 : 0.2);
  if (h < p) { f.follow = h < p * 0.35 && f.melee >= 5 ? CHAIN - 1 : 1; f.cooldown = 0; }
  else if (knife) f.backT = 0.8;
}

/** An axe or a bill at a raised shield: now and then he hooks it down instead of beating at it. */
function hookOf(f: Fighter, t: Fighter): Move | undefined {
  const hook = styleOf(f.gear.weapon).chains.LH;
  if (!hook?.hook || f.mounted || f.melee < 3) return undefined;
  return hash01(f.personId, f.serial, 37) < 0.16 + 0.015 * f.melee && t.openT <= 0 ? hook : undefined;
}

function canStrike(f: Fighter, t: Fighter): boolean {
  void f; void t;
  return true;
}

/** He stands behind a raised shield. */
function behindShield(t: Fighter): boolean { return t.st === S.Block && t.gear.shield !== null && t.gear.weapon.hands === 1; }

/** The answer to a blow coming in: guard, roll away, or give ground. Returns true if it took the fighter's turn. */
function answer(a: Arena, f: Fighter, t: Fighter, g: number): boolean {
  if (f.answered === t && f.answeredSerial === t.serial) return false;
  const remaining = t.dur - t.t;
  if (remaining > 0.34) return false;
  f.answered = t; f.answeredSerial = t.serial;
  const rng = a.rng;
  const skill = f.melee;
  const react = clamp(0.42 + 0.035 * skill + 0.022 * (f.agi - 10) + (f.gear.shield ? 0.12 : 0) + (f.person?.traits.includes('brave') ? 0.04 : 0) - (1 - f.breath) * 0.2
    + (whole(f) < 0.35 ? 0.1 : 0), 0.1, 0.9); // a badly hurt man thinks of his guard first
  if (rng.next() > react) return false;
  // a guard drawn wide (by a parry or a feint) cannot come back in time
  const canGuard = f.stamina > 8 && (f.gear.weapon.guard > 0.15 || f.gear.shield !== null) && !f.isAnimal && f.openT <= 0;
  const dodgeP = f.isAnimal ? 0.55 : clamp(0.18 + 0.03 * (f.agi - 10) + (f.gear.worn > 8 ? -0.05 : 0), 0.05, 0.55);
  const r = rng.next();
  if (canGuard && r > dodgeP) {
    f.set(S.Block, 'block');
    f.guardT = 0;
    // reading the blow: the line it comes on, by skill and a sharp eye (a feinter is read less surely)
    const read = clamp(0.5 + 0.05 * skill + 0.02 * (f.per - 10) + (f.gear.shield ? 0.08 : 0) - 0.04 * t.feints, 0.3, 0.95);
    const h = hash01(f.personId, t.serial, 17);
    f.guardLine = h < read ? t.line : (t.line === 'mid' ? (h > 0.5 + read / 2 ? 'high' : 'low') : 'mid');
    f.guardFor = Math.max(0.15, remaining + 0.3 + rng.next() * 0.3);
    f.wantSpeed = 0;
    return true;
  }
  if (f.stamina > 10 && f.dodgeCd <= 0) {
    const side = (f.key + t.serial) % 2 === 0 ? 1 : -1;
    const away = yawTo(t.x, t.z, f.x, f.z);
    // to a side of it, or (from a blow that comes straight down or on, as often as not) straight back
    const dir = away + side * (t.line !== 'mid' && hash01(f.personId, t.serial, 41) < 0.5 ? 0.15 : 1.2);
    f.dodgeDx = Math.sin(dir); f.dodgeDz = Math.cos(dir);
    f.react = sideOf(f.dodgeDx, f.dodgeDz, f.yaw);
    f.stamina = Math.max(0, f.stamina - 10);
    f.dodgeI = 0.3; f.dodgeCd = 1.2;
    f.set(S.Dodge, f.isAnimal ? 'walk' : 'dodge', 0.45);
    return true;
  }
  void g;
  return false;
}

function chooseAttack(a: Arena, f: Fighter, t: Fighter, g: number): AttackKey {
  const w = f.gear.weapon;
  const rng = a.rng;
  if (f.isAnimal) return 'slash';
  // a raised shield: break it (an axe is made for it) or slip the point past its edge; a cut only springs back off it
  if (behindShield(t)) {
    const breaker = w.held === 'war_axe' || w.held === 'axe' || w.held === 'mace' ? 0.6 : 0.34;
    const r = rng.next();
    if (r < breaker * (f.breath > 0.4 ? 1 : 0.4)) return 'overhead';
    if (r < breaker + 0.42 && w.attacks.thrust.dmg > 10) return 'thrust';
  }
  // armour that turns cuts invites the point or a hammer blow
  const armoured = absorbRate(t) >= 12;
  const th = w.attacks.thrust, sl = w.attacks.slash, ov = w.attacks.overhead;
  if (w.id === 'spear' || w.id === 'dagger' && armoured) return 'thrust';
  const heavyP = (0.12 + 0.2 * f.aggression) * (f.breath > 0.55 ? 1 : 0.3) * (t.st === S.Stagger || t.st === S.Hit ? 2.2 : 1);
  if (rng.next() < heavyP) return 'overhead';
  if (armoured && (th.ap > sl.ap + 0.05 || ov.ap > sl.ap + 0.1) && rng.next() < 0.6) return th.ap >= ov.ap * 0.9 ? 'thrust' : 'overhead';
  if (g > w.reach - 0.2 && th.dmg >= sl.dmg * 0.8 && rng.next() < 0.5) return 'thrust';
  return rng.next() < 0.2 ? 'thrust' : 'slash';
}

// ---------------------------------------------------------------------------------------------
// Archers
// ---------------------------------------------------------------------------------------------

/** Returns true if the archer used the turn (loosing, drawing, moving to range); false to fight hand to hand. */
function rangedThink(a: Arena, f: Fighter, t: Fighter, g: number, fight: Fight, stand = false): boolean {
  const r = f.gear.ranged!;
  // a man at the archer's throat is fought with the knife
  if (g < 2.6) { if (f.st === S.Aim || f.st === S.Draw) { a.toIdle(f); f.nocked = false; } return false; }
  const lo = 8, hi = Math.min(r.range * 0.6, 34);
  const bearing = yawTo(f.x, f.z, t.x, t.z);
  if (f.st === S.Aim) {
    f.wantSpeed = 0;
    f.heldDraw += f.dtThink;
    const err = Math.abs(normAngle(bearing - f.yaw));
    const ready = f.t >= r.aimTime * (1.15 - 0.02 * Math.min(f.archery, 10)) + (f.key % 4) * 0.12;
    if (g > r.range * 0.9 || g < 3 || !lineClear(a, f, t, fight)) { a.toIdle(f); f.nocked = false; f.cooldown = 0.3; return true; }
    if (ready && err < 0.2 && (r.type === 'bow' || f.loaded)) {
      f.set(S.Shoot, r.type === 'crossbow' ? 'shoot_crossbow' : 'shoot_bow', r.type === 'crossbow' ? 0.7 : 0.8);
      f.impacted = false;
      f.pitch = pitchTo(f, t, r.speed);
    }
    return true;
  }
  if (f.st === S.Draw) { f.wantSpeed = 0; f.wantYaw = bearing; return true; }
  if (f.st === S.Reload) {
    // reloading behind the line: back off a little
    f.wantYaw = bearing;
    if (g < lo) { f.wantX = Math.sin(bearing + Math.PI); f.wantZ = Math.cos(bearing + Math.PI); f.wantSpeed = 1.6; f.anim = 'reload_crossbow'; }
    else f.wantSpeed = 0;
    return true;
  }
  if (!stand && g < lo) {
    // keep away: back off, sidestepping if a wall is behind
    const away = bearing + Math.PI + (f.key % 2 ? 0.5 : -0.5);
    f.wantX = Math.sin(away); f.wantZ = Math.cos(away); f.wantSpeed = 2.7; f.anim = 'walk';
    return true;
  }
  if (!stand && g > hi) {
    f.wantX = Math.sin(bearing); f.wantZ = Math.cos(bearing); f.wantSpeed = 2.8; f.anim = 'walk';
    return true;
  }
  if (stand && g > r.range * 0.9) return false;
  if (!lineClear(a, f, t, fight)) {
    if (stand) { f.wantSpeed = 0; f.wantYaw = bearing; return true; }
    const side = bearing + (Math.PI / 2) * f.strafe;
    f.wantX = Math.sin(side); f.wantZ = Math.cos(side); f.wantSpeed = 2; f.anim = 'walk';
    f.strafeT -= THINK_PERIOD;
    if (f.strafeT <= 0) { f.strafe = -f.strafe; f.strafeT = 1.2; }
    return true;
  }
  if (!stand && r.type === 'bow' && f.flame <= 0 && lightUp(a, f, bearing, g)) return true;
  f.wantSpeed = 0;
  if (f.cooldown > 0) return true;
  if (r.type === 'crossbow') {
    if (!f.loaded) { f.set(S.Reload, 'reload_crossbow', r.reload * a.speedOf(f, false)); return true; }
    f.set(S.Aim, 'aim_crossbow', 99);
    f.nocked = true;
  } else f.set(S.Draw, 'draw_bow', r.drawTime * a.speedOf(f, false));
  f.cooldown = 0.2;
  return true;
}

/** With a fire at hand and his man still well off, one archer in two goes to it and lights his arrows. True while he is about it. */
function lightUp(a: Arena, f: Fighter, bearing: number, g: number): boolean {
  if (f.flame < 0) return false;
  if (!f.flameAt) {
    const at = f.key % 2 === 0 || g < 11 ? null : a.env.fireNear?.(f.x, f.z, 15) ?? null;
    if (!at) { if (f.key % 2 === 0 || g >= 11) f.flame = -1; return false; }
    f.flameAt = { x: at.x, z: at.z };
  }
  const dx = f.flameAt.x - f.x, dz = f.flameAt.z - f.z, d = Math.hypot(dx, dz);
  if (g < 7) { f.flameAt = null; f.flame = -1; return false; }
  if (d > 1.7) { f.wantX = dx / d; f.wantZ = dz / d; f.wantSpeed = 2.9; f.anim = 'walk'; return true; }
  // the heads are in it a moment
  f.wantSpeed = 0; f.wantYaw = bearing;
  f.flame = 7; f.flameAt = null; f.cooldown = 1.1;
  a.env.fx.add('fire', f.x + Math.sin(f.yaw) * 0.4, f.y + 0.9, f.z + Math.cos(f.yaw) * 0.4, 0.3);
  return true;
}

function pitchTo(f: Fighter, t: Fighter, speed: number): number {
  const d = Math.hypot(t.x - f.x, t.z - f.z);
  return ballisticPitch(d, (t.y + t.height * 0.6) - (f.y + f.height * 0.82), speed);
}

/** No friend (or neutral) body stands within 0.8 m of the line of fire. */
function lineClear(a: Arena, f: Fighter, t: Fighter, fight: Fight): boolean {
  const dx = t.x - f.x, dz = t.z - f.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1) return true;
  for (const side of fight.sides) for (const m of side.members) {
    if (m === f || m === t || !m.alive) continue;
    if (m.side !== f.side && m.st !== S.Down) continue; // other enemies in the way are just as good a target
    const u = ((m.x - f.x) * dx + (m.z - f.z) * dz) / len2;
    if (u <= 0.05 || u >= 0.95) continue;
    const px = f.x + dx * u, pz = f.z + dz * u;
    if ((m.x - px) * (m.x - px) + (m.z - pz) * (m.z - pz) < 0.64) return false;
  }
  void a;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Beasts
// ---------------------------------------------------------------------------------------------

function beastThink(a: Arena, f: Fighter, t: Fighter, g: number, fight: Fight): void {
  const reach = f.gear.weapon.reach;
  const bearing = f.wantYaw;
  const run = f.beastRun();
  const incoming = t.st === S.Windup && t.target === f && g <= t.gear.weapon.reach + 0.6;
  if (incoming && f.person === null && answer(a, f, t, g)) return;
  // a pack takes turns too: two go in, the others circle and wait for the man to turn his back
  if (!t.mounted && g < 6) {
    f.pressing = mayPress(f, t, g, fight);
    if (!f.pressing && !(t.st === S.Windup && t.target !== f && g <= reach + 0.2)) { waitTurn(a, f, t, g); f.wantSpeed *= 1.4; return; }
  }
  if (g > reach + 0.1) {
    // wolves come in from the flank, hunting as a pack
    const flank = f.animalKind === 'wolf' ? ((f.key % 3) - 1) * 0.9 : 0;
    const toward = bearing + (g > 4 ? flank : flank * 0.3);
    f.wantX = Math.sin(toward); f.wantZ = Math.cos(toward);
    f.wantSpeed = g > 10 ? run : g > 3 ? run * 0.85 : run * 0.6;
    return;
  }
  if (f.cooldown <= 0 && f.stamina > 3) {
    if (a.startAttack(f, 'slash')) {
      f.cooldown = 1.3 + a.rng.next() * 1.8;
      if (waiting(f, t, fight) > 0) f.turnRest = 0.8 + a.rng.next() * 0.8;
      return;
    }
  }
  // snap and fall back: circle at arm's length
  f.strafeT -= THINK_PERIOD;
  if (f.strafeT <= 0) { f.strafe = -f.strafe; f.strafeT = 0.8 + a.rng.next() * 1.5; }
  const tangent = bearing + (Math.PI / 2) * f.strafe;
  const radial = g < reach * 0.8 ? -0.8 : 0.4;
  const dx = Math.sin(tangent) + Math.sin(bearing) * radial, dz = Math.cos(tangent) + Math.cos(bearing) * radial;
  const l = Math.hypot(dx, dz) || 1;
  f.wantX = dx / l; f.wantZ = dz / l;
  f.wantSpeed = 2.9;
}

// ---------------------------------------------------------------------------------------------
// Orders (command.ts): a man whose group has an order follows it
// ---------------------------------------------------------------------------------------------

const CATCH_UP = 3.7;
/** Left well behind (their captain runs, or rides): as fast as legs and horses go in harness. */
const LEFT_BEHIND = 9, RUN_AFTER = 5.2, RIDE_AFTER = 8.5;
const WITHDRAWN = 55;

/** Carries out the order of the man's group. True if it took his turn; false to fight as he would have (with the target it chose). */
function obey(a: Arena, f: Fighter, fight: Fight): boolean {
  switch (f.dMode) {
    case D.Slot: return slotStep(a, f, fight);
    case D.Retreat: return retreatStep(a, f, fight);
    default: {
      // charge or at will: he fights as he would, but at the enemy the order names
      const t = f.dTarget;
      if (t && t.active) { f.target = t; f.retarget = 0.9; }
      return false;
    }
  }
}

/** Walks to the slot, shoots from it, fights off what comes near it and comes back. */
function slotStep(a: Arena, f: Fighter, fight: Fight): boolean {
  const sdx = f.dx - f.x, sdz = f.dz - f.z;
  const sd = Math.hypot(sdx, sdz);
  const e = a.nearestEnemy(f, fight);
  const ge = e ? gap(f, e) : Infinity;
  // archers stand in their line and shoot
  if (e && f.gk === 1 && f.gear.ranged && f.shotsLeft > 0 && f.preferRanged) {
    if (rangedThink(a, f, e, ge, fight, true)) return true;
  }
  if (e && ge <= f.dEngage && sd <= f.dLeash) {
    f.target = e; f.retarget = 0.5;
    return false;
  }
  // a shield wall under the bow keeps its shields up as it comes on (half pace, arrows turned aside)
  if (f.dGuard && f.gear.shield && e && ge < 70 && ge > 8 && f.st === S.Idle && f.stamina > 16 && fight.cmd?.shotAt(f.side)) {
    f.set(S.Block, 'block');
    f.guardT = 1;
    f.guardFor = 0.9;
    return true;
  }
  if (sd > 0.55) {
    const speed = f.dHurry ? (sd > LEFT_BEHIND ? (f.mounted ? RIDE_AFTER : RUN_AFTER) : Math.max(CATCH_UP, f.dSpeed)) : Math.min(f.dSpeed * clamp(sd / 1.8, 0.45, 1.5), Math.max(CATCH_UP, f.dSpeed));
    f.wantX = sdx / sd; f.wantZ = sdz / sd;
    f.wantSpeed = speed;
    f.wantYaw = sd > 2.5 ? Math.atan2(sdx, sdz) : f.dYaw;
    f.anim = f.mounted ? (speed > 2.6 ? 'ride_trot' : 'ride_walk') : speed > 2.4 ? 'run' : 'walk';
    return true;
  }
  f.wantSpeed = 0;
  f.wantYaw = f.dYaw;
  f.anim = f.mounted ? 'ride_idle' : 'idle';
  // a shield wall keeps its guard up while the enemy is close
  if (f.dGuard && e && ge < 7 && f.st === S.Idle && f.stamina > 8 && f.gear.shield) {
    f.set(S.Block, 'block');
    f.guardT = 0;
    f.guardFor = 0.7;
  }
  return true;
}

/** An ordered withdrawal: back to the rally point at the best pace, no morale lost; out of the fight once clear of the enemy. */
function retreatStep(a: Arena, f: Fighter, fight: Fight): boolean {
  const e = a.nearestEnemy(f, fight);
  const dx = f.dx - f.x, dz = f.dz - f.z, d = Math.hypot(dx, dz);
  if (e) {
    const ge = gap(f, e);
    if (ge > WITHDRAWN && d < 6) {
      // clear away: the man leaves the field (counted among those who got away)
      f.fled = true;
      f.st = S.Gone;
      f.gone = true;
      return true;
    }
    // caught by a man at his back: he turns and fights
    if (ge < 1.7 && f.st === S.Idle) { f.target = e; return false; }
  }
  if (d > 2.5) {
    f.wantX = dx / d; f.wantZ = dz / d;
    f.wantSpeed = f.mounted ? 7 : 3.6;
    f.wantYaw = Math.atan2(dx, dz);
    f.anim = f.mounted ? 'ride_gallop' : 'run';
  } else {
    f.wantSpeed = 0;
    f.anim = f.mounted ? 'ride_idle' : 'idle';
    if (e) f.wantYaw = yawTo(f.x, f.z, e.x, e.z);
  }
  return true;
}
