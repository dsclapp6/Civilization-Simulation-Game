// Arms given up at a door (docs/ROADS.md §At a lord's door): what a man has to hand over before he is let in, and has back when he comes out.
import type { Kept } from './bound';
import { itemDef } from './catalog';
import type { HeroCore } from './campaign';
import type { GearSlot } from './types';

/** Where they hang, since when, and what they are. `bid` 0: the gate of a castle. `been`: he has been inside since.
 *  `leash`: how far he may go from there before they are brought after him (m), where the place was not at the door itself. */
export interface Rack { sid: number; bid: number; x: number; z: number; day: number; been?: boolean; kept: Kept; men?: boolean; leash?: number }
const HELD: readonly GearSlot[] = ['main', 'off'];
const ARM = /^(sword|longsword|spear|dagger|knife|war_axe|mace|bill|lance|longbow|shortbow|crossbow|bow|arrows?|fire_arrows?|bolts?|shield\w*|pike|halberd|club)(#|$)/;

/** What of his he would have to leave, by name. */
export function armsOn(H: HeroCore): string[] {
  const d = H.data(), me = H.me();
  if (!d || !me) return [];
  const out: string[] = [];
  for (const it of d.bag) { const def = itemDef(it.def); if (def && HELD.includes(def.slot)) out.push(def.name); }
  for (const [k, n] of Object.entries(me.inventory)) if (n > 0 && ARM.test(k)) out.push(k.split('#')[0].replace(/_/g, ' '));
  return out;
}
export function takeArms(H: HeroCore): Kept {
  const d = H.data()!, me = H.me()!, kept: Kept = { equip: {}, bag: [], money: 0, goods: {} };
  for (const s of HELD) if (d.equip[s] !== undefined) { kept.equip[s] = d.equip[s]; delete d.equip[s]; }
  kept.bag = d.bag.filter((it) => { const def = itemDef(it.def); return !!def && HELD.includes(def.slot); });
  const gone = new Set(kept.bag.map((it) => it.uid));
  d.bag = d.bag.filter((it) => !gone.has(it.uid));
  for (const [k, n] of Object.entries(me.inventory)) if (n > 0 && ARM.test(k)) { kept.goods[k] = n; delete me.inventory[k]; }
  H.sim.state.touch(me);
  return kept;
}
export function giveArms(H: HeroCore, k: Kept): void {
  const d = H.data()!, me = H.me()!;
  d.bag = [...k.bag, ...d.bag];
  d.equip = { ...d.equip, ...k.equip };
  for (const [g, n] of Object.entries(k.goods)) me.inventory[g] = (me.inventory[g] ?? 0) + n;
  H.sim.state.touch(me);
}
