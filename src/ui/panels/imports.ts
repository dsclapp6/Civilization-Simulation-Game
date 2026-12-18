// "Send for…" (overhaul): goods by cart and folk from afar, paid now, here in a few days; and your people held by others — the
// ransom, the smugglers, and the way to go and get them yourself. `{ panel: 'ext', name: 'imports', data?: { tab } }`.
// Nothing here changes the sim but through `sim.services.imports` and `sim.services.raids`.
import type { FreeOffer, TakenView } from '../../sim/raids/types';
import type { GoodsOffer, PeopleOffer } from '../../sim/imports';
import { formatMoney } from '../../sim/money';
import { goodIcon } from '../builder/landsUi';
import { button, chip, empty, heading, tabs } from '../components/widgets';
import { createWindow } from '../components/window';
import { h } from '../core/dom';
import { icon } from '../core/icons';
import type { PanelCtx, UiPanel } from '../app/panel';
import { panelOf } from './base';
import { registerPanel } from './extRegistry';

export const IMPORTS_PANEL = 'imports';
export type ImportsTab = 'goods' | 'folk' | 'road' | 'captives';

/** "in 3 days", "tomorrow", "today", "overdue". */
export function daysText(at: number, now: number): string {
  const d = at - now;
  if (!Number.isFinite(d)) return 'not for sale';
  if (d < 0) return 'any hour now';
  if (d < 0.5) return 'today';
  if (d < 1.5) return 'tomorrow';
  return `in ${Math.round(d)} days`;
}

/** How a captive row reads its danger: red when the sale is two days off or less. */
export function urgency(v: Pick<TakenView, 'sellDay'>, now: number): 'bad' | 'warn' | '' {
  const d = v.sellDay - now;
  return d <= 2 ? 'bad' : d <= 4 ? 'warn' : '';
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;

export function importsPanel(ctx: PanelCtx, req: { data?: unknown }): UiPanel {
  const sim = ctx.sim;
  const imports = sim.services.imports;
  const raids = sim.services.raids;
  const win = createWindow({ title: 'Send for…', subtitle: 'Goods and folk from afar · your people held by others', icon: 'signpost', size: 'lg', onClose: () => ctx.close() });
  const want = (req.data as { tab?: ImportsTab } | undefined)?.tab;
  let tab: ImportsTab = want ?? ((raids?.taken().length ?? 0) > 0 ? 'captives' : 'goods');
  const content = h('div.mu-scroll.mu-imp', { style: { maxHeight: '62vh' } });
  const note = h('p.mu-small', { style: { minHeight: '1.2em', margin: '6px 0 0' } });
  const purseEl = h('span.mu-small.mu-dim');
  const qty = new Map<string, number>();
  let place = -1;

  const say = (r: { ok: boolean; reason?: string; message?: string }): void => {
    note.textContent = r.ok ? (r.message ?? 'Done.') : (r.reason ?? 'Not now.');
    note.style.color = r.ok ? 'var(--mu-good, #4d7a33)' : 'var(--mu-vermilion, #a8321f)';
    render();
  };

  const purse = (): void => {
    const me = sim.state.persons.get(ctx.playerId());
    if (!me) return;
    const hh = sim.state.households.get(me.household);
    const head = hh && hh.head === me.id;
    purseEl.textContent = `Your purse ${formatMoney(Math.floor(me.money))}${head ? ` · the household's ${formatMoney(Math.floor(hh.purse))}` : ''}`;
  };

  const goodsTab = (): HTMLElement[] => {
    if (!imports) return [empty('There are no carters to send here.')];
    const me = ctx.playerId();
    const rows = imports.goodsOffer(me);
    const out: HTMLElement[] = [h('p.mu-small.mu-ink2', null, 'A carter goes to the markets within reach and buys at the best price he finds; the goods come to your household\'s stores after the days on the road. The price here is a guide: the market decides.')];
    out.push(...rows.map((g: GoodsOffer) => {
      const n = qty.get(g.good) ?? 20;
      const input = h<HTMLInputElement>('input.mu-input.mu-rul-num', { type: 'number', min: '1', step: '5', value: String(n), 'aria-label': `How much ${g.name}` });
      const total = h('span.mu-small.mu-dim', null, `≈ ${formatMoney(Math.ceil(g.price * n))}`);
      input.addEventListener('input', () => { const v = Math.max(1, Math.floor(Number(input.value) || 1)); qty.set(g.good, v); total.textContent = `≈ ${formatMoney(Math.ceil(g.price * v))}`; });
      return h('div.mu-prow', null,
        h('span.mu-prow-ico', null, goodIcon(ctx.eco, g.good, 18)),
        h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, g.name)),
          h('div.mu-prow-sub', null, `about ${formatMoney(Math.max(1, Math.round(g.price)))} a ${g.unit.replace(/s$/, '')}, carriage in${g.stock >= 0 ? ` · ${g.stock} at the market nearby` : ''}`)),
        input, total,
        button('Send for', { size: 'small', icon: 'signpost', onClick: () => say(imports.sendForGoods(me, g.good, qty.get(g.good) ?? n)) }));
    }));
    return out;
  };

  const folkTab = (): HTMLElement[] => {
    if (!imports) return [empty('No one will come from afar.')];
    const me = ctx.playerId();
    const places = imports.places(me);
    if (place < 0 || !places.includes(place)) place = places[0] ?? -1;
    const out: HTMLElement[] = [h('p.mu-small.mu-ink2', null, 'Folk come for a fee and the promise of a home. Settlers and craftsmen set up a household of their own in an empty cottage of the place you hold — build cottages first. A hired hand joins your own household.')];
    if (places.length > 1) {
      const sel = h<HTMLSelectElement>('select.mu-input', { 'aria-label': 'To which place' }, places.map((id) => h('option', { value: String(id), selected: id === place }, ctx.placeName(id))));
      sel.addEventListener('change', () => { place = Number(sel.value); render(); });
      out.push(h('div.mu-row.mu-gap-6', { style: { margin: '6px 0' } }, h('span.mu-small', null, 'To settle at'), sel));
    }
    const offers = imports.peopleOffer(me, place >= 0 ? place : undefined);
    out.push(...offers.map((o: PeopleOffer) => h('div.mu-prow', null,
      h('span.mu-prow-ico', null, icon(o.kind === 'hand' ? 'user' : o.kind === 'settlers' ? 'users' : 'hammer', 18)),
      h('div.mu-prow-main', null,
        h('div.mu-prow-name', null, h('b', null, o.label), ' ', chip(formatMoney(o.cost), 'gold'), ' ', chip(`${o.days} days`, '')),
        h('div.mu-prow-sub', null, o.detail),
        o.ok ? null : h('div.mu-prow-sub', { style: { color: 'var(--mu-vermilion, #a8321f)' } }, o.reason ?? '')),
      button('Send for', { size: 'small', icon: 'signpost', disabled: !o.ok, tip: o.ok ? `${o.heads} ${o.heads === 1 ? 'soul' : 'souls'}, in about ${o.days} days` : o.reason, onClick: () => say(imports.sendForPeople(me, o.id, place >= 0 ? place : undefined)) }))));
    return out;
  };

  const roadTab = (): HTMLElement[] => {
    if (!imports) return [empty('Nothing is on the road.')];
    const now = sim.absDay;
    const list = imports.coming(ctx.playerId());
    if (!list.length) return [empty('Nothing you sent for is on the road. Send for goods or folk, and they show here until they come.', { icon: 'signpost', title: 'The road is empty' })];
    return list.map((a) => h('div.mu-prow', null,
      h('span.mu-prow-ico', null, icon(a.kind === 'goods' ? 'box' : 'users', 18)),
      h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, a.what)), h('div.mu-prow-sub', null, `to ${a.to >= 0 ? ctx.placeName(a.to) : 'you'} · ${daysText(a.arrive, now)}`))));
  };

  const offerLine = (label: string, o: FreeOffer, extra: string): HTMLElement =>
    h('div.mu-prow-sub', null, `${label}: ${o.cost ? formatMoney(o.cost) : 'no silver'}${o.chance < 1 ? `, about ${pct(o.chance)}` : ''}${extra}${o.ok ? '' : ` — ${o.reason ?? 'not now'}`}`);

  const captivesTab = (): HTMLElement[] => {
    if (!raids) return [empty('No one of yours is held.')];
    const me = ctx.playerId();
    const now = sim.absDay;
    const list = raids.taken();
    const out: HTMLElement[] = [h('p.mu-small.mu-ink2', null, 'Raiders sell the folk they carry off to a gaoler in a place nearby, who holds them for ransom and then sells them to slavers. Pay, send smugglers, or go there yourself: bribe the gaoler at his door, or after dark get them out with your own hands (E at the gaol door). Caught at it, you are taken.')];
    if (!list.length) { out.push(empty('None of your people is held by anyone. Keep a watch: bandits carry folk off when they raid.', { icon: 'lock', title: 'No one is held' })); return out; }
    for (const v of list) {
      const ransom = raids.ransomOffer(me, v.person);
      const hire = raids.hireOffer(me, v.person);
      const tone = urgency(v, now);
      out.push(h('div.mu-card.mu-imp-captive', { class: tone, style: { marginTop: '8px', padding: '8px 10px' } },
        h('div.mu-row.mu-gap-6', null, icon('lock', 18), h('b', null, v.name), h('span.mu-grow'),
          Number.isFinite(v.sellDay) ? chip(`sold ${daysText(v.sellDay, now)}`, tone === 'bad' ? 'vermilion' : tone === 'warn' ? 'gold' : '', 'hourglass') : chip('prisoner of war', 'lapis')),
        h('div.mu-prow-sub', null, `${v.kind === 'war' ? `Taken by ${v.band}` : `Carried off by ${v.band} from ${ctx.placeName(v.from)}`} · held in ${v.place} · ${v.guards} on watch${v.alarm > 0.05 ? ', wary' : ''}`),
        offerLine('Ransom', ransom, ''),
        offerLine('Smugglers', hire, v.hired ? ` — they try ${daysText(v.hired.day, now)}` : `, they try in ${hire.days ?? 2} days; caught, the ransom rises`),
        h('div.mu-row.mu-gap-6', { style: { marginTop: '6px' } },
          button(`Pay ${formatMoney(ransom.cost)}`, { size: 'small', icon: 'purse', disabled: !ransom.ok, tip: ransom.ok ? 'They walk home' : ransom.reason, onClick: () => say(raids.payRansom(me, v.person)) }),
          button(`Send smugglers (${formatMoney(hire.cost)})`, { size: 'small', icon: 'dagger', disabled: !hire.ok, tip: hire.ok ? `About ${pct(hire.chance)}` : hire.reason, onClick: () => say(raids.hireSmugglers(me, v.person)) }),
          button('The way there', { size: 'small', icon: 'map', variant: 'ghost', tip: 'Open the journal: the beacon points to the gaol', onClick: () => ctx.open({ panel: 'journal' }) }))));
    }
    return out;
  };

  const tabBar = tabs([
    { id: 'goods', label: 'Goods', icon: 'box', tip: 'Send a carter for goods' },
    { id: 'folk', label: 'Folk', icon: 'users', tip: 'Send for settlers, craftsmen, a hired hand' },
    { id: 'road', label: 'On the road', icon: 'signpost', tip: 'What you sent for, coming' },
    { id: 'captives', label: 'Captives', icon: 'lock', tip: 'Your people held by others' },
  ], tab, (id) => { tab = id as ImportsTab; note.textContent = ''; render(); });

  function render(): void {
    const active = document.activeElement;
    if (active && content.contains(active) && (active as HTMLElement).tagName === 'INPUT') return; // a number being typed is left alone
    purse();
    tabBar.set(tab);
    const rows = tab === 'goods' ? goodsTab() : tab === 'folk' ? folkTab() : tab === 'road' ? roadTab() : captivesTab();
    content.replaceChildren(...rows);
  }

  win.body.append(tabBar.el, heading('', undefined, purseEl), content, note);
  win.showFoot(h('span.mu-dim.mu-small.mu-ital', null, 'Paid now; here in a few days.'), h('div.mu-grow'), button('Close', { onClick: () => ctx.close() }));
  render();
  let sig = '';
  ctx.interval(1000, () => {
    const s = `${imports?.version() ?? 0}|${raids?.version() ?? 0}|${Math.floor(sim.absDay * 24)}`;
    if (s !== sig) { sig = s; render(); }
  });
  return panelOf({ id: IMPORTS_PANEL, pauses: 'menu', backdropCloses: ctx }, win.el, {});
}

registerPanel(IMPORTS_PANEL, (ctx, req) => importsPanel(ctx, req));
