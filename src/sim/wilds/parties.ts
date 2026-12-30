// The traffic of the roads (owner's pass, Dec 2026; docs/ROADS.md): traders with a laden wagon, nobles in a carriage with mounted
// knights about it, plain folk walking to market, highwaymen who step out of the trees and ask for your purse — and, now and then,
// highwaymen who have already stopped somebody else. They travel in step along a real road from one real place to another, as people
// of the detail zone the module moves itself; a fight is the combat module's business, and what is done to them is remembered where
// they come from (sim/standing).
import { rideClips } from '../../agents/pace';
import type { ZoneAgent } from '../../agents/types';
import { clamp, hash01, hash3 } from '../../core/math';
import { isNight } from '../../core/time';
import type { AnimalDrawItem, HeldItem, SiegeWorkDrawItem } from '../../core/view';
import type { CareerId } from '../careers';
import type { ActionGain } from '../actions';
import { GOODS } from '../economy/data';
import { itemKey } from '../economy/types';
import { formatMoney, coinsOf } from '../money';
import { createPerson, type PersonSpec } from '../people';
import type { Simulation } from '../sim';
import { fullName, NONE, type Person, type PersonId } from '../state';
import type { CombatApi } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import { footing, judge, questionOf, type Asker } from './question';
import { nearestRoad, reversed, sample, turnTowards, wayThrough, type Way, type WaySample } from './roads';

export type PartyKind = 'traders' | 'noble' | 'folk' | 'highwaymen' | 'ambush' | 'patrol' | 'knights' | 'gift';
export type PartyState = 'aid' | 'travel' | 'lurk' | 'demand' | 'fight' | 'broken' | 'leaving';

interface Member {
  id: PersonId;
  /** Metres right of the middle of the road, and ahead of the party's point. */
  side: number;
  along: number;
  mounted: boolean;
  coat: number;
  main: HeldItem;
  off: HeldItem;
  /** Sits on the box of the wagon or the coach. */
  box: boolean;
  guard: boolean;
  /** Runs his own way now (the zone moves him, not we). */
  loose: boolean;
  x: number; z: number; yaw: number; v: number; clock: number;
  /** Height of the feet of the one on the box. */
  boxY: number;
}

interface Wagon { kind: 'wagon' | 'coach'; x: number; z: number; y: number; yaw: number; pitch: number; roll: number; dx: number; dz: number }

export interface Party {
  id: number;
  kind: PartyKind;
  label: string;
  /** The tale asked for it: what it was about is told there, not by the place it was bound for. */
  tale?: boolean;
  /** Sent after the hero by a conqueror (sim/hero/tide.ts): they have no questions. */
  hunt?: boolean;
  way: Way;
  /** Where the party's point (the wagon's middle, or the first walker) is along the way. */
  s: number;
  v: number;
  pace: number;
  state: PartyState;
  /** Seconds in this state. */
  st: number;
  members: Member[];
  robbers: Member[];
  wagon: Wagon | null;
  horses: AnimalDrawItem[];
  /** The noble inside the coach: steps down when the guard is beaten. */
  inside: PersonId;
  goods: Array<{ good: string; n: number }>;
  coin: number;
  robbed: boolean;
  /** The player's fight with robbers they came upon (once decided, it stands), and whether they struck a blow in it for him. */
  saw?: number;
  aided?: boolean;
  /** The player raised his hand against them. */
  wronged: boolean;
  fight: number;
  hailed: boolean;
  thanked: boolean;
  /** Highwaymen: what they ask. */
  demand: number;
  spot: { x: number; z: number; yaw: number };
  level: number;
}

/** A question put to the player on the road or at a gate (the 'meet' card of the UI). */
export interface Meeting {
  key: string;
  title: string;
  who: string;
  line: string;
  icon: string;
  options: Array<{ id: string; label: string; detail?: string; enabled: boolean; reason?: string; tone?: 'primary' | 'danger' }>;
}

/** The answer that is no answer: off, at the best pace he has (a movement key says it as well). */
export function away(mounted: boolean): Meeting['options'][number] {
  return mounted
    ? { id: 'ride', label: 'Ride for it', detail: 'Or only press a movement key. Hold Shift: no man on foot catches a horse.', enabled: true, tone: 'primary' }
    : { id: 'ride', label: 'Run for it', detail: 'Or only press a movement key. Hold Shift, and do not look back: fifty paces and they give up.', enabled: true, tone: 'primary' };
}

const WAGON_ID = 31_000_000, HORSE_ID = 32_000_000, COACH_BOX_Y = 1.18, WAGON_BOX_Y = 1.02;
/** How far ahead a party comes onto the road, and how far off it is forgotten (m). */
const NEAR_MIN = 120, NEAR_MAX = 210, FORGET = 420;
/** Seconds between one meeting and the next, on the road. */
const GAP_MIN = 34, GAP_MAX = 70;
const MAX_PARTIES = 3;
/** What comes along the road, in turn (a shuffled bag after the first round, so nothing is missing for long). */
const BAG: readonly PartyKind[] = ['traders', 'folk', 'highwaymen', 'noble', 'folk', 'ambush', 'traders', 'noble', 'highwaymen', 'folk', 'patrol', 'patrol', 'knights'];

const CARGO: ReadonlyArray<{ good: string; n: [number, number]; name: string }> = [
  { good: 'cloth', n: [5, 10], name: 'cloth' }, { good: 'wool', n: [14, 26], name: 'wool' }, { good: 'salt', n: [20, 40], name: 'salt' },
  { good: 'iron', n: [4, 8], name: 'iron' }, { good: 'ale', n: [5, 9], name: 'ale' }, { good: 'hide', n: [2, 4], name: 'hides' },
  { good: 'cheese', n: [10, 20], name: 'cheese' }, { good: 'honey', n: [8, 14], name: 'honey' }, { good: 'salt_meat', n: [12, 24], name: 'salt meat' },
];

const GREET: Record<PartyKind, readonly string[]> = {
  gift: ['Clear the way, in my lord\'s name!'],
  traders: ['God speed you!', 'Good day. The road is long.', 'Mind the wagon, friend.', 'Have you seen robbers on the road?'],
  noble: ['Make way for your betters!', 'Stand aside there.', 'Hands off that sword while we pass.'],
  folk: ['Good day to you!', 'Are you for the market too?', 'God keep you on the road.', 'Fine weather for walking.'],
  highwaymen: ['Stand and deliver!'],
  knights: ['Well met. Is the road clear behind you?', 'God keep you. Watch the trees on the left hand.', 'Good day. We ride for the tourney.'],
  patrol: ['The road is watched, traveller. Go in peace.', 'Seen any robbers? We have been after them since dawn.', 'All quiet behind us.'],
  ambush: ['Help! Robbers!', 'To us! For pity\'s sake!', 'They will kill us all!'],
};

export interface PartySave { bag: number; met: number }
type Note = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string) => void;

/**
 * A robber's level: no two of a band are alike. Most are about what the country is, some are lads with a stick, and now and then there is an
 * old soldier among them it is wiser to ride away from (the shield over his head tells).
 */
export function robberLevel(rng: { next(): number }, land: number, chief: boolean): number {
  const r = rng.next(), spread = 1 + land * 0.35;
  const l = r < 0.3 ? land - spread * rng.next() : r < 0.85 ? land + spread * 0.6 * rng.next() : land + spread * (1 + rng.next());
  return Math.max(1, Math.min(40, Math.round(l + (chief ? 1 : 0))));
}

export class Roads {
  readonly parties: Party[] = [];
  private nextId = 1;
  private gap = 16;
  private slow = 0;
  private shout = 0;
  private readonly tmp: WaySample = { x: 0, z: 0, yaw: 0 };
  private readonly works: SiegeWorkDrawItem[] = [];
  private readonly beasts: AnimalDrawItem[] = [];
  private asked: Party | null = null;
  rev = 1;
  /** Peace asked for on the roads (a story scene, a campaign's march). */
  quiet: () => boolean = () => false;

  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps,
    private readonly save: () => PartySave, private readonly touched: () => void, private readonly notify: Note,
  ) {}

  private me(): Person | undefined { return this.sim.state.persons.get(this.sim.state.run.playerId); }
  private combat(): CombatApi | undefined { return this.sim.services.combat; }
  private rng() { return this.sim.rng('wilds'); }
  private placeName(s: number): string { return this.sim.world.settlements[s]?.name ?? 'afar'; }
  private heroLevel(): number { return Math.max(1, this.sim.services.hero?.levelFor(this.sim.state.run.playerId) || 1); }

  // ---------------------------------------------------------------------------------------------
  // raising
  // ---------------------------------------------------------------------------------------------

  private person(settlement: number, career: CareerId, over: Partial<PersonSpec> & { lvl?: number } = {}): Person {
    const s = this.sim.world.settlements[settlement] ?? this.sim.world.settlements[0];
    const rng = this.rng();
    const { lvl, ...spec } = over;
    const lordly = career === 'knight' || career === 'noble';
    const p = createPerson(this.sim.state, rng, {
      culture: s.culture, sex: 'm', age: rng.range(21, 48), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE, career,
      stage: career === 'knight' ? 2 : 1, tier: career === 'noble' ? 6 : lordly ? 5 : 3, estate: lordly ? 'noble' : 'free', ...spec,
    } as PersonSpec);
    p.flags.camp = true;
    if (career !== 'outlaw') p.flags.road = true;
    if (lvl !== undefined) p.lvl = Math.max(1, Math.round(lvl));
    this.sim.state.touch(p);
    return p;
  }

  private member(p: Person, side: number, along: number, o: Partial<Member> = {}): Member {
    // what he carries is what he fights with
    for (const it of [o.main, o.off]) {
      const good = it === 'shield_heater' ? 'shield' : it;
      if (o.guard && good && good !== 'none' && good !== 'staff') p.inventory[good] = Math.max(1, p.inventory[good] ?? 0);
    }
    return {
      id: p.id, side, along, mounted: false, coat: hash3(p.id, 5) % 6, main: 'none', off: 'none', box: false, guard: false, loose: false,
      x: 0, z: 0, yaw: 0, v: 0, clock: hash01(p.id, 2) * 3, boxY: 0, ...o,
    };
  }

  /** Puts a party on the road about `ahead` metres from the player; null when there is no road near or no room on it. */
  raise(kind: PartyKind, ahead?: number, tale?: { from: number; label: string; hunt?: boolean; toward?: { x: number; z: number } }): Party | null {
    const b = this.deps.player?.body();
    const zone = this.deps.zone;
    if (!b || !zone?.summon) return null;
    const world = this.sim.world;
    const near = nearestRoad(world, b.x, b.z, kind === 'gift' ? 420 : 260);
    if (!near) return null;
    const rng = this.rng();
    const got = wayThrough(world, near, rng.int(0, 1_000_000));
    if (!got) return null;
    let way = got.way;
    // from ahead of the way the player faces more often than from behind him
    const here = sample(way, got.at, 0, this.tmp);
    const facing = Math.cos(here.yaw - b.yaw) >= 0 ? 1 : -1;
    const gap = ahead ?? rng.range(NEAR_MIN, NEAR_MAX);
    const dir = rng.chance(0.82) ? facing : -facing;
    let s = got.at + dir * gap;
    if (s < 20 || s > way.total - 20) s = got.at - dir * gap;
    if (s < 12 || s > way.total - 12) return null;
    // they come towards him, or (a third of the time) go his way, slower than he does
    const towards = s > got.at ? -1 : 1;
    const go = kind === 'highwaymen' || kind === 'ambush' || rng.chance(0.68) ? towards : -towards;
    if (kind === 'gift') {
      // (the end of it that lies nearer to where it is bound; with fifty paces of road at least before it)
      const t = tale?.toward ?? way.points[0], e0 = way.points[0], e1 = way.points[way.points.length - 1];
      s = Math.max(14, Math.min(way.total - 14, got.at));
      if (Math.hypot(e0.x - t.x, e0.z - t.z) < Math.hypot(e1.x - t.x, e1.z - t.z)) { way = reversed(way); s = way.total - s; }
    } else if (go < 0) { way = reversed(way); s = way.total - s; }
    if (tale) way = { ...way, from: tale.from };
    const at = sample(way, s, 0, this.tmp);
    const spot = { x: at.x, z: at.z, yaw: at.yaw };
    if (kind !== 'folk' && world.waterSurfaceAt(spot.x, spot.z) !== null) return null;
    // not in the middle of a village
    const place = world.nearestSettlement(spot.x, spot.z);
    if (ahead === undefined && Math.hypot(place.x - spot.x, place.z - spot.z) < place.radius * (kind === 'highwaymen' || kind === 'ambush' ? 1.3 : 0.9)) return null;
    const lvl = this.heroLevel();
    const p: Party = {
      id: this.nextId++, kind, label: '', way, s, v: 0, pace: 1.45, state: 'travel', st: 0, members: [], robbers: [], wagon: null, horses: [],
      inside: 0, goods: [], coin: 0, robbed: false, wronged: false, fight: 0, hailed: false, thanked: false, demand: 0, spot, level: lvl,
    };
    this.fill(p, lvl);
    if (tale) { p.label = tale.label; if (tale.hunt) p.hunt = true; else p.tale = true; }
    this.place(p);
    for (const m of [...p.members, ...p.robbers]) {
      zone.summon(m.id, m.x, m.z, m.yaw, { mounted: m.mounted, coat: m.coat, main: m.main, off: m.off });
      zone.command(m.id, { kind: 'perform', anim: 'idle', seconds: 1e7 });
      this.write(m, 0);
    }
    this.parties.push(p);
    this.rev++;
    return p;
  }

  private fill(p: Party, lvl: number): void {
    const rng = this.rng();
    const { way } = p;
    const from = this.placeName(way.from), to = this.placeName(way.to);
    switch (p.kind) {
      case 'folk': {
        const n = rng.int(2, 4);
        const pilgrims = rng.chance(0.3);
        for (let i = 0; i < n; i++) {
          const q = this.person(way.from, rng.pick<CareerId>(['labourer', 'cottar', 'farmer', 'peddler', 'weaver']), { sex: rng.chance(0.45) ? 'f' : 'm', tier: 2 });
          p.members.push(this.member(q, i % 2 ? 0.9 : -0.5, -1.5 * i, { main: pilgrims || i === 0 ? 'staff' : 'basket' }));
        }
        p.label = pilgrims ? `Pilgrims for ${to}` : `Folk of ${from}, bound for ${to}`;
        p.pace = 1.35;
        break;
      }
      case 'traders': case 'ambush': {
        const cargo = this.pickCargo(p, 2);
        const master = this.person(way.from, 'merchant', { age: rng.range(32, 58), tier: 4, money: 200 });
        for (const g of p.goods) master.inventory[itemKey(g.good)] = (master.inventory[itemKey(g.good)] ?? 0) + g.n;
        p.members.push(this.member(master, 0, 1.35, { box: true }));
        const guards = p.kind === 'ambush' ? 2 : rng.int(1, 3);
        for (let i = 0; i < guards; i++) {
          const g = this.person(way.from, rng.chance(0.3) ? 'archer' : 'soldier', { lvl: lvl - 1 });
          const bow = g.career === 'archer';
          if (bow) g.inventory.shortbow = 1;
          p.members.push(this.member(g, i % 2 ? 1.7 : -1.7, i === 0 ? 4.4 : -3.6 - i * 0.6, { guard: true, main: bow ? 'shortbow' : 'spear' }));
        }
        this.hitch(p, 'wagon', 1);
        p.coin = Math.round(rng.range(70, 150) * (1 + lvl / 12));
        p.label = `${fullName(master)}'s wagon: ${cargo}, from ${from} to ${to}`;
        if (p.kind === 'ambush') this.addRobbers(p, Math.min(5, 2 + Math.floor(lvl / 4)), lvl);
        break;
      }
      case 'noble': {
        const lady = rng.chance(0.5);
        const noble = this.person(way.from, 'noble', { sex: lady ? 'f' : 'm', age: rng.range(24, 60), noble: true, money: 600 });
        p.inside = noble.id;
        p.members.push(this.member(this.person(way.from, 'servant', { tier: 3 }), 0, 1.42, { box: true }));
        const guards = Math.min(5, 2 + (lvl >= 4 ? 1 : 0) + (lvl >= 9 ? 1 : 0) + (rng.chance(0.4) ? 1 : 0));
        const posts: ReadonlyArray<readonly [number, number]> = [[-1.3, 8.6], [1.3, 8.6], [-1.5, -5.6], [1.5, -5.6], [0, -8.4]];
        for (let i = 0; i < guards; i++) {
          const knight = i === 0 || i === 2;
          const k = this.person(way.from, knight ? 'knight' : 'man_at_arms', { lvl: lvl + (i === 0 ? 2 : 1), tier: knight ? 5 : 4 });
          p.members.push(this.member(k, posts[i][0], posts[i][1], { guard: true, mounted: true, coat: i % 2 ? 1 : 3, main: i < 2 ? 'lance' : 'sword', off: 'shield_heater' }));
        }
        this.hitch(p, 'coach', 2);
        this.pickCargo(p, 1);
        p.coin = Math.round(rng.range(380, 760) * (1 + lvl / 10));
        p.pace = 2.3;
        p.label = `${lady ? 'Lady' : 'Sir'} ${fullName(noble)} of ${from}, on the road to ${to}`;
        break;
      }
      case 'gift': {
        // a carriage with a present in it (sim/hero/bondage.ts): the driver, two riders before, and whoever is given sits on the box
        p.members.push(this.member(this.person(way.from, 'servant', { tier: 3 }), 0.34, 1.42, { box: true }));
        for (let i = 0; i < 2; i++) p.members.push(this.member(this.person(way.from, 'man_at_arms', { lvl: lvl + 1, tier: 4 }), i ? 1.3 : -1.3, 8.6, { guard: true, mounted: true, coat: i ? 1 : 3, main: 'lance', off: 'shield_heater' }));
        this.hitch(p, 'coach', 2);
        p.pace = 3.6; p.hailed = true;
        break;
      }
      case 'patrol': {
        // the lord's men on his road: a sergeant on his horse and three to five on foot, two and two
        const n = Math.min(6, 4 + Math.floor(lvl / 8));
        for (let i = 0; i < n; i++) {
          const g = this.person(way.from, i === 0 ? 'sergeant' : i === n - 1 ? 'archer' : i % 2 ? 'man_at_arms' : 'soldier', { lvl: lvl + (i === 0 ? 2 : 0), tier: i === 0 ? 4 : 3 });
          const bow = g.career === 'archer';
          if (bow) g.inventory.shortbow = 1;
          p.members.push(this.member(g, i === 0 ? 0 : i % 2 ? 0.95 : -0.95, i === 0 ? 0 : -2.6 - Math.floor((i - 1) / 2) * 2.1, {
            guard: true, mounted: i === 0, coat: 2, main: bow ? 'shortbow' : i === 0 ? 'sword' : 'spear', off: bow ? 'none' : 'shield_heater',
          }));
        }
        p.pace = 1.6;
        p.label = `A patrol of ${from}`;
        break;
      }
      case 'knights': {
        const n = rng.int(2, 3), names: string[] = [];
        for (let i = 0; i < n; i++) {
          const k = this.person(way.from, 'knight', { lvl: lvl + (i === 0 ? 2 : 1), tier: 5, age: rng.range(21, 48) });
          if (!names.length) names.push(fullName(k));
          p.members.push(this.member(k, i % 2 ? 1 : -1, -1.7 * i, { guard: true, mounted: true, coat: (i * 2 + p.id) % 4, main: 'sword', off: 'shield_heater' }));
        }
        p.pace = 2.6;
        p.label = `Sir ${names[0]} and ${n === 2 ? 'a companion' : 'two companions'}, riding from ${from}`;
        break;
      }
      case 'highwaymen':
        this.addRobbers(p, Math.min(6, 2 + Math.floor(lvl / 3)), lvl);
        p.state = 'lurk';
        p.label = 'Highwaymen';
        break;
    }
  }

  private addRobbers(p: Party, n: number, lvl0: number): void {
    const rng = this.rng();
    // as hard as the country they work in, whatever the hero has become
    const land = this.sim.services.hero?.landLevel?.(p.spot.x, p.spot.z) ?? lvl0;
    const lvl = Math.round(land * 0.65 + lvl0 * 0.35);
    const near = this.sim.world.nearestSettlement(p.spot.x, p.spot.z).id;
    for (let i = 0; i < n; i++) {
      const archer = i > 0 && i % 3 === 2;
      const q = this.person(near, 'outlaw', { tier: 1, lvl: robberLevel(rng, lvl, i === 0), age: rng.range(19, 44) });
      if (archer) { q.inventory.shortbow = 1; q.skills.archery = Math.max(q.skills.archery, 1600); }
      const side = (i % 2 ? 1 : -1) * rng.range(7, 11);
      p.robbers.push(this.member(q, side, (i - n / 2) * 2.4, { guard: true, mounted: n >= 3 && i === 0, main: archer ? 'shortbow' : i % 2 ? 'war_axe' : 'sword' }));
    }
  }

  private pickCargo(p: Party, kinds: number): string {
    const rng = this.rng();
    const left = [...CARGO];
    const names: string[] = [];
    for (let i = 0; i < kinds; i++) {
      const c = left.splice(rng.int(0, left.length - 1), 1)[0];
      p.goods.push({ good: c.good, n: rng.int(c.n[0], c.n[1]) });
      names.push(c.name);
    }
    return names.join(' and ');
  }

  private hitch(p: Party, kind: 'wagon' | 'coach', horses: number): void {
    p.wagon = { kind, x: p.spot.x, z: p.spot.z, y: 0, yaw: p.spot.yaw, pitch: 0, roll: 0, dx: 0, dz: 0 };
    for (let i = 0; i < horses; i++) {
      p.horses.push({
        id: HORSE_ID + p.id * 4 + i, kind: 'horse', x: 0, y: 0, z: 0, yaw: 0, anim: 'idle', animTime: i * 0.4, moveSpeed: 0, scale: 1.04,
        coat: kind === 'coach' ? 0xd8d2c6 : 0x6a4a30, highlight: 0,
      });
    }
  }

  /** Puts everybody of a fresh party at their posts. */
  private place(p: Party): void {
    const nav = this.deps.zone?.nav;
    for (const m of p.members) { const q = sample(p.way, p.s + m.along, m.side, this.tmp); m.x = q.x; m.z = q.z; m.yaw = q.yaw; }
    for (const m of p.robbers) {
      const q = sample(p.way, p.s + m.along, p.kind === 'ambush' ? m.side * 0.45 : m.side, this.tmp);
      m.x = q.x; m.z = q.z;
      const o = { x: 0, z: 0 };
      if (nav && !nav.walkable(m.x, m.z) && nav.nearestWalkable(m.x, m.z, 14, o)) { m.x = o.x; m.z = o.z; }
      m.yaw = Math.atan2(p.spot.x - m.x, p.spot.z - m.z);
    }
    this.moveWagon(p, 0);
  }

  // ---------------------------------------------------------------------------------------------
  // the step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const b = this.deps.player?.body();
    for (let i = this.parties.length - 1; i >= 0; i--) {
      const p = this.parties[i];
      p.st += dt;
      const d = b ? Math.hypot(p.spot.x - b.x, p.spot.z - b.z) : Infinity;
      if (!b || d > FORGET || (p.s >= p.way.total - 10 && d > 90)) { this.parties.splice(i, 1); this.dissolve(p); continue; }
      this.run(p, dt, b, d);
    }
    this.slow -= dt;
    if (this.slow > 0 || !b) return;
    this.slow = 0.5;
    this.witness(b);
    this.traffic(b.x, b.z, 0.5);
  }

  /** Sends the next party out when the player is on the open road and has met nobody for a while. */
  private traffic(x: number, z: number, span: number): void {
    const me = this.me();
    if (!me || me.death || me.flags.captive || this.combat()?.isFighting(me.id) || this.quiet()) return;
    const near = this.sim.world.nearestSettlement(x, z);
    if (Math.hypot(near.x - x, near.z - z) < near.radius + 25) return;
    if (!nearestRoad(this.sim.world, x, z, 90)) return;
    this.gap -= span;
    if (this.gap > 0 || this.parties.length >= MAX_PARTIES) return;
    const sv = this.save();
    const kind = this.next(sv);
    // after dark the roads belong to those with no honest business on them
    if (isNight(this.sim.absDay) && kind !== 'highwaymen' && hash01(sv.bag, 9) < 0.6) { sv.bag++; this.touched(); this.gap = 20; return; }
    if (this.raise(kind)) { sv.bag++; sv.met++; this.touched(); this.gap = this.rng().range(GAP_MIN, GAP_MAX); } else this.gap = 5;
  }

  /** Steel on the road (docs/ROADS.md §Those who pass by): whoever comes upon the player among robbers rides in beside him, or sets spurs
   *  to his horse and is gone. Now and then somebody comes who would not have. */
  private witness(b: { x: number; z: number }): void {
    const combat = this.combat(), me = this.me(), fight = me ? combat?.fightOf?.(me.id) ?? 0 : 0;
    if (!me || !fight || !combat?.against?.(me.id)?.factions.includes('highwaymen')) return;
    if (fight !== this.heard) {
      this.heard = fight;
      const about = this.parties.some((p) => p.state === 'travel' && this.guardsOf(p).length && Math.hypot(p.spot.x - b.x, p.spot.z - b.z) < 150);
      if (!about && !this.quiet() && this.rng().chance(0.45)) this.raise('knights', this.rng().range(85, 120));
    }
    for (const p of this.parties) {
      if (p.saw === fight || p.state !== 'travel' || p.robbers.length || p.hunt || p.wronged) continue;
      if (Math.hypot(p.spot.x - b.x, p.spot.z - b.z) > 125) continue;
      p.saw = fight;
      const men = this.able(p.members.filter((m) => m.guard && !m.loose)), foes = combat.against(me.id)?.people.length ?? 1, f = footing(this.sim, p.way.from);
      const heart = p.kind === 'patrol' ? 0.95 : p.kind === 'knights' ? 0.75 : p.kind === 'noble' ? 0.35 : 0.3;
      const odds = f === 'enemy' || f === 'wanted' || !men.length ? 0 : clamp(heart + (f === 'ours' || f === 'friend' ? 0.2 : 0) - Math.max(0, foes - men.length * 2) * 0.12, 0.05, 1);
      const voice = men[0] ?? this.able(p.members)[0];
      if (!voice) continue;
      if (this.rng().chance(odds)) {
        this.go(p, 'aid');
        this.deps.zone?.say(voice.id, 'Robbers! Hold on, friend, we are coming!', 4);
        this.notify('info', `${p.label}: they are riding to your help.`.replace('riding', voice.mounted ? 'riding' : 'running'));
      } else {
        // away from it: back the way they came, unless there is a wagon to turn
        const at = sample(p.way, p.s, 0, this.tmp), ahead = (b.x - at.x) * Math.sin(at.yaw) + (b.z - at.z) * Math.cos(at.yaw) > 0;
        if (ahead && !p.wagon) { p.way = { ...reversed(p.way), from: p.way.from }; p.s = p.way.total - p.s; }
        p.pace = p.wagon ? 5 : voice.mounted ? 7.5 : 3.3;
        this.deps.zone?.say(voice.id, men.length ? 'This is no quarrel of ours. Spur on!' : 'Robbers! Run!', 4);
      }
    }
  }
  private heard = 0;

  /** To the fight at the best pace they have, and in at his side. */
  private aid(p: Party, dt: number, b: { x: number; z: number }, d: number): void {
    const combat = this.combat()!, pid = this.sim.state.run.playerId;
    if (combat.fightOf?.(pid) !== p.saw || p.st > 60) { if (p.aided) this.after(p, b, d); else this.go(p, 'travel'); return; }
    p.v = 0;
    for (const m of p.members) {
      if (combat.isFighting(m.id) || m.loose) continue;
      if (!m.guard) m.v = 0;
      else if (Math.hypot(m.x - b.x, m.z - b.z) > 15) this.walkTo(m, b.x, b.z, m.mounted ? 8.5 : 3.8, dt);
      else if (combat.joinAlly?.(m.id, pid)) p.aided = true;
      this.write(m, dt);
    }
    this.moveWagon(p, dt);
  }

  private next(sv: PartySave): PartyKind {
    const round = Math.floor(sv.bag / BAG.length);
    const order = BAG.map((k, i) => ({ k, h: round === 0 ? i : hash01(round, i, 31) })).sort((a, b) => a.h - b.h);
    return order[sv.bag % BAG.length].k;
  }

  /** Those of them on their feet and here. */
  private able(ids: readonly Member[]): Member[] {
    return ids.filter((m) => {
      const p = this.sim.state.persons.get(m.id);
      return !!p && !p.death && !p.flags.captive && p.health.hp > 0.25 && !!this.deps.zone?.agent(m.id);
    });
  }

  private go(p: Party, st: PartyState): void { p.state = st; p.st = 0; this.rev++; }

  private run(p: Party, dt: number, b: { x: number; z: number; yaw: number }, d: number): void {
    const combat = this.combat();
    const zone = this.deps.zone!;
    const everyone = [...p.members, ...p.robbers];
    if (p.state === 'aid') { this.aid(p, dt, b, d); return; }
    if (combat && everyone.some((m) => combat.isFighting(m.id))) {
      this.fighting(p, combat, b, d);
      this.moveWagon(p, dt);
      return;
    }
    if (p.state === 'fight') this.after(p, b, d);
    switch (p.state) {
      case 'travel': this.travel(p, dt, b, d); break;
      case 'lurk': this.lurk(p, dt, b, d); break;
      case 'demand':
        for (const m of p.kind === 'patrol' ? p.members : p.robbers) this.face(m, b, dt);
        if (p.kind === 'patrol') {
          // one who will not answer, or walks away from the question, has answered it
          if (d > 26 || p.st > 40) { const v = judge(this.sim, this.asker(p), footing(this.sim, p.way.from) === 'stranger' ? 'honest' : 'fight', 0); this.asked = null; if (v.end === 'fight') this.attack(p); else this.go(p, 'travel'); }
          break;
        }
        // he has walked or ridden off from them: they shout after him, and look for an easier purse
        if (d > 34) { this.asked = null; if (p.robbers[0]) this.deps.zone?.say(p.robbers[0].id, 'Run, then! We will know you again!', 3); this.go(p, 'leaving'); } else if (p.st > 20) this.attack(p);
        break;
      case 'leaving':
        for (const m of p.robbers) {
          const a = Math.atan2(m.x - b.x, m.z - b.z) + (hash01(m.id, 3) - 0.5) * 0.8;
          this.walkTo(m, m.x + Math.sin(a) * 20, m.z + Math.cos(a) * 20, m.mounted ? 7 : 3.4, dt);
        }
        if (p.st > 10) {
          for (const m of p.robbers) this.sendOff(m);
          p.robbers.length = 0;
          if (p.members.length) this.go(p, 'travel'); else p.s = p.way.total;
        }
        break;
      case 'broken': p.v = 0; for (const m of p.members) if (!m.loose) m.v = 0; break;
      default: break;
    }
    void zone;
    this.moveWagon(p, dt);
    for (const m of everyone) this.write(m, dt);
  }

  private fighting(p: Party, combat: CombatApi, b: { x: number; z: number }, d: number): void {
    const zone = this.deps.zone!;
    const pid = this.sim.state.run.playerId;
    p.v = 0;
    // is it the player they are fighting?
    const side = (id: PersonId): number => (combat as CombatApi & { sideOf?(p: PersonId): number }).sideOf?.(id) ?? -1;
    const mine = combat.fightOf?.(pid) ?? 0;
    if (mine && p.members.some((m) => combat.fightOf?.(m.id) === mine && side(m.id) !== side(pid))) p.wronged = true;
    if (p.state !== 'fight') this.go(p, 'fight');
    // the ones with no blade run from the one who drew on them
    if (p.wronged) {
      for (const m of p.members) {
        if (m.guard || m.loose || combat.isFighting(m.id)) continue;
        m.loose = true; m.box = false;
        zone.command(m.id, { kind: 'flee', from: { x: b.x, z: b.z } });
        zone.say(m.id, 'Robbers! Help!', 3);
      }
    }
    // in their fight with the highwaymen, the player who comes with his blade out is taken for a friend
    if (p.kind === 'ambush' && !mine && d < 18 && this.deps.player?.drawn?.()) {
      const ally = p.members.find((m) => m.guard && combat.isFighting(m.id)) ?? p.members.find((m) => combat.isFighting(m.id));
      if (ally && combat.joinAlly?.(pid, ally.id)) this.notify('warn', 'You come to their help!');
    }
  }

  private travel(p: Party, dt: number, b: { x: number; z: number }, d: number): void {
    const zone = this.deps.zone!;
    // somebody stands in the road before them: they pull up and ask him to move
    const front = p.kind === 'noble' || p.kind === 'gift' ? 11 : p.wagon ? 6.5 : 2;
    const at = sample(p.way, p.s + front * 0.6, 0, this.tmp);
    const ax = b.x - at.x, az = b.z - at.z;
    const ahead = ax * Math.sin(at.yaw) + az * Math.cos(at.yaw);
    const aside = Math.abs(-ax * Math.cos(at.yaw) + az * Math.sin(at.yaw));
    const blocked = ahead > -2 && ahead < front * 0.6 + 2.2 && aside < (p.wagon ? 1.9 : 0.9);
    const want = blocked || p.s >= p.way.total - 10 ? 0 : p.pace;
    p.v = Math.max(0, p.v + clamp(want - p.v, -2.6 * dt, 1.1 * dt));
    p.s = Math.min(p.way.total, p.s + p.v * dt);
    const mid = sample(p.way, p.s, 0, this.tmp);
    p.spot.x = mid.x; p.spot.z = mid.z; p.spot.yaw = mid.yaw;
    for (const m of p.members) {
      if (m.box || m.loose) continue;
      const q = sample(p.way, p.s + m.along, m.side, this.tmp);
      this.slot(m, q.x, q.z, q.yaw, p.v, dt);
    }
    // the ambush is sprung when there is somebody to see it
    if (p.kind === 'ambush' && p.robbers.length && d < 85) { this.spring(p); return; }
    if (p.hunt && d < 48 && !this.combat()?.isFighting(this.sim.state.run.playerId)) { this.attack(p); return; }
    this.shout -= dt;
    const voice = p.members.find((m) => (p.kind === 'noble' ? m.guard : true));
    if (!voice) return;
    if (!p.hailed && d < 15) {
      p.hailed = true;
      if (p.kind === 'patrol') {
        const f = footing(this.sim, p.way.from);
        // their own lord's men, and those they think well of, go by with a word; the rest are asked
        if (f !== 'ours' && f !== 'friend' && !this.combat()?.isFighting(this.sim.state.run.playerId)) { this.question(p); return; }
      }
      this.shout = 9;
      const hated = (this.sim.services.standing?.of(p.way.from) ?? 0) <= -15;
      const list = GREET[p.kind];
      zone.say(voice.id, hated ? 'I know that face. Keep your distance.' : list[hash3(p.id, 3) % list.length], 3.4);
    } else if (blocked && this.shout <= 0) {
      this.shout = 9;
      zone.say(voice.id, p.kind === 'noble' ? 'Clear the way, in my lord\'s name!' : 'Make way there, friend.', 3);
    }
  }

  private spring(p: Party): void {
    const combat = this.combat();
    if (!combat) return;
    const people = this.able(p.members).map((m) => m.id), outlaws = this.able(p.robbers);
    const id = combat.engage(
      [{ faction: 'travellers', people }, { faction: 'highwaymen', people: outlaws.map((m) => m.id), mounted: outlaws.filter((m) => m.mounted).map((m) => m.id) }],
      { at: { x: p.spot.x, z: p.spot.z }, reason: 'highwaymen' });
    if (!id) return;
    p.fight = id;
    this.go(p, 'fight');
    this.deps.zone?.say(people[0], GREET.ambush[hash3(p.id, 8) % 3], 4);
    this.notify('danger', 'Highwaymen have stopped a wagon on the road ahead. Draw your sword (G) and stand with the traders, or pass by.');
  }

  private lurk(p: Party, dt: number, b: { x: number; z: number }, d: number): void {
    for (const m of p.robbers) this.face(m, b, dt);
    const me = this.me();
    if (d > 26 || !me || this.combat()?.isFighting(me.id)) return;
    // a rider at a trot or better is not to be talked to: they run at him, and he rides on or turns and fights
    const pace = this.deps.player?.pace?.();
    if (pace?.mounted && pace.speed > 5) {
      this.attack(p, 'Stop that horse!');
      if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
      return;
    }
    this.go(p, 'demand');
    this.asked = p;
    p.demand = Math.max(6, Math.round(me.money * 0.35));
    if (p.robbers[0]) this.deps.zone?.say(p.robbers[0].id, 'Stand and deliver! Your purse or your life!', 5);
    if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  private asker(p: Party): Asker {
    const men = this.able(p.members);
    const lead = this.sim.state.persons.get(men[0]?.id ?? 0);
    return { key: `road${p.id}`, title: 'A patrol on the road', who: lead ? `Sergeant ${fullName(lead)} and ${men.length - 1} men of ${this.placeName(p.way.from)}` : p.label, settlement: p.way.from, where: 'road', men: men.length, level: p.level };
  }

  /** The lord's men stop him and ask who he is. */
  private question(p: Party): void {
    this.go(p, 'demand');
    p.v = 0;
    this.asked = p;
    if (p.members[0]) this.deps.zone?.say(p.members[0].id, 'Hold there! A word with you.', 4);
    if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  private attack(p: Party, line?: string): void {
    const combat = this.combat();
    const patrol = p.kind === 'patrol';
    const men = this.able(patrol ? p.members : p.robbers);
    this.asked = null;
    if (!combat || !men.length) { this.go(p, 'leaving'); return; }
    const id = combat.engage(
      [{ faction: 'player', people: [this.sim.state.run.playerId] }, { faction: patrol ? 'patrol' : 'highwaymen', people: men.map((m) => m.id), mounted: men.filter((m) => m.mounted).map((m) => m.id) }],
      { at: { x: p.spot.x, z: p.spot.z }, reason: patrol ? 'patrol' : 'highwaymen' });
    if (!id) { this.go(p, patrol ? 'travel' : 'leaving'); return; }
    p.fight = id;
    this.go(p, 'fight');
    this.deps.zone?.say(men[0].id, line ?? (p.hunt ? 'There he is! Take him!' : patrol ? 'Take him! In our lord\'s name!' : 'Then we take it off your corpse!'), 3);
  }

  /** The fight is over: who is left, and what follows. */
  private after(p: Party, b: { x: number; z: number }, d: number): void {
    const zone = this.deps.zone!;
    for (const m of [...this.able(p.members), ...this.able(p.robbers)]) {
      if (m.loose) continue;
      const a = zone.agent(m.id)!;
      m.x = a.x; m.z = a.z; m.yaw = a.yaw; m.v = 0;
      // a man knocked out of the saddle walks
      if (m.mounted && !a.draw.mount) m.mounted = false;
      zone.command(m.id, { kind: 'perform', anim: 'idle', seconds: 1e7 });
    }
    p.v = 0;
    if (p.aided) {
      p.aided = false;
      const left = this.guardsOf(p), me = this.me();
      if (!left.length) { if (!p.wagon) p.s = p.way.total; this.go(p, 'broken'); return; }
      if (me && !me.death && me.health.hp > 0.25 && d < 60) zone.say(left[0], left.length < p.members.filter((m) => m.guard).length ? 'It is done. We have a man to bury. Go with God.' : 'That is the last of them. Go with God, and keep off this road at night.', 5);
      this.go(p, 'travel');
      return;
    }
    // he got clear of them: whoever was after him has lost him
    if (d > 36 && this.me() && p.hunt) p.hunt = false;
    if (p.robbers.length) {
      if (this.able(p.robbers).length) {
        const me = this.me();
        // beaten, not talked out of it: they take what they came for
        if (p.kind === 'highwaymen' && me && me.health.hp < 0.35 && me.money > 0 && d < 30) {
          const took = Math.min(me.money, Math.max(p.demand, Math.round(me.money * 0.5)));
          me.money -= took;
          this.sim.state.touch(me);
          this.notify('loss', `They cut your purse as you lie there: ${formatMoney(took)} gone.`);
        }
        this.go(p, 'leaving');
        return;
      }
      p.robbers.length = 0;
      this.cleansed(p, d);
      if (p.kind === 'highwaymen') { p.s = p.way.total; this.go(p, 'broken'); return; }
      if (p.state === 'broken') return;
    }
    if (p.hunt && !this.guardsOf(p).length) { p.s = p.way.total; this.go(p, 'broken'); this.notify('gain', `Not one of ${p.label} will ride home.`); return; }
    if (p.kind === 'patrol' && !this.guardsOf(p).length) { p.s = p.way.total; this.go(p, 'broken'); this.sim.services.standing?.change(p.way.from, -10, 'you cut down their patrol', 0.6); return; }
    if (p.wronged && !this.guardsOf(p).length) this.breakUp(p, b); else this.go(p, 'travel');
  }

  /** Nobody is left to defend the wagon: the driver runs, the noble steps down and begs for his life. */
  private breakUp(p: Party, b: { x: number; z: number }): void {
    const zone = this.deps.zone!;
    this.go(p, 'broken');
    for (const m of p.members) {
      const q = this.sim.state.persons.get(m.id);
      if (!q || q.death || m.guard || m.loose) continue;
      m.box = false; m.loose = true;
      zone.command(m.id, { kind: 'flee', from: { x: b.x, z: b.z } });
    }
    const w = p.wagon;
    if (p.inside && w) {
      // by the hind wheel, out of the way of the door
      const x = w.x - Math.cos(w.yaw) * 2.3 - Math.sin(w.yaw) * 2.4, z = w.z + Math.sin(w.yaw) * 2.3 - Math.cos(w.yaw) * 2.4;
      zone.summon?.(p.inside, x, z, Math.atan2(b.x - x, b.z - z));
      zone.command(p.inside, { kind: 'perform', anim: 'kneel', seconds: 1e6 });
      zone.say(p.inside, 'Mercy! Take what you will, only let me live!', 6);
    }
    if (w) this.notify('quest', p.kind === 'noble' ? 'The guard is beaten. The carriage is yours to search (E beside it).' : 'The wagon stands unguarded. Search it (E beside it), or leave it be.');
  }

  /** The highwaymen are dead: the land is grateful, and so are those they had stopped. */
  private cleansed(p: Party, d: number): void {
    const me = this.me();
    if (!me || p.thanked || d > 120) return;
    p.thanked = true;
    const st = this.sim.services.standing;
    const near = this.sim.world.nearestSettlement(p.spot.x, p.spot.z);
    me.rep.valour = clamp(me.rep.valour + 2, -100, 100);
    if (p.kind !== 'ambush') { st?.change(near.id, 5, 'you rid the road of highwaymen', 0.7); return; }
    const left = this.able(p.members);
    if (!left.length) {
      this.notify('warn', 'The robbers are dead, but so are those they stopped. The wagon stands without a master.');
      st?.change(near.id, 3, 'you killed highwaymen', 0.6);
      this.go(p, 'broken');
      return;
    }
    const thanks = Math.round(p.coin * 0.45);
    me.money += thanks;
    this.sim.state.touch(me);
    this.deps.zone?.say(left[0].id, 'God bless you! We were dead men. Take this, and welcome.', 6);
    this.notify('gain', `${fullName(this.sim.state.persons.get(left[0].id)!)} gives you ${formatMoney(thanks)} for your help.`);
    st?.change(p.way.from, 9, 'you saved their traders from highwaymen', 0.5);
    if (p.way.to !== p.way.from) st?.change(p.way.to, 4, 'the wagon came safe to them', 0.3);
  }

  // ---------------------------------------------------------------------------------------------
  // bodies
  // ---------------------------------------------------------------------------------------------

  /** Keeps to a moving place in the line: quicker when behind it, never sliding sideways at a standstill. */
  private slot(m: Member, x: number, z: number, yaw: number, pace: number, dt: number): void {
    const dx = x - m.x, dz = z - m.z;
    const off = Math.hypot(dx, dz);
    if (off > 60) { m.x = x; m.z = z; m.yaw = yaw; m.v = pace; return; }
    if (off < 0.35 && pace < 0.05) { m.v = 0; m.yaw = turnTowards(m.yaw, yaw, 1.6 * dt); return; }
    const v = clamp(off > 0.35 ? pace + (off - 0.35) * 1.1 : pace, 0, m.mounted ? 8 : 3.6);
    m.v = Math.max(0, m.v + clamp(v - m.v, -6 * dt, 3.4 * dt));
    const step = Math.min(off, m.v * dt);
    if (off > 1e-4) { m.x += (dx / off) * step; m.z += (dz / off) * step; }
    m.yaw = turnTowards(m.yaw, off > 1.2 ? Math.atan2(dx, dz) : yaw, (m.mounted ? 2.2 : 4) * dt);
  }

  private walkTo(m: Member, x: number, z: number, top: number, dt: number): void {
    m.yaw = turnTowards(m.yaw, Math.atan2(x - m.x, z - m.z), (m.mounted ? 2.4 : 5) * dt);
    m.v = Math.max(0, m.v + clamp(top - m.v, -6 * dt, 4 * dt));
    const nx = m.x + Math.sin(m.yaw) * m.v * dt, nz = m.z + Math.cos(m.yaw) * m.v * dt;
    const nav = this.deps.zone?.nav;
    if (!nav || nav.walkable(nx, nz)) { m.x = nx; m.z = nz; } else m.yaw += 1.4 * dt;
  }

  private face(m: Member, b: { x: number; z: number }, dt: number): void {
    m.v = 0;
    m.yaw = turnTowards(m.yaw, Math.atan2(b.x - m.x, b.z - m.z), 3 * dt);
  }

  private write(m: Member, dt: number): void {
    const zone = this.deps.zone;
    const a = zone?.agent(m.id) as (ZoneAgent & { dx?: number; dz?: number; dy?: number }) | null | undefined;
    if (!a || m.loose || this.combat()?.isFighting(m.id)) return;
    const jump = dt === 0 || Math.hypot(m.x - a.x, m.z - a.z) > 1.5;
    a.x = m.x; a.z = m.z; a.yaw = m.yaw; a.speed = m.v;
    a.y = m.box ? m.boxY : zone!.nav.groundY(m.x, m.z);
    a.dx = jump ? 0 : Math.sin(m.yaw) * m.v * dt; a.dz = jump ? 0 : Math.cos(m.yaw) * m.v * dt; a.dy = 0;
    m.clock += dt;
    const d = a.draw;
    d.animTime = m.clock;
    d.mainHand = m.main; d.offHand = m.off;
    if (m.box) { d.anim = 'sit'; d.seatHeight = 0.48; d.moveSpeed = 0; d.mount = undefined; return; }
    d.seatHeight = undefined;
    d.moveSpeed = m.v;
    if (m.mounted) {
      const c = rideClips(m.v);
      d.anim = c.rider;
      const mt = d.mount ?? (d.mount = { coat: m.coat, anim: c.horse, animTime: m.clock });
      mt.anim = c.horse; mt.animTime = m.clock;
    } else { d.mount = undefined; d.anim = m.v < 0.12 ? 'idle' : m.v < 2 ? 'walk' : 'run'; }
  }

  /** The wagon (or coach) and the horses that draw it, along the road; the one on the box goes with it. */
  private moveWagon(p: Party, dt: number): void {
    const w = p.wagon;
    if (!w) return;
    const zone = this.deps.zone;
    const gy = (x: number, z: number): number => zone?.nav.groundY(x, z) ?? this.sim.world.heightAt(x, z);
    const back = sample(p.way, p.s - 1.4, 0, this.tmp);
    const bx = back.x, bz = back.z;
    const fore = sample(p.way, p.s + 1.4, 0, this.tmp);
    const x = (bx + fore.x) / 2, z = (bz + fore.z) / 2;
    const y0 = gy(bx, bz), y1 = gy(fore.x, fore.z);
    w.dx = dt > 0 ? x - w.x : 0; w.dz = dt > 0 ? z - w.z : 0;
    w.x = x; w.z = z; w.yaw = Math.atan2(fore.x - bx, fore.z - bz);
    w.y = (y0 + y1) / 2 + 0.02;
    w.pitch = Math.atan2(y1 - y0, 2.8);
    w.roll += (p.v * dt) / 0.62;
    const lead = w.kind === 'coach' ? 4.5 : 4;
    p.horses.forEach((h, i) => {
      const q = sample(p.way, p.s + lead, p.horses.length === 1 ? 0 : i ? 0.62 : -0.62, this.tmp);
      h.x = q.x; h.z = q.z; h.y = gy(q.x, q.z); h.yaw = q.yaw;
      h.animTime += dt; h.moveSpeed = p.v;
      h.anim = p.v < 0.12 ? 'idle' : p.v < 2.6 ? 'walk' : 'trot';
    });
    for (const m of p.members) {
      if (!m.box) continue;
      m.x = w.x + Math.sin(w.yaw) * m.along - Math.cos(w.yaw) * m.side; m.z = w.z + Math.cos(w.yaw) * m.along + Math.sin(w.yaw) * m.side; m.yaw = w.yaw; m.v = p.v;
      m.boxY = w.y + (w.kind === 'coach' ? COACH_BOX_Y : WAGON_BOX_Y) + Math.sin(w.pitch) * m.along;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // taking leave
  // ---------------------------------------------------------------------------------------------

  private forget(id: PersonId): void {
    this.deps.zone?.dismiss?.(id);
    const p = this.sim.state.persons.get(id);
    if (p && !p.death && !p.flags.captive && !this.combat()?.isFighting(id)) this.sim.state.forgetPerson(p);
  }
  private sendOff(m: Member): void { this.forget(m.id); }

  private dissolve(p: Party): void {
    const combat = this.combat();
    const f = [...p.members, ...p.robbers].map((m) => combat?.fightOf?.(m.id) ?? 0).find((x) => x > 0);
    if (f) combat?.disperse?.(f);
    for (const m of [...p.members, ...p.robbers]) this.sendOff(m);
    if (p.inside) this.forget(p.inside);
    if (this.asked === p) this.asked = null;
    this.rev++;
  }

  clear(): void { for (const p of this.parties.splice(0)) this.dissolve(p); }

  // ---------------------------------------------------------------------------------------------
  // what the player does
  // ---------------------------------------------------------------------------------------------

  partyOf(id: PersonId): Party | null { return this.parties.find((p) => p.inside === id || p.members.some((m) => m.id === id) || p.robbers.some((m) => m.id === id)) ?? null; }
  wagonOf(id: number): Party | null { return this.parties.find((p) => p.wagon && WAGON_ID + p.id === id) ?? null; }
  wagonId(p: Party): number { return WAGON_ID + p.id; }
  /** The other half of the driver's bench. */
  seatOn(id: number): { x: number; y: number; z: number; yaw: number; speed: number } | null {
    const p = this.parties.find((q) => q.id === id), w = p?.wagon;
    if (!p || !w) return null;
    const a = 1.42, s = -0.36;
    return { x: w.x + Math.sin(w.yaw) * a - Math.cos(w.yaw) * s, z: w.z + Math.cos(w.yaw) * a + Math.sin(w.yaw) * s, y: w.y + (w.kind === 'coach' ? COACH_BOX_Y : WAGON_BOX_Y) + Math.sin(w.pitch) * a, yaw: w.yaw, speed: p.v };
  }
  guardsOf(p: Party): PersonId[] { return this.able(p.members.filter((m) => m.guard && !m.loose)).map((m) => m.id); }

  /** The player lays hands on the wagon: its guards draw on him; with none left he takes what is in it. */
  rob(p: Party): { ok: boolean; message: string; done: boolean; gains?: ActionGain[] } {
    const me = this.me();
    if (!me) return { ok: false, message: 'Nobody there.', done: false };
    const guards = this.guardsOf(p);
    const standing = this.sim.services.standing;
    if (guards.length && !p.robbed) {
      p.wronged = true;
      const men = p.members.filter((m) => guards.includes(m.id));
      const id = this.combat()?.engage(
        [{ faction: 'player', people: [me.id] }, { faction: 'defenders', people: guards, mounted: men.filter((m) => m.mounted).map((m) => m.id) }],
        { at: { x: p.spot.x, z: p.spot.z }, reason: 'assault', yieldAllowed: false }) ?? 0;
      if (id) { p.fight = id; this.go(p, 'fight'); this.deps.zone?.say(guards[0], 'Thief! Cut him down!', 3); }
      standing?.change(p.way.from, p.kind === 'noble' ? -10 : -6, 'you drew on their travellers');
      return { ok: true, message: 'The guards are on you!', done: false };
    }
    if (p.robbed) return { ok: false, message: 'There is nothing left in it.', done: false };
    p.robbed = true;
    const masterless = p.kind === 'ambush' && p.thanked;
    // the strongbox, the load, what the travellers had with them for the road, and what lies under the seat
    const rng = this.rng(), noble = p.kind === 'noble';
    me.money += p.coin;
    const got = [formatMoney(p.coin)];
    const gains: ActionGain[] = [{ label: 'Coins', amount: coinsOf(p.coin) }];
    const take = (good: string, n: number): void => {
      if (n <= 0) return;
      const key = itemKey(good);
      me.inventory[key] = (me.inventory[key] ?? 0) + n;
      gains.push({ label: GOODS[good]?.name ?? good, amount: n, ref: key });
      got.push(`${n} ${CARGO.find((c) => c.good === good)?.name ?? GOODS[good]?.name.toLowerCase() ?? good}`);
    };
    for (const g of p.goods) take(g.good, g.n);
    if (noble) { take('cloth', rng.int(2, 5)); take('salve', rng.int(1, 2)); take('honey', rng.int(1, 3)); take('bandage', rng.int(1, 3)); }
    else { take('bread', rng.int(2, 5)); take('ale', rng.int(1, 3)); take('bandage', rng.int(0, 2)); take('torch', rng.int(1, 3)); }
    this.sim.state.touch(me);
    // a carriage never goes without a chest of something worth guarding, a wagon seldom
    const hero = this.sim.services.hero;
    const pieces = noble ? [...(hero?.loot?.('chest', p.level + 1, 'From the carriage') ?? []), ...(hero?.loot?.('elite', p.level + 2, 'From the carriage') ?? [])] : hero?.loot?.('chest', p.level, 'From the wagon') ?? [];
    for (const name of pieces) { got.push(name); gains.push({ label: name, amount: 1 }); }
    // who is left to tell of it? (the dead tell nothing, though a missing carriage is asked after)
    const told = [...p.members.map((m) => m.id), ...(p.inside ? [p.inside] : [])].some((id) => { const q = this.sim.state.persons.get(id); return !!q && !q.death; });
    const base = (p.kind === 'noble' ? -26 : -14) * (told ? 1 : 0.5) * (masterless ? 0.4 : 1);
    standing?.change(p.way.from, Math.round(base), told ? `you robbed ${p.kind === 'noble' ? 'a carriage' : 'a wagon'} of theirs` : 'one of theirs never came home', 0.5);
    if (told && p.way.to !== p.way.from && !p.tale) standing?.change(p.way.to, Math.round(base / 3), 'they waited for it in vain', 0.3);
    me.rep.honour = clamp(me.rep.honour - (p.kind === 'noble' ? 10 : 6), -100, 100);
    this.rev++;
    return { ok: true, message: `You take ${got.join(', ')}.`, done: true, gains };
  }

  // ---------------------------------------------------------------------------------------------
  // the question put to the player
  // ---------------------------------------------------------------------------------------------

  meeting(): Meeting | null {
    const p = this.asked;
    const me = this.me();
    if (!p || !me || p.state !== 'demand') return null;
    if (p.kind === 'patrol') return questionOf(this.sim, this.asker(p));
    const n = this.able(p.robbers).length;
    const feared = this.heroLevel() >= p.level + 3 || me.rep.valour >= 45;
    const pay = Math.min(me.money, p.demand);
    return {
      key: `road${p.id}`, title: 'Highwaymen', who: n === 1 ? 'One man bars the road' : `${n} men bar the road`, icon: 'swords', line: 'Stand and deliver! Your purse or your life.',
      options: [
        { id: 'fight', label: 'Draw your sword', detail: `${n} against you. Beat them and the road is safe again, and the land grateful.`, enabled: true, tone: 'danger' },
        { id: 'pay', label: pay > 0 ? `Throw them ${formatMoney(pay)}` : 'Show them your empty purse', detail: 'They take it and go.', enabled: true },
        away(this.deps.player?.pace?.().mounted ?? false),
        { id: 'scare', label: 'Stare them down', detail: feared ? 'They have heard of you. One is already backing away.' : 'They do not know you. It may go badly.', enabled: true },
      ],
    };
  }

  answer(id: string): { ok: boolean; message: string } {
    const p = this.asked;
    const me = this.me();
    if (!p || !me || p.state !== 'demand') return { ok: false, message: 'They are gone.' };
    if (p.kind === 'patrol') {
      const v = judge(this.sim, this.asker(p), id, this.rng().next());
      if (p.members[0] && v.say) this.deps.zone?.say(p.members[0].id, v.say, 4);
      if (v.end === 'ask') return { ok: v.ok, message: v.message };
      this.asked = null;
      if (v.end === 'fight') this.attack(p); else this.go(p, 'travel');
      return { ok: v.ok, message: v.message };
    }
    const lead = p.robbers[0]?.id ?? 0;
    if (id === 'pay') {
      const pay = Math.min(me.money, p.demand);
      me.money -= pay;
      this.sim.state.touch(me);
      this.asked = null;
      this.deps.zone?.say(lead, 'A pleasure. Good day to you!', 3);
      this.go(p, 'leaving');
      return { ok: true, message: pay > 0 ? `You hand over ${formatMoney(pay)}.` : 'They have wasted their time on you.' };
    }
    if (id === 'scare') {
      const odds = clamp(0.18 + (this.heroLevel() - p.level) * 0.12 + me.rep.valour / 160 + (me.trained.cha - 10) * 0.03, 0.08, 0.92);
      if (this.rng().chance(odds)) {
        this.asked = null;
        this.deps.zone?.say(lead, 'Not this one, lads. Away!', 3);
        this.go(p, 'leaving');
        this.sim.services.standing?.change(this.sim.world.nearestSettlement(p.spot.x, p.spot.z).id, 2, 'highwaymen ran from you', 0.6);
        return { ok: true, message: 'They look at one another, and go.' };
      }
      this.attack(p);
      return { ok: true, message: 'They laugh, and come at you.' };
    }
    if (id === 'ride') {
      this.deps.player?.breakAway?.();
      this.attack(p, 'After him! Do not let him go!');
      return { ok: true, message: this.deps.player?.pace?.().mounted ? 'You put your heels in.' : 'You take to your heels.' };
    }
    this.attack(p);
    return { ok: true, message: 'You draw.' };
  }

  // ---------------------------------------------------------------------------------------------
  // the view
  // ---------------------------------------------------------------------------------------------

  private alpha(): number { return this.sim.clock.paused ? 0 : clamp((this.sim as { stepFraction?: number }).stepFraction ?? 0, 0, 1); }

  private wrecked: SiegeWorkDrawItem | null = null;
  /** A wagon on its back beside the road. */
  wreck(at: { x: number; z: number } | null): void {
    if (!at) { this.wrecked = null; return; }
    if (this.wrecked && this.wrecked.x === at.x + 2.6 && this.wrecked.z === at.z) return;
    const x = at.x + 2.6, z = at.z;
    // upside down its bed is at the top: the floor of it stands a wagon's height off the grass
    this.wrecked = { id: WAGON_ID - 1, kind: 'wagon', x, y: (this.deps.zone?.nav.groundY(x, z) ?? this.sim.world.heightAt(x, z)) + 1.35, z, yaw: 0.7, pitch: Math.PI - 0.12, roll: 0.4, variant: 2 };
  }

  wagons(): readonly SiegeWorkDrawItem[] {
    const out = this.works;
    out.length = 0;
    if (this.wrecked) out.push(this.wrecked);
    const k = this.alpha();
    for (const p of this.parties) {
      const w = p.wagon;
      if (w) out.push({ id: WAGON_ID + p.id, kind: w.kind, x: w.x + w.dx * k, y: w.y, z: w.z + w.dz * k, yaw: w.yaw, pitch: -w.pitch, roll: w.roll, variant: hash3(p.way.from, 3) % 6 });
    }
    return out;
  }

  teams(): readonly AnimalDrawItem[] {
    const out = this.beasts;
    out.length = 0;
    const k = this.alpha();
    for (const p of this.parties) {
      const w = p.wagon;
      if (w) for (const h of p.horses) out.push(k > 0 ? { ...h, x: h.x + w.dx * k, z: h.z + w.dz * k } : h);
    }
    return out;
  }
}
