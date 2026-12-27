// What the hero's horse carries (docs/ROADS.md §The horse's load): his tent, the heavy goods out of his pack, the spare harness. It is
// tied on beside her with one action and taken down with another; it is seen on her back (render: MountLook.load, AnimalDrawItem.tack),
// and it costs her pace, as the harness on her rider's own back does. A tent can be pitched wherever she stands by, or from the pack.
import { clamp } from '../../core/math';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import { GOODS } from '../economy/data';
import { parseItemKey } from '../economy/types';
import type { Simulation } from '../sim';
import type { Wave3Deps } from '../wave3deps';

/** Bits of what is seen on a horse: her saddle, a rolled tent, saddlebags, full sacks over them, spare arms. */
export const LOAD = { saddle: 1, tent: 2, bags: 4, sacks: 8, arms: 16 } as const;
/** What stays on the man when the horse is loaded: his food, his arrows, light and small things at hand. */
const ON_HIM: ReadonlySet<string> = new Set(['arrow', 'bolt', 'torch', 'lockpick', 'bandage', 'salve', 'herbs', 'candle']);
/** The most a horse takes besides her rider (kg). */
export const HORSE_CARRIES = 95;
/** How near the horse must stand for what is on her to be at hand (m). */
const AT_HAND = 45;

export interface PackSave { /** Goods on the horse, by item key. */ load?: Record<string, number>; /** The spare harness is on her too. */ spare?: boolean }

export class Packs {
  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly save: () => PackSave, private readonly touched: () => void,
  ) {}

  private me() { return this.sim.state.persons.get(this.sim.state.run.playerId) ?? null; }
  goods(): Record<string, number> { return (this.save().load ??= {}); }
  private kg(bag: Record<string, number>): number { let w = 0; for (const k in bag) w += (GOODS[parseItemKey(k).good]?.weight ?? 0) * bag[k]; return w; }
  private worn() { return this.sim.services.hero?.burden?.() ?? { worn: 0, spare: 0 }; }
  /** What she carries, without her rider (kg). */
  weight(): number { return this.kg(this.goods()) + (this.save().spare ? Math.min(45, this.worn().spare) : 0); }

  /** × her pace, for what is on her and the harness on her rider: a tent and mail cost her a sixth, a full load and plate a third. */
  pace(): number { return clamp(1 - this.weight() * 0.0027 - this.worn().worn * 0.0036, 0.64, 1); }
  /** × a man's own pace on foot in the harness he wears (he hardly feels a jack; plate he does). */
  stride(): number { return clamp(1 - Math.max(0, this.worn().worn - 6) * 0.0052, 0.86, 1); }

  /** What is seen on her back. */
  mask(): number {
    const g = this.goods();
    let m = LOAD.saddle;
    const tent = (g.tent ?? 0) >= 1, rest = this.kg(g) - (GOODS.tent?.weight ?? 0) * (g.tent ?? 0);
    if (tent) m |= LOAD.tent;
    if (rest > 0.5) m |= LOAD.bags;
    if (rest > 22) m |= LOAD.sacks;
    if (this.save().spare && this.worn().spare > 1) m |= LOAD.arms;
    return m;
  }

  /** His own horse stands within reach (or he sits on her). */
  atHand(range = AT_HAND): boolean {
    if (this.deps.player?.mounted?.()) return true;
    const b = this.deps.player?.body(), me = this.me();
    if (!b || !me) return false;
    return (this.deps.zone?.animals?.() ?? []).some((a) => a.kind === 'horse' && a.owner === me.household && Math.hypot(a.x - b.x, a.z - b.z) < range);
  }

  /** A tent he can put up here: in his pack, or on the horse beside him. */
  tent(): 'pack' | 'horse' | 'far' | null {
    if ((this.me()?.inventory.tent ?? 0) >= 1) return 'pack';
    return (this.goods().tent ?? 0) >= 1 ? (this.atHand() ? 'horse' : 'far') : null;
  }
  takeTent(): boolean {
    const at = this.tent(), me = this.me();
    const bag = at === 'pack' ? me?.inventory : at === 'horse' ? this.goods() : null;
    if (!bag) return false;
    bag.tent -= 1;
    if (bag.tent < 0.5) delete bag.tent;
    if (at === 'pack') this.sim.state.touch(me!); else this.touched();
    return true;
  }
  /** Rolled up again: on the horse if she is by, else on his own back. */
  stowTent(): 'horse' | 'pack' {
    const me = this.me();
    if (this.atHand() || !me) { const g = this.goods(); g.tent = (g.tent ?? 0) + 1; this.touched(); return 'horse'; }
    me.inventory.tent = (me.inventory.tent ?? 0) + 1;
    this.sim.state.touch(me);
    return 'pack';
  }

  /** What would go on her now. */
  private heavy(): Array<[string, number]> {
    const me = this.me();
    if (!me) return [];
    const eq = new Set(Object.values(this.deps.economy.inventory(me.id).equipment).filter(Boolean) as string[]);
    return Object.entries(me.inventory).filter(([k, n]) => {
      const g = GOODS[parseItemKey(k).good];
      return n >= 0.99 && !!g && !g.food && g.category !== 'livestock' && !ON_HIM.has(parseItemKey(k).good) && !eq.has(k);
    });
  }

  list(target: TargetRef, out: ActionOption[]): void {
    if (target.kind !== 'animal' || this.deps.player?.mounted?.()) return;
    const me = this.me(), a = (this.deps.zone?.animals?.() ?? []).find((q) => q.id === target.id);
    if (!me || !a || a.kind !== 'horse' || a.owner !== me.household) return;
    const opt = (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label' | 'seconds'>): void => { out.push({ provider: 'wilds', category: 'use', target, enabled: true, range: 3.2, priority: 5, ...o }); };
    const heavy = this.heavy(), spare = !this.save().spare && this.worn().spare > 1;
    if (heavy.length || spare) {
      const kg = heavy.reduce((w, [k, n]) => w + (GOODS[parseItemKey(k).good]?.weight ?? 0) * n, 0) + (spare ? this.worn().spare : 0);
      opt({ id: 'wilds.load', label: 'Load your horse', seconds: 1.4, anim: 'work_lift', preview: `${Math.round(kg)} kg off your back: she goes the slower for it` });
    }
    if (this.weight() > 0.1) opt({ id: 'wilds.unload', label: 'Take the load off her', seconds: 1.4, anim: 'work_lift', priority: 4, preview: `${Math.round(this.weight())} kg on her now` });
  }

  complete(o: ActionOption, fraction: number): ActionOutcome | null {
    if (o.id !== 'wilds.load' && o.id !== 'wilds.unload') return null;
    const me = this.me();
    if (!me || fraction < 1) return { ok: false };
    const g = this.goods();
    if (o.id === 'wilds.load') {
      let room = HORSE_CARRIES - this.weight(), left = false;
      for (const [k, have] of this.heavy()) {
        const w = Math.max(0.01, GOODS[parseItemKey(k).good]?.weight ?? 0.1);
        const n = Math.min(Math.floor(have), Math.floor(room / w + 1e-6));
        if (n < Math.floor(have)) left = true;
        if (n < 1) continue;
        room -= n * w;
        g[k] = (g[k] ?? 0) + n;
        me.inventory[k] -= n;
        if (me.inventory[k] <= 1e-6) delete me.inventory[k];
      }
      this.save().spare = true;
      this.sim.state.touch(me);
      this.touched();
      return { ok: true, message: left ? 'She can bear no more.' : 'You tie it all down behind the saddle.' };
    }
    const cap = this.deps.economy.inventory(me.id);
    let room = cap.capacity - cap.weight, left = false;
    for (const k of Object.keys(g)) {
      const w = Math.max(0.01, GOODS[parseItemKey(k).good]?.weight ?? 0.1), n = Math.min(g[k], Math.floor(room / w + 1e-6));
      if (n < g[k]) left = true;
      if (n < 1) continue;
      room -= n * w;
      me.inventory[k] = (me.inventory[k] ?? 0) + n;
      g[k] -= n;
      if (g[k] <= 1e-6) delete g[k];
    }
    this.save().spare = false;
    this.sim.state.touch(me);
    this.touched();
    return { ok: true, message: left ? 'You can carry no more: the rest stays on her.' : undefined };
  }

  /** The colour of his trappers (the player's arms, set by the controller). */
  colour = 0x7a2a22;
  /** His own horses in the zone wear their saddle and what is tied to it. */
  dress(): void {
    const me = this.me();
    if (!me || !this.sim.services.hero?.active()) return;
    const mask = this.mask(), horse = this.sim.services.hero.mount?.();
    // (one horse carries it: the one that comes to his whistle, else the first of his)
    let first = 0;
    for (const a of this.deps.zone?.animals?.() ?? []) {
      const d = (a as unknown as { draw?: { tack?: number; barding?: number; plate?: boolean; mail?: boolean } }).draw;
      if (d && a.kind === 'horse' && a.owner === me.household) { { d.tack = first ? undefined : mask; const w = !first && horse?.barded; d.barding = w ? this.colour : undefined; d.plate = w ? horse.armor === 'plate' : undefined; d.mail = w ? horse.armor === 'mail' : undefined; first ||= a.id; } }
    }
  }
}
