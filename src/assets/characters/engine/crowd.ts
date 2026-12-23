// SkinnedCrowd: every actor (person, horse, animal) of a layer lives in ONE indexed
// BufferGeometry drawn with ONE draw call (+1 per shadow map). Each actor owns a
// "slot" = one row of a float texture holding up to MAX_BONES 3x4 skinning matrices
// plus a parameter texel. Vertices carry (slot, boneA, boneB, weight, material flag)
// and are skinned in the vertex shader (patched MeshStandardMaterial + depth materials).
// Geometry chunks are sub-allocated from the shared buffers (first-fit free lists).
import { GLSL_INDOOR, GLSL_SURF_FRAG_PARS, GLSL_SURF_VERT_PARS, INDOOR_LIGHTS, glslSurfVert } from '../../core/materials';
import { GLSL_SURF_PARS, SURF, SURFACE_TEX } from '../../core/surfaceTextures';
import { PALETTE } from '../../palette';
import * as THREE from 'three';
import { GLSL_WEAR_FRAG, GLSL_WEAR_FRAG_PARS, GLSL_WEAR_NORMAL, GLSL_WEAR_VERT, GLSL_WEAR_VERT_PARS, WARDROBE_TEX } from '../outfit/wardrobe';
import type { GeometryData } from './builder';

export const MAX_BONES = 32;
/** Texels per slot row: 3 per bone + 1 params texel (highlight, tint, spare). */
export const SLOT_TEXELS = MAX_BONES * 3 + 1;
const PARAM_TEXEL = MAX_BONES * 3;

export interface Chunk {
  vStart: number;
  vCount: number;
  iStart: number;
  iCount: number;
  slot: number;
}

interface Span { start: number; count: number; }

/** First-fit allocator over a linear range with coalescing frees. */
class RangeAllocator {
  free: Span[] = [];
  constructor(public capacity: number) { this.free.push({ start: 0, count: capacity }); }
  alloc(n: number): number {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i];
      if (f.count >= n) {
        const s = f.start;
        f.start += n; f.count -= n;
        if (f.count === 0) this.free.splice(i, 1);
        return s;
      }
    }
    return -1;
  }
  release(start: number, n: number): void {
    // insert sorted, merge neighbours
    let i = 0;
    while (i < this.free.length && this.free[i].start < start) i++;
    this.free.splice(i, 0, { start, count: n });
    if (i + 1 < this.free.length && start + n === this.free[i + 1].start) {
      this.free[i].count += this.free[i + 1].count;
      this.free.splice(i + 1, 1);
    }
    if (i > 0 && this.free[i - 1].start + this.free[i - 1].count === start) {
      this.free[i - 1].count += this.free[i].count;
      this.free.splice(i, 1);
    }
  }
  grow(newCap: number): void {
    const extra = newCap - this.capacity;
    if (extra <= 0) return;
    this.release(this.capacity, extra);
    this.capacity = newCap;
  }
  /** One past the highest allocated element. */
  highWater(): number {
    const last = this.free[this.free.length - 1];
    if (last && last.start + last.count === this.capacity) return last.start;
    return this.capacity;
  }
}

const VERT_PARS = /* glsl */`
uniform highp sampler2D crowdBones;
uniform vec4 crowdHide;
uniform vec3 crowdHideB;
attribute vec4 skin;
attribute float slot;
varying float vCrowdFlag;
varying float vCrowdHide;
varying float vCrowdShadowOff;
varying vec4 vCrowdParams;
varying float vCrowdAo;
mat4 crowdBone( const in int s, const in int b ) {
  int x = b * 3;
  vec4 r0 = texelFetch( crowdBones, ivec2( x, s ), 0 );
  vec4 r1 = texelFetch( crowdBones, ivec2( x + 1, s ), 0 );
  vec4 r2 = texelFetch( crowdBones, ivec2( x + 2, s ), 0 );
  return mat4( r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0 );
}
`;

const VERT_SKIN = /* glsl */`
  int crowdSlot = int( slot + 0.5 );
  mat4 crowdM = crowdBone( crowdSlot, int( skin.x + 0.5 ) );
  if ( skin.z > 0.5 ) {
    mat4 crowdB = crowdBone( crowdSlot, int( skin.y + 0.5 ) );
    crowdM += ( crowdB - crowdM ) * ( skin.z / 255.0 );
  }
  vCrowdFlag = skin.w;
  // ground occlusion (hero pass, realism): the sky reaches the feet and shins less than the shoulders (bind-pose height, metres)
  vCrowdAo = mix( 0.58, 1.0, smoothstep( 0.0, 0.95, position.y ) );
  // first person (docs/CLARITY.md): the player's own body (slot crowdHide.x) is left out of the camera's view, all of it, but stays in the
  // shadow pass; the view-model clone (slot crowdHideB.x) shows only the bones its mask lets through and casts no shadow. The masks are
  // two 16-bit halves of a bit set of bone ids (.y low, .z high).
  int crowdSk = int( skin.x + 0.5 );
  float crowdInA = ( crowdHide.x >= 0.0 && crowdSlot == int( crowdHide.x + 0.5 ) ) ? 1.0 : 0.0;
  float crowdInB = ( crowdHideB.x >= 0.0 && crowdSlot == int( crowdHideB.x + 0.5 ) ) ? 1.0 : 0.0;
  vec2 crowdMask = crowdInB > 0.5 ? crowdHideB.yz : crowdHide.yz;
  vCrowdHide = ( crowdInA + crowdInB > 0.5 && ( ( ( crowdSk < 16 ? int( crowdMask.x + 0.5 ) >> crowdSk : int( crowdMask.y + 0.5 ) >> ( crowdSk - 16 ) ) & 1 ) == 1 ) ) ? 1.0 : 0.0;
  vCrowdShadowOff = crowdInB;
  vCrowdParams = texelFetch( crowdBones, ivec2( ${PARAM_TEXEL}, crowdSlot ), 0 );
`;

/** Skin tones (linear) for telling bare skin from cloth: both carry the cloth flag. */
const SKIN_TONES = PALETTE.skinTones.map((h) => new THREE.Color(h));
const GLSL_SKIN_TONES = SKIN_TONES.map((c) => `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`).join(', ');

/** What the photo detail dresses: people (fabrics, hair, armour) or animals (fur, fleece, harness). */
export type CrowdSurface = 'people' | 'animals';

/**
 * Photo detail on people and animals (assets/core/surfaceTextures.ts), mapped in the bind pose so it sticks to the body.
 * People: pale garments are woven linen, darker dyed ones wool twill; leather has its grain, steel and gold worn plate,
 * hafts and shields wood, hair drawn locks (vTexGain < 0, FRAG_SURF); bare skin (a skin-tone colour on a cloth face) stays smooth.
 * Animals (and horses, which ride with the people): a short coat (MAT.fur) gets fine fur strands, fleece, manes and tails longer ones; harness leather and wood as on people.
 * Each class sets its own scale (vTexUV is multiplied) and strength (vTexGain): people are small and seen close, so their
 * detail is finer and stronger than on a wall. Only the brightness of the photo is used, so every dye keeps its colour.
 */
function vertSurf(kind: CrowdSurface): string {
  const L = (k: keyof typeof SURF): string => `${SURF[k] + 1}.0`;
  const people = /* glsl */`
  if ( fl == 0 ) {
    vec3 sc = vColor.rgb;
    float sl = dot( sc, vec3( 0.2126, 0.7152, 0.0722 ) ) + 1e-3;
    bool bare = false;
    vec3 tones[6] = vec3[6]( ${GLSL_SKIN_TONES} );
    for ( int k = 0; k < 6; k++ ) {
      float tl = dot( tones[k], vec3( 0.2126, 0.7152, 0.0722 ) ) + 1e-3;
      if ( length( sc / sl - tones[k] / tl ) < 0.16 && abs( log( sl / tl ) ) < 0.45 ) bare = true;
    }
    if ( !bare ) {
      bool heavy = sl < 0.11;
      crowdTex = heavy ? ${L('wool')} : ${L('linen')};
      // (gentle since the crisp pixel weave: at full strength it ruled a trapper with ridges)
      crowdK = 1.7;
      crowdGain = heavy ? 0.42 : 0.6;
    }
  }
  else if ( fl == 1 ) { crowdTex = ${L('leather')}; crowdK = 1.6; crowdGain = 1.5; }
  else if ( fl == 2 || fl == 3 ) { crowdTex = ${L('metal')}; crowdK = 2.2; crowdGain = 1.35; }
  else if ( fl == 6 ) { crowdTex = ${L('wool')}; crowdGain = -0.36; }
  else if ( fl == 8 ) { crowdTex = ${L('timber')}; crowdK = 1.5; crowdGain = 1.4; }
  else if ( fl == 9 ) { crowdTex = ${L('wool')}; crowdGain = -0.2; }`;
  const animals = /* glsl */`
  if ( fl == 0 || fl == 9 ) { crowdTex = ${L('wool')}; crowdGain = -0.2; }
  else if ( fl == 6 ) { crowdTex = ${L('wool')}; crowdK = 0.6; crowdGain = -0.4; }
  else if ( fl == 1 ) { crowdTex = ${L('leather')}; crowdK = 1.6; crowdGain = 1.4; }
  else if ( fl == 2 || fl == 3 ) { crowdTex = ${L('metal')}; crowdK = 2.2; crowdGain = 1.3; }
  else if ( fl == 8 ) { crowdTex = ${L('timber')}; crowdK = 1.5; crowdGain = 1.3; }`;
  return /* glsl */`
float crowdTex = 0.0;
float crowdK = 1.0;
float crowdGain = 1.0;
{
  int fl = int( skin.w + 0.5 );
${kind === 'animals' ? animals : people}
  if ( vWear.z > 0.5 ) crowdTex = 0.0; // a painted outfit brings its own weave
}
${glslSurfVert('crowdTex', 'mat3( modelViewMatrix ) * mat3( crowdM )')}
vTexUV *= crowdK;
vTexGain = crowdGain;
`;
}

/** The detail itself: like the buildings' (materials.ts GLSL_SURF_FRAG), with the per-class strength and brightness only. */
const FRAG_SURF = /* glsl */`
if ( vTex > 0.5 ) {
  float sf = surfFadeAt( length( vViewPosition ) );
  if ( vTexGain < 0.0 && vTexGain > -0.3 ) {
    // a short coat: patches a few centimetres wide and finer ones within them, a shade lighter or darker, and no relief (the
    // roof's thatch that stood in for fur ruled every beast with dark courses)
    vec2 fc = floor( vTexUV * vec2( 34.0, 26.0 ) );
    float fine = fract( sin( dot( fc, vec2( 41.37, 289.13 ) ) ) * 24634.6345 );
    float patchy = fract( sin( dot( floor( fc / 3.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    diffuseColor.rgb *= mix( 1.0, 1.0 - vTexGain * ( ( fine - 0.5 ) * 0.6 + ( patchy - 0.5 ) * 0.5 ), sf );
  } else if ( vTexGain < 0.0 ) {
    // hair, manes and tails: locks a few millimetres wide, each its own shade and broken along its length (no photo: the
    // thatch that stood in for strands laid dark courses round the head)
    vec2 hc = vTexUV * vec2( 150.0, 26.0 );
    float col = floor( hc.x );
    float lock = fract( sin( col * 12.9898 ) * 43758.5453 );
    float bit = fract( sin( dot( vec2( col, floor( hc.y + lock * 7.0 ) ), vec2( 41.37, 289.13 ) ) ) * 24634.6345 );
    diffuseColor.rgb *= mix( 1.0, 1.0 - vTexGain * ( ( lock - 0.5 ) * 1.1 + ( bit - 0.5 ) * 1.3 ), sf );
  } else if ( sf > 0.0 ) {
    int sl = int( vTex - 0.5 );
    vec2 suv = surfUV( sl, vTexUV );
    float sv = dot( surfColor( sl, suv ), vec3( 0.2126, 0.7152, 0.0722 ) );
    sv = clamp( 1.0 + ( sv - 1.0 ) * vTexGain, 0.2, 2.4 );
    diffuseColor.rgb *= mix( 1.0, sv, sf );
    vec3 sn = surfRelief( sl, suv );
    sn = normalize( vec3( sn.xy * vTexGain, sn.z ) );
    vec3 sT = normalize( vTexT ), sB = normalize( vTexB );
    normal = normalize( mix( normal, normalize( sT * sn.x + sB * sn.y + normal * sn.z ), sf ) );
  }
}
`;

/**
 * Characters pass: bare skin (10) and eyes (5) take the smooth vertex normal (faces and hands read as round). The rest is faceted
 * (the screen derivatives' face normal) on low; from medium (hero pass, realism: `crowdSmooth`) cloth, leather, hair, mail and
 * limbs are shaded smooth too, and fall back to the facet only where the vertex normal leaves the face far behind — a box's
 * corner, a plate's edge, a blade's bevel stay crisp while sleeves, hose and hoods round out.
 */
const FRAG_NORMAL = /* glsl */`
{
  int crowdNf = int( vCrowdFlag + 0.5 );
  if ( crowdNf == 10 ) {
    // sculpt pass: skin keeps half its facets, so the planes of brow, cheek, jaw and nose read (carved, not a smooth ball)
    vec3 crowdFs = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
    normal = normalize( mix( crowdFs, normal, 0.5 ) );
  } else if ( crowdNf != 5 ) {
    vec3 crowdFn = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
    float crowdW = crowdSmooth * smoothstep( 0.45, 0.8, dot( normal, crowdFn ) );
    // wood (8) keeps its facets: hafts and shields' planks
    if ( crowdNf == 8 ) crowdW *= 0.35;
    normal = normalize( mix( crowdFn, normal, crowdW ) );
  }
}
`;

/** How smooth people are shaded (0 the low-poly facets … 1 smooth but for hard edges); set by the quality preset. */
export const CROWD_SMOOTH = { value: 1 };

const FRAG_PARS = /* glsl */`
uniform float crowdSmooth;
varying float vCrowdAo;
varying float vCrowdHide;
varying float vCrowdFlag;
varying vec4 vCrowdParams;
`;

// Material flags (see builder MAT): 0 cloth 1 leather 2 steel 3 gold 4 glow 5 glossy 6 hair 7 ring 8 wood 9 fur
const FRAG_ROUGH = /* glsl */`
  float roughnessFactor = roughness;
  float crowdMetal = 0.0;
  int crowdFlagI = int( vCrowdFlag + 0.5 );
  if ( wearOn ) { roughnessFactor = mix( 0.88, 0.4, wearMetal ); crowdMetal = 0.36 * wearMetal; }
  else if ( crowdFlagI == 1 ) { roughnessFactor = 0.62; }
  else if ( crowdFlagI == 2 ) { roughnessFactor = 0.34; crowdMetal = 0.45; }
  else if ( crowdFlagI == 3 ) { roughnessFactor = 0.3; crowdMetal = 0.7; }
  else if ( crowdFlagI == 5 ) { roughnessFactor = 0.22; }
  else if ( crowdFlagI == 6 ) { roughnessFactor = 0.7; }
  else if ( crowdFlagI == 8 ) { roughnessFactor = 0.78; }
  else if ( crowdFlagI == 10 ) { roughnessFactor = 0.6; }
`;

const FRAG_METAL = /* glsl */`
  float metalnessFactor = crowdMetal;
`;

const FRAG_EMISSIVE = /* glsl */`
  if ( crowdFlagI == 4 ) { totalEmissiveRadiance += diffuseColor.rgb * 2.2; }
  if ( crowdFlagI == 7 ) { totalEmissiveRadiance += diffuseColor.rgb * 1.6; diffuseColor.rgb *= 0.2; }
  float crowdHl = vCrowdParams.x;
  if ( crowdHl > 0.5 ) {
    // silhouette rim: only faces turned away from the viewer glow
    float crowdRim = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
    crowdRim = smoothstep( 0.45, 0.95, crowdRim );
    vec3 crowdHc = crowdHl < 1.5 ? vec3( 1.0, 0.94, 0.8 ) : ( crowdHl < 2.5 ? vec3( 1.0, 0.74, 0.25 ) : vec3( 0.9, 0.82, 0.55 ) );
    float crowdK = crowdHl < 1.5 ? 0.12 : ( crowdHl < 2.5 ? 0.8 : 0.12 );
    totalEmissiveRadiance += crowdHc * crowdRim * crowdK;
  }
  // per-actor tint/flash (params.y: hit flash, params.z: darken for dead/night ghosts)
  totalEmissiveRadiance += vec3( 0.6, 0.12, 0.08 ) * vCrowdParams.y;
`;

const SRGB_DECODE = /* glsl */`
#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
  vColor.rgb = mix( vColor.rgb / 12.92, pow( ( vColor.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, vColor.rgb ) );
#endif
`;

function patchVertex(src: string, withNormal: boolean): string {
  let s = src.replace('#include <common>', `#include <common>\n${VERT_PARS}`);
  // Skin before anything consumes position/normal.
  if (withNormal) {
    s = s.replace('#include <beginnormal_vertex>', `${VERT_SKIN}\n  vec3 objectNormal = mat3( crowdM ) * vec3( normal );\n#ifdef USE_TANGENT\n  vec3 objectTangent = vec3( tangent.xyz );\n#endif`);
    s = s.replace('#include <begin_vertex>', 'vec3 transformed = ( crowdM * vec4( position, 1.0 ) ).xyz;');
  } else {
    s = s.replace('#include <begin_vertex>', `${VERT_SKIN}\n  vec3 transformed = ( crowdM * vec4( position, 1.0 ) ).xyz;`);
  }
  s = s.replace('#include <color_vertex>', `#include <color_vertex>\n${SRGB_DECODE}`);
  return s;
}

export interface CrowdOptions {
  name: string;
  initialVertices?: number;
  initialIndices?: number;
  initialSlots?: number;
  /** Which photo detail the actors wear (default people). */
  surface?: CrowdSurface;
}

export class SkinnedCrowd {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  private depthMat: THREE.MeshDepthMaterial;
  private distMat: THREE.MeshDistanceMaterial;
  private geometry: THREE.BufferGeometry;
  private vAlloc: RangeAllocator;
  private iAlloc: RangeAllocator;
  private position!: THREE.BufferAttribute;
  private normal!: THREE.BufferAttribute;
  private color!: THREE.BufferAttribute;
  private skin!: THREE.BufferAttribute;
  private slotAttr!: THREE.BufferAttribute;
  private wearAttr!: THREE.BufferAttribute;
  private index!: THREE.BufferAttribute;
  private boneUniform: { value: THREE.DataTexture };
  private readonly hideUniform: { value: THREE.Vector4 };
  private readonly hideBUniform: { value: THREE.Vector3 };
  /** Raw bone texture data: slotCapacity rows × SLOT_TEXELS texels × 4 floats. */
  bones: Float32Array;
  private boneTex: THREE.DataTexture;
  private slotCap: number;
  private freeSlots: number[] = [];
  private nextSlot = 0;
  private usedSlots = 0;
  private dirtyGeo = false;
  private vDirty: [number, number] = [Infinity, -Infinity];
  // Geometry lives at stable offsets. Only the visible index stream is packed,
  // and only when an actor crosses the frustum or changes equipment.
  private indices = new Uint32Array(0);
  private readonly chunks = new Set<Chunk>();
  private readonly visibleSlots = new Set<number>();
  private repack = true;

  constructor(opts: CrowdOptions) {
    const vCap = opts.initialVertices ?? 65536;
    const iCap = opts.initialIndices ?? 196608;
    this.slotCap = opts.initialSlots ?? 128;
    const surface: CrowdSurface = opts.surface ?? 'people';
    this.vAlloc = new RangeAllocator(vCap);
    this.iAlloc = new RangeAllocator(iCap);
    this.geometry = this.makeGeometry(vCap, iCap, null);
    this.bones = new Float32Array(this.slotCap * SLOT_TEXELS * 4);
    this.boneTex = this.makeBoneTexture();
    this.boneUniform = { value: this.boneTex };
    this.hideUniform = { value: new THREE.Vector4(-1, 0, 0, 0) };
    this.hideBUniform = { value: new THREE.Vector3(-1, 0, 0) };

    this.material = new THREE.MeshStandardMaterial({
      // smooth normals reach the fragment; everything but skin and eyes is faceted there (FRAG_NORMAL)
      vertexColors: true, flatShading: false, roughness: 0.86, metalness: 0, side: THREE.DoubleSide,
    });
    this.material.name = `${opts.name}-crowd`;
    const uniform = this.boneUniform;
    const hide = this.hideUniform;
    const hideB = this.hideBUniform;
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.crowdBones = uniform;
      shader.uniforms.crowdHide = hide;
      shader.uniforms.crowdHideB = hideB;
      shader.uniforms.crowdSmooth = CROWD_SMOOTH;
      shader.uniforms.uILight = INDOOR_LIGHTS.pos;
      shader.uniforms.uILightCol = INDOOR_LIGHTS.col;
      Object.assign(shader.uniforms, SURFACE_TEX, WARDROBE_TEX);
      shader.vertexShader = patchVertex(shader.vertexShader, true)
        .replace('#include <common>', `#include <common>\n${GLSL_SURF_VERT_PARS}\n${GLSL_WEAR_VERT_PARS}\nvarying float vTexGain;`)
        .replace('#include <project_vertex>', `${GLSL_WEAR_VERT}\n${vertSurf(surface)}\n#include <project_vertex>`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_PARS}\n${GLSL_INDOOR}\n${GLSL_SURF_PARS}\n${GLSL_SURF_FRAG_PARS}\n${GLSL_WEAR_FRAG_PARS}\nvarying float vTexGain;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${GLSL_WEAR_FRAG}`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${FRAG_NORMAL}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_SURF}\n${GLSL_WEAR_NORMAL}`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if ( vCrowdHide > 0.5 ) discard;')
        // the hearth and the candles of the room one is in light the people too (docs/INTERIORS.md)
        .replace('#include <opaque_fragment>', 'outgoingLight += mlIndoor(diffuseColor.rgb, normal, -vViewPosition);\n#include <opaque_fragment>')
        .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
        .replace('#include <metalnessmap_fragment>', FRAG_METAL)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG_EMISSIVE}`)
        // the ground occludes the sky low on the body: indirect light only (sun and shadows stay as they are)
        .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= mix( 1.0, vCrowdAo, crowdSmooth );\nreflectedLight.indirectSpecular *= mix( 1.0, vCrowdAo, 0.6 * crowdSmooth );\n#include <aomap_fragment>`);
    };
    this.material.customProgramCacheKey = () => `millennia-crowd-std-v10-${surface}`;

    this.depthMat = new THREE.MeshDepthMaterial();
    this.depthMat.onBeforeCompile = (shader) => {
      shader.uniforms.crowdBones = uniform;
      shader.uniforms.crowdHide = hide;
      shader.uniforms.crowdHideB = hideB;
      shader.vertexShader = patchVertex(shader.vertexShader, false);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCrowdShadowOff;').replace('void main() {', 'void main() {\n  if ( vCrowdShadowOff > 0.5 ) discard;');
    };
    this.depthMat.customProgramCacheKey = () => 'millennia-crowd-depth-v3';
    this.distMat = new THREE.MeshDistanceMaterial();
    this.distMat.onBeforeCompile = (shader) => {
      shader.uniforms.crowdBones = uniform;
      shader.uniforms.crowdHide = hide;
      shader.uniforms.crowdHideB = hideB;
      shader.vertexShader = patchVertex(shader.vertexShader, false);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCrowdShadowOff;').replace('void main() {', 'void main() {\n  if ( vCrowdShadowOff > 0.5 ) discard;');
    };
    this.distMat.customProgramCacheKey = () => 'millennia-crowd-dist-v3';

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = opts.name;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.customDepthMaterial = this.depthMat;
    this.mesh.customDistanceMaterial = this.distMat;
    this.mesh.matrixAutoUpdate = false;
    // Tells other passes (override materials, outlines) that vertices are skinned on the GPU.
    this.mesh.userData.millenniaSkinnedCrowd = true;
    this.geometry.setDrawRange(0, 0);
  }

  private makeGeometry(vCap: number, iCap: number, old: THREE.BufferGeometry | null): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(vCap * 3);
    const nrm = new Int8Array(vCap * 3);
    const col = new Uint8Array(vCap * 3);
    const skn = new Uint8Array(vCap * 4);
    const slt = new Uint16Array(vCap);
    const wer = new Uint16Array(vCap * 4);
    const idx = new Uint32Array(iCap);
    if (old) {
      pos.set(this.position.array as Float32Array);
      nrm.set(this.normal.array as Int8Array);
      col.set(this.color.array as Uint8Array);
      skn.set(this.skin.array as Uint8Array);
      slt.set(this.slotAttr.array as Uint16Array);
      wer.set(this.wearAttr.array as Uint16Array);
    }
    this.position = new THREE.BufferAttribute(pos, 3);
    this.normal = new THREE.BufferAttribute(nrm, 3, true);
    this.color = new THREE.BufferAttribute(col, 3, true);
    this.skin = new THREE.BufferAttribute(skn, 4, false);
    this.slotAttr = new THREE.BufferAttribute(slt, 1, false);
    this.wearAttr = new THREE.BufferAttribute(wer, 4, false);
    const source = new Uint32Array(iCap);
    source.set(this.indices);
    this.indices = source;
    this.repack = true;
    this.index = new THREE.BufferAttribute(idx, 1);
    for (const a of [this.position, this.normal, this.color, this.skin, this.slotAttr, this.wearAttr, this.index]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.position);
    g.setAttribute('normal', this.normal);
    g.setAttribute('color', this.color);
    g.setAttribute('skin', this.skin);
    g.setAttribute('slot', this.slotAttr);
    g.setAttribute('wear', this.wearAttr);
    g.setIndex(this.index);
    // Far-away bounds: frustum culling is done per actor on the CPU.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e7, -1e7, -1e7), new THREE.Vector3(1e7, 1e7, 1e7));
    return g;
  }

  private makeBoneTexture(): THREE.DataTexture {
    const t = new THREE.DataTexture(this.bones, SLOT_TEXELS, this.slotCap, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }

  // ----- slots -----
  allocSlot(): number {
    let s: number;
    if (this.freeSlots.length) {
      // lowest free slot keeps the used rows compact
      let best = 0;
      for (let i = 1; i < this.freeSlots.length; i++) if (this.freeSlots[i] < this.freeSlots[best]) best = i;
      s = this.freeSlots[best];
      this.freeSlots.splice(best, 1);
    } else {
      s = this.nextSlot++;
      if (s >= this.slotCap) this.growSlots(Math.max(this.slotCap * 2, s + 1));
    }
    this.usedSlots++;
    this.hideSlot(s);
    return s;
  }
  releaseSlot(s: number): void {
    this.hideSlot(s);
    this.freeSlots.push(s);
    this.usedSlots--;
  }
  get slotCount(): number { return this.usedSlots; }

  private growSlots(cap: number): void {
    const old = this.bones;
    this.slotCap = cap;
    this.bones = new Float32Array(cap * SLOT_TEXELS * 4);
    this.bones.set(old);
    const oldTex = this.boneTex;
    this.boneTex = this.makeBoneTexture();
    this.boneUniform.value = this.boneTex;
    oldTex.dispose();
  }

  /** Offset (in floats) of bone b of slot s inside `bones`. */
  boneOffset(s: number, b: number): number { return (s * SLOT_TEXELS + b * 3) * 4; }

  /**
   * First person: leave this slot's head parts (the bones given) out of the view the camera sees, while the shadow pass still
   * draws them. A slot of -1 shows everyone whole.
   */
  setHidden(slot: number, ...bones: number[]): void {
    let lo = 0, hi = 0; // (two 16-bit halves: exact in a float)
    for (const b of bones) { if (b < 16) lo |= 1 << b; else hi |= 1 << (b - 16); }
    this.hideUniform.value.set(slot, lo, hi, 0);
  }

  /** First person: the view-model clone's slot and the bones of it that are left out of the camera's view; it casts no shadow. -1 = none. */
  setHiddenB(slot: number, ...bones: number[]): void {
    let lo = 0, hi = 0;
    for (const b of bones) { if (b < 16) lo |= 1 << b; else hi |= 1 << (b - 16); }
    this.hideBUniform.value.set(slot, lo, hi);
  }

  /** Collapse every bone of a slot (actor invisible). */
  hideSlot(s: number): void {
    if (this.visibleSlots.delete(s)) this.repack = true;
    const o = s * SLOT_TEXELS * 4;
    this.bones.fill(0, o, o + SLOT_TEXELS * 4);
  }

  setParams(s: number, highlight: number, flash: number, extra = 0): void {
    if (!this.visibleSlots.has(s)) { this.visibleSlots.add(s); this.repack = true; }
    const o = (s * SLOT_TEXELS + PARAM_TEXEL) * 4;
    this.bones[o] = highlight; this.bones[o + 1] = flash; this.bones[o + 2] = extra;
  }

  // ----- geometry chunks -----
  /** Copy geometry into the shared buffers for a slot. boneMap remaps local bone ids. */
  addChunk(g: GeometryData, slot: number, boneMap?: ArrayLike<number>): Chunk | null {
    if (g.vertexCount === 0 || g.indexCount === 0) return null;
    let vs = this.vAlloc.alloc(g.vertexCount);
    let is = this.iAlloc.alloc(g.indexCount);
    if (vs < 0 || is < 0) {
      if (vs >= 0) this.vAlloc.release(vs, g.vertexCount);
      if (is >= 0) this.iAlloc.release(is, g.indexCount);
      this.growGeometry(g.vertexCount, g.indexCount);
      vs = this.vAlloc.alloc(g.vertexCount);
      is = this.iAlloc.alloc(g.indexCount);
      if (vs < 0 || is < 0) return null;
    }
    const pos = this.position.array as Float32Array;
    const nrm = this.normal.array as Int8Array;
    const col = this.color.array as Uint8Array;
    const skn = this.skin.array as Uint8Array;
    const slt = this.slotAttr.array as Uint16Array;
    const idx = this.indices;
    pos.set(g.position, vs * 3);
    nrm.set(g.normal, vs * 3);
    col.set(g.color, vs * 3);
    if (boneMap) {
      for (let i = 0; i < g.vertexCount; i++) {
        const o = (vs + i) * 4, si = i * 4;
        skn[o] = boneMap[g.skin[si]]; skn[o + 1] = boneMap[g.skin[si + 1]];
        skn[o + 2] = g.skin[si + 2]; skn[o + 3] = g.skin[si + 3];
      }
    } else {
      skn.set(g.skin, vs * 4);
    }
    slt.fill(slot, vs, vs + g.vertexCount);
    const wer = this.wearAttr.array as Uint16Array;
    if (g.outfit) wer.set(g.outfit, vs * 4); else wer.fill(0, vs * 4, (vs + g.vertexCount) * 4);
    for (let i = 0; i < g.indexCount; i++) idx[is + i] = g.index[i] + vs;
    this.markV(vs, g.vertexCount);
    this.repack = true;
    const chunk = { vStart: vs, vCount: g.vertexCount, iStart: is, iCount: g.indexCount, slot };
    this.chunks.add(chunk);
    return chunk;
  }

  removeChunk(c: Chunk | null): void {
    if (!c) return;
    this.chunks.delete(c);
    this.repack = true;
    this.vAlloc.release(c.vStart, c.vCount);
    this.iAlloc.release(c.iStart, c.iCount);
  }

  private markV(s: number, n: number): void {
    this.vDirty[0] = Math.min(this.vDirty[0], s); this.vDirty[1] = Math.max(this.vDirty[1], s + n);
    this.dirtyGeo = true;
  }
  private growGeometry(vNeed: number, iNeed: number): void {
    let vCap = this.vAlloc.capacity, iCap = this.iAlloc.capacity;
    while (vCap < this.vAlloc.highWater() + vNeed + 1) vCap *= 2;
    while (iCap < this.iAlloc.highWater() + iNeed + 1) iCap *= 2;
    if (vCap === this.vAlloc.capacity && iCap === this.iAlloc.capacity) { vCap *= 2; iCap *= 2; }
    const old = this.geometry;
    this.geometry = this.makeGeometry(vCap, iCap, old);
    this.vAlloc.grow(vCap);
    this.iAlloc.grow(iCap);
    this.mesh.geometry = this.geometry;
    old.dispose();
    this.vDirty = [Infinity, -Infinity];
    this.dirtyGeo = false;
  }

  /** Call once per frame after writing bones/chunks. */
  commit(): void {
    if (this.dirtyGeo) {
      if (this.vDirty[1] > this.vDirty[0]) {
        const s = this.vDirty[0], n = this.vDirty[1] - this.vDirty[0];
        this.position.addUpdateRange(s * 3, n * 3); this.position.needsUpdate = true;
        this.normal.addUpdateRange(s * 3, n * 3); this.normal.needsUpdate = true;
        this.color.addUpdateRange(s * 3, n * 3); this.color.needsUpdate = true;
        this.skin.addUpdateRange(s * 4, n * 4); this.skin.needsUpdate = true;
        this.slotAttr.addUpdateRange(s, n); this.slotAttr.needsUpdate = true;
        this.wearAttr.addUpdateRange(s * 4, n * 4); this.wearAttr.needsUpdate = true;
      }
      this.vDirty = [Infinity, -Infinity];
      this.dirtyGeo = false;
    }
    if (this.repack) {
      const dst = this.index.array as Uint32Array;
      let end = 0;
      for (const c of this.chunks) {
        if (!this.visibleSlots.has(c.slot)) continue;
        dst.set(this.indices.subarray(c.iStart, c.iStart + c.iCount), end);
        end += c.iCount;
      }
      this.geometry.setDrawRange(0, end);
      this.index.clearUpdateRanges();
      if (end) { this.index.addUpdateRange(0, end); this.index.needsUpdate = true; }
      this.repack = false;
    }
    this.boneTex.needsUpdate = true;
  }

  /** Vertices / indices currently allocated (for stats). */
  stats(): { vertices: number; triangles: number; slots: number } {
    let vFree = 0, iFree = 0;
    for (const f of this.vAlloc.free) vFree += f.count;
    for (const f of this.iAlloc.free) iFree += f.count;
    return { vertices: this.vAlloc.capacity - vFree, triangles: (this.iAlloc.capacity - iFree) / 3, slots: this.usedSlots };
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.depthMat.dispose();
    this.distMat.dispose();
    this.boneTex.dispose();
  }
}
