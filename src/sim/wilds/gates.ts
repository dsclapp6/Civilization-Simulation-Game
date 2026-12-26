// The levy at the gates (owner's pass, Dec 2026; docs/ROADS.md): two wardens stand at each gate of a walled city or town, and a stranger
// pays to come in — once a day, twice as much with a horse, less where he is liked and nothing where he is honoured, more where he is
// distrusted. Where he is hated the gate is shut to him until he makes amends. One who walks in without paying has the wardens on him.
import { underArms, warAt } from '../military/underArms';
import { pointInPolygon } from '../../core/math';
import { formatMoney } from '../money';
import { createPerson } from '../people';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import type { Simulation } from '../sim';
import { amendsFor, HATED, type StandingRuntime } from '../standing';
import { NONE, type Person, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';
import type { Meeting } from './parties';
import type { Fronts } from './fronts';

interface Post { key: string; settlement: number; x: number; z: number; yaw: number; men: PersonId[]; shown: boolean }
type Note = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string) => void;

/** How near a gate its wardens are to be seen, and how near the stranger is stopped (m): sooner, the faster he comes. */
const SHOW = 130, ASK = 11, ASK_AHEAD = 0.6;
/** How far past the gate one gets before the wardens come after him (m), and the seconds he has to think better of it. */
const LET = 14, GRACE = 7;
const TICK = 0.25;

export class Gates {
  private readonly posts = new Map<string, Post>();
  private slow = 0;
  private last: { x: number; z: number; inside: number } | null = null;
  /** The gate the question was asked at, and the one turned away from (no question again till he has gone off and come back). */
  private asked: Post | null = null;
  private refused = '';
  private dodging: { post: Post; t: number } | null = null;
  /** A city he has fought or slipped his way into: it is not asked again till he has left it. */
  private slipped = -1;
  quiet: () => boolean = () => false;
  /** The cities at war, whose gates are not open to a stranger for the levy alone (fronts.ts). */
  fronts: Fronts | null = null;

  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly standing: StandingRuntime, private readonly notify: Note,
  ) {}

  private me(): Person | undefined { return this.sim.state.persons.get(this.sim.state.run.playerId); }

  /** The walled place (x, z) lies inside of, or −1. */
  insideOf(x: number, z: number): number {
    const s = this.sim.world.nearestSettlement(x, z);
    return s.walls && s.gates?.length && (s.kind === 'city' || s.kind === 'town') && pointInPolygon(x, z, s.walls) ? s.id : -1;
  }

  /** He is on a horse that has no leave to go in there. */
  private horseBarred(s: number): boolean {
    if (!this.deps.player?.mounted?.()) return false;
    const h = this.standing.horse(s);
    return h.needed && !h.held;
  }

  private postsNear(x: number, z: number): Post[] {
    const out: Post[] = [];
    for (const s of this.sim.world.settlements) {
      if (!s.gates?.length || !s.walls || (s.kind !== 'city' && s.kind !== 'town')) continue;
      if (Math.hypot(s.x - x, s.z - z) > s.radius + SHOW + 80) continue;
      s.gates.forEach((g, i) => {
        if (Math.hypot(g.x - x, g.z - z) > SHOW) return;
        const key = `${s.id}:${i}`;
        let p = this.posts.get(key);
        if (!p) {
          const yaw = Math.atan2(g.x - s.x, g.z - s.z);
          p = { key, settlement: s.id, x: g.x + Math.sin(yaw) * 5.5, z: g.z + Math.cos(yaw) * 5.5, yaw, men: [], shown: false };
          this.posts.set(key, p);
        }
        out.push(p);
      });
    }
    return out.sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
  }

  private alive(p: Post): PersonId[] { return p.men.filter((id) => { const q = this.sim.state.persons.get(id); return !!q && !q.death; }); }

  private show(p: Post): void {
    const zone = this.deps.zone;
    if (!zone?.summon) return;
    if (!p.men.length) {
      const s = this.sim.world.settlements[p.settlement];
      const rng = this.sim.rng('wilds');
      const hero = this.sim.services.hero?.levelFor(this.sim.state.run.playerId) ?? 1;
      for (let i = 0; i < (s.kind === 'city' ? 4 : 3); i++) {
        const q = createPerson(this.sim.state, rng, {
          culture: s.culture, sex: 'm', age: rng.range(24, 46), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE,
          career: i === 0 ? 'sergeant' : 'soldier', stage: 1, tier: 3, estate: 'free',
        });
        q.flags.camp = true; q.flags.road = true;
        q.lvl = Math.max(3, hero + 1);
        this.sim.state.touch(q);
        p.men.push(q.id);
      }
    }
    const o = { x: 0, z: 0 };
    this.alive(p).forEach((id, i) => {
      if (zone.agent(id)) return;
      const side = i % 2 ? 2.6 : -2.6, back = i < 2 ? 0 : 2.6;
      let x = p.x - Math.cos(p.yaw) * side - Math.sin(p.yaw) * back, z = p.z + Math.sin(p.yaw) * side - Math.cos(p.yaw) * back;
      if (!zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 6, o)) { x = o.x; z = o.z; }
      zone.summon!(id, x, z, p.yaw, { main: 'bill', off: 'none' });
      zone.command(id, { kind: 'perform', anim: 'idle', mainHand: 'bill', seconds: 1e7 });
    });
    p.shown = true;
  }

  private hide(p: Post): void {
    for (const id of p.men) {
      this.deps.zone?.dismiss?.(id);
      const q = this.sim.state.persons.get(id);
      if (q && !q.death && !q.flags.captive) this.sim.state.forgetPerson(q);
    }
    p.men.length = 0;
    p.shown = false;
  }

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = TICK;
    // a storm: the wardens are on the walls, not at the gate with their hands out
    if (underArms(this.sim) && this.posts.size) for (const p of this.posts.values()) if (p.shown && !p.men.some((id) => this.sim.services.combat?.isFighting(id)) && warAt(this.sim, p.settlement)) this.hide(p);
    const b = this.deps.player?.body();
    const me = this.me();
    if (!b || !me || me.death) return;
    const combat = this.sim.services.combat;
    const near = this.postsNear(b.x, b.z);
    for (const p of this.posts.values()) if (p.shown && !near.includes(p) && !p.men.some((id) => combat?.isFighting(id))) this.hide(p);
    for (const p of near) if (!warAt(this.sim, p.settlement)) this.show(p);
    const inside = this.insideOf(b.x, b.z);
    const was = this.last;
    this.last = { x: b.x, z: b.z, inside };
    if (me.flags.captive || this.quiet() || combat?.isFighting(me.id)) { this.dodging = null; this.asked = null; return; }
    if (inside < 0) this.slipped = -1;
    // set down inside (a journey skipped, a scene of the tale): the levy was paid on the way in, if there was the money
    if (was && inside >= 0 && was.inside !== inside && Math.hypot(b.x - was.x, b.z - was.z) > 40) { this.arrived(inside); return; }
    const dist = (p: Post): number => Math.hypot(p.x - b.x, p.z - b.z);
    const pace = was ? Math.min(24, Math.hypot(b.x - was.x, b.z - was.z) / TICK) : 0;
    const gate = near[0] && dist(near[0]) < ASK + pace * ASK_AHEAD ? near[0] : null;
    if (this.refused && (!near[0] || dist(near[0]) > 34)) this.refused = '';
    if (gate && inside < 0 && gate.key !== this.refused && this.asked !== gate) this.ask(gate, me);
    // (called out to from afar, a rider draws rein short of the gate: the question stands until he has gone away from it)
    else if (!gate && this.asked && !this.dodging && dist(this.asked) > ASK + 24 * ASK_AHEAD + 6) this.asked = null;
    if (was && was.inside < 0 && inside >= 0 && this.slipped !== inside) this.entered(inside, near);
    if (this.dodging) this.chase(inside, dist(this.dodging.post), b, me);
  }

  // ---- a gate that is shut (at night while the lord is at war, or in arms) ----

  /** Why the watch will not open to him, or null. */
  private whyShut(building: number): string | null {
    const me = this.me();
    const b = this.sim.state.buildings.get(building);
    if (!me || !b) return 'There is nobody at the gate.';
    const mil = this.sim.services.military;
    const s = this.sim.world.settlements[b.settlement];
    const at = this.deps.player?.body();
    const within = !!at && !!s?.walls && pointInPolygon(at.x, at.z, s.walls);
    if (this.sim.services.combat?.isFighting(me.id)) return 'Not in the middle of a fight.';
    if (mil?.alertOf?.(b.settlement) === 'assault') return 'The walls are under attack: nobody lifts the bar now.';
    if (within) return null;
    if (this.standing.toll(b.settlement)?.barred) return 'They know what you did here. The bar stays down.';
    const lord = mil?.holderOf?.(b.settlement) ?? 0;
    if (lord && me.house && mil?.hostile?.(me.house, lord)) return 'You are of a House they are at war with.';
    return null;
  }

  /** Before a shut gate: ask the watch to let him through by the wicket. */
  list(target: TargetRef, out: ActionOption[]): void {
    if (target.kind !== 'self') return;
    const b = this.deps.player?.body();
    if (!b || b.walk) return;
    const g = this.deps.zone?.nav.shutGate?.(b.x, b.z, 9.5);
    if (!g) return;
    const no = this.whyShut(g.building);
    out.push({
      id: 'wilds.wicket', provider: 'wilds', label: 'Call to the watch to open', category: 'talk', target, enabled: !no, reason: no ?? undefined, seconds: 1.6, range: 999, priority: 44,
      preview: 'The gate is barred. They let a friend through by the wicket.', data: g.building,
    });
  }

  complete(o: ActionOption, fraction: number): ActionOutcome | null {
    if (o.id !== 'wilds.wicket') return null;
    const p = this.deps.player, b = p?.body();
    const g = b && this.deps.zone?.nav.shutGate?.(b.x, b.z, 11);
    if (!p || !b || fraction < 1) return { ok: false };
    if (!g) return { ok: true, message: 'The gate stands open.' };
    const no = this.whyShut(g.building);
    if (no) return { ok: false, message: no };
    p.placeAt(g.ox, g.oz, Math.atan2(g.ox - g.x, g.oz - g.z));
    return { ok: true, message: 'The wicket opens, and is barred again behind you.' };
  }

  private ask(gate: Post, me: Person): void {
    const t = this.standing.toll(gate.settlement);
    if (!t || (t.paid && !t.barred && !this.horseBarred(gate.settlement)) || warAt(this.sim, gate.settlement)) return;
    this.asked = gate;
    const w = this.alive(gate)[0];
    if (w) {
      this.deps.zone?.command(w, { kind: 'face', target: me.id });
      this.deps.zone?.say(w, t.barred ? 'Not you. The gate is shut to you.' : !t.paid && this.fronts?.strict(gate.settlement) ? 'Stand where you are! Who sends you?' : this.horseBarred(gate.settlement) ? 'Halt! No horses in the streets without a permit.' : 'Halt! The levy, before you pass.', 4);
    }
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  /** In through a gate, and nothing paid. */
  private entered(inside: number, near: readonly Post[]): void {
    const t = this.standing.toll(inside);
    const post = near.find((p) => p.settlement === inside);
    if (!t || (t.paid && !t.barred && !this.horseBarred(inside)) || !post || warAt(this.sim, inside)) return;
    // he came by so fast that nobody had time to ask: they call him back first
    if (post.key !== this.refused && this.deps.zone?.agent(this.alive(post)[0] ?? 0)) { this.ask(post, this.me()!); return; }
    this.runIn(post, t);
  }

  private runIn(post: Post, t: { pence: number; barred: boolean; paid: boolean }): void {
    this.dodging = { post, t: 0 };
    this.notify('danger', t.barred ? 'The gate was shut to you. The wardens are coming!' : t.paid ? 'You have no permit for the horse. Get down, or ride out again, or the wardens will have you off it.' : `You have not paid the levy (${formatMoney(t.pence)}). Go back to the warden, or fight him.`);
    const w = this.alive(post)[0];
    if (w) this.deps.zone?.say(w, t.paid ? 'You there! Off that horse!' : 'You there! Stop! The levy!', 3);
  }

  private chase(inside: number, far: number, b: { x: number; z: number }, me: Person): void {
    const c = this.dodging!;
    c.t += TICK;
    const t = this.standing.toll(c.post.settlement);
    if (inside !== c.post.settlement || !t || (t.paid && !t.barred && !this.horseBarred(inside))) { this.dodging = null; return; }
    if (c.t < (t.barred ? 1.5 : GRACE) || far < LET) return;
    this.dodging = null;
    this.slipped = c.post.settlement;
    const men = this.alive(c.post).filter((id) => !!this.deps.zone?.agent(id));
    if (men.length) {
      const id = this.sim.services.combat?.engage([{ faction: 'player', people: [me.id] }, { faction: 'defenders', people: men }], { at: { x: b.x, z: b.z }, reason: 'assault', yieldAllowed: true });
      if (id) this.deps.zone?.say(men[0], 'Gate-breaker! Take him!', 3);
    }
    this.standing.change(c.post.settlement, -8, 'you forced the gate', 0.2);
  }

  /** Arrived within the walls without passing a gate on foot: pays what was owed, quietly. */
  private arrived(s: number): void {
    const t = this.standing.toll(s);
    const me = this.me();
    if (!t || !me || t.barred) return;
    const ridden = this.horseBarred(s), due = (t.paid ? 0 : t.pence) + (ridden ? this.standing.horse(s).bribe : 0);
    if (!due) return;
    if (me.money < due) { this.slipped = s; return; }
    if (ridden) this.standing.permitHorse(s, 0);
    me.money -= due;
    this.sim.state.touch(me);
    this.standing.payToll(s);
    this.notify('loss', `You paid ${formatMoney(due)} at the gate of ${this.sim.world.settlements[s].name}${ridden ? ', for yourself and to have the horse let in' : ''}.`);
  }

  meeting(): Meeting | null {
    const g = this.asked;
    const me = this.me();
    if (!g || !me || underArms(this.sim) || warAt(this.sim, g.settlement)) return null;
    const t = this.standing.toll(g.settlement), ridden = this.horseBarred(g.settlement);
    if (!t || (t.paid && !t.barred && !ridden)) return null;
    const s = this.sim.world.settlements[g.settlement];
    const st = this.standing.of(s.id);
    if (t.barred) {
      const fine = amendsFor(st);
      return {
        key: `gate${g.key}b`, title: `The gate of ${s.name}`, who: 'The gate is shut to you', icon: 'shield', line: 'We know what you did. You do not come in here.',
        options: [
          { id: 'amends', label: `Pay amends: ${formatMoney(fine)}`, detail: 'For the widows, and for the reeve. They will not love you for it, but the gate will open.', enabled: me.money >= fine, reason: 'You have not so much.', tone: 'primary' },
          { id: 'leave', label: 'Turn away', enabled: true },
        ],
      };
    }
    const war = t.paid ? null : this.fronts?.strict(s.id);
    if (war) {
      return {
        key: `gate${g.key}w`, title: `The gate of ${s.name}`, who: 'Spears are lowered at you', icon: 'shield',
        line: `We are at war with ${war.foe.name}, and their spies come in all coats. No stranger passes.`,
        options: [
          { id: 'word', label: 'Give your word that you are no spy', detail: war.heard ? 'They have heard you today, and did not believe it.' : 'They may believe you. If they do not, they will not hear it again today.', enabled: !war.heard, reason: 'They have heard you today.', tone: 'primary' },
          { id: 'spy', label: `Slip the sergeant ${formatMoney(war.bribe)}`, detail: 'He is sure he knows your face.', enabled: me.money >= war.bribe, reason: 'You have not so much.' },
          { id: 'leave', label: 'Turn away', detail: 'There are other ways into a city than its gate.', enabled: true },
        ],
      };
    }
    if (ridden) {
      const h = this.standing.horse(s.id), levy = t.paid ? 0 : t.pence, foot = t.paid ? 0 : Math.ceil(t.pence / 2);
      const with_ = levy ? `, with the levy of ${formatMoney(levy)}` : '';
      return {
        key: `gate${g.key}h`, title: `The gate of ${s.name}`, who: 'The warden takes hold of your bridle', icon: 'horse',
        line: 'No strange horse goes in without the reeve\'s permit. They foul the streets, and they trample children.',
        options: [
          { id: 'permit', label: `Buy a permit: ${formatMoney(h.permit + levy)}`, detail: `Sealed by the reeve, good for ninety days${with_}.`, enabled: me.money >= h.permit + levy, reason: 'You have not so much.', tone: 'primary' },
          { id: 'bribe', label: `Slip him ${formatMoney(h.bribe + levy)}`, detail: `He looks the other way, today only${with_}.`, enabled: me.money >= h.bribe + levy, reason: 'You have not so much.' },
          { id: 'foot', label: foot ? `Leave the horse, and pay ${formatMoney(foot)}` : 'Leave the horse here', detail: 'It waits by the gate, and comes when you whistle outside the walls.', enabled: me.money >= foot, reason: 'You have not so much.' },
          { id: 'leave', label: 'Not today', enabled: true },
        ],
      };
    }
    const horse = this.deps.player?.mounted?.() ? ' for a man and his horse' : '';
    return {
      key: `gate${g.key}`, title: `The gate of ${s.name}`, who: 'The warden holds out his hand', icon: 'coin',
      line: `The levy is ${formatMoney(t.pence)}${horse}. ${st <= -15 ? 'Double, for the likes of you.' : st >= 15 ? 'Half, since it is you.' : 'It pays for the walls.'}`,
      options: [
        { id: 'pay', label: `Pay ${formatMoney(t.pence)}`, detail: 'Good until the day is out, at every gate.', enabled: me.money >= t.pence, reason: 'You have not so much.', tone: 'primary' },
        { id: 'leave', label: 'Not today', detail: 'Walk in without paying and the wardens will come after you.', enabled: true },
      ],
    };
  }

  answer(id: string): { ok: boolean; message: string } {
    const g = this.asked;
    const me = this.me();
    if (!g || !me) return { ok: false, message: 'The warden has turned away.' };
    const s = this.sim.world.settlements[g.settlement];
    const t = this.standing.toll(g.settlement);
    const w = this.alive(g)[0] ?? 0;
    const amends = id === 'amends';
    if (amends || (id === 'pay' && t && !t.barred)) {
      const have = this.standing.of(s.id);
      const price = amends ? amendsFor(have) : t!.pence;
      if (me.money < price) return { ok: false, message: 'You have not so much.' };
      me.money -= price;
      this.sim.state.touch(me);
      if (amends) this.standing.change(s.id, HATED + 15 - have, 'you paid amends', 0.4);
      this.standing.payToll(s.id);
      this.asked = null; this.dodging = null;
      this.deps.zone?.say(w, amends ? 'The reeve has your silver. Go in, and go softly.' : 'Pass, and keep the peace.', 4);
      return { ok: true, message: amends ? 'The gate opens.' : `You pay the levy of ${formatMoney(price)}. ${s.name} is open to you today.` };
    }
    if (id === 'word' || id === 'spy') {
      const war = this.fronts?.strict(s.id);
      if (!war) return { ok: false, message: 'The warden has turned away.' };
      if (id === 'word' && !this.fronts!.plead(s.id)) {
        this.deps.zone?.say(w, 'That is what the last one said. Off with you!', 4);
        this.refused = g.key; this.asked = null;
        return { ok: true, message: 'They do not believe you. The gate stays shut.' };
      }
      if (id === 'spy') { if (me.money < war.bribe) return { ok: false, message: 'You have not so much.' }; me.money -= war.bribe; this.sim.state.touch(me); }
      this.standing.payToll(s.id);
      this.asked = null; this.dodging = null;
      this.deps.zone?.say(w, id === 'word' ? 'You have an honest face. Go in, and keep off the walls.' : 'Of course! My cousin. Let him by.', 4);
      return { ok: true, message: `The spears go up. ${s.name} is open to you today.` };
    }
    if (id === 'permit' || id === 'bribe' || id === 'foot') {
      const h = this.standing.horse(s.id), levy = !t || t.paid ? 0 : t.pence;
      const price = id === 'foot' ? Math.ceil(levy / 2) : levy + (id === 'permit' ? h.permit : h.bribe);
      if (me.money < price) return { ok: false, message: 'You have not so much.' };
      if (id === 'foot') { const r = this.deps.player?.dismount?.(); if (r && !r.ok) return { ok: false, message: r.reason ?? 'Not now.' }; }
      me.money -= price;
      this.sim.state.touch(me);
      if (id !== 'foot') this.standing.permitHorse(s.id, id === 'permit' ? 90 : 0);
      this.standing.payToll(s.id);
      this.asked = null; this.dodging = null;
      this.deps.zone?.say(w, id === 'permit' ? 'All in order. Walk him, mind, no galloping.' : id === 'bribe' ? 'What horse? I see no horse.' : 'We will keep an eye on him. In you go.', 4);
      return { ok: true, message: id === 'permit' ? `The permit is yours: ${formatMoney(price)}. Your horse may go into ${s.name} for ninety days.` : id === 'bribe' ? `${formatMoney(price)} changes hands. Your horse may go in today.` : `Your horse stays at the gate.${price ? ` You pay ${formatMoney(price)}.` : ''}` };
    }
    this.refused = g.key;
    this.asked = null;
    if (this.last?.inside === g.settlement && t) { this.runIn(g, t); return { ok: true, message: 'You are within the walls, and have paid nothing.' }; }
    return { ok: true, message: 'You keep your money, and stay outside.' };
  }

  clear(): void { for (const p of this.posts.values()) this.hide(p); this.posts.clear(); this.asked = null; this.dodging = null; this.last = null; }
}
