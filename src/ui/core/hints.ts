// A line of help is said once and then it goes (owner's report, Dec 24 2026; docs/CLARITY.md §Hints): it shows for a few seconds the first
// time it has something to say, fades, and does not come back while the game is open. What each thing is stays in Settings → Controls.

/** Seconds a hint stands before it fades. */
export const HINT_SECONDS = 7;

export class OnceHint {
  private left: number;
  private last = -1;

  constructor(seconds = HINT_SECONDS) { this.left = seconds; }

  /** True while it should be seen. `wanted`: it has something to say now; only then does its time run. `now` in seconds. */
  show(wanted: boolean, now: number): boolean {
    const dt = this.last < 0 ? 0 : Math.min(0.25, Math.max(0, now - this.last));
    this.last = now;
    if (!wanted || this.left <= 0) return false;
    this.left -= dt;
    return this.left > 0;
  }

  /** He has done what it says: no need to go on. */
  done(): void { this.left = 0; }
  get over(): boolean { return this.left <= 0; }
}

/** Counts how often a thing was done, remembered on this machine: the help of a small game goes once it has been played. */
export class Learned {
  private readonly n = new Map<string, number>();
  constructor(private readonly key: string, private readonly enough: number) {
    try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, number>)) this.n.set(k, Number(v) || 0); } catch { /* no storage: it is learned again each time */ }
  }

  knows(what: string): boolean { return (this.n.get(what) ?? 0) >= this.enough; }

  did(what: string): void {
    const n = (this.n.get(what) ?? 0) + 1;
    if (n > this.enough) return;
    this.n.set(what, n);
    try { localStorage.setItem(this.key, JSON.stringify(Object.fromEntries(this.n))); } catch { /* as above */ }
  }
}
