// The people a place cannot do without are at their posts as long as it is day (docs/WORK.md §At their posts).
import { beforeAll, describe, expect, it } from 'vitest';
import { makeRig, setClock, type Rig } from './helpers';

describe('at their posts', () => {
  let rig: Rig;
  beforeAll(() => { rig = makeRig(); }, 180_000);
  it('smiths, hosts and sellers are where one looks for them, every day from morning to dusk', () => {
    const { sim, zone } = rig, st = sim.state;
    const off: string[] = [];
    let seen = 0;
    for (let day = 1; day <= 4; day++) for (const f of [0.33, 0.5, 0.62, 0.74]) {
      setClock(sim, 1, day, f);
      for (const p of st.persons.values()) {
        const age = (sim.absDay - p.birthDay) / 16;
        if (p.death || age < 18 || age > 75 || (p.career !== 'smith' && p.career !== 'tavern_keeper') || p.health.conditions.length || p.flags.captive || p.flags.player) continue;
        const kinds = p.career === 'smith' ? ['smithy', 'bloomery'] : ['tavern', 'alehouse'];
        const here = (st.buildingsAt.get(p.settlement) ?? []).filter((b) => kinds.includes(b.kind) && b.construction >= 1);
        if (!here.length) continue;
        seen++;
        const w = zone.sched.whereabouts(p, sim.absDay);
        const near = Math.min(...here.map((b) => Math.hypot(b.x - w.x, b.z - w.z)));
        if (near > 17) off.push(`${p.career} ${p.id} day ${day} ${f}: ${w.activity} ${near.toFixed(0)} m off`);
      }
    }
    expect(seen).toBeGreaterThan(8);
    expect(off.length / seen, off.slice(0, 12).join('\n')).toBeLessThan(0.03);
  });
});
