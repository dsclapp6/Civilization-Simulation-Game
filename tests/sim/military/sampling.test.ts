// Who of two hosts fights in the detail of a battle (sim/military/battle.ts): each kind of soldier in its own share.
import { describe, expect, it } from 'vitest';
import { takeEven } from '../../../src/sim/military/battle';
import type { UnitKind } from '../../../src/sim/military/types';
import type { Person } from '../../../src/sim/state';

const body = (n: number, k: UnitKind, from: number): Array<{ p: Person; k: UnitKind }> =>
  Array.from({ length: n }, (_, i) => ({ p: { id: from + i } as Person, k }));
const count = (out: Person[], from: number, to: number): number => out.filter((p) => p.id >= from && p.id < to).length;

describe('the sixty of a side', () => {
  it('has as many bows in every ten as the whole host, whatever the order of the roster', () => {
    // the archers are all at the end of the line, or all at its head
    for (const line of [[...body(150, 'levy' as UnitKind, 1000), ...body(50, 'archer' as UnitKind, 2000), ...body(50, 'spear' as UnitKind, 3000)],
      [...body(50, 'archer' as UnitKind, 2000), ...body(50, 'spear' as UnitKind, 3000), ...body(150, 'levy' as UnitKind, 1000)]]) {
      const out = takeEven(line, 60);
      expect(out).toHaveLength(60);
      expect(new Set(out.map((p) => p.id)).size).toBe(60);
      expect(count(out, 1000, 2000)).toBe(36);
      expect(count(out, 2000, 3000)).toBe(12);
      expect(count(out, 3000, 4000)).toBe(12);
    }
  });

  it('keeps those already chosen (the leader, the player), and takes everybody when there is room for all', () => {
    const line = [...body(80, 'levy' as UnitKind, 1000), ...body(20, 'archer' as UnitKind, 2000)];
    const lead = { id: 2005 } as Person;
    const out = takeEven(line, 50, [lead]);
    expect(out[0]).toBe(lead);
    expect(out).toHaveLength(50);
    expect(count(out, 2000, 3000)).toBe(10);
    expect(takeEven(line, 500)).toHaveLength(100);
  });
});
