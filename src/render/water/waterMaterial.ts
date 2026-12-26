// Stylised water: faceted low-poly waves (vertex sines + derivative normals), depth tint from
// per-vertex water depth, fresnel sky reflection, sun/moon glint, shoreline foam bands and river
// flow streaks. Fog comes from the patched three.js fog chunks so water sits in the same haze.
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
  // streams thinner than ~2 px alias into bright dashes: fade them out with distance
  float px = aWidth / max(1.0, distance(wp.xyz, cameraPosition) * uPixelAngle);
  vFade = smoothstep(0.9, 2.6, px);
#else
  vFade = 1.0;
  vFlow = vec2(0.0);
  vSpeed = 0.0;
  vWidth = 0.0;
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
uniform float uPixel;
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
  if (uPixel < 0.5) {
    // the photo look: the slope of the very waves the vertices ride (above), not the flat facets between them, which lay as big squares
    float amp = uWaveAmp * smoothstep(0.0, 2.0, vDepth) * (1.0 - smoothstep(120.0, 700.0, distance(vWorld, cameraPosition)));
    float a = cos(vWorld.x * 0.13 + uTime * 1.15) * 0.065, b = cos(vWorld.z * 0.097 - uTime * 0.93 + vWorld.x * 0.031) * 0.35, c = cos((vWorld.x - vWorld.z) * 0.27 + uTime * 1.9) * 0.0405;
    n = normalize(vec3(-(a + b * 0.031 + c) * amp, 1.0, -(b * 0.097 - c) * amp));
  }
#endif
  float camDist = distance(cameraPosition, vWorld);
  // fine ripples (rain makes them busier), faded out before they alias into sparkle
  float near = 1.0 - smoothstep(25.0, 220.0, camDist);
  if (near > 0.001) {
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
  // shoreline foam: bands that roll towards the shore and break into noisy edges
  if (depth < max(0.75 * uFoamScale, 0.3)) {
  float fn = wNoise(vWorld.xz * 0.45 + uTime * 0.15) * 0.6 + wNoise(vWorld.xz * 1.7 - uTime * 0.2) * 0.4;
  float shore = 1.0 - smoothstep(0.0, 0.75 * uFoamScale, depth + fn * 0.2);
  // thin bands rolling in towards the beach, breaking up with noise
  float bands = sin(depth * 9.0 / uFoamScale - uTime * 1.8 + fn * 4.0);
  foam = shore * smoothstep(0.55, 0.95, bands * 0.5 + 0.5) * smoothstep(0.25, 0.6, fn + shore * 0.3) * 0.9;
  foam = max(foam, (1.0 - smoothstep(0.0, 0.18, depth + (fn - 0.5) * 0.12)) * 0.85);
  }
#endif
#ifdef RIVER
  // flowing streaks along the current and foam at the banks
  vec2 fp = vec2(vFlow.y * 7.0, vFlow.x * 0.6 - uTime * vSpeed * 1.2);
  float streak = wNoise(fp) * 0.6 + wNoise(fp * vec2(2.0, 3.1) + 7.0) * 0.4;
  col += uFoam * smoothstep(0.68, 0.92, streak) * 0.05 * (uAmbient + uSunColor * 0.5);
  float bank = smoothstep(0.38, 0.5, abs(vFlow.y - 0.5));
  foam = max(foam, bank * smoothstep(0.35, 0.8, streak) * 0.6 * (1.0 - smoothstep(150.0, 320.0, camDist)));
#endif
#ifndef FAR_WATER
  if (uPixel > 0.5 && camDist < 260.0) {
    // Pixel look: the shore is a crisp, ragged line in whole texels (16 a metre), never a straight seam. The
    // shallowest water breaks up so the bank shows through, a rim of foam wanders along it with the noise, and
    // the rolling foam is stepped into flat tones like the ground textures.
    vec2 tc = floor(vWorld.xz * 16.0);
    float th = wHash(tc * 0.0731 + 0.17);
    float wn = wNoise(vWorld.xz * 0.9 + uTime * 0.05) * 0.6 + wNoise(vWorld.xz * 3.1 + 5.0) * 0.4;
    float sd = depth;
#ifdef RIVER
    sd = min(sd, (0.5 - abs(vFlow.y - 0.5)) * vWidth * 0.6);
#endif
    float rim = 0.1 + wn * 0.32 + (th - 0.5) * 0.12;
    if (sd < rim * 0.4 && th < 0.65) discard;
    foam = max(floor(foam * 3.0 + th * 0.9) / 3.0, step(sd, rim) * step(0.4, th * 0.6 + wn * 0.6) * 0.9);
  }
#endif
  col = mix(col, uFoam * (uAmbient * 0.85 + uSunColor * (0.2 + ndl * 0.5)), clamp(foam, 0.0, 1.0));
  float alpha = mix(0.5, 0.93, smoothstep(0.0, 2.5, depth));
  alpha = mix(alpha, 1.0, smoothstep(4.0, 9.0, depth));
#ifdef FAR_WATER
  alpha = 1.0;
#endif
  alpha = max(alpha, foam);
  alpha = mix(alpha, 1.0, clamp(fres * 0.5, 0.0, 0.5));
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
