// The garrison of a walled place as it is met with (docs/ROADS.md §The garrison): men and bowmen up on the walls round where the player
// is, pairs who go their rounds through the streets, a guard before the barracks. Nobody walks the wall without leave but in his own
// lord's town: he is told once to go down, and then they come for him. And whoever of them sees him at something he should not be doing —
// a door forced, a chest broken, a man struck, the barracks walked into — runs at him, and shouts the others together.
import { formatMoney } from '../money';
import { hash01, pointInPolygon } from '../../core/math';
import { isNight } from '../../core/time';
import { underArms, warAt } from '../military/underArms';
import { createPerson } from '../people';
import type { CareerId } from '../careers';
import type { Simulation } from '../sim';
import { NONE, type PersonId } from '../state';
import type { Settlement } from '../../world/types';
import type { Wave3Deps } from '../wave3deps';
import { footing } from './question';
import { SIGHT_DAY, SIGHT_NIGHT } from './perimeter';

/** What of the walls the men stand on (agents/nav/walls.ts), as far as is needed here. */
interface Walls {
  passesOf(b?: number): ReadonlyArray<{ building: number; x: number; z: number; oy: number; live: boolean }>;
  posts(x: number, z: number, r: number): Array<{ id: number; settlement: number; kind: string; x: number; z: number; y: number; yaw: number }>;
}
interface WallMan { key: number; id: PersonId; x: number; z: number; y: number; yaw: number; bow: boolean }
interface Pair { men: PersonId[]; way: Array<{ x: number; z: number }>; at: number; t: number }
export interface Garrison { settlement: number; wall: Map<number, WallMan>; pairs: Pair[]; doors: Array<{ id: PersonId; x: number; z: number; yaw: number; main?: 'longbow' }>; /** What he has been told to do, and how long ago. */ order?: { why: 'arms' | 'leave' | 'foe'; t: number }; fined?: number; level: number; dead: Set<number>; warned: number; alarm: number }

const TICK = 0.5, SHOW = 95, HIDE = 125;
/** Men on the wall within sight, at most, and how far apart (m). */
const WALL_MEN = 14, WALL_GAP = 9;
/** Seconds he has to come down when he is told to. */
const DOWN = 9;

/** Seconds he has to put up his blade in a city's streets, and to be gone from a castle he was not let into. */
const PUT_UP = 6, BEGONE = 5;
/** Fined for being about after the bell (pence). */
export const CURFEW_FINE = 6;

export class Guards {
  /** Has he leave to be in this castle (wards.ts), and who stands at its gate? */
  mayEnter: (sid: number) => boolean = () => true;
  gateMen: (sid: number) => PersonId[] = () => [];
  readonly places = new Map<number, Garrison>();
  /** Men within doors (folk.ts): the barracks' own, off duty but with eyes. */
  private readonly within = new Map<number, PersonId[]>();
  join(settlement: number, men: readonly PersonId[]): void { this.within.set(settlement, [...(this.within.get(settlement) ?? []).filter((id) => this.sim.state.persons.has(id)), ...men]); }
  private slow = 0;
  private said = -1e9;
  quiet: () => boolean = () => false;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly notify: (kind: 'info' | 'warn' | 'danger', text: string) => void) {}

  private walls(): Walls | null { return (this.deps.zone?.nav as unknown as { walls?: Walls } | undefined)?.walls ?? null; }

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = TICK;
    const b = this.deps.player?.body(), zone = this.deps.zone, combat = this.sim.services.combat;
    if (!b || !zone?.summon) return;
    for (const [id, g] of this.places) {
      const s = this.sim.world.settlements[id];
      const stormed = !!underArms(this.sim) && !!warAt(this.sim, id);
      if ((stormed || Math.hypot(s.x - b.x, s.z - b.z) > s.radius + HIDE + 30) && !this.all(g).some((m) => combat?.isFighting(m))) this.hide(id, g);
    }
    for (const s of this.sim.world.settlements) {
      if (!s.walls?.length && s.kind !== 'city' && s.kind !== 'town' && s.kind !== 'castle') continue;
      if (Math.hypot(s.x - b.x, s.z - b.z) > s.radius + SHOW) continue;
      if (underArms(this.sim) && warAt(this.sim, s.id)) continue;
      let g = this.places.get(s.id);
      if (!g) { g = this.muster(s); this.places.set(s.id, g); }
      this.man(s, g, b);
      this.rounds(g, b);
      this.watch(s, g, b);
      this.seen(s, g, b);
    }
  }

  /** He has drawn on somebody peaceful: whoever of the guard sees it is in it, on the other side. */
  private brawl = 0;
  private seen(s: Settlement, g: Garrison, b: { x: number; z: number; y: number }): void {
    const combat = this.sim.services.combat, me = this.sim.state.run.playerId;
    const f = combat?.fightOf?.(me) ?? 0;
    if (!f || f === this.brawl || combat?.reasonOf?.(me) !== 'assault' || Math.hypot(s.x - b.x, s.z - b.z) > s.radius + 20) return;
    const eye = this.eye(s, g, b);
    const foe = combat?.against?.(me)?.people[0];
    if (!eye || !foe) return;
    this.brawl = f;
    this.deps.zone!.say(eye, 'Murder! To me, the watch!', 4);
    this.notify('danger', `The guard of ${s.name} saw that. They are coming!`);
    const zone = this.deps.zone!;
    for (const id of [eye, ...this.nearMen(s, g, b, 40).filter((m) => m !== eye && !g.wall.has(m)).sort((p, q) => { const a = zone.agent(p)!, c = zone.agent(q)!; return Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z); }).slice(0, 4)]) combat?.joinAlly?.(id, foe);
    this.sim.services.standing?.change(s.id, -8, 'you were seen drawing on a man in the street', 0.4);
  }

  private all(g: Garrison): PersonId[] { return [...[...g.wall.values()].map((w) => w.id), ...g.pairs.flatMap((p) => p.men), ...g.doors.map((d) => d.id)]; }
  private fit(id: PersonId): boolean { const q = this.sim.state.persons.get(id); return !!q && !q.death && !q.flags.captive && q.health.hp > 0.25 && !!this.deps.zone?.agent(id); }

  private make(s: Settlement, career: CareerId, lvl: number, arm: string): PersonId {
    const rng = this.sim.rng('guards');
    const q = createPerson(this.sim.state, rng, { culture: s.culture, sex: 'm', age: rng.range(20, 45), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career, stage: 1, tier: 3, estate: 'free' });
    q.flags.camp = true; q.flags.road = true;
    q.lvl = Math.max(1, Math.round(lvl));
    q.inventory[arm] = 1;
    if (arm === 'longbow' || arm === 'crossbow') { q.inventory.arrows = 24; q.inventory.dagger = 1; q.skills.archery = Math.max(q.skills.archery, 1800 + lvl * 120); }
    this.sim.state.touch(q);
    return q.id;
  }

  private muster(s: Settlement): Garrison {
    const h = this.sim.services.hero, land = h?.landLevel?.(s.x, s.z) ?? 3;
    const g: Garrison = { settlement: s.id, wall: new Map(), pairs: [], doors: [], level: land + (s.kind === 'castle' ? 3 : 1), dead: new Set(), warned: 0, alarm: 0 };
    const list = this.sim.state.buildingsAt.get(s.id) ?? [], nav = this.deps.zone!.nav;
    // the rounds: from door to door of what is worth a look, no two pairs on the same way
    const spots: Array<{ x: number; z: number }> = [];
    for (const q of list) {
      if (q.construction < 1 || /^(wall|palisade|tower|watchtower|gatehouse|well|field|pigsty|henhouse)$/.test(q.kind)) continue;
      const r = 6.5, x = q.x + Math.sin(q.rot) * r, z = q.z + Math.cos(q.rot) * r;
      if (nav.walkable(x, z)) spots.push({ x, z });
    }
    const n = spots.length < 3 ? 0 : spots.length < 6 ? 1 : s.kind === 'city' ? 8 : s.kind === 'town' ? 4 : 3;
    for (let i = 0; i < n; i++) {
      // each pair has its quarter of the place, and goes round it
      const a0 = (i / n) * Math.PI * 2, mine = spots.filter((q) => { const a = Math.atan2(q.x - s.x, q.z - s.z); return Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0))) < Math.PI / n + 0.35; });
      if (mine.length < 3) mine.splice(0, mine.length, ...spots.slice(i * 2, i * 2 + 4));
      if (mine.length < 2) continue;
      const way: Array<{ x: number; z: number }> = [];
      for (let k = 0; k < Math.min(7, mine.length); k++) way.push(mine[Math.floor(hash01(s.id * 31 + i, 50 + k) * mine.length)]);
      const mid = { x: way.reduce((t, q) => t + q.x, 0) / way.length, z: way.reduce((t, q) => t + q.z, 0) / way.length };
      way.sort((p, q) => Math.atan2(p.x - mid.x, p.z - mid.z) - Math.atan2(q.x - mid.x, q.z - mid.z));
      g.pairs.push({ men: [this.make(s, 'sergeant', g.level + 1, 'sword'), this.make(s, 'soldier', g.level, 'spear')], way, at: Math.floor(hash01(s.id, 7 + i) * way.length), t: 0 });
    }
    // two at the door of every barracks, before the keep of a castle, and at the great houses of a city
    for (const q of list) {
      if (q.construction < 1 || (q.kind !== 'barracks' && q.kind !== 'keep_stone' && !(q.kind === 'manor_house' && s.kind === 'city'))) continue;
      const door = (nav as unknown as { doorOf?(b: number): { x: number; z: number; yaw: number } | null }).doorOf?.(q.id);
      if (!door || g.doors.length >= 14) continue;
      const yaw = Math.atan2(door.x - q.x, door.z - q.z), o = { x: 0, z: 0 };
      for (const side of [-1.7, 1.7]) {
        let x = door.x + Math.sin(yaw) * 0.6 + Math.cos(yaw) * side, z = door.z + Math.cos(yaw) * 0.6 - Math.sin(yaw) * side;
        if (!nav.walkable(x, z) && nav.nearestWalkable(x, z, 4, o)) { x = o.x; z = o.z; }
        g.doors.push({ id: this.make(s, 'man_at_arms', g.level + 1, 'bill'), x, z, yaw });
      }
    }
    // a castle of earth and timber has no walk along its wall: its bowmen stand on the bank behind the stakes, looking out over them
    if (s.kind === 'castle' && s.walls && list.some((q) => q.kind === 'palisade')) {
      const o = { x: 0, z: 0 };
      for (let i = 0; i < s.walls.length; i++) {
        const p = s.walls[i], q = s.walls[(i + 1) % s.walls.length];
        for (const k of [0.25, 0.75]) {
          const mx = p.x + (q.x - p.x) * k, mz = p.z + (q.z - p.z) * k, l = Math.hypot(mx - s.x, mz - s.z) || 1, yaw = Math.atan2(mx - s.x, mz - s.z);
          let x = mx - ((mx - s.x) / l) * 2.6, z = mz - ((mz - s.z) / l) * 2.6;
          if (!nav.walkable(x, z)) { if (!nav.nearestWalkable(x, z, 4, o)) continue; x = o.x; z = o.z; }
          g.doors.push({ id: this.make(s, 'archer', g.level, 'longbow'), x, z, yaw, main: 'longbow' });
        }
      }
    }
    return g;
  }

  /** The wall about him is manned as he comes along it, and left again behind him. */
  private man(s: Settlement, g: Garrison, b: { x: number; z: number }): void {
    const walls = this.walls(), zone = this.deps.zone!, combat = this.sim.services.combat;
    if (!walls?.posts) return;
    for (const [k, w] of g.wall) {
      const q = this.sim.state.persons.get(w.id);
      if (!q || q.death || q.flags.captive) { g.wall.delete(k); g.dead.add(k); continue; }
      if (Math.hypot(w.x - b.x, w.z - b.z) > HIDE && !combat?.isFighting(w.id)) { zone.dismiss?.(w.id); this.sim.state.forgetPerson(q); g.wall.delete(k); }
    }
    if (g.wall.size >= WALL_MEN) return;
    for (const p of walls.posts(b.x, b.z, SHOW)) {
      if (g.wall.size >= WALL_MEN) break;
      if (p.settlement !== s.id || g.wall.has(p.id) || g.dead.has(p.id)) continue;
      if (Math.hypot(p.x - b.x, p.z - b.z) < 12) continue; // (nobody appears before his eyes)
      let clear = true;
      for (const w of g.wall.values()) if (Math.hypot(w.x - p.x, w.z - p.z) < WALL_GAP) { clear = false; break; }
      if (!clear) continue;
      const bow = p.kind !== 'wall' || p.id % 2 === 0;
      const id = this.make(s, bow ? 'archer' : 'man_at_arms', g.level, bow ? 'longbow' : 'spear');
      zone.summon!(id, p.x, p.z, p.yaw, { main: bow ? 'longbow' : 'spear', off: bow ? 'none' : 'shield_heater', y: p.y });
      zone.command(id, { kind: 'perform', anim: 'idle', mainHand: bow ? 'longbow' : 'spear', seconds: 1e7 });
      g.wall.set(p.id, { key: p.id, id, x: p.x, z: p.z, y: p.y, yaw: p.yaw, bow });
    }
  }

  private rounds(g: Garrison, b: { x: number; z: number }): void {
    const zone = this.deps.zone!, combat = this.sim.services.combat;
    for (const p of g.pairs) {
      const to = p.way[(p.at + 1) % p.way.length], here = p.way[p.at];
      p.men.forEach((id, i) => {
        const q = this.sim.state.persons.get(id);
        if (!q || q.death || q.flags.captive || combat?.isFighting(id)) return;
        const a = zone.agent(id);
        if (!a) {
          if (Math.hypot(here.x - b.x, here.z - b.z) > SHOW || Math.hypot(here.x - b.x, here.z - b.z) < 14) return;
          zone.summon!(id, here.x + i * 1.0, here.z + i * 0.7, Math.atan2(to.x - here.x, to.z - here.z), { main: i ? 'spear' : 'sword', off: i ? 'none' : 'shield_heater', torch: isNight(this.sim.absDay) && i === 1 });
          zone.command(id, i && zone.agent(p.men[0]) ? { kind: 'follow', leader: p.men[0], distance: 1.3 } : { kind: 'goto', x: to.x, z: to.z, gait: 'walk' });
          return;
        }
        if (i === 0 && Math.hypot(a.x - to.x, a.z - to.z) < 2.6) {
          p.at = (p.at + 1) % p.way.length; p.t = 0;
          const next = p.way[(p.at + 1) % p.way.length];
          zone.command(id, { kind: 'goto', x: next.x, z: next.z, gait: 'walk' });
        }
      });
      p.t += TICK;
      if (p.t > 70) { p.at = (p.at + 1) % p.way.length; p.t = 0; const n = p.way[(p.at + 1) % p.way.length]; if (this.fit(p.men[0]) && !combat?.isFighting(p.men[0])) zone.command(p.men[0], { kind: 'goto', x: n.x, z: n.z, gait: 'walk' }); }
    }
    for (const d of g.doors) {
      const q = this.sim.state.persons.get(d.id);
      if (!q || q.death || q.flags.captive || zone.agent(d.id) || Math.hypot(d.x - b.x, d.z - b.z) > SHOW) continue;
      zone.summon!(d.id, d.x, d.z, d.yaw, { main: d.main ?? 'bill', off: 'none' });
      zone.command(d.id, { kind: 'perform', anim: 'idle', mainHand: d.main ?? 'bill', seconds: 1e7 });
    }
  }

  /** Is he where he has no business: on the wall, in the barracks? */
  private watch(s: Settlement, g: Garrison, b: { x: number; z: number; y: number; walk?: boolean }): void {
    const me = this.sim.state.persons.get(this.sim.state.run.playerId), combat = this.sim.services.combat, zone = this.deps.zone!;
    if (!me || me.death || me.flags.captive || this.quiet() || combat?.isFighting(me.id)) { g.warned = 0; return; }
    if (footing(this.sim, s.id) === 'ours') return;
    if (b.walk) {
      const w = this.nearestUp(g, b, 34);
      if (!w) return;
      if (g.warned === 0) {
        zone.command(w, { kind: 'face', target: me.id });
        zone.say(w, 'Hold! Nobody walks the wall without leave. Down with you, now!', 5);
        this.notify('warn', 'The men on the wall have seen you. Go down, or they will come for you.');
      }
      g.warned += TICK;
      if (g.warned > DOWN) { g.warned = 0; this.fight(s, g, b, 'You were told! Take him!', w); }
      return;
    }
    g.warned = Math.max(0, g.warned - TICK / 3);
    if (this.orders(s, g, b, me)) return;
    const at = zone.nav.interiorAt?.(b.x, b.z, b.y) ?? -1;
    const q = at >= 0 ? this.sim.state.buildings.get(at) : undefined;
    if (q?.kind === 'barracks' && this.sim.absDay - this.said > 0.004) {
      this.said = this.sim.absDay;
      if (!this.wrong('barracks')) this.notify('warn', 'You have no business in the barracks. If they see you, they will fall on you.');
    }
  }

  /** What the guard of a walled place will not have (docs/ROADS.md §The peace of a town): an enemy in it, a bare blade in its streets, a stranger
   *  in the lord's castle without leave, or one about after the bell. Said once, and time to mind it. */
  private orders(s: Settlement, g: Garrison, b: { x: number; z: number; y: number }, me: { money: number; id: PersonId }): boolean {
    const zone = this.deps.zone!, f = footing(this.sim, s.id), within = !!s.walls && pointInPolygon(b.x, b.z, s.walls);
    const why = !within ? null : f === 'enemy' || f === 'wanted' ? 'foe' as const : s.kind === 'castle' && !this.mayEnter(s.id) ? 'leave' as const : this.deps.player?.drawn?.() ? 'arms' as const : null;
    const hour = (this.sim.absDay % 1) * 24;
    if (!why) {
      g.order = undefined;
      // the bell has rung: strangers keep within doors
      if (within && s.kind !== 'castle' && (hour > 22 || hour < 4.5) && f === 'stranger' && (g.fined ?? -9) < this.sim.absDay - 0.5 && (zone.nav.interiorAt?.(b.x, b.z, b.y) ?? -1) < 0) {
        const eye = this.eye(s, g, b);
        if (!eye) return false;
        g.fined = this.sim.absDay;
        const fine = Math.min(CURFEW_FINE, Math.floor(me.money));
        me.money -= fine;
        zone.command(eye, { kind: 'face', target: me.id });
        zone.say(eye, 'The bell has rung, stranger. That is a fine, and off to your bed with you.', 5);
        this.notify('warn', `After the bell no stranger walks the streets of ${s.name}.${fine ? ` You pay a fine of ${formatMoney(fine)}.` : ''} An inn or a friend's house will keep you out of their way.`);
      }
      return false;
    }
    const eye = this.eye(s, g, b);
    if (!g.order || g.order.why !== why) {
      if (!eye) return false;
      g.order = { why, t: 0 };
      zone.command(eye, { kind: 'face', target: me.id });
      zone.say(eye, why === 'foe' ? 'You! I know that face! To me, the watch!' : why === 'arms' ? 'Put up that blade! Nobody bares steel in these streets!' : 'You there! Who let you in? Out with you!', 4);
      this.notify('warn', why === 'foe' ? `The guard of ${s.name} knows you for an enemy.` : why === 'arms' ? `No bare blades within the walls of ${s.name}: put it away (G).` : `You have no leave to be in ${s.name}. Go out by the gate, or they will fall on you.`);
      return true;
    }
    // (out of their sight they forget it slowly; before their eyes the time runs)
    g.order.t = Math.max(0, g.order.t + (eye ? TICK : -TICK / 2));
    if (eye && g.order.t > (why === 'foe' ? 1.2 : why === 'arms' ? PUT_UP : BEGONE)) {
      g.order = undefined;
      this.fight(s, g, b, why === 'arms' ? 'He will not put it up! Take him!' : 'Take him!', eye);
    }
    return true;
  }

  /** The gate has cried out: whoever is near falls on him. */
  set(sid: number, eye: PersonId, cry: string): void {
    const b = this.deps.player?.body(), s = this.sim.world.settlements[sid], g = this.places.get(sid);
    if (b && s && g && eye) this.fight(s, g, b, cry, eye);
  }

  private nearestUp(g: Garrison, b: { x: number; z: number }, r: number): PersonId {
    let best = 0, bd = r;
    for (const w of g.wall.values()) if (this.fit(w.id)) { const d = Math.hypot(w.x - b.x, w.z - b.z); if (d < bd) { bd = d; best = w.id; } }
    return best;
  }

  /** He has done something he should not: does one of them see it? Then they are on him. */
  wrong(what: 'door' | 'chest' | 'blow' | 'barracks' | 'theft'): boolean {
    const b = this.deps.player?.body(), zone = this.deps.zone, me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!b || !zone || !me || this.quiet()) return false;
    const s = this.sim.world.settlementAt(b.x, b.z) ?? this.sim.world.nearestSettlement(b.x, b.z), g = this.places.get(s.id);
    if (!g || Math.hypot(s.x - b.x, s.z - b.z) > s.radius + 60) return false;
    const eye = this.eye(s, g, b);
    if (!eye) return false;
    const cry = { door: 'Housebreaker! Stop there! To me, the watch!', chest: 'Thief! Hands off that! To me!', theft: 'Thief! Stop him!', blow: 'Murder! Murder! To arms!', barracks: 'Who let you in here? To arms!' }[what];
    this.fight(s, g, b, cry, eye);
    this.sim.services.standing?.change(s.id, what === 'blow' ? -6 : -10, 'you were seen breaking the peace', 0.4);
    return true;
  }

  /** One of them who has him before his eyes, with nothing between; 0 when none has. */
  private eye(s: Settlement, g: Garrison, b: { x: number; z: number; y: number }): PersonId {
    const zone = this.deps.zone!, me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!me) return 0;
    const far = (isNight(this.sim.absDay) ? SIGHT_NIGHT : SIGHT_DAY) * (1 - Math.min(0.75, me.might?.stealth ?? 0));
    const inside = zone.nav.interiorAt?.(b.x, b.z, b.y) ?? -1;
    let eye = 0, bd = far;
    for (const id of this.nearMen(s, g, b, far)) {
      const a = zone.agent(id)!, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      const ahead = d < 0.2 ? 1 : (dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) / d;
      if (d >= bd || (ahead < 0.15 && d > 4)) continue;
      const theirs = zone.nav.interiorAt?.(a.x, a.z, a.y) ?? -1;
      if (inside >= 0 ? theirs !== inside && d > 5 : d > 4 && zone.nav.lineClear && !zone.nav.lineClear(a.x, a.z, b.x, b.z)) continue;
      bd = d; eye = id;
    }
    return eye;
  }

  /** The armed men of the place near him: these, and those of its own garrison. */
  private nearMen(s: Settlement, g: Garrison, b: { x: number; z: number }, r: number): PersonId[] {
    const zone = this.deps.zone!, combat = this.sim.services.combat, me = this.sim.state.run.playerId;
    const out = [...new Set([...this.all(g), ...this.gateMen(s.id), ...(this.within.get(s.id) ?? [])])].filter((id) => { if (!this.fit(id) || combat?.isFighting(id)) return false; const a = zone.agent(id)!; return Math.hypot(a.x - b.x, a.z - b.z) < r; });
    for (const a of zone.agents()) {
      if (a.personId === me || !a.visible || Math.hypot(a.x - b.x, a.z - b.z) > r || out.includes(a.personId) || combat?.isFighting(a.personId)) continue;
      const q = this.sim.state.persons.get(a.personId);
      if (q && q.settlement === s.id && !q.death && !q.flags.captive && /^(soldier|man_at_arms|sergeant|archer|crossbowman|knight)$/.test(q.career)) out.push(q.id);
    }
    return out;
  }

  private fight(s: Settlement, g: Garrison, b: { x: number; z: number; walk?: boolean }, cry: string, eye: PersonId): void {
    const combat = this.sim.services.combat, zone = this.deps.zone!, me = this.sim.state.run.playerId;
    if (!combat || combat.isFighting(me)) return;
    const up = new Map([...g.wall.values()].map((w) => [w.id, w]));
    // those within earshot: on the wall the wall's men, in the street the street's, and the bowmen above either way
    const men = this.nearMen(s, g, b, 46).filter((id) => { const w = up.get(id); return b.walk ? !!w : !w || w.bow; })
      .sort((p, q) => { const a = zone.agent(p)!, c = zone.agent(q)!; return Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z); }).slice(0, 7);
    if (!men.includes(eye)) men.unshift(eye);
    zone.say(eye, cry, 4);
    const house = this.sim.services.territory?.ownerOf?.(s.id)?.house ?? 0;
    const id = combat.engage([{ faction: 'player', people: [me] }, { faction: house ? `house:${house}` : 'patrol', people: men }], { at: { x: b.x, z: b.z }, reason: 'patrol' });
    if (!id) return;
    g.alarm = 1;
    this.notify('danger', men.length > 1 ? `The guard of ${s.name} is on you, and calling for more!` : `A guard of ${s.name} runs at you!`);
  }

  private hide(id: number, g: Garrison): void {
    for (const m of this.all(g)) {
      this.deps.zone?.dismiss?.(m);
      const q = this.sim.state.persons.get(m);
      if (q && !q.death && !q.flags.captive) this.sim.state.forgetPerson(q);
    }
    this.places.delete(id);
  }

  clear(): void { for (const [id, g] of this.places) this.hide(id, g); }
}
