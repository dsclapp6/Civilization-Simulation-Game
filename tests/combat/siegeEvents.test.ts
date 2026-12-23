// What nobody can plan in a storm (combat/siegeEvents.ts): volleys, sorties, stones from the gate.
import { describe, expect, it } from 'vitest';
import { R, S } from '../../src/combat/fighter';
import { lob } from '../../src/combat/siegeEvents';
import { stepFor } from './helpers';
import { storm } from './stormHelpers';

describe('a storm is not all orders', () => {
  it('a lob comes down where it was sent', () => {
    for (const [d, dy] of [[20, -6], [60, 5], [85, -7]] as const) {
      const [vh, vy] = lob(d, dy, 0.6);
      const t = d / vh;
      expect(vy * t - 0.5 * 9.81 * t * t).toBeCloseTo(dy, 4);
      expect(t).toBeLessThan(4.5);
    }
  });

  it('a volley from the walls: the men with shields get under them, arrows come down, and most of the shielded live', () => {
    const t = storm('ev-volley', { archers: 0, foot: 24 }, { archers: 10, foot: 8 }, { rams: 0, ladders: 0 });
    const a = t.r.combat.arena, fight = a.fights.get(t.id)!, sc = fight.scene!;
    // they have come within bowshot
    const s = sc.stage(24);
    t.attackers.forEach((id, i) => { const f = a.fighterOf(id)!; f.x = f.px = s.x + (i % 6) * 1.6 - 4; f.z = f.pz = s.z + Math.floor(i / 6) * 1.6; });
    stepFor(t.r.sim, 0.1);
    expect(sc.events.begin('volley-out')).toBe(true);
    const men = t.attackers.map((id) => a.fighterOf(id)!);
    const under = men.filter((f) => f.st === S.Block);
    expect(under.length).toBeGreaterThan(5);
    for (const f of under) { expect(f.gear.shield).toBeTruthy(); expect(f.guardLine).toBe('high'); }
    expect(men.some((f) => sc.events.ducks(f))).toBe(true);
    let seen = 0;
    for (let i = 0; i < 30; i++) { stepFor(t.r.sim, 0.2); seen = Math.max(seen, a.env.proj.flying.length); }
    expect(seen).toBeGreaterThan(8);
    expect(under.filter((f) => f.alive).length).toBeGreaterThan(under.length * 0.7);
  });

  it('the besiegers\' archers answer, and the men on the wall keep their heads down for a moment', () => {
    const t = storm('ev-answer', { archers: 10, foot: 10 }, { archers: 8, foot: 8 }, { rams: 0, ladders: 0 });
    const a = t.r.combat.arena, sc = a.fights.get(t.id)!.scene!;
    stepFor(t.r.sim, 0.1);
    expect(sc.events.begin('volley-in')).toBe(true);
    const wall = t.defenders.map((id) => a.fighterOf(id)!).filter((f) => f.onWall);
    expect(wall.some((f) => sc.events.ducks(f))).toBe(true);
    // then they are up again, each in his own time: out to shoot, and back behind the merlon to nock the next arrow
    const up = new Set<number>(), back = new Set<number>();
    stepFor(t.r.sim, 8);
    for (let i = 0; i < 40; i++) { stepFor(t.r.sim, 0.25); for (const f of wall) if (f.active) (sc.events.ducks(f) ? back : up).add(f.key); }
    expect(up.size).toBeGreaterThan(wall.length * 0.6);
    expect(back.size).toBeGreaterThan(0);
  });

  it('a sortie: the gate opens, the best of them come out at the ram, go back, and it is shut again', () => {
    const t = storm('ev-sortie', { archers: 0, foot: 14 }, { archers: 4, foot: 24 }, { rams: 1, ladders: 0 });
    const a = t.r.combat.arena, sc = a.fights.get(t.id)!.scene!;
    stepFor(t.r.sim, 0.2);
    expect(sc.gateOpen()).toBe(false);
    expect(sc.events.begin('sortie')).toBe(true);
    expect(sc.gateOpen()).toBe(true);
    const men = sc.events.sortie!.men.slice();
    expect(men.length).toBeGreaterThanOrEqual(5);
    for (const f of men) expect(f.role).toBe(R.Sortie);
    let out = 0;
    for (let i = 0; i < 70 && sc.events.sortie; i++) { stepFor(t.r.sim, 0.5); out = Math.max(out, men.filter((f) => f.alive && !sc.within(f)).length); }
    expect(out).toBeGreaterThan(2);
    expect(sc.events.sortie).toBeNull();
    // shut, or held by the besiegers who got into it
    expect(sc.gateOpen()).toBe(sc.gateBroken());
  });

  it('stones on the ram: now and then its beam breaks, and another is brought up', () => {
    const t = storm('ev-stones', { archers: 0, foot: 24 }, { archers: 0, foot: 6 }, { rams: 1, ladders: 0, unplanned: false });
    const sc = t.r.combat.arena.fights.get(t.id)!.scene!;
    const ram = sc.works.find((w) => w.kind === 'ram')!;
    for (let i = 0; i < 160 && ram.phase !== 'batter'; i++) stepFor(t.r.sim, 0.5);
    expect(ram.phase).toBe('batter');
    for (let i = 0; i < 40 && ram.state === 'ok'; i++) sc.events.begin('stones');
    expect(ram.state).toBe('broken');
    stepFor(t.r.sim, 16);
    expect(ram.state).toBe('ok');
    expect(ram.phase).toBe('march');
  });

  it('in a storm left to itself something unplanned happens', () => {
    const t = storm('ev-self', { archers: 8, foot: 30 }, { archers: 8, foot: 20 });
    const sc = t.r.combat.arena.fights.get(t.id)!.scene!;
    for (let i = 0; i < 16 && !sc.events.log.length; i++) stepFor(t.r.sim, 5);
    expect(sc.events.log.length).toBeGreaterThan(0);
  });
});
