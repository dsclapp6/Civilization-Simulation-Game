// The edge of a blade (civilization pass: "sharpen steel"). Steel goes dull with use: every cut and thrust that lands, every
// day at the sickle or the axe, wears it down, and a blunt blade bites less deep. It comes back on the smith's grindstone
// (the best edge) or on a whetstone anywhere (a fair one). Grinding is played, not watched: the bout's mini-game is "keep a
// steady hand" (hold the blade to the wheel at the angle), and the hand decides the edge: a steady grind gives a keen edge,
// a shaky one burns it and leaves it worse than before. Nobody else's edge is tracked: the people of the world keep theirs.
//
// Saved in `state.ext['edge']` (person id → 0..1); a person not listed has the default edge.
import type { ActionOption, ActionProvider, TargetRef } from './actions';
import type { Simulation } from './sim';
import { gainSkill } from './skills';
import type { GameState, PersonId } from './state';

export const EDGE_KEY = 'edge';
/** The edge of a blade nobody has neglected (and of everyone the game does not track). */
export const EDGE_DEFAULT = 0.85;
/** The best a whetstone can do; the grindstone goes to 1. */
export const WHETSTONE_MAX = 0.8;
/** Lost by each blow that lands with an edged weapon. */
export const EDGE_WEAR_BLOW = 0.012;

interface EdgeSave { v: 1; e: Record<string, number> }

function read(state: GameState): EdgeSave | undefined { return state.ext[EDGE_KEY] as EdgeSave | undefined; }

export function edgeOf(state: GameState, person: PersonId): number {
  return read(state)?.e[String(person)] ?? EDGE_DEFAULT;
}

export function setEdge(state: GameState, person: PersonId, value: number): void {
  let s = read(state);
  if (!s) { s = { v: 1, e: {} }; state.ext[EDGE_KEY] = s; }
  s.e[String(person)] = Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000;
  state.touchExt(EDGE_KEY);
}

export function wearEdge(state: GameState, person: PersonId, by: number): void {
  setEdge(state, person, edgeOf(state, person) - by);
}

/** The bite of an edged blow: 1 at the default edge, about 0.8 when blunt, 1.05 when keen. */
export function edgeFactor(edge: number): number {
  return (0.7 + 0.35 * edge) / (0.7 + 0.35 * EDGE_DEFAULT);
}

export function edgeWord(edge: number): string {
  return edge >= 0.93 ? 'keen' : edge >= 0.7 ? 'sharp' : edge >= 0.45 ? 'dull' : 'blunt';
}

/** The edge a grind leaves: `perf` the hand (0..1, −1 not played), `cap` the best the stone gives. */
export function grindResult(current: number, perf: number, cap: number): { edge: number; burned: boolean } {
  if (perf < 0) return { edge: Math.max(current, cap * 0.88), burned: false };
  if (perf < 0.45) return { edge: Math.min(current, 0.3 + 0.5 * perf), burned: true };
  return { edge: Math.max(current, cap * (0.55 + 0.45 * perf)), burned: false };
}

const GRIND_KINDS = new Set(['smithy', 'bloomery', 'training_yard', 'barracks']);

/** "Grind your blade at the wheel" (a smithy, a forge, the yard's wheel) and "Hone it on a whetstone" (anywhere). */
export function edgeProvider(sim: Simulation): ActionProvider {
  const opt = (target: TargetRef, id: string, label: string, seconds: number, cap: number, priority: number, edge: number): ActionOption => ({
    id, provider: 'edge', label, category: 'work', target, enabled: edge < cap - 0.02, seconds, range: target.kind === 'self' ? 99 : 7,
    priority, anim: target.kind === 'self' ? 'kneel' : 'work_stir', mainHand: 'sword', repeat: false,
    preview: `Edge: ${edgeWord(edge)} (${Math.round(edge * 100)}%) · up to ${Math.round(cap * 100)}% with a steady hand`,
    reason: edge >= cap - 0.02 ? `Your edge is ${edgeWord(edge)} already` : undefined,
    data: { cap },
  });
  return {
    id: 'edge',
    list(_ctx, actor, target, out) {
      const p = sim.state.persons.get(actor);
      if (!p || p.death || actor !== sim.state.run.playerId) return;
      const edge = edgeOf(sim.state, actor);
      const dull = edge < 0.5;
      if (target.kind === 'building') {
        const b = sim.state.buildings.get(target.id);
        if (!b || !GRIND_KINDS.has(b.kind) || b.construction < 1) return;
        out.push(opt(target, 'edge.grind', 'Grind your blade on the wheel', 14, 1, dull ? 45 : 6, edge));
      } else if (target.kind === 'self') {
        out.push(opt(target, 'edge.hone', 'Hone your blade on a whetstone', 10, WHETSTONE_MAX, dull ? 30 : 1, edge));
      }
    },
    complete(_ctx, actor, o) {
      const p = sim.state.persons.get(actor);
      if (!p) return { ok: false };
      const cap = (o.data as { cap: number }).cap;
      const before = edgeOf(sim.state, actor);
      const r = grindResult(before, sim.actions.performance(actor), cap);
      setEdge(sim.state, actor, r.edge);
      gainSkill(sim, p, 'smithing', 3);
      if (r.burned) return { ok: true, message: `Your hand shook: the steel blued and the edge is ${edgeWord(r.edge)}. Grind it again, steadier.` };
      return { ok: true, message: `The edge is ${edgeWord(r.edge)} (${Math.round(r.edge * 100)}%).`, gains: [{ label: 'Edge', amount: Math.round((r.edge - before) * 100) }] };
    },
  };
}
