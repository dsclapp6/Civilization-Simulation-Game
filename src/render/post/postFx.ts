// High-quality post chain: HDR render (MSAA) → subtle bloom → colour grade + vignette → output
// (ACES tone mapping + sRGB happen in OutputPass from the renderer settings).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  name: 'MillenniaGrade',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVignette: { value: 0.32 },
    uWarmth: { value: 0.0 },
    uSaturation: { value: 1.06 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uWarmth;
    uniform float uSaturation;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSaturation);
      c.rgb *= vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.3, 1.0 - uWarmth * 1.1);
      vec2 d = vUv - 0.5;
      float v = 1.0 - uVignette * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      gl_FragColor = vec4(c.rgb * v, c.a);
    }`,
};

/**
 * Contrast-adaptive sharpening (after AMD's CAS, simplified): each pixel is pushed away from the mean of its four neighbours by an
 * amount that falls where the neighbourhood already has strong contrast, so flat faces and silhouettes get crisp without halos.
 * Runs last, on display-referred colour.
 */
const SharpenShader = {
  name: 'MillenniaSharpen',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
    uAmount: { value: 0.35 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    uniform float uAmount;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb;
      vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb;
      vec3 w = texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb;
      vec3 mn = min(c.rgb, min(min(n, s), min(e, w)));
      vec3 mx = max(c.rgb, max(max(n, s), max(e, w)));
      // headroom to the nearer limit: little where the contrast is already strong
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
      vec3 wgt = -sqrt(amp) * mix(0.125, 0.2, uAmount);
      vec3 outc = (c.rgb + (n + s + e + w) * wgt) / (1.0 + 4.0 * wgt);
      gl_FragColor = vec4(clamp(outc, 0.0, 1.0), c.a);
    }`,
};

export class PostFx {
  readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly output: OutputPass;
  private readonly sharpen: ShaderPass | null;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number, sharpen = 0) {
    const rt = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.55, 0.92);
    this.grade = new ShaderPass(GradeShader);
    this.output = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
    this.composer.addPass(this.output);
    this.sharpen = sharpen > 0 ? new ShaderPass(SharpenShader) : null;
    if (this.sharpen) {
      this.sharpen.uniforms.uAmount.value = sharpen;
      this.composer.addPass(this.sharpen);
    }
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    if (this.sharpen) (this.sharpen.uniforms.uTexel.value as THREE.Vector2).set(1 / Math.max(1, w * pixelRatio), 1 / Math.max(1, h * pixelRatio));
  }

  update(dusk: number, night: number): void {
    this.grade.uniforms.uWarmth.value = dusk * 0.14 - night * 0.02;
    this.grade.uniforms.uSaturation.value = 1.05 + dusk * 0.14 - night * 0.08;
    this.bloom.strength = 0.22 + night * 0.25 + dusk * 0.08;
  }

  render(dt: number): void {
    this.composer.render(dt);
  }

  dispose(): void {
    this.bloom.dispose();
    this.grade.dispose?.();
    this.output.dispose();
    this.sharpen?.dispose?.();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this.composer.dispose();
  }
}
