// War in the zone (civilization pass, wave B; docs/WAR.md): what the military module and the combat module say to each
// other beyond the cross-module contract in sim/wave3.ts. Additive and optional: a combat module without these members (a
// test's fake) simply never gets a detail storm or troop orders, and the military falls back to the macro model.
import type { PersonId } from '../state';
import type { BattleGroupView, CombatApi, FightSide, FightIntent, GroupKey, GroupOrder } from '../wave3';

/** A storm of a walled place, as the military module hands it to the arena (the macro siege's numbers become real things). */
export interface SiegeSetup {
  /** The settlement whose walls are stormed. */
  settlement: number;
  /** Index (into the sides given to `engage`) of the side that storms, and of the side that holds the walls. */
  attackers: number;
  defenders: number;
  /** Rams the besiegers built (0..3): each is pushed to the gate by a crew and batters it. */
  rams: number;
  /** Scaling ladders ready (0 = none): carried to the wall by the foot soldiers. */
  ladders: number;
  /** Throwing engines (trebuchets, mangonels) the besiegers have: they break the walls from afar while the storm lasts. */
  engines: number;
  /** Engines of the place itself, on the ground within its walls (an advanced city's, or bought: sim/military/engines.ts). */
  defEngines?: number;
  /** What stands heated over the gate (combat/siegeEvents.ts): oil in the richest places, water or sand in others; absent = by the place. */
  boil?: 'oil' | 'water' | 'sand' | 'none';
  /** The walls were undermined: a stretch of wall has already come down. */
  mined?: boolean;
  /** Where the besiegers' camp lies (the gate they meet is the gatehouse nearest it, and their line forms up between the two). */
  camp?: { x: number; z: number };
  /** The assault plan: the task of each attacker (a `TASK_CODE`: 1 loose, 2 ram, 3 ladders, 4 charge, 5 reserve) and the captain's company, by person. */
  tasks?: Record<number, number>;
  companies?: Record<number, number>;
  /** The task codes the plan has companies for, whole army (a part of the host in the zone may hold none of a company's men). */
  present?: number[];
  /** The captain of each company (company id -> person): when he falls his men's hearts fail. */
  captains?: Record<number, number>;
  /** Who holds the place (one of the defenders: its lord, or his captain), and where he keeps: before his hall. */
  lord?: PersonId;
  lordAt?: { x: number; z: number };
  /** false: nothing happens that was not ordered (no volleys together, sorties or stones: combat/siegeEvents.ts). */
  unplanned?: boolean;
  /**
   * The host forms up first (combat/muster.ts): out of the camp at `from` to the line whose front rank's middle is `line`. `at`: where the men
   * who were to be seen about the camp stood. `march`: they come up the road in file, with no camp behind them.
   */
  muster?: MusterPlan;
}

export interface MusterPlan { line: { x: number; z: number }; from: { x: number; z: number }; march?: boolean; at?: Record<PersonId, { x: number; z: number }> }

/** `engage`'s options as the war code uses them (the contract's, plus the storm and the command). */
export interface WarEngageOpts {
  at?: { x: number; z: number };
  yieldAllowed?: boolean;
  reason?: string;
  intent?: FightIntent;
  /** Which side strikes to wound and takes the downed alive when `intent` is 'subdue' (default: the side without the player, else side 0). */
  subdueSide?: number;
  /** A storm: ram, ladders, engines, the defenders on the wall stations (docs/WAR.md). */
  siege?: SiegeSetup;
  /** A battle in the open: throwing engines each side has brought, and where they stand (combat/engines.ts). */
  engines?: ReadonlyArray<{ side: number; x: number; z: number; kind?: 'trebuchet' | 'mangonel' }>;
  /** Fought inside a building: feet on its floors, stopped by its walls (default: where the player stands inside one). */
  indoors?: boolean;
  /** The player commands men of one side: the first `span` fighters of that side's list (the men nearest him in the roster) take his
   *  orders; the rest follow their side's commander. Absent = the player commands nobody (he follows orders). */
  command?: { side: number; span: number };
  /** A storm: those of each side who stand behind the men that fight, and come up as they fall (docs/WAR.md §Fresh men); told of each who does. */
  reserves?: readonly (readonly PersonId[])[];
  fielded?(person: PersonId, side: number): void;
}

/** How near a place is to being taken (docs/WAR.md §Taking a place). Shares are 0..1. */
export interface HoldStatus {
  /** Share of the garrison dead, down, fled or yielded. */
  down: number;
  /** The share that takes it as things stand, and the share that would do with the lord beaten. */
  need: number;
  needWithLord: number;
  /** Men on their feet: the besiegers', the garrison's. */
  mine: number;
  theirs: number;
  lord: 'none' | 'holds' | 'beaten';
  lordName: string;
  /** Where the lord keeps. */
  x: number;
  z: number;
}

/** The gate and the works of the storm in progress, for the HUD. */
/** One side of a place under storm, as the besiegers' scouts see it (src/sim/military/report.ts). */
export interface WallSide {
  id: number;
  /** "north", "east"… */
  dir: string;
  /** The place's middle, the ground before this side out of the ditch, and the gate if it is here. */
  cx: number; cz: number;
  x: number; z: number;
  gate: boolean;
  gx?: number; gz?: number;
  /** Fighting posts on it, and the men in them. */
  posts: number;
  men: number;
  /** Ladders standing against it; a wall a ladder can be set to; the wall down. */
  ladders: number;
  climb: boolean;
  breach: boolean;
}

export interface SiegeStatus {
  settlement: number;
  /** The host is still forming up: the player's place in the line, whether he is in it, and the share of the men in theirs. */
  muster?: { x: number; z: number; there: boolean; formed: number };
  /** Gate: 'shut' (barred), 'open' (let in), 'broken' (battered in). 0..1 integrity of the gate leaves. */
  gate: 'shut' | 'open' | 'broken' | 'none';
  gateIntegrity: number;
  rams: number;
  ladders: number;
  /** Attackers on the wall-walk now. */
  onWalls: number;
  /** Wall segments or palisades fallen far enough to climb through. */
  breaches: number;
  /** Defenders manning stations (archers and others on the wall tops). */
  stationed: number;
  engines: number;
  /** The besiegers' side is the player's. */
  attacking?: boolean;
  /** The four sides of the place. */
  sides?: WallSide[];
  hold?: HoldStatus;
}

/** What the combat module offers the war code (the module returns this from `installCombat`; `sim.services.combat` is it). */
export interface WarCombatApi extends CombatApi {
  engage(sides: FightSide[], opts?: WarEngageOpts): number;
  /** Troop groups of the fight the player is in: his own commanded men, or the enemy's within sight. */
  groups(side: 'own' | 'enemy'): readonly BattleGroupView[];
  /** An order to the player's commanded men of a group (no level check: the military module does that). */
  orderGroup(group: GroupKey, order: GroupOrder): { ok: boolean; reason?: string };
  /** The besiegers' ladders go to this side of the place (`WallSide.id`): those not yet up, and those up with nobody on them. */
  ladderSide?(side: number): { ok: boolean; reason?: string };
  /** The storm in progress near the player, or null. */
  siegeStatus(): SiegeStatus | null;
  /** The fight a person is in and his side's index (the war code needs it to put the command in the right place). */
  sideOf(person: PersonId): number;
  /** The besiegers' tasks changed (the player re-tasked a company): the men of the storm in progress take them up. */
  retask?(fight: number, tasks: Record<number, number>, companies?: Record<number, number>): void;
}

/** True when the object is a combat module that does groups (a fake may not). */
export function isWarCombat(c: unknown): c is WarCombatApi {
  const x = c as Partial<WarCombatApi> | undefined;
  return !!x && typeof x.groups === 'function' && typeof x.orderGroup === 'function';
}
