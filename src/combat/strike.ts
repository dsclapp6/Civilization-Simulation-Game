// Blows and shots: finding who a swing reaches, the defender's answer (dodge, parry, block), the roll for
// where it lands and what armour makes of it, and the reaction of the body that is hit.
import { angleDiff, clamp, yawTo } from '../core/math';
import type { HitLocation, WoundKind } from '../sim/wave3';
import { PARTS, partOfArrow, rollPart, vitalWords, type HitPart } from './parts';
import { COMBO_FINISHER, gap, type Arena } from './arena';
import { D, R, S, guardCover, normAngle, type Fighter, type Line } from './fighter';
import { ballisticPitch, type Shot } from './projectiles';
import { absorb, rollLocation, shapeWound, type LocationOpts, type Shaped } from './wounds';
import { ATTACK_KEYS, DAMAGE_QUALITY } from './weapons';
import { EDGE_WEAR_BLOW, edgeFactor, edgeOf, wearEdge } from '../sim/edge';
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
  const reach = w.reach + 0.2 + (f.mounted && !w.mounted ? MOUNT_REACH : 0);
  let best: Fighter | null = null;
  let bestScore = Infinity;
  for (let si = 0; fight && si < fight.sides.length; si++) {
    if (si === f.side) continue;
    for (const e of fight.sides[si].members) {
      if (e.gone || e.st === S.Dead || e.st === S.Yield || e.fled && e.st === S.Gone) continue;
      if (e.onWall !== f.onWall && e.role !== R.Climb) continue; // the wall-walk is out of reach of the ground (a ladder's top excepted)
      if (e.st === S.Down && (f.subduing || !(f.isPlayer || f.isAnimal || (f.person?.rep.cruelty ?? 0) > 20))) continue;
      const d = gap(f, e);
      if (d > reach) continue;
      const dd = Math.max(0.3, Math.hypot(e.x - f.x, e.z - f.z));
      const off = Math.abs(normAngle(yawTo(f.x, f.z, e.x, e.z) - facing));
      if (off > atk.arc + wide + Math.atan2(e.radius, dd) + 0.12) continue;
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
    const r = a.env.strikeFree(f, reach, facing, atk.arc + wide, baseDamage(f, atk.dmg, false, a.rng.next()) * (0.72 + 0.28 * breathNow) * ride * (f.person?.might?.dmg ?? 1));
    if (r === true) return true;
    best = r;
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
  // the third blow of the player's chain is the finisher: it lands harder
  const finisher = f.combo === 3 && f.isPlayer ? COMBO_FINISHER : 1;
  const dmg = baseDamage(f, atk.dmg, atk.kind === 'bite', a.rng.next()) * (0.72 + 0.28 * breath) * (riposte ? 1.15 : 1) * og.mult * finisher;
  if (og.crit || og.backstab) a.env.fx.add('sparks', best.x, best.y + 1.2, best.z, og.backstab ? 1.2 : 0.9);
  if (f.isPlayer && og.backstab && best.person) a.env.notify('gain', og.crit ? 'A critical blow from behind!' : 'A blow from behind!', f.personId);
  const blow: Blow = {
    kind: atk.kind, dmg: dmg * f.charge * ride, ap: atk.ap, how: f.line === 'low' && f.attackKey === 'slash' ? 'low' : f.attackKey, weapon: f.gear.weapon.id, fromX: f.x, fromZ: f.z, melee: true,
    heightDiff: (f.charge > 1 ? 0.9 : f.mounted ? 0.7 : 0) - (best.mounted ? 0.7 : 0),
    accuracy: meleeAccuracy(f) + (riposte ? 0.12 : 0) + (best.openT > 0 ? 0.15 : 0) - (1 - breath) * 0.1, line: f.line,
    vital: og.crit || og.backstab,
  };
  f.riposteT = 0;
  const r = applyBlow(a, f, best, blow);
  if (r.outcome === 'hit') { f.hitsLanded++; if (f.isPlayer) a.env.playerHit?.(f, best, false, r.killed); }
  if (r.outcome === 'parried') {
    // thrown off balance by the parry
    if (f.st !== S.Dead) { f.set(S.Stagger, 'stagger', 0.75); f.attack = null; f.impacted = false; }
  }
  return true;
}

/** Damage of a blow before location and armour: weapon × quality × strength × skill × breath. */
export function baseDamage(f: Fighter, dmg: number, beast: boolean, roll: number): number {
  if (beast) return dmg * (0.85 + 0.3 * (f.beastHp / Math.max(1, f.beastMax)));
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
  if (v.mounted && v.mountHp > 0 && b.melee && !asleep && rng.next() < 0.28) {
    a.horseStruck(v, b.dmg * 0.9, b.fromX, b.fromZ);
    return { ...none, outcome: 'stopped' };
  }
  // ---- dodge ----
  if (v.dodgeI > 0 && !asleep) return { ...none, outcome: 'dodged' };
  // the hero's footwork, and everyone's level (heroic.ts): a blow slipped, or less of it let through
  const inc = asleep ? { dodged: false, mult: v.person?.might ? 1 : 1 } : incoming(a, v);
  if (inc.dodged) {
    if (v.isPlayer) env.notify('info', 'You slip the blow.', v.personId);
    return { ...none, outcome: 'dodged' };
  }
  // whatever it meets now, flesh, mail or another blade, takes a little off the edge
  if (edged) wearEdge(state, att!.person!.id, EDGE_WEAR_BLOW);
  // ---- the answer: parry or block ----
  let remaining = b.dmg;
  if (v.st === S.Block && !asleep) {
    const side = v.gear.shield !== null && v.gear.weapon.hands === 1;
    const arc = b.melee ? (side ? 1.35 : 0.85) : (side ? 0.9 : 0);
    const bearing = yawTo(v.x, v.z, b.fromX, b.fromZ);
    const off = Math.abs(angleDiff(v.yaw, bearing));
    if (off <= arc && v.openT <= 0) {
      const base = side ? v.gear.shield!.block : v.gear.weapon.guard;
      const skill = 0.74 + 0.26 * Math.min(1, v.melee / 12);
      // the guard must be on the blow's line: a high guard is no use against a cut at the legs
      const cover = b.melee && b.line ? guardCover(v.guardLine, b.line, side) : 1;
      const strength = clamp(base * skill * (v.person?.might?.block ?? 1), 0, 0.95) * (b.how === 'overhead' ? 0.82 : 1) * cover;
      if (b.melee && cover < 0.6 && v.isPlayer) env.notify('warn', b.line === 'low' ? 'The cut comes under your guard!' : b.line === 'high' ? 'The blow comes over your guard!' : 'The blow slips past your guard!', v.personId);
      if (v.guardT < 0.24 && b.melee && cover >= 0.99) {
        // met at the moment of the blow: turned aside
        fx.add('sparks', hx, v.y + 1.2, hz, 0.8);
        spend(v, 2);
        if (v.isPlayer) env.notify('info', 'You turn the blow aside! Riposte now (J)!', v.personId);
        v.morale += 3;
        // the parry opens the way for the answer: a quick, sure blow
        v.riposteT = 0.9;
        if (att) { att.morale -= 2; att.openT = 0.5; }
        return { outcome: 'parried', location: null, damage: 0, killed: false, stagger: true };
      }
      const cost = b.dmg * 0.34;
      const broke = v.stamina < cost;
      spend(v, cost);
      v.staminaIdle = 0;
      remaining = b.dmg * (1 - strength);
      fx.add(side ? 'chips' : 'sparks', hx, v.y + 1.2, hz, 0.7);
      if (broke) {
        // the guard is beaten down
        remaining = b.dmg * 0.65;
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
    damage = remaining * mult * (part === 'heart' || part === 'skull' || part === 'eye' || part === 'neck' ? PARTS[part].dmg : 1);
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
  if (att?.isPlayer && damage >= 3 && !a.boutOf(v)) { const words = vitalWords(part, !b.melee); if (words) env.notify('gain', words, att.personId); }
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
  if (damage < 0.8 && !down) return { outcome: 'stopped', location: loc, damage, killed: false, stagger: false, part };
  // ---- the body answers: by where it was struck (parts.ts) ----
  const effect = v.person ? PARTS[part].effect : undefined;
  if (effect === 'kneel' && damage >= 4 && !down && !mortal) {
    // the knee gives way: down on one knee for a moment, wide open
    interrupt(v);
    v.set(S.Stagger, 'kneel', 1.25);
    if (v.isPlayer) env.notify('danger', 'Your knee buckles!', v.personId);
    return { outcome: 'hit', location: loc, damage, killed: false, stagger: true, part };
  } else if (effect === 'wind' && damage >= 2) {
    spend(v, v.staminaMax * (PARTS[part] === PARTS.lung ? 0.4 : 0.22)); // the wind knocked out of him
  } else if (effect === 'disarm' && damage >= 3) {
    v.cooldown += 0.9;
    if (v.st === S.Block) v.openT = Math.max(v.openT, 0.6);
    if (v.isPlayer) env.notify('warn', part === 'hand' ? 'Your hand is struck: you nearly lose your grip!' : 'Your shoulder is struck: your arm is weak!', v.personId);
  } else if (effect === 'doubled' && damage >= 4 && !down && !mortal) {
    interrupt(v);
    v.set(S.Stagger, 'stagger', 1.2);
    return { outcome: 'hit', location: loc, damage, killed: false, stagger: true, part };
  } else if (effect === 'blind' && damage >= 2) {
    v.morale -= 25;
    if (v.isPlayer) env.notify('danger', 'You are struck in the eye!', v.personId);
  }
  const armourSteady = v.gear.worn > 0 ? 1 + v.gear.worn * 0.02 : 1;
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
  } else if (hpLost * armourSteady >= 0.22) {
    interrupt(v);
    v.set(S.Stagger, 'stagger', 0.9);
    v.yaw = v.yaw; // knocked back along the blow, see integrate()
  } else if (hpLost * armourSteady >= 0.06 || damage >= 5) {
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
  const sigma = (scatterOf(f, r.id === 'crossbow' ? 0.6 : 1) + f.wobble) * scatterMult(f);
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
  env.proj.launch({
    kind: r.type === 'crossbow' ? 'bolt' : 'arrow', x: ox, y: oy, z: oz,
    vx: Math.sin(yaw) * cp * speed, vy: Math.sin(pitch) * speed, vz: Math.cos(yaw) * cp * speed,
    shooter: f.key, side: f.side, fight: f.fight, dmg: pierce ? dmg * 3 : dmg, ap: r.ap + (pierce ? 0.6 : 0), weapon: r.id, range: r.range,
  });
  // the hero's sheaf (heroic.ts): more arrows fanned about the first, each a little weaker; one arrow from the quiver
  const extra = extraArrows(f);
  for (let k = 1; k <= extra; k++) {
    const side = k % 2 === 1 ? 1 : -1;
    const ey = yaw + side * Math.ceil(k / 2) * 0.045 + rng.gauss(0, sigma * 0.5);
    env.proj.launch({
      kind: r.type === 'crossbow' ? 'bolt' : 'arrow', x: ox, y: oy, z: oz,
      vx: Math.sin(ey) * cp * speed, vy: Math.sin(pitch) * speed, vz: Math.cos(ey) * cp * speed,
      shooter: f.key, side: f.side, fight: f.fight, dmg: dmg * 0.6, ap: r.ap, weapon: r.id, range: r.range,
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
