// The men who walk the bounds (docs/ROADS.md §Patrols and watchmen). A village, a hamlet and an open town have pairs of the lord's men
// going round their edge; a walled place has them going round under the wall, and at the door of its castle. They look for armed
// strangers: one of another realm with a company at his back or a blade in his hand is stopped and asked his business; an enemy of
// their lord's who comes past the line and is seen there is cut down. Nobody troubles a friend, a man of their own lord's, or a lone
// traveller with his sword in its sheath. Made when somebody comes near and forgotten when he has gone, like the watch (watch.ts).
import { clamp } from '../../core/math';
import { isNight } from '../../core/time';
import type { Settlement } from '../../world/types';
import type { Simulation } from '../sim';
import { createPerson } from '../people';
import { fullName, NONE, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';
import type { Meeting } from './parties';
import { armedCompany, footing, judge, questionOf, type Asker, type Footing } from './question';

interface Walker { id: PersonId; pair: number; at: number; stuck: number }
export interface Beat {
  settlement: number;
  /** The way round, as points; walked in turn by each pair. */
  ring: Array<{ x: number; z: number }>;
  walkers: Walker[];
  /** The guards at the castle's door (a walled place), and where it is. */
  door: { x: number; z: number; r: number } | null;
  wardens: PersonId[];
  /** 0..1: how sure they are of what they see. */
  seen: number;
  /** Asked and let by (until he has gone away), or told to turn back. */
  passed: boolean;
  /** ...and to the castle itself: a word at the bounds does not reach so far. */
  inner?: boolean;
  told: number;
  /** The alarm is up: they have fought him here today. */
  alarm: boolean;
  level: number;
}

const SHOW = 150, HIDE = 210, TICK = 0.5;
/** How far a watchman sees a man by day and by night, and how near he hears him behind his back (m). */
export const SIGHT_DAY = 30, SIGHT_NIGHT = 15, HEAR = 6;
/** Seconds an enemy who was called to has to turn about. */
const GRACE = 6;

export class Perimeter {
  readonly beats = new Map<number, Beat>();
  private slow = 0;
  private asked: { beat: Beat; asker: Asker } | null = null;
  quiet: () => boolean = () => false;
  halls: { before(sid: number, by: PersonId): void } | null = null;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly notify: (kind: 'info' | 'warn' | 'danger' | 'quest', text: string) => void) {}

  /** How sure the watch of a place is of him now, 0..1 (the HUD, tests). */
  seenAt(settlement: number): number { return this.beats.get(settlement)?.seen ?? 0; }

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = TICK;
    const b = this.deps.player?.body();
    const zone = this.deps.zone;
    if (!b || !zone?.summon) return;
    const combat = this.sim.services.combat;
    for (const [id, p] of this.beats) {
      const s = this.sim.world.settlements[id];
      if (Math.hypot(s.x - b.x, s.z - b.z) > s.radius + HIDE && !this.men(p).some((m) => combat?.isFighting(m))) this.hide(id, p);
    }
    for (const s of this.sim.world.settlements) {
      if (s.kind !== 'village' && s.kind !== 'hamlet' && s.kind !== 'town' && s.kind !== 'city') continue;
      if (Math.hypot(s.x - b.x, s.z - b.z) > s.radius + SHOW) continue;
      let p = this.beats.get(s.id);
      if (!p) { p = this.muster(s, b); this.beats.set(s.id, p); }
      this.walk(p, b);
      this.look(s, p, b);
    }
  }

  private men(p: Beat): PersonId[] { return [...p.walkers.map((w) => w.id), ...p.wardens]; }
  private up(ids: readonly PersonId[]): PersonId[] {
    return ids.filter((id) => { const q = this.sim.state.persons.get(id); return !!q && !q.death && !q.flags.captive && q.health.hp > 0.25 && !!this.deps.zone?.agent(id); });
  }

  /** The way round a place: under the wall where it has one, else round the last houses. */
  private ringOf(s: Settlement): Array<{ x: number; z: number }> {
    const nav = this.deps.zone?.nav;
    const out: Array<{ x: number; z: number }> = [];
    const n = s.kind === 'hamlet' ? 8 : s.kind === 'village' ? 12 : 16;
    const o = { x: 0, z: 0 };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      let r = s.radius + 5;
      if (s.walls?.length) {
        r = 0;
        for (const w of s.walls) { const along = (w.x - s.x) * Math.sin(a) + (w.z - s.z) * Math.cos(a); const off = Math.abs((w.x - s.x) * Math.cos(a) - (w.z - s.z) * Math.sin(a)); if (along > r && off < 60) r = along; }
        r = (r || s.radius) + 12;
      }
      const x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
      if (this.sim.world.waterSurfaceAt(x, z) !== null) continue;
      if (nav && !nav.walkable(x, z)) { if (nav.nearestWalkable(x, z, 8, o)) out.push({ x: o.x, z: o.z }); continue; }
      out.push({ x, z });
    }
    return out;
  }

  /** The castle one does not walk into unbidden: its great door and how near one may come. */
  private doorOf(s: Settlement): Beat['door'] {
    const hall = (this.sim.state.buildingsAt.get(s.id) ?? []).find((q) => q.kind === 'palace' || q.kind === 'keep_stone');
    if (!hall || hall.kind !== 'palace') return null;
    return { x: hall.x + Math.sin(hall.rot) * 19, z: hall.z + Math.cos(hall.rot) * 19, r: 20 };
  }

  private muster(s: Settlement, b: { x: number; z: number }): Beat {
    const ring = this.ringOf(s);
    const rng = this.sim.rng('wilds');
    const lvl = Math.max(1, this.sim.services.hero ? this.levelOf(s) : 1);
    const beat: Beat = { settlement: s.id, ring, walkers: [], door: this.doorOf(s), wardens: [], seen: 0, passed: false, told: 0, alarm: false, level: lvl };
    const pairs = ring.length < 3 ? 0 : s.kind === 'hamlet' ? 1 : s.kind === 'village' ? 2 : 3;
    const man = (career: 'man_at_arms' | 'soldier' | 'sergeant', extra: number): PersonId => {
      const q = createPerson(this.sim.state, rng, {
        culture: s.culture, sex: 'm', age: rng.range(20, 44), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career, stage: 1, tier: 3, estate: 'free',
      });
      q.flags.camp = true; q.flags.road = true;
      q.lvl = lvl + extra;
      q.inventory.spear = 1;
      this.sim.state.touch(q);
      return q.id;
    };
    // the first pair is coming round by the side he comes from: somebody always has that side in his eye
    let near = 0;
    ring.forEach((q, i) => { if (Math.hypot(q.x - b.x, q.z - b.z) < Math.hypot(ring[near].x - b.x, ring[near].z - b.z)) near = i; });
    for (let i = 0; i < pairs; i++) {
      const at = (near + ring.length - 1 + Math.floor((i / pairs) * ring.length)) % ring.length;
      for (let k = 0; k < (s.kind === 'hamlet' ? 1 : 2); k++) beat.walkers.push({ id: man(k === 0 ? 'man_at_arms' : 'soldier', k === 0 ? 1 : 0), pair: i, at, stuck: 0 });
    }
    if (beat.door) for (let i = 0; i < 2; i++) beat.wardens.push(man('sergeant', 3));
    return beat;
  }

  private levelOf(s: Settlement): number {
    const r = this.sim.state.residentsOf(s.id)[0];
    return r ? this.sim.services.hero?.levelFor(r.id) ?? 1 : 1;
  }

  /** Keeps the pairs going round, the second man a step behind the first, and the wardens at their door. */
  private walk(p: Beat, b: { x: number; z: number }): void {
    const zone = this.deps.zone!;
    const combat = this.sim.services.combat;
    p.walkers.forEach((w, i) => {
      const q = this.sim.state.persons.get(w.id);
      if (!q || q.death || q.flags.captive || combat?.isFighting(w.id)) return;
      const lead = i === 0 || p.walkers[i - 1].pair !== w.pair ? null : p.walkers[i - 1];
      const to = p.ring[(w.at + 1) % p.ring.length];
      const a = zone.agent(w.id);
      if (!a) {
        const at = p.ring[w.at % p.ring.length];
        // (out of sight they go round all the same)
        w.stuck += TICK;
        if (w.stuck > 25) { w.at = (w.at + 1) % p.ring.length; w.stuck = 0; }
        if (Math.hypot(at.x - b.x, at.z - b.z) > SHOW || (lead && !zone.agent(lead.id))) return;
        w.stuck = 0;
        zone.summon!(w.id, at.x + (lead ? 1.1 : 0), at.z + (lead ? 0.8 : 0), Math.atan2(to.x - at.x, to.z - at.z), { main: 'spear', off: i % 2 ? 'none' : 'shield_heater', torch: isNight(this.sim.absDay) && !lead });
        zone.command(w.id, lead ? { kind: 'follow', leader: lead.id, distance: 1.4 } : { kind: 'goto', x: to.x, z: to.z, gait: 'walk' });
        return;
      }
      if (this.asked?.beat === p) return;
      if (lead) return;
      w.stuck += TICK;
      if (Math.hypot(a.x - to.x, a.z - to.z) < 3 || w.stuck > 55) {
        w.at = (w.at + 1) % p.ring.length; w.stuck = 0;
        const next = p.ring[(w.at + 1) % p.ring.length];
        zone.command(w.id, { kind: 'goto', x: next.x, z: next.z, gait: 'walk' });
      }
    });
    if (!p.door || Math.hypot(p.door.x - b.x, p.door.z - b.z) > SHOW) return;
    const hall = Math.atan2(p.door.x - this.sim.world.settlements[p.settlement].x, p.door.z - this.sim.world.settlements[p.settlement].z);
    p.wardens.forEach((id, i) => {
      const q = this.sim.state.persons.get(id);
      if (!q || q.death || zone.agent(id)) return;
      const o = { x: 0, z: 0 };
      let x = p.door!.x + Math.cos(hall) * (i ? 2.2 : -2.2), z = p.door!.z - Math.sin(hall) * (i ? 2.2 : -2.2);
      if (!zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 6, o)) { x = o.x; z = o.z; }
      zone.summon!(id, x, z, Math.atan2(b.x - x, b.z - z), { main: 'bill', off: 'none' });
      zone.command(id, { kind: 'perform', anim: 'idle', mainHand: 'bill', seconds: 1e7 });
    });
  }

  /** Can one of them see him from where he stands? How well, 0..1 a second. */
  private sees(id: PersonId, b: { x: number; z: number }, hidden: number): number {
    const a = this.deps.zone?.agent(id);
    if (!a) return 0;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    const far = (isNight(this.sim.absDay) ? SIGHT_NIGHT : SIGHT_DAY) * hidden;
    if (d > far) return 0;
    const ahead = (dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) / Math.max(0.1, d);
    if (ahead < 0.2 && d > HEAR * hidden) return 0;
    if (d > 4 && this.deps.zone?.nav.lineClear && !this.deps.zone.nav.lineClear(a.x, a.z, b.x, b.z)) return 0;
    return clamp(1.15 - d / far, 0.15, 1);
  }

  private look(s: Settlement, p: Beat, b: { x: number; z: number; yaw: number }): void {
    const me = this.sim.state.persons.get(this.sim.state.run.playerId);
    const combat = this.sim.services.combat;
    if (!me || me.death || me.flags.captive || this.quiet() || combat?.isFighting(me.id)) { this.forget(p); return; }
    const d = Math.hypot(s.x - b.x, s.z - b.z);
    if (d > s.radius + 90) { p.passed = false; p.inner = false; p.told = 0; p.seen = Math.max(0, p.seen - 0.1); if (this.asked?.beat === p) this.asked = null; return; }
    const f = footing(this.sim, s.id);
    const drawn = this.deps.player?.drawn?.() ?? false;
    const hidden = 1 - Math.min(0.75, me.might?.stealth ?? 0);
    const foe = f === 'enemy' || f === 'wanted';
    const nearDoor = !!p.door && Math.hypot(p.door.x - b.x, p.door.z - b.z) < p.door.r;
    const wanted = foe || (f === 'stranger' && (armedCompany(this.sim, drawn) || nearDoor));
    let rate = 0;
    const walls = !!s.walls?.length;
    for (const id of this.up(nearDoor ? this.men(p) : p.walkers.map((w) => w.id))) rate = Math.max(rate, this.sees(id, b, hidden));
    if (!wanted || ((nearDoor ? p.inner : p.passed) && !foe) || rate <= 0) {
      p.seen = Math.max(0, p.seen - 0.05);
      if (p.told && !wanted) p.told = 0;
      return;
    }
    const was = p.seen;
    p.seen = Math.min(1, p.seen + rate * (foe ? 0.35 : 0.28) * (drawn ? 1.5 : 1));
    const eye = this.nearest(p, b);
    if (was < 0.4 && p.seen >= 0.4 && eye) this.deps.zone?.say(eye, foe ? 'You there! Stand where I can see you!' : 'Who is that? Hold on a moment.', 3);
    if (p.seen < 1 || !eye) return;
    if (!foe) { if (this.asked?.beat !== p) this.ask(s, p, nearDoor ? 'ward' : 'edge', eye); return; }
    // an enemy: one shout while he is still outside; past the line there is no more talk
    const inside = d < s.radius * (walls ? 1.02 : 0.96) || nearDoor;
    if (!inside && p.told < GRACE) {
      if (p.told === 0) {
        this.deps.zone?.say(eye, 'An enemy! Not a step nearer, or we cut you down!', 4);
        this.notify('warn', `The watch of ${s.name} has seen you. Turn back: past their line they will attack.`);
      }
      p.told += TICK;
      if (p.told < GRACE || d > s.radius + 30) return;
    }
    this.alarm(s, p, eye);
  }

  private nearest(p: Beat, b: { x: number; z: number }): PersonId {
    let best = 0, bd = Infinity;
    for (const id of this.up(this.men(p))) { const a = this.deps.zone!.agent(id)!; const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < bd) { bd = d; best = id; } }
    return best;
  }

  private ask(s: Settlement, p: Beat, where: 'edge' | 'ward', eye: PersonId): void {
    const q = this.sim.state.persons.get(eye);
    const me = this.sim.state.run.playerId;
    const men = this.close(p, 45);
    this.asked = { beat: p, asker: { key: `${where}${s.id}`, title: where === 'ward' ? `The castle of ${s.name}` : `The bounds of ${s.name}`, who: q ? `${fullName(q)}, of the watch` : 'The watch', settlement: s.id, where, men: Math.max(1, men.length), level: p.level } };
    for (const id of men) this.deps.zone?.command(id, { kind: 'approach', target: me, distance: 3.2, gait: 'jog' });
    this.deps.zone?.say(eye, 'Halt!', 3);
    if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  /** Those of them within `r` of the player. */
  private close(p: Beat, r: number): PersonId[] {
    const b = this.deps.player?.body();
    return b ? this.up(this.men(p)).filter((id) => { const a = this.deps.zone!.agent(id)!; return Math.hypot(a.x - b.x, a.z - b.z) < r; }) : [];
  }

  private alarm(s: Settlement, p: Beat, eye: PersonId): void {
    const me = this.sim.state.run.playerId;
    const b = this.deps.player?.body();
    const combat = this.sim.services.combat;
    if (!b || !combat) return;
    p.alarm = true; p.seen = 0; p.told = 0;
    const men = this.close(p, 60);
    // and those of the garrison who are near enough to hear the shout
    for (const r of this.sim.state.residentsOf(s.id)) {
      if (men.length >= (s.kind === 'hamlet' ? 3 : s.kind === 'village' ? 5 : 8)) break;
      if (r.death || r.flags.captive || r.id === me || !/soldier|man_at_arms|sergeant|archer|crossbowman|knight/.test(r.career)) continue;
      const a = this.deps.zone?.agent(r.id);
      if (a && Math.hypot(a.x - b.x, a.z - b.z) < 70 && !combat.isFighting(r.id)) men.push(r.id);
    }
    if (!men.length) return;
    const id = combat.engage([{ faction: 'player', people: [me] }, { faction: 'patrol', people: men }], { at: { x: b.x, z: b.z }, reason: 'patrol' });
    if (!id) return;
    this.deps.zone?.say(eye, 'Enemy within the bounds! To arms!', 4);
    this.notify('danger', `The watch of ${s.name} is on you!`);
  }

  private forget(p: Beat): void {
    if (this.asked?.beat === p) this.asked = null;
    p.seen = 0;
  }

  meeting(): Meeting | null { return this.asked ? questionOf(this.sim, this.asked.asker) : null; }

  answer(id: string): { ok: boolean; message: string } {
    const q = this.asked;
    if (!q) return { ok: false, message: 'They have turned away.' };
    const v = judge(this.sim, q.asker, id, this.sim.rng('wilds').next());
    if (v.end === 'ask') return { ok: v.ok, message: v.message };
    this.asked = null;
    const men = this.close(q.beat, 45);
    if (men[0] && v.say) this.deps.zone?.say(men[0], v.say, 4);
    q.beat.seen = 0;
    if (q.asker.where === 'ward') { q.beat.inner = v.end === 'pass'; q.beat.passed ||= q.beat.inner; } else q.beat.passed = v.end === 'pass';
    const s = this.sim.world.settlements[q.beat.settlement];
    if (v.end === 'fight') { this.alarm(s, q.beat, men[0] ?? 0); return { ok: v.ok, message: v.message }; }
    // back to their round
    for (const w of q.beat.walkers) {
      if (!men.includes(w.id)) continue;
      const lead = q.beat.walkers.find((o) => o.pair === w.pair)!;
      const to = q.beat.ring[(w.at + 1) % q.beat.ring.length];
      this.deps.zone?.command(w.id, lead === w ? { kind: 'goto', x: to.x, z: to.z, gait: 'walk' } : { kind: 'follow', leader: lead.id, distance: 1.4 });
      w.stuck = 0;
    }
    for (const id2 of q.beat.wardens) if (men.includes(id2)) this.deps.zone?.command(id2, { kind: 'perform', anim: 'idle', mainHand: 'bill', seconds: 1e7 });
    // told to turn about: seen again inside the line, he is asked no second time
    if (v.end === 'leave') { q.beat.told = 0; q.beat.seen = q.asker.where === 'ward' ? -6 : -1.5; }
    // (before the castle of a city he is let by, and his arms are not: halls.ts)
    if (v.end === 'pass' && q.asker.where === 'ward') this.halls?.before(q.beat.settlement, men[0] ?? 0);
    return { ok: v.ok, message: v.message };
  }

  private hide(id: number, p: Beat): void {
    for (const m of this.men(p)) {
      this.deps.zone?.dismiss?.(m);
      const q = this.sim.state.persons.get(m);
      if (q && !q.death && !q.flags.captive) this.sim.state.forgetPerson(q);
    }
    if (this.asked?.beat === p) this.asked = null;
    this.beats.delete(id);
  }

  clear(): void { for (const [id, p] of this.beats) this.hide(id, p); this.asked = null; }
}
export type { Footing };
