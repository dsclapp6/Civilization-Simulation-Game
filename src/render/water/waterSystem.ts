// All static water: lake surfaces, river ribbons, the far ocean plane, bridges and fords.
// (The coastal sea near the camera is built per terrain node; see terrain/nodeBuilder.ts.)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, pointInPolygon } from '../../core/math';
import type { WorldModel } from '../../world/types';
import type { Palette } from '../../assets/types';
import { HEMI_DAY, type AtmosphereState } from '../sky/atmosphere';
import { buildRiverRibbons, ribbonGeometry } from './rivers';
import { bridgeMaterial } from './bridgeMaterial';
import { bridgeTiles } from './bridges';
import { createWaterMaterial, createWaterShared, type WaterShared } from './waterMaterial';

export class WaterSystem {
  readonly root = new THREE.Group();
  readonly shared: WaterShared;
  readonly seaMaterial: THREE.ShaderMaterial;
  readonly lakeMaterial: THREE.ShaderMaterial;
  readonly riverMaterial: THREE.ShaderMaterial;
  readonly farMaterial: THREE.ShaderMaterial;
  readonly bridgeMaterial: THREE.MeshLambertMaterial;
  private readonly depthTex: THREE.DataTexture;
  private readonly geometries: THREE.BufferGeometry[] = [];
  readonly bridges: THREE.Mesh[] = [];
  /** River tiles (hidden at map altitude, where the overlay draws bold rivers instead). */
  readonly riverMeshes: THREE.Mesh[] = [];
  private readonly tmpC = new THREE.Color();

  constructor(private readonly world: WorldModel, private readonly palette: Palette, mask: THREE.Texture) {
    this.root.name = 'water';
    this.shared = createWaterShared(world.size);
    this.shared.uMask.value = mask;
    this.seaMaterial = createWaterMaterial('sea', this.shared);
    this.lakeMaterial = createWaterMaterial('lake', this.shared);
    this.riverMaterial = createWaterMaterial('river', this.shared);
    this.farMaterial = createWaterMaterial('far', this.shared);
    this.bridgeMaterial = bridgeMaterial();

    // macro depth texture for the far ocean colour
    const m = world.macro;
    const data = new Uint8Array(m.res * m.res);
    for (let k = 0; k < data.length; k++) data[k] = clamp(Math.round((-m.height[k] / 40) * 255), 0, 255);
    this.depthTex = new THREE.DataTexture(data, m.res, m.res, THREE.RedFormat, THREE.UnsignedByteType);
    this.depthTex.magFilter = THREE.LinearFilter;
    this.depthTex.minFilter = THREE.LinearFilter;
    this.depthTex.needsUpdate = true;
    this.shared.uDepthTex.value = this.depthTex;

    // far ocean: one big plane, masked where detailed terrain nodes draw their own sea
    const farGeo = new THREE.PlaneGeometry(260000, 260000, 1, 1);
    farGeo.rotateX(-Math.PI / 2);
    farGeo.translate(world.size / 2, 0, world.size / 2);
    this.geometries.push(farGeo);
    const far = new THREE.Mesh(farGeo, this.farMaterial);
    far.name = 'ocean-far';
    far.frustumCulled = false;
    far.renderOrder = 0;
    this.root.add(far);

    for (const lake of world.lakes) {
      const g = this.buildLake(lake.outline, lake.level);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, this.lakeMaterial);
      mesh.name = `lake:${lake.id}`;
      mesh.renderOrder = 2;
      this.root.add(mesh);
    }
    // river ribbons merged per 2 km tile: one draw call per tile however many streams it holds
    const RT = 2048;
    const byTile = new Map<number, THREE.BufferGeometry[]>();
    for (const river of world.rivers) {
      for (const piece of buildRiverRibbons(world, river, 160)) {
        const g = ribbonGeometry(piece);
        const c = g.boundingSphere!.center;
        const key = Math.floor(c.z / RT) * 64 + Math.floor(c.x / RT);
        let list = byTile.get(key);
        if (!list) { list = []; byTile.set(key, list); }
        list.push(g);
      }
    }
    for (const [key, list] of byTile) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (list.length > 1) for (const g of list) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      this.geometries.push(merged);
      const mesh = new THREE.Mesh(merged, this.riverMaterial);
      mesh.name = `rivers:${key % 64}:${Math.floor(key / 64)}`;
      mesh.renderOrder = 3;
      this.root.add(mesh);
      this.riverMeshes.push(mesh);
    }
    for (const bg of bridgeTiles(world, palette)) {
      this.geometries.push(bg);
      const mesh = new THREE.Mesh(bg, this.bridgeMaterial);
      mesh.name = 'bridges';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      this.bridges.push(mesh);
    }
    for (const c of this.root.children) { c.updateMatrixWorld(); c.matrixAutoUpdate = false; }
  }

  private buildLake(outline: readonly { x: number; z: number }[], level: number): THREE.BufferGeometry | null {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of outline) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    x0 -= 24; z0 -= 24; x1 += 24; z1 += 24;
    const span = Math.max(x1 - x0, z1 - z0);
    const step = clamp(span / 160, 3, 12);
    const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
    const H = new Float32Array((nx + 1) * (nz + 1)), Y = new Float32Array(H.length);
    // The lake lies level, but where it spills over its lip the ground beyond is lower than it: there the sheet goes down with the
    // stream that leaves it, and under the grass where the ground is dry (it hung in the air over the bank and through the bridge).
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * step, z = z0 + j * step, q = j * (nx + 1) + i, h = this.world.heightAt(x, z), s = this.world.waterSurfaceAt(x, z);
      H[q] = h;
      Y[q] = s !== null ? (s > level - 0.05 ? level : s - 0.06) : h < level ? h - 0.4 : level;
    }
    const pos: number[] = [], dep: number[] = [];
    const near = (x: number, z: number): boolean => {
      if (pointInPolygon(x, z, outline)) return true;
      for (const p of outline) if (Math.abs(p.x - x) < 24 && Math.abs(p.z - z) < 24) return true;
      return false;
    };
    const at = (x: number, z: number): [number, number] => {
      const h = this.world.heightAt(x, z), s = this.world.waterSurfaceAt(x, z);
      return [h, s !== null ? (s > level - 0.05 ? level : s - 0.06) : h < level ? h - 0.4 : level];
    };
    const quad = (x: number, z: number, d: number, h00: number, y00: number, h01: number, y01: number, h11: number, y11: number, h10: number, y10: number): void => {
      if (h00 > y00 + 0.3 && h10 > y10 + 0.3 && h01 > y01 + 0.3 && h11 > y11 + 0.3) return;
      pos.push(x, y00, z, x, y01, z + d, x + d, y11, z + d, x, y00, z, x + d, y11, z + d, x + d, y10, z);
      dep.push(y00 - h00, y01 - h01, y11 - h11, y00 - h00, y11 - h11, y10 - h10);
    };
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + nx + 1, x = x0 + i * step, z = z0 + j * step;
        const low = Math.min(H[a], H[a + 1], H[b], H[b + 1]), high = Math.max(H[a], H[a + 1], H[b], H[b + 1]);
        if (low > level + 1 || !near(x + step / 2, z + step / 2)) continue;
        // the shallows and the shore in small pieces: the bed shows through there, and big ones lay on it as hard-edged squares
        const n = high > level - 3 ? Math.ceil(step / 2.1) : 1, d = step / n;
        if (n === 1) { quad(x, z, step, H[a], Y[a], H[b], Y[b], H[b + 1], Y[b + 1], H[a + 1], Y[a + 1]); continue; }
        const c: [number, number][] = [];
        for (let v = 0; v <= n; v++) for (let u = 0; u <= n; u++) c.push(at(x + u * d, z + v * d));
        for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
          const q = v * (n + 1) + u, r = q + n + 1;
          quad(x + u * d, z + v * d, d, c[q][0], c[q][1], c[r][0], c[r][1], c[r + 1][0], c[r + 1][1], c[q + 1][0], c[q + 1][1]);
        }
      }
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
    g.computeBoundingSphere();
    this.geometries.push(g);
    return g;
  }

  /** Per-frame uniforms. `linearOutput` selects the colour space used for display-space colours. */
  update(atmo: AtmosphereState, time: number, rain: number, mapBlend = 0, pixelAngle = 0.0013, eye?: THREE.Vector3): void {
    // At continental scale crossings and river ribbons are smaller than a pixel.
    const visible = (m: THREE.Mesh, range: number) => {
      const bounds = m.geometry.boundingSphere!;
      return mapBlend < 0.9 && (!eye || bounds.center.distanceToSquared(eye) < (range + bounds.radius) ** 2);
    };
    for (const m of this.bridges) m.visible = visible(m, 2100);
    for (const m of this.riverMeshes) m.visible = visible(m, 3700);
    this.riverMaterial.uniforms.uPixelAngle.value = pixelAngle;
    const s = this.shared;
    s.uTime.value = time;
    const p = this.palette.water;
    // water tint follows the light: darker and bluer at night, warmer at dusk
    const lightLevel = clamp(atmo.day * 0.85 + 0.15, 0.12, 1) * (1 - atmo.overcast * 0.3);
    s.uShallow.value.setHex(p.shallow).multiplyScalar(lightLevel);
    s.uDeep.value.setHex(p.deep).multiplyScalar(lightLevel);
    if (atmo.overcast > 0) {
      // grey skies make water slate-coloured
      const g = (s.uShallow.value.r + s.uShallow.value.g + s.uShallow.value.b) / 3;
      s.uShallow.value.lerp(this.tmpC.setRGB(g, g, g * 1.05), atmo.overcast * 0.45);
      const gd = (s.uDeep.value.r + s.uDeep.value.g + s.uDeep.value.b) / 3;
      s.uDeep.value.lerp(this.tmpC.setRGB(gd, gd, gd * 1.1), atmo.overcast * 0.35);
    }
    s.uFoam.value.setHex(p.foam);
    s.uSunDir.value.copy(atmo.lightDir);
    s.uSunColor.value.copy(atmo.lightColor).multiplyScalar(atmo.lightIntensity / 3.0);
    s.uAmbient.value.copy(atmo.hemiSky).multiplyScalar(atmo.hemiIntensity * 0.65 * (1 - (1 - 0.9 / HEMI_DAY) * atmo.day));
    s.uSkyTop.value.copy(atmo.skyTop).multiplyScalar(0.58);
    s.uSkyHorizon.value.copy(atmo.skyHorizon).multiplyScalar(0.62).lerp(this.tmpC.copy(atmo.sunHalo), 0.25 * atmo.dusk);
    s.uRain.value = rain;
    s.uGlint.value = atmo.lightIsMoon ? 0.3 : 1;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.seaMaterial.dispose();
    this.lakeMaterial.dispose();
    this.riverMaterial.dispose();
    this.farMaterial.dispose();
    this.bridgeMaterial.dispose();
    this.depthTex.dispose();
  }
}
