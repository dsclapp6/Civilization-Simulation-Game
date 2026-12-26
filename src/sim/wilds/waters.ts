// What lives in the water (docs/HERO.md §Swimming): shoals that drift and scatter from a swimmer, and the big ones — a pike in the
// rivers, a wels in the lakes, a shark in the sea — that come up out of the deep at one who stays long, circle, rush and bite. Made round
// the player and forgotten when he has gone, like the watch (watch.ts); nothing here is saved.
import type { SwimmerKind, SwimmerView } from '../../core/view';
import { angleDiff, clamp } from '../../core/math';
import { itemKey } from '../economy/types';
import type { Simulation } from '../sim';
import type { Wave3Deps } from '../wave3deps';

interface Fish { ox: number; oy: number; oz: number; size: number; ph: number }
interface Shoal { id: number; kind: SwimmerKind; x: number; y: number; z: number; yaw: number; turn: number; speed: number; fright: number; fish: Fish[]; sea: boolean }
export interface Hunter {
  id: number; kind: SwimmerKind; x: number; y: number; z: number; yaw: number; pitch: number; size: number; level: number; hp: number; max: number;
  state: 'come' | 'circle' | 'rush' | 'away' | 'dead' | 'gone'; t: number; side: number; rounds: number; beat: number;
}

const NEAR = 46, FAR = 75, SHOALS = 5;
const FRESH: readonly SwimmerKind[] = ['trout', 'perch', 'carp'];
export const HUNTER_NAMES: Partial<Record<SwimmerKind, string>> = { pike: 'great pike', wels: 'wels', shark: 'shark' };
/** Seconds in the water before anything takes notice, and how often it then comes (per second). */
const QUIET = 9, COMES = 1 / 40;
/** How far a swimmer's arm and blade reach (m). */
const REACH = 2.5;

/** What a bite costs, in points of health, and what the beast can take. */
export function biteOf(kind: SwimmerKind, level: number): number { return (kind === 'shark' ? 13 : kind === 'wels' ? 10 : 8) + 2.1 * level; }
export function hideOf(kind: SwimmerKind, level: number): number { return (kind === 'shark' ? 52 : kind === 'wels' ? 40 : 28) + 11 * level; }

export class Waters {
  private readonly shoals: Shoal[] = [];
  hunter: Hunter | null = null;
  private readonly out: SwimmerView[] = [];
  private seq = 1;
  private look = 0;
  private wait = 0;
  private armT = 0;
  private clock = 0;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly notify: (kind: 'info' | 'warn' | 'danger' | 'gain', text: string) => void) {}

  clear(): void { this.shoals.length = 0; this.hunter = null; }

  private water(x: number, z: number): { s: number; bed: number } | null {
    const w = this.sim.world, s = w.waterSurfaceAt(x, z);
    return s === null ? null : { s, bed: w.heightAt(x, z) };
  }

  step(dt: number): void {
    this.clock += dt;
    this.armT = Math.max(0, this.armT - dt);
    const b = this.deps.player?.body();
    if (!b) return;
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.8;
      for (let i = this.shoals.length - 1; i >= 0; i--) if (Math.hypot(this.shoals[i].x - b.x, this.shoals[i].z - b.z) > FAR) this.shoals.splice(i, 1);
      if (this.shoals.length < SHOALS) this.settle(b);
    }
    for (const s of this.shoals) this.drift(s, b, dt);
    this.hunt(b, dt);
  }

  /** A shoal somewhere in the water round about, where it is deep enough for one. */
  private settle(b: { x: number; z: number }): void {
    const rng = this.sim.rng('waters');
    for (let k = 0; k < 6; k++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(9, NEAR), x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r;
      const w = this.water(x, z);
      if (!w || w.s - w.bed < 1.1) continue;
      const sea = w.s < 0.5 && w.bed < 0 && this.sim.world.biomeAt(x, z) === 0;
      const kind = sea ? 'herring' : FRESH[Math.floor(rng.range(0, FRESH.length))];
      const n = kind === 'carp' ? rng.int(2, 4) : kind === 'herring' ? rng.int(8, 13) : rng.int(4, 8);
      const big = kind === 'carp' ? 0.62 : kind === 'trout' ? 0.42 : 0.28;
      const fish: Fish[] = [];
      for (let i = 0; i < n; i++) fish.push({ ox: rng.range(-1.4, 1.4), oy: rng.range(-0.3, 0.3), oz: rng.range(-1.9, 1.9), size: big * rng.range(0.75, 1.3), ph: rng.range(0, 6.28) });
      this.shoals.push({ id: this.seq++, kind, x, y: (w.s + w.bed) / 2, z, yaw: rng.range(-3.1, 3.1), turn: 0, speed: 0.5, fright: 0, fish, sea });
      return;
    }
  }

  private drift(s: Shoal, b: { x: number; y: number; z: number }, dt: number): void {
    const dx = s.x - b.x, dz = s.z - b.z, d = Math.hypot(dx, dz), wet = Math.abs(b.y - s.y) < 3;
    s.fright = Math.max(0, s.fright - dt);
    if (d < 3.2 && wet) { s.fright = 1.6; s.yaw += clamp(angleDiff(s.yaw, Math.atan2(dx, dz)), -9 * dt, 9 * dt); }
    else s.yaw += (Math.sin(this.clock * 0.23 + s.id * 2.1) * 0.35 + s.turn) * dt;
    s.speed += ((s.fright > 0 ? 3.4 : 0.55) - s.speed) * Math.min(1, dt * 4);
    const ax = s.x + Math.sin(s.yaw) * 2.6, az = s.z + Math.cos(s.yaw) * 2.6, w = this.water(ax, az);
    if (!w || w.s - w.bed < 0.9) { s.turn = s.turn || (s.id % 2 ? 1.7 : -1.7); if (s.fright <= 0) s.speed = Math.min(s.speed, 0.35); return; }
    s.turn = 0;
    s.x += Math.sin(s.yaw) * s.speed * dt; s.z += Math.cos(s.yaw) * s.speed * dt;
    const deep = w.s - w.bed, y = w.s - clamp(deep * (0.4 + 0.2 * Math.sin(this.clock * 0.17 + s.id)), 0.5, deep - 0.35);
    s.y += clamp(y - s.y, -0.6 * dt, 0.6 * dt);
  }

  private hunt(b: { x: number; y: number; z: number; swim?: { t: number; deep: number; surface: number; dive: boolean } | null }, dt: number): void {
    const h = this.hunter, sw = b.swim;
    if (!h) {
      if (!sw || sw.t < QUIET || sw.deep < 2.4) return;
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait = 1;
      if (this.sim.rng('waters').next() < COMES) this.rouse();
      return;
    }
    h.t += dt;
    if (h.state === 'dead') {
      const w = this.water(h.x, h.z);
      if (w) h.y += clamp(w.s - 0.15 - h.y, -dt, 0.5 * dt);
      h.beat = 0;
      if (h.t > 25) this.hunter = null;
      return;
    }
    // he is out of the water (or in the shallows): it turns away
    if (!sw && h.state !== 'gone') { h.state = 'gone'; h.t = 0; }
    const mx = b.x, mz = b.z, my = sw ? (sw.dive ? b.y + 1 : sw.surface - 0.75) : h.y - 1.5;
    const dx = mx - h.x, dz = mz - h.z, d = Math.hypot(dx, dz) || 1e-3;
    let way = Math.atan2(dx, dz), v = 2.4, up = my - h.y;
    switch (h.state) {
      case 'come': v = 4.2; if (d < 8) { h.state = 'circle'; h.t = 0; } break;
      case 'circle': {
        v = 3; way += h.side * clamp(1.57 - (d - 6.5) * 0.25, 0.7, 2.4); up -= 0.5;
        if (h.t > 3.2 + (h.rounds % 3)) { h.state = 'rush'; h.t = 0; }
        break;
      }
      case 'rush': {
        v = 6.4 + 0.1 * h.level;
        if (Math.hypot(d, up) < 1.35) {
          this.sim.services.combat?.hurt?.(this.sim.state.run.playerId, biteOf(h.kind, h.level) * this.sim.rng('waters').range(0.8, 1.2), `a ${HUNTER_NAMES[h.kind]}`);
          h.state = 'away'; h.t = 0; h.rounds++;
        } else if (h.t > 3.5) { h.state = 'away'; h.t = 0; }
        break;
      }
      case 'away': v = 4.6; way += Math.PI + h.side * 0.5; up = -0.8; if (h.t > 1.7) { h.state = h.rounds > 6 ? 'gone' : 'circle'; h.t = 0; h.side = -h.side; } break;
      case 'gone': v = 4; way += Math.PI; up = -1; if (h.t > 7 || d > 40) { this.hunter = null; this.wait = 30; return; } break;
    }
    h.yaw += clamp(angleDiff(h.yaw, way), -(h.state === 'rush' ? 4.2 : 3) * dt, (h.state === 'rush' ? 4.2 : 3) * dt);
    const nx = h.x + Math.sin(h.yaw) * v * dt, nz = h.z + Math.cos(h.yaw) * v * dt, w = this.water(nx, nz);
    if (w && w.s - w.bed > 0.8) {
      h.x = nx; h.z = nz;
      const y = clamp(h.y + clamp(up, -2.2 * dt, 2.2 * dt), w.bed + 0.35, w.s - 0.28);
      h.pitch += (clamp((y - h.y) / Math.max(1e-4, v * dt), -0.6, 0.6) - h.pitch) * Math.min(1, dt * 5);
      h.y = y;
    } else { h.yaw += h.side * 3.4 * dt; if (h.state === 'rush') { h.state = 'away'; h.t = 0.8; } }
    h.beat = v / 3;
  }

  /** One of the big ones comes (a test may ask for it): from the deep, some way off. */
  rouse(): Hunter | null {
    const b = this.deps.player?.body();
    if (!b) return null;
    const rng = this.sim.rng('waters');
    for (let k = 0; k < 24; k++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(9, 24), x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r, w = this.water(x, z);
      if (!w || w.s - w.bed < 1.5) continue;
      const biome = this.sim.world.biomeAt(x, z);
      const kind: SwimmerKind = biome === 0 ? 'shark' : biome === 11 ? 'wels' : 'pike';
      const land = this.sim.services.hero?.landLevel?.(x, z) ?? 1;
      const level = Math.max(1, Math.round(land + rng.range(-1, 2)));
      const max = hideOf(kind, level);
      this.hunter = { id: this.seq++, kind, x, y: Math.max(w.bed + 0.5, w.s - 1.6), z, yaw: Math.atan2(b.x - x, b.z - z), pitch: 0, size: (kind === 'shark' ? 2.7 : kind === 'wels' ? 2.2 : 1.5) * (1 + Math.min(0.5, level * 0.02)), level, hp: max, max, state: 'come', t: 0, side: rng.next() < 0.5 ? 1 : -1, rounds: 0, beat: 1 };
      this.notify('danger', kind === 'shark' ? 'A fin cuts the water!' : 'Something big stirs below you!');
      return this.hunter;
    }
    return null;
  }

  /** The swimmer strikes before him: at what hunts him if it is in reach, else at a fish. */
  strike(): boolean {
    const b = this.deps.player?.body(), me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!b?.swim || !me || this.armT > 0) return false;
    this.armT = 0.7;
    const rng = this.sim.rng('waters'), hero = this.sim.services.hero, my = b.y + 0.9;
    const h = this.hunter;
    if (h && h.state !== 'dead') {
      const d = Math.hypot(h.x - b.x, h.z - b.z, (h.y - my) * 0.7), off = Math.abs(angleDiff(b.yaw, Math.atan2(h.x - b.x, h.z - b.z)));
      if (d < REACH + h.size * 0.35 && (off < 1.25 || d < 1.4)) {
        const v = hero?.active() ? hero.view?.() : null;
        const hit = Math.round((11 + 2.4 * (v?.level ?? 3) + 0.4 * (me.trained.str - 10)) * rng.range(0.85, 1.25));
        h.hp -= hit;
        this.sim.services.combat?.show?.(h.x, h.y + 0.6, h.z, hit, 'blow');
        if (h.hp <= 0) {
          h.state = 'dead'; h.t = 0; h.hp = 0;
          const n = h.kind === 'shark' ? 10 : h.kind === 'wels' ? 7 : 4;
          this.give(n);
          hero?.gainXp?.(18 + 7 * h.level, `a ${HUNTER_NAMES[h.kind]} killed`);
          this.notify('gain', `You kill the ${HUNTER_NAMES[h.kind]}, and cut ${n} good pieces from it.`);
        } else if (h.state === 'rush' || rng.next() < 0.4) { h.state = 'away'; h.t = 0; }
        return true;
      }
    }
    for (const s of this.shoals) for (let i = 0; i < s.fish.length; i++) {
      const f = this.place(s, s.fish[i]);
      const d = Math.hypot(f.x - b.x, f.z - b.z, (f.y - my) * 0.8);
      if (d > REACH - 0.3 || Math.abs(angleDiff(b.yaw, Math.atan2(f.x - b.x, f.z - b.z))) > 0.9) continue;
      s.fright = 2.5;
      if (rng.next() < 0.55) { s.fish.splice(i, 1); this.give(1); this.notify('gain', `You catch a ${s.kind}.`); return true; }
      return false;
    }
    return false;
  }

  private give(n: number): void {
    const me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!me) return;
    const k = itemKey('fish');
    me.inventory[k] = (me.inventory[k] ?? 0) + n;
    this.sim.state.touch(me);
  }

  private readonly at = { x: 0, y: 0, z: 0 };
  private place(s: Shoal, f: Fish): { x: number; y: number; z: number } {
    const c = Math.cos(s.yaw), q = Math.sin(s.yaw), w = 0.25 * Math.sin(this.clock * 0.9 + f.ph);
    this.at.x = s.x + (f.ox + w) * c + f.oz * q; this.at.z = s.z - (f.ox + w) * q + f.oz * c; this.at.y = s.y + f.oy + 0.08 * Math.sin(this.clock * 0.7 + f.ph * 2);
    return this.at;
  }

  view(): readonly SwimmerView[] {
    const out = this.out; out.length = 0;
    for (const s of this.shoals) for (let i = 0; i < s.fish.length; i++) {
      const f = s.fish[i], p = this.place(s, f);
      out.push({ id: s.id * 20 + i, kind: s.kind, x: p.x, y: p.y, z: p.z, yaw: s.yaw + 0.25 * Math.sin(this.clock * 0.8 + f.ph), pitch: 0, size: f.size, beat: 0.5 + s.speed * 0.5 });
    }
    const h = this.hunter;
    if (h) out.push({ id: h.id * 20, kind: h.kind, x: h.x, y: h.y, z: h.z, yaw: h.yaw, pitch: h.pitch, size: h.size, beat: h.beat, dead: h.state === 'dead' || undefined, badge: h.state === 'dead' ? undefined : { level: h.level, foe: true, hp: h.hp / h.max } });
    return out;
  }
}
