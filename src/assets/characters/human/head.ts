// Heads: skull, simple readable face, 8 hair styles, beards 0–4, headwear and helmets.
// All geometry is in model space (bind pose) and bound to the head bone unless noted.
import type { CharacterLook, HelmetLook } from '../../../core/view';
import { type MeshBuilder, MAT, type Ring, mix, shade } from '../engine/builder';
import { crownModel, type Outfit } from '../outfit/choose';
import { WEAR } from '../outfit/layout';
import type { HelmetModel } from '../outfit/wardrobe';
import { HB, type HumanDims } from './skeleton';

const TAU = Math.PI * 2;

/** Head profile rings as fractions of head height from the chin: [f, rx, rz, zOffset]. */
const HEAD_PROFILE: readonly (readonly [number, number, number, number])[] = [
  [0.0, 0.1, 0.1, 0.15],
  [0.1, 0.205, 0.225, 0.085],
  [0.28, 0.272, 0.302, 0.03],
  [0.47, 0.302, 0.336, 0.0],
  [0.68, 0.296, 0.342, -0.012],
  [0.86, 0.242, 0.282, -0.022],
  [0.97, 0.132, 0.16, -0.022],
];

/** Rows of the carved face (fractions of head height from the chin): dense through the mouth, nose, eyes and brow. */
const FACE_F = [0, 0.05, 0.1, 0.14, 0.17, 0.195, 0.215, 0.24, 0.28, 0.31, 0.34, 0.37, 0.4, 0.43, 0.455, 0.47, 0.49, 0.515, 0.545, 0.575, 0.605, 0.64, 0.68, 0.75, 0.86, 0.97];
const FACE_F_FAR = [0, 0.1, 0.2, 0.28, 0.36, 0.43, 0.47, 0.52, 0.58, 0.68, 0.86, 0.97];

/** Weights out of faceRelief: d = relief (head heights, + out), and how much of a socket, lip, nostril and brow a point is. */
export interface FaceWeights { d: number; socket: number; lip: number; nostril: number; brow: number }

const g2 = (t: number): number => Math.exp(-t * t);

/**
 * The carved face as relief over the skull: X across (head heights, + = the body's left), f up from the chin. A heavier brow
 * and cheekbone on men, softer on women, little on children; a deeper socket with age.
 */
export function faceRelief(d: HumanDims): (X: number, f: number, w: FaceWeights) => void {
  const man = d.female ? 0.6 : 1;
  const young = 1 - 0.55 * d.child;
  const old = 1 + 0.35 * d.elder;
  return (X, f, w) => {
    const ax = Math.abs(X);
    // brow ridge: an arch across the forehead, jutting over the eyes
    const browF = 0.585 + 0.25 * (X * X);
    const brow = 0.032 * man * young * g2((f - browF) / 0.04) * Math.max(0, 1 - (ax / 0.26) ** 4);
    // sockets: hollows under the ridge round each eye, and the upper lid's fold at their top
    const sock = g2((ax - 0.108) / 0.072) * g2((f - 0.47) / 0.055);
    const socket = -0.042 * sock * old * (0.75 + 0.25 * man);
    const lid = 0.011 * g2((ax - 0.108) / 0.05) * g2((f - 0.5) / 0.018);
    // nose: a bridge from between the eyes, rising to a broad tip, then sharply under to the lip; the wings beside the tip
    let noseH: number;
    if (f >= 0.305) noseH = f > 0.56 ? 0 : 0.016 + 0.07 * Math.pow(Math.max(0, (0.56 - f) / 0.255), 1.35);
    else noseH = 0.086 * g2((0.305 - f) / 0.03);
    const noseW = 0.03 + 0.026 * g2((f - 0.31) / 0.06);
    const nose = noseH * g2(X / noseW);
    const wings = 0.026 * g2((ax - 0.042) / 0.02) * g2((f - 0.3) / 0.026);
    const nostril = g2((ax - 0.022) / 0.014) * g2((f - 0.28) / 0.012);
    // cheekbones, and the hollow under them
    const cheek = 0.022 * man * g2((ax - 0.175) / 0.06) * g2((f - 0.37) / 0.05);
    const hollow = -0.012 * man * young * g2((ax - 0.16) / 0.05) * g2((f - 0.24) / 0.05);
    // lips (upper, lower) and the line between them; the chin
    const upper = g2(X / 0.068) * g2((f - 0.217) / 0.017);
    const lower = g2(X / 0.058) * g2((f - 0.176) / 0.019);
    const line = -0.007 * g2(X / 0.07) * g2((f - 0.197) / 0.008);
    const chin = 0.024 * (0.75 + 0.25 * man) * g2(X / 0.085) * g2((f - 0.07) / 0.045);
    w.d = brow + socket + lid + nose + wings - nostril * 0.008 + cheek + hollow + upper * 0.013 + lower * 0.017 + line + chin;
    w.socket = Math.max(0, -socket / 0.042) * 0.9;
    w.lip = Math.max(upper, lower);
    w.nostril = nostril;
    w.brow = g2((f - browF + 0.01) / 0.02) * g2((ax - 0.11) / 0.06);
  };
}

export interface HeadFrame {
  hh: number;
  chinY: number;
  cz: number;
  /** Skull ring at fraction f (interpolated). */
  at(f: number): { y: number; rx: number; rz: number; z: number };
}

export function headFrame(d: HumanDims): HeadFrame {
  const hh = d.headH;
  const chinY = d.crownY - hh;
  const cz = -0.004 * d.H;
  return {
    hh, chinY, cz,
    at(f: number) {
      const p = HEAD_PROFILE;
      let i = 0;
      while (i < p.length - 2 && p[i + 1][0] < f) i++;
      const a = p[i], b = p[i + 1];
      const t = Math.max(-0.5, Math.min(1.5, (f - a[0]) / (b[0] - a[0])));
      return {
        y: chinY + f * hh,
        rx: (a[1] + (b[1] - a[1]) * t) * hh,
        rz: (a[2] + (b[2] - a[2]) * t) * hh,
        z: cz + (a[3] + (b[3] - a[3]) * t) * hh,
      };
    },
  };
}

function ageHair(look: CharacterLook): number {
  const g = Math.max(0, Math.min(1, (look.age - 42) / 28));
  return mix(look.hair, 0xc9c6bd, g * g * 0.95);
}

/** Which parts of the head a headwear/helmet hides. */
function coverage(look: CharacterLook): { hair: 'all' | 'cap' | 'none'; face: boolean } {
  const h = look.helmet;
  if (h === 'great_helm') return { hair: 'none', face: false };
  if (h === 'bascinet') return { hair: 'none', face: false };
  if (h !== 'none') return { hair: 'none', face: true };
  switch (look.clothing.headwear) {
    case 'hood': case 'coif': case 'mitre': return { hair: 'none', face: true };
    case 'veil': case 'wimple': return { hair: 'none', face: true };
    default: return { hair: 'all', face: true };
  }
}

/** Where an imported helmet sits, in head heights: per unit of its source across, up and along; the height its brow (y 0.27) comes to; a shift back. */
const HELMET_FIT = { x: 1.86, y: 1.42, z: 1.52, browY: 0.27, brow: 0.53, back: 0.03 };

/** An imported helmet or crown on the head bone, wearing its own picture. `grow` leaves room for a coif under it. */
function wearHelmet(b: MeshBuilder, m: HelmetModel, hf: HeadFrame, grow = 0): void {
  const n = m.position.length / 3, k = HELMET_FIT, hh = hf.hh;
  const g = { vertexCount: n, indexCount: m.index.length, position: new Float32Array(n * 3), normal: new Int8Array(n * 3), color: new Uint8Array(n * 3).fill(200), skin: new Uint8Array(n * 4), index: Uint32Array.from(m.index), outfit: new Uint16Array(n * 4) };
  for (let i = 0; i < n; i++) {
    g.position[i * 3] = m.position[i * 3] * (k.x + grow) * hh;
    g.position[i * 3 + 1] = hf.chinY + (k.brow + (m.position[i * 3 + 1] - k.browY) * (k.y + grow)) * hh;
    g.position[i * 3 + 2] = hf.cz + (m.position[i * 3 + 2] * (k.z + grow) - k.back) * hh;
    g.skin[i * 4] = HB.head; g.skin[i * 4 + 1] = HB.head; g.skin[i * 4 + 3] = MAT.steel;
    g.outfit[i * 4] = Math.round(m.uv[i * 2] * 65535); g.outfit[i * 4 + 1] = Math.round(m.uv[i * 2 + 1] * 65535); g.outfit[i * 4 + 2] = WEAR.given; g.outfit[i * 4 + 3] = m.layer + 1;
  }
  b.append(g);
}

export function buildHead(b: MeshBuilder, look: CharacterLook, d: HumanDims, lod: 0 | 1 = 0, outfit: Outfit | null = null): void {
  const mark = (part: number): number => (outfit ? part : 0);
  const hf = headFrame(d);
  const hh = hf.hh;
  const skin = look.skin;
  const hair = ageHair(look);
  const cov = coverage(look);
  const mailCoif = look.armour === 'mail' && (look.helmet === 'none' || look.helmet === 'cap' || look.helmet === 'kettle' || look.helmet === 'nasal');

  b.bind(HB.head).flag(MAT.skin);
  // ---- neck ----
  const neckTop = hf.chinY + 0.12 * hh;
  b.color(skin).loft([
    { y: d.shoulderY - 0.01 * d.H, rx: 0.12 * hh * d.girth + 0.02 * hh, rz: 0.11 * hh * d.girth + 0.02 * hh, z: d.bind[HB.neck * 3 + 2], b: HB.chest },
    { y: d.neckY + 0.01 * d.H, rx: 0.115 * hh * d.girth + 0.015 * hh, rz: 0.115 * hh * d.girth + 0.015 * hh, z: d.bind[HB.neck * 3 + 2], b: HB.neck },
    { y: neckTop, rx: 0.12 * hh, rz: 0.13 * hh, z: hf.cz - 0.02 * hh, b: HB.head },
  ], { seg: 7 });

  // ---- skull: the back half a loft; the front half one sculpted surface (sculpt pass) ----
  // The face is carved into the skull's own front instead of stuck on as parts: a brow ridge over hollow sockets, a wedge of a
  // nose, cheekbones over a hollow cheek, lips and a squared chin, all as relief on one mesh, so it reads as a face at a
  // glance and no feature floats. The skin shader keeps half the facets, so the planes stay crisp.
  // Under a helmet the crown is drawn in a little, so that no head is too big for its hat.
  const skullAt = (f: number): ReturnType<HeadFrame['at']> => {
    const r = hf.at(f);
    if (look.helmet === 'none' || f <= 0.6) return r;
    const t = Math.min(1, (f - 0.6) / 0.16);
    return { ...r, y: r.y - 0.07 * hh * t, rx: r.rx * (1 - 0.17 * t), rz: r.rz * (1 - 0.17 * t) };
  };
  const rings: Ring[] = [];
  for (const [f] of HEAD_PROFILE) {
    const r = skullAt(f);
    rings.push({ y: r.y, rx: r.rx, rz: r.rz, z: r.z });
  }
  if (!cov.face) {
    b.color(skin).loft(rings, { seg: 10, capStart: true, capEnd: 0.03 * hh });
  } else {
    b.color(skin).loft(rings, { seg: lod ? 6 : 8, arc: [Math.PI / 2, Math.PI * 1.5], capStart: true, capEnd: 0.03 * hh });
    const fs = lod ? FACE_F_FAR : FACE_F;
    const cols = lod ? 9 : 21;
    const relief = faceRelief(d);
    const socket = mix(skin, 0x2e1c12, 0.5);
    const lip = mix(skin, d.female ? 0xa8433f : 0x8e4a42, d.female ? 0.42 : 0.3);
    const brows = mix(shade(hair, 0.78), 0x3a2a1e, 0.25);
    const w = { d: 0, socket: 0, lip: 0, nostril: 0, brow: 0 };
    const colors: number[] = [];
    const surf = (i: number, j: number, out: number[]): void => {
      const f = fs[i];
      const th = -Math.PI / 2 + (Math.PI * j) / (cols - 1);
      const r = skullAt(f);
      const sx = Math.sin(th), cz = Math.cos(th);
      const X = (sx * r.rx) / hh;
      relief(X, f, w);
      const k = Math.max(0, Math.min(1, cz * 3)) * w.d * hh; // no relief at the seam with the loft
      // outward along the ellipse's normal in the horizontal plane
      const nx = sx * r.rz, nz = cz * r.rx, nl = Math.hypot(nx, nz) || 1;
      out[0] = sx * r.rx + (nx / nl) * k;
      out[1] = r.y;
      out[2] = r.z + cz * r.rz + (nz / nl) * k;
      let c = skin;
      if (w.socket > 0.02) c = mix(c, socket, Math.min(0.85, w.socket));
      if (w.lip > 0.3) c = mix(c, lip, Math.min(1, (w.lip - 0.3) * 1.6));
      if (w.nostril > 0.3) c = mix(c, shade(skin, 0.45), Math.min(0.8, w.nostril - 0.2));
      if (lod && w.brow > 0.4) c = mix(c, brows, 0.6);
      colors[i * cols + j] = c;
    };
    const top = skullAt(0.97), chin = hf.at(0);
    b.grid(fs.length, cols, surf, (i, j) => colors[i * cols + j], [0, chin.y, chin.z], [0, top.y + 0.03 * hh, top.z]);
    if (lod === 0) {
      // the point on the carved face at (X across, f up), pushed out by `out` head-heights
      const at = (X: number, f: number, out: number, p: number[]): void => {
        const r = hf.at(f);
        const th = Math.asin(Math.max(-0.99, Math.min(0.99, (X * hh) / r.rx)));
        relief(X, f, w);
        const k = (w.d + out) * hh;
        const nx = Math.sin(th) * r.rz, nz = Math.cos(th) * r.rx, nl = Math.hypot(nx, nz) || 1;
        p[0] = Math.sin(th) * r.rx + (nx / nl) * k; p[1] = r.y; p[2] = r.z + Math.cos(th) * r.rz + (nz / nl) * k;
      };
      const p = [0, 0, 0];
      // eyes in the sockets (eye bone: blink = scale y): an almond of white under the lid, a dark iris, the lash line
      const iris = mix(eyeColour(look), 0x0a0705, 0.35);
      b.bind(HB.eyes);
      for (const s of [1, -1]) {
        at(s * 0.108, 0.47, 0.012, p);
        b.push().translate(p[0], p[1], p[2]).rotate(0, s * 0.3, s * 0.05);
        b.color(0xdcd3c4).flag(MAT.glossy).box(0, 0, -0.004 * hh, 0.1 * hh, 0.036 * hh, 0.02 * hh, 0.55, 0.8);
        b.color(iris).box(0, -0.002 * hh, 0.004 * hh, 0.036 * hh, 0.032 * hh, 0.01 * hh, 0.75, 1);
        b.color(mix(shade(hair, 0.45), 0x140c08, 0.5)).flag(MAT.hair).push().translate(0, 0.019 * hh, 0.002 * hh).rotate(0.4, 0, 0);
        b.box(0, 0, 0, 0.108 * hh, 0.009 * hh, 0.016 * hh, 0.8, 1);
        b.pop();
        b.pop();
      }
      // brows on the ridge
      b.bind(HB.head).color(brows).flag(MAT.hair);
      for (const s of [1, -1]) {
        at(s * 0.11, 0.565, 0.006, p);
        b.push().translate(p[0], p[1], p[2]).rotate(0.15, s * 0.35, s * -0.12);
        b.box(0, 0, 0, 0.115 * hh, 0.022 * hh, 0.026 * hh, 0.65, 1);
        b.pop();
      }
      b.flag(MAT.skin);
      // the dark of the mouth on its own bone (talk/eat open it), in the line between the carved lips
      at(0, 0.197, 0.004, p);
      b.bind(HB.mouth).color(0x3a1612).box(0, p[1], p[2] - 0.006 * hh, 0.1 * hh, 0.01 * hh, 0.02 * hh);
      b.bind(HB.head);
    }
    // ears: a shell with the hollow of the bowl
    const ear = hf.at(0.43);
    for (const s of [1, -1]) {
      b.color(shade(skin, 0.95)).push().translate(s * ear.rx * 0.97, ear.y, ear.z - 0.03 * hh).rotate(0, s * 0.3, 0);
      b.sphere(0, 0, 0, 0.035 * hh, 0.09 * hh, 0.058 * hh, lod ? 4 : 6, 3);
      b.pop();
      if (!lod) b.color(shade(skin, 0.72)).sphere(s * (ear.rx * 0.97 + 0.02 * hh), ear.y, ear.z - 0.024 * hh, 0.014 * hh, 0.05 * hh, 0.03 * hh, 5, 3);
    }
  }

  b.flag(MAT.cloth);
  // ---- beard ----
  if (look.beard > 0 && look.sex === 'm' && d.child < 0.3 && cov.face) buildBeard(b, look, hf, hair);

  // ---- hair ----
  if (cov.hair !== 'none') buildHair(b, look, d, hf, hair, false, lod);
  else if (look.clothing.headwear === 'veil' || look.clothing.headwear === 'wimple') {
    if (look.hairStyle === 4) buildHair(b, look, d, hf, hair, true, lod); // braids peek out under a veil
  }

  // ---- coif of mail ----
  if (mailCoif) { b.wear(mark(WEAR.mailHood)); buildHoodShell(b, d, hf, 0x8d9299, true); b.wear(0); }

  // ---- headwear ----
  if (look.helmet !== 'none') {
    if (outfit?.helmet) wearHelmet(b, outfit.helmet, hf, look.armour === 'mail' ? 0.1 : 0);
    else { b.wear(mark(WEAR.helm)); buildHelmet(b, look.helmet, d, hf, look, outfit !== null); b.wear(0); }
    const hw = look.clothing.headwear;
    if (hw === 'crown' || hw === 'circlet') buildCrown(b, hf, hw === 'crown', 0.07 * hh, look);
  } else {
    const crown = outfit && look.clothing.headwear === 'crown' ? crownModel() : null;
    if (crown) wearHelmet(b, crown, hf);
    else {
      const hw = look.clothing.headwear;
      b.wear(hw === 'hood' || hw === 'coif' || hw === 'veil' || hw === 'wimple' || hw === 'felt_hat' ? mark(WEAR.hood) : 0);
      buildHeadwear(b, look, d, hf, hair);
      b.wear(0);
    }
  }
  b.bind(HB.head).flag(MAT.cloth);
}

/** Eye colour from the hair and skin (fixed per look): dark hair mostly brown, fair and red hair often blue, grey or green. */
export function eyeColour(look: CharacterLook): number {
  const r = (look.hair >> 16) & 255, g = (look.hair >> 8) & 255, bl = look.hair & 255;
  const lum = (0.3 * r + 0.59 * g + 0.11 * bl) / 255;
  const h = (Math.imul(look.hair ^ Math.imul(look.skin, 31), 2654435761) >>> 0) % 1000 / 1000;
  const pick = (table: ReadonlyArray<readonly [number, number]>): number => {
    let acc = 0;
    for (const [w, c] of table) { acc += w; if (h < acc) return c; }
    return table[table.length - 1][1];
  };
  if (lum < 0.2) return pick([[0.5, 0x3b2516], [0.4, 0x5a3a22], [0.1, 0x7a6033]]);
  if (lum < 0.4) return pick([[0.35, 0x5a3a22], [0.25, 0x7a6033], [0.15, 0x5d7445], [0.15, 0x4f7396], [0.1, 0x77828c]]);
  return pick([[0.35, 0x4f7396], [0.2, 0x77828c], [0.2, 0x5d7445], [0.15, 0x6f93b4], [0.1, 0x7a6033]]);
}

function buildBeard(b: MeshBuilder, look: CharacterLook, hf: HeadFrame, hair: number): void {
  const hh = hf.hh;
  const lvl = Math.min(4, look.beard);
  const col = lvl === 1 ? mix(look.skin, hair, 0.42) : shade(hair, 0.95);
  // (stubble too stands clear of the face: the two are cut into different facets, and a thinner shell sinks in stripes)
  const thick = [0, 0.027, 0.034, 0.045, 0.05][lvl] * hh;
  const len = [0, 0, 0.05, 0.12, 0.32][lvl] * hh;
  // (stubble is a shadow on the skin; only a beard has strands)
  b.bind(HB.head).color(col).flag(lvl === 1 ? MAT.skin : MAT.hair);
  const ring = (f: number, k = 1): Ring => { const r = hf.at(f); return { y: r.y, rx: r.rx + thick * k, rz: r.rz + thick * k, z: r.z }; };
  // sideburns + cheeks (leave the mouth free)
  for (const s of [1, -1]) {
    const arc: [number, number] = s > 0 ? [0.55, 1.75] : [-1.75, -0.55];
    b.loft([ring(0.36, 0.6), ring(0.24), ring(0.13)], { seg: 4, arc });
  }
  // chin and jaw (below the mouth)
  const rs: Ring[] = [ring(0.14), ring(0.07), ring(0.0)];
  if (len > 0) {
    const c = hf.at(0);
    rs.push({ y: c.y - len * 0.5, rx: c.rx + thick * 0.9, rz: c.rz + thick * 0.6, z: c.z + 0.02 * hh });
    rs.push({ y: c.y - len, rx: c.rx * 0.4, rz: c.rz * 0.32, z: c.z + 0.035 * hh });
  }
  b.loft(rs, { seg: 8, arc: [-1.75, 1.75], capEnd: len > 0 });
  if (lvl >= 2) {
    // moustache
    const m = hf.at(0.25);
    b.push().translate(0, m.y, m.z + m.rz * 0.96 + 0.01 * hh);
    b.box(0, 0, 0, 0.2 * hh, 0.04 * hh, 0.04 * hh, 0.8, 1);
    b.pop();
  }
  b.flag(MAT.cloth);
}

function hairRing(hf: HeadFrame, f: number, add: number, tilt = 0, extra: Partial<Ring> = {}): Ring {
  const r = hf.at(f);
  return { y: r.y, rx: r.rx + add, rz: r.rz + add, z: r.z, tilt, ...extra };
}

function buildHair(b: MeshBuilder, look: CharacterLook, d: HumanDims, hf: HeadFrame, hair: number, braidsOnly: boolean, lod: 0 | 1 = 0): void {
  const hh = hf.hh;
  const style = ((look.hairStyle % 8) + 8) % 8;
  // (the far head has so few facets that its forehead would come through a cap of the near one's thickness)
  const t = (lod ? 0.062 : 0.034) * hh;
  b.bind(HB.head).color(hair).flag(MAT.hair);
  const bald = style !== 7 && d.elder > 0.6 && look.sex === 'm' && (look.hairStyle & 1) === 1;
  if (!braidsOnly) {
    if (style === 7 || bald) {
      // tonsure / balding: a fringe ring, bare crown
      b.loft([hairRing(hf, 0.4, t * 0.8, 0.05 * hh), hairRing(hf, 0.55, t, 0.06 * hh), hairRing(hf, 0.7, t * 0.7, 0.07 * hh)], { seg: 10 });
    } else if (style === 1) {
      // bowl cut
      b.loft([
        hairRing(hf, 0.48, t * 1.35, 0.075 * hh),
        hairRing(hf, 0.58, t * 1.3, 0.04 * hh),
        hairRing(hf, 0.75, t * 1.3, 0.02 * hh),
        hairRing(hf, 0.87, t * 1.35),
        hairRing(hf, 0.93, t * 1.1),
        hairRing(hf, 0.98, t * 0.6),
      ], { seg: 10, capEnd: 0.04 * hh });
    } else {
      const front = style === 0 ? 0.25 * hh : 0.22 * hh;
      b.loft([
        hairRing(hf, 0.44, t * (style === 0 ? 0.6 : 1.1), front),
        hairRing(hf, 0.6, t, 0.12 * hh),
        hairRing(hf, 0.76, t * 1.2, 0.04 * hh),
        hairRing(hf, 0.87, t * 1.35),
        hairRing(hf, 0.93, t * 1.1),
        hairRing(hf, 0.98, t * 0.55),
      ], { seg: 10, capEnd: 0.035 * hh });
      if (style === 0 && look.sex === 'm') {
        // cropped: a tiny forelock tuft for character
        const f = hf.at(0.75);
        b.sphere(0.04 * hh, f.y + 0.02 * hh, f.z + f.rz * 0.92, 0.09 * hh, 0.05 * hh, 0.05 * hh, 5, 3);
      }
    }
    if (style === 2 || style === 3) {
      // loose hair falling over the back
      const lowY = style === 2 ? d.shoulderY - 0.02 * d.H : d.chestY - 0.03 * d.H;
      const top = hf.at(0.45);
      b.loft([
        { y: top.y, rx: top.rx + t, rz: top.rz + t, z: top.z, b: HB.head },
        { y: hf.chinY - 0.02 * hh, rx: top.rx * 0.98 + t, rz: top.rz * 0.9, z: top.z - 0.05 * hh, b: HB.head },
        { y: (hf.chinY + lowY) / 2, rx: top.rx * 1.02 + t, rz: top.rz * 0.8, z: top.z - 0.14 * hh, b: [HB.head, HB.chest, 0.5] },
        { y: lowY, rx: top.rx * 0.92 + t, rz: top.rz * 0.6, z: top.z - 0.24 * hh, b: HB.chest, jag: 0.015 * hh },
      ], { seg: 10, arc: [1.05, TAU - 1.05] });
    }
    if (style === 6) {
      const bun = hf.at(0.42);
      b.sphere(0, bun.y, bun.z - bun.rz - 0.06 * hh, 0.15 * hh, 0.13 * hh, 0.12 * hh, 7, 4);
    }
  }
  if (style === 4 || style === 5) {
    const plait = (pts: readonly (readonly [number, number, number, number])[]): void => {
      for (let i = 0; i < pts.length; i++) {
        const [x, y, z, w] = pts[i];
        b.bind(w <= 0 ? HB.head : w >= 1 ? HB.chest : [HB.head, HB.chest, w]);
        b.sphere(x, y, z, 0.055 * hh * (1 - i * 0.06), 0.075 * hh, 0.055 * hh * (1 - i * 0.06), 5, 3);
      }
      b.bind(HB.head);
    };
    const e = hf.at(0.35);
    if (style === 4) {
      for (const s of [1, -1]) {
        const x0 = s * (e.rx - 0.02 * hh);
        const pts: [number, number, number, number][] = [];
        const n = 6;
        for (let i = 0; i < n; i++) {
          const k = i / (n - 1);
          const y = e.y - k * (e.y - (d.chestY + 0.03 * d.H));
          const x = x0 + s * Math.sin(k * 1.4) * 0.09 * hh;
          const z = e.z - 0.03 * hh + Math.sin(k * 2.2) * 0.2 * hh;
          pts.push([x, y, z, k < 0.25 ? 0 : (k - 0.25) / 0.75]);
        }
        plait(pts);
      }
    } else {
      const pts: [number, number, number, number][] = [];
      const n = 6;
      for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        const y = e.y - k * (e.y - (d.waistY + 0.06 * d.H));
        const z = e.z - e.rz - 0.02 * hh - Math.sin(k * 1.4) * 0.12 * hh;
        pts.push([0, y, z, k < 0.2 ? 0 : (k - 0.2) / 0.8]);
      }
      plait(pts);
    }
  }
  b.flag(MAT.cloth);
}

/** Hood or mail coif: shell around the skull with an open face, plus a shoulder cape. */
function buildHoodShell(b: MeshBuilder, d: HumanDims, hf: HeadFrame, color: number, mail: boolean, dagged = false, liripipe = 0): void {
  const hh = hf.hh;
  const t = (mail ? 0.04 : 0.055) * hh;
  const open = mail ? 0.78 : 0.72;
  b.color(color).flag(mail ? MAT.steel : MAT.cloth).bind(HB.head);
  const ring = (f: number, add: number, tilt = 0): Ring => {
    const r = hf.at(f);
    return { y: r.y, rx: r.rx + add, rz: r.rz + add, z: r.z, tilt };
  };
  b.loft([ring(0.06, t * 1.3, -0.04 * hh), ring(0.3, t), ring(0.6, t), ring(0.82, t)], { seg: 10, arc: [open, TAU - open] });
  // crown of the hood (closed)
  b.loft([ring(0.82, t), ring(0.96, t * 0.9), { ...ring(1.02, t * 0.4), z: hf.cz - (mail ? 0.02 : 0.07) * hh }], { seg: 10, capEnd: mail ? 0.02 * hh : 0.06 * hh });
  // shoulder cape: hugs the neck, rounds over the shoulders, ends at the upper chest
  const sw = d.shoulderX;
  b.loft([
    { y: hf.chinY + 0.08 * hh, rx: 0.2 * hh + t, rz: 0.22 * hh + t, z: hf.cz, b: HB.head },
    { y: d.neckY, rx: 0.3 * hh + t, rz: 0.3 * hh + t, z: hf.cz - 0.02 * hh, b: [HB.head, HB.chest, 0.7] },
    { y: d.shoulderY + 0.018 * d.H, rx: sw + 0.02 * d.H, rz: 0.062 * d.H * d.torsoW + 0.016 * d.H, z: -0.008 * d.H, b: HB.chest },
    { y: d.shoulderY - 0.012 * d.H, rx: sw + 0.042 * d.H, rz: 0.07 * d.H * d.torsoW + 0.022 * d.H, z: -0.006 * d.H, b: HB.chest },
    { y: d.shoulderY - (mail ? 0.06 : 0.085) * d.H, rx: sw + (mail ? 0.046 : 0.05) * d.H, rz: 0.075 * d.H * d.torsoW + 0.026 * d.H, z: -0.004 * d.H, b: HB.chest, jag: dagged ? 0.02 * d.H : 0 },
  ], { seg: 10, phase: Math.PI / 10 });
  if (liripipe > 0) {
    const top = hf.at(0.9);
    b.bind(HB.head);
    b.tube(0, top.y, top.z - top.rz * 0.6, 0, top.y - liripipe * 0.5, top.z - top.rz - 0.15 * hh, 0.06 * hh, 0.04 * hh, 5);
    b.bind([HB.head, HB.chest, 0.8]);
    b.tube(0, top.y - liripipe * 0.5, top.z - top.rz - 0.15 * hh, 0, top.y - liripipe, top.z - top.rz - 0.2 * hh, 0.04 * hh, 0.025 * hh, 5);
  }
  b.bind(HB.head).flag(MAT.cloth);
}

/** The masks of the wild tribes: a shell before the face from the brow to the chin, tied round the head, with what makes it theirs. */
function buildMask(b: MeshBuilder, hf: HeadFrame, kind: string, look: CharacterLook): void {
  const hh = hf.hh, bone = kind === 'mask_skull', crow = kind === 'mask_crow', horn = kind === 'mask_horn';
  const c = bone ? 0xd9ceb4 : crow ? 0x24242a : horn ? 0x6b2f22 : 0x7a6242;
  const ring = (f: number, add: number): Ring => { const r = hf.at(f); return { y: r.y, rx: r.rx + add * hh, rz: r.rz + (add + 0.02) * hh, z: r.z + 0.015 * hh }; };
  b.color(c).flag(crow ? MAT.leather : MAT.wood);
  // the shell, bulging at the cheeks; its edge a shade darker
  b.loft([ring(0.02, 0.03), ring(0.2, 0.06), ring(0.42, 0.065), ring(0.62, 0.06), ring(0.8, 0.045)], { seg: 10, arc: [-1.25, 1.25] });
  b.color(shade(c, 0.7)).loft([ring(0.76, 0.055), ring(0.83, 0.05)], { seg: 10, arc: [-1.3, 1.3] });
  // the thong round the back of the head
  b.color(0x3a2a1c).flag(MAT.leather).loft([ring(0.55, 0.03), ring(0.6, 0.03)], { seg: 10, arc: [1.1, TAU - 1.1] });
  // eyes: two dark holes, the brow over them
  const eye = hf.at(0.52), fz = eye.z + eye.rz + 0.075 * hh;
  for (const s of [1, -1]) {
    b.color(0x0c0a08).flag(MAT.cloth).sphere(s * eye.rx * 0.46, eye.y, fz - 0.05 * hh, 0.085 * hh, 0.07 * hh, 0.05 * hh, 7, 5);
    if (!crow) b.color(shade(c, 0.82)).flag(MAT.wood).push().translate(s * eye.rx * 0.46, eye.y + 0.085 * hh, fz - 0.02 * hh).rotate(0, 0, -s * 0.28).box(0, 0, 0, 0.24 * hh, 0.045 * hh, 0.06 * hh).pop();
  }
  const mouth = hf.at(0.16), mz = mouth.z + mouth.rz + 0.075 * hh;
  if (bone) {
    // a wolf's upper jaw over his own, teeth down
    b.color(shade(c, 0.94)).loft([{ y: hf.at(0.2).y, rx: 0.15 * hh, rz: 0.2 * hh, z: mz + 0.02 * hh }, { y: hf.at(0.42).y, rx: 0.13 * hh, rz: 0.12 * hh, z: mz - 0.01 * hh }], { seg: 8, capStart: true, capEnd: true });
    for (let i = -2; i <= 2; i++) b.color(0xf0e8d2).tube(i * 0.055 * hh, hf.at(0.2).y, mz + (0.17 - Math.abs(i) * 0.03) * hh, i * 0.055 * hh, hf.at(0.2).y - (Math.abs(i) === 2 ? 0.13 : 0.07) * hh, mz + (0.17 - Math.abs(i) * 0.03) * hh, 0.018 * hh, 0.004 * hh, 4);
  } else if (crow) {
    const n = hf.at(0.4);
    b.color(0x3b3428).flag(MAT.wood).tube(0, n.y, fz - 0.06 * hh, 0, n.y - 0.24 * hh, fz + 0.46 * hh, 0.1 * hh, 0.012 * hh, 7);
    for (let i = -3; i <= 3; i++) { const t = hf.at(0.85); b.color(i % 2 ? 0x1b1b20 : 0x33343c).flag(MAT.cloth).push().translate(i * 0.12 * hh, t.y, t.z + 0.05 * hh).rotate(-0.55, 0, -i * 0.2).box(0, 0.22 * hh, 0, 0.09 * hh, 0.44 * hh, 0.015 * hh, 0.3, 1).pop(); }
  } else if (horn) {
    for (const s of [1, -1]) {
      const t = hf.at(0.8), x0 = s * t.rx * 0.75, y0 = t.y, z0 = t.z + 0.12 * hh;
      b.color(0xcdbf9f).flag(MAT.wood).tube(x0, y0, z0, x0 + s * 0.3 * hh, y0 + 0.2 * hh, z0 + 0.04 * hh, 0.07 * hh, 0.055 * hh, 6);
      b.color(0xb5a27e).tube(x0 + s * 0.3 * hh, y0 + 0.2 * hh, z0 + 0.04 * hh, x0 + s * 0.4 * hh, y0 + 0.52 * hh, z0 + 0.02 * hh, 0.055 * hh, 0.01 * hh, 6);
    }
    b.color(0xd8cdb0).box(0, mouth.y + 0.02 * hh, mz, 0.26 * hh, 0.06 * hh, 0.03 * hh);
  } else {
    // bark: a long slab, moss on the brow and three strokes of white down each cheek
    b.color(0x5a4630).box(0, hf.at(0.4).y, fz - 0.01 * hh, 0.1 * hh, 0.34 * hh, 0.07 * hh, 0.7, 0.6);
    b.color(0x5f7038).flag(MAT.cloth); for (let i = -2; i <= 2; i++) { const t = hf.at(0.82); b.sphere(i * 0.13 * hh, t.y + 0.02 * hh, t.z + t.rz * (1 - Math.abs(i) * 0.12) + 0.03 * hh, 0.09 * hh, 0.06 * hh, 0.07 * hh, 6, 4); }
    b.color(0xe6dfcc); for (const s of [1, -1]) for (let i = 0; i < 3; i++) b.box(s * (0.14 + i * 0.075) * hh, hf.at(0.26).y, mz - (0.0 + i * 0.045) * hh, 0.022 * hh, 0.16 * hh, 0.03 * hh);
  }
  void look;
}

function buildHeadwear(b: MeshBuilder, look: CharacterLook, d: HumanDims, hf: HeadFrame, hair: number): void {
  const hh = hf.hh;
  const hw = look.clothing.headwear;
  const hc = look.clothing.headColor;
  b.bind(HB.head).flag(MAT.cloth);
  switch (hw) {
    case 'hood':
      buildHoodShell(b, d, hf, hc ?? shade(look.clothing.tunic, 0.85), false, look.culture === 'teuton', look.clothing.trim !== undefined ? 0.35 * hh : 0.22 * hh);
      break;
    case 'coif': {
      const c = hc ?? 0xece5d4;
      b.color(c);
      const ring = (f: number, add: number, tilt = 0): Ring => { const r = hf.at(f); return { y: r.y, rx: r.rx + add, rz: r.rz + add, z: r.z, tilt }; };
      // linen coif: covers ears and hair, a raised seam over the crown and a chin tie
      b.loft([ring(0.16, 0.035 * hh, -0.08 * hh), ring(0.45, 0.045 * hh), ring(0.7, 0.045 * hh, 0.04 * hh)], { seg: 10, arc: [0.95, TAU - 0.95] });
      b.loft([ring(0.7, 0.045 * hh, 0.04 * hh), ring(0.88, 0.04 * hh), ring(0.99, 0.028 * hh)], { seg: 10, capEnd: 0.035 * hh });
      // front hem band so it reads as cloth, not a bald head
      b.color(shade(c, 0.88)).loft([ring(0.66, 0.05 * hh, 0.045 * hh), ring(0.72, 0.05 * hh, 0.045 * hh)], { seg: 10, arc: [-1.2, 1.2] });
      const top = hf.at(0.9);
      b.color(shade(c, 0.9)).push().translate(0, top.y + top.rx * 0.32, top.z).rotate(0, 0, 0);
      b.box(0, 0, 0, 0.035 * hh, 0.03 * hh, top.rz * 1.9, 1, 0.6);
      b.pop();
      // chin tie
      const tieY = hf.at(0.08).y;
      const c0 = hf.at(0.08);
      b.color(shade(c, 0.92));
      for (const s of [1, -1]) b.tube(s * (hf.at(0.3).rx + 0.03 * hh), hf.at(0.3).y, c0.z - 0.02 * hh, s * c0.rx * 0.6, tieY - 0.03 * hh, c0.z + c0.rz * 0.6, 0.014 * hh, 0.014 * hh, 4, false);
      break;
    }
    case 'straw_hat': {
      const c = hc ?? 0xd4b064;
      const base = hf.at(0.74);
      b.color(c).flag(MAT.wood);
      b.loft([
        { y: base.y, rx: base.rx + 0.045 * hh, rz: base.rz + 0.045 * hh, z: base.z, tilt: 0.03 * hh },
        { y: base.y + 0.14 * hh, rx: base.rx * 0.85, rz: base.rz * 0.85, z: base.z },
        { y: base.y + 0.3 * hh, rx: base.rx * 0.32, rz: base.rz * 0.32, z: base.z },
      ], { seg: 10, capEnd: 0.03 * hh });
      // brim, drooping slightly
      b.color(shade(c, 0.95)).loft([
        { y: base.y + 0.01 * hh, rx: base.rx + 0.04 * hh, rz: base.rz + 0.04 * hh, z: base.z, tilt: 0.03 * hh },
        { y: base.y - 0.04 * hh, rx: base.rx + 0.34 * hh, rz: base.rz + 0.34 * hh, z: base.z, tilt: 0.03 * hh },
      ], { seg: 12 });
      b.color(shade(c, 0.7)).loft([
        { y: base.y + 0.015 * hh, rx: base.rx + 0.05 * hh, rz: base.rz + 0.05 * hh, z: base.z, tilt: 0.03 * hh },
        { y: base.y + 0.06 * hh, rx: base.rx + 0.03 * hh, rz: base.rz + 0.03 * hh, z: base.z, tilt: 0.03 * hh },
      ], { seg: 10 });
      break;
    }
    case 'felt_hat': {
      const c = hc ?? 0x4e3d2c;
      const base = hf.at(0.72);
      b.color(c);
      b.loft([
        { y: base.y, rx: base.rx + 0.04 * hh, rz: base.rz + 0.04 * hh, z: base.z, tilt: 0.04 * hh },
        { y: base.y + 0.2 * hh, rx: base.rx + 0.02 * hh, rz: base.rz + 0.03 * hh, z: base.z - 0.02 * hh },
        { y: base.y + 0.32 * hh, rx: base.rx * 0.7, rz: base.rz * 0.75, z: base.z - 0.04 * hh },
      ], { seg: 10, capEnd: 0.02 * hh });
      // brim turned up at the back
      b.color(shade(c, 0.9)).loft([
        { y: base.y + 0.01 * hh, rx: base.rx + 0.035 * hh, rz: base.rz + 0.035 * hh, z: base.z, tilt: 0.04 * hh },
        { y: base.y + 0.02 * hh, rx: base.rx + 0.2 * hh, rz: base.rz + 0.22 * hh, z: base.z + 0.02 * hh, tilt: -0.05 * hh },
      ], { seg: 12 });
      if (look.clothing.trim !== undefined) {
        b.color(look.clothing.trim).loft([
          { y: base.y + 0.03 * hh, rx: base.rx + 0.045 * hh, rz: base.rz + 0.045 * hh, z: base.z, tilt: 0.04 * hh },
          { y: base.y + 0.08 * hh, rx: base.rx + 0.04 * hh, rz: base.rz + 0.045 * hh, z: base.z - 0.005 * hh, tilt: 0.04 * hh },
        ], { seg: 10 });
        // feather
        b.color(0xe8e2d0).push().translate(base.rx * 0.8, base.y + 0.12 * hh, base.z - 0.1 * hh).rotate(-0.5, 0, -0.5);
        b.box(0, 0.12 * hh, 0, 0.03 * hh, 0.28 * hh, 0.08 * hh, 0.3, 0.5);
        b.pop();
      }
      break;
    }
    case 'mask_skull': case 'mask_crow': case 'mask_horn': case 'mask_bark':
      buildMask(b, hf, hw, look);
      break;
    case 'veil':
      buildVeil(b, d, hf, hc ?? 0xf0ebe0, false);
      break;
    case 'wimple':
      buildVeil(b, d, hf, hc ?? 0xf3efe6, true);
      break;
    case 'circlet':
      buildCrown(b, hf, false, 0, look);
      break;
    case 'crown':
      buildCrown(b, hf, true, 0, look);
      break;
    case 'mitre': {
      const c = hc ?? 0xf2ede2;
      const base = hf.at(0.72);
      b.color(c);
      // band
      b.loft([
        { y: base.y, rx: base.rx + 0.03 * hh, rz: base.rz + 0.03 * hh, z: base.z, tilt: 0.03 * hh },
        { y: base.y + 0.12 * hh, rx: base.rx + 0.03 * hh, rz: base.rz + 0.03 * hh, z: base.z },
      ], { seg: 10 });
      // two peaks
      for (const s of [1, -1]) {
        b.push().translate(0, base.y + 0.1 * hh, base.z + s * base.rz * 0.45).rotate(s * -0.12, 0, 0);
        b.slab([[-base.rx - 0.02 * hh, 0], [base.rx + 0.02 * hh, 0], [base.rx * 0.6, 0.45 * hh], [0, 0.62 * hh], [-base.rx * 0.6, 0.45 * hh]], 0.03 * hh);
        b.pop();
      }
      b.color(0xd4af37).flag(MAT.gold);
      b.loft([
        { y: base.y + 0.02 * hh, rx: base.rx + 0.035 * hh, rz: base.rz + 0.035 * hh, z: base.z, tilt: 0.03 * hh },
        { y: base.y + 0.07 * hh, rx: base.rx + 0.035 * hh, rz: base.rz + 0.035 * hh, z: base.z, tilt: 0.03 * hh },
      ], { seg: 10 });
      b.box(0, base.y + 0.38 * hh, base.z + base.rz * 0.45 + 0.02 * hh, 0.04 * hh, 0.5 * hh, 0.02 * hh);
      b.flag(MAT.cloth);
      break;
    }
    default:
      break;
  }
  void hair;
}

function buildVeil(b: MeshBuilder, d: HumanDims, hf: HeadFrame, color: number, wimple: boolean): void {
  const hh = hf.hh;
  const t = 0.05 * hh;
  b.color(color).bind(HB.head).flag(MAT.cloth);
  if (wimple) {
    // wrapped around the neck and chin, face open above the chin
    b.loft([
      { y: d.shoulderY - 0.005 * d.H, rx: 0.36 * hh, rz: 0.34 * hh, z: hf.cz - 0.02 * hh, b: HB.chest },
      { y: d.neckY + 0.01 * d.H, rx: 0.26 * hh, rz: 0.3 * hh, z: hf.cz + 0.02 * hh, b: [HB.chest, HB.head, 0.6] },
      { y: hf.chinY - 0.02 * hh, rx: 0.24 * hh, rz: 0.3 * hh, z: hf.cz + 0.08 * hh, b: HB.head },
      { y: hf.chinY + 0.06 * hh, rx: 0.2 * hh, rz: 0.24 * hh, z: hf.cz + 0.12 * hh, b: HB.head },
    ], { seg: 10, capEnd: true });
    const ring = (f: number, add: number): Ring => { const r = hf.at(f); return { y: r.y, rx: r.rx + add, rz: r.rz + add, z: r.z }; };
    b.loft([ring(0.05, 0.03 * hh), ring(0.3, t * 0.7), ring(0.62, t * 0.7)], { seg: 10, arc: [0.95, TAU - 0.95] });
  }
  // veil over the crown, falling to the shoulders behind
  const ring = (f: number, add: number, tilt = 0): Ring => { const r = hf.at(f); return { y: r.y, rx: r.rx + add, rz: r.rz + add, z: r.z, tilt }; };
  b.loft([
    ring(0.66, t, 0.04 * hh),
    ring(0.84, t * 0.95),
    ring(0.97, t * 0.7),
  ], { seg: 10, capEnd: 0.04 * hh });
  const top = hf.at(0.66);
  b.loft([
    { y: top.y + 0.04 * hh, rx: top.rx + t, rz: top.rz + t, z: top.z },
    { y: hf.at(0.35).y, rx: top.rx + t * 1.3, rz: top.rz + t * 1.1, z: top.z - 0.04 * hh },
    { y: hf.chinY - 0.05 * hh, rx: top.rx + t * 1.6, rz: top.rz + t * 0.9, z: top.z - 0.1 * hh, b: [HB.head, HB.chest, 0.4] },
    { y: d.shoulderY - 0.03 * d.H, rx: top.rx + t * 1.4, rz: top.rz * 0.8, z: top.z - 0.2 * hh, b: HB.chest, jag: 0.01 * hh },
  ], { seg: 10, arc: [1.2, TAU - 1.2] });
}

function buildCrown(b: MeshBuilder, hf: HeadFrame, full: boolean, lift: number, look: CharacterLook): void {
  const hh = hf.hh;
  const base = hf.at(0.74);
  const y0 = base.y + lift;
  const rx = base.rx + 0.035 * hh + lift * 0.3, rz = base.rz + 0.035 * hh + lift * 0.3;
  const h = full ? 0.1 * hh : 0.045 * hh;
  b.bind(HB.head).color(0xd8b13a).flag(MAT.gold);
  b.loft([{ y: y0, rx, rz, z: base.z, tilt: 0.03 * hh }, { y: y0 + h, rx: rx * 1.03, rz: rz * 1.03, z: base.z, tilt: 0.03 * hh }], { seg: 12 });
  if (full) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const x = Math.sin(a) * rx * 1.03, z = base.z + Math.cos(a) * rz * 1.03;
      const yy = y0 + h + 0.03 * hh * Math.cos(a);
      b.push().translate(x, yy, z).rotate(0, a, 0);
      b.slab([[-0.04 * hh, 0], [0.04 * hh, 0], [0.025 * hh, 0.06 * hh], [0, 0.11 * hh], [-0.025 * hh, 0.06 * hh]], 0.015 * hh);
      b.pop();
    }
    // jewels
    b.flag(MAT.glossy);
    const jewels = [0xb0182a, 0x1f4fb0, 0x1d8a4a];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      b.color(jewels[i % 3]).sphere(Math.sin(a) * rx * 1.05, y0 + h * 0.5 + 0.03 * hh * Math.cos(a), base.z + Math.cos(a) * rz * 1.05, 0.022 * hh, 0.022 * hh, 0.015 * hh, 5, 3);
    }
  } else if (look.clothing.trim !== undefined) {
    b.color(0xb0182a).flag(MAT.glossy).sphere(0, y0 + h * 0.5 + 0.03 * hh, base.z + rz * 1.04, 0.022 * hh, 0.022 * hh, 0.014 * hh, 5, 3);
  }
  b.flag(MAT.cloth);
}

const STEEL = 0xaab0b8;
function buildHelmet(b: MeshBuilder, kind: HelmetLook, d: HumanDims, hf: HeadFrame, look: CharacterLook, painted = false): void {
  const hh = hf.hh;
  const t = (look.armour === 'mail' ? 0.085 : 0.055) * hh;
  b.bind(HB.head).color(STEEL).flag(MAT.steel);
  const ring = (f: number, add: number, tilt = 0, extra: Partial<Ring> = {}): Ring => { const r = hf.at(f); return { y: r.y, rx: r.rx + add, rz: r.rz + add, z: r.z, tilt, ...extra }; };
  switch (kind) {
    case 'cap':
      b.loft([ring(0.6, t, 0.02 * hh), ring(0.8, t), ring(0.93, t * 0.8), ring(1.0, t * 0.3)], { seg: 10, capEnd: 0.04 * hh });
      b.color(shade(STEEL, 0.8)).loft([ring(0.58, t * 1.25, 0.02 * hh), ring(0.65, t * 1.25, 0.02 * hh)], { seg: 10 });
      break;
    case 'kettle':
      b.loft([ring(0.62, t, 0.01 * hh), ring(0.82, t), ring(0.95, t * 0.8), ring(1.02, t * 0.2)], { seg: 10, capEnd: 0.05 * hh });
      b.color(shade(STEEL, 0.92)).loft([ring(0.64, t * 1.1, 0.01 * hh), { ...ring(0.52, t + 0.24 * hh, 0.01 * hh) }], { seg: 12 });
      break;
    case 'nasal': {
      b.loft([ring(0.6, t, 0.01 * hh), ring(0.78, t), ring(0.92, t * 0.6)], { seg: 10, capEnd: 0.2 * hh });
      b.color(shade(STEEL, 0.8)).loft([ring(0.58, t * 1.2, 0.01 * hh), ring(0.66, t * 1.2, 0.01 * hh)], { seg: 10 });
      const n = hf.at(0.4);
      b.color(STEEL).box(0, n.y + 0.09 * hh, n.z + n.rz + 0.045 * hh, 0.06 * hh, 0.32 * hh, 0.03 * hh);
      break;
    }
    case 'great_helm': {
      const top = hf.at(0.98);
      const w = 0.345 * hh + t;
      b.loft([
        { y: hf.chinY - 0.1 * hh, rx: w, rz: w * 1.04, z: hf.cz + 0.02 * hh },
        { y: hf.at(0.5).y, rx: w * 1.02, rz: w * 1.08, z: hf.cz + 0.02 * hh },
        { y: top.y + 0.02 * hh, rx: w * 0.98, rz: w * 1.04, z: hf.cz },
        { y: top.y + 0.06 * hh, rx: w * 0.9, rz: w * 0.96, z: hf.cz },
      ], { seg: 12, capStart: true, capEnd: true, phase: Math.PI / 12 });
      const e = hf.at(0.5);
      // eye slits
      b.wear(0).color(0x141414).flag(MAT.cloth);
      for (const s of [1, -1]) b.box(s * 0.15 * hh, e.y, hf.cz + 0.02 * hh + w * 1.06, 0.2 * hh, 0.035 * hh, 0.03 * hh);
      // breaths
      for (let i = 0; i < 4; i++) b.box(0.13 * hh, e.y - 0.16 * hh - i * 0.055 * hh, hf.cz + 0.02 * hh + w * 1.04, 0.025 * hh, 0.025 * hh, 0.03 * hh);
      // brass cross
      b.color(0xc29a3a).flag(MAT.gold);
      b.box(0, e.y - 0.12 * hh, hf.cz + 0.02 * hh + w * 1.08, 0.05 * hh, 0.42 * hh, 0.025 * hh);
      b.box(0, e.y + 0.07 * hh, hf.cz + 0.02 * hh + w * 1.075, 0.5 * hh, 0.04 * hh, 0.025 * hh);
      if (look.heraldry) {
        // heraldic crest fan
        b.color(look.heraldry.field).flag(MAT.cloth);
        b.push().translate(0, top.y + 0.06 * hh, hf.cz).rotate(0, Math.PI / 2, 0);
        b.slab([[-0.28 * hh, 0], [0.28 * hh, 0], [0.18 * hh, 0.22 * hh], [-0.22 * hh, 0.26 * hh]], 0.03 * hh);
        b.pop();
      }
      break;
    }
    case 'bascinet': {
      const top = hf.at(0.98);
      b.loft([
        ring(0.35, t, 0, { z: hf.cz - 0.02 * hh }),
        ring(0.6, t),
        ring(0.8, t * 0.95),
        { y: top.y, rx: 0.2 * hh, rz: 0.26 * hh, z: hf.cz - 0.06 * hh },
      ], { seg: 10, capEnd: 0.16 * hh, arc: [0.0, TAU] });
      // hounskull visor: a pointed snout
      const e = hf.at(0.45);
      b.color(shade(STEEL, 1.05));
      b.push().translate(0, e.y - 0.02 * hh, e.z + e.rz * 0.45).rotate(Math.PI / 2, 0, 0);
      b.loft([
        { y: 0, rx: e.rx + t * 0.6, rz: 0.3 * hh },
        { y: 0.28 * hh, rx: 0.16 * hh, rz: 0.13 * hh },
        { y: 0.42 * hh, rx: 0.03 * hh, rz: 0.03 * hh },
      ], { seg: 8, capEnd: true, phase: Math.PI / 8 });
      b.pop();
      b.wear(0).color(0x151515).flag(MAT.cloth);
      for (const s of [1, -1]) {
        b.push().translate(s * 0.11 * hh, e.y + 0.04 * hh, e.z + e.rz + 0.12 * hh).rotate(0, s * 0.45, 0);
        b.box(0, 0, 0, 0.16 * hh, 0.03 * hh, 0.03 * hh);
        b.pop();
      }
      // mail aventail over the shoulders
      b.color(0x8d9299).flag(MAT.steel).wear(painted ? WEAR.mailHood : 0);
      b.loft([
        { y: hf.at(0.35).y, rx: e.rx + t * 1.1, rz: e.rz + t * 1.1, z: hf.cz - 0.02 * hh, b: HB.head },
        { y: d.neckY, rx: 0.42 * hh, rz: 0.44 * hh, z: hf.cz - 0.02 * hh, b: [HB.head, HB.chest, 0.7] },
        { y: d.shoulderY - 0.05 * d.H, rx: d.shoulderX + 0.04 * d.H, rz: 0.1 * d.H * d.torsoW, z: -0.005 * d.H, b: HB.chest },
      ], { seg: 10, phase: Math.PI / 10 });
      break;
    }
    default:
      break;
  }
  b.flag(MAT.cloth);
}
