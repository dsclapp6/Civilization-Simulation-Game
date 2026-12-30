// One body in a fight: person or beast. The state machine (windup → blow → recover, guard, dodge, hurt,
// down) is shared by NPCs and the player; only where the intent comes from differs (combat/ai.ts for
// NPCs, combat/playerport.ts for the player). Pure data and small helpers: the arena does the rest.
import type { Move } from './styles';
import { clamp } from '../core/math';
import type { AnimalKind } from '../core/domain';
import type { AnimState, HeldItem } from '../core/view';
import type { Person, PersonId } from '../sim/state';
import type { Gear } from './gear';
import { WEAPONS, type AttackDef, type AttackKey, type WeaponDef } from './weapons';

/** States of the body. */
export const S = {
  Idle: 0, Windup: 1, Recover: 2, Block: 3, Dodge: 4, Hit: 5, Stagger: 6, Down: 7, Dead: 8, Flee: 9, Yield: 10,
  Draw: 11, Aim: 12, Shoot: 13, Reload: 14, Gone: 15, Charge: 16,
} as const;
export type StateId = (typeof S)[keyof typeof S];

/** What a group's order asks of a man this step (command.ts): his own judgement, a place in the formation, an all-out attack, a withdrawal. */
export const D = { Free: 0, Slot: 1, Charge: 2, Retreat: 3 } as const;
export type DirMode = (typeof D)[keyof typeof D];

/** The task his company has in the assault plan (sim/military/plan.ts `TASK_CODE`). */
export const T = { None: 0, Loose: 1, Ram: 2, Ladders: 3, Charge: 4, Reserve: 5 } as const;

/** What a man is doing in a storm (scene.ts): nothing special, pushing a ram, carrying a ladder, climbing one, holding a place on the wall, keeping by the lord before his hall, or out of the gate in a sortie (siegeEvents.ts). */
export const R = { None: 0, Ram: 1, Ladder: 2, Climb: 3, Wall: 4, Stairs: 5, Guard: 6, Sortie: 7, Engine: 8 } as const;

/** The line of a blow or a guard. */
export type Line = 'high' | 'mid' | 'low';
export const LINES: readonly Line[] = ['high', 'mid', 'low'];

/** How much of a blow on `blow` line a guard held on `guard` covers (a shield covers high and mid well, low poorly). */
export function guardCover(guard: Line, blow: Line, shield: boolean): number {
  if (guard === blow) return 1;
  const far = (guard === 'high' && blow === 'low') || (guard === 'low' && blow === 'high');
  const base = far ? 0.25 : 0.7;
  if (!shield) return base;
  // a shield is big: it covers the body whatever the guard, the legs least
  return blow === 'low' ? Math.max(base, 0.55) : Math.max(base, 0.85);
}

export const BEAST_KEY_BASE = 1_000_000_000;

export interface BeastInfo {
  hp: number;
  radius: number;
  height: number;
  run: number;
  walk: number;
  weapon: string;
  /** Chance to slip a blow. */
  evade: number;
  courage: number;
}
export const BEASTS: Partial<Record<AnimalKind, BeastInfo>> = {
  wolf: { hp: 38, radius: 0.32, height: 0.85, run: 6.6, walk: 2.6, weapon: 'wolf_bite', evade: 0.22, courage: 66 },
  boar: { hp: 55, radius: 0.42, height: 0.9, run: 6.2, walk: 2.0, weapon: 'boar_tusk', evade: 0.08, courage: 60 },
  dog: { hp: 25, radius: 0.28, height: 0.6, run: 6.0, walk: 2.0, weapon: 'wolf_bite', evade: 0.15, courage: 55 },
};

export class Fighter {
  readonly key: number;
  readonly person: Person | null;
  readonly personId: PersonId;
  readonly animalId: number;
  readonly animalKind: AnimalKind | null;
  isPlayer = false;
  /** The body is moved by somebody else (the player's controller). */
  external = false;
  side = 0;
  fight = 0;

  /** Burning arrows left to him (0: he has not thought of it; below 0: he will not), the fire he goes to, and the seconds he himself still burns. */
  flame = 0; flameAt: { x: number; z: number } | null = null; burn = 0;

  // ---- body ----
  x = 0; y = 0; z = 0; yaw = 0;
  /** Position at the previous step (extrapolation for the renderer). */
  px = 0; pz = 0;
  vx = 0; vz = 0;
  radius = 0.32;
  height = 1.75;
  /** Speed the AI asked for this step (m/s), written back as the draw item's move speed. */
  speed = 0;
  pitch = 0;

  // ---- state machine ----
  st: StateId = S.Idle;
  /** Seconds in the current state. */
  t = 0;
  /** Planned length of the state (windup, recover, hit stun…). */
  dur = 0;
  anim: AnimState = 'idle';
  animT = 0;
  attackKey: AttackKey = 'slash';
  attack: AttackDef | null = null;
  heavy = false;
  impacted = false;
  /** The way the player's blow goes when it is not the way his body faces (from the saddle he strikes where he looks), or null. */
  strikeYaw: number | null = null;
  /** Seconds the blade of a blow that met nothing still sweeps on (the player's, riding or running past). */
  sweep = 0;
  /** Charge multiplier of a mounted blow (1 = on foot). */
  charge = 1;
  /** Forward speed of a lunge during the windup (m/s). */
  lunge = 0;
  /** Added to the clip time so the visible blow lands when the damage does (seconds, can be negative). */
  animSkew = 0;
  /** Seconds the guard has been up (a fresh guard parries). */
  guardT = 0;
  /** What is left of his shield: points (−1 = not measured yet), and how many it had whole. */
  shieldLeft = -1;
  shieldMax = 0;
  /** The blow under way is a jab: short, quick, meant to slip past a raised shield. */
  jab = false;
  /** His blade is springing back off a shield (in S.Recover): the swing runs backwards. */
  rebound = false;
  /** The line of the blow being thrown (high: at the head, mid: at the body, low: at the legs). */
  line: Line = 'mid';
  /** Where the guard is held: a guard covers its own line fully, the next one partly, the far one hardly at all. */
  guardLine: Line = 'mid';
  /** Seconds left to answer a parry with a riposte (a quicker, surer, harder blow). */
  riposteT = 0;
  /**
   * Hero pass, the chain of blows: the place of the blow under way in a combo (1 the opener, 2 the follow, 3 the finisher) and the
   * seconds left after a blow's recovery to throw the next one into the chain. The form of the blow drawn (animVariant).
   */
  combo = 0;
  comboT = 0;
  variant = 0;
  /** How his weapon throws the blow under way (styles.ts), and the chain of the player's blows so far ('LLH'). */
  move: Move | null = null;
  chain = '';
  /** The player's held blow: how much harder it falls (1 = not held on). */
  power = 1;
  heldOn = 0;
  /** Seconds after a dodge in which a blow is a rushing one. */
  dashT = 0;
  /** Blows another man means to follow this one with at once. */
  follow = 0;
  /** A knife man springs back out of reach after his blows (s). */
  backT = 0;
  /** The form of what his body does when it is struck, thrown back or slips aside (CharacterDrawItem.animVariant). */
  react = 0;
  /** Driven by a blow: the speed he is still carried at (m/s), dying away. */
  pushX = 0; pushZ = 0;
  /** Seconds the guard is thrown wide (by a parry, or drawn by a feint): blows land more surely. */
  openT = 0;
  /** Feints thrown in this fight (the AI reads a habit of feinting). */
  feints = 0;
  /** Seconds of invulnerability left in a dodge. */
  dodgeI = 0;
  /** Seconds since this dodge began (the player's): slipped at the last moment nothing reaches him, too soon and a long point may (strike.ts). */
  dodgeAt = 0;
  dodgeDx = 0; dodgeDz = 0;
  dodgeCd = 0;
  downT = 0;
  /** How long to lie before trying to rise. */
  riseAt = 0;
  /** Seconds to wait before the next blow. */
  cooldown = 0;
  /** The pace he has worked up to (m/s): a horse gathers itself into a gallop, a man into a run. */
  pace = 0;
  /** Ranged: arrow nocked and drawn. */
  nocked = false;
  loaded = true;
  shotsLeft = 0;
  /** Aim of the next shot: a unit vector (set by the player's camera or by the archer's AI). */
  aimDx = 0; aimDy = 0; aimDz = 1;
  aimSet = false;
  /** Extra scatter (rad) the player's wobble adds. */
  wobble = 0;
  /** Seconds the bow has been held drawn. */
  heldDraw = 0;

  // ---- gear and numbers ----
  gear: Gear;
  str = 10; agi = 10; end = 10; per = 10;
  melee = 0; archery = 0;
  maxHp = 80;
  /** Hit points of a beast (people's are Person.health.hp). */
  beastHp = 0;
  beastMax = 0;
  /** × what it bites for: its level (hero runs; 1 = none). */
  beastDmg = 1;
  stamina = 100;
  staminaMax = 100;
  staminaIdle = 0;
  /** Breath the player has lost to blows since the port last passed it to the controller. */
  staminaDebt = 0;

  // ---- mind ----
  target: Fighter | null = null;
  retarget = 0;
  think = 0;
  dtThink = 0.05;
  strafe = 1;
  strafeT = 0;
  aggression = 0.6;
  morale = 60;
  moraleBase = 60;
  fled = false;
  yielded = false;
  /** Seconds since the last time this fighter was struck or struck a blow. */
  lastBlow = 99;
  /** The attacker's windup this fighter has already decided how to answer. */
  answered: Fighter | null = null;
  answeredSerial = -1;
  /** Counts the blows this fighter has started (an opponent answers each only once). */
  serial = 0;
  /** Seconds the guard stays up in a deliberate block (NPCs). */
  guardFor = 0;
  goalX = 0; goalZ = 0; hasGoal = false;
  /** Intent for this step: a unit direction, a speed (m/s) and where to face (NaN = leave it). */
  wantX = 0; wantZ = 0; wantSpeed = 0; wantYaw = NaN;
  slot = 0;
  aimJitter = 0;
  moving = false;
  /** Hero pass, second round (ai.ts): one of the few men pressing his target now; seconds he gives way after a blow. */
  pressing = false;
  turnRest = 0;

  // ---- mounted (the player's horse) ----
  mounted = false;
  mountHp = 0;
  unhorse = false;
  /** Her fall under him (the player's port reads it once). */
  horseDown = false;
  /** On his way from the saddle to the ground (arena.spill). */
  spill: import('./arena').Spill | undefined = undefined;
  /** An NPC rider's own weapon, taken up again when the lance is spent. */
  sidearm: WeaponDef | null = null;
  /** Seconds an NPC rider still wheels away after a pass with the lance. */
  wheel = 0;
  /** A rider under a charge order has swung in passing: once the swing is over he rides on through and wheels (ai.ts `passThink`). */
  passing = false;
  /** The first blow of a charge has landed (the shock of it is dealt once per pass: arena.ts `chargeShock`). */
  shockDealt = false;
  /** The last mobility worked out and until when it stands (arena.mobility). */
  mobT = 0; mobV = 1;
  /** Seconds the horse rears from a wound (drawn rearing; the rider is shaken). */
  rearT = 0;
  /** The coat of the horse under him (for the corpse it leaves). */
  coat = -1;

  // ---- hero pass (combat/heroic.ts): ability states, in seconds left ----
  /** Unseen (a thief's Melt Away, the smoke): foes lose him, his next blow is from hiding. */
  hiddenT = 0;
  /** Marked by the hunter: he takes half again from the hero. */
  markT = 0;
  /** Soul Rend: his blows drain half the harm they do. */
  rendT = 0;
  /** The next arrow is a Piercing Shot; the next blow a Death Mark. */
  pierceNext = false;
  /** He aims at a straw target, with nobody at him: a steady hand (strike.ts STRAW_STEADY). */
  atStraw = false;
  deathMark = false;

  // ---- troop groups, formations and orders (command.ts) ----
  /** Kind of fighting man for the groups: 0 foot, 1 archers, 2 horse. */
  gk: 0 | 1 | 2 = 0;
  /** 1 = takes the player's orders; 0 = follows his side's commander (the AI). */
  layer: 0 | 1 | 2 | 3 = 0;
  /** What the group's order asks of this man this step (filled by FightCommand.update). */
  dMode: DirMode = 0;
  /** The place in the formation (or the rally point of a retreat) and the facing to keep there. */
  dx = 0; dz = 0; dYaw = 0;
  /** Within this gap (m) of an enemy he fights off the slot, and may stray this far (m) from it while he does. */
  dEngage = 0; dLeash = 0;
  /** Pace in formation (m/s). */
  dSpeed = 0;
  /** His index in his group's file (0 = the tip / the front-right man). */
  sIdx = 0;
  /** The enemy an order names (loose at, charge at), or null. */
  dTarget: Fighter | null = null;
  /** Shield wall: the guard is kept up while an enemy is close. */
  dGuard = false;
  /** The group's formation anchor drifted behind or he is the one holding it up: catch up at a run. */
  dHurry = false;

  // ---- storms (scene.ts) ----
  /** What the man does in the storm: ram crew, ladder man, climber, wall archer, gate holder…; 0 = nothing special. */
  role: number = 0;
  /** The assault plan's task for his company (`T`), and the company's id; 0 = no plan. */
  task: number = 0;
  company: number = 0;
  /** The wall station he holds (a defender on the walk or in a tower), or null. */
  station: import('./scene').Station | null = null;
  /** The ladder or ram he works, or null. */
  work: import('./scene').Work | null = null;
  /** Standing on the wall-walk: his height is the station's, and only men on the walk can be struck in melee. */
  onWall = false;
  /** Seconds he has held a job (ladder climb, ram push). */
  jobT = 0;
  /** His height is set by the storm (on a station, on a ladder) rather than by the ground under him. */
  yFixed = false;
  /** On the wall-walk with no storm about: he goes along it as it runs (arena.ts alongWalk). */
  freeWalk = false;
  /** The storm he is in (set when the fight begins), so the arena need not look it up each step. */
  sc: import('./scene').SiegeScene | null = null;

  /** Strikes to wound and takes the downed alive (a patrol, the watch): his blows are the flat and the haft, never a killing stroke. */
  subduing = false;

  // ---- tallies ----
  hitsLanded = 0;
  /** The player has struck him in this fight (his level and health then show even in the press of a battle). */
  struck = false;
  hitsTaken = 0;
  kills = 0;
  killedBy: number | null = null;
  /** Summoned into the zone by the arena (dismissed when the fight ends). */
  summonedByUs = false;
  /** Left the arena (fled out of sight or the fight ended for them). */
  gone = false;
  corpseAt = 0;
  faction = '';

  constructor(opts: { person?: Person | null; animalId?: number; animalKind?: AnimalKind | null; gear: Gear }) {
    this.person = opts.person ?? null;
    this.isAnimal = !opts.person;
    this.personId = opts.person ? opts.person.id : 0;
    this.animalId = opts.animalId ?? 0;
    this.animalKind = opts.animalKind ?? null;
    this.key = opts.person ? opts.person.id : BEAST_KEY_BASE + this.animalId;
    this.gear = opts.gear;
  }

  /** A beast rather than a person (fixed when the fighter is made). */
  readonly isAnimal: boolean;

  /** A beast's running speed (m/s). */
  beastRun(): number { return (this.animalKind && BEASTS[this.animalKind]?.run) || 6; }

  // The state numbers below are S.Down 7, S.Dead 8, S.Yield 10, S.Gone 15: this is the hottest test in the arena, so no lookups.
  get alive(): boolean { const s = this.st; return s !== 8 && s !== 15; }

  /** In the fight: standing or at least able to act. */
  get active(): boolean {
    const s = this.st;
    return s !== 8 && s !== 15 && s !== 7 && s !== 10 && !this.fled;
  }

  set(st: StateId, anim: AnimState, dur = 0): void {
    this.st = st;
    this.t = 0;
    this.dur = dur;
    if (this.anim !== anim) { this.anim = anim; this.animT = 0; }
  }

  /** Hands as they should be drawn. */
  hands(): { main: HeldItem; off: HeldItem } {
    const g = this.gear;
    if (this.animalKind) return { main: 'none', off: 'none' };
    if (this.yielded) return { main: 'none', off: 'none' };
    if (g.ranged && this.rangedOut()) return { main: g.ranged.held, off: 'none' };
    return { main: g.weapon === WEAPONS.fists ? 'none' : g.weapon.held, off: g.shield && g.weapon.hands === 1 ? g.shield.held : g.torch ? 'torch' : 'none' };
  }

  /** The bow is the weapon in hand (drawn, aiming or reloading). */
  rangedOut(): boolean {
    return this.st === S.Draw || this.st === S.Aim || this.st === S.Shoot || this.st === S.Reload || (this.gear.ranged !== null && this.preferRanged);
  }
  preferRanged = false;

  /** Stamina fraction 0..1. */
  get breath(): number { return this.staminaMax > 0 ? clamp(this.stamina / this.staminaMax, 0, 1) : 0; }
}

/** Edge-to-edge distance between two fighters (arena.ts `gap`, for modules it imports). */
export function gapOf(a: Fighter, b: Fighter): number { return Math.max(0, Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius); }

export function normAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function turnTo(cur: number, target: number, maxStep: number): number {
  const d = normAngle(target - cur);
  if (Math.abs(d) <= maxStep) return target;
  return cur + (d > 0 ? maxStep : -maxStep);
}
