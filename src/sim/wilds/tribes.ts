// The wild tribes (docs/HERO.md §The wild tribes): peoples of the deep woods and the high ground who bow to no lord. They go masked, they
// fight with knives, and they ask nobody's business. Their hearths lie far from any road, one people to a stretch of country and each as strong
// as its country is hard; and a few of them come down now and then on whoever goes through their woods. A hearth that is broken stays
// cold for a season, and what they had taken from others is to be had there.
import { hash01 } from '../../core/math';
import { formatMoney } from '../money';
import type { WorldPropView } from '../../core/view';
import { CHUNK_SIZE as CHUNK, WORLD_SIZE } from '../../world/types';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import type { Simulation } from '../sim';
import type { Person, PersonId } from '../state';
import type { WildThing } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import type { Raid, Raiders } from './raiders';

export type MaskKind = 'skull' | 'crow' | 'horn' | 'bark';
export interface Tribe { id: number; name: string; mask: MaskKind; tunic: number; /** levels above the land they live in */ hard: number; arms: readonly string[] }
export const TRIBES: readonly Tribe[] = [
  { id: 0, name: 'the Bone Faces', mask: 'skull', tunic: 0x6e6252, hard: 1, arms: ['dagger', 'dagger', 'dagger', 'war_axe'] },
  { id: 1, name: 'the Crow People', mask: 'crow', tunic: 0x26262c, hard: -1, arms: ['dagger'] },
  { id: 2, name: 'the Horned Men', mask: 'horn', tunic: 0x5c2f22, hard: 4, arms: ['dagger', 'war_axe', 'dagger'] },
  { id: 3, name: 'the Bark Folk', mask: 'bark', tunic: 0x4c5a36, hard: 0, arms: ['dagger', 'dagger', 'spear'] },
];
export interface TribeSave { /** Hearths broken: the day, by hearth. */ cold: Record<number, number>; /** Whose hoard he has had. */ had: Record<number, number>; met: number }
export interface Hearth { id: number; tribe: Tribe; x: number; z: number; level: number }

export const HEARTH_ID = 75_000_000;
/** How near the hearth its people are there (m), how near he is seen by day, and how long a broken hearth is cold (days). */
const NEAR = 170, SEEN = 34, SEEN_NIGHT = 20, COLD = 20;
/** Paces from a hearth within which a band of theirs may come on him, and the seconds between one and the next. */
const RANGE = 1100, GAP = 300;
/** How far they keep from anywhere people live, and from each other (m). */
const FROM_FOLK = 300, APART = 950;
type Note = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string) => void;

export class Tribes {
  readonly hearths: Hearth[] = [];
  private slow = 0; private walked = 0; private last: { x: number; z: number } | null = null; private wait = GAP * 0.6;
  private here: { h: Hearth; raid: Raid; roused: boolean } | null = null;
  private seen = -1; private drawn: WorldPropView[] = []; private key = '';
  version = 1;
  quiet: () => boolean = () => false;
  /** He is theirs (hero/caged.ts): they sit about their fire and wait to be told. */
  held: () => boolean = () => false;
  private last2: { h: Hearth; day: number } | null = null;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly save: () => TribeSave, private readonly touched: () => void,
    private readonly notify: Note, private readonly raiders: Raiders) { this.settle(); }

  /** Where their hearths are: the same every time for the same country. */
  private settle(): void {
    const w = this.sim.world;
    for (let i = 0; i < 2600 && this.hearths.length < 24; i++) {
      const x = (0.04 + 0.92 * hash01(i, 901)) * WORLD_SIZE, z = (0.04 + 0.92 * hash01(i, 902)) * WORLD_SIZE;
      if (w.forestAt(x, z) < 0.3 && w.heightAt(x, z) < 150) continue;
      if ([0, 1, 2, 3, 4, 5].some((k) => w.waterSurfaceAt(x + Math.sin(k * 1.05) * 13, z + Math.cos(k * 1.05) * 13) !== null) || w.waterSurfaceAt(x, z) !== null || Math.hypot(w.heightAt(x + 6, z) - w.heightAt(x - 6, z), w.heightAt(x, z + 6) - w.heightAt(x, z - 6)) > 3.4) continue;
      const s = w.nearestSettlement(x, z);
      if (Math.hypot(s.x - x, s.z - z) < s.radius + FROM_FOLK || this.hearths.some((h) => Math.hypot(h.x - x, h.z - z) < APART)) continue;
      // (and no tree growing out of the fire)
      if (w.scatterInChunk && w.scatterInChunk(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).some((t) => Math.hypot(t.x - x, t.z - z) < 4.5)) continue;
      // one people to a stretch of country
      const tribe = TRIBES[Math.floor(hash01(Math.floor(x / 4000) * 7 + Math.floor(z / 4000), 903) * TRIBES.length)];
      this.hearths.push({ id: this.hearths.length, tribe, x, z, level: 0 });
    }
  }
  private levelOf(h: Hearth): number {
    if (!h.level) h.level = Math.max(1, Math.round((this.sim.services.hero?.landLevel?.(h.x, h.z) ?? 3) + h.tribe.hard));
    return h.level;
  }
  cold(h: Hearth): boolean { const d = this.save().cold[h.id]; return d !== undefined && this.sim.absDay - d < COLD; }

  private dress(t: Tribe): (p: Person, i: number) => void {
    return (p, i) => {
      p.mask = t.mask; p.maskDye = t.tunic; p.first = ['Ash', 'Thorn', 'Rook', 'Flint', 'Moss', 'Gall', 'Wren', 'Briar'][Math.floor(hash01(p.id, 3) * 8)]; p.byname = `of ${t.name}`;
      p.lvl = Math.max(1, (p.lvl ?? 1) + (i === 0 ? 2 : 0));
    };
  }
  private order(t: Tribe, n: number, level: number) { return { kind: 'tribe' as const, n, level, arms: t.arms, dress: this.dress(t) }; }

  step(dt: number): void {
    this.slow -= dt;
    this.wait -= dt;
    if (this.slow > 0) return;
    this.slow = 0.5;
    const b = this.deps.player?.body(), me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!b || !me || me.death || me.flags.captive) return;
    if (this.last) { const m = Math.hypot(b.x - this.last.x, b.z - this.last.z); if (m < 60) this.walked += m; }
    this.last = { x: b.x, z: b.z };
    const fighting = this.sim.services.combat?.isFighting(me.id) ?? false;
    let near: Hearth | null = null, bd = Infinity;
    for (const h of this.hearths) { const d = Math.hypot(h.x - b.x, h.z - b.z); if (d < bd) { bd = d; near = h; } }
    if (this.here && (this.here.raid.done || !this.raiders.raids.includes(this.here.raid))) {
      if (this.here.raid.done && this.here.raid.beaten) this.broken(this.here.h);
      this.here = null;
    }
    if (!near || !this.sim.state.run.hero || this.held() || this.quiet()) return;
    if (bd < NEAR && !this.cold(near)) {
      if (!this.here && !fighting) {
        const n = 4 + Math.floor(hash01(near.id, 5) * 4);
        const raid = this.raiders.fall({ ...this.order(near.tribe, n, this.levelOf(near)), at: { x: near.x, z: near.z }, dist: 3.6, engage: false });
        if (raid) { this.here = { h: near, raid, roused: false }; this.version++; }
      }
      const night = this.sim.absDay % 1 < 0.23 || this.sim.absDay % 1 > 0.83, see = (night ? SEEN_NIGHT : SEEN) * (1 - Math.min(0.7, me.might?.stealth ?? 0));
      if (this.seen !== near.id && bd < 95) { this.seen = near.id; this.notify('warn', `Smoke between the trees, and masks round a fire: ${near.tribe.name}, level ${this.levelOf(near)}. They do not parley.`); }
      if (this.here && !this.here.roused && bd < see + 3.6 && !(this.last2?.h === near && this.last2.day > this.sim.absDay)) this.rouse();
      return;
    }
    // a band of theirs, on the move in their own woods
    if (bd < RANGE && this.wait < 0 && this.walked > 260 && !fighting && !this.raiders.raids.length && !this.cold(near) && this.sim.world.forestAt(b.x, b.z) > 0.22) {
      const s = this.sim.world.nearestSettlement(b.x, b.z);
      if (Math.hypot(s.x - b.x, s.z - b.z) < s.radius + 180) return;
      this.wait = GAP * (0.8 + hash01(Math.floor(this.sim.absDay * 48), 91)); this.walked = 0;
      this.band(near);
    }
  }
  /** Two to four of them come at him out of the trees. */
  band(h: Hearth = this.hearths[0], n = 2 + Math.floor(hash01(Math.floor(this.sim.absDay * 48), 92) * 3)): Raid | null {
    const r = this.raiders.fall({ ...this.order(h.tribe, n, Math.max(1, this.levelOf(h) - 1)), dist: 17 });
    if (r) { this.notify('danger', `A cry in the trees. Masked men with knives: ${h.tribe.name}!`); this.save().met++; this.touched(); }
    return r;
  }
  // ---- a man in their cage (hero/caged.ts) ----
  private view(h: Hearth) { return { id: h.id, x: h.x, z: h.z, tribe: h.tribe.name, level: this.levelOf(h), turn: hash01(h.id, 8) * 6.28 }; }
  /** Whose captive he would be, beaten where he stands: the hearth of the people he was fighting. */
  holds(): { id: number; x: number; z: number; tribe: string; level: number; turn: number } | null {
    const b = this.deps.player?.body(), r = [...this.raiders.raids].reverse().find((q) => q.kind === 'tribe' && !q.beaten && q.fight);
    if (!b || !r) return null;
    if (this.here?.raid === r) return this.view(this.here.h);
    let best: Hearth | null = null, bd = RANGE * 1.6;
    for (const h of this.hearths) { const d = Math.hypot(h.x - b.x, h.z - b.z); if (d < bd && !this.cold(h)) { bd = d; best = h; } }
    return best && this.view(best);
  }
  /** They are all at home round that fire, and not at anybody's throat. */
  gather(id: number): void {
    const h = this.hearths[id];
    if (!h) return;
    this.raiders.clear();
    this.here = null;
    const raid = this.raiders.fall({ ...this.order(h.tribe, 5, Math.max(1, this.levelOf(h))), at: { x: h.x, z: h.z }, dist: 3, engage: false });
    if (raid) { this.here = { h, raid, roused: false }; this.seen = h.id; }
    this.version++;
  }
  men(): readonly PersonId[] { return this.here ? this.raiders.able(this.here.raid) : []; }
  broken2(id: number): boolean { const h = this.hearths[id]; return !!h && this.cold(h); }
  /** They let him go: nobody lifts a hand to him here for a day. */
  truce(id: number): void { const h = this.hearths[id]; if (h) { this.last2 = { h, day: this.sim.absDay + 0.5 }; this.wait = GAP * 2; } }
  start(): void { if (this.here && !this.here.roused) { this.here.roused = true; this.raiders.attack(this.here.raid); } }
  private rouse(): void { const q = this.here!; q.roused = true; this.raiders.attack(q.raid); this.notify('danger', `${q.h.tribe.name[0].toUpperCase()}${q.h.tribe.name.slice(1)} have seen you!`); }
  private broken(h: Hearth): void {
    this.save().cold[h.id] = this.sim.absDay;
    this.touched(); this.version++;
    this.notify('gain', `The hearth of ${h.tribe.name} is yours. What they took from others lies by the fire.`);
    const s = this.sim.world.nearestSettlement(h.x, h.z);
    this.sim.services.standing?.change(s.id, 6, `you broke a hearth of ${h.tribe.name}`, 0.5);
  }

  // ---- what they leave ----
  private hoard(h: Hearth): boolean { return this.cold(h) && this.save().had[h.id] !== this.save().cold[h.id]; }
  near(x: number, z: number, range: number, out: WildThing[]): void {
    for (const h of this.hearths) if (this.hoard(h) && Math.hypot(h.x + 2.4 - x, h.z - z) < range + 0.6) out.push({ id: HEARTH_ID + h.id, x: h.x + 2.4, z: h.z, label: `Hoard of ${h.tribe.name}`, kind: 'chest', first: true });
  }
  list(target: TargetRef, out: ActionOption[]): boolean {
    if (target.kind !== 'item' || target.id < HEARTH_ID || target.id >= HEARTH_ID + 1000) return false;
    const h = this.hearths[target.id - HEARTH_ID];
    if (h && this.hoard(h)) out.push({ id: 'wilds.hoard', provider: 'wilds', label: 'Take the hoard', category: 'use', target, enabled: true, seconds: 2, anim: 'kneel', mainHand: 'none', range: 3, priority: 94, preview: 'What they took from others' });
    return true;
  }
  complete(o: ActionOption, fraction: number): ActionOutcome | null {
    if (o.id !== 'wilds.hoard' || o.target.kind !== 'item') return null;
    const h = this.hearths[o.target.id - HEARTH_ID], me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!h || !me || fraction < 1 || !this.hoard(h)) return { ok: false };
    this.save().had[h.id] = this.save().cold[h.id];
    this.touched(); this.version++;
    const pence = 10 + this.levelOf(h) * 5;
    me.money += pence;
    this.sim.state.touch(me);
    this.sim.services.hero?.loot?.('quest', this.levelOf(h), `From the hoard of ${h.tribe.name}`);
    return { ok: true, message: `Under a hide: ${formatMoney(pence)}, and somebody's good gear.` };
  }

  props(): readonly WorldPropView[] {
    const b = this.deps.player?.body();
    const near = b ? this.hearths.filter((h) => Math.hypot(h.x - b.x, h.z - b.z) < 260) : [];
    const key = near.map((h) => `${h.id}${this.cold(h) ? 'c' : ''}${this.hoard(h) ? 'h' : ''}`).join();
    if (key === this.key) return this.drawn;
    this.key = key; this.version++;
    this.drawn = [];
    for (const h of near) {
      const put = (n: number, kind: string, a: number, r: number, scale = 1, count?: number): void => { this.drawn.push({ id: HEARTH_ID + 1000 + h.id * 16 + n, kind, x: h.x + Math.sin(a) * r, z: h.z + Math.cos(a) * r, rot: a + Math.PI, scale, count }); };
      const a = hash01(h.id, 8) * 6.28;
      put(0, this.cold(h) ? 'logs' : 'campfire', 0, 0, this.cold(h) ? 0.6 : 1.25);
      for (let i = 0; i < 5; i++) put(1 + i, 'mask_pole', a + i * 1.26, 8.2, 0.95 + hash01(h.id, i) * 0.3);
      put(6, 'logs', a + 0.5, 3.4); put(7, 'logs', a + 2.7, 3.4); put(8, 'hide_frame', a + 3.6, 6.2);
      if (this.hoard(h)) this.drawn.push({ id: HEARTH_ID + 1000 + h.id * 16 + 9, kind: 'sack_pile', x: h.x + 2.4, z: h.z, rot: a, scale: 0.8, count: 3 });
    }
    return this.drawn;
  }
  clear(): void { this.here = null; }
}
