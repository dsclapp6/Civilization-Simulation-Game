// Tired men and where they sleep (docs/HERO.md §Nights). A day awake wears him down: rest falls hour by hour, and with it how much breath
// he has (player/controller.ts). He may lie down anywhere — but a bed under a roof mends him wholly and safely, a bed of brush in a hidden
// place does nearly as well, and the bare ground by the road does neither. How likely it is that somebody finds him is read off the ground
// he chose: the road near by, the trees, a rock at his back, water round him, his fire, his men on watch.
import type { ActionOption, ActionOutcome } from '../actions';
import type { TargetRef } from '../actions';
import { clamp } from '../../core/math';
import { Biome, Ground } from '../../world/types';
import type { WorldPropView } from '../../core/view';
import { formatMoney } from '../money';
import type { Simulation } from '../sim';
import type { WildThing } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import { nearestRoad } from './roads';
import { footing } from './question';
import type { Camps } from './camps';
import type { Raiders } from './raiders';

export const BED_ID = 74_000_000;
export interface BrushBed { id: number; x: number; z: number; yaw: number; until: number }
export interface NightSave { beds?: BrushBed[]; nextBed?: number }
export type BerthKind = 'bed' | 'inn' | 'indoors' | 'tent' | 'brush' | 'fire' | 'ground';
export interface Berth {
  kind: BerthKind;
  /** What it is called: "a bed of brush". */
  label: string;
  /** How rested he can wake, 0..1. */
  rest: number;
  /** The chance that somebody finds him before morning, 0..1, in words, and what makes it so. */
  risk: number; word: string; why: string[];
}

/** What a bed at an inn costs for the night (pence). */
export const INN_PRICE = 3;
const REST: Record<BerthKind, number> = { bed: 1, inn: 1, tent: 0.95, indoors: 0.85, brush: 0.88, fire: 0.75, ground: 0.6 };
const NAME: Record<BerthKind, string> = { bed: 'your own bed', inn: 'a bed at the inn', tent: 'your tent', indoors: 'a corner of the floor', brush: 'a bed of brush', fire: 'your cloak, by the fire', ground: 'the bare ground' };

export function riskWord(r: number): string { return r < 0.06 ? 'safe' : r < 0.2 ? 'fairly safe' : r < 0.42 ? 'chancy' : 'dangerous'; }

export class Nights {
  /** While this says so nobody comes in the night (a scene of the tale, a campaign). */
  quiet: () => boolean = () => false;
  private night: { berth: Berth; from: number; until: number; rest0: number; wake: number } | null = null;
  /** The bed he has paid for: until when, and in which house. */
  private paid: { building: number; until: number } | null = null;
  version = 0;

  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly save: () => NightSave, private readonly touched: () => void,
    private readonly notify: (kind: 'info' | 'warn' | 'danger' | 'gain' | 'loss', text: string) => void, private readonly camps: Camps, private readonly raiders: Raiders,
  ) {}

  /** Does he stand in a tent? (tents.ts) */
  tentHere: (x: number, z: number) => boolean = () => false;
  beds(): BrushBed[] { return (this.save().beds ??= []); }

  /** Where he would sleep if he lay down now. */
  berth(): Berth | null {
    const b = this.deps.player?.body(), me = this.sim.state.persons.get(this.sim.state.run.playerId), w = this.sim.world;
    if (!b || !me) return null;
    const why: string[] = [];
    const at = this.deps.zone?.nav.interiorAt?.(b.x, b.z, b.y) ?? -1;
    const make = (kind: BerthKind, risk: number): Berth => { const r = clamp(risk, 0, 0.92); return { kind, label: NAME[kind], rest: REST[kind], risk: r, word: riskWord(r), why }; };
    const s = w.settlementAt(b.x, b.z), foot = s ? footing(this.sim, s.id) : 'neutral';
    // (among his own people, and where he is liked, nobody puts a boot in the ribs of a man asleep: they step round him)
    const cold = foot === 'enemy' || foot === 'wanted', home = foot === 'ours' || foot === 'friend';
    if (at >= 0) {
      if (this.paid && this.paid.building === at && this.paid.until > this.sim.absDay) { why.push('The door is barred for the night'); return make('inn', cold ? 0.1 : 0); }
      const q = this.sim.state.buildings.get(at);
      const mine = !!q && ((!!q.household && q.household === me.household) || q.id === this.sim.state.households.get(me.household)?.home || q.settlement === this.sim.services.hero?.save?.()?.home);
      if (mine) { why.push('A roof and a shut door'); return make('bed', cold ? 0.12 : 0); }
      why.push(cold ? 'They are looking for you here' : 'It is not your roof');
      return make('indoors', cold ? 0.5 : home ? 0 : 0.08);
    }
    let kind: BerthKind = 'ground';
    const fire = this.camps.own().find((f) => Math.hypot(f.x - b.x, f.z - b.z) < 9);
    if (this.tentHere(b.x, b.z)) kind = 'tent';
    else if (this.beds().some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 3.5)) kind = 'brush';
    else if (fire) kind = 'fire';
    if (s) {
      if (cold) { why.push(`They are looking for you in ${s.name}`); return make(kind, 0.75); }
      if (home) { why.push(`They know you in ${s.name}`); return make(kind, 0); }
      why.push(`The watch of ${s.name} goes by`);
      return make(kind, 0.1);
    }
    let r = 0.42 + 0.006 * (this.sim.services.hero?.landLevel?.(b.x, b.z) ?? 5);
    const road = nearestRoad(w, b.x, b.z, 140), away = road ? Math.hypot(road.x - b.x, road.z - b.z) : 999;
    if (away < 35) { r += 0.22; why.push('The road runs close by'); } else if (away > 110) { r -= 0.12; why.push('Far from any road'); }
    const wood = w.forestAt(b.x, b.z);
    if (wood > 0.3) { r -= 0.18; why.push('Hidden among the trees'); }
    let high = 0, wet = 0;
    const y = w.heightAt(b.x, b.z);
    for (let i = 0; i < 8; i++) {
      const sx = Math.sin(i * 0.785), cz = Math.cos(i * 0.785);
      if (w.heightAt(b.x + sx * 9, b.z + cz * 9) > y + 2.6) high++;
      if (w.waterSurfaceAt(b.x + sx * 13, b.z + cz * 13) !== null) wet++;
    }
    if (high >= 2) { r -= 0.13; why.push(high >= 4 ? 'In a hollow, out of sight' : 'The slope at your back'); }
    if (wet >= 3) { r -= 0.12; why.push('Water guards one side'); }
    if (wood <= 0.3 && high < 2 && away <= 110 && away >= 35) why.push('Open ground: you can be seen from afar');
    if (fire && wood <= 0.3 && high < 4) { r += 0.09; why.push('Your fire can be seen'); }
    const men = this.sim.services.hero?.save()?.retinue?.length ?? 0;
    if (men > 0) { r -= Math.min(0.3, 0.09 * men); why.push(men === 1 ? 'Your man keeps watch' : 'Your men keep watch'); }
    if (this.camps.camps.some((c) => c.kind === 'robbers' && c.state !== 'beaten' && Math.hypot(c.x - b.x, c.z - b.z) < 320)) { r += 0.25; why.push('There are robbers about'); }
    return make(kind, Math.max(0.03, r));
  }

  // ---- the night itself ----

  /** The clock has begun to run on (he sleeps), stopped, or come to its end. */
  onSkip(e: { phase: string; kind: string }): void {
    if (e.kind !== 'sleep') return;
    const me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!me) return;
    const now = this.sim.absDay;
    if (e.phase === 'start') {
      const berth = this.berth(), until = this.sim.clock.skip?.targetDay ?? now + 0.35;
      if (!berth) return;
      const rng = this.sim.rng('nights'), long = clamp((until - now) / 0.4, 0.25, 1.2);
      const found = !this.quiet() && !me.flags.captive && !this.sim.services.below?.inside() && rng.next() < berth.risk * long;
      this.night = { berth, from: now, until, rest0: me.needs.rest, wake: found ? now + (until - now) * rng.range(0.25, 0.85) : 0 };
      return;
    }
    const n = this.night;
    this.night = null;
    if (!n) return;
    const part = clamp((now - n.from) / (n.until - n.from > 0.24 ? 0.24 : 0.29), 0, 1);
    me.needs.rest = Math.max(n.rest0, clamp(n.rest0 + (n.berth.rest - n.rest0) * part, 0, 1));
    this.sim.state.touch(me);
    if (e.phase !== 'cancel') this.notify('info', n.berth.rest >= 0.95 ? 'You wake rested.' : n.berth.kind === 'ground' ? 'You wake stiff and cold: the bare ground is no bed.' : 'You wake, rested enough.');
  }

  /** Hour by hour of the night, and as it runs: is this when they come? */
  tick(): void {
    const n = this.night;
    if (!n || !n.wake || this.sim.absDay < n.wake) return;
    n.wake = 0;
    const b = n.berth, inside = b.kind === 'indoors';
    this.sim.dispatch({ type: 'cancelSkip' });
    const rng = this.sim.rng('nights'), at = this.deps.player?.body();
    const s = at ? this.sim.world.settlementAt(at.x, at.z) : null;
    // (a stranger asleep in the street is moved on, not cut down)
    const foot = s ? footing(this.sim, s.id) : 'neutral';
    if (s && foot !== 'enemy' && foot !== 'wanted') { this.notify('warn', `A lantern in your face: the watch of ${s.name}. "Not here, friend. There is an inn, or there is the road."`); return; }
    const raid = this.raiders.fall(s
      ? { kind: 'watch', n: rng.int(2, 3), career: 'soldier', arms: ['sword', 'spear'], from: s.id, dist: inside ? 5 : 9 }
      : { kind: 'robbers', n: rng.int(1, 3), dist: 8 });
    this.notify('danger', !raid ? 'Something wakes you. There is nobody there.' : s ? 'A boot in the ribs: the watch has found you!' : 'A twig snaps, and you are awake: men are on you!');
  }

  // ---- beds of brush, and beds for money ----

  near(x: number, z: number, range: number, out: WildThing[]): void {
    for (const q of this.beds()) if (Math.hypot(q.x - x, q.z - z) <= range + 0.6) out.push({ id: BED_ID + q.id, x: q.x, z: q.z, label: 'Your bed of brush', kind: 'fire', first: true });
  }

  private drawn: WorldPropView[] = [];
  private key = '-';
  props(): readonly WorldPropView[] {
    const k = this.beds().map((q) => q.id).join();
    if (k !== this.key) { this.key = k; this.version++; this.drawn = this.beds().map((q) => ({ id: BED_ID + q.id, kind: 'brush_bed', x: q.x, z: q.z, rot: q.yaw, scale: 1 })); }
    return this.drawn;
  }

  /** Beds fall apart after a few days. */
  sweep(): void {
    const d = this.save(), left = this.beds().filter((q) => q.until > this.sim.absDay);
    if (left.length !== this.beds().length) { d.beds = left; this.touched(); }
  }

  private cannotGather(): string | null {
    const b = this.deps.player?.body(), w = this.sim.world;
    if (!b || this.deps.player?.mounted?.()) return 'Get down from your horse first.';
    if (w.waterSurfaceAt(b.x, b.z) !== null) return 'Not in the water.';
    const g = w.groundAt(b.x, b.z), bio = w.biomeAt(b.x, b.z);
    if (bio === Biome.Snow || bio === Biome.Beach) return 'Nothing grows here to lie on.';
    if (w.settlementAt(b.x, b.z) && w.forestAt(b.x, b.z) < 0.05 && g !== Ground.Grass) return 'There is no brush here.';
    return null;
  }

  private sayBerth(b: Berth | null): string { return b ? `${b.word[0].toUpperCase()}${b.word.slice(1)} here. ${b.why.slice(0, 2).join('. ')}` : ''; }

  list(target: TargetRef, out: ActionOption[]): void {
    const opt = (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label' | 'seconds'>): void => { out.push({ provider: 'wilds', category: 'rest', target, enabled: true, range: 2.8, priority: 60, ...o }); };
    const me = this.sim.state.persons.get(this.sim.state.run.playerId), b = this.deps.player?.body();
    if (!me || !b) return;
    if (target.kind === 'self') {
      if (this.sim.services.below?.inside() || (this.deps.zone?.nav.interiorAt?.(b.x, b.z, b.y) ?? -1) >= 0) return;
      if (this.beds().some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 5)) return;
      const why = this.cannotGather();
      if (why === 'There is no brush here.') return;
      opt({ id: 'wilds.brush', label: 'Make a bed of brush', seconds: 2.4, anim: 'work_sow', range: 999, priority: 11, enabled: !why, reason: why ?? undefined, preview: this.sayBerth(this.berth()) });
      return;
    }
    if (target.kind === 'item' && target.id >= BED_ID && target.id < BED_ID + 1_000_000) {
      opt({ id: 'wilds.sleep', label: 'Sleep until dawn', seconds: 0, priority: 90, preview: this.sayBerth(this.berth()) });
      opt({ id: 'wilds.unbed', label: 'Scatter the brush', seconds: 1, anim: 'kneel', priority: 10 });
      return;
    }
    if (target.kind === 'building') {
      const q = this.sim.state.buildings.get(target.id);
      if (!q || q.construction < 1 || (q.kind !== 'tavern' && q.kind !== 'alehouse')) return;
      const s = this.sim.world.settlements[q.settlement], foot = footing(this.sim, q.settlement), cold = foot === 'enemy' || foot === 'wanted';
      opt({ id: 'wilds.room', label: `Take a bed for the night (${formatMoney(INN_PRICE)})`, seconds: 0, range: 6, priority: me.needs.rest < 0.45 ? 72 : 44, enabled: !cold && me.money >= INN_PRICE, reason: cold ? `No house in ${s?.name ?? 'the place'} will have you.` : 'You have not so much.', preview: 'A straw mattress and a barred door: you sleep until dawn, and wake rested' });
    }
  }

  complete(o: ActionOption, fraction: number): ActionOutcome | null {
    const b = this.deps.player?.body(), me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!b || !me) return null;
    const d = this.save();
    const bed = o.target.kind === 'item' ? this.beds().find((q) => BED_ID + q.id === (o.target as { id: number }).id) : undefined;
    switch (o.id) {
      case 'wilds.brush': {
        if (fraction < 1) return { ok: false, message: 'You let the brush lie.' };
        const id = (d.nextBed = (d.nextBed ?? 0) + 1) % 900_000;
        this.beds().push({ id, x: b.x + Math.sin(b.yaw) * 1.3, z: b.z + Math.cos(b.yaw) * 1.3, yaw: b.yaw, until: this.sim.absDay + 3 });
        while (this.beds().length > 4) this.beds().shift();
        this.touched();
        return { ok: true, message: 'Bracken and boughs, heaped and trodden down: a bed.' };
      }
      case 'wilds.unbed': d.beds = this.beds().filter((q) => q !== bed); this.touched(); return { ok: true, message: 'Nobody would know you were here.' };
      case 'wilds.sleep': {
        if (!bed) return null;
        this.deps.player?.placeAt?.(bed.x, bed.z, bed.yaw);
        const r = this.sim.dispatch({ type: 'sleep' });
        return r.ok ? { ok: true, message: 'You burrow into the brush and sleep.' } : { ok: false, message: r.reason ?? 'Not now.' };
      }
      case 'wilds.room': {
        if (o.target.kind !== 'building') return null;
        if (me.money < INN_PRICE) return { ok: false, message: 'You have not so much.' };
        if (this.sim.hostileNear()) return { ok: false, message: 'Not with enemies about.' };
        const inn = this.sim.state.buildings.get(o.target.id);
        if (!inn) return null;
        me.money -= INN_PRICE;
        this.sim.state.touch(me);
        this.paid = { building: inn.id, until: this.sim.absDay + 1 };
        // up to the bed, where the house has one drawn
        const nav = this.deps.zone?.nav as unknown as { interiors?: import('../../agents/nav/interiors').Interiors } | undefined;
        const l = nav?.interiors?.loaded.get(inn.id);
        const cot = l?.plan.spots.find((q) => q.use === 'sleep');
        if (l && cot && nav?.interiors) { const w = nav.interiors.toWorld(l, cot.x, cot.z, { x: 0, z: 0 }); this.deps.player?.placeAt?.(w.x, w.z, cot.yaw + l.rot, l.y + cot.y); }
        const r = this.sim.dispatch({ type: 'sleep' });
        if (!r.ok) { me.money += INN_PRICE; return { ok: false, message: r.reason ?? 'Not now.' }; }
        if (this.night) { this.night.berth = { kind: 'inn', label: NAME.inn, rest: 1, risk: 0, word: 'safe', why: [] }; this.night.wake = 0; }
        return { ok: true, message: 'You climb the stairs, bar the door, and sleep.' };
      }
      default: return null;
    }
  }
}
