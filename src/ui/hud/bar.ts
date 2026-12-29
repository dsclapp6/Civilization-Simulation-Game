// The quick bar (docs/HERO.md §Quick bar): six places at the foot of the screen under 1 to 6, always there. What lies in them is chosen
// under Gear; a place nobody has filled holds the most useful thing for it. What is in a place and what using it does: src/sim/hero/quick.ts.
import type { QuickItem } from '../../sim/hero/quick';
import { h } from '../core/dom';
import { registerHotkey, registerHudPart, type HudPart, type HudPartCtx } from '../core/extHud';
import { picked, tellPut } from '../core/barPick';
import { icon } from '../core/icons';

export const BAR_SLOTS = 6;

const CSS = `
.mu-qbar { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); display: flex; gap: 5px; pointer-events: auto; }
.mu-qbar.mu-hide { display: none; }
.mu-qbar-it { position: relative; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 5px; border: 1px solid rgba(140, 107, 54, 0.85); background: rgba(20, 13, 6, 0.72); color: #f6e7be; padding: 0; cursor: pointer; font: inherit; }
.mu-qbar-it:hover { border-color: var(--gold-hi); }
.mu-qbar-it.on { background: rgba(140, 104, 28, 0.8); border-color: rgba(242, 210, 122, 0.9); }
.mu-qbar .mu-qbar-it { color: #f6e7be; }
.mu-qbar .mu-qbar-it.no { color: rgba(246, 231, 190, 0.42); }
.mu-qbar-it.did { box-shadow: 0 0 0 2px var(--gold-hi); }
.mu-qbar-it .k { position: absolute; left: 4px; top: 2px; font-size: 10px; font-weight: 700; opacity: 0.8; }
.mu-qbar-it .n { position: absolute; right: 4px; bottom: 1px; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; }
.mu-qbar-it .w { position: absolute; inset: auto 0 0 0; background: rgba(0, 0, 0, 0.55); pointer-events: none; }
.mu-qbar-it.empty { opacity: 0.45; }
.mu-hud.has-bar .mu-hud-prompt { bottom: 70px; }
.mu-hud.has-bar .mu-hud-action, .mu-hud.has-bar .mu-mini { bottom: 124px; }
.mu-hud.has-bar .mu-hud-gains { bottom: 176px; }
.mu-hud.has-bar .mu-hud-drawn { bottom: 206px; }
`;
let styled = false;
function ensureStyle(): void {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const el = document.createElement('style');
  el.id = 'mu-qbar-css';
  el.textContent = CSS;
  document.head.appendChild(el);
}

const bus: { use: ((n: number) => boolean) | null } = { use: null };

export class BarHud implements HudPart {
  readonly el = h('div.mu-qbar.mu-hide', { role: 'toolbar', 'aria-label': 'Quick bar' });
  private key = '';
  private at = -1;
  private items: ReadonlyArray<QuickItem | null> = [];
  private did = -1;
  private didAt = 0;

  constructor(private readonly ctx: HudPartCtx) {
    ensureStyle();
    bus.use = (n) => this.use(n);
  }

  private hero() { return this.ctx.game()?.sim.services.hero; }

  private use(n: number): boolean {
    const hero = this.hero();
    if (!hero?.active() || !hero.bar) return false;
    // with the pointer on something in the bag the number is given to that thing
    const p = picked();
    if (p) {
      if (!p.id) { this.ctx.say('info', `There is nothing to do with ${p.label} at a touch.`); return true; }
      if (hero.setBar?.(n - 1, p.id).ok) { this.ctx.say('info', `${p.label} is on ${n}.`); this.key = ''; tellPut(n); }
      return true;
    }
    const it = hero.bar()[n - 1];
    if (!it) { this.ctx.say('info', 'Nothing there: open your bag (U), point at a thing and press the number.'); return true; }
    if (it.why) { this.ctx.say('info', `${it.why}.`); return true; }
    const r = hero.useQuick?.(it.id);
    if (r && !r.ok) this.ctx.say('warn', `${r.reason ?? 'Not now'}.`);
    else { this.did = n - 1; this.didAt = this.at; if (r?.message) this.ctx.say('info', r.message); }
    this.key = '';
    return true;
  }

  update(now: number): void {
    const hero = this.hero();
    const on = !!hero?.active() && !!hero.bar;
    this.el.classList.toggle('mu-hide', !on);
    this.el.closest('.mu-hud')?.classList.toggle('has-bar', on);
    if (!on) { this.key = ''; return; }
    if (this.key && now - this.at < 0.25) return;
    this.at = now;
    if (this.did >= 0 && now - this.didAt > 0.5) { this.did = -1; }
    this.items = hero!.bar!();
    const key = this.items.map((i) => (i ? `${i.id}${i.on ? '*' : ''}${i.n ?? ''}${i.why ?? ''}` : '-')).join('|') + this.did;
    if (key === this.key) return;
    this.key = key;
    this.el.replaceChildren(...this.items.map((i, k) => {
      const b = h<HTMLButtonElement>('button.mu-qbar-it', { type: 'button', class: `${!i ? 'empty' : i.on ? 'on' : i.why ? 'no' : ''}${this.did === k ? ' did' : ''}`,
        'aria-label': i ? i.label : 'Empty', tip: i ? `${i.label}${i.why ? `: ${i.why.toLowerCase()}` : i.note ? `: ${i.note}` : ''}` : 'Empty: in your bag (U), point at a thing and press this number' },
        h('span.k', null, String(k + 1)), i ? icon(i.icon, 22) : null, i?.n !== undefined ? h('span.n', null, String(i.n)) : null);
      b.addEventListener('click', () => { this.use(k + 1); });
      return b;
    }));
  }
}

registerHudPart('bar', (ctx) => new BarHud(ctx));
for (let n = 1; n <= BAR_SLOTS; n++) registerHotkey(`Digit${n}`, () => !!bus.use?.(n));
