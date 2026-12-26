// How a battle in the open is fought by those who know the trade (docs/WAR.md §In the field). Before the lines meet each side's general
// makes his plan of the ground and of the men he has:
//   high ground   the archers go up on a rise within reach and shoot over their own men's heads
//   flank party   some of the horse, or a handful of light foot, are sent wide round one side to come in on the archers or the captain
//   reserve       the best of the foot stand behind the line, and go in where it bends or when the enemy is tired
//   feint         the line gives way as if beaten, the others break their ranks to run after it, and it turns on them
// They are signalled by trumpet, so whoever listens is warned. A side that has lost half of itself and is outnumbered draws off in order,
// the archers last. The player's own men take no part in it: they are his to place.
import { clamp, dist, type P2 } from '../core/math';
import type { Arena, Fight } from './arena';
import type { FightCommand, Group } from './command';
import type { Fighter } from './fighter';

export type Ploy = 'high' | 'flank' | 'reserve' | 'feint';
/** Detached parties, as layers of the command (command.ts): the one that goes round, and the one that waits behind. */
export const FLANKERS = 2, RESERVE = 3;
/** Fewer than this a side and there is no plan: it is a brawl. */
export const PLAN_MEN = 12;
/** A side that has lost this share of itself, and has fewer than this against each enemy, goes. */
const LOST = 0.5, THINNER = 0.6;
/** How far wide the flank party goes, how far back the reserve stands, how far the feint runs (m). */
const WIDE = 44, BEHIND = 24, FEINT_RUN = 26;

export interface SidePlan {
  ploys: Set<Ploy>;
  began: number;
  /** Where the archers go up. */
  high: P2 | null;
  hand: 1 | -1;
  flank: 'wait' | 'gone' | 'in' | 'none';
  reserve: 'wait' | 'in' | 'none';
  feint: 'wait' | 'back' | 'done' | 'none';
  feintT: number;
  /** Seconds the lines have been locked. */
  locked: number;
  /** Drawn off: how the battle was lost. */
  off: boolean;
}

export interface Look { cx: number; cz: number; ex: number; ez: number; dirX: number; dirZ: number; d: number; n: number; theirs: number; ratio: number; morale: number }

function tell(a: Arena, fight: Fight, side: number, own: string, foe: string, x: number, z: number, pitch = 1): void {
  a.env.ctx.events?.emit('noise', { sfx: 'trumpet', x, z, gain: 0.7, reach: 240, pitch });
  const p = a.player;
  if (!p || p.fight !== fight.id || !p.active) return;
  a.env.notify(p.side === side ? 'info' : 'warn', p.side === side ? own : foe, p.personId);
}

/** The left or the right of whoever stands at `p` and looks at (fx, fz): said so that he turns the right way. */
function handOf(p: { x: number; z: number }, fx: number, fz: number, x: number, z: number): string {
  const lx = fx - p.x, lz = fz - p.z;
  return lx * (z - p.z) - lz * (x - p.x) > 0 ? 'right' : 'left';
}

/** The best rise for archers within reach of where they stand, on their own side of the field. */
export function riseNear(ground: (x: number, z: number) => number, wet: (x: number, z: number) => boolean, L: Look): P2 | null {
  const y0 = ground(L.cx, L.cz);
  let best: P2 | null = null, bs = 1.4;
  for (let k = 0; k < 16; k++) for (const r of [14, 24, 34, 46]) {
    const x = L.cx + Math.sin(k * 0.3927) * r, z = L.cz + Math.cos(k * 0.3927) * r, de = dist(x, z, L.ex, L.ez);
    if (de < Math.min(34, L.d * 0.6) || de > 92 || wet(x, z)) continue;
    const up = ground(x, z) - y0 - r * 0.025;
    if (up > bs) { bs = up; best = { x, z }; }
  }
  return best;
}

/** Makes a side's plan (once, when the battle is a few moments old), and tells off the parties. */
export function makePlan(a: Arena, fight: Fight, side: number, L: Look): SidePlan {
  const rng = a.rng, w = a.env.ctx.world as { waterSurfaceAt?(x: number, z: number): number | null } | undefined;
  const plan: SidePlan = { ploys: new Set(), began: L.n, high: null, hand: rng.next() < 0.5 ? 1 : -1, flank: 'none', reserve: 'none', feint: 'none', feintT: 0, locked: 0, off: false };
  if (L.n < PLAN_MEN || L.theirs < PLAN_MEN || fight.indoors) return plan;
  const men = fight.sides[side].members.filter((f) => f.active && !f.isPlayer && !f.isAnimal && f.layer === 0);
  const horse = men.filter((f) => f.gk === 2), foot = men.filter((f) => f.gk === 0), bows = men.filter((f) => f.gk === 1);
  if (bows.length >= 4) {
    plan.high = riseNear((x, z) => a.groundY(x, z), (x, z) => w?.waterSurfaceAt?.(x, z) != null, L);
    if (plan.high) plan.ploys.add('high');
  }
  // round the flank: riders if there are any to spare, else the lightest of the foot
  if (rng.next() < 0.75) {
    const party = horse.length >= 3 ? horse.slice(0, Math.max(3, Math.ceil(horse.length * 0.6))) : foot.length >= 10 ? [...foot].sort((p, q) => p.gear.worn - q.gear.worn || p.key - q.key).slice(0, clamp(Math.round(foot.length * 0.22), 3, 8)) : [];
    if (party.length) { for (const f of party) f.layer = FLANKERS; plan.flank = 'wait'; plan.ploys.add('flank'); }
  }
  const left = foot.filter((f) => f.layer === 0);
  if (left.length >= 12 && rng.next() < 0.6) {
    const best = [...left].sort((p, q) => q.melee + q.gear.worn - p.melee - p.gear.worn || p.key - q.key).slice(0, clamp(Math.round(left.length * 0.25), 3, 10));
    for (const f of best) f.layer = RESERVE;
    plan.reserve = 'wait'; plan.ploys.add('reserve');
  } else if (left.length >= 8 && rng.next() < 0.45) { plan.feint = 'wait'; plan.ploys.add('feint'); }
  fight.cmd!.rebuild();
  return plan;
}

const partyOf = (cmd: FightCommand, side: number, layer: number): Group[] => cmd.groups.filter((g) => g.side === side && g.layer === layer && g.count > 0);

/** Who the flank party goes for: the captain if they can see one, else an archer. */
function prize(fight: Fight, side: number): Fighter | null {
  let best: Fighter | null = null, bv = 3;
  for (let s = 0; s < fight.sides.length; s++) if (s !== side) for (const f of fight.sides[s].members) {
    if (!f.active || f.isAnimal) continue;
    const v = (f.person?.rankTier ?? 0) + (f.gk === 1 ? 1.5 : 0) + (f.isPlayer ? 1 : 0);
    if (v > bv) { bv = v; best = f; }
  }
  return best;
}

/** The plan at work, each time the general thinks. Returns the groups it has given their orders (the rest have the plain ones). */
export function runPlan(a: Arena, fight: Fight, side: number, plan: SidePlan, L: Look, mine: readonly Group[], dt: number): Set<Group> {
  const cmd = fight.cmd!, done = new Set<Group>();
  const main = mine.filter((g) => g.layer === 0 && g.gk === 0);
  const joined = main.some((g) => g.engaged);
  if (joined) plan.locked += dt;
  const px = L.dirZ * plan.hand, pz = -L.dirX * plan.hand; // to that hand of the line, as it faces
  // ---- it is lost: off in order, the archers covering them ----
  if (!plan.off && plan.began >= PLAN_MEN && L.n < plan.began * LOST && L.ratio < THINNER && L.d < 120) {
    plan.off = true;
    tell(a, fight, side, 'The trumpet sounds the retreat. Fall back, and keep together!', 'They have had enough: they are drawing off!', L.cx, L.cz, 0.8);
  }
  if (plan.off) {
    for (const g of mine) {
      done.add(g);
      if (g.gk === 1 && g.orderT < 9 && g.order === 'loose' && L.d > 26) continue;
      if (g.order !== 'retreat') cmd.give(g, { kind: 'retreat', at: { x: L.cx - L.dirX * 80, z: L.cz - L.dirZ * 80 } }, false);
    }
    return done;
  }
  // ---- the archers on their rise ----
  if (plan.high) for (const g of mine) {
    if (g.gk !== 1 || g.layer !== 0) continue;
    const far = dist(g.cx, g.cz, plan.high.x, plan.high.z), foe = dist(plan.high.x, plan.high.z, L.ex, L.ez);
    // (the enemy is upon it: they shoot from where they are)
    if (foe < 20) { plan.high = null; break; }
    done.add(g);
    if (g.formation !== 'loose') cmd.give(g, { kind: 'formation', formation: 'loose' }, false);
    if (far > 7) { if (g.order !== 'advance' || !g.at || dist(g.at.x, g.at.z, plan.high.x, plan.high.z) > 3) { cmd.give(g, { kind: 'advance', at: plan.high }, false); if (g.count >= 5) tell(a, fight, side, 'Our archers take the high ground.', 'Their archers are going up on the high ground!', plan.high.x, plan.high.z, 1.3); } }
    else if (g.order !== 'hold') cmd.give(g, { kind: 'hold', at: plan.high }, false);
  }
  // ---- round the flank ----
  for (const g of partyOf(cmd, side, FLANKERS)) {
    done.add(g);
    if (plan.flank === 'wait') {
      // they start as the lines close, so that they come in when the lines are locked
      if (L.d > (g.gk === 2 ? 70 : 95) && !joined) { if (g.order !== 'hold') cmd.give(g, { kind: 'hold', at: { x: L.cx + px * 16, z: L.cz + pz * 16 } }, false); continue; }
      const wide = Math.min(WIDE, Math.max(26, L.d * 0.8));
      const way = [{ x: L.ex + px * wide, z: L.ez + pz * wide }, { x: L.ex + px * wide * 0.5 + L.dirX * 20, z: L.ez + pz * wide * 0.5 + L.dirZ * 20 }, { x: L.ex + L.dirX * 7, z: L.ez + L.dirZ * 7 }];
      cmd.give(g, { kind: 'advance', at: { x: L.cx + px * wide + L.dirX * 6, z: L.cz + pz * wide + L.dirZ * 6 }, via: way, then: 'charge' }, false);
      g.haste = g.gk === 2 ? 2 : 1.7;
      plan.flank = 'gone';
      const p = a.player, at = p ? handOf(p, p.side === side ? L.ex : L.cx, p.side === side ? L.ez : L.cz, L.cx + px * wide, L.cz + pz * wide) : 'left';
      tell(a, fight, side, `${g.gk === 2 ? 'Our horse go' : 'A party of ours goes'} round by the ${at}.`, `${g.gk === 2 ? 'Horsemen are' : 'A party of them is'} coming round on your ${at}!`, g.cx, g.cz, 1.2);
    } else if (g.order === 'charge' && plan.flank === 'gone') {
      plan.flank = 'in';
      g.haste = undefined;
      const t = prize(fight, side);
      if (t) cmd.give(g, { kind: 'charge', target: t.personId }, false);
    } else if (g.order === 'hold' || (g.orderT > 40 && plan.flank === 'gone')) { plan.flank = 'in'; cmd.give(g, { kind: 'charge' }, false); }
  }
  // ---- the reserve ----
  for (const g of partyOf(cmd, side, RESERVE)) {
    done.add(g);
    if (plan.reserve === 'wait') {
      const bends = main.some((m) => m.morale < 0.5) || (joined && L.ratio < 0.85), tired = plan.locked > 14, struck = g.engaged;
      if (!main.length || bends || tired || struck) {
        plan.reserve = 'in';
        cmd.give(g, { kind: 'charge' }, false);
        tell(a, fight, side, 'The reserve goes in!', 'Fresh men are coming up behind their line!', g.cx, g.cz);
        for (const m of main) for (const f of m.members) f.morale = Math.min(100, f.morale + 8);
      } else {
        const at = { x: L.cx - L.dirX * BEHIND, z: L.cz - L.dirZ * BEHIND };
        if (g.order !== 'hold' || !g.at || dist(g.at.x, g.at.z, at.x, at.z) > 12) cmd.give(g, { kind: 'hold', at }, false);
      }
    } else if (g.order !== 'charge') cmd.give(g, { kind: 'charge' }, false);
  }
  // ---- the feint ----
  if (plan.feint === 'wait' && plan.locked > 7 && L.ratio > 0.7 && L.morale > 0.45) {
    plan.feint = 'back'; plan.feintT = 0;
    tell(a, fight, side, 'Give ground! Draw them after you, and turn at the trumpet!', 'They are breaking! After them… or is it a trick?', L.cx, L.cz, 0.9);
    for (const g of main) { cmd.give(g, { kind: 'move', at: { x: g.cx - L.dirX * FEINT_RUN, z: g.cz - L.dirZ * FEINT_RUN } }, false); g.haste = 2.3; }
  }
  if (plan.feint === 'back') {
    plan.feintT += dt;
    for (const g of main) done.add(g);
    if (plan.feintT > 8) {
      plan.feint = 'done';
      for (const g of main) { g.haste = undefined; cmd.give(g, { kind: 'charge' }, false); }
      tell(a, fight, side, 'Now turn, and at them!', 'It was a trick: they turn on you!', L.cx, L.cz, 1.4);
      // those who ran after them are strung out and blown
      for (let s = 0; s < fight.sides.length; s++) if (s !== side) for (const f of fight.sides[s].members) {
        if (f.active && !f.isPlayer && main.some((g) => dist(g.cx, g.cz, f.x, f.z) < 22)) { f.morale -= 14; f.stamina *= 0.7; f.openT = Math.max(f.openT, 1); }
      }
    }
  }
  return done;
}
