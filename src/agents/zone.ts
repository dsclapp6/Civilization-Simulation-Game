// The detail zone: which people near the focus become agents (and when they fold back), the time
// sliced scan that finds them, the per-step update, the interpolated view of their draw items, and
// the ZoneApi the rest of the game talks to.
import { hallOf, type Hall } from './hallSpots';
import type { AnimalKind } from '../core/domain';
import { clamp, hash01 } from '../core/math';
import { SIM_DT } from '../core/time';
import type { AnimalDrawItem, CharacterDrawItem, SiegeWorkDrawItem, ViewMode } from '../core/view';
import type { TargetRef } from '../sim/actions';
import type { EconomyApi } from '../sim/economy/types';
import type { Simulation } from '../sim/sim';
import type { SocialApi } from '../sim/social/types';
import { ageYears, type Person, type PersonId } from '../sim/state';
import { kinshipLabel } from '../sim/api';
import { AnimalSystem } from './animals';
import { Agent, St } from './agent';
import { Mode } from './schedule';
import { endOrder, replan, stepAside, updateAgent } from './behaviour';
import { ADULT_RADIUS, CHILD_RADIUS, ENTER_RADIUS, LEAVE_RADIUS, NAV_BUILD_BUDGET_MS, PATH_BUDGET_MS, RIDER_RADIUS, SPAWN_BUDGET_MS } from './config';
import { SpatialHash } from './hash';
import { findInteractables } from './interact';
import { Nav } from './nav';
import type { Loaded } from './nav/interiors';
import { canJog, RIDER_COATS, runSpeed, walkSpeed } from './pace';
import { makePlate, type PlateContext } from './plates';
import { Places } from './places';
import { SiteWork } from './sites';
import { newIntent, Schedule, type Intent } from './schedule';
import { propsFor } from './props';
import { doorStand } from './geometry';
import { buildStations } from './stations';
import { PloughTeams, type PloughFront, type PloughStand } from './ploughteams';
import { WorkFx } from './workfx';
import { chainStepFx } from '../player/steps';
import type { AlertLevel, WildThing } from '../sim/wave3';

/** The colours of the horses the men of a place ride. */
const NO_THINGS: readonly WildThing[] = [];
import type {
  Activity, AgentOrder, InteractCandidate, MarkedPerson, MoveResult, SummonOpts, WallStation, Whereabouts, ZoneAgent, ZoneAnimal,
} from './types';
import { MAX_AGENTS } from './types';
import { DoorBook } from './doors';
import { Indoors } from './indoors';
import { seatNear, type Seat } from './seats';

export interface AgentsDeps { economy: EconomyApi; social: SocialApi }

export interface PlayerBody {
  person: PersonId;
  draw: CharacterDrawItem;
  x: number; z: number; yaw: number;
  vx: number; vz: number;
  tier: number;
  who: Person | null;
}

export interface ZoneStats {
  agents: number;
  visible: number;
  animals: number;
  byActivity: Record<string, number>;
  stepMs: number;
  stepMaxMs: number;
  agentMs: number;
  scanMs: number;
  spawnMs: number;
  candidates: number;
  spawned: number;
  despawned: number;
  pathSearches: number;
  pathFailures: number;
  pathAvgMs: number;
  pathMaxMs: number;
  pathPending: number;
  navTiles: number;
  navPending: number;
  navTileMaxMs: number;
}

const GRID_CAP = 24;

/** Those whose level is worth knowing before one draws on them. */
const FIGHTERS: ReadonlySet<string> = new Set(['soldier', 'man_at_arms', 'knight', 'sergeant', 'archer', 'crossbowman', 'squire', 'lord']);

export class Zone {
  readonly nav: Nav;
  readonly places: Places;
  readonly sched: Schedule;
  readonly fauna: AnimalSystem;
  /** The plough teams out in the fields near the focus (docs/WORKSHOPS.md). */
  readonly teams: PloughTeams = new PloughTeams(this);
  readonly social: SocialApi;
  readonly economy: EconomyApi;

  readonly agentsArr: Agent[] = [];
  /** Those above ground who were out by order when he went down (his men, a lord on the road): they are there again when he comes up. */
  private readonly above: Agent[] = [];
  private readonly byPerson = new Map<number, Agent>();
  readonly grid = new SpatialHash(512);
  readonly nbuf = new Int32Array(GRID_CAP);
  readonly I: Intent = newIntent();
  readonly door = { x: 0, z: 0, yaw: 0 };
  readonly mr: MoveResult = { x: 0, z: 0, blocked: false, wading: false };
  readonly doorNext = new Map<number, number>();
  readonly tmpP = { x: 0, z: 0 };

  now = 0;
  zoneT = 0;
  clockSpeed = 1;
  sepX = 0;
  sepZ = 0;
  focusX = 0;
  focusZ = 0;
  player: PlayerBody | null = null;
  debugLabels = false;
  /** Set when time jumped (skip, load, switch) so the next step re-places everyone. */
  needResync = true;
  private modeOff = false;
  /**
   * Nameplates: the marks set from outside (givers of tasks, "!"; people a task can be handed in to, "?"), the tracked person, and the
   * folk of open requests (refreshed about once a second).
   */
  private questHook: ReadonlySet<PersonId> = new Set();
  private turninHook: ReadonlySet<PersonId> = new Set();
  private questFolk: ReadonlySet<PersonId> = new Set();
  private trackedId: PersonId = 0;
  private plateCtx: PlateContext;
  /** People who went in at a door (or out of the settlement) ahead of the schedule: left alone until the schedule has them arrive too. */
  private readonly hidden = new Map<PersonId, number>();

  private candidates: Person[] = [];
  private scanIndex = 0;
  private candidateStep = -1000;
  private stepCount = 0;
  private lastGreetT = -100;
  private lastStepWall = 0;
  private readonly spawned = { n: 0, d: 0 };
  private readonly tmpIntent: Intent = newIntent();
  private zeroed = false;
  private readonly drawList: CharacterDrawItem[] = [];
  readonly stats: ZoneStats = {
    agents: 0, visible: 0, animals: 0, byActivity: {}, stepMs: 0, stepMaxMs: 0, agentMs: 0, scanMs: 0, spawnMs: 0, candidates: 0,
    spawned: 0, despawned: 0, pathSearches: 0, pathFailures: 0, pathAvgMs: 0, pathMaxMs: 0, pathPending: 0, navTiles: 0, navPending: 0, navTileMaxMs: 0,
  };

  constructor(readonly sim: Simulation, deps: AgentsDeps) {
    this.social = deps.social;
    this.economy = deps.economy;
    this.nav = new Nav(sim.world, sim.state, sim.view);
    this.places = new Places(sim.state, sim.world);
    this.sched = new Schedule({
      state: sim.state, world: sim.world, places: this.places, economy: deps.economy,
      sites: new SiteWork(() => sim.services.construction, deps.economy, () => sim.absDay),
      // civilization pass (wave B): prisoners are in their cells, a place on alert keeps its watch on the walls
      held: (person) => { const c = sim.services.law?.captivity(person); return c ? { settlement: c.settlement, building: c.led ? -1 : c.building } : sim.services.raids?.heldAt(person) ?? null; },
      alert: (settlement) => this.alertOf(settlement),
      posts: (settlement) => this.wallStations(settlement),
      teams: this.teams,
    });
    this.fauna = new AnimalSystem(this);
    this.work = new WorkFx((sfx, x, z, gain, reach) => sim.events.emit('noise', { sfx, x, z, gain, reach }));
    this.work.onKnock = (x, z, yaw, ahead) => sim.services.combat?.tap?.(x, z, yaw, ahead);
    chainStepFx(sim.view, this.work.queue);
    // interiors (docs/INTERIORS.md): the doors' leaves and the people inside the rooms drawn near the player
    this.doors = new DoorBook(sim.state, this.nav.interiors);
    this.nav.interiors.doorShut = (b, d) => this.doors.shut(b, d);
    // the doors the wall-walk goes through a tower by: they swing open before him, and are barred where no wall comes to them
    this.nav.onTowerDoor = (b, x, z) => {
      const l = this.nav.interiors.loaded.get(b);
      if (!l) return;
      const o = this.nav.interiors.toLocal(l, x, z, { x: 0, z: 0 });
      let best = -1, bd = 1.6;
      l.plan.doors.forEach((d, i) => { const r = Math.hypot(d.x - o.x, d.z - o.z); if (d.y > 5 && r < bd) { bd = r; best = i; } });
      this.doors.pass(b, best, 1.4);
    };
    this.doors.towerWay = (b, l, d) => {
      const o = this.nav.interiors.toWorld(l, d.x, d.z, { x: 0, z: 0 });
      return this.nav.walls.passesOf(b).some((q) => q.live && Math.hypot(q.x - o.x, q.z - o.z) < 1.6);
    };
    this.indoors = new Indoors(this, newIntent());
    this.plateCtx = { state: sim.state, world: sim.world, social: deps.social };
    // conversations refuse people the schedules have asleep indoors (SocialApi.setHooks merges into the current hooks)
    deps.social.setHooks?.({
      awakeHook: (person) => {
        const p = sim.state.persons.get(person);
        if (!p || p.death) return false;
        const a = this.byPerson.get(person);
        if (a) return true;
        return this.sched.whereabouts(p, sim.absDay).activity !== 'sleep';
      },
    });
    sim.events.on('skip', (e) => { if (e.phase !== 'start') this.needResync = true; });
    sim.events.on('playerSwitched', () => { this.needResync = true; });
    sim.events.on('runStarted', () => { this.needResync = true; });
  }

  /** What the strokes of people at work throw up, and what is heard of them (docs/WORKSHOPS.md). */
  readonly work: WorkFx;
  /** Every door's leaf (docs/INTERIORS.md). */
  readonly doors: DoorBook;
  /** The people inside the rooms drawn near the player. */
  readonly indoors: Indoors;
  get doorBook(): DoorBook { return this.doors; }

  get state() { return this.sim.state; }
  get world() { return this.sim.world; }
  /** What lies, grows and rolls in the open country within reach (sim/wilds), if the module is there. */
  wildThings(x: number, z: number, range: number): readonly WildThing[] {
    const all = this.sim.services.wilds?.near(x, z, range) ?? NO_THINGS;
    // (underground only the fallen: the bushes and wagons above are not there)
    const own = this.nav.under.at ? all.filter((t) => t.kind === 'body') : all;
    const more = this.sim.services.below?.near(x, z, range) ?? NO_THINGS;
    return more.length ? own.length ? [...own, ...more] : more : own;
  }

  // ---------------------------------------------------------------------------------------------
  // underground (docs/INTERIORS.md §Below)
  // ---------------------------------------------------------------------------------------------

  /** The place under the ground the player is in, or null. */
  get below(): Loaded | null { return this.nav.under.at; }

  /** May this body pass this door down there? (the keepers' keys, the locks he has opened: sim/hero/below.ts) */
  belowDoor: (person: PersonId, door: number) => boolean = () => true;

  /**
   * Down: the country above stands still and out of sight — its people and beasts leave the zone, those out by order wait where they
   * are — and the zone is the place below, peopled only by those who are summoned into it (with their height given).
   */
  goBelow(l: Loaded): void {
    for (const a of this.agentsArr) if (a.summoned && !a.dead && !this.nav.under.at) this.above.push(a);
    this.agentsArr.length = 0;
    this.byPerson.clear();
    this.doorNext.clear();
    this.teams.clear();
    this.fauna.clear();
    this.indoors.clear();
    this.doors.forget(l.id);
    this.nav.goUnder(l);
    this.needResync = false;
  }

  /** Up again: everybody is where the hour has them. */
  comeUp(): void {
    if (!this.nav.under.at) return;
    this.agentsArr.length = 0;
    this.byPerson.clear();
    this.indoors.clear();
    this.nav.goUnder(null);
    for (const a of this.above) if (!a.person.death && !this.byPerson.has(a.personId) && a.personId !== this.player?.person) { a.dead = false; this.agentsArr.push(a); this.byPerson.set(a.personId, a); }
    this.above.length = 0;
    this.needResync = true;
  }

  /** The step below: nobody comes or goes by his day; the doors open to those who may pass them. */
  private stepBelow(dt: number): void {
    this.updateFocus();
    this.updatePlayer(dt);
    this.doors.step(dt, this.now);
    this.indoors.step(dt);
    this.rebuildGrid();
    const l = this.nav.under.at!, arr = this.agentsArr, loc = this.tmpP;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.dead) continue;
      a.distFocus = Math.hypot(a.x - this.focusX, a.z - this.focusZ);
      if (a.person.death) { a.dead = true; continue; }
      updateAgent(this, a, dt);
      if ((this.stepCount + a.personId) % 90 === 7) this.refreshLook(a);
      this.nav.interiors.toLocal(l, a.x, a.z, loc);
      for (let k = 0; k < l.plan.doors.length; k++) {
        const d = l.plan.doors[k];
        if (d.outer || (a.st !== St.Walk && a.vel === 0 && !this.sim.services.combat?.isFighting(a.personId)) || Math.hypot(d.x - loc.x, d.z - loc.z) > 1.1) continue;
        if (this.belowDoor(a.personId, k)) this.doors.pass(l.id, k);
      }
    }
    this.compact();
    this.nav.queue.process(PATH_BUDGET_MS);
  }

  // ---------------------------------------------------------------------------------------------
  // focus and player
  // ---------------------------------------------------------------------------------------------

  private updateFocus(): void {
    const p = this.player;
    if (p) {
      this.focusX = p.draw.x; this.focusZ = p.draw.z;
    } else {
      const f = this.sim.view.focus();
      this.focusX = f.x; this.focusZ = f.z;
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (!p) return;
    const d = p.draw;
    p.vx = (d.x - p.x) / dt; p.vz = (d.z - p.z) / dt;
    p.x = d.x; p.z = d.z; p.yaw = d.yaw;
    if (!p.who || p.who.id !== p.person) p.who = this.state.persons.get(p.person) ?? null;
    p.tier = p.who ? p.who.rankTier : 2;
  }

  // ---------------------------------------------------------------------------------------------
  // the step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const t0 = performance.now();
    this.stepCount++;
    this.now = this.sim.absDay;
    this.zoneT += dt;
    this.clockSpeed = this.sim.clock.speed;
    this.lastStepWall = t0;
    this.zeroed = false;
    if (this.nav.under.at) { this.stepBelow(dt); this.recordStats(performance.now() - t0); return; }
    const mode: ViewMode = this.sim.view.mode();
    if (mode === 'travel' || mode === 'map') {
      if (this.agentsArr.length > 0 || this.fauna.count > 0) this.clearAll();
      this.modeOff = true;
      return;
    }
    this.updateFocus();
    if (this.modeOff || this.needResync) { this.modeOff = false; this.resync(); }
    // navigation upkeep (tiles around the focus, new buildings, felled trees)
    const speedScale = 1 / Math.sqrt(Math.max(1, this.clockSpeed));
    this.nav.update(this.focusX, this.focusZ, NAV_BUILD_BUDGET_MS * speedScale, this.stepCount % 40 === 0);
    this.updatePlayer(dt);
    this.doors.step(dt, this.now);
    this.indoors.step(dt);
    if (this.stepCount % 20 === 3) this.refreshQuestFolk();
    if (this.stepCount % 20 === 9) this.syncAlerts();
    // bodies
    const tA = performance.now();
    this.rebuildGrid();
    const arr = this.agentsArr;
    const fx = this.focusX, fz = this.focusZ;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.dead) continue;
      const dx = a.x - fx, dz = a.z - fz;
      a.distFocus = Math.sqrt(dx * dx + dz * dz);
      if (a.person.death) { a.dead = true; continue; }
      if (a.distFocus > LEAVE_RADIUS && !a.summoned) { a.dead = true; continue; }
      // Stagger only settled, distant AI. Keep movement, deadlines, speech, orders,
      // arrivals and every interaction at full precision. The clock still advances.
      const period = a.distFocus > 140 ? 4 : a.distFocus > 70 ? 2 : 1;
      if (period > 1 && (this.stepCount + a.personId) % period !== 0 &&
          a.control === 'ai' && a.st === St.Idle && a.mode === Mode.Stay && !a.summoned &&
          a.speech === null && !a.mounted && a.overlay === '' && this.now < a.replanAt &&
          a.timer > dt && !a.speed && a.group < 0 &&
          (a.tx - a.x) ** 2 + (a.tz - a.z) ** 2 < 0.16) {
        a.timer -= dt;
        a.draw.animTime += dt * this.clockSpeed;
        a.dx = a.dy = a.dz = 0;
      } else updateAgent(this, a, dt);
      // The behaviour RNG counter can stay unchanged for many ticks.
      if (!a.dead && (this.stepCount + a.personId) % 90 === 7) this.refreshLook(a);
    }
    this.compact();
    this.stats.agentMs = performance.now() - tA;
    // finding and adding people
    const tS = performance.now();
    this.scan(speedScale);
    this.stats.scanMs = performance.now() - tS;
    this.nav.queue.process(PATH_BUDGET_MS * speedScale);
    // the array was compacted and may have grown: the animals look people up by slot
    this.rebuildGrid();
    this.teams.step(dt);
    this.fauna.step(dt);
    this.recordStats(performance.now() - t0);
  }

  private rebuildGrid(): void {
    const g = this.grid;
    g.clear();
    const arr = this.agentsArr;
    for (let i = 0; i < arr.length; i++) g.insert(arr[i].x, arr[i].z);
  }

  private compact(): void {
    const arr = this.agentsArr;
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.dead) {
        this.byPerson.delete(a.personId);
        this.nav.queue.cancel(a.personId);
        this.spawned.d++;
        continue;
      }
      arr[w++] = a;
    }
    arr.length = w;
  }

  private recordStats(ms: number): void {
    const s = this.stats;
    s.stepMs = s.stepMs * 0.95 + ms * 0.05;
    if (ms > s.stepMaxMs) s.stepMaxMs = ms;
    s.agents = this.agentsArr.length;
    s.animals = this.fauna.count;
    s.candidates = this.candidates.length;
    s.spawned = this.spawned.n; s.despawned = this.spawned.d;
    const f = this.nav.finder;
    s.pathSearches = f.searches; s.pathFailures = f.failures; s.pathAvgMs = f.searches ? f.totalMs / f.searches : 0; s.pathMaxMs = f.maxMs;
    s.pathPending = this.nav.queue.pending;
    s.navTiles = this.nav.grid.tilesBuilt; s.navTileMaxMs = this.nav.grid.maxTileMs;
  }

  /** Counts agents by activity (dev overlay; call a few times a second at most). */
  tally(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const a of this.agentsArr) { const k = a.st === St.Walk ? 'walking' : a.activity; out[k] = (out[k] ?? 0) + 1; }
    this.stats.byActivity = out;
    this.stats.navPending = this.nav.grid.pendingTiles(this.focusX, this.focusZ);
    return out;
  }

  // ---------------------------------------------------------------------------------------------
  // finding people
  // ---------------------------------------------------------------------------------------------

  private gatherCandidates(): void {
    const list = this.candidates;
    list.length = 0;
    const st = this.state;
    const fx = this.focusX, fz = this.focusZ;
    const day = Math.floor(this.now);
    const playerId = this.player ? this.player.person : -1;
    for (const s of this.world.settlements) {
      const radius = ENTER_RADIUS + 40 + s.radius;
      if ((s.x - fx) ** 2 + (s.z - fz) ** 2 > radius * radius) continue;
      for (const p of st.residentsOf(s.id)) if (p.id !== playerId) list.push(p);
      // a market town draws visitors from the villages round about
      if (s.market) {
        for (const fid of this.places.feedersOf(s.id)) {
          for (const p of st.residentsOf(fid)) if (p.id !== playerId && this.sched.maybeMarketGoer(p, day)) list.push(p);
        }
      }
    }
    this.candidateStep = this.stepCount;
    if (this.scanIndex >= list.length) this.scanIndex = 0;
  }

  private scan(speedScale: number): void {
    if (this.stepCount - this.candidateStep > 36 || this.candidates.length === 0 && this.stepCount - this.candidateStep > 8) this.gatherCandidates();
    const list = this.candidates;
    const n = list.length;
    if (n === 0) return;
    const t0 = performance.now();
    const slice = Math.max(24, Math.ceil(n / 20));
    let spawnedNow = 0;
    for (let k = 0; k < slice; k++) {
      if (this.scanIndex >= n) this.scanIndex = 0;
      const p = list[this.scanIndex++];
      if (p.death || this.byPerson.has(p.id)) continue;
      if (this.consider(p, false)) spawnedNow++;
      if (spawnedNow >= 6 || performance.now() - t0 > SPAWN_BUDGET_MS * speedScale) break;
    }
    this.stats.spawnMs = performance.now() - t0;
  }

  /** Someone appears at a door (out of a building): the nearest door of a loaded inside within 2.5 m opens and swings to. */
  private passDoorNear(x: number, z: number): void {
    const loc = { x: 0, z: 0 };
    for (const l of this.nav.interiors.all) {
      if (Math.abs(l.x - x) > 25 || Math.abs(l.z - z) > 25) continue;
      this.nav.interiors.toLocal(l, x, z, loc);
      l.plan.doors.forEach((d, i) => {
        if (!d.outer || d.kind === 'small') return;
        if (Math.hypot(d.sx - loc.x, d.sz - loc.z) < 2.5) this.doors.pass(l.id, i);
      });
    }
  }

  /** A person has gone indoors or away before the schedule says they have arrived: the scan must not put them back in the street. */
  hide(person: PersonId, until: number): void {
    this.hidden.set(person, until);
    if (this.hidden.size > 600) for (const [id, t] of this.hidden) if (t < this.now) this.hidden.delete(id);
  }

  // ---------------------------------------------------------------------------------------------
  // towns on alert (docs/CIV.md §9): how a place stands, its fortifications, the posts of its watch
  // ---------------------------------------------------------------------------------------------

  private readonly alerts = new Map<number, { t: number; level: AlertLevel }>();
  private readonly postCache = new Map<number, { key: number; list: WallStation[] }>();
  private fortsSeen = -1;

  /** How a settlement stands now (the military module's answer, looked at once a second at most): 'peace' without the module. */
  alertOf(settlement: number): AlertLevel {
    const hit = this.alerts.get(settlement);
    if (hit && this.zoneT - hit.t < 1 && this.zoneT >= hit.t) return hit.level;
    let level: AlertLevel = 'peace';
    try { level = this.sim.services.military?.alertOf?.(settlement) ?? 'peace'; } catch { level = 'peace'; }
    if (hit && hit.level !== level) this.alertChanged(settlement);
    this.alerts.set(settlement, { t: this.zoneT, level });
    return level;
  }

  /** The level of a place changed: its people look at their day again at once (the bell rings, the watch goes to the walls). */
  private alertChanged(settlement: number): void {
    for (const a of this.agentsArr) if (a.person.settlement === settlement && a.control === 'ai') a.replanAt = 0;
  }

  /** The posts on a settlement's fortifications (stable until its buildings change). */
  wallStations(settlement: number): readonly WallStation[] {
    const key = this.sim.state.buildingRevision * 1009 + this.sim.state.buildings.size;
    const hit = this.postCache.get(settlement);
    if (hit && hit.key === key) return hit.list;
    const list = buildStations(this.sim.state, this.sim.world, settlement);
    if (this.postCache.size > 400) this.postCache.clear();
    this.postCache.set(settlement, { key, list });
    return list;
  }

  /** Once a second: the fortifications' state from the view (gates shut or broken, breaches) into the navigation, and the levels of the places near. */
  private syncAlerts(): void {
    const view = this.sim.view;
    const v = view.fortsVersion ? view.fortsVersion() : 0;
    if (v !== this.fortsSeen) {
      this.fortsSeen = v;
      this.nav.applyForts(view.forts ? view.forts() : []);
    }
    // the places whose people are in the zone, so a change reaches them within the second
    const done = new Set<number>();
    for (const a of this.agentsArr) {
      const s = a.person.settlement;
      if (done.has(s)) continue;
      done.add(s);
      this.alertOf(s);
    }
  }

  /** Looks at one person; adds an agent if they are outdoors within range. Returns true if added. */
  private consider(p: Person, force: boolean): boolean {
    const I = this.tmpIntent;
    const until = this.hidden.get(p.id);
    if (until !== undefined) { if (until > this.now) return false; this.hidden.delete(p.id); }
    this.sched.intent(p, this.now, I);
    if (I.away) return false;
    let x = I.x, z = I.z;
    if (I.travel < 1) { x = I.prevX + (I.x - I.prevX) * I.travel; z = I.prevZ + (I.z - I.prevZ) * I.travel; }
    else if (I.indoors) return false;
    const dx = x - this.focusX, dz = z - this.focusZ;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d > ENTER_RADIUS && !force) return false;
    if (this.agentsArr.reduce((n, q) => n + (q.summoned ? 0 : 1), 0) >= MAX_AGENTS) {
      // full: replace the farthest body when this one is clearly nearer
      let far: Agent | null = null, fd = 0;
      for (const a of this.agentsArr) if (!a.dead && a.control === 'ai' && a.distFocus > fd) { fd = a.distFocus; far = a; }
      if (!far || fd < d + 30) return false;
      far.dead = true;
    }
    const out = this.tmpP;
    // a post on a wall or a tower is where it is (the ground beside it would put the man at the foot of the wall)
    const post = I.travel >= 1 && I.elev > 0;
    if (post) { out.x = x; out.z = z; } else if (!this.nav.nearestWalkable(x, z, 8, out)) return false;
    this.add(p, out.x, out.z, d, post ? I.elev : 0);
    // just out of a door: it opens behind them (docs/INTERIORS.md)
    if (I.travel < 0.2) this.passDoorNear(out.x, out.z);
    return true;
  }

  private add(p: Person, x: number, z: number, dist: number, elev = 0): Agent {
    const view = this.sim.view;
    const cached = view.appearance.get(this.state, p, this.now);
    const draw: CharacterDrawItem = {
      id: p.id, x, y: this.nav.groundY(x, z), z, yaw: hash01(p.id, 5) * 6.283, look: cached.look, lookVersion: cached.version,
      mainHand: 'none', offHand: 'none', back: 'none', carry: 'none', anim: 'idle', animTime: hash01(p.id, 6) * 5, moveSpeed: 0, highlight: 0,
    };
    const a = new Agent(p, draw);
    a.elev = elev;
    a.x = x; a.z = z; a.y = draw.y + elev; draw.y = a.y; a.yaw = draw.yaw;
    a.age = ageYears(p, this.now);
    a.tier = p.rankTier;
    a.radius = a.age < 12 ? CHILD_RADIUS : ADULT_RADIUS;
    this.setPace(a);
    a.distFocus = dist;
    a.spawnedAt = this.zoneT;
    a.counter = (p.id * 13) | 0;
    a.progX = x; a.progZ = z;
    a.replanAt = 0;
    this.agentsArr.push(a);
    this.byPerson.set(p.id, a);
    this.spawned.n++;
    this.refreshPlate(a);
    replan(this, a, true);
    return a;
  }

  refreshLook(a: Agent): void {
    const c = this.sim.view.appearance.get(this.state, a.person, this.now);
    if (c.version !== a.draw.lookVersion) { a.draw.look = c.look; a.draw.lookVersion = c.version; }
    a.age = ageYears(a.person, this.now);
    a.tier = a.person.rankTier;
    this.setPace(a);
    this.refreshPlate(a);
  }

  /** The person's own walking and running pace and whether they may jog when late (age, build, health: pace.ts). */
  private setPace(a: Agent): void {
    a.baseSpeed = walkSpeed(a.person, a.age);
    a.runSpeed = runSpeed(a.person, a.age);
    a.canRun = canJog(a.person, a.age);
  }

  // ---------------------------------------------------------------------------------------------
  // nameplates (plates.ts)
  // ---------------------------------------------------------------------------------------------

  /** The quest mark over a person: "?" when something can be handed in to them, "!" when they have a task for the player. */
  private questMark(id: PersonId): 'quest' | 'turnin' | undefined {
    if (this.turninHook.has(id)) return 'turnin';
    return this.questHook.has(id) || this.questFolk.has(id) ? 'quest' : undefined;
  }

  /** Works out the plate of an agent (who they are to the player) and puts it on the draw item unless they are speaking. */
  refreshPlate(a: Agent): void {
    const viewer = this.state.persons.get(this.state.run.playerId) ?? null;
    a.plate = makePlate(this.plateCtx, viewer, a.person, this.questMark(a.personId) ?? false, a.personId === this.trackedId);
    if (a.speech === null) this.showPlate(a);
  }

  /** Writes the plate into the draw item (a debug label replaces the name). */
  showPlate(a: Agent): void {
    const p = a.plate;
    const d = a.draw;
    if (!p) return;
    d.label = this.debugLabels ? `${a.person.first}: ${a.intentLabel}` : p.name;
    d.sublabel = p.sub || undefined;
    d.labelTone = p.tone;
    d.labelRange = p.range;
    d.mark = p.mark;
    // the strength of a man at arms shows over his head: an outlaw's from afar, an honest soldier's when one stands before him
    const q = a.person, hero = this.sim.services.hero;
    const foe = q.career === 'outlaw' || p.tone === 'enemy' || !!q.flags.outlaw;
    if (hero && (foe || FIGHTERS.has(q.career))) {
      const l = hero.levelFor(q.id);
      if (l > 0) { const b = d.badge ?? (d.badge = { level: l }); b.level = l; b.foe = foe; b.hp = undefined; b.struck = undefined; } else d.badge = undefined;
    } else d.badge = undefined;
    a.plateOn = true;
  }

  /** Open requests of the happenings module are tasks for the player: their askers carry the quest mark. */
  private refreshQuestFolk(): void {
    const h = this.sim.services.happenings as unknown as { openRequests?: () => ReadonlyArray<{ from: PersonId }> } | undefined;
    let next: Set<PersonId> | null = null;
    if (h?.openRequests) {
      try { for (const r of h.openRequests()) (next ??= new Set()).add(r.from); } catch { next = null; }
    }
    const cur = this.questFolk;
    const same = (next?.size ?? 0) === cur.size && (next === null || [...next].every((id) => cur.has(id)));
    if (same) return;
    this.questFolk = next ?? new Set();
    this.refreshMarks();
  }

  private refreshMarks(): void {
    for (const a of this.agentsArr) {
      if (a.dead || !a.plate) continue;
      const mark = this.questMark(a.personId) ?? (a.personId === this.trackedId ? 'track' : undefined);
      if (mark === a.plate.mark) continue;
      this.refreshPlate(a);
    }
  }

  setQuestGivers(ids: readonly PersonId[]): void {
    this.questHook = new Set(ids);
    this.turninHook = new Set();
    this.refreshMarks();
  }

  /** The full set of quest marks (docs/CIV.md §1): replaces the previous marks, both kinds. */
  setQuestMarks(marks: ReadonlyArray<{ person: PersonId; kind: 'quest' | 'turnin' }>): void {
    const quest = new Set<PersonId>(), turnin = new Set<PersonId>();
    for (const m of marks) (m.kind === 'turnin' ? turnin : quest).add(m.person);
    this.questHook = quest;
    this.turninHook = turnin;
    this.refreshMarks();
  }

  private readonly marked: MarkedPerson[] = [];
  private markedStep = -1;

  /**
   * The people with a quest mark and where they are, for the compass and the minimap: agents in the zone where they stand, everyone
   * else where their schedule has them (inside a building, or beyond the zone). Reused between calls within a step.
   */
  markedPeople(): ReadonlyArray<MarkedPerson> {
    if (this.markedStep === this.stepCount) return this.marked;
    this.markedStep = this.stepCount;
    const out = this.marked;
    let n = 0;
    const put = (person: PersonId, kind: 'quest' | 'turnin'): void => {
      const p = this.state.persons.get(person);
      if (!p || p.death) return;
      const a = this.byPerson.get(person);
      let m = out[n];
      if (!m) { m = { person, kind, x: 0, z: 0, inZone: false, indoors: false }; out[n] = m; }
      m.person = person; m.kind = kind;
      if (a && !a.dead) { m.x = a.x; m.z = a.z; m.inZone = true; m.indoors = false; }
      else {
        const w = this.sched.whereabouts(p, this.sim.absDay);
        m.x = w.x; m.z = w.z; m.inZone = false; m.indoors = w.indoors;
      }
      n++;
    };
    for (const id of this.turninHook) put(id, 'turnin');
    for (const id of this.questHook) if (!this.turninHook.has(id)) put(id, 'quest');
    for (const id of this.questFolk) if (!this.turninHook.has(id) && !this.questHook.has(id)) put(id, 'quest');
    out.length = n;
    return out;
  }

  setTrackedPerson(id: PersonId): void {
    this.trackedId = id;
    this.refreshMarks();
  }

  /** Forgets everyone and places people where their schedules say they are now. */
  resync(): void {
    this.needResync = false;
    if (this.nav.under.at) return;
    this.hidden.clear();
    this.clearAll();
    this.now = this.sim.absDay;
    this.updateFocus();
    this.nav.prepare(this.focusX, this.focusZ);
    this.gatherCandidates();
    // (the plough teams first: they say where their men are)
    this.teams.look();
    // full scan, nearest first (so a crowded square cannot push the people beside the player out)
    const found: Array<{ p: Person; d: number }> = [];
    const I = this.tmpIntent;
    for (const p of this.candidates) {
      // (one who was called out is still here, clearAll keeps him: he is not to stand in the street a second time)
      if (p.death || this.byPerson.has(p.id)) continue;
      this.sched.intent(p, this.now, I);
      if (I.away) continue;
      let x = I.x, z = I.z;
      if (I.travel < 1) { x = I.prevX + (I.x - I.prevX) * I.travel; z = I.prevZ + (I.z - I.prevZ) * I.travel; }
      else if (I.indoors) continue;
      const d = Math.hypot(x - this.focusX, z - this.focusZ);
      if (d <= ENTER_RADIUS) found.push({ p, d });
    }
    found.sort((a, b) => a.d - b.d);
    const out = this.tmpP;
    for (let i = 0; i < found.length && this.agentsArr.reduce((n, q) => n + (q.summoned ? 0 : 1), 0) < MAX_AGENTS; i++) {
      const p = found[i].p;
      this.sched.intent(p, this.now, I);
      let x = I.x, z = I.z;
      if (I.travel < 1) { x = I.prevX + (I.x - I.prevX) * I.travel; z = I.prevZ + (I.z - I.prevZ) * I.travel; }
      const post = I.travel >= 1 && I.elev > 0;
      if (post) { out.x = x; out.z = z; } else if (!this.nav.nearestWalkable(x, z, 8, out)) continue;
      this.add(p, out.x, out.z, found[i].d, post ? I.elev : 0);
    }
    this.rebuildGrid();
    this.fauna.resync();
  }

  clearAll(): void {
    this.teams.clear();
    // summoned people and animals outlive resyncs: they belong to the game, not to the schedules
    const keep = this.agentsArr.filter((a) => a.summoned && !a.dead);
    this.agentsArr.length = 0;
    this.byPerson.clear();
    for (const a of keep) { this.agentsArr.push(a); this.byPerson.set(a.personId, a); }
    this.nav.queue.clear();
    this.doorNext.clear();
    this.fauna.clear();
    this.indoors.clear();
  }

  // ---------------------------------------------------------------------------------------------
  // steering helpers (used by behaviours)
  // ---------------------------------------------------------------------------------------------

  /** Sets (sepX, sepZ): the velocity (m/s) with which `a` is pushed off bodies that are too close. */
  separation(a: Agent): void {
    let sx = 0, sz = 0;
    const hx = Math.sin(a.yaw), hz = Math.cos(a.yaw);
    const n = this.grid.query(a.x, a.z, 2.2, this.nbuf);
    const arr = this.agentsArr;
    for (let k = 0; k < n; k++) {
      const b = arr[this.nbuf[k]];
      if (b === a || b.dead) continue;
      const dx = a.x - b.x, dz = a.z - b.z;
      const d2 = dx * dx + dz * dz;
      // people of lower rank make room for those of higher rank
      const diff = clamp(b.tier - a.tier, -2, 3);
      const rr = a.radius + b.radius + 0.32 + (diff > 0 ? 0.28 * diff : 0);
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 0.02;
      const push = (rr - d) / rr;
      const w = (diff > 0 ? 1.5 + 0.4 * diff : diff < 0 ? 0.55 : 1) * 1.6;
      if (d2 < 1e-6) { sx += (hash01(a.personId, b.personId) - 0.5) * w; sz += (hash01(b.personId, a.personId) - 0.5) * w; continue; }
      sx += (dx / d) * push * w; sz += (dz / d) * push * w;
      // one right ahead: both keep to their own right, and so get past each other
      const on = -(dx * hx + dz * hz) / d;
      if (on > 0.5) { sx -= hz * push * w * on; sz += hx * push * w * on; }
    }
    const p = this.player;
    if (p) {
      const dx = a.x - p.x, dz = a.z - p.z;
      const d2 = dx * dx + dz * dz;
      const diff = clamp(p.tier - a.tier, -2, 3);
      const rr = a.radius + 0.3 + 0.35 + (diff > 0 ? 0.35 * diff : 0);
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (rr - d) / rr;
        const w = (diff > 0 ? 2.2 : 1.4) * 1.6;
        sx += (dx / d) * push * w; sz += (dz / d) * push * w;
        const on = -(dx * hx + dz * hz) / d;
        if (on > 0.5) { sx -= hz * push * w * on; sz += hx * push * w * on; }
      }
    }
    this.sepX = sx; this.sepZ = sz;
  }

  /**
   * Bodies are firm (docs/INTERIORS.md §Solid things): the step from (x0, z0) to `p` of a body of radius `r` with its feet at `y` is held
   * out of the people and beasts there. Two that already overlap may part, never go deeper. `ease` < 1: he squeezes by. Returns whom he met.
   */
  bodies(x0: number, z0: number, p: { x: number; z: number }, r: number, y: number, self: Agent | null, beast: { id: number; leader?: number } | null, ease = 1): Agent | true | null {
    let met: Agent | true | null = null;
    const hold = (bx: number, bz: number, br: number): boolean => {
      const dx = p.x - bx, dz = p.z - bz, rr = (r + br) * ease, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) return false;
      const eff = Math.min(rr, Math.hypot(x0 - bx, z0 - bz)), d = Math.sqrt(d2);
      if (d >= eff - 1e-4) return false;
      if (d < 1e-4) { p.x = x0; p.z = z0; } else { p.x = bx + (dx / d) * eff; p.z = bz + (dz / d) * eff; }
      return true;
    };
    const n = this.grid.query(p.x, p.z, r + 1, this.bbuf), arr = this.agentsArr;
    for (let k = 0; k < n; k++) {
      const b = arr[this.bbuf[k]];
      if (!b || b === self || b.dead || !b.visible || Math.abs(b.y - y) > 1.2 || (beast && beast.leader === b.personId)) continue;
      const an = b.draw.anim;
      if (an === 'fall' || an === 'dead' || an === 'sleep') continue;
      if (hold(b.x, b.z, b.mounted ? 0.6 : 0.22)) met = b;
    }
    const pl = this.player;
    if ((self || beast) && pl && Math.abs(pl.draw.y - y) < 1.2 && beast?.leader !== pl.person && hold(pl.x, pl.z, pl.draw.mount ? 0.6 : 0.25)) met = met ?? true;
    for (const b of this.fauna.near(p.x, p.z)) {
      if (b === beast || b.claimed || b.dead || (self && b.leader === self.personId)) continue;
      const br = b.info.radius * 0.85;
      if (br > 0.2 && hold(b.x, b.z, br)) met = met ?? true;
    }
    return met;
  }
  /** The free seat nearest a place (docs/INTERIORS.md §Sitting). */
  seatNear(x: number, z: number, y: number, reach: number): Seat | null { return seatNear(this, x, z, y, reach); }
  /** The alehouse whose tables stand here, or −1. */
  houseBy(x: number, z: number): number {
    let best = -1, bd = 16;
    for (const b of this.state.buildings.values()) {
      if (b.kind !== 'tavern' && b.kind !== 'alehouse' && b.kind !== 'brewhouse') continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) { bd = d; best = b.id; }
    }
    return best;
  }
  /** Where the player sits (he keeps it as what he turns to), or null. */
  sitting: { x: number; z: number } | null = null;
  /** The house at whose bed (his own) the player stands, or −1 (app/interior.ts). */
  bedside: (() => number) | null = null;
  private readonly bbuf = new Int32Array(GRID_CAP);
  private pressT = 0;
  private pressAt = -1;

  /** The player's step among people and beasts, out of doors and in: those he walks at step aside, and in a crush he works his way through. */
  firm(x0: number, z0: number, p: { x: number; z: number }, r: number, y: number, dt: number): boolean {
    const ease = this.pressT > 2 ? Math.max(0.35, 1 - (this.pressT - 2) * 0.9) : 1;
    const hx = p.x - x0, hz = p.z - z0, h = Math.hypot(hx, hz) || 1;
    const who = this.bodies(x0, z0, p, r, y, null, null, ease);
    const inn = this.indoors.firm(x0, z0, p, r * 0.8, y, ease);
    if (!who && !inn) { if (this.zoneT - this.pressAt > 0.4) this.pressT = 0; return false; }
    this.pressT += dt; this.pressAt = this.zoneT;
    if (who && who !== true && this.pressT > 0.3 && !this.sim.services.combat?.isFighting(who.personId)) stepAside(this, who, hx / h, hz / h);
    return true;
  }

  /** Where a person's body is (agent or the player), or null. */
  positionOf(person: PersonId): { x: number; z: number } | null {
    const a = this.byPerson.get(person);
    if (a) { this.tmpP.x = a.x; this.tmpP.z = a.z; return this.tmpP; }
    const p = this.player;
    if (p && p.person === person) { this.tmpP.x = p.x; this.tmpP.z = p.z; return this.tmpP; }
    const ins = this.indoors.positionOf(person);
    if (ins) { this.tmpP.x = ins.x; this.tmpP.z = ins.z; return this.tmpP; }
    return null;
  }

  /** Where a person is, which way they face and how fast they go (the player's body or an agent), or null; reused between calls. */
  motionOf(person: PersonId): { x: number; z: number; yaw: number; speed: number } | null {
    const m = this.motion;
    const a = this.byPerson.get(person);
    if (a) { m.x = a.x; m.z = a.z; m.yaw = a.yaw; m.speed = a.st === St.Walk ? a.speed : 0; return m; }
    const p = this.player;
    if (p && p.person === person) { m.x = p.x; m.z = p.z; m.yaw = p.yaw; m.speed = Math.hypot(p.vx, p.vz); return m; }
    return null;
  }
  private readonly motion = { x: 0, z: 0, yaw: 0, speed: 0 };

  canGreet(): boolean { return this.zoneT - this.lastGreetT > 1.4; }

  isKin(a: Agent, other: Person | null): boolean {
    if (!other) return false;
    return kinshipLabel(this.state, a.person, other) !== '';
  }

  /** Says a line for the player passing by, from the social module's barks (it may stay silent). */
  greet(a: Agent, situation: 'greet' | 'greet_superior' | 'greet_kin'): void {
    const p = this.player;
    if (!p) return;
    // nobody passes the time of day while the walls are being stormed
    if ((a.person.settlement >= 0 && this.alertOf(a.person.settlement) === 'assault') || this.sim.services.combat?.isFighting(p.person)) return;
    let text: string | null = null;
    try { text = this.social.bark(a.personId, situation, p.person); } catch { text = null; }
    if (text) { this.say(a.personId, text, 3.4); this.lastGreetT = this.zoneT; }
  }

  // ---------------------------------------------------------------------------------------------
  // the view
  // ---------------------------------------------------------------------------------------------

  /** Frame interpolation: how far into the next step the frame is, and whether the sim is running at all. */
  private frame(): { alpha: number; live: boolean } {
    const since = (performance.now() - this.lastStepWall) * 0.001;
    const live = since < 0.25 && !this.sim.clock.paused;
    // the sim's own carry-over into the next sub-step (a fake sim without it: the wall clock since the last step, as before)
    const frac = (this.sim as { stepFraction?: number }).stepFraction;
    this.frameAlpha = live ? clamp(frac ?? since * this.clockSpeed / SIM_DT, 0, 1) : 0;
    this.frameLive = live;
    return { alpha: this.frameAlpha, live };
  }
  private frameAlpha = 0;
  private frameLive = false;

  viewAnimals(): readonly AnimalDrawItem[] {
    const { alpha, live } = this.frame();
    return this.fauna.view(alpha, live);
  }

  /** Draw items of the player and everyone visible, positions extrapolated to the frame's time. */
  viewCharacters(): readonly CharacterDrawItem[] {
    const list = this.drawList;
    list.length = 0;
    if (this.player) list.push(this.player.draw);
    const { alpha, live } = this.frame();
    const arr = this.agentsArr;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.dead || !a.visible) continue;
      const d = a.draw;
      d.x = a.x + a.dx * alpha; d.z = a.z + a.dz * alpha; d.y = a.y + a.dy * alpha;
      d.yaw = a.yaw;
      if (!live) d.moveSpeed = 0;
      list.push(d);
    }
    this.indoors.drawItems(list, live);
    return list;
  }

  // ---------------------------------------------------------------------------------------------
  // ZoneApi
  // ---------------------------------------------------------------------------------------------

  agents(): readonly ZoneAgent[] { return this.agentsArr; }
  agent(person: PersonId): ZoneAgent | null { return this.byPerson.get(person) ?? null; }
  /** The person's body, for the zone's own systems. */
  agentOf(person: PersonId): Agent | null { return this.byPerson.get(person) ?? null; }

  /** The plough and yoke of every team near the player, and how far each has turned its strip (SimView.ploughing). */
  viewPloughs(): { gear: readonly SiegeWorkDrawItem[]; fronts: readonly PloughFront[] } {
    const { alpha } = this.frame();
    this.ploughView.gear = this.teams.drawGear(alpha); this.ploughView.fronts = this.teams.fronts();
    return this.ploughView;
  }
  private readonly ploughView: { gear: readonly SiegeWorkDrawItem[]; fronts: readonly PloughFront[] } = { gear: [], fronts: [] };
  /** The player at the stilts of a team they plough with: where the plough has them (the controller puts them there), or null. */
  ploughStand(): PloughStand | null { return this.teams.heroStand(); }
  animals(): readonly ZoneAnimal[] { return this.fauna.list(); }

  whereabouts(person: PersonId, absDay?: number): Whereabouts {
    const p = this.state.persons.get(person);
    if (!p) return { activity: 'idle', settlement: -1, building: -1, indoors: false, x: 0, z: 0, label: 'Unknown' };
    return this.sched.whereabouts(p, absDay ?? this.sim.absDay);
  }

  interactables(x: number, z: number, yaw: number, range: number, out: InteractCandidate[]): InteractCandidate[] {
    return findInteractables(this, x, z, yaw, range, out);
  }

  /** Idempotent: holding an agent already held just refreshes who they face and the safety timeout. */
  hold(person: PersonId, face?: PersonId): void {
    const a = this.byPerson.get(person);
    if (!a || a.control === 'script') return;
    a.control = 'held'; a.heldFace = face ?? 0; a.heldUntil = this.zoneT + 900;
    a.st = St.Idle; a.pathN = a.pathI = 0; a.overlay = '';
    this.nav.queue.cancel(person);
  }

  release(person: PersonId): void {
    const a = this.byPerson.get(person);
    if (!a || a.control !== 'held') return;
    a.control = 'ai'; a.replanAt = 0; a.sig = 0; a.heldFace = 0;
  }

  command(person: PersonId, order: AgentOrder): void {
    let a = this.byPerson.get(person);
    if (!a) {
      const p = this.state.persons.get(person);
      if (!p || p.death) return;
      const w = this.sched.whereabouts(p, this.now);
      if (this.nav.under.at || Math.hypot(w.x - this.focusX, w.z - this.focusZ) > 500) return;
      a = this.add(p, w.x, w.z, Math.hypot(w.x - this.focusX, w.z - this.focusZ));
    }
    if (order.kind === 'resume') { endOrder(a); return; }
    a.control = 'script'; a.order = order; a.orderT = 0;
    a.st = St.Idle; a.pathN = a.pathI = 0; a.overlay = '';
    a.draw.carry = 'none';
    // an order that tracks a person starts with a fresh path
    a.apT = 0; a.apX = a.apZ = 1e9;
    this.nav.queue.cancel(person);
  }

  summon(person: PersonId, x: number, z: number, yaw = 0, opts?: SummonOpts): void {
    const p = this.state.persons.get(person);
    if (!p || p.death || (this.player && this.player.person === person)) return;
    // underground nobody walks in from the country above: only those put there, at their height
    if (this.nav.under.at && (opts?.y === undefined || Math.abs(opts.y - this.nav.under.groundY(x, z)) > 3)) return;
    let a = this.byPerson.get(person);
    if (!a) a = this.add(p, x, z, Math.hypot(x - this.focusX, z - this.focusZ));
    // (his own day may have him elsewhere: he is here because he was called)
    a.dead = false; a.wantIn = a.wantAway = a.wantUp = false;
    a.summoned = true; a.control = 'script'; a.order = null; a.orderT = 0;
    a.x = x; a.z = z; a.y = this.nav.groundY(x, z); a.yaw = yaw;
    a.elev = opts?.y !== undefined && !this.nav.under.at ? opts.y - a.y : 0;
    a.y += a.elev;
    a.st = St.Idle; a.pathN = a.pathI = 0; a.overlay = '';
    a.vel = 0; a.msm = 0; a.rideTo = 0;
    this.nav.queue.cancel(person);
    this.dress(a, opts);
  }

  /** How a summoned person looks: on a horse (drawn under them, ridden at the order's gait) and what they hold. */
  private dress(a: Agent, o: SummonOpts | undefined): void {
    a.mounted = !!o?.mounted;
    if (o?.coat !== undefined) a.mountCoat = o.coat;
    a.radius = a.mounted ? RIDER_RADIUS : a.age < 12 ? CHILD_RADIUS : ADULT_RADIUS;
    const d = a.draw;
    if (o?.main !== undefined) d.mainHand = o.torch ? 'torch' : o.main;
    else if (o?.torch) d.mainHand = 'torch';
    if (o?.off !== undefined) d.offHand = o.off;
    d.carry = 'none';
    if (a.mounted) { d.anim = 'ride_idle'; d.mount = { coat: a.mountCoat, anim: 'idle', animTime: d.animTime }; }
    else d.mount = undefined;
  }

  /** Where the horses of a place are kept nearest a point (its stable, else the lord's seat or the barracks), within a short walk, or null. */
  horsesAt(settlement: number, x: number, z: number): { x: number; z: number; yaw: number } | null {
    const sp = this.places.of(settlement);
    if (!sp) return null;
    let best: { x: number; z: number; yaw: number } | null = null, bd = 160;
    for (const b of [...(sp.byKind.get('stable') ?? []), sp.lordSeat, sp.first('barracks')]) {
      if (!b) continue;
      const q = doorStand(b, { x: 0, z: 0, yaw: 0 }, 2.4), d = Math.hypot(q.x - x, q.z - z);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  /** On his horse for a duty of his own day (a patrol, a turn at the quintain). */
  saddleUp(a: Agent): void {
    a.mounted = true; a.radius = RIDER_RADIUS; a.vel = 0; a.rideTo = 0;
    a.mountCoat = RIDER_COATS[Math.floor(hash01(a.personId, 77) * RIDER_COATS.length) % RIDER_COATS.length];
    a.draw.anim = 'ride_idle'; a.draw.mount = { coat: a.mountCoat, anim: 'idle', animTime: a.draw.animTime };
  }
  unsaddle(a: Agent): void {
    a.mounted = false; a.radius = a.age < 12 ? CHILD_RADIUS : ADULT_RADIUS; a.vel = 0; a.rideTo = 0;
    a.draw.mount = undefined; a.draw.anim = 'idle';
  }

  hall(building: number, guards: number): Hall | null {
    const b = this.state.buildings.get(building);
    return b && !this.nav.under.at && this.nav.interiors.enabled ? hallOf(this.nav.interiors, b, guards) : null;
  }

  dismiss(person: PersonId): void {
    const a = this.byPerson.get(person);
    if (!a || !a.summoned) return;
    a.summoned = false; a.dead = true;
    // a rider gone from the street does not reappear at his post a moment later in plain sight
    if (a.mounted) this.hide(person, this.now + 0.05);
    a.mounted = false; a.draw.mount = undefined;
  }

  summonAnimal(kind: AnimalKind, x: number, z: number, hostile: boolean): number { return this.nav.under.at ? 0 : this.fauna.summon(kind, x, z, hostile); }
  dismissAnimal(id: number): void { this.fauna.dismiss(id); }
  slayAnimal(id: number): void { this.fauna.slay(id); }
  frighten(x: number, z: number, range: number): void { this.fauna.bolt(x, z, range); }
  claimAnimal(id: number): boolean { return this.fauna.claim(id); }
  leadAnimal(id: number, person: PersonId): { ok: boolean; reason?: string } {
    return this.fauna.lead(id, person, this.state.persons.get(person)?.household ?? 0);
  }
  releaseLed(id: number): boolean { return this.fauna.unlead(id); }
  ledBy(person: PersonId): readonly ZoneAnimal[] { return this.fauna.ledBy(person); }
  releaseAnimal(id: number, x: number, z: number, yaw: number): void { this.fauna.release(id, x, z, yaw); }
  callHorse(person: PersonId): { ok: boolean; reason?: string; eta?: number; animal?: number } { return this.fauna.callHorse(person); }

  say(person: PersonId, text: string, seconds = 3): void {
    const a = this.byPerson.get(person);
    if (!a) return;
    // the spoken line takes the place of the nameplate while it lasts
    a.speech = text; a.speechUntil = this.zoneT + seconds;
    const d = a.draw;
    d.label = text; d.sublabel = undefined; d.mark = undefined;
    a.plateOn = false;
  }

  attachPlayer(person: PersonId, draw: CharacterDrawItem): void {
    const a = this.byPerson.get(person);
    if (a) { a.dead = true; this.compact(); }
    const far = Math.hypot(draw.x - this.focusX, draw.z - this.focusZ) > 60;
    this.player = { person, draw, x: draw.x, z: draw.z, yaw: draw.yaw, vx: 0, vz: 0, tier: 2, who: this.state.persons.get(person) ?? null };
    if (far) this.needResync = true;
  }

  detachPlayer(): void {
    this.player = null;
  }

  propsFor(person: PersonId, activity: Activity) {
    return propsFor(this.state.persons.get(person), activity);
  }

  targetOfAgent(a: Agent): TargetRef { return { kind: 'person', id: a.personId }; }
}

/** Walking speed (m/s) by age, agility and health (kept for callers of the old name; see pace.ts). */
export function baseSpeed(p: Person, age: number): number {
  return walkSpeed(p, age);
}
