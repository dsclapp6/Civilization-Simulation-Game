// Getting in (docs/WAR.md §By the drain, §The keys of the inner gate, §Their armoury):
//
//   gates    a city will not be stormed cheaply. He goes in by the drain under its wall (below.ts), comes up in a street, and makes for
//            the nearest gate from within: past its watch by talk or by steel, the bar lifted, and his own men are in the town.
//   keys     a royal castle in a city has a ring and a gate of its own, and while its lord is wanted it is kept locked. The captain of
//            the watch has the keys on his belt: they can be cut from it, bought from him, or taken off him.
//   beforehand  three small things that make either easier: the rope of the alarm bell, the garrison's horses, a barrel for the watch.
//   raid     every garrison has a room full of arms. While there is fighting, or nobody is looking, it can be broken open: a weapon of a
//            kind he did not have, and whatever else is on the racks.
//
// Sim only, and through the same ports as the other errands (missions.ts).
import { formatMoney } from '../money';
import { pointInPolygon } from '../../core/math';
import { isNight } from '../../core/time';
import type { Settlement } from '../../world/types';
import type { ActionOption } from '../actions';
import type { BuildingState, PersonId } from '../state';
import { fullName } from '../state';
import * as C from './campaign';
import { alive, blank, make, seatOf, standing, win, type MissionPorts, type MissionState } from './missions';
import { xpForTask } from './progress';
import type { HeroTask } from './types';

type Core = C.HeroCore;
type Gate = Pick<BuildingState, 'id' | 'x' | 'z'>;
interface Mil { holdGate?(b: number, open: boolean | 'shut'): void }
const mil = (H: Core): Mil | undefined => H.sim.services.military as Mil | undefined;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** The gate of a royal castle's own ring is this near its great door (m); the gates of the city are farther off. */
const RING = 85;
/** People are set out when he is as near as this; they take him for what he is when he is as near as this by day, and by night. */
const SET_OUT = 115, SEEN = 11, SEEN_DARK = 6.5;
/** How near he must be to a gate to work at it. */
export const AT_GATE = 13;
/** Men who come in when the bar is up, and how far off the first of the garrison are. */
const ALLIES = 9, GARRISON = 30;
/** Days before an armoury that was robbed is worth robbing again. */
export const RACKS_FULL = 24;
const ARMOURIES: ReadonlySet<string> = new Set(['barracks', 'keep_stone', 'great_hall']);

/** Is there a drain under the walls of this place that a man can go up? */
export function drained(s: Settlement | undefined): boolean { return !!s?.walls?.length && s.kind === 'city'; }

const gatesOf = (sim: Core['sim'], sid: number): BuildingState[] => (sim.state.buildingsAt.get(sid) ?? []).filter((b) => b.kind === 'gatehouse' && b.construction >= 1);

/** The gate of the castle inside a city, if it has one: a second wall round the lord's own house. */
export function innerGate(sim: Core['sim'], sid: number): BuildingState | undefined {
  const seat = seatOf(sim, sid), all = gatesOf(sim, sid);
  if (!seat || all.length < 2 || !sim.world.settlements[sid]?.walls) return undefined;
  const g = all.map((b) => ({ b, d: Math.hypot(b.x - seat.x, b.z - seat.z) })).sort((a, b) => a.d - b.d);
  return g[0].d < RING ? g[0].b : undefined;
}
/** The gate in the city's own wall nearest to a point. */
export function outerGate(sim: Core['sim'], sid: number, x: number, z: number): BuildingState | undefined {
  const inner = innerGate(sim, sid)?.id;
  return gatesOf(sim, sid).filter((b) => b.id !== inner).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
}

/** Which way is out through a gate of a place: a unit vector away from `from`. */
function outward(g: Gate, from: { x: number; z: number }): { x: number; z: number } {
  const dx = g.x - from.x, dz = g.z - from.z, l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}
function spot(P: MissionPorts, x: number, z: number): { x: number; z: number } {
  const o = { x, z }, nav = P.zone?.nav;
  if (nav && !nav.walkable(x, z)) nav.nearestWalkable(x, z, 16, o);
  return o;
}
const houseOf = (H: Core, sid: number): number => H.foreignHouseOf(sid) || (H.sim.services.territory?.ownerOf?.(sid)?.house ?? 0);
const dark = (H: Core): boolean => isNight(H.day);

// ---------------------------------------------------------------------------------------------
// In by the drain, out by the gate
// ---------------------------------------------------------------------------------------------

export function gatesTask(H: Core, giver: PersonId, s: Settlement, siege = false): HeroTask | null {
  if (!drained(s) || !outerGate(H.sim, s.id, s.x, s.z)) return null;
  const lv = Math.max(H.levelAt(s.x, s.z), 3);
  return {
    ...blank(H, giver, H.sim.state.persons.get(giver)?.settlement ?? -1), kind: 'great', what: 'gates', ref: s.id, title: `Open the gates of ${s.name} from inside`,
    pence: Math.round(80 + 13 * lv), xp: xpForTask('great', lv), loot: 'great-quest', lootLevel: lv, dueDay: Math.floor(H.day) + 20,
    ms: { kind: 'gates', sid: s.id, level: lv, since: H.day, stage: 'go', foes: [], tries: 0, siege },
  };
}

/** Is he within the walls? */
function within(s: Settlement, x: number, z: number): boolean { return !!s.walls && pointInPolygon(x, z, s.walls); }

/** The gate he is to open: the one nearest to where the drain comes up, and it stays that one. */
function gateFor(H: Core, m: MissionState): BuildingState | undefined {
  const had = m.gate !== undefined ? H.sim.state.buildings.get(m.gate) : undefined;
  if (had) return had;
  const s = H.sim.world.settlements[m.sid], up = H.sim.services.below?.ways?.(m.sid)?.inn ?? s;
  const g = s ? outerGate(H.sim, m.sid, up.x, up.z) : undefined;
  if (g) m.gate = g.id;
  return g;
}

export function gatesSpot(H: Core, m: MissionState, at: { x: number; z: number } | null): { x: number; z: number; label: string } | null {
  const s = H.sim.world.settlements[m.sid];
  if (!s) return null;
  const out = at && Math.hypot(at.x - s.x, at.z - s.z) < s.radius + 500 ? H.sim.services.below?.ways?.(m.sid)?.out : undefined;
  if (m.stage === 'go' && !(at && within(s, at.x, at.z))) return out ? { x: out.x, z: out.z, label: 'The grating in the bank' } : { x: s.x, z: s.z, label: s.name };
  const g = gateFor(H, m);
  return g ? { x: g.x, z: g.z, label: m.stage === 'on' ? 'The fight at the gate' : 'The gate, from inside' } : { x: s.x, z: s.z, label: s.name };
}

/** What there is to do next, for the task card. */
export function gatesHint(H: Core, m: MissionState, at: { x: number; z: number } | null): string {
  const s = H.sim.world.settlements[m.sid];
  if (H.sim.services.below?.inside()) return 'Follow the drain to the ladder at its far end. There are people living down here, and they charge a toll.';
  if (m.stage === 'on') return 'Your men are in. Hold the gate till the garrison breaks.';
  if (!s || !at || !within(s, at.x, at.z)) return 'There is a grating in the bank outside the wall: E on it, and down.';
  return 'The watch stands inside the gate. Talk your way past the sergeant or cut your way past him; then E on the gate lifts the bar. The bell in the church, the stables and the alehouse are worth a visit first.';
}

export function gates(P: MissionPorts, t: HeroTask, m: MissionState): void {
  const { H, zone, combat, at } = P;
  const sim = H.sim, d = H.data()!, s = sim.world.settlements[m.sid];
  if (!s || !zone) return;
  if (!H.foreignHouseOf(m.sid) && !m.siege) { m.stage = 'won'; t.have = 1; H.touch(); P.done(t); return; }
  const g = gateFor(H, m);
  if (!g) return;
  const out = outward(g, s), dist = Math.hypot(g.x - at.x, g.z - at.z), fighting = !!combat?.isFighting(d.person);
  if (m.stage === 'go') {
    if (!within(s, at.x, at.z) || dist > SET_OUT || H.day < m.since) return;
    // the watch at the gate: a sergeant and three
    if (!m.foes.length) {
      const house = houseOf(H, m.sid);
      m.foes.push(make(P, s, 'man_at_arms', m.level + 1, house, 3).id);
      for (let i = 0; i < 3; i++) m.foes.push(make(P, s, 'soldier', m.level, house, 2).id);
      H.touch();
      H.notify('info', `The gate is ahead: a sergeant and three men, and the bar across it behind them.${dark(H) ? ' It is dark, and they are cold.' : ''}`);
    }
    const watch = standing(P, m.foes);
    watch.forEach((id, i) => {
      if (zone.agent(id) || m.passed) return;
      const side = (i - 1.5) * 2.1, back = 6 + (i % 2) * 1.6, q = spot(P, g.x - out.x * back + out.z * side, g.z - out.z * back - out.x * side);
      zone.summon?.(id, q.x, q.z, Math.atan2(-out.x, -out.z), { main: 'spear', off: i ? 'none' : 'shield_heater' });
    });
    if (fighting || m.passed || !combat || !watch.length) return;
    // they know a stranger when they see one, unless he has had a word with the sergeant
    const eye = (dark(H) ? SEEN_DARK : SEEN) * (m.did?.ale ? 0.5 : 1);
    const near = watch.some((id) => { const a = zone.agent(id); return !!a && Math.hypot(a.x - at.x, a.z - at.z) < eye; });
    m.seen = near ? (m.seen ?? 0) + 1 : Math.max(0, (m.seen ?? 0) - 1);
    if (m.seen === 2) { const a = alive(P, m.foes[0]); if (a) zone.say(a.id, 'You there. What do you want at the gate?', 3.5); }
    if (m.seen >= 9) challenge(P, m, 'Nobody comes to the gate at this hour. Take him!');
    return;
  }
  // the bar is up, and his men are in the street
  const foes = standing(P, m.foes), left = foes.filter((id) => combat?.isFighting(id));
  if (!foes.length || (!left.length && dist < 90 && foes.length < m.foes.length * 0.5)) {
    win(P, t, m, s, `The garrison of ${s.name} throws down its arms in the gateway. The city is taken, and hardly a stone of it is broken.`);
    for (const id of m.allies ?? []) if (alive(P, id) && !combat?.isFighting(id)) zone.command(id, { kind: 'resume' });
    return;
  }
  if (!fighting && dist > 140) {
    // he left them to it: they are thrown out again, and the bar goes back
    m.stage = 'go'; m.since = H.day + 2 / 24; m.tries = (m.tries ?? 0) + 1; m.passed = false; m.seen = 0; m.foes = [];
    mil(H)?.holdGate?.(g.id, false);
    H.notify('warn', `Without you your men could not hold the gate of ${s.name}. The bar is down again. Lie low for an hour or two.`);
    H.touch();
  } else if (!fighting && dist < 60 && combat && left.length === 0) join(P, m, s, g);
}

function challenge(P: MissionPorts, m: MissionState, cry: string): void {
  const { H, zone, combat, at } = P;
  const men = standing(P, m.foes).filter((id) => zone?.agent(id) && !combat?.isFighting(id));
  if (!men.length || !combat || !zone) return;
  m.seen = 0; m.passed = false;
  zone.say(men[0], cry, 4);
  combat.engage([{ faction: 'player', people: [H.data()!.person, ...nearBand(P, at, 18)] }, { faction: `house:${houseOf(H, m.sid)}`, people: men }], { at: { x: at.x, z: at.z }, reason: 'gate', yieldAllowed: true });
}
function nearBand(P: MissionPorts, at: { x: number; z: number }, r: number): PersonId[] {
  return P.band.filter((id) => { const a = P.zone?.agent(id); return !!a && Math.hypot(a.x - at.x, a.z - at.z) < r && !P.combat?.isFighting(id); });
}

/** The bar comes up: those who waited outside run in, and the garrison comes down the street to meet them. */
export function liftBar(P: MissionPorts, t: HeroTask): { ok: boolean; message: string } {
  const m = t.ms!, { H, zone, combat } = P, s = H.sim.world.settlements[m.sid], g = gateFor(H, m);
  if (!g || !zone || !combat) return { ok: false, message: 'The bar will not move.' };
  const out = outward(g, s), d = H.data()!, sim = H.sim;
  mil(H)?.holdGate?.(g.id, true);
  m.allies = (m.allies ?? []).filter((id) => alive(P, id));
  const home = sim.world.settlements[d.home] ?? s, own = H.houseOfPerson(d.liege) || H.houseOfPerson(d.person);
  while (m.allies.length < ALLIES) { const i = m.allies.length; m.allies.push(make(P, home, i === 0 ? 'knight' : i % 3 === 2 ? 'archer' : i % 2 ? 'soldier' : 'man_at_arms', Math.max(1, d.level - 1), own, i === 0 ? 4 : 2).id); }
  m.allies.forEach((id, i) => {
    const q = spot(P, g.x + out.x * (9 + Math.floor(i / 3) * 2.2) + out.z * ((i % 3) - 1) * 1.7, g.z + out.z * (9 + Math.floor(i / 3) * 2.2) - out.x * ((i % 3) - 1) * 1.7);
    zone.summon?.(id, q.x, q.z, Math.atan2(-out.x, -out.z), { main: i % 3 === 2 && i ? 'shortbow' : 'sword', off: i % 3 === 2 && i ? 'none' : 'shield_heater' });
  });
  // the garrison: whoever of it is left, up to ten, and never fewer than eight; not so many when no bell calls them, nor so well armed
  // when they come on foot and out of breath
  const most = m.did?.bell ? 6 : 10, least = m.did?.bell ? 5 : 8, lv = Math.max(1, m.level - (m.did?.horses ? 3 : 0));
  const men = C.soldiersAt(sim, m.sid).filter((p) => !combat.isFighting(p.id) && p.id !== d.person && !m.foes.includes(p.id)).slice(0, most).map((p) => { p.lvl = Math.max(p.lvl ?? 1, lv - 1); return p.id; });
  while (men.length < least) men.push(make(P, s, men.length % 4 === 3 ? 'archer' : 'soldier', lv, houseOf(H, m.sid), 2).id);
  men.forEach((id, i) => {
    const q = spot(P, g.x - out.x * (GARRISON + Math.floor(i / 4) * 2.4) + out.z * ((i % 4) - 1.5) * 1.8, g.z - out.z * (GARRISON + Math.floor(i / 4) * 2.4) - out.x * ((i % 4) - 1.5) * 1.8);
    zone.summon?.(id, q.x, q.z, Math.atan2(out.x, out.z), { main: 'spear', off: 'shield_heater' });
  });
  m.foes = [...standing(P, m.foes), ...men];
  m.stage = 'on';
  join(P, m, s, g);
  H.notify('danger', `The bar is up and the gate of ${s.name} swings open. Your men are through it! The garrison is coming down the street.`);
  H.touch();
  return { ok: true, message: 'It takes your whole back. Then it is up, and out of its irons, and the gate begins to move.' };
}

function join(P: MissionPorts, m: MissionState, s: Settlement, g: Gate): void {
  const { H, combat, zone, at } = P, d = H.data()!;
  const free = (id: PersonId): boolean => !combat?.isFighting(id) && !!zone?.agent(id);
  const f = combat?.fightOf?.(d.person) ?? 0;
  if (f) combat?.disperse?.(f);
  const ours = (m.allies ?? []).filter((id) => alive(P, id) && free(id)), foes = standing(P, m.foes).filter(free);
  if (!foes.length) return;
  void s;
  combat?.engage([{ faction: 'player', people: [d.person, ...nearBand(P, at, 45), ...ours] }, { faction: `house:${houseOf(H, m.sid)}`, people: foes }], { at: { x: g.x, z: g.z }, reason: 'gates', yieldAllowed: true });
}

// ---------------------------------------------------------------------------------------------
// The keys of the inner gate
// ---------------------------------------------------------------------------------------------

export interface KeyState { who: PersonId; men: PersonId[]; got?: boolean; open?: boolean; tries?: number }

export const keysPrice = (level: number): number => 60 + 9 * level;

/** The castle's own gate is kept locked while he wants its lord. True while he has still to see about the keys. */
export function keys(P: MissionPorts, m: MissionState, s: Settlement): boolean {
  const { H, zone, combat, at } = P, sim = H.sim;
  const g = innerGate(sim, m.sid);
  if (!g || !zone) return false;
  const dist = Math.hypot(g.x - at.x, g.z - at.z);
  if (dist > 420) return false;
  const k = m.keys;
  mil(H)?.holdGate?.(g.id, k?.open ? true : 'shut');
  if (k?.open) return false;
  const seat = seatOf(sim, m.sid)!, out = outward(g, seat);
  if (!k) {
    if (dist > SET_OUT) return true;
    const house = houseOf(H, m.sid);
    m.keys = { who: make(P, s, 'man_at_arms', m.level + 1, house, 3).id, men: [make(P, s, 'soldier', m.level, house, 2).id, make(P, s, 'soldier', m.level, house, 2).id] };
    H.notify('quest', `The castle in ${s.name} has a wall of its own, and its gate is locked. ${fullName(alive(P, m.keys.who)!)}, the captain of the watch, stands before it with the keys on his belt. They can be cut from it, bought, or taken.`);
    H.touch();
    return true;
  }
  if (k.got) return true;
  if (dist < SET_OUT) [k.who, ...k.men].forEach((id, i) => {
    if (zone.agent(id) || !standing(P, [id]).length) return;
    const side = i === 0 ? 0 : i === 1 ? -3.4 : 3.4, far = i === 0 ? 13 : 8, q = spot(P, g.x + out.x * far + out.z * side, g.z + out.z * far - out.x * side);
    zone.summon?.(id, q.x, q.z, Math.atan2(out.x, out.z), { main: i ? 'spear' : 'none', off: 'none' });
  });
  // down: the ring is there for the taking
  if (!standing(P, [k.who]).length && !combat?.isFighting(k.who)) {
    k.got = true;
    H.notify('quest', 'You take the ring of keys from the captain\'s belt. The inner gate is yours to open.');
    H.touch();
  }
  return true;
}

/** Chances out of one: at his belt, and with the sergeant at the gate. */
export function cutOdds(P: MissionPorts, m: MissionState): { p: number; behind: boolean } {
  const { H, zone, at } = P, d = H.data()!, me = H.me(), k = m.keys, who = alive(P, k?.who), a = who ? zone?.agent(who.id) : null;
  let behind = false;
  if (a && a.yaw !== undefined) { const dx = at.x - a.x, dz = at.z - a.z, l = Math.hypot(dx, dz) || 1; behind = (dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) / l < -0.25; }
  const p = 0.3 + (behind ? 0.24 : 0) + (dark(H) ? 0.12 : 0) + (d.cls === 'thief' ? 0.26 : 0) + (me?.might?.stealth ?? 0) * 0.4 + (m.did?.ale ? 0.18 : 0) + (d.level - (who?.lvl ?? 1)) * 0.02 - (k?.tries ?? 0) * 0.12;
  return { p: clamp(p, 0.08, 0.94), behind };
}
export function wordOdds(H: Core, m: MissionState): number {
  const d = H.data()!;
  return clamp(0.32 + d.renown / 320 + (dark(H) ? 0.16 : 0) + (d.cls === 'thief' ? 0.12 : 0) + (m.did?.ale ? 0.2 : 0) - (m.words ?? 0) * 0.3, 0.06, 0.88);
}
const pct = (p: number): string => `${Math.round(p * 100)} in 100`;

// ---- beforehand ----

const BEFOREHAND: ReadonlyArray<{ id: 'bell' | 'horses' | 'ale'; at: readonly string[]; label: string; preview: string; seconds: number; pence: number; done: string }> = [
  { id: 'bell', at: ['church', 'cathedral'], label: 'Cut the rope of the alarm bell', preview: 'Fewer will come when it matters', seconds: 4, pence: 0, done: 'The rope comes down on your head, all sixty feet of it. Nobody will ring that tonight.' },
  { id: 'horses', at: ['stable'], label: 'Turn the garrison\'s horses loose', preview: 'They will come on foot, and out of breath', seconds: 3, pence: 0, done: 'You open the doors and say a rude word to the first of them. The rest follow, as horses do.' },
  { id: 'ale', at: ['alehouse', 'tavern', 'brewhouse'], label: 'Send the watch a barrel (360 coins)', preview: 'They will see less, and believe more', seconds: 1.5, pence: 45, done: '"With the compliments of the lord mayor," you say. Nobody has ever asked a barrel a question.' },
];

type Opt = Pick<ActionOption, 'id' | 'label' | 'target'> & Partial<ActionOption>;

/** What can be done with this person or this building for the errands under way. */
export function insideOptions(P: MissionPorts, tasks: readonly HeroTask[], target: { kind: string; id: number }): Opt[] {
  const out: Opt[] = [], { H, combat } = P, tg = target as Opt['target'];
  const me = H.me(), busy = !!me && !!combat?.isFighting(me.id);
  for (const t of tasks) {
    const m = t.ms;
    if (!m || t.state !== 'active') continue;
    const data = { task: t.id };
    if ((m.kind === 'throne' || m.kind === 'gates') && m.stage === 'go' && target.kind === 'building') {
      const b = H.sim.state.buildings.get(target.id);
      for (const j of b && b.settlement === m.sid ? BEFOREHAND : []) {
        // (the garrison's horses are no matter to a man on his way to one hall)
        if (m.did?.[j.id] || !j.at.includes(b!.kind) || (j.id === 'horses' && m.kind !== 'gates')) continue;
        out.push({ id: `hero.in.${j.id}`, label: j.label, target: tg, seconds: j.seconds, anim: 'kneel', range: 14, priority: 88, enabled: !busy && (me?.money ?? 0) >= j.pence, reason: busy ? 'Not with steel out.' : `It costs ${formatMoney(j.pence)}.`, preview: j.preview, data });
      }
    }
    if (m.kind === 'throne' && m.keys && !m.keys.open) {
      const k = m.keys;
      if (target.kind === 'person' && target.id === k.who && !k.got && !busy && standing(P, [k.who]).length) {
        const o = cutOdds(P, m), price = keysPrice(m.level);
        out.push({ id: 'hero.in.cut', label: 'Cut the keys from his belt', target: tg, seconds: 2.2, anim: 'kneel', range: 2.4, priority: 97, preview: `${o.behind ? 'His back is turned: ' : 'From behind it goes better: '}${pct(o.p)}`, data });
        out.push({ id: 'hero.in.buy', label: `Buy the keys (${formatMoney(price)})`, target: tg, range: 3.5, priority: 96, enabled: (me?.money ?? 0) >= price, reason: 'You do not have it on you.', preview: 'He has two daughters to marry', data });
        out.push({ id: 'hero.in.take', label: 'Take them off him', target: tg, range: 6, priority: 95, preview: 'He and two more', data });
      }
      if (target.kind === 'building' && target.id === innerGate(H.sim, m.sid)?.id) {
        out.push({ id: 'hero.in.unlock', label: 'Unlock the inner gate', target: tg, seconds: 2.4, anim: 'kneel', range: AT_GATE, priority: 98, enabled: !!k.got && !busy, reason: k.got ? 'Not with steel out.' : 'It is locked. The captain of the watch has the keys.', data });
      }
    }
    if (m.kind === 'gates' && m.stage === 'go') {
      const s = H.sim.world.settlements[m.sid];
      if (target.kind === 'person' && target.id === m.foes[0] && !busy && !m.passed && standing(P, [target.id]).length) {
        out.push({ id: 'hero.in.word', label: '"We are the relief. Go and get warm."', target: tg, range: 5, priority: 97, preview: `${pct(wordOdds(H, m))}${dark(H) ? ', in the dark' : ''}`, data });
        out.push({ id: 'hero.in.fight', label: 'Go for him', target: tg, range: 7, priority: 95, preview: 'A sergeant and three', data });
      }
      if (target.kind === 'building' && target.id === m.gate && within(s, P.at.x, P.at.z)) {
        const guarded = !m.passed && standing(P, m.foes).some((id) => { const a = P.zone?.agent(id); return !!a && Math.hypot(a.x - P.at.x, a.z - P.at.z) < 22; });
        out.push({ id: 'hero.in.bar', label: 'Lift the bar', target: tg, seconds: 4.5, anim: 'kneel', range: AT_GATE, priority: 98, enabled: !busy && !guarded, reason: busy ? 'Not with steel out.' : 'The watch is standing in front of it.', preview: 'Your men are waiting outside', data });
      }
    }
  }
  return out;
}

export function insideAct(P: MissionPorts, t: HeroTask, id: string): { ok: boolean; message?: string; reason?: string } {
  const m = t.ms!, { H, zone, combat, at } = P, rng = H.sim.rng('hero.inside'), k = m.keys, me = H.me();
  if (!zone || !combat || !me) return { ok: false };
  const setOn = (cry: string): void => {
    const men = standing(P, [k!.who, ...k!.men]).filter((q) => zone.agent(q) && !combat.isFighting(q));
    zone.say(k!.who, cry, 4);
    if (men.length) combat.engage([{ faction: 'player', people: [me.id, ...nearBand(P, at, 18)] }, { faction: `house:${houseOf(H, m.sid)}`, people: men }], { at: { x: at.x, z: at.z }, reason: 'keys', yieldAllowed: true });
  };
  switch (id) {
    case 'hero.in.cut': {
      if (!k || k.got) return { ok: false };
      if (rng.chance(cutOdds(P, m).p)) { k.got = true; H.touch(); return { ok: true, message: 'The ring is in your sleeve, and he is still telling you about his knee.' }; }
      k.tries = (k.tries ?? 0) + 1;
      setOn('My keys! Hold him!');
      H.touch();
      return { ok: false, message: 'They ring. Of course they ring: they are keys.' };
    }
    case 'hero.in.buy': {
      const price = keysPrice(m.level);
      if (!k || k.got || me.money < price) return { ok: false, reason: 'You do not have it on you.' };
      me.money -= price; k.got = true;
      H.sim.state.touch(me); H.touch();
      zone.say(k.who, 'I never saw you. I lost them. I am always losing them.', 5);
      return { ok: true, message: 'He looks at the silver, and at the sky, and unhooks the ring.' };
    }
    case 'hero.in.take': { if (!k) return { ok: false }; setOn('Watch! To me!'); return { ok: true }; }
    case 'hero.in.unlock': {
      const g = innerGate(H.sim, m.sid);
      if (!k?.got || !g) return { ok: false, reason: 'It is locked.' };
      k.open = true;
      mil(H)?.holdGate?.(g.id, true);
      H.touch();
      return { ok: true, message: 'The fourth key turns. The inner gate is open, and beyond it is the court, and the great door.' };
    }
    case 'hero.in.word': {
      const ok = rng.chance(wordOdds(H, m));
      m.words = (m.words ?? 0) + 1;
      if (!ok) { challenge(P, m, 'The relief is my brother in law. You are not my brother in law. Take him!'); return { ok: false, message: 'He looks at your boots.' }; }
      m.passed = true;
      zone.say(m.foes[0], 'About time! There is soup, is there?', 4);
      // off to the fire, all four
      const s = H.sim.world.settlements[m.sid];
      standing(P, m.foes).forEach((q, i) => zone.command(q, { kind: 'goto', x: at.x + (s.x - at.x) * 0.45 + i * 1.5, z: at.z + (s.z - at.z) * 0.45 }));
      H.touch();
      return { ok: true, message: 'They go off down the street, rubbing their hands. The gate is yours.' };
    }
    case 'hero.in.bell': case 'hero.in.horses': case 'hero.in.ale': {
      const j = BEFOREHAND.find((x) => `hero.in.${x.id}` === id)!;
      if (m.did?.[j.id] || me.money < j.pence) return { ok: false };
      me.money -= j.pence;
      (m.did ??= {})[j.id] = true;
      H.gainXp(12 + m.level * 3, 'made ready');
      H.sim.state.touch(me); H.touch();
      return { ok: true, message: j.done };
    }
    case 'hero.in.fight': challenge(P, m, 'To arms! At the gate!'); return { ok: true };
    case 'hero.in.bar': return liftBar(P, t);
    default: return { ok: false };
  }
}

/** Everybody raised for a way in, to be let go with the task. */
export const insidePeople = (m: MissionState): PersonId[] => [...(m.allies ?? []), ...(m.keys ? [m.keys.who, ...m.keys.men] : [])];

/** The gates go back to what the hour asks of them. */
export function letGo(H: Core, sid: number): void { for (const b of gatesOf(H.sim, sid)) mil(H)?.holdGate?.(b.id, false); }

// ---------------------------------------------------------------------------------------------
// Their armoury
// ---------------------------------------------------------------------------------------------

/** May the racks in this building be broken open now? null: there are none, or they are his own side's. */
export function rackState(H: Core, b: { kind: string; settlement: number; construction: number }, raided: Record<number, number> | undefined): { ready: boolean; why?: string } | null {
  if (!ARMOURIES.has(b.kind) || b.construction < 1 || !H.foreignHouseOf(b.settlement)) return null;
  const last = raided?.[b.settlement];
  return last !== undefined && H.day - last < RACKS_FULL ? { ready: false, why: 'The racks are bare. You have been here before.' } : { ready: true };
}
