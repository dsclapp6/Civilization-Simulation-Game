import { describe, expect, it } from 'vitest';
import { contourInk, parchment, wayDash } from '../../src/ui/core/mapInk';

describe('map ink (the targeted visual upgrade)', () => {
  it('inks contour lines across a slope and the coast, and leaves flat land alone', () => {
    const n = 32;
    const px = new Uint8ClampedArray(n * n * 4).fill(220);
    // a ramp rising 10 m a cell to the east; the west quarter is sea
    const height = Array.from({ length: n * n }, (_, c) => (c % n) * 10);
    contourInk(px, n, height, (c) => c % n < 8, 40);
    const dark = (i: number, j: number): boolean => px[(j * n + i) * 4] < 200;
    expect(dark(7, 5)).toBe(true); // the last sea cell before the shore
    let lines = 0;
    for (let i = 9; i < n - 1; i++) if (dark(i, 10)) lines++;
    expect(lines).toBeGreaterThanOrEqual(4);
    expect(lines).toBeLessThanOrEqual(8);
    const flat = new Uint8ClampedArray(n * n * 4).fill(220);
    contourInk(flat, n, new Array(n * n).fill(25), () => false, 40);
    expect(flat.every((v) => v === 220)).toBe(true);
  });

  it('dashes tracks and paths, not roads; the parchment needs a document', () => {
    expect(wayDash('track')).toBeTruthy();
    expect(wayDash('path')).toBeTruthy();
    expect(wayDash('road')).toBeNull();
    expect(wayDash('highway')).toBeNull();
    if (typeof document === 'undefined') expect(parchment(100, 100)).toBeNull();
  });
});
