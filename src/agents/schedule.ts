// Schedules → whereabouts. A deterministic, cheap function of the person (career, age, sex, rank,
// household, home, health), the kind of day (work day, market day of their market town, holy day),
// the season (daylight), the weather and the time of day. It never touches the RNG or any state, so
// it can be asked about anyone at any time: "Where is Agnes at noon on the holy day?".
//
// The day is built from anchors relative to sunrise and sunset (people rose with the sun): rise,
// chores, work, the midday meal, work, evening, bed. On a holy day: dress, walk to church, Mass
// (indoors), the churchyard, then leisure — archery at the butts for men and youths (the 1363
// statute, SPEC §4), gossip, games, the alehouse. On a market day people carry goods to their
// market town. The economy's `workSpot` wins whenever it names a place; otherwise career defaults
// say where a farmer, smith, alewife, shepherd, priest, soldier… spends the day.
import { BUILDINGS, type BuildingKind } from '../content/types';
import type { P2 } from '../core/math';
import { hash01, smoothstep } from '../core/math';
import { DAY_SECONDS, daylight, toDate, type Season } from '../core/time';
import type { AnimState, BackLook, CarryLook, HeldItem } from '../core/view';
import { dayPart, isHolyDay, isMarketDay } from '../sim/calendar';
import type { CareerId } from '../sim/careers';
import type { EconomyApi, WorkSpot } from '../sim/economy/types';
import { ageYears, type BuildingState, type GameState, type Person } from '../sim/state';
import { sampleWeather, type WeatherSample } from '../sim/weather';
import { CHUNK_SIZE, CHUNKS_PER_SIDE, type ScatterItem, type Strip, type WorldModel } from '../world/types';
import { doorStand, frontPoint, type DoorPoint } from './geometry';
import { Itineraries, type RoundKind } from './itinerary';
import { DETOUR, MAX_HURRY, WALK_BASE, walkSpeed } from './pace';
import { Places, type SettlementPlaces } from './places';
import { siteSpot, type SiteSpot, type SiteWork } from './sites';
import type { AlertLevel } from '../sim/wave3';
import { stableKeptBy } from '../sim/stables';
import { workYards, type WorkYards, type Yard, type YardStop } from '../sim/workyards';
import type { Activity, WallStation, Whereabouts } from './types';

// ---------------------------------------------------------------------------------------------
// Intent: what a person is doing and where, right now
// ---------------------------------------------------------------------------------------------

/** How the agent behaves once at the spot. */
export const Mode = {
  /** Stand or sit at the spot doing the animation. */
  Stay: 0,
  /** Loiter: drift to random points within `radius` of the spot, pausing between. */
  Wander: 1,
  /** Go back and forth between the spot and (bx, bz), carrying `carry` on one leg. */
  Errand: 2,
  /** Walk a loop through the spot, (bx, bz) and back. */
  Patrol: 3,
  /** Run about within `radius` of the spot (children). */
  Play: 4,
  /** Archery practice: draw, aim, loose, repeat. */
  Shoot: 5,
  /** Work the spot, shifting slowly along the strip direction `yaw`. */
  Furrow: 6,
  /** Go round the stops of `rounds`: a workshop's yard, a bout at the pell, a patrol (working world pass, docs/WORKSHOPS.md). */
  Rounds: 7,
  /** At the plough: the stilts or the goad of a team, wherever the team is on its strip (ploughteams.ts, docs/WORKSHOPS.md). */
  Plough: 8,
} as const;
export type ModeId = (typeof Mode)[keyof typeof Mode];

export interface Intent {
  activity: Activity;
  label: string;
  settlement: number;
  /** Building to enter (when indoors) or stand at; −1 outdoors. */
  building: number;
  indoors: boolean;
  /** Not in this settlement now (visitors who went home). */
  away: boolean;
  /** Walking out of the settlement to go away (to the gate or the edge); `x`, `z` are that exit. */
  leaving: boolean;
  x: number;
  z: number;
  yaw: number;
  anim: AnimState;
  main: HeldItem;
  off: HeldItem;
  carry: CarryLook;
  back: BackLook;
  /** Seat height when anim is 'sit'. */
  seat: number;
  mode: ModeId;
  radius: number;
  bx: number;
  bz: number;
  /** People with the same group key at the same place stand facing a common centre and talk. */
  group: number;
  /** Absolute days this stretch of the day starts and ends. While `travel` < 1 these are the place being walked to: `from` is the time of arrival. */
  from: number;
  until: number;
  /** The earliest the person sets out for their next place (the stretch ends `until`; they must walk in time to be there). */
  leave: number;
  /** Where the person was before (travel interpolation) and how far along they are (1 = arrived). */
  prevX: number;
  prevZ: number;
  travel: number;
  /** While `travel` < 1: the absolute day the walk is due to end (the person set out early enough to be there then, at their own pace). */
  arrive: number;
  /** Where the person enters/leaves the settlement when `away` flips (a gate). */
  exitX: number;
  exitZ: number;
  /** Civilization pass: height above the ground the person stands at (a post on a wall or a tower); 0 on the ground. */
  elev: number;
  /** Mode.Rounds: the stops; the seconds of the whole circuit on the yard's clock (0: each stop is left when its seconds are up, a patrol); in the saddle. */
  rounds: readonly YardStop[] | null;
  roundS: number;
  ride: boolean;
}

export function newIntent(): Intent {
  return {
    activity: 'idle', label: '', settlement: -1, building: -1, indoors: false, away: false, leaving: false, x: 0, z: 0, yaw: 0,
    anim: 'idle', main: 'none', off: 'none', carry: 'none', back: 'none', seat: 0, mode: Mode.Stay, radius: 0, bx: 0, bz: 0,
    group: -1, from: 0, until: 0, leave: 0, prevX: 0, prevZ: 0, travel: 1, arrive: 0, exitX: NaN, exitZ: NaN, elev: 0,
    rounds: null, roundS: 0, ride: false,
  };
}

/** Copies every field of an intent (the place being walked to becomes the intent while its walk is on). */
function assign(o: Intent, s: Intent): void {
  o.activity = s.activity; o.label = s.label; o.settlement = s.settlement; o.building = s.building; o.indoors = s.indoors; o.away = s.away;
  o.leaving = s.leaving; o.x = s.x; o.z = s.z; o.yaw = s.yaw; o.anim = s.anim; o.main = s.main; o.off = s.off; o.carry = s.carry; o.back = s.back;
  o.seat = s.seat; o.mode = s.mode; o.radius = s.radius; o.bx = s.bx; o.bz = s.bz; o.group = s.group; o.from = s.from; o.until = s.until;
  o.exitX = s.exitX; o.exitZ = s.exitZ; o.elev = s.elev;
  o.rounds = s.rounds; o.roundS = s.roundS; o.ride = s.ride;
}

function reset(o: Intent): void {
  o.activity = 'idle'; o.label = ''; o.building = -1; o.indoors = false; o.away = false; o.leaving = false; o.yaw = 0;
  o.anim = 'idle'; o.main = 'none'; o.off = 'none'; o.carry = 'none'; o.back = 'none'; o.seat = 0; o.mode = Mode.Stay;
  o.radius = 0; o.bx = 0; o.bz = 0; o.group = -1; o.travel = 1; o.arrive = 0; o.exitX = NaN; o.exitZ = NaN; o.elev = 0;
  o.rounds = null; o.roundS = 0; o.ride = false;
}

// ---------------------------------------------------------------------------------------------
// Work templates
// ---------------------------------------------------------------------------------------------

type Where =
  | 'strip' | 'door' | 'home' | 'pasture' | 'wood' | 'market' | 'church' | 'manor' | 'guard' | 'drill' | 'walls'
  | 'well' | 'green' | 'cloister' | 'garden' | 'stroll' | 'errand' | 'road' | 'offduty';

interface Work {
  where: Where;
  /** For 'door': the workplace kinds in order of preference. */
  kinds?: readonly BuildingKind[];
  anim: AnimState;
  main?: HeldItem;
  off?: HeldItem;
  carry?: CarryLook;
  label: string;
  /** Works under cover when it is wet. */
  shelter?: boolean;
}

const W = (where: Where, anim: AnimState, label: string, o: Partial<Work> = {}): Work => ({ where, anim, label, ...o });

const WORK: Partial<Record<CareerId, Work>> = {
  farmer: W('strip', 'work_hoe', 'Working the strips', { main: 'hoe' }),
  cottar: W('strip', 'work_hoe', 'Working the strips', { main: 'hoe' }),
  labourer: W('strip', 'work_hoe', 'Labouring', { main: 'hoe' }),
  yeoman: W('strip', 'work_hoe', 'Seeing to his land', { main: 'hoe' }),
  woodward: W('wood', 'work_axe', 'Felling wood', { main: 'axe' }),
  shepherd: W('pasture', 'idle', 'Minding the flock', { main: 'crook' }),
  swineherd: W('pasture', 'idle', 'Minding the pigs', { main: 'staff' }),
  alewife: W('door', 'work_stir', 'Brewing ale', { kinds: ['brewhouse', 'alehouse', 'tavern'], main: 'ladle', shelter: true }),
  tavern_keeper: W('door', 'work_lift', 'Keeping the tavern', { kinds: ['tavern', 'alehouse'], carry: 'barrel', shelter: true }),
  cook: W('door', 'work_stir', 'Cooking', { kinds: ['manor_house', 'palace', 'great_hall', 'tavern', 'alehouse'], main: 'ladle', shelter: true }),
  smith: W('door', 'work_hammer', 'At the forge', { kinds: ['smithy', 'bloomery'], main: 'hammer', off: 'tongs', shelter: true }),
  carpenter: W('door', 'work_saw', 'Sawing timber', { kinds: ['carpenter', 'sawpit'], main: 'saw', shelter: true }),
  mason: W('church', 'work_pick', 'Dressing stone', { main: 'hammer', off: 'chisel' }),
  tanner: W('door', 'work_stir', 'Tanning hides', { kinds: ['tannery'], main: 'staff' }),
  weaver: W('door', 'work_spin', 'Weaving', { kinds: ['weaver'], main: 'distaff', shelter: true }),
  tailor: W('home', 'work_spin', 'Sewing', { main: 'distaff', shelter: true }),
  baker: W('door', 'work_knead', 'Baking', { kinds: ['bakehouse'], shelter: true }),
  miller: W('door', 'work_lift', 'At the mill', { kinds: ['watermill', 'windmill', 'fulling_mill'], carry: 'sack' }),
  butcher: W('door', 'work_hammer', 'Butchering', { kinds: ['slaughterhouse'], main: 'dagger', shelter: true }),
  cooper: W('door', 'work_hammer', 'Coopering', { kinds: ['carpenter', 'sawpit'], main: 'hammer', shelter: true }),
  cobbler: W('home', 'work_hammer', 'Mending shoes', { main: 'hammer', shelter: true }),
  potter: W('home', 'work_knead', 'Throwing pots', { shelter: true }),
  fuller: W('door', 'work_lift', 'Fulling cloth', { kinds: ['fulling_mill', 'watermill', 'weaver'], carry: 'bundle_wood' }),
  chandler: W('home', 'work_stir', 'Dipping candles', { main: 'ladle', shelter: true }),
  wheelwright: W('door', 'work_saw', 'Making wheels', { kinds: ['carpenter', 'sawpit'], main: 'saw', shelter: true }),
  saddler: W('home', 'work_hammer', 'Working leather', { main: 'hammer', shelter: true }),
  fisher: W('road', 'idle', 'Fishing', { main: 'staff' }),
  merchant: W('market', 'idle', 'Trading', { shelter: false }),
  peddler: W('market', 'carry_walk', 'Peddling', { carry: 'basket' }),
  shopkeeper: W('market', 'idle', 'Minding the shop', { shelter: false }),
  soldier: W('guard', 'idle', 'On guard', { main: 'spear' }),
  archer: W('drill', 'draw_bow', 'Archery practice', { main: 'longbow' }),
  man_at_arms: W('guard', 'idle', 'On guard', { main: 'spear', off: 'shield_heater' }),
  sergeant: W('walls', 'walk', 'Walking the walls', { main: 'sword' }),
  squire: W('drill', 'attack_slash', 'Drilling', { main: 'sword' }),
  page: W('errand', 'carry_walk', 'Running errands', { carry: 'basket' }),
  knight: W('manor', 'idle', 'About the manor', { main: 'none' }),
  lord: W('manor', 'idle', 'About the manor'),
  lady: W('manor', 'idle', 'In the garden'),
  noble: W('manor', 'idle', 'About the house'),
  priest: W('church', 'idle', 'At the church', { main: 'book' }),
  monk: W('cloister', 'work_hoe', 'In the cloister garth', { main: 'hoe' }),
  nun: W('cloister', 'work_hoe', 'In the cloister garth', { main: 'hoe' }),
  prior: W('cloister', 'idle', 'Overseeing the house', { main: 'book' }),
  abbot: W('cloister', 'idle', 'Overseeing the house', { main: 'book' }),
  bishop: W('church', 'idle', 'At the cathedral', { main: 'book' }),
  clerk: W('manor', 'idle', 'Keeping accounts', { main: 'book' }),
  servant: W('errand', 'carry_walk', 'Serving the household', { carry: 'bucket' }),
  steward: W('stroll', 'idle', 'Going about the manor', { main: 'book' }),
  bailiff: W('stroll', 'idle', 'Inspecting the fields', { main: 'staff' }),
  healer: W('garden', 'work_dig', 'Gathering herbs', { main: 'spade', shelter: true }),
  midwife: W('garden', 'work_dig', 'Gathering herbs', { main: 'spade', shelter: true }),
  beggar: W('church', 'sit', 'Begging at the church'),
};

/**
 * Rotas: what a role does through the week, half a day at a time, beside its main work (`WORK`). A knight rides the
 * bounds, trains the men at the yard, sees to his arms at the forge and attends his lord; a soldier stands guard,
 * walks the walls and drills; a smith forges and shoes horses; a priest says the office and visits the sick. The
 * entry is chosen by the person, the day and the half of it, so the same man is seen at different duties.
 */
const ROTA: Partial<Record<CareerId, readonly Work[]>> = {
  knight: [
    W('walls', 'walk', 'Riding the bounds on patrol', { main: 'sword' }),
    W('drill', 'attack_slash', 'Training the men at arms', { main: 'sword', off: 'shield_heater' }),
    W('door', 'work_hammer', 'At the forge, seeing to his arms', { kinds: ['smithy'], main: 'hammer' }),
    W('manor', 'idle', 'Attending the lord'),
    W('drill', 'attack_slash', 'Sword practice', { main: 'sword' }),
    W('drill', 'ride_charge', 'Tilting at the quintain', { main: 'lance' }),
  ],
  squire: [
    W('drill', 'attack_slash', 'Drilling with the sword', { main: 'sword' }),
    W('door', 'work_hammer', 'Scouring his knight\'s mail', { kinds: ['smithy', 'stable'], main: 'hammer' }),
    W('door', 'work_lift', 'Grooming the horses', { kinds: ['stable'], carry: 'bucket' }),
    W('manor', 'idle', 'Waiting on his knight'),
    W('drill', 'ride_charge', 'Tilting at the quintain', { main: 'lance' }),
  ],
  man_at_arms: [
    W('guard', 'idle', 'On guard', { main: 'spear', off: 'shield_heater' }),
    W('walls', 'walk', 'On patrol', { main: 'spear' }),
    W('drill', 'attack_slash', 'Drilling the levy', { main: 'sword' }),
    W('offduty', 'idle', 'Off duty'),
  ],
  soldier: [
    W('guard', 'idle', 'On guard', { main: 'spear' }),
    W('walls', 'walk', 'On patrol', { main: 'spear' }),
    W('drill', 'attack_slash', 'At drill', { main: 'spear' }),
    W('walls', 'walk', 'On patrol', { main: 'spear' }),
    W('offduty', 'idle', 'Off duty'),
    W('offduty', 'idle', 'Off duty'),
  ],
  sergeant: [
    W('walls', 'walk', 'Walking the walls', { main: 'sword' }),
    W('drill', 'attack_slash', 'Training the levy', { main: 'sword' }),
    W('guard', 'idle', 'Inspecting the guard', { main: 'sword' }),
  ],
  archer: [
    W('drill', 'draw_bow', 'Archery practice', { main: 'longbow' }),
    W('walls', 'walk', 'On watch on the walls', { main: 'longbow' }),
    W('door', 'work_hammer', 'Fletching arrows', { kinds: ['carpenter', 'smithy'], main: 'dagger' }),
    W('offduty', 'idle', 'Off duty'),
  ],
  lord: [
    W('manor', 'idle', 'Holding court in the hall'),
    W('stroll', 'walk', 'Inspecting the fields'),
    W('walls', 'walk', 'Inspecting the walls'),
    W('drill', 'idle', 'Training the men'),
  ],
  lady: [
    W('manor', 'idle', 'Ordering the household'),
    W('garden', 'work_dig', 'In the garden', { main: 'spade' }),
    W('church', 'idle', 'At prayer'),
    W('manor', 'work_spin', 'At her needlework', { main: 'distaff' }),
  ],
  smith: [
    W('door', 'work_hammer', 'At the forge', { kinds: ['smithy'], main: 'hammer', off: 'tongs', shelter: true }),
    W('door', 'work_hammer', 'Shoeing horses', { kinds: ['stable', 'smithy'], main: 'hammer', shelter: true }),
    W('door', 'work_hammer', 'Forging blades', { kinds: ['smithy'], main: 'hammer', off: 'tongs', shelter: true }),
  ],
  priest: [
    W('church', 'idle', 'Saying the office', { main: 'book' }),
    W('errand', 'walk', 'Visiting the sick', { main: 'book' }),
    W('garden', 'work_dig', 'In the glebe garden', { main: 'spade' }),
  ],
  healer: [
    W('garden', 'work_dig', 'Gathering herbs', { main: 'spade', shelter: true }),
    W('errand', 'carry_walk', 'Tending the sick', { carry: 'basket' }),
    W('home', 'work_stir', 'Preparing remedies', { main: 'ladle', shelter: true }),
  ],
  midwife: [
    W('garden', 'work_dig', 'Gathering herbs', { main: 'spade', shelter: true }),
    W('errand', 'carry_walk', 'Visiting mothers', { carry: 'basket' }),
  ],
  servant: [
    W('errand', 'carry_walk', 'Fetching water', { carry: 'bucket' }),
    W('errand', 'carry_walk', 'Carrying firewood', { carry: 'bundle_wood' }),
    W('home', 'work_stir', 'Scrubbing pots', { main: 'ladle', shelter: true }),
    W('garden', 'work_dig', 'Weeding the garden', { main: 'spade' }),
  ],
  steward: [
    W('manor', 'idle', 'Keeping the accounts', { main: 'book' }),
    W('stroll', 'walk', 'Going about the manor', { main: 'book' }),
    W('market', 'idle', 'Buying for the household'),
  ],
  bailiff: [
    W('stroll', 'walk', 'Inspecting the fields', { main: 'staff' }),
    W('strip', 'idle', 'Overseeing the week-work', { main: 'staff' }),
  ],
  carpenter: [
    W('door', 'work_saw', 'Sawing timber', { kinds: ['carpenter', 'sawpit'], main: 'saw', shelter: true }),
    W('church', 'work_pick', 'Mending the church roof', { main: 'hammer' }),
  ],
  mason: [
    W('church', 'work_pick', 'Dressing stone', { main: 'chisel' }),
    W('walls', 'walk', 'Surveying the walls'),
  ],
  page: [
    W('errand', 'carry_walk', 'Running errands', { carry: 'basket' }),
    W('drill', 'attack_slash', 'Learning the sword', { main: 'sword' }),
  ],
  clerk: [
    W('manor', 'idle', 'Keeping accounts', { main: 'book' }),
    W('church', 'idle', 'Copying letters', { main: 'book' }),
  ],
  woodward: [
    W('wood', 'work_axe', 'Felling wood', { main: 'axe' }),
    W('wood', 'walk', 'Walking the woods for poachers', { main: 'staff' }),
  ],
};

/** The rota entry for this person in this half of the day (undefined: the role has no rota). */
export function rotaWork(p: Person, day: number, morning: boolean): Work | undefined {
  const r = ROTA[p.career];
  if (!r || r.length === 0) return undefined;
  return r[Math.floor(hash01(p.id, day * 2 + (morning ? 0 : 1) + 300) * r.length) % r.length];
}

/** Every duty a role does (for the "who is this" card). */
export function dutiesOf(career: CareerId): string[] {
  const r = ROTA[career];
  const w = WORK[career];
  const out = new Set<string>();
  if (w) out.add(w.label);
  for (const x of r ?? []) out.add(x.label);
  return [...out];
}

const MONASTIC: ReadonlySet<CareerId> = new Set<CareerId>(['monk', 'nun', 'prior', 'abbot']);
/** Trees a man takes an axe to. */
const TIMBER: ReadonlySet<string> = new Set(['oak', 'beech', 'birch', 'ash', 'willow', 'pine', 'spruce', 'deadtree']);
/** Whom one looks for by day, and where he is then: at his post. */
export const POSTED: ReadonlySet<CareerId> = new Set<CareerId>(['smith', 'tavern_keeper', 'alewife', 'merchant', 'shopkeeper', 'baker', 'butcher', 'miller', 'priest', 'steward']);
const MARKET_SELLERS: ReadonlySet<CareerId> = new Set<CareerId>([
  'merchant', 'shopkeeper', 'peddler', 'baker', 'butcher', 'weaver', 'tailor', 'cobbler', 'potter', 'chandler', 'cooper', 'tanner', 'saddler',
]);
const ARMS: ReadonlySet<CareerId> = new Set<CareerId>(['soldier', 'archer', 'crossbowman', 'man_at_arms', 'sergeant']);
/** People who come to a workshop on their own business, and the places in a yard that are its craftsman's. */
const GUESTS: ReadonlySet<CareerId> = new Set<CareerId>(['knight', 'squire', 'lord', 'sergeant', 'man_at_arms', 'soldier', 'archer', 'crossbowman']);
const MASTERS: ReadonlySet<string> = new Set(['smith', 'striker', 'founder', 'carpenter']);
const EMPTY_POSTS: readonly WallStation[] = [];
const POST_SPLIT = new WeakMap<readonly WallStation[], { high: WallStation[]; low: WallStation[] }>();

// ---------------------------------------------------------------------------------------------
// The schedule
// ---------------------------------------------------------------------------------------------

export interface ScheduleDeps {
  state: GameState;
  world: WorldModel;
  places: Places;
  economy: EconomyApi;
  /** Who works on which construction site today (absent without the construction module). */
  sites?: SiteWork;
  /** Civilization pass (wave B): where a prisoner is held (the law module's record; absent without it). */
  held?: (person: number) => { settlement: number; building: number } | null;
  /** How a settlement stands: 'peace' | 'watch' | 'alarm' | 'assault' (the military module's `alertOf`; absent = peace). */
  alert?: (settlement: number) => AlertLevel;
  /** The posts on a settlement's fortifications (walls, towers, gates) where the watch stands on alert. */
  posts?: (settlement: number) => readonly WallStation[];
  /** The plough teams out today: who goes with one, and which strips they are on (ploughteams.ts). */
  teams?: PloughDuties;
}

/** What the schedule asks of the plough teams. */
export interface PloughDuties {
  duty(person: number, now: number): { role: 'plough' | 'goad'; from: number; until: number; x: number; z: number; yaw: number } | null;
  has(strip: number): boolean;
}

interface DayTimes {
  sr: number; ss: number;
  wake: number; chore: number; mealA: number; mealB: number; workEnd: number; bed: number;
  massA: number; massB: number; gatherA: number; afterB: number;
}

/**
 * Shortest and longest walk (days) the schedule gives between two places, kept in real seconds so they mean the same at any day length:
 * 6 s to 600 s (ten minutes) at 1×. People walk at the speed of people (pace.ts), so a long way takes a good part of a day: 300 m is a
 * walk of four minutes, and a farmer whose strips are 450 m off needs five or six. The longest walk the schedule allows is 600 s (about
 * 850 m as the crow flies at a brisk pace); a longer one is walked at the best pace the person can keep up, whoever is still on the road
 * when the schedule says they have arrived is late, and the bodies of people out of sight finish such a walk at once. (204 s, which was
 * 0.34 of the old ten-minute day, left the farmers of villages with distant fields on the road long after work had begun. 600 s is a
 * third of a thirty-minute day, about the same fraction of it as before, so the schedule's look-ahead over the end of each stretch costs
 * what it did.)
 */
const TRAVEL_MIN = 6 / DAY_SECONDS;
const TRAVEL_MAX = 600 / DAY_SECONDS;
/** Real seconds a person stays indoors after going in (long enough to be seen go in and not be out again at once), and out of doors. */
const DWELL_IN = 7.2 / DAY_SECONDS;
const DWELL_OUT = 1.2 / DAY_SECONDS;
/** A walk ends this long (real seconds, as days) before the stretch it leads to does. */
const WALK_SLACK = 12 / DAY_SECONDS;
/**
 * Days a walk of `d` metres is given at `pace` m/s (default the unhurried adult's walk; the path is longer than the straight line).
 * People set out early enough to be there when their next stretch of the day begins, each at their own pace (pace.ts `walkSpeed`);
 * those with a long way go briskly (up to MAX_HURRY times their pace).
 */
export function tripDays(d: number, pace: number = WALK_BASE): number {
  const brisk = 1 + (MAX_HURRY - 1) * 0.8 * smoothstep(100, 250, d);
  return Math.min(TRAVEL_MAX, Math.max(TRAVEL_MIN, (d * DETOUR) / (Math.max(0.5, pace) * brisk * DAY_SECONDS)));
}

export class Schedule {
  private readonly state: GameState;
  private readonly world: WorldModel;
  private readonly places: Places;
  private readonly economy: EconomyApi;
  private readonly sites: SiteWork | undefined;
  private readonly held: ScheduleDeps['held'];
  private readonly alert: ScheduleDeps['alert'];
  private readonly posts: ScheduleDeps['posts'];
  private readonly teams: PloughDuties | undefined;
  private readonly siteJob: SiteSpot = { x: 0, z: 0, yaw: 0, anim: 'idle', main: 'none', off: 'none', carry: 'none', label: '', haul: false, bx: 0, bz: 0 };
  private readonly times: DayTimes = { sr: 0, ss: 0, wake: 0, chore: 0, mealA: 0, mealB: 0, workEnd: 0, bed: 0, massA: 0, massB: 0, gatherA: 0, afterB: 0 };
  private readonly wx: WeatherSample = { cloud: 0, rain: 0, snow: 0, fog: 0, windX: 0, windZ: 0, temperature: 10 };
  private wxKey = NaN;
  private readonly spotCache = new Map<number, { day: number; spot: WorkSpot | null }>();
  private readonly door: DoorPoint = { x: 0, z: 0, yaw: 0 };
  private readonly door2: DoorPoint = { x: 0, z: 0, yaw: 0 };
  private readonly prev: Intent = newIntent();
  private readonly prev2: Intent = newIntent();
  private readonly pt: P2 = { x: 0, z: 0 };
  readonly yards: WorkYards;
  /** Who has which round of a yard, by yard and half day: nobody works at an anvil that is taken. */
  private readonly rosters = new Map<string, Map<number, number>>();
  private readonly rosterDay = new Map<string, number>();
  /**
   * Who has which place, for one place and one part of one day. When there are many, those of other days go: today's stay, or everybody who
   * is asked again in the middle of the morning might be given another man's work.
   */
  private newRoster(key: string, day: number): Map<number, number> {
    if (this.rosters.size > 4000) {
      for (const [k, d] of this.rosterDay) if (d !== day) { this.rosterDay.delete(k); this.rosters.delete(k); }
      if (this.rosters.size > 16000) { this.rosters.clear(); this.rosterDay.clear(); }
    }
    const taken = new Map<number, number>();
    this.rosters.set(key, taken); this.rosterDay.set(key, day);
    return taken;
  }

  private readonly jobs: Itineraries;
  /** The part of the day places are being given out for (day × 4 + morning, afternoon, evening). */
  private part = 0;

  constructor(deps: ScheduleDeps) {
    this.state = deps.state; this.world = deps.world; this.places = deps.places; this.economy = deps.economy; this.sites = deps.sites;
    this.held = deps.held; this.alert = deps.alert; this.posts = deps.posts; this.teams = deps.teams;
    this.yards = workYards(deps.world, deps.state);
    this.jobs = new Itineraries(this.yards, (key, person, n) => this.slot(key, person, n), (home, sp, p) => { const g = this.gardenSpot(home, sp, p); return g ? { x: g.x, z: g.z } : null; });
  }

  // ---- public ----

  whereabouts(p: Person, absDay: number, scratch: Intent = this.scratch2): Whereabouts {
    this.intent(p, absDay, scratch);
    const travelling = scratch.travel < 1;
    return {
      activity: travelling ? 'walk' : scratch.activity,
      settlement: scratch.settlement,
      building: travelling ? -1 : scratch.building,
      indoors: !travelling && (scratch.indoors || scratch.away),
      x: travelling ? scratch.prevX + (scratch.x - scratch.prevX) * scratch.travel : scratch.x,
      z: travelling ? scratch.prevZ + (scratch.z - scratch.prevZ) * scratch.travel : scratch.z,
      label: travelling ? 'On the way' : scratch.label,
    };
  }
  private readonly scratch2: Intent = newIntent();

  /** Fills `out` with what person `p` is doing at `absDay`. */
  intent(p: Person, absDay: number, out: Intent): Intent {
    this.plan(p, absDay, out, 0);
    return out;
  }

  /** Forces the weather every schedule sees (tests, dev pages); null returns to the simulated weather. */
  forceWeather(w: { rain?: number; snow?: number; temperature?: number } | null): void {
    this.forced = w ? { rain: w.rain ?? 0, snow: w.snow ?? 0, temperature: w.temperature ?? 12 } : null;
    this.wxKey = NaN;
  }
  private forced: { rain: number; snow: number; temperature: number } | null = null;

  /** Weather at a time (cached to ~15 minutes of game time). */
  weather(absDay: number): WeatherSample {
    const key = Math.floor(absDay * 96);
    if (key !== this.wxKey) {
      this.wxKey = key;
      sampleWeather(this.state.seed, key / 96, this.wx);
      if (this.forced) { this.wx.rain = this.forced.rain; this.wx.snow = this.forced.snow; this.wx.temperature = this.forced.temperature; }
    }
    return this.wx;
  }

  // ---- core ----

  private plan(p: Person, absDay: number, o: Intent, depth: number): void {
    reset(o);
    const day = Math.floor(absDay);
    const f = absDay - day;
    const home = this.homeOf(p);
    const sp = this.places.of(p.settlement);
    o.settlement = p.settlement;
    // default position: the home door
    this.homeDoor(p, home, sp, o);
    const age = ageYears(p, absDay);
    const T = this.dayTimes(p, absDay, day);
    const date = toDate(absDay);
    const holy = isHolyDay(day);
    const wx = this.weather(absDay);
    const wet = Math.max(wx.rain, wx.snow * 0.85);
    const cold = wx.temperature < -1.5;

    this.fromUntil(o, day, 0, 1);
    const marketTown = this.marketGoer(p, day, age);
    const ownMarket = !!sp && sp.settlement.market && isMarketDay(day, p.settlement);
    const alert: AlertLevel = this.alert && !p.flags.captive ? this.alert(p.settlement) : 'peace';
    if (p.flags.camp) {
      // a band's man (sim/hero): out at the camp in the wilds, raised there only when the hero comes near
      o.away = true; o.activity = 'home'; o.label = 'At the camp';
      return;
    }
    if (p.flags.captive) {
      // a prisoner neither works nor travels: he is in the cell he was put in (or away, held in another place) until he is freed
      this.fromUntil(o, day, 0, 1);
      this.prisoner(p, o, home);
    } else if (alert !== 'peace' && this.alerted(p, o, day, f, T, age, alert, home, sp)) {
      // ---- the place is on alert (CIV §9): the watch on the walls, the militia mustered, the people indoors under assault ----
    } else if (sp && this.onTower(p, o, day, f, age, sp)) {
      // ---- his turn up on the watchtower ----
    } else if (this.teams && this.atPlough(p, o, day, absDay)) {
      // ---- at the stilts or the goad of a plough team, dinner in the field and all ----
    } else if (f < T.wake || f >= T.bed) {
      // ---- night: asleep (or the watch) ----
      this.sleep(p, o, day, f, T, age, sp, home, alert);
    } else if (this.bedridden(p, age)) {
      this.fromUntil(o, day, T.wake, T.bed);
      this.atHome(o, home, true, 'sleep', 'Ill in bed');
    } else if (age < 3) {
      this.fromUntil(o, day, T.wake, T.bed);
      this.atHome(o, home, true, 'home', 'Indoors with the family');
    } else if (sp && this.atPost(p, o, day, f, T, age, home, sp, ownMarket)) {
      // ---- the smith at his forge, the seller at his counter, the host in his tavern: as long as it is day ----
    } else if (marketTown >= 0 && this.visitor(p, o, day, f, T, marketTown, wet, home, sp)) {
      // ---- a trip to the market town ----
    } else if (holy && age >= 3) {
      this.holyDay(p, o, day, f, T, age, wet, home, sp);
    } else if (age < 12) {
      this.child(p, o, day, f, T, age, wet, home, sp);
    } else if (age >= 62) {
      this.elder(p, o, day, f, T, age, wet, home, sp);
    } else {
      this.workDay(p, o, day, f, T, age, wet, cold, home, sp, ownMarket);
    }
    this.roundPost(p, o, day, f, T, age);
    o.until = Math.max(o.until, absDay + 1e-6);
    // ---- travel: people set out early enough to be at their next place when its stretch of the day begins ----
    o.travel = 1;
    o.leave = o.until - TRAVEL_MAX;
    if (depth === 0) {
      if (o.until - absDay < TRAVEL_MAX && this.travelAhead(p, absDay, o)) return;
      if (absDay - o.from < TRAVEL_MAX) this.travelTail(p, absDay, o);
    }
  }

  private readonly trip = { ox: 0, oz: 0, win: 0, leave: 0 };

  /** The walk from the end of stretch `a` to the start of stretch `b`, which follows it: from where, for how long, and when it begins. */
  private tripBetween(p: Person, a: Intent, b: Intent): boolean {
    if (a.away && b.away) return false;
    if (!a.away && !b.away && b.settlement !== a.settlement) return false;
    // arriving from outside, the person comes in by the gate named by the next stretch
    let ox = a.x, oz = a.z;
    if (a.away && b.settlement !== a.settlement && Number.isFinite(b.exitX)) { ox = b.exitX; oz = b.exitZ; }
    const dist = Math.hypot(b.x - ox, b.z - oz);
    if (dist <= 3) return false;
    // everyone leaves a little early for their own pace and the ground they cross (up to a fifth more), so no one is hurried and not all
    // set out in a block
    // someone who has gone indoors stays long enough (a few seconds) to be seen go in and not be out again at once
    const dwell = a.indoors && !a.away ? DWELL_IN : DWELL_OUT;
    let win = Math.min(TRAVEL_MAX, tripDays(dist, walkSpeed(p, ageYears(p, a.from))) * this.groundTime(ox, oz, b.x, b.z, dist) * (1 + 0.12 * hash01(p.id, 77)));
    // a walk is over before the stretch it leads to is (nobody is still on the road at bedtime): whoever cannot make it hurries instead
    win = Math.max(TRAVEL_MIN, Math.min(win, b.until - WALK_SLACK - (a.from + dwell)));
    const t = this.trip;
    t.ox = ox; t.oz = oz; t.win = win;
    // as early as the walk needs, but not before this stretch has begun (a long way after a short stretch ends in the next one)
    t.leave = Math.max(a.from + dwell, a.until - win);
    // The day's work out of doors goes on until its hour, and the way home is walked after it, into the evening (as the way out to
    // it is walked in the morning, before it): for those with a long way to go a fifth of the day is not spent on the road at the
    // expense of the work. The evening is long enough to be home before bed.
    if (a.activity === 'work' && !a.indoors && !a.away && !(b.activity === 'guard' && b.elev > 0) && b.activity !== 'work' && b.activity !== 'eat' && b.from - a.until < 0.005 && b.until - b.from > 0.1) {
      win = Math.max(TRAVEL_MIN, Math.min(win, b.until - WALK_SLACK - a.until));
      t.win = win;
      t.leave = a.until;
    }
    // a sentry up at a post keeps it until he is relieved, and only then sets off for his dinner
    if (b.activity === 'guard' && b.elev > 0 && !(a.activity === 'guard' && a.elev > 0)) t.leave = a.until - win; // (and is there when it begins)
    // (the plough team waits for nobody: he is there when it starts)
    if (b.mode === Mode.Plough && a.mode !== Mode.Plough) t.leave = a.until - win;
    if ((a.activity === 'guard' && a.elev > 0) || a.mode === Mode.Plough) { // (nor is the plough left before the day's work is done)
      win = Math.max(TRAVEL_MIN, Math.min(win, b.until - WALK_SLACK - a.until));
      t.win = win; t.leave = a.until;
    }
    return true;
  }

  private readonly ground = new Map<number, number>();

  /**
   * How much longer than on level grass a walk from (ox, oz) to (bx, bz) takes: the ground along the straight line (marsh, woodland floor,
   * slopes slow a walker as the navigation grid's speed factors do). 1 for short walks; remembered, because the same walks come up again
   * and again.
   */
  private groundTime(ox: number, oz: number, bx: number, bz: number, dist: number): number {
    if (dist < 40) return 1;
    const key = (Math.round(ox) * 73856093) ^ (Math.round(oz) * 19349663) ^ (Math.round(bx) * 83492791) ^ (Math.round(bz) * 668265263);
    const hit = this.ground.get(key);
    if (hit !== undefined) return hit;
    const n = Math.max(2, Math.min(24, Math.ceil(dist / 25)));
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n;
      const c = this.world.walkCostAt(ox + (bx - ox) * f, oz + (bz - oz) * f);
      sum += Number.isFinite(c) ? Math.max(1, Math.pow(Math.max(c, 0.01), 0.6)) : 1.6;
    }
    const m = Math.max(1, Math.min(1.6, sum / n));
    if (this.ground.size > 20000) this.ground.clear();
    this.ground.set(key, m);
    return m;
  }

  /** If it is time to set out for the next stretch of the day, turns `o` into that stretch with the walk under way; true if so. */
  private travelAhead(p: Person, absDay: number, o: Intent): boolean {
    const nx = this.nextIntent(p, o.until + 1e-4);
    if (!this.tripBetween(p, o, nx)) return false;
    const T = this.trip;
    o.leave = T.leave;
    if (absDay < T.leave) return false;
    const ox = T.ox, oz = T.oz, leave = T.leave;
    const t = (absDay - leave) / Math.max(1e-6, T.win);
    assign(o, nx);
    // walking out of the settlement: still here until the exit is reached
    if (o.away) { o.away = false; o.leaving = true; o.indoors = false; }
    o.prevX = ox; o.prevZ = oz;
    o.travel = Math.min(0.999, Math.max(0, t));
    o.leave = leave;
    o.arrive = leave + T.win;
    return true;
  }

  /** A walk that did not fit into the stretch before (a long way after a short stretch) is still going on in this one. */
  private travelTail(p: Person, absDay: number, o: Intent): void {
    const pr = this.prevIntent(p, o.from - 1e-4);
    // (his turn on the tower cuts into whatever stretch of the day he was in)
    if (pr.until > o.from) pr.until = o.from;
    if (!this.tripBetween(p, pr, o)) {
      // no walk into this stretch. The one before it may have been a stay at (about) this very place — a packed meal where the
      // work is — reached by a long walk that is not over yet
      if (Math.hypot(pr.x - o.x, pr.z - o.z) > 25 || absDay - pr.from >= TRAVEL_MAX) return;
      this.plan(p, pr.from - 1e-4, this.prev2, 1);
      if (!this.tripBetween(p, this.prev2, pr)) return;
    }
    const T = this.trip;
    if (absDay >= T.leave + T.win) return;
    o.prevX = T.ox; o.prevZ = T.oz;
    o.travel = Math.min(0.999, Math.max(0, (absDay - T.leave) / Math.max(1e-6, T.win)));
    o.arrive = T.leave + T.win;
    if (o.away) { o.away = false; o.leaving = true; o.indoors = false; }
  }

  private prevIntent(p: Person, absDay: number): Intent {
    this.plan(p, absDay, this.prev, 1);
    return this.prev;
  }

  private nextIntent(p: Person, absDay: number): Intent {
    this.plan(p, absDay, this.prev, 1);
    return this.prev;
  }

  /** Position of someone in the middle of a journey (x, z); only meaningful while `travel` < 1. */
  travelPoint(o: Intent, out: P2): P2 {
    out.x = o.prevX + (o.x - o.prevX) * o.travel;
    out.z = o.prevZ + (o.z - o.prevZ) * o.travel;
    return out;
  }

  // ---- trips to the market town ----

  /** Cheap test used by the zone's scan: might this person walk to market today? */
  maybeMarketGoer(p: Person, day: number): boolean {
    return this.marketGoer(p, day, ageYears(p, day)) >= 0;
  }

  /** A standing tree within a stone's throw of a spot in the wood, a different one for each man; null in the open. */
  private treeBy(x: number, z: number, who: number): ScatterItem | null {
    const list = this.state.ext['felled'] as number[] | undefined;
    if (list !== this.felledList) { this.felledList = list; this.felled = new Set(list ?? []); this.trees.clear(); }
    const key = Math.round(x) * 100003 + Math.round(z);
    let near = this.trees.get(key);
    if (!near) {
      near = [];
      const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
      for (let j = Math.max(0, cz - 1); j <= Math.min(CHUNKS_PER_SIDE - 1, cz + 1); j++) for (let i = Math.max(0, cx - 1); i <= Math.min(CHUNKS_PER_SIDE - 1, cx + 1); i++) {
        for (const it of this.world.scatterInChunk(i, j)) if (TIMBER.has(it.kind) && !this.felled.has(it.id) && Math.hypot(it.x - x, it.z - z) < 34) near.push(it);
      }
      near.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
      near.length = Math.min(near.length, 6);
      if (this.trees.size > 400) this.trees.clear();
      this.trees.set(key, near);
    }
    return near.length ? near[who % near.length] : null;
  }
  private felledList: number[] | undefined = undefined;
  private felled: ReadonlySet<number> = new Set();
  private readonly trees = new Map<number, ScatterItem[]>();

  /** Where a shepherd's flock grazes (the shepherd stands in the middle of it); null without pasture. */
  pastureSpot(p: Person, out: P2): P2 | null {
    const sp = this.places.of(p.settlement);
    if (!sp || sp.pastures.length === 0) return null;
    const par = sp.pastures[Math.floor(hash01(p.id, 9) * sp.pastures.length) % sp.pastures.length];
    return polyPoint(par.poly, hash01(p.id, 10), 0.4 + 0.3 * hash01(p.id, 11), out);
  }

  /** The market town this person walks to today, or −1. About one adult in six from the villages around goes. */
  private marketGoer(p: Person, day: number, age: number): number {
    if (age < 14 || age >= 62 || p.estate === 'clergy' || MONASTIC.has(p.career) || ARMS.has(p.career)) return -1;
    const town = this.places.marketTownOf(p.settlement);
    if (town < 0 || town === p.settlement) return -1;
    if (!isMarketDay(day, town)) return -1;
    return hash01(p.id, day * 13 + 7) < 0.16 ? town : -1;
  }

  /** Market visitor's day: leave home after the chores, trade from mid-morning, walk back at noon. */
  private visitor(p: Person, o: Intent, day: number, f: number, T: DayTimes, town: number, wet: number, home: BuildingState | null, sp: SettlementPlaces | null): boolean {
    void home;
    const a = 0.3 + 0.06 * hash01(p.id, 61), b = 0.6 + 0.05 * hash01(p.id, 62);
    const back = b + 0.14;
    if (f < T.chore || f >= back) return false;
    const hs = this.places.settlement(p.settlement), ts = this.places.settlement(town);
    if (!hs || !ts || !sp) return false;
    // the edge of the home village on the side facing the town, and the town gate nearest the village
    const dx = ts.x - hs.x, dz = ts.z - hs.z, dl = Math.hypot(dx, dz) || 1;
    const edgeX = hs.x + (dx / dl) * hs.radius * 0.95, edgeZ = hs.z + (dz / dl) * hs.radius * 0.95;
    this.places.nearestGate(town, hs.x, hs.z, this.pt);
    const gateX = this.pt.x, gateZ = this.pt.z;
    if (f < a) {
      this.fromUntil(o, day, T.chore, a);
      o.away = true; o.settlement = p.settlement; o.x = edgeX; o.z = edgeZ; o.exitX = edgeX; o.exitZ = edgeZ;
      o.activity = 'travel'; o.label = 'Off to market'; o.anim = 'carry_walk'; o.carry = 'basket';
      return true;
    }
    if (f < b) {
      this.fromUntil(o, day, a, b);
      const tp = this.places.of(town);
      if (!tp) return false;
      o.settlement = town; o.exitX = gateX; o.exitZ = gateZ;
      const seller = hash01(p.id, 63) < 0.6;
      this.marketSpot(p, o, tp, seller, day, f < 0.45);
      if (wet > 0.7) { o.mode = Mode.Wander; }
      return true;
    }
    if (f < b + 0.03) {
      this.fromUntil(o, day, b, b + 0.03);
      o.away = true; o.settlement = town; o.x = gateX; o.z = gateZ; o.exitX = gateX; o.exitZ = gateZ;
      o.activity = 'travel'; o.label = 'Heading home from market'; o.anim = 'carry_walk'; o.carry = 'basket';
      return true;
    }
    this.fromUntil(o, day, b + 0.03, back);
    o.away = true; o.settlement = p.settlement; o.x = edgeX; o.z = edgeZ; o.exitX = edgeX; o.exitZ = edgeZ;
    o.activity = 'travel'; o.label = 'On the road home'; o.anim = 'walk';
    return true;
  }

  // ---- times ----

  private dayTimes(p: Person, absDay: number, day: number): DayTimes {
    const T = this.times;
    const season = toDate(day + 0.5).season as Season;
    const { sunrise, sunset } = daylight(season);
    const j = (k: number): number => hash01(p.id, 100 + k);
    T.sr = sunrise; T.ss = sunset;
    T.wake = sunrise - 0.012 + 0.02 * j(1);
    T.chore = T.wake + 0.045;
    T.mealA = 0.47 + 0.04 * j(2);
    T.mealB = T.mealA + 0.04 + 0.02 * j(6);
    T.workEnd = sunset - 0.085 + 0.025 * j(3);
    T.bed = Math.min(0.985, sunset + 0.05 + 0.05 * j(4));
    T.massA = sunrise + 0.085 + 0.012 * hash01(p.settlement, 5);
    T.massB = T.massA + 0.12;
    // everyone leaves for church and for the churchyard at their own moment, so no one moves in a block
    T.gatherA = Math.max(T.chore + 0.01, T.massA - 0.07 - 0.1 * j(8));
    T.afterB = T.massB + 0.025 + 0.05 * j(9);
    void absDay;
    return T;
  }

  private fromUntil(o: Intent, day: number, a: number, b: number): void { o.from = day + a; o.until = day + b; }

  // ---- places ----

  private homeOf(p: Person): BuildingState | null {
    const hh = this.state.households.get(p.household);
    return hh ? this.state.buildings.get(hh.home) ?? null : null;
  }

  private homeDoor(p: Person, home: BuildingState | null, sp: SettlementPlaces | null, o: Intent): void {
    if (home) {
      doorStand(home, this.door);
      o.x = this.door.x; o.z = this.door.z; o.yaw = this.door.yaw; o.building = home.id;
    } else if (sp) {
      const a = hash01(p.id, 3) * Math.PI * 2, r = sp.settlement.radius * 0.5 * hash01(p.id, 4);
      o.x = sp.settlement.x + Math.cos(a) * r; o.z = sp.settlement.z + Math.sin(a) * r; o.building = -1;
    }
  }

  /** Stand somewhere in front of the home (outdoors), spread by a per-person key. */
  private homeYard(p: Person, home: BuildingState | null, sp: SettlementPlaces | null, o: Intent, salt: number): void {
    if (!home) { this.homeDoor(p, home, sp, o); return; }
    const lx = (hash01(p.id, salt) - 0.5) * (BUILDINGS[home.kind].w + 3);
    const depth = 1.8 + 3.2 * hash01(p.id, salt + 1);
    frontPoint(home, lx, BUILDINGS[home.kind].d / 2 + depth, this.door2, 0);
    o.x = this.door2.x; o.z = this.door2.z; o.yaw = home.rot + (hash01(p.id, salt + 2) - 0.5) * 2.2; o.building = -1;
  }

  private atHome(o: Intent, home: BuildingState | null, indoors: boolean, activity: Activity, label: string): void {
    o.activity = activity; o.label = label; o.indoors = indoors && !!home;
    if (home) o.building = home.id;
  }

  // ---- states of the day ----

  private sleep(p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, sp: SettlementPlaces | null, home: BuildingState | null, alert: AlertLevel = 'peace'): void {
    if (f >= T.bed) this.fromUntil(o, day, T.bed, 1 + T.wake); else this.fromUntil(o, day, T.wake - 1, T.wake);
    // the night watch: a quarter of the soldiers of a garrison or walled town walk the streets with a torch
    const walled = !!sp && (sp.settlement.kind === 'castle' || sp.settlement.kind === 'town' || sp.settlement.kind === 'city');
    const watchDay = f >= T.bed ? day : day - 1;
    // a share of the garrison, plus a few burgesses taking their turn (the town watch was made of citizens)
    const watchman = walled && age >= 18 && age < 55 && p.sex === 'm' && p.estate !== 'clergy'
      && (ARMS.has(p.career) ? hash01(p.id, watchDay * 5 + 11) < (alert === 'peace' ? 0.4 : 0.8) : p.rankTier <= 3 && hash01(p.id, watchDay * 5 + 12) < (alert === 'peace' ? 0.04 : 0.1));
    if (watchman) {
      this.watch(p, o, sp!, home);
      return;
    }
    // revellers: a few men linger at the alehouse after the others have gone to bed
    if (f >= T.bed && f < T.bed + 0.03 && age >= 17 && p.sex === 'm' && hash01(p.id, day * 3 + 17) < 0.045 && sp && sp.alehouses.length) {
      const ale = sp.alehouses[Math.floor(hash01(p.id, 18) * sp.alehouses.length) % sp.alehouses.length];
      this.fromUntil(o, day, T.bed, T.bed + 0.03);
      this.alehouseSpot(p, ale, o, sp, true);
      o.activity = 'alehouse'; o.label = 'Late at the alehouse';
      return;
    }
    this.atHome(o, home, true, 'sleep', 'Asleep at home');
  }

  /**
   * The watchtowers of a place are kept day and night by two men each, changed at noon and at dusk: its archers and soldiers where it has
   * them, else villagers who can shoot, by turns.
   */
  private onTower(p: Person, o: Intent, day: number, f: number, age: number, sp: SettlementPlaces): boolean {
    if (!sp.byKind.has('watchtower') || p.sex !== 'm' || age < 16 || age > 55) return false;
    const turn = f < 0.25 ? -1 : f < 0.5 ? 0 : f < 0.8 ? 1 : 2; // (-1: the night's turn, begun the evening before)
    const d = turn < 0 ? day - 1 : day, k = turn < 0 ? 2 : turn;
    const key = `watch:${p.settlement}:${d * 3 + k}`;
    let who = this.watches.get(key);
    if (!who) {
      if (this.watches.size > 300) this.watches.clear();
      who = new Map(); this.watches.set(key, who);
      const posts = (this.posts ? this.posts(p.settlement) : EMPTY_POSTS).filter((s) => this.state.buildings.get(s.building)?.kind === 'watchtower');
      const men: Array<[number, Person]> = [];
      for (const q of this.state.residentList(p.settlement)) {
        const rank = q.career === 'archer' ? 0 : q.career === 'crossbowman' ? 1 : q.career === 'soldier' ? 2 : q.career === 'yeoman' || q.career === 'farmer' || q.career === 'labourer' || q.career === 'cottar' || q.career === 'woodward' ? 3 : -1;
        if (rank < 0 || q.sex !== 'm' || q.id === this.state.run.playerId || q.death || q.flags.captive || q.flags.camp || q.flags.outlaw || q.health.hp < 0.6) continue;
        const a = ageYears(q, day);
        if (a < 17 || a > 54) continue;
        // (those who live near it sooner than those at the far end of the town)
        const h = this.homeOf(q), far = h && posts.length ? Math.hypot(h.x - posts[0].x, h.z - posts[0].z) : 400;
        men.push([rank + Math.min(0.5, far / 1200) + 0.5 * hash01(q.id, d * 3 + k, 71), q]);
      }
      men.sort((x, y) => x[0] - y[0] || x[1].id - y[1].id);
      for (let i = 0; i < posts.length && i < men.length; i++) who.set(men[i][1].id, posts[i]);
    }
    const s = who.get(p.id), at = s ? this.state.buildings.get(s.building) : undefined;
    // (nobody keeps the watch on a tower that burns or is down)
    if (!s || !at || at.onFire || at.damage >= 0.9) return false;
    this.fromUntil(o, day, turn < 0 ? -0.2 : turn === 0 ? 0.25 : turn === 1 ? 0.5 : 0.8, turn < 0 ? 0.25 : turn === 0 ? 0.5 : turn === 1 ? 0.8 : 1.25);
    this.post(p, o, [s], true);
    o.label = 'Watching from the tower'; o.main = p.career === 'crossbowman' ? 'crossbow' : 'longbow'; o.off = 'none'; o.back = 'quiver';
    return true;
  }
  private readonly watches = new Map<string, Map<number, WallStation>>();

  /** One of a plough team, in the hours it is out: he is wherever the team is. */
  private atPlough(p: Person, o: Intent, day: number, absDay: number): boolean {
    const d = this.teams!.duty(p.id, absDay);
    if (!d) return false;
    this.fromUntil(o, day, d.from - day, d.until - day);
    o.activity = 'work'; o.label = d.role === 'plough' ? 'Ploughing' : 'Driving the oxen'; o.mode = Mode.Plough; o.building = -1; o.indoors = false;
    o.x = d.x; o.z = d.z; o.yaw = d.yaw; o.anim = d.role === 'plough' ? 'work_plough' : 'work_goad'; o.main = d.role === 'plough' ? 'none' : 'goad'; o.off = 'none'; o.carry = 'none';
    return true;
  }

  /** A prisoner: indoors in the cell he was put in when it is in his own place, away when he is held in another (docs/LAW.md). */
  private prisoner(p: Person, o: Intent, home: BuildingState | null): void {
    const held = this.held ? this.held(p.id) : null;
    if (held && held.settlement !== p.settlement) {
      o.away = true; o.activity = 'home'; o.label = 'Held prisoner';
      return;
    }
    const cell = held && held.building >= 0 ? this.state.buildings.get(held.building) : undefined;
    if (cell) {
      doorStand(cell, this.door);
      o.x = this.door.x; o.z = this.door.z; o.yaw = this.door.yaw; o.building = cell.id; o.indoors = true;
      o.activity = 'home'; o.label = 'Held prisoner';
      return;
    }
    this.atHome(o, home, true, 'home', 'Held prisoner');
  }

  /**
   * A place on alert (docs/CIV.md §9). 'watch': the night watch is doubled (see `sleep`); 'alarm': the garrison is on the walls, day and
   * night, and the militia (fit men of the place) musters there; 'assault': the same, and everyone else is indoors, sheltering. The posts
   * are the fortifications' stations (Zone.wallStations) — a place with none keeps its ordinary guards. True when the person's day is set.
   */
  private alerted(p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, alert: AlertLevel, home: BuildingState | null, sp: SettlementPlaces | null): boolean {
    const posts = this.posts ? this.posts(p.settlement) : EMPTY_POSTS;
    const garrison = ARMS.has(p.career) || p.career === 'knight' || p.career === 'squire';
    const fit = p.sex === 'm' && age >= 16 && age <= 55 && p.estate !== 'clergy' && !MONASTIC.has(p.career);
    // the militia: fit men of a place that has walls to stand on (half of them at the alarm, most when the storm comes)
    const militia = !garrison && fit && posts.length > 0 && p.rankTier <= 3 && hash01(p.id, day * 3 + 92) < (alert === 'alarm' ? 0.45 : 0.7);
    if (alert === 'assault' && !garrison && !militia) {
      // the bells ring: the people go indoors. The militia stands the walls; everyone else shelters at home.
      this.fromUntil(o, day, 0, 1);
      this.atHome(o, home, true, 'home', 'Sheltering from the assault');
      return true;
    }
    if (alert === 'watch') return false;
    if (posts.length === 0) return false;
    if (!garrison && !militia) return false;
    // (the youngest, the sick and the old of the garrison stay where they are)
    if (p.health.hp < 0.5 || age < 16 || this.bedridden(p, age)) return false;
    // by night they keep the watch on the walls as well; only a rest is allowed them (the second half of the garrison sleeps)
    const night = f < T.wake || f >= T.bed;
    if (night && hash01(p.id, day * 3 + 93) < 0.3) return false;
    this.fromUntil(o, day, 0, 1);
    this.post(p, o, posts, militia);
    return true;
  }

  /** Puts a man on his post: archers and crossbowmen on towers and over the gate, the rest along the wall-walks. */
  private post(p: Person, o: Intent, posts: readonly WallStation[], militia: boolean): void {
    const archer = p.career === 'archer' || p.career === 'crossbowman' || (militia && hash01(p.id, 94) < 0.35);
    // (the partition of a settlement's posts is made once per list)
    let split = POST_SPLIT.get(posts);
    if (!split) {
      split = { high: posts.filter((s) => s.kind === 'tower' || s.kind === 'gate'), low: posts.filter((s) => s.kind === 'wall' || s.kind === 'palisade' || s.kind === 'gate') };
      POST_SPLIT.set(posts, split);
    }
    const pick = archer ? split.high : split.low;
    const list = pick.length > 0 ? pick : posts;
    const s = list[Math.floor(hash01(p.id, 95) * list.length) % list.length];
    o.activity = 'guard'; o.label = archer ? 'Manning the tower' : 'On the wall';
    o.x = s.x; o.z = s.z; o.yaw = s.yaw; o.building = -1; o.indoors = false;
    o.elev = Math.max(0, s.y - this.world.heightAt(s.x, s.z));
    o.anim = 'idle'; o.mode = Mode.Stay;
    o.main = archer ? (p.career === 'archer' ? 'longbow' : 'crossbow') : 'spear'; // (a crossbowman career and the militia carry the crossbow)
    o.off = archer ? 'none' : 'shield_heater'; o.back = archer ? 'quiver' : 'none';
    o.group = -1;
  }

  private watch(p: Person, o: Intent, sp: SettlementPlaces, home: BuildingState | null): void {
    o.activity = 'patrol'; o.label = 'Walking the watch';
    o.anim = 'walk'; o.main = 'torch'; o.mode = Mode.Patrol;
    o.indoors = false;
    const gates = sp.gates();
    const a = hash01(p.id, 33) * Math.PI * 2;
    const s = sp.settlement;
    const r = Math.min(s.radius * 0.5, 60) * (0.4 + 0.6 * hash01(p.id, 34));
    o.x = s.x + Math.cos(a) * r; o.z = s.z + Math.sin(a) * r;
    if (gates.length) {
      const g = gates[Math.floor(hash01(p.id, 35) * gates.length) % gates.length];
      o.bx = g.x; o.bz = g.z;
    } else { o.bx = s.x + Math.cos(a + 2) * r; o.bz = s.z + Math.sin(a + 2) * r; }
    o.building = -1;
    void home;
  }

  private bedridden(p: Person, age: number): boolean {
    const cs = p.health.conditions;
    if (cs.length === 0) return false;
    for (const c of cs) {
      if (c.id === 'fever' || c.id === 'flux' || c.id === 'plague' || c.id === 'childbed') return true;
      if ((c.id === 'consumption' || c.id === 'wasting' || c.id === 'injury') && p.health.hp < 0.55) return true;
      if (c.id === 'frailty' && age > 55 && p.health.hp < 0.5) return true;
    }
    return false;
  }

  // ---- children ----

  private child(p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, wet: number, home: BuildingState | null, sp: SettlementPlaces | null): void {
    const j = (k: number): number => hash01(p.id, 200 + k);
    // very young children are mostly indoors; they play at the door in fine weather
    const outdoors = wet < 0.35 && (age >= 6 || j(day % 7) < 0.55);
    if (f < T.chore) {
      this.fromUntil(o, day, T.wake, T.chore);
      this.homeYard(p, home, sp, o, 10);
      o.activity = 'home'; o.label = 'Fetching water'; o.anim = 'carry_walk'; o.carry = 'bucket'; o.mode = Mode.Errand;
      const well = sp?.first('well');
      if (well) { doorStand(well, this.door2, 0.4); o.bx = this.door2.x; o.bz = this.door2.z; } else { o.bx = o.x + 12; o.bz = o.z; }
      o.indoors = !outdoors && !!home;
      return;
    }
    const mealing = f >= T.mealA && f < T.mealB;
    if (mealing) {
      this.fromUntil(o, day, T.mealA, T.mealB);
      this.atHome(o, home, true, 'eat', 'At the family table');
      return;
    }
    if (f >= T.workEnd) {
      this.fromUntil(o, day, T.workEnd, T.bed);
      if (!outdoors || j(day % 5 + 40) < 0.3) { this.atHome(o, home, true, 'home', 'Indoors by the fire'); return; }
      this.playSpot(p, o, home, sp, 20, false);
      return;
    }
    const morning = f < T.mealA;
    this.fromUntil(o, day, morning ? T.chore : T.mealB, morning ? T.mealA : T.workEnd);
    // lessons with the parish priest for a few of the better-off boys (and the odd girl)
    const school = age >= 7 && sp?.church && (p.rankTier >= 2 || j(1) < 0.1) && j(2) < (p.sex === 'm' ? 0.28 : 0.1) && morning;
    if (school && sp?.church) {
      doorStand(sp.church, this.door2, 1.2);
      const k = Math.floor(hash01(p.id, 60) * 6);
      o.x = this.door2.x + Math.cos(this.door2.yaw) * (k - 2.5) * 0.9;
      o.z = this.door2.z - Math.sin(this.door2.yaw) * (k - 2.5) * 0.9;
      o.yaw = this.door2.yaw + Math.PI; o.building = sp.church.id; o.indoors = wet > 0.4;
      o.activity = 'school'; o.label = 'At lessons'; o.anim = 'sit'; o.seat = 0; o.main = 'none';
      return;
    }
    // help: the children of farmers and herders mind the animals or carry for their parents
    const parent = this.state.persons.get(p.father) ?? this.state.persons.get(p.mother);
    const pc = parent ? WORK[parent.career] : undefined;
    if (age >= 8 && pc && (pc.where === 'strip' || pc.where === 'pasture') && j(day % 11 + 5) < 0.55 && wet < 0.5) {
      const w = this.workPlace(parent!, day, f, home, sp, o, pc);
      if (w) {
        if (pc.where === 'pasture') {
          o.activity = 'work'; o.label = 'Minding the animals'; o.anim = 'idle'; o.main = 'crook'; o.mode = Mode.Wander; o.radius = 5;
        } else {
          o.activity = 'work'; o.label = 'Helping in the field'; o.anim = 'work_lift'; o.carry = 'bucket'; o.main = 'none'; o.mode = Mode.Stay;
          o.x += 1.4; o.z += 0.6;
        }
        o.group = -1;
        return;
      }
    }
    // chores near home, or play
    if (age >= 8 && j(day % 9 + 15) < 0.4 && outdoors) {
      this.homeYard(p, home, sp, o, 14);
      o.activity = 'home'; o.label = 'Fetching and carrying'; o.anim = 'carry_walk'; o.carry = 'bucket'; o.mode = Mode.Errand;
      const well = sp?.first('well');
      if (well) { doorStand(well, this.door2, 0.4); o.bx = this.door2.x; o.bz = this.door2.z; } else { o.bx = o.x - 14; o.bz = o.z + 4; }
      return;
    }
    if (!outdoors) { this.atHome(o, home, true, 'home', 'Indoors'); return; }
    this.playSpot(p, o, home, sp, 24, false);
  }

  private playSpot(p: Person, o: Intent, home: BuildingState | null, sp: SettlementPlaces | null, salt: number, green: boolean): void {
    o.activity = 'play'; o.label = 'Playing'; o.anim = 'run'; o.mode = Mode.Play;
    o.indoors = false;
    if (green && sp) {
      o.x = sp.green.x + (hash01(p.id, salt) - 0.5) * 16; o.z = sp.green.z + (hash01(p.id, salt + 1) - 0.5) * 16; o.building = -1; o.radius = 12;
    } else {
      this.homeYard(p, home, sp, o, salt); o.radius = 9;
    }
  }

  // ---- elders ----

  private elder(p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, wet: number, home: BuildingState | null, sp: SettlementPlaces | null): void {
    void age;
    const j = (k: number): number => hash01(p.id, 300 + k);
    if (f < T.chore + 0.02) { this.fromUntil(o, day, T.wake, T.chore + 0.02); this.atHome(o, home, true, 'home', 'Rising slowly'); return; }
    if (f >= T.mealA && f < T.mealB) { this.fromUntil(o, day, T.mealA, T.mealB); this.atHome(o, home, true, 'eat', 'At the family table'); return; }
    const mid = T.mealB + 0.2;
    const seg = f < T.mealA ? 0 : f < mid ? 1 : 2;
    const bounds: Array<[number, number]> = [[T.chore + 0.02, T.mealA], [T.mealB, mid], [mid, T.bed]];
    this.fromUntil(o, day, bounds[seg][0], bounds[seg][1]);
    if (wet > 0.35 || j(day % 6 + seg * 3) < 0.25) { this.atHome(o, home, true, 'home', 'Indoors by the fire'); return; }
    if (this.jobsRound('elder', p, o, day, seg, home, sp, 'home', 'Pottering about')) return;
    const choice = j(day % 5 + seg * 7);
    if (choice < 0.55) {
      // sit at the door
      this.homeYard(p, home, sp, o, 50 + seg);
      o.activity = 'home'; o.label = 'Sitting in the sun'; o.anim = 'sit'; o.seat = 0.4; o.yaw = home ? home.rot : 0;
    } else if (choice < 0.8 && sp) {
      // gossip on the green
      o.x = sp.green.x + (hash01(p.id, 55) - 0.5) * 10; o.z = sp.green.z + (hash01(p.id, 56) - 0.5) * 10; o.building = -1;
      o.activity = 'talk'; o.label = 'Chatting on the green'; o.anim = 'talk';
      o.group = Math.floor(hash01(p.id, day * 3 + seg) * 4) + 1000 * seg;
      o.mode = Mode.Wander; o.radius = 0.6;
    } else {
      this.homeYard(p, home, sp, o, 60 + seg);
      o.activity = 'home'; o.label = 'Pottering in the garden'; o.anim = 'work_dig'; o.main = 'spade';
    }
  }

  // ---- a working day ----

  /**
   * Those a place cannot do without in the day are where one looks for them from morning until dusk, market day, holy day, old or not:
   * no dinner at home, no errand, no afternoon at a building site (docs/WORK.md §At their posts).
   */
  private postHours(p: Person, T: DayTimes, age: number): { a: number; b: number } | null {
    if (age < 15 || age > 78 || (!POSTED.has(p.career) && stableKeptBy(this.state, p, T.wake) < 0)) return null;
    const w = this.postWin;
    w.a = Math.max(T.wake, 0.27);
    // (a tavern lives from its evenings)
    w.b = p.career === 'tavern_keeper' || p.career === 'alewife' ? T.bed - 0.01 : Math.min(T.bed - 0.02, 0.8);
    return w.b > w.a ? w : null;
  }
  private readonly postWin = { a: 0, b: 0 };

  /** The rest of such a day ends and begins with the hours at the post. */
  private roundPost(p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number): void {
    const w = this.postHours(p, T, age);
    if (!w) return;
    if (f < w.a) o.until = Math.min(o.until, day + w.a); else if (f >= w.b) o.from = Math.max(o.from, day + w.b);
  }

  private atPost(p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, home: BuildingState | null, sp: SettlementPlaces, marketDay: boolean): boolean {
    const w = this.postHours(p, T, age);
    if (!w || f < w.a || f >= w.b) return false;
    this.day = day; this.dayHalf = this.half(f);
    const c = p.career;
    this.fromUntil(o, day, w.a, w.b);
    if (c === 'merchant' || c === 'shopkeeper') {
      this.dayHalf = true; // (one shift, the day through)
      if (this.keepsBazaar(p, o, sp)) return true;
      const town = sp.settlement.kind === 'town' || sp.settlement.kind === 'city';
      if (!sp.stalls.length || !(marketDay || town)) return false;
      this.marketSpot(p, o, sp, true, day, true);
      return true;
    }
    const stable = stableKeptBy(this.state, p, day);
    if (stable >= 0) {
      // the stable keeper stands before his doors, beside the horses he has for sale and for hire
      const b = this.state.buildings.get(stable)!;
      this.offRounds(o);
      frontPoint(b, BUILDINGS.stable.w * 0.22, BUILDINGS.stable.d / 2 + 1.1, this.door2, 0);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = b.id;
      o.activity = 'work'; o.label = 'Keeping the stable'; o.anim = 'idle'; o.mode = Mode.Stay;
      return true;
    }
    const wk = WORK[c];
    if (!wk) return false;
    if (wk.where === 'door' && !sp.choose(wk.kinds ?? [], p.id)) return false;
    if (wk.where === 'church' && !sp.church) return false;
    if (c === 'tavern_keeper' || c === 'alewife') {
      // the host is behind his bar, where people look for him; those who help him have the tables outside
      const b = sp.choose(wk.kinds ?? [], p.id)!;
      this.part = day * 4;
      if (b.kind !== 'brewhouse' && this.slot(`host:${b.id}`, p.id, 1) >= 0) {
        this.offRounds(o);
        doorStand(b, this.door2, 0.25);
        o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = b.id; o.indoors = true;
        o.activity = 'work'; o.label = 'Keeping the tavern'; o.anim = 'talk'; o.mode = Mode.Stay;
        return true;
      }
    }
    if (!this.workPlace(p, day, f, home, sp, o, wk)) { this.clearLook(o); return false; }
    return true;
  }

  private workDay(
    p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, wet: number, cold: boolean,
    home: BuildingState | null, sp: SettlementPlaces | null, marketDay: boolean,
  ): void {
    const j = (k: number): number => hash01(p.id, 400 + k);
    const c = p.career;
    // morning chores at the door
    if (f < T.chore) {
      this.fromUntil(o, day, T.wake, T.chore);
      this.choreAtHome(p, o, home, sp, wet, day);
      return;
    }
    // monks and nuns keep the hours
    if (MONASTIC.has(c) || (p.estate === 'clergy' && sp && (sp.settlement.kind === 'abbey' || sp.settlement.kind === 'priory' || sp.settlement.kind === 'nunnery'))) {
      this.monastic(p, o, day, f, T, wet, sp, home);
      return;
    }
    if (f >= T.mealA && f < T.mealB) {
      this.fromUntil(o, day, T.mealA, T.mealB);
      this.meal(p, o, day, home, sp, wet, marketDay);
      return;
    }
    if (f >= T.workEnd) {
      this.fromUntil(o, day, T.workEnd, T.bed);
      this.evening(p, o, day, age, wet, cold, home, sp);
      return;
    }
    const morning = f < T.mealA;
    this.fromUntil(o, day, morning ? T.chore : T.mealB, morning ? T.mealA : T.workEnd);
    // a youth below working age but past childhood helps at home
    this.working(p, o, day, f, T, age, wet, home, sp, marketDay, morning);
  }

  private choreAtHome(p: Person, o: Intent, home: BuildingState | null, sp: SettlementPlaces | null, wet: number, day: number): void {
    o.activity = 'home';
    if (wet > 0.45 || !home) { this.atHome(o, home, true, 'home', 'Stirring the fire'); return; }
    this.homeYard(p, home, sp, o, 70);
    const r = hash01(p.id, day % 9 + 80);
    if (p.sex === 'f') {
      if (r < 0.5) { o.label = 'Fetching water'; o.anim = 'carry_walk'; o.carry = 'bucket'; o.mode = Mode.Errand; const well = sp?.first('well'); if (well) { doorStand(well, this.door2, 0.4); o.bx = this.door2.x; o.bz = this.door2.z; } else { o.bx = o.x + 10; o.bz = o.z; } }
      else if (r < 0.8) { o.label = 'Milking'; o.anim = 'work_milk'; o.carry = 'none'; }
      else { o.label = 'Feeding the hens'; o.anim = 'work_lift'; o.carry = 'basket'; }
    } else if (r < 0.5) { o.label = 'Chopping wood'; o.anim = 'work_axe'; o.main = 'axe'; }
    else if (r < 0.8) { o.label = 'Fetching water'; o.anim = 'carry_walk'; o.carry = 'bucket'; o.mode = Mode.Errand; const well = sp?.first('well'); if (well) { doorStand(well, this.door2, 0.4); o.bx = this.door2.x; o.bz = this.door2.z; } else { o.bx = o.x - 10; o.bz = o.z; } }
    else { o.label = 'Mending the fence'; o.anim = 'work_hammer'; o.main = 'hammer'; }
  }

  private meal(p: Person, o: Intent, day: number, home: BuildingState | null, sp: SettlementPlaces | null, wet: number, marketDay: boolean): void {
    // The midday meal is a short stretch of the day and a walk takes people a while (tripDays), so nobody goes home for dinner
    // unless home is (nearly) where they work or what they do: a packed meal where they are for the rest (as field workers had)
    if (wet < 0.6 && home) {
      this.working(p, o, day, 0.5, this.times, 30, wet, home, sp, marketDay, true);
      if (!o.indoors && !o.away && o.building !== home.id) {
        const dh = Math.hypot(o.x - home.x, o.z - home.z);
        if (dh > 25) {
          o.activity = 'eat'; o.label = 'Eating a packed meal'; o.anim = 'eat'; o.main = 'none'; o.off = 'none'; o.carry = 'none'; o.mode = Mode.Stay;
          o.group = -1; o.x += 0.9; o.z -= 0.5;
          return;
        }
      }
      this.clearLook(o);
      this.homeDoor(p, home, sp, o);
    }
    if (hash01(p.id, day % 5 + 90) < 0.3 && wet < 0.3) {
      this.homeYard(p, home, sp, o, 91);
      o.activity = 'eat'; o.label = 'Eating at the door'; o.anim = 'eat';
      return;
    }
    this.atHome(o, home, true, 'eat', 'At the family table');
  }

  private evening(p: Person, o: Intent, day: number, age: number, wet: number, cold: boolean, home: BuildingState | null, sp: SettlementPlaces | null): void {
    const j = (k: number): number => hash01(p.id, 500 + k);
    // the alehouse takes a share of the grown men and a few women
    if (sp && sp.alehouses.length && age >= 16) {
      const share = p.sex === 'm' ? 0.26 : 0.05;
      if (j(day % 7) < share && p.rankTier <= 4) {
        const ale = sp.alehouses[Math.floor(hash01(p.id, 6) * sp.alehouses.length) % sp.alehouses.length];
        this.alehouseSpot(p, ale, o, sp, wet > 0.45 || cold);
        return;
      }
    }
    if (!(wet > 0.4 || cold) && sp && age >= 14) {
      // hero pass (docs/HERO.md): a livelier evening
      const soldier = p.career === 'soldier' || p.career === 'man_at_arms' || p.career === 'archer' || p.career === 'sergeant';
      const barracks = soldier ? sp.first('barracks') ?? sp.first('gatehouse') : null;
      if (barracks && j(day % 5 + 40) < 0.45 && this.jobsRound('soldier', p, o, day, 2, home, sp, 'walk', 'Off duty')) return;
      if (barracks && j(day % 5 + 40) < 0.45) {
        doorStand(barracks, this.door2, 1.6);
        const slot = Math.floor(hash01(p.id, 41) * 6);
        const a = slot / 6 * Math.PI * 2;
        o.x = this.door2.x + Math.cos(a) * 1.1; o.z = this.door2.z + Math.sin(a) * 1.1; o.building = -1;
        o.yaw = Math.atan2(this.door2.x - o.x, this.door2.z - o.z);
        o.activity = 'talk'; o.label = j(day % 3 + 42) < 0.5 ? 'Dicing with the lads' : 'Swapping tales by the barracks';
        o.anim = slot < 3 ? 'sit' : 'talk'; o.seat = slot < 3 ? 0.4 : 0; o.group = barracks.id * 7 + 3; o.mode = Mode.Stay;
        return;
      }
      const town = sp.settlement.kind === 'town' || sp.settlement.kind === 'city';
      if (town && j(day % 6 + 44) < 0.3) {
        const mc = sp.marketCentre;
        const a = hash01(p.id, day + 45) * Math.PI * 2, r = 3 + 10 * Math.sqrt(hash01(p.id, 46));
        o.x = mc.x + Math.cos(a) * r; o.z = mc.z + Math.sin(a) * r; o.building = -1;
        o.activity = 'walk'; o.label = 'Taking the evening air'; o.anim = 'walk'; o.mode = Mode.Wander; o.radius = 9;
        return;
      }
      if (j(day % 4 + 47) < 0.22) {
        o.x = sp.green.x + (hash01(p.id, 48) - 0.5) * 9; o.z = sp.green.z + (hash01(p.id, 49) - 0.5) * 9; o.building = -1;
        o.activity = 'talk'; o.label = 'Gathered on the green'; o.anim = 'talk';
        o.group = 2000 + Math.floor(hash01(p.id, day * 7 + 50) * 4); o.mode = Mode.Wander; o.radius = 0.6;
        return;
      }
    }
    if (wet > 0.4 || cold || j(day % 4 + 20) < 0.4) { this.atHome(o, home, true, 'home', 'Indoors by the fire'); return; }
    if (age >= 14 && this.jobsRound('evening', p, o, day, 2, home, sp, 'home', 'The end of the day')) return;
    this.homeYard(p, home, sp, o, 95);
    o.activity = 'home';
    const r = j(day % 3 + 30);
    if (r < 0.45) { o.label = 'Chatting at the door'; o.anim = 'talk'; o.group = (home?.id ?? 0) * 3 + (day % 3); o.mode = Mode.Stay; }
    else if (r < 0.7) { o.label = 'Resting at the door'; o.anim = 'sit'; o.seat = 0.4; o.yaw = home ? home.rot : 0; }
    else { o.label = 'Tending the garden'; o.anim = 'work_dig'; o.main = 'spade'; }
  }

  /** The part of the day a stretch of it lies in. */
  private partOf(o: Intent): number {
    const m = (o.from + o.until) / 2, d = Math.floor(m);
    return d * 4 + (m - d < 0.5 ? 0 : m - d < 0.72 ? 1 : 2);
  }

  private alehouseSpot(p: Person, ale: BuildingState, o: Intent, sp: SettlementPlaces, indoors: boolean): void {
    o.activity = 'alehouse'; o.label = 'At the alehouse'; o.building = ale.id;
    if (indoors) {
      doorStand(ale, this.door2);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.indoors = true;
      return;
    }
    // a seat at the tables while there is one, else a place standing among the drinkers by the door; when both are full, inside
    const seats = this.yards.of(ale)?.seats ?? [];
    this.part = this.partOf(o);
    const k = seats.length ? this.slot(`seats:${ale.id}`, p.id, seats.length) : -1;
    if (k >= 0) {
      this.setRounds(o, [seats[k]], 0);
      o.activity = 'alehouse'; o.label = 'At the alehouse'; o.building = ale.id; o.seat = seats[k].seat ?? 0.45;
      return;
    }
    const q = this.slot(`stand:${ale.id}`, p.id, 6);
    if (q < 0) {
      doorStand(ale, this.door2);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.indoors = true;
      return;
    }
    const def = BUILDINGS[ale.kind];
    const a = ((q % 3) / 3) * Math.PI * 2 + 0.5;
    frontPoint(ale, (q < 3 ? 1.9 : 4.6) + Math.sin(a) * 0.8, def.d / 2 + (q < 3 ? 5.2 : 6.6) + Math.cos(a) * 0.8, this.door2, 0);
    o.x = this.door2.x; o.z = this.door2.z; o.yaw = ale.rot + a + Math.PI; o.indoors = false;
    o.main = 'cup'; o.anim = 'talk'; o.group = ale.id * 5 + (q < 3 ? 0 : 1);
    void sp;
  }

  // ---- the work itself ----

  /** Ends a round (the weather, an alarm): what is left is a place to be. */
  private offRounds(o: Intent): void { o.rounds = null; o.roundS = 0; o.ride = false; if (o.mode === Mode.Rounds) o.mode = Mode.Stay; }

  /**
   * Gives the person a round of the yard of a building: their own trade's when it is free, else the first free one. False when the yard
   * has none left (or the building has no yard). Who came first keeps his place for the half day.
   */
  private takeRound(p: Person, o: Intent, b: BuildingState, day: number, morning: boolean, own?: string, craft?: string): boolean {
    return this.takeRoundOf(this.yards.of(b, craft), p, o, `${b.id}:${craft ?? ''}`, day, morning, own);
  }

  private takeRoundOf(y: Yard | null, p: Person, o: Intent, id: string, day: number, morning: boolean, own?: string): boolean {
    if (!y) return false;
    const key = `${id}:${day * 2 + (morning ? 0 : 1)}`;
    let taken = this.rosters.get(key);
    if (!taken) {
      taken = this.newRoster(key, day);
    }
    let i = taken.get(p.id) ?? -1;
    if (i < 0) {
      const used = new Set(taken.values());
      if (own) i = y.rounds.findIndex((r, k) => r.id === own && !used.has(k));
      // (a knight at the forge sharpens his sword: the master's place is the smith's)
      const guest = GUESTS.has(p.career);
      if (i < 0) i = y.rounds.findIndex((r, k) => !used.has(k) && !(guest && MASTERS.has(r.id)));
      if (i < 0) return false;
      taken.set(p.id, i);
    }
    const r = y.rounds[i];
    if (!r) return false;
    this.setRounds(o, r.stops, r.seconds);
    o.label = r.label; o.building = y.building;
    return true;
  }

  /**
   * One of the `n` places of a thing (a seat, a lane of the butts, a side of the gate) for this part of the day: the same one for as long as
   * it lasts, and nobody else's. −1 when they are all taken.
   */
  private slot(name: string, person: number, n: number): number {
    const key = `${name}@${this.part}`;
    let taken = this.rosters.get(key);
    if (!taken) {
      taken = this.newRoster(key, Math.floor(this.part / 4));
    }
    const mine = taken.get(person);
    if (mine !== undefined) return mine < n ? mine : -1;
    if (taken.size >= n) return -1;
    const used = new Set(taken.values());
    const k0 = Math.floor(hash01(person, n, 97) * n);
    for (let i = 0; i < n; i++) { const k = (k0 + i) % n; if (!used.has(k)) { taken.set(person, k); return k; } }
    return -1;
  }

  /** A round of small jobs or pastimes of the person's own (itinerary.ts); false when there is nothing here to go round. */
  private jobsRound(kind: RoundKind, p: Person, o: Intent, day: number, part: number, home: BuildingState | null, sp: SettlementPlaces | null, activity: Activity, label: string): boolean {
    if (!sp) return false;
    this.part = day * 4 + part;
    const stops = this.jobs.of(kind, p, day, part, home, sp);
    if (stops.length < 2) return false;
    this.clearLook(o);
    this.setRounds(o, stops, 0);
    o.activity = activity; o.label = label; o.building = -1;
    return true;
  }

  private setRounds(o: Intent, stops: readonly YardStop[], total: number): void {
    const s = stops[0];
    o.mode = Mode.Rounds; o.rounds = stops; o.roundS = total;
    o.x = s.x; o.z = s.z; o.yaw = s.yaw; o.anim = s.anim; o.main = s.main; o.off = s.off; o.carry = s.carry;
    o.indoors = false; o.group = -1; o.seat = 0;
  }

  private workTemplate(p: Person): Work | undefined {
    if (p.career === 'none' || p.career === 'child') return undefined;
    return WORK[p.career];
  }

  private working(
    p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, wet: number,
    home: BuildingState | null, sp: SettlementPlaces | null, marketDay: boolean, morning: boolean,
  ): void {
    void T;
    this.day = day; this.dayHalf = this.half(f);
    const c = p.career;
    // a construction site they work at today: the day goes to the building (docs/CIV.md §5)
    if (age >= 12 && this.sites) {
      const site = this.sites.siteOf(p, day + f);
      if (site) {
        if (wet > 0.6) { this.atHome(o, home, true, 'home', 'Waiting out the weather'); return; }
        if (this.applySite(p, o, site, day)) return;
      }
    }
    if (age >= 16 && sp && (c === 'merchant' || c === 'shopkeeper') && this.keepsBazaar(p, o, sp)) return;
    // the economy decides when it can
    const spot = this.economySpot(p, day);
    if (spot && spot.kind !== 'none') {
      if (this.applySpot(p, o, spot, day, wet, home, sp)) return;
    }
    // market day: sellers stand at stalls; many others shop
    // towns and cities trade every day besides (hero pass, docs/HERO.md): half the sellers keep their stalls, a few shop
    const town = !!sp && (sp.settlement.kind === 'town' || sp.settlement.kind === 'city');
    const dailyTrade = !marketDay && town && !isHolyDay(day) && wet < 0.5;
    if ((marketDay || dailyTrade) && sp) {
      const keep = marketDay ? 1 : 0.5;
      const seller = MARKET_SELLERS.has(c) && age >= 14 && hash01(p.id, day * 5 + 7) < keep;
      const shop = marketDay ? (p.sex === 'f' ? 0.35 : 0.2) : (p.sex === 'f' ? 0.12 : 0.06);
      const shopper = !seller && age >= 14 && hash01(p.id, day * 3 + 8) < shop;
      if (seller || shopper) {
        this.marketSpot(p, o, sp, seller, day, morning);
        return;
      }
    }
    // householders (no trade of their own): the home and its garden, the well, a visit
    if (c === 'none' || c === 'child') { this.domestic(p, o, day, wet, home, sp, morning); return; }
    const wk = rotaWork(p, day, morning) ?? WORK[c];
    if (!wk) { this.domestic(p, o, day, wet, home, sp, morning); return; }
    const w = this.workPlace(p, day, f, home, sp, o, wk);
    // the rota names the duty (walls, drill and guard posts otherwise say their own)
    if (w && wk !== WORK[c] && !o.rounds) { o.label = wk.label; if (wk.where === 'drill' || wk.where === 'walls') { o.anim = wk.anim === 'idle' ? 'idle' : o.anim; if (wk.main) o.main = wk.main; } }
    if (!w) { this.clearLook(o); this.domestic(p, o, day, wet, home, sp, morning); return; }
    // bad weather sends field workers home for the afternoon and craftsmen under their roofs
    if (wet > 0.5 && wk.where !== 'cloister') {
      const sheltered = wk.shelter === true || wk.where === 'strip' || wk.where === 'pasture' || wk.where === 'wood' || wk.where === 'road';
      const bail = 0.5 + 0.35 * hash01(p.id, 140) + (morning ? 0.25 : 0);
      if (sheltered && wet > bail) {
        if (wk.where === 'door' && o.building >= 0) { this.offRounds(o); o.indoors = true; o.activity = 'work'; o.label = `${wk.label} indoors`; return; }
        this.offRounds(o);
        this.atHome(o, home, true, 'home', wet > 0.7 ? 'Sheltering from the weather' : 'Working indoors');
        this.homeDoor(p, home, sp, o);
        o.indoors = !!home;
      }
    }
  }

  /** Four of a town's traders keep the counters of the bazaar under its guildhall, market day or not; the rest have their stalls. */
  private keepsBazaar(p: Person, o: Intent, sp: SettlementPlaces): boolean {
    const hall = sp.all(['guildhall'])[0];
    if (!hall) return false;
    this.part = this.day * 4 + (this.dayHalf ? 0 : 1);
    if (this.slot(`bazaar:${hall.id}`, p.id, 4) < 0) return false;
    this.offRounds(o);
    doorStand(hall, this.door2);
    o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = hall.id; o.indoors = true;
    o.activity = 'work'; o.label = 'Keeping the bazaar'; o.anim = 'talk'; o.mode = Mode.Stay;
    return true;
  }

  /** Puts the person at their place on the site and at its work. */
  private applySite(p: Person, o: Intent, site: import('../sim/construction/types').SiteView, day: number): boolean {
    const j = siteSpot(p, site, day, this.siteJob);
    o.activity = 'work'; o.label = j.label; o.building = -1; o.indoors = false;
    o.x = j.x; o.z = j.z; o.yaw = j.yaw;
    o.anim = j.anim; o.main = j.main; o.off = j.off; o.carry = j.carry;
    o.mode = j.haul ? Mode.Errand : Mode.Stay;
    if (j.haul) { o.bx = j.bx; o.bz = j.bz; }
    o.group = -1;
    return true;
  }

  /** Economy work spot, cached per person per day. */
  private economySpot(p: Person, day: number): WorkSpot | null {
    const hit = this.spotCache.get(p.id);
    if (hit && hit.day === day) return hit.spot;
    let spot: WorkSpot | null = null;
    try { spot = this.economy.workSpot(p.id, day); } catch { spot = null; }
    if (this.spotCache.size > 6000) this.spotCache.clear();
    this.spotCache.set(p.id, { day, spot });
    return spot;
  }

  private applySpot(p: Person, o: Intent, s: WorkSpot, day: number, wet: number, home: BuildingState | null, sp: SettlementPlaces | null): boolean {
    o.activity = s.kind === 'market' ? 'market' : 'work';
    o.label = s.label;
    o.anim = s.anim; o.main = s.mainHand; o.off = s.offHand ?? 'none'; o.carry = s.carry ?? 'none';
    const jx = (hash01(p.id, day + 1) - 0.5) * 1.6, jz = (hash01(p.id, day + 2) - 0.5) * 1.6;
    o.x = s.x + (s.kind === 'building' ? 0 : jx); o.z = s.z + (s.kind === 'building' ? 0 : jz);
    o.building = s.kind === 'building' ? s.id : -1;
    if (s.kind === 'strip') {
      const st = this.world.strips[s.id];
      if (st) this.stripAxis(st, o);
      o.mode = Mode.Furrow;
    }
    if (s.kind === 'building') {
      const b = this.state.buildings.get(s.id);
      if (b) {
        doorStand(b, this.door2, 0.2);
        o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw;
        if (wet > 0.55) o.indoors = true;
        else if (b === home && s.anim === 'work_dig') { const g = this.gardenSpot(b, sp, p); if (g) { o.x = g.x; o.z = g.z; o.building = -1; } }
        else if (s.anim !== 'idle' && s.anim !== 'talk') {
          if (!this.takeRound(p, o, b, day, this.dayHalf, p.career, b === home ? p.career : undefined) && this.yards.of(b)) this.helpAt(p, o, b);
        }
        if (!o.indoors && o.mode === Mode.Stay && o.building === b.id) this.byDoor(p, o, b);
      }
    }
    if (s.kind === 'pasture') { o.mode = Mode.Wander; o.radius = 6; }
    void home; void sp;
    return true;
  }

  /** One of the places to either side of a door for those who have no other by it; indoors when they are all taken. */
  private byDoor(p: Person, o: Intent, b: BuildingState): void {
    this.part = this.day * 4 + (this.dayHalf ? 0 : 1);
    const k = this.slot(`door:${b.id}`, p.id, 6);
    if (k < 0) { this.offRounds(o); o.indoors = true; return; }
    frontPoint(b, (k % 2 ? 1 : -1) * (1.0 + Math.floor(k / 2) * 1.05), BUILDINGS[b.kind].d / 2 + 0.7, this.door2, 0);
    o.x = this.door2.x; o.z = this.door2.z;
  }

  /** One more pair of hands than the yard has work for: fetching and carrying between the door and the pile. */
  private helpAt(p: Person, o: Intent, b: BuildingState): void {
    const def = BUILDINGS[b.kind];
    const side = hash01(p.id, 61) < 0.5 ? -1 : 1;
    frontPoint(b, side * (def.w / 2 + 1.2), def.d / 2 + 0.6, this.door, 0);
    o.bx = this.door.x; o.bz = this.door.z;
    o.mode = Mode.Errand; o.anim = 'work_lift'; o.main = 'none'; o.off = 'none';
    o.carry = b.kind === 'smithy' || b.kind === 'bloomery' ? 'sack' : b.kind === 'carpenter' || b.kind === 'sawpit' ? 'bundle_wood' : 'basket';
    o.label = b.kind === 'smithy' || b.kind === 'bloomery' ? 'Bringing charcoal' : b.kind === 'carpenter' || b.kind === 'sawpit' ? 'Bringing timber' : 'Fetching and carrying';
  }

  private stripAxis(st: Strip, o: Intent): void {
    const a = st.poly[0], b = st.poly[1], c = st.poly[3];
    const l1 = Math.hypot(b.x - a.x, b.z - a.z), l2 = Math.hypot(c.x - a.x, c.z - a.z);
    const ex = l1 >= l2 ? b.x - a.x : c.x - a.x, ez = l1 >= l2 ? b.z - a.z : c.z - a.z;
    o.yaw = Math.atan2(ex, ez);
  }

  private clearLook(o: Intent): void {
    o.anim = 'idle'; o.main = 'none'; o.off = 'none'; o.carry = 'none'; o.back = 'none'; o.seat = 0; o.mode = Mode.Stay; o.radius = 0;
    o.group = -1; o.building = -1; o.indoors = false;
  }

  private domestic(p: Person, o: Intent, day: number, wet: number, home: BuildingState | null, sp: SettlementPlaces | null, morning: boolean): void {
    const r = hash01(p.id, day % 8 + 150 + (morning ? 0 : 20));
    o.activity = 'home';
    if (wet > 0.45 || !home) { this.atHome(o, home, true, 'home', 'Spinning by the fire'); return; }
    if (this.jobsRound('home', p, o, day, morning ? 0 : 1, home, sp, 'home', 'About the house and yard')) return;
    if (r < 0.2 && sp) {
      // to the well to fetch water and gossip
      const well = sp.first('well');
      if (well) {
        doorStand(well, this.door2, 0.6);
        o.x = this.door2.x + (hash01(p.id, 151) - 0.5) * 3; o.z = this.door2.z + (hash01(p.id, 152) - 0.5) * 3; o.building = -1;
        o.activity = 'talk'; o.label = 'Gossiping at the well'; o.anim = 'talk'; o.carry = 'bucket'; o.group = 500 + (day % 3);
        o.yaw = Math.atan2(well.x - o.x, well.z - o.z);
        return;
      }
    }
    if (r < 0.55) {
      this.homeYard(p, home, sp, o, 160);
      o.label = 'Spinning at the door'; o.anim = p.sex === 'f' ? 'work_spin' : 'work_hammer'; o.main = p.sex === 'f' ? 'distaff' : 'hammer';
      if (p.sex === 'm') o.label = 'Mending tools';
    } else if (r < 0.8) {
      this.homeYard(p, home, sp, o, 165);
      o.label = 'Working in the garden'; o.anim = 'work_dig'; o.main = 'spade';
      const g = this.gardenSpot(home, sp, p);
      if (g) { o.x = g.x; o.z = g.z; }
    } else {
      this.homeYard(p, home, sp, o, 170);
      o.label = 'Feeding the hens'; o.anim = 'work_lift'; o.carry = 'basket';
    }
  }

  private gardenSpot(home: BuildingState, sp: SettlementPlaces | null, p: Person): P2 | null {
    if (!sp) return null;
    let best: P2 | null = null, bd = 400;
    for (const g of sp.gardens) {
      const c = g.poly[0];
      const d = (c.x - home.x) ** 2 + (c.z - home.z) ** 2;
      if (d < bd) { bd = d; best = polyPoint(g.poly, hash01(p.id, 171), 0.5, this.pt); }
    }
    return best;
  }

  private marketSpot(p: Person, o: Intent, sp: SettlementPlaces, seller: boolean, day: number, morning: boolean): void {
    o.activity = 'market';
    const mc = sp.marketCentre;
    o.indoors = false; o.building = -1;
    this.part = day * 4 + (morning ? 0 : 1);
    const st = seller && sp.stalls.length ? this.slot(`stall:${sp.settlement.id}`, p.id, sp.stalls.length) : -1;
    if (st >= 0) {
      // behind a stall (counter on the +z face; the keeper stands at the back)
      const stall = sp.stalls[st];
      frontPoint(stall, 0, -0.35, this.door2, 0);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = stall.rot;
      o.label = 'Selling at the market'; o.anim = hash01(p.id, day + 181) < 0.5 ? 'idle' : 'talk'; o.main = 'none'; o.carry = 'none';
      if (o.anim === 'talk') o.group = -1;
      return;
    }
    // customers and street sellers drift about the square
    const a = hash01(p.id, 182 + (morning ? 0 : 5)) * Math.PI * 2, r = 2 + 12 * Math.sqrt(hash01(p.id, 183));
    o.x = mc.x + Math.cos(a) * r; o.z = mc.z + Math.sin(a) * r;
    o.label = seller ? 'Selling goods' : 'Shopping at the market';
    o.mode = Mode.Wander; o.radius = 7; o.anim = seller ? 'idle' : 'idle';
    if (seller) { o.carry = 'basket'; o.anim = 'carry_walk'; o.mode = Mode.Wander; }
    else if (hash01(p.id, 184) < 0.5) { o.carry = 'basket'; }
  }

  /** The half of the day a moment belongs to (a person's place in a yard is kept through it). */
  private half(f: number): boolean { return f < 0.5; }
  private day = 0;
  private dayHalf = true;

  /**
   * Decides the work place for a career template. Returns false if the person has no usable place.
   * Fills position, animation, items, mode.
   */
  private workPlace(p: Person, day: number, f: number, home: BuildingState | null, sp: SettlementPlaces | null, o: Intent, wk: Work): boolean {
    o.activity = 'work'; o.label = wk.label; o.anim = wk.anim; o.main = wk.main ?? 'none'; o.off = wk.off ?? 'none'; o.carry = wk.carry ?? 'none';
    this.day = day; this.dayHalf = this.half(f);
    if (!sp) return false;
    const s = sp.settlement;
    const key = p.id;
    switch (wk.where) {
      case 'strip': {
        const hh = p.household;
        // serfs owe week-work: two days in three on the lord's land
        const dow = (day % 4) + 1;
        const owes = p.estate === 'unfree' && p.rankTier <= 1 && dow <= 2;
        let ids: readonly number[] = owes ? sp.stripsOf(0, day) : sp.stripsOf(hh, day);
        if (ids.length === 0) ids = owes ? sp.stripsOf(hh, day) : sp.stripsOf(0, day);
        if (ids.length === 0 && sp.strips.length) ids = sp.strips.map((q) => q.id);
        if (ids.length === 0) {
          // town labourers haul at the warehouse, market or dock; others work the garden
          return this.townLabour(p, o, sp, home);
        }
        const clear = this.teams ? ids.filter((id) => !this.teams!.has(id)) : ids; // (a plough team has the strip to itself)
        if (clear.length) ids = clear;
        const sid = ids[Math.floor(hash01(key, day * 5 + 1) * ids.length) % ids.length];
        const st = this.world.strips[sid];
        const ss = this.state.strips.get(sid);
        if (!st) return false;
        this.stripWork(p, o, st, ss?.state ?? 'growing', day);
        return true;
      }
      case 'door': {
        const b = sp.choose(wk.kinds ?? [], key);
        if (!b) return this.homeWork(p, o, home, sp, wk);
        doorStand(b, this.door2, 0.25);
        o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = b.id;
        if (wk.anim === 'work_lift' && wk.carry && wk.carry !== 'none') { o.mode = Mode.Errand; o.bx = o.x + Math.cos(b.rot) * 4; o.bz = o.z - Math.sin(b.rot) * 4; o.carry = wk.carry; }
        if (this.takeRound(p, o, b, day, this.half(f), wk.main === 'dagger' ? 'fletcher' : GUESTS.has(p.career) && b.kind === 'smithy' ? 'grinder' : p.career)) return true;
        if (wk.anim === 'work_hammer' || wk.anim === 'work_saw' || wk.anim === 'work_stir' || wk.anim === 'work_knead' || wk.anim === 'work_spin') { if (this.yards.of(b)) { this.helpAt(p, o, b); return true; } }
        // smiths and the like stand a little to one side of the door, in front of the work
        if (o.mode === Mode.Stay) this.byDoor(p, o, b);
        return true;
      }
      case 'home': return this.homeWork(p, o, home, sp, wk);
      case 'pasture': {
        const ps = this.pastureSpot(p, this.pt);
        if (ps) { o.x = ps.x; o.z = ps.z; }
        else { o.x = s.x + Math.cos(hash01(key, 12) * 6.28) * (s.radius + 40); o.z = s.z + Math.sin(hash01(key, 12) * 6.28) * (s.radius + 40); }
        o.building = -1; o.mode = Mode.Wander; o.radius = 5;
        return true;
      }
      case 'wood': {
        // a lumber camp in the settlement's lands is where the woodward works
        const camp = sp.first('lumber_camp');
        if (camp) {
          const cd = BUILDINGS[camp.kind];
          frontPoint(camp, (hash01(key, 14) - 0.5) * (cd.w - 3), (hash01(key, 15) - 0.5) * (cd.d - 3), this.door2, 0);
          o.x = this.door2.x; o.z = this.door2.z; o.yaw = hash01(key, 17) * 6.28; o.building = camp.id;
          return true;
        }
        const wl = sp.woodlots.length ? sp.woodlots[Math.floor(hash01(key, 13) * sp.woodlots.length) % sp.woodlots.length] : null;
        if (wl) { polyPoint(wl.poly, hash01(key, 14), 0.3 + 0.4 * hash01(key, 15), this.pt); o.x = this.pt.x; o.z = this.pt.z; }
        else { const a = hash01(key, 16) * 6.28; o.x = s.x + Math.cos(a) * (s.radius + 60); o.z = s.z + Math.sin(a) * (s.radius + 60); }
        o.building = -1; o.yaw = hash01(key, 17) * 6.28;
        // at a tree of his own, on one side of it, and the axe goes into it
        const tree = wk.anim === 'work_axe' ? this.treeBy(o.x, o.z, p.id) : null;
        if (tree) {
          const a = hash01(key, 18) * 6.28, r = 0.72 + 0.3 * tree.scale;
          o.x = tree.x + Math.sin(a) * r; o.z = tree.z + Math.cos(a) * r; o.yaw = a + Math.PI; o.mode = Mode.Stay;
        }
        return true;
      }
      case 'church': {
        if (!sp.church) return this.homeWork(p, o, home, sp, wk);
        const ch = sp.church;
        if (wk.anim === 'work_pick') {
          if (this.takeRound(p, o, ch, day, this.dayHalf)) return true;
          // masons work against the church wall
          frontPoint(ch, (hash01(key, 18) - 0.5) * BUILDINGS[ch.kind].w * 0.7, BUILDINGS[ch.kind].d / 2 + 1.1, this.door2, Math.PI);
          o.x = this.door2.x; o.z = this.door2.z; o.yaw = ch.rot + Math.PI; o.building = ch.id;
          return true;
        }
        doorStand(ch, this.door2, 0.3 + hash01(key, 19) * 1.5);
        o.x = this.door2.x + Math.cos(ch.rot) * (hash01(key, 20) - 0.5) * 3; o.z = this.door2.z - Math.sin(ch.rot) * (hash01(key, 20) - 0.5) * 3;
        o.yaw = ch.rot + (hash01(key, 21) - 0.5) * 1.2; o.building = ch.id;
        if (wk.anim === 'sit') { o.seat = 0; }
        if (p.career === 'priest') { o.mode = Mode.Wander; o.radius = 2.5; o.anim = 'idle'; }
        return true;
      }
      case 'manor': {
        const m = sp.lordSeat ?? sp.church;
        if (!m) return this.homeWork(p, o, home, sp, wk);
        doorStand(m, this.door2, 1.0 + hash01(key, 22) * 4);
        o.x = this.door2.x + Math.cos(m.rot) * (hash01(key, 23) - 0.5) * 8; o.z = this.door2.z - Math.sin(m.rot) * (hash01(key, 23) - 0.5) * 8;
        o.yaw = m.rot + (hash01(key, 24) - 0.5) * 2; o.building = m.id; o.mode = Mode.Wander; o.radius = 5;
        if (p.rankTier >= 4 && hash01(key, 25) < 0.5) { o.anim = 'talk'; o.group = 2000 + m.id; o.mode = Mode.Stay; }
        return true;
      }
      case 'guard': {
        const gates = sp.gates();
        const gh = sp.first('gatehouse');
        this.part = day * 4 + (this.dayHalf ? 0 : 1);
        const gate = hash01(key, 26) < 0.55 && (gh || gates.length) ? this.slot(gh ? `gate:${gh.id}` : `gate:s${s.id}`, key, gh ? 4 : Math.max(1, gates.length) * 2) : -1;
        const post = gate >= 0 ? 0 : hash01(key, day * 2 + 26) < 0.6 ? 1 : 2;
        if (post === 0 && (gh || gates.length)) {
          if (gh) { doorStand(gh, this.door2, 0.4); const side = (gate % 2 ? 1 : -1) * (gate < 2 ? 3.3 : 4.7); o.x = this.door2.x + Math.cos(gh.rot) * side; o.z = this.door2.z - Math.sin(gh.rot) * side; o.yaw = gh.rot; o.building = gh.id; }
          else {
            // one on each side of the way through, looking out
            const g = gates[Math.floor(gate / 2) % gates.length], out = Math.atan2(g.x - s.x, g.z - s.z), side = gate % 2 ? 2.4 : -2.4;
            o.x = g.x + Math.cos(out) * side; o.z = g.z - Math.sin(out) * side; o.yaw = out;
          }
          o.label = 'Guarding the gate'; o.activity = 'guard';
          return true;
        }
        if (post === 1) {
          // a man up on the wall-walk or a tower, looking out; where there is nothing to stand on he goes the rounds
          const posts = this.posts ? this.posts(p.settlement) : EMPTY_POSTS;
          if (posts.length > 0 && hash01(key, day * 3 + 58) < 0.6) { this.post(p, o, posts, false); o.label = o.label === 'Manning the tower' ? 'Watching from the tower' : 'Watching from the wall'; return true; }
          return this.walls(p, o, sp);
        }
        return this.drill(p, o, sp, wk);
      }
      case 'walls': return this.walls(p, o, sp);
      case 'drill': return this.drill(p, o, sp, wk);
      case 'well': case 'green': case 'road': {
        const well = sp.first('well');
        if (wk.where === 'road') { const a = hash01(key, 30) * 6.28; o.x = s.x + Math.cos(a) * (s.radius * 0.9); o.z = s.z + Math.sin(a) * (s.radius * 0.9); o.mode = Mode.Stay; return true; }
        o.x = (well?.x ?? s.x) + (hash01(key, 31) - 0.5) * 6; o.z = (well?.z ?? s.z) + (hash01(key, 32) - 0.5) * 6;
        return true;
      }
      case 'offduty': return this.jobsRound('soldier', p, o, day, this.dayHalf ? 0 : 1, home, sp, 'walk', wk.label) || this.walls(p, o, sp);
      case 'cloister': return this.cloisterWork(p, o, sp, wk);
      case 'garden': return this.homeWork(p, o, home, sp, wk);
      case 'stroll': {
        const m = sp.lordSeat ?? sp.church;
        const bar = sp.first('barn') ?? sp.first('granary');
        if (m) { doorStand(m, this.door2, 2); o.x = this.door2.x; o.z = this.door2.z; o.yaw = m.rot; o.building = m.id; }
        else { o.x = s.x; o.z = s.z; }
        if (bar) { doorStand(bar, this.door2, 2); o.bx = this.door2.x; o.bz = this.door2.z; } else { o.bx = o.x + 20; o.bz = o.z + 10; }
        o.mode = Mode.Patrol;
        o.anim = 'walk';
        return true;
      }
      case 'errand': {
        // servants run errands for the household they live in (a cottage, or the manor for the lord's own)
        const m = home ?? sp.lordSeat ?? null;
        if (m) { doorStand(m, this.door2, 0.4); o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = m.id; } else { o.x = s.x; o.z = s.z; }
        const target = hash01(key, day % 6 + 33) < 0.55 ? sp.first('well') : (sp.first('barn') ?? sp.first('stable') ?? sp.first('well'));
        if (target) { doorStand(target, this.door2, 0.6); o.bx = this.door2.x; o.bz = this.door2.z; } else { o.bx = o.x + 14; o.bz = o.z + 6; }
        o.mode = Mode.Errand;
        return true;
      }
      case 'market': {
        this.marketSpot(p, o, sp, true, day, true);
        return true;
      }
    }
    return false;
  }

  private townLabour(p: Person, o: Intent, sp: SettlementPlaces, home: BuildingState | null): boolean {
    if (this.jobsRound('labour', p, o, this.day, this.dayHalf ? 0 : 1, home, sp, 'work', 'Portering')) return true;
    const b = sp.choose(['warehouse', 'dock', 'market_hall', 'guildhall', 'barn'], p.id);
    o.activity = 'work';
    this.part = this.day * 4 + (this.dayHalf ? 0 : 1);
    if (b && this.slot(`haul:${b.id}`, p.id, 3) >= 0) {
      doorStand(b, this.door2, 0.8);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = b.id;
      o.anim = 'work_lift'; o.carry = 'sack'; o.label = 'Hauling goods'; o.mode = Mode.Errand;
      o.bx = o.x + Math.cos(b.rot) * 6; o.bz = o.z - Math.sin(b.rot) * 6;
      return true;
    }
    return this.homeWork(p, o, home, sp, { where: 'home', anim: 'work_dig', main: 'spade', label: 'Digging the garden' });
  }

  private homeWork(p: Person, o: Intent, home: BuildingState | null, sp: SettlementPlaces | null, wk: Work): boolean {
    if (!home) return false;
    this.homeYard(p, home, sp, o, 190);
    o.building = home.id;
    o.activity = 'work'; o.label = wk.label; o.anim = wk.anim; o.main = wk.main ?? 'none'; o.off = wk.off ?? 'none'; o.carry = wk.carry ?? 'none';
    this.part = this.day * 4 + (this.dayHalf ? 0 : 1);
    // (two trades in one house: one bench before the door, and the other works within)
    if (this.yards.of(home, p.career) && this.slot(`craft:${home.id}`, p.id, 1) < 0) { this.atHome(o, home, true, 'work', wk.label); return true; }
    if (this.takeRound(p, o, home, this.day, this.dayHalf, p.career, p.career)) return true;
    if (wk.anim === 'work_spin' || wk.anim === 'work_hammer' || wk.anim === 'work_knead' || wk.anim === 'work_stir') {
      // sit-down crafts at the door
      o.yaw = home.rot;
    }
    return true;
  }

  /**
   * The watch on its rounds: along the inside of the wall from corner to corner and back, or through the village where there is none. A
   * knight (and half the sergeants and men-at-arms) rides the bounds instead, right round the place outside it, now walking his horse, now trotting.
   */
  private walls(p: Person, o: Intent, sp: SettlementPlaces): boolean {
    const s = sp.settlement;
    const poly = s.walls;
    const ride = p.career === 'knight' || p.career === 'lord' || ((p.career === 'sergeant' || p.career === 'man_at_arms') && hash01(p.id, this.day * 3 + 56) < 0.5);
    const main: HeldItem = ride ? (p.career === 'knight' || p.career === 'lord' ? 'sword' : 'spear') : 'spear';
    const key = `${s.id}:${ride ? 1 : 0}:${Math.floor(hash01(p.id, 36) * 8)}`;
    let stops = this.beats.get(key);
    if (!stops) { stops = this.beat(sp, ride, Math.floor(hash01(p.id, 36) * 8), main); if (this.beats.size > 200) this.beats.clear(); this.beats.set(key, stops); }
    o.activity = 'patrol'; o.label = ride ? 'Riding on patrol' : poly && poly.length >= 3 ? 'Walking the walls' : 'Walking the watch'; o.building = -1;
    if (stops.length < 2) { o.x = s.x; o.z = s.z; o.anim = 'idle'; o.main = main; o.mode = Mode.Wander; o.radius = 8; return true; }
    this.setRounds(o, stops, 0);
    // (each sets out from his own place on the round)
    const k = Math.floor(hash01(p.id, 57) * stops.length) % stops.length;
    if (k > 0) { const mine = this.turned(key, stops, k); o.rounds = mine; o.x = mine[0].x; o.z = mine[0].z; o.yaw = mine[0].yaw; }
    o.main = main; o.ride = ride;
    return true;
  }
  private readonly beats = new Map<string, readonly YardStop[]>();
  private turned(key: string, stops: readonly YardStop[], k: number): readonly YardStop[] {
    const kk = `${key}:${k}`;
    let t = this.beats.get(kk);
    if (!t) { t = [...stops.slice(k), ...stops.slice(0, k)]; this.beats.set(kk, t); }
    return t;
  }

  /** The points of a patrol's round (variant `v` of the place). */
  private beat(sp: SettlementPlaces, ride: boolean, v: number, main: HeldItem): YardStop[] {
    const s = sp.settlement;
    const pts: P2[] = [];
    const poly = s.walls;
    if (!ride && poly && poly.length >= 3) {
      // four or five corners along the inside of the wall, there and back
      const n = Math.min(poly.length, 5), k = Math.floor((v / 8) * poly.length);
      for (let i = 0; i < n; i++) { const a = poly[(k + i) % poly.length]; pts.push({ x: a.x + (s.x - a.x) * 0.06, z: a.z + (s.z - a.z) * 0.06 }); }
      for (let i = n - 2; i > 0; i--) pts.push(pts[i]);
    } else {
      // round the outside at a horse's walk, or a loop among the houses on foot
      let far = 0;
      if (poly) for (const q of poly) far = Math.max(far, Math.hypot(q.x - s.x, q.z - s.z));
      const R = ride ? Math.max(s.radius * 0.95, far + 10) + (v % 3) * 7 : s.radius * (0.42 + 0.05 * (v % 5));
      const n = ride ? 9 : 6, dir = v % 2 ? 1 : -1, a0 = (v / 8) * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const a = a0 + dir * (i / n) * Math.PI * 2;
        for (const k of [1, 1.12, 0.88]) {
          const x = s.x + Math.cos(a) * R * k, z = s.z + Math.sin(a) * R * k;
          if (Number.isFinite(this.world.walkCostAt(x, z)) && this.yards.clear(x, z, ride ? 1.6 : 1, { id: -1, settlement: s.id }, false)) { pts.push({ x, z }); break; }
        }
      }
    }
    return pts.map((q, i) => {
      const nx = pts[(i + 1) % pts.length] ?? q;
      // a halt to look out over the country at every third point, a moment at the others
      const halt = i % 3 === 0;
      const out = Math.atan2(q.x - s.x, q.z - s.z);
      return { x: q.x, z: q.z, yaw: halt ? out : Math.atan2(nx.x - q.x, nx.z - q.z), anim: 'idle' as AnimState, main, off: 'none' as HeldItem, carry: 'none' as CarryLook, seconds: halt ? 6 + (v % 4) : 0.2, ...(ride ? { gait: (i % 4 === 2 ? 'trot' : 'walk') as 'trot' | 'walk' } : {}) };
    });
  }

  /**
   * Training: archers at the butts; the others at the pells, in pairs with wooden swords, with the spear at the straw man (sim/workyards.ts);
   * a knight or a squire told off for it rides at the quintain. More men than there is room for stand by and watch, in a rank.
   */
  private drill(p: Person, o: Intent, sp: SettlementPlaces, wk: Work): boolean {
    const butts = sp.first('archery_butts');
    const archer = wk.anim === 'draw_bow' || (p.career !== 'squire' && p.career !== 'knight' && hash01(p.id, 38) < 0.4);
    o.activity = 'practice';
    this.part = this.day * 4 + (this.dayHalf ? 0 : 1);
    // (a garrison does not all shoot at once, nor all smack the same post: whoever finds no place free does something else)
    const elsewhere = (): boolean => this.jobsRound('soldier', p, o, this.day, this.dayHalf ? 0 : 1, this.homeOf(p), sp, 'walk', 'Off duty') || this.walls(p, o, sp);
    if (butts && archer) {
      if (!this.shootingLine(p, butts, o)) return elsewhere();
      o.label = 'At the butts';
      return true;
    }
    if (archer && wk.anim === 'draw_bow') { if (!this.greenButts(p, o, sp)) return elsewhere(); o.label = 'Archery practice'; return true; }
    const site = this.yards.drillSite(sp.settlement.id);
    if (!site) {
      // no ground set aside for it: a post and a pair of men on the edge of the green
      if (this.takeRoundOf(this.yards.green(sp.settlement.id), p, o, `green:${sp.settlement.id}`, this.day, this.dayHalf)) { o.activity = 'practice'; o.building = -1; return true; }
      return elsewhere();
    }
    if (wk.anim === 'ride_charge' && this.tilt(p, o, site)) return true;
    if (this.takeRound(p, o, site, this.day, this.dayHalf, wk.main === 'spear' ? 'spear' : undefined)) { o.activity = 'practice'; return true; }
    // waiting his turn: in a rank along the edge of the ground, his weapon grounded
    const def = BUILDINGS[site.kind];
    const yard = site.kind === 'training_yard';
    const i = this.slot(`rank:${site.id}`, p.id, 3);
    if (i < 0) return elsewhere();
    if (yard) frontPoint(site, (i - 1) * 1.6, def.d / 2 - 1.0, this.door2, Math.PI);
    else frontPoint(site, def.w / 2 + 1.2 + i * 1.5, def.d / 2 + 5.4, this.door2, Math.PI);
    o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = site.id;
    o.anim = 'idle'; o.main = wk.main === 'spear' ? 'spear' : 'sword'; o.off = 'none'; o.mode = Mode.Stay;
    o.label = p.career === 'sergeant' || p.career === 'knight' ? 'Training the men' : 'Waiting his turn at drill';
    return true;
  }

  /** A turn at the quintain: down the run with the lance couched, and back round behind it at a trot. One rider at a time. */
  private tilt(p: Person, o: Intent, site: BuildingState): boolean {
    const l = this.yards.lane(site);
    if (!l) return false;
    const key = `lane:${site.id}:${this.day * 2 + (this.dayHalf ? 0 : 1)}`;
    let t = this.rosters.get(key);
    if (!t) t = this.newRoster(key, this.day);
    if (t.size > 0 && !t.has(p.id)) return false;
    t.set(p.id, 0);
    let stops = this.beats.get(key);
    if (!stops) {
      const st = (x: number, z: number, seconds: number, gait: YardStop['gait'], anim: AnimState = 'idle'): YardStop => ({ x, z, yaw: l.yaw, anim, main: 'lance', off: 'shield_heater', carry: 'none', seconds, gait });
      const bx = -Math.cos(l.yaw) * 4.5, bz = Math.sin(l.yaw) * 4.5;
      stops = [st(l.x0, l.z0, 5, 'walk'), st(l.x1, l.z1, 1.6, 'gallop', 'ride_charge'), st(l.x1 + bx, l.z1 + bz, 0.1, 'walk'), st(l.x0 + bx, l.z0 + bz, 0.1, 'trot')];
      this.beats.set(key, stops);
    }
    this.setRounds(o, stops, 0);
    o.ride = true; o.label = 'Tilting at the quintain'; o.building = -1;
    return true;
  }

  /** A place on the shooting line of the archery butts, facing the targets at the far end. */
  shootingLine(p: Person, butts: BuildingState, o: Intent): boolean {
    const def = BUILDINGS[butts.kind];
    const hw = def.w / 2 - 0.4, hd = def.d / 2 - 0.4;
    const lane = this.slot(`butts:${butts.id}`, p.id, 6);
    if (lane < 0) return false;
    const lx = -hw + 1 + lane * ((2 * hw - 2) / 5);
    frontPoint(butts, lx, hd - 1.9, this.door2, Math.PI);
    o.x = this.door2.x; o.z = this.door2.z; o.yaw = butts.rot + Math.PI; o.building = butts.id;
    o.anim = 'draw_bow'; o.main = 'longbow'; o.back = 'quiver'; o.mode = Mode.Shoot; o.activity = 'practice';
    return true;
  }

  private stripWork(p: Person, o: Intent, st: Strip, state: string, day: number): void {
    // a spot along the middle of the strip, spread by a per-person key; the work follows the strip's state
    const a = st.poly[0], b = st.poly[1], c = st.poly[2], d = st.poly[3];
    const l1 = Math.hypot(b.x - a.x, b.z - a.z), l2 = Math.hypot(d.x - a.x, d.z - a.z);
    const long = l1 >= l2;
    const p0x = long ? (a.x + d.x) / 2 : (a.x + b.x) / 2, p0z = long ? (a.z + d.z) / 2 : (a.z + b.z) / 2;
    const p1x = long ? (b.x + c.x) / 2 : (d.x + c.x) / 2, p1z = long ? (b.z + c.z) / 2 : (d.z + c.z) / 2;
    const t = 0.1 + 0.8 * hash01(p.id, day % 3 + 45);
    o.x = p0x + (p1x - p0x) * t; o.z = p0z + (p1z - p0z) * t;
    o.yaw = Math.atan2(p1x - p0x, p1z - p0z) + (hash01(p.id, 46) < 0.5 ? 0 : Math.PI);
    o.building = -1; o.mode = Mode.Furrow; o.indoors = false;
    o.carry = 'none'; o.off = 'none';
    switch (state) {
      case 'ripe': {
        const sickle = p.sex === 'f';
        o.anim = sickle ? 'work_sickle' : 'work_scythe'; o.main = sickle ? 'sickle' : 'scythe'; o.label = 'Reaping';
        break;
      }
      // one sows, the next follows with the rake and covers the seed
      case 'ploughed':
        if (hash01(p.id, day * 5 + 62) < 0.5) { o.anim = 'work_rake'; o.main = 'rake'; o.label = 'Raking in the seed'; }
        else { o.anim = 'work_sow'; o.main = 'none'; o.carry = 'basket'; o.label = 'Sowing'; }
        break;
      case 'harvested': case 'stubble':
        if (hash01(p.id, day * 5 + 63) < 0.5) { o.anim = 'work_rake'; o.main = 'rake'; o.label = 'Raking the stubble'; }
        else { o.anim = 'work_lift'; o.main = 'none'; o.carry = 'sheaf'; o.label = 'Gathering the sheaves'; }
        break;
      case 'bare': case 'fallow': {
        const k = hash01(p.id, day * 5 + 64);
        if (k < 0.35) { o.anim = 'work_rake'; o.main = 'rake'; o.label = 'Breaking the clods'; }
        else if (k < 0.6) { o.anim = 'work_dig'; o.main = 'pitchfork'; o.label = 'Spreading dung'; }
        else { o.anim = 'work_dig'; o.main = 'spade'; o.label = 'Digging'; }
        break;
      }
      default: o.anim = 'work_hoe'; o.main = 'hoe'; o.label = 'Weeding'; break;
    }
  }

  private cloisterWork(p: Person, o: Intent, sp: SettlementPlaces, wk: Work): boolean {
    const cl = sp.first('cloister') ?? sp.church;
    if (!cl) return false;
    const def = BUILDINGS[cl.kind];
    // the garth in the middle of the cloister range, or the yard before the church
    if (cl.kind === 'cloister') {
      frontPoint(cl, (hash01(p.id, 47) - 0.5) * (def.w - 8), (hash01(p.id, 48) - 0.5) * (def.d - 8), this.door2, 0);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = hash01(p.id, 49) * 6.28;
    } else {
      doorStand(cl, this.door2, 2 + hash01(p.id, 47) * 4);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = hash01(p.id, 49) * 6.28;
    }
    o.building = cl.id; o.anim = wk.anim; o.main = wk.main ?? 'none'; o.mode = Mode.Stay;
    if (p.career === 'prior' || p.career === 'abbot') { o.mode = Mode.Wander; o.radius = 4; o.anim = 'idle'; }
    return true;
  }

  // ---- monks and nuns ----

  private monastic(p: Person, o: Intent, day: number, f: number, T: DayTimes, wet: number, sp: SettlementPlaces | null, home: BuildingState | null): void {
    // services at dawn, mid-morning, dusk; meals in the refectory; work in between
    const svc = (a: number, b: number): boolean => f >= a && f < b;
    const sa = T.wake, sb = T.wake + 0.045;
    const ma = T.mealA - 0.07, mb = T.mealA - 0.03;
    const va = T.workEnd + 0.02, vb = T.workEnd + 0.07;
    const church = sp?.church ?? null;
    const inChurch = (a: number, b: number, label: string): void => {
      this.fromUntil(o, day, a, b);
      o.activity = 'church'; o.label = label;
      if (church) { doorStand(church, this.door2); o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = church.id; o.indoors = true; }
      else this.atHome(o, home, true, 'church', label);
    };
    if (svc(sa, sb)) { inChurch(sa, sb, 'At Lauds'); return; }
    if (svc(ma, mb)) { inChurch(ma, mb, 'At Terce'); return; }
    if (svc(va, vb)) { inChurch(va, vb, 'At Vespers'); return; }
    if (f >= T.mealA && f < T.mealB) { this.fromUntil(o, day, T.mealA, T.mealB); this.atHome(o, home, true, 'eat', 'In the refectory'); return; }
    // otherwise work: part outdoors, part in the scriptorium and infirmary (indoors)
    const bounds = f < ma ? [sb, ma] : f < T.mealA ? [mb, T.mealA] : f < va ? [T.mealB, va] : [vb, T.bed];
    this.fromUntil(o, day, bounds[0], bounds[1]);
    const pick = hash01(p.id, day % 5 + 600 + Math.floor(f * 6));
    const wk = WORK[p.career] ?? WORK.monk!;
    if (pick < 0.45 || wet > 0.4) {
      this.atHome(o, home, true, 'work', p.sex === 'f' ? 'Working in the infirmary' : 'Copying in the scriptorium');
      if (!home && church) { doorStand(church, this.door2); o.x = this.door2.x; o.z = this.door2.z; o.building = church.id; o.indoors = true; }
      return;
    }
    if (sp) this.workPlace(p, day, f, home, sp, o, wk);
    o.activity = 'work';
  }

  // ---- holy days ----

  private holyDay(p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, wet: number, home: BuildingState | null, sp: SettlementPlaces | null): void {
    const j = (k: number): number => hash01(p.id, 700 + k);
    const church = sp?.church ?? null;
    const gatherA = T.gatherA;
    const afterB = T.afterB;
    // who goes to Mass: nearly everyone (the sick are in bed already; some old and some mothers stay)
    const attends = !!church && j(day % 5) < (age >= 70 ? 0.55 : 0.93);
    if (f < gatherA) {
      this.fromUntil(o, day, T.wake, gatherA);
      this.atHome(o, home, true, 'home', 'Dressing for Mass');
      if (wet < 0.3 && j(day % 4 + 20) < 0.4) { this.homeYard(p, home, sp, o, 210); o.activity = 'home'; o.label = 'Making ready'; o.anim = 'idle'; o.indoors = false; }
      return;
    }
    if (!attends || !sp) {
      // stays away from church: at home until the others are out again, then the usual leisure
      if (f < afterB) { this.fromUntil(o, day, gatherA, afterB); this.atHome(o, home, true, 'home', 'Staying at home'); return; }
      this.holyLeisure(p, o, day, f, T, age, wet, home, sp, j, true);
      return;
    }
    if (f < T.massA) {
      this.fromUntil(o, day, gatherA, T.massA);
      this.churchyardSpot(p, o, sp, day, 'Gathering at the church', true);
      return;
    }
    if (f < T.massB) {
      this.fromUntil(o, day, T.massA, T.massB);
      doorStand(church!, this.door2);
      o.x = this.door2.x; o.z = this.door2.z; o.yaw = this.door2.yaw; o.building = church!.id; o.indoors = true;
      o.activity = 'church'; o.label = 'At Mass';
      return;
    }
    if (f < afterB) {
      this.fromUntil(o, day, T.massB, afterB);
      this.churchyardSpot(p, o, sp, day, 'Talking after Mass', wet < 0.5);
      return;
    }
    this.holyLeisure(p, o, day, f, T, age, wet, home, sp, j, false);
  }

  private churchyardSpot(p: Person, o: Intent, sp: SettlementPlaces, day: number, label: string, outdoors: boolean): void {
    const cy = sp.churchyard;
    o.activity = 'church'; o.label = label; o.building = -1; o.indoors = !outdoors && !!sp.church;
    // a ring of small groups spread over the churchyard, each facing its own centre
    const groups = 7;
    const g = Math.floor(hash01(p.id, 230 + (day % 3)) * groups);
    const ga = (g / groups) * Math.PI * 2 + 0.4;
    const gr = 4 + (g % 3) * 3.5;
    const cx = cy.x + Math.cos(ga) * gr * 0.9 + Math.sin(cy.yaw) * 6, cz = cy.z + Math.sin(ga) * gr * 0.9 + Math.cos(cy.yaw) * 6;
    const a = hash01(p.id, 231) * Math.PI * 2, r = 0.9 + 0.5 * hash01(p.id, 232);
    o.x = cx + Math.cos(a) * r; o.z = cz + Math.sin(a) * r;
    o.yaw = Math.atan2(cx - o.x, cz - o.z);
    o.anim = hash01(p.id, 233) < 0.8 ? 'talk' : 'idle';
    o.group = 3000 + g;
  }

  private holyLeisure(
    p: Person, o: Intent, day: number, f: number, T: DayTimes, age: number, wet: number,
    home: BuildingState | null, sp: SettlementPlaces | null, j: (k: number) => number, skippedMass: boolean,
  ): void {
    void skippedMass;
    const mid = T.mealA, afterMeal = T.mealB;
    if (f >= mid && f < afterMeal) { this.fromUntil(o, day, mid, afterMeal); this.atHome(o, home, true, 'eat', 'The holy-day dinner'); return; }
    if (f >= T.workEnd) { this.fromUntil(o, day, T.workEnd, T.bed); this.evening(p, o, day, age, wet, false, home, sp); return; }
    const first = f < mid;
    this.fromUntil(o, day, first ? T.afterB : afterMeal, first ? mid : T.workEnd);
    if (wet > 0.5 || !sp) { this.atHome(o, home, true, 'home', 'Resting indoors'); return; }
    const r = j(day % 6 + (first ? 0 : 30));
    const male = p.sex === 'm';
    const butts = sp.first('archery_butts');
    // archery: every able-bodied man and youth was bound to practise on Sundays and holidays (1363). Where the
    // settlement has butts many go; elsewhere a handful loose arrows along the green.
    if (male && age >= 14 && age <= 60 && r < (butts ? 0.42 : 0.1)) {
      o.activity = 'practice'; o.label = 'Archery practice';
      this.part = day * 4 + (first ? 0 : 1);
      if (butts ? this.shootingLine(p, butts, o) : this.greenButts(p, o, sp)) return;
      // (every place on the line is taken: he goes about his holiday)
      if (this.jobsRound('holiday', p, o, day, first ? 0 : 1, home, sp, 'walk', 'Keeping the holiday')) return;
      o.activity = 'home';
    }
    if (male && r < (butts ? 0.62 : 0.5) && sp.alehouses.length) {
      const ale = sp.alehouses[Math.floor(hash01(p.id, 6) * sp.alehouses.length) % sp.alehouses.length];
      this.alehouseSpot(p, ale, o, sp, wet > 0.4);
      return;
    }
    if (age < 16) { this.playSpot(p, o, home, sp, 240, true); return; }
    if (this.jobsRound('holiday', p, o, day, first ? 0 : 1, home, sp, 'walk', 'Keeping the holiday')) return;
    if (r < 0.7) {
      // women and others: gossip in knots on the green or at doorsteps
      o.activity = 'talk'; o.label = 'Visiting neighbours'; o.anim = 'talk'; o.building = -1;
      const g = Math.floor(hash01(p.id, day % 3 + 250) * 6);
      const ga = (g / 6) * Math.PI * 2;
      const cx = sp.green.x + Math.cos(ga) * 9, cz = sp.green.z + Math.sin(ga) * 9;
      const a = hash01(p.id, 251) * Math.PI * 2, rr = 0.9 + 0.5 * hash01(p.id, 252);
      o.x = cx + Math.cos(a) * rr; o.z = cz + Math.sin(a) * rr; o.yaw = Math.atan2(cx - o.x, cz - o.z); o.group = 4000 + g + (first ? 0 : 10);
      return;
    }
    this.homeYard(p, home, sp, o, 260);
    o.activity = 'home'; o.label = 'Resting at the door'; o.anim = 'sit'; o.seat = 0.4; o.yaw = home ? home.rot : 0;
  }

  /** Where the men practise when the settlement has no butts: a lane across the green. */
  private greenButts(p: Person, o: Intent, sp: SettlementPlaces): boolean {
    const lane = this.slot(`green:${sp.settlement.id}`, p.id, 6);
    if (lane < 0) return false;
    const par = sp.pastures[0];
    let cx = sp.green.x, cz = sp.green.z;
    let ang = hash01(sp.settlement.id, 53) * Math.PI * 2;
    if (par) {
      const c = polyPoint(par.poly, 0, 0.0, this.pt);
      cx = c.x; cz = c.z;
      const a = par.poly[0], b = par.poly[1];
      ang = Math.atan2(b.x - a.x, b.z - a.z);
    }
    o.x = cx + Math.cos(ang) * (lane - 2.5) * 1.8; o.z = cz - Math.sin(ang) * (lane - 2.5) * 1.8;
    o.yaw = ang + Math.PI / 2;
    o.anim = 'draw_bow'; o.main = 'longbow'; o.back = 'quiver'; o.mode = Mode.Shoot; o.building = -1;
    return true;
  }
}

// ---------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------

/** What a career carries and holds when at work (shared with the player through ZoneApi.propsFor). */
export function workProps(career: CareerId): { main: HeldItem; off: HeldItem; carry: CarryLook } {
  const w = WORK[career];
  return { main: w?.main ?? 'none', off: w?.off ?? 'none', carry: w?.carry ?? 'none' };
}

/** A point inside a convex polygon: from the centroid towards vertex `u`, `v` of the way out. */
export function polyPoint(poly: readonly P2[], u: number, v: number, out: P2): P2 {
  let cx = 0, cz = 0;
  for (const q of poly) { cx += q.x; cz += q.z; }
  cx /= poly.length; cz /= poly.length;
  const k = Math.min(poly.length - 1, Math.floor(u * poly.length));
  const q = poly[k];
  out.x = cx + (q.x - cx) * v; out.z = cz + (q.z - cz) * v;
  return out;
}

export { dayPart };
