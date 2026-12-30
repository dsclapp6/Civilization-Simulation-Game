// Tents one can go into (docs/ROADS.md §Tents): canvas that stops a man everywhere but at the door, and a bed inside, in his own tent or in
// one that nobody is left to guard. His own is carried rolled up (packs.ts), goes up wherever the ground allows, and comes down again.
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import { dayPart } from '../calendar';
import type { Simulation } from '../sim';
import type { BuildingState } from '../state';
import type { Wave3Deps } from '../wave3deps';
import type { Camps } from './camps';
import type { Packs } from './packs';

/** How far the canvas stands from the pole (m), by level: assets/buildings/recipes/defence.ts tent. */
export const TENT_R = [2.3, 2.65] as const;
/** Half of the way in, as an angle at the pole. */
const DOOR = Math.PI / 8;

export function tentRadius(b: Pick<BuildingState, 'level'>): number { return TENT_R[b.level >= 2 ? 1 : 0]; }

/**
 * A step from (x0, z0) to (x1, z1) among tents: where the canvas stops it, or null where it does not. Through the door one walks freely.
 * `r` is the walker's own half width.
 */
export function canvasStop(tents: readonly Pick<BuildingState, 'x' | 'z' | 'rot' | 'level'>[], x0: number, z0: number, x1: number, z1: number, r = 0.3): { x: number; z: number } | null {
  for (const b of tents) {
    const R = tentRadius(b), d1 = Math.hypot(x1 - b.x, z1 - b.z);
    if (Math.abs(d1 - R) >= r) continue;
    // the door is at the tent's own +z
    const a = Math.atan2(x1 - b.x, z1 - b.z) - b.rot, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    if (off < DOOR - 0.03) continue;
    const inside = Math.hypot(x0 - b.x, z0 - b.z) < R, to = inside ? R - r : R + r;
    const k = d1 > 1e-4 ? to / d1 : 1;
    return { x: b.x + (x1 - b.x) * k, z: b.z + (z1 - b.z) * k };
  }
  return null;
}

export interface TentSave { /** The buildings that are his own tents, without a fire of their own. */ pitched?: number[] }

export class Tents {
  constructor(
    private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly save: () => TentSave, private readonly touched: () => void,
    private readonly camps: Camps, private readonly packs: Packs,
  ) {}

  private pitched(): number[] { return (this.save().pitched ??= []); }
  private near(x: number, z: number, r: number): BuildingState[] {
    const st = this.sim.state, s = this.sim.world.nearestSettlement(x, z);
    return (st.buildingsAt.get(s.id) ?? []).filter((b) => b.kind === 'tent' && Math.hypot(b.x - x, b.z - z) < r);
  }
  /** Tents close enough to matter to a walker (the player's body asks: player/controller.ts). */
  about(x: number, z: number): readonly BuildingState[] { return this.near(x, z, 9); }
  /** The tent he stands in. */
  inside(x: number, z: number): BuildingState | null { return this.near(x, z, 3).find((b) => Math.hypot(b.x - x, b.z - z) < tentRadius(b)) ?? null; }
  mine(id: number): boolean { return this.pitched().includes(id) || this.camps.own().some((f) => f.tent === id); }

  /** Every tent of his that stands somewhere comes down and goes on his horse (a game from before he could find it again). Returns how many. */
  gather(): number {
    const ids = this.pitched().splice(0);
    for (const id of ids) { this.camps.strike(id); const g = this.packs.goods(); g.tent = (g.tent ?? 0) + 1; }
    if (ids.length) this.touched();
    return ids.length;
  }

  /** Why no tent can go up just here, or null. */
  cannotPitch(): string | null {
    const b = this.deps.player?.body(), w = this.sim.world;
    if (!b || this.sim.services.hero?.caged?.()) return 'Not now.';
    if (this.deps.player?.mounted?.()) return 'Get down from your horse first.';
    const at = this.packs.tent();
    if (at === 'far') return 'Your tent is on your horse: whistle for her (X).';
    if (!at) return 'You have no tent: a market sells them.';
    const p = this.spot();
    if ((this.deps.zone?.nav.interiorAt?.(b.x, b.z, this.deps.zone.nav.groundY(b.x, b.z)) ?? -1) >= 0) return 'Not indoors.';
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 8; k++) {
      const x = p.x + Math.sin(k * 0.785) * 2.6, z = p.z + Math.cos(k * 0.785) * 2.6, y = w.heightAt(x, z);
      if (w.waterSurfaceAt(x, z) !== null) return 'Too near the water.';
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (hi - lo > 1.5) return 'The ground is too steep here.';
    for (const q of this.sim.state.buildingsAt.get(w.nearestSettlement(p.x, p.z).id) ?? []) if (Math.hypot(q.x - p.x, q.z - p.z) < (q.kind === 'tent' ? 5.6 : 9)) return 'There is no room for it here.';
    return null;
  }
  private spot(): { x: number; z: number; rot: number } {
    const b = this.deps.player!.body()!;
    return { x: b.x + Math.sin(b.yaw) * 3.6, z: b.z + Math.cos(b.yaw) * 3.6, rot: b.yaw + Math.PI };
  }

  /** What T would do where he stands: take down his own tent beside him, or pitch the one he has; or why neither. */
  toggle(): ActionOption | string {
    const b = this.deps.player?.body(), out: ActionOption[] = [];
    if (!b) return 'Not now.';
    const own = this.near(b.x, b.z, 5).find((t) => this.mine(t.id));
    if (own) this.list({ kind: 'building', id: own.id }, out);
    const down = out.find((o) => o.id === 'wilds.strike');
    if (down) return down;
    const why = this.cannotPitch();
    if (why) return why;
    this.list({ kind: 'self' }, out);
    return out.find((o) => o.id === 'wilds.pitch') ?? 'Not now.';
  }

  list(target: TargetRef, out: ActionOption[]): void {
    const opt = (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label' | 'seconds'>): void => { out.push({ provider: 'wilds', category: 'use', target, enabled: true, range: 5.5, priority: 60, ...o }); };
    if (target.kind === 'self') {
      if (!this.packs.tent()) return;
      const why = this.cannotPitch();
      if (why === 'Not indoors.') return;
      opt({ id: 'wilds.pitch', label: 'Pitch your tent', seconds: 3.4, anim: 'kneel', range: 999, steps: [{ share: 0.45, label: 'Unroll the canvas', anim: 'kneel', mainHand: 'none' }, { share: 0.55, label: 'Drive in the pegs', anim: 'work_hammer', mainHand: 'hammer' }], priority: 12, enabled: !why, reason: why ?? undefined, preview: 'Out of the rain, and a bed for the night' });
      return;
    }
    if (target.kind !== 'building') return;
    const b = this.sim.state.buildings.get(target.id);
    if (b?.kind !== 'tent') return;
    const own = this.mine(b.id), held = own ? null : this.keeper(b), night = dayPart(this.sim.absDay) === 'night';
    opt({ id: 'wilds.tentbed', label: 'Lie down and sleep', seconds: 0, category: 'rest', priority: night ? 92 : 62, enabled: !held, reason: held ?? undefined, preview: own ? 'On your own blankets, until dawn' : 'Nobody is left to mind' });
    if (own) opt({ id: 'wilds.chestopen', label: 'Open your chest', seconds: 0, priority: 50, preview: 'What you put by: it is the same chest at home and in your tent' });
    if (own) opt({ id: 'wilds.strike', label: 'Take your tent down', seconds: 2.2, anim: 'kneel', priority: 24, preview: this.packs.atHand() ? 'It goes on your horse' : 'You carry it yourself' });
  }

  /** Whose tent it is, if there is anybody about who would mind. */
  private keeper(b: BuildingState): string | null {
    const c = this.camps.camps.find((q) => q.tents.includes(b.id));
    if (c) return c.state === 'beaten' ? null : 'It is somebody else\'s bed.';
    const me = this.sim.state.run.playerId;
    const about = this.deps.zone?.agents().some((a) => a.personId !== me && !this.sim.services.hero?.company?.(a.personId) && !this.sim.state.persons.get(a.personId)?.death && Math.hypot(a.x - b.x, a.z - b.z) < 16);
    return about ? 'It is somebody else\'s bed.' : null;
  }

  complete(o: ActionOption, fraction: number): ActionOutcome | null {
    if (o.id === 'wilds.chestopen') return { ok: true, ui: { panel: 'ext', name: 'saddle' } };
    if (o.id === 'wilds.pitch') {
      if (fraction < 1) return { ok: false };
      const why = this.cannotPitch();
      if (why) return { ok: false, message: why };
      const p = this.spot();
      if (!this.packs.takeTent()) return { ok: false };
      this.pitched().push(this.camps.pitch(p.x, p.z, p.rot));
      this.touched();
      return { ok: true };
    }
    if (o.target.kind !== 'building') return null;
    const b = this.sim.state.buildings.get(o.target.id);
    if (b?.kind !== 'tent') return null;
    if (o.id === 'wilds.tentbed') {
      // on the pallet at the back, his head to the wall
      const R = tentRadius(b);
      this.deps.player?.placeAt(b.x - Math.sin(b.rot) * R * 0.2, b.z - Math.cos(b.rot) * R * 0.2, b.rot);
      const r = this.sim.dispatch({ type: 'sleep' });
      return r.ok ? { ok: true } : { ok: false, message: r.reason ?? 'Not now.' };
    }
    if (o.id === 'wilds.strike') {
      if (fraction < 1) return { ok: false };
      const f = this.camps.own().find((q) => q.tent === b.id);
      if (f) f.tent = 0;
      const i = this.pitched().indexOf(b.id);
      if (i >= 0) this.pitched().splice(i, 1);
      this.camps.strike(b.id);
      this.touched();
      return { ok: true, message: this.packs.stowTent() === 'horse' ? 'Rolled up, and on your horse.' : 'Rolled up, and on your back.' };
    }
    return null;
  }
}
