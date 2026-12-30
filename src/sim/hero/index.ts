// The hero (docs/HERO.md): one knight, archer or thief for the whole run. Levels 1–40 from the experience of tasks and
// fights; gear of five rarities from kills, chests, armouries and great tasks; a class tree with three exclusive peaks;
// money spent on upgrades. Serves a liege who sends him on missions; works odd jobs for villagers and tasks for the
// monasteries; needs his lord's leave to roam. Saved in state.ext['hero']. Installs after territory and the campaign.
import { underArms } from '../military/underArms';
import { fireNear } from '../flames';
import { Rng } from '../../core/rng';
import type { ActionGain, ActionOption, ActionOutcome, ActionProvider, TargetRef } from '../actions';
import type { CareerId } from '../careers';
import { GOODS } from '../economy/data';
import { itemKey } from '../economy/types';
import { PICK } from '../burglary';
import { militaryContext } from '../military';
import { formatMoney, coinsOf } from '../money';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import type { Settlement } from '../../world/types';
import { NONE, ageYears, fullName, type BuildingState, type Person, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';
import { RARITY_LABEL, RARITY_MULT, gearKg, itemDef, itemName, itemScore, itemStats, itemValue } from './catalog';
import { BEAST_DROPS, FOE_DROPS, foeKindOf, rollFoeDrop, rollLoot } from './loot';
import { addStats, mightOfStats, type HeroKit, type Might } from './might';
import { ABILITIES, abilityDef, classDef, blessingStats, levelStats, opensAtLevel, reforgeCost, upgradeLevel, upgradeCost, upgradeDef, UPGRADES, xpForKill, xpToNext } from './progress';
import { abilitiesOf, cannotTake, rankToLose, skillNode, skillStats } from './skills';
import { abbeyOffers, canGiveJob, conquerTask, isAbbeyGiver, jobKindOf, jobOffer, liegeOffers, type TaskWorld } from './tasks';
import * as C from './campaign';
import { armsOn, giveArms, takeArms } from './rack';
import * as CM from './companions';
import * as T from './tide';
import * as PO from './post';
import * as US from './usurp';
import * as CO from './company';
import * as IN from './inside';
import * as MI from './missions';
import * as SK from './stroke';
import * as TC from './turncoat';
import * as SZ from './seize';
import { findLane } from './butts';
import * as ST from './story';
import * as SC from './scenarios';
import { hash3 } from '../../core/math';
import * as BZ from './bazaar';
import * as CR from './craft';
import { bodyKind, rollSpoils, type BodyKind } from './spoils';
import * as MO from './mounts';
import * as TR from './treaties';
import * as MA from './marshal';
import { Below, newWeapon, WIELD } from './below';
import { BUILDINGS } from '../../content/types';
import { CRAFT_WORD, craftLine, craftOf } from '../../world/crafts';
import { FAMED_REFORGE, TOP_LEVEL, craftOfItem, madeLine, makerOf, shieldStands } from './makers';
import { fitFor, type Fit } from './fit';
import { shieldState, shieldWord } from '../shield';
import { stableKeptBy } from '../stables';
import { Biome } from '../../world/types';
import { DRAUGHT, vigour } from '../economy/needs';
import { REMEDIES, REMEDY_WAIT, barChoices, barList, quickList, quickUse, setBar, toBar } from './quick';
import { breaks, edgeLeft, wearBy, wearOf, wearProvider, wearWord, type Met } from './wear';
import type { GearSlot, HeroApi, HeroClass, HeroSave, HeroSite, HeroTask, ItemInst, LootSource, Rarity, Stats } from './types';
import { GEAR_SLOTS, MAX_LEVEL } from './types';
import { areaLevel, bandOf, generateSites, guardArms } from './world';
import { heroVisual } from './visual';

/** What another calling's weapon is worth in his hand, and what he learned with his own that does nothing for it (§Side arms). */
const SIDE_ARM = 0.5;
/** How many arrows are lit at once, how long the pitch burns (s), and how long a torch does (days). */
const LIT_ARROWS = 10, LIT_SECONDS = 150, TORCH_DAYS = 0.3, KIT_TORCHES = 3, KIT_BANDAGES = 6;
/** Drinks in a full waterskin. */
export const SKIN = 12;
const ARMS_STATS = ['attack', 'crit', 'critDmg', 'accuracy', 'backstab', 'multishot', 'lifesteal', 'holy', 'dread'] as const;

const d0cls = (d: HeroSave | null): HeroClass => d?.cls ?? 'knight';

/** The share of the purse a fall costs. */
export const FALL_PURSE = 0.2;
/** From this level a lord's men think him worth taking alive (docs/INTERIORS.md §Taken). */
const TAKEN_FROM = 3;
/** Stat names for the fall's notice ("a rank of Swordwork (-4 damage, -1 critical chance)"). */
const FALL_STAT: Partial<Record<keyof Stats, string>> = {
  attack: 'damage', crit: 'critical chance', critDmg: 'critical force', armour: 'armour', hp: 'health', stamina: 'stamina', block: 'block',
  dodge: 'dodge', accuracy: 'accuracy', speed: 'speed', stealth: 'stealth', backstab: 'backstab', regen: 'regeneration', holy: 'holy wrath',
  dread: 'dread', lifesteal: 'life drain', multishot: 'extra arrows',
};

export const HERO_KEY = 'hero';
export interface Result { ok: boolean; reason?: string; message?: string }

export interface ItemRow {
  uid: number; id: string; name: string; rarity: Rarity; slot: GearSlot; level: number; stats: Stats; value: number; score: number;
  family: string; cls: string; lore?: string; equipped: boolean;
  /** Who made it, if it came from a smith's rack (makers.ts). */
  made?: string;
  /** How far it is used up, when it is (wear.ts, sim/shield.ts); a side arm of another calling. */
  wear?: string; side?: boolean;
  /** Why it cannot be worn (another class's, too high a level), or null. */
  cannot: string | null;
}

export interface HeroView {
  cls: HeroClass; className: string; level: number; xp: number; next: number; points: number; renown: number; money: number; peak: string;
  liege: { id: PersonId; name: string; place: string } | null; home: string; permitTo: number; deserter: boolean; away: boolean;
  stats: Stats; might: Might;
  equip: Array<{ slot: GearSlot; item: ItemRow | null }>;
  bag: ItemRow[]; bagCap: number;
  tasks: HeroTask[];
  abilities: Array<{ id: string; name: string; key: string; ready: number; desc: string }>;
  kills: number; deaths: number; skills: Record<string, number>; upgrades: Record<string, number>; donated: number;
  /** The price of falls: ranks lost so far, points owed, and what the last one took. */
  fall?: { lostRanks: number; debt: number; last?: { day: number; pence: number; rank: string } };
  /** Where the hero stands: a settlement (−1 = the wild) and what it offers (a smith to reforge, a market to sell). */
  here: { settlement: number; name: string; smith: boolean; market: boolean; abbey: boolean; /** The shop he stands in: a smith's yard, a town's bazaar, or none. */ shop?: 'smith' | 'bazaar' | '' };
  /** Second round (campaign.ts): war and lands. */
  war: {
    conquests: number; ownFrom: number; held: Array<{ sid: number; name: string; people: number }>; rentTotal: number;
    targets: C.TargetView[]; urgeCost: number; urgeWhy: string | null;
    retinue: number; cap: number; wage: number; garrison: number;
    /** His own men wait (company.ts); the company of mercenaries in his pay; is there anybody to call, or to send off? */
    treaties: TR.TreatyView[];
    /** The letters about the wars of others, and who has men out after him (tide.ts). */
    tide: ReturnType<typeof T.tideView>;
    waiting: boolean; company: ReturnType<typeof CO.companyView>; canCall: boolean; anyOut: boolean;
  };
  /** The towns and cities, nearest first, and what each is known for (world/crafts.ts). */
  makers: Array<{ sid: number; name: string; city: boolean; craft: string; great: boolean; level: number; dist: number }>;
  /** The story (story.ts): the chapter, its objectives, a scene to read, the side quests; null in a run without it. */
  story: ST.StoryView | null;
  /** What the smith here would make to order (craft.ts): the piece, the stuff it takes, the fee, and what he still lacks for it. */
  forge?: Array<{ index: number; item: ItemRow; bill: string; fee: number; lacks: string }>;
  /** Second round (bazaar.ts): the market where the hero stands, if it has one. */
  /** His horse, what she wears and what he has for her; `shop` = he stands at a stable or a horse fair (mounts.ts). */
  horse?: {
    name: string; about: string; hp: number; pace: number; coat: number;
    slots: Array<{ slot: MO.HarnessSlot; label: string; item: string | null }>;
    own: Array<{ id: string; slot: MO.HarnessSlot; name: string; about: string; facts: string; on: boolean }>;
    shop: {
      name: string; horses: Array<{ tier: number; name: string; about: string; facts: string; price: number; why: string | null }>;
      harness: Array<{ id: string; slot: MO.HarnessSlot; name: string; about: string; facts: string; price: number; why: string | null }>;
    } | null;
  };
  bazaar: { name: string; tier: BZ.BazaarTier; books: number; /** Only a smith's rack. */ rack: boolean; /** What the place is known for. */ known: string; wares: Array<{ index: number; kind: 'item' | 'book'; price: number; sold: boolean; name: string; item?: ItemRow }> } | null;
}

export interface HeroRuntime extends HeroApi {
  /** Is he fit for work of this level: his own level, arms, armour, shield and wounds weighed against it (fit.ts)? */
  fit(level: number): Fit | null;
  view(): HeroView | null;
  equip(uid: number): Result;
  unequip(slot: GearSlot): Result;
  sell(uid: number): Result;
  salvage(uid: number): Result;
  /** The horse's page (mounts.ts): a horse, and what she wears. */
  buyMount(tier: number): Result;
  buyHarness(id: string): Result;
  wearHarness(id: string): Result;
  reforge(uid: number): Result;
  learn(node: string): Result;
  respec(): Result;
  buyUpgrade(id: string): Result;
  offers(giver: PersonId): HeroTask[];
  accept(giver: PersonId, index: number): Result;
  abandon(task: number): Result;
  turnIn(task: number): Result;
  askLeave(): Result;
  swear(lord: PersonId): Result;
  resupply(pence: number): Result;
  donate(pence: number): Result;
  sites(): readonly HeroSite[];
  /** Second round: urge the lord to take a place; hire a man at a tavern; pay off the hired men. */
  urge(sid: number): Result;
  hire(kind: C.HireKind): Result;
  payOff(): Result;
  /** A stroke in a siege: after the lord of the place in his own hall (missions.ts). */
  throneStroke(sid: number): Result;
  /** Another: in by the drain, and a gate opened from inside (inside.ts). */
  gatesStroke(sid: number): Result;
  /** He is up through the floor of a city with its prisoners at his back (stroke.ts): nobody there stops to ask him his business. */
  onStroke?(): boolean;
  /** In irons at his ten tasks (bondage.ts): where, and whose; what he has on his back between one end of a task and the other. */
  bonded?(): { castle: number; place: number; lord: PersonId; light: boolean } | null;
  /** At a lord's door (wilds/halls.ts): what he would have to leave, by name; he leaves it; he has it back. */
  armsOn?(): string[];
  giveUpArms?(): import('./bound').Kept;
  takeBackArms?(k: import('./bound').Kept): void;
  bearing?(): import('../../core/view').CarryLook | undefined;
  /** Sound the horn: the men who wait come to him; or send them off to wait (company.ts). */
  horn(): Result;
  standDown(): Result;
  /** His men one by one (companions.ts): who they are and where; an order to one of them or to all; a pigeon to call them; one of the lord's men hired here. */
  men(): CM.MenView;
  order(who: PersonId | 'all', what: 'stay' | 'follow' | 'part'): Result;
  pigeon(who: PersonId | 'all', dest: number | 'here'): Result;
  /** Is a place a foe's or a friend's, for the map? null = neither. */
  sideOf?(sid: number): 'foe' | 'friend' | null;
  /** Additive (marshal.ts, docs/WAR.md §The war map): the hosts he may call out and send. */
  command: {
    open(): boolean; view(): MA.CommandView | null; card(sid: number, army: number): MA.TargetCard | null;
    muster(key: string): Result; send(army: number, kind: MA.OrderKind, sid: number): Result; ride(army: number): Result;
  };
  /** The birds (post.ts): what has come, what he can send, the cage. */
  post: { view(): PO.PostView; write(what: 'news' | 'ready' | 'pay', sid?: number): Result; buy(): Result; read(): void };
  hireMan(kind: C.HireKind, good: boolean): Result;
  /** Additive: pays for a day's drill of one of his men (a level more). */
  drill(id: PersonId): Result;
  /** A company of mercenaries drinking where he stands (company.ts), hired, or kept longer. */
  companies(): Array<CO.CompanyOffer & { why: string | null; about: string }>;
  engage(index: number): Result;
  /** Buy a piece or a book from the bazaar where the hero stands (an index of view().bazaar.wares). */
  /** Experience for a deed no other system counts (a pike killed in the river). */
  gainXp(n: number, why: string): void;
  buy(index: number): Result;
  /** The building a town's bazaar is kept in; the shop the hero stands in now. */
  bazaarOf(settlement: number): BuildingState | null;
  shop(): { b: BuildingState; smith: boolean } | null;
  /** Has the smith here make a piece out of the hero's own iron, leather and cloth (an index of view().forge). */
  make(index: number): Result;
  /** The story (story.ts): put away the scene read, answer a choice, and the buttons its steps want. */
  story: { ack(): void; choose(key: string, choice: string): Result; march(): Result; found(): Result; own(): Result; scene(): ST.StoryScene | null; follow(side: string | null): void };
  /** Debug and tests: grant experience, an item. */
  debug: { xp(n: number): void; give(def: string, level: number): number; site(id: number): HeroSite | undefined; teleport(id: number): void; /** Taken prisoner here and now (bound.ts); struck down. */ capture(sid: number): boolean; fall(): void };
  dispose(): void;
}

export interface HeroOptions {
  /** Is a campaign under way that the hero rides with (app/campaign.ts)? */
  inField?(): boolean;
  /** Raise the liege's host against a settlement, the hero riding with it (app/campaign.ts planAttack). */
  march?(lord: PersonId, target: number): { ok: boolean; reason?: string };
  /** Additive: he joins a host that is on the road (app/campaign.ts rideWith), and the host he rides with now (0: none). */
  rideWith?(army: number): { ok: boolean; reason?: string };
  riding?(): number;
  /** The hero's own host (his house, his places' garrisons and levy, made up to `size`) marches on a settlement, he leading it. */
  marchOwn?(hero: PersonId, target: number, size: number): { ok: boolean; reason?: string };
}

const BASE_BAG = 24;
const RARITY_QUALITY: Record<Rarity, number> = { common: 1, uncommon: 2, rare: 3, legendary: 4, mythic: 4 };
const ARMOURY_KINDS: ReadonlySet<string> = new Set(['barracks', 'keep_stone', 'gatehouse', 'great_hall', 'palace', 'manor_house']);
/** What a trainee of the tale has in the place of his calling's own weapon. */
const YARD_ARMS: Record<string, string> = { 'knight_arming_sword.2': 'start.wooden_sword', 'archer_hunting_bow.2': 'start.old_bow', 'thief_dagger.2': 'start.wooden_knife' };
const SMITH_KINDS: ReadonlySet<string> = new Set(['smithy', 'bloomery']);
/** So near a smithy one is in its yard (m, from its middle). */
const SMITH_REACH = 9;
const MARKET_KINDS: ReadonlySet<string> = new Set(['market_stall', 'market_hall', 'market_cross', 'guildhall', 'warehouse']);
/** Where the horse fair stands in a town (every town has a cross): not at each stall of the market. */
const FAIR_KINDS: ReadonlySet<string> = new Set(['market_hall', 'market_cross']);
const PERMIT_DAYS = 8;
/** Seconds between the checks of where the hero stands (sites, borders). */
const TICK = 0.5;
/** Seconds on the ground after a fight before somebody carries him off, and before he is found and carried to where he can mend. */
const LAIN_TAKEN = 2.2, LAIN_LONG = 6;
/** How long (s) his men may fight on over him before he is carried from the field all the same. */
const STOOD_LONG = 40;
/** A foe nearer than this (m) leaves no time to change weapons. */
const ARMS_LENGTH = 5;
/** What a hero has in his purse on the first day (d). */
export const START_PENCE = 24;
/** How far (m) the breaking of an armoury's lock is heard. */
const EARSHOT = 45;

export class Hero implements C.HeroCore {
  rev = 1;
  private tickT = 0;
  private pendingFall = false;
  /** The fight he is in, or was in last: its number, what it is about, whom it is against, and whether his side won it. */
  private bout: { id: number; reason: string; against: string[]; won: boolean } | null = null;
  /** Seconds he has lain there with the fight over. */
  private lain = 0;
  private warned = new Map<string, number>();
  /** Day each border was last defended against the hero (one fight a day). */
  private stopped = new Map<string, number>();
  /** Whose fight is whose: fight id → site. */
  private siteFights = new Map<number, number>();
  /** People who already called out their trouble today (scenarios.ts). */
  private heard = new Set<string>();
  private callT = 0;

  /** Under the ground (below.ts): the dungeons, the sewers, and the bars. */
  readonly below: Below;

  constructor(readonly sim: Simulation, readonly deps: Wave3Deps, readonly opts: HeroOptions) {
    this.below = new Below(this, sim);
    this.below.cap = (sid) => this.strokeOn(sid)?.ms?.level ?? 40;
    this.below.tale = () => ST.heels();
  }

  get state() { return this.sim.state; }
  get day(): number { return this.sim.absDay; }

  data(): HeroSave | null {
    const run = this.state.run;
    if (!run.hero) return null;
    const d = this.state.ext[HERO_KEY] as HeroSave | undefined;
    return d && d.v === 1 && d.person === run.playerId ? d : null;
  }
  touch(): void { this.state.touchExt(HERO_KEY); this.rev++; }
  me(): Person | undefined { return this.state.persons.get(this.state.run.playerId); }
  active(): boolean { const p = this.me(); return !!this.data() && !!p && !p.death && this.state.run.phase === 'alive'; }

  notify(kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string): void {
    this.sim.events.emit('notify', { kind, text, person: this.state.run.playerId });
  }
  private once(key: string, days: number, kind: 'info' | 'warn' | 'danger' | 'quest' | 'gain', text: string): void {
    const last = this.warned.get(key) ?? -99;
    if (this.day - last < days) return;
    this.warned.set(key, this.day);
    this.notify(kind, text);
  }

  // ---------------------------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------------------------

  /** Makes the save on a hero run's first moment: the kit of the class, the liege, the map's sites. */
  ensure(): HeroSave | null {
    const run = this.state.run;
    if (!run.hero) return null;
    const have = this.data();
    if (have) return have;
    const p = this.me();
    if (!p || p.death) return null;
    const cls = run.hero.cls;
    const def = classDef(cls);
    const home = p.settlement;
    const s = this.sim.world.settlements[home];
    const liege = this.lordOf(home);
    const save: HeroSave = {
      v: 1, person: p.id, cls, level: 1, xp: 0, points: 1, skills: {}, peak: '', bag: [], equip: {}, nextUid: 1, upgrades: {},
      liege: liege !== p.id ? liege : 0, permitTo: 0, deserter: false, renown: 0, tasks: [], nextTask: 1,
      sites: s ? generateSites(this.sim.world, s.x, s.z, this.state.seed) : [], lastMission: -1, cooldowns: {}, kills: 0, donated: 0,
      wakeAt: liege, deaths: 0, home, away: false, given: {}, foes: [],
    };
    this.state.ext[HERO_KEY] = save;
    // the tale begins in the yard with a wooden blade; the smith gives him steel (script.ts 'armoury')
    for (const k of def.kit) {
      const id: string = run.hero.story !== false && YARD_ARMS[k] ? YARD_ARMS[k] : k;
      if (!itemDef(id)) continue;
      const it: ItemInst = { uid: save.nextUid++, def: id, level: 1 };
      save.bag.push(it);
      const slot = itemDef(id)!.slot;
      if (save.equip[slot] === undefined) save.equip[slot] = it.uid;
    }
    // the class's natural bent, once
    p.trained.str += def.stats.str; p.trained.agi += def.stats.agi; p.trained.end += def.stats.end; p.trained.per += def.stats.per;
    // two shillings and what he stands in: whatever the man had put by before the tale began is his family's now
    p.money = START_PENCE;
    p.inventory[itemKey('bread')] = (p.inventory[itemKey('bread')] ?? 0) + 3;
    // torches in every man's pack: light on a dark road, and fire where fire is wanted (docs/HERO.md §Fire and light)
    p.inventory[itemKey('torch')] = (p.inventory[itemKey('torch')] ?? 0) + KIT_TORCHES;
    save.torches = 1;
    // a few picks for the locks of the world, and a thief knows what they are for (docs/INTERIORS.md §Locks)
    p.inventory[itemKey(PICK)] = (p.inventory[itemKey(PICK)] ?? 0) + (cls === 'thief' ? 6 : 2);
    if (cls === 'archer') p.inventory[itemKey('arrow', 1)] = (p.inventory[itemKey('arrow', 1)] ?? 0) + 40;
    this.state.touch(p);
    // everybody has a horse, of a sort, from the first morning (in the tale the captain has his say about her: script.ts 'dapple')
    MO.giveHorse(this, 0);
    this.touch();
    this.recompute();
    const lord = save.liege ? this.state.persons.get(save.liege) : undefined;
    this.state.log(this.day, 'birth', `You are ${fullName(p)}, a ${def.name.toLowerCase()}${lord ? ` sworn to ${fullName(lord)}` : ''}${s ? ` at ${s.name}` : ''}.`, [p.id]);
    return save;
  }

  /** The liege is dead: whoever holds his lands after him has the hero's oath, and the missions he had given. */
  private newLiege(d: HeroSave): void {
    const old = d.liege ? this.state.persons.get(d.liege) : undefined;
    if (!d.liege || (old && !old.death) || this.defied?.lord === d.liege) return; // (the man who slew him is not sworn to his heir)
    const next = this.state.persons.get(this.lordOf(d.home));
    if (!next || next.death || next.id === d.person) return;
    for (const t of d.tasks) if (t.state === 'active' && t.giver === d.liege) t.giver = next.id;
    d.liege = next.id;
    this.notify('quest', `${old ? fullName(old) : 'Your lord'} is dead. ${fullName(next)} holds ${this.sim.world.settlements[d.home]?.name ?? 'his lands'} now, and your oath with it.`);
    this.touch();
  }

  lordOf(sid: number): PersonId {
    const o = this.sim.services.territory?.ownerOf?.(sid);
    return o?.lord || o?.holder || 0;
  }
  houseOfPerson(id: PersonId): number { return this.state.persons.get(id)?.house ?? 0; }

  // ---------------------------------------------------------------------------------------------
  // Might
  // ---------------------------------------------------------------------------------------------

  equipped(slot: GearSlot): ItemInst | undefined {
    const d = this.data();
    const uid = d?.equip[slot];
    return uid === undefined ? undefined : d!.bag.find((i) => i.uid === uid);
  }

  totalStats(): Stats {
    const d = this.data();
    const out: Stats = {};
    if (!d) return out;
    addStats(out, levelStats(d.level));
    const main = this.equipped('main');
    const side = !!main && this.sideArm(main);
    for (const slot of GEAR_SLOTS) {
      const it = this.equipped(slot);
      if (!it) continue;
      // another calling's weapon is a plain tool in his hand: a good part of its weight, none of its finer points
      if (it === main) addStats(out, side ? { attack: Math.round((itemStats(it).attack ?? 0) * SIDE_ARM * 10) / 10 } : { ...itemStats(it), attack: Math.round((itemStats(it).attack ?? 0) * edgeLeft(it) * 10) / 10 });
      else addStats(out, itemStats(it));
    }
    // and what he learned with his own does not carry over to it
    const learned = skillStats(d.skills);
    if (side) for (const k of ARMS_STATS) delete learned[k];
    addStats(out, learned);
    for (const [id, r] of Object.entries(d.upgrades)) {
      const u = upgradeDef(id);
      if (!u || r <= 0) continue;
      for (const [k, v] of Object.entries(u.per) as Array<[keyof Stats, number]>) out[k] = (out[k] ?? 0) + v * r;
    }
    if (d.blessed && d.blessed.until > this.day) addStats(out, blessingStats(d.blessed.what, d.level));
    return out;
  }

  /** A blessing for a day (wilds/folk.ts). */
  bless(what: string): void {
    const d = this.data();
    if (!d) return;
    d.blessed = { what, until: this.day + 1 };
    this.recompute(); this.touch();
  }

  /** The combat kit the equipped items stand for. */
  kit(): { kit: HeroKit; q: number } {
    const main = this.equipped('main'), off = this.equipped('off');
    const md = main ? itemDef(main.def) : undefined, od = off ? itemDef(off.def) : undefined;
    const kit: HeroKit = { shield: null, ranged: null, armour: [] };
    const ranged = !!md && (md.base === 'shortbow' || md.base === 'longbow' || md.base === 'crossbow');
    if (ranged) { kit.ranged = md!.base; kit.weapon = 'dagger'; } else kit.weapon = md?.base || 'fists';
    if (kit.weapon === 'axe') kit.weapon = 'war_axe';
    if (od && !ranged && od.base.startsWith('shield')) { kit.shield = od.base; kit.shieldId = `h${this.equipped('off')?.uid ?? 0}`; kit.shieldStands = shieldStands(this.equipped('off')?.by); }
    for (const slot of ['body', 'head'] as const) { const b = this.equipped(slot); const bd = b ? itemDef(b.def) : undefined; if (bd?.base) kit.armour!.push(bd.base); }
    if (md) kit.name = md.name;
    const worn: Partial<Record<GearSlot, string>> = {};
    for (const slot of GEAR_SLOTS) { const it = this.equipped(slot); if (it) worn[slot] = it.def; }
    kit.look = heroVisual(d0cls(this.data()), worn);
    return { kit, q: md ? RARITY_QUALITY[md.rarity] : 1 };
  }

  /** A weapon of another calling (a knight's bow, an archer's sword): he can carry and use it, plainly. */
  sideArm(it: ItemInst): boolean {
    const d = this.data(), def = itemDef(it.def);
    return !!d && !!def && def.slot === 'main' && def.cls !== 'any' && def.cls !== d.cls;
  }

  /** How good a weapon is in his hand. */
  armScore(it: ItemInst): number { return itemScore(it) * (this.sideArm(it) ? SIDE_ARM : 1) * edgeLeft(it) * (wearOf(it) > 0 ? 1 : 0); }

  /** A blow of his landed: what it met takes its toll of the weapon. */
  struck(met: Met): void {
    const it = this.equipped('main'), d = this.data();
    if (!it || !d) return;
    const before = wearOf(it);
    const gone = wearBy(it, met);
    const now = wearOf(it);
    if (gone) {
      const name = itemName(it);
      delete d.equip.main;
      const next = d.bag.filter((i) => i !== it && itemDef(i.def)?.slot === 'main' && !this.cannotWear(i) && wearOf(i) > 0).sort((a, b) => this.armScore(b) - this.armScore(a))[0];
      if (next) d.equip.main = next.uid;
      this.notify('danger', `Your ${name} breaks in your hand!${next ? ` You pull out your ${itemName(next)}.` : ' You have nothing left but your fists.'} A smith can make it whole.`);
      this.touch();
      this.recompute();
    } else if (before >= 0.2 && now < 0.2) this.notify('warn', `Your ${itemName(it)} is about to break: a smith can mend it.`);
    else if (before >= 0.45 && now < 0.45) { this.notify('warn', `Your ${itemName(it)} is badly notched.`); this.recompute(); }
  }

  // ---- fire ----

  /** Arrows he has lit and the seconds they go on burning. */
  private lit = 0; private litFor = 0;
  /** A bow in his hand? (Crossbow bolts are too short to burn.) */
  bowed(): boolean { const m = this.equipped('main'), b = m ? itemDef(m.def)?.base : ''; return b === 'shortbow' || b === 'longbow'; }
  litArrows(): number { return this.lit; }
  burning(): boolean { if (this.lit < 1) return false; this.lit--; return true; }
  torchLit(): boolean { return (this.data()?.torch ?? 0) > this.day; }
  /** The waterskin at his belt (docs/HERO.md §Food and drink): so many drinks, filled at a well, at home or at any fresh water. */
  skin(): number { return this.data()?.skin ?? SKIN; }
  fillSkin(): boolean {
    const d = this.data();
    if (!d || this.skin() >= SKIN) return false;
    d.skin = undefined; this.touch();
    return true;
  }
  /** Fresh water within reach of where he stands. */
  atWater(): boolean {
    const b = this.deps.player?.body();
    if (!b) return false;
    const w = this.sim.world;
    for (let i = 0; i < 9; i++) {
      const r = i === 8 ? 0 : 2.6, x = b.x + Math.sin(i * 0.785) * r, z = b.z + Math.cos(i * 0.785) * r, s = w.waterSurfaceAt(x, z);
      if (s !== null && s !== undefined && s > w.heightAt(x, z) + 0.05 && Math.abs(s - b.y) < 2.2 && w.biomeAt(x, z) !== Biome.Sea) return true;
    }
    return false;
  }
  /** A drink out of the skin; at a stream or a lake he drinks his fill and fills it. */
  drinkSkin(): Result {
    const d = this.data(), me = this.me();
    if (!d || !me) return { ok: false, reason: 'Not now' };
    if (this.atWater()) {
      const drank = (me.needs.thirst ?? 1) < 0.97, filled = this.fillSkin();
      me.needs.thirst = 1; this.state.touch(me);
      return { ok: true, message: filled ? (drank ? 'You drink your fill, and fill the skin.' : 'You fill the skin.') : 'You drink your fill.' };
    }
    if (this.skin() < 1) return { ok: false, reason: 'It is empty: fill it at a well or a stream' };
    if ((me.needs.thirst ?? 1) >= 0.97) return { ok: false, reason: 'You are not thirsty' };
    d.skin = this.skin() - 1;
    me.needs.thirst = Math.min(1, Math.round(((me.needs.thirst ?? 1) + DRAUGHT) * 1000) / 1000);
    this.state.touch(me); this.touch();
    return { ok: true, message: d.skin ? undefined : 'That was the last of the water.' };
  }
  /** Torches he can still light: the whole ones in his pack, and the one he put out half burned. */
  torches(): number { return Math.floor(this.countGood('torch')) + (this.data()?.torchLeft ? 1 : 0); }
  /** How much of the one burning (or put out) is left, 0..1. */
  torchLeft(): number { const d = this.data(); return !d ? 0 : Math.max(0, Math.min(1, (d.torch ? d.torch - this.day : d.torchLeft ?? 0) / TORCH_DAYS)); }
  /** A fire within reach: a campfire, a street torch after dark, a burning house, or the torch in his own hand. */
  flameByHim(): boolean {
    if (this.torchLit()) return true;
    const b = this.deps.player?.body();
    return !!b && !!fireNear(this.sim, b.x, b.z, 3.6);
  }
  lightArrows(): Result {
    if (!this.bowed()) return { ok: false, reason: 'You need a bow in your hand' };
    if (!this.flameByHim()) return { ok: false, reason: 'You need a fire: a campfire, a street torch or one in your own hand' };
    this.lit = LIT_ARROWS; this.litFor = LIT_SECONDS;
    return { ok: true, message: `The heads catch. Your next ${LIT_ARROWS} arrows burn, for as long as they last.` };
  }
  lightTorch(): Result {
    const d = this.data();
    if (!d) return { ok: false, reason: 'Not now' };
    if (this.torchLit()) {
      // what is left of it is not thrown away
      const left = d.torch! - this.day;
      d.torchLeft = left > TORCH_DAYS * 0.04 ? left : undefined; d.torch = undefined;
      this.touch();
      return { ok: true, message: 'You put the torch out.' };
    }
    if (d.torchLeft) {
      d.torch = this.day + d.torchLeft; d.torchLeft = undefined;
      this.touch();
      return { ok: true, message: 'Your torch burns again.' };
    }
    if (this.countGood('torch') < 1) return { ok: false, reason: 'You have no torch. Markets sell them, and you can make some at a campfire' };
    this.takeGood('torch', 1);
    d.torch = this.day + TORCH_DAYS;
    this.touch();
    return { ok: true, message: 'Your torch is lit.' };
  }

  /** Something to bind a wound with is in every man's pack from the start (docs/HERO.md §Quick bar); a game begun before finds it there, once. */
  private packBandages(d: HeroSave): void {
    d.dressed = 1;
    const p = this.me(), have = this.countGood('bandage');
    if (p && have < KIT_BANDAGES) { p.inventory[itemKey('bandage')] = KIT_BANDAGES; this.state.touch(p); }
    this.touch();
  }

  /** Food and water for the first week (docs/HERO.md §Food and drink), once: what he eats first in his own pack, the rest on his horse. */
  private provision(d: HeroSave): void {
    const p = this.me(), packs = this.sim.services.wilds?.packs;
    if (!p || !packs) return;
    d.fed = 1; d.skin = undefined;
    const up = (bag: Record<string, number>, good: string, n: number): void => { const k = itemKey(good); bag[k] = Math.max(bag[k] ?? 0, n); };
    const his = p.inventory, hers = packs.goods?.() ?? his;
    up(his, 'bread', 8); up(his, 'salt_meat', 4); up(his, 'bandage', KIT_BANDAGES);
    up(hers, 'bread', 8); up(hers, 'salt_meat', 6); up(hers, 'water', 12);
    this.state.touch(p); this.state.touchExt('wilds');
    this.touch();
  }

  /** A game begun before every man had torches in his pack: he finds some there now, once. */
  private packTorches(d: HeroSave): void {
    if (d.torches) return;
    d.torches = 1;
    const p = this.me();
    if (p && this.countGood('torch') < KIT_TORCHES) {
      p.inventory[itemKey('torch')] = KIT_TORCHES;
      this.state.touch(p);
      this.notify('info', `There are ${KIT_TORCHES} torches in your pack: U takes one in hand.`);
    }
    this.touch();
  }

  /** The house or tower he stands against that would burn, if he has fire or a torch to make it with. */
  burnable(): { id: number; name: string } | null {
    const at = this.at();
    if (!at || (!this.torchLit() && this.torches() < 1) || this.sim.services.below?.inside?.()) return null;
    let best: { id: number; name: string } | null = null, bd = 5;
    for (const s of this.sim.world.settlements) if (Math.hypot(s.x - at.x, s.z - at.z) < s.radius + 250) for (const b of this.state.buildingsAt.get(s.id) ?? []) {
      if (Math.abs(b.x - at.x) > 24 || Math.abs(b.z - at.z) > 24) continue;
      const def = BUILDINGS[b.kind], c = Math.cos(b.rot), n = Math.sin(b.rot), dx = at.x - b.x, dz = at.z - b.z;
      const away = Math.hypot(Math.max(0, Math.abs(dx * c - dz * n) - def.w / 2), Math.max(0, Math.abs(dx * n + dz * c) - def.d / 2));
      if (away < bd && !this.burnWhy(b.id)) { bd = away; best = { id: b.id, name: def.name.toLowerCase() }; }
    }
    return best;
  }

  /** Fire to a building with his own hand: he lights a torch first if none is burning. */
  kindle(bid: number): Result {
    const why = this.burnWhy(bid);
    if (why) return { ok: false, reason: why };
    if (!this.torchLit()) { const r = this.lightTorch(); if (!r.ok) return r; }
    return this.arson(bid);
  }

  /** Why he cannot (or null): his own roof, stone, or a wet heap of ashes. */
  burnWhy(bid: number): string | null {
    const b = this.state.buildings.get(bid), p = this.me(), hap = this.sim.services.happenings;
    if (!b || !p || !hap?.setFire) return 'Not now';
    const hh = p.household ? this.state.households.get(p.household) : undefined;
    if (hh?.home === bid) return 'Your own roof?';
    return hap.wouldBurn?.(bid) ?? null;
  }

  /** Fire put to a building. In a storm it is war, and it takes the heart out of those within; anywhere else it is arson, and it is not forgotten. */
  arson(bid: number, arrow = false): Result {
    const why = this.burnWhy(bid), b = this.state.buildings.get(bid), me = this.me(), hap = this.sim.services.happenings;
    if (why || !b || !me) return { ok: false, reason: why ?? 'Not now' };
    if (!hap?.setFire?.(bid)) return { ok: false, reason: 'It will not catch' };
    const combat = this.sim.services.combat as { siegeStatus?(): { settlement: number; attacking?: boolean } | null; dismay?(sid: number, by: number): void } | undefined;
    const storm = combat?.siegeStatus?.();
    const name = this.sim.world.settlements[b.settlement]?.name ?? 'the place';
    if (storm?.settlement === b.settlement && storm.attacking) {
      combat?.dismay?.(b.settlement, 8);
      return { ok: true, message: `It catches. The smoke goes over ${name}, and they look behind them.` };
    }
    // who sees it: anyone up and about near by; an arrow out of the dark tells nobody whose it was
    const zone = this.zoneOf() as { agents?(): Iterable<{ id: number; x: number; z: number }> } | undefined;
    const at = this.at() ?? { x: b.x, z: b.z };
    let eyes = 0;
    for (const a of zone?.agents?.() ?? []) if (a.id !== me.id && a.id > 0 && Math.hypot(a.x - at.x, a.z - at.z) < 26 && this.state.persons.get(a.id)?.settlement === b.settlement) eyes++;
    if (eyes > 0) {
      this.sim.services.standing?.change(b.settlement, arrow ? -14 : -22, `you put fire to ${name}`, 0.5);
      this.notify('danger', `You were seen. ${name} will not forget this fire.`);
    }
    return { ok: true, message: arrow ? 'The thatch catches.' : 'The fire takes hold. Get clear of it.' };
  }

  level(): number { return this.data()?.level ?? 1; }

  // ---- the birds (post.ts) ----

  readonly post = new PO.Post(this, {
    at: () => { const b = this.deps.player?.body(); return b && !this.data()?.below?.at ? { x: b.x, y: b.y ?? this.sim.world.heightAt(b.x, b.z), z: b.z, yaw: b.yaw } : null; },
    // (from the body as it is drawn, so that the bird does not shake on him at a run; the right one: the shield is on the left)
    shoulder: () => {
      const v = this.sim.view?.player?.(), p = this.me();
      if (!v || !p) return null;
      const up = (v.mounted ? 0.93 : 0) + 1.5, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      return { x: v.x - c * 0.2 - s * 0.03, y: v.y + up, z: v.z + s * 0.2 - c * 0.03, yaw: v.yaw };
    },
    lesson: () => { const sp = this.storyPorts(); return sp ? ST.birdLesson(sp) : null; },
    shut: () => {
      const b = this.deps.player?.body(), p = this.me(), nav = (this.deps.zone as { nav?: { interiorAt?(x: number, z: number, y: number): number } } | undefined)?.nav;
      return !b || !p || !!p.flags.captive || !!this.data()?.below?.at || !!this.sim.clock.skip || !!underArms(this.sim) || !!this.sim.services.wilds?.meeting?.() || (nav?.interiorAt?.(b.x, b.z, b.y ?? 0) ?? -1) >= 0;
    },
    fighting: () => !!this.sim.services.combat?.isFighting(this.data()?.person ?? 0) || this.pendingFall,
    begun: () => { const d = this.data(), s = ST.storyOf(d); return !!d && (s ? ST.pastFirstWork(s) : d.level >= 3); },
    people: () => (this.deps.zone?.agents?.() ?? []) as Iterable<{ personId: PersonId; x: number; z: number }>,
    standing: (sid, by, why) => this.sim.services.standing?.change(sid, by, why),
    hunt: (sid, label) => {
      if (!this.sim.services.wilds?.raise?.('patrol', { from: sid, label, hunt: true })) return false;
      this.notify('danger', `Riders on the road: ${label}.`);
      return true;
    },
    assault: (home, foe, gate, done) => this.sim.services.wilds?.assault?.(home.id, foe.id, gate, done) ?? false,
    lord: () => { const d = this.data(); return d?.liege && !US.ownLord(this) ? this.lordName(d.liege) : `the reeve of ${this.sim.world.settlements[d?.home ?? -1]?.name ?? 'your town'}`; },
  });

  // ---- the high seat (usurp.ts) ----

  private defied: { fight: number; lord: PersonId } | null = null;
  /** Why he cannot say it to his lord's face, or null; undefined: there is nothing to say (he is his own lord, or the tale still wants the man). */
  defyWhy(): string | null | undefined {
    const d = this.data(), s = ST.storyOf(d);
    if (!d || !d.liege || US.ownLord(this) || (s && ST.storyNeeds(s, d.liege))) return undefined;
    return US.seatWhy(this);
  }
  defy(): Result {
    const d = this.data(), me = this.me(), lord = d ? this.state.persons.get(d.liege) : undefined, C0 = this.sim.services.combat, b = this.deps.player?.body(), zone = this.deps.zone;
    const why = this.defyWhy();
    if (!d || !me || !lord || !C0 || !b || why === undefined) return { ok: false, reason: 'Not now.' };
    if (why) return { ok: false, reason: why };
    const near = (id: PersonId): boolean => { const a = zone?.agent(id); return !!a && Math.hypot(a.x - b.x, a.z - b.z) < 30; };
    const mine = CO.followers(this, C.aliveRetinue(this)).map((q) => q.id).filter((id) => near(id) && !C0.isFighting(id));
    // his household comes running: no more of them than would be about him
    const his = US.household(this, lord, 3 + Math.min(4, Math.floor(mine.length / 2)));
    lord.lvl = Math.max(lord.lvl ?? 1, d.level + 1);
    lord.inventory.sword = lord.inventory.sword || 1;
    his.forEach((id, i) => { if (near(id)) return; const a = b.yaw + (i - (his.length - 1) / 2) * 0.4, o = { x: b.x + Math.sin(a) * 9, z: b.z + Math.cos(a) * 9 }, n = { x: 0, z: 0 }; if (!zone?.nav?.walkable(o.x, o.z) && zone?.nav?.nearestWalkable(o.x, o.z, 8, n)) { o.x = n.x; o.z = n.z; } zone?.summon?.(id, o.x, o.z, a + Math.PI); });
    zone?.say(lord.id, 'So. I wondered which year it would be. Come on, then.', 5);
    const id = C0.engage([{ faction: 'player', people: [me.id, ...mine] }, { faction: `house:${lord.house}`, people: [lord.id, ...his] }], { at: { x: b.x, z: b.z }, reason: 'challenge', yieldAllowed: false });
    if (!id) return { ok: false, reason: 'Not here.' };
    US.noteLands(this);
    this.defied = { fight: id, lord: lord.id };
    return { ok: true, message: `${fullName(lord)} draws. Only one of you leaves this hall as its lord.` };
  }
  /** The lord is down: his lands, his men and his wars are the hero's. */
  takeSeat(of?: PersonId): void {
    const d = this.data(), lord = d ? this.state.persons.get(of ?? d.liege) : undefined;
    if (!d || !lord || lord.id === d.person) return;
    const was = fullName(lord), r = US.takeSeat(this, lord);
    if (!r.ok) return;
    const s = ST.storyOf(d);
    if (s) { s.flags.overthrown = s.flags['highSeat.challenge'] = s.flags.house = 1; delete s.cast.lord; }
    try { militaryContext(this.sim).realm.invalidate(); } catch { /* no military in this world */ }
    this.notify('quest', `${was} is dead, and you are lord of ${this.sim.world.settlements[d.home]?.name ?? 'his lands'}. You serve nobody now. Where the host goes next is for you to say (U, War).`);
    this.touch();
    this.sim.requestSave('the high seat');
  }
  private seatFought(id: number, winner: string | null): void {
    const f = this.defied, d = this.data();
    if (!f || f.fight !== id || !d) return;
    this.defied = null;
    const lord = this.state.persons.get(f.lord);
    if (winner === 'player' || !lord || lord.death) { this.takeSeat(f.lord); return; }
    d.foes.push(f.lord); d.liege = 0; d.deserter = false;
    this.notify('danger', `You drew on ${this.lordName(f.lord)} and did not finish it. You serve nobody now, and his men know your face.`);
    this.touch();
  }

  /** The host he rides with now, or 0; and why no word of his can go out to one (marshal.ts). */
  riding(): number { return this.opts.riding?.() ?? 0; }
  held(): string | null {
    const p = this.me();
    if (!p || p.death) return 'Not now';
    if (p.flags.captive || this.data()?.cage || this.data()?.bond) return 'You are a prisoner. Nobody carries your orders.';
    if (this.sim.services.below?.inside?.()) return 'Not from under the ground.';
    if (this.sim.services.combat?.isFighting(p.id)) return 'Not in the middle of a fight.';
    return null;
  }

  /** The kings' wars go on round him (tide.ts). */
  private tide(): void {
    const p = this.me(), wilds = this.sim.services.wilds;
    if (!p) return;
    const at = this.at();
    const busy = !!this.sim.services.combat?.isFighting(p.id) || !!p.flags.captive || !!wilds?.meeting?.() || !!this.sim.services.below?.inside?.();
    TC.nemesisTick(this);
    T.tideHourly(this, {
      at, zone: this.zoneOf(), quiet: busy,
      hunt: (from, label) => {
        if (!wilds?.raise?.('patrol', { from, label, hunt: true })) return false;
        this.notify('danger', `Riders on the road: ${label}, and it is you they want.`);
        return true;
      },
    });
  }

  remedyWait(): number { return this.data()?.remedyIn ?? 0; }

  /** A bandage or a salve out of the bag and on the wound: at once, in a fight or out of it. */
  remedy(good: string): Result {
    const d = this.data(), me = this.me(), r = REMEDIES[good];
    if (!d || !me || !r) return { ok: false, reason: 'Not now' };
    if (this.countGood(good) < 1) return { ok: false, reason: `You have no ${r.label.toLowerCase()}` };
    if (this.remedyWait() > 0) return { ok: false, reason: `In ${Math.ceil(this.remedyWait())} seconds` };
    this.takeGood(good, 1);
    const left = this.sim.services.combat?.close?.(d.person, good === 'salve' ? 3 : 1) ?? 0;
    me.health.hp = Math.min(1, Math.round((me.health.hp + r.hp) * 100) / 100);
    d.remedyIn = REMEDY_WAIT;
    this.state.touch(me);
    this.touch();
    return { ok: true, message: `${good === 'salve' ? 'You rub the salve in. It stings, and then it does not.' : 'You bind the worst of it, and it holds.'}${left ? ` ${left === 1 ? 'One wound' : `${left} wounds`} left.` : ' No wound left on you.'}` };
  }

  /** The strength hunger and thirst left him when his might was last reckoned. */
  private vig = 1;

  recompute(): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    const m = mightOfStats(d.level, this.totalStats());
    const k = this.kit();
    m.kit = k.kit; m.kitQ = k.q;
    // hunger and thirst go into the arm (economy/needs.ts vigour)
    this.vig = vigour({ ...p, might: m });
    m.dmg *= 0.4 + 0.6 * this.vig; m.stamina *= this.vig;
    p.might = m;
    this.state.touch(p);
    this.rev++;
  }

  // ---------------------------------------------------------------------------------------------
  // Experience
  // ---------------------------------------------------------------------------------------------

  gainXp(n: number, why: string): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p || n <= 0 || d.level >= MAX_LEVEL) return;
    const got = Math.max(1, Math.round(n * (p.might?.learning ?? 1)));
    d.xp += got;
    let up = 0;
    let paid = 0;
    while (d.level < MAX_LEVEL && d.xp >= xpToNext(d.level)) {
      d.xp -= xpToNext(d.level);
      d.level++;
      // a fall that found no point to take is paid out of the next ones earned
      if ((d.pointDebt ?? 0) > 0) { d.pointDebt = (d.pointDebt ?? 0) - 1; paid++; } else d.points++;
      up++;
    }
    if (d.level >= MAX_LEVEL) d.xp = 0;
    this.touch();
    if (up) {
      p.health.hp = 1;
      this.recompute();
      const opens = Array.from({ length: up }, (_, i) => opensAtLevel(d.level - i)).flat();
      const also = opens.length ? ` Now ${opens.join('; ')}.` : '';
      this.notify('gain', paid >= up
        ? `Level ${d.level}! The skill point goes to pay for your fall.${also}`
        : `Level ${d.level}! A skill point to spend (U).${also}`);
      this.state.log(this.day, 'deed', `${fullName(p)} reached level ${d.level}.`, [p.id]);
      this.sim.requestSave('level up');
    } else if (why) this.notify('gain', `+${got} experience · ${why}`);
  }

  // ---------------------------------------------------------------------------------------------
  // The bag
  // ---------------------------------------------------------------------------------------------

  bagCap(): number { return BASE_BAG + (this.me()?.might?.carry ?? 0) + (MO.horseNow(this)?.bag ?? 0); }

  owned(): Set<string> {
    const d = this.data();
    const s = new Set<string>();
    if (d) for (const i of d.bag) s.add(i.def);
    return s;
  }

  addItem(def: string, level: number, why: string, by?: ItemInst['by']): number {
    const d = this.data();
    const p = this.me();
    const idef = itemDef(def);
    if (!d || !p || !idef) return 0;
    const it: ItemInst = { uid: d.nextUid++, def, level: Math.max(1, Math.min(MAX_LEVEL, Math.round(level))), ...(by ? { by } : {}) };
    const label = `${RARITY_LABEL[idef.rarity]} ${itemName(it)} (level ${it.level})`;
    if (d.bag.length >= this.bagCap()) {
      // no room: its worth in coin from the next peddler (relics are never let go)
      if (idef.rarity === 'mythic' || idef.rarity === 'legendary') { d.bag.push(it); this.notify('warn', `Your pack is overfull, but you would not leave the ${idef.name} behind.`); }
      else {
        const v = Math.max(1, Math.round(itemValue(it) * 0.5));
        p.money += v;
        this.state.touch(p);
        this.notify('info', `No room in your pack for the ${label}: you take ${formatMoney(v)} for it.`);
        this.touch();
        return 0;
      }
    } else d.bag.push(it);
    this.touch();
    const kind = idef.rarity === 'mythic' || idef.rarity === 'legendary' ? 'quest' : 'gain';
    this.notify(kind, `${why ? `${why}: ` : ''}${label}.`);
    if (idef.rarity === 'mythic') this.state.log(this.day, 'deed', `${fullName(p)} won ${idef.name}.`, [p.id]);
    return it.uid;
  }

  giveLoot(source: LootSource, level: number, why: string): string[] {
    const d = this.data();
    if (!d) return [];
    const drops = rollLoot(this.sim.rng('hero.loot'), source, d.cls, level, d.level, this.owned());
    for (const x of drops) this.addItem(x.def, x.level, why);
    return drops.map((x) => itemName({ uid: 0, def: x.def, level: x.level }));
  }

  cannotWear(it: ItemInst): string | null {
    const d = this.data();
    const def = itemDef(it.def);
    if (!d || !def) return 'Unknown';
    // another calling's weapon he may carry, if it is a plain one; its armour and its shield he does not know how to wear
    if (def.cls !== 'any' && def.cls !== d.cls) {
      if (def.slot !== 'main') return `For ${def.cls === 'archer' ? 'an' : 'a'} ${def.cls}`;
      if (def.rarity !== 'common' && def.rarity !== 'uncommon') return `Too fine a weapon for a man not trained to it: for ${def.cls === 'archer' ? 'an' : 'a'} ${def.cls}`;
    }
    if (wearOf(it) <= 0) return 'Broken: a smith can mend it';
    if (it.level > d.level + 3) return `Needs level ${it.level - 3}`;
    return null;
  }

  equip(uid: number): Result {
    const d = this.data();
    if (!d) return { ok: false, reason: 'No hero' };
    const it = d.bag.find((i) => i.uid === uid);
    if (!it) return { ok: false, reason: 'Not in your pack' };
    const why = this.cannotWear(it);
    if (why) return { ok: false, reason: why };
    const packs = this.sim.services.wilds?.packs;
    if (packs?.has?.(uid)) {
      if (!packs.atHand?.(12)) return { ok: false, reason: 'It is on your horse' };
      packs.move?.(`gear:${uid}`, 'man'); // (he takes it off her)
    } else if (packs?.where?.(uid) === 'chest') {
      if (!packs.chestAt?.()) return { ok: false, reason: 'It is in your chest: in your tent, or at home' };
      packs.move?.(`gear:${uid}`, 'man', 1, 'chest');
    }
    const slot = itemDef(it.def)!.slot;
    // (in a fight there is time for a blade off the rack, or another shield, while nobody is at arm's length; none for a coat of mail)
    if (this.sim.services.combat?.isFighting(d.person)) {
      if (slot !== 'main' && slot !== 'off') return { ok: false, reason: 'Not in the middle of a fight' };
      if (slot === 'off' && this.pressed()) return { ok: false, reason: 'They are on you: get clear of them first' };
    }
    d.equip[slot] = uid;
    this.touch();
    this.recompute();
    return { ok: true, message: `You take up the ${itemName(it)}.` };
  }

  /** Is one of those he fights near enough to strike while he changes hands? */
  private pressed(): boolean {
    const C = this.sim.services.combat, zone = this.deps.zone, d = this.data(), at = this.deps.player?.body();
    if (!C || !zone || !d || !at) return false;
    return (C.against?.(d.person)?.people ?? []).some((id) => {
      const a = zone.agent(id), p = this.state.persons.get(id);
      return !!a && !!p && !p.death && p.health.hp > 0.12 && Math.hypot(a.x - at.x, a.z - at.z) < ARMS_LENGTH;
    });
  }

  unequip(slot: GearSlot): Result {
    const d = this.data();
    if (!d || d.equip[slot] === undefined) return { ok: false, reason: 'Nothing there' };
    delete d.equip[slot];
    this.touch();
    this.recompute();
    return { ok: true };
  }

  private takeOut(uid: number): ItemInst | null {
    const d = this.data();
    if (!d) return null;
    const i = d.bag.findIndex((x) => x.uid === uid);
    if (i < 0) return null;
    const [it] = d.bag.splice(i, 1);
    for (const s of GEAR_SLOTS) if (d.equip[s] === uid) delete d.equip[s];
    return it;
  }

  sell(uid: number): Result {
    const here = this.here();
    if (here.settlement < 0) return { ok: false, reason: 'Nobody to sell to out here: go to a village or a town.' };
    const p = this.me();
    const d = this.data();
    const it = d?.bag.find((i) => i.uid === uid);
    if (!p || !d || !it) return { ok: false, reason: 'Not in your pack' };
    const def = itemDef(it.def)!, at = this.shop();
    if (!at) return { ok: false, reason: 'Sell it in the bazaar of a town, or to a smith.' };
    if (!BZ.shopOpen(this.day)) return { ok: false, reason: 'Shut until eight in the morning.' };
    if (def.rarity === 'mythic') return { ok: false, reason: 'Nobody here could pay what it is worth.' };
    const v = Math.max(1, Math.round(itemValue(it) * (p.might?.sell ?? 1) * (at.smith ? 0.75 : 1)));
    this.takeOut(uid);
    p.money += v;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `Sold the ${itemName(it)} for ${formatMoney(v)}.` };
  }

  salvage(uid: number): Result {
    const p = this.me();
    const d = this.data();
    const it = d?.bag.find((i) => i.uid === uid);
    if (!p || !d || !it) return { ok: false, reason: 'Not in your pack' };
    const def = itemDef(it.def)!;
    if (def.rarity === 'mythic' || def.rarity === 'legendary') return { ok: false, reason: 'You would not break a relic for its rivets.' };
    // what a smith can use again (craft.ts), and for what has nothing of the kind in it a few pence
    const stuff = CR.scrapOf(it.def);
    const v = stuff.length ? 0 : Math.max(1, Math.round(itemValue(it) * 0.3));
    this.takeOut(uid);
    p.money += v;
    for (const x of stuff) p.inventory[itemKey(x.good)] = (p.inventory[itemKey(x.good)] ?? 0) + x.n;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `You take the ${itemName(it)} apart: ${stuff.length ? stuff.map((x) => `${x.n} ${(GOODS[x.good]?.name ?? x.good).toLowerCase()}`).join(', ') : formatMoney(v)}.` };
  }

  reforge(uid: number): Result {
    const here = this.here();
    if (!this.shop()?.smith) return { ok: false, reason: here.smith ? 'Take it to the smith, in his yard.' : 'You need a smithy (a forge in a village or a town).' };
    const p = this.me();
    const d = this.data();
    const it = d?.bag.find((i) => i.uid === uid);
    if (!p || !d || !it) return { ok: false, reason: 'Not in your pack' };
    if (it.level >= MAX_LEVEL) return { ok: false, reason: 'It cannot be bettered.' };
    if (it.level >= d.level + 3) return { ok: false, reason: 'The smith will not raise it past your own level.' };
    const def = itemDef(it.def)!;
    // each place works as high as its smiths can; the thing a place is known for it betters for less (makers.ts)
    const craft = craftOf(this.sim.world, here.settlement);
    const top = TOP_LEVEL[craft?.tier ?? 'village'];
    if (it.level >= top) return { ok: false, reason: `This is past the smith's skill: ${craft?.tier === 'town' ? 'only a city\'s smiths' : `a town's smiths, or a city's,`} work above level ${top}.` };
    const cost = Math.round(reforgeCost(it.level, RARITY_MULT[def.rarity]) * (p.might?.buy ?? 1) * (craft && craft.tier !== 'village' && craftOfItem(def) === craft.craft ? FAMED_REFORGE : 1));
    if (p.money < cost) return { ok: false, reason: `It costs ${formatMoney(cost)}` };
    p.money -= cost;
    it.level++;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `The smith reforges your ${itemName(it)}: level ${it.level}, for ${formatMoney(cost)}.` };
  }

  // ---------------------------------------------------------------------------------------------
  // Skills and upgrades
  // ---------------------------------------------------------------------------------------------

  learn(id: string): Result {
    const d = this.data();
    if (!d) return { ok: false, reason: 'No hero' };
    const why = cannotTake({ cls: d.cls, level: d.level, points: d.points, skills: d.skills, peak: d.peak }, id);
    if (why) return { ok: false, reason: why };
    const n = skillNode(id)!;
    d.skills[id] = (d.skills[id] ?? 0) + 1;
    d.points--;
    let msg = `${n.name} ${d.skills[id]}/${n.ranks}.`;
    if (n.tier >= 3 && !d.peak) { d.peak = n.path; msg += ' You have chosen your peak: the other paths\' heights are closed to you.'; }
    if (n.ability) msg += ` New skill: ${abilityDef(n.ability)?.name} (${abilityDef(n.ability)?.key === 'Q' ? 'Q' : 'V'} in a fight).`;
    this.touch();
    this.recompute();
    return { ok: true, message: msg };
  }

  /** The building in which a town keeps its bazaar (bazaar.ts BAZAAR_HOMES), or null in a village. */
  bazaarOf(sid: number): BuildingState | null {
    const s = this.sim.world.settlements[sid];
    if (!s || (s.kind !== 'town' && s.kind !== 'city')) return null;
    const all = this.state.buildingsAt.get(sid) ?? [];
    for (const k of BZ.BAZAAR_HOMES) { const b = all.find((x) => x.kind === k && x.construction >= 1); if (b) return b; }
    return null;
  }
  /** The shop the hero is standing in: the bazaar of a town, once inside it, or a smith's yard. */
  shop(): { b: BuildingState; smith: boolean } | null {
    const at = this.deps.player?.body(), here = this.here();
    if (!at || here.settlement < 0) return null;
    const bz = this.bazaarOf(here.settlement);
    const nav = (this.deps.zone as { nav?: { interiorAt?(x: number, z: number, y: number): number; interiors?: { loaded: Map<number, unknown> } } } | undefined)?.nav;
    if (bz) {
      const near = Math.hypot(bz.x - at.x, bz.z - at.z);
      // a roof one can stand under is entered; a bare market cross is stood at
      if (nav?.interiors?.loaded.has(bz.id) && bz.kind === 'guildhall' ? nav.interiorAt?.(at.x, at.z, at.y ?? 0) === bz.id : near < (bz.kind === 'guildhall' ? 9 : 8)) return { b: bz, smith: false };
    }
    for (const b of this.state.buildingsAt.get(here.settlement) ?? []) if (SMITH_KINDS.has(b.kind) && b.construction >= 1 && Math.hypot(b.x - at.x, b.z - at.z) < SMITH_REACH) return { b, smith: true };
    return null;
  }

  private bazaarHere(): { s: Settlement; tier: BZ.BazaarTier; week: number; wares: BZ.Ware[]; /** A smith's own rack, no market. */ rack: boolean } | null {
    const d = this.data();
    const p = this.me();
    const at = this.shop();
    const s = at ? this.sim.world.settlements[at.b.settlement] : undefined;
    if (!d || !p || !at || !s) return null;
    // a smith sells his own plain work, in a city as in a village; the rest is in the bazaar
    const tier = at.smith ? 'village' : BZ.bazaarTier(s, true);
    if (!tier) return null;
    const week = Math.floor(this.day / 7);
    const wares = BZ.bazaarStock(this.state.seed, s, tier, week, d.cls, d.level, this.owned(), p.might?.buy ?? 1, d.books ?? 0, at.smith && s.kind !== 'village' ? BZ.boughtAt(d, -1 - s.id, week) : BZ.boughtAt(d, s.id, week),
      craftOf(this.sim.world, s.id), at.smith ? BZ.RACK_SIZE : undefined);
    return { s, tier, week, wares, rack: at.smith };
  }

  buy(index: number): Result {
    const d = this.data();
    const p = this.me();
    const bz = this.bazaarHere();
    if (!d || !p) return { ok: false, reason: 'No hero' };
    if (!bz) return { ok: false, reason: 'Nothing is for sale here. Go into the bazaar of a town, or to a smith.' };
    if (!BZ.shopOpen(this.day)) return { ok: false, reason: 'Shut until eight in the morning.' };
    const w = bz.wares.find((x) => x.index === index);
    if (!w || w.sold) return { ok: false, reason: 'Already sold.' };
    if (p.money < w.price) return { ok: false, reason: `It costs ${formatMoney(w.price)}.` };
    if (w.kind === 'item' && d.bag.length >= this.bagCap()) return { ok: false, reason: 'Your pack is full.' };
    p.money -= w.price;
    this.state.touch(p);
    BZ.boughtAt(d, bz.rack && bz.s.kind !== 'village' ? -1 - bz.s.id : bz.s.id, bz.week).push(index);
    if (w.kind === 'book') {
      d.books = (d.books ?? 0) + 1;
      d.points++;
      this.touch();
      return { ok: true, message: `You read ${BZ.wareName(w)} by candlelight: a skill point. (${d.books} of ${BZ.BOOKS_MAX} books of arms read.)` };
    }
    this.addItem(w.def!, w.level!, `Bought at ${bz.s.name}`, w.by);
    this.recompute();
    return { ok: true, message: `Bought for ${formatMoney(w.price)}.` };
  }

  respec(): Result {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return { ok: false, reason: 'No hero' };
    if (!this.here().abbey) return { ok: false, reason: 'Only at a church or an abbey, after a vigil and a confession.' };
    const spent = Object.values(d.skills).reduce((a, b) => a + b, 0);
    if (!spent) return { ok: false, reason: 'You have learned nothing to unlearn.' };
    const cost = 20 * d.level;
    if (p.money < cost) return { ok: false, reason: `The vigil's offering is ${formatMoney(cost)}` };
    p.money -= cost;
    d.points += spent;
    d.skills = {};
    d.peak = '';
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `After a night's vigil you are free to choose again: ${spent} points back, for ${formatMoney(cost)}.` };
  }

  buyUpgrade(id: string): Result {
    const d = this.data();
    const p = this.me();
    const u = upgradeDef(id);
    if (!d || !p || !u) return { ok: false, reason: 'No such thing' };
    if (this.here().settlement < 0) return { ok: false, reason: 'Teachers, smiths and physicians are found in villages and towns.' };
    const r = d.upgrades[id] ?? 0;
    if (r >= u.max) return { ok: false, reason: 'Mastered' };
    if (d.level < upgradeLevel(r)) return { ok: false, reason: `The next rank is taught from level ${upgradeLevel(r)}` };
    const cost = Math.round(upgradeCost(u, r) * (p.might?.buy ?? 1));
    if (p.money < cost) return { ok: false, reason: `It costs ${formatMoney(cost)}` };
    p.money -= cost;
    d.upgrades[id] = r + 1;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `${u.name} ${r + 1}/${u.max} for ${formatMoney(cost)}.` };
  }

  // ---------------------------------------------------------------------------------------------
  // Abilities
  // ---------------------------------------------------------------------------------------------

  abilityIn(slot: 1 | 2): string | null {
    const d = this.data();
    if (!d) return null;
    // his skills are skills with his own weapon
    const main = this.equipped('main');
    if (main && this.sideArm(main)) return null;
    const have = abilitiesOf(d.skills);
    const want = slot === 1 ? 'Q' : 'R';
    for (const id of have) if (abilityDef(id)?.key === want) return id;
    return null;
  }
  abilityReady(id: string): string | null {
    const d = this.data();
    const left = d?.cooldowns[id] ?? 0;
    return left > 0 ? `${abilityDef(id)?.name ?? id} is ready in ${Math.ceil(left)} s.` : null;
  }
  spendAbility(id: string): number {
    const d = this.data();
    const a = abilityDef(id);
    if (!d || !a) return 0;
    d.cooldowns[id] = a.cooldown;
    this.rev++;
    return a.stamina;
  }

  // ---------------------------------------------------------------------------------------------
  // Levels of everyone else
  // ---------------------------------------------------------------------------------------------

  levelAt(x: number, z: number): number {
    const d = this.data();
    const s = d ? this.sim.world.settlements[d.home] : undefined;
    return s ? areaLevel(this.sim.world, s.x, s.z, x, z) : 1;
  }

  /** What is above the lie of the land in a place's people: a city drills its men better than a village (docs/HERO.md §Levels by place). */
  private placeLift(s: Settlement, base: number): number {
    const kind = s.kind === 'city' ? 2 : s.kind === 'town' || s.kind === 'castle' ? 1 : 0;
    // no two places alike, once a man is out of the easy country round his own
    return base < 4 ? Math.min(kind, 1) : kind + (hash3(s.id, 41) % 4) - 1;
  }

  /** The level of the soldiers of a place: what a man must be a match for to make trouble there. */
  placeLevel(sid: number): number {
    const s = this.sim.world.settlements[sid];
    if (!s) return 1;
    const base = this.levelAt(s.x, s.z);
    return Math.max(1, Math.min(MAX_LEVEL, base + this.placeLift(s, base) + 1));
  }

  /** The level of a beast: the land it lives in, and its own luck (every fifth is an old strong one). */
  beastLevel(id: number, x: number, z: number): number {
    const base = this.levelAt(x, z), r = hash3(id, 43) % 10;
    return Math.max(1, Math.min(MAX_LEVEL, base + (base < 3 ? 0 : r < 2 ? 2 : r < 5 ? 0 : r < 8 ? -1 : 1)));
  }

  /** Is he fit for work of this level (fit.ts)? */
  fit(level: number): Fit | null {
    const d = this.data(), p = this.me();
    if (!d || !p) return null;
    const off = this.equipped('off'), od = off ? itemDef(off.def) : undefined;
    const shield = od?.base.startsWith('shield') ? shieldState(this.state, p.id, `h${off!.uid}`) : null;
    return fitFor({ cls: d.cls, level: d.level, stats: this.totalStats(), hp: p.health.hp, shield }, level);
  }

  /** The first sight of a town or a city: its level, and what its smiths are known for. */
  private placeTick(x: number, z: number): void {
    const d = this.data();
    const s = this.sim.world.settlementAt(x, z);
    if (!d || !s || (s.kind !== 'city' && s.kind !== 'town')) return;
    const seen = (d.seen ??= []);
    if (seen.includes(s.id)) return;
    seen.push(s.id);
    const c = craftOf(this.sim.world, s.id), l = this.placeLevel(s.id);
    if (c) this.notify(l > d.level + 4 ? 'warn' : 'info', `${s.name}, level ${l}. ${craftLine(c)}.${l > d.level + 4 ? ' Its men are well above you: keep the peace here.' : ''}`);
    this.touch();
  }

  /** The nearest places known for something, for the Bazaar page. */
  private knownPlaces(): HeroView['makers'] {
    const b = this.deps.player?.body();
    const h = this.sim.world.settlements[this.data()?.home ?? 0];
    const x = b?.x ?? h?.x ?? 0, z = b?.z ?? h?.z ?? 0;
    return this.sim.world.settlements.filter((s) => s.kind === 'city' || s.kind === 'town')
      .map((s) => ({ s, dist: Math.hypot(s.x - x, s.z - z) })).sort((a, c) => a.dist - c.dist)
      .map(({ s, dist }) => { const c = craftOf(this.sim.world, s.id)!; return { sid: s.id, name: s.name, city: s.kind === 'city', craft: CRAFT_WORD[c.craft], great: c.great, level: this.placeLevel(s.id), dist }; });
  }

  levelFor(id: PersonId): number {
    const d = this.data();
    if (!d) return 0;
    const p = this.state.persons.get(id);
    if (!p) return 0;
    if (p.might) return p.might.level;
    if (p.lvl) return p.lvl;
    const s = this.sim.world.settlements[p.settlement];
    let l = s ? this.levelAt(s.x, s.z) : 1;
    if (s) l += this.placeLift(s, l);
    const bonus: Partial<Record<CareerId, number>> = { knight: 4, man_at_arms: 3, sergeant: 3, squire: 1, soldier: 1, archer: 1, crossbowman: 1, outlaw: 1, lord: 3 };
    l += bonus[p.career] ?? 0;
    const age = ageYears(p, this.day);
    if (age < 16 || age > 60) l -= 2;
    return Math.max(1, Math.min(MAX_LEVEL, Math.round(l)));
  }

  // ---------------------------------------------------------------------------------------------
  // Where the hero stands
  // ---------------------------------------------------------------------------------------------

  /** The place whose horses and harness are for sale where he stands: at a stable, or at a town's horse fair; −1 elsewhere. */
  horseShop(): number {
    const b = this.deps.player?.body();
    const s = b ? this.sim.world.settlementAt(b.x, b.z) ?? this.nearInside(b.x, b.z) : null;
    if (!b || !s) return -1;
    const fair = s.kind === 'town' || s.kind === 'city';
    return (this.state.buildingsAt.get(s.id) ?? []).some((q) => (q.kind === 'stable' || (fair && FAIR_KINDS.has(q.kind))) && q.construction >= 1 && Math.hypot(q.x - b.x, q.z - b.z) < 20) ? s.id : -1;
  }
  buyMount(tier: number): Result { const r = MO.buyHorse(this, this.horseShop(), tier); if (r.ok) this.dressHorse(); return r; }
  buyHarness(id: string): Result { const r = MO.buyHarness(this, this.horseShop(), id); if (r.ok) this.dressHorse(); return r; }
  wearHarness(id: string): Result { const r = MO.wearHarness(this, id); if (r.ok) this.dressHorse(); return r; }

  /** Where he stands, and the zone as his men's orders want it (companions.ts). */
  at(): { x: number; z: number; yaw: number } | null { return this.deps.player?.body() ?? null; }
  zoneOf(): CM.Zone | undefined { return this.deps.zone as unknown as CM.Zone | undefined; }

  here(): HeroView['here'] {
    const b = this.deps.player?.body();
    const none = { settlement: -1, name: 'the wild', smith: false, market: false, abbey: false };
    if (!b) return none;
    const s = this.sim.world.settlementAt(b.x, b.z) ?? this.nearInside(b.x, b.z);
    if (!s) return none;
    const kinds = new Set<string>((this.state.buildingsAt.get(s.id) ?? []).map((x) => x.kind));
    const smith = [...SMITH_KINDS].some((k) => kinds.has(k));
    const market = s.market || [...MARKET_KINDS].some((k) => kinds.has(k)) || s.kind === 'town' || s.kind === 'city';
    const abbey = s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery' || kinds.has('church') || kinds.has('chapel') || kinds.has('abbey_church') || kinds.has('cathedral');
    return { settlement: s.id, name: s.name, smith, market, abbey };
  }
  private nearInside(x: number, z: number) {
    const s = this.sim.world.nearestSettlement(x, z);
    return s && Math.hypot(s.x - x, s.z - z) < s.radius + 40 ? s : null;
  }

  // ---------------------------------------------------------------------------------------------
  // Sites: props, guards, fights, loot
  // ---------------------------------------------------------------------------------------------

  private addBuilding(kind: string, x: number, z: number, rot: number, near: { id: number; culture: string }, damage = 0): number {
    const st = this.state;
    const id = st.nextBuildingId++;
    const b = {
      id, plot: -1, kind: kind as BuildingState['kind'], level: 1, settlement: near.id, construction: 1, damage, onFire: false, owner: NONE, household: NONE,
      occupied: false, x, z, rot, culture: near.culture, seed: id,
    } as BuildingState;
    st.buildings.set(id, b);
    (st.buildingsAt.get(near.id) ?? st.buildingsAt.set(near.id, []).get(near.id)!).push(b);
    st.touchBuilding(b);
    return id;
  }

  /**
   * Owner's pass (Dec 2026): the town the hero starts in keeps a livery stable, horses tied at its rail for anyone to hire
   * (agents/animals.ts draws them, the player's provider hires them out). Raised once, on a spot the builders would choose for the
   * lord (his land, clear of roads and houses), as near the hero as one is found. A public stable the town has already is used as it is.
   */
  private liveryTries = 0;
  private ensureLivery(d: HeroSave, x: number, z: number): void {
    const s = this.sim.world.settlements[d.home];
    if (!s) return;
    const have = (this.state.buildingsAt.get(s.id) ?? []).find((b) => b.kind === 'stable' && b.household === NONE && b.owner === NONE);
    if (have) { d.stable = have.id; this.touch(); return; }
    const inside = Math.hypot(x - s.x, z - s.z) < s.radius + 60;
    const lord = d.liege ? this.state.persons.get(d.liege) : undefined;
    const who = lord && !lord.death ? lord.id : d.person;
    const spot = this.sim.services.construction?.suggestSpot(who, 'stable', s.id, inside ? { x, z } : undefined) ?? null;
    if (!spot || !spot.ok) {
      // the builders found nowhere yet (the land not read in): try again for a while, then give up for good
      if (++this.liveryTries >= 12) { d.stable = -1; this.touch(); }
      return;
    }
    d.stable = this.addBuilding('stable', spot.x, spot.z, spot.rot, s);
    this.touch();
    this.notify('info', `${s.name} keeps a livery stable: hire a horse at its rail (E) and ride her (F).`);
  }

  private ensureProps(site: HeroSite): void {
    if (site.props || site.kind === 'armoury') return;
    const near = this.sim.world.nearestSettlement(site.x, site.z);
    const props: number[] = [];
    if (site.kind === 'camp' || site.kind === 'rebels') {
      const n = 4 + (site.id % 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + site.id;
        const r = 10 + (i % 2) * 3;
        props.push(this.addBuilding('tent', site.x + Math.cos(a) * r, site.z + Math.sin(a) * r, -a + Math.PI / 2, near));
      }
    } else if (site.kind === 'chest') {
      props.push(this.addBuilding('market_cross', site.x + 3, site.z, site.id, near));
    } else if (site.kind === 'cache') {
      props.push(this.addBuilding('chapel', site.x + 6, site.z + 4, site.id * 0.7, near, 0.55));
    }
    site.props = props;
    this.touch();
  }

  private raiseGuards(site: HeroSite): void {
    if (site.men || site.guards <= 0) return;
    const near = this.sim.world.nearestSettlement(site.x, site.z);
    const rng = this.sim.rng('hero');
    const men: PersonId[] = [];
    for (let i = 0; i < site.guards; i++) {
      const arms = guardArms(site, i);
      const p = createPerson(this.state, rng, {
        culture: near.culture, sex: 'm', age: rng.range(19, 42), day: this.day, settlement: near.id, settlementName: near.name,
        house: NONE, career: arms.career, stage: arms.career === 'outlaw' ? 0 : arms.career === 'knight' ? 2 : 1, tier: arms.tier, estate: arms.career === 'knight' ? 'noble' : 'free',
      });
      p.flags.camp = true;
      if (arms.bow) p.inventory.shortbow = 1;
      if (arms.career === 'archer') p.skills.archery = Math.max(p.skills.archery, 2200);
      p.lvl = Math.min(MAX_LEVEL, site.level + (i === 0 && site.elite ? 3 : 0));
      this.state.touch(p);
      men.push(p.id);
    }
    site.men = men;
    this.touch();
  }

  private alive(site: HeroSite): PersonId[] {
    return (site.men ?? []).filter((id) => { const p = this.state.persons.get(id); return !!p && !p.death && !p.flags.captive; });
  }

  private summon(site: HeroSite, alive: PersonId[]): void {
    const zone = this.deps.zone;
    if (!zone?.summon) return;
    alive.forEach((id, i) => {
      if (zone.agent(id)) return;
      const a = (i / Math.max(1, alive.length)) * Math.PI * 2 + 0.4;
      const r = site.kind === 'camp' || site.kind === 'rebels' ? 4 + (i % 2) * 2 : 6;
      const x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r;
      zone.summon!(id, x, z, Math.atan2(site.x - x, site.z - z));
    });
  }

  private dismiss(site: HeroSite): void {
    const zone = this.deps.zone;
    for (const id of site.men ?? []) if (!this.sim.services.combat?.isFighting(id)) zone?.dismiss?.(id);
  }

  private siteTick(x: number, z: number): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    const combat = this.sim.services.combat;
    const fighting = combat?.isFighting(p.id) ?? false;
    for (const site of d.sites) {
      if (site.done) continue;
      const dist = Math.hypot(site.x - x, site.z - z);
      if (dist < 700) this.ensureProps(site);
      if (dist > 240) { if (site.men?.length && dist < 400) this.dismiss(site); continue; }
      if (site.guards > 0) {
        this.raiseGuards(site);
        const alive = this.alive(site);
        if (!alive.length) { this.cleared(site); continue; }
        if (dist < 110) this.summon(site, alive);
        // they see you: the better you hide, the nearer you come first
        const sees = 30 * (1 - Math.min(0.75, p.might?.stealth ?? 0));
        if (dist < sees && !alive.some((id) => combat?.isFighting(id)) && combat) {
          const id = combat.engage([{ faction: 'player', people: [p.id] }, { faction: bandOf(site).faction, people: alive }], { at: { x: site.x, z: site.z }, reason: site.kind });
          if (id) {
            this.siteFights.set(id, site.id);
            const what = site.kind === 'cache' ? `The wardens of ${site.label} bar your way!` : site.kind === 'chest' ? 'Robbers guard the summit!' : `The ${site.kind === 'rebels' ? 'rebels' : 'outlaws'} of ${site.label} take up arms!`;
            this.notify('danger', `${what} (level ${site.level})`);
          }
        } else if (dist < 110 && !fighting) this.once(`site${site.id}`, 0.3, 'warn', `${site.label}: ${alive.length} armed men, level ${site.level}.`);
        continue;
      }
      // open: the chest, the relic, the camp's spoils
      if (dist < 8 && !fighting) this.open(site);
    }
  }

  private cleared(site: HeroSite): void {
    site.guards = 0;
    this.touch();
    if (site.kind === 'camp' || site.kind === 'rebels') this.open(site);
    else this.notify('quest', `The guards of ${site.label} are beaten. ${site.kind === 'cache' ? 'The relic lies within.' : 'The chest is yours.'}`);
  }

  private open(site: HeroSite): void {
    const d = this.data();
    if (!d || site.done) return;
    site.done = true;
    this.touch();
    const src: LootSource = site.kind === 'cache' ? 'cache' : site.kind === 'chest' ? 'chest' : site.elite ? 'elite' : 'chest';
    const what = site.kind === 'cache' ? `In ${site.label}` : site.kind === 'chest' ? 'In the chest on the summit' : `In the spoils of ${site.label}`;
    this.giveLoot(src, site.level, what);
    const p = this.me();
    if (p && site.kind !== 'cache') {
      const coin = Math.round(site.level * (2 + this.sim.rng('hero.loot').next() * 4));
      p.money += coin;
      this.state.touch(p);
      this.notify('gain', `${formatMoney(coin)} in coin.`);
    }
    this.gainXp(Math.round(10 + site.level * (site.kind === 'cache' ? 30 : 6)), site.kind === 'cache' ? 'a relic won' : 'a place found');
    d.renown += site.kind === 'cache' ? 15 : site.kind === 'chest' ? 2 : 3;
    for (const t of d.tasks) if (t.state === 'active' && t.what === 'clear' && t.ref === site.id) { t.have = 1; this.notify('quest', `${t.title}: done. Go back to ${this.giverName(t)}.`); }
    this.sim.requestSave('site opened');
  }

  // ---------------------------------------------------------------------------------------------
  // Kills
  // ---------------------------------------------------------------------------------------------

  onSlain(victim: PersonId, killer: PersonId): void {
    const d = this.data();
    if (!d) return;
    const v = this.state.persons.get(victim);
    // a guard of a site: the site keeps count
    let site: HeroSite | undefined;
    for (const s of d.sites) if (s.men?.includes(victim)) { site = s; break; }
    if (killer !== d.person && !site) return;
    const p = this.me();
    if (killer === d.person && v) {
      const lvl = this.levelFor(victim);
      const elite = !!site?.elite && site.men?.[0] === victim;
      d.kills++;
      this.gainXp(xpForKill(lvl, d.level, elite || v.career === 'knight'), '');
      // each kind of foe has its own odds (loot.ts FOE_DROPS): a piece of gear, a purse
      const kind = foeKindOf(v.career, elite);
      const luck = Math.min(0.5, (this.totalStats().haggle ?? 0) / 40);
      // where there is a country for him to lie in, he is searched where he fell (spoils.ts; sim/wilds); else it is simply there
      const wilds = !!this.sim.services.wilds;
      const drop = wilds ? { items: [], pence: 0 } : rollFoeDrop(this.sim.rng('hero.loot'), kind, lvl, d.cls, d.level, this.owned(), luck);
      if (wilds) this.lying.set(victim, { kind: bodyKind(v.career, v.rankTier, kind), level: lvl, luck });
      for (const x of drop.items) this.addItem(x.def, x.level, `${v.first} carried`);
      if (drop.pence > 0 && p) {
        p.money += drop.pence;
        this.state.touch(p);
        this.once(`purse${Math.floor(this.day * 24 * 6)}`, 0.01, 'gain', `${FOE_DROPS[kind].label}'s purse: ${formatMoney(drop.pence)}.`);
      }
    }
    if (site && !this.alive(site).length) this.cleared(site);
    this.touch();
  }

  /** Whom he struck down, and what they were, until they are searched (this session: the dead do not lie longer). */
  private readonly lying = new Map<PersonId, { kind: BodyKind; level: number; luck: number }>();

  searchBody(person: PersonId): ActionGain[] {
    const d = this.data(), p = this.me(), v = this.state.persons.get(person);
    if (!d || !p) return [];
    const f = this.lying.get(person) ?? { kind: v ? bodyKind(v.career, v.rankTier, foeKindOf(v.career, false)) : 'levy' as BodyKind, level: v ? this.levelFor(person) : 1, luck: 0 };
    this.lying.delete(person);
    const s = rollSpoils(this.sim.rng('hero.loot'), f.kind, f.level, d.cls, d.level, this.owned(), f.luck);
    const out: ActionGain[] = [];
    if (s.pence > 0) { p.money += s.pence; out.push({ label: 'Coins', amount: coinsOf(s.pence) }); }
    for (const g of s.goods) { p.inventory[g.key] = (p.inventory[g.key] ?? 0) + g.n; out.push({ label: GOODS[g.key]?.name ?? g.key, amount: g.n, ref: g.key }); }
    for (const x of s.items) if (this.addItem(x.def, x.level, `${v?.first ?? 'He'} carried`)) out.push({ label: itemName({ uid: 0, def: x.def, level: x.level }), amount: 1 });
    this.state.touch(p);
    this.touch();
    return out;
  }

  // ---- made to order (craft.ts) ----

  /** What the smith here can make him out of his own stuff, and whether he has it. */
  patternsHere(): Array<CR.Pattern & { lacks: string }> {
    const d = this.data(), p = this.me(), here = this.here();
    if (!d || !p || here.settlement < 0 || !this.shop()?.smith) return [];
    const craft = craftOf(this.sim.world, here.settlement), s = this.sim.world.settlements[here.settlement];
    const list = CR.patterns(d.cls, d.level, craft, Math.floor(this.day / 7), here.settlement, (def) => (craft && s ? makerOf(s.name, craft, def) : undefined), p.might?.buy ?? 1);
    return list.map((x) => ({
      ...x,
      lacks: [...(Object.entries(x.bill) as Array<[CR.Stuff, number]>).map(([k, n]) => [k, n - CR.have((g) => this.countGood(g), k)] as const).filter(([, n]) => n > 0).map(([k, n]) => `${n} more ${CR.STUFF[k].label}`),
        ...(p.money < x.fee ? [`${formatMoney(x.fee - p.money)} more for the smith`] : [])].join(', '),
    }));
  }

  make(index: number): Result {
    const d = this.data(), p = this.me();
    const x = this.patternsHere().find((q) => q.index === index);
    if (!d || !p || !x) return { ok: false, reason: 'You need a smithy, in a village or a town.' };
    if (x.lacks) return { ok: false, reason: `You need ${x.lacks}` };
    if (d.bag.length >= this.bagCap()) return { ok: false, reason: 'Your pack is full' };
    for (const [k, n] of Object.entries(x.bill) as Array<[CR.Stuff, number]>) CR.layDown((g) => this.countGood(g), (g, q) => this.takeGood(g, q), k, n);
    p.money -= x.fee;
    this.state.touch(p);
    this.addItem(x.def, x.level, 'Made for you', x.by);
    this.recompute();
    return { ok: true, message: `The smith makes you a ${itemName({ uid: 0, def: x.def, level: x.level, by: x.by })} out of your own stuff, for ${formatMoney(x.fee)}.` };
  }

  /** Someone the tale still needs: the blow is stayed, and why. */
  spares(id: PersonId): string | null {
    const d = this.data();
    const s = d ? ST.storyOf(d) : null;
    if (!d || !s) return null;
    const p = this.state.persons.get(id);
    if (!p || p.death) return null;
    if (id === d.liege) return `${fullName(p)} is your lord. Your hand will not close on the hilt.`;
    return ST.storyNeeds(s, id) ? `Not ${p.first}. You have need of each other yet.` : null;
  }

  /** A beast killed by the hero (or one of his men): its pelt and its meat. */
  onBeastSlain(kind: string, killer: PersonId, animal = 0): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p || (killer !== d.person && !(d.retinue ?? []).includes(killer))) return;
    const t = BEAST_DROPS[kind];
    if (!t) return;
    const rng = this.sim.rng('hero.loot');
    const got: string[] = [];
    // where the wilds keep the carcass, its meat is taken from it by hand (sim/wilds)
    for (const g of this.sim.services.wilds ? [] : t.goods) {
      if (!rng.chance(g.chance)) continue;
      const n = rng.int(g.n[0], g.n[1]);
      p.inventory[itemKey(g.good)] = (p.inventory[itemKey(g.good)] ?? 0) + n;
      got.push(`${n} ${g.good === 'hide' ? (n === 1 ? 'hide' : 'hides') : 'pounds of meat'}`);
    }
    if (killer === d.person) {
      const b = this.deps.player?.body();
      const lvl = b ? this.beastLevel(animal, b.x, b.z) : 1;
      d.kills++;
      this.gainXp(Math.round(xpForKill(lvl, d.level, false) * (kind === 'boar' ? 1.2 : kind === 'wolf' ? 1 : 0.4)), '');
    }
    if (got.length) { this.state.touch(p); this.notify('gain', `${t.label}: ${got.join(' and ')}.`); }
    this.touch();
  }

  onFell(): void {
    // knocked down in a bout between friends: nothing is lost but his footing (the bout's end mends him: story.ts storyFightEnded)
    if (ST.inBout(this.data())) return;
    this.pendingFall = true;
  }

  private recover(): void {
    this.pendingFall = false;
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    // fallen under a castle, or before a lord's men who keep one: he is not left lying, he is carried off (bound.ts)
    const tale = this.storyPorts();
    const carried = this.below.bond.fell() || this.below.cage.fell() || this.below.fell() || (tale && ST.storyFell(tale)) || this.below.cage.take() || this.carriedOff(d);
    this.stand();
    if (carried) return;
    const combat = this.sim.services.combat;
    const fight = combat?.fightOf?.(p.id) ?? 0;
    if (fight) combat?.disperse?.(fight);
    // the price of a fall (docs/HERO.md §Death): a fifth of the purse and a rank of the tree, the blows first
    const lost = Math.round(p.money * FALL_PURSE);
    p.money -= lost;
    d.deaths++;
    const rank = this.payForFall(d);
    d.lastFall = { day: this.day, pence: lost, rank };
    // (bandaged, he can stand: a leg is in splints, and no wound goes on bleeding until he falls a second time)
    const hp = Math.max(p.health.hp, 0.45);
    if (combat?.fallen?.(p.id) || combat?.wounds(p.id).some((w) => w.bleeding)) combat.mend?.(p.id);
    p.health.hp = hp;
    // wake at the liege's hall, else the nearest abbey, else home
    const lord = d.liege ? this.state.persons.get(d.liege) : undefined;
    let sid = lord && !lord.death ? lord.settlement : d.home;
    const b = this.deps.player?.body();
    if (b) {
      let best = Infinity;
      for (const s of this.sim.world.settlements) {
        if (s.kind !== 'abbey' && s.kind !== 'priory' && s.kind !== 'nunnery') continue;
        const dd = Math.hypot(s.x - b.x, s.z - b.z);
        if (dd < best && dd < 2500) { best = dd; sid = s.id; }
      }
    }
    for (const site of d.sites) this.dismiss(site);
    const s = this.sim.world.settlements[sid];
    if (s) this.deps.player?.placeAt(s.x + 6, s.z + 6);
    if (d.deserter && sid === d.home) { d.deserter = false; d.renown = Math.max(0, d.renown - 10); }
    this.state.touch(p);
    this.touch();
    this.notify('danger', `You fall… and wake at ${s?.name ?? 'a stranger\'s fire'}, bandaged. ${lost > 0 ? `${formatMoney(lost)} of your purse is gone, and` : 'You have lost'} ${rank}.`);
    this.state.log(this.day, 'deed', `${fullName(p)} fell in a fight and lost ${rank}.`, [p.id]);
    this.sim.requestSave('hero fell');
  }

  /**
   * On the ground with the fight over: not struck dead (that is onFell), but with a leg that will not bear him, or beaten
   * senseless. Whoever would carry him off does it now; his own men, if they won, get him on his feet; and nobody is left lying
   * in the road until his wounds close.
   */
  private lieThere(d: HeroSave, dt: number): void {
    const C = this.sim.services.combat, me = this.me();
    if (!C?.fallen || !me) return;
    const f = C.fightOf?.(me.id) ?? 0;
    if (f && f !== this.bout?.id) this.bout = { id: f, reason: C.reasonOf?.(me.id) ?? '', against: C.against?.(me.id)?.factions ?? [], won: false };
    const why = this.bout ? C.fallen(me.id) : null;
    if (!why || me.flags.captive || ST.inBout(d)) { this.lain = 0; if (!f) this.bout = null; return; }
    if (f) return; // (his men fight on over him)
    this.lain += dt;
    if (this.lain < LAIN_TAKEN) return;
    const was = this.bout!;
    // (a duel ends when one of them is down, and he is let up)
    if (was.won || was.reason === 'duel') {
      if (why === 'stun') return;
      const hp = me.health.hp;
      this.stand();
      C.mend?.(me.id);
      me.health.hp = Math.max(0.3, Math.min(hp, 0.6));
      this.state.touch(me);
      this.notify('warn', 'You are got back on your feet, with your wounds bound. Rest before you fight again.');
      return;
    }
    const tale = this.storyPorts();
    if (this.below.under() || !!d.cage || this.below.cage.would() || (tale && ST.storyTakes(tale)) || this.takenBy(d) >= 0 || (why !== 'stun' && this.lain >= LAIN_LONG)) this.recover();
  }
  /**
   * Struck down for good, with men of his own still on their feet: they fight on over him, and nobody carries him off while they
   * do. If they win it he is bandaged where he lies. True while that is still open, or when it has ended well.
   */
  private stoodOver(d: HeroSave, dt: number): boolean {
    const C = this.sim.services.combat, me = this.me(), tale = this.storyPorts();
    if (!C || !me || (tale && ST.storyTakes(tale))) return false;
    const a = C.against?.(me.id), id = C.fightOf?.(me.id) ?? 0;
    if (a && id && id !== this.bout?.id) this.bout = { id, reason: C.reasonOf?.(me.id) ?? '', against: a.factions, won: false };
    // (with the last of the others down the fight's end is a moment away)
    if (a?.beside) { this.lain += dt; return this.lain < STOOD_LONG; }
    if (a || !this.bout?.won) return false;
    this.pendingFall = false;
    this.stand();
    d.deaths++;
    const rank = this.payForFall(d);
    d.lastFall = { day: this.day, pence: 0, rank };
    C.mend?.(me.id);
    me.health.hp = 0.35;
    this.state.touch(me);
    this.touch();
    this.notify('danger', `You were struck down, and your men stood over you till it was won. They have bound your wounds, but you have lost ${rank}. Rest before you fight again.`);
    return true;
  }
  fallen(): boolean { return this.pendingFall; }
  private stand(): void { this.bout = null; this.lain = 0; }

  /** Beaten by the men of a lord who has a dungeon within a day's ride: they take him alive. */
  private carriedOff(d: HeroSave): boolean {
    const sid = this.takenBy(d);
    return sid >= 0 && this.below.capture(sid, 'beaten');
  }
  /** Whose dungeon that would be: its place (-1 = nobody's). */
  private takenBy(d: HeroSave): number {
    const b = this.deps.player?.body(), by = this.sim.services.combat?.against?.(d.person)?.factions ?? this.bout?.against;
    if (!b || !by) return -1;
    // he drew on his own lord and lost: there is a cell for that, wherever it is
    if (this.bout?.reason === 'challenge') return this.below.nearestDungeon(b.x, b.z, Number(/^house:(\d+)$/.exec(by.find((f) => f.startsWith('house:')) ?? '')?.[1] ?? 0), 20000);
    // struck down within or before a place that is no friend's, by its own men: they have him, whatever he is
    if (by.some((f) => !/^(highwaymen|wolves|bandits|beasts|challenged|raiders|tribe|friends?)$/.test(f))) {
      const s = this.sim.world.nearestSettlement(b.x, b.z);
      if (Math.hypot(s.x - b.x, s.z - b.z) < s.radius + 110 && !this.below.friendly(s.id)) {
        if (this.below.dungeonOf(s.id)) return s.id;
        const own = this.sim.services.territory?.ownerOf?.(s.id)?.house ?? 0, at = this.below.nearestDungeon(b.x, b.z, own, 12000);
        if (at >= 0) return at;
      }
    }
    if (d.level < TAKEN_FROM) return -1;
    const house = by.map((f) => /^house:(\d+)$/.exec(f)?.[1]).map(Number).find((h) => h > 0) ?? 0;
    if (!house || house === this.houseOfPerson(d.liege)) return -1;
    return this.below.nearestDungeon(b.x, b.z, house, 9000);
  }

  /** Takes a fall's skill point: a rank of the tree (the blows first), else an unspent point, else the next one earned. Says what went. */
  private payForFall(d: HeroSave): string {
    const id = rankToLose(d.cls, d.skills);
    const n = id ? skillNode(id) : undefined;
    if (id && n) {
      d.skills[id] = (d.skills[id] ?? 0) - 1;
      if (d.skills[id] <= 0) delete d.skills[id];
      d.lostRanks = (d.lostRanks ?? 0) + 1;
      this.recompute();
      const what = (Object.entries(n.per) as Array<[keyof Stats, number]>).filter(([, v]) => v).map(([k, v]) => `-${v} ${FALL_STAT[k] ?? k}`).join(', ');
      return `a rank of ${n.name}${what ? ` (${what})` : ''}`;
    }
    if (d.points > 0) { d.points--; return 'an unspent skill point'; }
    d.pointDebt = (d.pointDebt ?? 0) + 1;
    return 'the next skill point you earn';
  }

  // ---------------------------------------------------------------------------------------------
  // Leave, desertion, other lords' men
  // ---------------------------------------------------------------------------------------------

  private borderTick(x: number, z: number): void {
    const d = this.data();
    const p = this.me();
    const terr = this.sim.services.territory;
    if (!d || !p || !terr) return;
    const sid = terr.settlementOf(x, z);
    const home = this.sim.world.settlements[d.home];
    const outside = !home || Math.hypot(home.x - x, home.z - z) > terr.landsRadius(d.home) + 60;
    const leave = this.leaveUntil();
    if (this.onTheTale()) {
      // the tale sends him all over the country: nobody calls him a deserter for it
      if (d.away || d.deserter) { d.away = false; d.deserter = false; this.touch(); }
    } else if (US.ownLord(this)) {
      if (d.away || d.deserter) { d.away = d.deserter = false; this.touch(); }
    } else if (d.liege && outside && !d.away) {
      d.away = true;
      this.touch();
      if (leave < this.day) {
        d.deserter = true;
        this.notify('danger', `You have left your lord's lands without his leave. His men will take you for a deserter when you come back. (Ask him for leave before you go.)`);
      } else this.notify('info', `You ride out on your lord's leave, until day ${Math.floor(leave)}.`);
    } else if (outside && d.away && d.liege && !d.deserter && leave < this.day) {
      d.deserter = true;
      this.touch();
      this.notify('danger', 'Your leave has run out. Go back to your lord, or be named a deserter.');
    } else if (!outside && d.away) {
      d.away = false;
      this.touch();
      if (d.deserter) this.stopAt(d.home, `Deserter! ${this.lordName(d.liege)}'s men come for you.`);
    }
    // the men of a lord the hero broke faith with
    if (sid >= 0 && d.foes.length) {
      const lord = this.lordOf(sid);
      if (lord && d.foes.includes(lord)) this.stopAt(sid, `You are in the lands of ${this.lordName(lord)}, whose service you left. His men take up arms!`);
    }
  }

  /** Is the hero in the middle of the story (and so on his lord's business wherever he goes)? */
  onTheTale(): boolean {
    const s = ST.storyOf(this.data());
    return !!s && !ST.storyTold(s);
  }

  leaveUntil(): number {
    const d = this.data();
    if (!d) return 0;
    if (this.onTheTale()) return Math.floor(this.day) + 99;
    let until = d.permitTo;
    // a mission away is its own leave
    for (const t of d.tasks) if (t.state === 'active' && t.giver === d.liege && t.kind !== 'job') until = Math.max(until, t.dueDay);
    return until;
  }

  /** The lord's men of a place fall on the hero (once a day). */
  private stopAt(sid: number, text: string): void {
    const d = this.data();
    const p = this.me();
    const combat = this.sim.services.combat;
    const body = this.deps.player?.body();
    if (!d || !p || !combat || !body || combat.isFighting(p.id)) return;
    const key = `s${sid}`;
    if ((this.stopped.get(key) ?? -9) > this.day - 1) return;
    this.stopped.set(key, this.day);
    const men: PersonId[] = [];
    const want: ReadonlySet<string> = new Set(['soldier', 'man_at_arms', 'sergeant', 'archer', 'crossbowman', 'squire']);
    for (const r of this.state.residentsOf(sid)) {
      if (men.length >= 3) break;
      if (r.death || r.flags.player || r.flags.captive || !want.has(r.career) || combat.isFighting(r.id)) continue;
      men.push(r.id);
    }
    if (!men.length) return;
    const zone = this.deps.zone;
    men.forEach((id, i) => { const a = body.yaw + Math.PI + (i - 1) * 0.5; zone?.summon?.(id, body.x + Math.sin(a) * 14, body.z + Math.cos(a) * 14, a + Math.PI); });
    const lord = this.lordOf(sid);
    const id = combat.engage([{ faction: 'player', people: [p.id] }, { faction: `house:${this.houseOfPerson(lord)}`, people: men }], { at: { x: body.x, z: body.z }, reason: 'deserter', intent: 'subdue' });
    if (id) this.notify('danger', text);
  }

  onFightEnded(id: number, winner: string | null, dead: PersonId[]): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    this.post.ended(id, winner, dead);
    this.seatFought(id, winner);
    this.siteFights.delete(id);
    if (this.bout?.id === id) this.bout.won = winner === 'player';
    const sp = this.storyPorts();
    if (sp) ST.storyFightEnded(sp, id, winner);
    if (winner === 'player' && d.deserter && !dead.includes(p.id)) {
      const b = this.deps.player?.body();
      const sid = b ? this.sim.services.territory?.settlementOf(b.x, b.z) ?? -1 : -1;
      if (sid === d.home && d.liege) {
        // beat your own lord's men: there is no going back
        d.foes.push(d.liege);
        this.notify('danger', `You have fought your way free of ${this.lordName(d.liege)}'s men. You serve no lord now: swear to another.`);
        d.liege = 0;
        d.deserter = false;
        this.touch();
      }
    }
  }

  askLeave(): Result {
    const d = this.data();
    if (!d || !d.liege) return { ok: false, reason: 'You serve no lord.' };
    if (US.ownLord(this)) return { ok: false, reason: 'You are the lord here: you need nobody\'s leave.' };
    if (d.deserter) return { ok: false, reason: 'A deserter asks no leave: come back and take your punishment, or swear to another lord.' };
    d.permitTo = Math.floor(this.day) + PERMIT_DAYS;
    this.touch();
    return { ok: true, message: `"Go, and be back within ${PERMIT_DAYS} days." You have leave to travel until day ${d.permitTo}.` };
  }

  swear(lordId: PersonId): Result {
    const d = this.data();
    const lord = this.state.persons.get(lordId);
    if (!d || !lord || lord.death) return { ok: false, reason: 'No such lord' };
    if (US.ownLord(this)) return { ok: false, reason: 'You kneel to nobody now.' };
    if (lordId === d.liege) return { ok: false, reason: 'You already serve him.' };
    if (d.foes.includes(lordId)) return { ok: false, reason: 'He remembers that you left him.' };
    if (!this.state.titlesHeldBy(lordId).size) return { ok: false, reason: 'He holds no lands to keep a knight on.' };
    const need = 10 + d.level * 2;
    if (d.renown < need && d.liege) return { ok: false, reason: `He has not heard of you: renown ${d.renown} of ${need}.` };
    const old = d.liege;
    const honourable = !old || (d.permitTo >= this.day && !d.deserter);
    if (old && !honourable) d.foes.push(old);
    d.liege = lordId;
    d.home = lord.settlement;
    d.wakeAt = lordId;
    d.deserter = false;
    d.away = false;
    d.permitTo = 0;
    for (const t of d.tasks) if (t.state === 'active' && t.giver === old) t.state = 'failed';
    this.touch();
    const s = this.sim.world.settlements[lord.settlement];
    return { ok: true, message: `You kneel and swear fealty to ${fullName(lord)}. ${s ? `${s.name} is your home now.` : ''}${old && !honourable ? ` ${this.lordName(old)} will call you oathbreaker.` : ''}` };
  }

  lordName(id: PersonId): string { const p = this.state.persons.get(id); return p ? fullName(p) : 'your lord'; }

  // ---------------------------------------------------------------------------------------------
  // Tasks
  // ---------------------------------------------------------------------------------------------

  taskWorld(): TaskWorld | null {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return null;
    const liegeHouse = this.houseOfPerson(d.liege);
    let realm: ReturnType<typeof militaryContext>['realm'] | null = null;
    try { realm = militaryContext(this.sim).realm; } catch { realm = null; }
    return {
      state: this.state, world: this.sim.world, day: this.day, save: d, hero: p,
      levelAt: (x, z) => this.levelAt(x, z),
      lordOf: (sid) => this.lordOf(sid),
      targets: () => C.targets(this),
      enemyHouseOf: (sid) => {
        const h = this.sim.services.territory?.ownerOf?.(sid)?.house ?? 0;
        if (!h || !liegeHouse || h === liegeHouse) return 0;
        if (realm && (realm.chain(liegeHouse).includes(h) || realm.chain(h).includes(liegeHouse))) return 0;
        return h;
      },
    };
  }

  scenarioWorld(): SC.ScenarioWorld | null {
    const d = this.data();
    return d ? { sim: this.sim, save: d, day: this.day, levelAt: (x, z) => this.levelAt(x, z) } : null;
  }

  /** What a relief or a lord in his hall asks of the world (missions.ts). */
  /** A thing done for a way in (inside.ts). */
  inside(task: number, id: string): Result {
    const P = this.missionPorts(), t = this.data()?.tasks.find((x) => x.id === task);
    return P && t?.ms ? IN.insideAct(P, t, id) : { ok: false };
  }

  missionPorts(): MI.MissionPorts | null {
    const b = this.deps.player?.body();
    if (!b || !this.data()?.tasks.some((t) => t.ms)) return null;
    return {
      H: this, zone: this.deps.zone as MI.MissionZone | undefined, combat: this.sim.services.combat as MI.MissionPorts['combat'],
      at: { x: b.x, y: b.y ?? 0, z: b.z, yaw: b.yaw }, mounted: this.deps.player?.mounted?.() ?? false,
      band: CO.followers(this, C.aliveRetinue(this)).map((q) => q.id),
      standing: (sid, by, why) => this.sim.services.standing?.change(sid, by, why),
      below: { where: () => { const at = this.data()?.below?.at; return at ? { kind: at.kind, sid: at.sid } : null; }, crowd: () => this.below.crowd(), held: () => this.below.heldLeft(), armed: () => !!this.below.gaol()?.arms, relief: (n) => this.below.relief(n) },
      castOut: (x, z, yaw) => this.deps.player?.placeAt(x, z, yaw),
      done: (t) => { if (!this.state.persons.get(t.giver) || t.giver === this.data()?.person) this.turnIn(t.id); },
      failed: (t, why) => { t.state = 'failed'; this.notify('loss', why); this.endScenario(t); this.touch(); },
    };
  }

  /** His first city, for his lord: not with a host, but from under its floor (stroke.ts). */
  firstStroke(sid: number): Result {
    const d = this.data(), s = this.sim.world.settlements[sid];
    if (!d || !s) return { ok: false, reason: 'No hero' };
    if (this.strokeOn(sid)) return { ok: false, reason: 'You have that in hand already.' };
    const t = SK.strokeTask(this, d.liege || d.person, s);
    if (!t) return { ok: false, reason: `There is no way under ${s.name}.` };
    t.id = d.nextTask++;
    d.tasks.push(t);
    this.touch();
    return { ok: true, message: `No host will storm ${s.name}. There is a grating in the bank outside its wall, and a dungeon full of people who do not love its lord.` };
  }
  strokeOn(sid: number): HeroTask | undefined { return this.data()?.tasks.find((t) => t.state === 'active' && !!t.ms?.under && t.ms.sid === sid); }

  /** From the siege camp: go in by night after the lord of the place (app/campaign.ts). */
  throneStroke(sid: number): Result {
    const d = this.data(), s = this.sim.world.settlements[sid];
    if (!d || !s) return { ok: false, reason: 'No hero' };
    if (d.tasks.some((t) => t.state === 'active' && t.what === 'throne' && t.ref === sid)) return { ok: false, reason: 'You have that in hand already.' };
    const t = MI.throneTask(this, d.liege || d.person, s, true);
    if (!t) return { ok: false, reason: `There is no hall in ${s.name} for its lord to sit in.` };
    t.id = d.nextTask++;
    d.tasks.push(t);
    this.touch();
    return { ok: true, message: `${t.title}: go in by the gate after dark, or as you can.` };
  }

  /** From the siege camp: under the wall by the drain, and the bar lifted from inside. */
  gatesStroke(sid: number): Result {
    const d = this.data(), s = this.sim.world.settlements[sid];
    if (!d || !s) return { ok: false, reason: 'No hero' };
    if (d.tasks.some((t) => t.state === 'active' && t.what === 'gates' && t.ref === sid)) return { ok: false, reason: 'You have that in hand already.' };
    const t = IN.gatesTask(this, d.liege || d.person, s, true);
    if (!t) return { ok: false, reason: `There is no drain under the walls of ${s.name}.` };
    t.id = d.nextTask++;
    d.tasks.push(t);
    this.touch();
    return { ok: true, message: `${t.title}: there is a grating in the bank outside the wall. Go by night if you can.` };
  }

  /** The garrison's own armoury, broken open (inside.ts §Their armoury): a new kind of weapon, and whoever heard it. */
  raidArmoury(bid: number): Result {
    const d = this.data(), b = this.state.buildings.get(bid), me = this.me(), at = this.deps.player?.body();
    const r = b && d ? IN.rackState(this, b, d.raided) : null;
    if (!d || !b || !me || !r?.ready) return { ok: false, reason: r?.why ?? 'There is no armory here.' };
    (d.raided ??= {})[b.settlement] = this.day;
    const s = this.sim.world.settlements[b.settlement], lv = Math.max(1, this.levelAt(s.x, s.z)), got = newWeapon(this, this.sim.rng('hero.raid'), lv);
    this.giveLoot('armoury', lv, `From the armory of ${s.name}`);
    this.gainXp(25 + lv * 5, 'the armory broken open');
    this.sim.services.standing?.change(b.settlement, -8, 'their armory was robbed');
    const combat = this.sim.services.combat, zone = this.deps.zone;
    // with no fight to cover the noise, those whose arms they are come to see
    if (at && combat && zone?.summon && !combat.isFighting(me.id)) {
      // (those within earshot first, then the watch off duty; a man on the far wall hears nothing)
      const off = (p: Person): number => { const a = zone.agent(p.id); return a ? Math.hypot(a.x - at.x, a.z - at.z) : EARSHOT - 1; };
      const men = C.soldiersAt(this.sim, b.settlement).filter((p) => p.id !== me.id && !combat.isFighting(p.id) && !p.flags.captive && off(p) < EARSHOT)
        .sort((p, q) => off(p) - off(q) || p.id - q.id).slice(0, 3);
      men.forEach((p, i) => {
        if (!zone.agent(p.id)) {
          const a = at.yaw + Math.PI + (i - 1) * 0.6, o = { x: at.x + Math.sin(a) * 15, z: at.z + Math.cos(a) * 15 };
          if (zone.nav.walkable(o.x, o.z) || zone.nav.nearestWalkable(o.x, o.z, 14, o)) zone.summon!(p.id, o.x, o.z, a + Math.PI, { main: 'spear', off: 'shield_heater' });
        }
      });
      const here = men.filter((p) => zone.agent(p.id)).map((p) => p.id);
      if (here.length) combat.engage([{ faction: 'player', people: [me.id, ...CO.followers(this, C.aliveRetinue(this)).filter((p) => zone.agent(p.id)).map((p) => p.id)] }, { faction: `house:${this.foreignHouseOf(b.settlement)}`, people: here }], { at: { x: at.x, z: at.z }, reason: 'armoury', yieldAllowed: true });
      if (here.length) this.notify('danger', 'They heard the lock go. Here they come.');
    }
    this.touch();
    return { ok: true, message: got ? `${got}. ${WIELD}` : 'You take what you can carry.' };
  }

  private scenarioPorts(): SC.ScenarioPorts | null {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return null;
    return {
      sim: this.sim, hero: p, retinue: CO.followers(this, C.aliveRetinue(this)).map((q) => q.id),
      zone: this.deps.zone as SC.ScenarioPorts['zone'],
      combat: this.sim.services.combat as SC.ScenarioPorts['combat'],
      notify: (k, text) => this.notify(k, text),
      done: (t) => this.reward(t),
      touch: () => this.touch(),
    };
  }

  /** Ends a scenario that is given up or failed: the one waiting out there goes home, the beasts go. */
  private endScenario(t: HeroTask): void {
    if (t.ms) MI.missionEnd({ H: this, zone: this.deps.zone as MI.MissionZone | undefined, combat: this.sim.services.combat as MI.MissionPorts['combat'] }, t);
    if (!t.sc) return;
    const zone = this.deps.zone;
    SC.scenarioEnd({ zone: zone as SC.ScenarioPorts['zone'] }, t);
    if (t.sc.ward && t.sc.ward === t.giver) zone?.command(t.sc.ward, { kind: 'resume' });
    else if (t.sc.ward) zone?.dismiss?.(t.sc.ward);
    for (const id of t.sc.men ?? []) if (!this.sim.services.combat?.isFighting(id)) zone?.dismiss?.(id);
  }

  /** The House of a settlement's holder if it lies outside the liege's realm (a place he may make war on), else 0. */
  foreignHouseOf(sid: number): number {
    const d = this.data();
    if (!d) return 0;
    const liegeHouse = this.houseOfPerson(d.liege);
    const h = this.sim.services.territory?.ownerOf?.(sid)?.house ?? 0;
    if (!h || !liegeHouse || h === liegeHouse) return 0;
    try {
      const realm = militaryContext(this.sim).realm;
      if (realm.chain(liegeHouse).includes(h) || realm.chain(h).includes(liegeHouse)) return 0;
    } catch { /* no military module: any other House will do */ }
    return h;
  }

  /** How a place stands to him: his own side's, a friend's, or one where they would draw on him (the swords on the map). */
  sideOf(sid: number): 'foe' | 'friend' | null {
    const d = this.data(), me = this.me();
    if (!d || !me) return null;
    const p = d.post, own = this.houseOfPerson(d.liege) || me.house, h = this.sim.services.territory?.ownerOf?.(sid)?.house ?? 0;
    if (p?.raid?.foe === sid || p?.prices.some((q) => q.sid === sid)) return 'foe';
    if (sid === d.home || (h && (h === own || h === me.house))) return 'friend';
    if ((this.sim.services.standing?.of(sid) ?? 0) <= -50) return 'foe';
    if (!h || !own) return null;
    const st = this.sim.services.politics?.stance(own, h) ?? 'neutral';
    if (st === 'war' || st === 'hostile') return 'foe';
    return st === 'alliance' || st === 'kin' || st === 'vassal' || st === 'liege' || !this.foreignHouseOf(sid) ? 'friend' : null;
  }

  /** Why the hero cannot urge a war now, or null. */
  /** An arrow has come down while the straw of a match stood (combat calls it). */
  private readonly arrowDown = (a: import('../wave3').StrawArrow): void => { const sp = this.storyPorts(); if (sp) ST.storyArrow(sp, a); };
  /** What the story asks of the world (story.ts). */
  storyPorts(): ST.StoryPorts | null {
    const d = this.data();
    if (!d || !this.me()) return null;
    const b = this.deps.player?.body();
    return {
      H: this, zone: this.deps.zone as ST.StoryZone | undefined, combat: this.sim.services.combat as ST.StoryCombat | undefined,
      at: b && !d.below?.at ? { x: b.x, z: b.z, yaw: b.yaw } : null,
      lordOf: (sid) => this.lordOf(sid),
      addItem: (def, level, why) => this.addItem(def, level, why),
      giveLoot: (src, level, why) => this.giveLoot(src, level, why),
      friend: () => { const at = this.at(); if (at) CM.rareFriend(this, this.sim.world.nearestSettlement(at.x, at.z).id, 0.05); },
      owned: () => this.owned(),
      recompute: () => this.recompute(),
      march: (sid) => this.marchStory(sid),
      settleWar: () => { for (const t of d.tasks) if (t.state === 'active' && t.what === 'conquer' && t.giver === d.liege && this.ready(t)) this.turnIn(t.id); },
      marchOwn: (sid, size) => this.opts.marchOwn?.(d.person, sid, size) ?? { ok: false, reason: 'There is no host to raise here.' },
      open: () => this.sim.events.emit('ui', { panel: 'ext', name: 'scene' }),
      mounted: () => this.deps.player?.mounted?.() ?? false,
      count: (goods) => goods.reduce((n, g) => n + this.countGood(g), 0),
      take: (goods, n) => { let left = n; for (const g of goods) { const k = Math.min(left, this.countGood(g)); if (k > 0) this.takeGood(g, k); left -= k; } },
      bush: (x, z) => this.nearBush(x, z),
      carriage: this.sim.services.wilds?.raise ? {
        raise: (from, label) => this.sim.services.wilds?.raise?.('noble', { from, label }) ?? 0,
        get: (id) => this.sim.services.wilds?.parties().find((p) => p.id === id) ?? null,
      } : undefined,
      wreck: (at) => this.sim.services.wilds?.wreck?.(at),
      standing: (sid, by, why) => this.sim.services.standing?.change(sid, by, why),
      horse: (tier) => this.giveHorse(tier),
      below: (this.deps.zone as { goBelow?: unknown } | undefined)?.goBelow ? {
        take: (sid, key) => {
          // {rival}'s own seat, else the nearest of his friends, else (a small world at peace) whoever has one
          const near = (house: number): number => this.below.nearestDungeon(b?.x ?? 0, b?.z ?? 0, house, Infinity);
          let at = this.below.dungeonOf(sid) ? sid : near(0);
          if (at < 0) at = near(-1);
          return at >= 0 && this.below.capture(at, 'ambush', key);
        },
        stage: () => { const r = d.below?.bound; return !r ? null : r.got ? 'out' : r.loose ? 'gear' : 'cell'; },
        where: () => d.below?.at ? { kind: d.below.at.kind, sid: d.below.at.sid } : null,
        freed: () => d.below?.freed ?? 0,
        drained: (sid) => this.below.hasSewer(sid),
        gaol: (sid) => sid >= 0 ? !!this.below.dungeonOf(sid) : this.below.nearestDungeon(b?.x ?? 0, b?.z ?? 0, -1, Infinity) >= 0,
        mouth: (sid, kind) => { if (kind === 'sewer') return this.below.gratings(sid)?.out ?? null; const k = this.below.dungeonOf(sid); return k ? this.below.head(k) ?? { x: k.x, z: k.z } : null; },
        nearest: () => { const n = this.below.nearestDungeon(b?.x ?? 0, b?.z ?? 0, 0, Infinity); return n >= 0 ? n : this.below.nearestDungeon(b?.x ?? 0, b?.z ?? 0, -1, Infinity); },
      } : undefined,
      houses: this.sim.services.wilds?.twoHouses ? {
        of: (sid) => !!this.sim.services.wilds?.twoHouses?.(sid), served: () => this.sim.services.wilds?.served?.() ?? 0,
        errand: () => { const e = this.sim.services.wilds?.errand?.(); return e ? { x: e.x, z: e.z, label: e.title } : null; },
      } : undefined,
      stroke: {
        start: (sid) => this.firstStroke(sid).ok, on: (sid) => !!this.strokeOn(sid), taken: (sid) => d.firstCity !== undefined || !this.foreignHouseOf(sid),
        spot: (sid) => { const t = this.strokeOn(sid); return t && b ? MI.missionSpot(this, t, b) : null; }, hint: (sid) => { const t = this.strokeOn(sid); return t ? MI.missionHint(this, t, b ?? null) : undefined; },
      },
      highSeat: () => this.takeSeat(),
      hall: (sid) => { const h = treatyHouse(this, sid); return h ? { x: h.x, z: h.z } : null; },
      gain: (goods, quiet) => {
        const me = this.me();
        if (!me) return;
        for (const [g, n] of Object.entries(goods)) { const k = itemKey(g, 1); me.inventory[k] = (me.inventory[k] ?? 0) + n; }
        this.state.touch(me);
        if (!quiet) this.notify('gain', `Into your bag: ${Object.entries(goods).map(([g, n]) => `${n} ${(n === 1 ? GOODS[g]?.unitOne : GOODS[g]?.unit) ?? g}`).join(', ')}.`);
      },
      weapon: { out: () => this.deps.player?.drawn?.() ?? true, draw: (on) => this.deps.player?.setDrawn?.(on) },
      lane: (at, dist, from, off) => {
        const nav = (this.deps.zone as { nav?: import('../../agents/types').NavApi } | undefined)?.nav;
        return nav ? findLane(nav, at, dist, from, off) : { x: at.x, z: at.z, yaw: 0, dist };
      },
      groundY: (x, z) => (this.deps.zone as { nav?: { groundY(x: number, z: number): number } } | undefined)?.nav?.groundY(x, z) ?? this.sim.world.heightAt(x, z),
      clear: (x0, z0, x1, z1) => (this.deps.zone as { nav?: { lineClear?(a: number, b: number, c: number, d: number): boolean } } | undefined)?.nav?.lineClear?.(x0, z0, x1, z1) ?? true,
      straw: this.arrowDown,
      bowed: () => { const m = this.equipped('main'), k = m ? itemDef(m.def)?.base : ''; return k === 'crossbow' ? 'bolt' : k === 'shortbow' || k === 'longbow' ? 'arrow' : null; },
      crown: (court) => this.crown(court),
      settlementAt: (x, z) => this.sim.services.territory?.settlementOf(x, z) ?? -1,
      realmChanged: () => { try { militaryContext(this.sim).realm.invalidate(); } catch { /* no military in this world */ } },
      inHost: () => { if (this.opts.inField) return this.opts.inField(); try { return militaryContext(this.sim).armyOfPerson.has(d.person); } catch { return false; } },
    };
  }

  /** What taking a village with his own men asks of the world (seize.ts). */
  seizePorts(): SZ.SeizePorts {
    const b = this.deps.player?.body();
    return { H: this, zone: this.deps.zone, combat: this.sim.services.combat as SZ.SeizePorts['combat'], at: b ? { x: b.x, z: b.z } : null };
  }

  private nearBush(x: number, z: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, bd = Infinity;
    for (const r of [140, 420, 900]) {
      for (const t of this.sim.services.wilds?.near(x, z, r) ?? []) {
        if (t.kind !== 'berries') continue;
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < bd) { bd = d; best = { x: t.x, z: t.z }; }
      }
      if (best) return best;
    }
    return null;
  }

  /** A horse of the hero's own, in his household's stable (mounts.ts): by the tale, at least this good. */
  private giveHorse(tier = 1): void {
    const before = this.data()?.mount;
    const k = MO.giveHorse(this, tier);
    if (!k || (before ?? -1) >= tier) return;
    this.dressHorse();
    this.notify('gain', `${k.name[0].toUpperCase()}${k.name.slice(1)} is yours: ${k.about}. Press X to whistle for her; F beside her to mount.`);
  }

  /** The horses of his household standing about take the coat of the one he has now. */
  dressHorse(): void {
    const k = MO.horseOf(this), hh = this.me()?.household;
    if (!k || !hh) return;
    for (const a of (this.deps.zone as { animals?(): readonly { kind: string; owner: number; draw: { coat: number } }[] } | undefined)?.animals?.() ?? []) if (a.kind === 'horse' && a.owner === hh) a.draw.coat = k.coat;
  }

  /** The realm whose head is this city has a new king. */
  private crown(court: number): void {
    const p = this.me();
    const w = this.sim.world;
    const s = w.settlements[court];
    if (!p || !s) return;
    const k = w.kingdoms.find((x) => x.capital === court) ?? w.kingdoms.find((x) => x.counties.some((c) => w.counties[c]?.settlements.includes(court)));
    const t = k ? this.state.titleFor('kingdom', k.id) : undefined;
    const pol = this.sim.services.politics as { bestow?(title: number, to: PersonId, liege: PersonId, why: string): Result } | undefined;
    if (t && pol?.bestow) pol.bestow(t.id, p.id, 0, 'taken with the crown');
    p.estate = 'noble';
    p.rankTier = 7;
    this.state.touch(p);
    this.notify('quest', k ? `${k.name} is yours to keep.` : 'The realm is yours to keep.');
    this.touch();
  }

  /** What to do now: the tale's step, else the first task in hand. */
  private card: { at: number; rev: number; v: ST.StoryCard | null } | null = null;
  tale(): ST.StoryCard | null {
    const at = Math.floor(this.day * 1800 * 4);
    if (this.card && this.card.at === at && this.card.rev === this.rev) return this.card.v;
    const sp = this.storyPorts();
    const v = this.herenow(sp) ?? (sp ? ST.storyTale(sp) : null) ?? this.taskCard();
    this.card = { at, rev: this.rev, v };
    return v;
  }
  /** What cannot wait for the tale: a cell he is in, a place he has come to on an errand. */
  private herenow(sp: ST.StoryPorts | null): ST.StoryCard | null {
    const d = this.data(), b = this.deps.player?.body();
    if (!d || !b) return null;
    if (d.bond) return this.below.bond.card();
    if (d.cage) return this.below.cage.card();
    if (d.below?.bound && !d.below.bound.tale) {
      const s = this.sim.world.settlements[d.below.bound.sid];
      return { key: `bound:${d.below.bound.bid}`, title: 'Taken', why: `You are under ${s?.name ?? 'a castle'}, and not as a guest.`, reward: 'your arms, and the sky', steps: [{ text: 'Get out of the dungeon', done: false, hint: ST.escapeHint(sp?.below?.stage() ?? null) }] };
    }
    if (d.below?.bound) return null;
    // his own town with the enemy at its gate, and what he has taken on for one of a city's great houses
    const raid = d.post?.raid, home = this.sim.world.settlements[d.home];
    if (raid && home) {
      const foe = this.sim.world.settlements[raid.foe], late = this.day >= raid.day, near = Math.hypot(home.x - b.x, home.z - b.z) < home.radius + 260;
      const g = late && near && foe ? this.post.gate(home, foe) : null;
      if (late || this.day > raid.day - 0.25) return { key: `raid:${raid.foe}`, title: `${home.name} in danger`, why: `Men of ${foe?.name ?? 'the enemy'} are coming.`, reward: 'your own roof',
        steps: [{ text: g ? 'To the gate, and throw them back' : `Be at ${home.name} when they come`, done: false, hint: g ? 'Go in among your own men.' : 'Any bird can take word to them to bar the gate.', target: { kind: 'place', id: -1, x: g?.x ?? home.x, z: g?.z ?? home.z, label: g ? 'the gate' : home.name } }] };
    }
    const er = this.sim.services.wilds?.errand?.();
    if (er && Math.hypot(er.x - b.x, er.z - b.z) < 900) return { key: `errand:${er.sid}:${er.text}`, title: er.title, why: 'You gave your word.', steps: [{ text: er.text, hint: er.hint, done: false, target: { kind: 'place', id: -1, x: er.x, z: er.z, label: er.title } }] };
    const t = d.tasks.find((x) => { const s = x.ms && x.state === 'active' ? this.sim.world.settlements[x.ms.sid] : undefined; return !!s && Math.hypot(s.x - b.x, s.z - b.z) < s.radius + 650; });
    return t ? this.taskCard(t) : null;
  }
  private taskCard(own?: HeroTask): ST.StoryCard | null {
    const d = this.data();
    const t = own ?? d?.tasks.find((x) => x.state === 'active');
    if (!d || !t) return null;
    const ready = this.ready(t);
    const g = this.state.persons.get(t.giver);
    const w = this.sim.world;
    const site = t.what === 'clear' ? d.sites.find((s) => s.id === t.ref) : undefined;
    const to = t.sc && !ready ? { x: t.sc.x, z: t.sc.z, label: t.title }
      : ready && g ? null
        : site ? { x: site.x, z: site.z, label: site.label }
          : t.ms ? MI.missionSpot(this, t, this.deps.player?.body() ?? null) : t.what === 'reach' || t.what === 'conquer' ? (w.settlements[t.ref] ? { x: w.settlements[t.ref].x, z: w.settlements[t.ref].z, label: w.settlements[t.ref].name } : null) : null;
    const who = t.what === 'deliver' ? this.state.persons.get(t.ref) : g;
    const pos = who ? (this.deps.zone?.agent(who.id) ?? (this.deps.zone as ST.StoryZone | undefined)?.whereabouts?.(who.id) ?? w.settlements[who.settlement]) : undefined;
    const target = to ? { kind: 'place' as const, id: -1, ...to } : who && pos ? { kind: 'person' as const, id: who.id, x: pos.x, z: pos.z, label: fullName(who) } : undefined;
    return {
      key: `t:${t.id}`, title: t.title, why: g ? `Asked by ${fullName(g)}.` : '',
      steps: [{ text: ready ? `Go back to ${this.giverName(t)}` : t.title, done: false, target, ...(t.ms && !ready ? { hint: MI.missionHint(this, t, this.deps.player?.body() ?? null) } : {}), ...(t.need > 1 ? { progress: Math.min(t.need, t.what === 'fetch' ? this.countGood(t.good ?? '') : t.have), goal: t.need } : {}) }],
      reward: `${formatMoney(t.pence)}, ${t.xp} experience`,
    };
  }

  /** The tale sends the liege's host to war (story.ts storyMarch): as an urging, without the renown it costs. */
  marchStory(sid: number): Result {
    const d = this.data();
    const w = this.taskWorld();
    if (!d || !w) return { ok: false, reason: 'No hero' };
    if (!d.liege) return { ok: false, reason: 'You serve no lord.' };
    if (d.tasks.some((t) => t.state === 'active' && t.what === 'conquer')) return { ok: false, reason: 'He already has a war in hand.' };
    const r = this.opts.march?.(d.liege, sid) ?? { ok: false, reason: 'There is no host to raise here.' };
    if (!r.ok) return { ok: false, reason: r.reason };
    C.stiffen(this.sim, sid);
    const t = conquerTask(w, d.liege, sid, this.state.persons.get(d.liege)?.settlement ?? -1);
    t.id = d.nextTask++;
    d.tasks.push(t);
    this.touch();
    return { ok: true, message: `The host marches on ${this.sim.world.settlements[sid]?.name}. Ride with it.` };
  }

  urgeWhy(): string | null {
    const d = this.data();
    if (!d) return 'No hero';
    if (!d.liege) return 'You serve no lord.';
    if (US.ownLord(this)) return d.tasks.some((t) => t.state === 'active' && t.what === 'conquer') ? 'Your host is in the field already.' : this.storyPorts()?.inHost() ? 'You are in the field already.' : null;
    if (d.level < 3) return 'Your lord does not take counsel from a green recruit: come back at level 3.';
    if (d.renown < C.urgeCost(d)) return `Renown ${d.renown} of ${C.urgeCost(d)}: do him more service first.`;
    if (d.tasks.some((t) => t.state === 'active' && t.what === 'conquer')) return 'He already has a war in hand.';
    return null;
  }

  urge(sid: number): Result {
    const d = this.data();
    const w = this.taskWorld();
    if (!d || !w) return { ok: false, reason: 'No hero' };
    const why = this.urgeWhy();
    if (why) return { ok: false, reason: why };
    if (!C.targets(this, 12).some((t) => t.sid === sid)) return { ok: false, reason: 'He will not march on that place.' };
    if (SK.firstCity(this, sid)) return this.firstStroke(sid);
    if (US.ownLord(this)) {
      // his own host, out of his own places: nobody has to be asked
      for (const h of C.heldPlaces(this)) C.stiffen(this.sim, h);
      C.callIn(this.sim, d.home, 34);
      C.stiffen(this.sim, sid);
      const own = this.opts.marchOwn?.(d.person, sid, Math.min(110, 36 + 12 * C.heldPlaces(this).length + C.aliveRetinue(this).length)) ?? { ok: false, reason: 'There is no host to raise here.' };
      if (!own.ok) return { ok: false, reason: own.reason };
      const t = conquerTask(w, d.person, sid, d.home);
      t.id = d.nextTask++; t.pence = 0;
      d.tasks.push(t);
      this.touch();
      return { ok: true, message: `Your host marches on ${this.sim.world.settlements[sid]?.name}, and you at the head of it.` };
    }
    const r = this.opts.march?.(d.liege, sid) ?? { ok: false, reason: 'There is no host to raise here.' };
    if (!r.ok) return { ok: false, reason: r.reason };
    C.stiffen(this.sim, sid); // the place's lord sends for men: spearmen, archers and a knight or two hold it
    const t = conquerTask(w, d.liege, sid, this.state.persons.get(d.liege)?.settlement ?? -1);
    t.id = d.nextTask++;
    d.tasks.push(t);
    d.renown -= 8;
    this.touch();
    return { ok: true, message: `Your lord heeds you: the host marches on ${this.sim.world.settlements[sid]?.name}. Ride with it.` };
  }

  offers(giver: PersonId): HeroTask[] {
    const d = this.data();
    const w = this.taskWorld();
    const g = this.state.persons.get(giver);
    if (!d || !w || !g || g.death) return [];
    if ((d.given[String(giver)] ?? -9) >= Math.floor(this.day) && giver !== d.liege) return [];
    let list: HeroTask[] = [];
    if (giver === d.liege) list = [...liegeOffers(w, g), ...MI.missionOffers(this, g, (salt) => new Rng(`${this.state.seed}:mission:${salt}:${giver}:${Math.floor(this.day)}`).next())];
    else if (isAbbeyGiver(w, g)) list = abbeyOffers(w, g);
    else {
      // a trouble of their own (scenarios.ts), then the day's work
      const sw = this.scenarioWorld();
      const sc = sw ? SC.scenarioFor(sw, g) : null;
      const st = sc && sw ? SC.scenarioTask(sw, g, sc.def, sc.ward) : null;
      if (st) list.push(st);
      if (canGiveJob(w, g)) { const j = jobOffer(w, g); if (j) list.push(j); }
    }
    // nothing twice: what is already taken from the same giver
    return list.filter((t) => !d.tasks.some((x) => x.state === 'active' && x.giver === giver && x.title === t.title));
  }

  accept(giver: PersonId, index: number): Result {
    const d = this.data();
    if (!d) return { ok: false, reason: 'No hero' };
    const t = this.offers(giver)[index];
    if (!t) return { ok: false, reason: 'That is no longer asked of you.' };
    if (d.tasks.filter((x) => x.state === 'active').length >= 8) return { ok: false, reason: 'You have enough on your hands (8 tasks).' };
    if (t.what === 'conquer' && SK.firstCity(this, t.ref)) return this.firstStroke(t.ref);
    if (t.what === 'conquer') {
      const r = this.opts.march?.(giver, t.ref) ?? { ok: false, reason: 'There is no host to raise here.' };
      if (!r.ok) return { ok: false, reason: r.reason };
      C.stiffen(this.sim, t.ref);
    }
    t.id = d.nextTask++;
    d.tasks.push(t);
    if (giver !== d.liege) d.given[String(giver)] = Math.floor(this.day);
    this.touch();
    return { ok: true, message: `Taken: ${t.title}.` };
  }

  abandon(id: number): Result {
    const d = this.data();
    const t = d?.tasks.find((x) => x.id === id && x.state === 'active');
    if (!d || !t) return { ok: false, reason: 'No such task' };
    t.state = 'failed';
    if (t.giver === d.liege) d.renown = Math.max(0, d.renown - 3);
    this.endScenario(t);
    this.touch();
    return { ok: true, message: `You give up: ${t.title}.` };
  }

  giverName(t: HeroTask): string { const g = this.state.persons.get(t.giver); return g ? g.first : 'whoever asked'; }

  ready(t: HeroTask): boolean {
    if (t.state !== 'active') return false;
    if (t.what === 'fetch') return this.countGood(t.good ?? '') >= t.need;
    return t.have >= t.need;
  }

  countGood(good: string): number {
    const p = this.me();
    if (!p || !good) return 0;
    let n = 0;
    for (const [k, q] of Object.entries(p.inventory)) if (k === good || k.startsWith(`${good}#`)) n += q;
    return Math.floor(n);
  }

  takeGood(good: string, qty: number): void {
    const p = this.me();
    if (!p) return;
    let left = qty;
    for (const k of Object.keys(p.inventory)) {
      if (left <= 0) break;
      if (k !== good && !k.startsWith(`${good}#`)) continue;
      const take = Math.min(left, p.inventory[k]);
      p.inventory[k] -= take;
      left -= take;
      if (p.inventory[k] <= 1e-6) delete p.inventory[k];
    }
    this.state.touch(p);
  }

  turnIn(id: number): Result {
    const d = this.data();
    const p = this.me();
    const t = d?.tasks.find((x) => x.id === id);
    if (!d || !p || !t || t.state !== 'active') return { ok: false, reason: 'No such task' };
    if (!this.ready(t)) return { ok: false, reason: t.what === 'fetch' ? `You have ${this.countGood(t.good ?? '')} of ${t.need}.` : 'Not done yet.' };
    if (t.what === 'fetch') this.takeGood(t.good ?? '', t.need);
    t.state = 'done';
    if (t.sc) { this.endScenario(t); d.scenarios = (d.scenarios ?? 0) + 1; }
    this.reward(t);
    return { ok: true, message: `Done: ${t.title}.` };
  }

  reward(t: HeroTask): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    p.money += t.pence;
    if (t.food > 0 && t.good) p.inventory[itemKey(t.good)] = (p.inventory[itemKey(t.good)] ?? 0) + t.food;
    else if (t.food > 0) p.inventory[itemKey('bread')] = (p.inventory[itemKey('bread')] ?? 0) + t.food;
    this.state.touch(p);
    d.renown += t.kind === 'job' ? 1 : t.kind === 'great' ? 20 : t.what === 'conquer' ? 25 : 4;
    if (t.giver !== d.person) this.notify('gain', `${this.giverName(t)} gives you ${formatMoney(t.pence)}${t.food ? ` and ${t.food} ${t.good ?? 'bread'}` : ''}.`);
    this.gainXp(t.xp, t.title);
    if (t.loot) this.giveLoot(t.loot, t.lootLevel, 'A reward');
    if (t.kind !== 'job') CM.rareFriend(this, this.state.persons.get(t.giver)?.settlement ?? p.settlement, t.kind === 'great' ? 0.08 : 0.03);
    this.touch();
    this.sim.requestSave('task done');
  }

  private taskTick(x: number, z: number): void {
    const d = this.data();
    if (!d) return;
    const ports = d.tasks.some((t) => t.state === 'active' && t.sc) ? this.scenarioPorts() : null;
    for (const t of d.tasks) {
      if (t.state !== 'active') continue;
      if (t.sc && ports) { SC.scenarioTick(ports, t, x, z); continue; }
      if (t.what === 'reach' && t.have < t.need) {
        const s = this.sim.world.settlements[t.ref];
        if (s && Math.hypot(s.x - x, s.z - z) < s.radius + 120) {
          t.have = 1;
          this.touch();
          this.notify('quest', `You have seen ${s.name}. Ride back to ${this.giverName(t)} with the news.`);
        }
      }
    }
  }

  hourly(): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    if (d.blessed && d.blessed.until <= this.day) { delete d.blessed; this.recompute(); this.touch(); this.notify('info', 'The blessing has worn off you.'); }
    // the seat's garrison, the lads who join it, the rents and the wages (campaign.ts)
    C.ensureGarrison(this);
    C.trainLads(this);
    C.daily(this);
    CO.companyHourly(this, this.deps.zone);
    CM.termsHourly(this, this.zoneOf());
    CM.friendsRise(this);
    this.tide();
    MA.marshalHourly(this);
    if (this.active()) { this.post.hourly(); US.noteLands(this); }
    // regeneration out of a fight
    const m = p.might;
    if (m && m.regen > 0 && Math.min(p.needs.hunger, p.needs.thirst ?? 1) > 0 && !this.sim.services.combat?.isFighting(p.id) && p.health.hp < 1) {
      p.health.hp = Math.round(Math.min(1, p.health.hp + m.regen * 1.25) * 1000) / 1000;
      this.state.touch(p);
    }
    // tasks run out
    for (const t of d.tasks) {
      if (t.state === 'active' && this.day > t.dueDay + 0.99 && !this.ready(t)) {
        t.state = 'failed';
        if (t.giver === d.liege) d.renown = Math.max(0, d.renown - 4);
        this.endScenario(t);
        this.notify('warn', `Too late: ${t.title}.`);
        this.touch();
      }
    }
    // old finished tasks are forgotten
    if (d.tasks.length > 30) d.tasks = d.tasks.filter((t) => t.state === 'active').concat(d.tasks.filter((t) => t.state !== 'active').slice(-12));
  }

  onSiegeFell(sid: number, besieger: number): void {
    const d = this.data();
    if (!d) return;
    const sp = this.storyPorts();
    if (sp) ST.storySiegeFell(sp, sid, besieger);
    const sent = MA.marshalFell(this, sid, besieger);
    const lh = this.houseOfPerson(d.liege);
    if (!lh || besieger !== lh) return;
    let mine = false;
    for (const t of d.tasks) if (t.state === 'active' && t.what === 'conquer' && t.ref === sid) { t.have = 1; mine = true; this.notify('quest', `${this.sim.world.settlements[sid]?.name} is taken! Go to your lord for your reward.`); }
    if (mine && !sent) C.conquered(this, sid);
    if (mine && US.ownLord(this)) for (const t of [...d.tasks]) if (t.state === 'active' && t.what === 'conquer' && t.ref === sid && t.giver === d.person) this.turnIn(t.id);
    // its armoury is the knight's to search
    if (!d.sites.some((s) => s.kind === 'armoury' && s.settlement === sid && !s.done)) {
      const s = this.sim.world.settlements[sid];
      if (s) {
        d.sites.push({ id: (d.sites.reduce((m, x) => Math.max(m, x.id), 0) + 1), kind: 'armoury', x: s.x, z: s.z, level: Math.max(d.level, this.levelAt(s.x, s.z)), guards: 0, done: false, label: `the armory of ${s.name}`, settlement: sid });
        this.notify('quest', `The armory of ${s.name} is open to you: search its barracks or keep.`);
      }
    }
    this.touch();
  }

  // ---------------------------------------------------------------------------------------------
  // Supplies and scholars
  // ---------------------------------------------------------------------------------------------

  resupply(pence: number): Result {
    const p = this.me();
    const d = this.data();
    if (!p || !d) return { ok: false, reason: 'No hero' };
    let M: ReturnType<typeof militaryContext>;
    try { M = militaryContext(this.sim); } catch { return { ok: false, reason: 'There is no host to feed.' }; }
    const lh = this.houseOfPerson(d.liege);
    const armyId = this.sim.services.military?.armyOf(p.id) ?? 0;
    const a = (armyId ? M.army(armyId) : undefined) ?? M.data.armies.find((x) => x.house === lh && x.task === 'siege');
    if (!a) return { ok: false, reason: 'Your lord has no host in the field.' };
    const pay = Math.min(Math.floor(pence), Math.floor(p.money));
    if (pay <= 0) return { ok: false, reason: 'Your purse is empty.' };
    p.money -= pay;
    a.supplies += pay / 0.4;
    M.touch();
    this.state.touch(p);
    d.renown += Math.floor(pay / 40);
    this.touch();
    const days = a.men.length ? Math.round((pay / 0.4) / (a.men.length * 0.5)) : 0;
    return { ok: true, message: `A cart of bread and salt meat goes to the host: about ${days} more day${days === 1 ? '' : 's'} before the walls, for ${formatMoney(pay)}.` };
  }

  donate(pence: number): Result {
    const p = this.me();
    const d = this.data();
    if (!p || !d) return { ok: false, reason: 'No hero' };
    const pay = Math.min(Math.floor(pence), Math.floor(p.money));
    if (pay <= 0) return { ok: false, reason: 'Your purse is empty.' };
    const lh = this.houseOfPerson(d.liege);
    const realm = this.sim.services.realm as { fundResearch?(house: number, pence: number): boolean } | undefined;
    const used = realm?.fundResearch?.(lh, pay) ?? false;
    if (!used) {
      // no scholars at work: the gift goes to the abbey's school, and teaches you something
      this.gainXp(Math.round(pay * 0.6), 'learning bought');
    }
    p.money -= pay;
    d.donated += pay;
    d.renown += Math.floor(pay / 60);
    this.state.touch(p);
    this.touch();
    return { ok: true, message: used ? `${formatMoney(pay)} to your lord's scholars: their work goes faster.` : `${formatMoney(pay)} to the masters of the school; you sit at their lessons a while.` };
  }

  // ---------------------------------------------------------------------------------------------
  // The step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const d = this.data();
    if (!d) return;
    if (!this.pendingFall) this.lieThere(d, dt); else if (!this.stoodOver(d, dt)) this.recover();
    let any = false;
    for (const k of Object.keys(d.cooldowns)) {
      const v = d.cooldowns[k] - dt;
      if (v <= 0) delete d.cooldowns[k]; else d.cooldowns[k] = v;
      any = true;
    }
    if (this.lit && (this.litFor -= dt) <= 0) { this.lit = 0; this.notify('info', 'The last of your lit arrows has gone out.'); }
    if (!d.torches) this.packTorches(d);
    if (!d.dressed) this.packBandages(d);
    if (!d.fed) this.provision(d);
    if (d.torch && d.torch <= this.day) { d.torch = undefined; any = true; this.notify('info', 'Your torch has burned down.'); }
    if (d.remedyIn) { d.remedyIn = d.remedyIn > dt ? d.remedyIn - dt : undefined; any = true; }
    if (any) this.rev++;
    const me = this.me();
    if (me && Math.abs(vigour(me) - this.vig) > 0.02) this.recompute();
    if (this.active()) { this.below.step(dt); if (!d.bond && !d.cage) this.post.step(dt); }
    this.tickT -= dt;
    if (this.tickT > 0 || this.sim.clock.skip) return;
    this.tickT = TICK;
    const b = this.deps.player?.body();
    if (!b || !this.active()) return;
    if (d.below?.at) {
      // underground: the country above goes on without him; only the tale may have something to say there
      const mp = this.missionPorts();
      if (mp) for (const t of d.tasks) if (t.ms?.under && t.state === 'active') MI.missionTick(mp, t);
      const sp = this.storyPorts();
      if (sp && ST.ensureStory(sp)) ST.storyTick(sp);
      return;
    }
    if (d.bond || d.cage) return; // (in irons, or behind poles, the country goes on without him: bondage.ts has him)
    if (d.mount === undefined) this.giveHorse(0); // (a run begun before every hero had one)
    if (d.stable === undefined && !underArms(this.sim)) this.ensureLivery(d, b.x, b.z);
    this.placeTick(b.x, b.z);
    this.siteTick(b.x, b.z);
    this.taskTick(b.x, b.z);
    const mp = this.missionPorts();
    if (mp) for (const t of d.tasks) if (t.ms) MI.missionTick(mp, t);
    this.newLiege(d);
    const sp = this.storyPorts();
    if (sp && ST.ensureStory(sp)) ST.storyTick(sp);
    this.borderTick(b.x, b.z);
    CO.hornStep(this, TICK, b, C.aliveRetinue(this), this.deps.zone as Parameters<typeof CO.hornStep>[4]);
    C.retinueStep(this, this.deps.zone as Parameters<typeof C.retinueStep>[1], b, this.sim.services.combat);
    CM.postStep(this, b, this.zoneOf());
    // people with a trouble call out to the hero as he passes (scenarios.ts)
    this.callT -= TICK;
    if (this.callT <= 0) {
      this.callT = 2;
      const sw = this.scenarioWorld();
      if (sw) SC.callOut(sw, this.deps.zone as Parameters<typeof SC.callOut>[1], b.x, b.z, this.heard);
    }
  }

  view(): HeroView | null {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return null;
    const row = (it: ItemInst): ItemRow => {
      const def = itemDef(it.def)!;
      return {
        wear: breaks(it) && wearOf(it) < 0.95 ? wearWord(it) : def.base.startsWith('shield') && shieldState(this.state, d.person, `h${it.uid}`) < 0.97 ? shieldWord(shieldState(this.state, d.person, `h${it.uid}`)) : undefined,
        side: this.sideArm(it) || undefined,
        uid: it.uid, id: it.def, name: itemName(it), made: madeLine(it.by) ?? undefined, rarity: def.rarity, slot: def.slot, level: it.level, stats: itemStats(it), value: itemValue(it),
        score: itemScore(it), family: def.family, cls: def.cls, lore: def.lore, equipped: Object.values(d.equip).includes(it.uid), cannot: this.cannotWear(it),
      };
    };
    const lord = d.liege ? this.state.persons.get(d.liege) : undefined;
    const ls = lord ? this.sim.world.settlements[lord.settlement] : undefined;
    return {
      cls: d.cls, className: classDef(d.cls).name, level: d.level, xp: d.xp, next: xpToNext(d.level), points: d.points, renown: d.renown,
      money: p.money, peak: d.peak,
      liege: lord ? { id: lord.id, name: fullName(lord), place: ls?.name ?? '' } : null,
      home: this.sim.world.settlements[d.home]?.name ?? '', permitTo: this.leaveUntil(), deserter: d.deserter, away: d.away,
      stats: this.totalStats(), might: p.might ?? mightOfStats(d.level, {}),
      equip: GEAR_SLOTS.map((slot) => { const it = this.equipped(slot); return { slot, item: it ? row(it) : null }; }),
      bag: d.bag.filter((i) => itemDef(i.def)).map(row), bagCap: this.bagCap(),
      tasks: d.tasks.filter((t) => t.state === 'active'),
      abilities: abilitiesOf(d.skills).map((id) => { const a = abilityDef(id)!; return { id, name: a.name, key: a.key === 'Q' ? 'Q' : 'V', ready: d.cooldowns[id] ?? 0, desc: a.desc }; }),
      kills: d.kills, deaths: d.deaths, skills: d.skills, upgrades: d.upgrades, donated: d.donated, here: { ...this.here(), shop: this.shop()?.smith ? 'smith' : this.shop() ? 'bazaar' : '' },
      fall: { lostRanks: d.lostRanks ?? 0, debt: d.pointDebt ?? 0, last: d.lastFall },
      war: {
        conquests: d.conquests ?? 0, ownFrom: C.OWN_FROM, rentTotal: d.rentTotal ?? 0,
        held: C.heldPlaces(this).map((sid) => ({ sid, name: this.sim.world.settlements[sid]?.name ?? '?', people: this.state.residentsOf(sid).length })),
        targets: C.targets(this), urgeCost: C.urgeCost(d), urgeWhy: this.urgeWhy(),
        retinue: (d.retinue ?? []).length, cap: C.retinueCap(this), wage: C.retinueWage(this), garrison: C.soldiersAt(this.sim, d.home).length,
        treaties: TR.treatyView(this), tide: T.tideView(this),
        waiting: !!d.waiting, company: CO.companyView(this), canCall: CO.canCall(this, (d.retinue ?? []).length), anyOut: CO.anyOut(this, (d.retinue ?? []).length),
      },
      makers: this.knownPlaces(),
      story: (() => { const sp = this.storyPorts(); return sp ? ST.storyView(sp) : null; })(),
      horse: (() => {
        const k = MO.horseNow(this), sid = this.horseShop(), on = d.tackOn ?? {};
        const facts = (x: MO.Harness): string => [x.hp ? `+${x.hp} health` : '', x.pace ? `${x.pace > 1 ? '+' : '−'}${Math.round(Math.abs(x.pace - 1) * 100)}% speed` : '', x.bag ? `+${x.bag} room` : '', x.hold ? 'harder to throw' : ''].filter(Boolean).join(' · ');
        return {
          name: k ? k.name : '', about: k?.about ?? '', hp: k?.hp ?? 0, pace: Math.round((k?.speed ?? 0) * 100), coat: k?.coat ?? 0,
          slots: MO.HARNESS_SLOTS.map(([slot, label]) => ({ slot, label, item: MO.harnessDef(on[slot])?.name ?? null })),
          own: MO.HARNESS.filter((h) => d.harness?.includes(h.id)).map((h) => ({ id: h.id, slot: h.slot, name: h.name, about: h.about, facts: facts(h), on: on[h.slot] === h.id })),
          shop: sid < 0 ? null : {
            name: this.sim.world.settlements[sid]?.name ?? '',
            horses: MO.forSale(this, sid).map((o) => ({ tier: o.kind.tier, name: o.kind.name, about: o.kind.about, facts: `${o.kind.hp} health · ${Math.round(o.kind.speed * 100)}% speed`, price: o.price, why: o.why })),
            harness: MO.harnessForSale(this, sid).map((o) => ({ id: o.item.id, slot: o.item.slot, name: o.item.name, about: o.item.about, facts: facts(o.item), price: o.price, why: o.why })),
          },
        };
      })(),
      forge: this.patternsHere().map((x) => ({ index: x.index, item: { ...row({ uid: -500 - x.index, def: x.def, level: x.level, by: x.by }), equipped: false }, bill: CR.billText(x.bill), fee: x.fee, lacks: x.lacks })),
      bazaar: (() => {
        const bz = this.bazaarHere();
        if (!bz) return null;
        return {
          name: bz.s.name, tier: bz.tier, books: d.books ?? 0, rack: bz.rack, known: (() => { const c = craftOf(this.sim.world, bz.s.id); return c ? craftLine(c) : ''; })(),
          wares: bz.wares.map((w) => ({ index: w.index, kind: w.kind, price: w.price, sold: w.sold, name: BZ.wareName(w), item: w.kind === 'item' ? { ...row({ uid: -1 - w.index, def: w.def!, level: w.level!, by: w.by }), equipped: false } : undefined })),
        };
      })(),
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Actions on people and buildings
// ---------------------------------------------------------------------------------------------

/** Is this the house where a place's treaties are made: its hall, or where it has none its church, its alehouse, the first house on the green? */
function treatyHall(H: Hero, b: { id: number; settlement: number }): boolean {
  if (!TR.treatable(H, b.settlement)) return false;
  return treatyHouse(H, b.settlement)?.id === b.id;
}
export function treatyHouse(H: Hero, sid: number): { id: number; x: number; z: number } | undefined {
  const hall = MI.seatOf(H.sim, sid);
  if (hall) return hall;
  const list = H.state.buildingsAt.get(sid) ?? [];
  for (const k of ['guildhall', 'market_hall', 'church', 'chapel', 'alehouse', 'tavern', 'inn', 'farmhouse', 'longhouse', 'cottage', 'hut']) { const f = list.find((q) => q.kind === k && q.construction >= 1); if (f) return f; }
  return list.find((q) => q.construction >= 1);
}

function provider(H: Hero): ActionProvider {
  const opt = (o: Omit<ActionOption, 'provider' | 'category' | 'enabled' | 'seconds' | 'range' | 'priority'> & Partial<ActionOption>): ActionOption => ({
    provider: 'hero', category: 'talk', enabled: true, seconds: 0, range: 4, priority: 60, repeat: false, ...o,
  });
  return {
    id: 'hero',
    list(_ctx, actor, target, out) {
      const d = H.data();
      if (!d || actor !== H.state.run.playerId) return;
      if ((target.kind === 'person' || target.kind === 'building') && d.tasks.some((t) => t.ms && t.state === 'active')) {
        const mp = H.missionPorts();
        for (const o of mp ? IN.insideOptions(mp, d.tasks, target) : []) out.push(opt({ ...o, category: 'use' }));
      }
      if (target.kind === 'self') {
        const o = SZ.seizeOption(H.seizePorts());
        if (o) out.push(opt({ ...o, target, category: 'use', range: 999, priority: 70, seconds: 3, anim: 'work_lift' }));
        const n = d.retinue?.length ?? 0;
        const mine = C.aliveRetinue(H), posted = mine.filter((p) => d.posts?.[p.id]).length;
        if (posted < mine.length && !d.waiting) out.push(opt({ id: 'hero.stay', label: 'Tell your men to stay here', target, category: 'use', range: 999, priority: 9, preview: 'They stay until you tell them to follow, or send a pigeon' }));
        if (CM.anyNear(H, H.at(), H.zoneOf())) out.push(opt({ id: 'hero.follow', label: 'Tell your men to follow', target, category: 'use', range: 999, priority: 61 }));
        if (CO.canCall(H, n)) out.push(opt({ id: 'hero.horn', label: 'Sound your horn: call your men', target, category: 'use', range: 999, priority: 62, seconds: 1.2, anim: 'talk', preview: d.company && !d.company.out ? `${d.company.men.length} men of ${d.company.name}` : `${n} men` }));
        else if (d.company?.out) out.push(opt({ id: 'hero.standdown', label: `Send ${d.company.name} off to wait`, target, category: 'use', range: 999, priority: 8, preview: 'They come again when you sound your horn' }));
        return;
      }
      if (target.kind === 'building') {
        const b = H.state.buildings.get(target.id);
        if (!b) return;
        if (PO.birdHouse(H, b.settlement)?.id === b.id) out.push(opt({ id: 'hero.birds', label: 'Send a letter by bird', category: 'use', target, range: 14, priority: b.kind === 'dovecote' ? 90 : 34, preview: 'To your lord, your men, or a place that wants your head' }));
        const sp = H.storyPorts();
        for (const o of sp ? ST.storyBuildingOptions(sp, b) : []) {
          out.push(opt({ id: o.id, label: o.label, category: 'use', target, seconds: o.seconds ?? 0, anim: o.seconds ? 'kneel' : undefined, range: 14, priority: 99, enabled: o.enabled, reason: o.reason, preview: o.preview, data: { key: o.key } }));
        }
        const racks = IN.rackState(H, b, d.raided);
        if (racks) out.push(opt({ id: 'hero.raid', label: 'Break open the armory', category: 'use', target, seconds: 4.5, anim: 'kneel', range: 14, priority: 58, enabled: racks.ready, reason: racks.why, preview: H.sim.services.combat?.isFighting(d.person) ? 'Nobody has time to stop you' : 'A new weapon, and somebody will hear it' }));
        const site = d.sites.find((s) => s.kind === 'armoury' && !s.done && s.settlement === b.settlement);
        if (site && ARMOURY_KINDS.has(b.kind)) out.push(opt({ id: 'hero.armoury', label: `Search the armory`, category: 'use', target, seconds: 8, anim: 'kneel', range: 14, priority: 85, preview: `Arms and armor, level ${site.level}`, data: { site: site.id } }));
        // a torch in his hand, or in his pack: anything of wood and thatch, and the floors and roofs of a tower
        if (H.torchLit() || H.torches() >= 1) {
          const why = H.burnWhy(b.id);
          if (why !== 'Stone and earth do not burn') out.push(opt({ id: 'hero.burn', label: H.torchLit() ? 'Put fire to it' : 'Light a torch and set fire to it', category: 'use', target, seconds: 3, anim: 'kneel', range: 10, priority: H.torchLit() ? 40 : 2, enabled: !why, reason: why ?? undefined,
            preview: 'It burns for hours, and the next roof may catch. Seen at it, you are an enemy here; in a storm it takes the heart out of them.' }));
        }
        // the lord's men and the free companies drink at the taverns and alehouses (companions.ts, company.ts)
        if (b.kind === 'tavern' || b.kind === 'alehouse') {
          const lord = CM.lordOf(H, b.settlement);
          out.push(opt({ id: 'hero.men', label: 'Hire men', target, range: 10, priority: 66, preview: `${lord && lord.id !== d.person ? `${lord.first}'s men` : 'The lord\'s men'}, for a week or for good${CO.companyOffers(H, b.settlement).length ? '; whole companies too' : ''}` }));
        }
        // a stable, or the horse fair on a town's market: a better horse than the one he has (mounts.ts)
        const fair = H.sim.world.settlements[b.settlement];
        if (b.kind === 'stable' || (FAIR_KINDS.has(b.kind) && (fair?.kind === 'town' || fair?.kind === 'city'))) {
          out.push(opt({ id: 'hero.stable', label: 'Horses and harness', category: 'trade', target, range: 12, priority: 72, preview: 'Buy a horse, armor for her, a saddle, bags' }));
        }
        // the hall of another place: what he could agree with it (treaties.ts)
        if (treatyHall(H, b)) {
          const n = TR.nextTreaty(H, b.settlement);
          const s = H.sim.world.settlements[b.settlement];
          if (n) out.push(opt({ id: 'hero.treaty', label: `${TR.TREATY_NAME[n.kind]} with ${s.name} (${formatMoney(n.gift)})`, target, range: 12, priority: 74, enabled: !n.why, reason: n.why ?? undefined,
            preview: `It pays you about ${formatMoney(Math.round(n.pays * 7))} a week`, data: { sid: s.id } }));
        }
        // the bazaar's stalls (bazaar.ts)
        const smith = SMITH_KINDS.has(b.kind);
        if (smith || H.bazaarOf(b.settlement)?.id === b.id) {
          const c = craftOf(H.sim.world, b.settlement), open = BZ.shopOpen(H.day), inside = H.shop()?.b.id === b.id;
          out.push(opt({ id: 'hero.bazaar', label: smith ? 'See what the smith makes' : 'Buy and sell at the bazaar', target, range: 12, priority: 70, enabled: inside && open,
            reason: !open ? 'Shut until eight in the morning' : inside ? undefined : smith ? 'Come into the yard' : 'The bazaar is inside: go in by the door', preview: c ? craftLine(c) : 'Arms, armor and books of arms for sale' }));
        }
        return;
      }
      if (target.kind === 'strip') {
        const sp = H.storyPorts();
        for (const o of sp ? ST.storyStripOptions(sp, target.id) : []) {
          out.push(opt({ id: o.id, label: o.label, category: 'work', target, seconds: o.seconds, anim: 'work_hoe', mainHand: 'hoe', range: 16, priority: 99, preview: o.preview, data: { key: o.key } }));
        }
        return;
      }
      if (target.kind !== 'person') return;
      const g = H.state.persons.get(target.id);
      if (!g || g.death || g.id === actor) return;
      // the stable keeper at his stable: horses, and what a horse wears
      if (stableKeptBy(H.state, g, H.day) >= 0 && H.horseShop() >= 0) out.push(opt({ id: 'hero.stable', label: 'Horses and harness', target, range: 5, priority: 92, preview: 'Buy a horse, armor for her, a saddle, bags' }));
      // whoever keeps a counter, or the smith, in his shop
      if (g.career === 'merchant' || g.career === 'shopkeeper' || g.career === 'smith') {
        const at = H.shop();
        if (at && at.smith === (g.career === 'smith')) out.push(opt({ id: 'hero.bazaar', label: 'Buy and sell', target, range: 5, priority: 92, enabled: BZ.shopOpen(H.day), reason: BZ.shopOpen(H.day) ? undefined : 'Shut until eight in the morning', preview: at.smith ? 'His own work' : 'Arms, armor and books of arms for sale' }));
      }
      // one of his own men: his standing order (companions.ts)
      if (d.retinue?.includes(g.id)) {
        const post = d.posts?.[g.id];
        out.push(opt(post ? { id: 'hero.man.follow', label: `${g.first}, follow me`, target, priority: 90 } : { id: 'hero.man.stay', label: `${g.first}, stay here`, target, priority: 90, preview: 'He stays until you tell him to follow, or send a pigeon' }));
      }
      // the tale: the step that is to speak with him, the side quest he tells (story.ts)
      const sp = H.storyPorts();
      for (const o of sp ? ST.storyPersonOptions(sp, g.id) : []) {
        out.push(opt({ id: o.id, label: o.label, target, priority: o.id === 'story.offer' ? 75 : 99, enabled: o.enabled, reason: o.reason, preview: o.preview, data: { key: o.key } }));
      }
      // hand in what is ready, and the work in hand for this giver
      for (const t of d.tasks) {
        if (t.state !== 'active') continue;
        if (t.giver === g.id && H.ready(t)) out.push(opt({ id: 'hero.turnin', label: `Hand in: ${t.title}`, target, priority: 92, preview: `${formatMoney(t.pence)} · ${t.xp} experience`, data: { task: t.id } }));
        else if (t.giver === g.id && t.what === 'work') {
          const k = jobKindOf(g);
          out.push(opt({
            id: 'hero.work', label: `${t.title} (${t.have + 1} of ${t.need})`, category: 'work', target, seconds: 40, range: 6, priority: 88,
            anim: k?.anim ?? 'work_lift', mainHand: k?.hand ?? 'none', preview: `Half an hour's work · ${formatMoney(t.pence)} when done`, data: { task: t.id },
          }));
        } else if (t.what === 'deliver' && t.ref === g.id) {
          out.push(opt({ id: 'hero.deliver', label: `Give ${g.first} your lord's letter`, target, priority: 90, data: { task: t.id } }));
        } else if (t.giver === g.id && t.what === 'fetch') {
          out.push(opt({ id: 'hero.turnin', label: `Hand in: ${t.title}`, target, enabled: false, reason: `You have ${H.countGood(t.good ?? '')} of ${t.need}`, priority: 40, data: { task: t.id } }));
        }
      }
      // the liege: missions, leave
      if (g.id === d.liege) {
        out.push(opt({ id: 'hero.missions', label: 'Ask your lord for a mission', target, priority: 80, data: { giver: g.id } }));
        const seat = H.defyWhy();
        if (seat !== undefined) out.push(opt({ id: 'hero.defy', label: 'Tell him that his chair is yours', target, category: 'combat', seconds: 1.6, priority: 24, enabled: !seat, reason: seat ?? undefined, preview: 'To the death. His household will stand by him, and your men by you. Win, and his lands and his host are yours.' }));
        if (!H.onTheTale()) out.push(opt({ id: 'hero.leave', label: d.permitTo > H.day ? `Ask for more leave (until day ${d.permitTo})` : 'Ask leave to travel', target, priority: 50 }));
        return;
      }
      // another lord: service
      if (H.state.titlesHeldBy(g.id).size && g.rankTier >= 5) {
        const need = 10 + d.level * 2;
        const ok = d.renown >= need || !d.liege;
        out.push(opt({ id: 'hero.swear', label: `Swear fealty to ${g.first}`, target, enabled: ok, reason: ok ? undefined : `Renown ${d.renown} of ${need}`, priority: 30, data: { lord: g.id },
          preview: d.liege ? (d.permitTo >= H.day && !d.deserter ? 'Leave your lord in good standing' : 'Without leave: your old lord will call you oathbreaker') : 'Serve him' }));
      }
      // villagers and monks: a job
      const offers = H.offers(g.id);
      offers.slice(0, 2).forEach((t, i) => {
        if (t.kind === 'mission' || t.kind === 'great') return;
        out.push(opt({
          id: `hero.take.${i}`, label: `Take the task: ${t.title}`, target, priority: 45 - i,
          preview: `${formatMoney(t.pence)}${t.food ? ` + ${t.food} ${t.good ?? 'bread'}` : ''} · ${t.xp} experience`, data: { giver: g.id, index: i },
        }));
      });
    },
    check(_ctx, _actor, option) {
      const task = Number((option.data as { task?: number } | undefined)?.task ?? 0);
      if (option.id === 'hero.work' && !H.data()?.tasks.some((t) => t.id === task && t.state === 'active')) return 'The job is gone';
      return null;
    },
    complete(_ctx, _actor, option): ActionOutcome {
      const d = H.data();
      const data = (option.data ?? {}) as { task?: number; giver?: number; index?: number; lord?: number; site?: number; key?: string; sid?: number; tier?: number };
      if (!d) return { ok: false };
      if (option.id.startsWith('story.')) {
        const sp = H.storyPorts();
        if (!sp) return { ok: false };
        const key = data.key ?? '';
        if (option.id === 'story.work') return { ok: true }; // counted with every other job, from the 'action' event
        const sr = option.id === 'story.meat' ? ST.storyMeat(sp) : option.id === 'story.talk' ? ST.storyTalk(sp, key) : option.id === 'story.offer' ? ST.storyOffer(sp, key)
          : option.id === 'story.march' ? ST.storyMarch(sp) : option.id === 'story.own' ? ST.storyOwnMarch(sp) : ST.storyVigil(sp, key);
        if (!sr.ok) return { ok: false, message: sr.reason };
        return { ok: true, message: sr.message }; // a scene opens itself (story.ts showPending)
      }
      let r: Result;
      switch (option.id) {
        case 'hero.seize': return SZ.seize(H.seizePorts());
        case 'hero.turnin': r = H.turnIn(data.task ?? 0); break;
        case 'hero.work': {
          const t = d.tasks.find((x) => x.id === data.task);
          if (!t) return { ok: false, message: 'The job is gone' };
          t.have++;
          H.touch();
          if (t.have >= t.need) { t.state = 'done'; H.reward(t); r = { ok: true, message: `Done: ${t.title}.` }; }
          else r = { ok: true, message: `${t.have} of ${t.need} done.` };
          break;
        }
        case 'hero.deliver': {
          const t = d.tasks.find((x) => x.id === data.task);
          if (!t) return { ok: false };
          t.have = 1;
          t.state = 'done';
          H.reward(t);
          r = { ok: true, message: 'The letter is given; a reply and a purse come back with you.' };
          break;
        }
        case 'hero.missions':
          return { ok: true, ui: { panel: 'ext', name: 'hero', data: { tab: 'tasks', giver: data.giver } } };
        case 'hero.leave': r = H.askLeave(); break;
        case 'hero.horn': r = CO.soundHorn(H, d.retinue?.length ?? 0); break;
        case 'hero.stay': r = CM.stay(H, 'all', H.at(), H.zoneOf()); break;
        case 'hero.follow': r = CM.follow(H, 'all', H.at(), H.zoneOf()); break;
        case 'hero.man.stay': r = CM.stay(H, option.target.kind === 'person' ? option.target.id : 0, H.at(), H.zoneOf()); break;
        case 'hero.man.follow': r = CM.follow(H, option.target.kind === 'person' ? option.target.id : 0, H.at(), H.zoneOf()); break;
        case 'hero.birds': return { ok: true, ui: { panel: 'ext', name: 'hero', data: { tab: 'letters' } } };
        case 'hero.defy': { const r = H.defy(); return { ok: r.ok, message: r.message ?? r.reason }; }
        case 'hero.men': return { ok: true, ui: { panel: 'ext', name: 'hero', data: { tab: 'men' } } };
        case 'hero.burn': r = H.kindle(option.target.kind === 'building' ? option.target.id : -1); break;
        case 'hero.standdown': r = CO.standDown(H, H.deps.zone); break;
        case 'hero.extend': r = CO.extendCompany(H); break;
        case 'hero.payoff': C.dismissRetinue(H); r = { ok: true, message: 'Your men are paid off.' }; break;
        case 'hero.treaty': r = TR.sign(H, data.sid ?? -1); break;
        case 'hero.stable': return { ok: true, ui: { panel: 'ext', name: 'hero', data: { tab: 'horse' } } };
        case 'hero.bazaar': return { ok: true, ui: { panel: 'ext', name: 'hero', data: { tab: 'bazaar' } } };
        case 'hero.swear': r = H.swear(data.lord ?? 0); break;
        case 'hero.raid': r = H.raidArmoury(option.target.kind === 'building' ? option.target.id : -1); break;
        case 'hero.armoury': {
          const site = d.sites.find((s) => s.id === data.site);
          if (!site || site.done) return { ok: false, message: 'Already searched' };
          site.done = true;
          H.touch();
          H.giveLoot('armoury', site.level, `From ${site.label}`);
          newWeapon(H, H.sim.rng('hero.raid'), site.level);
          H.gainXp(20 + site.level * 4, 'the armory searched');
          r = { ok: true, message: `You search ${site.label}.` };
          break;
        }
        default:
          if (option.id.startsWith('hero.in.')) { r = H.inside(data.task ?? 0, option.id); break; }
          if (option.id.startsWith('hero.take.')) r = H.accept(data.giver ?? 0, data.index ?? 0);
          else if (option.id.startsWith('hero.company.')) r = CO.engageCompany(H, Number((data as { sid?: number }).sid ?? -1), data.index ?? 0);
          else if (option.id.startsWith('hero.hire.')) r = C.hire(H, option.id.slice('hero.hire.'.length) as C.HireKind);
          else r = { ok: false, reason: 'Nothing happens' };
      }
      return { ok: r.ok, message: r.ok ? r.message : r.reason };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------------------------

export function installHero(sim: Simulation, deps: Wave3Deps, opts: HeroOptions = {}): HeroRuntime {
  ST.resetStory();
  SZ.resetSeize();
  CO.resetHorn();
  const H = new Hero(sim, deps, opts);
  const offs: Array<() => void> = [];
  const start = (): void => {
    if (!H.ensure()) return;
    H.recompute();
    // saves made when a hero could still be outlawed the whole realm over: what each place thinks of him stands in for it
    const me = H.me();
    if (me?.flags.outlaw) { delete me.flags.outlaw; sim.state.touch(me); }
    // the tale begins with the run (or with the first load of a hero save made before it)
    const sp = H.storyPorts();
    if (sp) ST.ensureStory(sp);
  };
  start();
  offs.push(sim.events.on('runStarted', start));
  offs.push(sim.events.on('slain', (e) => H.onSlain(e.victim, e.killer)));
  offs.push(sim.events.on('beast-slain', (e) => { if (e.id !== undefined) { const d = H.data(); if (d && (SC.beastKilled(d.tasks, e.id) || ST.storyBeastSlain(ST.storyOf(d), e.id))) H.touch(); } H.onBeastSlain(e.kind, e.killer, e.id ?? 0); }));
  offs.push(sim.events.on('action', (e) => {
    if (e.type !== 'completed' || e.actor !== sim.state.run.playerId || !e.outcome.ok) return;
    const sp = H.storyPorts();
    if (sp) ST.storyAction(sp, e.option.id);
  }));
  offs.push(sim.events.on('heroFell', () => H.onFell()));
  offs.push(sim.events.on('news', (n) => { if (H.active()) H.post.heard(n); }));
  offs.push(sim.events.on('fightEnded', (r) => { H.below.fightEnded(r.winner, r.dead); H.onFightEnded(r.id, r.winner, r.dead); if (H.active()) SZ.seizeEnded(H, r); }));
  offs.push(sim.events.on('siege', (e) => { if (e.phase === 'fell') H.onSiegeFell(e.settlement, e.besieger); }));
  offs.push(sim.registerSystem({ name: 'hero.step', phase: 'perStep', order: 70, run: (_c, info) => H.step(info.dt) }));
  offs.push(sim.registerSystem({ name: 'hero.hour', phase: 'hourly', order: 66, run: () => H.hourly() }));
  offs.push(sim.actions.register(provider(H)));
  offs.push(sim.actions.register(wearProvider(H)));
  offs.push(sim.actions.register(H.below.provider()));
  const under = H.below.api();
  sim.services.below = under;
  offs.push(() => { if (sim.services.below === under) delete sim.services.below; });
  const api: HeroRuntime = {
    active: () => H.active(),
    save: () => H.data(),
    version: () => H.rev,
    levelFor: (id) => H.levelFor(id),
    placeLevel: (sid) => H.placeLevel(sid),
    landLevel: (x, z) => H.levelAt(x, z),
    bless: (what) => H.bless(what),
    blessing: () => { const q = H.data()?.blessed; return q && q.until > H.day ? q : null; },
    beastLevel: (id, x, z) => (H.active() ? H.beastLevel(id, x, z) : 0),
    fit: (level) => H.fit(level),
    abilityIn: (slot) => H.abilityIn(slot),
    abilityReady: (id) => H.abilityReady(id),
    spendAbility: (id) => H.spendAbility(id),
    loot: (source, level, why) => H.giveLoot(source, level, why),
    struck: (met) => H.struck(met),
    searchBody: (id) => H.searchBody(id),
    make: (index) => H.make(index),
    quick: () => (H.active() ? quickList(H) : []),
    useQuick: (id) => quickUse(H, id),
    bandages: () => (H.active() ? H.countGood('bandage') : 0), bandage: () => H.remedy('bandage'), skinShort: () => H.active() && H.skin() < SKIN, fillSkin: () => H.active() && H.fillSkin(), skinLeft: () => (H.active() ? H.skin() : 99), toBar: (id) => toBar(H, id), kept: () => !!H.data()?.bond || !!H.data()?.cage || !!H.data()?.below?.bound,
    bar: () => (H.active() ? barList(H) : []), barChoices: () => barChoices(H), setBar: (slot, id) => setBar(H, slot, id),
    burning: () => H.burning(), torchLit: () => H.torchLit(), lightArrows: () => H.lightArrows(), lightTorch: () => H.lightTorch(), arson: (b, arrow) => H.arson(b, arrow), level: () => H.level(), bowed: () => H.bowed(),
    props: () => (H.active() ? ST.strawProps() : []), propsVersion: () => ST.strawVersion(),
    spares: (id) => H.spares(id),
    stoodOver: () => H.fallen(),
    company: (id) => ST.atHeel(id) || !!H.data()?.retinue?.includes(id) || !!H.data()?.company?.men.includes(id),
    band: () => CO.followers(H, C.aliveRetinue(H)).map((p) => p.id),
    mount: () => (H.active() ? MO.horseNow(H) : null),
    burden: () => {
      const d = H.active() ? H.data() : null;
      let worn = 0, spare = 0;
      if (d) { const on = new Set(Object.values(d.equip)); for (const it of d.bag) { const w = gearKg(it.def); if (on.has(it.uid)) worn += w; else spare += w; } }
      return { worn, spare };
    },
    gear: () => { const d = H.active() ? H.data() : null; if (!d) return []; const on = new Set(Object.values(d.equip)); return d.bag.filter((i) => itemDef(i.def)).map((i) => ({ uid: i.uid, name: itemName(i), kg: gearKg(i.def), worn: on.has(i.uid), rarity: itemDef(i.def)!.rarity })); },
    caged: () => !!H.data()?.cage,
    noHorse: () => (H.data()?.cage && !H.data()!.cage!.loose ? 'There are poles between you and any horse.' : (H.data()?.mends ?? 0) > H.day ? 'Your horse was hurt: she is at home, and can be ridden again tomorrow.' : null),
    hurtHorse: () => { const d = H.data(); if (d) { d.mends = H.day + 1; H.touch(); } },
    tale: () => (H.active() ? H.tale() : null),
    marks: () => { const sp = H.active() ? H.storyPorts() : null; return sp ? ST.storyMarks(sp) : []; },
    view: () => H.view(),
    equip: (uid) => H.equip(uid),
    unequip: (slot) => H.unequip(slot),
    sell: (uid) => H.sell(uid),
    salvage: (uid) => H.salvage(uid),
    reforge: (uid) => H.reforge(uid),
    buyMount: (tier) => H.buyMount(tier), buyHarness: (id) => H.buyHarness(id), wearHarness: (id) => H.wearHarness(id),
    learn: (id) => H.learn(id),
    respec: () => H.respec(),
    buyUpgrade: (id) => H.buyUpgrade(id),
    offers: (g) => H.offers(g),
    accept: (g, i) => H.accept(g, i),
    abandon: (id) => H.abandon(id),
    turnIn: (id) => H.turnIn(id),
    askLeave: () => H.askLeave(),
    swear: (lord) => H.swear(lord),
    resupply: (pence) => H.resupply(pence),
    donate: (pence) => H.donate(pence),
    sites: () => H.data()?.sites ?? [],
    urge: (sid) => H.urge(sid),
    hire: (kind) => C.hire(H, kind),
    throneStroke: (sid) => H.throneStroke(sid),
    gatesStroke: (sid) => H.gatesStroke(sid),
    bonded: () => { const r = H.data()?.bond; return r ? { castle: r.sid, place: r.place, lord: r.lord, light: !!r.light } : null; },
    armsOn: () => armsOn(H),
    giveUpArms: () => { const k = takeArms(H); H.recompute(); H.touch(); return k; },
    takeBackArms: (k) => { giveArms(H, k); H.recompute(); H.touch(); },
    bearing: () => H.below.bond.bearing(),
    sideOf: (sid) => H.sideOf(sid),
    command: {
      open: () => MA.commands(H), view: () => MA.commandView(H), card: (sid, army) => MA.card(H, sid, army),
      muster: (key) => MA.muster(H, key), send: (army, kind, sid) => MA.send(H, army, kind, sid, kind === 'storm'), ride: (army) => MA.rideWith(H, army, opts.rideWith),
    },
    onStroke: () => !!H.data()?.tasks.some((t) => t.state === 'active' && !!t.ms?.under && t.ms.under.step !== 'drain'),
    men: () => CM.menView(H, H.at(), H.zoneOf(), C.retinueWage(H)),
    order: (who, what) => {
      if (what === 'stay') return CM.stay(H, who, H.at(), H.zoneOf());
      if (what === 'follow') return CM.follow(H, who, H.at(), H.zoneOf());
      if (who === 'all') { C.dismissRetinue(H); return { ok: true, message: 'Your men are paid off.' }; }
      const p = H.state.persons.get(who);
      CM.letGo(H, who, H.zoneOf());
      return { ok: true, message: `${p?.first ?? 'He'} goes his way.` };
    },
    pigeon: (who, dest) => {
      const why = H.post.why();
      if (why) return { ok: false, reason: why };
      const r = CM.pigeon(H, who, dest, H.at(), H.zoneOf());
      if (r.ok) H.post.release();
      return r;
    },
    post: { view: () => H.post.view(), write: (what, sid) => {
        const r = H.post.write(what, sid), sp = r.ok ? H.storyPorts() : null;
        if (sp) ST.storyAction(sp, `post.${what}`);
        return r;
      }, buy: () => H.post.buy(), read: () => H.post.read() },
    drill: (id) => CM.drill(H, id),
    hireMan: (kind, good) => { const t = CM.menView(H, H.at(), H.zoneOf(), 0).tavern; return t ? CM.hireMan(H, t.sid, kind, good) : { ok: false, reason: 'Hire men at a tavern or an alehouse.' }; },
    companies: () => {
      const t = CM.menView(H, H.at(), H.zoneOf(), 0).tavern;
      return t ? CO.companyOffers(H, t.sid).map((o) => ({ ...o, why: CO.cannotEngage(H, o), about: `${CO.describeMix(o.mix)}, level ${o.level}` })) : [];
    },
    engage: (index) => {
      if (index < 0) return CO.extendCompany(H);
      const t = CM.menView(H, H.at(), H.zoneOf(), 0).tavern;
      return t ? CO.engageCompany(H, t.sid, index) : { ok: false, reason: 'They drink at the tavern.' };
    },
    horn: () => CO.soundHorn(H, H.data()?.retinue?.length ?? 0),
    standDown: () => CO.standDown(H, deps.zone),
    payOff: () => { C.dismissRetinue(H); return { ok: true, message: 'Your men are paid off.' }; },
    gainXp: (n, why) => H.gainXp(n, why),
    bazaarOf: (sid) => H.bazaarOf(sid), shop: () => H.shop(),
    buy: (i) => H.buy(i),
    story: {
      scene: () => { const sp = H.storyPorts(); return sp ? ST.storyScene(sp) : null; },
      follow: (id) => { const sp = H.storyPorts(); if (sp) ST.storyFollow(sp, id); },
      ack: () => { const sp = H.storyPorts(); if (sp) ST.storyAck(sp); },
      choose: (key, choice) => { const sp = H.storyPorts(); return sp ? ST.storyChoose(sp, key, choice) : { ok: false }; },
      march: () => { const sp = H.storyPorts(); return sp ? ST.storyMarch(sp) : { ok: false }; },
      found: () => { const sp = H.storyPorts(); return sp ? ST.storyFound(sp) : { ok: false }; },
      own: () => { const sp = H.storyPorts(); return sp ? ST.storyOwnMarch(sp) : { ok: false }; },
    },
    debug: {
      xp: (n) => H.gainXp(n, 'debug'),
      give: (def, level) => H.addItem(def, level, 'debug'),
      site: (id) => H.data()?.sites.find((s) => s.id === id),
      capture: (sid) => H.below.capture(sid, 'ambush'),
      fall: () => H.onFell(),
      teleport: (id) => { const s = H.data()?.sites.find((x) => x.id === id); if (s) deps.player?.placeAt(s.x + 40, s.z + 40); },
    },
    dispose: () => {
      for (const off of offs.splice(0)) off();
      if (sim.services.hero === api) delete sim.services.hero;
    },
  };
  sim.services.hero = api;
  sim.view?.setSource?.('flyers', () => (H.active() ? H.post.flyers() : []));
  return api;
}

export { ABILITIES, UPGRADES, upgradeCost };
export type { HeroSave, HeroTask, HeroSite } from './types';
void Rng; void ({} as TargetRef);
