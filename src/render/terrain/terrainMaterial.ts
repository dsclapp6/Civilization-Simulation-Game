// Terrain material: Lambert (lights, shadows, fog, cloud shadows come from three + the atmosphere
// patch) with per-triangle sRGB colours and shader-side seasonal grass tint, patchy snow cover,
// rain wetness and the strategic-map overlay. The far variant discards fragments covered by
// detailed quadtree nodes (coverage mask).
import { GLSL_FIRE_LIT, GLSL_INDOOR, bindFireLight } from '../../assets/core/materials';
import * as THREE from 'three';
import { BUILD_TINT_PARS, createBuildAreaUniforms, type BuildAreaUniforms } from '../feedback/buildArea';
import { GLSL_SURF_PARS, SURFACE_TEX } from '../../assets/core/surfaceTextures';

/** The terrain's uniforms; the builder's land tint (BuildAreaUniforms) is shared with the strips and roads. */
export interface TerrainUniforms extends BuildAreaUniforms {
  uGrassTint: { value: THREE.Color };
  uGrassTintStrength: { value: number };
  uSnowCover: { value: number };
  uWetness: { value: number };
  uOverlay: { value: THREE.Texture | null };
  /** Smooth map colours (rgb) and woodland density (a), see map/mapOverlay.buildMapBase. */
  uMapBase: { value: THREE.Texture | null };
  uOverlayStrength: { value: number };
  uWorldSize: { value: number };
  uMask: { value: THREE.Texture | null };
  uSnowLine: { value: number };
  /** Canopy albedo for distant woodland, and the distance over which it takes over. */
  uCanopy: { value: THREE.Color };
  uCanopyDist: { value: number };
  /** How far the standing grass reaches round the camera (m): the turf under it is as dark as its roots; 0 = no grass. */
  uTurf: { value: number };
}

export function createTerrainUniforms(worldSize: number): TerrainUniforms {
  return {
    uGrassTint: { value: new THREE.Color(1, 1, 1) },
    uGrassTintStrength: { value: 0 },
    uSnowCover: { value: 0 },
    uWetness: { value: 0 },
    uOverlay: { value: null },
    uMapBase: { value: null },
    uOverlayStrength: { value: 0 },
    uWorldSize: { value: worldSize },
    uMask: { value: null },
    uSnowLine: { value: 900 },
    uCanopy: { value: new THREE.Color(0.06, 0.12, 0.03) },
    uCanopyDist: { value: 1500 },
    uTurf: { value: 0 },
    ...createBuildAreaUniforms(),
  };
}

/**
 * Photo detail on the near ground (assets/core/surfaceTextures.ts): grass or forest floor, stony soil, sand and ploughed
 * earth by the ground's weights (render/terrain/groundStyle.ts TEX_*), mapped from above; bare rock on slopes from three
 * sides; snow where the snow cover lies. The colour stays the ground's own; the photos add grain and relief.
 */
const GLSL_TERRAIN_SURF_PARS = /* glsl */ `
vec3 tsTangentToWorld(vec3 n, vec3 wn) {
  vec3 T = normalize(vec3(1.0, 0.0, 0.0) - wn * wn.x);
  vec3 B = normalize(vec3(0.0, 0.0, -1.0) + wn * wn.z);
  return T * n.x + B * n.y + wn * n.z;
}`;
const GLSL_TERRAIN_SURF = /* glsl */ `
{
  float sf = surfFadeAt(length(vViewPosition)) * (1.0 - uOverlayStrength);
  if (sf > 0.002) {
    vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    float wRock = vTMat2.w;
    float wSoil = vTMat2.x, wSand = vTMat2.y, wField = vTMat2.z;
    float wGreen = max(0.0, 1.0 - wRock - wSoil - wSand - wField);
    float fo = clamp(vTMat.w * 1.6, 0.0, 1.0);
    float keep = 1.0 - mlSnowAmt;
    float w0 = wGreen * (1.0 - fo) * keep, w1 = wGreen * fo * keep;
    float w2 = wSoil * keep, w3 = wSand * keep, w4 = wField * keep, w5 = wRock * keep, w6 = mlSnowAmt;
    vec2 uv = vec2(vTWorld.x, -vTWorld.z);
    vec3 col = vec3(0.0), nrm = vec3(0.0);
    float ws = 0.0;
    // the earth shows through worn turf, and through the litter of a wood, in ragged patches
    float worn = smoothstep(0.6, 0.86, tNoise(uv * 0.42) * 0.62 + tNoise(uv * 1.7 + 5.2) * 0.38);
    w2 += (w0 * 0.55 + w1 * 0.4) * worn; w0 *= 1.0 - 0.55 * worn; w1 *= 1.0 - 0.4 * worn;
    // where two grounds meet, stones and tufts of the one stand out of the other instead of a grey blur between them
    float hs = tNoise(uv * 5.3) * 0.6 + tNoise(uv * 13.0) * 0.4;
    vec3 ha = vec3(w0 + w1, w2, w3 + w4) + vec3(hs, 1.0 - hs, 0.5) * 0.45 * step(vec3(0.01), vec3(w0 + w1, w2, w3 + w4));
    float hm = max(ha.x, max(ha.y, ha.z)) - 0.28;
    vec3 hb = max(ha - hm, vec3(0.0));
    hb *= (w0 + w1 + w2 + w3 + w4) / max(1e-3, hb.x + hb.y + hb.z);
    float gg = hb.x / max(1e-3, w0 + w1), gf = hb.z / max(1e-3, w3 + w4);
    w0 *= gg; w1 *= gg; w2 = hb.y; w3 *= gf; w4 *= gf;
    // a photo laid in tiles shows its grid: a second copy, turned and larger, takes over in drifts
    mat2 turn = mat2(0.809, 0.588, -0.588, 0.809);
    float drift = smoothstep(0.35, 0.65, tNoise(uv * 0.31 + 2.4));
    if (w0 > 0.01) { vec2 q = surfUV(0, uv), q2 = turn * q * 0.73; col += mix(surfColor(0, q), surfColor(0, q2), drift) * w0; nrm += mix(surfRelief(0, q), surfRelief(0, q2), drift) * w0; ws += w0; }
    if (w1 > 0.01) { vec2 q = surfUV(1, uv), q2 = turn * q * 0.73; col += mix(surfColor(1, q), surfColor(1, q2), drift) * w1; nrm += mix(surfRelief(1, q), surfRelief(1, q2), drift) * w1; ws += w1; }
    if (w2 > 0.01) { vec2 q = surfUV(2, uv), q2 = turn * q * 0.73; col += mix(surfColor(2, q), surfColor(2, q2), drift) * w2; nrm += mix(surfRelief(2, q), surfRelief(2, q2), drift) * w2; ws += w2; }
    if (w3 > 0.01) { vec2 q = surfUV(3, uv); col += surfColor(3, q) * w3; nrm += surfRelief(3, q) * w3; ws += w3; }
    if (w4 > 0.01) { vec2 q = surfUV(4, uv); col += surfColor(4, q) * w4; nrm += surfRelief(4, q) * w4; ws += w4; }
    if (w6 > 0.01) { vec2 q = surfUV(6, uv); col += surfColor(6, q) * w6; nrm += surfRelief(6, q) * w6; ws += w6; }
    vec3 worldN = ws > 0.0 ? tsTangentToWorld(normalize(nrm), wn) * ws : vec3(0.0);
    if (w5 > 0.01) {
      // rock from three sides (whiteout blend), so cliffs do not smear
      vec3 bw = pow(abs(wn), vec3(4.0));
      bw /= (bw.x + bw.y + bw.z);
      vec2 ux = surfUV(5, vTWorld.zy), uy = surfUV(5, vTWorld.xz), uz = surfUV(5, vTWorld.xy);
      vec3 c = surfColor(5, ux) * bw.x + surfColor(5, uy) * bw.y + surfColor(5, uz) * bw.z;
      vec3 tx = surfRelief(5, ux), ty = surfRelief(5, uy), tz = surfRelief(5, uz);
      tx = vec3(tx.xy + wn.zy, abs(tx.z) * wn.x);
      ty = vec3(ty.xy + wn.xz, abs(ty.z) * wn.y);
      tz = vec3(tz.xy + wn.xy, abs(tz.z) * wn.z);
      vec3 rn = normalize(tx.zyx * bw.x + ty.xzy * bw.y + tz.xyz * bw.z);
      col += c * w5; worldN += rn * w5; ws += w5;
    }
    if (ws > 0.0) {
      // (worn turf takes the colour of the earth, not a green earth)
      float el = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb = mix(diffuseColor.rgb, el * vec3(1.32, 0.95, 0.62), clamp(w2 - wSoil * keep, 0.0, 1.0) * 0.75 * sf);
      diffuseColor.rgb *= mix(vec3(1.0), col / ws, sf);
      vec3 vn = normalize((viewMatrix * vec4(normalize(worldN), 0.0)).xyz);
      normal = normalize(mix(normal, vn, sf));
    }
  }
}`;

export function createTerrainMaterial(u: TerrainUniforms, far: boolean): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.name = far ? 'terrain-far' : 'terrain';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    if (!far) { Object.assign(shader.uniforms, SURFACE_TEX); bindFireLight(shader); }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aMat;
${far ? '' : 'attribute vec4 aMat2;\nvarying vec4 vTMat2;'}
varying vec4 vTMat;
varying vec3 vTWorld;
varying float vTUp;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
// colours are stored as sRGB bytes; decode to linear
vColor.rgb = vColor.rgb * (vColor.rgb * (vColor.rgb * 0.305306011 + 0.682171111) + 0.012522878);`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vTMat = aMat;
${far ? '' : 'vTMat2 = aMat2;'}
vTWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTUp = normalize(mat3(modelMatrix) * objectNormal).y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uGrassTint;
uniform float uGrassTintStrength;
uniform float uSnowCover;
uniform float uWetness;
uniform sampler2D uOverlay;
uniform sampler2D uMapBase;
uniform float uOverlayStrength;
uniform float uWorldSize;
uniform float uSnowLine;
uniform vec3 uCanopy;
uniform float uCanopyDist;
uniform float uTurf;
${far ? 'uniform sampler2D uMask;' : ''}
${BUILD_TINT_PARS}
varying vec4 vTMat;
varying vec3 vTWorld;
varying float vTUp;
${far ? '' : `varying vec4 vTMat2;\n${GLSL_SURF_PARS}\n${GLSL_TERRAIN_SURF_PARS}\n${GLSL_INDOOR}`}
float tHash(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float tNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), w.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), w.x), w.y);
}`)
      .replace('void main() {', `void main() {
${far ? `if (texture2D(uMask, vTWorld.xz / uWorldSize).r > 0.5) discard;` : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float mlBuildM = mlBuildIn(vTWorld.xz);
float mlSnowAmt = 0.0;
{
  vec3 base = diffuseColor.rgb;
  float grassW = vTMat.x;
  float forestW = vTMat.w;
  if (uOverlayStrength > 0.001) {
    // rising towards the map: smooth per-cell colours replace the per-triangle mosaic
    vec4 mb = texture2D(uMapBase, vTWorld.xz / uWorldSize);
    base = mix(base, mb.rgb, uOverlayStrength);
    grassW = mix(grassW, 0.8, uOverlayStrength);
    forestW = mix(forestW, smoothstep(0.15, 0.75, mb.a), uOverlayStrength);
  }
  float lum = dot(base, vec3(0.2126, 0.7152, 0.0722));
  base = mix(base, lum * uGrassTint, grassW * uGrassTintStrength);
  // distant woods read as canopy, not as dark floor between sparse far-LOD trees
  float camD = distance(vTWorld, cameraPosition);
  float canopy = forestW * smoothstep(uCanopyDist * 0.3, uCanopyDist * 0.95, camD);
  if (canopy > 0.001) base = mix(base, uCanopy * (0.9 + 0.2 * tNoise(vTWorld.xz * 0.02)), canopy * 0.7);
  // close to the camera: soft mottling (tufts, trodden patches) so the smooth near ground is not plastic
  float nearG = 1.0 - smoothstep(25.0, 90.0, camD);
  if (nearG > 0.0) {
    float mott = (tNoise(vTWorld.xz * 1.15) - 0.5) * 0.12 + (tNoise(vTWorld.xz * 0.27 + 7.3) - 0.5) * 0.14;
    // Dry gold at exposed crowns, cooler greens in the hollows.
    base *= 1.0 + mott * nearG * (vec3(0.45) + vec3(1.15, 0.54, -0.26) * grassW);
  }
  // turf is never one green: lush in the damp, straw where it dries out, in drifts of ten and of forty metres
  if (grassW > 0.0 && uOverlayStrength < 0.999) {
    float dry = tNoise(vTWorld.xz * 0.11 + 3.1) * 0.55 + tNoise(vTWorld.xz * 0.024 + 11.7) * 0.45;
    base *= mix(vec3(1.0), mix(vec3(0.84, 0.86, 0.72), vec3(1.2, 0.98, 0.8), smoothstep(0.28, 0.72, dry)), grassW * (1.0 - uOverlayStrength));
    // under standing grass the ground is as dark as the roots
    if (uTurf > 0.0) base *= 1.0 - 0.34 * grassW * (1.0 - forestW * 0.5) * (1.0 - smoothstep(uTurf * 0.55, uTurf, camD));
  }
  // snow: settles on flat, exposed ground first; patchy while thin; always on high peaks
  float flatness = smoothstep(0.55, 0.88, vTUp);
  float n = 0.5;
  if (uSnowCover > 0.0 || vTWorld.y > uSnowLine - 240.0) {
    n = tNoise(vTWorld.xz * 0.045) * 0.55 + tNoise(vTWorld.xz * 0.19) * 0.3 + tNoise(vTWorld.xz * 0.9) * 0.15;
  }
  float seasonal = smoothstep(1.0 - uSnowCover, 1.0 - uSnowCover + 0.2, n * 0.6 + flatness * 0.4) * flatness * vTMat.y;
  // permanent snow above the snow line clings to everything but sheer faces
  float alt = smoothstep(uSnowLine - 160.0, uSnowLine + 120.0, vTWorld.y + (n - 0.5) * 160.0);
  float snow = max(seasonal, alt * smoothstep(0.3, 0.62, vTUp));
  snow *= smoothstep(-0.3, 0.4, vTWorld.y);
  base = mix(base, vec3(0.60, 0.63, 0.69) + n * 0.09, clamp(snow, 0.0, 1.0));
  mlSnowAmt = clamp(snow, 0.0, 1.0);
  // rain: darker, slightly more saturated ground
  float wet = uWetness * vTMat.z * (1.0 - snow);
  base = mix(base, base * base * 1.6, wet * 0.35);
  base *= 1.0 - wet * 0.22;
  if (uOverlayStrength > 0.001) {
    vec4 ov = texture2D(uOverlay, vTWorld.xz / uWorldSize);
    base = mix(base, ov.rgb, ov.a * uOverlayStrength);
  }
  diffuseColor.rgb = mlBuildTint(base, mlBuildM);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${far ? '' : GLSL_TERRAIN_SURF}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += mlBuildGlow(mlBuildM);`)
      .replace('#include <opaque_fragment>', far ? '#include <opaque_fragment>' : GLSL_FIRE_LIT);
  };
  mat.customProgramCacheKey = () => (far ? 'millennia-terrain-far' : 'millennia-terrain');
  return mat;
}
