// A cage in the woods (docs/HERO.md §The cage). The wild tribes do not carry a beaten man to a lord: they keep him. He wakes behind lashed
// poles at the edge of their firelight, in his shirt, with what he owned in a heap on the far side of the fire. One of them comes over now
// and then to look at him. There is more than one way out, and none of them is quick: the lashings can be sawn through with a flint (there is
// one in the litter, if he feels for it), the poles dug under with the bowl they feed him from, the man who comes to look can be had through
// the bars, a wolf that is not there will empty the camp for half a minute, silver and salt will buy a man, and they have a law of their own
// about fighting for your life. Then there is the ring of firelight to cross, and his things to be fetched or left.
//
// Sim only. The poles are a prop; what stops him at them is stop(), asked by his own body as a tent's canvas is.
import type { WorldPropView } from '../../core/view';
import type { ActionOption, ActionOutcome } from '../actions';
import { formatMoney } from '../money';
import type { PersonId } from '../state';
import type { Meeting } from '../wilds/parties';
import type { WildThing } from '../wave3';
import type { Below } from './below';
import type { Kept } from './bound';

type Spot = { x: number; z: number; yaw: number };
export interface Caged extends Spot {
  /** The hearth it stands by, where its fire is, whose it is. */
  hearth: number; fx: number; fz: number; tribe: string; level: number;
  since: number; kept: Kept;
  /** Work done on the lashings and in the earth; what he has found; which way it stands open. */
  lash: number; dug: number; flint?: boolean; bowl?: boolean; open?: 'gate' | 'back';
  loose?: boolean; got?: boolean; failed: number;
  /** Until when no wolf will be believed; that he has asked for the law of the fire already. */
  howled?: number; asked?: boolean; fed?: number;
}
/** What he left in a heap by some fire, to come back for. */
export interface Pile { x: number; z: number; hearth: number; tribe: string; kept: Kept }

/** Half the side of the cage, and of the hole in it (m); turns of work at the lashings (with an edge) and in the earth. */
export const HALF = 1.2, GAP = 0.62, LASH = 3, DIG = 4;
/** Real seconds the one who watches sits at the fire between two looks, by day and by night, and how long he stands there. */
const SITS = 17, SITS_NIGHT = 32, STANDS = 8;
/** Clear of them at this many metres; days until they tire of him. */
const CLEAR = 62, TIRED = 3;

type Give = Partial<ActionOption> & Pick<ActionOption, 'id' | 'label'>;
const LOOKS = ['Still there? Good.', 'Do not look at the knots. I tied them.', 'He is thin. I said that he was thin.', 'What do they feed you, in the stone houses?', 'My brother wants your boots. I want them more.', 'Sleep. Tomorrow we talk about you.'];

/** The poles stop him: from inside, from outside, but not where they have been opened. Null = nothing in his way. */
export function poleStop(c: Spot & { open?: 'gate' | 'back' }, x0: number, z0: number, x1: number, z1: number, r = 0.3): { x: number; z: number } | null {
  const s = Math.sin(c.yaw), k = Math.cos(c.yaw), loc = (x: number, z: number): [number, number] => [(x - c.x) * k - (z - c.z) * s, (x - c.x) * s + (z - c.z) * k];
  const [u1, v1] = loc(x1, z1), reach = HALF + r;
  if (Math.abs(u1) >= reach || Math.abs(v1) >= reach) return null;
  const [u0, v0] = loc(x0, z0), inside = Math.abs(u0) < HALF && Math.abs(v0) < HALF, way = c.open === 'gate' ? 1 : c.open === 'back' ? -1 : 0;
  // (through the hole, as long as he keeps to the middle of it)
  if (way && Math.abs(u1) < GAP - r * 0.55 && v1 * way > 0) return null;
  let u = u1, v = v1;
  if (inside) { const q = HALF - r; u = Math.max(-q, Math.min(q, u)); v = Math.max(-q, Math.min(q, v)); } else if (Math.abs(u0) - Math.abs(v0) > 0) u = Math.sign(u0) * reach; else v = Math.sign(v0) * reach;
  return Math.abs(u - u1) < 1e-4 && Math.abs(v - v1) < 1e-4 ? null : { x: c.x + u * k + v * s, z: c.z - u * s + v * k };
}

export class Cage {
  private asked: 'wake' | 'guard' | 'end' | null = null;
  private line = '';
  private clock = 0;
  /** What the one who watches is doing, till when; the wolf he is out looking for. */
  private guard: 'fire' | 'coming' | 'here' | 'out' | 'down' = 'fire';
  private until = 0;
  private called = false;
  private posed = '';
  private eye = 0;
  private roused = false;
  private duel: PersonId = 0;
  private fought = false;
  private ver = 1;
  private lastAt = { x: 0, z: 0 };

  constructor(private readonly W: Below) {}

  private get H() { return this.W.H; }
  private get sim() { return this.W.sim; }
  get rec(): Caged | undefined { return this.H.data()?.cage; }
  private get tribes() { return this.sim.services.wilds?.hearths; }
  private men(): PersonId[] { return (this.tribes?.men() ?? []).filter((id) => { const p = this.W.person(id); return !!p && p.health.hp > 0.12 && !!this.W.zone?.agent(id); }); }
  private night(): boolean { const h = this.H.day % 1; return h < 0.23 || h > 0.83; }
  private say(id: PersonId, text: string, s = 5): void { this.W.zone?.say(id, text, s); }
  /** A place in the cage's own terms (u to its left, v towards the fire). */
  private at(c: Spot, u: number, v: number): { x: number; z: number } { const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x + u * k + v * s, z: c.z - u * s + v * k }; }

  /** Beaten by people of theirs with a hearth near enough to be dragged to. */
  would(): boolean { return !this.rec && !this.W.where && !!this.tribes?.holds(); }

  /** They take him. */
  take(): boolean {
    const d = this.H.data(), me = this.H.me(), h = this.tribes?.holds(), P = this.W.player, w = this.sim.world, Z = this.W.zone;
    if (!d || !me || !h || !P || this.rec) return false;
    // on the edge of the firelight, where the ground is level and nothing grows
    let best: Spot | null = null, bs = Infinity;
    for (let i = 0; i < 12; i++) {
      const a = h.turn + 0.63 + i * 0.52, x = h.x + Math.sin(a) * 7.4, z = h.z + Math.cos(a) * 7.4;
      if (w.waterSurfaceAt(x, z) !== null) continue;
      let bad = Math.abs(w.heightAt(x + 1.2, z) - w.heightAt(x - 1.2, z)) + Math.abs(w.heightAt(x, z + 1.2) - w.heightAt(x, z - 1.2)) + i * 0.02;
      if (Z) for (const [u, v] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2.4], [0, -2.4]]) if (!Z.nav.walkable(x + u, z + v)) bad += 3;
      if (bad < bs) { bs = bad; best = { x, z, yaw: Math.atan2(h.x - x, h.z - z) }; }
    }
    if (!best) return false;
    const f = this.W.combat?.fightOf?.(me.id) ?? 0;
    if (f) this.W.combat?.disperse?.(f);
    const had = d.pile?.hearth === h.id ? d.pile.kept : undefined;
    if (had) delete d.pile;
    d.cage = { ...best, hearth: h.id, fx: h.x, fz: h.z, tribe: h.tribe, level: h.level, since: this.H.day, kept: had ?? { equip: {}, bag: [], money: 0, goods: {} }, lash: 0, dug: 0, failed: 0 };
    this.strip(d.cage);
    if (d.retinue?.length) d.waiting = true;
    this.wake(d.cage);
    this.asked = 'wake';
    this.line = `You remember a net, and a great many hands. Now there are poles on four sides of you, lashed with green hide, and a floor of dirty bracken. Your head hurts. Across the clearing masked people sit round a fire, and what you own lies in a heap beside it. One of them is wearing your hat. They are ${h.tribe}, and they are talking about you.`;
    this.W.ask();
    this.H.touch();
    this.sim.requestSave?.('caged');
    return true;
  }
  /** Set down in the litter, as whole as they need him. */
  private wake(c: Caged): void {
    const me = this.H.me()!;
    me.health.hp = Math.max(me.health.hp, 0.62);
    this.W.combat?.mend?.(me.id);
    this.W.player?.placeAt(c.x, c.z, c.yaw);
    this.tribes?.gather(c.hearth);
    this.guard = 'fire'; this.until = this.clock + 12; this.called = false; this.posed = ''; this.eye = 0; this.roused = false; this.duel = 0; this.fought = false;
    this.lastAt = { x: c.x, z: c.z };
    this.sim.state.touch(me);
    this.ver++;
  }
  private strip(c: Caged): void {
    const d = this.H.data()!, me = this.H.me()!, k = c.kept;
    k.equip = { ...k.equip, ...d.equip }; k.bag = [...k.bag, ...d.bag]; k.money += me.money;
    for (const [g, n] of Object.entries(me.inventory)) k.goods[g] = (k.goods[g] ?? 0) + n;
    d.bag = []; d.equip = {}; d.skin = 0;
    me.flags.cell = true; me.money = 0; me.inventory = {};
    this.sim.state.touch(me);
    this.H.recompute();
  }

  /** Beaten on the way out: back into the bracken, and new hide on the poles. */
  fell(): boolean {
    const c = this.rec, me = this.H.me();
    if (!c || !me) return false;
    const f = this.W.combat?.fightOf?.(me.id) ?? 0;
    if (f) this.W.combat?.disperse?.(f);
    this.strip(c);
    c.lash = 0; c.dug = Math.min(c.dug, 1); delete c.open; delete c.loose; delete c.got; c.failed++;
    delete c.flint; // (they turned the bracken over)
    this.asked = null;
    this.wake(c);
    this.H.notify('danger', c.failed === 1 ? 'The same bracken, and fresh hide on the poles. They found your flint. They did not find all the flints.' : 'Back again. One of them has started to bring people to look at you.');
    this.H.touch();
    this.sim.requestSave?.('caged');
    return true;
  }

  // ---- the step ----

  step(dt: number): void {
    const c = this.rec, b = this.W.body(), Z = this.W.zone, me = this.H.me();
    if (!c || !b || !Z || !me || this.sim.clock.skip) return;
    this.clock += dt;
    const men = this.men(), mine = this.W.fighting();
    // (loaded again, or slept through: they are where they were)
    if (!men.length && !mine && !this.roused && !this.tribes?.broken(c.hearth)) { this.tribes?.gather(c.hearth); this.posed = ''; return; }
    if (this.duel) { this.law(c); return; }
    if (mine) { this.roused = true; this.fought = true; return; }
    if (this.tribes?.broken(c.hearth) || (this.fought && !men.length)) { if (!c.got) this.give(c); this.free(c, 'The fire is yours, and everything beside it. Nobody will be put into that cage again.'); return; }
    if (!c.loose) {
      const out = !poleStopIn(c, b.x, b.z);
      if (out) { c.loose = true; this.ver++; this.H.notify('quest', 'You are out of the cage. Keep out of the firelight, and go behind their backs. Your things are by the fire, if you dare.'); this.H.touch(); this.sim.requestSave?.('loose'); }
      // left on his back too long, they lose interest
      else if (this.H.day - c.since > TIRED && this.guard !== 'out') { this.bored(c); return; }
    } else if (Math.hypot(b.x - c.fx, b.z - c.fz) > CLEAR && !this.fought) { this.free(c, ''); return; }
    this.fought = false;
    this.pose(c, men);
    if (c.loose) this.watch(c, men, b, dt); else this.rounds(c, men);
    this.lastAt = { x: b.x, z: b.z };
  }

  /** Round the fire: sitting by day, lying about it by night. The one who watches is the first of them. */
  private pose(c: Caged, men: PersonId[]): void {
    const night = this.night(), key = `${night}:${this.guard === 'out'}:${men.length}`, Z = this.W.zone!;
    if (key === this.posed) return;
    this.posed = key;
    men.forEach((id, i) => {
      if (i === 0 || (this.guard === 'out' && i < 4)) return;
      const a = Z.agent(id);
      if (a) Z.command(id, { kind: 'perform', anim: night ? 'sleep' : 'sit', mainHand: 'none', seconds: 1e7, yaw: Math.atan2(c.fx - a.x, c.fz - a.z) } as never);
    });
  }
  private asleep(i: number): boolean { return this.night() && i > 0 && this.guard !== 'out'; }

  /** The one who watches comes over, stands there, and goes back to the fire. */
  private rounds(c: Caged, men: PersonId[]): void {
    const Z = this.W.zone!, id = men[0], a = id ? Z.agent(id) : null;
    if (!a) return;
    const gate = this.at(c, 0.25, HALF + 1.15), seat = { x: c.fx + Math.sin(c.yaw + 2.6) * 2.6, z: c.fz + Math.cos(c.yaw + 2.6) * 2.6 }, by = Math.hypot(a.x - gate.x, a.z - gate.z);
    switch (this.guard) {
      case 'fire': if (this.clock > this.until) { this.guard = 'coming'; Z.command(id, { kind: 'goto', x: gate.x, z: gate.z }); this.until = this.clock + 14; } break;
      case 'coming':
        if (by < 1 || this.clock > this.until) {
          this.guard = 'here'; this.until = this.clock + STANDS;
          Z.command(id, { kind: 'perform', anim: 'idle', mainHand: 'spear', seconds: 60, yaw: Math.atan2(c.x - a.x, c.z - a.z) } as never);
          if (this.called) { this.called = false; this.asked = 'guard'; this.line = '"What?" He leans on his spear, well back. He has a stag\'s jaw tied over his own, and very young eyes above it.'; this.until = this.clock + 25; this.W.ask(); } else if (c.fed === undefined || this.H.day - c.fed > 0.4) this.feed(c, id); else this.say(id, LOOKS[Math.floor(this.clock * 7) % LOOKS.length], 4);
        }
        break;
      case 'here': if (this.clock > this.until && this.asked !== 'guard') { this.guard = 'fire'; this.until = this.clock + (this.night() ? SITS_NIGHT : SITS); Z.command(id, { kind: 'goto', x: seat.x, z: seat.z }); } break;
      case 'out': if (this.clock > this.until) { this.guard = 'fire'; this.until = this.clock + SITS; this.posed = ''; men.slice(0, 4).forEach((m, i) => Z.command(m, { kind: 'goto', x: c.fx + Math.sin(i * 1.5) * 2.8, z: c.fz + Math.cos(i * 1.5) * 2.8 })); this.say(id, 'There was no wolf.', 4); } break;
      default: break;
    }
  }
  private feed(c: Caged, id: PersonId): void {
    const me = this.H.me()!;
    c.fed = this.H.day;
    me.needs.hunger = Math.min(1, me.needs.hunger + 0.4); me.needs.thirst = Math.min(1, (me.needs.thirst ?? 0) + 0.6);
    this.sim.state.touch(me);
    this.say(id, 'Eat. It was a badger.', 4);
    if (!c.bowl) { c.bowl = true; this.H.notify('info', 'A bowl comes in between the poles, and some of it is meat. He forgets to take the bowl back. It is thick horn: it would dig.'); } else this.H.notify('info', 'Meat, of a kind, and water. You eat all of it.');
    this.H.touch();
  }
  /** Is somebody near enough to see what his hands are doing? */
  private looking(): boolean { return this.guard === 'here' || this.guard === 'coming'; }

  /** Out of the cage, in the ring of their light: who sees him, and how well. */
  private watch(c: Caged, men: PersonId[], b: { x: number; z: number }, dt: number): void {
    const Z = this.W.zone!, night = this.night(), me = this.H.me()!, moved = Math.hypot(b.x - this.lastAt.x, b.z - this.lastAt.z) / Math.max(dt, 1e-3), run = moved > 3.6 ? 1.6 : moved < 0.3 ? 0.7 : 1, still = 1 - Math.min(0.5, me.might?.stealth ?? 0);
    this.rounds(c, men);
    let seen = 0;
    men.forEach((id, i) => {
      const a = Z.agent(id);
      if (!a) return;
      const m = Math.hypot(a.x - b.x, a.z - b.z), off = Math.atan2(b.x - a.x, b.z - a.z) - a.yaw, front = Math.cos(off) > 0.1;
      const reach = (this.asleep(i) ? 1.5 : front ? (night ? 6 : 10) : 1.8) * run * still;
      if (m < reach) seen = Math.max(seen, 1.6 - m / reach);
    });
    this.eye = seen ? this.eye + seen * dt : Math.max(0, this.eye - dt * 0.7);
    // (and whoever comes to look finds poles, and nobody between them)
    if (this.guard === 'here') this.eye = 9;
    if (this.eye > 1.1) { this.roused = true; this.eye = 0; this.guard = 'fire'; if (men[0]) this.say(men[0], 'The cage! He is out of the cage!', 4); this.tribes?.rouse(); this.H.notify('danger', 'They have seen you. Run, or pick up something heavy.'); }
  }

  // ---- ways it ends ----

  private give(c: Caged): void {
    const k = c.kept;
    c.kept = { equip: {}, bag: [], money: 0, goods: {} }; c.got = true;
    this.H.data()!.skin = undefined;
    this.W.bound.give(k, 0);
    this.ver++;
  }
  /** Out of it: with his things, or with the heap of them still lying by that fire. */
  private free(c: Caged, text: string, clean = false): void {
    const d = this.H.data()!, men = d.waiting ? ' Your men are waiting to hear from you.' : '';
    if (!c.got) d.pile = { x: this.heap(c).x, z: this.heap(c).z, hearth: c.hearth, tribe: c.tribe, kept: c.kept };
    delete d.cage;
    delete d.waiting;
    this.asked = null; this.ver++;
    if (!clean) { d.renown += 3; this.H.gainXp(50 + d.level * 14, 'out of the cage'); }
    this.H.notify('quest', text || (c.got ? `You are away, with everything that is yours. ${c.tribe[0].toUpperCase()}${c.tribe.slice(1)} will tell it differently.${men}` : `You are away, in a shirt, with bare feet. Your things are still by their fire: the place is marked on your map, and at home they will lend you a sword.${men}`));
    this.H.touch();
    this.sim.requestSave?.('escaped');
  }
  /** Nobody came for him and he did nothing: he is put out with a sack over his head. */
  private bored(c: Caged): void {
    const w = this.sim.world, s = w.nearestSettlement(c.x, c.z), P = this.W.player, Z = this.W.zone, l = Math.hypot(s.x - c.x, s.z - c.z) || 1, m = Math.max(60, l - s.radius - 40), o = { x: c.x + ((s.x - c.x) / l) * m, z: c.z + ((s.z - c.z) / l) * m };
    if (Z && !Z.nav.walkable(o.x, o.z)) Z.nav.nearestWalkable(o.x, o.z, 40, o);
    P?.placeAt(o.x, o.z, Math.atan2(s.x - o.x, s.z - o.z));
    this.free(c, `They have tired of you. There is a sack over your head, and a long walk, and then there is no sack and nobody there, and ${s.name} is in front of you. Your things are still by their fire.`, true);
  }
  private heap(c: Spot & { fx: number; fz: number }): { x: number; z: number } { const a = c.yaw + Math.PI * 0.72; return { x: c.fx + Math.sin(a) * 3.1, z: c.fz + Math.cos(a) * 3.1 }; }

  /** Where his things lie: by their fire, from the moment he is put in; and after he has run without them. */
  gear(): { x: number; z: number } | null { const c = this.rec, d = this.H.data(); return c ? (c.got ? null : this.heap(c)) : d?.pile ? { x: d.pile.x, z: d.pile.z } : null; }

  /** The law of the fire: one of them, one of him, two knives. */
  private law(c: Caged): void {
    const p = this.W.person(this.duel), on = this.W.fighting() || this.W.fighting(this.duel);
    if (on) return;
    const me = this.H.me()!, won = (!p || p.health.hp <= 0.2) && me.health.hp > 0.12 && !this.W.combat?.fallen?.(me.id);
    this.duel = 0;
    if (!won) { this.fell(); return; }
    this.give(c);
    this.tribes?.truce(c.hearth);
    this.asked = 'end';
    this.line = 'Nobody says anything. Then somebody very old laughs behind a mask, and they all begin to beat on the logs with whatever they have. A child brings your things in her arms, and your hat last of all. "Go," says the old one. "The fire likes you. Do not come back and ask it twice."';
    this.W.ask();
    this.H.touch();
  }

  // ---- what he can put his hands on ----

  /** `id0`: straw, lashings, earth, gate, the heap by the fire, a heap left behind. */
  near(x: number, z: number, range: number, id0: number, out: WildThing[]): void {
    const c = this.rec, pile = this.H.data()?.pile;
    const put = (n: number, p: { x: number; z: number }, label: string, r = range + 0.5): void => { if (Math.hypot(p.x - x, p.z - z) < r) out.push({ id: id0 + n, x: p.x, z: p.z, label, kind: 'below', first: true }); };
    if (pile && !c) put(5, pile, 'Your own things');
    if (!c) return;
    if (!c.loose && !this.duel) {
      put(0, this.at(c, -0.62, 0.25), 'A bed of bracken');
      if (!c.open) { put(1, this.at(c, -0.95, -HALF), 'The lashings at the corner'); put(2, this.at(c, 0.95, -HALF), 'The foot of the poles'); }
      put(3, this.at(c, 0.3, HALF), c.open === 'gate' ? 'The way out' : 'The gate of the cage');
    }
    if (!c.got && c.loose) put(4, this.heap(c), 'Your own things', range + 0.8);
  }
  onThing(n: number, opt: (o: Give) => void): void {
    const c = this.rec, d = this.H.data();
    if (n === 5 || n === 4) { opt({ id: 'cage.take', label: 'Take back what is yours', seconds: 1.8, anim: 'kneel', mainHand: 'none', range: 3, priority: 95, preview: 'Your arms, your purse and your boots' }); return; }
    if (!c || !d) return;
    const no = this.looking() ? { enabled: false, reason: 'He is looking at you. Wait until he goes back to the fire.' } : {};
    if (n === 0) {
      if (!c.flint) opt({ id: 'cage.feel', label: 'Feel about in the bracken', seconds: 2.4, anim: 'kneel', mainHand: 'none', priority: 92, preview: 'Others have sat here before you', ...no });
      if (!this.night()) opt({ id: 'cage.dark', label: 'Lie down till it is dark', category: 'rest', priority: 80, preview: 'By night they sleep round the fire, all but one', ...no });
      opt({ id: 'cage.sleep', label: 'Sleep two hours', category: 'rest', priority: 60, ...no });
    }
    if (n === 1) opt({ id: 'cage.lash', label: c.flint ? `Saw through the lashings (${Math.floor(c.lash)} of ${LASH})` : 'Pick at the knots with your nails', seconds: c.flint ? 4.2 : 5, anim: 'kneel', mainHand: 'none', priority: 92, preview: c.flint ? 'The flint goes through green hide, a strand at a time' : 'Slow: an edge would do it in a third of the time', ...no });
    if (n === 2) opt({ id: 'cage.dig', label: c.bowl ? `Dig under the poles (${c.dug} of ${DIG})` : 'Dig under the poles', seconds: 4.4, anim: 'kneel', mainHand: 'none', priority: 90, preview: 'The earth is soft here', ...(c.bowl ? no : { enabled: false, reason: 'With what? They bring food in a horn bowl. It would dig.' }) });
    if (n === 3 && c.open !== 'gate') {
      opt({ id: 'cage.call', label: 'Call him over', category: 'talk', seconds: 0, priority: 90, preview: 'He is young. He could be talked to, or he could be had by the collar', ...(this.guard === 'out' || this.called ? { enabled: false, reason: this.called ? 'He is coming.' : 'There is nobody to hear you.' } : {}) });
      opt({ id: 'cage.howl', label: 'Howl like a wolf', category: 'talk', seconds: 1.6, anim: 'wave', priority: 84, preview: 'They would go out and look for it, and leave you alone', ...(this.guard === 'out' ? { enabled: false, reason: 'They are out looking for it.' } : (c.howled ?? 0) > this.H.day ? { enabled: false, reason: 'They will not believe in that wolf again today.' } : {}) });
    }
  }
  complete(o: ActionOption): ActionOutcome | null {
    if (!o.id.startsWith('cage.')) return null;
    const c = this.rec, d = this.H.data(), me = this.H.me(), Z = this.W.zone, men = this.men();
    if (!d || !me) return { ok: false };
    if (o.id === 'cage.take') {
      if (c) { this.give(c); this.H.touch(); return { ok: true, message: 'It is all here but the hat. Now the trees, quickly.' }; }
      if (!d.pile) return { ok: false };
      const k = d.pile.kept;
      delete d.pile;
      this.W.bound.give(k, 0); this.ver++; this.H.data()!.skin = undefined;
      this.H.notify('quest', 'Your own sword, your own boots, your own purse. Even the hat.');
      this.H.touch();
      this.sim.requestSave?.('reclaimed');
      return { ok: true };
    }
    if (!c || !Z) return { ok: false };
    const caught = (): ActionOutcome | null => {
      if (!this.looking() || !men[0]) return null;
      me.health.hp = Math.max(0.2, me.health.hp - 0.05); this.sim.state.touch(me);
      this.say(men[0], 'Hands where I can see them.', 4);
      return { ok: false, message: 'The butt of a spear comes in between the poles, and finds your ribs. Work while he is at the fire.' };
    };
    const opened = (how: 'back' | 'gate', message: string): ActionOutcome => { c.open = how; this.ver++; this.H.touch(); this.sim.requestSave?.('cage open'); return { ok: true, message }; };
    switch (o.id) {
      case 'cage.feel': { const no = caught(); if (no) return no; c.flint = true; this.H.touch(); return { ok: true, message: 'Bones, small ones. A button. And a flint with an edge on it, pushed in under the pole by somebody who did not have time to use it.' }; }
      case 'cage.lash': {
        const no = caught();
        if (no) return no;
        c.lash = Math.min(LASH, c.lash + (c.flint ? 1 : 0.34));
        this.H.touch();
        if (c.lash >= LASH - 0.01) return opened('back', 'The last strand goes, and two poles lean away from each other like old friends. There is a hole at the back of the cage.');
        return { ok: true, message: c.flint ? (c.lash < 2 ? 'One turn of the hide is through. It is all in the wrist.' : 'Nearly. Keep an eye on the fire.') : 'You have lost a nail, and the knot has not noticed.' };
      }
      case 'cage.dig': {
        const no = caught();
        if (no) return no;
        c.dug++;
        this.H.touch();
        if (c.dug >= DIG) return opened('back', 'You put your shoulder to the pole, and its foot swings out over nothing. A thin man could get through there. You are thinner than you were.');
        return { ok: true, message: ['Bowl by bowl. You put the earth under the bracken.', 'Roots. You go round them.', 'You can get your whole arm under it.'][c.dug - 1] };
      }
      case 'cage.howl': {
        c.howled = this.H.day + 0.6;
        this.guard = 'out'; this.until = this.clock + 36; this.posed = '';
        men.slice(0, 4).forEach((id, i) => { const a = c.yaw + (i - 1.5) * 0.45; Z.command(id, { kind: 'goto', x: c.fx + Math.sin(a) * (34 + i * 3), z: c.fz + Math.cos(a) * (34 + i * 3), run: true }); });
        if (men[0]) this.say(men[0], 'Did you hear that? By the goats!', 4);
        this.H.touch();
        return { ok: true, message: 'It is a very good wolf. Half of them are gone into the trees after it with burning sticks. You have about half a minute.' };
      }
      case 'cage.call': this.called = true; if (this.guard === 'fire' || this.guard === 'coming') { this.guard = 'fire'; this.until = 0; } else if (this.guard === 'here') { this.guard = 'coming'; this.until = 0; } return { ok: true, message: 'You there. With the jaw.' };
      case 'cage.dark': case 'cage.sleep': {
        const r = this.sim.dispatch({ type: 'sleep', ...(o.id === 'cage.dark' ? { until: Math.floor(this.H.day) + 0.9 } : { hours: 2 }) });
        this.posed = '';
        return { ok: r.ok, message: r.ok ? 'You pull the bracken over you.' : r.reason ?? 'You cannot sleep now.' };
      }
      default: return null;
    }
  }

  // ---- talk through the bars ----

  private price(c: Caged): number { return 12 + 3 * c.level; }
  /** How likely he is to have him by the collar. */
  private grip(): number { const me = this.H.me()!; return Math.max(0.25, Math.min(0.85, 0.38 + (me.trained.str - 40) * 0.006 + (this.H.data()?.level ?? 1) * 0.012)); }

  meeting(): Meeting | null {
    const c = this.rec;
    if (!c || !this.asked) return null;
    const who = `One of ${c.tribe}`;
    if (this.asked === 'wake') return { key: `cage:${c.failed}`, title: 'In a cage', who, icon: 'lock', line: this.line, options: [{ id: 'up', label: 'Sit up, slowly', detail: 'There is more than one way out: try the bracken, the lashings, and the one who watches', enabled: true, tone: 'primary' }] };
    if (this.asked === 'end') return { key: 'cage:end', title: 'The law of the fire', who, icon: 'crown', line: this.line, options: [{ id: 'go', label: 'Take your things and go', enabled: true, tone: 'primary' }] };
    const price = this.price(c), has = c.kept.money;
    return { key: 'cage:guard', title: 'The one who watches', who, icon: 'lock', line: this.line, options: [
      { id: 'grab', label: 'Take him by the collar through the poles', detail: `He has a knife, and the peg of the gate is on his side (${Math.round(this.grip() * 100)} in 100)`, enabled: true, tone: 'danger' },
      { id: 'law', label: '"Let the fire choose. Your best man, and me."', detail: 'Two knives, and nobody helps. Win, and you walk out with all that is yours', enabled: !c.asked, reason: 'You have asked the fire once, and it answered.' },
      { id: 'buy', label: `"There are ${formatMoney(price)} in my purse. Open the gate and count them."`, detail: 'He keeps the silver, and you have the rest back', enabled: has >= price, reason: `There were only ${formatMoney(has)} in your purse.` },
      { id: 'why', label: '"What do you want with me?"', detail: 'It costs nothing to ask', enabled: true },
      { id: 'leave', label: 'Say nothing', enabled: true },
    ] };
  }
  answer(id: string): { ok: boolean; message: string } | null {
    const c = this.rec, asked = this.asked, d = this.H.data(), me = this.H.me(), Z = this.W.zone, men = this.men(), g = men[0];
    if (!c || !asked || !d || !me) return null;
    if (asked === 'guard' && id === 'why') {
      this.line = ['"Want?" He thinks about it. "You came with iron, and you came loud. The last one who did that had brothers, and they brought us salt for him. Have you brothers?" He scratches under the jaw. "At night we sleep, all but one, and that one is me. I do not like it. I hear wolves."', '"If nobody comes in three days the old one says let him go, he eats too much." He looks at the bowl. "I would not have told you that."'][c.asked || c.failed ? 1 : Math.floor(this.clock) % 2];
      this.H.touch();
      return { ok: true, message: '' };
    }
    this.asked = null;
    if (asked === 'wake') return { ok: true, message: 'First, the poles. Then the fire.' };
    if (asked === 'end') { this.free(c, 'You walk out between the masks with your own sword on your hip, and not one of them moves. You do not run until you are well into the trees.'); return { ok: true, message: '' }; }
    this.until = 0;
    if (id === 'leave' || !g || !Z) return { ok: true, message: '"Then do not shout."' };
    if (id === 'buy') {
      c.kept.money -= this.price(c);
      this.give(c);
      c.open = 'gate'; c.loose = true;
      this.tribes?.truce(c.hearth);
      this.free(c, 'He counts it with his lips moving, and then he pulls out the peg, and looks very hard at a tree. Your things are where he said they would be. Nobody at the fire turns round.', true);
      return { ok: true, message: '' };
    }
    if (id === 'grab') {
      if (this.sim.rng('hero.cage').chance(this.grip())) {
        const p = this.W.person(g)!;
        p.health.hp = 0.1; this.sim.state.touch(p);
        Z.command(g, { kind: 'perform', anim: 'sleep', mainHand: 'none', seconds: 1e7 });
        this.knife();
        c.open = 'gate'; this.guard = 'down'; this.ver++;
        if (!this.night()) { this.eye = 0.5; }
        this.H.touch();
        return { ok: true, message: 'His head meets the pole twice, and he sits down. You have his knife, and you have pulled the peg. The gate is open.' };
      }
      me.health.hp = Math.max(0.2, me.health.hp - 0.12); this.sim.state.touch(me);
      this.say(g, 'Ha! They always try that!', 4);
      return { ok: false, message: 'He was waiting for it. His knife goes across the back of your hand, and he dances away, very pleased.' };
    }
    // the law of the fire
    c.asked = true;
    const C = this.W.combat, champ = men.length > 1 ? men[1] : g, p = this.W.person(champ);
    if (!C || !p) return { ok: false, message: 'He shakes his head.' };
    this.knife();
    p.health.hp = 1; p.lvl = Math.max(1, Math.min(d.level + 1, p.lvl ?? 1));
    me.health.hp = Math.max(me.health.hp, 0.8); this.sim.state.touch(me);
    const s = this.at(c, 0, HALF + 2.2);
    this.W.player?.placeAt(s.x, s.z, c.yaw);
    Z.summon(champ, s.x + Math.sin(c.yaw) * 3.4, s.z + Math.cos(c.yaw) * 3.4, c.yaw + Math.PI, { main: 'dagger', off: 'none' });
    c.open = 'gate'; this.ver++;
    C.engage([{ faction: 'player', people: [me.id] }, { faction: 'highwaymen', people: [champ] }], { at: { x: s.x, z: s.z }, reason: 'duel', yieldAllowed: false });
    this.duel = champ;
    this.H.touch();
    return { ok: true, message: 'They make a ring. Somebody puts a knife in your hand, and somebody else begins to drum.' };
  }
  private knife(): void {
    const d = this.H.data()!;
    if (d.equip.main) return;
    const uid = this.H.addItem('start.cage_knife', d.level, 'Out of his hand');
    if (!uid) return;
    d.equip.main = uid;
    this.H.recompute();
  }

  // ---- for the eye, and for his feet ----

  stop(x0: number, z0: number, x1: number, z1: number, r: number): { x: number; z: number } | null { const c = this.rec; return c && Math.abs(x1 - c.x) + Math.abs(z1 - c.z) < 6 ? poleStop(c, x0, z0, x1, z1, r) : null; }
  props(id0: number, out: WorldPropView[]): void {
    const d = this.H.data(), c = d?.cage;
    if (c) {
      out.push({ id: id0 + (c.open === 'gate' ? 1 : c.open ? 2 : 0), kind: c.open === 'gate' ? 'pole_cage_open' : c.open ? 'pole_cage_gap' : 'pole_cage', x: c.x, z: c.z, rot: c.yaw, scale: 1 } as WorldPropView);
      if (!c.got) { const h = this.heap(c); out.push({ id: id0 + 3, kind: 'captive_gear', x: h.x, z: h.z, rot: Math.atan2(c.x - h.x, c.z - h.z), scale: 1 } as WorldPropView); }
    }
    if (d?.pile && !c) out.push({ id: id0 + 4, kind: 'captive_gear', x: d.pile.x, z: d.pile.z, rot: 0, scale: 1 } as WorldPropView);
  }
  version(): string { const d = this.H.data(), c = d?.cage; return `${this.ver}${c ? `c${c.open ?? ''}${c.got ? 'g' : ''}` : ''}${d?.pile ? 'p' : ''}`; }

  card(): { key: string; title: string; why: string; reward?: string; steps: Array<{ text: string; hint?: string; done: boolean; progress?: number; goal?: number; target?: { kind: 'place'; id: number; x: number; z: number; label: string } }> } | null {
    const c = this.rec;
    if (!c) return null;
    const h = this.heap(c);
    const how = c.lash > 0 && c.flint ? 'Keep sawing at the corner while he is at the fire.' : c.flint ? 'You have a flint: saw at the lashings in the back corner while he is at the fire.' : c.bowl ? 'You have a bowl: dig at the back corner while he is at the fire. Or feel about in the bracken.' : 'Feel about in the bracken. Call the one who watches. Howl. By night they sleep.';
    return { key: `cage:${c.hearth}`, title: `Caged by ${c.tribe}`, why: 'They have not decided about you yet.', reward: 'your life, and your boots', steps: [
      { text: 'Get out of the cage', done: !!c.open || !!c.loose, ...(c.open ? {} : { hint: how, ...(c.flint ? { progress: Math.floor(c.lash), goal: LASH } : {}) }) },
      { text: 'Take back your things by the fire (or leave them)', done: !!c.got, ...(!c.got ? { target: { kind: 'place', id: -1, x: h.x, z: h.z, label: 'Your gear' } } : {}) },
      { text: 'Get away into the trees', done: false, hint: 'Walk, and keep behind their backs.' },
    ] };
  }
}
/** Is he between the poles? */
function poleStopIn(c: Spot, x: number, z: number): boolean {
  const s = Math.sin(c.yaw), k = Math.cos(c.yaw), u = (x - c.x) * k - (z - c.z) * s, v = (x - c.x) * s + (z - c.z) * k;
  return Math.abs(u) < HALF + 0.25 && Math.abs(v) < HALF + 0.25;
}
