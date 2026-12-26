// Arrows and bolts in flight (simulated per sub-step) and the ones left standing in the ground. The arena
// tests them against bodies; this file owns the flight, the landing and the draw items.
import type { ProjectileDrawItem } from '../core/view';
import type { StrawButt } from '../sim/wave3';

const GRAVITY = 9.81;
const MAX_FLIGHT = 4.5;
const MAX_STUCK = 90;
/** Arrows in the ground are picked clean after this long (s). */
const STUCK_LIFE = 150;
const BODY_STUCK_LIFE = 25;
/** A burning arrow in the ground burns out (s). */
const FIRE_LIFE = 9;

export interface Shot {
  id: number;
  kind: 'arrow' | 'bolt' | 'stone';
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Fighter key of the shooter (not hit in the first instants). */
  shooter: number;
  /** Faction side of the shooter (no friendly fire between members of a side unless it is in the way). */
  side: number;
  fight: number;
  dmg: number;
  ap: number;
  weapon: string;
  age: number;
  stuck: boolean;
  stuckAge: number;
  inBody: boolean;
  /** Where it left the string (range falloff). */
  x0: number; z0: number;
  range: number;
  /** A stone from an engine: heavy enough that the air does not slow it. */
  noDrag?: boolean;
  /** Loosed at game by someone out hunting: it is looking for a beast, and goes by the people. */
  hunt?: boolean;
  /** Its head burns: whom it finds goes on burning, and thatch it lands on may catch. */
  fire?: boolean;
  /** Loosed at a straw target: it goes by whoever crosses the ground. The target it stands in (0: none), and how far right of and above
   *  the middle it met it, or passed it, as the shooter sees it (m). */
  straw?: boolean;
  butt?: number;
  butt_u?: number;
  butt_v?: number;
}

/** What the air takes of an arrow's pace in a step. */
function dragOf(speed: number, dt: number): number { return 1 - Math.min(0.5, 0.0009 * speed * dt * 3); }

export class Projectiles {
  readonly flying: Shot[] = [];
  readonly landed: Shot[] = [];
  /** Called when a stone from an engine comes down (the storm's walls take the blow). */
  onLand: ((s: Shot) => void) | null = null;
  /** Called when a burning arrow comes down anywhere but in a body. */
  onFire: ((s: Shot) => void) | null = null;
  /** The straw targets that stand somewhere just now (sim/hero/butts.ts), and who hears of each arrow that comes down meanwhile. */
  butts: readonly StrawButt[] = [];
  onStraw: ((s: Shot) => void) | null = null;
  /** What else stands to be shot at (dummies.ts): stops the arrow in it. */
  meets: ((s: Shot, x0: number, y0: number, z0: number) => boolean) | null = null;
  private seq = 1;
  private readonly drawPool = new Map<number, ProjectileDrawItem>();
  private readonly viewList: ProjectileDrawItem[] = [];

  launch(s: Omit<Shot, 'id' | 'age' | 'stuck' | 'stuckAge' | 'inBody' | 'x0' | 'z0'>): Shot {
    const shot: Shot = { ...s, id: this.seq++, age: 0, stuck: false, stuckAge: 0, inBody: false, x0: s.x, z0: s.z };
    this.flying.push(shot);
    return shot;
  }

  /** Advances the shots one step; `test` may stop one (return true) after recording the hit itself. */
  step(dt: number, groundY: (x: number, z: number) => number, blocked: ((x: number, y: number, z: number) => boolean) | null,
    test: (s: Shot, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => boolean): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const s = this.flying[i];
      s.age += dt;
      const x0 = s.x, y0 = s.y, z0 = s.z;
      // a little drag: a long shot arrives slower than it left
      const sp = Math.hypot(s.vx, s.vy, s.vz);
      const drag = s.noDrag ? 1 : dragOf(sp, dt);
      s.vx *= drag; s.vz *= drag; s.vy = s.vy * drag - GRAVITY * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (test(s, x0, y0, z0, s.x, s.y, s.z)) { this.land(i, true); continue; }
      if (this.butts.length && s.kind !== 'stone' && this.meetsStraw(s, x0, y0, z0)) { this.land(i, false); continue; }
      if (this.meets && s.kind !== 'stone' && this.meets(s, x0, y0, z0)) { this.land(i, false); continue; }
      const gy = groundY(s.x, s.z);
      if (s.y <= gy + 0.02) { s.y = gy + 0.03; this.land(i, false); continue; }
      if (blocked && s.y < gy + 4 && blocked(s.x, s.y, s.z)) { this.land(i, false); continue; }
      if (s.age > (s.kind === 'stone' ? MAX_FLIGHT * 2.2 : MAX_FLIGHT)) this.flying.splice(i, 1);
    }
    for (let i = this.landed.length - 1; i >= 0; i--) {
      const s = this.landed[i];
      s.stuckAge += dt;
      if (s.stuckAge > (s.inBody ? BODY_STUCK_LIFE : STUCK_LIFE)) { this.drawPool.delete(s.id); this.landed.splice(i, 1); }
    }
  }

  /** Does this step of its flight go into the straw of a target? Where it passes one it is kept in mind how wide it went. */
  private meetsStraw(s: Shot, x0: number, y0: number, z0: number): boolean {
    for (const b of this.butts) {
      const nx = Math.sin(b.yaw), nz = Math.cos(b.yaw);
      const d0 = (x0 - b.x) * nx + (z0 - b.z) * nz, d1 = (s.x - b.x) * nx + (s.z - b.z) * nz;
      if (d0 <= 0 || d1 > 0) continue; // it comes from before the face, and goes through it
      const t = d0 / (d0 - d1);
      const px = x0 + (s.x - x0) * t, py = y0 + (s.y - y0) * t, pz = z0 + (s.z - z0) * t;
      // (the shooter looks at the face: what is right for him is the other hand of the target's own)
      const u = (px - b.x) * nz - (pz - b.z) * nx, v = py - b.y;
      if (s.butt_u === undefined || Math.abs(u) < Math.abs(s.butt_u)) { s.butt_u = u; s.butt_v = v; }
      if (u * u + v * v > b.r * b.r) continue;
      const len = Math.hypot(s.vx, s.vy, s.vz) || 1;
      s.x = px + (s.vx / len) * 0.06; s.y = py + (s.vy / len) * 0.06; s.z = pz + (s.vz / len) * 0.06;
      s.butt = b.id; s.butt_u = u; s.butt_v = v;
      return true;
    }
    return false;
  }

  /** Sets the straw up (the arrows that stood in a target which is moved or taken away are pulled out). */
  setButts(list: readonly StrawButt[]): void {
    const same = (a: StrawButt): boolean => list.some((b) => b.id === a.id && Math.hypot(a.x - b.x, a.z - b.z) < 0.05);
    const gone = new Set(this.butts.filter((b) => !same(b)).map((b) => b.id));
    this.butts = list;
    if (gone.size) this.pull((id) => gone.has(id));
  }
  /** Pulls the arrows out of the straw. */
  pull(from: (butt: number) => boolean = () => true): void {
    for (let i = this.landed.length - 1; i >= 0; i--) {
      const s = this.landed[i];
      if (s.butt && from(s.butt)) { this.drawPool.delete(s.id); this.landed.splice(i, 1); }
    }
  }

  /** Takes up the arrows and bolts that lie or stand within reach of a man's feet: how many of each. Those shot at a match's straw stay. */
  gather(x: number, y: number, z: number, reach: number): { arrow: number; bolt: number } | null {
    let got: { arrow: number; bolt: number } | null = null;
    for (let i = this.landed.length - 1; i >= 0; i--) {
      const s = this.landed[i];
      if (s.straw || s.kind === 'stone' || s.fire || s.stuckAge < 0.6 || Math.hypot(s.x - x, s.z - z) > reach || s.y < y - 0.8 || s.y > y + 2.1) continue;
      got ??= { arrow: 0, bolt: 0 };
      got[s.kind === 'bolt' ? 'bolt' : 'arrow']++;
      this.drawPool.delete(s.id); this.landed.splice(i, 1);
    }
    return got;
  }

  /** Moves a flying shot to the ground list (hit a body or the earth). */
  land(index: number, inBody: boolean): void {
    const s = this.flying[index];
    this.flying.splice(index, 1);
    if (s.kind === 'stone') {
      // it lies where it fell, half in the ground
      this.onLand?.(s);
      s.stuck = true; s.stuckAge = 0; s.y += 0.06;
      this.landed.push(s);
      return;
    }
    if (s.fire && !inBody) this.onFire?.(s);
    s.stuck = true;
    s.inBody = inBody;
    s.stuckAge = 0;
    this.landed.push(s);
    if (this.landed.length > MAX_STUCK) {
      const gone = this.landed.shift();
      if (gone) this.drawPool.delete(gone.id);
    }
    if (this.butts.length) this.onStraw?.(s);
  }

  get count(): number { return this.flying.length; }

  view(): readonly ProjectileDrawItem[] {
    const list = this.viewList;
    list.length = 0;
    const push = (s: Shot): void => {
      let d = this.drawPool.get(s.id);
      if (!d) { d = { id: s.id, kind: s.kind, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, stuck: false }; this.drawPool.set(s.id, d); }
      d.x = s.x; d.y = s.y; d.z = s.z; d.vx = s.vx; d.vy = s.vy; d.vz = s.vz; d.stuck = s.stuck;
      d.fire = !!s.fire && s.stuckAge < (s.inBody ? 0.1 : FIRE_LIFE);
      list.push(d);
    };
    for (const s of this.flying) push(s);
    for (const s of this.landed) push(s);
    return list;
  }

  clear(): void { this.flying.length = 0; this.landed.length = 0; this.drawPool.clear(); }
}

/** Launch pitch (rad) for an arrow of `speed` to land at horizontal `dist` and height difference `dy` (low arc). */
export function ballisticPitch(dist: number, dy: number, speed: number): number {
  const g = GRAVITY, v2 = speed * speed;
  const disc = v2 * v2 - g * (g * dist * dist + 2 * dy * v2);
  if (disc < 0) return Math.PI / 4; // out of range: lob it
  return Math.atan2(v2 - Math.sqrt(disc), g * dist);
}

/**
 * The same, for somebody who knows his bow: allows for what the air takes on the way, by trying the shot in his head (a rival at the
 * butts, sim/hero/butts.ts, whose arrow has to go where the tale says it does).
 */
export function provenPitch(dist: number, dy: number, speed: number): number {
  let pitch = ballisticPitch(dist, dy, speed);
  for (let k = 0; k < 4; k++) {
    let x = 0, y = 0, vx = Math.cos(pitch) * speed, vy = Math.sin(pitch) * speed;
    const dt = 1 / 120;
    while (x < dist && vx > 1) {
      const drag = dragOf(Math.hypot(vx, vy), dt);
      vx *= drag; vy = vy * drag - GRAVITY * dt;
      const step = Math.min(1, (dist - x) / (vx * dt));
      x += vx * dt * step; y += vy * dt * step;
      if (step < 1) break;
    }
    pitch += Math.atan2(dy - y, dist);
  }
  return pitch;
}
