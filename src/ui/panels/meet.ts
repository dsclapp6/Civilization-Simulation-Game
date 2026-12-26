// A meeting on the road or at a gate (owner's pass, Dec 2026; docs/ROADS.md): highwaymen who want your purse, a warden who wants the levy.
// What is said, and the two or three answers to it — by click or by digit. Opened by sim/wilds with `{ panel: 'ext', name: 'meet' }`; it
// shows whatever question is open (`wilds.meeting()`) and goes when there is none.
import { h } from '../core/dom';
import type { IconName } from '../core/icons';
import { canon } from '../../player/keybinds';
import { keycap } from '../components/widgets';
import { createWindow } from '../components/window';
import type { PanelCtx, UiPanel } from '../app/panel';
import { every, panelOf } from './base';
import { registerPanel } from './extRegistry';
import { ensureLawStyle } from './law';

export function meetPanel(ctx: PanelCtx): UiPanel {
  ensureLawStyle();
  const wilds = ctx.sim.services.wilds;
  const win = createWindow({ title: 'On the road', subtitle: '', icon: 'signpost' as IconName, size: 'sm', onClose: () => refuse() });
  const body = h('div.mu-law');
  win.body.append(body);
  let sig = '';
  let closed = false;
  // a long walk to the map's marker stops to hear it, and goes on when the way is clear again
  const going = ctx.player.hud()?.going;
  const walk = going?.far ? { x: going.x, z: going.z, label: going.label } : null;
  ctx.player.cancelGoTo?.();

  const close = (): void => { if (!closed) { closed = true; ctx.close(); } };
  const answer = (id: string): void => {
    const r = wilds?.answer?.(id);
    if (r?.message) ctx.say(r.ok ? 'info' : 'warn', r.message);
    if (!wilds?.meeting?.()) {
      if (walk && r?.ok && (id === 'pay' || id === 'amends')) ctx.player.goTo?.({ target: { kind: 'ground', x: walk.x, z: walk.z }, ...walk, far: true });
      close();
      return;
    }
    sig = '';
    render();
  };
  /** Esc, or the cross: the answer that gives nothing (walk away from a gate; give a patrol your name; say no to robbers and take what comes). */
  function refuse(): void {
    const m = wilds?.meeting?.();
    const no = m?.options.find((o) => o.id === 'leave') ?? m?.options.find((o) => o.id === 'honest') ?? m?.options.find((o) => o.id === 'no') ?? m?.options.find((o) => o.id === 'fight');
    if (no) answer(no.id);
    close();
  }

  function render(): void {
    const m = wilds?.meeting?.() ?? null;
    if (!m) return;
    const key = JSON.stringify(m);
    if (key === sig) return;
    sig = key;
    win.setTitle(m.title, m.who);
    body.replaceChildren(
      h('blockquote.mu-law-quote', null, m.line),
      h('div.mu-law-choices', null, m.options.map((o, i) => {
        const row = h<HTMLButtonElement>('button.mu-law-choice', { class: o.tone ?? '', type: 'button', disabled: !o.enabled, 'data-choice': o.id },
          keycap(String(i + 1)), h('b', null, o.label), h('span'),
          o.detail ? h('span.mu-law-detail', null, o.detail) : null,
          !o.enabled && o.reason ? h('span.mu-law-why', null, o.reason) : null);
        row.addEventListener('click', () => { if (o.enabled) answer(o.id); });
        return row;
      })));
  }

  // a movement key, pressed fresh, is an answer to robbers: he is off (the key held down carries him on when the card has gone)
  const onKey = (e: KeyboardEvent): void => {
    if (closed || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !/^Key[WASD]$/.test(canon(e.code))) return;
    if (wilds?.meeting?.()?.options.some((o) => o.id === 'ride' && o.enabled)) answer('ride');
  };
  window.addEventListener('keydown', onKey, true);

  // (steel is out: the talking is over, and the card must not keep his hands)
  const tick = every(0.2, () => { if (!wilds?.meeting?.() || ctx.sim.services.combat?.isFighting(ctx.playerId())) close(); else render(); });
  render();
  return panelOf({ id: 'meet', group: 'law', captures: true, pauses: 'never', escape: 'close', backdropCloses: null }, win.el, {
    tick,
    dispose: () => window.removeEventListener('keydown', onKey, true),
    key(intent) {
      if (intent.type !== 'digit') return false;
      const o = wilds?.meeting?.()?.options[intent.n - 1];
      if (!o?.enabled) return false;
      answer(o.id);
      return true;
    },
  });
}

registerPanel('meet', (ctx) => meetPanel(ctx));
