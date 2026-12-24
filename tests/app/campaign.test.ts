// The army campaign (docs/WAR.md §6): march, night camp, the dawn storm, the retreat, and the castle scenario.
import { describe, expect, it } from 'vitest';
import { CampaignMode } from '../../src/app/campaign';
import { castleScenario } from '../../src/app/scenarios';
import { militaryContext } from '../../src/sim/military';
import { milSim } from '../sim/military/helpers';

function rig(seed: string) {
  const ctx = milSim({ seed, body: true });
  const { sim, mil } = ctx;
  const zone = { nav: { walkable: () => true, nearestWalkable: () => false }, agent: () => null, agents: () => [], command: () => undefined, summon: () => undefined, dismiss: () => undefined } as never;
  const player = {
    body: () => ({ x: ctx.body.x, y: 0, z: ctx.body.z, yaw: 0 }),
    placeAt: (x: number, z: number) => { ctx.body.x = x; ctx.body.z = z; },
  } as never;
  const campaign = new CampaignMode(sim, zone, player);
  return { ...ctx, campaign, M: militaryContext(sim), mil };
}

/** Runs the world on as the game does: the sim steps, the campaign looks, until `done()` or the time is out. */
function run(t: ReturnType<typeof rig>, seconds: number, done: () => boolean = () => false): void {
  for (let i = 0; i < seconds * 4 && !done(); i++) { t.sim.step(0.25); t.campaign.update(0.25); }
}

describe('the army campaign', () => {
  it('the castle scenario: 250 against 300, afternoon, a knight in the lord\'s host; the days pass on the road and the host camps at nightfall', () => {
    const t = rig('camp-a');
    const r = castleScenario({ sim: t.sim, campaign: t.campaign });
    expect(r).toMatchObject({ ok: true });
    const A = t.M.army(t.campaign.army)!;
    expect(A.men.length).toBeGreaterThanOrEqual(250);
    expect(t.mil.assaultPlan!(A.id)!.defenders).toBeGreaterThanOrEqual(295);
    // you are one of the host, fighting as a knight of the lord (and can go back to him)
    expect(A.men).toContain(t.sim.state.run.playerId);
    expect(t.sim.state.run.liege).toBeTruthy();
    expect(t.campaign.phase).toBeTruthy();
    // the afternoon of the first day
    expect((t.sim.absDay % 1) * 24).toBeGreaterThan(14);
    const seen = new Set<string>();
    let tents = 0;
    run(t, 3000, () => {
      const p = t.campaign.phase;
      if (p) seen.add(p);
      if (p === 'camp' || p === 'before') tents = Math.max(tents, [...t.sim.state.buildings.values()].filter((b) => b.kind === 'tent').length);
      return seen.has('storm');
    });
    // night falls on the road or before the walls: a camp of tents; at first light the storm goes in from it, and it stands behind them
    expect(seen.has('camp') || seen.has('before')).toBe(true);
    expect(tents).toBeGreaterThan(0);
    expect(seen.has('storm')).toBe(true);
    if (seen.has('before')) expect([...t.sim.state.buildings.values()].filter((b) => b.kind === 'tent').length).toBeGreaterThan(0);
    run(t, 3000, () => t.campaign.phase === null);
    if (t.campaign.phase === null) expect([...t.sim.state.buildings.values()].filter((b) => b.kind === 'tent').length).toBe(0);
  });

  it('first light breaks the camp; the storm goes in, and it ends with the place taken, the host gone home, or a camp before the walls', () => {
    const t = rig('camp-b');
    expect(castleScenario({ sim: t.sim, campaign: t.campaign }).ok).toBe(true);
    const seen = new Set<string>();
    run(t, 4000, () => { const p = t.campaign.phase; if (p) seen.add(p); return (!p || p === 'siege') && seen.size > 0; });
    expect(seen.has('storm') || seen.has('before')).toBe(true);
    expect([null, 'siege']).toContain(t.campaign.phase);
  });

  it('sounding the retreat on the march turns the host for home and ends the campaign', () => {
    const t = rig('camp-c');
    expect(castleScenario({ sim: t.sim, campaign: t.campaign }).ok).toBe(true);
    const id = t.campaign.army;
    const r = t.campaign.retreat();
    expect(r.ok).toBe(true);
    expect(t.campaign.phase).toBeNull();
    expect(t.M.army(id)?.intent).toBe('return');
    // and with no campaign there is nothing to retreat from
    expect(t.campaign.retreat().ok).toBe(false);
  });

  it('a storm gone ill: the host falls back to a camp out of bowshot, each party under its banner, and the place gives up in time', () => {
    const t = rig('camp-d');
    expect(castleScenario({ sim: t.sim, campaign: t.campaign }).ok).toBe(true);
    const A = t.M.army(t.campaign.army)!, target = t.campaign.target, s = t.sim.world.settlements[target];
    A.commander = t.sim.state.run.playerId;
    // men of three other places among them
    const homes = t.sim.world.settlements.filter((q) => q.id !== target).slice(0, 3);
    A.men.forEach((id, i) => { const p = t.sim.state.persons.get(id)!; if (id !== t.sim.state.run.playerId && i % 4 !== 0) p.settlement = homes[i % 4 - 1].id; });
    run(t, 3000, () => t.campaign.phase === 'storm');
    expect(t.campaign.phase).toBe('storm');
    const inside = t.M.sieges.recOf(target)?.morale ?? 0.75;
    expect(t.campaign.fallBack()).toEqual({ ok: true });
    expect(t.M.sieges.recOf(target)!.morale).toBeLessThan(inside);
    expect(t.campaign.phase).toBe('siege');
    const tents = [...t.sim.state.buildings.values()].filter((b) => b.kind === 'tent');
    expect(tents.length).toBeGreaterThan(12);
    for (const b of tents) expect(Math.hypot(b.x - s.x, b.z - s.z)).toBeGreaterThan(s.radius + 60);
    const poles = t.sim.view.worldProps().filter((p) => p.kind === 'banner_pole' && p.id >= 8_800_050 && p.id < 8_800_100);
    expect(poles.length).toBeGreaterThanOrEqual(2);
    // his own wheel says what can be done about it
    const out: Array<{ id: string; enabled: boolean }> = [];
    t.campaign.provider().list({} as never, t.sim.state.run.playerId, { kind: 'self' } as never, out as never);
    expect(out.map((o) => o.id)).toEqual(expect.arrayContaining(['siege.storm', 'siege.lift']));
    for (let d = 0; d < 16 && t.campaign.phase; d++) { const a = t.M.army(t.campaign.army); if (a) a.supplies = a.men.length * 50; t.sim.advanceDays(1); t.campaign.update(0.25); }
    expect(t.campaign.phase).toBeNull();
    expect(t.M.realm.holderOf(target)).toBe(A.house);
    expect([...t.sim.state.buildings.values()].filter((b) => b.kind === 'tent').length).toBe(0);
  }, 60_000);
});
