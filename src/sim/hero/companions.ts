// The men at his side, one by one (owner's pass, Dec 2026; docs/HERO.md §Your men). In the tavern the lord's own men drink, and for
// coin they will ride with the hero: for a week, in their lord's colours, after which they go home; or, for a great deal more, for
// good. Each man has his own standing order. He follows; or he stays where he was told to, in that town or by that fire, for as long
// as it takes; or he is on the road, because a pigeon found him and told him where to come. The bird is a penny; what he eats and
// drinks on the way is paid beforehand, and he comes as fast as he can walk.
import { hash01 } from '../../core/math';
import type { HeldItem } from '../../core/view';
import { formatMoney } from '../money';
import { createPerson } from '../people';
import { fullName, NONE, type Person, type PersonId } from '../state';
import type { CultureId } from '../../core/domain';
import { HIRE_OPENS } from './progress';
import { aliveRetinue, fieldArms, fullWords, HIRE, retinueCap, type HeroCore, type HireKind } from './campaign';
import { MAX_LEVEL } from './types';

/** Where a man of his is, when he is not at his side. */
export interface Post { x: number; z: number; /** The settlement there, or −1 (open country). */ sid: number; state: 'stay' | 'road'; /** Day he gets there, on the road. */ eta?: number }

export interface Zone {
  agent(id: PersonId): { x: number; z: number } | null;
  summon?(id: PersonId, x: number, z: number, yaw?: number, o?: { main?: HeldItem; off?: HeldItem }): void;
  dismiss?(id: PersonId): void;
  command(id: PersonId, o: { kind: 'follow'; leader: PersonId; distance?: number } | { kind: 'goto'; x: number; z: number }): void;
  nav?: { walkable(x: number, z: number): boolean; nearestWalkable(x: number, z: number, r: number, o: { x: number; z: number }): boolean };
}
type At = { x: number; z: number; yaw: number } | null | undefined;
type Result = { ok: boolean; reason?: string; message?: string };

/** Days a lord's man stays when hired for a week. */
export const WEEK = 7;
/** What a week costs, and what it costs to have him for good, of a sellsword's price (campaign.ts HIRE). */
const WEEK_PRICE = 0.5, GOOD_PRICE = 6;
/** Below this level nobody has heard of him. */
export const KNOWN_LEVEL = HIRE_OPENS.levy;
/** What a man walks in a day (m), and the time the bird takes. */
const WALKS = 3400, FLIGHT = 0.03;
/** He can be spoken to from as far as this (m); his voice, or his horn. */
export const VOICE = 60, EARSHOT = 450;
/** A man at his post is there to be seen from this near, and forgotten beyond the second (m). */
const SEEN = 130, UNSEEN = 220;

export const kindOf = (p: Person): HireKind => (p.career === 'knight' ? 'knight' : p.career === 'man_at_arms' ? 'man_at_arms' : p.career === 'archer' ? 'archer' : 'levy');
const WORD: Record<HireKind, string> = { levy: 'spearman', archer: 'archer', man_at_arms: 'man-at-arms', knight: 'knight' };
const KINDS: Record<string, readonly HireKind[]> = {
  hamlet: ['levy'], village: ['levy', 'archer'], town: ['levy', 'archer', 'man_at_arms'], castle: ['levy', 'archer', 'man_at_arms', 'knight'], city: ['levy', 'archer', 'man_at_arms', 'knight'],
};

export interface LordOffer { kind: HireKind; label: string; level: number; week: number; good: number; whyWeek: string | null; whyGood: string | null }

/** Whose men drink here: the holder of the place. */
export function lordOf(H: HeroCore, sid: number): Person | undefined {
  const o = H.sim.services.territory?.ownerOf?.(sid);
  return o?.lord ? H.sim.state.persons.get(o.lord) : undefined;
}

/** The lord's men who can be had at the tavern of a place. */
export function lordOffers(H: HeroCore, sid: number): LordOffer[] {
  const d = H.data(), me = H.me(), s = H.sim.world.settlements[sid];
  if (!d || !me || !s) return [];
  const st = H.sim.services.standing?.of(sid) ?? 0, own = lordOf(H, sid)?.id === me.id;
  const full = aliveRetinue(H).length >= retinueCap(H) ? fullWords(H) : null;
  const shy = own ? null : d.level < KNOWN_LEVEL ? `They will not follow a man nobody has heard of: come back at level ${KNOWN_LEVEL}.` : st <= -15 ? `Not a man in ${s.name} would drink with you.` : null;
  return (KINDS[s.kind] ?? KINDS.village).map((kind) => {
    const def = HIRE[kind];
    const level = Math.max(1, Math.min(MAX_LEVEL, Math.min(d.level - 1 + def.level, H.levelAt(s.x, s.z) + 3 + def.level)));
    const k = (1 + level / 20) * (own ? 0.5 : st >= 50 ? 0.75 : st >= 15 ? 0.9 : 1);
    const week = Math.round(def.price * WEEK_PRICE * k), good = Math.round(def.price * GOOD_PRICE * k);
    const late = !own && d.level < HIRE_OPENS[kind] ? `${/^a/.test(WORD[kind]) ? 'An' : 'A'} ${WORD[kind]} wants a captain of level ${HIRE_OPENS[kind]}.` : null;
    const why = shy ?? late ?? full;
    const poor = (n: number): string | null => (me.money < n ? `${formatMoney(n)}; you have ${formatMoney(me.money)}.` : null);
    return { kind, label: WORD[kind], level, week, good, whyWeek: why ?? poor(week), whyGood: why ?? poor(good) };
  });
}

/** Takes one of them on, for the week or for good. */
export function hireMan(H: HeroCore, sid: number, kind: HireKind, good: boolean): Result {
  const o = lordOffers(H, sid).find((q) => q.kind === kind), d = H.data(), me = H.me(), s = H.sim.world.settlements[sid];
  if (!o || !d || !me || !s) return { ok: false, reason: 'There is no such man here.' };
  const why = good ? o.whyGood : o.whyWeek;
  if (why) return { ok: false, reason: why };
  const rng = H.sim.rng('hero.hire'), def = HIRE[kind];
  const p = createPerson(H.sim.state, rng, {
    culture: s.culture, sex: 'm', age: rng.range(20, 40), day: H.day, settlement: s.id, settlementName: s.name, house: NONE,
    career: def.career, stage: kind === 'knight' ? 2 : 1, tier: kind === 'knight' ? 4 : kind === 'man_at_arms' ? 3 : 2, estate: 'free',
  });
  p.flags.camp = true;
  // (a man lent for a week keeps his lord's coat on: heraldry.ts)
  if (!good) p.flags.lent = true;
  p.lvl = o.level;
  p.skills.melee = Math.max(p.skills.melee, kind === 'knight' ? 3200 : kind === 'man_at_arms' ? 2400 : 1200);
  if (kind === 'knight') p.skills.riding = Math.max(p.skills.riding, 2400);
  if (kind === 'archer') { p.skills.archery = Math.max(p.skills.archery, 2600); p.inventory.shortbow = 1; }
  H.sim.state.touch(p);
  me.money -= good ? o.good : o.week;
  H.sim.state.touch(me);
  d.retinue = [...(d.retinue ?? []), p.id];
  if (good) d.sworn = [...(d.sworn ?? []), p.id]; else (d.terms ??= {})[p.id] = H.day + WEEK;
  H.touch();
  const lord = lordOf(H, sid);
  return { ok: true, message: good
    ? `${fullName(p)} leaves ${lord && lord.id !== me.id ? `${fullName(lord)}'s` : 'the lord\'s'} service for yours, for good (${formatMoney(o.good)}). He goes where you go, or stays where you leave him.`
    : `${fullName(p)} is yours for ${WEEK} days (${formatMoney(o.week)}). Then he goes home.` };
}

/** How many true companions a man finds in a whole life, and the level he must have come to before each of them. */
export const FRIENDS_MAX = 4;
export const FRIEND_LEVELS: readonly number[] = [4, 9, 15, 22];
/** How much better than the hero a true companion stays, all the way up. */
const FRIEND_OVER = 1;

/** What a day's drill costs a man of his (pence): dearer the better he is already; and how far above his captain he can be taught. */
export const drillPrice = (level: number): number => 6 + level * 3;
const DRILL_OVER = 3;
export function whyNoDrill(H: HeroCore, p: Person): string | null {
  const d = H.data(), me = H.me(), l = p.lvl ?? 1;
  if (!d || !me) return 'No hero';
  if (d.friends?.length && isFriend(H, p.id)) return 'He learns as you learn.';
  if (l >= Math.min(MAX_LEVEL, d.level + DRILL_OVER)) return 'He is as good as you can have him made, for now: rise a level yourself.';
  if ((d.drilled?.[p.id] ?? -9) > H.day - 1) return 'He has had his drill today: tomorrow.';
  return me.money < drillPrice(l) ? `${formatMoney(drillPrice(l))}; you have ${formatMoney(me.money)}.` : null;
}
/** Pays for a day's drill: a hired man goes up a level. */
export function drill(H: HeroCore, id: PersonId): Result {
  const d = H.data(), me = H.me(), p = aliveRetinue(H).find((q) => q.id === id);
  if (!d || !me || !p) return { ok: false, reason: 'He is not one of yours.' };
  if (H.sim.services.combat?.isFighting(p.id)) return { ok: false, reason: 'Not in the middle of a fight.' };
  const why = whyNoDrill(H, p);
  if (why) return { ok: false, reason: why };
  const price = drillPrice(p.lvl ?? 1);
  me.money -= price;
  p.lvl = (p.lvl ?? 1) + 1;
  p.skills.melee += 250;
  if (kindOf(p) === 'archer') p.skills.archery += 250;
  (d.drilled ??= {})[p.id] = H.day;
  H.sim.state.touch(me); H.sim.state.touch(p); H.touch();
  return { ok: true, message: `${p.first} drills with an old sergeant until he cannot lift his arm (${formatMoney(price)}). Level ${p.lvl}.` };
}
/** Is he one of the few who came of themselves? */
export function isFriend(H: HeroCore, id: PersonId): boolean { return H.sim.state.persons.get(id)?.flags.friend === true; }
/** The true companions learn as he learns. Hourly, and when he rises. */
export function friendsRise(H: HeroCore): void {
  const d = H.data();
  if (!d) return;
  for (const p of aliveRetinue(H)) {
    if (!p.flags.friend) { if (d.friends?.length && Object.values(RARE_FRIENDS).some((f) => f.name.endsWith(p.byname ?? '-') && f.name.includes(p.first)) && d.sworn?.includes(p.id)) p.flags.friend = true; else continue; }
    const to = Math.min(MAX_LEVEL, d.level + FRIEND_OVER);
    if ((p.lvl ?? 1) >= to) continue;
    p.lvl = to; p.skills.melee += 120; if (kindOf(p) === 'archer') p.skills.archery += 120;
    H.sim.state.touch(p);
    H.notify('gain', `${p.first} has learned with you: level ${to}.`);
  }
}

/** The ones who come of themselves, once in a great while and one to a people: what he is, what he carries, and how much better he is than you. */
export interface RareFriend { name: string; what: string; career: 'knight' | 'man_at_arms' | 'archer'; arms: readonly string[]; over: number; line: string }
export const RARE_FRIENDS: Readonly<Record<CultureId, RareFriend>> = {
  norse: { name: 'Ulf Ironbrow', what: 'a housecarl of the old kind, with a long axe', career: 'man_at_arms', arms: ['war_axe', 'shield_round'], over: 4, line: 'My oar is broken and my lord is dead. I will stand where you stand.' },
  gael: { name: 'Diarmait Redhand', what: 'a gallowglass, who fights with a greatsword', career: 'man_at_arms', arms: ['longsword'], over: 4, line: 'I was paid to fight you once. You were the better company.' },
  cymric: { name: 'Ieuan of the Yew', what: 'a bowman who does not miss', career: 'archer', arms: ['longbow', 'dagger'], over: 5, line: 'I have twelve arrows and nowhere to be.' },
  franc: { name: 'Sir Aubrey de Valcourt', what: 'a knight who gave up his land for a vow', career: 'knight', arms: ['sword', 'shield_heater'], over: 5, line: 'I swore to follow the first honest man I met. It has taken me nine years.' },
  teuton: { name: 'Konrad the Mace', what: 'a brother of an order that is no more', career: 'knight', arms: ['mace', 'shield_heater'], over: 5, line: 'My order had a rule. You will do instead of it.' },
  anglo: { name: 'Hob Greencoat', what: 'a forester outlawed for a deer', career: 'archer', arms: ['longbow', 'sword'], over: 4, line: 'They would hang me at home. I had sooner be shot at with you.' },
};

/** After a deed for the people of a place, very rarely, one of theirs throws in his lot with the hero for good. Each of them comes once. */
export function rareFriend(H: HeroCore, sid: number, chance: number): Person | null {
  const d = H.data(), s = H.sim.world.settlements[sid], rng = H.sim.rng('hero.friend');
  const have = d?.friends?.length ?? 0;
  if (!d || !s || have >= FRIENDS_MAX || d.level < FRIEND_LEVELS[have] || !rng.chance(chance * 2)) return null;
  const f = RARE_FRIENDS[s.culture as CultureId];
  if (!f || d.friends?.includes(s.culture) || aliveRetinue(H).length >= retinueCap(H) + 1) return null;
  const p = createPerson(H.sim.state, rng, { culture: s.culture, sex: 'm', age: rng.range(27, 44), day: H.day, settlement: s.id, settlementName: s.name, house: NONE, career: f.career, stage: 2, tier: f.career === 'knight' ? 4 : 3, estate: 'free' });
  const [first, ...rest] = f.name.split(' ');
  p.first = first === 'Sir' ? rest[0] : first; p.byname = (first === 'Sir' ? rest.slice(1) : rest).join(' ');
  p.flags.camp = true;
  p.flags.friend = true;
  p.lvl = Math.min(MAX_LEVEL, d.level + FRIEND_OVER);
  p.skills.melee = Math.max(p.skills.melee, 3600);
  if (f.career === 'archer') p.skills.archery = Math.max(p.skills.archery, 4200);
  if (f.career === 'knight') p.skills.riding = Math.max(p.skills.riding, 3000);
  for (const a of f.arms) p.inventory[a] = 1;
  H.sim.state.touch(p);
  d.retinue = [...(d.retinue ?? []), p.id];
  d.sworn = [...(d.sworn ?? []), p.id];
  (d.friends ??= []).push(s.culture);
  H.touch();
  H.notify('quest', `${f.name}, ${f.what}, throws in his lot with you, for good. "${f.line}" (${d.friends!.length} of the ${FRIENDS_MAX} true companions of your life: he will learn as you learn.)`);
  return p;
}

/** A hired week that is out: he goes back to his lord. Hourly. */
export function termsHourly(H: HeroCore, zone: Zone | undefined): void {
  const d = H.data();
  if (!d?.terms) return;
  for (const p of aliveRetinue(H)) {
    const until = d.terms[p.id];
    if (until === undefined) continue;
    const left = until - H.day;
    if (left > 0) { if (left < 1 && left > 1 - 1 / 24) H.notify('warn', `${p.first} has one day left of his week with you.`); continue; }
    if (H.sim.services.combat?.isFighting(p.id)) continue;
    H.notify('info', `${fullName(p)}'s week is out. He shoulders his ${kindOf(p) === 'archer' ? 'bow' : 'arms'} and goes home to ${H.sim.world.settlements[p.settlement]?.name ?? 'his lord'}.`);
    letGo(H, p.id, zone);
  }
}

/** Strikes a man off: he goes his way. */
export function letGo(H: HeroCore, id: PersonId, zone: Zone | undefined): void {
  const d = H.data(), p = H.sim.state.persons.get(id);
  if (!d) return;
  zone?.dismiss?.(id);
  d.retinue = (d.retinue ?? []).filter((q) => q !== id);
  d.sworn = (d.sworn ?? []).filter((q) => q !== id);
  if (d.terms) delete d.terms[id];
  if (d.posts) delete d.posts[id];
  if (p && !p.death && !p.flags.captive) H.sim.state.forgetPerson(p);
  H.touch();
}

const pick = (H: HeroCore, who: PersonId | 'all'): Person[] => aliveRetinue(H).filter((p) => who === 'all' || p.id === who);
/** Where a man is now: where he is seen, or where he was left; beside the hero otherwise. */
function whereIs(H: HeroCore, p: Person, zone: Zone | undefined, at: At): { x: number; z: number } {
  const a = zone?.agent(p.id);
  if (a) return a;
  const post = H.data()?.posts?.[p.id];
  return post ?? at ?? { x: 0, z: 0 };
}
export function placeName(H: HeroCore, sid: number, x?: number, z?: number): string {
  const s = H.sim.world.settlements[sid];
  if (s) return s.name;
  const near = x !== undefined && z !== undefined ? H.sim.world.nearestSettlement(x, z) : undefined;
  return near ? `the open country by ${near.name}` : 'the open country';
}

/** "Stay here": he stays where he stands until he is told otherwise. */
export function stay(H: HeroCore, who: PersonId | 'all', at: At, zone: Zone | undefined): Result {
  const d = H.data();
  if (!d || !at) return { ok: false, reason: 'No hero' };
  if (H.sim.services.combat?.isFighting(d.person)) return { ok: false, reason: 'Not in the middle of a fight.' };
  const men = pick(H, who).filter((p) => !d.posts?.[p.id]);
  if (!men.length) return { ok: false, reason: 'Nobody is with you.' };
  const sid = H.sim.world.settlementAt(at.x, at.z)?.id ?? -1;
  for (const p of men) {
    const w = whereIs(H, p, zone, at), near = Math.hypot(w.x - at.x, w.z - at.z) < VOICE ? w : at;
    (d.posts ??= {})[p.id] = { x: near.x, z: near.z, sid, state: 'stay' };
    if (zone?.agent(p.id)) zone.command(p.id, { kind: 'goto', x: near.x, z: near.z });
  }
  d.waiting = false;
  H.touch();
  return { ok: true, message: `${men.length === 1 ? `${men[0].first} stays` : `Your ${men.length} men stay`} in ${placeName(H, sid, at.x, at.z)} until you come back, or send a pigeon.` };
}

/** "Follow me": those within the sound of his voice. */
export function follow(H: HeroCore, who: PersonId | 'all', at: At, zone: Zone | undefined, reach = VOICE): Result {
  const d = H.data();
  if (!d || !at) return { ok: false, reason: 'No hero' };
  const men = pick(H, who).filter((p) => d.posts?.[p.id]);
  const near = men.filter((p) => { const w = whereIs(H, p, zone, at); return d.posts![p.id].state === 'stay' && Math.hypot(w.x - at.x, w.z - at.z) < reach; });
  if (!near.length) return { ok: false, reason: men.length ? 'He is too far off to hear you: send a pigeon.' : 'He is with you already.' };
  near.forEach((p, i) => {
    delete d.posts![p.id];
    if (zone?.agent(p.id)) zone.command(p.id, { kind: 'follow', leader: d.person, distance: 2.5 + (i % 4) * 1.2 });
  });
  d.waiting = false;
  H.touch();
  return { ok: true, message: near.length === 1 ? `${near[0].first} falls in behind you.` : `${near.length} men fall in behind you.` };
}

/** Is one of those he left within the sound of his voice? */
export function anyNear(H: HeroCore, at: At, zone: Zone | undefined): boolean {
  const d = H.data();
  return !!at && !!d?.posts && aliveRetinue(H).some((p) => { const q = d.posts![p.id]; if (q?.state !== 'stay') return false; const w = whereIs(H, p, zone, at); return Math.hypot(w.x - at.x, w.z - at.z) < VOICE; });
}

/** The days a man needs from where he is to a place, and what his bread and ale on the way come to. */
export function journey(H: HeroCore, p: Person, to: { x: number; z: number }, zone?: Zone, at?: At): { days: number; food: number } {
  const w = whereIs(H, p, zone, at), days = Math.max(0.04, Math.hypot(w.x - to.x, w.z - to.z) / WALKS);
  return { days, food: Math.max(1, Math.round(days * 6 * (kindOf(p) === 'knight' ? 2 : 1))) };
}

/** Where a pigeon may tell them to come: where he stands (his camp), or a place he can name. */
export function destination(H: HeroCore, dest: number | 'here', at: At): { x: number; z: number; sid: number } | null {
  if (dest === 'here') return at ? { x: at.x, z: at.z, sid: H.sim.world.settlementAt(at.x, at.z)?.id ?? -1 } : null;
  const s = H.sim.world.settlements[dest];
  if (!s) return null;
  // (at the tavern, if there is one: where else)
  const b = (H.sim.state.buildingsAt.get(s.id) ?? []).find((q) => (q.kind === 'tavern' || q.kind === 'alehouse') && q.construction >= 1);
  return b ? { x: b.x + Math.sin(b.rot) * 9, z: b.z + Math.cos(b.rot) * 9, sid: s.id } : { x: s.x, z: s.z, sid: s.id };
}

/** Who a pigeon would bring: those not at his side, and not there already. */
const callable = (H: HeroCore, who: PersonId | 'all', to: { x: number; z: number }): Person[] =>
  pick(H, who).filter((p) => { const q = H.data()?.posts?.[p.id]; return !!q && Math.hypot(q.x - to.x, q.z - to.z) > VOICE; });

export function pigeonCost(H: HeroCore, who: PersonId | 'all', dest: number | 'here', at: At, zone?: Zone): number {
  const to = destination(H, dest, at);
  if (!to) return 0;
  const men = callable(H, who, to);
  return men.length ? 1 + men.reduce((n, p) => n + journey(H, p, to, zone, at).food, 0) : 0;
}

/** A pigeon with the place on a scrap of parchment. */
export function pigeon(H: HeroCore, who: PersonId | 'all', dest: number | 'here', at: At, zone: Zone | undefined): Result {
  const d = H.data(), me = H.me(), to = destination(H, dest, at);
  if (!d || !me || !to) return { ok: false, reason: 'No hero' };
  const men = callable(H, who, to);
  if (!men.length) return { ok: false, reason: 'There is nobody to call: they are with you, or there already.' };
  const cost = pigeonCost(H, who, dest, at, zone);
  if (me.money < cost) return { ok: false, reason: `The bird and their food for the way are ${formatMoney(cost)}; you have ${formatMoney(me.money)}.` };
  me.money -= cost;
  H.sim.state.touch(me);
  let last = 0;
  for (const p of men) {
    const eta = H.day + FLIGHT + journey(H, p, to, zone, at).days;
    last = Math.max(last, eta);
    d.posts![p.id] = { x: to.x, z: to.z, sid: to.sid, state: 'road', eta };
    if (zone?.agent(p.id)) zone.command(p.id, { kind: 'goto', x: to.x, z: to.z });
  }
  H.touch();
  return { ok: true, message: `The pigeon is up (${formatMoney(cost)} with their food). ${men.length === 1 ? men[0].first : `${men.length} men`} will be ${dest === 'here' ? 'with you' : `at ${placeName(H, to.sid)}`} in ${hours(last - H.day)}.` };
}
export const hours = (days: number): string => { const h = Math.max(1, Math.round(days * 24)); return h >= 36 ? `${Math.round(h / 24)} days` : `${h} hour${h === 1 ? '' : 's'}`; };

/** Each tick: the men at their posts are there when he comes by; those on the road arrive; in a fight beside them they lend a hand. */
export function postStep(H: HeroCore, at: At, zone: Zone | undefined): void {
  const d = H.data();
  if (!d?.posts || !at || !zone) return;
  const combat = H.sim.services.combat as { isFighting(id: PersonId): boolean; fightOf?(id: PersonId): number; joinAlly?(id: PersonId, ally: PersonId): boolean } | undefined;
  const fighting = !!combat?.fightOf?.(d.person) && !d.story?.duel;
  const o = { x: 0, z: 0 };
  for (const key of Object.keys(d.posts)) {
    const id = Number(key), post = d.posts[id], p = H.sim.state.persons.get(id);
    if (!p || p.death || !(d.retinue ?? []).includes(id)) { delete d.posts[id]; H.touch(); continue; }
    if (combat?.isFighting(id)) continue;
    const far = Math.hypot(post.x - at.x, post.z - at.z), agent = zone.agent(id);
    if (post.state === 'road') {
      if (H.day < (post.eta ?? 0)) { if (agent && Math.hypot(agent.x - at.x, agent.z - at.z) > SEEN) zone.dismiss?.(id); continue; }
      if (far < 90) {
        // he comes up the road to where his captain is
        const a = at.yaw + Math.PI + (hash01(id, 3) - 0.5) * 1.2, r = agent ? 0 : 38 + hash01(id, 4) * 12;
        if (!agent && zone.summon) {
          let x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
          if (zone.nav && !zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 14, o)) { x = o.x; z = o.z; }
          zone.summon(id, x, z, a + Math.PI, fieldArms(p));
        }
        delete d.posts[id];
        zone.command(id, { kind: 'follow', leader: d.person, distance: 2.5 + (id % 4) * 1.2 });
        H.notify('gain', `${fullName(p)} has come at your call.`);
      } else {
        post.state = 'stay'; delete post.eta;
        zone.dismiss?.(id);
        H.notify('info', `${fullName(p)} is at ${placeName(H, post.sid, post.x, post.z)}, waiting for you.`);
      }
      H.touch();
      continue;
    }
    if (!agent && far < SEEN && zone.summon) {
      let x = post.x + (hash01(id, 1) - 0.5) * 3, z = post.z + (hash01(id, 2) - 0.5) * 3;
      if (zone.nav && !zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 12, o)) { x = o.x; z = o.z; }
      zone.summon(id, x, z, hash01(id, 5) * 6.28, fieldArms(p));
    } else if (agent && far > UNSEEN) zone.dismiss?.(id);
    if (fighting && agent && combat && Math.hypot(agent.x - at.x, agent.z - at.z) < 35) combat.joinAlly?.(id, d.person);
  }
}

// ---------------------------------------------------------------------------------------------
// What the page of his men shows (ui/panels/hero.ts, the Men page)
// ---------------------------------------------------------------------------------------------

export interface ManView {
  id: PersonId; name: string; kind: string; level: number; hurt: number;
  /** 'for good', '3 days more', '48 coins a week'. */
  terms: string;
  /** 'with you', 'stays in Padham', 'on the road to Padham, 3 hours more'. */
  where: string;
  state: 'with' | 'stay' | 'road' | 'waiting';
  /** One of the few who came of themselves, and learns as he learns. */
  friend: boolean;
  /** What a day's drill costs (a level more), and why not. */
  drill: number; whyDrill: string | null;
  /** Within the sound of his voice. */
  near: boolean;
  /** What a pigeon to bring him here would cost (0 = nothing to call). */
  call: number;
}
export interface MenView {
  men: ManView[]; cap: number; wage: number;
  /** The tavern he stands at: whose men drink there, and the companies for hire. */
  tavern: { sid: number; place: string; lord: string; offers: LordOffer[] } | null;
  /** Where a pigeon can send them all, and what it comes to: where he stands first (sid −1), then the places round about. */
  calls: Array<{ dest: number; name: string; cost: number }>;
}

export function menView(H: HeroCore, at: At, zone: Zone | undefined, wage: number): MenView {
  const d = H.data();
  if (!d) return { men: [], cap: 0, wage: 0, tavern: null, calls: [] };
  const men = aliveRetinue(H).map((p): ManView => {
    const post = d.posts?.[p.id], until = d.terms?.[p.id], kind = kindOf(p);
    const w = whereIs(H, p, zone, at);
    const name = post ? placeName(H, post.sid, post.x, post.z) : '';
    return {
      id: p.id, name: fullName(p), kind: WORD[kind], level: p.lvl ?? 1, hurt: Math.round((1 - p.health.hp) * 100),
      friend: isFriend(H, p.id), drill: drillPrice(p.lvl ?? 1), whyDrill: whyNoDrill(H, p),
      terms: isFriend(H, p.id) ? 'your companion: he learns as you learn' : until !== undefined ? `${Math.max(1, Math.ceil(until - H.day))} day${Math.ceil(until - H.day) > 1 ? 's' : ''} more` : d.sworn?.includes(p.id) ? 'for good' : `${formatMoney(HIRE[kind].weekly)} a week`,
      where: post ? (post.state === 'road' ? `on the road to ${name}, ${hours((post.eta ?? H.day) - H.day)} more` : `stays in ${name}`) : d.waiting ? 'waits for your horn' : 'with you',
      state: post ? post.state : d.waiting ? 'waiting' : 'with',
      near: !!at && Math.hypot(w.x - at.x, w.z - at.z) < VOICE,
      call: post ? pigeonCost(H, p.id, 'here', at, zone) : 0,
    };
  });
  const s = at ? H.sim.world.settlementAt(at.x, at.z) ?? H.sim.world.nearestSettlement(at.x, at.z) : undefined;
  const inn = s && at ? (H.sim.state.buildingsAt.get(s.id) ?? []).find((b) => (b.kind === 'tavern' || b.kind === 'alehouse') && b.construction >= 1 && Math.hypot(b.x - at.x, b.z - at.z) < 24) : undefined;
  const lord = s ? lordOf(H, s.id) : undefined;
  const calls: MenView['calls'] = [];
  if (at && men.some((m) => m.state === 'stay' || m.state === 'road')) {
    const here = pigeonCost(H, 'all', 'here', at, zone);
    if (here) calls.push({ dest: -1, name: 'where you stand', cost: here });
    for (const q of [...H.sim.world.settlements].sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z)).slice(0, 10)) {
      const cost = pigeonCost(H, 'all', q.id, at, zone);
      if (cost) calls.push({ dest: q.id, name: q.name, cost });
    }
  }
  return {
    men, cap: retinueCap(H), wage,
    tavern: inn && s ? { sid: s.id, place: s.name, lord: lord ? (lord.id === d.person ? 'Your own' : `${fullName(lord)}'s`) : 'The lord\'s', offers: lordOffers(H, s.id) } : null,
    calls,
  };
}
