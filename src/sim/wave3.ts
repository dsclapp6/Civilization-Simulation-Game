// CONTRACT (wave 3) — the surface that combat, military, politics and advancement/events use to
// reach each other. Each module defines its full API in its own types.ts; only these cross-module
// calls are fixed here. Modules register themselves on `sim.services` at install and look the
// others up lazily (any may be missing in tests), so install order does not matter:
//   installCombat(sim, deps)  → sim.services.combat     (src/combat)
//   installPolitics(sim, deps) → sim.services.politics  (src/sim/politics)
//   installMilitary(sim, deps) → sim.services.military  (src/sim/military)
//   installAdvancement(sim, deps) → sim.services.advancement, sim.services.happenings
//                                   (src/sim/advancement, src/sim/happenings)
import type { P2 } from '../core/math';
import type { AnimState, FortView, HeldItem } from '../core/view';
import type { ActionOption } from './actions';
import type { HouseId, PersonId, TitleId } from './state';
import type { ConstructionApi } from './construction/types';
import type { RealmApi } from './realm/types';
import type { TerritoryApi } from './territory/types';
import type { LawApi } from './law/types';
import type { RaidsApi } from './raids/types';
import type { ImportsApi } from './imports';

// ---------------------------------------------------------------------------------------------
// Combat (src/combat)
// ---------------------------------------------------------------------------------------------

export type HitLocation = 'head' | 'torso' | 'arm_l' | 'arm_r' | 'leg_l' | 'leg_r';
export type WoundKind = 'cut' | 'pierce' | 'blunt' | 'arrow' | 'burn' | 'bite';

export interface Wound {
  location: HitLocation;
  kind: WoundKind;
  /** 0..1 */
  severity: number;
  bleeding: boolean;
  fracture: boolean;
  infected: boolean;
  /** Absolute day it was taken. */
  since: number;
}

export type HarmResult = 'unhurt' | 'wounded' | 'down' | 'yielded' | 'captured' | 'dead';

export interface FightSide {
  /** Faction label, e.g. 'house:12', 'bandits', 'wolves'. */
  faction: string;
  people: PersonId[];
  /** Summoned animals fighting on this side (wolves). */
  animals?: number[];
  /** People of this side who fight from the saddle (knights and sergeants of a battle): they charge with the lance. */
  mounted?: PersonId[];
}

export interface FightResult {
  id: number;
  winner: string | null;
  dead: PersonId[];
  wounded: PersonId[];
  /** captive → captor (yielded nobles: ransom). */
  captured: Array<{ captive: PersonId; captor: PersonId }>;
  fled: PersonId[];
  /** Additive: the besiegers took the place in the fight itself (the garrison broken, or its lord beaten): docs/WAR.md §Taking a place. */
  taken?: 'garrison' | 'lord';
  /** Additive: the player got clear of them (rode or ran off), and they let him go: nobody won. */
  escaped?: boolean;
}

/** Civilization pass (CIV §4): 'subdue' — the side that engages strikes to wound and takes the downed and the yielding
 *  alive (a patrol taking a trespasser); 'kill' (default) is a fight as before. */
export type FightIntent = 'kill' | 'subdue';

export interface CombatApi {
  /** Additive: a practice blow of somebody's lands `ahead` metres before him: the post gives to it (combat/dummies.ts). */
  tap?(x: number, z: number, yaw: number, ahead: number): void;
  /** A fight in the detail zone near the player (people are summoned if not already agents). */
  engage(sides: FightSide[], opts?: { at?: P2; yieldAllowed?: boolean; reason?: string; intent?: FightIntent }): number;
  isFighting(person: PersonId): boolean;
  /** Is the storm the player is in still forming up (no blow struck yet, steel still in the scabbard)? */
  mustering?(): boolean;
  /** Off-screen harm for macro battles, raids, accidents: rolls a wound by intensity 0..1. */
  harm(person: PersonId, intensity: number, cause: string): HarmResult;
  /** Additive: so many points of health gone at a stroke, no wound to show for it (drowning, a bite in the water); the number is shown. */
  hurt?(person: PersonId, points: number, cause: string): void;
  /** Additive: a number drawn in the world like those of a fight. */
  show?(x: number, y: number, z: number, n: number, tone: 'blow' | 'crit' | 'hurt'): void;
  /** Fire in the place the defenders stand for: it takes the heart out of them (docs/WAR.md §Fire and rebuilding). */
  dismay?(settlement: number, by: number): void;
  /** Someone in a fight is struck off his feet by a thing that fell on him. */
  knock?(person: PersonId, seconds: number): void;

  wounds(person: PersonId): readonly Wound[];
  onFightEnded(fn: (r: FightResult) => void): () => void;

  // ---- additive (combat module); optional so other modules' fakes need not implement them ----
  /** The fight a person is in (0 = none). */
  fightOf?(person: PersonId): number;
  /** What that fight is about ('assault': the player drew on somebody peaceful; '' = in none). */
  reasonOf?(person: PersonId): string;
  /** Who a person is fighting now: the labels of the sides against him, and those on them; and how many on his own side and on theirs are still on their feet (he himself not counted). */
  against?(person: PersonId): { factions: string[]; people: PersonId[]; beside?: number; facing?: number } | null;
  /** Hero pass: brings a person into the fight `ally` is in, on his side; false if there is none or he is busy. */
  joinAlly?(person: PersonId, ally: PersonId): boolean;
  /** Why a person cannot stand: beaten down by his wounds, a leg that will not bear him, or only stunned; null = he can. */
  fallen?(person: PersonId): 'stun' | 'leg' | 'wounds' | null;
  /** Breaks a fight off (everyone goes back to their lives, no winner). */
  disperse?(fight: number): void;
  /** Is any fight going on in the detail zone? */
  anyFight?(): boolean;
  /** Blood left (1 = whole); 1 for the unhurt. */
  blood?(person: PersonId): number;
  /** Is some wound of his still bleeding? */
  bleeding?(person: PersonId): boolean;
  /** Binds the patient's wounds (`healer` may be the patient): the Medicine skill decides how well. */
  tend?(healer: PersonId, patient: PersonId): { ok: boolean; message: string };
  /** Additive (a hero's bandage, hero/quick.ts): the worst `n` wounds closed, the rest bound. Returns how many are left. */
  close?(patient: PersonId, n: number): number;
  /** Someone out hunting looses an arrow at a beast: false when it is out of reach. */
  shootBeast?(person: PersonId, animal: number): boolean;
  /** Straw targets are set up to be shot at (in the place of those that stood before; none: they are taken away). `heard` is told of every
   *  arrow of the player's, or of someone shooting at the straw, when it has come down. */
  setButts?(list: readonly StrawButt[], heard?: (a: StrawArrow) => void): void;
  /** Someone looses at a target, meaning to strike it so far right of and above the middle (m): false when he is not about. */
  shootButt?(person: PersonId, butt: number, u: number, v: number): boolean;
  /** The arrows are pulled out of the straw. */
  pullArrows?(): void;
  /** Whole again at once: every wound closed (a bout between friends, the tale's people after a fight). */
  mend?(person: PersonId): void;
  /** The carcass of a beast has been taken up (sim/wilds): nothing lies there any more. */
  takeBeast?(animal: number): void;
  /** The player controller's hook (src/player): attack / block / aim and how the body should look and move. */
  player?: PlayerCombatPort;
}

/** A straw target: the middle of its face, the way the face looks (rad), and its radius (m). */
export interface StrawButt { id: number; x: number; y: number; z: number; yaw: number; r: number }
/** An arrow that has come down while targets stood: in one of them, or (butt 0) wide of it. u, v: how far right of and above the middle it
 *  struck or passed, as the shooter sees it (m; null: it never came so far). x0, z0: where it was loosed. */
export interface StrawArrow { shooter: number; player: boolean; butt: number; u: number | null; v: number | null; x0: number; z0: number }

/** One sub-step of the player's body, as the controller reports it to the combat module. */
export interface PlayerCombatFrame {
  person: PersonId;
  x: number;
  y: number;
  z: number;
  /** The body's facing (rad, 0 = +z). */
  yaw: number;
  /** Ground speed (m/s). */
  speed: number;
  mounted: boolean;
  /** What the horse under him stands in a fight (absent = an ordinary knight's horse, 110). */
  mountHp?: number;
  /** Seconds of the dodge roll left (0 = not rolling). */
  dodgeT: number;
  /** How long the whole of this dodge lasts (absent = the quick step, 0.42 s). */
  dodgeDur?: number;
  /** Seconds until his feet are on the ground again (0 or absent = they are). */
  air?: number;
  stamina: number;
  staminaMax: number;
  /** A timed action, conversation, mount lock or encounter holds the body. */
  busy: boolean;
  dt: number;
}

/** What the combat module asks of the player's body and draw item for this step (reused object). */
export interface PlayerCombatPose {
  /** In a fighting posture (weapon out). */
  engaged: boolean;
  /** Animation that replaces locomotion (attack, block, hit, stagger, bow…), or null. */
  anim: AnimState | null;
  /** Seconds since `anim` started. */
  animTime: number;
  mainHand: HeldItem | null;
  offHand: HeldItem | null;
  /** Multiplier on walking speed (0 = rooted by a blow or a swing). */
  moveScale: number;
  /** Turn the body to this facing (aiming, striking), or null. In the saddle only the rider's body turns (CharacterDrawItem.twist). */
  faceYaw: number | null;
  /** Bow aim pitch (rad, + up) for the draw item. */
  aimPitch: number | null;
  /** Stamina spent this step. */
  staminaCost: number;
  /** Stamina drained per second while fighting (and no regeneration). */
  effort: number;
  /** The body may not sprint (drawing a bow, swinging). */
  noSprint: boolean;
  /** A bow is drawn and the camera should look along the shot. */
  aiming: boolean;
  /** The rider has been thrown (the horse went down). */
  unhorse: boolean;
  /** It was her fall that threw him: she lies there. */
  horseDown?: boolean;
  /** Armour and helmet the player's equipment shows (so the character looks as protected as they are). */
  armour: string | null;
  helmet: string | null;
  // ---- additive: the duel's reading (for the HUD) ----
  /** Where the player's guard is held ('high' | 'mid' | 'low'), or null when not guarding. */
  guardLine?: string | null;
  /** Hero pass, combos: the form of the blow being played (CharacterDrawItem.animVariant) and the place in the chain (1..3). */
  animVariant?: number;
  combo?: number;
  /** The line of the blow coming at the player (the foe's windup), or null. */
  threat?: string | null;
  /** Seconds left to riposte after a parry (0 = none). */
  riposte?: number;
  /** Breath 0..1 (a tired arm is slow and weak). */
  breath?: number;
  /** What is left of the shield on his arm, and of the one he is facing (0..1); null = none. */
  shield?: number | null;
  foeShield?: number | null;
  // ---- additive: every weapon its own way (src/combat/styles.ts) ----
  /** The named move under way ('Leaping blow'), and what the chain can go on to with a click (L) or a held blow (H). */
  move?: string | null;
  next?: readonly { press: 'L' | 'H'; name: string }[];
  /** How far a held blow is drawn (1 = not at all). */
  power?: number;
  /** The body is carried by a blow it took (m/s), and the pace of the step into its own (m/s, the way it faces). */
  pushX?: number;
  pushZ?: number;
  lunge?: number;
}

/** The camera ray the player aims along (world coordinates; direction is a unit vector). */
export interface PlayerAim { x: number; y: number; z: number; dx: number; dy: number; dz: number }

export interface PlayerCombatPort {
  /** Every frame, before the sim steps: held buttons and the camera. Edges are latched inside. */
  /** `stick`: the movement keys (forward −1..1, right −1..1): with a blow or the guard they choose its line. */
  input(attack: boolean, block: boolean, aim: PlayerAim | null, cameraYaw: number, stick?: { forward: number; right: number }): void;
  /** Every sub-step. */
  step(f: PlayerCombatFrame, out: PlayerCombatPose): void;
  /** May the dodge roll begin (not staggered, enough breath)? Spends the stamina when it does. */
  dodge(): boolean;
  /** A dodge asked for a moment too soon (still reeling, the last one hardly over) is kept for a quarter of a second: true while one waits and
   *  may begin now. */
  dodgeWaits?(): boolean;
  /** Forget everything held (character switch, death, a panel took the focus). */
  reset(): void;
  /** Hero pass (optional): the class skill (1) or the peak skill (2) of the hero's tree, now. */
  ability?(slot: 1 | 2): void;
}

// ---------------------------------------------------------------------------------------------
// Politics & rival AI (src/sim/politics)
// ---------------------------------------------------------------------------------------------

export type Stance = 'war' | 'hostile' | 'neutral' | 'truce' | 'trade' | 'kin' | 'alliance' | 'vassal' | 'liege';

export interface WarView {
  id: number;
  attackers: HouseId[];
  defenders: HouseId[];
  /** The title fought over (0 = a raid or punitive war). */
  goal: TitleId;
  since: number;
  /** −100 (defenders winning) .. 100 (attackers winning). */
  score: number;
}

export interface PoliticsApi {
  /** How House `a` stands towards House `b`. */
  stance(a: HouseId, b: HouseId): Stance;
  wars(): readonly WarView[];
  warsOf(house: HouseId): readonly WarView[];
  /** Direct liege House (0 = independent). */
  liegeOf(house: HouseId): HouseId;
  /** Military weight of a House incl. vassals (for AI decisions and the UI). */
  strength(house: HouseId): number;
  /** Battles and sieges report their outcome so wars progress. */
  reportBattle(war: number, attackerWon: boolean, weight: number): void;
  /** Additive: the manor's policy (−1 relief · 0 customary · 1 heavy · 2 harsh) for rents and for week- and boon-work; the economy's dues read it. */
  manorPolicy?(settlement: number): { rent: number; labour: number };
}

// ---------------------------------------------------------------------------------------------
// Military (src/sim/military)
// ---------------------------------------------------------------------------------------------

export interface ArmyView {
  id: number;
  house: HouseId;
  commander: PersonId;
  x: number;
  z: number;
  /** Headcount by kind (levy, archers, men_at_arms, sergeants, knights, mercenaries). */
  troops: Record<string, number>;
  task: 'muster' | 'march' | 'siege' | 'raid' | 'battle' | 'garrison' | 'disband';
  target?: { x: number; z: number; settlement?: number };
}

export interface MilitaryApi {
  armies(): readonly ArmyView[];
  /** Raise the levy and retinue of a House (war, raid, defence). */
  raise(house: HouseId, reason: string): number;
  /** Army the person serves in, if any (the player's place in the line). */
  armyOf(person: PersonId): number;
  // ---- additive (military module); optional so fakes in other modules' tests need not implement them ----
  /** Fighting weight of a House's retinue, garrison and levy (politics `strength`, AI decisions, the UI). */
  strength?(house: HouseId): number;
  /** Additive: fighting weight of the standing forces only (retinue, garrison households, mercenaries), cheap and cached for the day. */
  standing?(house: HouseId): number;
  /** Additive: who holds a place now (a conqueror while he occupies it, else its lord's House); 0 = none. */
  holderOf?(settlement: number): HouseId;
  /** Additive: a gate held open for a sortie though the place is in arms, or shut again (combat/siegeEvents.ts). */
  holdGate?(building: number, open: boolean | 'shut'): void;
  /** Additive: is the settlement under siege (the economy lets nothing in or out of a blockaded place)? */
  siegeAt?(settlement: number): unknown;
  /** A raiding party of `house` goes against a settlement (burn, steal herds, take captives). Returns the army id, 0 = none raised. */
  raid?(house: HouseId, settlement: number, opts?: { size?: number }): number;
  /** The two Houses (or their lieges) are at war or in a feud: their armies fight when they meet. */
  hostile?(a: HouseId, b: HouseId): boolean;
  /** Two Houses are enemies in the field for `days` without a war (a feud, a raid). */
  declareFeud?(a: HouseId, b: HouseId, days?: number, cause?: string): void;
  /** Men a House would raise by levy for a reason ('war' | 'defence' | 'raid'). */
  levySize?(house: HouseId, reason: string): number;

  // ---- civilization pass, wave B (docs/CIV.md §4, §9); optional ----
  /** How a settlement stands: 'watch' (its House at war, or a hostile army within ~6 km): gates shut at night, the watch
   *  doubled; 'alarm' (a hostile army within ~2 km, a siege camp): gates shut, the militia on the walls; 'assault' (a storm or
   *  battle at the walls): bells, the people indoors, every station manned. */
  alertOf?(settlement: number): AlertLevel;
  /** A fortification as it stands (navigation: a shut gate is solid; a broken gate or a breach ≥ 0.5 is passable). null =
   *  not a fortification, or open and whole. */
  fortState?(building: number): FortView | null;
  /** Troop groups in the current detail fight: the player's own side (by command level) or the enemy's (as far as seen). */
  battleGroups?(side?: 'own' | 'enemy'): readonly BattleGroupView[];
  /** An order to one of the player's groups (needs the command level for it; AI commanders use the same orders). */
  orderGroup?(group: GroupKey, order: GroupOrder): { ok: boolean; reason?: string };
  /** Someone taken by a captor outside a battle (a patrol, the watch, the sheriff): held by the captor's House for ransom,
   *  fine or sentence (the law module keeps the gaol; the ransom right is the military's as for prisoners of war). */
  takeCaptive?(captive: PersonId, captor: PersonId, opts?: { settlement?: number; reason?: string }): { ok: boolean; reason?: string };
  /** A captive goes free: escaped, pardoned, sentence served, ransom paid. */
  release?(captive: PersonId, reason: 'escaped' | 'pardoned' | 'served' | 'ransomed'): void;
}

/** Civilization pass (CIV §9). */
export type AlertLevel = 'peace' | 'watch' | 'alarm' | 'assault';
/** Troop groups the player selects in battle (keys 4–7). */
export type GroupKey = 'all' | 'foot' | 'archers' | 'horse';
export type Formation = 'loose' | 'line' | 'shield_wall' | 'wedge';
/** Battle orders (SPEC §13) plus moving to a point and changing formation. */
export type GroupOrderKind = 'follow' | 'hold' | 'advance' | 'charge' | 'loose' | 'retreat' | 'move' | 'formation';
export interface GroupOrder {
  kind: GroupOrderKind;
  /** move / advance / hold: the ground point; loose / charge: optional. */
  at?: P2;
  /** loose / charge: the enemy fighter (person id) aimed at; 0/undefined = the nearest. */
  target?: PersonId;
  /** formation: the new formation. */
  formation?: Formation;
  /** advance / move: further points, marched through in order after `at` (a way round a flank). */
  via?: P2[];
  /** advance / move: what they do when they are there (docs/WAR.md §Battle mode). */
  then?: 'charge' | 'loose' | 'hold';
}
export interface BattleGroupView {
  key: GroupKey;
  /** "Foot", "Archers", "Horse", "All". */
  label: string;
  count: number;
  /** Centre of the group's men (world m). */
  x: number;
  z: number;
  /** Facing of the formation (radians, 0 faces +z). */
  yaw: number;
  order: GroupOrderKind;
  formation: Formation;
  /** Where the order points, or null. */
  at: P2 | null;
  target: PersonId;
  engaged: boolean;
  /** 0..1 */
  morale: number;
}

// ---------------------------------------------------------------------------------------------
// Advancement (techniques in people) and happenings (events, disasters, requests, festivals)
// ---------------------------------------------------------------------------------------------

export interface AdvancementApi {
  /** Does this person know the technique (SPEC §17: techniques live in people)? */
  knows(person: PersonId, tech: string): boolean;
  /** Does the House (any member or sworn person) command it? */
  houseHas(house: HouseId, tech: string): boolean;
  /** Additive (wave 3 advancement): sum of a tech effect (e.g. 'farm.yield', 'arms.longbow') over what the House commands. */
  bonus?(house: HouseId, key: string): number;
  /** Additive: does any resident of the settlement know the technique (the community's craft: a mill, a fulling shop)? */
  settlementHas?(settlement: number, tech: string): boolean;
  /** Additive: the same effect sum over the techniques known in a settlement. */
  settlementBonus?(settlement: number, key: string): number;
}

/** Working world pass (docs/WORKSHOPS.md): cause and effect round the player. Everything here is acted out in the detail zone only. */
export interface MishapsApi {
  /** A tree cut through (a scatter id) by this person: it goes over, away from the axe, on whoever is under it. */
  tree(scatter: number, by: PersonId): void;
  /** A building comes down: `why` 'fire', 'hewn' or 'siege'; `dir` the way it goes; `span` how much of a length of wall. */
  building(id: number, why: string, o?: { dir?: number; span?: number; by?: PersonId }): void;
  falls(): readonly import('../core/view').FallView[];
  /** Is it on its way down now? */
  falling(building: number): boolean;
  /** Are there hands at this fire with water? It does not spread so easily then. */
  fought(building: number): boolean;
  /** Something strikes a person (`drop`: a fall from that high): the wound, the cry, and those near run to him. */
  strike(person: PersonId, intensity: number, cause: string, o?: { x?: number; z?: number; drop?: number; quiet?: boolean }): HarmResult;
  /** One of the accidents of a day's work to somebody near the player (tests, dev); its kind, '' = nobody is at anything dangerous. */
  accident?(kind?: string): string;
  /** This man's tree falls now (tests, dev). */
  fell?(by: PersonId): boolean;
}

export interface HappeningsApi {
  /** Active disaster/event ids touching a settlement (plague, famine, fire, fair…). */
  activeAt(settlement: number): readonly string[];
  /** Additive (wave 3 happenings): is something of this kind (plague, famine, fair, bandits …) happening anywhere / at the settlement? */
  isActive?(kind: string, settlement?: number): boolean;
  /** Additive: start a happening by hand (dev tools, tests, scenarios); returns its id or 0 if it cannot start there. */
  trigger?(kind: string, settlement: number): number;
  /** Why this building would not burn (stone, already ashes…), or null (docs/WAR.md §Fire and rebuilding). */
  wouldBurn?(building: number): string | null;
  /** Puts fire to it (a torch, a burning arrow); `burnt` = it is burnt out already (a place that fell while he was away). */
  setFire?(building: number, opts?: { burnt?: boolean }): boolean;
  /** Enough water has been thrown on it: the fire is out, and what it did is mended in time. */
  quench?(building: number): boolean;
  /** What was broken there is put on the neighbours' list to mend. */
  mend?(building: number): void;
}

/**
 * Owner's pass (Dec 2026): a name is made place by place. Every settlement keeps its own opinion of the player (−100 … 100); what is
 * done to its people, its beasts and its travellers moves it, and a part of it spreads to the rest of its land.
 */
export interface StandingApi {
  /** Additive (docs/WAR.md §Cities at war): he may pass this place's gates today, as if the levy were paid. */
  payToll?(settlement: number): void;
  /** What this place thinks of the player, −100 … 100 (its own memory and its land's together). */
  of(settlement: number): number;
  /** The same for the whole land (the county) the place lies in. */
  ofLand(settlement: number): number;
  /** A deed there, good or bad: `why` is told to the player. `land` = how much of it the rest of the land hears (default 0.4). */
  change(settlement: number, delta: number, why: string, land?: number): void;
  /** "hated", "distrusted", "unknown", "liked", "honoured". */
  word(settlement: number): string;
  /** Does this place take a toll at its gates, how much, and is it paid for today? */
  toll(settlement: number): { pence: number; paid: boolean; barred: boolean } | null;
  version(): number;
}

/** Something lying or growing in the open country that can be taken (src/sim/wilds), as the zone's interactables list it. */
export interface WildThing { /** It is a bush of the world's own scatter (`id` is the scatter's), not a thing of this module. */ scatter?: boolean; id: number; x: number; z: number; label: string; kind: 'berries' | 'carcass' | 'body' | 'wagon' | 'fire' | 'below' | 'chest'; /** Comes before the people standing by it (a wagon with nobody left to guard it). */ first?: boolean }
export interface WildsApi {
  /** Things within `range` of a point (for the interact scan). */
  near(x: number, z: number, range: number): readonly WildThing[];
  /** Additive: the beasts lying dead with their meat still on them (the hunt of the tale points at them). */
  carcasses?(): ReadonlyArray<{ x: number; z: number }>;
  /** Travellers met on the road now (wagons and who is with them), for the HUD and the map. */
  parties(): ReadonlyArray<{ id: number; kind: string; label: string; x: number; z: number; from: number; to: number; robbed: boolean }>;
  /** Puts a party of this kind on the road near the player ('traders', 'noble', 'folk', 'highwaymen', 'ambush'); its id, or 0.
   *  The tale asks for one from a certain place, under a name of its own. */
  raise?(kind: string, tale?: { from: number; label: string; hunt?: boolean; /** Additive: it goes the way that leads there. */ toward?: { x: number; z: number } }): number;
  /** Additive (docs/INTERIORS.md §Ten tasks): the place beside the driver of a party's carriage. */
  /** Additive (docs/ROADS.md §At a lord's door): he has knocked there; null when it is a door like any other. */
  knock?(b: import('./state').BuildingState, door: number): { ok: boolean; message: string } | null;
  seatOn?(id: number): { x: number; y: number; z: number; yaw: number; speed: number } | null;
  /** A wagon lying by the road with its wheels in the air (the tale), or none. */
  wreck?(at: { x: number; z: number } | null): void;
  /** The question put to the player on the road or at a gate, waiting for an answer (the 'meet' card), and the answer. */
  meeting?(): import('./wilds/parties').Meeting | null;
  answer?(id: string): { ok: boolean; message: string };
  /** Handfuls of berries picked since the beginning (the tale counts them). */
  gathered?(): number;
  /** Additive: portions cooked over an open fire since the beginning (the tale counts them), and the player's own fires. */
  cooked?(): number;
  fires?(): ReadonlyArray<{ id: number; x: number; z: number; tent: number }>;
  /** Additive: other people's camps by the road ('traders', 'pilgrims', 'envoys', 'robbers', 'soldiers'): one made near the player (its id, or 0), and those there are. */
  camp?(kind: string, ahead?: number): number;
  camps?(): ReadonlyArray<{ id: number; kind: string; label: string; x: number; z: number; state: string }>;
  /** Additive: the fish (wilds/waters.ts): a swimmer's blow at what is before him. */
  waters?: { strike(): boolean };
  /** Additive (docs/ROADS.md §The garrison): the player does something he should not where he stands; true when a guard saw it (and is on him). */
  wrong?(what: 'door' | 'chest' | 'blow' | 'barracks' | 'theft'): boolean;
  /** Additive (docs/HERO.md §Nights): where the player would sleep if he lay down now, and how safe it is. */
  berth?(): import('./wilds/nights').Berth | null;
  /** Additive (docs/WAR.md §Cities at war): which places are at war; men of `foe` come against the hero's own town, before this gate. */
  wars?(): ReadonlyArray<{ a: number; b: number }>;
  assault?(home: number, foe: number, gate: { x: number; z: number; yaw: number }, done: (held: boolean, there: boolean) => void): boolean;
  /** Additive (docs/HERO.md §The two houses): what he is doing for one of a city's noble houses, how many such things he has done, and whether a city has two. */
  errand?(): { sid: number; title: string; text: string; hint: string; x: number; z: number; house: string } | null;
  served?(): number;
  twoHouses?(settlement: number): boolean;
  /** Additive (docs/ROADS.md §The horse's load): what the hero's horse carries, and what it costs her and him in pace. */
  packs?: {
    /** The saddlebags opened (docs/HERO.md §Saddlebags): why not, what is where, and moving it. */
    shut?(): string | null; view?(): import('./wilds/packs').PackView; move?(id: string, to: import('./wilds/packs').PackPlace, n?: number, from?: import('./wilds/packs').PackPlace): { ok: boolean; reason?: string }; shift?(to: import('./wilds/packs').PackPlace, from?: import('./wilds/packs').PackPlace): { ok: boolean; reason?: string };
    /** Additive: his chest within reach, and where a piece of harness is. */
    goods?(): Record<string, number>; chestAt?(): string | null; where?(uid: number): import('./wilds/packs').PackPlace;
    /** Is a piece of harness on her; is she by him; the spare harness he carries himself (kg). */
    has?(uid: number): boolean; atHand?(range?: number): boolean; onHim?(): number;
    mask(): number; pace(): number; stride(): number; weight(): number; /** The colour of the trappers his horses wear, the arms on them, and whether he goes armoured (a war saddle). */ colour?: number; trap?: { charge: number; pattern: number }; war?: boolean };
  /** Additive (docs/ROADS.md §Tents): the tents about a walker, whose canvas stops him. */
  tents?: { about(x: number, z: number): ReadonlyArray<{ x: number; z: number; rot: number; level: number }>; /** What the tent key would do where he stands, or why it cannot. */ toggle?(): ActionOption | string };
  /** Additive (docs/HERO.md §The cage): the hearths of the wild tribes, for whoever is kept at one. */
  hearths?: {
    holds(): { id: number; x: number; z: number; tribe: string; level: number; turn: number } | null;
    gather(id: number): void; men(): readonly PersonId[]; broken(id: number): boolean; truce(id: number): void; rouse(): void;
  };
}

/** What lies under the castles and the cities (docs/INTERIORS.md §Below; src/sim/hero/below.ts): the dungeons, the sewers and their ways in. */
export interface BelowApi {
  /** Additive: the poles of a cage in the woods stop a body going from one point to the next: where it stays, or null. */
  poles?(x0: number, z0: number, x1: number, z1: number, r: number): { x: number; z: number } | null;
  /** Things within `range` of a point: the ways down when above ground; the locks, chests and ladders when below. */
  near(x: number, z: number, range: number): readonly WildThing[];
  /** Additive: the beasts lying dead with their meat still on them (the hunt of the tale points at them). */
  carcasses?(): ReadonlyArray<{ x: number; z: number }>;
  /** The two ends of the drain under a city's wall: the grating in the bank outside, and the one in a street within. */
  ways?(settlement: number): { out: { x: number; z: number; yaw: number }; inn: { x: number; z: number; yaw: number } } | null;
  /** Down there: the way on for whoever opens the cells (stroke.ts): the drain in the roof, the keys, the next cell, the racks, the stair. */
  onward?(what: 'cross' | 'cells' | 'arms' | 'up'): { x: number; z: number; label: string } | null;
  /** Where he is, or null above ground. */
  inside(): { kind: 'dungeon' | 'sewer'; settlement: number; building: number; captive: boolean } | null;
  /** Why a door down there will not open to him, or '' when it does. */
  barred(door: number): string;
  /** Additive (docs/HERO.md §Your gear): where the things taken off him lie, from the moment he is taken until he has them again: the bench of
   *  the guardroom, the heap by the tribe's fire, or (from above) the way down to them. `here`: they lie in the place he is in. */
  gear?(): { x: number; y: number; z: number; label: string; here: boolean } | null;
  /** Additive (docs/INTERIORS.md §Taken): the loose stones are out of the first cell's wall. */
  holed?(): boolean;
  /** The stairheads and gratings near enough to be drawn, and what counts their changes. */
  props(): readonly import('../core/view').WorldPropView[];
  version(): number;
  /** Down into the dungeon under a castle, or into the sewer of a city; and up again. */
  enter(kind: 'dungeon' | 'sewer', settlement: number, at?: string): { ok: boolean; reason?: string };
  leave(): boolean;
  /** What is asked of him down there (the 'meet' card), and the answer. */
  meeting(): import('./wilds/parties').Meeting | null;
  answer(id: string): { ok: boolean; message: string };
}

export interface Wave3Services {
  /** Underground (Dec 2026): dungeons, prisoners, sewers. */
  below?: BelowApi;
  combat?: CombatApi;
  politics?: PoliticsApi;
  military?: MilitaryApi;
  advancement?: AdvancementApi;
  happenings?: HappeningsApi;
  // ---- civilization pass (docs/CIV.md); each module registers itself at install ----
  territory?: TerritoryApi;
  construction?: ConstructionApi;
  realm?: RealmApi;
  /** Wave B: trespass, patrols and captivity (src/sim/law). */
  law?: LawApi;
  /** Overhaul: people carried off by raiders, ransom and rescue (src/sim/raids). */
  raids?: RaidsApi;
  /** Overhaul: goods and people sent for from afar (src/sim/imports). */
  imports?: ImportsApi;
  /** Owner's pass (Dec 2026): what each place and land thinks of the player, and the tolls at the gates (src/sim/standing). */
  standing?: StandingApi;
  /** Owner's pass (Dec 2026): berries, carcasses and the traffic of the roads (src/sim/wilds). */
  wilds?: WildsApi;
  /** Working world pass: what gives way and falls, fires fought with buckets, people hurt and helped (src/sim/mishaps, docs/WORKSHOPS.md). */
  mishaps?: MishapsApi;
  /** Hero pass: the single hero's level, gear, skills and tasks (src/sim/hero). */
  hero?: import('./hero').HeroRuntime;
}
