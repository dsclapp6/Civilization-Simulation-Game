// Men who come out of the dark at one man (docs/HERO.md §Nights, §The wild tribes): a handful made round the player for the occasion, who
// fall on him at once and are gone when it is over and he has left them behind. Nothing of them is saved.
import { hash01 } from '../../core/math';
import type { CareerId } from '../careers';
import { createPerson } from '../people';
import { NONE, type PersonId } from '../state';
import type { Simulation } from '../sim';
import type { Wave3Deps } from '../wave3deps';
import { robberLevel } from './parties';

export type RaidKind = 'robbers' | 'tribe' | 'watch';
export interface Raid { id: number; kind: RaidKind; men: PersonId[]; fight: number; t: number; x: number; z: number; /** They were beaten: every one of them. */ beaten: boolean; /** What they took off him, told once. */ done: boolean }
export interface RaidOrder { kind: RaidKind; n: number; level?: number; dist?: number; from?: number; career?: CareerId; arms?: readonly string[]; dress?: (p: import('../state').Person, i: number) => void; engage?: boolean; /** round this spot, not round him */ at?: { x: number; z: number }; bearing?: number }

export class Raiders {
  readonly raids: Raid[] = [];
  private seq = 1;
  private slow = 0;
  /** Told when a raid is over: all beaten, or he is down or away. */
  onEnd: ((r: Raid) => void) | null = null;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps) {}

  /** They stand up out of the grass round him and come at him. Null when there is no ground for them. */
  fall(o: RaidOrder): Raid | null {
    const pb = this.deps.player?.body(), zone = this.deps.zone, st = this.sim.state;
    if (!pb || !zone?.summon || !zone.nav) return null;
    const b = o.at ?? pb;
    const rng = this.sim.rng('raiders'), w = this.sim.world;
    const land = o.level ?? this.sim.services.hero?.landLevel?.(b.x, b.z) ?? 2;
    const near = w.settlements[o.from ?? w.nearestSettlement(b.x, b.z).id];
    const men: PersonId[] = [], out = { x: 0, z: 0 };
    const a0 = o.bearing ?? rng.range(0, Math.PI * 2), r0 = o.dist ?? 12;
    for (let i = 0; i < o.n; i++) {
      let at: { x: number; z: number } | null = null;
      for (let k = 0; k < 10 && !at; k++) {
        const a = a0 + (i - (o.n - 1) / 2) * (o.at ? (Math.PI * 2) / o.n : 0.35) + (k % 2 ? 1 : -1) * k * 0.3, r = r0 + rng.range(-1.5, 2.5);
        const x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r;
        if (w.waterSurfaceAt(x, z) !== null) continue;
        if (zone.nav.walkable(x, z)) at = { x, z }; else if (zone.nav.nearestWalkable(x, z, 4, out)) at = { x: out.x, z: out.z };
      }
      if (!at) continue;
      const p = createPerson(st, rng, {
        culture: near.culture, sex: 'm', age: rng.range(19, 46), day: this.sim.absDay, settlement: near.id, settlementName: near.name, house: NONE,
        career: o.career ?? 'outlaw', stage: 1, tier: o.kind === 'watch' ? 3 : 1, estate: 'free',
      });
      p.flags.camp = true; p.flags.road = true;
      p.lvl = o.kind === 'watch' ? Math.max(1, Math.round(land + rng.range(-1, 2))) : robberLevel(rng, land, i === 0 && o.n > 2);
      const arms = o.arms ?? ['sword', 'war_axe', 'spear', 'dagger'];
      const arm = arms[Math.floor(hash01(p.id, 4) * arms.length)];
      p.inventory[arm] = Math.max(1, p.inventory[arm] ?? 0);
      o.dress?.(p, i);
      st.touch(p);
      zone.summon(p.id, at.x, at.z, Math.atan2(b.x - at.x, b.z - at.z), { main: arm as never });
      men.push(p.id);
    }
    if (!men.length) return null;
    const r: Raid = { id: this.seq++, kind: o.kind, men, fight: 0, t: 0, x: b.x, z: b.z, beaten: false, done: false };
    this.raids.push(r);
    if (o.engage !== false) this.attack(r);
    return r;
  }

  attack(r: Raid): void {
    const b = this.deps.player?.body();
    if (!b || r.fight) return;
    r.fight = this.sim.services.combat?.engage([{ faction: 'player', people: [this.sim.state.run.playerId] }, { faction: r.kind === 'watch' ? 'defenders' : 'highwaymen', people: r.men }], { at: { x: b.x, z: b.z }, reason: r.kind === 'watch' ? 'assault' : 'highwaymen' }) ?? 0;
  }

  able(r: Raid): PersonId[] { return r.men.filter((id) => { const p = this.sim.state.persons.get(id); return !!p && !p.death && !p.flags.captive && p.health.hp > 0.12; }); }

  step(dt: number): void {
    this.slow -= dt;
    if (this.slow > 0 || !this.raids.length) return;
    this.slow = 0.5;
    const b = this.deps.player?.body(), combat = this.sim.services.combat;
    for (let i = this.raids.length - 1; i >= 0; i--) {
      const r = this.raids[i];
      r.t += 0.5;
      const on = r.men.some((m) => combat?.isFighting(m));
      if (r.fight && !on && !r.done && r.t > 2) { r.done = true; r.beaten = this.able(r).length === 0; this.onEnd?.(r); if (!r.beaten) for (const m of this.able(r)) this.deps.zone?.command(m, { kind: 'flee', from: { x: r.x, z: r.z } }); }
      const far = !b || !r.men.some((m) => { const a = this.deps.zone?.agent(m); return a && Math.hypot(a.x - b.x, a.z - b.z) < (r.fight ? 90 : 210); });
      if (!on && (r.done || r.t > 5) && far) this.drop(i);
    }
  }

  private drop(i: number): void {
    const r = this.raids[i];
    for (const m of r.men) { this.deps.zone?.dismiss?.(m); const p = this.sim.state.persons.get(m); if (p && !p.death && !p.flags.captive) this.sim.state.forgetPerson(p); }
    this.raids.splice(i, 1);
  }

  clear(): void { while (this.raids.length) this.drop(this.raids.length - 1); }
}
