// Fires in the open country (docs/ROADS.md §Camps). Two things burn there. The player's own: a ring of stones, a tent if he pitches
// one, meat on a spit or a pot over it, warmth, a night's sleep. And those of others who have stopped for the night or to eat —
// traders, pilgrims, envoys going from one lord to another under their banner, soldiers on the road, and men who live by robbing the
// rest. Their people are made when he comes near and forgotten when he has gone; the fires he lit himself are kept in the save.
import { clamp } from '../../core/math';
import type { WorldPropView } from '../../core/view';
import type { ActionGain, ActionOption, ActionOutcome, TargetRef } from '../actions';
import { dayPart } from '../calendar';
import type { CareerId } from '../careers';
import { GOODS } from '../economy/data';
import { itemKey, parseItemKey } from '../economy/types';
import { formatMoney } from '../money';
import type { SimContext } from '../context';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { gainSkill } from '../skills';
import { fullName, NONE, type BuildingState, type Person, type PersonId } from '../state';
import type { WildThing } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import { away, type Meeting } from './parties';
import { footing, judge, questionOf, type Asker } from './question';
import { nearestRoad, sample, wayThrough } from './roads';

export const CAMP_ID = 72_000_000;
/** The player's own fires are numbered from here in the same range. */
const OWN = 500_000;

export interface OwnCamp { id: number; x: number; z: number; until: number; tent: number }
export interface CampSave { fires: OwnCamp[]; nextFire: number; cooked: number; /** Camps met on the road so far: the kinds come in turn. */ stops?: number; /** Tents of other people's camps, to be cleared away after a load. */ tents: number[] }

export type CampKind = 'traders' | 'pilgrims' | 'envoys' | 'robbers' | 'soldiers';
const KINDS: readonly CampKind[] = ['traders', 'robbers', 'envoys', 'pilgrims', 'soldiers', 'robbers', 'traders', 'envoys', 'robbers', 'soldiers'];

interface Camper { id: PersonId; x: number; z: number; yaw: number; anim: 'sit' | 'work_stir' | 'idle'; main: 'none' | 'ladle' | 'spear' | 'sword' | 'shortbow'; guard: boolean }
export interface RoadCamp {
  id: number; kind: CampKind; label: string; from: number; to: number; x: number; z: number; yaw: number;
  people: Camper[]; tents: number[]; level: number;
  state: 'rest' | 'ask' | 'fight' | 'beaten' | 'left';
  /** Already spoken to: they have asked their question, or been paid. */
  settled: boolean;
  hailed: boolean; shared: boolean; told: boolean; searched: boolean; wronged: boolean;
  coin: number; demand: number;
}

type Note = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string) => void;

/** How long a fire keeps once it is laid (days): left alone it is out, and gone, a day later; more wood gives it another day; the most it will hold. */
const BURN = 1, BURN_MAX = 2;
const TICK = 0.5;
/** How far ahead a camp is met (m), how far off it is broken up, and the seconds on the open road between one and the next. */
const AHEAD_MIN = 130, AHEAD_MAX = 230, FORGET = 380, GAP_FIRST = 50, GAP_MIN = 170, GAP_MAX = 330;
const WARM = 4.6;

/** What can be made over an open fire: what goes in, what comes out, and whether it wants a pot. */
export const CAMP_DISHES: ReadonlyArray<{ id: string; label: string; needs: Array<{ good: string; n: number }>; out: string; per: number; max: number; pot: boolean; seconds: number; doing: string }> = [
  { id: 'roast', label: 'Roast the meat on a spit', needs: [{ good: 'meat', n: 1 }], out: 'roast_meat', per: 1, max: 12, pot: false, seconds: 5, doing: 'roast' },
  { id: 'fish', label: 'Grill the fish', needs: [{ good: 'fish', n: 1 }], out: 'fish_dish', per: 1, max: 12, pot: false, seconds: 4, doing: 'grill' },
  { id: 'stew', label: 'Stew meat with roots', needs: [{ good: 'meat', n: 1 }, { good: 'vegetables', n: 1 }], out: 'stew', per: 2, max: 6, pot: true, seconds: 7, doing: 'stew' },
  { id: 'mushroom_stew', label: 'Stew mushrooms and roots', needs: [{ good: 'mushrooms', n: 1 }, { good: 'vegetables', n: 1 }], out: 'pottage', per: 2, max: 6, pot: true, seconds: 6, doing: 'boil' },
  { id: 'pottage', label: 'Boil a pottage', needs: [{ good: 'vegetables', n: 1 }], out: 'pottage', per: 2, max: 6, pot: true, seconds: 6, doing: 'boil' },
  { id: 'porridge', label: 'Boil porridge', needs: [{ good: 'oats', n: 0.2 }], out: 'porridge', per: 2, max: 6, pot: true, seconds: 5, doing: 'boil' },
];

/** What the hands can do by a fire with what is in the bag: for wounds, and for the dark. */
export const CAMP_WORK: ReadonlyArray<{ id: string; label: string; needs: ReadonlyArray<ReadonlyArray<{ good: string; n: number }>>; out: string; per: number; seconds: number; said: string }> = [
  { id: 'bandage', label: 'Cut and boil bandages', needs: [[{ good: 'cloth', n: 1 }], [{ good: 'linen', n: 1 }], [{ good: 'wool', n: 2 }]], out: 'bandage', per: 3, seconds: 4, said: 'You boil the strips and roll them' },
  { id: 'salve', label: 'Render a healing salve', needs: [[{ good: 'tallow', n: 1 }, { good: 'honey', n: 1 }], [{ good: 'tallow', n: 1 }, { good: 'berries', n: 3 }]], out: 'salve', per: 1, seconds: 6, said: 'You stir it until it thickens' },
  { id: 'torch', label: 'Make torches', needs: [[{ good: 'firewood', n: 1 }, { good: 'tallow', n: 1 }], [{ good: 'firewood', n: 1 }, { good: 'cloth', n: 1 }]], out: 'torch', per: 3, seconds: 4, said: 'You wind the heads and dip them' },
];

export class Camps {
  readonly camps: RoadCamp[] = [];
  private slow = 0;
  private gap = GAP_FIRST;
  private next = 1;
  private asked: RoadCamp | null = null;
  private lastAt: { x: number; z: number } | null = null;
  private drawn: WorldPropView[] = [];
  private key = '';
  private warmT = 0;
  version = 1;
  /** Peace asked for on the roads. */
  quiet: () => boolean = () => false;
  /** The word on the road: which smiths are known for what, where the robbers lie (set by the installer). */
  news: (at: { x: number; z: number }, seed: number) => string = () => 'Rain by the week\'s end, they say.';

  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps,
    private readonly save: () => CampSave, private readonly touched: () => void, private readonly notify: Note,
  ) {
    // tents of camps that were on the road when the game was saved
    const d = save();
    if (d.tents.length) { for (const id of d.tents) this.strike(id); d.tents = []; touched(); }
  }

  private me(): Person | undefined { return this.sim.state.persons.get(this.sim.state.run.playerId); }
  private rng() { return this.sim.rng('wilds'); }
  private name(s: number): string { return this.sim.world.settlements[s]?.name ?? 'afar'; }
  private have(p: Person, good: string): number { let n = 0; for (const [k, v] of Object.entries(p.inventory)) if (k === good || k.startsWith(`${good}#`)) n += v; return n; }
  private take(p: Person, good: string, n: number): void {
    let left = n;
    for (const k of Object.keys(p.inventory)) {
      if (left <= 1e-6) break;
      if (k !== good && !k.startsWith(`${good}#`)) continue;
      const t = Math.min(left, p.inventory[k]);
      p.inventory[k] -= t; left -= t;
      if (p.inventory[k] <= 1e-6) delete p.inventory[k];
    }
  }

  // ---- tents ----

  /** `fine`: a pavilion in colours, for envoys and soldiers; else plain canvas. */
  pitch(x: number, z: number, rot: number, fine = false): number {
    const st = this.sim.state;
    const near = this.sim.world.nearestSettlement(x, z);
    const id = st.nextBuildingId++;
    const b: BuildingState = {
      id, plot: -1, kind: 'tent', level: fine ? 2 : 1, settlement: near.id, construction: 1, damage: 0, onFire: false, owner: NONE, household: NONE,
      occupied: false, x, z, rot, culture: near.culture, seed: id,
    };
    st.buildings.set(id, b);
    (st.buildingsAt.get(near.id) ?? st.buildingsAt.set(near.id, []).get(near.id)!).push(b);
    st.touchBuilding(b);
    return id;
  }
  strike(id: number): void {
    const st = this.sim.state;
    const b = st.buildings.get(id);
    if (!b || b.kind !== 'tent') return;
    st.buildings.delete(id);
    const list = st.buildingsAt.get(b.settlement);
    const i = list?.indexOf(b) ?? -1;
    if (i >= 0) list!.splice(i, 1);
    st.touchBuilding(b);
  }

  // ---- the player's own fire ----

  /** The hero's rolled tent and the horse that carries it (packs.ts). */
  packs: import('./packs').Packs | null = null;
  own(): OwnCamp[] { return this.save().fires; }
  cooked(): number { return this.save().cooked; }

  /** Why no fire can be made here, or null. */
  cannotLight(): string | null {
    const b = this.deps.player?.body();
    const me = this.me();
    const w = this.sim.world;
    if (!b || !me) return 'Not now.';
    if (this.deps.player?.mounted?.()) return 'Get down from your horse first.';
    if (w.waterSurfaceAt(b.x, b.z) !== null) return 'Not in the water.';
    const at = this.deps.zone?.nav.interiorAt?.(b.x, b.z, this.deps.zone.nav.groundY(b.x, b.z));
    if (at !== undefined && at >= 0) return 'Not indoors: use the hearth.';
    if (this.own().some((f) => Math.hypot(f.x - b.x, f.z - b.z) < 7)) return 'There is a fire here already.';
    for (const q of this.sim.state.buildingsAt.get(w.nearestSettlement(b.x, b.z).id) ?? []) if (q.kind !== 'tent' && Math.hypot(q.x - b.x, q.z - b.z) < 9) return 'Too near the thatch.';
    if (this.have(me, 'firewood') < 1 && w.forestAt(b.x, b.z) < 0.04 && this.wood(b.x, b.z) < 0.04) return 'No sticks to be found here: carry firewood, or go nearer the trees.';
    return null;
  }
  /** The most wooded spot within a stone's throw. */
  private wood(x: number, z: number): number {
    let best = 0;
    for (let a = 0; a < 8; a++) best = Math.max(best, this.sim.world.forestAt(x + Math.sin(a * 0.785) * 35, z + Math.cos(a * 0.785) * 35));
    return best;
  }

  light(): ActionOutcome {
    const why = this.cannotLight();
    if (why) return { ok: false, message: why };
    const b = this.deps.player!.body()!;
    const me = this.me()!;
    const d = this.save();
    if (this.have(me, 'firewood') >= 1) { this.take(me, 'firewood', 1); this.sim.state.touch(me); }
    const x = b.x + Math.sin(b.yaw) * 1.5, z = b.z + Math.cos(b.yaw) * 1.5;
    d.fires.push({ id: OWN + (d.nextFire++ % 400_000), x, z, until: this.sim.absDay + BURN, tent: 0 });
    while (d.fires.length > 6) this.douse(d.fires[0], true);
    this.touched(); this.key = '';
    return { ok: true, message: 'The sticks catch. You have a fire.' };
  }

  /** A tent whose fire is out: it is still his (tents.ts). */
  left: (tent: number) => void = (id) => this.strike(id);

  private douse(f: OwnCamp, quiet = false): void {
    const d = this.save();
    // (burnt out by itself: the tent stands on until he takes it down)
    if (f.tent && quiet) this.strike(f.tent); else if (f.tent) this.left(f.tent);
    const i = d.fires.indexOf(f);
    if (i >= 0) d.fires.splice(i, 1);
    this.touched(); this.key = '';
    if (!quiet) this.notify('info', 'Your fire is out.');
  }

  /** The fire with this id: his own, or a camp's. */
  fire(id: number): { own?: OwnCamp; camp?: RoadCamp; x: number; z: number } | null {
    const n = id - CAMP_ID;
    if (n < 0 || n >= 1_000_000) return null;
    const own = this.own().find((f) => f.id === n);
    if (own) return { own, x: own.x, z: own.z };
    const camp = this.camps.find((c) => c.id === n);
    return camp ? { camp, x: camp.x, z: camp.z } : null;
  }

  // ---- what others see of it ----

  near(x: number, z: number, range: number, out: WildThing[]): void {
    for (const f of this.own()) if (Math.hypot(f.x - x, f.z - z) <= range + 0.8) out.push({ id: CAMP_ID + f.id, x: f.x, z: f.z, label: 'Your campfire', kind: 'fire', first: true });
    for (const c of this.camps) if (Math.hypot(c.x - x, c.z - z) <= range + 0.8) out.push({ id: CAMP_ID + c.id, x: c.x, z: c.z, label: c.state === 'beaten' ? 'Their campfire' : 'Campfire', kind: 'fire', first: c.state === 'beaten' });
  }

  props(): readonly WorldPropView[] {
    const key = `${this.own().map((f) => f.id).join()}|${this.camps.map((c) => c.id).join()}`;
    if (key === this.key) return this.drawn;
    this.key = key;
    this.version++;
    this.drawn = [];
    for (const f of this.own()) this.drawn.push({ id: CAMP_ID + f.id, kind: 'campfire', x: f.x, z: f.z, rot: f.id, scale: 1 });
    for (const c of this.camps) {
      this.drawn.push({ id: CAMP_ID + c.id, kind: c.kind === 'robbers' ? 'campfire' : 'cauldron', x: c.x, z: c.z, rot: c.yaw, scale: 1.1 });
      const side = (n: number, r: number): { x: number; z: number } => ({ x: c.x + Math.sin(c.yaw + n) * r, z: c.z + Math.cos(c.yaw + n) * r });
      const put = (n: number, kind: WorldPropView['kind'], a: number, r: number): void => { const q = side(a, r); this.drawn.push({ id: CAMP_ID + 1_000_000 + c.id * 8 + n, kind, x: q.x, z: q.z, rot: a * 2.1 + c.yaw, scale: 1 }); };
      put(0, 'logs', 2.4, 3.8);
      // a stump or a round of wood under everyone who sits
      c.people.forEach((p, i) => { if (p.anim === 'sit') this.drawn.push({ id: CAMP_ID + 1_500_000 + c.id * 16 + i, kind: 'stump', x: p.x, z: p.z, rot: p.yaw, scale: 0.8 }); });
      if (c.kind === 'traders') { put(1, 'cart', 1.3, 7.5); put(2, 'crate', 1.7, 6.2); put(3, 'barrel', 1.85, 6.6); }
      if (c.kind === 'envoys') put(1, 'banner_pole', 0.4, 5.8);
      if (c.kind === 'robbers') { put(1, 'sack_pile', 1.6, 5.4); put(2, 'barrel', 1.8, 5.9); }
      if (c.kind === 'soldiers') put(1, 'banner_pole', 0.4, 5.8);
    }
    return this.drawn;
  }

  // ---- the step ----

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = TICK;
    const day = this.sim.absDay;
    for (const f of [...this.own()]) if (day > f.until) this.douse(f);
    const b = this.deps.player?.body();
    const me = this.me();
    if (!b || !me || me.death) return;
    this.warm(me, b);
    for (let i = this.camps.length - 1; i >= 0; i--) {
      const c = this.camps[i];
      const d = Math.hypot(c.x - b.x, c.z - b.z);
      if (d > FORGET) { this.camps.splice(i, 1); this.breakUp(c); continue; }
      this.run(c, d, b, me);
    }
    this.traffic(b, me);
  }

  /** By a fire a man is warm, and one who sits and rests there mends. */
  private warm(me: Person, b: { x: number; z: number }): void {
    this.warmT += TICK;
    if (this.warmT < 2) return;
    this.warmT = 0;
    const by = this.own().some((f) => Math.hypot(f.x - b.x, f.z - b.z) < WARM) || this.camps.some((c) => c.state !== 'fight' && Math.hypot(c.x - b.x, c.z - b.z) < WARM);
    if (!by || this.sim.services.combat?.isFighting(me.id)) return;
    const n = me.needs;
    let any = false;
    if (n.warmth < 0.98) { n.warmth = Math.min(1, Math.round((n.warmth + 0.03) * 1000) / 1000); any = true; }
    if (me.might && me.health.hp < 1 && !me.health.conditions.length && n.hunger > 0.25) { me.health.hp = Math.min(1, Math.round((me.health.hp + 0.006) * 1000) / 1000); any = true; }
    if (any) this.sim.state.touch(me);
  }

  // ---- other people's camps ----

  private traffic(b: { x: number; z: number; yaw: number }, me: Person): void {
    if (this.camps.length || me.flags.captive || this.quiet() || this.sim.services.combat?.isFighting(me.id)) return;
    const w = this.sim.world;
    const near = w.nearestSettlement(b.x, b.z);
    if (Math.hypot(near.x - b.x, near.z - b.z) < near.radius + 30 || !nearestRoad(w, b.x, b.z, 90)) return;
    const part = dayPart(this.sim.absDay);
    // people stop at dusk, and for their dinner
    this.gap -= TICK * (part === 'night' || part === 'evening' ? 2.2 : 1);
    if (this.gap > 0) return;
    if (this.lastAt && Math.hypot(this.lastAt.x - b.x, this.lastAt.z - b.z) < 500) { this.gap = 15; return; }
    const sv = this.save();
    const kind = KINDS[(sv.stops ?? 0) % KINDS.length];
    if (this.raise(kind)) { sv.stops = (sv.stops ?? 0) + 1; this.gap = this.rng().range(GAP_MIN, GAP_MAX); } else this.gap = 6;
  }

  /** Makes a camp beside the road ahead; null when there is no ground for one. */
  raise(kind: CampKind, ahead?: number): RoadCamp | null {
    const b = this.deps.player?.body();
    const zone = this.deps.zone;
    if (!b || !zone?.summon) return null;
    const w = this.sim.world;
    const near = nearestRoad(w, b.x, b.z, 260);
    if (!near) return null;
    const rng = this.rng();
    const got = wayThrough(w, near, rng.int(0, 1_000_000));
    if (!got) return null;
    const here = sample(got.way, got.at, 0, { x: 0, z: 0, yaw: 0 });
    const facing = Math.cos(here.yaw - b.yaw) >= 0 ? 1 : -1;
    let spot: { x: number; z: number; yaw: number } | null = null;
    for (let i = 0; i < 10 && !spot; i++) {
      const s = got.at + (i < 7 ? facing : -facing) * (ahead ?? rng.range(AHEAD_MIN, AHEAD_MAX));
      if (s < 15 || s > got.way.total - 15) continue;
      const side = (i % 2 ? 1 : -1) * rng.range(13, 18);
      const q = sample(got.way, s, side, { x: 0, z: 0, yaw: 0 });
      const mid = sample(got.way, s, 0, { x: 0, z: 0, yaw: 0 });
      if (this.fit(q.x, q.z)) spot = { x: q.x, z: q.z, yaw: Math.atan2(mid.x - q.x, mid.z - q.z) };
    }
    if (!spot) return null;
    const lvl = Math.max(1, this.sim.services.hero?.levelFor(this.sim.state.run.playerId) || 1);
    const c: RoadCamp = {
      id: this.next++, kind, label: '', from: got.way.from, to: got.way.to, ...spot, people: [], tents: [], level: lvl, state: 'rest', settled: false,
      hailed: false, shared: false, told: false, searched: false, wronged: false, coin: 0, demand: 0,
    };
    this.fill(c, lvl);
    for (const p of c.people) {
      zone.summon(p.id, p.x, p.z, p.yaw, { main: p.main });
      this.settle(p);
    }
    this.camps.push(c);
    this.lastAt = { x: c.x, z: c.z };
    this.key = '';
    this.touched();
    return c;
  }

  /** Flat, dry, open ground, out of the houses. */
  private fit(x: number, z: number): boolean {
    const w = this.sim.world;
    const s = w.nearestSettlement(x, z);
    if (Math.hypot(s.x - x, s.z - z) < s.radius * 1.15 + 10 || w.forestAt(x, z) > 0.45) return false;
    const y = w.heightAt(x, z);
    for (let a = 0; a < 8; a++) {
      const px = x + Math.sin(a * 0.785) * 7, pz = z + Math.cos(a * 0.785) * 7;
      if (w.waterSurfaceAt(px, pz) !== null || Math.abs(w.heightAt(px, pz) - y) > 2 || this.deps.zone?.nav.walkable(px, pz) === false && a % 2) return false;
    }
    return w.waterSurfaceAt(x, z) === null;
  }

  private person(settlement: number, career: CareerId, tier: Person['rankTier'], lvl: number, sex: 'm' | 'f' = 'm'): Person {
    const s = this.sim.world.settlements[settlement] ?? this.sim.world.settlements[0];
    const rng = this.rng();
    const p = createPerson(this.sim.state, rng, {
      culture: s.culture, sex, age: rng.range(20, 50), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career,
      stage: career === 'knight' ? 2 : 1, tier, estate: tier >= 5 ? 'noble' : 'free', noble: career === 'noble',
    });
    p.flags.camp = true;
    if (career !== 'outlaw') p.flags.road = true;
    p.lvl = Math.max(1, Math.round(lvl));
    this.sim.state.touch(p);
    return p;
  }

  private fill(c: RoadCamp, lvl: number): void {
    const rng = this.rng();
    const add = (p: Person, anim: Camper['anim'], main: Camper['main'], guard: boolean): void => {
      if (guard && main !== 'none' && main !== 'ladle') p.inventory[main] = Math.max(1, p.inventory[main] ?? 0);
      c.people.push({ id: p.id, x: 0, z: 0, yaw: 0, anim, main, guard });
    };
    const from = this.name(c.from), to = this.name(c.to);
    let tents = 1;
    switch (c.kind) {
      case 'traders': {
        const m = this.person(c.from, 'merchant', 4, lvl);
        add(m, 'sit', 'none', false);
        add(this.person(c.from, 'servant', 2, lvl), 'work_stir', 'ladle', false);
        for (let i = 0; i < rng.int(1, 2); i++) add(this.person(c.from, 'soldier', 3, lvl), i ? 'sit' : 'idle', 'spear', true);
        c.coin = Math.round(rng.range(35, 80) * (1 + lvl / 12));
        c.label = `Traders of ${from}, bound for ${to}`;
        tents = 2;
        break;
      }
      case 'pilgrims':
        for (let i = 0; i < rng.int(3, 5); i++) add(this.person(c.from, rng.pick<CareerId>(['cottar', 'weaver', 'labourer', 'peddler']), 2, 1, rng.chance(0.45) ? 'f' : 'm'), i === 1 ? 'work_stir' : 'sit', i === 1 ? 'ladle' : 'none', false);
        c.coin = rng.int(6, 16);
        c.label = `Pilgrims on the way to ${to}`;
        break;
      case 'envoys': {
        const e = this.person(c.from, 'noble', 6, lvl);
        add(e, 'sit', 'none', false);
        add(this.person(c.from, 'servant', 3, lvl), 'work_stir', 'ladle', false);
        const n = Math.min(5, 2 + Math.floor(lvl / 6));
        for (let i = 0; i < n; i++) add(this.person(c.from, i === 0 ? 'knight' : 'man_at_arms', i === 0 ? 5 : 4, lvl + (i === 0 ? 2 : 1)), i % 2 ? 'sit' : 'idle', 'sword', true);
        c.coin = Math.round(rng.range(180, 360) * (1 + lvl / 10));
        c.label = `${fullName(e)}, envoy of ${from} to ${to}`;
        tents = 3;
        break;
      }
      case 'soldiers': {
        const n = Math.min(6, 3 + Math.floor(lvl / 6));
        for (let i = 0; i < n; i++) add(this.person(c.from, i === 0 ? 'sergeant' : i % 3 === 2 ? 'archer' : 'soldier', 3, lvl + (i === 0 ? 1 : 0)), i === 0 ? 'idle' : i === 1 ? 'work_stir' : 'sit', i === 1 ? 'ladle' : i % 3 === 2 ? 'shortbow' : 'spear', true);
        c.coin = Math.round(rng.range(15, 35) * (1 + lvl / 12));
        c.label = `Soldiers of ${from}`;
        tents = 2;
        break;
      }
      case 'robbers': {
        const n = Math.min(7, 3 + Math.floor(lvl / 4));
        for (let i = 0; i < n; i++) add(this.person(this.sim.world.nearestSettlement(c.x, c.z).id, 'outlaw', 1, lvl - 1 + (i === 0 ? 2 : 0)), i === n - 1 ? 'idle' : 'sit', i % 3 === 2 ? 'shortbow' : 'sword', true);
        c.coin = Math.round(rng.range(30, 80) * (1 + lvl / 8));
        c.label = 'A robbers\' camp';
        tents = 2;
        break;
      }
    }
    const nav = this.deps.zone?.nav;
    const o = { x: 0, z: 0 };
    // round the fire, the way to the road left open; those on guard a little out from it
    c.people.forEach((p, i) => {
      const a = c.yaw + 0.55 + (i / c.people.length) * (Math.PI * 2 - 1.1) + (i ? 0.25 : 0);
      const r = p.anim === 'work_stir' ? 1.25 : p.anim === 'idle' ? 5.2 : 2.5;
      p.x = c.x + Math.sin(a) * r; p.z = c.z + Math.cos(a) * r;
      if (nav && !nav.walkable(p.x, p.z) && nav.nearestWalkable(p.x, p.z, 5, o)) { p.x = o.x; p.z = o.z; }
      p.yaw = p.anim === 'idle' ? Math.atan2(p.x - c.x, p.z - c.z) : Math.atan2(c.x - p.x, c.z - p.z);
    });
    const store = this.save();
    for (let i = 0; i < tents; i++) {
      const a = c.yaw + Math.PI + (i - (tents - 1) / 2) * 0.85;
      const id = this.pitch(c.x + Math.sin(a) * 8, c.z + Math.cos(a) * 8, a + Math.PI, c.kind === 'envoys' || c.kind === 'soldiers');
      c.tents.push(id); store.tents.push(id);
    }
  }

  private settle(p: Camper): void {
    this.deps.zone?.command(p.id, { kind: 'perform', anim: p.anim, mainHand: p.anim === 'sit' ? 'none' : p.main, seconds: 1e7 });
  }

  private able(c: RoadCamp): Camper[] {
    return c.people.filter((m) => { const p = this.sim.state.persons.get(m.id); return !!p && !p.death && !p.flags.captive && p.health.hp > 0.25 && !!this.deps.zone?.agent(m.id); });
  }

  private asker(c: RoadCamp): Asker {
    const men = this.able(c);
    const lead = this.sim.state.persons.get(men[0]?.id ?? 0);
    return { key: `camp${c.id}`, title: 'By their fire', who: lead ? `Sergeant ${fullName(lead)} and ${men.length - 1} more of ${this.name(c.from)}` : c.label, settlement: c.from, where: 'camp', men: men.length, level: c.level };
  }

  private run(c: RoadCamp, d: number, b: { x: number; z: number; yaw: number }, me: Person): void {
    const combat = this.sim.services.combat;
    const zone = this.deps.zone!;
    const fighting = !!combat && c.people.some((p) => combat.isFighting(p.id));
    if (fighting) {
      if (c.state !== 'fight') { c.state = 'fight'; if (c.kind !== 'robbers') c.wronged = true; }
      return;
    }
    if (c.state === 'fight') { this.after(c, me); return; }
    if (c.state === 'beaten' || c.state === 'left') return;
    if (combat?.isFighting(me.id)) return;
    if (c.state === 'ask') { if (d > 24) { this.asked = null; c.state = 'rest'; c.settled = true; if (c.kind === 'robbers' && c.people[0]) { zone.say(c.people[0].id, 'Run, little hare!', 3); for (const p of this.able(c)) this.settle(p); } } return; }
    const hidden = 1 - Math.min(0.7, me.might?.stealth ?? 0);
    if (c.kind === 'robbers' && !c.settled && d < 19 * hidden) { this.ask(c, 'Well now. Look what has walked in out of the dark.'); return; }
    if (c.kind === 'soldiers' && !c.settled && d < 10) {
      const f = footing(this.sim, c.from);
      if (f === 'ours') { c.settled = true; zone.say(c.people[0].id, 'One of ours. Sit, the pot is on.', 4); return; }
      this.ask(c, 'Who goes there?');
      return;
    }
    if (!c.hailed && d < 12 && c.kind !== 'robbers' && c.kind !== 'soldiers') {
      c.hailed = true;
      const hated = (this.sim.services.standing?.of(c.from) ?? 0) <= -15;
      zone.say(c.people[0].id, hated ? 'We want no trouble with you.' : c.kind === 'envoys' ? 'Peace, friend. We ride on a lord\'s errand.' : 'God keep you! There is room by the fire.', 4);
    }
    void b;
  }

  private ask(c: RoadCamp, line: string): void {
    c.state = 'ask';
    this.asked = c;
    const me = this.me()!;
    c.demand = Math.max(5, Math.round(me.money * 0.3));
    for (const p of this.able(c)) this.deps.zone?.command(p.id, { kind: 'face', target: me.id });
    if (c.people[0]) this.deps.zone?.say(c.people[0].id, line, 5);
    if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  private attack(c: RoadCamp): void {
    this.asked = null;
    const men = this.able(c);
    const me = this.me();
    const b = this.deps.player?.body();
    if (!men.length || !me || !b) { c.state = 'left'; return; }
    const who = c.kind === 'robbers' ? men : men.filter((m) => m.guard);
    const id = this.sim.services.combat?.engage(
      [{ faction: 'player', people: [me.id] }, { faction: c.kind === 'robbers' ? 'highwaymen' : c.kind === 'soldiers' ? 'patrol' : 'defenders', people: who.map((m) => m.id) }],
      { at: { x: c.x, z: c.z }, reason: c.kind === 'robbers' ? 'highwaymen' : 'assault' }) ?? 0;
    c.state = id ? 'fight' : 'rest';
  }

  private after(c: RoadCamp, me: Person): void {
    const left = this.able(c);
    const guards = left.filter((m) => m.guard);
    if (guards.length) {
      // still theirs: they go back to their fire, and have what they asked for of one who lies beaten
      const at = this.deps.player?.body();
      if (c.kind === 'robbers' && me.health.hp < 0.35 && me.money > 0 && (!at || Math.hypot(at.x - c.x, at.z - c.z) < 40)) {
        const took = Math.min(me.money, Math.max(c.demand, Math.round(me.money * 0.5)));
        me.money -= took; this.sim.state.touch(me);
        this.notify('loss', `They cut your purse as you lie there: ${formatMoney(took)} gone.`);
      }
      c.state = 'rest'; c.settled = true;
      for (const p of left) this.settle(p);
      return;
    }
    c.state = 'beaten';
    for (const p of left) if (!p.guard) this.deps.zone?.command(p.id, { kind: 'flee', from: { x: c.x, z: c.z } });
    if (c.kind === 'robbers') {
      const near = this.sim.world.nearestSettlement(c.x, c.z);
      this.sim.services.standing?.change(near.id, 6, 'you broke up a robbers\' camp', 0.7);
      me.rep.valour = clamp(me.rep.valour + 2, -100, 100);
    } else this.sim.services.standing?.change(c.from, c.kind === 'envoys' ? -24 : -12, c.kind === 'envoys' ? 'you fell on their envoys' : `you fell on ${c.kind === 'soldiers' ? 'their soldiers' : 'their people'} by the road`, 0.5);
    this.notify('quest', 'The camp is yours. What they had lies by the fire (E beside it).');
  }

  private breakUp(c: RoadCamp): void {
    const combat = this.sim.services.combat;
    const f = c.people.map((m) => combat?.fightOf?.(m.id) ?? 0).find((x) => x > 0);
    if (f) combat?.disperse?.(f);
    for (const m of c.people) {
      this.deps.zone?.dismiss?.(m.id);
      const p = this.sim.state.persons.get(m.id);
      if (p && !p.death && !p.flags.captive) this.sim.state.forgetPerson(p);
    }
    const d = this.save();
    for (const id of c.tents) this.strike(id);
    d.tents = d.tents.filter((id) => !c.tents.includes(id));
    if (this.asked === c) this.asked = null;
    this.key = '';
    this.touched();
  }

  clear(): void { for (const c of this.camps.splice(0)) this.breakUp(c); }

  /** The camp this person belongs to (tests, the story). */
  campOf(id: PersonId): RoadCamp | null { return this.camps.find((c) => c.people.some((p) => p.id === id)) ?? null; }

  // ---- the question ----

  meeting(): Meeting | null {
    const c = this.asked;
    const me = this.me();
    if (!c || !me || c.state !== 'ask') return null;
    if (c.kind === 'soldiers') return questionOf(this.sim, this.asker(c));
    const n = this.able(c).length;
    const pay = Math.min(me.money, c.demand);
    const meal = this.have(me, 'roast_meat') + this.have(me, 'stew') + this.have(me, 'meat') + this.have(me, 'bread') >= 2;
    return {
      key: `camp${c.id}`, title: 'A robbers\' camp', who: `${n} men get up from the fire`, icon: 'swords', line: 'You have come to the wrong fire, friend. What have you got for us?',
      options: [
        { id: 'fight', label: 'Draw your sword', detail: `${n} against you. The land would thank you for it.`, enabled: true, tone: 'danger' },
        { id: 'pay', label: pay > 0 ? `Throw them ${formatMoney(pay)}` : 'Show them your empty purse', detail: 'They let you walk back to the road.', enabled: true },
        away(this.deps.player?.pace?.().mounted ?? false),
        { id: 'share', label: 'Sit down and share your food', detail: 'A hungry man may think twice of cutting the throat that feeds him.', enabled: meal, reason: 'You have nothing to share.' },
      ],
    };
  }

  answer(id: string): { ok: boolean; message: string } {
    const c = this.asked;
    const me = this.me();
    if (!c || !me || c.state !== 'ask') return { ok: false, message: 'They have turned away.' };
    const say = (t: string): void => { const l = this.able(c)[0]; if (l && t) this.deps.zone?.say(l.id, t, 4); };
    const calm = (): void => { this.asked = null; c.state = 'rest'; c.settled = true; for (const p of this.able(c)) this.settle(p); };
    if (c.kind === 'soldiers') {
      const v = judge(this.sim, this.asker(c), id, this.rng().next());
      say(v.say);
      if (v.end === 'fight') this.attack(c); else if (v.end !== 'ask') calm();
      return { ok: v.ok, message: v.message };
    }
    if (id === 'pay') {
      const pay = Math.min(me.money, c.demand);
      me.money -= pay; this.sim.state.touch(me);
      say('Now get back to the road, while we are merry.');
      calm();
      return { ok: true, message: pay > 0 ? `You hand over ${formatMoney(pay)}.` : 'They laugh at your purse, and wave you off.' };
    }
    if (id === 'share') {
      let left = 2;
      for (const g of ['bread', 'meat', 'roast_meat', 'stew']) { const k = Math.min(left, Math.floor(this.have(me, g))); if (k > 0) { this.take(me, g, k); left -= k; } }
      this.sim.state.touch(me);
      if (this.rng().chance(clamp(0.6 + ((me.trained.cha ?? 10) - 10) * 0.03, 0.3, 0.95))) {
        say('Sit, then. We have robbed worse men tonight.');
        calm(); c.shared = true;
        return { ok: true, message: 'They make room for you. Nobody asks your name.' };
      }
      say('We will have the rest as well.');
      this.attack(c);
      return { ok: true, message: 'They eat your bread, and reach for their knives.' };
    }
    if (id === 'ride') this.deps.player?.breakAway?.();
    say(id === 'ride' ? 'After him!' : 'Up, lads!');
    this.attack(c);
    return { ok: true, message: id === 'ride' ? 'You are gone before they are on their feet.' : 'You draw.' };
  }

  // ---- the verbs ----

  list(target: TargetRef, out: ActionOption[]): void {
    const me = this.me();
    if (!me) return;
    const opt = (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label' | 'seconds'>): void => {
      out.push({ provider: 'wilds', category: 'use', target, enabled: true, range: 2.8, priority: 60, ...o });
    };
    if (target.kind === 'self') {
      const why = this.cannotLight();
      if (why === 'Not indoors: use the hearth.' || why === 'There is a fire here already.') return;
      const wood = this.have(me, 'firewood') >= 1;
      opt({ id: 'wilds.fire', label: 'Make a campfire', seconds: wood ? 4 : 7, anim: 'kneel', range: 999, priority: 12, enabled: !why, reason: why ?? undefined, preview: wood ? 'A bundle of your firewood: a day of fire, to cook at and sleep by' : 'You gather sticks: five hours of fire, to cook at and sleep by' });
      return;
    }
    if (target.kind !== 'item') return;
    const f = this.fire(target.id);
    if (!f) return;
    const c = f.camp;
    if (c && c.state === 'beaten') {
      if (!c.searched) opt({ id: 'wilds.spoils', label: 'Search the camp', seconds: 4, anim: 'work_lift', priority: 96, preview: c.label });
    } else if (c && (c.state !== 'rest' || (c.kind === 'robbers' && !c.shared))) return;
    // what is in the pack, over the fire
    const pot = this.have(me, 'pot') >= 1 || !!c && c.kind !== 'robbers';
    for (const d of CAMP_DISHES) {
      const n = Math.min(d.max, Math.floor(Math.min(...d.needs.map((g) => this.have(me, g.good) / g.n)) + 1e-6));
      if (n < 1) continue;
      opt({ id: `wilds.cook.${d.id}`, label: d.label, seconds: d.seconds, anim: 'work_stir', mainHand: d.pot ? 'ladle' : 'none', category: 'work', priority: d.id === 'stew' && pot ? 84 : d.pot ? 74 : 82,
        enabled: !d.pot || pot, reason: d.pot && !pot ? 'You need a cooking pot (any market sells one).' : undefined, preview: `${n * d.per} ${GOODS[d.out]?.unit ?? d.out}: a hot meal does twice the good, and mends you`, data: { n } });
    }
    for (const w of CAMP_WORK) {
      const bill = w.needs.find((q) => q.every((g) => this.have(me, g.good) >= g.n));
      if (bill) opt({ id: `wilds.make.${w.id}`, label: w.label, seconds: w.seconds, anim: 'work_stir', category: 'work', priority: 60, preview: `${bill.map((g) => `${g.n} ${GOODS[g.good]?.name.toLowerCase() ?? g.good}`).join(' and ')} → ${w.per} ${GOODS[w.out]?.unit ?? w.out}` });
    }
    if (this.sim.services.hero?.bowed?.()) opt({ id: 'wilds.arrows', label: 'Light your arrows', seconds: 1, anim: 'kneel', category: 'combat', priority: 66, preview: 'Your next arrows burn: they set a man alight, and thatch' });
    if (f.own) {
      const own = f.own;
      opt({ id: 'wilds.rest', label: 'Rest by the fire', seconds: 0, category: 'rest', priority: 64, preview: 'You are warm here, and your hurts mend' });
      const roll = this.packs?.tent() ?? null;
      if (!own.tent && roll) opt({ id: 'wilds.tent', label: 'Pitch your tent', seconds: 6, anim: 'work_hammer', mainHand: 'hammer', priority: 58, enabled: roll !== 'far', reason: 'Your tent is on your horse: whistle for her (X).', preview: 'Out of the rain, for the night' });
      opt({ id: 'wilds.sleep', label: 'Sleep until dawn', seconds: 0, category: 'rest', priority: dayPart(this.sim.absDay) === 'night' ? 86 : 50, preview: own.tent ? 'In your tent, by your fire' : 'Rolled in your cloak, by your fire' });
      const room = own.until - this.sim.absDay < BURN_MAX - BURN * 0.5;
      const wood = this.have(me, 'firewood') >= 1;
      opt({ id: 'wilds.stoke', label: 'Put more wood on', seconds: 1.5, anim: 'kneel', priority: 40, enabled: wood && room, reason: !wood ? 'You have no firewood.' : 'It burns high enough.' });
      opt({ id: 'wilds.douse', label: own.tent ? 'Strike the camp' : 'Put the fire out', seconds: own.tent ? 4 : 1.5, anim: 'kneel', priority: 20 });
      return;
    }
    if (!c || c.state !== 'rest') return;
    if (!c.shared) {
      const f0 = footing(this.sim, c.from);
      const cold = f0 === 'enemy' || f0 === 'wanted';
      opt({ id: 'wilds.share', label: 'Sit down to their pot', seconds: 3, anim: 'eat', category: 'use', priority: 80, enabled: !cold, reason: 'They do not want you at their fire.', preview: 'A bowl of what is in it, and their company' });
    }
    if (!c.told) opt({ id: 'wilds.news', label: 'Ask the news of the road', seconds: 0, category: 'talk', priority: 70 });
    if (c.kind === 'traders') opt({ id: 'wilds.buy', label: `Buy bread and salt meat (${formatMoney(5)})`, seconds: 0, category: 'trade', priority: 55, enabled: me.money >= 5, reason: 'You have not so much.' });
    if (c.people.some((p) => p.guard) || c.coin > 0) opt({ id: 'wilds.fall', label: 'Fall on the camp', seconds: 0.4, category: 'combat', priority: 6, preview: `It will be known in ${this.name(c.from)}` });
  }

  complete(ctx: SimContext, o: ActionOption, fraction: number): ActionOutcome | null {
    if (o.id === 'wilds.fire') return fraction >= 1 ? this.light() : { ok: false, message: 'You let the sticks lie.' };
    const f = o.target.kind === 'item' ? this.fire(o.target.id) : null;
    const me = this.me();
    if (!f || !me) return null;
    const c = f.camp;
    if (o.id.startsWith('wilds.cook.')) {
      if (fraction < 1) return { ok: false, message: 'You take it off the fire half raw.' };
      const d = CAMP_DISHES.find((x) => `wilds.cook.${x.id}` === o.id)!;
      const n = Math.min(d.max, Math.floor(Math.min(...d.needs.map((g) => this.have(me, g.good) / g.n)) + 1e-6));
      if (n < 1) return { ok: false, message: 'You have nothing to cook.' };
      for (const g of d.needs) this.take(me, g.good, g.n * n);
      const key = itemKey(d.out), made = n * d.per;
      me.inventory[key] = (me.inventory[key] ?? 0) + made;
      gainSkill(ctx, me, 'brewing', 5);
      this.save().cooked += made;
      this.touched();
      this.sim.state.touch(me);
      const gains: ActionGain[] = [{ label: GOODS[d.out]?.name ?? d.out, amount: made, ref: key }];
      const at = this.sim.services.hero?.toBar?.(`eat:${key}`) ?? -1;
      return { ok: true, message: `You ${d.doing} it over the fire: ${made} ${GOODS[d.out]?.unit ?? d.out} in your bag.${at >= 0 ? ` ${at + 1} eats one.` : ''}`, gains };
    }
    if (o.id === 'wilds.arrows') { const r = this.sim.services.hero?.lightArrows?.(); return r?.ok ? { ok: true, message: r.message } : { ok: false, message: r?.reason }; }
    if (o.id.startsWith('wilds.make.')) {
      const w = CAMP_WORK.find((x) => `wilds.make.${x.id}` === o.id);
      const bill = w?.needs.find((q) => q.every((g) => this.have(me, g.good) >= g.n));
      if (!w || !bill || fraction < 1) return { ok: false };
      for (const g of bill) this.take(me, g.good, g.n);
      const key = itemKey(w.out);
      me.inventory[key] = (me.inventory[key] ?? 0) + w.per;
      this.sim.state.touch(me);
      return { ok: true, message: `${w.said}: ${w.per} ${(w.per === 1 ? GOODS[w.out]?.unitOne : GOODS[w.out]?.unit) ?? w.out}.`, gains: [{ label: GOODS[w.out]?.name ?? w.out, amount: w.per, ref: key }] };
    }
    switch (o.id) {
      case 'wilds.rest': return { ok: true, ui: { panel: 'rest' } };
      case 'wilds.sleep': {
        const own = f.own!;
        own.until = Math.max(own.until, this.sim.absDay + 0.6);
        this.touched();
        const r = this.sim.dispatch({ type: 'sleep' });
        return r.ok ? { ok: true, message: own.tent ? 'You crawl into your tent and sleep.' : 'You roll yourself in your cloak and sleep.' } : { ok: false, message: r.reason ?? 'Not now.' };
      }
      case 'wilds.tent': {
        if (fraction < 1 || !f.own) return { ok: false };
        if (this.packs && !this.packs.takeTent()) return { ok: false, message: 'You have no tent here.' };
        const b = this.deps.player?.body();
        const a = b ? Math.atan2(f.x - b.x, f.z - b.z) : 0;
        const o2 = { x: 0, z: 0 };
        let x = f.x + Math.sin(a) * 5.4, z = f.z + Math.cos(a) * 5.4;
        const nav = this.deps.zone?.nav;
        if (nav && !nav.walkable(x, z) && nav.nearestWalkable(x, z, 6, o2)) { x = o2.x; z = o2.z; }
        f.own.tent = this.pitch(x, z, Math.atan2(f.x - x, f.z - z));
        this.touched();
        return { ok: true, message: 'Your tent is up.' };
      }
      case 'wilds.stoke': {
        if (this.have(me, 'firewood') < 1 || !f.own) return { ok: false, message: 'You have no firewood.' };
        this.take(me, 'firewood', 1); this.sim.state.touch(me);
        f.own.until = Math.min(this.sim.absDay + BURN_MAX, f.own.until + BURN);
        this.touched();
        return { ok: true, message: 'The fire leaps up.' };
      }
      case 'wilds.douse': if (f.own?.tent) this.packs?.stowTent(); if (f.own) this.douse(f.own, true); return { ok: true, message: 'You kick earth over the embers.' };
      default: break;
    }
    if (!c) return null;
    switch (o.id) {
      case 'wilds.share': {
        c.shared = true;
        const n = me.needs;
        n.hunger = Math.min(1, n.hunger + 0.5); n.warmth = Math.min(1, n.warmth + 0.2); n.thirst = Math.min(1, (n.thirst ?? 1) + 0.4);
        if (me.might) me.health.hp = Math.min(1, me.health.hp + 0.1);
        this.sim.state.touch(me);
        this.sim.services.standing?.change(c.from, 2, 'you ate with their people on the road', 0.3);
        const lead = this.able(c)[0];
        if (lead) this.deps.zone?.say(lead.id, 'Eat, eat. The road is long enough without going hungry.', 4);
        return { ok: true, message: 'They fill a bowl and make room for you.' };
      }
      case 'wilds.news': {
        c.told = true;
        const text = this.news({ x: c.x, z: c.z }, c.id * 31 + Math.floor(this.sim.absDay));
        const lead = this.able(c)[0];
        if (lead) this.deps.zone?.say(lead.id, text, 7);
        return { ok: true, message: `"${text}"` };
      }
      case 'wilds.buy': {
        if (me.money < 5) return { ok: false, message: 'You have not so much.' };
        me.money -= 5;
        for (const [g, k] of [['bread', 3], ['salt_meat', 2]] as const) me.inventory[itemKey(g)] = (me.inventory[itemKey(g)] ?? 0) + k;
        this.sim.state.touch(me);
        return { ok: true, message: 'Three loaves and two pounds of salt meat, for fivepence.' };
      }
      case 'wilds.fall': c.wronged = true; this.attack(c); return { ok: true, message: 'You draw on them.' };
      case 'wilds.spoils': {
        if (c.searched || fraction < 1) return { ok: false };
        c.searched = true;
        me.money += c.coin;
        const got = [formatMoney(c.coin)];
        const rng = this.rng();
        for (const g of c.kind === 'pilgrims' ? ['bread'] : ['bread', 'salt_meat', c.kind === 'traders' ? 'cloth' : 'ale']) { const k = rng.int(1, 4); me.inventory[itemKey(g)] = (me.inventory[itemKey(g)] ?? 0) + k; got.push(`${k} ${(GOODS[g]?.name ?? g).toLowerCase()}`); }
        this.sim.state.touch(me);
        this.sim.services.hero?.loot?.(c.kind === 'envoys' ? 'elite' : 'chest', c.level, 'From the camp');
        return { ok: true, message: `You take ${got.join(', ')}.` };
      }
      default: return null;
    }
  }
}

/** A raw thing in the pack that a fire would better (the hint on eating it). */
export function isRaw(key: string): boolean { return !!GOODS[parseItemKey(key).good]?.raw; }
