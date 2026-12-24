// Getting away (docs/ROADS.md §Riding away): a man on a horse is not held by a fight he does not want; one on foot gets clear if he can
// put the ground between them; a duel and a battle are not left by walking off.
import { describe, expect, it } from 'vitest';
import type { FightResult } from '../../src/sim/wave3';
import { adultMen, combatRig, setStats, stepFor } from './helpers';

function robbers(seed: string, reason: string, gap: number) {
  const r = combatRig({ seed, player: true });
  const men = adultMen(r.sim, 3, 20, 35);
  men.forEach((p) => setStats(p, { agi: 9, end: 9 }));
  const me = r.sim.state.persons.get(r.sim.state.run.playerId)!;
  r.player!.placeAt(0, 0, 0);
  men.forEach((p, i) => { r.zone.summon!(p.id, (i - 1) * 2, gap, Math.PI); if (!r.zone.agent(p.id)) r.zone.addAgent(p.id, (i - 1) * 2, gap); });
  const out: FightResult[] = [];
  r.sim.events.on('fightEnded', (e) => { out.push(e as FightResult); });
  const id = r.combat.engage([{ faction: 'player', people: [me.id] }, { faction: 'bandits', people: men.map((p) => p.id) }], { at: { x: 0, z: 0 }, reason });
  expect(id).toBeGreaterThan(0);
  /** He goes off at so many metres a second. */
  const go = (speed: number, seconds: number): void => {
    for (let t = 0; t < seconds * 4 && !out.length; t++) { const b = r.player!.body()!; r.player!.placeAt(b.x, b.z - speed / 4, Math.PI); stepFor(r.sim, 0.25); }
  };
  return { ...r, me, men, out, id, go };
}

describe('getting away', () => {
  it('a rider gallops clear of them: the fight is over, nobody has won it, and they are left behind', () => {
    const t = robbers('ride-1', 'highwaymen', 12);
    t.go(11, 20);
    expect(t.out).toHaveLength(1);
    expect(t.out[0].escaped).toBe(true);
    expect(t.out[0].winner).toBeNull();
    expect(t.combat.isFighting(t.me.id)).toBe(false);
    expect(t.me.death).toBeFalsy();
  });

  it('one who only backs off a little is still in it', () => {
    const t = robbers('ride-2', 'highwaymen', 6);
    t.go(0.5, 6);
    expect(t.out).toHaveLength(0);
    expect(t.combat.isFighting(t.me.id)).toBe(true);
  });

  it('a duel is not left by walking away from it', () => {
    const t = robbers('ride-3', 'duel', 12);
    t.go(11, 14);
    expect(t.out.some((r) => r.escaped)).toBe(false);
  });
});
