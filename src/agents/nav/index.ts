// The navigation service (NavApi): ground height including bridge decks, walkability, speed by
// terrain, sliding collision for agents and the player, A* path finding, door points.
import { BUILDINGS } from '../../content/types';
import type { FortView, SimView } from '../../core/view';
import type { P2 } from '../../core/math';
import type { GameState } from '../../sim/state';
import { WORLD_SIZE, type WorldModel } from '../../world/types';
import { CELL, NAV_BUILD_BUDGET_MS } from '../config';
import { doorStand } from '../geometry';
import type { MoveResult, NavApi } from '../types';
import { NavGrid } from './grid';
import { Obstacles, type ShutGate } from './obstacles';
import { PathBuf, PathQueue, Pathfinder } from './path';
import { WallWalk, type WalkMove } from './walls';
import { Interiors, type InteriorSource, type Loaded, type Rung } from './interiors';
import { Under } from './under';
import { Things } from './things';

/** How near the edge of the world a swimmer may come (m). */
const SEA_EDGE = 60;

// ---------------------------------------------------------------------------------------------
// Bridge decks (the renderer's deck profile, src/render/water/bridges.ts)
// ---------------------------------------------------------------------------------------------

interface Deck { x: number; z: number; dx: number; dz: number; half: number; hw: number; hA: number; hB: number; mid: number }

class BridgeDecks {
  private readonly decks: Deck[] = [];
  private readonly hash = new Map<number, number[]>();

  constructor(world: WorldModel) {
    for (const br of world.bridges) {
      const L = br.length;
      const dx = Math.sin(br.rot), dz = Math.cos(br.rot);
      const hA = world.heightAt(br.x - dx * L / 2, br.z - dz * L / 2);
      const hB = world.heightAt(br.x + dx * L / 2, br.z + dz * L / 2);
      const river = world.rivers.find((r) => r.id === br.riverId);
      let surface = Math.min(hA, hB) - 1;
      if (river) {
        let best = Infinity;
        for (let i = 0; i < river.points.length; i++) {
          const d = Math.hypot(river.points[i].x - br.x, river.points[i].z - br.z);
          if (d < best) { best = d; surface = river.surface[i]; }
        }
      }
      const mid = Math.max((hA + hB) / 2 + (br.stone ? 1.2 : 0.4), surface + (br.stone ? 3.2 : 2.2));
      const idx = this.decks.length;
      this.decks.push({ x: br.x, z: br.z, dx, dz, half: L / 2, hw: br.width / 2 + 0.25, hA, hB, mid });
      const reach = L / 2 + br.width / 2 + 1;
      for (let cz = Math.floor((br.z - reach) / 64); cz <= Math.floor((br.z + reach) / 64); cz++) {
        for (let cx = Math.floor((br.x - reach) / 64); cx <= Math.floor((br.x + reach) / 64); cx++) {
          const key = cz * 4096 + cx;
          const arr = this.hash.get(key);
          if (arr) arr.push(idx); else this.hash.set(key, [idx]);
        }
      }
    }
  }

  /** Deck height at a point, or NaN when the point is not on a bridge. */
  heightAt(x: number, z: number): number {
    if (this.decks.length === 0) return NaN;
    const arr = this.hash.get(Math.floor(z / 64) * 4096 + Math.floor(x / 64));
    if (!arr) return NaN;
    for (let k = 0; k < arr.length; k++) {
      const d = this.decks[arr[k]];
      const px = x - d.x, pz = z - d.z;
      const s = px * d.dx + pz * d.dz;
      if (s < -d.half || s > d.half) continue;
      const w = px * d.dz - pz * d.dx;
      if (w < -d.hw || w > d.hw) continue;
      const t = s / d.half;
      const end = t < 0 ? d.hA : d.hB;
      return end + (d.mid - end) * Math.sqrt(Math.max(0, 1 - t * t));
    }
    return NaN;
  }
}

// ---------------------------------------------------------------------------------------------
// Nav
// ---------------------------------------------------------------------------------------------

/** Speed multiplier by cost byte (walkCost × 16): roads quick, mud and shallows slow. */
const SPEED_LUT = (() => {
  const t = new Float32Array(256);
  for (let b = 1; b < 256; b++) t[b] = Math.max(0.35, Math.min(1.25, Math.pow(16 / b, 0.6)));
  t[0] = 0;
  return t;
})();

export class Nav implements NavApi {
  readonly obstacles: Obstacles;
  readonly grid: NavGrid;
  readonly finder: Pathfinder;
  readonly queue: PathQueue;
  private readonly decks: BridgeDecks;
  /** The tops of walls and towers: floors to stand on (docs/WAR.md §7). */
  readonly walls: WallWalk;
  private readonly tmp = { x: 0, z: 0 };
  private readonly buf = new PathBuf();
  private readonly doorTmp = { x: 0, z: 0, yaw: 0 };

  constructor(readonly world: WorldModel, readonly state: GameState, private readonly view: SimView) {
    this.obstacles = new Obstacles(world, state);
    this.obstacles.refreshBuildings();
    this.grid = new NavGrid(world, this.obstacles);
    this.finder = new Pathfinder(this.grid, this.obstacles);
    this.queue = new PathQueue(this.finder);
    for (const s of world.settlements) {
      if (!s.walls?.length || !s.gates?.length) continue;
      const xs = s.walls.map((p) => p.x), zs = s.walls.map((p) => p.z);
      this.finder.rings.push({ walls: s.walls, gates: s.gates, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) });
    }
    this.decks = new BridgeDecks(world);
    this.walls = new WallWalk(world, state);
    this.interiors = new Interiors(state);
    this.under = new Under(this.interiors);
    this.obstacles.bodyPush = (pos, r) => {
      let n = this.interiors.push(pos, r, this.moveY);
      for (const w of this.works) {
        const c = Math.cos(w.rot), s = Math.sin(w.rot), dx = pos.x - w.x, dz = pos.z - w.z;
        const lx = dx * c - dz * s, lz = dx * s + dz * c, hw = w.hw + r, hd = w.hd + r;
        if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
        // out by the nearer side
        let ox = lx, oz = lz;
        if (hw - Math.abs(lx) < hd - Math.abs(lz)) ox = lx < 0 ? -hw : hw; else oz = lz < 0 ? -hd : hd;
        pos.x = w.x + ox * c + oz * s; pos.z = w.z - ox * s + oz * c;
        n++;
      }
      return n;
    };
  }

  // ---- interiors (docs/INTERIORS.md) ----

  /** The insides near the focus: their floors, stairs, walls, doors and furniture. */
  readonly interiors: Interiors;
  /** The things that stand about in the open: carts, tables, barrels (docs/INTERIORS.md §Solid things). */
  readonly things = new Things();
  /** Where the body being moved is going (NaN = not said): what stands there does not stop him; `light`: things do not stop him at all just now. */
  goX = NaN; goZ = NaN; light = false;
  /** Under the ground (docs/INTERIORS.md §Below): while the player is down there it answers every question instead of the country. */
  readonly under: Under;
  /** Works set across a road (the stakes before a city at war: sim/wilds/fronts.ts): moving bodies go round them. */
  works: ReadonlyArray<{ x: number; z: number; rot: number; hw: number; hd: number }> = [];
  goUnder(l: Loaded | null): void {
    this.under.at = l;
    this.interiors.setOnly(l);
    this.queue.clear();
    this.finder.other = l ? (fx, fz, tx, tz, out) => this.under.way(fx, fz, tx, tz, out) : null;
  }

  /** The height of the body being moved (its feet), for the insides' collision. */
  private moveY = 0;
  private readonly fl = { building: -1, level: -1, inside: false, sill: false };
  private readonly fl2 = { building: -1, level: -1, inside: false, sill: false };

  /** The app gives the plans of insides (the building recipes) and where the models stand. */
  setInteriorSource(src: InteriorSource | null): void {
    this.interiors.setSource(src);
    this.obstacles.bodySkip.clear();
  }

  prepareInteriors(x: number, z: number): void { this.refreshInteriors(x, z); }

  private refreshInteriors(fx: number, fz: number): void {
    this.interiors.refresh(fx, fz, (ids) => {
      this.obstacles.bodySkip.clear();
      for (const id of ids) this.obstacles.bodySkip.add(id);
    });
  }

  /** The floor under a body whose feet are at y: inside a building its floor, stair or ladder; else the ground. */
  floorY(x: number, z: number, y: number): number {
    if (this.under.at || !this.interiors.enabled) return this.groundY(x, z);
    const f = this.interiors.floorAt(x, z, y, this.fl);
    const g = this.groundY(x, z);
    if (f === f) return this.fl.inside ? f : Math.max(f, g);
    return g;
  }

  /** The building whose rooms a body at (x, z, y) is in (−1 none), and the level of its plan. */
  interiorAt(x: number, z: number, y: number, out?: { level: number }): number {
    return this.under.at || this.interiors.enabled ? this.interiors.roomAt(x, z, y, out) : -1;
  }

  /** The shut door a body is pressed against (building, index in its plan), or null. */
  doorAgainst(x: number, z: number, y: number): { building: number; door: number } | null {
    return this.under.at || this.interiors.enabled ? this.interiors.doorAgainst(x, z, y) : null;
  }

  /** Per-frame upkeep: building changes, felled trees, incremental tile building around the focus. */
  update(fx: number, fz: number, budgetMs = NAV_BUILD_BUDGET_MS, checkBuildings = true): void {
    if (this.under.at) return;
    this.things.refresh();
    this.refreshInteriors(fx, fz);
    if (checkBuildings && this.obstacles.refreshBuildings()) {
      const d = this.obstacles.dirty;
      for (let i = 0; i < d.length; i += 4) this.grid.invalidateRect(d[i], d[i + 1], d[i + 2], d[i + 3]);
    }
    const felled = this.obstacles.syncFelled(this.view.felledVersion(), this.view.felled());
    for (let i = 0; i < felled.length; i += 2) this.grid.invalidateRect(felled[i] - 4, felled[i + 1] - 4, felled[i] + 4, felled[i + 1] + 4);
    this.grid.update(fx, fz, budgetMs);
  }

  /**
   * The fortifications' state from the military module (`view.forts()`): a shut gate is solid for people, a broken gate and a breach of
   * half the wall or more are passable. The tiles round whatever changed are rebuilt now.
   */
  applyForts(forts: readonly FortView[]): boolean {
    if (!this.obstacles.applyForts(forts)) return false;
    if (this.obstacles.refreshBuildings()) {
      const d = this.obstacles.dirty;
      for (let i = 0; i < d.length; i += 4) this.grid.invalidateRect(d[i], d[i + 1], d[i + 2], d[i + 3]);
    }
    return true;
  }

  /** The shut gate nearest a point (a man of the place is let through by the wicket: behaviour.ts, sim/wilds/gates.ts). */
  shutGate(x: number, z: number, reach: number): ShutGate | null { return this.under.at ? null : this.obstacles.shutGate(x, z, reach); }

  /** Builds everything around the focus now (loading screens, resync after a teleport). */
  prepare(fx: number, fz: number): void {
    this.grid.setCentre(fx, fz);
    this.update(fx, fz, 1e6);
  }

  // ---- NavApi ----

  groundY(x: number, z: number): number {
    if (this.under.at) return this.under.groundY(x, z);
    const d = this.decks.heightAt(x, z);
    return d === d ? d : this.world.heightAt(x, z);
  }

  deckAt(x: number, z: number): boolean { return !this.under.at && !Number.isNaN(this.decks.heightAt(x, z)); }

  walkable(x: number, z: number): boolean {
    if (this.under.at) return this.under.walkable(x, z);
    if (!this.terrainOk(x, z)) return false;
    return !this.obstacles.blocked(x, z, 0.2);
  }

  speedFactor(x: number, z: number): number {
    if (this.under.at) return 1;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    const b = this.grid.terrainCost(i, j);
    if (b !== 0) return SPEED_LUT[b];
    const c = this.world.walkCostAt(x, z);
    return Number.isFinite(c) ? Math.max(0.35, Math.min(1.25, Math.pow(1 / c, 0.6))) : 0;
  }

  footing(x: number, z: number): number {
    if (this.under.at || this.deckAt(x, z)) return 1;
    const c = this.world.walkCostAt(x, z, true);
    return Math.max(this.speedFactor(x, z), Number.isFinite(c) ? Math.max(0.35, Math.min(1.25, Math.pow(1 / c, 0.6))) : 0);
  }

  swimmer = false;
  private readonly wet = { surface: 0, bed: 0 };
  waterAt(x: number, z: number): { surface: number; bed: number } | null {
    if (this.under.at) return null;
    const s = this.world.waterSurfaceAt(x, z);
    if (s === null) return null;
    this.wet.surface = s; this.wet.bed = this.world.heightAt(x, z);
    return this.wet;
  }

  /** The lip of a river's or a lake's bank, however steep: one scrambles in and out over it. */
  private bank(x: number, z: number): boolean {
    const w = this.world;
    for (let k = 0; k < 8; k++) if (w.waterSurfaceAt(x + Math.sin(k * 0.785) * 2.4, z + Math.cos(k * 0.785) * 2.4) !== null) return true;
    return false;
  }

  /** Terrain (water, cliff) test, exact near the edges of impassable cells. */
  terrainOk(x: number, z: number): boolean {
    if (this.swimmer && x > SEA_EDGE && z > SEA_EDGE && x < WORLD_SIZE - SEA_EDGE && z < WORLD_SIZE - SEA_EDGE && (this.world.waterSurfaceAt(x, z) !== null || this.bank(x, z))) return true;
    const g = this.grid;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    if (!g.inWindow(i, j)) return Number.isFinite(this.world.walkCostAt(x, z));
    if (!g.tileMixed(i, j)) return true;
    const c = g.terrainCost(i, j);
    const blocked = c === 0;
    if ((g.terrainCost(i + 1, j) === 0) !== blocked || (g.terrainCost(i - 1, j) === 0) !== blocked
      || (g.terrainCost(i, j + 1) === 0) !== blocked || (g.terrainCost(i, j - 1) === 0) !== blocked) {
      return Number.isFinite(this.world.walkCostAt(x, z));
    }
    return !blocked;
  }

  move(x: number, z: number, dx: number, dz: number, radius: number, out: MoveResult, y?: number): MoveResult {
    if (this.under.at) return this.under.move(x, z, dx, dz, radius, out);
    // a body whose height is known moves through the insides near it (their walls and doors, not their boxes)
    const body = y !== undefined && this.interiors.enabled && this.interiors.all.length > 0;
    let cy = y ?? 0;
    // large steps (a gallop, a dropped frame) are taken in pieces so a thin obstacle cannot be jumped
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len > 0.16) {
      const n = Math.min(16, Math.ceil(len / 0.14));
      const sx = dx / n, sz = dz / n;
      let blocked = false, cx = x, cz = z;
      for (let i = 0; i < n; i++) {
        if (body) this.move1Body(cx, cz, cy, sx, sz, radius, out); else this.move1(cx, cz, sx, sz, radius, out);
        this.heldByThings(cx, cz, radius, out, y === undefined ? undefined : cy);
        if (out.blocked) blocked = true;
        cx = out.x; cz = out.z;
        if (body) cy = this.floorY(cx, cz, cy);
      }
      out.blocked = blocked;
      return out;
    }
    if (body) this.move1Body(x, z, cy, dx, dz, radius, out); else this.move1(x, z, dx, dz, radius, out);
    this.heldByThings(x, z, radius, out, y);
    return out;
  }

  private heldByThings(x: number, z: number, radius: number, out: MoveResult, y: number | undefined): void {
    if (this.light || this.things.count === 0) return;
    const own = y !== undefined, r = own ? Math.min(radius, 0.6) : radius;
    const up = own ? y - this.groundY(x, z) : 0;
    if (!this.things.hold(x, z, out, r, up, this.goX, this.goZ, !own, own)) return;
    out.blocked = true;
    // (never through a wall to get round a barrel)
    if (own ? this.obstacles.blockedBody(out.x, out.z, radius * 0.8) : this.obstacles.blocked(out.x, out.z, radius * 0.8)) { out.x = x; out.z = z; }
  }

  /** One small step of a body near the insides: their collision at its height, and no drop down a stairwell. */
  private move1Body(x: number, z: number, y: number, dx: number, dz: number, radius: number, out: MoveResult): MoveResult {
    this.moveY = y;
    const p = this.tmp;
    const try1 = (tx: number, tz: number): boolean => {
      p.x = tx; p.z = tz;
      this.obstacles.pushOutBody(p, radius);
      this.interiors.push(p, radius, y);
      if (!this.terrainOk(p.x, p.z) && this.interiors.floorAt(p.x, p.z, y) !== this.interiors.floorAt(p.x, p.z, y)) return false;
      const f = this.interiors.floorAt(p.x, p.z, y, this.fl);
      const ny = f === f ? (this.fl.inside ? f : Math.max(f, this.groundY(p.x, p.z))) : this.groundY(p.x, p.z);
      // on a floor, a stair or steps one does not drop down a stairwell or off the side; out of a door onto lower ground is a step
      const cur = this.interiors.floorAt(x, z, y, this.fl2);
      if (!this.interiors.dropOk(y, ny, cur === cur && cur > this.groundY(x, z) + 0.05, !!this.fl2.sill)) return false;
      return true;
    };
    let ok = try1(x + dx, z + dz);
    let blocked = Math.abs(p.x - (x + dx)) + Math.abs(p.z - (z + dz)) > 1e-4;
    if (!ok) {
      blocked = true;
      ok = (dx !== 0 && try1(x + dx, z)) || (dz !== 0 && try1(x, z + dz));
    }
    out.x = ok ? p.x : x;
    out.z = ok ? p.z : z;
    out.blocked = blocked;
    out.wading = false;
    return out;
  }

  private move1(x: number, z: number, dx: number, dz: number, radius: number, out: MoveResult): MoveResult {
    const p = this.tmp;
    let blocked = false;
    let nx = x + dx, nz = z + dz;
    p.x = nx; p.z = nz;
    if (this.obstacles.pushOut(p, radius) > 0) blocked = true;
    if (!this.terrainOk(p.x, p.z)) {
      blocked = true;
      // slide along the shoreline: try each axis on its own
      let ok = false;
      if (dx !== 0) {
        p.x = x + dx; p.z = z;
        this.obstacles.pushOut(p, radius);
        ok = this.terrainOk(p.x, p.z);
      }
      if (!ok && dz !== 0) {
        p.x = x; p.z = z + dz;
        this.obstacles.pushOut(p, radius);
        ok = this.terrainOk(p.x, p.z);
      }
      if (!ok) { p.x = x; p.z = z; }
    }
    nx = p.x; nz = p.z;
    // never end the move inside a building because of a push that did not converge
    if (blocked && this.obstacles.blocked(nx, nz, radius * 0.9)) { nx = x; nz = z; }
    out.x = nx;
    out.z = nz;
    out.blocked = blocked;
    out.wading = false;
    const c = this.grid.terrainCost(Math.floor(nx / CELL), Math.floor(nz / CELL));
    if (c >= 28) {
      const ws = this.world.waterSurfaceAt(nx, nz);
      out.wading = ws !== null && ws > this.world.heightAt(nx, nz) + 0.05;
    }
    return out;
  }

  // ---- the wall-walk ----

  walkMove(x: number, z: number, dx: number, dz: number, y: number, out: WalkMove): WalkMove {
    return this.walls.move(x, z, dx, dz, y, out);
  }

  /**
   * Along the wall-walk through a tower by its doors there (docs/INTERIORS.md): where a body walking at one comes to stand — in the
   * tower's chamber, or on the wall beyond it when the inside is not at hand; from the chamber out on the wall.
   */
  /** Told of the tower doors walked through (they swing open: agents/zone.ts). */
  onTowerDoor: ((building: number, x: number, z: number) => void) | null = null;

  throughTower(x: number, z: number, y: number, dx: number, dz: number, onWalk: boolean): { x: number; z: number; y: number; onWalk: boolean; building: number; side: number } | null {
    if (this.under.at) return null;
    if (!onWalk) {
      if (this.interiorAt(x, z, y) < 0) return null;
      const p = this.walls.passAt(x, z, y, dx, dz, true);
      if (p) this.onTowerDoor?.(p.building, p.x, p.z);
      return p ? { x: p.ox, z: p.oz, y: p.oy, onWalk: true, building: p.building, side: p.side } : null;
    }
    const p = this.walls.passAt(x, z, y, dx, dz, false);
    if (!p) return null;
    this.onTowerDoor?.(p.building, p.x, p.z);
    const l = this.interiors.loaded.get(p.building);
    if (l && Math.abs(this.interiors.floorAt(p.ix, p.iz, p.y + 0.2) - p.y) < 0.4) return { x: p.ix, z: p.iz, y: p.y, onWalk: false, building: p.building, side: p.side };
    const on = this.walls.passesOf(p.building).filter((q) => q.live && q !== p).sort((a, b) => (a.nx * dx + a.nz * dz < b.nx * dx + b.nz * dz ? 1 : -1))[0];
    return on ? { x: on.ox, z: on.oz, y: on.oy, onWalk: true, building: p.building, side: on.side } : null;
  }

  /** The wall beyond a tower, for one who goes through it without a stop (the guards of a wall: combat/arena.ts), or null. */
  beyondTower(x: number, z: number, y: number, dx: number, dz: number): { x: number; z: number; y: number } | null {
    const p = this.under.at ? null : this.walls.passAt(x, z, y, dx, dz, false);
    const on = p && this.walls.passesOf(p.building).find((q) => q.live && q !== p);
    return on ? { x: on.ox, z: on.oz, y: on.oy } : null;
  }

  walkTopAt(x: number, z: number, y: number): number { return this.under.at ? NaN : this.walls.heightAt(x, z, y); }

  /** The nearest standing place on the ground when (x, z) lies within a wall or tower (a body set down there, or one that jumped from the walk). */
  groundBeside(x: number, z: number, out: P2): boolean {
    if (this.under.at) return this.under.nearest(x, z, 14, out);
    if (this.walls.inFootprint(x, z) || this.obstacles.blocked(x, z, 0.2)) return this.finder.nearestWalkable(x, z, 14, out);
    out.x = x; out.z = z;
    return true;
  }

  ladderFoot(x: number, z: number, reach: number): number | null {
    if (this.under.at) return null;
    const st = this.walls.stairFootNear(x, z, reach + 1);
    if (!st?.ladder || Math.hypot(st.ladder.x0 - x, st.ladder.z0 - z) > reach) return null;
    return st.yaw + Math.PI;
  }

  onLadder(x: number, z: number, y: number): number | null { return this.under.at || this.interiors.enabled ? this.interiors.ladderAt(x, z, y) : null; }

  rungNear(x: number, z: number, y: number, reach: number): Rung | null { return this.interiors.enabled || this.under.at ? this.interiors.rungNear(x, z, y, reach) : null; }

  beneath(): boolean { return this.under.at !== null; }

  findPath(from: P2, to: P2, maxLength = 0): P2[] | null {
    const buf = this.buf;
    if (!this.finder.way(from.x, from.z, to.x, to.z, maxLength, buf) && buf.n === 0) return null;
    const out: P2[] = [];
    for (let i = 0; i < buf.n; i++) out.push({ x: buf.x[i], z: buf.z[i] });
    if (out.length === 0) out.push({ x: to.x, z: to.z });
    return out;
  }

  nearestWalkable(x: number, z: number, maxDist: number, out: P2): boolean {
    if (this.under.at) return this.under.nearest(x, z, maxDist, out);
    return this.finder.nearestWalkable(x, z, maxDist, out);
  }

  /**
   * Can one point see the other: is the straight line clear of buildings, walls and tree trunks? (Not the planning grid's `finder.lineClear`,
   * which keeps a margin for bodies and says no from a cell beside a wall.) A metre and a half at each end is the standing place — a man
   * leaning on a wall, at a door, under a tree sees and is seen — and two people within a few metres always see one another.
   */
  lineClear(x0: number, z0: number, x1: number, z1: number): boolean {
    if (this.under.at) return this.under.clear(x0, z0, x1, z1);
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 3.5) return true;
    const n = Math.ceil(len / 0.6);
    const edge = 1.5 / len;
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (t < edge || t > 1 - edge) continue;
      if (this.obstacles.blocked(x0 + dx * t, z0 + dz * t, 0.25)) return false;
    }
    return true;
  }

  doorOf(buildingId: number): { x: number; z: number; yaw: number } | null {
    const o = { x: 0, z: 0, yaw: 0 };
    return this.doorInto(buildingId, o) ? o : null;
  }

  /** Allocation-free variant of doorOf; false when the building does not exist. The real main door where the plans are known. */
  doorInto(buildingId: number, out: { x: number; z: number; yaw: number }): boolean {
    const b = this.state.buildings.get(buildingId);
    if (!b) return false;
    const l = this.interiors.enabled ? this.interiors.placed(b) : null;
    if (l && l.plan.main >= 0) {
      // where the model really stands (a mill turned to its water, a tower to the middle of its place)
      const d = l.plan.doors[l.plan.main];
      this.interiors.toWorld(l, d.sx, d.sz, out);
      out.yaw = l.rot + Math.atan2(d.nx, d.nz);
      return true;
    }
    doorStand(b, out);
    return true;
  }

  /** Footprint size of a building kind (for callers placing things around it). */
  footprint(buildingId: number): { w: number; d: number } | null {
    const b = this.state.buildings.get(buildingId);
    if (!b) return null;
    const def = BUILDINGS[b.kind];
    return { w: def.w, d: def.d };
  }
}
