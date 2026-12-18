import { buildWorld } from './generate';
import { prepareEngine } from '../engine/kernels';
import type { WorldGenOptions } from './types';

// The grids and spatial indices are the large allocations. Transfer each buffer once,
// even where multiple views (macro, generation state) point at the same memory.
self.onmessage = async ({ data }: MessageEvent<{seed: string; opts?: WorldGenOptions}>) => {
  await prepareEngine();
  const world = buildWorld(data.seed, data.opts);
  const buffers = new Set<ArrayBuffer>();
  for (const group of [world, world.s, world.tm, world.tm.riverCsr, world.roadCsr, world.platCsr, world.stripCsr, world.gardenCsr]) {
    for (const a of Object.values(group)) if (ArrayBuffer.isView(a) && a.buffer instanceof ArrayBuffer) buffers.add(a.buffer);
  }
  self.postMessage(world, { transfer: [...buffers] });
};
