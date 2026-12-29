// Fire you can see by (docs/HERO.md §Fire and light): the torches of a place on their posts, walls and iron baskets, the campfires,
// the torch in a hand and the arrows whose heads burn. Four draw calls or so, whatever their number: the posts as instanced props,
// every flame a card that turns to the eye, a pool of light on the ground under each; and the few nearest light the walls and the
// people about them through the same four lights the hearths use indoors (assets/core/materials.ts INDOOR_LIGHTS). A flame sways,
// it does not flicker: light that jumps about tires the eye.
import * as THREE from 'three';
import { INDOOR_LIGHTS } from '../../assets/core/materials';
import type { AssetLibrary, PropKind } from '../../assets/types';
import { hash01 } from '../../core/math';
import type { CharacterDrawItem, ProjectileDrawItem, TorchForm, TorchView, WorldPropView } from '../../core/view';

/** The flame's foot in a torch model's own space, its size, how far its light goes on the ground and on walls (m), and how bright. */
const TORCH: Record<TorchForm, { kind: PropKind; y: number; z: number; size: number; pool: number; light: number; k: number }> = {
  post: { kind: 'torch_post', y: 2.28, z: 0.39, size: 0.46, pool: 5.6, light: 10, k: 1.25 },
  wall: { kind: 'torch_wall', y: 2.7, z: 0.38, size: 0.46, pool: 5.2, light: 10, k: 1.2 },
  basket: { kind: 'torch_basket', y: 1.32, z: 0, size: 0.82, pool: 6.8, light: 11, k: 1.05 },
};
const FIRES: ReadonlyMap<string, { y: number; size: number }> = new Map([['campfire', { y: 0.12, size: 0.95 }], ['cauldron', { y: 0.05, size: 0.5 }]]);
const MAX_FLAMES = 256, MAX_POOLS = 128;
/** Flames are drawn this far off (m); pools and lights nearer. */
const FAR = 230, POOL_FAR = 120, LIGHT_FAR = 30;

const FLAME_VERT = /* glsl */`
attribute vec4 aAt;
attribute float aSeed;
varying vec2 vUv;
varying float vSeed;
void main() {
  vUv = vec2(position.x * 2.0, position.y);
  vSeed = aSeed;
  // a card on its foot, turned about its height to the eye
  vec2 d = cameraPosition.xz - aAt.xz;
  vec2 f = d / max(length(d), 1e-3);
  vec3 p = aAt.xyz + vec3(f.y, 0.0, -f.x) * position.x * aAt.w * 0.72 + vec3(0.0, position.y * aAt.w, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FLAME_FRAG = /* glsl */`
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
void main() {
  float t = uTime * 1.15 + vSeed * 31.0;
  // drawn on a coarse grid, like every other surface of this world
  vec2 g = vec2(7.0, 11.0);
  vec2 q = vec2((floor(vUv.x * g.x * 0.5) + 0.5) / (g.x * 0.5), (floor(vUv.y * g.y) + 0.5) / g.y);
  float x = q.x + (sin(t * 1.9 + q.y * 3.2) * 0.2 + sin(t * 3.3 + q.y * 6.0) * 0.09) * q.y;
  float tall = 0.88 + 0.08 * sin(t * 1.4) + 0.05 * sin(t * 2.9 + 1.0);
  float y = q.y / tall;
  if (y > 1.0) discard;
  float w = 0.86 * sqrt(clamp(y * 3.4 + 0.12, 0.0, 1.0)) * pow(1.0 - y, 0.8);
  float e = 1.0 - abs(x) / max(w, 1e-3);
  if (e < 0.0) discard;
  float heart = e - y * 0.75;
  vec3 c = heart > 0.38 ? vec3(1.0, 0.84, 0.42) * 2.3 : heart > 0.02 ? vec3(1.0, 0.52, 0.11) * 1.9 : vec3(0.95, 0.26, 0.04) * 1.45;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const POOL_VERT = /* glsl */`
varying vec2 vUv;
varying vec2 vK;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  float up = abs(normalize(cameraPosition - wp.xyz).y);
  vK = vec2(instanceColor.r * smoothstep(0.02, 0.2, up), instanceColor.g);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const POOL_FRAG = /* glsl */`
uniform float uTime;
varying vec2 vUv;
varying vec2 vK;
void main() {
  float r = length(vUv);
  float a = pow(max(0.0, 1.0 - r), 1.9) * vK.x * (0.96 + 0.04 * sin(uTime * 1.6 + vK.y));
  gl_FragColor = vec4(vec3(1.0, 0.5, 0.17) * a * 0.34, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Source { x: number; y: number; z: number; size: number; seed: number; pool: number; light: number; k: number; /** The ground under it, and its lie. */ gy: number; nx: number; nz: number; /** Lit at this darkness. */ at: number }
interface Lamp { x: number; y: number; z: number; r: number; k: number; d: number; seed: number; /** Its pool on the ground, given way to the light itself where it has one of the four. */ pool: number; /** In a hand: it lights a room before the hearths do. */ hand: boolean }

export class Flames {
  readonly root = new THREE.Group();
  /** The posts, brackets and baskets: hidden with the rest of the country when he is under the ground. */
  readonly posts = new THREE.Group();
  private readonly flameGeo = new THREE.InstancedBufferGeometry();
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAMES * 4), 4);
  private readonly seeds = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAMES), 1);
  private readonly flameMat: THREE.ShaderMaterial;
  private readonly flames: THREE.Mesh;
  private readonly poolMat: THREE.ShaderMaterial;
  private readonly pools: THREE.InstancedMesh;
  private readonly kits = new Map<string, THREE.InstancedMesh>();
  private standing: Source[] = [];
  private fires: Source[] = [];
  private version = -1;
  private fireVersion = -1;
  private time = 0;
  private readonly lamps: Lamp[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly up = new THREE.Vector3(0, 1, 0);
  /** Flames drawn (stats, tests). */
  count = 0;

  constructor(private readonly assets: AssetLibrary, private readonly heightAt: (x: number, z: number) => number) {
    this.root.name = 'flames'; this.posts.name = 'torches';
    const card = new THREE.PlaneGeometry(1, 1); card.translate(0, 0.5, 0);
    this.flameGeo.setAttribute('position', card.getAttribute('position'));
    this.flameGeo.setIndex(card.getIndex());
    this.at.setUsage(THREE.DynamicDrawUsage); this.seeds.setUsage(THREE.DynamicDrawUsage);
    this.flameGeo.setAttribute('aAt', this.at); this.flameGeo.setAttribute('aSeed', this.seeds);
    this.flameGeo.instanceCount = 0;
    this.flameMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, side: THREE.DoubleSide });
    this.flames = new THREE.Mesh(this.flameGeo, this.flameMat);
    this.flames.frustumCulled = false; this.flames.name = 'flame-cards';
    this.poolMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } }, vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12,
    });
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.poolMat, MAX_POOLS);
    this.pools.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_POOLS * 3), 3);
    this.pools.count = 0; this.pools.frustumCulled = false; this.pools.renderOrder = 2; this.pools.name = 'fire-light-pools';
    this.root.add(this.flames, this.pools);
  }

  private source(x: number, y: number, z: number, o: { size: number; pool: number; light: number; k: number }, seed: number, at: number): Source {
    const g = this.heightAt(x, z), e = 1.2;
    return { ...o, x, y, z, seed, at, gy: g, nx: (this.heightAt(x - e, z) - this.heightAt(x + e, z)) / (2 * e), nz: (this.heightAt(x, z - e) - this.heightAt(x, z + e)) / (2 * e) };
  }

  /** The posts are laid again when the list changes. */
  private lay(list: readonly TorchView[]): void {
    this.standing = list.map((t) => {
      const o = TORCH[t.form], sin = Math.sin(t.yaw), cos = Math.cos(t.yaw), seed = hash01(Math.round(t.x * 7 + t.z * 13), 3);
      // the lamplighter does not get to them all at once
      return this.source(t.x + o.z * sin, this.heightAt(t.x, t.z) + o.y, t.z + o.z * cos, o, seed, 0.1 + 0.28 * hash01(Math.round(t.x * 3 - t.z * 5), 9));
    });
    for (const form of ['post', 'wall', 'basket'] as const) {
      const mine = list.filter((t) => t.form === form);
      const kits = this.assets.propKits?.(TORCH[form].kind) ?? [];
      kits.forEach((kit, i) => {
        const key = `${form}|${i}`;
        let mesh = this.kits.get(key);
        if (!mesh || mesh.instanceMatrix.count < mine.length) {
          if (mesh) { this.posts.remove(mesh); mesh.dispose(); }
          mesh = new THREE.InstancedMesh(kit.geometry, kit.material, mine.length + 24);
          mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `torch:${form}`;
          this.kits.set(key, mesh); this.posts.add(mesh);
        }
        mine.forEach((t, k) => {
          this.q.setFromAxisAngle(this.up, t.yaw);
          mesh!.setMatrixAt(k, this.m.compose(this.p.set(t.x, this.heightAt(t.x, t.z), t.z), this.q, this.s.set(1, 1, 1)));
        });
        mesh.count = mine.length;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      });
    }
  }

  update(o: {
    torches: readonly TorchView[]; torchesVersion: number; props: readonly WorldPropView[]; propsVersion: number;
    chars: readonly CharacterDrawItem[]; shots: readonly ProjectileDrawItem[]; night: number; focus: THREE.Vector3; dt: number; under: boolean;
    /** The fires in the rooms drawn (interior.ts). */
    indoor?: readonly { x: number; y: number; z: number; size: number }[];
  }): void {
    this.time += o.dt;
    this.flameMat.uniforms.uTime.value = this.time; this.poolMat.uniforms.uTime.value = this.time;
    if (o.torchesVersion !== this.version) { this.version = o.torchesVersion; this.lay(o.torches); }
    if (o.propsVersion !== this.fireVersion) {
      this.fireVersion = o.propsVersion;
      this.fires = o.props.filter((p) => FIRES.has(p.kind)).map((p) => { const f = FIRES.get(p.kind)!; return this.source(p.x, this.heightAt(p.x, p.z) + f.y, p.z, { size: f.size * p.scale, pool: 6.5, light: 11, k: 1.9 }, hash01(p.id, 5), -1); });
    }
    const f = o.focus;
    let n = 0, pools = 0;
    this.lamps.length = 0;
    const flame = (x: number, y: number, z: number, size: number, seed: number): void => {
      if (n >= MAX_FLAMES || size < 0.03) return;
      this.at.setXYZW(n, x, y, z, size); this.seeds.setX(n, seed); n++;
    };
    const lamp = (x: number, y: number, z: number, r: number, k: number, seed: number, pool = -1, hand = false): void => {
      const d = Math.hypot(x - f.x, y - f.y - 1.2, z - f.z);
      if (k > 0.02 && d < LIGHT_FAR) this.lamps.push({ x, y, z, r, k, d, seed, pool, hand });
    };
    const pool = (x: number, gy: number, z: number, nx: number, nz: number, r: number, k: number, seed: number): number => {
      if (pools >= MAX_POOLS || k < 0.02) return -1;
      this.q.setFromUnitVectors(this.up, this.n.set(nx, 1, nz).normalize());
      this.pools.setMatrixAt(pools, this.m.compose(this.p.set(x, gy + 0.09, z), this.q, this.s.set(r, 1, r)));
      this.pools.setColorAt(pools, this.c.setRGB(k, seed * 6.28, 0));
      return pools++;
    };
    const dark = o.under ? 1 : o.night;
    const each = (s: Source, always: boolean): void => {
      const d = Math.hypot(s.x - f.x, s.z - f.z);
      if (d > FAR) return;
      const lit = always ? 1 : THREE.MathUtils.smoothstep(dark, s.at, s.at + 0.12);
      if (lit <= 0) return;
      flame(s.x, s.y, s.z, s.size * lit, s.seed);
      const glow = lit * Math.min(1, dark * 1.15);
      const on = d >= POOL_FAR ? -1 : pool(s.x, s.gy, s.z, s.nx, s.nz, s.pool, glow * Math.min(1, (POOL_FAR - d) / 25), s.seed);
      lamp(s.x, s.y + 0.2, s.z, s.light, s.k * (always ? Math.max(0.25, glow) : glow), s.seed, on);
    };
    if (!o.under) for (const s of this.standing) each(s, false);
    for (const s of this.fires) each(s, true);
    for (const s of o.indoor ?? []) flame(s.x, s.y, s.z, s.size, Math.abs(s.x * 3.7 + s.z * 5.3) % 1);
    for (const c of o.chars) {
      if (c.mainHand !== 'torch' && c.offHand !== 'torch') continue;
      const x = c.x + Math.sin(c.yaw) * 0.45, z = c.z + Math.cos(c.yaw) * 0.45;
      const on = o.under || dark <= 0.05 ? -1 : pool(x, this.heightAt(x, z), z, 0, 0, 8.5, Math.min(1, dark * 1.1), 0.3);
      lamp(x, c.y + 2.05, z, 22, 3.5 * Math.max(0.1, dark), 0.3, on, true);
    }
    for (const s of o.shots) if (s.fire) { flame(s.x, s.y - 0.08, s.z, s.stuck ? 0.3 : 0.42, (s.id % 17) / 17); lamp(s.x, s.y, s.z, 6, 1.1 * Math.max(0.2, dark), 0.6); }

    this.count = n;
    this.flameGeo.instanceCount = n;
    this.flames.visible = n > 0;
    if (n) { this.at.clearUpdateRanges(); this.at.addUpdateRange(0, n * 4); this.at.needsUpdate = true; this.seeds.clearUpdateRanges(); this.seeds.addUpdateRange(0, n); this.seeds.needsUpdate = true; }
    this.pools.count = pools;
    this.pools.visible = pools > 0;
    this.shine();
    if (pools) { this.pools.instanceMatrix.needsUpdate = true; this.pools.instanceColor!.needsUpdate = true; }
  }

  /** The nearest of them light what stands about, in whatever lights the rooms have left over. None goes out at a step: each fades as the next takes its place. */
  private shine(): void {
    const free: number[] = [];
    for (let i = 0; i < 4; i++) if (INDOOR_LIGHTS.pos.value[i].w <= 0) free.push(i);
    this.lamps.sort((a, b) => a.d - b.d);
    // a torch in a hand close by gives light in a room too, where the hearths may have taken all four
    if (!free.length && this.lamps[0]?.hand && this.lamps[0].d < 4) free.push(3);
    if (!free.length || !this.lamps.length) return;
    const edge = this.lamps[free.length]?.d ?? LIGHT_FAR;
    free.forEach((slot, i) => {
      const l = this.lamps[i];
      if (!l) return;
      const share = Math.max(0, Math.min(1, (edge - l.d) / 4, (LIGHT_FAR - l.d) / 6));
      if (l.pool >= 0) this.pools.instanceColor!.setX(l.pool, this.pools.instanceColor!.getX(l.pool) * (1 - share));
      const k = l.k * share * (0.97 + 0.03 * Math.sin(this.time * 1.7 + l.seed * 6));
      if (k <= 0.01) return;
      INDOOR_LIGHTS.pos.value[slot].set(l.x, l.y, l.z, l.r);
      INDOOR_LIGHTS.col.value[slot].set(k, 0.5 * k, 0.19 * k);
    });
  }

  dispose(): void {
    for (const m of this.kits.values()) m.dispose();
    this.kits.clear();
    this.flameGeo.dispose(); this.flameMat.dispose(); this.pools.geometry.dispose(); this.pools.dispose(); this.poolMat.dispose();
    this.root.clear(); this.posts.clear();
  }
}
