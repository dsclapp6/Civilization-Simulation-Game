// Optional GLB models (the targeted visual upgrade, deliverable 1): a cached GLTFLoader front, a material harmonizer that
// pulls any imported model into the game's look (sRGB nearest-neighbour textures, matte, faceted, shadow-casting), and
// skinned-safe instancing (SkeletonUtils.clone). Nothing here is required: every actor and item has a procedural model that
// draws on frame 0; a GLB only replaces it once it has loaded, and only when it is listed in public/models/manifest.json
// (so a missing file costs one small JSON fetch, not a 404 per model, and Vite's SPA fallback is never parsed as a model).
//
// Layout (all optional): public/models/characters/<role>.glb, public/models/animals/<species>.glb,
// public/models/weapons/<item>.glb; manifest.json lists the ones present: { "models": ["animals/horse.glb", ...] }.
//
// Headless (Vitest, workers, SSR): every loader call resolves null without touching fetch, document or WebGL.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedGlbAsset {
  /** Path under public/models (e.g. "animals/horse.glb"). */
  path: string;
  /** The loaded scene, harmonized; never added to the world itself (instances are clones). */
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  /** Authored height (bounding box, m) and the lowest point, for scaling and grounding. */
  height: number;
  minY: number;
}

export interface GlbInstance {
  root: THREE.Group;
  /** Present when the asset has animation clips. */
  mixer: THREE.AnimationMixer | null;
  clips: readonly THREE.AnimationClip[];
  asset: LoadedGlbAsset;
}

/** The game's material rules for imported meshes: matte, faceted, crisp-texelled, shadowed. */
export function harmonizeMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std) continue;
      for (const key of ['map', 'emissiveMap'] as const) {
        const tex = (std as unknown as Record<string, THREE.Texture | null | undefined>)[key];
        if (tex) {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestMipmapLinearFilter;
          tex.anisotropy = 1;
          tex.needsUpdate = true;
        }
      }
      for (const key of ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) {
        const tex = (std as unknown as Record<string, THREE.Texture | null | undefined>)[key];
        if (tex) { tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true; }
      }
      if (std.isMeshStandardMaterial) {
        std.roughness = Math.max(0.78, std.roughness ?? 1);
        std.metalness = Math.min(0.25, std.metalness ?? 0);
        std.flatShading = true;
        std.envMapIntensity = Math.min(std.envMapIntensity ?? 1, 0.6);
      }
      m.needsUpdate = true;
    }
  });
}

// ---------------------------------------------------------------------------------------------------------------- loading

/** Off in headless runs, or when a test / setting turns models off. */
let enabled = typeof window !== 'undefined' && typeof document !== 'undefined' && typeof fetch === 'function';
/** Turn GLB loading on or off (tests; a low-memory setting). Returns the previous state. */
export function setGlbEnabled(on: boolean): boolean { const was = enabled; enabled = on && typeof fetch === 'function'; return was; }

function modelsBase(): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  return `${env?.BASE_URL ?? './'}models/`;
}

let manifest: Promise<ReadonlySet<string>> | null = null;
/** The manifest once it has arrived (null before). */
let listed: ReadonlySet<string> | null = null;
/** The models present (public/models/manifest.json); empty when there is none or it does not parse. */
export function loadGlbManifest(): Promise<ReadonlySet<string>> {
  if (!enabled) return Promise.resolve(new Set());
  if (!manifest) {
    manifest = fetch(`${modelsBase()}manifest.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => {
        try {
          const j = JSON.parse(t) as { models?: unknown };
          return new Set(Array.isArray(j.models) ? j.models.filter((m): m is string => typeof m === 'string') : []);
        } catch { return new Set<string>(); }
      })
      .catch(() => new Set<string>())
      .then((s) => {
        listed = s;
        // every listed model is used somewhere: fetch them all now, so they are in before the world is drawn
        for (const p of s) void loadGlbAsset(p);
        return s;
      });
  }
  return manifest;
}

/** Load every model the manifest lists; resolves when all have arrived (or failed), after `timeoutMs` at most, at once headless. */
export function preloadGlbModels(timeoutMs = 8000): Promise<void> {
  if (!enabled) return Promise.resolve();
  const all = loadGlbManifest().then((list) => Promise.all([...list].map((p) => loadGlbAsset(p)))).then(() => undefined);
  return Promise.race([all, new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}

/** Are any models listed? (Starts fetching the manifest; false until it has arrived.) Layers skip all model work while false. */
export function glbAvailable(): boolean {
  if (!enabled) return loaded.size > 0;
  if (!manifest) void loadGlbManifest();
  return (listed !== null && listed.size > 0) || loaded.size > 0;
}

let loader: GLTFLoader | null = null;
const pending = new Map<string, Promise<LoadedGlbAsset | null>>();
const loaded = new Map<string, LoadedGlbAsset>();
let version = 0;
/** Bumps each time a model finishes loading (layers poll it to swap visuals once). */
export function glbVersion(): number { return version; }

/** Load (once, cached) a model under public/models; resolves null headless, when unlisted, or on any error. */
export function loadGlbAsset(relativePath: string): Promise<LoadedGlbAsset | null> {
  const hit = pending.get(relativePath);
  if (hit) return hit;
  if (!enabled) return Promise.resolve(null);
  const p = loadGlbManifest().then((list) => {
    if (!list.has(relativePath)) return null;
    loader ??= new GLTFLoader();
    return loader.loadAsync(`${modelsBase()}${relativePath}`).then((gltf) => registerGlbScene(relativePath, gltf.scene, gltf.animations ?? []));
  }).catch((e: unknown) => {
    console.warn(`[models] ${relativePath} did not load; the procedural model stays`, e);
    return null;
  });
  pending.set(relativePath, p);
  return p;
}

/** Register a scene built in memory as the model at a path (tests; a model made at run time). Harmonizes it like a loaded one. */
export function registerGlbScene(relativePath: string, scene: THREE.Group, animations: THREE.AnimationClip[] = []): LoadedGlbAsset {
  harmonizeMaterials(scene);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const asset: LoadedGlbAsset = {
    path: relativePath, scene, animations,
    height: Math.max(1e-3, box.max.y - box.min.y), minY: Number.isFinite(box.min.y) ? box.min.y : 0,
  };
  loaded.set(relativePath, asset);
  pending.set(relativePath, Promise.resolve(asset));
  version++;
  return asset;
}

/** The model if it has loaded; otherwise starts loading it (once) and returns null this frame. */
export function peekGlb(relativePath: string): LoadedGlbAsset | null {
  const a = loaded.get(relativePath);
  if (a) return a;
  if (enabled && listed?.has(relativePath) && !pending.has(relativePath)) void loadGlbAsset(relativePath);
  return null;
}

/** A skinned-safe clone of a loaded model, scaled to a height (m) and stood on y = 0. */
export function instantiateLoaded(asset: LoadedGlbAsset, targetHeight?: number): GlbInstance {
  const inner = cloneSkinned(asset.scene) as THREE.Object3D;
  const k = targetHeight && targetHeight > 0 ? targetHeight / asset.height : 1;
  inner.scale.multiplyScalar(k);
  inner.position.y -= asset.minY * k;
  const root = new THREE.Group();
  root.name = `glb:${asset.path}`;
  root.add(inner);
  const mixer = asset.animations.length > 0 ? new THREE.AnimationMixer(inner) : null;
  return { root, mixer, clips: asset.animations, asset };
}

/** Load and instance in one call (resolves null when the model is absent). */
export function instantiateGlb(relativePath: string, targetHeight?: number): Promise<GlbInstance | null> {
  return loadGlbAsset(relativePath).then((a) => (a ? instantiateLoaded(a, targetHeight) : null));
}

/** First clip whose name contains one of the words (case-insensitive), in the order given. */
export function findClip(clips: readonly THREE.AnimationClip[], ...words: string[]): THREE.AnimationClip | null {
  for (const w of words) {
    const lw = w.toLowerCase();
    const c = clips.find((cl) => cl.name.toLowerCase().includes(lw));
    if (c) return c;
  }
  return null;
}

/** Forget everything loaded (tests). */
export function resetGlbRegistry(): void {
  pending.clear(); loaded.clear(); manifest = null; listed = null; version++;
}
