// Shared materials and the shader patches that make them react to the environment
// (snow, seasonal grass tint, wind, night glow). One instance of each material is shared
// by every asset; per-frame state lives in SharedUniforms, pushed by AssetLibrary.setEnvironment.
import { GLSL_SEE, GLSL_SEE_PARS, seeUniforms } from './seeThrough';
import { GLSL_SURF_PARS, SURF, SURFACE_TEX } from './surfaceTextures';
import { grassAtlas, leafAtlas } from './leafAtlas';
import { GLSL_MASONRY_FRAG, GLSL_MASONRY_PARS } from './masonry';

/** Leaf cards' alpha test (the targeted visual upgrade): texels of the leaf atlas below this are holes between leaves. */
export const LEAF_ALPHA_TEST = 0.45;
import * as THREE from 'three';

export interface SharedUniforms {
  uTime: { value: number };
  /** Normalised world wind direction (x, z). */
  uWindDir: { value: THREE.Vector2 };
  /** Wind strength factor (≈0.15 calm … 1.5 gale). */
  uWindAmp: { value: number };
  uSnow: { value: number };
  uNight: { value: number };
  /** Multiplier applied to turf/grass-flagged faces (seasonal). */
  uGrassTint: { value: THREE.Color };
  uSnowColor: { value: THREE.Color };
}

export function createSharedUniforms(): SharedUniforms {
  return {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(1, 0) },
    uWindAmp: { value: 0.3 },
    uSnow: { value: 0 },
    uNight: { value: 0 },
    uGrassTint: { value: new THREE.Color(1, 1, 1) },
    uSnowColor: { value: new THREE.Color(0xe6ebf2) },
  };
}

const GLSL_NOISE = /* glsl */ `
float mlHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float mlNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mlHash(i), mlHash(i + vec2(1.0, 0.0)), u.x), mix(mlHash(i + vec2(0.0, 1.0)), mlHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

/** Snow mask from fragment normal (view space) and world position; returns 0..1. */
const GLSL_SNOW = /* glsl */ `
float mlSnowMask(vec3 nView, vec3 wpos, float snow, float hold) {
  if (snow <= 0.001) return 0.0;
  vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float upness = dot(nView, upV);
  float n = mlNoise(wpos.xz * 0.55) * 0.65 + mlNoise(wpos.xz * 2.3 + 7.0) * 0.35;
  float cover = smoothstep(n - 0.18, n + 0.18, snow * 1.2 - 0.1);
  return hold * smoothstep(0.2, 0.62, upness) * cover;
}
`;

/**
 * LOD cross-fade of building meshes (x = progress 0..1, y = 0 off, 1 incoming, 2 outgoing). One
 * shared value: the renderer sets it per draw (Mesh.onBeforeRender) and clears it afterwards.
 */
export const BUILDING_FADE = { value: new THREE.Vector2(0, 0) };

/**
 * Interiors (docs/INTERIORS.md): the building the player is in, or looks into, is cut open. One shared set, set per draw
 * (Mesh.onBeforeRender) on that building's meshes and its inside, cleared after. `on` 0 off, 1 the doorways only (a door open
 * seen from outside), 2 the cut-away (inside: the roof and the storeys above the player gone, the walls between the camera and
 * the player down to a sill). Positions in the building's own frame (`inv` takes world to it).
 */
export const BUILDING_CUT = {
  on: { value: 0 },
  inv: { value: new THREE.Matrix4() },
  cutY: { value: 1e9 },
  bounds: { value: new THREE.Vector4(0, 0, 0, 0) },
  eye: { value: new THREE.Vector3() },
  focus: { value: new THREE.Vector3() },
  holeA: { value: Array.from({ length: 6 }, () => new THREE.Vector4(1, 1, 1, 0)) },
  holeB: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
};

/**
 * Hearths, forges, ovens and candles inside (world positions, radius in w; colour × intensity), shared by the buildings' and the
 * people's shaders: a warm light that falls off within its radius. Up to four; a radius of 0 is off.
 */
export const INDOOR_LIGHTS = {
  pos: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  col: { value: Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, 0)) },
};

/** Puts the four lights within reach of a shader (GLSL_INDOOR). */
export function bindFireLight(shader: { uniforms: Record<string, THREE.IUniform> }): void {
  shader.uniforms.uILight = INDOOR_LIGHTS.pos;
  shader.uniforms.uILightCol = INDOOR_LIGHTS.col;
}
/** The line that adds them to a lit surface, in place of `#include <opaque_fragment>`. */
export const GLSL_FIRE_LIT = 'outgoingLight += mlIndoor(diffuseColor.rgb, normal, -vViewPosition);\n#include <opaque_fragment>';

export const GLSL_INDOOR = /* glsl */ `
uniform vec4 uILight[4];
uniform vec3 uILightCol[4];
vec3 mlIndoor(vec3 diffuse, vec3 nView, vec3 posView) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (uILight[i].w <= 0.0) continue;
    vec3 lp = (viewMatrix * vec4(uILight[i].xyz, 1.0)).xyz;
    vec3 L = lp - posView;
    float d = length(L);
    float att = clamp(1.0 - d / uILight[i].w, 0.0, 1.0);
    att *= att;
    float nl = max(dot(nView, L / max(d, 1e-3)), 0.0) * 0.75 + 0.25;
    acc += diffuse * uILightCol[i] * att * nl;
  }
  return acc;
}`;

/**
 * Photo detail on built faces (assets/core/surfaceTextures.ts): each flat face is mapped in its own plane, along the
 * horizontal and up its slope (so straw and tiles run down a roof and boards stand on a wall), in the model's own metres.
 */
export const GLSL_SURF_VERT_PARS = /* glsl */ `
varying float vTex;
varying vec2 vTexUV;
varying vec3 vTexT;
varying vec3 vTexB;
varying float vTexWall;`;
/** Sets vTex to `tex` (layer + 1, 0 = none) and maps the face; `rot` turns object space into view space. */
export function glslSurfVert(tex: string, rot = 'mat3(modelViewMatrix)'): string {
  return /* glsl */ `
vTex = ${tex};
if (vTex > 0.5) {
  vec3 tn = normalize(normal);
  vec3 tt = abs(tn.y) > 0.985 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), tn));
  vec3 tb = cross(tn, tt);
  vTexUV = vec2(dot(position, tt), dot(position, tb));
  mat3 tR = ${rot};
  #ifdef USE_INSTANCING
  tR = tR * mat3(instanceMatrix);
  #endif
  vTexT = tR * tt;
  vTexB = tR * tb;
  // a wall (an upright face): its vTexUV.y is then its height in the model's metres
  vTexWall = 1.0 - smoothstep(0.25, 0.5, abs(tn.y));
} else {
  vTexUV = vec2(0.0); vTexT = vec3(1.0, 0.0, 0.0); vTexB = vec3(0.0, 1.0, 0.0); vTexWall = 0.0;
}`;
}
const GLSL_SURF_VERT = glslSurfVert('aTex');
export const GLSL_SURF_FRAG_PARS = /* glsl */ `
varying float vTex;
varying vec2 vTexUV;
varying vec3 vTexT;
varying vec3 vTexB;
varying float vTexWall;`;
export const GLSL_SURF_FRAG = /* glsl */ `
if (vTex > 0.5) {
  if (uSurfGrime > 0.0 && vTexWall > 0.0) {
    // dirt and rain splash up the foot of a wall, about the bottom metre (the model stands on y = 0): three stepped bands
    // in whole texels of the face's own layer, their top edge ragged texel by texel
    int gl = int(vTex - 0.5);
    float gk = gl == ${SURF.plaster} ? 0.55 : (gl == ${SURF.timber} || gl == ${SURF.planks}) ? 0.38
      : (gl == ${SURF.stone} || gl == ${SURF.brick} || gl == ${SURF.ashlar}) ? 0.4 : 0.0;
    if (gk > 0.0) {
      float tpm = uSurfParams[gl].x * 32.0;
      vec2 tc = floor(vTexUV * tpm);
      float jag = fract(sin(dot(tc, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      float g = 1.0 - smoothstep(0.3, 1.15, tc.y / tpm + jag * 0.16);
      g = floor(g * 3.0 + 0.5) / 3.0;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.56, 0.48), g * gk * vTexWall * uSurfGrime);
    }
  }
  #ifdef ML_MASONRY
  ${GLSL_MASONRY_FRAG}
  #else
  {
  #endif
  float sf = surfFadeAt(length(vViewPosition));
  if (sf > 0.0) {
    int sl = int(vTex - 0.5);
    vec2 suv = surfUV(sl, vTexUV);
    diffuseColor.rgb *= mix(vec3(1.0), surfColor(sl, suv), sf);
    vec3 sn = surfRelief(sl, suv);
    vec3 sT = normalize(vTexT), sB = normalize(vTexB);
    normal = normalize(mix(normal, normalize(sT * sn.x + sB * sn.y + normal * sn.z), sf));
    #ifdef STANDARD
    // smoother slate, glazed tiles, worn leather and steel catch the sky (render/sky/skyEnvironment.ts)
    float sr = sl == ${SURF.slate} ? 0.55 : sl == ${SURF.tiles} ? 0.62 : sl == ${SURF.metal} ? 0.38 : sl == ${SURF.leather} ? 0.6 : sl == ${SURF.timber} ? 0.78 : roughnessFactor;
    roughnessFactor = mix(roughnessFactor, sr, sf);
    #endif
  }
  }
}`;

function patchBuildingShader(shader: THREE.WebGLProgramParametersWithUniforms, u: SharedUniforms): void {
  shader.uniforms.uSnow = u.uSnow;
  shader.uniforms.uBFade = BUILDING_FADE;
  shader.uniforms.uCutOn = BUILDING_CUT.on;
  shader.uniforms.uCutInv = BUILDING_CUT.inv;
  shader.uniforms.uCutY = BUILDING_CUT.cutY;
  shader.uniforms.uCutB = BUILDING_CUT.bounds;
  shader.uniforms.uCutEye = BUILDING_CUT.eye;
  shader.uniforms.uCutFocus = BUILDING_CUT.focus;
  shader.uniforms.uCutHoleA = BUILDING_CUT.holeA;
  shader.uniforms.uCutHoleB = BUILDING_CUT.holeB;
  seeUniforms(shader); // J2: third-person see-through (assets/core/seeThrough.ts)
  shader.uniforms.uILight = INDOOR_LIGHTS.pos;
  shader.uniforms.uILightCol = INDOOR_LIGHTS.col;
  shader.uniforms.uGrassTint = u.uGrassTint;
  shader.uniforms.uSnowColor = u.uSnowColor;
  Object.assign(shader.uniforms, SURFACE_TEX);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
attribute vec2 aSurf;
attribute float aTex;
varying vec2 vSurf;
varying vec3 vWPos;
varying float vPlace;
${GLSL_SURF_VERT_PARS}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vSurf = aSurf;
${GLSL_SURF_VERT}
{
  vec4 mlW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  mlW = instanceMatrix * mlW;
  #endif
  vWPos = (modelMatrix * mlW).xyz;
  // where the building stands: its own wash, wear and moss (assets/core/masonry.ts)
  vec4 mlO = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
  mlO = instanceMatrix * mlO;
  #endif
  vPlace = fract(sin(dot(floor((modelMatrix * mlO).xz * 4.0 + 0.5), vec2(12.9898, 78.233))) * 4375.85453);
}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
uniform float uSnow;
uniform vec3 uGrassTint;
uniform vec3 uSnowColor;
uniform vec2 uBFade;
varying vec2 vSurf;
varying vec3 vWPos;
${GLSL_CUT_PARS}
${GLSL_SEE_PARS}
${GLSL_INDOOR}
${GLSL_NOISE}
${GLSL_SNOW}
${GLSL_SURF_PARS}
${GLSL_SURF_FRAG_PARS}
${GLSL_MASONRY_PARS}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
#ifndef ML_SOLID
${GLSL_CUT}
${GLSL_SEE}
if (uBFade.y > 0.5) {
  // screen-door LOD cross-fade: the incoming model takes the pattern cells below the progress,
  // the outgoing one keeps the rest, so the pair always covers the building exactly once
  vec2 bfc = mod(floor(gl_FragCoord.xy), 4.0);
  float bth = mod(bfc.x * 4.0 + bfc.y * 7.0, 16.0) / 16.0 + 1.0 / 32.0;
  if (uBFade.y < 1.5 ? bth > uBFade.x : bth <= uBFade.x) discard;
}
#endif`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${GLSL_SURF_FRAG}
diffuseColor.rgb *= mix(vec3(1.0), uGrassTint, vSurf.y);
diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, mlSnowMask(normal, vWPos, uSnow, vSurf.x));
// the inside of a cut wall reads as solid: its back faces dark
#ifndef ML_SOLID
if (uCutOn > 0.5 && !gl_FrontFacing) diffuseColor.rgb = vec3(0.07, 0.06, 0.05);
#endif`)
    .replace('#include <opaque_fragment>', GLSL_FIRE_LIT); // hearths within, torches without (render/feedback/flames.ts)
}

/** The cut-away: what of the building to leave out (see BUILDING_CUT). */
const GLSL_CUT_PARS = /* glsl */ `
uniform float uCutOn;
uniform mat4 uCutInv;
uniform float uCutY;
uniform vec4 uCutB;
uniform vec3 uCutEye;
uniform vec3 uCutFocus;
uniform vec4 uCutHoleA[6];
uniform vec4 uCutHoleB[6];`;
const GLSL_CUT = /* glsl */ `
if (uCutOn > 0.5) {
  vec3 lp = (uCutInv * vec4(vWPos, 1.0)).xyz;
  bool inB = lp.x > uCutB.x && lp.x < uCutB.z && lp.z > uCutB.y && lp.z < uCutB.w;
  for (int i = 0; i < 6; i++) {
    if (uCutHoleA[i].w < 0.5) continue;
    if (lp.x > uCutHoleA[i].x && lp.x < uCutHoleB[i].x && lp.y > uCutHoleA[i].y && lp.y < uCutHoleB[i].y && lp.z > uCutHoleA[i].z && lp.z < uCutHoleB[i].z) discard;
  }
  if (uCutOn > 1.5 && inB) {
    if (lp.y > uCutY) discard;
    vec2 d = uCutFocus.xz - uCutEye.xz;
    float L = length(d);
    vec2 dir = d / max(L, 1e-3);
    if (dot(lp.xz - uCutEye.xz, dir) < L - 0.3 && lp.y > uCutFocus.y + 0.85) discard;
  }
}`;

function cutUniforms(s: THREE.WebGLProgramParametersWithUniforms): void {
  s.uniforms.uCutOn = BUILDING_CUT.on;
  s.uniforms.uCutInv = BUILDING_CUT.inv;
  s.uniforms.uCutY = BUILDING_CUT.cutY;
  s.uniforms.uCutB = BUILDING_CUT.bounds;
  s.uniforms.uCutEye = BUILDING_CUT.eye;
  s.uniforms.uCutFocus = BUILDING_CUT.focus;
  s.uniforms.uCutHoleA = BUILDING_CUT.holeA;
  s.uniforms.uCutHoleB = BUILDING_CUT.holeB;
}

/** A plain unlit material that the cut-away cuts like the walls (the panes of an inside's windows). */
export function withBuildingCut<M extends THREE.Material>(m: M, key: string): M {
  m.onBeforeCompile = (s) => {
    cutUniforms(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 mlW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  mlW = instanceMatrix * mlW;
  #endif
  vWPos = (modelMatrix * mlW).xyz;
}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
${GLSL_CUT_PARS}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${GLSL_CUT}`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/** Opaque vertex-coloured, flat-shaded surface for buildings and props. */
export function createOpaqueMaterial(u: SharedUniforms, doubleSided: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  m.name = doubleSided ? 'ml-opaque-ds' : 'ml-opaque';
  m.onBeforeCompile = (s) => patchBuildingShader(s, u);
  m.customProgramCacheKey = () => 'ml-building';
  return m;
}

/** Window panes: dark by day; emissive glow (vertex colour × level × night) at night. */
export function createWindowMaterial(u: SharedUniforms, glow: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0x1d1814,
    vertexColors: true,
    flatShading: true,
    roughness: 0.5,
    metalness: 0,
  });
  m.name = 'ml-window';
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = glow;
    s.uniforms.uTime = u.uTime;
    s.uniforms.uSurfGrime = SURFACE_TEX.uSurfGrime;
    s.uniforms.uSnow = u.uSnow;
    s.uniforms.uBFade = BUILDING_FADE;
    s.uniforms.uCutOn = BUILDING_CUT.on;
    s.uniforms.uCutInv = BUILDING_CUT.inv;
    s.uniforms.uCutY = BUILDING_CUT.cutY;
    s.uniforms.uCutB = BUILDING_CUT.bounds;
    s.uniforms.uCutEye = BUILDING_CUT.eye;
    s.uniforms.uCutFocus = BUILDING_CUT.focus;
    s.uniforms.uCutHoleA = BUILDING_CUT.holeA;
    s.uniforms.uCutHoleB = BUILDING_CUT.holeB;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
varying float vFirePh;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 mlW = vec4(transformed, 1.0);
  vec4 mlO = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
  mlW = instanceMatrix * mlW;
  mlO = instanceMatrix * mlO;
  #endif
  vWPos = (modelMatrix * mlW).xyz;
  // one hearth per house: every window of a building flickers together (the door pool too: render/buildings.ts)
  vec3 mlB = (modelMatrix * mlO).xyz;
  vFirePh = mod(mlB.x * 0.37 + mlB.z * 0.61, 6.2831853);
}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
#define ML_KEEP_COLOUR
uniform float uGlow;
uniform float uTime;
uniform float uSurfGrime;
uniform vec2 uBFade;
varying vec3 vWPos;
varying float vFirePh;
${GLSL_CUT_PARS}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
#ifndef ML_SOLID
${GLSL_CUT}
if (uBFade.y > 0.5) {
  // screen-door LOD cross-fade: the incoming model takes the pattern cells below the progress,
  // the outgoing one keeps the rest, so the pair always covers the building exactly once
  vec2 bfc = mod(floor(gl_FragCoord.xy), 4.0);
  float bth = mod(bfc.x * 4.0 + bfc.y * 7.0, 16.0) / 16.0 + 1.0 / 32.0;
  if (uBFade.y < 1.5 ? bth > uBFade.x : bth <= uBFade.x) discard;
}
#endif`)
      .replace('#include <color_fragment>', '')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // firelight behind the glass: a slow breathing with a quicker lick on top, on the house's own phase
  float fl = 0.93 + 0.05 * sin(uTime * 1.7 + vFirePh) + 0.02 * sin(uTime * 4.1 + vFirePh * 2.3);
  float lead = 1.0;
  if (uSurfGrime > 0.0) {
    // pixel look: the glass is leaded in diamond quarries (whichever way the wall faces, x + z runs along it)
    float h = vWPos.x + vWPos.z;
    vec2 dg = fract(vec2(h + vWPos.y, h - vWPos.y) * 3.4);
    dg = min(dg, 1.0 - dg);
    lead = mix(1.0, 0.28, step(min(dg.x, dg.y), 0.09));
  }
  // the light of a fire on the hearth and a candle: deep orange, uneven, brighter low down where the fire is, never a flat bright pane
  float lick = 0.72 + 0.28 * sin(vWPos.y * 5.0 - uTime * 2.3 + vFirePh) * sin((vWPos.x + vWPos.z) * 3.1 + uTime * 1.3 + vFirePh * 1.7);
  totalEmissiveRadiance += vColor.rgb * vec3(0.62, 0.42, 0.2) * uGlow * fl * lead * lick;
}`);
  };
  m.customProgramCacheKey = () => 'ml-window';
  return m;
}

/**
 * The solid twin of a building material: the same surface without the tests that leave fragments out (the cut-away, the
 * see-through wall, the cross-fade). A shader that may discard costs every pixel it covers the graphics card's early depth
 * test, so what need not be cut or thinned wears this one (render/buildings.ts), and only what must be wears the other.
 */
const SOLID = new WeakMap<THREE.Material, THREE.Material>();
const HOLED = new WeakMap<THREE.Material, THREE.Material>();
const HAS_SOLID = new Set(['ml-opaque', 'ml-opaque-ds', 'ml-window', 'ml-cloth']);
export function solidOf(m: THREE.Material): THREE.Material {
  if (!HAS_SOLID.has(m.name) || HOLED.has(m)) return m;
  let s = SOLID.get(m);
  if (!s) {
    s = m.clone();
    s.defines = { ...(m.defines ?? {}), ML_SOLID: '' };
    s.onBeforeCompile = m.onBeforeCompile;
    s.customProgramCacheKey = m.customProgramCacheKey;
    SOLID.set(m, s);
    HOLED.set(s, m);
  }
  return s;
}
/** The material that can be cut and thinned, of either twin. */
export function holedOf(m: THREE.Material): THREE.Material { return HOLED.get(m) ?? m; }

/** Fire/forge glow: unlit vertex colour with flicker, brighter than 1 so bloom can catch it. */
export function createGlowMaterial(u: SharedUniforms): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.name = 'ml-glow';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime;
    cutUniforms(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vGPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 mlW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  mlW = instanceMatrix * mlW;
  #endif
  vGPos = (modelMatrix * mlW).xyz;
}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec3 vGPos;
#define vWPos vGPos
${GLSL_CUT_PARS}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${GLSL_CUT}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float ph = dot(vGPos, vec3(1.7, 2.3, 1.3));
  float fl = 0.92 + 0.06 * sin(uTime * 2.3 + ph) + 0.02 * sin(uTime * 5.1 + ph * 3.1);
  diffuseColor.rgb *= fl * 1.9;
}`);
  };
  m.customProgramCacheKey = () => 'ml-glow';
  return m;
}

const GLSL_CLOTH_VERTEX = /* glsl */ `
{
  vec4 mlO = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
  mlO = instanceMatrix * mlO;
  #endif
  vec3 wO = (modelMatrix * mlO).xyz;
  float ph = dot(wO.xz, vec2(0.31, 0.23));
  float a = aSway * (0.35 + uWindAmp * 0.65);
  float k = transformed.x * 2.2 + transformed.y * 0.7;
  transformed.z += sin(uTime * 5.5 - k + ph) * 0.09 * a + sin(uTime * 9.1 - k * 1.9 + ph) * 0.035 * a;
  transformed.y += sin(uTime * 4.3 - k + ph) * 0.03 * a;
}
`;

/** Flags, banners, awnings, tents, sails: double-sided cloth with a travelling wave (aSway = free-edge weight). */
export function createClothMaterial(u: SharedUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  m.name = 'ml-cloth';
  m.onBeforeCompile = (s) => {
    patchBuildingShader(s, u);
    s.uniforms.uTime = u.uTime;
    s.uniforms.uWindAmp = u.uWindAmp;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
uniform float uWindAmp;
attribute float aSway;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${GLSL_CLOTH_VERTEX}`);
  };
  m.customProgramCacheKey = () => 'ml-cloth';
  return m;
}

/** Depth material matching the cloth wave so flags cast moving shadows. */
export function createClothDepthMaterial(u: SharedUniforms): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime;
    s.uniforms.uWindAmp = u.uWindAmp;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
uniform float uWindAmp;
attribute float aSway;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${GLSL_CLOTH_VERTEX}`);
  };
  m.customProgramCacheKey = () => 'ml-cloth-depth';
  return m;
}

/** Small water surfaces inside models (mill races, wells, vats): glossy with a slow shimmer. */
export function createWaterMaterial(u: SharedUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.0, flatShading: false });
  m.name = 'ml-water';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = u.uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWWater;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vWWater = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec3 vWWater;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float r = sin(vWWater.x * 3.1 + uTime * 1.7) * sin(vWWater.z * 2.7 - uTime * 1.3);
  diffuseColor.rgb *= 0.92 + 0.12 * r;
}`);
  };
  m.customProgramCacheKey = () => 'ml-water';
  return m;
}

// ---------------------------------------------------------------------------
// Vegetation

/** Per-kind seasonal state (CPU-side phenology output). */
export interface FoliageState {
  tintA: THREE.Color;
  tintB: THREE.Color;
  leafiness: number;
  blossom: number;
  blossomColor: THREE.Color;
  fruit: number;
  fruitColor: THREE.Color;
  /** How much snow foliage holds (conifers high). */
  snowHold: number;
}

export interface FoliageUniforms {
  uTintA: { value: THREE.Color };
  uTintB: { value: THREE.Color };
  uLeafiness: { value: number };
  uBlossom: { value: number };
  uBlossomColor: { value: THREE.Color };
  uFruit: { value: number };
  uFruitColor: { value: THREE.Color };
  uSnowHold: { value: number };
}

export function createFoliageUniforms(): FoliageUniforms {
  return {
    uTintA: { value: new THREE.Color(0x6f9e3a) },
    uTintB: { value: new THREE.Color(0x6f9e3a) },
    uLeafiness: { value: 1 },
    uBlossom: { value: 0 },
    uBlossomColor: { value: new THREE.Color(0xf6e8ee) },
    uFruit: { value: 0 },
    uFruitColor: { value: new THREE.Color(0xb3261e) },
    uSnowHold: { value: 0.6 },
  };
}

const GLSL_VEG_VERTEX_PARS = /* glsl */ `
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindAmp;
uniform float uLeafiness;
uniform float uBlossom;
attribute float aSway;
attribute float aLeaf;
attribute vec3 aCenter;
varying float vLeaf;
varying float vInst;
varying vec3 vWPos;
varying float vLodDist;
`;

const GLSL_VEG_VERTEX = /* glsl */ `
{
  vec3 instO = vec3(0.0);
  mat3 instR = mat3(1.0);
  #ifdef USE_INSTANCING
  instO = instanceMatrix[3].xyz;
  instR = mat3(instanceMatrix);
  #endif
  vec3 wO = (modelMatrix * vec4(instO, 1.0)).xyz;
  vInst = fract(sin(dot(wO.xz, vec2(12.9898, 78.233))) * 43758.5453);
  vLodDist = distance(wO.xz, cameraPosition.xz);
  vLeaf = aLeaf;
  if (aLeaf >= 2.0) {
    // Petals (wildflowers): open with the blossom season.
    float pr = fract(aLeaf * 1.618 + vInst * 0.37);
    float keep = smoothstep(pr * 0.7, pr * 0.7 + 0.3, uBlossom);
    transformed = aCenter + (transformed - aCenter) * keep;
  } else if (aLeaf >= 0.0) {
    // Leaf fall / bud burst: faces shrink into their clump centre, highest aLeaf first.
    float lr = fract(aLeaf * 1.618 + vInst * 0.37);
    // Surviving faces also shrink as the canopy thins, so winter leaves read as small tufts.
    float keep = smoothstep(lr * 0.8, lr * 0.8 + 0.2, uLeafiness) * (0.3 + 0.7 * smoothstep(0.12, 0.65, uLeafiness));
    transformed = aCenter + (transformed - aCenter) * keep;
  }
  float ph = uTime * (1.15 + vInst * 0.5) + dot(wO.xz, vec2(0.21, 0.17));
  float gust = 0.7 + 0.3 * sin(uTime * 0.41 + wO.x * 0.017 + wO.z * 0.013);
  float sw = aSway * uWindAmp * gust;
  vec3 wd = transpose(instR) * vec3(uWindDir.x, 0.0, uWindDir.y);
  float wl = length(wd);
  wd = wl > 1e-5 ? wd / wl : vec3(0.0);
  vec3 wp = vec3(-wd.z, 0.0, wd.x);
  transformed += wd * sw * (0.55 + 0.45 * sin(ph)) + wp * sw * 0.22 * sin(ph * 1.63 + 1.3);
  if (aLeaf >= 0.0) transformed.y += sin(ph * 3.3 + aLeaf * 40.0) * 0.025 * sw;
  vec4 mlW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  mlW = instanceMatrix * mlW;
  #endif
  vWPos = (modelMatrix * mlW).xyz;
}
`;

/** Bark on trunks and branches (aLeaf −1), rock on stones (−2: a grey beech is not a pillar of masonry); a leaf-litter grain on foliage. */
const GLSL_VEG_SURF_VERT = glslSurfVert(`(aLeaf < -1.5 ? ${SURF.rock + 1}.0 : aLeaf < 0.0 ? ${SURF.bark + 1}.0 : aLeaf < 2.0 ? ${SURF.forest + 1}.0 : 0.0)`);

function bindVegUniforms(s: THREE.WebGLProgramParametersWithUniforms, u: SharedUniforms, f: FoliageUniforms): void {
  s.uniforms.uTime = u.uTime;
  s.uniforms.uNight = u.uNight;
  s.uniforms.uWindDir = u.uWindDir;
  s.uniforms.uWindAmp = u.uWindAmp;
  s.uniforms.uSnow = u.uSnow;
  s.uniforms.uSnowColor = u.uSnowColor;
  s.uniforms.uLeafiness = f.uLeafiness;
  s.uniforms.uTintA = f.uTintA;
  s.uniforms.uTintB = f.uTintB;
  s.uniforms.uBlossom = f.uBlossom;
  s.uniforms.uBlossomColor = f.uBlossomColor;
  s.uniforms.uFruit = f.uFruit;
  s.uniforms.uFruitColor = f.uFruitColor;
  s.uniforms.uSnowHold = f.uSnowHold;
}

/**
 * Vegetation material: Lambert, flat-shaded, vertex colours, wind sway, seasonal tint,
 * leaf fall, blossom, fruit and snow. Faces with aLeaf ≥ 0 are foliage: their vertex colour
 * is a shade multiplier on the seasonal tint; other faces (bark, rock) keep their colour.
 */
export function createVegetationMaterial(u: SharedUniforms, f: FoliageUniforms, doubleSided = false, soft = false, cards: boolean | 'grass' = false, onWall = false): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: !soft, side: doubleSided || cards ? THREE.DoubleSide : THREE.FrontSide });
  const key = `ml-vegetation${soft ? '-soft' : ''}${cards ? '-cards' : ''}${onWall ? '-wall' : ''}`;
  m.name = key;
  if (cards) {
    // cards: the atlas's leaves cut out by an alpha test (no blending, no sorting); the picture's own samples smooth the cut
    m.map = cards === 'grass' ? grassAtlas() : leafAtlas();
    m.alphaTest = LEAF_ALPHA_TEST;
    m.alphaToCoverage = true;
  }
  // Distance cross-fade window (x..y fades in, z..w fades out, metres from the camera, per
  // instance) for LOD bands: the renderer sets it per draw (onBeforeRender) and resets it after.
  const lodFade = { value: new THREE.Vector4(...LOD_FADE_NONE) };
  m.userData.lodFade = lodFade;
  m.onBeforeCompile = (s) => {
    bindVegUniforms(s, u, f);
    s.uniforms.uLodFade = lodFade;
    Object.assign(s.uniforms, SURFACE_TEX);
    bindFireLight(s);
    if (onWall) {
      // ivy goes with the wall it grows on: cut away with it, and thinned where the wall stands before the player
      cutUniforms(s);
      seeUniforms(s);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL_CUT_PARS}\n${GLSL_SEE_PARS}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${GLSL_CUT}\n${GLSL_SEE}`);
    }
    if (cards && !soft) {
      // cards keep their normals (bent out from the canopy's heart) on both sides: a card seen from behind is not dark
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    }
    if (soft) {
      // Thin plants keep their up-bent normals on both sides so they light like the ground.
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
      // ...but their pale blades caught the moon and sky fill and glowed over the dark ground at
      // night: dim them with the night level
      s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ndiffuseColor.rgb *= 1.0 - uNight * 0.45;');
    }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
${GLSL_VEG_VERTEX_PARS}
${GLSL_SURF_VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${GLSL_VEG_VERTEX}
${soft ? 'vTex = 0.0; vTexUV = vec2(0.0); vTexT = vec3(1.0, 0.0, 0.0); vTexB = vec3(0.0, 1.0, 0.0);' : GLSL_VEG_SURF_VERT}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
${GLSL_SURF_PARS}
${GLSL_SURF_FRAG_PARS}
uniform float uSnow;
uniform vec3 uSnowColor;
uniform vec3 uTintA;
uniform vec3 uTintB;
uniform float uBlossom;
uniform vec3 uBlossomColor;
uniform float uFruit;
uniform vec3 uFruitColor;
uniform float uSnowHold;
varying float vLeaf;
varying float vInst;
varying vec3 vWPos;
uniform vec4 uLodFade;
uniform float uNight;
varying float vLodDist;
${GLSL_NOISE}
${GLSL_SNOW}
${GLSL_INDOOR}`)
      .replace('#include <opaque_fragment>', GLSL_FIRE_LIT)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{
  // dithered LOD cross-fade: a 4x4 ordered pattern; the fading-out band keeps the cells below
  // its weight and the fading-in band the complementary cells, so a tree is never see-through
  float lfIn = smoothstep(uLodFade.x, uLodFade.y, vLodDist);
  float lfOut = 1.0 - smoothstep(uLodFade.z, uLodFade.w, vLodDist);
  if (lfIn * lfOut < 0.999) {
    vec2 fc = mod(floor(gl_FragCoord.xy), 4.0);
    float bayer = mod(fc.x * 4.0 + fc.y * 7.0, 16.0) / 16.0 + 1.0 / 32.0;
    if (bayer >= lfOut || bayer < 1.0 - lfIn) discard;
  }
}`)
      .replace('#include <color_fragment>', `
{
  vec3 base = vColor.rgb;
  float iv = 0.9 + 0.2 * fract(vInst * 7.77);
  if (vLeaf >= 2.0) {
    // Wildflower petals: poppy, cornflower, ox-eye daisy, buttercup, campion by instance.
    float k = fract(vInst * 3.31 + floor(vLeaf * 3.0) * 0.37);
    vec3 pc = k < 0.22 ? vec3(0.78, 0.06, 0.04) : k < 0.42 ? vec3(0.16, 0.26, 0.85) : k < 0.66 ? vec3(0.92, 0.9, 0.84) : k < 0.86 ? vec3(0.95, 0.72, 0.05) : vec3(0.75, 0.22, 0.45);
    // muted, as wild flowers read among grass at a distance (the targeted visual upgrade): a third of the way to their grey
    pc = mix(pc, vec3(dot(pc, vec3(0.3, 0.55, 0.15))), 0.32);
    // flowers lose their colour in the dark instead of glowing in the grass
    diffuseColor.rgb *= mix(pc * base, vec3(dot(pc * base, vec3(0.3, 0.55, 0.15))), uNight * 0.7) * (1.0 - uNight * 0.45);
  } else if (vLeaf >= 0.0) {
    vec3 tint = mix(uTintA, uTintB, smoothstep(0.15, 0.85, vInst));
    vec3 c = tint * base * iv;
    float rb = fract(vLeaf * 7.31 + vInst * 3.7);
    c = mix(c, uBlossomColor * (0.85 + 0.3 * base.g), step(rb, uBlossom));
    float rf = fract(vLeaf * 13.7 + vInst * 1.9);
    c = mix(c, uFruitColor * (0.8 + 0.3 * base.g), step(rf, uFruit));
    diffuseColor.rgb *= c;
  } else {
    diffuseColor.rgb *= base * (0.94 + 0.12 * fract(vInst * 5.3));
  }
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${GLSL_SURF_FRAG}
diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, mlSnowMask(normal, vWPos, uSnow, vLeaf >= 0.0 ? uSnowHold : 0.85));`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/** uLodFade value meaning "always drawn". */
export const LOD_FADE_NONE: [number, number, number, number] = [-2, -1, 1e9, 2e9];

/** Depth material for vegetation shadows that follows sway and leaf fall. */
export function createVegetationDepthMaterial(u: SharedUniforms, f: FoliageUniforms, doubleSided = false, cards: boolean | 'grass' = false): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: doubleSided || cards ? THREE.DoubleSide : THREE.FrontSide });
  if (cards) {
    // dappled shade: the holes between the leaves let the light through
    m.map = cards === 'grass' ? grassAtlas() : leafAtlas();
    m.alphaTest = LEAF_ALPHA_TEST;
  }
  m.onBeforeCompile = (s) => {
    bindVegUniforms(s, u, f);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
${GLSL_VEG_VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${GLSL_VEG_VERTEX}`);
  };
  m.customProgramCacheKey = () => (cards ? 'ml-vegetation-depth-cards' : 'ml-vegetation-depth');
  return m;
}
