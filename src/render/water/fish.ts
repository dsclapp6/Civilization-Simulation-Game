// The fish (sim/wilds/waters.ts): one small faceted body a kind, instanced, the tail beating in the vertex shader.
import * as THREE from 'three';
import type { SwimmerKind, SwimmerView } from '../../core/view';

interface Shape { back: number; belly: number; fin: number; /** Height and width of the body against its length. */ h: number; w: number; dorsal: number; at: number; tail: number; max: number }
const SHAPES: Record<SwimmerKind, Shape> = {
  trout: { back: 0x6a6a3c, belly: 0xcdbd92, fin: 0x8a6a3a, h: 0.2, w: 0.12, dorsal: 0.09, at: 0.05, tail: 0.13, max: 48 },
  perch: { back: 0x5a7040, belly: 0xd8d2a0, fin: 0xb8502c, h: 0.28, w: 0.13, dorsal: 0.15, at: 0.08, tail: 0.13, max: 48 },
  carp: { back: 0x7a5c30, belly: 0xd2b070, fin: 0x7a4a28, h: 0.31, w: 0.18, dorsal: 0.11, at: 0, tail: 0.16, max: 24 },
  herring: { back: 0x3c5c78, belly: 0xd4dee2, fin: 0x90a4ae, h: 0.19, w: 0.09, dorsal: 0.07, at: 0, tail: 0.14, max: 72 },
  pike: { back: 0x48582c, belly: 0xc0b878, fin: 0x8a5c30, h: 0.15, w: 0.11, dorsal: 0.09, at: -0.27, tail: 0.12, max: 2 },
  wels: { back: 0x3c3a34, belly: 0x9a927c, fin: 0x34302a, h: 0.17, w: 0.2, dorsal: 0.05, at: 0.12, tail: 0.1, max: 2 },
  shark: { back: 0x54626c, belly: 0xd0d6d8, fin: 0x465058, h: 0.2, w: 0.17, dorsal: 0.16, at: 0.04, tail: 0.21, max: 2 },
};

/** A body one metre long about its middle, the head to +z. */
function fishGeometry(k: SwimmerKind): THREE.BufferGeometry {
  const s = SHAPES[k], pos: number[] = [], col: number[] = [];
  const back = new THREE.Color(s.back), belly = new THREE.Color(s.belly), fin = new THREE.Color(s.fin), dark = new THREE.Color(0x101010), mid = back.clone().lerp(belly, 0.45);
  const tri = (a: number[], b: number[], c: number[], q: THREE.Color): void => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(q.r, q.g, q.b); };
  // rings from the snout to the root of the tail: z, share of the height, share of the width
  const flat = k === 'wels' ? 1 : 0.5;
  const R: Array<[number, number, number]> = [[0.5, 0.12, 0.25 * flat + 0.1], [0.38, 0.62, 0.8], [0.16, 1, 1], [-0.1, 0.86, 0.84], [-0.3, 0.44, 0.42], [-0.4, 0.26, 0.16]];
  const ring = ([z, h, w]: [number, number, number]): number[][] => {
    const y = (h * s.h) / 2, x = (w * s.w) / 2;
    return [[0, y, z], [x, y * 0.35, z], [x * 0.8, -y * 0.55, z], [0, -y, z], [-x * 0.8, -y * 0.55, z], [-x, y * 0.35, z]];
  };
  const tone = [back, mid, belly, belly, mid, back];
  for (let i = 0; i < R.length - 1; i++) {
    const a = ring(R[i]), b = ring(R[i + 1]);
    for (let j = 0; j < 6; j++) { const n = (j + 1) % 6; tri(a[j], b[j], b[n], tone[j]); tri(a[j], b[n], a[n], tone[j]); }
  }
  const nose = ring(R[0]);
  for (let j = 1; j < 5; j++) tri(nose[0], nose[j], nose[j + 1], mid);
  const two = (a: number[], b: number[], c: number[], q: THREE.Color): void => { tri(a, b, c, q); tri(a, c, b, q); };
  const t = s.tail, top = s.h / 2;
  // the tail (a shark's is taller above), the fin on the back, the pair at the breast
  two([0, 0.02, -0.38], [0, t * (k === 'shark' ? 1.25 : 1), -0.56], [0, 0, -0.45], fin); two([0, -0.02, -0.38], [0, 0, -0.45], [0, -t * (k === 'shark' ? 0.7 : 1), -0.54], fin);
  two([0, top * 0.84, s.at + 0.1], [0, top * 0.8, s.at - 0.12], [0, top + s.dorsal, s.at - (k === 'shark' ? 0.1 : 0.04)], fin);
  const p = k === 'shark' ? 0.24 : 0.1;
  for (const d of [1, -1]) two([d * s.w * 0.4, -top * 0.4, 0.2], [d * s.w * 0.36, -top * 0.42, 0.06], [d * (s.w * 0.4 + p), -top * 0.8, k === 'shark' ? -0.02 : 0.04], fin);
  if (k === 'wels') for (const d of [1, -1]) two([d * 0.05, 0.01, 0.48], [d * 0.05, -0.01, 0.46], [d * 0.24, -0.06, 0.6], fin);
  const e = 0.012 + (k === 'carp' || k === 'perch' ? 0.006 : 0);
  for (const d of [1, -1]) two([d * s.w * 0.43, top * 0.36, 0.36], [d * s.w * 0.43, top * 0.36 + e * 2, 0.36 - e], [d * s.w * 0.46, top * 0.36 + e, 0.36 - e * 2], dark);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export class FishLayer {
  readonly root = new THREE.Group();
  private readonly sets = new Map<SwimmerKind, { mesh: THREE.InstancedMesh; beat: THREE.InstancedBufferAttribute }>();
  private readonly time = { value: 0 };
  private readonly mat: THREE.MeshLambertMaterial;
  private readonly phase = new Map<number, number>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor() {
    this.root.name = 'fish';
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aBeat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat bend = smoothstep(0.32, -0.55, position.z);\ntransformed.x += sin(aBeat.x + position.z * 5.0) * bend * bend * aBeat.y;');
    };
  }

  private set(k: SwimmerKind): { mesh: THREE.InstancedMesh; beat: THREE.InstancedBufferAttribute } {
    let s = this.sets.get(k);
    if (!s) {
      const g = fishGeometry(k), n = SHAPES[k].max, beat = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
      beat.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aBeat', beat);
      const mesh = new THREE.InstancedMesh(g, this.mat, n);
      mesh.frustumCulled = false; mesh.count = 0; mesh.name = `fish:${k}`;
      this.root.add(mesh);
      s = { mesh, beat };
      this.sets.set(k, s);
    }
    return s;
  }

  update(list: readonly SwimmerView[], dt: number): void {
    this.time.value += dt;
    for (const s of this.sets.values()) s.mesh.count = 0;
    if (!list.length) { if (this.phase.size) this.phase.clear(); return; }
    if (this.phase.size > 300) this.phase.clear();
    for (const f of list) {
      const s = this.set(f.kind), i = s.mesh.count;
      if (i >= SHAPES[f.kind].max) continue;
      const ph = (this.phase.get(f.id) ?? (f.id * 1.7) % 6.28) + dt * (3 + 9 * f.beat);
      this.phase.set(f.id, ph);
      this.e.set(-f.pitch, f.yaw, f.dead ? Math.PI * 0.9 : 0);
      this.m.compose(this.p.set(f.x, f.y, f.z), this.q.setFromEuler(this.e), this.s.setScalar(f.size));
      s.mesh.setMatrixAt(i, this.m);
      s.beat.setXY(i, ph, f.dead ? 0 : 0.05 + 0.05 * Math.min(2, f.beat));
      s.mesh.count = i + 1;
    }
    for (const s of this.sets.values()) if (s.mesh.count) { s.mesh.instanceMatrix.needsUpdate = true; s.beat.needsUpdate = true; }
  }

  dispose(): void { for (const s of this.sets.values()) { s.mesh.geometry.dispose(); s.mesh.dispose(); } this.mat.dispose(); this.root.clear(); }
}
