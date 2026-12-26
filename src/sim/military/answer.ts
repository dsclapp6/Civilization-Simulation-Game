// A place that hears of a great host coming against it does not wait asleep (docs/WAR.md §Word of a host). Its lord calls in the men of
// his other lands, and they gather there. Then he chooses, by the numbers and by his temper: to stand behind the walls with the gates
// shut, or to march out and meet them on open ground short of the place. A host that finds more within than it can hope to beat turns
// back; one the player rides with leaves that to its commander (app/campaign.ts), who sits down before the walls instead.
import { dist } from '../../core/math';
import { fortBonus, fortifications } from './siege';
import { giveOrder, raise, removeMen, settlementPoint } from './armies';
import { defendersOf } from './battle';
import { armyPowerRough } from './campaign';
import { planMarch, sampleRoute } from './roads';
import type { Mil } from './store';
import type { Answer, Army } from './types';

/** A host of this many is talked of a county away. */
export const GREAT_HOST = 30;
/** They go out to the field when the host is this near by road (m); a host looks hard at the walls from here on. */
const GO_OUT = 2400, LOOK = 900;
/** Weaker than this against those within, walls or no walls, and there is no sitting down before them either: they would come out and win. */
const HOPELESS = 0.6;
/** Of those called, no more than this share of the host that is coming (least and most). */
const CALLED = [0.4, 0.85] as const;

/** What a host is going against. */
export function goingFor(a: Army): number | undefined {
  if (a.intent === 'return' || a.reason === 'sally') return undefined;
  return a.target?.settlement ?? a.objective;
}

/** How strong a host is against all that stands within a place and its walls (1 = even). */
export function hopeAgainst(M: Mil, a: Army, sid: number): number {
  const def = defendersOf(M, sid, M.realm.holderOf(sid));
  return armyPowerRough(a) / Math.max(1, def.total * fortBonus(M, sid));
}

/** Does this force stand behind the walls of the place it guards (nobody meets it in the open there)? */
export function behindWalls(M: Mil, a: Army): boolean {
  if (a.task !== 'garrison' || a.guards === undefined) return false;
  const x = M.data.answers?.find((q) => q.army === a.id);
  if (!x || x.how !== 'walls') return false;
  const p = settlementPoint(M, x.sid);
  return !!p && dist(a.x, a.z, p.x, p.z) < 160 && fortifications(M, x.sid).length > 0;
}

/** Open, fairly level, dry ground on the road the host will come by, clear of the houses. */
export function openGround(M: Mil, host: { x: number; z: number }, sid: number): { x: number; z: number } | null {
  const to = settlementPoint(M, sid), s = M.settlementById.get(sid);
  if (!to || !s) return null;
  const w = M.world, plan = planMarch(w, { x: host.x, z: host.z }, to, sid);
  const near = (s.radius ?? 120) + 220, p = { x: 0, z: 0, pace: 1 };
  let best: { x: number; z: number } | null = null, least = Infinity;
  for (let back = near; back < Math.min(near + 900, plan.total - 200); back += 60) {
    sampleRoute(plan, plan.total - back, p);
    let v = back * 0.002;
    const y = w.heightAt(p.x, p.z);
    for (let k = 0; k < 8; k++) for (const r of [25, 55]) {
      const x = p.x + Math.cos(k * 0.785) * r, z = p.z + Math.sin(k * 0.785) * r;
      if (w.waterSurfaceAt(x, z) != null) v += 3;
      v += Math.max(0, Math.abs(w.heightAt(x, z) - y) - 5) * 0.25 + (w.forestAt?.(x, z) ?? 0) * 1.6;
    }
    const n = w.nearestSettlement(p.x, p.z);
    if (dist(n.x, n.z, p.x, p.z) < (n.radius ?? 100) + 40) v += 12;
    if (v < least) { least = v; best = { x: p.x, z: p.z }; }
  }
  return best;
}

function release(M: Mil, x: Answer): void {
  const list = M.data.answers!;
  list.splice(list.indexOf(x), 1);
  const d = M.army(x.army);
  if (d) { d.guards = undefined; if (!d.engaged && d.intent !== 'return') giveOrder(M, d, { kind: 'return' }); }
  M.touch();
}

/** A few times a day: who has heard of whom, and what they do about it. */
export function answers(M: Mil): void {
  for (const x of M.data.answers?.slice() ?? []) {
    const e = M.army(x.a), d = M.army(x.army);
    if (!e || goingFor(e) !== x.sid || M.realm.holderOf(x.sid) === e.house) { release(M, x); continue; }
    if (!d) continue;
    if (d.intent === 'return') { d.guards = undefined; continue; } // beaten, and on its way home
    if (d.task !== 'garrison' || d.engaged) continue;
    const p = settlementPoint(M, x.sid)!, at = dist(d.x, d.z, p.x, p.z);
    const far = dist(e.x, e.z, p.x, p.z);
    if (x.how === 'field' && e.task !== 'muster' && e.task !== 'siege' && at < 160 && far < GO_OUT && far > 500) {
      const g = openGround(M, e, x.sid);
      if (!g) { x.how = 'walls'; continue; }
      x.x = g.x; x.z = g.z;
      giveOrder(M, d, { kind: 'march', x: g.x, z: g.z });
      if (concerns(M, e, x)) M.notify(`${M.houseName(x.h)} has marched out of ${M.placeName(x.sid)} to meet the host in the open.`, 'warn', M.playerId);
    } else if (d.intent !== 'hold') { d.intent = 'hold'; d.stance = 'hold'; }
  }
  for (const e of M.allArmies().slice()) {
    const sid = goingFor(e);
    if (sid === undefined || e.engaged) continue;
    // the host comes in sight of the walls, and its captain counts the spears on them
    const p = settlementPoint(M, sid);
    if (p && e.task === 'march' && e.intent === 'siege' && !e.men.includes(M.playerId) && dist(e.x, e.z, p.x, p.z) < LOOK && M.realm.hostile(e.house, M.realm.holderOf(sid)) && !sitsStill(M, sid) && hopeAgainst(M, e, sid) * fortBonus(M, sid) < HOPELESS) {
      giveOrder(M, e, { kind: 'return' });
      e.objective = undefined;
      M.log('siege', `${M.houseName(e.house)} looked at the walls of ${M.placeName(sid)}, and turned back.`, [e.commander]);
      if (M.concernsPlayer(e.house, M.realm.holderOf(sid))) M.notify(`The host of ${M.houseName(e.house)} saw how many hold ${M.placeName(sid)}, and turned back.`, 'info', M.playerId);
      continue;
    }
    if (e.men.length < GREAT_HOST || e.raid || e.intent === 'raid' || e.guards !== undefined) continue;
    if (M.data.answers?.some((x) => x.a === e.id && x.sid === sid)) continue;
    const h = M.realm.holderOf(sid);
    if (!h || h === M.state.run.houseId || !M.realm.hostile(h, e.house)) continue;
    if (sitsStill(M, sid)) continue;
    call(M, e, sid, h);
    return; // one an hour: raising men is work
  }
}

/** Told to do nothing about it (the ready-made assault). */
export const sitsStill = (M: Mil, sid: number): boolean => (M.data.think[`d${M.realm.holderOf(sid)}`] ?? 0) > M.day;
const concerns = (M: Mil, e: Army, x: Answer): boolean => e.men.includes(M.playerId) || M.concernsPlayer(e.house, x.h);

function call(M: Mil, e: Army, sid: number, h: number): void {
  const rng = M.rng('military.answer');
  const x: Answer = { a: e.id, sid, h, how: 'walls', day: M.day, army: 0, n: 0 };
  (M.data.answers ??= []).push(x);
  // those who are out already come back to it; else the country is called
  let d = M.allArmies().find((o) => o.house === h && !o.engaged && o.reason !== 'sally' && o.guards === undefined && !o.men.includes(M.playerId));
  if (d) giveOrder(M, d, { kind: 'garrison', settlement: sid });
  else {
    d = raise(M, h, 'defence', { at: sid, vassals: true, war: M.realm.warBetween(h, e.house).war }) ?? undefined;
    if (d) {
      const most = Math.max(12, Math.round(e.men.length * (CALLED[0] + rng.next() * (CALLED[1] - CALLED[0]))));
      if (d.men.length > most) removeMen(M, d, new Set(d.men.slice(most).filter((id) => id !== d!.commander)));
      d.readyDay = Math.min(d.readyDay, M.day + 1);
    }
  }
  if (d) {
    d.guards = sid; x.army = d.id; x.n = d.men.length;
    const walls = fortifications(M, sid).length > 0, r = armyPowerRough(d) / Math.max(1, armyPowerRough(e));
    if (r > 0.6 && rng.next() < (walls ? 0.45 : 0.85)) x.how = 'field';
  }
  M.log('muster', `${M.houseName(h)} heard of the host coming against ${M.placeName(sid)}${x.n ? ` and called in ${x.n} men` : ''}.`, []);
  if (concerns(M, e, x)) M.notify(x.n ? `They know we are coming: ${M.houseName(h)} has called ${x.n} men in to ${M.placeName(sid)}${x.how === 'field' ? ', and talks of meeting us in the open' : ', and shuts the gates'}.` : `They know of the host at ${M.placeName(sid)}, but nobody comes to help them.`, 'warn', M.playerId);
  M.touch();
}
