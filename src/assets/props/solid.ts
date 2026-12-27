// How much room a thing in the open takes up (docs/INTERIORS.md §Solid things): measured from its own model, between the shin and the
// chest, so what one sees is what one bumps into. The agents' navigation asks through the app (it knows nothing of models).
import type { PropKind } from '../types';
import { buildProp, PILE_KINDS, PROP_KINDS } from './props';

/** A box about the thing's origin in its own frame, and how high it stands. */
export interface PropShape { x0: number; x1: number; z0: number; z1: number; h: number }

/** Things one walks over, under or through: what hangs, what lies flat, what gives way. */
const SOFT: ReadonlySet<string> = new Set(['sign_arm', 'washing_line', 'gate', 'brush_bed']);
const KNOWN: ReadonlySet<string> = new Set(PROP_KINDS);
const cache = new Map<string, PropShape | null>();

export function propShape(kind: string, count = 0): PropShape | null {
  const size = PILE_KINDS.has(kind as PropKind) ? Math.max(1, Math.min(8, Math.round(count || 4))) : 0;
  const key = `${kind}|${size}`;
  let s = cache.get(key);
  if (s === undefined) { s = SOFT.has(kind) || !KNOWN.has(kind) ? null : measure(kind as PropKind, size); cache.set(key, s); }
  return s;
}

function measure(kind: PropKind, size: number): PropShape | null {
  const { b } = buildProp(kind, 1, 1, size);
  const P = b.pos;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, h = 0;
  for (let t = 0; t < b.triCount; t++) {
    const o = t * 9;
    const lo = Math.min(P[o + 1], P[o + 4], P[o + 7]), hi = Math.max(P[o + 1], P[o + 4], P[o + 7]);
    h = Math.max(h, hi);
    if (hi < 0.22 || lo > 1.35) continue;
    for (let v = 0; v < 3; v++) {
      // (a long sloping face counts only for the part of it within reach of a body)
      const y = P[o + v * 3 + 1];
      if (y > 1.9 && lo < 1.35) continue;
      x0 = Math.min(x0, P[o + v * 3]); x1 = Math.max(x1, P[o + v * 3]); z0 = Math.min(z0, P[o + v * 3 + 2]); z1 = Math.max(z1, P[o + v * 3 + 2]);
    }
  }
  if (!(x1 > x0) || h < 0.3) return null;
  return { x0, x1, z0, z1, h };
}
