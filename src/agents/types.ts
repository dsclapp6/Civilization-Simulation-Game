// CONTRACT (wave 2) — the detail zone: people and animals near the player as moving agents
// (ARCHITECTURE §9). Implemented by src/agents/** (`installAgents`). No three.js, no DOM.
//
// Everyone in the macro tier has a schedule-derived whereabouts. Within ~250 m of the focus (the
// player) up to ~300 of them become agents with positions, paths and animations; on leaving the zone
// they fold back. The zone owns all bodies except the player's motion, which the player controller
// drives through `nav.move` and registers with `attachPlayer` (so NPCs avoid and react to it).
import type { P2 } from '../core/math';
import type { AnimalKind } from '../core/domain';
import type { AnimalDrawItem, AnimState, CarryLook, CharacterDrawItem, HeldItem } from '../core/view';
import type { TargetRef } from '../sim/actions';
import type { BuildingState, Person, PersonId } from '../sim/state';

export const ZONE_RADIUS = 250;
export const MAX_AGENTS = 300;
export const MAX_ANIMALS = 150;

export type Activity =
  | 'sleep' | 'home' | 'work' | 'eat' | 'church' | 'market' | 'alehouse' | 'walk' | 'travel' | 'play'
  | 'practice' | 'talk' | 'follow' | 'guard' | 'patrol' | 'flee' | 'fight' | 'idle' | 'errand' | 'school';

/** Where a person is according to their schedule (also for people outside the zone). */
export interface Whereabouts {
  activity: Activity;
  settlement: number;
  /** Building they are in or at (−1 = outdoors). */
  building: number;
  /** Indoors: not drawn (sleeping, eating at home, in church during mass…). */
  indoors: boolean;
  x: number;
  z: number;
  label: string;
}

export interface ZoneAgent {
  readonly personId: PersonId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Current ground speed (m/s). */
  speed: number;
  activity: Activity;
  /** What the routine is heading for / working on. */
  goal: TargetRef | null;
  /** 'ai' routine · 'held' paused by a conversation/trade · 'script' following an order. */
  control: 'ai' | 'held' | 'script';
  visible: boolean;
  /** Additive: the order he is following now (null / absent: none, or it is done). */
  readonly order?: AgentOrder | null;
  /** The draw item handed to the renderer (reused). */
  readonly draw: CharacterDrawItem;
}

export interface ZoneAnimal {
  readonly id: number;
  kind: AnimalKind;
  x: number;
  z: number;
  /** Household that owns it (0 = wild). */
  owner: number;
  wild: boolean;
  /** Hostile to people (wolves, cornered boar). */
  hostile: boolean;
  readonly draw: AnimalDrawItem;
  /** Civilization pass: the person leading it on a halter (0 / absent = nobody). It follows them at their pace. */
  readonly leader?: PersonId;
  /** A horse of a public livery stable (the stable's building id; 0 / absent = none): anyone may hire it (owner's pass, Dec 2026). */
  readonly livery?: number;
  /** Its level in a hero run (docs/HERO.md §Levels by place): by the land it lives in; 0 / absent = no opinion. */
  readonly level?: number;
}

/**
 * How a scripted agent moves (civilization pass, wave B): on foot 'walk' (their own pace), 'jog' (a run, 2.8–3.6 m/s); on a horse
 * 'walk' 1.9, 'trot' 4.2, 'canter' 8, 'gallop' 12 m/s (pace.ts).
 */
export type AgentGait = 'walk' | 'jog' | 'trot' | 'canter' | 'gallop';

export type AgentOrder =
  /** `main`: what he carries in his hand on the way. */
  | { kind: 'goto'; x: number; z: number; run?: boolean; gait?: AgentGait; main?: HeldItem }
  /** Follows a person: on foot at their pace, on a horse at the leader's speed (never faster than the horse allows). */
  | { kind: 'follow'; leader: PersonId; distance?: number }
  /**
   * Civilization pass (the patrol): goes up to a person who may be moving, tracking them, at the gait (a horse rides at it, a
   * man jogs), and halts `distance` metres from them, to one `side` (−1 left, 0 straight on, 1 right); the order stays until
   * another order or `dismiss`, and the agent keeps near the target if they move.
   */
  | { kind: 'approach'; target: PersonId; distance?: number; gait?: AgentGait; side?: number }
  | { kind: 'face'; target: PersonId }
  /** `yaw`: he turns that way for it (absent: as he stands). */
  | { kind: 'perform'; anim: AnimState; mainHand?: HeldItem; seconds: number; yaw?: number }
  | { kind: 'flee'; from: P2 }
  | { kind: 'resume' };

/** Civilization pass: how a summoned person looks and is mounted (the patrol rides up on horses). */
export interface SummonOpts {
  /** On a horse: drawn under them, ridden at the order's gait; the body that collides is the horse's. */
  mounted?: boolean;
  /** The horse's coat. */
  coat?: number;
  /** What they hold. */
  main?: HeldItem;
  off?: HeldItem;
  /** A torch in the hand (night). */
  torch?: boolean;
  /** Additive (interiors): the floor he stands on, when it is not the ground (inside a building, up a tower). */
  y?: number;
}

export interface MoveResult {
  x: number;
  z: number;
  /** Hit something solid this move. */
  blocked: boolean;
  /** Standing in water deep enough to slow (fords, shallows). */
  wading: boolean;
}

export interface NavApi {
  /** Ground height where feet stand (terrain, bridges, building floors). */
  groundY(x: number, z: number): number;
  /** Additive: is this point on the deck of a bridge? */
  deckAt?(x: number, z: number): boolean;
  /** Additive (swimming): the water at a point — its surface and the bed under it — or null on dry land. */
  waterAt?(x: number, z: number): { surface: number; bed: number } | null;
  /** Additive (swimming): set while a swimmer's step is taken: `move` then lets him into deep water. */
  swimmer?: boolean;
  /** Can a person stand here (not inside a building, deep water or a cliff)? */
  walkable(x: number, z: number): boolean;
  /** Speed multiplier at a point (roads faster, mud/marsh/shallows slower). */
  speedFactor(x: number, z: number): number;
  /** Additive (player): the same for a body that reckons with the slope itself: what is underfoot alone, and a bridge is a floor. */
  footing?(x: number, z: number): number;
  /**
   * Move a circle of `radius` by (dx, dz), sliding along buildings, trees, rocks, walls and water. Additive (interiors,
   * docs/INTERIORS.md): with the height of its feet `y`, the body moves through the insides near it — their walls with the gaps
   * of the open doors, their furniture, their stairs — instead of against the buildings' boxes.
   */
  move(x: number, z: number, dx: number, dz: number, radius: number, out: MoveResult, y?: number): MoveResult;
  /** Additive (interiors): the floor under a body whose feet are at y — a building's floor, stair or ladder, else the ground. */
  floorY?(x: number, z: number, y: number): number;
  /** Additive (interiors): the building whose rooms a body at (x, z, y) is in (−1 none) and the level of its plan. */
  interiorAt?(x: number, z: number, y: number, out?: { level: number }): number;
  /** Additive (interiors): load the insides round a point now (a body is about to be set down there). */
  prepareInteriors?(x: number, z: number): void;
  /** Additive (interiors): the shut door a body at (x, z, y) is pressed against (the building, the door's index in its plan). */
  doorAgainst?(x: number, z: number, y: number): { building: number; door: number } | null;
  /** Additive (walls without holes): the shut gate nearest (x, z) within `reach`: the place before it on this side, and the one beyond. */
  shutGate?(x: number, z: number, reach: number): { building: number; x: number; z: number; ox: number; oz: number } | null;
  /** Walking path (smoothed waypoints, ends at `to` or the nearest reachable point); null if none. */
  findPath(from: P2, to: P2, maxLength?: number): P2[] | null;
  /** Nearest walkable point to (x, z) within `maxDist` (writes `out`), or false. */
  nearestWalkable(x: number, z: number, maxDist: number, out: P2): boolean;
  /** Point just outside a building's door, facing out (yaw), or null. */
  doorOf(buildingId: number): { x: number; z: number; yaw: number } | null;
  /** Additive (civilization pass): is the straight line between two points clear of walls, buildings and trunks (what can be seen)? */
  lineClear?(x0: number, z0: number, x1: number, z1: number): boolean;
  /** Additive (the wall-walk): one step of a body standing on a wall-walk or a tower top, at height `y`; it keeps to the floors. */
  walkMove?(x: number, z: number, dx: number, dz: number, y: number, out: { x: number; z: number; y: number; blocked: boolean; fell: boolean }): { x: number; z: number; y: number; blocked: boolean; fell: boolean };
  /** Additive: the wall beyond a tower for a guard who goes straight through it, or null. */
  beyondTower?(x: number, z: number, y: number, dx: number, dz: number): { x: number; z: number; y: number } | null;
  /** Additive (docs/INTERIORS.md §Solid things): what stands about in the open, solid to moving bodies. */
  things?: import('./nav/things').Things;
  /** Additive: along the wall-walk through a tower by its doors there: where a body walking at one comes to stand, or null. */
  /** Additive (docs/WAR.md §Cities at war): works set across a road, solid to moving bodies; the wilds system sets them. */
  works?: ReadonlyArray<{ x: number; z: number; rot: number; hw: number; hd: number }>;
  throughTower?(x: number, z: number, y: number, dx: number, dz: number, onWalk: boolean): { x: number; z: number; y: number; onWalk: boolean } | null;
  /** Additive: the height of the wall-walk floor under (x, z) for a body at height `y`, or NaN when there is none. */
  walkTopAt?(x: number, z: number, y: number): number;
  /** Additive: the ladder up a wall or a tower whose foot is within `reach` of (x, z): the way one faces to climb it, or null. */
  ladderFoot?(x: number, z: number, reach: number): number | null;
  /** Additive: is a body at (x, z, y) on the rungs of a ladder inside a building? The way one faces on it, or null. */
  onLadder?(x: number, z: number, y: number): number | null;
  /** Additive (docs/INTERIORS.md §Ladders): the ladder inside a building whose foot or head is within `reach` of a body at (x, z, y), or null. */
  rungNear?(x: number, z: number, y: number, reach: number): {
    building: number; atFoot: boolean; yaw: number; foot: { x: number; y: number; z: number }; head: { x: number; y: number; z: number };
    offFoot: { x: number; y: number; z: number }; offHead: { x: number; y: number; z: number };
  } | null;
  /** Additive: is this the navigation of a place under the ground just now (docs/INTERIORS.md §Below)? */
  beneath?(): boolean;
  /** Additive: the nearest standing place on the ground when (x, z) lies within a wall or a building (true and written to `out`), or false. */
  groundBeside?(x: number, z: number, out: P2): boolean;
}

/** Something the player can interact with, as found near a point. */
export interface InteractCandidate {
  target: TargetRef;
  x: number;
  z: number;
  /** Distance from the query point (m). */
  distance: number;
  label: string;
}

/** A person with a quest mark (docs/CIV.md §1) and where to find them. */
export interface MarkedPerson {
  person: PersonId;
  kind: 'quest' | 'turnin';
  x: number;
  z: number;
  /** They are an agent in the zone (drawn, with the mark over their head). */
  inZone: boolean;
  /** Not out in the open (in a building by their schedule): not drawn, but the compass and the minimap still show them. */
  indoors: boolean;
}

/** Doors of buildings (additive, docs/INTERIORS.md): a view of the zone, not saved. Door = index in the building's plan. */
export interface DoorsApi {
  /** Someone goes through: it opens and swings to behind them after `hold` seconds. */
  pass(building: number, door: number, hold?: number): void;
  /** Opened or shut by hand. */
  set(building: number, door: number, open: boolean): void;
  isOpen(building: number, door: number): boolean;
  /** Is the door locked to this person now (night, a home not theirs, a place shut up), and the words for it. */
  /** Additive: a lord's own door as the player finds it (sim/wilds/halls.ts). */
  bars?: ((p: Person, b: BuildingState) => 'open' | { why: string } | null) | null;
  lockFor(person: Person, building: BuildingState, door: number): { locked: boolean; why: string };
}

export interface ZoneApi {
  readonly nav: NavApi;
  /** Additive (interiors): the seat of a great house and the places round it for its lord's guards; null when it has none (hallSpots.ts). */
  hall?(building: number, guards: number): import('./hallSpots').Hall | null;
  /** Additive (interiors): the doors' leaves and locks. */
  readonly doorBook?: DoorsApi;
  agents(): readonly ZoneAgent[];
  agent(person: PersonId): ZoneAgent | null;
  animals(): readonly ZoneAnimal[];
  /** Schedule position of anyone (in or out of the zone). */
  whereabouts(person: PersonId, absDay?: number): Whereabouts;
  /**
   * Interactables within `range` of (x, z) — people, animals, building doors/work spots, strips,
   * trees and rocks (scatter), loose items — best first, preferring things in front (`yaw`).
   */
  interactables(x: number, z: number, yaw: number, range: number, out: InteractCandidate[]): InteractCandidate[];
  /** Take an NPC off their routine (conversation, trade) facing `face`, or hand them back. */
  hold(person: PersonId, face?: PersonId): void;
  release(person: PersonId): void;
  /** Give an NPC an order (quests, followers, scripted scenes). */
  command(person: PersonId, order: AgentOrder): void;
  /**
   * Make a person an agent at (x, z) regardless of their schedule (encounters, bandits, a patrol,
   * a messenger), kept until `dismiss`. They follow `command` orders; unordered they idle/face the player.
   */
  summon?(person: PersonId, x: number, z: number, yaw?: number, opts?: SummonOpts): void;
  dismiss?(person: PersonId): void;
  /** Spawn a temporary animal (wolf pack, stray beast) at (x, z); returns its id. */
  summonAnimal?(kind: AnimalKind, x: number, z: number, hostile: boolean): number;
  dismissAnimal?(id: number): void;
  /** A beast was killed outside the household's slaughtering (a blade, an arrow): it is out of the zone, and not put back today. */
  slayAnimal?(id: number): void;
  /** A crash, a fire: the beasts within `range` bolt from it. */
  frighten?(x: number, z: number, range: number): void;
  /** Where the plough has the player while they plough with a team (docs/WORKSHOPS.md §The plough team): the stilts, going at `speed`; null when they do not. */
  ploughStand?(): { x: number; z: number; yaw: number; speed: number } | null;
  /** Speech bubble over a person for `seconds`. */
  say(person: PersonId, text: string, seconds?: number): void;
  /** The player's body: position is read every step, draw item is included in the view. */
  attachPlayer(person: PersonId, draw: CharacterDrawItem): void;
  /** Additive (docs/INTERIORS.md §Solid things): the player's step from (x0, z0) to `p` held out of people and beasts; true when he met one. */
  firm?(x0: number, z0: number, p: { x: number; z: number }, r: number, y: number, dt: number): boolean;
  detachPlayer(): void;
  /** Re-place everyone at their schedule positions (after sleep/wait skips, travel, load, switch). */
  resync(): void;
  /** Carry-look and held items the routine gives a person for an activity (shared with the player). */
  propsFor(person: PersonId, activity: Activity): { mainHand: HeldItem; offHand: HeldItem; carry: CarryLook };

  // ---- additive (clarity pass): nameplates. Optional so fakes need not implement them. ----
  /**
   * The people who have a task or request for the player right now (the objectives module's givers): their nameplate
   * carries `mark: 'quest'`. Replaces the previous list; open happenings requests are always included as well.
   */
  setQuestGivers?(ids: readonly PersonId[]): void;
  /** The person the player is tracking (journal "Find"): their plate carries `mark: 'track'`. 0 clears. */
  setTrackedPerson?(id: PersonId): void;
  /**
   * Civilization pass (docs/CIV.md §1): the full set of quest marks — 'quest' ("!": has something for the player) and
   * 'turnin' ("?": the player has a task ready to hand in to them). Replaces the previous set; supersedes setQuestGivers
   * (which stays: it sets 'quest' marks only). Open happenings requests are always included as 'quest'.
   */
  setQuestMarks?(marks: ReadonlyArray<{ person: PersonId; kind: 'quest' | 'turnin' }>): void;

  // ---- additive (civilization pass): led animals. Optional; the actions *Lead* / *Let go* (src/agents/lead.ts) use them. ----
  /** The person takes one of their household's animals on a halter (a few at a time): it follows them at their pace. */
  leadAnimal?(id: number, person: PersonId): { ok: boolean; reason?: string };
  /** Lets a led animal go. */
  releaseLed?(id: number): boolean;
  /** The animals a person leads, in the order they follow. */
  ledBy?(person: PersonId): readonly ZoneAnimal[];
  /**
   * The people with a quest mark over their head right now ('quest' = has something for the player, 'turnin' = a task ready to hand
   * in to them), with where they are — in the zone or by their schedule, indoors or not — for the compass and the minimap.
   */
  markedPeople?(): ReadonlyArray<MarkedPerson>;

  // ---- additive (player module): riding. Optional; without them the player still rides, but the
  // household's animal keeps standing where it was (a second horse is drawn). ----
  /** The player mounts this animal: the zone stops drawing it and keeps it out of its routines. False = cannot be ridden. */
  claimAnimal?(id: number): boolean;
  /** The player dismounted: the animal is a household animal again, standing here. */
  releaseAnimal?(id: number, x: number, z: number, yaw: number): void;
  /**
   * Civilization pass (X, the whistle): the person's household horse comes to them at a trot — from where it stands in the zone, from the stable
   * at the edge of sight when it was stabled or left far off. `eta` is the seconds it will take; refused (with a reason) when the
   * household keeps no horse or it is too far to hear the whistle (about 900 m).
   */
  callHorse?(person: PersonId): { ok: boolean; reason?: string; eta?: number; animal?: number };

  // ---- civilization pass, wave B (docs/CIV.md §9); optional ----
  /** Where defenders stand on a settlement's fortifications: along the wall-walks, on the towers, over the gate (heights from
   *  the building models). The watch stands there on alert; the combat module puts archers and the gate's defenders there in a
   *  storm. Empty for an unwalled place. Stable for a settlement until its fortifications change. */
  wallStations?(settlement: number): readonly WallStation[];
}

/** One place on a fortification for a defender (CIV §9). */
export interface WallStation {
  /** The wall, palisade, tower or gatehouse it stands on. */
  building: number;
  kind: 'wall' | 'palisade' | 'tower' | 'gate';
  x: number;
  /** Height of the walk the defender stands on (world m, absolute). */
  y: number;
  z: number;
  /** Facing outwards (radians, 0 faces +z): where the defender looks and shoots. */
  yaw: number;
}
