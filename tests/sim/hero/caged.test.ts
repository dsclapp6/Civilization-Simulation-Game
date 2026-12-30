// A cage in the woods (src/sim/hero/caged.ts; docs/HERO.md §The cage): beaten by the wild tribes he wakes behind their poles, and every way
// out of it. And a village's boards (stalls.ts), which sell to anybody, and where a man may lie down among his own people (nights.ts).
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../../src/agents';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installEconomy } from '../../../src/sim/economy';
import { installHero } from '../../../src/sim/hero';
import { HALF, poleStop } from '../../../src/sim/hero/caged';
import { installSocial } from '../../../src/sim/social';
import type { ActionOption } from '../../../src/sim/actions';
import { installWilds, type WildsRuntime } from '../../../src/sim/wilds';
import { TRIBES } from '../../../src/sim/wilds/tribes';
import type { StandingApi } from '../../../src/sim/wave3';
import { newSim } from '../helpers';

const CAGE = 30_800_000_000;

const T0 = (w: WildsRuntime) => w.tribes;

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  const combat = installCombat(sim, { economy, social, zone, player }), hero = installHero(sim, { economy, social, zone, player });
  const standing = { of: () => 0, greeting: () => undefined, change: () => {} } as unknown as StandingApi;
  const wilds = installWilds(sim, { economy, social, zone, player }, standing as never) as unknown as WildsRuntime;
  sim.services.wilds = wilds as never;
  sim.step(0.05);
  const pid = sim.state.run.playerId, me = sim.state.persons.get(pid)!, below = sim.services.below!;
  const run = (s: number, stop?: () => boolean): void => { for (let t = 0; t < s && !stop?.(); t += 0.05) sim.step(0.05); };
  return { sim, zone, player, combat, economy, hero, wilds, below, pid, me, run };
}
/** Beaten at a hearth of theirs. */
function caged(seed: string) {
  const r = rig(seed), w = r.sim.world, T = r.wilds.tribes;
  let at: { x: number; z: number } | null = null;
  for (let x = 90; x < w.size - 90 && !at; x += 19) for (let z = 90; z < w.size - 90 && !at; z += 19) {
    const s = w.nearestSettlement(x, z);
    if (Math.hypot(s.x - x, s.z - z) < s.radius + 40 || !Number.isFinite(w.walkCostAt(x, z))) continue;
    let ok = true;
    for (let k = 0; k < 8; k++) if (w.waterSurfaceAt(x + Math.sin(k * 0.8) * 9, z + Math.cos(k * 0.8) * 9) !== null) ok = false;
    if (ok) at = { x, z };
  }
  T.hearths.length = 0;
  T.hearths.push({ id: 0, tribe: TRIBES[0], x: at!.x, z: at!.z, level: 2 });
  r.player.placeAt(at!.x + 5, at!.z, 0);
  r.run(1.5);
  T.start();
  r.run(1);
  const save = r.hero.save()!, lent = Object.keys(save.equip).length;
  /** They beat him where he stands. */
  const beaten = (stop: () => boolean): void => { for (let i = 0; i < 40 && !stop(); i++) { r.me.health.hp = Math.min(r.me.health.hp, 0.12); r.run(1, stop); } };
  beaten(() => !!save.cage);
  expect(save.cage, 'they keep him').toBeTruthy();
  r.below.answer('up');
  const opts = (n: number): ActionOption[] => r.sim.actions.list(r.pid, { kind: 'item', id: CAGE + n });
  const act = (n: number, id: string): void => {
    // (when he is not looking)
    r.run(60, () => !!opts(n).find((q) => q.id === id)?.enabled);
    const o = opts(n).find((q) => q.id === id);
    expect(o?.enabled, `${id}: ${o?.reason ?? 'not there'}`).toBe(true);
    r.sim.actions.start(r.pid, o!);
    r.run(o!.seconds + 0.2);
  };
  return { ...r, beaten, save, opts, act, lent };
}

describe('the poles', () => {
  it('hold him in, and let him by where they stand open', () => {
    const c = { x: 0, z: 0, yaw: 0 };
    expect(poleStop(c, 0, 0, 0, 1.1)?.z).toBeCloseTo(HALF - 0.3);
    expect(poleStop(c, 0, 0, 0.3, 0.3)).toBeNull();
    expect(poleStop({ ...c, open: 'gate' }, 0, 0, 0, 1.1)).toBeNull();
    expect(poleStop({ ...c, open: 'back' }, 0, 0, 0, 1.1)).not.toBeNull();
    expect(poleStop({ ...c, open: 'back' }, 0, 0, 0, -1.1)).toBeNull();
    // and nobody walks in from outside
    expect(poleStop(c, 0, 2, 0, 1.4)?.z).toBeCloseTo(HALF + 0.3);
  });
});

describe('caged by the wild tribes', () => {
  it('he wakes with nothing, saws through with a flint, takes his things and is away', () => {
    const r = caged('cage-1'), c = () => r.save.cage!;
    expect(r.hero.caged!()).toBe(true);
    expect(r.save.equip).toEqual({});
    expect(r.me.money).toBe(0);
    expect(r.me.health.hp).toBeGreaterThan(0.5);
    const heap = r.below.gear?.();
    expect(heap).toMatchObject({ label: 'Your gear', here: true });
    expect(Math.hypot(heap!.x - c().fx, heap!.z - c().fz)).toBeLessThan(6);
    r.act(0, 'cage.feel');
    expect(c().flint).toBe(true);
    for (let i = 0; i < 8 && !c().open; i++) r.act(1, 'cage.lash'); // (some of it is wasted: he comes to look)
    expect(c().open).toBe('back');
    r.player.placeAt(c().x - Math.sin(c().yaw) * 3, c().z - Math.cos(c().yaw) * 3, 0);
    r.run(0.3);
    expect(c().loose).toBe(true);
    r.act(4, 'cage.take');
    expect(Object.keys(r.save.equip).length).toBe(r.lent);
    expect(r.below.gear?.()).toBeNull();
    r.player.placeAt(c().fx + 70, c().fz, 0);
    r.run(3, () => !r.save.cage);
    // (they may be after him: then he is clear of them when the fight is behind him)
    if (r.save.cage) { r.combat.disperse?.(r.combat.fightOf!(r.pid)); r.run(2, () => !r.save.cage); }
    expect(r.save.cage).toBeUndefined();
    expect(r.save.pile).toBeUndefined();
  }, 60000);

  it('left without his things, they lie by that fire till he comes for them', () => {
    const r = caged('cage-2'), c = r.save.cage!;
    c.open = 'gate';
    r.player.placeAt(c.fx + 75, c.fz, 0);
    r.run(3, () => !r.save.cage);
    expect(r.save.cage).toBeUndefined();
    expect(Object.keys(r.save.pile!.kept.equip).length).toBe(r.lent);
    expect(r.below.gear?.()).toBeTruthy();
    r.sim.actions.start(r.pid, { ...r.opts(5)[0], range: 999 });
    r.run(2.2);
    expect(r.save.pile).toBeUndefined();
    expect(Object.keys(r.save.equip).length).toBe(r.lent);
  }, 60000);

  it('the one who watches is called over: his price is paid, and the gate stands open', () => {
    const r = caged('cage-3'), c = r.save.cage!;
    c.kept.money = 200;
    r.act(3, 'cage.call');
    r.run(30, () => r.below.meeting()?.key === 'cage:guard');
    const m = r.below.meeting()!;
    expect(m.options.map((o) => o.id)).toEqual(['grab', 'law', 'buy', 'why', 'leave']);
    expect(r.below.answer('buy')?.ok).toBe(true);
    expect(r.save.cage).toBeUndefined();
    expect(r.me.money).toBeGreaterThan(100);
    expect(r.me.money).toBeLessThan(200);
    expect(Object.keys(r.save.equip).length).toBe(r.lent);
  }, 60000);

  it('a wolf that is not there empties the fire, and beaten on the way out he is put back', () => {
    const r = caged('cage-4'), c = r.save.cage!;
    r.act(3, 'cage.howl');
    // nobody looks at his hands while they are out
    expect(r.opts(0).find((o) => o.id === 'cage.feel')!.enabled).toBe(true);
    c.open = 'back'; c.loose = true;
    r.player.placeAt(c.fx + 2, c.fz, 0);
    r.run(3);
    T0(r.wilds).start();
    r.beaten(() => !r.save.cage?.open);
    expect(r.save.cage!.failed).toBe(1);
    expect(r.save.cage!.open).toBeUndefined();
    expect(r.save.cage!.loose).toBeFalsy();
    expect(Math.hypot(r.player.body()!.x - c.x, r.player.body()!.z - c.z)).toBeLessThan(1);
  }, 60000);
});

describe('a village', () => {
  it('has boards that sell bread, water and bandages, for whole coins, to whoever walks up', () => {
    const r = rig('boards-1'), s = r.sim.world.settlements.find((q) => q.kind === 'village' && !q.market) ?? r.sim.world.settlements.find((q) => !q.market)!;
    expect(s, 'a place without a market').toBeTruthy();
    const id = r.wilds.stalls.ensure(s);
    expect(id).toBeGreaterThan(0);
    r.sim.state.clock.absDay = Math.floor(r.sim.absDay) + 0.5;
    r.player.placeAt(r.sim.state.buildings.get(id)!.x + 1, r.sim.state.buildings.get(id)!.z + 2, 0);
    r.sim.step(0.05);
    const o = r.sim.actions.list(r.pid, { kind: 'building', id }).find((q) => q.id === 'trade.building')!;
    const ui = (o.data as { ui: { partner: never } }).ui, lines = r.economy.partnerStock(ui.partner, r.pid);
    for (const g of ['bread', 'water', 'bandage']) {
      const l = lines.find((q) => q.key.startsWith(g));
      expect(l?.stock, g).toBeGreaterThan(0);
      expect((l!.buy * 8) % 1, g).toBeCloseTo(0);
    }
    expect(r.economy.shut!(ui.partner)).toBeNull();
    r.me.money = 20;
    const bread = lines.find((q) => q.key.startsWith('bread'))!, had = r.me.inventory[bread.key] ?? 0;
    expect(r.economy.trade(r.pid, ui.partner, [{ key: bread.key, qty: 2 }]).ok).toBe(true);
    expect(r.me.inventory[bread.key]).toBe(had + 2);
    r.sim.state.clock.absDay = Math.floor(r.sim.absDay) + 0.98;
    expect(r.economy.shut!(ui.partner)).toMatch(/night/);
  }, 60000);

  it('of his own lets him sleep in the street unharmed', () => {
    const r = rig('boards-2'), s = r.sim.world.settlements.find((q) => q.id === r.me.settlement)!;
    r.player.placeAt(s.x, s.z, 0);
    r.sim.step(0.05);
    expect(r.wilds.nights.berth()!.risk).toBe(0);
  }, 60000);
});

describe('what he sets out with', () => {
  it('feeds him for the first week', () => {
    const r = rig('pack-1'), p = r.wilds.packs.view(), n = (name: string): number => [...p.mine, ...p.hers].filter((q) => q.name === name).reduce((a, q) => a + q.n, 0);
    expect(n('Bread')).toBeGreaterThanOrEqual(8);
    expect(n('Salt meat')).toBeGreaterThanOrEqual(4);
    expect(n('Bandage')).toBeGreaterThanOrEqual(6);
  }, 60000);
});
