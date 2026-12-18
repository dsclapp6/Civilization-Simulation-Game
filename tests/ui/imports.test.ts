// "Send for…" (src/ui/panels/imports.ts): the words for days on the road and how urgent a captive's sale is; the dock and the key.
import { describe, expect, it } from 'vitest';
import { daysText, urgency } from '../../src/ui/panels/imports';
import { DOCK_ENTRIES, panelForKey } from '../../src/ui/core/requests';
import { keyIntent } from '../../src/ui/core/keys';
import { KEYMAP } from '../../src/player/types';

describe('Send for…', () => {
  it('says when something comes, in days', () => {
    expect(daysText(10.2, 10)).toBe('today');
    expect(daysText(11, 10)).toBe('tomorrow');
    expect(daysText(14, 10)).toBe('in 4 days');
    expect(daysText(9, 10)).toBe('any hour now');
    expect(daysText(Infinity, 10)).toBe('not for sale');
  });

  it('marks a captive red when the sale is two days off', () => {
    expect(urgency({ sellDay: 11.5 }, 10)).toBe('bad');
    expect(urgency({ sellDay: 13.5 }, 10)).toBe('warn');
    expect(urgency({ sellDay: 20 }, 10)).toBe('');
    expect(urgency({ sellDay: Infinity }, 10)).toBe('');
  });

  it('has a dock button behind More and the apostrophe key', () => {
    const e = DOCK_ENTRIES.find((d) => d.id === 'imports');
    expect(e?.needs).toBe('imports');
    expect(e?.primary).toBeFalsy();
    expect(keyIntent(KEYMAP.ui.imports, { typing: false, ctrl: false, alt: false, meta: false, shift: false } as never)).toEqual({ type: 'toggle', panel: 'imports' });
    expect(panelForKey('imports', () => true)?.panelId).toBe('imports');
    const codes = Object.values(KEYMAP.ui);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
