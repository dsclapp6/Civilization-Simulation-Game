// The crosshair (first person and the mouse looking): a small mark in the middle of the view; what is under it within
// reach is named below it in one small line with what E does there. How to look about is said once, for a few seconds,
// when the game starts; then it fades and does not come back (core/hints.ts).
import { h } from '../core/dom';
import { keycap } from '../components/widgets';
import { OnceHint } from '../core/hints';
import type { GameServices, UiHost } from '../types';

interface Prompt { key?: string; label: string; targetLabel: string; enabled: boolean; reason?: string }

export class Crosshair {
  readonly el = h('div.mu-look');
  private readonly mark = h('div.mu-xhair.mu-hide', null, h('i.dot'), h('i.t'), h('i.b'), h('i.l'), h('i.r'));
  private readonly label = h('div.mu-xhair-label.mu-hide');
  private readonly hint = h('button.mu-look-hint', { type: 'button' });
  private readonly once = new OnceHint();
  private labelKey = '';

  constructor(private readonly host: UiHost) {
    this.hint.addEventListener('click', (e) => { e.stopPropagation(); this.host.takeMouse?.(); });
    // the hint is not the world: a press on it must not reach the view underneath
    this.hint.addEventListener('mousedown', (e) => e.stopPropagation());
    this.hint.replaceChildren('Click to look about · ', keycap('Alt', true), ' frees the cursor · ', keycap('W', true), keycap('A', true), keycap('S', true), keycap('D', true), ' walk · ', keycap('←', true), keycap('→', true), ' turn');
    this.el.append(this.mark, this.label, this.hint);
  }

  /** `show`: the HUD is up and no page is open. */
  update(game: GameServices | null, show: boolean): void {
    const state = show && this.host.renderer()?.cameraMode?.() === 'follow' ? this.host.mouseState?.() ?? null : null;
    this.mark.classList.toggle('mu-hide', state !== 'look');
    document.body.classList.toggle('mu-looking', state === 'look');
    // what is under the crosshair
    let p: Prompt | null = null;
    if (state === 'look' && game) {
      const hud = game.player.hud();
      if (hud && hud.combat?.state !== 'down') p = hud.prompt;
    }
    if (p) {
      const key = `${p.key ?? ''}${p.label}|${p.targetLabel}|${p.enabled ? 1 : 0}|${p.reason ?? ''}`;
      if (key !== this.labelKey) {
        this.labelKey = key;
        this.label.replaceChildren(
          h('span.mu-xhair-do', null, keycap(p.key?.replace(/^Key/, '') ?? 'E', true), p.label), h('span.mu-xhair-name', null, p.targetLabel),
          ...(p.reason && !p.enabled ? [h('div.mu-xhair-why', null, p.reason)] : []));
        this.label.classList.toggle('off', !p.enabled);
      }
    } else this.labelKey = '';
    this.label.classList.toggle('mu-hide', !p);
    // the hint: once, at the start
    const on = this.once.show(state !== null, performance.now() / 1000);
    this.hint.classList.toggle('on', on);
  }
}
