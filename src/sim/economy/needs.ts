// Needs of the player's character (SPEC §5): hunger falls through the day and is met by two meals,
// rest falls while awake (sleeping restores it), warmth follows clothes, weather, shelter and fire,
// mood follows food, rest, warmth, rank and what has happened. Unmet needs slow work, block training
// and finally kill. NPCs' needs stay macro: their food comes from their household's stores.
import { hash01 } from '../../core/math';
import { DAY_SECONDS } from '../../core/time';
import type { HourInfo } from '../clock';
import { dayPart } from '../calendar';
import { decayStatBonus } from '../skills';
import { killPerson } from '../succession';
import type { Person } from '../state';
import type { Econ } from './core';
import { GOODS, qualityOf } from './data';
import { MEALS, RATION } from './diet';
import { bagEntries, bagGet, bagTake } from './items';
import { parseItemKey, type ItemKey, type Result } from './types';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const r2 = (v: number): number => Math.round(v * 1000) / 1000;

// ---- a hero's food and drink (docs/HERO.md §Food and drink) ----
// Two meters of the same make. Full is just fed; eight hours take it to the half, where he is hungry; from there it falls half as fast, so
// twelve hours bring it to three eighths (weak), sixteen to a quarter, a whole day to nothing. A meal, or a quart of drink, is half a meter:
// after eight hours one fills him, after sixteen it takes one and a half, not two. An empty meter eats into his health, and at 36 hours
// without drink, or 96 without food, there is none left.

/** Hungry (or thirsty) from here down, and weak with it from here down. */
export const HUNGRY = 0.5, FAINT = 0.375;
/** A quart of drink on the meter, and what the food value of a thing (a loaf is 0.4) counts for on it: a loaf is a meal. */
export const DRAUGHT = 0.5, HERO_FOOD = 1.25;
/** Hours an empty meter takes to kill a sound man. */
const PARCH_HOURS = 12, STARVE_HOURS = 72;

/** The meter after `hours` more without. */
export function meterAfter(v: number, hours: number): number {
  const above = Math.max(0, v - HUNGRY) * 16;
  return clamp01(hours <= above ? v - hours / 16 : Math.min(v, HUNGRY) - (hours - above) / 32);
}

/** How much of his strength hunger and thirst leave a hero: 1 until he is hungry, 0.7 when weak with it, less than half at the end. */
export function vigour(p: Person): number {
  if (!p.might) return 1;
  const of = (v: number): number => (v >= HUNGRY ? 1 : v >= FAINT ? 0.7 + 0.3 * ((v - FAINT) / (HUNGRY - FAINT)) : 0.42 + 0.28 * (v / FAINT));
  return Math.min(of(p.needs.hunger), of(p.needs.thirst ?? 1));
}

const fed = (p: Person, food: number): number => food * (p.might ? HERO_FOOD : 1);

/** An hour of a hero's hunger and thirst, what he is told of them, and what an empty meter costs him. */
function heroHour(E: Econ, p: Person, thrift: number): number {
  const n = p.needs, was = { h: n.hunger, t: n.thirst ?? 1 };
  n.hunger = r2(meterAfter(was.h, thrift)); n.thirst = r2(meterAfter(was.t, thrift));
  const skip = E.sim.clock.skip;
  if (p.flags.captive || E.sim.services.hero?.kept?.()) {
    // whoever holds him feeds him: badly, but he is worth more alive
    n.hunger = Math.max(n.hunger, 0.45); n.thirst = Math.max(n.thirst, 0.5);
  } else if (skip && skip.kind !== 'sleep') {
    // on the road every stream is a drink, and a man eats as he goes, out of his pack
    if (n.thirst < 0.6) n.thirst = 0.8;
    if (n.hunger < HUNGRY) autoEat(E, p, HUNGRY, 0.9);
  }
  const under = (a: number, b: number, line: number): boolean => a >= line && b < line;
  const say = (text: string, level: 'info' | 'warn' | 'danger'): void => { E.notify(text, level, p.id); };
  if (under(was.t, n.thirst, HUNGRY)) say('You are thirsty.', 'info');
  else if (under(was.t, n.thirst, FAINT)) say('You are weak with thirst. Drink: a well, a stream, or your waterskin.', 'warn');
  if (under(was.h, n.hunger, HUNGRY)) say('You are hungry.', 'info');
  else if (under(was.h, n.hunger, FAINT)) say('You are weak with hunger. Eat something.', 'warn');
  let cost = 0;
  if (n.thirst <= 0) { cost += thrift / PARCH_HOURS; warn(E, p, 'parched', 'You are dying of thirst. Without water you will not see tomorrow.', 'danger'); }
  if (n.hunger <= 0) { cost += thrift / STARVE_HOURS; warn(E, p, 'starve', 'You are starving. You have three days in you, no more.', 'danger'); }
  return cost;
}

/** Work speed multiplier from hunger, tiredness, cold and injury (1 when all is well). */
export function needsFactor(p: Person): number {
  const n = p.needs;
  let f = 1;
  if (p.might) f *= vigour(p);
  else if (n.hunger < 0.3) f *= n.hunger < 0.1 ? 0.6 : 0.78;
  if (n.rest < 0.3) f *= n.rest < 0.1 ? 0.6 : 0.78;
  if (n.warmth < 0.25) f *= 0.85;
  const th = n.thirst ?? 1;
  if (!p.might && th < 0.25) f *= th < 0.08 ? 0.62 : 0.8;
  if (p.health.hp < 1) f *= 0.6 + 0.4 * p.health.hp;
  return f;
}

/**
 * The cost of a work bout in food and strength; `heavy` is 0 (light) to 1 (ploughing, mining, felling). On a ten-minute day a bout
 * was half a game hour: on top of the hour's ordinary 0.026 hunger and 0.036 rest, heavy work cost about as much again (a hard day of
 * twenty bouts left a well-fed player tired by evening, not collapsed). A bout is a fixed few seconds of play, so a longer day holds
 * more of them (150 on a thirty-minute day), and the cost of each is scaled back by the same factor as its experience (skills.ts
 * `XP_SCALE`): the day's cost of work is what it was.
 */
export function drainWork(E: Econ, p: Person, heavy: number): void {
  // (a hero's meters go by the clock: work takes a little more, never so much that three meals will not do)
  const k = (600 / DAY_SECONDS) * (p.might ? 0.25 : 1);
  p.needs.hunger = r2(clamp01(p.needs.hunger - (0.002 + 0.0055 * heavy) * k));
  p.needs.rest = r2(clamp01(p.needs.rest - (0.0025 + 0.009 * heavy) * (600 / DAY_SECONDS)));
  // sweat: a long day of heavy work dries a body out (a sickle in August more than a distaff by the fire)
  if (E.isPlayer(p.id)) p.needs.thirst = r2(clamp01((p.needs.thirst ?? 1) - (0.001 + 0.006 * heavy) * k));
  E.state.touch(p);
}

/** Warmth of what the character wears (0..~0.5). */
export function clothingWarmth(E: Econ, p: Person): number {
  const eq = E.save.eq[String(p.id)];
  let w = 0;
  for (const slot of ['body', 'back'] as const) {
    const key = eq?.[slot];
    if (!key || bagGet(p.inventory, key) <= 0) continue;
    const g = GOODS[parseItemKey(key).good];
    if (g?.warmth) w += g.warmth * (0.7 + 0.15 * qualityOf(key));
  }
  return w;
}

/** How well the character dresses for their station: each tier above commoner expects better clothes. */
export function clothingStatus(E: Econ, p: Person): number {
  const eq = E.save.eq[String(p.id)];
  const key = eq?.body;
  if (!key || bagGet(p.inventory, key) <= 0) return 0;
  return qualityOf(key) + (eq?.back ? 0.5 : 0);
}

export function consume(E: Econ, p: Person, key: ItemKey, qty = 1): Result {
  const g = GOODS[parseItemKey(key).good];
  if (!g || !g.food) return { ok: false, reason: 'You cannot eat that' };
  if (qty <= 0) return { ok: false, reason: 'Nothing to eat' };
  const drink = g.category === 'drink';
  if (p.needs.hunger >= 0.97 && !(drink && (p.needs.thirst ?? 1) < 0.95)) return { ok: false, reason: drink ? 'You are not thirsty' : 'You are not hungry' };
  if (bagGet(p.inventory, key) + 1e-6 < qty) return { ok: false, reason: `You do not have ${qty} ${g.unit}` };
  bagTake(p.inventory, key, qty);
  p.needs.hunger = r2(clamp01(p.needs.hunger + fed(p, g.food) * qty * (g.raw ? RAW_WORTH : 1)));
  if (g.raw) rawFlesh(E, p, key, qty);
  // a quart of ale (0.25 gallon) slakes about a third of a day's thirst
  if (drink) p.needs.thirst = r2(clamp01((p.needs.thirst ?? 1) + (p.might ? DRAUGHT * 4 : DRINK_SLAKE) * qty * (0.25 / (g.sip ?? 0.25))));
  if (g.meal) {
    // a hot dish cheers and warms
    adjustMood(E, p, 0.05 * qty);
    p.needs.warmth = r2(clamp01(p.needs.warmth + 0.04 * qty));
    // and a hero mends on it (sim/hero): a bowl is worth a bandage
    if (p.might && p.health.hp < 1 && !E.sim.services.combat?.isFighting(p.id)) p.health.hp = r2(clamp01(p.health.hp + 0.06 * Math.min(3, qty)));
  } else if (p.might && !drink && !g.raw && p.health.hp < 1 && !E.sim.services.combat?.isFighting(p.id)) p.health.hp = r2(clamp01(p.health.hp + 0.03 * Math.min(3, qty)));
  if (drink) adjustMood(E, p, 0.03 * qty);
  else if (g.id === 'cheese' || g.id === 'honey') adjustMood(E, p, 0.02 * qty);
  E.state.touch(p);
  return { ok: true };
}

/** What a pound of raw flesh is worth against the same cooked. */
export const RAW_WORTH = 0.5;
/** The odds that a pound of it turns the stomach. */
export const RAW_RISK = 0.16;

/** Raw meat or fish: no pleasure in it, and now and then a day of the flux. The same bite on the same day always falls the same way. */
function rawFlesh(E: Econ, p: Person, key: ItemKey, qty: number): void {
  adjustMood(E, p, -0.03 * qty);
  const safe = Math.pow(1 - RAW_RISK, qty);
  if (p.health.conditions.length || hash01(p.id, Math.round(E.day * 96), key.length * 31 + Math.round(qty * 10)) < safe) return;
  p.health.conditions.push({ id: 'flux', since: E.day, until: E.day + 1, severity: 1 });
  p.health.hp = r2(Math.max(0.2, p.health.hp - 0.12));
  warn(E, p, 'flux', 'The raw meat has turned your stomach: a day of the flux. Cook it next time (make a campfire, or use a hearth).', 'warn');
}

/** Thirst slaked by a gallon of drink (a quart: about a third of the bar). */
export const DRINK_SLAKE = 1.4;
/** Thirst lost in an hour awake (a dry day: thirsty by mid-afternoon without a drink at noon). */
export const THIRST_PER_HOUR = 0.06;

/** A drink of water at a well, a stream or the house (free; it slakes but does not cheer). */
export function drinkWater(E: Econ, p: Person): Result {
  const skin = E.sim.services.hero?.fillSkin?.() ?? false;
  if ((p.needs.thirst ?? 1) >= 0.97) return skin ? { ok: true } : { ok: false, reason: 'You are not thirsty' };
  p.needs.thirst = 1;
  E.state.touch(p);
  return { ok: true };
}

export function adjustMood(E: Econ, p: Person, delta: number): void {
  const k = String(p.id);
  const v = Math.max(-0.5, Math.min(0.5, (E.save.mood[k] ?? 0) + delta));
  if (Math.abs(v) < 0.005) delete E.save.mood[k]; else E.save.mood[k] = Math.round(v * 1000) / 1000;
  E.touchSave();
}

const warned = new Map<number, number>();

function warn(E: Econ, p: Person, kind: string, text: string, level: 'warn' | 'danger'): void {
  const day = Math.floor(E.day * 3); // once per eight hours
  const key = p.id * 10 + kind.charCodeAt(0) % 10;
  if (warned.get(key) === day) return;
  warned.set(key, day);
  if (warned.size > 200) warned.clear();
  E.notify(text, level, p.id);
}

/** Every hour: the player's needs move, and what they cost in health. */
export function playerHour(E: Econ, info: HourInfo): void {
  const p = E.person(E.playerId);
  if (!p || p.death || E.state.run.phase !== 'alive') return;
  const n = p.needs;
  const sleeping = E.sim.clock.skip?.kind === 'sleep';
  const part = dayPart(E.day);
  const night = part === 'night';

  // the hero's lean living (sim/hero might.thrift): hunger and thirst come slower
  const thrift = p.might?.thrift ?? 1;
  const hero = !!p.might, lost = hero ? heroHour(E, p, thrift) : 0;
  if (!hero) n.hunger = r2(clamp01(n.hunger - (sleeping ? 0.01 : 0.026) * thrift));
  if (!sleeping) n.rest = r2(clamp01(n.rest - 0.036 - (night ? 0.01 : 0)));
  else n.rest = r2(clamp01(n.rest + 0.12));
  // thirst: slow asleep (and on the road, where every stream is a drink), steady awake, quicker in the summer heat
  const hot = Math.min(0.02, Math.max(0, E.sim.view.weather().temperature - 18) * 0.003);
  if (!hero) n.thirst = r2(clamp01((n.thirst ?? 1) - (sleeping || E.sim.clock.skip ? 0.012 : THIRST_PER_HOUR + hot) * thrift));

  // two meals a day at the household table, charged to the household by the macro tick (macro.ts): board and lodging,
  // the family's supper. Away from the home village there is no table: carry bread or buy a meal.
  // (a hero sees to himself: the table is there when he sits down at it)
  if (!hero && (info.hour === 7 || info.hour === 18) && n.hunger < 0.8 && E.save.last.board === 1) {
    const hh = E.hhOf(p);
    if (hh && hh.settlement === p.settlement) n.hunger = r2(Math.max(n.hunger, 0.92));
  }
  // small ale or water at the household table, morning and evening, whoever pays for the board: the noon drink is yours to find
  if (!hero && (info.hour === 7 || info.hour === 18) && (n.thirst ?? 1) < 0.9) {
    const hh = E.hhOf(p);
    if (hh && hh.settlement === p.settlement) n.thirst = 0.9;
  }
  if (!hero) autoEat(E, p);

  // warmth: weather against clothes, shelter and fire
  const w = E.sim.view.weather();
  const cold = Math.max(0, 11 - w.temperature) / 22;
  const wet = w.rain * 0.18 + w.snow * 0.22;
  const hh = E.hhOf(p);
  const fire = hh && (bagGet(hh.stores, 'firewood') > 0.2) ? 0.15 : 0;
  const shelter = night || sleeping ? 0.28 : 0;
  const target = clamp01(0.95 - cold - wet * (shelter > 0 ? 0.3 : 1) + clothingWarmth(E, p) + shelter + fire - 0.15);
  n.warmth = r2(clamp01(n.warmth + (target - n.warmth) * 0.25));

  // mood
  const boost = E.save.mood[String(p.id)] ?? 0;
  const status = Math.min(0.12, 0.03 * (p.rankTier - 1)) + 0.04 * Math.min(2, Math.max(0, clothingStatus(E, p) - 0.5));
  const moodTarget = clamp01(0.3 + 0.22 * n.hunger + 0.12 * n.rest + 0.1 * n.warmth + status + 0.2 * p.health.hp + boost);
  n.mood = r2(clamp01(n.mood + (moodTarget - n.mood) * 0.1));
  if (boost !== 0) {
    const nb = boost * 0.93;
    if (Math.abs(nb) < 0.01) delete E.save.mood[String(p.id)]; else E.save.mood[String(p.id)] = Math.round(nb * 1000) / 1000;
    E.touchSave();
  }

  // health
  let hp = p.health.hp - lost;
  const ill = p.health.conditions.length > 0;
  if (!hero && n.hunger <= 0.03) {
    hp -= 0.012;
    warn(E, p, 'starve', 'You are starving.', 'danger');
  } else if (!hero && n.hunger < 0.2) warn(E, p, 'hungry', 'You are very hungry.', 'warn');
  if (n.warmth <= 0.1) {
    hp -= 0.015;
    warn(E, p, 'cold', 'You are freezing.', 'danger');
  } else if (n.warmth < 0.25) warn(E, p, 'chill', 'You are cold.', 'warn');
  if (n.rest < 0.12) warn(E, p, 'tired', 'You are exhausted: sleep.', 'warn');
  const thirst = n.thirst ?? 1;
  if (!hero && thirst <= 0.03) {
    hp -= 0.015;
    warn(E, p, 'parched', 'You are parched: drink, at a well or from your pack.', 'danger');
  } else if (!hero && thirst < 0.2) warn(E, p, 'dry', 'You are thirsty. A well, the alehouse or ale in your pack.', 'warn');
  if (!ill && hp < 1 && n.hunger > 0.4 && n.warmth > 0.4 && n.rest > 0.25 && thirst > 0.25) hp += 0.006;
  hp = Math.max(0, Math.min(1, hp));
  if (hp !== p.health.hp) { p.health.hp = r2(hp); }
  E.state.touch(p);
  if (p.health.hp <= 0.02 && (!ill || lost > 0)) {
    const cause = n.hunger <= 0.03 || thirst <= 0.03 ? 'famine' : 'exposure';
    killPerson(E.sim, p, cause, E.day);
  }
}

/** Grain, pulses and flour make a pottage when the larder holds nothing prepared. */
export const POTTAGE = ['flour', 'rye', 'barley', 'oats', 'wheat', 'peas', 'beans'];

/** A meal from the household's stores: prepared food first, otherwise a pottage of flour or grain. */
export function eatAtHome(E: Econ, p: Person): { ok: boolean; message: string } {
  const hh = E.hhOf(p);
  if (!hh) return { ok: false, message: 'You have no household.' };
  const foods = bagEntries(hh.stores).filter(([k]) => GOODS[parseItemKey(k).good]?.food && GOODS[parseItemKey(k).good].category !== 'livestock');
  // bread or flat cakes first, then cheese, vegetables and a little ale
  const order = [...MEALS, 'berries', 'apples', 'mushrooms', 'bread', 'cheese', 'eggs', 'nuts', 'vegetables', 'meat', 'fish', 'salt_meat', 'ale', 'honey'];
  foods.sort((a, b) => order.indexOf(parseItemKey(a[0]).good) - order.indexOf(parseItemKey(b[0]).good));
  let ate = 0;
  for (const [k, have] of foods) {
    if (p.needs.hunger >= 0.9) break;
    const g = GOODS[parseItemKey(k).good];
    const need = ((p.might ? 1 : 0.92) - p.needs.hunger) / fed(p, g.food ?? 0.2);
    const unit = g.category === 'drink' ? g.sip ?? 0.25 : 1;
    const qty = Math.min(have, Math.max(unit, Math.ceil(need / unit) * unit), g.category === 'drink' ? 0.5 : 3);
    bagTake(hh.stores, k, qty);
    p.needs.hunger = Math.min(1, Math.round((p.needs.hunger + fed(p, g.food ?? 0.2) * qty) * 1000) / 1000);
    if (g.meal) { adjustMood(E, p, 0.05 * qty); p.needs.warmth = r2(clamp01(p.needs.warmth + 0.04 * qty)); }
    ate++;
    if (ate >= 3) break;
  }
  if (ate === 0) {
    for (const g of POTTAGE) {
      // a gallon of grain is 3 to 4 days of rations (diet.ts); a ration is about 0.55 of the hunger bar
      const per = g === 'flour' ? 0.06 : (RATION[g] ?? 3) * 0.55;
      const have = bagGet(hh.stores, g);
      if (have <= 0.1) continue;
      const want = Math.max(0, 0.92 - p.needs.hunger) / per;
      const qty = Math.min(have, Math.max(0.05, Math.ceil(want * 20) / 20), g === 'flour' ? 12 : 0.6);
      bagTake(hh.stores, g, qty);
      p.needs.hunger = Math.round(Math.min(1, p.needs.hunger + per * qty) * 1000) / 1000;
      ate++;
      break;
    }
  }
  // there is small ale on the table
  if (ate > 0 && p.might) p.needs.thirst = r2(clamp01((p.needs.thirst ?? 1) + DRAUGHT));
  E.state.touchHousehold(hh);
  E.state.touch(p);
  return ate > 0 ? { ok: true, message: 'You eat at the family table.' } : { ok: false, message: 'There is nothing to eat.' };
}

/** A hungry character with food in the pack, or at the family table in the home village, eats without being told: nobody should have to click a loaf twice a day. */
function autoEat(E: Econ, p: Person, below = 0.3, upTo = 0.8): void {
  if (p.needs.hunger >= below) return;
  // (raw flesh only when there is nothing else, and he is starving)
  const all = Object.keys(p.inventory).filter((k) => k.charCodeAt(0) !== 126 && GOODS[parseItemKey(k).good]?.food && GOODS[parseItemKey(k).good].category !== 'livestock');
  const cooked = all.filter((k) => !GOODS[parseItemKey(k).good].raw);
  const foods = cooked.length || p.needs.hunger > 0.1 ? cooked : all;
  if (foods.length === 0) {
    // nothing in the pack: in the home village the family table is not far
    const hh = E.hhOf(p);
    if (hh && hh.settlement === p.settlement && eatAtHome(E, p).ok && !E.sim.clock.skip) E.notify('You eat at the family table.', 'info', p.id);
    return;
  }
  // bread and cheese before ale and vegetables
  const order = [...MEALS, 'berries', 'apples', 'mushrooms', 'bread', 'cheese', 'nuts', 'meat', 'fish', 'salt_meat', 'eggs', 'vegetables', 'honey', 'ale'];
  foods.sort((a, b) => order.indexOf(parseItemKey(a).good) - order.indexOf(parseItemKey(b).good));
  let ate = 0;
  for (const k of foods) {
    if (p.needs.hunger >= upTo - 0.1) break;
    const g = GOODS[parseItemKey(k).good];
    const have = bagGet(p.inventory, k);
    const unit = g.category === 'drink' ? g.sip ?? 0.25 : 1;
    const qty = Math.min(have, Math.max(unit, Math.ceil(((upTo - p.needs.hunger) / fed(p, g.food ?? 0.2)) / unit) * unit));
    if (consume(E, p, k, qty).ok) ate++;
    if (ate >= 3) break;
  }
  if (ate > 0) E.notify('You eat from your pack.', 'info', p.id);
}

/** Every season the training bonus of the player fades a little unless exercised (sim/skills.ts asks for a call). */
export function seasonalNeeds(E: Econ): void {
  const p = E.person(E.playerId);
  if (p && !p.death) { decayStatBonus(p, 0.04); E.state.touch(p); }
}
