// Raids (overhaul): people carried off and the ways to get them back (see ./types.ts for the contract).
//
//   carried off  the bandits' raid (happenings) takes a few folk of the place (none on the gentlest difficulty, up to three on the
//                hardest) and sells them to the gaoler of a place nearby that is not the player's: the gaol, the keep, a tower cell,
//                else a barn. They are held for ransom until a set day (five to fourteen days by difficulty), then sold on to
//                slavers and lost.
//   ransom       paid from the payer's own purse and their household's: they walk home.
//   smugglers    hired for about a third of the ransom; they try two days later. Caught, the gaol is warier and the ransom rises.
//   bribe        in person at the place, any hour: Charisma and Persuasion against the gaoler; the silver is gone either way.
//   smuggle      in person at the place, after dark: Stealth and Agility against the watch, and the steady hand of the mini-game.
//                Caught, you are taken prisoner by the lord's law there, and the gaol doubles its watch.
// Prisoners of war the military module keeps for the player's House are listed too and may be smuggled out, bribed out or
// ransomed (through the military module).
import { isNight } from '../../core/time';
import { BUILDINGS } from '../../content/types';
import type { ActionOption, ActionProvider, TargetRef } from '../actions';
import { formatMoney } from '../money';
import type { Simulation } from '../sim';
import { skillOf } from '../skills';
import { ageYears, fullName, type BuildingState, type HouseId, type Person, type PersonId } from '../state';
import { killPerson } from '../succession';
import type { Wave3Deps } from '../wave3deps';
import type { FreeOffer, RaidsData, RaidsRuntime, Result, TakenRec, TakenView } from './types';

export * from './types';

export const RAIDS_KEY = 'raids';
const VERSION = 1;

/** Days a gaoler holds the carried-off before selling them on, by difficulty. */
export const SELL_DAYS = { squire: 14, knight: 9, lord: 7, king: 5 } as const;
/** How many folk a bandits' raid carries off (lowest, highest), by difficulty. */
export const TAKE_COUNT = { squire: [0, 0], knight: [0, 1], lord: [1, 2], king: [1, 3] } as const;
const RANSOM_MUL = { squire: 0.6, knight: 1, lord: 1.3, king: 1.7 } as const;
/** Smugglers try this many days after they are hired. */
export const HIRE_DAYS = 2;
/** How close (m) to the gaol one must be to bribe or smuggle. */
const NEAR = 45;

const LOCKUPS: ReadonlyArray<readonly [string, string]> = [
  ['gaol', 'the gaol of'], ['keep_stone', 'the keep of'], ['motte', 'the keep of'], ['tower', 'the tower cell at'],
  ['gatehouse', 'the gatehouse cell at'], ['barracks', 'the guardroom at'], ['manor_house', "the manor's lock-up at"],
  ['palace', 'the dungeon of'], ['great_hall', 'the guardroom at'], ['tithe_barn', 'a locked barn at'], ['barn', 'a locked barn at'], ['granary', 'a locked store at'],
];
const LOCKRANK: ReadonlyMap<string, number> = new Map(LOCKUPS.map(([k], i) => [k, i]));
const ARMED = new Set(['knight', 'sergeant', 'man_at_arms', 'soldier', 'archer', 'crossbowman', 'squire', 'bailiff']);
const BANDS = ["Black Wat's band", 'the Wolfshead gang', "Red Hob's men", 'the reivers of the moor', "Long Tom's outlaws", 'the Coldside brothers', "One-Eyed Gib's crew"];

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

interface WarCaptive { person: PersonId; captor: PersonId; holder: HouseId; ransom: number; since: number; place: number }
interface MilitaryHooks {
  captives?(): readonly WarCaptive[];
  captiveOf?(person: PersonId): WarCaptive | null;
  payRansom?(captive: PersonId, payer?: PersonId): { ok: boolean; reason?: string };
  release?(captive: PersonId, reason: 'escaped' | 'pardoned' | 'served' | 'ransomed'): void;
}
interface LawSeize { seize?(person: PersonId, captor: PersonId, kind: 'crime', settlement: number, cause?: string): boolean }

class Raids {
  data: RaidsData;
  rev = 0;
  private heldCache = { day: -1, rev: -1, set: new Set<number>() };

  constructor(readonly sim: Simulation, readonly deps: Wave3Deps) {
    const saved = sim.state.ext[RAIDS_KEY] as RaidsData | undefined;
    this.data = saved && saved.v === VERSION && Array.isArray(saved.taken) ? saved : { v: VERSION, taken: [], warHire: [], stats: { taken: 0, ransomed: 0, smuggled: 0, bribed: 0, sold: 0, caught: 0 } };
    if (!this.data.warHire) this.data.warHire = [];
    sim.state.ext[RAIDS_KEY] = this.data;
  }

  get state() { return this.sim.state; }
  get day(): number { return this.sim.absDay; }
  get playerId(): PersonId { return this.sim.state.run.playerId; }
  get military(): MilitaryHooks | undefined { return this.sim.services.military as MilitaryHooks | undefined; }
  rng() { return this.sim.rng('raids'); }

  touch(): void { this.state.ext[RAIDS_KEY] = this.data; this.state.touchExt(RAIDS_KEY); this.rev++; }

  person(id: PersonId): Person | undefined { const p = this.state.persons.get(id); return p && !p.death ? p : undefined; }
  placeName(sid: number): string { return this.sim.world.settlements.find((s) => s.id === sid)?.name ?? 'a place'; }
  notify(kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger', text: string): void { this.sim.events.emit('notify', { kind, text, person: this.playerId }); }

  // ---- whose people ----

  /** Settlements the player holds (cached for the day). */
  private heldByPlayer(): ReadonlySet<number> {
    const c = this.heldCache;
    const rv = this.sim.services.realm?.version() ?? 0;
    const today = Math.floor(this.day);
    if (c.day === today && c.rev === rv) return c.set;
    c.day = today; c.rev = rv; c.set = new Set(this.sim.services.realm?.view(this.playerId)?.settlements ?? []);
    return c.set;
  }

  isMine(p: Person | undefined, from: number): boolean {
    const me = this.person(this.playerId);
    if (!me || !p) return false;
    if (p.household === me.household) return true;
    if (me.house && p.house === me.house) return true;
    return this.heldByPlayer().has(from);
  }

  // ---- places ----

  lockup(sid: number): { b: BuildingState; text: string } | null {
    let best: BuildingState | null = null;
    let rank = LOCKUPS.length;
    for (const b of this.state.buildingsAt.get(sid) ?? []) {
      if (b.construction < 1 || b.damage >= 0.9) continue;
      const r = LOCKRANK.get(b.kind);
      if (r !== undefined && r < rank) { best = b; rank = r; }
    }
    return best ? { b: best, text: `${LOCKUPS[rank][1]} ${this.placeName(sid)}` } : null;
  }

  placeText(sid: number, b: number): string {
    const bs = b >= 0 ? this.state.buildings.get(b) : undefined;
    const r = bs ? LOCKRANK.get(bs.kind) : undefined;
    return r !== undefined ? `${LOCKUPS[r][1]} ${this.placeName(sid)}` : `a hut at ${this.placeName(sid)}`;
  }

  /** Where raiders from near `from` sell their captives: the nearest place within a day's ride that is not the player's, with a lock-up if one is near. */
  holdPlace(from: number): { sid: number; b: number } {
    const s0 = this.sim.world.settlements.find((s) => s.id === from);
    const me = this.person(this.playerId);
    const mine = this.heldByPlayer();
    const terr = this.sim.services.territory;
    let best: { sid: number; b: number; score: number } | null = null;
    if (s0) {
      for (const s of this.sim.world.settlements) {
        if (s.id === from || mine.has(s.id)) continue;
        const d = Math.hypot(s.x - s0.x, s.z - s0.z);
        if (d > 9000 || d < 300) continue;
        const owner = terr?.ownerOf?.(s.id);
        if (me?.house && owner?.house === me.house) continue;
        const l = this.lockup(s.id);
        const score = d + (l ? 0 : 3500) + (l && (LOCKRANK.get(l.b.kind) ?? 9) > 8 ? 1200 : 0);
        if (!best || score < best.score) best = { sid: s.id, b: l?.b.id ?? -1, score };
      }
    }
    if (best) return { sid: best.sid, b: best.b };
    const l = this.lockup(from);
    return { sid: from, b: l?.b.id ?? -1 };
  }

  guardsAt(sid: number): number {
    let armed = 0;
    for (const p of this.state.residentsOf(sid)) if (!p.death && ARMED.has(p.career)) armed++;
    return Math.min(6, 1 + Math.floor(armed / 3));
  }

  ransomFor(p: Person): number {
    const age = ageYears(p, this.day);
    let v = age >= 16 && age <= 50 ? (p.sex === 'm' ? 60 : 48) : age < 16 ? 30 : 36;
    v += p.rankTier * 10;
    let top = 0;
    for (const k of ['smithing', 'carpentry', 'masonry', 'farming', 'trade', 'brewing', 'tailoring', 'melee'] as const) top = Math.max(top, skillOf(p, k));
    v += top * 5;
    return Math.round(v * RANSOM_MUL[this.state.difficulty]);
  }

  // ---- carried off ----

  carryOff(sid: number, count: number, band?: string): PersonId[] {
    if (count <= 0) return [];
    const rng = this.rng();
    const folk = this.state.residentList(sid).filter((p) => {
      if (p.death || p.flags.captive || p.flags.player || p.flags.needed || p.id === this.playerId || p.estate === 'clergy' || p.rankTier > 3) return false;
      const a = ageYears(p, this.day);
      return a >= 12 && a <= 50;
    });
    const name = band ?? BANDS[Math.floor(rng.next() * BANDS.length)];
    const out: PersonId[] = [];
    const where = this.holdPlace(sid);
    const sellAfter = SELL_DAYS[this.state.difficulty];
    for (let i = 0; i < count && folk.length; i++) {
      const k = Math.floor(rng.next() * folk.length);
      const p = folk[k];
      folk[k] = folk[folk.length - 1];
      folk.pop();
      const rec: TakenRec = {
        p: p.id, from: sid, hh: p.household, at: where.sid, b: where.b, since: this.day, sell: Math.floor(this.day) + sellAfter + 0.5,
        ransom: this.ransomFor(p), guards: this.guardsAt(where.sid), alarm: 0, band: name, house: this.sim.services.territory?.ownerOf?.(sid)?.house ?? 0,
      };
      this.data.taken.push(rec);
      this.data.stats.taken++;
      p.flags.captive = true;
      if (where.sid !== p.settlement) this.state.setSettlement(p, where.sid);
      this.state.touch(p);
      out.push(p.id);
      const place = this.placeText(rec.at, rec.b);
      this.state.log(this.day, 'happening', `${fullName(p)} of ${this.placeName(sid)} was carried off by ${name} and sold to ${place}.`, [p.id]);
      if (this.isMine(p, sid)) {
        this.notify('danger', `${name} carried off ${fullName(p)} from ${this.placeName(sid)}. They are held in ${place} for ${formatMoney(rec.ransom)}, and will be sold to slavers in ${sellAfter} days.`);
      }
    }
    if (out.length) this.touch();
    return out;
  }

  /** They are free: home they go (the record is gone, the flag cleared, back to their household's place). */
  free(rec: TakenRec, why: 'ransomed' | 'smuggled' | 'bribed' | 'paid by kin'): void {
    const i = this.data.taken.indexOf(rec);
    if (i >= 0) this.data.taken.splice(i, 1);
    const p = this.person(rec.p);
    if (p) {
      delete p.flags.captive;
      const hh = this.state.households.get(p.household);
      const home = hh ? hh.settlement : rec.from;
      if (p.settlement !== home) this.state.setSettlement(p, home);
      this.state.touch(p);
      if (why === 'smuggled') this.data.stats.smuggled++;
      else if (why === 'bribed') this.data.stats.bribed++;
      else this.data.stats.ransomed++;
      this.state.log(this.day, 'happening', `${fullName(p)} came home from ${this.placeName(rec.at)} (${why}).`, [p.id]);
      if (this.isMine(p, rec.from)) this.notify('gain', `${fullName(p)} is free and on the road home from ${this.placeName(rec.at)}.`);
    }
    this.touch();
  }

  recOf(person: PersonId): TakenRec | undefined { return this.data.taken.find((r) => r.p === person); }

  // ---- views ----

  view(rec: TakenRec): TakenView {
    const p = this.state.persons.get(rec.p);
    const hire = rec.hire ? { day: rec.hire[0], paid: rec.hire[1], chance: rec.hire[2] } : null;
    return {
      person: rec.p, name: p ? fullName(p) : 'someone', kind: 'raid', from: rec.from, held: rec.at, building: rec.b, place: this.placeText(rec.at, rec.b),
      since: rec.since, sellDay: rec.sell, ransom: rec.ransom, guards: rec.guards, alarm: rec.alarm, band: rec.band, hired: hire, mine: this.isMine(p, rec.from),
    };
  }

  warView(c: WarCaptive): TakenView {
    const p = this.state.persons.get(c.person);
    const hh = p ? this.state.households.get(p.household) : undefined;
    const l = c.place >= 0 ? this.lockup(c.place) : null;
    const h = this.data.warHire.find((w) => w[0] === c.person);
    const holder = this.state.houses.get(c.holder);
    return {
      person: c.person, name: p ? fullName(p) : 'someone', kind: 'war', from: hh?.settlement ?? p?.settlement ?? -1, held: c.place, building: l?.b.id ?? -1,
      place: c.place >= 0 ? (l?.text ?? `a hut at ${this.placeName(c.place)}`) : 'the enemy camp', since: c.since, sellDay: Infinity, ransom: c.ransom,
      guards: c.place >= 0 ? this.guardsAt(c.place) + 1 : 4, alarm: 0, band: holder ? `House ${holder.name}` : 'the enemy', hired: h ? { day: h[1], paid: h[2], chance: h[3] } : null,
      mine: !!p && this.isMine(p, hh?.settlement ?? p.settlement),
    };
  }

  taken(all = false): TakenView[] {
    const out: TakenView[] = [];
    for (const r of this.data.taken) { const v = this.view(r); if (all || v.mine) out.push(v); }
    for (const c of this.military?.captives?.() ?? []) {
      if (c.person === this.playerId || out.some((v) => v.person === c.person)) continue;
      const p = this.person(c.person);
      if (!p) continue;
      const v = this.warView(c);
      if (all || v.mine) out.push(v);
    }
    return out;
  }

  takenOf(person: PersonId): TakenView | null {
    const r = this.recOf(person);
    if (r) return this.view(r);
    const c = this.military?.captiveOf?.(person);
    return c ? this.warView(c) : null;
  }

  // ---- money ----

  means(payer: PersonId): number {
    const p = this.person(payer);
    if (!p) return 0;
    const hh = this.state.households.get(p.household);
    return Math.floor(p.money + (hh ? hh.purse : 0));
  }

  pay(payer: PersonId, amount: number): boolean {
    const p = this.person(payer);
    if (!p || this.means(payer) + 1e-6 < amount) return false;
    let left = amount;
    const own = Math.min(p.money, left);
    p.money = Math.round((p.money - own) * 100) / 100;
    left -= own;
    this.state.touch(p);
    if (left > 0) {
      const hh = this.state.households.get(p.household);
      if (hh) { hh.purse = Math.max(0, Math.round((hh.purse - left) * 100) / 100); this.state.touchHousehold(hh); this.sim.services.realm?.note?.(hh.id, -left, 'Ransoms and bribes'); }
    }
    return true;
  }

  // ---- being there ----

  /** Is the actor (the player's body, or an AI at home there) at the place where the person is held? */
  near(actor: PersonId, v: TakenView): boolean {
    if (actor === this.playerId) {
      const body = this.deps.player?.body();
      if (!body) return false;
      const b = v.building >= 0 ? this.state.buildings.get(v.building) : undefined;
      if (b) return Math.hypot(body.x - b.x, body.z - b.z) <= NEAR;
      const s = this.sim.world.settlements.find((x) => x.id === v.held);
      return !!s && Math.hypot(body.x - s.x, body.z - s.z) <= 250;
    }
    return this.person(actor)?.settlement === v.held;
  }

  // ---- offers ----

  ransomOffer(payer: PersonId, person: PersonId): FreeOffer {
    const v = this.takenOf(person);
    if (!v) return { ok: false, reason: 'They are not held', cost: 0, chance: 0 };
    const have = this.means(payer);
    if (have + 1e-6 < v.ransom) return { ok: false, reason: `${formatMoney(v.ransom)} is asked; you and your household have ${formatMoney(have)}`, cost: v.ransom, chance: 1 };
    return { ok: true, cost: v.ransom, chance: 1 };
  }

  hireOffer(payer: PersonId, person: PersonId): FreeOffer {
    const v = this.takenOf(person);
    if (!v) return { ok: false, reason: 'They are not held', cost: 0, chance: 0 };
    const cost = Math.max(12, Math.round(v.ransom * 0.35));
    const chance = clamp(0.42 - 0.05 * v.guards - 0.25 * v.alarm, 0.08, 0.6);
    if (v.hired) return { ok: false, reason: 'Smugglers are on their way already', cost, chance, days: HIRE_DAYS };
    if (this.means(payer) + 1e-6 < cost) return { ok: false, reason: `Smugglers want ${formatMoney(cost)}; you have ${formatMoney(this.means(payer))}`, cost, chance, days: HIRE_DAYS };
    return { ok: true, cost, chance, days: HIRE_DAYS };
  }

  bribeOffer(actor: PersonId, person: PersonId): FreeOffer {
    const v = this.takenOf(person);
    const a = this.person(actor);
    if (!v || !a) return { ok: false, reason: 'They are not held', cost: 0, chance: 0 };
    const cost = Math.max(8, Math.round(v.ransom * 0.45 * (1 + v.alarm)));
    const chance = clamp(0.35 + 0.03 * skillOf(a, 'persuasion') + 0.02 * (a.trained.cha - 10) - 0.25 * v.alarm - 0.03 * v.guards, 0.08, 0.85);
    if (!this.near(actor, v)) return { ok: false, reason: `Only at ${v.place}`, cost, chance };
    if (this.means(actor) + 1e-6 < cost) return { ok: false, reason: `The gaoler will want ${formatMoney(cost)}`, cost, chance };
    return { ok: true, cost, chance };
  }

  smuggleOffer(actor: PersonId, person: PersonId): FreeOffer {
    const v = this.takenOf(person);
    const a = this.person(actor);
    if (!v || !a) return { ok: false, reason: 'They are not held', cost: 0, chance: 0 };
    const chance = clamp(0.5 + 0.035 * skillOf(a, 'stealth') + 0.02 * (a.trained.agi - 10) - 0.07 * v.guards - 0.3 * v.alarm, 0.06, 0.9);
    if (!this.near(actor, v)) return { ok: false, reason: `Only at ${v.place}`, cost: 0, chance };
    if (!isNight(this.day)) return { ok: false, reason: 'Only after dark, when the watch is thin', cost: 0, chance };
    return { ok: true, cost: 0, chance };
  }

  // ---- doing it ----

  payRansom(payer: PersonId, person: PersonId): Result {
    const o = this.ransomOffer(payer, person);
    if (!o.ok) return { ok: false, reason: o.reason };
    const rec = this.recOf(person);
    if (!rec) {
      const r = this.military?.payRansom?.(person, payer);
      if (!r || !r.ok) return { ok: false, reason: r?.reason ?? 'The ransom is refused' };
      this.rev++;
      return { ok: true, message: 'The ransom is paid.' };
    }
    if (!this.pay(payer, o.cost)) return { ok: false, reason: 'You cannot raise it' };
    this.free(rec, 'ransomed');
    return { ok: true, message: `You pay ${formatMoney(o.cost)}. ${this.name(person)} is let go.` };
  }

  hireSmugglers(payer: PersonId, person: PersonId): Result {
    const o = this.hireOffer(payer, person);
    if (!o.ok) return { ok: false, reason: o.reason };
    if (!this.pay(payer, o.cost)) return { ok: false, reason: 'You cannot raise it' };
    const due = Math.floor(this.day) + HIRE_DAYS + 0.1;
    const rec = this.recOf(person);
    if (rec) rec.hire = [due, o.cost, o.chance];
    else this.data.warHire.push([person, due, o.cost, o.chance]);
    this.touch();
    return { ok: true, message: `You pay ${formatMoney(o.cost)}. The smugglers will try for ${this.name(person)} in ${HIRE_DAYS} days.` };
  }

  bribe(actor: PersonId, person: PersonId): Result {
    const o = this.bribeOffer(actor, person);
    if (!o.ok) return { ok: false, reason: o.reason };
    if (!this.pay(actor, o.cost)) return { ok: false, reason: 'You cannot raise it' };
    if (this.rng().next() < o.chance) {
      this.release(person, 'bribed');
      return { ok: true, message: `The gaoler weighs the purse, looks away, and the door is left unbarred. ${this.name(person)} slips out.` };
    }
    this.warier(person, 0.2, 1);
    return { ok: false, reason: 'The gaoler pockets the silver and has you put out of the gate. The watch is warier now.' };
  }

  /** `perf`: the hand in the mini-game (0..1), −1 when not played. */
  smuggle(actor: PersonId, person: PersonId, perf: number): Result {
    const o = this.smuggleOffer(actor, person);
    if (!o.ok) return { ok: false, reason: o.reason };
    const hand = perf < 0 ? 1 : 0.7 + 0.45 * clamp(perf, 0, 1);
    const chance = Math.min(0.95, o.chance * hand);
    if (this.rng().next() < chance) {
      this.release(person, 'smuggled');
      return { ok: true, message: `You work the bar loose, cut the cords, and the two of you are over the fence in the dark. ${this.name(person)} makes for home.` };
    }
    this.caught(actor, person);
    return { ok: false, reason: 'A shout, a lantern, hands on your collar: you are caught at the door.' };
  }

  private name(id: PersonId): string { const p = this.state.persons.get(id); return p ? p.first : 'they'; }

  private release(person: PersonId, why: 'smuggled' | 'bribed'): void {
    const rec = this.recOf(person);
    if (rec) { this.free(rec, why); return; }
    const p = this.person(person);
    if (!p) return;
    this.military?.release?.(person, 'escaped');
    delete p.flags.captive;
    const hh = this.state.households.get(p.household);
    if (hh && p.settlement !== hh.settlement) this.state.setSettlement(p, hh.settlement);
    this.state.touch(p);
    if (why === 'smuggled') this.data.stats.smuggled++; else this.data.stats.bribed++;
    this.data.warHire = this.data.warHire.filter((w) => w[0] !== person);
    this.notify('gain', `${fullName(p)} is free and on the road home.`);
    this.touch();
  }

  /** A failed attempt: the gaol is warier, the guard stronger, the price higher. */
  private warier(person: PersonId, alarm: number, guards: number): void {
    const rec = this.recOf(person);
    if (!rec) { this.rev++; return; }
    rec.alarm = Math.min(1, Math.round((rec.alarm + alarm) * 100) / 100);
    rec.guards = Math.min(8, rec.guards + guards);
    rec.ransom = Math.round(rec.ransom * (1 + alarm * 1.2));
    this.touch();
  }

  /** Caught breaking a prisoner out: taken by the law of the place (else beaten and thrown out), and the gaol on its guard. */
  private caught(actor: PersonId, person: PersonId): void {
    const v = this.takenOf(person);
    this.data.stats.caught++;
    this.warier(person, 0.4, 2);
    if (!v) return;
    const watchman = this.state.residentList(v.held).find((q) => !q.death && ARMED.has(q.career));
    const captor = watchman?.id ?? this.sim.services.territory?.ownerOf?.(v.held)?.lord ?? 0;
    const law = this.sim.services.law as LawSeize | undefined;
    const taken = law?.seize ? law.seize(actor, captor, 'crime', v.held, 'breaking prisoners out of the gaol') : false;
    if (!taken) {
      this.sim.services.combat?.harm(actor, 0.3, 'beaten by the watch');
      if (actor === this.playerId) this.notify('danger', 'They beat you and throw you out of the gate. The watch on the gaol is doubled.');
    }
  }

  // ---- the day ----

  daily(): void {
    const rng = this.rng();
    const today = this.day;
    let changed = false;
    for (const rec of this.data.taken.slice()) {
      const p = this.person(rec.p);
      if (!p || !p.flags.captive) {
        this.data.taken.splice(this.data.taken.indexOf(rec), 1);
        changed = true;
        continue;
      }
      // bread and water: the gaoler keeps his goods alive
      if (p.needs.hunger < 0.3) { p.needs.hunger = 0.3; this.state.touch(p); }
      const mine = this.isMine(p, rec.from);
      if (rec.hire && today >= rec.hire[0]) {
        const [, , chance] = rec.hire;
        rec.hire = undefined;
        changed = true;
        if (rng.next() < chance) { this.free(rec, 'smuggled'); continue; }
        this.warier(rec.p, 0.3, 1);
        if (mine) this.notify('loss', `The smugglers you sent for ${fullName(p)} were caught at ${this.placeName(rec.at)}. The gaol is on its guard, and the ransom is now ${formatMoney(rec.ransom)}.`);
      }
      // kin who are not the player's pay when they can
      if (!mine) {
        const hh = this.state.households.get(rec.hh);
        if (hh && hh.purse >= rec.ransom && rng.next() < 0.35) {
          hh.purse = Math.round((hh.purse - rec.ransom) * 100) / 100;
          this.state.touchHousehold(hh);
          this.free(rec, 'paid by kin');
          continue;
        }
      }
      if (today >= rec.sell) {
        this.data.taken.splice(this.data.taken.indexOf(rec), 1);
        this.data.stats.sold++;
        changed = true;
        const text = `${fullName(p)} was sold to slavers at ${this.placeName(rec.at)} and carried away over the sea.`;
        this.state.log(today, 'happening', text, [p.id]);
        if (mine) this.notify('danger', `${text} You will not see them again.`);
        delete p.flags.captive;
        killPerson(this.sim, p, 'unknown', today);
        continue;
      }
      if (!rec.warned && today >= rec.sell - 2) {
        rec.warned = true;
        changed = true;
        if (mine) this.notify('warn', `${fullName(p)} will be sold to slavers in two days unless you free them (${this.placeText(rec.at, rec.b)}).`);
      }
    }
    // smugglers sent after prisoners of war
    for (const w of this.data.warHire.slice()) {
      if (today < w[1]) continue;
      this.data.warHire.splice(this.data.warHire.indexOf(w), 1);
      changed = true;
      const p = this.person(w[0]);
      if (!p || !this.military?.captiveOf?.(w[0])) continue;
      if (rng.next() < w[3]) this.release(w[0], 'smuggled');
      else this.notify('loss', `The smugglers you sent for ${fullName(p)} were caught. They are watched more closely now.`);
    }
    if (changed) this.touch();
  }
}

// ---------------------------------------------------------------------------------------------
// The verbs at the gaol
// ---------------------------------------------------------------------------------------------

function provider(R: Raids): ActionProvider {
  const opts = (actor: PersonId, v: TakenView, target: TargetRef, range: number, out: ActionOption[]): void => {
    const first = R.state.persons.get(v.person)?.first ?? 'them';
    const sm = R.smuggleOffer(actor, v.person);
    out.push({
      id: 'raids.smuggle', provider: 'raids', label: `Smuggle ${first} out`, category: 'use', target, enabled: sm.ok, reason: sm.reason,
      seconds: 14, anim: 'kneel', range, priority: 82, repeat: false, data: { p: v.person },
      preview: `About ${Math.round(sm.chance * 100)}%, more with a steady hand · caught, you are taken`,
    });
    const br = R.bribeOffer(actor, v.person);
    out.push({
      id: 'raids.bribe', provider: 'raids', label: `Bribe the gaoler for ${first} (${formatMoney(br.cost)})`, category: 'talk', target, enabled: br.ok, reason: br.reason,
      seconds: 3, anim: 'talk', range, priority: 78, repeat: false, data: { p: v.person },
      preview: `About ${Math.round(br.chance * 100)}% · Charisma and Persuasion · the silver is gone either way`,
    });
    const rn = R.ransomOffer(actor, v.person);
    out.push({
      id: 'raids.ransom', provider: 'raids', label: `Pay ${first}'s ransom (${formatMoney(rn.cost)})`, category: 'trade', target, enabled: rn.ok, reason: rn.reason,
      seconds: 0, range, priority: 70, repeat: false, data: { p: v.person }, preview: 'They walk home',
    });
  };
  return {
    id: 'raids',
    list(_ctx, actor, target, out) {
      if (actor !== R.playerId) return;
      if (target.kind === 'building') {
        let n = 0;
        for (const v of R.taken()) {
          if (v.building !== target.id || n >= 2) continue;
          opts(actor, v, target, 12, out);
          n++;
        }
      } else if (target.kind === 'person') {
        const v = R.takenOf(target.id);
        if (v && v.mine) opts(actor, v, target, 4, out);
      }
    },
    check(_ctx, actor, option) {
      const person = Number((option.data as Record<string, unknown> | undefined)?.p ?? 0);
      if (!R.takenOf(person)) return 'They are no longer held';
      if (option.id === 'raids.smuggle') return R.smuggleOffer(actor, person).ok ? null : R.smuggleOffer(actor, person).reason ?? 'Not now';
      return null;
    },
    complete(_ctx, actor, option) {
      const person = Number((option.data as Record<string, unknown> | undefined)?.p ?? 0);
      let r: Result;
      if (option.id === 'raids.smuggle') r = R.smuggle(actor, person, R.sim.actions.performance(actor));
      else if (option.id === 'raids.bribe') r = R.bribe(actor, person);
      else r = R.payRansom(actor, person);
      return { ok: r.ok, message: r.ok ? r.message : r.reason };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------------------------

export function installRaids(sim: Simulation, deps: Wave3Deps): RaidsRuntime {
  const R = new Raids(sim, deps);
  const offs: Array<() => void> = [];
  offs.push(sim.registerSystem({ name: 'raids.day', phase: 'daily', order: 63, run: () => R.daily() }));
  offs.push(sim.events.on('death', (e) => {
    const rec = R.recOf(e.person);
    if (rec) { R.data.taken.splice(R.data.taken.indexOf(rec), 1); R.touch(); }
  }));
  offs.push(sim.actions.register(provider(R)));
  const api: RaidsRuntime = {
    taken: (all) => R.taken(all),
    takenOf: (person) => R.takenOf(person),
    heldAt: (person) => { const r = R.recOf(person); return r ? { settlement: r.at, building: r.b } : null; },
    payRansom: (payer, person) => R.payRansom(payer, person),
    ransomOffer: (payer, person) => R.ransomOffer(payer, person),
    hireSmugglers: (payer, person) => R.hireSmugglers(payer, person),
    hireOffer: (payer, person) => R.hireOffer(payer, person),
    bribeOffer: (actor, person) => R.bribeOffer(actor, person),
    smuggleOffer: (actor, person) => R.smuggleOffer(actor, person),
    version: () => R.rev,
    carryOff: (settlement, count, band) => R.carryOff(settlement, count, band),
    daily: () => R.daily(),
    dispose: () => {
      for (const off of offs.splice(0)) off();
      if (sim.services.raids === api) delete sim.services.raids;
    },
  };
  sim.services.raids = api;
  return api;
}

/** How many folk a bandits' raid carries off at this difficulty (a roll in the range). */
export function takeCount(difficulty: keyof typeof TAKE_COUNT, u: number): number {
  const [lo, hi] = TAKE_COUNT[difficulty];
  return lo + Math.floor(u * (hi - lo + 1));
}

/** For the tests: the building kinds a gaoler may hold people in. */
export const LOCKUP_KINDS = LOCKUPS.map(([k]) => k).filter((k) => !!BUILDINGS[k as keyof typeof BUILDINGS]);
