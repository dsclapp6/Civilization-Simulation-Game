// The first city he takes for his lord (docs/WAR.md §From under the floor). No host could storm it, so it is done from beneath: in by the
// drain under the wall, up through the castle's own dungeon, every cell opened, the prisoners armed from the racks of the armory, and then
// up the stair with them at his back: the guard in the court, and the king or the lord of the place in his hall. There is fighting at every
// landing of it. It is a throne errand (missions.ts) with four steps before the hall; what lies under the ground is below.ts.
import type { Settlement } from '../../world/types';
import type { PersonId } from '../state';
import * as C from './campaign';
import { drained } from './inside';
import { make, seatOf, standing, throneTask, type MissionPorts, type MissionState } from './missions';
import type { HeroTask } from './types';

export type StrokeStep = 'drain' | 'sewer' | 'cells' | 'arms' | 'stair' | 'yard' | 'hall';
export interface Stroke { step: StrokeStep; /** Those who came down the stair, and those who stood in the court. */ relief?: true; yard?: PersonId[]; freed?: number }

/** What the errand asks of the ground beneath (below.ts). */
export interface StrokeBelow {
  where(): { kind: 'dungeon' | 'sewer'; sid: number } | null;
  /** Somebody in every cell. */
  crowd(): void;
  /** People still behind bars; the racks have been gone through. */
  held(): number; armed(): boolean;
  /** So many of the guard come down the stair. */
  relief(n: number): void;
}

/** Can this place be taken so? A walled city with a drain under it and a dungeon behind it. */
export function strokable(H: C.HeroCore, sid: number): boolean {
  const s = H.sim.world.settlements[sid], b = s && drained(s) ? seatOf(H.sim, sid) : undefined;
  return b?.kind === 'palace' || b?.kind === 'keep_stone';
}
/** It is his first, and he takes it for a lord. */
export function firstCity(H: C.HeroCore, sid: number): boolean {
  const d = H.data();
  return !!d && d.firstCity === undefined && !!d.liege && d.liege !== d.person && strokable(H, sid);
}

export function strokeTask(H: C.HeroCore, giver: PersonId, s: Settlement): HeroTask | null {
  const d = H.data(), t = strokable(H, s.id) ? throneTask(H, giver, s) : null;
  if (!t || !d) return null;
  // (hard, but not beyond him: it is asked of him, not of whoever the country would call for)
  t.ms!.level = Math.max(3, Math.min(t.ms!.level, d.level + 1));
  t.lootLevel = t.ms!.level;
  t.title = `Take ${s.name} from under its floor`;
  t.dueDay = Math.floor(H.day) + 40;
  t.ms!.under = { step: 'drain' };
  return t;
}

function to(P: MissionPorts, m: MissionState, step: StrokeStep, say?: string): void {
  m.under!.step = step;
  if (say) P.H.notify('quest', say);
  P.H.touch();
}

/** Each half second while the errand is under way, above and below. True: the hall has to wait. */
export function strokeTick(P: MissionPorts, m: MissionState): boolean {
  const u = m.under!, B = P.below, { H, zone, combat, at } = P, s = H.sim.world.settlements[m.sid];
  if (u.step === 'hall' || !B) return false;
  const w = B.where(), here = w?.sid === m.sid ? w.kind : null;
  if (here === 'sewer') { if (u.step === 'drain') to(P, m, 'sewer', 'The channel runs under the castle. Look for a drain in the roof.'); return true; }
  if (here === 'dungeon') {
    if (u.step === 'drain' || u.step === 'sewer') { B.crowd(); to(P, m, 'cells', `The cells under ${s.name}. The gaoler has the keys: open every door.`); }
    if (u.step === 'cells' && !B.held()) to(P, m, B.armed() ? 'stair' : 'arms', B.armed() ? undefined : 'They are all out, with nothing in their hands. The armory is behind the oak door.');
    else if (u.step === 'arms' && B.armed()) to(P, m, 'stair');
    // the noise has been heard: the way up has to be fought for
    if (u.step === 'stair' && !u.relief && !combat?.isFighting(H.data()!.person)) { u.relief = true; B.relief(3); H.notify('danger', 'Boots on the stair! They are coming down.'); H.touch(); }
    return true;
  }
  if (w) return true;
  const b = seatOf(H.sim, m.sid);
  if (!b || !zone || Math.hypot(b.x - at.x, b.z - at.z) > 110) return true;
  if (u.step === 'yard') {
    const left = standing(P, u.yard ?? []);
    // (he was carried off, or went away, and the court has gone back to its day: another guard turns out when he comes up again)
    if (left.length && !left.some((id) => zone.agent(id))) {
      for (const id of u.yard ?? []) { const p = H.sim.state.persons.get(id); if (p && !p.death && !zone.agent(id)) H.sim.state.forgetPerson(p); }
      delete u.yard;
      to(P, m, 'stair');
      return true;
    }
    if (left.length) { if (combat && !combat.isFighting(H.data()!.person)) fightYard(P, m, left); return true; }
    to(P, m, 'hall', 'The court is yours. He is in his hall: go in and take him.');
    return false;
  }
  if (u.step !== 'stair') return true;
  // out into the court, with a door full of people behind him
  const house = H.foreignHouseOf(m.sid), n = Math.min(8, 4 + Math.floor(P.band.length / 2)), men: PersonId[] = [];
  const door = zone.nav?.doorOf?.(b.id) ?? { x: b.x, z: b.z, yaw: 0 }, o = { x: 0, z: 0 };
  for (let i = 0; i < n; i++) {
    const id = make(P, s, i === 0 ? 'man_at_arms' : i % 4 === 3 ? 'archer' : 'soldier', m.level - (i ? 1 : 0), house, i ? 2 : 3).id;
    const f = 9 + Math.floor(i / 4) * 2.4, sd = ((i % 4) - 1.5) * 2;
    let x = door.x + Math.sin(door.yaw) * f + Math.cos(door.yaw) * sd, z = door.z + Math.cos(door.yaw) * f - Math.sin(door.yaw) * sd;
    if (Math.hypot(x - at.x, z - at.z) < 7) { x += Math.sin(door.yaw) * 9; z += Math.cos(door.yaw) * 9; }
    if (zone.nav && !zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 14, o)) { x = o.x; z = o.z; }
    zone.summon?.(id, x, z, Math.atan2(at.x - x, at.z - z), { main: i % 4 === 3 ? 'shortbow' : 'spear', off: i % 4 === 3 ? 'none' : 'shield_heater' });
    men.push(id);
  }
  u.yard = men;
  to(P, m, 'yard');
  zone.say(men[0], 'The cells are open! Drop the bar on that hall!', 4);
  fightYard(P, m, men);
  H.notify('danger', `The guard of the court: ${n} of them, between you and the great door.`);
  return true;
}

function fightYard(P: MissionPorts, m: MissionState, men: PersonId[]): void {
  const { H, zone, combat, at } = P, free = (id: PersonId): boolean => !!zone?.agent(id) && !combat?.isFighting(id), foes = men.filter(free);
  if (foes.length) combat?.engage([{ faction: 'player', people: [H.data()!.person, ...P.band.filter(free)] }, { faction: `house:${H.foreignHouseOf(m.sid)}`, people: foes }], { at: { x: at.x, z: at.z }, reason: 'yard', yieldAllowed: true });
}

export function strokeHint(H: C.HeroCore, m: MissionState): string | undefined {
  const under = H.sim.services.below?.inside();
  switch (m.under!.step) {
    case 'drain': return 'There is a grating in the bank outside the wall: E on it, and down. The gates are watched, and the drain is not.';
    case 'sewer': return under ? 'Follow the channel. Half way along there is a drain in the roof, up into the castle: E there.' : 'Down by the grating again, and up through the castle\'s drain.';
    case 'cells': return under ? 'Take the keys off the gaoler, or off their hook, and open every cell: E at each door.' : 'There are people behind bars down there yet. The hatch is by the great door.';
    case 'arms': return under ? 'E at the racks behind the oak door: a blade for everyone.' : 'They have nothing in their hands. The armory is down there, behind the oak door.';
    case 'stair': return 'Fight your way up the stair, and out into the court.';
    case 'yard': return 'Beat the guard of the court.';
    default: return undefined;
  }
}
export function strokeSpot(H: C.HeroCore, m: MissionState, at: { x: number; z: number } | null): { x: number; z: number; label: string } | null {
  const s = H.sim.world.settlements[m.sid], step = m.under!.step;
  if (!s || step === 'hall' || step === 'yard') return null;
  const U = H.sim.services.below;
  if (U?.inside()) return U.onward?.(U.inside()!.kind === 'sewer' ? 'cross' : step === 'cells' || step === 'arms' ? step : 'up') ?? null;
  if (step === 'drain' || step === 'sewer') {
    const out = at && Math.hypot(at.x - s.x, at.z - s.z) < s.radius + 500 ? H.sim.services.below?.ways?.(m.sid)?.out : undefined;
    return out ? { x: out.x, z: out.z, label: 'The grating in the bank' } : { x: s.x, z: s.z, label: s.name };
  }
  const b = seatOf(H.sim, m.sid);
  return b ? { x: b.x, z: b.z, label: 'The dungeon' } : null;
}
