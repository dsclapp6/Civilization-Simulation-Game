// A person's own round of small jobs through half a day (docs/WORK.md): water from the well, the hens, the step to sweep, bread
// fetched hot from the bakehouse, a word with a neighbour, a blade waited for at the smith's — each for its own short while, in an
// order that is the person's and the day's. Nobody stands talking for hours, and nobody shares a place: whatever only one can stand
// at is taken by the person who comes to it first (the `slot` the schedule hands in). A round is a list of the same stops as a
// workshop's (sim/workyards.ts), walked by behaviour.ts at the person's own pace.
import { BUILDINGS, type BuildingKind } from '../content/types';
import { hash01 } from '../core/math';
import type { AnimState, CarryLook } from '../core/view';
import type { BuildingState, Person } from '../sim/state';
import type { WorkYards, YardCounter, YardStop } from '../sim/workyards';
import { doorStand, frontPoint, type DoorPoint } from './geometry';
import type { SettlementPlaces } from './places';

export type RoundKind = 'labour' | 'home' | 'elder' | 'evening' | 'holiday' | 'soldier';

interface Job {
  id: string;
  /** How likely it is next to the others. */
  w: number;
  /** Only men, only women. */
  sex?: 'm' | 'f';
}

interface Ctx {
  p: Person; day: number; half: number; home: BuildingState | null; sp: SettlementPlaces;
  /** Random numbers of this person's half day. */
  r: (k: number) => number;
}

/** Nobody goes farther than this from home for a small job (m). */
const REACH = 130;

export class Itineraries {
  readonly d: DoorPoint = { x: 0, z: 0, yaw: 0 };
  private readonly cache = new Map<string, readonly YardStop[]>();

  constructor(
    readonly yards: WorkYards,
    /** The free place (0 … n−1) of a thing that this person has for the half day, or −1 when all are taken. */
    readonly slot: (key: string, person: number, n: number) => number,
    readonly garden: (home: BuildingState, sp: SettlementPlaces, p: Person) => { x: number; z: number } | null,
  ) {}

  /** The round of this person for the half day (fewer than two stops: nothing here for them to go round). */
  of(kind: RoundKind, p: Person, day: number, half: number, home: BuildingState | null, sp: SettlementPlaces): readonly YardStop[] {
    const key = `${kind}:${p.id}:${day * 4 + half}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const c: Ctx = { p, day, half, home, sp, r: (k) => hash01(p.id, day * 29 + half * 7 + k, 611) };
    const pool = POOLS[kind].filter((j) => !j.sex || j.sex === p.sex);
    // drawn without putting back: each job once in a round
    const order = pool.map((j) => ({ j, k: Math.pow(hash01(p.id, day * 13 + half + j.id.length * 7 + j.id.charCodeAt(0) * 3 + j.id.charCodeAt(j.id.length - 1), 613), 1 / j.w) })).sort((a, b) => b.k - a.k);
    const out: YardStop[] = [];
    let jobs = 0;
    for (const { j } of order) {
      if (jobs >= 6) break;
      const s = JOBS[j.id].call(this, c);
      if (s.length === 0) continue;
      out.push(...s); jobs++;
    }
    if (this.cache.size > 1500) this.cache.clear();
    // (each begins somewhere else in his round, at the start of a job)
    const at = out.length > 1 ? Math.floor(c.r(2) * out.length) % out.length : 0;
    const k0 = Math.max(0, out.findIndex((s, i) => i >= at && s.carry === 'none' && s.main === 'none' && !s.wait));
    const turned = k0 > 0 ? [...out.slice(k0), ...out.slice(0, k0)] : out;
    this.cache.set(key, turned);
    return turned;
  }

  // ---- places ----

  free(x: number, z: number, settlement: number, r = 0.45): boolean { return this.yards.clear(x, z, r, { id: -1, settlement }, false); }

  near(c: Ctx, b: { x: number; z: number }): boolean {
    const h = c.home ?? c.sp.settlement;
    return Math.hypot(b.x - h.x, b.z - h.z) < REACH;
  }

  stop(x: number, z: number, yaw: number, anim: AnimState, seconds: number, label: string, o: Partial<YardStop> = {}): YardStop {
    return { x, z, yaw, anim, main: 'none', off: 'none', carry: 'none', seconds, label, ...o };
  }

  /** At the household's own front, `i` steps along it. */
  front(c: Ctx, i: number, depth: number): DoorPoint | null {
    if (!c.home) return null;
    const def = BUILDINGS[c.home.kind];
    // (each of the family his own part of the yard)
    const k = this.slot(`yard:${c.home.id}:${i}`, c.p.id, 3);
    if (k < 0) return null;
    frontPoint(c.home, (i - 1.5) * (def.w / 4 + 0.4) + (k - 1) * 0.9, def.d / 2 + depth + (k % 2) * 0.8, this.d, 0);
    return this.free(this.d.x, this.d.z, c.home.settlement) ? this.d : null;
  }

  /** One of `n` places round a thing, facing it; null when they are all taken. */
  ring(c: Ctx, key: string, x: number, z: number, radius: number, n: number): DoorPoint | null {
    const k = this.slot(key, c.p.id, n);
    if (k < 0) return null;
    const a = (k / n) * Math.PI * 2 + hash01(Math.round(x), Math.round(z)) * 6;
    const px = x + Math.sin(a) * radius, pz = z + Math.cos(a) * radius;
    if (!this.free(px, pz, c.sp.settlement.id, 0.3)) return null;
    this.d.x = px; this.d.z = pz; this.d.yaw = a + Math.PI;
    return this.d;
  }

  /** Where one waits to be served at a workshop's yard, or null when somebody is before him. */
  counter(c: Ctx, kinds: readonly ('smithy' | 'bakehouse')[]): { b: BuildingState; q: YardCounter } | null {
    for (const b of c.sp.all(kinds)) {
      if (!this.near(c, b)) continue;
      const y = this.yards.of(b), q = y?.counter;
      if (!q || q.total <= 0) continue;
      if (this.slot(`counter:${b.id}`, c.p.id, 1) === 0) return { b, q };
    }
    return null;
  }

  /** Waits in front of the yard until he is served, and takes the thing. */
  served(c: Ctx, kinds: readonly ('smithy' | 'bakehouse')[], after: Partial<YardStop>): YardStop[] {
    const s = this.counter(c, kinds);
    if (!s) return [];
    const t = s.q.stand;
    return [
      this.stop(t.x, t.z, t.yaw, 'idle', 110, `Waiting for ${s.q.what}`, { wait: { b: s.b.id, total: s.q.total, at: s.q.at + 2.5 } }),
      this.stop(t.x, t.z, t.yaw, 'talk', 4, `Paying for ${s.q.what}`, { main: s.q.main, carry: s.q.carry }),
      this.stop(t.x, t.z, t.yaw + Math.PI, 'idle', 3, `Looking over ${s.q.what}`, { main: s.q.main, carry: s.q.carry, ...after }),
    ];
  }

  /** Something carried from one building to another: lifted at the one's door, set down at the other's. */
  load(c: Ctx, from: readonly BuildingKind[], to: readonly BuildingKind[], what: CarryLook, up: string, down: string, salt: number): YardStop[] {
    const a = this.pick(c, from, 40 + salt), b = this.pick(c, to, 50 + salt, a?.id);
    if (!a || !b || Math.hypot(a.x - b.x, a.z - b.z) > REACH * 1.6) return [];
    const s = this.atDoor(c, a, 'out');
    if (!s) return [];
    const one = this.stop(s.x, s.z, s.yaw + Math.PI, 'work_lift', 7, up);
    const t = this.atDoor(c, b, 'in');
    return t ? [one, this.stop(t.x, t.z, t.yaw + Math.PI, 'work_lift', 5, down, { carry: what })] : [];
  }

  pick(c: Ctx, kinds: readonly BuildingKind[], salt: number, not = -1): BuildingState | null {
    const l = c.sp.all(kinds).filter((b) => b.id !== not);
    return l.length ? l[Math.floor(c.r(salt) * l.length) % l.length] : null;
  }

  /** One of the few places before a door, to one side of it. */
  atDoor(c: Ctx, b: BuildingState, what: string): DoorPoint | null {
    const k = this.slot(`${what}:${b.id}`, c.p.id, 10);
    if (k < 0) return null;
    frontPoint(b, (k % 2 ? 1 : -1) * (1.0 + Math.floor(k / 2) * 0.75), BUILDINGS[b.kind].d / 2 + (what === 'out' ? 0.7 : 1.5), this.d, 0);
    return this.free(this.d.x, this.d.z, b.settlement, 0.2) ? this.d : null;
  }

  homeStep(c: Ctx, label: string, o: Partial<YardStop>, seconds = 3): YardStop[] {
    if (!c.home) return [];
    doorStand(c.home, this.d, 0.35);
    return [this.stop(this.d.x, this.d.z, this.d.yaw + Math.PI, 'work_lift', seconds, label, o)];
  }
}

type Make = (this: Itineraries, c: Ctx) => YardStop[];

/** A knot of people talking for a little while: a place in it, or none when it is full. */
const knot = (key: string, at: (c: Ctx) => { x: number; z: number } | null, radius: number, n: number, seconds: number, label: string, sit = false): Make => function (c) {
  const q = at(c);
  if (!q || !this.near(c, q)) return [];
  const s = this.ring(c, `${key}:${c.sp.settlement.id}`, q.x, q.z, radius, n);
  return s ? [this.stop(s.x, s.z, s.yaw, sit ? 'sit' : 'talk', seconds * (0.7 + 0.6 * c.r(3)), label, sit ? { seat: 0.35 } : {})] : [];
};

const well = (c: Ctx): BuildingState | null => c.sp.first('well');

const JOBS: Record<string, Make> = {
  // ---- house and yard ----
  water(c) {
    const w = well(c);
    if (!w || !this.near(c, w)) return [];
    const s = this.ring(c, `draw:${w.id}`, w.x, w.z, 1.55, 6);
    return s ? [this.stop(s.x, s.z, s.yaw, 'work_lift', 12, 'Drawing water', {}), ...this.homeStep(c, 'Bringing in the water', { carry: 'bucket' })] : [];
  },
  sweep(c) { const s = this.front(c, 1, 1.4); return s ? [this.stop(s.x, s.z, s.yaw, 'work_rake', 35, 'Sweeping the yard', { main: 'rake' })] : []; },
  hens(c) { const s = this.front(c, 3, 2.8); return s ? [this.stop(s.x, s.z, s.yaw, 'work_sow', 28, 'Feeding the hens', { carry: 'basket' })] : []; },
  spin(c) { const s = this.front(c, 0, 1.2); return s ? [this.stop(s.x, s.z, s.yaw, 'work_spin', 70, 'Spinning at the door', { main: 'distaff' })] : []; },
  mend(c) { const s = this.front(c, 0, 1.2); return s ? [this.stop(s.x, s.z, s.yaw, 'sit', 45, 'Mending a harness', { main: 'dagger', seat: 0.35 })] : []; },
  garden(c) {
    const g = c.home ? this.garden(c.home, c.sp, c.p) : null;
    if (!g || !this.near(c, g)) return [];
    const x = g.x, z = g.z, a = c.r(4) * 6.28;
    return [this.stop(x, z, a, c.r(5) < 0.5 ? 'work_dig' : 'work_hoe', 60, 'Working in the garden', { main: c.r(5) < 0.5 ? 'spade' : 'hoe' })];
  },
  wood(c) { const s = this.front(c, 3, 3.6); return s ? [this.stop(s.x, s.z, s.yaw, 'work_lift', 14, 'Gathering kindling', {}), ...this.homeStep(c, 'Bringing in the wood', { carry: 'bundle_wood' })] : []; },
  // ---- out in the place ----
  bread(c) {
    const s = this.served(c, ['bakehouse'], {});
    return s.length ? [...s, ...this.homeStep(c, 'Bringing home the bread', { carry: 'basket' })] : [];
  },
  market(c) {
    const m = c.sp.marketCentre;
    if (!c.sp.hasMarketBuildings || !this.near(c, m)) return [];
    const a = c.r(6) * 6.28, r = 3 + 6 * c.r(7), x = m.x + Math.cos(a) * r, z = m.z + Math.sin(a) * r;
    if (!this.free(x, z, c.sp.settlement.id)) return [];
    return [this.stop(x, z, a + Math.PI, 'idle', 22, 'Looking over the stalls', { carry: 'basket' }), ...this.homeStep(c, 'Putting away the shopping', { carry: 'basket' })];
  },
  gossip: knot('gossip', well, 2.5, 5, 34, 'A word at the well'),
  neighbour(c) {
    if (!c.home) return [];
    const list = c.sp.buildings.filter((b) => b.id !== c.home!.id && b.kind === c.home!.kind && Math.hypot(b.x - c.home!.x, b.z - c.home!.z) < 60);
    if (!list.length) return [];
    const b = list[Math.floor(c.r(8) * list.length) % list.length];
    doorStand(b, this.d, 1.5);
    const s = this.ring(c, `call:${b.id}`, this.d.x, this.d.z, 0.75, 3);
    return s ? [this.stop(s.x, s.z, s.yaw, 'talk', 32, 'Calling on a neighbour', {})] : [];
  },
  prayer(c) {
    const ch = c.sp.church;
    if (!ch || !this.near(c, ch)) return [];
    const k = this.slot(`pray:${ch.id}`, c.p.id, 5);
    if (k < 0) return [];
    frontPoint(ch, (k - 2) * 1.0, BUILDINGS[ch.kind].d / 2 + 2.2 + (k % 2) * 0.8, this.d, Math.PI);
    return [this.stop(this.d.x, this.d.z, this.d.yaw, 'kneel', 24, 'Saying a prayer', {})];
  },
  // ---- a labourer's jobs about a town ----
  haul(c) { return this.load(c, ['warehouse', 'dock', 'granary', 'barn', 'market_hall'], ['bakehouse', 'brewhouse', 'tavern', 'alehouse', 'market_hall', 'watermill', 'windmill'], 'sack', 'Loading sacks', 'Delivering a sack', 0); },
  casks(c) { return this.load(c, ['brewhouse', 'alehouse', 'warehouse', 'dock'], ['tavern', 'alehouse', 'manor_house', 'barracks', 'guildhall'], 'barrel', 'Fetching a cask', 'Setting down the cask', 1); },
  timber(c) { return this.load(c, ['sawpit', 'carpenter', 'lumber_camp', 'warehouse'], ['smithy', 'bakehouse', 'barracks', 'carpenter', 'church'], 'bundle_wood', 'Loading firewood', 'Stacking the firewood', 2); },
  stones(c) { return this.load(c, ['church', 'cathedral', 'warehouse', 'gatehouse'], ['gatehouse', 'guildhall', 'church', 'market_hall', 'townhouse'], 'stone', 'Lifting a stone', 'Laying the stone by', 3); },
  street(c) {
    const s = c.sp.settlement, out: YardStop[] = [];
    const k = this.slot(`street:${s.id}`, c.p.id, 12);
    if (k < 0) return [];
    for (let i = 0; i < 2; i++) {
      const a = (k / 12) * 6.28 + i * 0.15, r = s.radius * (0.18 + 0.12 * (k % 4)), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (this.free(x, z, s.id)) out.push(this.stop(x, z, a + i, 'work_rake', 26, 'Clearing the street', { main: 'rake' }));
    }
    return out;
  },
  yard(c) {
    // in the yard of a workshop or a hall: a cart to unload, a heap to shift
    const b = this.pick(c, ['warehouse', 'guildhall', 'market_hall', 'stable', 'brewhouse', 'smithy', 'tavern', 'bakehouse', 'church'], 60);
    const k = b ? this.slot(`shift:${b.id}`, c.p.id, 4) : -1;
    if (!b || k < 0) return [];
    const def = BUILDINGS[b.kind], side = k % 2 ? 1 : -1;
    frontPoint(b, side * (def.w / 2 + 1.5), (k < 2 ? 0.25 : -0.25) * def.d, this.d, 0);
    if (!this.free(this.d.x, this.d.z, b.settlement)) return [];
    return [this.stop(this.d.x, this.d.z, this.d.yaw + (side * Math.PI) / 2, k < 2 ? 'work_dig' : 'work_rake', 40, k < 2 ? 'Shifting a heap' : 'Tidying the yard', { main: k < 2 ? 'spade' : 'rake' })];
  },
  bite: knot('bite', (c) => { const w = c.sp.choose(['warehouse', 'market_hall', 'barn', 'dock'], c.p.id); if (!w) return null; const q = { x: 0, z: 0, yaw: 0 }; doorStand(w, q, 4); return { x: q.x, z: q.z }; }, 1.0, 4, 25, 'Resting from the work', true),
  // ---- rest ----
  sit(c) { const s = this.front(c, 2, 1.0); return s ? [this.stop(s.x, s.z, s.yaw, 'sit', 55, 'Sitting in the sun', { seat: 0.4 })] : []; },
  stroll(c) {
    const g = c.sp.green, out: YardStop[] = [];
    if (!this.near(c, g)) return [];
    for (let i = 0; i < 3; i++) {
      const a = c.r(10) * 6.28 + i * 2.1, r = 8 + 10 * c.r(11 + i), x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r;
      if (this.free(x, z, c.sp.settlement.id)) out.push(this.stop(x, z, a + 2, 'idle', 8 + 8 * c.r(15 + i), 'Taking the air', {}));
    }
    return out;
  },
  green: knot('green', (c) => c.sp.green, 1.3, 5, 45, 'Chatting on the green'),
  dice: knot('dice', (c) => { const b = c.sp.first('barracks') ?? c.sp.alehouses[0] ?? null; if (!b) return null; const q = { x: 0, z: 0, yaw: 0 }; frontPoint(b, -BUILDINGS[b.kind].w / 2 - 1.8, BUILDINGS[b.kind].d / 2 + 1.0, q, 0); return q; }, 1.0, 4, 60, 'Dicing', true),
  tale: knot('tale', (c) => { const b = c.sp.first('barracks') ?? c.sp.first('gatehouse'); if (!b) return null; const q = { x: 0, z: 0, yaw: 0 }; doorStand(b, q, 3); return q; }, 1.15, 4, 40, 'Swapping tales'),
  // ---- men at arms off duty ----
  blade(c) {
    const s = this.served(c, ['smithy'], { anim: 'attack_slash', seconds: 3.4, label: 'Trying the balance' });
    return s;
  },
  kit(c) {
    const b = c.sp.first('barracks') ?? c.sp.first('gatehouse') ?? c.home;
    if (!b) return [];
    const k = this.slot(`kit:${b.id}`, c.p.id, 4);
    if (k < 0) return [];
    frontPoint(b, BUILDINGS[b.kind].w / 2 - 0.8 - k * 1.3, BUILDINGS[b.kind].d / 2 + 0.7, this.d, 0);
    return this.free(this.d.x, this.d.z, b.settlement, 0.2) ? [this.stop(this.d.x, this.d.z, this.d.yaw, 'sit', 60, k % 2 ? 'Oiling his mail' : 'Whetting his sword', { main: k % 2 ? 'none' : 'sword', seat: 0.4 })] : [];
  },
  ration(c) {
    const b = c.sp.first('barracks'), w = well(c);
    if (!b || !w || Math.hypot(b.x - w.x, b.z - w.z) > REACH) return [];
    const s = this.ring(c, `draw:${w.id}`, w.x, w.z, 1.55, 6);
    if (!s) return [];
    const a = this.stop(s.x, s.z, s.yaw, 'work_lift', 12, 'Drawing water for the barracks', {});
    doorStand(b, this.d, 0.4);
    return [a, this.stop(this.d.x, this.d.z, this.d.yaw + Math.PI, 'work_lift', 4, 'Filling the butt', { carry: 'bucket' })];
  },
  beat(c) {
    // through the streets with his spear, a halt at each corner to look about
    const s = c.sp.settlement, out: YardStop[] = [], a0 = c.r(20) * 6.28, dir = c.r(21) < 0.5 ? 1 : -1;
    for (let i = 0; i < 4; i++) {
      const a = a0 + dir * i * 1.3, r = s.radius * (0.2 + 0.45 * c.r(22 + i)), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (this.free(x, z, s.id, 0.8)) out.push(this.stop(x, z, a, 'idle', 7 + 6 * c.r(27 + i), 'Walking the streets', { main: 'spear' }));
    }
    return out;
  },
  cup(c) {
    const b = c.sp.alehouses.find((q) => this.near(c, q));
    const seats = b ? this.yards.of(b)?.seats ?? [] : [];
    const k = b && seats.length ? this.slot(`seats:${b.id}`, c.p.id, seats.length) : -1;
    return k < 0 ? [] : [{ ...seats[k], seconds: 60, label: 'A cup of ale' }];
  },
};

const J = (id: string, w: number, sex?: 'm' | 'f'): Job => (sex ? { id, w, sex } : { id, w });

const POOLS: Record<RoundKind, readonly Job[]> = {
  labour: [J('haul', 4), J('casks', 2.5), J('timber', 3), J('stones', 1.5), J('street', 2), J('yard', 3), J('bite', 1), J('cup', 0.4), J('water', 0.7), J('bread', 0.6), J('wood', 0.3), J('garden', 0.5)],
  home: [J('water', 3), J('sweep', 2, 'f'), J('hens', 2), J('spin', 2.5, 'f'), J('mend', 2.5, 'm'), J('garden', 3), J('wood', 2), J('bread', 2.5), J('market', 1.6), J('gossip', 1), J('neighbour', 1), J('prayer', 0.8), J('sit', 0.5)],
  elder: [J('sit', 3), J('green', 1.6), J('hens', 1.5), J('garden', 1.5), J('stroll', 1.5), J('prayer', 1.5), J('neighbour', 1), J('bread', 1), J('mend', 1, 'm'), J('spin', 1.5, 'f'), J('sweep', 1)],
  evening: [J('sit', 1.6), J('green', 1.2), J('stroll', 1.6), J('neighbour', 1.4), J('water', 1.4), J('wood', 1.6), J('garden', 1.2), J('gossip', 0.8), J('mend', 1, 'm'), J('spin', 1, 'f')],
  holiday: [J('green', 1.6), J('stroll', 2), J('neighbour', 2), J('sit', 1.6), J('market', 1), J('prayer', 1), J('cup', 1.2, 'm'), J('gossip', 1.2)],
  soldier: [J('kit', 2.5), J('beat', 3), J('blade', 2.5), J('dice', 1.2), J('ration', 1.6), J('tale', 1), J('cup', 0.8), J('prayer', 0.6), J('market', 0.8), J('stroll', 0.8)],
};
