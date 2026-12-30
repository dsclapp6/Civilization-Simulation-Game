// The arena: every fighter in every fight near the player, stepped at 20 Hz after the zone. Positions here are
// authoritative while a fight lasts; the zone's agents and beasts are puppets the arena writes every step
// (the zone is told to leave them alone with an idle order). Without a zone the same fight runs on its own,
// which is how headless runs and the tests exercise it.
import { CHAIN, formOf, nextMove, styleOf, type Move, type Style, type Throw } from './styles';
import type { MoveResult, NavApi, ZoneAgent, ZoneAnimal, ZoneApi } from '../agents/types';
import type { AnimalKind } from '../core/domain';
import { angleDiff, clamp, dist, hash3, yawTo, type P2 } from '../core/math';
import { RIDER_COATS } from '../agents/pace';
import type { Rng } from '../core/rng';
import type { AnimalDrawItem, AnimState, CharacterDrawItem, FloatText, HeldItem, SiegeWorkDrawItem } from '../core/view';
import type { SimContext } from '../sim/context';
import type { EconomyApi } from '../sim/economy/types';
import type { SimEvents } from '../sim/events';
import { skillOf } from '../sim/skills';
import { SPLIT, shieldState } from '../sim/shield';
import type { SocialApi } from '../sim/social/types';
import { ageYears, fullName, type Person, type PersonId } from '../sim/state';
import type { BattleGroupView, FightIntent, FightResult, FightSide, GroupKey, GroupOrder } from '../sim/wave3';
import type { SiegeStatus, WarEngageOpts } from '../sim/military/war';
import { think } from './ai';
import { commanderStep } from './commander';
import { FieldGround } from './engines';
import { FightCommand } from './command';
import { SiegeScene } from './scene';
import { BEASTS, BEAST_KEY_BASE, Fighter, R, S, normAngle, turnTo, type Line } from './fighter';
import { FxQueue } from './fx';
import { tickHeroic } from './heroic';
import { gearOf, type Gear, type GearEnv } from './gear';
import { Projectiles } from './projectiles';
import { CHARGE_SHOCK_LANCE, SADDLE, applyBlow, baseDamage, impact, meleeAccuracy, releaseShot, type Blow } from './strike';

/** A couched lance at this pace (m/s, a full gallop) deals its whole shock; slower, less. */
const LANCE_FULL_SPEED = 9.5;
import { beatenOff, checkHold, type Hold } from './hold';
import { feed, freshMen, LONGER, LONGEST, waitingOf, type FreshMen } from './reserves';
import { ARMOUR, RANGED, SHIELDS, WEAPONS, couchWeight, couchable, type ArmourDef, type AttackKey } from './weapons';
import { LOCATION_NAMES, POINTS, WoundBook, maxHpOf, shapeWound } from './wounds';
import type { HitLocation } from '../sim/wave3';

export interface FightSideState { faction: string; members: Fighter[] }

const NO_GROUPS: readonly BattleGroupView[] = [];
const NO_WORKS: readonly SiegeWorkDrawItem[] = [];

export interface Fight {
  id: number;
  sides: FightSideState[];
  at: P2;
  yieldAllowed: boolean;
  reason: string;
  t: number;
  /** Seconds since anything was struck or shot. */
  quiet: number;
  ended: boolean;
  startDay: number;
  /** The player is one of the fighters. */
  playerIn: boolean;
  /** Fought inside a building. */
  indoors?: boolean;
  check: number;
  /** Troop groups and orders (battles and storms); absent in a brawl, where every man is his own master. */
  cmd?: FightCommand;
  /** The storm: walls, gate, ram, ladders and the men on the wall stations; absent in the open field. */
  scene?: SiegeScene;
  /** The two generals' plans in the open field, by side (tactics.ts). */
  plans?: import('./tactics').SidePlan[];
  /** Throwing engines brought to a battle in the open (engines.ts `FieldGround`). */
  field?: FieldGround;
  /** A place is being fought for: when it is taken (hold.ts). */
  hold?: Hold;
  /** The rest of both hosts, who come up as men fall (reserves.ts). */
  fresh?: FreshMen;
  /** 'subdue': the side `subdueSide` strikes to wound and takes the downed and the yielding alive (a patrol taking a trespasser). */
  intent: FightIntent;
  subdueSide: number;
  /** Seconds to the next think of the AI commander. */
  cmdT: number;
  /** Longest this fight may last (s), and how long it may go on with nothing struck or shot. */
  maxSeconds: number;
  quietEnd: number;
  /** Seconds at the start in which those against the player only draw and square up (a quarrel sprung on him). */
  beat: number;
  /** Seconds the player has been clear of every one of them (he rode off, or ran): soon they give him up. */
  clear: number;
}

/** Everything the arena needs from the rest of the game; all of it optional except the simulation context. */
export interface ArenaEnv {
  ctx: SimContext;
  book: WoundBook;
  zone: ZoneApi | undefined;
  economy: EconomyApi | undefined;
  social: SocialApi | undefined;
  gearEnv: GearEnv;
  fx: FxQueue;
  proj: Projectiles;
  /** The player's body, if the player module is installed. */
  playerBody(): { x: number; y: number; z: number; yaw: number; walk?: boolean } | null;
  /** How the horse under him looks. */
  playerMount?(): { coat: number; barding?: number; plate?: boolean; mail?: boolean } | null;
  notify(kind: SimEvents['notify']['kind'], text: string, person?: PersonId): void;
  /** Wind at the player (m/s). */
  wind(): { x: number; z: number };
  /** The hostile-near flag / action time follow the fights. */
  fightsChanged(): void;
  onKill?(killer: Fighter | null, victim: Fighter): void;
  /** A fight is over (before listeners hear of it): consequences for the player, crimes, rewards. */
  fightEnded?(fight: Fight, result: FightResult): void;
  /** The player's blow met nobody of his fight: whoever else stands in its path (freestrike.ts). */
  strikeFree?(f: Fighter, reach: number, yaw: number, arc: number, dmg: number): Fighter | true | null;
  /** It met nobody at all: a thing that stands to be hit (dummies.ts)? */
  strikeThing?(f: Fighter, reach: number, yaw: number, arc: number): boolean;
  /** An arrow met a beast outside any fight, or a person who was only standing by. */
  shotBeast?(an: ZoneAnimal, dmg: number, shooter: Fighter | null, fromX: number, fromZ: number): void;
  shotBystander?(person: PersonId, shooter: Fighter): void;
  /** The player's blow or arrow found a body. */
  playerHit?(f: Fighter, victim: Fighter, ranged: boolean, killed: boolean): void;
  /** What a blow of the player's met: his weapon is the worse for it (sim/hero/wear.ts). */
  struck?(met: 'flesh' | 'mail' | 'guard'): void;
  /** A fire an archer may light his arrows at (sim/flames.ts). */
  fireNear?(x: number, z: number, range: number): { x: number; z: number } | null;
  /** The player looses: is this arrow one of those he lit? (It is counted off.) */
  burning?(): boolean;
  /** A burning arrow has come down at a point, loosed by this man (0: nobody known). */
  fireLands?(x: number, z: number, by: number, storm: boolean): void;
  /** Men of a storming host with fire in their hands stand by a point: what is there to burn? True when something caught. */
  torchAt?(x: number, z: number): boolean;
}

export interface KitOverride { weapon?: string; shield?: string | null; ranged?: string | null; armour?: string[] }
export interface Corpse { draw: CharacterDrawItem; until: number; born: number; person: PersonId; /** On his way out of a saddle. */ spill?: Spill; x?: number; y?: number; z?: number }
export interface BeastCorpse { draw: AnimalDrawItem; until: number; /** When she went down (a horse killed under her rider collapses before one's eyes). */ born?: number }
/** A body on its way from the saddle to the ground (docs/HERO.md §Out of the saddle): from where, how high, since when and for how long. */
export interface Spill { x: number; z: number; h: number; at: number; dur: number; lift: number }
/** A horse whose rider is gone: she shies, bolts, and stands about where she comes to rest. */
interface Loose { draw: AnimalDrawItem; born: number; yaw: number; speed: number }
const LOOSE_SECONDS = 150;

/** Where a spilled body is `t` seconds after it left the saddle: how much of the way is still before it (1 → 0), and its height. */
export function spillAt(s: Spill, now: number): { k: number; y: number } | null {
  const u = (now - s.at) / s.dur;
  return u >= 1 || u < 0 ? null : { k: 1 - u, y: s.h * (1 - u * u) + s.lift * 4 * u * (1 - u) };
}

/** Edge-to-edge distance between two fighters. */
export function gap(a: Fighter, b: Fighter): number {
  return Math.max(0, Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius);
}

const FLEE_GONE = 55;
/** Animations a man in the idle state may keep: the walk, the guard, a kneel, and the jobs of a storm. */
const KEEP_ANIM: ReadonlySet<string> = new Set(['idle', 'walk', 'run', 'block', 'kneel', 'climb', 'push', 'carry_walk', 'work_lift', 'ride_idle', 'ride_walk', 'ride_trot', 'ride_gallop', 'ride_charge']);
const FIGHT_QUIET_END = 45;
const MAX_FIGHT_SECONDS = 600;
/** A storm has an approach to walk, a ram to push and a gate to break: it is given longer. */
const STORM_QUIET_END = 120;
const MAX_STORM_SECONDS = 900;
const DISPERSE_RADIUS = 170;
/** So far from the nearest of them (m), and for so long (s), the player has got away and the fight is over for him. */
export const CLEAR_AWAY = 45;
const CLEAR_FOR = 1.4;
/** Fights nobody simply rides away from: single combat, and the field (which has its own ways of leaving it). */
const STAND = new Set(['duel', 'bout', 'battle', 'storm']);
const CORPSE_SECONDS = 260;
/** Bodies that lie on the ground at once, at most. */
const MOST_CORPSES = 130;
/** A carcass lies longer, so there is time to come back for the meat; its draw item's id is the beast's id above this. */
const BEAST_CORPSE_SECONDS = 420;
export const BEAST_CORPSE_BASE = 30_000_000;

interface BodyExtras { dx: number; dz: number; dy: number }
interface BeastBody { x: number; z: number; y: number; yaw: number; dx: number; dz: number; dy: number; dead?: boolean }

const NO_NUMBERS: readonly FloatText[] = [];

export class Arena {
  readonly fighters: Fighter[] = [];
  readonly byKey = new Map<number, Fighter>();
  readonly fights = new Map<number, Fight>();
  readonly corpses: Corpse[] = [];
  readonly beastCorpses: BeastCorpse[] = [];
  private readonly loose: Loose[] = [];
  private readonly beastView: AnimalDrawItem[] = [];
  readonly endListeners: Array<(r: FightResult) => void> = [];
  nextFight = 1;
  time = 0;
  private stepNo = 0;
  player: Fighter | null = null;
  lastResult: FightResult | null = null;
  private readonly mr: MoveResult = { x: 0, z: 0, blocked: false, wading: false };
  private readonly tmpP: P2 = { x: 0, z: 0 };
  private readonly beasts = new Map<number, ZoneAnimal>();
  private readonly corpseView: CharacterDrawItem[] = [];
  private checkT = 0;

  constructor(readonly env: ArenaEnv) {}

  get rng(): Rng { return this.env.ctx.rng('combat'); }
  get nav(): NavApi | null { return this.env.zone ? this.env.zone.nav : null; }
  get absDay(): number { return this.env.ctx.absDay; }

  groundY(x: number, z: number): number {
    const nav = this.nav;
    return nav ? nav.groundY(x, z) : this.env.ctx.world.heightAt(x, z);
  }

  // ---------------------------------------------------------------------------------------------
  // Fighters
  // ---------------------------------------------------------------------------------------------

  private readonly kitOverrides = new Map<PersonId, KitOverride>();

  /** Replaces what a person carries into fights (tests, screenshots, scripted scenes). */
  setKitOverride(person: PersonId, kit: KitOverride): void {
    this.kitOverrides.set(person, kit);
    const f = this.byKey.get(person);
    if (f?.person) { f.gear = this.gearFor(f.person); f.shotsLeft = f.gear.ammo; }
  }

  gearFor(p: Person): Gear {
    const g = this.gearWith(p);
    // the player's shield, split and not mended yet, stays on his back (sim/shield.ts)
    if (g.shield && p.id === this.env.ctx.state.run.playerId && shieldState(this.env.ctx.state, p.id, g.shieldKey) <= SPLIT) {
      g.worn = Math.max(0, g.worn - g.shield.weight);
      g.shield = null;
    }
    // a torch in his off hand: the shield is slung on his back, where it weighs as much and stops nothing
    if (p.id === this.env.ctx.state.run.playerId && g.weapon.hands === 1 && this.env.ctx.services?.hero?.torchLit?.()) { g.shield = null; g.torch = true; }
    return g;
  }

  private gearWith(p: Person): Gear {
    const g = gearOf(this.env.gearEnv, p);
    // the hero's gear (sim/hero) stands for a kit of the combat tables: his sword, shield, bow and armour
    const k = this.kitOverrides.get(p.id) ?? p.might?.kit;
    if (!k) return g;
    if (p.might?.kit && !this.kitOverrides.has(p.id)) {
      const q = Math.max(0, Math.min(4, Math.round(p.might.kitQ ?? 1))) as 0 | 1 | 2 | 3 | 4;
      g.weaponQ = q; g.shieldQ = q; g.rangedQ = q;
    }
    if (k.weapon !== undefined) g.weapon = WEAPONS[k.weapon] ?? g.weapon;
    if (k.shield !== undefined) g.shield = k.shield ? SHIELDS[k.shield] ?? null : null;
    if (k.ranged !== undefined) { g.ranged = k.ranged ? RANGED[k.ranged] ?? null : null; g.rangedMain = !!g.ranged; g.ammo = g.ranged ? Math.max(g.ammo, 30) : 0; }
    if (k.armour) { g.armour = k.armour.map((id) => ARMOUR[id]).filter((d): d is ArmourDef => !!d).map((def) => ({ def, quality: (p.might?.kit === k ? g.weaponQ : 1) })); }
    g.worn = g.armour.reduce((s, x) => s + x.def.weight, 0) + (g.shield?.weight ?? 0);
    return g;
  }

  private readonly numbers: FloatText[] = [];
  /** A blow's cost in health, to be drawn where it fell. */
  number(v: Fighter, n: number, tone: 'blow' | 'crit' | 'hurt'): void {
    if (this.numbers.length < 24) this.numbers.push({ x: v.x + (this.numbers.length % 3 - 1) * 0.15, y: v.y + v.height + 0.1, z: v.z, text: String(n), tone });
  }
  show(x: number, y: number, z: number, n: number, tone: 'blow' | 'crit' | 'hurt'): void { if (this.numbers.length < 24) this.numbers.push({ x, y, z, text: String(n), tone }); }
  drainNumbers(): readonly FloatText[] { return this.numbers.length ? this.numbers.splice(0) : NO_NUMBERS; }

  makePerson(p: Person): Fighter {
    const env = this.env;
    // everyone the hero meets has a level: the danger of where they live and their trade (sim/hero), fixed once
    if (p.lvl === undefined && !p.might && !p.flags.player) {
      const l = env.ctx.services?.hero?.levelFor(p.id) ?? 0;
      if (l > 0) { p.lvl = l; env.ctx.state.touch(p); }
    }
    const gear: Gear = this.gearFor(p);
    const f = new Fighter({ person: p, gear });
    const look = env.gearEnv.appearance.get(env.ctx.state, p, this.absDay).look;
    const age = ageYears(p, this.absDay);
    f.height = clamp(look.height, 1.0, 2.0);
    f.radius = age < 12 ? 0.24 : 0.32;
    this.refreshStats(f);
    f.stamina = f.staminaMax;
    f.moraleBase = this.baseMorale(p, gear);
    f.morale = f.moraleBase;
    f.aggression = clamp(0.55 + 0.03 * (f.melee - 3) + (p.traits.includes('hot_tempered') ? 0.18 : 0) + (p.traits.includes('brave') ? 0.1 : 0)
      - (p.traits.includes('craven') ? 0.25 : 0) + (p.rankTier >= 5 ? 0.08 : 0), 0.25, 1.1);
    f.strafe = hash3(p.id, 3) % 2 === 0 ? 1 : -1;
    f.preferRanged = !!gear.ranged && gear.ammo > 0 && (gear.rangedMain || p.career === 'archer' || p.career === 'crossbowman' || gear.weapon === WEAPONS.fists);
    f.shotsLeft = gear.ammo;
    return f;
  }

  makeBeast(an: ZoneAnimal): Fighter | null {
    const info = BEASTS[an.kind];
    if (!info) return null;
    const gear: Gear = { weapon: WEAPONS[info.weapon], weaponQ: 1, shield: null, shieldQ: 1, shieldKey: '', ranged: null, rangedQ: 1, armour: [], ammo: 0, ammoKey: null, worn: 0, rangedMain: false };
    const f = new Fighter({ animalId: an.id, animalKind: an.kind, gear });
    f.radius = info.radius;
    f.height = info.height;
    // a beast of a wild far country is as much harder as the men there (hero/might.ts's numbers)
    const lvl = Math.max(1, an.level ?? 1);
    f.beastMax = info.hp * POINTS * (0.9 + 0.2 * ((hash3(an.id, 5) % 100) / 100)) * (1 + 0.075 * (lvl - 1));
    f.beastDmg = 1 + 0.055 * (lvl - 1);
    f.beastHp = f.beastMax;
    f.str = 10; f.agi = 11; f.end = 10; f.melee = 4; f.per = 12;
    f.staminaMax = 120; f.stamina = 120;
    f.moraleBase = info.courage + ((hash3(an.id, 9) % 20) - 10) + Math.min(20, lvl - 1);
    f.morale = f.moraleBase;
    f.aggression = 0.8;
    f.strafe = hash3(an.id, 3) % 2 === 0 ? 1 : -1;
    return f;
  }

  refreshStats(f: Fighter): void {
    const p = f.person;
    if (!p) return;
    f.str = p.trained.str; f.agi = p.trained.agi; f.end = p.trained.end; f.per = p.trained.per;
    f.melee = skillOf(p, 'melee');
    f.archery = skillOf(p, 'archery');
    f.maxHp = maxHpOf(p);
    f.staminaMax = Math.round((30 + 7 * p.trained.end) * (p.might?.stamina ?? 1));
  }

  private baseMorale(p: Person, gear: Gear): number {
    let m = 52 + 2.2 * (p.trained.cha - 10) + 1.5 * (p.trained.end - 10);
    if (p.traits.includes('brave')) m += 24;
    if (p.traits.includes('craven')) m -= 26;
    m += 3 * Math.min(8, skillOf(p, 'melee'));
    m += gear.armour.length > 0 ? 6 : 0;
    if (p.rankTier >= 5) m += 12;
    if (p.career === 'outlaw') m -= 6;
    return clamp(m, 15, 98);
  }

  // ---------------------------------------------------------------------------------------------
  // Starting and ending fights
  // ---------------------------------------------------------------------------------------------

  /** A fighter by person id, or the player's. */
  fighterOf(person: PersonId): Fighter | undefined { return this.byKey.get(person); }

  inFight(person: PersonId): boolean {
    const f = this.byKey.get(person);
    return !!f && f.fight !== 0 && !f.gone;
  }

  engage(sides: FightSide[], opts: WarEngageOpts = {}): number {
    const env = this.env;
    const fight: Fight = {
      id: this.nextFight++, sides: [], at: opts.at ?? this.focus(), yieldAllowed: opts.yieldAllowed ?? true,
      reason: opts.reason ?? 'fight', t: 0, quiet: 0, ended: false, startDay: this.absDay, playerIn: false, check: 0,
      intent: opts.intent ?? 'kill', subdueSide: -1, cmdT: 0,
      maxSeconds: opts.siege ? MAX_STORM_SECONDS : MAX_FIGHT_SECONDS, quietEnd: opts.siege ? STORM_QUIET_END : FIGHT_QUIET_END, beat: 0, clear: 0,
    };
    const created: Fighter[] = [];
    sides.forEach((s, si) => {
      const side: FightSideState = { faction: s.faction, members: [] };
      fight.sides.push(side);
      for (const pid of s.people) {
        const p = env.ctx.state.persons.get(pid);
        if (!p || p.death) continue;
        let f = this.byKey.get(pid);
        // the player's body is the controller's: the port's fighter is the one that fights
        if (!f && pid === env.ctx.state.run.playerId && env.playerBody()) f = this.ensurePlayer(pid) ?? undefined;
        if (f && f.fight !== 0 && !f.gone) continue; // already fighting somewhere else
        if (!f) {
          f = this.makePerson(p);
          this.addFighter(f);
          created.push(f);
        } else this.refreshStats(f);
        f.side = si; f.fight = fight.id; f.faction = s.faction;
        side.members.push(f);
        if (f.isPlayer) fight.playerIn = true;
        else if (s.mounted?.includes(pid)) this.mountUp(f);
      }
      for (const aid of s.animals ?? []) {
        const an = env.zone?.animals().find((a) => a.id === aid);
        if (!an) continue;
        const key = BEAST_KEY_BASE + aid;
        if (this.byKey.has(key)) continue;
        const f = this.makeBeast(an);
        if (!f) continue;
        f.side = si; f.fight = fight.id; f.faction = s.faction;
        this.addFighter(f);
        this.beasts.set(aid, an);
        side.members.push(f);
        created.push(f);
      }
    });
    if (fight.sides.filter((s) => s.members.length > 0).length < 2) {
      // nobody to fight: undo
      for (const f of created) this.removeFighter(f);
      for (const s of fight.sides) for (const f of s.members) { if (f.fight === fight.id) { f.fight = 0; f.side = 0; } }
      return 0;
    }
    fight.indoors = opts.indoors ?? this.underRoof(fight);
    this.place(fight, created);
    this.fights.set(fight.id, fight);
    // a quarrel that springs up round the player opens with a beat: they draw and square up before the first blow falls
    if (fight.playerIn && (fight.reason === 'assault' || fight.reason === 'highwaymen')) fight.beat = 1.2;
    for (const s of fight.sides) for (const f of s.members) { f.target = null; f.cooldown = 0.3 + (hash3(f.key, fight.id) % 100) / 100; }
    // a bout: both of them strike with the flat and the haft
    for (const s of fight.sides) for (const f of s.members) f.subduing = fight.reason === 'bout';
    if (fight.intent === 'subdue') this.startSubdue(fight, opts.subdueSide);
    if (opts.command || opts.siege || opts.reason === 'battle' || opts.reason === 'storm') this.startCommand(fight, sides, opts);
    if (opts.siege) this.startScene(fight, opts.siege);
    else if (opts.engines?.length) fight.field = new FieldGround(this, fight, opts.engines);
    if (fight.scene && opts.reserves?.some((r) => r.length > 0)) {
      fight.fresh = freshMen(fight, opts.reserves, opts.fielded);
      fight.maxSeconds += Math.min(LONGEST, LONGER * opts.reserves.reduce((n, r) => n + r.length, 0));
    }
    env.fightsChanged();
    return fight.id;
  }

  /** A fight that breaks out where the player stands inside a building is fought inside it. */
  private underRoof(fight: Fight): boolean {
    const p = this.player, nav = this.nav;
    return fight.playerIn && !!p && !p.mounted && !!nav?.interiorAt && nav.interiorAt(p.x, p.z, p.y) >= 0;
  }
  private get anyIndoors(): boolean { for (const f of this.fights.values()) if (f.indoors) return true; return false; }

  /** Hero pass (docs/HERO.md): a person comes into a fight under way on the side of `ally` (a hired man to his captain). */
  joinAlly(person: PersonId, ally: PersonId): boolean {
    const af = this.byKey.get(ally);
    const fight = af && af.fight ? this.fights.get(af.fight) : undefined;
    if (!af || !fight || fight.ended) return false;
    const p = this.env.ctx.state.persons.get(person);
    if (!p || p.death) return false;
    let f = this.byKey.get(person);
    // the player's body is the controller's (as in engage)
    if (!f && person === this.env.ctx.state.run.playerId) f = this.ensurePlayer(person) ?? undefined;
    if (f && f.fight !== 0 && !f.gone) return false;
    const fresh = !f;
    if (!f) { f = this.makePerson(p); this.addFighter(f); } else this.refreshStats(f);
    if (f.isPlayer) fight.playerIn = true;
    // he comes as he is: from the saddle, if he was in it
    else if (!f.mounted && this.env.zone?.agent(person)?.draw.mount) this.mountUp(f);
    f.side = af.side; f.fight = fight.id; f.faction = fight.sides[af.side].faction;
    fight.sides[af.side].members.push(f);
    if (fresh) this.placeLate(fight, f);
    f.target = null; f.cooldown = 0.4;
    this.env.fightsChanged();
    return true;
  }

  /** Someone who was standing by comes into a fight under way, on this side (struck in it, or coming to a man's help). */
  join(person: PersonId, fightId: number, side: number, mounted = false): boolean {
    const fight = this.fights.get(fightId);
    const p = this.env.ctx.state.persons.get(person);
    if (!fight || fight.ended || !fight.sides[side] || !p || p.death) return false;
    let f = this.byKey.get(person);
    if (f && f.fight !== 0 && !f.gone) return false;
    const fresh = !f;
    if (!f) { f = this.makePerson(p); this.addFighter(f); } else { this.refreshStats(f); f.gone = false; f.fled = false; if (f.st === S.Gone) this.toIdle(f); }
    f.side = side; f.fight = fight.id; f.faction = fight.sides[side].faction;
    fight.sides[side].members.push(f);
    if (mounted || (!f.isPlayer && !f.mounted && this.env.zone?.agent(person)?.draw.mount)) this.mountUp(f);
    if (fresh) this.placeLate(fight, f);
    f.target = null; f.cooldown = 0.4;
    this.env.fightsChanged();
    return true;
  }

  /** Beasts drawn into a fight under way. */
  joinBeasts(ids: readonly number[], fightId: number, side: number): number {
    const fight = this.fights.get(fightId);
    if (!fight || fight.ended || !fight.sides[side]) return 0;
    const made: Fighter[] = [];
    for (const aid of ids) {
      const an = this.env.zone?.animals().find((a) => a.id === aid);
      if (!an || this.byKey.has(BEAST_KEY_BASE + aid)) continue;
      const f = this.makeBeast(an);
      if (!f) continue;
      f.side = side; f.fight = fight.id; f.faction = fight.sides[side].faction;
      this.addFighter(f);
      this.beasts.set(aid, an);
      fight.sides[side].members.push(f);
      made.push(f);
    }
    for (const f of made) this.placeLate(fight, f);
    return made.length;
  }

  /** A storm: walls, gate, ram, ladders, the defenders on their stations. */
  private startScene(fight: Fight, setup: NonNullable<WarEngageOpts['siege']>): void {
    if (setup.attackers === setup.defenders || !fight.sides[setup.attackers] || !fight.sides[setup.defenders]) return;
    const scene = new SiegeScene(this, fight, setup);
    fight.scene = scene;
    for (const side of fight.sides) for (const f of side.members) f.sc = scene;
    scene.deploy();
  }

  /** The troop groups of a battle or a storm, with the player's commanded layer if he commands anybody. */
  private startCommand(fight: Fight, sides: readonly FightSide[], opts: WarEngageOpts): void {
    const cmd = new FightCommand(fight, this);
    fight.cmd = cmd;
    const command = opts.command && opts.command.span > 0 && fight.playerIn ? opts.command : null;
    cmd.setup(command ? command.side : -1, command ? command.span : 0);
    if (command) cmd.assignLayers(sides[command.side]?.people ?? []);
  }

  /** Whoever engages strikes to wound: the side without the player (a patrol taking a trespasser), else the first side listed. */
  private startSubdue(fight: Fight, wanted: number | undefined): void {
    let side = wanted ?? -1;
    if (side < 0 || side >= fight.sides.length) {
      const pi = fight.sides.findIndex((s) => s.members.some((m) => m.isPlayer));
      side = pi >= 0 && fight.sides.length === 2 ? 1 - pi : 0;
    }
    fight.subdueSide = side;
    for (const f of fight.sides[side].members) {
      f.subduing = true;
      f.preferRanged = false;
    }
  }

  /** An NPC rider: a destrier under him, a lance in his hand (his own weapon stays at the saddle for when it is spent). */
  private mountUp(f: Fighter): void {
    f.mounted = true;
    f.mountHp = 110;
    f.radius = 0.55;
    f.sidearm = couchable(f.gear.weapon) ? WEAPONS.sword : f.gear.weapon;
    if (!couchable(f.gear.weapon) && !f.gear.rangedMain) f.gear.weapon = WEAPONS.lance;
    f.preferRanged = false;
  }

  /** The rider is out of the saddle (horse down, or the fight over): back on his feet with what he carries. */
  dismount(f: Fighter): void {
    if (!f.mounted) return;
    f.mounted = false;
    f.mountHp = 0;
    f.radius = f.person && ageYears(f.person, this.absDay) < 12 ? 0.24 : 0.32;
    if (f.gear.weapon.mounted && f.sidearm) f.gear.weapon = f.sidearm;
    f.wheel = 0;
    if (f.st === S.Charge) this.toIdle(f);
    const a = f.person ? this.env.zone?.agent(f.personId) : null;
    if (a) a.draw.mount = undefined;
  }

  private addFighter(f: Fighter): void {
    this.fighters.push(f);
    this.byKey.set(f.key, f);
  }

  removeFighter(f: Fighter): void {
    const i = this.fighters.indexOf(f);
    if (i >= 0) this.fighters.splice(i, 1);
    this.byKey.delete(f.key);
    if (f.isAnimal) this.beasts.delete(f.animalId);
    if (this.player === f) this.player = null;
  }

  focus(): P2 {
    const b = this.env.playerBody();
    if (b) return { x: b.x, z: b.z };
    const f = this.env.ctx.state.run.playerId;
    void f;
    return { x: 0, z: 0 };
  }

  /**
   * A battle's two armies face each other across open ground (70 m apart): the player's side round the player, the foot in ranks in
   * front, the archers behind them, the horse on the wings. Returns false when this is not that kind of fight.
   */
  private placeBattle(fight: Fight, created: readonly Fighter[]): boolean {
    if ((fight.reason !== 'battle' && fight.reason !== 'storm') || fight.sides.length !== 2) return false;
    const zone = this.env.zone;
    const at = fight.at;
    const pi = fight.sides.findIndex((sd) => sd.members.some((m) => m.isPlayer));
    const pf = pi >= 0 ? fight.sides[pi].members.find((m) => m.isPlayer)! : null;
    const bearing = pf ? pf.yaw : (hash3(fight.id, 17) % 628) / 100;
    const dx = Math.sin(bearing), dz = Math.cos(bearing);
    const centreOf = (si: number): P2 => (pi >= 0 ? (si === pi ? { x: at.x, z: at.z } : { x: at.x + dx * 70, z: at.z + dz * 70 })
      : { x: at.x + dx * (si === 0 ? -35 : 35), z: at.z + dz * (si === 0 ? -35 : 35) });
    const C = [centreOf(0), centreOf(1)];
    fight.sides.forEach((side, si) => {
      const me = C[si], foe = C[1 - si];
      const yaw = yawTo(me.x, me.z, foe.x, foe.z);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const foot: Fighter[] = [], bows: Fighter[] = [], horse: Fighter[] = [];
      for (const f of side.members) {
        if (f.isPlayer) continue;
        (f.mounted ? horse : f.gear.ranged !== null && f.preferRanged ? bows : foot).push(f);
      }
      const files = Math.max(1, Math.min(12, foot.length));
      const rows = Math.ceil(foot.length / files);
      const put = (f: Fighter, lat: number, back: number): void => {
        let x = me.x + rx * lat - fx * back, z = me.z + rz * lat - fz * back;
        if (this.nav && !this.nav.walkable(x, z) && this.nav.nearestWalkable(x, z, 12, this.tmpP)) { x = this.tmpP.x; z = this.tmpP.z; }
        const y = this.groundY(x, z);
        if (f.person && zone?.summon && (created.includes(f) || !zone.agent(f.personId))) { zone.summon(f.personId, x, z, yaw); f.summonedByUs = f.summonedByUs || created.includes(f); }
        else { const ag = f.person ? zone?.agent(f.personId) : null; if (ag) { ag.x = x; ag.z = z; ag.y = y; ag.yaw = yaw; } }
        f.x = f.px = x; f.z = f.pz = z; f.y = y; f.yaw = yaw;
        this.tame(f);
      };
      foot.forEach((f, i) => { const r = Math.floor(i / files), k = i % files; put(f, (k - (Math.min(files, foot.length - r * files) - 1) / 2) * 1.9, r * 1.9); });
      const bf = Math.max(1, Math.min(14, bows.length));
      bows.forEach((f, i) => { const r = Math.floor(i / bf), k = i % bf; put(f, (k - (Math.min(bf, bows.length - r * bf) - 1) / 2) * 2.2, rows * 1.9 + 4 + r * 2.2); });
      const wing = files * 1.9 / 2 + 5;
      horse.forEach((f, i) => { const sgn = i % 2 === 0 ? -1 : 1; put(f, sgn * (wing + Math.floor(i / 2) * 2.9), 3); });
    });
    return true;
  }

  /**
   * One who comes into a fight under way: he stands where he was in the zone, else a little behind the men of his side on the ground.
   * Nobody else is moved (setting the whole field out again for a hired man who came up late took both armies off the walls).
   */
  private placeLate(fight: Fight, f: Fighter): void {
    if (f.isPlayer) return;
    const zone = this.env.zone;
    const agent = f.person ? zone?.agent(f.personId) ?? null : null;
    const beast = f.isAnimal ? this.beasts.get(f.animalId) as unknown as BeastBody | undefined : undefined;
    let x: number, z: number;
    if (agent) { x = agent.x; z = agent.z; }
    else if (beast) { x = beast.x; z = beast.z; }
    else {
      let n = 0; x = 0; z = 0;
      const pf = fight.sides[f.side].members.find((m) => m.isPlayer && m.active);
      if (pf) { x = pf.x; z = pf.z; n = 1; }
      else for (const m of fight.sides[f.side].members) { if (m === f || !m.active || m.onWall) continue; x += m.x; z += m.z; n++; }
      if (n > 0) { x /= n; z /= n; } else { x = fight.at.x; z = fight.at.z; }
      f.x = x; f.z = z;
      const enemy = this.nearestEnemy(f, fight);
      const back = enemy ? yawTo(enemy.x, enemy.z, x, z) : 0;
      const lat = ((hash3(f.key, 5) % 100) / 100 - 0.5) * 4;
      x += Math.sin(back) * 3 + Math.cos(back) * lat; z += Math.cos(back) * 3 - Math.sin(back) * lat;
      if (this.nav && !this.nav.walkable(x, z) && this.nav.nearestWalkable(x, z, 12, this.tmpP)) { x = this.tmpP.x; z = this.tmpP.z; }
    }
    f.x = x; f.z = z;
    const foe = this.nearestEnemy(f, fight);
    const yaw = foe ? yawTo(x, z, foe.x, foe.z) : agent?.yaw ?? 0;
    if (!agent && f.person && zone?.summon) { zone.summon(f.personId, x, z, yaw); f.summonedByUs = true; }
    f.x = f.px = x; f.z = f.pz = z; f.y = agent?.y ?? beast?.y ?? this.groundY(x, z); f.yaw = yaw;
    this.tame(f);
  }

  /** Puts each side where it can be seen: kept where the zone already has them, else a loose line facing the others. */
  private place(fight: Fight, created: readonly Fighter[]): void {
    if (this.placeBattle(fight, created)) return;
    const zone = this.env.zone;
    const at = fight.at;
    const n = fight.sides.length;
    const base = (hash3(fight.id, 17) % 628) / 100;
    fight.sides.forEach((side, si) => {
      const ang = base + (si * Math.PI * 2) / n;
      const cx = at.x + Math.cos(ang) * 6.5, cz = at.z + Math.sin(ang) * 6.5;
      const px = -Math.sin(ang), pz = Math.cos(ang);
      side.members.forEach((f, mi) => {
        if (f.isPlayer) return;
        let x: number, z: number, yaw: number, y: number;
        const agent = f.person ? zone?.agent(f.personId) ?? null : null;
        const beast = f.isAnimal ? this.beasts.get(f.animalId) ?? null : null;
        if (agent) { x = agent.x; z = agent.z; y = agent.y; yaw = agent.yaw; f.freeWalk = f.onWall = this.upOnWalk(x, z, y); }
        else if (beast) { const b = beast as unknown as BeastBody; x = b.x; z = b.z; y = b.y; yaw = b.yaw; }
        else {
          const off = (mi - (side.members.length - 1) / 2) * 1.9;
          x = cx + px * off; z = cz + pz * off;
          yaw = yawTo(x, z, at.x, at.z);
          if (this.nav && !this.nav.walkable(x, z) && this.nav.nearestWalkable(x, z, 12, this.tmpP)) { x = this.tmpP.x; z = this.tmpP.z; }
          y = this.groundY(x, z);
          if (f.person && zone?.summon && created.includes(f)) { zone.summon(f.personId, x, z, yaw); f.summonedByUs = true; }
        }
        f.x = f.px = x; f.z = f.pz = z; f.y = y; f.yaw = yaw;
        this.tame(f);
      });
    });
    // everyone turns towards the nearest enemy
    for (const side of fight.sides) for (const f of side.members) {
      if (f.isPlayer) continue;
      const e = this.nearestEnemy(f, fight);
      if (e) f.yaw = yawTo(f.x, f.z, e.x, e.z);
    }
  }

  /** Tells the zone to leave a person's body alone: an idle order for people, nothing needed for summoned beasts. */
  private tame(f: Fighter): void {
    const zone = this.env.zone;
    if (!zone || !f.person) return;
    const a = zone.agent(f.personId);
    if (a && a.control !== 'script') zone.command(f.personId, { kind: 'perform', anim: 'idle', seconds: 1e7 });
  }

  /** Releases a fighter's body back to the zone's routines (or dismisses it if the arena summoned it). */
  private free(f: Fighter): void {
    const zone = this.env.zone;
    if (!zone || !f.person) return;
    if (f.summonedByUs) zone.dismiss?.(f.personId);
    else if (!f.isPlayer) {
      const a = zone.agent(f.personId);
      if (a && !f.person.death) {
        a.activity = 'idle';
        zone.command(f.personId, { kind: 'resume' });
      }
    }
  }

  nearestEnemy(f: Fighter, fight: Fight | undefined = this.fights.get(f.fight), activeOnly = true): Fighter | null {
    if (!fight) return null;
    let best: Fighter | null = null;
    let bd = Infinity;
    for (const side of fight.sides) {
      if (side === fight.sides[f.side]) continue;
      for (const e of side.members) {
        if (activeOnly && !e.active) continue;
        const d = (e.x - f.x) * (e.x - f.x) + (e.z - f.z) * (e.z - f.z);
        if (d < bd) { bd = d; best = e; }
      }
    }
    return best;
  }

  /** Is a fighter hostile to another (different side of the same fight)? */
  /** Is he fighting against the player? */
  private foeOfPlayer(f: Fighter): boolean { const me = this.byKey.get(this.env.ctx.state.run.playerId); return !!me && this.hostile(f, me); }
  hostile(a: Fighter, b: Fighter): boolean { return a !== b && a.fight !== 0 && a.fight === b.fight && a.side !== b.side; }

  // ---------------------------------------------------------------------------------------------
  // The player's fighter
  // ---------------------------------------------------------------------------------------------

  ensurePlayer(personId: PersonId): Fighter | null {
    if (this.player && this.player.personId === personId && !this.player.person?.death) return this.player;
    if (this.player) this.dropPlayer();
    const p = this.env.ctx.state.persons.get(personId);
    if (!p || p.death) return null;
    const f = this.makePerson(p);
    f.isPlayer = true;
    f.external = true;
    const b = this.env.playerBody();
    if (b) { f.x = f.px = b.x; f.z = f.pz = b.z; f.y = b.y; f.yaw = b.yaw; }
    this.player = f;
    this.addFighter(f);
    return f;
  }

  dropPlayer(): void {
    const f = this.player;
    if (!f) return;
    const fight = this.fights.get(f.fight);
    if (fight) {
      const side = fight.sides[f.side];
      const i = side.members.indexOf(f);
      if (i >= 0) side.members.splice(i, 1);
    }
    this.removeFighter(f);
    this.player = null;
  }

  // ---------------------------------------------------------------------------------------------
  // The step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const env = this.env;
    if (this.fighters.length === 0 && env.proj.count === 0 && this.corpses.length === 0 && this.beastCorpses.length === 0 && this.loose.length === 0 && env.proj.landed.length === 0) return;
    this.time += dt;
    for (const fight of this.fights.values()) {
      if (fight.ended) continue;
      fight.scene?.step(dt);
      fight.field?.step(dt);
      if (fight.cmd) { fight.cmd.update(dt); if (!fight.scene?.muster) commanderStep(this, fight, dt); }
    }
    const list = this.fighters;
    // who acts first rotates every step, so neither side gets the first blow of every exchange
    const n = list.length;
    const start = n > 0 ? this.stepNo++ % n : 0;
    for (let k = 0; k < n; k++) {
      const f = list[(start + k) % n];
      if (f.gone) continue;
      tickHeroic(f, dt);
      if (f.external) {
        this.followPlayerBody(f);
        if (f.person?.death && f.st !== S.Dead) this.markDead(f, null);
        continue;
      }
      if (f.fight === 0) continue;
      this.advance(f, dt);
    }
    this.stepProjectiles(dt);
    this.bleed(dt);
    this.checkT -= dt;
    if (this.checkT <= 0) { this.checkT = 0.4; this.checkFights(0.4); }
    this.writeBodies(dt);
    if (this.loose.length) this.stepLoose(dt);
    for (let i = this.corpses.length - 1; i >= 0; i--) if (this.time > this.corpses[i].until) this.corpses.splice(i, 1);
    for (let i = this.beastCorpses.length - 1; i >= 0; i--) if (this.time > this.beastCorpses[i].until) this.beastCorpses.splice(i, 1);
    this.sweep();
  }

  /** The player's controller moves the body; the arena only reads it. */
  followPlayerBody(f: Fighter): void {
    const b = this.env.playerBody();
    if (!b) return;
    f.px = f.x; f.pz = f.z;
    f.x = b.x; f.z = b.z; f.y = b.y; f.yaw = b.yaw;
    if (b.walk !== undefined) {
      // the navigation knows whether he stands on a wall-walk (the stairs, a ladder's top, a tower), and he may walk along it
      if (b.walk && !f.onWall) f.onWall = true;
      // (a body at the station's height inside the gatehouse or a tower — the walk runs into its chamber — is still up on the wall)
      // (so is one in the chamber of a tower the walk goes through)
      else if (!b.walk && f.onWall && !(f.station && Math.abs(b.y - f.station.y) < 1.4) && !(!f.station && b.y > this.groundY(b.x, b.z) + 5)) {
        if (f.station?.holder === f) f.station.holder = null;
        f.onWall = false;
        f.station = null;
        if (f.role === R.Wall) f.role = R.None;
      }
    } else if (f.onWall && f.station && b.y < f.station.y - 2.5) {
      // he has come down off the wall-walk
      if (f.station.holder === f) f.station.holder = null;
      f.onWall = false;
      f.station = null;
    }
  }

  private advance(f: Fighter, dt: number): void {
    f.px = f.x; f.pz = f.z;
    const st = f.st;
    if (st !== S.Dead && st !== S.Gone) {
      if (!f.isAnimal && f.person && f.person.death) { this.markDead(f, null); return; }
      this.refreshHealth(f);
      think(this, f, dt);
      this.tickShared(f, dt);
      this.integrate(f, dt);
    }
  }

  /** Reads hit points and wounds into the fighter's state: down, dying, or dead. */
  refreshHealth(f: Fighter): void {
    const p = f.person;
    if (p) {
      if (p.death) { this.markDead(f, null); return; }
      if (f.st === S.Down || f.st === S.Dead || f.st === S.Gone || f.st === S.Yield) return;
      const why = this.env.book.downBy(p.id);
      if (!why) return;
      if (this.lethal(f)) { this.beatenDown(f, why, this.lastAttackerOf(f)); return; }
      this.fall(f);
    } else if (f.beastHp <= 0 && f.st !== S.Dead) this.markDead(f, null);
  }

  /** Is he in a bout: blunted weapons, and an end when one of them has had enough? */
  boutOf(f: Fighter): boolean { return this.fights.get(f.fight)?.reason === 'bout'; }

  /**
   * A fight to the death: a man who can no longer stand is killed where he falls, and he stays dead. Only the player (spared,
   * see wounds.kill), a duel (to the yield) and a patrol taking a man alive ('subdue') leave the beaten alive.
   */
  lethal(f: Fighter): boolean {
    const p = f.person;
    if (!p || f.isPlayer || p.flags.player || p.flags.tale || p.flags.needed) return false;
    const fight = this.fights.get(f.fight);
    if (!fight || fight.reason === 'duel' || fight.reason === 'bout') return false;
    // a patrol strikes to take alive, but the men it fights strike to kill
    return fight.intent === 'kill' || f.side === fight.subdueSide;
  }

  /**
   * In a fight to the death: beaten down by his wounds (or a mortal blow), he is killed; a leg that gives way drops him
   * where he lies, alive (finished if his side loses, see endFight); only dazed, he reels a moment and fights on.
   */
  beatenDown(f: Fighter, why: 'stun' | 'leg' | 'wounds', killer: Fighter | null): void {
    const p = f.person;
    if (!p) return;
    if (why === 'leg') { this.fall(f); return; }
    if (why === 'stun') {
      this.env.book.clearStun(p.id);
      if (f.st !== S.Stagger) f.set(S.Stagger, 'stagger', 1.1);
      return;
    }
    if (f.mounted) this.spill(f, false);
    this.env.book.kill(p, 'battle');
    if (p.death) this.markDead(f, killer);
    else this.fall(f);
  }

  /** Knocked down: falls, lies, may rise again later if not dying. */
  fall(f: Fighter): void {
    if (f.st === S.Down || f.st === S.Dead) return;
    if (f.mounted && !f.isPlayer) this.spill(f, false); // unhorsed
    f.set(S.Down, 'fall', 1.3);
    f.react = 0;
    f.riseAt = !f.person ? 99 : f.isPlayer ? 1.3 + this.rng.next() * 0.8 : 3 + this.rng.next() * 4;
    f.downT = 0;
    f.speed = 0; f.wantSpeed = 0;
    this.env.fx.add('dust', f.x, f.y + 0.1, f.z, 0.6);
  }

  /** Thrown off his feet by a kick, a shield or a great blow: he goes over backwards and is up again in a moment. */
  knockDown(f: Fighter, seconds: number): void {
    if (f.st === S.Down || f.st === S.Dead || f.yFixed) return;
    this.fall(f);
    f.react = 1;
    f.riseAt = seconds;
  }

  /**
   * Out of the saddle (docs/HERO.md §Out of the saddle): the man comes down beside her, or over her head if she fell under him; she, if
   * she lives, shies and is off without him.
   */
  spill(f: Fighter, over: boolean): void {
    if (!f.mounted || f.isPlayer) return;
    const m = (f.person ? this.env.zone?.agent(f.personId)?.draw.mount : undefined) ?? { coat: f.coat >= 0 ? f.coat : hash3(f.key, 41) % 6 };
    const x = f.x, z = f.z, side = hash3(f.key, 43) % 2 ? 1 : -1;
    const ang = over ? f.yaw : f.yaw + side * Math.PI / 2, far = over ? 1.7 + Math.min(1.2, f.speed * 0.16) : 1.05;
    const to = { x: x + Math.sin(ang) * far, z: z + Math.cos(ang) * far, blocked: false, wading: false };
    this.env.zone?.nav.move(x, z, Math.sin(ang) * far, Math.cos(ang) * far, 0.3, to);
    f.x = f.px = to.x; f.z = f.pz = to.z;
    if (!f.onWall) f.y = this.within(f) ? this.nav!.floorY!(f.x, f.z, f.y) : this.groundY(f.x, f.z);
    f.spill = { x, z, h: 1.15, at: this.time, dur: over ? 0.62 : 0.5, lift: over ? 0.35 : 0.1 };
    if (!over) this.letLoose(f, m, x, z);
    this.dismount(f);
  }

  private letLoose(f: Fighter, m: { coat: number; barding?: number; plate?: boolean; mail?: boolean }, x: number, z: number): void {
    const t = f.target, away = t ? Math.atan2(x - t.x, z - t.z) : f.yaw;
    if (this.loose.length > 24) this.loose.shift();
    this.loose.push({
      draw: { id: 32_000_000 + f.key, kind: 'horse', x, y: f.y, z, yaw: f.yaw, anim: 'rear', animTime: 0, moveSpeed: 0, scale: 1, coat: m.coat, highlight: 0, tack: 1, barding: m.barding, plate: m.plate, mail: m.mail },
      born: this.time, yaw: away + ((hash3(f.key, 47) % 100) / 100 - 0.5) * 1.2, speed: 0,
    });
  }

  private stepLoose(dt: number): void {
    const nav = this.env.zone?.nav, at = this.focus();
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i], d = l.draw, t = this.time - l.born, far = Math.hypot(d.x - at.x, d.z - at.z);
      if (t > LOOSE_SECONDS || (t > 15 && far > 90)) { this.loose.splice(i, 1); continue; }
      d.animTime = (d.animTime ?? 0) + dt;
      const want = t < 0.75 ? 0 : t < 4.5 ? 8.5 : t < 7 ? 2.4 : 0;
      l.speed += clamp(want - l.speed, -5 * dt, 9 * dt);
      const was = d.anim;
      if (t < 0.75) d.anim = 'rear';
      else if (l.speed > 0.2) {
        d.yaw += clamp(normAngle(l.yaw - d.yaw), -4 * dt, 4 * dt);
        const o = { x: d.x + Math.sin(d.yaw) * l.speed * dt, z: d.z + Math.cos(d.yaw) * l.speed * dt, blocked: false, wading: false };
        nav?.move(d.x, d.z, Math.sin(d.yaw) * l.speed * dt, Math.cos(d.yaw) * l.speed * dt, 0.55, o);
        if (o.blocked) l.yaw += 1.6 * dt * (d.id % 2 ? 1 : -1) * 3;
        d.x = o.x; d.z = o.z;
        if (nav) d.y = nav.groundY(d.x, d.z);
        d.anim = l.speed > 4.5 ? 'run' : l.speed > 1.8 ? 'trot' : 'walk';
      } else d.anim = Math.floor(t / 9 + d.id) % 3 === 0 ? 'idle' : 'graze';
      if (d.anim !== was) d.animTime = 0;
      d.moveSpeed = l.speed;
    }
  }

  markDead(f: Fighter, killer: Fighter | null): void {
    if (f.st === S.Dead) return;
    if (f.mounted && !f.isPlayer) this.spill(f, false);
    f.killedBy = killer ? killer.key : null;
    f.set(S.Dead, 'fall', 1.3);
    f.react = 0;
    f.speed = 0; f.wantSpeed = 0;
    f.corpseAt = this.time;
    if (killer) killer.kills++;
    if (f.person && !f.isPlayer) this.addCorpse(f);
    else if (f.isAnimal) this.addBeastCorpse(f);
    this.env.onKill?.(killer, f);
    // the others notice
    const fight = this.fights.get(f.fight);
    if (fight) {
      // a death shakes the men beside him more than the ranks far off, and a big army less than a handful of men
      let allies = 0;
      for (const m of fight.sides[f.side]?.members ?? []) if (m !== f && m.active) allies++;
      const scale = clamp(8 / Math.max(8, allies), 0.12, 1);
      for (const side of fight.sides) for (const m of side.members) {
        if (m === f || !m.active) continue;
        const ally = m.side === f.side;
        if (ally) m.morale -= 9 * scale * (Math.hypot(m.x - f.x, m.z - f.z) < 16 ? 1 : 0.35);
        else m.morale += 3 * scale;
        if (!ally && killer === m) m.morale += 6;
      }
    }
  }

  /** A body lying where a fighter fell (dead, or struck down and left when the fight ends). */
  addCorpse(f: Fighter): void {
    const zone = this.env.zone;
    const agent = zone ? zone.agent(f.personId) : null;
    const p = f.person;
    if (!p) return;
    if (this.corpses.some((c) => c.person === p.id)) return;
    const base = agent?.draw;
    const look = base ? base.look : this.env.gearEnv.appearance.get(this.env.ctx.state, p, this.absDay).look;
    const draw: CharacterDrawItem = {
      id: f.personId, x: f.x, y: f.y, z: f.z, yaw: f.yaw, look, lookVersion: base ? base.lookVersion : 1,
      mainHand: 'none', offHand: 'none', back: 'none', carry: 'none', anim: 'fall', animTime: 0, moveSpeed: 0, highlight: 0,
    };
    this.layOut(draw, f.personId, f.spill && this.time - f.spill.at < f.spill.dur ? f.spill : undefined);
  }

  private layOut(draw: CharacterDrawItem, person: PersonId, spill?: Spill): void {
    this.corpses.push({ draw, until: this.time + CORPSE_SECONDS, born: this.time, person, spill, x: draw.x, y: draw.y, z: draw.z });
    // (a storm two hundred deep would heap the ground: the oldest go first, those he is standing among last)
    if (this.corpses.length <= MOST_CORPSES) return;
    const at = this.focus();
    const i = this.corpses.findIndex((c) => Math.hypot(c.draw.x - at.x, c.draw.z - at.z) > 28);
    this.corpses.splice(Math.max(0, i), 1);
  }

  private addBeastCorpse(f: Fighter): void {
    const an = this.beasts.get(f.animalId);
    if (!an || !f.animalKind) return;
    this.layBeast(an, f);
  }

  /** A beast lies dead where it stood (its carcass can be taken: sim/wilds). */
  layBeast(an: ZoneAnimal, f: { x: number; y: number; z: number; yaw: number } = an as unknown as BeastBody): void {
    const d = an.draw;
    const draw: AnimalDrawItem = {
      id: BEAST_CORPSE_BASE + an.id, kind: an.kind, x: f.x, y: f.y, z: f.z, yaw: f.yaw, anim: 'dead', animTime: 0, moveSpeed: 0,
      scale: d.scale, coat: d.coat, young: d.young, male: d.male, highlight: 0,
    };
    this.beastCorpses.push({ draw, until: this.time + BEAST_CORPSE_SECONDS });
    // the live animal leaves the zone's care: dismissed if the game summoned it, else moved out of range so the zone drops it
    this.env.zone?.dismissAnimal?.(an.id);
    const b = an as unknown as BeastBody;
    b.x += 4000;
  }

  /** The carcass has been taken up: nothing lies there any more. */
  takeBeast(animalId: number): void {
    const i = this.beastCorpses.findIndex((c) => c.draw.id === BEAST_CORPSE_BASE + animalId);
    if (i >= 0) this.beastCorpses.splice(i, 1);
  }

  beastCorpseDraws(): readonly AnimalDrawItem[] {
    const out = this.beastView;
    out.length = 0;
    for (const c of this.beastCorpses) {
      const t = c.born === undefined ? 9 : this.time - c.born;
      c.draw.anim = t < 1.1 ? 'fall' : 'dead';
      c.draw.animTime = t < 1.1 ? t : 0;
      out.push(c.draw);
    }
    for (const l of this.loose) out.push(l.draw);
    return out;
  }

  /** Somebody died near the player: their body stays where it fell (violence, battle, accidents). */
  onDeath(personId: PersonId): void {
    const p = this.env.ctx.state.persons.get(personId);
    const zone = this.env.zone;
    if (!p || !p.death || !zone) return;
    const cause = p.death.cause;
    if (cause !== 'violence' && cause !== 'battle' && cause !== 'accident') return;
    const a = zone.agent(personId);
    if (!a || this.corpses.some((c) => c.person === personId)) return;
    const draw: CharacterDrawItem = {
      id: personId, x: a.x, y: a.y, z: a.z, yaw: a.yaw, look: a.draw.look, lookVersion: a.draw.lookVersion,
      mainHand: 'none', offHand: 'none', back: 'none', carry: 'none', anim: 'fall', animTime: 0, moveSpeed: 0, highlight: 0,
    };
    this.layOut(draw, personId);
  }

  corpseDraws(): readonly CharacterDrawItem[] {
    const out = this.corpseView;
    out.length = 0;
    for (const c of this.corpses) {
      const age = this.time - c.born;
      c.draw.anim = age < 1.3 ? 'fall' : 'dead';
      c.draw.animTime = age < 1.3 ? age : age - 1.3;
      if (c.spill) {
        const q = spillAt(c.spill, this.time);
        c.draw.x = c.x! + (q ? (c.spill.x - c.x!) * q.k : 0); c.draw.z = c.z! + (q ? (c.spill.z - c.z!) * q.k : 0); c.draw.y = c.y! + (q ? q.y : 0);
        if (!q) c.spill = undefined;
      }
      out.push(c.draw);
    }
    return out;
  }

  // ---- the shared state machine ----

  /** Timers, stamina and the end of windups and recoveries. Everything an NPC or the player does passes through here. */
  tickShared(f: Fighter, dt: number): void {
    f.t += dt;
    f.animT += dt;
    if (f.riposteT > 0) f.riposteT = Math.max(0, f.riposteT - dt);
    if (f.comboT > 0 && f.st !== S.Recover && f.st !== S.Windup) { f.comboT -= dt; if (f.comboT <= 0) { f.combo = 0; f.chain = ''; } }
    if (f.openT > 0) f.openT = Math.max(0, f.openT - dt);
    f.cooldown -= dt;
    f.dodgeI -= dt;
    f.dodgeCd -= dt;
    f.lastBlow += dt;
    f.guardT += dt;
    if (f.dashT > 0) f.dashT = Math.max(0, f.dashT - dt);
    if (f.backT > 0) f.backT = Math.max(0, f.backT - dt);
    if (f.rearT > 0) f.rearT -= dt;
    f.staminaIdle += dt;
    if (!f.external) this.regen(f, dt);
    switch (f.st) {
      case S.Windup:
        if (!f.impacted && f.t >= f.dur) {
          f.impacted = true;
          const met = impact(this, f);
          // at a gallop (and a little at a run) the blade sweeps past: it goes on looking for a moment
          f.sweep = !met && f.isPlayer ? (f.mounted ? 0.45 : 0.12) : 0;
          // the blow may have been parried or the fighter struck: only a swing still under way recovers
          if (f.st === S.Windup) {
            const a = f.attack;
            if (a) this.toRecover(f, (f.move?.own ? 0.36 : a.recover) * (f.move?.rest ?? 1));
            else this.toIdle(f);
          }
        }
        break;
      case S.Recover:
        if (f.sweep > 0) { f.sweep -= dt; if (impact(this, f, true)) f.sweep = 0; }
        if (f.t >= f.dur) this.toIdle(f);
        break;
      case S.Hit: case S.Stagger: case S.Dodge:
        if (f.t >= f.dur) this.toIdle(f);
        break;
      case S.Draw:
        if (f.t >= f.dur) { f.nocked = true; f.set(S.Aim, f.gear.ranged?.type === 'crossbow' ? 'aim_crossbow' : 'aim_bow', 99); }
        break;
      case S.Shoot:
        if (!f.impacted && f.t >= 0.22) { f.impacted = true; releaseShot(this, f); }
        if (f.t >= f.dur) {
          f.nocked = false;
          if (f.gear.ranged?.type === 'crossbow') { f.loaded = false; f.set(S.Reload, 'reload_crossbow', f.gear.ranged.reload * this.speedOf(f, false)); }
          else this.toIdle(f);
        }
        break;
      case S.Reload:
        if (f.t >= f.dur) { f.loaded = true; this.toIdle(f); }
        break;
      case S.Down:
        f.downT += dt;
        if (f.person && f.downT >= f.riseAt && this.canRise(f)) { f.set(S.Idle, 'idle'); f.cooldown = 0.8; f.stamina = Math.max(f.stamina, f.staminaMax * 0.2); }
        break;
      default:
        break;
    }
    // a swing that never lands in the animation clip has ended
    if (f.st === S.Idle && !KEEP_ANIM.has(f.anim)) f.anim = 'idle';
  }

  private canRise(f: Fighter): boolean {
    const p = f.person;
    if (!p) return false;
    const rec = this.env.book.rec(p.id);
    if (rec && rec.dying !== undefined) return false;
    return !this.env.book.down(p.id);
  }

  private regen(f: Fighter, dt: number): void {
    let r: number;
    switch (f.st) {
      case S.Idle: r = f.moving ? 5 : 9; break;
      case S.Recover: r = 3; break;
      case S.Block: r = 2.2; break;
      case S.Down: r = 6; break;
      case S.Windup: case S.Dodge: r = 0; break;
      default: r = 4;
    }
    if (f.person) {
      const hunger = f.person.needs.hunger;
      r *= 0.5 + 0.5 * clamp(hunger * 1.5, 0, 1);
      // heavy armour tires
      r *= clamp(1 - f.gear.worn * 0.0035, 0.75, 1);
    }
    f.stamina = clamp(f.stamina + r * dt, 0, f.staminaMax);
  }

  speedOf(f: Fighter, attack: boolean): number {
    // quicker with Agility, slower in heavy weapons and when tired or hurt
    let s = 1 - 0.022 * (f.agi - 10);
    s += clamp(f.gear.weapon.weight - f.str * 0.22, 0, 3) * 0.05;
    s += (1 - f.breath) * 0.25;
    if (f.person) s += this.env.book.limbPenalty(f.personId, 'arms') * 0.5;
    if (attack) s -= 0.01 * Math.min(f.melee, 12);
    return clamp(s, 0.7, 1.7);
  }

  toIdle(f: Fighter): void {
    // a blow's recovery ends (or is cut short by the next blow): the chain stays open for a moment
    if (f.st === S.Recover) f.comboT = COMBO_WINDOW;
    f.set(S.Idle, f.role === R.Climb ? 'climb' : 'idle');
    f.impacted = false;
    f.attack = null;
  }

  toRecover(f: Fighter, recover: number): void {
    f.rebound = false;
    f.st = S.Recover;
    f.t = 0;
    f.dur = recover * this.speedOf(f, true);
  }

  /** Starts a blow. Returns false if the fighter cannot (state, breath). */
  startAttack(f: Fighter, key: 'slash' | 'overhead' | 'thrust', rangedSidearm = false, line?: Line, jab = false, move?: Move): boolean {
    void rangedSidearm;
    // the chain of blows: a blow thrown out of the last one's recovery, or soon after it, follows on (2nd, 3rd)
    const chained = f.combo > 0 && (f.st === S.Recover || f.comboT > 0);
    const combo = chained ? (f.combo % CHAIN) + 1 : 1;
    const st = styleOf(f.gear.weapon);
    const mv = move ?? (jab ? nextMove(st, 'jab', '', !!f.gear.shield).move : plainMove(st, key, f.mounted ? blowForm(f.gear.weapon.held, key, combo, f.serial) : formOf(st, key, combo, f.serial), f.mounted));
    return this.launch(f, mv, combo, line, jab);
  }

  /**
   * The player's blow: how the button was pressed and what went before choose the move (styles.ts). `named`: the keys said over, low or
   * thrust. In the saddle there is no footwork: the plain blows, in their old forms.
   */
  throwBlow(f: Fighter, how: Throw, line?: Line, named?: AttackKey): boolean {
    const st = styleOf(f.gear.weapon);
    const open = f.combo > 0 && (f.st === S.Recover || f.comboT > 0) ? f.chain : '';
    if (f.mounted) {
      const key = named ?? (how === 'heavy' ? 'overhead' : how === 'jab' ? 'thrust' : st.light[0].key);
      const place = (open.length % CHAIN) + 1;
      if (!this.launch(f, { ...plainMove(st, key, blowForm(f.gear.weapon.held, key, place, f.serial), true), pace: place > 1 ? COMBO_FLOW : 1, dmg: place === CHAIN ? COMBO_FINISHER : 1 }, place, line, how === 'jab')) return false;
      f.chain = open.length >= CHAIN ? 'L' : `${open}L`;
      return true;
    }
    const p = nextMove(st, how, open, f.gear.shield !== null && f.gear.weapon.hands === 1, named);
    if (!this.launch(f, p.move, Math.max(1, p.chain.length), line, how === 'jab')) return false;
    f.chain = p.chain;
    return true;
  }

  /** Winds up a move: breath, line, pace. Returns false if he cannot (state, breath). */
  private launch(f: Fighter, mv: Move, combo: number, line: Line | undefined, jab: boolean): boolean {
    if (f.st !== S.Idle && f.st !== S.Block && f.st !== S.Recover) return false;
    const w = f.gear.weapon;
    const key = mv.key;
    const a = w.attacks[key];
    const cost = (mv.own ? 6 : a.stamina) * (1 + f.gear.worn * 0.006) * (mv.breath ?? 1);
    if (f.stamina < cost * 0.25) return false;
    f.stamina = Math.max(0, f.stamina - cost);
    f.staminaIdle = 0;
    f.combo = combo;
    f.comboT = 0;
    f.move = mv;
    f.variant = mv.form;
    f.power = 1;
    f.heldOn = 0;
    f.attackKey = key;
    f.attack = a;
    f.heavy = key === 'overhead';
    f.jab = jab;
    f.impacted = false;
    f.serial++;
    // the line: an overhead comes high, a thrust at the body, a cut at the body unless thrown low at the legs
    f.line = line ?? (key === 'overhead' ? 'high' : 'mid');
    // a tired arm is slow; a riposte off a parry is quick
    // (a fresh arm swings at the table's pace; only below half its breath does it flag, down to a third slower)
    const tired = 1 + 0.35 * clamp((0.5 - f.stamina / Math.max(1, f.staminaMax)) / 0.5, 0, 1);
    const quick = f.riposteT > 0 && mv.pace > 0.7 ? 0.65 : 1;
    // (the pace of a move is the style's: a blow that flows out of the last comes quicker. Other men keep the table's pace)
    const sp = this.speedOf(f, true) * tired * quick * mv.pace;
    // a blow at the player shows itself a little longer: there must be time to see it and answer
    const tell = !f.isPlayer && f.target?.isPlayer ? TELL : 1;
    f.set(S.Windup, a.anim, (mv.own ? 0.36 : a.windup) * sp * tell);
    f.lunge = mv.step ?? (key === 'thrust' ? 1.7 : key === 'slash' ? 0.9 : 0.6);
    f.charge = 1;
    return true;
  }

  /** A couched lance (or spear) meets a body at the canter or gallop: speed is the whole weapon. */
  lanceStrike(f: Fighter, e: Fighter, speed: number): void {
    const atk = f.gear.weapon.attacks.thrust;
    const mult = clamp(Math.pow(speed / 11, 1.3) * 2.3, 0.6, 2.5) * couchWeight(f.gear.weapon);
    f.attackKey = 'thrust'; f.attack = atk; f.heavy = true;
    // a braced spear meets the charge: the point takes the horse before the lance reaches the man
    if (this.bracedAgainst(e, f) && this.rng.next() < 0.3 + 0.03 * Math.min(e.melee, 8)) {
      if (e.person && !e.isPlayer) this.env.fx.add('sparks', e.x, e.y + 1.2, e.z, 0.7);
      this.horseStruck(f, 60 + this.rng.next() * 55, e.x, e.z);
      if (f.mounted) this.rattle(f);
      return;
    }
    const blow: Blow = {
      kind: atk.kind, dmg: baseDamage(f, atk.dmg, false, this.rng.next()) * mult, ap: atk.ap + 0.15, how: 'thrust', weapon: f.gear.weapon.id,
      fromX: f.x, fromZ: f.z, melee: true, heightDiff: 0.9, accuracy: meleeAccuracy(f) + 0.2,
    };
    const r = applyBlow(this, f, e, blow);
    // a lance that lands (or is only just turned) shakes the men round the one it struck, once a pass
    if (r.outcome !== 'missed' && r.outcome !== 'dodged' && !f.shockDealt) { f.shockDealt = true; this.chargeShock(f, e, CHARGE_SHOCK_LANCE * clamp(speed / LANCE_FULL_SPEED, 0.4, 1.2)); }
    if (r.outcome === 'hit') {
      f.hitsLanded++;
      if (!r.killed && mult > 1.2 && this.rng.next() < 0.7) { if (e.mounted && this.rng.next() < 0.55) this.throwRider(e); else this.fall(e); }
      if (this.rng.next() < 0.4) {
        f.gear.weapon = f.sidearm ?? WEAPONS.sword;
        if (f.isPlayer) this.env.notify('info', f.sidearm ? 'Your lance shatters on the blow.' : 'Your spear breaks on the blow.', f.personId);
      }
    }
  }

  /**
   * The shock of a charge (owner's report, Dec 2026: a charge "hit" but the enemy line never felt it). The men of the struck man's side
   * within 7 m lose morale, most at the struck man; a line that is already shaken breaks (ai.ts `moraleBreaks`), a steady one holds.
   * Braced spears and a shield wall take half.
   */
  chargeShock(by: Fighter, struck: Fighter, mass: number): void {
    const fight = this.fights.get(struck.fight);
    if (!fight) return;
    const side = fight.sides[struck.side];
    if (!side) return;
    for (const m of side.members) {
      if (!m.active || m.gone || m.st === S.Dead) continue;
      const d = Math.hypot(m.x - struck.x, m.z - struck.z);
      if (d > 7) continue;
      const steady = m.st === S.Block || (m.gear.weapon.reach >= 1.9 && !m.mounted) ? 0.5 : 1;
      m.morale -= mass * (1 - d / 8) * steady;
    }
    if (by.isPlayer) this.env.notify('info', 'Your charge strikes home: their line reels.', by.personId);
  }

  /** A man on foot with a spear, facing the rider, steady (not mid-swing, not down): his point is set against the charge. */
  private bracedAgainst(e: Fighter, rider: Fighter): boolean {
    if (e.mounted || !e.person || e.gear.weapon.reach < 1.9) return false;
    if (e.st !== S.Idle && e.st !== S.Block && e.st !== S.Recover) return false;
    return Math.abs(normAngle(yawTo(e.x, e.z, rider.x, rider.z) - e.yaw)) < 0.7;
  }

  /** A horse hit hard shakes its rider: a moment of staggering, and the horse rears. */
  private rattle(rider: Fighter): void {
    rider.rearT = 0.9;
    if (rider.st === S.Charge || rider.st === S.Idle) rider.set(S.Stagger, 'stagger', 0.6);
  }

  /** The rider is out of the saddle (his horse down, or a blow that took him off it): thrown, hurt, on the ground. */
  throwRider(rider: Fighter): void {
    if (!rider.mounted) return;
    // (a war saddle's high back holds him in, as long as she stands)
    if (rider.isPlayer && rider.mountHp > 0 && this.rng.next() > (this.env.ctx.services?.hero?.mount?.()?.hold ?? 1)) { this.rattle(rider); return; }
    rider.unhorse = true;
    if (rider.isPlayer) { rider.mounted = false; this.env.notify('danger', 'You are thrown from the saddle!', rider.personId); }
    else this.spill(rider, rider.mountHp <= 0);
    // the fall hurts: a blunt blow to a limb or the back
    const p = rider.person;
    if (p) {
      const where = this.rng.pick<HitLocation>(['arm_l', 'arm_r', 'leg_l', 'leg_r', 'torso']);
      this.env.book.inflict(p, shapeWound(this.rng, where, 'blunt', 8 + this.rng.next() * 12, rider.maxHp), 'a fall from the saddle', 'accident');
      this.fall(rider);
    }
  }

  /** The blow fell on the player's horse instead of the rider; a horse that goes down throws its rider. */
  horseStruck(rider: Fighter, dmg: number, fromX: number, fromZ: number): void {
    rider.mountHp -= dmg;
    const ang = yawTo(rider.x, rider.z, fromX, fromZ);
    this.env.fx.add('blood', rider.x + Math.sin(ang) * 0.5, rider.y + 0.9, rider.z + Math.cos(ang) * 0.5, 1.2);
    rider.rearT = 0.8;
    rider.mobT = 0;
    if (rider.mountHp <= 0) {
      // the horse goes down where it stands and its rider with it
      this.addHorseCorpse(rider);
      if (rider.isPlayer) { rider.horseDown = true; this.env.notify('danger', 'Your horse goes down and throws you!', rider.personId); }
      this.throwRider(rider);
    }
  }

  /** The body of a horse that was killed under its rider, lying where it fell. */
  private addHorseCorpse(rider: Fighter): void {
    const a = rider.person ? this.env.zone?.agent(rider.personId) : null;
    const m = rider.isPlayer ? this.env.playerMount?.() ?? undefined : a?.draw.mount;
    const coat = m?.coat ?? (rider.coat >= 0 ? rider.coat : hash3(rider.key, 41) % 6);
    const draw: AnimalDrawItem = {
      id: 31_000_000 + rider.key, kind: 'horse', x: rider.x, y: rider.y, z: rider.z, yaw: rider.yaw, anim: 'dead', animTime: 0, moveSpeed: 0,
      scale: 1, coat, highlight: 0, tack: 1, barding: m?.barding, plate: m?.plate, mail: m?.mail,
    };
    this.beastCorpses.push({ draw, until: this.time + CORPSE_SECONDS, born: this.time });
  }

  // ---- movement ----

  /** Under the ground nobody can go straight at his man: round the corner, by the way his feet would take (docs/INTERIORS.md §Below). */
  private readonly rounds = new Map<number, { t: number; x: number; z: number; on: boolean }>();
  private round(f: Fighter, out: { x: number; z: number }): boolean {
    const nav = this.nav, t = f.target;
    if (!nav?.beneath?.() || !t || f.isPlayer) return false;
    const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz);
    if (d < 1.2 || (f.wantX * dx + f.wantZ * dz) / d < 0.6) return false;
    let r = this.rounds.get(f.key);
    if (!r) this.rounds.set(f.key, (r = { t: -1, x: 0, z: 0, on: false }));
    if (this.time > r.t || (r.on && Math.hypot(r.x - f.x, r.z - f.z) < 0.35)) {
      r.t = this.time + 0.35 + (f.key % 5) * 0.03;
      const way = nav.findPath({ x: f.x, z: f.z }, { x: t.x, z: t.z });
      const next = way?.find((q, i) => i === way.length - 1 || Math.hypot(q.x - f.x, q.z - f.z) > 0.4);
      r.on = !!next && !!way && way.length > 1;
      if (next) { r.x = next.x; r.z = next.z; }
    }
    if (!r.on) return false;
    const l = Math.hypot(r.x - f.x, r.z - f.z) || 1;
    out.x = (r.x - f.x) / l; out.z = (r.z - f.z) / l;
    return true;
  }

  private integrate(f: Fighter, dt: number): void {
    let sp = f.wantSpeed;
    let dx = f.wantX, dz = f.wantZ;
    const st = f.st;
    if (sp > 0 && (f.sc ? f.sc.wayRound(f, this.tmpP) : this.round(f, this.tmpP))) { dx = this.tmpP.x; dz = this.tmpP.z; }
    if (st === S.Windup) {
      // lunge a short step into the blow, towards where the fighter faces
      sp = f.t < f.dur * 0.9 ? f.lunge : 0;
      dx = Math.sin(f.yaw); dz = Math.cos(f.yaw);
      const t = f.target;
      if (t && gap(f, t) < Math.max(0.2, (f.move?.own?.reach ?? f.gear.weapon.reach) * 0.55)) sp = 0;
    } else if (st === S.Hit || st === S.Stagger || st === S.Down || st === S.Dead || st === S.Reload || st === S.Yield || st === S.Shoot) {
      sp = st === S.Stagger ? -0.8 : 0;
      if (st === S.Stagger) { dx = Math.sin(f.yaw); dz = Math.cos(f.yaw); if (f.t > 0.4) sp = 0; }
    } else if (st === S.Recover) sp *= 0.25;
    else if (st === S.Block) sp *= 0.5;
    else if (st === S.Draw || st === S.Aim) sp *= 0.45;
    else if (st === S.Dodge) {
      const k = clamp(1 - f.t / Math.max(0.01, f.dur), 0, 1);
      sp = 5.2 * Math.sqrt(k);
      dx = f.dodgeDx; dz = f.dodgeDz;
    }
    if (sp > 0) sp *= this.mobility(f);
    if (st === S.Windup || st === S.Dodge || sp < 0) f.pace = Math.abs(sp);
    else {
      const up = f.mounted ? 6 : f.isAnimal ? 14 : 13, down = f.mounted ? 12 : 26;
      f.pace += clamp(sp - f.pace, -down * dt, up * dt);
      sp = f.pace;
    }
    f.speed = Math.abs(sp);
    f.moving = sp > 0.2;
    // facing
    if (!Number.isNaN(f.wantYaw) && st !== S.Down && st !== S.Dead && st !== S.Dodge && st !== S.Stagger && st !== S.Hit && f.role !== R.Climb) {
      const rate = (st === S.Windup || st === S.Recover ? 4.5 : 9.5) * clamp(1 + 0.02 * (f.agi - 10), 0.7, 1.3);
      f.yaw = turnTo(f.yaw, f.wantYaw, rate * dt);
    }
    if (f.freeWalk) {
      if (Math.abs(sp) > 1e-3) this.alongWalk(f, dx * sp * dt, dz * sp * dt);
      f.vx = (f.x - f.px) / dt; f.vz = (f.z - f.pz) / dt;
      return;
    }
    if (f.yFixed) {
      // on a ladder, a wall station or the wall-walk: the storm sets his height; on the walk he may step along it
      if (f.onWall && f.station && Math.abs(sp) > 1e-3) this.walkTheWall(f, dx * sp * dt, dz * sp * dt);
      else f.speed = 0;
      f.vx = (f.x - f.px) / dt; f.vz = (f.z - f.pz) / dt;
      if (f.station) f.y = f.station.y;
      return;
    }
    if (Math.abs(sp) > 1e-3) this.move(f, dx * sp * dt, dz * sp * dt);
    if (f.pushX !== 0 || f.pushZ !== 0) {
      // carried back by the blow that struck him, his feet catching up
      this.move(f, f.pushX * dt, f.pushZ * dt);
      const k = Math.exp(-PUSH_FADE * dt);
      f.pushX *= k; f.pushZ *= k;
      if (Math.abs(f.pushX) + Math.abs(f.pushZ) < 0.08) f.pushX = f.pushZ = 0;
    }
    this.separate(f, dt);
    f.vx = (f.x - f.px) / dt; f.vz = (f.z - f.pz) / dt;
    f.y = this.within(f) ? this.nav!.floorY!(f.x, f.z, f.y) : this.groundY(f.x, f.z);
  }

  /** Is he fighting under a roof? Only asked in a fight that began there (or has the player inside): the field pays nothing for it. */
  private within(f: Fighter): boolean {
    const nav = this.nav;
    if (!nav?.floorY || !nav.interiorAt || f.mounted) return false;
    const fight = this.fights.get(f.fight);
    return !!fight?.indoors && nav.interiorAt(f.x, f.z, f.y) >= 0;
  }

  /** A step along the wall-walk: only along the wall, and not far from the station he came to. */
  /** Does he stand on a wall-walk (outside a storm, whose scene keeps its own men up there)? */
  private upOnWalk(x: number, z: number, y: number): boolean {
    const top = y > this.groundY(x, z) + 1.6 ? this.nav?.walkTopAt?.(x, z, y) ?? NaN : NaN;
    return top === top && Math.abs(top - y) < 0.8;
  }
  private readonly walkOut = { x: 0, z: 0, y: 0, blocked: false, fell: false };
  /** A step along the wall-walk: held to it by the parapets, and on through a tower to the wall beyond it. */
  private alongWalk(f: Fighter, dx: number, dz: number): void {
    const nav = this.nav, o = this.walkOut;
    if (!nav?.walkMove) return;
    nav.walkMove(f.x, f.z, dx, dz, f.y, o);
    if (o.fell) { f.freeWalk = f.onWall = false; f.y = this.groundY(f.x, f.z); return; }
    const t = o.blocked ? f.target : null;
    if (t) {
      const far = nav.beyondTower?.(f.x, f.z, f.y, dx, dz);
      if (far && Math.hypot(far.x - t.x, far.z - t.z) < Math.hypot(f.x - t.x, f.z - t.z) - 1) { f.x = far.x; f.z = far.z; f.y = far.y; return; }
    }
    f.x = o.x; f.z = o.z; f.y += clamp(o.y - f.y, -0.12, 0.12);
  }

  private walkTheWall(f: Fighter, dx: number, dz: number): void {
    const st = f.station!;
    const tx = Math.cos(st.yaw), tz = -Math.sin(st.yaw);
    const along = dx * tx + dz * tz;
    const nx = f.x + tx * along, nz = f.z + tz * along;
    if (Math.hypot(nx - st.x, nz - st.z) > 9) return;
    f.x = nx; f.z = nz;
  }

  /** How well the body moves: legs, wounds, tiredness and weight on the back (worked out a few times a second, not every step). */
  mobility(f: Fighter): number {
    if (f.mobT > this.time) return f.mobV;
    f.mobT = this.time + 0.2 + (f.key % 5) * 0.03;
    f.mobV = this.mobilityNow(f);
    return f.mobV;
  }

  private mobilityNow(f: Fighter): number {
    let m = clamp(1 + 0.02 * (f.agi - 10), 0.85, 1.12);
    if (f.person) {
      m *= this.env.book.mobility(f.person);
      m *= clamp(1 - f.gear.worn * 0.004, 0.7, 1);
      if (f.mounted && f.mountHp > 0 && f.mountHp < 55) m *= 0.6 + 0.4 * (f.mountHp / 55);
    } else if (f.beastMax > 0 && f.beastHp < f.beastMax * 0.4) m *= 0.8;
    if (f.stamina < 5) m *= 0.8;
    return m;
  }

  move(f: Fighter, dx: number, dz: number): void {
    if (f.sc && !f.onWall) {
      // a shut gate is solid and a fallen wall is open, whatever the navigation says
      if (f.sc.move(f, dx, dz, this.tmpP)) return;
      dx = this.tmpP.x; dz = this.tmpP.z;
    }
    const nav = this.nav;
    if (nav) {
      // inside a building he goes by its walls and doors, not by its outline
      if (this.within(f)) nav.move(f.x, f.z, dx, dz, f.radius, this.mr, f.y); else nav.move(f.x, f.z, dx, dz, f.radius, this.mr);
      f.x = this.mr.x; f.z = this.mr.z;
    } else { f.x += dx; f.z += dz; }
  }

  /** Bodies do not overlap: a soft push apart from everyone within touching distance. */
  private separate(f: Fighter, dt: number): void {
    const list = this.fighters;
    let sx = 0, sz = 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o === f || o.gone || o.st === S.Dead || o.st === S.Down) continue;
      const ddx = f.x - o.x, ddz = f.z - o.z;
      const rr = f.radius + o.radius + 0.06;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 0.01;
      const push = (rr - d) / rr;
      sx += (ddx / d) * push; sz += (ddz / d) * push;
    }
    if (sx !== 0 || sz !== 0) this.move(f, sx * 2.6 * dt, sz * 2.6 * dt);
  }

  // ---- bleeding ----

  private bleedT = 0;
  private bleed(dt: number): void {
    this.bleedT += dt;
    if (this.bleedT < 0.25) return;
    const span = this.bleedT;
    this.bleedT = 0;
    const book = this.env.book;
    for (const f of this.fighters.slice()) {
      if (f.burn > 0 && f.st !== S.Dead) this.sear(f, span);
      if (!f.person || f.st === S.Dead) continue;
      const p = f.person;
      if (p.death) continue;
      if (book.isHurt(p.id)) book.advance(p, span, f.fight ? 'battle' : 'violence');
      if (p.death) this.markDead(f, f.killedBy !== null ? this.byKey.get(f.killedBy) ?? null : this.lastAttackerOf(f));
    }
  }

  /** He burns: it hurts, and it shakes him; a roll on the ground puts it out. It takes a wound to kill, the fire alone does not. */
  private sear(f: Fighter, span: number): void {
    f.burn = f.st === S.Dodge ? 0 : Math.max(0, f.burn - span);
    this.env.fx.add('fire', f.x, f.y + f.height * 0.6, f.z, 0.22);
    const p = f.person;
    if (!p) { f.beastHp = Math.max(1, f.beastHp - f.beastMax * 0.05 * span); f.morale -= 14 * span; return; }
    p.health.hp = Math.max(Math.min(p.health.hp, 0.04), p.health.hp - (0.035 * span) / Math.max(1, (p.might?.hp ?? 1) * 0.6));
    f.morale -= 9 * span;
    this.env.ctx.state.touch(p);
  }

  private lastAttackerOf(f: Fighter): Fighter | null {
    const fight = this.fights.get(f.fight);
    if (!fight) return null;
    return this.nearestEnemy(f, fight, false);
  }

  // ---- projectiles ----

  private stepProjectiles(dt: number): void {
    const proj = this.env.proj;
    if (proj.flying.length === 0 && proj.landed.length === 0) return;
    const nav = this.nav;
    proj.step(dt, (x, z) => this.groundY(x, z), nav ? (x, y, z) => !nav.walkable(x, z) && !(this.anyIndoors && !!nav.interiorAt && nav.interiorAt(x, z, y - 1.2) >= 0) : null, (s, x0, y0, z0, x1, y1, z1) => this.shotHits(s, x0, y0, z0, x1, y1, z1));
  }

  private shotHits(s: import('./projectiles').Shot, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
    if (s.kind === 'stone') return false; // engines' stones come down where they come down (onLand)
    let bestT = 2;
    let victim: Fighter | null = null;
    let hitY = 0;
    const dx = x1 - x0, dz = z1 - z0, dy = y1 - y0;
    const len2 = dx * dx + dz * dz;
    const list = this.fighters;
    const from = this.byKey.get(s.shooter);
    const scene = this.fights.get(s.fight)?.scene;
    const wallT = scene ? scene.blocksShot(this.byKey.get(s.shooter) ?? null, x0, y0, z0, x1, y1, z1) : -1;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.gone || f.st === S.Dead || f.key === s.shooter && s.age < 0.25) continue;
      if (f.st === S.Yield) continue;
      // an arrow loosed at game is for game: whoever is out hunting looks where she shoots (Maud killed the hero twice over one deer)
      if (s.hunt && !f.isAnimal) continue;
      // and nobody on his own side shoots the player in the back
      if (f.isPlayer && from && !from.isPlayer && f.fight !== 0 && from.fight === f.fight && from.side === f.side) continue;
      // closest approach in the ground plane
      let t = len2 > 1e-9 ? ((f.x - x0) * dx + (f.z - z0) * dz) / len2 : 0;
      t = clamp(t, 0, 1);
      const cx = x0 + dx * t, cz = z0 + dz * t;
      const rr = f.radius + 0.12;
      if ((cx - f.x) * (cx - f.x) + (cz - f.z) * (cz - f.z) > rr * rr) continue;
      const cy = y0 + dy * t;
      const foot = f.y;
      const top = f.st === S.Down ? foot + 0.45 : foot + f.height + (f.mounted ? SADDLE : 0);
      if (cy < foot - 0.05 || cy > top + 0.08) continue;
      if (wallT >= 0 && t > wallT) continue; // behind a wall
      if (t < bestT) { bestT = t; victim = f; hitY = cy; }
    }
    if (!victim && wallT >= 0) {
      // the arrow meets the wall
      s.x = x0 + dx * wallT; s.y = y0 + dy * wallT; s.z = z0 + dz * wallT;
      this.env.fx.add('chips', s.x, s.y, s.z, 0.5);
      return true;
    }
    if (victim && scene && scene.roofed(victim) && hash3(s.id, victim.key, 7) % 100 < 72) {
      // the ram's roof turns it aside
      s.x = x0 + dx * bestT; s.y = hitY; s.z = z0 + dz * bestT;
      this.env.fx.add('chips', s.x, s.y, s.z, 0.4);
      return true;
    }
    if (!victim) return this.bystanderHit(s, x0, z0, y0, dx, dy, dz, len2);
    const shooter = this.byKey.get(s.shooter) ?? null;
    s.x = x0 + dx * bestT; s.y = hitY; s.z = z0 + dz * bestT;
    return arrowStrike(this, s, shooter, victim, hitY);
  }

  /** A stray arrow: anyone standing in its path who is not fighting is hit (bystanders, children, the shooter's own side). */
  private bystanderHit(s: import('./projectiles').Shot, x0: number, z0: number, y0: number, dx: number, dy: number, dz: number, len2: number): boolean {
    const zone = this.env.zone;
    if (!zone || s.straw) return false; // (they know better than to stand before the straw)
    const state = this.env.ctx.state;
    let best: { a: ZoneAgent; t: number; cy: number; p: Person } | null = null;
    if (!s.hunt) for (const a of zone.agents()) {
      if (!a.visible || a.personId === s.shooter || this.byKey.has(a.personId)) continue;
      const t = len2 > 1e-9 ? clamp(((a.x - x0) * dx + (a.z - z0) * dz) / len2, 0, 1) : 0;
      const cx = x0 + dx * t, cz = z0 + dz * t;
      if ((cx - a.x) * (cx - a.x) + (cz - a.z) * (cz - a.z) > 0.4 * 0.4) continue;
      const p = state.persons.get(a.personId);
      if (!p || p.death) continue;
      const cy = y0 + dy * t;
      const height = ageYears(p, this.absDay) < 12 ? 1.1 : 1.7;
      if (cy < a.y - 0.05 || cy > a.y + height + 0.08) continue;
      if (!best || t < best.t) best = { a, t, cy, p };
    }
    // the beasts in its path: a deer at the wood's edge, a sheep on the common
    const shooterF = this.byKey.get(s.shooter) ?? null;
    if (shooterF?.isPlayer || s.hunt) {
      for (const an of zone.animals()) {
        const b = an as unknown as BeastBody & { claimed?: boolean };
        if (b.claimed || b.dead || this.byKey.has(BEAST_KEY_BASE + an.id)) continue;
        const t = len2 > 1e-9 ? clamp(((an.x - x0) * dx + (an.z - z0) * dz) / len2, 0, 1) : 0;
        const cx = x0 + dx * t, cz = z0 + dz * t;
        const big = an.kind === 'horse' || an.kind === 'ox' || an.kind === 'cow' || an.kind === 'deer';
        const r = big ? 0.75 : 0.5;
        if ((cx - an.x) * (cx - an.x) + (cz - an.z) * (cz - an.z) > r * r) continue;
        const cy = y0 + dy * t;
        if (cy < b.y - 0.1 || cy > b.y + (big ? 1.8 : 1)) continue;
        if (best && best.t <= t) continue;
        s.x = cx; s.y = cy; s.z = cz;
        this.env.shotBeast?.(an, s.dmg * (0.9 + 0.2 * this.rng.next()) * (shooterF?.person?.might?.dmg ?? 1), shooterF, s.x0, s.z0);
        return true;
      }
    }
    if (!best) return false;
    const { a, t, cy, p } = best;
    s.x = x0 + dx * t; s.y = cy; s.z = z0 + dz * t;
    const rel = (cy - a.y) / (ageYears(p, this.absDay) < 12 ? 1.1 : 1.7);
    const where: HitLocation = rel > 0.86 ? 'head' : rel > 0.5 ? 'torso' : this.rng.next() < 0.5 ? 'leg_l' : 'leg_r';
    const flown = Math.hypot(s.x - s.x0, s.z - s.z0);
    const fall = clamp(1 - 0.45 * (flown / s.range) * (flown / s.range), 0.4, 1);
    const maxHp = maxHpOf(p);
    this.env.book.inflict(p, shapeWound(this.rng, where, 'arrow', s.dmg * fall * (0.92 + 0.16 * this.rng.next()), maxHp), 'a stray arrow', 'violence');
    this.env.fx.add('blood', s.x, s.y, s.z, 0.8);
    const shooter = this.byKey.get(s.shooter);
    if (shooter?.isPlayer && this.env.shotBystander) {
      if (p.death) this.env.ctx.events.emit('slain', { victim: p.id, killer: shooter.personId, elite: false, x: a.x, z: a.z });
      this.env.shotBystander(p.id, shooter);
    } else if (shooter?.isPlayer) {
      this.env.notify('warn', `Your arrow strikes ${fullName(p)}, who was only standing by!`, shooter.personId);
      this.env.social?.adjustOpinion(p.id, shooter.personId, -30, 'shot me');
      if (shooter.person) { shooter.person.rep.honour = Math.max(-100, shooter.person.rep.honour - 6); state.touch(shooter.person); }
    }
    return true;
  }

  // ---------------------------------------------------------------------------------------------
  // Ending
  // ---------------------------------------------------------------------------------------------

  private checkFights(span: number): void {
    for (const fight of [...this.fights.values()]) {
      if (fight.ended || fight.scene?.muster) continue;
      fight.t += span;
      fight.quiet += span;
      if (fight.fresh) feed(this, fight, span);
      this.updateMorale(fight);
      // the player knocked off his feet, with the strength to get up again, is not beaten yet (a duel and an arrest end there)
      const up = fight.reason !== 'duel' && fight.reason !== 'bout' && fight.intent === 'kill';
      const alive = fight.sides.map((s) => s.members.filter((m) => (m.active || (up && m.isPlayer && m.st === S.Down && this.canRise(m))) && !m.gone).length);
      const standing = alive.filter((n, i) => n > 0 || waitingOf(fight, i) > 0).length;
      let why: string | null = null;
      if (standing <= 1) why = standing === 1 ? 'won' : 'mutual';
      else if (fight.quiet > fight.quietEnd) why = 'stalemate';
      else if (fight.t > fight.maxSeconds) why = 'stalemate';
      else {
        const b = this.env.playerBody();
        if (b && !fight.playerIn && dist(b.x, b.z, fight.at.x, fight.at.z) > DISPERSE_RADIUS) why = 'dispersed';
      }
      if (!why && checkHold(this, fight)) why = 'taken';
      if (!why && beatenOff(this, fight)) why = 'beaten off';
      if (!why && this.gotAway(fight, span)) { if (this.leaveFight(fight)) why = 'escaped'; else continue; }
      if (why) this.endFight(fight, why);
    }
  }

  /** Has the player put enough ground between himself and all of them? */
  private gotAway(fight: Fight, span: number): boolean {
    const pf = this.player;
    if (!fight.playerIn || !pf || pf.fight !== fight.id || !pf.active || fight.indoors || fight.scene || fight.cmd || fight.hold || STAND.has(fight.reason)) return false;
    let near = Infinity;
    for (let si = 0; si < fight.sides.length; si++) {
      if (si === pf.side) continue;
      for (const e of fight.sides[si].members) if (e.active && !e.gone && !e.fled) near = Math.min(near, Math.hypot(e.x - pf.x, e.z - pf.z));
    }
    fight.clear = near > CLEAR_AWAY ? fight.clear + span : 0;
    return fight.clear >= CLEAR_FOR;
  }

  /** He is out of it. True when the fight was his own (his people break off with him); in somebody else's the others fight on. */
  private leaveFight(fight: Fight): boolean {
    const pf = this.player!;
    const side = fight.sides[pf.side];
    this.env.notify('info', pf.mounted ? 'You leave them in your dust.' : 'You have got away from them.', pf.personId);
    if (side.faction === 'player' || !side.members.some((m) => m !== pf && m.active && !m.gone)) return true;
    side.members = side.members.filter((m) => m !== pf);
    pf.fight = 0; pf.target = null;
    if (pf.st !== S.Dead && pf.st !== S.Down) this.toIdle(pf);
    fight.playerIn = false;
    for (const s of fight.sides) for (const m of s.members) if (m.target === pf) { m.target = null; m.retarget = 0; }
    this.env.fightsChanged();
    return false;
  }

  /** Courage rises and falls with the odds. */
  private updateMorale(fight: Fight): void {
    for (const side of fight.sides) {
      const mine = side.members.filter((m) => m.active).length + waitingOf(fight, fight.sides.indexOf(side));
      let theirs = 0;
      for (const [i, o] of fight.sides.entries()) if (o !== side) theirs += o.members.filter((m) => m.active).length + waitingOf(fight, i);
      for (const f of side.members) {
        if (!f.active) continue;
        const hp = f.person ? f.person.health.hp : f.beastMax > 0 ? f.beastHp / f.beastMax : 1;
        // the odds, as a ratio: a handful against a crowd breaks, an army that has lost a few does not
        const ratio = mine / Math.max(1, theirs);
        const oddsTerm = ratio < 1 ? 36 * Math.pow(1 - ratio, 1.2) : -6 * Math.min(1, ratio - 1);
        const target = f.moraleBase - 48 * Math.pow(1 - clamp(hp, 0, 1), 1.4) - oddsTerm
          - (f.person ? 14 * this.env.book.limbPenalty(f.personId, 'legs') : 0);
        // morale drifts to the level the situation deserves; blows and deaths push it down at once (see strike/markDead)
        f.morale += clamp(target - f.morale, -1.5, 1.2);
      }
    }
  }

  endFight(fight: Fight, why: string): void {
    if (fight.ended) return;
    fight.ended = true;
    const env = this.env;
    const state = env.ctx.state;
    const live = fight.sides.map((s) => s.members.filter((m) => m.active && !m.gone));
    let winnerSide = -1;
    if (why === 'won') winnerSide = live.findIndex((l) => l.length > 0);
    // the garrison gave up: the place is the besiegers'
    if (why === 'taken' && fight.hold) winnerSide = fight.hold.attackers;
    if (why === 'beaten off' && fight.hold) winnerSide = fight.hold.defenders;
    const result: FightResult = {
      id: fight.id, winner: winnerSide >= 0 ? fight.sides[winnerSide].faction : null,
      dead: [], wounded: [], captured: [], fled: [],
    };
    if (fight.hold && winnerSide === fight.hold.attackers) result.taken = fight.hold.taken || 'garrison';
    if (why === 'escaped') result.escaped = true;
    for (let si = 0; si < fight.sides.length; si++) {
      for (const f of fight.sides[si].members) {
        if (f.person) {
          const p = f.person;
          if (p.death) { result.dead.push(p.id); continue; }
          if (f.fled || f.gone) result.fled.push(p.id);
          else if (env.book.isHurt(p.id)) result.wounded.push(p.id);
          // the beaten noble who yielded (or was struck down) is taken for ransom; a patrol takes anyone it has beaten or who gave up
          const taken = winnerSide >= 0 && winnerSide === fight.subdueSide;
          if (winnerSide >= 0 && si !== winnerSide && (f.yielded || f.st === S.Down) && !f.fled && !p.flags.needed && (taken || (fight.yieldAllowed && p.rankTier >= 5))) {
            const captor = this.captorFor(f, live[winnerSide]);
            if (captor && captor.person) result.captured.push({ captive: p.id, captor: captor.personId });
          }
        } else if (f.beastHp <= 0) { /* beasts die in the dirt */ }
      }
    }
    // no quarter in a fight to the death: the beaten side's men lying on the field (not taken for ransom) are finished
    if (winnerSide >= 0 && fight.intent === 'kill' && fight.reason !== 'duel' && fight.reason !== 'bout' && fight.reason !== 'assault') {
      for (let si = 0; si < fight.sides.length; si++) {
        if (si === winnerSide) continue;
        for (const f of fight.sides[si].members) {
          const p = f.person;
          if (!p || p.death || f.isPlayer || p.flags.player || p.flags.tale || p.flags.needed || f.st !== S.Down || f.fled) continue;
          if (result.captured.some((c) => c.captive === p.id)) continue;
          env.book.kill(p, 'battle');
          if (!p.death) continue;
          this.markDead(f, this.captorFor(f, live[winnerSide]));
          result.dead.push(p.id);
          result.wounded = result.wounded.filter((id) => id !== p.id);
        }
      }
    }
    for (const c of result.captured) {
      const captive = state.persons.get(c.captive);
      if (!captive) continue;
      captive.flags.captive = true;
      state.touch(captive);
      // bound up by his captors: the patrol's man does what he can
      const captor = state.persons.get(c.captor);
      if (captor && fight.subdueSide >= 0) env.book.tend(captive, skillOf(captor, 'medicine'), this.rng);
      const ransom = ransomOf(captive);
      env.ctx.events.emit('captured', { captive: c.captive, captor: c.captor, ransom });
      state.log(this.absDay, 'captured', `${fullName(captive)} yielded and was taken for ransom.`, [c.captive, c.captor]);
    }
    // everyone goes back to their lives; those struck down are left lying a while
    for (const side of fight.sides) for (const f of side.members) {
      // (only those still beaten down by their wounds: a man merely knocked off his feet gets up and goes)
      if (f.st === S.Down && f.person && !f.person.death && !f.isPlayer && env.book.downBy(f.personId) === 'wounds' && (f.summonedByUs || !this.env.zone?.agent(f.personId))) this.addCorpse(f);
      f.fight = 0;
      if (f.mounted && !f.isPlayer) this.dismount(f);
      if (f.isPlayer) { f.target = null; if (f.st !== S.Dead && f.st !== S.Down) this.toIdle(f); continue; }
      if (f.spill) { const a = f.person ? this.env.zone?.agent(f.personId) : null; if (a) { a.x = f.x; a.y = f.y; a.z = f.z; } f.spill = undefined; }
      this.free(f);
      if (!f.isAnimal || f.st === S.Dead) { /* keep the fighter record until swept */ }
      f.gone = true;
    }
    fight.scene?.dispose();
    env.fightEnded?.(fight, result);
    this.fights.delete(fight.id);
    this.lastResult = result;
    env.fightsChanged();
    env.ctx.events.emit('fightEnded', result);
    for (const fn of [...this.endListeners]) fn(result);
  }

  private captorFor(captive: Fighter, winners: readonly Fighter[]): Fighter | null {
    let best: Fighter | null = null;
    let bd = Infinity;
    for (const w of winners) {
      if (!w.person) continue;
      const d = Math.hypot(w.x - captive.x, w.z - captive.z);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }

  /** Drops finished fighters from the list. */
  private sweep(): void {
    const list = this.fighters;
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.gone && f.fight === 0) { this.byKey.delete(f.key); if (f.isAnimal) this.beasts.delete(f.animalId); continue; }
      list[w++] = f;
    }
    list.length = w;
  }

  // ---------------------------------------------------------------------------------------------
  // Bodies: writing the fighters into the zone's agents and beasts
  // ---------------------------------------------------------------------------------------------

  private writeBodies(dt: number): void {
    const zone = this.env.zone;
    if (!zone) return;
    const list = this.fighters;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.external || f.fight === 0 || f.gone) continue;
      if (f.person) {
        const a = zone.agent(f.personId);
        if (!a) continue;
        this.writeAgent(f, a, dt);
      } else {
        const an = this.beasts.get(f.animalId);
        if (an) this.writeBeast(f, an, dt);
      }
    }
  }

  private writeAgent(f: Fighter, a: ZoneAgent, dt: number): void {
    const b = a as unknown as ZoneAgent & BodyExtras;
    a.x = f.x; a.z = f.z; a.y = f.y; a.yaw = f.yaw;
    if (f.spill) {
      // on his way out of the saddle
      const q = spillAt(f.spill, this.time);
      if (q) { a.x += (f.spill.x - f.x) * q.k; a.z += (f.spill.z - f.z) * q.k; a.y += q.y; } else f.spill = undefined;
    }
    a.speed = f.speed;
    a.activity = 'fight';
    b.dx = f.x - f.px; b.dz = f.z - f.pz; b.dy = 0;
    const d = a.draw;
    d.anim = f.anim;
    d.animTime = this.clipTime(f, dt);
    d.animVariant = f.st === S.Windup || f.st === S.Recover ? f.variant : f.st === S.Hit || f.st === S.Stagger || f.st === S.Dodge || f.st === S.Down ? f.react : 0;
    // the way the feet go against the way he faces: a man circling steps sideways, one giving ground steps back
    const vx = f.x - f.px, vz = f.z - f.pz;
    d.moveYaw = !f.mounted && f.speed > 0.25 && vx * vx + vz * vz > 1e-6 ? normAngle(Math.atan2(vx, vz) - f.yaw) : 0;
    d.fightStance = f.person !== null && f.st !== S.Dead && f.st !== S.Down && f.st !== S.Flee && f.st !== S.Yield;
    d.moveSpeed = f.st === S.Idle || f.st === S.Block || f.st === S.Recover || f.st === S.Draw || f.st === S.Aim ? f.speed : 0;
    const h = f.hands();
    d.mainHand = h.main; d.offHand = h.off;
    if (f.mounted) this.writeRider(f, d);
    d.aimPitch = f.st === S.Aim || f.st === S.Draw || f.st === S.Shoot ? f.pitch : undefined;
    d.lookYaw = 0;
    d.highlight = 0;
    if (f.person) {
      const b = d.badge ?? (d.badge = { level: 1 });
      b.level = f.person.lvl ?? f.person.might?.level ?? 1;
      b.hp = clamp(f.person.health.hp, 0, 1); b.max = f.maxHp; b.foe = this.foeOfPlayer(f); b.struck = f.struck;
    }
    d.carry = 'none';
    d.back = f.gear.ranged && !f.rangedOut() ? 'quiver' : 'none';
  }

  /** A rider on a destrier: the horse is drawn under him and the rider's pose follows its gait. */
  private writeRider(f: Fighter, d: CharacterDrawItem): void {
    const charging = f.st === S.Charge;
    const sp = f.speed;
    const gait = charging || sp > 6.5 ? 'gallop' : sp > 2.6 ? 'trot' : sp > 0.15 ? 'walk' : 'idle';
    const m = d.mount ?? (d.mount = { coat: RIDER_COATS[hash3(f.key, 41) % RIDER_COATS.length], anim: gait, animTime: 0 });
    f.coat = m.coat;
    m.anim = f.rearT > 0 ? 'rear' : gait;
    m.animTime = f.animT;
    // the rider rides unless he is in a blow of his own (a sidearm swing keeps its clip)
    if (f.st === S.Idle || f.st === S.Recover || f.st === S.Block || f.st === S.Charge) {
      d.anim = charging ? 'ride_charge' : gait === 'gallop' ? 'ride_gallop' : gait === 'trot' ? 'ride_trot' : gait === 'walk' ? 'ride_walk' : 'ride_idle';
      d.animTime = f.animT;
    }
    d.moveSpeed = sp;
  }

  private writeBeast(f: Fighter, an: ZoneAnimal, _dt: number): void {
    const b = an as unknown as BeastBody;
    b.x = f.x; b.z = f.z; b.y = f.y; b.yaw = f.yaw;
    b.dx = f.x - f.px; b.dz = f.z - f.pz; b.dy = 0;
    const d = an.draw;
    d.moveSpeed = f.speed;
    d.animTime = f.animT;
    switch (f.st) {
      case S.Dead: case S.Down: d.anim = 'dead'; break;
      case S.Windup: case S.Recover: d.anim = 'attack'; break;
      case S.Hit: case S.Stagger: d.anim = 'hit'; break;
      default: d.anim = f.speed > 4.5 ? 'run' : f.speed > 1.8 ? 'trot' : f.speed > 0.3 ? 'walk' : 'idle';
    }
    if (f.st === S.Windup) d.animTime = f.t;
  }

  /**
   * Clip time for the draw item. Looping combat clips start at a per-person phase (the animator adds
   * `(seed % 17) × 0.13` s and plays at a per-person tempo), so the clock is skewed to make the visible
   * blow land when the damage does.
   */
  clipTime(f: Fighter, _dt: number): number {
    if (f.st === S.Windup || f.st === S.Recover) {
      // the clip is fitted to the blow (hero pass, smoother fighting): the windup plays the clip from its start to the moment of
      // impact, however quick or slow the arm; the recovery plays the follow-through and the return to the guard, so the next
      // blow or the guard takes up from where the blade is
      const { off, tempo } = loopPhase(f.key);
      const impactClip = f.attackKey === 'overhead' ? 0.5 : f.attackKey === 'thrust' ? 0.4 : 0.45;
      const clipEnd = (f.attackKey === 'thrust' ? 0.9 : 1.1) - 0.06;
      const k = clamp(f.t / Math.max(0.05, f.dur), 0, 1);
      // off a shield the blade springs back the way it came
      if (f.rebound && f.st === S.Recover) return (impactClip * (1 - 0.8 * (1 - (1 - k) * (1 - k))) - off) / tempo;
      const c = f.st === S.Windup ? impactClip * k : impactClip + (clipEnd - impactClip) * k;
      return (c - off) / tempo;
    }
    if (f.anim === 'block') return f.animT - loopPhase(f.key).off / loopPhase(f.key).tempo;
    return f.animT;
  }

  // ---------------------------------------------------------------------------------------------
  // Queries
  // ---------------------------------------------------------------------------------------------

  anyFight(): boolean { return this.fights.size > 0; }

  // ---------------------------------------------------------------------------------------------
  // War: groups, orders and the storm (docs/WAR.md)
  // ---------------------------------------------------------------------------------------------

  /** The fight the player is in, if it has a command layer. */
  private playerFight(): Fight | null {
    const pf = this.player;
    const fight = pf && pf.fight ? this.fights.get(pf.fight) : undefined;
    if (fight?.cmd) return fight;
    // the player may be standing by: use the fight nearest him that has troops
    const b = this.env.playerBody();
    let best: Fight | null = null;
    let bd = 400;
    for (const f of this.fights.values()) {
      if (!f.cmd || f.ended) continue;
      const d = b ? dist(b.x, b.z, f.at.x, f.at.z) : 0;
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  /** The troop groups of the fight near the player: his commanded men, or the enemy's in sight. */
  groups(side: 'own' | 'enemy'): readonly BattleGroupView[] {
    const fight = this.playerFight();
    if (!fight?.cmd) return NO_GROUPS;
    const b = this.env.playerBody();
    return fight.cmd.views(side, b?.x ?? fight.at.x, b?.z ?? fight.at.z);
  }

  /** An order to the player's commanded men of a group. */
  orderGroup(key: GroupKey, order: GroupOrder): { ok: boolean; reason?: string } {
    const fight = this.playerFight();
    const cmd = fight?.cmd;
    if (!fight || !cmd) return { ok: false, reason: 'There is no battle to command' };
    const groups = cmd.commanded(key);
    if (groups.length === 0) return { ok: false, reason: cmd.playerSide < 0 ? 'You command no one here' : 'No one is left in that group' };
    let ok = false;
    let reason: string | undefined;
    for (const g of groups) {
      const r = cmd.give(g, order, true);
      if (r.ok) ok = true; else reason = r.reason;
    }
    return ok ? { ok: true } : { ok: false, reason };
  }

  /** The storm near the player, for the HUD. */
  /** The besiegers' tasks changed in the middle of a storm. */
  retask(fight: number, tasks: Record<number, number>, companies?: Record<number, number>): void {
    this.fights.get(fight)?.scene?.retask(tasks, companies);
  }

  /** Their houses burn behind them: the defenders of the place lose heart. */
  dismay(settlement: number, by: number): void {
    for (const f of this.fights.values()) {
      if (!f.scene || f.ended || f.scene.sid !== settlement) continue;
      for (const m of f.sides[f.scene.defenderSide].members) if (m.active && !m.isPlayer) m.morale = Math.max(5, m.morale - by);
    }
  }

  ladderSide(side: number): { ok: boolean; reason?: string } {
    for (const f of this.fights.values()) if (f.scene && !f.ended) return f.scene.ladderSide(side);
    return { ok: false, reason: 'There is no storm' };
  }

  mustering(): boolean {
    for (const f of this.fights.values()) if (f.playerIn && !f.ended && f.scene?.muster) return true;
    return false;
  }

  siegeStatus(): SiegeStatus | null {
    for (const f of this.fights.values()) if (f.scene && !f.ended) return f.scene.status();
    return null;
  }

  /** The siege works of every storm (the `siegeWorks` view source). */
  siegeWorkDraws(): readonly SiegeWorkDrawItem[] {
    let n = 0;
    for (const f of this.fights.values()) if ((f.scene || f.field) && !f.ended) n++;
    if (n === 0) return NO_WORKS;
    if (n === 1) { for (const f of this.fights.values()) if ((f.scene || f.field) && !f.ended) return (f.scene ?? f.field)!.draws(); }
    const out = this.workView;
    out.length = 0;
    for (const f of this.fights.values()) if ((f.scene || f.field) && !f.ended) for (const d of (f.scene ?? f.field)!.draws()) out.push(d);
    return out;
  }
  private readonly workView: SiegeWorkDrawItem[] = [];

  fightNearPlayer(): boolean {
    for (const f of this.fights.values()) if (f.playerIn) return true;
    const b = this.env.playerBody();
    if (!b) return this.fights.size > 0;
    // (another man's quarrel: only when it is close by, and still going on)
    for (const f of this.fights.values()) if (!f.ended && f.quiet < 15 && dist(b.x, b.z, f.at.x, f.at.z) < 55) return true;
    return false;
  }

  /** Called when the player's character changes or the run ends. */
  reset(): void {
    for (const fight of [...this.fights.values()]) this.endFight(fight, 'dispersed');
    this.fighters.length = 0;
    this.byKey.clear();
    this.beasts.clear();
    this.player = null;
    this.corpses.length = 0;
    this.beastCorpses.length = 0;
    this.env.proj.clear();
  }
}

/** Seconds after a blow's recovery in which the next blow still joins the chain. */
export const COMBO_WINDOW = 0.55;
/** × the windup of a blow meant for the player. */
const TELL = 1.25;
/** The windup of a blow that follows in a chain (×). */
export const COMBO_FLOW = 0.85;
/** The finisher (the third blow of a chain) strikes harder (×). */
export const COMBO_FINISHER = 1.2;
/** How fast the push of a blow dies away (1/s): a man pushed at v m/s is carried v / PUSH_FADE metres. */
export const PUSH_FADE = 7;
/** How many forms each blow has (the clips attack_*, attack_*_1, attack_*_2). */
export const BLOW_FORMS: Record<'slash' | 'overhead' | 'thrust', number> = { slash: 3, overhead: 2, thrust: 3 };

/**
 * The form a blow takes (CharacterDrawItem.animVariant): the place in the chain picks it, so a combo reads as forehand, backhand
 * and a full diagonal finisher; a knife's point goes in low under the ribs first, then rising at the throat, then straight. Men
 * who do not chain still vary their cuts a little (by the blow's serial).
 */
export function blowForm(held: HeldItem, key: 'slash' | 'overhead' | 'thrust', combo: number, serial: number): number {
  const n = BLOW_FORMS[key];
  if (key === 'thrust' && held === 'dagger') return [1, 2, 0][(combo - 1) % 3];
  if (combo <= 1) return key === 'slash' && serial % 4 === 3 ? 1 : 0;
  return (combo - 1) % n;
}

/** Another man's blow: his weapon's own numbers, with what that kind of weapon does besides (at half of what a practised hand gets). */
function plainMove(st: Style, key: AttackKey, form: number, saddle: boolean): Move {
  const like = key === 'overhead' ? st.heavy[0] : st.light[0];
  if (saddle || st.family === 'beast') return { key, form, pace: 1, rest: 1, dmg: 1 };
  return {
    key, form, pace: 1, rest: 1, dmg: 1, reel: (like.reel ?? 0) * 0.5, crush: like.crush ? 1 + (like.crush - 1) * 0.5 : undefined,
    cleave: key === 'slash' && (st.family === 'great' || st.family === 'bill') ? 1 : undefined, unhorse: key === 'thrust' ? undefined : (like.unhorse ?? 0) * 0.5,
  };
}

export function loopPhase(id: number): { off: number; tempo: number } {
  // the character layer's seed is hash3(id, 7919) & 0x7fffffff (assets/characters/layer.ts)
  const seed = hash3(id, 7919) & 0x7fffffff;
  return { off: (seed % 17) * 0.13, tempo: 0.94 + ((seed >>> 3) % 13) * 0.01 };
}

/** Ransom a captive's House can be made to pay: a year of a gentleman's income, by rank (pence). */
export function ransomOf(p: Person): number {
  return [0, 0, 0, 0, 120, 480, 2400, 9000, 24000][p.rankTier] ?? 480;
}

// Imported late: strike.ts needs the Arena type, the arena needs its functions.
import { arrowStrike } from './strike';
void angleDiff; void normAngle; void LOCATION_NAMES;
export type { AnimState, HeldItem, AnimalKind };
