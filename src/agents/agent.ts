// One person in the detail zone: a body with a position, a path, an intention taken from the
// schedule, a small state machine for the micro-behaviour at the spot (work loops, breaks, chatting)
// and the draw item the renderer shows.
import type { AnimState, BackLook, CarryLook, CharacterDrawItem, HeldItem } from '../core/view';
import type { TargetRef } from '../sim/actions';
import type { Person, PersonId } from '../sim/state';
import { MAX_WAYPOINTS } from './nav/path';
import type { Plate } from './plates';
import { Mode, type ModeId } from './schedule';
import type { YardStop } from '../sim/workyards';
import type { Activity, AgentGait, AgentOrder, ZoneAgent } from './types';

/** Movement states. */
export const St = {
  /** At the spot, doing the animation. */
  Idle: 0,
  /** Following the path. */
  Walk: 1,
  /** Waiting for a path. */
  Wait: 2,
  /** At the door of a building they are about to enter. */
  Door: 3,
  /** Stepping in or out through a door (no collision). */
  Ghost: 4,
} as const;
export type StId = (typeof St)[keyof typeof St];

/** What an agent does with its time at the spot (micro-states of the work loop). */
export const Ph = {
  Work: 0,
  /** A short pause: stretch, drink, look about. */
  Break: 1,
  /** Chasing/fleeing/running about (children). */
  Run: 2,
  /** Archery: draw / aim / loose / rest. */
  Draw: 3,
  Aim: 4,
  Loose: 5,
  Rest: 6,
  /** Shifting a step or two along the furrow. */
  Step: 7,
} as const;

export class Agent implements ZoneAgent {
  readonly personId: PersonId;
  x = 0; y = 0; z = 0; yaw = 0; speed = 0;
  activity: Activity = 'idle';
  goal: TargetRef | null = null;
  control: 'ai' | 'held' | 'script' = 'ai';
  visible = true;
  readonly draw: CharacterDrawItem;

  person: Person;
  radius = 0.28;
  age = 30;
  tier = 2;
  /** Unhurried walking pace (m/s, pace.ts `walkSpeed`) and the pace of a run; may this person break into a jog when badly late. */
  baseSpeed = 1.3;
  runSpeed = 3.2;
  canRun = true;
  /** At his place at the plough (Mode.Plough): from then on he goes with the team (ploughteams.ts). */
  hitched = false;
  // last step displacement (the view extrapolates by it between steps)
  dx = 0; dz = 0; dy = 0;
  prevYawRate = 0;

  // ---- intention ----
  sig = 0;
  mode: ModeId = Mode.Stay;
  tx = 0; tz = 0; tyaw = 0;
  bx = 0; bz = 0;
  building = -1;
  wantIn = false;
  wantAway = false;
  group = -1;
  anim: AnimState = 'idle';
  main: HeldItem = 'none';
  off: HeldItem = 'none';
  carry: CarryLook = 'none';
  back: BackLook = 'none';
  seat = 0;
  radiusWander = 0;
  replanAt = 0;
  /** Absolute day the schedule wants the agent at its target (a walk is paced to arrive then). */
  arriveBy = 0;
  intentLabel = '';
  /** What the stretch of the day is called, for the stops of a round that have no name of their own. */
  baseLabel = '';
  /** When he next looks whether he stands in somebody's way (zone seconds). */
  apartT = 0;

  // ---- movement ----
  st: StId = St.Idle;
  readonly path = new Float32Array(MAX_WAYPOINTS * 2);
  pathN = 0;
  pathI = 0;
  pathAsked = 0;
  /** The route of the last errand/patrol leg A→B, reused (reversed) for the way back. */
  readonly route = new Float32Array(MAX_WAYPOINTS * 2);
  routeN = 0;
  pathFails = 0;
  /** The path in hand ends short of the goal (it lies beyond the map the navigation knows, or beyond a search): go on from its end. */
  cont = false;
  contN = 0;
  stuck = 0;
  /** Until when (zone seconds) things in the open do not stop him: he found no way round. */
  light = 0;
  /** The corner he makes for round something in the open, and until when (zone seconds; 0 = straight on). */
  cornX = 0; cornZ = 0; cornT = 0; corner = false;
  /** How fast he really gets on (m/s, smoothed): the legs go by it. */
  real = 0;
  progX = 0; progZ = 0; progT = 0;
  ghostX = 0; ghostZ = 0;
  /** Passing a shut gate by its wicket: the steps still to go, and the place beyond it. */
  wicket = 0; wicketX = 0; wicketZ = 0;
  /** When (zone time) the door they stand at was last checked against the schedule. */
  doorCheck = 0;
  runPace = false;
  /** The pace asked for, as a multiple of the person's unhurried walk (1 = their own walk, up to MAX_HURRY hurrying; more = a run). */
  paceScale = 1;
  /** Speed along the way now (m/s): a walker eases into a stride and out of it. */
  vel = 0;
  /** The current walk has a time the schedule wants it over by (`arriveBy`): the pace is looked at again about once a second. */
  scheduled = false;
  paceT = 0;
  /** Jogging because badly late. */
  jog = false;
  /** Ground speed smoothed over a fraction of a second: what the renderer's stride follows. */
  msm = 0;
  /** Terrain speed factor under the feet (refreshed a few times a second). */
  tf = 1;
  wading = false;

  // ---- a post on a wall or a tower (a town on alert, docs/CIV.md §9) ----
  /** Height above the ground at which the agent stands now (m), and: walking to the foot of the stair to go up to a post. */
  elev = 0;
  wantUp = false;
  /** Where the post is (the top of the wall above the foot of the stair the agent walks to). */
  postX = 0;
  postZ = 0;

  // ---- riding (the patrol, civilization pass): drawn on a horse, moving at the horse's gaits (pace.ts) ----
  mounted = false;
  mountCoat = 0x5a3a22;
  /** 1 = on his way to the horse his day has him ride, 2 = riding back to leave it; and until when (zone time) he is getting up or down. */
  saddle: 0 | 1 | 2 = 0;
  saddleT = 0;
  /** A tool or a load lent to empty hands for the length of a task (behaviour.ts furnish): the task's clip, and what. */
  lent = '';
  lentWhat = '';
  /** The speed asked of the horse now (m/s), and the order's top gait. */
  rideTo = 0;
  gait: AgentGait = 'walk';
  /** The order that tracks a person: where it last aimed, and the seconds to the next fresh path. */
  apX = 0;
  apZ = 0;
  apT = 0;

  // ---- micro behaviour ----
  ph: number = Ph.Work;
  breakAnim: AnimState = 'idle';
  /** Mode.Rounds (working world pass): the stops, the seconds of the circuit on the yard's clock (0: at his own pace), the stop he is at. */
  rounds: readonly YardStop[] | null = null;
  roundS = 0;
  stop = -1;
  /** He has had his word with whoever he serves at this stop. */
  said = false;
  timer = 0;
  counter = 0;
  leg = 0;
  stepsDone = 0;
  stepDir = 1;
  partner = 0;
  facing = NaN;

  // ---- nameplate (plates.ts) ----
  plate: Plate | null = null;
  /** The draw item shows the plate now (not a spoken line or a debug label). */
  plateOn = false;

  // ---- reactions and speech ----
  speech: string | null = null;
  speechUntil = 0;
  overlay: AnimState | '' = '';
  overlayUntil = 0;
  greetCool = 0;
  lookYaw = 0;
  lookTarget = 0;

  // ---- scripted / held ----
  heldFace = 0;
  heldUntil = 0;
  order: AgentOrder | null = null;
  orderT = 0;

  // ---- bookkeeping ----
  dead = false;
  /** Summoned by the game (encounters, patrols): exempt from the zone cap and hysteresis until dismissed. */
  summoned = false;
  spawnedAt = 0;
  distFocus = 0;
  gridIndex = -1;

  constructor(person: Person, draw: CharacterDrawItem) {
    this.personId = person.id;
    this.person = person;
    this.draw = draw;
  }

  setPath(xs: Float32Array, zs: Float32Array, n: number): void {
    const m = Math.min(n, MAX_WAYPOINTS);
    for (let i = 0; i < m; i++) { this.path[i * 2] = xs[i]; this.path[i * 2 + 1] = zs[i]; }
    this.pathN = m;
    this.pathI = 0;
  }

  setDirect(x: number, z: number): void {
    this.path[0] = x; this.path[1] = z;
    this.pathN = 1;
    this.pathI = 0;
  }
}
