// CONTRACT — what the simulation exposes to the renderer each frame, and the
// draw-item types the asset layers consume. The renderer and asset layers must
// only depend on this file, core/*, content/* and world/types.ts.
import type { BuildingKind } from '../content/types';
import type { AnimalKind, CropKind, CultureId, Sex } from './domain';
import type { P2 } from './math';
import type { Season } from './time';
import type { WorldModel } from '../world/types';

// ---------- Characters ----------

export type AnimState =
  | 'idle' | 'walk' | 'run' | 'sprint' | 'carry_walk' | 'sit' | 'sleep' | 'talk' | 'eat' | 'drink'
  // out of the pouch at the belt and into the mouth, or round an arm: the quick bar's motions, once through (docs/HERO.md §Quick bar)
  | 'pouch_eat' | 'pouch_drink' | 'pouch_bind'
  /** A torch taken out of the pack and lit with flint and steel, brought up in the left hand beside a blade, or beaten out and put by. */
  | 'torch_light' | 'torch_left' | 'torch_douse'
  | 'pray' | 'wave' | 'kneel'
  | 'work_hoe' | 'work_scythe' | 'work_sickle' | 'work_sow' | 'work_hammer' | 'work_axe' | 'work_pick'
  | 'work_saw' | 'work_dig' | 'work_stir' | 'work_lift' | 'work_spin' | 'work_knead' | 'work_milk'
  | 'attack_slash' | 'attack_overhead' | 'attack_thrust' | 'block' | 'dodge'
  | 'draw_bow' | 'aim_bow' | 'shoot_bow' | 'aim_crossbow' | 'shoot_crossbow' | 'reload_crossbow'
  | 'hit' | 'stagger' | 'fall' | 'dead'
  | 'ride_idle' | 'ride_walk' | 'ride_trot' | 'ride_gallop' | 'ride_charge' | 'mount' | 'dismount'
  /** Civilization pass (docs/CIV.md §4, §9): a captive's bound hands (standing / led on foot), climbing a siege ladder,
   *  pushing (a ram, a cart). Renderers without a clip fall back to idle / walk / walk / work_lift. */
  | 'bound' | 'bound_walk' | 'climb' | 'push'
  /** Working world pass (docs/WORKSHOPS.md): raking, the striker's sledge, pouring metal, the bellows' pole, a blade on the grindstone. */
  | 'work_rake' | 'work_sledge' | 'work_pour' | 'work_bellows' | 'work_grind'
  /** At a fire: a bucket passed from hand to hand, and thrown. */
  | 'pass_bucket' | 'throw_bucket'
  /** The plough team (docs/WORKSHOPS.md): behind the stilts, and beside the oxen with the goad. */
  | 'work_plough' | 'work_goad'
  /** In deep water: stretched out and swimming, and treading water. */
  | 'swim' | 'tread'
  /** A weapon coming out of its sheath or off the back, and going home again (the hand closes on it, or lets it go, at WIELD_GRIP). */
  | 'draw_hip_shield' | 'sheathe_hip_shield' | 'draw_hip' | 'draw_back' | 'sheathe_hip' | 'sheathe_back'
  /** Off the ground: the knees drawn up, and down on bent legs (0–0.74 the flight, to 0.96 the landing); a hand on it and over (0–0.8). */
  | 'jump' | 'vault';

export type HorseAnim = 'idle' | 'walk' | 'trot' | 'gallop' | 'rear' | 'fall' | 'dead' | 'graze';

export type TunicStyle = 'short' | 'long' | 'robe' | 'gown' | 'habit' | 'surcoat' | 'rags';
export type Headwear =
  | 'none' | 'hood' | 'coif' | 'straw_hat' | 'felt_hat' | 'veil' | 'wimple' | 'circlet' | 'crown' | 'mitre'
  /** The masks of the wild tribes (docs/HERO.md §The wild tribes): a beast's skull, a crow's beak, horns, a slab of bark. */
  | 'mask_skull' | 'mask_crow' | 'mask_horn' | 'mask_bark';
export type ArmourLook = 'none' | 'padded' | 'mail' | 'coat_of_plates' | 'plate';
export type HelmetLook = 'none' | 'cap' | 'kettle' | 'nasal' | 'great_helm' | 'bascinet';

export type HeldItem =
  | 'none' | 'sickle' | 'scythe' | 'hoe' | 'pitchfork' | 'flail' | 'spade' | 'axe' | 'pick' | 'hammer'
  | 'tongs' | 'saw' | 'chisel' | 'distaff' | 'basket' | 'bucket' | 'sack' | 'goad' | 'staff' | 'crook' | 'book'
  | 'cup' | 'torch' | 'ladle' /** A torch on its way out of the pack, not lit yet. */ | 'torch_unlit'
  | 'dagger' | 'sword' | 'longsword' | 'war_axe' | 'mace' | 'spear' | 'bill' | 'lance'
  | 'longbow' | 'shortbow' | 'crossbow' | 'shield_round' | 'shield_heater' | 'shield_kite' | 'banner'
  /** Civilization pass (CIV §8): the butcher's cleaver (the forge's glowing bar is the 'tongs' item). */
  | 'cleaver'
  /** Working world pass (docs/WORKSHOPS.md): a wooden rake, the striker's sledge, a crucible in its tongs (upright; tipped with the metal running). */
  | 'rake' | 'sledge' | 'crucible' | 'crucible_pour';

export type CarryLook = 'none' | 'sack' | 'bundle_wood' | 'sheaf' | 'basket' | 'barrel' | 'stone' | 'bucket' | 'child'
  /** What a hunter brings home, over his shoulders. */
  | 'deer';
export type BackLook = 'none' | 'quiver' | 'shield' | 'bundle' | 'pack';

export interface ClothingLook {
  /** Main garment colour 0xRRGGBB. */
  tunic: number;
  tunicStyle: TunicStyle;
  legs: number;
  headwear: Headwear;
  headColor?: number;
  cloak?: number;
  apron?: number;
  belt?: number;
  /** Embroidery / fur trim for higher ranks. */
  trim?: number;
  shoes: 'bare' | 'shoes' | 'boots';
}

export interface Heraldry { field: number; charge: number; pattern: number; }

export interface CharacterLook {
  sex: Sex;
  age: number;
  /** Standing height in metres (≈1.0 for a child of 6 up to ≈1.9). */
  height: number;
  /** 0 = slight, 1 = heavy. */
  build: number;
  skin: number;
  hair: number;
  hairStyle: number;   // 0..7
  beard: number;       // 0 = none .. 4
  culture: CultureId;
  clothing: ClothingLook;
  armour: ArmourLook;
  helmet: HelmetLook;
  heraldry?: Heraldry;
  /** The arms are his lord's, not his own: worn as a soldier's livery (a dyed coat, a short tabard over mail), not a knight's surcoat. */
  livery?: boolean;
  /** Bound wounds show as linen: a bit per hit location (head 1, torso 2, left arm 4, right arm 8, left leg 16, right leg 32). */
  bandages?: number;
  /** In irons (docs/INTERIORS.md §Ten tasks): 1 = on the wrists, 2 = on the ankles too, with a length of chain hanging from each. */
  irons?: number;
}

export interface MountLook {
  coat: number;
  /** Cloth barding colour, or undefined for none. */
  barding?: number;
  /** Steel over the cloth: a chanfron on the face and lames down the neck (the best horses). */
  plate?: boolean;
  /** The trapper is of riveted mail, not cloth. */
  mail?: boolean;
  /** What is tied on her (sim/wilds/packs.ts LOAD): 2 a rolled tent, 4 saddlebags, 8 sacks, 16 spare arms. */
  load?: number;
  anim: HorseAnim;
  animTime: number;
}

/**
 * The hero's portrait (the Gear tab): a person's body and face as the world draws them, in the gear given here, posed and turned.
 * The renderer draws it into a 2D canvas the UI owns (UiRendererControls.portrait).
 */
export interface PortraitSpec {
  /** Whose body and face (a person drawn this frame: the player). */
  person: number;
  armour?: ArmourLook;
  helmet?: HelmetLook;
  /** Cloth over the person's own (a cloak, a hood, a surcoat, boots). */
  clothing?: Partial<ClothingLook>;
  mainHand: HeldItem;
  offHand: HeldItem;
  back: BackLook;
  backShield?: HeldItem;
  sheathed?: HeldItem;
  gearTier?: number;
  anim: AnimState;
  animTime?: number;
  animVariant?: number;
  fightStance?: boolean;
  aimPitch?: number;
  /** The turn of the figure (radians): 0 faces the viewer. */
  yaw: number;
}

/** One visible person this frame. Objects are reused between frames by the sim (mutate, don't reallocate). */
export interface CharacterDrawItem {
  id: number;
  x: number;
  y: number;
  z: number;
  /** Facing (radians): 0 faces +z, PI/2 faces +x. */
  yaw: number;
  look: CharacterLook;
  /** Bump when `look` changes so layers can rebuild cached appearance. */
  lookVersion: number;
  mainHand: HeldItem;
  offHand: HeldItem;
  back: BackLook;
  carry: CarryLook;
  /** Hero pass, gear on the body (optional): the shape of the shield slung on the back when `back` is 'shield'. */
  backShield?: HeldItem;
  /** A weapon worn but not in hand: at the belt (blades, maces, axes) or across the back (bows, crossbows, spears). */
  sheathed?: HeldItem;
  /** How fine the gear is, 0 common .. 4 mythic: gilt hilts, guards and rims from 3, bright steel at 4. */
  gearTier?: number;
  /**
   * Hero pass, the chain of blows (optional): which form of an attack to play (0 the plain one; 1, 2 the next blows of a combo:
   * a backhand, a finisher, a low stab). Renderers without the form play the plain one.
   */
  animVariant?: number;
  /**
   * The way the feet go against the way the body faces (rad, + to its left; 0 or absent = straight ahead): a man circling his foe steps
   * sideways, one giving ground steps back. Renderers without it walk everyone forward.
   */
  moveYaw?: number;
  /** In a fight with a blade out: idle and walking hold a guard (the weapon before the body) instead of a rest pose. */
  fightStance?: boolean;
  anim: AnimState;
  /** Seconds since the current anim started (cycles derive phase from it and moveSpeed). */
  animTime: number;
  /** Ground speed in m/s (drives walk/run cycle rate). */
  moveSpeed: number;
  /** Head turn relative to body (radians). */
  lookYaw?: number;
  /** Bow/crossbow aim pitch (radians, + up). */
  aimPitch?: number;
  /** In the saddle: how far the rider's body is turned from the way the horse faces (rad), to strike or shoot to the side. */
  twist?: number;
  mount?: MountLook;
  /** 0 none, 1 hover, 2 selected, 3 the player. */
  highlight: 0 | 1 | 2 | 3;
  /** Short floating label (name or role) shown when close. */
  label?: string;
  /** Second nameplate line: relation and role ("your father · farmer", "Wat's apprentice"). */
  sublabel?: string;
  /** Nameplate colour family (relationship to the player). */
  labelTone?: LabelTone;
  /** How far away (m) the nameplate shows; default the renderer's own (≈25 m). Larger for kin, quest people, the hovered one. */
  labelRange?: number;
  /** Mark above the head: someone with a task/request for the player ('quest', a gold "!"), the person to report to with a
   *  task ready to hand in ('turnin', a silver "?"), or the tracked person ('track'). Civilization pass: "!"/"?" are drawn as
   *  far-visible billboards (docs/CIV.md §1). */
  mark?: 'quest' | 'turnin' | 'track';
  /**
   * How strong he is, drawn small over his head: his level, and once he is in a fight his health (0..1 of `max` points) and whether he is
   * against the player.
   */
  badge?: { level: number; hp?: number; max?: number; foe?: boolean; /** The player has struck him. */ struck?: boolean };
  /** For anim 'sit': seat height in metres above the feet (bench, stool, throne). Omit/0 = sit on the ground. */
  seatHeight?: number;
}

export type LabelTone = 'player' | 'kin' | 'household' | 'friend' | 'rival' | 'enemy' | 'lord' | 'clergy' | 'stranger' | 'quest';

export type AnimalAnim = 'idle' | 'graze' | 'walk' | 'trot' | 'run' | 'lie' | 'sleep' | 'eat' | 'attack' | 'hit' | 'dead' | 'rear' | 'fall';
export interface AnimalDrawItem {
  id: number;
  kind: AnimalKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  anim: AnimalAnim;
  animTime: number;
  moveSpeed: number;
  scale: number;
  coat: number;
  young?: boolean;
  /** Sex where it changes the look (stag antlers, ram horns, rooster comb/tail). Omit = derived from id. */
  male?: boolean;
  /** For horses carrying riders the character's MountLook is used instead. */
  highlight: 0 | 1 | 2;
  /** Civilization pass (CIV §8): led on a halter by this character draw item (the renderer draws the rope hand → head). */
  ledBy?: number;
  /** A horse that stands saddled (sim/wilds/packs.ts LOAD): 1 the saddle and bridle, and with it whatever is tied on. */
  tack?: number;
  /** What such a horse wears besides (MountLook): the colour of its trapper, steel over it, mail for cloth. */
  barding?: number;
  plate?: boolean;
  mail?: boolean;
  /** The arms on the trapper and the high war saddle, as when he rides her (characters/layer.ts). */
  trap?: { charge: number; pattern: number };
  war?: boolean;
}

export interface ProjectileDrawItem {
  id: number;
  kind: 'arrow' | 'bolt' | 'stone' | 'javelin';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Stuck in ground/target: no longer moving. */
  stuck: boolean;
  /** Its head burns. */
  fire?: boolean;
}

/**
 * Something coming down (docs/WORKSHOPS.md §What gives way): a felled tree, a burnt-out house, a watchtower, a length of wall. The
 * simulation says what, where, which way and for how long already; core/falls.ts says how far it has got.
 */
export interface FallView {
  id: number;
  kind: 'tree' | 'building';
  /** Over at full length · in on itself · a length of wall, outward from the middle. */
  how: 'topple' | 'crumble' | 'wall';
  /** The ScatterKind or the BuildingKind. */
  of: string;
  x: number; z: number;
  /** The ground it stood on. */
  y: number;
  /** Its own turn, and the way it goes over (both yaw, rad). */
  rot: number; dir: number;
  scale: number;
  /** How tall it stood (m), and the lean at which it lies (rad). */
  h: number; to: number;
  seed: number;
  /** Seconds since the first creak, and how many it is seen for. */
  t: number; life: number;
  level?: number; culture?: CultureId; ownerColor?: number; ownerArms?: Heraldry;
  /** A wall: how much of its length comes down (0..1). */
  span?: number;
}

export interface FxEvent {
  kind: 'dust' | 'blood' | 'sparks' | 'smoke' | 'fire' | 'splash' | 'chips' | 'chaff' | 'leaves' | 'impact' | 'hearth_smoke'
    /** Civilization pass: quenching hot iron, brine boiling at the salt pans. */
    | 'steam'
    /** Damp earth thrown up by a plough: lumps of it, hardly any dust. */
    | 'clods';
  x: number;
  y: number;
  z: number;
  intensity: number;
}

// ---------- Static-ish world state owned by the sim ----------

export interface BuildingView {
  id: number;
  kind: BuildingKind;
  level: number;
  x: number;
  z: number;
  rot: number;
  culture: CultureId;
  seed: number;
  settlement: number;
  /** 1 = complete; <1 under construction. */
  construction: number;
  /** 0 = intact … 1 = ruined. */
  damage: number;
  onFire: boolean;
  /** Banner / heraldry colour of the owner, if shown. */
  ownerColor?: number;
  /** The whole arms on its flags (the owner's, or on a tower, a gate or a hall the lord's of the place). */
  ownerArms?: Heraldry;
  /** Chimney/hearth smoke, lit windows at night. */
  occupied: boolean;
}

export type StripState = 'bare' | 'ploughed' | 'sown' | 'growing' | 'ripe' | 'harvested' | 'stubble' | 'fallow';
export interface StripView {
  id: number;
  poly: readonly P2[];
  crop: CropKind;
  /** 0..1 within the growth cycle. */
  growth: number;
  state: StripState;
  /** The field task under way on this strip and how much of it is done (0..1): drawn as a partly ploughed,
   *  sown or reaped strip (the worked part from the strip's first edge onwards). */
  task?: StripTask;
  work?: number;
}

export type StripTask = 'plough' | 'harrow' | 'sow' | 'weed' | 'reap' | 'mow' | 'bind' | 'carry' | 'glean';

/** A loose thing in the world that shows the result of work: stooks of sheaves on a reaped strip, a growing
 *  woodpile at home, sacks at the mill, a stump and logs where a tree was felled, stone at a quarry. */
export interface WorldPropView {
  id: number;
  /** An asset PropKind (src/assets/types.ts). */
  kind: string;
  x: number;
  z: number;
  rot: number;
  scale: number;
  /** Stack size for piles (woodpile, sacks, stone): 1 = small … 8 = full. */
  count?: number;
}

/** A thing that has been struck (a pell, a target): it rocks away from the blow and back (combat/dummies.ts). */
export interface PropKnock { id: number; /** the way it was struck (unit) */ dx: number; dz: number; /** how far it goes over (rad) */ give: number; /** it swings round on its post instead */ spin?: boolean }

/** A flag pole of a place: 'standard' = a tall pole whose flag streams downwind; 'gonfalon' = a banner hung from a crossbar, facing `yaw`. */
export type BannerForm = 'standard' | 'gonfalon';
/** A torch on its post, in a bracket on a wall, or an iron basket of fire on three legs (sim/torches.ts). Lit when it is dark. */
export type TorchForm = 'post' | 'wall' | 'basket';
export interface TorchView { form: TorchForm; x: number; z: number; yaw: number }

/** A flag with the arms of the lord who holds the place (docs/OUTFITS.md §Flags and livery). */
export interface BannerView {
  form: BannerForm;
  settlement: number;
  x: number;
  z: number;
  yaw: number;
  arms: Heraldry;
}

/** The id of the marker the player set on the map (M): red, and their own whatever the tale points at. */
export const PLAYER_MARKER_ID = 77;

/** A place to point the player at: the tracked objective, home, work, a tracked person. Drawn as a beacon in
 *  the world (renderer) and on the compass/minimap/map (UI). */
export interface WorldMarker {
  id: number;
  kind: 'objective' | 'home' | 'work' | 'person' | 'place';
  x: number;
  z: number;
  /** Height above the ground for the beacon (people: over the head). */
  y?: number;
  label: string;
  color: number;
  /** The tracked objective's marker is the prominent one. */
  primary?: boolean;
}

/** A short floating text at a point in the world (gains at a work spot), drained like FX. */
export interface FloatText {
  x: number;
  y: number;
  z: number;
  text: string;
  /** 'blow', 'crit' and 'hurt' are the numbers of a fight: harm done, harm done well, harm taken. */
  tone: 'gain' | 'loss' | 'skill' | 'info' | 'blow' | 'crit' | 'hurt';
}

export interface MapMarker {
  id: number;
  kind: 'player' | 'party' | 'army' | 'caravan' | 'bandits' | 'battle' | 'siege' | 'home' | 'work'
    /** Civilization pass: a named outpost (CIV §5) — mining camp, quarry, lumber camp, fishing hamlet. */
    | 'outpost';
  x: number;
  z: number;
  color: number;
  /** Rough headcount for sizing. */
  size: number;
  label?: string;
}

/** Civilization pass (docs/CIV.md §9): a siege work in the detail zone — a ladder against a wall, a ram at the gate, a
 *  mantlet, an engine. Fed by the military/combat modules (`ViewSources.siegeWorks`), drawn by the renderer. */
export interface SiegeWorkDrawItem {
  id: number;
  /** 'wagon' and 'coach': what rolls along the roads (owner's pass, Dec 2026; sim/wilds). 'plough' and 'yoke': the plough team's gear (agents/ploughteams.ts). */
  kind: 'ladder' | 'ram' | 'mantlet' | 'trebuchet' | 'mangonel' | 'wagon' | 'coach' | 'plough' | 'yoke';
  x: number;
  y: number;
  z: number;
  /** Facing (radians, 0 faces +z): a ladder faces the wall it leans on, a ram the gate it batters. */
  yaw: number;
  /** Ladder: length (m); its foot is at x/y/z and it leans on the wall top. */
  length?: number;
  /** Ram: swing phase 0..1 while battering (0 = drawn back); engines: throwing-arm phase. */
  swing?: number;
  state?: 'ok' | 'burning' | 'broken';
  /** Wagon and coach: the lie of the road under it (rad, + nose down), how far the wheels have turned (rad of the larger wheel), the colours of the house (0..5). */
  pitch?: number;
  roll?: number;
  variant?: number;
  /** Plough: laid over on its side on the headland (rad, + to the right); its `swing` is 1 while the share is in the ground and turns the slice. */
  tilt?: number;
  /** Yoke (its x/y/z is the middle of the beam, on the beasts' necks): the draught pole back to the plough — how far round from straight behind
   *  (rad), how far down (rad), how long (m). */
  turn?: number;
  dip?: number;
  reach?: number;
}

/** The plough teams near the player (docs/WORKSHOPS.md §The plough team): their gear, drawn like the siege works, and for each strip under a team
 *  how many furrows are turned — whole ones and the part of the one being cut (the strip shows that instead of its `work`). */
export interface PloughingView {
  gear: readonly SiegeWorkDrawItem[];
  fronts: ReadonlyArray<{ strip: number; cut: number }>;
}

/** Civilization pass (CIV §9): how a fortification stands right now — gate leaves and breaches — for the renderer (and the
 *  zone's navigation, which asks `military.fortState`). Only fortifications whose state differs from "open, whole" need be listed. */
export interface FortView {
  building: number;
  /** Gatehouses: open, shut (barred), broken (battered in: passable). */
  gate?: 'open' | 'shut' | 'broken';
  /** Walls and palisades: 0 = whole … 1 = fallen the full width; ≥ 0.5 is a passable breach of rubble. */
  breach: number;
}

export interface ClockView {
  absDay: number;
  dayFraction: number;
  season: Season;
  year: number;
  dayOfSeason: number;
  isNight: boolean;
  /** 1 normally, ACTION_TIME_FACTOR in action time. */
  calendarRate: number;
  speed: number;
  paused: boolean;
  /** Set while the sim is skipping time (sleeping or waiting); UI may fade the screen. */
  skipping?: 'sleep' | 'wait' | null;
}

export interface WeatherView {
  cloud: number;   // 0..1
  rain: number;    // 0..1
  snow: number;    // 0..1
  fog: number;     // 0..1
  windX: number;   // m/s
  windZ: number;
  /** °C at the player's position. */
  temperature: number;
  /** 0..1 snow lying on the ground (winter). */
  snowCover: number;
}

export type ViewMode = 'street' | 'map' | 'travel' | 'cinematic';

export interface PlayerView {
  personId: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  mounted: boolean;
  alive: boolean;
  /** The player's level in a hero run. */
  level?: number;
  /** His weapon is out: only then are the levels and the health of others shown. */
  drawn?: boolean;
  /** Off his feet in deep water: the height of its surface, and whether he is under it. */
  water?: { surface: number; under: boolean };
}

export type SwimmerKind = 'trout' | 'perch' | 'carp' | 'herring' | 'pike' | 'wels' | 'shark';
/** A fish (sim/wilds/waters.ts), drawn by the renderer: middle of its body, the way it heads, its length (m), how hard the tail beats. */
export interface SwimmerView { id: number; kind: SwimmerKind; x: number; y: number; z: number; yaw: number; pitch: number; size: number; beat: number; dead?: boolean; badge?: { level: number; foe?: boolean; hp?: number } }

/** A bird in the air (sim/hero/post.ts), drawn by the renderer: how hard it beats its wings (0 glides), the roll of a turn (rad), a letter at its leg. */
export interface FlyerView { id: number; x: number; y: number; z: number; yaw: number; bank: number; beat: number; letter?: boolean; /** Down, with folded wings (on a shoulder). */ sit?: boolean }

/** Read-only per-frame view of the simulation. Returned arrays may be reused; don't keep them. */
/** Marks along the way to go: x, z and the way each points (yaw), `n` of them; `version` moves when they are laid anew. */
export interface LeadView { version: number; n: number; marks: Float32Array }

export interface SimView {
  readonly world: WorldModel;
  clock(): ClockView;
  weather(): WeatherView;
  mode(): ViewMode;
  player(): PlayerView | null;
  /** Centre of the detailed zone (normally the player). */
  focus(): P2;
  characters(): readonly CharacterDrawItem[];
  animals(): readonly AnimalDrawItem[];
  projectiles(): readonly ProjectileDrawItem[];
  /** FX emitted since last call (drained). */
  drainFx(): readonly FxEvent[];
  buildingsVersion(): number;
  buildings(): readonly BuildingView[];
  stripsVersion(): number;
  strips(): readonly StripView[];
  felledVersion(): number;
  /** Scatter ids (trees, rocks) removed by players/NPCs; render must hide them. */
  felled(): ReadonlySet<number>;
  mapMarkers(): readonly MapMarker[];
  // ---- clarity & feedback (optional: absent sources draw nothing) ----
  worldPropsVersion?(): number;
  worldProps?(): readonly WorldPropView[];
  worldMarkers?(): readonly WorldMarker[];
  /** The marks on the ground towards the followed task (player/lead.ts), or null. */
  lead?(): LeadView | null;
  /** Floating texts since the last call (drained). */
  drainFloaters?(): readonly FloatText[];
  /** Things struck since the last call (drained). */
  drainKnocks?(): readonly PropKnock[];
  // ---- civilization pass (optional) ----
  /** The lords' flags in the places round the focus; `bannersVersion` moves when any goes up, comes down or changes arms. */
  banners?(): readonly BannerView[];
  bannersVersion?(): number;
  /** The fish in the water round the player. */
  flyers?(): readonly FlyerView[];
  swimmers?(): readonly SwimmerView[];
  /** The torches of the places round the focus. */
  torches?(): readonly TorchView[];
  torchesVersion?(): number;
  /** Siege works in the detail zone (ladders, rams, mantlets, engines). */
  siegeWorks?(): readonly SiegeWorkDrawItem[];
  /** The plough teams out near the player (agents/ploughteams.ts). */
  ploughing?(): PloughingView;
  /** What is coming down just now (docs/WORKSHOPS.md §What gives way). */
  falls?(): readonly FallView[];
  /** Gates and breaches that are not "open, whole"; `fortsVersion` moves when any changes. */
  forts?(): readonly FortView[];
  fortsVersion?(): number;
}
