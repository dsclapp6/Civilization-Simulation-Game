// A scene of the tale (src/sim/hero/story.ts, docs/STORY.md): what is said, line by line, and the answer when one is asked for.
// Opened by the story with `{ panel: 'ext', name: 'scene' }`; it goes on through every scene that waits, then closes. The world stands
// still meanwhile. Enter (or Esc) goes on; a digit or a click answers. A question can be left: O brings it back.
import { h } from '../core/dom';
import type { IconName } from '../core/icons';
import { keycap } from '../components/widgets';
import { createWindow } from '../components/window';
import { button } from '../components/widgets';
import type { PanelCtx, UiPanel } from '../app/panel';
import { panelOf } from './base';
import { registerPanel } from './extRegistry';
import { ensureLawStyle } from './law';

export function scenePanel(ctx: PanelCtx): UiPanel {
  ensureLawStyle();
  const story = ctx.sim.services.hero?.story;
  let closed = false;
  const close = (): void => { if (!closed) { closed = true; ctx.close(); } };
  const win = createWindow({ title: 'The tale', subtitle: '', icon: 'book' as IconName, size: 'md', onClose: () => leave() });
  const body = h('div.mu-law.mu-scene');
  win.body.append(body);

  const onward = (): void => { if (story?.scene()) render(); else close(); };
  const next = (): boolean => {
    const sc = story?.scene();
    if (!sc) { close(); return true; }
    if (sc.choices.length) return false;
    story!.ack();
    onward();
    return true;
  };
  const choose = (i: number): boolean => {
    const sc = story?.scene();
    const c = sc?.choices[i];
    if (!sc || !c) return false;
    const r = story!.choose(sc.key, c.id);
    if (!r.ok && r.reason) ctx.say('warn', r.reason);
    onward();
    return true;
  };
  /** Esc, or the cross: on to what comes next; a question is left for later. */
  function leave(): void { if (!next()) close(); }

  function render(): void {
    const sc = story?.scene();
    if (!sc) return;
    const ask = sc.choices.length > 0;
    win.setTitle(sc.title, '');
    body.replaceChildren(
      h('div.mu-scene-lines', null, sc.lines.map((l) => h(`p.mu-story-line${l.who ? '' : '.narrator'}`, null, l.who ? h('span.mu-story-who', null, `${l.who}: `) : null, l.text))),
      ...(ask ? [h('div.mu-law-choices', null, sc.choices.map((c, i) => {
        const row = h<HTMLButtonElement>('button.mu-law-choice', { type: 'button', 'data-choice': c.id }, keycap(String(i + 1)), h('b', null, c.text), h('span'));
        row.addEventListener('click', () => choose(i));
        return row;
      }))] : []));
    if (ask) win.showFoot(h('span.mu-small.mu-dim', null, 'This is yours to settle, and it will be remembered.'));
    else win.showFoot(h('div.mu-grow'), button('Continue', { variant: 'primary', icon: 'chev_right', onClick: () => { next(); } }), keycap('Enter'));
    win.foot.classList.remove('mu-hide');
    win.body.scrollTop = 0;
  }

  render();
  return panelOf({ id: 'scene', captures: true, pauses: 'always', escape: 'close', backdropCloses: null }, win.el, {
    onEscape: () => { leave(); return true; },
    key(intent) {
      if (intent.type === 'enter') return next();
      if (intent.type === 'digit') return choose(intent.n - 1);
      return false;
    },
  });
}

registerPanel('scene', (ctx) => scenePanel(ctx));
