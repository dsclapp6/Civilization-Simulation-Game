// The hero (docs/HERO.md): one knight, archer or thief who lives on, levels from 1 to 40, carries a bag of gear of five
// rarities and forty item levels, spends skill points in a class tree with three exclusive peaks, and money on upgrades.
// Saved in state.ext['hero']. No three, no DOM.
import type { PersonId } from '../state';
import type { Result } from './index';

export type HeroClass = 'knight' | 'archer' | 'thief';
export const HERO_CLASSES: readonly HeroClass[] = ['knight', 'archer', 'thief'];

export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary' | 'mythic';
export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'legendary', 'mythic'];

/** Where an item is worn. `main` is the weapon (a bow for an archer), `off` a shield, a quiver or a parrying dagger. */
export type GearSlot = 'main' | 'off' | 'head' | 'body' | 'hands' | 'feet' | 'cloak' | 'ring' | 'amulet';
export const GEAR_SLOTS: readonly GearSlot[] = ['main', 'off', 'head', 'body', 'hands', 'feet', 'cloak', 'ring', 'amulet'];

export const MAX_LEVEL = 40;

/**
 * What an item (or a skill, an upgrade) adds. Ratings (`attack`, `armour`) are open-ended; the rest are percentages
 * unless said otherwise. `Might` (might.ts) turns the sum into the numbers combat and the needs read.
 */
export interface Stats {
  /** Weapon rating: damage × (1 + attack / 100). */
  attack?: number;
  /** Armour rating: damage taken × 100 / (100 + armour). */
  armour?: number;
  /** Maximum health, %. */
  hp?: number;
  /** Stamina, %. */
  stamina?: number;
  /** Chance of a critical blow, %. */
  crit?: number;
  /** Extra damage of a critical blow, %. */
  critDmg?: number;
  /** Chance to slip a blow entirely, %. */
  dodge?: number;
  /** Less scatter on shots, %. */
  accuracy?: number;
  /** Harder to notice, %. */
  stealth?: number;
  /** Extra damage from hiding or from behind, %. */
  backstab?: number;
  /** Faster on foot, %. */
  speed?: number;
  /** Better block, %. */
  block?: number;
  /** Slower hunger and thirst, %. */
  thrift?: number;
  /** Health regained per minute of play out of a fight, % of the maximum. */
  regen?: number;
  /** Extra arrows in a volley (whole arrows). */
  multishot?: number;
  /** Health drawn from the damage dealt, %. */
  lifesteal?: number;
  /** Bonus damage against outlaws, rebels and the wicked, %. */
  holy?: number;
  /** Chance a blow strikes fear (the struck man's morale breaks), %. */
  dread?: number;
  /** Better prices when buying and selling, %. */
  haggle?: number;
  /** More experience, %. */
  learning?: number;
  /** Bag places (whole places). */
  carry?: number;
}
export type StatKey = keyof Stats;

export interface ItemDef {
  id: string;
  name: string;
  slot: GearSlot;
  /** Who can wear it; rings and amulets are for anyone. */
  cls: HeroClass | 'any';
  rarity: Rarity;
  /** The combat kit it stands for: a weapon, shield, bow or armour id of content/weapons.json, or '' for none. */
  base: string;
  /** The family it belongs to ("Longsword", "War bow"…), for the bag's sorting and the shops. */
  family: string;
  /** Stats at item level 1 (scaled by level and rarity, see `itemStats`). */
  stats: Stats;
  /** Legendary and mythic items have a line of lore. */
  lore?: string;
  /** Not found before this hero level (named legendaries and mythics only). */
  minLevel?: number;
}

export type TreatyKind = 'passage' | 'trade' | 'aid';
/** A treaty between the hero and a place: since which day, and what it has paid so far. */
export interface Treaty { sid: number; kind: TreatyKind; since: number; paid: number }

/** One item the hero owns. */
export interface ItemInst {
  uid: number;
  def: string;
  /** Item level, 1..40. */
  level: number;
  /** Who made it, for a piece from a smith's rack (makers.ts): the place, how good the work is (× its numbers), and 1 when it is
   *  the thing that place is known for. Pieces found in the field have none. */
  by?: { at: string; q: number; f?: 1 };
  /** What is left in a weapon (1 = whole, absent; 0 = broken: wear.ts). */
  wear?: number;
}

/** A node of a class tree. */
export interface SkillNode {
  id: string;
  cls: HeroClass;
  /** '' for the shared trunk. */
  path: string;
  /** 1..4 (the trunk is tier 0). Tiers 3 and 4 are the peak: only one path's peak can be climbed. */
  tier: number;
  name: string;
  desc: string;
  ranks: number;
  /** Stats per rank. */
  per: Stats;
  /** An active ability it grants (abilities.ts), if any. */
  ability?: string;
  requires?: string[];
}

export interface PathDef { id: string; cls: HeroClass; name: string; blurb: string }

/** A capability bought with money (upgrades.ts). */
export interface UpgradeDef { id: string; name: string; desc: string; per: Stats; max: number; base: number }

/** Where loot comes from: a man killed, a guard captain, a chest, an armoury, a mythic cache, a task's reward. */
export type LootSource = 'kill' | 'elite' | 'chest' | 'armoury' | 'cache' | 'quest' | 'great-quest' | 'shop';

/** A place in the world worth finding (world.ts): a chest on a mountain, an armoury, a mythic cache, a bandit camp. */
export interface HeroSite {
  id: number;
  kind: 'chest' | 'armoury' | 'cache' | 'camp' | 'rebels';
  x: number;
  z: number;
  /** Level of what guards it and of what lies in it. */
  level: number;
  /** Guards still to beat before it opens (0 = open). */
  guards: number;
  /** Opened or cleared. */
  done: boolean;
  label: string;
  /** Settlement it belongs to (armouries), else -1. */
  settlement: number;
  /** The guards once they have been raised (people of the band), and the tents, cross or ruin set there (building ids). */
  men?: PersonId[];
  props?: number[];
  /** Guarded by picked men (a mythic cache, a captain's camp): more loot, tougher guards. */
  elite?: boolean;
}

/** A task the hero has taken: from the liege, a villager, a monastery. */
export interface HeroTask {
  id: number;
  kind: 'mission' | 'job' | 'abbey' | 'great';
  /** Who gave it. */
  giver: PersonId;
  title: string;
  /** The objective it is tracked as (sim/objectives), if any. */
  objective: number;
  /** Kind of work: 'clear' a site, 'reach' a place, 'deliver' to a person, 'work' bouts, 'fetch' goods, 'conquer' a settlement. */
  what: 'clear' | 'reach' | 'deliver' | 'work' | 'fetch' | 'conquer' | 'scenario' | 'relief' | 'throne' | 'gates';
  /** A relief or a lord in his hall (missions.ts). */
  ms?: import('./missions').MissionState;
  /** Site, person, settlement… */
  ref: number;
  need: number;
  have: number;
  /** Reward: pence, experience, food, and loot rolled from `loot` at `lootLevel`. */
  pence: number;
  xp: number;
  food: number;
  loot: LootSource | null;
  lootLevel: number;
  dueDay: number;
  state: 'active' | 'done' | 'failed';
  /** For 'work': the action ids that count (exact or a prefix ending in '*'). */
  acts?: string[];
  good?: string;
  /** The giver's settlement (a job's place), else -1. */
  at: number;
  /** Second round: a scenario's own state (scenarios.ts). */
  sc?: ScenarioState;
}

/** Where a scenario stands: its spot, its threat, the one to bring home. */
export interface ScenarioState {
  tpl: string;
  x: number;
  z: number;
  /** go: to the spot · travel: an escort on the road · back: returning with the ward or the thing · home: the ward is home. */
  phase: 'go' | 'travel' | 'back' | 'home';
  threat: 'wolves' | 'boars' | 'bandits' | 'none';
  count: number;
  level: number;
  /** An escort's destination settlement (else −1); the asker's place. */
  dest: number;
  home: number;
  ward?: PersonId;
  strangerWard?: boolean;
  /** A stranger to bring home: the name the asker gave, and the sex (the person is made when the hero comes near). */
  wardName?: string;
  wardSex?: 'm' | 'f';
  raised?: boolean;
  fought?: boolean;
  cleared?: boolean;
  following?: boolean;
  men?: PersonId[];
  beasts?: number[];
  /** Beasts of the threat killed so far (summoned beasts are not saved: those still owed are called up again). */
  slain?: number;
}

export interface HeroSave {
  v: 1;
  person: PersonId;
  /** Owner's pass (Dec 2026): the livery stable raised in the town the hero starts in (its building id; −1 = no spot could be found). */
  stable?: number;
  /** The peoples whose rare companion has come to him already (companions.ts). */
  friends?: string[];
  /** The day a man of his was last drilled for coin. */
  drilled?: Record<number, number>;
  /** A saint's blessing on him (wilds/folk.ts) and the day it is over. */
  blessed?: { what: string; until: number };
  cls: HeroClass;
  level: number;
  /** Experience into the current level. */
  xp: number;
  /** Skill points not yet spent. */
  points: number;
  /** Ranks per skill node. */
  skills: Record<string, number>;
  /** The path whose peak was climbed (its tier 3 taken), or ''. */
  peak: string;
  bag: ItemInst[];
  equip: Partial<Record<GearSlot, number>>;
  nextUid: number;
  /** Ranks per upgrade. */
  upgrades: Record<string, number>;
  /** The lord the hero serves (0 = none). */
  liege: PersonId;
  /** Absolute day the travel permit runs to (0 = none). */
  permitTo: number;
  /** Left the liege's lands without leave: his men attack on sight until it is mended. */
  deserter: boolean;
  /** Renown: grows with tasks done, opens greater tasks and other lords' service. */
  renown: number;
  tasks: HeroTask[];
  nextTask: number;
  sites: HeroSite[];
  /** Absolute day of the last mission asked of the liege (one a day). */
  lastMission: number;
  /** Seconds left of each ability's cooldown. */
  cooldowns: Record<string, number>;
  /** Kills by level band, for the journal. */
  kills: number;
  /** Gold given to the liege's scholars (knowledge.ts). */
  donated: number;
  /** Where the hero wakes after a defeat (a person whose house it is: the liege's hall, an abbey). */
  wakeAt: PersonId;
  deaths: number;
  /** The price of a fall (docs/HERO.md §Death): ranks of the tree lost to falls so far. */
  lostRanks?: number;
  /** Skill points a fall took before there was one to take: the next ones earned go to pay them. */
  pointDebt?: number;
  /** What the last fall cost, for the Hero page. */
  lastFall?: { day: number; pence: number; rank: string };
  /** The liege's seat: the settlement the hero serves from (deserting it without leave is a crime). */
  home: number;
  /** Out of the home lands now (the permit is checked on the way back in). */
  away: boolean;
  /** Absolute day each giver last had a task taken (a villager has one job a day). */
  given: Record<string, number>;
  /** Lords whose service the hero left without leave (their men attack on sight). */
  foes: PersonId[];
  // ---- second round (campaign.ts): optional, so saves of the first round load ----
  /** The liege's seat was given its garrison. */
  garrisonSet?: boolean;
  /** Absolute day a lad last joined the garrison. */
  trainedAt?: number;
  /** Places the liege's host took with the hero in the task. */
  conquests?: number;
  /** The lord he left for another, out of a cell (turncoat.ts). */
  nemesis?: import('./turncoat').Nemesis;
  /** Let in at a lord's door (wilds/halls.ts): his arms hang there until he comes out. */
  racked?: import('./rack').Rack;
  /** In irons, working off his life (bondage.ts); what he had done of it before he was put back in the cell. */
  bond?: import('./bondage').Bond;
  bonded?: { lord: PersonId; done: number; order: number[]; gift: number };
  /** The first city he took for his lord, from beneath (stroke.ts). */
  firstCity?: number;
  /** Places given to the hero (settlement ids). */
  held?: number[];
  /** Absolute day of the last rent paid; total rent so far. */
  incomeAt?: number;
  rentTotal?: number;
  /** Men hired at taverns: they follow the hero and fight at his side. */
  retinue?: PersonId[];
  /** They were told to wait (company.ts): they come when he sounds his horn. */
  /** The armouries broken open, by place, and the day of it (inside.ts). */
  raided?: Record<number, number>;
  waiting?: boolean;
  /** Held in a cage in the woods (caged.ts), and what he left there in a heap. */
  /** The hosts he has sent out over the war map (marshal.ts). */
  marshal?: import('./marshal').MarshalSave;
  cage?: import('./caged').Caged;
  pile?: import('./caged').Pile;
  /** The men one by one (companions.ts): those who are his for good and take no wage; the day a hired week is out; where one was left, or is bound. */
  sworn?: PersonId[];
  terms?: Record<number, number>;
  posts?: Record<number, import('./companions').Post>;
  /** A company of mercenaries in his pay for some days (company.ts). */
  company?: import('./company').Company;
  /** Scenarios done (scenarios.ts), for the journal. */
  scenarios?: number;
  /** Bazaars (bazaar.ts): what was bought this week, by `${settlement}:${week}`; books of arms read. */
  bought?: Record<string, number[]>;
  /** Seconds before another bandage or salve can be put on (quick.ts). */
  remedyIn?: number;
  /** Additive: the day (absDay) his torch burns out. */
  torch?: number;
  /** Additive: what is left (days) of a torch he put out before it had burned down; it is the one he lights next. */
  torchLeft?: number;
  /** Additive: drinks left in his waterskin (absent = full). */
  skin?: number;
  /** Additive (Dec 2026): 1 once torches were put in his pack (the starting kit). */
  torches?: number;
  /** What kind of horse he has (mounts.ts HORSES); absent = none of his own. */
  mount?: number;
  /** What he has for her to wear, and what she has on (mounts.ts HARNESS). */
  harness?: string[];
  /** The bandages of his first pack have been given. */
  dressed?: number;
  /** The food and water of his first week have been given. */
  fed?: number;
  /** The day (absDay) his horse can be ridden again after she went down under him. */
  mends?: number;
  /** What he put in the places of the quick bar (quick.ts): place → id; '' = left empty; no entry = the game's choice. */
  bar?: Record<number, string>;
  tackOn?: Partial<Record<import('./mounts').HarnessSlot, string>>;
  /** Treaties he has signed with other places (treaties.ts). */
  treaties?: Treaty[];
  /** The wars of others: the next host, the letters, and who is after him (tide.ts). */
  tide?: import('./tide').TideSave;
  /** The birds: letters, the cage, the prices on his head, a raid on his town (post.ts). */
  post?: import('./post').PostSave;
  /** The titles his lord held when last seen alive (usurp.ts). */
  lordTitles?: number[];
  /** Towns and cities he has set foot in (the first sight of each names what it is known for). */
  seen?: number[];
  books?: number;
  /** Under the ground (below.ts, bound.ts): the dungeons and sewers he has been in, and whether he sits in one. */
  below?: import('./below').BelowSave;
  /** The story (story.ts, script.ts): absent in a run made without it. */
  story?: StorySave;
}

/** A shooting match of the tale (butts.ts): the mark, the way to the straw and how far it is, the count so far, and whose arrow is next. */
export interface MatchSave {
  key: string;
  x: number;
  z: number;
  yaw: number;
  dist: number;
  /** Arrows each. */
  n: number;
  mine: number[];
  his: number[];
  turn: 'me' | 'him';
  /** It has begun. */
  on: boolean;
  /** The hero has won it. */
  done?: boolean;
  /** How often he has lost it, and how many arrows he has shot at it that are his again when it is over. */
  lost: number;
  used: number;
}

/** Where the story stands (story.ts). Keys are the ids of script.ts (roles, places, spots, chapters, side quests). */
export interface StorySave {
  on: boolean;
  /** Which telling of the story the save belongs to (story.ts retell brings older ones over). */
  tale?: number;
  /** Index of the current chapter (CHAPTERS.length when the tale is told) and of its current step; the day that step began. */
  ch: number;
  step: number;
  at: number;
  /** The current chapter's id ('#done' when the tale is told): kept so chapters can be added to the script without moving a
   *  save to another chapter (story.ts syncChapter). Saves from before it are read by the first script's order. */
  chId?: string;
  /** Choices made ("girdle.take"), deeds done ("knighted", "house"), duels won ("duel:<key>"). */
  flags: Record<string, number>;
  /** People of the tale, by role. */
  cast: Record<string, PersonId>;
  /** Settlements of the tale, by name ('rivalSeat', 'court', …). */
  places: Record<string, number>;
  /** Places in the wild, by name ('den', 'chapel', …). */
  spots: Record<string, { x: number; z: number }>;
  /** Side quests taken: their step, the day it began, done or not. */
  side: Record<string, { step: number; at: number; state: 'active' | 'done' }>;
  /** Foes raised for a fight or a duel, by step key; beasts summoned for one (not saved by the zone) and how many were killed. */
  foes: Record<string, PersonId[]>;
  beasts: Record<string, { ids: number[]; slain: number }>;
  /** The duel being fought now. */
  duel?: { key: string; fight: number; /** Only a bout: nothing is lost by losing it. */ friendly?: boolean };
  /** The shooting match under way, or the last one while its straw still stands (butts.ts). */
  match?: MatchSave;
  /** Jobs done and beasts taken for the step that counts them, by step key. */
  count?: Record<string, number>;
  /** Men raised for a step that is over: they walk off and are forgotten (story.ts strayStep). */
  strays?: PersonId[];
  /** The side quest the task card follows; absent: the main tale. */
  follow?: string;
  /** The hero site a 'clear' step is bound to, by step key. */
  sites: Record<string, number>;
  /** Scenes waiting to be read (the Story tab), oldest first. */
  scenes: string[];
  /** The chronicle. */
  log: Array<{ day: number; text: string }>;
  /** The place the hero's own host marches on. */
  ownTarget?: number;
  /** First and second telling: what the map marker was last put on. */
  pinned?: string;
}

/** What the hero module offers the rest of the game (`sim.services.hero`). */
export interface HeroApi {
  /** Is this a hero run (and is the hero alive)? */
  active(): boolean;
  save(): HeroSave | null;
  /** Bumps whenever anything shown changes. */
  version(): number;
  /** A person's level (the hero's own, or the danger of where they live); 0 when the module has no opinion. */
  levelFor(person: PersonId): number;
  /** The level of a place's soldiers, of the land at a point, and of a beast there (0: no opinion). */
  placeLevel?(settlement: number): number;
  landLevel?(x: number, z: number): number;
  /** Additive (docs/HERO.md §Blessings): a saint's blessing on him for a day, and the one he goes under. */
  bless?(what: string): void;
  blessing?(): { what: string; until: number } | null;
  beastLevel?(animal: number, x: number, z: number): number;
  /** His own horse (mounts.ts): how fast she goes, what she stands, how she looks; null with none. */
  /** She went down under him: she is led home to mend. */
  hurtHorse?(): void;
  mount?(): { tier: number; name: string; speed: number; hp: number; coat: number; barded: boolean; armor?: 'quilt' | 'mail' | 'plate' | null; /** × the chance that a blow throws him. */ hold?: number } | null;
  /** What his harness weighs (kg): on his back, and the spare pieces in his pack (sim/wilds/packs.ts). */
  burden?(): { worn: number; spare: number };
  /** Additive (sim/wilds/packs.ts): every piece he owns: on him or spare, and what it weighs. */
  gear?(): Array<{ uid: number; name: string; kg: number; worn: boolean; rarity: string }>;
  /** The ability in a slot (1 = class skill, 2 = peak skill), if learned. */
  abilityIn(slot: 1 | 2): string | null;
  /** Why the ability cannot be used now (cooldown), or null when it is ready. */
  abilityReady(id: string): string | null;
  /** Puts it on its cooldown; returns the stamina it costs. */
  spendAbility(id: string): number;
  /** What to do now, for the task card and the map's marker: the tale's step, else a task in hand (objectives/index.ts). */
  tale?(): import('./story').StoryCard | null;
  /** Whom the tale marks: those it sends the hero to, those with a side quest to tell. */
  marks?(): ReadonlyArray<{ person: PersonId; kind: 'quest' | 'turnin'; label: string; now?: boolean }>;
  /** Someone the tale cannot lose: why the hero's hand is stayed, or null. */
  /** One of those who go about with him (his men, the tale's companions): nobody to be in the way of what he is doing. */
  company?(person: PersonId): boolean;
  /** The fighting men at his side now: his own unless they were told to wait, and a hired company he has called. */
  band?(): readonly PersonId[];
  /** Why the hero may not take a horse of his household's yet (a trainee has not earned one), or null. */
  noHorse?(): string | null;
  /** Additive: he is in a cage of the wild tribes, or on his way out of one (caged.ts). */
  caged?(): boolean;
  spares?(person: PersonId): string | null;
  /** The hero is struck down for good and his own men are fighting on over him. */
  stoodOver?(): boolean;
  /** Gear found somewhere outside the hero's own sites (a robbed carriage: sim/wilds), rolled as from this source. */
  loot?(source: LootSource, level: number, why: string): string[];
  /** Combat reports a blow of his that landed, and what it met: it takes that much out of the weapon (wear.ts). */
  struck?(met: import('./wear').Met): void;
  /** Goes through a dead man's things (spoils.ts): they are his now; the list of what there was. */
  searchBody?(person: PersonId): import('../actions').ActionGain[];
  /** The quick menu (quick.ts): what he can take in hand, put on a wound or eat, and doing it. */
  quick?(): import('./quick').QuickItem[];
  /** The quick bar at the foot of the screen (quick.ts): what lies in its places, what could, and putting it there. */
  bar?(): Array<import('./quick').QuickItem | null>;
  barChoices?(): import('./quick').QuickItem[];
  setBar?(slot: number, id: string | null): Result;
  useQuick?(id: string): Result;
  /** Fire (docs/HERO.md §Fire and light): one of the arrows he lit goes off the string; is his torch burning; lights so many arrows, or a torch. */
  burning?(): boolean;
  torchLit?(): boolean;
  lightArrows?(): Result;
  /** The waterskin: is there room in it; fill it (true when there was). Somebody holds him, and feeds him. */
  skinShort?(): boolean;
  fillSkin?(): boolean;
  /** Additive: draughts left in his waterskin. */
  skinLeft?(): number;
  /** Additive: puts a thing on the quick bar if it is not there (an empty place, or the food's); the place it lies in, or -1. */
  toBar?(id: string): number;
  kept?(): boolean;
  /** Additive: the bandages in his bag; one of them used on his worst wound. */
  bandages?(): number;
  bandage?(): Result;
  bowed?(): boolean;
  lightTorch?(): Result;
  /** He puts fire to a building, with the torch in his hand or a burning arrow (docs/WAR.md §Fire and rebuilding). */
  arson?(building: number, arrow?: boolean): Result;
  /** The hero's own level. */
  level?(): number;
  /** Straw set up for a match of the tale (butts.ts), for the eye. */
  props?(): readonly import('../../core/view').WorldPropView[];
  propsVersion?(): number;
  /** Combat reports a man the hero struck down (experience, loot, tasks). */
  slew?(victim: PersonId, elite: boolean): void;
}
