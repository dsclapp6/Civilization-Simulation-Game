// The mouse: it looks (pointer lock, first person); Alt / Option frees the cursor to point and click; Esc gives it back.
import { describe, expect, it } from 'vitest';
import { MouseModes, escapeFor, mouseLook, type MouseCtx } from '../../src/app/inputLogic';
import { cursorCss, cursorSvg } from '../../src/ui/core/cursors';
import type { CursorKind } from '../../src/player/types';

const looking: MouseCtx = { active: true, locked: true, onView: true, drawn: false };
const armed: MouseCtx = { ...looking, drawn: true };
const unlocked: MouseCtx = { ...looking, locked: false };

describe('the mouse looks', () => {
  it('starts waiting for the click the browser needs; that click takes the pointer and never strikes', () => {
    const m = new MouseModes();
    expect(m.state).toBe('wait');
    const o = m.down(0, { ...unlocked, drawn: true });
    expect(o.lock).toBe(true);
    expect(o.draw).toBe(false);
    m.gained();
    expect(m.state).toBe('look');
    expect(m.attack).toBe(false);
  });

  it('a button let go where the page could not hear it does not hold the shield up for good', () => {
    const m = new MouseModes();
    m.gained();
    m.down(2, armed); m.down(0, armed);
    m.held(3);
    expect(m.block && m.attack).toBe(true);
    m.held(0);
    expect(m.block || m.attack).toBe(false);
  });

  it('turns the view whenever the pointer is locked, with no button held', () => {
    const m = new MouseModes();
    expect(m.orbiting(looking)).toBe(true);
    expect(m.orbiting(unlocked)).toBe(false);
    expect(m.orbiting({ ...looking, active: false })).toBe(false);
  });

  it('the left button strikes, and asks for the weapon when it is put away; the right guards only with it drawn', () => {
    const m = new MouseModes();
    m.gained();
    expect(m.down(0, armed).draw).toBe(false);
    expect(m.attack).toBe(true);
    m.up(0);
    expect(m.attack).toBe(false);
    expect(m.down(0, looking).draw).toBe(true);
    expect(m.attack).toBe(true);
    m.up(0);
    m.down(2, armed);
    expect(m.block).toBe(true);
    m.up(2);
    m.down(2, looking);
    expect(m.block).toBe(false);
  });

  it('strikes all the same where the browser will not hand over the pointer', () => {
    const m = new MouseModes();
    const o = m.down(0, { ...unlocked, drawn: true, denied: true });
    expect(m.attack).toBe(true);
    expect(o.lock).toBe(true); // it is asked for again
  });

  it('forgets every button when cleared (a panel opened, the window lost the focus)', () => {
    const m = new MouseModes();
    m.gained();
    m.down(0, armed);
    m.down(2, armed);
    m.clear();
    expect(m.attack).toBe(false);
    expect(m.block).toBe(false);
  });

  it('does nothing while a panel holds the focus or the map is open, or off the view', () => {
    const m = new MouseModes();
    m.gained();
    for (const c of [{ ...looking, active: false }, { ...looking, onView: false }]) {
      expect(m.down(0, c)).toEqual({ lock: false, draw: false });
      expect(m.attack).toBe(false);
    }
  });
});

describe('Alt / Option frees the cursor', () => {
  it('toggles between looking and a free cursor', () => {
    const m = new MouseModes();
    m.gained();
    expect(m.toggle()).toBe('unlock');
    expect(m.state).toBe('free');
    m.lost(true);
    expect(m.state).toBe('free');
    expect(m.toggle()).toBe('lock');
    expect(m.state).toBe('wait');
    m.gained();
    expect(m.state).toBe('look');
  });

  it('with the cursor free a click on the world takes the mouse back: no blow, and no walk', () => {
    const m = new MouseModes();
    m.gained();
    m.toggle();
    const o = m.down(0, { ...unlocked, drawn: true });
    expect(o).toEqual({ lock: true, draw: false });
    expect(m.attack).toBe(false);
    expect(m.state).toBe('wait');
  });
});

describe('a page opening and the browser taking the pointer back', () => {
  it('a page frees the mouse and gives it back when it closes (wait for the key press or click); a free cursor stays free', () => {
    const m = new MouseModes();
    m.gained();
    m.suspend();
    expect(m.state).toBe('wait');
    m.lost(true);
    expect(m.state).toBe('wait');
    const f = new MouseModes();
    f.gained();
    f.toggle();
    f.suspend();
    expect(f.state).toBe('free');
  });

  it('the browser taking the pointer (Esc) leaves the cursor free, not waiting', () => {
    const m = new MouseModes();
    m.gained();
    m.lost(false);
    expect(m.state).toBe('free');
  });
});

describe('Esc and the mouse', () => {
  it('leaves mouse-look first and never opens the menu for that press', () => {
    expect(escapeFor({ locked: true, msSinceLockLost: 99999 })).toBe('leave-look');
  });

  it('ignores the key event that arrives together with the browser giving the pointer back', () => {
    expect(escapeFor({ locked: false, msSinceLockLost: 40 })).toBe('ignore');
  });

  it('is the interface\'s own once the mouse is free: close the top page, else the menu', () => {
    expect(escapeFor({ locked: false, msSinceLockLost: 4000 })).toBe('ui');
  });
});

describe('mouse look numbers', () => {
  it('caps a single huge movement (browsers deliver one when the pointer is taken)', () => {
    expect(Math.abs(mouseLook(5000, 0, 1, false).yaw)).toBeLessThan(0.6);
  });
});

describe('cursor images', () => {
  const kinds: CursorKind[] = ['walk', 'talk', 'work', 'trade', 'enter', 'attack', 'use'];

  it('leaves the plain arrow to the browser and draws one image per action kind', () => {
    expect(cursorCss('default')).toBe('');
    expect(cursorCss('grab')).toBe('grabbing');
    for (const k of kinds) {
      const css = cursorCss(k);
      expect(css, k).toMatch(/^url\("data:image\/svg\+xml,/);
      expect(css, k).toMatch(/ 3 2, auto$/);
      const svg = cursorSvg(k)!;
      expect(svg, k).toContain('<svg');
      expect(svg.length, k).toBeLessThan(1500);
    }
    expect(new Set(kinds.map((k) => cursorSvg(k))).size).toBe(kinds.length);
  });
});
