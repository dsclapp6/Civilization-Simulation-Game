// Sky reflections (docs/VISUALS-REPORT.md): a small pre-filtered environment map (PMREM) of the current sky, rebuilt every
// few seconds from the atmosphere's colours. Physically based materials (buildings, props, people) pick up a sky-tinted
// sheen from it, and metal finally reads as metal (steel and gold were flat grey with nothing to reflect).
//
// It is handed to those materials one by one (material.envMap), never as scene.environment: from three r16x on,
// scene.environment also reaches Lambert and Phong materials, where it multiplies the lit colour by the reflection, which
// darkened the terrain, roads and plants and broke their screen-door fades into black dots. The PMREM target is reused, so
// the texture object never changes and no shader is rebuilt after a material's first pickup. Kept faint: the hemisphere
// light still does the ambient work and the art's balance stays as tuned.
import * as THREE from 'three';
import type { AtmosphereState } from './atmosphere';

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */`
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float up = d.y;
  vec3 c = up > 0.0 ? mix(uHorizon, uTop, pow(clamp(up, 0.0, 1.0), 0.55)) : mix(uHorizon * 0.6 + uGround * 0.4, uGround, clamp(-up * 3.0, 0.0, 1.0));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  c += uSunCol * (pow(s, 64.0) * 6.0 + pow(s, 6.0) * 0.35) * step(0.0, up + 0.05);
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;

/** Seconds between rebuilds of the map and between sweeps for newly created materials. */
const REBUILD_S = 4;

export class SkyEnvironment {
  private readonly envScene = new THREE.Scene();
  private readonly mat: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly cubeRT = new THREE.WebGLCubeRenderTarget(32, { type: THREE.HalfFloatType, generateMipmaps: false });
  private readonly cubeCam = new THREE.CubeCamera(0.1, 10, this.cubeRT);
  private readonly pmrem: THREE.PMREMGenerator;
  private rt: THREE.WebGLRenderTarget | null = null;
  private readonly mats = new Set<THREE.MeshStandardMaterial>();
  private timer = 0;
  private enabled = true;
  private intensity = 0;
  private previousSun = new THREE.Vector3();
  private previousSky = new THREE.Vector3();
  /** Overall reflection strength (envMapIntensity at full day). */
  strength = 0.45;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: {
        uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.mat);
    this.envScene.add(this.mesh);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // debug handle for before/after captures, like __surfaceTex (tools, docs/visuals)
    (globalThis as { __skyEnv?: SkyEnvironment }).__skyEnv = this;
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (!on) {
      for (const m of this.mats) { m.envMap = null; m.needsUpdate = true; }
      this.mats.clear();
      this.rt?.dispose();
      this.rt = null;
    }
    this.timer = 0;
  }

  update(atmo: AtmosphereState, dt: number): void {
    if (!this.enabled) return;
    // dim with the night (moonlight reflections are faint) and with heavy cloud
    this.intensity = this.strength * (0.25 + 0.75 * atmo.day) * (1 - 0.35 * atmo.overcast);
    this.timer -= dt;
    if (this.timer <= 0 || !this.rt) {
      this.timer = REBUILD_S;
      // Reuse the filtered cube while time stands still or the light barely moved.
      if (!this.rt || this.previousSun.distanceToSquared(atmo.lightDir) > 0.0009 ||
          Math.abs(this.previousSky.x - atmo.skyTop.r) + Math.abs(this.previousSky.y - atmo.skyTop.g) +
          Math.abs(this.previousSky.z - atmo.skyTop.b) > 0.035) {
        this.rebuild(atmo);
        this.previousSun.copy(atmo.lightDir);
        this.previousSky.set(atmo.skyTop.r, atmo.skyTop.g, atmo.skyTop.b);
      }
      this.sweep();
    }
    for (const m of this.mats) m.envMapIntensity = this.intensity;
  }

  private rebuild(atmo: AtmosphereState): void {
    const u = this.mat.uniforms;
    (u.uTop.value as THREE.Color).copy(atmo.skyTop);
    (u.uHorizon.value as THREE.Color).copy(atmo.skyHorizon).lerp(atmo.fogColor, 0.3);
    (u.uGround.value as THREE.Color).copy(atmo.hemiGround).multiplyScalar(0.8);
    (u.uSunDir.value as THREE.Vector3).copy(atmo.lightDir);
    (u.uSunCol.value as THREE.Color).copy(atmo.lightColor).multiplyScalar(Math.min(1.5, atmo.lightIntensity * 0.4) * (1 - atmo.overcast * 0.8));
    this.cubeCam.update(this.renderer, this.envScene);
    // the first call allocates the target; later calls refill the same one, so materials keep the same texture
    this.rt = this.pmrem.fromCubemap(this.cubeRT.texture, this.rt);
  }

  /** Hands the map to physically based materials that have none of their own (new buildings, people, props). */
  private sweep(): void {
    const tex = this.rt!.texture;
    this.scene.traverse((o) => {
      const mm = (o as THREE.Mesh).material;
      if (!mm) return;
      for (const m of Array.isArray(mm) ? mm : [mm]) {
        const s = m as THREE.MeshStandardMaterial;
        if (!s.isMeshStandardMaterial || this.mats.has(s) || s.envMap) continue;
        s.envMap = tex;
        s.envMapIntensity = this.intensity;
        s.needsUpdate = true;
        this.mats.add(s);
      }
    });
  }

  dispose(): void {
    for (const m of this.mats) m.envMap = null;
    this.mats.clear();
    this.rt?.dispose();
    this.cubeRT.dispose();
    this.pmrem.dispose();
    this.mat.dispose();
    this.mesh.geometry.dispose();
  }
}
