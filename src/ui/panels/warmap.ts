// The war map (docs/WAR.md §The war map): C, once a host is the hero's to send. The land of the map M with everybody's side laid over
// it (his own, his friends, those who are neither, his enemies), the hosts as pennants with their numbers, the roads they are on,
// and at the side the men he can call out. A host is chosen by its pennant or its row; a click on a place then says what it may do
// there and how that would go. Changes nothing but through sim/hero/marshal.ts.
import type { HeroRuntime } from '../../sim/hero';
import type { CommandView, HostView, OrderKind, Side, TargetCard } from '../../sim/hero/marshal';
import { h, replace } from '../core/dom';
import { icon } from '../core/icons';
import { compassRose, crossedSwords, placeGlyph, sepiaBorder } from '../core/mapInk';
import { keyLabel } from '../core/controls';
import { formatMoney } from '../../sim/money';
import { button } from '../components/widgets';
import type { PanelCtx, UiPanel } from '../app/panel';
import { PLACE, SERIF, drawLand, nearestPlace } from './atlas';
import { registerPanel } from './extRegistry';

/** The four sides: their ink on the map, their fill on a mark, their name in the key. */
export const SIDES: Record<Side, { rgb: [number, number, number]; fill: string; word: string; one: string }> = {
  own: { rgb: [214, 158, 28], fill: '#e0ac2b', word: 'Yours', one: 'yours' },
  ally: { rgb: [38, 78, 176], fill: '#3f6fc0', word: 'Allies', one: 'an ally' },
  neutral: { rgb: [120, 108, 84], fill: '#cdbf9c', word: 'Neutral', one: 'neutral' },
  foe: { rgb: [178, 38, 24], fill: '#c23a28', word: 'Enemies', one: 'an enemy' },
};
const ORDER: readonly Side[] = ['own', 'ally', 'neutral', 'foe'];
const ZOOM = 1.25;
/** Cells along the side of the wash of colour, and how far from a place its side still colours the ground (m). */
const WASH = 420, REACH = 1400;
type Tab = 'hosts' | 'powers' | 'word';

const heroOf = (ctx: PanelCtx): HeroRuntime | undefined => ctx.sim.services.hero as HeroRuntime | undefined;
const daysWord = (d: number): string => (d < 1 ? `${Math.max(1, Math.round(d * 24))} hours` : `${Math.round(d * 10) / 10} days`);
const men = (n: number): string => `${n} ${n === 1 ? 'man' : 'men'}`;

registerPanel('warmap', (ctx) => warmapPanel(ctx));

function warmapPanel(ctx: PanelCtx): UiPanel {
  const sim = ctx.sim, world = sim.world, nav = ctx.nav, cmd = heroOf(ctx)?.command;
  const canvas = h<HTMLCanvasElement>('canvas.mu-atlas-canvas');
  const sub = h('span.mu-atlas-sub');
  const legend = h('div.mu-war-legend');
  const card = h('div.mu-atlas-card.mu-war-card.mu-hide');
  const note = h('div.mu-war-note.mu-hide', { role: 'status' });
  const stage = h('div.mu-atlas-stage', null, canvas, legend, note, card);
  const tabs = h('div.mu-war-tabs', { role: 'tablist' });
  const list = h('div.mu-war-list');
  const side = h('aside.mu-war-side', null, tabs, list);
  let tab: Tab = 'hosts';
  let v: CommandView | null = null;
  let chosen = 0, place = -1;
  let dirty = true, nextLook = 0, listKey = '', cardKey = '', noteUntil = 0, washKey = '';
  let wash: HTMLCanvasElement | null = null;
  const view = { cx: nav.x, cz: nav.z, mpp: 8 };
  let cw = 0, ch = 0, g: CanvasRenderingContext2D | null = null;
  const sideAt = new Map<number, Side>();

  const clamp = (): void => {
    view.mpp = Math.max(1.5, Math.min((world.size * 1.08) / Math.max(200, Math.min(cw, ch)), view.mpp));
    view.cx = Math.max(0, Math.min(world.size, view.cx)); view.cz = Math.max(0, Math.min(world.size, view.cz));
  };
  const fit = (pts: ReadonlyArray<{ x: number; z: number }>, pad: number): void => {
    if (!pts.length) return;
    const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z), x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad;
    view.cx = (x0 + x1) / 2; view.cz = (z0 + z1) / 2;
    view.mpp = Math.max((x1 - x0) / Math.max(1, cw), (z1 - z0) / Math.max(1, ch));
    clamp(); dirty = true;
  };
  /** His own country, his hosts and those that threaten it: what he has to look at. */
  const theWar = (): void => {
    const home = world.settlements[heroOf(ctx)?.save()?.home ?? -1] ?? world.nearestSettlement(nav.x, nav.z);
    fit([home, ...(v?.hosts ?? []), ...(v?.hosts ?? []).flatMap((q) => (world.settlements[q.sid] ? [world.settlements[q.sid]] : [])), ...(v?.threats ?? []).map((t) => world.settlements[t.sid]).filter((s) => Math.hypot(s.x - home.x, s.z - home.z) < 5000)], 2600);
  };
  const say = (text: string, good: boolean): void => {
    note.textContent = text; note.classList.remove('mu-hide'); note.classList.toggle('bad', !good);
    noteUntil = performance.now() + 5200;
  };

  // ---- what is asked of the hosts ----
  const did = (r: { ok: boolean; reason?: string; message?: string } | undefined): boolean => {
    if (r && (r.message || r.reason)) say(r.ok ? r.message ?? '' : r.reason ?? 'Not now.', r.ok);
    look(true);
    return !!r?.ok;
  };
  const callOut = (key: string): void => {
    const was = new Set((v?.hosts ?? []).map((q) => q.id));
    if (!did(cmd?.muster(key))) return;
    const now = v?.hosts.find((q) => !was.has(q.id));
    if (now) choose(now.id);
  };
  const send = (kind: OrderKind, sid: number): void => { if (did(cmd?.send(chosen, kind, sid)) && kind !== 'home') { place = -1; renderCard(); } };
  const ride = (id: number): void => { const r = cmd?.ride(id); if (r?.ok) ctx.close(); else did(r); };
  const waitForWord = (): void => {
    const had = v?.word[0];
    const r = sim.dispatch({ type: 'waitUntil', until: { label: 'Waiting for word', maxDays: 2, test: () => { const w = heroOf(ctx)?.save()?.marshal?.word[0]; return !!w && (w.day !== had?.day || w.text !== had?.text); } } }) as { ok: boolean; reason?: string };
    if (r.ok) ctx.close(); else say(r.reason ?? 'Not now.', false);
  };
  const choose = (id: number): void => { chosen = id; listKey = ''; cardKey = ''; dirty = true; renderList(); renderCard(); };

  // ---- the side of the page ----
  const headed = (text: string, tail?: string): HTMLElement => h('h3.mu-war-h', null, text, tail ? h('span', null, tail) : null);
  function hostRow(q: HostView): HTMLElement {
    const on = q.id === chosen;
    const row = h('button.mu-war-host', { type: 'button', class: on ? 'on' : '', 'aria-pressed': on ? 'true' : 'false' },
      h('span.mu-war-pennant', null, String(q.men)),
      h('span.mu-war-host-main', null, h('b', null, q.name), h('span', null, `${q.doing}${q.days > 0 && q.kind !== 'wait' ? `, ${daysWord(q.days)} to go` : ''}`),
        on ? h('span.mu-dim', null, `Under ${q.captain}. ${q.sent > q.men ? `${q.sent - q.men} lost. ` : ''}${q.kind === 'home' ? '' : `${q.left} ${q.left === 1 ? 'day' : 'days'} before they go home.`}`) : null));
    row.addEventListener('click', () => { choose(q.id); view.cx = q.x; view.cz = q.z; clamp(); });
    if (!on) return row;
    return h('div.mu-war-hostbox', null, row,
      q.kind === 'wait' && !q.fighting ? h('p.mu-war-tip', null, 'Now click a place on the map.') : null,
      h('div.mu-row.mu-wrap', { style: { gap: '6px' } },
        q.kind !== 'wait' && q.kind !== 'guard' && q.kind !== 'home' ? button('Ride with them', { size: 'small', icon: 'horse', variant: 'primary', disabled: !!q.canRide, tip: q.canRide ?? 'You go at the head of them, and fight it yourself', onClick: () => ride(q.id) }) : null,
        q.kind !== 'home' ? button('Send them home', { size: 'small', icon: 'home', disabled: q.fighting || q.riding || !!v?.held, onClick: () => send('home', -1) }) : null));
  }
  function renderList(): void {
    if (!v) return;
    const key = JSON.stringify([tab, chosen, v.open, v.held, v.hosts.map((q) => [q.id, q.men, q.doing, q.days, q.left, q.canRide]), v.sources.map((s) => [s.key, s.why, s.men]), v.threats, v.word.length, v.word[0]?.day, v.powers.length, tab === 'word' ? Math.floor(sim.absDay * 24) : 0, v.powers.filter((p) => p.side === 'foe').length]);
    if (key === listKey) return;
    listKey = key;
    replace(tabs, ...([['hosts', 'Hosts'], ['powers', 'Friends and enemies'], ['word', 'Word']] as const).map(([id, label]) => {
      const b = h('button', { type: 'button', role: 'tab', class: tab === id ? 'on' : '', 'aria-selected': tab === id ? 'true' : 'false' }, label);
      b.addEventListener('click', () => { tab = id; listKey = ''; renderList(); });
      return b;
    }));
    const top = list.scrollTop, out: HTMLElement[] = [];
    if (!v.open) out.push(h('p', null, v.why));
    else if (tab === 'hosts') {
      if (v.held) out.push(h('p.mu-war-warn', null, v.held));
      for (const t of v.threats) {
        const s = world.settlements[t.sid], b = h('button.mu-war-threat', { type: 'button' }, icon('swords', 16), h('span', null, h('b', null, s?.name ?? '?'), ` will be attacked by ${t.by} in ${daysWord(t.days)}. ${t.guarded ? 'Your men are on their way to it, or in it.' : 'A host sent to guard it can hold it.'}`));
        b.addEventListener('click', () => { place = t.sid; if (s) { view.cx = s.x; view.cz = s.z; } clamp(); dirty = true; renderCard(); });
        if (sideAt.get(t.sid) !== 'foe') out.push(b);
      }
      out.push(headed('In the field', `${v.hosts.length} of ${v.max}`));
      if (!v.hosts.length) out.push(h('p.mu-dim', null, 'Nobody yet. Call out one of the hosts below.'));
      out.push(...v.hosts.map(hostRow));
      out.push(headed('Who will come'));
      if (!v.sources.length) out.push(h('p.mu-dim', null, 'Nobody. A lord\'s men come to his sworn man, and a place\'s men to whoever holds it.'));
      for (const s of v.sources) {
        const full = v.hosts.length >= v.max ? 'No captain can mind more hosts. Send one home first.' : null, why = v.held ?? s.why ?? full;
        out.push(h('div.mu-war-source', null, h('div', null, h('b', null, s.name), h('span', null, `${men(s.men)}, ${s.who}`), why && !v.held ? h('span.mu-war-why', null, why) : null),
          button(formatMoney(s.cost), { size: 'small', variant: 'primary', icon: 'flag', disabled: !!why, tip: `Call them out: ${formatMoney(s.cost)} for bread on the road`, onClick: () => callOut(s.key) })));
      }
      if (v.sources.length) out.push(h('p.mu-dim.mu-small', null, 'The price is their bread on the road.'));
    } else if (tab === 'powers') {
      for (const k of ['foe', 'ally', 'own', 'neutral'] as const) {
        const some = v.powers.filter((p) => p.side === k);
        if (!some.length) continue;
        out.push(headed(SIDES[k].word, String(some.length)));
        for (const p of some.slice(0, k === 'neutral' ? 8 : 14)) {
          const b = h('button.mu-war-power', { type: 'button' }, h('i', { style: { background: SIDES[k].fill } }), h('b', null, p.name), h('span', null, `${p.places} ${p.places === 1 ? 'place' : 'places'}`));
          b.addEventListener('click', () => { view.cx = p.x; view.cz = p.z; clamp(); dirty = true; });
          out.push(b);
        }
        if (some.length > (k === 'neutral' ? 8 : 14)) out.push(h('p.mu-dim.mu-small', null, `and ${some.length - (k === 'neutral' ? 8 : 14)} more, farther off`));
      }
    } else {
      if (!v.word.length) out.push(h('p.mu-dim', null, 'Nothing yet.'));
      for (const w of v.word) { const ago = sim.absDay - w.day; out.push(h('p.mu-war-word', { class: w.good ? 'good' : '' }, h('span.mu-dim', null, ago < 0.1 ? 'Just now. ' : ago < 1 ? `${Math.round(ago * 24)} hours ago. ` : `${Math.round(ago)} ${Math.round(ago) === 1 ? 'day' : 'days'} ago. `), w.text)); }
    }
    replace(list, ...out);
    list.scrollTop = top;
  }

  /** The place chosen: whose it is, what stands in it, and what the host chosen may do there. */
  function renderCard(): void {
    const s = place >= 0 ? world.settlements[place] : null;
    const t: TargetCard | null = s && v?.open ? cmd?.card(place, chosen) ?? null : null;
    const key = t ? JSON.stringify([t, chosen]) : '-';
    if (key === cardKey) return;
    cardKey = key;
    card.classList.toggle('mu-hide', !t);
    if (!t || !s) return;
    const host = v?.hosts.find((q) => q.id === chosen), k = SIDES[t.side];
    const block = t.orders.length > 1 && t.orders.every((o) => o.why && o.why === t.orders[0].why) ? t.orders[0].why : null;
    replace(card, h('div.mu-atlas-card-text', null, h('b', null, s.name, h('em.mu-war-side-word', { style: { background: k.fill, color: t.side === 'neutral' || t.side === 'own' ? '#2a1b0f' : '#fff' } }, k.one)),
      h('span', null, `A ${s.kind} of ${t.lord}. About ${men(t.within)} within, ${t.walls}.`),
      host ? h('span.mu-war-odds', null, t.side === 'own' || t.side === 'ally' ? `${daysWord(t.days)} on the road.` : `${daysWord(t.days)} on the road. ${t.odds}.`) : h('span.mu-war-odds', null, v?.hosts.length ? 'Choose a host to send.' : 'Call out a host first, at the right.'),
      block ? h('span.mu-war-why', null, block) : null),
    ...(block ? [] : t.orders.map((o, i) => button(o.label, { variant: i === 0 ? 'primary' : undefined, icon: o.kind === 'storm' ? 'swords' : o.kind === 'siege' ? 'castle' : o.kind === 'raid' ? 'torch' : 'shield', tip: o.why ?? o.hint, disabled: !!o.why, onClick: () => send(o.kind, place) }))),
    button('', { icon: 'cross', class: 'icon', tip: 'Close', onClick: () => { place = -1; dirty = true; renderCard(); } }));
  }

  // ---- the drawing ----
  /** Whose ground it is, cell by cell: the side of the nearest place, fading out into land that is nobody's. */
  function washOf(): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = WASH; cv.height = WASH;
    const c = cv.getContext('2d') as CanvasRenderingContext2D, img = c.createImageData(WASH, WASH), m = world.macro, cell = world.size / WASH;
    const near = new Float32Array(WASH * WASH).fill(Infinity), who = new Int32Array(WASH * WASH).fill(-1), r = Math.ceil(REACH / cell);
    for (const s of world.settlements) {
      const ci = Math.floor(s.x / cell), cj = Math.floor(s.z / cell);
      for (let j = Math.max(0, cj - r); j <= Math.min(WASH - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(WASH - 1, ci + r); i++) {
        const d = Math.hypot((i + 0.5) * cell - s.x, (j + 0.5) * cell - s.z), k = j * WASH + i;
        if (d < REACH && d < near[k]) { near[k] = d; who[k] = s.id; }
      }
    }
    const at = (i: number, j: number): Side | null => { const id = i < 0 || j < 0 || i >= WASH || j >= WASH ? -1 : who[j * WASH + i]; return id < 0 ? null : sideAt.get(id) ?? 'neutral'; };
    for (let j = 0; j < WASH; j++) for (let i = 0; i < WASH; i++) {
      const s = at(i, j);
      if (!s) continue;
      const mi = Math.min(m.res - 1, Math.floor(((i + 0.5) * cell) / m.cell)), mj = Math.min(m.res - 1, Math.floor(((j + 0.5) * cell) / m.cell));
      if (m.water[mj * m.res + mi]) continue;
      const edge = [at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)].some((q) => q !== s && q !== null), rgb = SIDES[s].rgb, o = (j * WASH + i) * 4;
      const fade = Math.min(1, (REACH - near[j * WASH + i]) / 500);
      img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2];
      img.data[o + 3] = Math.round((s === 'neutral' ? (edge ? 40 : 0) : edge ? 190 : 88) * fade);
    }
    c.putImageData(img, 0, 0);
    return cv;
  }

  const ink = (s: Side, a = 1): string => `rgba(${SIDES[s].rgb.join(', ')}, ${a})`;
  function arrow(c: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, s: Side, strong: boolean): void {
    const l = Math.hypot(bx - ax, by - ay);
    if (l < 26) return;
    const ux = (bx - ax) / l, uy = (by - ay) / l, ex = bx - ux * 13, ey = by - uy * 13, mx = (ax + ex) / 2 - uy * l * 0.09, my = (ay + ey) / 2 + ux * l * 0.09;
    c.beginPath(); c.moveTo(ax, ay); c.quadraticCurveTo(mx, my, ex, ey);
    c.strokeStyle = 'rgba(250, 242, 220, 0.8)'; c.lineWidth = strong ? 6 : 4; c.setLineDash([]); c.stroke();
    c.strokeStyle = ink(s); c.lineWidth = strong ? 3.2 : 2; c.setLineDash([9, 6]); c.stroke(); c.setLineDash([]);
    const a = Math.atan2(ey - my, ex - mx), r = strong ? 11 : 8;
    c.beginPath(); c.moveTo(ex + Math.cos(a) * r, ey + Math.sin(a) * r); c.lineTo(ex + Math.cos(a + 2.4) * r, ey + Math.sin(a + 2.4) * r); c.lineTo(ex + Math.cos(a - 2.4) * r, ey + Math.sin(a - 2.4) * r); c.closePath();
    c.fillStyle = ink(s); c.fill();
  }
  /** A host: a pole with a swallow-tailed pennant of its side, and how many march under it. */
  function pennant(c: CanvasRenderingContext2D, x: number, y: number, s: Side, n: number, on: boolean, fighting: boolean): void {
    c.save(); c.translate(x, y);
    if (on) { c.beginPath(); c.arc(0, 0, 12, 0, Math.PI * 2); c.strokeStyle = '#2a1b0f'; c.lineWidth = 3.6; c.stroke(); c.strokeStyle = '#ffe39a'; c.lineWidth = 2; c.stroke(); }
    c.beginPath(); c.ellipse(0, 0, 5, 2.6, 0, 0, Math.PI * 2); c.fillStyle = '#2a1b0f'; c.fill();
    c.strokeStyle = '#2a1b0f'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -34); c.stroke();
    c.font = `700 13px ${SERIF}`;
    const w = c.measureText(String(n)).width + 20;
    c.beginPath(); c.moveTo(0, -34); c.lineTo(w, -34); c.lineTo(w - 7, -25); c.lineTo(w, -16); c.lineTo(0, -16); c.closePath();
    c.fillStyle = SIDES[s].fill; c.fill(); c.lineWidth = 1.6; c.stroke();
    c.fillStyle = s === 'own' || s === 'neutral' ? '#2a1b0f' : '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(String(n), 6, -24.5);
    if (fighting) crossedSwords(c, w / 2, -44, 8, 'foe');
    c.restore();
  }

  function draw(): void {
    if (!g || cw < 2 || !v) return;
    const c = g, mpp = view.mpp, sx = (x: number): number => cw / 2 + (x - view.cx) / mpp, sy = (z: number): number => ch / 2 + (z - view.cz) / mpp;
    drawLand(c, world, { cx: view.cx, cz: view.cz, mpp, w: cw, h: ch });
    const wk = v.places.map((p) => p.side[0]).join('');
    if (!wash || wk !== washKey) { wash = washOf(); washKey = wk; }
    c.imageSmoothingEnabled = true;
    c.drawImage(wash, sx(0), sy(0), world.size / mpp, world.size / mpp);
    // the places, the small ones first; then their names, the great ones first
    const seen = world.settlements.filter((s) => { const x = sx(s.x), y = sy(s.z); return x > -30 && y > -30 && x < cw + 30 && y < ch + 30; }).sort((a, b) => PLACE[b.kind].rank - PLACE[a.kind].rank);
    const taken: Array<[number, number, number, number]> = [];
    const free = (x: number, y: number, w: number, hh: number): boolean => { if (taken.some(([a, b, cc, d]) => x < a + cc && a < x + w && y < b + d && b < y + hh)) return false; taken.push([x, y, w, hh]); return true; };
    for (const q of [...v.hosts, ...v.others]) taken.push([sx(q.x) - 6, sy(q.z) - 36, 52, 42]);
    for (const s of seen) {
      const k = sideAt.get(s.id) ?? 'neutral', x = sx(s.x), y = sy(s.z), r = PLACE[s.kind].r * 1.35;
      if (k === 'neutral' && mpp > PLACE[s.kind].upTo * 1.6) continue;
      if (s.id === place) { c.beginPath(); c.arc(x, y, r + 8, 0, Math.PI * 2); c.strokeStyle = '#2a1b0f'; c.lineWidth = 4; c.stroke(); c.strokeStyle = '#ffe39a'; c.lineWidth = 2.2; c.stroke(); }
      placeGlyph(c, s.kind, x, y, r, SIDES[k].fill);
      if (k === 'foe') crossedSwords(c, x + r + 5, y - r - 2, 5.5, 'foe');
      taken.push([x - r, y - r, r * 2, r * 2]);
    }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const s of [...seen].reverse().sort((a, b) => Number(b.id === place) - Number(a.id === place))) {
      const p = PLACE[s.kind], k = sideAt.get(s.id) ?? 'neutral';
      if (mpp > p.upTo && s.id !== place) continue;
      c.font = `${p.rank < 3 ? 700 : 600} ${p.font}px ${SERIF}`;
      const w = c.measureText(s.name).width, x = sx(s.x), y = sy(s.z) + p.r * 1.35 + 9;
      if (!free(x - w / 2 - 2, y - 7, w + 4, 14) && s.id !== place) continue;
      c.lineWidth = 3.4; c.strokeStyle = 'rgba(250, 242, 220, 0.9)'; c.strokeText(s.name, x, y);
      c.fillStyle = k === 'foe' ? '#7c160c' : k === 'ally' ? '#163e6e' : k === 'own' ? '#6b4300' : '#2a1b0f'; c.fillText(s.name, x, y);
    }
    // who means to come against what
    for (const t of v.threats) { const s = world.settlements[t.sid]; if (s && sideAt.get(t.sid) !== 'foe') { c.beginPath(); c.arc(sx(s.x), sy(s.z), 17, 0, Math.PI * 2); c.strokeStyle = ink('foe'); c.lineWidth = 2.4; c.setLineDash([5, 4]); c.stroke(); c.setLineDash([]); crossedSwords(c, sx(s.x), sy(s.z) - 27, 8, 'foe'); } }
    for (const o of v.others) if (o.tx !== undefined && o.tz !== undefined) arrow(c, sx(o.x), sy(o.z), sx(o.tx), sy(o.tz), o.side, false);
    for (const q of v.hosts) if (q.tx !== undefined && q.tz !== undefined) arrow(c, sx(q.x), sy(q.z), sx(q.tx), sy(q.tz), 'own', true);
    // (where the chosen host would go)
    const host = v.hosts.find((q) => q.id === chosen), to = place >= 0 ? world.settlements[place] : null;
    if (host && to && host.sid !== place) { c.beginPath(); c.moveTo(sx(host.x), sy(host.z)); c.lineTo(sx(to.x), sy(to.z)); c.strokeStyle = 'rgba(42, 27, 15, 0.7)'; c.lineWidth = 1.6; c.setLineDash([3, 5]); c.stroke(); c.setLineDash([]); }
    for (const o of v.others) pennant(c, sx(o.x), sy(o.z), o.side, o.men, false, o.doing.startsWith('fighting'));
    for (const q of v.hosts) pennant(c, sx(q.x), sy(q.z), 'own', q.men, q.id === chosen, q.fighting);
    // himself
    const ux = sx(nav.x), uy = sy(nav.z);
    c.save(); c.translate(ux, uy); c.rotate(Math.PI - nav.bodyYaw);
    c.fillStyle = '#fff6dc'; c.strokeStyle = '#2a1b0f'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(0, -9); c.lineTo(6.4, 7); c.lineTo(0, 3.6); c.lineTo(-6.4, 7); c.closePath(); c.fill(); c.stroke(); c.restore();
    compassRose(c, 58, 66, 26);
    sepiaBorder(c, cw, ch, 10);
    c.textBaseline = 'alphabetic';
  }

  function look(now = false): void {
    v = cmd?.view() ?? null;
    if (!v) { ctx.close(); return; }
    sideAt.clear();
    for (const p of v.places) sideAt.set(p.sid, p.side);
    if (!v.hosts.some((q) => q.id === chosen)) chosen = v.hosts[0]?.id ?? 0;
    const t = `${v.rank}${v.hosts.length ? `, with ${men(v.hosts.reduce((n, q) => n + q.men, 0))} in the field` : ''}`;
    if (sub.textContent !== t) sub.textContent = t;
    const n = (k: Side): number => v!.places.filter((p) => p.side === k).length;
    replace(legend, ...ORDER.map((k) => h('span', null, h('i', { style: { background: SIDES[k].fill } }), SIDES[k].word, h('b', null, String(n(k))))));
    dirty = true;
    renderList(); renderCard();
    if (now) draw();
  }

  // ---- the mouse ----
  let drag: { x: number; y: number; cx: number; cz: number } | null = null;
  const local = (e: MouseEvent): { x: number; y: number } => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (cw / Math.max(1, r.width)), y: (e.clientY - r.top) * (ch / Math.max(1, r.height)) }; };
  const zoom = (f: number, px = cw / 2, py = ch / 2): void => {
    const wx = view.cx + (px - cw / 2) * view.mpp, wz = view.cz + (py - ch / 2) * view.mpp;
    view.mpp *= f; clamp();
    view.cx = wx - (px - cw / 2) * view.mpp; view.cz = wz - (py - ch / 2) * view.mpp;
    clamp(); dirty = true;
  };
  const pick = (px: number, py: number): void => {
    // a pennant of his before the place under it
    const host = v?.hosts.find((q) => { const x = (q.x - view.cx) / view.mpp + cw / 2, y = (q.z - view.cz) / view.mpp + ch / 2; return px > x - 7 && px < x + 44 && py > y - 36 && py < y - 14; });
    if (host) { choose(host.id); return; }
    const s = nearestPlace(world, view.cx + (px - cw / 2) * view.mpp, view.cz + (py - ch / 2) * view.mpp, 18 * view.mpp);
    place = s ? s.id : -1; dirty = true; renderCard();
  };
  canvas.addEventListener('mousedown', (e) => { if (e.button !== 0) return; const p = local(e); drag = { ...p, cx: view.cx, cz: view.cz }; canvas.classList.add('drag'); e.preventDefault(); });
  const onMove = (e: MouseEvent): void => { if (!drag) return; const p = local(e); view.cx = drag.cx - (p.x - drag.x) * view.mpp; view.cz = drag.cz - (p.y - drag.y) * view.mpp; clamp(); dirty = true; };
  const onUp = (e: MouseEvent): void => { const d = drag; drag = null; canvas.classList.remove('drag'); if (!d || e.button !== 0) return; const p = local(e); if (Math.hypot(p.x - d.x, p.y - d.y) <= 4) pick(p.x, p.y); };
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); e.stopPropagation();
    const p = local(e), d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    zoom(Math.pow(ZOOM, Math.max(-4, Math.min(4, d / 100))), p.x, p.y);
  }, { passive: false });
  const size = (): void => {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(1, Math.round(r.width)); ch = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    g = canvas.getContext('2d'); g?.setTransform(dpr, 0, 0, dpr, 0, 0);
    clamp(); dirty = true;
  };
  window.addEventListener('resize', size);

  const el = h('div.mu-atlas.mu-war', { role: 'dialog', 'aria-label': 'The war map' },
    h('div.mu-atlas-bar', null, h('span.mu-atlas-title', null, 'The war map'), sub, h('span.mu-grow'),
      button('Wait for word', { size: 'small', icon: 'hourglass', tip: 'The hours pass until a rider comes', onClick: waitForWord }),
      button('The war', { size: 'small', icon: 'pin', tip: 'Your country and your hosts', onClick: theWar }),
      button('All the lands', { size: 'small', icon: 'map', onClick: () => fit([{ x: 0, z: 0 }, { x: world.size, z: world.size }], 0) }),
      button('Your own men', { size: 'small', icon: 'shield', tip: 'Those who follow you on the road', onClick: () => { ctx.close(); ctx.open({ panel: 'ext', name: 'hero', data: { tab: 'men' } }); } }),
      button('Close', { size: 'small', icon: 'cross', tip: `Close (${keyLabel('KeyC')} or Esc)`, onClick: () => ctx.close() })),
    h('div.mu-war-body', null, stage, side));

  return {
    id: 'warmap', captures: true, pauses: 'never', escape: 'close', hidesHud: true, el,
    mount() { size(); look(); theWar(); },
    tick(now) {
      if (now >= nextLook) { nextLook = now + 0.7; look(); }
      if (noteUntil && performance.now() > noteUntil) { noteUntil = 0; note.classList.add('mu-hide'); }
      if (dirty) { dirty = false; draw(); }
    },
    key(intent) {
      if (intent.type !== 'arrow') return false;
      const step = 120 * view.mpp;
      if (intent.dir === 'left') view.cx -= step; else if (intent.dir === 'right') view.cx += step; else if (intent.dir === 'up') view.cz -= step; else view.cz += step;
      clamp(); dirty = true;
      return true;
    },
    onEscape() { if (place < 0) return false; place = -1; dirty = true; renderCard(); return true; },
    dispose() { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); window.removeEventListener('resize', size); },
  };
}
