// The leaf atlas (the targeted visual upgrade, deliverable 4): one 64 × 64 RGBA texture painted in code, no image file and
// no canvas (so it builds headless too). Columns 0–7 are opaque white, for every face that is not a leaf card (bark,
// branches), so a whole tree draws with one material; the rest is a rounded cluster of pixel-art leaves, each a pale
// blade with a darker rim and midrib, lighter towards the top, in greys (the phenology tint gives the season's colour).
// Alpha is 0 between leaves: the cards material discards below 0.45. Sampled nearest-neighbour up close for crisp texels.
import * as THREE from 'three';

const N = 64;
const STRIP = 8;

let atlas: THREE.DataTexture | null = null;

/** Paint the atlas pixels (RGBA, row 0 at v = 0). Exposed for tests. */
export function paintLeafAtlas(): Uint8Array {
  const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < STRIP; x++) { const o = (y * N + x) * 4; px[o] = px[o + 1] = px[o + 2] = px[o + 3] = 255; }
  let s = 0x2545f491;
  const rnd = (): number => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  const cx = STRIP + (N - STRIP) / 2, cy = N / 2;
  // leaves: back ones first (darker), front ones over them; each points out from the cluster's heart
  const leaves: { x: number; y: number; a: number; l: number; w: number; g: number }[] = [];
  const count = 46;
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * 21;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.92;
    const out = Math.atan2(y - cy, x - cx) + (rnd() - 0.5) * 0.9;
    leaves.push({ x, y, a: d < 3 ? rnd() * Math.PI * 2 : out, l: 5 + rnd() * 3, w: 2.3 + rnd() * 1.1, g: i / count });
  }
  for (const lf of leaves) {
    const ca = Math.cos(lf.a), sa = Math.sin(lf.a);
    const x0 = Math.max(STRIP, Math.floor(lf.x - lf.l - 1)), x1 = Math.min(N - 1, Math.ceil(lf.x + lf.l + 1));
    const y0 = Math.max(0, Math.floor(lf.y - lf.l - 1)), y1 = Math.min(N - 1, Math.ceil(lf.y + lf.l + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        // leaf frame: u along the leaf from its stalk (at the leaf's centre - l/2), v across
        const dx = x + 0.5 - lf.x, dy = y + 0.5 - lf.y;
        const u = (dx * ca + dy * sa) / lf.l, v = (-dx * sa + dy * ca) / lf.w;
        // a pointed oval: widest a little below the middle
        const half = Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.25 * u);
        if (Math.abs(v) > half || Math.abs(u) > 1) continue;
        const rim = Math.abs(v) > half * 0.68 || Math.abs(u) > 0.86;
        const rib = Math.abs(v) < 0.12 && u > -0.8;
        // lighter towards the top of the card, front leaves lighter than back ones
        let g = 0.66 + 0.22 * lf.g + 0.14 * (y / N);
        if (rim) g *= 0.72;
        else if (rib) g *= 0.86;
        else if (v > 0) g *= 1.06;
        const o = (y * N + x) * 4;
        const c = Math.round(Math.min(1, g) * 255);
        px[o] = c; px[o + 1] = c; px[o + 2] = c; px[o + 3] = 255;
      }
    }
  }
  return px;
}

/** The shared atlas texture (made once). */
export function leafAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const t = new THREE.DataTexture(paintLeafAtlas(), N, N, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  t.name = 'leaf-atlas';
  atlas = t;
  return t;
}
