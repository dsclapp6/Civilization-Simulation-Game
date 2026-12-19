// A hero's own host (owner's pass, Dec 2026; docs/STORY.md, docs/WAR.md): raised under his banner, led by him, its men worth his
// level, and the campaign that ends with him a free man again.
import { describe, expect, it } from 'vitest';
import { CampaignMode, planAttack } from '../../src/app/campaign';
import { daylight, toDate } from '../../src/core/time';
import { militaryContext } from '../../src/sim/military';
import { seasoned, soldiersAt, stiffen, defenceOf } from '../../src/sim/hero/campaign';
import { milSim } from '../sim/military/helpers';

function rig(seed: string) {
  const ctx = milSim({ seed, body: true, start: 'hero' } as Parameters<typeof milSim>[0]);
  const { sim } = ctx;
  const zone = { nav: { walkable: () => true, nearestWalkable: () => false }, agent: () => null, agents: () => [], command: () => undefined, summon: () => undefined, dismiss: () => undefined } as never;
  const player = { body: () => ({ x: ctx.body.x, y: 0, z: ctx.body.z, yaw: 0 }), placeAt: (x: number, z: number) => { ctx.body.x = x; ctx.body.z = z; } } as never;
  const campaign = new CampaignMode(sim, zone, player);
  const M = militaryContext(sim);
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  // he holds a manor: the House of some lord is his, and he its head
  const seat = sim.world.settlements.filter((s) => s.kind === 'village' && M.realm.holderOf(s.id)).sort((a, b) => a.id - b.id)[0];
  me.house = M.realm.holderOf(seat.id);
  me.rankTier = 6;
  me.might = { level: 20 } as unknown as typeof me.might;
  sim.state.touch(me);
  const enemy = sim.world.settlements.filter((s) => s.kind === 'village' && M.realm.holderOf(s.id) && M.realm.holderOf(s.id) !== me.house)
    .sort((a, b) => Math.hypot(a.x - seat.x, a.z - seat.z) - Math.hypot(b.x - seat.x, b.z - seat.z))[0];
  return { ...ctx, campaign, M, me, seat, enemy };
}

describe('the hero\'s own host', () => {
  it('is led by him, of the size asked, and its men are worth a good half of his level', () => {
    const t = rig('hh-1');
    const r = planAttack(t.sim, t.campaign, t.me.id, t.enemy.id, { armyTo: 40 });
    expect(r).toMatchObject({ ok: true });
    const a = t.M.army(r.army!)!;
    expect(a.commander).toBe(t.me.id);
    expect(a.men).toContain(t.me.id);
    expect(a.men.length).toBeGreaterThanOrEqual(38);
    const soldiers = a.men.map((id) => t.sim.state.persons.get(id)!).filter((p) => p.id !== t.me.id && p.career === 'soldier');
    for (const p of soldiers) expect(p.lvl ?? 0).toBeGreaterThanOrEqual(12);
  });

  it('can be raised while the men of his last one are still away', () => {
    const t = rig('hh-2');
    // everyone of his House who could march is already with a host
    const first = t.mil.raiseArmy(t.me.house, 'war', { vassals: true, fraction: 1 });
    if (first) t.mil.order(first, { kind: 'hold' });
    const r = planAttack(t.sim, t.campaign, t.me.id, t.enemy.id, { armyTo: 30 });
    expect(r).toMatchObject({ ok: true });
    expect(t.M.army(r.army!)!.men.length).toBeGreaterThanOrEqual(28);
  });

  it('a camp before the walls is up with the sun: whoever sleeps until dawn wakes to the storm, not to the day after', () => {
    const t = rig('hh-3');
    // evening: the host is before the walls at nightfall
    const h = (t.sim.absDay % 1) * 24;
    t.sim.advanceHours(Math.round((21 - h + 24) % 24));
    expect(planAttack(t.sim, t.campaign, t.me.id, t.enemy.id, { armyTo: 40, startAt: 120, holdDefenders: true }).ok).toBe(true);
    for (let i = 0; i < 200 && t.campaign.phase !== 'before'; i++) { t.sim.step(0.25); t.campaign.update(0.25); }
    expect(t.campaign.phase).toBe('before');
    const eve = t.sim.absDay;
    expect(t.sim.dispatch({ type: 'sleep' }).ok).toBe(true);
    for (let i = 0; i < 400 && t.campaign.phase === 'before'; i++) { t.sim.step(0.25); t.campaign.update(0.25); }
    expect(t.campaign.phase).toBe('storm');
    expect(t.sim.absDay - eve).toBeLessThan(0.6);
    expect(Math.abs((t.sim.absDay % 1) - daylight(toDate(t.sim.absDay).season).sunrise)).toBeLessThan(0.08);
  });

  it('when it is over he is no man\'s soldier', () => {
    const t = rig('hh-4');
    const r = planAttack(t.sim, t.campaign, t.me.id, t.enemy.id, { armyTo: 30 });
    expect(r.ok).toBe(true);
    expect(t.mil.armyOf(t.me.id)).toBe(r.army);
    expect(t.campaign.retreat().ok).toBe(true);
    expect(t.campaign.phase).toBeNull();
    expect(t.mil.armyOf(t.me.id)).toBe(0);
  });
});

describe('the men of a place', () => {
  it('nobody is made worse by marching with the hero, and the young ones are made better', () => {
    const t = rig('hh-5');
    const men = t.sim.state.residentsOf(t.seat.id).filter((p) => !p.death && p.sex === 'm' && p.id !== t.me.id).slice(0, 4);
    men[0].lvl = 30; men[1].lvl = 2; men[1].career = 'soldier';
    seasoned(t.sim, men.map((p) => p.id));
    expect(men[0].lvl).toBe(30);
    expect(men[1].lvl).toBe(12);
  });

  it('a garrison away with a host does not count as holding the walls', () => {
    const t = rig('hh-6');
    stiffen(t.sim, t.seat.id);
    const want = defenceOf(t.seat.kind);
    const away = t.mil.raiseArmy(t.me.house, 'war', { vassals: false, fraction: 1 });
    if (away) t.mil.order(away, { kind: 'hold' });
    stiffen(t.sim, t.seat.id);
    const there = soldiersAt(t.sim, t.seat.id).filter((p) => !t.mil.armyOf(p.id)).length;
    expect(there).toBeGreaterThanOrEqual(want);
  });
});
