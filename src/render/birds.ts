// The pigeons (sim/hero/post.ts): one small faceted body, instanced, its wings beaten in the vertex shader; a scrap of parchment at the leg
// of one that carries a letter.
import * as THREE from 'three';
import type { FlyerView } from '../core/view';

const MAX = 48;

/** A pigeon about its middle, the head to +z, the wings spread along x; `aWing`: how far out along the wing a corner is (0 = body). */
function pigeonGeometry(letter: boolean): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], wing: number[] = [];
  const C = (h: number): THREE.Color => new THREE.Color(h);
  const grey = C(0x8c93a0), pale = C(0xb9bdc6), dark = C(0x4a4e5a), neck = C(0x4f6f68), beak = C(0xc79a5a), red = C(0xb0503c), paper = C(0xe8dcb8);
  const tri = (a: number[], b: number[], c: number[], q: THREE.Color): void => { for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); wing.push(p[3] ?? 0); col.push(q.r, q.g, q.b); } };
  const two = (a: number[], b: number[], c: number[], q: THREE.Color): void => { tri(a, b, c, q); tri(a, c, b, q); };
  // the body: rings of five from the breast to the rump
  const R: Array<[number, number, number, number]> = [[0.13, 0.05, 0.045, 0.035], [0.07, 0.02, 0.062, 0.058], [-0.03, 0, 0.058, 0.055], [-0.12, 0.005, 0.03, 0.026]];
  const ring = ([z, y, w, h]: [number, number, number, number]): number[][] => [0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2; return [Math.sin(a) * w, y + Math.cos(a) * h, z]; });
  const tone = [grey, pale, pale, pale, grey];
  for (let i = 0; i < R.length - 1; i++) { const a = ring(R[i]), b = ring(R[i + 1]); for (let j = 0; j < 5; j++) { const n = (j + 1) % 5; tri(a[j], a[n], b[n], i ? tone[j] : neck); tri(a[j], b[n], b[j], i ? tone[j] : neck); } }
  // the head and the beak
  const h = [0, 0.085, 0.165], f = ring(R[0]);
  for (let j = 0; j < 5; j++) tri(h, f[(j + 1) % 5], f[j], neck);
  const q = 0.026;
  for (const [a, b] of [[[q, 0, 0], [0, q, 0]], [[0, q, 0], [-q, 0, 0]], [[-q, 0, 0], [0, -q, 0]], [[0, -q, 0], [q, 0, 0]]] as const) {
    tri([h[0] + a[0], h[1] + a[1], h[2]], [h[0] + b[0], h[1] + b[1], h[2]], [0, h[1], h[2] - 0.035], neck);
    tri([h[0] + b[0], h[1] + b[1], h[2]], [h[0] + a[0], h[1] + a[1], h[2]], [0, h[1] - 0.004, h[2] + 0.032], neck);
  }
  two([0.007, h[1] - 0.004, h[2] + 0.02], [-0.007, h[1] - 0.004, h[2] + 0.02], [0, h[1] - 0.012, h[2] + 0.052], beak);
  // the tail
  two([0.026, 0.005, -0.11], [-0.026, 0.005, -0.11], [0.05, 0, -0.235], grey); two([-0.026, 0.005, -0.11], [-0.05, 0, -0.235], [0.05, 0, -0.235], dark);
  // the wings: a pale arm with a dark bar, dark at the tips
  for (const s of [1, -1]) {
    const a = [s * 0.045, 0.03, 0.075, 0], b = [s * 0.045, 0.025, -0.06, 0], c = [s * 0.17, 0.035, 0.095, 0.5], d = [s * 0.17, 0.03, -0.06, 0.5], e = [s * 0.33, 0.035, -0.015, 1], g = [s * 0.25, 0.032, -0.075, 0.76];
    two(a, c, d, pale); two(a, d, b, grey); two(c, e, g, dark); two(c, g, d, grey);
    two([s * 0.02, -0.05, -0.03], [s * 0.026, -0.05, -0.036], [s * 0.022, -0.085, -0.055], red);
  }
  if (letter) { two([0.03, -0.07, -0.045], [0.03, -0.1, -0.05], [0.03, -0.075, -0.1], paper); two([0.03, -0.1, -0.05], [0.03, -0.105, -0.1], [0.03, -0.075, -0.1], paper); two([0.012, -0.075, -0.05], [0.04, -0.075, -0.05], [0.03, -0.1, -0.09], paper); }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  o.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
  o.computeVertexNormals();
  return o;
}

export class BirdLayer {
  readonly root = new THREE.Group();
  private sets: Array<{ mesh: THREE.InstancedMesh; flap: THREE.InstancedBufferAttribute }> | null = null;
  private mat: THREE.MeshLambertMaterial | null = null;
  private readonly phase = new Map<number, number>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3(1.15, 1.15, 1.15);
  constructor() { this.root.name = 'birds'; }

  private make(): NonNullable<BirdLayer['sets']> {
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWing;\nattribute float aFlap;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat lift = aFlap * aWing;\ntransformed.y += lift * 0.26;\ntransformed.x *= 1.0 - 0.22 * abs(lift);\n// at rest: each wing laid back along its own flank, its tip over the root of the tail\nif (aFlap < -4.0 && abs(position.x) > 0.04 && position.y > 0.02 && position.z > -0.1) transformed = vec3(sign(position.x) * (0.068 - 0.035 * aWing), 0.052 - 0.5 * max(position.z + 0.06, 0.0), 0.03 + position.z * 0.3 - 0.2 * aWing);');
    };
    return [false, true].map((letter) => {
      const g = pigeonGeometry(letter), n = letter ? 6 : MAX, flap = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      flap.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aFlap', flap);
      const mesh = new THREE.InstancedMesh(g, this.mat!, n);
      mesh.frustumCulled = false; mesh.count = 0; mesh.name = letter ? 'pigeon:letter' : 'pigeon';
      this.root.add(mesh);
      return { mesh, flap };
    });
  }

  update(list: readonly FlyerView[], dt: number): void {
    if (!list.length) { if (this.sets) for (const s of this.sets) s.mesh.count = 0; if (this.phase.size) this.phase.clear(); return; }
    const sets = (this.sets ??= this.make());
    for (const s of sets) s.mesh.count = 0;
    if (this.phase.size > 200) this.phase.clear();
    for (const f of list) {
      const s = sets[f.letter ? 1 : 0], i = s.mesh.count;
      if (i >= s.flap.count) continue;
      const ph = (this.phase.get(f.id) ?? (f.id * 1.7) % 6.28) + dt * (4 + 34 * f.beat);
      this.phase.set(f.id, ph);
      // (sitting, he holds his head up, and turns it this way and that)
      this.e.set(f.sit ? -0.32 : 0, f.yaw + (f.sit ? Math.sin(Math.floor(ph / 3) * 2.4) * 0.3 : 0), f.bank);
      this.m.compose(this.p.set(f.x, f.y, f.z), this.q.setFromEuler(this.e), this.s.setScalar(f.sit ? 0.85 : 1.15)); // (drawn a little large in the air, where it is far off)
      s.mesh.setMatrixAt(i, this.m);
      s.flap.setX(i, f.sit ? -9 : f.beat < 0.2 ? 0.25 : Math.sin(ph) * (0.35 + 0.65 * f.beat));
      s.mesh.count = i + 1;
    }
    for (const s of sets) if (s.mesh.count) { s.mesh.instanceMatrix.needsUpdate = true; s.flap.needsUpdate = true; }
  }

  dispose(): void { for (const s of this.sets ?? []) { s.mesh.geometry.dispose(); s.mesh.dispose(); } this.mat?.dispose(); this.root.clear(); }
}
