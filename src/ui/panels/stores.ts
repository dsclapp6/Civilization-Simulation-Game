// The common store of a town (docs/WORKSHOPS.md §The town's stores): what lies in its granary and under its market hall, how long it will last,
// and what is running short. Opened at the granary, the warehouse, the market hall or the tithe barn.
import { h } from '../core/dom';
import type { IconName } from '../core/icons';
import { bar } from '../components/widgets';
import { createWindow } from '../components/window';
import type { PanelCtx, UiPanel } from '../app/panel';
import { every, panelOf } from './base';
import { registerPanel } from './extRegistry';

export function storesPanel(ctx: PanelCtx, sid: number): UiPanel {
  const s = ctx.sim.world.settlements[sid];
  const win = createWindow({ title: 'The common store', subtitle: s?.name ?? '', icon: 'wheat' as IconName, size: 'sm', onClose: () => ctx.close() });
  const body = h('div.mu-col.mu-gap-6');
  win.body.append(body);
  let sig = '';
  const render = (): void => {
    const lines = ctx.eco.supplies?.(sid) ?? [];
    const key = lines.map((l) => `${l.good}${Math.round(l.stock)}`).join();
    if (key === sig) return;
    sig = key;
    const row = (l: typeof lines[number]): HTMLElement => {
      const share = l.target > 0 ? l.stock / l.target : 0;
      const b = bar(share < 0.4 ? 'vermilion' : share < 0.8 ? 'gold' : 'green', Math.min(1, share / 1.2), { thin: true });
      return h('div', { 'data-good': l.good },
        h('div.mu-row.mu-between', null, h('b', null, l.name), h('span.mu-small.mu-ink2', null, `${Math.round(l.stock).toLocaleString('en-GB')} ${l.unit}${l.days ? ` · ${l.days < 1.5 ? 'a day' : `${Math.round(l.days)} days`}` : ''}`)), b.el);
    };
    const short = lines.filter((l) => l.stock < l.target * 0.4);
    body.replaceChildren(
      h('p.mu-small.mu-ink2', null, short.length ? `Running short: ${short.map((l) => l.name.toLowerCase()).join(', ')}.` : 'Nobody here will go hungry this month.'),
      ...lines.map(row));
  };
  render();
  return panelOf({ id: 'stores', group: 'law', captures: true, pauses: 'never', escape: 'close', backdropCloses: ctx }, win.el, { tick: every(1, render) });
}
registerPanel('stores', (ctx, req) => storesPanel(ctx, req.id ?? -1));
