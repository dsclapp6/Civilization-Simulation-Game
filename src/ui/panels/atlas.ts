// The map (owner's pass, Dec 2026): M. The only map there is: one north-up chart you zoom from the street you stand in out to the
// whole continent (the wheel, + and −; drag or the arrows to move it). A click sets your marker: it stands on the compass and in the
// world until you get there, and the card under the map walks you to it along the roads, or travels there when it is a place. The
// drawer at the left edge (panels/mapDrawer.ts: the places, travel, layers) is shut until you pull it out.
//
// Far out it is a sketch, not a live picture: the land drawn once from the world's coarse grid (sea, lakes, the lie of the land
// by its biome, woods, hill shading, the kingdoms' borders), the rivers and roads over it, and the places by their kind with their
// names, the kingdoms' and (nearer) the counties'. Close in, every place shows its buildings as a plan. The town you are in is live:
// the people about (your kin gold, your household amber, the rest grey), the buildings named (church, smithy, inn, stable, market…),
// your home in gold, the places the HUD points at and the people who want something of you, and you with the way you look.
import { BUILDINGS, type BuildingCategory, type BuildingKind } from '../../content/types';
import type { P2 } from '../../core/math';
import { planWay } from '../../player/route';
import { doorPoint } from '../../sim/view-impl';
import type { SettlementKind } from '../../core/domain';
import { familyOf } from '../../sim/kin';
import type { HeroRuntime } from '../../sim/hero';
import type { PersonId } from '../../sim/state';
import { Biome, type Settlement, type WorldModel } from '../../world/types';
import { h, replace } from '../core/dom';
import { mapMarker, setMapMarker, type Spot } from '../core/finder';
import { distanceText } from '../core/format';
import { icon } from '../core/icons';
import { DEPOSIT_COLOR, DEPOSIT_NAME, compassWord, cssColor, depositShown, rgba, type DepositKind } from '../core/mapModel';
import { hex } from '../core/nav';
import { MARK_COLOR, MARK_GLYPH } from '../core/questMarks';
import { compassRose, contourInk, crossedSwords, overlayParchment, placeGlyph, sepiaBorder, wayDash } from '../core/mapInk';
import { button } from '../components/widgets';
import type { PanelCtx, UiPanel } from '../app/panel';
import { COLOR } from '../hud/navstate';
import { mapDrawer } from './mapDrawer';

/** Metres per screen pixel: the closest look (a street) and the step of a wheel notch. */
const MIN_MPP = 0.18;
const ZOOM_STEP = 1.25;
/** Closer than this the places are drawn as plans of their buildings; the town you are in comes alive. */
const PLAN_MPP = 3.2;
/** The labels of the buildings of your town (a little closer still). */
const NAMES_MPP = 1.25;
/** Live layers are redrawn this often (s); a still sketch only when it moves. */
const LIVE_EVERY = 0.2;

const BUILDING_FILL: Record<BuildingCategory, string> = {
  home: '#b0926a', farm: '#bca878', work: '#85735e', social: '#a8603e', trade: '#b86a3c', church: '#efe8d6', civic: '#958f7c', defence: '#767268', camp: '#b0926a',
};

/** The buildings worth a name on the live plan of your town (what you would ask the way to). */
const NAMED: ReadonlySet<string> = new Set<BuildingKind>([
  'church', 'chapel', 'abbey_church', 'cathedral', 'smithy', 'inn', 'tavern', 'alehouse', 'stable', 'market_hall', 'market_cross', 'watermill', 'windmill',
  'manor', 'keep', 'castle_keep', 'great_hall', 'barracks', 'guildhall', 'bakery', 'brewhouse', 'tannery', 'carpenter', 'infirmary', 'school', 'warehouse',
  'tithe_barn', 'gatehouse', 'motte',
] as BuildingKind[]);

/** How a place is drawn far out: its mark's size, the size of its name and from how far out it shows (m per pixel). */
export const PLACE: Record<SettlementKind, { r: number; font: number; upTo: number; rank: number }> = {
  city: { r: 6.5, font: 15, upTo: Infinity, rank: 0 },
  town: { r: 5, font: 13.5, upTo: 140, rank: 1 },
  castle: { r: 4.5, font: 12.5, upTo: 80, rank: 2 },
  abbey: { r: 4, font: 12, upTo: 45, rank: 3 },
  priory: { r: 3.6, font: 11.5, upTo: 30, rank: 4 },
  nunnery: { r: 3.6, font: 11.5, upTo: 30, rank: 4 },
  village: { r: 3.4, font: 11.5, upTo: 28, rank: 5 },
  hamlet: { r: 2.6, font: 10.5, upTo: 12, rank: 6 },
};

export const SERIF = '"Iowan Old Style", Palatino, Georgia, serif';

// ---------------------------------------------------------------------------------------------
// the sketch of the land (drawn once per world)
// ---------------------------------------------------------------------------------------------

interface Sketch {
  canvas: HTMLCanvasElement;
  /** Kingdom borders as cell-edge segments (x0, z0, x1, z1 in metres). */
  borders: Float32Array;
  /** Each kingdom's extent (metres) and the middle of its land, for "the kingdom" and its name. */
  realms: Map<number, { x0: number; z0: number; x1: number; z1: number; cx: number; cz: number }>;
  roadBoxes: Float32Array;
  waterBoxes: Float32Array;
}
const sketches = new WeakMap<WorldModel, Sketch>();

const LAND: Record<number, [number, number, number]> = {
  [Biome.Beach]: [232, 218, 172], [Biome.Marsh]: [190, 190, 146], [Biome.Meadow]: [218, 210, 156], [Biome.Heath]: [206, 190, 146],
  [Biome.Broadleaf]: [190, 196, 140], [Biome.Pine]: [176, 186, 136], [Biome.Upland]: [206, 192, 150], [Biome.Moor]: [196, 180, 144],
  [Biome.Mountain]: [178, 166, 146], [Biome.Snow]: [240, 236, 226],
};

function sketchOf(world: WorldModel): Sketch {
  const hit = sketches.get(world);
  if (hit) return hit;
  const m = world.macro;
  const n = m.res;
  const canvas = document.createElement('canvas');
  canvas.width = n; canvas.height = n;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  const img = g.createImageData(n, n);
  const px = img.data;
  const H = (i: number, j: number): number => m.height[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const c = j * n + i;
      const o = c * 4;
      const w = m.water[c];
      let r: number, gg: number, b: number;
      if (w === 1) {
        // the sea, deeper a little darker
        const deep = Math.max(0, Math.min(1, -m.height[c] / 60));
        r = 164 - deep * 34; gg = 186 - deep * 28; b = 190 - deep * 16;
      } else if (w === 2 || w === 3) {
        r = 150; gg = 182; b = 196;
      } else {
        const base = LAND[m.biome[c]] ?? LAND[Biome.Meadow];
        const f = m.forest[c] / 255;
        r = base[0] + (120 - base[0]) * f * 0.55;
        gg = base[1] + (138 - base[1]) * f * 0.55;
        b = base[2] + (96 - base[2]) * f * 0.55;
        // hill shading, light from the north-west
        const slope = (H(i - 1, j - 1) - H(i + 1, j + 1)) / (m.cell * 2.8);
        const k = Math.max(0.84, Math.min(1.07, 1 + slope * 1.5));
        r *= k; gg *= k; b *= k;
      }
      // a grain of parchment
      const n1 = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
      const grain = (n1 - Math.floor(n1)) * 6 - 3;
      px[o] = Math.min(255, r + grain); px[o + 1] = Math.min(255, gg + grain); px[o + 2] = Math.min(255, b + grain); px[o + 3] = 255;
    }
  }
  // ink: contour lines every 40 m (every fifth heavier) and the coasts outlined and hatched (the targeted visual upgrade)
  contourInk(px, n, m.height, (c) => m.water[c] !== 0, 40);
  g.putImageData(img, 0, 0);

  // the kingdoms' borders, where two kingdoms' land meets, and each kingdom's extent
  const seg: number[] = [];
  const realms = new Map<number, { x0: number; z0: number; x1: number; z1: number; cx: number; cz: number; sx: number; sz: number; k: number }>();
  const cell = m.cell;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const c = j * n + i;
      const k = m.kingdom[c];
      if (!k) continue;
      let r = realms.get(k - 1);
      if (!r) { r = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, cx: 0, cz: 0, sx: 0, sz: 0, k: 0 }; realms.set(k - 1, r); }
      const x = i * cell, z = j * cell;
      if (x < r.x0) r.x0 = x; if (x + cell > r.x1) r.x1 = x + cell; if (z < r.z0) r.z0 = z; if (z + cell > r.z1) r.z1 = z + cell;
      r.sx += x + cell / 2; r.sz += z + cell / 2; r.k++;
      if (i + 1 < n) { const k2 = m.kingdom[c + 1]; if (k2 && k2 !== k) seg.push(x + cell, z, x + cell, z + cell); }
      if (j + 1 < n) { const k2 = m.kingdom[c + n]; if (k2 && k2 !== k) seg.push(x, z + cell, x + cell, z + cell); }
    }
  }
  for (const r of realms.values()) { r.cx = r.sx / Math.max(1, r.k); r.cz = r.sz / Math.max(1, r.k); }

  const boxes = (polys: ReadonlyArray<ReadonlyArray<{ x: number; z: number }>>): Float32Array => {
    const out = new Float32Array(polys.length * 4);
    polys.forEach((pts, i) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; }
      out[i * 4] = x0; out[i * 4 + 1] = z0; out[i * 4 + 2] = x1; out[i * 4 + 3] = z1;
    });
    return out;
  };
  const sk: Sketch = {
    canvas, borders: new Float32Array(seg), realms,
    roadBoxes: boxes(world.roads.map((r) => r.points)),
    waterBoxes: boxes([...world.lakes.map((l) => l.outline), ...world.rivers.map((r) => r.points)]),
  };
  sketches.set(world, sk);
  return sk;
}

/** The land under a map of the whole world, with its waters and ways and the stains of the sheet: this map's, and the war map's (panels/warmap.ts). */
export function drawLand(c: CanvasRenderingContext2D, world: WorldModel, v: { cx: number; cz: number; mpp: number; w: number; h: number }): void {
  const sk = sketchOf(world), { mpp, w: cw, h: ch } = v;
  const sx = (x: number): number => cw / 2 + (x - v.cx) / mpp;
  const sy = (z: number): number => ch / 2 + (z - v.cz) / mpp;
  const x0 = v.cx - (cw / 2) * mpp, x1 = v.cx + (cw / 2) * mpp, z0 = v.cz - (ch / 2) * mpp, z1 = v.cz + (ch / 2) * mpp;
  const inView = (bx0: number, bz0: number, bx1: number, bz1: number, pad = 0): boolean => !(bx1 < x0 - pad || bx0 > x1 + pad || bz1 < z0 - pad || bz0 > z1 + pad);
  // the edge of the world, then the sketch of the land
  c.fillStyle = '#8da7ad';
  c.fillRect(0, 0, cw, ch);
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const cellPx = world.macro.cell / mpp;
  c.drawImage(sk.canvas, sx(0), sy(0), world.macro.res * cellPx, world.macro.res * cellPx);

  // close in the coarse grid behind is only a blur: a wash of parchment over it, so the plan reads
  if (mpp < PLAN_MPP) { c.fillStyle = `rgba(232, 221, 182, ${(0.62 * Math.min(1, (PLAN_MPP - mpp) / 1.6)).toFixed(3)})`; c.fillRect(0, 0, cw, ch); }

  // the kingdoms' borders (far out)
  if (mpp > 5) {
    c.strokeStyle = 'rgba(120, 30, 20, 0.55)';
    c.lineWidth = mpp > 40 ? 1.4 : 2;
    c.setLineDash([5, 4]);
    c.beginPath();
    const b = sk.borders;
    for (let i = 0; i < b.length; i += 4) {
      if (!inView(Math.min(b[i], b[i + 2]), Math.min(b[i + 1], b[i + 3]), Math.max(b[i], b[i + 2]), Math.max(b[i + 1], b[i + 3]), 50)) continue;
      c.moveTo(sx(b[i]), sy(b[i + 1])); c.lineTo(sx(b[i + 2]), sy(b[i + 3]));
    }
    c.stroke();
    c.setLineDash([]);
  }

  // water: lakes and rivers
  const wb = sk.waterBoxes;
  let wi = 0;
  c.fillStyle = '#96b4c4';
  for (const lake of world.lakes) {
    const o = wi++ * 4;
    if (!inView(wb[o], wb[o + 1], wb[o + 2], wb[o + 3])) continue;
    c.beginPath();
    lake.outline.forEach((p, i) => { if (i) c.lineTo(sx(p.x), sy(p.z)); else c.moveTo(sx(p.x), sy(p.z)); });
    c.closePath();
    c.fill();
  }
  c.strokeStyle = '#7fa3b8';
  c.lineJoin = 'round'; c.lineCap = 'round';
  for (const river of world.rivers) {
    const o = wi++ * 4;
    if (!inView(wb[o], wb[o + 1], wb[o + 2], wb[o + 3])) continue;
    c.lineWidth = Math.max(mpp > 30 ? 0.8 : 1.2, (river.widths[Math.floor(river.widths.length / 2)] ?? 6) / mpp);
    c.beginPath();
    river.points.forEach((p, i) => { if (i) c.lineTo(sx(p.x), sy(p.z)); else c.moveTo(sx(p.x), sy(p.z)); });
    c.stroke();
  }

  // roads (far out only the great ones)
  const rb = sk.roadBoxes;
  world.roads.forEach((r, i) => {
    const o = i * 4;
    if (!inView(rb[o], rb[o + 1], rb[o + 2], rb[o + 3])) return;
    if (mpp > 40 && r.kind !== 'highway') return;
    if (mpp > 14 && (r.kind === 'path' || r.kind === 'track')) return;
    const w = Math.max(r.kind === 'highway' ? 1.6 : 1, Math.min(7, (r.kind === 'path' ? 2 : r.width) / mpp));
    c.beginPath();
    r.points.forEach((p, k) => { if (k) c.lineTo(sx(p.x), sy(p.z)); else c.moveTo(sx(p.x), sy(p.z)); });
    // roads cased in ink; tracks and paths an inked dash, as an old map letters a way that is no road
    const dash = wayDash(r.kind, mpp < 3 ? 1.6 : 1);
    if (dash) {
      c.setLineDash(dash);
      c.strokeStyle = 'rgba(92, 64, 34, 0.85)'; c.lineWidth = Math.max(1.1, w * 0.55); c.stroke();
      c.setLineDash([]);
      return;
    }
    if (mpp < 14) { c.strokeStyle = 'rgba(92, 64, 34, 0.85)'; c.lineWidth = w + 1.6; c.stroke(); }
    c.strokeStyle = mpp < 14 ? '#ead49c' : '#8a6438';
    c.lineWidth = w;
    c.stroke();
  });
  // the sheet: parchment stains and a sepia vignette over the land and its ways (the marks and names stay crisp)
  overlayParchment(c, cw, ch, 0.9);
}

// ---------------------------------------------------------------------------------------------
// the panel
// ---------------------------------------------------------------------------------------------

const heroOf = (ctx: PanelCtx): HeroRuntime | undefined => ctx.sim.services.hero as HeroRuntime | undefined;

export function mapPanel(ctx: PanelCtx): UiPanel {
  const sim = ctx.sim;
  const world = sim.world;
  const sk = sketchOf(world);
  const nav = ctx.nav;

  const canvas = h<HTMLCanvasElement>('canvas.mu-atlas-canvas');
  const title = h('span.mu-atlas-title');
  const sub = h('span.mu-atlas-sub');
  const scaleEl = h('div.mu-atlas-scale');
  const legend = h('div.mu-atlas-legend');
  const hint = h('div.mu-atlas-hint', null, 'Click to set your marker · drag to move · wheel to zoom');
  const view = { cx: nav.x, cz: nav.z, mpp: 0.9, follow: true };
  let dirty = true;
  const card = h('div.mu-atlas-card.mu-hide');
  const stageEl = (): HTMLElement | null => card.parentElement;
  const drawer = mapDrawer(ctx, {
    focus: (x, z) => { view.follow = false; view.cx = x; view.cz = z; view.mpp = Math.min(view.mpp, 12); clampView(); dirty = true; },
    redraw: () => { dirty = true; },
    opened: (on) => { stageEl()?.classList.toggle('drawer-out', on); },
    mark: (x, z, label) => setMarker({ x, z, label }),
  });
  const stage: HTMLElement = h('div.mu-atlas-stage', null, canvas, legend, scaleEl, hint, card, drawer.el);
  let lastLive = -10;
  let lastNow = 0;
  let cw = 0, ch = 0, dpr = 1;
  let g: CanvasRenderingContext2D | null = null;

  const myKingdom = (): number => world.kingdomAt(nav.x, nav.z)?.id ?? world.homeKingdom ?? 0;
  const maxMpp = (): number => (world.size * 1.08) / Math.max(200, Math.min(cw, ch));
  const clampView = (): void => {
    view.mpp = Math.max(MIN_MPP, Math.min(maxMpp(), view.mpp));
    view.cx = Math.max(0, Math.min(world.size, view.cx));
    view.cz = Math.max(0, Math.min(world.size, view.cz));
  };
  const fit = (x0: number, z0: number, x1: number, z1: number): void => {
    view.follow = false;
    view.cx = (x0 + x1) / 2; view.cz = (z0 + z1) / 2;
    view.mpp = Math.max((x1 - x0) / Math.max(1, cw - 60), (z1 - z0) / Math.max(1, ch - 60));
    clampView(); dirty = true;
  };
  const myTown = (): void => {
    view.follow = true; view.cx = nav.x; view.cz = nav.z;
    // close enough that the place you are in fills the map (in the open: the country about)
    const s = nav.settlementId >= 0 ? world.settlements[nav.settlementId] : null;
    view.mpp = s ? Math.max(0.28, Math.min(1.1, (s.radius * 2.7) / Math.max(200, Math.min(cw, ch)))) : 0.9;
    clampView(); dirty = true;
  };
  const theKingdom = (): void => {
    const r = sk.realms.get(myKingdom());
    if (r) fit(r.x0, r.z0, r.x1, r.z1); else fit(0, 0, world.size, world.size);
  };
  const zoomBy = (f: number, sx = cw / 2, sy = ch / 2): void => {
    // the point under the cursor stays put
    const wx = view.cx + (sx - cw / 2) * view.mpp, wz = view.cz + (sy - ch / 2) * view.mpp;
    view.mpp *= f;
    clampView();
    view.cx = wx - (sx - cw / 2) * view.mpp; view.cz = wz - (sy - ch / 2) * view.mpp;
    if (f > 1) view.follow = false;
    clampView(); dirty = true;
  };

  const bar = h('div.mu-atlas-bar', null,
    title, sub, h('span.mu-grow'),
    button('Where I am', { size: 'small', icon: 'pin', tip: 'Close in on where you stand (the live plan)', onClick: myTown }),
    button('The kingdom', { size: 'small', icon: 'crown', tip: 'The whole of the kingdom you are in', onClick: theKingdom }),
    button('All the lands', { size: 'small', icon: 'map', tip: 'The whole continent', onClick: () => fit(0, 0, world.size, world.size) }),
    ...(sim.services.hero?.save() && heroOf(ctx)?.command.open() ? [button('The war map', { size: 'small', icon: 'swords', tip: 'Your hosts, and where to send them', onClick: () => { ctx.close(); ctx.open({ panel: 'ext', name: 'warmap' }); } })] : []),
    button('Close', { size: 'small', icon: 'cross', tip: 'Close the map (M or Esc)', onClick: () => ctx.close() }),
  );
  const el = h('div.mu-atlas', { role: 'dialog', 'aria-label': 'The map' }, bar, stage);

  // ---- your marker: one spot to make for, on the compass and in the world until you get there ----
  let way: { x: number; z: number; fx: number; fz: number; points: readonly P2[]; total: number } | null = null;
  let cardKey = '';
  const marker = (): Spot | null => mapMarker(ctx.game, ctx.pins);

  function setMarker(s: Spot): void {
    setMapMarker(ctx.game, ctx.pins, s);
    way = null; cardKey = ''; dirty = true;
  }

  function clearMarker(): void {
    setMapMarker(ctx.game, ctx.pins, null);
    drawer.select(-1);
    way = null; cardKey = ''; dirty = true;
  }

  /** What was clicked: a place by its mark, a building of a plan by its door, else the bare ground. */
  function pickSpot(px: number, py: number): void {
    const mpp = view.mpp;
    const x = view.cx + (px - cw / 2) * mpp, z = view.cz + (py - ch / 2) * mpp;
    if (x < 0 || z < 0 || x > world.size || z > world.size) return;
    if (drawer.layers().deposits) {
      for (const d of world.deposits ?? []) {
        if (!depositShown(drawer.layers(), d.kind as DepositKind) || Math.hypot(d.x - x, d.z - z) > 10 * mpp) continue;
        drawer.selectDeposit(d.id);
        setMarker({ x: d.x, z: d.z, label: `${DEPOSIT_NAME[d.kind as DepositKind]} deposit` });
        return;
      }
    }
    if (mpp < PLAN_MPP) {
      const s = world.settlementAt(x, z);
      let best: { x: number; z: number; label: string; id: number } | null = null, bd = Math.max(9, 8 * mpp);
      if (s) for (const b of sim.state.buildingsAt.get(s.id) ?? []) {
        const def = BUILDINGS[b.kind];
        const d = Math.hypot(b.x - x, b.z - z);
        if (!def || def.segment || d >= bd) continue;
        bd = d;
        const at = doorPoint(b, 1.6);
        best = { x: at.x, z: at.z, label: b.id === home() ? 'Your home' : def.name, id: b.id };
      }
      drawer.select(s ? s.id : -1);
      if (best) setMarker({ x: best.x, z: best.z, label: best.label, kind: 'building', id: best.id });
      else setMarker({ x, z, label: 'Your marker' });
      return;
    }
    const p = nearestPlace(world, x, z, 16 * mpp);
    drawer.select(p ? p.id : -1);
    if (p) {
      const node = world.roadGraph.nodes.find((n) => n.settlement === p.id);
      setMarker({ x: node ? node.x : p.x, z: node ? node.z : p.z, label: p.name });
    } else setMarker({ x, z, label: 'Your marker' });
  }

  function walkThere(): void {
    const m = marker();
    if (!m) return;
    const r = ctx.player.goTo?.({ target: { kind: 'ground', x: m.x, z: m.z }, x: m.x, z: m.z, label: m.label, far: true });
    if (!r || !r.ok) { ctx.say('warn', r?.reason ?? 'You cannot walk there now.'); return; }
    ctx.say('info', 'You set off. Any step of your own stops the walk; the marker stays.');
    ctx.close();
  }

  /** The card of the marker: what it is, how far, and the ways to get there. */
  function renderCard(): void {
    const m = marker();
    if (!m) { if (cardKey !== '-') { cardKey = '-'; card.classList.add('mu-hide'); } return; }
    const d = Math.hypot(m.x - nav.x, m.z - nav.z);
    const s = drawer.selected() >= 0 ? world.settlements[drawer.selected()] : null;
    const place = s && Math.hypot(s.x - m.x, s.z - m.z) < s.radius + 60 ? s : null;
    const key = `${m.x | 0}|${m.z | 0}|${m.label}|${distanceText(d)}|${place?.id ?? -1}`;
    if (key === cardKey) return;
    cardKey = key;
    card.classList.remove('mu-hide');
    const there = place !== null && nav.settlementId === place.id;
    replace(card,
      h('span.mu-atlas-card-icon', null, icon('flag', 20)),
      h('div.mu-atlas-card-text', null, h('b', null, m.label),
        h('span', null, `${distanceText(d)} ${compassWord(m.x - nav.x, m.z - nav.z)}${place && place.name !== m.label ? ` · ${place.name}` : ''}`)),
      button('Run there', { variant: 'primary', icon: 'boot', tip: 'You run there by the roads (Enter). Any step of your own stops it.', onClick: walkThere }),
      place && !there ? button('Travel by road', { icon: 'signpost', tip: `The journey to ${place.name}, made quickly; what happens on the way may stop you`, onClick: () => drawer.travel(place.id) }) : null,
      place ? button('About', { icon: 'book', tip: `${place.name}: its lord, its people, its fortunes`, onClick: () => drawer.toggle(true) }) : null,
      button('Remove', { icon: 'cross', onClick: clearMarker }));
  }

  // ---- the mouse: drag to move, the wheel to zoom, a double click to go close ----
  let drag: { x: number; y: number; cx: number; cz: number } | null = null;
  const local = (e: MouseEvent): { x: number; y: number } => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cw / Math.max(1, r.width)), y: (e.clientY - r.top) * (ch / Math.max(1, r.height)) }; };
  canvas.addEventListener('mousedown', (e) => { if (e.button !== 0) return; const p = local(e); drag = { x: p.x, y: p.y, cx: view.cx, cz: view.cz }; canvas.classList.add('drag'); e.preventDefault(); });
  const onMove = (e: MouseEvent): void => {
    if (!drag) return;
    const p = local(e);
    view.cx = drag.cx - (p.x - drag.x) * view.mpp; view.cz = drag.cz - (p.y - drag.y) * view.mpp;
    if (Math.hypot(p.x - drag.x, p.y - drag.y) > 3) view.follow = false;
    clampView(); dirty = true;
  };
  const onUp = (e: MouseEvent): void => {
    const d = drag;
    drag = null; canvas.classList.remove('drag');
    if (!d || e.button !== 0) return;
    const p = local(e);
    if (Math.hypot(p.x - d.x, p.y - d.y) <= 4) pickSpot(p.x, p.y);
  };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const p = local(e);
    const px = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    zoomBy(Math.pow(ZOOM_STEP, Math.max(-4, Math.min(4, px / 100))), p.x, p.y);
  }, { passive: false });
  const onKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (e.key === '+' || e.key === '=') { zoomBy(1 / ZOOM_STEP / ZOOM_STEP); e.preventDefault(); }
    else if (e.key === '-' || e.key === '_') { zoomBy(ZOOM_STEP * ZOOM_STEP); e.preventDefault(); }
  };
  window.addEventListener('keydown', onKey);
  const onResize = (): void => { size(); dirty = true; };
  window.addEventListener('resize', onResize);

  function size(): void {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(1, Math.round(r.width)); ch = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    g = canvas.getContext('2d');
    g?.setTransform(dpr, 0, 0, dpr, 0, 0);
    clampView();
  }

  // ---- your kin and household, for the colours of the people ----
  let kin = new Set<PersonId>(), household = new Set<PersonId>();
  {
    const p = sim.state.persons.get(sim.state.run.playerId);
    if (p) {
      kin = new Set(familyOf(sim.state, p, 3).keys());
      household = new Set(sim.state.households.get(p.household)?.members ?? []);
    }
  }

  const home = (): number => sim.state.households.get(sim.state.persons.get(sim.state.run.playerId)?.household ?? 0)?.home ?? -1;

  /** The layers of the drawer: whose lands are whose, the outposts and what the ground holds. */
  function drawLayers(c: CanvasRenderingContext2D, sx: (x: number) => number, sy: (z: number) => number, inView: (a: number, b: number, c: number, d: number, pad?: number) => boolean): void {
    const L = drawer.layers();
    const terr = ctx.game.territory;
    const shape = (poly: readonly P2[]): boolean => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const p of poly) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; }
      if (!inView(x0, z0, x1, z1)) return false;
      c.beginPath();
      poly.forEach((p, i) => (i ? c.lineTo(sx(p.x), sy(p.z)) : c.moveTo(sx(p.x), sy(p.z))));
      c.closePath();
      return true;
    };
    if (L.borders && terr?.landsPolygon) {
      const seen = new Set<readonly P2[]>();
      for (const s of world.settlements) {
        const poly = terr.landsPolygon(s.id);
        if (!poly || poly.length < 3 || seen.has(poly) || !shape(poly)) continue;
        seen.add(poly);
        const col = drawer.colourOf(s.id), on = s.id === drawer.selected();
        c.fillStyle = rgba(col, on ? 0.26 : 0.13); c.fill();
        c.strokeStyle = rgba(col, 0.85); c.lineWidth = on ? 2.6 : 1.3; c.stroke();
      }
    }
    if (L.outposts) {
      for (const o of terr?.outpostPolygons?.() ?? []) {
        if (o.poly.length < 3 || !shape(o.poly)) continue;
        c.fillStyle = 'rgba(227, 154, 69, 0.2)'; c.fill();
        c.strokeStyle = 'rgba(176, 100, 30, 0.95)'; c.lineWidth = 1.4; c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
      }
    }
    if (L.deposits) {
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 10px ${SERIF}`;
      for (const d of world.deposits ?? []) {
        const kind = d.kind as DepositKind;
        if (!depositShown(L, kind) || !inView(d.x, d.z, d.x, d.z, 10 * view.mpp)) continue;
        c.beginPath(); c.arc(sx(d.x), sy(d.z), 7, 0, Math.PI * 2);
        c.fillStyle = cssColor(DEPOSIT_COLOR[kind]); c.fill();
        c.strokeStyle = d.id === drawer.deposit() ? '#fff3c4' : '#2a1b0f'; c.lineWidth = d.id === drawer.deposit() ? 2.4 : 1.2; c.stroke();
        c.fillStyle = '#1d120a'; c.fillText(DEPOSIT_NAME[kind][0], sx(d.x), sy(d.z) + 0.5);
      }
    }
  }

  /** The way to the marker: by the roads where they are the better way. */
  function wayTo(m: Spot): NonNullable<typeof way> {
    if (way && Math.hypot(way.x - m.x, way.z - m.z) < 1 && Math.hypot(way.fx - nav.x, way.fz - nav.z) < 40) return way;
    const plan = planWay(world, { x: nav.x, z: nav.z }, { x: m.x, z: m.z });
    way = { x: m.x, z: m.z, fx: nav.x, fz: nav.z, points: plan.points, total: plan.total };
    return way;
  }

  function draw(now: number): void {
    if (!g || cw < 2) return;
    const c = g;
    const mpp = view.mpp;
    const sx = (x: number): number => cw / 2 + (x - view.cx) / mpp;
    const sy = (z: number): number => ch / 2 + (z - view.cz) / mpp;
    const x0 = view.cx - (cw / 2) * mpp, x1 = view.cx + (cw / 2) * mpp, z0 = view.cz - (ch / 2) * mpp, z1 = view.cz + (ch / 2) * mpp;
    const inView = (bx0: number, bz0: number, bx1: number, bz1: number, pad = 0): boolean => !(bx1 < x0 - pad || bx0 > x1 + pad || bz1 < z0 - pad || bz0 > z1 + pad);

    drawLand(c, world, { cx: view.cx, cz: view.cz, mpp, w: cw, h: ch });

    drawLayers(c, sx, sy, inView);

    // the way to your marker
    const mk = marker();
    if (mk) {
      const w = wayTo(mk);
      c.beginPath();
      w.points.forEach((p, i) => (i ? c.lineTo(sx(p.x), sy(p.z)) : c.moveTo(sx(nav.x), sy(nav.z))));
      c.strokeStyle = 'rgba(42, 27, 15, 0.55)'; c.lineWidth = 5; c.stroke();
      c.setLineDash([9, 7]);
      c.strokeStyle = '#f7d774'; c.lineWidth = 2.6; c.stroke();
      c.setLineDash([]);
    }

    // close in: every place's buildings as a plan; your town's named and alive
    const plan = mpp < PLAN_MPP;
    const here = nav.settlementId;
    const homeId = home();
    const labels: Array<{ x: number; y: number; text: string; off: number; rank: number }> = [];
    if (plan) {
      for (const s of world.settlements) {
        if (!inView(s.x - s.radius, s.z - s.radius, s.x + s.radius, s.z + s.radius, 200)) continue;
        for (const b of sim.state.buildingsAt.get(s.id) ?? []) {
          if (!inView(b.x, b.z, b.x, b.z, 30)) continue;
          const def = BUILDINGS[b.kind];
          if (!def) continue;
          if (def.segment) {
            // walls and palisades: a short dark stroke along their length
            const len = Math.max(def.w, def.d);
            const ca = Math.cos(b.rot), sa = Math.sin(b.rot);
            const along = def.w >= def.d ? { x: ca, z: -sa } : { x: sa, z: ca };
            c.strokeStyle = '#4a4036'; c.lineWidth = Math.max(1.2, 1.6 / mpp);
            c.beginPath(); c.moveTo(sx(b.x - along.x * len / 2), sy(b.z - along.z * len / 2)); c.lineTo(sx(b.x + along.x * len / 2), sy(b.z + along.z * len / 2)); c.stroke();
            continue;
          }
          const w = Math.max(2, def.w / mpp), d = Math.max(2, def.d / mpp);
          c.save();
          c.translate(sx(b.x), sy(b.z));
          c.rotate(-b.rot);
          const mine = b.id === homeId;
          c.fillStyle = mine ? '#e8b92c' : BUILDING_FILL[def.cat];
          c.fillRect(-w / 2, -d / 2, w, d);
          c.strokeStyle = mine ? '#2a1b0f' : 'rgba(42, 27, 15, 0.6)';
          c.lineWidth = mine ? 1.6 : 0.8;
          c.strokeRect(-w / 2, -d / 2, w, d);
          c.restore();
          if (s.id === here && mpp < NAMES_MPP && (NAMED.has(b.kind) || mine)) labels.push({ x: sx(b.x), y: sy(b.z), text: mine ? 'Your home' : def.name, off: Math.hypot(w, d) / 2 + 9, rank: mine ? 0 : b.kind === 'stable' ? 1 : def.cat === 'church' || def.cat === 'trade' || def.cat === 'social' ? 2 : 3 });
        }
      }
    }

    // the places: a mark by their kind and their name, the greater first (names that would overlap one already set are left out)
    const taken: Array<[number, number, number, number]> = [];
    const free = (bx: number, by: number, bw: number, bh: number): boolean => {
      for (const t of taken) if (bx < t[0] + t[2] && bx + bw > t[0] && by < t[1] + t[3] && by + bh > t[1]) return false;
      taken.push([bx, by, bw, bh]);
      return true;
    };
    // nothing is lettered over you or over the marks
    taken.push([sx(nav.x) - 10, sy(nav.z) - 10, 20, 20]);
    const shown = (m: (typeof nav.markers)[number]): boolean => m.kind !== 'quest' && m.kind !== 'turnin' && (plan || m.primary || m.kind === 'pin' || m.kind === 'gear') && inView(m.x, m.z, m.x, m.z);
    for (const m of nav.markers) if (shown(m)) taken.push([sx(m.x) - 8, sy(m.z) - 8, 16, 16]);
    const places = world.settlements.filter((s) => (mpp <= PLACE[s.kind].upTo || s.id === here) && inView(s.x, s.z, s.x, s.z, 60 * mpp))
      .sort((a, b) => Number(b.id === here) - Number(a.id === here) || PLACE[a.kind].rank - PLACE[b.kind].rank || b.population - a.population);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const s of places) {
      const P = PLACE[s.kind];
      const px = sx(s.x), py = sy(s.z);
      const mineHere = s.id === here;
      if (!plan) placeMark(c, s, px, py, P.r, mineHere);
      // whose side they are on: every place that is against you, and of your friends the ones with walls or a market
      const side = plan ? null : ctx.game.sim.services.hero?.sideOf?.(s.id) ?? null;
      if (side === 'foe' || (side === 'friend' && (s.kind === 'city' || s.kind === 'town' || s.kind === 'castle' || mineHere))) {
        crossedSwords(c, px + P.r + 6, py - P.r * 0.4, 6.2, side);
      }
      const font = `${s.kind === 'city' || s.kind === 'town' ? 700 : 600} ${P.font}px ${SERIF}`;
      c.font = font;
      const tw = c.measureText(s.name).width;
      const over = plan ? -Math.min(60, s.radius / mpp) - 10 : -P.r - 9;
      // the place you are in always has its name: beside you or under you when your own mark stands over it
      const spots: ReadonlyArray<readonly [number, number]> = mineHere && !plan ? [[0, over - 10], [0, 22], [-tw / 2 - 16, 0], [tw / 2 + 16, 0]] : [[0, over]];
      const at = spots.find(([ox, oy]) => free(px + ox - tw / 2 - 3, py + oy - P.font / 2 - 2, tw + 6, P.font + 4));
      if (!at) continue;
      const lx = px + at[0], ly = py + at[1];
      c.lineWidth = 3.2;
      c.strokeStyle = 'rgba(250, 242, 220, 0.92)';
      c.strokeText(s.name, lx, ly);
      c.fillStyle = mineHere ? '#7a1d10' : '#2a1b0f';
      c.fillText(s.name, lx, ly);
    }

    // the kingdoms' and the counties' names
    if (mpp > 12) {
      for (const k of world.kingdoms) {
        const r = sk.realms.get(k.id);
        if (!r || !inView(r.cx, r.cz, r.cx, r.cz, 200 * mpp)) continue;
        spacedCaps(c, k.name.toUpperCase(), sx(r.cx), sy(r.cz), mpp > 40 ? 18 : 24, 'rgba(110, 34, 22, 0.62)');
      }
    } else if (mpp > 3.2) {
      c.font = `italic 600 13px ${SERIF}`;
      for (const co of world.counties) {
        const seat = world.settlements[co.seat];
        if (!seat || !inView(seat.x, seat.z, seat.x, seat.z, 300 * mpp)) continue;
        const ly = sy(seat.z) + 26;
        const tw = c.measureText(`County of ${co.name}`).width;
        if (!free(sx(seat.x) - tw / 2, ly - 8, tw, 16)) continue;
        c.fillStyle = 'rgba(110, 40, 26, 0.7)';
        c.fillText(`County of ${co.name}`, sx(seat.x), ly);
      }
    }

    // live: the people of the town you are in, the buildings named, the marks
    if (plan) {
      const agents = ctx.zone.agents();
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (!a.visible || a.personId === sim.state.run.playerId || !inView(a.x, a.z, a.x, a.z)) continue;
        const k = kin.has(a.personId), hh = household.has(a.personId);
        c.fillStyle = k ? '#f0b82a' : hh ? '#e08a2a' : 'rgba(70, 62, 56, 0.85)';
        c.beginPath();
        c.arc(sx(a.x), sy(a.z), Math.max(k || hh ? 3 : 2.2, 0.35 / mpp), 0, Math.PI * 2);
        c.fill();
        if (k || hh) { c.strokeStyle = 'rgba(42, 27, 15, 0.85)'; c.lineWidth = 0.9; c.stroke(); }
      }
      c.font = `600 11.5px ${SERIF}`;
      labels.sort((a, b) => a.rank - b.rank);
      for (const l of labels) {
        // under the building, else over it, else beside it
        const tw = c.measureText(l.text).width;
        const at = ([[0, l.off], [0, -l.off], [l.off + tw / 2, 0], [-l.off - tw / 2, 0], [0, l.off + 14], [0, -l.off - 14]] as const)
          .find(([ox, oy]) => free(l.x + ox - tw / 2 - 2, l.y + oy - 7, tw + 4, 14));
        if (!at) continue;
        const lx = l.x + at[0], ly = l.y + at[1];
        c.lineWidth = 3; c.strokeStyle = 'rgba(250, 242, 220, 0.9)'; c.strokeText(l.text, lx, ly);
        c.fillStyle = l.text === 'Your home' ? '#7a4a00' : '#2a1b0f'; c.fillText(l.text, lx, ly);
      }
      for (const q of nav.quest.rows) {
        if (!Number.isFinite(q.x) || !inView(q.x, q.z, q.x, q.z)) continue;
        const qx = sx(q.x), qy = sy(q.z);
        c.save();
        c.globalAlpha = q.indoors ? 0.7 : 1;
        c.fillStyle = hex(MARK_COLOR[q.kind]); c.strokeStyle = '#2a1b0f'; c.lineWidth = 1.3;
        c.beginPath(); c.arc(qx, qy, 7, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = '#2a1b0f'; c.font = `700 11px ${SERIF}`; c.fillText(MARK_GLYPH[q.kind], qx, qy + 0.5);
        c.restore();
      }
    }
    // the places the HUD points at, near or far
    for (const m of nav.markers) {
      if (!shown(m)) continue;
      const mx = sx(m.x), my = sy(m.z);
      c.save();
      c.translate(mx, my);
      if (m.primary) {
        c.strokeStyle = 'rgba(242, 193, 78, 0.85)'; c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, 11 * (1 + 0.2 * Math.sin(now * 4)), 0, Math.PI * 2); c.stroke();
      }
      c.rotate(Math.PI / 4);
      const r = m.primary ? 6 : 4.5;
      c.fillStyle = m.primary ? hex(COLOR.objective) : hex(m.color); c.strokeStyle = '#2a1b0f'; c.lineWidth = 1.4;
      c.fillRect(-r, -r, r * 2, r * 2); c.strokeRect(-r, -r, r * 2, r * 2);
      c.restore();
      c.font = `700 12px ${SERIF}`;
      const mw = m.primary && m.label ? c.measureText(m.label).width : 0;
      if (mw > 0 && free(mx - mw / 2 - 2, my + 11, mw + 4, 14)) {
        c.lineWidth = 3; c.strokeStyle = 'rgba(250, 242, 220, 0.92)'; c.strokeText(m.label, mx, my + 18);
        c.fillStyle = '#5a3a00'; c.fillText(m.label, mx, my + 18);
      }
    }

    // your marker: a flag on the spot
    if (mk) {
      const fx = sx(mk.x), fy = sy(mk.z);
      c.save();
      c.translate(fx, fy);
      c.strokeStyle = '#2a1b0f'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -24); c.stroke();
      c.fillStyle = '#d8332a';
      c.beginPath(); c.moveTo(0, -24); c.lineTo(17, -18.5); c.lineTo(0, -12.5); c.closePath();
      c.fill(); c.lineWidth = 1.3; c.stroke();
      c.beginPath(); c.ellipse(0, 0, 5, 2.4, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(42, 27, 15, 0.75)'; c.fill();
      c.restore();
    }

    // you: the way you face and the way you look
    const ux = sx(nav.x), uy = sy(nav.z);
    c.fillStyle = 'rgba(255, 244, 205, 0.4)';
    c.beginPath(); c.moveTo(ux, uy);
    c.arc(ux, uy, 46, Math.PI / 2 - nav.camYaw - 0.6, Math.PI / 2 - nav.camYaw + 0.6);
    c.closePath(); c.fill();
    c.save();
    c.translate(ux, uy);
    c.rotate(Math.PI - nav.bodyYaw);
    c.fillStyle = '#c9301e'; c.strokeStyle = '#2a1b0f'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(0, -9); c.lineTo(6.4, 7); c.lineTo(0, 3.6); c.lineTo(-6.4, 7); c.closePath();
    c.fill(); c.stroke();
    c.restore();

    // north: a compass rose, and the sheet's ruled sepia border
    compassRose(c, cw - 58, 76, 28);
    sepiaBorder(c, cw, ch, 10);
    c.textBaseline = 'alphabetic';

    // the heading, the scale and the key
    const kingdom = world.kingdoms[myKingdom()];
    const t = kingdom ? `The map of ${kingdom.name}` : 'The map';
    if (title.textContent !== t) title.textContent = t;
    const hereS = here >= 0 ? world.settlements[here] : null;
    const county = hereS ? world.counties[hereS.county] : null;
    const st = hereS ? `${hereS.name}${county ? ` · County of ${county.name}` : ''}` : `In the open, near ${world.nearestSettlement(nav.x, nav.z).name}`;
    if (sub.textContent !== st) sub.textContent = st;
    const nice = niceLength(120 * mpp);
    scaleEl.replaceChildren(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, h('b', { style: { width: `${nice / mpp}px` } }));
    const lg = plan
      ? 'live'
      : 'sketch';
    if (legend.dataset.k !== lg) {
      legend.dataset.k = lg;
      legend.replaceChildren(...(plan
        ? [h('span', null, h('i', { style: { background: '#e8b92c' } }), 'your home', h('i', { style: { background: '#f0b82a' } }), 'kin',
            h('i', { style: { background: '#e08a2a' } }), 'household', h('i', { style: { background: 'rgba(70,62,56,.85)' } }), 'others'),
        ]
        : [h('span', null, h('b', { style: { color: '#b3200f' } }, '⚔'), ' against you ', h('b', { style: { color: '#1f4f8f', marginLeft: '8px' } }, '⚔'), ' on your side')]));
      legend.classList.toggle('mu-hide', !plan && !ctx.game.sim.services.hero?.save());
    }
  }

  function placeMark(c: CanvasRenderingContext2D, s: Settlement, x: number, y: number, r: number, mine: boolean): void {
    // a pictogram by the place's kind (the targeted visual upgrade): towers, a keep, a church with its cross, houses
    const fill = mine ? '#c9301e' : s.kind === 'castle' ? '#8a8478' : s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery' ? '#efe8d6' : s.kind === 'city' || s.kind === 'town' ? '#b8704a' : '#d2b688';
    placeGlyph(c, s.kind, x, y, r * 1.25, fill);
  }

  return {
    id: 'map',
    captures: true,
    pauses: 'never',
    escape: 'close',
    hidesHud: true,
    el,
    mount() { size(); myTown(); stage.classList.toggle('drawer-out', drawer.isOpen()); dirty = true; },
    tick(now: number) {
      lastNow = now;
      if (view.follow) {
        if (Math.abs(view.cx - nav.x) > 0.05 || Math.abs(view.cz - nav.z) > 0.05) { view.cx = nav.x; view.cz = nav.z; dirty = true; }
      }
      // the live plan moves with the town; the sketch only when it is moved
      if (view.mpp < PLAN_MPP && now - lastLive > LIVE_EVERY) { lastLive = now; dirty = true; }
      drawer.tick(now);
      renderCard();
      if (!dirty) return;
      dirty = false;
      draw(now);
    },
    key(intent) {
      if (intent.type === 'enter' && marker()) { walkThere(); return true; }
      if (intent.type !== 'arrow') return false;
      const step = 120 * view.mpp;
      view.follow = false;
      if (intent.dir === 'left') view.cx -= step; else if (intent.dir === 'right') view.cx += step;
      else if (intent.dir === 'up') view.cz -= step; else view.cz += step;
      clampView(); dirty = true;
      return true;
    },
    dispose() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      void lastNow;
    },
  };
}

/** The place nearest a point within `reach` metres, the greater kinds first. */
export function nearestPlace(world: WorldModel, x: number, z: number, reach: number): Settlement | null {
  let best: Settlement | null = null, bd = Infinity;
  for (const s of world.settlements) {
    const d = Math.hypot(s.x - x, s.z - z) - Math.min(s.radius, reach);
    if (d < reach && d < bd) { bd = d; best = s; }
  }
  return best;
}

/** A length for the scale bar: 1, 2 or 5 times a power of ten, near `m`. */
function niceLength(m: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, m))));
  const f = m / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : 5) * p;
}

/** A kingdom's name in wide-spaced capitals, the way old maps letter a country. */
function spacedCaps(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  c.font = `700 ${size}px ${SERIF}`;
  const spaced = text.split('').join('\u2009\u2009');
  c.lineWidth = 3.5;
  c.strokeStyle = 'rgba(250, 242, 220, 0.75)';
  c.strokeText(spaced, x, y);
  c.fillStyle = color;
  c.fillText(spaced, x, y);
}
