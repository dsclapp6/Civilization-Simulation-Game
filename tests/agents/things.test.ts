import { describe, expect, it } from 'vitest';
import { Things, type Thing } from '../../src/agents/nav/things';
import { thingOf } from '../../src/app/solids';

const make = (list: Thing[]): Things => { const t = new Things(); t.add(() => ({ version: 1, list })); t.refresh(); return t; };
const table: Thing = { x: 10, z: 10, rot: 0.6, hw: 1, hd: 0.4, h: 0.8, flat: true };

describe('things in the open are solid', () => {
  it('a body walking at a table never gets into it, from any side', () => {
    const t = make([table]);
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, p = { x: 10 + Math.sin(a) * 4, z: 10 + Math.cos(a) * 4 };
      for (let i = 0; i < 200; i++) {
        const x0 = p.x, z0 = p.z, d = Math.hypot(10 - x0, 10 - z0) || 1;
        p.x += ((10 - x0) / d) * 0.05; p.z += ((10 - z0) / d) * 0.05;
        t.hold(x0, z0, p, 0.3);
        expect(Things.depth(table, p.x, p.z, 0.3)).toBeLessThan(1e-6);
      }
    }
  });
  it('one who has risen from a bench can walk out, and feet above it pass over', () => {
    const t = make([table]);
    const p = { x: 10, z: 10 };
    for (let i = 0; i < 60; i++) { const x0 = p.x, z0 = p.z; p.x += 0.05; t.hold(x0, z0, p, 0.3); }
    expect(p.x).toBeGreaterThan(11.5);
    const q = { x: 10, z: 10.2 };
    expect(t.hold(10, 11.5, q, 0.3, 0.9)).toBe(false);
  });
  it('a walker goes round what stands in his way and gets to the other side', () => {
    const list: Thing[] = [table, { x: 12.4, z: 11, rot: 0.2, hw: 0.4, hd: 0.4, h: 0.9 }, { x: 10, z: 13, rot: 1.2, hw: 1.8, hd: 0.8, h: 1.4 }];
    const t = make(list), out = { x: 0, z: 0 };
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, p = { x: 10.5 + Math.sin(a) * 6, z: 11 + Math.cos(a) * 6 }, g = { x: 10.5 - Math.sin(a) * 6, z: 11 - Math.cos(a) * 6 };
      let n = 0;
      for (; n < 700 && Math.hypot(g.x - p.x, g.z - p.z) > 0.4; n++) {
        const to = t.detour(p.x, p.z, g.x, g.z, 0.28, g.x, g.z, out, () => true) ? out : g;
        const x0 = p.x, z0 = p.z, d = Math.hypot(to.x - x0, to.z - z0) || 1;
        p.x += ((to.x - x0) / d) * 0.045; p.z += ((to.z - z0) / d) * 0.045;
        t.hold(x0, z0, p, 0.28, 0, g.x, g.z, true);
      }
      expect(n, `from ${k}`).toBeLessThan(600);
    }
  });
  it('takes the size of a thing from its model', () => {
    const c = thingOf('table', 0, 0, 0)!;
    expect(c.hw).toBeGreaterThan(0.6); expect(c.hw).toBeLessThan(1.3); expect(c.h).toBeLessThan(1);
    expect(thingOf('washing_line', 0, 0, 0)).toBeNull();
  });
});
