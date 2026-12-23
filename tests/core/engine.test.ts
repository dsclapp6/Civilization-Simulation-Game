import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { contacts, installEngine, settleTrade } from '../../src/engine/kernels';
import { distanceTransform, boxBlur, slopeField, NN } from '../../src/world/grid';
import { TerrainNodeJob } from '../../src/render/terrain/nodeBuilder';
import { PALETTE } from '../../src/assets/palette';
import { Simplex2 } from '../../src/core/noise';
import { Rng } from '../../src/core/rng';
import { makeGroundStyle } from '../../src/render/terrain/groundStyle';
import { makeFakeWorld } from '../render/fakeWorld';
import { Pathfinder, PathBuf } from '../../src/agents/nav/path';
import type { NavGrid } from '../../src/agents/nav/grid';
import type { Obstacles } from '../../src/agents/nav/obstacles';
import { Pacing, SCALE_MIN, startScale } from '../../src/render/pacing';

it('keeps TypeScript and Rust terrain, navigation and trade in agreement', async () => {
  const heights = Float32Array.from({ length: NN }, (_, i) => Math.sin(i * 0.4) * 270);
  const seeds = Uint8Array.from(heights, h => h > 269.9 ? 1 : 0);
  const world = makeFakeWorld();
  const terrain = () => {
    const job = new TerrainNodeJob({ world, style: makeGroundStyle(PALETTE), noise: new Simplex2(new Rng(23)),
      x0: 3000, z0: 3100, size: 62.5, res: 32, seed: 0xffffffff });
    job.step(Infinity);
    const { position, normal, color, mat, mat2 } = job.result();
    return [distanceTransform(seeds), boxBlur(heights, 5), slopeField(heights), position, normal, color, mat, mat2];
  };
  const routes = () => {
    const cost = (x: number, z: number) => (x === 18 && z !== 32) || x < 0 || z < 0 || x >= 200 || z >= 200 ? 0 : 8 + ((x * z) % 23);
    const grid = { cost, copyTile(x: number, z: number, dst: Uint8Array) {
      for (let i = 0; i < 256; i++) dst[i] = cost(x * 16 + (i & 15), z * 16 + (i >> 4));
    } } as NavGrid;
    const pf = new Pathfinder(grid, { blocked: () => false } as unknown as Obstacles);
    return [0, 8, 60, 512].flatMap(limit => [0, 31, 121, 208, 387].map(z => {
      const out = new PathBuf();
      pf.find(5, 3, 185, z, limit, out);
      return out;
    }));
  };
  const a = terrain(), paths = routes();
  const bytes = readFileSync('src/engine/core.wasm');
  await installEngine(Uint8Array.from(bytes).buffer);
  const b = terrain();
  for (let i = 0; i < a.length; i++) {
    const delta = a[i].findIndex((x, j) => x !== b[i][j]);
    expect(delta, 'buffer ' + i).toBe(-1);
  }
  expect(routes()).toEqual(paths);
  const rows = [100, 1, 3].map(x => ({ stock: [x], target: new Float64Array([10]) }));
  expect(settleTrade([[0, 1, 1500], [1, 2, 1500]], [0], [0], id => rows[id])).toBe(true);
  expect(rows.map(r => r.stock[0])).toEqual([85.15, 13.54, 4.8]);
});

it('ignores one hitch, limits pixel count and recovers more slowly than it sheds load', () => {
  const p = new Pacing();
  expect(startScale(1920, 1080, 1, 'medium')).toBeCloseTo(0.85);
  expect(startScale(1280, 720, 1, 'high')).toBe(1);
  for (let i = 0; i < 150; i++) p.sample(i === 95 ? 170 : 16, 60);
  expect(p.scale).toBe(1);
  for (let i = 0; i < 250; i++) p.sample(45, 60);
  expect(p.scale).toBe(SCALE_MIN);
  for (let i = 0; i < 160; i++) p.sample(16, 60);
  expect(p.scale).toBe(SCALE_MIN);
  for (let i = 0; i < 400; i++) p.sample(16, 60);
  expect(p.scale).toBeGreaterThan(SCALE_MIN);
  // a rise that did not hold is not tried again so soon
  const up = p.scale;
  for (let i = 0; i < 40; i++) p.sample(30, 60);
  expect(p.scale).toBeLessThan(up);
  const low = p.scale;
  for (let i = 0; i < 400; i++) p.sample(16, 60);
  expect(p.scale).toBe(low);
});

it('does not blur the picture for frames the processor was late with', () => {
  const p = new Pacing();
  for (let i = 0; i < 200; i++) p.sample(40, 60, 6);
  expect(p.scale).toBe(1);
});

it('uses the same rounded corners and trunk radii in rotated contact tiles', async () => {
  await installEngine(Uint8Array.from(readFileSync('src/engine/core.wasm')).buffer);
  const c = Math.cos(0.72), s = Math.sin(0.72);
  const shapes = new Float64Array([20, 19, c, s, 7, 3, 17, 17, 0, 0, 4, -1]);
  const result = contacts(shapes, 2, 0, 0, 0.4)!;
  for (let i = 0; i < 256; i++) {
    const x = 2 * (i & 15) + 1, z = 2 * (i >> 4) + 1;
    const dx = x - 20, dz = z - 19;
    const a = Math.max(0, Math.abs(dx * c - dz * s) - 7);
    const b = Math.max(0, Math.abs(dx * s + dz * c) - 3);
    const box = Math.hypot(a, b) < 0.4 ? 1 : 0;
    const circle = Math.hypot(x - 17, z - 17) < 4.4 ? 2 : 0;
    expect(result[i]).toBe(box | circle);
  }
  expect(contacts(shapes, 513, 0, 0, 0.4)).toBeNull();
});
