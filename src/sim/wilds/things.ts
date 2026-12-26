// What the open country gives to one who walks it (owner's pass, Dec 2026; docs/ROADS.md): berry bushes along the roads and the wood's
// edge, ripe by season and stripped when picked (they bear again in a few days), and the carcasses of beasts killed — game, or
// somebody's sheep — with their meat and hides to be taken.
import { hash01 } from '../../core/math';
import { toDate } from '../../core/time';
import type { WorldPropView } from '../../core/view';
import { Biome, CHUNKS_PER_SIDE, CHUNK_SIZE, Ground, type WorldModel } from '../../world/types';
import { BEAST_DROPS } from '../hero/loot';
import type { WildThing } from '../wave3';
import { BERRY_SALT, plentyAt } from '../../world/plenty';
import { roadSpotsIn } from './roads';

/** (Each kind of thing has a range of numbers of its own: a bush takes 8 for every square of the map, so 134 million in all.) */
export const BUSH_ID = 300_000_000, FORAGE_ID = 500_000_000, CARCASS_ID = 20_500_000_000, BODY_ID = 21_500_000_000;
const CELL = 96;
/** Days a stripped bush takes to bear again. */
export const REGROW_DAYS = 3;
/** Seconds a carcass lies before the crows have had it (a little under the combat module's own time for a dead beast). */
const CARCASS_SECONDS = 400;

export interface Bush { id: number; x: number; z: number; rot: number; scale: number }
/** Seconds a man lies where he fell before he is carried off (a little under the combat module's own time for a body). */
const BODY_SECONDS = 250;
export interface Body { person: number; name: string; x: number; z: number; until: number }
export interface Carcass { id: number; kind: string; x: number; z: number; until: number; owner: number }

/** The berries of each season: what they are called (the good is 'berries' all the same). Winter has none. */
const BERRY_NAMES = ['strawberries', 'raspberries', 'brambles', ''] as const;
export function berryName(absDay: number): string { return BERRY_NAMES[toDate(absDay).season]; }

/** What else lies or grows for the taking (docs/ROADS.md §Forage): what it is, the good it gives, how many, and the seasons it is there
 *  (0 spring … 3 winter). Its number is the stage of the `forage` prop. */
export const FORAGE = [
  { label: 'Windfall apples', verb: 'Pick up the apples', good: 'apples', n: [3, 6], seasons: [1, 2] },
  { label: 'Wild roots', verb: 'Pull up the roots', good: 'vegetables', n: [2, 4], seasons: [0, 1, 2] },
  { label: 'Mushrooms', verb: 'Gather the mushrooms', good: 'mushrooms', n: [1, 3], seasons: [0, 2] },
  { label: 'Fallen hazelnuts', verb: 'Gather the hazelnuts', good: 'nuts', n: [1, 3], seasons: [2, 3] },
] as const;
export interface Forage { id: number; x: number; z: number; rot: number; scale: number; kind: number }

/** Bramble patches round each settlement. */
const PATCHES = 9;

export class Things {
  private readonly cells = new Map<number, Bush[]>();
  private readonly patches = new Map<number, Forage[]>();
  readonly carcasses: Carcass[] = [];
  readonly bodies: Body[] = [];
  private props: WorldPropView[] = [];
  private propKey = '';
  version = 1;

  constructor(
    private readonly world: WorldModel, private readonly picked: () => Record<number, number>,
    private readonly day: () => number, private readonly clock: () => number,
  ) {}

  /** The bushes of a 96 m square of land, a pure function of the world. */
  private cell(cx: number, cz: number): Bush[] {
    const key = cz * 4096 + cx;
    const known = this.cells.get(key);
    if (known) return known;
    const c: Bush[] = [];
    const w = this.world;
    const tryAt = (x: number, z: number, sure = false): void => {
      if (c.length >= 7 || Math.floor(x / CELL) !== cx || Math.floor(z / CELL) !== cz) return;
      // berry country and country with none to speak of (world/plenty.ts: it is what the markets say too)
      if (!sure && hash01(Math.round(x * 3), Math.round(z * 3), 47) > 0.55 + 0.9 * plentyAt(x, z, BERRY_SALT)) return;
      const near = w.nearestSettlement(x, z);
      if (Math.hypot(near.x - x, near.z - z) < near.radius * (sure ? 0.7 : 0.9)) return;
      const biome = w.biomeAt(x, z), ground = w.groundAt(x, z);
      if (biome === Biome.Sea || biome === Biome.Lake || biome === Biome.River || biome === Biome.Beach || biome === Biome.Snow || biome === Biome.Mountain) return;
      if (ground !== Ground.Grass && ground !== Ground.Meadow && ground !== Ground.Heath && ground !== Ground.ForestFloor && ground !== Ground.Moor) return;
      if (w.waterSurfaceAt(x, z) !== null || w.walkCostAt(x, z) > 20) return;
      if (c.some((b) => Math.hypot(b.x - x, b.z - z) < 4)) return;
      const n = c.length;
      c.push({ id: BUSH_ID + key * 8 + n, x, z, rot: hash01(key, n, 5) * 6.28, scale: 0.85 + hash01(key, n, 6) * 0.4 });
    };
    // the bramble patches every village keeps in sight of its last houses: nobody has far to go for a hood of berries
    const mid = w.nearestSettlement((cx + 0.5) * CELL, (cz + 0.5) * CELL);
    if (Math.hypot(mid.x - (cx + 0.5) * CELL, mid.z - (cz + 0.5) * CELL) < mid.radius + 220) {
      for (let k = 0; k < PATCHES; k++) {
        const a = (k + hash01(mid.id, k, 48) * 0.8) / PATCHES * Math.PI * 2, r = mid.radius + 14 + hash01(mid.id, k, 49) * 60;
        const x = mid.x + Math.cos(a) * r, z = mid.z + Math.sin(a) * r;
        for (let i = 0; i < 3; i++) tryAt(x + Math.cos(a + i * 2.1) * 3.2, z + Math.sin(a + i * 2.1) * 3.2, true);
      }
    }
    roadSpotsIn(w, cx * CELL, cz * CELL, (cx + 1) * CELL, (cz + 1) * CELL, (s) => {
      const at = Math.round(s.s);
      const h = hash01(s.road, at, 41);
      if (h > 0.6) return;
      // a clump of one to three beside the road
      const a = hash01(s.road, at, 42) * Math.PI * 2, r = 5.5 + hash01(s.road, at, 43) * 8;
      for (let i = 0, n = 1 + Math.floor(h * 6); i < n; i++) tryAt(s.x + Math.cos(a + i * 0.35) * (r + i * 1.2), s.z + Math.sin(a + i * 0.35) * (r + i * 1.2));
    });
    // and here and there at the wood's edge, away from any road
    const h = hash01(cx * 13 + 1, cz * 7 + 3, 44);
    const x = (cx + hash01(cx, cz, 45)) * CELL, z = (cz + hash01(cx, cz, 46)) * CELL;
    if (h < 0.4) {
      const f = w.forestAt(x, z);
      if (f > 0.1 && f < 0.75) { tryAt(x, z); if (h < 0.2) tryAt(x + 4.5, z + 2); }
    }
    if (this.cells.size > 900) this.cells.clear();
    this.cells.set(key, c);
    return c;
  }

  bushesNear(x: number, z: number, r: number, fn: (b: Bush) => void): void {
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
        if (cx < 0 || cz < 0) continue;
        for (const b of this.cell(cx, cz)) if (Math.hypot(b.x - x, b.z - z) <= r) fn(b);
      }
    }
  }

  /** What lies for the taking in a square of land: apples under the apple trees and in the closes about a village, roots on the balks,
   *  mushrooms and nuts in the woods. A pure function of the world. */
  private patch(cx: number, cz: number): Forage[] {
    const key = cz * 4096 + cx;
    const known = this.patches.get(key);
    if (known) return known;
    const w = this.world, out: Forage[] = [];
    const put = (x: number, z: number, kind: number): void => {
      if (out.length >= 7 || Math.floor(x / CELL) !== cx || Math.floor(z / CELL) !== cz) return;
      const ground = w.groundAt(x, z);
      if (ground !== Ground.Grass && ground !== Ground.Meadow && ground !== Ground.ForestFloor && ground !== Ground.Heath) return;
      if (w.waterSurfaceAt(x, z) !== null || w.walkCostAt(x, z) > 20 || out.some((f) => Math.hypot(f.x - x, f.z - z) < 5)) return;
      const n = out.length;
      out.push({ id: FORAGE_ID + key * 8 + n, x, z, rot: hash01(key, n, 61) * 6.28, scale: 0.9 + hash01(key, n, 62) * 0.35, kind });
    };
    // under the apple trees that really stand here
    const c0 = Math.floor((cx * CELL) / CHUNK_SIZE), c1 = Math.floor(((cx + 1) * CELL - 1) / CHUNK_SIZE), d0 = Math.floor((cz * CELL) / CHUNK_SIZE), d1 = Math.floor(((cz + 1) * CELL - 1) / CHUNK_SIZE);
    for (let d = d0; d <= d1; d++) for (let c = c0; c <= c1; c++) {
      if (c < 0 || d < 0 || c >= CHUNKS_PER_SIDE || d >= CHUNKS_PER_SIDE) continue;
      for (const it of w.scatterInChunk(c, d)) {
        if (it.kind !== 'apple' || out.length >= 4) continue;
        const a = hash01(it.id, 63) * 6.28;
        put(it.x + Math.cos(a) * 1.3, it.z + Math.sin(a) * 1.3, 0);
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = (cx + hash01(key, i, 64)) * CELL, z = (cz + hash01(key, i, 65)) * CELL, h = hash01(key, i, 66), f = w.forestAt(x, z);
      if (f > 0.3) { if (h < 0.6) put(x, z, h < 0.34 ? 2 : 3); continue; }
      const s = w.nearestSettlement(x, z), off = Math.hypot(s.x - x, s.z - z) - s.radius;
      if (off < 260 ? h < 0.7 : h < 0.22) put(x, z, off > 0 && off < 90 && h < 0.2 ? 0 : 1);
    }
    if (this.patches.size > 700) this.patches.clear();
    this.patches.set(key, out);
    return out;
  }

  forageNear(x: number, z: number, r: number, fn: (f: Forage) => void): void {
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      if (cx < 0 || cz < 0) continue;
      for (const f of this.patch(cx, cz)) if (Math.hypot(f.x - x, f.z - z) <= r && this.there(f)) fn(f);
    }
  }
  /** Is it the season for it, and has nobody had it these last days? */
  private there(f: Forage): boolean {
    const at = this.picked()[f.id];
    return (FORAGE[f.kind].seasons as readonly number[]).includes(toDate(this.day()).season) && (at === undefined || this.day() - at >= REGROW_DAYS);
  }
  forage(id: number): Forage | null {
    if (id < FORAGE_ID || id >= FORAGE_ID + 4096 * 4096 * 8) return null;
    const key = Math.floor((id - FORAGE_ID) / 8);
    const f = this.patch(key % 4096, Math.floor(key / 4096)).find((q) => q.id === id);
    return f && this.there(f) ? f : null;
  }

  ripe(id: number): boolean {
    if (!berryName(this.day())) return false;
    const at = this.picked()[id];
    return at === undefined || this.day() - at >= REGROW_DAYS;
  }

  bush(id: number): Bush | null {
    if (id < BUSH_ID || id >= BUSH_ID + 4096 * 4096 * 8) return null;
    const key = Math.floor((id - BUSH_ID) / 8);
    return this.cell(key % 4096, Math.floor(key / 4096)).find((b) => b.id === id) ?? null;
  }

  pick(id: number): void { this.picked()[id] = this.day(); this.propKey = ''; }

  lay(kind: string, animal: number, x: number, z: number, owner: number): void {
    if (BEAST_DROPS[kind]) this.carcasses.push({ id: animal, kind, x, z, until: this.clock() + CARCASS_SECONDS, owner });
  }
  layBody(person: number, name: string, x: number, z: number): void { this.bodies.push({ person, name, x, z, until: this.clock() + BODY_SECONDS }); if (this.bodies.length > 60) this.bodies.shift(); }
  body(id: number): Body | null { return this.bodies.find((b) => BODY_ID + b.person === id && b.until > this.clock()) ?? null; }
  searched(b: Body): void { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
  carcass(id: number): Carcass | null { return this.carcasses.find((c) => CARCASS_ID + c.id === id) ?? null; }
  take(c: Carcass): void { const i = this.carcasses.indexOf(c); if (i >= 0) this.carcasses.splice(i, 1); }
  sweep(): void { const t = this.clock(); for (let i = this.bodies.length - 1; i >= 0; i--) if (this.bodies[i].until < t) this.bodies.splice(i, 1); for (let i = this.carcasses.length - 1; i >= 0; i--) if (this.carcasses[i].until < t) this.carcasses.splice(i, 1); }

  near(x: number, z: number, range: number, out: WildThing[]): void {
    const now = this.clock();
    for (const b of this.bodies) if (b.until > now && Math.hypot(b.x - x, b.z - z) <= range + 0.4) out.push({ id: BODY_ID + b.person, x: b.x, z: b.z, label: `${b.name}, dead`, kind: 'body' });
    for (const c of this.carcasses) {
      if (Math.hypot(c.x - x, c.z - z) <= range + 0.6) out.push({ id: CARCASS_ID + c.id, x: c.x, z: c.z, label: `Dead ${BEAST_DROPS[c.kind].label.toLowerCase()}`, kind: 'carcass' });
    }
    this.forageNear(x, z, range + 0.6, (f) => out.push({ id: f.id, x: f.x, z: f.z, label: FORAGE[f.kind].label, kind: 'berries' }));
    const name = berryName(this.day());
    if (name) this.bushesNear(x, z, range + 1.2, (b) => { if (this.ripe(b.id)) out.push({ id: b.id, x: b.x, z: b.z, label: `Wild ${name}`, kind: 'berries' }); });
  }

  /** The bushes round the player as world props; rebuilt when he has gone a way or has picked one. */
  draw(x: number, z: number): readonly WorldPropView[] {
    const season = toDate(this.day()).season;
    const key = `${Math.floor(x / 48)}|${Math.floor(z / 48)}|${Math.floor(this.day())}`;
    if (key === this.propKey) return this.props;
    this.propKey = key;
    const list: WorldPropView[] = [];
    // stages: 1 bare (winter), 2 leaf only (picked), 3 spring, 4 summer, 5 autumn fruit
    this.bushesNear(x, z, 190, (b) => { list.push({ id: b.id, kind: 'berry_bush', x: b.x, z: b.z, rot: b.rot, scale: b.scale, count: season === 3 ? 1 : this.ripe(b.id) ? 3 + season : 2 }); });
    this.forageNear(x, z, 90, (f) => { list.push({ id: f.id, kind: 'forage', x: f.x, z: f.z, rot: f.rot, scale: f.scale, count: f.kind + 1 }); });
    this.props = list;
    this.version++;
    return list;
  }
}
