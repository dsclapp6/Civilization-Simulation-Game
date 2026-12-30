// Cities at war with one another (docs/WAR.md §Cities at war). At any time a few pairs of great places of different crowns are at odds. By
// the gates of such a place sharpened stakes lie across the road, men stand to arms among them, no stranger is let in on the levy alone, and
// now and then the other side is there: a band before the gate, fighting the men who have come out to it. He may go round, he may be set
// upon with the rest, or he may take the city's side. Which places are at war is kept; the bands are not.
import { formatMoney } from '../money';
import { hash01, pointInPolygon } from '../../core/math';
import type { WorldPropView } from '../../core/view';
import type { Settlement } from '../../world/types';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import type { CareerId } from '../careers';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { NONE, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';

export interface FrontWar { a: number; b: number; since: number; until: number }
export interface FrontSave { wars: FrontWar[]; next: number; /** By place: the day of the last fight at its gate. */ fought: Record<number, number>; told: number[]; /** Places at whose gate his word was heard out, and the day. */ word?: Record<number, number> }
interface Fray { sid: number; foe: number; ours: PersonId[]; theirs: PersonId[]; x: number; z: number; fight: number; t: number; joined: boolean; done: boolean; /** It is the hero's own town (sim/hero/post.ts): told how it ended, and whether he stood in it. */ home?: (held: boolean, there: boolean) => void; /** A second line of theirs still to come (his own town), and the way the gate looks. */ more?: number; yaw?: number }
type Note = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string) => void;

/** How long a war lasts and how long till another begins (days); how far apart two places at odds may lie (m). */
const LASTS = [16, 34] as const, BETWEEN = [2, 6] as const, REACH = 9000;
/** From here the works before the gates are to be seen (m); a fight begins when he is this near a gate, and is over for him this far off. */
const SHOW = 420, FRAY = [55, 150] as const, GONE = 260;
/** Days between one fight at a place's gates and the next, and the chance of one when he comes by. */
const AGAIN = 1.2, CHANCE = 0.55;
/** Those who come see him as one of them from here (m). */
const SET_ON = 15;
export const BARRICADE_ID = 76_000_000;

export class Fronts {
  private slow = 0;
  private begun = false;
  private fray: Fray | null = null;
  private men = new Map<string, PersonId[]>();
  private diced = '';
  private key = '';
  private drawn: WorldPropView[] = [];
  version = 1;
  quiet: () => boolean = () => false;

  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly save: () => FrontSave,
    private readonly touched: () => void, private readonly notify: Note,
  ) {}

  private places(): Settlement[] { return this.sim.world.settlements.filter((s) => (s.kind === 'city' || s.kind === 'town') && !!s.walls && !!s.gates?.length); }
  /** The hero's own town is not put at war behind his back: what comes to it, the tale and the tide bring. */
  private own(sid: number): boolean { const h = this.sim.services.hero?.save()?.home; return sid === h; }

  /** The place this one is at war with, or null. */
  foeOf(sid: number): Settlement | null {
    for (const w of this.save().wars) if (w.a === sid || w.b === sid) return this.sim.world.settlements[w.a === sid ? w.b : w.a] ?? null;
    return null;
  }
  wars(): readonly FrontWar[] { return this.save().wars; }

  /** Once a day: old wars burn out, new ones begin between near neighbours of different crowns. */
  tick(): void {
    const d = this.save(), day = this.sim.absDay;
    const over = d.wars.filter((w) => day >= w.until);
    if (over.length) { d.wars = d.wars.filter((w) => day < w.until); d.told = d.told.filter((s) => d.wars.some((w) => w.a === s || w.b === s)); this.touched(); this.version++; this.key = '?'; }
    const all = this.places(), want = Math.max(1, Math.round(all.length * 0.17));
    if (d.wars.length >= want || day < d.next) return;
    const busy = new Set(d.wars.flatMap((w) => [w.a, w.b])), rng = this.sim.rng('fronts');
    let best: { a: number; b: number; s: number } | null = null;
    for (const a of all) for (const b of all) {
      if (a.id >= b.id || a.kingdom === b.kingdom || busy.has(a.id) || busy.has(b.id) || this.own(a.id) || this.own(b.id)) continue;
      const m = Math.hypot(a.x - b.x, a.z - b.z);
      if (m > REACH) continue;
      const s = -m / REACH + rng.next() * 0.6 + (a.kind === 'city' ? 0.2 : 0) + (b.kind === 'city' ? 0.2 : 0);
      if (!best || s > best.s) best = { a: a.id, b: b.id, s };
    }
    if (!best) { d.next = day + 5; this.touched(); return; }
    d.wars.push({ a: best.a, b: best.b, since: day, until: day + rng.range(LASTS[0], LASTS[1]) });
    // (the first ones are already burning when the game begins)
    d.next = d.wars.length < want && day < this.sim.state.run.startedDay + 1 ? day : day + rng.range(BETWEEN[0], BETWEEN[1]);
    this.touched(); this.version++; this.key = '?';
    if (d.next <= day) this.tick();
  }

  // ---- the gates ----

  /** A stranger at the gate of a place at war: what it takes to be let in (pence), or null where he is known or nobody is at war. */
  strict(sid: number): { foe: Settlement; bribe: number; heard: boolean } | null {
    const foe = this.foeOf(sid), st = this.sim.services.standing;
    if (!foe || this.own(sid) || (st?.of(sid) ?? 0) >= 15) return null;
    const lvl = this.sim.services.hero?.levelFor(this.sim.state.run.playerId) ?? 1;
    return { foe, bribe: 24 + lvl * 4 + (this.sim.world.settlements[sid].kind === 'city' ? 12 : 0), heard: (this.save().word?.[sid] ?? -9) > this.sim.absDay - 1 };
  }
  /** He gives his word that he is nobody's spy: they believe him or they do not, and he is not heard again that day. */
  plead(sid: number): boolean {
    const d = this.save(), me = this.sim.state.persons.get(this.sim.state.run.playerId);
    (d.word ??= {})[sid] = this.sim.absDay;
    this.touched();
    const st = this.sim.services.standing?.of(sid) ?? 0;
    return this.sim.rng('fronts').next() < 0.3 + (me?.skills?.persuasion ?? 0) / 200 + Math.max(-0.2, Math.min(0.2, st / 60));
  }

  // ---- what is seen and what happens there ----

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.5;
    const b = this.deps.player?.body(), me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!b || !me || me.death || !this.sim.state.run.hero) return;
    if (!this.begun) { this.begun = true; this.tick(); }
    const near = this.places().filter((s) => this.foeOf(s.id) && Math.hypot(s.x - b.x, s.z - b.z) < s.radius + SHOW);
    this.posts(near, b);
    if (this.fray) { this.watch(this.fray, b, me.id); return; }
    const s = near[0];
    if (!s || me.flags.captive || this.quiet()) return;
    const d = this.save(), foe = this.foeOf(s.id)!;
    if (!d.told.includes(s.id)) {
      d.told.push(s.id); this.touched();
      this.notify('warn', `${s.name} is at war with ${foe.name}. There are stakes across the road, and strangers are not welcome.`);
    }
    if (this.sim.services.combat?.isFighting(me.id) || this.sim.absDay - (d.fought[s.id] ?? -9) < AGAIN) return;
    const g = this.gates(s).map((q) => ({ q, m: Math.hypot(q.x - b.x, q.z - b.z) })).sort((p, q) => p.m - q.m)[0];
    if (!g || g.m < FRAY[0] || g.m > FRAY[1] || (s.walls && pointInPolygon(b.x, b.z, s.walls))) return;
    // (one cast for each time he comes by)
    const cast = `${s.id}:${Math.floor(this.sim.absDay * 4)}`;
    if (this.diced === cast) return;
    this.diced = cast;
    if (hash01(s.id, Math.floor(this.sim.absDay * 4), 71) < CHANCE) this.begin(s, foe, g.q);
  }

  private gates(s: Settlement): Array<{ x: number; z: number; yaw: number }> { return (s.gates ?? []).map((g) => ({ x: g.x, z: g.z, yaw: Math.atan2(g.x - s.x, g.z - s.z) })); }

  private make(s: Settlement, career: CareerId, level: number): PersonId {
    const st = this.sim.state, rng = this.sim.rng('fronts');
    const p = createPerson(st, rng, { culture: s.culture, sex: 'm', age: rng.range(20, 45), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career, stage: 1, tier: 3, estate: 'free' });
    p.flags.camp = true; p.flags.road = true; p.lvl = Math.max(1, Math.round(level));
    st.touch(p);
    return p.id;
  }
  private put(id: PersonId, x: number, z: number, yaw: number, main: string): boolean {
    const zone = this.deps.zone, o = { x: 0, z: 0 };
    if (!zone?.summon || !zone.nav) return false;
    if (!zone.nav.walkable(x, z)) { if (!zone.nav.nearestWalkable(x, z, 9, o)) return false; x = o.x; z = o.z; }
    if (this.sim.world.waterSurfaceAt(x, z) !== null) return false;
    zone.summon(id, x, z, yaw, { main: main as never, off: main === 'longbow' ? 'none' : 'shield_heater' });
    return true;
  }
  private drop(ids: readonly PersonId[]): void {
    for (const id of ids) { this.deps.zone?.dismiss?.(id); const p = this.sim.state.persons.get(id); if (p && !p.death && !p.flags.captive) this.sim.state.forgetPerson(p); }
  }
  private level(s: Settlement): number { return this.sim.services.hero?.landLevel?.(s.x, s.z) ?? 3; }

  /** Three or four men among the stakes before each gate he is near: two on watch, one mending the works, a bowman. */
  private posts(near: readonly Settlement[], b: { x: number; z: number }): void {
    const want = new Set<string>();
    for (const s of near) this.gates(s).forEach((g, i) => {
      if (Math.hypot(g.x - b.x, g.z - b.z) > 135 || this.fray?.sid === s.id) return;
      const key = `${s.id}:${i}`;
      want.add(key);
      if (this.men.has(key)) return;
      const ids: PersonId[] = [];
      const c = Math.cos(g.yaw), q = Math.sin(g.yaw);
      ([[-6.4, 15, 'soldier', 'spear', 'idle'], [6.2, 17, 'man_at_arms', 'spear', 'idle'], [7.6, 21.5, 'soldier', 'none', 'work_hammer'], [-7.8, 20, 'archer', 'longbow', 'idle']] as const).forEach(([lx, lz, career, arm, anim]) => {
        const id = this.make(s, career, this.level(s) + 1);
        if (!this.put(id, g.x + c * lx + q * lz, g.z - q * lx + c * lz, g.yaw + (anim === 'work_hammer' ? 2.6 : 0), arm === 'none' ? 'spear' : arm)) { this.drop([id]); return; }
        this.deps.zone?.command(id, { kind: 'perform', anim, mainHand: anim === 'work_hammer' ? 'hammer' : arm, seconds: 1e7 } as never);
        ids.push(id);
      });
      this.men.set(key, ids);
    });
    for (const [key, ids] of this.men) if (!want.has(key) && !ids.some((id) => this.sim.services.combat?.isFighting(id))) { this.drop(ids); this.men.delete(key); }
  }

  /** The other side is before the gate, and the city's men have come out to it. */
  begin(s: Settlement, foe: Settlement, g: { x: number; z: number; yaw: number }, home?: (held: boolean, there: boolean) => void): boolean {
    const combat = this.sim.services.combat;
    if (!combat || this.fray) return false;
    const lvl = this.level(s), n = 9 + Math.floor(hash01(s.id, Math.floor(this.sim.absDay), 5) * 4);
    const cx = g.x + Math.sin(g.yaw) * 33, cz = g.z + Math.cos(g.yaw) * 33, c = Math.cos(g.yaw), q = Math.sin(g.yaw);
    const theirs = this.row(foe, n, lvl, { x: cx, z: cz }, 1, g.yaw + Math.PI, g.yaw), ours = this.row(s, home ? n + 1 : n - 1, lvl, { x: cx, z: cz }, -1, g.yaw, g.yaw);
    if (theirs.length < 3 || ours.length < 3) { this.drop([...theirs, ...ours]); return false; }
    // before his own town the two lines stand and shout until he is there, or until somebody has had enough of it
    const fight = home ? 0 : combat.engage([{ faction: `city:${foe.id}`, people: theirs }, { faction: `city:${s.id}`, people: ours }], { at: { x: cx, z: cz }, reason: 'war', yieldAllowed: false });
    this.fray = { sid: s.id, foe: foe.id, ours, theirs, x: cx, z: cz, fight, t: 0, joined: false, done: false, ...(home ? { home, more: 1, yaw: g.yaw } : {}) };
    if (!home) this.save().fought[s.id] = this.sim.absDay;
    this.touched();
    this.notify('danger', home ? `The men of ${foe.name} are at ${s.name}! Go in among your own, and throw them back!` : `Fighting before the gate of ${s.name}! The men of ${foe.name} are at the stakes. Keep clear, or take the city's side.`);
    return true;
  }
  private row(of: Settlement, count: number, lvl: number, c0: { x: number; z: number }, out: number, yaw: number, way: number): PersonId[] {
    const ids: PersonId[] = [], c = Math.cos(way), q = Math.sin(way);
    for (let i = 0; i < count; i++) {
      const bow = i % 4 === 3, lx = (i - (count - 1) / 2) * 2.1, lz = out * (bow ? 8.5 : 4 + (i % 2) * 1.4);
      const id = this.make(of, bow ? 'archer' : i === 0 ? 'man_at_arms' : 'soldier', lvl + (i === 0 ? 2 : 0));
      if (this.put(id, c0.x + c * lx + q * lz, c0.z - q * lx + c * lz, yaw, bow ? 'longbow' : i % 3 ? 'spear' : 'sword')) ids.push(id); else this.drop([id]);
    }
    return ids;
  }
  private able(ids: readonly PersonId[]): PersonId[] { return ids.filter((id) => { const p = this.sim.state.persons.get(id); return !!p && !p.death && !p.flags.captive && p.health.hp > 0.12; }); }

  private watch(f: Fray, b: { x: number; z: number }, me: PersonId): void {
    const combat = this.sim.services.combat, m = Math.hypot(f.x - b.x, f.z - b.z);
    f.t += 0.5;
    const theirs = this.able(f.theirs), ours = this.able(f.ours), s = this.sim.world.settlements[f.sid];
    if (f.home && !f.fight) {
      if (m > 42 && f.t < 45) return;
      f.fight = combat?.engage([{ faction: `city:${f.foe}`, people: theirs }, { faction: `city:${f.sid}`, people: ours }], { at: { x: f.x, z: f.z }, reason: 'war', yieldAllowed: false }) ?? 0;
      f.t = 0;
      return;
    }
    // his own people: he is one of them as soon as he is there, and again whenever he comes back to it
    if (f.home && f.fight && !f.done && f.t >= 0.5 && m < 38 && !combat?.isFighting(me)) this.join(f, me);
    // the rest of them come up out of the fields when the first line is thin
    if (f.home && f.more && theirs.length <= 3 && f.fight) {
      f.more = 0;
      const foe = this.sim.world.settlements[f.foe], c = { x: f.x + Math.sin(f.yaw ?? 0) * 26, z: f.z + Math.cos(f.yaw ?? 0) * 26 };
      const next = this.row(foe, 6, this.level(s), c, 1, (f.yaw ?? 0) + Math.PI, f.yaw ?? 0), with_ = theirs.find((id) => combat?.isFighting(id));
      if (next.length) {
        f.theirs.push(...next); theirs.push(...next);
        if (with_ && combat?.joinAlly) for (const id of next) combat.joinAlly(id, with_);
        else combat?.engage([{ faction: `city:${f.foe}`, people: next }, { faction: `city:${f.sid}`, people: ours }], { at: { x: f.x, z: f.z }, reason: 'war', yieldAllowed: false });
        if (m < 160) this.notify('danger', `More of them! ${foe.name} has kept a second line back.`);
      }
    }
    if (combat?.isFighting(me) && !f.joined && ours.some((id) => combat.fightOf?.(id) === combat.fightOf?.(me))) f.joined = true;
    // one who stands among them is one of them, to those who came to kill
    if (!f.joined && !f.done && m < SET_ON + 12 && !combat?.isFighting(me)) {
      const by = theirs.find((id) => { const a = this.deps.zone?.agent(id); return !!a && Math.hypot(a.x - b.x, a.z - b.z) < SET_ON * 0.6; });
      if (by) { this.join(f, me); this.notify('danger', `The men of ${this.sim.world.settlements[f.foe].name} take you for one of the city's!`); }
    }
    if (!f.done && (!theirs.length || !ours.length || (f.t > 4 && ![...theirs, ...ours].some((id) => combat?.isFighting(id))))) {
      f.done = true; f.t = 0;
      const held = theirs.length === 0 || ours.length >= theirs.length;
      for (const id of theirs) this.deps.zone?.command(id, { kind: 'flee', from: { x: s.x, z: s.z } } as never);
      if (f.home) {
        // his own town: what comes of it is written elsewhere
        const cb = f.home; f.home = undefined;
        if (held && f.joined) this.sim.services.standing?.change(s.id, 14, 'you stood with them when it counted', 0.5);
        this.notify(held ? 'gain' : 'loss', held ? `They run! ${s.name} is held.` : `${s.name} could not be held. They are in among the houses.`);
        cb(held, f.joined);
      } else if (f.joined && held) {
        this.sim.services.standing?.change(s.id, 18, 'you stood with them before the gate', 0.5);
        const p = this.sim.state.persons.get(me)!;
        const pence = 8 + this.level(s) * 3;
        p.money += pence; this.sim.state.touch(p);
        this.sim.services.standing?.payToll?.(s.id);
        this.notify('gain', `The gate held. ${formatMoney(pence)} from the reeve of ${s.name}, and its people will not forget who stood there. The gate is open to you.`);
      } else if (m < 160) this.notify('info', held ? `The men of ${s.name} have held their gate.` : `The men of ${s.name} are beaten back behind their gate.`);
    }
    if ((f.done && f.t > 6 && m > 90) || m > GONE + 60) {
      if (f.home) { const cb = f.home; f.home = undefined; cb(ours.length >= theirs.length, false); }
      this.drop([...f.ours, ...f.theirs]); this.fray = null;
    }
  }
  private join(f: Fray, me: PersonId): boolean {
    const combat = this.sim.services.combat, ally = this.able(f.ours).find((id) => combat?.isFighting(id));
    if (!combat) return false;
    if (ally && combat.joinAlly?.(me, ally)) { f.joined = true; return true; }
    const foes = this.able(f.theirs).filter((id) => !combat.isFighting(id));
    f.joined = !!foes.length && combat.engage([{ faction: 'player', people: [me] }, { faction: `city:${f.foe}`, people: foes }], { at: { x: f.x, z: f.z }, reason: 'war', yieldAllowed: true }) > 0;
    return f.joined;
  }
  fight(): Readonly<Fray> | null { return this.fray; }

  list(target: TargetRef, out: ActionOption[]): void {
    const f = this.fray, b = this.deps.player?.body();
    if (target.kind !== 'self' || !f || f.done || f.joined || !b || Math.hypot(f.x - b.x, f.z - b.z) > 70) return;
    out.push({ id: 'wilds.stand', provider: 'wilds', label: `Stand with the men of ${this.sim.world.settlements[f.sid].name}`, category: 'combat', target, enabled: true, seconds: 0.3, range: 999, priority: 90, preview: 'They will remember it.' });
  }
  complete(o: ActionOption): ActionOutcome | null {
    if (o.id !== 'wilds.stand') return null;
    const f = this.fray;
    if (!f || !this.join(f, this.sim.state.run.playerId)) return { ok: false, message: 'It is over.' };
    return { ok: true, message: 'You are with them now.' };
  }

  // ---- the works ----

  props(): readonly WorldPropView[] {
    const b = this.deps.player?.body();
    const near = b ? this.places().filter((s) => this.foeOf(s.id) && Math.hypot(s.x - b.x, s.z - b.z) < s.radius + SHOW) : [];
    const key = near.map((s) => s.id).join();
    if (key === this.key) return this.drawn;
    this.key = key; this.version++;
    this.drawn = [];
    let n = 0;
    for (const s of near) {
      for (const g of this.gates(s)) {
        const c = Math.cos(g.yaw), q = Math.sin(g.yaw);
        // two rows, each open at the other's closed end, so a cart must turn between them; heaps of stone and spare timber behind
        const put = (kind: string, lx: number, lz: number, rot: number, scale = 1, count?: number): void => {
          const x = g.x + c * lx + q * lz, z = g.z - q * lx + c * lz;
          if (this.sim.world.waterSurfaceAt(x, z) === null) this.drawn.push({ id: BARRICADE_ID + n++, kind, x, z, rot: g.yaw + rot, scale, ...(count ? { count } : {}) });
        };
        for (const [lx, lz] of [[-7.4, 24], [-4.6, 24.4], [-1.8, 24], [7.4, 18], [4.6, 18.4], [1.8, 18], [-10.4, 23.2], [10.4, 17.2]]) put('barricade', lx, lz, (hash01(n, s.id) - 0.5) * 0.3, 0.95 + hash01(n, 3) * 0.15);
        put('stone_pile', -8.6, 15.5, 0.4, 0.8, 4); put('timber_stack', 9.2, 22.4, 0.2, 0.8, 3);
      }
      // and across the streets within, short of the market place
      const inner = this.gates(s).slice(0, 4);
      for (const g of inner) {
        const r = Math.hypot(g.x - s.x, g.z - s.z), k = Math.max(0.45, 1 - 46 / r), x = s.x + (g.x - s.x) * k, z = s.z + (g.z - s.z) * k;
        for (const side of [-1, 1]) {
          const px = x + Math.cos(g.yaw) * side * 4.4, pz = z - Math.sin(g.yaw) * side * 4.4;
          if (this.deps.zone?.nav && !this.deps.zone.nav.walkable(px, pz)) continue;
          this.drawn.push({ id: BARRICADE_ID + n++, kind: 'barricade', x: px, z: pz, rot: g.yaw + side * 0.25, scale: 0.9 });
        }
      }
    }
    this.solid();
    return this.drawn;
  }
  private solid(): void { const nav = this.deps.zone?.nav; if (nav) nav.works = this.drawn.filter((p) => p.kind === 'barricade').map((p) => ({ x: p.x, z: p.z, rot: p.rot, hw: 1.3 * p.scale, hd: 0.55 })); }

  clear(): void { if (this.fray) this.drop([...this.fray.ours, ...this.fray.theirs]); this.fray = null; for (const ids of this.men.values()) this.drop(ids); this.men.clear(); }
}
