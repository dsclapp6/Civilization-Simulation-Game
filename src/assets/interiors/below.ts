// What lies under a castle and under a city (docs/INTERIORS.md §Below): the plan of a dungeon — a gallery with cells along it, the
// guardroom, the stair, the rack room with its drain, the armoury vault — and of a sewer that runs under the city wall. The same kind
// of plan as the inside of a house, so the same feet walk it, the same doors hang in it and the same layer draws it. Pure data.
import type { FurnKind, InteriorPlan, PBox, PDoor, PMark, PRoom } from './types';

/** How deep they lie under the ground they belong to (m): deep enough that nothing above and below is ever near in height. */
export const DUNGEON_DEPTH = 30, SEWER_DEPTH = 52;
const WALL = 0.4, H = 3.1;
/** The cells of a great dungeon and of a small one. */
export const CELLS_GREAT = 6, CELLS_SMALL = 3;

class Below {
  readonly solids: PBox[] = [];
  readonly walls: PBox[] = [];
  readonly plan: InteriorPlan;
  private nextDoor = 0;
  constructor(kind: 'dungeon' | 'sewer', key: string, level: number) {
    this.plan = {
      key, kind, level, culture: 'anglo', blocks: [], levels: [{ y: 0, cut: 2.35, name: kind === 'dungeon' ? 'The dungeon' : 'The sewer' }], rooms: [], floors: [], stairs: [],
      solids: this.solids, doors: [], windows: [], furniture: [], spots: [], lights: [], outside: [], partitions: this.walls, rails: [],
      bounds: { x0: 0, x1: 0, z0: 0, z1: 0 }, main: -1, marks: {},
    };
  }
  wall(x0: number, x1: number, z0: number, z1: number, y0 = -0.6, y1 = H + 0.1): void {
    const b = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1 };
    this.solids.push(b);
    this.walls.push(b);
  }
  /** A wall along x at z (its middle), from x0 to x1, with gaps. */
  wallX(z: number, x0: number, x1: number, gaps: ReadonlyArray<readonly [number, number]> = []): void {
    let at = x0;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > at) this.wall(at, a, z - WALL / 2, z + WALL / 2); at = Math.max(at, b); }
    if (x1 > at) this.wall(at, x1, z - WALL / 2, z + WALL / 2);
    for (const [a, b] of gaps) this.lintel({ x0: a, x1: b, z0: z - WALL / 2, z1: z + WALL / 2 });
  }
  wallZ(x: number, z0: number, z1: number, gaps: ReadonlyArray<readonly [number, number]> = []): void {
    let at = z0;
    for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > at) this.wall(x - WALL / 2, x + WALL / 2, at, a); at = Math.max(at, b); }
    if (z1 > at) this.wall(x - WALL / 2, x + WALL / 2, at, z1);
    for (const [a, b] of gaps) this.lintel({ x0: x - WALL / 2, x1: x + WALL / 2, z0: a, z1: b });
  }
  /** The masonry over an opening: drawn, over everybody's head. */
  private lintel(r: { x0: number; x1: number; z0: number; z1: number }): void {
    this.walls.push({ ...r, y0: 2.15, y1: H + 0.1 });
    // (and the threshold under it)
    this.floor(r.x0, r.x1, r.z0, r.z1, 0, 0);
  }
  room(name: string, x0: number, x1: number, z0: number, z1: number, ceil = H, y = 0): PRoom {
    const r: PRoom = { id: this.plan.rooms.length, name, level: 0, y, ceil, x0, x1, z0, z1 };
    this.plan.rooms.push(r);
    this.plan.floors.push({ x0, x1, z0, z1, y, level: 0, room: r.id });
    return r;
  }
  floor(x0: number, x1: number, z0: number, z1: number, y: number, room: number, drawn = true): void {
    this.plan.floors.push({ x0, x1, z0, z1, y, level: 0, room, ...(drawn ? {} : { drawn: false as const }) });
  }
  furn(kind: FurnKind, x: number, z: number, w: number, d: number, h: number, yaw = 0, solid = true, y = 0, v = 0.5): void {
    this.plan.furniture.push({ kind, x, z, y, yaw, w, d, h, solid, v });
    if (!solid) return;
    const turned = Math.abs(Math.sin(yaw)) > 0.7, hw = (turned ? d : w) / 2, hd = (turned ? w : d) / 2;
    this.solids.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: y, y1: y + h });
  }
  door(x: number, z: number, nx: number, nz: number, w: number, o: { outer?: boolean; y?: number; h?: number; color?: number; level?: number; bars?: boolean } = {}): number {
    const id = this.nextDoor++;
    const d: PDoor = {
      id, x, z, y: o.y ?? 0, w, h: o.h ?? 2.05, nx, nz, t: 0.25, outer: o.outer ?? false, kind: 'door', open: false, hinge: 1, leaves: 1, shape: 'flat', color: o.color ?? 0x3c3834,
      stone: true, level: o.level ?? 0, ...(o.bars ? { bars: true } : {}), sx: x + nx * 0.8, sz: z + nz * 0.8, sy: o.y ?? 0,
    };
    this.plan.doors.push(d);
    return id;
  }
  mark(name: string, x: number, z: number, yaw = 0, y = 0): void { (this.plan.marks as Record<string, PMark>)[name] = { x, y, z, yaw }; }
  light(x: number, z: number, y = 1.9, kind: 'hearth' | 'candle' | 'brazier' = 'candle', r = 8): void { this.plan.lights.push({ x, y, z, kind, r }); }
  done(): InteriorPlan {
    const p = this.plan;
    p.bounds = {
      x0: Math.min(...p.rooms.map((r) => r.x0)) - WALL, x1: Math.max(...p.rooms.map((r) => r.x1)) + WALL,
      z0: Math.min(...p.rooms.map((r) => r.z0)) - WALL, z1: Math.max(...p.rooms.map((r) => r.z1)) + WALL,
    };
    return p;
  }
}

/** Yaw towards +z is 0; towards −z is π; towards +x is π/2. */
const PZ = 0, NZ = Math.PI, PX = Math.PI / 2, NX = -Math.PI / 2;

const cache = new Map<string, InteriorPlan>();

/**
 * A dungeon. x along the gallery, the cells on its +z side, the rooms of the keepers on its −z side:
 *
 *      cell 0 | cell 1 | cell 2 | cell 3 | cell 4 | cell 5
 *     ─bars────bars────bars─────bars─────bars─────bars────
 *                       the gallery
 *     ─────  ──────────  ───────────  ─────────────D─────
 *      guardroom        | the stair | rack room | armoury
 */
export function dungeonPlan(great: boolean): InteriorPlan {
  const key = `dungeon:${great ? 1 : 0}`;
  const had = cache.get(key);
  if (had) return had;
  const b = new Below('dungeon', key, great ? 3 : 1);
  const n = great ? CELLS_GREAT : CELLS_SMALL;
  const cw = 4.4, x0 = -(n * cw) / 2, x1 = -x0;
  // three small cells would leave the keepers no room: the gallery is never shorter than this
  const g0 = Math.min(x0, -13.2), g1 = Math.max(x1, 13.2);
  const gz0 = -1.7, gz1 = 1.7, cz1 = 6.4, rz0 = -8.8;
  // ---- the gallery ----
  b.room('the gallery', g0, g1, gz0, gz1);
  b.wallZ(g0 - WALL / 2, rz0, cz1); b.wallZ(g1 + WALL / 2, rz0, cz1);
  b.wallX(cz1 + WALL / 2, g0 - WALL, g1 + WALL);
  b.wallX(rz0 - WALL / 2, g0 - WALL, g1 + WALL);
  if (g0 < x0) b.wall(g0, x0, gz1, cz1);
  if (g1 > x1) b.wall(x1, g1, gz1, cz1);
  // ---- the cells: bars before them, a barred door in the bars, stone between ----
  for (let i = 0; i < n; i++) {
    const a = x0 + i * cw, c = a + cw, m = (a + c) / 2, door = a + 1.05;
    b.room(`cell ${i + 1}`, a, c, gz1, cz1, 2.75);
    if (i > 0) b.wallZ(a, gz1 - WALL / 2, cz1);
    // the bars, and the gap the door hangs in
    const r0 = door + 0.5, r1 = c - 0.12;
    b.furn('cell_bars', (r0 + r1) / 2, gz1, r1 - r0, 0.08, 2.7);
    b.furn('cell_bars', a + 0.34, gz1, 0.36, 0.08, 2.7);
    b.furn('cell_bars', door, gz1, 1.0, 0.08, 0.6, 0, false, 2.1);
    b.door(door, gz1, 0, -1, 1.0, { color: 0x4a4038, bars: true });
    b.furn('pallet', c - 0.75, cz1 - 1.15, 0.95, 2.0, 0.3, 0, false, 0, i / n);
    b.furn('tub', a + 0.55, cz1 - 0.55, 0.42, 0.42, 0.4);
    b.furn(i % 2 ? 'chains' : 'bones', m - 0.3, cz1 - 0.12, 1.1, 0.2, 1.7, NZ, false, 0, i / n);
    b.plan.spots.push({ x: c - 0.75, z: cz1 - 1.15, y: 0, yaw: PZ, use: 'sleep', seat: 0.3, room: 1 + i });
    b.mark(`cell${i}`, m, gz1 + 2.2, NZ);
    b.mark(`bars${i}`, m + 0.6, gz1 + 0.62, NZ);
    b.mark(`door${i}`, door, gz1 - 0.75, PZ);
    b.mark(`bed${i}`, c - 0.75, cz1 - 1.15, PZ);
  }
  b.mark('stone', x0 + 2.9, cz1 - 0.75, PZ); b.mark('wall', x0 + cw - 0.55, gz1 + 1.3, PX);
  // ---- the guardroom ----
  const s0 = -4.6, s1 = 0.6, k1 = 6.2;
  const guard = b.room('the guardroom', g0, s0 - WALL, rz0, gz0 - WALL);
  void guard;
  b.wallX(gz0 - WALL / 2, g0, g1, [[g0 + 3.2, g0 + 5.4], [s0 + 1.1, s1 - 1.1], [2.4, 4.4], [9.1, 10.2]]);
  b.wallZ(s0 - WALL / 2, rz0, gz0 - WALL);
  b.furn('trestle', g0 + 3.7, -5.6, 2.2, 0.9, 0.78);
  b.furn('stool', g0 + 3.0, -4.75, 0.4, 0.4, 0.46, 0, false); b.furn('stool', g0 + 4.4, -4.75, 0.4, 0.4, 0.46, 0, false); b.furn('stool', g0 + 3.7, -6.5, 0.4, 0.4, 0.46, 0, false);
  b.furn('fireplace', g0 + 0.45, -5.6, 1.7, 0.8, 2.2, PX);
  b.furn('weapon_rack', g0 + 6.0, rz0 + 0.3, 1.8, 0.45, 1.7);
  b.furn('bunk', g0 + 1.4, rz0 + 0.65, 2.1, 0.9, 1.7);
  b.furn('chest', s0 - 1.1, rz0 + 0.55, 1.15, 0.65, 0.72);
  b.furn('key_hook', s0 - WALL - 0.06, -4.2, 0.5, 0.14, 0.5, NX, false, 1.35);
  b.furn('barrel', s0 - 1.0, -2.75, 0.6, 0.6, 0.85);
  b.plan.spots.push({ x: g0 + 3.0, z: -4.75, y: 0, yaw: NZ, use: 'sit', seat: 0.46, room: 1 + n }, { x: g0 + 4.4, z: -4.75, y: 0, yaw: NZ, use: 'sit', seat: 0.46, room: 1 + n });
  b.mark('table', g0 + 3.0, -4.7, NZ); b.mark('table2', g0 + 4.4, -4.7, NZ); b.mark('fire', g0 + 1.7, -4.4, NX);
  b.mark('keys', s0 - 0.95, -4.2, PX); b.mark('chest', s0 - 1.1, rz0 + 1.35, NZ);
  // ---- the stair: down from the castle ----
  b.room('the stair', s0, s1, rz0, gz0 - WALL, 6.4);
  b.wallZ(s1 + WALL / 2, rz0, gz0 - WALL);
  const st0 = -7.7, st1 = -2.9, top = 3.0, xm = (s0 + s1) / 2;
  b.plan.levels.push({ y: top, cut: top + 2.3, name: 'The stairhead' });
  b.plan.stairs.push({ x0: xm - 1.1, x1: xm + 1.1, z0: st0, z1: st1, y0: 0, y1: top, axis: 'z', dir: -1, kind: 'stair', from: 0, to: 1, w: 2.2 });
  b.plan.rooms.push({ id: b.plan.rooms.length, name: 'the stairhead', level: 1, y: top, ceil: 6.4, x0: s0, x1: s1, z0: rz0, z1: st0 });
  b.plan.floors.push({ x0: s0, x1: s1, z0: rz0, z1: st0 + 0.05, y: top, level: 1, room: b.plan.rooms.length - 1 });
  // the stair's own walls go on up over the low rooms beside it, the way out in the end one
  b.wall(s0 - WALL, s0, rz0 - WALL, gz0, H + 0.1, 6.5); b.wall(s1, s1 + WALL, rz0 - WALL, gz0, H + 0.1, 6.5); b.wall(s0, s1, gz0 - WALL, gz0, H + 0.1, 6.5);
  b.wall(s0, xm - 0.65, rz0 - WALL, rz0, H + 0.1, 6.5); b.wall(xm + 0.65, s1, rz0 - WALL, rz0, H + 0.1, 6.5);
  b.walls.push({ x0: xm - 0.65, x1: xm + 0.65, z0: rz0 - WALL, z1: rz0, y0: top + 2.2, y1: 6.5 });
  // (solid masonry to either hand of the flight: a stair cut through the rock)
  b.wall(s0, xm - 1.1, st0, st1 + 0.2, 0, 6.4); b.wall(xm + 1.1, s1, st0, st1 + 0.2, 0, 6.4);
  b.solids.push({ x0: s0, x1: s1, z0: rz0, z1: st0 - 0.2, y0: -0.6, y1: top - 0.5 });
  b.plan.main = b.door(xm, rz0, 0, -1, 1.3, { outer: true, y: top, h: 2.2, color: 0x4a3828, level: 1 });
  b.mark('foot', xm, st1 + 0.75, PZ); b.mark('up', xm, st0 - 0.45, NZ, top);
  // ---- the rack room, and the drain in its floor ----
  b.room('the rack room', s1 + WALL, k1, rz0, gz0 - WALL);
  b.wallZ(k1 + WALL / 2, rz0, gz0 - WALL);
  b.furn('rack', 3.3, -6.6, 1.2, 2.5, 0.95); b.furn('brazier', 1.7, -4.2, 0.6, 0.6, 1.05); b.furn('block', 5.2, -4.4, 0.6, 0.6, 0.6);
  b.furn('chains', 3.4, rz0 + 0.12, 1.6, 0.2, 1.8, PZ, false); b.furn('chains', 1.6, rz0 + 0.12, 1.0, 0.2, 1.8, PZ, false, 0, 0.8);
  b.furn('grate', 5.1, -7.6, 1.1, 1.1, 0.06, 0, false);
  b.mark('drain', 5.0, -6.7, NZ); b.mark('rack', 2.0, -5.6, PX);
  // ---- the armoury vault, behind a locked door ----
  b.room('the armoury', k1 + WALL, g1, rz0, gz0 - WALL);
  const vault = b.door(9.65, gz0, 0, 1, 1.1, { color: 0x4a3a2a });
  b.furn('weapon_rack', 8.2, rz0 + 0.3, 2.2, 0.45, 1.8, 0, true, 0, 0.1); b.furn('weapon_rack', 11.2, rz0 + 0.3, 2.2, 0.45, 1.8, 0, true, 0, 0.6);
  b.furn('armour', g1 - 0.6, -6.4, 0.6, 0.6, 1.8, NX); b.furn('armour', g1 - 0.6, -4.4, 0.6, 0.6, 1.8, NX, true, 0, 0.8);
  b.furn('chest', k1 + 1.1, -5.6, 1.1, 0.65, 0.72, PX); b.furn('crates', k1 + 1.0, -3.0, 1.0, 1.0, 0.9);
  b.mark('arms', 9.7, rz0 + 1.25, NZ); b.mark('vault', 9.65, gz0 + 0.8, NZ); b.mark('strong', k1 + 2.0, -5.6, NX);
  // where the keepers stand and walk
  b.mark('beat0', g0 + 1.2, -0.7, PX); b.mark('beat1', g1 - 1.2, -0.7, NX); b.mark('post', xm + 1.5, -0.9, PZ);
  b.mark('guard0', g0 + 4.3, -2.9, PZ); b.mark('guard1', 3.4, -0.9, PZ); b.mark('guard2', g1 - 2, 0.3, NX); b.mark('guard3', g0 + 2, 0.2, PX);
  void vault;
  b.light(g0 + 1.4, -5.6, 0.9, 'hearth', 9); b.light(1.7, -4.2, 1.1, 'brazier', 8); b.light(9.7, -5.0, 2.0, 'candle', 8); b.light(xm, -1.95, 2.2, 'candle', 9);
  for (let x = g0 + 3; x < g1 - 1; x += 6.2) b.light(x, gz0 + 0.12, 2.0, 'candle', 8);
  b.light(xm, rz0 + 0.5, top + 1.7, 'candle', 7);
  const p = b.done();
  cache.set(key, p);
  return p;
}

/** The index of the armoury's door among the doors of a dungeon's plan (the cells' come first, then the stairhead's). */
export function vaultDoor(plan: InteriorPlan): number { return plan.doors.length - 1; }

/**
 * A sewer under a city wall: in at the grating by the ditch (−z), a brick tunnel with a channel down the middle, a chamber half way where
 * somebody may be living, a grating to be lifted, and a ladder up into the city (+z). In a city with a dungeon the chamber has a way to its drain.
 */
export function sewerPlan(): InteriorPlan {
  const key = 'sewer:0';
  const had = cache.get(key);
  if (had) return had;
  const b = new Below('sewer', key, 1);
  const L = 30, hw = 2.5, ch = 0.85, c = 5.2;
  const tunnel = (name: string, z0: number, z1: number): void => {
    const r = b.room(name, -hw, -ch, z0, z1);
    r.x1 = hw;
    b.floor(ch, hw, z0, z1, 0, r.id);
    b.floor(-ch, ch, z0, z1, -0.38, r.id, false);
    b.furn('channel', 0, (z0 + z1) / 2, ch * 2, z1 - z0, 0.12, 0, false, -0.42);
    b.wallZ(-hw - WALL / 2, z0, z1); b.wallZ(hw + WALL / 2, z0, z1);
  };
  tunnel('the outfall', -L, -c);
  tunnel('the drain', c, L);
  // the chamber
  const room = b.room('the cistern', -6.2, -ch, -c, c, 3.8);
  room.x1 = 6.2;
  b.floor(ch, 6.2, -c, c, 0, room.id);
  b.floor(-ch, ch, -c, c, -0.38, room.id, false);
  b.furn('channel', 0, 0, ch * 2, c * 2, 0.12, 0, false, -0.42);
  b.wallZ(-6.2 - WALL / 2, -c - WALL, c + WALL); b.wallZ(6.2 + WALL / 2, -c - WALL, c + WALL, [[-0.7, 0.7]]);
  for (const z of [-c - WALL / 2, c + WALL / 2]) { b.wall(-6.2, -hw, z - WALL / 2, z + WALL / 2); b.wall(hw, 6.2, z - WALL / 2, z + WALL / 2); }
  for (const x of [-4.3, 4.3]) for (const z of [-3.3, 3.3]) b.furn('pillar', x, z, 0.7, 0.7, 3.8);
  b.furn('brazier', -4.6, 0.2, 0.6, 0.6, 1.05); b.furn('pallet', -5.5, -2.0, 0.95, 2.0, 0.3, 0, false, 0, 0.2); b.furn('pallet', -5.5, 2.4, 0.95, 2.0, 0.3, 0, false, 0, 0.7);
  b.furn('crates', 5.3, -4.2, 1.2, 1.2, 1.0); b.furn('barrels', 5.2, 4.2, 1.3, 1.0, 0.9); b.furn('chest', -5.6, 4.5, 1.1, 0.65, 0.72);
  // the way to the dungeon's drain: a short passage that ends at a ladder
  b.room('the narrow way', 6.2 + WALL, 9.6, -0.7, 0.7, 2.5);
  b.wallX(-0.7 - WALL / 2, 6.2 + WALL, 9.6 + WALL); b.wallX(0.7 + WALL / 2, 6.2 + WALL, 9.6 + WALL); b.wallZ(9.6 + WALL / 2, -0.7, 0.7);
  b.furn('ladder_up', 9.4, 0, 0.6, 0.2, 3.2, NX, false);
  // the ends
  b.wallX(-L - WALL / 2, -hw - WALL, hw + WALL); b.wallX(L + WALL / 2, -hw - WALL, hw + WALL);
  b.furn('ladder_up', -1.7, -L + 0.16, 0.6, 0.2, 3.2, PZ, false); b.furn('ladder_up', 1.7, L - 0.16, 0.6, 0.2, 3.2, NZ, false);
  // the grating across the drain: bars with a barred door over the near ledge, water passing under
  b.furn('cell_bars', -1.72, 15, 1.5, 0.08, 3.0); b.furn('cell_bars', 0, 15, ch * 2, 0.08, 3.3, 0, true, -0.4);
  b.furn('cell_bars', 1.03, 15, 0.34, 0.08, 3.0); b.furn('cell_bars', 2.36, 15, 0.28, 0.08, 3.0); b.furn('cell_bars', 1.7, 15, 1.0, 0.08, 0.9, 0, false, 2.1);
  b.door(1.7, 15, 0, -1, 1.0, { color: 0x3a3630, bars: true });
  b.mark('mouth', -1.7, -L + 1.0, PZ); b.mark('up', 1.7, L - 1.0, NZ); b.mark('cross', 8.6, 0, NX); b.mark('grating', 1.7, 14.2, PZ);
  b.mark('camp0', -3.4, 0.9, PX); b.mark('camp1', -4.4, -1.5, PX); b.mark('camp2', 3.2, 1.6, NX); b.mark('hoard', -4.7, 4.45, NX);
  b.light(-4.6, 0.2, 1.1, 'brazier', 10); b.light(1.9, L - 0.3, 2.4, 'candle', 7); b.light(-1.9, -L + 0.3, 2.4, 'candle', 7);
  for (const z of [-21, -12, 11, 21]) b.light(-hw + 0.12, z, 2.0, 'candle', 7);
  const p = b.done();
  cache.set(key, p);
  return p;
}
export const SEWER_GRATING = 0;
