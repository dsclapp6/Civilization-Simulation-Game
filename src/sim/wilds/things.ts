// What the open country gives to one who walks it (owner's pass, Dec 2026; docs/ROADS.md): berry bushes along the roads and the wood's
// edge, ripe by season and stripped when picked (they bear again in a few days), and the carcasses of beasts killed — game, or
// somebody's sheep — with their meat and hides to be taken.
import { hash01 } from '../../core/math';
import { toDate } from '../../core/time';
import type { WorldPropView } from '../../core/view';
import { Biome, Ground, type WorldModel } from '../../world/types';
import { BEAST_DROPS } from '../hero/loot';
import type { WildThing } from '../wave3';
import { BERRY_SALT, plentyAt } from '../../world/plenty';
import { roadSpotsIn } from './roads';

export const BUSH_ID = 70_000_000, CARCASS_ID = 20_500_000_000, BODY_ID = 21_500_000_000;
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

export class Things {
  private readonly cells = new Map<number, Bush[]>();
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
    const tryAt = (x: number, z: number): void => {
      if (c.length >= 7 || Math.floor(x / CELL) !== cx || Math.floor(z / CELL) !== cz) return;
      // berry country and country with none to speak of (world/plenty.ts: it is what the markets say too)
      if (hash01(Math.round(x * 3), Math.round(z * 3), 47) > 0.3 + 1.1 * plentyAt(x, z, BERRY_SALT)) return;
      const near = w.nearestSettlement(x, z);
      if (Math.hypot(near.x - x, near.z - z) < near.radius * 0.9) return;
      const biome = w.biomeAt(x, z), ground = w.groundAt(x, z);
      if (biome === Biome.Sea || biome === Biome.Lake || biome === Biome.River || biome === Biome.Beach || biome === Biome.Snow || biome === Biome.Mountain) return;
      if (ground !== Ground.Grass && ground !== Ground.Meadow && ground !== Ground.Heath && ground !== Ground.ForestFloor && ground !== Ground.Moor) return;
      if (w.waterSurfaceAt(x, z) !== null || w.walkCostAt(x, z) > 20) return;
      if (c.some((b) => Math.hypot(b.x - x, b.z - z) < 4)) return;
      const n = c.length;
      c.push({ id: BUSH_ID + key * 8 + n, x, z, rot: hash01(key, n, 5) * 6.28, scale: 0.85 + hash01(key, n, 6) * 0.4 });
    };
    roadSpotsIn(w, cx * CELL, cz * CELL, (cx + 1) * CELL, (cz + 1) * CELL, (s) => {
      const at = Math.round(s.s);
      const h = hash01(s.road, at, 41);
      if (h > 0.5) return;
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
    this.props = list;
    this.version++;
    return list;
  }
}
