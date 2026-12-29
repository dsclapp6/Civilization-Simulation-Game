// The things that stand about in the open, told to the navigation as they are drawn (docs/INTERIORS.md §Solid things): the world's props (the
// workshops' yards, camps, piles of goods), what the renderer sets about houses and roads, and the posts of the torches.
import type { Thing, ThingSource } from '../agents/nav/things';
import type { Zone } from '../agents/zone';
import { propShape } from '../assets/props/solid';
import type { GameRenderer } from '../render/types';
import type { Simulation } from '../sim/sim';

/** Broad flat tops a man can stand on when he has climbed or jumped up. */
const FLAT: ReadonlySet<string> = new Set(['crate', 'barrel', 'table', 'bench', 'form', 'woodpile', 'plank_pile', 'stone_pile', 'logs', 'log_pile', 'timber_stack', 'brick_stack',
  'hewn_beam', 'stump', 'chop_block', 'work_bench', 'haystack', 'dungeon_head', 'market_goods', 'sack_pile']);
const RAIL: ReadonlySet<string> = new Set(['fence_wattle', 'fence_rail', 'fence_broken', 'hedgerow', 'field_wall']);

export function thingOf(kind: string, x: number, z: number, rot: number, scale = 1, count = 0): Thing | null {
  const s = propShape(kind, count);
  if (!s) return null;
  const mx = (s.x0 + s.x1) / 2 * scale, mz = (s.z0 + s.z1) / 2 * scale, c = Math.cos(rot), q = Math.sin(rot);
  return {
    x: x + mx * c + mz * q, z: z - mx * q + mz * c, rot, hw: (s.x1 - s.x0) / 2 * scale, hd: (s.z1 - s.z0) / 2 * scale, h: s.h * scale,
    kind, flat: FLAT.has(kind), rail: RAIL.has(kind),
  };
}

function nearest(items: ReadonlyArray<{ kind: string; x: number; z: number }>, x: number, z: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null, bd = 1.5;
  for (const q of items) { const d = q.kind === 'hedgerow' ? Math.hypot(q.x - x, q.z - z) : 9; if (d < bd) { bd = d; best = q; } }
  return best;
}

export function solidThings(sim: Simulation, renderer: Pick<GameRenderer, 'yardThings' | 'cutHedge'>, zone: Pick<Zone, 'nav'>): () => void {
  const things = zone.nav.things;
  const cached = (version: () => number, make: () => Thing[]): (() => ThingSource) => {
    const out = { version: NaN, list: [] as Thing[] };
    return () => { const v = version(); if (v !== out.version) { out.version = v; out.list = make(); } return out; };
  };
  const all = <T>(items: Iterable<T>, f: (t: T) => Thing | null): Thing[] => { const o: Thing[] = []; for (const t of items) { const q = f(t); if (q) o.push(q); } return o; };
  things.add(cached(() => sim.view.worldPropsVersion(), () => all(sim.view.worldProps(), (p) => thingOf(p.kind, p.x, p.z, p.rot, p.scale, p.count))));
  // (the renderer knows its hedge by where it was set, not by the middle of its box)
  things.onCut = (x, z) => { const y = nearest(renderer.yardThings?.().items ?? [], x, z); if (y) renderer.cutHedge?.(y.x, y.z); };
  if (renderer.yardThings) things.add(cached(() => renderer.yardThings!().version, () => all(renderer.yardThings!().items, (p) => thingOf(p.kind, p.x, p.z, p.rot))));
  things.add(cached(() => sim.view.torchesVersion?.() ?? 0, () => all(sim.view.torches?.() ?? [], (t) => (t.form === 'wall' ? null : thingOf(t.form === 'basket' ? 'torch_basket' : 'torch_post', t.x, t.z, t.yaw)))));
  return () => { things.onCut = null; things.clear(); };
}
