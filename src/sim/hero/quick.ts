// The quick menu (docs/HERO.md §Quick menu): what a man may want in his hand, on his wound or in his mouth without opening a page. His
// weapons (the best he carries of each kind), what mends him, and the best of his food. Pure over the hero runtime; the menu itself is
// ui/hud/quick.ts.
import { GOODS } from '../economy/data';
import { parseItemKey } from '../economy/types';
import { SPLIT, shieldState, shieldWord } from '../shield';
import type { Result } from './index';
import { itemDef, itemName, itemScore } from './catalog';
import type { Hero } from './index';
import type { ItemInst } from './types';
import { wearOf, wearWord } from './wear';

export type QuickGroup = 'weapon' | 'fire' | 'heal' | 'food';
export interface QuickItem {
  id: string;
  group: QuickGroup;
  label: string;
  /** What it does, or the state it is in, in a few words. */
  note: string;
  icon: 'dagger' | 'archery' | 'shield' | 'drop' | 'heart' | 'bread' | 'cup' | 'hatchet' | 'hammer' | 'flame';
  /** In his hand now. */
  on: boolean;
  /** Why it cannot be used now. */
  why?: string;
  n?: number;
}

/** What each remedy gives back (of his whole health) and the seconds before the next can be put on. */
export const REMEDIES: Readonly<Record<string, { hp: number; label: string; note: string }>> = {
  bandage: { hp: 0.14, label: 'Bandage', note: 'stops the bleeding' },
  salve: { hp: 0.38, label: 'Healing salve', note: 'mends a third of you' },
};
export const REMEDY_WAIT = 7;
const WEAPONS = 4, FOODS = 3;
/** One number each. */
const MOST = 9;

const kindOf = (base: string): string => (base === 'shortbow' || base === 'longbow' || base === 'crossbow' ? 'bow' : base === 'sword' || base === 'longsword' ? 'sword' : base === 'war_axe' || base === 'axe' ? 'axe' : base);
const iconOf = (base: string): QuickItem['icon'] => { const k = kindOf(base); return k === 'bow' ? 'archery' : k === 'axe' ? 'hatchet' : k === 'mace' || k === 'hammer' ? 'hammer' : 'dagger'; };

export function quickList(H: Hero): QuickItem[] {
  const d = H.data(), me = H.me();
  if (!d || !me) return [];
  const out: QuickItem[] = [];
  // ---- in the hand: what he holds, then the best of every other kind ----
  const held = H.equipped('main');
  const kinds = new Map<string, ItemInst>();
  const arms = d.bag.filter((i) => itemDef(i.def)?.slot === 'main' && !H.cannotWear(i) && wearOf(i) > 0);
  arms.sort((a, b) => H.armScore(b) - H.armScore(a));
  if (held) kinds.set(kindOf(itemDef(held.def)!.base), held);
  for (const i of arms) { const k = kindOf(itemDef(i.def)!.base); if (!kinds.has(k)) kinds.set(k, i); }
  // with room to spare, the second best of a kind (a man with three swords and no axe)
  for (const i of arms) { if (kinds.size >= WEAPONS) break; if (![...kinds.values()].includes(i)) kinds.set(`${i.uid}`, i); }
  // (a wall within arm's reach that would burn takes one of the nine places)
  const wall = H.burnable();
  for (const i of [...kinds.values()].slice(0, wall ? WEAPONS - 1 : WEAPONS)) {
    const def = itemDef(i.def)!;
    const side = H.sideArm(i);
    out.push({ id: `arm:${i.uid}`, group: 'weapon', label: itemName(i), note: [side ? 'a side arm' : '', wearOf(i) < 0.95 ? wearWord(i) : ''].filter(Boolean).join(', '), icon: iconOf(def.base), on: i === held });
  }
  // another shield, when the one on his arm is done for (or there is none)
  const off = H.equipped('off');
  const whole = (i: ItemInst): number => shieldState(H.state, d.person, `h${i.uid}`);
  if (!off || whole(off) < 0.3) {
    const spare = d.bag.filter((i) => i !== off && itemDef(i.def)?.base.startsWith('shield') && !H.cannotWear(i) && whole(i) > SPLIT).sort((a, b) => itemScore(b) * whole(b) - itemScore(a) * whole(a))[0];
    if (spare) out.push({ id: `off:${spare.uid}`, group: 'weapon', label: itemName(spare), note: shieldWord(whole(spare)), icon: 'shield', on: false });
  }
  // ---- fire: his torch, and arrows to light when there is a fire within reach ----
  const torches = H.countGood('torch'), burns = H.torchLit();
  if (torches >= 1 || burns) out.push({ id: 'fire:torch', group: 'fire', label: burns ? 'Put the torch out' : 'Light a torch', note: burns ? 'it is burning' : '', icon: 'flame', on: burns, n: Math.floor(torches) });
  if (wall) out.push({ id: `fire:burn:${wall.id}`, group: 'fire', label: `Set fire to the ${wall.name}`, note: burns ? 'with the torch in your hand' : 'lights a torch', icon: 'flame', on: false });
  if (H.bowed() && (H.litArrows() > 0 || H.flameByHim())) {
    const n = H.litArrows();
    out.push({ id: 'fire:arrows', group: 'fire', label: 'Light your arrows', note: n ? `${n} burning` : 'at the fire beside you', icon: 'flame', on: n > 0, why: H.flameByHim() ? undefined : 'No fire within reach' });
  }
  // ---- on the wound ----
  const hurt = me.health.hp < 0.995 || !!H.sim.services.combat?.bleeding?.(d.person);
  const wait = H.remedyWait();
  for (const [good, r] of Object.entries(REMEDIES)) {
    const n = H.countGood(good);
    out.push({
      id: `heal:${good}`, group: 'heal', label: r.label, note: r.note, icon: good === 'salve' ? 'heart' : 'drop', on: false, n,
      why: n < 1 ? 'None left: markets sell them' : !hurt ? 'You are not hurt' : wait > 0 ? `In ${Math.ceil(wait)} s` : undefined,
    });
  }
  // ---- in the mouth: hot dishes first, then what fills most; raw flesh last ----
  const foods = Object.entries(me.inventory).map(([key, n]) => ({ key, n, g: GOODS[parseItemKey(key).good] })).filter((f) => f.g?.food && f.n >= 0.99);
  foods.sort((a, b) => worth(b.g) - worth(a.g));
  for (const f of foods.slice(0, Math.max(1, Math.min(FOODS, MOST - out.length)))) {
    const drink = f.g.category === 'drink';
    const full = me.needs.hunger >= 0.97 && !(drink && (me.needs.thirst ?? 1) < 0.95);
    out.push({ id: `eat:${f.key}`, group: 'food', label: f.g.name, note: f.g.meal ? 'a hot meal' : f.g.raw ? 'raw: cook it first' : '', icon: drink ? 'cup' : 'bread', on: false, n: Math.floor(f.n), why: full ? (drink ? 'You are not thirsty' : 'You are not hungry') : undefined });
  }
  return out.slice(0, MOST);
}

function worth(g: { food?: number; meal?: boolean; raw?: boolean }): number { return (g.food ?? 0) + (g.meal ? 2 : 0) - (g.raw ? 1.5 : 0); }

export function quickUse(H: Hero, id: string): Result {
  const d = H.data(), me = H.me();
  if (!d || !me || me.death) return { ok: false, reason: 'Not now' };
  const [what, ref] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)];
  if (what === 'arm' || what === 'off') {
    if (what === 'arm' && d.equip.main === Number(ref)) { H.deps.player?.setDrawn?.(true); return { ok: true }; }
    if (what === 'off' && d.equip.off === Number(ref)) return { ok: true };
    const r = H.equip(Number(ref));
    if (r.ok && what === 'arm') H.deps.player?.setDrawn?.(true);
    return r;
  }
  if (what === 'fire' && ref.startsWith('burn:')) return H.kindle(Number(ref.slice(5)));
  if (what === 'fire') return ref === 'torch' ? H.lightTorch() : H.lightArrows();
  if (what === 'heal' || what === 'eat') { const why = thing(H, id)?.why; if (why) return { ok: false, reason: why }; }
  // (what comes out of the pouch is seen to: he reaches for it, and it is in his mouth or on his arm before the next)
  if (what === 'heal') {
    if (H.deps.player?.gesture?.('bind') === false) return { ok: false, reason: 'Your hands are not free' };
    return H.remedy(ref);
  }
  if (what === 'eat') {
    const g = GOODS[parseItemKey(ref).good];
    const drink = g?.category === 'drink';
    if (H.deps.player?.gesture?.(drink ? 'drink' : 'eat') === false) return { ok: false, reason: 'Your hands are not free' };
    const r = H.deps.economy?.consume(d.person, ref, 1) ?? { ok: false, reason: 'Not now' };
    if (!r.ok) return r;
    return { ok: true, message: `You ${drink ? 'drink' : 'eat'} ${g?.unitOne ? `a ${g.unitOne}` : g?.name.toLowerCase() ?? 'it'}.` };
  }
  return { ok: false, reason: 'Nothing there' };
}

// ---------------------------------------------------------------------------------------------
// The quick bar (docs/HERO.md §Quick bar): six places at the foot of the screen, chosen under Gear
// ---------------------------------------------------------------------------------------------

export const BAR = 6;

/** One thing by its id, as the bar shows it: also when there is none left of it. Null when it is no longer his (sold, broken up). */
function thing(H: Hero, id: string): QuickItem | null {
  const d = H.data(), me = H.me();
  if (!d || !me) return null;
  const at = id.indexOf(':'), what = id.slice(0, at), ref = id.slice(at + 1);
  if (what === 'arm' || what === 'off') {
    const i = d.bag.find((x) => x.uid === Number(ref)), def = i && itemDef(i.def);
    if (!i || !def) return null;
    const on = d.equip[what === 'arm' ? 'main' : 'off'] === i.uid, off = what === 'off';
    const state = off ? shieldState(H.state, d.person, `h${i.uid}`) : wearOf(i);
    return {
      id, group: 'weapon', label: itemName(i), note: off ? shieldWord(state) : wearOf(i) < 0.95 ? wearWord(i) : '', icon: off ? 'shield' : iconOf(def.base), on,
      why: H.cannotWear(i) ?? (state <= (off ? SPLIT : 0) ? 'It is broken: a smith can mend it' : undefined),
    };
  }
  if (what === 'heal') {
    const r = REMEDIES[ref], n = H.countGood(ref), wait = H.remedyWait();
    if (!r) return null;
    const hurt = me.health.hp < 0.995 || !!H.sim.services.combat?.bleeding?.(d.person);
    return { id, group: 'heal', label: r.label, note: r.note, icon: ref === 'salve' ? 'heart' : 'drop', on: false, n, why: n < 1 ? 'None left: markets sell them' : !hurt ? 'You are not hurt' : wait > 0 ? `In ${Math.ceil(wait)} s` : undefined };
  }
  if (what === 'fire' && ref === 'torch') {
    const n = H.countGood('torch'), burns = H.torchLit();
    return { id, group: 'fire', label: burns ? 'Put the torch out' : 'Light a torch', note: burns ? 'it is burning' : '', icon: 'flame', on: burns, n: Math.floor(n), why: n < 1 && !burns ? 'No torch left' : undefined };
  }
  if (what === 'fire' && ref === 'arrows') {
    const n = H.litArrows();
    return { id, group: 'fire', label: 'Light your arrows', note: n ? `${n} burning` : 'at a fire', icon: 'flame', on: n > 0, why: !H.bowed() ? 'You hold no bow' : !H.flameByHim() ? 'No fire within reach' : undefined };
  }
  if (what === 'eat') {
    const g = GOODS[parseItemKey(ref).good];
    if (!g?.food) return null;
    const n = Math.floor(me.inventory[ref] ?? 0), drink = g.category === 'drink';
    const full = me.needs.hunger >= 0.97 && !(drink && (me.needs.thirst ?? 1) < 0.95);
    return { id, group: 'food', label: g.name, note: g.meal ? 'a hot meal' : g.raw ? 'raw: cook it first' : '', icon: drink ? 'cup' : 'bread', on: false, n, why: n < 1 ? 'None left' : full ? 'You are full' : undefined };
  }
  return null;
}

/** Everything he has that can lie on the bar: his arms and shields, what mends him, fire, and all he can eat and drink. */
export function barChoices(H: Hero): QuickItem[] {
  const d = H.data(), me = H.me();
  if (!d || !me) return [];
  const ids: string[] = [];
  const arms = d.bag.filter((i) => itemDef(i.def)?.slot === 'main' && !H.cannotWear(i)).sort((a, b) => H.armScore(b) - H.armScore(a));
  for (const i of arms) ids.push(`arm:${i.uid}`);
  for (const i of d.bag) if (itemDef(i.def)?.base.startsWith('shield') && !H.cannotWear(i)) ids.push(`off:${i.uid}`);
  ids.push('heal:bandage', 'heal:salve', 'fire:torch');
  if (arms.some((i) => kindOf(itemDef(i.def)!.base) === 'bow')) ids.push('fire:arrows');
  ids.push(...eatables(H));
  return ids.map((id) => thing(H, id)).filter((x): x is QuickItem => !!x);
}

function eatables(H: Hero): string[] {
  return Object.entries(H.me()?.inventory ?? {}).map(([key, n]) => ({ key, n, g: GOODS[parseItemKey(key).good] })).filter((f) => f.g?.food && f.n >= 0.99)
    .sort((a, b) => worth(b.g) - worth(a.g)).map((f) => `eat:${f.key}`);
}

/** What lies in each place: his choice, else the most useful thing for that place (two weapons, a bandage, a salve, food, drink). */
export function barList(H: Hero): Array<QuickItem | null> {
  const d = H.data();
  if (!d) return [];
  const chosen = d.bar ?? {}, taken = new Set(Object.values(chosen));
  const out: Array<QuickItem | null> = [];
  const kinds = new Map<string, string>();
  for (const i of d.bag.filter((x) => itemDef(x.def)?.slot === 'main' && !H.cannotWear(x) && wearOf(x) > 0).sort((a, b) => H.armScore(b) - H.armScore(a))) {
    const k = kindOf(itemDef(i.def)!.base);
    // (what he holds stands for its kind, and a kind has one place)
    if (!kinds.has(k) || d.equip.main === i.uid) kinds.set(k, `arm:${i.uid}`);
  }
  const arms = [...kinds.values()].filter((id) => !taken.has(id)), eat = eatables(H).filter((id) => !taken.has(id));
  const drinks = eat.filter((id) => GOODS[parseItemKey(id.slice(4)).good].category === 'drink'), food = eat.filter((id) => !drinks.includes(id));
  const auto: Array<string | undefined> = [arms[0], arms[1], taken.has('heal:bandage') ? undefined : 'heal:bandage', taken.has('heal:salve') ? undefined : 'heal:salve', food[0], drinks[0] ?? food[1]];
  for (let k = 0; k < BAR; k++) {
    const id = chosen[k];
    if (id === '') { out.push(null); continue; }
    out.push((id ? thing(H, id) : null) ?? (auto[k] ? thing(H, auto[k]!) : null));
  }
  return out;
}

/** Puts a thing in a place (it leaves the place it had); '' leaves the place empty; null gives the place back to the game. */
export function setBar(H: Hero, slot: number, id: string | null): Result {
  const d = H.data();
  if (!d || slot < 0 || slot >= BAR) return { ok: false, reason: 'Not now' };
  const bar = { ...(d.bar ?? {}) };
  if (id) for (const k of Object.keys(bar)) if (bar[Number(k)] === id) delete bar[Number(k)];
  if (id === null) delete bar[slot]; else bar[slot] = id;
  d.bar = bar;
  H.touch();
  return { ok: true };
}
