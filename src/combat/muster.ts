// The muster before a storm (owner's report, Dec 24 2026; docs/WAR.md §From the camp to the wall). Nobody is set down before a gate: at first
// light the men are where they slept, by the fires and the tents. They say a prayer, tighten a strap, take up arms; they walk out rank by rank
// to the line before the gate, the ram is pushed up on one flank and the ladders carried to both; a captain says a few words; and when the
// line stands and the player is in his place in it, the trumpets sound and the storm begins. Those within man the wall and wait: it is out
// of bowshot. If the player goes at the wall by himself, or an arrow is loosed, it begins at once. While it lasts the storm's clocks stand still.
import { clamp, dist, hash3, type P2 } from '../core/math';
import type { SiegeSetup } from '../sim/military/war';
import type { AnimState } from '../core/view';
import type { Arena, Fight } from './arena';
import { S, type Fighter } from './fighter';
import type { SiegeScene, Work } from './scene';

/** Ranks of this many, this far apart. */
const PER_RANK = 10, GAP = 1.7;
/** How near his place the player must be to be in it. */
const IN_PLACE = 4.5;
/** Nearer the wall than this and he is no longer forming up. */
const TOO_NEAR = 36;
/** Not sooner than, not later than (s). */
const SOONEST = 24, LATEST = 100;
const SPEED = 2.6;

interface Slot { f: Fighter; x: number; z: number; yaw: number; go: number; prep: AnimState; there: boolean; way: P2[] | null; stuck: number; best: number }
interface Load { w: Work; x: number; z: number }

const PREP: readonly AnimState[] = ['pray', 'kneel', 'idle', 'drink', 'talk', 'idle', 'kneel', 'eat'];
const CAMP_WORDS: readonly string[] = ['Up! Up, and to your place!', 'Tighten that strap for me.', 'God keep us this day.', 'Leave the pot. We eat inside, or not at all.', 'Stay by me when it starts.'];
const LINE_WORDS: readonly string[] = ['Close up! Shoulder to shoulder!', 'Shields up when the arrows come. Not before.', 'Leave room for the ram!'];
const SPEECHES: ReadonlyArray<readonly string[]> = [
  ['You see that gate. It is oak and iron, and it will break.', 'Keep with the man beside you. Nobody goes back alone, and nobody goes in alone. Now: with me!'],
  ['They are cold, and hungry, and fewer than we are. They know it.', 'Shields over your heads to the wall, then up and over. Stand ready!'],
];

export class Muster {
  t = 0;
  over = false;
  /** The player's place in the front rank. */
  readonly place: { x: number; z: number; yaw: number };
  private readonly slots: Slot[] = [];
  private readonly by = new Map<Fighter, Slot>();
  private readonly loads: Load[] = [];
  private readonly captain: Fighter | null;
  private readonly player: Fighter | null;
  private hp = 0;
  private said = 0;
  private sayT = 3;
  private speechAt = -1;
  private formedNow = 0;
  private told = false;

  constructor(private readonly arena: Arena, private readonly scene: SiegeScene, private readonly fight: Fight, private readonly side: number,
    m: NonNullable<SiegeSetup['muster']>, face: number) {
    const men = fight.sides[side].members;
    const right = { x: Math.cos(face), z: -Math.sin(face) }, fwd = { x: Math.sin(face), z: Math.cos(face) };
    this.player = men.find((f) => f.isPlayer) ?? null;
    this.place = { x: m.line.x, z: m.line.z, yaw: face };
    fight.at = { x: m.line.x, z: m.line.z };
    const own = men.filter((f) => !f.isPlayer);
    this.captain = own.filter((f) => f.person && f.work === null).sort((p, q) => q.person!.rankTier - p.person!.rankTier || p.key - q.key)[0] ?? null;
    const at = m.at ?? {};
    let n = 0;
    const add = (f: Fighter, x: number, z: number, yaw: number, row: number): void => {
      const h = hash3(f.key, 91), camp = f.person ? at[f.personId] : undefined;
      let sx: number, sz: number;
      if (camp && dist(camp.x, camp.z, m.from.x, m.from.z) < 75) { sx = camp.x; sz = camp.z; }
      else if (m.march) {
        // still on the road: four abreast, behind one another
        const back = 4 + Math.floor(n / 4) * 1.7, lat = ((n % 4) - 1.5) * 1.6;
        sx = m.from.x - fwd.x * back + right.x * lat; sz = m.from.z - fwd.z * back + right.z * lat; n++;
      } else { const q = (h % 628) / 100, r = 8 + (h % 13); sx = m.from.x + Math.cos(q) * r; sz = m.from.z + Math.sin(q) * r; }
      scene.setDown(f, sx, sz, m.march ? face : ((h >> 4) % 628) / 100);
      const s: Slot = { f, x, z, yaw, go: m.march ? 0.5 + row * 0.6 : 5 + row * 1.5 + (h % 30) / 10, prep: PREP[h % PREP.length], there: false, way: null, stuck: 0, best: Infinity };
      this.slots.push(s); this.by.set(f, s);
    };
    // the ranks: the player's place is kept open in the middle of the first
    const line = own.filter((f) => f.work === null && f !== this.captain).sort((p, q) => heavy(q) - heavy(p) || p.key - q.key);
    line.forEach((f, i) => {
      const r = Math.floor(i / PER_RANK), k = i % PER_RANK;
      const lat = (k - (PER_RANK - 1) / 2) * GAP + (r === 0 ? (k < PER_RANK / 2 ? -0.6 : 0.6) : 0), back = r * GAP * 1.2;
      add(f, m.line.x + right.x * lat - fwd.x * back, m.line.z + right.z * lat - fwd.z * back, face, r);
    });
    if (this.captain) add(this.captain, m.line.x + fwd.x * 5.5 + right.x * 1.5, m.line.z + fwd.z * 5.5 + right.z * 1.5, face + Math.PI, 0);
    // the ram comes up on a flank, and the ladders on both
    const dx = m.from.x - m.line.x, dz = m.from.z - m.line.z, d = Math.hypot(dx, dz) || 1;
    let rams = 0, ladders = 0;
    for (const w of scene.works) {
      if (w.kind !== 'ram' && w.kind !== 'ladder') continue;
      const ram = w.kind === 'ram', i = ram ? rams++ : ladders++, s = i % 2 ? 1 : -1;
      const lat = ram ? s * 13 : s * (17.5 + Math.floor(i / 2) * 3.2);
      const l: Load = { w, x: m.line.x + right.x * lat, z: m.line.z + right.z * lat };
      const back = Math.min(d * 0.7, ram ? 26 : 40);
      w.x = l.x + (dx / d) * back; w.z = l.z + (dz / d) * back; w.y = arena.groundY(w.x, w.z); w.yaw = face;
      this.loads.push(l);
      for (const c of w.crew) add(c, NaN, NaN, face, 0);
    }
    this.hp = this.player?.person?.health.hp ?? 1;
  }

  /** For the HUD: his place, whether he is in it, and how much of the host is. */
  status(): { x: number; z: number; there: boolean; formed: number } {
    return { x: this.place.x, z: this.place.z, there: this.inPlace(), formed: this.formedNow };
  }

  private inPlace(): boolean { const p = this.player; return !p || dist(p.x, p.z, this.place.x, this.place.z) < IN_PLACE; }

  step(dt: number): void {
    if (this.over) return;
    this.t += dt;
    this.fight.quiet = 0;
    for (const l of this.loads) {
      const near = l.w.crew.filter((f) => f.active && dist(f.x, f.z, l.w.x, l.w.z) < 7).length;
      const dx = l.x - l.w.x, dz = l.z - l.w.z, d = Math.hypot(dx, dz);
      if (d < 0.1 || near < 2) continue;
      const step = Math.min(d, (l.w.kind === 'ram' ? 1.15 : 1.9) * clamp(near / 4, 0.6, 1) * dt);
      l.w.x += (dx / d) * step; l.w.z += (dz / d) * step; l.w.y = this.arena.groundY(l.w.x, l.w.z);
    }
    const line = this.slots.filter((s) => s.f.active);
    this.formedNow = line.length ? line.filter((s) => s.there).length / line.length : 1;
    this.words(dt);
    if (this.inPlace() && !this.told && this.player) {
      this.told = true;
      this.arena.env.notify('info', 'You are in your place. Hold here until the trumpets sound.', this.player.personId);
    }
    if (this.provoked()) { this.sound('They have seen you! The trumpets sound, and the host comes on behind you.'); return; }
    const spoken = !this.captain?.active || (this.speechAt >= 0 && this.t > this.speechAt + 9.5);
    if ((this.t > SOONEST && this.formedNow >= 0.8 && spoken && this.inPlace()) || this.t > LATEST) this.sound(this.inPlace() ? 'The trumpets sound! Go in!' : 'The trumpets sound! The host goes in.');
  }

  private words(dt: number): void {
    const say = (f: Fighter, text: string, s = 4): void => { if (f.person) this.arena.env.zone?.say(f.personId, text, s); };
    const cap = this.captain;
    if (this.speechAt < 0 && cap?.active && this.by.get(cap)!.there && (this.formedNow > 0.55 || this.t > 45) && (this.inPlace() || this.t > 60)) { this.speechAt = this.t; this.said = 100; }
    if (this.speechAt >= 0 && cap) {
      const lines = SPEECHES[this.fight.id % SPEECHES.length], k = this.said - 100;
      if (k < lines.length && this.t > this.speechAt + k * 4.8) { say(cap, lines[k], 4.6); this.said++; }
      return;
    }
    this.sayT -= dt;
    if (this.sayT > 0 || this.said >= 5) return;
    this.sayT = 7;
    const p = this.player;
    const list = this.t < 14 ? CAMP_WORDS : LINE_WORDS;
    // somebody near enough to be heard
    const who = p ? this.slots.filter((s) => s.f.active && dist(s.f.x, s.f.z, p.x, p.z) < 14).sort((a, b) => dist(a.f.x, a.f.z, p.x, p.z) - dist(b.f.x, b.f.z, p.x, p.z))[0] : undefined;
    if (who) { say(who.f, list[(this.said + this.fight.id) % list.length]); this.said++; }
  }

  /** The player is at the wall already, or blood has been drawn. */
  private provoked(): boolean {
    const p = this.player;
    if (!p) return false;
    const g = this.scene.stage(0);
    if (dist(p.x, p.z, g.x, g.z) < TOO_NEAR && dist(p.x, p.z, g.x, g.z) < dist(this.place.x, this.place.z, g.x, g.z) - 8) return true;
    if ((p.person?.health.hp ?? 1) < this.hp - 0.01) return true;
    return this.fight.sides[1 - this.side].members.some((f) => f.hitsTaken > 0 || f.st === S.Dead);
  }

  private sound(text: string): void {
    this.over = true;
    for (const s of this.slots) { s.f.wantSpeed = 0; s.f.anim = 'idle'; s.f.think = 0; }
    this.fight.t = 0; this.fight.quiet = 0;
    this.arena.env.notify('danger', text, this.player?.personId);
    this.arena.env.ctx.events.emit('stormBegun', { settlement: this.scene.settlement });
  }

  /** What this man does while the host forms up. Those within the walls stand to. */
  direct(f: Fighter): void {
    f.target = null;
    const s = this.by.get(f);
    if (!s) { f.wantSpeed = 0; if (f.anim === 'walk' || f.anim === 'run') f.anim = 'idle'; return; }
    if (this.t < s.go) { f.wantSpeed = 0; f.anim = s.prep; return; }
    let tx = s.x, tz = s.z, yaw = s.yaw, push = false;
    const w = f.work;
    if (w && this.loads.some((l) => l.w === w)) {
      if (w.kind === 'ram') this.scene.ramSlot(f, w, P); else this.scene.bearerSlot(f, w, P);
      tx = P.x; tz = P.z; yaw = w.yaw; push = dist(f.x, f.z, tx, tz) < 1.6;
      s.there = this.loads.some((l) => l.w === w && dist(l.x, l.z, w.x, w.z) < 0.3);
    }
    const d = dist(f.x, f.z, tx, tz);
    if (d < 0.35 || (d < 0.7 && s.there)) {
      f.wantSpeed = 0; f.wantYaw = yaw; f.anim = 'idle';
      if (!w) s.there = true;
      return;
    }
    // straight there; a man brought up short by a tent or a hedge looks for the way round
    const nav = this.arena.nav;
    if (d < s.best - 0.4) { s.best = d; s.stuck = this.t; }
    else if (!push && !s.way && this.t - Math.max(s.stuck, s.go) > 1.6 && nav && !w) { s.way = nav.findPath({ x: f.x, z: f.z }, { x: tx, z: tz }) ?? []; s.stuck = this.t + 6; }
    let gx = tx, gz = tz;
    if (s.way?.length) { while (s.way.length && dist(f.x, f.z, s.way[0].x, s.way[0].z) < 1) s.way.shift(); if (s.way.length) { gx = s.way[0].x; gz = s.way[0].z; } }
    const dx = gx - f.x, dz = gz - f.z, l = Math.hypot(dx, dz) || 1;
    f.wantX = dx / l; f.wantZ = dz / l;
    // (those who set out last step out)
    f.wantSpeed = push ? clamp(d * 2, 0.4, 2) : clamp(d * 1.6, 0.5, d > 45 && this.t > 30 ? 3.4 : SPEED);
    f.wantYaw = push ? yaw : Math.atan2(dx, dz);
    f.anim = push ? (w?.kind === 'ram' ? 'push' : 'carry_walk') : f.wantSpeed > 2.9 ? 'run' : 'walk';
  }
}

const P: P2 = { x: 0, z: 0 };
/** The heavy men stand in front, the bowmen behind them. */
const heavy = (f: Fighter): number => (f.gear.ranged && f.preferRanged ? -50 : 0) + (f.gear.shield ? 3 : 0) + (f.person?.rankTier ?? 0);
