// Millennia render engine: draws a SimView each frame on top of the static WorldModel using the
// asset library. Owns the scene, camera rig, terrain streaming, water, sky/atmosphere, weather,
// vegetation, buildings, fields, dynamic layers, map view and post-processing.
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { clamp, smoothstep } from '../core/math';
import { DAYS_PER_SEASON } from '../core/time';
import type { CharacterDrawItem, AnimalDrawItem, BannerView, TorchView, BuildingView, FortView, PloughingView, SiegeWorkDrawItem, PortraitSpec, SimView, StripView, SwimmerView, ViewMode, WorldMarker, WorldPropView } from '../core/view';
import type { AssetLibrary } from '../assets/types';
import type { WorldModel } from '../world/types';
import { GpuTimer, Pacing, startScale } from './pacing';
import { QUALITY, type QualitySettings } from './quality';
import type { BuildGhost, CameraMode, InteriorsView, GameRenderer, GroundPoint, HoverTarget, OrderMark, OverviewView, PickResult, QualityLevel, RenderStats, RendererOptions } from './types';
import { computeAtmosphere, createAtmosphereState, gradePixelLook, PIXEL_LIGHT, type AtmosphereState } from './sky/atmosphere';
import { atmoUniforms, installAtmospherePatch } from './sky/atmospherePatch';
import { Sky } from './sky/sky';
import { Lighting } from './sky/lighting';
import { reachBelow } from './camera/belowReach';
import { CameraRig } from './camera/cameraRig';
import { FirstPerson, type EyeLayer } from './firstPerson';
import { TerrainSystem } from './terrain/terrainSystem';
import { WaterSystem } from './water/waterSystem';
import { VegetationSystem, coverRadius } from './vegetation/vegetationSystem';
import { BuildingSystem } from './buildings';
import { FieldSystem } from './fields';
import { RoadSystem } from './roads';
import { DynamicLayers } from './dynamicLayers';
import { Precipitation } from './weather/precipitation';
import { buildMapBase, buildMapOverlay } from './map/mapOverlay';
import { MapLabels } from './map/mapLabels';
import { PostFx } from './post/postFx';
import { createPortrait, type Portrait } from './portrait';
import { SkyEnvironment } from './sky/skyEnvironment';
import { loadSurfaceTextures, surfaceSizeFor, type SurfaceLook } from '../assets/core/surfaceTextures';
import { WorldPropsLayer } from './feedback/worldProps';
import { VillageFlags } from './vegetation/villageFlags';
import { BeaconLayer } from './feedback/beacons';
import { TrailLayer } from './feedback/trail';
import { Flames } from './feedback/flames';
import { INDOOR_LIGHTS } from '../assets/core/materials';
import { FloaterLayer } from './feedback/floaters';
import { LevelBadges } from './feedback/badges';
import { FishLayer } from './water/fish';
import { BirdLayer } from './birds';
import { Nameplates } from './feedback/nameplates';
import { HoverLayer } from './feedback/hover';
import { QuestMarks } from './feedback/marks';
import { GhostLayer } from './feedback/ghost';
import { BuildAreaOverlay } from './feedback/buildArea';
import { OrderMarkLayer } from './feedback/orderMarks';
import { DepositSystem } from './deposits';
import { SiegeLayer } from './siege';
import { FallsLayer } from './falls';
import { InteriorLayer } from './interior';
import { warmPrograms } from './warm';

export type { CameraMode, GameRenderer, GroundPoint, HoverTarget, PickResult, QualityLevel, RenderStats, RendererOptions } from './types';

const NO_PROPS: readonly WorldPropView[] = [];
const NO_BANNERS: readonly BannerView[] = [];
const NO_TORCHES: readonly TorchView[] = [];
const NO_MARKERS: readonly WorldMarker[] = [];
const NO_FORTS: readonly FortView[] = [];
const NO_WORKS: readonly SiegeWorkDrawItem[] = [];
const NO_PLOUGHS: PloughingView = { gear: [], fronts: [] };
const NO_FALLS: readonly import('../core/view').FallView[] = [];

/** Work that is done to the ground: the first-person view tips down to it while it runs (camera/cameraRig.ts setWorkLook). */
const GROUND_WORK = new Set<string>(['work_dig', 'work_hoe', 'work_sow', 'work_sickle', 'work_scythe']);
const AIM_ANIMS = new Set<string>(['draw_bow', 'aim_bow', 'shoot_bow', 'aim_crossbow', 'shoot_crossbow', 'reload_crossbow']);
const VIEW_TO_CAMERA: Record<ViewMode, CameraMode> = { street: 'follow', map: 'map', travel: 'map', cinematic: 'cinematic' };

export function createRenderer(container: HTMLElement, world: WorldModel, assets: AssetLibrary, opts: RendererOptions = {}): GameRenderer {
  installAtmospherePatch();
  let quality: QualitySettings = QUALITY[opts.quality ?? 'medium'];
  /** Pixel textures (and their warm grade) or the photo detail. */
  let look: SurfaceLook = opts.look ?? 'photo';
  const palette = assets.palette;

  const renderer = new THREE.WebGLRenderer({
    // (the world is drawn into its own multisampled target, post/postFx.ts: the canvas only receives it)
    antialias: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
    stencil: false,
  });
  const pacing = new Pacing();
  const timer = opts.profile || opts.adaptive ? new GpuTimer(renderer.getContext() as WebGL2RenderingContext) : null;
  let adaptive = !!opts.adaptive;
  let displayFps = 0;
  let shadowAge = Infinity;
  let streamFrame = 0;
  const shadowPosition = new THREE.Vector3();
  const shadowRotation = new THREE.Quaternion();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  renderer.setClearColor(0x000000, 1);
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);
  // surface detail (assets/core/surfaceTextures.ts): pixel tiles at once, or photos that stream in (plain colours until then)
  void loadSurfaceTextures(renderer, surfaceSizeFor(quality.level), look);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.style.position = 'absolute';
  labelRenderer.domElement.style.left = '0';
  labelRenderer.domElement.style.top = '0';
  labelRenderer.domElement.style.pointerEvents = 'none';
  container.appendChild(labelRenderer.domElement);
  let showLabels = opts.labels !== false;

  const scene = new THREE.Scene();
  scene.name = 'world';
  const fog = new THREE.FogExp2(0xc8dcea, 1 / 16000);
  scene.fog = fog;

  const heightAt = (x: number, z: number) => world.heightAt(clamp(x, 0, world.size), clamp(z, 0, world.size));
  /** The player is under the ground (docs/INTERIORS.md §Below): the country, its sky and its light are not drawn. */
  let under = false;
  const landAt = (x: number, z: number) => (under ? -900 : heightAt(x, z));
  // permanent snow sits on the upper part of the world's highest range, whatever its scale
  let maxHeight = 0;
  for (let i = 0; i < world.macro.height.length; i++) maxHeight = Math.max(maxHeight, world.macro.height[i]);
  const snowLineBase = Math.max(500, maxHeight * 0.74);

  // ---- systems ----
  // the sea material comes from the water system, which needs the terrain's coverage mask
  const bootSea = new THREE.MeshBasicMaterial();
  const terrain = new TerrainSystem(world, palette, bootSea, terrainSettings(quality));
  const water = new WaterSystem(world, palette, terrain.mask);
  const fish = new FishLayer();
  scene.add(fish.root);
  const birds = new BirdLayer();
  scene.add(birds.root);
  water.shared.uPixel.value = look === 'pixel' ? 1 : 0;
  terrain.seaMaterial = water.seaMaterial;
  bootSea.dispose();
  const vegetation = new VegetationSystem(world, assets, vegSettings(quality));
  const buildings = new BuildingSystem(world, assets, { detailDistance: quality.buildingDetail, drawBudget: quality.buildingDrawBudget });
  const roads = new RoadSystem(world, palette, quality.roadRadius);
  roads.weather = { uSnowCover: terrain.uniforms.uSnowCover, uWetness: terrain.uniforms.uWetness };
  // builder mode's land tint lives in the ground shaders (terrain, strips, roads share the uniforms)
  const buildArea = new BuildAreaOverlay(terrain.uniforms);
  roads.build = terrain.uniforms;
  const fields = new FieldSystem(world, assets, terrain.uniforms, { stripDistance: quality.stripDistance, cropRadius: quality.cropRadius, cropMax: quality.cropMax, cropTris: quality.cropTris });
  const dynamic = new DynamicLayers(assets, landAt);
  dynamic.setPixelLook(look === 'pixel');
  // clarity & feedback: results of work, where to go, gains, who is who, what the cursor is on
  const worldProps = new WorldPropsLayer(assets, heightAt);
  const flags = new VillageFlags(assets, heightAt);
  const beacons = new BeaconLayer(heightAt, true);
  const trail = new TrailLayer(heightAt);
  const flames = new Flames(assets, heightAt);
  const floaters = new FloaterLayer();
  const interiors = new InteriorLayer(assets, buildings);
  let interiorView: (() => InteriorsView | null) | null = null;
  const plates = new Nameplates(true);
  const badges = new LevelBadges();
  // civilization pass: quest marks over people, the builder's ghost, orders on the ground
  const marks = new QuestMarks();
  const ghost = new GhostLayer(world, assets, heightAt);
  const orders = new OrderMarkLayer(heightAt);
  const deposits = new DepositSystem(world, assets, heightAt);
  const siege = new SiegeLayer(assets);
  const falls = new FallsLayer(assets, heightAt);
  let lastBuildings: readonly BuildingView[] = [];
  let lastStrips: readonly StripView[] = [];
  const hover = new HoverLayer({
    world, heightAt,
    building: (id) => lastBuildings.find((b) => b.id === id) ?? null,
    strip: (id) => lastStrips.find((s) => s.id === id) ?? null,
    prop: (id) => worldProps.find(id),
  });
  let hoverKey = '';
  let hoverStripsVer = -1;
  // nameplates are DOM overlays (never depth-tested): hide those of people behind houses
  plates.occluded = (from, to) => buildings.occludes(from, to);
  badges.occluded = plates.occluded;
  marks.occluded = (from, to) => buildings.occludes(from, to);
  const precip = new Precipitation(quality.rainDrops, quality.snowFlakes);
  const overlayTex = buildMapOverlay(world);
  const mapBaseTex = buildMapBase(world, palette);
  terrain.uniforms.uOverlay.value = overlayTex;
  terrain.uniforms.uMapBase.value = mapBaseTex;
  const mapLabels = new MapLabels(world);
  const overlayScene = new THREE.Scene();
  overlayScene.add(plates.scene, badges.scene, beacons.labelScene, mapLabels.scene);
  let showingMap = false;

  const rig = new CameraRig(1, {
    heightAt: landAt,
    worldSize: world.size,
    raycastBuildings: (ray, maxDist, pad) => {
      if (!under) return buildings.raycast(ray, maxDist, pad)?.distance ?? null;
      const r = interiorView?.()?.rooms.find((q) => q.at);
      return r?.at ? reachBelow(r.plan, r.at, ray.origin, ray.direction, maxDist) : null;
    },
    closeWalls: () => under,
    insideBuilding: () => under || buildings.isInside(), // J2: outside, the boom may pass a wall (it fades, assets/core/seeThrough.ts)
  });
  rig.autoMapZoom = opts.autoMapZoom !== false;
  const camera = rig.camera;
  const sky = new Sky(38000);
  const lighting = new Lighting(scene);
  lighting.configure(quality.shadows, quality.shadowMapSize, quality.shadowRadius);
  // sky reflections for the physically based materials (sky/skyEnvironment.ts); off on the low preset
  const skyEnv = new SkyEnvironment(renderer, scene);
  skyEnv.setEnabled(quality.level !== 'low');
  // the pixel look keeps its shade deep: dimmer sky reflections on buildings and people
  const envStrength = (l: SurfaceLook): number => (l === 'pixel' ? 0.22 : 0.45);
  skyEnv.strength = envStrength(look);
  // debug handle for tuning the pixel look's light live (like __surfaceTex and __skyEnv)
  (globalThis as { __pixelLight?: typeof PIXEL_LIGHT }).__pixelLight = PIXEL_LIGHT;
  // and one for pricing the layers of the picture one by one (docs/BROWSER-ENGINE.md §Frame budget)
  (globalThis as { __world?: unknown }).__world = { scene, renderer, post: () => post };

  scene.add(sky.stars, sky.dome, terrain.root, water.root, roads.root, vegetation.root, buildings.root, fields.root, dynamic.root,
    falls.root, worldProps.root, flags.root, flames.root, flames.posts, hover.root, beacons.root, trail.mesh, precip.rain, precip.snow, marks.root, ghost.root, orders.root, deposits.root, siege.root, interiors.root);

  /** All that is above ground. */
  const country: THREE.Object3D[] = [flames.posts, sky.stars, sky.dome, terrain.root, water.root, roads.root, vegetation.root, buildings.root, fields.root, worldProps.root, flags.root, precip.rain, precip.snow, deposits.root, siege.root];

  let post: PostFx | null = null;
  const atmo = createAtmosphereState();
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const focusVec = new THREE.Vector3();
  const fpv = new FirstPerson();
  const wind = new THREE.Vector2();
  const tmpColor = new THREE.Color();
  const sunFogOut = new THREE.Color();
  const cloudOff = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let time = 0;
  let wetness = 0;
  let lastViewMode: ViewMode | null = null;
  let fpsAvg = 60;
  let frameMsAvg = 0;
  let genMs = 0;
  let terrainMs = 0;
  let feedbackMs = 0;
  let floaterMs = 0;
  let labelMs = 0;
  let lastChars: readonly CharacterDrawItem[] = [];
  let lastAnimals: readonly AnimalDrawItem[] = [];
  let width = 1, height = 1;
  let disposed = false;
  let warmed = false;

  function terrainSettings(q: QualitySettings) {
    return { maxLevel: q.terrainMaxLevel, splitFactor: q.terrainSplit, drawDistance: q.terrainDistance, cacheNodes: q.terrainCacheNodes, roadRibbons: true };
  }
  function vegSettings(q: QualitySettings) {
    return { near: q.vegNear, mid: q.vegMid, far: q.vegFar, grass: q.vegGrass, maxPerKind: q.vegMaxPerKind, kindTris: q.vegKindTris };
  }

  /** Pixels of the world's picture per CSS pixel. */
  let worldRatio = 1;
  const restart = (): void => pacing.reset(startScale(width, height, Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, quality.pixelRatioCap), quality.level));
  function applyPixelRatio(): void {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const native = Math.min(dpr, quality.pixelRatioCap);
    const pr = opts.pixelRatio ?? native;
    if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
    const scale = !post || opts.pixelRatio !== undefined ? 1 : adaptive ? pacing.scale : quality.pixelRatioScale;
    worldRatio = pr * scale;
    post?.setSize(width, height, pr, scale);
  }

  function resize(): void {
    width = Math.max(1, container.clientWidth || window.innerWidth);
    height = Math.max(1, container.clientHeight || window.innerHeight);
    restart();
    shadowAge = Infinity;
    renderer.setSize(width, height, true);
    labelRenderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    applyPixelRatio();
  }

  function setQuality(q: QualityLevel): void {
    quality = QUALITY[q];
    restart();
    shadowAge = Infinity;
    void loadSurfaceTextures(renderer, surfaceSizeFor(quality.level), look);
    assets.setDetail?.(quality.level);
    lighting.configure(quality.shadows, quality.shadowMapSize, quality.shadowRadius);
    skyEnv.setEnabled(quality.level !== 'low');
    terrain.configure(terrainSettings(quality));
    vegetation.configure(vegSettings(quality));
    buildings.configure({ detailDistance: quality.buildingDetail, drawBudget: quality.buildingDrawBudget });
    fields.configure({ stripDistance: quality.stripDistance, cropRadius: quality.cropRadius, cropMax: quality.cropMax, cropTris: quality.cropTris });
    roads.radius = quality.roadRadius;
    const ps = { samples: quality.samples, bloom: quality.bloom, sharpen: quality.sharpen };
    if (post) post.configure(ps);
    else {
      // a context that cannot make the targets draws straight to the screen instead
      try { post = new PostFx(renderer, scene, camera, ps); } catch (e) { console.warn('Post effects are off: ', e); post = null; }
    }
    applyPixelRatio();
  }

  function focusFor(view: SimView): THREE.Vector3 {
    const p = view.player();
    if (p && p.alive) return focusVec.set(p.x, p.y, p.z);
    const f = view.focus();
    return focusVec.set(f.x, Math.max(0, heightAt(f.x, f.z)), f.z);
  }

  function frame(view: SimView, dt: number, budgetScale: number, draw = true): void {
    const t0 = performance.now();
    dt = clamp(dt, 0, 0.25);
    time += dt;
    const clock = view.clock();
    const weather = view.weather();
    const seasonProgress = clamp((clock.dayOfSeason - 1 + clock.dayFraction) / DAYS_PER_SEASON, 0, 1);
    computeAtmosphere({
      dayFraction: clock.dayFraction, season: clock.season, seasonProgress, absDay: clock.absDay,
      cloud: weather.cloud, rain: weather.rain, snow: weather.snow, fog: weather.fog,
    }, palette, atmo);
    gradePixelLook(atmo, look === 'pixel' ? 1 : 0.6);
    // down in a dungeon: no sun, no sky, no weather; what light there is comes from the torches and the braziers
    const down = !!interiorView?.()?.rooms.some((r) => r.at);
    if (down !== under) {
      under = down;
      if (!under) for (const o of country) o.visible = true;
      rig.cut();
    }
    if (under) darken(atmo);
    // under the water: a green dusk that closes in after a few metres
    const swimmer = view.player()?.water ?? null;
    rig.water = swimmer;
    if (swimmer?.under) drown(atmo);

    // camera
    const vm = view.mode();
    if (vm !== lastViewMode) {
      // the sim's view mode drives the camera, except an explicitly posed free camera (dev, cut-scenes)
      if (rig.overviewOn) rig.setOverviewReturn(VIEW_TO_CAMERA[vm]);
      else if ((lastViewMode !== null || vm !== 'street') && rig.mode !== 'free') rig.setMode(VIEW_TO_CAMERA[vm], lastViewMode === null ? 0 : 1.4);
      lastViewMode = vm;
    }
    // aiming a bow or crossbow: over-the-shoulder camera (the reticle must not sit on the head)
    {
      const pl = view.player();
      let aiming = false, held = 0, ground = false;
      if (pl && pl.alive && vm === 'street') {
        for (const c of view.characters()) if (c.id === pl.personId) { aiming = AIM_ANIMS.has(c.anim); held = c.anim === 'draw_bow' ? c.animTime : 1; ground = GROUND_WORK.has(c.anim); break; }
      }
      rig.setAim(aiming, held);
      rig.setWorkLook(ground); // J2: first person looks down at ground work (dig, hoe, sow, reap)
    }
    fpv.update(rig, dynamic.characters as EyeLayer, view.player(), vm === 'street');
    rig.update(dt, focusFor(view));
    const mapBlend = rig.mapBlend();
    const above = rig.heightAboveGround();

    // fog + atmosphere uniforms (display space unless post-processing renders in linear HDR)
    const linearOut = !!post;
    fog.color.copy(atmo.fogColor);
    fog.density = atmo.fogDensity * (1 - 0.8 * mapBlend);
    const sf = atmoUniforms.atmoSunFog.value;
    if (linearOut) sunFogOut.copy(atmo.sunFog);
    else atmo.sunFog.getRGB(sunFogOut, THREE.SRGBColorSpace);
    sf[0] = sunFogOut.r; sf[1] = sunFogOut.g; sf[2] = sunFogOut.b;
    const sd = atmoUniforms.atmoSunDir.value;
    sd[0] = atmo.sunDir.x; sd[1] = atmo.sunDir.y; sd[2] = atmo.sunDir.z;
    const ap = atmoUniforms.atmoParams.value;
    const groundBelow = Math.max(0, heightAt(camera.position.x, camera.position.z));
    ap[0] = atmo.mistDensity * (1 - mapBlend);
    ap[1] = 1 / atmo.mistFalloff;
    ap[2] = groundBelow - 6;
    ap[3] = atmo.sunFogExponent;
    sky.cloudOffsetMetres(cloudOff);
    const ag = atmoUniforms.atmoGrade.value;
    // the lift is display-space (fog runs after tone mapping); post-processing renders linear HDR
    const gt = atmo.gradeTint;
    ag[0] = atmo.gradeDesat;
    ag[1] = linearOut ? Math.pow(gt.r, 2.2) : gt.r;
    ag[2] = linearOut ? Math.pow(gt.g, 2.2) : gt.g;
    ag[3] = linearOut ? Math.pow(gt.b, 2.2) : gt.b;
    const ac = atmoUniforms.atmoCloud.value;
    ac[0] = atmo.cloudCover; ac[1] = cloudOff.x; ac[2] = cloudOff.y; ac[3] = atmo.cloudShadow;

    // lights
    const shadowsOn = quality.shadows && above < 600;
    lighting.update(atmo, shadowsOn);
    skyEnv.update(atmo, dt);
    // first person: a tighter shadow slice (J2) so your own shadow has a readable head
    // Cache the complete map between updates. Never move its projection without refreshing it.
    shadowAge = shadowsOn ? shadowAge + dt : Infinity;
    if (quality.shadows && !under) {
      const changed = shadowPosition.distanceToSquared(camera.position) > 0.04 ||
        1 - Math.abs(shadowRotation.dot(camera.quaternion)) > 0.00015;
      const refresh = !lighting.sun.shadow.map || (lighting.sun.shadow.autoUpdate &&
        // (thirty times a second is enough for what walks and sways: the map stays true to the world between, only its frame lags the view)
        (!draw || dt === 0 || (quality.level === 'high' && changed) || shadowAge >= 1 / 32));
      lighting.sun.shadow.autoUpdate = refresh;
      if (refresh) {
        lighting.fitShadow(camera, atmo.lightDir, rig.inFirstPerson ? Math.min(quality.shadowDistance, 45) : quality.shadowDistance);
        shadowPosition.copy(camera.position);
        shadowRotation.copy(camera.quaternion);
        shadowAge = draw ? 0 : Infinity;
      }
    }
    renderer.toneMappingExposure = atmo.exposure;
    wind.set(weather.windX, weather.windZ);
    const fogOut = tmpColor;
    if (linearOut) fogOut.copy(atmo.fogColor); else atmo.fogColor.getRGB(fogOut, THREE.SRGBColorSpace);
    sky.update(atmo, camera, time, clock.absDay, wind, fogOut, sunFogOut, dt, worldRatio);

    // terrain shading uniforms
    const season = clock.season;
    const next = ((season + 1) % 4) as 0 | 1 | 2 | 3;
    const fol = palette.foliage;
    const seasonHex = [fol.spring, fol.summer, fol.autumn, fol.winter];
    const tint = terrain.uniforms.uGrassTint.value.setHex(seasonHex[season]).lerp(tmpColor.setHex(seasonHex[next]), smoothstep(0.6, 1, seasonProgress));
    const lum = tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722;
    tint.multiplyScalar(1 / Math.max(1e-3, lum));
    // golden hour: open ground turns honey-gold instead of staying a dark green
    const goldenAmt = atmo.dusk * (1 - atmo.night) * (1 - atmo.overcast);
    if (goldenAmt > 0.001) tint.lerp(tmpColor.setRGB(1.75, 1.3, 0.5).multiplyScalar(1.12), goldenAmt * 0.85);
    terrain.uniforms.uGrassTintStrength.value = 0.38 + 0.4 * goldenAmt;
    terrain.uniforms.uSnowCover.value = weather.snowCover;
    const targetWet = clamp(weather.rain * 1.3, 0, 1);
    wetness += (targetWet - wetness) * (1 - Math.exp(-dt * (targetWet > wetness ? 0.25 : 0.04)));
    terrain.uniforms.uWetness.value = wetness;
    terrain.uniforms.uOverlayStrength.value = mapBlend * 0.92;
    terrain.uniforms.uSnowLine.value = snowLineBase * [0.86, 1.0, 0.9, 0.66][season];
    // canopy colour follows the seasonal foliage tint (darker: crowns are partly in shadow)
    terrain.uniforms.uCanopy.value.setHex(seasonHex[season]).lerp(tmpColor.setHex(seasonHex[next]), smoothstep(0.6, 1, seasonProgress)).multiplyScalar(0.42);
    terrain.uniforms.uCanopyDist.value = quality.vegFar;
    terrain.uniforms.uTurf.value = coverRadius({ grass: quality.vegGrass });

    assets.setEnvironment({
      time, season: clock.season, seasonProgress, snowCover: weather.snowCover,
      windX: weather.windX, windZ: weather.windZ, nightLight: atmo.nightLight,
    });

    // culling frustum
    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen);

    // streaming (time-sliced)
    const budget = (opts.generationBudgetMs ?? quality.generationBudgetMs) * budgetScale;
    // One deadline. Rotate a small minimum slice so cold tiles cannot starve roads or buildings.
    const streamStart = performance.now();
    const deadline = streamStart + budget;
    const turn = streamFrame++ % 4;
    const slice = (id: number) => Math.max(deadline - performance.now(), budgetScale > 1 ? budget * 0.2 : turn === id ? 0.45 : 0);
    terrainMs = terrain.update(camera, frustum, budget * 0.60);
    vegetation.update(camera, slice(0));
    vegetation.setFelled(view.felledVersion(), view.felled());
    // angle of one screen pixel, so thin water ribbons can fade before they alias
    const pixelAngle = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, height * worldRatio);
    water.update(atmo, time, weather.rain, mapBlend, pixelAngle, camera.position);
    roads.update(camera, slice(1));
    buildings.nightLight = atmo.nightLight * (1 - mapBlend);
    buildings.hour = clock.dayFraction * 24;
    lastBuildings = view.buildings();
    vegetation.setBuildings(lastBuildings, view.buildingsVersion());
    buildings.setForts(view.forts?.() ?? NO_FORTS, view.fortsVersion?.() ?? 0);
    const bfx = buildings.update(lastBuildings, view.buildingsVersion(), camera, time, dt, slice(2), budgetScale > 1);
    deposits.update(camera, lastBuildings, view.buildingsVersion(), time, atmo.day * (1 - atmo.overcast * 0.7), mapBlend < 0.9);
    // insides of buildings and the leaves of their doors (docs/INTERIORS.md)
    for (const p of INDOOR_LIGHTS.pos.value) p.w = 0;
    interiors.update(mapBlend < 0.5 ? (interiorView?.() ?? null) : null, camera, focusFor(view), dt, atmo.day * (1 - atmo.overcast * 0.5));
    // (the camera rig, src/render/camera, is the first-person builder's: inside a building the boom passes through its walls —
    // BuildingSystem.setInteriorFocus — and the cut-away keeps the room in view; a first-person eye sees the room whole)
    lastStrips = view.strips();
    const sv = view.stripsVersion();
    fields.update(lastStrips, sv, camera, slice(3), dt);
    const ploughs = view.ploughing?.() ?? NO_PLOUGHS;
    fields.setFronts(ploughs.fronts, dt);
    genMs = performance.now() - streamStart;

    // dynamic content
    const chars = view.characters();
    const animals = view.animals();
    lastChars = chars;
    lastAnimals = animals;
    const streetView = mapBlend < 0.98;
    dynamic.root.visible = streetView;
    siege.root.visible = streetView;
    const works = streetView ? view.siegeWorks?.() ?? NO_WORKS : NO_WORKS;
    const sfx = siege.update(streetView && ploughs.gear.length ? [...works, ...ploughs.gear] : works, dt);
    falls.root.visible = streetView;
    const ffx = falls.update(streetView ? view.falls?.() ?? NO_FALLS : NO_FALLS, camera, dt);
    dynamic.hideOwnRing = rig.inFirstPerson;
    dynamic.update(streetView ? chars : [], streetView ? animals : [], view.projectiles(), view.drainFx(), sfx.length || ffx.length ? [...bfx, ...sfx, ...ffx] : bfx, camera, dt);

    // results of work, beacons, floating gains, nameplates, hover outline
    const tf = performance.now();
    worldProps.root.visible = streetView;
    flags.root.visible = streetView;
    beacons.root.visible = streetView && !under;
    hover.root.visible = streetView;
    for (const k of view.drainKnocks?.() ?? []) worldProps.knock(k);
    worldProps.update(view.worldProps?.() ?? NO_PROPS, view.worldPropsVersion?.() ?? 0, dt);
    if (streetView) flags.update(view.banners?.() ?? NO_BANNERS, view.bannersVersion?.() ?? 0, weather.windX, weather.windZ, dt);
    flames.root.visible = streetView; flames.posts.visible = streetView && !under;
    if (streetView) flames.update({
      torches: view.torches?.() ?? NO_TORCHES, torchesVersion: view.torchesVersion?.() ?? 0, props: view.worldProps?.() ?? NO_PROPS, propsVersion: view.worldPropsVersion?.() ?? 0,
      chars, shots: view.projectiles(), night: atmo.nightLight, focus: focusFor(view), dt, under, indoor: interiors.flames,
    });
    const pl = view.player();
    beacons.update(view.worldMarkers?.() ?? NO_MARKERS, camera, pl && pl.alive ? pl : null, dt, height, streetView && mapBlend < 0.5 && !under);
    trail.update(view.lead?.() ?? null, dt, streetView && mapBlend < 0.3 && !under, atmo.day);
    const tfl = performance.now();
    const fl = view.drainFloaters?.();
    if (fl && fl.length && streetView) floaters.spawn(fl, camera);
    floaters.update(dt, camera, height);
    floaterMs = performance.now() - tfl;
    plates.update(streetView ? chars : [], camera, width, height, showLabels && mapBlend < 0.3);
    const swimmers = streetView ? view.swimmers?.() ?? [] : [];
    fish.update(swimmers, dt);
    birds.update(streetView ? view.flyers?.() ?? [] : [], dt);
    for (const f of swimmers) if (f.badge) badgeItem.set(f);
    badges.update(streetView ? (swimmers.some((f) => f.badge) ? [...chars, badgeItem.item] : chars) : [], camera, view.player()?.level ?? 1, showLabels && mapBlend < 0.3 && view.player()?.drawn !== false);
    marks.root.visible = streetView;
    marks.update(streetView ? chars : [], camera, height, dt, streetView && mapBlend < 0.6);
    ghost.update(dt);
    orders.update(dt, camera, height);
    buildArea.update(dt);
    if (hoverKey && sv !== hoverStripsVer) { hoverStripsVer = sv; hover.refresh(); }
    feedbackMs = performance.now() - tf;
    // (none falls under a roof)
    const roofed = under || buildings.isInside() ? 0 : 1;
    precip.update(camera, dt, time, swimmer?.under ? 0 : weather.rain * roofed, swimmer?.under ? 0 : weather.snow * roofed, weather.windX, weather.windZ, 0.25 + 0.75 * atmo.day, worldRatio * height / 1080, above);
    if (showLabels && mapBlend > 0.02) {
      if (!showingMap) overlayScene.add(mapLabels.scene);
      mapLabels.update(camera.position.y, heightAt, view.mapMarkers(), mapBlend);
      showingMap = true;
    } else if (showingMap) {
      mapLabels.update(camera.position.y, heightAt, [], 0);
      overlayScene.remove(mapLabels.scene);
      showingMap = false;
    }

    if (under) for (const o of country) o.visible = false;

    // draw
    if (!draw) return;
    renderer.info.reset();
    if (post) {
      post.occluders = !under && mapBlend < 0.5;
      post.update(atmo.dusk, atmo.night);
      post.render();
    } else {
      renderer.render(scene, camera);
    }
    // floating texts over everything, untouched by fog, bloom or tone mapping
    if (floaters.active > 0) {
      renderer.autoClear = false;
      renderer.render(floaters.scene, camera);
      renderer.autoClear = true;
    }
    if (showLabels) { const tl = performance.now(); labelRenderer.render(overlayScene, camera); labelMs = performance.now() - tl; }

    const ms = performance.now() - t0;
    frameMsAvg = frameMsAvg * 0.9 + ms * 0.1;
    if (dt > 0) fpsAvg = fpsAvg * 0.92 + (1 / dt) * 0.08;
  }

  function screenRay(x: number, y: number): THREE.Ray {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray;
  }

  function groundHit(ray: THREE.Ray, maxDist = 30000): { point: THREE.Vector3; distance: number } | null {
    const f = (t: number) => {
      const x = ray.origin.x + ray.direction.x * t, z = ray.origin.z + ray.direction.z * t;
      return ray.origin.y + ray.direction.y * t - Math.max(heightAt(x, z), 0);
    };
    let t0 = 0, f0 = f(0);
    if (f0 < 0) return null;
    let t = 0.5;
    while (t < maxDist) {
      const ft = f(t);
      if (ft <= 0) {
        let a = t0, b = t;
        for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
        const tm = (a + b) / 2;
        return { point: ray.at(tm, new THREE.Vector3()), distance: tm };
      }
      t0 = t; f0 = ft;
      t += Math.max(0.5, t * 0.02);
    }
    void f0;
    return null;
  }

  resize();
  setQuality(quality.level);
  const onResize = () => resize();
  const onVisibility = () => {
    pacing.reset(pacing.scale);
    displayFps = 0;
    shadowAge = Infinity;
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);

  let portraitRig: Portrait | null = null;
  const api: GameRenderer = {
    domElement: renderer.domElement,
    portrait(canvas: HTMLCanvasElement, spec: PortraitSpec): boolean {
      if (disposed) return false;
      const src = lastChars.find((c) => c.id === spec.person);
      if (!src) return false;
      portraitRig ??= createPortrait(renderer, assets);
      const look = { ...src.look, clothing: { ...src.look.clothing, ...(spec.clothing ?? {}) }, armour: spec.armour ?? src.look.armour, helmet: spec.helmet ?? src.look.helmet };
      if (look.helmet !== 'none' && look.clothing.headwear !== 'crown' && look.clothing.headwear !== 'circlet') look.clothing.headwear = 'none';
      const item: CharacterDrawItem = {
        id: -77, x: 0, y: 0, z: 0, yaw: spec.yaw, look, lookVersion: 0, mainHand: spec.mainHand, offHand: spec.offHand, back: spec.back,
        backShield: spec.backShield, sheathed: spec.sheathed, gearTier: spec.gearTier, carry: 'none', anim: spec.anim, animTime: spec.animTime ?? 0.4,
        moveSpeed: 0, highlight: 0, aimPitch: spec.aimPitch, animVariant: spec.animVariant, fightStance: spec.fightStance,
      };
      return portraitRig.draw(canvas, item, spec, scene.environment, renderer.toneMappingExposure);
    },
    setLabels(enabled) {
      showLabels = enabled;
      labelRenderer.domElement.hidden = !enabled;
    },
    observeFrame(ms, enabled) {
      if (disposed || opts.pixelRatio !== undefined) return;
      if (ms > 0) displayFps = displayFps ? displayFps * 0.9 + 100 / ms : 1000 / ms;
      if (adaptive !== enabled) {
        adaptive = enabled;
        restart();
        applyPixelRatio();
      } else if (adaptive && pacing.sample(ms, 60, timer?.ms)) applyPixelRatio();
    },
    render(view: SimView, dt: number): void {
      if (disposed) return;
      timer?.begin();
      try { frame(view, dt, 1); } finally { timer?.end(); }
    },
    setCameraMode(mode: CameraMode): void { rig.setMode(mode); },
    getCameraMode(): CameraMode { return rig.reportedMode; },
    orbit(dYaw: number, dPitch: number): void { rig.orbit(dYaw, dPitch); },
    zoom(steps: number): void { rig.zoom(steps); },
    pan(dx: number, dy: number): void { rig.pan(dx, dy, height); },
    moveFree(f: number, r: number, u: number, dt: number, fast?: boolean): void { rig.moveFree(f, r, u, dt, fast); },
    getCameraYaw(): number { return rig.getYaw(); },
    setViewDistance(d: number): void { rig.setViewDistance(d); },
    getViewDistance(): number { return rig.getViewDistance(); },
    inFirstPerson(): boolean { return rig.inFirstPerson; },
    setHeadBob(on: boolean): void { rig.bobbing = on; },
    setCameraPose(position: GroundPoint, lookAt: GroundPoint, transitionSeconds = 0): void { rig.setPose(position, lookAt, transitionSeconds); },
    focusMap(x: number, z: number, altitude?: number): void { rig.focusMap(x, z, altitude); },
    getCamera(): THREE.PerspectiveCamera { return camera; },
    debugBreakdown() {
      const draw = () => {
        renderer.info.reset();
        if (post) post.render(); else renderer.render(scene, camera);
        return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      };
      const all = draw();
      const out: Record<string, { calls: number; triangles: number }> = { total: all };
      const groups: [string, THREE.Object3D][] = [
        ['terrain', terrain.root], ['water', water.root], ['roads', roads.root], ['vegetation', vegetation.root],
        ['buildings', buildings.root], ['fields', fields.root], ['dynamic', dynamic.root], ['sky', sky.dome],
        ['props', worldProps.root], ['flags', flags.root], ['flames', flames.root], ['beacons', beacons.root], ['hover', hover.root], ['marks', marks.root], ['ghost', ghost.root], ['orders', orders.root], ['deposits', deposits.root], ['siege', siege.root],
      ];
      for (const [name, obj] of groups) {
        const was = obj.visible;
        obj.visible = false;
        const r = draw();
        obj.visible = was;
        out[name] = { calls: all.calls - r.calls, triangles: all.triangles - r.triangles };
      }
      draw();
      return out;
    },
    screenToGround(x: number, y: number): GroundPoint | null {
      const hit = groundHit(screenRay(x, y));
      return hit ? { x: hit.point.x, y: hit.point.y, z: hit.point.z } : null;
    },
    pick(x: number, y: number): PickResult {
      const ray = screenRay(x, y);
      const ground = groundHit(ray);
      const bHit = buildings.raycast(ray, ground ? ground.distance : 3000);
      const limit = Math.min(bHit ? bHit.distance : Infinity, ground ? ground.distance + 1 : Infinity);
      const cid = dynamic.characters.pick(raycaster);
      if (cid >= 0) {
        const c = lastChars.find((it) => it.id === cid);
        const d = c ? ray.origin.distanceTo(new THREE.Vector3(c.x, c.y + 1, c.z)) : 0;
        if (d <= limit + 1) return { type: 'character', id: cid, point: c ? { x: c.x, y: c.y, z: c.z } : undefined };
      }
      const aid = dynamic.animals.pick(raycaster);
      if (aid >= 0) {
        const a = lastAnimals.find((it) => it.id === aid);
        const d = a ? ray.origin.distanceTo(new THREE.Vector3(a.x, a.y + 0.5, a.z)) : 0;
        if (d <= limit + 1) return { type: 'animal', id: aid, point: a ? { x: a.x, y: a.y, z: a.z } : undefined };
      }
      if (bHit && (!ground || bHit.distance <= ground.distance)) {
        const p = ray.at(bHit.distance, new THREE.Vector3());
        return { type: 'building', id: bHit.id, point: { x: p.x, y: p.y, z: p.z } };
      }
      if (ground) return { type: 'ground', point: { x: ground.point.x, y: ground.point.y, z: ground.point.z } };
      return { type: 'none' };
    },
    setHover(target: HoverTarget | null): void {
      const key = target ? `${target.kind}:${target.id ?? ''}` : '';
      if (key === hoverKey) return;
      hoverKey = key;
      const id = target?.id ?? -1;
      dynamic.hoverPerson = target?.kind === 'person' ? id : -1;
      dynamic.hoverAnimal = target?.kind === 'animal' ? id : -1;
      plates.focusId = target?.kind === 'person' ? id : -1;
      hover.set(target && target.kind !== 'person' && target.kind !== 'animal' ? target : null);
    },
    setGhost(g: BuildGhost | null): void { ghost.set(g); },
    setBuildArea(area: ReadonlyArray<ReadonlyArray<{ x: number; z: number }>> | null): void { buildArea.set(area); },
    setOverview(v: OverviewView | null): void { rig.setOverview(v); },
    setOrderMarks(m: readonly OrderMark[] | null): void { orders.set(m); },
    setInteriors(view): void { interiorView = view; },
    yardThings: () => vegetation.clutter.laid,
    cutHedge: (x, z) => vegetation.clutter.cutHedge(x, z),
    setQuality,
    getQuality(): QualityLevel { return quality.level; },
    setLook(l: SurfaceLook): void {
      if (l === look) return;
      look = l;
      skyEnv.strength = envStrength(look);
      dynamic.setPixelLook(look === 'pixel');
      water.shared.uPixel.value = look === 'pixel' ? 1 : 0;
      void loadSurfaceTextures(renderer, surfaceSizeFor(quality.level), look);
    },
    resize,
    settle(view: SimView, maxMs = 20000): void {
      const t0 = performance.now();
      // finish camera transitions, let the follow camera converge, then stream everything the
      // final view needs, without drawing
      frame(view, 0, 1, false);
      rig.skipTransition();
      for (let i = 0; i < 4; i++) frame(view, 0.25, 1, false);
      for (let i = 0; i < 3; i++) {
        terrain.settle(camera, frustum, Math.max(100, maxMs - (performance.now() - t0)));
        vegetation.settle(camera, Math.max(100, maxMs - (performance.now() - t0)));
        frame(view, 0, 40, false);
        fields.settle(camera);
        if (terrain.pending === 0 || performance.now() - t0 > maxMs) break;
      }
      for (let i = 0; i < 4; i++) frame(view, 0, 40, false);
      // bodies are built a few per frame in play; build them all now
      dynamic.warm(view.characters(), view.animals(), camera, 60);
      // a few seconds of animation so chimney smoke, mill wheels and flags have settled in
      for (let i = 0; i < 30; i++) frame(view, 0.1, 1, false);
      if (!warmed) {
        // every surface's program, before the first frame anyone sees (what is hidden now may come round the next corner)
        warmed = true;
        warmPrograms(renderer, scene, camera, post?.worldTarget ?? null, assets.allMaterials?.() ?? [], () => frame(view, 1 / 60, 1));
      }
    },
    dispose(): void {
      portraitRig?.dispose();
      if (disposed) return;
      disposed = true;
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      interiors.dispose();
      post?.dispose();
      terrain.dispose();
      water.dispose();
      vegetation.dispose();
      buildings.dispose();
      fields.dispose();
      roads.dispose();
      dynamic.dispose();
      worldProps.dispose();
      flames.dispose();
      flags.dispose();
      beacons.dispose();
      trail.dispose();
      floaters.dispose();
      plates.dispose();
      badges.dispose();
      fish.dispose();
      birds.dispose();
      hover.dispose();
      marks.dispose();
      ghost.dispose();
      orders.dispose();
      deposits.dispose();
      siege.dispose();
      falls.dispose();
      buildArea.dispose();
      precip.dispose();
      mapLabels.dispose();
      overlayTex.dispose();
      mapBaseTex.dispose();
      sky.dispose();
      lighting.dispose();
      skyEnv.dispose();
      scene.clear();
      timer?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labelRenderer.domElement.remove();
    },
    stats(): RenderStats {
      return {
        fps: displayFps || fpsAvg,
        pixels: post ? [post.world[0], post.world[1]] : [renderer.domElement.width, renderer.domElement.height],
        renderScale: post ? post.world[0] / Math.max(1, post.screen[0]) : 1,
        gpuMs: timer?.ms,
        frameMs: frameMsAvg,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        chunks: terrain.drawn,
        chunksCached: terrain.cached,
        chunksPending: terrain.pending,
        chunkBuildMs: terrain.avgBuildMs,
        chunkBuildMaxMs: terrain.maxBuildMs,
        generationMs: genMs,
        terrainGenMs: terrainMs,
        vegetationInstances: vegetation.instances,
        vegetationChunks: vegetation.loadedChunks,
        buildings: buildings.count,
        buildingsDetailed: buildings.detailedCount,
        cropInstances: fields.cropInstances,
        cameraMode: rig.reportedMode,
        quality: quality.level,
        worldProps: worldProps.count,
        beacons: beacons.drawn,
        floaters: floaters.active,
        nameplates: plates.shown,
        questMarks: marks.drawn,
        workingStrips: fields.workingStrips,
        feedbackMs,
        labelMs,
        floaterMs,
      };
    },
  };
  return api;
}

/** One of the big fish, as the level badges want it (they are made for people). */
const badgeItem = {
  item: { id: -77, x: 0, y: 0, z: 0, anim: 'swim', highlight: 0, look: { height: 0.5 }, badge: undefined } as unknown as CharacterDrawItem,
  set(f: SwimmerView): void { const i = this.item; i.x = f.x; i.y = f.y; i.z = f.z; i.badge = f.badge; },
};

function drown(a: AtmosphereState): void {
  const day = Math.max(0.12, a.day);
  a.fogColor.setRGB(0.035 * day, 0.16 * day, 0.17 * day);
  a.skyTop.setRGB(0.1 * day, 0.34 * day, 0.34 * day); a.skyHorizon.copy(a.fogColor);
  a.fogDensity = 0.075;
  a.sunFog.setRGB(0, 0, 0);
  a.mistDensity = 0;
  a.lightIntensity *= 0.55;
  a.hemiSky.setRGB(0.42, 0.7, 0.68); a.hemiGround.setRGB(0.16, 0.26, 0.24);
}

/** The air of a place under the ground: black beyond the reach of its fires, a little cold light so that a way can be found. */
function darken(a: AtmosphereState): void {
  a.fogColor.setRGB(0.004, 0.005, 0.006);
  a.fogDensity = 0.03;
  a.sunFog.setRGB(0, 0, 0);
  a.mistDensity = 0;
  a.cloudShadow = 0;
  a.lightIntensity = 0;
  a.hemiSky.setRGB(0.5, 0.55, 0.62);
  a.hemiGround.setRGB(0.34, 0.3, 0.26);
  a.hemiIntensity = 1.05;
  a.fillIntensity = 0;
  a.exposure = 1.1;
  a.nightLight = 1;
}
