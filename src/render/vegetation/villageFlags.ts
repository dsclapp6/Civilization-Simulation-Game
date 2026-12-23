// The lords' flags (docs/OUTFITS.md §Flags and livery): draws SimView.banners(), the standards and hanging banners of every
// place near the focus, in the arms of whoever holds it. One InstancedMesh for all the poles of a kind and one per coat of
// arms for the cloth; the standards turn downwind together, the hanging banners stay as they were hung.
import * as THREE from 'three';
import type { AssetLibrary, InstancedKit } from '../../assets/types';
import type { BannerView } from '../../core/view';

interface Group { kits: readonly InstancedKit[]; meshes: (THREE.InstancedMesh | null)[]; items: BannerView[]; streams: boolean }

export class VillageFlags {
  readonly root = new THREE.Group();
  private readonly groups = new Map<string, Group>();
  private version = -1;
  private yaw = NaN;
  private laidYaw = NaN;
  /** Flags drawn (stats, tests). */
  count = 0;

  constructor(private readonly assets: AssetLibrary, private readonly heightAt: (x: number, z: number) => number) {
    this.root.name = 'village-flags';
  }

  update(list: readonly BannerView[], version: number, windX: number, windZ: number, dt: number): void {
    if (!this.assets.bannerKits) return;
    // the flags swing round to a new wind, they do not jump to it
    const to = Math.atan2(-windZ, windX);
    if (Number.isNaN(this.yaw)) this.yaw = to;
    else this.yaw += Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)) * Math.min(1, dt * 1.5);
    const turned = !(Math.abs(this.yaw - this.laidYaw) < 0.012);
    if (version !== this.version) {
      this.version = version;
      this.laidYaw = this.yaw;
      this.lay(list);
    } else if (turned) {
      this.laidYaw = this.yaw;
      for (const g of this.groups.values()) if (g.streams && g.items.length) this.fill(g);
    }
  }

  private group(b: BannerView, cloth: boolean): Group {
    const a = b.arms, key = cloth ? `${b.form}|${a.field}|${a.charge}|${a.pattern}` : b.form;
    let g = this.groups.get(key);
    if (!g) {
      const kits = this.assets.bannerKits!(b.form, cloth ? a : undefined);
      this.groups.set(key, (g = { kits, meshes: kits.map(() => null), items: [], streams: cloth && b.form === 'standard' }));
    }
    return g;
  }

  private lay(list: readonly BannerView[]): void {
    for (const g of this.groups.values()) g.items.length = 0;
    for (const b of list) { this.group(b, false).items.push(b); this.group(b, true).items.push(b); }
    this.count = list.length;
    for (const [key, g] of this.groups) {
      if (g.items.length) { this.fill(g); continue; }
      // a lord whose lands are far behind
      for (const m of g.meshes) if (m) { this.root.remove(m); m.dispose(); }
      this.groups.delete(key);
    }
  }

  private fill(g: Group): void {
    const n = g.items.length;
    g.kits.forEach((kit, k) => {
      let mesh = g.meshes[k];
      if (!mesh || mesh.instanceMatrix.count < n) {
        if (mesh) { this.root.remove(mesh); mesh.dispose(); }
        mesh = new THREE.InstancedMesh(kit.geometry, kit.material, n + 8);
        if (kit.depthMaterial) mesh.customDepthMaterial = kit.depthMaterial;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.name = 'village-flags';
        this.root.add(mesh);
        g.meshes[k] = mesh;
      }
      for (let i = 0; i < n; i++) {
        const b = g.items[i];
        _q.setFromAxisAngle(_up, g.streams ? this.yaw + Math.sin(b.x * 0.7 + b.z) * 0.12 : b.yaw);
        _p.set(b.x, this.heightAt(b.x, b.z) - 0.02, b.z);
        mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }

  dispose(): void {
    for (const g of this.groups.values()) for (const m of g.meshes) if (m) { this.root.remove(m); m.dispose(); }
    this.groups.clear();
    this.version = -1;
    this.count = 0;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);
