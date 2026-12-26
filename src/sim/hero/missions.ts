// The two errands a knight is sent on alone (docs/WAR.md §Sent to the relief, §The king in his hall):
//
//   relief   a place of his lord's is under attack. He is given riders and sent at the gallop. The fight is on when he comes: the
//            attackers in the streets, the men of the place against them. Beat them off and it is saved; dawdle, and it is not.
//   throne   a place will not give up. He goes in alone, past the watch, to the hall where its lord sits among his guards, and takes
//            him there. If it goes ill he can get away: the men he has put down stay down, their hearts sink a little each time, and
//            in the end they send out the keys rather than have him back.
//
// Sim only: where the seat is and the floor about it come from the zone (agents/hallSpots.ts).
import type { AnimState, HeldItem } from '../../core/view';
import type { Settlement } from '../../world/types';
import type { CareerId } from '../careers';
import { createPerson } from '../people';
import { fullName, NONE, type Person, type PersonId } from '../state';
import * as C from './campaign';
import { xpForTask } from './progress';
import { drained, gates, gatesHint, gatesSpot, gatesTask, insidePeople, innerGate, keys, letGo, type KeyState } from './inside';
import { strokeHint, strokeSpot, strokeTask, strokeTick, firstCity, type Stroke, type StrokeBelow } from './stroke';
import { endNemesis } from './turncoat';
import type { HeroTask } from './types';

export interface MissionState {
  kind: 'relief' | 'throne' | 'gates';
  sid: number;
  level: number;
  since: number;
  stage: 'go' | 'on' | 'won' | 'lost';
  /** Raised for it, in the field against him. */
  foes: PersonId[];
  /** relief: the riders lent to him, and the House that attacks (0 = robbers in a band). */
  riders?: PersonId[];
  house?: number;
  x?: number;
  z?: number;
  /** throne: its lord (or the captain who holds it for him), the building he sits in, how often it was tried and how much heart they have left. */
  lord?: PersonId;
  building?: number;
  tries?: number;
  heart?: number;
  /** The task is a stroke in a siege under way: a success opens the gates to the host. */
  siege?: boolean;
  /** throne: his first city, taken from beneath (stroke.ts). */
  under?: Stroke;
  /** throne, in a city: the keys of the castle's own gate, and who has them (inside.ts). */
  keys?: KeyState;
  /** gates: the gate to be opened; the sergeant was talked away, and how often he was spoken to; how sure the watch is of him; those let in. */
  /** Small things seen to beforehand in the place (inside.ts §Beforehand). */
  did?: Partial<Record<'bell' | 'horses' | 'ale', true>>;
  gate?: number; passed?: boolean; words?: number; seen?: number; allies?: PersonId[];
}

export interface MissionZone {
  agent(id: PersonId): { x: number; y: number; z: number; yaw?: number; control?: 'ai' | 'held' | 'script' } | null | undefined;
  summon?(id: PersonId, x: number, z: number, yaw?: number, o?: { mounted?: boolean; main?: HeldItem; off?: HeldItem; y?: number }): void;
  dismiss?(id: PersonId): void;
  command(id: PersonId, o: { kind: 'follow'; leader: PersonId; distance?: number } | { kind: 'perform'; anim: AnimState; mainHand?: HeldItem; seconds: number } | { kind: 'goto'; x: number; z: number; run?: boolean } | { kind: 'resume' }): void;
  say(id: PersonId, text: string, seconds?: number): void;
  hall?(building: number, guards: number): { room: string; reach: number; seat: { x: number; y: number; z: number; yaw: number }; places: Array<{ x: number; y: number; z: number; yaw: number }> } | null;
  nav?: { walkable(x: number, z: number): boolean; nearestWalkable(x: number, z: number, r: number, o: { x: number; z: number }): boolean; doorOf?(b: number): { x: number; z: number; yaw: number } | null };
}
export interface MissionPorts {
  H: C.HeroCore;
  zone: MissionZone | undefined;
  combat: {
    engage(sides: Array<{ faction: string; people: PersonId[]; mounted?: PersonId[] }>, o?: { at?: { x: number; z: number }; reason?: string; yieldAllowed?: boolean; indoors?: boolean }): number;
    isFighting(id: PersonId): boolean;
    fightOf?(id: PersonId): number;
    joinAlly?(id: PersonId, ally: PersonId): boolean;
    disperse?(fight: number): void;
  } | undefined;
  at: { x: number; y: number; z: number; yaw: number };
  mounted: boolean;
  band: readonly PersonId[];
  standing(sid: number, by: number, why: string): void;
  /** What lies under the place (below.ts); absent where nothing does. */
  below?: StrokeBelow;
  /** Sets the hero down somewhere else (dragged out of a hall he was beaten in). */
  castOut?(x: number, z: number, yaw: number): void;
  done(t: HeroTask): void;
  failed(t: HeroTask, why: string): void;
}

/** Riders lent for a relief; how near the place must be for the fight to begin; how long it holds out (days). */
export const RELIEF_RIDERS = 6;
const RELIEF_NEAR = 230, RELIEF_JOIN = 55;
/** His men are in it once they are as near him as this; one left farther behind than the second comes up again. */
const AT_HAND = 45, STRAGGLER = 150;
export const RELIEF_DAYS = 2;
/** The hall: how near the men in it are set out, how near he must come to be met, how far off he has got away. */
const HALL_NEAR = 120, HALL_MEET = 10, HALL_AWAY = 75;
/** Nobody is moved to his place in the hall while he is as near as this. */
const SEEN = 12;
/** Heart lost by the place for each guard put down, and for each time he came and got away. */
export const HEART_MAN = 0.09, HEART_TRY = 0.16;
/** Hours before he can try again after getting away. */
const LIE_LOW = 1;

const SEATS = ['palace', 'keep_stone', 'great_hall', 'manor_house', 'guildhall'] as const;

export const alive = (P: MissionPorts, id: PersonId | undefined): Person | undefined => {
  const p = id ? P.H.sim.state.persons.get(id) : undefined;
  return p && !p.death ? p : undefined;
};
export const standing = (P: MissionPorts, ids: readonly PersonId[]): PersonId[] => ids.filter((id) => { const p = alive(P, id); return !!p && !p.flags.captive && (p.health.hp > 0.12 || P.combat?.isFighting(id)); });

/** The building the lord of a place holds his court in, or undefined. */
export function seatOf(sim: C.HeroCore['sim'], sid: number): { id: number; x: number; z: number; kind: string } | undefined {
  const list = sim.state.buildingsAt.get(sid) ?? [];
  for (const k of SEATS) { const b = list.find((q) => q.kind === k && q.construction >= 1); if (b) return b; }
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// The offers
// ---------------------------------------------------------------------------------------------

export function blank(H: C.HeroCore, giver: PersonId, at: number): HeroTask {
  return { id: 0, kind: 'mission', giver, title: '', objective: 0, what: 'relief', ref: 0, need: 1, have: 0, pence: 0, xp: 0, food: 0, loot: null, lootLevel: 1, dueDay: Math.floor(H.day) + 3, state: 'active', at };
}

export function reliefTask(H: C.HeroCore, giver: PersonId, s: Settlement, house: number): HeroTask {
  const lv = Math.max(1, Math.min(H.levelAt(s.x, s.z), (H.data()?.level ?? 1) + 2));
  return {
    ...blank(H, giver, H.sim.state.persons.get(giver)?.settlement ?? -1), what: 'relief', ref: s.id, title: `Ride to the relief of ${s.name}`,
    pence: Math.round(26 + 7 * lv), xp: xpForTask('mission', lv) * 2, loot: 'quest', lootLevel: lv, dueDay: Math.floor(H.day) + RELIEF_DAYS,
    ms: { kind: 'relief', sid: s.id, level: lv, since: H.day, stage: 'go', foes: [], riders: [], house },
  };
}

export function throneTask(H: C.HeroCore, giver: PersonId, s: Settlement, siege = false): HeroTask | null {
  const b = seatOf(H.sim, s.id);
  if (!b) return null;
  const lv = Math.max(H.levelAt(s.x, s.z), 3);
  const king = b.kind === 'palace';
  return {
    ...blank(H, giver, H.sim.state.persons.get(giver)?.settlement ?? -1), kind: 'great', what: 'throne', ref: s.id, title: king ? `Take the king in his hall at ${s.name}` : `Take the lord of ${s.name} in his own hall`,
    pence: Math.round(90 + 14 * lv), xp: xpForTask('great', lv), loot: 'great-quest', lootLevel: lv, dueDay: Math.floor(H.day) + 20,
    ms: { kind: 'throne', sid: s.id, level: lv, since: H.day, stage: 'go', foes: [], building: b.id, tries: 0, heart: 1, siege },
  };
}

/** What his lord would send him on today: a place of the realm in trouble (from level 4), a lord who will not yield (from level 12). */
export function missionOffers(H: C.HeroCore, lord: Person, roll: (salt: string) => number): HeroTask[] {
  const d = H.data();
  const w = H.sim.world;
  const home = w.settlements[d?.home ?? -1];
  if (!d || !home) return [];
  const out: HeroTask[] = [];
  const busy = (what: HeroTask['what']): boolean => d.tasks.some((t) => t.state === 'active' && t.what === what);
  if (d.level >= 4 && !busy('relief') && roll('relief') < 0.6) {
    const near = w.settlements.filter((s) => s.id !== home.id && !H.foreignHouseOf(s.id) && ['village', 'town', 'city', 'hamlet'].includes(s.kind)
      && Math.hypot(s.x - home.x, s.z - home.z) > 500 && Math.hypot(s.x - home.x, s.z - home.z) < 4500 && H.levelAt(s.x, s.z) <= d.level + 4)
      .sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z)).slice(0, 5);
    const s = near[Math.floor(roll('which') * near.length)];
    if (s) out.push(reliefTask(H, lord.id, s, C.targets(H, 1)[0] ? H.foreignHouseOf(C.targets(H, 1)[0].sid) : 0));
  }
  // his first city: the nearest there is, however far, and never by storm (stroke.ts)
  if (d.level >= 9 && !busy('throne') && !busy('gates')) {
    const s = w.settlements.filter((q) => q.kind === 'city' && !!H.foreignHouseOf(q.id) && firstCity(H, q.id)).sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))[0];
    const task = s ? strokeTask(H, lord.id, s) : null;
    if (task) out.push(task);
  }
  if (d.level >= 9 && !busy('gates') && d.firstCity !== undefined && roll('drain') < 0.7) {
    const t = C.targets(H, 16).filter((q) => drained(w.settlements[q.sid]) && q.level <= d.level + 5);
    const pick = t[Math.floor(roll('city') * t.length)];
    const s = pick ? w.settlements[pick.sid] : undefined;
    const task = s ? gatesTask(H, lord.id, s) : null;
    if (task) out.push(task);
  }
  if (d.level >= 12 && !busy('throne')) {
    const t = C.targets(H, 12).filter((q) => ['town', 'city', 'castle'].includes(q.kind) && q.level <= d.level + 5);
    const pick = t[Math.floor(roll('hall') * t.length)];
    // (a lord who has taken in another's man would like that other out of his chair)
    const old = d.nemesis && H.foreignHouseOf(d.nemesis.sid) ? w.settlements[d.nemesis.sid] : undefined;
    const task = (old ? throneTask(H, lord.id, old) : null) ?? (pick ? throneTask(H, lord.id, w.settlements[pick.sid]) : null);
    if (task) out.push(task);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Playing one
// ---------------------------------------------------------------------------------------------

export function make(P: MissionPorts, s: Settlement, career: CareerId, level: number, house: number, tier: number): Person {
  const st = P.H.sim.state;
  const rng = P.H.sim.rng('hero.mission');
  const p = createPerson(st, rng, {
    culture: s.culture, sex: 'm', age: rng.range(20, 46), day: P.H.day, settlement: s.id, settlementName: s.name, house, career, stage: career === 'knight' ? 2 : 1,
    tier: tier as Person['rankTier'], estate: tier >= 5 ? 'noble' : 'free',
  });
  p.flags.camp = true;
  p.lvl = Math.max(1, Math.round(level));
  if (career === 'archer') { p.inventory.shortbow = 1; p.skills.archery = Math.max(p.skills.archery, 2400); }
  p.skills.melee = Math.max(p.skills.melee, 900 + 260 * level);
  st.touch(p);
  return p;
}

/** The place has fallen meanwhile, by whatever hand (the hall's own rule sees to it). */
const H0 = (P: MissionPorts, m: MissionState): boolean => !P.H.foreignHouseOf(m.sid);

export function missionTick(P: MissionPorts, t: HeroTask): void {
  const m = t.ms;
  if (!m || t.state !== 'active' || m.stage === 'won' || m.stage === 'lost') return;
  if (m.under && (H0(P, m) || strokeTick(P, m))) { if (H0(P, m)) throne(P, t, m); return; }
  if (m.kind === 'relief') relief(P, t, m); else if (m.kind === 'gates') gates(P, t, m); else throne(P, t, m);
}

// ---- the relief ----

function relief(P: MissionPorts, t: HeroTask, m: MissionState): void {
  const { H, zone, combat, at } = P;
  const sim = H.sim, d = H.data()!, s = sim.world.settlements[m.sid];
  if (!s || !zone) return;
  // the riders come up beside him, and ride with him
  if (!m.riders?.length) {
    m.riders = [];
    for (let i = 0; i < RELIEF_RIDERS; i++) m.riders.push(make(P, sim.world.settlements[d.home] ?? s, i === 0 ? 'knight' : 'man_at_arms', d.level + (i === 0 ? 1 : 0), H.houseOfPerson(d.liege), i === 0 ? 4 : 3).id);
    H.touch();
    H.notify('quest', `${RELIEF_RIDERS} riders are given you. Get on a horse, and ride for ${s.name} before it is lost!`);
  }
  const riders = m.riders.filter((id) => alive(P, id));
  const off = (id: PersonId): number => { const a = zone.agent(id); return a ? Math.hypot(a.x - at.x, a.z - at.z) : 0; };
  riders.forEach((id, i) => {
    if ((zone.agent(id) && off(id) < STRAGGLER) || combat?.isFighting(id)) return;
    const a = at.yaw + Math.PI + ((i % 3) - 1) * 0.35, r = 5 + Math.floor(i / 3) * 3 + (m.stage === 'go' ? 3 : 0);
    let x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
    const o = { x: 0, z: 0 };
    if (zone.nav && !zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 14, o)) { x = o.x; z = o.z; }
    zone.summon?.(id, x, z, at.yaw, { mounted: true, main: 'sword', off: 'shield_heater' });
    zone.command(id, { kind: 'follow', leader: d.person, distance: 4 + (i % 3) * 1.8 });
  });
  const dist = Math.hypot(s.x - at.x, s.z - at.z);
  if (m.stage === 'go') {
    if (H.day > t.dueDay + 1) { m.stage = 'lost'; P.standing(m.sid, -12, 'nobody came to their help'); P.failed(t, `You came too late: ${s.name} has been plundered.`); return; }
    if (dist > Math.max(RELIEF_NEAR, s.radius + 60)) return;
    // the fight is on when he comes in sight of it
    const n = Math.max(7, Math.min(16, Math.round(7 + m.level * 0.45)));
    const foreign = m.house && sim.state.houses.has(m.house) ? m.house : 0;
    for (let i = 0; i < n; i++) m.foes.push(make(P, s, foreign ? (i === 0 ? 'man_at_arms' : i % 4 === 3 ? 'archer' : 'soldier') : 'outlaw', m.level + (i === 0 ? 2 : 0), foreign, 2).id);
    const watch = C.soldiersAt(sim, m.sid).filter((p) => !combat?.isFighting(p.id) && p.id !== d.person).slice(0, 7);
    while (watch.length < 4) watch.push(make(P, s, 'soldier', Math.max(1, m.level - 1), NONE, 2));
    // they are in the open ground on his side of the green
    const l = dist || 1, o = { x: 0, z: 0 };
    let fx = s.x + ((at.x - s.x) / l) * Math.min(26, s.radius * 0.4), fz = s.z + ((at.z - s.z) / l) * Math.min(26, s.radius * 0.4);
    if (zone.nav && !zone.nav.walkable(fx, fz) && zone.nav.nearestWalkable(fx, fz, 40, o)) { fx = o.x; fz = o.z; }
    m.x = fx; m.z = fz;
    combat?.engage([{ faction: `house:${foreign || 0}`, people: m.foes }, { faction: 'watch', people: watch.map((p) => p.id) }], { at: { x: fx, z: fz }, reason: 'relief', yieldAllowed: true });
    m.stage = 'on';
    H.touch();
    H.notify('danger', `${s.name} is under attack: ${n} ${foreign ? `men of ${sim.state.houses.get(foreign)!.name}` : 'raiders'} in the streets, and a handful holding them. Ride them down!`);
    return;
  }
  // on: he and his riders go in on the side of the place
  const foes = standing(P, m.foes);
  const fighting = foes.filter((id) => combat?.isFighting(id));
  if (!foes.length) {
    m.stage = 'won'; t.have = 1;
    P.standing(m.sid, 24, 'you rode to their relief');
    H.notify('quest', `${s.name} is saved. Its people come out of their doors to look at you. Go back to your lord.`);
    for (const id of m.riders) if (alive(P, id)) zone.command(id, { kind: 'follow', leader: d.person, distance: 5 });
    H.touch();
    P.done(t);
    return;
  }
  const near = Math.hypot((m.x ?? s.x) - at.x, (m.z ?? s.z) - at.z);
  const side = [d.person, ...riders, ...P.band].filter((id) => alive(P, id) && !combat?.isFighting(id) && (id === d.person || off(id) < AT_HAND));
  if (near < RELIEF_JOIN && side.includes(d.person) && combat) {
    const lead = fighting[0], ally = lead ? allyIn(P, m, lead) : 0;
    let joined = false;
    if (ally && combat.joinAlly) for (const id of side) joined = combat.joinAlly(id, ally) || joined;
    // the men of the place are down, or the raiders were left to themselves: he meets them alone
    if (!joined) {
      const f = lead ? combat.fightOf?.(lead) : 0;
      if (f) combat.disperse?.(f);
      combat.engage([{ faction: 'player', people: side, mounted: riders }, { faction: `house:${m.house ?? 0}`, people: foes }], { at: { x: at.x, z: at.z }, reason: 'relief', yieldAllowed: true });
    }
  } else if (near < 160 && side.length && !side.includes(d.person) && combat?.joinAlly) for (const id of side) if (id !== d.person) combat.joinAlly(id, d.person);
  // he turned away and left them to it
  if (near > 420) {
    m.stage = 'lost';
    P.standing(m.sid, -18, 'you turned back within sight of them');
    P.failed(t, `You left ${s.name} to its fate.`);
  }
}

/** One of those the raiders are fighting: the side he joins. */
function allyIn(P: MissionPorts, m: MissionState, foe: PersonId): PersonId {
  const f = P.combat?.fightOf?.(foe) ?? 0;
  if (!f) return 0;
  for (const p of C.soldiersAt(P.H.sim, m.sid)) if (P.combat?.fightOf?.(p.id) === f) return p.id;
  for (const p of P.H.sim.state.residentsOf(m.sid)) if (p.flags.camp && !m.foes.includes(p.id) && P.combat?.fightOf?.(p.id) === f) return p.id;
  return 0;
}

// ---- the hall ----

const GUARDS: Record<string, number> = { hamlet: 2, village: 3, town: 4, castle: 5, city: 6 };

function throne(P: MissionPorts, t: HeroTask, m: MissionState): void {
  const { H, zone, combat, at } = P;
  const sim = H.sim, d = H.data()!, s = sim.world.settlements[m.sid];
  if (!s || !zone) return;
  const b = sim.state.buildings.get(m.building ?? -1) ?? seatOf(sim, m.sid);
  if (!b) return;
  // it has fallen in the meantime, by whatever hand
  if (!H.foreignHouseOf(m.sid) && !m.siege) { m.stage = 'won'; t.have = 1; H.touch(); P.done(t); return; }
  const dist = Math.hypot(b.x - at.x, b.z - at.z);
  const fighting = !!combat?.isFighting(d.person);
  if (m.stage === 'go') {
    // somebody inside has been paid: the gate he comes to by night is not barred
    if (dist < 400) postern(P, m, s);
    // the castle in a city has a gate of its own, and that one nobody has been paid for
    if (!m.under) keys(P, m, s);
    if (H.day < m.since || dist > HALL_NEAR) return;
    const n = Math.max(2, (GUARDS[s.kind] ?? 3) - (m.did?.bell ? 1 : 0) - (m.did?.ale ? 1 : 0));
    setOut(P, m, s, n);
    const hall = zone.hall?.(b.id, n + 2) ?? null;
    const door = zone.nav?.doorOf?.(b.id);
    const seat = hall?.seat ?? { x: door ? door.x + Math.sin(door.yaw) * 4 : b.x, z: door ? door.z + Math.cos(door.yaw) * 4 : b.z, y: NaN, yaw: door?.yaw ?? 0 };
    const men = standing(P, m.foes);
    const lord = alive(P, m.lord);
    // (a man of the place who is about his own day out in the yard is called in as well, unless he would vanish before one's eyes)
    const absent = (id: PersonId): boolean => { const a = zone.agent(id); return !a || (a.control === 'ai' && Math.hypot(a.x - at.x, a.z - at.z) > SEEN); };
    if (lord && absent(lord.id)) {
      zone.summon?.(lord.id, seat.x, seat.z, seat.yaw, { main: 'none', ...(seat.y === seat.y ? { y: seat.y } : {}) });
      if (hall) zone.command(lord.id, { kind: 'perform', anim: 'sit', seconds: 9999 });
    }
    men.filter((id) => id !== m.lord).forEach((id, i) => {
      if (!absent(id)) return;
      const q = hall?.places[i];
      const a = seat.yaw + (i - 2) * 0.7;
      zone.summon?.(id, q?.x ?? seat.x + Math.sin(a) * 3, q?.z ?? seat.z + Math.cos(a) * 3, q?.yaw ?? seat.yaw, { main: 'spear', off: 'shield_heater', ...(q ? { y: q.y } : {}) });
    });
    const meet = Math.hypot(seat.x - at.x, seat.z - at.z);
    const same = seat.y !== seat.y || Math.abs(at.y - seat.y) < 1.8;
    if (!same || meet > Math.max(HALL_MEET, (hall?.reach ?? 0) * 0.9) || fighting || !combat) return;
    m.stage = 'on';
    m.tries = (m.tries ?? 0) + 1;
    if (lord) { zone.command(lord.id, { kind: 'resume' }); zone.say(lord.id, m.tries > 1 ? 'You again! This time he does not leave!' : 'Who let that man in? Guards! To me!', 4); }
    const band = P.band.filter((id) => { const a = zone.agent(id); return !!a && Math.hypot(a.x - at.x, a.z - at.z) < 14 && !combat.isFighting(id); });
    combat.engage([{ faction: 'player', people: [d.person, ...band] }, { faction: `house:${H.houseOfPerson(m.lord ?? 0)}`, people: men }], { at: { x: seat.x, z: seat.z }, reason: 'throne', yieldAllowed: true, indoors: !!hall });
    H.notify('danger', `${lord ? fullName(lord) : 'The lord'} and ${Math.max(0, men.length - 1)} guards. Beat him and ${s.name} is taken; if it goes ill, get out by the way you came.`);
    H.touch();
    return;
  }
  // on: is he beaten?
  const lord = alive(P, m.lord);
  const beaten = !lord || lord.flags.captive || lord.health.hp < 0.12 || !combat?.isFighting(lord.id);
  if (beaten && dist < HALL_AWAY && (fighting || !lord || !combat?.isFighting(lord.id)) && alive(P, d.person)) {
    if (lord && !lord.flags.captive && lord.health.hp > 0.5 && !fighting && standing(P, m.foes).length > 2) { castOut(P, b.id); away(P, t, m, s, true); return; } // the fight broke off with him whole
    const f = combat?.fightOf?.(d.person);
    if (f) combat?.disperse?.(f);
    if (lord) zone.say(lord.id, 'Enough! Put up your swords. The place is yours.', 5);
    win(P, t, m, s, `${lord ? `${fullName(lord)} is on his knees` : 'Its lord is dead in his own hall'}, and ${s.name} gives up.`);
    return;
  }
  if (!fighting && dist > HALL_AWAY) away(P, t, m, s);
}

/** Its lord and his guards: men of the garrison, so that what he does to them is done. */
function setOut(P: MissionPorts, m: MissionState, s: Settlement, n: number): void {
  const { H } = P, sim = H.sim;
  const house = H.foreignHouseOf(m.sid) || (sim.services.territory?.ownerOf?.(m.sid)?.house ?? 0);
  if (!alive(P, m.lord)) {
    const head = alive(P, sim.state.houses.get(house)?.head);
    const lord = head && head.settlement === m.sid && head.sex === 'm' && !head.flags.captive && head.id !== H.me()?.id ? head : make(P, s, 'knight', m.level + 3, house, 5);
    lord.lvl = Math.max(lord.lvl ?? 1, m.level + 2);
    m.lord = lord.id;
    m.foes = [lord.id];
    H.touch();
  }
  const have = standing(P, m.foes).length - 1;
  if (have < n && (m.tries ?? 0) === 0) {
    const garrison = C.soldiersAt(sim, m.sid).filter((p) => p.sex === 'm' && !m.foes.includes(p.id) && p.career !== 'archer' && !P.combat?.isFighting(p.id))
      .sort((a, b) => b.skills.melee - a.skills.melee).slice(0, n - have);
    for (const p of garrison) { p.lvl = Math.max(p.lvl ?? 1, m.level); m.foes.push(p.id); }
    while (m.foes.length - 1 < n) m.foes.push(make(P, s, 'man_at_arms', m.level, house, 3).id);
    H.touch();
  }
}

let told = '';
function postern(P: MissionPorts, m: MissionState, s: Settlement): void {
  const mil = P.H.sim.services.military as { holdGate?(b: number, open: boolean): void; fortState?(b: number): { gate?: string } | null } | undefined;
  const own = innerGate(P.H.sim, m.sid)?.id;
  for (const b of P.H.sim.state.buildingsAt.get(m.sid) ?? []) {
    if (b.kind !== 'gatehouse' || b.id === own || Math.hypot(b.x - P.at.x, b.z - P.at.z) > 22) continue;
    if (mil?.fortState?.(b.id)?.gate !== 'shut') continue;
    mil.holdGate?.(b.id, true);
    const key = `${m.sid}:${Math.floor(P.H.day)}`;
    if (told !== key) { told = key; P.H.notify('quest', `The wicket in the gate of ${s.name} is off its bar, as you were promised. Quietly now.`); }
  }
}

function sendAway(P: MissionPorts, m: MissionState): void {
  for (const id of m.foes) if (!P.combat?.isFighting(id)) P.zone?.dismiss?.(id);
}

export function win(P: MissionPorts, t: HeroTask, m: MissionState, s: Settlement, text: string): void {
  const { H } = P, sim = H.sim, d = H.data()!;
  m.stage = 'won'; t.have = 1;
  letGo(H, m.sid);
  H.notify('quest', text);
  const mil = sim.services.military as { surrender?(settlement: number): boolean; occupy?(settlement: number, by: number): void } | undefined;
  // before the walls stands a host: the gates are opened to it. Else the place changes hands with its lord
  if (!mil?.surrender?.(m.sid)) { mil?.occupy?.(m.sid, H.houseOfPerson(d.liege)); C.conquered(H, m.sid, !!m.under); }
  if (m.under) d.firstCity = m.sid;
  if (d.nemesis?.sid === m.sid) endNemesis(H, 'The lord you left has lost his own hall to you. He has nobody to send after you now.');
  void s;
  H.touch();
  P.done(t);
}

/** Beaten on the lord's own floor: he is hauled to the door and thrown down before it. */
function castOut(P: MissionPorts, building: number): void {
  const nav = P.zone?.nav, door = nav?.doorOf?.(building);
  if (!nav || !door) return;
  const o = { x: door.x + Math.sin(door.yaw) * 6, z: door.z + Math.cos(door.yaw) * 6 };
  if (nav.walkable(o.x, o.z) || nav.nearestWalkable(o.x, o.z, 12, o)) P.castOut?.(o.x, o.z, Math.atan2(door.x - o.x, door.z - o.z));
}

function away(P: MissionPorts, t: HeroTask, m: MissionState, s: Settlement, thrown = false): void {
  const { H } = P;
  const left = standing(P, m.foes);
  const down = m.foes.length - left.length;
  m.foes = left.length ? left : m.foes;
  m.heart = Math.max(0, (m.heart ?? 1) - HEART_TRY - HEART_MAN * down);
  m.stage = 'go';
  m.since = H.day + LIE_LOW / 24;
  sendAway(P, m);
  if ((m.heart ?? 0) <= 0.3) {
    win(P, t, m, s, `A herald comes out of ${s.name} with the keys on a cushion. They have had enough of you.`);
    return;
  }
  H.touch();
  H.notify('info', `${thrown ? 'They drag you out by the heels and throw you down before the door' : 'You get away'}${down ? `, and ${down} of the guard will not stand again` : ''}. ${(m.heart ?? 1) < 0.55 ? `They sleep badly in ${s.name} now: once more may do it.` : 'Lie low an hour, and try again; they lose heart each time.'}`);
}

/** Given up, failed or paid: those raised for it go their way. */
export function missionEnd(P: Pick<MissionPorts, 'H' | 'zone' | 'combat'>, t: HeroTask): void {
  const m = t.ms;
  if (!m) return;
  const st = P.H.sim.state;
  if (m.kind !== 'relief') letGo(P.H, m.sid);
  for (const id of [...m.foes, ...(m.riders ?? []), ...(m.under?.yard ?? []), ...insidePeople(m)]) {
    const p = st.persons.get(id);
    if (!p || P.combat?.isFighting(id)) continue;
    P.zone?.dismiss?.(id);
    if (p.flags.camp && !p.death) st.forgetPerson(p);
  }
  m.foes = []; m.riders = []; delete m.allies; delete m.keys;
}

/** What is to be done there next, for the task card. */
export function missionHint(H: C.HeroCore, t: HeroTask, at: { x: number; z: number } | null): string | undefined {
  const m = t.ms;
  if (!m) return undefined;
  if (m.kind === 'gates') return gatesHint(H, m, at);
  const first = m.under ? strokeHint(H, m) : undefined;
  if (first) return first;
  if (m.kind === 'relief') return m.stage === 'on' ? 'Ride them down.' : 'There is no time: take a horse.';
  if (m.keys && !m.keys.open) return m.keys.got ? 'E on the inner gate: you have the keys.' : 'The inner gate is locked. The captain before it has the keys on his belt: cut them from it, buy them, or take them off him.';
  return m.stage === 'on' ? 'Beat him, or get out by the way you came.' : 'In by the gate, and to the hall where he sits. The barracks and the keep have arms in them, if you want better ones.';
}

/** Where to go, for the task card. */
export function missionSpot(H: C.HeroCore, t: HeroTask, at: { x: number; z: number } | null = null): { x: number; z: number; label: string } | null {
  const m = t.ms;
  if (!m) return null;
  const s = H.sim.world.settlements[m.sid];
  if (m.kind === 'gates') return gatesSpot(H, m, at);
  const first = m.under ? strokeSpot(H, m, at) : null;
  if (first) return first;
  if (m.kind === 'throne' && m.keys && !m.keys.open) { const g = innerGate(H.sim, m.sid); if (g) return { x: g.x, z: g.z, label: m.keys.got ? 'The inner gate' : 'The captain of the watch, and his keys' }; }
  if (m.kind === 'throne') { const b = seatOf(H.sim, m.sid); if (b) return { x: b.x, z: b.z, label: `The hall of ${s?.name ?? ''}` }; }
  return m.stage === 'on' && m.x !== undefined ? { x: m.x, z: m.z!, label: 'The fight' } : s ? { x: s.x, z: s.z, label: s.name } : null;
}
