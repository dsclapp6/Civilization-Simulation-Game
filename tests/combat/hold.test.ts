// Taking a place (docs/WAR.md §Taking a place): combat/hold.ts, the capture meter, a village taken with the hero's own men.
import { describe, expect, it } from 'vitest';
import { R, S } from '../../src/combat/fighter';
import { TAKE_SHARE, TAKE_WITH_LORD, holdStatus } from '../../src/combat/hold';
import type { FightResult } from '../../src/sim/wave3';
import { holdLine } from '../../src/ui/hud/battle';
import { stepFor } from './helpers';
import { storm, type Storm } from './stormHelpers';

const setUp = (seed: string, def = { archers: 2, foot: 18 }, att = { archers: 4, foot: 26 }): Storm => {
  const t = storm(seed, att, def, { rams: 0, ladders: 0 });
  return t;
};
/** Takes n of the garrison (not the lord) out of the fight. */
const fell = (t: Storm, n: number, spare = 0): void => {
  const a = t.r.combat.arena;
  for (const id of t.defenders) {
    if (n <= 0) return;
    const f = a.fighterOf(id)!;
    if (!f.active || id === spare) continue;
    f.set(S.Yield, 'kneel'); f.yielded = true;
    n--;
  }
};

describe('taking a place', () => {
  it('nine in ten of the garrison down with more besiegers standing takes it; the rest throw down their arms', () => {
    const t = setUp('hold-share');
    const a = t.r.combat.arena, fight = a.fights.get(t.id)!;
    let res: FightResult | null = null;
    t.r.sim.events.on('fightEnded', (r) => { if (r.id === t.id) res = r; });
    stepFor(t.r.sim, 13);
    fell(t, 17); // 17 of 20: 85 in a hundred
    expect(holdStatus(fight)!.down).toBeCloseTo(0.85);
    expect(holdStatus(fight)!.need).toBe(TAKE_SHARE);
    stepFor(t.r.sim, 1.2);
    expect(res).toBeNull();
    fell(t, 1);
    const left = t.defenders.map((id) => a.fighterOf(id)!).filter((f) => f.active);
    stepFor(t.r.sim, 1.2);
    expect(res!.winner).toBe('house:1');
    expect(res!.taken).toBe('garrison');
    for (const f of left) expect(f.person!.death, 'those who gave up live').toBeFalsy();
  });

  it('with fewer men standing than they have, it is not taken', () => {
    const t = setUp('hold-few');
    const a = t.r.combat.arena, fight = a.fights.get(t.id)!;
    stepFor(t.r.sim, 13);
    for (const id of t.attackers.slice(1)) { const f = a.fighterOf(id)!; f.set(S.Yield, 'kneel'); f.yielded = true; }
    fell(t, 18);
    const s = holdStatus(fight)!;
    expect(s.mine).toBeLessThanOrEqual(s.theirs);
    stepFor(t.r.sim, 0.5);
    expect(a.fights.has(t.id)).toBe(true);
  });

  it('the lord keeps before his hall with two men; beat him and half the garrison, and the place is yours', () => {
    const t = setUp('hold-lord');
    // (the lord is named by the war module: here the storm is begun again with one)
    const a = t.r.combat.arena;
    a.endFight(a.fights.get(t.id)!, 'dispersed');
    stepFor(t.r.sim, 0.2);
    const lord = t.defenders[5], at = { x: t.fort.cx - 6, z: t.fort.cz - 14 };
    const id = t.r.combat.engage([{ faction: 'house:1', people: t.attackers }, { faction: 'house:2', people: t.defenders }],
      { at: t.setup.camp, reason: 'storm', yieldAllowed: true, siege: { ...t.setup, lord, lordAt: at } });
    const fight = a.fights.get(id)!, f = a.fighterOf(lord)!;
    expect(fight.hold!.lord).toBe(f);
    const guards = t.defenders.map((x) => a.fighterOf(x)!).filter((x) => x.role === R.Guard);
    expect(guards).toHaveLength(3);
    for (const g of guards) expect(Math.hypot(g.x - at.x, g.z - at.z)).toBeLessThan(3);
    stepFor(t.r.sim, 13);
    // nobody has come near: he is where he was
    expect(Math.hypot(f.x - at.x, f.z - at.z)).toBeLessThan(3);
    expect(holdStatus(fight)!.lord).toBe('holds');
    let res: FightResult | null = null;
    t.r.sim.events.on('fightEnded', (r) => { if (r.id === id) res = r; });
    fell(t, 11, lord);
    stepFor(t.r.sim, 1.2);
    expect(res).toBeNull();
    f.set(S.Yield, 'kneel'); f.yielded = true;
    expect(holdStatus(fight)!.need).toBe(TAKE_WITH_LORD);
    stepFor(t.r.sim, 1.2);
    expect(res!.taken).toBe('lord');
  });

  it('the meter says it in words, for either side', () => {
    const s = { down: 0.42, need: 0.9, needWithLord: 0.5, mine: 30, theirs: 12, lord: 'holds' as const, lordName: 'Sir Hugh', x: 0, z: 0 };
    expect(holdLine(s, true)).toEqual({ garrison: 'Garrison broken 42% of 90%', men: '30 of yours to 12', lord: 'or beat Sir Hugh and 50%', short: false });
    expect(holdLine(s, false).men).toBe('12 of yours to 30');
    expect(holdLine({ ...s, lord: 'beaten', need: 0.5 }, true).lord).toContain('50% is enough');
    expect(holdLine({ ...s, mine: 10 }, true).short).toBe(true);
  });
});
