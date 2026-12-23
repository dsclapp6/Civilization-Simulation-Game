// Small causes and effects of the street (docs/WORKSHOPS.md §In the street): a horse at a gallop scatters the people in front of it, and goes over
// the one who does not look round; ice takes a man's feet from under him; the drunk do not walk straight; lightning finds the tallest
// tree; the watch on a tower calls out what he sees from up there; a crew cheers when the last peg is in.
import { hash01, hash3 } from '../../core/math';
import { toDate } from '../../core/time';
import { compassWord } from '../placenames';
import type { ZoneAgent } from '../../agents/types';
import type { Falls } from './falls';
import { Prio, type Folk } from './folk';
import { treeAt } from './woodmen';

/** From this speed on (m/s) a horse is a danger to people on foot. */
const FAST = 5.2;
const LEAP = ['Mind where you ride!', 'Look out!', 'Are you mad?', 'Slow down, you will kill somebody!', 'God save us!'];
const ICE = ['Damn this ice!', 'Whoa!', 'Ow. That was my good hip.', 'Did anybody see that?'];
const DRINK = ['Which way is home?', 'One more. Just one more.', 'The road is moving.', 'I love this town. I love it.'];
const DONE = ['That is the last of it!', 'She stands! Well done, all of you.', 'Your health, lads. It is finished.'];

export class Street {
  private px = 0; private pz = 0; private had = false;
  private readonly warned = new Map<number, number>();
  private t = 4; private n = 0; private called = -1e9; private bolt = 90;

  constructor(private readonly folk: Folk, private readonly falls: Falls, private readonly mounted: () => boolean) {}

  step(dt: number): void {
    const me = this.folk.body();
    if (me) this.ride(me, dt); else this.had = false;
    if ((this.t -= dt) > 0) return;
    this.t = 3; this.n++;
    if (!me) return;
    this.slips(me);
    this.lookout(me);
    this.lightning(me, 3);
  }

  // ---- the rider ----

  private ride(me: { x: number; z: number }, dt: number): void {
    const vx = (me.x - this.px) / Math.max(1e-3, dt), vz = (me.z - this.pz) / Math.max(1e-3, dt), v = this.had ? Math.hypot(vx, vz) : 0;
    this.px = me.x; this.pz = me.z; this.had = true;
    if (v < FAST || v > 30 || !this.mounted() || this.folk.sim.services.combat?.isFighting(this.folk.playerId)) return;
    const folk = this.folk, dx = vx / v, dz = vz / v;
    for (const ag of folk.zone?.agents() ?? []) {
      const rx = ag.x - me.x, rz = ag.z - me.z, along = rx * dx + rz * dz, side = rx * dz - rz * dx, off = Math.abs(side);
      if (along < -0.8 || along > v * 1.3 || off > 1.5 || ag.personId === folk.playerId || !ag.visible) continue;
      const last = this.warned.get(ag.personId) ?? -1e9;
      if (folk.clock - last > 14) {
        this.warned.set(ag.personId, folk.clock);
        // most hear the hooves in time and jump for it
        if (hash01(ag.personId, Math.floor(folk.clock), 13) < 0.86) {
          const s = side >= 0 ? 1 : -1;
          if (folk.give(ag.personId, Prio.Evade, [{ kind: 'flee', from: { x: ag.x - dz * s * 2, z: ag.z + dx * s * 2 } }]) && hash01(ag.personId, 3) < 0.45) folk.say(ag.personId, LEAP[hash3(ag.personId, this.n) % LEAP.length], 2.5);
          continue;
        }
      }
      if (along < 1.7 && off < 0.8 && folk.prioOf(ag.personId) < Prio.Hurt && Math.abs(ag.y - folk.sim.world.heightAt(ag.x, ag.z)) < 1.5) this.under(ag, v);
    }
    if (this.warned.size > 200) this.warned.clear();
  }

  private under(ag: ZoneAgent, v: number): void {
    const folk = this.folk, p = folk.person(ag.personId);
    folk.noise('thud', ag.x, ag.z, 0.9, 40);
    const r = folk.strike(ag.personId, Math.min(0.55, 0.06 + v * 0.03), 'the hooves of a horse');
    if (p && r !== 'unhurt') folk.sim.services.standing?.change(p.settlement, r === 'dead' ? -18 : -6, r === 'dead' ? `you rode ${p.first} to death` : `you rode ${p.first} down`, 0.4);
  }

  // ---- ice and ale ----

  private slips(me: { x: number; z: number }): void {
    const folk = this.folk, w = folk.sim.view.weather(), hour = toDate(folk.sim.absDay).dayFraction * 24;
    const icy = w.temperature < 0.5 && w.snowCover > 0.25;
    if (icy && hash01(this.n, 31) < 0.12) {
      const a = folk.near(me.x, me.z, 38, 40, Prio.Evade, (q) => q.speed > 1.15 && !q.draw.mount)[0];
      if (a) {
        folk.give(a.personId, Prio.Evade, [{ kind: 'perform', anim: 'fall', seconds: 1.1 }, () => folk.say(a.personId, ICE[hash3(a.personId, this.n) % ICE.length], 3), { kind: 'perform', anim: 'dead', seconds: 0.9 }, { kind: 'perform', anim: 'kneel', seconds: 1.3 }]);
        folk.noise('thud', a.x, a.z, 0.5, 25);
      }
    }
    if ((hour > 21 || hour < 2) && hash01(this.n, 37) < 0.3) {
      const a = folk.near(me.x, me.z, 38, 30, Prio.Aid, (q) => q.speed > 0.5 && !q.draw.mount && folk.grown(q) && hash01(q.personId, Math.floor(folk.sim.absDay), 5) < 0.3)[0];
      if (a) folk.give(a.personId, Prio.Look, [{ kind: 'perform', anim: 'stagger', seconds: 0.9 }, () => { if (hash01(a.personId, this.n) < 0.4) folk.say(a.personId, DRINK[hash3(a.personId, this.n) % DRINK.length], 3); }]);
    }
  }

  // ---- the watch on the tower ----

  /** The man up on a tower who has this spot under his eyes, or null. */
  watchman(x: number, z: number, range = 260): ZoneAgent | null {
    for (const ag of this.folk.zone?.agents() ?? []) {
      if (ag.activity !== 'guard' || !ag.visible || Math.hypot(ag.x - x, ag.z - z) > range) continue;
      if (ag.y - this.folk.sim.world.heightAt(ag.x, ag.z) > 5) return ag;
    }
    return null;
  }

  private lookout(me: { x: number; z: number }): void {
    const folk = this.folk;
    if (folk.clock - this.called < 90) return;
    const a = this.watchman(me.x, me.z, 160);
    if (!a) return;
    const beast = (folk.zone?.animals() ?? []).find((q) => q.hostile && Math.hypot(q.x - a.x, q.z - a.z) < 170);
    const band = folk.sim.services.wilds?.parties().find((q) => (q.kind === 'highwaymen' || q.kind === 'ambush') && Math.hypot(q.x - a.x, q.z - a.z) < 230);
    const at = beast ?? band;
    if (!at) return;
    this.called = folk.clock;
    const way = compassWord(a.x, a.z, at.x, at.z);
    folk.noise('bell', a.x, a.z, 0.7, 260, 1.4);
    folk.say(a.personId, beast ? `${beast.kind === 'wolf' ? 'Wolves' : 'A wild boar'} to the ${way}!` : `Armed men to the ${way}!`, 5);
    folk.notify('warn', `The watch on the tower calls out: ${beast ? (beast.kind === 'wolf' ? 'wolves' : 'a wild boar') : 'armed men'} to the ${way}.`);
    // the children are called in
    if (beast) for (const q of folk.near(beast.x, beast.z, 60, 8, Prio.Evade)) folk.dodge(q, { x: beast.x, z: beast.z });
  }

  // ---- lightning ----

  private lightning(me: { x: number; z: number }, dt: number): void {
    const folk = this.folk, w = folk.sim.view.weather();
    if (w.rain < 0.7 || w.temperature < 9) return;
    if ((this.bolt -= dt) > 0) return;
    this.bolt = 200 + 260 * hash01(this.n, 41);
    this.strikes(me);
  }

  /** The tallest thing about: a tree not too near anybody's roof. */
  strikes(me: { x: number; z: number }): boolean {
    const folk = this.folk, a = hash01(this.n, 43) * Math.PI * 2, r = 45 + 70 * hash01(this.n, 47);
    const it = treeAt(folk, me.x + Math.sin(a) * r, me.z + Math.cos(a) * r, 40);
    if (!it) return false;
    const f = this.falls.tree(it, 0, a);
    if (!f) return false;
    folk.sim.view.markFelled(it.id);
    const fx = (folk.zone as { work?: { queue: { add(kind: string, x: number, y: number, z: number, k: number): void } } } | undefined)?.work?.queue, y = folk.sim.world.heightAt(it.x, it.z);
    for (let i = 0; i < 6; i++) { fx?.add('sparks', it.x, y + 2 + i * 1.6, it.z, 1.5); fx?.add(i % 2 ? 'fire' : 'smoke', it.x, y + 1.5 + i * 1.5, it.z, 1.2); }
    folk.noise('crash', it.x, it.z, 1, 900, 0.8);
    folk.zone?.frighten?.(it.x, it.z, 90);
    folk.notify('info', 'Lightning strikes a tree.');
    return true;
  }

  // ---- a thing finished ----

  /** A building stands: those who raised it down tools and cheer. */
  finished(x: number, z: number, range: number): void {
    const folk = this.folk, near = folk.near(x, z, range + 12, 9, Prio.Fire, (a) => folk.grown(a));
    near.forEach((a, i) => {
      const yaw = Math.atan2(x - a.x, z - a.z);
      if (folk.give(a.personId, Prio.Look, [{ kind: 'perform', anim: i % 2 ? 'idle' : 'wave', seconds: 2.4 + 2 * hash01(a.personId, 6), yaw }]) && i === 0) folk.say(a.personId, DONE[hash3(a.personId, Math.floor(folk.clock)) % DONE.length], 4);
    });
  }
}
