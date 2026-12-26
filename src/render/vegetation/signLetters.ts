// The names painted on the arms of the signposts (docs/ROADS.md §Signposts): one small atlas with a row per name in sight, and one
// mesh with a quad on each face of each arm. Redrawn only when other arms come into sight. Draws nothing without a DOM.
import * as THREE from 'three';

export interface Lettered { x: number; y: number; z: number; rot: number; text?: string }

const ROWS = 32, W = 512, RH = 48;
/** The painted part of an arm (props.ts sign_arm): from x0 to x1, half height, and how far off the two faces are. */
const X0 = -0.12, X1 = 1.1, HALF = 0.115, FRONT = 0.1155, BACK = 0.0725;

export class SignLetters {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly tex: THREE.CanvasTexture | null = null;
  private readonly ctx: CanvasRenderingContext2D | null = null;
  private drawn = '';

  constructor() {
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = W; c.height = ROWS * RH;
      this.ctx = c.getContext('2d');
      if (this.ctx) { this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4; }
    }
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshLambertMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.mesh.name = 'sign-letters';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  set(arms: readonly Lettered[]): void {
    if (!this.ctx || !this.tex) return;
    const rows = [...new Set(arms.map((a) => a.text ?? ''))].filter(Boolean).slice(0, ROWS);
    this.mesh.visible = rows.length > 0;
    if (!rows.length) return;
    const key = rows.join('\n');
    if (key !== this.drawn) { this.drawn = key; this.paint(rows); }
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    for (const a of arms) {
      const r = rows.indexOf(a.text ?? '');
      if (r < 0) continue;
      const c = Math.cos(a.rot), s = Math.sin(a.rot), v1 = 1 - r / ROWS, v0 = 1 - (r + 1) / ROWS;
      for (const front of [true, false]) {
        const n = pos.length / 3, z = front ? FRONT : BACK, k = front ? 1 : -1;
        for (const [x, y, u, v] of [[X0, -HALF, 0, v0], [X1, -HALF, 1, v0], [X1, HALF, 1, v1], [X0, HALF, 0, v1]]) {
          pos.push(a.x + c * x + s * z, a.y + y, a.z - s * x + c * z);
          nor.push(s * k, 0, c * k);
          uv.push(front ? u : 1 - u, v);
        }
        if (front) idx.push(n, n + 1, n + 2, n, n + 2, n + 3); else idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
      }
    }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    this.geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
  }

  private paint(rows: readonly string[]): void {
    const g = this.ctx!;
    g.clearRect(0, 0, W, ROWS * RH);
    g.textBaseline = 'middle';
    g.fillStyle = '#1d130a';
    rows.forEach((t, i) => {
      const [name, dist] = t.split('|'), y = i * RH + RH / 2 + 1;
      g.textAlign = 'right';
      g.font = '600 24px Georgia, "Palatino Linotype", serif';
      const w = dist ? g.measureText(dist).width + 16 : 0;
      if (dist) g.fillText(dist, W - 14, y);
      g.textAlign = 'left';
      let px = 38;
      do { g.font = `700 ${px}px Georgia, "Palatino Linotype", serif`; px -= 2; } while (px > 16 && g.measureText(name).width > W - 34 - w);
      g.fillText(name, 14, y);
    });
    this.tex!.needsUpdate = true;
  }

  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); this.tex?.dispose(); }
}
