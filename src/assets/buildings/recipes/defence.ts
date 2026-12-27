// Defence: palisade, curtain wall, wall tower, gatehouse, motte and keep, stone keep, great hall,
// barracks, archery butts, training yard, tent. Wall segments (palisade, wall) run along local x
// and tile seamlessly end to end; their local +z face is the outside (field side).
import type { BuildingDef } from '../../../content/types';
import { F, Layer, Mat, MeshBuilder, shade, type V2, type V3 } from '../../core/builder';
import { decorInto } from '../../props/props';
import { crenelLine, crenelRing, cupola, enterSide, fenceRun, flagPole, hint, house, opening, roundShell, yardSolid, roundTower, windowRow, chimney, type Ctx, type Opening, type Rect, type Side } from '../parts';
import { buildCone, buildRoof, roofLook, type RoofMat } from '../roof';
import { COL, roofTint, type WallKind } from '../style';
import { squareTower } from './church';
import { ovFor, vernacular } from '../vernacular';

/**
 * A pair of gate leaves hung on the jambs at ±pw/2 across the passage at `z`: swung back (open), closed with a draw-bar
 * (shut), or battered in — one leaf hanging askew off its top hinge, the other thrown down flat, splinters about (broken).
 */
function gateLeaves(ctx: Ctx, pw: number, z: number, h: number, state: 'open' | 'shut' | 'broken', stone = false): void {
  const { b, lod } = ctx;
  const oak = stone ? 0x5e4329 : COL.timberRaw;
  const leaf = (w: number) => {
    b.box(0, 0, -0.07, w, h, 0.07, { side: shade(oak, 0.9), pz: oak, nz: shade(oak, 0.95) });
    if (lod === 0) for (const y of [0.5, h * 0.5, h - 0.5]) b.box(0.05, y - 0.06, 0.07, w - 0.05, y + 0.06, 0.1, COL.iron);
  };
  b.state({ layer: Layer.Detail, flags: F.Burn | F.Snow }, () => {
    for (const sd of [-1, 1]) {
      b.push(); b.translate(sd * pw / 2, 0, z);
      // each leaf is built along its local +x from the hinge; the right one turned round to point at the middle; a leaf
      // swings inwards (-z) when it opens
      const swing = stone ? 1.45 : 1.0;
      if (state === 'open') b.rotY(sd < 0 ? swing : Math.PI - swing);
      else if (state === 'shut') b.rotY(sd < 0 ? 0 : Math.PI);
      else if (sd < 0) { b.rotY(0.45); b.rotZ(-0.22); }
      else { b.translate(-0.3, 0.08, -0.4); b.rotY(Math.PI - 0.3); b.rotX(-Math.PI / 2); }
      leaf(pw / 2 - 0.02);
      b.pop();
    }
    if (state === 'shut') {
      // the draw-bar across both leaves, in its iron staples
      b.box(-pw / 2 - 0.15, h * 0.48, z - 0.25, pw / 2 + 0.15, h * 0.48 + 0.2, z - 0.07, shade(oak, 0.8));
    } else if (state === 'broken' && lod === 0) {
      for (let i = 0; i < 7; i++) {
        const x = -pw / 2 + ((i * 0.37) % 1) * pw, zz = z - 0.6 - ((i * 0.53) % 1) * 1.8, a = i * 1.3;
        b.beam([x, 0.06, zz], [x + Math.cos(a) * 0.9, 0.08, zz + Math.sin(a) * 0.9], 0.12, 0.05, shade(oak, 0.85 + (i % 3) * 0.08));
      }
    }
  });
}

export function castleStone(ctx: Ctx): number {
  const s = ctx.s;
  // (the northern plain has no building stone: its great castles are of brick on a foot of boulders)
  if (s.id === 'teuton') return COL.brick;
  return s.id === 'gael' || s.id === 'cymric' ? COL.stoneGrey : s.id === 'norse' ? 0x8b8a85 : s.stone;
}

/**
 * The courses that break a great wall up, by the country's habit: bands of a darker stone all the way up (as at Caernarfon), a foot of
 * another stone, or pale string courses. Each is [from, to, colour] in metres up a wall of height H.
 */
export function castleBands(ctx: Ctx, H: number): Array<[number, number, number]> {
  const col = castleStone(ctx), id = ctx.s.id, out: Array<[number, number, number]> = [];
  if (id === 'cymric' || id === 'franc') { for (let y = 2.9; y < H - 1.2; y += 2.3) out.push([y, y + 0.55, shade(col, id === 'franc' ? 0.72 : 0.62)]); }
  else if (id === 'teuton') { out.push([-1, 2.6, 0x8b8a85]); for (let y = 5.2; y < H - 1.2; y += 3.1) out.push([y, y + 0.22, COL.stonePale]); }
  else if (id === 'anglo') { out.push([-1, 2.4, shade(col, 0.82)]); out.push([H * 0.6, H * 0.6 + 0.36, COL.stoneTrim]); }
  return out;
}

export function castleWall(ctx: Ctx): WallKind {
  if (ctx.s.id === 'teuton') return 'brick';
  return ctx.s.id === 'norse' ? 'rubble' : ctx.s.id === 'gael' || ctx.s.id === 'cymric' ? 'rubble' : 'stone';
}

function decor(ctx: Ctx, kind: Parameters<typeof decorInto>[1], x: number, z: number, rot = 0, s = 1): void {
  if (ctx.lod !== 0) return;
  const b = ctx.b;
  b.push(); b.layer = Layer.Decor; b.translate(x, 0, z); b.rotY(rot); if (s !== 1) b.scale(s, s, s);
  decorInto(b, kind, ctx.seed + Math.round(x * 7 + z * 13));
  b.layer = Layer.Wall; b.pop();
}

/** Arrow slit decal (cross loop) on the current side frame. */
function loop(b: MeshBuilder, u: number, v: number, h = 1.2): void {
  b.quad([u - 0.06, v, 0.02], [u + 0.06, v, 0.02], [u + 0.06, v + h, 0.02], [u - 0.06, v + h, 0.02], 0x1a1612);
  b.quad([u - 0.25, v + h * 0.55, 0.021], [u + 0.25, v + h * 0.55, 0.021], [u + 0.25, v + h * 0.62, 0.021], [u - 0.25, v + h * 0.62, 0.021], 0x1a1612);
}

/**
 * A flight of stone (or timber) steps, solid to the ground, rising from x0 at y0 to x1 at y1 across the band z0..z1 — and its
 * record for the navigation (an interior plan's 'steps': docs/INTERIORS.md), so one walks up it.
 */
export function flight(ctx: Ctx, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, col: number, timber = false, alongZ = false): void {
  const { b } = ctx;
  // along z: the same flight in a frame turned so its x runs along world z (x0..x1 are then z, z0..z1 are x)
  if (alongZ) { b.push(); b.rotY(-Math.PI / 2); b.scale(1, 1, -1); }
  const n = Math.max(3, Math.round((y1 - y0) / 0.28));
  const run = x1 - x0;
  b.state({ layer: Layer.Wall, flags: F.Snow | (timber ? F.Burn : 0) }, () => {
    for (let i = 0; i < n; i++) {
      const xa = x0 + (run * i) / n, xb = x0 + (run * (i + 1)) / n;
      const top = y0 + ((y1 - y0) * (i + 1)) / n;
      if (timber) b.box(Math.min(xa, xb), top - 0.06, z0, Math.max(xa, xb), top, z1, { top: 0x9a7a52, side: 0x7a5a3a });
      else b.box(Math.min(xa, xb), Math.min(-0.4, y0 - 1.4), z0, Math.max(xa, xb), top, z1, { side: shade(col, i % 2 ? 0.93 : 0.97), top: shade(col, 1.06) });
    }
    if (timber) for (const z of [z0 + 0.04, z1 - 0.04]) b.beam([x0, y0, z], [x1, y1, z], 0.08, 0.18, 0x6a4a2e);
  });
  hint(ctx, { kind: 'steps', x: x0 - Math.sign(run) * 0.02, y: y0, z: (z0 + z1) / 2, x1, y1, z1: (z0 + z1) / 2, w: Math.abs(z1 - z0) });
  if (alongZ) b.pop();
}

/** A landing at height y over x0..x1 × z0..z1, solid to the ground, recorded as a floor (docs/INTERIORS.md). */
export function landing(ctx: Ctx, x0: number, x1: number, z0: number, z1: number, y: number, col: number): void {
  ctx.b.state({ layer: Layer.Wall, flags: F.Snow }, () => ctx.b.box(x0, -0.4, z0, x1, y, z1, { side: shade(col, 0.95), top: shade(col, 1.06) }));
  hint(ctx, { kind: 'landing', x: x0, y, z: z0, x1, y1: y, z1 });
}

/** The stairs up a curtain wall (agents/nav/walls.ts has the foot and the head from here): how wide a flight is, and its landings. */
export const WALL_STAIR = { width: 1.75, turn: 1.2, head: 1.1, foot: 0.5 } as const;

/**
 * The stairs up to a wall-walk at H against the inner face (z = zf, inside towards -z): two broad flights, the lower outside the upper,
 * with a landing to turn on between them and another at the head, level with the walk, where the inner parapet stops. Two men pass on
 * them, and a body walks up without having to find the one step where the flights meet.
 */
export function walkStair(ctx: Ctx, L: number, zf: number, H: number, col: number): { x0: number; x1: number } {
  const { width: w, turn, head, foot } = WALL_STAIR;
  const xa = -L / 2 + 0.05, xb = L / 2 - 0.05;
  const xm = xb - turn, xh = xa + head;
  const low = xm - (xa - foot), up = xm - xh, hm = (H * low) / (low + up);
  flight(ctx, xa - foot, xm, zf - 2 * w, zf - w, 0, hm, col);
  level(ctx, xm, xb, zf - 2 * w, zf, hm, col);
  flight(ctx, xm, xh, zf - w, zf, hm, H, col);
  level(ctx, xa, xh, zf - w, zf, H, col, 0.55);
  // a kerb along the open side of the upper flight and round the landing: low blocks, a pace apart
  if (ctx.lod === 0) ctx.b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    ctx.b.box(xb - 0.16, hm, zf - 2 * w, xb, hm + 0.42, zf, { side: shade(col, 0.9), top: shade(col, 1.08) }, 'b');
    ctx.b.box(xa, H, zf - w, xa + 0.16, H + 0.6, zf, { side: shade(col, 0.9), top: shade(col, 1.08) }, 'b');
  });
  return { x0: xa, x1: xh };
}

/** A level stretch of a stair, solid to the ground; to the navigation a flight that does not rise (`over`: how far it laps onto the walk). */
function level(ctx: Ctx, x0: number, x1: number, z0: number, z1: number, y: number, col: number, over = 0): void {
  ctx.b.state({ layer: Layer.Wall, flags: F.Snow }, () => ctx.b.box(x0, -0.4, z0, x1, y, z1, { side: shade(col, 0.95), top: shade(col, 1.06) }));
  hint(ctx, { kind: 'steps', x: x0, y, z: (z0 + z1 + over) / 2, x1, y1: y, z1: (z0 + z1 + over) / 2, w: z1 + over - z0 });
}

export function palisade(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b, lod } = ctx;
  const L = def.w;
  const n = 13;
  const H = q >= 2 ? 3.6 : 2.7;
  const zf = q >= 2 ? 0.28 : 0.0;
  const sides = lod === 0 ? 6 : 4;
  b.state({ layer: Layer.Wall, flags: F.Snow | F.Burn }, () => {
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (L * (i + 0.5)) / n;
      const h = H + ((i * 37 + 11) % 7) * 0.06;
      const r = 0.15;
      b.cyl(x, zf, -0.5, h, r, r * 0.95, sides, { side: shade(COL.bark, 0.95 + ((i * 13) % 5) * 0.03) }, { top: false, bottom: false, rot: i });
      b.cyl(x, zf, h, h + 0.42, r * 0.95, 0, sides, 0xa8875e, { top: false, bottom: false, rot: i });
    }
    // Horizontal wale on the inside, tying the stakes.
    b.box(-L / 2, 1.0, zf - 0.28, L / 2, 1.2, zf - 0.12, s.timber);
    if (q >= 2) {
      // Fighting platform behind the stakes.
      b.box(-L / 2, 1.85, -0.5, L / 2, 1.95, zf - 0.13, { top: 0x9a7a52, side: 0x7a5a3a });
      for (const x of [-L / 2 + 0.5, L / 2 - 0.5]) b.box(x - 0.08, -0.3, -0.45, x + 0.08, 1.85, -0.3, s.timber);
      b.box(-L / 2, 2.6, zf - 0.28, L / 2, 2.72, zf - 0.14, s.timber);
    }
  });
  // every other length of a fighting palisade has its ladder up to the platform (agents/nav/walls.ts: the same lengths)
  if (q >= 2 && ((ctx.bucket ?? 0) % 2) === 0) {
    b.state({ layer: Layer.Detail, flags: F.Snow | F.Burn }, () => {
      for (const x of [-0.3, 0.3]) b.beam([x, 0, -2.0], [x, 2.6, -0.07], 0.06, 0.08, s.timber);
      for (let i = 1; i < 7; i++) { const t = i / 7; b.box(-0.3, 1.95 * t - 0.03, -2.0 + 1.45 * t - 0.03, 0.3, 1.95 * t + 0.03, -2.0 + 1.45 * t + 0.03, s.timber); }
    });
    hint(ctx, { kind: 'steps', x: 0, y: 0, z: -2.05, x1: 0, y1: 1.95, z1: -0.5, w: 0.6 });
  }
}

export function curtainWall(ctx: Ctx, def: BuildingDef): void {
  const { level: q, b, lod } = ctx;
  const L = def.w, D = def.d;
  const H = q >= 2 ? 9.0 : 7.0;
  const col = castleStone(ctx);
  const wall = castleWall(ctx);
  const rc: Rect = { x0: -L / 2, x1: L / 2, z0: -D / 2, z1: D / 2 - 0.22 - (q >= 2 ? 0.42 : 0) };
  const bands = castleBands(ctx, H), footCol = bands.length && bands[0][0] < 0 ? bands[0][2] : shade(col, 0.95);
  // The battered foot: it keeps rams and miners off the wall and throws what is dropped from above out among them.
  const bat = q >= 2 ? 0.56 : 0.2, batH = q >= 2 ? 2.4 : 1.4;
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    b.taperBox(rc.x0, -0.8, rc.z0, rc.x1, batH, rc.z1 + bat, 0, bat, { side: footCol, top: footCol }, 'px nx nz');
    b.quad([rc.x1, -0.8, rc.z0], [rc.x0, -0.8, rc.z0], [rc.x0, 1.2, rc.z0], [rc.x1, 1.2, rc.z0], footCol);
    if (lod < 2 && q >= 2) b.box(rc.x0, batH - 0.06, rc.z1, rc.x1, batH + 0.1, rc.z1 + 0.09, { side: shade(col, 1.08), top: shade(col, 1.12) }, 'px nx nz');
    // here and there a buttress up the face, where the ground is soft or the wall long
    if (q >= 2 && lod < 2 && ctx.bucket === 2) b.taperBox(-0.75, -0.8, rc.z1 - 0.1, 0.75, H - 1.2, rc.z1 + 0.5, 0, 0.38, { side: shade(col, 1.02), top: shade(col, 1.08) }, 'nz b');
  });
  b.push();
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    for (const side of ['pz', 'nz'] as Side[]) {
      enterSide(b, rc, side, 1.2);
      bandedWall(b, L, 1.2, H, wall, col, bands, side === 'pz');
      if (lod === 0 && side === 'pz') { const u = ctx.bucket === 2 ? 2.1 : 1.5; loop(b, -u, 2.6); loop(b, u, 2.6); if (q >= 2 && ctx.bucket !== 2) loop(b, 0, 5.0); }
      b.pop();
    }
    // End caps (hidden where segments abut).
    b.quad([rc.x1, 1.2, rc.z1], [rc.x1, 1.2, rc.z0], [rc.x1, H, rc.z0], [rc.x1, H, rc.z1], shade(col, 0.9));
    b.quad([rc.x0, 1.2, rc.z0], [rc.x0, 1.2, rc.z1], [rc.x0, H, rc.z1], [rc.x0, H, rc.z0], shade(col, 0.9));
    // Wall-walk.
    b.box(rc.x0, H - 0.15, rc.z0, rc.x1, H, rc.z1, { top: 0x9a948a, side: col }, 'px nx b');
  });
  b.pop();
  const out = q >= 2 ? 0.42 : 0;
  if (q >= 2) {
    // Machicolations: the parapet steps out on corbels.
    b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
      b.box(rc.x0, H - 0.3, rc.z1 - 0.1, rc.x1, H + 0.05, rc.z1 + out, { side: col, top: col, bottom: shade(col, 0.6) }, 'px nx');
      if (lod === 0) for (let i = 0; i < 8; i++) {
        const x = rc.x0 + 0.375 + i * 0.75;
        b.taperBox(x - 0.17, H - 1.1, rc.z1, x + 0.17, H - 0.3, rc.z1 + out, 0, 0, shade(col, 0.95), 'nz');
      }
    });
  }
  // Crenellated parapet on the outside, low parapet on the inside; tiles every 1.5 m.
  crenelLine(ctx, rc.x0, rc.x1, rc.z1 + out, H, col, { thick: 0.5, period: 1.5, merlon: 0.9, h: 0.95, phase: 0.3 });
  // one segment in four has its stairs up from the inside (agents/nav/walls.ts stairOf: the same segments), where the low inner
  // parapet stops for the head of the flight
  const stair = (ctx.bucket ?? 1) === 0;
  const gap = stair ? walkStair(ctx, L, rc.z0, H, col) : null;
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    if (gap) b.box(gap.x1, H, rc.z0, rc.x1, H + 0.65, rc.z0 + 0.35, { side: col, top: shade(col, 1.06) }, 'nx');
    else b.box(rc.x0, H, rc.z0, rc.x1, H + 0.65, rc.z0 + 0.35, { side: col, top: shade(col, 1.06) }, 'px nx');
  });
  ctx.out.doors.length = 0;
}

/** A face of wall from y0 to y1 (its own frame starts at y0), in one field between its bands; the stones are laid by the shader. */
function bandedWall(b: MeshBuilder, L: number, y0: number, y1: number, wall: WallKind, col: number, bands: ReadonlyArray<readonly [number, number, number]>, outer: boolean): void {
  void wall;
  const face = (a: number, c: number, k: number): void => { if (c - a > 0.01) b.quad([-L / 2, a - y0, 0], [L / 2, a - y0, 0], [L / 2, c - y0, 0], [-L / 2, c - y0, 0], k); };
  let y = y0;
  for (const [a, c, k] of outer ? bands : []) {
    const p = Math.max(y0, a), q = Math.min(y1, c);
    if (q <= y) continue;
    face(y, p, col); face(p, q, k); y = q;
  }
  face(y, y1, col);
}

/**
 * The doors a wall-walk runs through a tower by, at the height of the walk: one on each side but that of its door on the ground (which
 * of them a length of wall ends against depends on where the tower stands; one with no wall before it is kept barred: agents/doors.ts).
 */
function walkDoors(ctx: Ctx, off: number, y: number, frame: 'stone' | 'timber'): void {
  const { b, s } = ctx;
  for (const a of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
    b.push(); b.rotY(a); b.translate(0, y, off);
    opening(ctx, { side: 'pz', u: 0, w: 0.95, h: 2.05, y: 0, kind: 'door', frame, ...(frame === 'stone' ? { shape: 'pointed' as const, color: s.doors[0] } : {}) });
    b.pop();
  }
}

export function wallTower(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b, lod } = ctx;
  const col = castleStone(ctx);
  const H = q >= 2 ? 14 : 11;
  const round = s.towerShape === 'round';
  if (s.id === 'norse' && q === 1) {
    // Timber tower with a plank-parapeted fighting platform on top (a place to stand: no hood; docs/INTERIORS.md).
    const S1 = def.w - 1.2;
    squareTower(ctx, 0, 0, S1, 11, { wall: 'planks', crenel: true, spire: 'none', belfry: false });
    // the door into the tower, whose ladders go up to the fighting floor under the hood (docs/INTERIORS.md)
    b.push(); b.translate(0, 0.5, S1 / 2);
    opening(ctx, { side: 'pz', u: 0, w: 0.9, h: 1.95, y: 0, kind: 'door', frame: 'timber' });
    b.pop();
    walkDoors(ctx, S1 / 2, 7.05, 'timber');
    ctx.out.doors.push({ x: 0, z: def.d / 2 + 0.2 });
    return;
  }
  let top: number;
  if (round) {
    const R = def.w / 2 - 0.55;
    // the top is the wall-walk's floor: open and crenellated, whatever the roofs of the place (docs/INTERIORS.md)
    top = roundTower(ctx, 0, 0, R, H, col, { batter: 0.42, crenel: true, roof: 'none', roofH: R * 2.6, sides: lod === 0 ? 16 : 8, bands: castleBands(ctx, H), head: 0.24 });
    // The door (a real one: inside, ladders go up round the walls to the top, the wall-walk's floor; docs/INTERIORS.md) and loops.
    b.push(); b.translate(0, 0, R + 0.01);
    opening(ctx, { side: 'pz', u: 0, w: 0.85, h: 2.25, y: 0.1, kind: 'door', frame: 'stone', shape: 'pointed', color: s.doors[0] });
    if (lod === 0) { loop(b, 0, 4.2); loop(b, 0, 7.4); if (q >= 2) loop(b, 0, 10.6); }
    b.pop();
    roundShell(ctx, 0, 0, R, H, 'stone', { role: 'tower', plinth: 0.1 });
    if (lod === 0) for (const a of [Math.PI / 2 + 0.9, Math.PI / 2 - 0.9]) { b.push(); b.translate(Math.cos(a) * (R + 0.01), 0, Math.sin(a) * (R + 0.01)); b.rotY(Math.PI / 2 - a); loop(b, 0, 5.5); if (q >= 2) loop(b, 0, 9.2); b.pop(); }
    walkDoors(ctx, R + 0.01, q >= 2 ? 9.05 : 7.05, 'stone');
    ctx.out.doors.push({ x: 0, z: R + 0.6 });
  } else {
    const S = def.w - 1.5;
    top = squareTower(ctx, 0, 0, S, H, { wall: castleWall(ctx), crenel: true, spire: 'none', belfry: false, pinnacles: false, course: false });
    b.push(); b.translate(0, 0.5, S / 2);
    opening(ctx, { side: 'pz', u: 0, w: 0.9, h: 2.35, y: 0, kind: 'door', frame: 'stone', shape: 'pointed', color: s.doors[0] });
    if (lod === 0) { loop(b, -1.2, 3.5); loop(b, 1.2, 6.3); }
    b.pop();
    walkDoors(ctx, S / 2, q >= 2 ? 9.05 : 7.05, 'stone');
    ctx.out.doors.push({ x: 0, z: S / 2 + 0.6 });
  }
  if (q >= 2) flagPole(ctx, 0, top - 0.3, 0, 3.0, ctx.owner);
}

export function gatehouse(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b, lod } = ctx;
  const W = def.w, D = def.d;
  const pw = 3.2;
  if (q === 1) {
    // Timber gate tower over a palisade gate.
    const tw = 2.6;
    for (const sd of [-1, 1]) {
      const rc: Rect = { x0: sd < 0 ? -W / 2 + 0.6 : pw / 2, x1: sd < 0 ? -pw / 2 : W / 2 - 0.6, z0: -D / 2 + 1.2, z1: D / 2 - 1.2 };
      // the left tower is the way up: a door from the passage near the back, ladders inside to the top (docs/INTERIORS.md)
      const ops: Opening[] = [{ side: 'pz', u: 0, w: 0.4, h: 0.5, y: 5.4, kind: 'slit', frame: 'timber' }];
      if (sd < 0) ops.push({ side: 'px', u: (rc.z1 - rc.z0) / 2 - 1.0, w: 0.85, h: 1.9, y: 0, kind: 'door', frame: 'timber' });
      house(ctx, { rect: rc, plinthH: 0.2, role: sd < 0 ? 'tower' : '', storeys: [{ h: 6.4, wall: 'planks', frame: 'none', openings: ops }], roof: null });
      void tw;
    }
    // The room over the passage (the winch room: the portcullis rises into it), between the towers; over both a plank deck at the
    // height of the towers' tops with a plank parapet all round: the fighting top, where the wall-walk goes (no roof over it).
    const top = 6.6;
    const br: Rect = { x0: -pw / 2, x1: pw / 2, z0: -D / 2 + 1.3, z1: D / 2 - 1.3 };
    b.push(); b.translate(0, 4.4, 0);
    house(ctx, {
      rect: br, plinthH: 0, noFloor: true,
      storeys: [{ h: top - 4.4, wall: 'planks', frame: 'none', openings: [
        { side: 'pz', u: 0, w: 1.4, h: 0.7, y: 1.0, kind: 'window', frame: 'timber', shutters: true },
        { side: 'nz', u: 0, w: 1.0, h: 0.6, y: 1.0, kind: 'window', frame: 'timber', shutters: false },
      ] }],
      roof: null,
    });
    b.pop();
    const hx = W / 2 - 0.6, hz = D / 2 - 1.2;
    b.state({ layer: Layer.Wall, flags: F.Snow | F.Burn }, () => b.box(-hx, top - 0.12, -hz, hx, top, hz, { top: 0x9a7a52, side: 0x7a5a3a }, 'b'));
    const pcol = COL.plankTar;
    crenelLine(ctx, -hx, hx, hz, top, pcol, { thick: 0.2, period: 1.3, merlon: 0.8, h: 0.55, phase: 0.25 });
    crenelLine(ctx, -hx, hx, -hz + 0.2, top, pcol, { thick: 0.2, period: 1.3, merlon: 0.8, h: 0.55, phase: 0.25 });
    b.push(); b.rotY(Math.PI / 2);
    crenelLine(ctx, -hz, hz, hx, top, pcol, { thick: 0.2, period: 1.3, merlon: 0.8, h: 0.55, phase: 0.25 });
    crenelLine(ctx, -hz, hz, -hx + 0.2, top, pcol, { thick: 0.2, period: 1.3, merlon: 0.8, h: 0.55, phase: 0.25 });
    b.pop();
    // The gate leaves: open inwards, shut and barred, or battered in (FortView).
    gateLeaves(ctx, pw, -D / 2 + 1.5, 3.6, ctx.gate ?? 'open');
    ctx.out.doors.push({ x: 0, z: D / 2 + 0.3 }, { x: 0, z: -D / 2 - 0.3 });
    return;
  }
  // Stone twin-towered gatehouse: two blocks flanking a vaulted passage, D-shaped towers in front.
  const col = castleStone(ctx);
  const wall = castleWall(ctx);
  const H = 11.5;
  const zf = 1.6;
  for (const sd of [-1, 1]) {
    const rc: Rect = { x0: sd < 0 ? -W / 2 + 0.5 : pw / 2, x1: sd < 0 ? -pw / 2 : W / 2 - 0.5, z0: -D / 2 + 0.5, z1: zf };
    // the left block is the guardroom and the way up: a door from the passage at its back end, ladders inside to the top
    const gops: Opening[] = [{ side: 'nz', u: 0, w: 0.6, h: 1.0, y: 5.5, kind: 'window', frame: 'stone', shape: 'pointed' }];
    if (sd < 0) gops.push({ side: 'px', u: (rc.z1 - rc.z0) / 2 - 1.0, w: 0.9, h: 2.1, y: 0, kind: 'door', frame: 'stone', shape: 'round' });
    house(ctx, { rect: rc, plinthH: 0.6, role: sd < 0 ? 'tower' : '', storeys: [{ h: H - 0.6, wall, frame: 'none', openings: gops }], roof: null });
    const R = 1.85;
    const tx = sd * (W / 2 - 0.5 - R), tz = zf;
    roundTower(ctx, tx, tz, R, H + 1.2, col, { batter: 0.35, crenel: true, roof: s.towerRoof === 'cone' ? 'slate' : 'none', roofH: R * 2.5, sides: lod === 0 ? 14 : 8, bands: castleBands(ctx, H + 1.2), head: 0.2 });
    if (lod === 0) for (const a of [Math.PI / 2, Math.PI / 2 + sd * 0.8]) { b.push(); b.translate(tx + Math.cos(a) * (R + 0.01), 0, tz + Math.sin(a) * (R + 0.01)); b.rotY(Math.PI / 2 - a); loop(b, 0, 3.0); loop(b, 0, 6.6); b.pop(); }
  }
  // Upper block bridging the passage.
  const ub: Rect = { x0: -pw / 2 - 0.05, x1: pw / 2 + 0.05, z0: -D / 2 + 0.5, z1: zf };
  b.push(); b.translate(0, 4.4, 0);
  house(ctx, { rect: ub, plinthH: 0, noFloor: true, storeys: [{ h: H - 4.4, wall, frame: 'none', openings: [{ side: 'pz', u: 0, w: 0.9, h: 1.5, y: 2.3, kind: 'window', frame: 'stone', shape: 'pointed', mullions: 1, lit: 0.9 }] }], roof: null });
  b.pop();
  // Arch spandrels front and back, and the half-raised portcullis.
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    for (const [z, dir] of [[zf, 1], [-D / 2 + 0.5, -1]] as [number, number][]) {
      const pts: V2[] = [[-pw / 2, 4.45], [-pw / 2, 2.7], [-pw * 0.38, 3.5], [-pw * 0.18, 4.0], [0, 4.2], [pw * 0.18, 4.0], [pw * 0.38, 3.5], [pw / 2, 2.7], [pw / 2, 4.45]];
      b.push(); b.translate(0, 0, z + dir * 0.01); if (dir < 0) b.rotY(Math.PI);
      b.flat(pts, 0, col);
      b.flat([...pts].reverse().map(([u, v]) => [u, v] as V2), -0.02, shade(col, 0.6));
      b.pop();
    }
  });
  // The portcullis: half raised when the gate is open, down when shut, wrenched up and bent when battered in; the oak
  // leaves behind it (FortView).
  const gate = ctx.gate ?? 'open';
  if (lod < 2) b.state({ layer: Layer.Detail, flags: F.Snow }, () => {
    const z = zf - 0.35;
    const y0 = gate === 'shut' ? 0.25 : gate === 'broken' ? 3.1 : 2.5;
    for (let i = 0; i <= 6; i++) {
      if (gate === 'broken' && (i === 2 || i === 5)) continue;
      const x = -pw / 2 + 0.2 + ((pw - 0.4) * i) / 6;
      const bend = gate === 'broken' && i === 3 ? 0.35 : 0;
      b.beam([x, y0, z + bend], [x, 4.3, z], 0.1, 0.1, 0x3a3430);
      b.cyl(x, z + bend, y0 - 0.25, y0, 0, 0.05, 4, 0x3a3430, { top: false });
    }
    const rows = Math.max(1, Math.floor((4.3 - y0) / 0.45));
    for (let k = 0; k < rows; k++) b.box(-pw / 2 + 0.1, y0 + 0.2 + k * 0.45, z - 0.06, pw / 2 - 0.1, y0 + 0.28 + k * 0.45, z + 0.06, 0x3a3430);
  });
  gateLeaves(ctx, pw, zf - 1.1, 4.0, gate, true);
  // The arch between the drums: a fighting gallery on corbels over the gate, its murder slots dark beneath, and the lord's shield.
  if (lod < 2) b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    const gx = W / 2 - 0.5 - 2 * 1.85 + 0.35, g0 = zf + 0.04, g1 = zf + 1.05, y = 7.9;
    b.box(-gx, y, g0, gx, y + 1.5, g1, { side: col, top: 0x9a948a, bottom: 0x1c1a18 }, 'nz');
    b.box(-gx - 0.02, y - 0.12, g0, gx + 0.02, y + 0.06, g1 + 0.08, { side: shade(col, 1.08), top: shade(col, 1.12), bottom: shade(col, 0.5) }, 'nz');
    const n = 4;
    for (let i = 0; i < n; i++) { const x = -gx + 0.2 + ((2 * gx - 0.4) * i) / (n - 1); b.taperBox(x - 0.14, y - 1.0, g0, x + 0.14, y - 0.12, g1, 0, 0, { side: shade(col, 0.96), top: col }, 'nz'); }
    if (lod === 0) {
      b.push(); b.translate(0, 0, g1); loop(b, 0, y + 0.35, 0.8); b.pop();
      // the shield, on a panel of pale stone
      b.box(-0.62, 5.0, zf, 0.62, 6.6, zf + 0.08, { side: COL.stoneTrim, top: COL.stoneTrim }, 'nz');
      const sh: V2[] = [[-0.42, 6.42], [-0.42, 5.75], [-0.26, 5.4], [0, 5.15], [0.26, 5.4], [0.42, 5.75], [0.42, 6.42]];
      b.flat(sh, zf + 0.12, ctx.owner ?? 0x8a2f28);
      b.flat([[-0.42, 5.98], [-0.42, 5.75], [0.42, 6.18], [0.42, 6.42]], zf + 0.14, 0xe6d9b0);
    }
  });
  // Passage floor (cobbles) and crenellations.
  b.state({ layer: Layer.Ground, flags: F.NoAO }, () => b.box(-pw / 2, -0.05, -D / 2 + 0.4, pw / 2, 0.06, zf + 0.1, { top: 0x8e8a80, side: 0x7a766e }, 'b'));
  crenelLine(ctx, -W / 2 + 0.5, W / 2 - 0.5, zf, H, col, { thick: 0.45, period: 1.5, merlon: 0.9, phase: 0.3 });
  crenelLine(ctx, -W / 2 + 0.5, W / 2 - 0.5, -D / 2 + 0.95, H, col, { thick: 0.45, period: 1.5, merlon: 0.9, phase: 0.3 });
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => b.box(-W / 2 + 0.5, H - 0.25, -D / 2 + 0.5, W / 2 - 0.5, H - 0.05, zf, { top: 0x9a948a, side: col }, 'b'));
  flagPole(ctx, 0, H, (zf - D / 2 + 0.5) / 2, 3.2, ctx.owner);
  ctx.out.doors.length = 0;
  ctx.out.doors.push({ x: 0, z: D / 2 + 0.3 }, { x: 0, z: -D / 2 - 0.3 });
  void opening;
}

export function motte(ctx: Ctx, def: BuildingDef): void {
  const { s, b, lod } = ctx;
  const R = def.w / 2 - 0.4;
  const top = 7.6, rt = 5.2;
  // Earthen mound (grass), with a worn path.
  b.state({ layer: Layer.Ground, flags: F.Snow | F.Grass }, () => {
    const prof: V2[] = [[R, -0.6], [R - 0.2, 0.4], [R - 1.8, 2.4], [R - 3.6, 4.6], [rt + 0.6, 6.9], [rt, top], [rt - 0.1, top + 0.05], [0, top + 0.08]];
    b.lathe(prof, lod === 0 ? 20 : 12, [0x6a8a3a, 0x6f8f3c, 0x748f40, 0x6a8a3a, 0x7a8a46, 0x8a7a50, 0x8a7a50], {});
  });
  // Palisade ring on top with a gate gap facing +z.
  const n = lod === 0 ? 40 : 18;
  b.state({ layer: Layer.Wall, flags: F.Snow | F.Burn }, () => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.18) continue;
      const x = Math.cos(a) * (rt - 0.25), z = Math.sin(a) * (rt - 0.25);
      const h = 2.3 + (i % 3) * 0.12;
      b.cyl(x, z, top - 0.4, top + h, 0.17, 0.16, lod === 0 ? 5 : 4, COL.bark, { top: false, bottom: false });
      b.cyl(x, z, top + h, top + h + 0.4, 0.16, 0, lod === 0 ? 5 : 4, 0xa8875e, { top: false, bottom: false });
    }
  });
  // Timber keep with an overhanging fighting gallery and a hipped roof.
  b.push(); b.translate(0, top, -0.6);
  const kr: Rect = { x0: -2.2, x1: 2.2, z0: -2.2, z1: 2.2 };
  const mat: RoofMat = s.id === 'norse' ? 'shingle' : s.id === 'anglo' || s.id === 'franc' ? 'shingle' : s.id === 'gael' ? 'heather' : 'shingle';
  const res = house(ctx, {
    rect: kr, plinthH: 0.3, noFloor: true,
    storeys: [
      { h: 4.2, wall: 'planks', frame: 'none', openings: [{ side: 'pz', u: 0, w: 1.0, h: 1.9, y: 0, kind: 'door', frame: 'timber' }, { side: 'px', u: 0, w: 0.3, h: 0.6, y: 2.4, kind: 'slit', frame: 'timber' }] },
      { h: 2.3, wall: 'planks', frame: 'none', jetty: { pz: 0.6, nz: 0.6, px: 0.6, nx: 0.6 }, openings: [
        { side: 'pz', u: 0, w: 0.8, h: 0.6, y: 0.9, kind: 'window', frame: 'timber', shutters: true },
        { side: 'nx', u: 0, w: 0.3, h: 0.6, y: 0.8, kind: 'slit', frame: 'timber' }, { side: 'px', u: 0, w: 0.3, h: 0.6, y: 0.8, kind: 'slit', frame: 'timber' },
      ] },
    ],
    roof: { type: 'pyramid', pitch: 50, mat, ov: 0.45, gov: 0.45, ridge: 'plain' },
  });
  b.pop();
  flagPole(ctx, 0, top + res.roof.topY - 0.4, -0.6, 2.8, ctx.owner);
  ctx.out.smoke.push([1.2, top + res.roof.topY - 1.2, -0.6]);
  // Flying bridge / stair from the foot of the mound to the gate.
  b.state({ layer: Layer.Wall, flags: F.Snow | F.Burn }, () => {
    const z0 = R + 0.2, z1 = rt - 0.2;
    const pts: V3[] = [[0, 0.25, z0 - 0.6], [0, top + 0.1, z1]];
    b.beam(pts[0], pts[1], 1.4, 0.12, { top: 0x9a7a52, side: 0x7a5a3a });
    const steps = lod === 0 ? 14 : 6;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const y = 0.25 + (top - 0.15) * t, z = z0 - 0.6 + (z1 - z0 + 0.6) * t;
      if (lod === 0) b.box(-0.7, y, z - 0.05, 0.7, y + 0.06, z + 0.12, 0x8a6a46);
      if (i % 3 === 0) for (const x of [-0.75, 0.75]) b.box(x - 0.07, y - 0.4 - y * 0.0, z - 0.07, x + 0.07, y + 1.0, z + 0.07, s.timber);
      if (i % 4 === 0) b.box(-0.08, -0.3, z - 0.08, 0.08, y, z + 0.08, s.timber);
    }
    for (const x of [-0.75, 0.75]) b.beam([x, 1.25, z0 - 0.6], [x, top + 1.0, z1], 0.06, 0.06, s.timber);
    hint(ctx, { kind: 'steps', x: 0, y: 0.25, z: z0 - 0.6, x1: 0, y1: top + 0.08, z1: z1 - 0.1, w: 1.3 });
  });
  // the top of the mound inside the stakes, and the way in from the bridge through their gap
  const tt = rt * 0.72;
  hint(ctx, { kind: 'landing', x: -tt, y: top + 0.08, z: -tt - 0.6, x1: tt, z1: tt - 0.6 });
  hint(ctx, { kind: 'landing', x: -0.8, y: top + 0.08, z: tt - 0.6, x1: 0.8, z1: rt - 0.2 });
  // the mound itself is solid to anyone at its foot (the bridge's corridor apart)
  const Rm = R * 0.97, inner = R * 0.7;
  for (const q of [[-inner, -0.85, -inner, inner], [0.85, inner, -inner, inner], [-0.85, 0.85, -inner, Math.min(rt - 0.8, tt - 1.2)],
    [-inner, inner, -Rm, -inner], [inner, Rm, -inner, inner], [-Rm, -inner, -inner, inner], [-inner, -0.85, inner, Rm], [0.85, inner, inner, Rm]]) {
    hint(ctx, { kind: 'solid', x: q[0], y: -1, z: q[2], x1: q[1], y1: top - 0.5, z1: q[3] });
  }
  ctx.out.doors.push({ x: 0, z: R + 0.1 });
}

export function keepStone(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b, lod } = ctx;
  const col = castleStone(ctx);
  const wall = castleWall(ctx);
  const S = 12.4;
  const H = q === 1 ? 17 : q === 2 ? 20 : 23;
  const rc: Rect = { x0: -S / 2, x1: S / 2, z0: -def.d / 2 + 1.0, z1: -def.d / 2 + 1.0 + S };
  const cz = (rc.z0 + rc.z1) / 2;
  // Battered base.
  b.state({ layer: Layer.Ground, flags: F.Snow }, () => b.taperBox(rc.x0 - 0.7, -0.8, rc.z0 - 0.7, rc.x1 + 0.7, 1.8, rc.z1 + 0.7, 0.62, 0.62, { side: shade(col, 0.92), top: col }));
  const ops: Opening[] = [];
  for (const side of ['pz', 'nz', 'px', 'nx'] as Side[]) {
    ops.push(...windowRow(side, S, 2, { w: 0.5, h: 1.1, y: 4.5, kind: 'slit', frame: 'stone', shape: 'round', shutters: false, lit: 0.4 }));
    ops.push(...windowRow(side, S, 3, { w: 0.9, h: 1.6, y: H * 0.55, frame: 'stone', shape: 'round', shutters: false, mullions: 1, lit: 0.8 }));
    if (q >= 2) ops.push(...windowRow(side, S, 2, { w: 1.0, h: 1.7, y: H * 0.78, frame: 'stone', shape: 'round', shutters: false, mullions: 1, lit: 0.9 }));
  }
  house(ctx, { rect: rc, plinthH: 1.6, storeys: [{ h: H - 1.6, wall, frame: 'none', quoins: false, openings: ops }], roof: null });
  // String courses at the floors, and a corbel table that carries the parapet out over the walls.
  if (lod < 2) b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    for (const side of ['pz', 'nz', 'px', 'nx'] as Side[]) {
      enterSide(b, rc, side, 0);
      for (const [a, c, k] of castleBands(ctx, H)) if (a > 1.8) b.box(-S / 2, a, 0, S / 2, c, 0.03, { side: k, top: k }, 'nz px nx');
      for (const y of [H * 0.33, H * 0.5]) b.box(-S / 2, y, 0, S / 2, y + 0.2, 0.12, { side: shade(col, 1.08), top: shade(col, 1.12) }, 'nz px nx');
      if (lod === 0) for (let i = 0; i < 9; i++) { const u = -S / 2 + 1.7 + i * ((S - 3.4) / 8); b.taperBox(u - 0.16, H - 0.95, 0, u + 0.16, H - 0.25, 0.34, 0, 0, shade(col, 0.95), 'nz'); }
      b.pop();
    }
  });
  // Pilaster buttresses at corners and mid-faces.
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    for (const side of ['pz', 'nz', 'px', 'nx'] as Side[]) {
      enterSide(b, rc, side, 0);
      for (const u of [-S / 2 + 0.6, 0, S / 2 - 0.6]) b.box(u - 0.6, 1.7, 0, u + 0.6, H - 0.1, 0.32, { side: shade(col, 1.02), top: shade(col, 1.08) }, 'nz');
      b.pop();
    }
  });
  // Parapet and corner turrets.
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => b.box(rc.x0, H - 0.3, rc.z0, rc.x1, H, rc.z1, { top: 0x7a746c, side: col }, 'b'));
  const per = 1.55;
  crenelLine(ctx, rc.x0 - 0.1, rc.x1 + 0.1, rc.z1 + 0.15, H, col, { thick: 0.5, period: per, merlon: 0.95, phase: 0.3 });
  crenelLine(ctx, rc.x0 - 0.1, rc.x1 + 0.1, rc.z0 + 0.35, H, col, { thick: 0.5, period: per, merlon: 0.95, phase: 0.3 });
  b.push(); b.translate(0, 0, cz); b.rotY(Math.PI / 2); b.translate(0, 0, -cz);
  crenelLine(ctx, -S / 2 + 0.4, S / 2 - 0.4, cz + S / 2 + 0.15, H, col, { thick: 0.5, period: per, merlon: 0.95, phase: 0.3 });
  crenelLine(ctx, -S / 2 + 0.4, S / 2 - 0.4, cz - S / 2 + 0.35, H, col, { thick: 0.5, period: per, merlon: 0.95, phase: 0.3 });
  b.pop();
  const turretRoof: RoofMat | 'none' = q >= 3 && s.towerRoof === 'cone' ? 'slate' : 'none';
  for (const [x, z] of [[rc.x0 + 1.1, rc.z0 + 1.1], [rc.x1 - 1.1, rc.z0 + 1.1], [rc.x1 - 1.1, rc.z1 - 1.1], [rc.x0 + 1.1, rc.z1 - 1.1]] as [number, number][]) {
    const th = H + (q >= 2 ? 3.6 : 2.4);
    if (s.towerShape === 'round' || q >= 3) {
      const top = roundTower(ctx, x, z, 1.25, th, col, { batter: 0, crenel: turretRoof === 'none', roof: turretRoof, roofH: 3.2, sides: lod === 0 ? 10 : 6 });
      if (q >= 2 && lod < 2 && (x > 0) === (z > cz)) flagPole(ctx, x, top - 0.2, z, 2.6, ctx.owner, 'pennant');
    } else {
      // Square corner turret: plain shaft rising above the parapet with its own merlons.
      b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
        b.box(x - 1.25, H - 2.0, z - 1.25, x + 1.25, th, z + 1.25, { side: shade(col, 1.02), top: 0x7a746c }, 'b');
        b.box(x - 1.32, th - 0.25, z - 1.32, x + 1.32, th - 0.05, z + 1.32, shade(col, 1.08), 'b');
      });
      crenelLine(ctx, x - 1.32, x + 1.32, z + 1.32, th, col, { thick: 0.3, period: 0.88, merlon: 0.5, phase: 0.05, h: 0.7 });
      crenelLine(ctx, x - 1.32, x + 1.32, z - 1.02, th, col, { thick: 0.3, period: 0.88, merlon: 0.5, phase: 0.05, h: 0.7 });
      void squareTower;
    }
  }
  if (q >= 2) flagPole(ctx, 0, H, cz, 4.2, ctx.owner);
  // Forebuilding with an external stair to the first-floor entrance on +z.
  const fb: Rect = { x0: -3.4, x1: 1.6, z0: rc.z1, z1: def.d / 2 - 0.4 };
  house(ctx, { rect: fb, plinthH: 0.6, storeys: [{ h: 7.4, wall, frame: 'none', openings: [{ side: 'px', u: 0.15, w: 1.2, h: 2.4, y: 4.4, kind: 'door', frame: 'stone', shape: 'round' }, { side: 'pz', u: -1.4, w: 0.4, h: 1.0, y: 2.0, kind: 'slit', frame: 'stone' }, { side: 'pz', u: 0.8, w: 0.4, h: 1.0, y: 5.2, kind: 'slit', frame: 'stone' }] }], roof: null });
  crenelLine(ctx, fb.x0, fb.x1, fb.z1, 7.9, col, { thick: 0.45, period: 1.2, merlon: 0.7, phase: 0.25 });
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    b.box(fb.x0, 7.75, fb.z0, fb.x1, 8.0, fb.z1, { top: 0x7a746c, side: col }, 'b');
  });
  // the stair along the front of the forebuilding, up to a landing before the door on the first floor (docs/INTERIORS.md)
  // the stair up the east side of the forebuilding to a landing before its door, 5 m up (docs/INTERIORS.md)
  const doorY = 0.6 + 4.4, dz = (fb.z0 + fb.z1) / 2 - 0.15;
  flight(ctx, fb.x1 + 5.0, fb.x1 + 0.85, dz - 0.6, dz + 0.6, 0, doorY, col);
  landing(ctx, fb.x1, fb.x1 + 0.85, dz - 0.6, dz + 0.6, doorY, col);
  void lod;
  ctx.out.doors.length = 0;
  ctx.out.doors.push({ x: fb.x1 + 5.4, z: dz });
  ctx.out.smoke.push([rc.x0 + 3, H + 0.6, cz]);
  void chimney; void buildCone; void roofLook; void roofTint;
}

export function greatHall(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b, lod } = ctx;
  const col = castleStone(ctx);
  const wall: WallKind = s.id === 'norse' ? 'planks' : castleWall(ctx);
  const mat: RoofMat = s.id === 'norse' ? 'shingle' : s.richRoof;
  const { ov } = ovFor(mat);
  const W = def.w, D = def.d;
  const rect: Rect = { x0: -W / 2 + 0.7, x1: W / 2 - (q >= 2 ? 2.2 : 0.7), z0: -D / 2 + 0.85, z1: D / 2 - 1.9 };
  const L = rect.x1 - rect.x0;
  const H = q >= 2 ? 7.4 : 6.6;
  const fk = wall === 'planks' ? 'timber' : 'stone';
  const res = house(ctx, {
    rect, plinthH: 0.4,
    storeys: [{ h: H, wall, frame: 'none', quoins: wall === 'stone', openings: [
      { side: 'pz', u: -L / 2 + 1.6, w: 1.4, h: 2.6, y: 0, kind: 'door', frame: fk, shape: 'pointed' },
      ...windowRow('pz', L, 4, { w: 1.2, h: 3.0, y: 2.6, kind: 'big', frame: fk, shape: 'pointed', mullions: 1, shutters: false, lit: 1 }, [-L / 2 + 1.6]),
      ...windowRow('nz', L, 4, { w: 1.2, h: 3.0, y: 2.6, kind: 'big', frame: fk, shape: 'pointed', mullions: 1, shutters: false, lit: 0.9 }),
      { side: 'px', u: 0, w: 2.0, h: 3.4, y: 2.2, kind: 'big', frame: fk, shape: 'pointed', mullions: 2, lit: 1 },
    ] }],
    roof: { type: 'gable', pitch: Math.max(52, s.pitch), mat, ov, gov: 0.12, ridge: 'plain' },
    parapet: wall !== 'planks' ? (s.crowSteps ? 'crow' : q >= 2 ? 'crow' : 'coping') : undefined,
  });
  if (wall !== 'planks') {
    const bt = (x: number) => Math.abs(x - (rect.x0 + 1.6)) < 1.3;
    for (const [z, d] of [[rect.z1, 1], [rect.z0, -1]] as [number, 1 | -1][]) {
      b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
        for (let i = 0; i <= 5; i++) {
          const x = rect.x0 + 0.3 + ((L - 0.6) * i) / 5;
          if (d > 0 && bt(x)) continue;
          b.taperBox(x - 0.3, -0.3, d > 0 ? z : z - 0.6, x + 0.3, H * 0.8, d > 0 ? z + 0.6 : z, 0.02, 0.2, col);
        }
      });
    }
  }
  // Porch over the screens-passage door.
  const pr: Rect = { x0: rect.x0 + 0.4, x1: rect.x0 + 2.8, z0: rect.z1, z1: D / 2 - 0.35 };
  house(ctx, { rect: pr, plinthH: 0.4, noFloor: true, storeys: [{ h: 3.2, wall, frame: 'none', openings: [{ side: 'pz', u: 0, w: 1.4, h: 2.5, y: 0, kind: 'door', frame: fk, shape: 'pointed', open: true }] }], roof: { type: 'gable', axis: 'z', pitch: 52, mat, ov: 0.15, gov: 0.1, ridge: 'plain' }, parapet: wall !== 'planks' ? 'coping' : undefined });
  // Louvre over the central hearth, lateral chimney at level 2, oriel at the dais end.
  cupola(ctx, rect.x0 + L * 0.45, (rect.z0 + rect.z1) / 2, res.roof.topY - 0.4, 1.3, 1.1, mat === 'thatch' ? 'thatch' : s.id === 'norse' ? 'shingle' : 'lead', { open: false });
  ctx.out.smoke.push([rect.x0 + L * 0.45, res.roof.topY + 1.6, (rect.z0 + rect.z1) / 2]);
  if (q >= 2) {
    chimney(ctx, { x: rect.x0 + L * 0.7, z: rect.z0 - 0.3, baseY: -0.3, topY: res.roof.topY + 0.8, w: 1.2, d: 0.7, color: col, pots: 2, shoulderY: H });
    // Oriel bay on the dais (east) end.
    const oy = 2.2;
    b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
      b.taperBox(rect.x1, oy - 1.2, -1.4, rect.x1 + 1.3, oy, 1.4, 0.0, 0.0, col);
      b.box(rect.x1, oy, -1.4, rect.x1 + 1.3, oy + 3.6, 1.4, { side: col, top: shade(col, 1.06) });
    });
    enterSide(b, { x0: rect.x1, x1: rect.x1 + 1.3, z0: -1.4, z1: 1.4 }, 'px', oy);
    opening(ctx, { side: 'px', u: 0, w: 1.8, h: 2.6, y: 0.5, kind: 'big', frame: 'stone', shape: 'pointed', mullions: 2, lit: 1 });
    b.pop();
    crenelLine(ctx, rect.x1 + 0.0, rect.x1 + 1.3, 1.45, oy + 3.6, col, { thick: 0.35, period: 0.65, merlon: 0.4 });
  }
  flagPole(ctx, rect.x1 - 0.3, res.roof.ridgeY + 0.5, (rect.z0 + rect.z1) / 2, 3.0, ctx.owner);
}

export function barracks(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b } = ctx;
  if (q === 1) {
    const res = vernacular(ctx, { W: def.w, D: def.d, q: 1, frontWindows: 3, backWindows: 2, chimney: 'ridge', doorAt: -0.3, extra: [], decor: ['woodpile', 'barrel'] });
    weaponRack(ctx, res.rect.x1 - 1.2, res.rect.z1 + 0.35);
    return;
  }
  const col = castleStone(ctx);
  const wall = castleWall(ctx);
  const mat: RoofMat = s.id === 'norse' ? 'shingle' : s.richRoof;
  const { ov, gov } = ovFor(mat);
  const rect: Rect = { x0: -def.w / 2 + gov + 0.2, x1: def.w / 2 - gov - 0.2, z0: -def.d / 2 + ov + 0.2, z1: def.d / 2 - 0.75 };
  const L = rect.x1 - rect.x0;
  const upperWall: WallKind = q >= 3 ? wall : s.id === 'norse' ? 'planks' : s.id === 'teuton' ? 'daub' : 'weatherboard';
  const res = house(ctx, {
    rect, plinthH: 0.35,
    storeys: [
      { h: 3.0, wall, frame: 'none', quoins: wall === 'stone', openings: [
        { side: 'pz', u: -L / 4, w: 1.1, h: 2.2, y: 0, kind: 'door', frame: 'stone', shape: 'round' },
        { side: 'pz', u: L / 4, w: 1.1, h: 2.2, y: 0, kind: 'door', frame: 'stone', shape: 'round' },
        ...windowRow('pz', L, 6, { w: 0.4, h: 1.0, y: 1.2, kind: 'slit', frame: 'stone', shutters: false, lit: 0.6 }, [-L / 4, L / 4]),
        ...windowRow('nz', L, 5, { w: 0.4, h: 1.0, y: 1.2, kind: 'slit', frame: 'stone', shutters: false }),
      ] },
      { h: 2.6, wall: upperWall, frame: upperWall === 'daub' ? 'fachwerk' : 'none', openings: [
        ...windowRow('pz', L, 5, { w: 0.7, h: 0.8, y: 0.8, frame: upperWall === 'stone' ? 'stone' : 'timber', shutters: upperWall !== 'stone', lit: 0.8 }),
        ...windowRow('nz', L, 4, { w: 0.6, h: 0.7, y: 0.8, frame: upperWall === 'stone' ? 'stone' : 'timber', shutters: false }),
      ] },
    ],
    roof: q >= 3 ? { type: 'hip', pitch: 30, mat, ov: 0.05, gov: 0.05, ridge: 'plain' } : { type: 'gable', pitch: s.pitch, mat, ov, gov, ridge: 'plain' },
  });
  if (q >= 3) {
    const y = res.eaveY;
    crenelLine(ctx, rect.x0 - 0.1, rect.x1 + 0.1, rect.z1 + 0.1, y, col, { thick: 0.4, period: 1.4, merlon: 0.8 });
    crenelLine(ctx, rect.x0 - 0.1, rect.x1 + 0.1, rect.z0 + 0.3, y, col, { thick: 0.4, period: 1.4, merlon: 0.8 });
    flagPole(ctx, rect.x1 - 0.6, y + 0.5, (rect.z0 + rect.z1) / 2, 3.0, ctx.owner);
  }
  chimney(ctx, { x: rect.x0 + 1.2, z: (rect.z0 + rect.z1) / 2, baseY: res.eaveY - 1, topY: res.roof.topY + 0.8, w: 0.8, d: 0.8, color: col, pots: 1 });
  weaponRack(ctx, rect.x1 - 1.4, rect.z1 + 0.35);
  void b;
}

function weaponRack(ctx: Ctx, x: number, z: number): void {
  const { b, lod } = ctx;
  if (lod > 0) return;
  b.state({ layer: Layer.Decor, flags: F.Snow | F.Burn }, () => {
    for (const dx of [-0.6, 0.6]) b.box(x + dx - 0.05, 0, z - 0.05, x + dx + 0.05, 1.5, z + 0.05, COL.timber);
    b.box(x - 0.7, 1.35, z - 0.06, x + 0.7, 1.45, z + 0.06, COL.timber);
    b.box(x - 0.7, 0.25, z - 0.12, x + 0.7, 0.32, z + 0.12, COL.timber);
    for (let i = 0; i < 5; i++) {
      const px = x - 0.5 + i * 0.25;
      b.beam([px, 0.3, z], [px + 0.05, 2.3, z - 0.1], 0.03, 0.03, COL.timberRaw);
      b.cyl(px + 0.05, z - 0.1, 2.3, 2.55, 0.05, 0, 4, 0x8a8a90, { top: false, bottom: false });
    }
  });
}

export function archeryButts(ctx: Ctx, def: BuildingDef): void {
  const { b, lod } = ctx;
  const hw = def.w / 2 - 0.4, hd = def.d / 2 - 0.4;
  for (const x of [-hw / 2, hw / 2]) {
    b.state({ layer: Layer.Wall, flags: F.Snow | F.Grass }, () => b.taperBox(x - 1.9, -0.4, -hd, x + 1.9, 1.9, -hd + 2.2, 0.45, 0.65, { side: 0x6a8a3a, top: 0x7a9a46, pz: 0x7a6a48 }));
  }
  // Shooting line: pegs and a bench; a few spent arrows in the turf.
  b.state({ layer: Layer.Decor, flags: F.Snow }, () => {
    for (let i = 0; i < 6; i++) b.box(-hw + 1 + i * ((2 * hw - 2) / 5) - 0.04, -0.2, hd - 1.2, -hw + 1 + i * ((2 * hw - 2) / 5) + 0.04, 0.45, hd - 1.12, COL.timberRaw);
    if (lod === 0) for (let i = 0; i < 6; i++) b.beam([-hw / 2 + (i - 3) * 0.3, 0, -hd + 2.0 - (i % 2) * 0.3], [-hw / 2 + (i - 3) * 0.3 + 0.1, 0.55, -hd + 2.4 - (i % 2) * 0.3], 0.02, 0.02, 0x9a7a52);
  });
  decor(ctx, 'bench', 0, hd - 0.45);
  ctx.out.doors.push({ x: 0, z: hd + 0.5 });
}

export function trainingYard(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b, lod } = ctx;
  const hw = def.w / 2 - 0.35, hd = def.d / 2 - 0.35;
  b.state({ layer: Layer.Ground, flags: F.NoAO }, () => b.box(-hw + 0.2, -0.05, -hd + 0.2, hw - 0.2, 0.03, hd - 0.2, { top: 0xb8a272, side: 0xa89262 }, 'b'));
  fenceRun(ctx, -hw, hd, hw, hd, 'rail', 3.0);
  fenceRun(ctx, hw, hd, hw, -hd, 'rail');
  fenceRun(ctx, hw, -hd, -hw, -hd, 'rail');
  fenceRun(ctx, -hw, -hd, -hw, hd, 'rail');
  // (its pells, its straw man and its target are things of the world: sim/workyards.ts)
  weaponRack(ctx, -hw + 1.5, hd - 1.0);
  // Quintain: a post with a pivoting arm carrying a shield and a sandbag.
  const qx = 1.0, qz = -0.5;
  b.state({ layer: Layer.Wall, flags: F.Snow | F.Burn }, () => b.box(qx - 0.1, -0.3, qz - 0.1, qx + 0.1, 2.0, qz + 0.1, s.timber));
  const arm = new MeshBuilder(17);
  arm.layer = Layer.Detail; arm.flags = F.Burn;
  arm.box(-1.4, -0.06, -0.06, 1.4, 0.06, 0.06, COL.timberRaw);
  arm.box(-1.4, -0.75, -0.05, -1.0, 0.0, 0.05, { side: ctx.owner, px: ctx.owner, nx: ctx.owner });
  arm.beam([1.3, 0, 0], [1.3, -0.6, 0], 0.02, 0.02, COL.rope);
  arm.blob(1.3, -0.75, 0, 0.18, 0.22, 0.18, 0xc2a676, 0.15);
  ctx.out.anims.push({ pivot: [qx, 2.05, qz], builder: arm, kind: 'swing', speed: 0.06, mat: 'opaque' });
  if (q >= 2) {
    // Covered viewing stand at the back.
    const st: Rect = { x0: 1.5, x1: hw - 0.6, z0: -hd + 0.4, z1: -hd + 2.6 };
    b.state({ layer: Layer.Wall, flags: F.Snow | F.Burn }, () => {
      b.box(st.x0, -0.3, st.z0, st.x1, 0.9, st.z1, { top: 0x9a7a52, side: 0x7a5a3a });
      for (const [x, z] of [[st.x0 + 0.1, st.z0 + 0.1], [st.x1 - 0.1, st.z0 + 0.1], [st.x0 + 0.1, st.z1 - 0.1], [st.x1 - 0.1, st.z1 - 0.1]] as [number, number][]) b.box(x - 0.08, 0.9, z - 0.08, x + 0.08, 3.0, z + 0.08, s.timber);
      b.box(st.x0, 1.6, st.z0 + 0.6, st.x1, 1.7, st.z0 + 1.1, 0x8a6a46);
      for (let i = 0; i <= 3; i++) { const x = st.x0 + 0.1 + ((st.x1 - st.x0 - 0.2) * i) / 3; b.box(x - 0.05, 0.9, st.z0 + 0.65, x + 0.05, 1.6, st.z0 + 1.05, 0x7a5a3a); }
    });
    const mat: RoofMat = s.id === 'norse' ? 'turf' : 'shingle';
    buildRoof(b, { x0: st.x0, x1: st.x1, z0: st.z0, z1: st.z1, eaveY: 3.0, type: 'shed', low: 'pz', pitch: 18, ov: 0.2, gov: 0.15, frame: false }, { ...roofLook(mat, roofTint(mat, s)), thickness: 0.14 }, lod);
    b.state({ layer: Layer.Detail, mat: Mat.Cloth, flags: F.NoAO }, () => {
      const old = b.swayFn; b.swayFn = (_x, y) => Math.max(0, 3.0 - y) * 0.4;
      for (let i = 0; i < 6; i++) { const x0 = st.x0 + 0.1 + i * ((st.x1 - st.x0 - 0.2) / 6), x1 = x0 + (st.x1 - st.x0 - 0.2) / 6; b.quad([x0, 2.4, st.z1 + 0.02], [x1, 2.4, st.z1 + 0.02], [x1, 2.98, st.z1 + 0.02], [x0, 2.98, st.z1 + 0.02], i % 2 ? ctx.owner : COL.gold); }
      b.swayFn = old;
    });
  }
  ctx.out.doors.push({ x: 0, z: hd + 0.5 });
}

/** A tent's canvas: how far its wall stands from the pole, and how high it is (level 1 a traveller's, 2 a pavilion). sim/wilds/tents.ts keeps the same. */
export function tent(ctx: Ctx, def: BuildingDef): void {
  const { b, lod } = ctx;
  void def;
  // level 1: plain weathered canvas, a traveller's or an outlaw's; level 2: a lord's pavilion in his colours
  const fine = ctx.level >= 2;
  const owner = fine ? ctx.owner : 0xb9a67e;
  const R = fine ? 2.65 : 2.3, wallH = fine ? 2.1 : 1.9, coneH = fine ? 2.35 : 1.9;
  const n = lod === 0 ? 16 : 8;
  const white = fine ? 0xeee6d2 : 0xc9b78f;
  /** The way in, at +z: this much to each side of it is open. */
  const open = lod === 0 ? Math.PI / 8 : Math.PI / 8;
  const at = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
  b.state({ layer: Layer.Wall, mat: Mat.Cloth, flags: F.Snow }, () => {
    const old = b.swayFn;
    b.swayFn = (_x, y) => Math.min(1, Math.max(0, (wallH - y) / wallH)) * 0.16;
    for (let i = 0; i < n; i++) {
      // (the first gore starts at the door's edge, so the gap is as wide at every detail)
      const from = Math.PI / 2 + open, span = Math.PI * 2 - open * 2;
      const a0 = from + (i / n) * span, a1 = from + ((i + 1) / n) * span;
      const c = i % 2 ? owner : white;
      b.quad(at(a1, R, -0.05), at(a0, R, -0.05), at(a0, R, wallH), at(a1, R, wallH), c);
      // the same cloth seen from within, a hand's breadth inside it
      if (lod === 0) b.quad(at(a0, R - 0.02, -0.05), at(a1, R - 0.02, -0.05), at(a1, R - 0.02, wallH), at(a0, R - 0.02, wallH), shade(c, 0.72));
    }
    // the door's two flaps, tied back
    for (const sd of [1, -1]) {
      const e = Math.PI / 2 + sd * open, p = at(e, R, 0), q: V3 = [p[0] + sd * 0.42, 0, p[2] + 0.34];
      b.quad([q[0], 0.02, q[2]], [p[0], 0.02, p[2]], [p[0], wallH, p[2]], [p[0] + sd * 0.05, wallH, p[2] + 0.05], sd > 0 ? owner : white);
    }
    b.swayFn = (_x, y) => Math.max(0, (wallH + coneH - y) / coneH) * 0.1;
    const apex: V3 = [0, wallH + coneH, 0], Ro = R + 0.2, m = lod === 0 ? 16 : 8;
    for (let i = 0; i < m; i++) {
      const a0 = (i / m) * Math.PI * 2, a1 = ((i + 1) / m) * Math.PI * 2, am = (a0 + a1) / 2, c = i % 2 ? white : owner;
      b.tri(at(a1, Ro, wallH - 0.05), at(a0, Ro, wallH - 0.05), apex, c);
      if (lod === 0) b.tri(at(a0, Ro - 0.04, wallH - 0.07), at(a1, Ro - 0.04, wallH - 0.07), [0, wallH + coneH - 0.05, 0], shade(c, 0.68));
      b.tri(at(a1, Ro, wallH - 0.05), at(am, Ro, wallH - 0.4), at(a0, Ro, wallH - 0.05), i % 2 ? owner : white);
    }
    b.swayFn = old;
  });
  b.state({ layer: Layer.Wall, flags: F.Burn }, () => {
    b.cyl(0, 0, 0, wallH + coneH + (fine ? 0.9 : 0.25), 0.06, 0.045, 6, COL.timberDark);
    if (fine) b.blob(0, wallH + coneH + 0.92, 0, 0.08, 0.08, 0.08, COL.gold, 0.1);
  });
  if (lod === 0) b.state({ layer: Layer.Detail, mat: Mat.Opaque }, () => {
    // guy ropes and their pegs, except before the door
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.6) continue;
      b.beam(at(a, R + 0.18, wallH - 0.05), at(a, R + 1.15, 0.02), 0.022, 0.022, 0xa8946a);
      b.beam(at(a, R + 1.1, 0), at(a, R + 1.2, 0.16), 0.045, 0.045, COL.timberDark);
    }
    // within: trodden straw, a bed of a pallet and blankets along the back, a chest, a stool, a lantern on the pole
    b.cyl(0, 0, 0.0, 0.07, R - 0.08, R - 0.08, 12, fine ? 0x7a3a30 : 0x8a7a4c);
    const z = -R * 0.52;
    b.box(-1.0, 0.03, z - 0.42, 1.0, 0.2, z + 0.42, { top: 0xbfae84, side: 0x8f7d55 });
    b.box(-0.62, 0.2, z - 0.44, 1.02, 0.29, z + 0.44, fine ? shade(owner, 0.85) : 0x5d6a4c);
    b.box(-0.96, 0.2, z - 0.3, -0.66, 0.33, z + 0.3, 0xe4dac0);
    b.box(R * 0.42, 0.02, -0.2, R * 0.42 + 0.42, 0.42, 0.55, { top: 0x7a5a36, side: 0x5e4226 });
    b.box(-R * 0.62, 0.02, 0.1, -R * 0.62 + 0.36, 0.4, 0.46, 0x7a5c3a);
    b.box(0.06, 1.55, -0.07, 0.2, 1.78, 0.07, 0x3a3026);
    b.box(0.09, 1.58, -0.075, 0.17, 1.74, 0.075, 0xf2c86a);
    if (fine) { b.box(-R * 0.72, 0.72, -0.75, -R * 0.72 + 0.6, 0.78, 0.0, 0x7a5a36); for (const [x, zz] of [[0.05, -0.7], [0.55, -0.7], [0.05, -0.05], [0.55, -0.05]]) b.beam([-R * 0.72 + x, 0, zz], [-R * 0.72 + x, 0.74, zz], 0.05, 0.05, COL.timberDark); }
  });
  if (fine) ctx.out.flags.push({ pos: [0, wallH + coneH + 0.8, 0], w: 1.3, h: 0.4, color: owner, kind: 'pennant' });
  ctx.out.doors.push({ x: 0, z: R + 0.4 });
}
