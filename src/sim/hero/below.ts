// Under the ground (docs/INTERIORS.md §Below): what is down there and what can be done about it. A dungeon lies under every castle that
// has a stone keep or a palace — a gaoler with a ring of keys, his men, people in the cells who will follow whoever lets them out, a
// vault of arms — and a sewer runs under the wall of every city, with a grating at either end and somebody living in the middle.
// The hero goes down of his own will, or is carried there (bound.ts): then his arms are in the guardroom and he is behind the bars.
//
// Sim only. The plans are pure data (assets/interiors/below.ts); the zone is told to be that place while he is in it (agents/zone.ts
// goBelow) and everything that walks and fights goes on as above ground.
import { drained } from './inside';
import { DUNGEON_DEPTH, SEWER_DEPTH, dungeonPlan, gapDoor, inLowWay, sewerPlan, SEWER_GRATING, vaultDoor } from '../../assets/interiors/below';
import type { InteriorPlan, PMark } from '../../assets/interiors/types';
import type { Loaded } from '../../agents/nav/interiors';
import { clamp, hash01 } from '../../core/math';
import type { AnimState, HeldItem, WorldPropView } from '../../core/view';
import type { ActionOption, ActionOutcome, ActionProvider, TargetRef } from '../actions';
import type { CareerId } from '../careers';
import { formatMoney } from '../money';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { fullName, NONE, type BuildingState, type Person, type PersonId } from '../state';
import type { BelowApi, CombatApi, WildThing } from '../wave3';
import type { PlayerApi } from '../../player/types';
import type { Meeting } from '../wilds/parties';
import * as B from './bound';
import { Bondage } from './bondage';
import { Cage } from './caged';
import { aliveRetinue, fieldArms, type HeroCore } from './campaign';
import { followers } from './company';
import { itemDef } from './catalog';
import { HEARS, lean, turnAt, type Turn, type TurnKind } from './turns';
import { rollItem } from './loot';
import type { ItemInst, LootSource, Rarity } from './types';

// ---------------------------------------------------------------------------------------------
// What is kept
// ---------------------------------------------------------------------------------------------

/** A dungeon he has been in. */
export interface Gaol {
  /** The day its cells were filled. */
  day: number;
  level: number;
  /** Who sits in each cell (0 = nobody), and what for. */
  held: PersonId[];
  crimes: number[];
  /** Cells unlocked, a bit each. */
  open: number;
  /** The gaoler first, then his men. */
  men: PersonId[];
  /** He has this dungeon's keys. */
  keys?: boolean;
  /** The guardroom's chest was turned out; the vault is open; its racks were gone through. */
  chest?: boolean; vault?: boolean; arms?: boolean;
  /** They have seen what he is: friends no longer. */
  roused?: boolean;
  /** The grating between the gallery and the low way behind the cells is out of its frame; the stones are out of the first cell's wall. */
  gap?: boolean; hole?: boolean;
}
/** What was taken from him under a castle and is there still: he came out without it. */
export interface Stash { sid: number; day: number; owes: number; kept: B.Kept }
export interface Sewer {
  /** The people who live in it, the first of them their chief. */
  men: PersonId[];
  day: number;
  /** The bars across it are open to him; they were paid (or talked round); their chest was emptied; he knows of it. */
  grate?: boolean; paid?: boolean; hoard?: boolean; known?: boolean;
}
export interface BelowSave {
  gaols: Record<number, Gaol>;
  sewers: Record<number, Sewer>;
  /** Where he is, while he is under the ground. */
  at?: { kind: 'dungeon' | 'sewer'; sid: number; bid: number };
  /** Taken prisoner (bound.ts). */
  bound?: B.Bound;
  /** People let out of cells so far; escapes made. */
  freed?: number; escapes?: number;
  /** What he left in a guardroom's chest, by building; the places whose ditch he knows a way in from. */
  stash?: Record<number, Stash>;
  ways?: number[];
}

/** What the module asks of the hero. */
export interface BelowHost extends HeroCore {
  lordOf(sid: number): PersonId;
  readonly rev: number;
  addItem(def: string, level: number, why: string, by?: ItemInst['by']): number;
  giveLoot(source: LootSource, level: number, why: string): void;
  equip(uid: number): { ok: boolean };
  recompute(): void;
  owned(): Set<string>;
  readonly deps: { zone?: unknown; player?: PlayerApi };
}

export interface BelowZone {
  nav: {
    interiors: { make2(id: number, b: BuildingState, plan: InteriorPlan, x: number, y: number, z: number, rot: number): Loaded; toWorld(l: Loaded, x: number, z: number, o: { x: number; z: number }): { x: number; z: number }; toLocal(l: Loaded, x: number, z: number, o: { x: number; z: number }): { x: number; z: number } };
    walkable(x: number, z: number): boolean; nearestWalkable(x: number, z: number, r: number, o: { x: number; z: number }): boolean;
    groundY(x: number, z: number): number; lineClear(x0: number, z0: number, x1: number, z1: number): boolean;
    doorOf(b: number): { x: number; z: number; yaw: number } | null;
  };
  doorBook?: { pass(b: number, door: number, hold?: number): void; forget?(b: number): void } | null;
  readonly below: Loaded | null;
  belowDoor: (p: PersonId, door: number) => boolean;
  goBelow(l: Loaded): void;
  comeUp(): void;
  agent(id: PersonId): { x: number; y: number; z: number; yaw: number } | null | undefined;
  summon(id: PersonId, x: number, z: number, yaw?: number, o?: { main?: HeldItem; off?: HeldItem; y?: number }): void;
  dismiss(id: PersonId): void;
  command(id: PersonId, o: { kind: 'follow'; leader: PersonId; distance?: number } | { kind: 'goto'; x: number; z: number; run?: boolean } | { kind: 'perform'; anim: AnimState; mainHand?: HeldItem; seconds: number } | { kind: 'resume' }): void;
  say(id: PersonId, text: string, seconds?: number): void;
}

// ---------------------------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------------------------

const DUNGEON_ID = 2_000_000, SEWER_ID = 3_000_000;
/** The things down there, and the ways to them. */
const BASE = 30_000_000_000, HEAD = BASE, WAY = BASE + 500_000_000, CAGE = BASE + 800_000_000, BOND = BASE + 900_000_000, GRATE = BASE + 1_000_000_000, INSIDE = BASE + 2_000_000_000;
export const T = { cell: 0, keys: 20, chest: 21, up: 22, drain: 23, arms: 24, vault: 25, stone: 26, belt: 27, call: 28, wall: 29, mouth: 30, street: 31, cross: 32, hoard: 33, grating: 34, bed: 35, crawl: 36, gap: 37, ditch: 38 } as const;
/** Days before the cells fill again. */
const REFILL = 9;
/** A thing can be used from here (m). */
const REACH = 1.9;
/** How far a keeper sees a man who walks; one behind his back is not seen beyond the second. */
const SIGHT = 9, BACK = 1.5;
/** Seconds of play a keeper needs to be sure. */
const SURE = 0.9;
/** How long the others take to come when they hear a fight (s). */
const HEARD = 4;
const TICK = 0.25;
/** Men who go down with him. */
const PARTY = 5;

/** What those in the cells are there for. */
export const CRIMES: ReadonlyArray<{ what: string; line: string }> = [
  { what: 'a hare', line: 'A hare. One hare. The forester counts them.' },
  { what: 'debt', line: 'I owe a man forty coins. He owes me sixty, but he is the one with the friends.' },
  { what: 'a song', line: 'I made a song about the steward. It was a good song. They can still sing it upstairs.' },
  { what: 'deserting', line: 'They wanted me to burn a barn. I went home instead.' },
  { what: 'the wrong side', line: 'I held a bridge for the wrong lord. Nobody told me he had sold it.' },
  { what: 'striking a bailiff', line: 'I hit the bailiff. I would like it known that I hit him twice.' },
  { what: 'nothing', line: 'Nothing. They took everyone on the road that day, and I was on the road.' },
  { what: 'a ransom', line: 'I was worth forty marks, once. My brother has the land now, and he has stopped answering.' },
  { what: 'poaching', line: 'I can put an arrow through a ring at sixty paces. That was the trouble.' },
  { what: 'a quarrel over dice', line: 'The gaoler plays with loaded dice. I said so. Here I am.' },
];

type Give = Partial<ActionOption> & Pick<ActionOption, 'id' | 'label'>;

const loc = { x: 0, z: 0 }, out2 = { x: 0, z: 0 };

export class Below {
  /** What he walks in now. */
  private l: Loaded | null = null;
  private plan: InteriorPlan | null = null;
  private t = 0;
  private clock = 0;
  private readonly things: WildThing[] = [];
  private readonly heads = new Map<number, { x: number; z: number; yaw: number } | null>();
  private readonly mouths = new Map<number, { out: { x: number; z: number; yaw: number }; inn: { x: number; z: number; yaw: number } } | null>();
  private drawn: WorldPropView[] = [];
  private drawnKey = '';
  private ver = 1;
  /** Seconds each keeper has had him in his eye; when the rest hear of it; where the one who walks is going. */
  private readonly eye = new Map<PersonId, number>();
  private alarmAt = Infinity;
  private beat = 0;
  private beatT = 0;
  private lastAt = { x: 0, z: 0, t: 0 };
  private fight = 0;
  private asked: 'rats' | null = null;
  private met = false;
  readonly bound: B.BoundScene;
  readonly bond = new Bondage(this);
  readonly cage = new Cage(this);

  constructor(readonly H: BelowHost, readonly sim: Simulation) { this.bound = new B.BoundScene(this); sim.stir = () => this.stir(); }

  // ---- access ----

  save(): BelowSave | null {
    const d = this.H.data();
    if (!d) return null;
    return d.below ??= { gaols: {}, sewers: {} };
  }
  get zone(): BelowZone | null { const z = this.H.deps.zone as BelowZone | undefined; return z && typeof z.goBelow === 'function' && z.nav?.interiors ? z : null; }
  get player(): PlayerApi | undefined { return this.H.deps.player; }
  get combat(): CombatApi | undefined { return this.sim.services.combat; }
  person(id: PersonId | undefined): Person | undefined { const p = id ? this.sim.state.persons.get(id) : undefined; return p && !p.death ? p : undefined; }
  get where(): BelowSave['at'] | undefined { return this.l ? this.H.data()?.below?.at : undefined; }
  gaol(): Gaol | null { const s = this.H.data()?.below; return s?.at?.kind === 'dungeon' ? s.gaols[s.at.bid] ?? null : null; }
  sewer(): Sewer | null { const s = this.H.data()?.below; return s?.at?.kind === 'sewer' ? s.sewers[s.at.sid] ?? null : null; }
  touch(): void { this.H.touch(); }
  mark(name: string): (PMark & { wx: number; wz: number; wy: number; wyaw: number }) | null {
    const m = this.plan?.marks?.[name];
    if (!m || !this.l) return null;
    this.zone!.nav.interiors.toWorld(this.l, m.x, m.z, out2);
    return { ...m, wx: out2.x, wz: out2.z, wy: this.l.y + m.y, wyaw: m.yaw + this.l.rot };
  }
  body(): { x: number; y: number; z: number; yaw: number } | null { return this.player?.body() ?? null; }
  fighting(id?: PersonId): boolean { return !!this.combat?.isFighting(id ?? this.sim.state.run.playerId); }

  // ---- the places ----

  /** The building of a settlement with a dungeon under it, or null. */
  dungeonOf(sid: number): BuildingState | null {
    const list = this.sim.state.buildingsAt.get(sid) ?? [];
    for (const k of ['palace', 'keep_stone'] as const) { const b = list.find((q) => q.kind === k && q.construction >= 1); if (b) return b; }
    return null;
  }
  /** A city with a wall has a sewer under it. */
  hasSewer(sid: number): boolean { return drained(this.sim.world.settlements[sid]); }

  /** Friends of the hero keep it: his own lord's men, or his. */
  friendly(sid: number): boolean {
    const d = this.H.data();
    if (!d) return false;
    if (d.below?.bound || d.below?.gaols[this.dungeonOf(sid)?.id ?? -1]?.roused || d.deserter) return false;
    return !this.H.foreignHouseOf(sid);
  }

  /** The stairhead in the castle's yard: a hatch of stone beside the hall's door. */
  head(b: BuildingState): { x: number; z: number; yaw: number } | null {
    const had = this.heads.get(b.id);
    if (had !== undefined) return had;
    const nav = this.zone?.nav, door = nav?.doorOf(b.id);
    if (!nav || !door) return null;
    let at: { x: number; z: number; yaw: number } | null = null;
    const fx = Math.sin(door.yaw), fz = Math.cos(door.yaw), sx = fz, sz = -fx;
    for (const f of [1.2, 2.6, 4.2, 6.5]) for (const s of [5.5, -5.5, 7.5, -7.5, 10, -10, 13, -13]) {
      if (at) break;
      const x = door.x + fx * f + sx * s, z = door.z + fz * f + sz * s;
      let ok = nav.walkable(x, z);
      for (let k = 0; ok && k < 8; k++) ok = nav.walkable(x + Math.sin(k * 0.785) * 1.5, z + Math.cos(k * 0.785) * 1.5);
      if (ok) at = { x, z, yaw: door.yaw };
    }
    this.heads.set(b.id, at);
    return at;
  }

  /** The two gratings of a city's sewer: one in the bank outside the wall, one in a street within. */
  gratings(sid: number): { out: { x: number; z: number; yaw: number }; inn: { x: number; z: number; yaw: number } } | null {
    const had = this.mouths.get(sid);
    if (had !== undefined) return had;
    const s = this.sim.world.settlements[sid], nav = this.zone?.nav, w = this.sim.world;
    if (!nav || !s?.walls || !this.hasSewer(sid)) return null;
    let best: { out: { x: number; z: number; yaw: number }; inn: { x: number; z: number; yaw: number } } | null = null, bs = Infinity;
    const gates = (this.sim.state.buildingsAt.get(sid) ?? []).filter((b) => b.kind === 'gatehouse');
    const dry = (x: number, z: number): boolean => w.waterSurfaceAt(x, z) === null && nav.walkable(x, z);
    const n = s.walls.length;
    for (let i = 0; i < n; i++) {
      const a = s.walls[i], b = s.walls[(i + 1) % n], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      if (len < 14) continue;
      let nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      if ((s.x - mx) * nx + (s.z - mz) * nz < 0) { nx = -nx; nz = -nz; }
      // well away from any gate, dry on both sides, and not up or down a cliff
      const gate = Math.min(...gates.map((g) => Math.hypot(g.x - mx, g.z - mz)), 999);
      if (gate < 45) continue;
      for (const [ro, ri] of [[34, 22], [44, 30], [26, 38]] as const) {
        const ox = mx - nx * ro, oz = mz - nz * ro, ix = mx + nx * ri, iz = mz + nz * ri;
        if (!dry(ox, oz)) continue;
        const inn = { x: ix, z: iz };
        if (!nav.walkable(ix, iz) && !nav.nearestWalkable(ix, iz, 14, inn)) continue;
        if (w.waterSurfaceAt(inn.x, inn.z) !== null) continue;
        const fall = Math.abs(w.heightAt(ox, oz) - w.heightAt(inn.x, inn.z));
        const score = fall * 3 + Math.abs(gate - 120) * 0.05 + hash01(sid, i, 91) * 12;
        if (score < bs) { bs = score; best = { out: { x: ox, z: oz, yaw: Math.atan2(-nx, -nz) }, inn: { ...inn, yaw: Math.atan2(nx, nz) } }; }
        break;
      }
    }
    this.mouths.set(sid, best);
    return best;
  }

  // ---------------------------------------------------------------------------------------------
  // Down and up
  // ---------------------------------------------------------------------------------------------

  enter(kind: 'dungeon' | 'sewer', sid: number, at?: string): { ok: boolean; reason?: string } {
    const Z = this.zone, P = this.player, S = this.save(), w = this.sim.world, s = w.settlements[sid];
    if (!Z || !P || !S || !s) return { ok: false, reason: 'There is no way down here.' };
    const captive = !!S.bound;
    if (this.fighting() && !captive) return { ok: false, reason: 'Not with a blade at your back.' };
    const host = kind === 'dungeon' ? this.dungeonOf(sid) : (this.sim.state.buildingsAt.get(sid) ?? [])[0];
    const mouths = kind === 'sewer' ? this.gratings(sid) : null;
    if (!host || (kind === 'sewer' && !mouths)) return { ok: false, reason: 'There is nothing under here.' };
    if (P.mounted?.()) P.dismount?.();
    // those who go with him are near him now (above, or in the place he comes from)
    const party = captive ? [] : this.party();
    // the fights of others are not his business down there
    if (!this.l) this.leaveFights();
    const plan = kind === 'dungeon' ? dungeonPlan(host.kind === 'palace') : sewerPlan();
    const x = kind === 'dungeon' ? host.x : (mouths!.out.x + mouths!.inn.x) / 2, z = kind === 'dungeon' ? host.z : (mouths!.out.z + mouths!.inn.z) / 2;
    const rot = kind === 'dungeon' ? 0 : Math.atan2(mouths!.inn.x - mouths!.out.x, mouths!.inn.z - mouths!.out.z);
    const y = w.heightAt(x, z) - (kind === 'dungeon' ? DUNGEON_DEPTH : SEWER_DEPTH);
    const l = Z.nav.interiors.make2(kind === 'dungeon' ? DUNGEON_ID + host.id : SEWER_ID + sid, host, plan, x, y, z, rot);
    S.at = { kind, sid, bid: kind === 'dungeon' ? host.id : -1 };
    this.go(l, plan);
    Z.goBelow(l);
    if (kind === 'dungeon') this.stock(S, host, sid); else this.stockSewer(S, sid);
    const m = this.mark(at ?? (kind === 'dungeon' ? 'up' : 'mouth')) ?? this.mark(kind === 'dungeon' ? 'up' : 'mouth')!;
    // (at the stairhead he has the door behind him and the flight before him)
    P.placeAt(m.wx, m.wz, m.wyaw + (m.y > 1 ? Math.PI : 0), m.wy);
    this.people();
    this.bring(party, m);
    this.touch();
    return { ok: true };
  }

  private go(l: Loaded | null, plan: InteriorPlan | null): void {
    this.l = l; this.plan = plan;
    this.eye.clear(); this.alarmAt = Infinity; this.fight = 0; this.beat = 0; this.beatT = 0; this.asked = null; this.met = false;
    this.lastAt.t = 0;
    this.turn = null; this.away.clear(); this.naps.clear(); this.settling.clear(); this.leaving.clear(); this.wokeBy = null;
    this.bound.entered();
  }

  /** A save made down there, or a new zone: he is put back where he was. */
  private resume(): void {
    const S = this.H.data()?.below, at = S?.at, b = this.body(), P = this.player;
    if (!S || !at || !b || !P || !this.zone) return;
    const r = this.enter(at.kind, at.sid, S.bound && !S.bound.loose ? `bed${S.bound.cell}` : at.kind === 'dungeon' ? 'foot' : 'mouth');
    if (!r.ok) { delete S.at; this.touch(); }
  }

  /** Up into the air: by the stair, the drain, or either end of the sewer. */
  leave(by: 'up' | 'drain' | 'mouth' | 'street' | 'ditch' = 'up', bare = false): boolean {
    const S = this.save(), Z = this.zone, P = this.player, at = S?.at;
    if (!S || !Z || !P || !at || !this.l) return false;
    const party = this.party();
    let to: { x: number; z: number; yaw: number } | null = null;
    const s = this.sim.world.settlements[at.sid];
    if (at.kind === 'sewer') { const g = this.gratings(at.sid); to = by === 'street' ? g?.inn ?? null : g?.out ?? null; }
    else if (by === 'up') { const b = this.sim.state.buildings.get(at.bid); to = b ? this.head(b) : null; }
    this.forget(S, at);
    delete S.at;
    this.go(null, null);
    Z.comeUp();
    if (!to) to = this.ditch(at.sid) ?? { x: s.x + 8, z: s.z + 8, yaw: 0 };
    if (by === 'ditch' && !S.ways?.includes(at.sid)) S.ways = [...(S.ways ?? []), at.sid];
    const x = to.x + Math.sin(to.yaw) * 2.2, z = to.z + Math.cos(to.yaw) * 2.2;
    const o = { x, z };
    if (!Z.nav.walkable(x, z)) Z.nav.nearestWalkable(x, z, 12, o);
    P.placeAt(o.x, o.z, to.yaw);
    party.forEach((id, i) => {
      const a = to!.yaw + Math.PI + (i - party.length / 2) * 0.5, q = { x: o.x + Math.sin(a) * 2, z: o.z + Math.cos(a) * 2 };
      if (!Z.nav.walkable(q.x, q.z)) Z.nav.nearestWalkable(q.x, q.z, 8, q);
      const p = this.person(id);
      if (p?.flags.cell) { delete p.flags.cell; this.sim.state.touch(p); } // (dressed and armed by the time they are out)
      if (p) { const arms = fieldArms(p); Z.summon(id, q.x, q.z, to!.yaw, arms); Z.command(id, { kind: 'follow', leader: this.H.me()!.id, distance: 2.5 + (i % 4) * 1.1 }); }
    });
    this.bound.left(at.sid, bare);
    this.touch();
    return true;
  }

  /** Where a castle's old drain comes out: in the ditch, well beyond its last wall. */
  private readonly ditches = new Map<number, { x: number; z: number; yaw: number } | null>();
  private ditch(sid: number): { x: number; z: number; yaw: number } | null {
    const had = this.ditches.get(sid), Z = this.zone, s = this.sim.world.settlements[sid];
    if (had !== undefined) return had;
    if (!Z || !s || Z.below) return null;
    const a = hash01(sid, 3, 17) * 6.28;
    let to: { x: number; z: number; yaw: number } | null = null;
    for (let k = 0; k < 16 && !to; k++) {
      const x = s.x + Math.sin(a + k * 0.39) * (s.radius + 38), z = s.z + Math.cos(a + k * 0.39) * (s.radius + 38);
      if (Z.nav.walkable(x, z) && this.sim.world.waterSurfaceAt(x, z) === null) to = { x, z, yaw: a + k * 0.39 };
    }
    this.ditches.set(sid, to);
    return to;
  }

  /** In the low way behind the cells. */
  inLow(): boolean {
    const b = this.body(), Z = this.zone;
    if (!b || !Z || !this.l || !this.plan) return false;
    Z.nav.interiors.toLocal(this.l, b.x, b.z, loc);
    return inLowWay(this.plan, loc.x, loc.z);
  }

  /** The keepers of a dungeon he has left are not kept in mind; its prisoners are, for some days. */
  private forget(S: BelowSave, at: NonNullable<BelowSave['at']>): void {
    void at;
    const ids = Object.keys(S.gaols).map(Number).sort((a, b) => S.gaols[a].day - S.gaols[b].day);
    while (ids.length > 3) { const id = ids.shift()!; this.empty(S.gaols[id]); delete S.gaols[id]; }
  }
  private empty(g: { men: PersonId[]; held?: PersonId[] }): void {
    const mine = new Set(this.H.data()?.retinue ?? []);
    for (const id of [...g.men, ...(g.held ?? [])]) {
      const p = this.sim.state.persons.get(id);
      if (p && p.flags.camp && !p.death && !mine.has(id) && !this.fighting(id)) this.sim.state.forgetPerson(p);
    }
  }

  /** A dungeon as if he had never been in it. */
  fresh(bid: number): void { const S = this.save(); if (S?.gaols[bid]) { this.empty(S.gaols[bid]); delete S.gaols[bid]; } }

  private leaveFights(): void {
    const me = this.sim.state.run.playerId, f = this.combat?.fightOf?.(me) ?? 0;
    if (f) this.combat?.disperse?.(f);
  }

  /** His men who stand near enough to come along. */
  private party(): PersonId[] {
    const b = this.body(), d = this.H.data(), Z = this.zone;
    if (!b || !d || !Z) return [];
    const near = (id: PersonId): boolean => { const a = Z.agent(id); return !!a && Math.hypot(a.x - b.x, a.z - b.z) < 16; };
    const all = [...followers(this.H, aliveRetinue(this.H)).map((p) => p.id), ...(this.l ? [] : this.tale())];
    return [...new Set(all)].filter((id) => near(id) && !this.fighting(id)).slice(0, this.l ? 12 : PARTY);
  }
  /** The tale's people at his heels. */
  tale: () => PersonId[] = () => [];
  private bring(party: PersonId[], m: { wx: number; wz: number; wy: number; wyaw: number }): void {
    const Z = this.zone!, me = this.H.me();
    party.forEach((id, i) => {
      const p = this.person(id);
      if (!p || !me) return;
      const a = m.wyaw + Math.PI + (i - (party.length - 1) / 2) * 0.7, q = { x: m.wx + Math.sin(a) * 1.1, z: m.wz + Math.cos(a) * 1.1 };
      if (!Z.nav.walkable(q.x, q.z)) { q.x = m.wx; q.z = m.wz; Z.nav.nearestWalkable(q.x + 0.4 * (i + 1), q.z, 6, q); }
      Z.summon(id, q.x, q.z, m.wyaw, { ...fieldArms(p), y: Z.nav.groundY(q.x, q.z) });
      Z.command(id, { kind: 'follow', leader: me.id, distance: 1.8 + (i % 3) * 1.1 });
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Who is down there
  // ---------------------------------------------------------------------------------------------

  make(sid: number, career: CareerId, level: number, tier: number, first?: string): Person {
    const st = this.sim.state, s = this.sim.world.settlements[sid], rng = this.sim.rng('hero.below');
    const p = createPerson(st, rng, {
      culture: s.culture, sex: 'm', age: rng.range(20, 50), day: this.H.day, settlement: sid, settlementName: s.name, house: NONE, career, stage: career === 'knight' ? 2 : 1,
      tier: tier as Person['rankTier'], estate: 'free',
    });
    p.flags.camp = true;
    if (first) p.first = first;
    p.lvl = Math.max(1, Math.round(level));
    p.skills.melee = Math.max(p.skills.melee, 900 + 240 * level);
    if (career === 'archer') { p.inventory.shortbow = 1; p.skills.archery = Math.max(p.skills.archery, 2200); }
    st.touch(p);
    return p;
  }

  private stock(S: BelowSave, host: BuildingState, sid: number): void {
    const s = this.sim.world.settlements[sid], great = host.kind === 'palace', had = S.gaols[host.id], bound = S.bound?.bid === host.id ? S.bound : undefined;
    if (had && (this.H.day - had.day < REFILL || (bound && had.men.some((id) => this.person(id))))) {
      // keepers who were put down in the days since have been replaced; the cells he opened stay open
      had.held = had.held.map((id) => (this.person(id) ? id : 0));
      return;
    }
    if (had) this.empty(had);
    const rng = this.sim.rng('hero.below'), n = great ? 6 : 3, level = clamp(Math.min(this.H.levelAt(s.x, s.z), this.cap(sid)), 1, 40);
    const g: Gaol = { day: this.H.day, level, held: [], crimes: [], open: 0, men: [] };
    const kinds: CareerId[] = great ? ['soldier', 'archer', 'man_at_arms', 'soldier', 'knight', 'man_at_arms'] : ['soldier', 'archer', 'man_at_arms'];
    // the first cell is the one with the loose stone in it: it is kept for him, should it ever come to that
    for (let i = 0; i < n; i++) {
      if (i === 0 && (bound || rng.chance(0.5))) { g.held.push(0); g.crimes.push(0); continue; }
      const c = kinds[(i + rng.int(0, kinds.length - 1)) % kinds.length], k = c === 'knight' ? 4 : c === 'man_at_arms' ? 3 : 2;
      g.held.push(this.make(sid, c, clamp(level - 1 + (c === 'knight' ? 2 : 0) + rng.int(-1, 1), 1, 40), k).id);
      this.person(g.held[i])!.flags.cell = true;
      g.crimes.push(c === 'knight' ? 7 : c === 'archer' ? 8 : [0, 1, 2, 3, 4, 5, 6, 9][rng.int(0, 7)]);
    }
    g.men.push(this.gaoler(sid, level).id);
    for (let i = 0; i < (great ? 3 : 1); i++) g.men.push(this.make(sid, 'soldier', level - (i ? 1 : 0), 2).id);
    S.gaols[host.id] = g;
  }

  /** The man with the keys: an apron and a mace, no mail, no shield. A prisoner with his bare hands must be able to beat him. */
  private gaoler(sid: number, level: number): Person {
    const p = this.make(sid, 'man_at_arms', level - 1, 3);
    p.flags.gaoler = true;
    p.inventory.mace = 1;
    return p;
  }

  private stockSewer(S: BelowSave, sid: number): void {
    const s = this.sim.world.settlements[sid], had = S.sewers[sid];
    if (had && this.H.day - had.day < REFILL) return;
    if (had) this.empty(had);
    const level = clamp(Math.min(this.H.levelAt(s.x, s.z), this.cap(sid)) - 1, 1, 40), q: Sewer = { men: [], day: this.H.day, known: true, grate: had?.grate };
    for (let i = 0; i < 3; i++) q.men.push(this.make(sid, 'outlaw', level + (i ? 0 : 2), 1).id);
    S.sewers[sid] = q;
  }

  /** Puts everybody in his place (on the way in, and when he wakes there). */
  people(): void {
    const Z = this.zone, g = this.gaol(), q = this.sewer();
    if (!Z) return;
    const put = (id: PersonId, mark: string, main: HeldItem, off: HeldItem = 'none'): void => {
      const m = this.mark(mark);
      if (m && this.person(id)) Z.summon(id, m.wx, m.wz, m.wyaw, { main, off, y: m.wy });
    };
    if (g) {
      Z.belowDoor = (p, door) => this.opens(p, door);
      g.held.forEach((id, i) => {
        if (!id || !this.person(id) || g.open & (1 << i)) return;
        put(id, hash01(id, 1, 5) < 0.5 ? `cell${i}` : `bars${i}`, 'none');
        Z.command(id, { kind: 'perform', anim: hash01(id, 2, 5) < 0.4 ? 'kneel' : 'idle', seconds: 1e7 });
      });
      const posts = ['table', 'guard2', 'post', 'table2'];
      g.men.forEach((id, i) => {
        const p = this.person(id);
        if (!p || p.health.hp < 0.15) return;
        put(id, posts[i] ?? 'guard1', i === 0 ? 'mace' : i === 1 ? 'spear' : 'sword', i === 1 ? 'none' : i === 2 ? 'shield_round' : 'none');
        if (i === 0 || i === 3) Z.command(id, { kind: 'perform', anim: 'sit', seconds: 1e7 });
        else if (i !== 1) Z.command(id, { kind: 'perform', anim: 'idle', mainHand: 'sword', seconds: 1e7 });
      });
    } else if (q) {
      Z.belowDoor = (p, door) => this.opens(p, door);
      q.men.forEach((id, i) => {
        const p = this.person(id);
        if (!p || p.health.hp < 0.15) return;
        put(id, `camp${i}`, i === 0 ? 'war_axe' : i === 1 ? 'dagger' : 'spear');
        Z.command(id, { kind: 'perform', anim: i === 0 ? 'sit' : i === 1 ? 'sit' : 'idle', seconds: 1e7 });
      });
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Locks
  // ---------------------------------------------------------------------------------------------

  /** Does this door open to this body? */
  private opens(p: PersonId, door: number): boolean {
    const g = this.gaol();
    if (g?.men.includes(p)) return door === (this.plan ? gapDoor(this.plan) : -1) ? !!g.gap : this.bound.visiting() === door || (door < g.held.length ? !!(g.open & (1 << door)) : !!this.plan && door === vaultDoor(this.plan) && !!(g.vault || g.keys));
    return this.barred(door) === '';
  }

  barred(door: number): string {
    if (!this.plan) return '';
    if (this.where?.kind === 'sewer') return door === SEWER_GRATING && !this.sewer()?.grate ? 'The bars are locked. Somebody down here has the key.' : '';
    const g = this.gaol();
    if (!g) return '';
    if (door < g.held.length) {
      if (g.open & (1 << door)) return '';
      return g.keys ? `Locked. You have the key: turn it.` : 'Locked. The gaoler has the keys.';
    }
    if (door === gapDoor(this.plan)) return g.gap ? '' : 'An iron grating, rusted into its frame. There is a draught through it.';
    if (door === this.plan.main) return 'The stairhead. Go up when you are ready.';
    if (door === vaultDoor(this.plan)) return g.vault || g.keys ? '' : 'The armory. Oak and iron, and a lock as big as your hand.';
    return '';
  }

  /** The ring of keys is his. */
  takeKeys(how: string): void {
    const g = this.gaol();
    if (!g || g.keys) return;
    g.keys = true;
    this.H.notify('quest', how);
    this.touch();
  }

  /** A cell is opened: whoever sits in it gets up and is his man. */
  free(i: number, how: 'key' | 'force' | 'pick' | 'fine' = 'key'): ActionOutcome {
    const g = this.gaol(), Z = this.zone, d = this.H.data(), me = this.H.me();
    if (!g || !Z || !d || !me || !this.l) return { ok: false };
    g.open |= 1 << i;
    Z.doorBook?.pass(this.l.id, i, 6);
    const p = this.person(g.held[i]);
    if (!p) { this.touch(); return { ok: true, message: 'The door swings open on nobody.' }; }
    g.held[i] = 0;
    d.retinue = [...(d.retinue ?? []), p.id];
    const S = this.save()!;
    S.freed = (S.freed ?? 0) + 1;
    p.health.hp = Math.max(p.health.hp, 0.8);
    this.sim.state.touch(p);
    Z.command(p.id, { kind: 'follow', leader: me.id, distance: 1.8 + (i % 3) });
    Z.say(p.id, how === 'fine' ? 'Paid for? Me? Then I had better be worth it.' : (['I had stopped counting. Give me something to hit with.', 'Whoever you are, I am with you.', 'God keep you. Which way?', 'My arm still works. It is yours.'] as const)[p.id % 4], 5);
    this.H.gainXp(14 + g.level * 3, 'a prisoner freed');
    if (how !== 'fine') this.sim.services.standing?.change(this.where!.sid, -3, 'you emptied their cells');
    this.touch();
    return { ok: true, message: `${fullName(p)}, ${JOB[p.career] ?? 'a prisoner'}, held for ${CRIMES[g.crimes[i]]?.what ?? 'nothing'}, follows you now. He asks no price, only his keep.` };
  }

  // ---------------------------------------------------------------------------------------------
  // The keepers
  // ---------------------------------------------------------------------------------------------

  /** Those of them who can still stand. */
  keepers(): PersonId[] { return (this.gaol()?.men ?? this.sewer()?.men ?? []).filter((id) => { const p = this.person(id); return !!p && p.health.hp > 0.12 && !!this.zone?.agent(id); }); }
  /** He is behind his bars: nobody minds him. */
  private caged(): boolean { const b = this.H.data()?.below?.bound; return !!b && !b.loose; }

  /** They come at him: the one who saw him and whoever is by, the rest when they have heard. */
  rouse(first: PersonId, line: string, all = false): void {
    const g = this.gaol(), C = this.combat, me = this.sim.state.run.playerId, Z = this.zone, b = this.body();
    if (!C || !Z || !b) return;
    if (g) g.roused = true;
    this.naps.clear(); this.settling.clear();
    const f = Z.agent(first);
    const men = this.keepers().filter((id) => !this.fighting(id) && (id === first || all || (f && Math.hypot((Z.agent(id)?.x ?? 1e9) - f.x, (Z.agent(id)?.z ?? 1e9) - f.z) < 5)));
    if (!men.length) return;
    Z.say(first, line, 3);
    const side = [me, ...this.present()].filter((id) => !this.fighting(id));
    if (this.fighting(me)) { const ally = this.keepers().find((id) => this.fighting(id)); if (ally) for (const id of men) C.joinAlly?.(id, ally); }
    else if (side.includes(me)) this.fight = C.engage([{ faction: 'player', people: side }, { faction: g ? 'keepers' : 'bandits', people: men }], { at: { x: b.x, z: b.z }, reason: 'below', yieldAllowed: false });
    this.alarmAt = this.clock + HEARD;
    this.touch();
  }
  /** The others will hear of it in so many seconds. */
  hear(seconds: number): void { this.alarmAt = this.clock + seconds; }
  /** How hard the place may be for him, whatever the country would call for (stroke.ts). */
  cap: (sid: number) => number = () => 40;
  /** Somebody in every cell but the first: his own lord's people, most of them, and glad to see him. */
  crowd(): void {
    const g = this.gaol(), at = this.where, Z = this.zone;
    if (!g || !at || !Z) return;
    const rng = this.sim.rng('hero.below'), kinds: CareerId[] = ['man_at_arms', 'archer', 'soldier', 'knight', 'soldier'];
    for (let i = 1; i < g.held.length; i++) {
      if (this.person(g.held[i]) || g.open & (1 << i)) continue;
      const c = kinds[(i - 1) % kinds.length], p = this.make(at.sid, c, clamp(g.level - 1 + (c === 'knight' ? 1 : 0), 1, 40), c === 'knight' ? 4 : 3), m = this.mark(`bars${i}`);
      p.flags.cell = true;
      g.held[i] = p.id; g.crimes[i] = [4, 8, 3, 7, rng.int(0, 6)][(i - 1) % 5];
      if (m) { Z.summon(p.id, m.wx, m.wz, m.wyaw, { main: 'none', off: 'none', y: m.wy }); Z.command(p.id, { kind: 'perform', anim: 'idle', seconds: 1e7 }); }
    }
    this.touch();
  }
  private onward(what: 'cross' | 'cells' | 'arms' | 'up'): { x: number; z: number; label: string } | null {
    const g = this.gaol(), at = (name: string, label: string): { x: number; z: number; label: string } | null => { const m = this.mark(name); return m ? { x: m.wx, z: m.wz, label } : null; };
    if (what === 'cross') return at('cross', 'The drain in the roof');
    if (what === 'arms') return at('arms', 'The armory');
    if (what === 'up') return at('up', 'The stair');
    if (!g) return null;
    if (!g.keys) { const a = this.person(g.men[0]) ? this.zone?.agent(g.men[0]) : null; return a ? { x: a.x, z: a.z, label: 'The gaoler, and his keys' } : at('table', 'The gaoler\'s keys'); }
    const i = g.held.findIndex((id, k) => !!this.person(id) && !(g.open & (1 << k)));
    return i >= 0 ? at(`bars${i}`, 'A locked cell') : null;
  }
  /** Those still behind bars. */
  heldLeft(): number { const g = this.gaol(); return g ? g.held.filter((id, i) => !!this.person(id) && !(g.open & (1 << i))).length : 0; }
  /** More of the guard come down from the castle, and at him. */
  relief(n: number): void {
    const g = this.gaol(), at = this.where, Z = this.zone, m = this.mark('foot') ?? this.mark('up');
    if (!g || !at || !Z || !m) return;
    const men: PersonId[] = [], o = { x: 0, z: 0 };
    for (let i = 0; i < n; i++) {
      const p = this.make(at.sid, i ? 'soldier' : 'man_at_arms', g.level - (i ? 3 : 1), i ? 2 : 3);
      o.x = m.wx + Math.sin(i * 2.1) * 1.1; o.z = m.wz + Math.cos(i * 2.1) * 1.1;
      if (!Z.nav.walkable(o.x, o.z)) { o.x = m.wx; o.z = m.wz; }
      Z.summon(p.id, o.x, o.z, m.wyaw, { main: i ? 'spear' : 'sword', off: i ? 'none' : 'shield_heater', y: Z.nav.groundY(o.x, o.z) });
      men.push(p.id);
    }
    g.men.push(...men);
    this.rouse(men[0], 'Down there! They have the armory! Take them!', true);
  }
  /** As many keepers as before, the fallen replaced. */
  replace(men: readonly PersonId[], sid: number, level: number): PersonId[] {
    return men.map((id, i) => (this.person(id) ? id : i ? this.make(sid, 'soldier', level - (i > 1 ? 1 : 0), 2).id : this.gaoler(sid, level).id));
  }

  /** His own people who are down here with him. */
  present(): PersonId[] {
    const d = this.H.data(), Z = this.zone;
    if (!d || !Z) return [];
    return [...(d.retinue ?? []), ...(d.company?.men ?? []), ...this.tale()].filter((id) => !!Z.agent(id) && !!this.person(id));
  }

  private watch(dt: number): void {
    const g = this.gaol(), Z = this.zone!, b = this.body(), me = this.H.me();
    if (!g || !b || !me) return;
    const sid = this.where!.sid, open = !this.friendly(sid), caged = this.caged();
    this.rota(g, dt);
    // the one who walks: up the gallery and down it
    const walker = g.men[1];
    const wa = this.person(walker) && !this.fighting(walker) && !this.away.has(walker) && !this.leaving.has(walker) && !this.settling.has(walker) && this.turn?.kind !== 'dice' ? Z.agent(walker) : null;
    if (wa) {
      const to = this.mark(this.beat % 2 ? 'beat0' : 'beat1')!;
      this.beatT -= dt;
      if (Math.hypot(wa.x - to.wx, wa.z - to.wz) < 1.4 && this.beatT <= 0) { this.beat++; this.beatT = 3 + (this.beat % 3); Z.command(walker, { kind: 'perform', anim: 'idle', mainHand: 'spear', seconds: 3 }); }
      else if (this.beatT <= 0) { Z.command(walker, { kind: 'goto', x: to.wx, z: to.wz }); this.beatT = 9; }
    }
    // what they see of him
    const v = this.lastAt.t > 0 ? Math.hypot(b.x - this.lastAt.x, b.z - this.lastAt.z) / Math.max(0.05, this.clock - this.lastAt.t) : 0;
    this.lastAt = { x: b.x, z: b.z, t: this.clock };
    if (!open || caged) { this.eye.clear(); return; }
    const hidden = 1 - Math.min(0.6, me.might?.stealth ?? 0), far = SIGHT * hidden * (v > 3.2 ? 1.45 : v > 1.9 ? 1 : v > 0.2 ? 0.72 : 0.55);
    for (const id of this.keepers()) {
      if (this.fighting(id) || this.sleeps(id)) continue;
      const a = Z.agent(id)!, dx = b.x - a.x, dz = b.z - a.z, dist = Math.hypot(dx, dz);
      const turn = Math.abs(((Math.atan2(dx, dz) - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const sees = dist < BACK || (dist < far && turn < 1.45) || (dist < far * 0.45 && v > 2.4);
      const was = this.eye.get(id) ?? 0;
      const now = sees && Z.nav.lineClear(a.x, a.z, b.x, b.z) ? was + dt * (dist < 3 ? 2 : 1) : Math.max(0, was - dt * 0.5);
      this.eye.set(id, now);
      if (was < SURE * 0.45 && now >= SURE * 0.45) Z.say(id, 'Who is there?', 2);
      if (now >= SURE) { this.eye.clear(); this.rouse(id, this.H.data()?.below?.bound ? 'He is out! He is out of his cell!' : 'Here! Somebody is in the cells!'); return; }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // The turns of the watch (turns.ts): only where he is a prisoner, or has come back for what he left
  // ---------------------------------------------------------------------------------------------

  turn: Turn | null = null;
  private readonly away = new Set<PersonId>();
  private readonly naps = new Set<PersonId>();
  /** On their way to a place where they will sit or stand; on their way up the stair. */
  private readonly settling = new Map<PersonId, { mark: string; anim: AnimState; main: HeldItem; until: number }>();
  private readonly leaving = new Map<PersonId, number>();
  private wokeBy: TurnKind | null = null;
  private laidAt = -1;
  private seenDay = 0;

  /** Asleep at his post, by himself or by a trick. */
  sleeps(id: PersonId): boolean { return this.naps.has(id) || this.bound.dozing(id); }
  stash(): Stash | null { const S = this.H.data()?.below; return S?.at?.kind === 'dungeon' ? S.stash?.[S.at.bid] ?? null : null; }
  /** What the turn is now, had they not been given something else to think about. */
  now(): Turn | null { const at = this.where; return at?.kind === 'dungeon' && !this.gaol()?.roused && (this.H.data()?.below?.bound || this.stash()) ? turnAt(at.bid, this.H.day) : null; }

  private rota(g: Gaol, dt: number): void {
    void dt;
    const Z = this.zone!, day = this.H.day, jumped = Math.abs(day - this.seenDay) > 0.015;
    this.seenDay = day;
    for (const [id, until] of this.leaving) {
      const a = Z.agent(id), m = this.mark('foot')!;
      if (a && Math.hypot(a.x - m.wx, a.z - m.wz) > 1.3 && this.clock < until) continue;
      this.leaving.delete(id); this.away.add(id); Z.dismiss(id);
    }
    for (const [id, s] of this.settling) {
      const a = Z.agent(id), m = this.mark(s.mark)!;
      if (!a) { this.settling.delete(id); continue; }
      if (Math.hypot(a.x - m.wx, a.z - m.wz) > 0.95 && this.clock < s.until) continue;
      this.settling.delete(id);
      Z.command(id, { kind: 'perform', anim: s.anim, ...(s.main === 'none' ? {} : { mainHand: s.main }), seconds: 1e7 });
    }
    if (this.fighting()) return;
    const t = this.now();
    if (!t) {
      // (roused, they are all down here again)
      if (this.turn && g.roused) { this.turn = null; this.naps.clear(); for (const id of [...this.away]) this.back(g, id, false); }
      return;
    }
    if (this.turn?.n === t.n) return;
    const first = !this.turn, was = this.turn?.kind;
    this.turn = t;
    this.changeOver(g, t.kind, first || jumped);
    if (this.H.data()?.below?.bound && !this.H.data()!.below!.bound!.got && (!first || jumped) && was !== t.kind) this.H.notify('info', this.bound.pick(`hears${t.kind}`, HEARS[t.kind]));
  }

  private static readonly POSTS: ReadonlyArray<readonly [string, AnimState, HeldItem]> = [['table', 'sit', 'none'], ['guard2', 'idle', 'spear'], ['post', 'idle', 'sword'], ['table2', 'sit', 'none']];
  private to(id: PersonId, mark: string, anim: AnimState, main: HeldItem, snap: boolean): void {
    const m = this.mark(mark), Z = this.zone!;
    if (!m) return;
    if (snap || !Z.agent(id)) { Z.summon(id, m.wx, m.wz, m.wyaw, { main: main === 'none' ? 'mace' : main, off: 'none', y: m.wy }); Z.command(id, { kind: 'perform', anim, ...(main === 'none' ? {} : { mainHand: main }), seconds: 1e7 }); return; }
    Z.command(id, { kind: 'goto', x: m.wx, z: m.wz });
    this.settling.set(id, { mark, anim, main, until: this.clock + 16 });
  }
  private back(g: Gaol, id: PersonId, snap: boolean): void {
    const i = g.men.indexOf(id), Z = this.zone!, [mark, anim, main] = Below.POSTS[i] ?? Below.POSTS[2], f = this.mark('foot');
    this.away.delete(id); this.leaving.delete(id);
    if (!this.person(id) || !f) return;
    if (!Z.agent(id) && !snap) Z.summon(id, f.wx, f.wz, f.wyaw, { main: main === 'none' ? 'mace' : main, off: 'none', y: f.wy });
    this.to(id, mark, anim, main, snap);
  }

  /** The watch changes: who goes up, who sits down, who shuts his eyes. */
  private changeOver(g: Gaol, kind: TurnKind, snap: boolean): void {
    const Z = this.zone!, ok = (id: PersonId | undefined): id is PersonId => { const p = this.person(id); return !!p && p.health.hp > 0.12; };
    const [boss, walker, third, fourth] = g.men;
    this.naps.clear();
    this.bound.wakes(kind === 'near');
    const up = kind === 'thin' || kind === 'feast' ? [walker, third] : kind === 'near' ? [walker] : [];
    for (const id of g.men) {
      if (!ok(id)) continue;
      if (up.includes(id)) {
        if (this.away.has(id) || this.leaving.has(id)) continue;
        this.settling.delete(id);
        if (snap || !Z.agent(id)) { this.away.add(id); Z.dismiss(id); } else { const m = this.mark('foot')!; Z.command(id, { kind: 'goto', x: m.wx, z: m.wz }); this.leaving.set(id, this.clock + 14); }
      } else if (this.away.has(id) || this.leaving.has(id) || !Z.agent(id)) this.back(g, id, snap);
      else if (snap && id !== walker) this.back(g, id, true);
      else if (id === third && !snap && kind !== 'dice') this.back(g, id, false);
    }
    if (kind === 'dice') {
      if (ok(walker)) this.to(walker, 'guard0', 'idle', 'none', snap);
      if (ok(third)) this.to(third, 'fire', 'idle', 'none', snap);
    }
    if (kind === 'doze' || kind === 'feast') for (const id of [boss, fourth]) if (ok(id)) this.naps.add(id);
    if (kind === 'near' && ok(boss)) this.bound.settle(snap);
  }

  /** Something down there that would wake a man who listens in his sleep (Simulation.stir): the watch has thinned. */
  private stir(): boolean {
    const at = this.where, r = this.H.data()?.below?.bound;
    if (!at || at.kind !== 'dungeon' || !r || !this.caged()) return false;
    const t = this.now();
    if (!t || !lean(t.kind) || t.n === this.laidAt) return false;
    // (told of it, he sleeps with one ear open for it)
    if (r.told?.quiet !== t.n && hash01(at.bid, t.n, 619) > 0.62) { this.laidAt = t.n; return false; }
    this.wokeBy = t.kind;
    return true;
  }
  /** He lies down: what is so already does not wake him. */
  layDown(): void { this.laidAt = this.now()?.n ?? -1; }

  /** Out in his shirt: his own people find him something to stand up in when he comes home to them. */
  private bareT = 0;
  private bare(dt: number): void {
    const d = this.H.data(), S = d?.below, me = this.H.me();
    this.bareT -= dt;
    const pile = d?.pile;
    if (!d || (!S?.stash && !pile) || !me || this.bareT > 0) return;
    this.bareT = 1;
    const b = this.body(), s = this.sim.world.settlements[d.home];
    if (me.flags.cell && !me.flags.chained && (d.equip.body !== undefined || d.equip.main !== undefined)) { delete me.flags.cell; this.sim.state.touch(me); }
    if (!b || !s || Math.hypot(s.x - b.x, s.z - b.z) > s.radius || (!pile && !Object.keys(S?.stash ?? {}).length) || d.equip.main !== undefined || d.bag.some((i) => itemDef(i.def)?.slot === 'main')) return;
    for (const id of d.cls === 'archer' ? ['archer_hunting_bow.1', 'archer_jack.1'] : d.cls === 'thief' ? ['thief_dagger.1'] : ['knight_arming_sword.1', 'knight_gambeson.1']) {
      if (!itemDef(id)) continue;
      const uid = this.H.addItem(id, Math.max(1, d.level - 1), 'Lent you at home');
      if (uid) this.H.equip(uid);
    }
    this.H.notify('gain', `They look at you at the gate of ${s.name}, and somebody runs for a sword and a coat. Plain ones. Your own are still ${pile ? `by the fire of ${pile.tribe}` : `under ${this.sim.world.settlements[Object.values(S!.stash!)[0].sid]?.name ?? 'that castle'}`}.`);
  }

  // ---------------------------------------------------------------------------------------------
  // The step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const S = this.H.data()?.below;
    if (!S?.at) { if (this.l) { this.go(null, null); this.zone?.comeUp(); } this.bare(dt); if (this.H.data()?.bond) this.bond.step(dt); if (this.H.data()?.cage) this.cage.step(dt); return; }
    if (!this.zone) return;
    if (!this.l || !this.zone.below) { this.resume(); return; }
    this.clock += dt;
    this.note();
    if (this.wokeBy && !this.sim.clock.skip) { const k = this.wokeBy; this.wokeBy = null; this.bound.woke(k); }
    this.t -= dt;
    if (this.t > 0) return;
    const step = TICK - this.t;
    this.t = TICK;
    const me = this.H.me(), C = this.combat;
    if (!me) return;
    // his own people go in with him
    if (this.fighting()) for (const id of this.present()) if (!this.fighting(id)) C?.joinAlly?.(id, me.id);
    // and those who heard it come
    if (this.fighting() && this.clock > this.alarmAt) { this.alarmAt = Infinity; const k = this.keepers().find((id) => !this.fighting(id)); if (k && !this.sewer()?.paid) this.rouse(k, 'What is that noise? To me! To me!', true); }
    if (S.at.kind === 'dungeon') this.watch(step); else this.inSewer();
    this.bound.step(step);
  }

  /** The people of the sewer want to know who he is. */
  private inSewer(): void {
    const q = this.sewer(), b = this.body(), m = this.mark('camp0');
    if (!q || !b || !m || this.met || q.paid || this.fighting() || this.asked) return;
    const men = this.keepers();
    if (!men.length || Math.hypot(b.x - m.wx, b.z - m.wz) > 8.5) return;
    this.met = true;
    this.asked = 'rats';
    this.ask();
  }
  ask(): void {
    if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  private toll(): number { return 18 + 4 * Math.round(this.H.data()?.level ?? 1); }

  meeting(): Meeting | null {
    if (!this.l) return this.bond.meeting() ?? this.cage.meeting();
    const own = this.bound.meeting();
    if (own) return own;
    if (this.asked !== 'rats') return null;
    const q = this.sewer(), chief = this.person(q?.men[0]), me = this.H.me();
    if (!q || !chief || !me) return null;
    const toll = this.toll(), name = this.sim.world.settlements[this.where!.sid].name;
    const war = !!this.H.foreignHouseOf(this.where!.sid);
    return {
      key: `rats:${chief.id}`, title: `Under ${name}`, who: fullName(chief), icon: 'signpost',
      line: `"This is our road, friend. The Lord Mayor has his, up there, and he charges for it too. ${formatMoney(toll)}, and I will find you the key to the bars."`,
      options: [
        { id: 'pay', label: `Pay the toll (${formatMoney(toll)})`, detail: 'They let you by, and open the bars', enabled: me.money >= toll, reason: `You have ${formatMoney(me.money)}.`, tone: 'primary' },
        { id: 'deal', label: war ? '"Tonight the gates open. Think what will be lying about."' : '"You have not seen me, and I have not seen you."', detail: `Depends on your name (${this.H.data()!.renown} renown)`, enabled: true },
        { id: 'fight', label: '"I pay no toll to rats."', detail: 'They will fight', enabled: true, tone: 'danger' },
        { id: 'leave', label: 'Go back the way you came', enabled: true },
      ],
    };
  }

  answer(id: string): { ok: boolean; message: string } {
    const own = (this.l ? this.bound.answer(id) : this.bond.answer(id) ?? this.cage.answer(id));
    if (own) return own;
    const q = this.sewer(), me = this.H.me(), d = this.H.data(), chief = q?.men[0] ?? 0;
    this.asked = null;
    if (!q || !me || !d) return { ok: false, message: '' };
    const settle = (line: string): void => { q.paid = true; q.grate = true; this.zone?.say(chief, line, 5); this.touch(); };
    if (id === 'pay') { me.money -= this.toll(); this.sim.state.touch(me); settle('Pleasure. Mind the third step, there is no third step.'); return { ok: true, message: 'A key on a bit of string: the bars across the drain will open to you.' }; }
    if (id === 'deal') {
      const war = !!this.H.foreignHouseOf(this.where!.sid), chance = clamp(0.35 + d.renown / 220 + (war ? 0.2 : 0), 0.2, 0.92);
      if (this.sim.rng('hero.below').chance(chance)) { settle(war ? 'The whole street of the goldsmiths? Well. After you.' : 'Seen who? Go on, then.'); return { ok: true, message: 'He laughs, and throws you the key to the bars.' }; }
      this.rouse(chief, 'That is what the last one said!', true);
      return { ok: false, message: 'He has heard that one before.' };
    }
    if (id === 'fight') { this.rouse(chief, 'Then we will have it off your belt!', true); return { ok: true, message: '' }; }
    const b = this.mark('mouth');
    if (b) this.player?.placeAt(b.wx, b.wz, b.wyaw + Math.PI, b.wy);
    this.met = false;
    return { ok: true, message: 'You go back to the outfall.' };
  }

  // ---------------------------------------------------------------------------------------------
  // Fights and falls
  // ---------------------------------------------------------------------------------------------

  fightEnded(winner: string | null, dead: readonly PersonId[]): void {
    void dead;
    const g = this.gaol(), q = this.sewer(), Z = this.zone;
    if (!this.l || !Z || winner !== 'player') return;
    this.alarmAt = Infinity;
    // whoever was in it and lives has had enough: he is out of the way
    for (const id of (g?.men ?? q?.men ?? [])) {
      const p = this.person(id);
      if (p && this.wasIn.has(id)) { p.health.hp = Math.min(p.health.hp, 0.1); Z.dismiss(id); }
    }
    if (g && !this.standingMan(g.men[0]) && !g.keys) this.takeKeys('The gaoler\'s ring of keys is yours: the cells, and the armory.');
    if (q && !q.men.some((id) => this.standingMan(id)) && !q.grate) { q.grate = true; this.H.notify('quest', 'The key to the bars hangs round their chief\'s neck. It is yours.'); }
    if (g && this.l && !g.men.some((id) => this.standingMan(id))) this.H.notify('gain', 'Nobody is left to keep the place. Open what you like.');
    this.wasIn.clear();
    this.bound.won();
    this.touch();
  }
  private readonly wasIn = new Set<PersonId>();
  /** Who is in the fight he is in (looked at while it goes on: its end no longer says). */
  note(): void { if (this.l && this.fighting()) for (const id of this.gaol()?.men ?? this.sewer()?.men ?? []) if (this.fighting(id)) this.wasIn.add(id); }
  private standingMan(id: PersonId | undefined): boolean { const p = this.person(id); return !!p && p.health.hp > 0.12; }

  /** Is he under a castle or a town now? */
  under(): boolean { return !!this.where && !!this.l; }

  /** He fell. Under a castle he wakes behind its bars; true when that is what has happened to him. */
  fell(): boolean {
    const at = this.where, S = this.H.data()?.below;
    if (at && this.l && S) {
      const f = this.combat?.fightOf?.(this.sim.state.run.playerId) ?? 0;
      if (f) this.combat?.disperse?.(f);
      this.wasIn.clear();
      if (at.kind === 'dungeon' && !this.friendly(at.sid)) { if (S.bound) this.bound.again(); else this.capture(at.sid, 'fell'); return true; }
      this.leave(at.kind === 'sewer' ? 'mouth' : 'up');
      return false;
    }
    return false;
  }

  /** Taken: his arms are carried off, and he wakes in the first cell under a castle of that place. */
  capture(sid: number, why: B.Why, tale?: string): boolean {
    const b = this.dungeonOf(sid);
    if (!b || !this.zone || !this.save() || this.save()!.bound) return false;
    return this.bound.begin(b, sid, why, tale);
  }

  /** Back behind the same bars out of his irons (bondage.ts), what he owns still in the same chest. */
  recapture(sid: number, why: B.Why, kept: B.Kept): boolean {
    const b = this.dungeonOf(sid);
    return !!b && !!this.zone && !!this.save() && !this.save()!.bound && this.bound.begin(b, sid, why, undefined, kept);
  }

  /** The nearest castle of a House with a dungeon under it (0 = of anybody's who is no friend; -1 = of anybody's at all), within `far` metres. */
  nearestDungeon(x: number, z: number, house: number, far: number): number {
    let best = -1, bd = far;
    for (const s of this.sim.world.settlements) {
      const dd = Math.hypot(s.x - x, s.z - z);
      if (dd >= bd || !this.dungeonOf(s.id)) continue;
      const own = this.sim.services.territory?.ownerOf?.(s.id)?.house ?? 0;
      if (house > 0 ? own !== house : house === 0 && this.friendly(s.id)) continue;
      bd = dd; best = s.id;
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------------
  // What can be touched
  // ---------------------------------------------------------------------------------------------

  near(x: number, z: number, range: number): readonly WildThing[] {
    const out = this.things;
    out.length = 0;
    const d = this.H.data();
    if (!d) return out;
    const add = (id: number, px: number, pz: number, label: string, first = false): void => { if (Math.hypot(px - x, pz - z) <= range + 0.5) out.push({ id, x: px, z: pz, label, kind: 'below', ...(first ? { first } : {}) }); };
    if (!this.l) {
      if (d.bond) { this.bond.near(x, z, range, BOND, out); return out; }
      if (d.cage || d.pile) { this.cage.near(x, z, range, CAGE, out); if (d.cage) return out; }
      const s = this.sim.world.nearestSettlement(x, z);
      if (Math.hypot(s.x - x, s.z - z) > s.radius + 90) return out;
      const b = this.dungeonOf(s.id), h = b ? this.head(b) : null;
      if (b && h) add(HEAD + b.id, h.x, h.z, 'The dungeon stair');
      const g = this.hasSewer(s.id) && Math.hypot(s.x - x, s.z - z) < s.radius + 90 ? this.gratings(s.id) : null;
      const w = d.below?.ways?.includes(s.id) ? this.ditch(s.id) : null;
      if (w) add(WAY + s.id, w.x, w.z, 'The old drain you came out by');
      if (g) { add(GRATE + s.id * 2, g.out.x, g.out.z, 'A grating in the bank'); add(GRATE + s.id * 2 + 1, g.inn.x, g.inn.z, 'A grating in the street'); }
      return out;
    }
    const at = (code: number, mark: string, label: string, first = false): void => { const m = this.mark(mark); if (m) add(INSIDE + code, m.wx, m.wz, label, first); };
    if (this.where?.kind === 'sewer') {
      const q = this.sewer();
      at(T.mouth, 'mouth', 'The way out, beyond the wall'); at(T.street, 'up', 'The ladder to the street');
      if (this.dungeonOf(this.where.sid)) at(T.cross, 'cross', 'A drain in the roof');
      if (q && !q.hoard) at(T.hoard, 'hoard', 'Somebody\'s chest');
      if (q && !q.grate) at(T.grating, 'grating', 'The bars across the drain');
      return out;
    }
    const g = this.gaol();
    if (!g) return out;
    g.held.forEach((id, i) => {
      if (g.open & (1 << i)) return;
      const p = this.person(id), own = d.below?.bound && !d.below.bound.loose && d.below.bound.cell === i;
      if (own) return;
      if (p) at(T.cell + i, `door${i}`, `Cell of ${fullName(p)}`);
    });
    const caged = this.caged(), low = this.inLow();
    if (low) {
      if (g.hole) at(T.crawl, 'crawl', d.below?.bound ? 'The hole into your cell' : 'A hole into a cell');
      if (!g.gap) at(T.gap, 'gap', 'A grating into the gallery');
      at(T.ditch, 'ditch', 'Daylight, and nettles', !!d.below?.bound);
      return out;
    }
    if (!caged) {
      if (!g.gap) at(T.gap, 'gapIn', 'A grating in the wall');
      if (!g.keys) at(T.keys, 'keys', 'A ring of keys on a hook');
      const mine = (!!d.below?.bound && !d.below.bound.got) || !!this.stash();
      if (mine) at(T.chest, 'gear', 'Your own gear', true); else at(T.chest, 'chest', 'The guardroom chest');
      at(T.up, 'up', 'The stairhead'); at(T.drain, 'drain', 'The drain in the floor');
      if (!g.arms) at(T.arms, 'arms', 'The racks of the armory');
      if (!g.vault && !g.keys) at(T.vault, 'vault', 'The armory door');
    }
    this.bound.near(at);
    return out;
  }

  /** Where the things they took off him lie (docs/HERO.md §Your gear). */
  gear(): { x: number; y: number; z: number; label: string; here: boolean } | null {
    const d = this.H.data(), S = d?.below, w = this.sim.world;
    if (!d) return null;
    const heap = this.cage.gear();
    if (heap) return this.l ? null : { ...heap, y: w.heightAt(heap.x, heap.z) + 1.1, label: 'Your gear', here: true };
    const at = this.where;
    if (at?.kind === 'dungeon' && ((S?.bound && !S.bound.got) || S?.stash?.[at.bid])) {
      const m = this.mark('gear');
      return m ? { x: m.wx, y: m.wy + 1.2, z: m.wz, label: 'Your gear', here: true } : null;
    }
    if (this.l) return null;
    // above ground: the way down to the nearest of what he had to leave
    const b = this.body(), left = [...(d.bond ? [{ bid: d.bond.bid }] : []), ...Object.keys(S?.stash ?? {}).map((k) => ({ bid: Number(k) }))];
    let best: { x: number; y: number; z: number; label: string; here: boolean } | null = null, bd = Infinity;
    for (const q of left) {
      const k = this.sim.state.buildings.get(q.bid);
      if (!k) continue;
      const h = this.head(k) ?? { x: k.x, z: k.z }, far = b ? Math.hypot(h.x - b.x, h.z - b.z) : 0;
      if (far < bd) { bd = far; best = { x: h.x, y: w.heightAt(h.x, h.z) + 1.6, z: h.z, label: 'Your gear, down in the guardroom', here: false }; }
    }
    return best;
  }

  /** The hatches and gratings near him, for the eye. */
  props(): readonly WorldPropView[] {
    const b = this.body();
    if (!b || this.l || !this.zone) return NONE_DRAWN;
    const s = this.sim.world.nearestSettlement(b.x, b.z), way = !!this.H.data()?.below?.ways?.includes(s.id), key = `${this.bond.version()}/${this.cage.version()}${way ? 'w' : ''}:${s.id}:${Math.hypot(s.x - b.x, s.z - b.z) < s.radius + 260 ? 1 : 0}`;
    if (key === this.drawnKey) return this.drawn;
    const list: WorldPropView[] = [];
    this.bond.props(BOND + 100, list);
    this.cage.props(CAGE + 100, list);
    if (key.endsWith(':1')) {
      const k = this.dungeonOf(s.id), h = k ? this.head(k) : null;
      if (k && h) list.push({ id: HEAD + k.id, kind: 'dungeon_head', x: h.x, z: h.z, rot: h.yaw, scale: 1 });
      const w = way ? this.ditch(s.id) : null;
      if (w) list.push({ id: WAY + s.id, kind: 'sewer_mouth', x: w.x, z: w.z, rot: w.yaw, scale: 1 });
      const g = this.hasSewer(s.id) ? this.gratings(s.id) : null;
      if (g) list.push({ id: GRATE + s.id * 2, kind: 'sewer_mouth', x: g.out.x, z: g.out.z, rot: g.out.yaw, scale: 1 }, { id: GRATE + s.id * 2 + 1, kind: 'sewer_grate', x: g.inn.x, z: g.inn.z, rot: g.inn.yaw, scale: 1 });
    }
    this.drawnKey = key; this.drawn = list; this.ver++;
    return list;
  }
  version(): number { this.props(); return this.ver; }

  private heavy(): boolean { const k = this.H.me()?.might?.kit?.weapon ?? ''; return /axe|mace|hammer|bill|great|maul|long/.test(k); }

  provider(): ActionProvider {
    return {
      id: 'below',
      list: (_ctx, actor, target, out) => {
        const d = this.H.data();
        if (!d || actor !== this.sim.state.run.playerId) return;
        const opt = (o: Give): void => { out.push({ provider: 'below', category: 'use', target, enabled: true, seconds: 0, range: REACH + 0.7, priority: 90, ...o } as ActionOption); };
        if (target.kind === 'person') { this.onPerson(target.id, opt); return; }
        if (target.kind !== 'item' || target.id < BASE || target.id >= BASE + 3_000_000_000) return;
        this.onThing(target.id, opt);
      },
      complete: (_ctx, _actor, o) => this.complete(o),
    };
  }

  private onPerson(id: PersonId, opt: (o: Give) => void): void {
    const g = this.gaol(), Z = this.zone, b = this.body();
    if (!this.l && this.bond.onPerson(id, opt)) return;
    if (!g || !Z || !b || this.bound.onPerson(id, opt)) return;
    const i = g.held.indexOf(id);
    if (i >= 0 && !(g.open & (1 << i))) opt({ id: 'below.ask', label: 'Ask what he is in for', category: 'talk', range: 4.5, priority: 70, data: { cell: i } });
    const k = g.men.indexOf(id);
    if (k < 0 || this.fighting() || this.fighting(id)) return;
    if (this.friendly(this.where!.sid)) { if (k === 0) opt({ id: 'below.gossip', label: 'Ask the gaoler about his guests', category: 'talk', range: 3.5, priority: 70 }); return; }
    // one who has his back to him, and has not seen him
    const a = Z.agent(id);
    if (!a || this.caged()) return;
    const turn = Math.abs(((Math.atan2(b.x - a.x, b.z - a.z) - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (turn > 1.7 || this.sleeps(id)) opt({ id: 'below.throttle', label: 'Take him from behind', category: 'combat', seconds: 0.7, anim: 'attack_thrust', range: 1.9, priority: 96, preview: 'Quietly, before he turns round', data: { id } });
  }

  private onThing(id: number, opt: (o: Give) => void): void {
    const d = this.H.data()!, g = this.gaol(), S = d.below;
    if (id >= CAGE && id < BOND) { this.cage.onThing(id - CAGE, opt); return; }
    if (id >= BOND && id < GRATE) { this.bond.onThing(opt); return; }
    if (id >= WAY && id < GRATE) {
      const s = this.sim.world.settlements[id - WAY];
      if (s) opt({ id: 'below.down', label: `Crawl back in under ${s.name}`, seconds: 2, anim: 'kneel', enabled: !this.fighting(), reason: 'Not in the middle of a fight', data: { kind: 'dungeon', sid: s.id, at: 'ditch' }, preview: d.below?.stash?.[this.dungeonOf(s.id)?.id ?? -1] ? 'The way you came out. Your arms are in the guardroom chest' : 'The way you came out: behind the cells, with a grating into the gallery' });
      return;
    }
    if (id < GRATE) {
      const b = this.sim.state.buildings.get(id - HEAD);
      if (!b) return;
      const s = this.sim.world.settlements[b.settlement], fr = this.friendly(b.settlement);
      opt({ id: 'below.down', label: `Go down to the dungeon of ${s.name}`, seconds: 1.2, anim: 'kneel', enabled: !this.fighting(), reason: 'Not in the middle of a fight', data: { kind: 'dungeon', sid: s.id },
        preview: fr ? 'Your lord\'s own gaoler keeps it' : `Level ${Math.round(this.H.levelAt(s.x, s.z))}. The gaoler and his men will not be glad to see you` });
      return;
    }
    if (id < INSIDE) {
      const k = id - GRATE, sid = Math.floor(k / 2), s = this.sim.world.settlements[sid];
      if (s) opt({ id: 'below.down', label: k % 2 ? 'Go down into the sewer' : `Lift the grating: a way under the wall of ${s.name}`, seconds: 1.8, anim: 'work_lift', enabled: !this.fighting(), reason: 'Not in the middle of a fight', data: { kind: 'sewer', sid, at: k % 2 ? 'up' : 'mouth' } });
      return;
    }
    const c = id - INSIDE;
    if (this.bound.onThing(c, opt)) return;
    if (this.where?.kind === 'sewer') {
      const q = this.sewer(), held = this.keepers().length > 0;
      if (c === T.mouth) opt({ id: 'below.leave', label: 'Climb out, beyond the wall', seconds: 1.4, anim: 'climb', data: { by: 'mouth' }, ...this.busy() });
      else if (c === T.street) opt({ id: 'below.leave', label: `Climb up into ${this.sim.world.settlements[this.where.sid].name}`, seconds: 1.4, anim: 'climb', data: { by: 'street' }, ...this.busy() });
      else if (c === T.cross) opt({ id: 'below.down', label: 'Climb up the drain: it smells of the castle', seconds: 2, anim: 'climb', data: { kind: 'dungeon', sid: this.where.sid, at: 'drain' }, ...this.busy() });
      else if (c === T.hoard && q) opt({ id: 'below.hoard', label: q.paid && held ? 'Help yourself to their chest' : 'Open the chest', seconds: 2.5, anim: 'kneel', preview: held ? 'They are looking at you' : undefined, enabled: !held || !!q.paid, reason: 'Not while they are standing round it.' });
      else if (c === T.grating) opt({ id: 'below.grate', label: 'Break the lock', seconds: this.heavy() ? 5 : 9, anim: this.heavy() ? 'work_axe' : 'work_lift', preview: this.heavy() ? 'Loud, but it will give' : 'Slow without something heavy to hit it with' });
      return;
    }
    if (!g) return;
    if (c < g.held.length) {
      const p = this.person(g.held[c]);
      if (!p) return;
      const who = `${fullName(p)}, ${JOB[p.career] ?? 'a prisoner'} (level ${p.lvl ?? 1})`;
      if (g.keys) opt({ id: 'below.free', label: `Unlock the cell of ${p.first}`, seconds: 1.4, anim: 'work_lift', priority: 98, preview: `${who}. He will be your man`, data: { cell: c } });
      else {
        if (this.friendly(this.where!.sid)) {
          const fine = this.fine(p), me = this.H.me()!;
          opt({ id: 'below.fine', label: `Pay the fine of ${p.first} (${formatMoney(fine)})`, category: 'trade', priority: 96, enabled: me.money >= fine, reason: `You have ${formatMoney(me.money)}.`, preview: `${who}. He will be your man`, data: { cell: c } });
        }
        if (d.cls === 'thief') opt({ id: 'below.pick', label: 'Pick the lock', seconds: 4, anim: 'kneel', priority: 94, preview: `${who}. Quietly`, data: { cell: c } });
        opt({ id: 'below.force', label: 'Break the lock', seconds: this.heavy() ? 4 : 8, anim: this.heavy() ? 'work_axe' : 'work_lift', priority: 60, preview: `${who}. They will hear it`, data: { cell: c } });
      }
      return;
    }
    if (c === T.gap) { const inn = this.inLow(); opt({ id: 'below.gap', label: inn ? 'Push out the grating' : 'Pull the grating out of the wall', seconds: inn ? 2.2 : 3.5, anim: 'work_lift', priority: 97, preview: inn ? 'Into the gallery, at the far end from the guardroom' : 'Something moves the air behind it', enabled: inn || !this.friendly(this.where!.sid), reason: 'He is looking at you, and at your hands.' }); return; }
    if (c === T.crawl) { opt({ id: 'below.crawl', label: 'Crawl through the hole', seconds: 1.8, anim: 'kneel', priority: 96 }); return; }
    if (c === T.ditch) {
      const f = this.fighting(), r = d.below?.bound, bare = !!r && !r.got;
      opt({ id: 'below.leave', label: bare ? 'Climb out, without your arms' : 'Climb out into the ditch', seconds: 1.6, anim: 'climb', priority: 98, data: { by: 'ditch', bare }, enabled: !f, reason: 'Not with a blade at your back.', ...(bare ? { preview: 'They stay on the guardroom bench until you come back for them. You will know the way' } : {}) });
      return;
    }
    if (c === T.chest && this.stash()) { opt({ id: 'below.mine', label: 'Take back what is yours', seconds: 2, anim: 'kneel', priority: 99, preview: 'Your arms, your armor, your purse and your pack' }); return; }
    if (c === T.keys) opt({ id: 'below.keys', label: 'Take the keys off the hook', seconds: 0.8, anim: 'work_lift', priority: 97, ...(this.friendly(this.where!.sid) ? { enabled: false, reason: 'The gaoler is looking at you. Pay a man\'s fine, and he will open for you.' } : {}) });
    else if (c === T.chest) opt({ id: 'below.chest', label: 'Turn out the chest', seconds: 2, anim: 'kneel', enabled: !g.chest && !this.friendly(this.where!.sid), reason: g.chest ? 'It is empty.' : 'It is not yours, and he is watching.' });
    else if (c === T.up) opt({ id: 'below.leave', label: 'Go up into the castle', seconds: 0.8, anim: 'walk', data: { by: 'up' }, ...this.busy() });
    else if (c === T.drain) opt(this.hasSewer(this.where!.sid) && this.gratings(this.where!.sid)
      ? { id: 'below.down', label: 'Climb down the drain, into the sewer', seconds: 2, anim: 'kneel', data: { kind: 'sewer', sid: this.where!.sid, at: 'cross' }, ...this.busy() }
      : { id: 'below.leave', label: 'Crawl out by the drain, under the walls', seconds: 2.4, anim: 'kneel', data: { by: 'drain' }, ...this.busy() });
    else if (c === T.arms) opt({ id: 'below.arms', label: 'Take what you want from the racks', seconds: 3, anim: 'work_lift', priority: 97, preview: 'A new weapon, and whatever else is worth carrying', enabled: !this.friendly(this.where!.sid), reason: 'These are your lord\'s. He counts them.' });
    else if (c === T.vault) opt({ id: 'below.vault', label: d.cls === 'thief' ? 'Pick the armory lock' : 'Break in the armory door', seconds: d.cls === 'thief' ? 5 : this.heavy() ? 6 : 10, anim: d.cls === 'thief' ? 'kneel' : 'work_axe', priority: 80, preview: d.cls === 'thief' ? 'Quietly' : 'They will hear it', enabled: !this.friendly(this.where!.sid), reason: 'It is your own lord\'s armory.' });
    void S;
  }

  /** Not while they are at each other's throats; not without his arms. */
  private busy(): Partial<ActionOption> {
    if (this.fighting()) return { enabled: false, reason: 'Not with a blade at your back.' };
    const b = this.H.data()?.below?.bound;
    if (b && !b.got) return { enabled: false, reason: 'Your arms and your purse are on the bench in the guardroom. You will not go without them.' };
    return {};
  }
  fine(p: Person): number { return Math.round((p.career === 'knight' ? 160 : p.career === 'man_at_arms' ? 70 : 36) * (1 + (p.lvl ?? 1) / 20)); }

  /** Iron on stone at the end of the gallery: whoever walks there turns his head. */
  private noiseFar(): void {
    const g = this.gaol(), Z = this.zone, w = g?.men[1] ?? 0, m = this.mark('beat1');
    if (!g || !Z || !m || !this.person(w) || !Z.agent(w) || this.fighting(w)) return;
    Z.say(w, 'Rats. Big ones.', 3);
    Z.command(w, { kind: 'goto', x: m.wx, z: m.wz });
    this.beat = 0; this.beatT = 8;
  }

  private noise(line: string): void {
    if (this.fighting() || this.friendly(this.where?.sid ?? -1)) return;
    const b = this.body(), Z = this.zone, k = b && Z ? this.keepers().filter((id) => !this.sleeps(id)).sort((p, q) => Math.hypot(Z.agent(p)!.x - b.x, Z.agent(p)!.z - b.z) - Math.hypot(Z.agent(q)!.x - b.x, Z.agent(q)!.z - b.z))[0] : 0;
    if (k) this.rouse(k, line, true);
  }

  private complete(o: ActionOption): ActionOutcome {
    const x = (o.data ?? {}) as { kind?: 'dungeon' | 'sewer'; sid?: number; at?: string; by?: 'up' | 'drain' | 'mouth' | 'street' | 'ditch'; bare?: boolean; cell?: number; id?: PersonId };
    const g = this.gaol(), q = this.sewer(), me = this.H.me(), Z = this.zone, d = this.H.data();
    if (!me || !Z || !d) return { ok: false };
    const own = this.bond.complete(o) ?? this.cage.complete(o) ?? this.bound.complete(o);
    if (own) return own;
    const lvl = g?.level ?? 1;
    switch (o.id) {
      case 'below.down': {
        const deeper = !!this.l;
        const r = this.enter(x.kind ?? 'dungeon', x.sid ?? -1, x.at);
        if (r.ok && !deeper && x.kind === 'dungeon' && !this.friendly(x.sid ?? -1)) this.H.notify('info', 'Go softly: they see a running man from the far end of the gallery, and hardly notice one who walks behind their backs.');
        return { ok: r.ok, message: r.ok ? (x.kind === 'sewer' ? 'Down into the dark, and the smell.' : 'Down the stair, by the light of one torch.') : r.reason };
      }
      case 'below.gap': { if (g) { g.gap = true; if (this.l && this.plan) Z.doorBook?.pass(this.l.id, gapDoor(this.plan), 1e7); this.touch(); if (!this.turn || this.turn.kind === 'full') this.noiseFar(); } return { ok: true, message: 'Rust, and a groan, and it swings. Behind it the way goes both left and right.' }; }
      case 'below.crawl': {
        const b = this.H.data()?.below?.bound, low = this.inLow(), m = this.mark(low ? 'stone' : 'crawl');
        if (!m) return { ok: false };
        this.player?.placeAt(m.wx, m.wz, m.wyaw, m.wy);
        if (b) b.loose = !low;
        this.touch();
        return { ok: true, message: low ? 'Back through the wall on your belly. As far as anybody knows, you never left.' : 'Your shoulders, then a bad moment, then the rest of you. An old drain, dry, and a little light a long way off to your right.' };
      }
      case 'below.mine': return this.bound.reclaim();
      case 'below.leave': return this.leave(x.by, x.bare) ? { ok: true, message: x.by === 'up' ? 'Up, into the castle yard.' : x.by === 'street' ? 'You push up the grating and are standing in a street.' : x.by === 'ditch' ? 'Nettles, and a sky. You had forgotten how much of it there is.' : 'Out, into the air.' } : { ok: false };
      case 'below.free': return this.free(x.cell ?? 0);
      case 'below.pick': return this.free(x.cell ?? 0, 'pick');
      case 'below.force': { const r = this.free(x.cell ?? 0, 'force'); this.noise('The cells! Somebody is at the cells!'); return r; }
      case 'below.fine': { const p = this.person(g?.held[x.cell ?? 0]); if (!p) return { ok: false }; me.money -= this.fine(p); this.sim.state.touch(me); return this.free(x.cell ?? 0, 'fine'); }
      case 'below.ask': { const p = this.person(g?.held[x.cell ?? 0]); if (p) Z.say(p.id, CRIMES[g!.crimes[x.cell ?? 0]]?.line ?? 'Nothing.', 5); return { ok: true, message: p && g?.keys ? undefined : 'Find the keys, and he is your man.' }; }
      case 'below.gossip': { const n = g!.held.filter((id) => this.person(id)).length; Z.say(g!.men[0], n ? 'Pay a man\'s fine and he is yours. It is all in the book.' : 'Empty. I could let you a cell by the week.', 5); return { ok: true, message: n ? `${n} in the cells. Go up to a cell door to pay what a man owes.` : 'The cells are empty.' }; }
      case 'below.keys': { this.takeKeys('The keys are cold and heavy, and there are nine of them. The cells, and the armory.'); return { ok: true }; }
      case 'below.chest': {
        if (!g || g.chest) return { ok: false, message: 'It is empty.' };
        g.chest = true;
        const n = Math.round(this.sim.rng('hero.below').range(14, 30) * (1 + lvl / 6));
        me.money += n; this.sim.state.touch(me); this.touch();
        return { ok: true, message: `Fines, fees and somebody's wedding ring: ${formatMoney(n)}.` };
      }
      case 'below.arms': return this.raid();
      case 'below.vault': { if (g) { g.vault = true; if (this.l && this.plan) Z.doorBook?.pass(this.l.id, vaultDoor(this.plan), 8); this.touch(); if (d.cls !== 'thief') this.noise('The armory! He is in the armory!'); } return { ok: true, message: 'The lock gives. Steel, floor to ceiling.' }; }
      case 'below.hoard': {
        if (!q || q.hoard) return { ok: false };
        q.hoard = true;
        const n = Math.round(this.sim.rng('hero.below').range(20, 44) * (1 + lvl / 6));
        me.money += n; this.sim.state.touch(me);
        this.H.giveLoot('chest', this.H.levelAt(this.sim.world.settlements[this.where!.sid].x, this.sim.world.settlements[this.where!.sid].z), 'Out of the thieves\' chest');
        if (q.paid && this.keepers().length) { q.paid = false; this.rouse(q.men[0], 'And after we were so civil!', true); }
        this.touch();
        return { ok: true, message: `Other people's candlesticks, and ${formatMoney(n)}.` };
      }
      case 'below.grate': { if (q) { q.grate = true; this.touch(); } return { ok: true, message: 'The lock drops into the water.' }; }
      case 'below.throttle': return this.throttle(x.id ?? 0);
      default: return { ok: false };
    }
  }

  /** A keeper taken from behind: down without a sound, or turned round and angry. */
  private throttle(id: PersonId): ActionOutcome {
    const p = this.person(id), me = this.H.me(), Z = this.zone, g = this.gaol();
    if (!p || !me || !Z || !g) return { ok: false };
    const edge = ((me.might?.level ?? this.H.data()!.level) - (p.lvl ?? 1)) * 0.035 + (me.might?.stealth ?? 0) * 0.5 + (this.sleeps(id) ? 0.4 : 0);
    if (!this.sim.rng('hero.below').chance(clamp(0.72 + edge, 0.35, 0.97))) { this.rouse(id, 'Got you! Here! To me!'); return { ok: false, message: 'He gets an elbow into you, and turns round.' }; }
    p.health.hp = 0.08;
    this.sim.state.touch(p);
    Z.command(id, { kind: 'perform', anim: 'dead', seconds: 1e7 });
    this.laid.add(id);
    this.H.gainXp(6 + 2 * (p.lvl ?? 1), 'a guard put down');
    if (g.men[0] === id) { this.takeKeys('You lower him to the floor, and lift the ring of keys from his belt.'); this.bound.mace(); }
    this.touch();
    return { ok: true, message: 'He goes down without a sound.' };
  }
  private readonly laid = new Set<PersonId>();

  /** The armoury: a kind of weapon he does not have yet, and what else the racks hold; his people arm themselves. */
  raid(): ActionOutcome {
    const g = this.gaol(), d = this.H.data();
    if (!g || !d || g.arms) return { ok: false, message: 'The racks are bare.' };
    g.arms = true;
    const got = newWeapon(this.H, this.sim.rng('hero.below'), g.level);
    this.H.giveLoot('armoury', g.level, 'From the armory');
    for (const id of this.present()) { const p = this.person(id); if (p && d.retinue?.includes(id)) { p.lvl = Math.min(40, (p.lvl ?? 1) + 2); p.health.hp = 1; if (p.career === 'soldier') p.career = 'man_at_arms'; delete p.flags.cell; this.sim.state.touch(p);
      // each with something in his hands now
      const ag = this.zone?.agent(id) as { draw?: { mainHand: HeldItem; offHand: HeldItem } } | null | undefined, arms = fieldArms(p);
      if (ag?.draw) { ag.draw.mainHand = arms.main; ag.draw.offHand = arms.off; }
    } }
    this.H.gainXp(30 + g.level * 5, 'the armory emptied');
    this.sim.services.standing?.change(this.where!.sid, -6, 'their armory was robbed');
    this.touch();
    return { ok: true, message: `${got ? `${got}. ${WIELD} ` : ''}${this.present().length ? 'Your people go along the racks like children at a fair.' : 'You take what you can carry.'}` };
  }

  api(): BelowApi {
    return {
      near: (x, z, r) => this.near(x, z, r),
      ways: (sid) => this.gratings(sid),
      onward: (what) => this.onward(what),
      poles: (x0, z0, x1, z1, r) => (this.l ? null : this.cage.stop(x0, z0, x1, z1, r)),
      inside: () => { const at = this.where; return at ? { kind: at.kind, settlement: at.sid, building: at.bid, captive: !!this.H.data()?.below?.bound } : null; },
      barred: (door) => this.barred(door),
      holed: () => !!this.gaol()?.hole,
      gear: () => this.gear(),
      props: () => this.props(),
      version: () => this.version(),
      enter: (kind, sid, at) => this.enter(kind, sid, at),
      leave: () => this.leave(),
      meeting: () => this.meeting(),
      answer: (id) => this.answer(id),
    };
  }
}

const NONE_DRAWN: readonly WorldPropView[] = [];
export const JOB: Partial<Record<CareerId, string>> = { soldier: 'a spearman', archer: 'an archer', man_at_arms: 'a man-at-arms', knight: 'a knight', outlaw: 'a robber' };

/** A weapon of a kind he does not carry yet, put into his pack; what it is called, or ''. Shared by every armoury (docs/HERO.md §Armouries). */
/** Said when a weapon comes off a rack. */
export const WIELD = 'It is in your pack (U): you can wield it even in a fight, while nobody is on you.';
export function newWeapon(H: BelowHost, rng: Parameters<typeof rollItem>[0], level: number): string {
  const d = H.data();
  if (!d) return '';
  const have = new Set(d.bag.map((i) => itemDef(i.def)).filter((x) => x?.slot === 'main').map((x) => x!.base));
  const rarity: Rarity = rng.chance(0.18) ? 'legendary' : rng.chance(0.55) ? 'rare' : 'uncommon';
  const def = rollItem(rng, d.cls, rarity, d.level, H.owned(), 'main', (x) => !!x.base && !have.has(x.base)) ?? rollItem(rng, d.cls, rarity, d.level, H.owned(), 'main');
  if (!def) return '';
  H.addItem(def.id, Math.min(level, d.level + 2), 'Off the rack');
  return `A ${def.family.toLowerCase()} for the taking: ${def.name}`;
}
export type { TargetRef };
