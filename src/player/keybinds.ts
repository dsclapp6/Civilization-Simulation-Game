// The keys as the player set them (Settings → Controls). The game itself only ever speaks of the default codes of KEYMAP: a key press is
// turned into the code of what it is bound to as it comes in (`canon`: app/input.ts, ui/app/ui.ts), and a code into the name of the key
// it sits on when it is written on the screen (`boundTo`). So one table is the whole of it, nothing else has to know, and a key never
// does two things: binding one that is taken makes the two change places. No DOM.

export interface BindDef { /** The default code, and the name of the action: one key, one thing. */ code: string; label: string; group: 'Moving' | 'Doing' | 'Fighting' | 'Pages' }

/** All the keys of a hero run. */
export const BINDS: readonly BindDef[] = [
  { code: 'KeyW', label: 'Forward', group: 'Moving' },
  { code: 'KeyS', label: 'Back', group: 'Moving' },
  { code: 'KeyA', label: 'Left', group: 'Moving' },
  { code: 'KeyD', label: 'Right', group: 'Moving' },
  { code: 'KeyR', label: 'Run (held with a direction)', group: 'Moving' },
  { code: 'KeyF', label: 'Horse: mount and dismount', group: 'Moving' },
  { code: 'KeyX', label: 'Whistle for your horse', group: 'Moving' },
  { code: 'KeyE', label: 'Do, talk, take (hold for every choice)', group: 'Doing' },
  { code: 'Tab', label: 'Quick menu: weapons, healing, food', group: 'Doing' },
  { code: 'KeyB', label: 'Saddlebags: beside your horse, off her back', group: 'Doing' },
  { code: 'KeyT', label: 'Tent: pitch it, or take it down', group: 'Doing' },
  { code: 'KeyZ', label: 'Sleep or wait', group: 'Doing' },
  { code: 'KeyG', label: 'Draw or put away the weapon', group: 'Fighting' },
  { code: 'KeyJ', label: 'Strike (also the left button)', group: 'Fighting' },
  { code: 'KeyK', label: 'Guard (also the right button)', group: 'Fighting' },
  { code: 'Space', label: 'Jump, vault; facing a foe: dodge', group: 'Moving' },
  { code: 'KeyQ', label: 'Class skill', group: 'Fighting' },
  { code: 'KeyV', label: 'Peak skill', group: 'Fighting' },
  { code: 'KeyC', label: 'Command: the war map, your men, or the battle', group: 'Fighting' },
  { code: 'KeyU', label: 'You: story, tasks, gear, bag, skills', group: 'Pages' },
  { code: 'Digit0', label: 'Task: open and close what is asked of you', group: 'Pages' },
  { code: 'KeyM', label: 'Map', group: 'Pages' },
];

/** Keys that stay what they are: the browser's, the menus' and the arrows that turn the view. */
export function bindable(physical: string): boolean {
  return !/^(Escape|Alt|Control|Meta|OS|Arrow|Enter|NumpadEnter|Digit|Numpad\d|F\d+$|CapsLock|ContextMenu|PrintScreen|Page)/.test(physical) && physical !== '' && physical !== 'Unidentified';
}

const KNOWN = new Set(BINDS.map((b) => b.code));
let toKey = new Map<string, string>();
let toCode = new Map<string, string>();
let rev = 0;

/** The table out of the settings: only what is not on its default key. Anything malformed or taken twice is left out. */
export function setKeybinds(table: Record<string, string> | undefined): void {
  const next = new Map<string, string>(), used = new Set<string>();
  for (const [code, key] of Object.entries(table ?? {})) {
    if (!KNOWN.has(code) || typeof key !== 'string' || !bindable(key) || code === key || used.has(key)) continue;
    next.set(code, key); used.add(key);
  }
  // a default key someone else has taken, and whose own action was not moved, would do two things: that binding does not count
  for (let again = true; again;) {
    again = false;
    for (const [code, key] of next) if (KNOWN.has(key) && !next.has(key)) { next.delete(code); again = true; }
  }
  toKey = next;
  toCode = new Map([...next].map(([code, key]) => [key, code]));
  rev++;
}
export function keysMoved(): boolean { return toKey.size > 0; }
/** Bumps when the keys change (what is drawn from them is drawn again). */
export function keybindsVersion(): number { return rev; }

/** What a pressed key stands for: the default code of its action, itself when it has none, '' when its action was moved away from it. */
export function canon(physical: string): string {
  const code = toCode.get(physical);
  if (code !== undefined) return code;
  return toKey.has(physical) ? '' : physical;
}

/** The key an action's default code sits on now. */
export function boundTo(code: string): string { return toKey.get(code) ?? code; }

/** The table with `code` on `physical`; the action that sat there takes the key this one leaves. */
export function rebind(table: Record<string, string> | undefined, code: string, physical: string): Record<string, string> {
  const at = (c: string): string => table?.[c] ?? c;
  const out: Record<string, string> = {};
  const old = at(code);
  for (const b of BINDS) {
    const key = b.code === code ? physical : at(b.code) === physical ? old : at(b.code);
    if (key !== b.code) out[b.code] = key;
  }
  return out;
}
