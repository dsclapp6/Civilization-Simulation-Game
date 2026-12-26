// The marks on the ground that lead to the followed task (player/lead.ts; docs/CLARITY.md §The way to go): small gold arrowheads
// lying on the road, bright a few steps ahead and gone in the distance, with a slow run of light the way to go. One draw call.
import * as THREE from 'three';
import type { LeadView } from '../../core/view';

const MOST = 24, HALF = 0.46, LONG = 0.85;

const VERT = /* glsl */`
attribute vec2 aUv;
attribute float aK;
varying vec2 vUv;
varying float vK;
void main() { vUv = aUv; vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */`
uniform float uTime;
uniform float uGain;
varying vec2 vUv;
varying float vK;
void main() {
  // an arrowhead: a V open behind
  float d = abs(vUv.y - 0.45 + abs(vUv.x) * 0.95);
  float a = smoothstep(0.27, 0.17, d) * smoothstep(0.95, 0.8, abs(vUv.x));
  float edge = smoothstep(0.38, 0.26, d) * smoothstep(1.0, 0.86, abs(vUv.x));
  float run = 0.5 + 0.5 * sin(vK * 26.0 - uTime * 3.2);
  float fade = smoothstep(0.0, 0.08, vK) * (1.0 - smoothstep(0.5, 1.0, vK)) * uGain;
  vec3 col = mix(vec3(0.24, 0.15, 0.03), mix(vec3(0.9, 0.62, 0.14), vec3(1.0, 0.82, 0.36), run), a);
  float o = max(a, edge * 0.7) * fade * (0.62 + 0.38 * run);
  if (o < 0.01) discard;
  gl_FragColor = vec4(col, o);
}`;

export class TrailLayer {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos = new THREE.BufferAttribute(new Float32Array(MOST * 12), 3);
  private readonly k = new THREE.BufferAttribute(new Float32Array(MOST * 4), 1);
  private readonly mat: THREE.ShaderMaterial;
  private version = -1;

  constructor(private readonly heightAt: (x: number, z: number) => number) {
    const uv = new Float32Array(MOST * 8), idx: number[] = [];
    for (let i = 0; i < MOST; i++) { uv.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8); const q = i * 4; idx.push(q, q + 1, q + 2, q, q + 2, q + 3); }
    this.geo.setAttribute('position', this.pos);
    this.geo.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    this.geo.setAttribute('aK', this.k);
    this.geo.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: { value: 0 }, uGain: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'lead-trail';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  /** `bright` 0 (night) … 1 (day): by night the marks do not glare. */
  update(v: LeadView | null, dt: number, show: boolean, bright: number): void {
    const n = v && show ? Math.min(MOST, v.n) : 0;
    this.mesh.visible = n > 0;
    if (!v || !n) return;
    this.mat.uniforms.uTime.value += dt;
    this.mat.uniforms.uGain.value = 0.5 + 0.5 * bright;
    if (v.version === this.version) return;
    this.version = v.version;
    const p = this.pos.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const x = v.marks[i * 3], z = v.marks[i * 3 + 1], yaw = v.marks[i * 3 + 2], s = Math.sin(yaw), c = Math.cos(yaw);
      let o = i * 12;
      for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const px = x + u * c * HALF + w * s * LONG, pz = z - u * s * HALF + w * c * LONG;
        p[o++] = px; p[o++] = this.heightAt(px, pz) + 0.07; p[o++] = pz;
      }
      this.k.array.fill((i + 1) / MOST, i * 4, i * 4 + 4);
    }
    this.pos.needsUpdate = true; this.k.needsUpdate = true;
    this.geo.setDrawRange(0, n * 6);
  }

  dispose(): void { this.geo.dispose(); this.mat.dispose(); }
}
