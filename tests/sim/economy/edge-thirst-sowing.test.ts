// The played tasks: the blade's edge and the grindstone (sim/edge.ts), thirst and the drink (needs.ts), and the sower's hand
// (work-farm.ts): what the mini-game hand does to the result.
import { describe, expect, it } from 'vitest';
import { EDGE_DEFAULT, WHETSTONE_MAX, edgeFactor, edgeOf, grindResult, setEdge } from '../../../src/sim/edge';
import { THIRST_PER_HOUR } from '../../../src/sim/economy/needs';
import { sowHand, withHand } from '../../../src/sim/economy/work-farm';
import type { Household } from '../../../src/sim/state';
import { econSim, find, optionsFor, perform, playerOf } from './helpers';

describe('the edge of a blade', () => {
  it('bites as keen as it is: blunt glances, keen cuts deeper, the default is unchanged', () => {
    expect(edgeFactor(EDGE_DEFAULT)).toBeCloseTo(1, 6);
    expect(edgeFactor(0.2)).toBeLessThan(0.8);
    expect(edgeFactor(1)).toBeGreaterThan(1.04);
  });

  it('a steady grind gives a keen edge, a shaky one burns it, and an unplayed one a fair edge', () => {
    expect(grindResult(0.4, 1, 1).edge).toBeCloseTo(1, 6);
    expect(grindResult(0.4, 0.7, 1).edge).toBeGreaterThan(0.8);
    const burned = grindResult(0.6, 0.2, 1);
    expect(burned.burned).toBe(true);
    expect(burned.edge).toBeLessThan(0.6);
    expect(grindResult(0.4, -1, WHETSTONE_MAX).edge).toBeCloseTo(WHETSTONE_MAX * 0.88, 6);
    // a grind never makes a good edge worse unless the hand shook
    expect(grindResult(0.95, -1, WHETSTONE_MAX).edge).toBe(0.95);
  });

  it('the whetstone is played: a steady hand through the bout leaves the best edge it can give', () => {
    const { sim } = econSim({ seed: 'edge1' });
    const me = playerOf(sim);
    setEdge(sim.state, me.id, 0.3);
    const opt = find(optionsFor(sim, { kind: 'self' }), 'edge.hone')!;
    expect(opt.enabled).toBe(true);
    expect(sim.actions.start(me.id, opt).ok).toBe(true);
    for (let i = 0; i < 8; i++) sim.actions.perform(me.id, 1);
    for (let g = 0; sim.actions.active(me.id) && g < 20 * 30; g++) sim.step(1 / 20);
    expect(edgeOf(sim.state, me.id)).toBeCloseTo(WHETSTONE_MAX, 2);
    // already as sharp as a whetstone makes it: nothing to do
    const again = find(optionsFor(sim, { kind: 'self' }), 'edge.hone')!;
    expect(again.enabled).toBe(false);
  });
});

describe('thirst', () => {
  it('drains through the waking hours; water at home or the well slakes it; ale in the pack slakes it too', () => {
    const { sim, eco } = econSim({ seed: 'thirst1' });
    const me = playerOf(sim);
    me.needs.thirst = 1;
    const t0 = sim.absDay;
    // to the late morning: no table between eight and noon
    const start = Math.floor(t0) + 8 / 24 + 0.001;
    if (sim.absDay < start) sim.advanceHours(Math.ceil((start - sim.absDay) * 24));
    me.needs.thirst = 1;
    sim.advanceHours(4);
    expect(me.needs.thirst!).toBeLessThan(1 - THIRST_PER_HOUR * 3);
    me.needs.thirst = 0.2;
    const hh = sim.state.households.get(me.household) as Household;
    const water = find(optionsFor(sim, { kind: 'building', id: hh.home }), 'drink.water');
    expect(water?.enabled).toBe(true);
    expect(perform(sim, water!).ok).toBe(true);
    expect(me.needs.thirst).toBe(1);
    // ale from the pack
    me.needs.thirst = 0.3;
    me.inventory.ale = 1;
    const ale = optionsFor(sim, { kind: 'self' }).find((o) => o.id.startsWith('eat.ale'));
    expect(ale?.enabled).toBe(true);
    expect(perform(sim, ale!).ok).toBe(true);
    expect(me.needs.thirst!).toBeGreaterThan(0.8);
    void eco;
  });

  it('a thirsty body works slower', async () => {
    const { needsFactor } = await import('../../../src/sim/economy/needs');
    const { sim } = econSim({ seed: 'thirst2' });
    const me = playerOf(sim);
    me.needs = { hunger: 1, rest: 1, warmth: 1, mood: 1, thirst: 1 };
    const ok = needsFactor(me);
    me.needs.thirst = 0.15;
    expect(needsFactor(me)).toBeLessThan(ok);
    me.needs.thirst = 0.02;
    expect(needsFactor(me)).toBeLessThan(0.7);
  });
});

describe('the sower\'s hand', () => {
  it('decides how much of the seed takes: a perfect sowing beats an unplayed one, a clumsy one loses much', () => {
    expect(sowHand(-1)).toBeCloseTo(0.9, 6);
    expect(sowHand(1)).toBeGreaterThan(sowHand(-1));
    expect(sowHand(0)).toBeLessThan(0.6);
  });

  it('carries into the care of every bout on the strip (unplayed: as before)', () => {
    expect(withHand(0.7, -1)).toBe(0.7);
    expect(withHand(0.7, 1)).toBeGreaterThan(0.7);
    expect(withHand(0.7, 0)).toBeLessThan(0.7);
  });
});
