// The quick menu (docs/HERO.md §Quick menu): what a man may want in his hand, on his wound or in his mouth without opening a page. His
// weapons (the best he carries of each kind), what mends him, and the best of his food. Pure over the hero runtime; the menu itself is
// ui/hud/quick.ts.
import { GOODS } from '../economy/data';
import { parseItemKey } from '../economy/types';
import { SPLIT, shieldState, shieldWord } from '../shield';
import type { Result } from './index';
import { itemDef, itemName, itemScore } from './catalog';
import { SKIN, type Hero } from './index';
import type { ItemInst } from './types';
import { wearOf, wearWord } from './wear';

export type QuickGroup = 'weapon' | 'fire' | 'heal' | 'food' | 'gear';
export interface QuickItem {
  id: string;
  group: QuickGroup;
  label: string;
  /** What it does, or the state it is in, in a few words. */
  note: string;
  icon: 'dagger' | 'archery' | 'shield' | 'drop' | 'heart' | 'bread' | 'cup' | 'hatchet' | 'hammer' | 'flame' | 'torch' | 'skin' | 'horse' | 'helm' | 'armour' | 'tunic' | 'hand' | 'boot' | 'ring' | 'bag';
  /** In his hand now. */
  on: boolean;
  /** Why it cannot be used now. */
  why?: string;
  n?: number;
}

/** What each remedy gives back (of his whole health) and the seconds before the next can be put on. */
export const REMEDIES: Readonly<Record<string, { hp: number; label: string; note: string }>> = {
  bandage: { hp: 0.2, label: 'Bandage', note: 'closes one wound' },
  salve: { hp: 0.4, label: 'Healing salve', note: 'closes three wounds' },
};
export const REMEDY_WAIT = 4;
const WORN_ICON: Partial<Record<string, QuickItem['icon']>> = { head: 'helm', body: 'armour', cloak: 'tunic', hands: 'hand', feet: 'boot', ring: 'ring', amulet: 'ring' };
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
  const burns = H.torchLit();
  if (H.torches() >= 1 || burns) out.push(torchItem(H));
  if (wall) out.push({ id: `fire:burn:${wall.id}`, group: 'fire', label: `Set fire to the ${wall.name}`, note: burns ? 'with the torch in your hand' : 'lights a torch', icon: 'flame', on: false });
  if (H.bowed() && (H.litArrows() > 0 || H.flameByHim())) {
    const n = H.litArrows();
    out.push({ id: 'fire:arrows', group: 'fire', label: 'Light your arrows', note: n ? `${n} burning` : 'at the fire beside you', icon: 'flame', on: n > 0, why: H.flameByHim() ? undefined : 'No fire within reach' });
  }
  // ---- on the wound ----
  const hurt = me.health.hp < 0.995 || (H.sim.services.combat?.wounds(d.person).length ?? 0) > 0;
  const wait = H.remedyWait();
  for (const [good, r] of Object.entries(REMEDIES)) {
    const n = H.countGood(good);
    out.push({
      id: `heal:${good}`, group: 'heal', label: r.label, note: r.note, icon: good === 'salve' ? 'heart' : 'drop', on: false, n,
      why: n < 1 ? 'None left: village shops sell them' : !hurt ? 'You are not hurt' : wait > 0 ? `In ${Math.ceil(wait)} s` : undefined,
    });
  }
  out.push(skinItem(H));
  // ---- in the mouth: hot dishes first, then what fills most; raw flesh last ----
  const foods = Object.entries(me.inventory).map(([key, n]) => ({ key, n, g: GOODS[parseItemKey(key).good] })).filter((f) => f.g?.food && f.n >= 0.99);
  foods.sort((a, b) => worth(b.g) - worth(a.g));
  for (const f of foods.slice(0, Math.max(1, Math.min(FOODS, MOST - out.length)))) {
    const drink = f.g.category === 'drink';
    const full = drink && me.might ? (me.needs.thirst ?? 1) >= 0.97 : me.needs.hunger >= 0.97 && !(drink && (me.needs.thirst ?? 1) < 0.95);
    out.push({ id: `eat:${f.key}`, group: 'food', label: f.g.name, note: f.g.meal ? 'a hot meal' : f.g.raw ? 'raw: cook it first' : '', icon: drink ? 'cup' : 'bread', on: false, n: servings(f.g, f.n), why: full ? (drink ? 'You are not thirsty' : 'You are not hungry') : undefined });
  }
  return out.slice(0, MOST);
}

/** The waterskin: a drink of it, or at a stream his fill and the skin full again. */
function skinItem(H: Hero): QuickItem {
  const n = H.skin(), water = H.atWater(), slaked = (H.me()?.needs.thirst ?? 1) >= 0.97;
  return { id: 'drink:skin', group: 'food', label: water ? 'Drink here and fill the waterskin' : 'Waterskin', note: water ? '' : 'a drink of water', icon: 'skin', on: false, n,
    why: water ? (slaked && n >= SKIN ? 'It is full, and you are not thirsty' : undefined) : n < 1 ? 'It is empty: fill it at a well or a stream' : slaked ? 'You are not thirsty' : undefined };
}

/** What a thing to eat or drink shows: a drink is a quart of what he carries by the gallon. */
const servings = (g: { category: string; sip?: number }, n: number): number => Math.floor(g.category === 'drink' ? n / (g.sip ?? 0.25) + 1e-6 : n);

/** The torch: lit and in his hand, or in his pack. */
function torchItem(H: Hero): QuickItem {
  const burns = H.torchLit(), n = H.torches(), left = Math.round(H.torchLeft() * 100);
  return { id: 'fire:torch', group: 'fire', label: burns ? 'Torch, burning' : 'Torch', note: burns ? `${left}% left: again to put it out` : left ? `one is ${left}% whole` : 'light in the dark', icon: 'torch', on: burns, n, why: n < 1 && !burns ? 'No torch left' : undefined };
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
  if (what === 'wear') {
    const i = d.bag.find((x) => x.uid === Number(ref)), slot = i && itemDef(i.def)?.slot;
    if (!i || !slot) return { ok: false, reason: 'Not now' };
    return d.equip[slot] === i.uid ? H.unequip(slot) : H.equip(i.uid);
  }
  // (the whistle says for itself what comes of it)
  if (what === 'do' && ref === 'horse') { const r = H.deps.player?.callHorse?.(); return r?.ok ? { ok: true } : { ok: false, reason: r?.reason?.replace(/\.$/, '') ?? 'Not now' }; }
  if (what === 'heal' || what === 'eat') { const why = thing(H, id)?.why; if (why) return { ok: false, reason: why }; }
  // (what comes out of the pouch is seen to: he reaches for it, and it is in his mouth or on his arm before the next)
  if (what === 'heal') {
    if (H.deps.player?.gesture?.('bind') === false) return { ok: false, reason: 'Your hands are not free' };
    return H.remedy(ref);
  }
  if (what === 'drink') {
    const why = skinItem(H).why;
    if (why) return { ok: false, reason: why };
    if (H.deps.player?.gesture?.('drink') === false) return { ok: false, reason: 'Your hands are not free' };
    return H.drinkSkin();
  }
  if (what === 'eat') {
    const g = GOODS[parseItemKey(ref).good];
    const drink = g?.category === 'drink';
    if (H.deps.player?.gesture?.(drink ? 'drink' : 'eat') === false) return { ok: false, reason: 'Your hands are not free' };
    const r = H.deps.economy?.consume(d.person, ref, drink ? g.sip ?? 0.25 : 1) ?? { ok: false, reason: 'Not now' };
    if (!r.ok) return r;
    return { ok: true, message: `You ${drink ? `drink a draught of ${g?.name.toLowerCase()}` : `eat ${g?.unitOne ? `a ${g.unitOne}` : g?.name.toLowerCase() ?? 'it'}`}.` };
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
    const hurt = me.health.hp < 0.995 || (H.sim.services.combat?.wounds(d.person).length ?? 0) > 0;
    return { id, group: 'heal', label: r.label, note: r.note, icon: ref === 'salve' ? 'heart' : 'drop', on: false, n, why: n < 1 ? 'None left: village shops sell them' : !hurt ? 'You are not hurt' : wait > 0 ? `In ${Math.ceil(wait)} s` : undefined };
  }
  if (what === 'fire' && ref === 'torch') {
    return torchItem(H);
  }
  if (what === 'drink') return skinItem(H);
  if (what === 'wear') {
    const i = d.bag.find((x) => x.uid === Number(ref)), def = i && itemDef(i.def);
    if (!i || !def) return null;
    const on = d.equip[def.slot] === i.uid;
    return { id, group: 'gear', label: itemName(i), note: on ? 'again to take it off' : 'puts it on', icon: WORN_ICON[def.slot] ?? 'bag', on, why: H.cannotWear(i) ?? undefined };
  }
  if (what === 'do' && ref === 'horse') return { id, group: 'gear', label: 'Whistle for your horse', note: '', icon: 'horse', on: false, why: (d.mends ?? 0) > H.day ? 'Your horse was hurt: she is at home until tomorrow' : undefined };
  if (what === 'fire' && ref === 'arrows') {
    const n = H.litArrows();
    return { id, group: 'fire', label: 'Light your arrows', note: n ? `${n} burning` : 'at a fire', icon: 'flame', on: n > 0, why: !H.bowed() ? 'You hold no bow' : !H.flameByHim() ? 'No fire within reach' : undefined };
  }
  if (what === 'eat') {
    const g = GOODS[parseItemKey(ref).good];
    if (!g?.food) return null;
    const drink = g.category === 'drink', n = servings(g, me.inventory[ref] ?? 0);
    const full = drink && me.might ? (me.needs.thirst ?? 1) >= 0.97 : me.needs.hunger >= 0.97 && !(drink && (me.needs.thirst ?? 1) < 0.95);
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
  ids.push('heal:bandage', 'heal:salve', 'fire:torch', 'drink:skin');
  if (arms.some((i) => kindOf(itemDef(i.def)!.base) === 'bow')) ids.push('fire:arrows');
  ids.push(...eatables(H));
  ids.push('do:horse');
  for (const i of d.bag) { const s = itemDef(i.def)?.slot; if (s && s !== 'main' && s !== 'off' && !H.cannotWear(i)) ids.push(`wear:${i.uid}`); }
  return ids.map((id) => thing(H, id)).filter((x): x is QuickItem => !!x);
}

function eatables(H: Hero): string[] {
  return Object.entries(H.me()?.inventory ?? {}).map(([key, n]) => ({ key, n, g: GOODS[parseItemKey(key).good] })).filter((f) => f.g?.food && f.n >= 0.99)
    .sort((a, b) => worth(b.g) - worth(a.g)).map((f) => `eat:${f.key}`);
}

/** What lies in each place: his choice, else the most useful thing for that place (two weapons or one and a torch, a bandage, a salve, food, drink). */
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
  const auto: Array<string | undefined> = [arms[0], arms[1] ?? (taken.has('fire:torch') || (H.torches() < 1 && !H.torchLit()) ? undefined : 'fire:torch'), taken.has('heal:bandage') ? undefined : 'heal:bandage', taken.has('heal:salve') ? undefined : 'heal:salve', food[0], taken.has('drink:skin') ? drinks[0] ?? food[1] : 'drink:skin'];
  for (let k = 0; k < BAR; k++) {
    const id = chosen[k];
    if (id === '') { out.push(null); continue; }
    out.push((id ? thing(H, id) : null) ?? (auto[k] ? thing(H, auto[k]!) : null));
  }
  return out;
}

/** Something new to eat goes on the bar by itself: in an empty place, one whose food is gone, or that of the poorest food. */
export function toBar(H: Hero, id: string): number {
  const now = barList(H), at = now.findIndex((x) => x?.id === id);
  if (at >= 0) return at;
  let k = now.findIndex((x) => !x || (x.group === 'food' && x.id !== 'drink:skin' && (x.n ?? 1) < 1));
  if (k < 0) k = now.findIndex((x) => x?.group === 'food' && x.icon === 'bread');
  return k >= 0 && setBar(H, k, id).ok ? k : -1;
}

/** Puts a thing in a place (it leaves the place it had); '' leaves the place empty; null gives the place back to the game. */
export function setBar(H: Hero, slot: number, id: string | null): Result {
  const d = H.data();
  if (!d || slot < 0 || slot >= BAR) return { ok: false, reason: 'Not now' };
  const bar = { ...(d.bar ?? {}) };
  if (id) {
    // (what lay there goes where the thing comes from: nothing is lost by moving one)
    const now = barList(H), from = now.findIndex((x) => x?.id === id), was = now[slot]?.id;
    for (const k of Object.keys(bar)) if (bar[Number(k)] === id) delete bar[Number(k)];
    if (from >= 0 && from !== slot) bar[from] = was ?? '';
  }
  if (id === null) delete bar[slot]; else bar[slot] = id;
  d.bar = bar;
  H.touch();
  return { ok: true };
}
