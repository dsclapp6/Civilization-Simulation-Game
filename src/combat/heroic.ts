// Hero pass (docs/HERO.md §Combat): what level, gear and skills do to a blow. Everyone has a level (the hero from
// experience, the rest from where they live), and it scales health, the harm they deal and the harm they take; the hero's
// gear and skills add critical blows, blows from behind and from hiding, slipping blows, holy fire against outlaws,
// lifesteal and dread. Kept out of strike.ts so the arithmetic is in one place.
import { clamp, yawTo } from '../core/math';
import { dmgMult, wardMult } from '../sim/hero/might';
import type { Arena } from './arena';
import { S, normAngle, type Fighter } from './fighter';

export interface Outgoing { mult: number; crit: boolean; backstab: boolean }
const NONE: Outgoing = { mult: 1, crit: false, backstab: false };

/** Is `att` behind `v` (outside the front half-circle of his face)? */
function behind(att: Fighter, v: Fighter): boolean {
  const bearing = yawTo(v.x, v.z, att.x, att.z);
  return Math.abs(normAngle(bearing - v.yaw)) > 1.9;
}

/** The outlaws, rebels and the wicked that holy fire burns. */
function wicked(v: Fighter): boolean {
  const p = v.person;
  if (!p) return v.isAnimal ? false : false;
  return p.career === 'outlaw' || !!p.flags.outlaw || !!p.flags.camp;
}

/**
 * Multiplier of a blow or an arrow that `att` deals to `v`. Rolls the critical blow from the arena's stream (only for the
 * hero, so nobody else's fights change). The ability states (a marked man, a piercing shot, a death mark) are read and spent here.
 */
export function outgoing(a: Arena, att: Fighter | null, v: Fighter | null, ranged: boolean): Outgoing {
  const p = att?.person;
  if (!att || !p) return NONE;
  let mult = dmgMult(p);
  const m = p.might;
  if (!m) return mult === 1 ? NONE : { mult, crit: false, backstab: false };
  let crit = false, back = false;
  if (a.rng.next() < m.crit) { crit = true; mult *= 1 + m.critDmg; }
  if (v && v.person && !ranged && (att.hiddenT > 0 || behind(att, v) || v.fight === 0)) { back = true; mult *= m.backstab; }
  if (v && wicked(v)) mult *= m.holy;
  if (v && v.markT > 0) mult *= 1.5;
  if (!ranged && att.deathMark && v && v.person) {
    att.deathMark = false;
    const plate = v.gear.armour.some((x) => x.def.id === 'plate_harness' || x.def.id === 'coat_of_plates');
    mult *= plate ? 3 : 25;
  }
  // a blow from hiding gives the hider away
  if (!ranged && att.hiddenT > 0) att.hiddenT = 0;
  return { mult, crit, backstab: back };
}

/** Before the armour: does `v` slip the blow, and how much less does his level and armour rating let through? */
export function incoming(a: Arena, v: Fighter): { dodged: boolean; mult: number } {
  const p = v.person;
  if (!p) return { dodged: false, mult: 1 };
  const m = p.might;
  if (m && m.dodge > 0 && v.st !== S.Down && a.rng.next() < m.dodge) return { dodged: true, mult: 0 };
  return { dodged: false, mult: wardMult(p) };
}

/** After a blow landed: lifesteal, Soul Rend, dread. */
export function afterHit(a: Arena, att: Fighter | null, v: Fighter, damage: number): void {
  const p = att?.person;
  if (!att || !p || !p.might || damage <= 0) return;
  const m = p.might;
  const steal = m.lifesteal + (att.rendT > 0 ? 0.5 : 0);
  if (steal > 0) {
    const gain = (damage * steal) / Math.max(1, att.maxHp);
    p.health.hp = Math.round(clamp(p.health.hp + gain, 0, 1) * 1000) / 1000;
    a.env.ctx.state.touch(p);
  }
  if (m.dread > 0 && a.rng.next() < m.dread) {
    v.morale -= 25;
    if (v.st !== S.Dead && v.st !== S.Down) v.set(S.Stagger, 'stagger', 0.6);
  }
}

/** Every step: the ability states run down. */
export function tickHeroic(f: Fighter, dt: number): void {
  if (f.hiddenT > 0) f.hiddenT = Math.max(0, f.hiddenT - dt);
  if (f.markT > 0) f.markT = Math.max(0, f.markT - dt);
  if (f.rendT > 0) f.rendT = Math.max(0, f.rendT - dt);
}

/** Scatter × of the hero's shots (accuracy). */
export function scatterMult(f: Fighter): number { return f.person?.might?.scatter ?? 1; }
/** Extra arrows the hero looses with each shot. */
export function extraArrows(f: Fighter): number { return f.person?.might?.multishot ?? 0; }
