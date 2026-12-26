// Those who belong to a place and ought to be found there (docs/INTERIORS.md §Who is within): the clergy of a church, men off duty in the
// barracks, and the lord's hunters going out with their bows and home with what they shot. They are there when the player comes near
// and gone behind him. In his own lord's towns the clergy bless him, and he goes the lighter for a day.
import { hash01 } from '../../core/math';
import type { AnimState, CarryLook, HeldItem } from '../../core/view';
import type { Interiors } from '../../agents/nav/interiors';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import type { CareerId } from '../careers';
import { formatMoney } from '../money';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { NONE, type BuildingState, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';
import type { Guards } from './guards';
import { WorkYards, type YardRound } from '../workyards';
import { footing } from './question';

interface Post { id: PersonId; x: number; z: number; y: number; yaw: number; anim: AnimState; main: HeldItem }
interface Hand { id: PersonId; round: YardRound; at: number; t: number; walk: boolean }
interface Hunt { settlement: number; men: PersonId[]; gate: { x: number; z: number }; wood: { x: number; z: number }; phase: 'out' | 'stalk' | 'home'; t: number; shots: number }
export type Blessing = 'michael' | 'maurice' | 'christopher' | 'all';
/** What each saint gives for the day (hero/index.ts totalStats). */
export const BLESSINGS: Readonly<Record<Blessing, { name: string; what: string }>> = {
  michael: { name: 'Saint Michael\'s blessing', what: 'your blows fall harder' },
  maurice: { name: 'Saint Maurice\'s blessing', what: 'your mail turns more, and you stand longer' },
  christopher: { name: 'Saint Christopher\'s blessing', what: 'the road is lighter under you' },
  all: { name: 'The blessing of all saints', what: 'a little of everything' },
};
export const OFFERING = 2;

const HOLY: ReadonlySet<string> = new Set(['church', 'chapel', 'cathedral', 'abbey_church']);
const CLERGY: ReadonlySet<string> = new Set(['priest', 'bishop', 'monk', 'abbot', 'prior', 'nun']);
const SHOW = 48, HIDE = 75, TICK = 0.5;

export class Folk {
  private readonly within = new Map<number, Post[]>();
  private readonly hunts = new Map<number, Hunt>();
  /** Mills with nobody about them: the hands who keep the stones fed while he is near (docs/WORKSHOPS.md §The mill). */
  private readonly mills = new Map<number, { idle: number; hands: Hand[] }>();
  private yards: WorkYards | null = null;
  private slow = 0;
  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly guards: Guards) {}

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = TICK;
    const b = this.deps.player?.body(), zone = this.deps.zone;
    if (!b || !zone?.summon) return;
    const inn = (zone.nav as unknown as { interiors?: Interiors }).interiors;
    for (const [id] of this.within) { const q = this.sim.state.buildings.get(id); if (!q || Math.hypot(q.x - b.x, q.z - b.z) > HIDE) this.empty(id); }
    if (inn) for (const l of inn.loaded.values()) {
      if (this.within.has(l.id) || Math.hypot(l.b.x - b.x, l.b.z - b.z) > SHOW) continue;
      if (HOLY.has(l.b.kind)) this.fill(inn, l.id, l.b, this.clergy(l.b));
      else if (l.b.kind === 'infirmary') this.fill(inn, l.id, l.b, ['monk', 'nun', 'monk']);
      else if (l.b.kind === 'barracks') this.fill(inn, l.id, l.b, ['man_at_arms', 'soldier', 'soldier', 'archer']);
    }
    this.hunt(b);
    this.mill(b);
  }

  private clergy(b: BuildingState): CareerId[] {
    return b.kind === 'cathedral' ? ['bishop', 'priest', 'monk', 'monk', 'priest'] : b.kind === 'abbey_church' ? ['abbot', 'monk', 'monk', 'monk'] : b.kind === 'church' ? ['priest', 'clerk', 'monk'] : ['priest'];
  }

  private fill(inn: Interiors, id: number, b: BuildingState, who: readonly CareerId[]): void {
    const zone = this.deps.zone!, l = inn.loaded.get(id)!, s = this.sim.world.settlements[b.settlement], rng = this.sim.rng('folk');
    const holy = HOLY.has(b.kind) || b.kind === 'infirmary', out: Post[] = [];
    const uses = holy ? ['preach', 'pray', 'read', 'stand', 'ring', 'sit'] : ['guard', 'eat', 'sit', 'stand', 'work', 'drink'];
    const spots = l.plan.spots.filter((q) => uses.includes(q.use)).sort((p, q) => uses.indexOf(p.use) - uses.indexOf(q.use) || Number(!!q.head) - Number(!!p.head));
    const o = { x: 0, z: 0 }, land = this.sim.services.hero?.landLevel?.(b.x, b.z) ?? 3;
    let k = 0;
    for (const career of who) {
      // a place nobody else has: neither one of these nor one of the house's own people
      let at: typeof spots[number] | null = null;
      for (; k < spots.length && !at; k++) {
        inn.toWorld(l, spots[k].x, spots[k].z, o);
        const y = l.y + spots[k].y;
        if (out.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < 1.1) || zone.agents().some((a) => Math.hypot(a.x - o.x, a.z - o.z) < 0.9 && Math.abs(a.y - y) < 1.5)) continue;
        at = spots[k];
      }
      if (!at) break;
      const q = createPerson(this.sim.state, rng, { culture: s.culture, sex: career === 'nun' ? 'f' : 'm', age: rng.range(career === 'bishop' || career === 'abbot' ? 50 : 24, career === 'bishop' ? 68 : 52), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career, stage: 1, tier: career === 'bishop' ? 5 : 3, estate: 'free' });
      q.flags.camp = true; q.flags.road = true;
      const arm: HeldItem = holy ? (career === 'clerk' || career === 'monk' && out.length % 2 ? 'none' : 'none') : 'none';
      if (!holy) { q.lvl = land + 1; q.inventory[career === 'archer' ? 'longbow' : 'sword'] = 1; }
      this.sim.state.touch(q);
      const anim: AnimState = at.use === 'pray' ? 'pray' : at.use === 'preach' ? 'talk' : (at.use === 'sit' || at.use === 'eat' || at.use === 'drink') && at.seat ? 'sit' : 'idle';
      const p: Post = { id: q.id, x: o.x, z: o.z, y: l.y + at.y, yaw: at.yaw + l.rot, anim, main: arm };
      out.push(p);
      zone.summon!(p.id, p.x, p.z, p.yaw, { main: p.main, off: 'none', y: p.y });
      zone.command(p.id, { kind: 'perform', anim, mainHand: p.main, seconds: 1e7 });
    }
    this.within.set(id, out);
    if (!holy) this.guards.join(b.settlement, out.map((p) => p.id));
  }
  private empty(id: number): void {
    const combat = this.sim.services.combat, list = this.within.get(id) ?? [];
    if (list.some((p) => combat?.isFighting(p.id))) return;
    for (const p of list) this.forget(p.id);
    this.within.delete(id);
  }
  private forget(id: PersonId): void {
    this.deps.zone?.dismiss?.(id);
    const q = this.sim.state.persons.get(id);
    if (q && !q.death && !q.flags.captive) this.sim.state.forgetPerson(q);
  }

  // ---- the mills ----
  private mill(b: { x: number; z: number }): void {
    const zone = this.deps.zone!, combat = this.sim.services.combat, day = this.sim.absDay % 1, work = day > 0.26 && day < 0.77;
    for (const [id, m] of this.mills) {
      const q = this.sim.state.buildings.get(id);
      if ((!q || !work || Math.hypot(q.x - b.x, q.z - b.z) > 110) && !m.hands.some((h) => combat?.isFighting(h.id))) { m.hands.forEach((h) => this.forget(h.id)); this.mills.delete(id); }
    }
    if (!work) return;
    const s = this.sim.world.nearestSettlement(b.x, b.z);
    for (const q of this.sim.state.buildingsAt.get(s.id) ?? []) {
      if ((q.kind !== 'windmill' && q.kind !== 'watermill') || q.construction < 1 || Math.hypot(q.x - b.x, q.z - b.z) > 85) continue;
      let m = this.mills.get(q.id);
      if (!m) { m = { idle: 0, hands: [] }; this.mills.set(q.id, m); }
      if (!m.hands.length) {
        // the place's own miller, if he is at it, needs no help
        if (zone.agents().some((a) => a.visible && Math.hypot(a.x - q.x, a.z - q.z) < 11 && a.personId !== this.sim.state.run.playerId)) { m.idle = 0; continue; }
        m.idle += TICK;
        const yard = (this.yards ??= new WorkYards(this.sim.world, this.sim.state)).of(q);
        if (m.idle < 2.5 || !yard) continue;
        for (const round of yard.rounds) {
          const p = createPerson(this.sim.state, this.sim.rng('folk'), { culture: s.culture, sex: 'm', age: this.sim.rng('folk').range(18, 55), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career: 'miller', stage: 1, tier: 2, estate: 'free' });
          p.flags.camp = true; p.flags.road = true;
          this.sim.state.touch(p);
          const at = round.stops[0];
          zone.summon!(p.id, at.x, at.z, at.yaw, { main: at.main, off: at.off });
          m.hands.push({ id: p.id, round, at: -1, t: 0, walk: false });
        }
      }
      for (const h of m.hands) {
        const a = zone.agent(h.id);
        if (!a || combat?.isFighting(h.id)) continue;
        h.t -= TICK;
        const stop = h.at < 0 ? null : h.round.stops[h.at];
        if (h.walk && stop && (Math.hypot(a.x - stop.x, a.z - stop.z) < 0.7 || h.t < 0)) {
          h.walk = false; h.t = stop.seconds;
          zone.command(h.id, { kind: 'perform', anim: stop.anim, mainHand: stop.main, seconds: stop.seconds + 1, yaw: stop.yaw } as never);
        } else if (!h.walk && h.t <= 0) {
          h.at = (h.at + 1) % h.round.stops.length;
          const next = h.round.stops[h.at];
          h.walk = true; h.t = 9;
          zone.command(h.id, { kind: 'goto', x: next.x, z: next.z });
          this.load(h.id, next.carry);
        }
      }
    }
  }
  /** What he carries on his way (a plain order to walk says nothing of it). */
  private load(id: PersonId, carry: CarryLook, main: HeldItem = 'none'): void {
    const ag = this.deps.zone!.agent(id) as unknown as { draw?: { carry: CarryLook; mainHand: HeldItem } } | undefined;
    if (ag?.draw) { ag.draw.carry = carry; ag.draw.mainHand = main; }
  }

  // ---- the hunters ----
  private hunt(b: { x: number; z: number }): void {
    const zone = this.deps.zone!, w = this.sim.world, day = this.sim.absDay % 1, combat = this.sim.services.combat;
    const s = w.nearestSettlement(b.x, b.z), near = Math.hypot(s.x - b.x, s.z - b.z) < s.radius + 260;
    for (const [id, h] of this.hunts) if (id !== s.id || !near) { if (!h.men.some((m) => combat?.isFighting(m))) { h.men.forEach((m) => this.forget(m)); this.hunts.delete(id); } }
    if (!near || s.kind === 'hamlet' || day < 0.27 || day > 0.78) return;
    let h = this.hunts.get(s.id);
    if (!h) {
      const wood = this.woodBy(s, b);
      if (!wood) return;
      const g = s.gates?.length ? [...s.gates].sort((p, q) => Math.hypot(p.x - wood.x, p.z - wood.z) - Math.hypot(q.x - wood.x, q.z - wood.z))[0] : null;
      const a = Math.atan2(wood.x - s.x, wood.z - s.z), gate = g ? { x: g.x, z: g.z } : { x: s.x + Math.sin(a) * s.radius * 0.5, z: s.z + Math.cos(a) * s.radius * 0.5 };
      const rng = this.sim.rng('folk'), men: PersonId[] = [];
      for (let i = 0; i < 2; i++) {
        const q = createPerson(this.sim.state, rng, { culture: s.culture, sex: 'm', age: rng.range(20, 48), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career: 'woodward', stage: 1, tier: 2, estate: 'free' });
        q.flags.camp = true; q.flags.road = true; q.inventory.longbow = 1; q.inventory.arrows = 12;
        this.sim.state.touch(q); men.push(q.id);
      }
      // (some way through their morning already when he first sees them)
      const phase = hash01(s.id, Math.floor(this.sim.absDay * 6)) < 0.5 ? 'stalk' : 'home';
      h = { settlement: s.id, men, gate, wood, phase, t: 0, shots: 0 };
      this.hunts.set(s.id, h);
      const o = { x: 0, z: 0 };
      men.forEach((m, i) => {
        let x = wood.x + i * 2.4, z = wood.z + i * 1.6;
        if (!zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 10, o)) { x = o.x; z = o.z; }
        zone.summon!(m, x, z, a, { main: 'longbow', off: 'none' });
      });
      this.go(h);
    }
    const lead = zone.agent(h.men[0]);
    if (!lead || h.men.some((m) => combat?.isFighting(m))) return;
    h.t += TICK;
    const to = h.phase === 'home' ? h.gate : h.wood;
    if (h.phase === 'stalk') { if (h.t > 24) { h.phase = 'home'; h.t = 0; this.go(h); } return; }
    if (Math.hypot(lead.x - to.x, lead.z - to.z) < 5 || h.t > 200) {
      if (h.phase === 'home') { this.deps.economy.deliver?.(h.settlement, 'meat', 30); h.phase = 'out'; if (Math.hypot(lead.x - b.x, lead.z - b.z) < 30) zone.say(h.men[0], 'A fat buck for the larder. Mind the blood.', 4); }
      else h.phase = 'stalk';
      h.t = 0; this.go(h);
    }
  }
  private go(h: Hunt): void {
    const zone = this.deps.zone!, [a, b] = h.men;
    if (h.phase === 'stalk') {
      const away = Math.atan2(h.wood.x - h.gate.x, h.wood.z - h.gate.z);
      zone.command(a, { kind: 'face', x: h.wood.x + Math.sin(away) * 30, z: h.wood.z + Math.cos(away) * 30 } as never);
      zone.command(a, { kind: 'perform', anim: 'shoot_bow', mainHand: 'longbow', seconds: 24 });
      zone.command(b, { kind: 'perform', anim: 'crouch' as AnimState, mainHand: 'longbow', seconds: 24 });
      return;
    }
    const to = h.phase === 'home' ? h.gate : h.wood, carry: CarryLook = h.phase === 'home' ? 'deer' : 'none';
    zone.command(a, { kind: 'goto', x: to.x, z: to.z, gait: 'walk' });
    this.load(a, carry, carry === 'none' ? 'longbow' : 'none');
    zone.command(b, { kind: 'follow', leader: a, distance: 1.8 });
  }
  /** The edge of the nearest wood, outside the walls. */
  private woodBy(s: { id: number; x: number; z: number; radius: number }, b: { x: number; z: number }): { x: number; z: number } | null {
    const w = this.sim.world, a0 = Math.atan2(b.x - s.x, b.z - s.z);
    for (const r of [60, 110, 170, 240]) for (let i = 0; i < 12; i++) {
      const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, x = s.x + Math.sin(a) * (s.radius + r), z = s.z + Math.cos(a) * (s.radius + r);
      if (w.forestAt(x, z) > 0.18 && w.waterSurfaceAt(x, z) === null && this.deps.zone!.nav.walkable(x, z)) return { x, z };
    }
    return null;
  }

  // ---- blessings ----
  list(target: TargetRef, out: ActionOption[]): void {
    const H = this.sim.services.hero;
    if (!H?.save?.() || (target.kind !== 'person' && target.kind !== 'building')) return;
    const at = this.place(target);
    if (!at) return;
    const me = this.sim.state.persons.get(this.sim.state.run.playerId)!, has = H.blessing?.();
    const o: ActionOption = { id: 'wilds.bless', provider: 'wilds', label: `Ask a blessing (${formatMoney(OFFERING)})`, category: 'talk', target, enabled: true, seconds: 2.2, anim: 'pray', range: target.kind === 'person' ? 4 : 14, priority: target.kind === 'person' ? 22 : 49,
      preview: `${BLESSINGS[at.what].name}: for a day, ${BLESSINGS[at.what].what}.` };
    if (footing(this.sim, at.settlement) !== 'ours') { o.enabled = false; o.reason = 'They keep their blessing for their own lord\'s people'; }
    else if (has) { o.enabled = false; o.reason = `You go under ${BLESSINGS[has.what as Blessing].name} already`; }
    else if (me.money < OFFERING) { o.enabled = false; o.reason = 'You have nothing to offer'; }
    out.push(o);
  }
  complete(o: ActionOption, fraction: number): ActionOutcome | null {
    if (o.id !== 'wilds.bless') return null;
    const at = this.place(o.target), me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!at || !me || fraction < 1 || me.money < OFFERING) return { ok: false };
    me.money -= OFFERING;
    this.sim.state.touch(me);
    this.sim.services.hero?.bless?.(at.what);
    const p = o.target.kind === 'person' ? o.target.id : this.within.get(at.building)?.find((q) => CLERGY.has(this.sim.state.persons.get(q.id)?.career ?? ''))?.id;
    if (p) this.deps.zone?.say(p, 'Go with God, and come back on your own feet.', 4);
    return { ok: true, message: `${BLESSINGS[at.what].name}: until this time tomorrow, ${BLESSINGS[at.what].what}.` };
  }
  private place(t: TargetRef): { settlement: number; building: number; what: Blessing } | null {
    let b: BuildingState | undefined;
    if (t.kind === 'building') { b = this.sim.state.buildings.get(t.id); if (!b || !HOLY.has(b.kind)) return null; }
    else if (t.kind === 'person') {
      const q = this.sim.state.persons.get(t.id);
      if (!q || q.death || !CLERGY.has(q.career)) return null;
      const at = this.deps.zone?.agent(q.id);
      let bd = Infinity;
      for (const c of this.sim.state.buildingsAt.get(q.settlement) ?? []) { if (!HOLY.has(c.kind)) continue; const d = at ? Math.hypot(c.x - at.x, c.z - at.z) : 0; if (d < bd) { bd = d; b = c; } }
      if (!b) return { settlement: q.settlement, building: -1, what: 'christopher' };
    }
    if (!b) return null;
    return { settlement: b.settlement, building: b.id, what: b.kind === 'cathedral' || b.kind === 'abbey_church' ? 'all' : (['michael', 'maurice', 'christopher'] as const)[Math.floor(hash01(b.id, 77) * 3)] };
  }

  clear(): void { for (const l of this.within.values()) for (const p of l) this.forget(p.id); this.within.clear(); for (const h of this.hunts.values()) h.men.forEach((m) => this.forget(m)); this.hunts.clear(); for (const m of this.mills.values()) m.hands.forEach((h) => this.forget(h.id)); this.mills.clear(); }
}
