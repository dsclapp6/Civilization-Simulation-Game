// A place that hears of a host coming against it (sim/military/answer.ts; docs/WAR.md §Word of a host).
import { describe, expect, it } from 'vitest';
import { militaryContext } from '../../../src/sim/military';
import { answers, behindWalls, hopeAgainst } from '../../../src/sim/military/answer';
import { checkContacts, defendersOf } from '../../../src/sim/military/battle';
import { declareWar, fakeCombat, fakePolitics, milSim } from './helpers';

function coming(seed: string) {
  const { sim, mil } = milSim({ seed });
  const pol = fakePolitics(sim);
  fakeCombat(sim, 0.5);
  const M = militaryContext(sim);
  const [ka, kb] = [...sim.state.houses.values()].filter((h) => h.kind === 'royal').map((h) => h.id);
  const castle = sim.world.settlements.find((s) => s.kind === 'castle' && M.realm.root(M.realm.lordHouse(s.id)) === kb)!;
  const w = declareWar(pol, sim, [ka], [kb]);
  M.data.wars[String(w.id)] = Math.floor(sim.absDay);
  const id = mil.raiseArmy(ka, 'war', { vassals: true, war: w.id });
  const e = M.army(id)!;
  mil.order(id, { kind: 'siege', settlement: castle.id });
  return { sim, mil, M, castle, e, h: M.realm.holderOf(castle.id) };
}

describe('word of a host', () => {
  it('the lord of the place calls men in, no more than the host has, and they guard it', () => {
    const { M, castle, e } = coming('answer-a');
    expect(e.men.length).toBeGreaterThan(29);
    const before = defendersOf(M, castle.id, M.realm.holderOf(castle.id)).people.length;
    answers(M);
    const x = M.data.answers![0], d = M.army(x.army)!;
    expect(x.sid).toBe(castle.id);
    expect(d.men.length).toBeGreaterThan(5);
    expect(d.men.length).toBeLessThanOrEqual(e.men.length);
    d.task = 'garrison'; d.x = castle.x; d.z = castle.z;
    expect(defendersOf(M, castle.id, x.h).people.length).toBeGreaterThan(before);
    answers(M);
    expect(M.data.answers!.length).toBe(1); // once only
  });

  it('behind walls nobody meets them in the open; in the field they march out to ground on the road', () => {
    const { M, castle, e } = coming('answer-b');
    answers(M);
    const x = M.data.answers![0], d = M.army(x.army)!;
    d.task = 'garrison'; d.x = castle.x; d.z = castle.z; e.task = 'march'; e.x = castle.x + 60; e.z = castle.z;
    x.how = 'walls';
    expect(behindWalls(M, d)).toBe(true);
    checkContacts(M);
    expect(d.engaged).toBe(0);
    x.how = 'field'; e.x = castle.x + 1500; d.intent = 'hold';
    answers(M);
    if (x.x !== undefined) { expect(d.task).toBe('march'); expect(Math.hypot(x.x - castle.x, x.z! - castle.z)).toBeGreaterThan(200); } else expect(x.how).toBe('walls');
  });

  it('a host that finds far too many within turns back; when it is gone the men go home', () => {
    const { M, castle, e } = coming('answer-c');
    answers(M);
    const x = M.data.answers![0], d = M.army(x.army)!;
    e.task = 'march'; e.x = castle.x + 400; e.z = castle.z;
    e.men.length = 8; e.units = e.units.slice(0, 8);
    d.task = 'garrison'; d.x = castle.x; d.z = castle.z;
    expect(hopeAgainst(M, e, castle.id)).toBeLessThan(0.5);
    answers(M);
    expect(e.intent).toBe('return');
    answers(M);
    expect(M.data.answers!.length).toBe(0);
    expect(d.guards).toBeUndefined(); expect(d.intent).toBe('return');
  });
});
