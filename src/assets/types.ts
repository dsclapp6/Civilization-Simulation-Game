// CONTRACT — the procedural asset library (models, materials, animated layers).
// Implemented in src/assets; consumed by src/render. Depends only on three, core, content, world types.
import type * as THREE from 'three';
import type { BuildingKind } from '../content/types';
import type { CropKind, CultureId } from '../core/domain';
import type { Season } from '../core/time';
import type { P2 } from '../core/math';
import type { AnimalDrawItem, BannerForm, CharacterDrawItem, FxEvent, Heraldry, ProjectileDrawItem } from '../core/view';
import type { GroundId, ScatterKind } from '../world/types';

export interface BuildingRequest {
  kind: BuildingKind;
  level: number;
  culture: CultureId;
  seed: number;
  /** 0..1, <1 shows scaffolding / partial build. */
  construction?: number;
  /** 0..1 damage (holes, missing thatch, scorch). */
  damage?: number;
  /** Banner colour for keeps, gatehouses, manor houses. */
  ownerColor?: number;
  /** The whole arms for its flags (additive; the colour alone draws a plain striped flag). */
  ownerArms?: Heraldry;
  /** Optional detail level: 0 = full (default), 1 = mid (no small decals/decor), 2 = far silhouette. */
  lod?: 0 | 1 | 2;
  /** Civilization pass (FortView): a gatehouse's gate — open (default), shut and barred, or battered in. */
  gate?: 'open' | 'shut' | 'broken';
  /** Civilization pass (FortView): a wall or palisade breached 0..1 (≥ 0.5 a gap of rubble one can climb through). */
  breach?: number;
  /** Interiors (additive): false = the doorways are left dark and the caller hangs the hinged leaves (`BuildingAsset.doorways`). */
  doorLeaves?: boolean;
}

export interface BuildingAsset {
  /** Origin = footprint centre at ground level; door faces local +z. */
  object: THREE.Object3D;
  w: number;
  d: number;
  height: number;
  /** Door positions in local space (for navigation and interaction). */
  doors: P2[];
  /** Animate moving parts (mill wheels, windmill sails, flags, smoke anchors). t = seconds. */
  update?(t: number, dt: number): void;
  /** Night lighting: 0 = windows dark, 1 = lit. */
  setLit?(amount: number): void;
  dispose(): void;
  /** Chimney / smoke-hole tops (local space): emit 'hearth_smoke' FX here while occupied. */
  smokePoints?: THREE.Vector3[];
  /** Other continuous FX anchors (forge sparks, mill splash; local space) with a suggested rate per second. */
  emitters?: { kind: FxEvent['kind']; position: THREE.Vector3; rate: number }[];
  /** Where to spawn 'fire' FX when the building burns (local space). */
  firePoints?: THREE.Vector3[];
  /** Triangle count of this asset (all meshes). */
  triangles?: number;
  /** Ivy on its walls (additive): drawn by the caller at the object's place, near the camera only. */
  ivy?: InstancedKit;
  /** Interiors (additive): the doorways (local; threshold centre on the outer wall plane, outward normal, size, leaf colour). */
  doorways?: ReadonlyArray<{ x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; shape: 'flat' | 'round' | 'pointed' | 'tudor'; kind: 'door' | 'wide'; open: boolean; color: number; stone: boolean }>;
}

/** Geometry + material for GPU instancing (vegetation, crops, props in bulk). */
/** Valheim pass: render-only ground cover (AssetLibrary.groundCover). */
export type CoverKind = 'grass' | 'tallgrass' | 'flowers' | 'fern' | 'pebbles' | 'clover' | 'moss' | 'reeds' | 'outcrop';

export interface InstancedKit {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** Approximate bounding radius at scale 1 (for culling). */
  radius: number;
  /** Shadow depth material that follows wind sway / leaf fall; assign to mesh.customDepthMaterial. */
  depthMaterial?: THREE.Material;
  /** Triangles in the geometry. */
  triangles?: number;
  /** Approximate height at scale 1 (m). */
  height?: number;
}

export type PropKind =
  | 'cart' | 'wagon' | 'barrel' | 'crate' | 'sack_pile' | 'haystack' | 'woodpile' | 'stone_pile' | 'plank_pile'
  | 'fence_wattle' | 'fence_rail' | 'gate' | 'trough' | 'bench' | 'table' | 'anvil' | 'grindstone' | 'loom'
  | 'market_goods' | 'banner_pole' | 'wayside_cross' | 'gravestone' | 'scarecrow' | 'beehive' | 'archery_target'
  | 'pell' | 'campfire' | 'cauldron' | 'plough' | 'harrow' | 'boat' | 'signpost' | 'sign_arm' | 'washing_line' | 'dung_heap'
  | 'well_bucket' | 'lantern_post'
  // results of work (clarity pass): a stook of sheaves, a single sheaf, a hay cock, a felled tree's stump and logs
  | 'stook' | 'sheaf' | 'hay_cock' | 'stump' | 'logs'
  // civilization pass (CIV §5, §7, §8): the new work's results and building sites' materials (assets/props/civProps.ts)
  | 'carcass_hook' | 'carcass_hanging' | 'carcass_block' | 'hide_frame' | 'meat_joints' | 'tallow_pot'
  | 'brick_stack' | 'clay_heap' | 'salt_heap' | 'log_pile' | 'timber_stack' | 'straw_bundles'
  // work pass (docs/WORK.md): garden beds by stage and crop, and the fresh results of crafts (assets/props/workProps.ts)
  | 'garden_bed' | 'bed_cabbage' | 'bed_onions' | 'bed_leeks' | 'bed_turnips' | 'veg_basket' | 'bread_board' | 'cheese_board'
  | 'cloth_bolts' | 'anvil_work' | 'dish_pot' | 'pot_rows' | 'leather_rail' | 'target_arrows'
  /** Owner's pass (Dec 2026): a berry bush by its stage (1 bare, 2 leaf, 3 spring, 4 summer, 5 autumn fruit). */
  | 'berry_bush'
  /** What lies for the taking, by its number: 1 windfall apples, 2 wild roots, 3 mushrooms, 4 hazelnuts. */
  | 'forage'
  /** Targeted visual upgrade (Dec 2026): road life and field edges, laid by render/vegetation/villageClutter.ts. */
  | 'milestone' | 'shrine' | 'fence_broken' | 'hedgerow' | 'field_wall'
  /** Ways under the ground (docs/INTERIORS.md §Below): a castle's dungeon stair, a sewer's outfall in a bank, its grating in a street. */
  | 'dungeon_head' | 'sewer_mouth' | 'sewer_grate'
  /** What a place is lit by after dark (sim/torches.ts; the flames are render/feedback/flames.ts). */
  | 'torch_post' | 'torch_wall' | 'torch_basket'
  /** Working world pass (docs/WORKSHOPS.md): what stands in the yards where people work, and what is left of a building that came down (assets/props/yardProps.ts). */
  | 'forge_hearth' | 'mould_bench' | 'quench_tub' | 'saw_horse' | 'hewn_beam' | 'cask_work' | 'wheel_work' | 'stone_banker' | 'hide_beam' | 'tan_vat'
  | 'dough_trough' | 'mash_tun' | 'chop_block' | 'potters_wheel' | 'work_bench' | 'candle_vat' | 'quintain' | 'rubble_heap' | 'charred_heap'
  /** A traveller's bed of bracken and boughs (sim/wilds/nights.ts). */
  | 'brush_bed' | 'mask_pole' | 'barricade' | 'pole_cage' | 'pole_cage_open' | 'pole_cage_gap' | 'captive_gear'
  /** A bench without a back, for either side of a table. */
  | 'form';

/** Shared colour palette so terrain, models and UI agree. Values are 0xRRGGBB. */
export interface Palette {
  ground: Record<GroundId, number>;
  water: { shallow: number; deep: number; foam: number };
  sky: { dayTop: number; dayHorizon: number; duskTop: number; duskHorizon: number; nightTop: number; nightHorizon: number };
  fog: { day: number; dusk: number; night: number };
  sun: { day: number; dusk: number; moon: number };
  ambient: { day: number; night: number };
  /** Season tints multiplied into foliage/grass. */
  foliage: { spring: number; summer: number; autumn: number; winter: number };
  thatch: number; daub: number; timber: number; stone: number; slate: number; roofTile: number;
  /** Clothing dye colours by rank tier 1..8 (index 0 unused). */
  dyes: number[][];
  skinTones: number[];
  hairColors: number[];
}

export interface CharacterLayer {
  /** Add to the scene once. */
  readonly object: THREE.Object3D;
  /** Called every frame with all visible characters (positions already interpolated). */
  update(items: readonly CharacterDrawItem[], dt: number, camera: THREE.Camera): void;
  /** Ray pick → character id or -1. */
  pick(raycaster: THREE.Raycaster): number;
  dispose(): void;
}

export interface AnimalLayer {
  readonly object: THREE.Object3D;
  update(items: readonly AnimalDrawItem[], dt: number, camera: THREE.Camera): void;
  pick(raycaster: THREE.Raycaster): number;
  dispose(): void;
}

export interface ProjectileLayer {
  readonly object: THREE.Object3D;
  update(items: readonly ProjectileDrawItem[], dt: number): void;
  dispose(): void;
}

export interface FxLayer {
  readonly object: THREE.Object3D;
  emit(events: readonly FxEvent[]): void;
  update(dt: number, camera: THREE.Camera): void;
  dispose(): void;
}

/** Per-frame environment the renderer pushes into shared material uniforms. */
export interface AssetEnvironment {
  /** Seconds since start (animation clock). */
  time: number;
  season: Season;
  /** 0..1 progress through the current season (for gradual tint changes). */
  seasonProgress: number;
  /** 0..1 snow lying on the ground and roofs. */
  snowCover: number;
  /** Wind vector (m/s) for vegetation sway, flags, smoke. */
  windX: number;
  windZ: number;
  /** 0..1 how much lamps/windows/torches glow (night, storms). */
  nightLight: number;
}

export interface AssetLibrary {
  readonly palette: Palette;
  /** Push time/season/wind/snow into shared uniforms; call once per frame before rendering. */
  setEnvironment(env: AssetEnvironment): void;
  /** Hero pass, realism: how finely people are shaded (low keeps the faceted look; medium and high round them out). */
  setDetail?(level: 'low' | 'medium' | 'high'): void;
  building(req: BuildingRequest): BuildingAsset;
  /** lod 0 = near (full), 1 = mid, 2 = far (billboard/impostor allowed). */
  vegetation(kind: ScatterKind, lod: 0 | 1 | 2): InstancedKit;
  /** stage 0 sprout … 3 ripe. One instance = one plant clump (~0.5 m). */
  crop(kind: CropKind, stage: 0 | 1 | 2 | 3): InstancedKit;
  /**
   * Valheim pass (optional): ground-cover plants the renderer lays densely round the camera (render/vegetation/groundCover.ts),
   * not world scatter. Each kit has its own material, so its distance fade (material.userData.lodFade) is its own.
   */
  groundCover?(kind: CoverKind): InstancedKit;
  /** `size` (1..8) grows piles (PILE_KINDS); 0/omitted = the ordinary look. */
  prop(kind: PropKind, seed?: number, size?: number): THREE.Object3D;
  /**
   * Instancing kits for a prop, one per material channel it uses (opaque, cloth, glow…), shared and cached.
   * `size` (1..8) grows piles — woodpile, sack_pile, stone_pile, logs, plank_pile; 0/omitted = the ordinary
   * look. Used by the renderer's world-props layer (SimView.worldProps). Optional (clarity pass).
   */
  propKits?(kind: PropKind, seed?: number, size?: number): readonly InstancedKit[];
  /** Village flags (additive): the pole of a form, or with `arms` its cloth in the space of the pole. */
  bannerKits?(form: BannerForm, arms?: Heraldry): readonly InstancedKit[];
  /**
   * Civilization pass (optional): the shared opaque and water materials, for geometry the renderer builds itself from the
   * asset kit (deposits on the ground, siege works) so it takes snow, the night and the fog like every asset. The opaque
   * material wants the `aSurf` attribute (MeshBuilder.toGeometry({ surf: true })).
   */
  sharedMaterials?(): { opaque: THREE.Material; opaqueDS: THREE.Material; water: THREE.Material; glow: THREE.Material };
  /** Every material its models can wear, so that their programs are compiled before play begins (render/warm.ts). */
  allMaterials?(): THREE.Material[];
  createCharacterLayer(): CharacterLayer;
  createAnimalLayer(): AnimalLayer;
  createProjectileLayer(): ProjectileLayer;
  createFxLayer(): FxLayer;
  /** Free all cached geometry and shared materials. */
  dispose?(): void;
}
