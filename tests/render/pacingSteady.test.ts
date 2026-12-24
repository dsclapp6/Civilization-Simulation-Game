// The sharpness of the world gives way when every frame is a little late, not only when some are very late (docs/BROWSER-ENGINE.md §Frame budget).
import { describe, expect, it } from 'vitest';
import { Pacing } from '../../src/render/pacing';

const run = (ms: number, gpu: number, seconds = 12): Pacing => {
  const p = new Pacing();
  p.reset(1);
  for (let t = 0; t < seconds * 1000; t += ms) p.sample(ms, 60, gpu);
  return p;
};

describe('a room that takes 20 ms a frame', () => {
  it('is drawn a little less sharp until it keeps up', () => {
    const p = run(20.4, 20);
    expect(p.scale).toBeLessThan(1);
    expect(p.scale).toBeGreaterThanOrEqual(0.5);
  });
  it('one that keeps up is left alone, and so is one the processor is late with', () => {
    expect(run(16.7, 14).scale).toBe(1);
    expect(run(20.4, 4).scale).toBe(1);
  });
});
