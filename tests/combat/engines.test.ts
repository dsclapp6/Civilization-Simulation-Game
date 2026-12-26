// Throwing engines and cauldrons (combat/engines.ts, siegeEvents.ts; docs/WAR.md §Engines): stones that kill whom they land on, crews, the
// defenders' own engines, oil on the men at the gate.
import { describe, expect, it } from 'vitest';
import { loftSpeed } from '../../src/combat/engines';
import { stepFor } from './helpers';
import { storm, type Storm } from './stormHelpers';

const sceneOf = (t: Storm) => t.r.combat.arena.fights.get(t.id)!.scene!;

describe('throwing engines', () => {
  it('a stone comes down where it was sent, high over the walls', () => {
    for (const [d, dy] of [[40, -4], [90, 0], [150, 8]] as const) {
      const v = loftSpeed(d, dy, 0.86), t = d / (Math.cos(0.86) * v);
      expect(Math.sin(0.86) * v * t - 0.5 * 9.81 * t * t).toBeCloseTo(dy, 3);
      expect(t).toBeLessThan(9);
    }
  });

  it('whoever is under it is dead, those beside him are thrown down', () => {
    const t = storm('eng-crush', { archers: 0, foot: 16 }, { archers: 0, foot: 10 }, { rams: 0, ladders: 0, engines: 0, defEngines: 0, unplanned: false });
    const a = t.r.combat.arena, sc = sceneOf(t);
    stepFor(t.r.sim, 0.2);
    const men = t.attackers.map((id) => a.fighterOf(id)!).filter((f) => f.active);
    const [under, beside, away] = men;
    beside.x = beside.px = under.x + 2.2; beside.z = beside.pz = under.z;
    away.x = away.px = under.x + 9; away.z = away.pz = under.z;
    const before = away.person!.health.hp;
    sc.stoneLanded({ id: 1, kind: 'stone', x: under.x, y: under.y, z: under.z, vx: 0, vy: 0, vz: 0, shooter: -1, side: sc.defenderSide, fight: t.id, dmg: 0, ap: 0, weapon: 'stone', age: 1, stuck: false, stuckAge: 0, inBody: false, x0: 0, z0: 0, range: 400 });
    expect(under.person!.death).toBeTruthy();
    expect(sc.engines.crushed).toBeGreaterThan(0);
    expect(beside.person!.health.hp).toBeLessThan(1);
    expect(away.person!.health.hp).toBe(before);
  });

  it('the place\'s own engines stand inside the walls, are served by a crew, and throw at the host', () => {
    const t = storm('eng-within', { archers: 0, foot: 24 }, { archers: 4, foot: 16 }, { rams: 0, ladders: 0, engines: 0, defEngines: 2, unplanned: false });
    const sc = sceneOf(t);
    stepFor(t.r.sim, 0.2);
    const own = sc.engines.list(sc.defenderSide);
    expect(own.length).toBeGreaterThan(0);
    for (const w of own) { expect(Math.abs(w.x - t.fort.cx)).toBeLessThan(t.fort.half); expect(Math.abs(w.z - t.fort.cz)).toBeLessThan(t.fort.half); expect(w.crew.length).toBeGreaterThan(0); }
    for (let i = 0; i < 70 && !sc.engines.thrown; i++) stepFor(t.r.sim, 0.5);
    expect(sc.engines.thrown).toBeGreaterThan(0);
  });

  it('an engine nobody serves does not throw; a stone that meets one breaks it', () => {
    const t = storm('eng-crew', { archers: 0, foot: 12 }, { archers: 0, foot: 6 }, { rams: 0, ladders: 0, engines: 1, unplanned: false });
    const sc = sceneOf(t), w = sc.engines.list(sc.attackerSide)[0];
    stepFor(t.r.sim, 0.2);
    w.crew = []; w.cool = 0;
    expect(sc.engines.step(w, 1)).toBe(false);
    expect(sc.engines.thrown).toBe(0);
    sc.stoneLanded({ id: 2, kind: 'stone', x: w.x + 1, y: w.y, z: w.z, vx: 0, vy: 0, vz: 0, shooter: -1, side: sc.defenderSide, fight: t.id, dmg: 0, ap: 0, weapon: 'stone', age: 1, stuck: false, stuckAge: 0, inBody: false, x0: 0, z0: 0, range: 400 });
    expect(w.state).toBe('broken');
  });
});

describe('the cauldron over the gate', () => {
  it('oil: a shout first, then those before the gate are scalded, and the ground burns', () => {
    const t = storm('eng-oil', { archers: 0, foot: 18 }, { archers: 2, foot: 8 }, { rams: 0, ladders: 0, engines: 0, boil: 'oil', unplanned: false });
    const a = t.r.combat.arena, sc = sceneOf(t);
    stepFor(t.r.sim, 0.2);
    expect(sc.events.begin('boil')).toBe(false); // (not hot yet)
    sc.events.pot.cool = 0;
    const s = sc.stage(1.8), men = t.attackers.map((id) => a.fighterOf(id)!).filter((f) => f.active);
    men.slice(0, 5).forEach((f, i) => { f.x = f.px = s.x + (i - 2) * 0.8; f.z = f.pz = s.z; });
    const hp = men.slice(0, 5).map((f) => f.person!.health.hp);
    expect(sc.events.begin('boil')).toBe(true);
    stepFor(t.r.sim, 0.5);
    expect(men.slice(0, 5).map((f) => f.person!.health.hp)).toEqual(hp); // a breath to get away
    stepFor(t.r.sim, 1.6);
    expect(men.slice(0, 5).filter((f, i) => f.person!.health.hp < hp[i] - 0.15).length).toBeGreaterThan(1);
    expect(sc.events.potReady()).toBe(false);
  });

  it('a place with nothing on the fire tips nothing', () => {
    const t = storm('eng-dry', { archers: 0, foot: 8 }, { archers: 0, foot: 4 }, { rams: 0, ladders: 0, engines: 0, boil: 'none', unplanned: false });
    const sc = sceneOf(t);
    sc.events.pot.cool = 0;
    expect(sc.events.begin('boil')).toBe(false);
  });
});
