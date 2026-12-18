// Hero pass (docs/HERO.md): the HUD's hero plate in a hero run: level, experience to the next, unspent skill points, and the
// class skills' cooldowns (Q, V). A click opens the Hero page.
import type { HeroRuntime } from '../../sim/hero';
import { bar } from '../components/widgets';
import { h } from '../core/dom';
import { registerHudPart, type HudPart, type HudPartCtx } from '../core/extHud';

function build(ctx: HudPartCtx): HudPart {
  const lvl = h('b');
  const xp = bar('gold', 0, { slim: true });
  const pts = h('span.pts');
  const cd = h('span.cd');
  const el = h('div.mu-hero-plate.mu-hide', { tip: 'Your level and experience (U: the Hero page)', role: 'button', 'aria-label': 'Hero' }, lvl, xp.el, pts, cd);
  el.addEventListener('click', () => ctx.open({ panel: 'ext', name: 'hero' }));
  let last = -1;
  let sig = '';
  return {
    el,
    update(now: number): void {
      if (now - last < 0.25) return;
      last = now;
      const hero = ctx.game()?.sim.services.hero as HeroRuntime | undefined;
      const v = hero?.active() ? hero.view() : null;
      el.classList.toggle('mu-hide', !v);
      if (!v) return;
      const cds = v.abilities.filter((a) => a.ready > 0).map((a) => `${a.key} ${Math.ceil(a.ready)}`).join(' ');
      const s = `${v.level}|${v.xp}|${v.points}|${cds}`;
      if (s === sig) return;
      sig = s;
      lvl.textContent = String(v.level);
      xp.set(v.next ? v.xp / v.next : 1);
      pts.textContent = v.points ? `+${v.points}` : '';
      cd.textContent = cds;
    },
  };
}

registerHudPart('hero', build);
