// The player controller: possession of one character. It owns the body (movement, stamina, mounting),
// the interaction target and prompt, the HUD model, map travel with encounters, and the hand-over when the
// character dies or the player switches to someone else. Input arrives as an InputState (src/app/input.ts);
// the body is advanced in the sim's fixed sub-steps and smoothed between them for drawing.
import { airLeft, fallHurts, launch } from './air';
import { maxHpOf } from '../combat/wounds';
import { vigour } from '../sim/economy/needs';
import { WEAPONS } from '../combat/weapons';
import { SPLIT, shieldKeyOf, shieldState } from '../sim/shield';
import type { InteractCandidate, ZoneApi } from '../agents/types';
import { angleDiff, clamp, dist, hash01, sideOf, type P2, yawTo } from '../core/math';
import { SIM_DT, isNight } from '../core/time';
import type {
  AnimState, CarryLook, CharacterDrawItem, HeldItem, MapMarker, MountLook, PlayerView, ViewMode,
} from '../core/view';
import { PLAYER_MARKER_ID } from '../core/view';
import { sameTarget, type ActionOption, type ActionOutcome, type ActiveAction, type TargetRef } from '../sim/actions';
import { parseItemKey, type EconomyApi } from '../sim/economy/types';
import type { SimEvents } from '../sim/events';
import { MAX_FRAME_DT, type Simulation } from '../sim/sim';
import { skillOf, gainSkill } from '../sim/skills';
import type { SocialApi } from '../sim/social/types';
import { ageYears, fullName, type Person, type PersonId } from '../sim/state';
import { doorPoint } from '../sim/view-impl';
import { formatMoney } from '../sim/money';
import type { FightResult, PlayerCombatFrame, PlayerCombatPort, PlayerCombatPose } from '../sim/wave3';
import type { PlayerCombatHud } from './types';
import { canvasStop } from '../sim/wilds/tents';
import { applyHeroVisual, heroVisualKey, sheathOf, type HeroVisual } from '../sim/hero/visual';
import type { WorldModel } from '../world/types';
import {
  DISMOUNT_SECONDS, MOUNT_SECONDS, createBody, placeBody, stepBody, type BodyEnv, type BodyState, type BodyTraits, type MountState, takeRung } from './body';
import { drag, type SwimState } from './swim';
import {
  buildChoices, encounterRate, escapeChoice, makeEncounter, participantCount, payMoney, pickEncounterKind, pickParticipants, pressOnChoice, sampleDanger, takeGoods, type ChoiceDef, type DangerSample,
  type EncounterData, type EncounterEnv,
} from './encounters';
import { Interaction, OWN_KEY, SCAN_INTERVAL, grave } from './interaction';
import { MOUNT_MISS_STAMINA, judgeMount, mountMissText, mountProgress, newMountTry, stepMountTry, type MountJudgement, type MountTry } from './mountTry';
import { CLICK_WALK_RANGE, PointerController } from './pointer';
import { footAnim, rideAnim, maxStamina, tiredFactor, BATTLE_BREATH, BATTLE_FADES, workEffort, turnToward } from './movement';
import { PROVIDER_ID, createPlayerProvider, type ProviderHost } from './providers';
import { Lead } from './lead';
import { planRoute, planWay, RouteCursor } from './route';
import { ARRIVED_SECONDS, Journey, journeyPace } from './travel';
import {
  EMPTY_INPUT, type EncounterKind, type GoOrder, type HoverInfo, type InputState, type PickPort, type PlayerApi, type PlayerDebug, type PlayerHud,
  type Restraint, type Result, type TravelState,
} from './types';
import { chainStepFx, fxOf, StepFxQueue, stepAt } from './steps';

export interface PlayerDeps {
  zone: ZoneApi;
  economy: EconomyApi;
  social: SocialApi;
  /** The renderer's camera mode; `'map'` tells the sim the strategic map is open (the zone goes quiet). */
  cameraMode?: () => string;
  /** The renderer's picking (clarity pass): lets the free cursor point at things and a click walk there and act. */
  pick?: PickPort;
}

/** Drawing a weapon and putting it away: how long it takes (s), and when in it the hand closes on the grip (of the whole). */
/** A hero who asks for his horse this near walks over to her and gets up (m). */
const WALK_TO_HORSE = 8;
/** How long he is about something out of the pouch (s). */
const POUCH_SECONDS = 2.55;
/** A weapon out of its sheath or home again: the motion, how long it lasts, when the hand has the hilt or lets it go, and when the shield is on
 *  the arm or off it (s). */
interface WieldPlan { anim: AnimState; dur: number; grip: number; shield: number }
function wieldPlan(main: HeldItem, off: HeldItem, out: boolean): WieldPlan {
  if (sheathOf(main) === 'back') return out ? { anim: 'draw_back', dur: 0.8, grip: 0.36, shield: 0.56 } : { anim: 'sheathe_back', dur: 0.8, grip: 0.46, shield: 0.2 };
  if (off !== 'none') return out ? { anim: 'draw_hip_shield', dur: 1.6, grip: 0.4, shield: 1.02 } : { anim: 'sheathe_hip_shield', dur: 1.6, grip: 1.26, shield: 0.5 };
  return out ? { anim: 'draw_hip', dur: 0.95, grip: 0.4, shield: 0.42 } : { anim: 'sheathe_hip', dur: 1, grip: 0.66, shield: 0.2 };
}
/** A torch: taken out and lit, brought up in the left hand beside a blade, put out (s): as long as the motions of clips.ts. */
const TORCH_LIGHT = 2.3, TORCH_LEFT = 1.1, TORCH_DOUSE = 1.5;
/** What the arms do while the legs walk under them (the clips' `walkable`): the pace is given to the figure, so the feet do not slide. */
const WALKING_POSE: ReadonlySet<string> = new Set(['block', 'draw_bow', 'aim_bow', 'shoot_bow', 'aim_crossbow', 'shoot_crossbow', 'draw_hip', 'draw_back', 'sheathe_hip', 'sheathe_back']);
const EXT_KEY = 'player';
/** Down a ladder let go of half-way (m/s). */
const SLIDE_SPEED = 7;
const TRAIT_INTERVAL = 1;
const PERSIST_INTERVAL = 1;
const CONVERSATION_RANGE = 4.5;
const MOUNT_RANGE = 6;
/** A livery horse (a public stable's, owner's pass Dec 2026): what a hire costs (pence) and how many days it runs. */
const LIVERY_PRICE = 8;
const LIVERY_DAYS = 2;
/** The camera rises to the map, slides to the new character and descends (seconds in the map view / in all). */
const SWITCH_MAP = 1.5;
const SWITCH_TOTAL = 1.9;
const DEAD_FALL_SECONDS = 1.3;

interface PlayerExt {
  v: 1;
  person: PersonId;
  x: number;
  z: number;
  yaw: number;
  mount?: { animal: number; coat: number };
}

const BENCH_KINDS: ReadonlySet<string> = new Set(['alehouse', 'tavern', 'inn', 'church', 'chapel', 'great_hall', 'palace', 'market_hall', 'manor_house', 'guildhall']);

/** A click-to-act order being carried out: the walk and, on arrival, the act. */
interface GoState {
  order: GoOrder;
  /** How close to get before acting (m). */
  stop: number;
  /** Range of the chosen action (m), to accept a path that ends a little short. */
  range: number;
  path: P2[] | null;
  index: number;
  repath: number;
  /** Seconds of the walk, and the progress check. */
  age: number;
  check: number;
  lastD: number;
  stuck: number;
  fails: number;
  /** For the HUD. */
  action: string | null;
  /** A long walk (`GoOrder.far`): the road it follows, and the spot on it that is made for now. */
  way: RouteCursor | null;
  wx: number;
  wz: number;
}

/** A long walk makes for a spot this far ahead on its road (m), and for the next when it has come this near. */
const WAY_AHEAD = 46;
const WAY_NEXT = 20;

/** What takes both hands: no room for a torch beside it. */
const TWO_HANDS: ReadonlySet<HeldItem> = new Set<HeldItem>([...Object.values(WEAPONS).filter((w) => w.hands === 2).map((w) => w.held), 'longbow', 'shortbow', 'crossbow']);

export class PlayerController implements PlayerApi {
  readonly debug: PlayerDebug;

  private readonly sim: Simulation;
  private readonly zone: ZoneApi;
  private readonly economy: EconomyApi;
  private readonly social: SocialApi;
  private readonly world: WorldModel;
  private readonly cameraModeFn: () => string;

  private personId: PersonId = 0;
  private avatar: BodyState;
  private draw: CharacterDrawItem;
  private dead = false;
  private deadFor = 0;

  // ---- input ----
  private readonly input: InputState = { ...EMPTY_INPUT };
  private edgeInteract = false;
  private edgeMount = false;
  /** The swing into the saddle in progress (mountTry.ts): F again in the gold band. */
  private mountTry: MountTry | null = null;
  private mountMisses = 0;
  private mountSteady = 0;
  private mountTries = 0;
  private edgeDodge = false;
  private edgeCancel = false;
  private edgeWeapon = false;

  // ---- the mouse (clarity pass): click-to-act and the drawn weapon ----
  private readonly pointer: PointerController | null;
  private go: GoState | null = null;
  private readonly goInput: InputState = { ...EMPTY_INPUT };
  private readonly goingHud: NonNullable<PlayerHud['going']> = { label: '', action: null, x: 0, z: 0 };
  private drawnWeapon = false;
  /** The weapon on its way out of the sheath (`out`) or home: seconds since the hand went to it. The first blow asked for meanwhile waits. */
  private wield: { out: boolean; t: number; main: HeldItem; off: HeldItem; queued: 0 | 1 | 2; plan: WieldPlan } | null = null;
  /** The weapon came out by itself because a fight began (it goes back when the fight is over). */
  private autoDrawn = false;
  /** Sheathed by hand in the middle of a fight: it stays away until that fight ends. */
  private sheathedInFight = false;
  /** In this fight he has been told that he can ride out of it. */
  private rideTold = false;
  /** Seconds he is still taken to be running from it (breakAway). */
  private off = 0;
  private fightQuiet = 0;
  private heldWeapon: HeldItem = 'none';
  /** Hero pass: the shield that comes out with the weapon (a hero's worn shield), else none. */
  private heldShield: HeldItem = 'none';
  /** Hero pass, gear on the body: how the worn pieces look (sim/hero/visual.ts), else null. */
  private heroLook: HeroVisual | null = null;
  /** The kit object last read (a new one comes with every change of the hero's gear). */
  private kitSeen: unknown = undefined;
  private weaponName = '';

  // ---- combat (wave 3, src/combat): the port is looked up lazily, the module may be absent ----
  private readonly cframe: PlayerCombatFrame = {
    person: 0, x: 0, y: 0, z: 0, yaw: 0, speed: 0, mounted: false, dodgeT: 0, stamina: 0, staminaMax: 0, busy: false, dt: 0,
  };
  private readonly cpose: PlayerCombatPose = {
    engaged: false, anim: null, animTime: 0, mainHand: null, offHand: null, moveScale: 1, faceYaw: null, aimPitch: null, staminaCost: 0,
    effort: 0, noSprint: false, aiming: false, unhorse: false, armour: null, helmet: null,
  };
  /** The pose of the current step (null when nothing combat-like is asked of the body). */
  private combatPose: PlayerCombatPose | null = null;
  private readonly combatInput: InputState = { ...EMPTY_INPUT };
  /** What the HUD draws of the fight (reused object); `hitSeq` counts blows taken. */
  private readonly hudCombat: PlayerCombatHud = { engaged: false, state: 'ready', ranged: false, hitSeq: 0 };
  /** A road fight in progress: the journey it interrupted and the way to stop listening for its end. */
  private fighting: { journey: Journey; data: EncounterData; id: number; off: () => void } | null = null;
  private shownArmour = '';
  private shownVersion = -1;

  // ---- clocks ----
  private steps = 0;
  private stepsSinceFrame = 0;
  private acc = 0;
  private simTime = 0;
  private renderTime = 0;
  private scanT = 0;
  private traitT = 0;
  private persistT = 0;
  private lookT = 0;
  private markerT = 0;

  // ---- interaction ----
  private readonly interaction = new Interaction();
  private faceYaw: number | null = null;
  private followId: PersonId | null = null;
  private followRepath = 0;
  private followPath: P2[] | null = null;
  private followIndex = 0;
  private readonly followInput: InputState = { ...EMPTY_INPUT };

  // ---- travel ----
  private journey: Journey | null = null;
  private encounterChoicesCache: ChoiceDef[] = [];
  private hostileEncounter = false;
  private readonly danger: DangerSample = { forest: 0, wild: false, border: false, nearSettlement: false, night: false, winter: false, holyDay: false, leg: 'road' };
  private switchFx: { t: number; fromX: number; fromZ: number; toX: number; toZ: number } | null = null;
  private pendingAltitude: number | null = null;
  /** The view must read 'street' until the renderer's camera has left the map (see viewMode). */
  private streetPending = false;
  /** People and animals the zone was asked to show for the open encounter (dismissed when it ends). */
  private summonedPeople: PersonId[] = [];
  private summonedAnimals: number[] = [];

  // ---- derived, refreshed at intervals ----
  private readonly traits: BodyTraits = { agility: 10, endurance: 10, age: 12, ridingLevel: 0, weight: 0, capacity: 30, hunger: 1, rest: 1 };
  private dangerNear = false;
  private seatHeight = 0;
  private lastAnim: AnimState = 'idle';
  private animT = 0;

  // ---- reused objects ----
  private readonly hudObj: PlayerHud;
  private readonly hudAction: NonNullable<PlayerHud['action']> = { label: '', progress: 0, seconds: 0, id: '', anim: '' };
  private readonly playerView: PlayerView = { personId: 0, x: 0, y: 0, z: 0, yaw: 0, mounted: false, alive: true };
  private readonly focusPoint: P2 = { x: 0, z: 0 };
  private readonly markers: MapMarker[] = [
    { id: 0, kind: 'player', x: 0, z: 0, color: 0xffd24a, size: 1, label: '' },
    { id: -1001, kind: 'home', x: 0, z: 0, color: 0x6fbf73, size: 1, label: 'Home' },
    { id: -1002, kind: 'work', x: 0, z: 0, color: 0x6fa8dc, size: 1, label: 'Work' },
  ];
  private readonly markerList: MapMarker[] = [];
  private readonly mapFocusObj: { x: number; z: number; altitude?: number } = { x: 0, z: 0 };
  private readonly walkOut: P2 = { x: 0, z: 0 };
  private readonly bodyView: { x: number; y: number; z: number; yaw: number; walk?: boolean; climbing?: boolean; swim?: SwimState | null; sitting?: boolean } = { x: 0, y: 0, z: 0, yaw: 0 };
  private rideMark = 0;
  private readonly offs: Array<() => void> = [];
  private persisted: PlayerExt | null = null;

  // ---- civilization pass: what binds the body, the horse that was called, the steps of a bout ----
  private restraintNow: Restraint | null = null;
  private readonly bindInput: InputState = { ...EMPTY_INPUT };
  private bindPath: P2[] | null = null;
  private bindIndex = 0;
  private bindRepath = 0;
  private horseCallEta = 0;
  private horseCallT = 0;
  private readonly stepFx = new StepFxQueue();
  private stepOf: ActiveAction | null = null;
  private stepIndex = -1;
  private stepT = 0;
  private readonly hudStep = { index: 0, count: 0, label: '', sfx: undefined as string | undefined };
  private readonly horseHud = { eta: 0 };

  constructor(sim: Simulation, deps: PlayerDeps) {
    this.sim = sim;
    this.zone = deps.zone;
    this.economy = deps.economy;
    this.social = deps.social;
    this.world = sim.world;
    this.cameraModeFn = deps.cameraMode ?? (() => 'follow');
    this.pointer = deps.pick
      ? new PointerController({
        sim, zone: deps.zone, social: deps.social, personId: () => this.personId,
        active: () => !this.dead && !this.drawnWeapon && this.journey === null && this.encounterChoicesCache.length === 0 && this.cameraModeFn() === 'follow',
        body: () => (this.dead ? null : this.avatar),
      }, deps.pick)
      : null;

    // placeholders until `attach` creates the real ones
    this.avatar = createBody(0, 0, 0, 0, 10);
    this.draw = this.emptyDraw();
    this.hudObj = this.emptyHud();
    this.debug = {
      forceEncounter: (kind) => this.forceEncounter(kind),
      forceMount: (coat) => { this.forceMount(coat); },
      setStamina: (v) => { this.avatar.stamina.value = clamp(v, 0, this.avatar.stamina.max); this.avatar.stamina.exhausted = v <= 0; },
      steps: () => this.steps,
    };

    this.lead = new Lead(this.world, () => this.zone.nav);
    this.install();
  }

  // ===========================================================================================
  // Installation
  // ===========================================================================================

  private install(): void {
    const sim = this.sim;
    sim.registerSystem({ name: 'player.step', phase: 'perStep', order: 40, run: (_c, info) => this.step(info.dt) });
    sim.actions.register(createPlayerProvider(this.providerHost()));
    sim.view.setSource('player', () => this.viewPlayer());
    sim.view.setSource('focus', () => this.viewFocus());
    sim.view.setSource('mode', () => this.viewMode());
    sim.view.setSource('mapMarkers', () => this.viewMarkers());
    sim.view.setSource('lead', () => this.lead.view);
    chainStepFx(sim.view, this.stepFx);

    const ev = sim.events;
    this.offs.push(
      ev.on('trade', (e) => this.onTrade(e)),
      ev.on('playerDied', (e) => this.onPlayerDied(e)),
      ev.on('playerSwitched', (e) => this.onPlayerSwitched(e)),
      ev.on('gameOver', () => this.onGameOver()),
      ev.on('conversation', (e) => this.onConversation(e)),
      ev.on('action', () => this.interaction.invalidate()),
      ev.on('skip', (e) => { if (e.phase !== 'start') this.interaction.invalidate(); }),
    );
    // the encounter in progress counts as a hostile near: no hurrying, no sleeping
    const prev = sim.hostileNear;
    sim.hostileNear = () => this.hostileEncounter || prev();

    const run = sim.state.run;
    const ext = sim.state.ext[EXT_KEY] as PlayerExt | undefined;
    if (run.phase === 'choosing' && run.pendingSuccession) {
      // loaded in the middle of a succession: the dead character's body lies where it fell
      this.attach(run.pendingSuccession.person, 'load', ext);
      this.markDead();
      this.deadFor = DEAD_FALL_SECONDS + 1; // already on the ground
    } else if (run.phase === 'alive') {
      this.attach(run.playerId, ext && ext.person === run.playerId ? 'load' : 'home', ext);
    }
  }

  /** Takes the position, draw item and registration for a (new) character. */
  private attach(id: PersonId, how: 'home' | 'load' | 'whereabouts', ext?: PlayerExt): void {
    const p = this.sim.state.persons.get(id);
    this.personId = id;
    this.dead = false;
    this.combat()?.reset();
    this.combatPose = null;
    if (this.fighting) { this.fighting.off(); this.fighting = null; }
    this.journey = null;
    this.encounterChoicesCache = [];
    this.hostileEncounter = false;
    this.followId = null;
    this.go = null;
    this.restraintNow = null; this.bindPath = null; this.horseCallT = 0;
    this.drawnWeapon = false; this.autoDrawn = false; this.sheathedInFight = false; this.fightQuiet = 0;
    this.pointer?.leave();
    if (!p) return;
    this.refreshTraits(p);
    const spot = this.spawnSpot(p, how, ext);
    this.avatar = createBody(spot.x, spot.z, spot.yaw, 0, this.traits.endurance);
    placeBody(this.avatar, spot.x, spot.z, spot.yaw, this.zone.nav);
    this.draw = this.makeDraw(p);
    if (how === 'load' && ext && ext.mount && ext.person === id) {
      // riding when the run was saved: take the same horse back if the zone still has it
      const claimed = this.zone.claimAnimal ? this.zone.claimAnimal(ext.mount.animal) : false;
      if (claimed || !this.zone.claimAnimal) this.avatar.mounted = { animal: ext.mount.animal, coat: ext.mount.coat, claimed, ...this.mountTraits(ext.mount.animal) };
    }
    this.syncDraw(1);
    this.zone.attachPlayer(id, this.draw);
    this.interaction.invalidate();
    this.scanT = SCAN_INTERVAL;
    this.persistT = PERSIST_INTERVAL;
    this.persistNow();
    this.zone.resync();
  }

  private spawnSpot(p: Person, how: 'home' | 'load' | 'whereabouts', ext?: PlayerExt): { x: number; z: number; yaw: number } {
    const nav = this.zone.nav;
    if (how === 'load' && ext && ext.person === p.id && Number.isFinite(ext.x) && Number.isFinite(ext.z)) {
      return { x: ext.x, z: ext.z, yaw: Number.isFinite(ext.yaw) ? ext.yaw : 0 };
    }
    let spot: { x: number; z: number; yaw: number } | null = null;
    if (how === 'whereabouts') {
      const w = this.zone.whereabouts(p.id);
      if (!w.indoors) spot = { x: w.x, z: w.z, yaw: 0 };
      else if (w.building >= 0) spot = nav.doorOf(w.building) ?? null;
    }
    spot ??= this.homeDoor(p);
    if (!spot) {
      const s = this.world.settlements.find((x) => x.id === p.settlement) ?? this.world.settlements[0];
      spot = { x: s ? s.x : this.world.size / 2, z: s ? s.z + 6 : this.world.size / 2, yaw: 0 };
    }
    if (!nav.walkable(spot.x, spot.z) && nav.nearestWalkable(spot.x, spot.z, 40, this.walkOut)) {
      spot = { x: this.walkOut.x, z: this.walkOut.z, yaw: spot.yaw };
    }
    return spot;
  }

  private homeDoor(p: Person): { x: number; z: number; yaw: number } | null {
    const st = this.sim.state;
    const hh = st.households.get(p.household);
    const b = hh ? st.buildings.get(hh.home) : undefined;
    if (!b) return null;
    return this.zone.nav.doorOf(b.id) ?? doorPoint(b, 1.6);
  }

  private providerHost(): ProviderHost {
    return {
      sim: this.sim,
      zone: this.zone,
      personId: () => this.personId,
      alive: () => !this.dead,
      isMounted: () => this.avatar.mounted !== null,
      isSitting: () => this.avatar.sitting,
      following: () => this.followId,
      home: () => {
        const p = this.person();
        const hh = p ? this.sim.state.households.get(p.household) : undefined;
        if (!hh || hh.home < 0) return null;
        const door = this.zone.nav.doorOf(hh.home);
        const b = this.sim.state.buildings.get(hh.home);
        const at = door ?? (b ? doorPoint(b, 1.6) : null);
        return { id: hh.home, distance: at ? dist(this.avatar.x, this.avatar.z, at.x, at.z) : Infinity };
      },
      ownsHorse: (id) => this.ownsHorse(id),
      mountAnimal: (id) => this.mountAnimal(id),
      liveryHire: (id) => this.liveryHire(id),
      hireHorse: (id) => this.hireHorse(id),
      dismount: () => this.dismountNow(),
      sit: (on) => this.sitNow(on),
      follow: (id) => this.followNow(id),
      encounterChoices: () => this.encounterChoicesCache,
      resolveEncounter: (id) => this.resolveEncounter(id),
    };
  }

  // ===========================================================================================
  // PlayerApi
  // ===========================================================================================

  setInput(input: InputState): void {
    const i = this.input;
    i.forward = input.forward; i.right = input.right; i.cameraYaw = input.cameraYaw;
    i.sprint = input.sprint; i.walk = input.walk; i.interactHeld = input.interactHeld;
    i.attack = input.attack; i.block = input.block; i.aim = input.aim ?? null; i.faceCamera = input.faceCamera;
    i.turn = input.turn;
    let hit = input.attack, ward = input.block;
    const w = this.wield;
    if (w) {
      // no blow and no guard with a blade that is not in the hand yet: one asked for comes as soon as it is
      if (w.out && hit) w.queued = 1;
      hit = ward = false;
    } else if (this.lateBlow > 0) { if (!hit) hit = this.lateBlow === 2; this.lateBlow = this.lateBlow === 2 ? 1 : 0; }
    this.combat()?.input(hit, ward, input.aim ?? null, input.cameraYaw, { forward: input.forward, right: input.right });
    if (input.interact) this.edgeInteract = true;
    if (input.mount) this.edgeMount = true;
    if (input.dodge) this.edgeDodge = true;
    if (input.cancel) this.edgeCancel = true;
    if (input.weapon) this.edgeWeapon = true;
    // hero pass: the class skills go to the fight (Q only with steel out or in a fight, where it has nothing to cancel)
    if (input.skill && this.sim.services.hero?.active() && (this.drawnWeapon || input.skill === 2 || this.sim.services.combat?.isFighting(this.sim.state.run.playerId))) {
      this.combat()?.ability?.(input.skill);
    }
  }

  /** A blow asked for while the blade was still coming out: pressed for one frame, let go the next. */
  private lateBlow: 0 | 1 | 2 = 0;

  hud(): PlayerHud | null {
    const p = this.person();
    if (this.dead || !p) return null;
    const h = this.hudObj;
    const b = this.avatar;
    const trained = p.trained;
    const maxHp = maxHpOf(p);
    h.personId = p.id;
    h.name = fullName(p);
    h.age = Math.floor(this.traits.age);
    h.maxHp = maxHp;
    h.hp = Math.round(clamp(p.health.hp, 0, 1) * maxHp);
    h.stamina = Math.round(b.stamina.value);
    h.maxStamina = b.stamina.max;
    h.hunger = p.needs.hunger; h.rest = p.needs.rest; h.warmth = p.needs.warmth; h.mood = p.needs.mood; h.thirst = p.needs.thirst ?? 1;
    h.mountTry = this.mountTry ? { p: mountProgress(this.mountTry), lo: this.mountTry.lo, hi: this.mountTry.hi } : null;
    h.money = p.money;
    h.carried = Math.round(this.traits.weight * 10) / 10;
    h.capacity = this.traits.capacity;
    h.mounted = b.mounted !== null;
    // no "Talk" prompts in the middle of a fight
    const brawling = this.combatPose !== null && this.combatPose.engaged && (this.combat() ? this.sim.services.combat?.fightOf?.(this.personId) : 0);
    h.prompt = this.journey?.encounter || !this.interaction.hasPrompt || brawling ? null : this.interaction.prompt;
    const a = this.sim.actions.active(this.personId);
    if (a && a.option.seconds > 0) {
      const ha = this.hudAction;
      ha.label = a.option.label; ha.progress = a.progress; ha.seconds = a.option.seconds; ha.id = a.option.id;
      // a bout with visible steps says which one it is in (the action bar's label and the sound cue follow it)
      const cur = stepAt(a.option.steps, a.progress);
      if (cur) {
        const hs = this.hudStep;
        hs.index = cur.index; hs.count = a.option.steps!.length; hs.label = cur.step.label; hs.sfx = cur.step.sfx;
        ha.step = hs;
      } else ha.step = undefined;
      // the work mini-game reads which bout it is and how the body moves in it (the step's animation, else the bout's)
      ha.anim = cur?.step.anim ?? a.option.anim ?? '';
      h.action = ha;
    } else h.action = null;
    h.travel = this.journey ? this.journey.state : null;
    h.danger = this.dangerNear;
    h.exhausted = b.stamina.exhausted;
    h.breath = b.swim ? b.swim.air : undefined;
    h.speed = b.speed;
    h.gait = b.sitting ? 'sit' : b.gait;
    h.following = this.followId ? this.nameOf(this.followId) : null;
    h.combat = this.combat() ? this.hudCombat : undefined;
    h.drawn = this.drawnWeapon;
    h.going = this.go ? this.goHud(this.go) : null;
    h.restraint = this.restraintNow;
    if (this.horseCallT > 0) { this.horseHud.eta = Math.max(0, Math.round(this.horseCallEta)); h.horseCall = this.horseHud; } else h.horseCall = null;
    return h;
  }

  /** Refreshes the fighting state for the HUD from the pose the combat module last asked of the body (every sub-step, so no blow is missed). */
  private combatHud(): PlayerCombatHud {
    const c = this.hudCombat;
    const cp = this.combatPose;
    const a = cp?.anim ?? null;
    let state: PlayerCombatHud['state'] = 'ready';
    if (this.avatar.dodgeT > 0) state = 'roll';
    else if (a === null) state = 'ready';
    else if (a.startsWith('attack_') || a === 'ride_charge') state = 'attack';
    else if (a === 'block') state = 'guard';
    else if (a === 'draw_bow') state = 'draw';
    else if (a === 'aim_bow' || a === 'aim_crossbow') state = 'aim';
    else if (a === 'shoot_bow' || a === 'shoot_crossbow') state = 'shoot';
    else if (a === 'reload_crossbow') state = 'reload';
    else if (a === 'hit') state = 'hit';
    else if (a === 'stagger') state = 'stagger';
    else if (a === 'fall' || a === 'dead') state = 'down';
    if ((state === 'hit' || state === 'stagger' || state === 'down') && c.state !== state && c.state !== 'stagger' && c.state !== 'down') c.hitSeq++;
    c.state = state;
    c.engaged = cp?.engaged ?? false;
    c.guardLine = cp?.guardLine ?? null;
    c.threat = cp?.threat ?? null;
    c.riposte = cp?.riposte ?? 0;
    c.breath = cp?.breath ?? 1;
    c.combo = cp?.combo ?? 0;
    c.shield = cp?.shield ?? null;
    c.foeShield = cp?.foeShield ?? null;
    c.move = cp?.move ?? null;
    c.next = cp?.next ?? null;
    c.power = cp?.power ?? 1;
    const main = cp?.mainHand ?? null;
    c.ranged = state === 'draw' || state === 'aim' || state === 'shoot' || state === 'reload' || main === 'longbow' || main === 'shortbow' || main === 'crossbow';
    return c;
  }

  target(): InteractCandidate | null { return this.dead || this.journey?.encounter ? null : this.interaction.target; }

  options(): ActionOption[] {
    if (this.dead) return [];
    const pid = this.personId;
    if (this.encounterChoicesCache.length > 0) {
      return this.sim.actions.list(pid, { kind: 'self' }).filter((o) => o.provider === PROVIDER_ID && o.id.startsWith('encounter.'));
    }
    const t = this.interaction.target;
    return this.sim.actions.list(pid, t ? t.target : { kind: 'self' });
  }

  // ---- civilization pass: bound, and the horse that is called ----

  /**
   * Binds the body (or frees it with null): captivity and the escort. While bound the keys do not move the body; it is led behind a
   * person at their pace, held at a spot, or walked to a point; it cannot work, fight, ride or travel, only speak. The law module
   * sets it (src/sim/law) and clears it; the restraint is not saved (the law restores it on load).
   */
  restrain(r: Restraint | null): void {
    this.restraintNow = r;
    this.bindPath = null; this.bindRepath = 0;
    if (!r) { this.interaction.invalidate(); return; }
    const b = this.avatar;
    this.sim.actions.cancel(this.personId, 'cancelled');
    this.go = null; this.followId = null; this.faceYaw = null; this.drawnWeapon = false; this.autoDrawn = false; b.sitting = false;
    this.pointer?.leave();
    // dragged from the saddle
    const m = b.mounted;
    if (m) {
      if (m.animal >= 0) this.zone.releaseAnimal?.(m.animal, b.x, b.z, b.yaw);
      b.mounted = null; b.lock = null; b.speed = 0;
    }
    if (r.kind === 'held') placeBody(b, r.x, r.z, b.yaw, this.zone.nav);
    this.interaction.invalidate();
    this.syncDraw(1);
  }

  restraint(): Restraint | null { return this.restraintNow; }

  callHorse(): Result {
    const p = this.person();
    if (this.dead || !p) return { ok: false, reason: 'You cannot call now.' };
    if (this.restraintNow) return { ok: false, reason: 'You are bound.' };
    if (this.avatar.mounted) return { ok: false, reason: 'You are in the saddle already.' };
    if (this.journey) return { ok: false, reason: 'Not on the road.' };
    const near = this.nearestOwnedHorse();
    if (near !== null) return { ok: false, reason: 'Your horse is by you: press F.' };
    if (!this.zone.callHorse) return { ok: false, reason: 'There is no calling a horse here.' };
    const not = this.sim.services.hero?.noHorse?.();
    if (not) { this.notify('warn', not); return { ok: false, reason: not }; }
    const r = this.zone.callHorse(this.personId);
    if (!r.ok) {
      this.notify('warn', r.reason ?? 'Nothing answers your whistle.');
      return { ok: false, reason: r.reason };
    }
    this.horseCallEta = r.eta ?? 0;
    this.horseCallT = (r.eta ?? 0) + 6;
    this.notify('info', r.eta && r.eta > 8 ? `You whistle: your horse is coming (about ${r.eta} s).` : 'You whistle: your horse comes at a trot.');
    return { ok: true };
  }

  private onTrade(e: SimEvents['trade']): void {
    if (e.buyer !== this.personId || !e.item.startsWith('horse')) return;
    // a horse bought is the household's (the economy keeps animals in its stores): ready to be called
    this.notify('info', 'The horse is your household\'s now. Press X to whistle for it, F beside it to mount.');
  }

  perform(option: ActionOption): ActionOutcome {
    if (this.dead) return { ok: false, message: 'You cannot do that now.' };
    if (this.avatar.swim && (option.seconds > 0 || option.category === 'rest')) return { ok: false, message: 'Not in the water.' };
    if (this.restraintNow && option.category !== 'talk' && option.category !== 'social' && option.category !== 'rest') return { ok: false, message: 'You are bound.' };
    if (this.encounterChoicesCache.length > 0 && !(option.provider === PROVIDER_ID && option.id.startsWith('encounter.'))) {
      return { ok: false, message: 'Settle things on the road first.' };
    }
    const problem = this.rangeProblem(option);
    if (problem) return { ok: false, message: problem };
    if (option.seconds > 0 || option.target.kind === 'person') this.faceTarget(option.target);
    if (option.id !== 'stand' && option.id !== 'sit' && option.provider !== 'seats') this.avatar.sitting = false;
    return this.sim.actions.start(this.personId, option);
  }

  cancelAction(): void { this.sim.actions.cancel(this.personId, 'cancelled'); }

  talkTo(person: PersonId): Result {
    if (this.dead) return { ok: false, reason: 'You cannot speak now.' };
    if (person === this.personId) return { ok: false, reason: 'You talk to yourself.' };
    const agent = this.zone.agent(person);
    if (!agent) return { ok: false, reason: 'They are not close enough to speak to.' };
    if (dist(this.avatar.x, this.avatar.z, agent.x, agent.z) > CONVERSATION_RANGE) return { ok: false, reason: 'Too far away to speak.' };
    const target: TargetRef = { kind: 'person', id: person };
    const talk = this.sim.actions.list(this.personId, target).find((o) => o.category === 'talk' && (/^talk/i.test(o.label) || /talk/i.test(o.id)));
    if (talk) {
      if (!talk.enabled) return { ok: false, reason: talk.reason ?? 'They will not speak to you now.' };
      this.faceTarget(target);
      const r = this.sim.actions.start(this.personId, talk);
      return r.ok ? { ok: true } : { ok: false, reason: r.message };
    }
    // no Talk action registered (the social module is missing): open the conversation directly
    const conv = this.social.start(this.personId, person);
    if ('lines' in conv) {
      this.faceTarget(target);
      this.sim.events.emit('ui', { panel: 'dialogue', conversation: conv.id });
      return { ok: true };
    }
    return conv;
  }

  pointerMove(x: number, y: number): void { this.pointer?.move(x, y); }
  drawToStrike(): void {
    if (this.avatar.swim) { if (!this.sim.clock.paused) this.sim.services.wilds?.waters?.strike(); return; }
    if (this.drawnWeapon || this.sim.clock.paused || this.avatar.lock || this.encounterChoicesCache.length > 0) return;
    const a = this.sim.actions.active(this.personId);
    if (a && a.option.seconds > 0) return;
    this.setDrawn(true, true);
    if (this.drawnWeapon) this.autoDrawn = true;
  }
  pointerLeave(): void { this.pointer?.leave(); }
  hover(): HoverInfo | null { return this.pointer ? this.pointer.hover() : null; }

  // ---- map travel ----

  travelTo(settlement: number): Result {
    const p = this.person();
    if (this.dead || !p) return { ok: false, reason: 'You cannot travel now.' };
    if (p.flags.captive || this.restraintNow) return { ok: false, reason: 'You are a prisoner; your ransom must be paid first.' };
    if (this.avatar.lock) return { ok: false, reason: 'Wait a moment.' };
    if (this.sim.services.below?.inside()) return { ok: false, reason: 'Not from down here. Get up into the air first.' };
    // an encounter is open: asking to go on (or elsewhere) settles it the way a traveller would — pressing on
    // runs past the outlaws or pays the patrol, going elsewhere gets away from them
    const open = this.journey?.encounter;
    if (open && this.journey) {
      const onwards = settlement === this.journey.state.to;
      const choice = onwards ? pressOnChoice(open.kind, this.encounterChoicesCache) : escapeChoice(open.kind, this.encounterChoicesCache);
      if (!choice) return { ok: false, reason: 'There is no getting past this by walking on.' };
      this.resolveEncounter(choice, { say: true });
      if (onwards) return this.journey ? { ok: true } : { ok: false, reason: 'The way is barred.' };
    }
    const dest = this.world.settlements.find((s) => s.id === settlement);
    if (!dest) return { ok: false, reason: 'You do not know the way.' };
    // inside the settlement is "there": the map is for going somewhere
    if (dist(this.avatar.x, this.avatar.z, dest.x, dest.z) < Math.max(40, dest.radius * 0.8)) return { ok: false, reason: 'You are already there.' };
    const plan = planRoute(this.world, { x: this.avatar.x, z: this.avatar.z }, settlement);
    if (!plan) return { ok: false, reason: 'You are already there.' };
    const sim = this.sim;
    const speedBefore = this.journey && this.journey.state.phase !== 'arrived' ? this.journey.speedBefore : sim.clock.speed;
    if (sim.clock.paused) sim.dispatch({ type: 'resume' });
    const r = sim.dispatch({ type: 'setSpeed', speed: 8 });
    if (!r.ok) return { ok: false, reason: speedRefusal(r.reason) };
    sim.actions.cancel(this.personId, 'cancelled');
    this.avatar.sitting = false;
    this.followId = null;
    this.go = null;
    this.drawnWeapon = false; this.autoDrawn = false;
    this.pointer?.leave();
    this.interaction.clear(this.zone);
    const from = this.world.nearestSettlement(this.avatar.x, this.avatar.z).id;
    const j = new Journey(plan, from, settlement);
    j.speedBefore = speedBefore;
    this.journey = j;
    this.pendingAltitude = j.pendingAltitude;
    sim.events.emit('travel', { phase: 'start', to: settlement });
    return { ok: true };
  }

  cancelTravel(): void {
    const j = this.journey;
    if (!j) return;
    if (j.state.phase === 'arrived') { this.journey = null; return; }
    // stopping with hostile men or wolves in front of you means turning and running: it may cost you
    const open = j.encounter;
    if (open && open.hostile) {
      const choice = escapeChoice(open.kind, this.encounterChoicesCache);
      if (choice) { this.resolveEncounter(choice, { say: true, end: true }); return; }
    }
    this.stopJourney('cancel');
  }

  travel(): TravelState | null { return this.journey ? this.journey.state : null; }

  breakAway(): void { this.off = 3; if (this.drawnWeapon) { this.drawnWeapon = false; this.autoDrawn = false; } }

  pace(): { mounted: boolean; speed: number } { return { mounted: this.avatar.mounted !== null, speed: this.avatar.speed }; }

  /** Takes hold of the ladder at hand and goes up it (or down, from its head) without a key held. */
  climb(): boolean {
    const b = this.avatar, r = b.mounted || b.onWalk || b.swim ? null : this.zone.nav.rungNear?.(b.x, b.z, b.y, 1.6);
    if (!r) return false;
    this.go = null;
    takeRung(b, r, r.atFoot ? 1 : -1);
    return true;
  }

  body(): { x: number; y: number; z: number; yaw: number; walk?: boolean; climbing?: boolean; swim?: SwimState | null; sitting?: boolean } | null {
    return this.dead ? null : this.bodyView;
  }

  placeAt(x: number, z: number, yaw?: number, walkY?: number): void {
    const b = this.avatar;
    placeBody(b, x, z, yaw ?? b.yaw, this.zone.nav, walkY);
    this.rung = null;
    this.sim.actions.cancel(this.personId, 'cancelled');
    this.followId = null;
    this.syncDraw(1);
    this.zone.resync();
    this.scanT = SCAN_INTERVAL;
    this.persistNow();
  }

  chooseEncounter(choiceId: string): ActionOutcome {
    const opt = this.options().find((o) => o.id === `encounter.${choiceId}`);
    return opt ? this.perform(opt) : { ok: false, message: 'That is not an option now.' };
  }

  mountHorse(): Result {
    if (this.avatar.mounted) return { ok: false, reason: 'You are already mounted.' };
    const best = this.nearestOwnedHorse();
    if (!best) return { ok: false, reason: 'There is no horse of yours close by.' };
    const r = this.mountAnimal(best);
    return r.ok ? { ok: true } : { ok: false, reason: r.message };
  }

  dismount(): Result {
    const r = this.dismountNow();
    return r.ok ? { ok: true } : { ok: false, reason: r.message };
  }

  mounted(): boolean { return this.avatar.mounted !== null; }

  persist(): void { this.persistNow(true); }

  mapFocus(): { x: number; z: number; altitude?: number } | null {
    const f = this.mapFocusObj;
    const fx = this.switchFx;
    if (fx) {
      const t = clamp(fx.t / SWITCH_MAP, 0, 1);
      const e = t * t * (3 - 2 * t);
      f.x = fx.fromX + (fx.toX - fx.fromX) * e;
      f.z = fx.fromZ + (fx.toZ - fx.fromZ) * e;
      f.altitude = undefined;
      return f;
    }
    if (this.journey && this.journey.state.phase === 'travelling') {
      f.x = this.draw.x; f.z = this.draw.z;
      f.altitude = this.pendingAltitude ?? undefined;
      this.pendingAltitude = null;
      return f;
    }
    return null;
  }

  // ===========================================================================================
  // The sub-step (20 Hz × speed)
  // ===========================================================================================

  private step(dt: number): void {
    this.steps++;
    this.stepsSinceFrame++;
    this.simTime += dt;
    const p = this.person();
    if (this.dead || !p || p.death) return;
    const b = this.avatar;

    // ---- latched key edges ----
    const eInteract = this.edgeInteract, eMount = this.edgeMount, eDodge = this.edgeDodge, eCancel = this.edgeCancel, eWeapon = this.edgeWeapon;
    this.edgeInteract = this.edgeMount = this.edgeDodge = this.edgeCancel = this.edgeWeapon = false;

    this.traitT += dt;
    if (this.traitT >= TRAIT_INTERVAL) { this.traitT = 0; this.refreshTraits(p); }

    // ---- on the road ----
    const j = this.journey;
    if (j) {
      if (j.state.phase === 'arrived') {
        j.arrivedFor += dt;
        if (j.arrivedFor > ARRIVED_SECONDS) this.journey = null;
      } else if (j.state.phase === 'travelling') {
        this.stepJourney(j, dt);
        return;
      }
    }

    const pending = this.journey?.encounter != null;
    const conv = this.social.current();
    let talking = conv !== null && !conv.ended && conv.actor === this.personId;
    const input = this.input;
    // a fight has come upon him: whatever was being said, his hands are his own again
    const embattled = !!this.sim.services.combat?.isFighting(this.personId);
    if (talking && embattled) { this.social.end(conv!.id); talking = false; }
    if (embattled) {
      // the blood is up: he forgets how tired he is
      if (this.battle < 1) { const s = b.stamina; if (this.battle <= 0) s.value = Math.min(s.max, s.value + s.max * 0.35); this.battle = 1; this.refreshTraits(p); }
    } else if (this.battle > 0) {
      const was = this.battle;
      this.battle = Math.max(0, this.battle - dt / BATTLE_FADES);
      // and when it has gone out of him he feels the day, and the fight on top of it
      if (was === 1) { p.needs.rest = Math.max(0, p.needs.rest - 0.05); if (p.needs.rest < 0.35) this.notify('info', 'The fight goes out of you, and you feel how tired you are.'); }
    }
    const rs = this.restraintNow;
    // bound, the keys do not move the body (the restraint does)
    const wantsMove = rs ? false : Math.hypot(input.forward, input.right) > 0.2;

    if (this.horseCallT > 0) { this.horseCallT -= dt; this.horseCallEta = Math.max(0, this.horseCallEta - dt); }

    // ---- the weapon (G; a fight draws it by itself) and the click-to-act walk, which any key of the player's ends ----
    this.stepWeapon(rs ? false : eWeapon, dt);
    if (this.go && (wantsMove || eInteract || eCancel || eMount || eDodge || talking || pending || this.drawnWeapon)) this.go = null;

    // ---- the action in progress ----
    let active = this.sim.actions.active(this.personId);
    if (active && !pending) {
      if (eCancel) this.sim.actions.cancel(this.personId, 'cancelled');
      else if ((active.option.along ? eDodge || (!rs && input.forward < -0.2) : wantsMove || eDodge) && active.option.seconds > 0) this.sim.actions.cancel(this.personId, 'moved');
      // a blow or a guard ends a job (the ram's beam, a bandage): the buttons are never dead with steel out
      else if (embattled && this.drawnWeapon && active.option.seconds > 0 && active.option.id !== 'climb' && (input.attack || input.block)) this.sim.actions.cancel(this.personId, 'moved');
      else if (this.outOfReach(active)) this.sim.actions.cancel(this.personId, 'moved');
    }
    // ---- the swing into the saddle (F again in the gold band), timed in real seconds at any speed ----
    let mountUsed = false;
    if (this.mountSteady > 0) { this.mountSteady -= dt / this.lockScale(); if (this.mountSteady <= 0) this.mountMisses = 0; }
    const mt = this.mountTry;
    if (mt) {
      if (wantsMove || eCancel || pending || talking || b.mounted || rs) this.mountTry = null;
      else if (eMount) {
        mountUsed = true;
        this.mountTry = null;
        const j = judgeMount(mt);
        if (j === 'good') {
          const r = this.swingUp(mt.animal);
          if (r.message) this.notify(r.ok ? 'info' : 'warn', r.message);
        } else this.missMount(j);
      } else if (stepMountTry(mt, dt / this.lockScale())) { this.mountTry = null; this.missMount('late'); }
    }
    if (!pending && !talking) {
      if (eInteract) this.tapInteract();
      if (eMount && !mountUsed) this.toggleMount();
    } else if (pending && eInteract) {
      // face the standoff: the wheel lists what can be done (tap or hold E)
      this.sim.events.emit('ui', { panel: 'actions' });
    }
    active = this.sim.actions.active(this.personId);
    const working = active !== null && active.option.seconds > 0;
    if (working && this.go) this.go = null;
    this.stepWork(active, working, dt);

    // ---- the body ----
    const wasLocked = b.lock;
    let combatPose = this.stepCombat(p, working, talking || pending || b.swim !== null, dt);
    if (b.swim) combatPose = this.combatPose = null; // (there is no fence in the water: sim/wilds/waters.ts has its own)
    const frozen = working || talking || pending || this.mountTry !== null || (combatPose !== null && combatPose.moveScale <= 0.001) || rs?.kind === 'held' || rs?.kind === 'carried';
    let driver: InputState = input;
    if (rs) driver = this.restraintDriver(rs, dt);
    else if (combatPose !== null && combatPose.noSprint && input.sprint) { driver = this.combatInput; Object.assign(driver, input); driver.sprint = false; }
    if (rs) { /* the restraint moves the body */ } else if (this.followId !== null && !frozen) {
      if (wantsMove) this.followId = null;
      else driver = this.followDriver(dt) ?? input;
    } else if (this.toSide) {
      if (wantsMove || eCancel || frozen || b.mounted || b.lock) this.toSide = null;
      else driver = this.sideDriver(dt) ?? input;
    } else if (this.go && !frozen) driver = this.goDriver(dt) ?? input;
    const env: BodyEnv = {
      nav: this.zone.nav, traits: this.traits, frozen, effort: working && active ? workEffort(active.option.anim) : 0,
      dodge: (eDodge || !!this.combat()?.dodgeWaits?.()) && !frozen && !rs,
    };
    // Space: with a foe before him and his feet under him a quick step, else (and always at a run, or in the saddle) a jump
    const jumps = eDodge && !frozen && !rs && (b.mounted !== null || combatPose === null || !combatPose.engaged || input.sprint);
    if (jumps) { env.jump = true; env.dodge = false; }
    if (this.tentsNear.length || this.poles) env.cloth = this.clothStop;
    if (this.zone.firm) env.firm = this.firmStop;
    if (combatPose !== null) {
      env.speedScale = combatPose.moveScale;
      env.effort = Math.max(env.effort, combatPose.effort);
      if (combatPose.faceYaw !== null) env.faceTo = combatPose.faceYaw; // (with the bow bent too: the feet step round, the body keeps to its mark)
      const go = combatPose.lunge ?? 0;
      env.driveX = (combatPose.pushX ?? 0) + Math.sin(b.yaw) * go; env.driveZ = (combatPose.pushZ ?? 0) + Math.cos(b.yaw) * go;
      // the roll costs breath in the body; the combat port only says whether this is the moment for one
      if (env.dodge && !jumps && !(this.combat()?.dodge() ?? true)) env.dodge = false;
      if (combatPose.staminaCost > 0) b.stamina.value = Math.max(0, b.stamina.value - combatPose.staminaCost);
    }
    if (this.faceYaw !== null && frozen) {
      b.yaw = turnToward(b.yaw, this.faceYaw, 12, dt);
      if (Math.abs(angleDiff(b.yaw, this.faceYaw)) < 0.02) this.faceYaw = null;
    } else if (!frozen) this.faceYaw = null;
    const swam = b.swim !== null;
    // in irons he walks and trots, and that is all
    if (this.sim.state.persons.get(this.personId)?.flags.fettered && driver.sprint) { if (driver !== this.combatInput) { Object.assign(this.combatInput, driver); driver = this.combatInput; } driver.sprint = false; }
    stepBody(b, driver, env, dt);
    if (rs?.kind === 'carried') {
      const at = rs.at();
      if (at) { b.x = at.x; b.y = at.y; b.z = at.z; b.yaw = at.yaw; b.vx = b.vz = 0; b.speed = 0; b.onWalk = false; b.air = null; b.fell = 0; }
    }
    this.stepWater(b, swam, dt);
    this.atStilts(b, working, dt);
    this.onRungs(b, working ? active : null, dt);
    if (b.fell > 0) this.fallFromWalk(b.fell);
    if (b.blocked && !b.mounted && b.baseSpeed > 0.3) this.bumpDoor(b);
    if (combatPose !== null) {
      if (combatPose.faceYaw !== null && !b.mounted && b.dodgeT <= 0) b.yaw = turnToward(b.yaw, combatPose.faceYaw, 15, dt);
      if (combatPose.unhorse && b.mounted) this.throwRider(combatPose.horseDown === true);
    }
    if (wasLocked && !b.lock && wasLocked.kind === 'dismount') this.finishDismount();
    if (b.mounted && b.odometer - this.rideMark > 100) { this.rideMark = b.odometer; gainSkill(this.sim, p, 'riding', 2); }

    // ---- what is in front ----
    this.scanT += dt;
    if (this.scanT >= SCAN_INTERVAL) {
      this.scanT = 0;
      if (pending) this.interaction.clear(this.zone);
      else {
        const marks = this.sim.services.hero?.marks?.();
        const hero = this.sim.services.hero;
        this.interaction.company = hero?.company ? (id) => hero.company!(id) : null;
        this.interaction.wanted = marks?.length ? (id) => marks.some((m) => m.now && m.person === id) : null;
        this.interaction.scan(this.sim.actions, this.zone, this.personId, b.x, b.z, input.faceCamera ? input.cameraYaw : b.yaw, SCAN_INTERVAL); // first person: what is in front is what the camera faces
      }
    }

    this.persistT += dt;
    if (this.persistT >= PERSIST_INTERVAL) { this.persistT = 0; this.persistNow(); }
    this.syncDraw(1);
  }

  // ---------------------------------------------------------------------------------------------
  // Combat (src/combat is the brain: attacks, guards, bows and hurts; this only lends it the body)
  // ---------------------------------------------------------------------------------------------

  private combat(): PlayerCombatPort | undefined { return this.sim.services.combat?.player; }

  /** One sub-step of the combat port; returns the pose it asks for, or null when it asks nothing. */
  private stepCombat(p: Person, working: boolean, held: boolean, dt: number): PlayerCombatPose | null {
    const port = this.combat();
    this.combatPose = null;
    if (!port || this.journey?.state.phase === 'travelling') { this.combatHud(); return null; }
    const b = this.avatar;
    const f = this.cframe;
    f.person = p.id; f.x = b.x; f.y = b.y; f.z = b.z; f.yaw = b.yaw; f.speed = b.speed; f.mounted = b.mounted !== null; f.mountHp = b.mounted?.hp;
    f.air = b.air ? airLeft(b.air, b.y - this.zone.nav.groundY(b.x, b.z)) : 0;
    f.dodgeT = b.dodgeT; f.dodgeDur = b.dodgeDur; f.stamina = b.stamina.value; f.staminaMax = b.stamina.max;
    f.busy = working || held || b.lock !== null || b.sitting;
    f.dt = dt;
    port.step(f, this.cpose);
    const pose = this.cpose;
    if (!pose.engaged && pose.anim === null && pose.moveScale === 1 && pose.staminaCost === 0 && pose.effort === 0 && pose.faceYaw === null && !pose.pushX && !pose.pushZ) { this.combatHud(); return null; }
    this.combatPose = pose;
    this.combatHud();
    return pose;
  }

  /** The horse went down under the rider. */
  private throwRider(down: boolean): void {
    const b = this.avatar;
    const m = b.mounted;
    if (!m) return;
    if (m.animal >= 0) {
      const own = this.zone.animals().find((x) => x.id === m.animal)?.owner === this.person()?.household;
      this.zone.releaseAnimal?.(m.animal, b.x, b.z, b.yaw);
      // she lies where she fell (combat/arena.ts draws her); a horse of his own is led home and mends, a hired one is lost to him
      if (down) { this.zone.dismissAnimal?.(m.animal); if (own) this.sim.services.hero?.hurtHorse?.(); else if (this.hired?.animal === m.animal) this.hired = null; }
    }
    b.mounted = null;
    // over her head and down, the way she was going (the wound and the fall itself are the fight's)
    const v = clamp(b.speed * 0.6, 1.8, 5), yaw = b.yaw;
    b.y += 1.05;
    launch(b, 'thrown', Math.sin(yaw) * v, 2.4, Math.cos(yaw) * v);
    this.interaction.invalidate();
  }

  /**
   * A ladder (docs/INTERIORS.md §Ladders): while its action lasts the body goes from one end of it to the other, hand over hand. Broken
   * off half-way (a step back, a blow), he slides down it to the ground. Walking up to the foot of one and on starts the climb.
   */
  private onRungs(b: BodyState, active: ActiveAction | null, dt: number): void {
    const l = active?.option.along;
    if (l && active) {
      const k = clamp(active.progress, 0, 1);
      b.onWalk = false;
      b.x = l.x0 + (l.x1 - l.x0) * k; b.z = l.z0 + (l.z1 - l.z0) * k; b.y = l.y0 + (l.y1 - l.y0) * k;
      b.fell = 0; b.speed = 0;
      b.yaw = turnToward(b.yaw, l.yaw, 12, dt);
      this.faceYaw = null;
      const up = l.y1 > l.y0;
      this.rung = { x: up ? l.x0 : l.x1, z: up ? l.z0 : l.z1, y: b.y };
      this.rungWait = 0;
      return;
    }
    const s = this.rung;
    if (s) {
      // (the action's end sets him down on the walk or the ground itself; anything else is a slide to the foot)
      const g = this.zone.nav.groundY(s.x, s.z);
      s.y -= SLIDE_SPEED * dt;
      if (b.onWalk || s.y <= g || Math.hypot(b.x - s.x, b.z - s.z) > 4) this.rung = null;
      else { b.y = s.y; b.speed = 0; return; }
    }
    // walking on into the foot of a ladder climbs it
    const i = this.input;
    if (active || b.mounted || b.onWalk || b.sitting || i.forward < 0.5 || !this.zone.nav.ladderFoot || this.drawnWeapon) { this.rungWait = 0; return; }
    const face = this.zone.nav.ladderFoot(b.x, b.z, 0.95);
    if (face === null || Math.abs(angleDiff(b.yaw, face)) > 0.6) { this.rungWait = 0; return; }
    this.rungWait += dt;
    if (this.rungWait < 0.15) return;
    this.rungWait = -1;
    const o = this.sim.actions.list(this.personId, { kind: 'self' }).find((q) => q.id === 'up' && q.along && q.enabled);
    if (o) this.perform(o);
  }
  /** The foot of the ladder he is on, and how high he is on it. */
  private rung: { x: number; z: number; y: number } | null = null;
  private rungWait = 0;

  /** In and out of deep water: the weapon goes to its sheath, what is under way is let go, and one who has no breath left drowns by degrees. */
  private stepWater(b: BodyState, swam: boolean, dt: number): void {
    const w = b.swim;
    if (w && !swam) {
      if (this.drawnWeapon) this.setDrawn(false, true);
      this.go = null; this.followId = null; this.rung = null;
      this.sim.actions.cancel(this.personId, 'moved');
      if (!this.toldSwim) { this.toldSwim = true; this.notify('info', 'Space: dive, and come up again. Below, you go where you look.'); }
      if (drag(this.traits.weight, this.traits.capacity) > 0.55) this.notify('warn', 'Your harness drags at you: do not stay long in the water.');
    }
    if (!w) {
      this.drownT = 0;
      if (b.wading) this.splash(b, dt);
      return;
    }
    if (w.choke <= 0) { this.drownT = 0; return; }
    this.drownT += dt;
    if (this.drownT < 1) return;
    this.drownT = 0;
    this.sim.services.combat?.hurt?.(this.personId, 9, 'drowning');
  }
  private toldSwim = false;
  /** Water thrown up by his feet, or her hooves, step by step. */
  private splashM = 0;
  private splash(b: BodyState, dt: number): void {
    const v = Math.hypot(b.vx, b.vz);
    if (v < 0.4) return;
    this.splashM += v * dt;
    if (this.splashM < (b.mounted ? 1.1 : 0.7)) return;
    this.splashM = 0;
    const w = this.zone.nav.waterAt?.(b.x, b.z);
    if (!w || b.y > w.surface) return;
    const fx = (this.zone as unknown as { work?: { queue: { add(kind: string, x: number, y: number, z: number, k: number): void } } }).work?.queue;
    const side = ((this.splashLeft = !this.splashLeft) ? 1 : -1) * (b.mounted ? 0.62 : 0.4), n = b.mounted ? 2 : 1;
    const c = Math.cos(b.yaw), q = Math.sin(b.yaw), k = Math.min(1, 0.3 + v * (b.mounted ? 0.1 : 0.14));
    for (let i = 0; i < n; i++) { const f = b.mounted ? (i ? -0.7 : 0.8) : 0.12; fx?.add('splash', b.x + c * side + q * f, w.surface + 0.05, b.z - q * side + c * f, k); }
    this.sim.events.emit('noise', { sfx: 'splash', x: b.x, z: b.z, gain: b.mounted ? 0.3 : 0.16, reach: 26 });
  }
  private splashLeft = false;
  private drownT = 0;

  /** Ploughing with a team: he walks behind the plough, hands on the stilts, wherever the oxen draw it (a few quick steps to it first). */
  private atStilts(b: BodyState, working: boolean, dt: number): void {
    const s = working ? this.zone.ploughStand?.() ?? null : null;
    this.towed = -1;
    if (!s) return;
    const dx = s.x - b.x, dz = s.z - b.z, d = Math.hypot(dx, dz);
    const step = Math.min(d, (d > 0.35 ? 3.2 : s.speed * 1.6 + 0.4) * dt);
    if (d > 1e-5) { b.x += (dx / d) * step; b.z += (dz / d) * step; }
    b.y = this.zone.nav.groundY(b.x, b.z);
    b.yaw = turnToward(b.yaw, d > 0.8 ? Math.atan2(dx, dz) : s.yaw, 9, dt);
    this.towed = step / dt;
    this.faceYaw = null;
  }
  /** m/s behind the plough just now (−1 = not at one). */
  private towed = -1;

  private outOfReach(a: ActiveAction): boolean {
    const t = a.option.target;
    if (t.kind === 'self' || a.option.range >= 900) return false;
    // the scan keeps the distance to the current target fresh; anything else is looked up
    const cur = this.interaction.target;
    let d: number | null = null;
    if (cur && sameTarget(cur.target, t)) d = cur.distance;
    else {
      const pos = this.positionOf(t);
      if (pos) d = dist(this.avatar.x, this.avatar.z, pos.x, pos.z);
    }
    return d !== null && d > a.option.range * 1.5 + 2;
  }

  // ---------------------------------------------------------------------------------------------
  // Interact, mount, sit, follow
  // ---------------------------------------------------------------------------------------------

  private tapInteract(): void {
    const sim = this.sim;
    if (sim.actions.active(this.personId)) { sim.actions.cancel(this.personId, 'cancelled'); return; }
    const t = this.interaction.target;
    if (!t) return;
    const def = this.interaction.defaultOption;
    if (def) {
      const r = this.perform(def);
      if (!r.ok && r.message) this.notify('warn', r.message);
    } else {
      // (his own horse is mounted with its own key: E says nothing to it)
      const o = this.interaction.options.find((q) => !grave(q) && !OWN_KEY[q.id]);
      if (!o) return;
      this.notify('warn', o.reason ?? 'You cannot do that now.');
    }
  }

  private toggleMount(): void {
    if (this.avatar.mounted) {
      const r = this.dismountNow();
      if (r.message) this.notify(r.ok ? 'info' : 'warn', r.message);
      return;
    }
    if (this.restraintNow || this.sim.state.persons.get(this.personId)?.flags.chained) { this.notify('warn', 'Not in irons.'); return; }
    // (a hero walks the few steps over to her: she grazes about)
    const best = this.nearestOwnedHorse(this.sim.state.run.hero ? WALK_TO_HORSE : MOUNT_RANGE);
    if (best === null) { this.notify('info', 'None of your horses is close by. Press X to whistle for one.'); return; }
    const r = this.mountAnimal(best);
    if (r.message) this.notify(r.ok ? 'info' : 'warn', r.message);
  }

  /**
   * May the player ride this horse? Their household's (bought at a market, bred, inherited), or their lord's if they serve him: the horse
   * of a lord's, a royal, a garrison's or a service household of the House they belong to (a knight of the castle rides the castle's horse).
   */
  private ownsHorse(animalId: number): { owned: boolean; reason?: string } {
    const a = this.zone.animals().find((x) => x.id === animalId);
    const p = this.person();
    if (!a || a.kind !== 'horse') return { owned: false, reason: 'That is not a horse.' };
    // a livery horse is yours while the hire runs (the one you sit on stays yours until you get down)
    if (a.livery) {
      if (this.hired && this.hired.animal === a.id && (this.sim.absDay < this.hired.until || this.avatar.mounted?.animal === a.id)) return { owned: true };
      return { owned: false, reason: this.hired && this.hired.animal === a.id ? 'Your hire of her has run out: hire her again.' : 'A livery horse: hire her first.' };
    }
    if (a.wild || a.owner === 0) return { owned: false, reason: 'Somebody rode her here, and she waits for him.' };
    if (!p) return { owned: false, reason: 'That horse is not your household\'s.' };
    if (a.owner === p.household) {
      const not = this.sim.services.hero?.noHorse?.();
      return not ? { owned: false, reason: not } : { owned: true };
    }
    const hh = this.sim.state.households.get(a.owner);
    if (hh && hh.kind !== 'family' && p.house !== 0 && p.house === (hh.house ?? this.sim.state.persons.get(hh.head)?.house ?? 0) && this.sim.absDay - p.birthDay >= 16 * 12) {
      return { owned: true };
    }
    return { owned: false, reason: hh && hh.kind !== 'family' ? 'That is the lord\'s horse, and you are not in his service.' : 'That horse is not your household\'s.' };
  }

  /** The horse hired from a livery stable (owner's pass, Dec 2026): which, and until which day. Kept for the session. */
  private hired: { animal: number; until: number } | null = null;

  private liveryHire(animalId: number): { price: number; hired: boolean; canPay: boolean } | null {
    const a = this.zone.animals().find((x) => x.id === animalId);
    if (!a || a.kind !== 'horse' || !a.livery) return null;
    const p = this.person();
    const hired = this.ownsHorse(animalId).owned;
    return { price: LIVERY_PRICE, hired, canPay: !!p && p.money >= LIVERY_PRICE };
  }

  /** Pays the stable for a horse: she is yours to ride for LIVERY_DAYS (one hire at a time: a new one gives the last back). */
  private hireHorse(animalId: number): ActionOutcome {
    const a = this.zone.animals().find((x) => x.id === animalId);
    const p = this.person();
    if (!a || !a.livery || !p) return { ok: false, message: 'There is no horse to hire here.' };
    if (this.avatar.mounted) return { ok: false, message: 'Get down first.' };
    if (p.money < LIVERY_PRICE) return { ok: false, message: `Hire costs ${formatMoney(LIVERY_PRICE)}, and your purse is short.` };
    p.money = Math.round((p.money - LIVERY_PRICE) * 100) / 100;
    this.sim.state.touch(p);
    this.hired = { animal: a.id, until: this.sim.absDay + LIVERY_DAYS };
    this.interaction.invalidate();
    return { ok: true, message: `You pay the ostler ${formatMoney(LIVERY_PRICE)}: the horse is yours for two days. Press F beside her${this.sim.state.run.hero ? '' : ', then F again in the gold band,'} to mount.` };
  }

  private nearestOwnedHorse(range = MOUNT_RANGE): number | null {
    let best: number | null = null;
    let bestD = range;
    const mine = this.person()?.household ?? 0;
    for (const a of this.zone.animals()) {
      if (a.kind !== 'horse' || (a as { claimed?: boolean }).claimed || !this.ownsHorse(a.id).owned) continue;
      // (his own before any other that he may ride: the lord's horses stand about the same yard)
      const r = dist(this.avatar.x, this.avatar.z, a.x, a.z);
      if (r >= range) continue;
      const d = a.owner === mine ? r - range : r;
      if (d < bestD) { bestD = d; best = a.id; }
    }
    return best;
  }

  /** Foot in the stirrup: the swing up is played (mountTry.ts). A rider who is already up, bound or busy cannot start one. */
  private mountAnimal(animalId: number): ActionOutcome {
    const b = this.avatar;
    if (this.restraintNow) return { ok: false, message: 'You are bound.' };
    if (b.mounted) return { ok: false, message: 'You are already mounted.' };
    if (b.lock || this.mountTry || this.toSide) return { ok: false, message: 'Wait a moment.' };
    const own = this.ownsHorse(animalId);
    const a = this.zone.animals().find((x) => x.id === animalId);
    if (!own.owned || !a) return { ok: false, message: own.reason ?? 'You cannot ride that.' };
    if (dist(b.x, b.z, a.x, a.z) > (this.sim.state.run.hero ? WALK_TO_HORSE : MOUNT_RANGE)) return { ok: false, message: 'The horse is too far away.' };
    this.sim.actions.cancel(this.personId, 'cancelled');
    this.followId = null;
    b.sitting = false;
    this.faceYaw = yawTo(b.x, b.z, a.x, a.z);
    // a hero swings up at once: one press of F, with nothing to time
    if (this.sim.state.run.hero) {
      const near = dist(b.x, b.z, a.x, a.z) <= MOUNT_RANGE;
      if (near && (this.sim.services.combat?.isFighting(this.personId) || this.nearSide(a).left < 0.55)) return this.swingUp(animalId);
      this.toSide = { animal: animalId, t: near ? 0 : -dist(b.x, b.z, a.x, a.z) / 2.5 };
      return { ok: true };
    }
    this.mountTry = newMountTry(animalId, this.traits.ridingLevel, this.mountMisses, hash01(animalId, ++this.mountTries));
    return { ok: true, message: 'Foot in the stirrup: press F again to swing up as the marker crosses the gold.' };
  }

  /** On his way round to the near side of her, to get up as it is done. */
  private toSide: { animal: number; t: number } | null = null;
  /** Where he has to go next to stand at her left flank (round her head, if he is on the off side), and how far the flank is. */
  private nearSide(a: { x: number; z: number; draw: { yaw: number } }): { x: number; z: number; left: number } {
    const s = Math.sin(a.draw.yaw), c = Math.cos(a.draw.yaw), dx = this.avatar.x - a.x, dz = this.avatar.z - a.z, u = dx * c - dz * s, v = dx * s + dz * c;
    const to = (p: number, q: number): { x: number; z: number; left: number } => ({ x: a.x + p * c + q * s, z: a.z - p * s + q * c, left: Math.hypot(p - u, q - v) + (p === 0.78 ? 0 : 2) });
    if (u > 0.45) return to(0.78, 0.08);
    if (v < 1.75 && u < -0.2) return to(-0.95, 2.05);
    return to(0.95, 2.05);
  }
  private sideDriver(dt: number): InputState | null {
    const q = this.toSide!, a = this.zone.animals().find((x) => x.id === q.animal);
    q.t += dt / this.lockScale();
    if (!a || dist(this.avatar.x, this.avatar.z, a.x, a.z) > WALK_TO_HORSE + 3) { this.toSide = null; return null; }
    const n = this.nearSide(a);
    if (n.left < 0.3 || q.t > 2.6) {
      this.toSide = null;
      const r = this.swingUp(q.animal);
      if (r.message) this.notify(r.ok ? 'info' : 'warn', r.message);
      return null;
    }
    const f = this.bindInput;
    f.right = 0; f.interact = false; f.attack = false; f.block = false; f.sprint = false; f.walk = n.left < 0.8; f.forward = 1;
    f.cameraYaw = yawTo(this.avatar.x, this.avatar.z, n.x, n.z);
    return f;
  }

  /** A swing that missed: breath lost, and the horse is restless until she is steadied (a few quiet seconds). */
  private missMount(j: MountJudgement): void {
    const b = this.avatar;
    b.stamina.value = Math.max(0, b.stamina.value - MOUNT_MISS_STAMINA);
    this.mountMisses = Math.min(3, this.mountMisses + 1);
    this.mountSteady = 4;
    this.notify('warn', mountMissText(j));
  }

  /** The swing landed: the rider is up. */
  private swingUp(animalId: number): ActionOutcome {
    const b = this.avatar;
    if (this.restraintNow) return { ok: false, message: 'You are bound.' };
    if (b.mounted) return { ok: false, message: 'You are already mounted.' };
    const own = this.ownsHorse(animalId);
    const a = this.zone.animals().find((x) => x.id === animalId);
    if (!own.owned || !a) return { ok: false, message: own.reason ?? 'You cannot ride that.' };
    if (dist(b.x, b.z, a.x, a.z) > MOUNT_RANGE) return { ok: false, message: 'The horse is too far away.' };
    this.mountMisses = 0;
    this.mountSteady = 0;
    let claimed = false;
    if (this.zone.claimAnimal) {
      claimed = this.zone.claimAnimal(a.id);
      if (!claimed) return { ok: false, message: 'The horse will not be ridden now.' };
    }
    this.sim.actions.cancel(this.personId, 'cancelled');
    this.followId = null;
    b.sitting = false;
    // the rider steps up on the horse's near side: the body takes the horse's place
    placeBody(b, a.x, a.z, a.draw.yaw, this.zone.nav);
    b.mounted = { animal: a.id, coat: a.draw.coat, claimed, ...this.mountTraits(a.id) };
    b.lock = { kind: 'mount', t: 0, dur: MOUNT_SECONDS * this.lockScale() };
    this.interaction.invalidate();
    return { ok: true, message: 'You swing up into the saddle.' };
  }

  /** What the horse under him is like: his own by its kind (hero/mounts.ts), a livery horse a little slow, any other an ordinary one. */
  private mountTraits(animalId: number): Partial<MountState> {
    const hero = this.sim.services.hero;
    const a = this.zone.animals().find((x) => x.id === animalId);
    if (!hero?.mount || !hero.active() || !a) return {};
    if (a.livery) return { pace: 0.86 };
    const k = a.owner === this.person()?.household ? hero.mount() : null;
    if (!k) return {};
    return { coat: k.coat, pace: k.speed, hp: k.hp, hold: k.hold ?? 1, barding: k.barded ? this.draw?.look.heraldry?.field ?? 0x7a2a22 : undefined, plate: k.armor === 'plate', mail: k.armor === 'mail' };
  }

  /** Mount and dismount clips run in real time, so the lock lasts longer in sim seconds at 3×/8×. */
  private lockScale(): number { return Math.max(1, this.sim.clock.speed); }

  private forceMount(coat = 0x7a5032): void {
    const b = this.avatar;
    if (b.mounted) return;
    b.mounted = { animal: -1, coat, claimed: false };
    b.lock = { kind: 'mount', t: 0, dur: MOUNT_SECONDS * this.lockScale() };
  }

  private dismountNow(): ActionOutcome {
    const b = this.avatar;
    if (!b.mounted) return { ok: false, message: 'You are not mounted.' };
    if (b.lock) return { ok: false, message: 'Wait a moment.' };
    if (b.speed > 4.5) return { ok: false, message: 'Slow down before you dismount.' };
    b.lock = { kind: 'dismount', t: 0, dur: DISMOUNT_SECONDS * this.lockScale() };
    return { ok: true, message: 'You slip down from the saddle.' };
  }

  /** He came down from a height (air.ts): what it does to him by how far it was. */
  private fallFromWalk(height: number): void {
    this.avatar.fell = 0;
    const hurt = fallHurts(height) * (this.avatar.mounted ? 0.5 : 1);
    if (hurt <= 0) return;
    this.sim.services.combat?.harm?.(this.personId, Math.min(0.96, hurt), 'a fall');
    this.notify('danger', hurt > 0.5 ? 'You fall a long way, and something breaks.' : 'You land badly.');
  }

  private finishDismount(): void {
    const b = this.avatar;
    const m = b.mounted;
    if (!m) return;
    const hx = b.x, hz = b.z, hy = b.yaw;
    // the rider ends beside the horse (on its left), the horse stays where it stood
    const side = 0.8;
    const lx = Math.cos(hy) * side, lz = -Math.sin(hy) * side;
    const out = { x: b.x, z: b.z, blocked: false, wading: false };
    this.zone.nav.move(b.x, b.z, lx, lz, 0.35, out);
    b.x = b.px = out.x; b.z = b.pz = out.z;
    b.y = b.py = this.zone.nav.groundY(b.x, b.z);
    b.mounted = null;
    if (m.animal >= 0) this.zone.releaseAnimal?.(m.animal, hx, hz, hy);
    this.interaction.invalidate();
    this.scanT = SCAN_INTERVAL;
  }

  private sitNow(on: boolean): ActionOutcome {
    const b = this.avatar;
    if (!on) { b.sitting = false; return { ok: true }; }
    if (b.mounted) return { ok: false, message: 'You cannot sit on a horse.' };
    this.sim.actions.cancel(this.personId, 'cancelled');
    this.followId = null;
    b.sitting = true;
    b.speed = 0;
    this.seatHeight = this.benchNear() ? 0.45 : 0;
    return { ok: true, message: this.seatHeight > 0 ? 'You sit on a bench.' : 'You sit down.' };
  }

  /** Down on a seat (docs/INTERIORS.md §Sitting): he is set on it, facing the way it faces. */
  sitAt(s: { x: number; y: number; z: number; yaw: number; h: number }): boolean {
    const b = this.avatar;
    if (this.dead || b.mounted || b.lock || b.swim || this.restraintNow) return false;
    this.sim.actions.cancel(this.personId, 'cancelled');
    this.followId = null; this.go = null;
    b.x = b.px = s.x; b.z = b.pz = s.z; b.y = b.py = s.y; b.yaw = b.pyaw = s.yaw;
    b.vx = b.vz = 0; b.speed = 0; b.onWalk = false;
    b.sitting = true;
    this.seatHeight = s.h;
    this.drawnWeapon = false;
    this.cup = 0;
    this.interaction.invalidate(); this.scanT = SCAN_INTERVAL;
    return true;
  }
  /** Seconds the cup before him lasts yet (he drinks from it while he sits). */
  cup = 0;

  private benchNear(): boolean {
    const st = this.sim.state;
    const s = this.world.nearestSettlement(this.avatar.x, this.avatar.z);
    for (const id of s.plots) {
      const b = st.buildings.get(id);
      if (b && BENCH_KINDS.has(b.kind) && dist(this.avatar.x, this.avatar.z, b.x, b.z) < 14) return true;
    }
    return false;
  }

  private followNow(id: PersonId | null): ActionOutcome {
    if (id === null) { this.followId = null; return { ok: true, message: 'You stop following.' }; }
    const a = this.zone.agent(id);
    if (!a) return { ok: false, message: 'They are not here.' };
    this.sim.actions.cancel(this.personId, 'cancelled');
    this.avatar.sitting = false;
    this.followId = id;
    this.followPath = null;
    this.followRepath = 0;
    return { ok: true, message: `You follow ${this.nameOf(id)}.` };
  }

  /**
   * The input of a bound body: nothing for a prisoner held at a spot; walking behind the person who leads him, at his pace (closing up to
   * a pace and a half behind, never passing); walking to the point he is escorted to. Paths are looked for as the other drivers do.
   */
  private restraintDriver(r: Restraint, dt: number): InputState {
    const b = this.avatar;
    const f = this.bindInput;
    f.forward = 0; f.right = 0; f.sprint = false; f.walk = true; f.cameraYaw = b.yaw; f.interact = false; f.attack = false; f.block = false;
    if (r.kind === 'held' || r.kind === 'carried') return f;
    let tx: number, tz: number, stop: number;
    if (r.kind === 'led') {
      const lead = this.zone.agent(r.by);
      if (!lead) return f;               // the captor is out of sight (gone in at a door): he waits for him
      tx = lead.x; tz = lead.z; stop = 1.9;
    } else {
      tx = r.toX; tz = r.toZ; stop = 1.2;
    }
    const d = dist(b.x, b.z, tx, tz);
    if (d <= stop) return f;
    this.bindRepath -= dt;
    let wx = tx, wz = tz;
    if (d > 4.5) {
      if (this.bindRepath <= 0 || !this.bindPath) {
        this.bindRepath = 0.8;
        this.bindPath = this.zone.nav.findPath({ x: b.x, z: b.z }, { x: tx, z: tz }, Math.min(500, d * 1.8 + 40));
        this.bindIndex = 1;
      }
      const path = this.bindPath;
      if (path) {
        while (this.bindIndex < path.length - 1 && dist(b.x, b.z, path[this.bindIndex].x, path[this.bindIndex].z) < 1.2) this.bindIndex++;
        const w = path[Math.min(this.bindIndex, path.length - 1)];
        wx = w.x; wz = w.z;
      }
    } else this.bindPath = null;
    f.forward = 1;
    f.cameraYaw = yawTo(b.x, b.z, wx, wz);
    return f;
  }

  /** The visible steps of a bout: which one it is in (for the action bar and the sound), and what it throws up on entering it. */
  private stepWork(active: ActiveAction | null, working: boolean, dt: number): void {
    if (!working || !active || !active.option.steps) { this.stepOf = null; this.stepIndex = -1; return; }
    const cur = stepAt(active.option.steps, active.progress);
    if (!cur) return;
    const entering = this.stepOf !== active || this.stepIndex !== cur.index;
    if (entering) { this.stepOf = active; this.stepIndex = cur.index; this.stepT = 0; } else this.stepT += dt;
    const b = this.avatar;
    const fx = fxOf(cur.step);
    for (const e of fx) {
      const fire = entering || Math.floor(this.stepT / e.every) !== Math.floor((this.stepT - dt) / e.every);
      if (fire) this.stepFx.add(e.kind, b.x + Math.sin(b.yaw) * 0.9, b.y + e.height, b.z + Math.cos(b.yaw) * 0.9, e.intensity);
    }
  }

  /** Walks after the person being followed: a synthetic input for the body. */
  private followDriver(dt: number): InputState | null {
    const id = this.followId;
    if (id === null) return null;
    const a = this.zone.agent(id);
    const b = this.avatar;
    if (!a) { this.followId = null; this.notify('info', 'You lose sight of them.'); return null; }
    const d = dist(b.x, b.z, a.x, a.z);
    if (d > 70) { this.followId = null; this.notify('info', 'You lose sight of them.'); return null; }
    const f = this.followInput;
    f.forward = 0; f.right = 0; f.sprint = false; f.walk = false; f.cameraYaw = b.yaw;
    if (d <= 2.6) return f;
    this.followRepath -= dt;
    let tx = a.x, tz = a.z;
    if (d > 7) {
      if (this.followRepath <= 0 || !this.followPath) {
        this.followRepath = 0.8;
        this.followPath = this.zone.nav.findPath({ x: b.x, z: b.z }, { x: a.x, z: a.z }, 90);
        this.followIndex = 1;
      }
      const path = this.followPath;
      if (path) {
        while (this.followIndex < path.length - 1 && dist(b.x, b.z, path[this.followIndex].x, path[this.followIndex].z) < 1.2) this.followIndex++;
        const w = path[Math.min(this.followIndex, path.length - 1)];
        tx = w.x; tz = w.z;
      }
    } else this.followPath = null;
    f.forward = 1;
    f.cameraYaw = yawTo(b.x, b.z, tx, tz);
    f.sprint = d > 24;
    f.walk = d < 5 && a.speed < 1.8;
    return f;
  }

  // ---------------------------------------------------------------------------------------------
  // Click to act (CLARITY §5): walk to what was clicked along the navigation paths, then do its default action
  // ---------------------------------------------------------------------------------------------

  /** Where the marks on the ground lead: his place in the forming host, else the followed task's own place. Not in a fight, nor under a roof. */
  private leadTo(): P2 | null {
    if (!this.leading || this.dead || this.journey || this.restraintNow || this.avatar.lock) return null;
    if (this.sim.services.combat?.isFighting?.(this.personId)) return null;
    const b = this.avatar;
    if (this.zone.nav.beneath?.() || (this.zone.nav.interiorAt?.(b.x, b.z, b.y) ?? -1) >= 0) return null;
    const line = (this.sim.services.combat as { siegeStatus?(): { muster?: { x: number; z: number; there: boolean } } | null } | undefined)?.siegeStatus?.()?.muster;
    if (line) return line.there ? null : line;
    const all = this.sim.view.worldMarkers?.() ?? [];
    // the task he follows; with none, the mark he set on the map himself, or the person or place he asked to find
    return all.find((m) => m.primary) ?? all.find((m) => m.id === PLAYER_MARKER_ID) ?? all.find((m) => m.kind === 'person' || m.kind === 'place') ?? null;
  }
  /** "Run there" on the map: makes for the task followed, or the mark on the map, by the roads; pressed again, or any step of one's own, stops it. */
  runToMark(): Result {
    if (this.go?.order.far) { this.go = null; return { ok: true }; }
    const all = this.sim.view.worldMarkers?.() ?? [];
    const b = this.avatar;
    const own = all.find((m) => m.id === PLAYER_MARKER_ID);
    // the mark he set himself comes first: it is what he asked for
    const m = own ?? all.find((q) => q.primary) ?? all.find((q) => q.kind === 'person' || q.kind === 'place');
    if (!m) return { ok: false, reason: 'Nothing is marked. Open the map (M) and click where you want to go.' };
    if (dist(b.x, b.z, m.x, m.z) < 4) return { ok: false, reason: 'You are there.' };
    if (this.drawnWeapon && !this.sim.services.combat?.isFighting?.(this.personId)) this.setDrawn(false);
    return this.goTo({ target: { kind: 'ground', x: m.x, z: m.z }, x: m.x, z: m.z, label: m.label ?? 'your mark', far: true });
  }

  private leading = true;
  private readonly lead: Lead;
  setLeading(on: boolean): void { this.leading = on; }

  goTo(order: GoOrder): Result {
    const p = this.person();
    if (this.dead || !p) return { ok: false, reason: 'You cannot do that now.' };
    if (this.journey || this.encounterChoicesCache.length > 0) return { ok: false, reason: 'Settle things on the road first.' };
    if (p.flags.captive || this.restraintNow) { this.notify('warn', 'You are a prisoner.'); return { ok: false, reason: 'You are a prisoner.' }; }
    if (this.avatar.lock) return { ok: false, reason: 'Wait a moment.' };
    if (this.drawnWeapon) return { ok: false, reason: 'Put your weapon away first (G).' };
    const t = order.target;
    if (t.kind === 'self') return { ok: false };
    const b = this.avatar;
    const d = dist(b.x, b.z, order.x, order.z);
    if (d > CLICK_WALK_RANGE && !order.far) {
      const why = 'That is too far off: follow the road, or open the map (M).';
      this.notify('warn', why);
      return { ok: false, reason: why };
    }
    let option: ActionOption | null = null;
    if (t.kind !== 'ground') {
      const list = this.sim.actions.list(this.personId, t);
      option = (order.optionId ? list.find((o) => o.id === order.optionId) : undefined) ?? list.find((o) => o.enabled) ?? null;
      // nothing can be done there: say why now instead of walking up to find out
      if (!option && list.length > 0) {
        const why = list[0].reason ?? 'You cannot do that now.';
        this.notify('warn', why);
        return { ok: false, reason: why };
      }
    }
    this.sim.actions.cancel(this.personId, 'cancelled');
    b.sitting = false;
    this.followId = null;
    this.faceYaw = null;
    const way = order.far && d > WAY_AHEAD * 2 ? new RouteCursor(planWay(this.world, { x: b.x, z: b.z }, { x: order.x, z: order.z })) : null;
    this.go = {
      order: { target: t, x: order.x, z: order.z, label: order.label, optionId: order.optionId, far: order.far },
      way, wx: b.x, wz: b.z,
      stop: goStop(t, option ? option.range : 3), range: option ? option.range : 0.5,
      path: null, index: 1, repath: 0, age: 0, check: 1, lastD: d, stuck: 0, fails: 0, action: option ? option.label : null,
    };
    this.interaction.invalidate();
    return { ok: true };
  }

  cancelGoTo(): void { this.go = null; }

  private goHud(g: GoState): NonNullable<PlayerHud['going']> {
    const o = this.goingHud;
    const pos = this.goPosition(g.order);
    o.label = g.order.label; o.action = g.action; o.far = !!g.order.far;
    o.x = pos ? pos.x : g.order.x; o.z = pos ? pos.z : g.order.z;
    return o;
  }

  private readonly goPos: P2 = { x: 0, z: 0 };

  /** Where the thing clicked is now (people walk about). */
  private goPosition(o: GoOrder): P2 | null {
    const t = o.target;
    const out = this.goPos;
    switch (t.kind) {
      case 'person': { const a = this.zone.agent(t.id); if (!a) return null; out.x = a.x; out.z = a.z; return out; }
      case 'animal': { const a = this.zone.animals().find((x) => x.id === t.id); if (!a) return null; out.x = a.x; out.z = a.z; return out; }
      case 'building': {
        const door = this.zone.nav.doorOf(t.id);
        if (door) { out.x = door.x; out.z = door.z; return out; }
        const b = this.sim.state.buildings.get(t.id);
        if (!b) return null;
        const dp = doorPoint(b, 1.6);
        out.x = dp.x; out.z = dp.z;
        return out;
      }
      default: out.x = o.x; out.z = o.z; return out;
    }
  }

  private endGo(message?: string): void {
    this.go = null;
    if (message) this.notify('warn', message);
  }

  /** Walks the body towards the order; when close enough, does the thing. Returns a synthetic input, or null when the order ended. */
  private goDriver(dt: number): InputState | null {
    const g = this.go;
    if (!g) return null;
    const b = this.avatar;
    let pos = this.goPosition(g.order);
    if (!pos) { this.endGo('They are no longer there.'); return null; }
    let d = dist(b.x, b.z, pos.x, pos.z);
    g.age += dt;
    if (g.way && d <= WAY_AHEAD) { g.way = null; g.path = null; g.lastD = d; g.age = 0; }
    if (g.way) {
      // the long walk: from one spot of the road to the next
      const left = dist(b.x, b.z, g.wx, g.wz);
      if (left < WAY_NEXT && !g.way.done) {
        while (!g.way.done && dist(b.x, b.z, g.way.pos.x, g.way.pos.z) < WAY_AHEAD) g.way.advance(4);
        g.wx = g.way.pos.x; g.wz = g.way.pos.z;
        g.path = null; g.repath = 0; g.age = 0; g.fails = 0; g.stuck = 0;
        g.lastD = dist(b.x, b.z, g.wx, g.wz);
      }
      pos = { x: g.wx, z: g.wz };
      d = dist(b.x, b.z, g.wx, g.wz);
      // the end of the road, and the marker still far: straight on
      if (g.way.done && d < WAY_NEXT) { g.way = null; g.path = null; g.repath = 0; return this.goInput; }
    }
    if (!g.way && d <= g.stop) { this.arriveGo(); return null; }
    if (g.age > 90) { this.endGo('You give up the walk.'); return null; }
    // progress check once a second: blocked by something the path did not know about → look for another way, then give up
    g.check -= dt;
    if (g.check <= 0) {
      g.check = 1;
      if (g.lastD - d < 0.3) g.stuck++; else g.stuck = 0;
      g.lastD = d;
      if (g.stuck >= 2) {
        g.stuck = 0; g.fails++; g.path = null;
        if (g.way && g.fails < 12) {
          // something stands in the road here: make for a spot farther on
          g.way.advance(18);
          g.wx = g.way.pos.x; g.wz = g.way.pos.z; g.repath = 0;
          g.lastD = dist(b.x, b.z, g.wx, g.wz);
        } else if (g.fails >= 3) {
          // as close as the way allows: if that is near enough to act, act
          if (d <= Math.max(g.stop + 1.5, g.range)) { this.arriveGo(); return null; }
          this.endGo('You cannot get there.');
          return null;
        }
      }
    }
    const f = this.goInput;
    f.forward = 0; f.right = 0; f.sprint = false; f.walk = false; f.cameraYaw = b.yaw;
    g.repath -= dt;
    let tx = pos.x, tz = pos.z;
    if (d > 3.5 || g.fails > 0) {
      if (g.repath <= 0 || !g.path) {
        g.repath = g.order.target.kind === 'person' || g.order.target.kind === 'animal' ? 0.8 : 4;
        g.path = this.zone.nav.findPath({ x: b.x, z: b.z }, { x: pos.x, z: pos.z }, Math.min(500, d * 1.8 + 40));
        g.index = 1;
        if (!g.path && g.way && g.fails < 12) {
          g.fails++; g.repath = 0;
          g.way.advance(18);
          g.wx = g.way.pos.x; g.wz = g.way.pos.z;
          return f;
        }
        if (!g.path) { this.endGo('You cannot find a way there.'); return null; }
      }
      const path = g.path;
      if (path) {
        while (g.index < path.length - 1 && dist(b.x, b.z, path[g.index].x, path[g.index].z) < 1.1) g.index++;
        const w = path[Math.min(g.index, path.length - 1)];
        tx = w.x; tz = w.z;
        // the path ended short of the target (it is round a wall or inside a trunk): near enough to act?
        if (!g.way && g.index >= path.length - 1 && dist(b.x, b.z, tx, tz) < 0.9 && d > g.stop) {
          if (d <= Math.max(g.stop + 1.8, g.range)) { this.arriveGo(); return null; }
          this.endGo('You cannot get any closer.');
          return null;
        }
      }
    }
    f.forward = 1;
    f.cameraYaw = yawTo(b.x, b.z, tx, tz);
    f.sprint = (d > 40 || g.way !== null) && !b.stamina.exhausted && b.stamina.value > b.stamina.max * (b.gait === 'sprint' || b.gait === 'gallop' || b.gait === 'canter' ? 0.12 : 0.5);
    return f;
  }

  private arriveGo(): void {
    const g = this.go;
    this.go = null;
    if (!g) return;
    const t = g.order.target;
    if (t.kind === 'ground') return;
    this.interaction.invalidate();
    this.scanT = SCAN_INTERVAL;
    const list = this.sim.actions.list(this.personId, t);
    const opt = (g.order.optionId ? list.find((o) => o.id === g.order.optionId) : undefined) ?? list.find((o) => o.enabled);
    if (!opt) {
      if (list.length > 0) this.notify('warn', list[0].reason ?? 'You cannot do that now.');
      return;
    }
    const r = this.perform(opt);
    if (!r.ok && r.message) this.notify('warn', r.message);
  }

  // ---------------------------------------------------------------------------------------------
  // The weapon: G draws and sheathes; a fight draws it by itself and puts it away again when it is over
  // ---------------------------------------------------------------------------------------------

  drawn(): boolean { return this.drawnWeapon; }

  /** What his hands are at out of the pouch (the quick bar), and since when (s). */
  /** The torch on its way out of the pack or back into it; whether it burned a frame ago (null: not looked yet). */
  private torchAct: { anim: 'torch_light' | 'torch_left' | 'torch_douse'; t: number } | null = null;
  private wasLit: boolean | null = null;
  private pouch: { anim: 'pouch_eat' | 'pouch_drink' | 'pouch_bind'; t: number } | null = null;
  gesture(kind: 'eat' | 'drink' | 'bind'): boolean {
    const b = this.avatar;
    if (this.dead || this.pouch || this.wield || b.lock || b.swim || b.ladder !== null || b.air || this.restraintNow || (this.sim.actions.active(this.personId)?.option.seconds ?? 0) > 0) return false;
    this.pouch = { anim: `pouch_${kind}`, t: 0 };
    return true;
  }

  setDrawn(on: boolean, quietly = false): void {
    if (this.dead || on === this.drawnWeapon || this.journey?.state.phase === 'travelling') return;
    if (on && this.restraintNow) { this.notify('warn', 'Your hands are bound.'); return; }
    const fighting = (this.sim.services.combat?.fightOf?.(this.personId) ?? 0) > 0;
    this.drawnWeapon = on;
    this.autoDrawn = false;
    this.fightQuiet = 0;
    if (on) {
      // the kit may have changed since the last trait refresh (a new run, a piece just worn on the Hero page)
      const me = this.sim.state.persons.get(this.personId);
      if (me) this.refreshTraits(me);
      this.sheathedInFight = false;
      this.go = null;
      this.followId = null;
      this.avatar.sitting = false;
      const a = this.sim.actions.active(this.personId);
      if (a && a.option.seconds > 0) this.sim.actions.cancel(this.personId, 'cancelled');
      this.pointer?.leave();
      if (!quietly) this.notify('info', this.weaponName ? `You draw your ${this.weaponName}.` : 'You raise your fists.');
    } else {
      if (fighting) this.sheathedInFight = true;
      this.notify('info', this.weaponName ? 'You put your weapon away.' : 'You lower your fists.');
    }
  }

  private wasDrawn = false;
  /** Said once: what a drawn weapon does to the mouse. */
  private steelTold = false;
  private stepWeapon(toggle: boolean, dt: number): void {
    if (toggle) this.setDrawn(!this.drawnWeapon);
    if (this.drawnWeapon !== this.wasDrawn) {
      this.wasDrawn = this.drawnWeapon;
      const b = this.avatar;
      this.wield = this.heldWeapon !== 'none' && !b.swim && !b.lock && b.rung === null ? { out: this.drawnWeapon, t: 0, main: this.heldWeapon, off: this.heldShield, queued: 0, plan: wieldPlan(this.heldWeapon, this.sim.services.hero?.torchLit?.() ? 'none' : this.heldShield, this.drawnWeapon) } : null;
    }
    const w = this.wield;
    if (w) {
      w.t += dt / this.lockScale();
      if (this.avatar.swim || this.avatar.lock || this.avatar.dodgeT > 0) w.t = w.plan.dur;
      // (a blow asked for does not wait for the shield)
      if (w.out && w.queued && w.t > w.plan.grip + 0.24) w.t = w.plan.dur;
      if (w.t >= w.plan.dur) { this.wield = null; if (w.queued && w.out) this.lateBlow = 2; }
    }
    // (a man forming up with the host keeps his blade in its sheath until the trumpets, or until he draws it himself)
    const fighting = (this.sim.services.combat?.fightOf?.(this.personId) ?? 0) > 0 && !this.sim.services.combat?.mustering?.();
    if (fighting) {
      this.fightQuiet = 0;
      // a rider on the move is not made to stand: the blade stays in its sheath until he strikes or draws it himself
      const quick = this.avatar.speed > (this.avatar.mounted ? 3 : 4), strikes = this.input.attack || this.input.block;
      this.off = strikes ? 0 : this.off > 0 && quick ? Math.max(this.off, 1.5) : Math.max(0, this.off - dt);
      const riding = (this.off > 0 || (this.avatar.mounted !== null && quick)) && !this.input.attack;
      if (riding && !this.drawnWeapon && !this.rideTold) { this.rideTold = true; this.notify('danger', `They are after you! Hold R to ${this.avatar.mounted ? 'gallop' : 'run'} clear of them; G to draw and fight.`); }
      if (!this.drawnWeapon && !this.sheathedInFight && !riding) {
        this.drawnWeapon = true;
        this.autoDrawn = true;
        this.go = null;
        this.followId = null;
        this.pointer?.leave();
        if (!this.steelTold) { this.steelTold = true; this.notify('danger', 'Steel is out. The mouse looks about now; G puts your weapon away.'); }
      }
    } else {
      this.sheathedInFight = false; this.rideTold = false;
      this.off = Math.max(0, this.off - dt);
      if (this.drawnWeapon && this.autoDrawn) {
        this.fightQuiet = this.input.attack || this.input.block ? 0 : this.fightQuiet + dt;
        if (this.fightQuiet > 4 && !this.combatPose?.engaged) { this.drawnWeapon = false; this.autoDrawn = false; }
      }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Targets and ranges
  // ---------------------------------------------------------------------------------------------

  private positionOf(t: TargetRef): P2 | null {
    switch (t.kind) {
      case 'self': return { x: this.avatar.x, z: this.avatar.z };
      case 'ground': return { x: t.x, z: t.z };
      case 'person': { const a = this.zone.agent(t.id); return a ? { x: a.x, z: a.z } : null; }
      case 'animal': { const a = this.zone.animals().find((x) => x.id === t.id); return a ? { x: a.x, z: a.z } : null; }
      case 'building': {
        const d = this.zone.nav.doorOf(t.id);
        if (d) return d;
        const b = this.sim.state.buildings.get(t.id);
        return b ? { x: b.x, z: b.z } : null;
      }
      case 'strip': {
        const s = this.world.strips[t.id]?.id === t.id ? this.world.strips[t.id] : this.world.strips.find((x) => x.id === t.id);
        return s ? nearestOnPolygon(s.poly, this.avatar.x, this.avatar.z) : null;
      }
      case 'parcel': {
        const s = this.world.parcels.find((x) => x.id === t.id);
        return s ? nearestOnPolygon(s.poly, this.avatar.x, this.avatar.z) : null;
      }
      case 'settlement': return null;
      default: return null;
    }
  }

  private rangeProblem(option: ActionOption): string | null {
    if (option.range >= 900 || option.target.kind === 'self' || option.target.kind === 'settlement') return null;
    const cur = this.interaction.target;
    let d: number | null = null;
    if (cur && sameTarget(cur.target, option.target)) d = cur.distance;
    else {
      const pos = this.positionOf(option.target);
      if (pos) d = dist(this.avatar.x, this.avatar.z, pos.x, pos.z);
    }
    if (d === null) return null;
    if (d <= option.range + 0.75) return null;
    return 'You are too far away.';
  }

  private faceTarget(t: TargetRef): void {
    const cur = this.interaction.target;
    const pos = cur && sameTarget(cur.target, t) ? { x: cur.x, z: cur.z } : this.positionOf(t);
    if (!pos || t.kind === 'self') return;
    if (dist(this.avatar.x, this.avatar.z, pos.x, pos.z) < 0.3) return;
    this.faceYaw = yawTo(this.avatar.x, this.avatar.z, pos.x, pos.z);
  }

  private nameOf(id: PersonId): string {
    const p = this.sim.state.persons.get(id);
    return p ? p.first : 'someone';
  }

  // ===========================================================================================
  // Map travel
  // ===========================================================================================

  private stepJourney(j: Journey, dt: number): void {
    const b = this.avatar;
    const p = this.person();
    if (!p) return;
    b.px = b.x; b.pz = b.z; b.py = b.y; b.pyaw = b.yaw;
    const weather = this.sim.view.weather();
    const pace = journeyPace({
      mounted: b.mounted !== null, agility: this.traits.agility, age: this.traits.age, ridingLevel: this.traits.ridingLevel,
      weight: this.traits.weight, capacity: this.traits.capacity, weather, legFactor: j.legFactor,
    });
    const covered = j.advance(pace, dt);
    b.odometer += covered;
    b.x = j.cursor.pos.x; b.z = j.cursor.pos.z;
    b.yaw = j.cursor.yaw;
    b.y = this.zone.nav.groundY(b.x, b.z);
    b.speed = pace;
    b.baseSpeed = pace;
    b.gait = b.mounted ? 'trot' : 'run';
    if (b.mounted && b.odometer - this.rideMark > 100) { this.rideMark = b.odometer; gainSkill(this.sim, p, 'riding', 2); }
    this.syncDraw(1);
    if (j.arrived) { this.arrive(j); return; }
    if (j.rollDue()) this.rollEncounter(j, p);
    this.persistT += dt;
    if (this.persistT >= PERSIST_INTERVAL) { this.persistT = 0; this.persistNow(); }
  }

  private rollEncounter(j: Journey, p: Person): void {
    const rng = this.sim.rng('travel');
    const b = this.avatar;
    sampleDanger(this.world, b.x, b.z, this.sim.absDay, j.cursor.kind, isNight(this.sim.absDay), this.danger);
    this.danger.risk = this.sim.services.advancement?.bonus?.(p.house, 'road.risk') ?? 0;
    const rate = encounterRate(this.danger, this.sim.state.difficulty); // per km
    if (!rng.chance(rate * 0.12)) return;
    const kind = pickEncounterKind(rng, this.danger, this.sim.state.difficulty);
    this.beginEncounter(j, p, kind);
  }

  private beginEncounter(j: Journey, p: Person, kind: EncounterKind): void {
    const sim = this.sim;
    const b = this.avatar;
    const rng = sim.rng('travel');
    // street level at that spot: somewhere a person can stand
    if (!this.zone.nav.walkable(b.x, b.z) && this.zone.nav.nearestWalkable(b.x, b.z, 80, this.walkOut)) {
      placeBody(b, this.walkOut.x, this.walkOut.z, b.yaw, this.zone.nav);
    } else placeBody(b, b.x, b.z, b.yaw, this.zone.nav);
    const data = makeEncounter(kind, { ctx: sim, person: p, rng }, b.x, b.z);
    j.encounter = data;
    j.state.phase = 'encounter';
    this.streetPending = true;
    this.hostileEncounter = data.hostile;
    this.summonParty(data, p);
    // a standoff runs in action time (the world slows to a crawl, speed drops to 1×)
    sim.dispatch({ type: 'setActionTime', on: true });
    this.refreshEncounter(j, data);
    this.syncDraw(1);
    this.zone.resync();
    this.persistNow();
    sim.events.emit('travel', { phase: 'encounter', to: j.state.to, encounter: data.label });
  }

  private encounterEnv(): EncounterEnv | null {
    const p = this.person();
    if (!p) return null;
    const combat = this.sim.services.combat;
    const main = combat ? this.economy.inventory(p.id).equipment.main : undefined;
    return {
      ctx: this.sim, person: p, social: this.social, economy: this.economy, mounted: this.avatar.mounted !== null,
      stamina: this.avatar.stamina.value / this.avatar.stamina.max, rng: this.sim.rng('travel'),
      canFight: !!combat && !!this.zone.summon && this.summonedPeople.length + this.summonedAnimals.length > 0,
      weaponName: main ? this.economy.describe(main).replace(/^an? /, '') : undefined,
    };
  }

  /** Builds the choices (with current chances) and publishes them in the travel state. */
  private refreshEncounter(j: Journey, data: EncounterData): void {
    const env = this.encounterEnv();
    if (!env) return;
    this.encounterChoicesCache = buildChoices(env, data);
    const choices = this.sim.actions.list(this.personId, { kind: 'self' })
      .filter((o) => o.provider === PROVIDER_ID && o.id.startsWith('encounter.'));
    j.state.encounter = { kind: data.kind, label: data.label, hostile: data.hostile, text: data.text, choices };
  }

  /**
   * Settles the open encounter with one of its choices. `say`: report the outcome to the HUD (choices run
   * through the action registry are reported by the registry itself); `end`: the journey is over whatever
   * the choice was (a hostile encounter walked away from).
   */
  private resolveEncounter(choiceId: string, opts: { say?: boolean; end?: boolean } = {}): ActionOutcome {
    const j = this.journey;
    const data = j?.encounter;
    if (!j || !data) return { ok: false, message: 'There is nothing to settle.' };
    const env = this.encounterEnv();
    if (!env) return { ok: false };
    const choice = buildChoices(env, data).find((c) => c.id === choiceId);
    if (!choice || !choice.enabled) return { ok: false, message: choice?.reason ?? 'That is not an option now.' };
    const out = choice.run();
    if (out.fight) {
      const started = this.beginFight(j, data);
      if (started) return started;
    }
    // the encounter is over; the road goes on (unless the party turned back)
    j.encounter = null;
    j.state.encounter = undefined;
    this.dismissParty();
    this.encounterChoicesCache = [];
    this.hostileEncounter = false;
    this.interaction.invalidate();
    this.sim.dispatch({ type: 'setActionTime', on: false });
    if (out.end || opts.end) this.stopJourney('cancel');
    else this.resumeJourney(j); // never leave the party standing in the road
    const { resume: _resume, end: _end, ...outcome } = out;
    void _resume; void _end;
    if (opts.say) {
      if (outcome.message) this.notify(outcome.ok ? 'info' : 'warn', outcome.message);
      if (outcome.ui) this.sim.events.emit('ui', outcome.ui);
    }
    return outcome;
  }

  /**
   * "Fight": the party the encounter showed becomes the other side of a fight in the combat module. The journey
   * waits (phase stays 'encounter' without an open encounter, so the body moves freely) until the fight is over.
   */
  private beginFight(j: Journey, data: EncounterData): ActionOutcome | null {
    const combat = this.sim.services.combat;
    if (!combat) return null;
    const b = this.avatar;
    const id = combat.engage([
      { faction: 'player', people: [this.personId] },
      { faction: data.kind === 'wolves' ? 'wolves' : 'outlaws', people: this.summonedPeople.slice(), animals: this.summonedAnimals.slice() },
    ], { at: { x: b.x, z: b.z }, yieldAllowed: false, reason: data.kind });
    if (id === 0) return null;
    j.encounter = null;
    j.state.encounter = undefined;
    this.encounterChoicesCache = [];
    this.interaction.invalidate();
    this.scanT = SCAN_INTERVAL;
    const off = combat.onFightEnded((r) => { if (r.id === id) this.endFight(r, data); });
    this.fighting = { journey: j, data, id, off };
    return { ok: true, message: 'You set your feet and draw.' };
  }

  /** The road fight is over: the outlaws take what the winner takes, the party disperses and the journey resumes. */
  private endFight(r: FightResult, data: EncounterData): void {
    const f = this.fighting;
    if (!f) return;
    f.off();
    this.fighting = null;
    const j = f.journey;
    const p = this.person();
    const won = r.winner === 'player';
    this.dismissParty();
    this.hostileEncounter = false;
    if (!p || p.death || this.dead) return;
    const env = this.encounterEnv();
    if (won) {
      // what the beaten carried
      let coin = 0;
      for (const id of r.dead) { const q = this.sim.state.persons.get(id); if (q && q.money > 0) { coin += q.money; q.money = 0; } }
      if (coin > 0) { p.money += coin; this.sim.state.touch(p); }
      this.notify('gain', coin > 0 ? `The road is clear. You take ${formatMoney(coin)} from the fallen.` : 'The road is clear.');
    } else if (r.winner !== null && env) {
      // beaten but alive: they take their pick and leave you lying in the road
      const lost = payMoney(env, p.money * 0.6);
      const taken = takeGoods(env, 0.4);
      this.notify('loss', `They strip you of ${formatMoney(lost)}${taken > 0 ? ' and much of what you carried' : ''} and leave you in the road.`);
    } else this.notify('info', 'It is over. The road is quiet again.');
    if (this.journey === j && j.state.phase === 'encounter') {
      this.sim.dispatch({ type: 'setActionTime', on: false });
      this.resumeJourney(j);
    }
  }

  private resumeJourney(j: Journey): void {
    j.state.phase = 'travelling';
    this.sim.dispatch({ type: 'resume' });
    const r = this.sim.dispatch({ type: 'setSpeed', speed: 8 });
    if (!r.ok) this.notify('info', speedRefusal(r.reason));
    this.pendingAltitude = null;
  }

  private arrive(j: Journey): void {
    const dest = this.world.settlements.find((s) => s.id === j.state.to);
    const b = this.avatar;
    if (dest) {
      // stand on the road a little way inside the settlement, facing in
      const inside = Math.min(dest.radius * 0.5, 70);
      let best = { x: dest.x, z: dest.z };
      const pts = j.plan.points;
      for (let i = pts.length - 1; i >= 0; i--) {
        if (dist(pts[i].x, pts[i].z, dest.x, dest.z) > inside) { best = pts[Math.min(pts.length - 1, i + 1)]; break; }
      }
      let x = best.x, z = best.z;
      if (!this.zone.nav.walkable(x, z) && this.zone.nav.nearestWalkable(x, z, 60, this.walkOut)) { x = this.walkOut.x; z = this.walkOut.z; }
      placeBody(b, x, z, yawTo(x, z, dest.x, dest.z), this.zone.nav);
    }
    j.state.phase = 'arrived';
    this.streetPending = true;
    j.state.progress = 1;
    j.state.daysLeft = 0;
    j.arrivedFor = 0;
    this.restoreSpeed(j);
    this.syncDraw(1);
    this.zone.resync();
    this.interaction.invalidate();
    this.scanT = SCAN_INTERVAL;
    this.persistNow();
    this.sim.events.emit('travel', { phase: 'arrive', to: j.state.to });
  }

  private restoreSpeed(j: Journey): void {
    this.sim.dispatch({ type: 'setSpeed', speed: j.speedBefore });
  }

  private stopJourney(phase: 'cancel'): void {
    const j = this.journey;
    if (!j) return;
    this.restoreSpeed(j);
    if (j.encounter) this.sim.dispatch({ type: 'setActionTime', on: false });
    if (this.fighting) { const id = this.fighting.id; this.fighting.off(); this.fighting = null; this.sim.services.combat?.disperse?.(id); }
    this.journey = null;
    this.streetPending = true;
    this.dismissParty();
    this.encounterChoicesCache = [];
    this.hostileEncounter = false;
    const b = this.avatar;
    if (!this.zone.nav.walkable(b.x, b.z) && this.zone.nav.nearestWalkable(b.x, b.z, 80, this.walkOut)) placeBody(b, this.walkOut.x, this.walkOut.z, b.yaw, this.zone.nav);
    b.speed = 0;
    this.syncDraw(1);
    this.zone.resync();
    this.interaction.invalidate();
    this.scanT = SCAN_INTERVAL;
    this.persistNow();
    this.sim.events.emit('travel', { phase, to: j.state.to });
  }

  /** Shows the encounter in the 3D view when the zone can summon people and animals (otherwise only the choices exist). */
  private summonParty(data: EncounterData, p: Person): void {
    const z = this.zone;
    if (!z.summon && !z.summonAnimal) return;
    const b = this.avatar;
    const rng = this.sim.rng('travel');
    // a loose arc 9-14 m ahead on the road, everyone turned towards the player
    const place = (i: number, n: number): { x: number; z: number; yaw: number } => {
      const spread = (i - (n - 1) / 2) * 0.55;
      const r = 9 + (i % 2) * 3 + rng.next() * 2;
      let x = b.x + Math.sin(b.yaw + spread) * r, zz = b.z + Math.cos(b.yaw + spread) * r;
      if (!z.nav.walkable(x, zz) && z.nav.nearestWalkable(x, zz, 12, this.walkOut)) { x = this.walkOut.x; zz = this.walkOut.z; }
      return { x, z: zz, yaw: yawTo(x, zz, b.x, b.z) };
    };
    if (data.kind === 'wolves' && z.summonAnimal) {
      const n = Math.min(4, data.count);
      for (let i = 0; i < n; i++) { const at = place(i, n); this.summonedAnimals.push(z.summonAnimal('wolf', at.x, at.z, true)); }
      return;
    }
    if (!z.summon) return;
    const env = { ctx: this.sim, person: p, rng };
    const people = pickParticipants(data.kind, env, b.x, b.z, participantCount(data.kind, data.count));
    people.forEach((id, i) => {
      const at = place(i, people.length);
      z.summon!(id, at.x, at.z, at.yaw);
      this.summonedPeople.push(id);
    });
  }

  private dismissParty(): void {
    const z = this.zone;
    for (const id of this.summonedPeople) z.dismiss?.(id);
    for (const id of this.summonedAnimals) z.dismissAnimal?.(id);
    this.summonedPeople = [];
    this.summonedAnimals = [];
  }

  private forceEncounter(kind: EncounterKind): void {
    const p = this.person();
    if (!p || this.dead) return;
    let j = this.journey;
    if (!j) {
      // no journey: start one to the nearest other settlement so the encounter has a road to resume
      const near = this.world.settlements.filter((s) => s.id !== p.settlement).sort((a, c) => dist(a.x, a.z, this.avatar.x, this.avatar.z) - dist(c.x, c.z, this.avatar.x, this.avatar.z))[0];
      if (!near || !this.travelTo(near.id).ok) return;
      j = this.journey;
      if (!j) return;
      // move a little way along the road
      j.cursor.advance(Math.min(300, j.plan.total * 0.2));
      this.avatar.x = j.cursor.pos.x; this.avatar.z = j.cursor.pos.z;
    }
    if (j.encounter) return;
    this.beginEncounter(j, p, kind);
  }

  // ===========================================================================================
  // Death and switching
  // ===========================================================================================

  private onPlayerDied(e: SimEvents['playerDied']): void {
    if (e.person !== this.personId) return;
    this.sim.actions.cancel(this.personId, 'cancelled');
    if (this.journey) this.stopJourney('cancel');
    this.markDead();
  }

  private markDead(): void {
    this.combatPose = null;
    this.restraintNow = null;
    // killed in the saddle: out of it he comes, and she is off
    if (this.avatar.mounted) this.throwRider(false);
    this.dead = true;
    this.deadFor = 0;
    this.followId = null;
    this.go = null;
    this.drawnWeapon = false; this.autoDrawn = false;
    this.pointer?.leave();
    this.avatar.speed = 0;
    this.avatar.sitting = false;
    this.interaction.clear(this.zone);
    this.persistNow();
  }

  private onPlayerSwitched(e: SimEvents['playerSwitched']): void {
    const oldX = this.draw.x, oldZ = this.draw.z;
    this.sim.actions.cancel(e.from, 'cancelled');
    if (this.journey) this.stopJourney('cancel');
    const old = this.avatar;
    if (old.mounted && old.mounted.animal >= 0) this.zone.releaseAnimal?.(old.mounted.animal, old.x, old.z, old.yaw);
    this.zone.detachPlayer();
    this.attach(e.to, 'whereabouts');
    this.switchFx = { t: 0, fromX: oldX, fromZ: oldZ, toX: this.draw.x, toZ: this.draw.z };
      }

  private onGameOver(): void {
    this.dead = true;
    this.interaction.clear(this.zone);
  }

  private onConversation(e: SimEvents['conversation']): void {
    if (e.actor !== this.personId) return;
    if (e.phase === 'start') {
      this.zone.hold(e.with, e.actor);
      this.faceTarget({ kind: 'person', id: e.with });
      this.followId = null;
    } else this.zone.release(e.with);
  }

  // ===========================================================================================
  // Frame hook, draw item, view sources
  // ===========================================================================================

  frame(dt: number): void {
    this.renderTime += dt;
    const clock = this.sim.clock;
    // replicate the sim's sub-step accumulator to know how far into the next step the frame is
    if (!clock.paused && !clock.skip && this.sim.state.run.phase === 'alive') this.acc += Math.min(dt, MAX_FRAME_DT) * clock.speed;
    this.acc -= this.stepsSinceFrame * SIM_DT;
    if (this.stepsSinceFrame >= 48 || this.acc < 0) this.acc = 0;
    this.stepsSinceFrame = 0;
    // the sim's own carry-over into its next sub-step when it has one (exact, even while queued calendar work holds the
    // sub-steps back for a frame); the replica above for a stand-in sim (tests)
    const frac = (this.sim as { stepFraction?: number }).stepFraction;
    const alpha = clamp(frac ?? this.acc / SIM_DT, 0, 1);
    if (clock.paused) { this.edgeInteract = this.edgeMount = this.edgeDodge = this.edgeCancel = false; }

    if (this.dead) this.deadFor += dt;
    if (this.switchFx) {
      const before = this.switchFx.t;
      this.switchFx.t += dt;
      if (before < SWITCH_MAP && this.switchFx.t >= SWITCH_MAP) this.streetPending = true; // the camera comes down now
      if (this.switchFx.t > SWITCH_TOTAL) this.switchFx = null;
    }
    this.lookT += dt;
    // hero pass: gear put on in the Hero page (the clock paused) shows on the body at once, not at the next traits refresh
    const kitNow = this.sim.state.persons.get(this.personId)?.might?.kit;
    if (kitNow !== this.kitSeen) {
      this.kitSeen = kitNow;
      const me = this.sim.state.persons.get(this.personId);
      if (me) { this.refreshTraits(me); this.lookT = 2; }
    }
    if (this.lookT > 1) { this.lookT = 0; this.refreshLook(); }
    this.pointer?.tick(dt);
    this.lead.tick(dt, this.avatar, this.leadTo());
    this.syncDraw(this.dead || this.journey?.state.phase === 'travelling' ? 1 : alpha, dt);
  }

  private refreshLook(): void {
    const p = this.person() ?? this.sim.state.persons.get(this.personId);
    if (!p) return;
    const c = this.sim.view.appearance.get(this.sim.state, p, this.sim.absDay);
    const cp = this.cpose;
    const hv = this.heroLook;
    const wear = `${cp.armour ?? ''}|${cp.helmet ?? ''}|${heroVisualKey(hv)}`;
    if (c.version !== this.shownVersion || wear !== this.shownArmour) {
      this.shownArmour = wear;
      this.shownVersion = c.version;
      let h = 5381;
      for (let k = 0; k < wear.length; k++) h = ((h * 33) ^ wear.charCodeAt(k)) >>> 0;
      // the armour in the equipment slots is what the character is seen wearing
      if (cp.armour !== null || cp.helmet !== null || hv) {
        const worn: CharacterDrawItem['look'] = {
          ...c.look,
          armour: (cp.armour as CharacterDrawItem['look']['armour'] | null) ?? c.look.armour,
          helmet: (cp.helmet as CharacterDrawItem['look']['helmet'] | null) ?? c.look.helmet,
        };
        // the hero's cloak, hood, surcoat and boots (sim/hero/visual.ts)
        this.draw.look = hv ? applyHeroVisual(worn, hv) : worn;
        this.draw.lookVersion = c.version * 100003 + (h % 99991) + 1;
      } else { this.draw.look = c.look; this.draw.lookVersion = c.version; }
    }
  }

  private emptyHud(): PlayerHud {
    return {
      personId: 0, name: '', age: 0, hp: 0, maxHp: 0, stamina: 0, maxStamina: 0, hunger: 1, rest: 1, warmth: 1, mood: 1,
      money: 0, carried: 0, capacity: 0, mounted: false, prompt: null, action: null, travel: null, danger: false,
    };
  }

  private emptyDraw(): CharacterDrawItem {
    return {
      id: 0, x: 0, y: 0, z: 0, yaw: 0, look: {
        sex: 'm', age: 12, height: 1.4, build: 0.4, skin: 0xe0b090, hair: 0x5a3a22, hairStyle: 0, beard: 0, culture: 'anglo',
        clothing: { tunic: 0x8a7a5a, tunicStyle: 'short', legs: 0x5a4a3a, headwear: 'none', shoes: 'shoes' }, armour: 'none', helmet: 'none',
      },
      lookVersion: 0, mainHand: 'none', offHand: 'none', back: 'none', carry: 'none', anim: 'idle', animTime: 0, moveSpeed: 0, highlight: 3,
    };
  }

  private makeDraw(p: Person): CharacterDrawItem {
    const c = this.sim.view.appearance.get(this.sim.state, p, this.sim.absDay);
    const d = this.emptyDraw();
    d.id = p.id;
    d.look = c.look;
    d.lookVersion = c.version;
    return d;
  }

  /**
   * Writes the body into the draw item: position (interpolated between the last two sub-steps by `alpha`),
   * animation and held items from what the body is doing.
   */
  private syncDraw(alpha: number, frameDt = 0): void {
    const b = this.avatar;
    const d = this.draw;
    const clock = this.sim.clock;
    d.x = b.px + (b.x - b.px) * alpha;
    d.z = b.pz + (b.z - b.pz) * alpha;
    d.y = b.py + (b.y - b.py) * alpha;
    d.yaw = b.ladder !== null && !b.mounted ? b.ladder : b.pyaw + angleDiff(b.pyaw, b.yaw) * alpha; // (on the rungs he faces them, up or down)
    d.highlight = 3;
    d.seatHeight = b.sitting ? this.seatHeight : undefined;

    let anim: AnimState = 'idle';
    let main: HeldItem = 'none', off: HeldItem = 'none', carry: CarryLook = 'none';
    let horse: MountLook['anim'] = 'idle';
    const mounted = b.mounted !== null;
    // the sim runs faster at 3×/8×: strides keep up with the ground (capped, or the legs blur)
    const scale = Math.max(1, clock.paused ? 1 : clock.speed);
    const moveSpeed = Math.min(mounted ? 18 : 9, b.speed * scale);
    const active = this.dead ? null : this.sim.actions.active(this.personId);
    const working = active !== null && active.option.seconds > 0;
    const travelling = this.journey !== null && this.journey.state.phase === 'travelling';

    const cp = this.dead ? null : this.combatPose;
    // (in the saddle the blow, the guard and the bow play on the upper body, the seat and the horse keep the gait: human/animator.ts)
    // (off the ground only a blow is seen before the leap itself)
    const cpAnim = cp !== null && cp.anim !== null && !b.lock && (!mounted || cp.anim !== 'dodge') && !(b.air && !mounted && (b.air.kind === 'thrown' || !cp.anim.startsWith('attack')));
    if (this.dead) anim = this.deadFor < DEAD_FALL_SECONDS ? 'fall' : 'dead';
    else if (b.lock) anim = b.lock.kind === 'mount' ? 'mount' : 'dismount';
    else if (clock.skip?.kind === 'sleep') anim = 'sleep';
    else if (cpAnim && cp !== null && cp.anim !== null && !working) {
      anim = cp.anim;
      if (mounted) horse = anim === 'ride_charge' ? 'gallop' : rideAnim(b.speed).horse;
    } else if (working && active) {
      // a bout with steps plays the step it is in (its animation and what is in the hands); the outcome still comes once, at the end
      const st = stepAt(active.option.steps, active.progress)?.step;
      anim = st?.anim ?? active.option.anim ?? 'idle';
      main = st?.mainHand ?? active.option.mainHand ?? 'none';
      off = st?.offHand ?? active.option.offHand ?? 'none';
      carry = active.option.carry ?? 'none';
    } else if (this.restraintNow?.kind === 'carried') { anim = 'sit'; d.seatHeight = 0.48; } else if (this.restraintNow) anim = b.speed > 0.2 ? 'bound_walk' : 'bound';
    else if (b.sitting) { anim = 'sit'; if (this.cup > 0) { main = 'cup'; this.cup -= frameDt; } }
    else if (b.air && !mounted) anim = b.air.kind === 'thrown' ? 'fall' : b.air.kind === 'vault' ? 'vault' : 'jump';
    else if (b.landT > 0 && !mounted && (b.landT > 0.2 || b.speed < 1)) anim = 'jump';
    else if (b.dodgeT > 0) anim = 'dodge';
    else if (mounted) {
      const r = rideAnim(travelling ? b.baseSpeed : b.speed);
      anim = r.human;
      horse = r.horse;
    } else {
      anim = footAnim(travelling ? b.baseSpeed : b.speed, false);
      // turning on the spot: the feet shuffle round under him
      if (b.turning && b.speed < 0.15) anim = 'walk';
      if (b.ladder !== null) anim = 'climb';
      if (b.swim) anim = b.swim.flat > 0.45 ? 'swim' : 'tread';
    }
    if (b.lock) horse = 'idle';

    const combatAnim = cpAnim && cp !== null && cp.anim === anim && !working;
    // the weapon on its way out or home: the hand's own motion, and it is in the hand only from the moment the hand closes on it
    const wd = this.wield && !this.dead && !working && !b.lock && !b.swim && b.ladder === null && b.dodgeT <= 0 && !b.sitting && (anim === 'idle' || anim === 'walk' || anim === 'run' || anim === 'sprint' || mounted || cpAnim && (cp!.anim === 'block')) ? this.wield : null;
    if (wd) {
      anim = wd.plan.anim;
    }
    // a torch comes out of the pack and is lit, or is beaten out and put by; a blow, a leap or any work ends the show of it
    const lit = !!this.sim.services.hero?.torchLit?.(), busy = this.dead || working || !!b.lock || !!b.air || !!b.swim || b.dodgeT > 0 || b.ladder !== null || mounted || (cpAnim && cp !== null && /^(attack|block|hit|stagger|draw_bow|aim|shoot|reload|down|fall)/.test(cp.anim ?? ''));
    if (lit !== this.wasLit) {
      this.torchAct = this.wasLit === null || busy || carry !== 'none' ? null : lit ? { anim: this.drawnWeapon ? 'torch_left' : 'torch_light', t: 0 } : this.drawnWeapon ? null : { anim: 'torch_douse', t: 0 };
      this.wasLit = lit;
    }
    const tc = this.torchAct;
    if (tc) {
      tc.t += frameDt;
      if (busy || wd || this.pouch || tc.t >= (tc.anim === 'torch_light' ? TORCH_LIGHT : tc.anim === 'torch_left' ? TORCH_LEFT : TORCH_DOUSE)) this.torchAct = null;
      else anim = tc.anim;
    }
    // out of the pouch: a blow struck or taken, a leap or any work ends it
    const pc = this.pouch;
    if (pc) {
      pc.t += frameDt;
      if (pc.t >= POUCH_SECONDS || this.dead || working || wd || b.lock || b.air || b.swim || b.dodgeT > 0 || (cpAnim && cp !== null && /^(attack|block|hit|stagger|draw_bow|aim|shoot|reload|down|fall|ride_charge)/.test(cp.anim ?? ''))) this.pouch = null;
      else anim = pc.anim;
    }
    if (anim !== this.lastAnim) {
      this.lastAnim = anim;
      this.animT = 0;
    } else if (b.ladder === null || b.speed > 0.05) this.animT += frameDt; // (hanging still on a ladder, the hands are still)
    d.anim = anim;
    d.animTime = wd ? wd.t : this.pouch ? this.pouch.t : this.torchAct ? this.torchAct.t : combatAnim && cp !== null ? cp.animTime : this.animT;
    d.moveSpeed = this.towed >= 0 && working ? this.towed * scale : this.dead || b.lock || working || b.sitting || (combatAnim && !mounted && anim !== 'walk' && !WALKING_POSE.has(anim)) ? 0 : moveSpeed;
    if (cp !== null && !working) {
      if (cp.mainHand !== null) main = cp.mainHand;
      if (cp.offHand !== null) off = cp.offHand;
    }
    if (this.drawnWeapon && !working && main === 'none' && !this.dead) main = this.heldWeapon;
    if (this.drawnWeapon && !working && off === 'none' && !this.dead) off = this.heldShield;
    if (wd) {
      const inHand = wd.out ? wd.t >= wd.plan.grip : wd.t < wd.plan.grip;
      main = inHand ? wd.main : 'none';
      off = (wd.out ? wd.t >= wd.plan.shield : wd.t < wd.plan.shield) ? wd.off : 'none';
    }
    if (this.pouch) { main = 'none'; d.moveSpeed = moveSpeed; if (this.pouch.anim === 'pouch_bind') off = 'none'; }
    if (anim === 'walk' && b.turning && b.speed < 0.15 && !mounted && !working) d.moveSpeed = 0.7;
    // a lit torch: in his right hand while that is empty, in his left beside a weapon that leaves it free (the shield goes on his back)
    if (!working && !this.dead && carry === 'none' && !b.swim && this.sim.services.hero?.torchLit?.()) {
      const q = this.torchAct, held: HeldItem = !q ? 'torch' : q.anim === 'torch_light' ? (q.t < 0.52 ? 'none' : q.t < 1.56 ? 'torch_unlit' : 'torch') : q.t < 0.55 ? 'none' : 'torch';
      if (main === 'none' && !this.pouch) main = held;
      else if (off !== 'none' || !TWO_HANDS.has(main)) off = held;
    } else if (this.torchAct?.anim === 'torch_douse') { main = this.torchAct.t < 0.72 ? 'torch' : this.torchAct.t < 1.06 ? 'torch_unlit' : 'none'; if (off === 'torch') off = 'none'; }
    // what he has on his back between one end of a task and the other (sim/hero/bondage.ts)
    const load = !working && !this.dead && !mounted && !b.swim ? this.sim.services.hero?.bearing?.() : undefined;
    if (load) { carry = load; main = off = 'none'; if (anim === 'walk' || anim === 'run' || anim === 'sprint') anim = d.anim = load === 'bucket' ? anim : 'carry_walk'; }
    d.aimPitch = cp !== null && cp.aimPitch !== null ? cp.aimPitch : undefined;
    d.twist = mounted && combatAnim && cp !== null && cp.faceYaw !== null ? angleDiff(b.yaw, cp.faceYaw) : undefined;
    d.mainHand = main; d.offHand = off; d.carry = carry;
    // the chain of blows (the form of this blow) and the guard held between them while the fight is on
    d.animVariant = combatAnim && cp !== null ? cp.animVariant ?? 0 : 0;
    if (anim === 'dodge') {
      // a quick step to a side or back with the face to the foe, or a roll the way he goes; the clip is fitted to how long it lasts
      const gone = 1 - b.dodgeT / Math.max(0.01, b.dodgeDur);
      d.animVariant = b.dodgeRoll ? 5 : sideOf(b.dodgeDx, b.dodgeDz, b.yaw);
      d.animTime = gone * (b.dodgeRoll ? 1.12 : 0.4);
    }
    if (anim === 'jump') d.animTime = b.air ? 0.1 + 0.62 * clamp(b.air.t / b.air.dur, 0, 1) : 0.74 + 0.22 * (1 - clamp(b.landT / 0.25, 0, 1));
    else if (anim === 'vault' && b.air) d.animTime = 0.8 * clamp(b.air.t / b.air.dur, 0, 1);
    // the way the feet go against the way he faces (circling a foe, giving ground)
    const sp2 = b.vx * b.vx + b.vz * b.vz;
    d.moveYaw = !mounted && d.moveSpeed > 0 && sp2 > 0.04 ? angleDiff(b.yaw, Math.atan2(b.vx, b.vz)) : 0;
    d.fightStance = cp !== null && cp.engaged && !working && !mounted && !this.dead ? true : undefined;
    // a heavy load shows as a pack on the back
    d.back = !mounted && this.traits.capacity > 0 && this.traits.weight > 0.25 * this.traits.capacity ? 'pack' : 'none';
    // hero pass (gear on the body): the worn weapon at the belt or across the back, the shield slung in its own shape, the
    // quiver; gilt by how fine they are
    const hv = this.heroLook;
    if (hv && !this.dead) {
      const handsFree = !working && carry === 'none';
      d.gearTier = hv.weaponTier < 0 ? -1 : Math.max(hv.weaponTier, this.heldShield !== 'none' ? hv.shieldTier : 0);
      d.sheathed = handsFree && main === 'none' && this.heldWeapon !== 'none' ? this.heldWeapon : undefined;
      if (hv.back === 'quiver') d.back = 'quiver';
      else if (handsFree && (off === 'none' || off === 'torch') && this.heldShield !== 'none') d.back = 'shield';
      d.backShield = d.back === 'shield' ? this.heldShield : undefined;
    } else { d.sheathed = undefined; d.backShield = undefined; d.gearTier = undefined; }
    // what his horse wears when she stands by herself is what she wears under him (wilds/packs.ts)
    const arms = this.sim.services.wilds?.packs;
    if (arms) { const h = d.look.heraldry; arms.colour = h?.field ?? 0x7a2a22; arms.trap = h ? { charge: h.charge, pattern: h.pattern } : undefined; arms.war = d.look.armour !== 'none' || main === 'lance'; }
    if (mounted && b.mounted) {
      const ml = d.mount;
      if (ml) { ml.coat = b.mounted.coat; ml.anim = horse; ml.animTime = this.animT; ml.barding = b.mounted.barding; ml.plate = b.mounted.plate; ml.mail = b.mounted.mail; }
      else d.mount = { coat: b.mounted.coat, anim: horse, animTime: this.animT };
      const load = this.sim.services.hero?.active() ? (this.sim.services.wilds?.packs?.mask() ?? 1) & ~1 : 0;
      if (d.mount) d.mount.load = load || undefined;
    } else if (d.mount) d.mount = undefined;

    // keep the plain-data views current
    const bv = this.bodyView;
    bv.sitting = this.avatar.sitting;
    bv.climbing = b.rung !== null;
    bv.x = b.x; bv.y = b.y; bv.z = b.z; bv.yaw = b.yaw;
    // (only a navigation with wall-walks says whether he is on one; without, the storm's own idea of the wall stands)
    bv.walk = this.zone.nav.walkTopAt ? b.onWalk : undefined;
    bv.swim = b.swim;
  }

  private viewPlayer(): PlayerView | null {
    const p = this.sim.state.persons.get(this.personId);
    if (!p) return null;
    const v = this.playerView;
    v.personId = this.personId;
    v.x = this.draw.x; v.y = this.draw.y; v.z = this.draw.z; v.yaw = this.draw.yaw;
    v.mounted = this.avatar.mounted !== null;
    v.alive = !this.dead && !p.death;
    v.level = p.might?.level ?? 1;
    v.drawn = this.drawnWeapon;
    const sw = this.avatar.swim;
    v.water = sw ? { surface: sw.surface, under: sw.dive && this.avatar.y < sw.surface - 1.75 } : undefined;
    return v;
  }

  private viewFocus(): P2 {
    this.focusPoint.x = this.draw.x;
    this.focusPoint.z = this.draw.z;
    return this.focusPoint;
  }

  private viewMode(): ViewMode {
    if (this.switchFx && this.switchFx.t < SWITCH_MAP) return 'map';
    const j = this.journey;
    if (j && j.state.phase === 'travelling') return 'travel';
    // After a journey stops (an encounter, arrival, cancel) or a character switch the camera is still on the
    // map. Reading that back as "the map is open" would keep it there, so say 'street' until the renderer has
    // actually come down.
    if (this.streetPending) {
      if (this.cameraModeFn() !== 'map') this.streetPending = false;
      return 'street';
    }
    return this.cameraModeFn() === 'map' ? 'map' : 'street';
  }

  private viewMarkers(): readonly MapMarker[] {
    const p = this.person() ?? this.sim.state.persons.get(this.personId);
    const list = this.markerList;
    list.length = 0;
    if (!p) return list;
    const me = this.markers[0];
    const travelling = this.journey !== null && this.journey.state.phase === 'travelling';
    me.id = this.personId;
    me.kind = travelling ? 'party' : 'player';
    me.x = this.draw.x; me.z = this.draw.z;
    me.label = travelling ? 'Your party' : p.first;
    const k = this.world.kingdomAt(this.draw.x, this.draw.z);
    me.color = k ? k.color : 0xffd24a;
    list.push(me);
    // home and workplace change rarely: refreshed twice a second
    this.markerT -= 0.016;
    const st = this.sim.state;
    if (this.markerT <= 0) {
      this.markerT = 0.5;
      const hh = st.households.get(p.household);
      const hb = hh ? st.buildings.get(hh.home) : undefined;
      const home = this.markers[1];
      home.x = hb ? hb.x : 0; home.z = hb ? hb.z : 0;
      home.size = hb ? 1 : 0;
      const emp = this.economy.employment(this.personId);
      const wb = emp && emp.building !== undefined ? st.buildings.get(emp.building) : undefined;
      const work = this.markers[2];
      work.x = wb ? wb.x : 0; work.z = wb ? wb.z : 0;
      work.size = wb ? 1 : 0;
    }
    if (this.markers[1].size > 0) list.push(this.markers[1]);
    if (this.markers[2].size > 0) list.push(this.markers[2]);
    return list;
  }

  // ===========================================================================================
  // Small things
  // ===========================================================================================

  private person(): Person | undefined { return this.sim.state.persons.get(this.personId); }

  /** Walking into a shut door opens it before him (it swings to behind him), unless it is locked — which is said, now and then. */
  /** How much of the fight is in his blood, 1 … 0. */
  private battle = 0;
  private doorSaid = -1e9;
  private bumpDoor(b: BodyState): void {
    const doors = this.zone.doorBook;
    const hit = this.zone.nav.doorAgainst?.(b.x, b.z, b.y);
    if (!doors || !hit) return;
    const below = this.sim.services.below;
    if (below?.inside()) {
      const why = below.barred(hit.door);
      if (!why) doors.pass(hit.building, hit.door, 2.4);
      else if (this.sim.absDay - this.doorSaid > 0.004) { this.doorSaid = this.sim.absDay; this.notify('info', why); }
      return;
    }
    const bs = this.sim.state.buildings.get(hit.building);
    const me = this.sim.state.persons.get(this.personId);
    if (!bs || !me) return;
    const lock = doors.lockFor(me, bs, hit.door);
    if (lock.locked) {
      if (this.sim.absDay - this.doorSaid > 0.004) { this.doorSaid = this.sim.absDay; this.notify('info', `${lock.why} E knocks; hold E for other ways in.`); }
      return;
    }
    doors.pass(hit.building, hit.door, 2.4);
  }

  private notify(kind: SimEvents['notify']['kind'], text: string): void {
    this.sim.events.emit('notify', { kind, text, person: this.personId });
  }

  /** Tents within a few steps: their canvas stops him (sim/wilds/tents.ts). */
  private tentsNear: ReadonlyArray<{ x: number; z: number; rot: number; level: number }> = [];
  private readonly clothStop = (x0: number, z0: number, x1: number, z1: number): { x: number; z: number } | null => (this.poles && this.sim.services.below?.poles?.(x0, z0, x1, z1, this.avatar.mounted ? 0.7 : 0.3)) || canvasStop(this.tentsNear, x0, z0, x1, z1, this.avatar.mounted ? 0.7 : 0.3);
  /** A cage of poles stands somewhere (hero/caged.ts). */
  private poles = false;

  private readonly firmStop = (x0: number, z0: number, p: { x: number; z: number }, r: number, y: number, dt: number): boolean => this.zone.firm!(x0, z0, p, r, y, dt);

  private refreshTraits(p: Person): void {
    const t = this.traits;
    t.agility = p.trained.agi;
    t.endurance = p.trained.end;
    t.age = ageYears(p, this.sim.absDay);
    t.ridingLevel = skillOf(p, 'riding');
    t.hunger = Math.min(p.needs.hunger, p.needs.thirst ?? 1);
    t.rest = p.needs.rest;
    t.hp = p.health.hp; // H1: wounds slow the breath's return
    const inv = this.economy.inventory(p.id);
    t.weight = inv.weight;
    t.capacity = inv.capacity;
    const wilds = this.sim.services.wilds;
    // (the spare harness in his pack weighs on him too, unless it is on the horse)
    if (p.might) t.weight += wilds?.packs?.onHim?.() ?? 0;
    t.stride = wilds?.packs?.stride();
    if (this.avatar.mounted) this.avatar.mounted.burden = wilds?.packs?.pace();
    this.tentsNear = wilds?.tents?.about(this.avatar.x, this.avatar.z) ?? [];
    this.poles = !!this.sim.services.hero?.caged?.();
    // the weapon that comes out on G (a tool in the hand slot stays a tool)
    const main = inv.equipment.main;
    const good = main ? this.economy.good(parseItemKey(main).good) : undefined;
    const armed = !!good && good.category === 'weapon';
    this.heldWeapon = armed && good.held ? good.held : 'none';
    this.weaponName = armed && main ? this.economy.describe(main).replace(/^an? /, '') : '';
    this.heldShield = 'none';
    // hero pass (docs/HERO.md): the hero's worn gear is what comes out, not the goods in his pack
    const kit = p.might?.kit;
    this.heroLook = kit?.look ?? null;
    if (kit) {
      const w = kit.ranged || (kit.weapon === 'fists' ? '' : kit.weapon === 'axe' ? 'war_axe' : kit.weapon) || '';
      this.heldWeapon = (w || 'none') as HeldItem;
      this.weaponName = w ? (kit.name ?? w.replace(/_/g, ' ')) : '';
      this.heldShield = kit.ranged || (kit.shield && shieldState(this.sim.state, p.id, shieldKeyOf(p)) <= SPLIT) ? 'none' : kit.shield === 'shield' ? 'shield_round' : kit.shield === 'shield_heater' || kit.shield === 'shield_kite' ? kit.shield : 'none';
    }
    const tired = tiredFactor(p.needs.rest) * vigour(p);
    // weak with hunger or thirst he is slower on his feet as well
    if (p.might) t.stride = (t.stride ?? 1) * (0.55 + 0.45 * vigour(p));
    const max = Math.round(maxStamina(p.trained.end) * (tired + (Math.max(tired, BATTLE_BREATH) - tired) * this.battle));
    const s = this.avatar.stamina;
    if (max !== s.max) { s.value = s.max > 0 ? s.value * (max / s.max) : max; s.max = max; }
    this.dangerNear = this.sim.hostileNear();
  }

  private persistNow(force = false): void {
    const st = this.sim.state;
    const b = this.avatar;
    const id = this.personId;
    if (!id) return;
    const prev = this.persisted;
    const mount = b.mounted && b.mounted.animal >= 0 ? { animal: b.mounted.animal, coat: b.mounted.coat } : undefined;
    const moved = !prev || prev.person !== id || Math.hypot(prev.x - b.x, prev.z - b.z) > 0.75 || Math.abs(angleDiff(prev.yaw, b.yaw)) > 0.15
      || (prev.mount?.animal ?? -2) !== (mount?.animal ?? -2);
    if (!moved && !force) return;
    if (prev && !moved && Math.hypot(prev.x - b.x, prev.z - b.z) < 1e-9) return;
    const next: PlayerExt = { v: 1, person: id, x: Math.round(b.x * 100) / 100, z: Math.round(b.z * 100) / 100, yaw: Math.round(b.yaw * 100) / 100 };
    if (mount) next.mount = mount;
    if (prev && prev.person === next.person && prev.x === next.x && prev.z === next.z && prev.yaw === next.yaw && (prev.mount?.animal ?? -2) === (next.mount?.animal ?? -2)) return;
    this.persisted = next;
    st.ext[EXT_KEY] = next;
    st.touchExt(EXT_KEY);
  }

  dispose(): void {
    this.dismissParty();
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.zone.detachPlayer();
  }
}

/** How close to get before acting on a clicked thing (m). */
function goStop(t: TargetRef, range: number): number {
  switch (t.kind) {
    case 'ground': return 0.6;
    case 'person': case 'animal': return clamp(range * 0.7, 1.2, 2.2);
    case 'building': return 1.3;
    case 'strip': case 'parcel': return 0.8;
    case 'scatter': return 2.0;
    default: return 1.2;
  }
}

/** The point of a polygon's boundary (or inside it) closest to (x, z). */
export function nearestOnPolygon(poly: readonly P2[], x: number, z: number): P2 {
  let inside = false;
  let best: P2 = { x: poly[0].x, z: poly[0].z };
  let bd = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], c = poly[j];
    if ((a.z > z) !== (c.z > z) && x < ((c.x - a.x) * (z - a.z)) / (c.z - a.z) + a.x) inside = !inside;
    const abx = c.x - a.x, abz = c.z - a.z;
    const len2 = abx * abx + abz * abz;
    const t = len2 > 0 ? clamp(((x - a.x) * abx + (z - a.z) * abz) / len2, 0, 1) : 0;
    const px = a.x + abx * t, pz = a.z + abz * t;
    const d = (px - x) * (px - x) + (pz - z) * (pz - z);
    if (d < bd) { bd = d; best = { x: px, z: pz }; }
  }
  return inside ? { x, z } : best;
}

/** Plain words for the sim's refusal reasons. */
export function speedRefusal(reason?: string): string {
  switch (reason) {
    case 'too dangerous to hurry': return 'Too dangerous to hurry: an enemy is near.';
    case 'not during action': return 'Not now: you are in the middle of something.';
    case 'choose a successor first': return 'Choose who carries on first.';
    case 'the run is over': return 'The run is over.';
    default: return reason ?? 'Not now.';
  }
}

