// The saddlebags (docs/HERO.md §Saddlebags): B beside the horse, off her back. What he carries on the left, what she carries on the right;
// a click sends a thing across. Changes nothing but through sim/wilds/packs.ts.
import type { PackRow } from '../../sim/wilds/packs';
import { h } from '../core/dom';
import { weightText } from '../core/format';
import { icon } from '../core/icons';
import { bar, button } from '../components/widgets';
import { createWindow } from '../components/window';
import { every, panelOf } from './base';
import { registerPanel } from './extRegistry';

const slower = (k: number): string => (k > 0.985 ? 'no slower for it' : `${Math.round((1 - k) * 100)}% slower for it`);

registerPanel('saddle', (ctx) => {
  const win = createWindow({ title: 'Saddlebags', subtitle: 'Click a thing to send it across', icon: 'horse', size: 'md', onClose: () => ctx.close() });
  const packs = ctx.sim.services.wilds?.packs;
  const note = h('p.mu-bad.mu-small.mu-bold');
  const cols = h('div.mu-saddle');
  win.body.append(cols, note);
  let shown = '';

  const act = (r: { ok: boolean; reason?: string } | undefined): void => { note.textContent = r && !r.ok ? r.reason ?? 'Not now.' : ''; shown = ''; draw(); };
  const line = (r: PackRow, to: 'horse' | 'man'): HTMLElement => {
    const one = h('button.mu-saddle-row', { type: 'button', class: r.rarity ?? '', 'aria-label': `${r.name}: ${to === 'horse' ? 'put it on the horse' : 'take it back'}` },
      icon(r.gear ? 'armour' : 'bag', 16), h('span.mu-saddle-name', null, r.name, r.n > 1 ? h('b.mu-num', null, ` ×${r.n}`) : null),
      h('span.mu-dim.mu-small.mu-num', null, weightText(r.kg * r.n)), icon(to === 'horse' ? 'chev_right' : 'chev_left', 14));
    one.addEventListener('click', () => act(packs?.move?.(r.id, to, 1)));
    if (r.n < 2) return one;
    return h('div.mu-saddle-many', null, one, button('All', { size: 'small', variant: 'ghost', onClick: () => act(packs?.move?.(r.id, to, r.n)) }));
  };
  const draw = (): void => {
    const why = packs?.shut?.() ?? null;
    if (why || !packs?.view) { ctx.close(); return; }
    const v = packs.view();
    const key = JSON.stringify([v.mine, v.hers, Math.round(v.kgMine * 10)]);
    if (key === shown) return;
    shown = key;
    const side = (title: string, rows: PackRow[], kg: number, cap: number, pace: number, to: 'horse' | 'man', all: string, none: string): HTMLElement => {
      const full = bar(kg > cap ? 'vermilion' : kg > cap * 0.7 ? 'gold' : 'green', Math.min(1, kg / Math.max(1, cap)));
      return h('section.mu-saddle-side', null,
        h('div.mu-row.mu-between', null, h('h3', null, title), h('span.mu-num', null, `${weightText(kg)} of ${weightText(cap)}`)), full.el,
        h('div.mu-dim.mu-small', null, slower(pace)),
        h('div.mu-saddle-list', null, ...(rows.length ? rows.map((r) => line(r, to)) : [h('p.mu-dim.mu-small', null, none)])),
        button(all, { size: 'small', disabled: !rows.length, onClick: () => act(packs.shift?.(to)) }));
    };
    const at = [...cols.querySelectorAll('.mu-saddle-list')].map((e) => e.scrollTop);
    cols.replaceChildren(
      side('On you', v.mine, v.kgMine, v.capMine, v.paceMine, 'horse', 'Put the heavy things on her', 'Nothing but what you wear.'),
      side('On your horse', v.hers, v.kgHers, v.capHers, v.paceHers, 'man', 'Take it all back', 'Nothing yet.'));
    cols.querySelectorAll('.mu-saddle-list').forEach((e, i) => { e.scrollTop = at[i] ?? 0; });
  };
  draw();
  return panelOf({ id: 'saddle', backdropCloses: ctx }, win.el, { tick: every(0.5, draw) });
});
