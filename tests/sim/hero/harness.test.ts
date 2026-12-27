// What a horse wears (src/sim/hero/mounts.ts), and what is worth saying to whom (src/ui/core/relevance.ts).
import { describe, expect, it } from 'vitest';
import { newSim } from '../helpers';
import type { HeroCore } from '../../../src/sim/hero/campaign';
import * as M from '../../../src/sim/hero/mounts';
import type { HeroSave } from '../../../src/sim/hero/types';
import { actTier, split, talkTier, type Who } from '../../../src/ui/core/relevance';

describe('horse gear', () => {
  it('is bought from a stable, worn at once, changes what she is, and comes off again', () => {
    const sim = newSim({ seed: 'harness-1' });
    const me = sim.state.persons.get(sim.state.run.playerId)!;
    me.money = 2000;
    const d = { v: 1, person: me.id, cls: 'knight', level: 9, home: me.settlement, mount: 1 } as unknown as HeroSave;
    const H = { sim, day: 1, data: () => d, me: () => me, notify: () => {}, touch: () => {} } as unknown as HeroCore;
    const town = sim.world.settlements.find((s) => s.kind === 'town' || s.kind === 'city') ?? sim.world.settlements[0];
    const bare = M.horseNow(H)!;
    expect(bare.armor).toBeNull();
    const sold = M.harnessForSale(H, town.id).map((o) => o.item.id);
    for (const id of ['quilt', 'mail', 'war_saddle', 'saddlebags']) expect(sold).toContain(id);
    const o = M.harnessForSale(H, town.id).find((x) => x.item.id === 'mail')!, had = me.money;
    expect(M.buyHarness(H, town.id, 'mail').ok).toBe(true);
    expect(had - me.money).toBeCloseTo(o.price, 5);
    expect(M.buyHarness(H, town.id, 'mail').ok).toBe(false);
    M.buyHarness(H, town.id, 'war_saddle'); M.buyHarness(H, town.id, 'saddlebags');
    const now = M.horseNow(H)!;
    expect(now.hp).toBe(bare.hp + 120); expect(now.armor).toBe('mail'); expect(now.hold).toBe(0.5); expect(now.bag).toBe(6);
    expect(now.speed).toBeLessThan(bare.speed);
    M.wearHarness(H, 'mail');
    expect(M.horseNow(H)!.hp).toBe(bare.hp);
  });
});

describe('what is worth saying to whom', () => {
  const who = (w: Partial<Who>): Who => ({ career: 'farmer', noble: false, clergy: false, child: false, kin: false, opinion: 0, hero: true, ...w });
  it('trade first with a dealer, not at all with a lord or a child', () => {
    expect(talkTier('econ.trade', true, who({ career: 'merchant' }))).toBe(0);
    expect(talkTier('econ.trade', true, who({}))).toBe(1);
    expect(talkTier('econ.trade', true, who({ noble: true }))).toBe(2);
    expect(actTier('trade.person', true, who({ child: true }))).toBe(2);
    expect(actTier('spar', true, who({ career: 'knight' }))).toBe(0);
    expect(actTier('spar', true, who({}))).toBe(2);
  });
  it('keeps the rest a click away, and never shows an empty page', () => {
    const t = (n: number) => n as 0 | 1 | 2;
    expect(split([0, 1, 1, 2], t, false)).toEqual({ shown: [0], more: 2 });
    expect(split([0, 1, 1, 2], t, true)).toEqual({ shown: [0, 1, 1], more: 0 });
    expect(split([1, 2], t, false)).toEqual({ shown: [1], more: 0 });
  });
});
