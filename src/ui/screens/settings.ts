// The settings form, shared by the main menu and the pause menu.
import { h } from '../core/dom';
import { button, seg, slider, toggle } from '../components/widgets';
import { BINDS, bindable, boundTo, rebind, setKeybinds } from '../../player/keybinds';
import { codeLabel } from '../core/controls';
import { DEFAULT_SETTINGS, type QualitySetting, type Settings, type UiHost } from '../types';

export function settingsBody(host: UiHost, onChange: () => void): HTMLElement {
  const root = h('div.mu-col.mu-gap-4.mu-settings');
  /** The action waiting for its new key. */
  let asking: string | null = null;
  let note = '';
  const render = (): void => {
    const s = host.settings();
    const set = (change: Partial<Settings>): void => {
      host.setSettings(change);
      onChange();
    };
    const field = (label: string, control: HTMLElement, value?: HTMLElement, hint?: string): HTMLElement =>
      h('div.mu-field', { tip: hint }, h('label', null, label), control, value ?? null);

    const sens = h('span.mu-val', null, `${s.mouseSensitivity.toFixed(2)}×`);
    const vol = h('span.mu-val', null, `${Math.round(s.volume * 100)}%`);
    const scale = h('span.mu-val', null, `${Math.round(s.uiScale * 100)}%`);
    const hudSize = h('span.mu-val', null, `${Math.round((s.hudScale ?? 0.78) * 100)}%`);

    root.replaceChildren(
      field('Graphics quality', seg<QualitySetting>([
        { id: 'low', label: 'Low', tip: 'Fewer shadows and a shorter view distance' },
        { id: 'medium', label: 'Medium' },
        { id: 'high', label: 'High', tip: 'Soft shadows and full draw distance' },
      ], s.quality, (q) => set({ quality: q }))),
      field('Pixel textures', toggle(!!s.pixelTextures, (v) => set({ pixelTextures: v }), 'Pixel textures'), undefined,
        'Crisp, low-resolution pixel textures on the ground, buildings and clothes. Off: the realistic surfaces'),
      field('Adaptive resolution', toggle(s.adaptiveResolution !== false, (v) => set({ adaptiveResolution: v }), 'Adaptive resolution')),
      field('Mouse sensitivity', slider(0.2, 3, 0.05, s.mouseSensitivity, (v) => { sens.textContent = `${v.toFixed(2)}×`; set({ mouseSensitivity: v }); }), sens),
      field('Invert vertical look', toggle(s.invertY, (v) => set({ invertY: v }), 'Invert vertical look')),
      field('Head bob', toggle(s.headBob ?? true, (v) => set({ headBob: v }), 'Head bob'), undefined,
        'First person: the view rises and falls a little with your stride. The mouse turns the view; Alt (Option) frees the cursor; the wheel moves between first person, over the shoulder and farther out'),
      field('A and D turn the view', toggle(s.keysTurn ?? true, (v) => set({ keysTurn: v }), 'A and D turn the view'), undefined,
        'A and D turn you, and bend your way while you run. Switched off, they step aside. With your weapon drawn on foot they always step aside; the arrow keys ← and → always turn'),
      field('Sound volume', slider(0, 1, 0.05, s.volume, (v) => { vol.textContent = `${Math.round(v * 100)}%`; set({ volume: v }); }), vol),
      h('h4.mu-field-head', null, 'Interface'),
      field('Names and labels', toggle(s.labels, (v) => set({ labels: v }), 'Names and labels'), undefined, 'Names over people and place names on the map'),
      field('Corner map', toggle(s.cornerMap ?? false, (v) => set({ cornerMap: v }), 'Corner map'), undefined, 'A little chart of the ground around you in the top right corner, as well as the map (M)'),
      field('Marks to your task', toggle(s.trail !== false, (v) => set({ trail: v }), 'Marks to your task'), undefined, 'Gold marks on the ground along the road to the task you follow'),
      // work pass (docs/WORK.md): the hands-on games can be switched off
      field('Work games', toggle(s.workGames ?? true, (v) => set({ workGames: v }), 'Work games'), undefined, 'Play each bout of hands-on work with J and K (a good hand works quicker and better). Off, the work simply runs'),
      field('Interface size', slider(0.8, 1.4, 0.05, s.uiScale, (v) => { scale.textContent = `${Math.round(v * 100)}%`; set({ uiScale: v }); }), scale),
      field('HUD size', slider(0.6, 1.2, 0.02, s.hudScale ?? 0.78, (v) => { hudSize.textContent = `${Math.round(v * 100)}%`; set({ hudScale: v }); }), hudSize,
        'The clock, your plate, the task card, the button bar and the fight cards round the edges of the screen'),
      field('Compact HUD', toggle(s.compactHud ?? false, (v) => set({ compactHud: v }), 'Compact HUD'), undefined, 'Flat soft cards, narrower columns and a slim button bar: more of the world, less of the frame'),
      h('h4.mu-field-head', null, 'Controls'),
      controls(set),
      h('h4.mu-field-head', null, 'Play'),
      field('Pause in menus', toggle(s.pauseInMenus ?? true, (v) => set({ pauseInMenus: v }), 'Pause in menus'), undefined, 'Time stands still while the character sheet, inventory and similar panels are open'),
      field('Ask before living as someone', toggle(s.askBeforeLiveAs ?? true, (v) => set({ askBeforeLiveAs: v }), 'Ask before living as someone'), undefined,
        'You may live as anyone alive (V, the wheel, the lists). On: a card names them and asks you to confirm. Off: the glide begins at once'),
      field('Hints for new players', toggle(s.hints ?? true, (v) => set({ hints: v }), 'Hints for new players'), undefined, 'Small notes in the first minutes: what to do and which key does it'),
      h('div.mu-row.mu-end', { style: { marginTop: '10px' } },
        button('Restore defaults', { size: 'small', onClick: () => { host.setSettings({ ...DEFAULT_SETTINGS }); onChange(); render(); } })),
    );
  };
  // one key, one thing: pressing a key that is taken makes the two change places
  const listen = (e: KeyboardEvent): void => {
    if (!asking) return;
    if (!root.isConnected) { asking = null; window.removeEventListener('keydown', listen, true); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    const code = asking;
    asking = null;
    window.removeEventListener('keydown', listen, true);
    note = '';
    if (e.code !== 'Escape') {
      if (!bindable(e.code)) note = `${codeLabel(e.code)} cannot be used: it belongs to the browser or the menus.`;
      else {
        const taken = BINDS.find((b) => b.code !== code && boundTo(b.code) === e.code);
        const keys = rebind(host.settings().keys, code, e.code);
        host.setSettings({ keys });
        setKeybinds(keys);
        onChange();
        if (taken) note = `${codeLabel(e.code)} was “${taken.label}”: that is on ${codeLabel(boundTo(taken.code))} now.`;
      }
    }
    render();
  };
  const controls = (set: (c: Partial<Settings>) => void): HTMLElement => {
    const groups = [...new Set(BINDS.map((b) => b.group))];
    return h('div.mu-binds', null,
      ...groups.map((g) => h('div.mu-binds-col', null, h('h5', null, g), ...BINDS.filter((b) => b.group === g).map((b) => {
        const at = boundTo(b.code);
        const key = h<HTMLButtonElement>('button.mu-bind-key', { type: 'button', class: asking === b.code ? 'ask' : at !== b.code ? 'moved' : '', 'aria-label': `${b.label}: ${codeLabel(at)}` }, asking === b.code ? 'press a key…' : codeLabel(at));
        key.addEventListener('click', () => { asking = b.code; note = ''; window.removeEventListener('keydown', listen, true); window.addEventListener('keydown', listen, true); key.blur(); render(); });
        return h('div.mu-bind', null, h('span', null, b.label), key);
      }))),
      h('div.mu-binds-foot', null,
        h('span.mu-dim.mu-small', null, note || 'Click a key, then press the one you want. Fixed: the mouse looks, its buttons strike and guard, ← → turn, Alt frees the cursor, Esc is the menu.'),
        button('Default keys', { size: 'small', onClick: () => { asking = null; note = ''; setKeybinds({}); set({ keys: {} }); render(); } })));
  };
  render();
  return root;
}
