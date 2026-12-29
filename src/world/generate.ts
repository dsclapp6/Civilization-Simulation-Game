// Entry point: generateWorld(seed, opts) -> WorldModel. Deterministic, pure TypeScript.
import { Rng } from '../core/rng';
import { generateBiomes } from './biomes';
import { generateDeposits } from './deposits';
import { generateHydrology } from './hydrology';
import { LandsIndex } from './lands';
import { generateLayouts } from './layout/index';
import { generateRoads } from './roads';
import { generateSites } from './siting';
import { CELL, N } from './grid';
import { newState, type GenOptions } from './state';
import { generateTerrain } from './terrain';
import { TerrainModel } from './terrainmodel';
import { setWorldSize, type WorldGenOptions, type WorldModel } from './types';
import { World } from './world';

export type { WorldGenOptions } from './types';

function now(): number { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

/** Generate the continent for a seed. Pure function of (seed, options). */
export function generateWorld(seed: string, opts: WorldGenOptions = {}): WorldModel {
  return buildWorld(seed, opts);
}

/** Same as generateWorld but returns the concrete World (timings, diagnostics, internals). */
export function buildWorld(seed: string, opts: WorldGenOptions = {}): World {
  const options: GenOptions = {
    kingdoms: Math.max(2, Math.min(8, Math.round(opts.kingdoms ?? (opts.broad ? 8 : 7)))),
    sparse: opts.sparse ?? false,
    ...(opts.highland ? { highland: true } : {}),
    ...(opts.moreVillages ? { moreVillages: true } : {}),
    ...(opts.greatCastles ? { greatCastles: true } : {}),
    ...(opts.famedCities ? { famedCities: true } : {}),
    ...(opts.closedWalls ? { closedWalls: true } : {}),
    ...(opts.greatCities ? { greatCities: true } : {}),
    ...(opts.concentric ? { concentric: true } : {}),
    ...(opts.nearWoods ? { nearWoods: true } : {}),
    ...(opts.castleLands ? { castleLands: true } : {}),
    ...(opts.broad ? { broad: true } : {}),
  };
  setWorldSize(!!opts.broad);
  const rng = new Rng(`world:${seed}`);
  const s = newState(seed, options, rng);
  const t0 = now();
  let t = t0;
  const phase = (name: string): void => { const n = now(); s.timings[`phase.${name}`] = n - t; t = n; };
  generateTerrain(s); phase('terrain');
  generateHydrology(s); phase('hydrology');
  generateBiomes(s); phase('biomes');
  generateSites(s); phase('sites');
  generateRoads(s); phase('roads');
  const tm = new TerrainModel(s); phase('terrainmodel');
  const { ctx } = generateLayouts(s, tm); phase('layouts+fields');
  const deposits = generateDeposits(s, tm, ctx, new LandsIndex(s.settlements, { biome: s.biome, res: N, cell: CELL })); phase('deposits');
  const world = new World(s, tm, ctx, deposits);
  phase('index');
  s.timings['phase.total'] = now() - t0;
  return world;
}
