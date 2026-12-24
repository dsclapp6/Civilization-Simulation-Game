// Everyone deals a little (owner's request, Dec 2026; docs/ECONOMY.md §Trading with people). A market has stalls and a smith has his shop, but any
// grown man or woman may buy what you carry if they have a use for it — a house short of bread, a guard who wants a better knife, a priest out of
// candles — and may part with what they have to spare: eggs, cheese, a hide, a few arrows. They pay from their own purse, which is not deep, and
// when the coin runs out they will barter. What each wants and can spare follows from their household's stores, their trade, the season, what is
// rare in the district, and a fancy that changes with the week. Reads only, but for the small record of what has passed between you this week.
import { hash01 } from '../../core/math';
import { toDate } from '../../core/time';
import { CAREERS } from '../careers';
import { ageYears, type Household, type Person } from '../state';
import type { Econ } from './core';
import { GOODS, careerEcon } from './data';
import { RATION } from './diet';
import { bagGet, countGood, isLivestock } from './items';
import { plentyOf } from './region';

export interface FolkLine {
  good: string;
  /** How many they would take, or part with, before the week is out. */
  qty: number;
  /** On the market's price. */
  factor: number;
  /** Why they want it, for the hover ("The house is short of food"). */
  why?: string;
  /** They need it, and will remember who brought it. */
  need?: boolean;
}
export interface FolkDeal { wants: Map<string, FolkLine>; spares: Map<string, FolkLine>; /** Pence they will part with. */ budget: number; hungry: boolean }

/** What passed between the player and people this week: person → good → bought from them (+) or sold to them ("<good"). */
export interface FolkSave { w: number; p: Record<string, Record<string, number>> }

type Kind = 'land' | 'craft' | 'arms' | 'church' | 'gentry' | 'poor';
function kindOf(p: Person): Kind {
  if (p.career === 'beggar' || p.career === 'outlaw') return 'poor';
  switch (CAREERS[p.career].field) {
    case 'arms': return 'arms';
    case 'knighthood': return p.career === 'page' ? 'gentry' : 'arms';
    case 'church': return 'church';
    case 'noble': return 'gentry';
    case 'craft': case 'trade': case 'brewing': case 'healing': return 'craft';
    default: return 'land';
  }
}

/** Every household eats: food is always worth something to somebody. */
const FOOD: readonly string[] = ['bread', 'cheese', 'meat', 'salt_meat', 'roast_meat', 'roast_fowl', 'fish', 'eggs', 'vegetables', 'berries', 'honey', 'ale', 'flour', 'wheat', 'rye', 'barley'];
const TREAT: ReadonlySet<string> = new Set(['honey', 'berries', 'roast_fowl', 'roast_meat', 'cheese', 'ale']);

/** Things each sort of person finds a use for; a few of them, by the week, are on their mind. */
const FANCY: Readonly<Record<Kind, readonly string[]>> = {
  land: ['salt', 'candle', 'pot', 'needle', 'bucket', 'basket', 'sack', 'cloth', 'cloak', 'clothes', 'leather', 'nails', 'sickle', 'scythe', 'hoe', 'spade', 'axe', 'dagger', 'torch', 'bandage', 'hide', 'wool', 'linen', 'tallow', 'yarn', 'spear', 'shortbow', 'planks', 'iron'],
  craft: ['candle', 'cloth', 'cloak', 'clothes', 'linen', 'pot', 'leather', 'salt', 'nails', 'iron', 'charcoal', 'hide', 'wool', 'dagger', 'hammer', 'saw', 'barrel', 'needle', 'vellum', 'tallow', 'silver_ore', 'planks', 'torch', 'salve'],
  arms: ['bandage', 'salve', 'torch', 'cloak', 'leather', 'arrow', 'bolt', 'dagger', 'candle', 'cloth'],
  church: ['candle', 'vellum', 'linen', 'tallow', 'salt', 'wool', 'silver_ore', 'gold_ore', 'cloth', 'salve', 'bandage', 'pot'],
  gentry: ['cloth', 'linen', 'cloak', 'leather', 'vellum', 'silver_ore', 'gold_ore', 'candle', 'salt', 'sword', 'dagger', 'hide'],
  poor: [],
};
/** Fighting men will always look at a weapon or a coat of mail, if the price is within reach. */
const ARMOURY: readonly string[] = ['dagger', 'sword', 'spear', 'bill', 'mace', 'war_axe', 'shield', 'shortbow', 'longbow', 'crossbow', 'lance', 'cap_helmet', 'kettle_hat', 'padded_armour', 'mail_hauberk', 'coat_of_plates'];

/** What each sort of person has about the place to part with. */
const SPARE: Readonly<Record<Kind, readonly string[]>> = {
  land: ['eggs', 'vegetables', 'berries', 'cheese', 'yarn', 'firewood', 'honey', 'wool', 'hide', 'basket', 'torch', 'linen', 'milk', 'candle'],
  craft: ['eggs', 'candle', 'pot', 'basket', 'sack', 'needle', 'ale', 'bucket', 'leather', 'cloth', 'torch', 'bandage'],
  arms: ['torch', 'arrow', 'bandage', 'ale', 'leather', 'dagger', 'bolt'],
  church: ['candle', 'honey', 'ale', 'cheese', 'salve', 'vellum'],
  gentry: [], poor: [],
};

const ORDER = (a: { v: number; g: string }, b: { v: number; g: string }): number => b.v - a.v || (a.g < b.g ? -1 : 1);
const hashOf = (g: string): number => { let h = 7; for (let i = 0; i < g.length; i++) h = (h * 31 + g.charCodeAt(i)) & 0x3fffffff; return h; };

/** Days of food in the house for the mouths it has. */
function larderDays(hh: Household | undefined): number {
  if (!hh) return 6;
  let n = 0;
  for (const g in RATION) n += countGood(hh.stores, g) * RATION[g];
  return n / Math.max(1, hh.members.length);
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Pence a person will part with on their own account: a hungry house nearly all it has, an institution's man only his own and a little of the chest. */
function purseOf(p: Person, hh: Household | undefined, hungry: boolean, kind: Kind): number {
  const house = !hh ? 0 : hh.kind === 'family' ? hh.purse * (hungry ? 0.85 : kind === 'gentry' ? 0.5 : 0.4) : Math.min(hh.purse * 0.1, kind === 'gentry' || kind === 'church' ? 150 : 45);
  // everyone has a few pence about them that no ledger knows of
  const pocket = !hh ? 6 + 26 * hash01(p.id, 3, 611) : 0;
  return round2(Math.max(0, p.money + house + pocket));
}

/** This week's dealings with one person. */
export function folkRecord(E: Econ, person: number): Record<string, number> | undefined {
  const f = E.save.folk;
  return f && f.w === E.weekIndex ? f.p[String(person)] : undefined;
}
export function noteFolk(E: Econ, person: number, good: string, qty: number): void {
  let f = E.save.folk;
  if (!f || f.w !== E.weekIndex) f = E.save.folk = { w: E.weekIndex, p: {} };
  const r = (f.p[String(person)] ??= {}), k = qty < 0 ? `<${good}` : good;
  r[k] = round2((r[k] ?? 0) + Math.abs(qty));
  E.touchSave();
}

/** Would this person deal at all? (A child, a captive or the player would not.) */
export function deals(E: Econ, p: Person): boolean {
  return !p.death && !p.flags.player && !p.flags.captive && ageYears(p, E.day) >= 13 && kindOf(p) !== 'poor';
}

/** What `p` wants and can spare just now, or null when they do not deal. */
export function folkDeal(E: Econ, p: Person): FolkDeal | null {
  if (!deals(E, p)) return null;
  const kind = kindOf(p), hh = E.hhOf(p), week = E.weekIndex, sid = p.settlement;
  const season = toDate(E.day).season;
  const larder = larderDays(hh), hungry = kind !== 'gentry' && larder < 3.5;
  const rec = folkRecord(E, p.id) ?? {};
  const roll = (g: string, salt: number): number => hash01(p.id * 13 + week, hashOf(g), salt);
  const wants = new Map<string, FolkLine>(), spares = new Map<string, FolkLine>();
  const want = (good: string, qty: number, factor: number, why?: string, need?: boolean): void => {
    if (!GOODS[good]) return;
    const left = Math.floor(qty - (rec[`<${good}`] ?? 0) + 1e-6);
    if (left < 1) return;
    // what is hard to come by in the district is worth more to them
    const rare = plentyOf(E, sid, good);
    const f = factor * (rare < -0.4 ? 1.08 : 1);
    const had = wants.get(good);
    if (!had || had.factor < f) wants.set(good, { good, qty: left, factor: round2(f), why: why ?? (rare < -0.4 ? 'It is seldom seen here' : undefined), need });
  };
  const mouths = Math.max(1, Math.min(8, hh?.kind === 'family' ? hh.members.length : 2));
  // food
  for (const g of FOOD) {
    if (kind === 'gentry' && !TREAT.has(g) && g !== 'fish') continue;
    if (hungry) want(g, mouths * 3, 1.12 + 0.12 * roll(g, 621), 'The house is short of food', true);
    else want(g, TREAT.has(g) ? mouths + 1 : mouths * (larder < 12 ? 2 : 1), (TREAT.has(g) ? 1.02 : 0.9) + 0.1 * roll(g, 621));
  }
  // the season
  if (season === 3 || season === 2) {
    if (hh?.kind === 'family' && bagGet(hh.stores, 'firewood') < mouths * 6) want('firewood', 12, season === 3 ? 1.18 : 1.02, 'Winter is cold and the woodpile is low', season === 3);
    want('candle', 6, 1.05, 'The nights are long');
    if (roll('cloak', 623) < 0.5) want('cloak', 1, 1.04, 'It is cold');
  }
  // their trade
  for (const g of careerEcon(p.career).buys ?? []) if (!isLivestock(g)) want(g, 12, 1.02, 'It is what they work with');
  // a few things on their mind this week
  const list = FANCY[kind].map((g) => ({ g, v: roll(g, 627) - 0.25 * plentyOf(E, sid, g) })).sort(ORDER);
  const picks = kind === 'gentry' || kind === 'church' ? 6 : 5;
  list.slice(0, picks).forEach(({ g, v }, i) => want(g, GOODS[g].quality ? 1 : g === 'silver_ore' || g === 'gold_ore' ? 2 : 2 + Math.floor(roll(g, 629) * 4), (i < 2 ? 1.08 : 0.94) + 0.06 * v, i < 2 ? 'They have been looking for one' : undefined));
  if (kind === 'arms') for (const g of ARMOURY) want(g, 1, 0.86 + 0.14 * roll(g, 631), 'A fighting man always looks at good arms');

  // ---- what they can spare ----
  const spare = (good: string, qty: number, factor: number, why?: string): void => {
    const left = Math.floor(qty - (rec[good] ?? 0) + 1e-6);
    if (left < 1 || !GOODS[good]) return;
    spares.set(good, { good, qty: left, factor: round2(factor), why });
    wants.delete(good); // nobody buys what they are trying to be rid of
  };
  if (kind !== 'gentry' && !hungry) {
    if (hh?.kind === 'family') {
      // more in the barn than the house will eat in a season
      for (const g of ['wheat', 'rye', 'barley', 'oats', 'peas', 'beans', 'cheese', 'eggs', 'ale', 'firewood', 'vegetables', 'meat']) {
        const over = bagGet(hh.stores, g) - mouths * (g === 'firewood' ? 14 : g === 'eggs' || g === 'cheese' || g === 'meat' ? 2 : 9);
        if (over >= 3 && roll(g, 641) < 0.75) spare(g, Math.min(10, Math.floor(over * 0.35)), 0.9 + 0.08 * roll(g, 643), 'More than the house will use');
      }
    }
    const own = SPARE[kind].filter((g) => (g !== 'berries' || season !== 3) && !careerEcon(p.career).sells?.includes(g))
      .map((g) => ({ g, v: roll(g, 645) + 0.55 * plentyOf(E, sid, g) })).sort(ORDER);
    for (const { g } of own.slice(0, 2 + Math.floor(roll('n', 647) * 2))) {
      if (spares.has(g)) continue;
      const cheap = (GOODS[g].basePrice ?? 1) < 1.2;
      spare(g, GOODS[g].quality && g !== 'arrow' && g !== 'bolt' ? 1 : cheap ? 3 + Math.floor(roll(g, 649) * 6) : 1 + Math.floor(roll(g, 649) * 2.5), 0.92 + 0.1 * roll(g, 651));
    }
  }
  return { wants, spares, budget: purseOf(p, hh, hungry, kind), hungry };
}

/** The first few of a side of the deal as words: "bread, candles and a cloak". */
export function namesOf(lines: Iterable<FolkLine>, n: number): string {
  const l = [...lines].sort((a, b) => b.factor - a.factor || (a.good < b.good ? -1 : 1)).slice(0, n).map((q) => GOODS[q.good].name.toLowerCase());
  return l.length < 2 ? l[0] ?? '' : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
}

const SEE: readonly string[] = ['Is that {g} you carry? I would give {p} for it.', 'You there! What would you take for the {g}? I have {p}.', '{G}! We have been wanting that. {p}, if you will part with it.', 'If you are selling the {g}, I am buying.'];
const NEED: readonly string[] = ['You have {g}? Please, we have hardly eaten. I can pay {p}.', 'For pity\'s sake, sell us the {g}. {p} is what I have to give.'];
const CRY: readonly string[] = ['{G} to spare! {p}, and you will not find better.', 'Will you not buy some {g}? Only {p}.', 'I have {g} I could let you have for {p}.'];

/**
 * What someone calls out as the player goes by: they have seen something they want among what he carries, or have something to sell. The words
 * hold for the deal behind them: the price named is the price asked. (`priceOf`: one unit, as the trade panel would quote it.)
 */
export function hawkLine(E: Econ, p: Person, me: Person, priceOf: (good: string, side: 'buy' | 'sell') => number, pence: (n: number) => string): string | null {
  const deal = folkDeal(E, p);
  if (!deal) return null;
  const at = Math.floor(E.day * 24), roll = hash01(p.id, at, 661);
  const say = (list: readonly string[], good: string, price: number): string => {
    const name = GOODS[good].name.toLowerCase();
    return list[Math.floor(hash01(p.id, at, 663) * list.length)].replace('{g}', name).replace('{G}', name.charAt(0).toUpperCase() + name.slice(1)).replace('{p}', pence(price));
  };
  let best: FolkLine | null = null;
  for (const l of deal.wants.values()) {
    // (only what they would plainly be glad of, and what he has more than one of or is not wearing)
    if (l.factor < 1.04 || countGood(me.inventory, l.good) < 1 || (GOODS[l.good].slot && countGood(me.inventory, l.good) < 2)) continue;
    if (!best || l.factor > best.factor) best = l;
  }
  if (best && (best.need || roll < 0.6)) {
    const price = priceOf(best.good, 'sell');
    if (price > 0.1 && price <= deal.budget) return say(best.need ? NEED : SEE, best.good, price);
  }
  if (roll > 0.72) {
    const s = [...deal.spares.values()].sort((a, b) => a.factor - b.factor || (a.good < b.good ? -1 : 1))[0];
    const price = s ? priceOf(s.good, 'buy') : 0;
    if (s && price > 0) return say(CRY, s.good, price);
  }
  return null;
}
