// The picture's last steps, and the resolution it is drawn at (docs/BROWSER-ENGINE.md §Frame budget).
//
//   world (HDR, multisampled, at the world's own resolution)
//     → glow: what is truly bright, blurred down and up a short chain of small targets
//     → finish: glow, colour grade, vignette, tone mapping and sRGB in one pass
//     → screen: straight when the world is drawn at the screen's resolution, else enlarged by a sharp filter and sharpened
//
// The game's pictures are limited by the number of pixels shaded, so the world's resolution is what gives way when the graphics
// card falls behind (render/pacing.ts); the canvas, and with it the size of a screen pixel, never changes. It used to be five
// full-screen passes over a half-float picture: on a laptop's graphics that alone was 12 ms of a 42 ms frame.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export interface PostSettings {
  /** Samples per pixel of the world's target (edges). */
  samples: number;
  bloom: boolean;
  /** Sharpening of the finished picture, 0..1. */
  sharpen: number;
}

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** First step of the glow: only what is brighter than the white of the scene, at a quarter of the size. */
const BRIGHT = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 pick(vec2 o) {
  // (a clamp, not a comparison: one pixel that is not a number would be blurred over the whole picture)
  vec3 c = min(max(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(0.0)), vec3(24.0));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return c * smoothstep(0.85, 0.95, l);
}
void main() {
  gl_FragColor = vec4((pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0))) * 0.25, 1.0);
}`;

/** Down a step: five taps between texels. */
const DOWN = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

/** Up a step: a tent of eight taps, added to what is there. */
const UP = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-2.0, 0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + uTexel * vec2(0.0, -2.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0, 2.0)).rgb;
  c += (texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb) * 2.0;
  c += (texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0, 1.0);
}`;

const FINISH = /* glsl */`
uniform sampler2D tSrc;
uniform sampler2D tGlow;
uniform float uGlow;
uniform float uVignette;
uniform float uWarmth;
uniform float uSaturation;
uniform float uExposure;
varying vec2 vUv;
vec3 fit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
// three.js's own filmic curve (ACESFilmicToneMapping), as the materials use it when nothing comes after them
vec3 aces(vec3 color) {
  const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color *= uExposure / 0.6;
  return clamp(outM * fit(inM * color), 0.0, 1.0);
}
vec3 srgb(vec3 c) { return mix(1.055 * pow(c, vec3(0.41666)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
void main() {
  vec3 c = max(texture2D(tSrc, vUv).rgb, vec3(0.0));
  #ifdef GLOW
  c += texture2D(tGlow, vUv).rgb * uGlow;
  #endif
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, uSaturation), vec3(0.0));
  c *= vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.3, 1.0 - uWarmth * 1.1);
  vec2 d = vUv - 0.5;
  c *= 1.0 - uVignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
  c = srgb(aces(c));
  // half a step of noise, so that a slow gradient (a night sky) does not band
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

/**
 * To the screen. Catmull-Rom enlargement in nine bilinear taps, held within the nearest texels so that no edge rings, then a
 * contrast-adaptive sharpening against the four neighbours: less where the contrast is already strong.
 */
const SCREEN = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uSize;
uniform float uSharpen;
varying vec2 vUv;
void main() {
  vec2 inv = 1.0 / uSize;
  #ifdef ENLARGE
  vec2 p = vUv * uSize;
  vec2 tc = floor(p - 0.5) + 0.5;
  vec2 f = p - tc;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (tc - 1.0) * inv, t3 = (tc + 2.0) * inv, t12 = (tc + w2 / w12) * inv;
  vec3 up = texture2D(tSrc, vec2(t12.x, t0.y)).rgb, dn = texture2D(tSrc, vec2(t12.x, t3.y)).rgb;
  vec3 lf = texture2D(tSrc, vec2(t0.x, t12.y)).rgb, rt = texture2D(tSrc, vec2(t3.x, t12.y)).rgb;
  vec3 mid = texture2D(tSrc, t12).rgb;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, c2 = w3.x * w12.y, d = w12.x * w3.y;
  vec3 c = (up * a + lf * b + mid * m + rt * c2 + dn * d) / (a + b + m + c2 + d);
  // the four texels around the point bound it
  vec3 q0 = texture2D(tSrc, tc * inv).rgb, q1 = texture2D(tSrc, (tc + vec2(1.0, 0.0)) * inv).rgb;
  vec3 q2 = texture2D(tSrc, (tc + vec2(0.0, 1.0)) * inv).rgb, q3 = texture2D(tSrc, (tc + 1.0) * inv).rgb;
  vec3 lo = min(min(q0, q1), min(q2, q3)), hi = max(max(q0, q1), max(q2, q3));
  c = clamp(c, lo, hi);
  vec3 n = up, s = dn, e = rt, w = lf;
  #else
  vec3 c = texture2D(tSrc, vUv).rgb;
  vec3 n = texture2D(tSrc, vUv + vec2(0.0, inv.y)).rgb, s = texture2D(tSrc, vUv - vec2(0.0, inv.y)).rgb;
  vec3 e = texture2D(tSrc, vUv + vec2(inv.x, 0.0)).rgb, w = texture2D(tSrc, vUv - vec2(inv.x, 0.0)).rgb;
  vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
  #endif
  vec3 amp = clamp(min(lo, 1.0 - hi) / max(hi, vec3(1e-4)), 0.0, 1.0);
  vec3 k = -sqrt(amp) * 0.2 * uSharpen;
  gl_FragColor = vec4(clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0), 1.0);
}`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string> = {}, blending: THREE.Blending = THREE.NoBlending): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines, blending, depthTest: false, depthWrite: false, toneMapped: false, fog: false });

const LEVELS = 4;

/**
 * Whatever hides much and is never seen through (the walls and roofs of near buildings) is on this layer too: its depth is laid
 * down before anything is shaded, so nothing behind it costs more than a depth test. The lights are on it as well, or the lit
 * materials would look their programs up again every frame.
 */
export const OCCLUDERS = 5;

export class PostFx {
  /** Pixels the world is drawn at, and the screen's. */
  readonly world: [number, number] = [1, 1];
  readonly screen: [number, number] = [1, 1];
  private readonly target: THREE.WebGLRenderTarget;
  private readonly shown: THREE.WebGLRenderTarget;
  private readonly glow: THREE.WebGLRenderTarget[] = [];
  private readonly bright = pass(BRIGHT, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private readonly down = pass(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private readonly up = pass(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, {}, THREE.AdditiveBlending);
  private readonly finish: THREE.ShaderMaterial;
  private readonly enlarge: THREE.ShaderMaterial;
  private readonly sharper: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();
  /** Depth alone, pushed back a hair: the surface itself must pass its own test, whatever the compiler made of its shader. */
  private readonly depth = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, fog: false });
  private settings: PostSettings;
  /** Lay down the depth of the occluders first (off under the ground, where nothing is on their layer). */
  occluders = true;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.Camera, settings: PostSettings) {
    this.settings = settings;
    // eleven bits a channel hold the scene's light in half the memory traffic of a half-float picture
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: settings.samples, depthBuffer: true });
    this.target.texture.name = 'world';
    this.shown = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    for (let i = 0; i < LEVELS; i++) this.glow.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, depthBuffer: false }));
    this.finish = pass(FINISH, {
      tSrc: { value: this.target.texture }, tGlow: { value: this.glow[0].texture }, uGlow: { value: 0.22 }, uVignette: { value: 0.32 },
      uWarmth: { value: 0 }, uSaturation: { value: 1 }, uExposure: { value: 1 },
    }, settings.bloom ? { GLOW: '' } : {});
    const u = { tSrc: { value: this.shown.texture }, uSize: { value: new THREE.Vector2(1, 1) }, uSharpen: { value: settings.sharpen } };
    this.enlarge = pass(SCREEN, u, { ENLARGE: '' });
    this.sharper = pass(SCREEN, u);
  }

  /** Where the world is drawn (its programs are made for it). */
  get worldTarget(): THREE.WebGLRenderTarget { return this.target; }

  configure(s: PostSettings): void {
    if (s.samples !== this.settings.samples) { this.target.samples = s.samples; this.target.dispose(); }
    if (s.bloom !== this.settings.bloom) { this.finish.defines = s.bloom ? { GLOW: '' } : {}; this.finish.needsUpdate = true; }
    this.settings = s;
  }

  /** @param ratio screen pixels per CSS pixel; @param scale the world's resolution as a part of the screen's (each way) */
  setSize(w: number, h: number, ratio: number, scale: number): void {
    const sw = Math.max(1, Math.floor(w * ratio)), sh = Math.max(1, Math.floor(h * ratio));
    const iw = Math.max(1, Math.round(sw * scale)), ih = Math.max(1, Math.round(sh * scale));
    this.screen[0] = sw; this.screen[1] = sh;
    if (iw === this.world[0] && ih === this.world[1]) return;
    this.world[0] = iw; this.world[1] = ih;
    this.target.setSize(iw, ih);
    this.shown.setSize(iw, ih);
    let gw = iw, gh = ih;
    for (let i = 0; i < LEVELS; i++) {
      gw = Math.max(1, Math.round(gw / (i ? 2 : 4)));
      gh = Math.max(1, Math.round(gh / (i ? 2 : 4)));
      this.glow[i].setSize(gw, gh);
    }
  }

  update(dusk: number, night: number): void {
    const u = this.finish.uniforms;
    u.uWarmth.value = dusk * 0.14 - night * 0.02;
    u.uSaturation.value = 1.0 + dusk * 0.12 - night * 0.08;
    u.uGlow.value = 0.22 + night * 0.2 + dusk * 0.06;
  }

  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, src?: THREE.WebGLRenderTarget): void {
    if (src) {
      m.uniforms.tSrc.value = src.texture;
      (m.uniforms.uTexel.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
    }
    this.renderer.setRenderTarget(to);
    this.quad.material = m;
    this.quad.render(this.renderer);
  }

  render(): void {
    const r = this.renderer;
    const clear = r.autoClear, s = this.scene, c = this.camera;
    r.setRenderTarget(this.target);
    if (this.occluders) {
      const mask = c.layers.mask, shadows = r.shadowMap.autoUpdate;
      c.layers.set(OCCLUDERS);
      s.overrideMaterial = this.depth;
      r.shadowMap.autoUpdate = false;
      r.render(s, c);
      r.shadowMap.autoUpdate = shadows;
      s.overrideMaterial = null;
      c.layers.mask = mask;
      r.autoClear = false;
      s.matrixWorldAutoUpdate = false;
    }
    r.render(s, c);
    s.matrixWorldAutoUpdate = true;
    r.autoClear = false;
    if (this.settings.bloom) {
      this.draw(this.bright, this.glow[0], this.target);
      for (let i = 1; i < LEVELS; i++) this.draw(this.down, this.glow[i], this.glow[i - 1]);
      for (let i = LEVELS - 1; i > 0; i--) this.draw(this.up, this.glow[i - 1], this.glow[i]);
    }
    this.finish.uniforms.uExposure.value = r.toneMappingExposure;
    const same = this.world[0] === this.screen[0] && this.world[1] === this.screen[1];
    if (same && this.settings.sharpen <= 0) this.draw(this.finish, null);
    else {
      this.draw(this.finish, this.shown);
      (this.enlarge.uniforms.uSize.value as THREE.Vector2).set(this.world[0], this.world[1]);
      // the smaller the picture was, the more it is sharpened
      this.enlarge.uniforms.uSharpen.value = same ? this.settings.sharpen : Math.min(1, this.settings.sharpen + 0.25 + (1 - this.world[0] / this.screen[0]) * 0.8);
      this.draw(same ? this.sharper : this.enlarge, null);
    }
    r.setRenderTarget(null);
    r.autoClear = clear;
  }

  dispose(): void {
    this.target.dispose();
    this.shown.dispose();
    for (const g of this.glow) g.dispose();
    for (const m of [this.bright, this.down, this.up, this.finish, this.enlarge, this.sharper]) m.dispose();
    this.quad.dispose();
    this.depth.dispose();
  }
}
