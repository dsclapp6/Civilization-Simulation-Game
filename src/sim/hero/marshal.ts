// The war map (docs/WAR.md §The war map): a commander sends hosts he does not ride with. It opens the day his captain gives him the
// command of a battle in the tale (the ford, act IV), or at `COMMAND_LEVEL` without it. From then on he can call out the men of the
// lands on his side (his lord's seat, his own places, those sworn to come to him, and the lords of the march once he is their captain),
// and send each host somewhere: to storm a place, to sit down before it, to burn it, to stand guard, or home. They are real hosts of
// the military module, on the road like anybody's: `Army.by` keeps the module's own generals from giving them other orders. What
// comes of it is told him when it happens. A place taken by a host he sent is his lord's; one he rode to himself counts for him.
// State in HeroSave.marshal.
import { dist } from '../../core/math';
import { militaryContext } from '../military';
import { addMan, giveOrder, removeMen } from '../military/armies';
import { armyPowerRough } from '../military/campaign';
import { fortBonus } from '../military/siege';
import type { Mil } from '../military/store';
import type { Army, MilitaryRuntime } from '../military/types';
import { formatMoney } from '../money';
import { fullName, type HouseId } from '../state';
import { killPerson } from '../succession';
import * as C from './campaign';
import type { HeroCore } from './campaign';
import { COMMAND_LEVEL } from './progress';
import { chapterIndex } from './story';
import { firstCity } from './stroke';
import { styled } from './tide';
import { treatyWith } from './treaties';
import { ownLord } from './usurp';

/** A second host, and a third. */
const SECOND = 16, THIRD = 22;
/** A host under orders goes this much faster than one with a baggage train. */
const PACE = 5;
/** Days a host serves before it goes home by itself, and days its people want before they are called again. */
const SERVE = 16, REST = 5;
/** Bread for the road: pence a man. */
const BREAD = 0.25;
/** A captain who has less hope than this does not throw men at a wall: he sits down before it and sends word. */
const RECKLESS = 0.5;

export type OrderKind = 'storm' | 'siege' | 'raid' | 'guard' | 'home';
export type Side = 'own' | 'ally' | 'neutral' | 'foe';
export interface MarshalOrder {
  army: number; src: string; from: number; house: HouseId;
  kind: OrderKind | 'wait'; sid: number;
  day: number; called: number; men: number;
  /** It has gone at the walls; it has been told to in spite of the odds; word of where it is has been sent. */
  struck?: boolean; sure?: boolean; told?: boolean; raided?: boolean;
}
export interface MarshalWord { day: number; text: string; sid: number; good?: boolean }
export interface MarshalSave {
  orders: MarshalOrder[];
  word: MarshalWord[];
  /** Day each source may be called again. */
  rest: Record<string, number>;
  /** Hosts called and sent so far (the tale asks), and whether he was told that he has the command. */
  called: number; sent: number; told?: boolean;
  /** The Houses about him that stand with his lord and against him, drawn up when the command came to him; and the day the others move again. */
  camps?: { friend: HouseId[]; foe: HouseId[]; next: number };
  /** The wars his lord is in, as he last heard of them. */
  wars?: Array<{ id: number; foe: HouseId }>;
}
export interface MarshalHost extends HeroCore {
  sideOf(sid: number): 'foe' | 'friend' | null;
  /** The host he rides with now (app/campaign.ts), or 0. */
  riding(): number;
  /** Why no word can go out from where he is, or null. */
  held(): string | null;
}

export interface SourceView { key: string; sid: number; house: HouseId; name: string; who: string; men: number; cost: number; why: string | null }
export interface HostView {
  id: number; name: string; captain: string; men: number; sent: number; x: number; z: number; tx?: number; tz?: number; sid: number; kind: MarshalOrder['kind'];
  doing: string; days: number; left: number; morale: number; riding: boolean; canRide: string | null; fighting: boolean;
  troops: Record<string, number>;
}
export interface OtherHost { id: number; x: number; z: number; tx?: number; tz?: number; side: Side; men: number; who: string; doing: string }
export interface PowerView { house: HouseId; name: string; side: Side; places: number; men: number; x: number; z: number }
export interface PlaceSide { sid: number; side: Side }
export interface CommandView {
  open: boolean; why: string; rank: string; max: number; held: string | null;
  hosts: HostView[]; sources: SourceView[]; others: OtherHost[]; places: PlaceSide[]; powers: PowerView[];
  threats: Array<{ sid: number; by: string; days: number; guarded: boolean }>;
  word: MarshalWord[];
}
export interface TargetCard {
  sid: number; side: Side; lord: string; within: number; walls: string; note: string;
  /** For the host chosen: the days there, and how it would go. */
  days: number; odds: string; hope: number;
  orders: Array<{ kind: OrderKind; label: string; hint: string; why: string | null }>;
}
type Result = { ok: boolean; reason?: string; message?: string };

const milOf = (H: HeroCore): MilitaryRuntime | undefined => H.sim.services.military as MilitaryRuntime | undefined;
const ctx = (H: HeroCore): Mil | null => { try { return milOf(H) ? militaryContext(H.sim) : null; } catch { return null; } };

export function marshalSave(H: HeroCore): MarshalSave | null {
  const d = H.data();
  return d ? d.marshal ??= { orders: [], word: [], rest: {}, called: 0, sent: 0 } : null;
}

/** Has the tale put a host in his hands (the captain's word before the ford)? */
export function talesWord(H: HeroCore): boolean {
  const S = H.data()?.story;
  if (!S) return false;
  const at = chapterIndex('ford');
  return S.chId === '#done' || S.ch > at || (S.ch === at && (S.step ?? 0) >= 1);
}
/** Captain of the March: the other lords' hosts answer him too. */
export function ofTheMarch(H: HeroCore): boolean {
  const S = H.data()?.story, at = chapterIndex('captain');
  return !!S && (S.chId === '#done' || S.ch > at || (S.ch === at && (S.step ?? 0) >= 3));
}

export function commands(H: HeroCore): boolean { const d = H.data(); return !!d && (d.level >= COMMAND_LEVEL || talesWord(H)); }
export function commandWhy(): string { return `Nobody gives you a host yet. It comes at level ${COMMAND_LEVEL}, or when the captain gives you the command before the battle at the ford (Act IV).`; }
export function maxHosts(H: HeroCore): number { const l = H.data()?.level ?? 1; return 1 + (l >= SECOND ? 1 : 0) + (l >= THIRD ? 1 : 0) + (ofTheMarch(H) ? 1 : 0); }

function tell(H: HeroCore, kind: 'info' | 'gain' | 'danger' | 'quest' | 'loss', text: string, sid: number): void {
  const m = marshalSave(H);
  if (!m) return;
  m.word.unshift({ day: H.day, text, sid, ...(kind === 'gain' || kind === 'quest' ? { good: true } : {}) });
  m.word.length = Math.min(m.word.length, 14);
  H.notify(kind, text);
  H.touch();
}

const nameOf = (H: HeroCore, sid: number): string => H.sim.world.settlements[sid]?.name ?? 'the place';

// ---------------------------------------------------------------------------------------------
// Whose side everybody is on
// ---------------------------------------------------------------------------------------------

const liegeHouse = (H: HeroCore): HouseId => H.houseOfPerson(H.data()?.liege ?? 0);
/** Lords of the march on his lord's side, and against it; how far about home one looks for them (m); days between two moves of the others. */
const FRIENDS = 4, FOES = 3, ROUND = 6500, MOVES: readonly [number, number] = [5, 9], WARNING: readonly [number, number] = [2.5, 4];

/** The march takes sides: a dozen lords about, some with his lord and some against him (his rival of the tale first), the rest at peace with both. */
export function camps(H: HeroCore): NonNullable<MarshalSave['camps']> {
  const m = marshalSave(H), M = ctx(H), d = H.data(), me = H.me();
  if (!m || !M || !d || !me) return { friend: [], foe: [], next: Infinity };
  if (m.camps) return m.camps;
  const w = H.sim.world, home = w.settlements[d.home], lh = liegeHouse(H), S = d.story, rng = H.sim.rng('hero.marshal');
  const court = M.realm.holderOf(S?.places?.court ?? -1), rival = S && !S.flags?.rivalFallen ? M.realm.holderOf(S.places?.rivalSeat ?? -1) : 0;
  const near = new Map<HouseId, number>();
  for (const s of w.settlements) {
    const h = M.realm.lordHouse(s.id), far = home ? dist(s.x, s.z, home.x, home.z) : 0;
    if (!h || h === lh || h === me.house || h === court || h === rival || far > ROUND || s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery') continue;
    if (lh && M.realm.root(h) === M.realm.root(lh)) continue;
    near.set(h, Math.min(near.get(h) ?? Infinity, far));
  }
  const list = [...near.entries()].sort((a, b) => a[1] - b[1]).slice(0, 12).map(([h]) => h);
  const c: NonNullable<MarshalSave['camps']> = { friend: [], foe: rival && rival !== lh ? [rival] : [], next: H.day + rng.range(MOVES[0], MOVES[1]) };
  // the nearest first, a friend and a foe by turns as the lot falls, so that he has some of each within reach
  for (const h of list) {
    const f = c.friend.length < FRIENDS, e = c.foe.length < FOES + 1;
    if ((!f && !e) || rng.next() < 0.25) continue;
    (f && (!e || rng.next() < 0.5) ? c.friend : c.foe).push(h);
  }
  m.camps = c;
  H.touch();
  return c;
}
const against = (H: HeroCore, h: HouseId): void => { const c = camps(H); c.friend = c.friend.filter((q) => q !== h); if (h && !c.foe.includes(h)) c.foe.push(h); };

/** One of the other side gathers men against a place of ours: the plan is the tide's (tide.ts), which tells of it and lets it fall. */
function stir(H: MarshalHost, M: Mil): void {
  const d = H.data(), c = camps(H), t = d?.tide, w = H.sim.world;
  if (!d || !t || t.plan || H.day < c.next) return;
  const rng = H.sim.rng('hero.marshal');
  c.next = H.day + rng.range(MOVES[0], MOVES[1]);
  let best: { house: HouseId; from: HouseId; sid: number } | null = null, bs = Infinity;
  for (const s of w.settlements) {
    const from = M.realm.holderOf(s.id);
    if (!from || s.id === d.home || (d.held ?? []).includes(s.id) || sideOfPlace(H, s.id) !== 'ally' || taleKeeps(H, s.id)) continue;
    for (const q of w.settlements) {
      const h = M.realm.holderOf(q.id), head = M.state.persons.get(M.state.houses.get(h)?.head ?? 0);
      if (!c.foe.includes(h) || !head || head.death) continue;
      const far = dist(s.x, s.z, q.x, q.z) * rng.range(0.6, 1.4);
      if (far < bs) { bs = far; best = { house: h, from, sid: s.id }; }
    }
  }
  if (!best || bs > 7000) return;
  t.plan = { house: best.house, from: best.from, sids: [best.sid], day: H.day + rng.range(WARNING[0], WARNING[1]) };
  tell(H, 'danger', `${styled(H, best.house)} is gathering men, and means to have ${nameOf(H, best.sid)}. A host sent to guard it can hold it (C).`, best.sid);
}

/** The Houses on the other side of the wars his lord is in. */
function facing(H: HeroCore, lh: HouseId): HouseId[] {
  return (H.sim.services.politics?.warsOf(lh) ?? []).flatMap((w) => (w.attackers.includes(lh) ? w.defenders : w.attackers));
}

/** A war his lord is drawn into, or out of: the map changes colour, so he is told why. */
function heralds(H: HeroCore, m: MarshalSave): void {
  const d = H.data(), lh = liegeHouse(H);
  if (!d || !lh) return;
  const now = H.sim.services.politics?.warsOf(lh) ?? [], old = m.wars;
  m.wars = now.map((w) => ({ id: w.id, foe: w.attackers.includes(lh) ? w.defenders[0] : w.attackers[0] }));
  if (!old) return;
  for (const w of now) {
    if (old.some((q) => q.id === w.id)) continue;
    const them = w.attackers.includes(lh) ? w.defenders : w.attackers;
    tell(H, 'loss', `It is war with ${styled(H, them[0])}${them.length > 1 ? `, and ${them.length - 1} more ${them.length === 2 ? 'lord' : 'lords'} with him` : ''}. Their lands are red on your map now.`, d.home);
  }
  for (const q of old) if (!now.some((w) => w.id === q.id)) tell(H, 'gain', `There is peace with ${styled(H, q.foe)}.`, d.home);
}

export function sideOfPlace(H: MarshalHost, sid: number): Side {
  const d = H.data(), me = H.me(), M = ctx(H);
  if (!d || !me) return 'neutral';
  const h = M?.realm.holderOf(sid) ?? 0;
  if ((d.held ?? []).includes(sid) || (h && h === me.house && (ownLord(H) || !!d.held?.length))) return 'own';
  const lh = liegeHouse(H);
  // (a war in the open, and an enmity of the tale, weigh more than an old oath between the two)
  if (sid !== d.home && h && h !== lh && (d.marshal?.camps?.foe.includes(h) || (lh && facing(H, lh).includes(h)))) return treatyWith(H, sid) ? 'neutral' : 'foe';
  if (sid === d.home || (h && lh && (h === lh || M?.realm.chain(h).includes(lh) || M?.realm.chain(lh).includes(h)))) return 'ally';
  const t = treatyWith(H, sid);
  if (t && t.kind !== 'passage') return 'ally';
  if (h && lh && M?.realm.hostile(lh, h)) return 'foe';
  // (what the place itself thinks of him: no friend of his lord is his friend while it rides at him)
  const s = H.sideOf(sid);
  if (s === 'foe') return 'foe';
  return s === 'friend' || (h && d.marshal?.camps?.friend.includes(h)) ? 'ally' : 'neutral';
}

/** The side a host is on: his own, one of his lord's or his friends', a foe's, or neither. */
function sideOfHost(H: MarshalHost, M: Mil, a: Army): Side {
  const lh = liegeHouse(H), me = H.me();
  if (a.by) return 'own';
  if (a.house === lh || a.house === me?.house) return 'ally';
  if (lh && facing(H, lh).includes(a.house)) return 'foe';
  if (lh && (M.realm.chain(lh).includes(a.house) || M.realm.chain(a.house).includes(lh))) return 'ally';
  const c = H.data()?.marshal?.camps;
  if ((lh && M.realm.hostile(lh, a.house)) || c?.foe.includes(a.house)) return 'foe';
  if (c?.friend.includes(a.house)) return 'ally';
  const st = lh ? H.sim.services.politics?.stance(lh, a.house) : undefined;
  return st === 'alliance' || st === 'kin' ? 'ally' : 'neutral';
}

// ---------------------------------------------------------------------------------------------
// The men who can be called
// ---------------------------------------------------------------------------------------------

const KIND_MEN: Record<string, number> = { hamlet: 4, village: 8, town: 18, castle: 22, city: 28 };

export function sources(H: MarshalHost): SourceView[] {
  const d = H.data(), M = ctx(H), m = marshalSave(H), me = H.me(), w = H.sim.world;
  if (!d || !M || !m || !me) return [];
  const out: SourceView[] = [];
  const add = (key: string, house: HouseId, sid: number, name: string, who: string, share: number): void => {
    const s = w.settlements[sid];
    if (!s || !house || out.some((q) => q.house === house)) return;
    const men = Math.max(14, Math.min(96, Math.round((12 + d.level * 1.3 + (KIND_MEN[s.kind] ?? 8)) * share)));
    const cost = Math.round(men * BREAD), rest = Math.ceil((m.rest[key] ?? 0) - H.day);
    const why = m.orders.some((o) => o.src === key) ? 'They are in the field already.'
      : M.allArmies().some((a) => a.house === house && a.reason !== 'sally' && a.engaged) ? 'They are fighting.'
        : rest > 0 ? `Home from the last war. In ${rest} ${rest === 1 ? 'day' : 'days'}.`
          : me.money < cost ? `Bread for the road costs ${formatMoney(cost)}.` : null;
    out.push({ key, sid, house, name, who, men, cost, why });
  };
  const alone = ownLord(H), lh = liegeHouse(H), held = C.heldPlaces(H), places = held.length;
  if (alone) add('own', me.house, d.home, nameOf(H, d.home), 'your own men', 1.1 + places * 0.12);
  else {
    if (lh) add('lord', lh, d.home, nameOf(H, d.home), 'your lord\'s men', 1);
    if (places) add('own', me.house, held[0], nameOf(H, held[0]), places > 1 ? `your own men, from ${places} places` : 'your own men', 0.7 + places * 0.15);
  }
  for (const t of d.treaties ?? []) if (t.kind === 'aid') add(`aid${t.sid}`, M.realm.holderOf(t.sid), t.sid, nameOf(H, t.sid), 'sworn to come to you', 0.7);
  if (ofTheMarch(H) && lh) {
    const root = M.realm.root(lh), friend = camps(H).friend, home = w.settlements[d.home], near: Array<{ house: HouseId; sid: number; d: number }> = [];
    for (const s of w.settlements) {
      const h = M.realm.lordHouse(s.id);
      if (!h || h === lh || h === me.house || (M.realm.root(h) !== root && !friend.includes(h)) || M.realm.hostile(lh, h) || near.some((q) => q.house === h)) continue;
      near.push({ house: h, sid: s.id, d: home ? dist(s.x, s.z, home.x, home.z) : 0 });
    }
    near.sort((a, b) => a.d - b.d);
    for (const q of near.slice(0, 5)) add(`march${q.house}`, q.house, q.sid, nameOf(H, q.sid), styled(H, q.house), 0.7);
  }
  return out;
}

/** The trumpets: the men of a land come in, and stand before its gate for his word. */
export function muster(H: MarshalHost, key: string): Result {
  const M = ctx(H), mil = milOf(H), m = marshalSave(H), me = H.me(), d = H.data();
  if (!M || !mil || !m || !me || !d) return { ok: false, reason: 'There is no war in this world' };
  if (!commands(H)) return { ok: false, reason: commandWhy() };
  const no = H.held();
  if (no) return { ok: false, reason: no };
  if (m.orders.length >= maxHosts(H)) return { ok: false, reason: `You command ${m.orders.length === 1 ? 'one host' : `${m.orders.length} hosts`}, and no captain can mind more. Send one home first.` };
  const s = sources(H).find((q) => q.key === key);
  if (!s) return { ok: false, reason: 'Nobody there answers to you' };
  if (s.why) return { ok: false, reason: s.why };
  const id = mil.raiseArmy(s.house, 'war', { at: s.sid, vassals: false, retinueOnly: false, fraction: 0.3 });
  const a = id ? M.army(id) : undefined;
  // (a House with nobody to spare still finds a few: the lads who drill, and whoever wants the bread)
  if (!a) return { ok: false, reason: `There is nobody left at ${s.name} who can hold a spear.` };
  if (a.men.length > s.men) {
    // the last of them, the levy, are not wanted
    removeMen(M, a, new Set(a.men.filter((q) => q !== a.commander && q !== me.id).slice(s.men - 1)));
  } else if (a.men.length < s.men) {
    const n = s.men - a.men.length, archer = Math.round(n * 0.28), man_at_arms = Math.round(n * 0.18), knight = n >= 12 ? Math.max(1, Math.round(n * 0.05)) : 0;
    mil.reinforce?.(a.id, { levy: n - archer - man_at_arms - knight, archer, man_at_arms, knight });
  }
  C.seasoned(H.sim, a.men);
  a.by = me.id; a.pace = PACE; a.readyDay = H.day + 0.08; a.morale = 0.85; a.supplies = a.men.length * SERVE;
  me.money -= s.cost; H.sim.state.touch(me);
  m.orders.push({ army: a.id, src: key, from: s.sid, house: s.house, kind: 'wait', sid: s.sid, day: H.day, called: H.day, men: a.men.length });
  m.called++;
  M.touch();
  tell(H, 'info', `${a.men.length} men of ${s.name} come out to the trumpets, and wait for your word.`, s.sid);
  H.sim.requestSave?.('muster');
  return { ok: true, message: `${a.men.length} men, before ${s.name}. Where to?` };
}

// ---------------------------------------------------------------------------------------------
// Where they may go
// ---------------------------------------------------------------------------------------------

/** A place the tale wants him before in person: no host he sends takes it for him. */
function taleKeeps(H: HeroCore, sid: number): string | null {
  const S = H.data()?.story;
  if (!S || S.chId === '#done') return null;
  for (const k of ['rivalSeat', 'city', 'court', 'prize'] as const) {
    if (S.places?.[k] !== sid || S.flags?.[`own:${sid}`]) continue;
    if (k === 'prize' && S.ch > chapterIndex('floorboards')) continue;
    return 'Your tale comes to this one. You will want to be there yourself.';
  }
  return null;
}

/** The men who would hold it, and the works round it. */
export function within(H: HeroCore, sid: number): { men: number; fort: number } {
  const M = ctx(H), s = H.sim.world.settlements[sid], mil = milOf(H);
  if (!M || !s) return { men: 0, fort: 1 };
  const there = C.soldiersAt(H.sim, sid).filter((p) => !mil?.armyOf(p.id)).length;
  return { men: Math.max(C.defenceOf(s.kind), there), fort: fortBonus(M, sid) };
}

/** How strong a host is against all that would stand within (1 = even). */
export function hope(H: HeroCore, a: Army, sid: number): number {
  const mil = milOf(H), w = within(H, sid);
  const now = mil?.hopeAgainst?.(a.id, sid) ?? 1;
  // (its lord makes the garrison up before an attack: C.stiffen)
  const guess = armyPowerRough(a) / Math.max(1, w.men * 1.25 * w.fort);
  return Math.min(now, guess);
}
export function oddsWord(h: number): string {
  return h >= 2 ? 'They cannot hold' : h >= 1.25 ? 'Good odds' : h >= 0.85 ? 'An even fight' : h >= RECKLESS ? 'Poor odds' : 'Hopeless by storm';
}
const wallsWord = (f: number): string => f <= 1.05 ? 'no walls' : f < 1.8 ? 'a bank and a palisade' : f < 2.7 ? 'stone walls' : 'great walls';

const daysTo = (H: HeroCore, a: Army, sid: number): number => {
  const s = H.sim.world.settlements[sid];
  return s ? Math.max(0.1, Math.round((dist(a.x, a.z, s.x, s.z) * 1.25) / (760 * PACE) * 10) / 10) : 0;
};

/** What he may do with a place: the card beside the map. `army`: the host he has chosen, or 0. */
export function card(H: MarshalHost, sid: number, army: number): TargetCard | null {
  const M = ctx(H), s = H.sim.world.settlements[sid], m = marshalSave(H);
  if (!M || !s || !m) return null;
  const side = sideOfPlace(H, sid), holder = M.realm.holderOf(sid), a = army ? M.army(army) : undefined, o = m.orders.find((q) => q.army === army);
  const w = within(H, sid), h = a ? hope(H, a, sid) : 0, church = s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery';
  const orders: TargetCard['orders'] = [];
  if (a && o) {
    const no = H.held() ?? (a.engaged ? 'They are fighting. Nobody hears a trumpet now.' : null), name = s.name;
    if (side === 'own' || side === 'ally') orders.push({ kind: 'guard', label: `Guard ${name}`, hint: 'They stand there, and meet whoever comes against it', why: no });
    else {
      const block = no ?? (church ? 'It is God\'s ground. No man would follow you.' : !holder ? 'There is no lord there to take it from.' : taleKeeps(H, sid)
        ?? (firstCity(H, sid) ? 'The first city is not taken by a host. There is a way in from beneath.' : null));
      const peace = side === 'neutral' ? 'They are at peace with you: this makes an enemy of them. ' : '';
      orders.push(
        { kind: 'storm', label: `Storm ${name}`, hint: `${peace}At the walls the day they come. ${oddsWord(h)}`, why: block },
        { kind: 'siege', label: 'Lay siege to it', hint: `${peace}Slower, and it spares your men`, why: block },
        { kind: 'raid', label: 'Burn its barns', hint: `${peace}Beasts and silver, and then home. They will not forget it`, why: block },
      );
    }
  }
  return {
    sid, side, lord: holder ? styled(H, holder) : church ? 'the Church' : 'nobody', within: w.men, walls: wallsWord(w.fort), note: church ? 'Church land' : '',
    days: a ? daysTo(H, a, sid) : 0, odds: a ? oddsWord(h) : '', hope: h, orders,
  };
}

export function send(H: MarshalHost, army: number, kind: OrderKind, sid: number, sure = false): Result {
  const M = ctx(H), mil = milOf(H), m = marshalSave(H), a = M?.army(army), o = m?.orders.find((q) => q.army === army);
  if (!M || !mil || !m || !a || !o) return { ok: false, reason: 'That host is no longer in the field' };
  const no = H.held();
  if (no) return { ok: false, reason: no };
  if (a.engaged) return { ok: false, reason: 'They are fighting. Nobody hears a trumpet now.' };
  if (H.riding() === army) return { ok: false, reason: 'You ride with this one: it goes where you go.' };
  if (kind !== 'home') {
    const c = card(H, sid, army)?.orders.find((q) => q.kind === kind);
    if (!c) return { ok: false, reason: 'They would not know what you meant.' };
    if (c.why) return { ok: false, reason: c.why };
  }
  const name = nameOf(H, kind === 'home' ? o.from : sid);
  // it is before that place already, and has only to be told how
  const here = M.data.sieges.find((q) => q.army === army);
  if (here && here.settlement === sid && (kind === 'storm' || kind === 'siege')) {
    Object.assign(o, { kind, sid, day: H.day, struck: false, sure: kind === 'storm', told: true });
    here.press = kind === 'siege';
    H.touch();
    return { ok: true, message: kind === 'storm' ? `They go at ${name} at first light.` : `They sit down before ${name}.` };
  }
  if (kind === 'storm' || kind === 'siege' || kind === 'raid') {
    const theirs = M.realm.holderOf(sid), lh = liegeHouse(H);
    against(H, theirs);
    mil.declareFeud(o.house, theirs, 40, 'attack');
    if (lh && lh !== o.house && lh !== theirs) mil.declareFeud(lh, theirs, 40, 'attack');
    if (kind !== 'raid') C.stiffen(H.sim, sid);
    H.sim.services.standing?.change?.(sid, kind === 'raid' ? -14 : -8, `you sent a host against ${name}`);
  }
  const r = giveOrder(M, a, kind === 'home' ? { kind: 'return' } : kind === 'guard' ? { kind: 'garrison', settlement: sid } : { kind: kind === 'raid' ? 'raid' : 'siege', settlement: sid });
  if (!r.ok) return { ok: false, reason: r.reason };
  if (kind !== 'home') m.sent++;
  if (kind !== 'home' && kind !== 'guard') a.objective = sid;
  Object.assign(o, { kind, sid: kind === 'home' ? o.from : sid, day: H.day, struck: false, sure, told: false, raided: false });
  H.touch();
  return { ok: true, message: kind === 'home' ? `They turn for ${name}.` : kind === 'guard' ? `They march to ${name}, to hold it.` : `${a.men.length} men take the road to ${name}.` };
}

// ---------------------------------------------------------------------------------------------
// Hour by hour
// ---------------------------------------------------------------------------------------------

function over(H: HeroCore, m: MarshalSave, o: MarshalOrder): void {
  m.orders = m.orders.filter((q) => q !== o);
  m.rest[o.src] = H.day + REST;
  H.touch();
}

export function marshalHourly(H: MarshalHost): void {
  const d = H.data(), m = d?.marshal;
  if (!d) return;
  if (!m?.told && commands(H)) {
    const s = marshalSave(H)!;
    s.told = true;
    // (the tale says it in its own words)
    if (!talesWord(H)) H.notify('quest', 'You have a name now, and men listen for it. C opens the war map: call out a host, and send it.');
    H.touch();
  }
  const M = ctx(H), mil = milOf(H);
  if (!m || !M || !mil || !commands(H)) return;
  heralds(H, m);
  stir(H, M);
  if (!m.orders.length) return;
  const hour = (H.day % 1) * 24, light = hour > 6 && hour < 18;
  for (const o of [...m.orders]) {
    const a = M.army(o.army), name = nameOf(H, o.sid);
    if (!a) {
      if (o.kind === 'home') tell(H, 'info', `The men of ${nameOf(H, o.from)} are home, and have hung up their spears.`, o.from);
      else tell(H, 'loss', `The host you sent ${o.kind === 'guard' || o.kind === 'wait' ? 'to' : 'against'} ${name} is broken. ${o.men} went out. A few come home, by night, one at a time.`, o.sid);
      if (o.kind !== 'home') d.renown = Math.max(0, d.renown - 6);
      over(H, m, o);
      continue;
    }
    if (H.riding() === o.army || a.engaged) continue;
    const s = H.sim.world.settlements[o.sid], near = !!s && dist(a.x, a.z, s.x, s.z) < s.radius + 260;
    const rec = M.data.sieges.find((q) => q.army === a.id);
    if (o.kind !== 'home' && H.day - o.called > SERVE) {
      send(H, a.id, 'home', o.from);
      tell(H, 'info', `Their time is up: the men you called from ${nameOf(H, o.from)} go home to their fields.`, o.from);
      continue;
    }
    // (beaten off, or called off by the man who rode with it: it is going home whatever it was told)
    if (o.kind === 'raid' && a.task === 'raid') o.raided = true;
    if (o.kind !== 'home' && a.intent === 'return') {
      if (o.kind === 'raid' && o.raided) {
        tell(H, 'gain', `The barns of ${name} are down, and your men are coming home behind a great many cows.`, o.sid);
        H.gainXp(40 + d.level * 8, 'a raid you sent');
      } else tell(H, 'loss', `Your men were beaten off at ${name}. ${a.men.length} of ${o.men} are on the road home.`, o.sid);
      Object.assign(o, { kind: 'home', sid: o.from }); H.touch();
    }
    if (o.kind === 'home') { if (a.intent !== 'return') giveOrder(M, a, { kind: 'return' }); continue; }
    if (o.kind === 'wait') continue;
    if (o.kind === 'guard') {
      if (near && !o.told) { o.told = true; tell(H, 'info', `Your host is at ${name}, and has put its tents where everybody can see them.`, o.sid); }
      else if (!near && a.task === 'garrison') giveOrder(M, a, { kind: 'garrison', settlement: o.sid });
      continue;
    }
    if (o.kind === 'raid') {
      if (a.task === 'garrison') giveOrder(M, a, o.raided ? { kind: 'return' } : { kind: 'raid', settlement: o.sid });
      continue;
    }
    // storm and siege
    if (!rec) {
      const first = near ? m.orders.find((q) => q !== o && q.sid === o.sid && M.data.sieges.some((x) => x.army === q.army)) : undefined, b = first ? M.army(first.army) : undefined;
      if (first && b && !b.engaged && H.riding() !== first.army) {
        // another of his hosts sits there already: they are one host now
        const men = a.men.map((id, i) => ({ id, k: a.units[i] }));
        const kinds = mil.roster(a.id);
        removeMen(M, a, new Set(a.men));
        for (const x of men) { const p = M.person(x.id), k = kinds.find((q) => q.person === x.id)?.kind; if (p && !p.death && k) addMan(M, b, p, k); }
        if (M.army(a.id)) M.removeArmy(a);
        first.men += o.men; b.plan = undefined;
        tell(H, 'info', `Your two hosts have met before ${name}: ${b.men.length} men stand there now.`, o.sid);
        over(H, m, o);
      } else if (a.task === 'garrison') giveOrder(M, a, { kind: 'siege', settlement: o.sid });
      continue;
    }
    if (a.supplies < a.men.length * 2) a.supplies = a.men.length * 2;
    if (o.kind === 'storm') {
      rec.press = true;
      if (o.struck) {
        o.struck = false; o.kind = 'siege';
        tell(H, 'danger', `They went at ${name} and were thrown off the walls. ${a.men.length} of ${o.men} are left. They sit before it now, and wait for your word.`, o.sid);
      } else if (light) {
        const h = hope(H, a, o.sid);
        if (h < RECKLESS && !o.sure) {
          o.kind = 'siege';
          tell(H, 'info', `Your captain counts the spears on the walls of ${name}, and will not throw men at them. He sits down before it. Storm it all the same, or send him more.`, o.sid);
        } else { o.struck = true; H.touch(); mil.stormNow?.(a.id); }
      }
      continue;
    }
    rec.press = true;
    if (!o.told) { o.told = true; tell(H, 'info', `Your host has shut in ${name}. Nothing goes in, and nobody comes out.`, o.sid); }
    // (a ring that is closed well is felt: more men about it than in it)
    const w = within(H, o.sid).men;
    rec.morale = Math.max(0, rec.morale - Math.min(0.24, 0.13 * (a.men.length / Math.max(6, w))) / 24);
    H.touch();
  }
}

/** A place has fallen: to one of the hosts he sent, or to the one he rides with. True if it was his. */
export function marshalFell(H: MarshalHost, sid: number, besieger: HouseId): boolean {
  const d = H.data(), m = d?.marshal, me = H.me(), M = ctx(H);
  if (!d || !m || !me) return false;
  const o = m.orders.find((q) => q.sid === sid && q.house === besieger && (q.kind === 'storm' || q.kind === 'siege'));
  if (!o) return false;
  const name = nameOf(H, sid), a = M?.army(o.army), rode = H.riding() === o.army;
  tell(H, 'gain', rode ? `${name} is taken, and you were the first of them through the gate.` : `${name} is taken! ${a ? `${a.men.length} of the ${o.men} you sent are in it` : 'Your men are in it'}, and it is asking what happens now.`, sid);
  C.conquered(H, sid, !rode && besieger !== me.house);
  H.gainXp((rode ? 160 : 110) + d.level * 14, 'a place taken at your word');
  if (rode) d.renown += 10;
  Object.assign(o, { kind: 'guard', told: true, struck: false, day: H.day });
  H.touch();
  H.sim.requestSave?.('taken by your host');
  return true;
}

/** A king's host comes against a place where one of his stands guard (tide.ts): do they hold it? null: nobody of his is there. */
export function marshalHolds(H: HeroCore, sid: number, by: string): boolean | null {
  const m = H.data()?.marshal, M = ctx(H), s = H.sim.world.settlements[sid];
  if (!m || !M || !s) return null;
  for (const o of m.orders) {
    const a = M.army(o.army);
    if (!a || a.engaged || (o.kind !== 'guard' && o.kind !== 'wait') || dist(a.x, a.z, s.x, s.z) > s.radius + 260) continue;
    const rng = H.sim.rng('hero.marshal'), ours = (a.men.length + within(H, sid).men) * fortBonus(M, sid), theirs = 40 + rng.range(0, 60);
    const won = rng.next() < Math.max(0.12, Math.min(0.94, ours / (ours + theirs)));
    // some of them do not come home, whichever way it goes
    const n = Math.round(a.men.length * (won ? 0.12 : 0.45) * (0.7 + rng.next() * 0.6)), lost = new Set(a.men.filter((id) => id !== a.commander && id !== H.data()!.person).slice(-n));
    for (const id of lost) { const p = M.person(id); if (p && !p.death) killPerson(H.sim, p, 'battle', H.day); }
    removeMen(M, a, lost);
    if (won) {
      H.data()!.renown += 8;
      H.gainXp(60 + (H.data()!.level ?? 1) * 10, 'a place your men held');
      tell(H, 'gain', `${by} came against ${nameOf(H, sid)}, and found your men in it. He has gone home by another road, with fewer of his own.`, sid);
    } else tell(H, 'loss', `${by} came against ${nameOf(H, sid)} with more than your men could hold. They held it until evening. ${a.men.length} got away.`, sid);
    return won;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// What the map shows
// ---------------------------------------------------------------------------------------------

const TASK: Record<string, string> = { muster: 'coming in', march: 'on the road', siege: 'before the walls', raid: 'burning barns', battle: 'fighting', garrison: 'in camp' };

export function commandView(H: MarshalHost): CommandView | null {
  const d = H.data(), M = ctx(H), m = marshalSave(H), w = H.sim.world, me = H.me();
  if (!d || !m || !me) return null;
  const open = commands(H) && !!M;
  const v: CommandView = {
    open, why: open ? '' : commandWhy(), rank: ofTheMarch(H) ? 'Captain of the March' : ownLord(H) ? 'Lord of the host' : 'Commander', max: maxHosts(H), held: H.held(),
    hosts: [], sources: [], others: [], places: [], powers: [], threats: [], word: m.word,
  };
  if (!M || !open) return v;
  camps(H);
  v.sources = sources(H);
  const at = new Map<number, Side>(), pw = new Map<HouseId, PowerView & { n: number }>();
  for (const s of w.settlements) {
    const side = sideOfPlace(H, s.id), h = M.realm.holderOf(s.id);
    at.set(s.id, side); v.places.push({ sid: s.id, side });
    if (!h) continue;
    let p = pw.get(h);
    if (!p) { p = { house: h, name: styled(H, h), side, places: 0, men: 0, x: 0, z: 0, n: 0 }; pw.set(h, p); }
    p.places++; p.men += C.defenceOf(s.kind); p.x += s.x; p.z += s.z; p.n++;
    if (side === 'foe') p.side = 'foe';
  }
  const home = w.settlements[d.home], far = (p: { x: number; z: number }): number => (home ? dist(p.x, p.z, home.x, home.z) : 0);
  v.powers = [...pw.values()].map(({ n, ...p }) => ({ ...p, x: p.x / n, z: p.z / n })).sort((a, b) => far(a) - far(b));
  for (const o of m.orders) {
    const a = M.army(o.army);
    if (!a) continue;
    const s = w.settlements[o.sid], riding = H.riding() === a.id, cap = M.person(a.commander), troops: Record<string, number> = {};
    for (const q of M.sim.services.military?.armies() ?? []) if (q.id === a.id) Object.assign(troops, q.troops);
    const going = o.kind === 'storm' || o.kind === 'siege';
    v.hosts.push({
      id: a.id, name: `The men of ${nameOf(H, o.from)}`, captain: cap ? fullName(cap) : 'nobody', men: a.men.length, sent: o.men, x: a.x, z: a.z, ...(a.target ? { tx: a.target.x, tz: a.target.z } : {}),
      sid: o.sid, kind: o.kind, riding, fighting: !!a.engaged, morale: a.morale, days: a.task === 'march' && s ? daysTo(H, a, o.sid) : 0, left: Math.max(0, Math.ceil(SERVE - (H.day - o.called))), troops,
      doing: a.engaged ? `fighting at ${s?.name ?? '?'}` : a.task === 'march' || a.task === 'muster' ? (o.kind === 'wait' ? 'coming in' : o.kind === 'home' ? 'on the way home' : `on the road to ${s?.name ?? '?'}`)
        : a.task === 'siege' ? `before ${s?.name ?? 'the walls'}` : a.task === 'raid' ? `burning ${s?.name ?? 'barns'}` : o.kind === 'guard' ? `in ${s?.name ?? 'camp'}` : 'waiting for your word',
      canRide: riding ? 'You are with them.' : !going ? (o.kind === 'raid' ? 'A raid rides fast and light. You ride with a storm or a siege.' : 'Send them against a place first; then you can ride with them.') : a.engaged ? 'They are fighting already.' : H.held() ?? (H.riding() ? 'You are in the field already.' : null),
    });
  }
  // the hosts of others: his friends', and what his scouts see of the rest
  const eyes = [...v.hosts.map((q) => ({ x: q.x, z: q.z, r: 4200 })), ...w.settlements.filter((s) => at.get(s.id) === 'own' || at.get(s.id) === 'ally').map((s) => ({ x: s.x, z: s.z, r: 3400 }))];
  for (const a of M.allArmies()) {
    if (a.by || a.reason === 'sally') continue;
    const side = sideOfHost(H, M, a);
    if (side !== 'ally' && !eyes.some((e) => dist(e.x, e.z, a.x, a.z) < e.r)) continue;
    const to = a.target?.settlement !== undefined ? nameOf(H, a.target.settlement) : '';
    v.others.push({ id: a.id, x: a.x, z: a.z, ...(a.target ? { tx: a.target.x, tz: a.target.z } : {}), side, men: side === 'ally' ? a.men.length : Math.max(5, Math.round(a.men.length / 5) * 5), who: styled(H, a.house), doing: `${TASK[a.task] ?? a.task}${to ? `, for ${to}` : ''}` });
  }
  // (what the riders brought of the wars of others is word too)
  v.word = [...m.word, ...(d.tide?.word ?? []).filter((q) => q.sid >= 0)].sort((a, b) => b.day - a.day).slice(0, 16);
  const plan = d.tide?.plan;
  if (plan) v.threats.push({ sid: plan.sids[0], by: styled(H, plan.house), days: Math.max(0.1, Math.round((plan.day - H.day) * 10) / 10), guarded: v.hosts.some((q) => q.sid === plan.sids[0] && q.kind === 'guard') });
  return v;
}

/** He goes with one of them, at the head of it: `join` is the ride of app/campaign.ts. */
export function rideWith(H: MarshalHost, army: number, join: ((army: number) => Result) | undefined): Result {
  const M = ctx(H), a = M?.army(army), o = H.data()?.marshal?.orders.find((q) => q.army === army), v = commandView(H)?.hosts.find((q) => q.id === army), me = H.me();
  if (!M || !a || !o || !v || !me) return { ok: false, reason: 'That host is no longer in the field' };
  if (v.canRide) return { ok: false, reason: v.canRide };
  if (!join) return { ok: false, reason: 'There is no road there from here' };
  // (one that sits before the walls already gets up again for him)
  if (a.task === 'siege') { const r = giveOrder(M, a, { kind: 'attack', settlement: o.sid }); if (!r.ok) return { ok: false, reason: r.reason }; }
  const was = a.commander;
  if (a.men.includes(me.id)) a.commander = me.id;
  else { a.commander = me.id; M.touch(); }
  const r = join(army);
  if (!r.ok) { a.commander = was; return r; }
  Object.assign(o, { kind: 'storm', sure: true, struck: false });
  H.touch();
  return { ok: true };
}
