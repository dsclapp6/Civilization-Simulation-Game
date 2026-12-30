// The quick menu (Tab in a hero run; docs/HERO.md §Quick menu): weapons, what mends you, food, each under a number. Tab opens it, a
// number (or a click, with the cursor free) uses the thing and closes it, Tab or Esc closes it. The world goes on meanwhile. What is
// in it and what using it does: src/sim/hero/quick.ts.
import type { QuickGroup, QuickItem } from '../../sim/hero/quick';
import { KEYMAP } from '../../player/types';
import { h } from '../core/dom';
import { registerHotkey, registerHudPart, type HudPart, type HudPartCtx } from '../core/extHud';
import { icon } from '../core/icons';
import { keycap } from '../components/widgets';

const CSS = `
.mu-quick { position: absolute; left: 50%; bottom: 132px; transform: translateX(-50%); display: flex; gap: 14px; padding: 9px 12px 10px; border-radius: 6px; pointer-events: auto; z-index: 30;
  background: rgba(20, 13, 6, 0.93); border: 1px solid #8c6b36; color: #f6e7be; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.55); }
.mu-quick.mu-hide { display: none; }
.mu-quick-col { min-width: 168px; max-width: 236px; }
.mu-quick-col h5 { margin: 0 0 5px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; color: var(--gold-hi); }
.mu-quick-it { display: grid; grid-template-columns: 20px 20px 1fr auto; align-items: center; gap: 6px; width: 100%; padding: 4px 6px; margin-bottom: 3px; border: 1px solid transparent; border-radius: 4px;
  background: rgba(246, 231, 190, 0.07); color: inherit; font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; }
.mu-quick-it:hover { border-color: var(--gold-hi); }
.mu-quick-it.on { background: rgba(196, 154, 53, 0.3); border-color: rgba(242, 210, 122, 0.6); }
.mu-quick-it.no { opacity: 0.5; cursor: default; }
.mu-quick-it .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mu-quick-it small { display: block; font-size: 10.5px; opacity: 0.75; overflow: hidden; text-overflow: ellipsis; }
.mu-quick-it .n { font-variant-numeric: tabular-nums; font-weight: 700; }
.mu-quick-none { font-size: 11.5px; font-style: italic; opacity: 0.7; padding: 3px 6px; }
`;
let styled = false;
function ensureStyle(): void {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const el = document.createElement('style');
  el.id = 'mu-quick-css';
  el.textContent = CSS;
  document.head.appendChild(el);
}

const HEADS: ReadonlyArray<readonly [QuickGroup, string, string]> = [['weapon', 'In hand', 'No other weapon'], ['fire', 'Fire', ''], ['heal', 'Wounds', ''], ['food', 'Food', 'Nothing to eat']];

const bus = { open: false, use: null as null | ((n: number) => boolean) };

export class QuickHud implements HudPart {
  readonly el = h('div.mu-quick.mu-hide');
  private key = '';
  private items: readonly QuickItem[] = [];
  private at = -1;

  constructor(private readonly ctx: HudPartCtx) {
    ensureStyle();
    bus.use = (n) => this.use(n);
  }

  private hero() { return this.ctx.game()?.sim.services.hero; }

  private use(n: number): boolean {
    const it = this.items[n - 1];
    if (!it) return true;
    if (it.why) { this.ctx.say('info', `${it.why}.`); return true; }
    const r = this.hero()?.useQuick?.(it.id);
    bus.open = false;
    if (r && !r.ok) this.ctx.say('warn', `${r.reason ?? 'Not now'}.`);
    else if (r?.message) this.ctx.say('info', r.message);
    return true;
  }

  update(now: number): void {
    const hero = this.hero();
    if (bus.open && !hero?.active()) bus.open = false;
    this.el.classList.toggle('mu-hide', !bus.open);
    if (!bus.open) { this.key = ''; this.at = -1; return; }
    if (this.key && now - this.at < 0.2) return;
    this.at = now;
    this.items = hero?.quick?.() ?? [];
    const key = this.items.map((i) => `${i.id}${i.on ? '*' : ''}${i.n ?? ''}${i.note}${i.why ?? ''}`).join('|');
    if (key === this.key) return;
    this.key = key || '-';
    let n = 0;
    this.el.replaceChildren(...HEADS.filter(([g, , none]) => none || g === 'heal' || this.items.some((i) => i.group === g)).map(([g, title, none]) => {
      const list = this.items.filter((i) => i.group === g);
      return h('div.mu-quick-col', null, h('h5', null, title), ...(list.length ? list.map((i) => {
        const at = ++n;
        const b = h<HTMLButtonElement>('button.mu-quick-it', { type: 'button', class: `${i.on ? 'on' : ''}${i.why ? ' no' : ''}`, 'aria-label': i.label },
          keycap(String(at), true), icon(i.icon, 15),
          h('span.t', null, i.label, i.why || i.note ? h('small', null, i.why ?? i.note) : null), h('span.n', null, i.n !== undefined ? String(i.n) : ''));
        b.addEventListener('click', () => { this.use(at); });
        return b;
      }) : [h('div.mu-quick-none', null, none)]));
    }));
  }
}

registerHudPart('quick', (ctx) => new QuickHud(ctx));
registerHotkey(KEYMAP.hero.quick, (_code, _e, ctx) => {
  if (!ctx.game()?.sim.services.hero?.active()) return false;
  bus.open = !bus.open;
  return true;
});
registerHotkey(KEYMAP.hero.tent, (_code, _e, ctx) => {
  const g = ctx.game();
  if (!g?.sim.services.hero?.active()) return false;
  const r = g.sim.services.wilds?.tents?.toggle?.();
  if (!r) return true;
  if (typeof r === 'string') { ctx.say('info', r); return true; }
  const done = g.player.perform(r);
  if (!done.ok && done.message) ctx.say('warn', done.message);
  return true;
});
registerHotkey(KEYMAP.ui.menu, () => { if (!bus.open) return false; bus.open = false; return true; });
for (let n = 1; n <= 9; n++) registerHotkey(`Digit${n}`, () => bus.open && !!bus.use?.(n));
