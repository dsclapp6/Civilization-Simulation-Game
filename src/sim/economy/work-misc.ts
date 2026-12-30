// The rest of what the player does with the economy: livestock care, errands and odd jobs for coin,
// archery practice at the butts, eating and drinking, and the verbs that open the trade, jobs,
// property, household and career panels (and the few deeds that change a career: pedlar, merchant,
// alewife, freedom).
import { BUILDINGS } from '../../content/types';
import { isHolyDay } from '../calendar';
import type { ActionOption, ActionOutcome, ActionProvider, TargetRef, TradePartnerRef } from '../actions';
import { CAREERS } from '../careers';
import { skillLevel } from '../people';
import { TRAIN_SCALE, trainStat } from '../skills';
import { shiftFamilyRank } from '../succession';
import { ageYears, type Person } from '../state';
import type { Econ } from './core';
import { CAREER_ECON, GOODS, GOOD_LIST, careerEcon, keyOf, pd } from './data';
import { folkDeal, namesOf } from './folktrade';
import { bagAdd, bagEntries, bagGet, bagTake, countGood } from './items';
import { employmentOf } from './jobs';
import { buyFreedom, fleeToTown, manumissionPrice } from './obligations';
import { DRAUGHT, DRINK_SLAKE, HERO_FOOD, HUNGRY, POTTAGE, RAW_WORTH, consume, drinkWater, eatAtHome } from './needs';
import { openChoices, perkSum } from './perks';
import { butcher, listButchery, slaughter } from './butchery';
import {
  BOUT_DAYS, boutDone, disabled, giveOutput, giveXp, holyDayBlock, incapable, option, payBout, round1, round2, secondsFor, speedOf, stoch, toolFor, noteMade,
} from './workkit';
import { MARKET_BUILDINGS } from './market';
import { parseItemKey, type ItemKey } from './types';

const FARM_BUILDINGS: ReadonlySet<string> = new Set(['barn', 'tithe_barn', 'cowshed', 'stable', 'sheepfold', 'pigsty', 'henhouse', 'granary']);
const HOME_KINDS: ReadonlySet<string> = new Set(['hovel', 'cottage', 'longhouse']);

/** Which animal work belongs at which building: what is offered, and for which beasts. A townhouse door offers none. */
interface StockSite { acts: ReadonlySet<'feed' | 'muck' | 'milk' | 'shear' | 'slaughter'>; animals: ReadonlySet<string> }
const site = (acts: Array<'feed' | 'muck' | 'milk' | 'shear' | 'slaughter'>, animals: string[]): StockSite => ({ acts: new Set(acts), animals: new Set(animals) });
const STOCK_SITES: Readonly<Record<string, StockSite>> = {
  cowshed: site(['feed', 'muck', 'milk', 'slaughter'], ['cow', 'ox']),
  stable: site(['feed', 'muck'], ['ox', 'horse']),
  sheepfold: site(['feed', 'muck', 'shear', 'slaughter'], ['sheep', 'goat']),
  pigsty: site(['feed', 'muck', 'slaughter'], ['pig']),
  henhouse: site(['feed', 'slaughter'], ['chicken']),
  barn: site(['feed'], ['cow', 'ox', 'horse', 'sheep', 'goat']),
  tithe_barn: site(['feed'], ['cow', 'ox', 'horse', 'sheep', 'goat']),
  granary: site(['feed'], []),
  // the longhouse shelters the household's beasts under its own roof; a cottage or hovel keeps a pig and hens
  longhouse: site(['feed', 'muck', 'milk', 'slaughter'], ['cow', 'ox', 'sheep', 'goat', 'pig', 'chicken']),
  cottage: site(['feed', 'slaughter'], ['pig', 'chicken', 'goat']),
  hovel: site(['feed', 'slaughter'], ['pig', 'chicken']),
};

// ---------------------------------------------------------------------------------------------
// Livestock
// ---------------------------------------------------------------------------------------------

interface StockData { act: 'feed' | 'muck' | 'milk' | 'shear' | 'slaughter' | 'butcher' | 'herd'; animal?: string; bld: number }

export function stockProvider(E: Econ): ActionProvider {
  return {
    id: 'stock',
    partial: true,
    list(_ctx, actor, target, out) {
      const p = E.person(actor);
      if (!p || p.death) return;
      const hh = E.hhOf(p);
      if (!hh) return;
      let id = -1;
      let pasture = false;
      let here: StockSite | undefined;
      if (target.kind === 'building') {
        const b = E.state.buildings.get(target.id);
        if (!b) return;
        // the slaughterhouse: any beast of the household's, and the block for the carcasses
        if (b.kind === 'slaughterhouse') {
          if (b.construction >= 1 && (b.settlement === p.settlement || b.settlement === hh.settlement)) {
            listButchery(E, p, hh, target, 8, out, { building: b.id, slaughterhouse: b, keeps: () => true, block: true });
          }
          return;
        }
        const own = hh.home === b.id || b.household === hh.id;
        if (!(FARM_BUILDINGS.has(b.kind) || (own && HOME_KINDS.has(b.kind)))) return;
        if (b.settlement !== p.settlement) return;
        here = STOCK_SITES[b.kind];
        if (!here) return;
        id = b.id;
      } else if (target.kind === 'parcel') {
        const q = E.world.parcels.find((x) => x.id === target.id);
        if (!q || (q.use !== 'pasture' && q.use !== 'meadow') || q.settlement !== p.settlement) return;
        id = target.id;
        pasture = true;
      } else return;
      const t: TargetRef = target;
      const st = hh.stores;
      const sea = Math.floor(E.dayOfYear / 4);
      const block = holyDayBlock(E) ?? incapable(p);
      const cows = bagGet(st, 'cow'), sheep = bagGet(st, 'sheep'), pigs = bagGet(st, 'pig'), oxen = bagGet(st, 'ox'), goats = bagGet(st, 'goat'), hens = bagGet(st, 'chicken');
      const horses = [0, 1, 2, 3, 4].reduce((s, q) => s + bagGet(st, `horse#${q}`), 0);
      // only what is kept at this kind of building counts here (cows at the cowshed, hens at the henhouse, …)
      const kept = (animal: string, n: number): number => (!here || here.animals.has(animal) ? n : 0);
      const total = pasture ? cows + sheep + pigs + oxen + goats + hens + horses
        : kept('cow', cows) + kept('sheep', sheep) + kept('pig', pigs) + kept('ox', oxen) + kept('goat', goats) + kept('chicken', hens) + kept('horse', horses);
      const can = (act: 'feed' | 'muck' | 'milk' | 'shear' | 'slaughter'): boolean => !here || here.acts.has(act);
      const push = (o: ActionOption): void => { if (block) { o.enabled = false; o.reason = block; } out.push(o); };
      const base = { target: t, range: pasture ? 18 : 8 };
      // the knife and the block: a pig, sheep, goat or fowl killed where it is kept, and any carcass held jointed where there is a block
      if (!pasture) {
        listButchery(E, p, hh, t, base.range, out, { building: id, keeps: (animal) => kept(animal, bagGet(st, animal)) >= 1 && can('slaughter'), block: can('slaughter') });
      }
      if (total < 1) {
        // nothing of the household's is kept here: a byre or a pen says so only when the household has no animals at all
        if ((!here || here.animals.size > 0) && cows + sheep + pigs + oxen + goats + hens + horses < 1) out.push(disabled({ id: 'stock.none', label: 'Tend the animals', ...base }, 'Your household keeps no animals'));
        return;
      }
      const speed = speedOf(E, p, 'husbandry', 'end', null);
      if (pasture) {
        const emp = employmentOf(E, p.id);
        const herdsman = !!emp && emp.career === 'shepherd';
        push(option({
          id: 'stock.herd', label: herdsman ? 'Herd the village flock' : 'Drive the beasts to pasture', seconds: secondsFor(1.2, speed, 8, 40), anim: 'idle', mainHand: 'crook', priority: 40,
          preview: `${herdsman ? 'Paid by the season · ' : 'Well-grazed beasts give more milk · '}Husbandry`, ...base, data: { act: 'herd', bld: id } as StockData,
        }));
        return;
      }
      const hay = bagGet(st, 'hay') + bagGet(p.inventory, 'hay');
      const fodder = bagGet(st, '~f');
      if (can('feed') && (sea === 3 || fodder > 0)) {
        if (hay < 1) out.push(disabled({ id: 'stock.feed', label: 'Feed the animals', ...base }, 'No hay left: cut some in summer, or buy it'));
        else push(option({ id: 'stock.feed', label: 'Feed the animals with hay', seconds: secondsFor(0.8, speed, 6, 30), anim: 'work_lift', mainHand: 'pitchfork', carry: 'none', priority: sea === 3 ? 50 : 20, preview: 'A fed animal survives the winter · Husbandry', ...base, data: { act: 'feed', bld: id } as StockData }));
      }
      if (can('muck') && kept('ox', oxen) + kept('cow', cows) + kept('horse', horses) + kept('sheep', sheep) + kept('pig', pigs) > 0) {
        push(option({ id: 'stock.muck', label: 'Muck out the stalls', seconds: secondsFor(1, speedOf(E, p, 'husbandry', 'str', toolFor(E, p, 'pitchfork')?.quality ?? 0), 6, 30), anim: 'work_lift', mainHand: 'pitchfork', carry: 'none', priority: 15,
          preview: 'A load of manure for the strips · Husbandry', ...base, data: { act: 'muck', bld: id } as StockData }));
      }
      if (can('milk') && kept('cow', cows) > 0 && sea !== 3) {
        push(option({ id: 'stock.milk', label: 'Milk the cows', seconds: secondsFor(1, speed, 6, 30), anim: 'work_milk', mainHand: 'bucket', priority: 45,
          preview: `About ${round1(Math.min(cows, 4) * 0.8)} gallons of milk; it keeps one day · Husbandry`, ...base, data: { act: 'milk', bld: id } as StockData }));
      }
      if (can('shear') && kept('sheep', sheep) > 0 && sea <= 1 && E.dayOfYear >= 2) {
        const marker = `~shY`;
        const done = bagGet(st, marker) === E.yearIndex + 1 ? bagGet(st, '~shN') : 0;
        if (done >= sheep) out.push(disabled({ id: 'stock.shear', label: 'Shear the sheep', ...base }, 'Every sheep has been clipped this year'));
        else push(option({ id: 'stock.shear', label: 'Shear the sheep', seconds: secondsFor(1.2, speed, 8, 40), anim: 'work_milk', mainHand: 'none', priority: 45,
          preview: `About ${round1(Math.min(sheep - done, 6) * 1.4)} lb of wool · Husbandry`, ...base, data: { act: 'shear', bld: id } as StockData }));
      }
    },
    check(_ctx, actor) {
      const p = E.person(actor);
      return p ? incapable(p) ?? holyDayBlock(E) : 'Nobody there';
    },
    complete(_ctx, actor, o, f) {
      const p = E.person(actor);
      const hh = p ? E.hhOf(p) : undefined;
      if (!p || !hh) return { ok: false };
      const d = o.data as StockData;
      const st = hh.stores;
      const gains: NonNullable<ActionOutcome['gains']> = [{ label: 'Husbandry', ref: 'husbandry' }];
      const yieldM = 1 + perkSum(p, 'husbandry', 'yield');
      const touch = (): void => { E.state.touchHousehold(hh); E.state.touch(p); };
      switch (d.act) {
        case 'feed': {
          const hayHave = bagGet(st, 'hay');
          const bale = Math.min(1, hayHave) * f;
          if (bale < 0.05) { const t = Math.min(1, bagGet(p.inventory, 'hay')); if (t < 0.05) return { ok: false, message: 'No hay left.' }; bagTake(p.inventory, 'hay', t); }
          else bagTake(st, 'hay', bale);
          const cur = bagGet(st, '~f');
          if (cur > 0) { st['~f'] = Math.max(0, Math.round((cur - 0.15 * f) * 100) / 100); if (st['~f'] === 0) delete st['~f']; }
          boutDone(E, p, { skill: 'husbandry', xp: 6, heavy: 0.4, bouts: f });
          touch();
          return { ok: true, message: 'The animals are fed.', gains };
        }
        case 'muck': {
          const n = Math.max(1, stoch(E, 2 * f));
          giveOutput(E, p, 'manure', n);
          if (o.target.kind === 'building') noteMade(E, p, o.target.id, 'manure');
          boutDone(E, p, { skill: 'husbandry', xp: 5, heavy: 0.6, bouts: f });
          gains.push({ label: 'Manure', amount: n, ref: 'manure' });
          return { ok: true, message: `${n} loads of manure.`, gains };
        }
        case 'milk': {
          const cows = Math.min(bagGet(st, 'cow'), 4);
          const gal = round2(cows * 0.8 * f * yieldM);
          if (gal < 0.05) return { ok: false, message: 'The cows are dry.' };
          giveOutput(E, p, 'milk', gal);
          if (o.target.kind === 'building') noteMade(E, p, o.target.id, 'milk');
          boutDone(E, p, { skill: 'husbandry', xp: 6, heavy: 0.2, bouts: f });
          gains.push({ label: 'Milk', amount: gal, ref: 'milk' });
          return { ok: true, message: `You milk ${gal} gallons.`, gains };
        }
        case 'shear': {
          const sheep = bagGet(st, 'sheep');
          const done = bagGet(st, '~shY') === E.yearIndex + 1 ? bagGet(st, '~shN') : 0;
          const n = Math.min(sheep - done, Math.max(1, Math.round(6 * f)));
          if (n < 1) return { ok: false, message: 'Every sheep is clipped.' };
          const lb = round2(n * 1.4 * yieldM);
          giveOutput(E, p, 'wool', lb);
          if (o.target.kind === 'building') noteMade(E, p, o.target.id, 'wool');
          st['~shY'] = E.yearIndex + 1;
          st['~shN'] = done + n;
          boutDone(E, p, { skill: 'husbandry', xp: 7, heavy: 0.3, bouts: f });
          gains.push({ label: 'Wool', amount: lb, ref: 'wool' });
          touch();
          return { ok: true, message: `You clip ${n} sheep: ${lb} lb of wool.`, gains };
        }
        // a beast is killed, a carcass jointed, only by finishing the job
        case 'slaughter': return f < 0.999 ? { ok: false, message: 'You stop before the beast is dead.' } : slaughter(E, p, { act: 'slaughter', animal: d.animal as string, bld: d.bld });
        case 'butcher': return f < 0.999 ? { ok: false, message: 'You stop before the carcass is jointed.' } : butcher(E, p, { act: 'butcher', animal: d.animal as string, bld: d.bld });
        case 'herd': {
          const emp = employmentOf(E, p.id);
          boutDone(E, p, { skill: 'husbandry', xp: 7, heavy: 0.3, end: 1.2, bouts: f });
          bagAdd(st, 'cheese', 0.25 * f);
          const pay = emp && emp.career === 'shepherd' ? payBout(E, p, 'hired', emp.wage, f, E.lordOf(p.settlement)?.household) : 0;
          if (pay > 0) gains.push({ label: 'Wages', amount: round2(pay), ref: 'money' });
          touch();
          return { ok: true, message: 'The flock grazes well.', gains };
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Errands, odd jobs and practice
// ---------------------------------------------------------------------------------------------

interface WorkData { act: 'errand' | 'practise' | 'collect' | 'eat' | 'eat_home' | 'drink_water' | 'open' | 'become' | 'free' | 'flee'; [k: string]: unknown }

function errandsToday(E: Econ, p: Person): number {
  const rec = E.save.ww[`e${p.id}`];
  return rec && rec[0] === Math.floor(E.day) ? rec[1] : 0;
}

export function miscProvider(E: Econ): ActionProvider {
  return {
    id: 'misc',
    partial: false,
    list(_ctx, actor, target, out) {
      const p = E.person(actor);
      if (!p || p.death) return;
      if (target.kind === 'self') { listSelf(E, p, out); return; }
      if (target.kind === 'person') { listPerson(E, p, target.id, out); return; }
      if (target.kind === 'building') { listBuilding(E, p, target.id, out); return; }
      if (target.kind === 'settlement') { listSettlement(E, p, target.id, out); return; }
    },
    check(_ctx, actor, o) {
      const p = E.person(actor);
      if (!p) return 'Nobody there';
      const d = o.data as WorkData;
      if (d.act === 'errand' || d.act === 'practise') return incapable(p);
      return null;
    },
    complete(_ctx, actor, o) {
      const p = E.person(actor);
      if (!p || p.death) return { ok: false };
      const d = o.data as WorkData;
      switch (d.act) {
        case 'errand': return errand(E, p, d.person as number);
        case 'practise': return practise(E, p, d.building as number);
        case 'collect': return collectArrows(E, p, d.building as number);
        case 'eat': return eatItem(E, p, d.key as string, d.qty as number);
        case 'eat_home': { const r = eatAtHome(E, p); return { ok: r.ok, message: r.message }; }
        case 'drink_water': { const r = drinkWater(E, p); return { ok: r.ok, message: r.ok ? 'You drink your fill of cold water.' : r.reason }; }
        case 'open': return { ok: true, ui: d.ui as never };
        case 'become': return becomeCareer(E, p, d.career as string);
        case 'free': { const r = buyFreedom(E, p); return { ok: r.ok, message: r.ok ? 'You are free.' : r.reason }; }
        case 'flee': { const r = fleeToTown(E, p, d.town as number); return { ok: r.ok, message: r.ok ? 'You are away.' : r.reason }; }
      }
    },
  };
}

function listSelf(E: Econ, p: Person, out: ActionOption[]): void {
  const target: TargetRef = { kind: 'self' };
  const base = { target, range: 99, category: 'use' as const, repeat: false };
  // food and drink in the pack
  const foods = bagEntries(p.inventory).filter(([k]) => GOODS[parseItemKey(k).good]?.food).sort((a, b) => b[1] - a[1]).slice(0, 5);
  for (const [k, have] of foods) {
    const g = GOODS[parseItemKey(k).good];
    const hungry = p.needs.hunger;
    const drink = g.category === 'drink';
    const thirst = p.needs.thirst ?? 1;
    const worth = (g.food ?? 0.3) * (g.raw ? RAW_WORTH : 1) * (p.might ? HERO_FOOD : 1), slakes = (p.might ? DRAUGHT * 4 : DRINK_SLAKE) * (0.25 / (g.sip ?? 0.25));
    const needed = drink ? Math.max(0.1, (0.97 - thirst) / slakes) : Math.max(0.1, (0.95 - hungry) / worth);
    const unit = drink ? g.sip ?? 0.25 : 1;
    const qty = Math.min(have, Math.max(unit, Math.ceil(needed / unit) * unit));
    const o = option({
      id: `eat.${k}`, label: `${drink ? 'Drink' : g.raw ? 'Eat raw' : 'Eat'} ${(g.raw ? g.name.replace(/^raw /i, '') : g.name).toLowerCase()} (${round1(qty)})`, seconds: 3, anim: drink ? 'drink' : 'eat', mainHand: drink ? 'cup' : 'none',
      preview: drink ? `Slakes thirst by ${Math.round(Math.min(1 - thirst, slakes * qty) * 100)}%` : `Eases hunger by ${Math.round(Math.min(1, worth * qty) * 100)}%${g.raw ? ' · it may turn your stomach: better cooked over a fire' : ''}`,
      priority: g.raw ? (hungry < 0.15 ? 55 : 6) : (drink ? thirst < (p.might ? HUNGRY : 0.4) : hungry < 0.5) ? 60 : 10, ...base, data: { act: 'eat', key: k, qty } as WorkData,
    });
    if (drink ? thirst >= 0.95 && hungry >= 0.97 : hungry >= 0.97) { o.enabled = false; o.reason = drink ? 'You are not thirsty' : 'You are not hungry'; }
    out.push(o);
  }
  // open panels
  out.push(option({ id: 'manage.career', label: 'Think about your career', seconds: 0, ...base, category: 'manage', priority: 3, data: { act: 'open', ui: { panel: 'career', person: p.id } } as WorkData }));
  const choices = openChoices(p);
  if (choices.length > 0) {
    out.push(option({ id: 'manage.perk', label: `Choose a perk (${choices[0].skill})`, seconds: 0, ...base, category: 'manage', priority: 80, data: { act: 'open', ui: { panel: 'perk', person: p.id, skill: choices[0].skill } } as WorkData }));
  }
  if (p.estate === 'unfree') {
    const hh = E.hhOf(p);
    const price = manumissionPrice(E, p);
    const o = option({ id: 'manage.freedom', label: `Buy your freedom (${pd(price)})`, seconds: 0, ...base, category: 'manage', priority: 2, data: { act: 'free' } as WorkData });
    if (!hh || hh.head !== p.id) { o.enabled = false; o.reason = 'Only the head of the household can buy its freedom'; }
    else if (!E.canAfford(p, price)) { o.enabled = false; o.reason = `Freedom costs ${pd(price)}`; }
    out.push(o);
  }
}

function listPerson(E: Econ, p: Person, id: number, out: ActionOption[]): void {
  const q = E.person(id);
  if (!q || q.death || q.id === p.id) return;
  const target: TargetRef = { kind: 'person', id };
  const base = { target, range: 4 };
  const age = ageYears(p, E.day);
  // trade with traders
  const ce = careerEcon(q.career);
  const dealer = (ce.sells?.length ?? 0) + (ce.buys?.length ?? 0) > 0;
  const folk = folkDeal(E, q);
  if (dealer || folk) {
    const spares = folk ? namesOf(folk.spares.values(), 3) : '', wants = folk ? namesOf(folk.wants.values(), 3) : '';
    const o = option({
      id: 'trade.person', label: dealer ? `Trade with ${q.first}` : `Buy, sell or barter with ${q.first}`, seconds: 0, category: 'trade', repeat: false, priority: dealer ? 12 : 9, ...base,
      preview: dealer ? `${CAREERS[q.career].label}: ${(ce.sells ?? []).slice(0, 4).map((g) => GOODS[g]?.name.toLowerCase() ?? g).join(', ')}` : `Wants ${wants || 'nothing much'}${spares ? ` · can spare ${spares}` : ''}`,
      data: { act: 'open', ui: { panel: 'trade', partner: { kind: 'person', id } } } as WorkData,
    });
    if (E.social.opinion(q.id, p.id) <= -55) { o.enabled = false; o.reason = `${q.first} will have nothing to do with you`; }
    out.push(o);
  }
  // an errand for a neighbour
  if (age >= 10 && ageYears(q, E.day) >= 16 && q.settlement === p.settlement) {
    const n = errandsToday(E, p);
    const pay = round2(0.3 * Math.max(0, 1 - n / 12)); // twelve errands fill a game day (their pay is capped by the day, not by the minutes of play); they pay like labour
    const o = option({
      id: 'errand.run', label: `Run an errand for ${q.first}`, seconds: 9, anim: 'carry_walk', mainHand: 'basket', carry: 'basket', category: 'work', priority: 6, repeat: false,
      preview: pay > 0 ? `A few coins for the trouble (${pd(pay)}) · Odd jobs` : 'Nobody has more errands for you today', ...base, data: { act: 'errand', person: id } as WorkData,
    });
    const block = holyDayBlock(E) ?? incapable(p);
    if (block) { o.enabled = false; o.reason = block; } else if (pay <= 0) { o.enabled = false; o.reason = 'You have run enough errands today'; }
    out.push(o);
  }
  // the lord's reeve: freedom
  if (p.estate === 'unfree' && q.offices.some((of) => of.office === 'lord' || of.office === 'reeve')) {
    const price = manumissionPrice(E, p);
    const o = option({ id: 'manage.freedom', label: `Ask ${q.first} to free you (${pd(price)})`, seconds: 0, category: 'manage', repeat: false, priority: 4, ...base, data: { act: 'free' } as WorkData });
    const hh = E.hhOf(p);
    if (!hh || hh.head !== p.id) { o.enabled = false; o.reason = 'Only the head of the household can buy its freedom'; } else if (!E.canAfford(p, price)) { o.enabled = false; o.reason = `Freedom costs ${pd(price)}`; }
    out.push(o);
  }
}

function listSettlement(E: Econ, p: Person, id: number, out: ActionOption[]): void {
  const s = E.settlementById.get(id);
  if (!s) return;
  const target: TargetRef = { kind: 'settlement', id };
  const base = { target, range: 60, repeat: false };
  if (s.market) {
    out.push(option({
      id: 'trade.market', label: `Trade at the market of ${s.name}`, seconds: 0, category: 'trade', priority: 14, ...base,
      data: { act: 'open', ui: { panel: 'trade', partner: { kind: 'market', settlement: id } } } as WorkData,
    }));
  }
  out.push(option({ id: 'manage.jobs', label: `Look for work in ${s.name}`, seconds: 0, category: 'manage', priority: 6, ...base, data: { act: 'open', ui: { panel: 'jobs', settlement: id } } as WorkData }));
  out.push(option({ id: 'manage.property', label: `Property to rent or buy in ${s.name}`, seconds: 0, category: 'manage', priority: 5, ...base, data: { act: 'open', ui: { panel: 'property', settlement: id } } as WorkData }));
  if (p.estate === 'unfree' && (s.kind === 'town' || s.kind === 'city') && s.id !== p.settlement) {
    out.push(option({ id: 'manage.flee', label: `Seek refuge in ${s.name} (a year and a day makes you free)`, seconds: 0, category: 'manage', priority: 1, ...base, data: { act: 'flee', town: id } as WorkData }));
  }
}

function listBuilding(E: Econ, p: Person, id: number, out: ActionOption[]): void {
  const b = E.state.buildings.get(id);
  if (!b) return;
  const target: TargetRef = { kind: 'building', id };
  const hh = E.hhOf(p);
  const base = { target, range: 7, repeat: false };
  // trade
  const partner: TradePartnerRef = { kind: 'building', id };
  const shop = MARKET_BUILDINGS.has(b.kind) || GOOD_LIST.some((g) => g.sold?.includes(b.kind));
  if (shop && b.household !== (hh?.id ?? -1) && b.construction >= 1) {
    const isMarket = MARKET_BUILDINGS.has(b.kind);
    out.push(option({
      id: 'trade.building', label: isMarket ? 'Trade at the stalls' : `Buy or sell at the ${BUILDINGS[b.kind].name.toLowerCase()}`, seconds: 0, category: 'trade', priority: 13, ...base,
      data: { act: 'open', ui: { panel: 'trade', partner: isMarket && E.settlementById.get(b.settlement)?.market ? { kind: 'market', settlement: b.settlement } : partner } } as WorkData,
    }));
  }
  // water: the well, and the bucket by the door at home
  if (b.kind === 'well' || (hh && hh.home === id)) {
    const thirst = p.needs.thirst ?? 1, skin = E.sim.services.hero?.skinShort?.() ?? false;
    const o = option({
      id: 'drink.water', label: b.kind === 'well' ? 'Draw a bucket and drink' : 'Drink from the water butt', seconds: 3, anim: 'drink', mainHand: 'cup', category: 'use',
      priority: thirst < (p.might ? HUNGRY : 0.4) ? 65 : 4, ...base, preview: skin ? 'Slakes your thirst, and fills your waterskin' : 'Slakes your thirst', data: { act: 'drink_water' } as WorkData,
    });
    if (thirst >= 0.97 && !skin) { o.enabled = false; o.reason = 'You are not thirsty'; }
    out.push(o);
  }
  // boards and halls
  if (['market_hall', 'guildhall', 'tavern', 'alehouse', 'manor_house', 'great_hall', 'palace'].includes(b.kind)) {
    out.push(option({ id: 'manage.jobs', label: 'Ask about work', seconds: 0, category: 'manage', priority: 6, ...base, data: { act: 'open', ui: { panel: 'jobs', settlement: b.settlement } } as WorkData }));
  }
  if (['market_hall', 'guildhall', 'manor_house', 'church'].includes(b.kind)) {
    out.push(option({ id: 'manage.property', label: 'Ask about property to rent or buy', seconds: 0, category: 'manage', priority: 5, ...base, data: { act: 'open', ui: { panel: 'property', settlement: b.settlement } } as WorkData }));
  }
  // the household's own home
  if (hh && hh.home === id) {
    out.push(option({ id: 'manage.household', label: 'Household affairs', seconds: 0, category: 'manage', priority: 7, ...base, data: { act: 'open', ui: { panel: 'household', id: hh.id } } as WorkData }));
    // eat at the household table
    const hasFood = Object.keys(hh.stores).some((k) => !k.startsWith('~') && ((GOODS[parseItemKey(k).good]?.food && GOODS[parseItemKey(k).good].category !== 'livestock' && hh.stores[k] > 0.2) || (POTTAGE.includes(parseItemKey(k).good) && hh.stores[k] > 0.1)));
    const o = option({
      id: 'eat.home', label: 'Eat at the household table', seconds: 5, anim: 'eat', mainHand: 'none', category: 'use', priority: p.needs.hunger < 0.5 ? 70 : 8, ...base,
      preview: 'A meal from the family stores', data: { act: 'eat_home' } as WorkData,
    });
    if (!hasFood) { o.enabled = false; o.reason = 'The larder is empty'; } else if (p.needs.hunger >= 0.97) { o.enabled = false; o.reason = 'You are not hungry'; }
    out.push(o);
    if (p.career !== 'alewife' && p.career !== 'tavern_keeper' && ageYears(p, E.day) >= 16) {
      const o2 = option({ id: 'career.alewife', label: `Hang out the ale-stake (${pd(6)}): set up as an alewife`, seconds: 0, category: 'manage', priority: 3, ...base, data: { act: 'become', career: 'alewife' } as WorkData });
      if (skillLevel(p.skills.brewing) < 3) { o2.enabled = false; o2.reason = 'Needs Brewing 3: practise brewing ale at home'; } else if (!E.canAfford(p, 6)) { o2.enabled = false; o2.reason = `The stake and sign cost ${pd(6)}`; }
      out.push(o2);
    }
  }
  // the traders' ladder
  if (['market_hall', 'market_stall', 'market_cross', 'warehouse', 'guildhall'].includes(b.kind)) {
    if (p.career !== 'peddler' && p.career !== 'merchant' && p.career !== 'shopkeeper' && ageYears(p, E.day) >= 16) {
      const o = option({ id: 'career.peddler', label: `Buy a pedlar's pack (${pd(24)})`, seconds: 0, category: 'manage', priority: 3, ...base, data: { act: 'become', career: 'peddler' } as WorkData });
      if (!E.canAfford(p, 24)) { o.enabled = false; o.reason = `The pack and its goods cost ${pd(24)}`; }
      out.push(o);
    }
    if (p.career === 'peddler' || (CAREERS[p.career].field === 'trade' && p.careerStage === 0)) {
      const o = option({ id: 'career.merchant', label: `Set up as a merchant (${pd(300)})`, seconds: 0, category: 'manage', priority: 3, ...base, data: { act: 'become', career: 'merchant' } as WorkData });
      if (skillLevel(p.skills.trade) < 5) { o.enabled = false; o.reason = 'Needs Trade 5'; }
      else if (!E.canAfford(p, 300)) { o.enabled = false; o.reason = `A merchant needs ${pd(300)} of capital`; }
      out.push(o);
    }
  }
  // archery at the butts
  if (b.kind === 'archery_butts') {
    const bow = toolFor(E, p, 'longbow') ?? toolFor(E, p, 'shortbow');
    const arrows = countGood(p.inventory, 'arrow');
    const holy = isHolyDay(E.day);
    const o = option({
      id: 'arms.practise', label: holy ? 'Archery practice with the village (holy day)' : 'Practise archery at the butts', seconds: secondsFor(1, speedOf(E, p, 'archery', 'per', null), 8, 25), anim: 'shoot_bow', mainHand: bow && bow.key.startsWith('longbow') ? 'longbow' : 'shortbow',
      category: 'learn', priority: holy ? 65 : 30, repeat: true, preview: `${holy ? 'The whole village shoots together: ' : ''}Archery, Strength and Perception grow with the practice`, target, range: 25,
      data: { act: 'practise', building: id } as WorkData,
    });
    const stuck = arrowsInButts(E, id).n;
    if (!bow) { o.enabled = false; o.reason = 'Needs a bow (the carpenter sells them)'; } else if (arrows < ARROWS_PER_ROUND) { o.enabled = false; o.reason = stuck > 0 ? 'Needs at least six arrows: pull the ones in the butts' : 'Needs at least six arrows'; }
    else { const w = incapable(p); if (w) { o.enabled = false; o.reason = w; } }
    out.push(o);
    // the arrows shot stay in the straw until they are pulled out
    if (stuck > 0) {
      out.push(option({
        id: 'arms.collect', label: `Pull your arrows from the butts (${stuck})`, seconds: 6 + Math.min(10, stuck * 0.25), anim: 'work_lift', mainHand: 'none', category: 'use', priority: 12,
        repeat: false, preview: 'They are yours again, the broken ones thrown away', target, range: 25, data: { act: 'collect', building: id } as WorkData,
      }));
    }
    // a round of shooting is one bout; an afternoon at the butts is its own choice (docs/WORK.md)
    if (o.enabled) out.push({ ...o, id: 'arms.practise.keep', label: 'Keep shooting at the butts', open: true, bouts: undefined, priority: 2, preview: `Round after round until you stop (Q) or run short of arrows · ${o.preview ?? ''}` });
  }
}

// ---------------------------------------------------------------------------------------------
// The effects
// ---------------------------------------------------------------------------------------------

function errand(E: Econ, p: Person, personId: number): ActionOutcome {
  const q = E.person(personId);
  const n = errandsToday(E, p);
  const pay = round2(0.3 * Math.max(0, 1 - n / 12)); // twelve errands fill a game day (their pay is capped by the day, not by the minutes of play); they pay like labour
  E.save.ww[`e${p.id}`] = [Math.floor(E.day), n + 1];
  E.touchSave();
  if (pay > 0) E.earn(p, pay, 'An errand');
  boutDone(E, p, { skill: 'persuasion', xp: 3, heavy: 0.3, bouts: 0.6 });
  giveXp(E, p, 'trade', 2, 1);
  if (q) E.social.adjustOpinion(q.id, p.id, 1, 'ran an errand');
  return { ok: true, message: `${q ? q.first : 'They'} thanks you${pay > 0 ? ` and gives you ${pd(pay)}` : ''}.`, gains: pay > 0 ? [{ label: 'Coin', amount: pay, ref: 'money' }] : [] };
}

/** Arrows loosed in a round of practice. */
const ARROWS_PER_ROUND = 6;

/** The arrows standing in a butts' straw: how many, and their mean quality tier (saved: `ww['bt<id>']`). */
export function arrowsInButts(E: Econ, buildingId: number): { n: number; q: number } {
  const r = E.save.ww[`bt${buildingId}`];
  return r ? { n: r[0], q: r[1] } : { n: 0, q: 1 };
}

function stickArrow(E: Econ, buildingId: number, quality: number): void {
  const cur = arrowsInButts(E, buildingId);
  E.save.ww[`bt${buildingId}`] = [cur.n + 1, round2((cur.q * cur.n + quality) / (cur.n + 1))];
  E.notes.rev++;
  E.touchSave();
}

/** Takes up to `n` arrows from the pack (the best-kept tiers first) and returns the quality tier of each. */
function shootArrows(E: Econ, p: Person, n: number): number[] {
  const out: number[] = [];
  void E;
  for (const q of [1, 2, 0, 3, 4] as const) {
    while (out.length < n && bagTake(p.inventory, keyOf('arrow', q), 1)) out.push(q);
  }
  return out;
}

function collectArrows(E: Econ, p: Person, buildingId: number): ActionOutcome {
  const { n, q } = arrowsInButts(E, buildingId);
  if (n <= 0) return { ok: false, message: 'There are no arrows in the butts.' };
  delete E.save.ww[`bt${buildingId}`];
  bagAdd(p.inventory, keyOf('arrow', Math.max(0, Math.min(4, Math.round(q))) as 0 | 1 | 2 | 3 | 4), n);
  E.notes.rev++;
  E.touchSave();
  return { ok: true, message: `You work ${n} arrows out of the straw and put them in your quiver.` };
}

function practise(E: Econ, p: Person, buildingId: number): ActionOutcome {
  const bow = toolFor(E, p, 'longbow') ?? toolFor(E, p, 'shortbow');
  if (!bow) return { ok: false, message: 'You need a bow.' };
  const holy = isHolyDay(E.day);
  const heavy = bow.key.startsWith('longbow') ? 1 : 0.55;
  giveXp(E, p, 'archery', holy ? 13 : 9, 1);
  boutDone(E, p, { skill: 'archery', xp: 0, heavy: 0.5, str: 0, end: 0.4, bouts: 1 });
  trainStat(E.sim, p, 'str', 0.012 * heavy * TRAIN_SCALE); // drawing a bow is full-effort strength work: a longbow bout builds as much as a bout at the plough
  trainStat(E.sim, p, 'per', 0.006 * (holy ? 1.2 : 1) * TRAIN_SCALE);
  // the round is six arrows from the quiver into the straw; about one arrow in 160 splits on the way. They stand in the butts (drawn there)
  // until the shooter pulls them out (arms.collect)
  const shot = shootArrows(E, p, ARROWS_PER_ROUND);
  const lost = E.rng('arrows');
  let kept = 0;
  for (const q of shot) if (lost.next() >= 0.006) { kept++; stickArrow(E, buildingId, q); }
  void kept;
  const lvl = skillLevel(p.skills.archery);
  return { ok: true, message: `Your arrows ${lvl < 3 ? 'wander about the target' : lvl < 8 ? 'cluster near the gold' : 'strike the gold'}.`, gains: [{ label: 'Archery', ref: 'archery' }, { label: 'Strength', ref: 'str' }] };
}


function eatItem(E: Econ, p: Person, key: ItemKey, qty: number): ActionOutcome {
  const r = consume(E, p, key, qty);
  return { ok: r.ok, message: r.ok ? `You ${GOODS[parseItemKey(key).good]?.category === 'drink' ? 'drink' : 'eat'} and feel better.` : r.reason };
}

function becomeCareer(E: Econ, p: Person, career: string): ActionOutcome {
  const from = p.career;
  if (career === 'peddler') {
    if (!E.spend(p, 24, "Pedlar's pack", true)) return { ok: false, message: 'You need 192 coins.' };
    p.career = 'peddler';
    p.careerStage = 0;
    bagAdd(p.inventory, 'sack', 1);
    bagAdd(p.inventory, 'salt', 3);
    bagAdd(p.inventory, 'candle', 6);
    bagAdd(p.inventory, keyOf('needle', 1), 2);
    E.deed('peddler', 15, 'Became a pedlar');
  } else if (career === 'merchant') {
    if (skillLevel(p.skills.trade) < 5 || !E.spend(p, 300, 'Merchant capital set aside', true)) return { ok: false, message: 'You need Trade 5 and 2,400 coins.' };
    // the capital stays yours as stock-in-trade
    const hh = E.hhOf(p);
    if (hh) E.credit(hh, 300);
    p.career = 'merchant';
    p.careerStage = 1;
    if (p.rankTier < 3) shiftFamilyRank(E.sim, p, 3);
    E.deed('merchant', 60, 'Became a merchant');
  } else if (career === 'alewife') {
    if (skillLevel(p.skills.brewing) < 3 || !E.spend(p, 6, 'Ale-stake and sign', true)) return { ok: false, message: 'You need Brewing 3 and 48 coins.' };
    p.career = 'alewife';
    p.careerStage = 1;
    E.deed('alewife', 20, 'Became an alewife');
  } else return { ok: false };
  E.state.touch(p);
  E.sim.events.emit('careerChanged', { person: p.id, from: from, to: p.career, stage: p.careerStage });
  E.state.log(E.day, 'career', `${p.first} ${p.byname} became a ${CAREERS[p.career].label.toLowerCase()}.`, [p.id]);
  return { ok: true, message: `You are a ${CAREERS[p.career].label.toLowerCase()} now.` };
}

export { CAREER_ECON, BOUT_DAYS, perkSum };
