// The plough teams (docs/WORKSHOPS.md §The plough team): a pair of oxen under one yoke, the heavy plough behind them, a man at the stilts and a
// boy or a woman walking beside the beasts with the goad. The economy says which strips are being ploughed today and in what hours
// (EconomyApi.ploughing); a village has as many teams out as it has pairs of oxen. The team is moved here as one thing along the strip's furrows
// (sim/ploughing.ts) — the beasts ahead, the plough and the man behind on the same line — and the strip shows as turned exactly what the share has
// passed over (`fronts`). The men are the zone's own people: their schedule sends them to the field, the team waits until they are at their
// places, and rests with them at noon. When the player ploughs with a team (their own oxen or the village's), the same team goes with them.
import type { SiegeWorkDrawItem } from '../core/view';
import { angleDiff, clamp, hash01 } from '../core/math';
import { DAY_SECONDS } from '../core/time';
import type { PloughDay } from '../sim/economy/types';
import { furrowsCut, landSpot, leaveOut, nearestWay, ploughLand, spanProgress, type LandSpot, type PloughLand } from '../sim/ploughing';
import { ageYears } from '../sim/state';
import type { Person, PersonId } from '../sim/state';
import type { Animal } from './animals';
import { Mode } from './schedule';
import type { Zone } from './zone';

/** Teams are kept for strips this near the focus (m), dropped beyond the second. */
const NEAR = 250, FAR = 310;
/** Teams out at once in one village at most, however many oxen it has. */
const VILLAGE_TEAMS = 6;
/** Along the way from the share (m): the middle of the beasts, the yoke on their necks, the driver beside them, the ploughman at the stilts. */
const OXEN = 3.15, YOKE = 3.98, DRIVER = 2.7, MAN = -1.93;
/** To the side of the way (m, + right): the two beasts, and the driver on the unploughed land to the left. */
const ABREAST = 0.56, DRIVER_SIDE = -1.75;
/** Height of the yoke over the ground at the oxen's necks (m), and of the plough's draught ring; where that ring is ahead of the share. */
const YOKE_Y = 1.42, RING_Y = 0.6, RING_Z = 1.76;
/** A team without its driver starts after this long; a man that is not there at all is looked for again after the second (s). */
const PATIENCE = 45, LOST = 150;
/** The pace of the player's team (m/s), and how long it stands waiting after they let go of the stilts (s). */
const HERO_PACE = 1.2, HERO_WAIT = 60;

const CALLS = ['Walk on!', 'Hup, hup!', 'Steady now, Bright.', 'Draw, Bright! Draw, Lyon!', 'Keep the line, you two.'];
const TURN_CALLS = ['Come round! Come round!', 'Gee round, Lyon!', 'Round with you, easy now.'];

export interface PloughStand { x: number; z: number; yaw: number; role: 'plough' | 'goad'; doing: 'work' | 'stand' | 'rest'; speed: number }

export interface PloughFront { strip: number; /** Furrows turned (whole ones and the part of the one being cut). */ cut: number }

export class PloughTeam {
  readonly strip: number;
  readonly land: PloughLand;
  day: PloughDay | null;
  /** The share, metres along the way, and the team's speed. */
  s = 0; v = 0;
  /** At the stilts, and with the goad (0 = nobody yet). */
  man: PersonId = 0; driver: PersonId = 0;
  oxen: Animal[] = [];
  state: 'night' | 'gather' | 'work' | 'rest' | 'done' = 'night';
  /** Seconds in the state; since the team last called to the beasts; since the last clods flew. */
  t = 0; callT = 4; fxT = 0;
  /** The player's team; seconds since they last had the stilts in hand; the most the strip has shown as turned. */
  hero = false; idleT = 0; shown = 0;
  /** Gear drawn: how far the wheels have turned (rad), how deep the share is (0..1). */
  roll = 0; deep = 0;
  readonly at: LandSpot = { x: 0, z: 0, yaw: 0, pass: 0, turning: false };
  readonly plough: SiegeWorkDrawItem;
  readonly yoke: SiegeWorkDrawItem;
  px = 0; pz = 0; py = 0; pyaw = 0; yx = 0; yz = 0; yy = 0; yyaw = 0;
  dp = [0, 0, 0, 0]; dy = [0, 0, 0, 0];

  constructor(land: PloughLand, day: PloughDay | null) {
    this.strip = land.strip; this.land = land; this.day = day;
    this.plough = { id: 30_000_000 + land.strip * 2, kind: 'plough', x: 0, y: 0, z: 0, yaw: 0, swing: 0, roll: 0, pitch: 0, tilt: 0 };
    this.yoke = { id: 30_000_001 + land.strip * 2, kind: 'yoke', x: 0, y: 0, z: 0, yaw: 0, turn: 0, dip: 0, reach: 2.4 };
  }
}

export class PloughTeams {
  readonly teams = new Map<number, PloughTeam>();
  private readonly byPerson = new Map<PersonId, PloughTeam>();
  /** The strips each village has given a team today. */
  private readonly picked = new Map<number, Set<number>>();
  private readonly pairs = new Map<number, { day: number; n: number }>();
  private lookT = -1e9;
  private readonly spot: LandSpot = { x: 0, z: 0, yaw: 0, pass: 0, turning: false };
  private readonly stand: PloughStand = { x: 0, z: 0, yaw: 0, role: 'plough', doing: 'stand', speed: 0 };
  private readonly gear: SiegeWorkDrawItem[] = [];
  private readonly frontList: PloughFront[] = [];
  private lastNow = -1;

  constructor(private readonly z: Zone) {}

  // ---------------------------------------------------------------------------------------------
  // asked by the schedule and the behaviour
  // ---------------------------------------------------------------------------------------------

  /** Is there a team at work on this strip (others keep out of its way)? */
  has(strip: number): boolean { return this.teams.has(strip); }

  /** Is this person at the plough at `now`: their part, the hours of that day's work, and where they stand; null when they are not. */
  duty(person: PersonId, now: number): { role: 'plough' | 'goad'; from: number; until: number; x: number; z: number; yaw: number } | null {
    const T = this.byPerson.get(person);
    if (!T || T.hero || !T.day || T.state === 'done') return null;
    const day = Math.floor(now);
    let from = Infinity, until = -Infinity;
    for (const [a, b] of T.day.spans) if (Math.floor(a) === day) { from = Math.min(from, a); until = Math.max(until, b); }
    if (now < from || now >= until) return null;
    const s = this.standOf(T, person);
    return { role: s.role, from, until, x: s.x, z: s.z, yaw: s.yaw };
  }

  /** Where one of the men belongs just now. */
  standFor(person: PersonId): PloughStand | null {
    const T = this.byPerson.get(person);
    return T ? this.standOf(T, person) : null;
  }

  /** The player at the stilts of a team: where the plough has them, or null when they are not ploughing with one. */
  heroStand(): PloughStand | null {
    for (const T of this.teams.values()) if (T.hero && T.idleT === 0) return this.standOf(T, T.man);
    return null;
  }

  private standOf(T: PloughTeam, person: PersonId): PloughStand {
    const o = this.stand, goad = person === T.driver && person !== T.man;
    const rest = T.state === 'rest';
    const q = landSpot(T.land, T.s + (goad ? DRIVER : MAN), goad ? DRIVER_SIDE : rest ? -1.1 : 0, this.spot);
    o.x = q.x; o.z = q.z; o.yaw = q.yaw + (rest ? (goad ? Math.PI * 0.8 : -Math.PI * 0.6) : 0);
    o.role = goad ? 'goad' : 'plough';
    o.doing = rest ? 'rest' : T.v > 0.03 ? 'work' : 'stand';
    o.speed = T.v;
    return o;
  }

  // ---------------------------------------------------------------------------------------------
  // which strips have a team, and who goes with it
  // ---------------------------------------------------------------------------------------------

  /** Pairs of oxen a village can put to the plough. */
  private pairsOf(settlement: number): number {
    const day = Math.floor(this.z.now), hit = this.pairs.get(settlement);
    if (hit && hit.day === day) return hit.n;
    let n = 0;
    for (const hh of this.z.state.householdsIn(settlement)) n += Math.floor(hh.stores.ox ?? 0);
    const r = clamp(Math.floor(n / 2), 1, VILLAGE_TEAMS);
    this.pairs.set(settlement, { day, n: r });
    return r;
  }

  private centre(L: PloughLand): { x: number; z: number } { return { x: L.x + (L.dx * L.length) / 2, z: L.z + (L.dz * L.length) / 2 }; }

  look(): void {
    this.lookT = this.z.zoneT;
    this.lastNow = this.z.now;
    const z = this.z, now = z.now;
    const list = z.economy.ploughing?.() ?? [];
    const by = new Map<number, PloughDay[]>();
    for (const d of list) { const l = by.get(d.settlement); if (l) l.push(d); else by.set(d.settlement, [d]); }
    // each village's teams keep the strip they are on; a team that has done takes the next one waiting
    for (const [sid, days] of by) {
      let set = this.picked.get(sid);
      // (come upon in the middle of the day, they have been at it since morning; one that has done takes no strip that others have nearly finished)
      const late = set ? 0.6 : 0.96;
      if (!set) { set = new Set(); this.picked.set(sid, set); }
      for (const id of [...set]) if (!days.some((d) => d.strip === id)) set.delete(id);
      const room = this.pairsOf(sid) - set.size;
      if (room > 0) {
        const own = (d: PloughDay): number => ((z.state.households.get(d.holder)?.stores.ox ?? 0) >= 2 ? 0 : 1);
        const rest = days.filter((d) => !set!.has(d.strip) && spanProgress(d.spans, now) < late);
        rest.sort((a, b) => own(a) - own(b) || hash01(a.strip, 71) - hash01(b.strip, 71));
        for (const d of rest.slice(0, room)) set.add(d.strip);
      }
    }
    for (const sid of [...this.picked.keys()]) if (!by.has(sid)) this.picked.delete(sid);
    // teams for the picked strips near the focus
    for (const T of [...this.teams.values()]) {
      const c = this.centre(T.land), d = Math.hypot(c.x - z.focusX, c.z - z.focusZ);
      if (T.hero) { if (d > FAR) this.drop(T); continue; }
      const day = list.find((q) => q.strip === T.strip);
      if (day) T.day = day; else if (T.state !== 'done') this.finish(T);
      if (d > FAR || (T.state === 'done' && T.t > 4 && (d > 70 || (T.t > 900 && d > 30)))) this.drop(T);
    }
    for (const day of list) {
      if (this.teams.has(day.strip) || !this.picked.get(day.settlement)?.has(day.strip)) continue;
      const strip = z.world.strips[day.strip];
      if (!strip) continue;
      const L = ploughLand(strip), c = this.centre(L);
      if (Math.hypot(c.x - z.focusX, c.z - z.focusZ) > NEAR) continue;
      const T = new PloughTeam(L, day);
      const done = spanProgress(day.spans, now);
      T.s = done * L.way;
      this.teams.set(day.strip, T);
      if (done > 0.995) T.state = 'done';
      else {
        this.crew(T);
        // in the middle of the day's work: the beasts are in the yoke already
        if (this.inHours(T) !== 'off') { T.state = 'gather'; T.deep = 1; this.yoke(T, true); }
      }
      this.place(T, true);
    }
  }

  /** Somebody for the stilts and somebody for the goad: of the holder's own house if it has them to spare, else of the village. */
  private crew(T: PloughTeam): void {
    const day = T.day;
    if (!day) return;
    const z = this.z, st = z.state;
    // the middle of the working hours still to come: who would be at work in the fields then?
    const span = day.spans.find(([, b]) => b > z.now) ?? day.spans[day.spans.length - 1];
    const mid = (Math.max(span[0], Math.min(z.now, span[1])) + span[1]) / 2;
    const taken = (p: Person): boolean => this.byPerson.has(p.id);
    const fit = (p: Person | undefined, goad: boolean): p is Person => {
      if (!p || p.death || taken(p) || p.id === st.run.playerId || p.flags.captive || p.flags.camp || p.flags.outlaw || p.health.hp < 0.6 || p.settlement !== day.settlement) return false;
      const age = ageYears(p, z.now);
      return goad ? age >= 9 && age < 60 && (age < 16 || LAND.has(p.career)) : p.sex === 'm' && age >= 16 && age < 65 && LAND.has(p.career);
    };
    const free = (p: Person): boolean => {
      const o = z.sched.whereabouts(p, mid);
      return o.activity === 'work' || o.activity === 'home' || o.activity === 'play' || o.activity === 'idle';
    };
    const pick = (goad: boolean): PersonId => {
      const hh = st.households.get(day.holder);
      const own = (hh?.members ?? []).map((id) => st.persons.get(id)).filter((p): p is Person => fit(p, goad));
      // the boy of the house before a grown man for the goad
      own.sort((a, b) => (goad ? ageYears(a, z.now) - ageYears(b, z.now) : 0) || a.id - b.id);
      for (const p of own) if (free(p)) return p.id;
      const all = st.residentList(day.settlement).filter((p) => fit(p, goad));
      all.sort((a, b) => hash01(a.id, T.strip, 7) - hash01(b.id, T.strip, 7));
      for (const p of all.slice(0, 14)) if (free(p)) return p.id;
      return 0;
    };
    if (!T.man) { T.man = pick(false); if (T.man) this.byPerson.set(T.man, T); }
    if (!T.driver) { T.driver = pick(true); if (T.driver) this.byPerson.set(T.driver, T); }
    // they are told at once (and the ones already elsewhere in the fields come over)
    for (const id of [T.man, T.driver]) { const a = id ? z.agentOf(id) : null; if (a && a.control === 'ai') a.replanAt = 0; }
  }

  private free(id: PersonId): void {
    if (!id) return;
    this.byPerson.delete(id);
    const a = this.z.agentOf(id);
    if (a && a.control === 'ai') a.replanAt = 0;
  }

  /** The day's work is over (or the strip is done): the beasts are taken out of the yoke and led home, the plough stays by the hedge. */
  private finish(T: PloughTeam): void {
    if (T.state === 'done') return;
    this.loose(T);
    T.state = 'done'; T.t = 0; T.v = 0;
    this.free(T.man); this.free(T.driver);
    T.man = T.driver = 0;
  }

  private loose(T: PloughTeam): void {
    const z = this.z;
    // whoever of the two is by them takes them on the halter (they may have turned for home a step ago)
    const by = (id: PersonId): boolean => {
      const a = id && id !== z.state.run.playerId ? z.agentOf(id) : null;
      return !!a && !a.dead && Math.hypot(a.x - T.yx, a.z - T.yz) < 14;
    };
    const leader = [T.driver, T.man].find(by) ?? 0;
    T.oxen.forEach((o, i) => { if (!o.dead && o.yoke) z.fauna.unyoke(o, leader, i); });
    T.oxen = [];
  }

  private drop(T: PloughTeam): void {
    this.loose(T);
    if (T.hero) this.dismissDriver(T);
    this.free(T.man); this.free(T.driver);
    this.teams.delete(T.strip);
  }

  /** Time jumped, the world changed, or he went under the ground: everything is put out again where the hour has it. */
  clear(): void {
    for (const T of [...this.teams.values()]) {
      for (const o of T.oxen) if (!o.dead && o.yoke) { o.yoke = 0; o.dead = true; }
      T.oxen = [];
      this.drop(T);
    }
    this.picked.clear();
    this.lookT = -1e9;
  }

  // ---------------------------------------------------------------------------------------------
  // the step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const z = this.z;
    if (Math.abs(z.now - this.lastNow) > 0.03 && this.lastNow >= 0) this.clear();
    this.lastNow = z.now;
    this.heroTeam(dt);
    if (z.zoneT - this.lookT > 2) this.look();
    for (const T of this.teams.values()) {
      T.t += dt;
      if (T.hero) this.moveHero(T, dt); else this.move(T, dt);
      this.place(T, false);
      this.clods(T, dt);
    }
  }

  private inHours(T: PloughTeam): 'work' | 'rest' | 'off' {
    const now = this.z.now;
    let from = Infinity, until = -Infinity;
    for (const [a, b] of T.day!.spans) {
      if (now >= a && now < b) return 'work';
      if (Math.floor(a) === Math.floor(now)) { from = Math.min(from, a); until = Math.max(until, b); }
    }
    return now > from && now < until ? 'rest' : 'off';
  }

  private there(id: PersonId): boolean {
    const a = id ? this.z.agentOf(id) : null;
    return !!a && a.mode === Mode.Plough && a.hitched;
  }

  private set(T: PloughTeam, s: PloughTeam['state']): void { if (T.state !== s) { T.state = s; T.t = 0; } }

  private move(T: PloughTeam, dt: number): void {
    const z = this.z;
    if (T.state === 'done' || !T.day) { T.v = 0; T.deep = Math.max(0, T.deep - dt); return; }
    const L = T.land, h = this.inHours(T);
    const all = T.day.spans.reduce((n, [a, b]) => n + b - a, 0) * DAY_SECONDS;
    const goal = spanProgress(T.day.spans, z.now) * L.way, pace = L.way / Math.max(60, all);
    // the man of the house fetches his oxen on his way out
    if (T.state === 'gather' || T.state === 'night') {
      const a = T.man ? z.agentOf(T.man) : null;
      if (a && !a.hitched && a.mode === Mode.Plough && T.oxen.length === 0 && Math.floor(T.t) !== Math.floor(T.t - dt)) z.fauna.leadOut(T.man, T.day.holder, a.x, a.z, 2);
    }
    let want = 0;
    if (h === 'off') {
      if (T.state !== 'night') { this.loose(T); this.set(T, 'night'); }
    } else if (h === 'rest') {
      if (T.state !== 'rest') this.set(T, 'rest');
    } else {
      if (T.state === 'night') this.set(T, 'gather');
      const man = this.there(T.man), boy = this.there(T.driver);
      if (T.oxen.length === 0 && (man || !z.agentOf(T.man) || T.t > 8)) this.yoke(T);
      const ready = man && (boy || !T.driver || T.t > PATIENCE) && T.oxen.length > 0 && T.oxen.every((o) => o.yokeSet || o.dead);
      if (ready || (T.state === 'work' && man)) { if (T.state !== 'work') this.set(T, 'work'); want = clamp(pace + (goal - T.s) * 0.04, pace * 0.5, pace * 1.45); }
      else if (T.state === 'rest') this.set(T, 'gather');
      else if (T.state === 'gather' && T.t > LOST) {
        // somebody has not come: another is asked
        if (!man) { this.free(T.man); T.man = 0; }
        if (!boy) { this.free(T.driver); T.driver = 0; }
        this.crew(T); T.t = 0;
      }
      if (T.s >= L.way) { this.finish(T); return; }
      if (want > 0 && this.inTheWay(T)) { want = 0; this.call(T, 'Stand clear of the beasts!', 0.6); }
    }
    this.drive(T, want, dt);
  }

  /** The pace taken up and let go gently, the wheels turning, the share let in at the start of a furrow and lifted out at its end. */
  private drive(T: PloughTeam, want: number, dt: number): void {
    T.v += clamp(want - T.v, -1.2 * dt, 0.7 * dt);
    if (T.v < 0.01 && want === 0) T.v = 0;
    const go = Math.min(T.v * dt, Math.max(0, T.land.way - T.s));
    T.s += go;
    T.roll += go / 0.62;
    const k = T.at.pass, u = T.s - T.land.starts[k];
    const cutting = u < T.land.cut;
    T.deep = clamp(T.deep + (cutting && T.state !== 'done' ? 1.6 : -1.6) * dt * (T.v > 0.05 ? 1 : 0), 0, 1);
    T.callT -= dt;
    if (T.v > 0.2 && T.callT <= 0) this.call(T, T.at.turning ? TURN_CALLS[(T.strip + k) % TURN_CALLS.length] : CALLS[(T.strip + k * 3 + Math.floor(T.s / 20)) % CALLS.length], 0.5);
  }

  private yoke(T: PloughTeam, atOnce = false): void {
    const c = landSpot(T.land, T.s + OXEN, 0, this.spot);
    const holder = T.day?.holder ?? this.z.state.persons.get(T.man)?.household ?? 0;
    T.oxen = this.z.fauna.yokeUp(T.strip + 1, holder, T.land.settlement, 2, c.x, c.z);
    if (atOnce) for (const o of T.oxen) o.yokeSet = true;
  }

  /** The player (or a horse's length of them) before the beasts: the team stops. */
  private inTheWay(T: PloughTeam): boolean {
    const p = this.z.player;
    if (!p) return false;
    const q = landSpot(T.land, T.s + YOKE + 1.7, 0, this.spot);
    return Math.hypot(p.x - q.x, p.z - q.z) < 1.5;
  }

  /** What the driver calls to the beasts, now and then, when there is somebody near to hear it. */
  private call(T: PloughTeam, text: string, chance: number): void {
    if (T.callT > 0) return;
    T.callT = 9 + 14 * hash01(T.strip, Math.floor(T.s), 5);
    const who = this.z.agentOf(T.driver) ?? this.z.agentOf(T.man);
    if (!who || who.distFocus > 26 || who.speech !== null || hash01(T.strip, Math.floor(T.s * 3), 9) > chance) return;
    this.z.say(who.personId, text, 2.6);
  }

  private clods(T: PloughTeam, dt: number): void {
    if (T.deep < 0.5 || T.v < 0.15) return;
    T.fxT -= dt * this.z.clockSpeed;
    if (T.fxT > 0) return;
    T.fxT = 0.34;
    this.z.work.turned(T.px, T.py, T.pz, T.pyaw, Math.hypot(T.px - this.z.focusX, T.pz - this.z.focusZ), T.roll);
  }

  /** Puts the beasts, the yoke and the plough where the team is. */
  private place(T: PloughTeam, first: boolean): void {
    const z = this.z, L = T.land, q = this.spot;
    for (let i = 0; i < T.oxen.length; i++) {
      const o = T.oxen[i];
      landSpot(L, T.s + OXEN, i === 0 ? -ABREAST : ABREAST, q);
      o.yokeX = q.x; o.yokeZ = q.z; o.yokeYaw = q.yaw;
      if (first) o.yokeSet = true;
    }
    if (T.oxen.some((o) => o.dead)) { T.oxen = T.oxen.filter((o) => !o.dead); if (T.oxen.length < 2) { const left = T.oxen; for (const o of left) z.fauna.unyoke(o, 0, 0); T.oxen = []; if (T.state === 'work') this.set(T, 'gather'); } }
    // the yoke lies on their necks; with no beasts in it, it lies on the ground before the plough
    const harnessed = T.oxen.length > 0 && T.oxen.every((o) => o.yokeSet);
    landSpot(L, T.s, 0, T.at);
    const { x: px, z: pz, yaw: pyaw } = T.at, gp = z.nav.groundY(px, pz);
    const fx = Math.sin(pyaw), fz = Math.cos(pyaw);
    const front = z.nav.groundY(px + fx * 1.4, pz + fz * 1.4), back = z.nav.groundY(px - fx * 0.7, pz - fz * 0.7);
    landSpot(L, T.s + YOKE, 0, q);
    const gy = z.nav.groundY(q.x, q.z), yy = gy + (harnessed ? YOKE_Y : 0.12);
    const move = (d: number[], x: number, y: number, zz: number, yaw: number, ox: number, oy: number, oz: number, oyaw: number): void => {
      if (first) d.fill(0); else { d[0] = x - ox; d[1] = y - oy; d[2] = zz - oz; d[3] = angleDiff(oyaw, yaw); }
    };
    const py = back + (gp - back) * 0.5 + 0.08 - 0.05 * T.deep;
    move(T.dp, px, py, pz, pyaw, T.px, T.py, T.pz, T.pyaw);
    move(T.dy, q.x, yy, q.z, q.yaw, T.yx, T.yy, T.yz, T.yyaw);
    T.px = px; T.py = py; T.pz = pz; T.pyaw = pyaw; T.yx = q.x; T.yy = yy; T.yz = q.z; T.yyaw = q.yaw;
    const p = T.plough, y = T.yoke;
    p.pitch = -Math.atan2(front - back, 2.1) - 0.05 * (1 - T.deep);
    p.swing = T.deep > 0.5 && T.state !== 'night' && T.state !== 'done' ? 1 : 0;
    p.roll = T.roll;
    // out of work, or lifted round on the headland, it leans over on its mouldboard
    p.tilt = T.state === 'night' || T.state === 'done' ? -0.3 : -0.12 * (1 - T.deep);
    // the pole from the yoke back to the ring of the plough
    const rx = px + fx * RING_Z - q.x, rz = pz + fz * RING_Z - q.z, ry = py + RING_Y - RING_Z * Math.sin(p.pitch ?? 0) - yy + 0.06;
    const flat = Math.hypot(rx, rz), a = Math.atan2(-rx, -rz);
    y.turn = angleDiff(q.yaw, a); y.dip = Math.atan2(-ry, flat); y.reach = Math.hypot(flat, ry);
  }

  // ---------------------------------------------------------------------------------------------
  // the player's team
  // ---------------------------------------------------------------------------------------------

  /** Begins, keeps and ends the team that goes with the player while they plough with one. */
  private heroTeam(dt: number): void {
    const z = this.z, p = z.player;
    const act = p ? z.sim.actions.active(p.person) : null;
    const d = act?.option.data as { strip?: number; method?: string; task?: string } | undefined;
    // ('Plough', and 'Keep working the strip' while ploughing is what it needs)
    const strip = act && d?.task === 'plough' && (d?.method === 'team' || d?.method === 'hire') && typeof d.strip === 'number' ? d.strip : -1;
    let T: PloughTeam | null = null;
    for (const q of this.teams.values()) if (q.hero) T = q;
    if (strip < 0) {
      if (T) { T.idleT += dt; if (T.idleT > HERO_WAIT && T.state !== 'done') this.partHero(T); if (T.state === 'done' && T.idleT > HERO_WAIT + 30 && this.farFrom(T, 60)) this.drop(T); }
      return;
    }
    if (T && (T.strip !== strip || T.state === 'done')) { this.drop(T); T = null; }
    if (!T) {
      const other = this.teams.get(strip);
      if (other) this.drop(other);
      const s = z.world.strips[strip];
      if (!s || !p) return;
      const L = ploughLand(s);
      T = new PloughTeam(L, null);
      T.hero = true; T.man = p.person; T.state = 'work'; T.deep = 1;
      T.s = nearestWay(L, p.x, p.z, this.doneOf(strip) * L.passes);
      this.teams.set(strip, T);
      this.byPerson.set(p.person, T);
      const holder = z.state.persons.get(p.person)?.household ?? 0;
      const c = landSpot(L, T.s + OXEN, 0, this.spot);
      T.oxen = z.fauna.yokeUp(strip + 1, d!.method === 'team' ? holder : 0, L.settlement, 2, c.x, c.z);
      for (const o of T.oxen) o.yokeSet = true;
      this.callDriver(T);
      this.place(T, true);
    }
    T.idleT = 0;
  }

  private farFrom(T: PloughTeam, m: number): boolean { return Math.hypot(T.px - this.z.focusX, T.pz - this.z.focusZ) > m; }

  /** How much of the strip is done (0..1). */
  private doneOf(strip: number): number {
    const v = this.z.sim.view.strips().find((s) => s.id === strip);
    return v && v.task === 'plough' ? clamp(v.work ?? 0, 0, 0.98) : 0;
  }

  /** The village sends somebody to walk with the goad. */
  private callDriver(T: PloughTeam): void {
    const z = this.z, st = z.state, me = st.persons.get(T.man);
    const good = st.residentList(T.land.settlement).filter((q) => {
      const age = ageYears(q, z.now);
      return !q.death && q.id !== T.man && !this.byPerson.has(q.id) && age >= 9 && age < 55 && (age < 16 || LAND.has(q.career)) && !q.flags.captive && !q.flags.camp && q.health.hp > 0.6;
    });
    // a boy of the house first, then whoever is out of sight or close by
    const rank = (q: Person): number => {
      const a = z.agentOf(q.id);
      return (me && q.household === me.household ? 0 : 1) + (ageYears(q, z.now) < 16 ? 0 : 0.5) + (a && a.distFocus > 12 && a.distFocus < 55 ? 5 : 0) + (a && a.control !== 'ai' ? 9 : 0) + hash01(q.id, 13) * 0.3;
    };
    good.sort((a, b) => rank(a) - rank(b));
    const who = good[0];
    if (!who || rank(who) > 4) return;
    const q = landSpot(T.land, T.s + DRIVER, DRIVER_SIDE, this.spot);
    z.summon(who.id, q.x, q.z, q.yaw, { main: 'goad' });
    const a = z.agentOf(who.id);
    if (!a) return;
    a.mode = Mode.Plough; a.hitched = true;
    T.driver = who.id;
    this.byPerson.set(who.id, T);
  }

  /** The one with the goad goes back to his own day (leading the beasts home, if they are on his halter). */
  private dismissDriver(T: PloughTeam): void {
    const a = T.driver ? this.z.agentOf(T.driver) : null;
    if (a && a.summoned) { a.summoned = false; a.control = 'ai'; a.replanAt = 0; a.sig = 0; a.hitched = false; }
  }

  private partHero(T: PloughTeam): void {
    this.loose(T);
    this.dismissDriver(T);
    this.free(T.driver); this.byPerson.delete(T.man);
    T.driver = T.man = 0; T.state = 'done'; T.t = 0; T.v = 0;
  }

  private moveHero(T: PloughTeam, dt: number): void {
    if (T.state === 'done') { T.v = 0; return; }
    const working = T.idleT === 0;
    // his hours at the plough are told in a minute or two, so more of the strip is done than he has walked: as he comes to the end of a furrow, those
    // done meanwhile are left out and he turns into the first one that is not
    const L = T.land, i = T.at.pass, left = L.cut - (T.s - L.starts[i]);
    if (working && !T.at.turning && left < YOKE + 1.2 && left > YOKE + 0.4) {
      let to = Math.min(L.passes - 1, Math.floor(this.doneOf(T.strip) * L.passes + 0.01));
      if ((to - L.order[i]) % 2 === 0) to--;
      leaveOut(L, i, to);
    }
    this.drive(T, working && !this.inTheWay(T) ? HERO_PACE : 0, dt);
  }

  // ---------------------------------------------------------------------------------------------
  // drawn
  // ---------------------------------------------------------------------------------------------

  /** The ploughs and yokes, where they are at this moment between two steps. */
  drawGear(alpha: number): readonly SiegeWorkDrawItem[] {
    const out = this.gear;
    out.length = 0;
    for (const T of this.teams.values()) {
      const p = T.plough, y = T.yoke;
      p.x = T.px + T.dp[0] * alpha; p.y = T.py + T.dp[1] * alpha; p.z = T.pz + T.dp[2] * alpha; p.yaw = T.pyaw + T.dp[3] * alpha;
      y.x = T.yx + T.dy[0] * alpha; y.y = T.yy + T.dy[1] * alpha; y.z = T.yz + T.dy[2] * alpha; y.yaw = T.yyaw + T.dy[3] * alpha;
      out.push(p, y);
    }
    return out;
  }

  fronts(): readonly PloughFront[] {
    const out = this.frontList;
    out.length = 0;
    for (const T of this.teams.values()) {
      if (T.state === 'done') continue;
      let cut = furrowsCut(T.land, T.s);
      // (the player's strip never shows less than it has shown, nor, once they let go, less than they have done)
      if (T.hero) cut = T.shown = Math.max(T.shown, cut, T.idleT > 0.5 ? this.doneOf(T.strip) * T.land.passes : 0);
      out.push({ strip: T.strip, cut });
    }
    return out;
  }
}

/** Callings that work the land. */
export const LAND: ReadonlySet<string> = new Set(['farmer', 'cottar', 'labourer', 'yeoman']);
