// Taking a place (docs/WAR.md §Taking a place). A storm is not won only when the last man falls: the place is taken
//   · when nine in ten of its garrison are down, fled or have given up, and there are more besiegers than defenders on their feet; or
//   · when half of them are, and the lord who holds it (or his captain) has been found and beaten.
// Then those who are left throw down their arms. The lord does not stand in the line: he keeps before his hall with two of his best
// men (role `R.Guard`), so he has to be gone in after. The same numbers feed the meter in the battle HUD (`SiegeStatus.hold`).
import { dist } from '../core/math';
import type { HoldStatus } from '../sim/military/war';
import type { Arena, Fight } from './arena';
import { D, R, S, gapOf, type Fighter } from './fighter';
import { waitingOf } from './reserves';

/** Share of the garrison that must be out of the fight to take the place by numbers… */
export const TAKE_SHARE = 0.9;
/** …or, when its lord is beaten too. */
export const TAKE_WITH_LORD = 0.5;
/** Nobody gives up in the first moments of a storm. */
const NOT_BEFORE = 12;
/** An enemy this near to the post is met; past the leash the guard goes back to it. */
const GUARD_REACH = 11, GUARD_LEASH = 16;

export interface Hold {
  attackers: number;
  defenders: number;
  /** The lord of the place or the captain who holds it for him, or null (nobody of rank is there). */
  lord: Fighter | null;
  lordName: string;
  /** Where he keeps. */
  x: number;
  z: number;
  /** How it was taken ('' = it holds). */
  taken: '' | 'garrison' | 'lord';
}

const beaten = (f: Fighter): boolean => !f.active;

/** How things stand: the share of the garrison out of the fight, those standing on each side, and what is still needed. */
export function holdStatus(fight: Fight): HoldStatus | null {
  const h = fight.hold;
  if (!h) return null;
  const def = fight.sides[h.defenders].members;
  let mine = 0, theirs = 0;
  for (const f of fight.sides[h.attackers].members) if (f.active) mine++;
  for (const f of def) if (f.active) theirs++;
  // (those who still stand behind the fight count with those in it: reserves.ts)
  const within = waitingOf(fight, h.defenders);
  mine += waitingOf(fight, h.attackers); theirs += within;
  const down = def.length ? 1 - theirs / (def.length + within) : 1;
  const lord = !h.lord ? 'none' : beaten(h.lord) ? 'beaten' : 'holds';
  return { down, need: lord === 'beaten' ? TAKE_WITH_LORD : TAKE_SHARE, needWithLord: TAKE_WITH_LORD, mine, theirs, lord, lordName: h.lordName, x: h.x, z: h.z };
}

/** Is the place taken? The rest of the garrison yields, and the fight ends for the besiegers. True when it ended. */
export function checkHold(a: Arena, fight: Fight): boolean {
  const h = fight.hold;
  if (!h || h.taken || fight.t < NOT_BEFORE) return false;
  const s = holdStatus(fight)!;
  if (s.mine <= s.theirs || s.down < s.need) return false;
  h.taken = s.down >= TAKE_SHARE || s.lord !== 'beaten' ? 'garrison' : 'lord';
  for (const f of fight.sides[h.defenders].members) {
    if (!f.active || f.isPlayer) continue;
    f.yielded = true; f.target = null; f.wantSpeed = 0;
    if (f.mounted) a.dismount(f);
    f.set(S.Yield, 'kneel');
  }
  const me = a.player;
  if (me && me.fight === fight.id) {
    const won = me.side === h.attackers;
    a.env.notify(won ? 'gain' : 'loss', h.taken === 'lord'
      ? `${h.lordName} is beaten, and the heart goes out of the garrison. They throw down their arms.`
      : 'The garrison is broken. Those who are left throw down their arms.', me.personId);
  }
  return true;
}

/** A great storm with this small a share of its men left (nobody stands behind them), and more than twice as many still within, is beaten off. */
const SPENT = 0.13;
export function beatenOff(a: Arena, fight: Fight): boolean {
  const h = fight.hold;
  if (!h || !fight.fresh || waitingOf(fight, h.attackers) > 0) return false;
  const s = holdStatus(fight)!;
  if (s.mine > fight.sides[h.attackers].members.length * SPENT || s.mine * 2 > s.theirs) return false;
  const me = a.player;
  if (me && me.fight === fight.id) a.env.notify(me.side === h.attackers ? 'loss' : 'gain', me.side === h.attackers ? 'The storm is beaten off. What is left of the host gives back from the walls.' : 'The storm is beaten off! What is left of them gives back from the walls.', me.personId);
  return true;
}

/** The lord and his guards keep before the hall: they fight whoever comes near, and do not run out after anybody. */
export function guardStep(a: Arena, f: Fighter, fight: Fight): boolean {
  const h = fight.hold;
  if (!h) { f.role = R.None; return false; }
  // his own spot about the post: the lord in the middle, a man at each hand
  const px = h.x + Math.cos(f.jobT) * (f === h.lord ? 0 : 1.8), pz = h.z + Math.sin(f.jobT) * (f === h.lord ? 0 : 1.8);
  const e = a.nearestEnemy(f, fight);
  if (e && !e.onWall && dist(f.x, f.z, px, pz) < GUARD_LEASH && (dist(e.x, e.z, px, pz) < GUARD_REACH || gapOf(f, e) < 2.2)) {
    f.dMode = D.Free; f.dTarget = null; f.target = e;
    return false; // he fights with his own judgement
  }
  const dx = px - f.x, dz = pz - f.z, d = Math.hypot(dx, dz);
  if (d > 1.1) { f.wantX = dx / d; f.wantZ = dz / d; f.wantSpeed = d > 5 ? 3 : 1.5; f.wantYaw = Math.atan2(dx, dz); f.anim = d > 5 ? 'run' : 'walk'; }
  else { f.wantSpeed = 0; f.anim = 'idle'; if (e) f.wantYaw = Math.atan2(e.x - f.x, e.z - f.z); }
  return true;
}
