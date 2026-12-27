// Blows and shots: finding who a swing reaches, the defender's answer (dodge, parry, block), the roll for
// where it lands and what armour makes of it, and the reaction of the body that is hit.
import { angleDiff, clamp, yawTo } from '../core/math';
import type { HitLocation, WoundKind } from '../sim/wave3';
import { PARTS, partOfArrow, rollPart, vitalWords, type HitPart } from './parts';
import { PUSH_FADE, gap, type Arena } from './arena';
import { CLEAVE, styleOf, type Move } from './styles';
import { D, R, S, guardCover, normAngle, type Fighter, type Line } from './fighter';
import { ballisticPitch, type Shot } from './projectiles';
import { POINTS, absorb, rollLocation, shapeWound, type LocationOpts, type Shaped } from './wounds';
import { ATTACK_KEYS, DAMAGE_QUALITY } from './weapons';
import { EDGE_WEAR_BLOW, edgeFactor, edgeOf, wearEdge } from '../sim/edge';
import { SPLIT, setShield, shieldState } from '../sim/shield';
import { afterHit, extraArrows, incoming, outgoing, scatterMult } from './heroic';

/** How much further a rider's arm reaches than a man's on foot (m), and how high the saddle is above the ground: arrows below it hit the horse. */
const MOUNT_REACH = 0.45;
export const SADDLE = 1.25;
/** How hard a man who is taking a prisoner hits, against the same man killing. */
const SUBDUE_FORCE = 0.55;
/** A prisoner is left with at least this share of his strength: the blow that would kill him only fells him. */
const SPARE_HP = 0.14;
/** A bout between friends (reason 'bout'): no one blow takes more of a man than this, however well it is placed. */
const BOUT_MOST = 0.2;

// ---- sword and shield (docs/WAR.md §Sword and shield) ----
/** A guard thrown up this late (s) is still on its way: it covers half of what it would. */
const RAISE = 0.06;
/** The window (s) after raising it in which a guard on the right line turns the blow aside. */
const PARRY = 0.24;
/** The man whose blade springs back off a shield is held up this long (s), and open for a part of it. */
export const RECOIL = 0.42;
/** A jab hits this hard against a thrust, and a shield on its line stops only this much of what it would (off its line, less). */
export const JAB_FORCE = 0.7;
const JAB_COVER = 0.5, JAB_COVER_OFF = 0.12;
/** What a blow takes out of the shield that stops it, by the kind of blow (× its weight), and how much more an axe or a mace takes. */
const SHIELD_WEAR = { overhead: 1.15, slash: 0.22, thrust: 0.14, jab: 0.05 };
const SHIELD_BITE: Record<string, number> = { war_axe: 1.6, axe: 1.6, bill: 1.5, mace: 1.35, hammer: 1.2, lance: 2 };
const SHIELD_QUALITY = [0.75, 1, 1.25, 1.5, 1.8];

/** Points in a whole shield: by its make, its quality and the level of the man behind it. */
function shieldPoints(v: Fighter): number {
  const g = v.gear;
  return 95 * (g.shield!.block / 0.86) * (SHIELD_QUALITY[g.shieldQ] ?? 1) * (g.shieldStands ?? 1) * (1 + 0.015 * (v.person?.lvl ?? v.person?.might?.level ?? 1));
}

// ---- slip or guard (docs/WAR.md §Slip or guard) ----
/** A weapon from this reach on (m) is a long one: a pitchfork, a bill, a spear, a lance. */
export const LONG = 1.6;
/** A dodge begun no longer than this before the blow (s) is slipped at the last moment: nothing follows it. */
const LATE_SLIP = 0.2;
const longArm = (att: Fighter | null, b: Blow): boolean => !!att && !att.isAnimal && b.melee && !att.move?.own && b.weapon === att.gear.weapon.id && att.gear.weapon.reach >= LONG;

/** Does this blow find the player though he dodges? Only a long weapon can, and only when he goes too soon and not across its line. */
function reachesAfter(att: Fighter | null, v: Fighter, b: Blow): boolean {
  if (!v.isPlayer || !longArm(att, b) || v.dodgeAt <= LATE_SLIP) return false;
  // the way he goes against the way it comes: 1 = straight back from it, 0 = across
  const l = Math.hypot(v.vx, v.vz), dx = v.x - b.fromX, dz = v.z - b.fromZ, d = Math.hypot(dx, dz) || 1;
  const along = l > 0.5 ? (v.vx * dx + v.vz * dz) / (l * d) : 1;
  return along > 0.75 || along < -0.6;
}

/** How whole the shield on his arm is (0..1); 1 when it was never struck, 0 with none. */
export function shieldWhole(a: Arena, v: Fighter): number {
  if (!v.gear.shield) return 0;
  if (v.shieldLeft < 0) {
    v.shieldMax = shieldPoints(v);
    const kept = v.isPlayer && v.person ? shieldState(a.env.ctx.state, v.person.id, v.gear.shieldKey) : 1;
    v.shieldLeft = v.shieldMax * kept;
  }
  return clamp(v.shieldLeft / Math.max(1, v.shieldMax), 0, 1);
}

/** A blow stopped by the shield bites into it; at nothing it splits and falls from his arm. True: it is gone. */
function hackShield(a: Arena, v: Fighter, b: Blow, att: Fighter | null): boolean {
  shieldWhole(a, v);
  const how = b.jab ? 'jab' : b.how === 'overhead' ? 'overhead' : b.how === 'thrust' ? 'thrust' : 'slash';
  v.shieldLeft -= b.dmg * SHIELD_WEAR[how] * (b.kind === 'bite' ? 0.5 : SHIELD_BITE[b.weapon] ?? 1) * (b.bite ?? 1);
  const whole = Math.max(0, v.shieldLeft / v.shieldMax);
  if (v.isPlayer && v.person) setShield(a.env.ctx.state, v.person.id, v.gear.shieldKey, whole);
  if (whole > SPLIT) return false;
  v.gear.worn = Math.max(0, v.gear.worn - v.gear.shield!.weight);
  v.gear.shield = null;
  v.shieldLeft = -1;
  v.openT = Math.max(v.openT, 0.6);
  v.morale -= 8;
  a.env.fx.add('chips', v.x, v.y + 1.2, v.z, 2.2);
  if (v.isPlayer) a.env.notify('danger', 'Your shield splits from rim to boss! Have it mended at a smithy.', v.personId);
  else if (att?.isPlayer) a.env.notify('gain', 'His shield splits!', att.personId);
  return true;
}

/** The blade springs back off the board: the blow under way is over, and he is held up a moment. */
function recoil(a: Arena, att: Fighter | null): void {
  if (!att || att.isAnimal || att.mounted || att.st !== S.Windup) return;
  a.toRecover(att, RECOIL);
  att.rebound = true;
  att.combo = 0;
  att.chain = '';
  att.follow = 0;
  att.comboT = 0;
  att.openT = Math.max(att.openT, RECOIL * 0.6);
}

/** The wound of a blow struck to take a man alive: it may fell him, it may not kill him. */
function spareLife(w: Shaped, v: Fighter): void {
  const p = v.person;
  if (!p) return;
  w.mortal = false;
  const room = Math.max(0, p.health.hp - SPARE_HP) * v.maxHp;
  if (w.damage > room) {
    const k = w.damage > 0 ? room / w.damage : 0;
    w.damage = room;
    w.rate *= k;
    w.severity = clamp(room / (v.maxHp * 0.9), 0, 1);
    w.bleeding = w.rate > 0.0004;
  }
}

export type BlowOutcome = 'dodged' | 'blocked' | 'parried' | 'missed' | 'hit' | 'stopped';

export interface Blow {
  kind: WoundKind;
  dmg: number;
  ap: number;
  how: LocationOpts['how'];
  /** Fixed hit location (an arrow found it), else rolled. */
  location?: HitLocation;
  weapon: string;
  /** Where the blow came from, for guard angles and the knock-back. */
  fromX: number;
  fromZ: number;
  melee: boolean;
  heightDiff: number;
  /** Extra accuracy of the attacker (0 for arrows: geometry decides). */
  accuracy: number;
  /** The line it comes on (melee): a guard on another line covers it only in part. */
  line?: Line;
  /** The part it found (an arrow's, from where it struck), else rolled in the region (parts.ts). */
  part?: HitPart;
  /** A critical blow: it seeks the vital parts. */
  vital?: boolean;
  /** A jab: it slips past the edge of a shield. */
  jab?: boolean;
  /** How the weapon is thrown (styles.ts): × what it takes from the shield and from the breath behind a guard, the chance that he reels. */
  bite?: number;
  crush?: number;
  reel?: number;
}

export interface BlowResult {
  outcome: BlowOutcome;
  location: HitLocation | null;
  part?: HitPart;
  damage: number;
  killed: boolean;
  stagger: boolean;
}

const LOC_Y: Record<HitLocation, number> = { head: 0.94, torso: 0.7, arm_l: 0.68, arm_r: 0.68, leg_l: 0.3, leg_r: 0.3 };

/**
 * Resolves a swing at its moment of impact: who is in reach and arc, then the blow. The player's needs no fight: it lands on whoever is
 * there (freestrike.ts). True when it met somebody. `sweep`: the blade of a blow that found nothing, going on (no second penalty).
 */
export function impact(a: Arena, f: Fighter, sweep = false): boolean {
  const atk = f.attack;
  const fight = a.fights.get(f.fight);
  if (!atk || (!fight && !f.isPlayer)) return false;
  const facing = f.strikeYaw ?? f.yaw;
  const wide = f.isPlayer && f.mounted ? 0.4 : 0;
  const w = f.gear.weapon;
  // from the saddle the arm is higher and longer: a cut reaches further and comes down on the head
  const mv = f.move;
  const reach = (mv?.own ? mv.own.reach : w.reach + (mv?.reach ?? 0)) + 0.2 + (f.mounted && !w.mounted ? MOUNT_REACH : 0);
  const arc = atk.arc + (mv?.arc ?? 0);
  // the last of the arm goes into it when the player leaps back from a long point
  const stretch = !f.isPlayer && !f.isAnimal && f.target?.isPlayer && f.target.dodgeI > 0 && w.reach >= LONG ? 0.7 : 0;
  let best: Fighter | null = null;
  let bestScore = Infinity;
  for (let si = 0; fight && si < fight.sides.length; si++) {
    if (si === f.side) continue;
    for (const e of fight.sides[si].members) {
      if (e.gone || e.st === S.Dead || e.st === S.Yield || e.fled && e.st === S.Gone) continue;
      if (e.onWall !== f.onWall && e.role !== R.Climb) continue; // the wall-walk is out of reach of the ground (a ladder's top excepted)
      if (e.st === S.Down && (f.subduing || !(f.isPlayer || f.isAnimal || (f.person?.rep.cruelty ?? 0) > 20))) continue;
      const d = gap(f, e);
      if (d > reach + (e === f.target ? stretch : 0)) continue;
      const dd = Math.max(0.3, Math.hypot(e.x - f.x, e.z - f.z));
      const off = Math.abs(normAngle(yawTo(f.x, f.z, e.x, e.z) - facing));
      if (off > arc + wide + Math.atan2(e.radius, dd) + 0.12) continue;
      const score = d + off * 1.3 - (e === f.target ? 0.5 : 0);
      if (score < bestScore) { bestScore = score; best = e; }
    }
  }
  if (fight) fight.quiet = 0;
  // a rider's blow carries the horse's way: the faster the pace, the harder the stroke (a charge with the point is lanceStrike's)
  // a lance is the horse's weapon: from a standing horse it only pokes
  const ride = !f.mounted ? 1 : f.gear.weapon.id === 'lance' ? clamp(0.45 + f.speed * 0.09, 0.45, 1.25) : 1 + clamp(f.speed * 0.05, 0, 0.5);
  if (!best && f.isPlayer && a.env.strikeFree) {
    // nobody of the fight there: whoever else is (a bystander, a beast) takes the blow
    const breathNow = clamp(f.stamina / Math.max(1, f.staminaMax), 0, 1);
    const r = a.env.strikeFree(f, reach, facing, arc + wide, baseDamage(f, mv?.own?.dmg ?? atk.dmg, false, a.rng.next()) * (mv?.dmg ?? 1) * f.power * (0.72 + 0.28 * breathNow) * ride * (f.person?.might?.dmg ?? 1));
    if (r === true) { if (!mv?.own) a.env.struck?.('flesh'); return true; }
    best = r;
    if (!best && a.env.strikeThing?.(f, reach, facing, arc + wide)) return true;
  }
  if (!best) {
    // the blow finds nothing but air: the fighter is open for a moment
    if (!sweep) f.cooldown += 0.15;
    return false;
  }
  // a tired arm hits softer; a riposte off a parry hits harder and surer; a guard drawn wide is easy to find
  const breath = clamp(f.stamina / Math.max(1, f.staminaMax), 0, 1);
  const riposte = f.riposteT > 0;
  const og = outgoing(a, f, best, false);
  // how this weapon is thrown (styles.ts): the move's own weight, how long the arm was drawn back, and where the man stands to it
  const thrown = (mv?.dmg ?? 1) * f.power * standing(f, best);
  const dmg = baseDamage(f, mv?.own?.dmg ?? atk.dmg, atk.kind === 'bite', a.rng.next()) * (0.72 + 0.28 * breath) * (riposte ? 1.15 : 1) * og.mult * thrown * (f.jab ? JAB_FORCE : 1);
  if (og.crit || og.backstab) a.env.fx.add('sparks', best.x, best.y + 1.2, best.z, og.backstab ? 1.2 : 0.9);
  if (f.isPlayer && og.backstab && best.person) a.env.notify('gain', og.crit ? 'A critical blow from behind!' : 'A blow from behind!', f.personId);
  const blow: Blow = {
    kind: mv?.own ? 'blunt' : atk.kind, dmg: dmg * f.charge * ride, ap: mv?.own ? 0 : atk.ap, bite: mv?.bite, crush: mv?.crush, reel: (mv?.reel ?? 0) + (f.power - 1), how: f.line === 'low' && f.attackKey === 'slash' ? 'low' : f.attackKey, weapon: f.gear.weapon.id, fromX: f.x, fromZ: f.z, melee: true,
    heightDiff: (f.charge > 1 ? 0.9 : f.mounted ? 0.7 : 0) - (best.mounted ? 0.7 : 0),
    accuracy: meleeAccuracy(f) + (riposte ? 0.12 : 0) + (best.openT > 0 ? 0.15 : 0) - (1 - breath) * 0.1, line: f.line,
    vital: og.crit || og.backstab, jab: f.jab,
  };
  f.riposteT = 0;
  const drag = mv && best.person ? before(a, f, best, mv) : null;
  const r = drag ?? applyBlow(a, f, best, blow);
  if (r.outcome === 'hit') { f.hitsLanded++; if (f.isPlayer) a.env.playerHit?.(f, best, false, r.killed); }
  // steel is used up by what it meets, never by being carried (sim/hero/wear.ts)
  if (f.isPlayer && !mv?.own && r.outcome !== 'dodged' && r.outcome !== 'missed') a.env.struck?.(r.outcome !== 'hit' ? 'guard' : best.gear.worn > 7 ? 'mail' : 'flesh');
  if (mv && best.person && !r.killed && r.outcome !== 'dodged' && r.outcome !== 'missed' && r.outcome !== 'parried') after(a, f, best, mv, r);
  if (mv?.cleave && fight && r.outcome !== 'parried' && !f.rebound) sweepOn(a, f, best, blow, mv.cleave, reach, arc + wide, facing);
  if (r.outcome === 'parried') {
    // thrown off balance by the parry
    if (f.st !== S.Dead) { f.react = 0; f.set(S.Stagger, 'stagger', 0.75); f.attack = null; f.impacted = false; f.combo = 0; f.chain = ''; f.follow = 0; }
  }
  return true;
}

/**
 * Where the man struck stands to the weapon. A knife finds the gap (a guard drawn wide, a man reeling, a turned back); a long shaft is no
 * use against a man inside its point. Only where the player is in it: among other men the weapon's own numbers say it all.
 */
function standing(f: Fighter, v: Fighter): number {
  if (!f.isPlayer && !v.isPlayer) return 1;
  const st = styleOf(f.gear.weapon);
  let k = 1;
  if (st.gap && (v.openT > 0 || v.st === S.Stagger || v.st === S.Hit || Math.abs(normAngle(yawTo(v.x, v.z, f.x, f.z) - v.yaw)) > 1.9)) k *= st.gap;
  if (st.near !== undefined && !f.move?.own && !f.move?.trip && gap(f, v) < st.near) k *= st.close ?? 1;
  return k;
}

/** A hook at a raised guard takes hold of its rim: no wound, but the guard is dragged down and he stands open. */
function before(a: Arena, f: Fighter, v: Fighter, mv: Move): BlowResult | null {
  if (!mv.hook || v.st !== S.Block) return null;
  a.toIdle(v);
  v.openT = Math.max(v.openT, 1);
  v.cooldown = Math.max(v.cooldown, 0.7);
  spend(v, 12);
  a.env.fx.add(v.gear.shield ? 'chips' : 'sparks', v.x, v.y + 1.2, v.z, 0.9);
  if (f.isPlayer) a.env.notify('gain', v.gear.shield ? 'You hook his shield and drag it down: strike!' : 'You drag his guard aside: strike!', f.personId);
  else if (v.isPlayer) a.env.notify('danger', v.gear.shield ? 'Your shield is hooked and dragged down!' : 'Your guard is dragged aside!', v.personId);
  return { outcome: 'stopped', location: null, damage: 0, killed: false, stagger: false };
}

/** What the move does besides the wound: a man thrown back, his legs taken, a rider dragged from the saddle. */
function after(a: Arena, f: Fighter, v: Fighter, mv: Move, r: BlowResult): void {
  if (v.st === S.Dead || v.gone || v.st === S.Down) return;
  if (mv.unhorse && v.mounted && a.rng.next() < mv.unhorse) {
    if (f.isPlayer) a.env.notify('gain', 'You hook the rider and drag him from the saddle!', f.personId);
    a.throwRider(v);
    return;
  }
  if (v.mounted) return;
  if (mv.knock && r.outcome === 'hit' && r.damage > 0) {
    interrupt(v);
    a.knockDown(v, 2.1);
    if (f.isPlayer) a.env.notify('gain', 'You bear him to the ground!', f.personId);
    return;
  }
  if (mv.shove) {
    // a shield or a boot drives him back whether he guards or not; his guard flies open
    push(v, f.x, f.z, mv.shove * clamp(1 + 0.05 * (f.str - v.str) - v.gear.worn * 0.008, 0.5, 1.5));
    v.openT = Math.max(v.openT, 0.7);
    v.cooldown = Math.max(v.cooldown, 0.4);
    // a boot from a run, or at the end of a chain, takes him off his feet
    if (mv.shove >= 1.5 && !v.gear.shield) { interrupt(v); a.knockDown(v, 1.7); return; }
    if (v.st !== S.Stagger) { interrupt(v); v.react = 2; v.set(S.Stagger, 'stagger', 0.5); }
    a.env.fx.add('dust', v.x, v.y + 0.1, v.z, 0.6);
    return;
  }
  if (mv.trip && r.outcome === 'hit' && a.rng.next() < mv.trip) {
    interrupt(v);
    v.set(S.Stagger, 'kneel', 1.15);
    v.openT = Math.max(v.openT, 1.1);
    a.env.fx.add('dust', v.x, v.y + 0.1, v.z, 0.8);
    if (f.isPlayer) a.env.notify('gain', 'You take his legs from under him!', f.personId);
    else if (v.isPlayer) a.env.notify('danger', 'Your legs are swept away!', v.personId);
  }
}

/** Carried back `metres` from (x, z), the speed dying away. */
export function push(v: Fighter, x: number, z: number, metres: number): void {
  if (v.mounted || v.yFixed || metres <= 0) return;
  const dx = v.x - x, dz = v.z - z, l = Math.hypot(dx, dz) || 1;
  v.pushX = (dx / l) * metres * PUSH_FADE;
  v.pushZ = (dz / l) * metres * PUSH_FADE;
}

/** A wide blow goes on through the men beside the first, each taking less of it. */
function sweepOn(a: Arena, f: Fighter, first: Fighter, b: Blow, most: number, reach: number, arc: number, facing: number): void {
  const fight = a.fights.get(f.fight);
  if (!fight) return;
  let left = most;
  for (let si = 0; si < fight.sides.length && left > 0; si++) {
    if (si === f.side) continue;
    for (const e of fight.sides[si].members) {
      if (left <= 0) break;
      if (e === first || e.gone || e.st === S.Dead || e.st === S.Down || e.st === S.Yield || e.onWall !== f.onWall || gap(f, e) > reach) continue;
      const dd = Math.max(0.3, Math.hypot(e.x - f.x, e.z - f.z));
      if (Math.abs(normAngle(yawTo(f.x, f.z, e.x, e.z) - facing)) > arc + Math.atan2(e.radius, dd) + 0.12) continue;
      left--;
      const r = applyBlow(a, f, e, { ...b, dmg: b.dmg * CLEAVE });
      if (r.outcome === 'hit') { f.hitsLanded++; if (f.isPlayer) a.env.playerHit?.(f, e, false, r.killed); }
      if (f.st !== S.Windup) return; // his blade was stopped
      if (f.move && e.person && !r.killed && r.outcome === 'hit') after(a, f, e, f.move, r);
    }
  }
}

/** Damage of a blow before location and armour: weapon × quality × strength × skill × breath. */
export function baseDamage(f: Fighter, dmg: number, beast: boolean, roll: number): number {
  if (beast) return dmg * f.beastDmg * (0.85 + 0.3 * (f.beastHp / Math.max(1, f.beastMax)));
  const q = DAMAGE_QUALITY[f.gear.weaponQ] ?? 1;
  const str = clamp(1 + 0.045 * (f.str - 10), 0.6, 1.5);
  const skill = 1 + 0.012 * f.melee;
  const breath = 0.7 + 0.3 * f.breath;
  const perk = perkDamage(f);
  return dmg * q * str * skill * breath * perk * (0.92 + 0.16 * roll);
}

function perkDamage(f: Fighter): number {
  const p = f.person;
  if (!p) return 1;
  let m = 1;
  if (p.perks.includes('melee.brutal_strike') && f.heavy) m += 0.12;
  if (p.perks.includes('melee.champion')) m += 0.15;
  return m;
}

export function meleeAccuracy(f: Fighter): number {
  let acc = 0.66 + 0.022 * f.melee + 0.012 * (f.per - 10);
  if (f.person) acc -= f.gear.worn > 0 ? 0 : 0;
  return acc;
}

/** Applies one blow to one body. All the rolls come from the combat stream, in a fixed order. */
/** Morale shaken from the men round the first man struck by a charge (at the struck man; less with distance, none past 7 m). */
export const CHARGE_SHOCK_FOOT = 4;
export const CHARGE_SHOCK_HORSE = 10;
export const CHARGE_SHOCK_LANCE = 15;

export function applyBlow(a: Arena, att: Fighter | null, v: Fighter, b0: Blow): BlowResult {
  const r = strikeBody(a, att, v, b0);
  if (att?.isPlayer) v.struck = true;
  // what it cost him, over his head: the player's own blows and those he takes
  if (r.damage >= 1 && (att?.isPlayer || v.isPlayer)) a.number(v, Math.round(r.damage), v.isPlayer ? 'hurt' : r.part && PARTS[r.part].dmg > 1.2 ? 'crit' : 'blow');
  return r;
}

function strikeBody(a: Arena, att: Fighter | null, v: Fighter, b0: Blow): BlowResult {
  const env = a.env;
  // a man taking a prisoner strikes with the flat and the haft: less force, and nothing that kills
  const subdue = !!att && att.subduing && v.person !== null;
  const b1: Blow = subdue ? { ...b0, dmg: b0.dmg * SUBDUE_FORCE, kind: b0.kind === 'cut' || b0.kind === 'pierce' || b0.kind === 'arrow' ? 'blunt' : b0.kind } : b0;
  // the player's own steel: a keen edge bites deeper, a blunt one glances (sim/edge.ts); nobody else's edge is tracked
  const edged = !!att && att.isPlayer && att.person !== null && b1.melee && (b1.kind === 'cut' || b1.kind === 'pierce');
  const state = a.env.ctx.state;
  const b: Blow = edged ? { ...b1, dmg: b1.dmg * edgeFactor(edgeOf(state, att!.person!.id)) } : b1;
  const rng = a.rng;
  const fx = env.fx;
  const fight = a.fights.get(v.fight);
  const none: BlowResult = { outcome: 'missed', location: null, damage: 0, killed: false, stagger: false };
  if (v.st === S.Dead || v.gone) return none;
  if (fight) fight.quiet = 0;
  const hx = v.x - Math.sin(angleBetween(v, b.fromX, b.fromZ)) * 0.15, hz = v.z - Math.cos(angleBetween(v, b.fromX, b.fromZ)) * 0.15;
  v.lastBlow = 0;
  const asleep = v.st === S.Down;
  // ---- the horse takes it ----
  // (a blow at the legs of a rider finds the horse; one struck from the air does not)
  const atHorse = att?.isPlayer && att.line === 'low' ? 1 : att?.move?.knock ? 0 : 0.28;
  if (v.mounted && v.mountHp > 0 && b.melee && !asleep && rng.next() < atHorse) {
    a.horseStruck(v, b.dmg * 0.9, b.fromX, b.fromZ);
    return { ...none, outcome: 'stopped' };
  }
  // ---- dodge ----
  let caught = 1;
  if (v.dodgeI > 0 && !asleep && reachesAfter(att, v, b)) {
    // a long point follows a man who jumps too soon, or straight back from it: it only grazes him, but it finds him
    caught = 0.5;
    if (v.isPlayer) env.notify('warn', 'The long point follows you! Guard against a spear, or slip it sideways at the last moment.', v.personId);
  } else if (v.dodgeI > 0 && !asleep) {
    // slipped at the moment of it: the man who struck is past his balance, and there is a breath to answer in
    if (v.isPlayer && b.melee) {
      if (v.riposteT <= 0) env.notify('info', 'You slip the blow. Strike now!', v.personId);
      v.riposteT = Math.max(v.riposteT, 0.8);
      // his weight is behind a blow that met nothing: he needs a moment before the next
      if (att) { att.openT = Math.max(att.openT, 0.6); att.cooldown = Math.max(att.cooldown, 0.7); }
    }
    return { ...none, outcome: 'dodged' };
  }
  // the hero's footwork, and everyone's level (heroic.ts): a blow slipped, or less of it let through
  const inc = asleep ? { dodged: false, mult: v.person?.might ? 1 : 1 } : incoming(a, v);
  if (inc.dodged) {
    if (v.isPlayer) env.notify('info', 'You slip the blow.', v.personId);
    return { ...none, outcome: 'dodged' };
  }
  // whatever it meets now, flesh, mail or another blade, takes a little off the edge
  if (edged) wearEdge(state, att!.person!.id, EDGE_WEAR_BLOW);
  // ---- the answer: parry or block ----
  let remaining = b.dmg * caught;
  if (v.st === S.Block && !asleep) {
    const side = v.gear.shield !== null && v.gear.weapon.hands === 1;
    const arc = b.melee ? (side ? 1.35 : 0.85) : (side ? 1.1 : 0);
    const bearing = yawTo(v.x, v.z, b.fromX, b.fromZ);
    const off = Math.abs(angleDiff(v.yaw, bearing));
    // an arrow that meets the boards stays in them
    if (!b.melee && off <= arc && v.guardT >= RAISE) {
      fx.add('chips', hx, v.y + 1.2, hz, 0.7);
      spend(v, b.dmg * 0.12);
      v.staminaIdle = 0;
      if (v.isPlayer) env.notify('info', 'The arrow thuds into your shield.', v.personId);
      return { outcome: 'blocked', location: null, damage: 0, killed: false, stagger: false };
    }
    if (off <= arc && v.openT <= 0) {
      const base = side ? v.gear.shield!.block : v.gear.weapon.guard;
      const skill = 0.74 + 0.26 * Math.min(1, v.melee / 12);
      // the guard must be on the blow's line: a high guard is no use against a cut at the legs
      const cover = b.melee && b.line ? guardCover(v.guardLine, b.line, side) : 1;
      // a long shaft shows its point early and comes straight: a guard on its line all but stops it
      const shaft = longArm(att, b) && cover >= 0.8;
      const strength = clamp(Math.max(shaft ? (side ? 0.97 : 0.8) : 0, base * skill * (v.person?.might?.block ?? 1)), 0, shaft && side ? 0.97 : 0.95) * (b.how === 'overhead' ? 0.82 : 1) * cover
        * (v.guardT < RAISE ? 0.5 : 1) * (b.jab && side ? (v.guardLine === b.line ? JAB_COVER : JAB_COVER_OFF) : 1);
      if (b.melee && cover < 0.6 && v.isPlayer) env.notify('warn', b.line === 'low' ? 'The cut comes under your guard!' : b.line === 'high' ? 'The blow comes over your guard!' : 'The blow slips past your guard!', v.personId);
      if (v.guardT < PARRY && b.melee && (cover >= 0.99 || (side && v.isPlayer))) { // (a shield thrown up in time turns whatever is coming)
        // met at the moment of the blow: turned aside
        fx.add('sparks', hx, v.y + 1.2, hz, 0.8);
        spend(v, 2);
        if (v.isPlayer) env.notify('info', 'You turn the blow aside! Riposte now (J)!', v.personId);
        v.morale += 3;
        // the parry opens the way for the answer: a quick, sure blow
        v.riposteT = 0.9;
        if (att) { att.morale -= 2; att.openT = 0.5; push(att, v.x, v.z, 0.35); }
        return { outcome: 'parried', location: null, damage: 0, killed: false, stagger: true };
      }
      const cost = b.dmg * 0.34 * (b.crush ?? 1) * (shaft ? 0.6 : 1);
      // the weight of it is felt through the guard
      if (b.melee) push(v, b.fromX, b.fromZ, clamp(b.dmg * 0.006 * (b.crush ?? 1), 0, 0.45));
      const broke = v.stamina < cost;
      spend(v, cost);
      v.staminaIdle = 0;
      remaining = b.dmg * (1 - strength);
      fx.add(side ? 'chips' : 'sparks', hx, v.y + 1.2, hz, 0.7);
      // a shield takes the blow into its boards, and throws the blade back
      const split = side && b.melee && hackShield(a, v, { ...b, dmg: b.dmg * clamp(inc.mult, 0.35, 2) }, att);
      if (split) remaining = Math.max(remaining, b.dmg * 0.35);
      else if (side && b.melee && !b.jab && cover >= 0.8) recoil(a, att);
      if (broke) {
        // the guard is beaten down
        remaining = b.dmg * 0.65;
        v.react = 2;
        v.set(S.Stagger, 'stagger', 0.9);
      } else if (remaining < 2) {
        return { outcome: 'blocked', location: null, damage: 0, killed: false, stagger: false };
      }
    }
  }
  remaining *= asleep ? 1 : inc.mult;
  // ---- does it land? ----
  if (b.melee && !asleep) {
    let acc = b.accuracy - 0.012 * (v.agi - 10) - (v.st === S.Block ? 0.05 : 0);
    if (v.isAnimal) acc -= 0.15;
    if (v.person) acc -= 0.0;
    if (rng.next() > clamp(acc, 0.2, 0.97)) return { ...none, outcome: 'missed' };
  }
  // ---- where, and what the armour does ----
  const loc = b.location ?? rollLocation(rng, {
    how: b.how, heightDiff: b.heightDiff, prone: asleep, shielded: !!v.gear.shield && v.st === S.Block,
  });
  let damage = 0;
  let hpLost = 0;
  let killed = false;
  let down = false;
  let deflected = false;
  let mortal = false;
  const y = v.y + v.height * LOC_Y[loc];
  const part: HitPart = b.part ?? rollPart(rng, loc, b.how, !!b.vital);
  if (v.person) {
    const ab = absorb(rng, v.gear.armour, loc, b.kind, remaining, b.ap);
    deflected = ab.absorbed > 0 && ab.through <= 0.5;
    const shaped = shapeWound(rng, loc, b.kind, ab.through, v.maxHp, part, ab.through / Math.max(0.01, remaining));
    if (subdue) {
      if (a.boutOf(v)) {
        shaped.damage = Math.min(shaped.damage, v.maxHp * BOUT_MOST);
        shaped.stun = 0; shaped.rate = 0; shaped.bleeding = false; shaped.fracture = false;
        shaped.severity = Math.min(shaped.severity, 0.3);
      }
      spareLife(shaped, v);
    }
    // the hero is hard to kill outright: no sudden death from a wound that is not grave, slower bleeding as health grows
    const hm = v.person.might;
    if (hm) { if (shaped.severity < 0.6) shaped.mortal = false; shaped.rate /= Math.max(1, hm.hp); shaped.stun *= 0.5; }
    const out = env.book.inflict(v.person, shaped, b.weapon, b.melee ? 'violence' : 'violence');
    v.mobT = 0; // a wound changes how he moves at once
    damage = shaped.damage;
    hpLost = out.hpLost;
    killed = out.dead;
    down = out.down;
    mortal = out.mortal;
    if (shaped.stun > 0 && !killed) down = true;
  } else {
    const mult = loc === 'head' ? 1.3 : loc === 'torso' ? 1 : 0.7;
    // a beast's heart and skull are as mortal as a man's
    damage = POINTS * remaining * mult * (part === 'heart' || part === 'skull' || part === 'eye' || part === 'neck' ? PARTS[part].dmg : 1);
    v.beastHp -= damage;
    hpLost = damage / Math.max(1, v.beastMax);
    killed = v.beastHp <= 0;
    down = killed;
  }
  if (att && damage > 0) afterHit(a, att, v, damage);
  // ---- effects ----
  if (damage >= 1) fx.add(b.kind === 'blunt' ? 'impact' : 'blood', hx, y, hz, clamp(damage / 14, 0.4, 2.4));
  if (v.isPlayer && damage >= 1) env.notify('danger', hurtLine(loc, b.kind, killed, v.person ? part : undefined), v.personId);
  // the striker sees a blow that found something vital
  if (att?.isPlayer && damage >= 3 && !a.boutOf(v)) { const words = vitalWords(part, !b.melee, b.kind === 'blunt'); if (words) env.notify('gain', words, att.personId); }
  if (deflected) fx.add('sparks', hx, y, hz, 0.6);
  v.hitsTaken++;
  v.morale -= 2 + 62 * hpLost;
  if (att) att.morale += 2;
  // the first blow of a charge carries its weight into the men round the one struck (a lance's is dealt in lanceStrike)
  if (att && att.dMode === D.Charge && !att.shockDealt && b.melee) { att.shockDealt = true; a.chargeShock(att, v, att.mounted ? CHARGE_SHOCK_HORSE : CHARGE_SHOCK_FOOT); }
  if (killed) {
    a.markDead(v, att);
    return { outcome: 'hit', location: loc, damage, killed: true, stagger: true, part };
  }
  if (damage < 0.8 * POINTS && !down) return { outcome: 'stopped', location: loc, damage, killed: false, stagger: false, part };
  // ---- the body answers: by where it was struck (parts.ts) ----
  const effect = v.person ? PARTS[part].effect : undefined;
  if (effect === 'kneel' && damage >= 4 * POINTS && !down && !mortal) {
    // the knee gives way: down on one knee for a moment, wide open
    interrupt(v);
    v.set(S.Stagger, 'kneel', 1.25);
    if (v.isPlayer) env.notify('danger', 'Your knee buckles!', v.personId);
    return { outcome: 'hit', location: loc, damage, killed: false, stagger: true, part };
  } else if (effect === 'wind' && damage >= 2 * POINTS) {
    spend(v, v.staminaMax * (PARTS[part] === PARTS.lung ? 0.4 : 0.22)); // the wind knocked out of him
  } else if (effect === 'disarm' && damage >= 3 * POINTS) {
    v.cooldown += 0.9;
    if (v.st === S.Block) v.openT = Math.max(v.openT, 0.6);
    if (v.isPlayer) env.notify('warn', part === 'hand' ? 'Your hand is struck: you nearly lose your grip!' : 'Your shoulder is struck: your arm is weak!', v.personId);
  } else if (effect === 'doubled' && damage >= 4 * POINTS && !down && !mortal) {
    interrupt(v);
    v.set(S.Stagger, 'stagger', 1.2);
    return { outcome: 'hit', location: loc, damage, killed: false, stagger: true, part };
  } else if (effect === 'blind' && damage >= 2 * POINTS) {
    v.morale -= 25;
    if (v.isPlayer) env.notify('danger', 'You are struck in the eye!', v.personId);
  }
  const armourSteady = v.gear.worn > 0 ? 1 + v.gear.worn * 0.02 : 1;
  // the body goes with the blow: the head thrown back, the chest turned, a step or two given
  v.react = loc === 'head' ? 2 : loc === 'torso' ? 1 : 3;
  if (b.melee) push(v, b.fromX, b.fromZ, clamp(damage * 0.012 + (b.reel ?? 0) * 0.35, 0.08, 0.75));
  const reels = b.reel && b.reel > 0 && damage >= 1 * POINTS ? rng.next() < b.reel : false;
  if ((down || mortal) && a.lethal(v)) {
    // a fight to the death: beaten down is killed (arena.beatenDown); only dazed, he reels
    const why = mortal ? 'wounds' : env.book.downBy(v.personId) ?? 'stun';
    a.beatenDown(v, why, att);
    if (why === 'leg') { fx.add('dust', v.x, v.y + 0.1, v.z, 0.7); return { outcome: 'hit', location: loc, damage, killed: false, stagger: true, part }; }
    if (v.person?.death) {
      fx.add('dust', v.x, v.y + 0.1, v.z, 0.7);
      return { outcome: 'hit', location: loc, damage, killed: true, stagger: true, part };
    }
    return { outcome: 'hit', location: loc, damage, killed: false, stagger: true, part };
  } else if (down || mortal) {
    a.fall(v);
    fx.add('dust', v.x, v.y + 0.1, v.z, 0.7);
  } else if (hpLost * armourSteady >= 0.22 || reels) {
    interrupt(v);
    v.react = 0;
    v.set(S.Stagger, 'stagger', reels ? 0.8 : 0.9);
    if (reels && att?.isPlayer && v.person) env.notify('gain', 'He reels from it!', att.personId);
    v.yaw = v.yaw; // knocked back along the blow, see integrate()
  } else if (hpLost * armourSteady >= 0.06 || damage >= 5 * POINTS) {
    interrupt(v);
    v.set(S.Hit, 'hit', 0.42);
  }
  return { outcome: 'hit', location: loc, damage, killed: false, stagger: false, part };
}

function interrupt(v: Fighter): void {
  v.attack = null;
  v.impacted = false;
  v.nocked = false;
}

function angleBetween(v: Fighter, x: number, z: number): number { return yawTo(v.x, v.z, x, z); }

// ---------------------------------------------------------------------------------------------
// Arrows
// ---------------------------------------------------------------------------------------------

/** The arrow leaves the string (called at the release frame of `shoot_bow`). */
export function releaseShot(a: Arena, f: Fighter): void {
  const r = f.gear.ranged;
  if (!r) return;
  const env = a.env;
  const rng = a.rng;
  // aim: the camera's ray for the player, the lead on the target for archers
  let dx: number, dy: number, dz: number;
  const ox = f.x + Math.sin(f.yaw) * 0.35, oz = f.z + Math.cos(f.yaw) * 0.35, oy = f.y + f.height * 0.82;
  if (f.aimSet) { dx = f.aimDx; dy = f.aimDy; dz = f.aimDz; }
  else {
    const t = f.target;
    if (!t) { dx = Math.sin(f.yaw); dz = Math.cos(f.yaw); dy = 0.05; }
    else {
      const sp = r.speed;
      let tx = t.x, tz = t.z;
      for (let i = 0; i < 2; i++) {
        const d = Math.hypot(tx - ox, tz - oz);
        const tt = d / (sp * 0.92);
        tx = t.x + t.vx * tt; tz = t.z + t.vz * tt;
      }
      const d = Math.max(1, Math.hypot(tx - ox, tz - oz));
      const ty = t.y + t.height * (t.st === S.Down ? 0.2 : 0.62);
      const pitch = ballisticPitch(d, ty - oy, sp);
      const yaw = Math.atan2(tx - ox, tz - oz);
      dx = Math.sin(yaw) * Math.cos(pitch); dz = Math.cos(yaw) * Math.cos(pitch); dy = Math.sin(pitch);
    }
  }
  // scatter: skill, perception, breath, motion, wounds, a drawn arm that has begun to shake
  const straw = f.isPlayer && f.atStraw;
  const sigma = (scatterOf(f, r.id === 'crossbow' ? 0.6 : 1) * (straw ? STRAW_STEADY : 1) + f.wobble * (straw ? 0.5 : 1)) * scatterMult(f);
  const wind = env.wind();
  const yaw = Math.atan2(dx, dz) + rng.gauss(0, sigma) + (wind.x * Math.cos(Math.atan2(dx, dz)) - wind.z * Math.sin(Math.atan2(dx, dz))) * 0.0016;
  const pitch = Math.asin(clamp(dy, -1, 1)) + rng.gauss(0, sigma * 0.8);
  const cp = Math.cos(pitch);
  const strRatio = clamp(f.str / r.strReq, 0.6, 1.25);
  const speed = r.speed * (0.82 + 0.18 * Math.min(1, strRatio));
  const skill = 1 + 0.01 * f.archery;
  const dmg = r.dmg * (DAMAGE_QUALITY[f.gear.rangedQ] ?? 1) * clamp(0.75 + 0.25 * strRatio, 0.7, 1.15) * skill * archerPerk(f);
  const pierce = f.pierceNext;
  f.pierceNext = false;
  const fire = r.type === 'bow' && (f.isPlayer ? env.burning?.() === true : f.flame > 0);
  if (fire && !f.isPlayer) f.flame = f.flame > 1 ? f.flame - 1 : -1;
  env.proj.launch({
    kind: r.type === 'crossbow' ? 'bolt' : 'arrow', x: ox, y: oy, z: oz,
    vx: Math.sin(yaw) * cp * speed, vy: Math.sin(pitch) * speed, vz: Math.cos(yaw) * cp * speed,
    shooter: f.key, side: f.side, fight: f.fight, dmg: pierce ? dmg * 3 : dmg, ap: r.ap + (pierce ? 0.6 : 0), weapon: r.id, range: r.range, fire, straw,
  });
  // the hero's sheaf (heroic.ts): more arrows fanned about the first, each a little weaker; one arrow from the quiver
  const extra = extraArrows(f);
  for (let k = 1; k <= extra; k++) {
    const side = k % 2 === 1 ? 1 : -1;
    const ey = yaw + side * Math.ceil(k / 2) * 0.045 + rng.gauss(0, sigma * 0.5);
    env.proj.launch({
      kind: r.type === 'crossbow' ? 'bolt' : 'arrow', x: ox, y: oy, z: oz,
      vx: Math.sin(ey) * cp * speed, vy: Math.sin(pitch) * speed, vz: Math.cos(ey) * cp * speed,
      shooter: f.key, side: f.side, fight: f.fight, dmg: dmg * 0.6, ap: r.ap, weapon: r.id, range: r.range, fire,
    });
  }
  f.stamina = Math.max(0, f.stamina - (r.type === 'bow' ? 5 + r.drawWeight / 40 : 2));
  f.shotsLeft = Math.max(0, f.shotsLeft - 1);
  f.gear.ammo = Math.max(0, f.gear.ammo - 1);
  const p = f.person;
  if (p && f.gear.ammoKey) {
    const left = (p.inventory[f.gear.ammoKey] ?? 0) - 1;
    if (left > 0) p.inventory[f.gear.ammoKey] = left; else { delete p.inventory[f.gear.ammoKey]; f.gear.ammoKey = null; }
    a.env.ctx.state.touch(p);
  }
  f.heldDraw = 0;
  f.wobble = 0;
  const fight = a.fights.get(f.fight);
  if (fight) fight.quiet = 0;
}

function archerPerk(f: Fighter): number {
  const p = f.person;
  if (!p) return 1;
  let m = 1;
  if (p.perks.includes('archery.heavy_draw')) m += 0.1;
  if (p.perks.includes('archery.armour_piercer')) m += 0.15;
  if (p.perks.includes('archery.master_bowman')) m += 0.1;
  return m;
}

/** What is left of the scatter when a man stands at the mark with nobody at him, and shoots at straw. */
const STRAW_STEADY = 0.22;

/** Aim scatter (rad, one standard deviation). */
export function scatterOf(f: Fighter, kindFactor = 1): number {
  const skill = 0.075 - 0.0033 * Math.min(f.archery, 20);
  let s = skill * (1 - 0.018 * (f.per - 10));
  s += (1 - f.breath) * 0.02;
  s += Math.min(0.03, f.speed * 0.006);
  if (f.person) s += f.str < 8 ? 0.01 : 0;
  return Math.max(0.006, s) * kindFactor;
}

/** What an arrow does when its flight finds a body. Returns true: the arrow stops here. */
export function arrowStrike(a: Arena, s: Shot, shooter: Fighter | null, v: Fighter, hitY: number): boolean {
  // under the saddle it is the horse that is hit
  if (v.mounted && v.mountHp > 0 && hitY - v.y < SADDLE) {
    const flown = Math.hypot(s.x - s.x0, s.z - s.z0);
    const fall = clamp(1 - 0.45 * (flown / s.range) * (flown / s.range), 0.4, 1);
    a.horseStruck(v, s.dmg * 0.7 * fall, s.x - s.vx * 0.2, s.z - s.vz * 0.2);
    if (shooter) shooter.hitsLanded++;
    return true;
  }
  const rel = (hitY - (v.mounted ? v.y + SADDLE : v.y)) / Math.max(0.5, v.height);
  const lat = (s.x - v.x) * Math.cos(v.yaw) - (s.z - v.z) * Math.sin(v.yaw);
  let loc: HitLocation;
  if (v.st === S.Down) loc = rel > 0.35 ? 'torso' : 'leg_l';
  else if (rel > 0.86) loc = 'head';
  else if (rel > 0.5) {
    // lateral offset from the body's axis picks an arm
    loc = Math.abs(lat) > 0.2 ? (lat > 0 ? 'arm_l' : 'arm_r') : 'torso';
  } else loc = lat > 0 ? 'leg_l' : 'leg_r';
  const flown = Math.hypot(s.x - s.x0, s.z - s.z0);
  const fall = clamp(1 - 0.45 * (flown / s.range) * (flown / s.range), 0.4, 1);
  const og = shooter ? outgoing(a, shooter, v, true) : null;
  if (og?.crit) a.env.fx.add('sparks', v.x, hitY, v.z, 0.8);
  const part = v.st === S.Down ? undefined : partOfArrow(a.rng, loc, rel, lat, !!og?.crit);
  const blow: Blow = {
    kind: 'arrow', dmg: s.dmg * fall * (0.92 + 0.16 * a.rng.next()) * (og?.mult ?? 1), ap: s.ap, how: 'arrow', location: loc, weapon: s.weapon,
    fromX: s.x - s.vx * 0.2, fromZ: s.z - s.vz * 0.2, melee: false, heightDiff: 0, accuracy: 1, part, vital: !!og?.crit,
  };
  const r = applyBlow(a, shooter, v, blow);
  if (r.outcome === 'dodged' || r.outcome === 'missed') return false;
  // (a burning head sets his clothes alight; one stopped by a shield burns there and goes out)
  if (s.fire && (r.outcome === 'hit' || r.outcome === 'stopped') && !r.killed && !a.boutOf(v)) { if (v.burn <= 0 && v.isPlayer) a.env.notify('danger', 'You are on fire! Roll to put it out.', v.personId); v.burn = 4; }
  if (r.outcome === 'hit' && shooter) { shooter.hitsLanded++; if (shooter.isPlayer) a.env.playerHit?.(shooter, v, true, r.killed); }
  return true;
}

void ATTACK_KEYS;

const KIND_WORDS: Record<WoundKind, string> = { cut: 'cuts', pierce: 'stabs', blunt: 'batters', arrow: 'pierces', burn: 'burns', bite: 'bites' };
const LOC_WORDS: Record<HitLocation, string> = { head: 'head', torso: 'chest', arm_l: 'left arm', arm_r: 'right arm', leg_l: 'left leg', leg_r: 'right leg' };

/** The feed line for a blow that lands on the player: where (the part, when known: "your knee"), and how. */
function hurtLine(loc: HitLocation, kind: WoundKind, killed: boolean, part?: HitPart): string {
  if (killed) return 'A killing blow!';
  const side = loc.endsWith('_l') ? 'left ' : loc.endsWith('_r') ? 'right ' : '';
  const where = part ? `${PARTS[part].vital || loc === 'head' || loc === 'torso' ? '' : side}${PARTS[part].name}` : LOC_WORDS[loc];
  if (kind === 'bite') return `Teeth tear at your ${where}!`;
  return kind === 'arrow' ? `An arrow strikes your ${where}!` : `A blow ${KIND_WORDS[kind]} your ${where}!`;
}

/** Breath lost to a blow. The player's real stamina lives in the controller: the port hands the debt over. */
function spend(v: Fighter, amount: number): void {
  v.stamina = Math.max(0, v.stamina - amount);
  if (v.external) v.staminaDebt += amount;
}
