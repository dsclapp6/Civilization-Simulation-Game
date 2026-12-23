// The hero's own horse (docs/HERO.md §Your horse). Everybody starts with one: an old plough mare nobody else wants, slow and with
// nothing on her but a blanket. Better ones are bought at a stable for money, and the old one is taken in part payment: a rouncey in
// any village, a courser or a quilted destrier in a town, an armoured destrier only in a city. A better horse is faster, and stands
// more in a fight before she goes down.
import { itemKey } from '../economy/types';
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
  { tier: 1, name: 'a rouncey', about: 'a plain riding horse, a good deal quicker than a plough mare; no armour', speed: 0.88, hp: 110, price: 110, level: 2, coat: 0x7a5032, barded: false },
  { tier: 2, name: 'a courser', about: 'long in the leg and quick: the fastest thing on the road; no armour', speed: 1.04, hp: 130, price: 340, level: 7, coat: 0x3e2a1c, barded: false },
  { tier: 3, name: 'a destrier in a quilted trapper', about: 'a war horse, heavy and brave; the quilting turns arrows and cuts', speed: 0.98, hp: 220, price: 720, level: 13, coat: 0x5a4030, barded: true },
  { tier: 4, name: 'an armoured destrier', about: 'the best of the great studs, in mail and plate from the ears to the tail', speed: 1.08, hp: 340, price: 1600, level: 21, coat: 0x2a2422, barded: true },
];
/** What a hired livery horse goes like, against a good riding horse. */
export const LIVERY_SPEED = 0.86;
/** The best horse a village, a town, a city sells. */
export const BEST_AT: Record<string, number> = { village: 1, castle: 2, hamlet: 1, town: 3, city: 4 };
/** Of the price of the old horse, taken off the new one. */
export const PART_EXCHANGE = 0.5;

export function horseOf(H: HeroCore): HorseKind | null { const t = H.data()?.mount; return t === undefined ? null : HORSES[Math.max(0, Math.min(HORSES.length - 1, t))]; }

/** She is his: in his household's stable if none stands there, and of this kind from now on. Never a worse one than he has. */
export function giveHorse(H: HeroCore, tier: number): HorseKind | null {
  const d = H.data(), p = H.me();
  const hh = p ? H.sim.state.households.get(p.household) : undefined;
  if (!d || !p || !hh) return null;
  const key = itemKey('horse', 1);
  if (![...Object.keys(hh.stores)].some((k) => k.startsWith('horse:') && hh.stores[k] >= 1)) { hh.stores[key] = (hh.stores[key] ?? 0) + 1; H.sim.state.touchHousehold(hh); }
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
