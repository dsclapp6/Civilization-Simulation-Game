// What the hero's horse carries (docs/ROADS.md §The horse's load): his tent, the heavy goods out of his pack, the spare harness. It is
// tied on beside her with one action and taken down with another; it is seen on her back (render: MountLook.load, AnimalDrawItem.tack),
// and it costs her pace, as the harness on her rider's own back does. A tent can be pitched wherever she stands by, or from the pack.
import { clamp } from '../../core/math';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import { GOODS } from '../economy/data';
import { parseItemKey } from '../economy/types';
import type { Simulation } from '../sim';
import type { Wave3Deps } from '../wave3deps';
import { loadPace } from '../load';

/** Bits of what is seen on a horse: her saddle, a rolled tent, saddlebags, full sacks over them, spare arms. */
export const LOAD = { saddle: 1, tent: 2, bags: 4, sacks: 8, arms: 16 } as const;
/** What stays on the man when the horse is loaded: his food, his arrows, light and small things at hand. */
const ON_HIM: ReadonlySet<string> = new Set(['arrow', 'bolt', 'torch', 'lockpick', 'bandage', 'salve', 'herbs', 'candle']);
/** The most a horse takes besides her rider (kg). */
export const HORSE_CARRIES = 95;
/** How near the horse must stand for what is on her to be at hand (m). */
const AT_HAND = 45;

export interface PackSave {
  /** Goods on the horse, by item key. */ load?: Record<string, number>;
  /** (Older saves: all the spare harness is on her.) */ spare?: boolean;
  /** The spare pieces of harness that are on her, by their uid. */ arms?: number[];
  /** His chest (it stands in his tent, and at his home: the same one): goods by item key, and harness by uid. */ stash?: Record<string, number>; kept?: number[];
}
/** One line of the saddlebags' page: a kind of goods, or a piece of harness, on him or on her. */
export interface PackRow { id: string; name: string; n: number; /** kg of one. */ kg: number; gear?: boolean; rarity?: string }
export interface PackView { mine: PackRow[]; hers: PackRow[]; kgMine: number; capMine: number; kgHers: number; capHers: number; /** × his pace on foot, and hers, for it. */ paceMine: number; paceHers: number;
  /** The chest, when he stands by it, and whether the horse is by. */ chest: PackRow[] | null; chestAt: string; horse: boolean }
/** How near he must stand to put a hand in the bags (m). */
const REACH = 14;
export type PackPlace = 'man' | 'horse' | 'chest';

export class Packs {
  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly save: () => PackSave, private readonly touched: () => void,
  ) {}

  /** Where his chest is within reach ('in your tent', 'at home'), or null (set by the installer). */
  chestAt: () => string | null = () => null;
  private stash(): Record<string, number> { return (this.save().stash ??= {}); }
  private kept(): number[] { return (this.save().kept ??= []); }
  private keptKg(): number { const on = this.kept(); let w = 0; if (on.length) for (const g of this.gear()) if (on.includes(g.uid)) w += g.kg; return w; }
  /** Where a piece of harness is. */
  where(uid: number): PackPlace { return this.kept().includes(uid) && this.gear().some((g) => g.uid === uid) ? 'chest' : this.has(uid) ? 'horse' : 'man'; }

  private me() { return this.sim.state.persons.get(this.sim.state.run.playerId) ?? null; }
  goods(): Record<string, number> { return (this.save().load ??= {}); }
  private kg(bag: Record<string, number>): number { let w = 0; for (const k in bag) w += (GOODS[parseItemKey(k).good]?.weight ?? 0) * bag[k]; return w; }
  private worn() { return this.sim.services.hero?.burden?.() ?? { worn: 0, spare: 0 }; }
  private gear() { return (this.sim.services.hero?.gear?.() ?? []).filter((g) => !g.worn); }
  /** The uids of the pieces that are on her. */
  private arms(): number[] {
    const s = this.save();
    if (s.spare) { s.arms = this.gear().map((g) => g.uid); delete s.spare; }
    return (s.arms ??= []);
  }
  private armsKg(): number { const on = this.arms(); let w = 0; if (on.length) for (const g of this.gear()) if (on.includes(g.uid)) w += g.kg; return w; }
  /** Is this piece on the horse? */
  has(uid: number): boolean { return this.arms().includes(uid) && this.gear().some((g) => g.uid === uid); }
  /** What spare harness he carries himself (kg). */
  onHim(): number { return Math.max(0, this.worn().spare - this.armsKg() - this.keptKg()); }
  /** What she carries, without her rider (kg). */
  weight(): number { return this.kg(this.goods()) + this.armsKg(); }

  /** × her pace, for what is on her and the harness on her rider: a tent and mail cost her a sixth, a full load and plate a third. */
  pace(): number { return clamp(1 - this.weight() * 0.0027 - this.worn().worn * 0.0036 - this.onHim() * 0.0018, 0.6, 1); }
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
    if (this.armsKg() > 1) m |= LOAD.arms;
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
    const heavy = this.heavy(), spare = this.onHim() > 1;
    if (heavy.length || spare) {
      const kg = heavy.reduce((w, [k, n]) => w + (GOODS[parseItemKey(k).good]?.weight ?? 0) * n, 0) + (spare ? this.onHim() : 0);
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
      const on = this.arms(), away = this.kept();
      for (const p of this.gear()) if (!on.includes(p.uid) && !away.includes(p.uid)) { if (p.kg > room + 1e-6) { left = true; continue; } room -= p.kg; on.push(p.uid); }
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
    this.save().arms = [];
    this.sim.state.touch(me);
    this.touched();
    return { ok: true, message: left ? 'You can carry no more: the rest stays on her.' : undefined };
  }

  // ---- the saddlebags, opened (docs/HERO.md §Saddlebags): one thing at a time, from him to her and back ----

  /** Why the bags cannot be opened, or null. */
  shut(): string | null {
    const me = this.me();
    if (!me || me.death) return 'Not now.';
    if (this.sim.services.combat?.isFighting(me.id)) return 'Not in the middle of a fight.';
    if (this.atHand(REACH) || this.chestAt()) return null;
    return this.atHand(9999) || this.sim.services.hero?.mount?.() ? 'Your horse is not beside you: whistle for her (X). Your chest is in your tent, or at home.' : 'You have no horse here. Your chest is in your tent, or at home.';
  }

  view(): PackView {
    const me = this.me(), inv = me ? this.deps.economy.inventory(me.id) : null;
    const eq = new Set(Object.values(inv?.equipment ?? {}).filter(Boolean) as string[]);
    const rows = (bag: Record<string, number>): PackRow[] => Object.entries(bag)
      .filter(([k, n]) => n >= 0.99 && !eq.has(k) && !!GOODS[parseItemKey(k).good] && GOODS[parseItemKey(k).good].category !== 'livestock')
      .map(([k, n]) => ({ id: `good:${k}`, name: GOODS[parseItemKey(k).good].name, n: Math.floor(n + 1e-6), kg: GOODS[parseItemKey(k).good].weight ?? 0 }));
    const gear = (at: PackPlace): PackRow[] => this.gear().filter((g) => this.where(g.uid) === at).map((g) => ({ id: `gear:${g.uid}`, name: g.name, n: 1, kg: g.kg, gear: true, rarity: g.rarity }));
    const heavyFirst = (a: PackRow, b: PackRow): number => Number(!!b.gear) - Number(!!a.gear) || b.kg * b.n - a.kg * a.n || a.name.localeCompare(b.name);
    const kgMine = (inv?.weight ?? 0) + this.onHim(), capMine = inv?.capacity ?? 0, at = this.chestAt();
    return {
      mine: [...gear('man'), ...rows(me?.inventory ?? {})].sort(heavyFirst), hers: [...gear('horse'), ...rows(this.goods())].sort(heavyFirst),
      kgMine, capMine, kgHers: this.weight(), capHers: HORSE_CARRIES, paceMine: loadPace(kgMine, capMine) * this.stride(), paceHers: this.pace(),
      chest: at ? [...gear('chest'), ...rows(this.stash())].sort(heavyFirst) : null, chestAt: at ?? '', horse: this.atHand(REACH),
    };
  }

  private bagOf(p: PackPlace, me: { inventory: Record<string, number> }): Record<string, number> { return p === 'man' ? me.inventory : p === 'horse' ? this.goods() : this.stash(); }
  /** `n` of a thing from one place to another (from him to her, or back, when nothing else is said). */
  move(id: string, to: PackPlace, n = 1, from: PackPlace = to === 'man' ? 'horse' : 'man'): { ok: boolean; reason?: string } {
    const why = this.shut(), me = this.me();
    if (why || !me) return { ok: false, reason: why ?? 'Not now.' };
    if ((to === 'chest' || from === 'chest') && !this.chestAt()) return { ok: false, reason: 'Your chest is in your tent, or at home.' };
    if ((to === 'horse' || from === 'horse') && !this.atHand(REACH)) return { ok: false, reason: 'Your horse is not beside you.' };
    const at = id.indexOf(':'), ref = id.slice(at + 1);
    if (id.slice(0, at) === 'gear') {
      const uid = Number(ref), g = this.gear().find((x) => x.uid === uid);
      if (!g) return { ok: false, reason: 'You are wearing it.' };
      if (this.where(uid) === to) return { ok: true };
      if (to === 'horse' && this.weight() + g.kg > HORSE_CARRIES) return { ok: false, reason: 'She can bear no more.' };
      this.save().arms = this.arms().filter((x) => x !== uid); this.save().kept = this.kept().filter((x) => x !== uid);
      if (to === 'horse') this.arms().push(uid); else if (to === 'chest') this.kept().push(uid);
    } else {
      const src = this.bagOf(from, me), into = this.bagOf(to, me);
      const kg = Math.max(0.001, GOODS[parseItemKey(ref).good]?.weight ?? 0.1), inv = this.deps.economy.inventory(me.id);
      const room = to === 'horse' ? HORSE_CARRIES - this.weight() : to === 'chest' ? Infinity : inv.capacity - inv.weight;
      const k = Math.min(n, Math.floor((src[ref] ?? 0) + 1e-6), Math.floor(room / kg + 1e-6));
      if (k < 1) return { ok: false, reason: to === 'horse' ? 'She can bear no more.' : 'You can carry no more.' };
      src[ref] -= k;
      if (src[ref] <= 1e-6) delete src[ref];
      into[ref] = (into[ref] ?? 0) + k;
    }
    this.sim.state.touch(me);
    this.touched();
    return { ok: true };
  }
  /** Everything heavy on her, or everything back. */
  shift(to: PackPlace, from: PackPlace = to === 'man' ? 'horse' : 'man'): { ok: boolean; reason?: string } {
    const why = this.shut(), me = this.me();
    if (why || !me) return { ok: false, reason: why ?? 'Not now.' };
    if (to === 'chest' || from === 'chest') {
      let left: { ok: boolean; reason?: string } = { ok: true };
      const rows = from === 'man' ? [...this.gear().filter((g) => this.where(g.uid) === 'man').map((g) => [`gear:${g.uid}`, 1] as [string, number]), ...this.heavy().map(([k, n]) => [`good:${k}`, n] as [string, number])]
        : [...this.gear().filter((g) => this.where(g.uid) === from).map((g) => [`gear:${g.uid}`, 1] as [string, number]), ...Object.entries(this.bagOf(from, me)).map(([k, n]) => [`good:${k}`, n] as [string, number])];
      for (const [id, n] of rows) { const r = this.move(id, to, n, from); if (!r.ok) left = r; }
      return left;
    }
    const r = this.complete({ id: to === 'horse' ? 'wilds.load' : 'wilds.unload' } as ActionOption, 1);
    return { ok: !!r?.ok, reason: r?.message };
  }

  /** The colour of his trappers (the player's arms, set by the controller). */
  colour = 0x7a2a22;
  trap: { charge: number; pattern: number } | undefined;
  /** He goes armoured: the high war saddle, and the horse that much taller (as the renderer draws her under him). */
  war = false;
  /** His own horses in the zone wear their saddle and what is tied to it. */
  dress(): void {
    const me = this.me();
    if (!me || !this.sim.services.hero?.active()) return;
    const mask = this.mask(), horse = this.sim.services.hero.mount?.();
    // (one horse carries it: the one that comes to his whistle, else the first of his)
    let first = 0;
    for (const a of this.deps.zone?.animals?.() ?? []) {
      const d = (a as unknown as { draw?: { tack?: number; barding?: number; plate?: boolean; mail?: boolean; trap?: { charge: number; pattern: number }; war?: boolean; coat: number; scale: number; male?: boolean } }).draw;
      if (!d || a.kind !== 'horse' || a.owner !== me.household) continue;
      const his = !first, w = his && horse?.barded;
      d.tack = his ? mask : undefined;
      d.barding = w ? this.colour : undefined; d.trap = w ? this.trap : undefined;
      d.plate = w ? horse.armor === 'plate' : undefined; d.mail = w ? horse.armor === 'mail' : undefined;
      // on the ground she is the horse he rode: the same coat, the same height, the same saddle
      if (his) { d.war = this.war || undefined; d.scale = this.war ? 1.05 : 1; d.male = true; if (horse) d.coat = horse.coat; }
      first ||= a.id;
    }
  }
}
