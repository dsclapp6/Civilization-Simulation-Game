// Which cities build throwing engines, and who has them (sim/military/engines.ts).
import { describe, expect, it } from 'vitest';
import { engineCities } from '../../../src/sim/military/engines';
import type { Settlement } from '../../../src/world/types';

const place = (id: number, kind: string, population: number): Settlement => ({ id, kind, population, x: 0, z: 0 }) as unknown as Settlement;

describe('cities that build engines', () => {
  it('the greatest city always, some of the others, and no village or castle', () => {
    const settlements = [place(1, 'city', 900), place(2, 'city', 400), place(3, 'city', 420), place(4, 'city', 380), place(5, 'town', 300), place(6, 'castle', 120), place(7, 'village', 80)];
    const c = engineCities({ settlements });
    expect(c.has(1)).toBe(true);
    expect(c.size).toBeGreaterThan(1);
    expect(c.size).toBeLessThan(4);
    for (const id of [5, 6, 7]) expect(c.has(id)).toBe(false);
  });
});
