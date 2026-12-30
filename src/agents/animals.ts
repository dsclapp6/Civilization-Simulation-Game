// Livestock and wildlife of the detail zone. Livestock belongs to households (the economy's
// holdings when it has them, plausible defaults by career otherwise): by day it grazes the common
// pasture or pecks about the croft, by night it is folded away (byre, sty, henhouse, stable: not
// drawn) or sleeps on the pasture (sheep, goats); dogs follow their owners, cats keep to the houses,
// flocks follow their shepherd. Wildlife lives in the woods and on the heath around the focus: deer,
// boar, foxes, hares, and wolves in the woods away from the villages, more of them at night and in winter, which
// go round a man in a ring that closes until they are upon him, and set `hostile` (the sim then refuses fast speeds). Everything animals do is
// visual: the macro tier knows nothing of individual beasts.
import type { AnimalKind } from '../core/domain';
import { clamp, hash01, smoothstep } from '../core/math';
import { daylight, toDate } from '../core/time';
import type { AnimalAnim, AnimalDrawItem } from '../core/view';
import type { Household, Person, PersonId } from '../sim/state';
import { Biome, CHUNKS_PER_SIDE, CHUNK_SIZE, Ground } from '../world/types';
import { ENTER_RADIUS, LEAVE_RADIUS } from './config';
import { HORSE_TROT } from './pace';
import { frontPoint } from './geometry';
import { BUILDINGS, type BuildingKind } from '../content/types';
import { NONE } from '../sim/state';
import { polyPoint } from './schedule';
import { St } from './agent';
import type { MoveResult, ZoneAnimal } from './types';
import { MAX_ANIMALS } from './types';
import type { Zone } from './zone';

// ---------------------------------------------------------------------------------------------
// tables
// ---------------------------------------------------------------------------------------------

interface KindInfo {
  walk: number; trot: number; run: number;
  radius: number;
  /** Distance at which a person makes it move away. */
  shy: number;
  /** Folded away (not drawn) at night. */
  nightHidden: boolean;
  coats: number[];
}

const KINDS: Record<AnimalKind, KindInfo> = {
  horse: { walk: 1.5, trot: 3.6, run: 8, radius: 0.55, shy: 2.5, nightHidden: true, coats: [0x7a4a2a, 0x5a3a22, 0x2a2220, 0x9a9690, 0x8a5a32, 0xb08a54] },
  ox: { walk: 1.0, trot: 2.4, run: 5, radius: 0.55, shy: 2, nightHidden: true, coats: [0x8a5a36, 0x6a4a34, 0x3a2a22, 0x9a7a58] },
  cow: { walk: 1.0, trot: 2.4, run: 5, radius: 0.5, shy: 2, nightHidden: true, coats: [0x6a4a34, 0x8a6a4a, 0xe0d6c4, 0x3a2a22, 0x8a5a36] },
  sheep: { walk: 0.8, trot: 2, run: 4.6, radius: 0.32, shy: 3.5, nightHidden: false, coats: [0xe8e0cc, 0xe0d8c4, 0xd8cfba, 0xeee8d8, 0x5a5046] },
  pig: { walk: 0.8, trot: 2, run: 4, radius: 0.35, shy: 2, nightHidden: true, coats: [0xd89a8a, 0xc8887a, 0x6a5a50, 0xd8a898] },
  goat: { walk: 0.9, trot: 2.2, run: 5, radius: 0.3, shy: 3, nightHidden: false, coats: [0xb09878, 0xe0d8c8, 0x5a4a3a, 0x8a7a68] },
  chicken: { walk: 0.5, trot: 1.4, run: 2.6, radius: 0.15, shy: 2.5, nightHidden: true, coats: [0xc87a3a, 0xe8e0cc, 0x6a4a30, 0x2a2420, 0xb08a54] },
  goose: { walk: 0.6, trot: 1.6, run: 3, radius: 0.2, shy: 3, nightHidden: true, coats: [0xf0eee6, 0xd8d4c8, 0xa09a8c] },
  dog: { walk: 1.1, trot: 2.6, run: 8, radius: 0.22, shy: 0, nightHidden: false, coats: [0x8a6a44, 0x5a4a38, 0x2a2420, 0xb09870, 0xd8cfb8] },
  cat: { walk: 0.55, trot: 1.4, run: 5, radius: 0.12, shy: 1.6, nightHidden: false, coats: [0x9a8a78, 0xc87a3a, 0x2a2420, 0xe0d8c8, 0x6a5a48] },
  deer: { walk: 1.1, trot: 3, run: 10, radius: 0.35, shy: 32, nightHidden: false, coats: [0x9a6a3e, 0x8a5a32, 0xa87a4a] },
  boar: { walk: 0.9, trot: 2.4, run: 8, radius: 0.4, shy: 11, nightHidden: false, coats: [0x3e3028, 0x4a3a2e, 0x2e2620] },
  wolf: { walk: 1.2, trot: 2.8, run: 10, radius: 0.3, shy: 0, nightHidden: false, coats: [0x8a8478, 0x6a645a, 0xa09a8c, 0x4a463e] },
  fox: { walk: 0.9, trot: 2.3, run: 8, radius: 0.18, shy: 20, nightHidden: false, coats: [0xc0602a, 0xb05a2a] },
  hare: { walk: 0.5, trot: 1.8, run: 11, radius: 0.15, shy: 14, nightHidden: false, coats: [0x9a7a54, 0x8a6a48, 0xa88a60] },
};

/**
 * Ids of a household's beasts are stable by kind: a household's ids are `1 000 000 + household × ID_SPAN + KIND_BASE[kind] + index`, so
 * when one kind changes (a pig slaughtered) the others keep theirs. At most KIND_ROOM of a kind are drawn, and 24 beasts per household.
 */
const ID_SPAN = 64;
const KIND_ROOM: Partial<Record<AnimalKind, number>> = {
  sheep: 20, ox: 4, cow: 4, horse: 4, goat: 6, pig: 6, goose: 4, chicken: 14, dog: 1, cat: 1,
};
const KIND_BASE: Partial<Record<AnimalKind, number>> = (() => {
  const out: Partial<Record<AnimalKind, number>> = {};
  let at = 0;
  for (const k of ['sheep', 'ox', 'cow', 'horse', 'goat', 'pig', 'goose', 'chicken', 'dog', 'cat'] as AnimalKind[]) { out[k] = at; at += KIND_ROOM[k] ?? 4; }
  return out;
})();

/** The goods the economy keeps livestock as in a household's stores (sim/economy/holdings.ts). */
const LIVESTOCK_GOODS: ReadonlySet<string> = new Set(['ox', 'cow', 'sheep', 'pig', 'goat', 'chicken', 'horse']);

/** A number that changes whenever the household's stock of animals does (counts of each, from the stores; no allocation to speak of). */
export function animalSignature(hh: Household): number {
  let sig = 0;
  for (const k in hh.stores) {
    // (a good of a quality tier is kept as "horse#2": the signature must see horses too, or a horse bought or sold shows only next day)
    let i = k.indexOf('~');
    const j = k.indexOf('#');
    if (j >= 0 && (i < 0 || j < i)) i = j;
    const good = i < 0 ? k : k.slice(0, i);
    if (!LIVESTOCK_GOODS.has(good)) continue;
    const n = hh.stores[k];
    if (n > 0) sig = (sig * 31 + good.charCodeAt(0) * 7 + good.length * 3 + Math.round(n * 4)) | 0;
  }
  return sig;
}

/** So many of a kind are about at once, those nearest the player: without it a village's hens took every place, and nobody saw a cow. */
const KIND_CAP: Record<AnimalKind, number> = {
  horse: 18, ox: 14, cow: 24, sheep: 34, pig: 20, goat: 14, chicken: 30, goose: 12, dog: 12, cat: 7, deer: 14, boar: 6, hare: 8, fox: 3, wolf: 12,
};

/** Kinds a person can lead on a halter (the others cannot be, or follow anyway). */
export const LEADABLE: ReadonlySet<AnimalKind> = new Set<AnimalKind>(['horse', 'ox', 'cow', 'sheep', 'goat', 'pig']);
/** How many animals one person leads at a time. */
export const MAX_LED = 4;
/** The horses a livery stable keeps at its rail, and where their ids start (clear of the households', the commons' and the wild). */
const LIVERY_HORSES = 3;
const LIVERY_ID = 7_000_000;
/** Riding horses left saddled before the doors people ride to, by the house, and where their ids start. */
const HITCH_ID = 8_000_000;
const HITCHED: Partial<Record<string, number>> = { tavern: 2, alehouse: 2, market_hall: 2, guildhall: 1, manor_house: 2, great_hall: 2, keep_stone: 3, palace: 3, barracks: 2 };

/** Between two horses at the rail (m), and from the stable's wall to where they stand. */
const LIVERY_GAP = 2.2;
const LIVERY_OUT = 2.6;

/**
 * Where a livery stable's horses stand: in a row along the first side with room for all of them (the front, then the two ends, then the
 * back), each facing the wall it is tied to. Where no side has room for the whole row, the clear places there are, never two on one spot.
 */
export function liverySpots(b: { x: number; z: number; rot: number }, clear: (x: number, z: number) => boolean): Array<{ x: number; z: number; yaw: number }> {
  const w = BUILDINGS.stable.w / 2, d = BUILDINGS.stable.d / 2;
  const single: Array<{ x: number; z: number; yaw: number }> = [];
  for (const turn of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const side = { kind: 'stable' as const, x: b.x, z: b.z, rot: b.rot + turn };
    const out = (turn === 0 || turn === Math.PI ? d : w) + LIVERY_OUT;
    const row: Array<{ x: number; z: number; yaw: number }> = [];
    for (let i = 0; i < LIVERY_HORSES; i++) {
      const o = { x: 0, z: 0, yaw: 0 };
      frontPoint(side, (i - (LIVERY_HORSES - 1) / 2) * LIVERY_GAP, out, o, Math.PI);
      if (clear(o.x, o.z)) row.push(o);
    }
    if (row.length === LIVERY_HORSES) return row;
    for (const o of row) if (single.every((q) => Math.hypot(q.x - o.x, q.z - o.z) >= LIVERY_GAP * 0.9)) single.push(o);
  }
  return single.slice(0, LIVERY_HORSES);
}

/** A called horse: heard up to this far (m), and it appears at the edge of sight this far from the caller. */
export const CALL_REACH = 900;
export const CALL_EDGE = 170;

const A = { Idle: 0, Graze: 1, Walk: 2, Trot: 3, Run: 4, Lie: 5, Sleep: 6, Eat: 7, Home: 8 } as const;

const ANIM_OF: Record<number, AnimalAnim> = {
  [A.Idle]: 'idle', [A.Graze]: 'graze', [A.Walk]: 'walk', [A.Trot]: 'trot', [A.Run]: 'run', [A.Lie]: 'lie', [A.Sleep]: 'sleep', [A.Eat]: 'eat', [A.Home]: 'walk',
};

const LABELS: Record<AnimalKind, string> = {
  horse: 'Horse', ox: 'Ox', cow: 'Cow', sheep: 'Sheep', pig: 'Pig', goat: 'Goat', chicken: 'Hen', goose: 'Goose', dog: 'Dog', cat: 'Cat',
  deer: 'Deer', boar: 'Boar', wolf: 'Wolf', fox: 'Fox', hare: 'Hare',
};
/** The beasts that fight, by level: under 8, 16, 26, and above (hero runs). */
const BEAST_NAMES: Partial<Record<AnimalKind, readonly [string, string, string, string]>> = {
  wolf: ['Wolf', 'Grey wolf', 'Great wolf', 'Dire wolf'], boar: ['Boar', 'Old boar', 'Great tusker', 'Monstrous boar'],
};

// ---------------------------------------------------------------------------------------------
// the animal
// ---------------------------------------------------------------------------------------------

export class Animal implements ZoneAnimal {
  readonly id: number;
  kind: AnimalKind;
  x = 0; z = 0;
  owner = 0;
  wild = false;
  hostile = false;
  readonly draw: AnimalDrawItem;
  y = 0; yaw = 0;
  dx = 0; dz = 0; dy = 0;
  info: KindInfo;
  homeX = 0; homeZ = 0;
  area = 5;
  st: number = A.Idle;
  timer = 0;
  tx = 0; tz = 0;
  counter = 0;
  /** Where the herd grazes (or the owner stands): updated each step for followers. */
  anchorX = 0; anchorZ = 0;
  followPerson = 0;
  shepherd = 0;
  nightHidden = false;
  /** Shelters at dusk (walks home and is folded away). */
  dead = false;
  flee = 0;
  fleeFromX = 0; fleeFromZ = 0;
  /** Running from something that is not a hunter (a crash, a fire). */
  panic = false;
  pack = -1;
  circle = 0;
  /** Wolves: 0 at the edge of sight … 1 close about him; and whether they are after him now. */
  stalk = 0;
  hunting = false;
  spec: Spec | null = null;
  summoned = false;
  /** Its level in a hero run (0 = none): it hits and stands as hard as a man of that level, and is as much bigger. */
  level = 0;
  /** The player rides it: not drawn, not simulated. */
  claimed = false;
  /** A livery horse: the stable's building id (0 = none). */
  livery = 0;
  /** Tied at a rail: stays out at night and does not step aside for people. */
  tethered = false;
  /** The person leading it on a halter (0 = nobody): it follows them at their pace, `leadSlot` places behind. */
  leader: PersonId = 0;
  leadSlot = 0;
  /** Seconds its leader has been out of sight / the animal has been too far behind. */
  leadWait = 0;
  leadFar = 0;
  /** In the yoke of a plough team (agents/ploughteams.ts; the strip's id + 1, 0 = none): where the team has it stand, and whether it has got there. */
  yoke = 0;
  yokeX = 0; yokeZ = 0; yokeYaw = 0;
  yokeSet = false;
  /** Called (X, the whistle): the person whose whistle it answers (0 = none), seconds it has stood by, the path it follows to them. */
  callee: PersonId = 0;
  callT = 0;
  cpath: Array<{ x: number; z: number }> | null = null;
  cidx = 0;
  crepath = 0;
  /** A called horse that gets no nearer: how long, and how near she has been. */
  cstuck = 0;
  cbest = Infinity;

  constructor(id: number, kind: AnimalKind, draw: AnimalDrawItem) {
    this.id = id; this.kind = kind; this.draw = draw; this.info = KINDS[kind];
  }
}

/** A beast that exists in the macro description: where it lives and what it is. */
interface Spec {
  id: number;
  kind: AnimalKind;
  household: number;
  owner: number;
  settlement: number;
  /** The head of the household (dogs follow him; the flock follows a shepherd). */
  head: number;
  shepherd: number;
  homeX: number; homeZ: number;
  yardR: number;
  /** Day grazing area (pasture), or null to stay in the yard. */
  grazeX: number; grazeZ: number; grazeR: number;
  hasGraze: boolean;
  wild: boolean;
  hostile: boolean;
  pack: number;
  /** A horse of a public livery stable: the stable's building id. */
  livery?: number;
  /** Tied at a rail outside: drawn day and night, stands where it is tied and never steps aside. */
  tethered?: boolean;
  /** It stands saddled (AnimalDrawItem.tack). */
  tack?: number;
  /** The way it faces at the rail. */
  yaw?: number;
}

// ---------------------------------------------------------------------------------------------
// the system
// ---------------------------------------------------------------------------------------------

export class AnimalSystem {
  private readonly items: Animal[] = [];
  private readonly byId = new Map<number, Animal>();
  private readonly viewList: AnimalDrawItem[] = [];
  private readonly specCache = new Map<number, { day: number; sig: number; specs: Spec[] }>();
  /** Ids of household beasts that left the herd today (sold, slaughtered): not put back from the day's list. */
  private readonly gone = new Set<number>();
  private goneDay = -1;
  private reconcileT = -100;
  private readonly wildCache = new Map<number, Spec[] | null>();
  private gatherT = -100;
  private readonly mr: MoveResult = { x: 0, z: 0, blocked: false, wading: false };
  private readonly tmp = { x: 0, z: 0, yaw: 0 };
  private readonly nb = new Int32Array(8);

  constructor(private readonly zone: Zone) {}

  get count(): number { return this.items.length; }
  list(): readonly ZoneAnimal[] { return this.items; }
  /** The beasts within touching distance of a point. */
  near(x: number, z: number): readonly Animal[] {
    const out = this.close;
    out.length = 0;
    for (const a of this.items) if (Math.abs(a.x - x) < 2 && Math.abs(a.z - z) < 2) out.push(a);
    return out;
  }
  private readonly close: Animal[] = [];
  labelOf(an: ZoneAnimal): string {
    const a = an as Animal;
    const base = LABELS[a.kind];
    if (a.livery) return 'Livery horse';
    if (a.level && BEAST_NAMES[a.kind]) return `${BEAST_NAMES[a.kind]![a.level < 8 ? 0 : a.level < 16 ? 1 : a.level < 26 ? 2 : 3]}, level ${a.level}`;
    if (a.wild || !a.owner) return base;
    const hh = this.zone.state.households.get(a.owner);
    const head = hh ? this.zone.state.persons.get(hh.head) : undefined;
    return head ? `${head.first}'s ${base.toLowerCase()}` : base;
  }

  clear(): void {
    // (an animal on a halter goes with its leader across a zone change: bringLed puts it by them)
    // (and the hero's own horse waits where he left her: beside his tent when he wakes, before the door he comes out of)
    const keep = this.items.filter((a) => (a.summoned || a.claimed || a.yoke || this.heroHorse(a) || (a.leader !== 0 && a.leader === this.zone.state.run.playerId)) && !a.dead);
    this.items.length = 0;
    this.byId.clear();
    for (const a of keep) { this.items.push(a); this.byId.set(a.id, a); }
    this.gatherT = -100;
  }

  private heroHorse(a: Animal): boolean {
    const run = this.zone.state.run;
    return a.kind === 'horse' && !!run.hero && a.owner !== 0 && a.owner === this.zone.state.persons.get(run.playerId)?.household && this.distFocus(a) < LEAVE_RADIUS;
  }

  private summonedCount = 0;
  private nextSummonId = 20_000_000;

  /** A temporary animal (a wolf of a pack met on the road, a stray): kept until dismissed, outside the cap and hysteresis. */
  summon(kind: AnimalKind, x: number, zz: number, hostile: boolean): number {
    const id = this.nextSummonId++;
    const spec: Spec = {
      id, kind, household: 0, owner: 0, settlement: -1, head: 0, shepherd: 0, homeX: x, homeZ: zz, yardR: 25,
      grazeX: 0, grazeZ: 0, grazeR: 0, hasGraze: false, wild: true, hostile, pack: this.summonedCount++ >> 2,
    };
    const a = this.spawn(spec, x, zz, true);
    if (a) a.summoned = true;
    return id;
  }

  /** The player mounts a horse: stop drawing and simulating it. */
  claim(id: number): boolean {
    const a = this.byId.get(id);
    if (!a || a.dead || a.kind !== 'horse' || a.hostile || a.claimed) return false;
    a.claimed = true; a.flee = 0; a.leader = 0; a.draw.ledBy = undefined; a.callee = 0; a.cpath = null;
    return true;
  }

  /** The player dismounted: the horse stands here again. */
  release(id: number, x: number, zz: number, yaw: number): void {
    const a = this.byId.get(id);
    if (!a || !a.claimed) return;
    a.claimed = false;
    a.x = x; a.z = zz; a.y = this.zone.nav.groundY(x, zz); a.yaw = yaw; a.dx = a.dz = a.dy = 0;
    a.st = A.Idle; a.timer = 2.5; a.anchorX = x; a.anchorZ = zz; a.homeX = x; a.homeZ = zz; a.area = 6;
  }

  dismiss(id: number): void {
    const a = this.byId.get(id);
    if (a && a.summoned) a.dead = true;
  }

  /** Killed by a blade or an arrow: gone from the zone, and today's herd is not filled up again with it. */
  slay(id: number): void {
    const a = this.byId.get(id);
    if (a) this.remove(a); else this.gone.add(id);
  }

  resync(): void {
    this.clear();
    this.gather(true);
    this.bringLed();
  }

  /**
   * The leader was set down somewhere else (a zone change after a move of the player, the Go-to skip): the animals on the halter are
   * brought up behind them, in their places in the line, and not left where they were to slip the rope.
   */
  bringLed(): number {
    const z = this.zone;
    let n = 0;
    const out = { x: 0, z: 0 };
    for (const a of this.items) {
      if (!a.leader || a.dead) continue;
      // (the player's body as drawn: its motion record is brought up to date in the step, after a set-down)
      const pl = z.player && z.player.person === a.leader ? z.player.draw : null;
      const lead = pl ? { x: pl.x, z: pl.z, yaw: pl.yaw } : z.motionOf(a.leader);
      if (!lead || Math.hypot(lead.x - a.x, lead.z - a.z) < 10) continue;
      const gap = 1.9 + 1.3 * a.leadSlot;
      const side = a.leadSlot % 2 === 0 ? -0.55 : 0.55;
      const fx = Math.sin(lead.yaw), fz = Math.cos(lead.yaw);
      const tx = lead.x - fx * gap + fz * side, tz = lead.z - fz * gap - fx * side;
      if (z.nav.nearestWalkable(tx, tz, 6, out)) { a.x = out.x; a.z = out.z; } else { a.x = tx; a.z = tz; }
      a.y = z.nav.groundY(a.x, a.z);
      a.dx = a.dz = a.dy = 0;
      a.leadFar = 0; a.leadWait = 0;
      a.yaw = lead.yaw;
      n++;
    }
    return n;
  }

  hostileNear(radius: number): boolean {
    const z = this.zone;
    for (const a of this.items) {
      // (a pack that keeps to its wood, or slinks round the village he is in, is no danger to a sleeper there)
      if (!a.hostile || a.dead || (a.kind === 'wolf' && !a.summoned && !a.hunting)) continue;
      const dx = a.x - z.focusX, dz = a.z - z.focusZ;
      if (dx * dx + dz * dz < radius * radius) return true;
    }
    return false;
  }

  /** Draw items with positions extrapolated to the frame (see Zone.viewCharacters). */
  view(alpha: number, live: boolean): readonly AnimalDrawItem[] {
    const list = this.viewList;
    list.length = 0;
    for (const a of this.items) {
      if (a.dead || a.claimed) continue;
      const d = a.draw;
      d.x = a.x + a.dx * alpha; d.z = a.z + a.dz * alpha; d.y = a.y + a.dy * alpha;
      d.yaw = a.yaw;
      if (!live) d.moveSpeed = 0;
      list.push(d);
    }
    return list;
  }

  // ---------------------------------------------------------------------------------------------
  // step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const z = this.zone;
    if (this.arriving.length > 0) this.arrivals();
    if (z.zoneT - this.reconcileT > 1.5) this.reconcile();
    if (z.zoneT - this.gatherT > 2.5) this.gather(false);
    const items = this.items;
    const fx = z.focusX, fz = z.focusZ;
    const night = this.isNight();
    let w = 0;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (a.dead) { this.byId.delete(a.id); continue; }
      const dxf = a.x - fx, dzf = a.z - fz;
      if (!a.summoned && !a.claimed && !a.leader && !a.yoke && dxf * dxf + dzf * dzf > LEAVE_RADIUS * LEAVE_RADIUS) { this.byId.delete(a.id); a.dead = true; continue; }
      if (!a.claimed) this.update(a, dt, night);
      if (a.dead) { this.byId.delete(a.id); continue; }
      items[w++] = a;
    }
    items.length = w;
  }

  private isNight(): boolean {
    const d = toDate(this.zone.now);
    const { sunrise, sunset } = daylight(d.season);
    return d.dayFraction < sunrise - 0.01 || d.dayFraction > sunset + 0.01;
  }

  private update(a: Animal, dt: number, night: boolean): void {
    const z = this.zone;
    const info = a.info;
    const d = a.draw;
    const x0 = a.x, z0 = a.z, y0 = a.y;
    a.dx = 0; a.dz = 0; a.dy = 0;
    d.animTime += dt * z.clockSpeed;
    if (d.animTime > 3600) d.animTime -= 3600;
    a.timer -= dt;
    a.counter++;

    if (a.yoke) this.yoked(a, dt);
    else if (a.leader) this.led(a, dt);
    else if (a.callee) this.coming(a, dt);
    else if (a.hostile && (a.kind === 'wolf' || a.summoned)) this.wolf(a, dt);
    else if (a.tethered) a.st = A.Idle; // tied up: stands where it is, or where its rider left it
    else {
      // people near? shy animals move off; others carry on
      if (a.counter % 3 === 0) this.threat(a);
      if (a.flee > 0) this.fleeing(a, dt);
      else if (a.st === A.Home) this.goHome(a, dt);
      else this.routine(a, dt, night);
    }
    // keep inside the lines of the world: ground height and hide in the ghost state when folded
    a.dx = a.x - x0; a.dz = a.z - z0;
    if (a.dx !== 0 || a.dz !== 0) a.y = z.nav.groundY(a.x, a.z);
    a.dy = a.y - y0;
    const v = Math.sqrt(a.dx * a.dx + a.dz * a.dz) / dt;
    d.moveSpeed = v * z.clockSpeed;
    d.anim = ANIM_OF[a.st];
    void info;
  }

  // ---------------------------------------------------------------------------------------------
  // the herd follows the households' stock
  // ---------------------------------------------------------------------------------------------

  /**
   * Beasts that are no longer in the household's stores (sold, slaughtered, dead) leave the herd, those the player leads first: a few
   * times a second it compares the number of each kind of a household that is drawn with what the household keeps. Each household's list
   * is rebuilt as soon as its stock changes (`livestockOf`), and the ones that went are not put back from the day's list.
   */
  private reconcile(): void {
    const z = this.zone;
    this.reconcileT = z.zoneT;
    const day = Math.floor(z.now);
    if (day !== this.goneDay) { this.gone.clear(); this.goneDay = day; }
    const by = new Map<number, Animal[]>();
    for (const a of this.items) {
      if (a.dead || a.wild || a.summoned || !a.owner || !a.spec) continue;
      const list = by.get(a.owner);
      if (list) list.push(a); else by.set(a.owner, [a]);
    }
    for (const [owner, beasts] of by) {
      const hh = z.state.households.get(owner);
      if (!hh) { for (const a of beasts) this.remove(a); continue; }
      const specs = this.livestockOf(hh, beasts[0].spec!.settlement);
      const want = new Map<AnimalKind, number>();
      for (const sp of specs) want.set(sp.kind, (want.get(sp.kind) ?? 0) + 1);
      const have = new Map<AnimalKind, Animal[]>();
      for (const a of beasts) { const l = have.get(a.kind); if (l) l.push(a); else have.set(a.kind, [a]); }
      for (const [kind, list] of have) {
        let extra = list.length - (want.get(kind) ?? 0);
        if (extra <= 0) continue;
        // the one in hand goes first, then those the player cannot see best
        list.sort((p, q) => Number(q.leader !== 0) - Number(p.leader !== 0) || (q.claimed ? 1 : 0) - (p.claimed ? 1 : 0) || this.distFocus(q) - this.distFocus(p));
        for (const a of list) {
          if (extra <= 0) break;
          if (a.claimed) continue;
          this.remove(a);
          extra--;
        }
      }
    }
  }

  private distFocus(a: Animal): number { return Math.hypot(a.x - this.zone.focusX, a.z - this.zone.focusZ); }

  /** Takes a beast out of the herd for the day (it was sold, slaughtered, or is no longer the household's). */
  private remove(a: Animal): void {
    a.dead = true;
    a.leader = 0; a.draw.ledBy = undefined;
    this.gone.add(a.id);
  }

  // ---------------------------------------------------------------------------------------------
  // led on a halter
  // ---------------------------------------------------------------------------------------------

  animal(id: number): Animal | null { const a = this.byId.get(id); return a && !a.dead ? a : null; }

  /** The animals this person leads, in the order they follow. */
  ledBy(person: PersonId): Animal[] {
    const out: Animal[] = [];
    for (const a of this.items) if (a.leader === person && !a.dead) out.push(a);
    return out.sort((x, y) => x.leadSlot - y.leadSlot);
  }

  /** Why this person cannot lead this animal now, or null when they can. */
  whyNotLead(a: Animal, person: PersonId, household: number): string | null {
    if (a.dead || a.claimed) return 'That animal is not available.';
    if (a.yoke) return 'It is in the yoke, at the plough.';
    if (a.wild || a.hostile || a.summoned) return 'That is not a tame animal.';
    if (!LEADABLE.has(a.kind)) return `You cannot lead ${a.kind === 'chicken' || a.kind === 'goose' ? 'a bird' : 'that'} on a halter.`;
    if (a.leader === person) return 'You are leading it already.';
    if (a.leader) return 'Someone else is leading it.';
    if (!household || a.owner !== household) return 'That animal is not your household\'s.';
    if (this.ledBy(person).length >= MAX_LED) return `You already lead ${MAX_LED} animals.`;
    return null;
  }

  /** The person takes the animal on a halter: it follows them at their pace until they let go. */
  lead(id: number, person: PersonId, household: number): { ok: boolean; reason?: string } {
    const a = this.animal(id);
    if (!a) return { ok: false, reason: 'That animal is not here.' };
    const why = this.whyNotLead(a, person, household);
    if (why) return { ok: false, reason: why };
    const taken = new Set(this.ledBy(person).map((q) => q.leadSlot));
    let slot = 0;
    while (taken.has(slot)) slot++;
    a.leader = person; a.draw.ledBy = person; a.leadSlot = slot; a.leadWait = 0; a.leadFar = 0;
    a.flee = 0; a.timer = 0; a.st = A.Walk;
    return { ok: true };
  }

  /** Lets an animal go: it stays about where it is and goes back to its routine (and home at dusk). */
  unlead(id: number): boolean {
    const a = this.byId.get(id);
    if (!a || !a.leader) return false;
    this.letGo(a);
    return true;
  }

  unleadAll(person: PersonId): number {
    let n = 0;
    for (const a of this.items) if (a.leader === person) { this.letGo(a); n++; }
    return n;
  }

  private letGo(a: Animal): void {
    a.leader = 0; a.draw.ledBy = undefined; a.leadWait = 0; a.leadFar = 0;
    a.st = A.Idle; a.timer = 2 + 2 * hash01(a.id, a.counter);
    a.anchorX = a.x; a.anchorZ = a.z; a.area = Math.min(a.area, 6);
  }

  /** One step of a led animal: to the place behind its leader, at the leader's pace; waits when the leader is out of sight. */
  private led(a: Animal, dt: number): void {
    const z = this.zone;
    const lead = z.motionOf(a.leader);
    if (!lead) {
      // its leader is not in the open (gone in at a door): it waits there, and in the end is let go (no rope to draw meanwhile)
      a.st = A.Idle;
      a.draw.ledBy = undefined;
      a.leadWait += dt;
      if (a.leadWait > 90) this.letGo(a);
      return;
    }
    a.leadWait = 0;
    a.draw.ledBy = a.leader;
    const info = a.info;
    // behind the leader in a line (a few make a small drove: alternately to one side and the other)
    const gap = 1.9 + 1.3 * a.leadSlot;
    const side = a.leadSlot % 2 === 0 ? -0.55 : 0.55;
    const fx = Math.sin(lead.yaw), fz = Math.cos(lead.yaw);
    const tx = lead.x - fx * gap + fz * side, tz = lead.z - fz * gap - fx * side;
    const dx = tx - a.x, dz = tz - a.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const toLeader = Math.hypot(lead.x - a.x, lead.z - a.z);
    // too far behind for too long: the halter slips
    if (toLeader > 30) { a.leadFar += dt; if (a.leadFar > 10) { const mine = a.leader === z.state.run.playerId; this.letGo(a); if (mine) z.sim.events.emit('notify', { kind: 'warn', text: `${this.labelOf(a)} slipped its halter.` }); return; } } else a.leadFar = 0;
    if (d < 0.45) {
      // there: stands (or turns to its leader), and after a while crops the grass
      a.st = a.timer > 0 || a.kind === 'pig' ? A.Idle : A.Graze;
      a.timer -= dt;
      if (a.timer < -6) a.timer = 4;
      a.yaw = turn(a.yaw, Math.atan2(lead.x - a.x, lead.z - a.z), 3 * dt);
      return;
    }
    const pace = Math.max(0.5, lead.speed);
    const v = Math.min(info.trot * 1.15, pace * 1.04 + Math.max(0, d - 0.9) * 0.9);
    const ang = Math.atan2(dx, dz);
    a.yaw = turn(a.yaw, ang, 7 * dt);
    this.moveBy(a, Math.sin(ang) * v * dt, Math.cos(ang) * v * dt);
    a.st = v > info.walk * 1.3 ? A.Trot : A.Walk;
    a.timer = 1.5;
  }

  // ---------------------------------------------------------------------------------------------
  // in the yoke (docs/WORKSHOPS.md §The plough team)
  // ---------------------------------------------------------------------------------------------

  /** The oxen of a household that are out within reach of a person and free: he takes them on a halter and leads them to the field. */
  leadOut(person: PersonId, household: number, x: number, zz: number, n: number): number {
    let led = this.ledBy(person).length;
    if (!household || led >= n) return led;
    for (const a of this.items) {
      if (led >= n) break;
      if (a.kind !== 'ox' || a.owner !== household || a.dead || a.claimed || a.leader || a.yoke || Math.hypot(a.x - x, a.z - zz) > 45) continue;
      a.leader = person; a.draw.ledBy = person; a.leadSlot = led++; a.leadWait = 0; a.leadFar = 0; a.flee = 0; a.timer = 0; a.st = A.Walk;
    }
    return led;
  }

  /**
   * `n` oxen for a team whose yoke stands at (x, z): the household's own that are near enough to be brought, then those of its herd that are
   * not out anywhere, then the village's. Those out of sight are in the yoke at once, the others walk up to it.
   */
  yokeUp(team: number, household: number, settlement: number, n: number, x: number, zz: number): Animal[] {
    const z = this.zone, out: Animal[] = [];
    const free = this.items.filter((a) => a.kind === 'ox' && !a.dead && !a.claimed && !a.yoke && a.leader !== z.state.run.playerId && (a.owner === household || a.owner === 0) && !a.wild);
    free.sort((p, q) => Math.hypot(p.x - x, p.z - zz) - Math.hypot(q.x - x, q.z - zz));
    const seen = Math.hypot(x - z.focusX, zz - z.focusZ) < 60;
    for (const a of free) {
      if (out.length >= n) break;
      const d = Math.hypot(a.x - x, a.z - zz);
      if (d > 14 && (seen || this.distFocus(a) < 60)) continue;
      a.yokeSet = d > 14;
      out.push(a);
    }
    const hh = z.state.households.get(household);
    if (hh) for (const s of this.livestockOf(hh, settlement)) {
      if (out.length >= n) break;
      if (s.kind !== 'ox' || this.byId.has(s.id) || this.gone.has(s.id)) continue;
      const a = this.spawn(s, x, zz, true);
      if (a) { a.yokeSet = true; out.push(a); }
    }
    const v = z.world.settlements.find((q) => q.id === settlement);
    for (let k = 0; out.length < n; k++) {
      const id = 21_000_000 + (team % 400_000) * 4 + k;
      if (k > 3) break;
      if (this.byId.has(id)) continue;
      const a = this.spawn({
        id, kind: 'ox', household: 0, owner: 0, settlement, head: 0, shepherd: 0, homeX: v ? v.x : x, homeZ: v ? v.z : zz, yardR: 14, grazeX: x, grazeZ: zz, grazeR: 8, hasGraze: true,
        wild: false, hostile: false, pack: -1,
      }, x, zz, true);
      if (a) { a.yokeSet = true; out.push(a); }
    }
    for (const a of out) { a.yoke = team; a.leader = 0; a.draw.ledBy = undefined; a.flee = 0; a.draw.young = false; }
    return out;
  }

  /** Out of the yoke: on the halter behind the one who takes them home, or off home by themselves. */
  unyoke(a: Animal, leader: PersonId, slot: number): void {
    a.yoke = 0; a.yokeSet = false; a.timer = 2;
    if (leader) { a.leader = leader; a.draw.ledBy = leader; a.leadSlot = slot; a.leadWait = 0; a.leadFar = 0; a.st = A.Walk; return; }
    a.anchorX = a.x; a.anchorZ = a.z; a.area = 8; a.st = A.Idle;
  }

  /** One step in the yoke: where the team has it, at the team's pace (or on its way up to the yoke, at its own). */
  private yoked(a: Animal, dt: number): void {
    const dx = a.yokeX - a.x, dz = a.yokeZ - a.z, d = Math.hypot(dx, dz);
    if (a.yokeSet) {
      a.x = a.yokeX; a.z = a.yokeZ; a.yaw = a.yokeYaw;
      a.st = d / dt > 0.06 ? A.Walk : A.Idle;
      return;
    }
    const v = a.info.walk * 1.2 * dt;
    if (d > v) { a.x += (dx / d) * v; a.z += (dz / d) * v; } else { a.x = a.yokeX; a.z = a.yokeZ; }
    a.yaw = turn(a.yaw, d > 0.7 ? Math.atan2(dx, dz) : a.yokeYaw, 3 * dt);
    a.st = d > 0.05 ? A.Walk : A.Idle;
    if (d < 0.05 && Math.abs(Math.atan2(Math.sin(a.yaw - a.yokeYaw), Math.cos(a.yaw - a.yokeYaw))) < 0.05) a.yokeSet = true;
  }

  // ---------------------------------------------------------------------------------------------
  // called (X, docs/CIV.md §9): the household's horse trots to its owner
  // ---------------------------------------------------------------------------------------------

  /** Horses on their way in from the edge of sight: when, from which spec, to whom. */
  private readonly arriving: Array<{ spec: Spec; at: number; person: PersonId; edge: number }> = [];

  callHorse(person: PersonId): { ok: boolean; reason?: string; eta?: number; animal?: number } {
    const z = this.zone;
    const p = z.state.persons.get(person);
    const hh = p ? z.state.households.get(p.household) : undefined;
    if (!p || !hh) return { ok: false, reason: 'You keep no horse.' };
    const pos = z.positionOf(person);
    if (!pos) return { ok: false, reason: 'Nobody hears you.' };
    const px = pos.x, pz = pos.z;
    const specs = this.livestockOf(hh, hh.settlement).filter((s) => s.kind === 'horse' && !this.gone.has(s.id));
    if (specs.length === 0) return { ok: false, reason: "Your household keeps no horse." };
    // one already in the zone (and not under a saddle or called): the nearest
    let best: Animal | null = null, bd = Infinity;
    for (const s of specs) {
      const a = this.byId.get(s.id);
      if (!a || a.dead || a.claimed) continue;
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < bd) { bd = d; best = a; }
    }
    if (best) {
      this.summonTo(best, person);
      return { ok: true, eta: Math.round(bd / HORSE_TROT), animal: best.id };
    }
    // else the stable (or wherever it was left): it comes in from the edge of sight
    const spec = specs.find((s) => !this.byId.has(s.id));
    if (!spec) return { ok: false, reason: 'Your horse is not to be found.' };
    const away = Math.hypot(spec.homeX - px, spec.homeZ - pz);
    // a hero's horse has followed him, wherever the road took him: she is never farther than the next field
    const follows = !!z.state.run.hero && person === z.state.run.playerId;
    if (away > CALL_REACH && !follows) return { ok: false, reason: 'Your horse is too far off to hear you; call it when you are nearer.' };
    const edge = Math.min(away, follows ? 70 : CALL_EDGE);
    // how long it rides before it is in sight, then the way in
    const ride = Math.min(follows ? 4 : Infinity, Math.max(0, away - edge) / HORSE_TROT);
    const at = z.zoneT + ride;
    this.arriving.push({ spec, at, person, edge });
    return { ok: true, eta: Math.round(ride + edge / HORSE_TROT), animal: spec.id };
  }

  /** Sends a horse of the zone to a person. */
  private summonTo(a: Animal, person: PersonId): void {
    a.callee = person; a.callT = 0; a.cpath = null; a.crepath = 0; a.cstuck = 0; a.cbest = Infinity; a.leader = 0; a.draw.ledBy = undefined;
    a.flee = 0; a.timer = 0; a.st = A.Trot;
  }

  /** Brings in the horses whose ride is over: at the edge of sight, in the direction of their stable. */
  private arrivals(): void {
    const z = this.zone;
    for (let i = this.arriving.length - 1; i >= 0; i--) {
      const q = this.arriving[i];
      if (z.zoneT < q.at) continue;
      this.arriving.splice(i, 1);
      if (this.byId.has(q.spec.id)) continue;
      const pos = z.positionOf(q.person);
      if (!pos) continue;
      const away = Math.hypot(q.spec.homeX - pos.x, q.spec.homeZ - pos.z) || 1;
      const edge = Math.min(away, q.edge);
      const x = pos.x + ((q.spec.homeX - pos.x) / away) * edge, zz = pos.z + ((q.spec.homeZ - pos.z) / away) * edge;
      const a = this.spawn(q.spec, x, zz, false) ?? this.spawn(q.spec, pos.x + 40, pos.z, false);
      if (a) this.summonTo(a, q.person);
    }
  }

  /** One step of a called horse: trots to its owner by a path (looked for again now and then), walks the last paces, stands by. */
  private coming(a: Animal, dt: number): void {
    const z = this.zone;
    const who = z.motionOf(a.callee);
    if (!who) { a.callee = 0; a.cpath = null; a.st = A.Idle; return; }
    const dx = who.x - a.x, dz = who.z - a.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 2.4) {
      // here: stands by its owner, facing him; after a while it goes back to its ways
      a.cpath = null; a.cstuck = 0; a.cbest = Infinity;
      a.callT += dt;
      // (nobody wants her just now: she puts her head down and crops the grass)
      a.st = a.callT > 5 ? A.Graze : A.Idle;
      if (a.callT <= 5) a.yaw = turn(a.yaw, Math.atan2(dx, dz), 3 * dt);
      if (a.callT > 45) { a.callee = 0; a.anchorX = a.homeX = a.x; a.anchorZ = a.homeZ = a.z; a.area = 4; a.timer = 4; }
      return;
    }
    a.callT = 0;
    a.crepath -= dt;
    let tx = who.x, tz = who.z;
    if (d > 6) {
      if (a.crepath <= 0 || !a.cpath) {
        a.crepath = 1.4;
        a.cpath = z.nav.findPath({ x: a.x, z: a.z }, { x: who.x, z: who.z }, Math.min(600, d * 1.6 + 40));
        a.cidx = 1;
      }
      const path = a.cpath;
      if (path) {
        while (a.cidx < path.length - 1 && Math.hypot(path[a.cidx].x - a.x, path[a.cidx].z - a.z) < 1.4) a.cidx++;
        const w = path[Math.min(a.cidx, path.length - 1)];
        tx = w.x; tz = w.z;
      }
    } else a.cpath = null;
    const speed = d > 9 ? HORSE_TROT : Math.max(1.0, Math.min(HORSE_TROT, d * 0.45 + 0.6));
    let ang = Math.atan2(tx - a.x, tz - a.z);
    // she is wider than the man whose way she takes: a barrel by a house corner used to hold her there for good, a few paces off
    const x0 = a.x, z0 = a.z;
    if (a.cstuck > 0.8 && a.cstuck < 2.6) ang += (a.id & 1 ? 1 : -1) * (a.cstuck < 1.7 ? 1.25 : -1.25);
    a.yaw = turn(a.yaw, ang, 6 * dt);
    this.moveBy(a, Math.sin(ang) * speed * dt, Math.cos(ang) * speed * dt);
    const got = Math.hypot(a.x - x0, a.z - z0);
    if (a.cstuck >= 2.6) {
      // neither side is open to her: she shoulders past it, along the way a man would go
      const k = Math.max(0, speed * dt - got), wx = tx - a.x, wz = tz - a.z, w = Math.hypot(wx, wz) || 1;
      const nx = a.x + (wx / w) * k, nz = a.z + (wz / w) * k;
      if (z.nav.walkable(nx, nz) || a.cstuck > 5) { a.x = nx; a.z = nz; }
      a.cstuck += dt;
      if (a.cstuck > 7) { a.cstuck = 0; a.crepath = 0; a.cbest = d; }
    } else if (got < speed * dt * 0.35 || a.cstuck > 0.8) a.cstuck += dt;
    else a.cstuck = Math.max(0, a.cstuck - dt);
    a.st = speed > 2.6 ? A.Trot : A.Walk;
  }

  // ---- threats ----

  /** Starts a flight when a person comes closer than the animal tolerates. */
  private threat(a: Animal): void {
    const z = this.zone;
    const shy = a.info.shy;
    if (shy <= 0 || a.flee > 0) return;
    let best = shy * shy, bx = 0, bz = 0, found = false;
    const n = z.grid.query(a.x, a.z, shy, this.nb);
    for (let k = 0; k < n; k++) {
      const p = z.agentsArr[this.nb[k]];
      if (p.dead) continue;
      const dd = (p.x - a.x) ** 2 + (p.z - a.z) ** 2;
      if (dd < best) { best = dd; bx = p.x; bz = p.z; found = true; }
    }
    const pl = z.player;
    if (pl) {
      const dd = (pl.x - a.x) ** 2 + (pl.z - a.z) ** 2;
      if (dd < best) { best = dd; bx = pl.x; bz = pl.z; found = true; }
    }
    if (!found) return;
    // domestic animals only step aside; wild ones bolt
    const wildish = a.wild;
    a.flee = wildish ? 4 + 4 * hash01(a.id, a.counter) : 1.4;
    a.fleeFromX = bx; a.fleeFromZ = bz;
    if (a.kind === 'boar') a.hostile = Math.sqrt(best) < 6;
    if (a.kind === 'boar' && a.hostile) a.flee = 0;
  }

  /** A crash or a fire close by: everything that is not on a halter runs from it, cattle and hens too. */
  bolt(x: number, z: number, range: number): void {
    for (const a of this.list() as readonly Animal[]) {
      if (a.leader || a.yoke || a.hostile || Math.hypot(a.x - x, a.z - z) > range) continue;
      a.flee = 3 + 3 * hash01(a.id, a.counter); a.fleeFromX = x; a.fleeFromZ = z; a.panic = true;
    }
  }

  private fleeing(a: Animal, dt: number): void {
    a.flee -= dt;
    const dx = a.x - a.fleeFromX, dz = a.z - a.fleeFromZ;
    const dist = Math.hypot(dx, dz) || 1;
    // hares zigzag
    let ang = Math.atan2(dx, dz);
    if (a.kind === 'hare') ang += Math.sin(this.zone.zoneT * 5 + a.id) * 0.7;
    const wild = a.wild || a.panic, v = (wild ? a.info.run : a.info.trot) * (wild ? 0.85 : 1);
    this.moveBy(a, Math.sin(ang) * v * dt, Math.cos(ang) * v * dt);
    a.yaw = turn(a.yaw, ang, 9 * dt);
    a.st = wild ? A.Run : A.Trot;
    if ((!a.panic && dist > a.info.shy * 1.7) || a.flee <= 0) { a.flee = 0; a.panic = false; a.st = A.Idle; a.timer = 2 + 3 * hash01(a.id, a.counter); if (a.kind === 'boar') a.hostile = false; }
  }

  // ---- routine ----

  private routine(a: Animal, dt: number, night: boolean): void {
    const z = this.zone;
    const spec = a.spec;
    // dusk: folded animals head home and vanish
    // (the player's own horse stays by him, by night as by day)
    const his = a.kind === 'horse' && !!a.owner && a.owner === z.state.persons.get(z.state.run.playerId)?.household;
    if (!his && !a.wild && spec && a.nightHidden && night && a.timer < 0 && hash01(a.id, 9) < 0.9) {
      a.st = A.Home; a.tx = spec.homeX; a.tz = spec.homeZ;
      return;
    }
    // companions: dogs follow their owner, flocks follow the shepherd
    if (a.kind === 'dog' && !a.wild) { this.dog(a, dt, night); return; }
    if (a.shepherd) {
      const sh = z.positionOf(a.shepherd);
      if (sh) { a.anchorX = sh.x; a.anchorZ = sh.z; }
    }
    switch (a.st) {
      case A.Walk: case A.Trot:
        this.walkTo(a, dt, a.st === A.Trot ? a.info.trot : a.info.walk);
        return;
      case A.Lie: case A.Sleep:
        if (a.timer <= 0) { a.st = A.Idle; a.timer = 1 + 3 * hash01(a.id, a.counter); }
        return;
      default: break;
    }
    if (a.timer > 0) return;
    this.chooseNext(a, night);
  }

  private chooseNext(a: Animal, night: boolean): void {
    const z = this.zone;
    const r = hash01(a.id, a.counter * 7 + Math.floor(z.zoneT));
    const f = toDate(z.now).dayFraction;
    const hot = f > 0.45 && f < 0.58;
    const rest = night ? 0.7 : hot ? 0.3 : 0.08;
    const cat = a.kind === 'cat';
    if (r < rest) {
      a.st = night ? A.Sleep : A.Lie;
      a.timer = night ? 20 + 40 * hash01(a.id, a.counter) : 10 + 25 * hash01(a.id, a.counter);
      return;
    }
    // wander to another spot in the area (grazers drift slowly, birds peck about)
    const ax = a.anchorX || a.homeX, az = a.anchorZ || a.homeZ;
    const ang = hash01(a.id, a.counter * 3 + 1) * Math.PI * 2;
    const rr = Math.sqrt(hash01(a.id, a.counter * 3 + 2)) * a.area;
    a.tx = ax + Math.cos(ang) * rr; a.tz = az + Math.sin(ang) * rr;
    if (r < 0.55) {
      a.st = cat || a.kind === 'chicken' || a.kind === 'goose' ? A.Idle : A.Graze;
      a.timer = 3 + 9 * hash01(a.id, a.counter * 5);
      if (a.kind === 'chicken' || a.kind === 'goose') { a.st = A.Graze; a.timer = 2 + 5 * hash01(a.id, a.counter); }
      return;
    }
    a.st = A.Walk; a.timer = 0;
  }

  private walkTo(a: Animal, dt: number, speed: number): void {
    const dx = a.tx - a.x, dz = a.tz - a.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.6) { a.st = a.kind === 'chicken' || a.kind === 'goose' || a.kind === 'sheep' ? A.Graze : A.Idle; a.timer = 2 + 8 * hash01(a.id, a.counter); return; }
    const ang = Math.atan2(dx, dz);
    a.yaw = turn(a.yaw, ang, 6 * dt);
    this.moveBy(a, Math.sin(ang) * speed * dt, Math.cos(ang) * speed * dt);
    if (this.mr.blocked && hash01(a.id, a.counter) < 0.04) { a.st = A.Idle; a.timer = 1; }
  }

  private goHome(a: Animal, dt: number): void {
    const dx = a.tx - a.x, dz = a.tz - a.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 1.2) { a.dead = true; return; }
    const ang = Math.atan2(dx, dz);
    a.yaw = turn(a.yaw, ang, 6 * dt);
    this.moveBy(a, Math.sin(ang) * a.info.walk * 1.3 * dt, Math.cos(ang) * a.info.walk * 1.3 * dt);
    a.st = A.Home;
  }

  private dog(a: Animal, dt: number, night: boolean): void {
    const z = this.zone;
    const owner = a.followPerson;
    const ag = owner ? z.positionOf(owner) : null;
    let ax = a.homeX, az = a.homeZ, near = 3;
    if (ag && Math.hypot(ag.x - a.homeX, ag.z - a.homeZ) < 90) { ax = ag.x; az = ag.z; near = 2.6; }
    a.anchorX = ax; a.anchorZ = az;
    const dx = ax - a.x, dz = az - a.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (a.st === A.Lie || a.st === A.Sleep) {
      if (d > near + 3 || a.timer <= 0) { a.st = A.Idle; a.timer = 0.5; }
      return;
    }
    if (d > near + 2) {
      const sp = d > 14 ? a.info.run * 0.55 : d > 7 ? a.info.trot : a.info.walk * 1.2;
      const ang = Math.atan2(dx, dz);
      a.yaw = turn(a.yaw, ang, 8 * dt);
      this.moveBy(a, Math.sin(ang) * sp * dt, Math.cos(ang) * sp * dt);
      a.st = d > 14 ? A.Run : d > 7 ? A.Trot : A.Walk;
      return;
    }
    if (a.timer > 0) { if (a.st !== A.Idle) a.st = A.Idle; return; }
    const r = hash01(a.id, a.counter);
    if (night || r < 0.35) { a.st = night ? A.Sleep : A.Lie; a.timer = 12 + 25 * hash01(a.id, a.counter + 1); return; }
    // nose about near the owner
    const ang = hash01(a.id, a.counter + 2) * Math.PI * 2;
    a.tx = ax + Math.cos(ang) * (near - 0.5); a.tz = az + Math.sin(ang) * (near - 0.5);
    a.st = A.Walk;
    const ddx = a.tx - a.x, ddz = a.tz - a.z;
    this.moveBy(a, ddx * 0.2 * dt * 3, ddz * 0.2 * dt * 3);
    a.yaw = turn(a.yaw, Math.atan2(ddx, ddz), 6 * dt);
    a.timer = 1.5 + 4 * hash01(a.id, a.counter + 3);
    a.st = A.Idle;
  }

  /**
   * Wolves: they come up to the edge of sight, go round, and draw the ring in until they are upon him (combat/index.ts springs the
   * attack). They do not give ground to a man on foot. Among houses they let him be and go back to their wood.
   */
  private wolf(a: Animal, dt: number): void {
    const z = this.zone;
    const dx = a.x - z.focusX, dz = a.z - z.focusZ;
    const dist = Math.hypot(dx, dz) || 1;
    const s = z.world.nearestSettlement(z.focusX, z.focusZ);
    const inTown = Math.hypot(s.x - z.focusX, s.z - z.focusZ) < s.radius + 45 || !!z.sim.services.hero?.caged?.();
    a.hostile = true;
    a.hunting = !inTown && dist < 95;
    if (inTown || dist > 210) {
      // home to the wood
      a.stalk = 0;
      const hx = a.homeX - a.x, hz = a.homeZ - a.z;
      if (!a.summoned && Math.hypot(hx, hz) > 14) this.wolfGo(a, Math.atan2(hx, hz), a.info.trot, dt); else if (inTown && dist < 60) this.wolfGo(a, Math.atan2(dx, dz), a.info.trot, dt);
      else a.st = hash01(a.id, Math.floor(z.zoneT / 6)) < 0.3 ? A.Lie : A.Idle;
      return;
    }
    a.stalk = Math.min(1, a.stalk + dt / 11);
    const R = 40 - 27 * a.stalk + 4 * hash01(a.id, 3);
    a.circle += dt * (0.12 + 0.05 * hash01(a.id, 5));
    const ang = a.circle + hash01(a.pack, 2) * 6.28 + 0.5 * hash01(a.id, 9);
    const ex = z.focusX + Math.cos(ang) * R - a.x, ez = z.focusZ + Math.sin(ang) * R - a.z;
    const e = Math.hypot(ex, ez);
    if (e > 3) this.wolfGo(a, Math.atan2(ex, ez), e > 26 ? a.info.run * 0.72 : e > 8 ? a.info.trot * 1.5 : a.info.walk * 1.4, dt);
    else { a.yaw = turn(a.yaw, Math.atan2(-dx, -dz), 5 * dt); a.st = A.Idle; }
  }
  private wolfGo(a: Animal, dir: number, sp: number, dt: number): void {
    a.yaw = turn(a.yaw, dir, 6 * dt);
    this.moveBy(a, Math.sin(dir) * sp * dt, Math.cos(dir) * sp * dt);
    a.st = sp > a.info.trot * 1.6 ? A.Run : sp > a.info.walk * 1.5 ? A.Trot : A.Walk;
  }

  private moveBy(a: Animal, mx: number, mz: number): void {
    const z = this.zone;
    z.nav.move(a.x, a.z, mx, mz, a.info.radius, this.mr);
    if (a.info.radius > 0.24 && a.flee <= 0 && a.yoke === 0) z.bodies(a.x, a.z, this.mr, a.info.radius * 0.85, a.y, null, a);
    a.x = this.mr.x; a.z = this.mr.z;
  }

  // ---------------------------------------------------------------------------------------------
  // gathering: which beasts exist near the focus now
  // ---------------------------------------------------------------------------------------------

  private gather(full: boolean): void {
    const z = this.zone;
    this.gatherT = z.zoneT;
    const fx = z.focusX, fz = z.focusZ;
    const st = z.state;
    const night = this.isNight();
    const found: Array<{ s: Spec; d: number; x: number; z: number }> = [];
    for (const s of z.world.settlements) {
      if (Math.hypot(s.x - fx, s.z - fz) - s.radius > ENTER_RADIUS + 80) continue;
      const sp = z.places.of(s.id);
      if (!sp) continue;
      for (const hh of st.householdsIn(s.id)) {
        for (const spec of this.livestockOf(hh, s.id)) this.offer(spec, night, found);
      }
      for (const spec of this.commonsOf(s.id)) this.offer(spec, night, found);
      for (const spec of this.liveryOf(s.id)) this.offer(spec, night, found);
    }
    this.wildSpecs(night, found);
    // nearest first, within the cap
    found.sort((a, b) => a.d - b.d);
    let added = 0, total = 0;
    const of = new Map<AnimalKind, number>(), mine = st.persons.get(st.run.playerId)?.household ?? 0;
    for (const a of this.items) if (!a.summoned && !a.dead) { total++; of.set(a.kind, (of.get(a.kind) ?? 0) + 1); }
    for (const f of found) {
      const k = f.s.kind, own = mine !== 0 && f.s.household === mine;
      if (!own && ((of.get(k) ?? 0) >= KIND_CAP[k] || total >= MAX_ANIMALS)) {
        // the place of one of its kind that is far off and out of the way goes to the nearer one
        let far: Animal | null = null, fd = Math.max(120, f.d + 70);
        for (const a of this.items) {
          if (a.kind !== k || a.dead || a.summoned || a.claimed || a.leader || a.yoke || a.callee || a.tethered || (mine !== 0 && a.owner === mine)) continue;
          const d = this.distFocus(a);
          if (d > fd) { far = a; fd = d; }
        }
        if (!far) continue;
        far.dead = true; this.byId.delete(far.id); this.items.splice(this.items.indexOf(far), 1);
        total--; of.set(k, (of.get(k) ?? 1) - 1);
      } else if (total >= MAX_ANIMALS) break;
      if (!this.spawn(f.s, f.x, f.z, !!f.s.tethered)) continue;
      total++; of.set(k, (of.get(k) ?? 0) + 1);
      if (!full && ++added >= 24) break;
    }
  }

  /** Considers a spec: if it should be visible now, in range and not already present, queue it. */
  private offer(spec: Spec, night: boolean, found: Array<{ s: Spec; d: number; x: number; z: number }>): void {
    if (this.byId.has(spec.id) || this.gone.has(spec.id)) return;
    const z = this.zone;
    const info = KINDS[spec.kind];
    if (!spec.wild && night && info.nightHidden && !spec.tethered) return;
    // macro position: in the day's area, scattered by id and day
    const day = Math.floor(z.now);
    const useGraze = spec.hasGraze && !night;
    const cx = useGraze ? spec.grazeX : spec.homeX, cz = useGraze ? spec.grazeZ : spec.homeZ;
    const r = useGraze ? spec.grazeR : spec.yardR;
    const ang = hash01(spec.id, day * 3 + 1) * Math.PI * 2, rr = Math.sqrt(hash01(spec.id, day * 3 + 2)) * r;
    const x = cx + Math.cos(ang) * rr, zz = cz + Math.sin(ang) * rr;
    const d = Math.hypot(x - z.focusX, zz - z.focusZ);
    if (d > ENTER_RADIUS) return;
    found.push({ s: spec, d, x, z: zz });
  }

  private spawn(spec: Spec, x: number, zz: number, exact: boolean): Animal | null {
    const z = this.zone;
    const out = this.tmp;
    if (exact) { out.x = x; out.z = zz; } else if (!z.nav.nearestWalkable(x, zz, 6, out)) return null;
    const info = KINDS[spec.kind];
    const h = (k: number): number => hash01(spec.id, 40 + k);
    const season = toDate(z.now).season;
    const young = !spec.wild ? (season <= 1 && h(1) < 0.25 && spec.kind !== 'dog' && spec.kind !== 'cat' && spec.kind !== 'horse' && spec.kind !== 'ox') || (spec.kind === 'dog' && h(1) < 0.1) : season <= 1 && h(1) < 0.18 && spec.kind !== 'wolf';
    const draw: AnimalDrawItem = {
      id: spec.id, kind: spec.kind, x: out.x, y: z.nav.groundY(out.x, out.z), z: out.z, yaw: spec.yaw ?? h(2) * Math.PI * 2, anim: 'idle',
      animTime: h(3) * 5, moveSpeed: 0, scale: 0.94 + 0.12 * h(4), coat: info.coats[Math.floor(h(5) * info.coats.length) % info.coats.length],
      young, male: h(6) < 0.5, highlight: 0,
    };
    if (spec.tack) draw.tack = spec.tack;
    const a = new Animal(spec.id, spec.kind, draw);
    // the hero's own horse looks like the kind she is (sim/hero/mounts.ts)
    const own = spec.kind === 'horse' && spec.household ? z.sim.services.hero?.mount?.() : null;
    if (own && spec.household === z.state.persons.get(z.state.run.playerId)?.household) draw.coat = own.coat;
    if (BEAST_NAMES[spec.kind] && spec.wild) {
      a.level = z.sim.services.hero?.beastLevel?.(spec.id, out.x, out.z) ?? 0;
      if (a.level > 1) draw.scale *= Math.min(1.4, 1 + 0.012 * (a.level - 1));
    }
    a.x = out.x; a.z = out.z; a.y = draw.y; a.yaw = draw.yaw;
    a.owner = spec.household; a.wild = spec.wild; a.hostile = spec.hostile;
    a.homeX = spec.homeX; a.homeZ = spec.homeZ;
    a.anchorX = spec.hasGraze && !this.isNight() ? spec.grazeX : spec.homeX;
    a.anchorZ = spec.hasGraze && !this.isNight() ? spec.grazeZ : spec.homeZ;
    a.area = spec.hasGraze && !this.isNight() ? spec.grazeR : spec.yardR;
    a.followPerson = spec.kind === 'dog' ? spec.head : 0;
    a.shepherd = spec.shepherd;
    a.nightHidden = !spec.wild && info.nightHidden && !spec.tethered;
    a.livery = spec.livery ?? 0;
    a.tethered = !!spec.tethered;
    a.pack = spec.pack;
    a.circle = h(7) * 6.28;
    a.fleeFromX = x; a.fleeFromZ = zz;
    a.spec = spec;
    a.timer = h(8) * 6;
    a.counter = Math.floor(h(9) * 1000);
    a.st = this.isNight() && !spec.wild ? A.Sleep : hash01(spec.id, 77) < 0.5 ? A.Graze : A.Idle;
    if (spec.tethered) a.st = A.Idle;
    if (spec.kind === 'cat') a.st = hash01(spec.id, 78) < 0.6 ? A.Lie : A.Idle;
    this.items.push(a);
    this.byId.set(a.id, a);
    return a;
  }

  // ---- household livestock ----

  /**
   * The household's beasts for today. The list is kept for the day unless the household's stock of animals changes (a pig slaughtered,
   * sheep sold or bought): `animalSignature` is a cheap look at the stores, so a sale shows up within a few seconds.
   */
  private livestockOf(hh: Household, settlement: number): Spec[] {
    const z = this.zone;
    const day = Math.floor(z.now);
    const sig = animalSignature(hh);
    const hit = this.specCache.get(hh.id);
    if (hit && hit.day === day && hit.sig === sig) return hit.specs;
    const specs = this.buildLivestock(hh, settlement);
    // one bought on the day another was sold is there to be seen (they go by the same number)
    if (hit && this.gone.size) {
      const had = new Map<AnimalKind, number>(), n = new Map<AnimalKind, number>();
      for (const s of hit.specs) had.set(s.kind, (had.get(s.kind) ?? 0) + 1);
      for (const s of specs) { const i = n.get(s.kind) ?? 0; n.set(s.kind, i + 1); if (i >= (had.get(s.kind) ?? 0)) this.gone.delete(s.id); }
    }
    if (this.specCache.size > 3000) this.specCache.clear();
    this.specCache.set(hh.id, { day, sig, specs });
    return specs;
  }

  private buildLivestock(hh: Household, settlement: number): Spec[] {
    const z = this.zone;
    const st = z.state;
    const head: Person | undefined = st.persons.get(hh.head);
    const out: Spec[] = [];
    if (!head || head.death) return out;
    const sp = z.places.of(settlement);
    if (!sp) return out;
    const home = st.buildings.get(hh.home);
    // counts: the economy's holding when it has one, else plausible defaults
    let counts: Partial<Record<AnimalKind, number>> | null = null;
    try { counts = z.economy.holding(hh.id)?.livestock ?? null; } catch { counts = null; }
    const usual = defaultLivestock(hh, head, sp.settlement.kind);
    if (!counts) counts = usual;
    else {
      // the books keep only what is bought and sold: the dog at the door, the cat, the geese and a goat or two are the house's own
      counts = { ...counts };
      for (const k of ['dog', 'cat', 'goose', 'goat'] as const) counts[k] = Math.max(counts[k] ?? 0, usual[k] ?? 0);
    }
    // where the household's animals live
    let homeX = sp.settlement.x, homeZ = sp.settlement.z;
    if (home) {
      const o = { x: 0, z: 0, yaw: 0 };
      const def = home;
      frontPoint(def, 0, 0, o, 0);
      // the yard: beside and behind the house rather than in the street
      const behind = frontPoint(home, hash01(hh.id, 31) < 0.5 ? -4.5 : 4.5, -3.6, o, 0);
      homeX = behind.x; homeZ = behind.z;
    }
    // (two in three on the grazing nearest the houses)
    const par = sp.pastures.length ? sp.pastures[Math.floor(hash01(hh.id, 32) ** 2.6 * sp.pastures.length) % sp.pastures.length] : null;
    const gp = { x: 0, z: 0 };
    if (par) polyPoint(par.poly, hash01(hh.id, 33), 0.15 + 0.5 * hash01(hh.id, 34), gp);
    let shepherd = 0;
    if (head.career === 'shepherd') shepherd = head.id;
    let slot = 0;
    // the horses first: a great household's flocks used to fill every place, and its horses were never seen
    const order: AnimalKind[] = ['horse', 'sheep', 'ox', 'cow', 'goat', 'pig', 'goose', 'chicken', 'dog', 'cat'];
    for (const kind of order) {
      let n = Math.min(counts[kind] ?? 0, KIND_ROOM[kind] ?? 4);
      // a hero has one horse, and it is always the same one: hers is the only shape his household's stable ever shows
      if (kind === 'horse' && n > 1 && st.run.hero && hh.id === st.persons.get(st.run.playerId)?.household) n = 1;
      const grazer = kind === 'sheep' || kind === 'cow' || kind === 'ox' || kind === 'goat' || (kind === 'horse' && !(head.rankTier >= 5));
      const lordHorse = kind === 'horse' && head.rankTier >= 5;
      // geese go about the green in a flock; one house in two keeps its milch cow, and most their goats, on the grass behind the door
      const flock = kind === 'goose' && sp.settlement.kind !== 'city', toft = (kind === 'cow' && hash01(hh.id, 35) < 0.5) || (kind === 'goat' && hash01(hh.id, 36) < 0.7);
      for (let i = 0; i < n && slot < 24; i++, slot++) {
        out.push({
          id: 1_000_000 + hh.id * ID_SPAN + (KIND_BASE[kind] ?? 0) + i, kind, household: hh.id, owner: hh.id, settlement, head: head.id,
          shepherd: kind === 'sheep' ? shepherd : 0,
          homeX: flock ? sp.green.x + (hash01(hh.id, 37) - 0.5) * 26 : lordHorse && sp.lordSeat ? sp.lordSeat.x + 6 : homeX,
          homeZ: flock ? sp.green.z + (hash01(hh.id, 38) - 0.5) * 26 : lordHorse && sp.lordSeat ? sp.lordSeat.z + 6 : homeZ,
          yardR: kind === 'chicken' || kind === 'goose' ? 4.2 : kind === 'dog' || kind === 'cat' ? 3 : 5,
          grazeX: gp.x, grazeZ: gp.z, grazeR: kind === 'sheep' ? 11 : 15, hasGraze: !!par && grazer && !(toft && i === 0) && !(toft && kind === 'goat'),
          wild: false, hostile: false, pack: -1,
        });
      }
    }
    return out;
  }

  /** The village's common herd: a few sheep and cattle on the pasture, tended by whoever minds them. */
  private commonsOf(settlement: number): Spec[] {
    const z = this.zone;
    const day = Math.floor(z.now);
    const key = -settlement - 1;
    const hit = this.specCache.get(key);
    if (hit && hit.day === day) return hit.specs;
    const sp = z.places.of(settlement);
    const out: Spec[] = [];
    if (sp && sp.pastures.length && (sp.settlement.kind === 'village' || sp.settlement.kind === 'hamlet' || sp.settlement.kind === 'abbey')) {
      const par = sp.pastures[0];
      const gp = { x: 0, z: 0 };
      polyPoint(par.poly, 0.3, 0.3, gp);
      const nSheep = sp.settlement.kind === 'hamlet' ? 5 : 11, nCows = sp.settlement.kind === 'hamlet' ? 1 : 3;
      for (let i = 0; i < nSheep + nCows; i++) {
        out.push({
          id: 5_000_000 + settlement * 64 + i, kind: i < nSheep ? 'sheep' : 'cow', household: 0, owner: 0, settlement, head: 0, shepherd: 0,
          homeX: gp.x, homeZ: gp.z, yardR: 8, grazeX: gp.x, grazeZ: gp.z, grazeR: i < nSheep ? 12 : 16, hasGraze: true, wild: false, hostile: false, pack: -1,
        });
      }
    }
    // a few head at the edge of the houses as well, where the lane goes out to the grazing
    const at = sp && (sp.settlement.kind === 'village' || sp.settlement.kind === 'hamlet') ? this.laneEnd(sp.settlement) : null;
    if (at) {
      const herd: Array<[AnimalKind, number]> = sp!.settlement.kind === 'hamlet' ? [['cow', 2], ['sheep', 3]] : [['cow', 5], ['ox', 2], ['sheep', 6], ['goat', 3]];
      let i = 20;
      for (const [kind, n] of herd) for (let q = 0; q < n; q++, i++) {
        const o = { x: at.x + (kind === 'sheep' ? 9 : kind === 'goat' ? -9 : 0), z: at.z + (kind === 'sheep' ? 5 : 0) };
        out.push({
          id: 5_000_000 + settlement * 64 + i, kind, household: 0, owner: 0, settlement, head: 0, shepherd: 0, homeX: o.x, homeZ: o.z, yardR: 9,
          grazeX: o.x, grazeZ: o.z, grazeR: kind === 'sheep' || kind === 'goat' ? 9 : 13, hasGraze: true, wild: false, hostile: false, pack: -1,
        });
      }
    }
    this.specCache.set(key, { day, sig: 0, specs: out });
    return out;
  }

  /** Open grass just outside the houses of a village: no field, no tree, no road and no wall within some metres of it. */
  private laneEnd(s: { id: number; x: number; z: number; radius: number }): { x: number; z: number } | null {
    const w = this.zone.world, homes = this.zone.state.buildingsAt.get(s.id) ?? [];
    for (let r = s.radius * 0.7; r < s.radius + 120; r += 16) for (let i = 0; i < 14; i++) {
      const a = hash01(s.id, 64) * 6.28 + i * 2.399, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
      let ok = true;
      for (let k = 0; k < 9 && ok; k++) {
        const q = k * 0.785, e = k === 8 ? 0 : 13, px = x + Math.sin(q) * e, pz = z + Math.cos(q) * e, g = w.groundAt(px, pz);
        ok = (g === Ground.Grass || g === Ground.Meadow || g === Ground.Heath || g === Ground.Yard) && w.forestAt(px, pz) < 0.15 && w.waterSurfaceAt(px, pz) === null && w.walkCostAt(px, pz) < 6;
      }
      if (ok && homes.every((b) => Math.hypot(b.x - x, b.z - z) > 17)) return { x, z };
    }
    return null;
  }

  // ---- livery horses ----

  /**
   * The horses of a settlement's public stables (a stable that no household keeps: the livery the hero's first town has, owner's pass
   * Dec 2026): three tied at a rail before its door, day and night, for anyone to hire. Ids 7 000 000 + stable × 4 + i.
   */
  private liveryOf(settlement: number): Spec[] {
    const z = this.zone;
    const out: Spec[] = [];
    const list = z.state.buildingsAt.get(settlement);
    if (!list) return out;
    for (const b of list) {
      if (b.construction < 1) continue;
      const hitch = HITCHED[b.kind];
      if (hitch) { this.hitchedAt(b, hitch, settlement, out); continue; }
      // (a stable somebody keeps has horses at its rail too: they are for hire like any other)
      if (b.kind !== 'stable') continue;
      let first = -1;
      for (let i = 0; i < LIVERY_HORSES; i++) if (!this.byId.has(LIVERY_ID + b.id * 4 + i)) { first = i; break; }
      if (first < 0) continue;
      const spots = liverySpots(b, (x, zz) => z.nav.walkable(x, zz));
      for (let i = first; i < spots.length; i++) {
        out.push({
          id: LIVERY_ID + b.id * 4 + i, kind: 'horse', household: 0, owner: 0, settlement, head: 0, shepherd: 0,
          homeX: spots[i].x, homeZ: spots[i].z, yardR: 0, grazeX: 0, grazeZ: 0, grazeR: 0, hasGraze: false, wild: false, hostile: false, pack: -1,
          livery: b.id, tethered: true, yaw: spots[i].yaw,
        });
      }
    }
    return out;
  }

  /** Before a tavern, a market hall, a lord's door: the horses of those who are inside, saddled and tied, facing the wall. */
  private hitchedAt(b: { id: number; kind: BuildingKind; x: number; z: number; rot: number }, most: number, settlement: number, out: Spec[]): void {
    const z = this.zone;
    const n = Math.min(most, Math.floor(hash01(b.id, Math.floor(z.now), 61) * (most + 1.4)));
    const def = BUILDINGS[b.kind], side = hash01(b.id, 62) < 0.5 ? -1 : 1;
    const props = z.sched.yards.of(b as import('../sim/state').BuildingState)?.props ?? [];
    // clear of the door, one beside the other; where the tables and the tubs have the front, along an end wall
    const fits = (o: { x: number; z: number; yaw: number }): boolean => {
      const sx = Math.sin(o.yaw), sz = Math.cos(o.yaw);
      return [-1.1, 0, 0.9].every((k) => z.nav.walkable(o.x + sx * k, o.z + sz * k) && props.every((q) => Math.hypot(q.x - o.x - sx * k, q.z - o.z - sz * k) > 1.7));
    };
    const at = (turn: number, i: number): { x: number; z: number; yaw: number } => {
      const o = { x: 0, z: 0, yaw: 0 };
      if (turn === 0) frontPoint(b, side * Math.max(2.4, def.w / 2 - 0.9 - i * 1.5), def.d / 2 + 2.3, o, Math.PI);
      else frontPoint({ kind: b.kind, x: b.x, z: b.z, rot: b.rot + turn }, (i - (n - 1) / 2) * 1.6, def.w / 2 + 2.3, o, Math.PI);
      return o;
    };
    const turn = [0, side * Math.PI / 2, -side * Math.PI / 2].find((t) => { for (let i = 0; i < n; i++) if (!fits(at(t, i))) return false; return true; });
    if (turn === undefined) return;
    for (let i = 0; i < n; i++) {
      const id = HITCH_ID + b.id * 4 + i;
      if (this.byId.has(id)) continue;
      const o = at(turn, i);
      out.push({
        id, kind: 'horse', household: 0, owner: 0, settlement, head: 0, shepherd: 0, homeX: o.x, homeZ: o.z, yardR: 0, grazeX: 0, grazeZ: 0, grazeR: 0, hasGraze: false,
        wild: false, hostile: false, pack: -1, tethered: true, yaw: o.yaw, tack: 1,
      });
    }
  }

  // ---- wildlife ----

  private wildSpecs(night: boolean, found: Array<{ s: Spec; d: number; x: number; z: number }>): void {
    const z = this.zone;
    const fx = z.focusX, fz = z.focusZ;
    const cx0 = Math.floor((fx - ENTER_RADIUS) / CHUNK_SIZE), cx1 = Math.floor((fx + ENTER_RADIUS) / CHUNK_SIZE);
    const cz0 = Math.floor((fz - ENTER_RADIUS) / CHUNK_SIZE), cz1 = Math.floor((fz + ENTER_RADIUS) / CHUNK_SIZE);
    const winter = toDate(z.now).season === 3;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const specs = this.chunkWildlife(cx, cz);
        if (!specs) continue;
        for (const sp of specs) {
          // (by day two packs in three lie up, out of winter)
          if (sp.kind === 'wolf' && !(night || winter) && hash01(sp.pack, Math.floor(z.now), 5) < 0.62) continue;
          if (this.byId.has(sp.id)) continue;
          // time of day: foxes and boar are about at night too; deer rest but stay visible
          const d = Math.hypot(sp.homeX - fx, sp.homeZ - fz);
          if (d > ENTER_RADIUS) continue;
          const a = hash01(sp.id, Math.floor(z.now) * 5 + 3) * Math.PI * 2, r = Math.sqrt(hash01(sp.id, Math.floor(z.now) * 5 + 4)) * sp.yardR;
          found.push({ s: sp, d, x: sp.homeX + Math.cos(a) * r, z: sp.homeZ + Math.sin(a) * r });
        }
      }
    }
  }

  /** Dev tools: the home of the nearest wild animal of a kind within `radius` (m) of a point, or null. */
  findWildlife(kind: AnimalKind, x: number, z: number, radius: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, bd = radius * radius;
    const c0x = Math.floor((x - radius) / CHUNK_SIZE), c1x = Math.floor((x + radius) / CHUNK_SIZE);
    const c0z = Math.floor((z - radius) / CHUNK_SIZE), c1z = Math.floor((z + radius) / CHUNK_SIZE);
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const specs = this.chunkWildlife(cx, cz);
        if (!specs) continue;
        for (const sp of specs) {
          if (sp.kind !== kind) continue;
          const d = (sp.homeX - x) ** 2 + (sp.homeZ - z) ** 2;
          if (d < bd) { bd = d; best = { x: sp.homeX, z: sp.homeZ }; }
        }
      }
    }
    return best;
  }

  /** The wildlife of a 64 m chunk, a pure function of the world (cached). */
  private chunkWildlife(cx: number, cz: number): Spec[] | null {
    const key = cz * CHUNKS_PER_SIDE + cx;
    if (this.wildCache.has(key)) return this.wildCache.get(key) ?? null;
    const z = this.zone;
    const w = z.world;
    let result: Spec[] | null = null;
    const mx = (cx + 0.5) * CHUNK_SIZE, mz = (cz + 0.5) * CHUNK_SIZE;
    if (cx >= 0 && cz >= 0 && cx < CHUNKS_PER_SIDE && cz < CHUNKS_PER_SIDE) {
      const biome = w.biomeAt(mx, mz);
      const forest = w.forestAt(mx, mz);
      const wet = biome === Biome.Sea || biome === Biome.Lake || biome === Biome.River || w.waterSurfaceAt(mx, mz) !== null;
      if (!wet && w.walkCostAt(mx, mz) < 50) {
        const near = w.nearestSettlement(mx, mz);
        const away = Math.hypot(near.x - mx, near.z - mz) - near.radius;
        // owner's pass (Dec 2026): the country between the places has game in it — one need not walk a mile into the woods for a hare
        const out: Spec[] = [];
        const h = (k: number): number => hash01(cx * 31 + 7, cz * 17 + 3, k);
        const rough = biome === Biome.Heath || biome === Biome.Moor || biome === Biome.Upland;
        const mk = (kind: AnimalKind, n: number, idx: number, area: number, pack: number): void => {
          for (let i = 0; i < n; i++) {
            out.push({
              id: 9_000_000 + key * 16 + idx + i, kind, household: 0, owner: 0, settlement: -1, head: 0, shepherd: 0,
              homeX: mx + (h(60 + idx) - 0.5) * 40, homeZ: mz + (h(61 + idx) - 0.5) * 40, yardR: area,
              grazeX: 0, grazeZ: 0, grazeR: 0, hasGraze: false, wild: true, hostile: kind === 'wolf', pack,
            });
          }
        };
        if (forest > 0.14 && away > 90 && h(1) < 0.55 * Math.min(1, forest + 0.35)) mk('deer', 2 + Math.floor(h(2) * 4), 0, 38, -1);
        if (forest > 0.35 && away > 130 && h(3) < 0.22) mk('boar', 1 + Math.floor(h(4) * 3), 6, 30, -1);
        if (forest > 0.12 && away > 70 && h(5) < 0.07) mk('fox', 1, 11, 45, -1);
        if ((rough || forest < 0.3) && away > 45 && h(6) < 0.26) mk('hare', 1 + Math.floor(h(7) * 2), 9, 30, -1);
        // wolves: in the woods away from the villages, by day as by night
        if (forest > 0.45 && away > 380 && h(8) < 0.17) mk('wolf', 2 + Math.floor(h(9) * 3), 12, 25, key);
        result = out.length ? out : null;
      }
    }
    if (this.wildCache.size > 4000) this.wildCache.clear();
    this.wildCache.set(key, result);
    return result;
  }
}

// ---------------------------------------------------------------------------------------------
// defaults
// ---------------------------------------------------------------------------------------------

/** What a household of this kind plausibly keeps, when the economy has no holding to say. */
export function defaultLivestock(hh: Household, head: Person, kind: string): Partial<Record<AnimalKind, number>> {
  const h = (k: number): number => hash01(hh.id, 500 + k);
  const out: Partial<Record<AnimalKind, number>> = {};
  const rural = kind === 'village' || kind === 'hamlet' || kind === 'castle' || kind === 'abbey' || kind === 'priory' || kind === 'nunnery';
  const dog = (p: number): void => { if (h(8) < p) out.dog = 1; };
  const cat = (p: number): void => { if (h(9) < p) out.cat = 1; };
  switch (head.career) {
    case 'farmer': case 'yeoman':
      if (rural) {
        out.ox = head.rankTier >= 2 || head.careerStage >= 1 ? 1 + (h(1) < 0.5 ? 1 : 0) : h(1) < 0.4 ? 1 : 0;
        if (h(2) < 0.55) out.pig = 1 + (h(7) < 0.25 ? 1 : 0);
        out.chicken = 2 + Math.floor(h(3) * 3);
        if (h(4) < 0.45) out.cow = 1;
        if (h(5) < 0.2) out.goose = 2 + Math.floor(h(6) * 3);
        if (h(10) < 0.16) out.goat = 2 + Math.floor(h(11) * 2);
      } else { out.chicken = 2 + Math.floor(h(3) * 4); if (h(2) < 0.3) out.pig = 1; }
      dog(0.4); cat(0.3);
      break;
    case 'cottar': case 'labourer':
      if (h(1) < 0.5) out.chicken = 2 + Math.floor(h(3) * 2);
      if (h(2) < 0.3) out.pig = 1;
      if (h(4) < 0.12) out.cow = 1;
      if (rural && h(10) < 0.24) out.goat = 1 + Math.floor(h(11) * 2);
      dog(0.25); cat(0.3);
      break;
    case 'shepherd': out.sheep = 10 + Math.floor(h(1) * 15); out.chicken = 2; dog(1); break;
    case 'swineherd': out.pig = 5 + Math.floor(h(1) * 6); dog(0.7); break;
    case 'woodward': out.pig = 1; out.chicken = 3; dog(0.8); break;
    case 'knight': case 'lord': case 'noble':
      out.horse = head.rankTier >= 6 ? 2 + Math.floor(h(1) * 2) : 1 + (h(1) < 0.5 ? 1 : 0);
      out.dog = 1 + (h(2) < 0.4 ? 1 : 0); cat(0.3);
      break;
    case 'lady': out.dog = 1; break;
    case 'priest': out.chicken = 3; if (h(1) < 0.3) out.cow = 1; cat(0.4); break;
    case 'miller': out.pig = 1; out.chicken = 3; dog(0.5); cat(0.5); break;
    case 'monk': case 'nun': case 'abbot': case 'prior': break;
    default:
      if (rural && h(1) < 0.35) out.chicken = 2 + Math.floor(h(3) * 2);
      else if (h(1) < 0.2) out.chicken = 2;
      if (h(2) < 0.06) out.pig = 1;
      dog(0.15); cat(0.3);
  }
  if (hh.kind === 'monastic') { out.sheep = 6; out.cow = 2; out.pig = 2; out.chicken = 5; out.goose = 3; }
  return out;
}

function turn(cur: number, target: number, maxStep: number): number {
  let d = target - cur;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  if (Math.abs(d) <= maxStep) return target;
  return cur + (d > 0 ? maxStep : -maxStep);
}

void clamp; void smoothstep; void St;
