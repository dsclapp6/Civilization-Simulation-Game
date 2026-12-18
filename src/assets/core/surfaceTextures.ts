// Photo surface detail (docs/VISUALS-REPORT.md): 24 photoscanned CC0 materials from Poly Haven (public/textures/surface,
// credits in public/textures/surface/CREDITS.md) packed into two texture arrays, one for colour and one for relief (normals).
// The art keeps its own colours: a layer only multiplies the authored colour by how much brighter or darker the photo is
// than its own average at that spot (and tilts the normal), so palettes, seasons, snow and the builder's tints still rule,
// and the photos add the grain of thatch, plaster, timber, stone, slate, tiles, grass, soil and rock.
//
// One shared set of uniforms (like BUILDING_FADE): the building, terrain, road, field, vegetation and character shaders all
// read SURFACE_TEX. Until the images are in (or when the quality setting turns them off) uSurfOn is 0 and nothing changes.
import * as THREE from 'three';

/** Layer indices in the texture arrays. */
export const SURF = {
  grass: 0, forest: 1, soil: 2, sand: 3, field: 4, rock: 5, snow: 6, cobble: 7, mud: 8, furrows: 9,
  thatch: 10, plaster: 11, timber: 12, planks: 13, stone: 14, brick: 15, slate: 16, tiles: 17,
  linen: 18, wool: 19, leather: 20, bark: 21, metal: 22, ashlar: 23,
} as const;
export type SurfKey = keyof typeof SURF;
export const SURF_COUNT = 24;

interface LayerDef {
  key: SurfKey;
  /** Real size of one tile of the photo (m), from Poly Haven's metadata. */
  metres: number;
  /** Mean linear colour of the colour map (for the brightness ratio). */
  mean: [number, number, number];
  /** Relative brightness spread of the photo (std / mean). */
  contrast: number;
  /** How much of the photo's brightness variation is applied (before the contrast normalisation). */
  albedo: number;
  /** Relief strength (0 = flat). */
  relief: number;
  /** How much of the photo's own hue variation comes through (0 = brightness only). */
  hue: number;
  /** Scale multiplier: >1 draws the photo bigger than life (reads better on the stylised models). */
  grow: number;
  /** Poly Haven asset id (for the credits). */
  id: string;
}

const L = (key: SurfKey, metres: number, mean: [number, number, number], contrast: number, albedo: number, relief: number, hue: number, grow: number, id: string): LayerDef =>
  ({ key, metres, mean, contrast, albedo, relief, hue, grow, id });

/** The layers in SURF order (values measured by the import script; albedo/relief/hue/grow tuned by eye). */
export const SURF_LAYERS: readonly LayerDef[] = [
  L('grass', 2.0, [0.2305, 0.1706, 0.0774], 0.391, 1.0, 0.9, 0.35, 1.3, 'leafy_grass'),
  L('forest', 2.0, [0.1488, 0.1256, 0.0644], 0.495, 1.0, 1.0, 0.45, 1.3, 'forrest_ground_01'),
  L('soil', 2.0, [0.1897, 0.1439, 0.0989], 0.473, 1.0, 1.0, 0.3, 1.4, 'rocky_trail'),
  L('sand', 15.0, [0.2117, 0.1619, 0.1021], 0.288, 0.9, 0.7, 0.2, 0.35, 'coast_sand_01'),
  L('field', 2.0, [0.0758, 0.0399, 0.0172], 0.39, 1.0, 1.0, 0.2, 1.4, 'farm_soil'),
  L('rock', 2.38, [0.1162, 0.0588, 0.0303], 0.246, 1.1, 1.1, 0.15, 2.4, 'rock_face'),
  L('snow', 2.0, [0.202, 0.2017, 0.2071], 0.117, 0.8, 0.8, 0.0, 1.6, 'snow_02'),
  L('cobble', 2.4, [0.2, 0.1863, 0.1518], 0.374, 1.0, 1.0, 0.2, 1.0, 'cobblestone_floor_001'),
  L('mud', 2.25, [0.06, 0.0224, 0.0091], 0.321, 1.0, 1.0, 0.15, 1.3, 'muddy_tracks'),
  L('furrows', 2.098, [0.094, 0.0635, 0.0296], 0.512, 1.0, 1.0, 0.15, 1.0, 'farm_furrows'),
  L('thatch', 0.54, [0.0696, 0.0632, 0.0542], 0.598, 1.0, 1.0, 0.0, 2.2, 'thatch_roof_angled'),
  L('plaster', 2.0, [0.1627, 0.0979, 0.043], 0.052, 1.0, 0.8, 0.0, 1.0, 'clay_plaster'),
  L('timber', 0.55, [0.0829, 0.0277, 0.0074], 0.291, 1.0, 0.9, 0.0, 1.6, 'wood_table_worn'),
  L('planks', 1.8, [0.114, 0.0704, 0.0422], 0.407, 1.0, 1.0, 0.0, 1.0, 'weathered_brown_planks'),
  L('stone', 2.5, [0.1302, 0.1084, 0.0736], 0.593, 1.0, 1.0, 0.1, 1.2, 'castle_wall_slates'),
  L('brick', 2.5, [0.1095, 0.051, 0.0263], 0.643, 1.0, 1.0, 0.1, 1.0, 'castle_brick_07'),
  L('slate', 3.0, [0.2111, 0.1811, 0.1402], 0.509, 1.0, 1.0, 0.0, 1.0, 'roof_slates_02'),
  L('tiles', 2.5, [0.2512, 0.0705, 0.0223], 0.581, 1.0, 1.0, 0.0, 1.0, 'clay_roof_tiles_02'),
  L('linen', 0.271, [0.2185, 0.3102, 0.4632], 0.26, 1.0, 0.9, 0.0, 3.4, 'rough_linen'),
  L('wool', 0.274, [0.5669, 0.1219, 0.0011], 0.092, 1.0, 0.7, 0.0, 2.0, 'caban'),
  L('leather', 0.4, [0.0712, 0.0235, 0.0048], 0.252, 1.0, 0.7, 0.0, 1.5, 'brown_leather'),
  L('bark', 1.0, [0.0821, 0.0677, 0.0418], 0.746, 1.0, 1.1, 0.0, 1.2, 'bark_brown_02'),
  L('metal', 2.0, [0.0855, 0.0637, 0.0461], 0.241, 0.8, 0.6, 0.0, 0.6, 'metal_plate_02'),
  L('ashlar', 3.0, [0.1415, 0.1164, 0.0723], 0.397, 1.0, 1.0, 0.1, 1.0, 'large_sandstone_blocks_01'),
];

/** Target brightness spread after normalisation: photos with more contrast than this are toned down to it. */
const TARGET_CONTRAST = 0.36;

function placeholder(): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
}

function layerParams(): { params: THREE.Vector4[]; mean: THREE.Vector4[] } {
  const params: THREE.Vector4[] = [], mean: THREE.Vector4[] = [];
  for (const d of SURF_LAYERS) {
    const lum = 0.2126 * d.mean[0] + 0.7152 * d.mean[1] + 0.0722 * d.mean[2];
    const norm = Math.min(1, TARGET_CONTRAST / Math.max(0.05, d.contrast));
    params.push(new THREE.Vector4(1 / (d.metres * d.grow), d.albedo * norm, d.relief, d.hue));
    mean.push(new THREE.Vector4(d.mean[0], d.mean[1], d.mean[2], 1 / Math.max(1e-4, lum)));
  }
  return { params, mean };
}

const lp = layerParams();

/** The shared uniforms (bind them into a shader with Object.assign(shader.uniforms, SURFACE_TEX)). */
export const SURFACE_TEX = {
  uSurfAlb: { value: placeholder() as THREE.DataArrayTexture },
  uSurfNor: { value: placeholder() as THREE.DataArrayTexture },
  /** 0 = off (not loaded, or turned off by the quality setting), 1 = on. */
  uSurfOn: { value: 0 },
  /** Per layer: x = 1 / tile size (m), y = colour strength, z = relief strength, w = hue. */
  uSurfParams: { value: lp.params },
  /** Per layer: mean linear colour (rgb) and 1 / its luminance (w). */
  uSurfMean: { value: lp.mean },
  /** Distance (m) over which the detail fades out (x..y). */
  uSurfFade: { value: new THREE.Vector2(70, 190) },
  /** Overall strength (quality / settings). */
  uSurfAmount: { value: 1 },
};

/** GLSL: uniforms and helpers. `surfColor` returns a multiplier (≈1 on average); `surfRelief` a tangent-space normal. */
export const GLSL_SURF_PARS = /* glsl */ `
uniform highp sampler2DArray uSurfAlb;
uniform highp sampler2DArray uSurfNor;
uniform float uSurfOn;
uniform vec4 uSurfParams[${SURF_COUNT}];
uniform vec4 uSurfMean[${SURF_COUNT}];
uniform vec2 uSurfFade;
uniform float uSurfAmount;
vec2 surfUV(int L, vec2 m) { return m * uSurfParams[L].x; }
vec3 surfColor(int L, vec2 uv) {
  vec4 P = uSurfParams[L];
  vec4 M = uSurfMean[L];
  vec3 t = texture(uSurfAlb, vec3(uv, float(L))).rgb;
  float l = dot(t, vec3(0.2126, 0.7152, 0.0722)) * M.w;
  vec3 r = mix(vec3(l), t / max(M.rgb, vec3(0.03)), P.w);
  return clamp(mix(vec3(1.0), r, P.y), 0.25, 2.2);
}
vec3 surfRelief(int L, vec2 uv) {
  vec2 n = texture(uSurfNor, vec3(uv, float(L))).xy * 2.0 - 1.0;
  n *= uSurfParams[L].z;
  return normalize(vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))));
}
float surfFadeAt(float dist) { return uSurfOn * uSurfAmount * (1.0 - smoothstep(uSurfFade.x, uSurfFade.y, dist)); }
`;

// ---------------------------------------------------------------------------------------------------------------------
// Loading

let loading: Promise<void> | null = null;
let loadedSize = 0;

/** Base URL of the images (Vite's base, so a build served from a sub-folder still finds them). */
function baseUrl(): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  return `${env?.BASE_URL ?? './'}textures/surface/`;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`surface texture ${url} failed to load`));
    img.src = url;
  });
}

let generation = 0;
type Pixels = { alb: Uint8Array; nor: Uint8Array };

async function surfacePixels(size: number): Promise<Pixels> {
  const base = baseUrl() + (size === 256 || size === 512 ? size + '/' : '');
  const urls = SURF_LAYERS.map(d => new URL(base + d.key, document.baseURI).href);
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    let worker: Worker | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<Pixels>((resolve, reject) => {
        worker = new Worker(new URL('./surfaces.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = e => e.data ? resolve(e.data) : reject(new Error('Image decode failed'));
        worker.onerror = worker.onmessageerror = reject;
        timeout = setTimeout(reject, 60000);
        worker.postMessage({ size, urls });
      });
    } catch (err) { console.warn('Using canvas texture decoder', err); }
    finally { clearTimeout(timeout); worker?.terminate(); }
  }
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const per = size * size;
  const alb = new Uint8Array(per * 4 * SURF_COUNT);
  const nor = new Uint8Array(per * 2 * SURF_COUNT);
  for (const [i, url] of urls.entries()) {
    const [a, n] = await Promise.all([loadImage(url + '_a.jpg'), loadImage(url + '_n.jpg')]);
    ctx.drawImage(a, 0, 0, size, size);
    alb.set(ctx.getImageData(0, 0, size, size).data, i * per * 4);
    ctx.drawImage(n, 0, 0, size, size);
    const nd = ctx.getImageData(0, 0, size, size).data;
    const o = i * per * 2;
    for (let p = 0; p < per; p++) { nor[o + p * 2] = nd[p * 4]; nor[o + p * 2 + 1] = nd[p * 4 + 1]; }
  }
  return { alb, nor };
}

/**
 * Load the photo layers at `size` px (256, 512 or 1024; 0 turns the detail off) and switch them on. Safe to call again:
 * a new size reloads, the same size does nothing. Browser only (needs Image and a 2D canvas).
 */
export function loadSurfaceTextures(renderer: THREE.WebGLRenderer, size: number): Promise<void> {
  if (size <= 0) { generation++; loadedSize = 0; SURFACE_TEX.uSurfOn.value = 0; return Promise.resolve(); }
  // inspection hook for the screenshot tools (toggle uSurfOn for before/after pairs)
  (globalThis as { __surfaceTex?: typeof SURFACE_TEX }).__surfaceTex = SURFACE_TEX;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return Promise.resolve();
  if (loading && loadedSize === size) return loading;
  const batch = ++generation;
  loadedSize = size;
  const aniso = Math.min(size === 256 ? 2 : size === 512 ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  loading = (async () => {
    SURFACE_TEX.uSurfFade.value.set(size === 256 ? 28 : 68, size === 256 ? 92 : 185);
    const { alb, nor } = await surfacePixels(size);
    if (batch !== generation) return;
    const ta = new THREE.DataArrayTexture(alb, size, size, SURF_COUNT);
    ta.format = THREE.RGBAFormat;
    ta.colorSpace = THREE.SRGBColorSpace;
    const tn = new THREE.DataArrayTexture(nor, size, size, SURF_COUNT);
    tn.format = THREE.RGFormat;
    for (const t of [ta, tn]) {
      t.type = THREE.UnsignedByteType;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = aniso;
      t.needsUpdate = true;
    }
    const oldA = SURFACE_TEX.uSurfAlb.value, oldN = SURFACE_TEX.uSurfNor.value;
    SURFACE_TEX.uSurfAlb.value = ta;
    SURFACE_TEX.uSurfNor.value = tn;
    SURFACE_TEX.uSurfOn.value = 1;
    oldA.dispose(); oldN.dispose();
  })().catch((e: unknown) => {
    if (batch !== generation) return;
    loadedSize = 0;
    // the game is whole without them: keep the plain colours
    console.warn('[millennia] surface textures unavailable:', e);
    SURFACE_TEX.uSurfOn.value = 0;
  });
  return loading;
}

/** Texture size for a quality level (0 = off). */
export function surfaceSizeFor(level: string): number {
  return level === 'low' ? 256 : level === 'high' ? 1024 : 512;
}
