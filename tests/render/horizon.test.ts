import { expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Frustum } from 'three';
import { Horizon } from '../../src/render/terrain/farTerrain';

it('keeps exactly uncovered visible horizon blocks, including after rotation in place', () => {
  const g = new BufferGeometry();
  const positions: number[] = [];
  for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) {
    for (let i = 0; i < 6; i++) positions.push(x * 10, 0, z * 10);
  }
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const horizon = new Horizon(g, 2);
  const frustum = new Frustum();
  for (const plane of frustum.planes) plane.setComponents(1, 0, 0, -15);
  horizon.cull(frustum);
  expect(g.drawRange.count).toBe(48);
  expect(g.index!.array[0]).toBe(12);
  const mask = new Uint8Array(16).fill(255);
  mask[15] = 0;
  horizon.updateCoverage(mask, 4);
  horizon.cull(frustum);
  expect(g.drawRange.count).toBe(24);
  expect(g.index!.array[0]).toBe(60);
  for (const plane of frustum.planes) plane.setComponents(-1, 0, 0, 15);
  horizon.cull(frustum);
  expect(g.drawRange.count).toBe(0);
  horizon.updateCoverage(mask.fill(0), 4);
  horizon.cull(frustum);
  expect(g.drawRange.count).toBe(48);
  expect(g.index!.array[0]).toBe(0);
});
