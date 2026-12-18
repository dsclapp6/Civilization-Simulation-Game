// Hero pass (docs/HERO.md §Abilities): the class skills the hero presses in a fight (Q, and V for the peak's). The hero
// module (sim/hero) decides which ability is in a slot and keeps the cooldowns; this does what the ability does to the
// bodies in the fight.
import { clamp, yawTo } from '../core/math';
import type { Arena } from './arena';
import { S, normAngle, type Fighter } from './fighter';
import { ballisticPitch } from './projectiles';
import { applyBlow, baseDamage, meleeAccuracy, type Blow } from './strike';
import { DAMAGE_QUALITY } from './weapons';

/** Foes of `f` (the other sides of his fight) within `r` metres, nearest first; `arc` limits them to the front. */
export function foesNear(a: Arena, f: Fighter, r: number, arc = Math.PI): Fighter[] {
  const fight = a.fights.get(f.fight);
  if (!fight) return [];
  const out: Array<{ e: Fighter; d: number }> = [];
  for (let si = 0; si < fight.sides.length; si++) {
    if (si === f.side) continue;
    for (const e of fight.sides[si].members) {
      if (e.gone || e.st === S.Dead || e.st === S.Yield) continue;
      const d = Math.hypot(e.x - f.x, e.z - f.z);
      if (d > r) continue;
      if (arc < Math.PI && Math.abs(normAngle(yawTo(f.x, f.z, e.x, e.z) - f.yaw)) > arc) continue;
      out.push({ e, d });
    }
  }
  return out.sort((x, y) => x.d - y.d).map((x) => x.e);
}

function blowOf(f: Fighter, dmg: number, kind: Blow['kind'], how: Blow['how']): Blow {
  return { kind, dmg, ap: 0.1, how, weapon: f.gear.weapon.id, fromX: f.x, fromZ: f.z, melee: true, heightDiff: 0, accuracy: meleeAccuracy(f) + 0.2 };
}

/** The direction the hero aims: the camera's ray with a bow drawn, else where he faces. */
function aimDir(f: Fighter): { yaw: number; pitch: number } {
  if (f.aimSet) return { yaw: Math.atan2(f.aimDx, f.aimDz), pitch: Math.asin(clamp(f.aimDy, -1, 1)) };
  if (f.target) {
    const d = Math.max(1, Math.hypot(f.target.x - f.x, f.target.z - f.z));
    const sp = f.gear.ranged?.speed ?? 50;
    return { yaw: yawTo(f.x, f.z, f.target.x, f.target.z), pitch: ballisticPitch(d, f.target.y + 1 - (f.y + 1.4), sp) };
  }
  return { yaw: f.yaw, pitch: 0.05 };
}

function arrowDmg(f: Fighter): number {
  const r = f.gear.ranged;
  if (!r) return 0;
  return r.dmg * (DAMAGE_QUALITY[f.gear.rangedQ] ?? 1) * (1 + 0.01 * f.archery);
}

function loose(a: Arena, f: Fighter, x: number, y: number, z: number, yaw: number, pitch: number, speed: number, dmg: number): void {
  const r = f.gear.ranged;
  if (!r) return;
  const cp = Math.cos(pitch);
  a.env.proj.launch({
    kind: r.type === 'crossbow' ? 'bolt' : 'arrow', x, y, z,
    vx: Math.sin(yaw) * cp * speed, vy: Math.sin(pitch) * speed, vz: Math.cos(yaw) * cp * speed,
    shooter: f.key, side: f.side, fight: f.fight, dmg, ap: r.ap, weapon: r.id, range: r.range,
  });
}

/**
 * Does an ability. Returns the line for the HUD, or null with nothing done (no foe in reach, no bow): the hero module
 * then keeps the cooldown and the stamina.
 */
export function useAbility(a: Arena, f: Fighter, id: string): { ok: boolean; text: string } {
  const fx = a.env.fx;
  const p = f.person;
  switch (id) {
    case 'bash': {
      const e = foesNear(a, f, 2.6, 0.9)[0];
      if (!e) return { ok: false, text: 'Nobody in front of your shield.' };
      applyBlow(a, f, e, blowOf(f, baseDamage(f, 7, false, 0.5), 'blunt', 'thrust'));
      if (e.st !== S.Dead && e.st !== S.Down) e.set(S.Stagger, 'stagger', 1.4);
      e.morale -= 8;
      fx.add('impact', e.x, e.y + 1.2, e.z, 1.2);
      return { ok: true, text: 'Shield Bash! He reels.' };
    }
    case 'holy_light': {
      if (p) {
        p.health.hp = Math.round(clamp(p.health.hp + 0.33, 0, 1) * 1000) / 1000;
        for (const w of a.env.book.wounds(p.id)) { (w as { rate: number }).rate *= 0.25; }
        a.env.book.touch();
        a.env.ctx.state.touch(p);
      }
      for (const e of foesNear(a, f, 6)) { if (e.st !== S.Dead && e.st !== S.Down) e.set(S.Stagger, 'stagger', 1.1); e.morale -= 10; }
      for (let i = 0; i < 4; i++) fx.add('sparks', f.x + Math.sin(i * 1.6), f.y + 1.6, f.z + Math.cos(i * 1.6), 1.4);
      return { ok: true, text: 'Holy Light! Your wounds close; your foes are dazzled.' };
    }
    case 'soul_rend':
      f.rendT = 8;
      fx.add('smoke', f.x, f.y + 1.2, f.z, 0.8);
      return { ok: true, text: 'Soul Rend: your blows drink their life.' };
    case 'war_cry': {
      const foes = foesNear(a, f, 12);
      for (const e of foes) { e.morale -= 35; if (e.st !== S.Dead && e.st !== S.Down && Math.hypot(e.x - f.x, e.z - f.z) < 5) e.set(S.Stagger, 'stagger', 0.8); }
      fx.add('dust', f.x, f.y + 0.2, f.z, 1.6);
      return { ok: true, text: foes.length ? `War Cry! ${foes.length} foe${foes.length === 1 ? '' : 's'} lose heart.` : 'War Cry!' };
    }
    case 'volley': {
      const r = f.gear.ranged;
      if (!r) return { ok: false, text: 'You need a bow in hand.' };
      const { yaw, pitch } = aimDir(f);
      const n = 5 + (p?.might?.multishot ?? 0);
      const ox = f.x + Math.sin(f.yaw) * 0.35, oz = f.z + Math.cos(f.yaw) * 0.35, oy = f.y + f.height * 0.82;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * 0.07 + (a.rng.next() - 0.5) * 0.02;
        loose(a, f, ox, oy, oz, yaw + off, pitch + (a.rng.next() - 0.5) * 0.02, r.speed * 0.95, arrowDmg(f) * 0.8);
      }
      return { ok: true, text: `Volley: ${n} arrows at once.` };
    }
    case 'piercing':
      if (!f.gear.ranged) return { ok: false, text: 'You need a bow in hand.' };
      f.pierceNext = true;
      return { ok: true, text: 'Piercing Shot: the next arrow goes through anything.' };
    case 'arrow_storm': {
      const r = f.gear.ranged;
      if (!r) return { ok: false, text: 'You need a bow in hand.' };
      const t = f.target ?? foesNear(a, f, 60, 0.8)[0];
      const { yaw } = aimDir(f);
      const cx = t ? t.x : f.x + Math.sin(yaw) * 28, cz = t ? t.z : f.z + Math.cos(yaw) * 28;
      for (let i = 0; i < 12; i++) {
        const ang = a.rng.next() * Math.PI * 2, rad = Math.sqrt(a.rng.next()) * 4.5;
        const x = cx + Math.cos(ang) * rad, z = cz + Math.sin(ang) * rad;
        loose(a, f, x - 2, f.y + 26 + i * 0.6, z - 2, Math.atan2(2, 2), -1.35, 32, arrowDmg(f) * 0.9);
      }
      return { ok: true, text: 'Arrow Storm! Shafts fall like hail.' };
    }
    case 'hunters_mark': {
      const e = f.target && f.target.st !== S.Dead ? f.target : foesNear(a, f, 45, 0.8)[0];
      if (!e) return { ok: false, text: 'No quarry in sight.' };
      e.markT = 15;
      fx.add('sparks', e.x, e.y + 2, e.z, 0.6);
      return { ok: true, text: `Hunter's Mark on ${e.person?.first ?? 'the beast'}.` };
    }
    case 'stealth':
      f.hiddenT = 6;
      fx.add('smoke', f.x, f.y + 0.8, f.z, 0.5);
      return { ok: true, text: 'You melt into the shadows. Strike from hiding for a backstab.' };
    case 'death_mark':
      f.deathMark = true;
      return { ok: true, text: 'Death Mark: your next blow kills anyone not in plate.' };
    case 'smoke': {
      for (const e of foesNear(a, f, 6)) { if (e.st !== S.Dead && e.st !== S.Down) e.set(S.Stagger, 'stagger', 2.4); e.morale -= 10; }
      f.hiddenT = 4;
      for (let i = 0; i < 5; i++) fx.add('smoke', f.x + Math.sin(i * 1.3) * 1.5, f.y + 0.6, f.z + Math.cos(i * 1.3) * 1.5, 1.5);
      return { ok: true, text: 'Smoke! They stagger, blind; you are gone.' };
    }
    case 'flurry': {
      const e = foesNear(a, f, f.gear.weapon.reach + 0.9, 1.0)[0];
      if (!e) return { ok: false, text: 'Nobody within reach.' };
      for (let i = 0; i < 3 && e.st !== S.Dead; i++) applyBlow(a, f, e, blowOf(f, baseDamage(f, f.gear.weapon.attacks.thrust?.dmg ?? 8, false, a.rng.next()) * 0.7, 'pierce', 'thrust'));
      fx.add('sparks', e.x, e.y + 1.2, e.z, 1);
      return { ok: true, text: 'Flurry! Three cuts in a heartbeat.' };
    }
    default:
      return { ok: false, text: 'You do not know that.' };
  }
}
