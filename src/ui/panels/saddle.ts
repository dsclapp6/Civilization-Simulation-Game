// The saddlebags and the chest (docs/HERO.md §Saddlebags): B beside the horse, in his tent or at home. What he carries, what she carries, what lies in the chest;
// a click sends a thing across. Changes nothing but through sim/wilds/packs.ts.
import type { PackPlace, PackRow } from '../../sim/wilds/packs';
import { h } from '../core/dom';
import { weightText } from '../core/format';
import { icon } from '../core/icons';
import { bar, button } from '../components/widgets';
import { createWindow } from '../components/window';
import { every, panelOf } from './base';
import { registerPanel } from './extRegistry';

const slower = (k: number): string => (k > 0.985 ? 'no slower for it' : `${Math.round((1 - k) * 100)}% slower for it`);

registerPanel('saddle', (ctx) => {
  const win = createWindow({ title: 'Saddlebags', subtitle: 'Click a thing to move it', icon: 'horse', size: 'lg', onClose: () => ctx.close() });
  const packs = ctx.sim.services.wilds?.packs;
  const note = h('p.mu-bad.mu-small.mu-bold');
  const cols = h('div.mu-saddle');
  win.body.append(cols, note);
  let shown = '';

  const act = (r: { ok: boolean; reason?: string } | undefined): void => { note.textContent = r && !r.ok ? r.reason ?? 'Not now.' : ''; shown = ''; draw(); };
  const NAME: Record<PackPlace, string> = { man: 'take it yourself', horse: 'put it on the horse', chest: 'put it in the chest' };
  const line = (r: PackRow, from: PackPlace, to: PackPlace[]): HTMLElement => {
    const one = h('button.mu-saddle-row', { type: 'button', class: r.rarity ?? '', 'aria-label': `${r.name}: ${NAME[to[0]]}` },
      icon(r.gear ? 'armour' : 'bag', 16), h('span.mu-saddle-name', null, r.name, r.n > 1 ? h('b.mu-num', null, ` ×${r.n}`) : null),
      h('span.mu-dim.mu-small.mu-num', null, weightText(r.kg * r.n)), to.length === 1 ? icon(to[0] === 'horse' ? 'horse' : to[0] === 'chest' ? 'home' : 'bag', 14) : null);
    one.addEventListener('click', () => act(packs?.move?.(r.id, to[0], r.n < 6 && r.n > 1 && r.kg < 0.2 ? r.n : 1, from)));
    const more: HTMLElement[] = [];
    if (to.length > 1) for (const t of to) more.push(button('', { size: 'small', variant: 'ghost', class: 'icon', icon: t === 'horse' ? 'horse' : t === 'chest' ? 'home' : 'bag', tip: `${NAME[t][0].toUpperCase()}${NAME[t].slice(1)}: all of it`, onClick: () => act(packs?.move?.(r.id, t, r.n, from)) }));
    else if (r.n > 1) more.push(button('All', { size: 'small', variant: 'ghost', onClick: () => act(packs?.move?.(r.id, to[0], r.n, from)) }));
    return more.length ? h('div.mu-saddle-many', null, one, ...more) : one;
  };
  const draw = (): void => {
    const why = packs?.shut?.() ?? null;
    if (why || !packs?.view) { ctx.close(); return; }
    const v = packs.view();
    const key = JSON.stringify([v.mine, v.hers, v.chest, v.horse, Math.round(v.kgMine * 10)]);
    if (key === shown) return;
    shown = key;
    win.setTitle?.(v.horse ? (v.chest ? 'Saddlebags and chest' : 'Saddlebags') : 'Your chest');
    const others: PackPlace[] = [...(v.horse ? ['horse' as const] : []), ...(v.chest ? ['chest' as const] : [])];
    const side = (title: string, rows: PackRow[], load: { kg: number; cap: number; pace: number } | null, sub: string, from: PackPlace, to: PackPlace[], all: Array<[string, PackPlace]>, none: string): HTMLElement => {
      const full = load ? bar(load.kg > load.cap ? 'vermilion' : load.kg > load.cap * 0.7 ? 'gold' : 'green', Math.min(1, load.kg / Math.max(1, load.cap))) : null;
      return h('section.mu-saddle-side', null,
        h('div.mu-row.mu-between', null, h('h3', null, title), load ? h('span.mu-num', null, `${weightText(load.kg)} of ${weightText(load.cap)}`) : null), full?.el ?? null,
        h('div.mu-dim.mu-small', null, sub),
        h('div.mu-saddle-list', null, ...(rows.length ? rows.map((r) => line(r, from, to)) : [h('p.mu-dim.mu-small', null, none)])),
        ...all.map(([label, t]) => button(label, { size: 'small', disabled: !rows.length, onClick: () => act(packs.shift?.(t, from)) })));
    };
    const at = [...cols.querySelectorAll('.mu-saddle-list')].map((e) => e.scrollTop);
    cols.classList.toggle('three', others.length > 1);
    cols.replaceChildren(
      side('On you', v.mine, { kg: v.kgMine, cap: v.capMine, pace: v.paceMine }, slower(v.paceMine), 'man', others, others.map((t) => [t === 'horse' ? 'Heavy things on the horse' : 'Heavy things in the chest', t] as [string, PackPlace]), 'Nothing but what you wear.'),
      ...(v.horse ? [side('On your horse', v.hers, { kg: v.kgHers, cap: v.capHers, pace: v.paceHers }, slower(v.paceHers), 'horse', v.chest ? ['man', 'chest'] : ['man'], [['Take it all yourself', 'man'], ...(v.chest ? [['All into the chest', 'chest'] as [string, PackPlace]] : [])], 'Nothing yet.')] : []),
      ...(v.chest ? [side('In your chest', v.chest, null, `${v.chestAt}: the same chest wherever you pitch your tent`, 'chest', v.horse ? ['man', 'horse'] : ['man'], [['Take it all yourself', 'man'], ...(v.horse ? [['All on the horse', 'horse'] as [string, PackPlace]] : [])], 'Nothing yet.')] : []));
    cols.querySelectorAll('.mu-saddle-list').forEach((e, i) => { e.scrollTop = at[i] ?? 0; });
  };
  draw();
  return panelOf({ id: 'saddle', backdropCloses: ctx }, win.el, { tick: every(0.5, draw) });
});
