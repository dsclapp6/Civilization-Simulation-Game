// What the player can interact with near a point: people, animals, building doors, strips and
// parcels, trees and rocks. Each candidate is scored by distance and by how much it is in front of
// the player (so the thing you are looking at wins), and carries a short label for the prompt.
import { BUILDINGS } from '../content/types';
import { angleDiff, pointInPolygon } from '../core/math';
import { fullName, type BuildingState } from '../sim/state';
import type { Strip } from '../world/types';
import { doorStand } from './geometry';
import { buildingName, parcelName, stripName, type NameContext } from './names';
import { scatterKindOf } from './nav/obstacles';
import { inSight } from './sight';
import type { InteractCandidate } from './types';
import type { Zone } from './zone';

const SCATTER_NAMES: Record<string, string> = {
  oak: 'Oak', beech: 'Beech', birch: 'Birch', ash: 'Ash', willow: 'Willow', pine: 'Pine', spruce: 'Spruce', apple: 'Apple tree',
  deadtree: 'Dead tree', rock_large: 'Rock', rock_small: 'Small rock', boulder: 'Boulder', crag: 'Standing crag', slab: 'Shelf of rock', bush: 'Bush', bramble: 'Brambles',
  stump: 'Old stump', log: 'Fallen log',
};

/** A coarse cell index over rectangles, built once. */
class CellIndex {
  private readonly cells = new Map<number, number[]>();
  constructor(private readonly cell: number, count: number, bounds: (i: number, out: number[]) => void) {
    const b = [0, 0, 0, 0];
    for (let i = 0; i < count; i++) {
      bounds(i, b);
      for (let cz = Math.floor(b[1] / cell); cz <= Math.floor(b[3] / cell); cz++) {
        for (let cx = Math.floor(b[0] / cell); cx <= Math.floor(b[2] / cell); cx++) {
          const key = cz * 4096 + cx;
          const arr = this.cells.get(key);
          if (arr) arr.push(i); else this.cells.set(key, [i]);
        }
      }
    }
  }
  at(x: number, z: number): readonly number[] | undefined { return this.cells.get(Math.floor(z / this.cell) * 4096 + Math.floor(x / this.cell)); }
  around(x: number, z: number, r: number, fn: (i: number) => void): void {
    const seen = new Set<number>();
    for (let cz = Math.floor((z - r) / this.cell); cz <= Math.floor((z + r) / this.cell); cz++) {
      for (let cx = Math.floor((x - r) / this.cell); cx <= Math.floor((x + r) / this.cell); cx++) {
        const arr = this.cells.get(cz * 4096 + cx);
        if (!arr) continue;
        for (const i of arr) if (!seen.has(i)) { seen.add(i); fn(i); }
      }
    }
  }
}

interface Index {
  strips: CellIndex;
  parcels: CellIndex;
  buildings: CellIndex | null;
  buildingList: BuildingState[];
  buildingRev: number;
  buildingCount: number;
}
const indexes = new WeakMap<object, Index>();

function indexFor(z: Zone): Index {
  let ix = indexes.get(z);
  const world = z.world;
  if (!ix) {
    ix = {
      strips: new CellIndex(64, world.strips.length, (i, b) => { const p = world.strips[i].poly; b[0] = Math.min(p[0].x, p[1].x, p[2].x, p[3].x); b[1] = Math.min(p[0].z, p[1].z, p[2].z, p[3].z); b[2] = Math.max(p[0].x, p[1].x, p[2].x, p[3].x); b[3] = Math.max(p[0].z, p[1].z, p[2].z, p[3].z); }),
      parcels: new CellIndex(64, world.parcels.length, (i, b) => {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const q of world.parcels[i].poly) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.z < z0) z0 = q.z; if (q.z > z1) z1 = q.z; }
        b[0] = x0; b[1] = z0; b[2] = x1; b[3] = z1;
      }),
      buildings: null, buildingList: [], buildingRev: -1, buildingCount: -1,
    };
    indexes.set(z, ix);
  }
  const st = z.state;
  if (ix.buildingRev !== st.buildingRevision || ix.buildingCount !== st.buildings.size) {
    ix.buildingRev = st.buildingRevision;
    ix.buildingCount = st.buildings.size;
    ix.buildingList = [...st.buildings.values()];
    const list = ix.buildingList;
    ix.buildings = new CellIndex(32, list.length, (i, b) => {
      const o = list[i];
      const def = BUILDINGS[o.kind];
      const r = Math.hypot(def.w, def.d) / 2 + 3;
      b[0] = o.x - r; b[1] = o.z - r; b[2] = o.x + r; b[3] = o.z + r;
    });
  }
  return ix;
}

const pool: InteractCandidate[] = [];
const scores: number[] = [];
let used = 0;

function take(): InteractCandidate {
  let c = pool[used];
  if (!c) { c = { target: { kind: 'self' }, x: 0, z: 0, distance: 0, label: '' }; pool[used] = c; }
  used++;
  return c;
}

export function findInteractables(zone: Zone, x: number, z: number, yaw: number, range: number, out: InteractCandidate[]): InteractCandidate[] {
  used = 0;
  scores.length = 0;
  const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
  const fx = x + sinY * 1.1, fz = z + cosY * 1.1;
  const r2 = range * range;
  const push = (target: InteractCandidate['target'], tx: number, tz: number, dist: number, label: string, bias: number, facingOK = true): void => {
    let pen = 0;
    if (facingOK && dist > 0.4) {
      const ang = Math.abs(angleDiff(yaw, Math.atan2(tx - x, tz - z)));
      pen = (ang / Math.PI) * 2.4;
    }
    const c = take();
    c.target = target; c.x = tx; c.z = tz; c.distance = dist; c.label = label;
    scores.push(dist + pen + bias);
  };

  // people: those he could speak to, not those behind a wall, a shut door or the floor over his head (sight.ts)
  const st = zone.state;
  const eyes = zone.player ? zone.player.draw.y : zone.nav.groundY(x, z);
  let houses: BuildingState[] | null = null;
  const seen = (tx: number, tz: number, ty: number): boolean => {
    if (!houses) { const near: BuildingState[] = []; const ix = indexFor(zone); if (!zone.below) ix.buildings?.around(x, z, range + 3, (i) => near.push(ix.buildingList[i])); houses = near; }
    return inSight(zone, x, z, eyes, tx, tz, ty, houses);
  };
  const names: NameContext = { state: st, world: zone.world };
  for (const a of zone.agentsArr) {
    if (a.dead || !a.visible) continue;
    const dx = a.x - x, dz = a.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2) continue;
    if (!seen(a.x, a.z, a.y)) continue;
    const p = a.person;
    const pl = a.plate;
    push({ kind: 'person', id: a.personId }, a.x, a.z, Math.sqrt(d2), pl ? (pl.sub ? `${pl.name} · ${pl.sub}` : pl.name) : fullName(p), -0.4);
  }
  // a seat to sit down on, or the one he sits on (docs/INTERIORS.md §Sitting)
  if (zone.sitting) push({ kind: 'ground', x: zone.sitting.x, z: zone.sitting.z }, x, z, 0, 'Your seat', -0.5, false);
  else if (zone.player) {
    const s = zone.seatNear(x, z, zone.player.draw.y, 1.25);
    if (s) push({ kind: 'ground', x: s.x, z: s.z }, s.x, s.z, Math.hypot(s.x - x, s.z - z), s.table ? 'A place at the table' : 'A seat', 0.3);
  }
  // the people inside the rooms drawn (docs/INTERIORS.md)
  for (const o of zone.indoors.people()) {
    const w = zone.indoors.positionOf(o.person);
    if (!w) continue;
    const dx = w.x - x, dz = w.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2) continue;
    const p = st.persons.get(o.person);
    if (!p || !seen(w.x, w.z, w.y ?? eyes)) continue;
    push({ kind: 'person', id: o.person }, w.x, w.z, Math.sqrt(d2), fullName(p), -0.4);
  }
  // animals
  for (const an of zone.fauna.list()) {
    const dx = an.x - x, dz = an.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2) continue;
    push({ kind: 'animal', id: an.id }, an.x, an.z, Math.sqrt(d2), zone.fauna.labelOf(an), -0.2);
  }
  // what lies and grows in the open country, and the wagons on the road (sim/wilds)
  for (const w of zone.wildThings(x, z, range)) push(w.scatter ? { kind: 'scatter', id: w.id } : { kind: 'item', id: w.id }, w.x, w.z, Math.hypot(w.x - x, w.z - z), w.label, w.first ? -2.2 : w.kind === 'carcass' || w.kind === 'body' ? -0.6 : w.kind === 'berries' ? -0.9 : -0.1);
  // (underground there is nothing else: no house, no tree, no field)
  if (zone.below) return best(out);
  // building doors
  const inRoom = zone.indoors.drawn.find((r) => r.inside)?.id ?? -1;
  const ix = indexFor(zone);
  const atBed = inRoom >= 0 ? zone.bedside?.() ?? -1 : -1;
  const door = zone.door;
  ix.buildings?.around(x, z, range + 8, (i) => {
    const b = ix.buildingList[i];
    const def = BUILDINGS[b.kind];
    if (def.segment || (inRoom >= 0 && b.id !== inRoom)) return;
    if (atBed === b.id) { push({ kind: 'building', id: b.id }, x, z, 0, 'Your bed', -3, false); return; }
    doorStand(b, door);
    // a building whose inside is known: its nearest real doorway, outside or in (a chamber's door), is where it is used
    const l = zone.nav.interiors.loaded.get(b.id);
    if (l) {
      const loc = { x: 0, z: 0 };
      zone.nav.interiors.toLocal(l, x, z, loc);
      let bd = Infinity, bi = -1;
      l.plan.doors.forEach((d, i) => {
        if (d.kind === 'small' || d.kind === 'arch') return;
        const dd = Math.hypot(d.x - loc.x, d.z - loc.z);
        if (dd < bd) { bd = dd; bi = i; }
      });
      if (bi >= 0) {
        const d = l.plan.doors[bi];
        const w = zone.nav.interiors.toWorld(l, d.x - d.nx * 0.05, d.z - d.nz * 0.05, { x: 0, z: 0 });
        door.x = w.x; door.z = w.z;
      }
    }
    // a tent: once inside it, the bed at the back is what one uses
    if (b.kind === 'tent' && Math.hypot(x - b.x, z - b.z) < 2.5) { door.x = b.x - Math.sin(b.rot) * 1.2; door.z = b.z - Math.cos(b.rot) * 1.2; }
    // distance to the door or to the footprint, whichever is nearer
    // standing in its room he is at it, wherever its door is: a counter, a tavern's bar
    const dd = inRoom === b.id ? Math.min(2.4, Math.hypot(door.x - x, door.z - z)) : Math.hypot(door.x - x, door.z - z);
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    const lx = (x - b.x) * c - (z - b.z) * s, lz = (x - b.x) * s + (z - b.z) * c;
    const ex = Math.max(0, Math.abs(lx) - def.w / 2), ez = Math.max(0, Math.abs(lz) - def.d / 2);
    const dFoot = Math.hypot(ex, ez);
    // the point is always the door, so a caller checking its action range against (x, z) agrees with `distance`
    void dFoot;
    if (dd > range) return;
    const name = buildingName(names, b);
    push({ kind: 'building', id: b.id }, door.x, door.z, dd, b.construction < 1 ? `${name} (being built)` : name, 0.5);
  });
  // trees and rocks
  // (under a roof there is no tree, no strip and no garden to put a spade in: they are the other side of the wall, or under the floor)
  if (inRoom >= 0) return best(out);
  zone.nav.obstacles.forSolids(x - range, z - range, x + range, z + range, (ch, i) => {
    const dx = ch.x[i] - x, dz = ch.z[i] - z;
    const d = Math.max(0, Math.sqrt(dx * dx + dz * dz) - ch.r[i]);
    if (d > range) return;
    const name = SCATTER_NAMES[scatterKindOf(ch.kind[i])] ?? 'Tree';
    push({ kind: 'scatter', id: ch.id[i] }, ch.x[i], ch.z[i], d, name, 0.35);
  });
  // strips and parcels under or just ahead of the player
  const strips = ix.strips.at(fx, fz);
  const stripsHere = ix.strips.at(x, z);
  const seenStrip = new Set<number>();
  for (const list of [stripsHere, strips]) {
    if (!list) continue;
    for (const id of list) {
      if (seenStrip.has(id)) continue;
      seenStrip.add(id);
      const s: Strip = zone.world.strips[id];
      if (!pointInPolygon(x, z, s.poly) && !pointInPolygon(fx, fz, s.poly)) continue;
      const ss = st.strips.get(id);
      const inHere = pointInPolygon(x, z, s.poly);
      push({ kind: 'strip', id }, inHere ? x : fx, inHere ? z : fz, inHere ? 0 : 1.1, stripName(names, s, ss), 3.4, false);
    }
  }
  const seenParcel = new Set<number>();
  for (const list of [ix.parcels.at(x, z), ix.parcels.at(fx, fz)]) {
    if (!list) continue;
    for (const id of list) {
      if (seenParcel.has(id)) continue;
      seenParcel.add(id);
      const p = zone.world.parcels[id];
      if (!pointInPolygon(x, z, p.poly) && !pointInPolygon(fx, fz, p.poly)) continue;
      const inHere = pointInPolygon(x, z, p.poly);
      push({ kind: 'parcel', id }, inHere ? x : fx, inHere ? z : fz, inHere ? 0 : 1.1, parcelName(p.use), 3.8, false);
    }
  }
  return best(out);
}

/** Best first. */
function best(out: InteractCandidate[]): InteractCandidate[] {
  const n = used;
  const order: number[] = [];
  for (let i = 0; i < n; i++) order.push(i);
  order.sort((a, b) => scores[a] - scores[b]);
  out.length = 0;
  for (const i of order) out.push(pool[i]);
  return out;
}
