// Fire! (docs/WORKSHOPS.md §Fire): the neighbours come running with buckets. Where the well is near and the hands are many they stand in a line
// from the one to the other and pass the water along; else each runs with his own. A man with a hook pulls the thatch off the house next door, so
// the fire has less to go to. Enough water in time puts it out and the house is mended; too little too late and it falls in, and
// everybody runs. After dark they come out of their beds for it. In a storm nobody has a hand to spare.
import { BUILDINGS } from '../../content/types';
import { hash01, hash3 } from '../../core/math';
import { ageYears, type BuildingState, type PersonId } from '../state';
import { Prio, type Folk, type Step } from './folk';

/** Hands at one fire at most, and how far off they are called from (m). */
const HANDS = 14;
const CALL = 95;
/** A line of buckets: at most this far apart (m). */
const PACE = 2.5;
/** Fires fought at the same time. */
const FIRES = 3;
/** The water on a fire boils away: a bucketful in this many seconds. */
const BOIL = 14;
const SHOUTS = ['Fire! Fire!', 'Buckets! To the well!', 'Water! More water!', 'Keep them coming!', 'Get the children out!'];
const CHEERS = ['It is out! Thank God, it is out!', 'That is the last of it.', 'We saved the frame of it.', 'Look at the state of us.'];

/** Somebody who did not get out: a child, an old man. How long before one of the others goes in for them (s). */
const DARE = 26;

interface Point { x: number; z: number }
interface Hand { id: PersonId; slot: number; there: boolean }
interface Brigade { b: BuildingState; well: Point; far: number; chain: boolean; hands: Map<PersonId, Hand>; edge: Point; slots: number; callT: number; passT: number; thrown: number; t: number; hook: PersonId; roused: boolean }

/** The buckets it takes to put it out as it burns now. */
export function bucketsFor(b: BuildingState): number {
  const def = BUILDINGS[b.kind];
  return Math.round(12 + 26 * b.damage + Math.min(16, (def.w * def.d) / 20));
}

export class FireFight {
  private readonly brigades = new Map<number, Brigade>();
  /** Buckets on each fire, less what has boiled away. */
  private readonly wet = new Map<number, number>();
  private tick = 0;
  /** By burning house: who is still inside, and since when. */
  private readonly inside = new Map<number, { id: PersonId; t: number }>();

  constructor(private readonly folk: Folk, private readonly watchman: (x: number, z: number) => { personId: PersonId; x: number; z: number } | null = () => null) {}

  /** Are there hands at it (or was it well wetted)? What is next door does not catch so easily then. */
  fought(b: number): boolean { return (this.brigades.get(b)?.hands.size ?? 0) >= 3 || (this.wet.get(b) ?? 0) > 6; }
  water(b: number): number { return this.wet.get(b) ?? 0; }

  /** Where water is had: the nearest well, a stream or a pond, or the butts of the houses round about. */
  source(b: BuildingState): Point {
    const sim = this.folk.sim;
    let best: Point | null = null, bd = 75;
    for (const w of sim.state.buildingsAt.get(b.settlement) ?? []) {
      if (w.kind !== 'well' || w.construction < 1) continue;
      const d = Math.hypot(w.x - b.x, w.z - b.z);
      if (d < bd) { bd = d; best = { x: w.x, z: w.z }; }
    }
    if (best) { const d = Math.max(1, bd); return { x: best.x + ((b.x - best.x) / d) * 1.7, z: best.z + ((b.z - best.z) / d) * 1.7 }; }
    for (let r = 14; r <= 60; r += 8) for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r;
      if (sim.world.waterSurfaceAt(x, z) !== null) return { x: b.x + Math.sin(a) * (r - 3), z: b.z + Math.cos(a) * (r - 3) };
    }
    const a = hash01(b.id, 21) * Math.PI * 2, r = Math.max(BUILDINGS[b.kind].w, BUILDINGS[b.kind].d) / 2 + 15;
    return { x: b.x + Math.sin(a) * r, z: b.z + Math.cos(a) * r };
  }

  step(dt: number): void {
    this.tick -= dt;
    if (this.tick > 0) return;
    const el = 0.5 - this.tick;
    this.tick = 0.5;
    const folk = this.folk, sim = folk.sim, me = folk.body();
    for (const [id, w] of this.wet) { const v = w - el / BOIL; if (v <= 0) this.wet.delete(id); else this.wet.set(id, v); }
    if (!me || !folk.zone) return;
    if (sim.services.combat?.anyFight?.()) { for (const g of [...this.brigades.values()]) this.end(g, false); return; }
    const s = sim.world.nearestSettlement(me.x, me.z);
    if (s && Math.hypot(s.x - me.x, s.z - me.z) < s.radius + 160) {
      for (const b of sim.state.buildingsAt.get(s.id) ?? []) {
        if (!b.onFire || this.brigades.has(b.id) || this.brigades.size >= FIRES || Math.hypot(b.x - me.x, b.z - me.z) > 150) continue;
        this.muster(b);
      }
    }
    for (const g of [...this.brigades.values()]) this.run(g, el);
  }

  private muster(b: BuildingState): void {
    const well = this.source(b), def = BUILDINGS[b.kind], d = Math.hypot(well.x - b.x, well.z - b.z) || 1;
    const out = Math.min(d - 1, Math.hypot(def.w, def.d) / 2 + 1.6);
    const edge = { x: b.x + ((well.x - b.x) / d) * out, z: b.z + ((well.z - b.z) / d) * out };
    const far = Math.hypot(well.x - edge.x, well.z - edge.z);
    const g: Brigade = { b, well, far, chain: false, hands: new Map(), edge, slots: 0, callT: 0, passT: 0, thrown: 0, t: 0, hook: 0, roused: false };
    this.brigades.set(b.id, g);
    // the watch on the tower sees it first, and rings; else somebody has to smell the smoke
    const up = this.watchman(b.x, b.z);
    this.folk.noise('bell', up?.x ?? b.x, up?.z ?? b.z, 0.8, 260);
    if (up) this.folk.say(up.personId, 'Fire! Fire in the town!', 4); else g.callT = 4;
    this.folk.zone?.frighten?.(b.x, b.z, 30);
    this.out(b);
  }

  /** Those who live there get out of it. */
  private out(b: BuildingState): void {
    const folk = this.folk, zone = folk.zone, hh = b.household ? folk.sim.state.households.get(b.household) : undefined;
    if (!hh || !zone) return;
    const def = BUILDINGS[b.kind], s = Math.sin(b.rot), c = Math.cos(b.rot);
    let n = 0;
    const home = hh.members.filter((id) => {
      const p = folk.person(id);
      if (!p || p.death || id === folk.playerId || folk.has(id)) return false;
      const w = zone.whereabouts(id), ag = zone.agent(id);
      return w.indoors && w.building === b.id && !(ag && ag.visible);
    });
    // one of them may not get out: the smallest, or the oldest
    const day = folk.sim.absDay, weak = home.filter((id) => { const a = ageYears(folk.person(id)!, day); return a < 11 || a > 60; });
    if (weak.length && home.length > 1 && hash01(b.id, Math.floor(day), 23) < 0.6) {
      const id = weak[hash3(b.id, Math.floor(day)) % weak.length], p = folk.person(id)!;
      this.inside.set(b.id, { id, t: 0 });
      folk.notify('danger', `${p.first} is still inside the burning house!`);
    }
    for (const id of home) {
      if (this.inside.get(b.id)?.id === id) continue;
      const lx = (n % 3 - 1) * 0.9, lz = def.d / 2 + 1.2 + Math.floor(n / 3) * 0.8;
      const at = { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c, yaw: b.rot };
      folk.give(id, Prio.Evade, [{ kind: 'goto', x: b.x + lx * 2 * c + (lz + 9) * s, z: b.z - lx * 2 * s + (lz + 9) * c, run: true }, { kind: 'perform', anim: 'idle', seconds: 12, yaw: b.rot + Math.PI }], undefined, at);
      if (n === 0) { const left = this.inside.get(b.id), who = left ? folk.person(left.id) : undefined; folk.say(id, who ? `${who.first}! ${who.first} is still in there!` : 'Fire! The house is on fire!', 5); }
      n++;
    }
  }

  /** Who is still inside this house (0 = nobody that anyone knows of). */
  trapped(b: number): PersonId { return this.inside.get(b)?.id ?? 0; }

  /** Somebody has gone in and brought them out. */
  bringOut(b: BuildingState, by: PersonId): PersonId {
    const folk = this.folk, left = this.inside.get(b.id);
    if (!left) return 0;
    this.inside.delete(b.id);
    const def = BUILDINGS[b.kind], s = Math.sin(b.rot), c = Math.cos(b.rot), lz = def.d / 2 + 2.4, at = { x: b.x + lz * s, z: b.z + lz * c, yaw: b.rot };
    folk.sim.services.combat?.harm(left.id, 0.12, 'fire and smoke');
    folk.give(left.id, Prio.Hurt, [
      { kind: 'goto', x: b.x + (lz + 7) * s, z: b.z + (lz + 7) * c, run: true },
      { kind: 'perform', anim: 'kneel', seconds: 9 },
    ], undefined, at);
    folk.say(left.id, 'I could not see. I could not see anything.', 5);
    if (by !== folk.playerId) { const p = folk.person(by), q = folk.person(left.id); if (p && q) folk.notify('info', `${p.first} has gone into the fire and brought ${q.first} out.`); }
    return left.id;
  }

  /** The roof comes in: whoever was still under it. */
  fellIn(b: BuildingState): void {
    const left = this.inside.get(b.id), folk = this.folk;
    if (!left) return;
    this.inside.delete(b.id);
    const def = BUILDINGS[b.kind], s = Math.sin(b.rot), c = Math.cos(b.rot), lz = def.d / 2 + 1.6;
    folk.strike(left.id, 1.25, 'a burning house that fell in', { x: b.x + lz * s, z: b.z + lz * c, drop: 1 });
  }

  /** Nobody has gone in yet: one of the family, or a neighbour, cannot stand it any longer. */
  private dare(g: Brigade, dt: number): void {
    const left = this.inside.get(g.b.id), folk = this.folk;
    if (!left || (left.t += dt) < DARE || g.b.damage > 0.8) return;
    left.t = DARE - 14;
    const a = folk.near(g.b.x, g.b.z, 40, 1, Prio.Hurt, (q) => folk.grown(q) && q.personId !== left.id)[0];
    if (!a) return;
    const def = BUILDINGS[g.b.kind], s = Math.sin(g.b.rot), c = Math.cos(g.b.rot), lz = def.d / 2 + 0.9;
    g.hands.delete(a.personId);
    folk.drop(a.personId);
    folk.give(a.personId, Prio.Hurt, [
      () => folk.say(a.personId, 'I am going in!', 2.5),
      { kind: 'goto', x: g.b.x + lz * s, z: g.b.z + lz * c, run: true },
      { kind: 'perform', anim: 'stagger', seconds: 2.2 },
      () => { if (g.b.onFire && this.bringOut(g.b, a.personId)) folk.sim.services.combat?.harm(a.personId, 0.14, 'fire and smoke'); },
      { kind: 'goto', x: g.b.x + (lz + 8) * s + 1.5 * c, z: g.b.z + (lz + 8) * c - 1.5 * s, run: true },
      { kind: 'perform', anim: 'kneel', seconds: 5 },
    ]);
  }

  /** After dark the nearest houses are knocked up. */
  private rouse(g: Brigade, want: number): void {
    const folk = this.folk, zone = folk.zone;
    if (!zone) return;
    const near = (folk.sim.state.buildingsAt.get(g.b.settlement) ?? []).filter((q) => q !== g.b && q.household && !q.onFire && Math.hypot(q.x - g.b.x, q.z - g.b.z) < 70)
      .sort((p, q) => Math.hypot(p.x - g.b.x, p.z - g.b.z) - Math.hypot(q.x - g.b.x, q.z - g.b.z));
    for (const q of near) {
      if (want <= 0) return;
      const hh = folk.sim.state.households.get(q.household);
      let n = 0;
      for (const id of hh?.members ?? []) {
        if (want <= 0 || n >= 2) break;
        const p = folk.person(id);
        if (!p || p.death || id === folk.playerId || folk.has(id) || p.estate === 'noble' || p.flags.captive || p.flags.tale || zone.agent(id)?.visible) continue;
        const age = ageYears(p, folk.sim.absDay), w = zone.whereabouts(id);
        if (age < 15 || age > 62 || !w.indoors || w.building !== q.id) continue;
        const def = BUILDINGS[q.kind], lz = def.d / 2 + 1, s = Math.sin(q.rot), c = Math.cos(q.rot);
        if (this.take(g, id, { x: q.x + lz * s + n * c, z: q.z + lz * c - n * s, yaw: q.rot })) { n++; want--; }
      }
    }
  }

  private take(g: Brigade, id: PersonId, at?: { x: number; z: number; yaw: number }): boolean {
    const h: Hand = { id, slot: g.hands.size, there: false };
    // (the man with the hook goes to the house next door)
    if (!this.folk.give(id, Prio.Fire, [{ kind: 'goto', x: g.well.x, z: g.well.z, run: true }], undefined, at)) return false;
    g.hands.set(id, h);
    return true;
  }

  private run(g: Brigade, dt: number): void {
    const folk = this.folk;
    g.t += dt;
    if (!g.b.onFire) { if (g.b.damage < 0.9) this.bringOut(g.b, this.folk.playerId); this.end(g, g.b.damage < 0.9); return; }
    this.dare(g, dt);
    // who has gone (hurt, called away, too far)
    let left = false;
    for (const id of [...g.hands.keys()]) if (folk.prioOf(id) > Prio.Fire || !folk.zone?.agent(id)) { g.hands.delete(id); left = true; }
    g.callT -= dt;
    if (g.callT <= 0 && g.hands.size < HANDS) {
      g.callT = 4;
      const before = g.hands.size;
      for (const ag of folk.near(g.b.x, g.b.z, CALL, HANDS - before, Prio.Fire, (a) => folk.hand(a))) this.take(g, ag.personId);
      if (!g.roused && g.hands.size < 8) { g.roused = true; this.rouse(g, 10 - g.hands.size); }
      if (g.hands.size !== before) { left = true; const one = [...g.hands.keys()][hash3(g.b.id, Math.floor(g.t)) % g.hands.size]; if (one) folk.say(one, SHOUTS[hash3(one, Math.floor(g.t)) % SHOUTS.length], 3); }
    }
    if (left) this.line(g);
    g.passT -= dt;
    if (g.chain) {
      const on = [...g.hands.values()].filter((h) => h.there).length;
      if (g.passT <= 0 && on >= Math.max(2, g.slots * 0.6)) { g.passT = 1.5; this.throws(g.b, 1, g.edge, g.b); g.thrown++; }
    }
  }

  /** Everybody to his place: a line when it reaches, else each with his own bucket. */
  private line(g: Brigade): void {
    const folk = this.folk, hands = [...g.hands.values()];
    g.slots = hands.length;
    // one of them with a hook, when there are enough
    const next = this.nextDoor(g.b);
    if (hands.length >= 7 && next && !g.hook) {
      const h = hands[hands.length - 1];
      g.hook = h.id; g.hands.delete(h.id); hands.pop(); g.slots--;
      this.hook(g, h.id, next);
    }
    g.chain = g.slots >= 3 && g.far <= (g.slots - 1) * PACE;
    const lx = (g.edge.x - g.well.x) / Math.max(0.1, g.far), lz = (g.edge.z - g.well.z) / Math.max(0.1, g.far), along = Math.atan2(lx, lz);
    if (g.chain) hands.sort((a, b) => a.id - b.id).forEach((h, i) => {
      const k = g.slots > 1 ? i / (g.slots - 1) : 0, side = i % 2 === 0 ? 1 : -1, last = i >= g.slots - 1, first = i === 0;
      const to = { x: g.well.x + lx * g.far * k + (last || first ? 0 : -lz * side * 0.35), z: g.well.z + lz * g.far * k + (last || first ? 0 : lx * side * 0.35) };
      const ag = folk.zone?.agent(h.id);
      if (h.slot === i && h.there && ag && Math.hypot(ag.x - to.x, ag.z - to.z) < 1) return;
      h.slot = i; h.there = false;
      const yaw = last ? Math.atan2(g.b.x - to.x, g.b.z - to.z) : first ? along + Math.PI : along + side * (Math.PI / 2);
      this.renew(h.id, [
        { kind: 'goto', ...to, run: true, main: 'bucket' }, () => { h.there = true; },
        { kind: 'perform', anim: last ? 'throw_bucket' : first ? 'work_lift' : 'pass_bucket', mainHand: 'bucket', seconds: 400, yaw },
      ]);
    }); else hands.forEach((h, i) => { if (h.slot < 0 || !h.there) { h.slot = i; h.there = true; this.carry(g, h); } });
  }

  /** A new thing to do in the same work. */
  private renew(id: PersonId, steps: Step[], done?: () => void): void { this.folk.swap(id, Prio.Fire, steps, done); }

  /** One man with his bucket: to the well, back, and over it. */
  private carry(g: Brigade, h: Hand): void {
    if (!this.brigades.has(g.b.id) || !g.hands.has(h.id)) return;
    const a = Math.atan2(g.edge.x - g.b.x, g.edge.z - g.b.z) + (hash01(h.id, 3) - 0.5) * 1.6, def = BUILDINGS[g.b.kind], r = Math.hypot(def.w, def.d) / 2 + 1.4;
    const to = { x: g.b.x + Math.sin(a) * r, z: g.b.z + Math.cos(a) * r }, w = { x: g.well.x + (hash01(h.id, 5) - 0.5) * 2, z: g.well.z + (hash01(h.id, 6) - 0.5) * 2 };
    this.renew(h.id, [
      { kind: 'goto', ...w, run: true, main: 'bucket' }, { kind: 'perform', anim: 'work_lift', mainHand: 'bucket', seconds: 1.5 },
      { kind: 'goto', ...to, run: true, main: 'bucket' }, { kind: 'perform', anim: 'throw_bucket', mainHand: 'bucket', seconds: 0.55, yaw: Math.atan2(g.b.x - to.x, g.b.z - to.z) },
      () => { if (g.b.onFire) { this.throws(g.b, 1, to, g.b); g.thrown++; } },
      { kind: 'perform', anim: 'throw_bucket', mainHand: 'bucket', seconds: 0.6, yaw: Math.atan2(g.b.x - to.x, g.b.z - to.z) },
    ], () => { if (this.brigades.get(g.b.id) === g && g.hands.has(h.id)) this.carry(g, h); });
  }

  /** The nearest roof the fire could go to. */
  private nextDoor(b: BuildingState): BuildingState | null {
    let best: BuildingState | null = null, bd = 24;
    for (const q of this.folk.sim.state.buildingsAt.get(b.settlement) ?? []) {
      if (q === b || q.onFire || q.construction < 1 || q.damage > 0.6 || !this.folk.sim.services.happenings?.wouldBurn || this.folk.sim.services.happenings.wouldBurn(q.id)) continue;
      const d = Math.hypot(q.x - b.x, q.z - b.z);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  private hook(g: Brigade, id: PersonId, q: BuildingState): void {
    const def = BUILDINGS[q.kind], d = Math.hypot(g.b.x - q.x, g.b.z - q.z) || 1, r = Math.min(d / 2, Math.max(def.w, def.d) / 2 + 1.3);
    const to = { x: q.x + ((g.b.x - q.x) / d) * r, z: q.z + ((g.b.z - q.z) / d) * r };
    this.renew(id, [
      { kind: 'goto', ...to, run: true, main: 'bill' },
      () => this.folk.say(id, 'Get the thatch off this one, or it goes too!', 3.5),
      { kind: 'perform', anim: 'work_rake', mainHand: 'bill', seconds: 60, yaw: Math.atan2(q.x - to.x, q.z - to.z) },
    ]);
  }

  /** Water on it. */
  throws(b: BuildingState, n: number, from: Point, at: Point): boolean {
    const folk = this.folk, v = (this.wet.get(b.id) ?? 0) + n;
    this.wet.set(b.id, v);
    const d = Math.hypot(at.x - from.x, at.z - from.z) || 1, x = from.x + ((at.x - from.x) / d) * 2, z = from.z + ((at.z - from.z) / d) * 2;
    const fx = (folk.zone as { work?: { queue: { add(kind: string, x: number, y: number, z: number, k: number): void } } } | undefined)?.work?.queue, y = folk.sim.world.heightAt(x, z);
    fx?.add('splash', x, y + 1.6, z, 1); fx?.add('steam', x, y + 2.2, z, 1);
    folk.noise('splash', x, z, 0.6, 45);
    if (v < bucketsFor(b)) return false;
    if (!folk.sim.services.happenings?.quench?.(b.id)) return false;
    this.wet.delete(b.id);
    folk.noise('quench', b.x, b.z, 1, 80);
    for (let i = 0; i < 5; i++) fx?.add('steam', b.x + (hash01(b.id, i) - 0.5) * 4, folk.sim.world.heightAt(b.x, b.z) + 2 + i * 0.4, b.z + (hash01(b.id, i, 2) - 0.5) * 4, 1);
    return true;
  }

  private end(g: Brigade, saved: boolean): void {
    this.brigades.delete(g.b.id);
    const folk = this.folk, ids = [...g.hands.keys(), ...(g.hook ? [g.hook] : [])];
    ids.forEach((id, i) => {
      if (folk.prioOf(id) !== Prio.Fire) return;
      if (!saved) { if (g.b.damage < 0.9) folk.drop(id); return; } // (it falls in: they are running already)
      this.renew(id, [{ kind: 'perform', anim: i % 3 === 0 ? 'wave' : 'idle', seconds: 2.5 + 2 * hash01(id, 4), yaw: Math.atan2(g.b.x - (folk.zone?.agent(id)?.x ?? 0), g.b.z - (folk.zone?.agent(id)?.z ?? 0)) }]);
      if (i === 0) folk.say(id, CHEERS[hash3(id, g.b.id) % CHEERS.length], 4);
    });
    if (!saved && g.b.damage >= 0.9) for (const id of ids) if (folk.prioOf(id) === Prio.Fire) this.renew(id, [{ kind: 'flee', from: { x: g.b.x, z: g.b.z } }]);
    if (saved && g.thrown >= 4) folk.notify('info', `${ids.length >= 3 ? 'The neighbours have' : 'They have'} put the fire out.`);
  }

  clear(): void { for (const g of [...this.brigades.values()]) this.end(g, false); this.wet.clear(); this.inside.clear(); }
}
