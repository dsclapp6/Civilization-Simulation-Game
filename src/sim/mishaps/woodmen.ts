// The men in the wood (docs/WORKSHOPS.md §What gives way): each stands at a tree and hews at it, and when he has hewn long enough it goes
// over, and he trims the boughs off it and goes to the next. A few in a day near the player: a wood is not cleared in a week.
import { hash01 } from '../../core/math';
import { CHUNKS_PER_SIDE as PER_SIDE, CHUNK_SIZE as CHUNK, type ScatterItem } from '../../world/types';
import type { PersonId } from '../state';
import type { Falls } from './falls';
import { Prio, type Folk } from './folk';

const TREES: ReadonlySet<string> = new Set(['oak', 'beech', 'birch', 'ash', 'willow', 'pine', 'spruce', 'apple', 'deadtree']);
/** Trees that fall to other people's axes in a day, and the least time between two (s). */
const A_DAY = 4, APART = 70;

/** The tree nearest a point within `range`, or null. */
export function treeAt(folk: Folk, x: number, z: number, range: number): ScatterItem | null {
  const felled = folk.sim.view.felled();
  let best: ScatterItem | null = null, bd = range;
  const c0 = Math.floor((x - range) / CHUNK), c1 = Math.floor((x + range) / CHUNK), r0 = Math.floor((z - range) / CHUNK), r1 = Math.floor((z + range) / CHUNK);
  for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
    if (cx < 0 || cz < 0 || cx >= PER_SIDE || cz >= PER_SIDE) continue;
    for (const it of folk.sim.world.scatterInChunk(cx, cz)) {
      if (!TREES.has(it.kind) || felled.has(it.id)) continue;
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < bd) { bd = d; best = it; }
    }
  }
  return best;
}

export class Woodmen {
  private readonly hewn = new Map<number, number>();
  private tick = 0;
  private wait = 25;
  private day = -1;
  private today = 0;

  constructor(private readonly folk: Folk, private readonly falls: Falls) {}

  step(dt: number): void {
    if (this.wait > 0) this.wait -= dt;
    if ((this.tick -= dt) > 0) return;
    this.tick = 1;
    const folk = this.folk, day = Math.floor(folk.sim.absDay);
    if (day !== this.day) { this.day = day; this.today = 0; this.hewn.clear(); }
    for (const ag of folk.zone?.agents() ?? []) {
      if (ag.draw.anim !== 'work_axe' || ag.control !== 'ai' || !ag.visible || ag.speed > 0.1) continue;
      const it = treeAt(folk, ag.x + Math.sin(ag.yaw) * 0.9, ag.z + Math.cos(ag.yaw) * 0.9, 1.1);
      if (!it) continue;
      const n = (this.hewn.get(it.id) ?? 20 * hash01(it.id, day)) + 1;
      this.hewn.set(it.id, n);
      if (n < 34 + 14 * it.scale || this.wait > 0 || this.today >= A_DAY) continue;
      this.fell(it, ag.personId);
    }
  }

  fell(it: ScatterItem, by: PersonId): void {
    const folk = this.folk, f = this.falls.tree(it, by);
    if (!f) return;
    this.wait = APART; this.today++;
    this.hewn.delete(it.id);
    folk.sim.view.markFelled(it.id);
    folk.sim.events.emit('treeFelled', { id: it.id, x: it.x, z: it.z, scale: it.scale, kind: it.kind, by });
    const ag = folk.zone?.agent(by);
    if (!ag) return;
    // he stands back and watches it go, then trims it where it lies
    const back = Math.atan2(ag.x - it.x, ag.z - it.z), at = { x: it.x + Math.sin(f.dir) * f.h * 0.3 + Math.cos(f.dir) * 1.1, z: it.z + Math.cos(f.dir) * f.h * 0.3 - Math.sin(f.dir) * 1.1 };
    folk.give(by, Prio.Fire, [
      { kind: 'goto', x: ag.x + Math.sin(back) * 2, z: ag.z + Math.cos(back) * 2, main: 'axe' },
      { kind: 'perform', anim: 'idle', mainHand: 'axe', seconds: Math.max(1, f.land - 0.5), yaw: f.dir },
      { kind: 'goto', ...at, main: 'axe' },
      { kind: 'perform', anim: 'work_axe', mainHand: 'axe', seconds: 14, yaw: f.dir - Math.PI / 2 },
    ]);
  }
}
