// What the scouts tell him (src/sim/military/report.ts), and the orders that come of it.
import { describe, expect, it } from 'vitest';
import { scoutReport, wayOrder, type ScoutInput } from '../../../src/sim/military/report';
import type { WallSide } from '../../../src/sim/military/war';
import type { BattleGroupView, GroupKey } from '../../../src/sim/wave3';

const g = (key: GroupKey, count: number, x: number, z: number, over: Partial<BattleGroupView> = {}): BattleGroupView =>
  ({ key, label: key, count, x, z, yaw: 0, order: 'hold', formation: 'line', at: null, target: 0, engaged: false, morale: 0.9, ...over });
const flat = { height: () => 10, walkable: () => true };
const base = (over: Partial<ScoutInput> = {}): ScoutInput => ({
  own: [g('all', 20, 0, 0), g('foot', 14, 0, 0), g('archers', 6, 0, -8)], enemy: [g('foot', 18, 0, 80), g('archers', 6, 0, 90)], storm: null,
  beside: 20, facing: 24, myLevel: 9, theirLevel: 8, ground: flat, ...over,
});

describe('the scouts\' report in the field', () => {
  it('counts them, says how far and in what heart, and offers four ways of which head on is not the best', () => {
    const r = scoutReport(base(), { x: 0, z: 0 })!;
    expect(r.lines[0]).toBe('24 against your 21: 18 men on foot, 6 archers.');
    expect(r.lines[1]).toMatch(/^8[05] m off to the south, in good heart; within|^8[05] m off to the south, in good heart; (you stand within bowshot|out of their bowshot)/);
    expect(r.ways.map((w) => w.id).sort()).toEqual(['front', 'left', 'rear', 'right']);
    expect(['left', 'right', 'rear']).toContain(r.best);
    expect(r.odds).toBeGreaterThan(0.2); expect(r.odds).toBeLessThan(0.6);
  });
  it('the ground and their horse change its mind; water bars a way', () => {
    // +z is south; a man looking south has the west on his right hand (−x)
    const horse = scoutReport(base({ enemy: [g('foot', 18, 0, 80), g('horse', 5, 45, 80)] }), { x: 0, z: 0 })!;
    const east = horse.ways.find((w) => w.id === 'left')!, west = horse.ways.find((w) => w.id === 'right')!;
    expect(east.why).toMatch(/horse/);
    expect(west.risk).toBeLessThan(east.risk);
    const river = scoutReport(base({ ground: { height: () => 10, walkable: (x) => x > -14 } }), { x: 0, z: 0 })!;
    expect(river.ways.find((w) => w.id === 'right')).toMatchObject({ word: 'barred' });
    expect(river.best).not.toBe('right');
    const hill = scoutReport(base({ ground: { height: (x) => (x > 20 ? 24 : 10), walkable: () => true } }), { x: 0, z: 0 })!;
    expect(hill.ways.find((w) => w.id === 'left')!.why).toMatch(/downhill/);
    expect(hill.best).toBe('left');
  });
  it('told to all, the bows hold them from the front while the rest go round and fall on', () => {
    const r = scoutReport(base(), { x: 0, z: 0 })!, left = r.ways.find((w) => w.id === 'left')!;
    const foot = wayOrder(left, 'foot', true, { x: 0, z: 0 }, false), bows = wayOrder(left, 'archers', true, { x: 0, z: -8 }, false);
    expect(foot).toMatchObject({ kind: 'advance', then: 'charge' });
    expect(foot.via!.length).toBe(2);
    expect(bows.then).toBe('loose'); expect(bows.via).toBeUndefined();
    expect(Math.hypot(bows.at!.x - 0, bows.at!.z - left.path[2].z)).toBeCloseTo(46, 0);
  });
});

describe('the scouts\' report before a wall', () => {
  const side = (id: number, over: Partial<WallSide>): WallSide => {
    const a = (id * Math.PI) / 2;
    return { id, dir: ['north', 'east', 'south', 'west'][id], cx: 0, cz: 0, x: Math.sin(a) * 60, z: -Math.cos(a) * 60, gate: false, posts: 8, men: 4, ladders: 0, climb: true, breach: false, ...over };
  };
  it('names the gate, each wall and who is on it; the empty side is best while the gate holds, the gate once it is broken', () => {
    const storm = { settlement: 1, gate: 'shut' as const, gateIntegrity: 1, rams: 0, ladders: 0, onWalls: 0, breaches: 0, stationed: 12, engines: 0, attacking: true,
      sides: [side(0, { men: 0 }), side(1, { men: 5 }), side(2, { gate: true, gx: 0, gz: 52, men: 7 }), side(3, { men: 5, climb: false })] };
    const own = [g('all', 20, 0, 92), g('foot', 20, 0, 92)];
    const r = scoutReport(base({ own, storm }), { x: 0, z: 90 })!;
    expect(r.ways.map((w) => w.id)).toEqual(['gate', 'wall0', 'wall1', 'wall2']);
    expect(r.best).toBe('wall0');
    expect(r.ways[1].path.length).toBeGreaterThan(2); // round the place, not through it
    for (const p of r.ways[1].path) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(55);
    expect(scoutReport(base({ own, storm: { ...storm, gate: 'broken', gateIntegrity: 0 } }), { x: 0, z: 90 })!.best).toBe('gate');
    expect(scoutReport(base({ storm: { ...storm, attacking: false } }), { x: 0, z: 90 })!.ways).toHaveLength(0);
  });
});
