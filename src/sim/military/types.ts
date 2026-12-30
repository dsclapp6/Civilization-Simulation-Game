// Military module (wave 3): saved records and the full API behind `sim.services.military`.
// The cross-module surface (ArmyView, MilitaryApi) lives in sim/wave3.ts; everything here is additive.
import type { FortView } from '../../core/view';
import type { HouseId, PersonId } from '../state';
import type { AlertLevel, ArmyView, BattleGroupView, GroupKey, GroupOrder, MilitaryApi } from '../wave3';

/** Kinds of fighting man. Crossbowmen are town militia and mercenaries; mercenaries are hired on contract. */
export type UnitKind = 'levy' | 'archer' | 'crossbow' | 'man_at_arms' | 'sergeant' | 'knight' | 'mercenary';
export const UNIT_KINDS: readonly UnitKind[] = ['levy', 'archer', 'crossbow', 'man_at_arms', 'sergeant', 'knight', 'mercenary'];
/** One character per man in `Army.units`. */
export const UNIT_CHAR: Readonly<Record<UnitKind, string>> = {
  levy: 'l', archer: 'a', crossbow: 'x', man_at_arms: 'm', sergeant: 's', knight: 'k', mercenary: 'c',
};
export const CHAR_UNIT: Readonly<Record<string, UnitKind>> = {
  l: 'levy', a: 'archer', x: 'crossbow', m: 'man_at_arms', s: 'sergeant', k: 'knight', c: 'mercenary',
};
/** Key in `ArmyView.troops` for each kind. */
export const TROOP_KEY: Readonly<Record<UnitKind, string>> = {
  levy: 'levy', archer: 'archers', crossbow: 'crossbowmen', man_at_arms: 'men_at_arms', sergeant: 'sergeants',
  knight: 'knights', mercenary: 'mercenaries',
};

export type RaiseReason = 'war' | 'defence' | 'raid' | 'garrison' | 'muster';

/** What the army is trying to do (the task says what it is doing now). */
export type Intent = 'none' | 'attack' | 'raid' | 'siege' | 'defend' | 'garrison' | 'return' | 'hold';

/** Battle orders (SPEC §13: hold / advance / charge / loose / retreat / follow me). */
export type BattleOrder = 'hold' | 'advance' | 'charge' | 'loose' | 'retreat' | 'follow';
export const BATTLE_ORDERS: readonly BattleOrder[] = ['hold', 'advance', 'charge', 'loose', 'retreat', 'follow'];

/** What a person commands in battle, by rank (SPEC §7: yourself → squad → company → army). */
export type CommandLevel = 'self' | 'squad' | 'company' | 'army';

export interface Army {
  id: number;
  house: HouseId;
  commander: PersonId;
  x: number;
  z: number;
  /** Position one hour ago (the map interpolates between it and x, z). */
  px: number;
  pz: number;
  task: ArmyView['task'];
  intent: Intent;
  /** The soldiers (real people); `units` has one UNIT_CHAR per entry, in the same order. */
  men: PersonId[];
  units: string;
  /** Settlement the army was raised at (its muster and return point). */
  home: number;
  war: number;
  reason: string;
  /** Man-days of food carried. */
  supplies: number;
  /** 0..1. */
  morale: number;
  /** War chest (pence): plunder and ransom shares waiting to be shared out. */
  funds: number;
  /** Wages the House could not pay (pence). */
  owed: number;
  since: number;
  /** Absolute day the muster is complete (task 'muster' until then). */
  readyDay: number;
  target?: { x: number; z: number; settlement?: number };
  /** Where the current march began and how far along the road it is (the route is re-planned on load). */
  from?: { x: number; z: number };
  progress: number;
  stance: BattleOrder;
  engaged: number;
  /** Day a march order was last given (stops dithering). */
  orderDay: number;
  /** Contingents of vassal Houses raised with this army (house ids). */
  vassals: HouseId[];
  /** The place a campaign is against (kept through halts and camps, when `target` is cleared). */
  objective?: number;
  /** The plan for storming a place: companies, captains, tasks (src/sim/military/plan.ts). */
  plan?: import('./plan').AssaultPlan;
  /** It was called in to guard this place, and does nothing else till that is over (answer.ts). */
  guards?: number;
  /** Additive (docs/WAR.md §The war map): it was called out by this person, a hero with a command, and goes only where he sends it. */
  by?: PersonId;
  /** Additive: how much faster than an ordinary host it marches (1 when absent). */
  pace?: number;
  /** A raid in progress: the settlement, hours left, and what has been done so far. */
  raid?: { sid: number; hours: number; burned: number; stolen: number; captives: number; strips: number; loot: number; herd: number };
}

export interface BattleRec {
  id: number;
  x: number;
  z: number;
  /** Attacking and defending armies (the defender may be 0 when a garrison/settlement defends). */
  a: number;
  d: number;
  settlement: number;
  war: number;
  startedDay: number;
  /** Combat module fight id (0 = macro only). */
  fight: number;
  /** Person ids fighting in the detail battle. */
  detailA: PersonId[];
  detailD: PersonId[];
  playerArmy: number;
  /** Seconds of simulated play left before the detail battle is cut short. */
  clock: number;
  /** Winner of the detail fight: 'a' | 'd' | '' (not finished). */
  result: '' | 'a' | 'd' | 'draw';
  /** The place was taken in the detail fight: its garrison broken, or its lord beaten (docs/WAR.md §Taking a place). */
  taken?: 'garrison' | 'lord';
  /** Both hosts were in it, those behind coming up as men fell (docs/WAR.md §Fresh men): the fight itself decides the day. */
  whole?: boolean;
  /** Defence multiplier of the ground (walls and keeps in an assault, 1 in the open). */
  fort: number;
  /** Settlement whose siege this assault belongs to (−1 = a field battle). */
  siege: number;
}

export interface SiegeRec {
  settlement: number;
  /** Besieging army and its House. */
  army: number;
  house: HouseId;
  war: number;
  since: number;
  /** Days the stores have been drained. */
  blockadeDays: number;
  /** Man-days of food left inside (the garrison's provisions and what the households held when the ring closed). */
  food: number;
  /** Siege engines built: rams, ladders ready, trebuchets, mine progress 0..1. */
  rams: number;
  ladders: boolean;
  trebuchets: number;
  mine: number;
  /** Last assault day (-1 none) and how many were beaten off. */
  lastAssault: number;
  assaults: number;
  /** Defender morale 0..1. */
  morale: number;
  /** The commander presses it himself from his camp (`fallBack`): the place loses heart faster, and no storm goes in but at his word. */
  press?: boolean;
}

export interface CaptiveRec {
  person: PersonId;
  captor: PersonId;
  /** House that holds the prisoner. */
  holder: HouseId;
  /** Pence. */
  ransom: number;
  since: number;
  place: number;
  cause: string;
}

export interface FeudRec { a: HouseId; b: HouseId; until: number; cause: string }

export interface CallUp {
  /** House whose lord calls the levy. */
  house: HouseId;
  army: number;
  muster: number;
  day: number;
  /** Absolute day the call must be answered by. */
  due: number;
  /** Men of the player's household that were taken (when the player heads one). */
  household: PersonId[];
  /** The player himself is called. */
  self: boolean;
}

export interface PlayerMil {
  /** Valour points: deeds on the field decide promotion (sergeant → captain → knighted). */
  valour: number;
  battles: number;
  wounds: number;
  /** Plunder and ransom shares earned (pence). */
  earned: number;
  /** Days served under arms (campaign + garrison). */
  served: number;
  /** Army the player marched with last (so rejoining is possible). */
  last: number;
  call: CallUp | null;
  /** Day of the last drill / guard duty xp. */
  drilled: number;
  rank: 'none' | 'levy' | 'soldier' | 'sergeant' | 'captain' | 'knight' | 'commander';
}

/** The saved section `state.ext['military']`. */
/** What a place does about a great host that comes against it (answer.ts). */
export interface Answer { a: number; sid: number; h: HouseId; how: 'walls' | 'field'; day: number; army: number; n: number; x?: number; z?: number }

export interface MilState {
  v: number;
  nextArmy: number;
  nextBattle: number;
  armies: Army[];
  battles: BattleRec[];
  sieges: SiegeRec[];
  captives: CaptiveRec[];
  feuds: FeudRec[];
  /** Houses' hired companies: person → { house, wage, until } for mercenaries on contract. */
  hired: Record<string, { h: HouseId; w: number; u: number; k?: string }>;
  player: PlayerMil;
  /** Day of the last campaign decision per House (house id → day). */
  think: Record<string, number>;
  /** Wars already seen (so each war raises its armies once): war id → day. */
  wars: Record<string, number>;
  /** Places held by a conqueror for a while after a siege: settlement id → the House and the day it lapses. */
  occupied: Record<string, { by: HouseId; until: number }>;
  /** Places that have heard of a host coming against them, and what they do about it (answer.ts). */
  answers?: Answer[];
  /** Throwing engines a House has bought or taken (engines.ts). */
  engines?: Record<string, number>;
  /** Armies waiting to be raised (one a day keeps the frame cost flat): House, war, reason. */
  queue: Array<{ h: HouseId; w: number; r: string }>;
  stats: { battles: number; dead: number; raids: number; sieges: number; ransoms: number; ransomPaid: number };
  /** Day the next raid on the player's lands is due (raiders come at least once a month). */
  raidNext?: number;
}

// ---------------------------------------------------------------------------------------------
// The API
// ---------------------------------------------------------------------------------------------

export interface ForceSummary {
  house: HouseId;
  /** Household knights, men-at-arms, sergeants and archers of the House (excluding the garrisons). */
  retinue: number;
  /** Of the retinue, the knights (household knights and those dubbed or recruited), counted apart: they are not only "retinue". */
  knights: number;
  /** Crossbowmen of the retinue and the garrisons (a career of their own), apart from the town militia. */
  crossbowmen: number;
  /** Men of garrison households (they hold the castle). */
  garrison: number;
  /** Men 15–60 in the House's own manors (the levy pool). */
  levyPool: number;
  /** Town militia (crossbowmen) of the House's towns. */
  militia: number;
  /** Mercenaries on contract. */
  mercenaries: number;
  /** In the field now. */
  afield: number;
  /** Rough fighting weight used by politics and the UI. */
  strength: number;
}

export interface ArmyDetail extends ArmyView {
  houseName: string;
  commanderName: string;
  morale: number;
  supplies: number;
  supplyDays: number;
  funds: number;
  owed: number;
  size: number;
  intent: Intent;
  stance: BattleOrder;
  war: number;
  home: number;
  /** Where it is going (settlement name), if anywhere. */
  destination: string;
  wounded: number;
  vassals: HouseId[];
}

export interface SiegeView {
  settlement: number;
  name: string;
  besieger: HouseId;
  army: number;
  since: number;
  /** Days the defenders' food will last at the present rate, or −1 when unknown. */
  foodDays: number;
  walls: number;
  defenders: number;
  morale: number;
  rams: number;
  trebuchets: number;
  mine: number;
}

export interface CaptiveView {
  person: PersonId;
  name: string;
  captor: PersonId;
  holder: HouseId;
  ransom: number;
  since: number;
  place: number;
}

export interface Result { ok: boolean; reason?: string }

export interface PlayerService {
  /** What the player does in arms now. */
  role: PlayerMil['rank'];
  label: string;
  level: CommandLevel;
  army: number;
  house: HouseId;
  valour: number;
  nextRank: string;
  /** Points needed for the next step (0 = none). */
  nextAt: number;
  battles: number;
  earned: number;
  served: number;
  /** The levy has been called and awaits an answer. */
  call: CallUp | null;
  /** Men under the player's immediate command (squad, company, army). */
  commands: number;
}

export type ArmyOrder =
  | { kind: 'march'; x: number; z: number; settlement?: number }
  | { kind: 'attack'; settlement: number }
  | { kind: 'raid'; settlement: number }
  | { kind: 'siege'; settlement: number }
  | { kind: 'garrison'; settlement: number }
  | { kind: 'hold' }
  | { kind: 'return' }
  | { kind: 'disband' };

export interface MilitaryRuntime extends MilitaryApi {
  // ---- armies ----
  armyDetail(id: number): ArmyDetail | null;
  armiesOf(house: HouseId): readonly ArmyView[];
  /** The soldiers of an army with their kinds (copy). */
  roster(id: number): Array<{ person: PersonId; kind: UnitKind }>;
  /** Raise and muster an army, returning its id (0 = nobody to raise). `raise()` returns the headcount. */
  raiseArmy(house: HouseId, reason: string, opts?: { at?: number; war?: number; vassals?: boolean; fraction?: number; retinueOnly?: boolean; commander?: PersonId; join?: PersonId }): number;
  order(army: number, order: ArmyOrder): Result;
  disband(army: number): Result;
  /** A raiding party goes against `settlement` (the harsh AI's favourite tool). Returns the army id. */
  raid(house: HouseId, settlement: number, opts?: { size?: number }): number;
  /** Day the next raid on the player's lands is due (-1 before the first reckoning). */
  raidsDue?(): number;
  /** A place taken outside a siege (a village the hero's own men have won): it is this House's to hold until the titles are settled. */
  occupy?(settlement: number, by: HouseId): void;
  /** Two Houses are enemies in the field without a war (a feud or a raid). */
  declareFeud(a: HouseId, b: HouseId, days?: number, cause?: string): void;
  hostile(a: HouseId, b: HouseId): boolean;

  // ---- forces ----
  forces(house: HouseId): ForceSummary;
  strength(house: HouseId): number;
  /** Men a House could call by levy (eligible men 15–60 in its manors, before the fraction). */
  levyPool(house: HouseId): number;
  /** Levy it would raise for a reason. */
  levySize(house: HouseId, reason: string): number;
  /** The lord of a settlement's House (0 = none). */
  lordHouse(settlement: number): HouseId;
  /** Recruiter's tests (SPEC §13) for a person: role → requirement lines. */
  recruitTests(person: PersonId): Array<{ role: 'archer' | 'man_at_arms' | 'sergeant'; label: string; met: boolean; lines: Array<{ label: string; met: boolean }> }>;
  /** Hires a mercenary company for a House; returns the number of men taken on. */
  hireMercenaries(house: HouseId, count: number, kind?: 'archer' | 'man_at_arms' | 'crossbow'): number;
  // ---- additive: campaigns the player plans and rides with ----
  /** Asked when a hostile force meets the host the player rides with: true if whoever follows him sees to it (he sets the host on its ground first). */
  onMeet?(fn: ((army: number, foe: number) => boolean) | null): void;
  /** The two forces join battle in the open, here and now, round the player. */
  fieldBattle?(army: number, foe: number): Result;
  /** How strong a host is against all that a place has within and its walls (1 = even). */
  hopeAgainst?(army: number, settlement: number): number;
  /** Storms the place the army is before now (begins the siege first when it has only just arrived). */
  stormNow?(army: number, muster?: import('./war').MusterPlan): Result;
  /** A storm that was under way when the game was put away: its battle is laid aside so that it can be gone at again (else the macro model settles it). */
  takeUp?(army: number): boolean;
  /** Sound the retreat: break off the battle (an orderly withdrawal), lift the siege, turn the host for home. */
  retreat?(army: number): Result & { lost?: number };
  /** Fall back out of bowshot and keep the siege: the storm is broken off, the place stays shut in and loses heart. */
  /** (`from`: the place, and after a storm already beaten off how many it had and with what heart it went into it). */
  fallBack?(army: number, from?: { settlement?: number; had?: number; heart?: number }): Result & { lost?: number };
  /** The place gives itself up to the host before it (false: nobody besieges it). */
  surrender?(settlement: number): boolean;
  /** Brings an army up to strength with fresh men of these kinds (sworn to its House; a muster of hired swords and levies). */
  reinforce?(army: number, counts: Partial<Record<UnitKind, number>>): number;
  /** Puts a garrison of these kinds into a place for its lord (they live there and defend it). */
  garrison?(settlement: number, counts: Partial<Record<UnitKind, number>>): number;
  /** The army's plan for a storm (made from its men when none is set) and what it would do against the place it faces. */
  assaultPlan?(army: number): { plan: import('./plan').AssaultPlan; note: string; defenders: number; walls: number; target: number } | null;
  /** Gives a company its task. */
  setCompanyTask?(army: number, company: number, task: import('./plan').CompanyTask): Result;
  /** Moves men of a kind from one company to another. */
  moveMen?(army: number, from: number, to: number, kind: UnitKind, count: number): Result;
  /** Names the captain of a company (a knight or sergeant of the army, or the commander). */
  setCaptain?(army: number, company: number, captain: PersonId): Result;
  /** Quality of a man's arms and armour, 0.4..1.5. */
  armsQuality(person: PersonId): number;

  // ---- battles, sieges, raids, ransom ----
  sieges(): readonly SiegeView[];
  siegeAt(settlement: number): SiegeView | null;
  battles(): ReadonlyArray<{ id: number; x: number; z: number; a: number; d: number; settlement: number; playerPresent: boolean }>;
  captives(): readonly CaptiveView[];
  captiveOf(person: PersonId): CaptiveView | null;
  /** Pays the ransom from the person's own purse, then the household's; or from `payer`. */
  payRansom(captive: PersonId, payer?: PersonId): Result;
  /** A ransom the captive's House is likely to pay (a year of the estate's income). */
  ransomValue(person: PersonId): number;

  // ---- the player's military life ----
  service(): PlayerService;
  /** Answer the lord's call to the levy (accept = join the army; refuse = fine and shame). */
  answerCall(accept: boolean): Result;
  leaveService(): Result;
  /** Let the player go from the host he is in, with no blame (a hero after the storm). */
  discharge?(): void;
  /** Orders in battle by rank: applies to the squad/company/army the player commands. */
  command(order: BattleOrder): Result;
  commandLevel(person?: PersonId): CommandLevel;
  /** Join the army of a House at its muster (volunteer service), if the person meets a test or is levy-age. */
  joinArmy(army: number, person?: PersonId): Result;
  /** Call the levy of the player's own manors (a lord). */
  callLevy(): Result;

  // ---- civilization pass, wave B (docs/WAR.md): the contract's optional members, always present here ----
  alertOf(settlement: number): AlertLevel;
  fortState(building: number): FortView | null;
  battleGroups(side?: 'own' | 'enemy'): readonly BattleGroupView[];
  orderGroup(group: GroupKey, order: GroupOrder): Result;
  takeCaptive(captive: PersonId, captor: PersonId, opts?: { settlement?: number; reason?: string }): Result;
  release(captive: PersonId, reason: 'escaped' | 'pardoned' | 'served' | 'ransomed'): void;
}
