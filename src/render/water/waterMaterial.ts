// Stylised water: faceted low-poly waves (vertex sines + derivative normals), depth tint from
// per-vertex water depth, fresnel sky reflection, sun/moon glint and shoreline foam bands. A river's surface is carried by its
// current: two copies of the ripples slide downstream in turn, each let go before the difference in speed between the middle and the
// banks can stretch it (one copy moved by time × speed tore, after some minutes of play, into white specks from bank to bank). Shallow
// water is clear to its bed, with light playing on the stones; foam only where it is a hand deep and quick, and thin along the bank.
// Fog comes from the patched three.js fog chunks so water sits in the same haze.
import * as THREE from 'three';
import { atmoUniforms } from '../sky/atmospherePatch';

export type WaterKind = 'sea' | 'lake' | 'river' | 'far';

export interface WaterShared {
  uTime: { value: number };
  uShallow: { value: THREE.Color };
  uDeep: { value: THREE.Color };
  uFoam: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uAmbient: { value: THREE.Color };
  uSkyTop: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uRain: { value: number };
  /** Specular glint strength: full under the sun, damped under the moon (no sparkle in the dark). */
  uGlint: { value: number };
  uWorldSize: { value: number };
  uMask: { value: THREE.Texture | null };
  uDepthTex: { value: THREE.Texture | null };
  /** Valheim pass: 1 in the pixel look (crisp, ragged shore line in whole texels), 0 in the photo look. */
  uPixel: { value: number };
}

export function createWaterShared(worldSize: number): WaterShared {
  return {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color() },
    uDeep: { value: new THREE.Color() },
    uFoam: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uAmbient: { value: new THREE.Color() },
    uSkyTop: { value: new THREE.Color() },
    uSkyHorizon: { value: new THREE.Color() },
    uRain: { value: 0 },
    uGlint: { value: 1 },
    uWorldSize: { value: worldSize },
    uMask: { value: null },
    uDepthTex: { value: null },
    uPixel: { value: 0 },
  };
}

const VERTEX = /* glsl */`
attribute float aDepth;
attribute vec2 aFlow;
attribute float aSpeed;
attribute float aWidth;
attribute vec2 aDir;
varying vec2 vDir;
uniform float uTime;
uniform float uPixelAngle;
varying float vWidth;
varying float vFade;
uniform float uWaveAmp;
uniform float uWorldSize;
uniform sampler2D uDepthTex;
varying vec3 vWorld;
varying float vDepth;
varying vec2 vFlow;
varying float vSpeed;
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
#ifdef FAR_WATER
  float d = 40.0;
#else
  float d = aDepth;
#endif
  float distFade = 1.0 - smoothstep(120.0, 700.0, distance(wp.xyz, cameraPosition));
  float amp = uWaveAmp * smoothstep(0.0, 2.0, d) * distFade;
  float w = sin(wp.x * 0.13 + uTime * 1.15) * 0.5
          + sin(wp.z * 0.097 - uTime * 0.93 + wp.x * 0.031) * 0.35
          + sin((wp.x - wp.z) * 0.27 + uTime * 1.9) * 0.15;
  wp.y += w * amp;
#ifdef RIVER
  // coarse distant terrain tiles cut through narrow channels; ride a little higher far away so
  // rivers stay continuous lines instead of breaking into dashes (sub-pixel vertically)
  wp.y += clamp((distance(wp.xyz, cameraPosition) - 250.0) * 0.0012, 0.0, 6.0);
#endif
  vWorld = wp.xyz;
  vDepth = d;
#ifdef RIVER
  vFlow = aFlow;
  vSpeed = aSpeed;
  vWidth = aWidth;
  vDir = aDir;
  // streams thinner than ~2 px alias into bright dashes: fade them out with distance
  float px = aWidth / max(1.0, distance(wp.xyz, cameraPosition) * uPixelAngle);
  vFade = smoothstep(0.9, 2.6, px);
#else
  vFade = 1.0;
  vFlow = vec2(0.0);
  vSpeed = 0.0;
  vWidth = 0.0;
  vDir = vec2(1.0, 0.0);
#endif
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;

const FRAGMENT = /* glsl */`
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uRain;
uniform float uGlint;
varying float vFade;
uniform float uFoamScale;
uniform vec3 uTint;
uniform float uWorldSize;
uniform sampler2D uMask;
uniform sampler2D uDepthTex;
varying vec3 vWorld;
varying float vDepth;
varying vec2 vFlow;
varying float vSpeed;
varying float vWidth;
varying vec2 vDir;
uniform float uWaveAmp;
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
// (kept small before it is multiplied: far from the map's corner the old one lost its digits, neighbouring cells no longer agreed on the
// corner they share, and the lakes lay in big squares)
float wHash(vec2 p) { p = mod(p, 289.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
#ifdef RIVER
// the skin of running water: long ripples lying across the current and short ones among them (q: metres along and across)
float wRun(vec2 q) { return wNoise(q * vec2(1.5, 0.7)) * 0.55 + wNoise(q * vec2(3.7, 1.9) + 11.0) * 0.3 + wNoise(q * vec2(8.3, 5.1) + 5.0) * 0.15; }
#endif
void main() {
  #include <logdepthbuf_fragment>
#ifdef FAR_WATER
  vec2 wuv = vWorld.xz / uWorldSize;
  if (wuv.x > 0.0 && wuv.y > 0.0 && wuv.x < 1.0 && wuv.y < 1.0 && texture2D(uMask, wuv).r > 0.5) discard;
  float depth = texture2D(uDepthTex, clamp(wuv, 0.0, 1.0)).r * 40.0;
  vec3 n = vec3(0.0, 1.0, 0.0);
#else
  float depth = max(vDepth, 0.0);
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.0) n = -n;
  {
    // the slope of the very waves the vertices ride (above), not the flat facets between them, which lay as big squares
    float amp = uWaveAmp * smoothstep(0.0, 2.0, vDepth) * (1.0 - smoothstep(120.0, 700.0, distance(vWorld, cameraPosition)));
    float a = cos(vWorld.x * 0.13 + uTime * 1.15) * 0.065, b = cos(vWorld.z * 0.097 - uTime * 0.93 + vWorld.x * 0.031) * 0.35, c = cos((vWorld.x - vWorld.z) * 0.27 + uTime * 1.9) * 0.0405;
    n = normalize(vec3(-(a + b * 0.031 + c) * amp, 1.0, -(b * 0.097 - c) * amp));
  }
#endif
  float camDist = distance(cameraPosition, vWorld);
  // fine ripples (rain makes them busier), faded out before they alias into sparkle
  float near = 1.0 - smoothstep(25.0, 220.0, camDist);
#ifdef RIVER
  // (metres along the stream and across it; the middle runs faster than the banks)
  float side = clamp(abs(vFlow.y - 0.5) * 2.0, 0.0, 1.0);
  vec2 fq = vec2(vFlow.x, (vFlow.y - 0.5) * vWidth * 1.44);
  float run = vSpeed * mix(1.15, 0.35, side * side) + 0.25;
  const float CYCLE = 2.4;
  float ph = uTime / CYCLE, pa = fract(ph), pb = fract(ph + 0.5);
  vec2 qa = fq - vec2(run * CYCLE * (pa - 0.5), 0.0) + vec2(17.3, 9.1) * mod(floor(ph), 37.0);
  vec2 qb = fq - vec2(run * CYCLE * (pb - 0.5), 0.0) + vec2(23.9, 5.7) * mod(floor(ph + 0.5), 41.0) + 53.0;
  float wb = abs(1.0 - 2.0 * pa);
  float skin = 0.5;
  if (near > 0.001) {
    const float E = 0.09;
    float ha = wRun(qa), hb = wRun(qb);
    skin = mix(ha, hb, wb);
    vec2 gr = mix(vec2(wRun(qa + vec2(E, 0.0)), wRun(qa + vec2(0.0, E))) - ha, vec2(wRun(qb + vec2(E, 0.0)), wRun(qb + vec2(0.0, E))) - hb, wb) / E;
    // quicker and shallower water is the more broken
    float rough = (0.12 + 0.08 * clamp(vSpeed - 0.6, 0.0, 2.0)) * mix(1.3, 0.8, smoothstep(0.1, 0.9, depth)) * near * (1.0 - 0.6 * smoothstep(12.0, 90.0, camDist));
    vec2 g2 = gr.x * vDir + gr.y * vec2(-vDir.y, vDir.x);
    n = normalize(n - vec3(g2.x, 0.0, g2.y) * rough);
  }
  if (near > 0.001 && uRain > 0.01) {
#else
  if (near > 0.001) {
#endif
  vec2 rp = vWorld.xz * (0.35 + uRain * 0.6) + vec2(uTime * 0.21, -uTime * 0.17);
  vec2 rg = vec2(wNoise(rp) - wNoise(rp + vec2(0.37, 0.0)), wNoise(rp) - wNoise(rp + vec2(0.0, 0.37)));
  n = normalize(n + vec3(rg.x, 0.0, rg.y) * (0.3 + uRain * 0.8) * near);
  }
  // broad swells keep distant water from looking like a mirror
  vec2 bp = vWorld.xz / 160.0 + vec2(uTime * 0.01, uTime * 0.008);
  vec2 bg = vec2(wNoise(bp) - wNoise(bp + vec2(0.5, 0.0)), wNoise(bp) - wNoise(bp + vec2(0.0, 0.5)));
  n = normalize(n + vec3(bg.x, 0.0, bg.y) * 0.18);
  vec3 V = normalize(cameraPosition - vWorld);
  float deepT = 1.0 - exp(-depth / 3.2);
  vec3 body = mix(uShallow, uDeep, deepT) * uTint;
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 col = body * (uAmbient * 0.75 + uSunColor * (0.25 + ndl * 0.35));
  vec3 R = reflect(-V, n);
  vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.35));
  float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
  col = mix(col, sky, clamp(fres, 0.0, 1.0) * 0.74);
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(n, H), 0.0), 220.0) * (0.4 + 0.6 * near);
  col += uSunColor * spec * 2.6 * uGlint;
  float foam = 0.0;
#ifndef FAR_WATER
#ifndef RIVER
  // shoreline foam: bands that roll towards the shore and break into noisy edges
  if (depth < max(0.75 * uFoamScale, 0.3)) {
  float fn = wNoise(vWorld.xz * 0.45 + uTime * 0.15) * 0.6 + wNoise(vWorld.xz * 1.7 - uTime * 0.2) * 0.4;
  float shore = 1.0 - smoothstep(0.0, 0.75 * uFoamScale, depth + fn * 0.2);
  // thin bands rolling in towards the beach, breaking up with noise
  float bands = sin(depth * 9.0 / uFoamScale - uTime * 1.8 + fn * 4.0);
  foam = shore * smoothstep(0.55, 0.95, bands * 0.5 + 0.5) * smoothstep(0.25, 0.6, fn + shore * 0.3) * 0.75;
  foam = max(foam, (1.0 - smoothstep(0.0, 0.12, depth + (fn - 0.5) * 0.12)) * 0.5 * min(1.0, uFoamScale));
  }
#else
  // light and dark threads drawn out along the current
  if (near > 0.001) {
    float thread = mix(wNoise(qa * vec2(0.55, 3.4)), wNoise(qb * vec2(0.55, 3.4)), wb);
    col *= 1.0 + (thread - 0.5) * 0.22 * near;
    // riffles: over stones and in quick water the crests break white, a few at a time; a thread of it wanders along the bank
    float quick = clamp((vSpeed - 0.75) * 0.55, 0.0, 1.0), shoal = 1.0 - smoothstep(0.08, 0.34, depth);
    foam = smoothstep(0.74, 0.9, skin + 0.12 * thread) * (0.12 + 0.55 * quick + 0.18 * shoal) * near;
    foam = max(foam, (1.0 - smoothstep(0.015, 0.07, abs(vDepth - 0.045))) * smoothstep(0.5, 0.8, thread) * 0.3 * near);
  }
#endif
  // the net of light that the ripples throw on a bed one can see
  if (depth < 1.1 && near > 0.2) {
    vec2 cq = vWorld.xz * 1.7 + n.xz * 1.5;
    float c1 = abs(wNoise(cq + vec2(uTime * 0.31, uTime * 0.22)) - 0.5), c2 = abs(wNoise(cq * 1.3 - vec2(uTime * 0.27, uTime * 0.35) + 31.0) - 0.5);
    float net = (2.0 - smoothstep(0.0, 0.1, c1) - smoothstep(0.0, 0.1, c2)) * 0.6;
    col += uSunColor * net * 0.09 * uGlint * smoothstep(0.03, 0.2, depth) * (1.0 - smoothstep(0.5, 1.1, depth)) * near;
  }
#endif
  col = mix(col, uFoam * (uAmbient * 0.85 + uSunColor * (0.2 + ndl * 0.5)), clamp(foam, 0.0, 1.0));
#ifdef RIVER
  float alpha = mix(0.3, 0.94, smoothstep(0.0, 1.3, depth));
#else
  float alpha = mix(0.5, 0.93, smoothstep(0.0, 2.5, depth));
#endif
  alpha = mix(alpha, 1.0, smoothstep(4.0, 9.0, depth));
#ifdef FAR_WATER
  alpha = 1.0;
#endif
  alpha = max(alpha, foam);
  alpha = mix(alpha, 1.0, clamp(fres * 0.5, 0.0, 0.5));
#ifndef FAR_WATER
  // no seam where it meets the bank: the last finger's breadth thins out to nothing
  alpha *= smoothstep(-0.03, 0.05, vDepth);
#endif
  alpha *= vFade;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createWaterMaterial(kind: WaterKind, shared: WaterShared): THREE.ShaderMaterial {
  const defines: Record<string, string> = {};
  if (kind === 'river') defines.RIVER = '';
  if (kind === 'far') defines.FAR_WATER = '';
  const mat = new THREE.ShaderMaterial({
    name: `water-${kind}`,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    defines,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide, // (seen from below by one who dives)
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uWaveAmp: { value: kind === 'sea' ? 0.22 : kind === 'lake' ? 0.07 : kind === 'river' ? 0.04 : 0 },
      uFoamScale: { value: kind === 'sea' ? 1 : kind === 'lake' ? 0.6 : 0.5 },
      // radians per pixel (set from the camera each frame)
      uPixelAngle: { value: 0.0013 },
      // rivers run greener and darker than open water
      uTint: { value: kind === 'river' ? new THREE.Color(0.62, 0.78, 0.7) : kind === 'lake' ? new THREE.Color(0.85, 0.94, 0.92) : new THREE.Color(1, 1, 1) },
    }]),
  });
  Object.assign(mat.uniforms, shared, atmoUniforms);
  return mat;
}
