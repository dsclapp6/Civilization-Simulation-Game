// Those the hero's tale still needs (sim/hero/story.ts sets `flags.needed`): brought to death's door by age, sickness or a blow, and back.
import { describe, expect, it } from 'vitest';
import { killPerson } from '../../src/sim/succession';
import { newSim } from './helpers';

describe('somebody the tale needs', () => {
  it('does not die of it, whatever it is; once the tale has done with him he does', () => {
    const sim = newSim({ seed: 'needed-1' });
    const p = [...sim.state.persons.values()].find((x) => !x.death && x.id !== sim.state.run.playerId && x.rankTier >= 5)!;
    const ctx = (sim as unknown as { ctx?: Parameters<typeof killPerson>[0] }).ctx ?? (sim as unknown as Parameters<typeof killPerson>[0]);
    p.flags.needed = true;
    p.health.hp = 0.01;
    for (const cause of ['old_age', 'battle', 'accident'] as const) killPerson(ctx, p, cause as Parameters<typeof killPerson>[2], sim.absDay);
    expect(p.death).toBeFalsy();
    expect(p.health.hp).toBeGreaterThanOrEqual(0.2);
    expect(p.health.conditions.some((c) => c.fatal)).toBe(false);
    delete p.flags.needed;
    killPerson(ctx, p, 'accident', sim.absDay);
    expect(p.death).toBeTruthy();
  });
});
