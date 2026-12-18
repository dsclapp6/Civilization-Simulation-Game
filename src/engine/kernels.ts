// Each JS realm gets a single Wasm instance. Typed views are reacquired after each call
// that can grow memory. No world objects, DOM references or RNG cross this boundary.
import type { NavGrid } from '../agents/nav/grid';
const url = new URL('./core.wasm', import.meta.url);

interface Engine {
  memory: WebAssembly.Memory;
  tile_ptr(): number;
  tile(step: number, seed: number): void;
  trade_ptr(count: number): number;
  trade(width: number, markets: number): void;
  shapes(): number;
  contacts(count: number, x: number, z: number, margin: number): number;
  grid(): number;
  raster(op: number, radius: number): void;
  route(x: number, z: number, tx: number, tz: number, limit: number): number;
}
let core: Engine | undefined;
let active: NavGrid | undefined;
let ready: Promise<void> | undefined;

export async function installEngine(bytes: ArrayBuffer): Promise<void> {
  const { instance } = await WebAssembly.instantiate(bytes, { env: {
    load_tile(x: number, z: number, ptr: number) {
      active!.copyTile(x, z, new Uint8Array(core!.memory.buffer, ptr, 256));
    },
  } });
  core = instance.exports as unknown as Engine;
}

export function prepareEngine(): Promise<void> {
  return ready ??= Promise.resolve().then(() => fetch(url, { signal: AbortSignal.timeout(12000) }))
    .then(r => r.arrayBuffer()).then(installEngine).catch(err => {
      console.warn('Using the reference numerical engine', err);
    });
}

export function raster(op: 0 | 1 | 2, data: ArrayLike<number>, out: Float32Array, radius = 0): boolean {
  if (!core || data.length !== 512 * 512 || radius < 0 || radius >= 512 || !Number.isInteger(radius)) return false;
  const ptr = core.grid();
  const scratch = new Float32Array(core.memory.buffer, ptr, data.length);
  scratch.set(data);
  core.raster(op, radius);
  out.set(scratch);
  return true;
}

export function route(grid: NavGrid, sx: number, sz: number, ex: number, ez: number, limit: number): Int32Array | null {
  // Direct short walks usually finish in a handful of expansions.
  if (!core || Math.max(Math.abs(ex - sx), Math.abs(ez - sz)) < 12 || !grid.copyTile) return null;
  active = grid;
  try {
    const ptr = core.route(sx, sz, ex, ez, limit);
    return new Int32Array(core.memory.buffer, ptr, 4099);
  } finally { active = undefined; }
}

/** The renderer always uses 32x32 quads. Match the repr(C) slices in mesh.rs. */
export function meshTile(step: number, seed: number, inputs: [Float32Array, Float32Array, Float32Array, Uint8Array, Uint8Array],
  outputs: [Float32Array, Int8Array, Uint8Array, Uint8Array, Uint8Array]): boolean {
  if (!core || inputs.some((a, i) => a.byteLength !== 33 * 33 * (i === 1 || i === 2 ? 12 : 4))) return false;
  let ptr = core.tile_ptr();
  const memory = core.memory.buffer;
  for (const a of inputs) {
    new Uint8Array(memory, ptr, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    ptr += a.byteLength;
  }
  core.tile(step, seed);
  for (const [i, a] of outputs.entries()) {
    const stride = [12, 3, 3, 4, 4][i];
    const bytes = 32 * 32 * 6 * stride;
    new Uint8Array(a.buffer, a.byteOffset, bytes).set(new Uint8Array(memory, ptr, bytes));
    ptr += bytes;
  }
  return true;
}

export interface MarketRow { stock: number[]; target: Float64Array }

/** Gather only traded goods, once per market per day. Keep price queries and events in the sim. */
export function settleTrade(edges: [number, number, number][], goods: number[], fees: number[],
  read: (id: number) => MarketRow): boolean {
  if (!core || !edges.length) return false;
  const ids = new Map<number, number>();
  for (const [a,b] of edges) {
    if (!ids.has(a)) ids.set(a, ids.size);
    if (!ids.has(b)) ids.set(b, ids.size);
  }
  const rows = Array.from(ids.keys(), read);
  const count = goods.length * (1 + rows.length * 2) + edges.length * 3;
  const ptr = core.trade_ptr(count);
  const data = new Float64Array(core.memory.buffer, ptr, count);
  data.set(fees);
  let n = goods.length;
  for (const { stock, target } of rows) {
    for (const g of goods) {
      if (!(target[g] > 0) || !Number.isFinite(stock[g])) return false;
      data[n++] = stock[g];
      data[n++] = target[g];
    }
  }
  for (const [a,b,d] of edges) {
    data[n++] = ids.get(a)!;
    data[n++] = ids.get(b)!;
    data[n++] = d;
  }
  core.trade(goods.length, rows.length);
  n = goods.length;
  for (const { stock } of rows) for (const g of goods) { stock[g] = data[n]; n += 2; }
  return true;
}

/** Rasterize nearby obstacle footprints. Large or unsupported tiles take the reference path. */
export function contacts(shapes: Float64Array, count: number, x: number, z: number, margin: number): Uint8Array | null {
  if (!core || count > 512) return null;
  const ptr = core.shapes();
  new Float64Array(core.memory.buffer, ptr, count * 6).set(shapes.subarray(0, count * 6));
  const address = core.contacts(count, x, z, margin);
  return new Uint8Array(core.memory.buffer, address, 256);
}

export function compiled(): boolean { return !!core; }
