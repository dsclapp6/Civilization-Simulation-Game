// The story's own rules in the arena (owner's pass, Dec 2026; src/sim/hero/story.ts): a bout between friends is fought with the flat and
// ends when one has had enough, with nobody bled; the tale's own people are brought down, never killed; mending makes them whole.
import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../../src/core/time';
import { adultMen, combatRig, setStats } from './helpers';

function fight(reason: string, seed: string, tale = false): { deadA: boolean; deadB: boolean; winner: string | null; blows: number; mortal: number; rig: ReturnType<typeof combatRig>; ids: [number, number] } {
  const r = combatRig({ seed });
  const [a, b] = adultMen(r.sim, 2);
  for (const p of [a, b]) { setStats(p, { str: 14, agi: 12, end: 12 }); p.career = 'soldier' as never; p.traits = []; p.skills.melee = 1500; p.rankTier = 2; }
  if (tale) b.flags.tale = true;
  r.combat.arena.setKitOverride(a.id, { weapon: 'sword', armour: [] });
  r.combat.arena.setKitOverride(b.id, { weapon: tale ? 'knife' : 'sword', armour: [] });
  r.zone.addAgent(a.id, 1000, 1000);
  r.zone.addAgent(b.id, 1002, 1000);
  let winner: string | null = null, over = false;
  r.sim.events.on('fightEnded', (e) => { winner = e.winner; over = true; });
  let blows = 0, mortal = 0;
  const book = r.combat.arena.env.book;
  const real = book.inflict.bind(book);
  book.inflict = ((p: never, s: { damage: number; mortal: boolean }, ...rest: unknown[]) => { blows++; if (s.mortal) mortal++; return (real as (...x: unknown[]) => unknown)(p, s, ...rest); }) as unknown as typeof book.inflict;
  expect(r.combat.engage([{ faction: 'x', people: [a.id] }, { faction: 'y', people: [b.id] }], { at: { x: 1001, z: 1000 }, reason })).toBeGreaterThan(0);
  for (let i = 0; i < 120 / SIM_DT && !over; i++) r.sim.step(SIM_DT);
  expect(over).toBe(true);
  return { deadA: !!a.death, deadB: !!b.death, winner, blows, mortal, rig: r, ids: [a.id, b.id] };
}

describe('a bout', () => {
  it('takes more than one good blow, kills nobody, and somebody wins it', () => {
    for (const seed of ['bout1', 'bout2', 'bout3']) {
      const f = fight('bout', seed);
      expect(f.deadA || f.deadB, seed).toBe(false);
      expect(f.mortal, seed).toBe(0);
      expect(f.blows, seed).toBeGreaterThanOrEqual(3);
      expect(f.winner, seed).not.toBeNull();
      const { wounds, mend } = f.rig.combat;
      for (const id of f.ids) expect(wounds(id).every((w) => !w.bleeding), seed).toBe(true);
      for (const id of f.ids) { mend!(id); expect(wounds(id).length).toBe(0); expect(f.rig.sim.state.persons.get(id)!.health.hp).toBe(1); }
    }
  });
});

describe('the people of the tale', () => {
  it('fall in a fight to the death, and live', () => {
    for (const seed of ['tale1', 'tale2']) {
      const f = fight('story', seed, true);
      expect(f.deadB, seed).toBe(false);
      // he does not bleed out afterwards either
      for (let i = 0; i < 60 / SIM_DT; i++) f.rig.sim.step(SIM_DT);
      expect(f.rig.sim.state.persons.get(f.ids[1])!.death, seed).toBeNull();
    }
  });
});
