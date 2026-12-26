// Throwing engines at a storm (docs/WAR.md §Engines): the besiegers' behind their camp, and those of a rich city on the open ground within
// its walls. An engine wants a crew: three haul and lay it, and when they are down it stands idle until others take it up. It throws at what
// is worth a stone: the walls, the thick of the enemy, the ram at the gate, the engine that throws back. A stone weighs as much as a boy:
// whoever it comes down on is dead under it, those beside him are thrown down. It is seen coming, and a man who looks up can get away.
import { clamp, dist, hash3 } from '../core/math';
import type { Arena, Fight } from './arena';
import { R, S, type Fighter } from './fighter';
import type { Shot } from './projectiles';
import type { SiegeWorkDrawItem } from '../core/view';
import type { SiegeScene, Work } from './scene';

export type EngineAim = 'wall' | 'men' | 'engine' | 'gate';

/** Men who serve one engine; without a single one it does not throw. */
export const ENGINE_CREW = 3;
/** Seconds between two throws with a full crew (a short crew is slower). */
const PERIOD = 15;
/** The angle the stones leave at: high, over the walls and the heads of one's own (rad). */
const LOFT = 0.86;
/** How far it throws, and how near it can (m). */
export const ENGINE_REACH: readonly [number, number] = [24, 175];
/** Dead under it; thrown down and broken beside it (m). */
export const CRUSH = 1.45, SHOCK = 3.4;

/** What the engines need to know of the ground they work on: a storm's, or an open field's. */
type EngineGround = Pick<SiegeScene, 'attackerSide' | 'works' | 'clock' | 'wallMark' | 'gateIntegrity' | 'stage'>;

export class Engines {
  /** Stones thrown, and men killed by them (tests, the chronicle). */
  thrown = 0;
  crushed = 0;
  constructor(private readonly arena: Arena, private readonly fight: Fight, private readonly sc: EngineGround) {}

  /** Whose it is: a side of the fight. */
  sideOf(w: Work): number { return w.own ?? this.sc.attackerSide; }
  list(side?: number): Work[] { return this.sc.works.filter((w) => (w.kind === 'trebuchet' || w.kind === 'mangonel') && w.state !== 'broken' && (side === undefined || this.sideOf(w) === side)); }
  near(x: number, z: number, side: number, r = 5): Work | null {
    let best: Work | null = null, bd = r;
    for (const w of this.list(side)) { const d = dist(w.x, w.z, x, z); if (d < bd) { bd = d; best = w; } }
    return best;
  }
  private hands(w: Work): number { let n = w.playerBusy ? 2 : 0; for (const f of w.crew) if (f.active && dist(f.x, f.z, w.x, w.z) < 5) n++; return n; }

  step(w: Work, dt: number): boolean {
    if (w.phase === 'batter') {
      // the arm swings through, then settles
      w.swing += dt / 2.2;
      if (w.swing >= 1) { w.swing = 0; w.phase = 'idle'; }
      return true;
    }
    const n = this.hands(w);
    // (nobody to serve it: it stands; with him at the lever it is his to loose)
    if (!n) return false;
    w.cool -= dt * clamp(n / ENGINE_CREW, 0.45, 1.15);
    if (w.cool > 0 || w.playerBusy) return true;
    const side = this.sideOf(w), k = hash3(w.id, Math.floor(this.sc.clock()), 3) % 10;
    const want: EngineAim[] = side === this.sc.attackerSide ? (k < 6 ? ['wall', 'men', 'engine'] : k < 9 ? ['men', 'wall'] : ['engine', 'wall', 'men']) : k < 7 ? ['men', 'engine'] : ['engine', 'men'];
    for (const a of want) if (this.loose(w, a)) return true;
    w.cool = 6;
    return false;
  }

  /** Where a throw of this kind would go now, or null when there is nothing of the kind in reach. */
  mark(w: Work, aim: EngineAim): { x: number; y: number; z: number } | null {
    const a = this.arena, side = this.sideOf(w), t = Math.floor(this.sc.clock());
    const inReach = (x: number, z: number): boolean => { const d = dist(x, z, w.x, w.z); return d >= ENGINE_REACH[0] && d <= ENGINE_REACH[1]; };
    if (aim === 'wall') return this.sc.wallMark(w.x, w.z, hash3(w.id, t, 5));
    if (aim === 'gate') { const g = this.sc.gateIntegrity() > 0 ? this.sc.stage(0.5) : null; return g && inReach(g.x, g.z) ? { x: g.x, z: g.z, y: a.groundY(g.x, g.z) + 2.5 } : null; }
    if (aim === 'engine') {
      const e = this.list().filter((q) => this.sideOf(q) !== side && inReach(q.x, q.z)).sort((p, q) => dist(p.x, p.z, w.x, w.z) - dist(q.x, q.z, w.x, w.z))[0];
      return e ? { x: e.x, z: e.z, y: e.y + 0.6 } : null;
    }
    // the thick of them: where most stand within three steps of one another, and none of one's own near
    let best: Fighter | null = null, bs = 1.5;
    for (let s = 0; s < this.fight.sides.length; s++) {
      if (s === side) continue;
      const men = this.fight.sides[s].members;
      const stride = Math.max(1, Math.floor(men.length / 24));
      for (let i = t % stride; i < men.length; i += stride) {
        const f = men[i];
        if (!f.active || !inReach(f.x, f.z)) continue;
        let v = 0;
        for (const m of men) if (m.active && dist(m.x, m.z, f.x, f.z) < 4) v++;
        for (const m of this.fight.sides[side].members) if (m.active && dist(m.x, m.z, f.x, f.z) < 7) v -= 2;
        if (v > bs) { bs = v; best = f; }
      }
    }
    if (!best) return null;
    // (they are walking: it is laid a little before them)
    return { x: best.x + best.wantX * best.speed * 1.6, z: best.z + best.wantZ * best.speed * 1.6, y: best.y + 0.4 };
  }

  /** Throws a stone. `by` lays it himself: his eye is better than the crew's. */
  loose(w: Work, aim: EngineAim, by: Fighter | null = null): boolean {
    const m = this.mark(w, aim);
    if (!m) return false;
    const a = this.arena, rng = a.rng;
    const oy = w.y + 4.5, d0 = dist(m.x, m.z, w.x, w.z), miss = aim === 'wall' ? 1.4 : (by ? 1.8 : 4.2) * clamp(d0 / 90, 0.6, 1.5);
    const b = rng.next() * Math.PI * 2, r = miss * Math.sqrt(rng.next());
    const tx = m.x + Math.sin(b) * r, tz = m.z + Math.cos(b) * r, dx = tx - w.x, dz = tz - w.z, d = Math.max(8, Math.hypot(dx, dz));
    const speed = loftSpeed(d, m.y - oy, LOFT), yaw = Math.atan2(dx, dz), c = Math.cos(LOFT);
    a.env.proj.launch({
      kind: 'stone', x: w.x, y: oy, z: w.z, vx: Math.sin(yaw) * c * speed, vy: Math.sin(LOFT) * speed, vz: Math.cos(yaw) * c * speed,
      shooter: by ? by.key : -1, side: this.sideOf(w), fight: this.fight.id, dmg: 0, ap: 0, weapon: 'stone', range: 400, noDrag: true,
    });
    this.thrown++;
    w.yaw = yaw; w.phase = 'batter'; w.swing = 0;
    w.cool = PERIOD * (0.85 + rng.next() * 0.35);
    a.env.ctx.events?.emit('noise', { sfx: 'creak', x: w.x, z: w.z, gain: 0.5, reach: 120 });
    this.fight.quiet = 0;
    const p = a.player;
    if (p && p.active && p.fight === this.fight.id && p.side !== this.sideOf(w) && dist(p.x, p.z, tx, tz) < 9) a.env.notify('danger', 'A stone is coming down on you. Move!', p.personId);
    return true;
  }

  /** It has come down: who was under it, who beside it, and the engine or the ram it was thrown at. */
  land(s: Shot): void {
    const a = this.arena, x = s.x, z = s.z;
    const gy = a.groundY(x, z);
    a.env.fx.add('impact', x, gy + 0.3, z, 3);
    a.env.fx.add('dust', x, gy + 0.5, z, 2.6);
    a.env.fx.add('clods', x, gy + 0.2, z, 2);
    const by = s.shooter >= 0 ? this.fight.sides[s.side]?.members.find((f) => f.key === s.shooter) ?? null : null;
    for (const side of this.fight.sides) for (const f of side.members) {
      if (!f.active || Math.abs(f.y - s.y) > 3.5) continue;
      const d = dist(f.x, f.z, x, z);
      if (d > SHOCK) continue;
      if (f.person) {
        if (d < CRUSH) {
          // (the player is not killed outright by what he could not help: it takes the most of what he has)
          const all = f.isPlayer ? 0.62 * f.maxHp : f.maxHp * 4;
          a.env.fx.add('blood', f.x, f.y + 0.6, f.z, 1.6);
          a.env.book.inflict(f.person, { location: 'torso', kind: 'blunt', damage: all, severity: 1, bleeding: false, rate: 0, fracture: true, mortal: !f.isPlayer, stun: 2 }, 'a stone from an engine', 'battle');
          if (f.person.death) { a.markDead(f, by); this.crushed++; }
        } else {
          const k = 1 - (d - CRUSH) / (SHOCK - CRUSH), dmg = (8 + a.rng.next() * 16) * (0.4 + k);
          a.env.book.inflict(f.person, { location: a.rng.next() < 0.5 ? 'leg_l' : 'arm_r', kind: 'blunt', damage: dmg, severity: clamp(dmg / f.maxHp, 0, 1), bleeding: false, rate: 0, fracture: a.rng.next() < 0.35 * k, mortal: false, stun: 0 }, 'a stone from an engine', 'battle');
          if (f.person.death) a.markDead(f, by);
        }
      }
      if (f.active && f.st !== S.Dead && !f.onWall) a.knockDown(f, d < CRUSH ? 3 : 1.6);
      if (f.isPlayer && f.active) a.number(f, Math.round(d < CRUSH ? 0.62 * f.maxHp : 10), 'hurt');
    }
    // what stands there of the enemy's: an engine is broken by one that meets it, a ram's roof by most
    for (const w of this.sc.works) {
      if (w.kind === 'ladder' || w.state === 'broken' || (w.own ?? this.sc.attackerSide) === s.side || dist(w.x, w.z, x, z) > (w.kind === 'ram' ? 2.4 : 2.9)) continue;
      this.wreck(w);
      this.tell(s.side, w.kind === 'ram' ? 'The stone goes through their ram!' : 'That broke their engine!', w.kind === 'ram' ? 'A stone has smashed the ram!' : 'Our engine is smashed!');
    }
  }

  /** Out of the fight: splinters, and its crew are foot again. */
  wreck(w: Work): void {
    w.state = 'broken'; w.swing = 0; w.playerBusy = false;
    for (const f of w.crew) if (f.work === w) { f.role = R.None; f.work = null; }
    w.crew = [];
    this.arena.env.fx.add('chips', w.x, w.y + 1.2, w.z, 2.5);
  }

  private tell(side: number, mine: string, theirs: string): void {
    const p = this.arena.player;
    if (p && p.fight === this.fight.id) this.arena.env.notify(p.side === side ? 'gain' : 'warn', p.side === side ? mine : theirs, p.personId);
  }

  /** The crews are made up from men who have nothing else to do and are not needed on the walls. */
  assign(): void {
    for (const w of this.list()) {
      w.crew = w.crew.filter((f) => f.active && f.work === w);
      if (w.crew.length >= ENGINE_CREW) continue;
      const men = this.fight.sides[this.sideOf(w)].members.filter((f) => f.active && !f.isPlayer && f.role === R.None && !f.mounted && !f.onWall && f.work === null)
        .sort((p, q) => dist(p.x, p.z, w.x, w.z) - dist(q.x, q.z, w.x, w.z));
      for (const f of men.slice(0, ENGINE_CREW - w.crew.length)) {
        if (dist(f.x, f.z, w.x, w.z) > 60) break;
        f.role = R.Engine; f.work = w; w.crew.push(f);
      }
    }
  }

  /** A man of the crew: at his place by the engine, hauling; he turns on whoever comes at him. */
  crewStep(f: Fighter): boolean {
    const w = f.work;
    if (!w || w.state === 'broken') { f.role = R.None; f.work = null; return false; }
    const e = this.arena.nearestEnemy(f, this.fight);
    if (e && !e.onWall && dist(f.x, f.z, e.x, e.z) < 4) { f.target = e; return false; }
    const i = Math.max(0, w.crew.indexOf(f)), a = w.yaw + Math.PI + (i - 1) * 0.75;
    const x = w.x + Math.sin(a) * 2.9, z = w.z + Math.cos(a) * 2.9, dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz);
    if (d > 0.6) { f.wantX = dx / d; f.wantZ = dz / d; f.wantSpeed = d > 5 ? 3 : 1.4; f.wantYaw = Math.atan2(dx, dz); f.anim = d > 5 ? 'run' : 'walk'; return true; }
    f.wantSpeed = 0; f.wantYaw = Math.atan2(w.x - f.x, w.z - f.z);
    f.anim = w.phase === 'batter' ? 'idle' : 'work_lift';
    return true;
  }
}

/** Engines in a battle in the open, without walls or gates: the same crews and stones. */
export class FieldGround {
  readonly attackerSide = 0;
  readonly works: Work[] = [];
  readonly engines: Engines;
  private readonly pool: SiegeWorkDrawItem[] = [];
  private lookT = 0;

  constructor(private readonly arena: Arena, private readonly fight: Fight, list: ReadonlyArray<{ side: number; x: number; z: number; kind?: 'trebuchet' | 'mangonel' }>) {
    this.engines = new Engines(arena, fight, this);
    list.forEach((e, i) => {
      const yaw = Math.atan2(fight.at.x - e.x, fight.at.z - e.z);
      this.works.push({
        id: i + 1, kind: e.kind ?? (i % 2 ? 'trebuchet' : 'mangonel'), x: e.x, y: arena.groundY(e.x, e.z), z: e.z, yaw, length: 0, swing: 0, state: 'ok', phase: 'idle', crew: [],
        goalX: e.x, goalZ: e.z, station: null, queue: [], climber: null, climbT: 0, cool: 5 + i * 3, landed: 0, footX: e.x, footZ: e.z, own: e.side,
      });
      this.pool.push({ id: 4_000_000 + fight.id * 64 + i + 1, kind: this.works[i].kind as 'trebuchet', x: e.x, y: this.works[i].y, z: e.z, yaw });
    });
    this.engines.assign();
  }
  clock(): number { return this.fight.t; }
  wallMark(): null { return null; }
  gateIntegrity(): number { return 0; }
  stage(): { x: number; z: number } { return this.fight.at; }
  step(dt: number): void {
    if ((this.lookT -= dt) <= 0) { this.lookT = 1.5; this.engines.assign(); }
    for (const w of this.works) if (w.state !== 'broken') this.engines.step(w, dt);
  }
  landed(s: Shot): void {
    this.engines.land(s);
    this.arena.env.ctx.events?.emit('noise', { sfx: 'crash', x: s.x, z: s.z, gain: 0.6, reach: 170, pitch: 1.25 });
  }
  draws(): readonly SiegeWorkDrawItem[] {
    this.works.forEach((w, i) => { const d = this.pool[i]; d.yaw = w.yaw; d.swing = w.swing; d.state = w.state; });
    return this.pool;
  }
}

/** How fast a stone leaves to come down `d` metres off and `dy` higher, thrown at the angle `loft`. */
export function loftSpeed(d: number, dy: number, loft: number): number {
  const c = Math.cos(loft), h = d * Math.tan(loft) - dy;
  return Math.sqrt((9.81 * d * d) / (2 * c * c * Math.max(0.5, h)));
}
