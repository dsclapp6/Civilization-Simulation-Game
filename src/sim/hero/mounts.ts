// The hero's own horse (docs/HERO.md §Your horse). Everybody starts with one: an old plough mare nobody else wants, slow and with
// nothing on her but a blanket. Better ones are bought at a stable for money, and the old one is taken in part payment: a rouncey in
// any village, a courser or a quilted destrier in a town, an armoured destrier only in a city. A better horse is faster, and stands
// more in a fight before she goes down.
import { itemKey, parseItemKey } from '../economy/types';
import type { HeroCore } from './campaign';
import { formatMoney } from '../money';

export interface HorseKind {
  tier: number;
  /** "a courser"; the short word for the HUD and the stable's list. */
  name: string;
  about: string;
  /** × the paces of a good riding horse (player/movement.ts). */
  speed: number;
  /** What she stands in a fight (an ordinary knight's horse: 110). */
  hp: number;
  price: number;
  level: number;
  coat: number;
  /** She wears a trapper in the hero's colours. */
  barded: boolean;
}

export const HORSES: readonly HorseKind[] = [
  { tier: 0, name: 'Old Dapple', about: 'an old plough mare: slow, and nothing on her but a blanket', speed: 0.7, hp: 70, price: 0, level: 1, coat: 0x9d9689, barded: false },
  { tier: 1, name: 'a rouncey', about: 'a plain riding horse, a good deal quicker than a plough mare; no armor', speed: 0.88, hp: 110, price: 110, level: 2, coat: 0x7a5032, barded: false },
  { tier: 2, name: 'a courser', about: 'long in the leg and quick: the fastest thing on the road; no armor', speed: 1.04, hp: 130, price: 340, level: 7, coat: 0x3e2a1c, barded: false },
  { tier: 3, name: 'a destrier in a quilted trapper', about: 'a war horse, heavy and brave; the quilting turns arrows and cuts', speed: 0.98, hp: 220, price: 720, level: 13, coat: 0x5a4030, barded: true },
  { tier: 4, name: 'an armored destrier', about: 'the best of the great studs, in mail and plate from the ears to the tail', speed: 1.08, hp: 340, price: 1600, level: 21, coat: 0x2a2422, barded: true },
];
/** What a hired livery horse goes like, against a good riding horse. */
export const LIVERY_SPEED = 0.86;
/** The best horse a village, a town, a city sells. */
export const BEST_AT: Record<string, number> = { village: 1, castle: 2, hamlet: 1, town: 3, city: 4 };
/** Of the price of the old horse, taken off the new one. */
export const PART_EXCHANGE = 0.5;

export function horseOf(H: HeroCore): HorseKind | null { const t = H.data()?.mount; return t === undefined ? null : HORSES[Math.max(0, Math.min(HORSES.length - 1, t))]; }

/** What she wears: over her body, under him, behind him. Bought from a stable keeper, owned for good, put on and taken off at will (Your horse, in the hero's page). */
export type HarnessSlot = 'armor' | 'saddle' | 'bags';
export interface Harness {
  id: string; slot: HarnessSlot; name: string; about: string;
  /** More she stands in a fight; × her pace; more pieces his pack takes; × the chance that a blow throws him. */
  hp?: number; pace?: number; bag?: number; hold?: number;
  price: number; level: number;
  /** The least place that sells it (BEST_AT's ladder: 1 a village, 2 a castle, 3 a town, 4 a city). */
  from: number;
  look?: 'quilt' | 'mail' | 'plate';
}
export const HARNESS: readonly Harness[] = [
  { id: 'quilt', slot: 'armor', name: 'Quilted trapper', about: 'layers of linen from her ears to her knees: turns cuts and spent arrows', hp: 60, pace: 0.99, price: 85, level: 1, from: 1, look: 'quilt' },
  { id: 'mail', slot: 'armor', name: 'Mail trapper', about: 'riveted rings over a quilted lining', hp: 120, pace: 0.965, price: 260, level: 8, from: 2, look: 'mail' },
  { id: 'plate', slot: 'armor', name: 'Plate barding', about: 'a steel face guard and neck lames over the trapper', hp: 190, pace: 0.95, price: 640, level: 15, from: 4, look: 'plate' },
  { id: 'riding_saddle', slot: 'saddle', name: 'Riding saddle', about: 'a light saddle that fits her: she goes a little quicker', pace: 1.05, price: 45, level: 1, from: 1 },
  { id: 'war_saddle', slot: 'saddle', name: 'War saddle', about: 'a high back and pommel: you are half as easily thrown', hold: 0.5, price: 150, level: 6, from: 2 },
  { id: 'saddlebags', slot: 'bags', name: 'Saddlebags', about: 'room for six more pieces of gear', bag: 6, price: 40, level: 1, from: 1 },
  { id: 'panniers', slot: 'bags', name: 'Pack panniers', about: 'room for twelve more pieces; she goes a little slower', bag: 12, pace: 0.97, price: 120, level: 5, from: 3 },
];
export const HARNESS_SLOTS: ReadonlyArray<readonly [HarnessSlot, string]> = [['armor', 'Armor'], ['saddle', 'Saddle'], ['bags', 'Bags']];
export const harnessDef = (id: string | undefined): Harness | undefined => HARNESS.find((h) => h.id === id);

/** What the better horses come in already (HORSES' own trappers), so that a trapper bought for them only adds what it is better by. */
const comesIn = (k: HorseKind): Harness | undefined => (k.tier >= 4 ? harnessDef('plate') : k.barded ? harnessDef('quilt') : undefined);

export function wornHarness(H: HeroCore, slot: HarnessSlot): Harness | undefined { return harnessDef(H.data()?.tackOn?.[slot]); }

/** His horse as she stands: her kind, and what she wears. */
export interface HorseNow extends HorseKind { armor: 'quilt' | 'mail' | 'plate' | null; hold: number; bag: number }
export function horseNow(H: HeroCore): HorseNow | null {
  const k = horseOf(H);
  if (!k) return null;
  const own = comesIn(k), arm = wornHarness(H, 'armor'), sad = wornHarness(H, 'saddle'), bags = wornHarness(H, 'bags');
  const more = arm && (arm.hp ?? 0) > (own?.hp ?? 0) ? arm : undefined;
  return {
    ...k, hp: k.hp + (more ? more.hp! - (own?.hp ?? 0) : 0), speed: k.speed * (more?.pace ?? 1) * (sad?.pace ?? 1) * (bags?.pace ?? 1),
    barded: k.barded || !!more, armor: (more ?? own)?.look ?? null, hold: sad?.hold ?? 1, bag: bags?.bag ?? 0,
  };
}

/** What a stable here has to put on her, and why he cannot have it. */
export function harnessForSale(H: HeroCore, sid: number): Array<{ item: Harness; price: number; why: string | null }> {
  const d = H.data(), me = H.me(), s = H.sim.world.settlements[sid];
  if (!d || !me || !s) return [];
  const best = BEST_AT[s.kind] ?? 1;
  return HARNESS.filter((h) => h.from <= best && !d.harness?.includes(h.id)).map((item) => {
    const price = Math.max(4, Math.round(item.price * (me.might?.buy ?? 1)));
    const why = d.mount === undefined ? 'You have no horse to put it on.' : d.level < item.level ? `At level ${item.level}.` : me.money < price ? `You have ${formatMoney(me.money)}.` : null;
    return { item, price, why };
  });
}

export function buyHarness(H: HeroCore, sid: number, id: string): { ok: boolean; reason?: string; message?: string } {
  const o = harnessForSale(H, sid).find((x) => x.item.id === id), d = H.data(), me = H.me();
  if (!o || !d || !me) return { ok: false, reason: 'They have none.' };
  if (o.why) return { ok: false, reason: o.why };
  me.money -= o.price;
  H.sim.state.touch(me);
  (d.harness ??= []).push(id);
  (d.tackOn ??= {})[o.item.slot] = id;
  H.touch();
  return { ok: true, message: `${o.item.name}: ${formatMoney(o.price)}. She wears it now.` };
}

/** On her back, or (the same piece again) off it. */
export function wearHarness(H: HeroCore, id: string): { ok: boolean; reason?: string; message?: string } {
  const d = H.data(), h = harnessDef(id);
  if (!d || !h || !d.harness?.includes(id)) return { ok: false, reason: 'You have no such thing.' };
  const on = (d.tackOn ??= {});
  if (on[h.slot] === id) delete on[h.slot]; else on[h.slot] = id;
  H.touch();
  return { ok: true };
}

/** She is his: in his household's stable if none stands there, and of this kind from now on. Never a worse one than he has. */
export function giveHorse(H: HeroCore, tier: number): HorseKind | null {
  const d = H.data(), p = H.me();
  const hh = p ? H.sim.state.households.get(p.household) : undefined;
  if (!d || !p || !hh) return null;
  const key = itemKey('horse', 1);
  // (one horse is his, whatever she is called: a gift or a better one takes her stall, it does not fill a second)
  const kept = Object.keys(hh.stores).filter((k) => parseItemKey(k).good === 'horse' && hh.stores[k] > 0);
  const n = kept.reduce((s, k) => s + hh.stores[k], 0);
  if (n !== 1) { for (const k of kept) delete hh.stores[k]; hh.stores[key] = 1; H.sim.state.touchHousehold(hh); }
  if ((d.mount ?? -1) >= tier) return HORSES[d.mount!];
  d.mount = tier;
  H.touch();
  return HORSES[tier];
}

/** What is for sale at a stable here: the kinds above his own that the place keeps. */
export function forSale(H: HeroCore, sid: number): Array<{ kind: HorseKind; price: number; why: string | null }> {
  const d = H.data(), me = H.me(), s = H.sim.world.settlements[sid];
  if (!d || !me || !s) return [];
  const best = BEST_AT[s.kind] ?? 1, have = d.mount ?? -1;
  const off = have > 0 ? Math.round(HORSES[have].price * PART_EXCHANGE) : 0;
  return HORSES.filter((k) => k.tier > have && k.tier > 0 && k.tier <= best).map((kind) => {
    const price = Math.max(10, Math.round((kind.price - off) * (me.might?.buy ?? 1)));
    const why = d.level < kind.level ? `She is no horse for you yet: come back at level ${kind.level}.` : me.money < price ? `She costs ${formatMoney(price)}; you have ${formatMoney(me.money)}.` : null;
    return { kind, price, why };
  });
}

export function buyHorse(H: HeroCore, sid: number, tier: number): { ok: boolean; reason?: string; message?: string } {
  const me = H.me();
  const o = forSale(H, sid).find((x) => x.kind.tier === tier);
  if (!o || !me) return { ok: false, reason: 'They have no such horse.' };
  if (o.why) return { ok: false, reason: o.why };
  const old = horseOf(H);
  me.money -= o.price;
  H.sim.state.touch(me);
  giveHorse(H, tier);
  return { ok: true, message: `${formatMoney(o.price)}, and ${old ? `${old.tier === 0 ? 'Dapple goes to grass' : 'your old horse goes in part payment'}; ` : ''}${o.kind.name} is yours. Whistle (X) and she comes.` };
}
