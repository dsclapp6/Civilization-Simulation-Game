// The game's own outfits (docs/OUTFITS.md: how each was built and how to add one). They fill what the imported
// CC-BY-SA wardrobe lacks (late plate, brigandines, knights' surcoats of arms, monks, bishops, ladies, the poor) in the same
// layout and the same two-dye scheme, so either kind can dress anyone. All original: nothing here is taken from the imports.
import { designPolys, type Poly } from '../../src/assets/characters/human/heraldry';
import { BELT_ROW } from '../../src/assets/characters/outfit/layout';
import { DARK_LEATHER, DYE_A, DYE_B, GILT, IRON, LEATHER, LINEN, noise, OutfitPainter, type Paint, STEEL, TAN } from './painter';

/** Texels from the front's centre line (left of the wearer positive) and from the back's. */
const front = (x: number): number => x - 63.5;
const back = (x: number): number => ((x + 64) % 128) - 63.5;
/** Texels from whichever centre line is nearer: a pattern drawn with it repeats front and back. */
const mid = (x: number): number => (Math.abs(front(x)) < 32 ? front(x) : back(x));
const HEM = 159;
const BLACK: Paint = { hex: 0x15120f };
const SLATE: Paint = { hex: 0x6f7680, metal: true };
const BRASS: Paint = { hex: 0xb0883a, metal: true };
const BUFF: Paint = { hex: 0xb79b6a };
const IVORY: Paint = { hex: 0xe6decb };

/** Everything a civilian outfit starts from: cloth all over, hose, sleeves and shoes. */
function clothes(p: OutfitPainter, weave: 'linen' | 'wool' | 'silk' | 'velvet' = 'wool', cuff: Paint | null = null): OutfitPainter {
  return p.cloth('body', DYE_A, weave).hose().sleeve(DYE_A, cuff, weave).footwear();
}

function lacing(p: OutfitPainter, y0: number, y1: number, under: Paint = LINEN, cord: Paint = TAN, half = 3): OutfitPainter {
  p.lay('body', under, (x, y) => Math.abs(front(x)) < half && y >= y0 && y < y1, 0.8);
  p.light('body', (x, y) => (y >= y0 && y < y1 && Math.abs(Math.abs(front(x)) - half) < 1 ? 0.62 : 1));
  return p.lay('body', cord, (x, y) => y >= y0 && y < y1 && Math.abs(front(x)) <= half + 0.6 && Math.abs(((y - y0) % 6) - Math.abs(front(x)) * 0.8 - 1) < 0.8, 1.1);
}

function buttons(p: OutfitPainter, y0: number, y1: number, step: number, paint: Paint = GILT): OutfitPainter {
  p.light('body', (x, y) => (y >= y0 && y < y1 ? (x === 65 ? 0.6 : x === 66 ? 1.15 : 1) : 1));
  for (let y = y0 + 2; y < y1 - 1; y += step) p.stud('body', 62, y, paint, true);
  return p;
}

/** A pomegranate figure on an ogee lattice: 0 ground, 1 the figure, 2 its heart. */
function damask(x: number, y: number, cw: number, ch: number): 0 | 1 | 2 {
  const row = Math.floor(y / ch);
  const u = ((x / cw + (row & 1) * 0.5) % 1) - 0.5, v = y / ch - row - 0.5;
  const w = 0.36 * Math.cos(v * Math.PI) ** 0.8;
  const d = Math.abs(u) - w;
  if (Math.hypot(u * 1.4, v + 0.06) < 0.13) return 2;
  return d < 0 && d > -0.17 ? 1 : Math.abs(u) < 0.05 && Math.abs(v) > 0.32 ? 1 : 0;
}

const FUR_TAIL = (x: number, y: number, cw = 11, ch = 13): boolean => {
  const row = Math.floor(y / ch), u = (x + (row & 1) * (cw >> 1)) % cw, v = y % ch;
  return (u === 4 && v >= 3 && v < 8) || ((u === 3 || u === 5) && v >= 6 && v < 9) || (u === 4 && v === 8);
};

/** The harness worn under plate and coats: mail sleeves and skirt over a padded coat, mail or plate legs. */
function arming(p: OutfitPainter, legs: 'mail' | 'plate' | 'hose'): OutfitPainter {
  p.mail('body').mail('arm').footwear(DARK_LEATHER);
  if (legs === 'mail') p.mail('leg').lay('leg', LEATHER, (_x, y) => y >= 55 && y < 58, (_x, y) => (y === 57 ? 0.6 : 1.1));
  else if (legs === 'hose') p.hose();
  return p;
}

/** Arms and legs of plate, for the pieces body.ts builds over the mail: pauldron, rerebrace, couter, vambrace; cuisse, poleyn, greave. */
function plateLimbs(p: OutfitPainter, edge: Paint): OutfitPainter {
  p.plate('arm', null, STEEL, (x, y) => (0.78 + 0.42 * Math.sin((x / 39) * Math.PI * 0.9 + 0.3)) * (y > 42 && y < 56 ? 1.1 : 1));
  for (const y of [9, 17, 25]) p.lap('arm', (x) => y + 2 * Math.sin((x / 39) * Math.PI));
  p.lap('arm', () => 42).lap('arm', () => 56).lap('arm', () => 88);
  p.light('arm', (x, y) => (y > 57 && y < 87 && Math.abs(x - 27) < 1 ? 1.32 : y > 57 && y < 87 && x === 28 ? 0.72 : 1));
  for (const y of [40, 57, 86]) p.lay('arm', edge, (_x, yy) => yy === y, 1.2);
  for (let x = 4; x < 40; x += 8) p.stud('arm', x, 20, edge).stud('arm', x + 3, 60, edge);
  p.strap('arm', 0, 9, 34, 2).strap('arm', 0, 9, 70, 2);
  p.plate('leg', null, STEEL, (x, y) => (0.72 + 0.44 * (x / 47)) * (y > 40 && y < 58 ? 1.1 : 1));
  // the ridge down thigh and shin, and the lames above and below the knee
  p.light('leg', (x) => (x >= 45 ? 1.3 : x === 44 ? 1.12 : x === 43 ? 0.78 : 1));
  for (const y of [38, 43, 57, 62]) p.lap('leg', (x) => y + (x / 47) * (y < 50 ? 3 : -3));
  p.lay('leg', edge, (_x, y) => y === 6 || y === 90, 1.2);
  for (let x = 6; x < 48; x += 9) p.stud('leg', x, 41, edge).stud('leg', x, 60, edge);
  p.strap('leg', 0, 14, 20, 3).strap('leg', 0, 14, 72, 3);
  p.plate('shoe', null, STEEL, (x) => 0.75 + 0.4 * (x / 39));
  for (let y = 4; y < 24; y += 4) p.lap('shoe', () => y);
  p.plate('boot', null, STEEL, (x) => 0.75 + 0.4 * (x / 39)).lap('boot', () => 16);
  return p;
}

/** A white harness: breast and back, a waisted plackart, a fauld of lames over a mail skirt. */
function harness(p: OutfitPainter, edge: Paint, etched: boolean): OutfitPainter {
  arming(p, 'plate');
  const cuirass = (_x: number, y: number): boolean => y >= 7 && y < 104;
  p.plate('body', cuirass, STEEL, (x, y) => {
    const m = Math.abs(mid(x)) / 32;
    // a rounded chest: a highlight high on each breast, the flanks in shade
    const breast = Math.exp(-(((m - 0.36) / 0.24) ** 2)) * Math.exp(-(((y - 24) / 15) ** 2));
    return 0.86 + 0.5 * breast + (y < BELT_ROW ? 0.1 * Math.cos(m * Math.PI) : 0);
  });
  // the ridge of the breast, the groove of the back
  p.light('body', (x, y) => {
    if (y < 7 || y >= BELT_ROW) return 1;
    const f = front(x), b = back(x);
    if (Math.abs(f) < 1) return f < 0 ? 1.34 : 0.7;
    if (Math.abs(b) < 1) return 0.55;
    return Math.abs(Math.abs(b) - 1.5) < 1 ? 1.16 : 1;
  });
  // fluting that fans up from the waist
  p.light('body', (x, y) => {
    if (y < 30 || y >= BELT_ROW - 1) return 1;
    const a = mid(x) / (1 + (BELT_ROW - y) * 0.028);
    const c = ((a % 5) + 5) % 5;
    return Math.abs(mid(x)) > 25 || Math.abs(mid(x)) < 3 ? 1 : c < 1 ? 0.7 : c < 2 ? 1.2 : 1;
  });
  // the plackart's point over the breast, and the arm openings
  p.lap('body', (x) => 47 - Math.max(0, 12 - Math.abs(mid(x))) * 1.1 + Math.abs(mid(x)) * 0.12, (_x, y) => y < BELT_ROW);
  p.lay('body', edge, (x, y) => y >= 7 && y < 34 && Math.abs(Math.hypot((Math.abs(mid(x)) - 32) / 9, (y - 7) / 25) - 1) < 0.09, 1.15);
  p.mail('body', (x, y) => y < 32 && Math.hypot((Math.abs(mid(x)) - 32) / 9, (y - 7) / 25) < 0.95);
  // the neck: a rolled edge over a mail collar
  p.mail('body', (_x, y) => y < 6).lay('body', edge, (_x, y) => y >= 6 && y < 8, (_x, y) => (y === 6 ? 1.35 : 0.8));
  // the flanks' straps
  for (const s of [32, 96]) p.light('body', (x, y) => (y > 34 && y < BELT_ROW ? (x === s ? 0.4 : x === s + 1 ? 1.2 : 1) : 1)).strap('body', s - 4, s + 6, 42, 3).strap('body', s - 4, s + 6, 54, 3);
  // the fauld
  for (const y of [BELT_ROW + 2, BELT_ROW + 12, BELT_ROW + 22, BELT_ROW + 32]) p.lap('body', (x) => y + 2.2 * Math.cos((mid(x) / 32) * Math.PI) - 1, (_x, yy) => yy < 104);
  for (let x = 4; x < 128; x += 12) for (const y of [70, 80, 90]) p.stud('body', x, y, edge);
  p.lay('body', edge, (_x, y) => y === 103, 1.2).light('body', (_x, y) => (y === 104 || y === 105 ? 0.42 : 1));
  // a dagged brass fringe under the mail
  p.lay('body', BRASS, (x, y) => y >= HEM - 5 && (y - (HEM - 5)) / 5 < 1 - Math.abs((x % 6) - 2.5) / 3, (_x, y) => (y & 1 ? 1.15 : 0.8));
  if (etched) {
    // etched and gilt bands: down the breast's middle, across the chest and round the fauld
    const vine = (x: number, y: number): boolean => Math.abs(Math.sin(y * 0.55) * 2.6 - mid(x)) < 0.9 || (((y % 6) + 6) % 6 === 2 && Math.abs(mid(x)) < 4);
    p.lay('body', edge, (x, y) => y > 9 && y < BELT_ROW - 2 && Math.abs(mid(x)) < 5.2 && (Math.abs(mid(x)) > 4.2 || vine(x, y)), (_x, y) => (y & 1 ? 1.15 : 0.92));
    p.lay('body', edge, (x, y) => y >= 13 && y < 19 && Math.abs(mid(x)) >= 5 && Math.abs(mid(x)) < 24 && (y === 13 || y === 18 || (x + y) % 4 < 2), 1.05);
    p.lay('body', edge, (x, y) => y >= 95 && y < 102 && (y === 95 || y === 101 || Math.abs(((x % 8) + 8) % 8 - 3.5) + Math.abs(y - 98) < 3), 1.05);
  }
  return plateLimbs(p, edge);
}

/** Is the point inside one of the polygons (convex, in u, v from -1 to 1)? */
function inPolys(polys: readonly Poly[], u: number, v: number): boolean {
  for (const q of polys) {
    let pos = false, neg = false;
    for (let i = 0; i < q.length; i++) {
      const [ax, ay] = q[i], [bx, by] = q[(i + 1) % q.length];
      const c = (bx - ax) * (v - ay) - (by - ay) * (u - ax);
      if (c > 1e-9) pos = true; else if (c < -1e-9) neg = true;
    }
    if (!(pos && neg)) return true;
  }
  return false;
}

/** A knight's surcoat in dye A with one of the twelve charges (heraldry.ts) in dye B: large on breast and back, and carried down the skirt. */
function surcoat(p: OutfitPainter, pattern: number): OutfitPainter {
  clothes(p, 'wool').folds(0.8, 1.05, 11);
  const polys = designPolys(pattern);
  // ordinaries that run edge to edge run on down the skirt; the rest repeat small above the hem
  const runs = pattern === 1 || pattern === 3 || pattern === 9 || pattern === 7;
  const inside = (x: number, y: number): boolean => {
    const u = mid(x) / 25;
    if (Math.abs(u) > 1.02) return pattern === 2 || pattern === 11 || pattern === 8 ? inside(x > 64 ? 88 : 40, y) && false : false;
    if (y < BELT_ROW - 2) return y > 9 && inPolys(polys, u, 1 - ((y - 10) / (BELT_ROW - 13)) * 2);
    if (runs) return pattern === 1 ? Math.abs(u) < 0.3 : pattern === 3 ? Math.abs(u) < 0.2 : pattern === 9 ? u > 0 : (u > 0) !== (y > 112);
    if (y < 92 || y > 146) return false;
    const c = ((x % 32) - 15.5) / 11;
    return Math.abs(c) <= 1 && pattern !== 8 && pattern !== 10 && inPolys(polys, c, 1 - ((y - 98) / 34) * 2);
  };
  p.applique('body', inside, DYE_B);
  // the hem: a border of the charge's colour, dagged on the bordure
  p.lay('body', DYE_B, (x, y) => (pattern === 10 ? y > 147 - Math.abs((x % 12) - 5.5) * 0.9 : y >= HEM - 4), (_x, y) => (y === HEM ? 0.65 : 1));
  p.stitches('body', (_x, y) => y === HEM - 5);
  p.neckline(8, 11, DYE_B, IRON, 2.4);
  // slits front and back for the saddle
  return p.light('body', (x, y) => (y > 104 && (Math.abs(front(x)) < 1 || Math.abs(back(x)) < 1) ? 0.45 : 1));
}

function lozenges(x: number, y: number, w: number, h: number, half: number): boolean {
  const row = Math.floor(y / h);
  return Math.abs(((x + (row & 1) * (w / 2)) % w) - w / 2) / half + Math.abs((y % h) - h / 2) / (half * 1.5) < 1;
}

export interface Recipe {
  name: string;
  /** What it is, for the guide and the contact sheet. */
  about: string;
  paint(p: OutfitPainter): OutfitPainter;
}

export const RECIPES: readonly Recipe[] = [
  {
    name: 'tunic_linen', about: 'A work tunic: a slit neck tied with a cord, side seams, a turned hem.',
    paint: (p) => {
      clothes(p, 'linen').folds(0.9, 0.9);
      p.neckline(9, 10, null).lay('body', LINEN, (x, y) => Math.abs(front(x)) < 1.6 && y >= 8 && y < 21, 0.72).lay('body', TAN, (x, y) => Math.abs(front(x)) < 4 && (y === 11 || y === 16), 1.1);
      p.light('body', (x, y) => (x === 32 || x === 96 ? (y & 1 ? 0.66 : 0.8) : x === 33 || x === 97 ? 1.1 : 1)).stitches('body', (_x, y) => y === HEM - 6);
      return p.light('body', (x, y) => 1 - 0.22 * noise(x / 9, y / 9, 14, 41) * Math.max(0, (y - 118) / 40));
    },
  },
  {
    name: 'tunic_patched', about: 'Rags: threadbare cloth, sewn patches, a torn and muddy hem.',
    paint: (p) => {
      clothes(p, 'linen').folds(0.9, 0.7, 10).neckline(11, 12, null);
      const patches: [number, number, number, number, Paint][] = [[74, 28, 17, 15, DYE_B], [12, 40, 15, 17, BUFF], [46, 86, 20, 18, DYE_B], [104, 98, 16, 20, BUFF], [20, 118, 14, 14, DYE_B], [84, 126, 15, 14, BUFF]];
      for (const [x0, y0, w, h, paint] of patches) p.applique('body', (x, y) => x >= x0 + ((y * 3) & 1) && x < x0 + w && y >= y0 && y < y0 + h, paint, 'linen');
      p.applique('leg', (x, y) => x > 24 && y > 40 && y < 56, BUFF, 'linen').applique('arm', (x, y) => x > 14 && x < 31 && y > 40 && y < 55, DYE_B, 'linen');
      // bare warp where it has worn through, and mud splashed up from the hem
      p.lay('body', LINEN, (x, y) => noise(x / 5, y / 7, 25, 77) > 0.86, (x) => (x & 1 ? 0.5 : 0.75));
      p.lay('body', { hex: 0x4a3a28 }, (x, y) => y > 130 && noise(x / 4, y / 6, 32, 13) * 0.9 + (y - 130) / 60 > 0.92, 0.9);
      return p.light('body', (x, y) => (y > 150 - 9 * noise(x / 3, 1, 42, 5) && ((x * 7) % 5 === 0) ? 0.4 : 1)).light('leg', (x, y) => 1 - 0.35 * noise(x / 6, y / 6, 8, 3) * (y / 95));
    },
  },
  {
    name: 'tunic_cote', about: "A townsman's cote: buttoned to the waist, banded neck, cuffs and hem in the second dye.",
    paint: (p) => {
      clothes(p, 'wool', DYE_B).folds(0.8, 1.1, 15).neckline(8, 11, DYE_B, LINEN, 3);
      buttons(p, 14, BELT_ROW - 2, 7, GILT);
      p.band(HEM - 12, HEM - 5, DYE_B, 'tablet', IVORY);
      for (let y = 66; y < 85; y += 5) p.stud('arm', 4, y, GILT);
      return p.light('body', (x) => (x === 32 || x === 96 ? 0.72 : 1));
    },
  },
  {
    name: 'tunic_parti', about: 'Livery: the coat and hose halved between the two dyes, for heralds, players and household men.',
    paint: (p) => {
      p.cloth('body', DYE_A).cloth('body', DYE_B, 'wool', (x) => x < 64).hose().sleeve(DYE_A, DYE_B).footwear(DARK_LEATHER, TAN, true);
      p.folds(0.8, 1, 14).light('body', (x) => (x === 64 || x === 0 ? 0.55 : x === 65 || x === 1 ? 1.2 : 1));
      // the hem dagged in the other half's dye
      const dag = (x: number, y: number): boolean => y > 146 + Math.abs((x % 10) - 4.5) * 1.6;
      p.lay('body', DYE_B, (x, y) => x >= 64 && dag(x, y)).lay('body', DYE_A, (x, y) => x < 64 && dag(x, y));
      return buttons(p.neckline(7, 10, IVORY), 12, BELT_ROW - 2, 6, GILT);
    },
  },
  {
    name: 'gambeson_channel', about: 'A padded coat quilted in upright channels and laced down the front, buff with dyed edges.',
    paint: (p) => {
      p.cloth('body', BUFF, 'linen').quilt('body', 'channel', 8, 0, HEM - 8).hose().footwear(DARK_LEATHER);
      p.cloth('arm', BUFF, 'linen').quilt('arm', 'diamond', 13).lay('arm', DYE_A, (_x, y) => y > 88, (_x, y) => (y === 89 ? 1.2 : 0.95));
      p.light('body', (x, y) => (y > BELT_ROW - 5 && y < BELT_ROW + 5 ? 0.78 : 1) * (1 - 0.16 * noise(x / 10, y / 12, 13, 8)));
      p.lay('body', DYE_A, (_x, y) => y >= HEM - 8, (_x, y) => (y === HEM - 8 ? 0.55 : y === HEM ? 0.6 : 1)).lay('body', DYE_A, (x, y) => y < 104 && Math.abs(Math.abs(front(x)) - 5) < 1.1, 1);
      lacing(p, 10, 100, { hex: 0x8d7850 }, LEATHER, 4).neckline(6, 11, DYE_A, LINEN, 3);
      return p.light('body', (x, y) => (x === 32 || x === 96 ? (y & 1 ? 0.55 : 0.75) : 1));
    },
  },
  {
    name: 'gambeson_livery', about: "A lord's spearman or archer: the padded coat dyed in his field, edged and badged in his charge.",
    paint: (p) => {
      p.cloth('body', DYE_A, 'wool').quilt('body', 'channel', 8, 0, HEM - 9).hose().footwear(DARK_LEATHER);
      p.cloth('arm', DYE_A, 'wool').quilt('arm', 'diamond', 13).lay('arm', DYE_B, (_x, y) => y > 84, (_x, y) => (y === 85 ? 1.2 : y === 95 ? 0.65 : 0.95)).lay('arm', DYE_B, (_x, y) => y > 26 && y < 34, (_x, y) => (y === 27 ? 1.2 : y === 33 ? 0.65 : 0.95));
      p.light('body', (x, y) => (y > BELT_ROW - 5 && y < BELT_ROW + 5 ? 0.78 : 1) * (1 - 0.16 * noise(x / 10, y / 12, 13, 8)));
      p.lay('body', DYE_B, (_x, y) => y >= HEM - 9, (x, y) => (y === HEM - 9 ? 0.55 : y === HEM ? 0.6 : x % 8 === 0 ? 0.8 : 1));
      lacing(p, 12, 96, { hex: 0x8d7850 }, LEATHER, 4).neckline(6, 12, DYE_B, LINEN, 3);
      // the badge on the left breast: a small shield of the charge with a cross of the field
      const badge = (x: number, y: number): boolean => { const u = Math.abs(x - 81), v = y - 24; return v >= 0 && v < 17 && u <= (v < 8 ? 7 : 7 - (v - 8) * 0.8); };
      p.applique('body', badge, DYE_B).lay('body', DYE_A, (x, y) => badge(x, y) && (Math.abs(x - 81) < 1.6 || Math.abs(y - 30) < 1.6), 0.95);
      return p.light('body', (x, y) => (x === 32 || x === 96 ? (y & 1 ? 0.55 : 0.75) : 1));
    },
  },
  {
    name: 'jack_studded', about: 'A leather jack with iron studs over a dyed tunic, for hunters, outlaws and border riders.',
    paint: (p) => {
      clothes(p, 'wool').folds(0.2, 1, 12);
      const hide = (_x: number, y: number): boolean => y < 112;
      p.lay('body', { hex: 0x6a4629 }, hide, (x, y) => 0.8 + 0.42 * noise(x / 9, y / 11, 14, 19) - (y > 56 && y < 72 ? 0.12 : 0));
      p.light('body', (x, y) => (hide(x, y) && (x === 40 || x === 87 || x === 32 || x === 96 || x === 8 || x === 120) ? ((y >> 1) & 1 ? 0.55 : 1.3) : 1));
      for (let y = 14; y < 108; y += 9) for (let x = 4 + ((y / 9) & 1) * 5; x < 128; x += 10) if (Math.abs(front(x)) > 6) p.stud('body', x, y, SLATE);
      p.light('body', (x, y) => (y >= 104 && y < 112 && (x % 11 === 0) ? 0.35 : 1)).light('body', (_x, y) => (y === 112 || y === 113 ? 0.45 : 1));
      lacing(p, 12, 60, DYE_A, BUFF, 4);
      p.lay('arm', { hex: 0x6a4629 }, (_x, y) => y < 22, (x, y) => (y === 21 ? 0.5 : y === 20 ? 1.3 : 0.85 + 0.3 * noise(x / 7, y / 7, 6, 4)));
      for (let x = 4; x < 40; x += 7) p.stud('arm', x, 15, SLATE);
      return p.neckline(8, 11, { hex: 0x4a3020 }, LINEN, 2.4);
    },
  },
  {
    name: 'brigandine', about: 'Small plates riveted inside a dyed cloth coat: rows of gilt rivets in threes over mail.',
    paint: (p) => {
      arming(p, 'hose');
      const coat = (_x: number, y: number): boolean => y >= 4 && y < 106;
      p.cloth('body', DYE_A, 'velvet', coat);
      for (let y = 14; y < 104; y += 8) p.light('body', (_x, yy) => (yy === y ? 0.6 : yy === y - 1 ? 1.16 : 1));
      p.light('body', (x, y) => (coat(x, y) && x % 9 === 0 && y > 6 ? 0.84 : 1));
      for (let y = 10; y < 104; y += 8) for (let x = 3 + ((y >> 3) & 1) * 4; x < 126; x += 9) { p.stud('body', x, y, GILT); p.stud('body', x + 2, y, GILT); p.stud('body', x + 1, y + 1, GILT); }
      p.lay('body', LEATHER, (x, y) => coat(x, y) && Math.abs(front(x)) < 2.2, (x) => (front(x) < 0 ? 1.1 : 0.6));
      for (let y = 14; y < 100; y += 12) p.strap('body', 57, 72, y, 3, LEATHER, GILT);
      p.lay('body', DYE_B, (_x, y) => y >= 104 && y < 107, (_x, y) => (y === 106 ? 0.6 : 1.1)).light('body', (_x, y) => (y === 107 || y === 108 ? 0.45 : 1));
      p.cloth('arm', DYE_A, 'velvet', (_x, y) => y < 24).lap('arm', () => 24);
      for (let x = 3; x < 40; x += 7) for (const y of [7, 15]) p.stud('arm', x, y, GILT).stud('arm', x + 2, y, GILT);
      return p.neckline(6, 11, DYE_B, IRON, 2.4);
    },
  },
  {
    name: 'coat_plates', about: 'A coat of large plates bolted through leather, buckled behind, over mail.',
    paint: (p) => {
      arming(p, 'mail');
      p.lay('body', { hex: 0x5d3a24 }, (_x, y) => y >= 8 && y < 100, (x, y) => 0.8 + 0.4 * noise(x / 9, y / 9, 14, 31));
      const cut = [8, 30, 50, 66, 82, 100];
      for (let i = 0; i + 1 < cut.length; i++) {
        const y0 = cut[i] + 2, y1 = cut[i + 1] - 2, w = i < 2 ? 21.34 : 16;
        p.plate('body', (x, y) => y >= y0 && y < y1 && Math.abs(back(x)) > 5 && (((x + w / 2) % w) + w) % w > 1.4, IRON, (x, y) => {
          const u = (((x + w / 2) % w) + w) % w;
          return (y === y0 || u < 2.5 ? 1.4 : y === y1 - 1 || u > w - 1.2 ? 0.5 : 0.94) * (1 + 0.14 * Math.sin((u / w) * Math.PI));
        });
        for (let x = 0; x < 128; x += w) p.stud('body', Math.round(x + w / 2 + 3) % 128, y0 + 1, BRASS).stud('body', Math.round(x + w / 2 - 4) % 128, y0 + 1, BRASS);
      }
      for (const y of [16, 38, 56, 74]) p.strap('body', 122, 134, y, 3).strap('body', -6, 6, y, 3);
      p.light('body', (_x, y) => (y === 100 || y === 101 ? 0.42 : 1));
      p.lay('arm', { hex: 0x5d3a24 }, (_x, y) => y >= 58 && y < 88, 0.9).plate('arm', (x, y) => y >= 60 && y < 86 && x % 8 > 1, IRON, (x) => (x % 8 === 2 ? 1.4 : x % 8 === 7 ? 0.6 : 1));
      return p.neckline(7, 12, { hex: 0x4a2f1d }, IRON, 2);
    },
  },
  {
    name: 'mail_hauberk', about: 'A knight in mail from chin to toe, with a dyed gambeson showing at the hem.',
    paint: (p) => {
      arming(p, 'mail').light('body', (x, y) => 1 + 0.12 * Math.sin((x / 128) * Math.PI * 22 + noise(x / 9, y / 22, 14, 3) * 5) * Math.max(0, (y - 70) / 90) - (y > 60 && y < 70 ? 0.2 : 0));
      p.lay('body', DYE_A, (_x, y) => y >= HEM - 12, (x, y) => (y === HEM - 12 ? 0.45 : x % 7 === 0 ? 0.6 : 1.02));
      p.mail('body', (x, y) => y >= HEM - 14 && y < HEM - 8 && (x % 8) < 5 - Math.abs(y - HEM + 13) * 0.4);
      p.mail('shoe').lay('shoe', DARK_LEATHER, (x) => x < 6, 0.8);
      return p.lay('arm', DYE_A, (_x, y) => y > 91, (_x, y) => (y === 92 ? 0.6 : 1));
    },
  },
  { name: 'mail_coif', about: "A soldier's hood of dark oiled mail, for heads and shoulders.", paint: (p) => p.mail('body').light('body', (x, y) => 0.56 + 0.1 * noise(x / 12, y / 10, 11, 8)) },
  { name: 'plate_white', about: 'A white harness: ridged breast, plackart, fluting, fauld and mail skirt, plate arms and legs.', paint: (p) => harness(p, SLATE, false) },
  { name: 'plate_gilt', about: "A lord's harness: the same steel with etched and gilt borders.", paint: (p) => harness(p, GILT, true) },
  {
    name: 'robe_brocade', about: 'A robe of figured silk: a pomegranate damask in the second dye, gold bands at neck, front and hem.',
    paint: (p) => {
      clothes(p, 'silk', DYE_B);
      p.lay('body', DYE_B, (x, y) => damask(x, y, 14.23, 19) === 1, 0.82).lay('body', GILT, (x, y) => damask(x, y, 14.23, 19) === 2, 1.05);
      p.lay('arm', DYE_B, (x, y) => damask(x, y, 13.4, 19) === 1, 0.82).folds(0.6, 1.1, 10);
      p.lay('body', DYE_B, (x) => Math.abs(front(x)) < 5, (x) => (Math.abs(front(x)) > 4 ? 0.7 : 1)).lay('body', GILT, (x, y) => Math.abs(front(x)) < 3.6 && Math.abs(front(x)) + Math.abs((y % 10) - 5) < 4.4, (_x, y) => (y & 1 ? 1.15 : 0.9));
      return p.band(HEM - 13, HEM - 3, DYE_B, 'gold').neckline(8, 12, GILT, LINEN, 3.4);
    },
  },
  {
    name: 'robe_damask', about: 'A robe of silk damask: the pomegranates woven tone on tone, only their hearts and the bands in the second dye.',
    paint: (p) => {
      clothes(p, 'silk', DYE_B);
      p.light('body', (x, y) => (damask(x, y, 14.23, 19) === 1 ? 1.42 : 1)).light('arm', (x, y) => (damask(x, y, 13.4, 19) === 1 ? 1.42 : 1));
      p.lay('body', DYE_B, (x, y) => damask(x, y, 14.23, 19) === 2, 0.9).folds(0.6, 1.1, 10);
      p.lay('body', DYE_B, (x) => Math.abs(front(x)) < 3.4, (x) => (Math.abs(front(x)) > 2.6 ? 0.66 : 1)).lay('body', GILT, (x, y) => Math.abs(front(x)) < 1.6 && y % 6 < 3, 1.05);
      return p.band(HEM - 11, HEM - 4, DYE_B, 'gold').neckline(8, 12, GILT, LINEN, 3.4);
    },
  },
  {
    name: 'habit_monk', about: "A monk's or nun's habit: coarse undyed-looking wool, heavy straight folds, frayed at the feet.",
    paint: (p) => {
      clothes(p, 'wool').folds(0.7, 1.35, 9).neckline(5, 9, null, LINEN);
      p.light('body', (x, y) => 0.93 + 0.14 * noise(x / 3, y / 2, 42, 9)).light('body', (x, y) => (y > 150 - 6 * noise(x / 4, 2, 32, 6) ? 0.72 : 1));
      return p.light('arm', (_x, y) => (y === 88 ? 0.6 : y === 87 ? 1.2 : 1));
    },
  },
  {
    name: 'vestment', about: "A bishop's vestments: a figured dalmatic with a gold cross of orphreys and a fringe.",
    paint: (p) => {
      clothes(p, 'silk', GILT);
      p.lay('body', DYE_A, (x, y) => lozenges(x, y, 16, 16, 5) && !lozenges(x, y, 16, 16, 3), 1.45).folds(0.5, 1, 9);
      const cross = (x: number, y: number): boolean => Math.abs(mid(x)) < 6 || (y >= 22 && y < 33);
      p.lay('body', DYE_B, cross).lay('body', GILT, (x, y) => (Math.abs(mid(x)) < 5 && (Math.abs(mid(x)) > 4 || Math.abs(mid(x)) + Math.abs((y % 12) - 6) < 4.2)) || (y >= 22 && y < 33 && (y < 24 || y > 30 || (x + y) % 5 < 2) && Math.abs(mid(x)) >= 5), (x, y) => ((x + y) & 1 ? 1.12 : 0.9));
      p.lay('body', GILT, (_x, y) => y >= HEM - 9, (x, y) => (y < HEM - 6 ? 1.1 : x & 1 ? 0.6 : 1.1));
      return p.neckline(9, 13, GILT, IVORY, 4);
    },
  },
  {
    name: 'gown_kirtle', about: "A working woman's kirtle: laced over a shift, seamed at the waist, a guard band at the hem.",
    paint: (p) => {
      clothes(p, 'wool').folds(0.5, 1.3, 16).neckline(12, 15, null, LINEN);
      lacing(p, 14, 58, LINEN, LEATHER, 3.6);
      p.light('body', (x, y) => (y < BELT_ROW && (Math.abs(Math.abs(mid(x)) - (15 - y * 0.09)) < 0.6) ? 0.66 : 1)).light('body', (_x, y) => (y === BELT_ROW ? 0.5 : y === BELT_ROW + 1 ? 1.15 : 1));
      p.lay('body', DYE_B, (_x, y) => y >= HEM - 15 && y < HEM - 6, (x, y) => (y === HEM - 15 ? 1.2 : y === HEM - 7 ? 0.66 : 1 + ((x + y) & 1 ? 0.05 : -0.05)));
      return p.cloth('arm', LINEN, 'linen', (_x, y) => y > 62).light('arm', (_x, y) => (y === 62 ? 0.5 : y > 62 && (y % 5 === 0) ? 0.8 : 1));
    },
  },
  {
    name: 'gown_lady', about: "A lady's cotehardie: gold buttons to the waist, a wide banded neck, a figured panel down the skirt.",
    paint: (p) => {
      clothes(p, 'velvet').folds(0.45, 1.25, 12);
      const panel = (x: number, y: number): boolean => y >= BELT_ROW && Math.abs(front(x)) < 10 + (y - BELT_ROW) * 0.13;
      p.lay('body', DYE_B, panel, (x, y) => 1 + 0.16 * Math.sin(front(x) * 0.5 + 1) + (hash(x, y) - 0.5) * 0.08);
      p.light('body', (x, y) => (panel(x, y) && damask(x + 5, y, 10.67, 15) === 1 ? 0.7 : 1)).lay('body', GILT, (x, y) => panel(x, y) && damask(x + 5, y, 10.67, 15) === 2, 0.98);
      p.lay('body', GILT, (x, y) => y >= BELT_ROW && Math.abs(Math.abs(front(x)) - (10 + (y - BELT_ROW) * 0.13)) < 0.9, 1.1);
      buttons(p, 16, BELT_ROW - 1, 5, GILT).band(HEM - 11, HEM - 3, DYE_B, 'gold').neckline(13, 19, GILT, IVORY, 3);
      p.lay('arm', DYE_B, (_x, y) => y > 36 && y < 46, (_x, y) => (y === 37 ? 1.25 : y === 45 ? 0.6 : 1)).lay('arm', GILT, (x, y) => y > 38 && y < 44 && (x + y) % 5 < 2);
      for (let y = 52; y < 94; y += 5) p.stud('arm', 3, y, GILT);
      return p;
    },
  },
  {
    name: 'apron', about: 'A linen or leather apron: hemmed edges, a pocket and the stains of the work.',
    paint: (p) => {
      clothes(p, 'linen').folds(0.4, 0.8, 9);
      p.light('body', (x, y) => (Math.abs(front(x)) < 11 && y >= 88 && y < 108 ? (y === 88 ? 1.3 : y === 89 ? 0.6 : Math.abs(front(x)) > 10 || y === 107 ? 0.6 : 1.06) : 1));
      return p.light('body', (x, y) => 1 - 0.4 * Math.max(0, noise(x / 8, y / 10, 16, 21) - 0.56) * 2).stitches('body', (_x, y) => y === HEM - 4 || y === 6);
    },
  },
  {
    name: 'cloak_plain', about: 'A wool travelling cloak: deep straight folds and a stitched hem.',
    paint: (p) => p.cloth('body', DYE_A, 'wool').light('body', (x, y) => 1 + (0.1 + 0.18 * (y / HEM)) * Math.sin((x / 128) * Math.PI * 24 + (noise(x / 8, y / 50, 16, 2) - 0.5) * 6)).stitches('body', (_x, y) => y === HEM - 5),
  },
  {
    name: 'cloak_plaid', about: 'A checked brat or plaid for the Gaels and the Cymry: the second dye and dark lines over the first.',
    paint: (p) => {
      p.cloth('body', DYE_A, 'wool');
      const line = (t: number): number => { const k = ((t % 21.34) + 21.34) % 21.34; return k < 7 ? 1 : Math.abs(k - 14) < 0.8 ? 2 : 0; };
      p.lay('body', DYE_B, (x, y) => (line(x) === 1 && line(y) === 1) || ((line(x) === 1 || line(y) === 1) && (x + y) % 3 === 0), (x, y) => (line(x) === 1 && line(y) === 1 ? 0.72 : 0.8));
      p.light('body', (x, y) => (line(x) === 2 || line(y) === 2 ? 0.5 : 1));
      return p.light('body', (x, y) => 1 + (0.06 + 0.14 * (y / HEM)) * Math.sin((x / 128) * Math.PI * 22 + (noise(x / 8, y / 50, 16, 2) - 0.5) * 6)).light('body', (x, y) => (y > HEM - 5 && x % 3 === 0 ? 0.35 : 1));
    },
  },
  {
    name: 'cloak_royal', about: 'A mantle of state: velvet powdered with gold lozenges, a broad gold border.',
    paint: (p) => {
      p.cloth('body', DYE_A, 'velvet').light('body', (x, y) => 1 + (0.08 + 0.2 * (y / HEM)) * Math.sin((x / 128) * Math.PI * 20 + (noise(x / 8, y / 50, 16, 2) - 0.5) * 6));
      p.lay('body', GILT, (x, y) => lozenges(x, y, 16, 20, 3.6) && y < HEM - 16, (_x, y) => (y & 1 ? 1.2 : 0.95));
      return p.band(HEM - 15, HEM - 3, DYE_B, 'gold');
    },
  },
  {
    name: 'ermine', about: 'White winter fur with black tails: the trim of the great.',
    paint: (p) => p.lay('body', { hex: 0xeee8da }, null, (x, y) => 0.92 + 0.2 * noise(x / 2, y / 4, 64, 5)).lay('body', BLACK, (x, y) => FUR_TAIL(x % 121, y)),
  },
  {
    name: 'helm_steel', about: "Plain steel for the game's own helmets: a hammered skull, a riveted brow band, a comb.",
    paint: (p) => {
      p.plate('body', null, STEEL, (x, y) => 0.86 + 0.22 * Math.cos((mid(x) / 32) * Math.PI) + (y < 60 ? 0.08 : 0));
      p.light('body', (x, y) => (y < 78 && Math.abs(mid(x)) < 1.6 ? (mid(x) < 0 ? 1.35 : 0.66) : 1));
      p.lap('body', () => 66, (_x, y) => y < 80).lap('body', () => 80);
      for (let x = 4; x < 128; x += 8) p.stud('body', x, 72, BRASS, true);
      for (let x = 2; x < 128; x += 11) p.stud('body', x, 118, SLATE);
      return p.lap('body', () => 124);
    },
  },
  ...Array.from({ length: 12 }, (_, i): Recipe => ({
    name: `surcoat_${i}`, about: `A knight's surcoat of arms, charge ${i}.`, paint: (p) => surcoat(p, i),
  })),
];

function hash(x: number, y: number): number { return noise(x, y, 128, 71); }
