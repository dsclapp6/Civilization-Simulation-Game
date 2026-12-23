// The player ploughs with a team (docs/WORKSHOPS.md §The plough team): they walk behind the plough, hands on the stilts, where the oxen draw it.
import { beforeAll, describe, expect, it } from 'vitest';
import { installAgents, type Zone } from '../../src/agents';
import type { PloughTeam } from '../../src/agents/ploughteams';
import { installPlayer } from '../../src/player';
import { EMPTY_INPUT, type PlayerApi } from '../../src/player/types';
import { installEconomy } from '../../src/sim/economy';
import { roleOn } from '../../src/sim/farming';
import type { Simulation } from '../../src/sim/sim';
import { installSocial } from '../../src/sim/social';
import type { StripState } from '../../src/sim/state';
import { newSim } from '../sim/helpers';

let sim: Simulation, zone: Zone, player: PlayerApi, st: StripState;
const run = (secs: number, inp: Partial<typeof EMPTY_INPUT> = {}): void => { for (let i = 0; i < Math.round(secs * 20); i++) { player.setInput({ ...EMPTY_INPUT, ...inp }); sim.step(1 / 20); player.frame?.(1 / 20); } };
const team = (): PloughTeam => [...zone.teams.teams.values()].find((t) => t.hero)!;
const me = (): number => sim.state.run.playerId;
const plough = () => sim.actions.list(me(), { kind: 'strip', id: st.id }).find((o) => o.id === 'farm.plough')!;

beforeAll(() => {
  sim = newSim({ preset: 'small', seed: 'hisplough' });
  const social = installSocial(sim), economy = installEconomy(sim, { social });
  zone = installAgents(sim, { economy, social });
  player = installPlayer(sim, { zone, economy, social });
  zone.sched.forceWeather({ rain: 0, snow: 0, temperature: 12 });
  sim.state.clock.absDay = 0.4;
  const p = sim.state.persons.get(me())!, hh = sim.state.households.get(p.household)!;
  hh.stores.penny = 200;
  const v = sim.world.settlements.find((s) => s.kind === 'village' && s.strips.length > 5)!;
  p.settlement = v.id; hh.settlement = v.id;
  st = v.strips.map((id) => sim.state.strips.get(id)!).find((s) => roleOn(s.field, 0.4) === 1)!; // (a strip of the field that is sown this spring)
  st.holder = hh.id; st.state = 'stubble'; st.crop = 'fallow';
  hh.stores.ox = 2; hh.stores['plough#1'] = 1;
  const q = sim.world.strips[st.id].poly;
  player.placeAt!((q[0].x + q[2].x) / 2, (q[0].z + q[2].z) / 2, 0);
  run(1);
}, 180000);

describe('ploughing one\'s own strip', () => {
  it('is done with a team: two oxen before the plough, a driver with the goad, and the player drawn along behind', () => {
    const o = plough();
    expect(o.enabled).toBe(true);
    expect(o.anim).toBe('work_plough');
    expect(player.perform(o).ok).toBe(true);
    run(2.5);
    const T = team();
    expect(T).toBeTruthy();
    expect(T.oxen.length).toBe(2);
    const b0 = { ...player.body()! }, x0 = T.px, z0 = T.pz;
    run(4);
    const b1 = player.body()!;
    expect(sim.actions.active(me())?.option.id).toBe('farm.plough');
    expect(Math.hypot(T.px - x0, T.pz - z0)).toBeGreaterThan(3);
    expect(Math.hypot(b1.x - b0.x, b1.z - b0.z)).toBeGreaterThan(3);
    // a plough's length behind the share, facing the way it goes
    expect(Math.hypot(b1.x - T.px, b1.z - T.pz)).toBeGreaterThan(1.7); expect(Math.hypot(b1.x - T.px, b1.z - T.pz)).toBeLessThan(2.3);
    expect((T.px - b1.x) * Math.sin(b1.yaw) + (T.pz - b1.z) * Math.cos(b1.yaw)).toBeGreaterThan(1.3);
    if (T.driver) expect(zone.agentOf(T.driver)!.draw.mainHand).toBe('goad');
    expect(sim.view.ploughing().fronts.find((f) => f.strip === st.id)!.cut).toBeGreaterThan(0);
  });

  it('goes on to the end of the strip, bout after bout, the player never thrown about, and the ground is ploughed', () => {
    let last = { ...player.body()! }, worst = 0, cut = 0, back = 0, secs = 0;
    while (st.state === 'stubble' && secs < 240) {
      run(0.1); secs += 0.1;
      const b = player.body()!;
      worst = Math.max(worst, Math.hypot(b.x - last.x, b.z - last.z)); last = { ...b };
      const f = sim.view.ploughing().fronts.find((q) => q.strip === st.id);
      if (f) { back = Math.max(back, cut - f.cut); cut = Math.max(cut, f.cut); }
      if (!sim.actions.active(me())) { const o = plough(); if (o?.enabled) player.perform(o); }
    }
    console.log('SECS', secs.toFixed(0), 'worst', worst.toFixed(2), 'cut', cut.toFixed(2), 'of', team()?.land.passes, 'order', team()?.land.order.join(' '));
    expect(st.state).toBe('ploughed');
    expect(worst).toBeLessThan(0.45);
    expect(back).toBeLessThan(1e-6);
  });

  it('lets go of the stilts on a step aside; the team waits, then the driver takes the beasts home', () => {
    run(0.5);
    run(1.5, { forward: 1 });
    const T = team();
    if (T) {
      expect(T.v).toBeLessThan(0.05);
      run(70);
      expect(team()?.state ?? 'done').toBe('done');
    }
    expect(zone.fauna.list().some((a) => (a as { yoke?: number }).yoke)).toBe(false);
  });
});
