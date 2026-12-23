import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { extractGlbMesh, type GlbMeshData } from '../../src/assets/glbRig';
import { simplifyModel } from '../../src/assets/glbSimplify';
import { compareMeshes } from './meshGaps';

// Every model in public/models, read as the game reads it: cut down to its budget it must still be one whole surface.
const manifest = JSON.parse(readFileSync('public/models/manifest.json', 'utf8')) as Record<string, unknown>;
const paths = [...new Set(JSON.stringify(manifest).match(/(?:animals|weapons|props)\/[\w-]+\.glb/g) ?? [])];

async function meshOf(path: string): Promise<GlbMeshData> {
  const buf = readFileSync(`public/models/${path}`);
  const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) as ArrayBuffer;
  return extractGlbMesh((await new GLTFLoader().parseAsync(bytes, '')).scene);
}

function bounds(m: GlbMeshData): { lo: number[]; hi: number[] } {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of m.index) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], m.position[i * 3 + a]); hi[a] = Math.max(hi[a], m.position[i * 3 + a]); }
  return { lo, hi };
}

describe('the shipped models at their budgets', () => {
  it('lists the models', () => { expect(paths.length).toBeGreaterThanOrEqual(23); });

  it.each(paths)('%s keeps a whole surface', async (path) => {
    const full = await meshOf(path);
    const cut = simplifyModel(path, full);
    const tris = cut.index.length / 3;
    expect(tris).toBeLessThanOrEqual(1500);
    // no see-through gaps, no material showing through another
    const { holes, patches, worstHoles } = compareMeshes(full, cut);
    expect(holes).toBeLessThan(0.005);
    expect(worstHoles).toBeLessThan(0.04);
    expect(patches).toBeLessThan(0.03);
    // nothing dropped off an end (a spear without its head)
    const a = bounds(full), b = bounds(cut), ext = Math.max(...a.hi.map((h, i) => h - a.lo[i]));
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(a.lo[k] - b.lo[k])).toBeLessThan(ext * 0.04);
      expect(Math.abs(a.hi[k] - b.hi[k])).toBeLessThan(ext * 0.04);
    }
    expect(new Set(cut.mat).size).toBe(new Set(full.mat).size);
  });
});
