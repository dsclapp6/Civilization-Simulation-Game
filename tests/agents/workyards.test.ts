// The yards where people work (docs/WORKSHOPS.md): the hammer comes down on an anvil, the striker stands across from the smith while he
// does, metal is poured into moulds, the men strike pells and each other's shields, not the air; the knights ride their rounds.
import { beforeAll, describe, expect, it } from 'vitest';
import { Mode, newIntent } from '../../src/agents/schedule';
import { BUILDINGS } from '../../src/content/types';
import type { BuildingState, Person } from '../../src/sim/state';
import { stopAt, workYards, type WorkYards } from '../../src/sim/workyards';
import type { Settlement } from '../../src/world/types';
import { makeRig, run, setClock, type Rig } from './helpers';

let rig: Rig;
let Y: WorkYards;
const I = newIntent();

beforeAll(() => { rig = makeRig(); Y = workYards(rig.world, rig.sim.state); }, 180000);

const all = (kind: string): BuildingState[] => [...rig.sim.state.buildings.values()].filter((b) => b.kind === kind && b.construction >= 1);
const men = (career: string): Person[] => [...rig.sim.state.persons.values()].filter((p) => p.career === career && !p.death && p.health.hp > 0.7 && !p.flags.captive);
/** How far a stop's work (half a metre ahead of him) is from the thing nearest to it. */
function reach(y: NonNullable<ReturnType<WorkYards['of']>>, s: { x: number; z: number; yaw: number }, kinds: string[]): number {
  const ax = s.x + Math.sin(s.yaw) * 0.6, az = s.z + Math.cos(s.yaw) * 0.6;
  return Math.min(...y.props.filter((q) => kinds.includes(q.kind)).map((q) => Math.hypot(q.x - ax, q.z - az)));
}

describe('a smith\'s yard', () => {
  it('has an anvil, a hearth, a slack tub and moulds before most smithies, and none of it in the street or another house', () => {
    const smithies = all('smithy');
    expect(smithies.length).toBeGreaterThan(5);
    let full = 0;
    for (const b of smithies) {
      const y = Y.of(b);
      if (!y) continue;
      const kinds = new Set(y.props.map((q) => q.kind));
      if (kinds.has('anvil') && kinds.has('forge_hearth') && kinds.has('mould_bench')) full++;
      for (const q of y.props) for (const o of rig.sim.state.buildingsAt.get(b.settlement) ?? []) {
        if (o.id === b.id) continue;
        const d = BUILDINGS[o.kind], dx = q.x - o.x, dz = q.z - o.z, c = Math.cos(o.rot), s = Math.sin(o.rot);
        expect(Math.abs(dx * c - dz * s) < d.w / 2 && Math.abs(dx * s + dz * c) < d.d / 2).toBe(false);
      }
    }
    expect(full / smithies.length).toBeGreaterThan(0.5);
  });

  it('every blow of a hammer or a sledge is over an anvil or the moulds, every pour over the moulds', () => {
    for (const b of all('smithy')) {
      const y = Y.of(b);
      for (const r of y?.rounds ?? []) for (const s of r.stops) {
        if (s.anim === 'work_hammer' || s.anim === 'work_sledge') expect(reach(y!, s, ['anvil', 'mould_bench']), `${r.id} ${s.anim}`).toBeLessThan(0.5);
        if (s.anim === 'work_pour') expect(reach(y!, s, ['mould_bench'])).toBeLessThan(0.5);
      }
    }
  });

  it('the striker is across the anvil exactly while the smith is at it with the bar', () => {
    const y = Y.of(all('smithy').find((b) => (Y.of(b)?.props.length ?? 0) >= 5)!)!;
    const smith = y.rounds.find((r) => r.id === 'smith')!, striker = y.rounds.find((r) => r.id === 'striker')!;
    expect(striker.seconds).toBe(smith.seconds);
    const a = { index: 0, into: 0 }, c = { index: 0, into: 0 };
    let together = 0;
    for (let t = 0; t < smith.seconds; t += 0.5) {
      const s = smith.stops[stopAt(smith.stops, smith.seconds, t, a).index], k = striker.stops[stopAt(striker.stops, striker.seconds, t, c).index];
      if (k.anim === 'work_sledge') { expect(s.anim).toBe('work_hammer'); expect(Math.hypot(s.x - k.x, s.z - k.z)).toBeLessThan(1.6); together++; }
    }
    expect(together).toBeGreaterThan(50);
  });
});

describe('the day of people at work', () => {
  it('sends smiths to a round of their yard, one to each place', () => {
    setClock(rig.sim, 1, 2, 0.4);
    const at = new Map<string, number>();
    let rounds = 0, n = 0;
    for (const p of men('smith')) {
      rig.zone.sched.intent(p, rig.sim.absDay, I);
      if (I.activity !== 'work' || I.indoors || I.travel < 1) continue;
      n++;
      if (I.mode !== Mode.Rounds) { expect(I.anim, I.label).not.toBe('work_hammer'); continue; }
      rounds++;
      const k = `${I.building}:${I.label}:${I.rounds![0].x}`;
      expect(at.has(k), k).toBe(false);
      at.set(k, p.id);
    }
    expect(n).toBeGreaterThan(3);
    expect(rounds / n).toBeGreaterThan(0.5);
  });

  it('nobody at drill strikes at the air: a pell, a straw man or a partner is before him', () => {
    let blows = 0;
    for (const day of [1, 2, 3]) {
      setClock(rig.sim, 1, day, 0.4);
      for (const p of [...men('squire'), ...men('knight'), ...men('soldier'), ...men('man_at_arms'), ...men('sergeant')]) {
        rig.zone.sched.intent(p, rig.sim.absDay, I);
        if (I.activity !== 'practice' || I.indoors) continue;
        if (I.mode === Mode.Rounds) { for (const s of I.rounds!) if (s.anim.startsWith('attack')) { expect(s.bout).toBeTruthy(); blows++; } }
        else if (I.mode !== Mode.Shoot) expect(I.anim.startsWith('attack'), `${p.career} ${I.label}`).toBe(false);
      }
    }
    expect(blows).toBeGreaterThan(5);
  });

  it('knights ride the bounds; some of the sergeants and men-at-arms ride and some walk', () => {
    let ridden = 0, walked = 0;
    for (const season of [0, 1]) for (const day of [1, 2, 3]) {
      setClock(rig.sim, season, day, 0.4);
      for (const p of [...men('knight'), ...men('sergeant'), ...men('man_at_arms'), ...men('soldier')]) {
        rig.zone.sched.intent(p, rig.sim.absDay, I);
        if (I.activity !== 'patrol' || I.mode !== Mode.Rounds || I.travel < 1) continue;
        expect(I.rounds!.length).toBeGreaterThan(1);
        if (I.ride) { ridden++; expect(I.rounds!.every((s) => !!s.gait)).toBe(true); } else walked++;
        if (p.career === 'knight') expect(I.ride).toBe(true);
      }
    }
    expect(ridden).toBeGreaterThan(5);
    expect(walked).toBeGreaterThan(5);
  });
});

describe('in the zone', () => {
  it('a smith walks to his anvil, stands at it and hammers, and sparks fly', () => {
    setClock(rig.sim, 1, 2, 0.38);
    const smith = men('smith').find((p) => { rig.zone.sched.intent(p, rig.sim.absDay, I); return I.mode === Mode.Rounds && I.label === 'Forging a blade' && I.travel >= 1; })!;
    expect(smith).toBeTruthy();
    const b = rig.sim.state.buildings.get(I.building)!;
    rig.focus.x = b.x; rig.focus.z = b.z;
    rig.zone.resync();
    let hammered = 0, sparks = 0, poured = 0;
    const heard = new Set<string>();
    const off = rig.sim.events.on('noise', (e) => { heard.add(e.sfx); });
    const anvils = Y.of(b)!.props.filter((q) => q.kind === 'anvil' || q.kind === 'mould_bench');
    for (let k = 0; k < 95; k++) {
      run(rig.sim, 1);
      const a = rig.zone.agent(smith.id);
      if (!a) continue;
      if (a.draw.anim === 'work_hammer') {
        hammered++;
        const hx = a.x + Math.sin(a.yaw) * 0.6, hz = a.z + Math.cos(a.yaw) * 0.6;
        expect(Math.min(...anvils.map((q) => Math.hypot(q.x - hx, q.z - hz)))).toBeLessThan(0.55);
      }
      if (a.draw.anim === 'work_pour') { poured++; expect(a.draw.mainHand).toBe('crucible_pour'); }
      sparks += rig.sim.view.drainFx().filter((f) => f.kind === 'sparks').length;
    }
    off();
    expect(hammered).toBeGreaterThan(20);
    expect(poured).toBeGreaterThan(3);
    expect(sparks).toBeGreaterThan(10);
    expect([...heard]).toContain('clank');
  });

  it('a knight on patrol is on a horse and gets on', () => {
    setClock(rig.sim, 1, 1, 0.4);
    let k: Person | undefined;
    for (const day of [1, 2, 3]) {
      setClock(rig.sim, 1, day, 0.38);
      k = men('knight').find((p) => { rig.zone.sched.intent(p, rig.sim.absDay, I); return I.ride && I.activity === 'patrol' && I.travel >= 1; });
      if (k) break;
    }
    expect(k).toBeTruthy();
    const s = rig.world.settlements.find((q: Settlement) => q.id === k!.settlement)!;
    rig.focus.x = I.x + (s.x - I.x) * 0.2; rig.focus.z = I.z + (s.z - I.z) * 0.2;
    rig.zone.resync();
    run(rig.sim, 2);
    const a = rig.zone.agent(k!.id)!;
    expect(a).toBeTruthy();
    expect(a.draw.mount).toBeTruthy();
    const x0 = a.x, z0 = a.z;
    let far = 0;
    for (let i = 0; i < 30; i++) { run(rig.sim, 1); const q = rig.zone.agent(k!.id); if (q) far = Math.max(far, Math.hypot(q.x - x0, q.z - z0)); }
    expect(far).toBeGreaterThan(12);
  });
});
