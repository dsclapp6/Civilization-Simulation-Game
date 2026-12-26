import { prepareEngine } from '../engine/kernels';
import { World } from './world';
import { setWorldSize, type WorldGenOptions, type WorldModel } from './types';

export async function backgroundWorld(seed: string, opts?: WorldGenOptions): Promise<WorldModel> {
  // (the worker sets its own; here the size is that of the land about to come back)
  setWorldSize(!!opts?.broad);
  const ready = prepareEngine();
  if (typeof Worker !== 'undefined') {
    let worker: Worker | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const world = await new Promise<World>((resolve, reject) => {
        worker = new Worker(new URL('./generate.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = e => resolve(e.data);
        worker.onerror = worker.onmessageerror = reject;
        timer = setTimeout(() => reject(new Error('World worker timed out')), 90000);
        worker.postMessage({ seed, opts });
      });
      await ready;
      return World.restore(world);
    } catch (err) {
      console.warn('World worker unavailable, generating locally', err);
    } finally {
      clearTimeout(timer);
      worker?.terminate();
    }
  }
  await ready;
  const { generateWorld } = await import('./generate');
  return generateWorld(seed, opts);
}
