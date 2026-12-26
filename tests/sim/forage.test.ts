// What lies and grows for the taking (sim/wilds/things.ts): every bush, apple and root of the map can be picked wherever it stands, and
// spent arrows go back into the quiver of whoever walks over them.
import { describe, expect, it } from 'vitest';
import { installStanding } from '../../src/sim/standing';
import { installWilds } from '../../src/sim/wilds';
import { BUSH_ID, FORAGE, FORAGE_ID } from '../../src/sim/wilds/things';
import { CAMP_ID } from '../../src/sim/wilds/camps';
import { BED_ID } from '../../src/sim/wilds/nights';
import { HEARTH_ID } from '../../src/sim/wilds/tribes';
import { BARRICADE_ID } from '../../src/sim/wilds/fronts';
import { CARCASS_ID } from '../../src/sim/wilds/things';
import { Projectiles } from '../../src/combat/projectiles';
import { combatRig } from '../combat/helpers';

const SPAN = 4096 * 4096 * 8;

describe('forage', () => {
  it('no bush or root shares its number with a camp, a bed or a carcass', () => {
    const mine: Array<[number, number]> = [[BUSH_ID, BUSH_ID + SPAN], [FORAGE_ID, FORAGE_ID + SPAN]];
    expect(mine[0][1]).toBeLessThanOrEqual(mine[1][0]);
    for (const other of [CAMP_ID, BED_ID, HEARTH_ID, BARRICADE_ID]) for (const [a] of mine) expect(other + 5_000_000).toBeLessThan(a);
    expect(mine[1][1]).toBeLessThan(CARCASS_ID);
  });

  it('whatever is shown near a village can be picked, once', () => {
    const r = combatRig({ seed: 'forage1', player: true, preset: 'small' });
    const standing = installStanding(r.sim);
    const wilds = installWilds(r.sim, { economy: r.economy, social: r.social, zone: r.zone, player: r.player }, standing);
    const me = r.sim.state.persons.get(r.sim.state.run.playerId)!;
    const seen = new Map<number, { id: number; x: number; z: number }>();
    for (const s of r.sim.world.settlements.slice(0, 60)) wilds.things.forageNear(s.x, s.z, s.radius + 260, (f) => { if (!seen.has(f.kind)) seen.set(f.kind, f); });
    expect(seen.size).toBeGreaterThan(0);
    for (const [kind, f] of seen) {
      const target = { kind: 'item' as const, id: f.id };
      const list = r.sim.actions.list(me.id, target);
      const o = list.find((q) => q.id === 'wilds.forage');
      expect(o, FORAGE[kind].label).toBeDefined();
      expect(wilds.near(f.x, f.z, 2).some((w) => w.id === f.id)).toBe(true);
      wilds.things.pick(f.id);
      expect(r.sim.actions.list(me.id, target).some((q) => q.id === 'wilds.forage')).toBe(false);
    }
  });

  it('spent arrows are taken up from the ground, not those of a match', () => {
    const p = new Projectiles();
    const shot = (id: number, x: number, over: object = {}) => ({ id, kind: 'arrow', x, y: 0.1, z: 0, vx: 0, vy: 0, vz: 0, shooter: 1, side: 0, fight: 0, dmg: 1, age: 1, stuck: true, inBody: false, stuckAge: 2, ...over }) as never;
    p.landed.push(shot(1, 0.5), shot(2, 0.9), shot(3, 6), shot(4, 0.2, { straw: true }), shot(5, 0.1, { kind: 'bolt' }));
    expect(p.gather(0, 0, 0, 1.25)).toEqual({ arrow: 2, bolt: 1 });
    expect(p.landed.map((s) => s.id).sort()).toEqual([3, 4]);
    expect(p.gather(0, 0, 0, 1.25)).toBeNull();
  });
});
