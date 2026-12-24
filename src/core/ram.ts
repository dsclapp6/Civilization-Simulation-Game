// How the beam of a battering ram moves (docs/WAR.md §The ram). The picture (render/siege.ts) and the blow (combat/scene.ts) read the same
// numbers, so the iron head is at the gate at the instant the gate is hurt: neither of them imports the other.

/** Share of a stroke (0..1) at which the head strikes. */
export const RAM_STRIKE = 0.62;
/** Length of the chains (m) from the ridge to the beam, and how far the head stands before the middle of the ram with the beam at rest. */
export const RAM_CHAIN = 1.5, RAM_HEAD = 3.32;
/** The furthest back and forward the chains lean (rad). */
const BACK = -0.62, FORE = 0.72;
/** The head at the end of its stroke, before the middle of the ram (m). */
export const RAM_TOUCH = RAM_HEAD + RAM_CHAIN * Math.sin(FORE);

const ease = (t: number): number => t * t * (3 - 2 * t);
/** The lean of the chains at a point of the stroke: hauled back, let go faster and faster, stopped dead by the gate, and swinging back to rest. */
export function ramLean(swing: number): number {
  const s = Math.max(0, Math.min(1, swing));
  if (s < 0.4) return BACK * ease(s / 0.4);
  if (s < 0.46) return BACK;
  if (s < RAM_STRIKE) { const t = (s - 0.46) / (RAM_STRIKE - 0.46); return BACK + (FORE - BACK) * t * t; }
  if (s < 0.66) return FORE;
  const t = (s - 0.66) / 0.34;
  return FORE * (1 - ease(t));
}

/** How far out from the middle of a gatehouse its shut gate stands, to the side the enemy comes from (assets/buildings/recipes/defence.ts gatehouse). */
export function gateFace(kind: string, level: number, halfDepth: number): number {
  if (kind !== 'gatehouse') return halfDepth;
  // stone: the portcullis just inside the arch; timber: the leaves at the back of the passage under the tower
  return level >= 2 ? 1.25 : -halfDepth + 1.6;
}
