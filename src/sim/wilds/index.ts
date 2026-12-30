// The open country (owner's pass, Dec 2026; docs/ROADS.md): what grows and lies there (things.ts), who goes along the roads
// (parties.ts) the levy at the cities' gates (gates.ts) and the lord's men on watch in the villages (watch.ts). Registered as `sim.services.wilds`.
import type { SiegeWorkDrawItem, WorldPropView } from '../../core/view';
import type { ActionGain, ActionOption, ActionOutcome, ActionProvider, TargetRef } from '../actions';
import { hash01 } from '../../core/math';
import { toDate } from '../../core/time';
import { CHUNKS_PER_SIDE, CHUNK_SIZE as CHUNK } from '../../world/types';
import { GOODS } from '../economy/data';
import { itemKey } from '../economy/types';
import { BEAST_DROPS } from '../hero/loot';
import type { Simulation } from '../sim';
import type { StandingRuntime } from '../standing';
import { fullName } from '../state';
import type { WildsApi, WildThing } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import { Camps, CAMP_ID, type CampKind, type CampSave } from './camps';
import { Gates } from './gates';
import { Halls } from './halls';
import { Wards } from './wards';
import { Perimeter } from './perimeter';
import { Roads, type Meeting, type PartyKind, type PartySave } from './parties';
import { CHEST_ID, Chests, type ChestSave } from './chests';
import { Stalls } from './stalls';
import { Packs, type PackSave } from './packs';
import { Yards } from './yards';
import { Tents, type TentSave } from './tents';
import { FORAGE, REGROW_DAYS, berryName, Things } from './things';
import { Watch } from './watch';
import { Waters } from './waters';
import { Raiders } from './raiders';
import { Guards } from './guards';
import { Folk } from './folk';
import { Fronts, type FrontSave } from './fronts';
import { Nobles, type NobleSave } from './nobles';
import { HEARTH_ID, Tribes, type TribeSave } from './tribes';
import { BUILDINGS } from '../../content/types';
import { Biome } from '../../world/types';
import { BED_ID, Nights, type Berth, type NightSave } from './nights';

export type { Meeting } from './parties';

const KEY = 'wilds';
/** Fresh water by him, as a thing to be used. */
const WATER_ID = 34_000_000;

interface Save extends PartySave, CampSave, ChestSave, NightSave, PackSave, TentSave { v: 1; /** The chest is known, and a tent left standing before it was gathered in. */ chested?: number; tribes?: TribeSave; fronts?: FrontSave; nobles?: NobleSave; /** By village: the building of its stall (0 = no room for one). */ stalls?: Record<number, number>; picked: Record<number, number>; gathered: number }

export interface WildsRuntime extends WildsApi {
  readonly roads: Roads;
  readonly gates: Gates;
  readonly watch: Watch;
  readonly things: Things;
  readonly camping: Camps;
  readonly wards: Wards;
  readonly perimeter: Perimeter;
  readonly chests: Chests;
  readonly stalls: Stalls;
  readonly waters: Waters;
  readonly raiders: Raiders;
  readonly guards: Guards;
  readonly nights: Nights;
  readonly folk: Folk;
  readonly tribes: Tribes;
  readonly fronts: Fronts;
  readonly nobles: Nobles;
  readonly packs: Packs;
  readonly tents: Tents;
  /** No one new on the roads, no toll asked, while this says so (a campaign's march, a story scene). */
  hush(fn: () => boolean): void;
  dispose(): void;
}

const STORES: ReadonlySet<string> = new Set(['granary', 'warehouse', 'market_hall', 'tithe_barn']);
const BIG: ReadonlySet<string> = new Set(['horse', 'ox', 'cow']);
const SMALL: ReadonlySet<string> = new Set(['chicken', 'goose', 'cat']);

export function installWilds(sim: Simulation, deps: Wave3Deps, standing: StandingRuntime): WildsRuntime {
  const state = sim.state;
  let clock = 0, dressT = 0;
  const data = (): Save => {
    let d = state.ext[KEY] as Save | undefined;
    if (!d || d.v !== 1) { d = { v: 1, bag: 0, met: 0, picked: {}, gathered: 0, fires: [], nextFire: 1, cooked: 0, tents: [] }; state.ext[KEY] = d; }
    // (a game saved before there were campfires)
    if (!d.fires) { d.fires = []; d.nextFire = 1; d.cooked = 0; d.tents = []; }
    return d;
  };
  const touched = (): void => state.touchExt(KEY);
  const notify = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string): void => { sim.events.emit('notify', { kind, text }); };
  // whoever was on the road when the game was saved has long since gone by
  for (const p of [...state.persons.values()]) if (p.flags.road && !p.death && !p.flags.captive) state.forgetPerson(p);

  const things = new Things(sim.world, () => data().picked, () => sim.absDay, () => clock);
  const roads = new Roads(sim, deps, data, touched, notify);
  const gates = new Gates(sim, deps, standing, notify);
  const watch = new Watch(sim, deps);
  const camping = new Camps(sim, deps, data, touched, notify);
  const perimeter = new Perimeter(sim, deps, notify);
  camping.news = (at, seed) => roadNews(sim, at, seed);
  const chests = new Chests(sim, deps, data, touched, notify);
  const stalls = new Stalls(sim, () => deps.player?.body() ?? null, data, touched);
  const waters = new Waters(sim, deps, notify);
  const raiders = new Raiders(sim, deps);
  const guards = new Guards(sim, deps, notify);
  const nights = new Nights(sim, deps, data, touched, notify, camping, raiders);
  const packs = new Packs(sim, deps, () => { const d = data(); if (!d.load) d.load = sim.services.hero?.active() ? { tent: 1 } : {}; return d; }, touched);
  camping.packs = packs;
  const tents = new Tents(sim, deps, data, touched, camping, packs);
  nights.tentHere = (x, z) => !!tents.inside(x, z);
  /** His own roof: the house of his household. */
  const homeOf = (): import('../state').BuildingState | null => { const me = state.persons.get(state.run.playerId), h = me && state.households.get(me.household); return (h && state.buildings.get(h.home)) || null; };
  packs.chestAt = () => {
    const b = deps.player?.body();
    if (!b || !sim.services.hero?.active()) return null;
    if (tents.about(b.x, b.z).some((t) => tents.mine(t.id) && Math.hypot(t.x - b.x, t.z - b.z) < 5.5)) return 'in your tent';
    const h = homeOf();
    return h && Math.hypot(h.x - b.x, h.z - b.z) < Math.hypot(BUILDINGS[h.kind].w, BUILDINGS[h.kind].d) / 2 + 4 ? 'at home' : null;
  };
  /** Once, in a game from before the chest: the tent he had left standing somewhere is rolled up on his horse again. */
  const upgrade = (): void => {
    const d = data();
    if (d.chested || !sim.services.hero?.active()) return;
    d.chested = 1;
    if (tents.gather() > 0) notify('gain', 'Your tent is rolled up on your horse again. T by open ground pitches it.');
    touched();
  };
  camping.left = (id) => { (data().pitched ??= []).push(id); };
  const yards = new Yards(sim, deps);
  const folk = new Folk(sim, deps, guards);
  const tribes = new Tribes(sim, deps, () => (data().tribes ??= { cold: {}, had: {}, met: 0 }), touched, notify, raiders);
  const fronts = new Fronts(sim, deps, () => (data().fronts ??= { wars: [], next: 0, fought: {}, told: [] }), touched, notify);
  gates.fronts = fronts;
  const wards = new Wards(sim, deps, guards, notify);
  const halls = new Halls(sim, deps, guards, notify);
  wards.halls = halls;
  perimeter.halls = halls;
  if (deps.zone?.doorBook) deps.zone.doorBook.bars = (p, b) => halls.bars(p, b);
  guards.mayEnter = (sid) => wards.mayEnter(sid);
  guards.gateMen = (sid) => wards.menAt(sid);
  const nobles = new Nobles(sim, deps, standing, () => (data().nobles ??= { by: {}, served: 0 }), touched, notify);
  nobles.seen = (what) => guards.wrong(what);
  const hushes: Array<() => boolean> = [];
  roads.quiet = halls.quiet = wards.quiet = gates.quiet = camping.quiet = perimeter.quiet = nights.quiet = guards.quiet = tribes.quiet = fronts.quiet = nobles.quiet = () => hushes.some((f) => f()) || !!sim.services.hero?.onStroke?.() || !!sim.services.hero?.bonded?.() || !!sim.services.hero?.caged?.();
  tribes.held = () => !!sim.services.hero?.caged?.();

  const out: WildThing[] = [];
  const near = (x: number, z: number, range: number): readonly WildThing[] => {
    out.length = 0;
    things.near(x, z, range, out);
    // (a hedge's own bushes and brambles, while there is fruit on them: they are no solids, so nothing else finds them)
    if (berryName(sim.absDay)) hedge(x, z, range);
    // (fresh water: a drink, and the skin filled)
    const wet = drinkable() ? waterBy(x, z) : null;
    if (wet) out.push({ id: WATER_ID, x: wet.x, z: wet.z, label: 'Fresh water', kind: 'berries' });
    camping.near(x, z, range, out);
    chests.near(x, z, range, out);
    nights.near(x, z, range, out);
    tribes.near(x, z, range, out);
    yards.near(x, z, range, out);
    for (const p of roads.parties) {
      const w = p.wagon;
      if (!w || (p.kind === 'gift' && sim.services.hero?.bonded?.())) continue; // (he is what it carries)
      // the nearest point of its side, so it can be reached from anywhere along it
      const sin = Math.sin(w.yaw), cos = Math.cos(w.yaw);
      const along = Math.max(-1.7, Math.min(1.7, (x - w.x) * sin + (z - w.z) * cos));
      const px = w.x + sin * along, pz = w.z + cos * along;
      if (Math.hypot(px - x, pz - z) > range + 1) continue;
      const coach = w.kind === 'coach';
      out.push({ id: roads.wagonId(p), x: px, z: pz, label: p.robbed ? (coach ? 'Empty carriage' : 'Empty wagon') : coach ? 'Carriage' : 'Laden wagon', kind: 'wagon', first: !p.robbed && p.state === 'broken' });
    }
    return out;
  };

  /** Is he thirsty, or his waterskin low? */
  function drinkable(): boolean {
    const me = state.persons.get(state.run.playerId);
    return !!me && !deps.player?.mounted?.() && ((me.needs.thirst ?? 1) < 0.9 || (sim.services.hero?.skinLeft?.() ?? 99) < 5);
  }
  /** The nearest edge of a river or a lake (never the sea) within his reach. */
  function waterBy(x: number, z: number): { x: number; z: number } | null {
    const w = sim.world, y = deps.player?.body()?.y ?? w.heightAt(x, z);
    for (const r of [0.6, 1.4, 2.4]) for (let i = 0; i < 8; i++) {
      const px = x + Math.sin(i * 0.785) * r, pz = z + Math.cos(i * 0.785) * r, s = w.waterSurfaceAt(px, pz);
      if (s !== null && s > w.heightAt(px, pz) + 0.05 && Math.abs(s - y) < 2.2 && w.biomeAt(px, pz) !== Biome.Sea) return { x: px, z: pz };
    }
    return null;
  }

  /** The fruit bushes of the country's own scatter within reach. */
  function hedge(x: number, z: number, range: number): void {
    const r = range + 0.8;
    for (let cz = Math.floor((z - r) / CHUNK); cz <= Math.floor((z + r) / CHUNK); cz++) for (let cx = Math.floor((x - r) / CHUNK); cx <= Math.floor((x + r) / CHUNK); cx++) {
      if (cx < 0 || cz < 0 || cx >= CHUNKS_PER_SIDE || cz >= CHUNKS_PER_SIDE) continue;
      for (const it of sim.world.scatterInChunk(cx, cz)) {
        if ((it.kind !== 'bush' && it.kind !== 'bramble') || Math.hypot(it.x - x, it.z - z) > r || !wildBush(it.id)?.fruit) continue;
        out.push({ id: it.id, x: it.x, z: it.z, label: `Wild ${berryName(sim.absDay)}`, kind: 'berries', scatter: true });
      }
    }
  }

  function takeMeat(id: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId);
    const c = things.carcass(id);
    if (!me || !c) return { ok: false, message: 'There is nothing left to take.' };
    things.take(c);
    sim.services.combat?.takeBeast?.(c.id);
    const rng = sim.rng('wilds');
    const t = BEAST_DROPS[c.kind];
    const gains: ActionGain[] = [];
    for (const g of t.goods) {
      if (!rng.chance(g.chance)) continue;
      const n = rng.int(g.n[0], g.n[1]);
      const key = itemKey(g.good);
      me.inventory[key] = (me.inventory[key] ?? 0) + n;
      gains.push({ label: GOODS[g.good]?.name ?? g.good, amount: n, ref: key });
    }
    state.touch(me);
    return { ok: true, message: gains.length ? `From the ${t.label.toLowerCase()}: ${gains.map((g) => `${g.amount} ${g.label.toLowerCase()}`).join(' and ')}.` : 'There is nothing on it worth taking.', gains };
  }

  /** What a dead man has about him: the hero's own rolls (hero/spoils.ts), or a few pence and his bread. */
  function searchBody(id: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId), b = things.body(id);
    if (!me || !b) return { ok: false, message: 'He is not there any more.' };
    things.searched(b);
    const gains = sim.services.hero?.searchBody?.(b.person) ?? [];
    state.touch(me);
    touched();
    return { ok: true, message: gains.length ? `On ${b.name}: ${gains.map((g) => `${g.amount} ${g.label.toLowerCase()}`).join(', ')}.` : `${b.name} has nothing on him worth taking.`, gains };
  }

  /** An ordinary bush or a bramble of the country: a handful or two on it in the season, by the bush. */
  const wildBush = (id: number): { fruit: boolean } | null => {
    const it = scatterOf(id);
    if (!it || (it.kind !== 'bush' && it.kind !== 'bramble')) return null;
    const at = data().picked[-id - 1];
    return { fruit: !!berryName(sim.absDay) && hash01(id, 7) < (it.kind === 'bramble' ? 0.95 : 0.6) && (at === undefined || sim.absDay - at >= REGROW_DAYS) };
  };
  /** An apple tree with fruit on it that nobody has stripped: summer and autumn. */
  const appleTree = (id: number): boolean => {
    const at = data().picked[-id - 1], season = toDate(sim.absDay).season;
    return (season === 1 || season === 2) && scatterOf(id)?.kind === 'apple' && (at === undefined || sim.absDay - at >= REGROW_DAYS);
  };
  const scatterOf = (id: number) => {
    const b = deps.player?.body();
    if (!b) return null;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const it = sim.world.scatterInChunk(Math.floor(b.x / CHUNK) + dx, Math.floor(b.z / CHUNK) + dz).find((q) => q.id === id);
      if (it) return it;
    }
    return null;
  };
  function pickWild(id: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId);
    if (!me || !wildBush(id)?.fruit) return { ok: false, message: 'There is nothing on it.' };
    const n = 1 + Math.floor(sim.rng('wilds').next() * 3);
    data().picked[-id - 1] = sim.absDay;
    const key = itemKey('berries');
    me.inventory[key] = (me.inventory[key] ?? 0) + n;
    data().gathered += n;
    touched();
    state.touch(me);
    return { ok: true, message: `You pick ${n === 1 ? 'a handful' : `${n} handfuls`} of ${berryName(sim.absDay)}.`, gains: [{ label: 'Berries', amount: n, ref: key }] };
  }

  function pickApples(id: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId);
    if (!me || !appleTree(id)) return { ok: false, message: 'There is nothing left on it.' };
    const n = sim.rng('wilds').int(4, 8), key = itemKey('apples');
    data().picked[-id - 1] = sim.absDay;
    me.inventory[key] = (me.inventory[key] ?? 0) + n;
    touched();
    state.touch(me);
    return { ok: true, gains: [{ label: 'Apples', amount: n, ref: key }] };
  }

  /** What lies on the ground: apples under a tree, roots, mushrooms, nuts. */
  function takeForage(id: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId), f = things.forage(id);
    if (!me || !f) return { ok: false, message: 'There is nothing left there.' };
    const what = FORAGE[f.kind], n = sim.rng('wilds').int(what.n[0], what.n[1]), key = itemKey(what.good);
    things.pick(id);
    me.inventory[key] = (me.inventory[key] ?? 0) + n;
    touched();
    state.touch(me);
    return { ok: true, gains: [{ label: GOODS[what.good].name, amount: n, ref: key }] };
  }

  function pickBerries(id: number, fraction: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId);
    if (!me || !things.ripe(id)) return { ok: false, message: 'The bush is bare.' };
    const n = Math.max(1, Math.round((3 + Math.floor(sim.rng('wilds').next() * 4)) * Math.min(1, fraction + 0.1)));
    things.pick(id);
    const key = itemKey('berries');
    me.inventory[key] = (me.inventory[key] ?? 0) + n;
    data().gathered += n;
    touched();
    state.touch(me);
    return { ok: true, message: `You pick ${n === 1 ? 'a handful' : `${n} handfuls`} of ${berryName(sim.absDay)}.`, gains: [{ label: 'Berries', amount: n, ref: key }] };
  }

  /** The common store of a town, to be looked over at its granary or its market hall. */
  function stores(target: TargetRef & { kind: 'building' }, list: ActionOption[]): void {
    const b = state.buildings.get(target.id);
    if (!b || !STORES.has(b.kind) || !deps.economy.supplies?.(b.settlement).length) return;
    list.push({ id: 'wilds.stores', provider: 'wilds', label: 'Look over the common store', category: 'use', target, enabled: true, seconds: 0.3, anim: 'idle', range: 12, priority: 50 });
  }

  const provider: ActionProvider = {
    id: 'wilds',
    partial: true,
    list(_ctx, actor, target, list: ActionOption[]) {
      if (actor === state.run.playerId && target.kind === 'scatter') {
        if (appleTree(target.id)) list.push({ provider: 'wilds', category: 'use', target, enabled: true, id: 'wilds.apples', label: 'Pick apples', seconds: 0.9, anim: 'work_lift', offHand: 'basket', range: 3, priority: 88 });
        if (wildBush(target.id)?.fruit) list.push({ provider: 'wilds', category: 'use', target, enabled: true, id: 'wilds.pick', label: `Pick ${berryName(sim.absDay)}`, seconds: 0.8, anim: 'work_sow', offHand: 'basket', range: 3.2, priority: 88 });
        return;
      }
      if (actor === state.run.playerId && target.kind === 'item' && target.id === WATER_ID) {
        list.push({ provider: 'wilds', category: 'use', target, enabled: true, id: 'wilds.drink', label: 'Drink, and fill your waterskin', seconds: 1.6, anim: 'kneel', mainHand: 'none', range: 3.4, priority: 84 });
        return;
      }
      if (actor === state.run.playerId && target.kind === 'building' && target.id === homeOf()?.id && sim.services.hero?.active()) list.push({ provider: 'wilds', category: 'use', target, enabled: true, id: 'wilds.chestopen', label: 'Open your chest', seconds: 0, range: 12, priority: 48 });
      if (actor === state.run.playerId) folk.list(target, list);
      if (actor === state.run.playerId && target.kind === 'building') stores(target, list);
      if (actor !== state.run.playerId || (target.kind !== 'item' && target.kind !== 'self' && target.kind !== 'building' && target.kind !== 'animal')) return;
      if (target.kind === 'animal') { packs.list(target, list); return; }
      nights.list(target, list);
      tents.list(target, list);
      if (target.kind === 'building' || (target.kind === 'item' && target.id >= BED_ID && target.id < BED_ID + 1_000_000)) return;
      if (yards.list(target, list) || tribes.list(target, list)) return;
      if (target.kind === 'item' && target.id >= CHEST_ID) { chests.list(target, list); return; }
      camping.list(target, list);
      fronts.list(target, list);
      nobles.list(target, list);
      gates.list(target, list);
      if (target.kind === 'self' || (target.id >= CAMP_ID && target.id < CAMP_ID + 2_000_000)) return;
      const opt = (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label' | 'seconds'>): void => {
        list.push({ provider: 'wilds', category: 'use', target, enabled: true, range: 2.6, priority: 60, ...o });
      };
      const c = things.carcass(target.id);
      if (c) { opt({ id: 'wilds.meat', label: `Cut up the ${BEAST_DROPS[c.kind].label.toLowerCase()}: meat, ${BEAST_DROPS[c.kind].goods.some((g) => g.good === 'wool') ? 'wool' : 'hide'}`, seconds: 1.8, anim: 'kneel', mainHand: 'dagger', priority: 90 }); return; }
      const fallen = things.body(target.id);
      if (fallen) { opt({ id: 'wilds.search', label: `Search ${fallen.name}`, seconds: 1.3, anim: 'kneel', mainHand: 'none', priority: 92 }); return; }
      const p = roads.wagonOf(target.id);
      if (p) {
        if (p.robbed) return;
        const guards = roads.guardsOf(p).length;
        const what = p.wagon!.kind === 'coach' ? 'carriage' : 'wagon';
        opt({
          id: 'wilds.rob', label: guards ? `Rob the ${what}` : `Search the ${what}`, category: 'combat', seconds: guards ? 0.4 : 2.4,
          anim: 'work_lift', range: 3.4, priority: guards ? 20 : 95,
          preview: guards ? `${guards} armed ${guards === 1 ? 'man guards' : 'men guard'} it. It will be known where they come from.` : p.label,
        });
        return;
      }
      const lying = things.forage(target.id);
      if (lying) { opt({ id: 'wilds.forage', label: FORAGE[lying.kind].verb, seconds: 0.7, anim: 'work_sow', offHand: 'basket', priority: 86 }); return; }
      if (things.bush(target.id) && things.ripe(target.id)) opt({ id: 'wilds.pick', label: `Pick ${berryName(sim.absDay)}`, seconds: 0.8, anim: 'work_sow', offHand: 'basket', range: 3.2, priority: 88 });
    },
    complete(ctx, _actor, o, fraction) {
      const t = o.target;
      if (o.id === 'wilds.drink') {
        const me = state.persons.get(state.run.playerId);
        if (!me || fraction < 0.7) return { ok: false };
        me.needs.thirst = 1; sim.services.hero?.fillSkin?.();
        state.touch(me);
        return { ok: true, message: 'You drink your fill, and fill the skin.' };
      }
      const byBed = nights.complete(o, fraction) ?? yards.complete(o, fraction) ?? tents.complete(o, fraction) ?? packs.complete(o, fraction);
      if (byBed) return byBed;
      const byFire = camping.complete(ctx, o, fraction) ?? gates.complete(o, fraction);
      if (byFire) return byFire;
      const byFolk = folk.complete(o, fraction) ?? tribes.complete(o, fraction) ?? fronts.complete(o) ?? nobles.complete(o);
      if (byFolk) return byFolk;
      if (o.id === 'wilds.stores' && t.kind === 'building') return { ok: true, ui: { panel: 'ext', name: 'stores', id: state.buildings.get(t.id)?.settlement ?? -1 } };
      if (t.kind === 'scatter' && o.id === 'wilds.apples') return fraction > 0.35 ? pickApples(t.id) : { ok: false };
      if (t.kind === 'scatter') return o.id === 'wilds.pick' && fraction > 0.35 ? pickWild(t.id) : { ok: false };
      if (t.kind !== 'item') return { ok: false };
      if (o.id === 'wilds.chest') return fraction >= 1 ? chests.open(t.id) : { ok: false, message: 'You leave it.' };
      if (o.id === 'wilds.search') return fraction >= 1 ? searchBody(t.id) : { ok: false };
      if (o.id === 'wilds.meat') return fraction >= 1 ? takeMeat(t.id) : { ok: false, message: 'You leave it.' };
      if (o.id === 'wilds.pick') return fraction > 0.35 ? pickBerries(t.id, fraction) : { ok: false };
      if (o.id === 'wilds.forage') return fraction > 0.35 ? takeForage(t.id) : { ok: false };
      const p = roads.wagonOf(t.id);
      if (!p || fraction < 1) return { ok: false };
      const r = roads.rob(p);
      return { ok: r.ok, message: r.message, gains: r.gains };
    },
  };

  /** Somebody's beast was killed: their household is the poorer, and the village hears of it. */
  function theirs(kind: string, household: number, pid: number): void {
    const me = state.persons.get(pid);
    const hh = state.households.get(household);
    if (!me || !hh || me.household === household) return;
    if ((hh.stores[kind] ?? 0) > 0) { hh.stores[kind]--; if (hh.stores[kind] <= 0) delete hh.stores[kind]; state.touchHousehold(hh); }
    const head = state.persons.get(hh.head);
    const what = (BEAST_DROPS[kind]?.label ?? kind).toLowerCase();
    if (head && !head.death) deps.social?.adjustOpinion(head.id, pid, BIG.has(kind) ? -30 : -15, `killed my ${what}`);
    standing.change(hh.settlement, BIG.has(kind) ? -7 : SMALL.has(kind) ? -1 : -4, head ? `you killed ${fullName(head)}'s ${what}` : `you killed a ${what} of theirs`, 0.3);
  }

  const offs: Array<() => void> = [
    sim.registerSystem({ name: 'wilds.step', phase: 'perStep', order: 61, run: (_c, info) => { clock += info.dt; if ((dressT -= info.dt) <= 0) { dressT = 0.7; upgrade(); packs.dress(); } if (sim.services.below?.inside()) return; stalls.step(info.dt); roads.step(info.dt); waters.step(info.dt); raiders.step(info.dt); guards.step(info.dt); halls.step(info.dt); folk.step(info.dt); tribes.step(info.dt); fronts.step(info.dt); nobles.step(info.dt); gates.step(info.dt); wards.step(info.dt); watch.step(info.dt); camping.step(info.dt); perimeter.step(info.dt); } }),
    sim.registerSystem({
      name: 'wilds.hour', phase: 'hourly', order: 70,
      run: () => {
        nights.tick();
        fronts.tick();
        for (const [sid, f] of Object.entries(data().nobles?.by ?? {})) if (f.free !== undefined && !standing.toll(Number(sid))?.paid) standing.payToll(Number(sid));
        nights.sweep();
        things.sweep();
        const d = data();
        let gone = false;
        for (const k of Object.keys(d.picked)) if (sim.absDay - d.picked[Number(k)] > 6) { delete d.picked[Number(k)]; gone = true; }
        if (gone) touched();
      },
    }),
    sim.actions.register(provider),
    sim.events.on('skip', (e) => nights.onSkip(e)),
    sim.events.on('slain', (e) => {
      const v = state.persons.get(e.victim);
      if (v && e.x !== undefined && e.z !== undefined && e.victim !== state.run.playerId && (e.killer === state.run.playerId || sim.services.hero?.active())) things.layBody(e.victim, fullName(v), e.x, e.z);
    }),
    sim.events.on('beast-slain', (e) => {
      if (e.id === undefined) return;
      const pid = state.run.playerId;
      things.lay(e.kind, e.id, e.x, e.z, e.owner ?? 0);
      if (e.owner && (e.killer === pid || !!sim.services.hero?.save()?.retinue?.includes(e.killer))) theirs(e.kind, e.owner, pid);
    }),
    sim.events.on('gameOver', () => { roads.clear(); gates.clear(); wards.clear(); halls.clear(); watch.clear(); camping.clear(); perimeter.clear(); waters.clear(); raiders.clear(); guards.clear(); folk.clear(); tribes.clear(); fronts.clear(); nobles.clear(); }),
    sim.events.on('fightEnded', (r) => nobles.ended(r.winner)),
  ];

  // ---- the view: bushes with the world's props, wagons with the siege works, their teams with the animals ----
  const view = sim.view;
  type Sources = { worldProps?: () => readonly WorldPropView[]; worldPropsVersion?: () => number; siegeWorks?: () => readonly SiegeWorkDrawItem[] };
  const src = (view as unknown as { sources: Sources }).sources;
  const prevProps = src.worldProps, prevVer = src.worldPropsVersion, prevWorks = src.siegeWorks;
  const body = (): { x: number; z: number } => deps.player?.body() ?? { x: -1e6, z: -1e6 };
  view.setSource('worldProps', () => {
    const base = prevProps ? prevProps() : [];
    const b = body();
    const mine = things.draw(b.x, b.z), fires = [...camping.props(), ...nights.props(), ...tribes.props(), ...fronts.props()], ways = sim.services.below?.props() ?? [], straw = sim.services.hero?.props?.() ?? [];
    return mine.length || fires.length || ways.length || straw.length ? [...base, ...mine, ...fires, ...ways, ...straw] : base;
  });
  view.setSource('worldPropsVersion', () => { const b = body(); things.draw(b.x, b.z); camping.props(); nights.props(); tribes.props(); fronts.props(); return nights.version * 31 + fronts.version * 50021 + tribes.version * 1009 + (prevVer ? prevVer() : 0) * 100_003 + things.version * 997 + camping.version + (sim.services.below?.version() ?? 0) * 7919 + (sim.services.hero?.propsVersion?.() ?? 0) * 104_729; });
  view.setSource('siegeWorks', () => {
    const base = prevWorks ? prevWorks() : [];
    const mine = roads.wagons(), stand = yards.works();
    return mine.length || stand.length ? [...base, ...mine, ...stand] : base;
  });
  view.setSource('swimmers', () => (sim.services.below?.inside() ? [] : waters.view()));
  const prevAnimals = view.animals.bind(view);
  view.animals = () => { const base = prevAnimals(); const more = roads.teams(); return more.length ? [...base, ...more] : base; };

  const api: WildsRuntime = {
    near,
    carcasses: () => things.carcasses,
    parties: () => roads.parties.filter((p) => p.state !== 'lurk').map((p) => ({ id: p.id, kind: p.kind, label: p.label, x: p.spot.x, z: p.spot.z, from: p.way.from, to: p.way.to, robbed: p.robbed })),
    raise: (kind, tale) => roads.raise(kind as PartyKind, kind === 'gift' ? 0 : undefined, tale)?.id ?? 0,
    knock: (b, door) => halls.knock(b, door),
    seatOn: (id) => roads.seatOn(id),
    wreck: (at) => roads.wreck(at),
    meeting: () => sim.services.below?.meeting() ?? roads.meeting() ?? camping.meeting() ?? perimeter.meeting() ?? halls.meeting() ?? wards.meeting() ?? gates.meeting() ?? nobles.meeting(),
    answer: (id) => (sim.services.below?.meeting() ? sim.services.below.answer(id) : roads.meeting() ? roads.answer(id) : camping.meeting() ? camping.answer(id) : perimeter.meeting() ? perimeter.answer(id) : halls.meeting() ? halls.answer(id) : wards.meeting() ? wards.answer(id) : gates.meeting() ? gates.answer(id) : nobles.meeting() ? nobles.answer(id) : gates.answer(id)),
    gathered: () => data().gathered,
    cooked: () => camping.cooked(),
    fires: () => camping.own(),
    camp: (kind, ahead) => camping.raise(kind as CampKind, ahead)?.id ?? 0,
    camps: () => camping.camps,
    packs, tents,
    hearths: { holds: () => tribes.holds(), gather: (id) => tribes.gather(id), men: () => tribes.men(), broken: (id) => tribes.broken2(id), truce: (id) => tribes.truce(id), rouse: () => tribes.start() },
    roads, gates, wards, watch, things, camping, perimeter, chests, stalls, waters, raiders, nights, guards, folk, tribes, fronts, nobles,
    wars: () => fronts.wars(),
    assault: (home, foe, gate, done) => { const a = sim.world.settlements[home], b = sim.world.settlements[foe]; return !!a && !!b && fronts.begin(a, b, gate, done); },
    errand: () => nobles.errand(),
    served: () => nobles.served(),
    twoHouses: (sid) => !!nobles.houses(sid),
    wrong: (what) => guards.wrong(what),
    berth: () => nights.berth(),
    hush: (fn) => { hushes.push(fn); },
    dispose: () => { for (const off of offs.splice(0)) off(); roads.clear(); gates.clear(); watch.clear(); camping.clear(); perimeter.clear(); if (sim.services.wilds === api) sim.services.wilds = undefined; },
  };
  sim.services.wilds = api;
  return api;
}

/** What people on the road can tell: robbers hiding near, a war, how the next place stands with its smiths. */
function roadNews(sim: Simulation, at: { x: number; z: number }, seed: number): string {
  const w = sim.world;
  const out: string[] = [];
  const compass = (x: number, z: number): string => ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'][Math.round(((Math.atan2(x - at.x, z - at.z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
  let best: { label: string; d: number; x: number; z: number; level: number } | null = null;
  for (const s of sim.services.hero?.save()?.sites ?? []) {
    if (s.done || (s.kind !== 'camp' && s.kind !== 'rebels')) continue;
    const d = Math.hypot(s.x - at.x, s.z - at.z);
    if (d < 2600 && (!best || d < best.d)) best = { label: s.label, d, x: s.x, z: s.z, level: s.level };
  }
  if (best) out.push(`Keep your hand on your sword to the ${compass(best.x, best.z)}: ${best.label} lies half an hour off, and hard men in it.`);
  for (const war of sim.services.politics?.wars() ?? []) {
    const a = sim.state.houses.get(war.attackers[0])?.name, d = sim.state.houses.get(war.defenders[0])?.name;
    if (a && d) { out.push(`The ${a}s have gone to war with the ${d}s. There will be burnt thatch before it is done.`); break; }
  }
  const near = w.nearestSettlement(at.x, at.z);
  const st = sim.services.standing?.word(near.id);
  if (st) out.push(st === 'unknown' ? `They have not heard of you in ${near.name}. That can be a blessing.` : `They speak of you in ${near.name}. You are ${st} there.`);
  out.push(`${near.name} is the next place on this road. The ale is honest, and the watch goes round at dusk.`);
  return out[Math.abs(seed) % out.length];
}
