// The chests that stand in people's rooms (owner's pass, Dec 2026; docs/ROADS.md §Chests). The plans of the houses already have them
// (assets/interiors/furnish.ts): at the foot of a cottager's bed, in a merchant's chamber over the street, in the guild's council room,
// and in the rooms where a lord lives. Each can be opened. What is in it goes by whose room it is, and how great the place is; it is
// kept locked where it is worth locking; it fills again in time; and it belongs to somebody: be seen at it, and you are a thief.
import { hash01 } from '../../core/math';
import type { Loaded } from '../../agents/nav/interiors';
import type { ActionGain, ActionOption, ActionOutcome, TargetRef } from '../actions';
import { GOODS } from '../economy/data';
import { itemKey } from '../economy/types';
import { formatMoney } from '../money';
import type { Simulation } from '../sim';
import type { BuildingState, Person } from '../state';
import type { WildThing } from '../wave3';
import type { Wave3Deps } from '../wave3deps';

export const CHEST_ID = 26_000_000_000;
/** Furniture of one building has fewer pieces than this. */
const PER_HOUSE = 512;
/** Days until there is something in it again. */
export const REFILL_DAYS = 14;
/** How near a man must be to see what is done at a chest, and how far an armed one comes at the cry. */
const SEEN = 11, CRY = 24;

export type ChestKind = 'poor' | 'plain' | 'good' | 'rich' | 'arms';
export interface Chest { id: number; b: BuildingState; x: number; y: number; z: number; kind: ChestKind; room: string; /** Pence, before the place's own measure. */ coin: readonly [number, number] }

const GREAT: ReadonlySet<string> = new Set(['palace', 'keep_stone', 'great_hall', 'manor_house', 'motte']);
const TRADING: ReadonlySet<string> = new Set(['guildhall', 'market_hall', 'warehouse', 'townhouse']);
const ARMED: ReadonlySet<string> = new Set(['knight', 'man_at_arms', 'soldier', 'archer', 'sergeant', 'watchman', 'constable', 'squire']);
const COIN: Record<ChestKind, readonly [number, number]> = { poor: [0, 4], plain: [3, 12], good: [16, 44], rich: [70, 170], arms: [6, 20] };

/** What sort of chest it is, by the house and the room it stands in. */
export function chestKind(kind: string, room: string): ChestKind {
  if (/armou?ry/.test(room)) return 'arms';
  if (GREAT.has(kind)) {
    if (/royal|lord's|solar/.test(room)) return 'rich';
    if (/council|muniment|great hall|the hall|the chamber/.test(room)) return 'good';
    return 'plain';
  }
  if (TRADING.has(kind)) return /council|guild|chamber|solar/.test(room) ? 'good' : 'plain';
  if (kind === 'tower' || kind === 'gatehouse' || kind === 'barracks') return 'plain';
  if (/chapter|vestry|treasur/.test(room)) return 'good';
  return 'poor';
}

/** A place's own measure: there is more in a city's chests than in a village's. */
export function measure(settlement: string | undefined): number { return settlement === 'city' ? 1.25 : settlement === 'town' || settlement === 'castle' ? 1 : 0.7; }

export interface ChestSave { chests?: Record<string, number> }

export class Chests {
  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly data: () => ChestSave, private readonly touched: () => void,
    private readonly notify: (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string) => void,
  ) {}

  private houses(): readonly Loaded[] { return (this.deps.zone?.nav as { interiors?: { all: readonly Loaded[] } } | undefined)?.interiors?.all ?? []; }

  private of(l: Loaded, i: number): Chest | null {
    const f = l.plan.furniture[i];
    if (!f || f.kind !== 'chest') return null;
    // where one kneels at it: before its front
    const fx = f.x + Math.sin(f.yaw) * (f.d / 2 + 0.1), fz = f.z + Math.cos(f.yaw) * (f.d / 2 + 0.1);
    const room = l.plan.rooms.find((r) => Math.abs(r.y - f.y) < 0.3 && f.x >= r.x0 - 0.1 && f.x <= r.x1 + 0.1 && f.z >= r.z0 - 0.1 && f.z <= r.z1 + 0.1)?.name ?? '';
    const kind = chestKind(l.b.kind, room);
    return { id: CHEST_ID + l.id * PER_HOUSE + i, b: l.b, x: l.x + fx * l.c + fz * l.s, y: l.y + f.y, z: l.z - fx * l.s + fz * l.c, kind, room, coin: COIN[kind] };
  }

  private each(x: number, y: number, z: number, range: number, fn: (c: Chest) => void): void {
    for (const l of this.houses()) {
      if (Math.hypot(l.x - x, l.z - z) > 45) continue;
      for (let i = 0; i < l.plan.furniture.length && i < PER_HOUSE; i++) {
        if (l.plan.furniture[i].kind !== 'chest') continue;
        const c = this.of(l, i)!;
        if (Math.abs(c.y - y) < 1.1 && Math.hypot(c.x - x, c.z - z) <= range) fn(c);
      }
    }
  }

  /** His own: he lives there, or the place is his. */
  private mine(b: BuildingState): boolean {
    const me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!me) return true;
    if (b.household && b.household === me.household) return true;
    return this.sim.services.territory?.ownerOf?.(b.settlement)?.lord === me.id;
  }

  full(c: Pick<Chest, 'id'>): boolean {
    const at = this.data().chests?.[c.id - CHEST_ID];
    return at === undefined || this.sim.absDay - at >= REFILL_DAYS;
  }

  near(x: number, z: number, range: number, out: WildThing[]): void {
    const at = this.deps.player?.body();
    if (!at || this.sim.services.below?.inside()) return;
    this.each(x, at.y, z, Math.min(range, 1.9), (c) => { if (!this.mine(c.b)) out.push({ id: c.id, x: c.x, z: c.z, label: this.full(c) ? 'Chest' : 'Empty chest', kind: 'chest', first: this.full(c) }); });
  }

  at(id: number): Chest | null {
    if (id < CHEST_ID) return null;
    const n = id - CHEST_ID, l = this.houses().find((h) => h.id === Math.floor(n / PER_HOUSE));
    return l ? this.of(l, n % PER_HOUSE) : null;
  }

  /** Those of the place who would see it done. */
  private watching(c: Chest, range: number): Person[] {
    const zone = this.deps.zone, st = this.sim.state, out: Person[] = [];
    if (!zone) return out;
    const men = this.sim.services.hero?.save()?.retinue ?? [];
    for (const a of zone.agents()) {
      if (a.personId === st.run.playerId || a.activity === 'sleep' || !a.visible || Math.abs(a.y - c.y) > 2 || Math.hypot(a.x - c.x, a.z - c.z) > range) continue;
      const p = st.persons.get(a.personId);
      if (p && !p.death && !p.flags.captive && !p.flags.road && p.settlement === c.b.settlement && !men.includes(p.id)) out.push(p);
    }
    return out;
  }

  list(target: TargetRef, list: ActionOption[]): void {
    const c = target.kind === 'item' ? this.at(target.id) : null;
    if (!c) return;
    const full = this.full(c), locked = c.kind === 'rich' || c.kind === 'good' || c.kind === 'arms';
    const deft = this.sim.services.hero?.save()?.cls === 'thief';
    const eyes = this.watching(c, SEEN).length;
    list.push({
      provider: 'wilds', category: 'use', target, enabled: full, reason: full ? undefined : 'There is nothing in it.', range: 2.6, priority: 90,
      id: 'wilds.chest', label: locked ? 'Force the chest' : 'Open the chest', seconds: (locked ? 4 : 1.2) * (deft ? 0.5 : 1), anim: 'kneel', mainHand: 'none',
      preview: eyes ? `Not yours, and ${eyes === 1 ? 'somebody is' : `${eyes} people are`} looking` : 'Not yours, but nobody is looking',
    });
  }

  open(id: number): ActionOutcome {
    const st = this.sim.state, me = st.persons.get(st.run.playerId), c = this.at(id);
    if (!me || !c || !this.full(c)) return { ok: false, message: 'There is nothing in it.' };
    const n = c.id - CHEST_ID, d = this.data(), rng = this.sim.rng('wilds.chest');
    (d.chests ??= {})[n] = this.sim.absDay;
    for (const k of Object.keys(d.chests)) if (this.sim.absDay - d.chests[k] > REFILL_DAYS * 1.5) delete d.chests[k];
    const s = this.sim.world.settlements[c.b.settlement];
    const gains: ActionGain[] = [];
    const coin = Math.round((c.coin[0] + (c.coin[1] - c.coin[0]) * rng.next() ** 1.3) * measure(s?.kind));
    if (coin > 0) { me.money += coin; gains.push({ label: 'Pence', amount: coin }); }
    const give = (good: string, count: number): void => {
      if (!GOODS[good] || count <= 0) return;
      const key = itemKey(good);
      me.inventory[key] = (me.inventory[key] ?? 0) + count;
      gains.push({ label: GOODS[good].name, amount: count, ref: key });
    };
    // what a household puts by, the same thing in the same chest
    const own = hash01(n, 3);
    if (c.kind === 'poor') { if (own < 0.3) give('cloth', 1); else if (own < 0.6) give('bandage', 1); else if (own < 0.8) give('candle', 2); }
    if (c.kind === 'plain') { if (own < 0.4) give('bandage', 2); else if (own < 0.7) give('leather', 1); else give('torch', 2); }
    if (c.kind === 'good') { if (own < 0.5) give('salve', 1); else give('linen', 2); }
    if (c.kind === 'rich' && own < 0.6) give('salve', 1 + Math.floor(own * 3));
    st.touch(me);
    this.touched();
    const hero = this.sim.services.hero;
    const lv = Math.max(1, hero?.placeLevel?.(c.b.settlement) ?? hero?.landLevel?.(c.x, c.z) ?? 1);
    if (c.kind === 'arms' || (c.kind === 'rich' && rng.chance(0.45)) || (c.kind === 'good' && rng.chance(0.15))) hero?.loot?.(c.kind === 'arms' ? 'armoury' : 'chest', lv, 'From the chest');
    this.caught(c, me);
    const said = gains.map((g) => (g.label === 'Pence' ? formatMoney(g.amount ?? 0) : `${g.amount} ${g.label.toLowerCase()}`)).join(', ');
    return { ok: true, message: said ? `In the chest: ${said}.` : 'Nothing in it but moths.', gains };
  }

  /** Seen at it: the cry goes up, the place hears what he is, and those with steel come. */
  private caught(c: Chest, me: Person): void {
    const eyes = this.watching(c, SEEN);
    if (!eyes.length) return;
    const zone = this.deps.zone!, combat = this.sim.services.combat;
    zone.say(eyes[0].id, 'Thief! Thief!', 3);
    this.sim.services.standing?.change(c.b.settlement, c.kind === 'rich' ? -10 : c.kind === 'poor' ? -5 : -7, 'you were seen with your hand in a chest');
    for (const p of eyes) this.deps.social?.adjustOpinion(p.id, me.id, -20, 'a thief in the house');
    if (!combat || combat.isFighting(me.id)) return;
    const men = this.watching(c, CRY).filter((p) => ARMED.has(p.career) && !combat.isFighting(p.id)).slice(0, 4);
    if (!men.length) return;
    const at = this.deps.player?.body() ?? c;
    combat.engage([{ faction: 'player', people: [me.id] }, { faction: `house:${this.sim.services.territory?.ownerOf?.(c.b.settlement)?.house ?? 0}`, people: men.map((p) => p.id) }], { at: { x: at.x, z: at.z }, yieldAllowed: true, reason: 'assault' });
    this.notify('danger', `${men.length === 1 ? 'A man-at-arms has' : `${men.length} armed men have`} heard the cry.`);
  }
}
