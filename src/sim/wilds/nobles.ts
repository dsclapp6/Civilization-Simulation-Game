// The great houses of a city (docs/HERO.md §The two houses). In every city two noble families live behind walls of their own and agree about
// nothing. A stranger with a sword is worth something to either: their page finds him in the street and asks. He may stand with one of them in
// a brawl by the well, carry a letter past the other's men, fetch a seal out of the other's hall, or bring a cousin up out of the dungeon. What
// he does for one is done against the other. Three times, and the city is open to him; and the other house does not forget.
import { BUILDINGS } from '../../content/types';
import { clamp, hash01, pointInPolygon } from '../../core/math';
import { isNight } from '../../core/time';
import type { Settlement } from '../../world/types';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import type { CareerId } from '../careers';
import { formatMoney } from '../money';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { NONE, type BuildingState, type PersonId } from '../state';
import type { StandingRuntime } from '../standing';
import type { Wave3Deps } from '../wave3deps';
import type { Meeting } from './parties';

export type ErrandKind = 'brawl' | 'letter' | 'seal' | 'cousin';
export type Side = 0 | 1;
export interface Errand { kind: ErrandKind; side: Side; stage: 'go' | 'on' | 'back'; since: number; x: number; z: number; /** The letter: they have tried to take it; the cousin: how many he had freed before. */ met?: boolean; freed?: number }
export interface Feud { f: [number, number]; next: number; errand?: Errand; /** The city is his friend, by this house. */ free?: Side; done: number }
export interface NobleSave { by: Record<number, Feud>; served: number }
export interface House { side: Side; name: string; b: BuildingState }
interface Brawl { ours: PersonId[]; theirs: PersonId[]; x: number; z: number; t: number }
type Note = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string) => void;

const NAMES = ['Ashdown', 'Marlott', 'Vane', 'Corbray', 'Thorley', 'Pell', 'Harcastle', 'Wyke', 'Sallow', 'Ormesby', 'Tarrant', 'Quill', 'Fenwick', 'Drayton', 'Loxley', 'Mordaunt', 'Hale', 'Stourton', 'Rook', 'Belgrave'];
/** Seconds in a city's streets before the page finds him, and days between one errand and the next. */
const FOUND = 22, REST = 0.35;
/** Days an errand waits for him. */
const KEEP = 2;
const HOUSES = ['manor_house', 'townhouse'] as const;

export class Nobles {
  private slow = 0;
  private dwell = 0;
  private page: { id: PersonId; sid: number; side: Side; kind: ErrandKind; asked: boolean; t: number } | null = null;
  private steward: { id: PersonId; b: number } | null = null;
  private brawl: Brawl | null = null;
  private bravos: PersonId[] = [];
  private known = new Map<number, readonly [House, House] | null>();
  private heard = false;
  quiet: () => boolean = () => false;
  /** Somebody of the guard sees what he is at (guards.ts). */
  seen: (what: 'chest' | 'door') => boolean = () => false;
  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly standing: StandingRuntime, private readonly save: () => NobleSave, private readonly touched: () => void, private readonly notify: Note) {}

  /** The two houses of a walled city, or null where there are none. */
  houses(sid: number): readonly [House, House] | null {
    const had = this.known.get(sid);
    if (had !== undefined) return had;
    const s = this.sim.world.settlements[sid];
    let out: readonly [House, House] | null = null;
    if (s && s.walls?.length && (s.kind === 'city' || s.kind === 'town')) {
      const all = (this.sim.state.buildingsAt.get(sid) ?? []).filter((b) => b.construction >= 1);
      for (const k of HOUSES) {
        const two = all.filter((b) => b.kind === k).sort((a, b) => b.level - a.level || a.id - b.id).slice(0, 14);
        if (two.length < 2 || (k === 'townhouse' && s.kind !== 'city')) continue;
        // the pair farthest from each other: they would not live in one street
        let best: [BuildingState, BuildingState] = [two[0], two[1]], bd = 0;
        for (const a of two) for (const b of two) { const m = Math.hypot(a.x - b.x, a.z - b.z); if (a.id < b.id && m > bd) { bd = m; best = [a, b]; } }
        const i = Math.floor(hash01(sid, 811) * NAMES.length), j = (i + 1 + Math.floor(hash01(sid, 812) * (NAMES.length - 1))) % NAMES.length;
        out = [{ side: 0, name: NAMES[i], b: best[0] }, { side: 1, name: NAMES[j], b: best[1] }];
        break;
      }
    }
    this.known.set(sid, out);
    return out;
  }
  feud(sid: number): Feud { return (this.save().by[sid] ??= { f: [0, 0], next: 0, done: 0 }); }
  served(): number { return this.save().served; }
  /** The errand he has in hand, where it takes him now, and what there is to do. */
  errand(): { sid: number; e: Errand; title: string; text: string; hint: string; x: number; z: number; house: string } | null {
    for (const [k, f] of Object.entries(this.save().by)) {
      const e = f.errand, sid = Number(k), hs = e ? this.houses(sid) : null;
      if (!e || !hs) continue;
      const our = hs[e.side], other = hs[1 - e.side], s = this.sim.world.settlements[sid];
      const door = this.door(our.b), back = e.stage === 'back';
      const T: Record<ErrandKind, [string, string]> = {
        brawl: [e.stage === 'on' ? `Beat the men of House ${other.name}` : `Stand with House ${our.name} by the well`, 'They will not begin without you.'],
        letter: ['Carry the letter to the door it is meant for', `House ${other.name} would like to read it first.`],
        seal: [`Take the seal out of the hall of House ${other.name}`, 'Go in when nobody is looking. Stand in the hall, and press E.'],
        cousin: [`Bring a prisoner up out of the dungeon of ${s.name}`, 'The hatch is in the castle yard. The gaoler has the keys.'],
      };
      return { sid, e, house: our.name, title: `House ${our.name}`, text: back ? `Go back to the steward of House ${our.name}` : T[e.kind][0], hint: back ? 'He waits before their door.' : T[e.kind][1], x: back ? door.x : e.x, z: back ? door.z : e.z };
    }
    return null;
  }

  private door(b: BuildingState): { x: number; z: number; yaw: number } {
    const nav = this.deps.zone?.nav as unknown as { doorOf?(b: number): { x: number; z: number; yaw: number } | null } | undefined, d = nav?.doorOf?.(b.id);
    const yaw = d ? Math.atan2(d.x - b.x, d.z - b.z) : b.rot, r = d ? 1.6 : 8, x = (d ?? b).x + Math.sin(yaw) * r, z = (d ?? b).z + Math.cos(yaw) * r;
    return { x, z, yaw };
  }
  private make(s: Settlement, career: CareerId, level: number, arm = ''): PersonId {
    const st = this.sim.state, rng = this.sim.rng('nobles');
    const p = createPerson(st, rng, { culture: s.culture, sex: 'm', age: career === 'page' ? rng.range(15, 19) : career === 'steward' ? rng.range(45, 62) : rng.range(20, 40), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career, stage: 1, tier: career === 'steward' ? 4 : 3, estate: 'free' });
    p.flags.camp = true; p.flags.road = true; p.lvl = Math.max(1, Math.round(level));
    if (arm) p.inventory[arm] = 1;
    st.touch(p);
    return p.id;
  }
  private put(id: PersonId, x: number, z: number, yaw: number, main = 'none', off = 'none'): boolean {
    const zone = this.deps.zone, o = { x: 0, z: 0 };
    if (!zone?.summon || !zone.nav) return false;
    if (!zone.nav.walkable(x, z)) { if (!zone.nav.nearestWalkable(x, z, 9, o)) return false; x = o.x; z = o.z; }
    zone.summon(id, x, z, yaw, { main: main as never, off: off as never });
    return true;
  }
  private drop(ids: readonly PersonId[]): void {
    for (const id of ids) { this.deps.zone?.dismiss?.(id); const p = this.sim.state.persons.get(id); if (p && !p.death && !p.flags.captive) this.sim.state.forgetPerson(p); }
  }
  private level(s: Settlement): number { return this.sim.services.hero?.landLevel?.(s.x, s.z) ?? 3; }
  private able(ids: readonly PersonId[]): PersonId[] { return ids.filter((id) => { const p = this.sim.state.persons.get(id); return !!p && !p.death && !p.flags.captive && p.health.hp > 0.12; }); }
  /** Open ground near a point: by the well nearest to it, if there is one. */
  /** Before a well (or a market hall) about there, on whichever side of it there is the most room to swing. */
  private ground(sid: number, x: number, z: number): { x: number; z: number } {
    const all = (this.sim.state.buildingsAt.get(sid) ?? []).filter((b) => b.kind !== 'wall' && b.construction > 0);
    const by = (b: { x: number; z: number }): number => Math.hypot(b.x - x, b.z - z), wells = all.filter((b) => b.kind === 'well'), from = (wells.length ? wells : all.filter((b) => b.kind === 'market_hall')).sort((m, n) => by(m) - by(n)).slice(0, 4);
    let at = { x, z }, best = -Infinity;
    for (const w of from) for (let k = 0; k < 8; k++) {
      const q = (k / 8) * Math.PI * 2, r = 6 + (w.kind === 'well' ? 0 : 8), cx = w.x + Math.sin(q) * r, cz = w.z + Math.cos(q) * r;
      let room = 11;
      for (const o of all) if (o !== w) { const def = BUILDINGS[o.kind]; room = Math.min(room, Math.hypot(o.x - cx, o.z - cz) - Math.hypot(def?.w ?? 8, def?.d ?? 8) / 2); }
      const score = room - by(w) / 60;
      if (score > best) { best = score; at = { x: cx, z: cz }; }
    }
    const o = { x: 0, z: 0 }, nav = this.deps.zone?.nav;
    return nav && !nav.walkable(at.x, at.z) && nav.nearestWalkable(at.x, at.z, 24, o) ? { x: o.x, z: o.z } : at;
  }

  // ---- the moment ----

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = 0.5;
    const b = this.deps.player?.body(), me = this.sim.state.persons.get(this.sim.state.run.playerId), combat = this.sim.services.combat;
    if (!b || !me || me.death || !this.sim.state.run.hero) return;
    if (this.brawl) this.fight(this.brawl, b, me.id);
    if (this.bravos.length && !this.able(this.bravos).some((id) => combat?.isFighting(id))) {
      const far = this.bravos.every((id) => { const a = this.deps.zone?.agent(id); return !a || Math.hypot(a.x - b.x, a.z - b.z) > 60; });
      if (far) { this.drop(this.bravos); this.bravos = []; }
    }
    const s = this.sim.world.settlementAt?.(b.x, b.z) ?? null, hs = s ? this.houses(s.id) : null;
    const within = !!s && !!hs && !!s.walls && pointInPolygon(b.x, b.z, s.walls);
    const cur = this.errand();
    if (cur) this.follow(cur.sid, cur.e, b, me.id);
    if (!within) { this.dwell = 0; this.leave(); return; }
    this.meet(s!, hs!, b, me.id, !!cur);
  }
  private leave(): void { if (this.page) { this.drop([this.page.id]); this.page = null; } }

  /** The page of one of the houses, and his question; or by night the other house's regards. */
  private meet(s: Settlement, hs: readonly [House, House], b: { x: number; z: number; y: number; yaw: number }, me: PersonId, busy: boolean): void {
    const zone = this.deps.zone, combat = this.sim.services.combat, f = this.feud(s.id);
    if (!zone?.summon) return;
    const inside = (zone.nav.interiorAt?.(b.x, b.z, b.y) ?? -1) >= 0;
    if (this.page) {
      const p = this.page, a = zone.agent(p.id);
      p.t += 0.5;
      if (!a || combat?.isFighting(me) || p.t > 70 || (busy && !p.asked)) { this.leave(); return; }
      const m = Math.hypot(a.x - b.x, a.z - b.z);
      if (!p.asked && m < 3.4 && !inside) { p.asked = true; zone.command(p.id, { kind: 'face', target: me }); zone.say(p.id, 'A word, if you please.', 3); this.sim.events.emit('ui', { panel: 'ext', name: 'meet' }); }
      else if (!p.asked && p.t % 2 < 0.5) zone.command(p.id, { kind: 'follow', leader: me, distance: 1.8 });
      return;
    }
    if (busy || inside || this.brawl || this.quiet() || combat?.isFighting(me) || this.sim.absDay < f.next) { this.dwell = Math.max(0, this.dwell - 0.25); return; }
    this.dwell += 0.5;
    if (this.dwell < FOUND || this.standing.of(s.id) < -30) return;
    this.dwell = 0;
    const worst = f.f[0] < f.f[1] ? 0 : 1, a = b.yaw + (hash01(Math.floor(this.sim.absDay * 48), 3) - 0.5) * 1.2;
    if (f.f[worst] <= -2 && isNight(this.sim.absDay) && !this.bravos.length && hash01(s.id, Math.floor(this.sim.absDay), 77) < 0.6) {
      const lv = this.level(s), ids: PersonId[] = [];
      for (let i = 0; i < 3; i++) { const id = this.make(s, 'soldier', lv + (i ? 0 : 1), i ? 'dagger' : 'sword'), w = b.yaw + Math.PI + (i - 1) * 0.6; if (this.put(id, b.x + Math.sin(w) * 13, b.z + Math.cos(w) * 13, w + Math.PI, i ? 'dagger' : 'sword')) ids.push(id); else this.drop([id]); }
      if (ids.length && combat?.engage([{ faction: 'player', people: [me] }, { faction: 'bravos', people: ids }], { at: { x: b.x, z: b.z }, reason: 'bravos', yieldAllowed: true })) {
        this.bravos = ids; f.next = this.sim.absDay + REST; this.touched();
        zone.say(ids[0], `House ${hs[worst].name} sends its regards.`, 4);
        this.notify('danger', `Men of House ${hs[worst].name}, out of a dark door!`);
      } else this.drop(ids);
      return;
    }
    const side: Side = f.f[0] === f.f[1] ? (hash01(s.id, f.done, 5) < 0.5 ? 0 : 1) : f.f[0] > f.f[1] ? 0 : 1;
    const kinds: ErrandKind[] = ['brawl', 'letter', 'seal'];
    if (this.gaol(s.id)) kinds.push('cousin');
    const kind = f.done === 0 ? 'brawl' : kinds[(f.done + Math.floor(hash01(s.id, 6) * kinds.length)) % kinds.length];
    const id = this.make(s, 'page', 1);
    if (!this.put(id, b.x + Math.sin(a) * 17, b.z + Math.cos(a) * 17, a + Math.PI)) { this.drop([id]); return; }
    this.page = { id, sid: s.id, side, kind, asked: false, t: 0 };
    zone.command(id, { kind: 'follow', leader: me, distance: 1.8 });
  }
  private gaol(sid: number): BuildingState | undefined { return (this.sim.state.buildingsAt.get(sid) ?? []).find((b) => (b.kind === 'keep_stone' || b.kind === 'palace') && b.construction >= 1); }

  meeting(): Meeting | null {
    const p = this.page, hs = p?.asked ? this.houses(p.sid) : null;
    if (!p || !hs) return null;
    const our = hs[p.side], other = hs[1 - p.side], s = this.sim.world.settlements[p.sid], pay = formatMoney(this.pay(s));
    const line: Record<ErrandKind, string> = {
      brawl: `House ${other.name} has sent word that we are to keep away from the well. We are going to the well. My lord would like somebody there who is not a cousin.`,
      letter: `There is a letter to be carried across the city. House ${other.name} knows every face we have. They do not know yours.`,
      seal: `House ${other.name} has a seal of ours in its hall, and has been putting it to things. My lord wants it back, and does not want to hear how.`,
      cousin: `A cousin of the house lies in the dungeon under the castle. It was only a very small stabbing. My lord would like him home.`,
    };
    return {
      key: `nobles:${p.id}`, title: `House ${our.name}`, who: `A page of House ${our.name}`, line: line[p.kind], icon: 'crown',
      options: [
        { id: 'yes', label: 'Tell him I will do it', detail: `${pay}, and the thanks of the house. House ${other.name} will hear of it.`, enabled: true, tone: 'primary' },
        { id: 'other', label: `Take it to House ${other.name}`, detail: 'They will pay as well to know it, and you stand with them instead.', enabled: p.kind === 'brawl' },
        { id: 'no', label: 'It is no quarrel of mine', enabled: true },
      ].filter((o) => o.enabled) as Meeting['options'],
    };
  }
  answer(id: string): { ok: boolean; message: string } {
    const p = this.page, hs = p ? this.houses(p.sid) : null;
    if (!p || !hs) return { ok: false, message: 'He has gone.' };
    const f = this.feud(p.sid), s = this.sim.world.settlements[p.sid];
    this.leave();
    if (id !== 'yes' && id !== 'other') { f.next = this.sim.absDay + REST; this.touched(); return { ok: true, message: 'He bows, and goes to look for somebody else.' }; }
    const side = (id === 'other' ? 1 - p.side : p.side) as Side;
    this.begin(s, side, p.kind);
    return { ok: true, message: `You are House ${hs[side].name}'s man for this. The gold marker shows the way.` };
  }

  private pay(s: Settlement): number { return 14 + 6 * this.level(s); }

  begin(s: Settlement, side: Side, kind: ErrandKind): Errand {
    const hs = this.houses(s.id)!, our = hs[side].b, other = hs[1 - side].b, f = this.feud(s.id);
    let at = { x: 0, z: 0 };
    if (kind === 'brawl') at = this.ground(s.id, (our.x + other.x) / 2, (our.z + other.z) / 2);
    else if (kind === 'letter') {
      const far = (this.sim.state.buildingsAt.get(s.id) ?? []).filter((b) => /^(church|cathedral|guildhall|market_hall|tavern|bakery|townhouse)$/.test(b.kind) && b.construction >= 1 && Math.hypot(b.x - our.x, b.z - our.z) > Math.min(130, s.radius * 0.5) && b.id !== other.id);
      at = this.door(far[Math.floor(hash01(s.id, f.done, 9) * far.length)] ?? other);
    } else if (kind === 'seal') at = { x: other.x, z: other.z };
    else { const k = this.gaol(s.id) ?? other; at = this.door(k); }
    f.errand = { kind, side, stage: 'go', since: this.sim.absDay, x: at.x, z: at.z, ...(kind === 'cousin' ? { freed: this.freed() } : {}) };
    this.touched();
    return f.errand;
  }
  private freed(): number { return this.sim.services.hero?.save()?.below?.freed ?? 0; }

  /** How it goes with what he has taken on. */
  private follow(sid: number, e: Errand, b: { x: number; z: number; y: number; yaw: number }, me: PersonId): void {
    const s = this.sim.world.settlements[sid], hs = this.houses(sid)!, f = this.feud(sid), combat = this.sim.services.combat, zone = this.deps.zone;
    if (!zone?.summon) return;
    const fighting = !!combat?.isFighting(me);
    if (this.sim.absDay - e.since > KEEP && !fighting && !this.brawl) {
      delete f.errand; f.f[e.side] -= 1; f.next = this.sim.absDay + REST; this.touched();
      this.notify('warn', `House ${hs[e.side].name} has stopped waiting for you.`);
      return;
    }
    const m = Math.hypot(e.x - b.x, e.z - b.z);
    if (e.stage === 'back') { this.homecoming(s, hs[e.side], e, b, fighting); return; }
    if (e.kind === 'brawl') { if (e.stage === 'go' && m < 40 && !fighting && !this.quiet() && !this.brawl) this.square(s, hs, e, b); return; }
    if (e.kind === 'letter') {
      if (!e.met && m < 70 && m > 14 && !fighting) {
        e.met = true; this.touched();
        const ids: PersonId[] = [], lv = this.level(s), to = Math.atan2(e.x - b.x, e.z - b.z);
        for (let i = 0; i < 3; i++) { const id = this.make(s, i ? 'soldier' : 'man_at_arms', lv + (i ? 0 : 1), 'sword'), w = to + (i - 1) * 0.35; if (this.put(id, b.x + Math.sin(w) * 15, b.z + Math.cos(w) * 15, w + Math.PI, i ? 'staff' : 'sword')) ids.push(id); else this.drop([id]); }
        if (ids.length && combat?.engage([{ faction: 'player', people: [me] }, { faction: 'bravos', people: ids }], { at: { x: b.x, z: b.z }, reason: 'bravos', yieldAllowed: true })) {
          this.bravos.push(...ids);
          zone.say(ids[0], 'That letter. Give it here, and walk on.', 4);
          this.notify('danger', `House ${hs[1 - e.side].name}'s men have found you out!`);
        } else this.drop(ids);
      } else if (m < 4.5 && !fighting) { this.notify('quest', 'A hand comes out of the door, takes the letter, and gives you a nod.'); e.stage = 'back'; this.touched(); }
      return;
    }
    if (e.kind === 'cousin' && this.freed() > (e.freed ?? 0)) { e.stage = 'back'; this.touched(); }
  }

  private square(s: Settlement, hs: readonly [House, House], e: Errand, b: { x: number; z: number }): void {
    const lv = this.level(s), a = Math.atan2(e.x - b.x, e.z - b.z), c = Math.cos(a), q = Math.sin(a), combat = this.sim.services.combat;
    const row = (n: number, out: number): PersonId[] => {
      const ids: PersonId[] = [];
      for (let i = 0; i < n; i++) {
        const lx = (i - (n - 1) / 2) * 1.8, arm = i % 3 === 0 ? 'sword' : i % 3 === 1 ? 'staff' : 'dagger', id = this.make(s, i ? 'soldier' : 'man_at_arms', lv + (i ? 0 : 1), arm);
        if (this.put(id, e.x + c * lx + q * out, e.z - q * lx + c * out, out > 0 ? a + Math.PI : a, arm)) ids.push(id); else this.drop([id]);
      }
      return ids;
    };
    const ours = row(4, -4), theirs = row(5, 4.5);
    if (ours.length < 2 || theirs.length < 2 || !combat) { this.drop([...ours, ...theirs]); return; }
    combat.engage([{ faction: `noble:${s.id}:${e.side}`, people: ours }, { faction: `noble:${s.id}:${1 - e.side}`, people: theirs }], { at: { x: e.x, z: e.z }, reason: 'brawl', yieldAllowed: true });
    this.brawl = { ours, theirs, x: e.x, z: e.z, t: 0 };
    e.stage = 'on'; this.touched();
    this.deps.zone?.say(theirs[0], `The well is ours! House ${hs[1 - e.side].name}!`, 4);
    this.notify('danger', `Steel in the street: House ${hs[e.side].name} and House ${hs[1 - e.side].name}. Go in on your side!`);
  }
  private fight(w: Brawl, b: { x: number; z: number }, me: PersonId): void {
    const combat = this.sim.services.combat, cur = this.errand(), m = Math.hypot(w.x - b.x, w.z - b.z);
    w.t += 0.5;
    const ours = this.able(w.ours), theirs = this.able(w.theirs);
    const on = (id: PersonId): boolean => !!combat?.isFighting(id);
    if (m < 16 && !on(me) && theirs.length && combat) {
      const ally = ours.find(on);
      if (!(ally && combat.joinAlly?.(me, ally))) combat.engage([{ faction: 'player', people: [me] }, { faction: 'bravos', people: theirs.filter((id) => !on(id)) }], { at: { x: w.x, z: w.z }, reason: 'brawl', yieldAllowed: true });
    }
    const over = !theirs.length || (w.t > 5 && ![...ours, ...theirs].some(on) && !on(me));
    if (over || m > 180) {
      if (cur?.e.kind === 'brawl' && cur.e.stage === 'on') {
        const f = this.feud(cur.sid);
        if (over && (!theirs.length || ours.length >= theirs.length || this.heard)) { cur.e.stage = 'back'; this.notify('quest', 'They leave the well to you, and some of their teeth.'); }
        else { delete f.errand; f.f[cur.e.side] -= 1; f.next = this.sim.absDay + REST; this.notify('loss', m > 180 ? `You walked away from it. House ${cur.house} saw.` : `House ${cur.house} is driven from the well.`); }
        this.touched();
      }
      for (const id of [...ours, ...theirs]) this.deps.zone?.command(id, { kind: 'flee', from: { x: w.x, z: w.z } } as never);
      this.bravos.push(...w.ours, ...w.theirs);
      this.brawl = null;
    }
  }

  /** The steward before the door of the house he has served. */
  private homecoming(s: Settlement, h: House, e: Errand, b: { x: number; z: number }, fighting: boolean): void {
    const zone = this.deps.zone!, d = this.door(h.b), m = Math.hypot(d.x - b.x, d.z - b.z);
    if (m > 110) { if (this.steward) { this.drop([this.steward.id]); this.steward = null; } return; }
    if (this.steward?.b !== h.b.id) {
      if (this.steward) this.drop([this.steward.id]);
      const id = this.make(s, 'steward', 1), x = d.x + Math.sin(d.yaw) * 1.2, z = d.z + Math.cos(d.yaw) * 1.2;
      if (!this.put(id, x, z, d.yaw)) { this.drop([id]); return; }
      zone.command(id, { kind: 'perform', anim: 'idle', seconds: 1e7 });
      this.steward = { id, b: h.b.id };
    }
    const a = zone.agent(this.steward.id) ?? d;
    if (Math.hypot(a.x - b.x, a.z - b.z) > 5 || fighting) return;
    this.reward(s, h, e);
  }
  private reward(s: Settlement, h: House, e: Errand): void {
    const f = this.feud(s.id), d = this.save(), hero = this.sim.services.hero, me = this.sim.state.persons.get(this.sim.state.run.playerId)!, other = this.houses(s.id)![1 - e.side];
    const pay = this.pay(s) + (e.kind === 'cousin' ? 20 : 0);
    delete f.errand;
    f.done++; d.served++;
    f.f[e.side] = clamp(f.f[e.side] + 1, -4, 5); f.f[1 - e.side] = clamp(f.f[1 - e.side] - 1, -4, 5);
    f.next = this.sim.absDay + REST;
    me.money += pay; this.sim.state.touch(me);
    hero?.gainXp?.(40 + 14 * this.level(s), `House ${h.name} served`);
    this.standing.change(s.id, 5, `House ${h.name} speaks well of you`, 0.2);
    const thanks: Record<ErrandKind, string> = { brawl: 'My lord watched from the window. He enjoyed it more than was proper.', letter: 'Delivered, and nobody the wiser. You have a gift for being nobody.', seal: 'Ah. My lord will be so surprised to find that he never lost it.', cousin: 'He is thinner. It suits him. My lord is in your debt.' };
    if (this.steward) this.deps.zone?.say(this.steward.id, thanks[e.kind], 6);
    this.notify('gain', `${formatMoney(pay)} from House ${h.name}. House ${other.name} has your name as well.`);
    if (f.f[e.side] >= 3 && f.free === undefined) {
      f.free = e.side;
      this.standing.change(s.id, 20, `House ${h.name} has spoken for you before the council`, 0.3);
      this.standing.permitHorse(s.id, 360);
      this.notify('quest', `House ${h.name} has spoken for you before the council: ${s.name} is open to you and your horse, and its gate asks you for nothing.`);
    }
    this.touched();
  }
  /** Does this city's gate let him by for a friend's sake? */
  free(sid: number): boolean { return this.save().by[sid]?.free !== undefined; }

  // ---- the seal ----

  list(target: TargetRef, out: ActionOption[]): void {
    const cur = this.errand(), b = this.deps.player?.body();
    if (target.kind !== 'self' || !cur || cur.e.kind !== 'seal' || cur.e.stage !== 'go' || !b) return;
    const other = this.houses(cur.sid)![1 - cur.e.side];
    if ((this.deps.zone?.nav?.interiorAt?.(b.x, b.z, b.y ?? 0) ?? -1) !== other.b.id) return;
    out.push({ id: 'wilds.seal', provider: 'wilds', label: 'Go through the chests for the seal', category: 'use', target, enabled: true, seconds: 5, anim: 'kneel', range: 999, priority: 96, preview: `House ${other.name} will not thank you.` } as ActionOption);
  }
  complete(o: ActionOption): ActionOutcome | null {
    if (o.id !== 'wilds.seal') return null;
    const cur = this.errand(), b = this.deps.player?.body(), zone = this.deps.zone;
    if (!cur || cur.e.kind !== 'seal' || !b) return { ok: false, message: 'There is nothing here.' };
    cur.e.stage = 'back'; this.touched();
    // the household has ears: two of them are at the door when he comes out
    const s = this.sim.world.settlements[cur.sid], other = this.houses(cur.sid)![1 - cur.e.side], d = this.door(other.b), lv = this.level(s);
    this.seen('chest');
    if (zone?.summon && hash01(s.id, this.feud(s.id).done, 21) < 0.65) {
      const ids: PersonId[] = [];
      for (const side of [-1, 1]) { const id = this.make(s, 'man_at_arms', lv + 1, 'sword'); if (this.put(id, d.x + Math.sin(d.yaw) * 5 + Math.cos(d.yaw) * side * 1.6, d.z + Math.cos(d.yaw) * 5 - Math.sin(d.yaw) * side * 1.6, d.yaw + Math.PI, 'sword', 'shield_round')) ids.push(id); else this.drop([id]); }
      this.bravos.push(...ids);
      if (ids.length) {
        zone.say(ids[0], 'There is somebody in there!', 4);
        this.sim.services.combat?.engage([{ faction: 'player', people: [this.sim.state.run.playerId] }, { faction: 'bravos', people: ids }], { at: { x: d.x, z: d.z }, reason: 'bravos', yieldAllowed: true });
      }
    }
    return { ok: true, message: `Here it is, under the napkins. Now back to House ${cur.house}.` };
  }

  /** He came out on top of a brawl (index.ts tells of the end of every fight). */
  ended(winner: string | null): void { this.heard = winner === 'player' || !!winner?.startsWith('noble:') && winner === `noble:${this.errand()?.sid}:${this.errand()?.e.side}`; }

  clear(): void { this.leave(); this.drop([...this.bravos, ...(this.brawl ? [...this.brawl.ours, ...this.brawl.theirs] : []), ...(this.steward ? [this.steward.id] : [])]); this.bravos = []; this.brawl = null; this.steward = null; }
}
