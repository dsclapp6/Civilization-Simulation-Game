// The keys he holds to walk outlive a window: robbers' card is answered by W, it closes, and he goes, without pressing W again
// (docs/ROADS.md §Riding away). The browser is a few empty event targets.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Key = { code: string; repeat?: boolean };
const press = (type: 'keydown' | 'keyup', k: Key): Event => Object.assign(new Event(type), { ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...k });

describe('keys held while a window is open', () => {
  beforeEach(() => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: new EventTarget(), hidden: false, pointerLockElement: null, exitPointerLock: () => undefined }));
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('Node', class {});
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function rig() {
    const { InputLayer } = await import('../../src/app/input');
    let open = true;
    const quiet = <T extends object>(o: T): T => new Proxy(o, { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : () => undefined) });
    const renderer = quiet({ getCameraMode: () => 'follow', getCameraYaw: () => 0, getViewDistance: () => 3, inFirstPerson: () => false, getCamera: () => ({ matrixWorld: { elements: new Array(16).fill(0) } }) });
    const host = quiet({ captured: () => open, inGame: () => true, travelling: () => false, drawn: () => false, renderer: () => renderer, settings: () => ({ mouseSensitivity: 1, invertY: false }) });
    const surface = Object.assign(new EventTarget(), { style: { cursor: '' }, contains: () => false, requestPointerLock: () => undefined });
    const input = new InputLayer(host as never, surface as never);
    return { input, close: () => { open = false; } };
  }

  it('W pressed under the card, Shift after it: when the card has gone he runs', async () => {
    const t = await rig();
    window.dispatchEvent(press('keydown', { code: 'KeyW' }));
    expect(t.input.read(0.016).forward).toBe(0);
    t.close();
    window.dispatchEvent(press('keydown', { code: 'ShiftLeft' }));
    const i = t.input.read(0.016);
    expect(i.forward).toBe(1);
    expect(i.sprint).toBe(true);
    window.dispatchEvent(press('keyup', { code: 'KeyW' }));
    expect(t.input.read(0.016).forward).toBe(0);
  });

  it('a key let go under the window is not held after it', async () => {
    const t = await rig();
    window.dispatchEvent(press('keydown', { code: 'KeyW' }));
    t.input.read(0.016);
    window.dispatchEvent(press('keyup', { code: 'KeyW' }));
    t.close();
    expect(t.input.read(0.016).forward).toBe(0);
  });
});
