// Hero pass, second round (docs/HERO.md §War and lands): the lord's garrison and the lads who join it, the places the lord
// can be urged to take (villages first), the places that become the hero's own from his third conquest, their rents, and
// the men he hires at a tavern who follow him and fight at his side.
import type { HeldItem } from '../../core/view';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { ageYears, fullName, NONE, TITLE_RANK, type Person, type PersonId, type Title } from '../state';
import type { CareerId } from '../careers';
import { formatMoney } from '../money';
import { AID_MEN, aidCount, treatyDay } from './treaties';
import { followers } from './company';
import type { HeroSave } from './types';
import { MAX_LEVEL } from './types';
import { menAtLevel, nextMenLevel } from './progress';

/** What the campaign side needs of the hero runtime (index.ts). */
export interface HeroCore {
  readonly sim: Simulation;
  readonly day: number;
  data(): HeroSave | null;
  me(): Person | undefined;
  notify(kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string): void;
  gainXp(n: number, why: string): void;
  touch(): void;
  houseOfPerson(id: PersonId): number;
  levelAt(x: number, z: number): number;
  /** The House of a settlement's holder if it is foreign to the liege's realm (a place he may be urged to take), else 0. */
  foreignHouseOf(sid: number): number;
}

export const SOLDIERING: ReadonlySet<CareerId> = new Set<CareerId>(['soldier', 'archer', 'man_at_arms', 'sergeant', 'crossbowman', 'knight']);
/** The liege's seat holds this many fighting men when the hero first rides out. */
export const GARRISON_START = 40;
/** …and a lad finishes his drill and joins them every few days, up to the cap. */
export const TRAIN_EVERY = 2;
export const GARRISON_CAP = 90;
/** From this conquest on, the place taken is the hero's own. */
export const OWN_FROM = 3;
/** Rent a held place pays the hero, per resident per day (pence). */
export const RENT = 0.025;

export type HireKind = 'levy' | 'archer' | 'man_at_arms' | 'knight';
export const HIRE: Readonly<Record<HireKind, { label: string; career: CareerId; price: number; weekly: number; level: number }>> = {
  levy: { label: 'a spearman', career: 'soldier', price: 30, weekly: 6, level: 0 },
  archer: { label: 'an archer', career: 'archer', price: 48, weekly: 9, level: 1 },
  man_at_arms: { label: 'a man-at-arms', career: 'man_at_arms', price: 90, weekly: 16, level: 3 },
  knight: { label: 'a knight-errant', career: 'knight', price: 240, weekly: 36, level: 7 },
};
/** Level at which taverns' sellswords will take the hero's coin, unless he already holds a place. */
export const HIRE_LEVEL = 6;

export interface TargetView { sid: number; name: string; kind: string; dist: number; level: number }

/** Those who serve in a place's garrison. Not the people of a tale or a camp, though the rolls have them there too: the captain with
 *  the keys, the men in the cells and their keepers, a traveller of the roads, or one the hero has freed and taken with him. */
export function soldiersAt(sim: Simulation, sid: number): Person[] {
  return sim.state.residentsOf(sid).filter((p) => !p.death && !p.flags.captive && !p.flags.camp && SOLDIERING.has(p.career));
}

/** The liege's seat gets its full garrison on the first morning (men of his House, drilled). */
export function ensureGarrison(H: HeroCore): void {
  const d = H.data();
  if (!d || d.garrisonSet) return;
  d.garrisonSet = true;
  d.trainedAt = Math.floor(H.day);
  const have = soldiersAt(H.sim, d.home).length;
  const n = GARRISON_START - have;
  const mil = H.sim.services.military as { garrison?(sid: number, counts: Record<string, number>): number } | undefined;
  if (n > 0 && mil?.garrison) mil.garrison(d.home, garrisonMix(n));
  H.touch();
}

/** A garrison of n: spearmen, three in ten archers, men-at-arms, and a few knights on their destriers. */
export function garrisonMix(n: number): Record<string, number> {
  const knights = n >= 8 ? Math.max(1, Math.round(n * 0.08)) : 0;
  const archers = Math.round(n * 0.3), mats = Math.round(n * 0.12);
  return { levy: Math.max(0, n - archers - mats - knights), archer: archers, man_at_arms: mats, knight: knights };
}

/** The men a place keeps to hold it (a hamlet a handful, a city a strong garrison). */
export function defenceOf(kind: string): number {
  return kind === 'hamlet' ? 6 : kind === 'village' ? 10 : kind === 'town' ? 18 : kind === 'city' ? 28 : 12;
}

/** The soldiers of a place who are there (those away with a host cannot hold its walls, nor be called to another). */
function atHome(sim: Simulation, sid: number): number {
  const mil = sim.services.military as { armyOf?(person: number): number } | undefined;
  return soldiersAt(sim, sid).filter((p) => !mil?.armyOf?.(p.id)).length;
}

/** Before an attack the place's lord sends for men: its garrison is made up to `defenceOf`, a mix of arms. */
export function stiffen(sim: Simulation, sid: number): number {
  const s = sim.world.settlements[sid];
  if (!s) return 0;
  const need = defenceOf(s.kind) - atHome(sim, sid);
  const mil = sim.services.military as { garrison?(sid: number, counts: Record<string, number>): number } | undefined;
  return need > 0 && mil?.garrison ? mil.garrison(sid, garrisonMix(need)) : 0;
}

/** A lord about to march calls his men in: his seat's soldiers are made up to n. */
export function callIn(sim: Simulation, sid: number, n: number): number {
  const need = sid >= 0 ? n - atHome(sim, sid) : 0;
  const mil = sim.services.military as { garrison?(sid: number, counts: Record<string, number>): number } | undefined;
  return need > 0 && mil?.garrison ? mil.garrison(sid, garrisonMix(need)) : 0;
}

/** The men of a hero's own host have marched with him: each is brought up to a good half of his level (a man-at-arms or a knight a
 *  little above it), and nobody is made worse than he was. Without it a hero of the fifth act led recruits of the first. */
export function seasoned(sim: Simulation, men: readonly number[]): void {
  const hero = sim.state.persons.get(sim.state.run.playerId)?.might?.level ?? 0;
  if (!hero) return;
  const hs = sim.services.hero as { levelFor?(id: number): number } | undefined;
  for (const id of men) {
    const p = sim.state.persons.get(id);
    if (!p || p.death || p.might) continue;
    const trained = p.career === 'knight' ? 4 : p.career === 'man_at_arms' || p.career === 'sergeant' ? 2 : SOLDIERING.has(p.career) ? 0 : -2;
    const want = Math.max(1, Math.min(MAX_LEVEL, Math.round(hero * 0.6) + trained));
    const now = p.lvl ?? hs?.levelFor?.(id) ?? 1;
    if (want > now) { p.lvl = want; sim.state.touch(p); }
  }
}

/** Every few days a lad of the seat (16 to 21, no trade of his own or a labourer's) finishes his drill and takes up the spear. */
export function trainLads(H: HeroCore): void {
  const d = H.data();
  if (!d) return;
  const today = Math.floor(H.day);
  if (today - (d.trainedAt ?? today) < TRAIN_EVERY) return;
  d.trainedAt = today;
  const sim = H.sim;
  if (soldiersAt(sim, d.home).length >= GARRISON_CAP) return;
  const lads = sim.state.residentsOf(d.home).filter((p) => !p.death && p.sex === 'm' && p.estate !== 'noble' && p.estate !== 'clergy'
    && !SOLDIERING.has(p.career) && (p.career === 'none' || p.career === 'labourer' || p.career === 'child' || p.career === 'farmhand' as CareerId)
    && ageYears(p, H.day) >= 16 && ageYears(p, H.day) < 22 && p.id !== d.person);
  const place = sim.world.settlements[d.home]?.name ?? 'the seat';
  if (lads.length) {
    const lad = lads[Math.floor(((today * 7919) % 997) / 997 * lads.length)];
    // every third lad has the eye for the bow: he is drilled at the butts, not with the spear
    const bow = today % 3 === 0;
    lad.career = bow ? 'archer' : 'soldier';
    lad.careerStage = 0;
    lad.skills.melee = Math.max(lad.skills.melee, 500);
    if (bow) lad.skills.archery = Math.max(lad.skills.archery, 1800);
    sim.state.touch(lad);
    H.notify('info', `${fullName(lad)}, a lad of ${Math.floor(ageYears(lad, H.day))} from ${place}, has finished his drill ${bow ? 'at the butts and joins the garrison as an archer' : 'and joins the garrison'}.`);
  } else {
    // no lad at home: a young man comes in from the farms to take the lord's shilling
    const mil = sim.services.military as { garrison?(sid: number, counts: Record<string, number>): number } | undefined;
    const bow = today % 3 === 0;
    if (mil?.garrison?.(d.home, bow ? { archer: 1 } : { levy: 1 })) H.notify('info', `A young man from the farms about ${place} ${bow ? 'takes up the bow' : 'takes up the spear'} in the garrison.`);
  }
  H.touch();
}

/** Places the liege may be urged to take, nearest his seat first; villages only until the hero has won `OWN_FROM - 1` places. */
export function targets(H: HeroCore, max = 6): TargetView[] {
  const d = H.data();
  if (!d) return [];
  const world = H.sim.world;
  const home = world.settlements[d.home];
  if (!home) return [];
  const all: TargetView[] = [];
  for (const s of world.settlements) {
    if (s.id === d.home || s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery') continue;
    if ((d.held ?? []).includes(s.id)) continue;
    const dist = Math.hypot(s.x - home.x, s.z - home.z);
    if (dist > 7000) continue;
    if (!H.foreignHouseOf(s.id)) continue;
    all.push({ sid: s.id, name: s.name, kind: s.kind, dist: Math.round(dist), level: H.levelAt(s.x, s.z) });
  }
  const easy = (d.conquests ?? 0) < OWN_FROM - 1;
  const small = all.filter((t) => t.kind === 'village' || t.kind === 'hamlet');
  const list = easy && small.length ? small : all;
  return list.sort((a, b) => a.dist - b.dist).slice(0, max);
}

/** Renown the hero must have to urge his lord to a war of his choosing. */
export function urgeCost(d: HeroSave): number { return 12 + 4 * (d.conquests ?? 0); }

/** The settlement's own lordship (the highest secular title seated there). */
export function titleOfPlace(sim: Simulation, sid: number): Title | undefined {
  let best: Title | undefined;
  for (const t of sim.state.titles.values()) {
    if (t.place !== sid || t.kind === 'kingdom' || t.kind === 'abbey' || t.kind === 'see') continue;
    if (!best || TITLE_RANK[t.kind] > TITLE_RANK[best.kind]) best = t;
  }
  return best;
}

/** A place the liege's host took with the hero in the task: counted, and from the third on given to him. */
export function conquered(H: HeroCore, sid: number, /** Won for his lord and nobody else: it does not count towards a place of his own. */ forLord = false): void {
  const d = H.data();
  const me = H.me();
  if (!d || !me) return;
  if (!forLord) d.conquests = (d.conquests ?? 0) + 1;
  const s = H.sim.world.settlements[sid];
  const name = s?.name ?? 'the place';
  const t = titleOfPlace(H.sim, sid);
  const pol = H.sim.services.politics as { bestow?(title: number, to: PersonId, liege: PersonId, why: string): { ok: boolean; reason?: string } } | undefined;
  const alone = d.liege === d.person; // (he serves nobody: usurp.ts)
  if ((forLord || (d.conquests ?? 0) < OWN_FROM) && !alone) {
    // the lordship goes to his lord, and so do its flags (sim/heraldry.ts)
    if (t && d.liege && t.holder !== d.liege) pol?.bestow?.(t.id, d.liege, NONE, 'won by the sword');
    if (forLord) { H.notify('gain', `${name} is your lord's, and everybody knows who gave it to him.`); d.renown += 20; H.touch(); return; }
    const left = OWN_FROM - (d.conquests ?? 0);
    H.notify('gain', `${name} is your lord's. ${left === 1 ? 'Win him one more place' : `Win him ${left} more places`} and the next will be given to you.`);
    H.touch();
    return;
  }
  const r = t && pol?.bestow ? pol.bestow(t.id, me.id, alone ? NONE : d.liege, 'won by his sword') : { ok: false, reason: 'no lordship' };
  if (r.ok) {
    d.held = [...new Set([...(d.held ?? []), sid])];
    d.renown += 10;
    H.notify('gain', alone ? `${name} is yours! Its rents come to you, and its men will answer you.` : `${name} is yours! Your lord gives you ${t!.name} to hold of him. Its rents come to you, and its men will answer you.`);
  } else H.notify('info', `${name} is taken, but there is no lordship there to give.`);
  H.touch();
}

/** Places the hero still holds (a lordship of the place in his name). */
export function heldPlaces(H: HeroCore): number[] {
  const d = H.data();
  const me = H.me();
  if (!d || !me) return [];
  return (d.held ?? []).filter((sid) => { const t = titleOfPlace(H.sim, sid); return !!t && t.holder === me.id; });
}

/** Daily: the rents of the hero's places, and the wages of his hired men. */
export function daily(H: HeroCore): void {
  const d = H.data();
  const me = H.me();
  if (!d || !me) return;
  const today = Math.floor(H.day);
  if ((d.incomeAt ?? -1) >= today) return;
  d.incomeAt = today;
  let rent = 0;
  for (const sid of heldPlaces(H)) rent += H.sim.state.residentsOf(sid).length * RENT;
  rent = Math.round(rent * 100) / 100;
  if (rent > 0) { me.money += rent; d.rentTotal = (d.rentTotal ?? 0) + rent; }
  // and what the places he has treaties with pay (treaties.ts)
  const pay = treatyDay(H);
  if (pay > 0) {
    me.money += pay;
    H.sim.state.touch(me);
    if (today % 7 === 0) H.notify('gain', `Your treaties pay you ${formatMoney(Math.round(pay * 7))} a week.`);
  }
  // the retinue is paid weekly
  if (today % 7 === 0 && (d.retinue ?? []).some((id) => waged(H, id))) {
    const due = retinueWage(H);
    if (me.money >= due) {
      me.money -= due;
      H.notify('info', `You pay your men their week's wage: ${formatMoney(due)}.${rent > 0 ? ` Your places paid you ${formatMoney(Math.round(rent * 7))} this week.` : ''}`);
    } else {
      const left = (d.retinue ?? []).filter((id) => waged(H, id)).length;
      dismissRetinue(H, true);
      H.notify('loss', `You could not pay your men (${formatMoney(due)}): all ${left} of them have gone.`);
    }
  }
  H.sim.state.touch(me);
  H.touch();
}

export function aliveRetinue(H: HeroCore): Person[] {
  const d = H.data();
  return (d?.retinue ?? []).map((id) => H.sim.state.persons.get(id)).filter((p): p is Person => !!p && !p.death && !p.flags.captive);
}

const waged = (H: HeroCore, id: PersonId): boolean => !H.data()?.sworn?.includes(id) && H.data()?.terms?.[id] === undefined;

export function retinueWage(H: HeroCore): number {
  // (one who is his for good, or was paid for his week beforehand, wants no wage: companions.ts)
  return aliveRetinue(H).filter((p) => waged(H, p.id)).reduce((sum, p) => sum + (p.career === 'knight' ? HIRE.knight.weekly : p.career === 'man_at_arms' ? HIRE.man_at_arms.weekly : p.career === 'archer' ? HIRE.archer.weekly : HIRE.levy.weekly), 0);
}

export function retinueCap(H: HeroCore): number {
  const d = H.data();
  if (!d) return 0;
  return Math.min(24, menAtLevel(d.level) + 2 * heldPlaces(H).length + AID_MEN * aidCount(H));
}

/** He leads as many as he can: how many, and what would bring more. */
export function fullWords(H: HeroCore): string {
  const n = retinueCap(H), next = nextMenLevel(H.data()?.level ?? 1);
  return `You can lead ${n} ${n === 1 ? 'man' : 'men'}${next ? `: another at level ${next}` : ''}. A place of your own brings two more.`;
}

/** Why the hero cannot hire now, or null. */
export function cannotHire(H: HeroCore, kind: HireKind): string | null {
  const d = H.data();
  const me = H.me();
  if (!d || !me) return 'No hero';
  if (d.level < HIRE_LEVEL && heldPlaces(H).length === 0) return `Sellswords follow a name: come back at level ${HIRE_LEVEL}, or with a place of your own.`;
  const def = HIRE[kind];
  if (d.level < HIRE_LEVEL + def.level * 2 && heldPlaces(H).length === 0) return `${def.label[0].toUpperCase()}${def.label.slice(1)} wants a captain of level ${HIRE_LEVEL + def.level * 2}.`;
  if (aliveRetinue(H).length >= retinueCap(H)) return fullWords(H);
  if (me.money < def.price) return `${formatMoney(def.price)} to hire ${def.label}; you have ${formatMoney(me.money)}.`;
  return null;
}

/** Hires a man at a tavern: he follows the hero, fights beside him, and is paid weekly. */
export function hire(H: HeroCore, kind: HireKind): { ok: boolean; reason?: string; message?: string } {
  const why = cannotHire(H, kind);
  if (why) return { ok: false, reason: why };
  const d = H.data()!;
  const me = H.me()!;
  const def = HIRE[kind];
  const s = H.sim.world.settlements[me.settlement] ?? H.sim.world.settlements[d.home];
  const rng = H.sim.rng('hero.hire');
  const p = createPerson(H.sim.state, rng, {
    culture: s.culture, sex: 'm', age: rng.range(20, 38), day: H.day, settlement: s.id, settlementName: s.name,
    house: NONE, career: def.career, stage: kind === 'knight' ? 2 : 1, tier: kind === 'knight' ? 4 : kind === 'man_at_arms' ? 3 : 2, estate: 'free',
  });
  p.flags.camp = true; // he lives at the hero's side, not in a house of the place
  p.lvl = Math.max(1, Math.min(MAX_LEVEL, d.level - 2 + def.level));
  p.skills.melee = Math.max(p.skills.melee, kind === 'knight' ? 3200 : kind === 'man_at_arms' ? 2400 : 900);
  if (kind === 'knight') p.skills.riding = Math.max(p.skills.riding, 2400);
  if (kind === 'archer') p.skills.archery = Math.max(p.skills.archery, 2600);
  H.sim.state.touch(p);
  me.money -= def.price;
  H.sim.state.touch(me);
  d.retinue = [...(d.retinue ?? []), p.id];
  H.touch();
  return { ok: true, message: `${fullName(p)}, ${def.label}, takes your coin (${formatMoney(def.price)}, then ${formatMoney(def.weekly)} a week). He follows you.` };
}

/** Pays off his men; `quiet`: only those who want a wage he has not got. */
export function dismissRetinue(H: HeroCore, quiet = false): void {
  const d = H.data();
  if (!d) return;
  const zone = (H.sim.services as { zone?: { dismiss?(id: PersonId): void } }).zone;
  const go = (d.retinue ?? []).filter((id) => !quiet || waged(H, id)), n = go.length;
  for (const id of go) { zone?.dismiss?.(id); if (d.posts) delete d.posts[id]; if (d.terms) delete d.terms[id]; }
  d.retinue = (d.retinue ?? []).filter((id) => !go.includes(id));
  d.sworn = (d.sworn ?? []).filter((id) => !go.includes(id));
  if (!quiet && n) H.notify('info', `You pay off your ${n} men and they go their ways.`);
  H.touch();
}

/** What a man who follows the hero carries: a bow, a sword and heater, a bill, or a spear and round shield. */
export function fieldArms(p: Person): { main: HeldItem; off: HeldItem } {
  if (p.career === 'archer') return { main: 'shortbow', off: 'none' };
  if (p.career === 'knight') return { main: 'sword', off: 'shield_heater' };
  if (p.career === 'man_at_arms' && p.id % 2) return { main: 'bill', off: 'none' };
  return { main: 'spear', off: p.career === 'man_at_arms' ? 'shield_heater' : 'shield_round' };
}

/** Each second: the hired men are beside the hero (summoned and following), and in any fight he is in, they join him. */
export function retinueStep(H: HeroCore, zone: { agent(id: PersonId): unknown; summon?(id: PersonId, x: number, z: number, yaw?: number, o?: { main?: HeldItem; off?: HeldItem }): void; command(id: PersonId, o: { kind: 'follow'; leader: PersonId; distance?: number }): void } | undefined,
  at: { x: number; z: number } | null, combat: { fightOf?(id: PersonId): number; joinAlly?(id: PersonId, ally: PersonId): boolean; isFighting(id: PersonId): boolean } | undefined): void {
  const d = H.data();
  const me = H.me();
  if (!d || !me || !at || !zone) return;
  const own = aliveRetinue(H);
  if (own.length !== (d.retinue ?? []).length) { d.retinue = own.map((p) => p.id); H.touch(); }
  const men = followers(H, own);
  // a duel of the tale is fought alone: the men stand and watch
  const fighting = !!combat?.fightOf?.(me.id) && !d.story?.duel;
  men.forEach((p, i) => {
    if (!zone.agent(p.id) && zone.summon) {
      const a = (i / Math.max(1, men.length)) * Math.PI * 2;
      zone.summon(p.id, at.x - Math.sin(a) * 4, at.z - Math.cos(a) * 4, 0, fieldArms(p));
      zone.command(p.id, { kind: 'follow', leader: me.id, distance: 2.5 + (i % 4) * 1.2 });
    }
    if (fighting && combat && !combat.isFighting(p.id)) combat.joinAlly?.(p.id, me.id);
  });
}
