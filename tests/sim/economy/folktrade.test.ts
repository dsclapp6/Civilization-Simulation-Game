// Everyone deals a little, and districts differ (owner's request, Dec 2026): what people want and can spare, how deep their purse is, barter
// when the coin runs out, and prices and stalls that follow what a district has plenty of.
import { describe, expect, it } from 'vitest';
import { GOODS } from '../../../src/sim/economy/data';
import { folkDeal } from '../../../src/sim/economy/folktrade';
import { districtOf, plentyOf, regionFactor } from '../../../src/sim/economy/region';
import { ageYears, type Person } from '../../../src/sim/state';
import type { TradePartnerRef } from '../../../src/sim/actions';
import type { Econ } from '../../../src/sim/economy/core';
import { generateWorld } from '../../../src/world/generate';
import { econSim } from './helpers';

const rig = (seed = 'folk') => {
  const { sim, eco, social } = econSim({ seed, preset: 'small' });
  const me = sim.state.persons.get(sim.state.run.playerId) as Person;
  sim.advanceDays(Math.ceil(sim.absDay) + 0.45 - sim.absDay); // by day
  me.inventory = {};
  me.money = 100;
  const folk = [...sim.state.persons.values()].filter((p) => !p.death && p.id !== me.id && ageYears(p, sim.absDay) >= 16 && p.settlement === me.settlement);
  return { sim, eco, social, me, folk, E: eco.econ };
};
const ref = (p: Person): TradePartnerRef => ({ kind: 'person', id: p.id });

describe('trading with ordinary people', () => {
  it('most grown people want something and many can spare something, and it holds for the week', () => {
    const { E, folk } = rig();
    const deals = folk.map((p) => ({ p, d: folkDeal(E, p) }));
    const open = deals.filter((q) => q.d);
    expect(open.length).toBeGreaterThan(folk.length * 0.8);
    expect(open.filter((q) => q.d!.wants.size >= 3).length).toBeGreaterThan(open.length * 0.9);
    expect(open.filter((q) => q.d!.spares.size >= 1).length).toBeGreaterThan(open.length * 0.4);
    for (const q of open) {
      const again = folkDeal(E, q.p)!;
      expect([...again.wants.keys()]).toEqual([...q.d!.wants.keys()]);
      for (const l of [...q.d!.wants.values(), ...q.d!.spares.values()]) { expect(GOODS[l.good], l.good).toBeDefined(); expect(l.qty).toBeGreaterThanOrEqual(1); }
    }
  });

  it('a household buys what it wants of you, pays from its purse, and will not take more than it has a use for', () => {
    const { E, eco, me, folk, sim, social } = rig();
    const buyer = folk.find((p) => { const d = folkDeal(E, p); return d && d.wants.has('cheese') && d.budget > 6 && E.hhOf(p) && E.hhOf(p)!.id !== me.household; })!;
    expect(buyer).toBeDefined();
    me.inventory.cheese = 60;
    const line = eco.partnerStock(ref(buyer), me.id).find((l) => l.key === 'cheese')!;
    expect(line.sell).toBeGreaterThan(0);
    expect(line.want).toBeGreaterThanOrEqual(1);
    expect(line.want).toBeLessThan(60);
    expect(eco.quote(me.id, ref(buyer), [{ key: 'cheese', qty: -(line.want! + 1) }])).toMatchObject({ ok: false, reason: expect.stringContaining('only want') });
    const purse = E.hhOf(buyer)!.purse + buyer.money, mine = me.money;
    const r = eco.trade(me.id, ref(buyer), [{ key: 'cheese', qty: -1 }]);
    expect(r.ok, r.reason).toBe(true);
    expect(me.money).toBeGreaterThan(mine);
    expect(E.hhOf(buyer)!.purse + buyer.money).toBeCloseTo(purse - (me.money - mine), 1);
    expect(social.opinion(buyer.id, me.id)).toBeGreaterThan(0);
    // the week remembers: one less wanted
    const left = eco.partnerStock(ref(buyer), me.id).find((l) => l.key === 'cheese')?.want ?? 0;
    expect(left).toBeLessThan(line.want!);
    // and it is in the save
    expect(JSON.stringify(sim.state.ext)).toContain('"<cheese"');
  });

  it('they sell what they can spare, once', () => {
    const { E, eco, me, folk } = rig();
    const seller = folk.find((p) => { const d = folkDeal(E, p); return d && [...d.spares.values()].some((l) => !GOODS[l.good].quality && GOODS[l.good].weight * l.qty < 12); })!;
    const s = [...folkDeal(E, seller)!.spares.values()].find((l) => !GOODS[l.good].quality && GOODS[l.good].weight * l.qty < 12)!;
    const r = eco.trade(me.id, ref(seller), [{ key: s.good, qty: s.qty }]);
    expect(r.ok, r.reason).toBe(true);
    expect(me.inventory[s.good]).toBe(s.qty);
    expect(folkDeal(E, seller)!.spares.has(s.good)).toBe(false);
  });

  it('when the coin runs out it is goods for goods, and the panel says so', () => {
    const { E, eco, me, folk } = rig();
    const p = folk.find((q) => { const d = folkDeal(E, q); return d && d.wants.has('honey') && [...d.spares.keys()].some((g) => !GOODS[g].quality) && E.hhOf(q)?.kind === 'family' && E.hhOf(q)!.id !== me.household && !(q.career in { merchant: 1 }); })!;
    E.hhOf(p)!.purse = 0; p.money = 0;
    me.inventory.honey = 1;
    const coin = eco.quote(me.id, ref(p), [{ key: 'honey', qty: -1 }]);
    expect(coin.ok).toBe(false);
    expect(coin.reason).toMatch(/goods|take something of theirs/);
    const offer = eco.partnerStock(ref(p), me.id).filter((l) => l.stock > 0 && l.buy > 0 && folkDeal(E, p)!.spares.has(l.key));
    const price = eco.quote(me.id, ref(p), [{ key: 'honey', qty: -1 }]).lines[0].total;
    const back = offer.flatMap((l) => Array.from({ length: Math.min(8, Math.floor(l.stock)) }, (_, i) => ({ key: l.key, qty: i + 1, total: l.buy * (i + 1) }))).find((l) => l.total >= price * 1.06);
    if (!back) return; // (nothing of theirs is worth a pot of honey this week)
    const r = eco.trade(me.id, ref(p), [{ key: 'honey', qty: -1 }, { key: back.key, qty: back.qty }]);
    expect(r.ok, r.reason).toBe(true);
    expect(me.inventory.honey ?? 0).toBe(0);
    expect(me.inventory[back.key]).toBe(back.qty);
  });

  it('a hungry house pays over the odds for bread, and remembers', () => {
    const { E, eco, me, folk, social } = rig();
    const p = folk.find((q) => folkDeal(E, q) && E.hhOf(q)?.kind === 'family' && E.hhOf(q)!.id !== me.household && !['alewife', 'tavern_keeper', 'baker', 'shopkeeper'].includes(q.career))!;
    const hh = E.hhOf(p)!;
    hh.purse = 40;
    const full = eco.partnerStock(ref(p), me.id).find((l) => l.key === 'bread');
    hh.stores = {};
    me.inventory.bread = 2;
    const line = eco.partnerStock(ref(p), me.id).find((l) => l.key === 'bread')!;
    expect(line.need).toBe(true);
    if (full && full.sell > 0) expect(line.sell).toBeGreaterThan(full.sell);
    expect(eco.trade(me.id, ref(p), [{ key: 'bread', qty: -2 }]).ok).toBe(true);
    expect(hh.stores.bread).toBe(2);
    expect(social.opinion(p.id, me.id)).toBeGreaterThanOrEqual(3);
  });

  it('one who hates you will not deal', () => {
    const { E, eco, me, folk, social } = rig();
    const p = folk.find((q) => folkDeal(E, q))!;
    me.inventory.bread = 1;
    social.adjustOpinion(p.id, me.id, -80, 'test');
    expect(eco.quote(me.id, ref(p), [{ key: 'bread', qty: -1 }]).reason).toMatch(/nothing to do with you/);
  });
});

describe('districts', () => {
  // the real land, not the little test one: a coast, hills, woods and seams
  const world = generateWorld('districts', { sparse: true });
  const E = { world } as unknown as Econ;
  const all = world.settlements;

  it('differ: every good is common somewhere and rare elsewhere, and most places have something to say for themselves', () => {
    for (const g of ['fish', 'wool', 'salt', 'timber', 'iron', 'honey', 'pot', 'cheese', 'berries', 'stone']) {
      const v = all.map((s) => plentyOf(E, s.id, g));
      expect(Math.max(...v), g).toBeGreaterThan(0.5);
      expect(Math.min(...v), g).toBeLessThan(-0.35);
    }
    expect(all.filter((s) => { const d = districtOf(E, s.id); return d.plenty.length > 0 && d.scarce.length > 0; }).length).toBeGreaterThan(all.length * 0.8);
    // by the sea there is fish
    const ports = all.filter((s) => s.port);
    if (ports.length) expect(ports.reduce((a, s) => a + plentyOf(E, s.id, 'fish'), 0) / ports.length).toBeGreaterThan(0.2);
  });

  it('the staples move only a little: nobody starves of geography; the goods of trade move enough to be worth the walk', () => {
    for (const s of all) for (const g of ['wheat', 'rye', 'barley', 'oats', 'bread']) { const f = regionFactor(E, s.id, g); expect(f).toBeGreaterThan(0.86); expect(f).toBeLessThan(1.15); }
    for (const g of ['honey', 'wool', 'hide', 'linen']) { const f = all.map((s) => regionFactor(E, s.id, g)); expect(Math.max(...f) / Math.min(...f), g).toBeGreaterThan(1.4); }
  });

  it('neighbours agree more than strangers do', () => {
    let near = 0, nn = 0, far = 0, nf = 0;
    for (const a of all) for (const b of all) {
      if (a.id >= b.id) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z), diff = Math.abs(plentyOf(E, a.id, 'wool') - plentyOf(E, b.id, 'wool'));
      if (d < 2500) { near += diff; nn++; } else if (d > 6000) { far += diff; nf++; }
    }
    expect(nn).toBeGreaterThan(5);
    expect(near / nn).toBeLessThan(far / nf);
  });

  it('the prices follow', () => {
    const { E: e, eco, sim } = rig('districts');
    const l = [...sim.world.settlements].sort((a, b) => plentyOf(e, b.id, 'honey') - plentyOf(e, a.id, 'honey'));
    expect(eco.price(l[0].id, 'honey', 'buy')).toBeLessThan(eco.price(l[l.length - 1].id, 'honey', 'buy'));
  });
});
