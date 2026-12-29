// What the pointer is on, for the keys 1 to 6 (docs/HERO.md §Quick bar): a row of the bag names the thing it shows, and pressing a number
// then puts it under that number (ui/hud/bar.ts) instead of using what lies there.

export interface Pick { /** Its id on the bar (sim/hero/quick.ts); null = it has no use at a key's touch. */ id: string | null; label: string }

let hover: Pick | null = null, on: HTMLElement | null = null;
let put: ((n: number) => void) | null = null;

/** (Nothing, once the row it was on has gone with its page.) */
export function picked(): Pick | null { return on?.isConnected ? hover : null; }
/** Called when a number has been given to the thing pointed at (the page draws itself anew). */
export function onPut(fn: ((n: number) => void) | null): void { put = fn; }
export function tellPut(n: number): void { put?.(n); }

const MIME = 'text/mu-bar';

/** Makes a row name its thing while the pointer is on it, and lets it be dragged on to a place of the bar. */
export function pickable(el: HTMLElement, p: Pick): HTMLElement {
  el.addEventListener('pointerenter', () => { hover = p; on = el; });
  el.addEventListener('pointerleave', () => { if (hover === p) hover = null; });
  if (p.id) {
    el.draggable = true;
    el.addEventListener('dragstart', (e) => { e.dataTransfer?.setData(MIME, p.id!); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'; });
  }
  return el;
}

/** Makes a place of the bar take what is dragged on to it. */
export function dropOn(el: HTMLElement, take: (id: string) => void): HTMLElement {
  el.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes(MIME)) { e.preventDefault(); el.classList.add('over'); } });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', (e) => { const id = e.dataTransfer?.getData(MIME); el.classList.remove('over'); if (id) { e.preventDefault(); take(id); } });
  return el;
}

/** The id a good of the bag has on the bar, or null when there is nothing to do with it at a touch. */
export function barIdOfGood(good: { id: string; food?: number }, key: string): string | null {
  if (good.id === 'torch') return 'fire:torch';
  if (good.id === 'bandage' || good.id === 'salve') return `heal:${good.id}`;
  return good.food !== undefined ? `eat:${key}` : null;
}
