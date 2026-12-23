// What a blade stands (docs/HERO.md §Wear). A weapon is used up by hitting things with it: a little for flesh, more for mail, most
// against a shield or another blade. Carrying it, holding it up, drawing and swinging it at nothing cost it nothing. When it is
// through it breaks, and is no use until a smith has made it whole. Relics do not break; nor does the wood of the yard.
// (The shield's boards are kept by sim/shield.ts.)
import type { ActionOption, ActionProvider } from '../actions';
import { formatMoney } from '../money';
import { itemDef, itemName, itemValue } from './catalog';
import type { Hero } from './index';
import type { ItemInst, Rarity } from './types';

/** Blows into a man's body a common blade is good for. */
export const LIFE = 260;
const STANDS: Record<Rarity, number> = { common: 1, uncommon: 1.4, rare: 2, legendary: 0, mythic: 0 };
/** What a blow costs, by what it met: flesh, mail or plate, a shield or a parrying blade. */
export const TOLL = { flesh: 1, mail: 1.7, guard: 2.6 } as const;
export type Met = keyof typeof TOLL;

/** 1 = as it came from the forge, 0 = broken. */
export function wearOf(it: ItemInst): number { return it.wear ?? 1; }
export function breaks(it: ItemInst): boolean {
  const d = itemDef(it.def);
  return !!d && d.slot === 'main' && STANDS[d.rarity] > 0 && !it.def.startsWith('start.wooden');
}
export function wearWord(it: ItemInst): string {
  const v = wearOf(it);
  return v <= 0 ? 'broken' : v < 0.2 ? 'about to break' : v < 0.45 ? 'badly notched' : v < 0.75 ? 'notched' : v < 0.95 ? 'worn' : 'sound';
}
/** × of its numbers: a notched blade cuts worse, though never by much. */
export function edgeLeft(it: ItemInst): number { const v = wearOf(it); return v >= 0.45 ? 1 : 0.8 + 0.2 * (v / 0.45); }

/** One blow of it landed. True when that was its last. */
export function wearBy(it: ItemInst, met: Met): boolean {
  if (!breaks(it) || wearOf(it) <= 0) return false;
  const life = LIFE * STANDS[itemDef(it.def)!.rarity] * (it.by?.q ?? 1);
  it.wear = Math.max(0, Math.round((wearOf(it) - TOLL[met] / life) * 1e4) / 1e4);
  return it.wear <= 0;
}

export function mendPrice(it: ItemInst): number { return Math.max(1, Math.round((1 - wearOf(it)) * (3 + itemValue(it) * 0.35))); }

const MENDERS = new Set(['smithy', 'bloomery', 'barracks', 'training_yard']);

/** "Have your weapons mended" at a forge or an armoury: everything in the pack that wants it, the dearest last if the purse is thin. */
export function wearProvider(H: Hero): ActionProvider {
  const worn = (): ItemInst[] => (H.data()?.bag ?? []).filter((i) => breaks(i) && wearOf(i) < 0.9).sort((a, b) => mendPrice(a) - mendPrice(b));
  return {
    id: 'hero.wear',
    list(_ctx, actor, target, out: ActionOption[]) {
      if (target.kind !== 'building' || actor !== H.data()?.person) return;
      const b = H.state.buildings.get(target.id);
      if (!b || !MENDERS.has(b.kind) || b.construction < 1) return;
      const list = worn();
      if (!list.length) return;
      const price = list.reduce((n, i) => n + mendPrice(i), 0), me = H.me();
      const least = mendPrice(list[0]);
      const low = Math.min(...list.map(wearOf));
      out.push({
        id: 'hero.mend', provider: 'hero.wear', label: `Have your weapons mended (${formatMoney(price)})`, category: 'trade', target, seconds: 4, range: 6, anim: 'work_hammer',
        enabled: (me?.money ?? 0) >= least, reason: 'You cannot pay for it', priority: low < 0.2 ? 46 : 8,
        preview: list.map((i) => `${itemName(i)}: ${wearWord(i)}`).join(' · '),
      });
    },
    complete(_ctx, _actor, _o, fraction) {
      const me = H.me();
      if (!me || fraction < 1) return { ok: false };
      let paid = 0, n = 0;
      for (const i of worn()) {
        const p = mendPrice(i);
        if (me.money < p) break;
        me.money -= p; paid += p; n++;
        delete i.wear;
      }
      if (!n) return { ok: false, message: 'You cannot pay for it.' };
      H.state.touch(me);
      H.touch();
      H.recompute();
      return { ok: true, message: `${n === 1 ? 'Your blade is' : `${n} of your weapons are`} straight and sharp again, for ${formatMoney(paid)}.` };
    },
  };
}
