// The wardrobe: painted outfit sheets (public/outfits) packed into one texture array for the crowd's single draw call, and the
// imported helmets' meshes. Two sheets ship: own (painted by tools/outfits, original) and imported (CC-BY-SA, see CREDITS.md
// there); each is a colour picture, a mask picture (red: takes the first dye, green: the second, blue: metal) and a list of
// layer names. Nothing here is required: until both pictures of a sheet are in, or headless, `wearLayer` knows no outfit and
// body.ts builds the plain garments it always has. docs/OUTFITS.md: the layout, the dyes, and how to add an outfit.
import * as THREE from 'three';
import { DYE_MEAN, WEAR_H, WEAR_W } from './layout';

/** An imported helmet: y up, facing +z, in its source's units (dress.ts HELMET_FIT puts it on a head). */
export interface HelmetModel { name: string; layer: number; position: ArrayLike<number>; uv: ArrayLike<number>; index: ArrayLike<number> }
export interface WardrobeSheet { width: number; height: number; columns: number; layers: string[]; helmets?: HelmetModel[] }

const SHEETS = ['own', 'imported'] as const;
const layers = new Map<string, number>();
const helmets = new Map<string, HelmetModel>();
let version = 0;

/** The outfit's number for the `wear` attribute (its texture layer + 1), or 0 when it is not there. */
export function wearLayer(name: string): number { return (layers.get(name) ?? -1) + 1; }
export function hasWear(name: string): boolean { return layers.has(name); }
export function helmetModel(name: string): HelmetModel | null { return helmets.get(name) ?? null; }
/** Are there any outfits to wear? */
export function wardrobeReady(): boolean { return layers.size > 0; }
/** Bumps when outfits arrive (anything that cached a built body can rebuild it). */
export function wardrobeVersion(): number { return version; }

/** Add a sheet's outfits after those already there (preloadWardrobe; tests call it with a sheet's json alone). Returns its first layer. */
export function registerSheet(sheet: WardrobeSheet): number {
  if (sheet.width !== WEAR_W || sheet.height !== WEAR_H) throw new Error(`outfit sheet is ${sheet.width} x ${sheet.height} per outfit, not ${WEAR_W} x ${WEAR_H}`);
  const first = layers.size;
  for (const [i, n] of sheet.layers.entries()) {
    if (layers.has(n)) throw new Error(`two outfits are called ${n}`);
    layers.set(n, first + i);
  }
  for (const h of sheet.helmets ?? []) helmets.set(h.name, { ...h, layer: first + h.layer });
  version++;
  return first;
}
export function resetWardrobe(): void { layers.clear(); helmets.clear(); loading = null; version++; }

function placeholder(): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, 1);
  t.needsUpdate = true;
  return t;
}
/** The crowd material's uniforms. */
export const WARDROBE_TEX = {
  uWearCol: { value: placeholder() as THREE.DataArrayTexture },
  uWearMask: { value: placeholder() as THREE.DataArrayTexture },
};

/** GLSL (vertex): unpacks the `wear` attribute (dress.ts packWear). */
export const GLSL_WEAR_VERT_PARS = /* glsl */`
attribute vec4 wear;
varying vec3 vWear;
varying vec4 vWearB;
`;
export const GLSL_WEAR_VERT = /* glsl */`
  float wearHi = floor( wear.z / 256.0 );
  float wearLayer = wear.z - wearHi * 256.0;
  vWear = vec3( wear.x / 32767.0, wear.y / 65535.0, wearLayer );
  // the second dye (RGB565, sRGB) and the baked shade, which the first dye already carries in the vertex colour
  vec3 wearDye = vec3( floor( wear.w / 2048.0 ) / 31.0, floor( mod( wear.w, 2048.0 ) / 32.0 ) / 63.0, mod( wear.w, 32.0 ) / 31.0 );
  vWearB = vec4( mix( wearDye / 12.92, pow( ( wearDye + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, wearDye ) ), wearHi / 255.0 );
`;
export const GLSL_WEAR_FRAG_PARS = /* glsl */`
uniform highp sampler2DArray uWearCol;
uniform highp sampler2DArray uWearMask;
varying vec3 vWear;
varying vec4 vWearB;
`;
/** GLSL (fragment, after the vertex colour): the picture, dyed. Leaves `wearMetal` (0..1) and `wearOn` for the shading. */
export const GLSL_WEAR_FRAG = /* glsl */`
float wearMetal = 0.0;
bool wearOn = vWear.z > 0.5;
vec3 wearAt = vec3( vWear.xy, floor( vWear.z + 0.5 ) - 1.0 );
vec3 wearTex = vec3( 0.0 );
if ( wearOn ) {
  wearTex = texture( uWearCol, wearAt ).rgb;
  vec3 wearM = texture( uWearMask, wearAt ).rgb;
  vec3 wearLit = wearTex * ${(1 / DYE_MEAN).toFixed(3)};
  vec3 wearC = wearTex * vWearB.a;
  wearC = mix( wearC, wearLit * diffuseColor.rgb, wearM.r );
  wearC = mix( wearC, wearLit * vWearB.rgb * vWearB.a, wearM.g );
  diffuseColor.rgb = min( wearC, vec3( 0.92 ) );
  wearMetal = wearM.b;
}
`;
/** GLSL (fragment, with the normals): the picture's light and dark as a shallow relief, up close. */
export const GLSL_WEAR_NORMAL = /* glsl */`
if ( wearOn ) {
  float wearNear = 1.0 - smoothstep( 5.0, 16.0, length( vViewPosition ) );
  if ( wearNear > 0.0 ) {
    const vec3 wearL = vec3( 0.2126, 0.7152, 0.0722 );
    float h0 = sqrt( dot( wearTex, wearL ) );
    float hx = sqrt( dot( texture( uWearCol, wearAt + vec3( ${(1 / WEAR_W).toFixed(6)}, 0.0, 0.0 ) ).rgb, wearL ) ) - h0;
    float hy = sqrt( dot( texture( uWearCol, wearAt + vec3( 0.0, ${(1 / WEAR_H).toFixed(6)}, 0.0 ) ).rgb, wearL ) ) - h0;
    vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition );
    vec2 ux = dFdx( vWear.xy ), uy = dFdy( vWear.xy );
    float wdet = ux.x * uy.y - ux.y * uy.x;
    vec3 wT = ( px * uy.y - py * ux.y ) * sign( wdet ), wB = ( py * ux.x - px * uy.x ) * sign( wdet );
    if ( abs( wdet ) > 1e-12 ) normal = normalize( normal - ( normalize( wT ) * hx + normalize( wB ) * hy ) * wearNear * mix( 0.55, 0.9, wearMetal ) );
  }
}
`;

function baseUrl(): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  return `${env?.BASE_URL ?? './'}outfits/`;
}

async function pixels(url: string): Promise<{ w: number; h: number; data: Uint8ClampedArray }> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return { w: canvas.width, h: canvas.height, data: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}

/** Cut a sheet's pictures out of its rows and columns into consecutive layers, from layer `first` of `out`. */
export function cutSheet(sheet: WardrobeSheet, px: { w: number; h: number; data: ArrayLike<number> & { subarray(a: number, b: number): ArrayLike<number> } }, out: Uint8Array, first: number): void {
  const { width: w, height: h, columns } = sheet;
  if (px.w < Math.min(columns, sheet.layers.length) * w || px.h < Math.ceil(sheet.layers.length / columns) * h) throw new Error('outfit sheet is smaller than its list');
  sheet.layers.forEach((_, i) => {
    const x0 = (i % columns) * w, y0 = Math.floor(i / columns) * h;
    for (let y = 0; y < h; y++) {
      const s = ((y0 + y) * px.w + x0) * 4;
      out.set(px.data.subarray(s, s + w * 4), ((first + i) * h + y) * w * 4);
    }
  });
}

function arrayTexture(data: Uint8Array, depth: number, srgb: boolean): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, WEAR_W, WEAR_H, depth);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; // round the body
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let loading: Promise<void> | null = null;
async function load(): Promise<void> {
  const got = await Promise.all(SHEETS.map(async (name) => {
    try {
      const r = await fetch(`${baseUrl()}${name}.json`, { cache: 'no-cache' });
      if (!r.ok) return null;
      const sheet = await r.json() as WardrobeSheet;
      const [colour, mask] = await Promise.all([pixels(`${baseUrl()}${name}_colour.png`), pixels(`${baseUrl()}${name}_mask.png`)]);
      return { sheet, colour, mask };
    } catch (e) {
      console.warn(`[outfits] the ${name} sheet did not load`, e);
      return null;
    }
  }));
  const list = got.filter((g) => g !== null);
  const depth = list.reduce((n, g) => n + g.sheet.layers.length, 0);
  if (depth === 0) return;
  const per = WEAR_W * WEAR_H * 4;
  const colour = new Uint8Array(per * depth), mask = new Uint8Array(per * depth);
  let first = 0;
  for (const g of list) { cutSheet(g.sheet, g.colour, colour, first); cutSheet(g.sheet, g.mask, mask, first); first += g.sheet.layers.length; }
  for (const g of list) registerSheet(g.sheet);
  WARDROBE_TEX.uWearCol.value.dispose(); WARDROBE_TEX.uWearMask.value.dispose();
  WARDROBE_TEX.uWearCol.value = arrayTexture(colour, depth, true);
  WARDROBE_TEX.uWearMask.value = arrayTexture(mask, depth, false);
}

/** Load the outfits (once); resolves when they are in, have failed, or after `timeoutMs`. At once headless. */
export function preloadWardrobe(timeoutMs = 8000): Promise<void> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof fetch !== 'function') return Promise.resolve();
  loading ??= load().catch((e: unknown) => { console.warn('[outfits] the plain clothes stay', e); });
  return Promise.race([loading, new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}
