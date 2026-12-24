// A line of help is said once and goes (docs/CLARITY.md §Hints).
import { describe, expect, it } from 'vitest';
import { HINT_SECONDS, Learned, OnceHint } from '../../src/ui/core/hints';

describe('a hint', () => {
  it('stands a few seconds the first time it has something to say, and never comes back', () => {
    const h = new OnceHint();
    let t = 0, seen = 0;
    for (; t < 3; t += 0.1) expect(h.show(false, t)).toBe(false);
    for (; t < 30; t += 0.1) if (h.show(true, t)) seen += 0.1;
    expect(seen).toBeGreaterThan(HINT_SECONDS - 1);
    expect(seen).toBeLessThan(HINT_SECONDS + 0.5);
    expect(h.over).toBe(true);
    expect(h.show(true, 100)).toBe(false);
  });

  it('its time does not run under a window, nor in one long frame', () => {
    const h = new OnceHint(2);
    expect(h.show(true, 0)).toBe(true);
    expect(h.show(false, 50)).toBe(false);
    expect(h.show(true, 100)).toBe(true);
  });

  it('a small game is known after it has been played a few times', () => {
    const l = new Learned('x', 3);
    for (let i = 0; i < 2; i++) l.did('rhythm');
    expect(l.knows('rhythm')).toBe(false);
    l.did('rhythm');
    expect(l.knows('rhythm')).toBe(true);
    expect(l.knows('aim')).toBe(false);
  });
});
