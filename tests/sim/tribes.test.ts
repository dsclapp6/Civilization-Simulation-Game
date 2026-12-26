// The wild tribes, the clergy's blessing, the common store and the mill's hands (docs/HERO.md §The wild tribes, §Blessings; docs/WORKSHOPS.md).
import { describe, expect, it } from 'vitest';
import { generateWorld } from '../../src/world/generate';
import { Simulation } from '../../src/sim/sim';
import { buildLook } from '../../src/sim/appearance';
import { installStanding } from '../../src/sim/standing';
import { installWilds } from '../../src/sim/wilds';
import { TRIBES, Tribes } from '../../src/sim/wilds/tribes';
import { blessingStats } from '../../src/sim/hero/progress';
import { WorkYards } from '../../src/sim/workyards';
import { combatRig } from '../combat/helpers';

const world = Simulation.newGame({ seed: 'looks', difficulty: 'knight', start: 'hero', generateWorld: generateWorld as never, worldOptions: { sparse: true, famedCities: true, greatCastles: true, closedWalls: true } as never });
const quietly = (sim: Simulation): Tribes => new Tribes(sim, {} as never, () => ({ cold: {}, had: {}, met: 0 }), () => {}, () => {}, {} as never);

describe('the wild tribes', () => {
  it('keep their hearths in the wild, far from anybody, the same every time', () => {
    const a = quietly(world), b = quietly(world);
    expect(a.hearths.length).toBeGreaterThan(8);
    expect(a.hearths.map((h) => [h.x, h.z, h.tribe.id])).toEqual(b.hearths.map((h) => [h.x, h.z, h.tribe.id]));
    for (const h of a.hearths) {
      const s = world.world.nearestSettlement(h.x, h.z);
      expect(Math.hypot(s.x - h.x, s.z - h.z)).toBeGreaterThan(s.radius + 200);
      expect(world.world.waterSurfaceAt(h.x, h.z)).toBeNull();
    }
    expect(new Set(a.hearths.map((h) => h.tribe.id)).size).toBeGreaterThan(1);
  });

  it('go masked and carry knives', () => {
    const p = [...world.state.persons.values()].find((q) => q.sex === 'm' && !q.death && q.id !== world.state.run.playerId)!;
    const had = p.mask;
    p.mask = 'skull'; p.maskDye = 0x112233;
    const look = buildLook(world.state, p, world.absDay);
    expect(look.clothing.headwear).toBe('mask_skull');
    expect(look.helmet).toBe('none');
    p.mask = had;
    for (const t of TRIBES) expect(t.arms.filter((x) => x === 'dagger').length).toBeGreaterThanOrEqual(t.arms.length / 2);
  });

  it('a hearth that is broken leaves a hoard, once, and lies cold', () => {
    const r = combatRig({ seed: 'hoard1', player: true, preset: 'small' });
    const wilds = installWilds(r.sim, { economy: r.economy, social: r.social, zone: r.zone, player: r.player }, installStanding(r.sim));
    const T = wilds.tribes;
    const h = T.hearths[0] ?? (T.hearths.push({ id: 0, tribe: TRIBES[0], x: 500, z: 500, level: 6 }), T.hearths[0]);
    const me = r.sim.state.persons.get(r.sim.state.run.playerId)!;
    const target = { kind: 'item' as const, id: 75_000_000 + h.id };
    const list: never[] = [];
    T.list(target, list as never);
    expect(list.length).toBe(0);
    (T as unknown as { broken(x: typeof h): void }).broken(h);
    expect(T.cold(h)).toBe(true);
    const opts: Array<{ id: string }> = [];
    T.list(target, opts as never);
    expect(opts.map((o) => o.id)).toEqual(['wilds.hoard']);
    const had = me.money;
    expect(T.complete({ ...(opts[0] as object), target } as never, 1)?.ok).toBe(true);
    expect(me.money).toBeGreaterThan(had);
    expect(T.complete({ ...(opts[0] as object), target } as never, 1)?.ok).toBe(false);
  });
});

describe('a blessing', () => {
  it('is a small thing, different by the saint', () => {
    expect(blessingStats('michael', 1).attack).toBeGreaterThan(5);
    expect(blessingStats('maurice', 1).armour).toBeGreaterThan(5);
    expect(blessingStats('christopher', 1).speed).toBeGreaterThan(2);
    const all = blessingStats('all', 1);
    expect(all.attack).toBeLessThan(blessingStats('michael', 1).attack!);
    expect(blessingStats('michael', 40).attack).toBeLessThan(20);
  });
});

describe('the common store', () => {
  it('counts what a market town has, and takes in what the hunters bring', () => {
    const r = combatRig({ seed: 'stores1', player: true, preset: 'small' });
    const s = r.sim.world.settlements.find((q) => (r.economy.supplies?.(q.id).length ?? 0) > 0)!;
    expect(s).toBeTruthy();
    const meat = (): number => r.economy.supplies!(s.id).find((l) => l.good === 'meat')!.stock;
    const had = meat();
    r.economy.deliver!(s.id, 'meat', 30);
    expect(meat()).toBeCloseTo(had + 30, 1);
  });
});

describe('the mill', () => {
  it('has a man who fills the sacks and one who brings the wheat', () => {
    const yards = new WorkYards(world.world, world.state);
    const mills = [...world.state.buildings.values()].filter((b) => (b.kind === 'windmill' || b.kind === 'watermill') && b.construction >= 1).map((b) => yards.of(b)).filter((y) => y);
    expect(mills.length).toBeGreaterThan(3);
    const whole = mills.filter((y) => y!.rounds.some((q) => q.id === 'miller') && y!.props.some((q) => q.kind === 'sack_pile'));
    expect(whole.length).toBeGreaterThan(mills.length / 2);
  });
});
