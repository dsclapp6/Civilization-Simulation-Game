// The village watch (docs/OUTFITS.md §Flags and livery): two of the lord's men stand by his standard at the green of a village,
// one in a hamlet, in his colours. They are made when somebody comes near and forgotten when he has gone, like the wardens of a
// town's gates (gates.ts), so the count of the people, their work and their bread are what they were.
import type { Simulation } from '../sim';
import { createPerson } from '../people';
import { NONE, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';

interface Post { settlement: number; x: number; z: number; yaw: number; men: PersonId[] }

/** Seen from this near the standard, and gone from a little farther (m); looked at this often (s). */
const SHOW = 120, HIDE = 160, TICK = 0.5;
/** Out of the pole's foot, either side of it (m). */
const SIDE = 1.5, AHEAD = 0.9;

export class Watch {
  private readonly posts = new Map<number, Post>();
  private slow = 0;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps) {}

  /** The men on watch in a place now (tests). */
  menOf(settlement: number): readonly PersonId[] { return this.posts.get(settlement)?.men ?? []; }

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0) return;
    this.slow = TICK;
    const b = this.deps.player?.body();
    const zone = this.deps.zone;
    if (!b || !zone?.summon) return;
    const combat = this.sim.services.combat;
    for (const [id, p] of this.posts) if (Math.hypot(p.x - b.x, p.z - b.z) > HIDE && !p.men.some((m) => combat?.isFighting(m))) this.hide(id, p);
    for (const s of this.sim.world.settlements) {
      if (s.kind !== 'village' && s.kind !== 'hamlet') continue;
      if (Math.hypot(s.x - b.x, s.z - b.z) > s.radius + SHOW) continue;
      let p = this.posts.get(s.id);
      if (!p) {
        const pole = this.sim.view.bannersOf(s.id).find((o) => o.form === 'standard');
        if (!pole || Math.hypot(pole.x - b.x, pole.z - b.z) > SHOW) continue;
        // they look out along the way he comes in by: from the middle of the place outwards
        p = { settlement: s.id, x: pole.x, z: pole.z, yaw: pole.yaw, men: [] };
        this.posts.set(s.id, p);
        const rng = this.sim.rng('wilds');
        for (let i = 0; i < (s.kind === 'village' ? 2 : 1); i++) {
          const q = createPerson(this.sim.state, rng, {
            culture: s.culture, sex: 'm', age: rng.range(20, 44), day: this.sim.absDay, settlement: s.id, settlementName: s.name, house: NONE,
            career: i === 0 ? 'man_at_arms' : 'soldier', stage: 1, tier: 2, estate: 'free',
          });
          q.flags.camp = true; q.flags.road = true;
          this.sim.state.touch(q);
          p.men.push(q.id);
        }
      }
      this.stand(p);
    }
  }

  private stand(p: Post): void {
    const zone = this.deps.zone!;
    const o = { x: 0, z: 0 };
    p.men.forEach((id, i) => {
      const q = this.sim.state.persons.get(id);
      if (!q || q.death || zone.agent(id)) return;
      const side = i % 2 ? SIDE : -SIDE, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
      let x = p.x + sin * AHEAD + cos * side, z = p.z + cos * AHEAD - sin * side;
      if (!zone.nav.walkable(x, z) && zone.nav.nearestWalkable(x, z, 4, o)) { x = o.x; z = o.z; }
      const off = i === 0 ? 'shield_heater' : 'none';
      zone.summon!(id, x, z, p.yaw, { main: 'spear', off });
      zone.command(id, { kind: 'perform', anim: 'idle', mainHand: 'spear', seconds: 1e7 });
    });
  }

  private hide(id: number, p: Post): void {
    for (const m of p.men) {
      this.deps.zone?.dismiss?.(m);
      const q = this.sim.state.persons.get(m);
      if (q && !q.death && !q.flags.captive) this.sim.state.forgetPerson(q);
    }
    this.posts.delete(id);
  }

  clear(): void { for (const [id, p] of this.posts) this.hide(id, p); }
}
