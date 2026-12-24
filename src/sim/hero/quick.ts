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
    if (what === 'arm' && d.equip.main === Number(ref)) return { ok: true };
    const r = H.equip(Number(ref));
    if (r.ok && what === 'arm') H.deps.player?.setDrawn?.(true);
    return r;
  }
  if (what === 'fire' && ref.startsWith('burn:')) return H.kindle(Number(ref.slice(5)));
  if (what === 'fire') return ref === 'torch' ? H.lightTorch() : H.lightArrows();
  if (what === 'heal') return H.remedy(ref);
  if (what === 'eat') {
    const g = GOODS[parseItemKey(ref).good];
    const r = H.deps.economy?.consume(d.person, ref, 1) ?? { ok: false, reason: 'Not now' };
    return r.ok ? { ok: true, message: `You ${g?.category === 'drink' ? 'drink' : 'eat'} ${g?.unitOne ? `a ${g.unitOne}` : g?.name.toLowerCase() ?? 'it'}.` } : r;
  }
  return { ok: false, reason: 'Nothing there' };
}
