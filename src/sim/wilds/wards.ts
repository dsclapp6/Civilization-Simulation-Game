// The gate of a castle (docs/ROADS.md §At a castle's gate). A castle is somebody's house: four of the garrison stand at its gate by day and by
// night, and nobody goes in who has not been let in. One of the lord's own people walks through with a nod. A stranger is stopped and asked;
// a friend of the lord's or a knight people have heard of is let by until tomorrow, anybody else must talk or pay his way past, or turn
// about. Whoever is seen inside without leave is told so once, and then they are on him (guards.ts `watch`). An enemy need not ask.
import { pointInPolygon } from '../../core/math';
import { isNight } from '../../core/time';
import { underArms, warAt } from '../military/underArms';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { NONE, fullName, type PersonId } from '../state';
import type { Settlement } from '../../world/types';
import type { Wave3Deps } from '../wave3deps';
import type { Guards } from './guards';
import { called, KNOWN, received, type Halls } from './halls';
import type { Meeting } from './parties';
import { footing, judge, questionOf, type Asker } from './question';

interface Post { settlement: number; x: number; z: number; yaw: number; men: PersonId[] }
const SHOW = 130, HIDE = 170, ASK = 10, AHEAD = 0.55, TICK = 0.25;
export { KNOWN };

export function insideCastle(s: Settlement, x: number, z: number): boolean { return s.kind === 'castle' && !!s.walls && pointInPolygon(x, z, s.walls); }

export class Wards {
  private readonly posts = new Map<number, Post>();
  /** Until what day he may come and go at each castle. */
  private readonly leave = new Map<number, number>();
  private asked: { post: Post; asker: Asker } | null = null;
  private refused = -1;
  private last: { x: number; z: number } | null = null;
  private slow = 0;
  quiet: () => boolean = () => false;
  /** Where the arms of those who are let in hang (halls.ts). */
  halls: Halls | null = null;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly guards: Guards, private readonly notify: (kind: 'info' | 'warn' | 'danger', text: string) => void) {}

  /** May he be inside this castle? */
  mayEnter(sid: number): boolean { return (this.leave.get(sid) ?? 0) > this.sim.absDay || !!this.halls?.within(sid) || footing(this.sim, sid) === 'ours'; }
  grant(sid: number, days = 1): void { this.leave.set(sid, this.sim.absDay + days); }

  step(dt: number): void {
    if ((this.slow -= dt) > 0) return;
    this.slow = TICK;
    const b = this.deps.player?.body(), zone = this.deps.zone, combat = this.sim.services.combat;
    const me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!b || !zone?.summon || !me) return;
    const was = this.last;
    this.last = { x: b.x, z: b.z };
    for (const [id, p] of this.posts) {
      const storm = underArms(this.sim) && warAt(this.sim, id);
      if ((storm || Math.hypot(p.x - b.x, p.z - b.z) > HIDE) && !p.men.some((m) => combat?.isFighting(m))) this.hide(id, p);
    }
    const s = this.sim.world.nearestSettlement(b.x, b.z);
    if (s.kind !== 'castle' || !s.gates?.length || warAt(this.sim, s.id)) { this.asked = null; return; }
    const g = s.gates[0], far = Math.hypot(g.x - b.x, g.z - b.z);
    if (far > SHOW) { this.asked = null; this.refused = -1; return; }
    const p = this.posts.get(s.id) ?? this.muster(s);
    this.stand(p, b);
    if (me.death || me.flags.captive || this.quiet() || combat?.isFighting(me.id)) { this.asked = null; return; }
    const inside = insideCastle(s, b.x, b.z);
    // set down within: a game taken up again, or up out of the ground (somebody let him in, or nobody saw him); a journey ends before the gate
    if (inside && (!was || Math.hypot(b.x - was.x, b.z - was.z) > 40)) {
      if (was && this.deps.player?.travel?.() && !this.mayEnter(s.id)) { const w = Math.atan2(g.x - s.x, g.z - s.z), o = { x: g.x + Math.sin(w) * 16, z: g.z + Math.cos(w) * 16 }; if (!zone.nav.walkable(o.x, o.z)) zone.nav.nearestWalkable(o.x, o.z, 12, o); this.deps.player.placeAt?.(o.x, o.z, w + Math.PI); this.last = { ...o }; return; }
      this.grant(s.id); return;
    }
    if (this.refused === s.id && far > 34) this.refused = -1;
    const pace = was ? Math.min(24, Math.hypot(b.x - was.x, b.z - was.z) / TICK) : 0;
    if (this.asked) { if (far > ASK + 26) this.asked = null; return; }
    if (inside || far > ASK + pace * AHEAD || this.refused === s.id || this.mayEnter(s.id)) return;
    const eye = this.up(p)[0];
    if (!eye) return; // (nobody left to ask)
    const f = footing(this.sim, s.id);
    if (f === 'enemy') { this.guards.set(s.id, eye, 'An enemy at the gate! Drop the bar! To arms!'); return; }
    this.ask(s, p, eye);
  }

  private up(p: Post): PersonId[] { return p.men.filter((id) => { const q = this.sim.state.persons.get(id); return !!q && !q.death && !q.flags.captive && q.health.hp > 0.25 && !!this.deps.zone?.agent(id); }); }

  private muster(s: Settlement): Post {
    const g = s.gates![0], yaw = Math.atan2(g.x - s.x, g.z - s.z), rng = this.sim.rng('wilds');
    const level = (this.sim.services.hero?.landLevel?.(s.x, s.z) ?? 3) + 3, men: PersonId[] = [];
    for (let i = 0; i < 4; i++) {
      const q = createPerson(this.sim.state, rng, { culture: s.culture, sex: 'm', age: rng.range(22, 46), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career: i === 0 ? 'sergeant' : i < 3 ? 'man_at_arms' : 'archer', stage: 1, tier: 3, estate: 'free' });
      q.flags.camp = true; q.flags.road = true;
      q.lvl = level + (i === 0 ? 1 : 0);
      q.inventory[i < 3 ? 'spear' : 'longbow'] = 1;
      if (i === 3) { q.inventory.arrows = 24; q.inventory.dagger = 1; }
      this.sim.state.touch(q);
      men.push(q.id);
    }
    const p: Post = { settlement: s.id, x: g.x, z: g.z, yaw, men };
    this.posts.set(s.id, p);
    return p;
  }

  /** Two on each side of the way in, before the gatehouse. */
  private stand(p: Post, b: { x: number; z: number }): void {
    const zone = this.deps.zone!, o = { x: 0, z: 0 };
    p.men.forEach((id, i) => {
      const q = this.sim.state.persons.get(id);
      if (!q || q.death || q.flags.captive || zone.agent(id)) return;
      const side = i % 2 ? 2.7 : -2.7, back = i < 2 ? 1 : 3.4;
      let x = p.x - Math.sin(p.yaw) * back + Math.cos(p.yaw) * side, z = p.z - Math.cos(p.yaw) * back - Math.sin(p.yaw) * side;
      if (!zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 5, o)) { x = o.x; z = o.z; }
      if (Math.hypot(x - b.x, z - b.z) < 9) return; // (nobody appears before his eyes)
      const main = i < 3 ? 'bill' : 'longbow';
      zone.summon!(id, x, z, p.yaw, { main, off: 'none', torch: i === 1 && isNight(this.sim.absDay) } as never);
      zone.command(id, { kind: 'perform', anim: 'idle', mainHand: main, seconds: 1e7 });
    });
  }

  private ask(s: Settlement, p: Post, eye: PersonId): void {
    const q = this.sim.state.persons.get(eye), me = this.sim.state.run.playerId;
    this.asked = { post: p, asker: { key: `castle${s.id}`, title: `The gate of ${s.name}`, who: q ? `${fullName(q)}, sergeant of the gate` : 'The guard', settlement: s.id, where: 'ward', men: this.up(p).length, level: q?.lvl ?? 4 } };
    this.up(p).slice(0, 2).forEach((id) => this.deps.zone!.command(id, { kind: 'approach', target: me, distance: 2.6, gait: 'walk' }));
    this.deps.zone!.say(eye, 'Halt! Nobody goes in here unbidden.', 3.5);
    if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  meeting(): Meeting | null { return this.asked ? questionOf(this.sim, this.asked.asker) : null; }

  answer(id: string): { ok: boolean; message: string } {
    const a = this.asked;
    if (!a) return { ok: false, message: 'They have turned away.' };
    const known = id === 'honest' && footing(this.sim, a.asker.settlement) === 'stranger' && (this.sim.services.hero?.save()?.renown ?? 0) >= KNOWN;
    const v = known ? { ok: true, message: 'They have heard of you. The gate is open to you until tomorrow.', end: 'pass' as const, say: 'That name we know. Our lord will be glad of the company. Go in, sir.' } : judge(this.sim, a.asker, id, this.sim.rng('wilds').next());
    if (v.end === 'ask') return { ok: v.ok, message: v.message };
    this.asked = null;
    const men = this.up(a.post), zone = this.deps.zone!;
    if (men[0] && v.say) zone.say(men[0], v.say, 4);
    if (v.end === 'fight') { this.guards.set(a.asker.settlement, men[0] ?? 0, v.say || 'To arms!'); return { ok: v.ok, message: v.message }; }
    // (in he may go; his arms hang at the gate until he comes out: halls.ts)
    if (v.end === 'pass') { if (this.halls && this.sim.services.hero?.active()) { const p = a.post, s = this.sim.world.settlements[p.settlement]; this.refused = s.id; this.halls.disarm({ sid: s.id, bid: 0, x: p.x, z: p.z, name: `the gate of ${s.name}` }, men[0] ?? 0, () => undefined); } else this.grant(a.asker.settlement); }
    else { this.refused = a.asker.settlement; this.notify('info', 'They will not let you in. Inside without leave, you are fair game.'); }
    for (const id2 of men) { zone.dismiss?.(id2); }
    this.stand(a.post, { x: 1e9, z: 1e9 });
    return { ok: v.ok, message: v.message };
  }

  /** The men at the gate of a castle (guards.ts counts them among the garrison). */
  menAt(sid: number): PersonId[] { const p = this.posts.get(sid); return p ? this.up(p) : []; }

  private hide(id: number, p: Post): void {
    for (const m of p.men) {
      this.deps.zone?.dismiss?.(m);
      const q = this.sim.state.persons.get(m);
      if (q && !q.death && !q.flags.captive) this.sim.state.forgetPerson(q);
    }
    if (this.asked?.post === p) this.asked = null;
    this.posts.delete(id);
  }
  clear(): void { for (const [id, p] of this.posts) this.hide(id, p); this.asked = null; this.last = null; }
}
