// A running game: the simulation with its gameplay modules installed in the ARCHITECTURE §4b order, the
// asset library and the renderer. `buildSession` is the one place that knows how the pieces plug together;
// `dispose` lets the app go back to the menu and start another run.
import * as THREE from 'three';
import { installAgents } from '../agents';
import type { ZoneApi } from '../agents/types';
import { createAssetLibrary, type MillenniaAssetLibrary } from '../assets/library';
import { wrapAngle } from '../core/math';
import { installPlayer } from '../player';
import { InteriorMode } from './interior';
import { solidThings } from './solids';
import { SeatMode } from './seats';
import { CampaignMode, planAttack } from './campaign';
import { GotoMode } from './goto';
import type { HoverMark, PickPort, PickRay } from '../player/types';
import { createRenderer } from '../render/renderer';
import type { GameRenderer } from '../render/types';
import type { UiRequest } from '../sim/actions';
import { installEconomy } from '../sim/economy';
import type { Simulation } from '../sim/sim';
import { installSocial } from '../sim/social';
import { installCombat } from '../combat';
import { installPolitics } from '../sim/politics';
import { installMilitary } from '../sim/military';
import { installAdvancement } from '../sim/advancement';
import { installObjectives } from '../sim/objectives';
import { installConstruction } from '../sim/construction';
import { installRealm } from '../sim/realm';
import { installTerritory } from '../sim/territory';
import { installLaw } from '../sim/law';
import { installRaids } from '../sim/raids';
import { installImports } from '../sim/imports';
import { installHero } from '../sim/hero';
import { installConquestLore } from '../sim/military/spoils';
import { installStanding } from '../sim/standing';
import { installWilds } from '../sim/wilds';
import { installMishaps } from '../sim/mishaps';
import type { CampaignApi, GameServices, QualitySetting, UiRendererControls } from '../ui/types';
import { wrapWithDevZone } from './devZone';
import { MockObjectives } from '../ui/dev/mockObjectives';
import { preloadWardrobe } from '../assets/characters/outfit/wardrobe';
import { preloadGlbModels } from '../assets/glbRegistry';

/** Where the time of getting a run on screen went (ms). */
export interface LoadTimings { assets: number; renderer: number; modules: number; settle: number }

export interface Session {
  readonly loadMs: LoadTimings;
  readonly sim: Simulation;
  readonly services: GameServices;
  readonly renderer: GameRenderer;
  readonly assets: MillenniaAssetLibrary;
  readonly controls: UiRendererControls;
  /** Interiors in the world: doors, insides, "Go inside" (docs/INTERIORS.md). */
  readonly interior: InteriorMode;
  readonly seats?: SeatMode;
  /** Riding with the host: march, camp, storm. */
  readonly campaign: CampaignMode;
  dispose(): void;
}

export interface SessionOptions {
  container: HTMLElement;
  quality: QualitySetting;
  adaptive?: boolean;
  profile?: boolean;
  labels: boolean;
  /** Surface detail: the pixel tiles or the photos (Settings → Pixel textures). */
  look?: 'photo' | 'pixel';
  /** Keep the drawing buffer so screenshots of the canvas work. */
  preserveDrawingBuffer: boolean;
  /** Stand-in villagers and a horse (`?devzone=1`). */
  devZone: boolean;
  /** The UI's stand-in for the objectives module (`?fakeobjectives=1`): a tutorial chain with real places, for looking at the HUD. */
  fakeObjectives?: boolean;
  /** `ui` events of the simulation (panels the game asks for) go here. */
  forwardUi(req: UiRequest): void;
  /** Loading screen progress; the promise lets the browser paint between the heavy steps. */
  progress(fraction: number, label: string): Promise<void>;
}

export async function buildSession(sim: Simulation, o: SessionOptions): Promise<Session> {
  await o.progress(0.5, 'Gathering the folk…');
  // the outfits (public/outfits) and the imported models (public/models): in before the first village, prop and herd is built, so nothing swaps in later
  await Promise.all([preloadGlbModels(), preloadWardrobe()]);
  const t0 = performance.now();
  const assets = createAssetLibrary();
  const t1 = performance.now();
  const renderer = createRenderer(o.container, sim.world, assets, {
    autoMapZoom: false, // the wheel only moves the camera: the map is M
    quality: o.quality, adaptive: o.adaptive, profile: o.profile, labels: o.labels, look: o.look, preserveDrawingBuffer: o.preserveDrawingBuffer,
  });
  const t2 = performance.now();

  // modules, in the order of ARCHITECTURE §4b
  const social = installSocial(sim);
  const economy = installEconomy(sim, { social });
  const zoneImpl = installAgents(sim, { economy, social });
  let zone: ZoneApi = zoneImpl;
  if (o.devZone) zone = wrapWithDevZone(sim, zone);
  const player = installPlayer(sim, { zone, economy, social, cameraMode: () => renderer.getCameraMode(), pick: makePickPort(renderer) });
  // spread each game hour's calendar work over frames so an hour boundary never stalls one frame
  sim.hookBudgetMs = 2;
  // wave 3: they find each other through sim.services (sim/wave3.ts)
  const w3 = { economy, social, zone, player };
  installPolitics(sim, w3);
  installMilitary(sim, w3);
  installCombat(sim, w3);
  installAdvancement(sim, w3);
  // clarity pass: what to do now, markers, day summaries
  const objectives = o.fakeObjectives ? new MockObjectives(sim, zone) : installObjectives(sim, w3);
  // civilization pass (docs/CIV.md): land and trespass, building, ruling
  const territory = installTerritory(sim, w3);
  const construction = installConstruction(sim, w3);
  // the places are building: watchtowers, wells, cottages, at every stage (docs/WORKSHOPS.md)
  const tc = performance.now();
  construction.seedCommon?.(10);
  if (performance.now() - tc > 400) console.info(`town works took ${Math.round(performance.now() - tc)} ms to begin`);
  const realm = installRealm(sim, w3);
  const law = installLaw(sim, w3);
  // overhaul: people carried off by raiders and getting them back; goods and folk sent for from afar
  installRaids(sim, w3);
  installImports(sim, w3);
  // the camera looks where the character faces: at the start, and after taking over someone else
  const alignCamera = (): void => {
    const b = player.body();
    if (b) renderer.orbit(wrapAngle(b.yaw - renderer.getCameraYaw()), 0);
  };
  alignCamera();
  renderer.zoom(-1.5); // a little closer than the rig's default boom
  const offs: Array<() => void> = [
    sim.events.on('ui', (req) => o.forwardUi(req)),
    sim.events.on('playerSwitched', alignCamera),
  ];

  const t3 = performance.now();
  await o.progress(0.7, 'Preparing the land…');
  const t4 = performance.now();
  renderer.settle(sim.view, 25000);
  const t5 = performance.now();
  await o.progress(0.95, 'Almost there…');

  // interiors in the world (docs/INTERIORS.md): the plans for the navigation, the insides and door leaves for the renderer,
  // the verbs of doors and "Go inside" / "Leave" for the player
  const interior = new InteriorMode(sim, renderer, player, zoneImpl);
  offs.push(sim.actions.register(interior.provider()), () => interior.dispose());
  offs.push(solidThings(sim, renderer, zoneImpl));
  const seats = new SeatMode(sim, player, zoneImpl, economy);
  offs.push(sim.actions.register(seats.provider()));

  const campaign = new CampaignMode(sim, zone, player);
  offs.push(sim.actions.register(campaign.provider()));
  campaign.placed = alignCamera;
  const campaignApi: CampaignApi = {
    phase: () => campaign.phase,
    army: () => campaign.army,
    target: () => campaign.target,
    plan: (target, rideAs) => planAttack(sim, campaign, sim.state.run.playerId, target, rideAs ? { rideAs } : {}),
    stormNow: () => campaign.stormEarly(),
    rideWith: (army) => campaign.rideWith(army),
    retreat: () => campaign.retreat(),
    fallBack: () => campaign.fallBack(),
  };
  // hero pass (docs/HERO.md): the one hero's levels, gear, skills, tasks and sites; his lord's conquests march through planAttack
  const hero = installHero(sim, w3, {
    march: (lord, target) => planAttack(sim, campaign, lord, target),
    // the story's last act: the hero's own house marches under his banner (docs/STORY.md)
    inField: () => campaign.phase !== null,
    rideWith: (army) => campaign.rideWith(army),
    riding: () => (campaign.phase !== null ? campaign.army : 0),
    marchOwn: (lord, target, size) => planAttack(sim, campaign, lord, target, { armyTo: size }),
  });
  // owner's pass (Dec 2026): what each place thinks of the player, and the open country: berries, game, travellers, gate tolls
  const standing = installStanding(sim, { mounted: () => player.mounted?.() ?? false });
  const wilds = installWilds(sim, w3, standing);
  wilds.hush(() => campaign.phase !== null || player.travel() !== null);
  offs.push(() => { wilds.dispose(); standing.dispose(); });
  // working world pass: what gives way and falls, fires fought, people hurt and helped (docs/WORKSHOPS.md)
  const mishaps = installMishaps(sim, w3);
  offs.push(() => mishaps.dispose());
  // a fallen place's know-how passes to its conqueror (sim/military/spoils.ts)
  const lore = installConquestLore(sim);
  offs.push(() => lore.dispose());
  offs.push(() => hero.dispose());
  // H1: "Go to…" — travel within your lands by skipping the walk (src/app/goto.ts); "Go there now" also on a building's wheel
  const gotoMode = new GotoMode({ sim, player, zone, campaignPhase: () => campaign.phase, economy, social });
  offs.push(sim.actions.register(gotoMode.provider()), () => gotoMode.dispose());
  const services: GameServices = { sim, economy, social, zone, player, objectives, territory, construction, realm, law, campaign: campaignApi, goto: gotoMode.api() };
  return {
    interior, seats, campaign,
    loadMs: { assets: t1 - t0, renderer: t2 - t1, modules: t3 - t2, settle: t5 - t4 },
    sim, services, renderer, assets, controls: makeControls(renderer),
    dispose() {
      for (const off of offs) off();
      offs.length = 0;
      renderer.dispose();
      assets.dispose();
    },
  };
}

/**
 * The renderer as the pointer sees it (src/player/pointer.ts): what is under a screen position, the camera ray
 * through it, and — when the renderer can — an outline for a building, strip or tree the mouse is over.
 */
export function makePickPort(renderer: GameRenderer): PickPort {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ray: PickRay = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };
  return {
    pick: (x, y) => renderer.pick(x, y),
    ray(x, y) {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, renderer.getCamera());
      const r = raycaster.ray;
      ray.x = r.origin.x; ray.y = r.origin.y; ray.z = r.origin.z;
      ray.dx = r.direction.x; ray.dy = r.direction.y; ray.dz = r.direction.z;
      return ray;
    },
    // the renderer's outline API is optional (`GameRenderer.setHover`); a TargetRef-shaped mark goes through as it is
    setHover: renderer.setHover ? (mark: HoverMark | null) => renderer.setHover?.(mark) : undefined,
  };
}

/** What the UI may do with the camera and the screen (map panel, settings). */
export function makeControls(renderer: GameRenderer): UiRendererControls {
  const v = new THREE.Vector3();
  return {
    setQuality: (q) => renderer.setQuality(q),
    setCameraMode: (mode) => renderer.setCameraMode(mode),
    cameraYaw: () => renderer.getCameraYaw(),
    cameraMode: () => renderer.getCameraMode(),
    setCameraPose: (position, lookAt, seconds) => renderer.setCameraPose(position, lookAt, seconds ?? 0),
    focusMap: (x, z, altitude) => renderer.focusMap(x, z, altitude),
    project(x, y, z) {
      const cam = renderer.getCamera();
      v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
      if (v.z >= -cam.near) return null; // behind the camera
      v.applyMatrix4(cam.projectionMatrix);
      const el = renderer.domElement;
      const px = (v.x * 0.5 + 0.5) * el.clientWidth, py = (-v.y * 0.5 + 0.5) * el.clientHeight;
      return Number.isFinite(px) && Number.isFinite(py) ? { x: px, y: py } : null;
    },
    screenToGround(x, y) {
      const g = renderer.screenToGround(x, y);
      return g ? { x: g.x, z: g.z } : null;
    },
    // civilization pass, wave B: what builder mode and the tactical view drive (absent on renderers without them)
    setGhost: (g) => renderer.setGhost?.(g),
    setBuildArea: (a) => renderer.setBuildArea?.(a),
    setOverview: (o) => renderer.setOverview?.(o),
    setOrderMarks: (m) => renderer.setOrderMarks?.(m),
    orbit: (dy, dp) => renderer.orbit(dy, dp),
    zoom: (n) => renderer.zoom(n),
    pan: (dx, dy) => renderer.pan(dx, dy),
    pick: (x, y) => renderer.pick(x, y),
    portrait: (canvas, spec) => renderer.portrait?.(canvas, spec) ?? false,
  };
}
