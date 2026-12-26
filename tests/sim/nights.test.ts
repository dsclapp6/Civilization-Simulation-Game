// Where he sleeps and who finds him (src/sim/wilds/nights.ts), the fish (waters.ts), and the men who come out of the dark (raiders.ts).
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../src/agents';
import { installCombat } from '../../src/combat';
import { installPlayer } from '../../src/player';
import { tiredFactor } from '../../src/player/movement';
import { installEconomy } from '../../src/sim/economy';
import { installHero } from '../../src/sim/hero';
import { installSocial } from '../../src/sim/social';
import { installWilds, type WildsRuntime } from '../../src/sim/wilds';
import { biteOf, hideOf } from '../../src/sim/wilds/waters';
import type { StandingApi } from '../../src/sim/wave3';
import { newSim } from './helpers';

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  installCombat(sim, { economy, social, zone, player });
  installHero(sim, { economy, social, zone, player });
  const standing = { of: () => ({ score: 0, reasons: [], band: 'plain' }), greeting: () => undefined, change: () => {} } as unknown as StandingApi;
  const wilds = installWilds(sim, { economy, social, zone, player }, standing as never) as unknown as WildsRuntime;
  sim.services.wilds = wilds as never;
  sim.step(0.05);
  return { sim, zone, player, me: sim.state.persons.get(sim.state.run.playerId)!, wilds };
}
const g = rig('night-1');
/** A dry spot out in the wild; the small map has no woods, so the wood is put there. */
function spot(): { x: number; z: number } {
  const w = g.sim.world;
  w.forestAt = () => 0.8;
  for (let x = 80; x < w.size - 80; x += 23) for (let z = 80; z < w.size - 80; z += 23) {
    if (!w.settlementAt(x, z) && w.waterSurfaceAt(x, z) === null && Number.isFinite(w.walkCostAt(x, z))) return { x, z };
  }
  throw new Error('no dry ground');
}

describe('nights', () => {
  it('the ground he chooses says how safe it is, and the bed how well he wakes', () => {
    const wood = spot();
    g.player.placeAt(wood.x, wood.z);
    const bare = g.wilds.nights.berth()!;
    expect(bare.kind).toBe('ground');
    expect(bare.why).toContain('Hidden among the trees');
    g.wilds.nights.beds().push({ id: 1, x: wood.x + 1, z: wood.z, yaw: 0, until: g.sim.absDay + 2 });
    const brush = g.wilds.nights.berth()!;
    expect(brush.kind).toBe('brush');
    expect(brush.rest).toBeGreaterThan(bare.rest);
    expect(brush.risk).toBeCloseTo(bare.risk, 5);
    expect(brush.risk).toBeLessThan(0.45);
  });

  it('men find him in a bad place: he wakes in the night with them on him; in a safe one he wakes at dawn', () => {
    const w = spot();
    g.player.placeAt(w.x, w.z);
    g.me.needs.rest = 0.2;
    const n = g.wilds.nights, real = n.berth.bind(n);
    n.berth = () => ({ ...real()!, risk: 9 });
    expect(g.sim.dispatch({ type: 'sleep' }).ok).toBe(true);
    for (let i = 0; i < 600 && g.sim.clock.skip; i++) g.sim.step(0.05);
    expect(g.wilds.raiders.raids).toHaveLength(1);
    expect(g.sim.services.combat!.isFighting(g.me.id)).toBe(true);
    expect(g.me.needs.rest).toBeLessThan(0.95);
    n.berth = () => ({ ...real()!, risk: 0 });
    const r = rig('night-2');
    r.me.needs.rest = 0.2;
    r.wilds.nights.berth = () => ({ kind: 'bed', label: '', rest: 1, risk: 0, word: '', why: [] });
    r.sim.dispatch({ type: 'sleep' });
    for (let i = 0; i < 900 && r.sim.clock.skip; i++) r.sim.step(0.05);
    expect(r.wilds.raiders.raids).toHaveLength(0);
    expect(r.me.needs.rest).toBe(1);
  });

  it('a tired man has less breath, a rested one all of it', () => {
    expect(tiredFactor(1)).toBe(1); expect(tiredFactor(0.5)).toBe(1); expect(tiredFactor(0.2)).toBeCloseTo(0.7, 5); expect(tiredFactor(0)).toBe(0.5);
  });

  it('the big fish grow with the land', () => {
    expect(biteOf('pike', 20)).toBeGreaterThan(biteOf('pike', 2) * 2);
    expect(hideOf('shark', 5)).toBeGreaterThan(hideOf('pike', 5));
  });
});
