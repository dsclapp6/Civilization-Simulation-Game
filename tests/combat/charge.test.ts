// Charges (owner's report, Dec 2026: "charging attacks are buggy"). Found by experiment: an order given in the first instant of a
// battle was refused ("No one is left in that group"); horse that charged stood in the press at a walk and were pulled down one by one
// (six in, none out); the enemy line never felt the impact; and a couched lance passed through anyone not already fighting you.
import { describe, expect, it } from 'vitest';
import { S } from '../../src/combat/fighter';
import { SIM_DT } from '../../src/core/time';
import type { GroupOrder } from '../../src/sim/wave3';
import { adultMen, combatRig, setStats } from './helpers';

const KITS = {
  foot: { weapon: 'sword', shield: 'shield', armour: ['padded_armour'] },
  lance: { weapon: 'lance', armour: ['mail_hauberk'] },
  sword: { weapon: 'sword', armour: ['mail_hauberk'] },
};

function rig(seed: string, mine: 'foot' | 'lance' | 'sword', n: number, foes: number) {
  const r = combatRig({ seed, player: true });
  const men = adultMen(r.sim, n + foes, 17, 45);
  men.forEach((p) => { setStats(p, { str: 12, agi: 11, end: 12 }); p.needs.hunger = 1; p.needs.rest = 1; p.rankTier = 2; p.traits = []; });
  const A = men.slice(0, n), B = men.slice(n);
  A.forEach((p) => r.combat.arena.setKitOverride(p.id, KITS[mine]));
  B.forEach((p) => r.combat.arena.setKitOverride(p.id, KITS.foot));
  const pid = r.sim.state.run.playerId;
  const body = r.player!.body()!;
  const id = r.combat.engage([
    { faction: 'house:1', people: [pid, ...A.map((p) => p.id)], mounted: mine === 'foot' ? [] : A.map((p) => p.id) },
    { faction: 'house:2', people: B.map((p) => p.id) },
  ], { at: { x: body.x, z: body.z }, reason: 'battle', command: { side: 0, span: n } });
  const arena = r.combat.arena;
  A.forEach((p, i) => { const f = arena.fighterOf(p.id)!; f.x = body.x - 6 + (i % 6) * 2; f.z = body.z - 35 - Math.floor(i / 6) * 2; });
  B.forEach((p, i) => { const f = arena.fighterOf(p.id)!; f.x = body.x - 8 + (i % 8) * 2; f.z = body.z + 35 + Math.floor(i / 8) * 2; });
  const api = r.combat as unknown as { orderGroup(k: string, o: GroupOrder): { ok: boolean; reason?: string } };
  const live = (ids: number[]) => ids.map((pid2) => arena.fighterOf(pid2)).filter((f): f is NonNullable<typeof f> => !!f && f.active);
  return { r, A: A.map((p) => p.id), B: B.map((p) => p.id), id, arena, api, live };
}

const step = (x: ReturnType<typeof rig>, seconds: number): void => { for (let i = 0; i < Math.round(seconds / SIM_DT); i++) x.r.sim.step(SIM_DT); };

describe('charges', () => {
  it('an order given the moment a battle opens is obeyed (the groups are sorted at once)', () => {
    const x = rig('charge-now', 'foot', 8, 8);
    const res = x.api.orderGroup('all', { kind: 'charge' });
    expect(res.ok).toBe(true);
  });

  it('horse under a charge order ride through, wheel and come again instead of dying in the press', () => {
    for (const kit of ['sword', 'lance'] as const) {
      const x = rig(`charge-horse-${kit}`, kit, 6, 12);
      expect(x.api.orderGroup('all', { kind: 'charge' }).ok).toBe(true);
      step(x, 7);
      // past the first contact: the riders keep their pace (the old way they stood at a walk among the foot)
      let speed = 0, n = 0;
      for (let t = 0; t < 10; t++) { step(x, 1); for (const f of x.live(x.A)) { speed += f.speed; n++; } }
      expect(speed / Math.max(1, n)).toBeGreaterThan(4);
      // and most of them are still in the saddle seventeen seconds in (the old way: none)
      expect(x.live(x.A).filter((f) => f.mounted).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('the impact of a charge shakes the line it strikes', () => {
    const x = rig('charge-shock', 'lance', 6, 12);
    const before = x.live(x.B).reduce((s, f) => s + f.morale, 0) / 12;
    x.api.orderGroup('all', { kind: 'charge' });
    let lowest = before;
    for (let t = 0; t < 9 * 20; t++) {
      x.r.sim.step(SIM_DT);
      const foes = x.live(x.B);
      if (foes.length) lowest = Math.min(lowest, foes.reduce((s, f) => s + f.morale, 0) / foes.length);
    }
    expect(lowest).toBeLessThan(before - 6);
    void S;
  });
});
