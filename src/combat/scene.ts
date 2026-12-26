// The storm (civilization pass, wave B; docs/CIV.md §9, docs/WAR.md): a walled place attacked in the detail zone. The macro siege
// hands the arena what the besiegers brought (a ram or two, ladders, engines); this is what happens at the walls.
//
//   Defenders  archers and crossbowmen stand on the wall stations (the zone's `wallStations`, else stations along the wall
//              buildings at wall 6 m, palisade 3 m, tower 9 m, gate 7 m) and shoot from the height; the rest hold the gate and
//              the breaches from behind them; when a ladder goes up, men from the reserve climb to the wall-walk beside it.
//   Attackers  a crew pushes a roofed *ram* to the gate and batters it (real-time damage to the gatehouse's `damage`, so the
//              macro record, the forts view and the renderer all see the gate fail: broken at 0.6); squads carry *ladders* to the
//              wall, plant them and climb one at a time (the `climb` clip) to fight on the wall-walk; engines (trebuchets)
//              break wall segments from afar; a wall with damage ≥ 0.5 is a *breach* of rubble they climb through. A shut gate
//              is solid; a broken or opened one is not. Men who hold the wall-walk for a while drop inside and open the gate.
//
// Everything here is the arena's: positions are authoritative while the storm lasts, the outcome is the fight's, and the damage
// the walls take goes to `BuildingState.damage` so a storm that fails still leaves its mark on the siege.
import { LADDER_MIN_RISE } from '../agents/stations';
import type { WallStation } from '../agents/types';
import { BUILDINGS } from '../content/types';
import { clamp, dist, hash3, type P2 } from '../core/math';
import { Muster } from './muster';
import { innerWardGate } from '../core/wards';
import { gateFace, RAM_STRIKE, RAM_TOUCH } from '../core/ram';
import type { SiegeWorkDrawItem } from '../core/view';
import { breachOf, GATE_BROKEN_AT } from '../sim/military/alert';
import { guardStep, holdStatus } from './hold';
import { waitingOf } from './reserves';
import { ENGINE_REACH, Engines } from './engines';
import type { Shot } from './projectiles';
import { SiegeEvents } from './siegeEvents';
import type { SiegeSetup, SiegeStatus, WallSide } from '../sim/military/war';
import { compassWord } from '../sim/placenames';
import type { BuildingState } from '../sim/state';
import { gap, type Arena, type Fight } from './arena';
import { D, R, S, T, type Fighter } from './fighter';
import { RANGED } from './weapons';


/** Heights of the walk above the ground (m) when the zone gives no stations: the fallback of the brief. */
const WALK_H = { wall: 6, palisade: 3, tower: 9, gate: 7 } as const;
/** Heights of the tops (m) by level 1 / 2: arrows below them are stopped by the wall. */
const TOP_H: Record<string, readonly [number, number]> = { wall: [7, 9], palisade: [2.7, 3.6], tower: [11, 14], watchtower: [8.6, 10.6], gatehouse: [8, 9] };

const GATE_HW = 2.1;
const RAM_SPEED = 1.35;
const RAM_PERIOD = 3.2;
const RAM_BLOW = 0.043;
/** The same against a wall of stone, and of stakes. */
const RAM_WALL = 0.026, RAM_STAKES = 0.05;
/** One stone in so many is thrown high, over the wall and into the houses. */
const OVER = 5;
const LADDER_SPEED = 1.2;
const CLIMB_SPEED = 0.8;
const ENGINE_BLOW = 0.055;
const ROLE_PERIOD = 2;
const DROP_AFTER = 12;
const OPEN_GATE_AFTER = 6;

export interface Station {
  id: number;
  building: number;
  kind: WallStation['kind'];
  x: number; y: number; z: number;
  /** Facing outwards (rad). */
  yaw: number;
  /** The foot of the stairs: the ground inside the wall behind the station. */
  inx: number; inz: number;
  holder: Fighter | null;
}

export interface Work {
  id: number;
  kind: 'ram' | 'ladder' | 'trebuchet' | 'mangonel';
  x: number; y: number; z: number; yaw: number;
  /** Ladder: length; ram: swing phase 0..1; engine: arm phase. */
  length: number;
  swing: number;
  state: 'ok' | 'burning' | 'broken';
  /** carry: being brought; march: a ram on its way; batter: at the gate; back: hauled out of the gateway it has broken; up/down: a ladder planted / thrown off. */
  phase: 'carry' | 'march' | 'batter' | 'back' | 'up' | 'down' | 'idle';
  crew: Fighter[];
  goalX: number; goalZ: number;
  station: Station | null;
  queue: Fighter[];
  climber: Fighter | null;
  climbT: number;
  /** Seconds to the next blow / throw / re-planting. */
  cool: number;
  landed: number;
  /** The player is on the ladder (his climb is the action's, not the scene's). */
  playerBusy?: boolean;
  /** Where the foot of the work stands on the ground. */
  footX: number; footZ: number;
  /** A ladder sent to another side: the way it is carried round the walls. */
  way?: P2[];
  /** A ram set not to the gate but to a length of wall (docs/WAR.md §What gives way). */
  wall?: SceneWall;
  /** An engine: the side it belongs to (absent: the besiegers'). */
  own?: number;
  /** A ram that waits behind the first, and takes its place if that one is broken. */
  second?: boolean;
}

interface SceneWall {
  b: BuildingState;
  kind: 'wall' | 'palisade' | 'tower' | 'gatehouse';
  x: number; z: number; rot: number; hw: number; hd: number;
  /** Height of the top above the sea (m). */
  top: number;
  /** Outward unit vector. */
  ox: number; oz: number;
}

/** What a stone brings down: the houses and workshops of the place, not its church or its keep. */
const HOUSES: ReadonlySet<string> = new Set(['hovel', 'cottage', 'longhouse', 'townhouse', 'smithy', 'bakehouse', 'brewhouse', 'alehouse', 'tavern', 'barn', 'granary', 'stable', 'tannery', 'weaver', 'carpenter', 'warehouse']);
/** Houses a storming host puts fire to, at most. */
const MOST_FIRES = 4;

/** Doors the men of a garrison come out of. */
const DOORS: ReadonlySet<string> = new Set(['keep_stone', 'great_hall', 'palace', 'manor_house', 'motte', 'barracks', 'stable', 'guildhall', 'market_hall', 'church_stone', 'church_timber']);
/** The share of a garrison that stands on the walls with a bow. */
const UP_SHARE = 0.4;

export class SiegeScene {
  readonly sid: number;
  readonly attackerSide: number;
  readonly defenderSide: number;
  readonly stations: Station[] = [];
  readonly works: Work[] = [];
  private readonly walls: SceneWall[] = [];
  private gate: SceneWall | null = null;
  /** A walled town without a gatehouse has gaps in its walls where its roads go in: the one the besiegers meet stands open. */
  private gap: { x: number; z: number; ox: number; oz: number; hd: number } | null = null;
  private gateOpened = false;
  private readonly cx: number;
  private readonly cz: number;
  private campX: number;
  private campZ: number;
  private t = 0;
  private roleT = 0;
  private openT = 0;
  private workId = 1;
  private readonly draw: SiegeWorkDrawItem[] = [];
  private drawPool = new Map<number, SiegeWorkDrawItem>();
  private ladderSites: Station[] = [];
  /** The player (or anyone else lending a hand) pushing the ram: counted in its crew while near. */
  readonly pushers = new Set<Fighter>();
  /** What nobody planned: volleys, a sortie, stones from the gate (siegeEvents.ts). */
  readonly events: SiegeEvents;
  /** The engines of both sides (engines.ts). */
  readonly engines: Engines;

  constructor(private readonly arena: Arena, readonly fight: Fight, readonly setup: SiegeSetup) {
    const camp = setup.camp;
    this.sid = setup.settlement;
    this.attackerSide = setup.attackers;
    this.defenderSide = setup.defenders;
    const s = arena.env.ctx.world.settlements.find((x) => x.id === setup.settlement);
    this.cx = s?.x ?? fight.at.x;
    this.cz = s?.z ?? fight.at.z;
    this.campX = camp?.x ?? fight.at.x;
    this.campZ = camp?.z ?? fight.at.z;
    this.events = new SiegeEvents(arena, fight, this);
    this.engines = new Engines(arena, fight, this);
    this.scan();
  }

  // ---------------------------------------------------------------------------------------------
  // The walls
  // ---------------------------------------------------------------------------------------------

  private scan(): void {
    const a = this.arena;
    const list = a.env.ctx.state.buildingsAt.get(this.sid) ?? [];
    for (const b of list) {
      if (b.construction < 1) continue;
      if (b.kind !== 'wall' && b.kind !== 'palisade' && b.kind !== 'tower' && b.kind !== 'watchtower' && b.kind !== 'gatehouse') continue;
      const def = BUILDINGS[b.kind];
      const vx = b.x - this.cx, vz = b.z - this.cz, vl = Math.hypot(vx, vz) || 1;
      let ox = Math.sin(b.rot), oz = Math.cos(b.rot);
      if (ox * vx + oz * vz < 0) { ox = -ox; oz = -oz; }
      if (b.kind === 'tower' || b.kind === 'watchtower') { ox = vx / vl; oz = vz / vl; }
      const h = TOP_H[b.kind][b.level >= 2 ? 1 : 0];
      this.walls.push({ b, kind: b.kind === 'watchtower' ? 'tower' : b.kind, x: b.x, z: b.z, rot: b.rot, hw: def.w / 2, hd: def.d / 2, top: a.groundY(b.x, b.z) + h, ox, oz });
    }
    // the gate the besiegers meet: the gatehouse nearest their camp
    // (in a castle of two rings, the outer one's)
    let best = Infinity;
    const home = a.env.ctx.world.settlements.find((x) => x.id === this.sid);
    const ward = home ? innerWardGate(home.kind, home.x, home.z, this.walls.filter((w) => w.kind === 'gatehouse').map((w) => w.b)) : -1;
    for (const w of this.walls) {
      if (w.kind !== 'gatehouse' || w.b.id === ward) continue;
      const d = dist(w.x, w.z, this.campX, this.campZ);
      if (d < best) { best = d; this.gate = w; }
    }
    if (!this.gate && this.walls.length) {
      for (const q of a.env.ctx.world.settlements.find((x) => x.id === this.sid)?.gates ?? []) {
        const d = dist(q.x, q.z, this.campX, this.campZ);
        if (d >= best) continue;
        best = d;
        const vx = q.x - this.cx, vz = q.z - this.cz, l = Math.hypot(vx, vz) || 1;
        this.gap = { x: q.x, z: q.z, ox: vx / l, oz: vz / l, hd: 1 };
      }
    }
    // stations: the zone's, else along the wall buildings
    const zs = a.env.zone?.wallStations?.(this.sid) ?? [];
    if (zs.length > 0) {
      let id = 1;
      for (const z of zs) {
        const out = { x: Math.sin(z.yaw), z: Math.cos(z.yaw) };
        this.stations.push({ id: id++, building: z.building, kind: z.kind, x: z.x, y: z.y, z: z.z, yaw: z.yaw, inx: z.x - out.x * 3, inz: z.z - out.z * 3, holder: null });
      }
    } else this.fallbackStations();
    this.stations.sort((p, q) => p.id - q.id);
  }

  private fallbackStations(): void {
    const a = this.arena;
    let id = 1;
    const add = (w: SceneWall, kind: Station['kind'], along: number, across: number, h: number): void => {
      // `along` is on the wall's long axis (local x), `across` towards the outside
      const c = Math.cos(w.rot), s = Math.sin(w.rot);
      let x = w.x + along * c, z = w.z - along * s;
      x += w.ox * across; z += w.oz * across;
      this.stations.push({
        id: id++, building: w.b.id, kind, x, y: a.groundY(x, z) + h, z, yaw: Math.atan2(w.ox, w.oz),
        inx: x - w.ox * (w.hd + 2.2), inz: z - w.oz * (w.hd + 2.2), holder: null,
      });
    };
    for (const w of this.walls) {
      switch (w.kind) {
        case 'wall': add(w, 'wall', -w.hw * 0.5, 0, WALK_H.wall); add(w, 'wall', w.hw * 0.5, 0, WALK_H.wall); break;
        case 'palisade': add(w, 'palisade', 0, 0, WALK_H.palisade); break;
        case 'tower': add(w, 'tower', -1.2, 0, WALK_H.tower); add(w, 'tower', 1.2, 0, WALK_H.tower); break;
        default: add(w, 'gate', -w.hw * 0.45, 0, WALK_H.gate); add(w, 'gate', w.hw * 0.45, 0, WALK_H.gate);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Gate and breaches
  // ---------------------------------------------------------------------------------------------

  /** 0..1: how much of the gate leaves is left. */
  gateIntegrity(): number {
    const g = this.gate;
    if (!g) return 0;
    return clamp(1 - g.b.damage / GATE_BROKEN_AT, 0, 1);
  }

  /** Blows the ram at `w` still needs to break the gate with the men at its beam now (J3: the push job counts them). */
  ramBlowsLeft(w: Work): number {
    if (w.wall) return breachOf(w.wall.b.damage) >= 0.5 ? 0 : Math.max(1, Math.ceil((0.5 - w.wall.b.damage) / ((w.wall.kind === 'palisade' ? RAM_STAKES : RAM_WALL) * clamp(Math.max(1, this.crewNear(w)) / 5, 0.3, 1.3) * (w.wall.b.level >= 2 ? 0.65 : 1)) - 1e-9));
    const g = this.gate;
    if (!g || this.gateOpen()) return 0;
    const force = clamp(Math.max(1, this.crewNear(w)) / 5, 0.3, 1.3);
    return Math.max(1, Math.ceil((GATE_BROKEN_AT - g.b.damage) / (RAM_BLOW * force * (g.b.level >= 2 ? 0.65 : 1)) - 1e-9));
  }

  gateBroken(): boolean { return !!this.gate && this.gate.b.damage >= GATE_BROKEN_AT; }
  gateOpen(): boolean { return this.gateBroken() || this.gateOpened || this.events.gateHeld || !this.gate; }

  /** The gate is held open for a sortie, or shut again: what stands in the way of feet and what is drawn follow it. */
  holdGate(open: boolean): void { if (this.gate) this.arena.env.ctx.services?.military?.holdGate?.(this.gate.b.id, open); }
  /** It stands open for good (they are in the gateway). */
  throwOpen(): void {
    this.holdGate(false);
    this.gateOpened = true;
    const g = this.gate;
    if (g && g.b.damage < GATE_BROKEN_AT) this.damage(g.b, GATE_BROKEN_AT - g.b.damage);
  }
  /** Is he on the inner side of the gate? */
  within(f: Fighter): boolean {
    const g = this.gate;
    return !!g && (f.x - g.x) * g.ox + (f.z - g.z) * g.oz < 0;
  }

  /** A wall segment is down far enough to climb through. */
  breached(): boolean {
    for (const w of this.walls) if ((w.kind === 'wall' || w.kind === 'palisade') && breachOf(w.b.damage) >= 0.5) return true;
    return false;
  }

  /** A point out in front of the gate, `d` m beyond its front step (the attackers' staging ground). */
  stage(d: number): P2 {
    const g = this.gate ?? this.gap;
    if (!g) {
      const dx = this.campX - this.cx, dz = this.campZ - this.cz, l = Math.hypot(dx, dz) || 1;
      const r = Math.min(l, 90);
      return { x: this.cx + (dx / l) * r, z: this.cz + (dz / l) * r };
    }
    const k = g.hd + 3.5 + d;
    return { x: g.x + g.ox * k, z: g.z + g.oz * k };
  }

  /** A point inside the gate, `d` m behind it (where its defenders stand). */
  gateBack(d: number): P2 {
    const g = this.gate ?? this.gap;
    if (!g) return { x: this.cx, z: this.cz };
    const k = g.hd + d;
    return { x: g.x - g.ox * k, z: g.z - g.oz * k };
  }

  private damage(b: BuildingState, by: number): void {
    const was = b.damage;
    b.damage = Math.min(1, Math.round((b.damage + by) * 1000) / 1000);
    this.arena.env.ctx.state.touchBuilding(b);
    const w = this.walls.find((q) => q.b === b);
    if (!w) return;
    if (w.kind === 'wall' || w.kind === 'palisade') { if (breachOf(was) < 0.5 && breachOf(b.damage) >= 0.5) this.comesDown(w); }
    else if (b.kind === 'watchtower' && was < 0.9 && b.damage >= 0.9) this.comesDown(w);
  }

  /** A length of wall (or a watchtower) gives way (docs/WAR.md §What gives way): the men on it come down with it, and whoever stands under it is struck. */
  private comesDown(w: SceneWall): void {
    const a = this.arena, c = Math.cos(w.rot), s = Math.sin(w.rot), high = Math.max(2.5, w.top - a.groundY(w.x, w.z));
    const half = w.kind === 'tower' ? w.hw : w.hw * 0.62;
    for (const side of this.fight.sides) for (const f of side.members) {
      if (!f.active || !f.onWall || f.isPlayer) continue; // (the player's own fall is his body's: player/controller.ts)
      const dx = f.x - w.x, dz = f.z - w.z;
      if (Math.abs(dx * c - dz * s) > half + 0.4 || Math.abs(dx * s + dz * c) > w.hd + 1) continue;
      const out = hash3(f.key, this.sid) % 3 === 0 ? -1 : 1, r = w.hd + 0.8 + (hash3(f.key, 5) % 10) / 6;
      if (f.station) { if (f.station.holder === f) f.station.holder = null; f.station = null; }
      f.role = R.None; f.work = null; f.onWall = false; f.yFixed = false; f.jobT = 0;
      f.x = f.px = f.x + w.ox * r * out; f.z = f.pz = f.z + w.oz * r * out; f.y = a.groundY(f.x, f.z);
      if (f.person) a.env.book.inflict(f.person, shapeFall(a, f, high / 4), w.kind === 'tower' ? 'a fall from a tower' : 'a fall with the wall', 'battle');
      if (f.active) a.fall(f);
    }
    for (const st of this.stations) if (st.building === w.b.id && st.holder && !st.holder.onWall) st.holder = null;
    a.env.ctx.services?.mishaps?.building(w.b.id, 'siege', { dir: Math.atan2(w.ox, w.oz), span: 0.62 });
    for (let i = -2; i <= 2; i++) a.env.fx.add('dust', w.x + c * i * w.hw * 0.25, a.groundY(w.x, w.z) + 1, w.z - s * i * w.hw * 0.25, 2.4);
    this.arena.dismay(this.sid, w.kind === 'tower' ? 4 : 7);
    this.fight.quiet = 0;
  }

  // ---------------------------------------------------------------------------------------------
  // Setting out
  // ---------------------------------------------------------------------------------------------

  /** Puts the two sides where a storm begins and gives the first jobs. Called once, after the fighters exist. */
  deploy(): void {
    const a = this.arena;
    const fight = this.fight;
    const att = fight.sides[this.attackerSide].members;
    const def = fight.sides[this.defenderSide].members;
    const player = [...att, ...def].find((f) => f.isPlayer) ?? null;
    // where the attackers form up: round the player if he is one of them and near, else on the staging ground
    const stage = this.stage(62);
    let ax = stage.x, az = stage.z;
    if (player && player.side === this.attackerSide && dist(player.x, player.z, stage.x, stage.z) < 260) { ax = player.x; az = player.z; }
    const muster = player && player.side === this.attackerSide ? this.setup.muster : undefined;
    if (muster) { ax = muster.line.x; az = muster.line.z; }
    this.campX = ax; this.campZ = az;
    const mouth = this.gate ?? this.gap;
    const face = Math.atan2((mouth?.x ?? this.cx) - ax, (mouth?.z ?? this.cz) - az);
    const right = { x: Math.cos(face), z: -Math.sin(face) }, fwd = { x: Math.sin(face), z: Math.cos(face) };
    const set = (f: Fighter, x: number, z: number, yaw: number): void => this.setDown(f, x, z, yaw);
    // the attackers, in ranks of ten, the heavy men in front
    const order = att.filter((f) => !f.isPlayer).sort((p, q) => rank(q) - rank(p) || p.key - q.key);
    order.forEach((f, i) => {
      const per = 10, r = Math.floor(i / per), k = i % per;
      const sp = f.mounted ? 2.6 : 1.7;
      set(f, ax + right.x * (k - (per - 1) / 2) * sp - fwd.x * r * sp * 1.2, az + right.z * (k - (per - 1) / 2) * sp - fwd.z * r * sp * 1.2, face);
    });
    // the defenders: archers on the stations nearest the besiegers, the rest behind the gate
    const gyaw = mouth ? Math.atan2(mouth.ox, mouth.oz) : face + Math.PI;
    const archers = def.filter((f) => !f.isPlayer && f.personId !== this.setup.lord && f.gear.ranged !== null && f.preferRanged).sort((p, q) => p.key - q.key);
    this.lordOfThePlace(def, set);
    const others = def.filter((f) => !f.isPlayer && f.role !== R.Guard && !archers.includes(f)).sort((p, q) => rank(q) - rank(p) || p.key - q.key);
    const free = this.stations.slice().sort((p, q) => this.stationScore(p) - this.stationScore(q));
    this.armoury(archers, others, free.length);
    // (however many bows the garrison owns, no more than this share of it goes up at once: the rest stand behind the gate)
    let si = 0;
    const posts = Math.max(12, Math.ceil(def.length * UP_SHARE));
    for (const f of archers) {
      const st = si < posts ? free[si++] : undefined;
      if (!st) break;
      this.man(f, st);
    }
    const bw = mouth ? { x: Math.cos(gyaw), z: -Math.sin(gyaw) } : right;
    const rest = [...others, ...archers.filter((f) => !f.station)];
    rest.forEach((f, i) => {
      const per = 8, r = Math.floor(i / per), k = i % per;
      const sp = f.mounted ? 2.4 : 1.5;
      const b = this.gateBack(4 + r * 1.6);
      set(f, b.x + bw.x * (k - (per - 1) / 2) * sp, b.z + bw.z * (k - (per - 1) / 2) * sp, gyaw);
    });
    this.applyTasks(setupTasks(this.setup), this.setup.companies);
    this.makeWorks(order);
    if (muster) this.muster = new Muster(a, this, fight, this.attackerSide, muster, face);
  }

  /** The host is still forming up (muster.ts); null once the trumpets have sounded. */
  muster: Muster | null = null;
  get settlement(): number { return this.sid; }

  /** Sets a man down here, with the body the zone keeps for him. */
  setDown(f: Fighter, x: number, z: number, yaw: number): void {
    if (f.isPlayer) return;
    const a = this.arena;
    const p = a.nav && !a.nav.walkable(x, z) && a.nav.nearestWalkable(x, z, 10, TMP) ? TMP : { x, z };
    f.x = f.px = p.x; f.z = f.pz = p.z; f.y = a.groundY(p.x, p.z); f.yaw = yaw;
    f.dMode = 0; f.speed = 0; f.wantSpeed = 0;
    const ag = f.person ? a.env.zone?.agent(f.personId) : null;
    if (ag) { ag.x = f.x; ag.z = f.z; ag.y = f.y; ag.yaw = yaw; }
  }

  /** The way each man on the ground is going when a wall stands between him and where he wants to be: by the gate or the breach. */
  private readonly ways = new Map<number, { t: number; gx: number; gz: number; way: P2[]; i: number; sx: number; sz: number }>();
  private wayT = -1;
  private wayN = 0;
  /**
   * Nobody walks through a wall by pushing at it. Once there is a way in, a man whose enemy (or place in the line) is on the other side goes
   * round by it. True when `out` holds the direction to take; false when he can go straight there, or there is no way yet.
   */
  wayRound(f: Fighter, out: P2): boolean {
    const nav = this.arena.nav;
    if (!nav || f.isPlayer || f.onWall || (f.role !== R.None && f.role !== R.Stairs) || !(this.gateOpen() || this.breached())) return false;
    const t = f.role === R.Stairs ? null : f.target;
    const gx = f.role === R.Stairs && f.station ? f.station.inx : t ? t.x : f.dMode === D.Slot ? f.dx : NaN;
    const gz = f.role === R.Stairs && f.station ? f.station.inz : t ? t.z : f.dMode === D.Slot ? f.dz : NaN;
    const dx = gx - f.x, dz = gz - f.z, d = Math.hypot(dx, dz);
    if (!(d > 1.2) || (f.wantX * dx + f.wantZ * dz) / d < 0.5) return false;
    let w = this.ways.get(f.key);
    if (!w) this.ways.set(f.key, (w = { t: -1, gx: 0, gz: 0, way: [], i: 0, sx: 0, sz: 0 }));
    const moved = dist(gx, gz, w.gx, w.gz);
    if (this.t > w.t || (w.way.length > 0 && moved > 9)) {
      w.gx = gx; w.gz = gz; w.i = 0; w.way = [];
      w.t = this.t + 0.5 + (f.key % 5) * 0.07;
      if (!this.clearLine(f.x, f.z, gx, gz)) {
        // (a few of them look for the way in one step, the rest in the next)
        if (this.wayT !== this.t) { this.wayT = this.t; this.wayN = 0; }
        if (this.wayN++ >= 3) { w.t = this.t + 0.05; return false; }
        w.way = nav.findPath({ x: f.x, z: f.z }, { x: gx, z: gz }) ?? [];
        w.t = this.t + (w.way.length > 1 ? 4 : 2) + (f.key % 7) * 0.15;
      }
    }
    while (w.i < w.way.length && Math.hypot(w.way[w.i].x - f.x, w.way[w.i].z - f.z) < 1.1) w.i++;
    if (w.i >= w.way.length) { if (w.way.length) { w.way = []; w.t = this.t; } return false; }
    const q = w.way[w.i], l = Math.hypot(q.x - f.x, q.z - f.z) || 1;
    out.x = (q.x - f.x) / l; out.z = (q.z - f.z) / l;
    if (f.speed > 0.4) f.wantYaw = Math.atan2(out.x, out.z);
    return true;
  }

  /** Where the men who still stand behind a side come from (reserves.ts): the camp, or the door within the walls farthest from the enemy. */
  comesFrom(side: number): { x: number; z: number; yaw: number } {
    const yaw = this.faceYaw();
    if (side === this.attackerSide) return { x: this.campX - Math.sin(yaw) * 24, z: this.campZ - Math.cos(yaw) * 24, yaw };
    if (!this.doors) {
      this.doors = [];
      for (const b of this.arena.env.ctx.state.buildingsAt.get(this.sid) ?? []) {
        if (b.construction < 1 || !DOORS.has(b.kind) || dist(b.x, b.z, this.cx, this.cz) > 140) continue;
        const out = BUILDINGS[b.kind].d / 2 + 1.6;
        this.doors.push({ x: b.x + Math.sin(b.rot) * out, z: b.z + Math.cos(b.rot) * out, yaw: b.rot });
      }
      if (!this.doors.length) this.doors.push({ x: this.setup.lordAt?.x ?? this.cx, z: this.setup.lordAt?.z ?? this.cz, yaw: yaw + Math.PI });
    }
    const foes = this.fight.sides[this.attackerSide].members.filter((f) => f.active && !f.onWall);
    let best = this.doors[0], bs = -Infinity;
    for (const d of this.doors) {
      let near = 40;
      for (const f of foes) near = Math.min(near, dist(f.x, f.z, d.x, d.z));
      const s = near - dist(d.x, d.z, this.gate?.x ?? this.cx, this.gate?.z ?? this.cz) * 0.15;
      if (s > bs) { bs = s; best = d; }
    }
    return best;
  }
  private doors: Array<{ x: number; z: number; yaw: number }> | null = null;

  /** A man who has come up from behind: he takes the place of one who fell on the wall, or runs to the fight. */
  receive(f: Fighter, from: { x: number; z: number; yaw: number }, i: number): void {
    const a = this.arena;
    f.sc = this;
    f.task = this.setup.tasks?.[f.personId] ?? 0;
    f.company = this.setup.companies?.[f.personId] ?? 0;
    if (f.side === this.defenderSide && !f.mounted) {
      const bows = this.fight.sides[this.defenderSide].members.filter((m) => m.active && m.station && m.gear.ranged).length;
      const st = this.fight.hold && bows < this.fight.fresh!.cap[this.defenderSide] * UP_SHARE
        ? this.stations.filter((s) => !s.holder).sort((p, q) => this.stationScore(p) - this.stationScore(q))[0] : undefined;
      if (st && !this.gateOpen() && !this.breached()) {
        if (!(f.gear.ranged && f.preferRanged) && RANGED.shortbow) this.armoury([], [f], 1);
        this.man(f, st);
        return;
      }
    }
    const right = { x: Math.cos(from.yaw), z: -Math.sin(from.yaw) }, lat = (i % 4 - 1.5) * 1.5, back = Math.floor(i / 4) * 1.6;
    const x = from.x + right.x * lat - Math.sin(from.yaw) * (f.side === this.attackerSide ? back : -back), z = from.z + right.z * lat - Math.cos(from.yaw) * (f.side === this.attackerSide ? back : -back);
    const p = a.nav && !a.nav.walkable(x, z) && a.nav.nearestWalkable(x, z, 10, TMP) ? TMP : { x, z };
    f.x = f.px = p.x; f.z = f.pz = p.z; f.y = a.groundY(p.x, p.z); f.yaw = from.yaw;
    f.dMode = 0; f.speed = 0; f.wantSpeed = 0; f.onWall = false; f.yFixed = false;
    const ag = f.person ? a.env.zone?.agent(f.personId) : null;
    if (ag) { ag.x = f.x; ag.z = f.z; ag.y = f.y; ag.yaw = f.yaw; }
  }

  /** The lord of the place (or his captain) keeps before his hall with two of his best men, and the fight has something to be taken: hold.ts. */
  private lordOfThePlace(def: readonly Fighter[], set: (f: Fighter, x: number, z: number, yaw: number) => void): Fighter | null {
    const at = this.setup.lordAt ?? { x: this.cx, z: this.cz };
    const lord = def.find((f) => f.personId === this.setup.lord) ?? null;
    this.fight.hold = { attackers: this.attackerSide, defenders: this.defenderSide, lord, lordName: lord?.person ? `${lord.person.first} ${lord.person.byname}`.trim() : '', x: at.x, z: at.z, taken: '' };
    if (!lord || lord.isPlayer) return lord;
    const mouth = this.gate ?? this.gap;
    const yaw = Math.atan2((mouth?.x ?? this.campX) - at.x, (mouth?.z ?? this.campZ) - at.z);
    const men = def.length >= 8 ? def.filter((f) => f !== lord && !f.isPlayer && !(f.gear.ranged && f.preferRanged)).sort((p, q) => rank(q) - rank(p) || p.key - q.key).slice(0, 2) : [];
    for (const [i, f] of [lord, ...men].entries()) {
      f.role = R.Guard;
      f.jobT = yaw + (i === 2 ? Math.PI : 0); // the side of him this man keeps
      const side = i === 0 ? 0 : 1.8;
      set(f, at.x + Math.cos(f.jobT) * side, at.z + Math.sin(f.jobT) * side, yaw);
    }
    return lord;
  }

  /**
   * A garrison seldom has archers enough for its walls, but every castle has bows in its armoury: the lowest of the men who carry
   * no bow take one up (a shortbow and a quiver) until about two of every five defenders shoot, as many as there are stations.
   * Men without a shield go first; a man at arms who is needed on the wall leaves his shield at the foot of the stairs. Knights and
   * mounted men hold the gate with the sword.
   */
  private armoury(archers: Fighter[], others: Fighter[], stations: number): void {
    const total = archers.length + others.length;
    const want = Math.min(stations, Math.ceil(total * UP_SHARE));
    if (archers.length >= want) return;
    const bow = RANGED.shortbow;
    if (!bow) return;
    const pool = others.filter((f) => !f.mounted && (f.person?.rankTier ?? 0) < 4).sort((p, q) => rank(p) - rank(q) || p.key - q.key);
    for (const f of pool) {
      if (archers.length >= want) break;
      if (f.gear.shield) { f.gear.worn = Math.max(0, f.gear.worn - f.gear.shield.weight); f.gear.shield = null; }
      f.gear.ranged = bow;
      f.gear.rangedQ = 1;
      f.gear.ammo = 24;
      f.gear.ammoKey = null;
      f.shotsLeft = 24;
      f.preferRanged = true;
      archers.push(f);
      others.splice(others.indexOf(f), 1);
    }
  }

  /** Stations nearest the besiegers' camp (towers and the gate a little preferred) come first. */
  private stationScore(s: Station): number {
    return dist(s.x, s.z, this.campX, this.campZ) - (s.kind === 'tower' || s.kind === 'gate' ? 14 : 0);
  }

  /** A defender takes his station: height, facing, a fixed place on the wall. */
  private man(f: Fighter, st: Station): void {
    st.holder = f;
    f.station = st;
    f.role = R.Wall;
    f.onWall = true;
    f.yFixed = true;
    f.x = f.px = st.x; f.z = f.pz = st.z; f.y = st.y; f.yaw = st.yaw;
    f.wantSpeed = 0;
    f.dMode = 0;
    const ag = f.person ? this.arena.env.zone?.agent(f.personId) : null;
    if (ag) { ag.x = f.x; ag.z = f.z; ag.y = f.y; ag.yaw = f.yaw; }
  }

  private makeWorks(att: readonly Fighter[]): void {
    const g = this.gate;
    const toward = this.faceYaw();
    const right = { x: Math.cos(toward), z: -Math.sin(toward) };
    const foot = att.filter((f) => f.person && !f.mounted && !(f.gear.ranged && f.preferRanged));
    // the assault plan: the ram's crew are the men of the ram company, the ladders' the ladder company; the reserve and the
    // bowmen's company do not carry (they hold back); without a plan any foot soldier will do
    const planned = foot.some((f) => f.task !== T.None);
    const used = new Set<Fighter>();
    const pool = (task: number, n: number): Fighter[] => {
      if (!planned) return foot.filter((f) => !used.has(f)).slice(0, n).map((f) => { used.add(f); return f; });
      const mine = foot.filter((f) => !used.has(f) && f.task === task);
      // the company's men may not be in this part of the field: the main body lends a few
      const lent = mine.length >= Math.min(n, 3) ? [] : foot.filter((f) => !used.has(f) && f.task === T.Charge).slice(0, Math.min(n, 3) - mine.length);
      const out = [...mine, ...lent].slice(0, n);
      for (const f of out) used.add(f);
      return out;
    };
    const crew = (n: number): Fighter[] => pool(this.crewTask, n);
    this.crewTask = T.Ram;
    // rams: roofed, pushed by a crew of six to the gate
    const ramMen = planned ? foot.filter((f) => f.task === T.Ram).length : 6;
    const rams = g && (!planned || this.planHas(T.Ram)) ? Math.min(this.setup.rams, 2, planned ? Math.max(1, Math.ceil(ramMen / 4)) : 2) : 0;
    const ramCrew = planned ? clamp(Math.round(Math.max(ramMen, 3) / Math.max(1, rams)), 3, 6) : 6;
    for (let i = 0; i < rams; i++) {
      const ox = this.campX + right.x * (i === 0 ? -5 : 5), oz = this.campZ + right.z * (i === 0 ? -5 : 5);
      const w = this.newWork('ram', ox, oz, toward);
      // the second is set to the weakest length of wall near the gate
      const wall = i === 1 ? this.weakWall() : null;
      if (wall) w.wall = wall; else if (i === 1) w.second = true;
      this.ramGoal(w);
      w.phase = 'march';
      w.crew = crew(ramCrew);
      for (const m of w.crew) { m.role = R.Ram; m.work = w; }
    }
    // ladders: planted on the wall segments nearest the camp, away from the gate
    this.crewTask = T.Ladders;
    const ladMen = planned ? foot.filter((f) => f.task === T.Ladders).length : 20;
    const ladders = !planned || this.planHas(T.Ladders) ? Math.min(this.setup.ladders, 4, planned ? Math.max(1, Math.ceil(ladMen / 4)) : 4) : 0;
    const sites = this.ladderSitesNearCamp(ladders);
    for (let i = 0; i < sites.length; i++) {
      const st = sites[i];
      const out = { x: Math.sin(st.yaw), z: Math.cos(st.yaw) };
      const w = this.newWork('ladder', this.campX + right.x * (i - sites.length / 2) * 3, this.campZ + right.z * (i - sites.length / 2) * 3, Math.atan2(-out.x, -out.z));
      w.station = st;
      w.footX = st.x + out.x * 2.6; w.footZ = st.z + out.z * 2.6;
      w.goalX = w.footX; w.goalZ = w.footZ;
      const gy = this.arena.groundY(w.footX, w.footZ);
      w.length = Math.max(4, st.y - gy + 1.1);
      w.phase = 'carry';
      w.crew = crew(planned ? clamp(Math.round(Math.max(ladMen, 4) / Math.max(1, sites.length)), 3, 5) : 5);
      for (const m of w.crew) { m.role = R.Ladder; m.work = w; }
    }
    // engines: out behind the camp, throwing at the walls
    const engines = Math.min(this.setup.engines, 3);
    for (let i = 0; i < engines; i++) {
      const bx = this.campX - Math.sin(toward) * 22 + right.x * (i - (engines - 1) / 2) * 10;
      const bz = this.campZ - Math.cos(toward) * 22 + right.z * (i - (engines - 1) / 2) * 10;
      const w = this.newWork(i % 2 === 0 ? 'trebuchet' : 'mangonel', bx, bz, toward);
      w.phase = 'idle';
      w.cool = 6 + i * 3;
    }
    // and those of the place, where there is room for them within the walls
    for (const at of this.yards(Math.min(this.setup.defEngines ?? 0, 3), toward)) {
      const w = this.newWork(this.works.length % 2 === 0 ? 'mangonel' : 'trebuchet', at.x, at.z, toward + Math.PI);
      w.own = this.defenderSide;
      w.phase = 'idle';
      w.cool = 8 + this.arena.rng.next() * 6;
    }
    this.engines.assign();
  }

  /** Open ground within the walls behind the gate, a few steps from any house, for the defenders' engines. */
  private yards(n: number, toward: number): P2[] {
    const out: P2[] = [];
    if (n <= 0) return out;
    const list = this.arena.env.ctx.state.buildingsAt.get(this.sid) ?? [], m = this.gateBack(0);
    const fx = Math.sin(toward), fz = Math.cos(toward), rx = Math.cos(toward), rz = -Math.sin(toward);
    for (let back = 16; back <= 64 && out.length < n; back += 4) for (const side of [-9, 9, -17, 17, -26, 26, 0]) {
      if (out.length >= n) break;
      const x = m.x + fx * back + rx * side, z = m.z + fz * back + rz * side;
      if (out.some((q) => dist(q.x, q.z, x, z) < 12) || this.arena.env.ctx.world?.waterSurfaceAt?.(x, z) != null) continue;
      if (this.walls.some((w) => (x - w.x) * w.ox + (z - w.z) * w.oz > -7 && dist(x, z, w.x, w.z) < w.hw + 9)) continue;
      if (list.some((b) => { const d = BUILDINGS[b.kind]; return d && dist(b.x, b.z, x, z) < Math.hypot(d.w, d.d) / 2 + 2.6; })) continue;
      out.push({ x, z });
    }
    return out;
  }

  /** The task of the crew being picked in `makeWorks` (a `T`). */
  private crewTask: number = T.Ram;
  /** Captains whose fall has been felt. */
  private readonly fallen = new Set<number>();

  /** Does the plan have a company with this task (men of it in the whole army, whether or not they are in this part of the field)? */
  private planHas(task: number): boolean {
    const p = this.setup.present;
    return !p || p.includes(task);
  }

  /** The assault plan's tasks for the besiegers (by person): the storm in progress takes them up when they change. */
  applyTasks(tasks: Record<number, number> | undefined, companies: Record<number, number> | undefined): void {
    if (!tasks) return;
    for (const f of this.fight.sides[this.attackerSide].members) {
      f.task = tasks[f.personId] ?? 0;
      f.company = companies?.[f.personId] ?? 0;
    }
  }

  /** The player re-tasked a company in the middle of the storm. */
  retask(tasks: Record<number, number>, companies?: Record<number, number>): void {
    this.setup.tasks = tasks;
    this.setup.present = undefined;
    if (companies) this.setup.companies = companies;
    this.applyTasks(tasks, companies);
  }

  /** The men of the reserve and the bowmen's company hold back out of bowshot until the way is open; true when he is handled. */
  private holdBack(a: Arena, f: Fighter, fight: Fight): boolean {
    if (f.isPlayer || f.side !== this.attackerSide || f.onWall || f.mounted) return false;
    const hold = f.task === T.Reserve ? 58 : f.task === T.Loose && !(f.gear.ranged && f.preferRanged) ? 44 : 0;
    if (!hold || this.gateOpen() || this.breached()) return false;
    const e = a.nearestEnemy(f, fight);
    if (e && !e.onWall && gap(f, e) < 2.4) { f.target = e; return false; }
    const p = this.stage(hold);
    const k = f.key % 11;
    const tx = p.x + (k - 5) * 1.8 * Math.cos(this.faceYaw()), tz = p.z - (k - 5) * 1.8 * Math.sin(this.faceYaw());
    const dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
    if (d > 1.2) { f.wantX = dx / d; f.wantZ = dz / d; f.wantSpeed = clamp(d * 1.5, 0.6, 2.6); f.wantYaw = Math.atan2(dx, dz); f.anim = 'walk'; }
    else { f.wantSpeed = 0; f.wantYaw = this.faceYaw(); f.anim = 'idle'; }
    return true;
  }

  private faceYaw(): number { const g = this.gate ?? this.gap; return Math.atan2((g?.x ?? this.cx) - this.campX, (g?.z ?? this.cz) - this.campZ); }

  /** A captain who falls takes the heart out of his company. */
  private captainsFall(): void {
    const caps = this.setup.captains;
    if (!caps) return;
    for (const cid in caps) {
      const id = Number(cid);
      if (this.fallen.has(id)) continue;
      const cap = this.arena.fighterOf(caps[cid]);
      if (!cap || cap.active || cap.side !== this.attackerSide) continue;
      this.fallen.add(id);
      for (const f of this.fight.sides[this.attackerSide].members) if (f.active && f.company === id) f.morale -= 8;
      if (this.fight.sides[this.attackerSide].members.some((f) => f.isPlayer)) this.arena.env.notify('warn', 'A captain has fallen: his company wavers.');
    }
  }

  private ladderSitesNearCamp(n: number): Station[] {
    const out: Station[] = [];
    const g = this.gate;
    // (only where there is a walk to come up onto: a level 1 palisade has stakes and no floor, so no ladder is set against it)
    const cands = this.stations.filter((s) => (s.kind === 'wall' || s.kind === 'palisade') && s.y - this.arena.groundY(s.x, s.z) >= LADDER_MIN_RISE && !(g && dist(s.x, s.z, g.x, g.z) < 12));
    cands.sort((p, q) => dist(p.x, p.z, this.campX, this.campZ) - dist(q.x, q.z, this.campX, this.campZ));
    for (const c of cands) {
      if (out.length >= n) break;
      if (out.some((o) => dist(o.x, o.z, c.x, c.z) < 9)) continue;
      out.push(c);
    }
    this.ladderSites = out;
    return out;
  }

  private newWork(kind: Work['kind'], x: number, z: number, yaw: number): Work {
    const w: Work = {
      id: this.workId++, kind, x, y: this.arena.groundY(x, z), z, yaw, length: 0, swing: 0, state: 'ok', phase: 'idle', crew: [],
      goalX: x, goalZ: z, station: null, queue: [], climber: null, climbT: 0, cool: 0, landed: 0, footX: x, footZ: z,
    };
    this.works.push(w);
    return w;
  }

  // ---------------------------------------------------------------------------------------------
  // The step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    if (this.muster) { this.muster.step(dt); if (this.muster.over) this.muster = null; return; }
    this.t += dt;
    this.roleT -= dt;
    if (this.roleT <= 0) { this.roleT = ROLE_PERIOD; this.assign(); }
    let busy = false;
    for (const w of this.works) {
      if (w.state === 'broken') continue;
      switch (w.kind) {
        case 'ram': busy = this.stepRam(w, dt) || busy; break;
        case 'ladder': busy = this.stepLadder(w, dt) || busy; break;
        default: busy = this.engines.step(w, dt) || busy;
      }
    }
    this.stepWall(dt);
    this.stepFire(dt);
    this.events.step(dt);
    // the storm is not "quiet" while the works are moving: nothing struck or shot yet, but the assault is under way
    if (busy) this.fight.quiet = 0;
  }

  private fireT = 24;
  private fires = 0;
  /** Once some of the host are among the houses, a few of them carry fire: now and then one puts it to a roof (docs/WAR.md §Fire and rebuilding). */
  private stepFire(dt: number): void {
    if (this.fires >= MOST_FIRES || (this.fireT -= dt) > 0) return;
    this.fireT = 16;
    const a = this.arena, men = this.fight.sides[this.attackerSide].members.filter((f) => f.active && !f.isPlayer && !f.onWall && this.inside(f));
    if (men.length < 3) return;
    const f = men[hash3(this.sid, Math.floor(this.t), 7) % men.length];
    if (a.env.torchAt?.(f.x, f.z)) this.fires++; else this.fireT = 5;
  }

  /** Fills out the crews, puts reserve defenders on the wall by a planted ladder, and counts the dead out of the works. */
  private assign(): void {
    const fight = this.fight;
    const att = fight.sides[this.attackerSide].members;
    const def = fight.sides[this.defenderSide].members;
    const open = this.gateOpen() || this.breached();
    for (const w of this.works) {
      w.crew = w.crew.filter((m) => m.active && m.work === w);
      w.queue = w.queue.filter((m) => m.active);
      const want = w.kind === 'ram' ? ((w.wall ? breachOf(w.wall.b.damage) >= 0.5 : this.gateOpen()) ? 0 : 6) : w.kind === 'ladder' ? 5 : 0;
      if (w.state === 'broken' || want === 0) continue;
      if (w.crew.length < want) {
        for (const f of att) {
          if (w.crew.length >= want) break;
          if (f.isPlayer || !f.active || f.role !== R.None || f.mounted || f.onWall || (f.gear.ranged && f.preferRanged)) continue;
          if (f.task === T.Reserve || f.task === T.Loose) continue;
          if (dist(f.x, f.z, w.x, w.z) > 30) continue;
          // the way is open and he has gone in by it: there is no going back through the wall to carry a ladder
          if (open && !this.clearLine(f.x, f.z, w.x, w.z)) continue;
          f.role = w.kind === 'ram' ? R.Ram : R.Ladder; f.work = w; w.crew.push(f);
        }
      }
    }
    this.engines.assign();
    // a ladder is up: two men from the reserve take the stations beside it
    for (const w of this.works) {
      if (w.kind !== 'ladder' || w.phase !== 'up' || !w.station) continue;
      let guards = 0;
      for (const st of this.stations) {
        if (st.holder && dist(st.x, st.z, w.station.x, w.station.z) < 6.5 && st.holder.active) guards++;
      }
      if (guards >= 2) continue;
      for (const f of def) {
        if (guards >= 2) break;
        if (f.isPlayer || !f.active || f.role !== R.None || f.mounted || f.onWall || (f.gear.ranged && f.preferRanged)) continue;
        if (dist(f.x, f.z, w.station.x, w.station.z) > 40) continue;
        const free = this.stations.filter((s) => !s.holder && dist(s.x, s.z, w.station!.x, w.station!.z) < 6.5)[0];
        if (!free) break;
        this.man(f, free);
        guards++;
      }
    }
    this.captainsFall();
    // a dead man's station is free for the next
    for (const st of this.stations) if (st.holder && !st.holder.active) st.holder = null;
    // the way is open: attackers inside the walls go up the stairs after the men still shooting from the wall-walk
    if (this.gateOpen() || this.breached()) { this.sendUpTheStairs(att); this.lastOnTheWall(att, def); }
  }

  /** Seconds the place has been lost but for the last of them on the wall. */
  private lastT = 0;

  /**
   * The place is lost, the besiegers stand inside three to one, and all that is left of the garrison is a man or two up on the
   * wall-walk: after a few moments they throw down their arms, and the storm does not hang on an archer nobody can come at.
   */
  private lastOnTheWall(att: readonly Fighter[], def: readonly Fighter[]): void {
    const left = def.filter((f) => f.active), host = att.filter((f) => f.active);
    const lost = left.length > 0 && !waitingOf(this.fight, this.defenderSide) && left.length <= Math.max(2, def.length * 0.2) && left.every((f) => f.onWall && !f.isPlayer)
      && host.length >= left.length * 3 && host.some((f) => !f.onWall && this.inside(f));
    this.lastT = lost ? this.lastT + ROLE_PERIOD : 0;
    if (this.lastT < 6) return;
    for (const f of left) { f.yielded = true; f.target = null; f.wantSpeed = 0; f.set(S.Yield, 'kneel'); }
    if (host.some((f) => f.isPlayer)) this.arena.env.notify('gain', 'The last men on the walls throw down their arms.');
  }

  /** Radius of the ring of walls about the settlement's centre, for "inside the walls". */
  private ringR = -1;
  private inside(f: Fighter): boolean {
    if (this.ringR < 0) { this.ringR = 0; for (const w of this.walls) this.ringR = Math.max(this.ringR, dist(w.x, w.z, this.cx, this.cz)); }
    return dist(f.x, f.z, this.cx, this.cz) < this.ringR * 0.97;
  }

  private sendUpTheStairs(att: readonly Fighter[]): void {
    for (const st of this.stations) {
      const h = st.holder;
      if (!h || !h.active) continue;
      let assailants = 0, onTop = false;
      for (const f of att) {
        if (!f.active) continue;
        if (f.role === R.Stairs && f.station === st) assailants++;
        else if (f.onWall && dist(f.x, f.z, st.x, st.z) < 6) onTop = true;
      }
      if (onTop || assailants >= 2) continue;
      let best: Fighter | null = null, bd = 60;
      for (const f of att) {
        if (!f.active || f.isPlayer || f.role !== R.None || f.onWall || f.mounted || (f.gear.ranged && f.preferRanged)) continue;
        // inside the walls, and with a way to the stairs that no wall stands across (a man at the foot of the wall outside is not inside)
        if (!this.inside(f) || !this.clearLine(f.x, f.z, st.inx, st.inz)) continue;
        const d = dist(f.x, f.z, st.inx, st.inz);
        if (d < bd) { bd = d; best = f; }
      }
      if (best) { best.role = R.Stairs; best.station = st; best.dMode = 0; }
    }
  }

  // ---- the ram ----

  private stepRam(w: Work, dt: number): boolean {
    const g = w.wall ?? this.gate;
    const crewN = this.crewNear(w);
    if (!g || w.phase === 'idle') { w.swing = 0; return false; }
    if (w.wall ? breachOf(w.wall.b.damage) >= 0.5 : this.gateBroken() || this.gateOpened) { this.clearTheWay(w, g, crewN, dt); return false; }
    // (the gate is open for a sortie: the beam hangs still, and is taken up again when it shuts)
    if (!w.wall && this.gateOpen()) { w.swing = 0; return true; }
    if (w.phase === 'march') {
      this.ramGoal(w);
      const d = dist(w.goalX, w.goalZ, w.x, w.z);
      if (d < 0.04) {
        // squared up to what it is to break before the first stroke
        w.yaw = turn(w.yaw, Math.atan2(-g.ox, -g.oz), 0.7 * dt);
        if (!w.second && Math.abs(angle(w.yaw, Math.atan2(-g.ox, -g.oz))) < 0.03) w.phase = 'batter';
        return true;
      }
      if (crewN >= 2) {
        // onto the line of the gate first, then straight up it: a ram that comes at a slant strikes the jamb
        const off = (w.x - w.goalX) * g.oz - (w.z - w.goalZ) * g.ox, before = (w.x - w.goalX) * g.ox + (w.z - w.goalZ) * g.oz;
        const lead = Math.abs(off) < 0.25 ? 0 : clamp(before - 3, 0, 9);
        const tx = w.goalX + g.ox * lead - w.x, tz = w.goalZ + g.oz * lead - w.z, l = Math.hypot(tx, tz) || 1;
        const step = Math.min(l, RAM_SPEED * clamp(crewN / 5, 0.45, 1) * dt);
        w.x += (tx / l) * step; w.z += (tz / l) * step; w.y = this.arena.groundY(w.x, w.z);
        w.yaw = turn(w.yaw, before < 1 ? Math.atan2(-g.ox, -g.oz) : Math.atan2(tx, tz), 0.7 * dt);
      }
      return true;
    }
    // at the gate: swing, and on the stroke the gate takes a blow
    w.y = this.arena.groundY(w.x, w.z);
    if (crewN === 0) { w.swing = w.swing > RAM_STRIKE ? Math.min(1, w.swing + dt / RAM_PERIOD) % 1 : Math.max(0, w.swing - dt); return true; }
    const prev = w.swing;
    w.swing += dt / RAM_PERIOD;
    if (prev < RAM_STRIKE && w.swing >= RAM_STRIKE) {
      const force = clamp(crewN / 5, 0.3, 1.3);
      const whole = !this.gateBroken();
      this.damage(g.b, (w.wall ? (w.wall.kind === 'palisade' ? RAM_STAKES : RAM_WALL) : RAM_BLOW) * force * (g.b.level >= 2 ? 0.65 : 1));
      const a = this.arena;
      a.env.ctx.events?.emit('noise', { sfx: 'thud', x: g.x, z: g.z, gain: 1, reach: 140, pitch: 0.75 });
      if (w.wall) for (let i = 0; i < 3; i++) a.env.fx.add('chips', g.x + g.ox * (g.hd + 0.3) + (a.rng.next() - 0.5) * 3, a.groundY(g.x, g.z) + 1 + i * 1.3, g.z + g.oz * (g.hd + 0.3) + (a.rng.next() - 0.5) * 3, 1.2);
      if (!w.wall && whole && this.gateBroken()) this.gateBursts(g);
      // where the iron meets it
      const hx = w.x + Math.sin(w.yaw) * RAM_TOUCH, hz = w.z + Math.cos(w.yaw) * RAM_TOUCH;
      a.env.fx.add('impact', hx, w.y + 1.85, hz, 1.6);
      a.env.fx.add('dust', hx, w.y + 0.4, hz, 1.0);
      if (!w.wall) a.env.fx.add('chips', hx, w.y + 1.9, hz, 1.2);
      a.env.ctx.events.emit('noise', { sfx: 'crash', x: hx, z: hz, gain: 0.55, reach: 130, pitch: 0.62 });
      this.fight.quiet = 0;
    }
    if (w.swing >= 1) w.swing = 0;
    return true;
  }

  /** Where a ram is set: close enough that the head of its beam meets the gate (or the wall) at the end of the stroke, and square to it. */
  private ramGoal(w: Work): void {
    const g = w.wall ?? this.gate;
    if (!g) return;
    const front = Math.sin(g.rot) * g.ox + Math.cos(g.rot) * g.oz >= 0 ? 1 : -1;
    let k = (g.kind === 'gatehouse' ? front * gateFace(g.kind, g.b.level, g.hd) : g.hd) + RAM_TOUCH - 0.05;
    // the second one stands behind the first until that is broken
    if (w.second) { if (this.works.some((q) => q !== w && q.kind === 'ram' && !q.wall && q.state !== 'broken')) k += 9; else w.second = false; }
    w.goalX = g.x + g.ox * k; w.goalZ = g.z + g.oz * k;
  }

  /** The way is open: the ram is hauled back out of the gateway and off to one side, so the host can go in by it. */
  private clearTheWay(w: Work, g: SceneWall, crewN: number, dt: number): void {
    w.swing = 0;
    if (w.phase !== 'back') { if (dist(w.x, w.z, g.x, g.z) > g.hd + 13) { w.phase = 'idle'; return; } w.phase = 'back'; }
    const out = (w.x - g.x) * g.ox + (w.z - g.z) * g.oz, side = (w.x - g.x) * g.oz - (w.z - g.z) * g.ox;
    // straight back first, then aside
    const clear = out > g.hd + 5.5, v = (crewN ? 1.5 : 0.8) * dt, s = side >= 0 ? 1 : -1;
    if (Math.abs(side) >= 5 && clear) { w.phase = 'idle'; return; }
    w.x += (g.ox * (out < g.hd + 11 ? 1 : 0) + (clear ? g.oz * s : 0)) * v; w.z += (g.oz * (out < g.hd + 11 ? 1 : 0) - (clear ? g.ox * s : 0)) * v;
    w.y = this.arena.groundY(w.x, w.z);
  }

  /** The leaves fly in off their hinges: the men with their shoulders to them go down. */
  private gateBursts(g: SceneWall): void {
    const a = this.arena, c = Math.cos(g.rot), s = Math.sin(g.rot);
    for (const side of this.fight.sides) for (const f of side.members) {
      if (!f.active || f.onWall || f.mounted) continue;
      const dx = f.x - g.x, dz = f.z - g.z, out = dx * g.ox + dz * g.oz;
      if (Math.abs(dx * c - dz * s) < GATE_HW + 0.8 && out < 0 && out > -(g.hd + 4.2)) a.knockDown(f, 1.8);
    }
    for (let i = 0; i < 6; i++) a.env.fx.add(i % 2 ? 'chips' : 'dust', g.x - g.ox * (g.hd + i * 0.5) + (a.rng.next() - 0.5) * 3, a.groundY(g.x, g.z) + 0.6 + i * 0.4, g.z - g.oz * (g.hd + i * 0.5) + (a.rng.next() - 0.5) * 3, 2);
    a.env.ctx.events?.emit('noise', { sfx: 'crash', x: g.x, z: g.z, gain: 1, reach: 180, pitch: 1.2 });
  }

  /** The weakest length of wall to set a second ram to: not far from the gate, with open ground before it; null when there is none. */
  weakWall(only?: SceneWall['kind']): SceneWall | null {
    const g = this.gate ?? this.gap;
    if (!g) return null;
    let best: SceneWall | null = null, bs = Infinity;
    for (const w of this.walls) {
      if ((w.kind !== 'wall' && w.kind !== 'palisade') || (only && w.kind !== only) || breachOf(w.b.damage) >= 0.5) continue;
      const d = dist(w.x, w.z, g.x, g.z), foot = { x: w.x + w.ox * (w.hd + 3.4), z: w.z + w.oz * (w.hd + 3.4) };
      if (d < 9 || d > 55 || w.ox * g.ox + w.oz * g.oz < 0.5 || (this.arena.nav && !this.arena.nav.walkable(foot.x, foot.z))) continue;
      const v = d * 0.02 - w.b.damage * 3 + (w.kind === 'wall' ? 0.4 : 0);
      if (v < bs) { bs = v; best = w; }
    }
    return best;
  }

  /** Men at the ram's beam: its crew within reach, and anyone else lending a shoulder. */
  private crewNear(w: Work): number {
    let n = 0;
    for (const m of w.crew) if (m.active && dist(m.x, m.z, w.x, w.z) < 6) n++;
    for (const p of this.pushers) if (p.active && dist(p.x, p.z, w.x, w.z) < 5.5 && !w.crew.includes(p)) n++;
    return n;
  }

  /** A man of the crew: where he walks beside the ram. */
  ramSlot(f: Fighter, w: Work, out: P2): void {
    const i = Math.max(0, w.crew.indexOf(f));
    const side = i % 2 === 0 ? -1 : 1, row = Math.floor(i / 2);
    const s = Math.sin(w.yaw), c = Math.cos(w.yaw);
    // (nobody stands in the gateway itself: under a timber tower the ram goes in and its men push from behind)
    const g = w.phase === 'march' || w.phase === 'batter' ? w.wall ?? this.gate : null;
    const room = g ? (w.x - g.x) * g.ox + (w.z - g.z) * g.oz - g.hd - 0.7 : 9;
    const lx = side * 1.5, lz = Math.min(1.4, room) - row * 1.6;
    out.x = w.x + lx * c + lz * s;
    out.z = w.z - lx * s + lz * c;
  }

  // ---- ladders ----

  /** Where a bearer walks beside the ladder he helps to carry. */
  bearerSlot(f: Fighter, w: Work, out: P2): void {
    const i = Math.max(0, w.crew.indexOf(f)), s = Math.sin(w.yaw), c = Math.cos(w.yaw);
    const lx = (i % 2 === 0 ? -1 : 1) * 0.9, lz = 1.6 - Math.floor(i / 2) * 1.8;
    out.x = w.x + lx * c + lz * s; out.z = w.z - lx * s + lz * c;
  }

  private stepLadder(w: Work, dt: number): boolean {
    const st = w.station;
    if (!st) return false;
    if (w.phase === 'carry') {
      if (w.way?.length && dist(w.x, w.z, w.way[0].x, w.way[0].z) < 1.5) w.way.shift();
      const to = w.way?.length ? w.way[0] : { x: w.footX, z: w.footZ };
      const dx = to.x - w.x, dz = to.z - w.z, d = Math.hypot(dx, dz) || 1;
      const bearers = w.crew.filter((m) => m.active && dist(m.x, m.z, w.x, w.z) < 7);
      if (d < 0.8 && !w.way?.length) { w.phase = 'up'; w.x = w.footX; w.z = w.footZ; w.y = this.arena.groundY(w.x, w.z); w.cool = 0; return true; }
      if (bearers.length >= 2) {
        const step = Math.min(d, LADDER_SPEED * clamp(bearers.length / 4, 0.5, 1) * dt);
        w.x += (dx / d) * step; w.z += (dz / d) * step; w.y = this.arena.groundY(w.x, w.z);
      }
      return true;
    }
    if (w.phase === 'down') {
      w.cool -= dt;
      if (w.cool <= 0 && w.crew.some((m) => m.active)) w.phase = 'up';
      return true;
    }
    // planted: the queue climbs one at a time (and not while the player is on it)
    if (w.playerBusy) return true;
    if (!w.climber) {
      w.queue = w.queue.filter((m) => m.active && m.role === R.Ladder);
      const at = w.queue.findIndex((m) => dist(m.x, m.z, w.footX, w.footZ) < 3.6);
      const next = at >= 0 ? w.queue.splice(at, 1)[0] : undefined;
      if (next) {
        w.climber = next; w.climbT = 0;
        next.role = R.Climb; next.work = w;
        next.yFixed = true;
        next.set(S.Idle, 'climb');
      }
      return true;
    }
    const f = w.climber;
    if (!f.active) { w.climber = null; f.yFixed = false; f.role = R.None; f.work = null; return true; }
    w.climbT += dt * CLIMB_SPEED / Math.max(3, w.length);
    const k = clamp(w.climbT, 0, 1);
    const gy = this.arena.groundY(w.footX, w.footZ);
    f.px = f.x; f.pz = f.z;
    f.x = w.footX + (st.x - w.footX) * k * 0.86; f.z = w.footZ + (st.z - w.footZ) * k * 0.86;
    f.y = gy + (st.y - gy) * k;
    f.yaw = Math.atan2(st.x - w.footX, st.z - w.footZ);
    f.anim = 'climb';
    f.speed = 0;
    this.fight.quiet = 0;
    // defenders on the stations beside the top may heave the ladder off before anyone has landed
    if (k > 0.45 && w.landed === 0) {
      const guard = this.stations.find((s) => s.holder && s.holder.active && s.holder.role === R.Wall && dist(s.x, s.z, st.x, st.z) < 4.2);
      if (guard && (hash3(w.id, Math.floor(this.t * 2), guard.id) % 100) < 9) {
        this.throwOff(w, f);
        return true;
      }
    }
    if (k >= 1) {
      w.climber = null;
      w.landed++;
      this.land(f, st, w);
    }
    return true;
  }

  private throwOff(w: Work, f: Fighter): void {
    const a = this.arena;
    w.phase = 'down';
    w.cool = 9;
    w.climber = null;
    f.yFixed = false;
    f.role = R.Ladder;
    f.y = a.groundY(f.x, f.z);
    // the fall: a bad knock
    const p = f.person;
    if (p) {
      a.env.book.inflict(p, shapeFall(a, f), 'a fall from a ladder', 'battle');
      a.fall(f);
    }
    a.env.fx.add('dust', f.x, f.y + 0.2, f.z, 1.0);
  }

  /** He is over the parapet: on the wall-walk beside the ladder, one of the men who hold it. */
  private land(f: Fighter, st: Station, w: Work): void {
    const out = { x: Math.sin(st.yaw), z: Math.cos(st.yaw) };
    const tx = out.z, tz = -out.x;
    // the first lands at the holder's side and the next ones to his left and right; a walk-space is not endless, so they begin again
    const n = w.landed % 5;
    const off = ((n % 2 === 0 ? 1 : -1) * Math.ceil(n / 2)) * 1.05;
    f.onWall = true;
    f.yFixed = true;
    f.role = R.Wall;
    f.station = st;
    f.work = null;
    f.jobT = 0;
    f.x = f.px = st.x + tx * off - out.x * 0.5;
    f.z = f.pz = st.z + tz * off - out.z * 0.5;
    f.y = st.y;
    f.yaw = Math.atan2(-out.x, -out.z);
    f.set(S.Idle, 'idle');
    f.dMode = 0;
  }

  // ---- engines ----

  /** The storm's clock (s). */
  clock(): number { return this.t; }

  /** Where a stone thrown at the walls from here goes: a different length of them each time, the near ones first; now and then over them. */
  wallMark(x: number, z: number, roll: number): { x: number; y: number; z: number } | null {
    const targets = this.walls.filter((s) => (s.kind !== 'tower' || s.b.kind === 'watchtower') && s.b.damage < 0.9);
    const near = targets.filter((s) => { const d = dist(s.x, s.z, x, z); return d < ENGINE_REACH[1] && d > ENGINE_REACH[0]; }).sort((p, q) => dist(p.x, p.z, x, z) - dist(q.x, q.z, x, z)).slice(0, 5);
    if (!near.length) return null;
    const tgt = near[roll % near.length], a = this.arena;
    const house = hash3(roll, Math.floor(this.t), 9) % OVER === 0 ? this.houseBehind(tgt) : null;
    return house ? { x: house.x, z: house.z, y: a.groundY(house.x, house.z) + 2 } : { x: tgt.x + tgt.ox * 1.2, z: tgt.z + tgt.oz * 1.2, y: a.groundY(tgt.x, tgt.z) + 3.5 };
  }

  /** A house within a stone's throw behind this part of the wall. */
  private houseBehind(w: SceneWall): BuildingState | null {
    const list = (this.arena.env.ctx.state.buildingsAt.get(this.sid) ?? []).filter((b) => {
      if (b.construction < 1 || b.damage >= 0.9 || !HOUSES.has(b.kind)) return false;
      const dx = b.x - w.x, dz = b.z - w.z, d = Math.hypot(dx, dz);
      return d > 10 && d < 60 && (dx * w.ox + dz * w.oz) < -6;
    });
    return list.length ? list[hash3(this.sid, Math.floor(this.t), 11) % list.length] : null;
  }

  /** It has gone over the wall: a roof takes it, and the second or third brings the house down. */
  private onTheHouses(x: number, z: number): void {
    const env = this.arena.env.ctx;
    for (const b of env.state.buildingsAt.get(this.sid) ?? []) {
      if (b.construction < 1 || b.damage >= 0.9 || !HOUSES.has(b.kind) || dist(b.x, b.z, x, z) > 6) continue;
      b.damage = Math.min(0.95, Math.round((b.damage + 0.34) * 100) / 100);
      if (b.damage >= 0.9) { b.damage = 0.95; env.services?.mishaps?.building(b.id, 'siege'); }
      env.state.touchBuilding(b);
      return;
    }
  }

  /** A stone lands: any wall within a few metres takes the blow. */
  stoneLanded(s: Shot): void {
    const a = this.arena, x = s.x, z = s.z;
    this.engines.land(s);
    a.env.ctx.events?.emit('noise', { sfx: 'crash', x, z, gain: 0.6, reach: 170, pitch: 1.25 });
    // (those within do not throw at their own walls)
    if (s.side !== this.attackerSide) return;
    let hit: SceneWall | null = null;
    let best = 6.5;
    for (const w of this.walls) {
      const d = dist(w.x, w.z, x, z) - Math.max(w.hw, w.hd) * 0.6;
      if (d < best) { best = d; hit = w; }
    }
    if (!hit) { this.onTheHouses(x, z); return; }
    this.damage(hit.b, ENGINE_BLOW * (hit.b.kind === 'watchtower' ? 4 : hit.kind === 'palisade' ? 1.8 : hit.kind === 'gatehouse' ? 0.6 : 1));
    a.env.fx.add('impact', hit.x, a.groundY(hit.x, hit.z) + 3, hit.z, 2.2);
    this.fight.quiet = 0;
  }

  // ---- the wall-walk ----

  private stepWall(dt: number): void {
    const fight = this.fight;
    const att = fight.sides[this.attackerSide].members;
    // men of the attackers on the wall-walk who have held it a while drop inside; with three inside the gate is opened
    let inside = 0;
    const g = this.gate;
    for (const f of att) {
      if (!f.active || f.isPlayer) continue;
      if (f.onWall && f.role === R.Wall) {
        f.jobT += dt;
        if (f.jobT > DROP_AFTER && !this.enemyOnWallNear(f, 4)) this.dropInside(f);
      } else if (g && !f.onWall && f.role === R.None && this.insideTheGate(f, g)) inside++;
    }
    if (g && !this.gateOpened && !this.gateBroken() && inside >= 3) {
      this.openT += dt;
      if (this.openT > OPEN_GATE_AFTER) {
        this.gateOpened = true;
        // the bar is lifted and the leaves swung back: for everything that reads the building it is a gate that no longer holds
        if (g.b.damage < GATE_BROKEN_AT) this.damage(g.b, GATE_BROKEN_AT - g.b.damage);
        this.arena.env.notify('warn', 'The gate is thrown open from within!', this.arena.env.ctx.state.run.playerId);
      }
    } else if (inside < 3) this.openT = Math.max(0, this.openT - dt);
  }

  /**
   * A man of the host stands inside the gate: near the foot of the stairs behind it AND on the inner side of the gate's plane. The
   * radius alone reached out through the leaves, so three men waiting in front of a shut gate "threw it open from within" after a
   * few seconds and the ram never had a gate to batter (J3 live check: the push job's blows left ended after one blow).
   */
  private insideTheGate(f: Fighter, g: { x: number; z: number; ox: number; oz: number }): boolean {
    const behind = (f.x - g.x) * g.ox + (f.z - g.z) * g.oz; // along the outward normal: < 0 is inside
    return behind < 0 && dist(f.x, f.z, g.x - g.ox * 5, g.z - g.oz * 5) < 12;
  }

  private enemyOnWallNear(f: Fighter, r: number): boolean {
    const defenders = this.fight.sides[this.defenderSide].members;
    for (const d of defenders) if (d.active && d.onWall && Math.hypot(d.x - f.x, d.z - f.z) < r) return true;
    return false;
  }

  /** The props have burnt through under it: it goes down into its own mine. */
  undermined(w: SceneWall): void { this.damage(w.b, Math.max(0.1, 0.6 - w.b.damage)); }
  /** Off the wall by the way he came. */
  leaveWall(f: Fighter): void { if (f.station?.holder === f) f.station.holder = null; this.dropInside(f); }

  private dropInside(f: Fighter): void {
    const st = f.station;
    const a = this.arena;
    f.onWall = false;
    f.yFixed = false;
    f.role = R.None;
    f.station = null;
    const x = st ? st.inx : f.x, z = st ? st.inz : f.z;
    f.x = f.px = x; f.z = f.pz = z; f.y = a.groundY(x, z);
    f.dMode = 0;
  }

  // ---------------------------------------------------------------------------------------------
  // What each job does (ai.think calls this for men with a role)
  // ---------------------------------------------------------------------------------------------

  direct(a: Arena, f: Fighter, fight: Fight): boolean {
    // heads down while the arrows come
    if (f.role !== R.Climb && this.events.ducks(f)) { const e = a.nearestEnemy(f, fight); if (!e || gap(f, e) > 2) { f.wantSpeed = 0; f.anim = 'kneel'; f.target = null; return true; } }
    switch (f.role) {
      case R.Sortie: return this.events.direct(f);
      case R.Ram: return this.crewStep(a, f, fight);
      case R.Engine: return this.engines.crewStep(f);
      case R.Ladder: return this.bearerStep(a, f, fight);
      case R.Climb: f.wantSpeed = 0; return true;
      case R.Wall: return this.wallmanStep(a, f, fight);
      case R.Stairs: return this.stairsStep(a, f, fight);
      case R.Guard: return guardStep(a, f, fight);
      default: return f.task !== T.None && this.holdBack(a, f, fight);
    }
  }

  /** Up the stairs of the wall after the man who still holds a station: he runs to its foot, and climbs. */
  private stairsStep(a: Arena, f: Fighter, fight: Fight): boolean {
    const st = f.station;
    if (!st || !st.holder || !st.holder.active) { f.role = R.None; f.station = null; return false; }
    const e = a.nearestEnemy(f, fight);
    if (e && !e.onWall && gap(f, e) < 1.9) { f.target = e; return false; }
    const dx = st.inx - f.x, dz = st.inz - f.z, d = Math.hypot(dx, dz);
    // a wall has come between him and the stairs (he was driven out, or never was inside): the job goes to a man who can get there
    if (d > 1.3 && !this.clearLine(f.x, f.z, st.inx, st.inz)) { f.role = R.None; f.station = null; return false; }
    if (d > 1.3) {
      f.wantX = dx / d; f.wantZ = dz / d; f.wantSpeed = 3.1; f.wantYaw = Math.atan2(dx, dz); f.anim = 'run';
      return true;
    }
    // up the stairs: a moment's climb, then beside the man he came for
    const w = this.stairsWork;
    w.landed++;
    this.land(f, st, w);
    return true;
  }

  /** Stand-in "ladder" for men coming up the stairs: they land beside the station's holder in turn. */
  private readonly stairsWork: Work = {
    id: 0, kind: 'ladder', x: 0, y: 0, z: 0, yaw: 0, length: 0, swing: 0, state: 'ok', phase: 'idle', crew: [], goalX: 0, goalZ: 0,
    station: null, queue: [], climber: null, climbT: 0, cool: 0, landed: 0, footX: 0, footZ: 0,
  };

  private crewStep(a: Arena, f: Fighter, fight: Fight): boolean {
    const w = f.work;
    if (!w || w.state === 'broken' || w.phase === 'idle' || (w.phase !== 'back' && this.gateOpen())) { f.role = R.None; f.work = null; return false; }
    // set upon: he drops the beam and fights
    const e = a.nearestEnemy(f, fight);
    if (e && !e.onWall && gap(f, e) < 1.9) { f.target = e; return false; }
    this.ramSlot(f, w, TMP);
    const dx = TMP.x - f.x, dz = TMP.z - f.z, d = Math.hypot(dx, dz);
    f.wantYaw = w.yaw;
    if (d > 0.5) {
      f.wantX = dx / d; f.wantZ = dz / d;
      f.wantSpeed = clamp(d * 2, 0.6, 3.2);
      f.anim = 'push';
    } else {
      f.wantSpeed = 0;
      f.anim = w.phase === 'march' ? 'push' : 'work_lift';
    }
    return true;
  }

  private bearerStep(a: Arena, f: Fighter, fight: Fight): boolean {
    const w = f.work;
    if (!w || w.state === 'broken' || ((this.gateOpen() || this.breached()) && !this.clearLine(f.x, f.z, w.x, w.z))) { f.role = R.None; f.work = null; return false; }
    const e = a.nearestEnemy(f, fight);
    if (e && !e.onWall && gap(f, e) < 1.9) { f.target = e; return false; }
    if (w.phase === 'carry' || w.phase === 'down') {
      // walk beside the ladder
      this.bearerSlot(f, w, TMP);
      const tx = TMP.x, tz = TMP.z;
      const dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
      f.wantYaw = w.yaw;
      if (d > 0.6) { f.wantX = dx / d; f.wantZ = dz / d; f.wantSpeed = clamp(d * 2, 0.6, 3); f.anim = 'carry_walk'; }
      else { f.wantSpeed = 0; f.anim = 'idle'; }
      return true;
    }
    // the ladder is up: wait at its foot in turn
    if (!w.queue.includes(f)) w.queue.push(f);
    const k = w.queue.indexOf(f);
    const tx = w.footX + Math.cos(w.yaw) * (k % 2 === 0 ? -1.3 : 1.3) - Math.sin(w.yaw) * (1.0 + Math.floor(k / 2) * 1.2);
    const tz = w.footZ - Math.sin(w.yaw) * (k % 2 === 0 ? -1.3 : 1.3) - Math.cos(w.yaw) * (1.0 + Math.floor(k / 2) * 1.2);
    const dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
    f.wantYaw = w.yaw;
    if (d > 0.6) { f.wantX = dx / d; f.wantZ = dz / d; f.wantSpeed = clamp(d * 1.5, 0.6, 3); f.anim = 'walk'; }
    else { f.wantSpeed = 0; f.anim = 'idle'; }
    return true;
  }

  /** On the wall-walk: an archer shoots what is in range, a swordsman fights what stands near him on the walk, and otherwise they watch. */
  private wallmanStep(_a: Arena, f: Fighter, fight: Fight): boolean {
    f.wantSpeed = 0;
    if (f.gear.ranged && f.preferRanged && f.shotsLeft > 0) {
      if (f.st === S.Idle || f.st === S.Reload) this.events.backFromTheGap(f);
      const range = f.gear.ranged.range * 0.9;
      let best: Fighter | null = null;
      let bd = range;
      for (const side of fight.sides) {
        if (side === fight.sides[f.side]) continue;
        for (const m of side.members) {
          if (!m.active) continue;
          const d = gap(f, m);
          if (d < bd && d > 1.2) { bd = d; best = m; }
        }
      }
      if (best) {
        f.target = best;
        f.retarget = 0.6;
        return false; // the ranged think: he stands where he is, and shoots
      }
      if (f.station) f.wantYaw = f.station.yaw;
      return true;
    }
    // melee: only what is on the walk, within a step or two of him
    let near: Fighter | null = null;
    let bd = f.gear.weapon.reach + 7;
    for (const side of fight.sides) {
      if (side === fight.sides[f.side]) continue;
      for (const m of side.members) {
        if (!m.active || !m.onWall) continue;
        const d = gap(f, m);
        if (d < bd) { bd = d; near = m; }
      }
    }
    if (near) { f.target = near; f.retarget = 0.6; return false; }
    if (f.station) f.wantYaw = f.station.yaw;
    return true;
  }

  // ---------------------------------------------------------------------------------------------
  // Collision and shots
  // ---------------------------------------------------------------------------------------------

  /**
   * Restrains an intended step of a man on the ground: a shut gate is solid; a breach is open (the rubble is walked over, the
   * navigation's solid wall notwithstanding). Returns true if the scene put him there itself; otherwise `out` is the step the
   * navigation is to take (the one asked for, or one turned aside by the gate).
   */
  move(f: Fighter, dx: number, dz: number, out: P2): boolean {
    const g = this.gate;
    let nx = f.x + dx, nz = f.z + dz;
    const r = f.radius;
    if (g && !this.gateOpen()) {
      // in the gate's own frame: u across the opening, v through it
      const u1 = (nx - g.x) * Math.cos(g.rot) - (nz - g.z) * Math.sin(g.rot);
      const v0 = (f.x - g.x) * g.ox + (f.z - g.z) * g.oz;
      const v1 = (nx - g.x) * g.ox + (nz - g.z) * g.oz;
      if (Math.abs(u1) < GATE_HW + r && Math.abs(v1) < g.hd + r) {
        // pushed back out the way he came
        const side = v0 >= 0 ? 1 : -1;
        const vOut = side * (g.hd + r + 0.02);
        nx += (vOut - v1) * g.ox; nz += (vOut - v1) * g.oz;
      }
    }
    for (const w of this.walls) {
      if ((w.kind !== 'wall' && w.kind !== 'palisade') || breachOf(w.b.damage) < 0.5) continue;
      // inside the footprint of a fallen wall: the rubble is open ground
      const c = Math.cos(w.rot), s = Math.sin(w.rot);
      const lx = (nx - w.x) * c - (nz - w.z) * s, lz = (nx - w.x) * s + (nz - w.z) * c;
      const lx0 = (f.x - w.x) * c - (f.z - w.z) * s, lz0 = (f.x - w.x) * s + (f.z - w.z) * c;
      const inN = Math.abs(lx) < w.hw + r && Math.abs(lz) < w.hd + r;
      const inO = Math.abs(lx0) < w.hw + r + 0.6 && Math.abs(lz0) < w.hd + r + 0.6;
      if (inN || inO) {
        f.x = nx; f.z = nz;
        return true;
      }
    }
    out.x = nx - f.x; out.z = nz - f.z;
    return false;
  }

  /** A wall stops a shot that meets it below its top (the parapet covers the man behind it). Returns the stopping point's t, or −1. */
  blocksShot(shooter: Fighter | null, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
    let best = -1;
    for (const w of this.walls) {
      // the segment against the wall's footprint
      const c = Math.cos(w.rot), s = Math.sin(w.rot);
      const ax = (x0 - w.x) * c - (z0 - w.z) * s, az = (x0 - w.x) * s + (z0 - w.z) * c;
      const bx = (x1 - w.x) * c - (z1 - w.z) * s, bz = (x1 - w.x) * s + (z1 - w.z) * c;
      const t = segmentBox(ax, az, bx, bz, w.hw, w.hd);
      if (t < 0) continue;
      const y = y0 + (y1 - y0) * t;
      if (y >= w.top) continue;
      // a man on this very wall shoots from inside its footprint: not stopped by the stone he stands on
      if (shooter && shooter.station && shooter.station.building === w.b.id && ax * ax + az * az < (w.hw + 1) * (w.hw + 1)) continue;
      if (shooter && shooter.onWall && Math.abs(ax) <= w.hw && Math.abs(az) <= w.hd) continue;
      if (best < 0 || t < best) best = t;
    }
    return best;
  }

  /** Does the breach or open ground let this line through (used by the archers' line-of-fire check)? Cheap: true when no wall is between. */
  clearLine(x0: number, z0: number, x1: number, z1: number): boolean {
    for (const w of this.walls) {
      if (w.kind === 'gatehouse' && this.gateOpen()) continue;
      const c = Math.cos(w.rot), s = Math.sin(w.rot);
      const ax = (x0 - w.x) * c - (z0 - w.z) * s, az = (x0 - w.x) * s + (z0 - w.z) * c;
      const bx = (x1 - w.x) * c - (z1 - w.z) * s, bz = (x1 - w.x) * s + (z1 - w.z) * c;
      if (segmentBox(ax, az, bx, bz, w.hw, w.hd) >= 0) return false;
    }
    return true;
  }

  /** The roof of a ram turns most arrows aside from the men beneath it. */
  roofed(f: Fighter): boolean {
    for (const w of this.works) if (w.kind === 'ram' && w.state === 'ok' && dist(w.x, w.z, f.x, f.z) < 3.2) return true;
    return false;
  }

  // ---------------------------------------------------------------------------------------------
  // For the HUD, the renderer, the end
  // ---------------------------------------------------------------------------------------------

  status(): SiegeStatus {
    let rams = 0, ladders = 0, engines = 0, stationed = 0, onWalls = 0, breaches = 0;
    for (const w of this.works) {
      if (w.state === 'broken') continue;
      if (w.kind === 'ram') rams++; else if (w.kind === 'ladder') { if (w.phase === 'up') ladders++; } else if (this.engines.sideOf(w) === this.attackerSide) engines++;
    }
    for (const st of this.stations) if (st.holder && st.holder.active) stationed++;
    for (const f of this.fight.sides[this.attackerSide].members) if (f.active && f.onWall) onWalls++;
    for (const w of this.walls) if ((w.kind === 'wall' || w.kind === 'palisade') && breachOf(w.b.damage) >= 0.5) breaches++;
    const gate: SiegeStatus['gate'] = !this.gate ? (this.gap ? 'open' : 'none') : this.gateBroken() ? 'broken' : this.gateOpened ? 'open' : 'shut';
    return { ...(this.muster ? { muster: this.muster.status() } : {}), settlement: this.sid, sides: this.sides(), gate, gateIntegrity: this.gateIntegrity(), rams, ladders, onWalls, breaches, stationed, engines: engines, attacking: this.fight.sides[this.attackerSide].members.some((f) => f.isPlayer), hold: holdStatus(this.fight) ?? undefined };
  }

  /** The quarter of the place a point lies on (0 = north, then sunwise; +z is south as on the map). */
  private sideOf(x: number, z: number): number {
    const a = Math.atan2(x - this.cx, -(z - this.cz));
    return (Math.round(a / (Math.PI / 2)) + 4) % 4;
  }

  /** The four sides of the place for the scouts' report: who stands on each, what is against it. */
  sides(): WallSide[] {
    const out: WallSide[] = [];
    for (let id = 0; id < 4; id++) {
      const st = this.stations.filter((s) => this.sideOf(s.x, s.z) === id);
      const breach = this.walls.some((w) => (w.kind === 'wall' || w.kind === 'palisade') && this.sideOf(w.x, w.z) === id && breachOf(w.b.damage) >= 0.5);
      const g = this.gate ?? this.gap, gate = !!g && this.sideOf(g.x, g.z) === id;
      if (!st.length && !gate && !breach) continue;
      let far = 0;
      for (const s of st) far = Math.max(far, dist(s.x, s.z, this.cx, this.cz));
      if (gate && g) far = Math.max(far, dist(g.x, g.z, this.cx, this.cz));
      const a = (id * Math.PI) / 2, x = this.cx + Math.sin(a) * (far + 14), z = this.cz - Math.cos(a) * (far + 14);
      out.push({
        id, dir: compassWord(this.cx, this.cz, x, z), cx: this.cx, cz: this.cz, x, z, gate, ...(gate && g ? { gx: g.x + g.ox * 9, gz: g.z + g.oz * 9 } : {}),
        posts: st.length, men: st.filter((s) => s.holder?.active).length, breach,
        ladders: this.works.filter((w) => w.kind === 'ladder' && w.phase === 'up' && w.state !== 'broken' && w.station && this.sideOf(w.station.x, w.station.z) === id).length,
        climb: this.ladderPlaces(id).length > 0,
      });
    }
    return out;
  }

  private ladderPlaces(side: number): Station[] {
    const g = this.gate;
    return this.stations.filter((s) => (s.kind === 'wall' || s.kind === 'palisade') && this.sideOf(s.x, s.z) === side
      && s.y - this.arena.groundY(s.x, s.z) >= LADDER_MIN_RISE && !(g && dist(s.x, s.z, g.x, g.z) < 12));
  }

  /** The way round the place from one point outside it to another, clear of the walls. */
  private roundTheWalls(x0: number, z0: number, x1: number, z1: number): P2[] {
    let R = 0;
    for (const s of this.stations) R = Math.max(R, dist(s.x, s.z, this.cx, this.cz));
    R += 20;
    const a0 = Math.atan2(x0 - this.cx, z0 - this.cz), a1 = Math.atan2(x1 - this.cx, z1 - this.cz);
    let da = a1 - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const n = Math.floor(Math.abs(da) / 0.6), out: P2[] = [];
    for (let i = 1; i <= n; i++) { const a = a0 + (da * i) / (n + 1); out.push({ x: this.cx + Math.sin(a) * R, z: this.cz + Math.cos(a) * R }); }
    return out;
  }

  /** The commander sends the ladders to a side: every one still carried, and those that stand with nobody on them. */
  ladderSide(side: number): { ok: boolean; reason?: string } {
    const places = this.ladderPlaces(side);
    if (!places.length) return { ok: false, reason: 'No ladder can be set there' };
    const works = this.works.filter((w) => w.kind === 'ladder' && w.state !== 'broken' && !w.climber && !w.playerBusy && !(w.station && this.sideOf(w.station.x, w.station.z) === side));
    if (!works.length) return { ok: false, reason: this.works.some((w) => w.kind === 'ladder' && w.state !== 'broken') ? 'The ladders are there already, or men are on them' : 'You have no ladders' };
    // the emptiest stretch of it, well apart from one another
    const near = (s: Station): number => this.stations.filter((q) => q.holder?.active && dist(q.x, q.z, s.x, s.z) < 12).length;
    places.sort((p, q) => near(p) - near(q) || dist(p.x, p.z, works[0].x, works[0].z) - dist(q.x, q.z, works[0].x, works[0].z));
    const taken: Station[] = this.works.filter((w) => w.kind === 'ladder' && !works.includes(w) && w.station).map((w) => w.station!);
    let sent = 0;
    for (const w of works) {
      const st = places.find((s) => !taken.some((o) => dist(o.x, o.z, s.x, s.z) < 8));
      if (!st) break;
      taken.push(st);
      const ox = Math.sin(st.yaw), oz = Math.cos(st.yaw);
      w.station = st;
      w.footX = st.x + ox * 2.6; w.footZ = st.z + oz * 2.6;
      w.goalX = w.footX; w.goalZ = w.footZ;
      w.yaw = Math.atan2(-ox, -oz);
      w.length = Math.max(4, st.y - this.arena.groundY(w.footX, w.footZ) + 1.1);
      w.phase = 'carry';
      w.queue.length = 0;
      w.way = this.roundTheWalls(w.x, w.z, w.footX, w.footZ);
      sent++;
    }
    this.ladderSites = taken;
    return sent ? { ok: true } : { ok: false, reason: 'There is no room for more ladders there' };
  }

  // ---- what the player's verbs ask ----

  ramNear(x: number, z: number, within: number): Work | null {
    let best: Work | null = null, bd = within;
    for (const w of this.works) {
      if (w.kind !== 'ram' || w.state === 'broken' || w.phase === 'idle' || w.phase === 'back') continue;
      const d = dist(x, z, w.x, w.z);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }

  ladderNear(x: number, z: number, within: number): Work | null {
    let best: Work | null = null, bd = within;
    for (const w of this.works) {
      if (w.kind !== 'ladder' || w.phase !== 'up' || w.playerBusy) continue;
      const d = dist(x, z, w.footX, w.footZ);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }

  stationNear(x: number, z: number, within: number): Station | null {
    let best: Station | null = null, bd = within;
    for (const s of this.stations) {
      if (s.holder && s.holder.active) continue;
      const d = dist(x, z, s.inx, s.inz);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  workById(id: number): Work | null { return this.works.find((w) => w.id === id) ?? null; }
  stationById(id: number): Station | null { return this.stations.find((s) => s.id === id) ?? null; }

  /** The siege works as draw items (objects reused). */
  draws(): readonly SiegeWorkDrawItem[] {
    const out = this.draw;
    out.length = 0;
    for (const w of this.works) {
      let d = this.drawPool.get(w.id);
      if (!d) { d = { id: 4_000_000 + this.fight.id * 64 + w.id, kind: w.kind, x: 0, y: 0, z: 0, yaw: 0 }; this.drawPool.set(w.id, d); }
      d.x = w.x; d.y = w.y; d.z = w.z; d.yaw = w.yaw;
      if (w.kind === 'ladder') {
        d.length = w.length;
        // a ladder not yet planted is carried flat; one thrown off lies on the ground (drawn broken)
        d.state = w.phase === 'down' ? 'broken' : 'ok';
        // (and swung up from the shoulders when they are under the wall)
        d.pitch = w.phase === 'carry' ? 1.5 : Math.max(0, (d.pitch ?? 0) - 0.045);
        const k = d.pitch / 1.5;
        d.x -= Math.sin(w.yaw) * w.length * 0.5 * k; d.z -= Math.cos(w.yaw) * w.length * 0.5 * k; d.y += 1.3 * k;
      } else {
        d.swing = w.swing;
        d.state = w.state;
      }
      out.push(d);
    }
    return out;
  }

  /** The fight is over: nobody stays on the wall. */
  dispose(): void {
    for (const f of this.fight.sides.flatMap((s) => s.members)) {
      f.role = R.None; f.work = null; f.station = null; f.onWall = false; f.yFixed = false;
    }
    for (const st of this.stations) st.holder = null;
    if (this.events.gateHeld) this.holdGate(false);
    this.works.length = 0;
    this.draw.length = 0;
  }
}

const TMP: P2 = { x: 0, z: 0 };

const angle = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const turn = (a: number, b: number, by: number): number => a + clamp(angle(a, b), -by, by);

function rank(f: Fighter): number { return (f.gear.shield ? 100 : 0) + f.gear.worn * 2 + f.melee + (f.person?.rankTier ?? 0) * 3; }

/** A bad knock: a fall of some four metres (`k` 1), or worse. */
function shapeFall(a: Arena, f: Fighter, k = 1): import('./wounds').Shaped {
  const r = a.rng;
  const where = r.pick<import('../sim/wave3').HitLocation>(['arm_l', 'arm_r', 'leg_l', 'leg_r', 'torso']);
  const dmg = (10 + r.next() * 14) * k;
  return {
    location: where, kind: 'blunt', damage: dmg, severity: clamp(dmg / (f.maxHp * 0.9), 0, 1), bleeding: false, rate: 0,
    fracture: r.next() < 0.3 * k, mortal: false, stun: 0,
  };
}

/** Parameter t (0..1) at which the segment a→b first meets the box |x| ≤ hw, |z| ≤ hd (both in the box's frame), or −1. */
export function segmentBox(ax: number, az: number, bx: number, bz: number, hw: number, hd: number): number {
  const dx = bx - ax, dz = bz - az;
  let t0 = 0, t1 = 1;
  const slab = (p: number, d: number, h: number): boolean => {
    if (Math.abs(d) < 1e-9) return Math.abs(p) <= h;
    let u0 = (-h - p) / d, u1 = (h - p) / d;
    if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
    if (u0 > t0) t0 = u0;
    if (u1 < t1) t1 = u1;
    return t0 <= t1;
  };
  if (!slab(ax, dx, hw) || !slab(az, dz, hd)) return -1;
  return t0;
}

function setupTasks(setup: SiegeSetup): Record<number, number> | undefined { return setup.tasks; }
