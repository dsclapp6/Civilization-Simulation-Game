// Companies for hire (docs/HERO.md §Men for hire): at a tavern a whole company can be had for a few days — spearmen, archers, a
// man-at-arms or two under a captain, fewer and rawer in a village, more and better in a city. They are paid at once, wait where they
// drink, and come when the hero sounds his horn: up the road at a run, into whatever he is in the middle of. Sent away, they wait
// again. When the days are out they go, unless he buys more at a tavern. The men he keeps himself (campaign.ts) can be told to wait
// and called with the same horn.
import { hash01, hash3 } from '../../core/math';
import type { CareerId } from '../careers';
import { formatMoney } from '../money';
import type { HeldItem } from '../../core/view';
import { createPerson } from '../people';
import { fullName, NONE, type Person, type PersonId } from '../state';
import { fieldArms, HIRE, type HeroCore, type HireKind } from './campaign';
import { MAX_LEVEL, type HeroSave } from './types';

export interface Company {
  name: string;
  captain: PersonId;
  men: PersonId[];
  /** Day the contract runs out. */
  until: number;
  /** Where they wait. */
  home: number;
  /** At the hero's side now. */
  out: boolean;
}

export interface CompanyOffer { index: number; name: string; mix: Record<HireKind, number>; size: number; level: number; days: number; price: number; need: number }

const NAMES = [
  'the Black Boars', 'the Ash Spears', 'the Red Hounds', 'the March Wolves', 'the Broken Crown', 'the Grey Company', 'the Salt Road Men', 'the Free Lances',
  'the Crow Banner', 'the Long Knives', 'the Oak Shields', 'the Sons of Nobody', 'the Winter Company', 'the Iron Pennies', 'the Hanged Man\'s Guard',
] as const;
/** Days a contract runs. */
export const CONTRACT_DAYS = 6;
/** What the men cost for those days, of what they would cost to keep for good. */
const SHARE = 0.4;
/** Seconds from the horn to the first of them on the road. */
export const COMING = 6;
/** How far off they come into sight (m). */
const FROM_MIN = 42, FROM_MAX = 60;

const SIZES: Record<string, ReadonlyArray<Record<HireKind, number>>> = {
  hamlet: [], village: [{ levy: 3, archer: 1, man_at_arms: 0, knight: 0 }],
  town: [{ levy: 3, archer: 2, man_at_arms: 1, knight: 0 }, { levy: 2, archer: 4, man_at_arms: 0, knight: 0 }],
  city: [{ levy: 4, archer: 2, man_at_arms: 2, knight: 0 }, { levy: 1, archer: 6, man_at_arms: 1, knight: 0 }, { levy: 2, archer: 3, man_at_arms: 4, knight: 2 }],
};

/** The companies drinking at the taverns of a place this week. The same place and week always have the same ones. */
export function companyOffers(H: HeroCore, sid: number): CompanyOffer[] {
  const d = H.data();
  const s = H.sim.world.settlements[sid];
  if (!d || !s) return [];
  const week = Math.floor(H.day / 7);
  const area = H.levelAt(s.x, s.z);
  return (SIZES[s.kind] ?? SIZES.village).map((mix, i) => {
    const size = mix.levy + mix.archer + mix.man_at_arms + mix.knight;
    const level = Math.max(1, Math.min(MAX_LEVEL, Math.round(Math.max(area, d.level - 2) + i)));
    const base = (Object.keys(mix) as HireKind[]).reduce((n, k) => n + mix[k] * HIRE[k].price, 0);
    return {
      index: i, name: NAMES[Math.floor(hash01(sid * 31 + i, week, 71) * NAMES.length)], mix, size, level, days: CONTRACT_DAYS,
      price: Math.round(base * SHARE * (1 + level / 25)), need: s.kind === 'village' || s.kind === 'hamlet' ? 8 : 10 + i * 5,
    };
  });
}

export function describeMix(m: Record<HireKind, number>): string {
  const w: Array<[HireKind, string, string]> = [['levy', 'spearman', 'spearmen'], ['archer', 'archer', 'archers'], ['man_at_arms', 'man-at-arms', 'men-at-arms'], ['knight', 'knight', 'knights']];
  return w.filter(([k]) => m[k] > 0).map(([k, one, many]) => `${m[k]} ${m[k] === 1 ? one : many}`).join(', ');
}

export function aliveCompany(H: HeroCore): Person[] {
  return (H.data()?.company?.men ?? []).map((id) => H.sim.state.persons.get(id)).filter((p): p is Person => !!p && !p.death && !p.flags.captive);
}

export function cannotEngage(H: HeroCore, o: CompanyOffer): string | null {
  const d = H.data(), me = H.me();
  if (!d || !me) return 'No hero';
  if (aliveCompany(H).length) return `You have ${d.company!.name} in your pay already.`;
  if (d.level < o.need) return `Their captain wants a man of level ${o.need} to lead them.`;
  if (me.money < o.price) return `${formatMoney(o.price)} for ${o.days} days; you have ${formatMoney(me.money)}.`;
  return null;
}

const CAREER: Record<HireKind, CareerId> = { levy: 'soldier', archer: 'archer', man_at_arms: 'man_at_arms', knight: 'knight' };

export function engageCompany(H: HeroCore, sid: number, index: number): { ok: boolean; reason?: string; message?: string } {
  const o = companyOffers(H, sid)[index];
  const d = H.data(), me = H.me();
  if (!o || !d || !me) return { ok: false, reason: 'They have gone.' };
  const why = cannotEngage(H, o);
  if (why) return { ok: false, reason: why };
  const s = H.sim.world.settlements[sid];
  const rng = H.sim.rng('hero.hire');
  const men: PersonId[] = [];
  let captain = 0;
  for (const k of ['knight', 'man_at_arms', 'levy', 'archer'] as const) {
    for (let i = 0; i < o.mix[k]; i++) {
      const p = createPerson(H.sim.state, rng, {
        culture: s.culture, sex: 'm', age: rng.range(20, 44), day: H.day, settlement: s.id, settlementName: s.name, house: NONE,
        career: CAREER[k], stage: k === 'knight' ? 2 : 1, tier: k === 'knight' ? 4 : k === 'man_at_arms' ? 3 : 2, estate: 'free',
      });
      p.flags.camp = true;
      p.lvl = Math.min(MAX_LEVEL, o.level + (men.length === 0 ? 2 : 0) + (k === 'knight' ? 2 : k === 'man_at_arms' ? 1 : 0));
      p.skills.melee = Math.max(p.skills.melee, k === 'knight' ? 3200 : k === 'man_at_arms' ? 2400 : 1200);
      if (k === 'archer') { p.skills.archery = Math.max(p.skills.archery, 2600); p.inventory.shortbow = 1; }
      H.sim.state.touch(p);
      if (!men.length) captain = p.id;
      men.push(p.id);
    }
  }
  me.money -= o.price;
  H.sim.state.touch(me);
  d.company = { name: o.name, captain, men, until: H.day + o.days, home: sid, out: false };
  H.touch();
  return { ok: true, message: `${fullName(H.sim.state.persons.get(captain)!)} takes your ${formatMoney(o.price)}. ${cap(o.name)} are yours for ${o.days} days: sound your horn when you want them, and they will come.` };
}
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

/** More days for the company in his pay (at any tavern). */
export function extendCompany(H: HeroCore): { ok: boolean; reason?: string; message?: string } {
  const d = H.data(), me = H.me();
  const c = d?.company;
  if (!d || !me || !c) return { ok: false, reason: 'You have no company.' };
  const price = extendPrice(H);
  if (me.money < price) return { ok: false, reason: `${formatMoney(price)} for ${CONTRACT_DAYS} days more; you have ${formatMoney(me.money)}.` };
  me.money -= price;
  c.until += CONTRACT_DAYS;
  H.sim.state.touch(me); H.touch();
  return { ok: true, message: `${cap(c.name)} stay ${CONTRACT_DAYS} days more, for ${formatMoney(price)}.` };
}
export function extendPrice(H: HeroCore): number {
  return Math.round(aliveCompany(H).reduce((n, p) => n + HIRE[p.career === 'knight' ? 'knight' : p.career === 'man_at_arms' ? 'man_at_arms' : p.career === 'archer' ? 'archer' : 'levy'].price, 0) * SHARE * 1.1);
}

/** Who follows him now: his own men unless they were told to wait, and the company when it has been called. */
export function followers(H: HeroCore, own: readonly Person[]): Person[] {
  const d = H.data();
  if (!d) return [];
  return [...(d.waiting ? [] : own.filter((p) => !d.posts?.[p.id])), ...(d.company?.out ? aliveCompany(H) : [])];
}

let horn = -1;
export function resetHorn(): void { horn = -1; }

/** Is there anybody to come if he blows? */
export function canCall(H: HeroCore, own: number): boolean {
  const d = H.data();
  return !!d && horn < 0 && ((!!d.waiting && own > 0) || (!!d.company && !d.company.out && aliveCompany(H).length > 0));
}
export function anyOut(H: HeroCore, own: number): boolean {
  const d = H.data();
  return !!d && ((!d.waiting && own > 0) || !!d.company?.out);
}

export function soundHorn(H: HeroCore, own: number): { ok: boolean; reason?: string; message?: string } {
  const d = H.data();
  if (!d) return { ok: false, reason: 'No hero' };
  if (!canCall(H, own)) return { ok: false, reason: 'There is nobody to call.' };
  horn = COMING;
  return { ok: true, message: `You sound your horn. ${d.company && !d.company.out ? cap(d.company.name) : 'Your men'} are on their way.` };
}

export function standDown(H: HeroCore, zone: { dismiss?(id: PersonId): void } | undefined): { ok: boolean; reason?: string; message?: string } {
  const d = H.data();
  if (!d) return { ok: false, reason: 'No hero' };
  if (H.sim.services.combat?.isFighting(d.person)) return { ok: false, reason: 'Not in the middle of a fight.' };
  // (the company goes off; his own men are told one by one where to stay, companions.ts, and only the tale sends them all home)
  if (d.company?.out) { for (const id of d.company.men) zone?.dismiss?.(id); d.company.out = false; }
  else { for (const id of d.retinue ?? []) if (!d.posts?.[id]) zone?.dismiss?.(id); if (d.retinue?.some((id) => !d.posts?.[id])) d.waiting = true; }
  H.touch();
  return { ok: true, message: 'You send your men off to wait. Sound your horn when you want them.' };
}

/** The horn has been heard: where each of them comes into sight, a stone's throw or two away. Returns true when they are here. */
export function hornStep(H: HeroCore, dt: number, at: { x: number; z: number; yaw: number }, own: readonly Person[], zone: {
  agent(id: PersonId): unknown; summon?(id: PersonId, x: number, z: number, yaw?: number, o?: { main?: HeldItem; off?: HeldItem }): void; command(id: PersonId, o: { kind: 'follow'; leader: PersonId; distance?: number }): void;
  nav?: { walkable(x: number, z: number): boolean; nearestWalkable(x: number, z: number, r: number, o: { x: number; z: number }): boolean };
} | undefined): boolean {
  if (horn < 0) return false;
  horn -= dt;
  if (horn > 0) return false;
  horn = -1;
  const d = H.data();
  if (!d || !zone?.summon) return false;
  const men = [...(d.waiting ? own.filter((p) => !d.posts?.[p.id]) : []), ...(d.company && !d.company.out ? aliveCompany(H) : [])];
  d.waiting = false;
  if (d.company) d.company.out = true;
  H.touch();
  const o = { x: 0, z: 0 };
  // from behind him, together
  const a0 = at.yaw + Math.PI + (hash3(Math.floor(H.day * 100), 5) % 100 / 100 - 0.5) * 1.6;
  men.forEach((p, i) => {
    const a = a0 + ((i % 5) - 2) * 0.05, r = FROM_MIN + (FROM_MAX - FROM_MIN) * (Math.floor(i / 5) / 3);
    let x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
    if (zone.nav && !zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 14, o)) { x = o.x + (i % 3) * 0.8; z = o.z + Math.floor(i / 3) * 0.8; }
    zone.summon!(p.id, x, z, Math.atan2(at.x - x, at.z - z), fieldArms(p));
    zone.command(p.id, { kind: 'follow', leader: d.person, distance: 2.5 + (i % 5) * 1.1 });
  });
  if (men.length) H.notify('gain', `${d.company?.out && men.length > own.length ? cap(d.company.name) : 'Your men'} have come: ${men.length} at your back.`);
  return true;
}

/** Hourly: a contract that has run out; a company of which nobody is left. */
export function companyHourly(H: HeroCore, zone: { dismiss?(id: PersonId): void } | undefined): void {
  const d = H.data();
  const c = d?.company;
  if (!d || !c) return;
  const left = aliveCompany(H);
  if (!left.length) { d.company = undefined; H.touch(); H.notify('loss', `There is nobody left of ${c.name}.`); return; }
  if (left.length !== c.men.length) { c.men = left.map((p) => p.id); if (!c.men.includes(c.captain)) c.captain = c.men[0]; H.touch(); }
  if (H.day < c.until) {
    if (c.until - H.day < 1 && c.until - H.day > 1 - 1 / 24) H.notify('warn', `${cap(c.name)} have one day left in your pay. Any tavern will do to buy more.`);
    return;
  }
  if (left.some((p) => H.sim.services.combat?.isFighting(p.id))) return;
  for (const p of left) { zone?.dismiss?.(p.id); H.sim.state.forgetPerson(p); }
  d.company = undefined;
  H.touch();
  H.notify('info', `The days you paid for are out. ${cap(c.name)} shoulder their spears and go.`);
}

/** What the Hero page shows of it. */
export function companyView(H: HeroCore): { name: string; men: number; days: number; out: boolean; place: string } | null {
  const c = H.data()?.company;
  return c ? { name: cap(c.name), men: aliveCompany(H).length, days: Math.max(0, Math.ceil(c.until - H.day)), out: c.out, place: H.sim.world.settlements[c.home]?.name ?? '' } : null;
}
export type { HeroSave };
