import { afterEach, describe, expect, it } from 'vitest';
import { BINDS, bindable, boundTo, canon, rebind, setKeybinds } from '../../src/player/keybinds';
import { KEYMAP } from '../../src/player/types';
import { keyed } from '../../src/ui/core/controls';

afterEach(() => setKeybinds({}));

describe('the keys of a hero run', () => {
  it('has one action to a key, and no key left out that the run uses', () => {
    const codes = BINDS.map((b) => b.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.length).toBeLessThanOrEqual(20);
    const I = KEYMAP.input;
    for (const c of [I.forward, I.back, I.left, I.right, I.sprint, I.interact, I.mount, I.dodge, I.weapon, I.strike, I.guard, KEYMAP.hero.skill1, KEYMAP.hero.skill2, KEYMAP.hero.quick, KEYMAP.ui.ruler, KEYMAP.ui.inventory, KEYMAP.ui.map, KEYMAP.ui.rest, KEYMAP.battle.tactical]) expect(codes).toContain(c);
  });

  it('moves an action, and swaps when the key is taken', () => {
    let t = rebind({}, 'KeyE', 'KeyR');
    setKeybinds(t);
    expect(canon('KeyR')).toBe('KeyE');
    expect(canon('KeyE')).toBe('');
    expect(boundTo('KeyE')).toBe('KeyR');
    t = rebind(t, 'KeyG', 'KeyR'); // R was "do": the two change places
    setKeybinds(t);
    expect(canon('KeyR')).toBe('KeyG');
    expect(canon('KeyG')).toBe('KeyE');
    // every action keeps a key of its own
    const at = BINDS.map((b) => boundTo(b.code));
    expect(new Set(at).size).toBe(at.length);
    // and back again leaves nothing behind
    t = rebind(rebind(t, 'KeyG', 'KeyG'), 'KeyE', 'KeyE');
    expect(t).toEqual({});
  });

  it('leaves out a table that would give a key two jobs, and the keys of the browser', () => {
    setKeybinds({ KeyE: 'KeyQ' }); // Q still is the class skill
    expect(canon('KeyQ')).toBe('KeyQ');
    expect(boundTo('KeyE')).toBe('KeyE');
    setKeybinds({ KeyE: 'Escape', KeyG: 'F5', Nonsense: 'KeyR' });
    for (const c of ['KeyE', 'KeyG']) expect(boundTo(c)).toBe(c);
    expect(bindable('Escape')).toBe(false);
    expect(bindable('Digit1')).toBe(false);
    expect(bindable('Backquote')).toBe(true);
  });

  it('writes the keys as they are now', () => {
    expect(keyed('Press E at the door.')).toBe('Press E at the door.');
    setKeybinds(rebind({}, 'KeyE', 'KeyR'));
    expect(keyed('Press E at the door, or sleep (Z).')).toBe('Press R at the door, or sleep (Z).');
  });
});
