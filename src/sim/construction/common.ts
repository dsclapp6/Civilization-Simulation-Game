// The works of a whole place (docs/WORKSHOPS.md §Works): a town is never finished. The parish digs itself a well, puts up a
// watchtower against raiders, a cottage for a couple about to marry, butts, a dovecote for the manor — one work at a time, each an
// ordinary construction site that goes from pegs to footings to frame to roof with the people of the place at it. The timber is given
// and the hands take turns (boon-work: nobody is paid), so it asks nothing of the lord's purse but his leave. Works are already under
// way at different stages when a game begins, and a new one is begun some days after the last is done.
import { BUILDINGS, type BuildingKind } from '../../content/types';
import { hash01 } from '../../core/math';
import type { Settlement } from '../../world/types';
import type { BuildingState } from '../state';
import type { Construction } from './core';
import { suggest } from './check';
import { rulesOf } from './data';
import type { SiteRec } from './save';
import { lordTitleAt } from './scope';
import { stakeCommon } from './sites';
import { completeNow, putIn } from './progress';

interface Place { s: Settlement; pop: number; n(k: BuildingKind): number; vacant: number; homes: number }

const PLACE_KINDS: ReadonlySet<string> = new Set(['village', 'town', 'city', 'castle', 'hamlet']);
const big = (s: Settlement): boolean => s.kind === 'town' || s.kind === 'city';

/** What a place may set its hand to next, and how much it wants it (0: not at all). */
const WANTS: ReadonlyArray<readonly [BuildingKind, (p: Place) => number]> = [
  ['watchtower', (p) => (p.n('watchtower') < (p.s.kind === 'city' ? 4 : p.s.kind === 'town' ? 3 : 1) ? 1 : 0)],
  ['well', (p) => (p.n('well') < Math.max(1, Math.round(p.pop / 140)) ? 1.1 : 0)],
  ['cottage', (p) => (p.s.kind !== 'castle' && p.vacant < 2 ? 1.2 : 0)],
  ['archery_butts', (p) => (p.n('archery_butts') < 1 && p.pop >= 60 ? 0.8 : 0)],
  ['training_yard', (p) => (p.n('training_yard') < 1 && (big(p.s) || p.s.kind === 'castle') ? 0.9 : 0)],
  ['stocks', (p) => (p.n('stocks') < 1 && p.pop >= 80 ? 0.4 : 0)],
  ['market_cross', (p) => (p.s.market && p.n('market_cross') < 1 ? 0.9 : 0)],
  ['granary', (p) => (p.n('granary') < Math.max(1, Math.round(p.pop / 220)) ? 0.7 : 0)],
  ['dovecote', (p) => (p.n('dovecote') < 1 && p.pop >= 80 ? 0.5 : 0)],
  ['gaol', (p) => (p.n('gaol') < 1 && (big(p.s) || p.s.kind === 'castle') ? 0.45 : 0)],
  ['chapel', (p) => (p.n('chapel') + p.n('church') < 1 && p.pop >= 50 ? 0.6 : 0)],
  ['smithy', (p) => (p.n('smithy') < 1 && p.pop >= 70 ? 0.7 : 0)],
  ['bakehouse', (p) => (p.n('bakehouse') < 1 && p.pop >= 90 ? 0.6 : 0)],
];

/** Buildings the parish may add to a place over a game, so that it does not grow without end. */
const capOf = (p: Place): number => 5 + Math.round(p.pop / 80);
/** Days between one work and the next, least and most. */
const REST_DAYS: readonly [number, number] = [1.5, 5];

export class CommonWorks {
  /** Places still to be looked at after a game begins, nearest the player first. */
  private queue: number[] | null = null;

  constructor(private readonly C: Construction) {}

  private get save(): NonNullable<Construction['save']['common']> { return (this.C.save.common ??= { seeded: false, next: {}, made: {} }); }

  private place(s: Settlement): Place {
    const C = this.C;
    const count = new Map<BuildingKind, number>();
    let vacant = 0, homes = 0;
    for (const b of C.state.buildingsAt.get(s.id) ?? []) {
      count.set(b.kind, (count.get(b.kind) ?? 0) + 1);
      if (BUILDINGS[b.kind].cat === 'home') { homes++; if (b.household === 0 && !b.occupied && b.construction >= 1 && b.damage < 0.5) vacant++; }
    }
    let pop = 0;
    for (const p of C.state.residentsOf(s.id)) if (!p.death) pop++;
    return { s, pop, vacant, homes, n: (k) => count.get(k) ?? 0 };
  }

  /**
   * Begins a work of a place: of the kind asked for, else what it wants most. `done` 0..1 is how far it has got already (1: it stands).
   * Returns the site's id (0: nothing to do, or nowhere to put it).
   */
  begin(settlement: number, kind?: BuildingKind, done = 0, near?: { x: number; z: number }): number {
    const C = this.C;
    const s = C.settlementById.get(settlement);
    if (!s || !PLACE_KINDS.has(s.kind)) return 0;
    const lord = lordTitleAt(C, settlement);
    const payer = lord ? C.household(lord.holder.household) : undefined;
    if (!lord || !payer) return 0;
    const p = this.place(s);
    const day = C.day;
    const picks: Array<[number, BuildingKind]> = kind ? [[1, kind]] : [];
    if (!kind) for (const [k, f] of WANTS) { const w = f(p); if (w > 0) picks.push([w * (0.45 + hash01(settlement, day, k.length * 7 + k.charCodeAt(0))), k]); }
    picks.sort((a, b) => b[0] - a[0]);
    for (const [, k] of picks.slice(0, 3)) {
      const spot = suggest(C, lord.holder.id, k, settlement, near ?? (k === 'watchtower' ? this.lookout(s) : undefined));
      if (!spot || !spot.ok) continue;
      const rec = stakeCommon(C, { kind: k, x: spot.x, z: spot.z, rot: spot.rot, settlement, payer, house: lord.holder.house, builder: lord.holder.id });
      this.save.made[settlement] = (this.save.made[settlement] ?? 0) + 1;
      if (done >= 1) completeNow(C, rec);
      else if (done > 0) putIn(C, rec, rec.labour * Math.min(0.95, done));
      // (the hands for today)
      if (done < 1) C.planNow?.(rec);
      return rec.id;
    }
    return 0;
  }

  /** A tower stands at the edge of the place, on the side of a road out of it, on the higher ground of what is there. */
  private lookout(s: Settlement): { x: number; z: number } {
    const C = this.C;
    const others = (C.state.buildingsAt.get(s.id) ?? []).filter((b) => b.kind === 'watchtower');
    let best = { x: s.x, z: s.z }, bs = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + s.id, r = s.radius * (s.walls ? 0.7 : 0.85);
      const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      if (C.world.waterSurfaceAt(x, z) !== null) continue;
      // (the next one looks out another way)
      const v = others.reduce((m, b) => m - 1200 / (30 + Math.hypot(b.x - x, b.z - z)), 0) + C.world.heightAt(x, z) - (C.world.forestAt(x, z) > 0.4 ? 4 : 0) + hash01(s.id, i, 5) * 2;
      if (v > bs) { bs = v; best = { x, z }; }
    }
    return best;
  }

  /** The start of a game (or the first time an older save meets the works): the places near the player are at something already. */
  seed(now: number): void {
    const C = this.C;
    if (this.save.seeded) return;
    this.save.seeded = true;
    const me = C.person(C.state.run.playerId);
    const at = me ? C.settlementById.get(me.settlement) : undefined;
    const ox = at?.x ?? 0, oz = at?.z ?? 0;
    this.queue = [...C.settlementById.values()].filter((s) => PLACE_KINDS.has(s.kind)).sort((a, b) => Math.hypot(a.x - ox, a.z - oz) - Math.hypot(b.x - ox, b.z - oz) || a.id - b.id).map((s) => s.id);
    for (let i = 0; i < now && this.queue.length > 0; i++) this.first(this.queue.shift()!, i);
  }

  /** What a place is found at when the game begins: the player's own is raising its watchtower, others one of their wants. */
  private first(id: number, i: number): void {
    const s = this.C.settlementById.get(id)!;
    const r = hash01(id, 811), h = hash01(id, 812);
    // some already have their tower and are on to the next thing; the player's own is half way up
    const tower = i > 0 && (s.kind === 'castle' || big(s) ? h < 0.75 : h < 0.3);
    if (tower) this.begin(id, 'watchtower', 1);
    const share = i === 0 ? 0.42 : 0.1 + 0.75 * r;
    if (i === 0) { if (!this.begin(id, 'watchtower', share)) this.begin(id, undefined, share); }
    else if (big(s) || s.kind === 'castle' || hash01(id, 813) < 0.65) this.begin(id, undefined, share);
    this.save.next[id] = this.C.absDay + REST_DAYS[0] + (REST_DAYS[1] - REST_DAYS[0]) * hash01(id, 814);
  }

  /** Each hour one more place is looked at after the start; each morning those that have rested begin again. */
  hourly(hour: number): void {
    const C = this.C;
    if (this.queue) {
      for (let k = 0; k < 2 && this.queue.length > 0; k++) this.first(this.queue.shift()!, 99);
      if (this.queue.length === 0) this.queue = null;
      return;
    }
    if (hour < 7 || hour > 15) return;
    const busy = new Set<number>();
    for (const r of C.save.sites) if (r.closed === 0 && r.common) busy.add(r.settlement);
    // one place an hour, by turns
    for (const s of C.settlementById.values()) {
      if (!PLACE_KINDS.has(s.kind) || busy.has(s.id)) continue;
      const next = this.save.next[s.id];
      if (next === undefined) { this.save.next[s.id] = C.absDay + REST_DAYS[0] + (REST_DAYS[1] - REST_DAYS[0]) * hash01(s.id, C.day, 815); continue; }
      if (C.absDay < next) continue;
      this.save.next[s.id] = C.absDay + REST_DAYS[0] + (REST_DAYS[1] - REST_DAYS[0]) * hash01(s.id, C.day, 816);
      const p = this.place(s);
      // (not while the place is on alert, nor when it has grown as far as its people can)
      if ((this.save.made[s.id] ?? 0) >= capOf(p) || p.pop < 25) continue;
      if ((C.sim.services.military?.alertOf?.(s.id) ?? 'peace') !== 'peace') continue;
      if (this.begin(s.id)) return;
    }
  }

  /** A loaded game goes on where it was: places not yet looked at are, by and by. */
  resume(): void { if (!this.save.seeded) this.seed(0); }
}

/** Who works at it, in words for the player ("the parish"), and the name of the thing. */
export function commonText(C: Construction, rec: SiteRec, phase: 'placed' | 'done'): string {
  const name = BUILDINGS[rec.kind].name.toLowerCase(), where = C.settlementName(rec.settlement);
  if (phase === 'placed') return `The people of ${where} have begun a ${name}. You may lend a hand.`;
  return rec.kind === 'watchtower' ? `The watchtower at ${where} stands finished: two bowmen go up to keep the watch.` : `The ${name} at ${where} is finished.`;
}

/** Is this building one that a place raised for itself? (for tools and tests) */
export function commonCost(kind: BuildingKind): number { return rulesOf(kind).levels[0]?.labour ?? 0; }
export type { BuildingState };
