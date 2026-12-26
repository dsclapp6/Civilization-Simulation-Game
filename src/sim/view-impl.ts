// SimView implementation (core/view.ts): what the renderer sees each frame. Objects and arrays are
// reused between calls. In this wave the "street" shows the player and their household standing
// at the door of their home; wave 2 replaces `characters()` with real agents.
import { BUILDINGS } from '../content/types';
import type { P2 } from '../core/math';
import { yawTo } from '../core/math';
import { DAY_SECONDS, isNight, toDate } from '../core/time';
import type {
  AnimalDrawItem, BannerView, TorchView, BuildingView, CharacterDrawItem, ClockView, FloatText, FallView, FortView, FxEvent, Heraldry, MapMarker, PlayerView, FlyerView, SwimmerView, ProjectileDrawItem,
  SiegeWorkDrawItem, PloughingView, SimView, StripTask, StripView, ViewMode, WeatherView, LeadView, WorldMarker, WorldPropView, PropKnock,
} from '../core/view';
import type { WorldModel } from '../world/types';
import { AppearanceCache } from './appearance';
import { bannerSpots, type BannerSpot } from './banners';
import { torchSpots, type TorchSpot } from './torches';
import type { Clock } from './clock';
import { armsOfPlace } from './heraldry';
import type { BuildingState, GameState, Person } from './state';
import { fullName } from './state';
import { weatherView, type WeatherSample } from './weather';

/** Wave 2 modules plug their live data into the view (agents, player, travel…). Unset = built-in fallback. */
export interface ViewSources {
  characters?: () => readonly CharacterDrawItem[];
  animals?: () => readonly AnimalDrawItem[];
  projectiles?: () => readonly ProjectileDrawItem[];
  drainFx?: () => readonly FxEvent[];
  player?: () => PlayerView | null;
  focus?: () => P2;
  mode?: () => ViewMode;
  mapMarkers?: () => readonly MapMarker[];
  worldProps?: () => readonly WorldPropView[];
  worldPropsVersion?: () => number;
  worldMarkers?: () => readonly WorldMarker[];
  lead?: () => LeadView | null;
  drainFloaters?: () => readonly FloatText[];
  /** The numbers of the player's fights (combat/arena.ts). */
  drainNumbers?: () => readonly FloatText[];
  drainKnocks?: () => readonly PropKnock[];
  swimmers?: () => readonly SwimmerView[];
  flyers?: () => readonly FlyerView[];
  /** Strips with a task under way and how far it has got (economy/stripfeed.ts); `stripWorkVersion` moves when that changes visibly. */
  stripWork?: () => ReadonlyArray<{ id: number; task: StripTask; work: number }>;
  stripWorkVersion?: () => number;
  /** Civilization pass (military/combat): siege works in the zone, gates and breaches. */
  siegeWorks?: () => readonly SiegeWorkDrawItem[];
  /** The plough teams' gear and how far each has turned its strip (agents/ploughteams.ts). */
  ploughing?: () => PloughingView;
  forts?: () => readonly FortView[];
  falls?: () => readonly FallView[];
  fortsVersion?: () => number;
}

export interface ViewHost {
  readonly state: GameState;
  readonly world: WorldModel;
  readonly clock: Clock;
  readonly services?: { military?: { holderOf?(settlement: number): number; lordHouse?(settlement: number): number } };
}

const EMPTY_ANIMALS: readonly AnimalDrawItem[] = [];
const EMPTY_PROJECTILES: readonly ProjectileDrawItem[] = [];
const EMPTY_FX: readonly FxEvent[] = [];
const EMPTY_PROPS: readonly WorldPropView[] = [];
const EMPTY_MARKERS: readonly WorldMarker[] = [];
const EMPTY_FLOATERS: readonly FloatText[] = [];
const NO_PLOUGHS: PloughingView = { gear: [], fronts: [] };
const EMPTY_WORKS: readonly SiegeWorkDrawItem[] = [];
const EMPTY_FORTS: readonly FortView[] = [];
const NO_KNOCKS: readonly PropKnock[] = [];
const NO_FLYERS: readonly FlyerView[] = [];
const NO_SWIMMERS: readonly SwimmerView[] = [];
const EMPTY_FALLS: readonly FallView[] = [];

/** Buildings that fly a flag of their own: the lord's of the place where their owner bears no arms. */
const FLAGGED: ReadonlySet<string> = new Set(['manor_house', 'gatehouse', 'tower', 'watchtower', 'motte', 'keep_stone', 'great_hall', 'palace', 'barracks', 'guildhall', 'library']);
/** How far round the focus the flags of a place are listed (m beyond its edge). */
const BANNER_RANGE = 620;
/** How far round the focus torches are listed (m). */
const TORCH_RANGE = 420;

/** World position in front of a building's door (door is on local +z, yaw `rot`). */
export function doorPoint(b: BuildingState, extra = 1.5): { x: number; z: number; yaw: number } {
  const d = BUILDINGS[b.kind].d;
  const dx = Math.sin(b.rot), dz = Math.cos(b.rot);
  return { x: b.x + dx * (d / 2 + extra), z: b.z + dz * (d / 2 + extra), yaw: b.rot };
}

export class SimViewImpl implements SimView {
  readonly appearance = new AppearanceCache();
  private readonly sources: ViewSources = {};

  /** Install (or with undefined, remove) a live data source for one part of the view. */
  setSource<K extends keyof ViewSources>(key: K, fn: ViewSources[K] | undefined): void {
    if (fn) this.sources[key] = fn; else delete this.sources[key];
  }

  private readonly clockView: ClockView = {
    absDay: 0, dayFraction: 0, season: 0, year: 1, dayOfSeason: 1, isNight: false, calendarRate: 1, speed: 1, paused: false, skipping: null,
  };
  private readonly weatherViewObj: WeatherView = {
    cloud: 0, rain: 0, snow: 0, fog: 0, windX: 0, windZ: 0, temperature: 10, snowCover: 0,
  };
  private readonly weatherScratch: WeatherSample = { cloud: 0, rain: 0, snow: 0, fog: 0, windX: 0, windZ: 0, temperature: 10 };
  private lastWeatherDay = NaN;
  private readonly playerView: PlayerView = { personId: 0, x: 0, y: 0, z: 0, yaw: 0, mounted: false, alive: true };
  private readonly focusPoint: P2 = { x: 0, z: 0 };
  private readonly drawItems = new Map<number, CharacterDrawItem>();
  private readonly drawList: CharacterDrawItem[] = [];
  private readonly othersScratch: Person[] = [];
  private readonly markers: MapMarker[] = [{ id: 0, kind: 'player', x: 0, z: 0, color: 0xffd24a, size: 1 }];

  private buildingList: BuildingView[] = [];
  private readonly buildingViews = new Map<number, BuildingView>();
  private buildingsVer = 0;
  private lastBuildingRev = -1;

  private stripList: StripView[] = [];
  private readonly stripViews = new Map<number, StripView & { stage: number }>();
  private stripsVer = 0;
  private lastStripRev = -1;
  private lastStripDay = NaN;
  private lastWorkVer = -1;
  private workIds: number[] = [];

  private readonly felledSet = new Set<number>();
  private felledVer = 0;

  constructor(private readonly host: ViewHost) {
    this.appearance.armsAt = (sid) => this.armsAt(sid);
    const ids = host.state.ext['felled'];
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'number') this.felledSet.add(id);
  }

  get world(): WorldModel { return this.host.world; }

  // ---- clock & weather ----
  clock(): ClockView {
    const c = this.host.clock;
    const v = this.clockView;
    const d = toDate(c.absDay);
    v.absDay = c.absDay;
    v.dayFraction = d.dayFraction;
    v.season = d.season;
    v.year = d.year;
    v.dayOfSeason = d.dayOfSeason;
    v.isNight = isNight(c.absDay);
    v.calendarRate = c.calendarRate();
    v.speed = c.speed;
    v.paused = c.paused;
    v.skipping = c.skip ? c.skip.kind : null;
    return v;
  }

  weather(): WeatherView {
    const day = this.host.clock.absDay;
    if (day !== this.lastWeatherDay) {
      this.lastWeatherDay = day;
      const p = this.playerPosition();
      const alt = p ? this.world.heightAt(p.x, p.z) : 0;
      weatherView(this.host.state.seed, day, this.host.state.weather.snowCover, alt, this.weatherScratch, this.weatherViewObj);
    }
    return this.weatherViewObj;
  }

  mode(): ViewMode { return this.sources.mode ? this.sources.mode() : 'street'; }

  // ---- player ----
  private playerPerson(): Person | undefined {
    const st = this.host.state;
    return st.persons.get(st.run.playerId);
  }

  /** The door of the player's home building (or the settlement centre). */
  private playerPosition(): { x: number; z: number; yaw: number } | null {
    const st = this.host.state;
    const p = this.playerPerson();
    if (!p) return null;
    const hh = st.households.get(p.household);
    const b = hh ? st.buildings.get(hh.home) : undefined;
    if (b) return doorPoint(b, 1.4);
    const s = this.world.settlements.find((x) => x.id === p.settlement);
    return s ? { x: s.x, z: s.z, yaw: 0 } : { x: 0, z: 0, yaw: 0 };
  }

  player(): PlayerView | null {
    if (this.sources.player) return this.sources.player();
    const st = this.host.state;
    const p = this.playerPerson();
    if (!p) return null;
    const pos = this.playerPosition();
    if (!pos) return null;
    const v = this.playerView;
    v.personId = p.id;
    v.x = pos.x;
    v.z = pos.z;
    v.y = this.world.heightAt(pos.x, pos.z);
    v.yaw = pos.yaw;
    v.mounted = false;
    v.alive = !p.death && st.run.phase !== 'over';
    return v;
  }

  focus(): P2 {
    if (this.sources.focus) return this.sources.focus();
    const pos = this.playerPosition();
    if (pos) { this.focusPoint.x = pos.x; this.focusPoint.z = pos.z; }
    return this.focusPoint;
  }

  // ---- characters ----
  private drawItemFor(p: Person): CharacterDrawItem {
    let item = this.drawItems.get(p.id);
    if (!item) {
      item = {
        id: p.id, x: 0, y: 0, z: 0, yaw: 0, look: this.appearance.get(this.host.state, p, this.host.clock.absDay).look, lookVersion: 0,
        mainHand: 'none', offHand: 'none', back: 'none', carry: 'none', anim: 'idle', animTime: 0, moveSpeed: 0, highlight: 0,
      };
      this.drawItems.set(p.id, item);
    }
    return item;
  }

  characters(): readonly CharacterDrawItem[] {
    if (this.sources.characters) return this.sources.characters();
    const st = this.host.state;
    const list = this.drawList;
    list.length = 0;
    const player = this.playerPerson();
    if (!player) return list;
    const day = this.host.clock.absDay;
    const door = this.playerPosition();
    if (!door) return list;
    const hh = st.households.get(player.household);
    const others = this.othersScratch;
    others.length = 0;
    if (hh) {
      for (const id of hh.members) {
        const m = st.persons.get(id);
        if (m && !m.death && m.id !== player.id) others.push(m);
      }
    }
    const t = day * DAY_SECONDS;
    const fill = (p: Person, x: number, z: number, yaw: number, highlight: 0 | 3): void => {
      const item = this.drawItemFor(p);
      const cached = this.appearance.get(st, p, day);
      item.x = x;
      item.z = z;
      item.y = this.world.heightAt(x, z);
      item.yaw = yaw;
      if (item.look !== cached.look) item.look = cached.look;
      item.lookVersion = cached.version;
      item.anim = p.id === player.id ? 'idle' : 'idle';
      item.animTime = t;
      item.moveSpeed = 0;
      item.highlight = highlight;
      item.label = highlight === 3 ? undefined : p.first;
      list.push(item);
    };
    fill(player, door.x, door.z, door.yaw, 3);
    // the household stands in a loose fan in front of the door
    const n = others.length;
    for (let i = 0; i < n; i++) {
      const a = door.yaw + (i - (n - 1) / 2) * 0.5;
      const r = 3.2 + (i % 2) * 1.3;
      const x = door.x + Math.sin(a) * r;
      const z = door.z + Math.cos(a) * r;
      fill(others[i], x, z, yawTo(x, z, door.x, door.z), 0);
    }
    // forget people who are no longer around so the pool stays small
    if (this.drawItems.size > 96) {
      const keep = new Set(list.map((c) => c.id));
      for (const id of this.drawItems.keys()) if (!keep.has(id)) this.drawItems.delete(id);
    }
    return list;
  }

  animals(): readonly AnimalDrawItem[] { return this.sources.animals ? this.sources.animals() : EMPTY_ANIMALS; }
  projectiles(): readonly ProjectileDrawItem[] { return this.sources.projectiles ? this.sources.projectiles() : EMPTY_PROJECTILES; }
  drainFx(): readonly FxEvent[] { return this.sources.drainFx ? this.sources.drainFx() : EMPTY_FX; }

  // ---- buildings ----
  private refreshBuildings(): void {
    const st = this.host.state;
    this.refreshArms();
    if (st.buildingRevision === this.lastBuildingRev && this.armsVer === this.lastBuildingArms) return;
    this.lastBuildingRev = st.buildingRevision;
    this.lastBuildingArms = this.armsVer;
    const list: BuildingView[] = [];
    for (const b of st.buildings.values()) {
      let v = this.buildingViews.get(b.id);
      if (!v) {
        v = {
          id: b.id, kind: b.kind, level: b.level, x: b.x, z: b.z, rot: b.rot, culture: b.culture, seed: b.seed,
          settlement: b.settlement, construction: b.construction, damage: b.damage, onFire: b.onFire, occupied: b.occupied,
        };
        this.buildingViews.set(b.id, v);
      }
      v.kind = b.kind; v.level = b.level; v.construction = b.construction; v.damage = b.damage;
      v.onFire = b.onFire; v.occupied = b.occupied;
      const house = b.owner ? st.houses.get(b.owner) : undefined;
      const arms = house?.heraldry ?? (FLAGGED.has(b.kind) ? this.armsAt(b.settlement) : undefined);
      if (arms) { v.ownerColor = arms.field; v.ownerArms = arms; } else { delete v.ownerColor; delete v.ownerArms; }
      list.push(v);
    }
    this.buildingList = list;
    this.buildingsVer++;
  }

  buildingsVersion(): number { this.refreshBuildings(); return this.buildingsVer; }
  buildings(): readonly BuildingView[] { this.refreshBuildings(); return this.buildingList; }

  // ---- the lords' arms and flags (heraldry.ts, banners.ts) ----
  private readonly arms = new Map<number, Heraldry>();
  private armsHour = NaN;
  private armsVer = 0;
  private lastBuildingArms = -1;
  private readonly spots = new Map<number, { key: number; list: BannerSpot[] }>();
  private bannerList: BannerView[] = [];
  private bannerKey = '';
  private bannersVer = 0;

  private armsTitles = -1;
  /** Something happened that may have changed who holds a place (a storm, a surrender): look again now, not at the next hour. */
  lordsChanged(): void { this.armsHour = -1; }

  /** Once an hour of the calendar, and when a title or a place changes hands: who holds each place, and so whose arms it shows. */
  private refreshArms(): void {
    const hour = Math.floor(this.host.clock.absDay * 24);
    const titles = this.host.state.titleRevision;
    if (hour === this.armsHour && titles === this.armsTitles) return;
    this.armsHour = hour;
    this.armsTitles = titles;
    const mil = this.host.services?.military;
    let changed = false;
    for (const s of this.world.settlements) {
      // (only a holder who is not its lord: a lord's own arms come by his title, a vassal's before his liege's)
      const holder = mil?.holderOf?.(s.id) ?? 0, taken = holder && holder !== mil?.lordHouse?.(s.id) ? holder : 0;
      const a = armsOfPlace(this.host.state, this.world, s, this.host.clock.absDay, taken), was = this.arms.get(s.id);
      if (was && was.field === a.field && was.charge === a.charge && was.pattern === a.pattern) continue;
      this.arms.set(s.id, a);
      changed = true;
    }
    if (changed) this.armsVer++;
  }

  /** The arms flown over a settlement. */
  armsAt(settlement: number): Heraldry | undefined { this.refreshArms(); return this.arms.get(settlement); }

  /** Where the flags of a place stand (made again when its buildings change). */
  bannersOf(settlement: number): readonly BannerSpot[] {
    const s = this.world.settlements[settlement];
    if (!s) return [];
    const list = this.host.state.buildingsAt.get(settlement) ?? [];
    let key = list.length;
    for (const b of list) key = (Math.imul(key, 31) + b.id) | 0;
    let c = this.spots.get(settlement);
    if (!c || c.key !== key) this.spots.set(settlement, (c = { key, list: bannerSpots(this.world, s, list) }));
    return c.list;
  }

  private refreshBanners(): void {
    this.refreshArms();
    const f = this.focus();
    // (looked at again when the focus has gone a good way, a lord has changed or something was built)
    const key = `${Math.round(f.x / 80)}:${Math.round(f.z / 80)}:${this.armsVer}:${this.host.state.buildingRevision}`;
    if (key === this.bannerKey) return;
    this.bannerKey = key;
    const list: BannerView[] = [];
    for (const s of this.world.settlements) {
      if (Math.hypot(s.x - f.x, s.z - f.z) > s.radius + BANNER_RANGE) continue;
      const arms = this.arms.get(s.id);
      if (arms) for (const b of this.bannersOf(s.id)) list.push({ ...b, settlement: s.id, arms });
    }
    const same = list.length === this.bannerList.length && list.every((b, i) => { const o = this.bannerList[i]; return o.x === b.x && o.z === b.z && o.form === b.form && o.arms === b.arms; });
    if (same) return;
    this.bannerList = list;
    this.bannersVer++;
  }

  // ---- torches ----
  private readonly torchCache = new Map<number, { key: number; list: TorchSpot[] }>();
  private torchKey = '';
  private torchList: TorchView[] = [];
  private torchVer = 1;

  /** Where the torches of a place stand (made again when its buildings change). */
  torchesOf(settlement: number): readonly TorchSpot[] {
    const s = this.world.settlements[settlement];
    if (!s) return [];
    const list = this.host.state.buildingsAt.get(settlement) ?? [];
    let key = list.length;
    for (const b of list) key = (Math.imul(key, 31) + b.id + (b.construction >= 1 ? 7 : 0)) | 0;
    let c = this.torchCache.get(settlement);
    if (!c || c.key !== key) this.torchCache.set(settlement, (c = { key, list: torchSpots(this.world, s, list.filter((b) => b.construction >= 1 || b.kind !== 'wall'), this.bannersOf(settlement)) }));
    return c.list;
  }

  private refreshTorches(): void {
    const f = this.focus();
    const key = `${Math.round(f.x / 60)}:${Math.round(f.z / 60)}:${this.host.state.buildingRevision}`;
    if (key === this.torchKey) return;
    this.torchKey = key;
    const list: TorchView[] = [];
    for (const s of this.world.settlements) {
      if (Math.hypot(s.x - f.x, s.z - f.z) > s.radius + TORCH_RANGE) continue;
      for (const t of this.torchesOf(s.id)) if (Math.hypot(t.x - f.x, t.z - f.z) < TORCH_RANGE + 60) list.push(t);
    }
    if (list.length === this.torchList.length && list.every((t, i) => t === this.torchList[i])) return;
    this.torchList = list;
    this.torchVer++;
  }
  torchesVersion(): number { this.refreshTorches(); return this.torchVer; }
  torches(): readonly TorchView[] { this.refreshTorches(); return this.torchList; }

  bannersVersion(): number { this.refreshBanners(); return this.bannersVer; }
  banners(): readonly BannerView[] { this.refreshBanners(); return this.bannerList; }

  // ---- strips ----
  private refreshStrips(): void {
    const st = this.host.state;
    const day = Math.floor(this.host.clock.absDay);
    const workVer = this.sources.stripWorkVersion ? this.sources.stripWorkVersion() : 0;
    if (st.stripRevision === this.lastStripRev && day === this.lastStripDay && workVer === this.lastWorkVer) return;
    const revChanged = st.stripRevision !== this.lastStripRev;
    this.lastStripRev = st.stripRevision;
    this.lastStripDay = day;
    let changed = revChanged || this.stripList.length === 0;
    if (this.stripViews.size === 0) {
      const list: StripView[] = [];
      const worldStrips = new Map(this.world.strips.map((w) => [w.id, w] as const));
      for (const s of st.strips.values()) {
        const ws = worldStrips.get(s.id);
        const v = { id: s.id, poly: ws ? ws.poly : [], crop: s.crop, growth: s.growth, state: s.state, stage: 0 };
        this.stripViews.set(s.id, v);
        list.push(v);
      }
      this.stripList = list;
    }
    for (const s of st.strips.values()) {
      const v = this.stripViews.get(s.id);
      if (!v) continue;
      const stage = Math.min(3, Math.floor(s.growth * 4));
      if (stage !== v.stage) { v.stage = stage; changed = true; }
      v.crop = s.crop; v.growth = s.growth; v.state = s.state;
    }
    if (workVer !== this.lastWorkVer) {
      // the strips with a task under way: the ones that had one and no longer do are cleared
      this.lastWorkVer = workVer;
      for (const id of this.workIds) { const v = this.stripViews.get(id); if (v) { delete v.task; delete v.work; } }
      this.workIds.length = 0;
      const list = this.sources.stripWork ? this.sources.stripWork() : [];
      for (const it of list) {
        const v = this.stripViews.get(it.id);
        if (!v) continue;
        v.task = it.task; v.work = it.work;
        this.workIds.push(it.id);
      }
      changed = true;
    }
    if (changed) this.stripsVer++;
  }

  stripsVersion(): number { this.refreshStrips(); return this.stripsVer; }
  strips(): readonly StripView[] { this.refreshStrips(); return this.stripList; }

  // ---- clarity & feedback sources (empty unless a module installs them) ----
  worldPropsVersion(): number { return this.sources.worldPropsVersion ? this.sources.worldPropsVersion() : 0; }
  worldProps(): readonly WorldPropView[] { return this.sources.worldProps ? this.sources.worldProps() : EMPTY_PROPS; }
  lead(): LeadView | null { return this.sources.lead ? this.sources.lead() : null; }
  worldMarkers(): readonly WorldMarker[] { return this.sources.worldMarkers ? this.sources.worldMarkers() : EMPTY_MARKERS; }
  drainFloaters(): readonly FloatText[] {
    const a = this.sources.drainFloaters ? this.sources.drainFloaters() : EMPTY_FLOATERS, b = this.sources.drainNumbers ? this.sources.drainNumbers() : EMPTY_FLOATERS;
    return b.length === 0 ? a : a.length === 0 ? b : [...a, ...b];
  }
  drainKnocks(): readonly PropKnock[] { return this.sources.drainKnocks ? this.sources.drainKnocks() : NO_KNOCKS; }
  ploughing(): PloughingView { return this.sources.ploughing ? this.sources.ploughing() : NO_PLOUGHS; }
  siegeWorks(): readonly SiegeWorkDrawItem[] { return this.sources.siegeWorks ? this.sources.siegeWorks() : EMPTY_WORKS; }
  swimmers(): readonly SwimmerView[] { return this.sources.swimmers ? this.sources.swimmers() : NO_SWIMMERS; }
  flyers(): readonly FlyerView[] { return this.sources.flyers ? this.sources.flyers() : NO_FLYERS; }
  falls(): readonly FallView[] { return this.sources.falls ? this.sources.falls() : EMPTY_FALLS; }
  forts(): readonly FortView[] { return this.sources.forts ? this.sources.forts() : EMPTY_FORTS; }
  fortsVersion(): number { return this.sources.fortsVersion ? this.sources.fortsVersion() : 0; }

  // ---- felled scatter ----
  felledVersion(): number { return this.felledVer; }
  felled(): ReadonlySet<number> { return this.felledSet; }
  /** Records trees/rocks removed by anyone (saved with the run). */
  markFelled(id: number): void {
    if (this.felledSet.has(id)) return;
    this.felledSet.add(id);
    this.felledVer++;
    this.host.state.ext['felled'] = [...this.felledSet];
    this.host.state.touchExt('felled');
  }

  // ---- map ----
  mapMarkers(): readonly MapMarker[] {
    if (this.sources.mapMarkers) return this.sources.mapMarkers();
    const p = this.playerPerson();
    const pos = this.playerPosition();
    const m = this.markers[0];
    if (p && pos) {
      m.id = p.id;
      m.x = pos.x;
      m.z = pos.z;
      m.label = fullName(p);
      const k = this.world.kingdoms.find((x) => x.id === this.world.settlements.find((s) => s.id === p.settlement)?.kingdom);
      m.color = k ? k.color : 0xffd24a;
    }
    return this.markers;
  }
}
