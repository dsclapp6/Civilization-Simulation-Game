// What gives way (docs/WORKSHOPS.md §What gives way): a felled tree goes over with a crack and a shout and strikes whoever is under it; a
// house that has burnt through falls in; a tower whose legs are burnt or hewn goes over with the men on it; a battered length of wall
// comes down on both sides. There is always a moment to look up and run, and not everybody takes it. What is drawn is the list `views`.
import { BUILDINGS } from '../../content/types';
import { crumbleTime, leanAt, toppleTime } from '../../core/falls';
import { hash01 } from '../../core/math';
import type { FallView } from '../../core/view';
import type { ZoneAgent } from '../../agents/types';
import type { ScatterItem } from '../../world/types';
import { skillLevel } from '../people';
import type { BuildingState, PersonId } from '../state';
import { Prio, type Folk } from './folk';

/** Heights of the grown trees at scale 1 (m), as they are drawn (assets/vegetation). */
export const TREE_H: Record<string, number> = { oak: 13, beech: 15.8, birch: 12.1, ash: 15.1, willow: 7.3, pine: 16, spruce: 16, apple: 5, deadtree: 8.8 };
/** Half the breadth of the crown against the height. */
const CROWN = 0.24;
/** Where the thatch of a house begins (m), and what is too low or too stout to mind a tree. */
const EAVES = 3.1;
const LOW: ReadonlySet<string> = new Set(['well', 'stocks', 'gallows', 'market_cross', 'market_stall', 'quarry', 'clay_pit', 'mine', 'archery_butts', 'training_yard', 'motte', 'dock', 'salt_pan', 'charcoal_mound', 'tent', 'watchtower', 'sawpit']);
const STOUT: ReadonlySet<string> = new Set(['wall', 'tower', 'gatehouse', 'keep_stone', 'church', 'cathedral', 'abbey_church', 'cloister', 'palace', 'palisade']);
/** Nothing is acted out farther from the player than this (m). */
const FAR = 260;

export type Why = 'fire' | 'hewn' | 'siege';

interface Fall extends FallView {
  why: Why | 'felled'; by: PersonId; land: number; warned: boolean; down: boolean;
  building: BuildingState | null; hw: number; hd: number;
  /** A tree: the roof it comes down on, and lodges in. */
  roof?: BuildingState;
  /** The men up on a thing that topples: along its way and across it from the middle, and how high (m). They go over with it. */
  riders?: Array<{ id: PersonId; along: number; off: number; up: number }>;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Falls {
  readonly views: Fall[] = [];
  private next = 1;

  constructor(private readonly folk: Folk) {}

  private ground(x: number, z: number): number { return this.folk.sim.world.heightAt(x, z); }
  private seen(x: number, z: number): boolean { const b = this.folk.body(); return !!b && Math.hypot(b.x - x, b.z - z) < FAR; }

  /** The lean at which a thing of that height lies on this ground when it goes that way. */
  private rest(x: number, z: number, h: number, dir: number, less: number): number {
    const y0 = this.ground(x, z), y1 = this.ground(x + Math.sin(dir) * h * 0.8, z + Math.cos(dir) * h * 0.8);
    return Math.max(0.9, Math.min(1.9, Math.PI / 2 - less - Math.atan2(y1 - y0, h * 0.8)));
  }

  /** A tree cut through: away from the axe, more or less (the less he knows of it, the less so). */
  tree(it: ScatterItem, by: PersonId, dir?: number): Fall | null {
    if (!this.seen(it.x, it.z)) return null;
    const sim = this.folk.sim, me = by === this.folk.playerId ? this.folk.body() : this.folk.zone?.agent(by);
    let d = dir ?? (me ? Math.atan2(it.x - me.x, it.z - me.z) : hash01(it.id, 5) * Math.PI * 2);
    const p = this.folk.person(by), know = Math.min(1, (p ? skillLevel(p.skills.woodcutting) : 3) / 10);
    if (dir === undefined) d += (hash01(it.id, Math.floor(sim.absDay * 24), 7) - 0.5) * 2 * (0.25 + 0.85 * (1 - know));
    const h = (TREE_H[it.kind] ?? 9) * it.scale, on = this.roofIn(it.x, it.z, h * 0.85, d);
    // (a house in the way holds it up: it lodges in the thatch)
    const to = on ? Math.min(this.rest(it.x, it.z, h, d, 0.08), Math.max(0.5, Math.atan2(on.at, EAVES))) : this.rest(it.x, it.z, h, d, 0.08);
    return this.add({
      roof: on?.b,
      kind: 'tree', how: 'topple', of: it.kind, x: it.x, z: it.z, y: this.ground(it.x, it.z), rot: it.rot, dir: wrap(d), scale: it.scale, h, to, seed: it.id,
      life: toppleTime(h, to) + 24, why: 'felled', by, land: toppleTime(h, to), building: null, hw: 0.5, hd: 0.5,
    });
  }

  /** The first house along that line, and how far off its near wall is (m). */
  private roofIn(x: number, z: number, far: number, dir: number): { b: BuildingState; at: number } | null {
    const st = this.folk.sim.state, s = this.folk.sim.world.nearestSettlement(x, z);
    let best: { b: BuildingState; at: number } | null = null;
    for (const b of st.buildingsAt.get(s?.id ?? -1) ?? []) {
      if (b.construction < 0.5 || LOW.has(b.kind) || Math.hypot(b.x - x, b.z - z) > far + 14) continue;
      const def = BUILDINGS[b.kind], c = Math.cos(b.rot), sn = Math.sin(b.rot);
      for (let r = 1.5; r < far && (!best || r < best.at); r += 0.8) {
        const dx = x + Math.sin(dir) * r - b.x, dz = z + Math.cos(dir) * r - b.z;
        if (Math.abs(dx * c - dz * sn) < def.w / 2 && Math.abs(dx * sn + dz * c) < def.d / 2) { best = { b, at: r }; break; }
      }
    }
    return best;
  }

  /** A building comes down. `dir`: the way it goes; `span`: how much of a wall. */
  building(b: BuildingState, why: Why, o: { dir?: number; span?: number; by?: PersonId } = {}): Fall | null {
    if (!this.seen(b.x, b.z) || this.views.some((f) => f.building === b && !f.down)) return null;
    const def = BUILDINGS[b.kind], tower = b.kind === 'watchtower', wall = b.kind === 'wall' || b.kind === 'palisade';
    const h = tower ? (b.level >= 2 ? 14 : 12) : wall ? (b.kind === 'wall' ? 6.5 : 4) : Math.min(11, 3.4 + def.d * 0.45);
    const dir = o.dir ?? hash01(b.id, Math.floor(this.folk.sim.absDay), 3) * Math.PI * 2;
    const how = tower ? 'topple' : wall ? 'wall' : 'crumble', to = tower ? this.rest(b.x, b.z, h, dir, 0.12) : 0;
    const land = how === 'topple' ? toppleTime(h, to) : crumbleTime(h, how);
    return this.add({
      kind: 'building', how, of: b.kind, x: b.x, z: b.z, y: this.ground(b.x, b.z), rot: b.rot, dir: wrap(dir), scale: 1, h, to, seed: b.seed, life: land + 14,
      level: b.level, culture: b.culture, span: o.span,
      why, by: o.by ?? 0, land, building: b, hw: def.w / 2, hd: def.d / 2,
    });
  }

  private add(f: Omit<Fall, 'id' | 't' | 'warned' | 'down'>): Fall {
    const full: Fall = { ...f, id: this.next++, t: 0, warned: false, down: false };
    this.views.push(full);
    return full;
  }

  step(dt: number): void {
    for (let i = this.views.length - 1; i >= 0; i--) {
      const f = this.views[i];
      f.t += dt;
      if (!f.warned) { f.warned = true; this.warn(f); this.board(f); }
      if (f.riders && !f.down) this.carry(f);
      if (!f.down && f.t >= f.land) { f.down = true; this.lands(f); }
      if (f.t > f.life) this.views.splice(i, 1);
    }
  }

  clear(): void { this.views.length = 0; }

  /** Who is up on it as it begins to go: they snatch at the rail. (In a storm the fight has them: combat/scene.ts.) */
  private board(f: Fall): void {
    if (f.kind !== 'building' || f.how !== 'topple' || f.why === 'siege') return;
    const s = Math.sin(f.dir), c = Math.cos(f.dir);
    f.riders = [];
    for (const ag of this.folk.zone?.agents() ?? []) {
      const up = ag.personId === this.folk.playerId ? 0 : this.upOn(f, ag);
      if (up <= 0) continue;
      const dx = ag.x - f.x, dz = ag.z - f.z;
      f.riders.push({ id: ag.personId, along: dx * s + dz * c, off: dx * c - dz * s, up });
      this.folk.give(ag.personId, Prio.Evade, [{ kind: 'perform', anim: 'stagger', seconds: f.land + 1 }]);
    }
  }

  /** Over they go with it, round the foot of it. */
  private carry(f: Fall): void {
    const s = Math.sin(f.dir), c = Math.cos(f.dir), lean = leanAt(f.t, f.h, f.to), y0 = this.ground(f.x, f.z);
    for (const q of f.riders!) {
      const ag = this.folk.zone?.agent(q.id);
      if (!ag) continue;
      const a = q.along * Math.cos(lean) + q.up * Math.sin(lean), y = y0 + q.up * Math.cos(lean) - q.along * Math.sin(lean);
      ag.x = f.x + s * a + c * q.off; ag.z = f.z + c * a - s * q.off;
      ag.y = Math.max(this.ground(ag.x, ag.z), y);
    }
  }

  /** How hard it would strike somebody at this point when it lands: 0 = clear of it. `more`: with this much room to spare (m). */
  private hits(f: Fall, x: number, z: number, more = 0): number {
    const dx = x - f.x, dz = z - f.z;
    if (f.how === 'topple') {
      const along = dx * Math.sin(f.dir) + dz * Math.cos(f.dir), off = Math.abs(dx * Math.cos(f.dir) - dz * Math.sin(f.dir));
      if (along < -more || along > f.h * 0.98 + more) return 0;
      if (f.kind === 'building') return off < f.hw + 0.4 + more ? 0.85 : 0;
      // the trunk, and the boughs of the crown to either side of it
      if (off < 0.6 * f.scale + more && along > 0.7) return 0.72;
      return along > f.h * 0.4 && off < f.h * CROWN + more ? 0.38 : 0;
    }
    const c = Math.cos(f.rot), s = Math.sin(f.rot), lx = Math.abs(dx * c - dz * s), lz = Math.abs(dx * s + dz * c);
    if (f.how === 'wall') {
      const half = f.hw * Math.max(0.35, f.span ?? 1);
      return lx < half + more && lz < f.hd + 3.4 + more ? (lz < f.hd + 1.6 ? 0.8 : 0.4) : 0;
    }
    if (lx < f.hw + 0.2 + more && lz < f.hd + 0.2 + more) return 0.85;
    return lx < f.hw + 1.8 + more && lz < f.hd + 1.8 + more ? 0.35 : 0;
  }

  /** Is he up on it? How high (m), or 0. */
  private upOn(f: Fall, ag: ZoneAgent): number {
    if (f.kind !== 'building') return 0;
    const up = ag.y - this.ground(ag.x, ag.z);
    if (up < 1.8) return 0;
    const dx = ag.x - f.x, dz = ag.z - f.z, c = Math.cos(f.rot), s = Math.sin(f.rot);
    const half = f.how === 'wall' ? f.hw * Math.max(0.35, f.span ?? 1) : f.hw;
    return Math.abs(dx * c - dz * s) < half + 0.4 && Math.abs(dx * s + dz * c) < f.hd + 0.6 ? up : 0;
  }

  private what(f: Fall): string {
    if (f.kind === 'tree') return 'a falling tree';
    if (f.of === 'watchtower') return 'a falling watchtower';
    if (f.how === 'wall') return 'the stones of a falling wall';
    return 'a house that fell in on itself';
  }

  /** The first crack: who can, gets out from under. */
  private warn(f: Fall): void {
    const folk = this.folk, zone = folk.zone, me = folk.body();
    folk.noise('creak', f.x, f.z, 0.9, 80, f.kind === 'tree' ? 1.15 : 0.85);
    if (f.kind === 'tree' && f.by && f.by !== folk.playerId) folk.say(f.by, hash01(f.id, 2) < 0.5 ? 'Stand clear! She is going!' : 'Timber! Mind yourselves!', 3);
    for (const ag of zone?.agents() ?? []) {
      if (ag.personId === folk.playerId || !this.hits(f, ag.x, ag.z, 1.6) || this.upOn(f, ag)) continue;
      // most look up in time
      if (ag.personId !== f.by && hash01(ag.personId, f.id, 11) > 0.76) continue;
      folk.dodge(ag, this.away(f, ag.x, ag.z), hash01(ag.personId, 5) < 0.4);
    }
    if (me && this.hits(f, me.x, me.z, 0.8) > 0 && f.t < f.land - 0.4) {
      folk.notify('danger', f.kind === 'tree' ? 'The tree is coming down your way. Get out from under it!' : f.how === 'wall' ? 'The wall is going! Get away from it!' : 'It is coming down. Get clear!');
    }
  }

  /** The point to run from: out to the side of a thing that topples, straight away from one that falls in. */
  private away(f: Fall, x: number, z: number): { x: number; z: number } {
    if (f.how !== 'topple') return { x: f.x, z: f.z };
    const along = (x - f.x) * Math.sin(f.dir) + (z - f.z) * Math.cos(f.dir);
    const ax = f.x + Math.sin(f.dir) * along, az = f.z + Math.cos(f.dir) * along;
    const side = (x - f.x) * Math.cos(f.dir) - (z - f.z) * Math.sin(f.dir) >= 0 ? 1 : -1;
    return { x: ax - Math.cos(f.dir) * side * 2, z: az + Math.sin(f.dir) * side * 2 };
  }

  /** It is down. */
  private lands(f: Fall): void {
    const folk = this.folk, sim = folk.sim, zone = folk.zone, me = folk.body();
    const mid = f.how === 'topple' ? f.h * 0.6 : 0;
    folk.noise(f.kind === 'tree' ? 'thud' : 'crash', f.x + Math.sin(f.dir) * mid, f.z + Math.cos(f.dir) * mid, 1, 170, f.kind === 'tree' ? 0.7 : 1);
    if (f.kind === 'tree') folk.noise('crash', f.x + Math.sin(f.dir) * mid, f.z + Math.cos(f.dir) * mid, 0.35, 110, 1.7);
    zone?.frighten?.(f.x + Math.sin(f.dir) * mid, f.z + Math.cos(f.dir) * mid, f.kind === 'tree' ? 32 : 48);
    const cause = this.what(f);
    if (f.roof) this.throughTheRoof(f, f.roof);
    for (const ag of [...(zone?.agents() ?? [])]) {
      const id = ag.personId;
      if (id === folk.playerId) continue;
      const up = f.riders?.find((q) => q.id === id)?.up ?? this.upOn(f, ag);
      if (up > 0 && f.why !== 'siege') {
        // down with it, and thrown clear or not
        const reach = f.how === 'topple' ? Math.min(f.h * 0.8, up) : f.hd + 1.5;
        folk.strike(id, Math.min(0.9, 0.16 + up * 0.045), `a fall from ${f.of === 'watchtower' ? 'the watchtower' : 'the wall'}`, { x: f.x + Math.sin(f.dir) * reach + (hash01(id, 3) - 0.5) * 2, z: f.z + Math.cos(f.dir) * reach + (hash01(id, 4) - 0.5) * 2, drop: up });
        continue;
      }
      const k = up > 0 ? 0 : this.hits(f, ag.x, ag.z);
      if (k <= 0 || !ag.visible) continue;
      const r = folk.strike(id, k, cause);
      if (f.by === folk.playerId && r !== 'unhurt' && f.why === 'felled') {
        const p = folk.person(id);
        if (p) sim.services.standing?.change(p.settlement, r === 'dead' ? -12 : -5, r === 'dead' ? `the tree you felled killed ${p.first}` : `the tree you felled struck ${p.first}`, 0.3);
        // (whatever kills a man is forfeit to the crown: a deodand)
        if (p && r === 'dead') folk.notify('warn', 'The coroner names the tree a deodand. The timber is the king\'s now, and people look at you.');
      }
    }
    if (me) {
      const k = this.hits(f, me.x, me.z), over = f.building ? this.playerUp(f) : 0;
      if (k > 0 && over < 1.8) {
        const r = folk.strike(folk.playerId, k * 0.8, cause);
        folk.notify('danger', r === 'unhurt' ? 'It comes down all round you, and by some grace misses.' : f.kind === 'tree' ? 'The tree comes down on you.' : 'It comes down on top of you.');
      }
    }
    // those near by stop and stare at what is left
    if (f.kind === 'building') for (const ag of folk.near(f.x, f.z, 40, 8, Prio.Look)) folk.give(ag.personId, Prio.Look, [{ kind: 'perform', anim: 'idle', seconds: 4 + 4 * hash01(ag.personId, f.id), yaw: Math.atan2(f.x - ag.x, f.z - ag.z) }]);
  }

  /** A tree on a house: the roof is stove in, more or less, and whoever cut it hears about it. */
  private throughTheRoof(f: Fall, b: BuildingState): void {
    const sim = this.folk.sim, st = sim.state;
    if (STOUT.has(b.kind)) return;
    b.damage = Math.min(0.85, Math.round((b.damage + 0.12 + 0.13 * f.scale) * 100) / 100);
    st.touchBuilding(b);
    sim.services.happenings?.mend?.(b.id);
    this.folk.noise('crash', b.x, b.z, 0.7, 110, 1.3);
    if (f.by !== this.folk.playerId) return;
    this.folk.notify('warn', 'The tree has gone through a roof.');
    sim.services.standing?.change(b.settlement, -4, 'you dropped a tree on a house', 0.2);
  }

  private playerUp(f: Fall): number {
    const b = this.folk.body();
    return b?.y === undefined ? 0 : b.y - this.ground(f.x, f.z);
  }

  /** Is this still on its way down? */
  falling(building: number): boolean { return this.views.some((f) => f.building?.id === building && !f.down); }
}
