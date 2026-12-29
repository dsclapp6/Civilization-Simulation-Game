// The birds (docs/HERO.md §Letters). Every place keeps a few pigeons in a dovecote, or under the tavern's eaves where it has none; from
// there a man can send word: to his own men, to his lord, to the reeve of a place with a price on his head. Two or three he may carry with
// him in a cage and let go from wherever he is. And they come to him: an enemy gathering against his town, a price on his head after a
// brawl that somebody got away from, how it went while he was not there. What the letters tell of is kept here as well.
import { clamp, hash01 } from '../../core/math';
import type { FlyerView } from '../../core/view';
import { BIRD_HOUSES } from '../../content/birds';
import { formatMoney } from '../money';
import * as DG from './digest';
import { type BuildingState, type PersonId } from '../state';
import type { Settlement } from '../../world/types';
import { soldiersAt, type HeroCore } from './campaign';

export interface Letter { id: number; day: number; from: string; /** (Blank lines part it into paragraphs.) */ text: string; kind: 'news' | 'danger' | 'price' | 'thanks'; sid?: number; read?: boolean }
export interface Price { sid: number; house: number; pence: number; since: number; until: number; next: number }
/** A blow at his own town: who, and from which day. `ready`: they had his word to stand to. */
export interface TownRaid { foe: number; day: number; told?: boolean; horn?: number; ready?: boolean; on?: boolean }
export interface PostSave {
  letters: Letter[]; next: number;
  /** Birds in his cage. */
  cage: number;
  prices: Price[];
  /** On the wing to him, and when they are here. */
  wing: Array<{ at: number; from: string; text: string; kind: Letter['kind']; sid?: number }>;
  /** What the Houses have done since the last morning letter, and the day of that one (digest.ts). */
  tidings?: DG.Tiding[]; told?: number;
  raid?: TownRaid; raidNext?: number; raids: number;
}

export interface PostPorts {
  at(): { x: number; y: number; z: number; yaw: number } | null;
  /** Under a roof, under the ground, asleep or in a fight: no bird finds him there. */
  shut(): boolean;
  fighting(): boolean;
  /** Is he past his first work here (the first act of the tale), so that the world may come to him? */
  begun(): boolean;
  people(): Iterable<{ personId: PersonId; x: number; z: number }>;
  standing(sid: number, by: number, why: string): void;
  hunt(sid: number, label: string): boolean;
  /** The two sides meet before the gate; `done` when it is over. */
  assault(home: Settlement, foe: Settlement, gate: { x: number; z: number; yaw: number }, done: (held: boolean, there: boolean) => void): boolean;
  lord(): string;
  /** His shoulder, where a bird comes down. */
  shoulder?(): { x: number; y: number; z: number; yaw: number } | null;
  /** The tale is teaching him the birds: what his lord writes back this once. */
  lesson?(): string | null;
}

type Note = HeroCore;
export const CAGE = 3, BIRD_PRICE = 1;
/** Days a price stays on a head; the least and most between one lot of hunters and the next. */
const PRICE_DAYS = 24, HUNTERS = [0.7, 1.9] as const;
/** Days after his first work before the town is gone for, and between one time and the next. */
const FIRST = [0.8, 3.2] as const, AGAIN = [13, 26] as const;
/** From here he is at home for it (m past the edge), and how long they wait before the gate for whoever comes out (days). */
const HOME = 260, WAIT = 0.09;
/** A bird is this long about its visit (s): down to him, on his shoulder, and off. */
const DOWN = 4.2, SIT = 5, OFF = 4;
/** Blows that are a man's own doing, and are told of. */
const DEEDS: ReadonlySet<string> = new Set(['assault', 'patrol', 'rob', 'robbery']);

export function postOf(H: HeroCore): PostSave | null {
  const d = H.data();
  return d ? (d.post ??= { letters: [], next: 1, cage: 2, prices: [], wing: [], raids: 0 }) : null;
}

/** The place's birds: its dovecote, or where it has none its tavern, else its keep. */
export function birdHouse(H: HeroCore, sid: number): BuildingState | undefined {
  const all = (H.sim.state.buildingsAt.get(sid) ?? []).filter((b) => b.construction >= 1);
  for (const k of BIRD_HOUSES) { const b = all.find((q) => q.kind === k); if (b) return b; }
  return undefined;
}

export class Post {
  private deed: { id: number; sid: number; people: Set<PersonId>; x: number; z: number; robbed?: boolean } | null = null;
  private flights: Array<{ id: number; t: number; out: boolean; x: number; y: number; z: number; a: number; letter?: PostSave['wing'][number] }> = [];
  private n = 1;
  private clock = 0;
  private slow = 0;
  private lofts: BuildingState[] = [];
  constructor(private readonly H: Note, private readonly P: PostPorts) {}

  // ---- letters ----

  /** Word for him: a bird is let go with it, and is here in so many days. */
  send(from: string, text: string, kind: Letter['kind'], inDays = 0.02, sid?: number): void {
    const s = postOf(this.H);
    if (!s) return;
    s.wing.push({ at: this.H.day + inDays, from, text, kind, ...(sid !== undefined ? { sid } : {}) });
    this.H.touch();
  }
  private put(l: PostSave['wing'][number]): void {
    const s = postOf(this.H)!;
    s.wing = s.wing.filter((q) => q !== l);
    s.letters.unshift({ id: s.next++, day: this.H.day, from: l.from, text: l.text, kind: l.kind, ...(l.sid !== undefined ? { sid: l.sid } : {}) });
    s.letters.length = Math.min(s.letters.length, 14);
    // (nothing is read out to him: the HUD shows "+ letter" by the U key, and the letter is there)
    this.H.touch();
  }
  read(): void { const s = postOf(this.H); if (s?.letters.some((l) => !l.read)) { for (const l of s.letters) l.read = true; this.H.touch(); } }

  /** The bird house he stands at, if any. */
  house(): BuildingState | null {
    const at = this.P.at(), p = at ? this.H.sim.world.nearestSettlement(at.x, at.z) : null;
    const b = p ? birdHouse(this.H, p.id) : undefined;
    return at && b && Math.hypot(b.x - at.x, b.z - at.z) < 16 ? b : null;
  }
  /** Can he send a bird from where he stands, and if not, why not? */
  why(): string | null {
    const s = postOf(this.H);
    return !s ? 'No hero' : this.P.fighting() ? 'Not with a blade at your throat.' : this.house() || s.cage > 0 ? null : 'You have no bird with you. Send one from a dovecote or a tavern, and take a few along.';
  }
  /** A bird goes up from him: out of his cage, unless he stands at a bird house. */
  release(): void {
    const s = postOf(this.H), at = this.P.at();
    if (!s) return;
    if (!this.house()) s.cage = Math.max(0, s.cage - 1);
    if (at) this.flights.push({ id: this.n++, t: 0, out: true, x: at.x, y: at.y, z: at.z, a: at.yaw });
    this.H.touch();
  }
  buy(): { ok: boolean; reason?: string; message?: string } {
    const s = postOf(this.H), me = this.H.me();
    if (!s || !me) return { ok: false, reason: 'No hero' };
    if (!this.house()) return { ok: false, reason: 'Birds are kept at a dovecote or a tavern.' };
    if (s.cage >= CAGE) return { ok: false, reason: 'The cage is full.' };
    if (me.money < BIRD_PRICE) return { ok: false, reason: `A bird is ${formatMoney(BIRD_PRICE)}.` };
    me.money -= BIRD_PRICE; s.cage++;
    this.H.sim.state.touch(me); this.H.touch();
    return { ok: true, message: `A bird goes into your cage (${s.cage} of ${CAGE}).` };
  }

  /** A letter of his own: for news to his lord, to his town to stand to its walls, or the price on his head paid to those who set it. */
  write(what: 'news' | 'ready' | 'pay', sid = -1): { ok: boolean; reason?: string; message?: string } {
    const s = postOf(this.H), me = this.H.me(), why = this.why();
    if (!s || !me || why) return { ok: false, reason: why ?? 'No hero' };
    if (what === 'ready') {
      if (!s.raid || s.raid.ready || s.raid.on) return { ok: false, reason: 'There is nothing to warn them of.' };
      s.raid.ready = true;
      this.release();
      return { ok: true, message: 'The bird is up. They will bar the gate and stand to the wall, whether you are there or not.' };
    }
    if (what === 'pay') {
      const p = s.prices.find((q) => q.sid === sid), name = this.name(sid);
      if (!p) return { ok: false, reason: 'They want nothing of you.' };
      if (me.money < p.pence) return { ok: false, reason: `They want ${formatMoney(p.pence)}; you have ${formatMoney(me.money)}.` };
      me.money -= p.pence; this.H.sim.state.touch(me);
      s.prices = s.prices.filter((q) => q !== p);
      this.release();
      this.P.standing(sid, 14, 'you paid the blood price');
      this.send(`the reeve of ${name}`, 'The money is counted and the thing is closed. Do not make us open it again.', 'thanks', 0.05, sid);
      return { ok: true, message: `${formatMoney(p.pence)} goes to ${name}, with your name to it.` };
    }
    this.release();
    const lesson = this.P.lesson?.();
    this.send(this.P.lord(), lesson ?? this.news(), 'news', lesson ? 0.008 : 0.04 + 0.03 * hash01(Math.floor(this.H.day * 24), 5));
    return { ok: true, message: 'The bird is up. It will be back with an answer before long.' };
  }
  private name(sid: number): string { return this.H.sim.world.settlements[sid]?.name ?? 'the place'; }

  /** What there is to tell, the nearest danger first. */
  private news(): string {
    const s = postOf(this.H)!, d = this.H.data()!, W = this.H.sim.services;
    if (s.raid) return `${this.name(s.raid.foe)} means to come against ${this.name(d.home)}. We would rather have you here.`;
    if (d.tide?.plan) return `A host is being gathered, and it is ${this.name(d.tide.plan.sids[0])} they want. Keep out of its way, or be there first.`;
    const war = W.wilds?.wars?.()[0];
    if (war) return `${this.name(war.a)} and ${this.name(war.b)} are at war. Both of them ask at the gate who you are, and neither likes the answer.`;
    const n = soldiersAt(this.H.sim, d.home).length;
    return `All quiet at ${this.name(d.home)}. ${n} men under arms, and the ale holds out. Come home when you can.`;
  }

  // ---- a price on his head ----

  /** Whom he is fighting, while he is at it: there is nobody to ask afterwards. */
  private watch(): void {
    const C = this.H.sim.services.combat, me = this.H.me(), at = this.P.at();
    if (!C || !me || !at) return;
    const a = C.against?.(me.id), id = C.fightOf?.(me.id) ?? 0;
    if (!a || !id || !DEEDS.has(C.reasonOf?.(me.id) ?? '')) return;
    if (this.deed?.id !== id) {
      const from = a.people.map((q) => this.H.sim.state.persons.get(q)?.settlement ?? -1).find((q) => q >= 0) ?? -1;
      const s = from >= 0 ? from : this.H.sim.world.nearestSettlement(at.x, at.z).id;
      this.deed = { id, sid: s, people: new Set(), x: at.x, z: at.z };
    }
    for (const q of a.people) this.deed.people.add(q);
    this.deed.x = at.x; this.deed.z = at.z;
  }

  /** The fight is over. Whoever got away from it, and whoever stood by and saw, has a tongue in his head. */
  ended(id: number, winner: string | null, dead: readonly PersonId[]): void {
    const w = this.deed, s = postOf(this.H), d = this.H.data();
    if (!w || w.id !== id || !s || !d) return;
    this.deed = null;
    const all = [...w.people], st = this.H.sim.state.persons;
    const down = all.filter((q) => dead.includes(q) || !st.get(q) || !!st.get(q)!.death).length;
    const hurt = all.filter((q) => { const p = st.get(q); return !!p && !p.death && p.health.hp < 0.5; }).length;
    if (w.sid === d.home || (!down && !hurt)) return;
    const away = all.filter((q) => { const p = st.get(q); return !!p && !p.death && !p.flags.captive; }).length;
    let saw = 0;
    for (const a of this.P.people()) if (!w.people.has(a.personId) && a.personId !== d.person && !(d.retinue ?? []).includes(a.personId) && Math.hypot(a.x - w.x, a.z - w.z) < 38 && st.get(a.personId)?.settlement === w.sid) saw++;
    if (away + saw === 0) { if (winner === 'player') this.H.notify('info', 'Nobody got away to tell of it.'); return; }
    this.price(w.sid, down, hurt, away + saw);
  }
  price(sid: number, dead: number, hurt: number, told: number): void {
    const s = postOf(this.H)!, d = this.H.data()!, rng = this.H.sim.rng('hero.post');
    const more = Math.round((12 + 14 * dead + 5 * hurt) * (1 + d.level * 0.06));
    let p = s.prices.find((q) => q.sid === sid);
    if (p) { p.pence += more; p.until = this.H.day + PRICE_DAYS; }
    else s.prices.push(p = { sid, house: this.H.sim.services.territory?.ownerOf?.(sid)?.house ?? 0, pence: more, since: this.H.day, until: this.H.day + PRICE_DAYS, next: this.H.day + rng.range(HUNTERS[0], HUNTERS[1]) });
    this.P.standing(sid, -10 - 3 * Math.min(4, dead), 'they swore to your face');
    const who = told === 1 ? 'One' : told < 5 ? ['', '', 'Two', 'Three', 'Four'][told] : 'A good many';
    this.send(`a friend at ${this.name(sid)}`, `${who} got away and swore to your face. There are ${formatMoney(p.pence)} on your head here. Pay it, or keep off the roads.`, 'price', rng.range(0.03, 0.08), sid);
  }
  /** Is there a price on his head in this place? */
  wanted(sid: number): Price | undefined { return postOf(this.H)?.prices.find((p) => p.sid === sid); }

  private hunters(s: PostSave): void {
    const left = s.prices.filter((p) => p.until > this.H.day);
    if (left.length !== s.prices.length) { s.prices = left; this.H.touch(); }
    if (this.P.shut()) return;
    const rng = this.H.sim.rng('hero.post');
    for (const p of s.prices) if (this.H.day >= p.next && this.P.hunt(p.sid, `men from ${this.name(p.sid)}, for the price on your head`)) { p.next = this.H.day + rng.range(HUNTERS[0], HUNTERS[1]) * 1.6; this.H.touch(); return; }
  }

  // ---- his town is gone for ----

  /** The nearest place of another crown or House from which men could come. */
  private enemy(home: Settlement): Settlement | null {
    const price = (q: Settlement): number => Math.hypot(q.x - home.x, q.z - home.z) - (q.kind === 'castle' || q.kind === 'city' || q.kind === 'town' ? 1500 : 0);
    return this.H.sim.world.settlements.filter((q) => q.id !== home.id && !/abbey|priory|nunnery/.test(q.kind) && this.H.foreignHouseOf(q.id) !== 0 && Math.hypot(q.x - home.x, q.z - home.z) < 11000).sort((a, b) => price(a) - price(b))[0] ?? null;
  }
  gate(home: Settlement, foe: Settlement): { x: number; z: number; yaw: number } {
    const at = this.P.at(), ref = at && Math.hypot(at.x - home.x, at.z - home.z) < home.radius + HOME ? at : foe;
    const g = [...(home.gates ?? [])].sort((a, b) => Math.hypot(a.x - ref.x, a.z - ref.z) - Math.hypot(b.x - ref.x, b.z - ref.z))[0];
    if (g) return { x: g.x, z: g.z, yaw: Math.atan2(g.x - home.x, g.z - home.z) };
    const a = Math.atan2(foe.x - home.x, foe.z - home.z), r = home.radius * 0.72;
    return { x: home.x + Math.sin(a) * r, z: home.z + Math.cos(a) * r, yaw: a };
  }
  /** Men come against his town, some hours from now. */
  threaten(inDays: number): boolean {
    const s = postOf(this.H), d = this.H.data(), home = this.H.sim.world.settlements[d?.home ?? -1], foe = home ? this.enemy(home) : null;
    if (!s || !home || !foe || s.raid) return false;
    s.raid = { foe: foe.id, day: this.H.day + inDays };
    this.send(this.P.lord(), `Men of ${foe.name} are gathering, and it is ${home.name} they want. They can be here in ${hoursOf(inDays)}. Come home.`, 'danger', 0.01, home.id);
    this.H.touch();
    return true;
  }
  private raid(s: PostSave): void {
    const d = this.H.data()!, home = this.H.sim.world.settlements[d.home], rng = this.H.sim.rng('hero.post');
    if (!home) return;
    if (!s.raid) {
      if (!this.P.begun()) return;
      if (s.raidNext === undefined) { s.raidNext = this.H.day + rng.range(FIRST[0], FIRST[1]); this.H.touch(); return; }
      if (this.H.day < s.raidNext || this.P.shut() || this.P.fighting()) return;
      s.raidNext = this.H.day + rng.range(AGAIN[0], AGAIN[1]);
      this.threaten(rng.range(0.25, 0.6));
      return;
    }
    const r = s.raid, foe = this.H.sim.world.settlements[r.foe];
    if (this.H.day < r.day || r.on || !foe) return;
    const at = this.P.at(), near = !!at && Math.hypot(at.x - home.x, at.z - home.z) < home.radius + HOME;
    if (near && !this.P.fighting()) {
      const g = this.gate(home, foe), m = Math.hypot(g.x - at!.x, g.z - at!.z);
      if (r.horn === undefined) {
        r.horn = this.H.day; this.H.touch();
        this.H.notify('danger', `The horn! Men of ${foe.name} are before ${home.gates?.length ? 'the gate' : 'the houses'} to the ${compass(g.x - at!.x, g.z - at!.z)}, ${Math.round(m / 10) * 10} metres off. To arms!`);
      }
      if (m < 150 && this.P.assault(home, foe, g, (held, there) => this.over(held, there))) { r.on = true; this.H.touch(); return; }
      if (this.H.day < r.horn + WAIT) return;
    } else if (this.H.day < r.day + WAIT) return;
    // it was fought without him
    this.over(hash01(Math.floor(r.day * 24), home.id, 9) < (r.ready ? 0.85 : 0.5), false);
  }
  private over(held: boolean, there: boolean): void {
    const s = postOf(this.H), d = this.H.data();
    if (!s?.raid || !d) return;
    const home = this.H.sim.world.settlements[d.home], foe = this.name(s.raid.foe), hap = this.H.sim.services.happenings, rng = this.H.sim.rng('hero.post');
    delete s.raid;
    s.raids++;
    if (!held) {
      const homes = (this.H.sim.state.buildingsAt.get(d.home) ?? []).filter((b) => b.construction >= 1 && b.damage < 0.4 && !b.onFire && !hap?.wouldBurn?.(b.id));
      for (let i = 0; i < 3 && homes.length; i++) hap?.setFire?.(homes.splice(rng.int(0, homes.length - 1), 1)[0].id, { burnt: i > 0 });
      if (!there) this.P.standing(d.home, -7, 'you were not there when they came');
    } else if (there) { d.renown += 6; this.H.gainXp(60 + 25 * d.level, `${home.name} held`); }
    if (!there) this.send(this.P.lord(), held ? `${foe} came, and we held them at the gate without you. There is a place at the table with your name on it, and it is empty.` : `${foe} came. Three roofs are down, and people ask where you were.`, held ? 'news' : 'danger', 0.02, d.home);
    this.H.touch();
  }

  // ---- the hour, the moment, and what is seen ----

  hourly(): void { const s = postOf(this.H); if (s) { this.hunters(s); this.morning(s); } }

  /** A House has done something (the realm's news): it goes into the next morning's letter. */
  heard(n: { house: number; text: string; threat: number; settlement: number }): void {
    const s = postOf(this.H);
    if (!s) return;
    DG.gather((s.tidings ??= []), n);
    this.H.touch();
  }
  /** Once a day, in the morning, one bird with all of it; on a day with nothing to tell none comes. */
  private morning(s: PostSave): void {
    const day = Math.floor(this.H.day), me = this.H.me(), d = this.H.data(), R = this.H.sim.services.realm;
    if (!me || !d || !R || !s.tidings?.length || s.told === day || (this.H.day - day) * 24 < DG.DAWN_POST || !this.P.begun()) return;
    const W = this.H.sim.world, home = W.settlements[d.home], rows = new Map(R.rivals(me.id).map((r) => [r.house as number, r]));
    const ours = this.H.sim.services.politics?.strength(this.H.houseOfPerson(d.liege) || me.house) ?? 0;
    const c = DG.compose(s.tidings, (house) => {
      const r = rows.get(house), at = r ? W.settlements[r.seat ?? -1] : undefined;
      return r ? DG.neighbourOf(r, at?.name ?? '', at && home ? Math.hypot(at.x - home.x, at.z - home.z) : r.distance, at && home ? compass(at.x - home.x, at.z - home.z) : '', ours) : null;
    });
    s.told = day; s.tidings = [];
    this.H.touch();
    if (c) this.send(this.P.lord(), c, 'news', 0.005);
  }

  step(dt: number): void {
    this.clock += dt;
    for (const f of this.flights) {
      const was = f.t;
      f.t += dt;
      if (f.letter && was < DOWN && f.t >= DOWN) { this.put(f.letter); f.letter = undefined; }
    }
    this.flights = this.flights.filter((f) => f.t < (f.out ? OFF + 1 : DOWN + SIT + OFF));
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.5;
    const s = postOf(this.H), at = this.P.at();
    if (!s) return;
    this.watch();
    this.raid(s);
    const i = s.wing.findIndex((l) => l.at <= this.H.day);
    if (i >= 0 && at && !this.P.shut() && !this.P.fighting() && !this.flights.some((f) => f.letter)) {
      const l = s.wing[i]; // (it stays on the wing until it is in his hand: a game put away meanwhile loses nothing)
      this.flights.push({ id: this.n++, t: 0, out: false, x: at.x, y: at.y, z: at.z, a: at.yaw + (hash01(this.n, 3) - 0.5) * 0.8, letter: l });
      this.H.touch();
    }
    this.lofts = at ? this.H.sim.world.settlements.filter((q) => Math.hypot(q.x - at.x, q.z - at.z) < q.radius + 120).map((q) => birdHouse(this.H, q.id)).filter((b): b is BuildingState => !!b && Math.hypot(b.x - at.x, b.z - at.z) < 110) : [];
  }
  /** The birds in the air: those with letters, and the ones that circle over the lofts. */
  flyers(): readonly FlyerView[] {
    const at = this.P.at(), out: FlyerView[] = [];
    if (!at) return out;
    for (const f of this.flights) {
      if (f.out) {
        const k = clamp(f.t / OFF, 0, 1.3), r = 1 + 60 * k * k;
        out.push({ id: f.id, x: f.x + Math.sin(f.a + k * 0.9) * r, y: f.y + 1.5 + 26 * k, z: f.z + Math.cos(f.a + k * 0.9) * r, yaw: f.a + k * 1.5, bank: 0.2, beat: 1, letter: true });
        continue;
      }
      // down out of the sky on a curve to his shoulder, a while there (it goes where he goes), and off again
      const sh = this.P.shoulder?.() ?? { x: at.x, y: at.y + 1.5, z: at.z, yaw: at.yaw }, hx = sh.x, hz = sh.z, hy = sh.y;
      const inn = f.t < DOWN, k = inn ? 1 - f.t / DOWN : clamp((f.t - DOWN - SIT) / OFF, 0, 1), e = k * k * (inn ? 1 : 1.2), a = inn ? f.a + k * 1.1 : f.a + Math.PI * 0.7 + k * 0.6, r = 55 * e;
      const still = k === 0, yaw = still ? sh.yaw : inn ? a + Math.PI + 0.5 : a + 0.3;
      out.push({ id: f.id, x: hx + Math.sin(a) * r, y: hy + 24 * e, z: hz + Math.cos(a) * r, yaw, bank: still ? 0 : 0.25, beat: inn && k > 0.45 ? 0.35 : 1, letter: inn || (still && f.t < DOWN + 1.2), ...(still ? { sit: true } : {}) });
    }
    this.lofts.forEach((b, j) => {
      for (let i = 0; i < 5; i++) {
        const w = 0.42 + 0.1 * hash01(b.id, i), ph = this.clock * w + i * 1.27, r = 7 + 7 * hash01(b.id, i, 2), x = b.x + Math.sin(ph) * r, z = b.z + Math.cos(ph) * r * 0.8;
        out.push({ id: 1000 + j * 10 + i, x, y: this.H.sim.world.heightAt(b.x, b.z) + 9 + 3 * hash01(b.id, i, 4) + Math.sin(ph * 2.3) * 1.2, z, yaw: ph + Math.PI / 2, bank: -0.3, beat: Math.sin(ph * 3) > -0.2 ? 1 : 0.1 });
      }
    });
    return out;
  }

  view(): PostView {
    const s = postOf(this.H), d = this.H.data(), h = this.house();
    return {
      letters: s?.letters ?? [], unread: s?.letters.filter((l) => !l.read).length ?? 0, cage: s?.cage ?? 0, house: h ? this.name(h.settlement) : null, why: this.why(),
      raid: s?.raid ? { foe: this.name(s.raid.foe), home: this.name(d?.home ?? -1), in: Math.max(0, s.raid.day - this.H.day), ready: !!s.raid.ready } : null,
      prices: (s?.prices ?? []).map((p) => ({ sid: p.sid, name: this.name(p.sid), pence: p.pence, days: Math.max(1, Math.ceil(p.until - this.H.day)) })),
    };
  }
}

export interface PostView {
  letters: readonly Letter[]; unread: number; cage: number; house: string | null; why: string | null;
  raid: { foe: string; home: string; in: number; ready: boolean } | null;
  prices: Array<{ sid: number; name: string; pence: number; days: number }>;
}

const hoursOf = (days: number): string => { const h = Math.max(1, Math.round(days * 24)); return h === 1 ? 'an hour' : `${h} hours`; };
export const compass = (dx: number, dz: number): string => ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'][Math.round(((Math.atan2(dx, dz) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
