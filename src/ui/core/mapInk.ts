// Map ink (the targeted visual upgrade, Dec 2026): the hand-drawn look shared by the big map (panels/atlas.ts) and the
// corner map (hud/minimap.ts) — a parchment sheet with its stains and a sepia vignette, ink contour lines and coast
// hatching on the sketch, dashed tracks and paths, pictograms for the places, a compass rose and a ruled sepia border.
// Plain 2D canvas: no three.js in the UI. Pure where it can be (contourInk works on an RGBA buffer, for tests).

/** Sepia ink, dark and light. */
export const INK = '#4a3420';
export const INK_SOFT = 'rgba(74, 52, 32, 0.55)';

/**
 * Ink the sketch's pixels (RGBA, n × n, from the world's coarse height grid): a thin contour every `step` metres, every
 * fifth one heavier, and a dark line with a little hatching where land meets water. `water(i)` is true on water cells.
 */
export function contourInk(px: Uint8ClampedArray, n: number, height: ArrayLike<number>, water: (c: number) => boolean, step = 40): void {
  const ink = (o: number, k: number): void => {
    px[o] = px[o] * (1 - k) + 74 * k; px[o + 1] = px[o + 1] * (1 - k) + 52 * k; px[o + 2] = px[o + 2] * (1 - k) + 32 * k;
  };
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const c = j * n + i, o = c * 4;
      const w = water(c);
      const wr = water(c + 1), wd = water(c + n);
      if (!w && (wr || wd)) { ink(o, 0.62); continue; }
      if (w) {
        // a few lines of hatching along the shore, fading out to sea
        const near = (!wr && c + 1 < n * n) || !wd || (i > 0 && !water(c - 1)) || (j > 0 && !water(c - n));
        if (near) ink(o, 0.4);
        else if ((i + j) % 4 === 0 && (j > 1 && !water(c - 2 * n) || i > 1 && !water(c - 2))) ink(o, 0.16);
        continue;
      }
      const a = Math.floor(height[c] / step), b = Math.floor(height[c + 1] / step), d = Math.floor(height[c + n] / step);
      if (a !== b || a !== d) {
        const lvl = Math.max(a, b, d);
        ink(o, lvl % 5 === 0 ? 0.42 : 0.2);
      }
    }
  }
}

/** Sheets by size (the big map and the corner map each keep theirs; a resize makes a new one). */
const sheets = new Map<string, HTMLCanvasElement>();

/** The parchment sheet laid over a map of w × h (cached): blotches, fibres and a sepia vignette, to multiply over it. */
export function parchment(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${w}x${h}`;
  const hit = sheets.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#fbf3df';
  g.fillRect(0, 0, w, h);
  let s = 0x51ed27;
  const rnd = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  // tea stains and foxing
  for (let i = 0; i < 14; i++) {
    const x = rnd() * w, y = rnd() * h, r = 30 + rnd() * Math.max(w, h) * 0.12;
    const gr = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    gr.addColorStop(0, `rgba(196, 160, 104, ${(0.05 + rnd() * 0.08).toFixed(3)})`);
    gr.addColorStop(0.85, `rgba(180, 140, 90, ${(0.03 + rnd() * 0.05).toFixed(3)})`);
    gr.addColorStop(1, 'rgba(180, 140, 90, 0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // fibres
  g.strokeStyle = 'rgba(150, 118, 76, 0.08)';
  g.lineWidth = 1;
  for (let i = 0; i < Math.round((w * h) / 900); i++) {
    const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, l = 3 + rnd() * 9;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // the vignette: the sheet browns towards its edges
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  v.addColorStop(0, 'rgba(255, 250, 235, 0)');
  v.addColorStop(1, 'rgba(146, 102, 52, 0.42)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  if (sheets.size > 6) sheets.clear();
  sheets.set(key, c);
  return c;
}

/** Lay the parchment sheet over what is drawn (multiplied), at `strength` 0..1. */
export function overlayParchment(c: CanvasRenderingContext2D, w: number, h: number, strength = 1): void {
  const p = parchment(w, h);
  if (!p) return;
  c.save();
  c.globalCompositeOperation = 'multiply';
  c.globalAlpha = strength;
  c.drawImage(p, 0, 0, w, h);
  c.restore();
}

/** A ruled sepia border: a dark outer rule, a thin inner one, and the margin between washed darker. */
export function sepiaBorder(c: CanvasRenderingContext2D, w: number, h: number, m = 9): void {
  c.save();
  c.fillStyle = 'rgba(120, 84, 44, 0.28)';
  c.fillRect(0, 0, w, m); c.fillRect(0, h - m, w, m); c.fillRect(0, m, m, h - 2 * m); c.fillRect(w - m, m, m, h - 2 * m);
  c.strokeStyle = INK;
  c.lineWidth = 2.2;
  c.strokeRect(1.5, 1.5, w - 3, h - 3);
  c.lineWidth = 0.9;
  c.strokeRect(m + 0.5, m + 0.5, w - 2 * m - 1, h - 2 * m - 1);
  c.restore();
}

/** A compass rose of eight points (north red) with its N, at (x, y), radius r. */
/** Two small crossed swords: red over a place that is against you, blue over one that would fight at your side. */
export function crossedSwords(c: CanvasRenderingContext2D, x: number, y: number, r: number, side: 'foe' | 'friend'): void {
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  for (const pass of [0, 1]) {
    c.strokeStyle = pass ? (side === 'foe' ? '#b3200f' : '#1f4f8f') : 'rgba(250, 242, 220, 0.95)';
    c.lineWidth = (pass ? 0.3 : 0.62) * r;
    for (const k of [-1, 1]) {
      c.beginPath();
      c.moveTo(-0.78 * r * k, 0.8 * r); c.lineTo(0.8 * r * k, -0.85 * r);
      // the cross-guard
      c.moveTo(-0.78 * r * k, 0.22 * r); c.lineTo(-0.2 * r * k, 0.72 * r);
      c.stroke();
    }
  }
  c.restore();
}

export function compassRose(c: CanvasRenderingContext2D, x: number, y: number, r: number, letters = true): void {
  c.save();
  c.translate(x, y);
  c.strokeStyle = INK;
  c.lineWidth = 0.9;
  c.beginPath(); c.arc(0, 0, r * 0.72, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(0, 0, r * 0.64, 0, Math.PI * 2); c.stroke();
  const point = (a: number, len: number, wid: number, light: string, dark: string): void => {
    const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(a + Math.PI / 2), sp = Math.sin(a + Math.PI / 2);
    c.fillStyle = light;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(ca * len, sa * len); c.lineTo(cp * wid, sp * wid); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = dark;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(ca * len, sa * len); c.lineTo(-cp * wid, -sp * wid); c.closePath(); c.fill(); c.stroke();
  };
  for (let i = 0; i < 4; i++) point(Math.PI / 4 + (i * Math.PI) / 2, r * 0.62, r * 0.12, '#efe2c0', '#8a6a44');
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 2;
    point(a, r, r * 0.17, i === 0 ? '#d24a32' : '#f4e8c8', i === 0 ? '#8e1e12' : INK);
  }
  c.fillStyle = INK;
  c.beginPath(); c.arc(0, 0, r * 0.07, 0, Math.PI * 2); c.fill();
  if (letters) {
    c.font = `700 ${Math.round(r * 0.42)}px "Iowan Old Style", Palatino, Georgia, serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3; c.strokeStyle = 'rgba(250, 242, 220, 0.9)';
    c.strokeText('N', 0, -r - r * 0.32); c.fillStyle = '#8e1e12'; c.fillText('N', 0, -r - r * 0.32);
  }
  c.restore();
}

export type PlaceGlyph = 'city' | 'town' | 'castle' | 'abbey' | 'priory' | 'nunnery' | 'village' | 'hamlet';

/** A place's pictogram at (x, y), about 2r across: towers for a city or town, a keep, a church with its cross, houses. */
export function placeGlyph(c: CanvasRenderingContext2D, kind: PlaceGlyph, x: number, y: number, r: number, fill: string): void {
  c.save();
  c.translate(x, y);
  c.fillStyle = fill;
  c.strokeStyle = INK;
  c.lineWidth = 1.1;
  c.lineJoin = 'round';
  const house = (cx: number, w: number, hgt: number): void => {
    c.beginPath();
    c.moveTo(cx - w / 2, r * 0.8); c.lineTo(cx - w / 2, r * 0.8 - hgt); c.lineTo(cx, r * 0.8 - hgt - w * 0.55);
    c.lineTo(cx + w / 2, r * 0.8 - hgt); c.lineTo(cx + w / 2, r * 0.8); c.closePath(); c.fill(); c.stroke();
  };
  const tower = (cx: number, w: number, hgt: number): void => {
    const top = r * 0.8 - hgt, m = w / 3;
    c.beginPath();
    c.moveTo(cx - w / 2, r * 0.8); c.lineTo(cx - w / 2, top);
    c.lineTo(cx - w / 2 + m * 0.5, top); c.lineTo(cx - w / 2 + m * 0.5, top + m * 0.6); c.lineTo(cx - m * 0.5, top + m * 0.6); c.lineTo(cx - m * 0.5, top);
    c.lineTo(cx + m * 0.5, top); c.lineTo(cx + m * 0.5, top + m * 0.6); c.lineTo(cx + w / 2 - m * 0.5, top + m * 0.6); c.lineTo(cx + w / 2 - m * 0.5, top);
    c.lineTo(cx + w / 2, top); c.lineTo(cx + w / 2, r * 0.8); c.closePath(); c.fill(); c.stroke();
  };
  switch (kind) {
    case 'city': tower(-r * 0.62, r * 0.7, r * 1.3); tower(r * 0.62, r * 0.7, r * 1.3); house(0, r * 1.0, r * 1.15); break;
    case 'town': tower(-r * 0.45, r * 0.7, r * 1.2); house(r * 0.4, r * 0.95, r * 0.9); break;
    case 'castle': tower(0, r * 1.5, r * 1.5); break;
    case 'abbey': case 'priory': case 'nunnery':
      house(0, r * 1.5, r * 0.9);
      c.beginPath(); c.moveTo(0, r * 0.8 - r * 0.9 - r * 0.82); c.lineTo(0, r * 0.8 - r * 0.9 - r * 1.45);
      c.moveTo(-r * 0.22, r * 0.8 - r * 0.9 - r * 1.22); c.lineTo(r * 0.22, r * 0.8 - r * 0.9 - r * 1.22); c.stroke();
      break;
    case 'village': house(-r * 0.42, r * 0.85, r * 0.7); house(r * 0.45, r * 0.75, r * 0.6); break;
    default: house(0, r * 1.1, r * 0.75);
  }
  c.restore();
}

/** Dashes for a way by its kind (null: a solid line): tracks in long dashes, paths in short ones. */
export function wayDash(kind: string, scale = 1): number[] | null {
  if (kind === 'track') return [7 * scale, 4 * scale];
  if (kind === 'path') return [3 * scale, 3 * scale];
  return null;
}
