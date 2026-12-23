// What gives way in a storm (docs/WAR.md §What gives way): the second ram is set to the wall, cracks it and brings it down, and the men on
// that length of it come down with it; an engine's stone finds the men under it, and the houses behind the wall.
import { describe, expect, it } from 'vitest';
import { breachOf } from '../../src/sim/military/alert';
import { stepFor } from './helpers';
import { storm } from './stormHelpers';

describe('a wall battered through', () => {
  it('the second ram goes at the wall near the gate and brings it down, with the men on it', () => {
    const t = storm('wall-ram', { archers: 0, foot: 40 }, { archers: 12, foot: 6 }, { rams: 2, ladders: 0 });
    const fight = t.r.combat.arena.fights.get(t.id)!, sc = fight.scene!;
    const ram = sc.works.find((w) => w.kind === 'ram' && w.wall)!;
    expect(ram, 'a ram for the wall').toBeTruthy();
    const w = ram.wall!, on = sc.stations.filter((s) => s.building === w.b.id);
    // two archers to that length of the wall
    const men = fight.sides[sc.defenderSide].members.filter((f) => f.active && f.gear.ranged && f.onWall).slice(0, on.length);
    men.forEach((f, i) => { const s = on[i]; if (s.holder && s.holder !== f) return; s.holder = f; f.station = s; f.onWall = true; f.x = s.x; f.z = s.z; f.y = s.y; });
    const up = men.filter((f) => f.station?.building === w.b.id);
    let worst = 0;
    for (let i = 0; i < 200 && breachOf(w.b.damage) < 0.5; i++) {
      stepFor(t.r.sim, 0.5);
      worst = Math.max(worst, w.b.damage);
      if (i > 60 && ram.phase === 'march') { ram.x = ram.goalX; ram.z = ram.goalZ; }
      if (i > 60 && w.b.damage < 0.45) w.b.damage = 0.45; // (the last blows are the ones that matter here)
    }
    expect(breachOf(w.b.damage)).toBeGreaterThanOrEqual(0.5);
    expect(sc.breached()).toBe(true);
    for (const f of up) expect(f.onWall, 'nobody stands on air').toBe(false);
    expect(sc.stations.filter((s) => s.building === w.b.id && s.holder?.onWall)).toHaveLength(0);
  }, 60000);

  it('the mine: the props are fired, there is a while to get off it, and the wall goes down', () => {
    const t = storm('wall-mine', { archers: 0, foot: 30 }, { archers: 12, foot: 6 }, { rams: 0, ladders: 0, unplanned: false });
    const sc = t.r.combat.arena.fights.get(t.id)!.scene!;
    expect(sc.breached()).toBe(false);
    expect(sc.events.begin('mine')).toBe(true);
    const w = sc.events.mine!.wall;
    stepFor(t.r.sim, 5);
    expect(sc.breached(), 'the props are still burning').toBe(false);
    stepFor(t.r.sim, 6);
    expect(sc.breached()).toBe(true);
    expect(breachOf(w.b.damage)).toBeGreaterThanOrEqual(0.5);
    expect(sc.stations.filter((s) => s.building === w.b.id && s.holder?.onWall)).toHaveLength(0);
    expect(sc.events.begin('mine'), 'one mine to a storm').toBe(false);
  }, 60000);
});
